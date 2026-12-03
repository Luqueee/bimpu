#!/usr/bin/env bash
set -eu

scope=docs
seen=false
while IFS= read -r -d '' path; do
  seen=true
  case "$path" in
    README.md|tooling/architecture/README.md|tooling/distribution/README.md|tooling/policies/README.md|tooling/scaffold/README.md) ;;
    *) scope=full ;;
  esac
done

if [ -n "${path:-}" ]; then scope=full; fi
if [ "$seen" = false ]; then scope=full; fi
printf '%s\n' "$scope"
