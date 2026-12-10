<!-- Modified by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md -->
# Security policy

Grok Video Studio runs on your own computer and edits your own media, and it can be opened from other devices through a tunnel (docs/REMOTE.md). A bug in it can expose files, keys or the computer it runs on, so security reports are welcome and taken seriously.

## Reporting a vulnerability

Report vulnerabilities privately to the fork owner, [@ishayvilroel](https://github.com/ishayvilroel), through the [fork’s vulnerability reporting page](https://github.com/ishayvilroel/grok-video-studio/security/advisories/new).

Include what you can:

- the version (or commit) and how the studio was started (local only, or remote with `STUDIO_TOKEN` / Cloudflare Access);
- the steps to reproduce, and what an attacker gains;
- a proof of concept, if you have one.

## What is in scope

- Reading or changing projects, media, settings or keys without the access token when remote access is on.
- Reading files outside the studio's data folder, or running commands, through the REST API, the MCP server or uploaded media.
- Cross-site attacks against the editor (XSS, CSRF, clickjacking).
- Leaks of API keys stored in the studio's settings.

## Out of scope

- A local user, or an AI agent you connected yourself, doing what the studio's tools allow: the studio trusts whoever runs it on `127.0.0.1`.
- Exposing the studio to the internet without `STUDIO_TOKEN` or Cloudflare Access, against docs/REMOTE.md.
- Vulnerabilities in ffmpeg, Chrome, Python or other software the studio calls; please report those upstream.
