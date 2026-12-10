<!-- Modified by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md -->
# Contributing

Thanks for helping with Grok Video Studio. Bug reports, fixes, translations and documentation are all welcome.

## Before you start

- **Bigger changes:** coordinate with the maintainers in the private fork before starting.
- **Security bugs:** never in a public issue. See [SECURITY.md](SECURITY.md).

## Run it

```bash
npm ci
npm run dev
```

The editor opens on http://localhost:5177. You also need ffmpeg on the PATH and Chrome or Edge installed (for exporting titles). See the README for transcription and the optional keys.

## Check your change

```bash
npm run typecheck
npm test
npm run test:diff
npm run test:edit
npm run build
```

Run all five checks. Then try the change in the editor itself, in Hebrew (right to left) and in English.

## Style

- TypeScript, strict. Match the formatting of the code around your change (2 spaces, single quotes, long lines are fine).
- Every edit goes through the operations in `shared/ops.ts`, so the editor, the REST API and the MCP server all see the same change. A new feature usually needs an operation, a REST route, an MCP tool and a line in `docs/API.md` / `docs/MCP.md`.
- Interface text is in both Hebrew and English (`src/i18n.ts`).
- One logical change per pull request, with a description of what changed and why.
