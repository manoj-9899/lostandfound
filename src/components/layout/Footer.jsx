import { Link } from 'react-router-dom';
import BrandLogo from './BrandLogo';
import { useLayoutRole } from '../../context/LayoutRoleContext';

export default function Footer() {
  const year = new Date().getFullYear();
  const { isAuthenticated, isAdmin } = useLayoutRole();

  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
          <div className="space-y-3">
            <BrandLogo to="/" />
            <p className="max-w-xs text-sm leading-relaxed text-slate-600">
              Tamper-evident campus lost &amp; found verification. Personal data
              stays off-chain while verified records anchor on-chain.
            </p>
          </div>

          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Campus Services
            </h2>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              <li>
                <Link to="/items" className="hover:text-slate-900 transition-colors">
                  Browse Lost &amp; Found
                </Link>
              </li>
              <li>
                <Link to="/report" className="hover:text-slate-900 transition-colors">
                  Report an Item
                </Link>
              </li>
              <li>
                <Link to="/verify" className="hover:text-slate-900 transition-colors">
                  Verify QR Record
                </Link>
              </li>
              <li>
                <Link
                  to={isAuthenticated && isAdmin ? '/admin' : '/dashboard'}
                  className="hover:text-slate-900 transition-colors"
                >
                  {isAuthenticated && isAdmin ? 'Admin Console' : 'Campus Workspace'}
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Campus Lost &amp; Found Office
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Student Affairs &amp; Campus Security Desk
              <br />
              Monday – Saturday, 08:30 AM – 06:00 PM
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Bring your valid college ID card for physical handover verification.
            </p>
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-2 border-t border-slate-200 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <p>&copy; {year} CampusLedger. All personal data stays off-chain.</p>
          <div className="flex items-center gap-4">
            {isAuthenticated ? (
              <Link
                to={isAdmin ? '/admin' : '/dashboard'}
                className="font-medium text-blue-700 hover:text-blue-900 transition-colors"
              >
                {isAdmin ? 'Open Admin Console' : 'Open Campus Workspace'}
              </Link>
            ) : (
              <>
                <Link to="/login" className="hover:text-slate-900 transition-colors">
                  Sign In
                </Link>
                <Link to="/register" className="hover:text-slate-900 transition-colors">
                  Create Account
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
}
