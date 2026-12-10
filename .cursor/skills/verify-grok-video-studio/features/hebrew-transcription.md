<!-- Modified by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md -->
# Hebrew transcription and cache

## Sub-features

Automatic routing awaits the local Python probe and keeps explicit Hebrew and unknown speech on local Whisper across cloud providers. A usable cached transcript can survive unavailable Python and automatic engine changes. Explicit xAI Cloud with Hebrew displays the local ivrit.ai guidance.

## How to get to it (user POV)

Choose Hebrew in Captions and leave Transcription engine on Automatic. The same engine setting also applies to the AI tab's voice note.

## Driving it with curl and transcription tests

Preconditions: Complete Launch and Doctor. The helper uses a scratch xAI configuration with an empty key.

```bash
"$verify" drive "$run" xai
jq '.status.willUseByLanguage' "$run/xai-stt.json"
cat "$run/xai-hebrew-rejected.json"
node_modules/.bin/tsx --test tests/xai-stt.test.ts
```

The helper temporarily selects explicit Cloud and posts a small body to `/api/voice-note?lang=he`. Expect HTTP 400 with “xAI does not list Hebrew; use the local ivrit.ai engine.” The integration tests call `transcribe()` with no Python, a mocked key and zero fetches, both with and without a cached Hebrew transcript. They also prove local-to-cloud cache reuse and that stale cloud provider or model identities miss the cache when cloud is selected.

## Gotchas

Test accepted speech with the deterministic fixtures. Running actual Whisper can require a model download. The helper restores Automatic after its explicit Cloud test.
