package web

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"log"
	"os"
	"path/filepath"
	"sync"

	"monopoly/internal/bank"
)

const backupSuffix = ".bak"

// Store holds the one game in progress, saves every change to disk and tells
// subscribers about it.
type Store struct {
	path string

	mu   sync.Mutex
	game *bank.Game // nil when no game is in progress; never modified in place
	subs map[chan struct{}]struct{}
}

// OpenStore loads the game saved at path, if there is one. If that file is
// damaged it uses the backup, which the next save replaces both with.
func OpenStore(path string) (*Store, error) {
	s := &Store{path: path, subs: map[chan struct{}]struct{}{}}
	data, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return s, os.MkdirAll(filepath.Dir(path), 0o755)
	}
	if err != nil {
		return nil, err
	}
	if s.game, err = parse(data); err != nil {
		err = fmt.Errorf("saved game %s is damaged: %w", path, err)
		backup, backupErr := os.ReadFile(path + backupSuffix)
		if backupErr == nil {
			s.game, backupErr = parse(backup)
		}
		if backupErr != nil {
			return nil, fmt.Errorf("%w; its backup can't be used either: %w", err, backupErr)
		}
		log.Printf("%v; using the backup", err)
	}
	return s, nil
}

func parse(data []byte) (*bank.Game, error) {
	var g *bank.Game
	if err := json.Unmarshal(data, &g); err != nil {
		return nil, err
	}
	if g != nil && g.ID == "" {
		g.ID = bank.NewID() // Saved before games had IDs.
	}
	return g, nil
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
	if err := writeFile(s.path, data); err != nil {
		return err
	}
	// The game is saved by now, so trouble from here on must not refuse it.
	if err := writeFile(s.path+backupSuffix, data); err != nil {
		log.Printf("saving backup: %v", err)
	}
	if err := syncDir(filepath.Dir(s.path)); err != nil {
		log.Printf("syncing save folder: %v", err)
	}
	return nil
}

// writeFile replaces a file in one step, once the new contents are on the disk
// itself, so that neither a crash nor a power cut leaves it half-written.
func writeFile(path string, data []byte) error {
	tmp := path + ".tmp"
	f, err := os.OpenFile(tmp, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o600)
	if err != nil {
		return err
	}
	_, err = f.Write(data)
	if err == nil {
		err = f.Sync()
	}
	if err := errors.Join(err, f.Close()); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

// syncDir makes the renames in a folder survive a power cut.
func syncDir(path string) error {
	dir, err := os.Open(path)
	if err != nil {
		return err
	}
	defer dir.Close()
	return dir.Sync()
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
