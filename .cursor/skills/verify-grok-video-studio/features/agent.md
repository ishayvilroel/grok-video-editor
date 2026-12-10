<!-- Modified by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md -->
# AI agent defaults, credentials and errors

## Sub-features

Fresh agent settings select xAI Grok and resolve `grok-4.7` as the provider default. The AI tab displays when its xAI key comes from `XAI_API_KEY`. OpenAI, Groq and custom servers require their own model selections. Custom keyless discovery uses the configured custom server. The studio maps upstream xAI chat failures to 502, with model guidance for 400 and 404.

## How to get to it (user POV)

Open a project and select the AI agent tab, then open settings. The provider menu, model field, API key status and model-list button appear there. The translation feature reads the same agent provider and model.

## Driving it with curl and mocked chat

Preconditions: Complete Launch and Doctor. Use the fresh scratch settings for status and mocked provider HTTP for chat or translation.

```bash
base="http://127.0.0.1:$(cat "$run/port")"
curl --noproxy '*' -fsS "$base/api/agent/settings" |
  jq '{provider, model, xai: (.providers[] | select(.id == "xai"))}'
curl --noproxy '*' -sS -i "$base/api/agent/models"
node_modules/.bin/tsx --test tests/agent-default.test.ts
```

Expect an empty saved `model`, xAI `defaultModel: "grok-4.7"`, and `keyFromEnv: false`. Keyless xAI discovery returns HTTP 400. Mock tests cover environment precedence and status, provider switches, keyed tool-call round trips and plan approval, malformed tool arguments, translation and sanitized errors.

## Gotchas

The model shown as a default is separate from the saved model. This allows the provider switch to clear the previous selection.
