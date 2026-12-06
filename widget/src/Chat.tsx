import type { AbstractAgent, Message } from '@ag-ui/client';
import { Button } from '@ui-sdk/react/button';
import { Field, FieldLabel } from '@ui-sdk/react/field';
import { Textarea } from '@ui-sdk/react/textarea';
import { AnimatePresence, domAnimation, LazyMotion, m, MotionConfig } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { strings, type Strings } from './i18n';
import { Markdown } from './Markdown';
import { enter, pop, press, swap } from './motion';
import { Robot } from './Robot';
import { type PendingConfirm, useAgUi } from './useAgUi';

type Props = { agent: AbstractAgent; quotaUrl: string };

const text = (m: Message) => (typeof m.content === 'string' ? m.content : '');
const touch = () => matchMedia('(pointer: coarse)').matches;
/** Same breakpoint as widget.css: the panel becomes a bottom sheet. */
const sheet = () => matchMedia('(max-width: 480px)').matches;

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
    // Commit first: on phones the launcher is hidden while open, and a hidden button can't take focus.
    flushSync(() => setOpen(false));
    rootRef.current?.querySelector<HTMLElement>('.oa-launcher')?.focus();
  };
  const resting =
    chat.quota.exhausted && chat.quota.resetsAt
      ? t.resting(chat.quota.resetsAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))
      : null;

  return (
    <div className={open ? 'oa-root oa-root--open' : 'oa-root'} ref={rootRef}>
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
    // On touch, focusing would pop the keyboard over the messages: wait for a tap.
    if (!touch()) panelRef.current?.querySelector('textarea')?.focus();
  }, []);
  useEffect(() => keepSheetAboveKeyboard(panelRef.current), []);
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
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
      {...pop}
    >
      <header className="oa-header">
        <Robot tired={quota.exhausted} />
        <h2>{t.title}</h2>
        <Button className="oa-header__close" render={<m.button {...press} />} aria-label={t.close} onClick={onClose}>
          <CloseIcon />
        </Button>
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
            enterKeyHint="send"
            placeholder={touch() ? t.placeholderTouch : t.placeholder}
          />
        </Field>
        <Button className="oa-send" render={<m.button {...press} />} aria-label={t.send} disabled={!draft.trim() || running} onClick={submit}>
          <SendIcon />
        </Button>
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

/**
 * Phones only: keeps the bottom sheet above the on-screen keyboard (iOS and Android shrink only the visual
 * viewport) and publishes its height as --only-agent-inset on <html>, so the host can scroll-padding past it.
 * shortcut: the breakpoint is read once at open, rotating across 480px mid-chat keeps the old mode.
 */
function keepSheetAboveKeyboard(panel: HTMLElement | null) {
  const root = panel?.parentElement;
  if (!panel || !root || !sheet()) return;
  const html = document.documentElement.style;
  const vv = window.visualViewport;
  const fit = () => {
    if (!vv) return; // shortcut: no visualViewport (old browsers), the keyboard may cover the sheet.
    root.style.setProperty('--oa-kb', `${Math.max(0, innerHeight - vv.height - vv.offsetTop)}px`);
    root.style.setProperty('--oa-vvh', `${vv.height}px`);
  };
  const ro = new ResizeObserver(() => html.setProperty('--only-agent-inset', `${panel.offsetHeight}px`));
  ro.observe(panel);
  fit();
  vv?.addEventListener('resize', fit);
  vv?.addEventListener('scroll', fit);
  return () => {
    ro.disconnect();
    vv?.removeEventListener('resize', fit);
    vv?.removeEventListener('scroll', fit);
    root.style.removeProperty('--oa-kb');
    root.style.removeProperty('--oa-vvh');
    html.removeProperty('--only-agent-inset');
  };
}

function SendIcon() {
  return (
    <svg className="oa-send__icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 19V5M5 12l7-7 7 7" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg className="oa-close" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}
