import { useEffect } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { X } from 'lucide-react';
import { LL_TRANSITION, LL_VARIANTS } from '../../config/motion';
import { SidebarNavContent } from './Sidebar';
import { useLayoutRole } from '../../context/LayoutRoleContext';

export default function MobileDrawer() {
  const { mobileDrawerOpen, setMobileDrawerOpen } = useLayoutRole();

  useEffect(() => {
    if (!mobileDrawerOpen) return undefined;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setMobileDrawerOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileDrawerOpen, setMobileDrawerOpen]);

  return (
    <AnimatePresence>
      {mobileDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Workspace navigation"
        >
          {/* Backdrop */}
          <m.div
            variants={LL_VARIANTS.fade}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={LL_TRANSITION.base}
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px]"
            onClick={() => setMobileDrawerOpen(false)}
            aria-hidden="true"
          />

          {/* Drawer panel */}
          <m.div
            variants={LL_VARIANTS.drawerLeft}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={LL_TRANSITION.slow}
            className="relative flex w-72 max-w-[85vw] flex-col border-r border-slate-200 bg-white shadow-2xl ring-1 ring-slate-900/10"
          >
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(false)}
              aria-label="Close navigation menu"
              className="ll-btn ll-icon group absolute right-3 top-2.5 z-10 inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 active:bg-slate-200/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>

            <SidebarNavContent onNavigate={() => setMobileDrawerOpen(false)} />
          </m.div>
        </div>
      )}
    </AnimatePresence>
  );
}
