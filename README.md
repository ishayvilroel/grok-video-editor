<!-- Modified by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md -->
# Grok Video Studio

Grok Video Studio is a self-hosted video editor with a browser timeline, word-timed captions, titles, transitions, and MP4 export. Edit by hand, ask the built-in AI agent to edit the open project, or automate the same operations through REST and MCP.

[based on YUV.AI Studio by Yuval Avidani](https://github.com/hoodini/yuv-studio)

## Run locally

Install Node.js 22.12 or later, ffmpeg and ffprobe, and Chrome, Chromium, or Edge for export. On this private fork, you need repository access to clone the source.

```sh
git clone https://github.com/ishayvilroel/grok-video-studio.git
cd grok-video-studio
npm ci
npm run build
npm start
```

Open <http://127.0.0.1:5177>. Projects, media, and settings live in the local `data/` directory by default. For optional settings, copy `.env.example` to `.env`.

## AI agent and transcription

Manual editing, local transcription, and export require no paid service. The AI agent defaults to xAI Grok with `grok-4.7`. To use Grok, supply your own `XAI_API_KEY` in the environment or enter your own xAI key in the **AI agent** tab. You can also choose another provider or a local model that supports tool calls.

Hebrew transcription uses the local ivrit.ai faster-whisper model by default. Set up faster-whisper through the [transcription guide](docs/TRANSCRIPTION.md). xAI STT is an optional cloud provider that uses the same xAI key. Hebrew is absent from xAI's documented STT language list.

## Guides

- [Editor and shortcuts](docs/USER_GUIDE.md)
- [Captions and transcription](docs/TRANSCRIPTION.md)
- [The built-in AI agent](docs/AGENT.md)
- [Connect an MCP client](docs/MCP.md)
- [REST API](docs/API.md)
- [Voice and AI clips](docs/VOICE.md)
- [Remote access](docs/REMOTE.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Contributing](CONTRIBUTING.md) and [security reports](SECURITY.md)

## License

Grok Video Studio is available under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0-only). The [fork's change notice](CHANGES.md) records modifications to the upstream version.

Under AGPL §13, if you let others use a modified deployment over a network, you must prominently offer every remote user the corresponding source for the deployed version. Give those users access to the fork or an equivalent source download with build instructions. Keep secrets and project media out of the source you provide.

Background removal uses [Robust Video Matting](https://github.com/PeterL1n/RobustVideoMatting) by Shanchuan Lin et al. (GPL-3.0). The studio downloads the model from its official release on first use.
