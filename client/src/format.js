import dayjs from 'dayjs';

export const fmtNum = (n, dp = 2) =>
  n === null || n === undefined || Number.isNaN(Number(n))
    ? '—'
    : Number(n).toLocaleString(undefined, { minimumFractionDigits: dp, maximumFractionDigits: dp });

/** Prices need more precision the cheaper the asset is. */
export const fmtPrice = (n) => {
  const v = Number(n);
  if (!v && v !== 0) return '—';
  if (v >= 1000) return fmtNum(v, 2);
  if (v >= 1) return fmtNum(v, 4);
  return fmtNum(v, 6);
};

export const fmtUsd = (n) => `$${fmtNum(n, 2)}`;

export const fmtQty = (n) => {
  const v = Number(n);
  if (!v && v !== 0) return '—';
  return v >= 1000 ? fmtNum(v, 2) : v >= 1 ? fmtNum(v, 4) : fmtNum(v, 6);
};

export const fmtPct = (n) => `${Number(n) > 0 ? '+' : ''}${fmtNum(n, 2)}%`;

export const fmtDate = (d) => (d ? dayjs(d).format('DD MMM YYYY, HH:mm') : '—');
export const fmtDay = (d) => (d ? dayjs(d).format('DD MMM YYYY') : '—');
export const fmtTime = (d) => (d ? dayjs(d).format('HH:mm:ss') : '—');

export const compact = (n) => {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (Math.abs(v) >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (Math.abs(v) >= 1e3) return `${(v / 1e3).toFixed(2)}K`;
  return fmtNum(v, 2);
};

export const statusColor = (status) =>
  ({
    filled: 'success', completed: 'success', active: 'success', approved: 'success', resolved: 'success', trading: 'success', listed: 'success',
    open: 'processing', pending: 'warning', review: 'warning', in_progress: 'processing', partially_filled: 'processing',
    cancelled: 'default', closed: 'default', disabled: 'default', revoked: 'default', draft: 'default', ended: 'default', delisted: 'default',
    rejected: 'error', failed: 'error', suspended: 'error', halted: 'error', triggered: 'warning', unverified: 'default',
  }[status] || 'default');

export const label = (s) => String(s || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export const assetName = (symbol) =>
  ({
    BTC: 'Bitcoin', ETH: 'Ethereum', SOL: 'Solana', BNB: 'BNB', XRP: 'XRP',
    ADA: 'Cardano', DOGE: 'Dogecoin', MATIC: 'Polygon', LINK: 'Chainlink', USDT: 'TetherUS',
  }[symbol] || symbol);

/** Deterministic accent per asset, so coin chips stay recognisable. */
export const assetColor = (symbol) => {
  const map = {
    BTC: '#F7931A', ETH: '#627EEA', SOL: '#14F195', BNB: '#F0B90B', XRP: '#23292F',
    ADA: '#0033AD', DOGE: '#C2A633', MATIC: '#8247E5', LINK: '#2A5ADA', USDT: '#26A17B',
  };
  if (map[symbol]) return map[symbol];
  let hash = 0;
  for (const ch of String(symbol)) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${hash} 70% 52%)`;
};
