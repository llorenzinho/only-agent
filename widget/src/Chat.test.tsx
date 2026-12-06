import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createAgent } from '@ui-sdk/react/agent';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Chat } from './Chat';
import { FakeAgent, say } from './test/fakeAgent';

const quota = (exhausted: boolean) =>
  vi.fn(async () => new Response(JSON.stringify({ exhausted, resets_at: '2099-01-01T00:00:00Z' })));

beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal('fetch', quota(false));
});
afterEach(() => vi.unstubAllGlobals());
const bridge = createAgent();

test('an agent can find and use every control', async () => {
  render(<Chat agent={new FakeAgent([])} quotaUrl="/quota" />);

  const opened = await bridge.act({ steps: [{ ref: 'Open chat', action: 'press' }] });
  expect(opened.ok, opened.error?.message).toBe(true);

  const entries = bridge.snapshot().filter((e) => !e.offPage && e.component !== 'more');
  for (const e of entries) expect(e.label, `${e.component} ${e.ref} has no name`).toBeTruthy();
  const labels = entries.map((e) => e.label);
  for (const label of ['Message', 'Close chat']) expect(labels).toContain(label);

  const typed = await bridge.act({ steps: [{ ref: 'Message', action: 'setValue', args: ['hello'] }] });
  expect(typed.ok, typed.error?.message).toBe(true);
  expect(screen.getByLabelText<HTMLTextAreaElement>('Message').value).toBe('hello');
});

test('opening focuses the message field; Escape closes and returns focus to the bubble', async () => {
  const user = userEvent.setup();
  render(<Chat agent={new FakeAgent([])} quotaUrl="/quota" />);

  await user.click(screen.getByRole('button', { name: 'Open chat' }));
  expect(screen.getByRole('region', { name: "Chat with Lorenzo's bot" })).toBeInTheDocument();
  await waitFor(() => expect(screen.getByLabelText('Message')).toHaveFocus());

  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('region', { name: "Chat with Lorenzo's bot" })).toBeNull());
  expect(screen.getByRole('button', { name: 'Open chat' })).toHaveFocus();
});

test('Enter sends the message', async () => {
  const user = userEvent.setup();
  const agent = new FakeAgent([() => say('a1', 'Hi there!')]);
  render(<Chat agent={agent} quotaUrl="/quota" />);

  await user.click(screen.getByRole('button', { name: 'Open chat' }));
  await user.type(screen.getByLabelText('Message'), 'hello{Enter}');

  expect(await screen.findByText('Hi there!')).toBeInTheDocument();
  expect(agent.inputs[0].messages.at(-1)).toMatchObject({ role: 'user', content: 'hello' });
  expect(screen.getByLabelText<HTMLTextAreaElement>('Message').value).toBe('');
});

// The phone-only controls are hidden by CSS on desktop; jsdom loads no widget.css, so they are reachable here.
test('Send button: disabled while empty, sends on tap', async () => {
  const user = userEvent.setup();
  const agent = new FakeAgent([() => say('a1', 'Hi there!')]);
  render(<Chat agent={agent} quotaUrl="/quota" />);

  await user.click(screen.getByRole('button', { name: 'Open chat' }));
  const send = screen.getByRole('button', { name: 'Send' });
  expect(send).toBeDisabled();
  await user.type(screen.getByLabelText('Message'), 'hello');
  await user.click(send);

  expect(await screen.findByText('Hi there!')).toBeInTheDocument();
  expect(agent.inputs[0].messages.at(-1)).toMatchObject({ role: 'user', content: 'hello' });
});

test('on a phone: no autofocus, header X closes, sheet height published for the host', async () => {
  const user = userEvent.setup();
  const mm = window.matchMedia;
  window.matchMedia = (q: string) => ({ ...mm(q), matches: q === '(pointer: coarse)' || q === '(max-width: 480px)' });
  vi.stubGlobal('visualViewport', Object.assign(new EventTarget(), { height: 400, offsetTop: 0 }));
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(300);
  const observers: ResizeObserverCallback[] = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: ResizeObserverCallback) {
        observers.push(cb);
      }
      observe() {
        observers.forEach((cb) => cb([], this as unknown as ResizeObserver));
      }
      disconnect() {}
    },
  );
  try {
    render(<Chat agent={new FakeAgent([])} quotaUrl="/quota" />);
    await user.click(screen.getByRole('button', { name: 'Open chat' }));

    expect(screen.getByLabelText('Message')).not.toHaveFocus();
    expect(screen.getByLabelText('Message')).toHaveAttribute('enterkeyhint', 'send');
    expect(document.documentElement.style.getPropertyValue('--only-agent-inset')).toBe('300px');

    await user.click(within(screen.getByRole('region')).getByRole('button', { name: 'Close chat' }));
    await waitFor(() => expect(screen.queryByRole('region')).toBeNull());
    expect(document.documentElement.style.getPropertyValue('--only-agent-inset')).toBe('');
  } finally {
    window.matchMedia = mm;
    vi.restoreAllMocks();
  }
});

test('launcher shows the tired robot when the free tokens are gone', async () => {
  vi.stubGlobal('fetch', quota(true));
  const { container } = render(<Chat agent={new FakeAgent([])} quotaUrl="/quota" />);
  await waitFor(() =>
    expect(screen.getByRole('button', { name: /Assistant is resting, back at/ })).toBeInTheDocument(),
  );
  expect(container.querySelector('.oa-robot--tired')).not.toBeNull();
});
