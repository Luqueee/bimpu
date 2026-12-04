package fiber

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"go/ast"
	"go/types"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"

	"golang.org/x/tools/go/packages"
)

const fiber = "github.com/gofiber/fiber/v3"

type location struct {
	File   string `json:"file"`
	Offset int    `json:"offset"`
}
type source struct {
	Path   string `json:"path"`
	SHA256 string `json:"sha256"`
}
type response struct {
	Status int      `json:"status"`
	At     location `json:"at"`
	Schema any      `json:"schema"`
}
type body struct {
	At     location `json:"at"`
	Schema any      `json:"schema"`
}
type header struct {
	Name     string   `json:"name"`
	At       location `json:"at"`
	Required bool     `json:"required"`
}
type param struct {
	Name string   `json:"name"`
	At   location `json:"at"`
}
type operation struct {
	ID        string     `json:"id"`
	Method    string     `json:"method"`
	Path      string     `json:"path"`
	Route     location   `json:"route"`
	Params    []param    `json:"params,omitempty"`
	Query     []header   `json:"query,omitempty"`
	Body      *body      `json:"body,omitempty"`
	Responses []response `json:"responses"`
	Headers   []header   `json:"headers,omitempty"`
}
type Report struct {
	Version    int         `json:"version"`
	Sources    []source    `json:"sources"`
	Operations []operation `json:"operations"`
}

type Selection struct {
	ID     string
	Method string
	Path   string
}

type diagnostic struct{ error }

type analyzer struct {
	root     string
	pkg      *packages.Package
	funcs    map[types.Object]*ast.FuncDecl
	packages map[string]*analyzer
}

// fail ubica el diagnóstico en el paquete dueño del nodo.
func (a *analyzer) fail(n ast.Node, code, message string) {
	p := a.pkg.Fset.PositionFor(n.Pos(), false)
	panic(diagnostic{fmt.Errorf("%s:%d:%d: %s: %s", p.Filename, p.Line, p.Column, code, message)})
}

// loc conserva la procedencia relativa al módulo para paquetes importados.
func (a *analyzer) loc(n ast.Node) location {
	p := a.pkg.Fset.PositionFor(n.Pos(), false)
	rel, err := filepath.Rel(a.root, p.Filename)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		a.fail(n, "SOURCE", "source outside module root")
	}
	return location{filepath.ToSlash(rel), p.Offset}
}
func (a *analyzer) method(call *ast.CallExpr, name string) (*ast.SelectorExpr, bool) {
	sel, ok := call.Fun.(*ast.SelectorExpr)
	if !ok || sel.Sel.Name != name {
		return nil, false
	}
	selection := a.pkg.TypesInfo.Selections[sel]
	if selection == nil || selection.Obj().Pkg() == nil || selection.Obj().Pkg().Path() != fiber {
		return nil, false
	}
	return sel, true
}
func (a *analyzer) object(id *ast.Ident) types.Object {
	if obj := a.pkg.TypesInfo.Uses[id]; obj != nil {
		return obj
	}
	return a.pkg.TypesInfo.Defs[id]
}
func env() []string {
	out := []string{}
	for _, e := range os.Environ() {
		if !strings.HasPrefix(e, "GOPACKAGESDRIVER=") && !strings.HasPrefix(e, "GOFLAGS=") && !strings.HasPrefix(e, "GOTOOLCHAIN=") && !strings.HasPrefix(e, "GOWORK=") && !strings.HasPrefix(e, "CGO_ENABLED=") {
			out = append(out, e)
		}
	}
	return append(out, "GOPACKAGESDRIVER=off", "GOFLAGS=-mod=readonly", "GOTOOLCHAIN=local", "GOWORK=off", "CGO_ENABLED=0")
}
func load(root string) *analyzer {
	if _, err := exec.LookPath("go"); err != nil {
		panic(diagnostic{fmt.Errorf("Fiber source analysis requires Go 1.25 on PATH: %w", err)})
	}
	cfg := &packages.Config{Dir: root, Env: env(), Mode: packages.NeedName | packages.NeedFiles | packages.NeedCompiledGoFiles | packages.NeedSyntax | packages.NeedTypes | packages.NeedTypesInfo | packages.NeedModule}
	pkgs, err := packages.Load(cfg, ".")
	if err != nil {
		panic(diagnostic{err})
	}
	if len(pkgs) != 1 {
		panic(diagnostic{fmt.Errorf("expected one main package")})
	}
	p := pkgs[0]
	if len(p.Errors) > 0 {
		panic(diagnostic{fmt.Errorf("package load: %v", p.Errors[0])})
	}
	if p.Name != "main" {
		panic(diagnostic{fmt.Errorf("module root must be a main package")})
	}
	if p.Module == nil {
		panic(diagnostic{fmt.Errorf("main package must belong to a Go module")})
	}
	a := &analyzer{root: p.Module.Dir, pkg: p, funcs: map[types.Object]*ast.FuncDecl{}, packages: map[string]*analyzer{}}
	for _, f := range p.Syntax {
		for _, d := range f.Decls {
			if fn, ok := d.(*ast.FuncDecl); ok {
				a.funcs[p.TypesInfo.Defs[fn.Name]] = fn
			}
		}
	}
	return a
}

// sources incluye las fuentes de todos los paquetes locales consultados.
func (a *analyzer) sources() []source {
	out := []source{}
	seen := map[string]bool{}
	all := []*analyzer{a}
	for _, other := range a.packages {
		if other != nil && other != a {
			all = append(all, other)
		}
	}
	for _, owner := range all {
		for _, name := range owner.pkg.GoFiles {
			if seen[name] {
				continue
			}
			seen[name] = true
			rel, err := filepath.Rel(a.root, name)
			if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
				panic(diagnostic{fmt.Errorf("source outside module root: %s", name)})
			}
			data, err := os.ReadFile(name)
			if err != nil {
				panic(diagnostic{err})
			}
			hash := sha256.Sum256(data)
			out = append(out, source{filepath.ToSlash(rel), hex.EncodeToString(hash[:])})
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Path < out[j].Path })
	return out
}
func Analyze(root string, selected []Selection) (report Report, err error) {
	var current string
	defer func() {
		if cause := recover(); cause != nil {
			problem, ok := cause.(diagnostic)
			if !ok {
				panic(cause)
			}
			if current != "" {
				err = fmt.Errorf("%s: %w", current, problem.error)
			} else {
				err = problem.error
			}
		}
	}()
	root, err = filepath.EvalSymlinks(root)
	if err != nil {
		return Report{}, err
	}
	a := load(root)
	routes := a.routes(selected)
	report = Report{Version: 2, Operations: make([]operation, 0, len(selected))}
	for _, selection := range selected {
		method := selection.Method
		if method == "" {
			method = "POST"
		}
		current = fmt.Sprintf("route %s %s", method, selection.Path)
		matches := routes[method+" "+routeKey(selection.Path)]
		if len(matches) != 1 {
			return Report{}, fmt.Errorf("route %s %s: expected one static route, found %d", method, selection.Path, len(matches))
		}
		r := matches[0]
		owner := r.owner
		params := []param{}
		for _, name := range pathParams(r.path) {
			params = append(params, param{name, r.routeOwner.loc(r.call.Args[0])})
		}
		fn, query, extraResponses := owner.request(r.handler, r.path, method)
		responses := extraResponses
		var b *body
		if method != "GET" && method != "DELETE" {
			var analyzed []response
			var value body
			if fn.Recv != nil {
				value, analyzed = owner.typedJSONHandler(fn, fn)
			} else {
				value, analyzed = owner.handler(fn)
			}
			responses = append(responses, analyzed...)
			b = &value
		}
		report.Operations = append(report.Operations, operation{ID: selection.ID, Method: method, Path: r.path, Route: r.routeOwner.loc(r.call), Params: params, Query: query, Body: b, Responses: responses, Headers: r.headers})
	}
	report.Sources = a.sources()
	return report, nil
}
