package web

import (
	"bufio"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"monopoly/internal/bank"
)

func start(t *testing.T, path string) *httptest.Server {
	t.Helper()
	store, err := OpenStore(path)
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(Handler(t.Context(), store, t.TempDir()))
	t.Cleanup(srv.Close)
	return srv
}

func send(t *testing.T, srv *httptest.Server, method, path, body string, want int) string {
	t.Helper()
	req, _ := http.NewRequest(method, srv.URL+path, strings.NewReader(body))
	res, err := srv.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	text, _ := io.ReadAll(res.Body)
	if res.StatusCode != want {
		t.Fatalf("%s %s %s: got %d %s, want %d", method, path, body, res.StatusCode, text, want)
	}
	return string(text)
}

// watch opens an event stream and returns a function that reads its next state.
func watch(t *testing.T, srv *httptest.Server) func() *bank.Game {
	t.Helper()
	req, _ := http.NewRequestWithContext(t.Context(), "GET", srv.URL+"/api/events", nil)
	res, err := srv.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { res.Body.Close() })
	lines := bufio.NewScanner(res.Body)
	return func() *bank.Game {
		t.Helper()
		for lines.Scan() {
			if data, ok := strings.CutPrefix(lines.Text(), "data: "); ok {
				var state struct{ Game *bank.Game }
				if err := json.Unmarshal([]byte(data), &state); err != nil {
					t.Fatal(err)
				}
				return state.Game
			}
		}
		t.Fatal("stream ended")
		return nil
	}
}

func TestGameIsSharedAndSurvivesRestart(t *testing.T) {
	path := filepath.Join(t.TempDir(), "sub", "game.json")
	srv := start(t, path)
	ann, bob := watch(t, srv), watch(t, srv)
	if ann() != nil || bob() != nil {
		t.Fatal("expected no game at first")
	}

	send(t, srv, "POST", "/api/game", `{"names":["Ann","Bob"]}`, 204)
	ann()
	bob()
	send(t, srv, "POST", "/api/transfer", `{"player":0,"to":1,"amount":"2.5M"}`, 204)
	for _, next := range []func() *bank.Game{ann, bob} {
		if g := next(); g.Players[0].Balance != 12_500_000 || g.Players[1].Balance != 17_500_000 {
			t.Errorf("got %+v", g.Players)
		}
	}

	again := start(t, path)
	if g := watch(t, again)(); g.Players[1].Balance != 17_500_000 || len(g.History) != 1 {
		t.Errorf("after restart: %+v", g)
	}
	send(t, again, "POST", "/api/undo", `{"transaction":1}`, 204)
	send(t, again, "DELETE", "/api/game", "", 204)
	if g := watch(t, start(t, path))(); g != nil {
		t.Errorf("ended game came back: %+v", g)
	}
}

func TestRefusals(t *testing.T) {
	srv := start(t, filepath.Join(t.TempDir(), "game.json"))
	send(t, srv, "POST", "/api/go", `{"player":0}`, 409)
	send(t, srv, "POST", "/api/game", `{"names":[]}`, 422)
	send(t, srv, "POST", "/api/game", `{"names":["Ann"]}`, 204)
	send(t, srv, "POST", "/api/game", `{"names":["Eve"]}`, 409)
	send(t, srv, "POST", "/api/go", `nonsense`, 400)
	send(t, srv, "POST", "/api/undo", `{"transaction":7}`, 422)
	if got := send(t, srv, "POST", "/api/go", `{}`, 422); !strings.Contains(got, "Choose a player") {
		t.Error(got)
	}
	if got := send(t, srv, "POST", "/api/pay", `{"player":0,"amount":"16M"}`, 422); !strings.Contains(got, "Insufficient") {
		t.Error(got)
	}
}

func TestOtherSitesCannotChangeTheGame(t *testing.T) {
	srv := start(t, filepath.Join(t.TempDir(), "game.json"))
	req, _ := http.NewRequest("POST", srv.URL+"/api/game", strings.NewReader(`{"names":["Ann"]}`))
	req.Header.Set("Origin", "https://elsewhere.example")
	res, err := srv.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != http.StatusForbidden {
		t.Errorf("got %s", res.Status)
	}
}

func TestFailedSaveChangesNothing(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "gone")
	srv := start(t, filepath.Join(dir, "game.json"))
	if err := os.RemoveAll(dir); err != nil {
		t.Fatal(err)
	}
	send(t, srv, "POST", "/api/game", `{"names":["Ann"]}`, 500)
	if g := watch(t, srv)(); g != nil {
		t.Errorf("unsaved game kept: %+v", g)
	}
}

func TestDamagedSaveIsReported(t *testing.T) {
	path := filepath.Join(t.TempDir(), "game.json")
	if err := os.WriteFile(path, []byte("{"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := OpenStore(path); err == nil {
		t.Error("expected an error")
	}
}
