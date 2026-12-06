/** Contract between the host page and the widget. The host calls `window.onlyAgent.register(...)`. */

export type HostTool = {
  name: string;
  description: string;
  /** JSON Schema for the arguments. */
  parameters: Record<string, unknown>;
  /** When set, the visitor must allow the call; the text says what it does (built from the call's args if a function). */
  confirm?: string | ((args: Record<string, unknown>) => string);
  handler: (args: Record<string, unknown>) => unknown;
};

export type HostState = Record<string, unknown>;

export type Host = {
  tools: HostTool[];
  /** Sent as AG-UI `state` on every run. */
  getState: () => HostState;
  /** Called on every STATE_SNAPSHOT from the agent. */
  onState: (state: HostState) => void;
  /** Sent as AG-UI `context` on every run. */
  context: () => { description: string; value: string }[];
};

export type OnlyAgentApi = { register: (host: Host) => () => void };

declare global {
  interface Window {
    onlyAgent?: OnlyAgentApi;
  }
}

let current: Host | null = null;
const listeners = new Set<() => void>();

export const hostStore = {
  get: () => current,
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

export const api: OnlyAgentApi = {
  register(host) {
    current = host;
    listeners.forEach((l) => l());
    return () => {
      if (current === host) current = null;
      listeners.forEach((l) => l());
    };
  },
};
