import { useEffect, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Avatar, Badge, Button, Drawer, Dropdown, Grid, Layout, Menu, Result, Spin, Switch, Tag, Tooltip, Typography, message,
} from 'antd';
import {
  AreaChartOutlined, BellOutlined, BulbOutlined, CreditCardOutlined, CustomerServiceOutlined, DashboardOutlined,
  DollarOutlined, GiftOutlined, KeyOutlined, LineChartOutlined, LogoutOutlined, MenuOutlined, NotificationOutlined,
  PieChartOutlined, SafetyCertificateOutlined, SettingOutlined, StarOutlined, SwapOutlined, TeamOutlined,
  ThunderboltOutlined, UserOutlined, WalletOutlined, HistoryOutlined, TagsOutlined, AppstoreOutlined, MoonOutlined,
} from '@ant-design/icons';
import { api, attempt } from '../api';
import { useAuth, useThemeMode, useTicker } from '../store';
import { fmtDate, fmtPrice } from '../format';
import { DataList, Delta } from './common';

const { Header, Sider, Content, Footer } = Layout;
const { Text } = Typography;
const { useBreakpoint } = Grid;

/* ------------------------------------------------------------- guards */
export function RequireAuth({ children, roles }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <FullPageSpin />;
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  if (roles && !roles.includes(user.role)) {
    return (
      <Result
        status="403"
        title="Not available for your role"
        subTitle={`This page requires ${roles.join(' or ')}. You are signed in as ${user.role}.`}
        extra={<Link to="/"><Button type="primary">Back to market</Button></Link>}
      />
    );
  }
  return children ?? <Outlet />;
}

export const FullPageSpin = () => (
  <div className="flex h-screen w-full items-center justify-center">
    <Spin size="large" />
  </div>
);

/* --------------------------------------------------------- ticker strip */
function TickerStrip() {
  const { list, connected } = useTicker();
  const top = list.filter((t) => t.quote === 'USDT').slice(0, 8);
  if (!top.length) return null;
  return (
    <div className="hidden items-center gap-5 overflow-x-auto border-b border-neutral-200 px-4 py-1.5 dark:border-neutral-800 lg:flex">
      <Badge status={connected ? 'success' : 'default'} text={<span className="caption">{connected ? 'Live' : 'Reconnecting'}</span>} />
      {top.map((t) => (
        <div key={t.symbol} className="flex shrink-0 items-center gap-2 caption">
          <span className="font-semibold">{t.base}</span>
          <span className="num">{fmtPrice(t.price)}</span>
          <Delta value={t.change24h} showIcon={false} />
        </div>
      ))}
    </div>
  );
}

/* -------------------------------------------------------- notifications */
function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const { user } = useAuth();
  const { onAlert } = useTicker();

  const load = async () => {
    const res = await attempt(() => api.notifications({ limit: 20 }), { silent: true });
    if (res) {
      setItems(res.data);
      setUnread(res.meta?.unread || 0);
    }
  };

  useEffect(() => {
    if (!user) return undefined;
    load();
    const id = setInterval(load, 30000);
    onAlert?.((data) => {
      if (String(data.user) === String(user._id)) {
        message.warning(`${data.pair} crossed ${data.target} — now ${fmtPrice(data.price)}`);
        load();
      }
    });
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?._id]);

  if (!user) return null;

  return (
    <>
      <Badge count={unread} size="small">
        <Button type="text" icon={<BellOutlined />} onClick={() => setOpen(true)} />
      </Badge>
      <Drawer
        title="Notifications"
        open={open}
        onClose={() => setOpen(false)}
        size={380}
        extra={
          <Button
            size="small"
            onClick={async () => {
              await attempt(() => api.readAllNotifications(), { success: 'All marked as read' });
              load();
            }}
          >
            Mark all read
          </Button>
        }
      >
        <DataList
          dataSource={items}
          empty="No notifications"
          renderItem={(n) => (
            <div
              className={`flex gap-3 py-3 ${n.readAt ? 'opacity-60' : 'cursor-pointer'}`}
              onClick={async () => {
                if (!n.readAt) {
                  await attempt(() => api.readNotification(n._id), { silent: true });
                  load();
                }
              }}
            >
              <Avatar
                size="small"
                style={{ background: n.level === 'success' ? '#10B981' : n.level === 'warning' ? '#F59E0B' : '#0083F8' }}
              >
                {n.level === 'success' ? '\u2713' : n.level === 'warning' ? '!' : 'i'}
              </Avatar>
              <div className="min-w-0">
                <div className="heading-06">{n.title}</div>
                <div className="paragraph-03">{n.body}</div>
                <Text type="secondary" className="caption">
                  {fmtDate(n.createdAt)}
                </Text>
              </div>
            </div>
          )}
        />
      </Drawer>
    </>
  );
}

/* --------------------------------------------------------------- brand */
const Brand = ({ collapsed }) => (
  <Link to="/" className="flex items-center gap-2 px-2 py-3 no-underline">
    <div className="grid h-8 w-8 place-items-center rounded-lg bg-primary-600 text-white shadow-primary-sm">
      <ThunderboltOutlined />
    </div>
    {!collapsed && <span className="heading-05 whitespace-nowrap">Crypto Planet</span>}
  </Link>
);

function UserMenu() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  if (!user) {
    return (
      <div className="flex items-center gap-2">
        <Link to="/login"><Button type="text">Log in</Button></Link>
        <Link to="/register"><Button type="primary">Sign up</Button></Link>
      </div>
    );
  }
  return (
    <Dropdown
      menu={{
        items: [
          { key: 'role', label: <Tag color={user.role === 'admin' ? 'gold' : user.role === 'trader' ? 'blue' : 'default'}>{user.role}</Tag>, disabled: true },
          { type: 'divider' },
          { key: 'profile', icon: <UserOutlined />, label: 'Account' },
          ...(user.role === 'admin' ? [{ key: 'admin', icon: <DashboardOutlined />, label: 'Admin console' }] : []),
          { type: 'divider' },
          { key: 'logout', icon: <LogoutOutlined />, label: 'Log out', danger: true },
        ],
        onClick: ({ key }) => {
          if (key === 'logout') {
            logout();
            navigate('/login');
          }
          if (key === 'profile') navigate('/profile');
          if (key === 'admin') navigate('/admin');
        },
      }}
    >
      <div className="flex cursor-pointer items-center gap-2">
        <Avatar size="small" style={{ background: '#0083F8' }}>
          {user.name?.[0]?.toUpperCase()}
        </Avatar>
        <span className="hidden paragraph-03 sm:inline">{user.name}</span>
      </div>
    </Dropdown>
  );
}

function ThemeToggle() {
  const { mode, toggle } = useThemeMode();
  return (
    <Tooltip title={mode === 'dark' ? 'Switch to light' : 'Switch to dark'}>
      <Switch
        checked={mode === 'dark'}
        onChange={toggle}
        checkedChildren={<MoonOutlined />}
        unCheckedChildren={<BulbOutlined />}
      />
    </Tooltip>
  );
}

/* ---------------------------------------------------------- app layout */
const traderNav = [
  { key: '/market', icon: <LineChartOutlined />, label: 'Market' },
  { key: '/trade', icon: <SwapOutlined />, label: 'Trade' },
  { key: '/watchlist', icon: <StarOutlined />, label: 'Watchlist' },
  { key: '/portfolio', icon: <PieChartOutlined />, label: 'Portfolio' },
  { key: '/wallet', icon: <WalletOutlined />, label: 'Wallet' },
  { key: '/history', icon: <HistoryOutlined />, label: 'History' },
  { key: '/alerts', icon: <NotificationOutlined />, label: 'Price alerts' },
  { key: '/chart', icon: <AreaChartOutlined />, label: 'Chart analysis' },
  { key: '/promotions', icon: <GiftOutlined />, label: 'Promotions' },
  { key: '/support', icon: <CustomerServiceOutlined />, label: 'Support' },
  { key: '/profile', icon: <UserOutlined />, label: 'Account' },
];

export function AppShell() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const screens = useBreakpoint();
  const isMobile = !screens.lg;
  const { user } = useAuth();

  const items = traderNav.filter((i) => (user ? true : ['/market', '/chart'].includes(i.key)));
  const selected = items.find((i) => location.pathname.startsWith(i.key))?.key || '/market';

  const nav = (
    <Menu
      mode="inline"
      selectedKeys={[selected]}
      items={items}
      onClick={({ key }) => {
        navigate(key);
        setMobileOpen(false);
      }}
      style={{ borderInlineEnd: 'none', background: 'transparent' }}
    />
  );

  return (
    <Layout className="min-h-screen">
      {!isMobile && (
        <Sider
          collapsible
          collapsed={collapsed}
          onCollapse={setCollapsed}
          width={224}
          className="border-r border-neutral-200 dark:border-neutral-800"
        >
          <Brand collapsed={collapsed} />
          {nav}
        </Sider>
      )}
      <Layout>
        <Header className="flex h-14 items-center justify-between gap-3 border-b border-neutral-200 px-3 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            {isMobile && <Button type="text" icon={<MenuOutlined />} onClick={() => setMobileOpen(true)} />}
            {isMobile && <Brand />}
          </div>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <NotificationBell />
            <UserMenu />
          </div>
        </Header>
        <TickerStrip />
        <Content className="p-3 md:p-5">
          <Outlet />
        </Content>
        <Footer className="footer-text text-center opacity-70">
          Crypto Planet — Module 4 project build · Trading involves risk
        </Footer>
      </Layout>
      <Drawer open={mobileOpen} onClose={() => setMobileOpen(false)} placement="left" size={240} title={<Brand />}>
        {nav}
      </Drawer>
    </Layout>
  );
}

/* -------------------------------------------------------- admin layout */
const adminNav = [
  { key: '/admin', icon: <DashboardOutlined />, label: 'Dashboard' },
  { key: '/admin/users', icon: <TeamOutlined />, label: 'Users' },
  { key: '/admin/transactions', icon: <SwapOutlined />, label: 'Transactions' },
  { key: '/admin/assets', icon: <AppstoreOutlined />, label: 'Assets' },
  { key: '/admin/pairs', icon: <LineChartOutlined />, label: 'Trading pairs' },
  { key: '/admin/reports', icon: <AreaChartOutlined />, label: 'Reports' },
  { key: '/admin/notifications', icon: <NotificationOutlined />, label: 'Notifications' },
  { key: '/admin/support', icon: <CustomerServiceOutlined />, label: 'Support' },
  { key: '/admin/security', icon: <SafetyCertificateOutlined />, label: 'Security' },
  { key: '/admin/api-keys', icon: <KeyOutlined />, label: 'API management' },
  { key: '/admin/finance', icon: <DollarOutlined />, label: 'Finance' },
  { key: '/admin/fees', icon: <CreditCardOutlined />, label: 'Trading fees' },
  { key: '/admin/promotions', icon: <TagsOutlined />, label: 'Promotions' },
];

export function AdminShell() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const screens = useBreakpoint();
  const isMobile = !screens.lg;

  const selected =
    [...adminNav].sort((a, b) => b.key.length - a.key.length).find((i) => location.pathname.startsWith(i.key))?.key || '/admin';

  const nav = (
    <Menu
      mode="inline"
      selectedKeys={[selected]}
      items={adminNav}
      onClick={({ key }) => {
        navigate(key);
        setMobileOpen(false);
      }}
      style={{ borderInlineEnd: 'none', background: 'transparent' }}
    />
  );

  return (
    <Layout className="min-h-screen">
      {!isMobile && (
        <Sider collapsible collapsed={collapsed} onCollapse={setCollapsed} width={232} className="border-r border-neutral-200 dark:border-neutral-800">
          <div className="flex items-center gap-2 px-3 py-3">
            <div className="grid h-8 w-8 place-items-center rounded-lg bg-neutral-800 text-white">
              <SettingOutlined />
            </div>
            {!collapsed && <span className="heading-06">Admin console</span>}
          </div>
          {nav}
        </Sider>
      )}
      <Layout>
        <Header className="flex h-14 items-center justify-between border-b border-neutral-200 px-3 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            {isMobile && <Button type="text" icon={<MenuOutlined />} onClick={() => setMobileOpen(true)} />}
            <Tag color="gold">Admin</Tag>
            <Link to="/market" className="paragraph-03">
              Open exchange →
            </Link>
          </div>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <NotificationBell />
            <UserMenu />
          </div>
        </Header>
        <Content className="p-3 md:p-5">
          <Outlet />
        </Content>
      </Layout>
      <Drawer open={mobileOpen} onClose={() => setMobileOpen(false)} placement="left" size={240} title="Admin console">
        {nav}
      </Drawer>
    </Layout>
  );
}
