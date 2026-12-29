package web

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sync"

	"monopoly/internal/bank"
)

// Store holds the one game in progress, saves every change to disk and tells
// subscribers about it.
type Store struct {
	path string

	mu   sync.Mutex
	game *bank.Game // nil when no game is in progress; never modified in place
	subs map[chan struct{}]struct{}
}

// OpenStore loads the game saved at path, if there is one.
func OpenStore(path string) (*Store, error) {
	s := &Store{path: path, subs: map[chan struct{}]struct{}{}}
	data, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return s, os.MkdirAll(filepath.Dir(path), 0o755)
	}
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal(data, &s.game); err != nil {
		return nil, fmt.Errorf("saved game %s is damaged: %w", path, err)
	}
	return s, nil
}

// Game returns the current game, which the caller must not modify.
func (s *Store) Game() *bank.Game {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.game
}

// Update runs change on a copy of the game (nil if there is none) and keeps
// what it returns only once that is saved.
func (s *Store) Update(change func(*bank.Game) (*bank.Game, error)) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	var next *bank.Game
	if s.game != nil {
		next = s.game.Clone()
	}
	next, err := change(next)
	if err != nil {
		return err
	}
	if err := s.save(next); err != nil {
		return fmt.Errorf("saving game: %w", err)
	}
	s.game = next
	for ch := range s.subs {
		select {
		case ch <- struct{}{}:
		default: // Already has a wake-up waiting.
		}
	}
	return nil
}

func (s *Store) save(g *bank.Game) error {
	data, err := json.Marshal(g)
	if err != nil {
		return err
	}
	// Rename, so that a crash part-way never leaves a damaged file.
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, s.path)
}

// Subscribe returns a channel that receives after each change, and a function
// that ends the subscription.
func (s *Store) Subscribe() (<-chan struct{}, func()) {
	ch := make(chan struct{}, 1)
	s.mu.Lock()
	defer s.mu.Unlock()
	s.subs[ch] = struct{}{}
	return ch, func() {
		s.mu.Lock()
		defer s.mu.Unlock()
		delete(s.subs, ch)
	}
}
