import type { MotionProps, Transition } from 'motion/react';

// shortcut: copied from the portfolio's src/lib/motion/{tokens,presets}.ts (separate repo); move to a shared package if they drift.
export const duration = { fast: 0.14, base: 0.24, slow: 0.32 } as const;

type Bezier = [number, number, number, number];
export const ease: Record<'out' | 'in' | 'inOut', Bezier> = {
  out: [0.22, 1, 0.36, 1],
  in: [0.4, 0, 1, 1],
  inOut: [0.65, 0, 0.35, 1],
};

// Brutal press: fast, no overshoot.
export const spring = { snappy: { type: 'spring', stiffness: 700, damping: 45, mass: 0.5 } } satisfies Record<string, Transition>;

// Literal: Motion can't interpolate a var() inside a shadow string.
const ink = '#1a1a1a';

/** Buttons carry a 3px shadow; pressing drops them onto it. */
export const press = {
  whileHover: { x: -1, y: -1, boxShadow: `4px 4px 0 ${ink}` },
  whileTap: { x: 3, y: 3, boxShadow: `0px 0px 0 ${ink}` },
  transition: spring.snappy,
} satisfies MotionProps;

/** Panel pops out of the bubble (bottom right) and back in. */
export const pop = {
  initial: { opacity: 0, scale: 0.85, y: 12 },
  animate: { opacity: 1, scale: 1, y: 0, transition: { duration: duration.base, ease: ease.out } },
  exit: { opacity: 0, scale: 0.85, y: 12, transition: { duration: duration.fast, ease: ease.in } },
} satisfies MotionProps;

/** New messages, chips and the confirm card slide in. */
export const enter = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: duration.base, ease: ease.out },
} satisfies MotionProps;

/** Launcher icon swap: robot ↔ ×. */
export const swap = {
  initial: { opacity: 0, rotate: -90, scale: 0.6 },
  animate: { opacity: 1, rotate: 0, scale: 1 },
  exit: { opacity: 0, rotate: 90, scale: 0.6 },
  transition: { duration: duration.fast, ease: ease.out },
} satisfies MotionProps;
