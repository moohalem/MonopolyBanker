// Command server runs the Monopoly banker as a web app.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"monopoly/internal/web"
)

func main() {
	addr := flag.String("addr", ":8080", "address to listen on")
	data := flag.String("data", "data/game.json", "file the game is saved in")
	static := flag.String("static", "web/dist", "folder holding the built frontend")
	health := flag.String("healthcheck", "", "check the server at this base URL, then exit")
	flag.Parse()

	var err error
	if *health != "" {
		err = check(*health)
	} else {
		err = serve(*addr, *data, *static)
	}
	if err != nil {
		log.Fatal(err)
	}
}

func serve(addr, data, static string) error {
	store, err := web.OpenStore(data)
	if err != nil {
		return err
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	// No WriteTimeout: it would cut off the event streams.
	srv := &http.Server{
		Addr:              addr,
		Handler:           web.Handler(ctx, store, static),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		IdleTimeout:       2 * time.Minute,
	}
	failed := make(chan error, 1)
	go func() { failed <- srv.ListenAndServe() }()
	log.Printf("listening on %s", addr)

	select {
	case err := <-failed:
		return err
	case <-ctx.Done():
	}
	shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdown); !errors.Is(err, context.DeadlineExceeded) {
		return err
	}
	return srv.Close()
}

// check lets the container test itself: its image has no shell or curl.
func check(base string) error {
	client := http.Client{Timeout: 3 * time.Second}
	res, err := client.Get(base + "/api/health")
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("unhealthy: %s", res.Status)
	}
	return nil
}
