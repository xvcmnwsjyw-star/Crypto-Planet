import { useEffect, useState } from 'react';
import { Badge, Button, Card, Col, Empty, Form, Input, Modal, Row, Select, Space, Tag, Timeline, Typography, message } from 'antd';
import { GiftOutlined, PlusOutlined } from '@ant-design/icons';
import { api, attempt } from '../../api';
import { useAuth } from '../../store';
import { DataList, ListRow, PageHeader, StatusTag } from '../../components/common';
import { fmtDate, fmtQty, label } from '../../format';

const { Text, Paragraph } = Typography;

/** 35_Support — TRD-SPT01 / VWR-SPT01 */
export default function Support() {
  const [tickets, setTickets] = useState([]);
  const [active, setActive] = useState(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [form] = Form.useForm();
  const [replyForm] = Form.useForm();

  const load = async () => {
    const res = await attempt(() => api.tickets({ limit: 50 }), { silent: true });
    if (res) setTickets(res.data);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const openTicket = async (id) => {
    const res = await attempt(() => api.ticket(id), { silent: true });
    if (res) setActive(res.data);
  };

  const create = async (values) => {
    const res = await attempt(() => api.createTicket(values), { success: 'Support request sent' });
    if (res) {
      setOpen(false);
      form.resetFields();
      load();
    }
  };

  const reply = async (values) => {
    const res = await attempt(() => api.replyTicket(active._id, values), { success: 'Reply sent' });
    if (res) {
      replyForm.resetFields();
      openTicket(active._id);
      load();
    }
  };

  return (
    <div>
      <PageHeader
        title="Support"
        subtitle="Raise a request and track the conversation"
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)}>
            New request
          </Button>
        }
      />
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={10}>
          <Card title="Your requests" loading={loading}>
            <DataList
              dataSource={tickets}
              empty="No support requests yet"
              renderItem={(t) => (
                <ListRow
                  active={active?._id === t._id}
                  onClick={() => openTicket(t._id)}
                  title={
                    <Space>
                      <span>{t.subject}</span>
                      <StatusTag status={t.status} />
                    </Space>
                  }
                  description={
                    <Space size={6} wrap>
                      <Tag>{label(t.category)}</Tag>
                      <Tag color={t.priority === 'urgent' ? 'red' : t.priority === 'high' ? 'orange' : 'default'}>{label(t.priority)}</Tag>
                      <span>{fmtDate(t.createdAt)}</span>
                    </Space>
                  }
                  extra={<Badge count={t.messages?.length || 0} color="#0083F8" />}
                />
              )}
            />
          </Card>
        </Col>
        <Col xs={24} lg={14}>
          <Card title={active ? active.subject : 'Conversation'}>
            {!active ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Pick a request to read the thread" />
            ) : (
              <>
                <Timeline
                  className="mt-2"
                  items={active.messages.map((m) => ({
                    color: m.authorRole === 'admin' ? '#0083F8' : '#9295A6',
                    children: (
                      <div>
                        <Space>
                          <Tag color={m.authorRole === 'admin' ? 'blue' : 'default'}>{m.authorRole === 'admin' ? 'Support' : 'You'}</Tag>
                          <Text type="secondary" className="caption">
                            {fmtDate(m.at)}
                          </Text>
                        </Space>
                        <Paragraph className="paragraph-03 mt-1 mb-0">{m.body}</Paragraph>
                      </div>
                    ),
                  }))}
                />
                {['resolved', 'closed'].includes(active.status) ? (
                  <Tag color="green">This request is {active.status}</Tag>
                ) : (
                  <Form form={replyForm} onFinish={reply} layout="vertical">
                    <Form.Item name="body" rules={[{ required: true, message: 'Write a reply' }]}>
                      <Input.TextArea rows={3} placeholder="Add more detail…" />
                    </Form.Item>
                    <Button type="primary" htmlType="submit">
                      Send reply
                    </Button>
                  </Form>
                )}
              </>
            )}
          </Card>
        </Col>
      </Row>

      <Modal open={open} title="New support request" onCancel={() => setOpen(false)} footer={null} destroyOnHidden>
        <Form form={form} layout="vertical" onFinish={create} requiredMark={false} className="mt-4" initialValues={{ category: 'other', priority: 'normal' }}>
          <Form.Item name="subject" label="Subject" rules={[{ required: true, message: 'Subject is required' }]}>
            <Input placeholder="Short summary" />
          </Form.Item>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="category" label="Category">
                <Select options={['account', 'deposit', 'withdraw', 'trading', 'kyc', 'api', 'other'].map((c) => ({ value: c, label: label(c) }))} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="priority" label="Priority">
                <Select options={['low', 'normal', 'high', 'urgent'].map((c) => ({ value: c, label: label(c) }))} />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="body" label="Details" rules={[{ required: true, message: 'Describe the issue' }]}>
            <Input.TextArea rows={4} placeholder="What happened, and what did you expect?" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block>
            Send request
          </Button>
        </Form>
      </Modal>
    </div>
  );
}

/** 34_Promotions — TRD-PRM01 */
export function Promotions() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const { canTrade } = useAuth();

  const load = async () => {
    const res = await attempt(() => api.promotions(), { silent: true });
    if (res) setRows(res.data);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const claim = async (code) => {
    const res = await attempt(() => api.claimPromotion(code));
    if (res) {
      message.success(`Claimed — ${fmtQty(res.data.reward.amount)} ${res.data.reward.asset} credited`);
      load();
    }
  };

  const kindColor = { deposit_bonus: 'blue', fee_discount: 'green', referral: 'purple', airdrop: 'gold' };

  return (
    <div>
      <PageHeader title="Promotions" subtitle="Bonuses, fee discounts and referral rewards" />
      <Row gutter={[16, 16]}>
        {rows.map((p) => (
          <Col xs={24} md={12} xl={8} key={p._id}>
            <Card
              className="h-full shadow-xs"
              loading={loading}
              actions={[
                <Button
                  key="claim"
                  type="primary"
                  disabled={!canTrade}
                  onClick={() => claim(p.code)}
                  style={{ margin: '0 12px', width: 'calc(100% - 24px)' }}
                >
                  {canTrade ? 'Claim reward' : 'Traders only'}
                </Button>,
              ]}
            >
              <Space align="start">
                <div className="grid h-10 w-10 place-items-center rounded-lg bg-primary-600/10 text-primary-600">
                  <GiftOutlined />
                </div>
                <div>
                  <Space size={6} wrap className="mb-1">
                    <Tag color={kindColor[p.kind]}>{label(p.kind)}</Tag>
                    <Tag>{p.code}</Tag>
                  </Space>
                  <div className="heading-05">{p.title}</div>
                  <Paragraph type="secondary" className="paragraph-03 mt-1 mb-2">
                    {p.description}
                  </Paragraph>
                  <div className="caption space-y-0.5">
                    {p.rewardAmount > 0 && (
                      <div>
                        Reward: <span className="num font-semibold">{fmtQty(p.rewardAmount)} {p.rewardAsset}</span>
                      </div>
                    )}
                    {p.discountBps > 0 && <div>Fee discount: {p.discountBps / 100}%</div>}
                    {p.minDeposit > 0 && <div>Minimum deposit: {fmtQty(p.minDeposit)} USDT</div>}
                    {p.endsAt && <div>Ends {fmtDate(p.endsAt)}</div>}
                  </div>
                </div>
              </Space>
            </Card>
          </Col>
        ))}
        {!rows.length && !loading && (
          <Col span={24}>
            <Card>
              <Empty description="No live promotions right now" />
            </Card>
          </Col>
        )}
      </Row>
    </div>
  );
}
