package fiber

import (
	"go/ast"
	"go/token"
	"go/types"
)

// request collects only literal context reads; query presence is deliberately optional.
func (a *analyzer) request(fn *ast.FuncDecl, path, method string) (*ast.FuncDecl, []header, []response) {
	if fn.Type.Params == nil || len(fn.Type.Params.List) != 1 || len(fn.Type.Params.List[0].Names) != 1 {
		a.fail(fn, "HANDLER", "expected named Fiber context")
	}
	ctx := a.object(fn.Type.Params.List[0].Names[0])
	declared := map[string]bool{}
	for _, name := range pathParams(path) {
		declared[name] = true
	}
	query := []header{}
	seen := map[string]bool{}
	allowed := map[token.Pos]bool{}
	ast.Inspect(fn.Body, func(n ast.Node) bool {
		call, ok := n.(*ast.CallExpr)
		if !ok {
			return true
		}
		sel, ok := call.Fun.(*ast.SelectorExpr)
		if !ok {
			return true
		}
		id, ok := sel.X.(*ast.Ident)
		if !ok || a.object(id) != ctx {
			return true
		}
		allowed[id.Pos()] = true
		switch sel.Sel.Name {
		case "Query", "Params":
			if len(call.Args) < 1 {
				a.fail(call, "PARAMETER", "parameter key must be a string literal")
			}
			name, ok := literal(call.Args[0])
			if !ok {
				a.fail(call, "PARAMETER", "parameter key must be a string literal")
			}
			if sel.Sel.Name == "Params" && !declared[name] {
				a.fail(call, "PARAMETER", "unknown path parameter "+name)
			}
			if sel.Sel.Name == "Query" && !seen[name] {
				query = append(query, header{name, a.loc(call), false})
				seen[name] = true
			}
		case "Queries":
			a.fail(call, "QUERY", "Queries is unsupported")
		case "Body", "BodyParser":
			if method == "GET" || method == "DELETE" {
				a.fail(call, "BODY", "request body is unsupported for "+method)
			}
		case "Status", "JSON", "Bind":
		default:
			if method == "GET" || method == "DELETE" {
				a.fail(call, "HANDLER", "unsupported context method "+sel.Sel.Name)
			}
		}
		return true
	})
	ast.Inspect(fn.Body, func(n ast.Node) bool {
		if id, ok := n.(*ast.Ident); ok && a.object(id) == ctx && !allowed[id.Pos()] {
			a.fail(id, "HANDLER", "context cannot escape to an unsupported operation")
		}
		if call, ok := n.(*ast.CallExpr); ok {
			if sel, ok := call.Fun.(*ast.SelectorExpr); ok {
				if bind, ok := sel.X.(*ast.CallExpr); ok {
					if bs, ok := a.method(bind, "Bind"); ok && a.typedContext(bs.X, ctx) {
						if sel.Sel.Name == "Query" {
							a.fail(call, "QUERY", "Bind().Query is unsupported")
						}
						if method == "GET" || method == "DELETE" {
							a.fail(call, "BODY", "request body is unsupported for "+method)
						}
					}
				}
			}
		}
		return true
	})
	bodyless := method == "GET" || method == "DELETE"
	if !bodyless && fn.Recv != nil {
		return fn, query, nil
	}
	s := &handlerState{ctx: ctx, responses: []response{}, strings: map[types.Object]bool{}}
	var kept []ast.Stmt
	var lastQuery types.Object
	for _, stmt := range fn.Body.List {
		switch n := stmt.(type) {
		case *ast.AssignStmt:
			if len(n.Lhs) == 1 && len(n.Rhs) == 1 {
				call, ok := n.Rhs[0].(*ast.CallExpr)
				if ok {
					sel, ok := call.Fun.(*ast.SelectorExpr)
					id, named := n.Lhs[0].(*ast.Ident)
					if ok && named && n.Tok == token.DEFINE && (sel.Sel.Name == "Query" || sel.Sel.Name == "Params") && a.typedContext(sel.X, ctx) {
						lastQuery = a.object(id)
						s.strings[lastQuery] = true
						continue
					}
				}
			}
		case *ast.IfStmt:
			cond, ok := n.Cond.(*ast.BinaryExpr)
			if ok && cond.Op == token.EQL && n.Init == nil && n.Else == nil && lastQuery != nil {
				id, named := cond.X.(*ast.Ident)
				value, literalValue := literal(cond.Y)
				if named && a.object(id) == lastQuery && literalValue && value == "" {
					r := a.early(n, s)
					if r.Status < 400 || r.Status >= 500 {
						a.fail(n, "GUARD", "query guard must return a 4xx response")
					}
					s.responses = append(s.responses, r)
					lastQuery = nil
					continue
				}
			}
		case *ast.ReturnStmt:
			if bodyless {
				s.responses = append(s.responses, a.response(n, s))
				continue
			}
		}
		lastQuery = nil
		if bodyless {
			a.fail(stmt, "HANDLER", "unsupported bodyless handler statement")
		}
		kept = append(kept, stmt)
	}
	if !bodyless {
		copyFn := *fn
		copyBody := *fn.Body
		copyBody.List = kept
		copyFn.Body = &copyBody
		return &copyFn, query, s.responses
	}
	if len(s.responses) == 0 {
		a.fail(fn, "RESPONSE", "handler has no JSON returns")
	}
	return fn, query, s.responses
}
