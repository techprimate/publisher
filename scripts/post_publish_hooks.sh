#!/usr/bin/env bash
set -euo pipefail

# Emit validated hooks as one JSON line for the workflow matrix.
python3 -c 'import json, sys, yaml; print(json.dumps(((yaml.safe_load(open(sys.argv[1])) or {}).get("hooks") or {}).get("post_publish", [])))' "$1" | jq -ce '
  if type != "array" then error("post_publish must be an array") else
    map(
      if type == "object"
        and .type == "github_workflow_dispatch"
        and (.repository | type == "string" and test("^techprimate/[A-Za-z0-9_.-]+$"))
        and (.workflow | type == "string" and test("^[A-Za-z0-9_.-]+\\.ya?ml$"))
        and (.ref == null or (.ref | type == "string" and test("^[A-Za-z0-9][A-Za-z0-9._/-]*$")))
        and (.inputs == null or (.inputs | type == "object" and all(to_entries[]; (.key | test("^[A-Za-z_][A-Za-z0-9_-]*$")) and (.value | type == "string"))))
      then . else error("invalid post_publish hook") end
    )
  end
'
