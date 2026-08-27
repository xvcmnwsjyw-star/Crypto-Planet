import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Card, Col, Row, Segmented, Space, Statistic, Table, Tag, Typography } from 'antd';
import { DownloadOutlined } from '@ant-design/icons';
import { api, attempt } from '../../api';
import { DataList, ListRow, PageHeader, StatCard, StatusTag } from '../../components/common';
import PriceChart from '../../components/PriceChart';
import { compact, fmtDate, fmtNum, fmtUsd, label } from '../../format';

const { Text } = Typography;

/** Admin landing — operational queues at a glance. */
export default function AdminDashboard() {
  const [data, setData] = useState(null);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const [d, r] = await Promise.all([
        attempt(() => api.adminDashboard(), { silent: true }),
        attempt(() => api.adminReports({ days: 30 }), { silent: true }),
      ]);
      if (d) setData(d.data);
      if (r) setReport(r.data);
      setLoading(false);
    })();
  }, []);

  const q = data?.queues || {};
  const t = report?.totals || {};

  return (
    <div>
      <PageHeader title="Dashboard" subtitle="Everything waiting on an admin decision" />

      {(q.reviewTx > 0 || q.pendingKyc > 0) && (
        <Alert
          className="mb-4"
          type="warning"
          showIcon
          title="Items need review"
          description={
            <Space wrap>
              {q.reviewTx > 0 && <Link to="/admin/transactions">{q.reviewTx} transaction(s) pending</Link>}
              {q.pendingKyc > 0 && <Link to="/admin/users?kyc=pending">{q.pendingKyc} KYC request(s)</Link>}
              {q.openTickets > 0 && <Link to="/admin/support">{q.openTickets} open ticket(s)</Link>}
            </Space>
          }
        />
      )}

      <Row gutter={[16, 16]} className="mb-4">
        <Col xs={12} lg={6}><StatCard title="Users" value={t.users || 0} precision={0} loading={loading} hint={`${t.newUsers || 0} new in 30d`} /></Col>
        <Col xs={12} lg={6}><StatCard title="30d volume" value={t.volumeUsd || 0} prefix="$" loading={loading} /></Col>
        <Col xs={12} lg={6}><StatCard title="30d fee revenue" value={t.feeRevenueUsd || 0} prefix="$" loading={loading} /></Col>
        <Col xs={12} lg={6}><StatCard title="Open tickets" value={q.openTickets || 0} precision={0} loading={loading} /></Col>
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <Card title="Queues" loading={loading}>
            <Row gutter={[16, 16]}>
              <Col span={12}><Statistic title="Transactions to review" value={q.reviewTx || 0} /></Col>
              <Col span={12}><Statistic title="KYC pending" value={q.pendingKyc || 0} /></Col>
              <Col span={12}><Statistic title="Open tickets" value={q.openTickets || 0} /></Col>
              <Col span={12}><Statistic title="Active price alerts" value={q.activeAlerts || 0} /></Col>
            </Row>
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card title="Newest accounts" loading={loading}>
            <DataList
              dataSource={data?.recentUsers || []}
              empty="No accounts yet"
              renderItem={(u) => (
                <ListRow
                  title={u.name}
                  description={`${u.email} · ${fmtDate(u.createdAt)}`}
                  extra={
                    <Space>
                      <Tag>{u.role}</Tag>
                      <StatusTag status={u.status} />
                    </Space>
                  }
                />
              )}
            />
          </Card>
        </Col>
      </Row>
    </div>
  );
}

/** AD-ADM05 — reporting */
export function AdminReports() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    attempt(() => api.adminReports({ days }), { silent: true }).then((r) => {
      if (r) setData(r.data);
      setLoading(false);
    });
  }, [days]);

  const t = data?.totals || {};
  const series = (data?.daily || []).map((d) => ({ openTime: d.date, open: d.volume, high: d.volume, low: d.volume, close: d.volume, volume: d.orders }));

  return (
    <div>
      <PageHeader
        title="Reports"
        subtitle="Trading activity, revenue and platform growth"
        extra={
          <Space>
            <Segmented value={days} onChange={setDays} options={[{ label: '7d', value: 7 }, { label: '30d', value: 30 }, { label: '90d', value: 90 }]} />
            <Button icon={<DownloadOutlined />} href={api.exportUrl('orders')}>
              Orders CSV
            </Button>
            <Button icon={<DownloadOutlined />} href={api.exportUrl('transactions')}>
              Transactions CSV
            </Button>
          </Space>
        }
      />
      <Row gutter={[16, 16]} className="mb-4">
        <Col xs={12} lg={6}><StatCard title="Orders" value={t.orders || 0} precision={0} loading={loading} hint={`${t.filledOrders || 0} filled`} /></Col>
        <Col xs={12} lg={6}><StatCard title="Volume" value={t.volumeUsd || 0} prefix="$" loading={loading} /></Col>
        <Col xs={12} lg={6}><StatCard title="Deposits" value={t.depositsUsd || 0} prefix="$" loading={loading} /></Col>
        <Col xs={12} lg={6}><StatCard title="Withdrawals" value={t.withdrawalsUsd || 0} prefix="$" loading={loading} /></Col>
      </Row>

      <Card title={`Daily volume — last ${days} days`} loading={loading} className="mb-4">
        <PriceChart candles={series} type="line" height={260} showVolume={false} />
      </Card>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <Card title="Top pairs by volume" loading={loading}>
            <Table
              rowKey="pair"
              size="small"
              pagination={false}
              dataSource={data?.topPairs || []}
              columns={[
                { title: 'Pair', dataIndex: 'pair' },
                { title: 'Orders', dataIndex: 'orders', align: 'right' },
                { title: 'Volume', dataIndex: 'volume', align: 'right', render: (v) => <span className="num">{fmtUsd(v)}</span> },
              ]}
            />
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card title="Users by role" loading={loading}>
            <Table
              rowKey="role"
              size="small"
              pagination={false}
              dataSource={data?.usersByRole || []}
              columns={[
                { title: 'Role', dataIndex: 'role', render: (v) => label(v) },
                { title: 'Accounts', dataIndex: 'count', align: 'right' },
              ]}
            />
            <div className="mt-4">
              <Text type="secondary" className="caption">
                Assets listed: {t.assets} · Pairs trading: {t.pairs} · Tickets: {t.tickets}
              </Text>
            </div>
          </Card>
        </Col>
      </Row>
    </div>
  );
}

/** AD-ADM10 — finance */
export function AdminFinance() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    attempt(() => api.adminFinance({ days }), { silent: true }).then((r) => {
      if (r) setData(r.data);
      setLoading(false);
    });
  }, [days]);

  return (
    <div>
      <PageHeader
        title="Finance"
        subtitle="Revenue, money flows and customer liabilities"
        extra={<Segmented value={days} onChange={setDays} options={[{ label: '7d', value: 7 }, { label: '30d', value: 30 }, { label: '90d', value: 90 }]} />}
      />
      <Row gutter={[16, 16]} className="mb-4">
        <Col xs={12} lg={6}><StatCard title="Total revenue" value={data?.revenue?.totalUsd || 0} prefix="$" loading={loading} /></Col>
        <Col xs={12} lg={6}><StatCard title="Trading fees" value={data?.revenue?.tradingFeesUsd || 0} prefix="$" loading={loading} /></Col>
        <Col xs={12} lg={6}><StatCard title="Withdrawal fees" value={data?.revenue?.withdrawalFeesUsd || 0} prefix="$" loading={loading} /></Col>
        <Col xs={12} lg={6}><StatCard title="Customer liabilities" value={data?.totalLiabilitiesUsd || 0} prefix="$" loading={loading} hint={`${data?.stripePaymentsSettled || 0} Stripe payments`} /></Col>
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <Card title="Money flows" loading={loading}>
            <Table
              rowKey={(r) => `${r.type}-${r.status}`}
              size="small"
              pagination={false}
              dataSource={data?.flows || []}
              columns={[
                { title: 'Type', dataIndex: 'type', render: (v) => label(v) },
                { title: 'Status', dataIndex: 'status', render: (s) => <StatusTag status={s} /> },
                { title: 'Count', dataIndex: 'count', align: 'right' },
                { title: 'Total', dataIndex: 'total', align: 'right', render: (v) => <span className="num">{fmtNum(v, 2)}</span> },
              ]}
            />
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card title="Customer liabilities by asset" loading={loading}>
            <Table
              rowKey="asset"
              size="small"
              pagination={false}
              dataSource={data?.customerLiabilities || []}
              columns={[
                { title: 'Asset', dataIndex: 'asset' },
                { title: 'Held', dataIndex: 'held', align: 'right', render: (v) => <span className="num">{compact(v)}</span> },
                { title: 'Value', dataIndex: 'valueUsd', align: 'right', render: (v) => <span className="num">{fmtUsd(v)}</span> },
              ]}
            />
          </Card>
        </Col>
      </Row>

      <Card className="mt-4" title="Revenue by order kind" loading={loading}>
        <Table
          rowKey="kind"
          size="small"
          pagination={false}
          dataSource={data?.revenue?.byKind || []}
          columns={[
            { title: 'Kind', dataIndex: 'kind', render: (v) => label(v) },
            { title: 'Volume', dataIndex: 'volume', align: 'right', render: (v) => <span className="num">{fmtUsd(v)}</span> },
            { title: 'Fees', dataIndex: 'fees', align: 'right', render: (v) => <span className="num">{fmtUsd(v)}</span> },
          ]}
        />
      </Card>
    </div>
  );
}
