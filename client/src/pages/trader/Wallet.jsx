import { useEffect, useState } from 'react';
import {
  Alert, Button, Card, Col, Form, Input, InputNumber, Modal, Radio, Row, Segmented, Select, Space, Table, Tabs, Tag, Typography, message,
} from 'antd';
import { BankOutlined, CreditCardOutlined, MobileOutlined, PlusOutlined } from '@ant-design/icons';
import { api, attempt } from '../../api';
import { useAuth } from '../../store';
import { CoinAvatar, PageHeader, StatCard, StatusTag } from '../../components/common';
import { assetName, fmtDate, fmtPrice, fmtQty, fmtUsd, label } from '../../format';

const { Text } = Typography;

/** 08/09_Wallet, 10_Deposit, 11_Withdraw, 20-23 payment methods — TRD-FIN01 */
export default function Wallet() {
  const { canTrade } = useAuth();
  const [wallet, setWallet] = useState(null);
  const [txs, setTxs] = useState([]);
  const [methods, setMethods] = useState([]);
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null); // 'deposit' | 'withdraw' | 'method'
  const [txFilter, setTxFilter] = useState('all');

  const load = async () => {
    const [b, t, m, c] = await Promise.all([
      attempt(() => api.balances(), { silent: true }),
      attempt(() => api.walletTx({ limit: 100 }), { silent: true }),
      attempt(() => api.paymentMethods(), { silent: true }),
      attempt(() => api.paymentsConfig(), { silent: true }),
    ]);
    if (b) setWallet(b.data);
    if (t) setTxs(t.data);
    if (m) setMethods(m.data);
    if (c) setConfig(c.data);
    setLoading(false);
  };

  useEffect(() => {
    load();
    if (new URLSearchParams(location.search).get('deposit') === 'success') {
      message.success('Card payment received — your balance will update shortly.');
    }
  }, []);

  const assets = wallet?.assets || [];
  const filteredTx = txFilter === 'all' ? txs : txs.filter((t) => t.type === txFilter);

  return (
    <div>
      <PageHeader
        title="Wallet"
        subtitle="Balances, funding and withdrawal history"
        extra={
          <Space>
            <Button type="primary" disabled={!canTrade} onClick={() => setModal('deposit')}>
              Deposit
            </Button>
            <Button disabled={!canTrade} onClick={() => setModal('withdraw')}>
              Withdraw
            </Button>
          </Space>
        }
      />

      {config && !config.stripeEnabled && (
        <Alert
          className="mb-4"
          type="info"
          showIcon
          title="Sandbox funding mode"
          description="No Stripe key is configured, so deposits are credited instantly for testing. Add STRIPE_SECRET_KEY to the API to switch to real Checkout."
        />
      )}

      <Row gutter={[16, 16]} className="mb-4">
        <Col xs={24} sm={8}>
          <StatCard title="Total balance" value={wallet?.totalValueUsd || 0} prefix="$" loading={loading} />
        </Col>
        <Col xs={24} sm={8}>
          <StatCard title="Funded assets" value={assets.filter((a) => a.total > 0).length} precision={0} loading={loading} />
        </Col>
        <Col xs={24} sm={8}>
          <StatCard title="Saved payment methods" value={methods.length} precision={0} loading={loading} />
        </Col>
      </Row>

      <Tabs
        items={[
          {
            key: 'coins',
            label: 'Coin wallet',
            children: (
              <Card loading={loading}>
                <Table
                  rowKey="asset"
                  dataSource={assets}
                  pagination={false}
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
                    { title: 'Price', dataIndex: 'price', align: 'right', responsive: ['lg'], render: (v) => <span className="num">{fmtPrice(v)}</span> },
                    { title: 'Value', dataIndex: 'valueUsd', align: 'right', sorter: (a, b) => a.valueUsd - b.valueUsd, defaultSortOrder: 'descend', render: (v) => <span className="num heading-06">{fmtUsd(v)}</span> },
                    {
                      title: '',
                      key: 'x',
                      align: 'right',
                      render: (_, r) => (
                        <Space>
                          <Button size="small" disabled={!canTrade || !r.depositEnabled} onClick={() => setModal({ kind: 'deposit', asset: r.asset })}>
                            Deposit
                          </Button>
                          <Button size="small" disabled={!canTrade || !r.withdrawEnabled || r.available <= 0} onClick={() => setModal({ kind: 'withdraw', asset: r.asset })}>
                            Withdraw
                          </Button>
                        </Space>
                      ),
                    },
                  ]}
                />
              </Card>
            ),
          },
          {
            key: 'history',
            label: 'Wallet history',
            children: (
              <Card
                loading={loading}
                extra={
                  <Segmented
                    value={txFilter}
                    onChange={setTxFilter}
                    options={[
                      { label: 'All', value: 'all' },
                      { label: 'Deposits', value: 'deposit' },
                      { label: 'Withdrawals', value: 'withdraw' },
                      { label: 'Trades', value: 'trade' },
                      { label: 'Promotions', value: 'promotion' },
                    ]}
                  />
                }
              >
                <Table
                  rowKey="_id"
                  dataSource={filteredTx}
                  pagination={{ pageSize: 12, showSizeChanger: false }}
                  columns={[
                    { title: 'Date', dataIndex: 'createdAt', render: (v) => <span className="caption num">{fmtDate(v)}</span> },
                    { title: 'Type', dataIndex: 'type', render: (v) => <Tag>{label(v)}</Tag> },
                    { title: 'Asset', dataIndex: 'asset' },
                    { title: 'Amount', dataIndex: 'amount', align: 'right', render: (v, r) => <span className={`num ${['withdraw'].includes(r.type) ? 'down' : 'up'}`}>{fmtQty(v)}</span> },
                    { title: 'Fee', dataIndex: 'fee', align: 'right', responsive: ['md'], render: (v) => <span className="num">{fmtQty(v)}</span> },
                    { title: 'Method', dataIndex: 'method', responsive: ['lg'], render: (v) => label(v) },
                    { title: 'Reference', dataIndex: 'reference', responsive: ['xl'], render: (v) => <span className="caption num">{v}</span> },
                    { title: 'Status', dataIndex: 'status', render: (s) => <StatusTag status={s} /> },
                  ]}
                />
              </Card>
            ),
          },
          {
            key: 'methods',
            label: 'Payment options',
            children: (
              <Card
                loading={loading}
                extra={
                  <Button type="primary" icon={<PlusOutlined />} onClick={() => setModal('method')}>
                    Add method
                  </Button>
                }
              >
                <Row gutter={[16, 16]}>
                  {methods.map((m) => (
                    <Col xs={24} md={12} lg={8} key={m._id}>
                      <Card size="small" className="shadow-xs">
                        <Space align="start">
                          <div className="grid h-9 w-9 place-items-center rounded-lg bg-primary-600/10 text-primary-600">
                            {m.kind === 'card' ? <CreditCardOutlined /> : m.kind === 'bank' ? <BankOutlined /> : <MobileOutlined />}
                          </div>
                          <div>
                            <div className="heading-06">{m.label}</div>
                            <Text type="secondary" className="caption">
                              {m.kind === 'card' && `${m.brand} · expires ${m.expMonth}/${m.expYear}`}
                              {m.kind === 'bank' && `${m.bankName} · ${m.accountNumberMasked}`}
                              {m.kind === 'upi' && m.upiId}
                            </Text>
                            <div className="mt-2">
                              {m.isDefault ? (
                                <Tag color="blue">Default</Tag>
                              ) : (
                                <Button
                                  size="small"
                                  type="link"
                                  onClick={async () => {
                                    await attempt(() => api.setDefaultPaymentMethod(m._id), { success: 'Default updated' });
                                    load();
                                  }}
                                >
                                  Make default
                                </Button>
                              )}
                              <Button
                                size="small"
                                type="link"
                                danger
                                onClick={async () => {
                                  await attempt(() => api.deletePaymentMethod(m._id), { success: 'Removed' });
                                  load();
                                }}
                              >
                                Remove
                              </Button>
                            </div>
                          </div>
                        </Space>
                      </Card>
                    </Col>
                  ))}
                  {!methods.length && (
                    <Col span={24}>
                      <Text type="secondary">No payment methods saved yet.</Text>
                    </Col>
                  )}
                </Row>
              </Card>
            ),
          },
        ]}
      />

      <FundingModal
        open={modal === 'deposit' || modal?.kind === 'deposit'}
        mode="deposit"
        assets={assets}
        preset={modal?.asset}
        onClose={() => setModal(null)}
        onDone={load}
      />
      <FundingModal
        open={modal === 'withdraw' || modal?.kind === 'withdraw'}
        mode="withdraw"
        assets={assets}
        preset={modal?.asset}
        onClose={() => setModal(null)}
        onDone={load}
      />
      <PaymentMethodModal open={modal === 'method'} onClose={() => setModal(null)} onDone={load} />
    </div>
  );
}

function FundingModal({ open, mode, assets, preset, onClose, onDone }) {
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const [asset, setAsset] = useState(preset || 'USDT');
  const isDeposit = mode === 'deposit';

  useEffect(() => {
    if (open) {
      setAsset(preset || 'USDT');
      form.setFieldsValue({ asset: preset || 'USDT', method: isDeposit ? 'stripe' : 'bank' });
    }
  }, [open, preset, form, isDeposit]);

  const row = assets.find((a) => a.asset === asset);

  const submit = async (values) => {
    setBusy(true);
    const res = await attempt(
      () => (isDeposit ? api.deposit(values) : api.withdraw(values)),
      { success: isDeposit ? 'Deposit submitted' : 'Withdrawal queued for review' }
    );
    setBusy(false);
    if (res) {
      if (res.data?.checkoutUrl) {
        window.location.href = res.data.checkoutUrl;
        return;
      }
      onClose();
      onDone();
      form.resetFields();
    }
  };

  return (
    <Modal open={open} title={isDeposit ? 'Deposit funds' : 'Withdraw funds'} onCancel={onClose} footer={null} destroyOnHidden>
      <Form form={form} layout="vertical" onFinish={submit} requiredMark={false} className="mt-4">
        <Form.Item name="asset" label="Asset" rules={[{ required: true }]}>
          <Select
            onChange={setAsset}
            options={assets.map((a) => ({ value: a.asset, label: `${a.asset} — ${fmtQty(a.available)} available` }))}
            showSearch
          />
        </Form.Item>
        <Form.Item name="amount" label="Amount" rules={[{ required: true, message: 'Enter an amount' }]}>
          <InputNumber className="w-full" min={0} placeholder="0.00" />
        </Form.Item>
        <Form.Item name="method" label="Method">
          <Radio.Group buttonStyle="solid">
            {isDeposit ? (
              <>
                <Radio.Button value="stripe">Card (Stripe)</Radio.Button>
                <Radio.Button value="bank">Bank</Radio.Button>
                <Radio.Button value="upi">UPI</Radio.Button>
              </>
            ) : (
              <>
                <Radio.Button value="bank">Bank</Radio.Button>
                <Radio.Button value="crypto">Crypto address</Radio.Button>
              </>
            )}
          </Radio.Group>
        </Form.Item>

        {!isDeposit && (
          <Form.Item noStyle shouldUpdate={(p, c) => p.method !== c.method}>
            {({ getFieldValue }) =>
              getFieldValue('method') === 'crypto' && (
                <>
                  <Form.Item name="address" label="Destination address" rules={[{ required: true, message: 'Address is required' }]}>
                    <Input placeholder="0x… or bc1…" />
                  </Form.Item>
                  <Form.Item name="network" label="Network" initialValue="TRC20">
                    <Select options={['TRC20', 'ERC20', 'BEP20', 'Bitcoin', 'Native'].map((n) => ({ value: n, label: n }))} />
                  </Form.Item>
                </>
              )
            }
          </Form.Item>
        )}

        {isDeposit && (
          <Form.Item name="promotionCode" label="Promotion code (optional)">
            <Input placeholder="WELCOME50" />
          </Form.Item>
        )}

        {row && (
          <div className="mb-4 rounded-lg bg-neutral-100 p-3 caption dark:bg-neutral-800/40">
            <div className="flex justify-between">
              <span>Available</span>
              <span className="num">
                {fmtQty(row.available)} {row.asset}
              </span>
            </div>
            {!isDeposit && (
              <>
                <div className="flex justify-between">
                  <span>Network fee</span>
                  <span className="num">
                    {fmtQty(row.withdrawFee)} {row.asset}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Minimum</span>
                  <span className="num">
                    {fmtQty(row.minWithdraw)} {row.asset}
                  </span>
                </div>
              </>
            )}
          </div>
        )}

        <Button type="primary" htmlType="submit" block loading={busy}>
          {isDeposit ? 'Continue to payment' : 'Request withdrawal'}
        </Button>
      </Form>
    </Modal>
  );
}

function PaymentMethodModal({ open, onClose, onDone }) {
  const [form] = Form.useForm();
  const [kind, setKind] = useState('card');
  const [busy, setBusy] = useState(false);

  const submit = async (values) => {
    setBusy(true);
    const res = await attempt(() => api.addPaymentMethod({ ...values, kind }), { success: 'Payment method added' });
    setBusy(false);
    if (res) {
      onClose();
      onDone();
      form.resetFields();
    }
  };

  return (
    <Modal open={open} title="Add a payment method" onCancel={onClose} footer={null} destroyOnHidden>
      <Segmented
        block
        className="my-4"
        value={kind}
        onChange={setKind}
        options={[
          { label: 'Card', value: 'card', icon: <CreditCardOutlined /> },
          { label: 'Bank account', value: 'bank', icon: <BankOutlined /> },
          { label: 'UPI', value: 'upi', icon: <MobileOutlined /> },
        ]}
      />
      <Form form={form} layout="vertical" onFinish={submit} requiredMark={false}>
        {kind === 'card' && (
          <>
            <Form.Item name="number" label="Card number" rules={[{ required: true, message: 'Card number is required' }]}>
              <Input placeholder="4242 4242 4242 4242" maxLength={19} />
            </Form.Item>
            <Row gutter={12}>
              <Col span={12}>
                <Form.Item name="expMonth" label="Expiry month" rules={[{ required: true, message: 'Required' }]}>
                  <InputNumber className="w-full" min={1} max={12} placeholder="12" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="expYear" label="Expiry year" rules={[{ required: true, message: 'Required' }]}>
                  <InputNumber className="w-full" min={2024} max={2100} placeholder="2030" />
                </Form.Item>
              </Col>
            </Row>
          </>
        )}
        {kind === 'bank' && (
          <>
            <Form.Item name="bankName" label="Bank" rules={[{ required: true, message: 'Bank is required' }]}>
              <Input placeholder="Vietcombank" />
            </Form.Item>
            <Form.Item name="accountName" label="Account holder" rules={[{ required: true, message: 'Name is required' }]}>
              <Input placeholder="Le Minh Tien" />
            </Form.Item>
            <Form.Item name="accountNumber" label="Account number" rules={[{ required: true, message: 'Account number is required' }]}>
              <Input placeholder="0123456789" />
            </Form.Item>
            <Form.Item name="ifsc" label="Branch / IFSC code">
              <Input placeholder="VCB0001" />
            </Form.Item>
          </>
        )}
        {kind === 'upi' && (
          <Form.Item name="upiId" label="UPI ID" rules={[{ required: true, message: 'UPI ID is required' }]}>
            <Input placeholder="name@okaxis" />
          </Form.Item>
        )}
        <Button type="primary" htmlType="submit" block loading={busy}>
          Save method
        </Button>
      </Form>
    </Modal>
  );
}
