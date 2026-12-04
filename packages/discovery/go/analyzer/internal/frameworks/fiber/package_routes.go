package fiber

import (
	"go/ast"
	"go/types"
	"path/filepath"
	"strings"

	"luqu.internal/discovery-go/internal/gosource"

	"golang.org/x/tools/go/packages"
)

// routeFunction resuelve llamadas directas a funciones del mismo módulo.
func (a *analyzer) routeFunction(call *ast.CallExpr) (*analyzer, *ast.FuncDecl) {
	var id *ast.Ident
	switch fun := call.Fun.(type) {
	case *ast.Ident:
		id = fun
	case *ast.SelectorExpr:
		qualifier, ok := fun.X.(*ast.Ident)
		if !ok {
			return nil, nil
		}
		if _, ok := a.TypesInfo.Uses[qualifier].(*types.PkgName); !ok {
			return nil, nil
		}
		id = fun.Sel
	default:
		return nil, nil
	}
	fn, ok := a.TypesInfo.Uses[id].(*types.Func)
	if !ok || fn.Pkg() == nil || fn.Parent() != fn.Pkg().Scope() {
		return nil, nil
	}
	if fn.Pkg().Path() == a.PkgPath {
		if decl := a.funcs[fn]; decl != nil {
			return a, decl
		}
		return nil, nil
	}
	other := a.routePackage(fn.Pkg().Path())
	if other == nil {
		return nil, nil
	}
	decl := other.funcs[other.Types.Scope().Lookup(fn.Name())]
	if decl == nil {
		return nil, nil
	}
	return other, decl
}

func (a *analyzer) routePackage(path string) *analyzer {
	module := a.Module
	if module == nil || !strings.HasPrefix(path, module.Path+"/") {
		return nil
	}
	if cached, ok := a.packages[path]; ok {
		return cached
	}
	// Cache failures as well: package loading is deliberately lazy and once per path.
	a.packages[path] = nil
	cfg := gosource.Config(a.ctx, a.Root, packages.NeedName|packages.NeedFiles|packages.NeedModule)
	metadata, err := packages.Load(cfg, path)
	if err != nil || len(metadata) != 1 || len(metadata[0].Errors) != 0 || metadata[0].Module == nil {
		return nil
	}
	candidate := metadata[0]
	if candidate.PkgPath != path || candidate.Module.Path != module.Path || candidate.Module.Dir != module.Dir {
		return nil
	}
	for _, name := range candidate.GoFiles {
		resolved, err := filepath.EvalSymlinks(name)
		if err != nil {
			return nil
		}
		moduleDir, err := filepath.EvalSymlinks(module.Dir)
		if err != nil {
			return nil
		}
		resolvedRel, err := filepath.Rel(moduleDir, resolved)
		if err != nil || resolvedRel == ".." || strings.HasPrefix(resolvedRel, ".."+string(filepath.Separator)) {
			return nil
		}
		rel, err := filepath.Rel(module.Dir, name)
		if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
			return nil
		}
		for _, part := range strings.Split(rel, string(filepath.Separator)) {
			if part == "vendor" {
				return nil
			}
		}
	}
	cfg.Mode |= packages.NeedCompiledGoFiles | packages.NeedSyntax | packages.NeedTypes | packages.NeedTypesInfo
	loaded, err := packages.Load(cfg, path)
	if err != nil || len(loaded) != 1 || len(loaded[0].Errors) != 0 || loaded[0].TypesInfo == nil {
		return nil
	}
	p := loaded[0]
	other := &analyzer{Package: &gosource.Package{Root: a.Root, Package: p}, ctx: a.ctx, funcs: map[types.Object]*ast.FuncDecl{}, packages: a.packages}
	for _, file := range p.Syntax {
		for _, decl := range file.Decls {
			if fn, ok := decl.(*ast.FuncDecl); ok {
				other.funcs[p.TypesInfo.Defs[fn.Name]] = fn
			}
		}
	}
	a.packages[path] = other
	return other
}
