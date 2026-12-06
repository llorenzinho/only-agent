import { EventType, type BaseEvent, type Message } from '@ag-ui/client';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { api, type Host } from './host';
import { FakeAgent, say, toolCall } from './test/fakeAgent';
import { trim, useAgUi } from './useAgUi';

let unregister = () => {};
beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ exhausted: false, resets_at: '2026-12-07T00:00:00Z' }))));
});
afterEach(() => {
  unregister();
  vi.unstubAllGlobals();
});

function makeHost(overrides: Partial<Host> = {}): Host {
  return {
    tools: [
      {
        name: 'scroll_to_section',
        description: 'Scroll',
        parameters: { type: 'object', properties: { id: { type: 'string' } } },
        handler: vi.fn(() => undefined),
      },
      {
        name: 'open_link',
        description: 'Open a link',
        parameters: { type: 'object', properties: { url: { type: 'string' } } },
        confirm: ({ url }) => `Open ${String(url)}?`,
        handler: vi.fn(() => undefined),
      },
    ],
    getState: () => ({ section: 'top', lang: 'en' }),
    onState: vi.fn(),
    context: () => [{ description: 'portfolio', value: '{"projects":[]}' }],
    ...overrides,
  };
}

test('frontend tool round trip: run tool in page, send result, get answer', async () => {
  const host = makeHost();
  unregister = api.register(host);
  const agent = new FakeAgent([
    () => [
      ...toolCall('c1', 'scroll_to_section', { id: 'projects' }),
      { type: EventType.STATE_SNAPSHOT, snapshot: { section: 'projects', focus: { kind: 'project', id: 'kargo' } } } as BaseEvent,
    ],
    () => say('a2', 'Here are the projects!'),
  ]);
  const { result } = renderHook(() => useAgUi(agent, '/quota'));

  await act(() => result.current.send('show projects'));

  expect(host.tools[0].handler).toHaveBeenCalledWith({ id: 'projects' });
  expect(host.onState).toHaveBeenCalledWith({ section: 'projects', focus: { kind: 'project', id: 'kargo' } });
  const [first, second] = agent.inputs;
  expect(first.tools?.map((t) => t.name)).toEqual(['scroll_to_section', 'open_link']);
  expect(first.tools?.[0]).not.toHaveProperty('handler');
  expect(first.context).toEqual([{ description: 'portfolio', value: '{"projects":[]}' }]);
  expect(first.state).toEqual({ section: 'top', lang: 'en' });
  expect(second.messages.at(-1)).toMatchObject({ role: 'tool', toolCallId: 'c1', content: 'ok' });
  expect(result.current.messages.at(-1)).toMatchObject({ role: 'assistant', content: 'Here are the projects!' });
  expect(JSON.parse(sessionStorage.getItem('only-agent:messages')!)).toHaveLength(result.current.messages.length);
});

test('confirm-gated tool: deny skips the handler and tells the agent', async () => {
  const host = makeHost();
  unregister = api.register(host);
  const agent = new FakeAgent([() => toolCall('c1', 'open_link', { url: 'https://github.com' }), () => say('a2', 'No problem.')]);
  const { result } = renderHook(() => useAgUi(agent, '/quota'));

  let done!: Promise<void>;
  act(() => {
    done = result.current.send('open github');
  });
  await waitFor(() => expect(result.current.pendingConfirm?.text).toBe('Open https://github.com?'));
  act(() => result.current.pendingConfirm!.resolve(false));
  await act(() => done);

  expect(host.tools[1].handler).not.toHaveBeenCalled();
  expect(agent.inputs[1].messages.at(-1)).toMatchObject({ role: 'tool', content: 'denied by user' });
});

test('confirm returning empty text still asks (fails closed)', async () => {
  const host = makeHost();
  host.tools[1].confirm = () => '';
  unregister = api.register(host);
  const agent = new FakeAgent([() => toolCall('c1', 'open_link', { url: 'https://x' }), () => say('a2', 'ok')]);
  const { result } = renderHook(() => useAgUi(agent, '/quota'));

  let done!: Promise<void>;
  act(() => {
    done = result.current.send('open');
  });
  await waitFor(() => expect(result.current.pendingConfirm?.text).toBe('open_link({"url":"https://x"})?'));
  act(() => result.current.pendingConfirm!.resolve(false));
  await act(() => done);
  expect(host.tools[1].handler).not.toHaveBeenCalled();
});

test('quota: fetched on mount and set by the CUSTOM event', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ exhausted: true, resets_at: '2099-01-01T00:00:00Z' }))));
  const agent = new FakeAgent([
    () => [...say('a1', 'joke'), { type: EventType.CUSTOM, name: 'quota_exhausted', value: { resets_at: '2099-01-02T00:00:00Z' } } as BaseEvent],
  ]);
  const { result } = renderHook(() => useAgUi(agent, '/quota'));
  await waitFor(() => expect(result.current.quota.exhausted).toBe(true));
  await act(() => result.current.send('hi'));
  expect(result.current.quota.resetsAt?.toISOString()).toBe('2099-01-02T00:00:00.000Z');
});

test('trim keeps the tail and starts at a user message', () => {
  const msgs = [
    { id: '1', role: 'user', content: 'a' },
    { id: '2', role: 'assistant', content: 'b' },
    { id: '3', role: 'tool', toolCallId: 'x', content: 'ok' },
    { id: '4', role: 'user', content: 'c' },
    { id: '5', role: 'assistant', content: 'd' },
  ] as Message[];
  expect(trim(msgs, 4).map((m) => m.id)).toEqual(['4', '5']);
  expect(trim(msgs, 10)).toBe(msgs);
});
