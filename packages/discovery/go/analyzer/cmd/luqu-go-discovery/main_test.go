package main

import (
	"io"
	"strings"
	"testing"
)

func TestArguments(t *testing.T) {
	for _, tc := range []struct {
		args []string
		want string
	}{
		{nil, "usage:"},
		{[]string{"/tmp", "id", "/path"}, "usage:"},
		{[]string{"relative", "id", "GET", "/path"}, "usage:"},
		{[]string{"/tmp", "id", "get", "/path"}, "invalid method"},
	} {
		err := run(tc.args, io.Discard)
		if err == nil || !strings.Contains(err.Error(), tc.want) {
			t.Fatalf("run(%v): %v", tc.args, err)
		}
	}
}
