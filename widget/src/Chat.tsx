import type { AbstractAgent, Message } from '@ag-ui/client';
import { Button } from '@ui-sdk/react/button';
import { Field, FieldLabel } from '@ui-sdk/react/field';
import { Textarea } from '@ui-sdk/react/textarea';
import { AnimatePresence, domAnimation, LazyMotion, m, MotionConfig } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { strings, type Strings } from './i18n';
import { Markdown } from './Markdown';
import { enter, pop, press, swap } from './motion';
import { Robot } from './Robot';
import { type PendingConfirm, useAgUi } from './useAgUi';

type Props = { agent: AbstractAgent; quotaUrl: string };

const text = (m: Message) => (typeof m.content === 'string' ? m.content : '');

/** Same Motion setup as the portfolio's MotionProvider: lazy features, honour reduced motion. */
export function Chat(props: Props) {
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <ChatInner {...props} />
      </MotionConfig>
    </LazyMotion>
  );
}

function ChatInner({ agent, quotaUrl }: Props) {
  const t = strings();
  const chat = useAgUi(agent, quotaUrl);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const close = () => {
    setOpen(false);
    rootRef.current?.querySelector<HTMLElement>('.oa-launcher')?.focus();
  };
  const resting =
    chat.quota.exhausted && chat.quota.resetsAt
      ? t.resting(chat.quota.resetsAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))
      : null;

  return (
    <div className="oa-root" ref={rootRef}>
      <AnimatePresence>{open && <Panel key="panel" t={t} chat={chat} onClose={close} />}</AnimatePresence>
      <Button
        className="oa-launcher"
        render={<m.button {...press} />}
        aria-label={open ? t.close : (resting ?? t.open)}
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        {/* Both icons share one grid cell (CSS), so the swap cross-fades in place inside the bubble. */}
        <AnimatePresence initial={false}>
          <m.span key={open ? 'close' : 'robot'} className="oa-launcher__icon" {...swap}>
            {open ? <CloseIcon /> : <Robot tired={chat.quota.exhausted} />}
          </m.span>
        </AnimatePresence>
      </Button>
    </div>
  );
}

function Panel({ t, chat, onClose }: { t: Strings; chat: ReturnType<typeof useAgUi>; onClose: () => void }) {
  const { messages, send, running, error, quota, pendingConfirm } = chat;
  const [draft, setDraft] = useState('');
  const panelRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    panelRef.current?.querySelector('textarea')?.focus();
  }, []);
  useEffect(() => {
    listRef.current?.lastElementChild?.scrollIntoView({ block: 'end' });
  }, [messages, pendingConfirm, running]);

  const submit = () => {
    const value = draft.trim();
    if (!value || running) return;
    setDraft('');
    void send(value);
  };

  return (
    <m.section
      ref={panelRef}
      className="oa-panel"
      aria-label={t.panel}
      style={{ transformOrigin: 'bottom right' }}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
      {...pop}
    >
      <header className="oa-header">
        <Robot tired={quota.exhausted} />
        <h2>{t.title}</h2>
      </header>
      <ol className="oa-messages" ref={listRef} aria-live="polite">
        <li className="oa-msg oa-msg--assistant">{t.greeting}</li>
        {/* initial={false}: history already on screen doesn't replay when the panel reopens. */}
        <AnimatePresence initial={false}>
          {messages.map((msg) =>
            msg.role === 'user' ? (
              <m.li key={msg.id} className="oa-msg oa-msg--user" {...enter}>
                {text(msg)}
              </m.li>
            ) : msg.role === 'assistant' && text(msg) ? (
              // Tool calls stay invisible: only the agent's words are shown.
              <m.li key={msg.id} className="oa-msg oa-msg--assistant" {...enter}>
                <Markdown>{text(msg)}</Markdown>
              </m.li>
            ) : null,
          )}
          {running && (
            <m.li key="typing" className="oa-typing" aria-label="…" {...enter}>
              <span />
              <span />
              <span />
            </m.li>
          )}
          {error && (
            <m.li key="error" className="oa-msg oa-msg--error" {...enter}>
              {t.error}
            </m.li>
          )}
          {pendingConfirm && <Confirm key="confirm" t={t} pending={pendingConfirm} />}
        </AnimatePresence>
      </ol>
      <div className="oa-composer">
        <Field className="oa-field">
          <FieldLabel className="oa-sr">{t.message}</FieldLabel>
          <Textarea
            value={draft}
            onValueChange={setDraft}
            onSubmit={submit}
            submitShortcut="enter"
            autoResize
            rows={1}
            maxLength={2000}
            placeholder={t.placeholder}
          />
        </Field>
      </div>
    </m.section>
  );
}

function Confirm({ t, pending }: { t: Strings; pending: PendingConfirm }) {
  return (
    <m.li className="oa-confirm" {...enter}>
      <p>{pending.text}</p>
      <Button render={<m.button {...press} />} data-variant="solid" onClick={() => pending.resolve(true)}>
        {t.allow}
      </Button>
      <Button render={<m.button {...press} />} onClick={() => pending.resolve(false)}>
        {t.deny}
      </Button>
    </m.li>
  );
}

function CloseIcon() {
  return (
    <svg className="oa-close" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}
