import { useEffect } from 'react';
import { X } from 'lucide-react';
import { SidebarNavContent } from './Sidebar';
import { useLayoutRole } from '../../context/LayoutRoleContext';

export default function MobileDrawer() {
  const { mobileDrawerOpen, setMobileDrawerOpen } = useLayoutRole();

  useEffect(() => {
    if (!mobileDrawerOpen) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setMobileDrawerOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [mobileDrawerOpen, setMobileDrawerOpen]);

  if (!mobileDrawerOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex lg:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Workspace navigation"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px] transition-opacity"
        onClick={() => setMobileDrawerOpen(false)}
        aria-hidden="true"
      />

      {/* Drawer panel */}
      <div className="relative flex w-72 max-w-[84vw] flex-col bg-white shadow-xl">
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(false)}
          aria-label="Close navigation menu"
          className="absolute right-3 top-2.5 z-10 inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
        >
          <X className="h-5 w-5" />
        </button>

        <SidebarNavContent onNavigate={() => setMobileDrawerOpen(false)} />
      </div>
    </div>
  );
}
