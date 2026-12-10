import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { StatusBanner } from '../components/common/MotionPrimitives';
import { useLayoutRole } from '../context/LayoutRoleContext';

const DEMO_LOGIN_PRESETS = [
  {
    label: 'Admin',
    subtitle: 'Registrar · MetaMask',
    email: 'admin@dbatu.ac.in',
    password: '12345678',
  },
  {
    label: 'Student 1',
    subtitle: 'Aarav · Reporter',
    email: 'aarav@dbatu.ac.in',
    password: '12345678',
  },
  {
    label: 'Student 2',
    subtitle: 'Maya · Claimant',
    email: 'maya@dbatu.ac.in',
    password: '12345678',
  },
  {
    label: 'Faculty',
    subtitle: 'Dr. Meera',
    email: 'meera@dbatu.ac.in',
    password: '12345678',
  },
];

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
  const [showPassword, setShowPassword] = useState(false);
  const [filledDemoEmail, setFilledDemoEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const handleFillDemoAccount = (preset) => {
    setEmail(preset.email);
    setPassword(preset.password);
    setFilledDemoEmail(preset.email);
    setErrorMessage('');
  };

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
      <div className="ll-card w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            {activeMode === 'admin-setup'
              ? 'Claim Initial Admin Account'
              : activeMode === 'register'
                ? 'Create Campus Account'
                : 'Sign In to CampusLedger'}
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
            className={`ll-nav-item flex min-h-[38px] items-center justify-center rounded-md text-xs font-medium whitespace-nowrap ${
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
            className={`ll-nav-item flex min-h-[38px] items-center justify-center rounded-md text-xs font-medium whitespace-nowrap ${
              activeMode === 'register'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Register
          </Link>
        </div>

        <StatusBanner
          show={Boolean(needsAdminSetup && activeMode !== 'admin-setup')}
          role="status"
          className="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-3.5 text-xs text-blue-900"
        >
          <p className="font-medium">No Campus Administrator configured yet.</p>
          <button
            type="button"
            onClick={() => {
              setMode('admin-setup');
              setErrorMessage('');
            }}
            className="ll-btn mt-1.5 font-semibold text-blue-700 underline underline-offset-2 hover:text-blue-900"
          >
            Claim initial Campus Administrator account
          </button>
        </StatusBanner>

        <StatusBanner
          show={Boolean(errorMessage)}
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
        >
          {errorMessage}
        </StatusBanner>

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
                  className="ll-input mt-1.5 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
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
                    className="ll-input mt-1.5 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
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
                    className="ll-input mt-1.5 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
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
              onChange={(e) => {
                setEmail(e.target.value);
                setFilledDemoEmail('');
              }}
              placeholder="name@dbatu.ac.in"
              autoComplete="email"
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
            <div className="relative mt-1.5">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setFilledDemoEmail('');
                }}
                placeholder={
                  activeMode === 'admin-setup'
                    ? 'Minimum 10 characters'
                    : activeMode === 'register'
                      ? 'Minimum 8 characters'
                      : 'Enter password'
                }
                autoComplete={
                  activeMode === 'login' ? 'current-password' : 'new-password'
                }
                minLength={
                  activeMode === 'admin-setup'
                    ? 10
                    : activeMode === 'register'
                      ? 8
                      : 1
                }
                required
                className="ll-input block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white pl-3.5 pr-10 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="ll-btn ll-icon absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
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
                className="ll-input mt-1.5 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              >
                <option value="student">Student</option>
                <option value="faculty">Faculty</option>
              </select>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="ll-btn mt-2 flex min-h-[44px] w-full items-center justify-center rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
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

        {activeMode === 'login' && (
          <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-900">
                Quick-Fill Demo Account
              </p>
              <span className="font-mono text-[11px] text-slate-500">
                Pass: 12345678
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {DEMO_LOGIN_PRESETS.map((preset) => {
                const isSelected = filledDemoEmail === preset.email;
                return (
                  <button
                    key={preset.email}
                    type="button"
                    onClick={() => handleFillDemoAccount(preset)}
                    className={`ll-card-interactive ll-btn flex flex-col items-start rounded-lg border px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50 text-blue-900'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-blue-300 hover:bg-blue-50/40'
                    }`}
                  >
                    <span className="text-xs font-semibold">{preset.label}</span>
                    <span className="text-[11px] text-slate-500 truncate w-full">
                      {preset.subtitle}
                    </span>
                    <span className="mt-0.5 font-mono text-[10px] text-slate-600 truncate w-full">
                      {preset.email}
                    </span>
                  </button>
                );
              })}
            </div>

            <p className="text-[11px] text-slate-500">
              Select a role above to fill email &amp; password, then click{' '}
              <strong className="font-medium text-slate-700">Sign In</strong>{' '}
              (requires <span className="font-mono">npm run db:seed</span>).
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
