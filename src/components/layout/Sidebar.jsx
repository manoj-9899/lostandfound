import { Link, NavLink, useNavigate } from 'react-router-dom';
import { LogIn, LogOut, Wallet } from 'lucide-react';
import BrandLogo from './BrandLogo';
import { ADMIN_NAV_ITEMS, CAMPUS_NAV_ITEMS } from '../../config/navigation';
import { useLayoutRole } from '../../context/LayoutRoleContext';
import { truncateAddress } from '../../services/blockchainClient';

export function SidebarNavContent({ onNavigate }) {
  const { user, isAuthenticated, isAdmin, logout, setWalletModalOpen } =
    useLayoutRole();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await logout();
    if (onNavigate) onNavigate();
    navigate('/login');
  };

  const renderNavLink = (item) => {
    const Icon = item.icon;
    return (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.end}
        onClick={onNavigate}
        className={({ isActive }) =>
          `flex min-h-[40px] items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
            isActive
              ? 'bg-blue-50 text-blue-700'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`
        }
      >
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="truncate">{item.label}</span>
      </NavLink>
    );
  };

  const hasVerifiedWallet = Boolean(
    isAdmin && user?.walletVerified && user?.walletAddress
  );

  return (
    <div className="flex h-full flex-col">
      {/* Sidebar brand header */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 px-5">
        <BrandLogo to="/" />
      </div>

      {/* Scrollable navigation lists */}
      <div className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
        {isAdmin && (
          <div>
            <p className="px-3 pb-2 text-xs font-medium text-slate-500">
              Administration
            </p>
            <nav aria-label="Administration navigation" className="space-y-1">
              {ADMIN_NAV_ITEMS.map(renderNavLink)}
            </nav>
          </div>
        )}

        <div>
          <p className="px-3 pb-2 text-xs font-medium text-slate-500">
            Campus Portal
          </p>
          <nav aria-label="Campus portal navigation" className="space-y-1">
            {CAMPUS_NAV_ITEMS.map(renderNavLink)}
          </nav>
        </div>
      </div>

      {/* Bottom section: Admin-only wallet action + Authenticated account summary */}
      <div className="shrink-0 border-t border-slate-200 p-4 space-y-3">
        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              if (onNavigate) onNavigate();
              setWalletModalOpen(true);
            }}
            className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-medium text-slate-800 transition-colors duration-150 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            <span className="flex items-center gap-2 truncate">
              <Wallet className="h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />
              <span className="truncate font-mono text-[11px]">
                {hasVerifiedWallet
                  ? truncateAddress(user.walletAddress)
                  : 'Registrar Wallet'}
              </span>
            </span>
            <span
              className={`shrink-0 text-[11px] font-medium ${
                hasVerifiedWallet ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {hasVerifiedWallet ? 'Verified' : 'Connect'}
            </span>
          </button>
        )}

        {isAuthenticated ? (
          <div className="space-y-2">
            <div className="px-2">
              <p className="truncate text-xs font-semibold text-slate-900">
                {user.fullName}
              </p>
              <p className="truncate text-[11px] text-slate-500">
                {user.campusId} · {user.role.charAt(0).toUpperCase() + user.role.slice(1)}
              </p>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-600 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
            >
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        ) : (
          <Link
            to="/login"
            onClick={onNavigate}
            className="flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-blue-700 px-3 py-2 text-xs font-medium text-white transition-colors duration-150 hover:bg-blue-800"
          >
            <LogIn className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Sign In to LostLink</span>
          </Link>
        )}
      </div>
    </div>
  );
}

export default function Sidebar() {
  return (
    <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col border-r border-slate-200 bg-white">
      <SidebarNavContent />
    </aside>
  );
}
