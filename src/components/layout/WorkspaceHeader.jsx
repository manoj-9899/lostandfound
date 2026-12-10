import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, m } from 'motion/react';
import {
  Bell,
  ChevronRight,
  FileCheck2,
  Menu,
  Plus,
  Scale,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { LL_TRANSITION, LL_VARIANTS } from '../../config/motion';
import BrandLogo from './BrandLogo';
import { ROUTE_META } from '../../config/navigation';
import { useLayoutRole } from '../../context/LayoutRoleContext';
import { api } from '../../services/api';

function MobileActionIcon({ to }) {
  const props = { className: 'h-3.5 w-3.5 shrink-0 md:hidden', 'aria-hidden': true };
  switch (to) {
    case '/items':
      return <Search {...props} />;
    case '/admin/items':
      return <FileCheck2 {...props} />;
    case '/admin/claims':
      return <Scale {...props} />;
    case '/admin':
      return <ShieldCheck {...props} />;
    default:
      return <Plus {...props} />;
  }
}

function resolveRouteMeta(pathname) {
  if (ROUTE_META[pathname]) {
    return ROUTE_META[pathname];
  }
  if (pathname.startsWith('/items/')) {
    const rawSegment = pathname.slice('/items/'.length);
    let code = rawSegment;
    try {
      code = decodeURIComponent(rawSegment);
    } catch {
      code = rawSegment;
    }
    return {
      breadcrumbs: ['Campus', 'Browse Items', code],
      action: { label: 'Report Item', shortLabel: 'Report', to: '/report' },
    };
  }
  return {
    breadcrumbs: ['Campus', 'Workspace'],
    action: { label: 'Report Item', shortLabel: 'Report', to: '/report' },
  };
}

export default function WorkspaceHeader() {
  const location = useLocation();
  const navigate = useNavigate();
  const { setMobileDrawerOpen, roleProfile, isAuthenticated } = useLayoutRole();

  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const dropdownRef = useRef(null);

  const meta = resolveRouteMeta(location.pathname);

  const loadNotifications = useCallback(async () => {
    if (!isAuthenticated) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    try {
      const data = await api.notifications.list();
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch {
      // Non-blocking header fetch
    }
  }, [isAuthenticated]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications, location.pathname]);

  useEffect(() => {
    if (!notifOpen) return undefined;
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setNotifOpen(false);
      }
    };
    const handleEsc = (event) => {
      if (event.key === 'Escape') setNotifOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [notifOpen]);

  const handleNotificationClick = async (notif) => {
    if (!notif.isRead) {
      try {
        await api.notifications.markRead(notif.id);
        setNotifications((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n))
        );
        setUnreadCount((prev) => Math.max(0, prev - 1));
      } catch {
        // Continue navigating
      }
    }
    setNotifOpen(false);
    if (notif.itemCode) {
      navigate(`/items/${notif.itemCode}`);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.notifications.markAllRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // Non-blocking
    }
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-2 md:gap-4 border-b border-slate-200/90 bg-white/95 backdrop-blur-sm px-3 md:px-6 lg:px-8">
      {/* Left: Hamburger (< lg) + Icon-only Logo (< md) + Desktop/Tablet Breadcrumb (md+) */}
      <div className="flex items-center gap-1.5 md:min-w-0 md:flex-1 md:gap-3 shrink-0 md:shrink">
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          aria-label="Open navigation menu"
          className="ll-btn ll-icon inline-flex h-11 w-11 -ml-1.5 shrink-0 items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 hover:text-slate-900 active:bg-slate-200/70 lg:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        {/* Mobile (< 768px): blue chain-link logo immediately after hamburger, wordmark hidden */}
        <div className="flex items-center md:hidden">
          <BrandLogo to="/" iconOnly />
        </div>

        <nav
          aria-label="Breadcrumb"
          className="hidden md:flex min-w-0 items-center gap-1.5 text-sm"
        >
          <Link
            to="/"
            className="font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap transition-colors"
          >
            CampusLedger
          </Link>
          {meta.breadcrumbs.map((crumb, index) => {
            const isLast = index === meta.breadcrumbs.length - 1;
            return (
              <Fragment key={`${crumb}-${index}`}>
                <ChevronRight
                  className="h-4 w-4 shrink-0 text-slate-400"
                  aria-hidden="true"
                />
                <span
                  className={`truncate ${
                    isLast
                      ? 'font-semibold text-slate-900'
                      : 'font-medium text-slate-500'
                  }`}
                >
                  {crumb}
                </span>
              </Fragment>
            );
          })}
        </nav>
      </div>

      {/* Flexible empty space (< 768px) between left brand cluster and right actions */}
      <div className="flex-1 md:hidden" aria-hidden="true" />

      {/* Right: Role info (md+) + Notification Bell + Report CTA */}
      <div className="flex items-center gap-2 md:gap-3 shrink-0">
        <span className="hidden md:inline text-xs text-slate-500 whitespace-nowrap">
          {roleProfile.label} · {roleProfile.subtitle}
        </span>

        {isAuthenticated && (
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => {
                const next = !notifOpen;
                setNotifOpen(next);
                if (next) loadNotifications();
              }}
              aria-label={`Notifications (${unreadCount} unread)`}
              aria-expanded={notifOpen}
              className={`ll-btn ll-icon relative inline-flex h-11 w-11 md:h-10 md:w-auto md:min-w-[40px] items-center justify-center md:gap-1.5 rounded-xl md:rounded-lg border md:px-2.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                notifOpen
                  ? 'border-blue-300 bg-blue-50 text-blue-700 shadow-2xs'
                  : 'border-slate-200/90 bg-slate-50/70 md:bg-white text-slate-700 shadow-2xs hover:border-slate-300 hover:bg-slate-100/80 md:hover:bg-slate-50'
              }`}
            >
              <Bell className="h-[18px] w-[18px] md:h-4 md:w-4 shrink-0" aria-hidden="true" />
              {unreadCount > 0 && (
                <>
                  <span
                    aria-hidden="true"
                    className="ll-fade-in md:hidden absolute right-1.5 top-1.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-blue-700 px-1 font-mono text-[10px] font-semibold leading-none text-white ring-2 ring-white shadow-xs tabular-nums"
                  >
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                  <span className="ll-fade-in hidden md:inline font-mono text-xs font-semibold text-blue-700 tabular-nums">
                    {unreadCount}
                  </span>
                </>
              )}
            </button>

            <AnimatePresence>
              {notifOpen && (
                <m.div
                  variants={LL_VARIANTS.dropdown}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  transition={LL_TRANSITION.fast}
                  className="fixed inset-x-3 top-[68px] z-40 origin-top md:origin-top-right overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl ring-1 ring-slate-900/5 md:absolute md:inset-x-auto md:right-0 md:top-auto md:mt-2 md:w-80"
                >
                  <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                    <p className="text-xs font-semibold text-slate-900">
                      Notifications
                    </p>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="ll-btn text-xs font-medium text-blue-700 hover:underline"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>

                  {notifications.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-slate-500">
                      No notifications yet.
                    </div>
                  ) : (
                    <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                      {notifications.slice(0, 10).map((notif) => (
                        <li key={notif.id}>
                          <button
                            type="button"
                            onClick={() => handleNotificationClick(notif)}
                            className={`w-full px-4 py-3 text-left transition-colors duration-150 hover:bg-slate-50 ${
                              notif.isRead ? 'bg-white' : 'bg-blue-50/40'
                            }`}
                          >
                            <p className="text-xs font-semibold text-slate-900">
                              {notif.title}
                            </p>
                            <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                              {notif.message}
                            </p>
                            <p className="mt-1 font-mono text-[10px] text-slate-400 tabular-nums">
                              {notif.createdAt}
                            </p>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </m.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {meta.action && (
          <Link
            to={meta.action.to}
            aria-label={meta.action.label}
            className="ll-btn ll-icon inline-flex h-11 px-3 md:h-10 md:px-3.5 items-center justify-center gap-1 rounded-xl md:rounded-lg bg-blue-700 text-xs md:text-sm font-medium text-white shadow-xs whitespace-nowrap shrink-0 hover:bg-blue-800 active:bg-blue-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
          >
            <MobileActionIcon to={meta.action.to} />
            <span className="md:hidden">
              {meta.action.shortLabel || meta.action.label}
            </span>
            <span className="hidden md:inline">{meta.action.label}</span>
          </Link>
        )}
      </div>
    </header>
  );
}
