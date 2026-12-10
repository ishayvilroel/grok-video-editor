<!-- Modified by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md -->
# SRT caption export

## Sub-features

Right-to-left lines receive U+200F marks on download. LTR lines and cue times stay intact. Existing marks are respected and repeated downloads are identical. The cue text stored in the project is preserved.

## How to get to it (user POV)

Open Captions, add a caption with a Hebrew-first line and an English-first line, then download it with the SRT button.

## Driving it with curl and MCP

Preconditions: Complete Launch and Doctor. Use the scratch project created by the helper.

```bash
"$verify" drive "$run" srt
base="http://127.0.0.1:$(cat "$run/port")"
project=$(jq -r .id "$run/project.json")
curl --noproxy '*' -fsS "$base/api/projects/$project/captions.srt" | cmp - "$run/captions.srt"
curl --noproxy '*' -fsS "$base/api/projects/$project/captions"
node_modules/.bin/tsx --test tests/srt-rtl.test.ts
```

The helper creates the scratch project over REST, adds a caption with the MCP `add_caption` tool and checks the attachment headers and exact UTF-8 content. Its first line starts and ends with U+200F. The English-first line and the stored text contain no added marks.

## Gotchas

Right-to-Left Marks are invisible in ordinary terminal output. Use the helper's byte-sensitive assertions or inspect the UTF-8 bytes as `e2 80 8f`.
