import { Navigate, Route, Routes } from 'react-router-dom';
import { App as AntApp, ConfigProvider } from 'antd';
import { buildTheme } from './theme';
import { AppShell, AdminShell, RequireAuth } from './components/Shell';
import { useThemeMode } from './store';

import Home, { Market, ChartAnalysis } from './pages/public/Market';
import { Login, Register, ForgotPassword } from './pages/public/Auth';

import Trade from './pages/trader/Trade';
import Portfolio, { Watchlist } from './pages/trader/Portfolio';
import Wallet from './pages/trader/Wallet';
import History, { Alerts } from './pages/trader/History';
import Support, { Promotions } from './pages/trader/Engage';
import Profile from './pages/trader/Profile';

import AdminDashboard, { AdminReports, AdminFinance } from './pages/admin/Overview';
import AdminUsers, { AdminTransactions } from './pages/admin/Users';
import AdminAssets, { AdminPairs, AdminFees } from './pages/admin/Catalog';
import AdminNotifications, { AdminSupport, AdminSecurity, AdminApiKeys, AdminPromotions } from './pages/admin/Ops';

export default function App() {
  const { mode } = useThemeMode();

  return (
    <ConfigProvider theme={buildTheme(mode)}>
      <AntApp>
        <Routes>
          {/* auth screens render full-bleed, outside the app shell */}
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />

          {/* exchange */}
          <Route element={<AppShell />}>
            <Route index element={<Home />} />
            <Route path="/market" element={<Market />} />
            <Route path="/chart" element={<ChartAnalysis />} />

            <Route
              path="/trade"
              element={
                <RequireAuth>
                  <Trade />
                </RequireAuth>
              }
            />
            <Route
              path="/watchlist"
              element={
                <RequireAuth>
                  <Watchlist />
                </RequireAuth>
              }
            />
            <Route
              path="/portfolio"
              element={
                <RequireAuth>
                  <Portfolio />
                </RequireAuth>
              }
            />
            <Route
              path="/wallet"
              element={
                <RequireAuth roles={['trader', 'admin']}>
                  <Wallet />
                </RequireAuth>
              }
            />
            <Route
              path="/history"
              element={
                <RequireAuth>
                  <History />
                </RequireAuth>
              }
            />
            <Route
              path="/alerts"
              element={
                <RequireAuth>
                  <Alerts />
                </RequireAuth>
              }
            />
            <Route
              path="/promotions"
              element={
                <RequireAuth>
                  <Promotions />
                </RequireAuth>
              }
            />
            <Route
              path="/support"
              element={
                <RequireAuth>
                  <Support />
                </RequireAuth>
              }
            />
            <Route
              path="/profile"
              element={
                <RequireAuth>
                  <Profile />
                </RequireAuth>
              }
            />
          </Route>

          {/* admin console */}
          <Route
            element={
              <RequireAuth roles={['admin']}>
                <AdminShell />
              </RequireAuth>
            }
          >
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="/admin/users" element={<AdminUsers />} />
            <Route path="/admin/transactions" element={<AdminTransactions />} />
            <Route path="/admin/assets" element={<AdminAssets />} />
            <Route path="/admin/pairs" element={<AdminPairs />} />
            <Route path="/admin/reports" element={<AdminReports />} />
            <Route path="/admin/notifications" element={<AdminNotifications />} />
            <Route path="/admin/support" element={<AdminSupport />} />
            <Route path="/admin/security" element={<AdminSecurity />} />
            <Route path="/admin/api-keys" element={<AdminApiKeys />} />
            <Route path="/admin/finance" element={<AdminFinance />} />
            <Route path="/admin/fees" element={<AdminFees />} />
            <Route path="/admin/promotions" element={<AdminPromotions />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AntApp>
    </ConfigProvider>
  );
}
