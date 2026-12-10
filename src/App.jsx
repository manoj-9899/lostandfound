import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { CampusLedgerMotionProvider } from './components/common/MotionPrimitives';
import { LayoutRoleProvider } from './context/LayoutRoleContext';
import { WalletProvider } from './context/WalletContext';
import PublicLayout from './components/layout/PublicLayout';
import AppLayout from './components/layout/AppLayout';
import LandingPage from './pages/LandingPage';
import AuthPage from './pages/AuthPage';
import VerifyPage from './pages/VerifyPage';
import ItemDetailPage from './pages/ItemDetailPage';
import {
  BrowseItemsPage,
  DashboardPage,
  MyClaimsPage,
  ReportItemPage,
} from './pages/WorkspaceViews';
import {
  AdminClaimsPage,
  AdminItemsPage,
  AdminOverviewPage,
  AdminUsersPage,
} from './pages/AdminViews';

export default function App() {
  return (
    <CampusLedgerMotionProvider>
      <LayoutRoleProvider>
        <WalletProvider>
        <BrowserRouter>
        <Routes>
          {/* Public site & no-login QR verification routes */}
          <Route element={<PublicLayout />}>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<AuthPage />} />
            <Route path="/register" element={<AuthPage />} />
            <Route path="/verify" element={<VerifyPage />} />
            <Route path="/verify/:itemCode" element={<VerifyPage />} />
          </Route>

          {/* Campus workspace & admin console routes */}
          <Route element={<AppLayout />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/items" element={<BrowseItemsPage />} />
            <Route path="/items/:itemCode" element={<ItemDetailPage />} />
            <Route path="/report" element={<ReportItemPage />} />
            <Route path="/claims" element={<MyClaimsPage />} />

            <Route path="/admin" element={<AdminOverviewPage />} />
            <Route path="/admin/items" element={<AdminItemsPage />} />
            <Route path="/admin/claims" element={<AdminClaimsPage />} />
            <Route path="/admin/users" element={<AdminUsersPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </BrowserRouter>
        </WalletProvider>
      </LayoutRoleProvider>
    </CampusLedgerMotionProvider>
  );
}
