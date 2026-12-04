package main

import (
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"sync"
	"time"
)

type user struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

const maxBodyBytes = 64 * 1024
const maxItems = 128

type itemKey struct {
	scope string
	id    string
}

type inspection struct {
	Method  string              `json:"method"`
	Path    string              `json:"path"`
	Query   map[string][]string `json:"query"`
	Headers http.Header         `json:"headers"`
	Body    string              `json:"body"`
}

type fixture struct {
	mu    sync.Mutex
	items map[itemKey]map[string]json.RawMessage
}

func inspect(r *http.Request, body []byte) inspection {
	return inspection{
		Method: r.Method, Path: r.URL.EscapedPath(), Query: r.URL.Query(),
		Headers: r.Header.Clone(), Body: string(body),
	}
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func readBody(w http.ResponseWriter, r *http.Request) ([]byte, bool) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBodyBytes))
	if err != nil {
		writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"code": "body_too_large"})
		return nil, false
	}
	return body, true
}

func (f *fixture) item(w http.ResponseWriter, r *http.Request) {
	body, ok := readBody(w, r)
	if !ok {
		return
	}
	key := itemKey{scope: r.PathValue("scope"), id: r.PathValue("id")}
	if len(key.scope) > 128 || len(key.id) > 128 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"code": "key_too_large"})
		return
	}
	var input map[string]json.RawMessage
	if r.Method == http.MethodPost || r.Method == http.MethodPut || r.Method == http.MethodPatch {
		if err := json.Unmarshal(body, &input); err != nil || input == nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"code": "invalid_object"})
			return
		}
	}

	f.mu.Lock()
	defer f.mu.Unlock()
	current, exists := f.items[key]
	switch r.Method {
	case http.MethodGet:
		if !exists {
			writeJSON(w, http.StatusNotFound, map[string]string{"code": "not_found"})
			return
		}
	case http.MethodPost:
		if exists {
			writeJSON(w, http.StatusConflict, map[string]string{"code": "already_exists"})
			return
		}
		fallthrough
	case http.MethodPut:
		if !exists && len(f.items) >= maxItems {
			writeJSON(w, http.StatusInsufficientStorage, map[string]string{"code": "capacity"})
			return
		}
		current = input
		f.items[key] = current
	case http.MethodPatch:
		if !exists {
			writeJSON(w, http.StatusNotFound, map[string]string{"code": "not_found"})
			return
		}
		updated := make(map[string]json.RawMessage, len(current)+len(input))
		for name, value := range current {
			updated[name] = value
		}
		for name, value := range input {
			updated[name] = value
		}
		encoded, err := json.Marshal(updated)
		if err != nil || len(encoded) > maxBodyBytes {
			writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"code": "item_too_large"})
			return
		}
		current = updated
		f.items[key] = current
	case http.MethodDelete:
		if !exists {
			writeJSON(w, http.StatusNotFound, map[string]string{"code": "not_found"})
			return
		}
		delete(f.items, key)
		w.WriteHeader(http.StatusNoContent)
		return
	}
	status := http.StatusOK
	if r.Method == http.MethodPost {
		status = http.StatusCreated
	}
	writeJSON(w, status, struct {
		Request inspection                 `json:"request"`
		Item    map[string]json.RawMessage `json:"item"`
	}{inspect(r, body), current})
}

func main() {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`"ok"`))
	})
	mux.HandleFunc("GET /users/{id}", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.PathValue("id") == "missing" {
			w.WriteHeader(http.StatusNotFound)
			_, _ = w.Write([]byte(`{"code":"not_found"}`))
			return
		}
		if r.PathValue("id") == "malformed" {
			_, _ = w.Write([]byte(`{"id":42}`))
			return
		}
		_ = json.NewEncoder(w).Encode(user{ID: r.PathValue("id"), Name: "Ada"})
	})
	mux.HandleFunc("GET /missing", func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, "not found", http.StatusNotFound)
	})

	fixture := &fixture{items: make(map[itemKey]map[string]json.RawMessage)}
	for _, method := range []string{"GET", "POST", "PUT", "PATCH", "DELETE"} {
		mux.HandleFunc(method+" /fixture/{scope}/items/{id}", fixture.item)
		mux.HandleFunc(method+" /fixture/{scope}/inspect/{rest...}", func(w http.ResponseWriter, r *http.Request) {
			body, ok := readBody(w, r)
			if ok {
				writeJSON(w, http.StatusOK, inspect(r, body))
			}
		})
	}
	mux.HandleFunc("GET /fixture/{scope}/no-content", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("GET /fixture/{scope}/failure", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"code": "declared_failure", "message": "fixture failure"})
	})
	mux.HandleFunc("GET /fixture/{scope}/malformed-json", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"broken":`))
	})
	mux.HandleFunc("GET /fixture/{scope}/unsafe-number", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"value":9007199254740993}`))
	})
	mux.HandleFunc("GET /fixture/{scope}/delay", func(w http.ResponseWriter, r *http.Request) {
		timer := time.NewTimer(2 * time.Second)
		defer timer.Stop()
		select {
		case <-timer.C:
			writeJSON(w, http.StatusOK, map[string]string{"status": "delayed"})
		case <-r.Context().Done():
		}
	})

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	listener, err := net.Listen("tcp", "127.0.0.1:"+port)
	if err != nil {
		log.Fatal(fmt.Errorf("listen for fixture: %w", err))
	}
	fmt.Printf("READY %s\n", listener.Addr())
	if err := http.Serve(listener, mux); err != nil {
		log.Fatal(fmt.Errorf("serve fixture: %w", err))
	}
}
