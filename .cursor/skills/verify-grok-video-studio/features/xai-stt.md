<!-- Modified by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md -->
# xAI speech-to-text settings

## Sub-features

Captions can select the optional xAI Grok cloud provider and its `grok-voice-transcribe-2.0` model. It uses the key shared with the AI agent, with environment precedence. The UI reports status without exposing the key. The adapter sends timed-word multipart audio with optional filler-word handling, skips silence and malformed token text, and sanitizes provider errors.

## How to get to it (user POV)

Open a project, then open Captions and its Transcription engine settings. Select xAI Grok in the cloud provider menu. Leave the key unset during verification.

## Driving it with curl and mocked HTTP

Preconditions: Complete Launch and Doctor. Use the isolated shell for HTTP and the provider mocks for adapter tests.

```bash
base="http://127.0.0.1:$(cat "$run/port")"
curl --noproxy '*' -fsS -X PUT "$base/api/settings" -H 'Content-Type: application/json' \
  --data '{"transcription":{"provider":"xai","engine":"auto"}}' |
  jq '{transcription, status}'
node_modules/.bin/tsx --test tests/xai-stt.test.ts
```

Expect `provider: "xai"`, `hasKey: false`, an empty `keyHint`, and `status.cloud: false`. The fixture tests check field order, word mappings, silence, bad timestamps, credential source, size, provider-specific cache misses and sanitized error paths.

## Gotchas

Keep the scratch agent key empty. The Captions form cannot persist a separate xAI key. The active local engine may still be checking when the settings page opens.
