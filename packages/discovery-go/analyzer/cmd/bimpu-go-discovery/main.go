package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"

	"bimpu.internal/discovery-go/internal/frameworks/fiber"
)

func run(args []string, output io.Writer) error {
	if len(args) < 3 || len(args)%2 == 0 || !filepath.IsAbs(args[0]) {
		return errors.New("usage: bimpu-go-discovery absolute-module-root operation-id path [operation-id path ...]")
	}
	selected := make([]fiber.Selection, 0, (len(args)-1)/2)
	for i := 1; i < len(args); i += 2 {
		selected = append(selected, fiber.Selection{ID: args[i], Path: args[i+1]})
	}
	report, err := fiber.Analyze(args[0], selected)
	if err != nil {
		return err
	}
	return json.NewEncoder(output).Encode(report)
}

func main() {
	if err := run(os.Args[1:], os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
