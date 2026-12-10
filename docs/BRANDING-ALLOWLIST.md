<!-- Modified by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md -->
# Branding allowlist

The upstream legal and trademark documents `LICENSE` and `TRADEMARK.md` may refer to the original project. The only other allowed references are the entries below and this document’s listing of them.

| File | Allowed lines |
| --- | --- |
| `README.md` | The linked credit “based on YUV.AI Studio by Yuval Avidani” to `https://github.com/hoodini/yuv-studio` |
| `src/components/About.tsx` | The same linked credit in the About dialog |
| `CHANGES.md` | The equivalent linked credit in the opening modification notice |
| `package.json` | The original author field, “Yuval Avidani” |
| `docs/AI_INSTALL_PROMPT.md` | One ffmpeg example using `yuv420p` |
| `docs/ARCHITECTURE.md` | One export diagram label using `yuv420p` |
| `server/export.ts` | Nine `yuv420p` lines and one `yuva444p` line for ffmpeg |
| `server/matte.py` | Two `yuva420p` lines for ffmpeg |
| `server/media.ts` | One `yuva` pixel-format prefix check and one `yuv420p` ffmpeg argument |

Run `npm test` from the repository root to check the allowlist and the media inventory. The tests scan tracked and unignored files in a Git checkout and walk the files in an unpacked snapshot, skipping dependency, build, and Git metadata directories. The text scan skips private runtime data and environment files. The only repository media are `mark.svg`, `wordmark.svg`, `icon-192.png`, `icon-512.png`, and `icon-maskable-512.png` in `public/brand/`.
