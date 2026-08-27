import { useEffect, useState } from 'react';
import {
  Button, Card, Descriptions, Drawer, Form, Input, InputNumber, Modal, Popconfirm, Select, Space, Table, Tag, Typography, message,
} from 'antd';
import { PlusOutlined, SearchOutlined } from '@ant-design/icons';
import { api, attempt } from '../../api';
import { PageHeader, StatusTag } from '../../components/common';
import { fmtDate, fmtQty, fmtUsd, label } from '../../format';

const { Text } = Typography;

/** AD-ADM01 — user management */
export default function AdminUsers() {
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({});
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ page: 1, limit: 20 });
  const [editing, setEditing] = useState(null);
  const [creating, setCreating] = useState(false);
  const [detail, setDetail] = useState(null);
  const [adjusting, setAdjusting] = useState(null);

  const load = async () => {
    setLoading(true);
    const res = await attempt(() => api.adminUsers(filters), { silent: true });
    if (res) {
      setRows(res.data);
      setMeta(res.meta);
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(filters)]);

  const openDetail = async (id) => {
    const res = await attempt(() => api.adminUser(id), { silent: true });
    if (res) setDetail(res.data);
  };

  return (
    <div>
      <PageHeader
        title="Users"
        subtitle="Every account on the exchange, with balances and verification state"
        extra={
          <Space wrap>
            <Input
              allowClear
              prefix={<SearchOutlined />}
              placeholder="Search name or email"
              style={{ width: 220 }}
              onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value || undefined, page: 1 }))}
            />
            <Select
              allowClear
              placeholder="Role"
              style={{ width: 120 }}
              onChange={(v) => setFilters((f) => ({ ...f, role: v, page: 1 }))}
              options={['admin', 'trader', 'viewer'].map((r) => ({ value: r, label: label(r) }))}
            />
            <Select
              allowClear
              placeholder="Status"
              style={{ width: 130 }}
              onChange={(v) => setFilters((f) => ({ ...f, status: v, page: 1 }))}
              options={['active', 'pending', 'suspended'].map((r) => ({ value: r, label: label(r) }))}
            />
            <Select
              allowClear
              placeholder="KYC"
              style={{ width: 130 }}
              onChange={(v) => setFilters((f) => ({ ...f, kyc: v, page: 1 }))}
              options={['unverified', 'pending', 'approved', 'rejected'].map((r) => ({ value: r, label: label(r) }))}
            />
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreating(true)}>
              New user
            </Button>
          </Space>
        }
      />

      <Card>
        <Table
          rowKey="_id"
          loading={loading}
          dataSource={rows}
          pagination={{
            current: meta.page,
            pageSize: meta.limit,
            total: meta.total,
            showSizeChanger: false,
            onChange: (page) => setFilters((f) => ({ ...f, page })),
          }}
          columns={[
            {
              title: 'User',
              dataIndex: 'name',
              render: (v, r) => (
                <button type="button" className="cursor-pointer border-none bg-transparent p-0 text-left" onClick={() => openDetail(r._id)}>
                  <div className="heading-06 text-primary-600">{v}</div>
                  <Text type="secondary" className="caption">
                    {r.email}
                  </Text>
                </button>
              ),
            },
            { title: 'Role', dataIndex: 'role', render: (v) => <Tag color={v === 'admin' ? 'gold' : v === 'trader' ? 'blue' : 'default'}>{label(v)}</Tag> },
            { title: 'Status', dataIndex: 'status', render: (s) => <StatusTag status={s} /> },
            { title: 'KYC', dataIndex: ['kyc', 'status'], responsive: ['md'], render: (s) => <StatusTag status={s || 'unverified'} /> },
            { title: 'Email', dataIndex: 'emailVerified', responsive: ['lg'], render: (v) => (v ? <Tag color="green">Verified</Tag> : <Tag>Unverified</Tag>) },
            { title: 'Joined', dataIndex: 'createdAt', responsive: ['xl'], render: (v) => <span className="caption">{fmtDate(v)}</span> },
            {
              title: '',
              key: 'x',
              align: 'right',
              render: (_, r) => (
                <Space wrap>
                  {r.kyc?.status === 'pending' && (
                    <Button
                      size="small"
                      type="primary"
                      onClick={async () => {
                        await attempt(() => api.adminUpdateUser(r._id, { kycStatus: 'approved' }), { success: 'KYC approved' });
                        load();
                      }}
                    >
                      Approve KYC
                    </Button>
                  )}
                  <Button size="small" onClick={() => setEditing(r)}>
                    Edit
                  </Button>
                  <Button size="small" onClick={() => setAdjusting(r)}>
                    Adjust
                  </Button>
                  <Popconfirm
                    title="Delete this user?"
                    description="Their balances are removed too. This cannot be undone."
                    onConfirm={async () => {
                      await attempt(() => api.adminDeleteUser(r._id), { success: 'User deleted' });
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

      <UserFormModal
        open={creating || !!editing}
        user={editing}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
        onDone={load}
      />

      <Modal
        open={!!adjusting}
        title={`Adjust balance — ${adjusting?.name || ''}`}
        onCancel={() => setAdjusting(null)}
        footer={null}
        destroyOnHidden
      >
        <Form
          layout="vertical"
          className="mt-4"
          requiredMark={false}
          initialValues={{ asset: 'USDT' }}
          onFinish={async (values) => {
            const res = await attempt(() => api.adminAdjustBalance(adjusting._id, values), { success: 'Balance adjusted' });
            if (res) {
              setAdjusting(null);
              load();
            }
          }}
        >
          <Form.Item name="asset" label="Asset" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="amount" label="Amount (negative to debit)" rules={[{ required: true, message: 'Enter an amount' }]}>
            <InputNumber className="w-full" />
          </Form.Item>
          <Form.Item name="note" label="Reason">
            <Input placeholder="Goodwill credit" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block>
            Apply adjustment
          </Button>
        </Form>
      </Modal>

      <Drawer open={!!detail} onClose={() => setDetail(null)} size={520} title={detail?.user?.name}>
        {detail && (
          <>
            <Descriptions column={1} size="small" bordered>
              <Descriptions.Item label="Email">{detail.user.email}</Descriptions.Item>
              <Descriptions.Item label="Role">{label(detail.user.role)}</Descriptions.Item>
              <Descriptions.Item label="Status"><StatusTag status={detail.user.status} /></Descriptions.Item>
              <Descriptions.Item label="KYC"><StatusTag status={detail.user.kyc?.status || 'unverified'} /></Descriptions.Item>
              <Descriptions.Item label="Orders">{detail.stats.orders}</Descriptions.Item>
              <Descriptions.Item label="Tickets">{detail.stats.tickets}</Descriptions.Item>
              <Descriptions.Item label="Joined">{fmtDate(detail.user.createdAt)}</Descriptions.Item>
            </Descriptions>

            <div className="heading-06 mb-2 mt-5">Balances</div>
            <Table
              rowKey="_id"
              size="small"
              pagination={false}
              dataSource={detail.balances}
              columns={[
                { title: 'Asset', dataIndex: 'asset' },
                { title: 'Available', dataIndex: 'available', align: 'right', render: (v) => <span className="num">{fmtQty(v)}</span> },
                { title: 'Locked', dataIndex: 'locked', align: 'right', render: (v) => <span className="num">{fmtQty(v)}</span> },
              ]}
            />

            <div className="heading-06 mb-2 mt-5">Recent transactions</div>
            <Table
              rowKey="_id"
              size="small"
              pagination={false}
              dataSource={detail.recentTransactions}
              columns={[
                { title: 'Date', dataIndex: 'createdAt', render: (v) => <span className="caption">{fmtDate(v)}</span> },
                { title: 'Type', dataIndex: 'type', render: (v) => label(v) },
                { title: 'Amount', key: 'amt', align: 'right', render: (_, r) => <span className="num">{fmtQty(r.amount)} {r.asset}</span> },
                { title: 'Status', dataIndex: 'status', render: (s) => <StatusTag status={s} /> },
              ]}
            />
          </>
        )}
      </Drawer>
    </div>
  );
}

function UserFormModal({ open, user, onClose, onDone }) {
  const [form] = Form.useForm();
  const isEdit = !!user;

  useEffect(() => {
    if (open) {
      form.resetFields();
      if (user) form.setFieldsValue({ name: user.name, email: user.email, role: user.role, status: user.status });
    }
  }, [open, user, form]);

  return (
    <Modal open={open} title={isEdit ? `Edit ${user.name}` : 'Create a user'} onCancel={onClose} footer={null} destroyOnHidden>
      <Form
        form={form}
        layout="vertical"
        className="mt-4"
        requiredMark={false}
        initialValues={{ role: 'trader', status: 'active' }}
        onFinish={async (values) => {
          const payload = { ...values };
          if (isEdit && !payload.password) delete payload.password;
          const res = await attempt(() => (isEdit ? api.adminUpdateUser(user._id, payload) : api.adminCreateUser(payload)), {
            success: isEdit ? 'User updated' : 'User created',
          });
          if (res) {
            onClose();
            onDone();
          }
        }}
      >
        <Form.Item name="name" label="Full name" rules={[{ required: true, message: 'Name is required' }]}>
          <Input />
        </Form.Item>
        <Form.Item name="email" label="Email" rules={[{ required: true, type: 'email', message: 'Valid email required' }]}>
          <Input />
        </Form.Item>
        <Form.Item
          name="password"
          label={isEdit ? 'New password (leave blank to keep)' : 'Password'}
          rules={isEdit ? [] : [{ required: true, min: 8, message: 'At least 8 characters' }]}
        >
          <Input.Password />
        </Form.Item>
        <Space className="w-full" size="middle">
          <Form.Item name="role" label="Role" className="flex-1">
            <Select style={{ width: 160 }} options={['admin', 'trader', 'viewer'].map((r) => ({ value: r, label: label(r) }))} />
          </Form.Item>
          <Form.Item name="status" label="Status" className="flex-1">
            <Select style={{ width: 160 }} options={['active', 'pending', 'suspended'].map((r) => ({ value: r, label: label(r) }))} />
          </Form.Item>
        </Space>
        <Button type="primary" htmlType="submit" block>
          {isEdit ? 'Save changes' : 'Create user'}
        </Button>
      </Form>
    </Modal>
  );
}

/** AD-ADM02 — transaction management */
export function AdminTransactions() {
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({});
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ page: 1, limit: 20 });
  const [reviewing, setReviewing] = useState(null);

  const load = async () => {
    setLoading(true);
    const [t, o] = await Promise.all([
      attempt(() => api.adminTransactions(filters), { silent: true }),
      attempt(() => api.adminOrders({ limit: 10 }), { silent: true }),
    ]);
    if (t) {
      setRows(t.data);
      setMeta(t.meta);
    }
    if (o) setOrders(o.data);
    setLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(filters)]);

  const review = async (decision) => {
    const res = await attempt(() => api.adminReviewTx(reviewing._id, { decision, note: reviewing.note }), {
      success: decision === 'approve' ? 'Transaction approved' : 'Transaction rejected',
    });
    if (res) {
      setReviewing(null);
      load();
    }
  };

  return (
    <div>
      <PageHeader
        title="Transactions"
        subtitle="Review deposits and withdrawals, and audit filled orders"
        extra={
          <Space wrap>
            <Select
              allowClear
              placeholder="Type"
              style={{ width: 140 }}
              onChange={(v) => setFilters((f) => ({ ...f, type: v, page: 1 }))}
              options={['deposit', 'withdraw', 'trade', 'promotion', 'adjustment'].map((v) => ({ value: v, label: label(v) }))}
            />
            <Select
              allowClear
              placeholder="Status"
              style={{ width: 140 }}
              onChange={(v) => setFilters((f) => ({ ...f, status: v, page: 1 }))}
              options={['pending', 'review', 'completed', 'rejected', 'failed'].map((v) => ({ value: v, label: label(v) }))}
            />
            <Button onClick={() => setFilters({ page: 1, limit: 20, status: 'review' })}>Show review queue</Button>
          </Space>
        }
      />

      <Card className="mb-4">
        <Table
          rowKey="_id"
          loading={loading}
          dataSource={rows}
          pagination={{ current: meta.page, pageSize: meta.limit, total: meta.total, showSizeChanger: false, onChange: (page) => setFilters((f) => ({ ...f, page })) }}
          columns={[
            { title: 'Date', dataIndex: 'createdAt', render: (v) => <span className="caption num">{fmtDate(v)}</span> },
            {
              title: 'User',
              dataIndex: 'user',
              render: (u) => (
                <div>
                  <div className="heading-06">{u?.name || '—'}</div>
                  <Text type="secondary" className="caption">
                    {u?.email}
                  </Text>
                </div>
              ),
            },
            { title: 'Type', dataIndex: 'type', render: (v) => <Tag>{label(v)}</Tag> },
            { title: 'Amount', key: 'amt', align: 'right', render: (_, r) => <span className="num">{fmtQty(r.amount)} {r.asset}</span> },
            { title: 'Fee', dataIndex: 'fee', align: 'right', responsive: ['lg'], render: (v) => <span className="num">{fmtQty(v)}</span> },
            { title: 'Method', dataIndex: 'method', responsive: ['lg'], render: (v) => label(v) },
            { title: 'Reference', dataIndex: 'reference', responsive: ['xl'], render: (v) => <span className="caption num">{v}</span> },
            { title: 'Status', dataIndex: 'status', render: (s) => <StatusTag status={s} /> },
            {
              title: '',
              key: 'x',
              align: 'right',
              render: (_, r) =>
                ['pending', 'review'].includes(r.status) && (
                  <Button size="small" type="primary" onClick={() => setReviewing({ ...r, note: '' })}>
                    Review
                  </Button>
                ),
            },
          ]}
        />
      </Card>

      <Card title="Latest orders across the exchange" loading={loading}>
        <Table
          rowKey="_id"
          size="small"
          pagination={false}
          dataSource={orders}
          columns={[
            { title: 'Date', dataIndex: 'createdAt', render: (v) => <span className="caption num">{fmtDate(v)}</span> },
            { title: 'User', dataIndex: ['user', 'email'], responsive: ['md'] },
            { title: 'Pair', dataIndex: 'pair' },
            { title: 'Side', dataIndex: 'side', render: (v) => <Tag color={v === 'buy' ? 'success' : 'error'}>{v.toUpperCase()}</Tag> },
            { title: 'Quantity', dataIndex: 'quantity', align: 'right', render: (v) => <span className="num">{fmtQty(v)}</span> },
            { title: 'Total', dataIndex: 'total', align: 'right', render: (v) => <span className="num">{fmtUsd(v)}</span> },
            { title: 'Status', dataIndex: 'status', render: (s) => <StatusTag status={s} /> },
          ]}
        />
      </Card>

      <Modal
        open={!!reviewing}
        title="Review transaction"
        onCancel={() => setReviewing(null)}
        footer={[
          <Button key="reject" danger onClick={() => review('reject')}>
            Reject and refund
          </Button>,
          <Button key="approve" type="primary" onClick={() => review('approve')}>
            Approve
          </Button>,
        ]}
      >
        {reviewing && (
          <>
            <Descriptions column={1} size="small" bordered className="mb-3">
              <Descriptions.Item label="User">{reviewing.user?.email}</Descriptions.Item>
              <Descriptions.Item label="Type">{label(reviewing.type)}</Descriptions.Item>
              <Descriptions.Item label="Amount">
                {fmtQty(reviewing.amount)} {reviewing.asset}
              </Descriptions.Item>
              <Descriptions.Item label="Method">{label(reviewing.method)}</Descriptions.Item>
              {reviewing.address && <Descriptions.Item label="Address"><span className="caption num">{reviewing.address}</span></Descriptions.Item>}
              <Descriptions.Item label="Reference">{reviewing.reference}</Descriptions.Item>
            </Descriptions>
            <Input.TextArea
              rows={3}
              placeholder="Review note (sent to the customer)"
              value={reviewing.note}
              onChange={(e) => setReviewing({ ...reviewing, note: e.target.value })}
            />
          </>
        )}
      </Modal>
    </div>
  );
}
