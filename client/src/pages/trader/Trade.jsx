import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert, Button, Card, Col, Form, Input, InputNumber, Radio, Row, Segmented, Select, Slider, Space, Statistic, Table, Tabs, Tag, Typography, message,
} from 'antd';
import { api, attempt } from '../../api';
import { useAuth, useTicker } from '../../store';
import { CoinAvatar, Delta, PageHeader, SideTag, StatusTag } from '../../components/common';
import PriceChart from '../../components/PriceChart';
import { fmtNum, fmtPrice, fmtQty, fmtUsd } from '../../format';

const { Text } = Typography;

/** 05_Trade — TRD-TRD01 buy, TRD-TRD02 sell, TRD-TRD03 swap, TRD-TRD04 cancel. */
export default function Trade() {
  const [params, setParams] = useSearchParams();
  const symbol = params.get('symbol') || 'BTCUSDT';
  const { list, priceOf } = useTicker();
  const { canTrade } = useAuth();

  const [pairs, setPairs] = useState([]);
  const [pair, setPair] = useState(null);
  const [candles, setCandles] = useState([]);
  const [depth, setDepth] = useState({ asks: [], bids: [] });
  const [balances, setBalances] = useState([]);
  const [openOrders, setOpenOrders] = useState([]);
  const [interval, setIntervalValue] = useState('5m');
  const [busy, setBusy] = useState(false);

  const price = priceOf(symbol) || pair?.price || 0;

  const loadStatic = async () => {
    const [p, list_] = await Promise.all([
      attempt(() => api.pair(symbol), { silent: true }),
      attempt(() => api.pairs({ limit: 100 }), { silent: true }),
    ]);
    if (p) setPair(p.data.pair);
    if (list_) setPairs(list_.data);
  };

  const loadAccount = async () => {
    const [b, o] = await Promise.all([
      attempt(() => api.balances(), { silent: true }),
      attempt(() => api.openOrders(), { silent: true }),
    ]);
    if (b) setBalances(b.data.assets);
    if (o) setOpenOrders(o.data);
  };

  const loadMarket = async () => {
    const [c, d] = await Promise.all([
      attempt(() => api.candles(symbol, { interval, limit: 400 }), { silent: true }),
      attempt(() => api.depth(symbol, { levels: 12 }), { silent: true }),
    ]);
    if (c) setCandles(c.data);
    if (d) setDepth(d.data);
  };

  useEffect(() => {
    loadStatic();
    loadAccount();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol]);

  useEffect(() => {
    loadMarket();
    const id = setInterval(loadMarket, 10000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol, interval]);

  const balanceOf = (asset) => balances.find((b) => b.asset === asset)?.available || 0;
  const ticker = list.find((t) => t.symbol === symbol);

  const submitOrder = async (side, values) => {
    setBusy(true);
    const res = await attempt(
      () =>
        api.createOrder({
          pair: symbol,
          side,
          type: values.type,
          quantity: Number(values.quantity),
          price: values.type === 'limit' ? Number(values.price) : undefined,
        }),
      { success: `${side === 'buy' ? 'Buy' : 'Sell'} order placed` }
    );
    setBusy(false);
    if (res) {
      loadAccount();
    }
    return res;
  };

  const cancel = async (id) => {
    await attempt(() => api.cancelOrder(id), { success: 'Order cancelled' });
    loadAccount();
  };

  const depthRow = (rows, side) => (
    <div className="space-y-0.5">
      {rows.map((r, i) => (
        <div key={i} className="relative flex justify-between px-2 py-0.5 caption num">
          <div
            className="absolute inset-y-0 right-0"
            style={{
              width: `${Math.min(100, (r.amount / Math.max(...rows.map((x) => x.amount))) * 100)}%`,
              background: side === 'ask' ? 'rgba(239,68,68,0.10)' : 'rgba(16,185,129,0.10)',
            }}
          />
          <span className={`relative ${side === 'ask' ? 'down' : 'up'}`}>{fmtPrice(r.price)}</span>
          <span className="relative opacity-80">{fmtQty(r.amount)}</span>
        </div>
      ))}
    </div>
  );

  return (
    <div>
      <PageHeader
        title="Trade"
        subtitle={pair ? `${pair.base}/${pair.quote} · min order ${pair.minNotional} ${pair.quote}` : 'Loading market'}
        extra={
          <Space wrap>
            <Select
              value={symbol}
              style={{ width: 160 }}
              onChange={(v) => setParams({ symbol: v })}
              options={pairs.map((p) => ({ value: p.symbol, label: `${p.base}/${p.quote}` }))}
              showSearch
            />
            <Segmented value={interval} onChange={setIntervalValue} options={['1m', '5m', '15m', '1h', '4h']} />
          </Space>
        }
      />

      {!canTrade && (
        <Alert
          className="mb-4"
          type="warning"
          showIcon
          title="Viewer accounts cannot place orders"
          description="You can follow the market, set price alerts and build a watchlist. Ask an admin to upgrade you to a trader account."
        />
      )}

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={17}>
          <Card
            styles={{ body: { padding: 12 } }}
            title={
              <Space size="large" wrap>
                <Space>
                  <CoinAvatar symbol={pair?.base} />
                  <span className="heading-05">{symbol}</span>
                </Space>
                <span className="num heading-04">{fmtPrice(price)}</span>
                <Delta value={ticker?.change24h || 0} />
                <Text type="secondary" className="caption">
                  24h high {fmtPrice(ticker?.high24h)} · low {fmtPrice(ticker?.low24h)}
                </Text>
              </Space>
            }
          >
            <PriceChart candles={candles} height={360} />
          </Card>

          <Card className="mt-4" title="Open orders" size="small">
            <Table
              rowKey="_id"
              size="small"
              dataSource={openOrders}
              pagination={false}
              locale={{ emptyText: 'No open orders' }}
              columns={[
                { title: 'Pair', dataIndex: 'pair' },
                { title: 'Side', dataIndex: 'side', render: (s) => <SideTag side={s} /> },
                { title: 'Type', dataIndex: 'type' },
                { title: 'Price', dataIndex: 'price', align: 'right', render: (v) => <span className="num">{fmtPrice(v)}</span> },
                { title: 'Quantity', dataIndex: 'quantity', align: 'right', render: (v) => <span className="num">{fmtQty(v)}</span> },
                { title: 'Status', dataIndex: 'status', render: (s) => <StatusTag status={s} /> },
                {
                  title: '',
                  key: 'x',
                  align: 'right',
                  render: (_, r) => (
                    <Button size="small" danger onClick={() => cancel(r._id)}>
                      Cancel
                    </Button>
                  ),
                },
              ]}
            />
          </Card>
        </Col>

        <Col xs={24} xl={7}>
          <Card size="small" title="Order book" styles={{ body: { padding: 6 } }}>
            {depthRow([...depth.asks].reverse(), 'ask')}
            <div className="my-1 border-y border-neutral-200 px-2 py-1 heading-06 num dark:border-neutral-800">{fmtPrice(price)}</div>
            {depthRow(depth.bids, 'bid')}
          </Card>

          <Card className="mt-4" styles={{ body: { paddingTop: 8 } }}>
            <Tabs
              items={[
                {
                  key: 'spot',
                  label: 'Spot',
                  children: (
                    <OrderTicket
                      pair={pair}
                      price={price}
                      busy={busy}
                      disabled={!canTrade}
                      quoteBalance={balanceOf(pair?.quote)}
                      baseBalance={balanceOf(pair?.base)}
                      onSubmit={submitOrder}
                    />
                  ),
                },
                {
                  key: 'swap',
                  label: 'Swap',
                  children: <SwapTicket balances={balances} disabled={!canTrade} onDone={loadAccount} />,
                },
              ]}
            />
          </Card>
        </Col>
      </Row>
    </div>
  );
}

function OrderTicket({ pair, price, onSubmit, busy, disabled, quoteBalance, baseBalance }) {
  const [side, setSide] = useState('buy');
  const [type, setType] = useState('market');
  const [quantity, setQuantity] = useState(null);
  const [limitPrice, setLimitPrice] = useState(null);
  const [pct, setPct] = useState(0);

  useEffect(() => {
    if (type === 'limit' && !limitPrice && price) setLimitPrice(Number(price.toFixed(2)));
  }, [type, price, limitPrice]);

  const effective = type === 'limit' ? Number(limitPrice) || price : price;
  const notional = (Number(quantity) || 0) * effective;
  const fee = notional * 0.0015;
  const available = side === 'buy' ? quoteBalance : baseBalance;

  const applyPct = (value) => {
    setPct(value);
    if (!effective) return;
    const max = side === 'buy' ? quoteBalance / effective / 1.0015 : baseBalance;
    setQuantity(Number(((max * value) / 100).toFixed(6)));
  };

  const submit = async () => {
    if (!quantity || quantity <= 0) return message.error('Enter a quantity');
    const res = await onSubmit(side, { type, quantity, price: limitPrice });
    if (res) {
      setQuantity(null);
      setPct(0);
    }
    return res;
  };

  return (
    <div className="space-y-3">
      <Radio.Group value={side} onChange={(e) => setSide(e.target.value)} buttonStyle="solid" className="w-full">
        <Radio.Button value="buy" className="w-1/2 text-center">
          Buy
        </Radio.Button>
        <Radio.Button value="sell" className="w-1/2 text-center">
          Sell
        </Radio.Button>
      </Radio.Group>

      <Segmented block value={type} onChange={setType} options={[{ label: 'Market', value: 'market' }, { label: 'Limit', value: 'limit' }]} />

      {type === 'limit' && (
        <div>
          <Text type="secondary" className="caption">
            Limit price ({pair?.quote})
          </Text>
          <InputNumber className="w-full" value={limitPrice} onChange={setLimitPrice} min={0} step={pair?.tickSize || 0.01} />
        </div>
      )}

      <div>
        <Text type="secondary" className="caption">
          Amount ({pair?.base})
        </Text>
        <InputNumber className="w-full" value={quantity} onChange={setQuantity} min={0} step={0.0001} placeholder="0.00" />
      </div>

      <Slider value={pct} onChange={applyPct} marks={{ 0: '0', 25: '25', 50: '50', 75: '75', 100: '100%' }} tooltip={{ formatter: (v) => `${v}%` }} />

      <div className="rounded-lg bg-neutral-100 p-3 caption dark:bg-neutral-800/40">
        <div className="flex justify-between">
          <span>Available</span>
          <span className="num">
            {fmtQty(available)} {side === 'buy' ? pair?.quote : pair?.base}
          </span>
        </div>
        <div className="flex justify-between">
          <span>Order value</span>
          <span className="num">
            {fmtNum(notional, 2)} {pair?.quote}
          </span>
        </div>
        <div className="flex justify-between">
          <span>Est. fee (0.15%)</span>
          <span className="num">
            {fmtNum(fee, 4)} {pair?.quote}
          </span>
        </div>
      </div>

      <Button
        type="primary"
        block
        size="large"
        loading={busy}
        disabled={disabled}
        danger={side === 'sell'}
        onClick={submit}
      >
        {side === 'buy' ? `Buy ${pair?.base || ''}` : `Sell ${pair?.base || ''}`}
      </Button>
    </div>
  );
}

function SwapTicket({ balances, disabled, onDone }) {
  const [from, setFrom] = useState('USDT');
  const [to, setTo] = useState('BTC');
  const [amount, setAmount] = useState(null);
  const [quote, setQuote] = useState(null);
  const [busy, setBusy] = useState(false);

  const options = useMemo(() => balances.map((b) => ({ value: b.asset, label: `${b.asset} · ${fmtQty(b.available)}` })), [balances]);

  useEffect(() => {
    let alive = true;
    if (!amount || from === to) {
      setQuote(null);
      return undefined;
    }
    const id = setTimeout(async () => {
      const res = await attempt(() => api.swapQuote({ fromAsset: from, toAsset: to, fromAmount: amount }), { silent: true });
      if (alive && res) setQuote(res.data);
    }, 300);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [from, to, amount]);

  const doSwap = async () => {
    setBusy(true);
    const res = await attempt(() => api.swap({ fromAsset: from, toAsset: to, fromAmount: Number(amount) }), { success: 'Swap completed' });
    setBusy(false);
    if (res) {
      setAmount(null);
      setQuote(null);
      onDone?.();
    }
  };

  return (
    <div className="space-y-3">
      <div>
        <Text type="secondary" className="caption">
          From
        </Text>
        <Space.Compact className="w-full">
          <Select value={from} onChange={setFrom} options={options} style={{ width: '45%' }} />
          <InputNumber value={amount} onChange={setAmount} min={0} placeholder="0.00" style={{ width: '55%' }} />
        </Space.Compact>
      </div>

      <div className="text-center">
        <Button
          shape="circle"
          onClick={() => {
            setFrom(to);
            setTo(from);
          }}
        >
          ⇅
        </Button>
      </div>

      <div>
        <Text type="secondary" className="caption">
          To
        </Text>
        <Select value={to} onChange={setTo} options={options} className="w-full" />
      </div>

      {quote && (
        <div className="rounded-lg bg-neutral-100 p-3 caption dark:bg-neutral-800/40">
          <div className="flex justify-between">
            <span>Rate</span>
            <span className="num">
              1 {from} = {fmtPrice(quote.rate)} {to}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Fee ({quote.feeBps / 100}%)</span>
            <span className="num">
              {fmtQty(quote.fee)} {to}
            </span>
          </div>
          <div className="mt-1 flex justify-between heading-06">
            <span>You receive</span>
            <span className="num">
              {fmtQty(quote.toAmount)} {to}
            </span>
          </div>
        </div>
      )}

      <Button type="primary" block size="large" loading={busy} disabled={disabled || !quote} onClick={doSwap}>
        Swap
      </Button>
    </div>
  );
}
