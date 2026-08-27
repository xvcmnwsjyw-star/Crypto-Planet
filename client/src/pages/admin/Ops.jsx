import { useEffect, useState } from 'react';
import {
  Alert, Button, Card, Col, Descriptions, Form, Input, InputNumber, Modal, Popconfirm, Row, Select, Space, Switch, Table, Tag, Timeline, Typography,
} from 'antd';
import { PlusOutlined, SendOutlined } from '@ant-design/icons';
import { api, attempt } from '../../api';
import { DataList, ListRow, PageHeader, StatusTag } from '../../components/common';
import { fmtDate, fmtQty, label } from '../../format';

const { Text, Paragraph } = Typography;

/** AD-ADM06 — notification management */
export default function AdminNotifications() {
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({});
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();

  const load = async () => {
    setLoading(true);
    const res = await attempt(() => api.adminNotifications({ page, limit: 20 }), { silent: true });
    if (res) {
      setRows(res.data);
      setMeta(res.meta);
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  return (
    <div>
      <PageHeader
        title="Notifications"
        subtitle="Broadcast announcements or message a single account"
        extra={
          <Button type="primary" icon={<SendOutlined />} onClick={() => setOpen(true)}>
            Send notification
          </Button>
        }
      />
      <Card>
        <Table
          rowKey="_id"
          loading={loading}
          dataSource={rows}
          pagination={{ current: meta.page, pageSize: meta.limit, total: meta.total, showSizeChanger: false, onChange: setPage }}
          columns={[
            { title: 'Sent', dataIndex: 'createdAt', render: (v) => <span className="caption num">{fmtDate(v)}</span> },
            {
              title: 'Message',
              dataIndex: 'title',
              render: (v, r) => (
                <div>
                  <div className="heading-06">{v}</div>
                  <Text type="secondary" className="caption">
                    {r.body}
                  </Text>
                </div>
              ),
            },
            {
              title: 'Audience',
              dataIndex: 'audience',
              render: (v, r) => (v === 'user' ? <Tag>{r.user?.email || 'single user'}</Tag> : <Tag color="blue">{label(v)}</Tag>),
            },
            { title: 'Level', dataIndex: 'level', render: (v) => <Tag color={v === 'warning' ? 'orange' : v === 'success' ? 'green' : 'blue'}>{label(v)}</Tag> },
            { title: 'Read', dataIndex: 'readAt', responsive: ['lg'], render: (v) => (v ? <Tag color="green">Read</Tag> : <Tag>Unread</Tag>) },
            {
              title: '',
              key: 'x',
              align: 'right',
              render: (_, r) => (
                <Popconfirm
                  title="Delete this notification?"
                  onConfirm={async () => {
                    await attempt(() => api.adminDeleteNotification(r._id), { success: 'Deleted' });
                    load();
                  }}
                >
                  <Button size="small" danger>
                    Delete
                  </Button>
                </Popconfirm>
              ),
            },
          ]}
        />
      </Card>

      <Modal open={open} title="Send a notification" onCancel={() => setOpen(false)} footer={null} destroyOnHidden>
        <Form
          form={form}
          layout="vertical"
          className="mt-4"
          requiredMark={false}
          initialValues={{ audience: 'all', level: 'info', channel: 'inapp' }}
          onFinish={async (values) => {
            const res = await attempt(() => api.adminSendNotification(values), { success: 'Notification sent' });
            if (res) {
              setOpen(false);
              form.resetFields();
              load();
            }
          }}
        >
          <Form.Item name="title" label="Title" rules={[{ required: true, message: 'Title is required' }]}>
            <Input placeholder="Scheduled maintenance" />
          </Form.Item>
          <Form.Item name="body" label="Message">
            <Input.TextArea rows={3} placeholder="Spot trading will pause for 20 minutes." />
          </Form.Item>
          <Space className="w-full">
            <Form.Item name="audience" label="Audience">
              <Select
                style={{ width: 160 }}
                options={[
                  { value: 'all', label: 'Everyone' },
                  { value: 'traders', label: 'Traders only' },
                  { value: 'viewers', label: 'Viewers only' },
                  { value: 'user', label: 'A single user' },
                ]}
              />
            </Form.Item>
            <Form.Item name="level" label="Level">
              <Select style={{ width: 140 }} options={['info', 'success', 'warning'].map((v) => ({ value: v, label: label(v) }))} />
            </Form.Item>
          </Space>
          <Form.Item noStyle shouldUpdate={(p, c) => p.audience !== c.audience}>
            {({ getFieldValue }) =>
              getFieldValue('audience') === 'user' && (
                <Form.Item name="userId" label="User ID" rules={[{ required: true, message: 'Paste the user id' }]}>
                  <Input placeholder="6600…" />
                </Form.Item>
              )
            }
          </Form.Item>
          <Button type="primary" htmlType="submit" block>
            Send
          </Button>
        </Form>
      </Modal>
    </div>
  );
}

/** AD-ADM07 — support management */
export function AdminSupport() {
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({});
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ page: 1, limit: 20 });
  const [active, setActive] = useState(null);
  const [reply, setReply] = useState('');

  const load = async () => {
    setLoading(true);
    const res = await attempt(() => api.adminTickets(filters), { silent: true });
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

  const update = async (patch) => {
    const res = await attempt(() => api.adminUpdateTicket(active._id, patch), { success: 'Ticket updated' });
    if (res) {
      setActive(res.data);
      setReply('');
      load();
    }
  };

  return (
    <div>
      <PageHeader
        title="Support"
        subtitle="Customer requests, priorities and replies"
        extra={
          <Space wrap>
            <Select
              allowClear
              placeholder="Status"
              style={{ width: 150 }}
              onChange={(v) => setFilters((f) => ({ ...f, status: v, page: 1 }))}
              options={['open', 'in_progress', 'resolved', 'closed'].map((v) => ({ value: v, label: label(v) }))}
            />
            <Select
              allowClear
              placeholder="Priority"
              style={{ width: 140 }}
              onChange={(v) => setFilters((f) => ({ ...f, priority: v, page: 1 }))}
              options={['low', 'normal', 'high', 'urgent'].map((v) => ({ value: v, label: label(v) }))}
            />
          </Space>
        }
      />
      <Card>
        <Table
          rowKey="_id"
          loading={loading}
          dataSource={rows}
          pagination={{ current: meta.page, pageSize: meta.limit, total: meta.total, showSizeChanger: false, onChange: (page) => setFilters((f) => ({ ...f, page })) }}
          columns={[
            { title: 'Opened', dataIndex: 'createdAt', render: (v) => <span className="caption num">{fmtDate(v)}</span> },
            {
              title: 'Subject',
              dataIndex: 'subject',
              render: (v, r) => (
                <button type="button" className="cursor-pointer border-none bg-transparent p-0 text-left" onClick={() => setActive(r)}>
                  <div className="heading-06 text-primary-600">{v}</div>
                  <Text type="secondary" className="caption">
                    {r.user?.email} · {r.messages?.length || 0} message(s)
                  </Text>
                </button>
              ),
            },
            { title: 'Category', dataIndex: 'category', responsive: ['md'], render: (v) => <Tag>{label(v)}</Tag> },
            {
              title: 'Priority',
              dataIndex: 'priority',
              render: (v) => <Tag color={v === 'urgent' ? 'red' : v === 'high' ? 'orange' : 'default'}>{label(v)}</Tag>,
            },
            { title: 'Status', dataIndex: 'status', render: (s) => <StatusTag status={s} /> },
            {
              title: '',
              key: 'x',
              align: 'right',
              render: (_, r) => (
                <Button size="small" type="primary" onClick={() => setActive(r)}>
                  Open
                </Button>
              ),
            },
          ]}
        />
      </Card>

      <Modal open={!!active} title={active?.subject} onCancel={() => setActive(null)} footer={null} width={640} destroyOnHidden>
        {active && (
          <>
            <Space wrap className="mb-4">
              <Tag>{active.user?.email}</Tag>
              <Select
                size="small"
                value={active.status}
                style={{ width: 150 }}
                onChange={(v) => update({ status: v })}
                options={['open', 'in_progress', 'resolved', 'closed'].map((v) => ({ value: v, label: label(v) }))}
              />
              <Select
                size="small"
                value={active.priority}
                style={{ width: 130 }}
                onChange={(v) => update({ priority: v })}
                options={['low', 'normal', 'high', 'urgent'].map((v) => ({ value: v, label: label(v) }))}
              />
            </Space>
            <Timeline
              items={(active.messages || []).map((m) => ({
                color: m.authorRole === 'admin' ? '#0083F8' : '#9295A6',
                children: (
                  <div>
                    <Space>
                      <Tag color={m.authorRole === 'admin' ? 'blue' : 'default'}>{m.authorRole === 'admin' ? 'Support' : label(m.authorRole)}</Tag>
                      <Text type="secondary" className="caption">
                        {fmtDate(m.at)}
                      </Text>
                    </Space>
                    <Paragraph className="paragraph-03 mt-1 mb-0">{m.body}</Paragraph>
                  </div>
                ),
              }))}
            />
            <Input.TextArea rows={3} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write a reply to the customer…" />
            <Button type="primary" className="mt-3" disabled={!reply.trim()} onClick={() => update({ reply })}>
              Send reply
            </Button>
          </>
        )}
      </Modal>
    </div>
  );
}

/** AD-ADM08 — security management */
export function AdminSecurity() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const res = await attempt(() => api.adminSecurity(), { silent: true });
    if (res) setData(res.data);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div>
      <PageHeader title="Security" subtitle="Platform-wide policy and the admin audit trail" />
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <Card title="Policy" loading={loading}>
            {data && (
              <Form
                layout="vertical"
                initialValues={data.settings}
                onFinish={async (values) => {
                  const res = await attempt(() => api.adminUpdateSecurity(values), { success: 'Security policy updated' });
                  if (res) load();
                }}
              >
                <Row gutter={12}>
                  <Col span={12}>
                    <Form.Item name="passwordMinLength" label="Minimum password length">
                      <InputNumber className="w-full" min={6} max={64} />
                    </Form.Item>
                  </Col>
                  <Col span={12}>
                    <Form.Item name="maxLoginAttempts" label="Max login attempts">
                      <InputNumber className="w-full" min={1} max={20} />
                    </Form.Item>
                  </Col>
                  <Col span={12}>
                    <Form.Item name="sessionTtlHours" label="Session lifetime (hours)">
                      <InputNumber className="w-full" min={1} max={720} />
                    </Form.Item>
                  </Col>
                  <Col span={12}>
                    <Form.Item name="kycRequiredAboveUsd" label="KYC required above (USD)">
                      <InputNumber className="w-full" min={0} />
                    </Form.Item>
                  </Col>
                </Row>
                <Form.Item name="require2faForWithdrawals" label="Require 2FA for withdrawals" valuePropName="checked">
                  <Switch />
                </Form.Item>
                <Form.Item name="withdrawWhitelistOnly" label="Withdraw to whitelisted addresses only" valuePropName="checked">
                  <Switch />
                </Form.Item>
                <Form.Item name="maintenanceMode" label="Maintenance mode" valuePropName="checked">
                  <Switch />
                </Form.Item>
                <Button type="primary" htmlType="submit">
                  Save policy
                </Button>
              </Form>
            )}
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card title="Recent security events" loading={loading}>
            <DataList
              dataSource={data?.recentEvents || []}
              empty="No events recorded"
              renderItem={(e) => (
                <ListRow
                  title={<span className="paragraph-03">{e.action}</span>}
                  description={`${e.actorEmail || 'system'} · ${fmtDate(e.createdAt)} · ${e.ip || 'unknown ip'}`}
                />
              )}
            />
          </Card>
        </Col>
      </Row>
    </div>
  );
}

/** AD-ADM09 — API management */
export function AdminApiKeys() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const res = await attempt(() => api.adminApiKeys(), { silent: true });
    if (res) setRows(res.data);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div>
      <PageHeader title="API management" subtitle="Every key issued by customers, and their permissions" />
      <Alert
        className="mb-4"
        type="info"
        showIcon
        title="Revoking a key takes effect immediately"
        description="Customers create keys from their account page. Admins can only inspect, restrict or revoke them — secrets are never stored in readable form."
      />
      <Card>
        <Table
          rowKey="id"
          loading={loading}
          dataSource={rows}
          pagination={{ pageSize: 20, showSizeChanger: false }}
          columns={[
            {
              title: 'Owner',
              dataIndex: 'user',
              render: (u) => (
                <div>
                  <div className="heading-06">{u.name}</div>
                  <Text type="secondary" className="caption">
                    {u.email} · {u.role}
                  </Text>
                </div>
              ),
            },
            { title: 'Label', dataIndex: 'label' },
            { title: 'Key', dataIndex: 'key', responsive: ['md'], render: (v) => <span className="caption num">{v.slice(0, 16)}…</span> },
            {
              title: 'Permissions',
              dataIndex: 'permissions',
              render: (v, r) => (
                <Select
                  size="small"
                  mode="multiple"
                  value={v}
                  style={{ minWidth: 180 }}
                  options={['read', 'trade', 'withdraw'].map((p) => ({ value: p, label: p }))}
                  onChange={async (perms) => {
                    await attempt(() => api.adminUpdateApiKey(r.userId, r.id, { permissions: perms }), { success: 'Permissions updated' });
                    load();
                  }}
                />
              ),
            },
            { title: 'Created', dataIndex: 'createdAt', responsive: ['lg'], render: (v) => <span className="caption">{fmtDate(v)}</span> },
            { title: 'Status', dataIndex: 'status', render: (s) => <StatusTag status={s} /> },
            {
              title: '',
              key: 'x',
              align: 'right',
              render: (_, r) =>
                r.status === 'active' && (
                  <Popconfirm
                    title="Revoke this key?"
                    onConfirm={async () => {
                      await attempt(() => api.adminUpdateApiKey(r.userId, r.id, { status: 'revoked' }), { success: 'Key revoked' });
                      load();
                    }}
                  >
                    <Button size="small" danger>
                      Revoke
                    </Button>
                  </Popconfirm>
                ),
            },
          ]}
        />
      </Card>
    </div>
  );
}

/** AD-ADM12 — promotion management */
export function AdminPromotions() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(null);

  const load = async () => {
    setLoading(true);
    const res = await attempt(() => api.adminPromotions({ limit: 50 }), { silent: true });
    if (res) setRows(res.data);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div>
      <PageHeader
        title="Promotions"
        subtitle="Deposit bonuses, fee discounts, referrals and airdrops"
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreating(true)}>
            New promotion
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
              title: 'Promotion',
              dataIndex: 'title',
              render: (v, r) => (
                <div>
                  <div className="heading-06">{v}</div>
                  <Text type="secondary" className="caption">
                    {r.code} · {label(r.kind)}
                  </Text>
                </div>
              ),
            },
            {
              title: 'Reward',
              key: 'reward',
              render: (_, r) =>
                r.rewardAmount > 0 ? (
                  <span className="num">
                    {fmtQty(r.rewardAmount)} {r.rewardAsset}
                  </span>
                ) : r.discountBps > 0 ? (
                  <span className="num">{r.discountBps / 100}% off fees</span>
                ) : (
                  '—'
                ),
            },
            { title: 'Min deposit', dataIndex: 'minDeposit', align: 'right', responsive: ['md'], render: (v) => <span className="num">{v || '—'}</span> },
            { title: 'Claims', dataIndex: 'claims', align: 'right', render: (v) => <Tag>{v || 0}</Tag> },
            { title: 'Ends', dataIndex: 'endsAt', responsive: ['lg'], render: (v) => <span className="caption">{fmtDate(v)}</span> },
            {
              title: 'Status',
              dataIndex: 'status',
              render: (s, r) => (
                <Select
                  size="small"
                  value={s}
                  style={{ width: 110 }}
                  options={['draft', 'active', 'ended'].map((v) => ({ value: v, label: label(v) }))}
                  onChange={async (v) => {
                    await attempt(() => api.adminUpdatePromotion(r._id, { status: v }), { success: 'Promotion updated' });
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
                    title="Delete this promotion?"
                    onConfirm={async () => {
                      await attempt(() => api.adminDeletePromotion(r._id), { success: 'Promotion deleted' });
                      load();
                    }}
                  >
                    <Button size="small" danger disabled={r.claims > 0}>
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
        title={editing ? `Edit ${editing.code}` : 'New promotion'}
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
          initialValues={editing || { kind: 'deposit_bonus', rewardAsset: 'USDT', audience: 'all', status: 'active' }}
          onFinish={async (values) => {
            const res = await attempt(() => (editing ? api.adminUpdatePromotion(editing._id, values) : api.adminCreatePromotion(values)), {
              success: editing ? 'Promotion updated' : 'Promotion created',
            });
            if (res) {
              setCreating(false);
              setEditing(null);
              load();
            }
          }}
        >
          <Space className="w-full">
            <Form.Item name="code" label="Code" rules={[{ required: true, message: 'Required' }]}>
              <Input placeholder="WELCOME50" disabled={!!editing} style={{ width: 180 }} />
            </Form.Item>
            <Form.Item name="kind" label="Type">
              <Select
                style={{ width: 200 }}
                options={['deposit_bonus', 'fee_discount', 'referral', 'airdrop'].map((v) => ({ value: v, label: label(v) }))}
              />
            </Form.Item>
          </Space>
          <Form.Item name="title" label="Title" rules={[{ required: true, message: 'Required' }]}>
            <Input placeholder="Deposit 500 USDT, get 50 USDT" />
          </Form.Item>
          <Form.Item name="description" label="Description">
            <Input.TextArea rows={2} />
          </Form.Item>
          <Space className="w-full">
            <Form.Item name="rewardAsset" label="Reward asset">
              <Input style={{ width: 120 }} />
            </Form.Item>
            <Form.Item name="rewardAmount" label="Reward amount">
              <InputNumber style={{ width: 140 }} min={0} />
            </Form.Item>
            <Form.Item name="minDeposit" label="Min deposit">
              <InputNumber style={{ width: 140 }} min={0} />
            </Form.Item>
          </Space>
          <Space className="w-full">
            <Form.Item name="discountBps" label="Fee discount (bps)">
              <InputNumber style={{ width: 180 }} min={0} max={10000} />
            </Form.Item>
            <Form.Item name="audience" label="Audience">
              <Select style={{ width: 180 }} options={['all', 'new', 'vip'].map((v) => ({ value: v, label: label(v) }))} />
            </Form.Item>
          </Space>
          <Button type="primary" htmlType="submit" block>
            {editing ? 'Save promotion' : 'Create promotion'}
          </Button>
        </Form>
      </Modal>
    </div>
  );
}
