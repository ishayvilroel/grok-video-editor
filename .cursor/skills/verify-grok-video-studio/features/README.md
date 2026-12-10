<!-- Modified by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md -->
# Feature verification recipes

Use the [verification skill](../SKILL.md) to build and launch the app in an isolated namespace before running the HTTP and MCP recipes.

| Feature | Driving it |
| --- | --- |
| [Branding, health and MCP identity](branding.md) | HTTP, MCP and asset tests |
| [xAI speech-to-text settings](xai-stt.md) | HTTP and mocked provider tests |
| [Hebrew transcription policy and cache](hebrew-transcription.md) | HTTP and transcription integration tests |
| [AI agent defaults, credentials and errors](agent.md) | HTTP and mocked chat tests |
| [SRT direction markers](srt.md) | HTTP, MCP and subtitle tests |
| [RTL caption rendering](rtl-rendering.md) | Caption editor, deterministic matrix and optional Chrome check |
| [CI, dependency, and change-record checks](ci.md) | npm, Git and workflow inspection |
