import axios from 'axios';
import { message } from 'antd';

export const TOKEN_KEY = 'cp.token';

export const http = axios.create({ baseURL: '/api', timeout: 20000 });

http.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

http.interceptors.response.use(
  (res) => res,
  (err) => {
    const status = err.response?.status;
    const msg = err.response?.data?.error?.message || err.message || 'Request failed';
    if (status === 401 && localStorage.getItem(TOKEN_KEY)) {
      localStorage.removeItem(TOKEN_KEY);
      if (!location.pathname.startsWith('/login')) location.href = '/login';
    }
    err.friendlyMessage = msg;
    return Promise.reject(err);
  }
);

/** Unwraps the API's { data, meta } envelope. */
export const unwrap = (res) => res.data?.data;
export const unwrapMeta = (res) => res.data?.meta;

export const get = (url, params) => http.get(url, { params }).then((r) => r.data);
export const post = (url, body) => http.post(url, body).then((r) => r.data);
export const patch = (url, body) => http.patch(url, body).then((r) => r.data);
export const del = (url) => http.delete(url).then((r) => r.data);

/** Fire a request, surface errors as a toast, and return null on failure. */
export async function attempt(fn, { success, silent } = {}) {
  try {
    const out = await fn();
    if (success) message.success(success);
    return out;
  } catch (err) {
    if (!silent) message.error(err.friendlyMessage || 'Something went wrong');
    return null;
  }
}

export const api = {
  // auth
  register: (body) => post('/auth/register', body),
  verify: (body) => post('/auth/verify', body),
  resendCode: (body) => post('/auth/resend-code', body),
  login: (body) => post('/auth/login', body),
  forgotPassword: (body) => post('/auth/forgot-password', body),
  resetPassword: (body) => post('/auth/reset-password', body),
  me: () => get('/auth/me'),

  // market
  pairs: (params) => get('/market/pairs', params),
  pair: (symbol) => get(`/market/pairs/${symbol}`),
  ticker: () => get('/market/ticker'),
  candles: (symbol, params) => get(`/market/candles/${symbol}`, params),
  depth: (symbol, params) => get(`/market/depth/${symbol}`, params),
  assets: () => get('/market/assets'),

  // trading
  createOrder: (body) => post('/trade/orders', body),
  cancelOrder: (id) => del(`/trade/orders/${id}`),
  orders: (params) => get('/trade/orders', params),
  openOrders: () => get('/trade/orders/open'),
  swapQuote: (params) => get('/trade/swap/quote', params),
  swap: (body) => post('/trade/swap', body),
  portfolio: () => get('/trade/portfolio'),
  watchlist: () => get('/trade/watchlist'),
  addWatch: (symbol) => post('/trade/watchlist', { symbol }),
  removeWatch: (symbol) => del(`/trade/watchlist/${symbol}`),

  // alerts
  alerts: (params) => get('/alerts', params),
  createAlert: (body) => post('/alerts', body),
  updateAlert: (id, body) => patch(`/alerts/${id}`, body),
  deleteAlert: (id) => del(`/alerts/${id}`),

  // wallet
  balances: () => get('/wallet/balances'),
  walletTx: (params) => get('/wallet/transactions', params),
  deposit: (body) => post('/wallet/deposit', body),
  withdraw: (body) => post('/wallet/withdraw', body),
  paymentMethods: () => get('/wallet/payment-methods'),
  addPaymentMethod: (body) => post('/wallet/payment-methods', body),
  setDefaultPaymentMethod: (id) => patch(`/wallet/payment-methods/${id}/default`),
  deletePaymentMethod: (id) => del(`/wallet/payment-methods/${id}`),
  paymentsConfig: () => get('/payments/config'),
  feeSchedule: () => get('/payments/fees'),
  networks: (asset) => get(`/payments/networks/${asset}`),

  // profile
  profile: () => get('/profile'),
  updateProfile: (body) => patch('/profile', body),
  changePassword: (body) => post('/profile/password', body),
  updateSecurity: (body) => patch('/profile/security', body),
  updatePreferences: (body) => patch('/profile/preferences', body),
  submitKyc: (body) => post('/profile/kyc', body),
  apiKeys: () => get('/profile/api-keys'),
  createApiKey: (body) => post('/profile/api-keys', body),
  revokeApiKey: (id) => del(`/profile/api-keys/${id}`),
  referral: () => get('/profile/referral'),

  // support + notifications + promos
  tickets: (params) => get('/support/tickets', params),
  ticket: (id) => get(`/support/tickets/${id}`),
  createTicket: (body) => post('/support/tickets', body),
  replyTicket: (id, body) => post(`/support/tickets/${id}/messages`, body),
  notifications: (params) => get('/notifications', params),
  readNotification: (id) => patch(`/notifications/${id}/read`),
  readAllNotifications: () => post('/notifications/read-all'),
  promotions: () => get('/promotions'),
  claimPromotion: (code) => post(`/promotions/${code}/claim`),

  // admin
  adminDashboard: () => get('/admin/dashboard'),
  adminUsers: (params) => get('/admin/users', params),
  adminUser: (id) => get(`/admin/users/${id}`),
  adminCreateUser: (body) => post('/admin/users', body),
  adminUpdateUser: (id, body) => patch(`/admin/users/${id}`, body),
  adminDeleteUser: (id) => del(`/admin/users/${id}`),
  adminAdjustBalance: (id, body) => post(`/admin/users/${id}/adjust-balance`, body),
  adminTransactions: (params) => get('/admin/transactions', params),
  adminReviewTx: (id, body) => patch(`/admin/transactions/${id}/review`, body),
  adminOrders: (params) => get('/admin/orders', params),
  adminAssets: () => get('/admin/assets'),
  adminCreateAsset: (body) => post('/admin/assets', body),
  adminUpdateAsset: (id, body) => patch(`/admin/assets/${id}`, body),
  adminDeleteAsset: (id) => del(`/admin/assets/${id}`),
  adminPairs: () => get('/admin/pairs'),
  adminCreatePair: (body) => post('/admin/pairs', body),
  adminUpdatePair: (id, body) => patch(`/admin/pairs/${id}`, body),
  adminDeletePair: (id) => del(`/admin/pairs/${id}`),
  adminReports: (params) => get('/admin/reports/overview', params),
  adminNotifications: (params) => get('/admin/notifications', params),
  adminSendNotification: (body) => post('/admin/notifications', body),
  adminDeleteNotification: (id) => del(`/admin/notifications/${id}`),
  adminTickets: (params) => get('/admin/tickets', params),
  adminUpdateTicket: (id, body) => patch(`/admin/tickets/${id}`, body),
  adminSecurity: () => get('/admin/security'),
  adminUpdateSecurity: (body) => patch('/admin/security', body),
  adminApiKeys: () => get('/admin/api-keys'),
  adminUpdateApiKey: (userId, keyId, body) => patch(`/admin/api-keys/${userId}/${keyId}`, body),
  adminFinance: (params) => get('/admin/finance', params),
  adminFees: () => get('/admin/fees'),
  adminCreateFee: (body) => post('/admin/fees', body),
  adminUpdateFee: (id, body) => patch(`/admin/fees/${id}`, body),
  adminDeleteFee: (id) => del(`/admin/fees/${id}`),
  adminPromotions: (params) => get('/admin/promotions', params),
  adminCreatePromotion: (body) => post('/admin/promotions', body),
  adminUpdatePromotion: (id, body) => patch(`/admin/promotions/${id}`, body),
  adminDeletePromotion: (id) => del(`/admin/promotions/${id}`),
  adminAudit: (params) => get('/admin/audit', params),
  exportUrl: (kind) => `/api/admin/reports/export?kind=${kind}`,
};
