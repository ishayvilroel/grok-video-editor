<!-- Modified by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md -->
# Branding, health and MCP identity

## Sub-features

Grok Video Studio naming in the editor, mobile UI, login, root and render HTML, PWA, docs, API, MCP and package metadata. About retains upstream credit and links to the source. The new play mark and wordmark are SVGs. The maskable launcher PNG keeps its foreground inside the inner 80% safe circle.

## How to get to it (user POV)

Open the editor and its About dialog. The browser exposes the same branding in the mobile layout and when installing the PWA. MCP clients see the studio name while connecting.

## Driving it with curl and MCP

Preconditions: Complete Launch and Doctor and keep the variables `verify` and `run` in the isolated shell.

```bash
"$verify" drive "$run" health
base="http://127.0.0.1:$(cat "$run/port")"
curl --noproxy '*' -fsS "$base/api/health"
curl --noproxy '*' -fsS "$base/manifest.webmanifest"
curl --noproxy '*' -fsS "$base/render.html" | rg '<title>'
curl --noproxy '*' -fsS "$base/mcp" \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  --data '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"manual-check","version":"1"}}}'
node_modules/.bin/tsx --test tests/branding.test.ts tests/maskable-icon.test.ts
```

Health and MCP initialize report `grok-video-studio`. The manifest lists the new name and the maskable PNG. Run the documented branding scan and compare the remaining matches to the exact allowlist. [Branding allowlist](../../../../docs/BRANDING-ALLOWLIST.md)

## Gotchas

The MCP endpoint returns an event stream for this request. Existing remote browser sessions require a fresh sign-in after the namespace change. The Source code link points to the fork. Remote users need access to the deployed corresponding source.
