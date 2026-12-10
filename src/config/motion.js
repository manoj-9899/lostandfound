/**
 * Unified CampusLedger Motion System Tokens
 *
 * Shared across CSS primitives (src/index.css) and Motion React components
 * (src/components/common/MotionPrimitives.jsx) so every page and interaction
 * shares one calm, high-craft motion language.
 */

export const LL_EASE = [0.22, 1, 0.36, 1];

export const LL_DURATIONS = {
  fast: 0.14,
  base: 0.2,
  slow: 0.26,
};

export const LL_TRANSITION = {
  fast: { duration: LL_DURATIONS.fast, ease: LL_EASE },
  base: { duration: LL_DURATIONS.base, ease: LL_EASE },
  slow: { duration: LL_DURATIONS.slow, ease: LL_EASE },
};

export const LL_VARIANTS = {
  page: {
    initial: { opacity: 0, y: 6 },
    animate: { opacity: 1, y: 0, transition: LL_TRANSITION.base },
  },
  fade: {
    initial: { opacity: 0 },
    animate: { opacity: 1, transition: LL_TRANSITION.base },
    exit: { opacity: 0, transition: LL_TRANSITION.fast },
  },
  dropdown: {
    initial: { opacity: 0, y: -4, scale: 0.98 },
    animate: { opacity: 1, y: 0, scale: 1, transition: LL_TRANSITION.fast },
    exit: { opacity: 0, y: -4, scale: 0.98, transition: LL_TRANSITION.fast },
  },
  modal: {
    initial: { opacity: 0, y: 8, scale: 0.97 },
    animate: { opacity: 1, y: 0, scale: 1, transition: LL_TRANSITION.slow },
    exit: { opacity: 0, y: 6, scale: 0.97, transition: LL_TRANSITION.fast },
  },
  drawerLeft: {
    initial: { x: '-100%' },
    animate: { x: 0, transition: LL_TRANSITION.slow },
    exit: { x: '-100%', transition: LL_TRANSITION.base },
  },
  banner: {
    initial: { opacity: 0, y: -4 },
    animate: { opacity: 1, y: 0, transition: LL_TRANSITION.base },
    exit: { opacity: 0, y: -3, transition: LL_TRANSITION.fast },
  },
};
