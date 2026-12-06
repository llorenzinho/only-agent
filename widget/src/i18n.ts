const en = {
  title: 'lorenzo@portfolio:~$ chat',
  /** Spoken name of the panel: the prompt-style title reads badly in a screen reader. */
  panel: "Chat with Lorenzo's bot",
  open: 'Open chat',
  close: 'Close chat',
  message: 'Message',
  placeholder: '$ type a question… ↵',
  placeholderTouch: '$ type a question…',
  send: 'Send',
  greeting: "$ whoami → Lorenzo's bot. Great uptime, zero coffee. Type a question (no sudo needed, promise).",
  allow: 'Allow',
  deny: 'Deny',
  resting: (time: string) => `Assistant is resting, back at ${time}`,
  error: 'Something went wrong. Try again in a moment.',
};
const it: typeof en = {
  title: 'lorenzo@portfolio:~$ chat',
  panel: 'Chat con il bot di Lorenzo',
  open: 'Apri la chat',
  close: 'Chiudi la chat',
  message: 'Messaggio',
  placeholder: '$ digita una domanda… ↵',
  placeholderTouch: '$ digita una domanda…',
  send: 'Invia',
  greeting: '$ whoami → il bot di Lorenzo. Uptime ottimo, caffè zero. Digita una domanda (niente sudo, prometto).',
  allow: 'Consenti',
  deny: 'Nega',
  resting: (time: string) => `L'assistente riposa, torna alle ${time}`,
  error: 'Qualcosa è andato storto. Riprova tra poco.',
};

export type Strings = typeof en;
/** Follows the host page's <html lang>. */
export const strings = (): Strings => (document.documentElement.lang.startsWith('it') ? it : en);
