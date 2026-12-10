<!-- Modified by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md -->
# Changes from upstream

## 2026-12-10

Grok Video Studio is a modified version of [YUV.AI Studio by Yuval Avidani](https://github.com/hoodini/yuv-studio) at `1a7ce54`.

The fork is distributed under the GNU Affero General Public License v3.0. This document and the dated notices in modified source files record the modifications under AGPL-3.0 §5(a). Modified JSON, the web manifest, and binary files that cannot carry a source comment are covered by this notice. The upstream license and attribution remain in the repository.

### Clean single-commit snapshot

This repository is a clean single-commit snapshot of the fork at commit `a6c4483`. Upstream history, the upstream `CLA.md`, and the upstream `CHANGELOG.md` are not included. The fork keeps the upstream `TRADEMARK.md` unchanged. The snapshot omits the upstream banner, demo media, social preview, and screenshots. Its only media are the Grok Video Studio play mark, wordmark, and icons.

### Branding and distribution — Codex CLI gpt-6.2-sol high

- Adopted the Grok Video Studio name across the editor, mobile UI, login, PWA, docs, package metadata, REST health response, MCP, and agent. The new REST health and MCP identifiers are `grok-video-studio`.
- Replaced the brand artwork with a hand-written play mark and wordmark and regenerated the PWA icons. Removed the upstream banner, social preview, screenshots, and demo media from the fork.
- Updated maintenance and issue links for the fork. Added a Source code link in About and documented the responsibility to offer corresponding source to remote users under AGPL-3.0 §13. Operators must provide every remote user access to the deployed version's corresponding source when the repository is private.
- Renamed the service-worker caches and the session hash namespace. Existing remote browser sessions require sign-in again after upgrading.

### Transcription — Codex CLI gpt-6.2-sol high

- Added the optional xAI STT provider for `grok-voice-transcribe-2.0`, including timed words, filler-word handling, and sanitized request errors. It uses `XAI_API_KEY` or the xAI key saved in AI agent settings.
- Kept explicit Hebrew on local ivrit.ai by default. Automatic engine selection requires local Whisper for Hebrew or when the language must be auto-detected. The policy applies to every configured cloud provider, including OpenAI, Groq, ElevenLabs, xAI and custom providers. It also affects recordings with an unknown language that might turn out to be English. Explicit Cloud remains available where the configured provider supports the requested language.
- Scoped cached cloud transcripts to the selected provider and model and added tests using mocked provider HTTP responses.

### AI agent — Codex CLI gpt-6.2-sol high

- Made xAI Grok with `grok-4.7` the default for fresh AI agent settings and the translation path. Existing saved choices still apply. Changing providers in the editor clears the previously selected model.
- Added coverage for tool-call IDs, malformed tool arguments, the default translation path, and model discovery without a key.

### Build and CI — Codex CLI gpt-6.2-sol high

- Added the Node test runner script, a TypeScript project for tests, and automated branding checks backed by an explicit allowlist.
- Added read-only CI with Node 22, a tracked-path guard, checksum-verified Gitleaks scans of history and checkout, build and test checks, and the npm audit gate. Added ignores for environment file variants with an exception for `.env.example`.
- Disabled the upstream CLA workflow for the private fork by removing its workflow file. The upstream `CLA.md` is not included in this snapshot.

### RTL captions and SRT — GitHub Copilot CLI claude-sonnet-5.5

- Added a shared bidi helper and resolved direction per caption line. Mixed Hebrew, English, numbers and punctuation are ordered for each line. Wrapped lines inherit their paragraph direction, and word highlighting follows the spoken word's visual position.
- Made the typewriter reveal whole graphemes, including niqqud and joined emoji, in reading order. Preview and video export use the same canvas renderer.
- Marked RTL SRT lines with U+200F (Right-to-Left Mark), including a trailing mark where a line ends in punctuation after Latin text. LTR lines, cue timing and stored caption text are preserved.
- Added the bidi, canvas renderer and SRT regression tests. GitHub Copilot CLI used claude-sonnet-5.5 because claude-opus-5.5 was unavailable.

### Dependency audit — GitHub Copilot CLI claude-sonnet-5.5

- Added npm overrides for `cross-spawn ^7.1.2` and `ws ^8.23.2` and regenerated the lockfile. The integration dispatcher resynced the root package name in the lockfile to `grok-video-studio` in `6e78ce3`.

### Review fixes and verification — Codex CLI gpt-6.2-sol high

- Awaited the Python probe on automatic and local transcription requests, then allowed a valid on-disk Hebrew transcript to satisfy the request even when Python is unavailable after a restart. Automatic mode can reuse a transcript from the other engine without contacting a provider. Cloud-to-cloud reuse still requires the same provider and model.
- Accepted xAI silence responses with missing timings and empty or absent text, skipped blank or non-string tokens, and rejected explicit Hebrew on the xAI cloud path before preparing or uploading audio.
- Moved the shared xAI key resolver and agent settings file read into a separate module. The AI tab shows when `XAI_API_KEY` takes precedence over the saved key. xAI chat gateway errors use HTTP 502, and upstream 400 and 404 responses include a short model-name hint.
- Added regression coverage for the above cases and for model selection and discovery on other providers. Padded the maskable launcher icon and verified its glyph against the inner 80% safe circle.
- Pinned the Gitleaks Linux x64 tarball SHA-256 from the release checksum recorded in the prior verification transcript. Added the local verification skill under `.cursor/skills/verify-grok-video-studio/` and recorded evidence in the local verification run.

### Known issues

- Cloud chunk timestamps still assume twenty-minute chunk boundaries. Encoded boundaries can differ, resulting in timestamp drift on long transcripts.
- Concurrent cloud transcription jobs for the same asset still share a chunk directory and can interfere with each other.
- TODO: Pin `actions/checkout` and `actions/setup-node` to full commit SHAs once the exact revisions can be verified. The review had no confirmed offline SHAs, so CI still uses the `v6` tags.
