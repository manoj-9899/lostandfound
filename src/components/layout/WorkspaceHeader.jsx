import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Bell, ChevronRight, Menu } from 'lucide-react';
import { ROUTE_META } from '../../config/navigation';
import { useLayoutRole } from '../../context/LayoutRoleContext';
import { api } from '../../services/api';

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
      action: { label: 'Report Item', to: '/report' },
    };
  }
  return {
    breadcrumbs: ['Campus', 'Workspace'],
    action: { label: 'Report Item', to: '/report' },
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
    <header className="sticky top-0 z-30 flex h-14 lg:h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          aria-label="Open navigation menu"
          className="inline-flex h-11 w-11 -ml-2 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 lg:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
        >
          <Menu className="h-5 w-5" />
        </button>

        <nav
          aria-label="Breadcrumb"
          className="flex min-w-0 items-center gap-1.5 text-sm"
        >
          <Link
            to="/"
            className="hidden sm:inline font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap transition-colors"
          >
            LostLink
          </Link>
          {meta.breadcrumbs.map((crumb, index) => {
            const isLast = index === meta.breadcrumbs.length - 1;
            return (
              <Fragment key={`${crumb}-${index}`}>
                <ChevronRight
                  className={`h-4 w-4 shrink-0 text-slate-400 ${
                    index === 0 ? 'hidden sm:inline' : ''
                  }`}
                  aria-hidden="true"
                />
                <span
                  className={`truncate ${
                    isLast
                      ? 'font-semibold text-slate-900'
                      : 'hidden sm:inline font-medium text-slate-500'
                  }`}
                >
                  {crumb}
                </span>
              </Fragment>
            );
          })}
        </nav>
      </div>

      <div className="flex items-center gap-3 shrink-0">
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
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
            >
              <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
              {unreadCount > 0 && (
                <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="fixed inset-x-4 top-16 z-40 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80">
                <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                  <p className="text-xs font-semibold text-slate-900">
                    Notifications
                  </p>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      className="text-xs font-medium text-blue-700 hover:underline"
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
                          className={`w-full px-4 py-3 text-left transition-colors hover:bg-slate-50 ${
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
              </div>
            )}
          </div>
        )}

        {meta.action && (
          <Link
            to={meta.action.to}
            className="inline-flex min-h-[38px] items-center justify-center rounded-lg bg-blue-700 px-3.5 py-2 text-xs sm:text-sm font-medium text-white whitespace-nowrap shrink-0 transition-colors duration-150 hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
          >
            {meta.action.label}
          </Link>
        )}
      </div>
    </header>
  );
}
