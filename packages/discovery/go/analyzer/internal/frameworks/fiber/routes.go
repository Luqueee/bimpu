package fiber

import (
	"fmt"
	"go/ast"
	"go/token"
	"go/types"
	"regexp"
	"strconv"
	"strings"
)

type route struct {
	call       *ast.CallExpr
	handler    *ast.FuncDecl
	owner      *analyzer
	routeOwner *analyzer
	headers    []header
}

var staticPath = regexp.MustCompile(`^/([A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*/?)?$`)

func routeKey(path string) string {
	return strings.ToLower(strings.TrimRight(path, "/"))
}

func literal(e ast.Expr) (string, bool) {
	b, ok := e.(*ast.BasicLit)
	if !ok || b.Kind != token.STRING {
		return "", false
	}
	s, err := strconv.Unquote(b.Value)
	return s, err == nil
}
func (a *analyzer) fiberNew(call *ast.CallExpr) bool {
	sel, ok := call.Fun.(*ast.SelectorExpr)
	if !ok || sel.Sel.Name != "New" {
		return false
	}
	obj := a.pkg.TypesInfo.Uses[sel.Sel]
	return obj != nil && obj.Pkg() != nil && obj.Pkg().Path() == fiber
}
func (a *analyzer) rejectRouterUse(node ast.Node, roots map[types.Object]string) {
	ast.Inspect(node, func(n ast.Node) bool {
		if call, ok := n.(*ast.CallExpr); ok {
			for _, name := range []string{"Listen", "Listener"} {
				if sel, ok := a.method(call, name); ok {
					if id, ok := sel.X.(*ast.Ident); ok {
						if _, tracked := roots[a.object(id)]; tracked {
							for _, arg := range call.Args {
								a.rejectRouterUse(arg, roots)
							}
							return false
						}
					}
				}
			}
		}
		if id, ok := n.(*ast.Ident); ok {
			if _, tracked := roots[a.object(id)]; tracked {
				a.fail(id, "ROUTER", "unsupported use of tracked router")
			}
		}
		return true
	})
}

func (a *analyzer) routes(selected []Selection) map[string][]route {
	out := map[string][]route{}
	roots := map[types.Object]string{}
	var mainFn *ast.FuncDecl
	var indirectApp *ast.CallExpr
	for obj, fn := range a.funcs {
		if obj.Name() == "main" {
			mainFn = fn
		}
	}
	if mainFn == nil || mainFn.Body == nil {
		panic(diagnostic{fmt.Errorf("main function not found")})
	}
	for _, stmt := range mainFn.Body.List {
		if assign, ok := stmt.(*ast.AssignStmt); ok && assign.Tok == token.DEFINE && len(assign.Lhs) == 1 && len(assign.Rhs) == 1 {
			id, ok := assign.Lhs[0].(*ast.Ident)
			if !ok {
				a.rejectRouterUse(stmt, roots)
				continue
			}
			call, ok := assign.Rhs[0].(*ast.CallExpr)
			if !ok {
				a.rejectRouterUse(stmt, roots)
				continue
			}
			if a.fiberNew(call) {
				if len(call.Args) != 0 {
					a.fail(call, "ROUTER", "Fiber configuration is unsupported")
				}
				roots[a.object(id)] = ""
				continue
			}
			if ptr, ok := a.pkg.TypesInfo.TypeOf(call).(*types.Pointer); ok {
				if named, ok := ptr.Elem().(*types.Named); ok && named.Obj().Pkg() != nil && named.Obj().Pkg().Path() == fiber && named.Obj().Name() == "App" {
					if indirectApp != nil {
						a.fail(call, "ROUTER", "multiple app constructors are ambiguous")
					}
					indirectApp = call
				}
			}
			if sel, ok := a.method(call, "Group"); ok {
				parent, ok := sel.X.(*ast.Ident)
				if !ok {
					a.fail(call, "ROUTER", "group receiver must be a local router")
				}
				prefix, exists := roots[a.object(parent)]
				if !exists {
					a.fail(call, "ROUTER", "group receiver is not a known router")
				}
				if len(call.Args) != 1 {
					a.fail(call, "ROUTER", "group middleware is unsupported")
				}
				path, ok := literal(call.Args[0])
				if !ok || !staticPath.MatchString(path) {
					a.fail(call, "ROUTER", "group path must be literal and static")
				}
				roots[a.object(id)] = strings.TrimRight(prefix, "/") + "/" + strings.TrimLeft(path, "/")
				continue
			}
			a.rejectRouterUse(stmt, roots)
			continue
		}
		expr, ok := stmt.(*ast.ExprStmt)
		if !ok {
			a.rejectRouterUse(stmt, roots)
			continue
		}
		call, ok := expr.X.(*ast.CallExpr)
		if !ok {
			a.rejectRouterUse(stmt, roots)
			continue
		}
		if _, isReadinessRoute := a.method(call, "Get"); isReadinessRoute {
			for _, arg := range call.Args {
				a.rejectRouterUse(arg, roots)
			}
			continue
		}
		sel, ok := a.method(call, "Post")
		if !ok {
			a.rejectRouterUse(stmt, roots)
			continue
		}
		id, ok := sel.X.(*ast.Ident)
		if !ok {
			a.fail(call, "ROUTE", "route receiver must be a local router")
		}
		prefix, ok := roots[a.object(id)]
		if !ok {
			a.fail(call, "ROUTE", "route receiver is not a known router")
		}
		if len(call.Args) != 2 {
			a.fail(call, "ROUTE", "route requires one direct handler")
		}
		path, ok := literal(call.Args[0])
		if !ok || !staticPath.MatchString(path) {
			a.fail(call, "ROUTE", "route path must be literal and static")
		}
		ident, ok := call.Args[1].(*ast.Ident)
		if !ok {
			a.fail(call, "ROUTE", "handler must be a direct function")
		}
		fn := a.funcs[a.object(ident)]
		if fn == nil || fn.Body == nil {
			a.fail(call, "ROUTE", "handler must be declared in the main package")
		}
		full := strings.TrimRight(prefix, "/") + "/" + strings.TrimLeft(path, "/")
		key := routeKey(full)
		out[key] = append(out[key], route{call: call, handler: fn, owner: a, routeOwner: a})
	}
	if len(roots) == 0 && indirectApp != nil {
		return a.indirectRoutes(indirectApp, selected)
	}
	return out
}
