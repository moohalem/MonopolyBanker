// Package bank holds the Monopoly banker's rules, with no input or output.
package bank

import (
	"crypto/rand"
	"errors"
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"
)

const (
	StartingBalance = 15_000_000
	GoBonus         = 2_000_000
	MinPlayers      = 1
	MaxPlayers      = 6
	MaxNameLength   = 24
	maxTokenLength  = 16

	// requestsKept is far more than can be made while someone retries one.
	requestsKept = 200
)

// ruleError is a refusal the player can understand; its text is shown as it is.
type ruleError string

func (e ruleError) Error() string { return string(e) }

// IsRuleError reports whether err is a refusal by the rules, not a failure.
func IsRuleError(err error) bool {
	_, ok := errors.AsType[ruleError](err)
	return ok
}

const (
	ErrPlayerCount    = ruleError("Player count must be between 1 and 6.")
	ErrName           = ruleError("Every player needs a name of up to 24 characters.")
	ErrDuplicateName  = ruleError("Every player needs a different name.")
	ErrToken          = ruleError("Every player needs a different token.")
	ErrUnknownPlayer  = ruleError("Choose a player.")
	ErrSamePlayer     = ruleError("Cannot transfer to the same player.")
	ErrInvalidAmount  = ruleError("Invalid amount. Examples: 1.4K, 2.5M, 250000")
	ErrTooLarge       = ruleError("That amount is too large.")
	ErrInsufficient   = ruleError("Insufficient balance.")
	ErrFinished       = ruleError("The game is finished. Go back to it first.")
	ErrNothingToUndo  = ruleError("Nothing to undo.")
	ErrHistoryChanged = ruleError("Someone else changed the game first. Check the history and try again.")
)

type Player struct {
	Name    string `json:"name"`
	Balance int    `json:"balance"`
	// Token names the picture that stands for the player. The page draws it.
	Token string `json:"token,omitempty"`
}

// Change is one player's part of a transaction.
type Change struct {
	Player int `json:"player"`
	Delta  int `json:"delta"` // positive = credited, negative = debited
}

type Transaction struct {
	ID          int      `json:"id"`
	Description string   `json:"description"`
	Changes     []Change `json:"changes"`
}

type Game struct {
	// ID tells this game from the ones before and after it.
	ID      string        `json:"id"`
	Players []Player      `json:"players"`
	History []Transaction `json:"history"` // oldest first
	// LastID is never reused, even after an undo, so an ID always names the
	// same transaction.
	LastID int `json:"lastId"`
	// Finished games show their result and can't change until they are resumed.
	Finished bool `json:"finished,omitempty"`
	// Requests names the latest requests that changed the game, oldest first,
	// so that one sent again is not applied again.
	Requests []string `json:"requests,omitempty"`
}

func NewGame(names []string) (*Game, error) {
	if len(names) < MinPlayers || len(names) > MaxPlayers {
		return nil, ErrPlayerCount
	}
	g := &Game{ID: NewID(), History: []Transaction{}}
	for _, name := range names {
		name = strings.TrimSpace(name)
		if name == "" || utf8.RuneCountInString(name) > MaxNameLength {
			return nil, ErrName
		}
		for _, p := range g.Players {
			if strings.EqualFold(p.Name, name) {
				return nil, ErrDuplicateName
			}
		}
		g.Players = append(g.Players, Player{Name: name, Balance: StartingBalance})
	}
	return g, nil
}

// SetTokens gives every player a token, in the same order as the players.
func (g *Game) SetTokens(tokens []string) error {
	if len(tokens) != len(g.Players) {
		return ErrToken
	}
	for i, token := range tokens {
		if token == "" || len(token) > maxTokenLength || slices.Contains(tokens[:i], token) {
			return ErrToken
		}
	}
	for i, token := range tokens {
		g.Players[i].Token = token
	}
	return nil
}

// NewID returns a random ID for a game.
func NewID() string { return rand.Text() }

// Applied reports whether the named request has already changed the game.
func (g *Game) Applied(request string) bool {
	return slices.Contains(g.Requests, request)
}

// MarkApplied remembers that the named request changed the game.
func (g *Game) MarkApplied(request string) {
	g.Requests = append(g.Requests, request)
	g.Requests = g.Requests[max(0, len(g.Requests)-requestsKept):]
}

// Clone returns a copy that can be changed without affecting g.
func (g *Game) Clone() *Game {
	c := *g
	c.Players = slices.Clone(g.Players)
	c.History = slices.Clone(g.History)
	c.Requests = slices.Clone(g.Requests)
	return &c
}

func (g *Game) Pay(player, amount int, mortgage bool) error {
	if err := g.check(amount, player); err != nil {
		return err
	}
	kind := "paid"
	if mortgage {
		kind = "paid mortgage"
		amount = MortgageTotal(amount)
	}
	return g.record(
		fmt.Sprintf("%s %s %s → bank", g.Players[player].Name, kind, FormatMoney(amount)),
		Change{player, -amount})
}

func (g *Game) Transfer(from, to, amount int) error {
	if err := g.check(amount, from, to); err != nil {
		return err
	}
	if from == to {
		return ErrSamePlayer
	}
	return g.record(
		fmt.Sprintf("%s paid %s to %s", g.Players[from].Name, FormatMoney(amount), g.Players[to].Name),
		Change{from, -amount}, Change{to, amount})
}

func (g *Game) Receive(player, amount int) error {
	if err := g.check(amount, player); err != nil {
		return err
	}
	return g.record(
		fmt.Sprintf("%s received %s from bank", g.Players[player].Name, FormatMoney(amount)),
		Change{player, amount})
}

func (g *Game) PassGo(player int) error {
	if err := g.check(GoBonus, player); err != nil {
		return err
	}
	return g.record(
		fmt.Sprintf("%s passed GO (+%s)", g.Players[player].Name, FormatMoney(GoBonus)),
		Change{player, GoBonus})
}

// Finish ends the game but keeps it, so that everyone can see the result.
func (g *Game) Finish() { g.Finished = true }

// Resume goes back to a finished game.
func (g *Game) Resume() { g.Finished = false }

// Undo reverses the latest transaction. The caller names the one it means, so
// that two people undoing at once don't reverse two transactions.
func (g *Game) Undo(id int) error {
	if g.Finished {
		return ErrFinished
	}
	if len(g.History) == 0 {
		return ErrNothingToUndo
	}
	last := g.History[len(g.History)-1]
	if last.ID != id {
		return ErrHistoryChanged
	}
	for _, c := range last.Changes {
		g.Players[c.Player].Balance -= c.Delta
	}
	g.History = g.History[:len(g.History)-1]
	return nil
}

func (g *Game) check(amount int, players ...int) error {
	if g.Finished {
		return ErrFinished
	}
	for _, p := range players {
		if p < 0 || p >= len(g.Players) {
			return ErrUnknownPlayer
		}
	}
	if amount <= 0 {
		return ErrInvalidAmount
	}
	if amount > MaxMoney {
		return ErrTooLarge
	}
	return nil
}

// record applies every change or, if one isn't allowed, none of them.
func (g *Game) record(description string, changes ...Change) error {
	for _, c := range changes {
		balance := g.Players[c.Player].Balance + c.Delta
		if balance < 0 {
			return ErrInsufficient
		}
		if balance > MaxMoney {
			return ErrTooLarge
		}
	}
	for _, c := range changes {
		g.Players[c.Player].Balance += c.Delta
	}
	g.LastID++
	g.History = append(g.History, Transaction{g.LastID, description, changes})
	return nil
}
