// Keep JWT session token strictly in JS memory (never in localStorage/sessionStorage).
let memoryToken = null;

export function setAuthToken(token) {
  memoryToken = token || null;
}

export function getAuthToken() {
  return memoryToken;
}

export function clearAuthToken() {
  memoryToken = null;
}

async function request(path, options = {}) {
  const headers = new Headers(options.headers || {});

  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }

  const isFormData = options.body instanceof FormData;
  if (!isFormData && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(data.error || 'Request failed. Please try again.');
    error.status = response.status;
    error.details = data.details || [];
    throw error;
  }

  return data;
}

async function requestBlob(path) {
  const headers = new Headers();
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }

  const response = await fetch(path, { headers });
  if (!response.ok) {
    throw new Error('Could not load protected proof image.');
  }
  return response.blob();
}

export const api = {
  auth: {
    setupStatus: () => request('/api/auth/setup-status'),
    adminSetup: (payload) =>
      request('/api/auth/admin-setup', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    register: (payload) =>
      request('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    login: (payload) =>
      request('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    logout: () => request('/api/auth/logout', { method: 'POST' }),
    me: () => request('/api/auth/me'),
  },

  items: {
    listPublic: (params = {}) => {
      const search = new URLSearchParams();
      if (params.q) search.set('q', params.q);
      if (params.reportType && params.reportType !== 'all') {
        search.set('reportType', params.reportType);
      }
      if (params.category && params.category !== 'all') {
        search.set('category', params.category);
      }
      if (params.location) search.set('location', params.location);
      if (params.dateFrom) search.set('dateFrom', params.dateFrom);
      if (params.dateTo) search.set('dateTo', params.dateTo);
      if (params.status && params.status !== 'all') {
        search.set('status', params.status);
      }
      const qs = search.toString();
      return request(`/api/items${qs ? `?${qs}` : ''}`);
    },
    listMine: () => request('/api/items/my/reports'),
    getOne: (identifier) =>
      request(`/api/items/${encodeURIComponent(identifier)}`),
    create: (formData) =>
      request('/api/items', {
        method: 'POST',
        body: formData,
      }),
    update: (identifier, formData) =>
      request(`/api/items/${encodeURIComponent(identifier)}`, {
        method: 'PATCH',
        body: formData,
      }),
  },

  claims: {
    listMine: () => request('/api/claims/mine'),
    submit: (formData) =>
      request('/api/claims', {
        method: 'POST',
        body: formData,
      }),
    fetchProofImageBlob: (claimId) =>
      requestBlob(`/api/claims/${encodeURIComponent(claimId)}/proof-image`),
  },

  notifications: {
    list: () => request('/api/notifications'),
    markRead: (id) =>
      request(`/api/notifications/${encodeURIComponent(id)}/read`, {
        method: 'PATCH',
      }),
    markAllRead: () =>
      request('/api/notifications/read-all', {
        method: 'PATCH',
      }),
  },

  admin: {
    overview: () => request('/api/admin/overview'),
    items: (params = {}) => {
      const search = new URLSearchParams();
      if (params.status && params.status !== 'ALL') {
        search.set('status', params.status);
      }
      if (params.reportType && params.reportType !== 'ALL') {
        search.set('reportType', params.reportType);
      }
      if (params.q) search.set('q', params.q);
      const qs = search.toString();
      return request(`/api/admin/items${qs ? `?${qs}` : ''}`);
    },
    reviewItem: (identifier, payload) =>
      request(`/api/admin/items/${encodeURIComponent(identifier)}/review`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    claims: (params = {}) => {
      const search = new URLSearchParams();
      if (params.status && params.status !== 'ALL') {
        search.set('status', params.status);
      }
      if (params.q) search.set('q', params.q);
      const qs = search.toString();
      return request(`/api/admin/claims${qs ? `?${qs}` : ''}`);
    },
    reviewClaim: (claimId, payload) =>
      request(`/api/admin/claims/${encodeURIComponent(claimId)}/review`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    confirmHandover: (payload) =>
      request('/api/admin/handovers', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    handovers: () => request('/api/admin/handovers'),
    users: () => request('/api/admin/users'),
    updateUserStatus: (userId, isActive) =>
      request(`/api/admin/users/${encodeURIComponent(userId)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive }),
      }),
  },

  blockchain: {
    config: () => request('/api/blockchain/config'),
    activity: () => request('/api/blockchain/activity'),
    walletChallenge: (walletAddress) =>
      request('/api/blockchain/wallet/challenge', {
        method: 'POST',
        body: JSON.stringify({ walletAddress }),
      }),
    walletVerify: (payload) =>
      request('/api/blockchain/wallet/verify', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    walletUnlink: () =>
      request('/api/blockchain/wallet', {
        method: 'DELETE',
      }),
    prepareRegister: (itemCode, payload = {}) =>
      request(
        `/api/blockchain/items/${encodeURIComponent(itemCode)}/prepare-register`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      ),
    confirmRegister: (itemCode, payload) =>
      request(
        `/api/blockchain/items/${encodeURIComponent(itemCode)}/confirm-register`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      ),
    prepareClaimDecision: (claimId, payload) =>
      request(
        `/api/blockchain/claims/${encodeURIComponent(claimId)}/prepare-decision`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      ),
    confirmClaimDecision: (claimId, payload) =>
      request(
        `/api/blockchain/claims/${encodeURIComponent(claimId)}/confirm-decision`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      ),
    prepareHandover: (payload) =>
      request('/api/blockchain/handovers/prepare', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    confirmHandover: (payload) =>
      request('/api/blockchain/handovers/confirm', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    prepareClose: (itemCode, payload = {}) =>
      request(
        `/api/blockchain/items/${encodeURIComponent(itemCode)}/prepare-close`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      ),
    confirmClose: (itemCode, payload) =>
      request(
        `/api/blockchain/items/${encodeURIComponent(itemCode)}/confirm-close`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      ),
    syncItem: (itemCode) =>
      request(`/api/blockchain/items/${encodeURIComponent(itemCode)}/sync`, {
        method: 'POST',
      }),
  },

  verify: {
    check: async (itemCode) => {
      const response = await fetch(
        `/api/verify/${encodeURIComponent(itemCode)}`
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok && !data.verificationState) {
        const error = new Error(
          data.error || data.message || 'Verification request failed.'
        );
        error.status = response.status;
        throw error;
      }
      return data;
    },
    getQr: (itemCode) =>
      request(`/api/verify/${encodeURIComponent(itemCode)}/qr`),
    getQrPngUrl: (itemCode) =>
      `/api/verify/${encodeURIComponent(itemCode)}/qr?format=png`,
  },
};
