#!/usr/bin/env bash
# Runs the Atlassian Forge CLI with a Node.js version the CLI supports (Node 24).
# Usage (from anywhere): scripts/forge.sh <forge args...>
# Examples: scripts/forge.sh login | scripts/forge.sh lint | scripts/forge.sh deploy -e development
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if command -v cygpath >/dev/null 2>&1; then
  ROOT="$(cygpath -u "$ROOT")"
fi

NODE_BIN="${FORGE_NODE:-}"
if [ -z "$NODE_BIN" ]; then
  for candidate in \
    "$ROOT/.tools/node24/node_modules/node/bin/node.exe" \
    "$ROOT/.tmp/node24/node_modules/node/bin/node.exe"; do
    if [ -f "$candidate" ]; then
      NODE_BIN="$candidate"
      break
    fi
  done
fi
if [ -z "$NODE_BIN" ] || [ ! -f "$NODE_BIN" ]; then
  echo "[forge.sh] Node 24 not found; bootstrapping into .tools/node24 ..." >&2
  mkdir -p "$ROOT/.tools/node24"
  if [ ! -f "$ROOT/.tools/node24/package.json" ]; then
    printf '{"name":"forge-node24","private":true}\n' > "$ROOT/.tools/node24/package.json"
  fi
  (cd "$ROOT/.tools/node24" && npm install --no-audit --no-fund node@24 >/dev/null 2>&1)
  NODE_BIN="$ROOT/.tools/node24/node_modules/node/bin/node.exe"
fi
if [ ! -f "$NODE_BIN" ]; then
  echo "[forge.sh] Could not find a Node 24 binary. Install Node 24 or set FORGE_NODE." >&2
  exit 1
fi

CLI_JS="${FORGE_CLI_JS:-}"
if [ -z "$CLI_JS" ]; then
  GLOBAL_ROOT="$(npm root -g 2>/dev/null | tr -d '\r' || true)"
  if command -v cygpath >/dev/null 2>&1 && [ -n "$GLOBAL_ROOT" ]; then
    GLOBAL_ROOT="$(cygpath -u "$GLOBAL_ROOT")"
  fi
  for candidate in \
    "${GLOBAL_ROOT:-/nonexistent}/@forge/cli/out/bin/cli.js" \
    "$ROOT/app/node_modules/@forge/cli/out/bin/cli.js" \
    "$ROOT/node_modules/@forge/cli/out/bin/cli.js"; do
    if [ -f "$candidate" ]; then
      CLI_JS="$candidate"
      break
    fi
  done
fi
if [ -z "$CLI_JS" ] || [ ! -f "$CLI_JS" ]; then
  echo "[forge.sh] Forge CLI not found; installing @forge/cli@16.2.0 globally ..." >&2
  npm install -g @forge/cli@16.2.0 >/dev/null 2>&1 || true
  GLOBAL_ROOT="$(npm root -g 2>/dev/null | tr -d '\r' || true)"
  if command -v cygpath >/dev/null 2>&1 && [ -n "$GLOBAL_ROOT" ]; then
    GLOBAL_ROOT="$(cygpath -u "$GLOBAL_ROOT")"
  fi
  CLI_JS="${GLOBAL_ROOT:-/nonexistent}/@forge/cli/out/bin/cli.js"
fi
if [ ! -f "$CLI_JS" ]; then
  echo "[forge.sh] Could not locate Forge CLI. Install it with: npm install -g @forge/cli" >&2
  exit 1
fi

export FORGE_DISABLE_ANALYTICS="${FORGE_DISABLE_ANALYTICS:-1}"
export FORGE_NON_INTERACTIVE="${FORGE_NON_INTERACTIVE:-auto}"

# Optional local login (FORGE_EMAIL / FORGE_API_TOKEN) can live outside the repo in the user profile.
ENV_FILE="${PREMORTEN_FORGE_ENV_FILE:-$HOME/.premorten-forge-env}"
if [ -f "$ENV_FILE" ] && { [ -z "${FORGE_EMAIL:-}" ] || [ -z "${FORGE_API_TOKEN:-}" ]; }; then
  while IFS='=' read -r key value || [ -n "$key" ]; do
    value="${value%$'\r'}"
    case "$key" in
      FORGE_EMAIL|FORGE_API_TOKEN)
        if [ -n "$value" ] && [ -z "$(eval "printf '%s' \"\${$key:-}\"")" ]; then
          export "$key=$value"
        fi
        ;;
    esac
  done < "$ENV_FILE"
fi

cd "$ROOT/app"
exec "$NODE_BIN" "$CLI_JS" "$@"
