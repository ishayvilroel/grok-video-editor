#!/usr/bin/env bash
# Modified by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md
set -euo pipefail

here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
root=$(cd -- "$here/../../../.." && pwd)
evidence_root="$root/../evidence/verify"
curl_local=(curl --noproxy '*' --silent --show-error --max-time 10)

require_isolation() {
  awk -F: 'NR > 2 {gsub(/[[:space:]]/, "", $1); if ($1 == "lo") loopback = 1; else outside = 1} END {exit !(loopback && !outside)}' /proc/net/dev ||
    { echo 'Start the skill inside the loopback-only network namespace described in SKILL.md.' >&2; exit 1; }
}

same_process() {
  local stat
  local -a fields
  [[ "$1" =~ ^[1-9][0-9]*$ && -r "/proc/$1/stat" ]] || return 1
  IFS= read -r stat < "/proc/$1/stat" || return 1
  read -ra fields <<< "${stat##*) }"
  [[ "${fields[0]}" != Z && "${fields[19]}" == "$2" ]]
}

get() { "${curl_local[@]}" --fail "$base$1"; }
json() {
  "${curl_local[@]}" --fail -X "$1" -H 'Content-Type: application/json' --data "$3" "$base$2"
}
mcp() {
  "${curl_local[@]}" --fail -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' --data "$1" "$base/mcp"
}
read_run() {
  run=$(realpath -- "${1:?Pass the run directory printed by launch}")
  [[ "$(dirname -- "$run")" == "$(realpath -- "$evidence_root")" && "${run##*/}" == run-* ]]
  read -r port < "$run/port"
  [[ "$port" =~ ^[0-9]+$ ]]
  base="http://127.0.0.1:$port"
  read -r server_pid server_start < "$run/server.pid"
}
ready() {
  same_process "$server_pid" "$server_start" &&
    get /api/health | jq -e '.ok == true and .name == "grok-video-studio"' >/dev/null &&
    get /api/projects | jq -e 'type == "array"' >/dev/null &&
    get / | rg '<title>Grok Video Studio</title>' >/dev/null
}

launch() {
  require_isolation
  test -f "$root/dist/index.html"
  command -v jq >/dev/null
  mkdir -p -- "$evidence_root"
  run=$(mktemp -d "$evidence_root/run-XXXXXXXX")
  run=$(realpath -- "$run")
  scratch=$(mktemp -d /tmp/grok-studio-verify-XXXXXXXX)
  printf '%s\n' "$scratch" > "$run/scratch"
  mkdir -- "$scratch/launch" "$scratch/state"
  ln -s -- "$root/server" "$root/node_modules" "$scratch/launch/"
  cp -- "$root/package.json" "$scratch/launch/package.json"
  port=$(node -e 'const s = require("node:net").createServer(); s.listen(0, "127.0.0.1", () => { console.log(s.address().port); s.close(); });')
  printf '%s\n' "$port" > "$run/port"
  base="http://127.0.0.1:$port"
  local preload
  preload=$(node -e 'console.log(require("node:url").pathToFileURL(process.argv[1]).href)' "$here/record-server.mjs")
  (
    cd -- "$scratch/launch"
    exec env -i PATH="$PATH" LANG=C.UTF-8 HOST=127.0.0.1 PORT="$port" STUDIO_DATA="$scratch/state" \
      STUDIO_VERIFY_PID_FILE="$run/server.pid" NODE_OPTIONS="--import=$preload" \
      npm_config_cache="$scratch/npm-cache" npm start
  ) > "$run/server.log" 2>&1 </dev/null &
  local launcher_pid=$!
  for ((attempt=0; attempt<120; attempt++)); do
    if [[ -s "$run/server.pid" ]]; then
      read -r server_pid server_start < "$run/server.pid"
      if ready 2>/dev/null; then
        printf 'Editor, health and project list ready at %s (server PID %s)\n' "$base" "$server_pid" | tee "$run/launch.txt" >&2
        printf '%s\n' "$run"
        return
      fi
    fi
    kill -0 "$launcher_pid" 2>/dev/null || break
    sleep 0.25
  done
  if [[ -n "${server_pid:-}" ]] && same_process "$server_pid" "$server_start"; then
    kill -TERM "$server_pid"
  else
    kill -TERM "$launcher_pid" 2>/dev/null || true
  fi
  printf 'Launch failed. Server log: %s/server.log\n' "$run" >&2
  return 1
}

doctor() {
  require_isolation
  ready
  get /api/agent/settings | jq -e '.providers[] | select(.id == "xai") | .hasKey == false and .keyFromEnv == false' >/dev/null
  printf 'Ready at %s. Editor, health and project list respond. xAI key absent. Loopback only.\n' "$base"
}

drive_health() {
  get /api/health | tee "$run/health.json" | jq -e '.ok and .name == "grok-video-studio"'
  get /manifest.webmanifest | tee "$run/manifest.json" | jq -e '.name == "Grok Video Studio" and any(.icons[]; .purpose == "maskable")'
  mcp '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"studio-verification","version":"1"}}}' > "$run/mcp-initialize.sse"
  sed -n 's/^data: //p' "$run/mcp-initialize.sse" | jq -e '.result.serverInfo.name == "grok-video-studio"'
  echo 'Editor branding, health, manifest and MCP initialize passed.'
}

drive_xai() {
  json PUT /api/settings '{"transcription":{"provider":"xai","engine":"auto"}}' > "$run/xai-stt.json"
  jq -e '.transcription | .provider == "xai" and .hasKey == false and .keyHint == "" and .defaultModel == "grok-voice-transcribe-2.0"' "$run/xai-stt.json"
  jq -e '.status | .cloud == false and .willUseByLanguage.he != "cloud" and .willUseByLanguage.auto != "cloud"' "$run/xai-stt.json"
  get /api/agent/settings > "$run/agent-settings.json"
  jq -e '.provider == "xai" and .model == "" and any(.providers[]; .id == "xai" and .defaultModel == "grok-4.7" and .hasKey == false and .keyFromEnv == false)' "$run/agent-settings.json"
  local http_status
  http_status=$("${curl_local[@]}" -o "$run/agent-models-no-key.json" -w '%{http_code}' "$base/api/agent/models")
  [[ "$http_status" == 400 ]]
  jq -e '.error | contains("Add your xAI Grok API key")' "$run/agent-models-no-key.json"
  json PUT /api/settings '{"transcription":{"engine":"cloud"}}' > "$run/xai-cloud.json"
  http_status=$("${curl_local[@]}" -o "$run/xai-hebrew-rejected.json" -w '%{http_code}' \
    -H 'Content-Type: audio/webm' --data-binary 'must be rejected before decoding' "$base/api/voice-note?lang=he")
  [[ "$http_status" == 400 ]]
  jq -e '.error | contains("xAI does not list Hebrew; use the local ivrit.ai engine")' "$run/xai-hebrew-rejected.json"
  json PUT /api/settings '{"transcription":{"engine":"auto"}}' > "$run/xai-auto-restored.json"
  echo 'xAI STT no-key status, Hebrew policy and agent defaults passed.'
}

drive_srt() {
  json POST /api/projects '{"name":"RTL verification"}' > "$run/project.json"
  local project payload
  project=$(jq -er .id "$run/project.json")
  payload=$(jq -nc --arg id "$project" --arg text $'שלום OPEN!\nEnglish first שלום.' \
    '{jsonrpc:"2.0",id:2,method:"tools/call",params:{name:"add_caption",arguments:{projectId:$id,start:0,duration:2,text:$text}}}')
  mcp "$payload" > "$run/mcp-add-caption.sse"
  sed -n 's/^data: //p' "$run/mcp-add-caption.sse" | jq -e '.result.content[0].text and .result.isError != true'
  "${curl_local[@]}" --fail -D "$run/captions.headers" "$base/api/projects/$project/captions.srt" > "$run/captions.srt"
  get "/api/projects/$project/captions.srt" | cmp - "$run/captions.srt"
  get "/api/projects/$project/captions" > "$run/captions.json"
  node --input-type=module - "$run" <<'NODE'
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (name) => readFileSync(`${process.argv[2]}/${name}`, 'utf8');
assert.match(read('captions.headers'), /content-type: application\/x-subrip; charset=utf-8/i);
assert.match(read('captions.headers'), /content-disposition: attachment/i);
assert.equal(read('captions.srt').trimEnd(), '1\n00:00:00,000 --> 00:00:02,000\n\u200Fשלום OPEN!\u200F\nEnglish first שלום.');
assert.equal(JSON.parse(read('captions.json'))[0].text, 'שלום OPEN!\nEnglish first שלום.');
console.log('SRT download has the expected RTL markers, timings, and unchanged stored captions.');
NODE
}

cleanup() {
  if same_process "$server_pid" "$server_start"; then
    kill -TERM "$server_pid"
    for ((attempt=0; attempt<60; attempt++)); do
      same_process "$server_pid" "$server_start" || break
      sleep 0.25
    done
    if same_process "$server_pid" "$server_start"; then
      echo "Server PID $server_pid is still running" >&2
      return 1
    fi
  fi
  local scratch
  read -r scratch < "$run/scratch"
  [[ "$scratch" =~ ^/tmp/grok-studio-verify-[a-zA-Z0-9]{8}$ ]]
  rm -rf -- "$scratch"
  printf 'Server PID %s stopped. Scratch removed. Evidence retained in %s.\n' "$server_pid" "$run" | tee "$run/cleanup.txt"
}

case "${1:-}" in
  launch) launch ;;
  doctor) read_run "$2"; doctor ;;
  drive)
    require_isolation
    read_run "$2"
    ready
    case "${3:-all}" in
      health) drive_health ;;
      xai) drive_xai ;;
      srt) drive_srt ;;
      all) drive_health; drive_xai; drive_srt ;;
      *) echo 'Choose health, xai, srt or all.' >&2; exit 2 ;;
    esac ;;
  cleanup) read_run "$2"; cleanup ;;
  *) echo 'Usage: verify.sh launch | doctor RUN | drive RUN [health|xai|srt|all] | cleanup RUN' >&2; exit 2 ;;
esac
