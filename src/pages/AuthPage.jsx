import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useLayoutRole } from '../context/LayoutRoleContext';

export default function AuthPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { login, register, setupFirstAdmin, needsAdminSetup } = useLayoutRole();
  const isRegister = location.pathname === '/register';

  const [mode, setMode] = useState(isRegister ? 'register' : 'login');
  const [selectedRole, setSelectedRole] = useState('student');
  const [fullName, setFullName] = useState('');
  const [campusId, setCampusId] = useState('');
  const [department, setDepartment] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Keep local mode synced when switching between /login and /register links
  const activeMode =
    mode === 'admin-setup' && needsAdminSetup
      ? 'admin-setup'
      : isRegister
        ? 'register'
        : 'login';

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMessage('');
    setSubmitting(true);

    try {
      let signedInUser;

      if (activeMode === 'admin-setup') {
        signedInUser = await setupFirstAdmin({
          fullName,
          campusId: campusId || 'ADMIN-001',
          department: department || 'Campus Security & Student Affairs',
          email,
          password,
        });
      } else if (activeMode === 'register') {
        signedInUser = await register({
          fullName,
          campusId,
          department,
          email,
          password,
          role: selectedRole,
        });
      } else {
        signedInUser = await login({ email, password });
      }

      navigate(signedInUser.role === 'admin' ? '/admin' : '/dashboard');
    } catch (err) {
      setErrorMessage(err.message || 'Authentication failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-7xl justify-center px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            {activeMode === 'admin-setup'
              ? 'Claim Initial Admin Account'
              : activeMode === 'register'
                ? 'Create Campus Account'
                : 'Sign In to LostLink'}
          </h1>
          <p className="text-sm text-slate-600">
            {activeMode === 'admin-setup'
              ? 'First-run setup: create the primary Campus Administrator account. This one-time setup locks automatically once claimed.'
              : activeMode === 'register'
                ? 'Register with your college email and campus ID. No crypto wallet required.'
                : 'Use your campus credentials to report items, track claims, or manage records.'}
          </p>
        </div>

        {/* Auth mode tabs */}
        <div className="mt-6 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
          <Link
            to="/login"
            onClick={() => {
              setMode('login');
              setErrorMessage('');
            }}
            className={`flex min-h-[38px] items-center justify-center rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
              activeMode === 'login'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sign In
          </Link>
          <Link
            to="/register"
            onClick={() => {
              setMode('register');
              setErrorMessage('');
            }}
            className={`flex min-h-[38px] items-center justify-center rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
              activeMode === 'register'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Register
          </Link>
        </div>

        {needsAdminSetup && activeMode !== 'admin-setup' && (
          <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-3.5 text-xs text-blue-900">
            <p className="font-medium">No Campus Administrator configured yet.</p>
            <button
              type="button"
              onClick={() => {
                setMode('admin-setup');
                setErrorMessage('');
              }}
              className="mt-1.5 font-semibold text-blue-700 underline underline-offset-2 hover:text-blue-900"
            >
              Claim initial Campus Administrator account
            </button>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
          >
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {(activeMode === 'register' || activeMode === 'admin-setup') && (
            <>
              <div>
                <label
                  htmlFor="auth-fullname"
                  className="block text-xs font-medium text-slate-700"
                >
                  Full Name
                </label>
                <input
                  id="auth-fullname"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g., Priya Sharma"
                  required
                  className="mt-1.5 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="auth-campus-id"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Campus ID
                  </label>
                  <input
                    id="auth-campus-id"
                    type="text"
                    value={campusId}
                    onChange={(e) => setCampusId(e.target.value)}
                    placeholder={
                      activeMode === 'admin-setup' ? 'ADMIN-001' : 'CS2026-042'
                    }
                    required
                    className="mt-1.5 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="auth-department"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Department
                  </label>
                  <input
                    id="auth-department"
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="e.g., Computer Science"
                    className="mt-1.5 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="block text-xs font-medium text-slate-700"
            >
              College Email
            </label>
            <input
              id="auth-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@college.edu"
              required
              className="mt-1.5 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="block text-xs font-medium text-slate-700"
            >
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={
                activeMode === 'admin-setup'
                  ? 'Minimum 10 characters'
                  : activeMode === 'register'
                    ? 'Minimum 8 characters'
                    : 'Enter password'
              }
              minLength={
                activeMode === 'admin-setup'
                  ? 10
                  : activeMode === 'register'
                    ? 8
                    : 1
              }
              required
              className="mt-1.5 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
          </div>

          {activeMode === 'register' && (
            <div>
              <label
                htmlFor="auth-role"
                className="block text-xs font-medium text-slate-700"
              >
                Campus Role
              </label>
              <select
                id="auth-role"
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value)}
                className="mt-1.5 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              >
                <option value="student">Student</option>
                <option value="faculty">Faculty</option>
              </select>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 flex min-h-[44px] w-full items-center justify-center rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-blue-800 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
          >
            {submitting
              ? 'Please wait...'
              : activeMode === 'admin-setup'
                ? 'Create Administrator Account'
                : activeMode === 'register'
                  ? 'Create Campus Account'
                  : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}
