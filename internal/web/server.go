// Package web serves the banker over HTTP: a JSON API, a live event stream and
// the frontend's static files.
package web

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"strings"
	"time"

	"monopoly/internal/bank"
)

const (
	historyShown = 50
	heartbeat    = 20 * time.Second
	maxRequestID = 64
)

var (
	errNoGame     = errors.New("No game is in progress.")
	errGameExists = errors.New("A game is already in progress.")
	errOtherGame  = errors.New("The game has changed. Reload the page and try again.")

	// errApplied stops a repeated request from being applied again. The sender
	// is told it succeeded, because it did.
	errApplied = errors.New("request already applied")
)

type server struct {
	store *Store
	done  <-chan struct{}
}

// Handler serves the app. Cancelling ctx ends the event streams, which would
// otherwise hold up a graceful shutdown.
func Handler(ctx context.Context, store *Store, staticDir string) http.Handler {
	s := &server{store: store, done: ctx.Done()}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, _ *http.Request) {
		fmt.Fprintln(w, "ok")
	})
	mux.HandleFunc("GET /api/events", s.events)
	mux.HandleFunc("POST /api/game", s.newGame)
	mux.HandleFunc("DELETE /api/game", s.endGame)
	mux.HandleFunc("POST /api/pay", s.action(func(g *bank.Game, r request) error {
		amount, err := bank.ParseAmount(r.Amount)
		if err != nil {
			return err
		}
		return g.Pay(index(r.Player), amount, r.Mortgage)
	}))
	mux.HandleFunc("POST /api/transfer", s.action(func(g *bank.Game, r request) error {
		amount, err := bank.ParseAmount(r.Amount)
		if err != nil {
			return err
		}
		return g.Transfer(index(r.Player), index(r.To), amount)
	}))
	mux.HandleFunc("POST /api/receive", s.action(func(g *bank.Game, r request) error {
		amount, err := bank.ParseAmount(r.Amount)
		if err != nil {
			return err
		}
		return g.Receive(index(r.Player), amount)
	}))
	mux.HandleFunc("POST /api/go", s.action(func(g *bank.Game, r request) error {
		return g.PassGo(index(r.Player))
	}))
	mux.HandleFunc("POST /api/undo", s.action(func(g *bank.Game, r request) error {
		return g.Undo(r.Transaction)
	}))
	mux.HandleFunc("POST /api/finish", s.action(func(g *bank.Game, _ request) error {
		g.Finish()
		return nil
	}))
	mux.HandleFunc("POST /api/resume", s.action(func(g *bank.Game, _ request) error {
		g.Resume()
		return nil
	}))
	mux.HandleFunc("/api/", http.NotFound)

	files := http.FileServer(http.Dir(staticDir))
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		// Vite puts a content hash in the name of everything under assets.
		if strings.HasPrefix(r.URL.Path, "/assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		files.ServeHTTP(w, r)
	})

	// Stops other websites from changing the game through a visitor's browser.
	return http.NewCrossOriginProtection().Handler(mux)
}

type request struct {
	Game        string `json:"game"`    // the game the sender was looking at
	Request     string `json:"request"` // chosen by the sender; the same when it retries
	Player      *int   `json:"player"`
	To          *int   `json:"to"`
	Amount      string `json:"amount"`
	Mortgage    bool   `json:"mortgage"`
	Transaction int    `json:"transaction"`
}

// index keeps a missing player from being read as the first one.
func index(p *int) int {
	if p == nil {
		return -1
	}
	return *p
}

func (s *server) action(do func(*bank.Game, request) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req request
		if !decode(w, r, &req) {
			return
		}
		if req.Request == "" || len(req.Request) > maxRequestID {
			writeError(w, http.StatusBadRequest, "The page is out of date. Reload it and try again.")
			return
		}
		err := s.store.Update(func(g *bank.Game) (*bank.Game, error) {
			switch {
			case g == nil:
				return nil, errNoGame
			case g.ID != req.Game:
				return nil, errOtherGame
			case g.Applied(req.Request):
				return nil, errApplied
			}
			if err := do(g, req); err != nil {
				return nil, err
			}
			g.MarkApplied(req.Request)
			return g, nil
		})
		if errors.Is(err, errApplied) {
			err = nil
		}
		reply(w, err)
	}
}

func (s *server) newGame(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Names  []string `json:"names"`
		Tokens []string `json:"tokens"` // optional
	}
	if !decode(w, r, &req) {
		return
	}
	reply(w, s.store.Update(func(g *bank.Game) (*bank.Game, error) {
		if g != nil {
			return nil, errGameExists
		}
		g, err := bank.NewGame(req.Names)
		if err != nil || req.Tokens == nil {
			return g, err
		}
		return g, g.SetTokens(req.Tokens)
	}))
}

// endGame ends the game named in the query. Ending it twice is not an error.
func (s *server) endGame(w http.ResponseWriter, r *http.Request) {
	id := r.URL.Query().Get("id")
	reply(w, s.store.Update(func(g *bank.Game) (*bank.Game, error) {
		if g != nil && g.ID != id {
			return nil, errOtherGame
		}
		return nil, nil
	}))
}

// events sends the whole state at once and again after every change.
func (s *server) events(w http.ResponseWriter, r *http.Request) {
	changed, unsubscribe := s.store.Subscribe()
	defer unsubscribe()

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("X-Accel-Buffering", "no") // nginx would hold events back
	out := http.NewResponseController(w)
	tick := time.NewTicker(heartbeat)
	defer tick.Stop()

	message := s.stateEvent()
	for {
		if _, err := w.Write(message); err != nil {
			return
		}
		if err := out.Flush(); err != nil {
			return
		}
		select {
		case <-changed:
			message = s.stateEvent()
		case <-tick.C:
			message = []byte(": keep-alive\n\n")
		case <-r.Context().Done():
			return
		case <-s.done:
			return
		}
	}
}

func (s *server) stateEvent() []byte {
	var state struct {
		Game *bank.Game `json:"game"`
	}
	if g := s.store.Game(); g != nil {
		shown := *g
		if !g.Finished { // The result includes a chart of the whole game.
			shown.History = g.History[max(0, len(g.History)-historyShown):]
		}
		shown.Requests = nil
		state.Game = &shown
	}
	data, err := json.Marshal(state)
	if err != nil {
		panic(err) // Plain structs always encode.
	}
	return fmt.Appendf(nil, "data: %s\n\n", data)
}

func decode(w http.ResponseWriter, r *http.Request, into any) bool {
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10)).Decode(into); err != nil {
		writeError(w, http.StatusBadRequest, "The request could not be read.")
		return false
	}
	return true
}

func reply(w http.ResponseWriter, err error) {
	switch {
	case err == nil:
		w.WriteHeader(http.StatusNoContent)
	case errors.Is(err, errNoGame), errors.Is(err, errGameExists), errors.Is(err, errOtherGame), errors.Is(err, bank.ErrHistoryChanged):
		writeError(w, http.StatusConflict, err.Error())
	case bank.IsRuleError(err):
		writeError(w, http.StatusUnprocessableEntity, err.Error())
	default:
		log.Print(err)
		writeError(w, http.StatusInternalServerError, "The server could not save that. Nothing was changed.")
	}
}

func writeError(w http.ResponseWriter, status int, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": message})
}
