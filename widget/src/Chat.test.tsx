import { render, screen, waitFor } from '@testing-library/react';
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

test('Enter sends the message (there is no Send button)', async () => {
  const user = userEvent.setup();
  const agent = new FakeAgent([() => say('a1', 'Hi there!')]);
  render(<Chat agent={agent} quotaUrl="/quota" />);

  await user.click(screen.getByRole('button', { name: 'Open chat' }));
  await user.type(screen.getByLabelText('Message'), 'hello{Enter}');

  expect(await screen.findByText('Hi there!')).toBeInTheDocument();
  expect(agent.inputs[0].messages.at(-1)).toMatchObject({ role: 'user', content: 'hello' });
  expect(screen.getByLabelText<HTMLTextAreaElement>('Message').value).toBe('');
  expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
});

test('launcher shows the tired robot when the free tokens are gone', async () => {
  vi.stubGlobal('fetch', quota(true));
  const { container } = render(<Chat agent={new FakeAgent([])} quotaUrl="/quota" />);
  await waitFor(() =>
    expect(screen.getByRole('button', { name: /Assistant is resting, back at/ })).toBeInTheDocument(),
  );
  expect(container.querySelector('.oa-robot--tired')).not.toBeNull();
});
