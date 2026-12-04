package fiber

import (
	"go/ast"
	"go/types"
	"reflect"
	"strings"
)

// typedSchema describe tipos JSON admitidos, no reglas de negocio; rechaza codificación personalizada y tipos no demostrados.
func (a *analyzer) typedSchema(n ast.Node, t types.Type, input bool, seen map[types.Type]bool) any {
	if named, ok := t.(*types.Named); ok && named.Obj().Pkg() != nil {
		p, name := named.Obj().Pkg().Path(), named.Obj().Name()
		if p == "time" && name == "Time" {
			return map[string]any{"type": "string"}
		}
		if p == "encoding/json" && name == "RawMessage" {
			a.fail(n, "BODY", "raw JSON field needs a proven scalar decoder")
		}
		if !input {
			for _, name := range []string{"MarshalJSON", "MarshalText"} {
				if method, _, _ := types.LookupFieldOrMethod(t, true, nil, name); method != nil {
					a.fail(n, "SCHEMA", "custom JSON encoding is unsupported")
				}
			}
		}
	}
	if seen[t] {
		a.fail(n, "SCHEMA", "recursive JSON types are unsupported")
	}
	switch v := t.Underlying().(type) {
	case *types.Basic:
		switch {
		case v.Info()&types.IsString != 0:
			return map[string]any{"type": "string"}
		case v.Info()&types.IsBoolean != 0:
			return map[string]any{"type": "boolean"}
		case v.Info()&types.IsInteger != 0:
			return map[string]any{"type": "integer"}
		case v.Info()&types.IsFloat != 0:
			return map[string]any{"type": "number"}
		}
	case *types.Slice:
		if b, ok := v.Elem().Underlying().(*types.Basic); ok && b.Kind() == types.Uint8 {
			a.fail(n, "SCHEMA", "byte slices use base64 JSON encoding")
		}
		seen[t] = true
		item := a.typedSchema(n, v.Elem(), input, seen)
		delete(seen, t)
		return map[string]any{"anyOf": []any{map[string]any{"type": "array", "items": item}, map[string]any{"type": "null"}}}
	case *types.Pointer:
		seen[t] = true
		item := a.typedSchema(n, v.Elem(), input, seen)
		delete(seen, t)
		return map[string]any{"anyOf": []any{item, map[string]any{"type": "null"}}}
	case *types.Struct:
		a.rejectCustomDecoder(n, t)
		seen[t] = true
		defer delete(seen, t)
		props := map[string]any{}
		required := []string{}
		for i := range v.NumFields() {
			f := v.Field(i)
			if !f.Exported() {
				continue
			}
			if f.Embedded() {
				a.fail(n, "SCHEMA", "embedded JSON fields are unsupported")
			}
			parts := strings.Split(reflect.StructTag(v.Tag(i)).Get("json"), ",")
			if parts[0] == "-" {
				continue
			}
			name := parts[0]
			if name == "" {
				name = f.Name()
			}
			omit := false
			for _, opt := range parts[1:] {
				if opt == "omitempty" {
					omit = true
				} else if opt != "" {
					a.fail(n, "SCHEMA", "unsupported JSON tag option")
				}
			}
			if _, exists := props[name]; exists {
				a.fail(n, "SCHEMA", "ambiguous JSON field name")
			}
			props[name] = a.typedSchema(n, f.Type(), input, seen)
			if !input && !omit {
				required = append(required, name)
			}
		}
		sortStrings(required)
		out := map[string]any{"type": "object", "properties": props}
		if len(required) > 0 {
			out["required"] = required
		}
		return out
	}
	a.fail(n, "SCHEMA", "unsupported JSON type: "+t.String())
	return nil
}
