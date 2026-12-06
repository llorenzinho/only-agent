import type { AbstractAgent, Message } from '@ag-ui/client';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { hostStore, type HostTool } from './host';

const STORE_KEY = 'only-agent:messages';
/** Server rejects more than 40; keep a margin and always start at a user turn. */
const MAX_SENT = 30;
/** Frontend-tool round trips per user message, so a confused model can't loop forever. */
const MAX_TURNS = 5;

export type Quota = { exhausted: boolean; resetsAt: Date | null };
export type PendingConfirm = { text: string; resolve: (ok: boolean) => void };

export function trim(messages: Message[], max = MAX_SENT): Message[] {
  if (messages.length <= max) return messages;
  let start = messages.length - max;
  while (start < messages.length && messages[start].role !== 'user') start++;
  return messages.slice(start);
}

function load(): Message[] {
  try {
    return JSON.parse(sessionStorage.getItem(STORE_KEY) ?? '[]') as Message[];
  } catch {
    return [];
  }
}

const describe = ({ name, description, parameters }: HostTool) => ({ name, description, parameters });

async function runTool(tool: HostTool, args: Record<string, unknown>, confirm: (text: string) => Promise<boolean>) {
  // Gate on whether confirm is set, not on its text: an empty text must still ask (fail closed).
  if (tool.confirm !== undefined) {
    const text = typeof tool.confirm === 'function' ? tool.confirm(args) : tool.confirm;
    if (!(await confirm(text || `${tool.name}(${JSON.stringify(args)})?`))) return 'denied by user';
  }
  try {
    const out = await tool.handler(args);
    return out === undefined ? 'ok' : typeof out === 'string' ? out : JSON.stringify(out);
  } catch (e) {
    return `error: ${e instanceof Error ? e.message : String(e)}`;
  }
}

export function useAgUi(agent: AbstractAgent, quotaUrl: string) {
  const host = useSyncExternalStore(hostStore.subscribe, hostStore.get);
  const [messages, setMessages] = useState<Message[]>(() => {
    const saved = load();
    agent.setMessages(saved);
    return saved;
  });
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(false);
  const [quota, setQuota] = useState<Quota>({ exhausted: false, resetsAt: null });
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const hostRef = useRef(host);
  hostRef.current = host;

  useEffect(() => {
    const sub = agent.subscribe({
      onMessagesChanged: ({ messages }) => {
        setMessages([...messages]);
        sessionStorage.setItem(STORE_KEY, JSON.stringify(messages));
      },
    });
    return () => sub.unsubscribe();
  }, [agent]);

  // Show the tired robot before anyone types.
  useEffect(() => {
    fetch(quotaUrl)
      .then((r) => (r.ok ? r.json() : null))
      .then((q: { exhausted: boolean; resets_at: string } | null) => {
        if (q) setQuota({ exhausted: q.exhausted, resetsAt: new Date(q.resets_at) });
      })
      .catch(() => {});
  }, [quotaUrl]);

  // Wake up when the budget resets.
  useEffect(() => {
    if (!quota.exhausted || !quota.resetsAt) return;
    // setTimeout fires at once past 2^31-1 ms, so clamp (resets are < 24h away anyway).
    const ms = Math.min(quota.resetsAt.getTime() - Date.now(), 2 ** 31 - 1);
    const t = setTimeout(() => setQuota({ exhausted: false, resetsAt: null }), ms);
    return () => clearTimeout(t);
  }, [quota]);

  const confirm = useCallback(
    (text: string) => new Promise<boolean>((resolve) => setPendingConfirm({ text, resolve: (ok) => (setPendingConfirm(null), resolve(ok)) })),
    [],
  );

  const send = useCallback(
    async (text: string) => {
      setError(false);
      setRunning(true);
      agent.addMessage({ id: crypto.randomUUID(), role: 'user', content: text });
      try {
        for (let turn = 0; turn < MAX_TURNS; turn++) {
          const h = hostRef.current;
          const tools = h?.tools ?? [];
          const calls: { id: string; tool: HostTool; args: Record<string, unknown> }[] = [];
          agent.setMessages(trim(agent.messages));
          if (h) agent.setState(h.getState());

          await agent.runAgent(
            { tools: tools.map(describe), context: h?.context() ?? [] },
            {
              onToolCallEndEvent: ({ event, toolCallName, toolCallArgs }) => {
                const tool = tools.find((t) => t.name === toolCallName);
                if (tool) calls.push({ id: event.toolCallId, tool, args: toolCallArgs });
              },
              onStateSnapshotEvent: ({ event }) => hostRef.current?.onState(event.snapshot),
              onCustomEvent: ({ event }) => {
                if (event.name === 'quota_exhausted') {
                  const v = event.value as { resets_at: string };
                  setQuota({ exhausted: true, resetsAt: new Date(v.resets_at) });
                }
              },
              onRunErrorEvent: () => setError(true),
            },
          );
          // No frontend tool asked: the agent answered.
          if (!calls.length) return;
          for (const c of calls) {
            const content = await runTool(c.tool, c.args, confirm);
            agent.addMessage({ id: crypto.randomUUID(), role: 'tool', toolCallId: c.id, content });
          }
        }
      } catch {
        setError(true);
      } finally {
        setRunning(false);
      }
    },
    [agent, confirm],
  );

  return { messages, send, running, error, quota, pendingConfirm };
}
