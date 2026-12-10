import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  Calendar,
  ClipboardCheck,
  MapPin,
  PlusCircle,
  QrCode,
  Search,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import { useLayoutRole } from '../context/LayoutRoleContext';
import { api } from '../services/api';
import {
  CardGridSkeleton,
  ListCardsSkeleton,
  SkeletonLine,
  StatusBanner,
  TableRowsSkeleton,
} from '../components/common/MotionPrimitives';
import ProtectedProofImage from '../components/common/ProtectedProofImage';

const CATEGORIES = [
  'Electronics',
  'ID Cards & Documents',
  'Books & Notes',
  'Bags & Accessories',
  'Keys & Wallets',
  'Clothing & Bottles',
  'Other',
];

const STATUS_COLOR = {
  PENDING_REVIEW: 'text-amber-700',
  REJECTED_REPORT: 'text-red-700',
  ACTIVE: 'text-emerald-700',
  CLAIM_UNDER_REVIEW: 'text-blue-700',
  CLAIM_APPROVED: 'text-blue-800',
  HANDED_OVER: 'text-emerald-800',
  CLOSED: 'text-slate-600',
  PENDING: 'text-amber-700',
  APPROVED: 'text-emerald-700',
  REJECTED: 'text-red-700',
};

export function DashboardPage() {
  const { user, isAuthenticated, roleProfile } = useLayoutRole();
  const [myItems, setMyItems] = useState([]);
  const [myClaims, setMyClaims] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    if (!isAuthenticated) {
      setMyItems([]);
      setMyClaims([]);
      setNotifications([]);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const [itemsRes, claimsRes, notifRes] = await Promise.all([
        api.items.listMine(),
        api.claims.listMine(),
        api.notifications.list(),
      ]);
      setMyItems(itemsRes.items || []);
      setMyClaims(claimsRes.claims || []);
      setNotifications(notifRes.notifications || []);
    } catch (err) {
      setError(err.message || 'Could not load dashboard activity.');
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleMarkAllRead = async () => {
    try {
      await api.notifications.markAllRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {
      // Ignore transient mark-read failure
    }
  };

  const recoveredCount = myItems.filter(
    (item) => item.status === 'HANDED_OVER'
  ).length;
  const activeClaimsCount = myClaims.filter(
    (c) => c.status === 'PENDING' || c.status === 'APPROVED'
  ).length;

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="space-y-1.5">
        <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
          Campus Dashboard
        </h1>
        {isAuthenticated ? (
          <div className="space-y-1">
            <p className="text-sm font-medium text-slate-800 break-words">
              {user.fullName}{' '}
              <span className="font-mono text-xs font-normal text-slate-500 whitespace-nowrap">
                · {user.campusId}
              </span>{' '}
              <span className="text-xs font-normal text-slate-500 whitespace-nowrap">
                · {roleProfile.subtitle}
              </span>
            </p>
            <p className="text-xs sm:text-sm leading-relaxed text-slate-600">
              Standard campus web portal · No crypto wallet required.
            </p>
          </div>
        ) : (
          <p className="text-sm leading-relaxed text-slate-600">
            Sign in with your campus account to report items, submit ownership
            claims, and receive recovery notifications.
          </p>
        )}
      </div>

      <StatusBanner
        show={Boolean(error)}
        role="alert"
        className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
      >
        {error}
      </StatusBanner>

      {/* Summary strip */}
      <div className="ll-card grid grid-cols-1 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="flex items-center justify-between gap-4 p-4 sm:block sm:p-5">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-700 sm:font-medium sm:text-slate-500">
              My Reported Items
            </p>
            <p className="mt-0.5 text-xs text-slate-500 sm:hidden">
              Editable while pending review
            </p>
          </div>
          <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums shrink-0 sm:mt-2">
            {loading ? <SkeletonLine className="h-7 w-10" /> : myItems.length}
          </div>
          <p className="mt-1 hidden text-xs text-slate-500 sm:block">
            Editable while pending office review
          </p>
        </div>

        <div className="flex items-center justify-between gap-4 p-4 sm:block sm:p-5">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-700 sm:font-medium sm:text-slate-500">
              Active Claims
            </p>
            <p className="mt-0.5 text-xs text-slate-500 sm:hidden">
              Private proofs stay off-chain
            </p>
          </div>
          <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums shrink-0 sm:mt-2">
            {loading ? <SkeletonLine className="h-7 w-10" /> : activeClaimsCount}
          </div>
          <p className="mt-1 hidden text-xs text-slate-500 sm:block">
            Private claim proofs stay off-chain
          </p>
        </div>

        <div className="flex items-center justify-between gap-4 p-4 sm:block sm:p-5">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-700 sm:font-medium sm:text-slate-500">
              Recovered Items
            </p>
            <p className="mt-0.5 text-xs text-slate-500 sm:hidden">
              Confirmed at Security Desk
            </p>
          </div>
          <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums shrink-0 sm:mt-2">
            {loading ? <SkeletonLine className="h-7 w-10" /> : recoveredCount}
          </div>
          <p className="mt-1 hidden text-xs text-slate-500 sm:block">
            Confirmed at Campus Security Desk
          </p>
        </div>
      </div>

      {/* Quick actions */}
      <div className="ll-card rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <h2 className="font-display text-base font-semibold text-slate-900">
          Quick Actions
        </h2>
        <div className="mt-3 sm:mt-4 grid grid-cols-1 gap-2.5 sm:gap-3 sm:grid-cols-3">
          <Link
            to="/report"
            className="ll-card-interactive ll-icon flex min-h-[48px] items-center gap-3 rounded-lg border border-slate-200 px-4 py-3 text-sm font-medium text-slate-800 hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-800 active:bg-blue-50"
          >
            <PlusCircle className="h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />
            <span>Report Lost / Found</span>
          </Link>

          <Link
            to="/items"
            className="ll-card-interactive ll-icon flex min-h-[48px] items-center gap-3 rounded-lg border border-slate-200 px-4 py-3 text-sm font-medium text-slate-800 hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-800 active:bg-blue-50"
          >
            <Search className="h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />
            <span>Browse Campus Items</span>
          </Link>

          <Link
            to="/verify"
            className="ll-card-interactive ll-icon flex min-h-[48px] items-center gap-3 rounded-lg border border-slate-200 px-4 py-3 text-sm font-medium text-slate-800 hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-800 active:bg-blue-50"
          >
            <QrCode className="h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />
            <span>Verify QR Code</span>
          </Link>
        </div>
      </div>

      {/* Notifications feed */}
      {isAuthenticated && (
        <div className="ll-card overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4">
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <Bell className="h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />
              <span>Recent Notifications</span>
            </h2>
            {notifications.some((n) => !n.isRead) && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="ll-btn min-h-[36px] shrink-0 text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
              >
                Mark all read
              </button>
            )}
          </div>

          {notifications.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-slate-500 sm:px-6">
              No notifications yet. Updates on your reports, claims, and
              handovers will appear here.
            </div>
          ) : (
            <ul className="divide-y divide-slate-200">
              {notifications.slice(0, 6).map((notif) => (
                <li
                  key={notif.id}
                  className={`px-4 py-3.5 text-sm transition-colors duration-150 sm:px-6 sm:py-4 ${
                    notif.isRead ? 'bg-white' : 'bg-blue-50/40'
                  }`}
                >
                  <div className="flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
                    <p className="font-medium text-slate-900">{notif.title}</p>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                      {notif.createdAt}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {notif.message}
                  </p>
                  {notif.itemCode && (
                    <Link
                      to={`/items/${notif.itemCode}`}
                      className="mt-1.5 inline-flex min-h-[32px] items-center font-mono text-xs font-medium text-blue-700 hover:underline"
                    >
                      View {notif.itemCode}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Personal reports */}
      {isAuthenticated && (
        <div className="ll-card overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              My Submitted Reports
            </h2>
            <Link
              to="/report"
              className="ll-btn text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap shrink-0"
            >
              Submit New
            </Link>
          </div>

          {loading ? (
            <div className="p-4 sm:p-6">
              <TableRowsSkeleton rows={3} />
            </div>
          ) : myItems.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-slate-500 sm:px-6">
              You have not submitted any lost or found reports yet.
            </div>
          ) : (
            <>
              {/* Mobile card list (prevents horizontal table panning on narrow phones) */}
              <ul className="divide-y divide-slate-200 sm:hidden">
                {myItems.map((item) => (
                  <li key={item.id} className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-900">
                        {item.itemCode} · {item.reportType}
                      </span>
                      <span
                        className={`font-mono text-[11px] font-semibold ${
                          STATUS_COLOR[item.status] || 'text-slate-700'
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-slate-900 leading-snug">
                      {item.title}
                    </p>
                    <div className="flex items-center justify-between gap-3 pt-0.5">
                      <span className="min-w-0 truncate text-xs text-slate-500">
                        {item.location}
                      </span>
                      <Link
                        to={`/items/${item.itemCode}`}
                        className="inline-flex min-h-[36px] items-center text-xs font-medium text-blue-700 whitespace-nowrap shrink-0 hover:underline"
                      >
                        {item.status === 'PENDING_REVIEW' ? 'View / Edit' : 'View'}
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>

              {/* Tablet & desktop table */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full min-w-[600px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="px-6 py-3">Item Code</th>
                      <th className="px-6 py-3">Item</th>
                      <th className="px-6 py-3">Type</th>
                      <th className="px-6 py-3">Location</th>
                      <th className="px-6 py-3">Status</th>
                      <th className="px-6 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {myItems.map((item) => (
                      <tr key={item.id} className="transition-colors duration-150 hover:bg-slate-50/70">
                        <td className="px-6 py-3 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                          {item.itemCode}
                        </td>
                        <td className="px-6 py-3 text-xs font-medium text-slate-900">
                          {item.title}
                        </td>
                        <td className="px-6 py-3 text-xs text-slate-600 whitespace-nowrap">
                          {item.reportType}
                        </td>
                        <td className="px-6 py-3 text-xs text-slate-600">
                          {item.location}
                        </td>
                        <td
                          className={`px-6 py-3 font-mono text-xs font-medium whitespace-nowrap ${
                            STATUS_COLOR[item.status] || 'text-slate-700'
                          }`}
                        >
                          {item.status}
                        </td>
                        <td className="px-6 py-3 text-right whitespace-nowrap">
                          <Link
                            to={`/items/${item.itemCode}`}
                            className="text-xs font-medium text-blue-700 hover:underline"
                          >
                            {item.status === 'PENDING_REVIEW' ? 'View / Edit' : 'View'}
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function BrowseItemsPage() {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [locationFilter, setLocationFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const hasActiveFilters =
    Boolean(query) ||
    typeFilter !== 'all' ||
    categoryFilter !== 'all' ||
    Boolean(locationFilter) ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  const clearFilters = () => {
    setQuery('');
    setTypeFilter('all');
    setCategoryFilter('all');
    setLocationFilter('');
    setDateFrom('');
    setDateTo('');
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    const timer = setTimeout(() => {
      api.items
        .listPublic({
          q: query,
          reportType: typeFilter,
          category: categoryFilter,
          location: locationFilter,
          dateFrom,
          dateTo,
        })
        .then((data) => {
          if (!cancelled) setItems(data.items || []);
        })
        .catch((err) => {
          if (!cancelled) setError(err.message || 'Could not load campus listings.');
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, typeFilter, categoryFilter, locationFilter, dateFrom, dateTo]);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Browse Campus Items
        </h1>
        <p className="text-sm text-slate-600">
          Search verified lost and found listings by keyword, category, campus
          location, or date range.
        </p>
      </div>

      {/* Filter bar */}
      <div className="ll-card rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by item title, description, or code..."
              aria-label="Search campus items"
              className="ll-input block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white pl-10 pr-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
          </div>

          <div
            role="group"
            aria-label="Filter by report type"
            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 self-start"
          >
            {[
              { id: 'all', label: 'All' },
              { id: 'LOST', label: 'Lost' },
              { id: 'FOUND', label: 'Found' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTypeFilter(tab.id)}
                className={`ll-nav-item min-h-[34px] rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap ${
                  typeFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative flex items-center">
            <SlidersHorizontal
              className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-slate-500"
              aria-hidden="true"
            />
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
              className="ll-input min-h-[40px] w-full rounded-lg border border-slate-300 bg-white pl-8 pr-8 py-2 text-xs font-medium text-slate-700 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            >
              <option value="all">All Categories</option>
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="relative flex items-center">
            <MapPin
              className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-slate-500"
              aria-hidden="true"
            />
            <input
              type="text"
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              placeholder="Filter by building / location"
              aria-label="Filter by campus location"
              className="ll-input min-h-[40px] w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
          </div>

          <div className="relative flex items-center">
            <Calendar
              className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-slate-500"
              aria-hidden="true"
            />
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="From date"
              title="From date"
              className="ll-input min-h-[40px] w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-2 font-mono text-xs text-slate-700 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
          </div>

          <div className="flex items-center gap-2">
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="To date"
              title="To date"
              className="ll-input min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-700 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="ll-btn min-h-[40px] shrink-0 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      <StatusBanner
        show={Boolean(error)}
        role="alert"
        className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
      >
        {error}
      </StatusBanner>

      {loading ? (
        <CardGridSkeleton count={6} />
      ) : items.length === 0 ? (
        <div className="ll-card ll-fade-in rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
          <h2 className="font-display text-base font-semibold text-slate-900">
            {hasActiveFilters
              ? 'No Matching Items Found'
              : 'No Published Campus Listings Yet'}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600">
            {hasActiveFilters
              ? 'Try widening your search terms, location, or date range.'
              : 'Reports appear here after a campus administrator reviews and approves them.'}
          </p>
          <div className="mt-5 flex justify-center gap-3">
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className="ll-btn inline-flex min-h-[42px] items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Clear All Filters
              </button>
            ) : (
              <Link
                to="/report"
                className="ll-btn inline-flex min-h-[42px] items-center justify-center rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
              >
                Report an Item
              </Link>
            )}
          </div>
        </div>
      ) : (
        <div className="ll-fade-in grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <Link
              key={item.id}
              to={`/items/${item.itemCode}`}
              className="ll-card-interactive group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white hover:border-blue-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
            >
              {item.imageUrl ? (
                <div className="overflow-hidden border-b border-slate-200">
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="h-44 w-full object-cover transition-transform duration-200 group-hover:scale-[1.02] motion-reduce:transform-none"
                  />
                </div>
              ) : (
                <div className="flex h-44 w-full items-center justify-center border-b border-slate-200 bg-slate-100 text-xs font-medium text-slate-500">
                  No photo attached
                </div>
              )}

              <div className="flex flex-1 flex-col p-5">
                <p className="text-xs text-slate-500">
                  <span className="font-mono font-medium text-slate-700">
                    {item.itemCode}
                  </span>
                  <span aria-hidden="true"> · </span>
                  <span>{item.reportType}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{item.category}</span>
                </p>

                <h2 className="mt-1.5 font-display text-base font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">
                  {item.title}
                </h2>
                <p className="mt-1.5 line-clamp-2 text-sm text-slate-600">
                  {item.description}
                </p>

                <div className="mt-auto pt-4 flex items-center justify-between gap-2 text-xs text-slate-500 border-t border-slate-100">
                  <span className="min-w-0 truncate">
                    {item.location} ·{' '}
                    <span className="font-mono tabular-nums">
                      {item.dateOccurred}
                    </span>
                  </span>
                  <span
                    className={`font-mono font-medium shrink-0 ${
                      STATUS_COLOR[item.status] || 'text-blue-700'
                    }`}
                  >
                    {item.status}
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function ReportItemPage() {
  const { isAuthenticated } = useLayoutRole();
  const [reportType, setReportType] = useState('LOST');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [location, setLocation] = useState('');
  const [dateOccurred, setDateOccurred] = useState(
    () => new Date().toISOString().slice(0, 10)
  );
  const [description, setDescription] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdItem, setCreatedItem] = useState(null);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setCreatedItem(null);
    setSubmitting(true);

    try {
      const formData = new FormData();
      formData.append('reportType', reportType);
      formData.append('title', title);
      formData.append('category', category);
      formData.append('location', location);
      formData.append('dateOccurred', dateOccurred);
      formData.append('description', description);
      if (imageFile) {
        formData.append('image', imageFile);
      }

      const data = await api.items.create(formData);
      setCreatedItem(data.item);
      setTitle('');
      setLocation('');
      setDescription('');
      setImageFile(null);
      setFileInputKey((k) => k + 1);
    } catch (err) {
      setError(err.message || 'Could not submit item report.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="max-w-2xl rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-4">
        <h1 className="font-display text-xl font-bold text-slate-900">
          Sign In to Report an Item
        </h1>
        <p className="text-sm text-slate-600">
          Students, faculty, and staff must sign in with their campus account to
          submit lost or found reports. No MetaMask wallet is required.
        </p>
        <div>
          <Link
            to="/login"
            className="inline-flex min-h-[42px] items-center justify-center rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
          >
            Sign In
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Report Lost or Found Item
        </h1>
        <p className="text-sm text-slate-600">
          Reports enter{' '}
          <span className="font-mono text-xs text-slate-800">PENDING_REVIEW</span>{' '}
          off-chain first. Do not include phone numbers or private ID numbers in
          public descriptions.
        </p>
      </div>

      <StatusBanner
        show={Boolean(createdItem)}
        role="status"
        className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 space-y-2"
      >
        {createdItem && (
          <>
            <p className="font-semibold">
              Report submitted successfully ·{' '}
              <span className="font-mono">{createdItem.itemCode}</span>
            </p>
            <p className="text-xs text-emerald-800">
              Status: <span className="font-mono">{createdItem.status}</span> ·
              SHA-256 Record Hash:{' '}
              <span className="font-mono break-all">{createdItem.recordHash}</span>
            </p>
            <Link
              to={`/items/${createdItem.itemCode}`}
              className="inline-block text-xs font-semibold text-emerald-900 underline underline-offset-2"
            >
              View or Edit Submitted Report
            </Link>
          </>
        )}
      </StatusBanner>

      <StatusBanner
        show={Boolean(error)}
        role="alert"
        className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
      >
        {error}
      </StatusBanner>

      <form
        onSubmit={handleSubmit}
        className="ll-card rounded-xl border border-slate-200 bg-white p-6 space-y-4"
      >
        <div>
          <p className="text-xs font-medium text-slate-700">Report Type</p>
          <div className="mt-2 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
            {[
              { id: 'LOST', label: 'I Lost an Item' },
              { id: 'FOUND', label: 'I Found an Item' },
            ].map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setReportType(option.id)}
                className={`ll-nav-item min-h-[38px] rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                  reportType === option.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label
            htmlFor="report-title"
            className="block text-xs font-medium text-slate-700"
          >
            Item Title
          </label>
          <input
            id="report-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Black Casio Scientific Calculator"
            required
            className="ll-input mt-1.5 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="report-category"
              className="block text-xs font-medium text-slate-700"
            >
              Category
            </label>
            <select
              id="report-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="ll-input mt-1.5 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="report-date"
              className="block text-xs font-medium text-slate-700"
            >
              Date Lost / Found
            </label>
            <input
              id="report-date"
              type="date"
              value={dateOccurred}
              onChange={(e) => setDateOccurred(e.target.value)}
              required
              className="ll-input mt-1.5 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="report-location"
            className="block text-xs font-medium text-slate-700"
          >
            Campus Location
          </label>
          <input
            id="report-location"
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="e.g., Central Library, 2nd Floor Reading Room"
            required
            className="ll-input mt-1.5 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
          />
        </div>

        <div>
          <label
            htmlFor="report-description"
            className="block text-xs font-medium text-slate-700"
          >
            Public Description (Exclude Personal Contact Details)
          </label>
          <textarea
            id="report-description"
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe color, brand, and general appearance. Keep one identifying detail private for ownership verification."
            required
            className="ll-input mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
          />
        </div>

        <div>
          <label
            htmlFor="report-image"
            className="block text-xs font-medium text-slate-700"
          >
            Optional Photo (JPEG, PNG, or WebP · Max 5 MB)
          </label>
          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            <label
              htmlFor="report-image"
              className="ll-btn ll-icon inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{imageFile ? 'Change Image' : 'Choose Image'}</span>
            </label>
            <input
              key={fileInputKey}
              id="report-image"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setImageFile(e.target.files?.[0] || null)}
              className="sr-only"
            />
            <span className="min-w-0 flex-1 truncate text-xs text-slate-500">
              {imageFile ? imageFile.name : 'No file selected'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="submit"
            disabled={submitting}
            className="ll-btn inline-flex min-h-[44px] items-center justify-center rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
          >
            {submitting ? 'Submitting...' : 'Submit Item Report'}
          </button>

          <Link
            to="/dashboard"
            className="ll-btn inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}

export function MyClaimsPage() {
  const { isAuthenticated } = useLayoutRole();
  const [claims, setClaims] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isAuthenticated) {
      setClaims([]);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError('');
    api.claims
      .listMine()
      .then((data) => {
        if (!cancelled) setClaims(data.claims || []);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load your claims.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  if (!isAuthenticated) {
    return (
      <div className="max-w-2xl rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-4">
        <h1 className="font-display text-xl font-bold text-slate-900">
          Sign In to View Your Claims
        </h1>
        <p className="text-sm text-slate-600">
          Sign in with your campus account to view submitted ownership claims
          and handover instructions.
        </p>
        <Link
          to="/login"
          className="inline-flex min-h-[42px] items-center justify-center rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
        >
          Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          My Ownership Claims
        </h1>
        <p className="text-sm text-slate-600">
          Track private ownership claims submitted to the Campus Lost &amp; Found
          office.
        </p>
      </div>

      <StatusBanner
        show={Boolean(error)}
        role="alert"
        className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
      >
        {error}
      </StatusBanner>

      {loading ? (
        <ListCardsSkeleton count={3} />
      ) : claims.length === 0 ? (
        <div className="ll-card ll-fade-in rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
          <ClipboardCheck className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
          <h2 className="mt-3 font-display text-base font-semibold text-slate-900">
            No Ownership Claims Yet
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600">
            Open any published Found item to submit private proof of ownership.
          </p>
          <div className="mt-5">
            <Link
              to="/items"
              className="ll-btn inline-flex min-h-[42px] items-center justify-center rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
            >
              Browse Found Items
            </Link>
          </div>
        </div>
      ) : (
        <div className="ll-fade-in space-y-4">
          {claims.map((claim) => (
            <div
              key={claim.id}
              className="ll-card rounded-xl border border-slate-200 bg-white p-6 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs text-slate-500">
                    <span className="font-mono font-medium text-slate-700">
                      {claim.itemCode}
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span>{claim.itemCategory}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{claim.itemLocation}</span>
                  </p>
                  <Link
                    to={`/items/${claim.itemCode}`}
                    className="mt-1 inline-block font-display text-base font-semibold text-slate-900 hover:text-blue-700"
                  >
                    {claim.itemTitle}
                  </Link>
                </div>

                <div className="text-xs sm:text-right">
                  <p
                    className={`font-mono font-semibold ${
                      STATUS_COLOR[claim.status] || 'text-slate-700'
                    }`}
                  >
                    Claim: {claim.status}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                    Item: {claim.itemStatus}
                  </p>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3 text-sm text-slate-700">
                <p className="text-xs font-medium text-slate-500">
                  Your Private Proof
                </p>
                <p className="mt-1">{claim.proofDescription}</p>
                {claim.hasProofImage && (
                  <div className="mt-3">
                    <ProtectedProofImage claimId={claim.id} />
                  </div>
                )}
              </div>

              {claim.adminNotes && (
                <div className="border-t border-slate-100 pt-3 text-xs text-slate-600">
                  <span className="font-semibold text-slate-800">
                    Campus Office Note:{' '}
                  </span>
                  {claim.adminNotes}
                </div>
              )}

              {claim.status === 'APPROVED' && !claim.handedOverAt && (
                <div className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-medium text-blue-900">
                  Claim approved. Bring your valid college ID card to the Campus
                  Lost &amp; Found desk to complete physical handover.
                </div>
              )}

              {claim.handedOverAt && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900">
                  Handover confirmed on{' '}
                  <span className="font-mono">{claim.handedOverAt}</span>.
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
