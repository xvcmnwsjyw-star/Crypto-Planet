import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Card, Col, Row, Space, Statistic, Table, Tag, Typography } from 'antd';
import { ArrowRightOutlined, LockOutlined, ThunderboltOutlined, WalletOutlined } from '@ant-design/icons';
import { api, attempt } from '../../api';
import { useAuth, useTicker } from '../../store';
import { CoinAvatar, Delta, PageHeader } from '../../components/common';
import PriceChart from '../../components/PriceChart';
import { compact, fmtPrice, fmtUsd } from '../../format';

const { Title, Paragraph, Text } = Typography;

/** 01_Home — landing page for signed-out visitors and signed-in users alike. */
export default function Home() {
  const { list } = useTicker();
  const { user, canTrade } = useAuth();
  const navigate = useNavigate();
  const [featured, setFeatured] = useState([]);
  const [candles, setCandles] = useState([]);

  useEffect(() => {
    (async () => {
      const res = await attempt(() => api.pairs({ featured: true, limit: 8 }), { silent: true });
      if (res) setFeatured(res.data);
      const c = await attempt(() => api.candles('BTCUSDT', { interval: '15m', limit: 240 }), { silent: true });
      if (c) setCandles(c.data);
    })();
  }, []);

  const live = featured.map((p) => ({ ...p, ...(list.find((t) => t.symbol === p.symbol) || {}) }));
  const totalVolume = list.reduce((s, t) => s + (t.volume24h || 0), 0);
  const gainers = [...list].filter((t) => t.quote === 'USDT').sort((a, b) => b.change24h - a.change24h).slice(0, 5);
  const losers = [...list].filter((t) => t.quote === 'USDT').sort((a, b) => a.change24h - b.change24h).slice(0, 5);

  const miniColumns = [
    {
      title: 'Pair',
      dataIndex: 'symbol',
      render: (s, r) => (
        <Space>
          <CoinAvatar symbol={r.base} size={22} />
          <span className="heading-06">{r.base}</span>
        </Space>
      ),
    },
    { title: 'Price', dataIndex: 'price', align: 'right', render: (v) => <span className="num">{fmtPrice(v)}</span> },
    { title: '24h', dataIndex: 'change24h', align: 'right', render: (v) => <Delta value={v} showIcon={false} /> },
  ];

  return (
    <div className="space-y-5">
      <Card className="hero-grid border-none shadow-md" styles={{ body: { padding: 28 } }}>
        <Row gutter={[24, 24]} align="middle">
          <Col xs={24} md={13}>
            <Tag color="blue" className="mb-3">
              Spot · Instant buy · Swap
            </Tag>
            <Title level={1} className="display-02" style={{ marginTop: 0, marginBottom: 12 }}>
              Trade crypto on a planet-scale exchange
            </Title>
            <Paragraph type="secondary" className="paragraph-01">
              Live order books, portfolio tracking, price alerts and card deposits. Built on the Crypto Planet design system.
            </Paragraph>
            <Space wrap>
              {user ? (
                <Button type="primary" size="large" icon={<ThunderboltOutlined />} onClick={() => navigate(canTrade ? '/trade' : '/market')}>
                  {canTrade ? 'Start trading' : 'Explore the market'}
                </Button>
              ) : (
                <>
                  <Button type="primary" size="large" onClick={() => navigate('/register')}>
                    Create an account
                  </Button>
                  <Button size="large" onClick={() => navigate('/market')}>
                    View market <ArrowRightOutlined />
                  </Button>
                </>
              )}
            </Space>
            <Row gutter={16} className="mt-6">
              <Col span={8}>
                <Statistic title="Pairs listed" value={list.length} />
              </Col>
              <Col span={8}>
                <Statistic title="24h volume" value={compact(totalVolume)} prefix="$" />
              </Col>
              <Col span={8}>
                <Statistic title="Assets" value={new Set(list.map((t) => t.base)).size} />
              </Col>
            </Row>
          </Col>
          <Col xs={24} md={11}>
            <Card size="small" title="BTC / USDT" extra={<Delta value={list.find((t) => t.symbol === 'BTCUSDT')?.change24h || 0} />}>
              <PriceChart candles={candles} type="line" height={220} showVolume={false} />
            </Card>
          </Col>
        </Row>
      </Card>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <Card title="Featured markets" extra={<Link to="/market">All markets</Link>}>
            <Table
              rowKey="symbol"
              size="small"
              pagination={false}
              dataSource={live}
              onRow={(r) => ({ onClick: () => navigate(`/chart?symbol=${r.symbol}`), style: { cursor: 'pointer' } })}
              columns={[
                ...miniColumns,
                { title: '24h volume', dataIndex: 'volume24h', align: 'right', responsive: ['md'], render: (v) => <span className="num">{compact(v)}</span> },
              ]}
            />
          </Card>
        </Col>
        <Col xs={24} lg={6}>
          <Card title="Top gainers">
            <Table rowKey="symbol" size="small" pagination={false} dataSource={gainers} columns={miniColumns} />
          </Card>
        </Col>
        <Col xs={24} lg={6}>
          <Card title="Top losers">
            <Table rowKey="symbol" size="small" pagination={false} dataSource={losers} columns={miniColumns} />
          </Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]}>
        {[
          { icon: <ThunderboltOutlined />, title: 'Spot and instant orders', body: 'Market and limit orders with live fee preview, plus one-tap instant buy and sell.' },
          { icon: <WalletOutlined />, title: 'Card and bank funding', body: 'Deposit by card through Stripe Checkout, or settle with bank transfer and UPI.' },
          { icon: <LockOutlined />, title: 'Security you control', body: 'Two-factor, anti-phishing codes, API keys with scoped permissions and KYC tiers.' },
        ].map((f) => (
          <Col xs={24} md={8} key={f.title}>
            <Card className="h-full shadow-xs">
              <div className="mb-2 grid h-9 w-9 place-items-center rounded-lg bg-primary-600/10 text-primary-600">{f.icon}</div>
              <div className="heading-05 mb-1">{f.title}</div>
              <Text type="secondary" className="paragraph-03">
                {f.body}
              </Text>
            </Card>
          </Col>
        ))}
      </Row>
    </div>
  );
}

/** 02/03/04_Market — market info page (VWR-VEW01). */
export function Market() {
  const { list } = useTicker();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [pairs, setPairs] = useState([]);
  const [quote, setQuote] = useState('ALL');
  const [query, setQuery] = useState('');
  const [watch, setWatch] = useState([]);

  const load = async () => {
    const res = await attempt(() => api.pairs({ limit: 100 }), { silent: true });
    if (res) setPairs(res.data);
    if (user) {
      const w = await attempt(() => api.watchlist(), { silent: true });
      if (w) setWatch(w.data.map((p) => p.symbol));
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?._id]);

  const rows = pairs
    .map((p) => ({ ...p, ...(list.find((t) => t.symbol === p.symbol) || {}) }))
    .filter((p) => (quote === 'ALL' ? true : p.quote === quote))
    .filter((p) => (query ? p.symbol.includes(query.toUpperCase()) : true));

  const quotes = ['ALL', ...new Set(pairs.map((p) => p.quote))];

  const toggleWatch = async (symbol) => {
    const isWatched = watch.includes(symbol);
    await attempt(() => (isWatched ? api.removeWatch(symbol) : api.addWatch(symbol)), {
      success: isWatched ? 'Removed from watchlist' : 'Added to watchlist',
    });
    load();
  };

  return (
    <div>
      <PageHeader
        title="Market"
        subtitle="Live prices and 24-hour movement across every listed pair"
        extra={
          <Space wrap>
            <input
              className="h-8 w-40 rounded-lg border border-neutral-300 bg-transparent px-3 paragraph-03 outline-none focus:border-primary-600 dark:border-neutral-700"
              placeholder="Search pair"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {quotes.map((q) => (
              <Button key={q} size="small" type={quote === q ? 'primary' : 'default'} onClick={() => setQuote(q)}>
                {q}
              </Button>
            ))}
          </Space>
        }
      />
      <Card>
        <Table
          rowKey="symbol"
          dataSource={rows}
          pagination={{ pageSize: 20, showSizeChanger: false }}
          onRow={(r) => ({ onClick: () => navigate(`/chart?symbol=${r.symbol}`), style: { cursor: 'pointer' } })}
          columns={[
            {
              title: 'Pair',
              dataIndex: 'symbol',
              render: (s, r) => (
                <Space>
                  <CoinAvatar symbol={r.base} />
                  <div>
                    <div className="heading-06">
                      {r.base}/{r.quote}
                    </div>
                    <Text type="secondary" className="caption">
                      {r.status === 'trading' ? 'Trading' : 'Halted'}
                    </Text>
                  </div>
                </Space>
              ),
            },
            { title: 'Last price', dataIndex: 'price', align: 'right', sorter: (a, b) => a.price - b.price, render: (v) => <span className="num heading-06">{fmtPrice(v)}</span> },
            { title: '24h change', dataIndex: 'change24h', align: 'right', sorter: (a, b) => a.change24h - b.change24h, render: (v) => <Delta value={v} /> },
            { title: '24h high', dataIndex: 'high24h', align: 'right', responsive: ['lg'], render: (v) => <span className="num">{fmtPrice(v)}</span> },
            { title: '24h low', dataIndex: 'low24h', align: 'right', responsive: ['lg'], render: (v) => <span className="num">{fmtPrice(v)}</span> },
            { title: '24h volume', dataIndex: 'volume24h', align: 'right', responsive: ['md'], sorter: (a, b) => a.volume24h - b.volume24h, render: (v) => <span className="num">{compact(v)}</span> },
            {
              title: '',
              key: 'actions',
              align: 'right',
              render: (_, r) => (
                <Space onClick={(e) => e.stopPropagation()}>
                  {user && (
                    <Button size="small" type={watch.includes(r.symbol) ? 'primary' : 'text'} onClick={() => toggleWatch(r.symbol)}>
                      ★
                    </Button>
                  )}
                  <Button size="small" onClick={() => navigate(`/trade?symbol=${r.symbol}`)}>
                    Trade
                  </Button>
                </Space>
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
}

/** 0X_Chart Analysis — TRD-CHRT01 / VWR-CHRT01. */
export function ChartAnalysis() {
  const { list } = useTicker();
  const [symbol, setSymbol] = useState(new URLSearchParams(location.search).get('symbol') || 'BTCUSDT');
  const [interval, setIntervalValue] = useState('15m');
  const [candles, setCandles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pairs, setPairs] = useState([]);

  useEffect(() => {
    attempt(() => api.pairs({ limit: 100 }), { silent: true }).then((r) => r && setPairs(r.data));
  }, []);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const res = await attempt(() => api.candles(symbol, { interval, limit: 480 }), { silent: true });
      if (alive && res) setCandles(res.data);
      setLoading(false);
    };
    load();
    const id = setInterval(load, 15000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [symbol, interval]);

  const t = list.find((x) => x.symbol === symbol);

  return (
    <div>
      <PageHeader
        title="Chart analysis"
        subtitle="Candlesticks with volume, aggregated on the fly from 1-minute data"
        extra={
          <Space wrap>
            <select
              className="h-8 rounded-lg border border-neutral-300 bg-transparent px-2 paragraph-03 dark:border-neutral-700"
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
            >
              {pairs.map((p) => (
                <option key={p.symbol} value={p.symbol}>
                  {p.base}/{p.quote}
                </option>
              ))}
            </select>
            {['1m', '5m', '15m', '1h', '4h', '1d'].map((i) => (
              <Button key={i} size="small" type={interval === i ? 'primary' : 'default'} onClick={() => setIntervalValue(i)}>
                {i}
              </Button>
            ))}
          </Space>
        }
      />
      <Row gutter={[16, 16]}>
        <Col xs={24} md={6}>
          <Card size="small">
            <Statistic title={symbol} value={fmtPrice(t?.price)} />
            <div className="mt-2">
              <Delta value={t?.change24h || 0} />
            </div>
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic title="24h high" value={fmtPrice(t?.high24h)} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic title="24h low" value={fmtPrice(t?.low24h)} />
          </Card>
        </Col>
        <Col xs={24} md={6}>
          <Card size="small">
            <Statistic title="24h volume" value={compact(t?.volume24h)} />
          </Card>
        </Col>
      </Row>
      <Card className="mt-4" loading={loading}>
        <PriceChart candles={candles} height={460} />
      </Card>
    </div>
  );
}
