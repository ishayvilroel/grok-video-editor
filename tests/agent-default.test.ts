// Modified by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, beforeEach, test } from 'node:test';

const studioData = mkdtempSync(join(tmpdir(), 'grok-agent-test-'));
process.env.STUDIO_DATA = studioData;
const previousKey = process.env.XAI_API_KEY;
delete process.env.XAI_API_KEY;

const studio = 'http://studio.test';
const xai = 'https://api.x.ai/v1';
const key = 'mock-xai-credential';
const replies = new Map<string, (init?: RequestInit) => Response>();
const unexpected: string[] = [];
const previousFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = input instanceof Request ? input.url : String(input);
  const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
  const route = `${method} ${url}`;
  const reply = replies.get(route);
  if (reply) return reply(init);
  unexpected.push(route);
  throw new Error(`Unexpected fetch: ${route}`);
};

const { chat, completeText, listModels, loadAgentSettings, publicAgentSettings, saveAgentSettings, textModel } = await import('../server/agent');
const { newProject } = await import('../shared/ops');
const { saveProject } = await import('../server/store');
const { translateLines } = await import('../server/translate');

beforeEach(() => {
  delete process.env.XAI_API_KEY;
  rmSync(join(studioData, 'agent.json'), { force: true });
  replies.clear();
  unexpected.length = 0;
});
afterEach(() => assert.deepEqual(unexpected, []));
after(() => {
  if (previousKey === undefined) delete process.env.XAI_API_KEY;
  else process.env.XAI_API_KEY = previousKey;
  globalThis.fetch = previousFetch;
  rmSync(studioData, { recursive: true, force: true });
});

type ChatRequest = {
  model: string;
  messages: { role: string; content?: string; tool_call_id?: string }[];
  tools?: { function: { name: string } }[];
};
function mockChat(reply: (req: ChatRequest, signal?: AbortSignal | null) => Response) {
  replies.set(`POST ${xai}/chat/completions`, (init) => {
    assert.equal(new Headers(init?.headers).get('authorization'), `Bearer ${key}`);
    assert.equal(typeof init?.body, 'string');
    assert.ok(!String(init?.body).includes(key), 'Credentials must only appear in the authorization header');
    const request: ChatRequest = JSON.parse(String(init?.body));
    assert.equal(request.model, 'grok-4.7');
    return reply(request, init?.signal);
  });
}
const message = (content: string) => Response.json({ choices: [{ message: { content } }] });
const toolCall = (id: string, name: string, args = '{}') => ({ id, type: 'function', function: { name, arguments: args } });
const toolCalls = (...calls: ReturnType<typeof toolCall>[]) => Response.json({ choices: [{ message: { content: null, tool_calls: calls } }] });
const newTestProject = () => saveProject(newProject('Agent test'));

test('fresh settings use the xAI default model and require a key before discovery', async () => {
  const settings = publicAgentSettings();
  assert.equal(settings.provider, 'xai');
  assert.equal(settings.model, '');
  const provider = settings.providers.find((p) => p.id === 'xai');
  assert.equal(provider?.defaultModel, 'grok-4.7');
  assert.equal(provider?.hasKey, false);
  assert.equal(provider?.keyFromEnv, false);
  await assert.rejects(listModels(), /Add your xAI Grok API key first/);
});

test('saved settings preserve explicit selections and provider-only switches clear the previous model', () => {
  saveAgentSettings({ provider: 'anthropic', model: 'saved-claude-model', key: 'mock-claude-key', planMode: 'always' });
  saveAgentSettings({ rules: ['Keep the opening title.'] });
  assert.deepEqual(textModel(), { ok: true, label: 'Anthropic Claude', model: 'saved-claude-model' });
  assert.equal(loadAgentSettings().planMode, 'always');
  assert.deepEqual(loadAgentSettings().rules, ['Keep the opening title.']);
  saveAgentSettings({ provider: 'xai', key });
  assert.equal(loadAgentSettings().model, '');
  assert.deepEqual(textModel(), { ok: true, label: 'xAI Grok', model: 'grok-4.7' });
  saveAgentSettings({ provider: 'openai', model: 'explicit-new-model' });
  assert.equal(loadAgentSettings().model, 'explicit-new-model');
});

test('other providers with no model selected require their own model', async () => {
  for (const provider of ['openai', 'groq', 'custom'] as const) {
    saveAgentSettings({ provider: 'xai', model: 'grok-4.7' });
    const settings = saveAgentSettings({ provider, baseUrl: 'http://custom.test/v1', key: provider === 'custom' ? '' : 'test-key' });
    assert.equal(settings.model, '');
    assert.equal(settings.providers.find((p) => p.id === provider)?.defaultModel, '');
    assert.deepEqual(textModel(), { ok: false, error: 'Translation uses the model from the AI agent tab. Choose a model there first.' });
    await assert.rejects(chat(newTestProject().id, 'Hello', {}, () => {}, new AbortController().signal, studio, ''), /Choose a model/);
  }
});

test('custom model discovery without a key uses the configured server only', async () => {
  saveAgentSettings({ provider: 'custom' });
  await assert.rejects(listModels(), /Set the server address first/);
  const baseUrl = 'http://custom.test/v1';
  saveAgentSettings({ baseUrl });
  replies.set(`GET ${baseUrl}/models`, (init) => {
    assert.equal(new Headers(init?.headers).has('authorization'), false);
    return Response.json({ data: [{ id: 'custom-model' }] });
  });
  assert.deepEqual(await listModels(), ['custom-model']);
});

test('xAI discovery uses the environment key first and public settings disclose its source', async () => {
  saveAgentSettings({ key: 'mock-saved-xai-credential' });
  assert.equal(publicAgentSettings().providers.find((p) => p.id === 'xai')?.keyFromEnv, false);
  process.env.XAI_API_KEY = key;
  const provider = publicAgentSettings().providers.find((p) => p.id === 'xai');
  assert.equal(provider?.hasKey, true);
  assert.equal(provider?.keyFromEnv, true);
  assert.equal(provider?.keyHint, '');
  let requests = 0;
  replies.set(`GET ${xai}/models`, (init) => {
    requests++;
    assert.equal(new Headers(init?.headers).get('authorization'), `Bearer ${key}`);
    return Response.json({ data: [{ id: 'grok-4.7' }] });
  });
  assert.deepEqual(await listModels(), ['grok-4.7']);
  assert.equal(requests, 1);
});

test('the xAI agent sends both MCP tool results back by call ID and accepts the final answer', async () => {
  process.env.XAI_API_KEY = key;
  const project = newTestProject();
  const calls: string[] = [];
  replies.set(`POST ${studio}/api/activity`, () => Response.json({}));
  replies.set(`GET ${studio}/api/projects/${project.id}/summary`, () => {
    calls.push('get_project');
    return Response.json({ name: project.name });
  });
  replies.set(`GET ${studio}/api/projects/${project.id}/captions`, () => {
    calls.push('get_captions');
    return Response.json([{ text: 'Intro caption' }]);
  });
  let requests = 0;
  mockChat((req) => {
    if (++requests === 1) {
      assert.match(req.messages[0].content ?? '', /Grok Video Studio/);
      assert.ok(req.tools?.some((tool) => tool.function.name === 'get_project'));
      assert.ok(req.tools?.some((tool) => tool.function.name === 'get_captions'));
      return toolCalls(toolCall('project-call', 'get_project'), toolCall('captions-call', 'get_captions'));
    }
    const results = req.messages.filter((m) => m.role === 'tool');
    assert.deepEqual(results.map((m) => m.tool_call_id), ['project-call', 'captions-call']);
    assert.deepEqual(JSON.parse(results[0].content ?? ''), { name: project.name });
    assert.deepEqual(JSON.parse(results[1].content ?? ''), [{ text: 'Intro caption' }]);
    return message('I read the project and its captions.');
  });
  const events: Record<string, unknown>[] = [];
  await chat(project.id, 'What captions are here?', {}, (e) => events.push(e), new AbortController().signal, studio, '');
  assert.equal(requests, 2);
  assert.deepEqual(calls, ['get_project', 'get_captions']);
  assert.deepEqual(events.at(-1), { type: 'text', text: 'I read the project and its captions.' });
});

test('invalid JSON and null arguments return tool errors without applying a plan', async () => {
  process.env.XAI_API_KEY = key;
  let requests = 0;
  mockChat((req) => {
    if (++requests === 1) return toolCalls(toolCall('bad-json', 'propose_plan', '{'), toolCall('null-args', 'propose_plan', 'null'));
    const results = req.messages.filter((m) => m.role === 'tool');
    assert.deepEqual(results.map((m) => m.tool_call_id), ['bad-json', 'null-args']);
    for (const result of results) assert.match(result.content ?? '', /arguments.*JSON object/i);
    return message('I need more information before planning.');
  });
  const events: Record<string, unknown>[] = [];
  await chat(newTestProject().id, 'Plan an edit.', {}, (e) => events.push(e), new AbortController().signal, studio, '');
  assert.equal(requests, 2);
  assert.deepEqual(events, [{ type: 'text', text: 'I need more information before planning.' }]);
});

test('an xAI tool turn continues through the plan approval gate', async () => {
  process.env.XAI_API_KEY = key;
  saveAgentSettings({ planMode: 'always' });
  const project = newTestProject();
  const edit = toolCall('edit-call', 'set_project', '{"name":"Edited name"}');
  let requests = 0;
  let edits = 0;
  mockChat((req) => {
    switch (++requests) {
      case 1: return toolCalls(edit, toolCall('plan-call', 'propose_plan', '{"summary":"Rename the project","steps":["Set the project name"]}'));
      case 2:
        assert.match(req.messages.at(-1)?.content ?? '', /user approved your plan/);
        return toolCalls(toolCall('approved-call', 'set_project', '{"name":"Edited name"}'));
      default: return message('Renamed the project.');
    }
  });
  const events: Record<string, unknown>[] = [];
  const turn = (text: string, approve: boolean) => chat(project.id, text, { approve }, (e) => events.push(e), new AbortController().signal, studio, '');
  await turn('Rename the project.', false);
  assert.equal(requests, 1);
  assert.ok(events.some((event) => event.type === 'result' && event.name === 'set_project' && event.blocked));
  assert.ok(events.some((event) => event.type === 'plan'));
  replies.set(`POST ${studio}/api/activity`, () => Response.json({}));
  replies.set(`POST ${studio}/api/projects/${project.id}/ops`, (init) => {
    edits++;
    assert.deepEqual(JSON.parse(String(init?.body)), { op: 'set_project', args: { name: 'Edited name' } });
    return Response.json({ ok: true });
  });
  await turn('Approved.', true);
  assert.equal(requests, 3);
  assert.equal(edits, 1);
  assert.deepEqual(events.at(-1), { type: 'text', text: 'Renamed the project.' });
});

test('cancelling an xAI chat request ends the turn without emitting an error', async () => {
  process.env.XAI_API_KEY = key;
  const controller = new AbortController();
  let requests = 0;
  mockChat((_req, signal) => {
    requests++;
    assert.equal(signal, controller.signal);
    controller.abort();
    throw signal?.reason;
  });
  const events: Record<string, unknown>[] = [];
  await chat(newTestProject().id, 'Start an edit.', {}, (e) => events.push(e), controller.signal, studio, '');
  assert.equal(requests, 1);
  assert.deepEqual(events, []);
});

test('caption translation uses xAI Grok with no tool definitions by default', async () => {
  process.env.XAI_API_KEY = key;
  let requests = 0;
  mockChat((req) => {
    requests++;
    assert.equal(req.tools, undefined);
    assert.match(req.messages[0].content ?? '', /translate the captions.*English to Hebrew/i);
    assert.match(req.messages[1].content ?? '', /Good morning/);
    return message('{"t":["בוקר טוב"]}');
  });
  assert.deepEqual(await translateLines(['Good morning'], 'he', 'en', () => {}), ['בוקר טוב']);
  assert.equal(requests, 1);
});

test('xAI HTTP and network failures never report the credential or raw provider content', async () => {
  process.env.XAI_API_KEY = key;
  for (const status of [400, 401, 404]) {
    mockChat(() => Response.json({ error: { message: `Rejected ${key}` } }, { status }));
    const safeHttpError = {
      status: 502,
      message: `xAI Grok answered ${status}${status === 401 ? '' : '. Check the model name in the AI tab.'}`,
    };
    await assert.rejects(completeText('Translate', 'Hello'), safeHttpError);
    await assert.rejects(chat(newTestProject().id, 'Hello', {}, () => {}, new AbortController().signal, studio, ''), safeHttpError);
  }
  mockChat(() => { throw new Error(`Network error with ${key}`); });
  const safeNetworkError = (error: Error) => /Could not reach xAI Grok/.test(error.message) && !error.message.includes(key);
  await assert.rejects(completeText('Translate', 'Hello'), safeNetworkError);
  await assert.rejects(chat(newTestProject().id, 'Hello', {}, () => {}, new AbortController().signal, studio, ''), safeNetworkError);
  replies.set(`GET ${xai}/models`, () => { throw new Error(`Network error with ${key}`); });
  await assert.rejects(listModels(), safeNetworkError);
  replies.set(`GET ${xai}/models`, () => new Response(key));
  await assert.rejects(listModels(), (error: Error) => /xAI Grok.*invalid model list/.test(error.message) && !error.message.includes(key));
});
