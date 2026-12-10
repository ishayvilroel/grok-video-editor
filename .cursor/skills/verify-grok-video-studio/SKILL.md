---
name: verify-grok-video-studio
description: Launch a local Grok Video Studio build, check readiness, and verify REST, MCP, xAI settings, and caption export with isolated storage and no external network.
---
<!-- Modified by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md -->

# Verify Grok Video Studio

## Launch

Run from the repository root with Node 22.12 or newer, installed npm dependencies, FFmpeg, Bash, Bubblewrap, curl, jq and ripgrep. Build the editor first. Use one network namespace for the server and HTTP clients so they can communicate on loopback.

```bash
npm run build
bwrap --unshare-net --bind / / --dev /dev -- bash
set -o pipefail
verify=.cursor/skills/verify-grok-video-studio/scripts/verify.sh
run=$("$verify" launch)
trap '"$verify" cleanup "$run"' EXIT
```

The launcher runs `npm start` on a free port bound to `127.0.0.1`, with a fresh `STUDIO_DATA` under `/tmp/grok-studio-verify-*/state`. It starts from a scratch working directory and a fresh environment, so the repository's environment file and inherited provider credentials stay outside the run. The namespace has only a loopback network interface. Launch succeeds once the real server returns the branded editor HTML, health JSON and a usable project list. The last line of output from `launch` is the run directory.

## Doctor

```bash
"$verify" doctor "$run" | tee "$run/doctor.txt"
```

Doctor only reads process state and GET routes. It checks the recorded server PID and start time, the loopback-only namespace, the editor response, health, projects and the absence of an xAI key. Redirect or tee the output yourself when keeping evidence.

## Drive

```bash
"$verify" drive "$run" all | tee "$run/drive.txt"
```

Use `health`, `xai` or `srt` in place of `all` to run a single recipe. These recipes use `GET /api/health`, MCP initialize on `POST /mcp`, settings reads and writes under `/api/settings`, `GET /api/agent/settings`, keyless model discovery, voice-note validation, and scratch project creation with MCP caption editing. SRT verification downloads from `GET /api/projects/:id/captions.srt`. See [feature recipes](features/README.md) for individual curl commands, expected responses and regression checks.

## Evidence

Each run creates a new directory under `../evidence/verify/` relative to this worktree. The launch command prints the run directory.

Keep `server.log`, the launch and cleanup summaries, HTTP response bodies and headers, MCP events, and the downloaded `captions.srt`. `doctor.txt` and `drive.txt` capture the summaries when run as shown above.

## Cleanup

```bash
"$verify" cleanup "$run"
trap - EXIT
test -s "$run/health.json" && test -s "$run/captions.srt" && test -s "$run/cleanup.txt"
exit
```

Cleanup sends SIGTERM only to the recorded server PID after checking its process start time, then waits for it to exit. It removes the generated scratch directory and keeps the run evidence.
