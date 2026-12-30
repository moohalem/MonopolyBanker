package web

import (
	"bufio"
	"crypto/rand"
	"encoding/json"
	"fmt"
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

// act sends an action on the game in progress, as a new request.
func act(t *testing.T, srv *httptest.Server, path, fields string, want int) string {
	t.Helper()
	return send(t, srv, "POST", path, body(watch(t, srv)().ID, rand.Text(), fields), want)
}

func body(game, request, fields string) string {
	return fmt.Sprintf(`{"game":%q,"request":%q,%s}`, game, request, fields)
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
	act(t, srv, "/api/transfer", `"player":0,"to":1,"amount":"2.5M"`, 204)
	for _, next := range []func() *bank.Game{ann, bob} {
		if g := next(); g.Players[0].Balance != 12_500_000 || g.Players[1].Balance != 17_500_000 {
			t.Errorf("got %+v", g.Players)
		}
	}

	again := start(t, path)
	if g := watch(t, again)(); g.Players[1].Balance != 17_500_000 || len(g.History) != 1 {
		t.Errorf("after restart: %+v", g)
	}
	act(t, again, "/api/undo", `"transaction":1`, 204)
	send(t, again, "DELETE", "/api/game?id="+watch(t, again)().ID, "", 204)
	if g := watch(t, start(t, path))(); g != nil {
		t.Errorf("ended game came back: %+v", g)
	}
}

func TestRefusals(t *testing.T) {
	srv := start(t, filepath.Join(t.TempDir(), "game.json"))
	send(t, srv, "POST", "/api/go", body("", "r", `"player":0`), 409)
	send(t, srv, "POST", "/api/game", `{"names":[]}`, 422)
	send(t, srv, "POST", "/api/game", `{"names":["Ann"]}`, 204)
	send(t, srv, "POST", "/api/game", `{"names":["Eve"]}`, 409)
	send(t, srv, "POST", "/api/go", `nonsense`, 400)
	send(t, srv, "POST", "/api/go", `{"player":0}`, 400)
	act(t, srv, "/api/undo", `"transaction":7`, 422)
	if got := act(t, srv, "/api/go", `"to":0`, 422); !strings.Contains(got, "Choose a player") {
		t.Error(got)
	}
	if got := act(t, srv, "/api/pay", `"player":0,"amount":"16M"`, 422); !strings.Contains(got, "Insufficient") {
		t.Error(got)
	}
}

func TestRepeatedRequestIsAppliedOnce(t *testing.T) {
	path := filepath.Join(t.TempDir(), "game.json")
	srv := start(t, path)
	send(t, srv, "POST", "/api/game", `{"names":["Ann","Bob"]}`, 204)
	id := watch(t, srv)().ID

	pay := body(id, "pay-1", `"player":0,"amount":"1M"`)
	send(t, srv, "POST", "/api/pay", pay, 204)
	send(t, srv, "POST", "/api/pay", pay, 204)
	srv = start(t, path) // The answer may have been lost to a restart.
	send(t, srv, "POST", "/api/pay", pay, 204)
	if g := watch(t, srv)(); g.Players[0].Balance != 14_000_000 || len(g.History) != 1 || g.Requests != nil {
		t.Errorf("got %+v", g)
	}

	undo := body(id, "undo-1", `"transaction":1`)
	send(t, srv, "POST", "/api/undo", undo, 204)
	send(t, srv, "POST", "/api/undo", undo, 204)
	send(t, srv, "POST", "/api/pay", pay, 204) // Undone, but still not to be repeated.
	if g := watch(t, srv)(); g.Players[0].Balance != bank.StartingBalance {
		t.Errorf("got %+v", g)
	}

	// A refused request changed nothing, so it may succeed later.
	big := body(id, "pay-2", `"player":0,"amount":"16M"`)
	send(t, srv, "POST", "/api/pay", big, 422)
	act(t, srv, "/api/go", `"player":0`, 204)
	send(t, srv, "POST", "/api/pay", big, 204)
}

func TestEarlierGameCannotChangeThisOne(t *testing.T) {
	srv := start(t, filepath.Join(t.TempDir(), "game.json"))
	send(t, srv, "POST", "/api/game", `{"names":["Ann"]}`, 204)
	old := watch(t, srv)().ID
	send(t, srv, "DELETE", "/api/game?id="+old, "", 204)
	send(t, srv, "DELETE", "/api/game?id="+old, "", 204)
	send(t, srv, "POST", "/api/game", `{"names":["Eve"]}`, 204)

	send(t, srv, "POST", "/api/go", body(old, "r", `"player":0`), 409)
	send(t, srv, "DELETE", "/api/game?id="+old, "", 409)
	send(t, srv, "DELETE", "/api/game", "", 409)
	if g := watch(t, srv)(); g == nil || g.ID == old || g.Players[0].Balance != bank.StartingBalance {
		t.Errorf("got %+v", g)
	}
}

func TestTokensAreKept(t *testing.T) {
	path := filepath.Join(t.TempDir(), "game.json")
	srv := start(t, path)
	send(t, srv, "POST", "/api/game", `{"names":["Ann","Bob"],"tokens":["cat","cat"]}`, 422)
	send(t, srv, "POST", "/api/game", `{"names":["Ann","Bob"],"tokens":["cat","robot"]}`, 204)
	if g := watch(t, start(t, path))(); g.Players[0].Token != "cat" || g.Players[1].Token != "robot" {
		t.Errorf("got %+v", g.Players)
	}
}

func TestFinishedGameIsKeptWithItsWholeHistory(t *testing.T) {
	path := filepath.Join(t.TempDir(), "game.json")
	srv := start(t, path)
	send(t, srv, "POST", "/api/game", `{"names":["Ann"]}`, 204)
	id := watch(t, srv)().ID
	for i := range historyShown + 5 {
		send(t, srv, "POST", "/api/go", body(id, fmt.Sprint(i), `"player":0`), 204)
	}
	if g := watch(t, srv)(); g.Finished || len(g.History) != historyShown {
		t.Errorf("while playing: finished %v, %d entries", g.Finished, len(g.History))
	}
	act(t, srv, "/api/finish", `"player":0`, 204)
	act(t, srv, "/api/go", `"player":0`, 422)
	if g := watch(t, start(t, path))(); !g.Finished || len(g.History) != historyShown+5 {
		t.Errorf("finished: %v, %d entries", g.Finished, len(g.History))
	}
	act(t, srv, "/api/resume", `"player":0`, 204)
	act(t, srv, "/api/go", `"player":0`, 204)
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

func TestDamagedSaveIsRecoveredFromBackup(t *testing.T) {
	path := filepath.Join(t.TempDir(), "game.json")
	srv := start(t, path)
	send(t, srv, "POST", "/api/game", `{"names":["Ann"]}`, 204)
	act(t, srv, "/api/go", `"player":0`, 204)
	if err := os.WriteFile(path, nil, 0o600); err != nil { // As a power cut can leave it.
		t.Fatal(err)
	}
	srv = start(t, path)
	if g := watch(t, srv)(); g == nil || g.Players[0].Balance != 17_000_000 {
		t.Fatalf("got %+v", g)
	}
	act(t, srv, "/api/go", `"player":0`, 204)
	if g := watch(t, start(t, path))(); g.Players[0].Balance != 19_000_000 {
		t.Errorf("after the next save: %+v", g)
	}
}

func TestSaveFromBeforeGameIDsStillWorks(t *testing.T) {
	path := filepath.Join(t.TempDir(), "game.json")
	old := `{"players":[{"name":"Ann","balance":5}],"history":[],"lastId":3}`
	if err := os.WriteFile(path, []byte(old), 0o600); err != nil {
		t.Fatal(err)
	}
	srv := start(t, path)
	act(t, srv, "/api/go", `"player":0`, 204)
	if g := watch(t, srv)(); g.ID == "" || g.Players[0].Balance != 2_000_005 {
		t.Errorf("got %+v", g)
	}
}
