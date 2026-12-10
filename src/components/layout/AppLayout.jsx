import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import WorkspaceHeader from './WorkspaceHeader';
import MobileDrawer from './MobileDrawer';
import MobileBottomNav from './MobileBottomNav';
import AdminWalletModal from './AdminWalletModal';

export default function AppLayout() {
  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop persistent sidebar */}
      <Sidebar />

      {/* Mobile / tablet slide-over drawer */}
      <MobileDrawer />

      {/* Right column: top header + scrollable page content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <WorkspaceHeader />

        <main className="flex-1 px-4 py-6 pb-20 sm:px-6 md:pb-8 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Compact fixed mobile bottom tabs */}
      <MobileBottomNav />

      {/* Admin-only registrar wallet dialog */}
      <AdminWalletModal />
    </div>
  );
}
