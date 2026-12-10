import { Outlet, useLocation } from 'react-router-dom';
import { PageTransition } from '../common/MotionPrimitives';
import Sidebar from './Sidebar';
import WorkspaceHeader from './WorkspaceHeader';
import MobileDrawer from './MobileDrawer';
import MobileBottomNav from './MobileBottomNav';
import AdminWalletModal from './AdminWalletModal';

export default function AppLayout() {
  const location = useLocation();

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop persistent sidebar */}
      <Sidebar />

      {/* Mobile / tablet slide-over drawer */}
      <MobileDrawer />

      {/* Right column: top header + scrollable page content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <WorkspaceHeader />

        <main className="flex-1 min-w-0 px-3.5 py-5 pb-20 sm:px-6 sm:py-6 md:pb-8 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <PageTransition routeKey={location.pathname}>
              <Outlet />
            </PageTransition>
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
