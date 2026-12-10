import { createContext, useContext, useEffect, useState } from 'react';
import { ROLE_OPTIONS } from '../config/navigation';
import { api, clearAuthToken, setAuthToken } from '../services/api';

const LayoutRoleContext = createContext(null);

export function LayoutRoleProvider({ children }) {
  const [user, setUser] = useState(null);
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [walletModalOpen, setWalletModalOpen] = useState(false);

  const refreshSetupStatus = async () => {
    try {
      const data = await api.auth.setupStatus();
      setNeedsAdminSetup(Boolean(data.needsAdminSetup));
    } catch {
      // Non-blocking on initial render
    }
  };

  useEffect(() => {
    refreshSetupStatus();
  }, []);

  const login = async (credentials) => {
    const data = await api.auth.login(credentials);
    setAuthToken(data.token);
    setUser(data.user);
    return data.user;
  };

  const register = async (payload) => {
    const data = await api.auth.register(payload);
    setAuthToken(data.token);
    setUser(data.user);
    return data.user;
  };

  const setupFirstAdmin = async (payload) => {
    const data = await api.auth.adminSetup(payload);
    setAuthToken(data.token);
    setUser(data.user);
    setNeedsAdminSetup(false);
    return data.user;
  };

  const refreshUser = async () => {
    try {
      const data = await api.auth.me();
      if (data?.user) {
        setUser(data.user);
        return data.user;
      }
    } catch {
      // Keep current state if refresh fails
    }
    return null;
  };

  const logout = async () => {
    try {
      if (user) {
        await api.auth.logout();
      }
    } catch {
      // Clear local memory session even if token already expired
    } finally {
      clearAuthToken();
      setUser(null);
      setWalletModalOpen(false);
    }
  };

  const role = user?.role || 'student';
  const roleProfile = user
    ? {
        id: user.role,
        label: user.fullName,
        subtitle:
          user.role === 'admin'
            ? 'Campus Registrar'
            : user.role === 'faculty'
              ? 'Faculty'
              : 'Student',
      }
    : {
        id: 'guest',
        label: 'Guest',
        subtitle: 'Sign in required for actions',
      };

  const value = {
    user,
    isAuthenticated: Boolean(user),
    role,
    roleProfile,
    isAdmin: user?.role === 'admin',
    needsAdminSetup,
    refreshSetupStatus,
    refreshUser,
    login,
    register,
    setupFirstAdmin,
    logout,
    mobileDrawerOpen,
    setMobileDrawerOpen,
    walletModalOpen,
    setWalletModalOpen,
    roleOptions: ROLE_OPTIONS,
  };

  return (
    <LayoutRoleContext.Provider value={value}>
      {children}
    </LayoutRoleContext.Provider>
  );
}

export function useLayoutRole() {
  const ctx = useContext(LayoutRoleContext);
  if (!ctx) {
    throw new Error('useLayoutRole must be used within a LayoutRoleProvider');
  }
  return ctx;
}
