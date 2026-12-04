package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"

	"luqu.internal/discovery-go/internal/frameworks/fiber"
)

func run(args []string, output io.Writer) error {
	if len(args) < 4 || (len(args)-1)%3 != 0 || !filepath.IsAbs(args[0]) {
		return errors.New("usage: luqu-go-discovery absolute-module-root operation-id METHOD path [operation-id METHOD path ...]")
	}
	selected := make([]fiber.Selection, 0, (len(args)-1)/3)
	for i := 1; i < len(args); i += 3 {
		switch args[i+1] {
		case "GET", "POST", "PUT", "PATCH", "DELETE":
		default:
			return fmt.Errorf("invalid method %q", args[i+1])
		}
		selected = append(selected, fiber.Selection{ID: args[i], Method: args[i+1], Path: args[i+2]})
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
