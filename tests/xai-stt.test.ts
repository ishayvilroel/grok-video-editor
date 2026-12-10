// Modified by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, afterEach, test } from 'node:test';
import type { Asset } from '../shared/types';
import silence from './fixtures/xai-stt-silence.json';
import spoken from './fixtures/xai-stt-words.json';

const scratch = mkdtempSync(path.join(tmpdir(), 'grok-stt-test-'));
process.env.STUDIO_DATA = scratch;
// Keep the real Python probe deterministic on machines with faster-whisper installed.
process.env.STUDIO_PYTHON = path.join(scratch, 'missing-python');
delete process.env.XAI_API_KEY;
delete process.env.STUDIO_STT_KEY;
const apiKey = 'test-only-credential';
const endpoint = 'https://api.x.ai/v1/stt';
const originalFetch = globalThis.fetch;
const unexpected: string[] = [];
let expected: ((init: RequestInit) => Response | Promise<Response>) | undefined;
globalThis.fetch = async (input, init) => {
  const url = input instanceof Request ? input.url : String(input);
  if (url === endpoint && init?.method === 'POST' && expected) {
    const respond = expected;
    expected = undefined;
    return respond(init);
  }
  unexpected.push(url);
  throw new Error('Unexpected network request in STT test');
};
afterEach(() => {
  delete process.env.XAI_API_KEY;
  delete process.env.STUDIO_STT_KEY;
  for (const file of ['agent.json', 'settings.json']) rmSync(path.join(scratch, file), { force: true });
  assert.deepEqual(unexpected.splice(0), []);
  assert.equal(expected, undefined, 'The expected xAI request was never made');
});
after(() => {
  globalThis.fetch = originalFetch;
  rmSync(scratch, { recursive: true, force: true });
});

const { xaiTranscribe } = await import('../server/sttXai');
const { loadSettings, publicSettings, saveSettings, sttConfig } = await import('../server/settings');
const { assetCache } = await import('../server/media');
const { checkPython, pickEngine, transcribe, transcriptionStatus } = await import('../server/transcribe');

const audio = new Uint8Array([23, 42, 64]);
const send = (overrides: Partial<Parameters<typeof xaiTranscribe>[0]> = {}) => xaiTranscribe({ audio, filename: 'clip.mp3', apiKey, lang: 'en', ...overrides });
const words = [{ text: 'Hello', t0: 0.01, t1: 0.38 }, { text: 'world', t0: 0.5, t1: 0.9 }];

test('xAI sends model, language and filler option before the file, and maps sorted words', async () => {
  expected = async (init) => {
    const headers = new Headers(init.headers);
    assert.equal(headers.get('authorization'), `Bearer ${apiKey}`);
    assert.equal(headers.has('content-type'), false);
    const body = init.body;
    assert.ok(body instanceof FormData);
    assert.deepEqual([...body.keys()], ['model', 'language', 'filler_words', 'file']);
    assert.equal(body.get('model'), 'grok-voice-transcribe-2.0');
    assert.equal(body.get('language'), 'en');
    assert.equal(body.get('filler_words'), 'true');
    const file = body.get('file');
    assert.ok(file instanceof File);
    assert.equal(file.name, 'clip.mp3');
    assert.deepEqual(new Uint8Array(await file.arrayBuffer()), audio);
    return Response.json(spoken);
  };
  assert.deepEqual(await send({ verbatim: true }), { language: 'en', words });
});

test('xAI omits language and filler fields for ordinary auto-detection', async () => {
  expected = (init) => {
    const body = init.body;
    assert.ok(body instanceof FormData);
    assert.deepEqual([...body.keys()], ['model', 'file']);
    return Response.json(silence);
  };
  assert.deepEqual(await send({ lang: 'auto', audio: new Blob([audio], { type: 'audio/mpeg' }) }), { language: 'en', words: [] });
});

test('xAI rejects text without word timestamps', async () => {
  for (const timings of [undefined, null, {}, [], [{ text: ' ' }]]) {
    expected = () => Response.json({ text: 'Hello', words: timings });
    await assert.rejects(send(), /xAI returned no word timestamps/);
  }
});

test('xAI treats missing timings and blank or absent text as silence', async () => {
  for (const payload of [{}, { text: '' }, { text: ' ' }, { words: null }]) {
    expected = () => Response.json(payload);
    assert.deepEqual(await send(), { language: 'en', words: [] });
  }
});

test('xAI skips null and non-string tokens alongside timed words', async () => {
  expected = () => Response.json({
    ...spoken,
    words: [null, { text: null, start: null }, { text: 7 }, {}, ...spoken.words],
  });
  assert.deepEqual(await send(), { language: 'en', words });
});

test('xAI rejects null, nonnumeric, nonfinite, negative and reversed timestamps', async () => {
  for (const [start, end] of [[null, 1], [0, null], [0, '1'], [0, NaN], [-0.1, 1], [0, -1], [1, 0.1]]) {
    expected = () => Response.json({ text: 'Hello', words: [{ text: 'Hello', start, end }] });
    await assert.rejects(send(), /xAI returned invalid word timestamps/);
  }
  // JSON allows a numeric exponent that is outside JavaScript's finite range.
  expected = () => new Response('{"text":"Hello","words":[{"text":"Hello","start":0,"end":1e400}]}');
  await assert.rejects(send(), /xAI returned invalid word timestamps/);
});

test('xAI errors for malformed JSON without echoing provider content', async () => {
  expected = () => new Response(`{"private": "${apiKey}`);
  await sanitizedError(send(), /invalid JSON/);
  expected = () => Response.json(null);
  await sanitizedError(send(), /invalid transcription response/);
});

async function sanitizedError(result: Promise<unknown>, message: RegExp) {
  await assert.rejects(result, (error: Error) => {
    assert.match(error.message, message);
    assert.equal(error.message.includes(apiKey), false);
    assert.equal(error.cause, undefined);
    return true;
  });
}

for (const [status, message] of [
  [400, /400.*language/],
  [401, /401.*API key/],
  [403, /403.*access/i],
  [413, /413.*too large/],
  [429, /429.*rate limit/],
  [500, /500.*unavailable/],
  [503, /503.*unavailable/],
] as const) {
  test(`xAI sanitizes HTTP ${status} errors`, async () => {
    expected = () => new Response(`The server echoed ${apiKey}`, { status, statusText: apiKey });
    await sanitizedError(send(), message);
  });
}

test('xAI sanitizes network and timeout failures and passes a cancellable signal to fetch', async () => {
  expected = () => { throw new Error(apiKey); };
  await sanitizedError(send(), /Could not reach xAI/);
  await sanitizedError(send({ fetchImpl: () => { throw new Error(apiKey); } }), /Could not reach xAI/);
  expected = () => { throw new Error(apiKey, { cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } }); };
  await sanitizedError(send(), /xAI transcription timed out/);
  const controller = new AbortController();
  expected = (init) => new Promise((_, reject) => {
    assert.equal(init.signal?.aborted, false);
    init.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
    controller.abort(new DOMException(apiKey, 'TimeoutError'));
  });
  await sanitizedError(send({ signal: controller.signal }), /xAI transcription timed out/);
});

test('automatic Hebrew or unknown speech requires local Whisper, including while its availability is unknown', () => {
  for (const language of ['he', 'auto'] as const) {
    assert.equal(pickEngine('auto', language, { local: true, cloud: true }), 'local');
    assert.equal(pickEngine('auto', language, { local: false, cloud: true }), null);
    assert.equal(pickEngine('auto', language, { local: undefined, cloud: true }), null);
    assert.equal(pickEngine('cloud', language, { local: false, cloud: true }), 'cloud');
  }
  assert.equal(pickEngine('auto', 'en', { local: false, cloud: true }), 'cloud');
});

test('transcription settings can read the shared xAI key without loading the chat agent', () => {
  const loader = `
    export async function resolve(specifier, context, nextResolve) {
      const result = await nextResolve(specifier, context);
      if (new URL(result.url).pathname.endsWith('/server/agent.ts')) {
        throw new Error('Transcription settings loaded the chat agent');
      }
      return result;
    }
  `;
  writeFileSync(path.join(scratch, 'agent.json'), JSON.stringify({ keys: { xai: apiKey } }));
  execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { register } from 'node:module';
    register(${JSON.stringify(`data:text/javascript,${encodeURIComponent(loader)}`)});
    globalThis.fetch = () => { throw new Error('Unexpected fetch'); };
    const { saveSettings, sttConfig } = await import('./server/settings.ts');
    saveSettings({ transcription: { provider: 'xai' } });
    assert.equal(sttConfig().apiKey, ${JSON.stringify(apiKey)});
  `], { cwd: new URL('../', import.meta.url), timeout: 10_000 });
});

test('xAI STT only uses the shared xAI key and cannot persist one in captions settings', async () => {
  const { saveAgentSettings } = await import('../server/agent');
  process.env.STUDIO_STT_KEY = 'not-an-xai-key';
  saveSettings({ transcription: { provider: 'openai', apiKey: 'another-provider-key', model: 'other-model' } });
  saveSettings({ transcription: { provider: 'xai', apiKey: 'ignored-key', model: 'ignored-model' } });
  assert.equal(loadSettings().transcription.apiKey, '');
  assert.equal(sttConfig().apiKey, '');
  assert.equal(sttConfig().model, 'grok-voice-transcribe-2.0');
  assert.equal(publicSettings().transcription.hasKey, false);
  saveAgentSettings({ provider: 'xai', key: apiKey });
  assert.equal(sttConfig().apiKey, apiKey);
  const publicState = publicSettings().transcription;
  assert.equal(publicState.hasKey, true);
  assert.equal(publicState.keyHint, '');
  process.env.XAI_API_KEY = 'environment-credential';
  assert.equal(sttConfig().apiKey, 'environment-credential');
  saveSettings({ transcription: { provider: 'xai', apiKey: 'still-ignored' } });
  assert.equal(loadSettings().transcription.apiKey, '');
});

test('unknown STT providers cannot transfer a saved credential to the default provider', () => {
  writeFileSync(path.join(scratch, 'settings.json'), JSON.stringify({ transcription: { provider: 'toString', apiKey } }));
  const settings = loadSettings().transcription;
  assert.equal(settings.provider, 'openai');
  assert.equal(settings.apiKey, '');
});

function audioFixture(): Asset {
  const pcmBytes = 32_000;
  const wav = Buffer.alloc(44 + pcmBytes);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16_000, 24);
  wav.writeUInt32LE(32_000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(pcmBytes, 40);
  const file = path.join(scratch, 'silence.wav');
  writeFileSync(file, wav);
  return { id: 'synthetic-audio', name: 'silence.wav', kind: 'audio', path: file, duration: 1, hasAudio: true, thumbs: 0, size: wav.length };
}

test('Hebrew auto waits for Python and serves a transcript already on disk even without Python', async () => {
  const asset = audioFixture();
  const cache = path.join(assetCache(asset.id), 'transcript.he.json');
  const cached = { language: 'he', model: 'ivrit-ai/whisper-large-v3-turbo-ct2', device: 'cpu', words: [{ text: 'שלום', t0: 0, t1: 1 }] };
  saveSettings({ transcription: { engine: 'auto', provider: 'xai' } });
  process.env.XAI_API_KEY = apiKey;
  writeFileSync(cache, JSON.stringify(cached));
  const originalPath = process.env.PATH;
  process.env.PATH = scratch;
  try {
    assert.equal(transcriptionStatus().checking, true);
    assert.deepEqual(await transcribe(asset, 'he', () => {}), cached);
    assert.equal(transcriptionStatus().checking, false);
    assert.equal(transcriptionStatus().local, false);
    rmSync(cache);
    await assert.rejects(transcribe(asset, 'he', () => {}), /Local transcription needs Python with faster-whisper/);
    assert.deepEqual(unexpected, []);
  } finally {
    if (originalPath === undefined) delete process.env.PATH;
    else process.env.PATH = originalPath;
  }
});

test('automatic English reuses a local transcript when only cloud is available', async () => {
  const asset = audioFixture();
  const cache = path.join(assetCache(asset.id), 'transcript.en.json');
  const cached = { language: 'en', model: 'large-v3', device: 'cpu', engine: 'local', words };
  saveSettings({ transcription: { engine: 'auto', provider: 'xai' } });
  process.env.XAI_API_KEY = apiKey;
  const originalPath = process.env.PATH;
  process.env.PATH = scratch;
  try {
    assert.equal(await checkPython(), null);
  } finally {
    if (originalPath === undefined) delete process.env.PATH;
    else process.env.PATH = originalPath;
  }
  assert.equal(transcriptionStatus().willUseByLanguage.en, 'cloud');
  writeFileSync(cache, JSON.stringify(cached));
  assert.deepEqual(await transcribe(asset, 'en', () => {}), cached);
  assert.deepEqual(unexpected, []);
});

test('explicit xAI cloud Hebrew fails before preparing audio or fetching', async () => {
  saveSettings({ transcription: { engine: 'cloud', provider: 'xai' } });
  process.env.XAI_API_KEY = apiKey;
  const asset = { ...audioFixture(), path: path.join(scratch, 'missing.wav') };
  const message = /xAI does not list Hebrew; use the local ivrit.ai engine/;
  await assert.rejects(transcribe(asset, 'he', () => assert.fail('Audio preparation started')), message);
  await assert.rejects(send({ lang: 'he' }), message);
  assert.equal(transcriptionStatus().willUseByLanguage.he, null);
  assert.deepEqual(unexpected, []);
});

test('switching cloud provider or model regenerates the transcript through xAI and then reuses it', async () => {
  const asset = audioFixture();
  const cache = path.join(assetCache(asset.id), 'transcript.en.json');
  saveSettings({ transcription: { engine: 'cloud', provider: 'xai' } });
  process.env.XAI_API_KEY = apiKey;
  for (const model of ['openai:whisper-1', 'xai:grok-voice-transcribe-1.0']) {
    writeFileSync(cache, JSON.stringify({ language: 'en', model, device: 'cloud', engine: 'cloud', words: [{ text: 'stale', t0: 0, t1: 1 }] }));
    expected = (init) => {
      assert.equal(new Headers(init.headers).get('authorization'), `Bearer ${apiKey}`);
      const body = init.body;
      assert.ok(body instanceof FormData);
      const file = body.get('file');
      assert.ok(file instanceof File);
      assert.equal(file.type, 'audio/mpeg');
      assert.ok(file.size > 0 && file.size < 25_000_000);
      return Response.json(spoken);
    };
    const result = await transcribe(asset, 'en', () => {});
    assert.deepEqual(result, { language: 'en', model: 'xai:grok-voice-transcribe-2.0', device: 'cloud', engine: 'cloud', words });
    assert.deepEqual(await transcribe(asset, 'en', () => {}), result);
  }
});
