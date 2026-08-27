import { useEffect, useState } from 'react';
import { Button, Card, Form, Input, InputNumber, Modal, Popconfirm, Space, Switch, Table, Tag, Typography } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { api, attempt } from '../../api';
import { CoinAvatar, PageHeader, StatusTag } from '../../components/common';
import { compact, fmtPrice, fmtQty, fmtUsd, label } from '../../format';

const { Text } = Typography;

/** AD-ADM03 — asset management */
export default function AdminAssets() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [creating, setCreating] = useState(false);

  const load = async () => {
    setLoading(true);
    const res = await attempt(() => api.adminAssets(), { silent: true });
    if (res) setRows(res.data);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const toggle = async (row, field, value) => {
    await attempt(() => api.adminUpdateAsset(row._id, { [field]: value }), { success: 'Asset updated' });
    load();
  };

  return (
    <div>
      <PageHeader
        title="Assets"
        subtitle="Listed coins, funding rules and customer holdings"
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreating(true)}>
            List an asset
          </Button>
        }
      />
      <Card>
        <Table
          rowKey="_id"
          loading={loading}
          dataSource={rows}
          pagination={false}
          columns={[
            {
              title: 'Asset',
              dataIndex: 'symbol',
              render: (s, r) => (
                <Space>
                  <CoinAvatar symbol={s} />
                  <div>
                    <div className="heading-06">{s}</div>
                    <Text type="secondary" className="caption">
                      {r.name}
                    </Text>
                  </div>
                </Space>
              ),
            },
            { title: 'Price', dataIndex: 'price', align: 'right', render: (v) => <span className="num">{fmtPrice(v)}</span> },
            { title: 'Customer holdings', dataIndex: 'customerHoldings', align: 'right', responsive: ['md'], render: (v) => <span className="num">{compact(v)}</span> },
            { title: 'Value held', dataIndex: 'holdingsUsd', align: 'right', responsive: ['lg'], render: (v) => <span className="num">{fmtUsd(v)}</span> },
            { title: 'Withdraw fee', dataIndex: 'withdrawFee', align: 'right', responsive: ['xl'], render: (v) => <span className="num">{fmtQty(v)}</span> },
            {
              title: 'Deposits',
              dataIndex: 'depositEnabled',
              render: (v, r) => <Switch size="small" checked={v} onChange={(c) => toggle(r, 'depositEnabled', c)} />,
            },
            {
              title: 'Withdrawals',
              dataIndex: 'withdrawEnabled',
              render: (v, r) => <Switch size="small" checked={v} onChange={(c) => toggle(r, 'withdrawEnabled', c)} />,
            },
            { title: 'Status', dataIndex: 'status', render: (s) => <StatusTag status={s} /> },
            {
              title: '',
              key: 'x',
              align: 'right',
              render: (_, r) => (
                <Space>
                  <Button size="small" onClick={() => setEditing(r)}>
                    Edit
                  </Button>
                  <Popconfirm
                    title="Delist this asset?"
                    onConfirm={async () => {
                      await attempt(() => api.adminDeleteAsset(r._id), { success: 'Asset deleted' });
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

      <AssetModal
        open={creating || !!editing}
        asset={editing}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
        onDone={load}
      />
    </div>
  );
}

function AssetModal({ open, asset, onClose, onDone }) {
  const [form] = Form.useForm();
  const isEdit = !!asset;

  useEffect(() => {
    if (open) {
      form.resetFields();
      if (asset) form.setFieldsValue(asset);
    }
  }, [open, asset, form]);

  return (
    <Modal open={open} title={isEdit ? `Edit ${asset.symbol}` : 'List a new asset'} onCancel={onClose} footer={null} destroyOnHidden>
      <Form
        form={form}
        layout="vertical"
        className="mt-4"
        requiredMark={false}
        initialValues={{ decimals: 8, withdrawFee: 0, minWithdraw: 0 }}
        onFinish={async (values) => {
          const res = await attempt(() => (isEdit ? api.adminUpdateAsset(asset._id, values) : api.adminCreateAsset(values)), {
            success: isEdit ? 'Asset updated' : 'Asset listed',
          });
          if (res) {
            onClose();
            onDone();
          }
        }}
      >
        <Space className="w-full">
          <Form.Item name="symbol" label="Symbol" rules={[{ required: true, message: 'Symbol is required' }]}>
            <Input placeholder="AVAX" disabled={isEdit} style={{ width: 140 }} />
          </Form.Item>
          <Form.Item name="name" label="Name" rules={[{ required: true, message: 'Name is required' }]}>
            <Input placeholder="Avalanche" style={{ width: 260 }} />
          </Form.Item>
        </Space>
        <Space className="w-full">
          <Form.Item name="withdrawFee" label="Withdraw fee">
            <InputNumber style={{ width: 190 }} min={0} />
          </Form.Item>
          <Form.Item name="minWithdraw" label="Minimum withdrawal">
            <InputNumber style={{ width: 210 }} min={0} />
          </Form.Item>
        </Space>
        <Button type="primary" htmlType="submit" block>
          {isEdit ? 'Save changes' : 'List asset'}
        </Button>
      </Form>
    </Modal>
  );
}

/** AD-ADM04 — trading pair management */
export function AdminPairs() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(null);
  const [assets, setAssets] = useState([]);

  const load = async () => {
    setLoading(true);
    const [p, a] = await Promise.all([
      attempt(() => api.adminPairs(), { silent: true }),
      attempt(() => api.adminAssets(), { silent: true }),
    ]);
    if (p) setRows(p.data);
    if (a) setAssets(a.data);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div>
      <PageHeader
        title="Trading pairs"
        subtitle="Order books, tick sizes and trading status"
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreating(true)}>
            Add pair
          </Button>
        }
      />
      <Card>
        <Table
          rowKey="_id"
          loading={loading}
          dataSource={rows}
          pagination={false}
          columns={[
            {
              title: 'Pair',
              dataIndex: 'symbol',
              render: (s, r) => (
                <Space>
                  <CoinAvatar symbol={r.base} />
                  <span className="heading-06">
                    {r.base}/{r.quote}
                  </span>
                  {r.featured && <Tag color="blue">Featured</Tag>}
                </Space>
              ),
            },
            { title: 'Price', dataIndex: 'price', align: 'right', render: (v) => <span className="num">{fmtPrice(v)}</span> },
            { title: '24h change', dataIndex: 'change24h', align: 'right', render: (v) => <span className={`num ${v >= 0 ? 'up' : 'down'}`}>{v}%</span> },
            { title: 'Volume', dataIndex: 'volume24h', align: 'right', responsive: ['md'], render: (v) => <span className="num">{compact(v)}</span> },
            { title: 'Tick size', dataIndex: 'tickSize', align: 'right', responsive: ['xl'], render: (v) => <span className="num">{v}</span> },
            { title: 'Min notional', dataIndex: 'minNotional', align: 'right', responsive: ['lg'], render: (v) => <span className="num">{v}</span> },
            {
              title: 'Trading',
              dataIndex: 'status',
              render: (s, r) => (
                <Switch
                  size="small"
                  checked={s === 'trading'}
                  onChange={async (c) => {
                    await attempt(() => api.adminUpdatePair(r._id, { status: c ? 'trading' : 'halted' }), { success: c ? 'Trading resumed' : 'Pair halted' });
                    load();
                  }}
                />
              ),
            },
            {
              title: '',
              key: 'x',
              align: 'right',
              render: (_, r) => (
                <Space>
                  <Button size="small" onClick={() => setEditing(r)}>
                    Edit
                  </Button>
                  <Popconfirm
                    title="Delist this pair?"
                    onConfirm={async () => {
                      await attempt(() => api.adminDeletePair(r._id), { success: 'Pair delisted' });
                      load();
                    }}
                  >
                    <Button size="small" danger>
                      Delist
                    </Button>
                  </Popconfirm>
                </Space>
              ),
            },
          ]}
        />
      </Card>

      <Modal
        open={creating || !!editing}
        title={editing ? `Edit ${editing.symbol}` : 'Add a trading pair'}
        onCancel={() => {
          setCreating(false);
          setEditing(null);
        }}
        footer={null}
        destroyOnHidden
      >
        <Form
          layout="vertical"
          className="mt-4"
          requiredMark={false}
          initialValues={editing || { quote: 'USDT', minNotional: 10, tickSize: 0.01 }}
          onFinish={async (values) => {
            const res = await attempt(() => (editing ? api.adminUpdatePair(editing._id, values) : api.adminCreatePair(values)), {
              success: editing ? 'Pair updated' : 'Pair created with seeded chart history',
            });
            if (res) {
              setCreating(false);
              setEditing(null);
              load();
            }
          }}
        >
          {!editing && (
            <Space className="w-full">
              <Form.Item name="base" label="Base asset" rules={[{ required: true, message: 'Required' }]}>
                <Input placeholder="AVAX" style={{ width: 180 }} />
              </Form.Item>
              <Form.Item name="quote" label="Quote asset" rules={[{ required: true, message: 'Required' }]}>
                <Input placeholder="USDT" style={{ width: 180 }} />
              </Form.Item>
            </Space>
          )}
          <Space className="w-full">
            <Form.Item name="price" label="Starting price" rules={[{ required: !editing, message: 'Required' }]}>
              <InputNumber style={{ width: 180 }} min={0} />
            </Form.Item>
            <Form.Item name="minNotional" label="Min order value">
              <InputNumber style={{ width: 180 }} min={0} />
            </Form.Item>
          </Space>
          <Form.Item name="featured" label="Feature on the home page" valuePropName="checked">
            <Switch />
          </Form.Item>
          <div className="mb-3">
            <Text type="secondary" className="caption">
              Listed assets: {assets.map((a) => a.symbol).join(', ')}
            </Text>
          </div>
          <Button type="primary" htmlType="submit" block>
            {editing ? 'Save changes' : 'Create pair'}
          </Button>
        </Form>
      </Modal>
    </div>
  );
}

/** AD-ADM11 — trading fee management */
export function AdminFees() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [creating, setCreating] = useState(false);

  const load = async () => {
    setLoading(true);
    const res = await attempt(() => api.adminFees(), { silent: true });
    if (res) setRows(res.data);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div>
      <PageHeader
        title="Trading fees"
        subtitle="VIP tiers by 30-day volume. Rates are in basis points (100 bps = 1%)."
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreating(true)}>
            Add tier
          </Button>
        }
      />
      <Card>
        <Table
          rowKey="_id"
          loading={loading}
          dataSource={rows}
          pagination={false}
          columns={[
            { title: 'Tier', dataIndex: 'tier', render: (v) => <Tag color="blue">{v}</Tag> },
            { title: '30d volume from', dataIndex: 'min30dVolume', align: 'right', render: (v) => <span className="num">{fmtUsd(v)}</span> },
            { title: 'Maker', dataIndex: 'makerBps', align: 'right', render: (v) => <span className="num">{v} bps ({v / 100}%)</span> },
            { title: 'Taker', dataIndex: 'takerBps', align: 'right', render: (v) => <span className="num">{v} bps ({v / 100}%)</span> },
            { title: 'Instant / swap', dataIndex: 'instantBps', align: 'right', responsive: ['md'], render: (v) => <span className="num">{v} bps</span> },
            { title: 'Withdraw flat', dataIndex: 'withdrawFlatUsd', align: 'right', responsive: ['lg'], render: (v) => <span className="num">{fmtUsd(v)}</span> },
            {
              title: 'Active',
              dataIndex: 'active',
              render: (v, r) => (
                <Switch
                  size="small"
                  checked={v}
                  onChange={async (c) => {
                    await attempt(() => api.adminUpdateFee(r._id, { active: c }), { success: 'Tier updated' });
                    load();
                  }}
                />
              ),
            },
            {
              title: '',
              key: 'x',
              align: 'right',
              render: (_, r) => (
                <Space>
                  <Button size="small" onClick={() => setEditing(r)}>
                    Edit
                  </Button>
                  <Popconfirm
                    title="Delete this tier?"
                    onConfirm={async () => {
                      await attempt(() => api.adminDeleteFee(r._id), { success: 'Tier deleted' });
                      load();
                    }}
                  >
                    <Button size="small" danger disabled={r.tier === 'VIP0'}>
                      Delete
                    </Button>
                  </Popconfirm>
                </Space>
              ),
            },
          ]}
        />
      </Card>

      <Modal
        open={creating || !!editing}
        title={editing ? `Edit ${editing.tier}` : 'New fee tier'}
        onCancel={() => {
          setCreating(false);
          setEditing(null);
        }}
        footer={null}
        destroyOnHidden
      >
        <Form
          layout="vertical"
          className="mt-4"
          requiredMark={false}
          initialValues={editing || { tier: '', min30dVolume: 0, makerBps: 10, takerBps: 15, instantBps: 50, withdrawFlatUsd: 1 }}
          onFinish={async (values) => {
            const res = await attempt(() => (editing ? api.adminUpdateFee(editing._id, values) : api.adminCreateFee(values)), {
              success: editing ? 'Tier updated' : 'Tier created',
            });
            if (res) {
              setCreating(false);
              setEditing(null);
              load();
            }
          }}
        >
          <Space className="w-full">
            <Form.Item name="tier" label="Tier name" rules={[{ required: true, message: 'Required' }]}>
              <Input placeholder="VIP4" disabled={!!editing} style={{ width: 180 }} />
            </Form.Item>
            <Form.Item name="min30dVolume" label="30d volume from (USD)">
              <InputNumber style={{ width: 200 }} min={0} />
            </Form.Item>
          </Space>
          <Space className="w-full">
            <Form.Item name="makerBps" label="Maker (bps)" rules={[{ type: 'number', min: 0, max: 1000, message: '0–1000' }]}>
              <InputNumber style={{ width: 120 }} min={0} max={1000} />
            </Form.Item>
            <Form.Item name="takerBps" label="Taker (bps)" rules={[{ type: 'number', min: 0, max: 1000, message: '0–1000' }]}>
              <InputNumber style={{ width: 120 }} min={0} max={1000} />
            </Form.Item>
            <Form.Item name="instantBps" label="Instant (bps)" rules={[{ type: 'number', min: 0, max: 1000, message: '0–1000' }]}>
              <InputNumber style={{ width: 130 }} min={0} max={1000} />
            </Form.Item>
          </Space>
          <Form.Item name="withdrawFlatUsd" label="Flat withdrawal fee (USD)">
            <InputNumber className="w-full" min={0} />
          </Form.Item>
          <Button type="primary" htmlType="submit" block>
            {editing ? 'Save tier' : 'Create tier'}
          </Button>
        </Form>
      </Modal>
    </div>
  );
}
