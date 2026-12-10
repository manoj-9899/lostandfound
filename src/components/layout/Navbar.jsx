import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { AnimatePresence, m } from 'motion/react';
import { Menu, X } from 'lucide-react';
import { LL_TRANSITION, LL_VARIANTS } from '../../config/motion';
import BrandLogo from './BrandLogo';
import { PUBLIC_NAV_LINKS } from '../../config/navigation';
import { useLayoutRole } from '../../context/LayoutRoleContext';

export default function Navbar() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const { isAuthenticated, isAdmin } = useLayoutRole();
  const primaryTo = isAuthenticated ? (isAdmin ? '/admin' : '/dashboard') : '/login';
  const primaryLabel = isAuthenticated ? 'Workspace' : 'Sign In';

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Brand wordmark */}
        <BrandLogo to="/" />

        {/* Zone 2: Clean single-line navigation links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7"
        >
          {PUBLIC_NAV_LINKS.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.to === '/'}
              className={({ isActive }) =>
                `relative py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-4 rounded-sm ${
                  isActive
                    ? 'text-blue-700 after:absolute after:inset-x-0 after:-bottom-1 after:h-0.5 after:bg-blue-700'
                    : 'text-slate-600 hover:text-slate-900'
                }`
              }
            >
              {link.label}
            </NavLink>
          ))}
        </nav>

        {/* Zone 3: Single primary action + mobile menu button */}
        <div className="flex items-center gap-2 shrink-0">
          <Link
            to={primaryTo}
            className="ll-btn hidden md:inline-flex items-center justify-center rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white whitespace-nowrap shrink-0 hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
          >
            {primaryLabel}
          </Link>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="public-mobile-nav"
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            className="ll-btn ll-icon inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 md:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation dropdown */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <m.div
            id="public-mobile-nav"
            variants={LL_VARIANTS.dropdown}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={LL_TRANSITION.fast}
            className="origin-top border-t border-slate-200 bg-white px-4 pb-5 pt-3 md:hidden"
          >
            <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
              {PUBLIC_NAV_LINKS.map((link) => (
                <NavLink
                  key={link.to}
                  to={link.to}
                  end={link.to === '/'}
                  className={({ isActive }) =>
                    `ll-nav-item flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium ${
                      isActive
                        ? 'bg-blue-50 text-blue-700'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`
                  }
                >
                  {link.label}
                </NavLink>
              ))}
            </nav>

            <div className="mt-4 border-t border-slate-200 pt-4 flex flex-col gap-2">
              {isAuthenticated ? (
                <Link
                  to={primaryTo}
                  className="ll-btn flex min-h-[44px] w-full items-center justify-center rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800"
                >
                  {isAdmin ? 'Open Admin Console' : 'Open Campus Workspace'}
                </Link>
              ) : (
                <>
                  <Link
                    to="/login"
                    className="ll-btn flex min-h-[44px] w-full items-center justify-center rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800"
                  >
                    Sign In
                  </Link>
                  <Link
                    to="/register"
                    className="ll-btn flex min-h-[44px] w-full items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Create Campus Account
                  </Link>
                </>
              )}
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </header>
  );
}
