// Dev-only fake host (not part of the bundle): the same register() call a real site makes.
import type { Host } from './host';

const log = (line: string) => (document.getElementById('log')!.textContent += `${line}\n`);
let section = 'top';
let lang = 'en';
let focus: unknown = null;

const content = {
  profile: { name: 'Playground Person', github: 'https://github.com/example' },
  projects: [{ id: 'kargo', name: 'kargo-patterns', tags: ['Kargo', 'Argo CD'], repo: 'https://github.com/example/kargo' }],
  jobs: [{ id: 'acme', company: 'ACME', start: '2024-01', end: null }],
};

const host: Host = {
  tools: [
    {
      name: 'scroll_to_section',
      description: 'Scroll the page to a section.',
      parameters: { type: 'object', properties: { id: { type: 'string', enum: ['top', 'projects', 'contact'] } }, required: ['id'] },
      handler: ({ id }) => {
        document.getElementById(String(id))?.scrollIntoView({ behavior: 'smooth' });
        section = String(id);
        log(`scroll_to_section ${id}`);
      },
    },
    {
      name: 'set_language',
      description: 'Switch the page language.',
      parameters: { type: 'object', properties: { lang: { type: 'string', enum: ['en', 'it'] } }, required: ['lang'] },
      handler: ({ lang: l }) => {
        lang = String(l);
        document.documentElement.lang = lang;
        log(`set_language ${lang}`);
      },
    },
    {
      name: 'open_link',
      description: 'Open an external link (GitHub profile or a project repo) in a new tab.',
      parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
      confirm: 'Open a link in a new tab?',
      handler: ({ url }) => {
        log(`open_link ${url}`);
        window.open(String(url), '_blank', 'noopener');
      },
    },
  ],
  getState: () => ({ section, lang, focus }),
  onState: (s) => {
    focus = s.focus ?? null;
    log(`onState ${JSON.stringify(s)}`);
    const f = s.focus as { kind: string; id: string } | null;
    const el = f && document.getElementById(`${f.kind}-${f.id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.setAttribute('data-flash', '');
      setTimeout(() => el.removeAttribute('data-flash'), 1500);
    }
  },
  context: () => [{ description: 'portfolio', value: JSON.stringify(content) }],
};

customElements.whenDefined('only-agent-chat').then(() => window.onlyAgent!.register(host));
