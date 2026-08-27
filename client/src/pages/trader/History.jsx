import { useEffect, useState } from 'react';
import { Button, Card, DatePicker, Form, InputNumber, Modal, Popconfirm, Segmented, Select, Space, Switch, Table, Tabs, Tag, Typography } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { api, attempt } from '../../api';
import { useTicker } from '../../store';
import { PageHeader, SideTag, StatusTag } from '../../components/common';
import { fmtDate, fmtNum, fmtPrice, fmtQty, label } from '../../format';

const { Text } = Typography;

/** 12/13/14_Trade History — TRD-TRD05 */
export default function History() {
  const [tab, setTab] = useState('orders');
  const [orders, setOrders] = useState([]);
  const [txs, setTxs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [kind, setKind] = useState('all');

  const load = async () => {
    const [o, t] = await Promise.all([
      attempt(() => api.orders({ limit: 200 }), { silent: true }),
      attempt(() => api.walletTx({ limit: 200 }), { silent: true }),
    ]);
    if (o) setOrders(o.data);
    if (t) setTxs(t.data);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const spot = orders.filter((o) => o.kind === 'spot');
  const instant = orders.filter((o) => o.kind !== 'spot');
  const rows = kind === 'all' ? orders : kind === 'spot' ? spot : instant;

  const orderColumns = [
    { title: 'Date', dataIndex: 'createdAt', render: (v) => <span className="caption num">{fmtDate(v)}</span>, sorter: (a, b) => new Date(a.createdAt) - new Date(b.createdAt), defaultSortOrder: 'descend' },
    { title: 'Pair', dataIndex: 'pair', render: (v) => <span className="heading-06">{v}</span> },
    { title: 'Side', dataIndex: 'side', render: (s, r) => (r.kind === 'swap' ? <Tag color="blue">SWAP</Tag> : <SideTag side={s} />) },
    { title: 'Type', dataIndex: 'type', responsive: ['md'], render: (v, r) => `${label(v)}${r.kind === 'instant' ? ' · instant' : ''}` },
    { title: 'Price', dataIndex: 'avgFillPrice', align: 'right', render: (v, r) => <span className="num">{fmtPrice(v || r.price)}</span> },
    { title: 'Quantity', dataIndex: 'quantity', align: 'right', render: (v) => <span className="num">{fmtQty(v)}</span> },
    { title: 'Total', dataIndex: 'total', align: 'right', responsive: ['md'], render: (v) => <span className="num">{fmtNum(v, 2)}</span> },
    { title: 'Fee', dataIndex: 'fee', align: 'right', responsive: ['lg'], render: (v, r) => <span className="num">{fmtQty(v)} {r.feeAsset}</span> },
    { title: 'Status', dataIndex: 'status', render: (s) => <StatusTag status={s} /> },
  ];

  return (
    <div>
      <PageHeader title="History" subtitle="Every order, swap and wallet movement on your account" />
      <Tabs
        activeKey={tab}
        onChange={setTab}
        items={[
          {
            key: 'orders',
            label: 'Order history',
            children: (
              <Card
                loading={loading}
                extra={
                  <Segmented
                    value={kind}
                    onChange={setKind}
                    options={[
                      { label: `All (${orders.length})`, value: 'all' },
                      { label: `Spot (${spot.length})`, value: 'spot' },
                      { label: `Instant & swap (${instant.length})`, value: 'instant' },
                    ]}
                  />
                }
              >
                <Table rowKey="_id" dataSource={rows} columns={orderColumns} pagination={{ pageSize: 15, showSizeChanger: false }} />
              </Card>
            ),
          },
          {
            key: 'insta',
            label: 'Instant history',
            children: (
              <Card loading={loading}>
                <Table
                  rowKey="_id"
                  dataSource={instant}
                  pagination={{ pageSize: 15, showSizeChanger: false }}
                  locale={{ emptyText: 'No instant buys or swaps yet' }}
                  columns={[
                    { title: 'Date', dataIndex: 'createdAt', render: (v) => <span className="caption num">{fmtDate(v)}</span> },
                    { title: 'From', key: 'from', render: (_, r) => <span className="num">{r.fromAsset ? `${fmtQty(r.fromAmount)} ${r.fromAsset}` : `${fmtQty(r.quantity)} ${r.pair}`}</span> },
                    { title: 'To', key: 'to', render: (_, r) => <span className="num">{r.toAsset ? `${fmtQty(r.toAmount)} ${r.toAsset}` : '—'}</span> },
                    { title: 'Rate', dataIndex: 'rate', align: 'right', render: (v, r) => <span className="num">{fmtPrice(v || r.avgFillPrice)}</span> },
                    { title: 'Fee', dataIndex: 'fee', align: 'right', render: (v, r) => <span className="num">{fmtQty(v)} {r.feeAsset}</span> },
                    { title: 'Status', dataIndex: 'status', render: (s) => <StatusTag status={s} /> },
                  ]}
                />
              </Card>
            ),
          },
          {
            key: 'wallet',
            label: 'Wallet history',
            children: (
              <Card loading={loading}>
                <Table
                  rowKey="_id"
                  dataSource={txs}
                  pagination={{ pageSize: 15, showSizeChanger: false }}
                  columns={[
                    { title: 'Date', dataIndex: 'createdAt', render: (v) => <span className="caption num">{fmtDate(v)}</span> },
                    { title: 'Type', dataIndex: 'type', render: (v) => <Tag>{label(v)}</Tag> },
                    { title: 'Asset', dataIndex: 'asset' },
                    { title: 'Amount', dataIndex: 'amount', align: 'right', render: (v, r) => <span className={`num ${r.type === 'withdraw' ? 'down' : 'up'}`}>{fmtQty(v)}</span> },
                    { title: 'Method', dataIndex: 'method', responsive: ['md'], render: (v) => label(v) },
                    { title: 'Reference', dataIndex: 'reference', responsive: ['lg'], render: (v) => <span className="caption num">{v}</span> },
                    { title: 'Status', dataIndex: 'status', render: (s) => <StatusTag status={s} /> },
                  ]}
                />
              </Card>
            ),
          },
        ]}
      />
    </div>
  );
}

/** Price alert page — TRD-ALRT01 / VWR-ALRT01 */
export function Alerts() {
  const [rows, setRows] = useState([]);
  const [pairs, setPairs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();
  const { priceOf } = useTicker();

  const load = async () => {
    const [a, p] = await Promise.all([
      attempt(() => api.alerts({ limit: 100 }), { silent: true }),
      attempt(() => api.pairs({ limit: 100 }), { silent: true }),
    ]);
    if (a) setRows(a.data);
    if (p) setPairs(p.data);
    setLoading(false);
  };

  useEffect(() => {
    load();
    const id = setInterval(load, 20000);
    return () => clearInterval(id);
  }, []);

  const create = async (values) => {
    const res = await attempt(() => api.createAlert(values), { success: 'Price alert created' });
    if (res) {
      setOpen(false);
      form.resetFields();
      load();
    }
  };

  return (
    <div>
      <PageHeader
        title="Price alerts"
        subtitle="Get notified the moment a market crosses your level"
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)}>
            New alert
          </Button>
        }
      />
      <Card loading={loading}>
        <Table
          rowKey="_id"
          dataSource={rows}
          pagination={{ pageSize: 12, showSizeChanger: false }}
          locale={{ emptyText: 'No alerts yet' }}
          columns={[
            { title: 'Pair', dataIndex: 'pair', render: (v) => <span className="heading-06">{v}</span> },
            {
              title: 'Condition',
              key: 'cond',
              render: (_, r) => (
                <span>
                  Price {r.direction} <span className="num font-semibold">{fmtPrice(r.targetPrice)}</span>
                </span>
              ),
            },
            { title: 'Current', key: 'now', align: 'right', render: (_, r) => <span className="num">{fmtPrice(priceOf(r.pair))}</span> },
            {
              title: 'Distance',
              key: 'gap',
              align: 'right',
              responsive: ['md'],
              render: (_, r) => {
                const now = priceOf(r.pair);
                if (!now) return '—';
                const pct = ((r.targetPrice - now) / now) * 100;
                return <span className={`num ${pct > 0 ? 'up' : 'down'}`}>{fmtNum(pct, 2)}%</span>;
              },
            },
            { title: 'Repeat', dataIndex: 'repeat', responsive: ['lg'], render: (v) => (v ? <Tag color="blue">Repeating</Tag> : <Tag>Once</Tag>) },
            { title: 'Status', dataIndex: 'status', render: (s) => <StatusTag status={s} /> },
            { title: 'Triggered', dataIndex: 'triggeredAt', responsive: ['xl'], render: (v) => <span className="caption">{v ? fmtDate(v) : '—'}</span> },
            {
              title: '',
              key: 'x',
              align: 'right',
              render: (_, r) => (
                <Space>
                  <Switch
                    size="small"
                    checked={r.status === 'active'}
                    onChange={async (checked) => {
                      await attempt(() => api.updateAlert(r._id, { status: checked ? 'active' : 'disabled' }), { silent: true });
                      load();
                    }}
                  />
                  <Popconfirm
                    title="Delete this alert?"
                    onConfirm={async () => {
                      await attempt(() => api.deleteAlert(r._id), { success: 'Alert deleted' });
                      load();
                    }}
                  >
                    <Button size="small" danger>
                      Delete
                    </Button>
                  </Popconfirm>
                </Space>
              ),
            },
          ]}
        />
      </Card>

      <Modal open={open} title="New price alert" onCancel={() => setOpen(false)} footer={null} destroyOnHidden>
        <Form form={form} layout="vertical" onFinish={create} requiredMark={false} className="mt-4" initialValues={{ direction: 'above', repeat: false }}>
          <Form.Item name="pair" label="Market" rules={[{ required: true, message: 'Pick a market' }]}>
            <Select
              showSearch
              options={pairs.map((p) => ({ value: p.symbol, label: `${p.base}/${p.quote} — ${fmtPrice(priceOf(p.symbol) || p.price)}` }))}
            />
          </Form.Item>
          <Form.Item name="direction" label="Trigger when price goes">
            <Select options={[{ value: 'above', label: 'Above target' }, { value: 'below', label: 'Below target' }]} />
          </Form.Item>
          <Form.Item name="targetPrice" label="Target price" rules={[{ required: true, message: 'Enter a target price' }]}>
            <InputNumber className="w-full" min={0} placeholder="0.00" />
          </Form.Item>
          <Form.Item name="repeat" label="Keep alerting each time it crosses" valuePropName="checked">
            <Switch />
          </Form.Item>
          <Button type="primary" htmlType="submit" block>
            Create alert
          </Button>
        </Form>
      </Modal>
    </div>
  );
}
