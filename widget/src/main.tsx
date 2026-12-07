import { HttpAgent } from '@ag-ui/client';
import webCss from '@ui-sdk/core/web.css?inline';
import { createRoot } from 'react-dom/client';
import { Chat } from './Chat';
import { api } from './host';
import widgetCss from './widget.css?inline';

export type { Host, HostTool, OnlyAgentApi } from './host';

// The agent lives where this script came from: https://agent.host[/prefix]/widget/v1/widget.js
const script = document.currentScript as HTMLScriptElement | null;
const base = script?.src
  ? script.src.replace(/\/widget\/v1\/widget\.js(\?.*)?$/, '')
  : (import.meta.env.VITE_AGENT_URL ?? 'http://localhost:8000');

window.onlyAgent = api;
// The script loads async: a host that mounted first registers on this event.
window.dispatchEvent(new Event('only-agent:ready'));

class OnlyAgentChat extends HTMLElement {
  connectedCallback() {
    if (this.shadowRoot) return;
    const root = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `@layer ui-sdk;\n${webCss}\n${widgetCss}`;
    const mount = document.createElement('div');
    root.append(style, mount);
    const agent = new HttpAgent({ url: `${base}/run`, threadId: sessionStorage.getItem('only-agent:thread') ?? undefined });
    sessionStorage.setItem('only-agent:thread', agent.threadId);
    createRoot(mount).render(<Chat agent={agent} quotaUrl={`${base}/quota`} />);
  }
}

if (!customElements.get('only-agent-chat')) customElements.define('only-agent-chat', OnlyAgentChat);
if (!document.querySelector('only-agent-chat')) document.body.append(document.createElement('only-agent-chat'));
