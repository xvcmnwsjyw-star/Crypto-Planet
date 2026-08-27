import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, Col, Progress, Row, Space, Statistic, Table, Tag, Typography } from 'antd';
import { api, attempt } from '../../api';
import { useTicker } from '../../store';
import { CoinAvatar, Delta, PageHeader, StatCard } from '../../components/common';
import { assetName, compact, fmtPrice, fmtQty, fmtUsd } from '../../format';

const { Text } = Typography;

/** 07_Portfolio — TRD-ASST01 */
export default function Portfolio() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  const load = async () => {
    const res = await attempt(() => api.portfolio(), { silent: true });
    if (res) setData(res.data);
    setLoading(false);
  };

  useEffect(() => {
    load();
    const id = setInterval(load, 15000);
    return () => clearInterval(id);
  }, []);

  const holdings = data?.holdings || [];
  const best = [...holdings].sort((a, b) => b.valueUsd - a.valueUsd)[0];

  return (
    <div>
      <PageHeader
        title="Portfolio"
        subtitle="Everything you hold, valued live against USDT markets"
        extra={<Button type="primary" onClick={() => navigate('/trade')}>Trade</Button>}
      />
      <Row gutter={[16, 16]} className="mb-4">
        <Col xs={24} sm={12} lg={6}>
          <StatCard title="Total value" value={data?.totalValueUsd || 0} prefix="$" loading={loading} />
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <StatCard title="Assets held" value={holdings.length} precision={0} loading={loading} />
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <StatCard title="Orders placed" value={data?.stats?.orders || 0} precision={0} loading={loading} />
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <StatCard title="Largest position" value={best?.asset || '—'} precision={0} loading={loading} hint={best ? fmtUsd(best.valueUsd) : ''} />
        </Col>
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={16}>
          <Card title="Holdings" loading={loading}>
            <Table
              rowKey="asset"
              dataSource={holdings}
              pagination={false}
              locale={{ emptyText: 'No holdings yet — make a deposit to get started' }}
              columns={[
                {
                  title: 'Asset',
                  dataIndex: 'asset',
                  render: (a) => (
                    <Space>
                      <CoinAvatar symbol={a} />
                      <div>
                        <div className="heading-06">{a}</div>
                        <Text type="secondary" className="caption">
                          {assetName(a)}
                        </Text>
                      </div>
                    </Space>
                  ),
                },
                { title: 'Available', dataIndex: 'available', align: 'right', render: (v) => <span className="num">{fmtQty(v)}</span> },
                { title: 'Locked', dataIndex: 'locked', align: 'right', responsive: ['md'], render: (v) => <span className="num">{fmtQty(v)}</span> },
                { title: 'Price', dataIndex: 'price', align: 'right', responsive: ['md'], render: (v) => <span className="num">{fmtPrice(v)}</span> },
                { title: 'Value', dataIndex: 'valueUsd', align: 'right', sorter: (a, b) => a.valueUsd - b.valueUsd, render: (v) => <span className="num heading-06">{fmtUsd(v)}</span> },
                {
                  title: 'Allocation',
                  dataIndex: 'allocation',
                  width: 160,
                  responsive: ['lg'],
                  render: (v) => <Progress percent={v} size="small" strokeColor="#0083F8" format={(p) => `${p}%`} />,
                },
              ]}
            />
          </Card>
        </Col>
        <Col xs={24} lg={8}>
          <Card title="Allocation" loading={loading}>
            <div className="space-y-3">
              {holdings.map((h) => (
                <div key={h.asset}>
                  <div className="mb-1 flex items-center justify-between paragraph-03">
                    <Space size={6}>
                      <CoinAvatar symbol={h.asset} size={20} />
                      <span>{h.asset}</span>
                    </Space>
                    <span className="num">{fmtUsd(h.valueUsd)}</span>
                  </div>
                  <Progress percent={h.allocation} showInfo={false} size="small" strokeColor="#0083F8" />
                </div>
              ))}
              {!holdings.length && <Text type="secondary">Nothing to allocate yet.</Text>}
            </div>
          </Card>
        </Col>
      </Row>
    </div>
  );
}

/** 06_Watchlist */
export function Watchlist() {
  const [rows, setRows] = useState([]);
  const [pairs, setPairs] = useState([]);
  const [loading, setLoading] = useState(true);
  const { list } = useTicker();
  const navigate = useNavigate();

  const load = async () => {
    const [w, p] = await Promise.all([
      attempt(() => api.watchlist(), { silent: true }),
      attempt(() => api.pairs({ limit: 100 }), { silent: true }),
    ]);
    if (w) setRows(w.data);
    if (p) setPairs(p.data);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const watched = new Set(rows.map((r) => r.symbol));
  const live = rows.map((r) => ({ ...r, ...(list.find((t) => t.symbol === r.symbol) || {}) }));
  const suggestions = pairs.filter((p) => !watched.has(p.symbol)).slice(0, 6);

  const toggle = async (symbol, remove) => {
    await attempt(() => (remove ? api.removeWatch(symbol) : api.addWatch(symbol)), {
      success: remove ? 'Removed' : 'Added to watchlist',
    });
    load();
  };

  return (
    <div>
      <PageHeader title="Watchlist" subtitle="Markets you follow, updated live" />
      <Card loading={loading}>
        <Table
          rowKey="symbol"
          dataSource={live}
          pagination={false}
          locale={{ emptyText: 'Your watchlist is empty' }}
          onRow={(r) => ({ onClick: () => navigate(`/chart?symbol=${r.symbol}`), style: { cursor: 'pointer' } })}
          columns={[
            {
              title: 'Pair',
              dataIndex: 'symbol',
              render: (s, r) => (
                <Space>
                  <CoinAvatar symbol={r.base} />
                  <div>
                    <div className="heading-06">{s}</div>
                    <Text type="secondary" className="caption">
                      {assetName(r.base)}
                    </Text>
                  </div>
                </Space>
              ),
            },
            { title: 'Price', dataIndex: 'price', align: 'right', render: (v) => <span className="num heading-06">{fmtPrice(v)}</span> },
            { title: '24h', dataIndex: 'change24h', align: 'right', render: (v) => <Delta value={v} /> },
            { title: 'Volume', dataIndex: 'volume24h', align: 'right', responsive: ['md'], render: (v) => <span className="num">{compact(v)}</span> },
            {
              title: '',
              key: 'x',
              align: 'right',
              render: (_, r) => (
                <Space onClick={(e) => e.stopPropagation()}>
                  <Button size="small" onClick={() => navigate(`/trade?symbol=${r.symbol}`)}>
                    Trade
                  </Button>
                  <Button size="small" danger onClick={() => toggle(r.symbol, true)}>
                    Remove
                  </Button>
                </Space>
              ),
            },
          ]}
        />
      </Card>

      {suggestions.length > 0 && (
        <Card className="mt-4" title="Add a market" size="small">
          <Space wrap>
            {suggestions.map((p) => (
              <Tag key={p.symbol} className="cursor-pointer px-3 py-1" onClick={() => toggle(p.symbol, false)}>
                + {p.base}/{p.quote}
              </Tag>
            ))}
          </Space>
        </Card>
      )}
    </div>
  );
}
