package bank

import (
	"errors"
	"reflect"
	"strings"
	"testing"
)

func TestParseAmount(t *testing.T) {
	for in, want := range map[string]int{
		"15M": 15_000_000, "500K": 500_000, "250000": 250_000, "1.4k": 1_400, " 2.5m ": 2_500_000,
		"1,000,000": 1_000_000, ".5M": 500_000, "1.5": 2, "1000000M": MaxMoney,
	} {
		if got, err := ParseAmount(in); err != nil || got != want {
			t.Errorf("ParseAmount(%q) = %d, %v; want %d", in, got, err, want)
		}
	}
	for _, in := range []string{"", " ", "M", "abc", "0", "0.4", "-5", "1,00", "1.2.3", "5MM", "1e6", ".", "inf", "0x10"} {
		if _, err := ParseAmount(in); !errors.Is(err, ErrInvalidAmount) {
			t.Errorf("ParseAmount(%q) error = %v", in, err)
		}
	}
	for _, in := range []string{"1000001M", strings.Repeat("9", 400)} {
		if _, err := ParseAmount(in); !errors.Is(err, ErrTooLarge) {
			t.Errorf("ParseAmount(%.12q) error = %v", in, err)
		}
	}
}

func TestMoney(t *testing.T) {
	for n, want := range map[int]string{0: "0", 999: "999", 1000: "1,000", 15_000_000: "15,000,000", -123: "-123", -1234: "-1,234"} {
		if got := FormatMoney(n); got != want {
			t.Errorf("FormatMoney(%d) = %q", n, got)
		}
	}
	for n, want := range map[int]int{1: 10_000, 100_000: 110_000, 100_010: 120_000, 150_000: 170_000, 1_000_000: 1_100_000} {
		if got := MortgageTotal(n); got != want {
			t.Errorf("MortgageTotal(%d) = %d, want %d", n, got, want)
		}
	}
}

func TestNewGameValidatesNames(t *testing.T) {
	for _, tc := range []struct {
		names []string
		want  error
	}{
		{nil, ErrPlayerCount},
		{strings.Split("abcdefg", ""), ErrPlayerCount},
		{[]string{"Ann", " "}, ErrName},
		{[]string{strings.Repeat("é", 25)}, ErrName},
		{[]string{"Ann", "ann "}, ErrDuplicateName},
		{[]string{strings.Repeat("é", 24)}, nil},
	} {
		if _, err := NewGame(tc.names); !errors.Is(err, tc.want) {
			t.Errorf("NewGame(%q) = %v, want %v", tc.names, err, tc.want)
		}
	}
}

func TestSetTokens(t *testing.T) {
	g, _ := NewGame([]string{"Ann", "Bob"})
	for _, tokens := range [][]string{nil, {"cat"}, {"cat", "cat"}, {"cat", ""}, {"cat", strings.Repeat("x", 17)}} {
		if err := g.SetTokens(tokens); !errors.Is(err, ErrToken) || g.Players[0].Token != "" {
			t.Errorf("SetTokens(%q) = %v, %v", tokens, err, g.Players)
		}
	}
	if err := g.SetTokens([]string{"cat", "robot"}); err != nil || g.Players[1].Token != "robot" {
		t.Errorf("got %v, %v", err, g.Players)
	}
}

func TestTransactionsAndUndo(t *testing.T) {
	g, err := NewGame([]string{"Ann", "Bob"})
	if err != nil {
		t.Fatal(err)
	}
	steps := []struct {
		do       func() error
		text     string
		ann, bob int
	}{
		{func() error { return g.Pay(0, 500, false) }, "Ann paid 500 → bank", 14_999_500, 15_000_000},
		{func() error { return g.Pay(1, 1_000_000, true) }, "Bob paid mortgage 1,100,000 → bank", 14_999_500, 13_900_000},
		{func() error { return g.Transfer(0, 1, 14_999_500) }, "Ann paid 14,999,500 to Bob", 0, 28_899_500},
		{func() error { return g.Receive(0, 5) }, "Ann received 5 from bank", 5, 28_899_500},
		{func() error { return g.PassGo(0) }, "Ann passed GO (+2,000,000)", 2_000_005, 28_899_500},
	}
	for _, s := range steps {
		if err := s.do(); err != nil {
			t.Fatal(s.text, err)
		}
		if got := g.History[len(g.History)-1].Description; got != s.text {
			t.Errorf("got %q, want %q", got, s.text)
		}
		if g.Players[0].Balance != s.ann || g.Players[1].Balance != s.bob {
			t.Errorf("%s: balances %v", s.text, g.Players)
		}
	}
	for id := 5; id > 0; id-- {
		if err := g.Undo(id); err != nil {
			t.Fatal(err)
		}
	}
	if g.Players[0].Balance != StartingBalance || g.Players[1].Balance != StartingBalance {
		t.Errorf("after undo: %v", g.Players)
	}
	if err := g.Undo(1); !errors.Is(err, ErrNothingToUndo) {
		t.Error(err)
	}
	if err := g.PassGo(0); err != nil || g.History[0].ID != 6 {
		t.Errorf("IDs must not be reused: %v %v", g.History, err)
	}
}

func TestFinishedGameCannotChange(t *testing.T) {
	g, _ := NewGame([]string{"Ann", "Bob"})
	_ = g.PassGo(0)
	g.Finish()
	for _, err := range []error{g.Pay(0, 5, false), g.Transfer(0, 1, 5), g.Receive(0, 5), g.PassGo(0), g.Undo(1)} {
		if !errors.Is(err, ErrFinished) {
			t.Errorf("got %v", err)
		}
	}
	g.Resume()
	if err := g.Undo(1); err != nil {
		t.Error(err)
	}
}

func TestRefusedActionsChangeNothing(t *testing.T) {
	g, _ := NewGame([]string{"Ann", "Bob"})
	_ = g.PassGo(0)
	before := g.Clone()
	for want, errs := range map[error][]error{
		ErrInsufficient:   {g.Pay(1, 15_000_001, false), g.Pay(1, 15_000_000, true), g.Transfer(1, 0, 15_000_001)},
		ErrSamePlayer:     {g.Transfer(0, 0, 1)},
		ErrUnknownPlayer:  {g.PassGo(2), g.PassGo(-1), g.Transfer(0, 2, 1)},
		ErrInvalidAmount:  {g.Pay(0, -5, false), g.Receive(0, 0)},
		ErrTooLarge:       {g.Receive(0, MaxMoney), g.Receive(0, MaxMoney+1)},
		ErrHistoryChanged: {g.Undo(99)},
	} {
		for _, err := range errs {
			if !errors.Is(err, want) {
				t.Errorf("got %v, want %v", err, want)
			}
		}
	}
	if !reflect.DeepEqual(g, before) {
		t.Errorf("game changed: %+v", g)
	}
}
