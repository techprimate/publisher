#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

cat > "$WORK/valid.yaml" <<'EOF'
package: audiopatch
hooks:
  post_publish:
    - type: github_workflow_dispatch
      repository: techprimate/audiopatch.app
      workflow: update-hal-plugin.yml
      ref: philprime/feat/update-hal-plugin-downloads
      inputs:
        tag: release_tag
    - type: github_workflow_dispatch
      repository: techprimate/another-site
      workflow: refresh.yml
EOF
expected='[{"type":"github_workflow_dispatch","repository":"techprimate/audiopatch.app","workflow":"update-hal-plugin.yml","ref":"philprime/feat/update-hal-plugin-downloads","inputs":{"tag":"release_tag"}},{"type":"github_workflow_dispatch","repository":"techprimate/another-site","workflow":"refresh.yml"}]'
actual="$(bash "$ROOT/scripts/post_publish_hooks.sh" "$WORK/valid.yaml")"
[ "$actual" = "$expected" ] || { echo "Unexpected hooks: $actual" >&2; exit 1; }

printf 'package: audiopatch\n' > "$WORK/empty.yaml"
[ "$(bash "$ROOT/scripts/post_publish_hooks.sh" "$WORK/empty.yaml")" = '[]' ]

assert_rejected() {
  local name="$1" body="$2"
  printf 'package: audiopatch\nhooks:\n  post_publish:\n    - %s\n' "$body" > "$WORK/invalid.yaml"
  if bash "$ROOT/scripts/post_publish_hooks.sh" "$WORK/invalid.yaml" > "$WORK/output" 2>&1; then
    echo "Accepted invalid $name" >&2
    exit 1
  fi
}

assert_rejected 'hook type' 'type: shell'
assert_rejected 'cross-org repository' 'type: github_workflow_dispatch
      repository: other/repo
      workflow: deploy.yml'
assert_rejected 'workflow path' 'type: github_workflow_dispatch
      repository: techprimate/site
      workflow: ../deploy.yml'
assert_rejected 'unsafe ref' 'type: github_workflow_dispatch
      repository: techprimate/site
      workflow: deploy.yml
      ref: "main; echo bad"'
assert_rejected 'non-string input' 'type: github_workflow_dispatch
      repository: techprimate/site
      workflow: deploy.yml
      inputs:
        tag: [release_tag]'

printf 'PASS: optional hooks and refs, multiple dispatches, and invalid hooks\n'
