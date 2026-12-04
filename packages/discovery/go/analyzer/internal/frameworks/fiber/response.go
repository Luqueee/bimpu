package fiber

import (
	"go/ast"
	"go/constant"
	"go/types"
)

func (a *analyzer) response(ret *ast.ReturnStmt, s *handlerState) response {
	if len(ret.Results) != 1 {
		a.fail(ret, "RESPONSE", "expected one JSON response")
	}
	call, ok := ret.Results[0].(*ast.CallExpr)
	if !ok {
		a.fail(ret, "RESPONSE", "expected status JSON response")
	}
	jsonSel, ok := a.method(call, "JSON")
	if !ok || len(call.Args) != 1 {
		a.fail(ret, "RESPONSE", "expected Fiber JSON response")
	}
	statusCall, ok := jsonSel.X.(*ast.CallExpr)
	if !ok {
		a.fail(ret, "RESPONSE", "expected explicit status")
	}
	statusSel, ok := a.method(statusCall, "Status")
	if !ok || len(statusCall.Args) != 1 || !a.isContext(statusSel.X, s) {
		a.fail(ret, "RESPONSE", "expected explicit context status")
	}
	value := a.pkg.TypesInfo.Types[statusCall.Args[0]].Value
	if value == nil || value.Kind() != constant.Int {
		a.fail(statusCall.Args[0], "RESPONSE", "status must be a constant integer")
	}
	statusValue, ok := constant.Int64Val(value)
	if !ok || statusValue < 100 || statusValue > 599 {
		a.fail(statusCall.Args[0], "RESPONSE", "invalid HTTP status")
	}
	status := int(statusValue)
	for _, r := range s.responses {
		if r.Status == status {
			a.fail(ret, "RESPONSE", "duplicate response status")
		}
	}
	obj, ok := call.Args[0].(*ast.CompositeLit)
	if !ok {
		a.fail(ret, "RESPONSE", "expected Fiber Map literal")
	}
	named, ok := a.pkg.TypesInfo.TypeOf(obj).(*types.Named)
	if !ok || named.Obj().Pkg() == nil || named.Obj().Pkg().Path() != fiber || named.Obj().Name() != "Map" {
		a.fail(ret, "RESPONSE", "expected Fiber Map literal")
	}
	props := map[string]any{}
	required := []string{}
	for _, entry := range obj.Elts {
		kv, ok := entry.(*ast.KeyValueExpr)
		if !ok {
			a.fail(entry, "RESPONSE", "expected keyed map entry")
		}
		key, ok := literal(kv.Key)
		if !ok {
			a.fail(entry, "RESPONSE", "response key must be a string literal")
		}
		if _, exists := props[key]; exists {
			a.fail(entry, "RESPONSE", "duplicate response key")
		}
		if value, ok := literal(kv.Value); ok {
			props[key] = map[string]any{"type": "string", "const": value}
		} else if a.bindingErrorValue(kv.Value, s) {
			props[key] = map[string]any{"type": "string"}
		} else if id, ok := kv.Value.(*ast.Ident); ok && s.strings[a.object(id)] {
			props[key] = map[string]any{"type": "string"}
		} else {
			sel, ok := kv.Value.(*ast.SelectorExpr)
			if !ok {
				a.fail(entry, "RESPONSE", "expected literal or bound string field")
			}
			id, ok := sel.X.(*ast.Ident)
			if !ok {
				a.fail(entry, "RESPONSE", "expected proven string field")
			}
			fields := s.fields
			if a.object(id) == s.result && s.found == nil {
				fields = s.resultFields
			} else if a.object(id) != s.local {
				a.fail(entry, "RESPONSE", "expected proven string field")
			}
			selection := a.pkg.TypesInfo.Selections[sel]
			if selection == nil {
				a.fail(entry, "RESPONSE", "unknown field")
			}
			if _, ok := fields[selection.Obj()]; !ok {
				a.fail(entry, "RESPONSE", "field is not JSON-visible")
			}
			props[key] = map[string]any{"type": "string"}
		}
		required = append(required, key)
	}
	sortStrings(required)
	return response{status, a.loc(call), map[string]any{"type": "object", "properties": props, "required": required}}
}
