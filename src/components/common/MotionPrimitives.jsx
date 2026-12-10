import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m } from 'motion/react';
import { LL_VARIANTS } from '../../config/motion';

/**
 * Root motion provider enforcing OS `prefers-reduced-motion` across all Motion components
 * and loading the lightweight `domAnimation` feature bundle once.
 */
export function CampusLedgerMotionProvider({ children }) {
  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}

/**
 * Subtle fade + 6px vertical settle on route transitions without delaying navigation.
 */
export function PageTransition({ routeKey, children, className = '' }) {
  return (
    <m.div
      key={routeKey}
      variants={LL_VARIANTS.page}
      initial="initial"
      animate="animate"
      className={className}
    >
      {children}
    </m.div>
  );
}

/**
 * Animated alert / validation / toast banner supporting smooth entrance and exit.
 */
export function StatusBanner({
  show = true,
  role = 'status',
  className = '',
  children,
}) {
  return (
    <AnimatePresence initial={false}>
      {show && (
        <m.div
          role={role}
          variants={LL_VARIANTS.banner}
          initial="initial"
          animate="animate"
          exit="exit"
          className={className}
        >
          {children}
        </m.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Reusable shimmer skeleton block for consistent loading states.
 */
export function SkeletonLine({ className = 'h-4 w-full' }) {
  return <div aria-hidden="true" className={`ll-skeleton rounded-md ${className}`} />;
}

export function CardGridSkeleton({ count = 3 }) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading items"
      className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="overflow-hidden rounded-xl border border-slate-200 bg-white"
        >
          <div className="ll-skeleton h-44 w-full border-b border-slate-200" />
          <div className="p-5 space-y-3">
            <SkeletonLine className="h-3 w-2/3" />
            <SkeletonLine className="h-5 w-4/5" />
            <SkeletonLine className="h-4 w-full" />
            <SkeletonLine className="h-3 w-1/2 pt-2" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ListCardsSkeleton({ count = 3 }) {
  return (
    <div aria-busy="true" aria-label="Loading records" className="space-y-4">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-3"
        >
          <div className="flex items-center justify-between gap-4">
            <SkeletonLine className="h-3.5 w-40" />
            <SkeletonLine className="h-3.5 w-20" />
          </div>
          <SkeletonLine className="h-5 w-3/5" />
          <SkeletonLine className="h-4 w-full" />
          <SkeletonLine className="h-3 w-2/5" />
        </div>
      ))}
    </div>
  );
}

export function DetailRecordSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading record details"
      className="grid grid-cols-1 gap-6 lg:grid-cols-12"
    >
      <div className="lg:col-span-5">
        <div className="ll-skeleton aspect-[4/3] w-full rounded-xl border border-slate-200" />
      </div>
      <div className="lg:col-span-7">
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <SkeletonLine className="h-3.5 w-48" />
          <SkeletonLine className="h-7 w-3/4" />
          <SkeletonLine className="h-4 w-full" />
          <SkeletonLine className="h-4 w-5/6" />
          <div className="grid grid-cols-2 gap-4 border-t border-slate-200 pt-4">
            <SkeletonLine className="h-9 w-full" />
            <SkeletonLine className="h-9 w-full" />
            <SkeletonLine className="h-9 w-full" />
            <SkeletonLine className="h-9 w-full" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function TableRowsSkeleton({ rows = 4 }) {
  return (
    <div aria-busy="true" aria-label="Loading table rows" className="divide-y divide-slate-200">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="flex items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <SkeletonLine className="h-4 w-24" />
          <SkeletonLine className="h-4 w-40" />
          <SkeletonLine className="h-4 w-20 hidden sm:block" />
          <SkeletonLine className="h-4 w-16" />
        </div>
      ))}
    </div>
  );
}
