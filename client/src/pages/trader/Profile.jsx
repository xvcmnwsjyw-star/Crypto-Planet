import { useEffect, useState } from 'react';
import {
  Alert, Button, Card, Col, Descriptions, Form, Input, Modal, Popconfirm, Row, Select, Space, Switch, Table, Tabs, Tag, Typography, message,
} from 'antd';
import { CopyOutlined, KeyOutlined, PlusOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import { api, attempt } from '../../api';
import { useAuth, useThemeMode } from '../../store';
import { DataList, ListRow, PageHeader, StatusTag } from '../../components/common';
import { fmtDate, label } from '../../format';

const { Text, Paragraph } = Typography;

/** 15-24 Profile — TRD-ACC01 (details, security, preferences, KYC, payments, API). */
export default function Profile() {
  const { user, refresh } = useAuth();
  const { setMode } = useThemeMode();
  const [apiKeys, setApiKeys] = useState([]);
  const [newKey, setNewKey] = useState(null);
  const [keyModal, setKeyModal] = useState(false);
  const [referral, setReferral] = useState(null);

  const loadKeys = async () => {
    const res = await attempt(() => api.apiKeys(), { silent: true });
    if (res) setApiKeys(res.data);
  };

  useEffect(() => {
    loadKeys();
    attempt(() => api.referral(), { silent: true }).then((r) => r && setReferral(r.data));
  }, []);

  if (!user) return null;

  return (
    <div>
      <PageHeader
        title="Account"
        subtitle="Profile, security, preferences, verification and API access"
        extra={<Tag color={user.role === 'admin' ? 'gold' : user.role === 'trader' ? 'blue' : 'default'}>{label(user.role)}</Tag>}
      />
      <Tabs
        items={[
          {
            key: 'profile',
            label: 'My profile',
            children: (
              <Row gutter={[16, 16]}>
                <Col xs={24} lg={14}>
                  <Card title="Personal details">
                    <Form
                      layout="vertical"
                      requiredMark={false}
                      initialValues={{ name: user.name, phone: user.phone, country: user.country }}
                      onFinish={async (values) => {
                        const res = await attempt(() => api.updateProfile(values), { success: 'Profile updated' });
                        if (res) refresh();
                      }}
                    >
                      <Form.Item name="name" label="Full name" rules={[{ required: true, message: 'Name is required' }]}>
                        <Input />
                      </Form.Item>
                      <Form.Item label="Email">
                        <Input value={user.email} disabled suffix={user.emailVerified ? <Tag color="green">Verified</Tag> : <Tag color="orange">Unverified</Tag>} />
                      </Form.Item>
                      <Row gutter={12}>
                        <Col span={12}>
                          <Form.Item name="phone" label="Phone">
                            <Input placeholder="+84…" />
                          </Form.Item>
                        </Col>
                        <Col span={12}>
                          <Form.Item name="country" label="Country">
                            <Input placeholder="VN" />
                          </Form.Item>
                        </Col>
                      </Row>
                      <Button type="primary" htmlType="submit">
                        Save changes
                      </Button>
                    </Form>
                  </Card>
                </Col>
                <Col xs={24} lg={10}>
                  <Card title="Account summary">
                    <Descriptions column={1} size="small">
                      <Descriptions.Item label="Role">{label(user.role)}</Descriptions.Item>
                      <Descriptions.Item label="Status">
                        <StatusTag status={user.status} />
                      </Descriptions.Item>
                      <Descriptions.Item label="KYC level">{user.kyc?.level || 0}</Descriptions.Item>
                      <Descriptions.Item label="Two-factor">{user.twoFactorEnabled ? 'Enabled' : 'Disabled'}</Descriptions.Item>
                      <Descriptions.Item label="Member since">{fmtDate(user.createdAt)}</Descriptions.Item>
                    </Descriptions>
                  </Card>
                  {referral && (
                    <Card className="mt-4" title="Referral">
                      <Paragraph className="paragraph-03">Invite a friend and you both earn 25 USDT.</Paragraph>
                      <Space.Compact className="w-full">
                        <Input readOnly value={referral.link} />
                        <Button
                          icon={<CopyOutlined />}
                          onClick={() => {
                            navigator.clipboard?.writeText(referral.link);
                            message.success('Referral link copied');
                          }}
                        />
                      </Space.Compact>
                    </Card>
                  )}
                </Col>
              </Row>
            ),
          },
          {
            key: 'security',
            label: 'Security',
            children: <SecurityTab user={user} refresh={refresh} />,
          },
          {
            key: 'notifications',
            label: 'Notification preferences',
            children: (
              <Card title="Choose what reaches you">
                <Form
                  layout="vertical"
                  initialValues={user.notificationPrefs}
                  onFinish={async (values) => {
                    const res = await attempt(() => api.updatePreferences({ notificationPrefs: values }), { success: 'Preferences saved' });
                    if (res) refresh();
                  }}
                >
                  <Row gutter={[16, 8]}>
                    {[
                      ['priceAlerts', 'Price alerts'],
                      ['orderFills', 'Order fills'],
                      ['deposits', 'Deposits and withdrawals'],
                      ['promotions', 'Promotions and offers'],
                      ['security', 'Security events'],
                    ].map(([key, text]) => (
                      <Col xs={24} md={12} key={key}>
                        <Form.Item name={key} valuePropName="checked" className="mb-2">
                          <Switch />
                        </Form.Item>
                        <span className="paragraph-03 -mt-8 ml-14 block">{text}</span>
                      </Col>
                    ))}
                  </Row>
                  <Form.Item name="channel" label="Delivery channel" className="mt-4 max-w-xs">
                    <Select options={[{ value: 'email', label: 'Email' }, { value: 'push', label: 'Push' }, { value: 'both', label: 'Email and push' }]} />
                  </Form.Item>
                  <Button type="primary" htmlType="submit">
                    Save preferences
                  </Button>
                </Form>
              </Card>
            ),
          },
          {
            key: 'currency',
            label: 'Currency preferences',
            children: (
              <Card title="Display settings">
                <Form
                  layout="vertical"
                  className="max-w-md"
                  initialValues={user.currencyPrefs}
                  onFinish={async (values) => {
                    const res = await attempt(() => api.updatePreferences({ currencyPrefs: values }), { success: 'Preferences saved' });
                    if (res) {
                      setMode(values.theme);
                      refresh();
                    }
                  }}
                >
                  <Form.Item name="fiat" label="Display currency">
                    <Select options={['USD', 'VND', 'EUR', 'SGD', 'INR'].map((c) => ({ value: c, label: c }))} />
                  </Form.Item>
                  <Form.Item name="language" label="Language">
                    <Select options={[{ value: 'en', label: 'English' }, { value: 'vi', label: 'Tiếng Việt' }]} />
                  </Form.Item>
                  <Form.Item name="theme" label="Theme">
                    <Select options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} />
                  </Form.Item>
                  <Button type="primary" htmlType="submit">
                    Save
                  </Button>
                </Form>
              </Card>
            ),
          },
          {
            key: 'kyc',
            label: 'KYC verification',
            children: <KycTab user={user} refresh={refresh} />,
          },
          {
            key: 'api',
            label: 'API management',
            children: (
              <Card
                title="API keys"
                extra={
                  <Button type="primary" icon={<PlusOutlined />} onClick={() => setKeyModal(true)}>
                    Create key
                  </Button>
                }
              >
                <Table
                  rowKey="_id"
                  dataSource={apiKeys}
                  pagination={false}
                  locale={{ emptyText: 'No API keys yet' }}
                  columns={[
                    { title: 'Label', dataIndex: 'label', render: (v) => <Space><KeyOutlined />{v}</Space> },
                    { title: 'Key', dataIndex: 'key', render: (v) => <span className="caption num">{v.slice(0, 14)}…</span> },
                    { title: 'Permissions', dataIndex: 'permissions', render: (v) => v.map((p) => <Tag key={p}>{p}</Tag>) },
                    { title: 'Created', dataIndex: 'createdAt', responsive: ['md'], render: (v) => <span className="caption">{fmtDate(v)}</span> },
                    { title: 'Status', dataIndex: 'status', render: (s) => <StatusTag status={s} /> },
                    {
                      title: '',
                      key: 'x',
                      align: 'right',
                      render: (_, r) =>
                        r.status === 'active' && (
                          <Popconfirm
                            title="Revoke this key?"
                            description="Any integration using it will stop working immediately."
                            onConfirm={async () => {
                              await attempt(() => api.revokeApiKey(r._id), { success: 'Key revoked' });
                              loadKeys();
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
            ),
          },
        ]}
      />

      <Modal open={keyModal} title="Create an API key" onCancel={() => setKeyModal(false)} footer={null} destroyOnHidden>
        <Form
          layout="vertical"
          className="mt-4"
          requiredMark={false}
          initialValues={{ permissions: ['read'] }}
          onFinish={async (values) => {
            const res = await attempt(() => api.createApiKey(values));
            if (res) {
              setNewKey(res.data);
              setKeyModal(false);
              loadKeys();
            }
          }}
        >
          <Form.Item name="label" label="Label" rules={[{ required: true, message: 'Give the key a name' }]}>
            <Input placeholder="Trading bot" />
          </Form.Item>
          <Form.Item name="permissions" label="Permissions">
            <Select mode="multiple" options={['read', 'trade', 'withdraw'].map((p) => ({ value: p, label: label(p) }))} />
          </Form.Item>
          <Button type="primary" htmlType="submit" block>
            Create key
          </Button>
        </Form>
      </Modal>

      <Modal open={!!newKey} title="Save your secret now" onCancel={() => setNewKey(null)} footer={<Button onClick={() => setNewKey(null)}>Done</Button>}>
        <Alert type="warning" showIcon className="mb-3" title="This secret is shown once and cannot be recovered." />
        <Descriptions column={1} size="small" bordered>
          <Descriptions.Item label="Key">
            <span className="num caption">{newKey?.key}</span>
          </Descriptions.Item>
          <Descriptions.Item label="Secret">
            <span className="num caption">{newKey?.secret}</span>
          </Descriptions.Item>
        </Descriptions>
      </Modal>
    </div>
  );
}

function SecurityTab({ user, refresh }) {
  const [security, setSecurity] = useState({ loginHistory: user.loginHistory || [] });

  return (
    <Row gutter={[16, 16]}>
      <Col xs={24} lg={12}>
        <Card title="Change password">
          <Form
            layout="vertical"
            requiredMark={false}
            onFinish={async (values, form) => {
              await attempt(() => api.changePassword(values), { success: 'Password updated' });
            }}
          >
            <Form.Item name="currentPassword" label="Current password" rules={[{ required: true, message: 'Required' }]}>
              <Input.Password />
            </Form.Item>
            <Form.Item name="newPassword" label="New password" rules={[{ required: true, min: 8, message: 'Use at least 8 characters' }]}>
              <Input.Password />
            </Form.Item>
            <Form.Item
              name="confirmPassword"
              label="Confirm new password"
              dependencies={['newPassword']}
              rules={[
                { required: true, message: 'Confirm the password' },
                ({ getFieldValue }) => ({
                  validator: (_, v) => (!v || getFieldValue('newPassword') === v ? Promise.resolve() : Promise.reject(new Error('Passwords do not match'))),
                }),
              ]}
            >
              <Input.Password />
            </Form.Item>
            <Button type="primary" htmlType="submit">
              Update password
            </Button>
          </Form>
        </Card>
      </Col>
      <Col xs={24} lg={12}>
        <Card title="Protection">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <div className="heading-06">Two-factor authentication</div>
              <Text type="secondary" className="caption">
                Require a second factor for withdrawals and API changes
              </Text>
            </div>
            <Switch
              checked={user.twoFactorEnabled}
              onChange={async (checked) => {
                const res = await attempt(() => api.updateSecurity({ twoFactorEnabled: checked }), { success: checked ? '2FA enabled' : '2FA disabled' });
                if (res) {
                  setSecurity(res.data);
                  refresh();
                }
              }}
            />
          </div>
          <Form
            layout="vertical"
            initialValues={{ antiPhishingCode: user.antiPhishingCode }}
            onFinish={async (values) => {
              const res = await attempt(() => api.updateSecurity(values), { success: 'Anti-phishing code saved' });
              if (res) refresh();
            }}
          >
            <Form.Item name="antiPhishingCode" label="Anti-phishing code" extra="Shown in every genuine email we send you">
              <Input placeholder="PLANET" maxLength={16} />
            </Form.Item>
            <Button htmlType="submit" icon={<SafetyCertificateOutlined />}>
              Save code
            </Button>
          </Form>
        </Card>
        <Card className="mt-4" title="Recent logins">
          <DataList
            dataSource={security.loginHistory || []}
            empty="No login history yet"
            renderItem={(l) => (
              <ListRow
                title={<span className="num">{l.ip || 'unknown ip'}</span>}
                description={`${fmtDate(l.at)} · ${String(l.agent || '').slice(0, 48)}`}
              />
            )}
          />
        </Card>
      </Col>
    </Row>
  );
}

function KycTab({ user, refresh }) {
  const kyc = user.kyc || {};
  const statusMap = {
    approved: { type: 'success', text: 'Your identity is verified. Withdrawal limits are lifted.' },
    pending: { type: 'info', text: 'Your documents are under review. This usually takes a few hours.' },
    rejected: { type: 'error', text: kyc.rejectionReason || 'Your submission was rejected. Please try again.' },
    unverified: { type: 'warning', text: 'Verify your identity to withdraw more than 1,000 USDT.' },
  };
  const state = statusMap[kyc.status || 'unverified'];

  return (
    <Row gutter={[16, 16]}>
      <Col xs={24} lg={14}>
        <Card title="Identity verification">
          <Alert className="mb-4" type={state.type} showIcon title={`Status: ${label(kyc.status || 'unverified')}`} description={state.text} />
          {kyc.status === 'approved' || kyc.status === 'pending' ? (
            <Descriptions column={1} size="small" bordered>
              <Descriptions.Item label="Legal name">{kyc.fullLegalName || '—'}</Descriptions.Item>
              <Descriptions.Item label="Document">{label(kyc.documentType) || '—'}</Descriptions.Item>
              <Descriptions.Item label="Submitted">{fmtDate(kyc.submittedAt)}</Descriptions.Item>
              <Descriptions.Item label="Level">{kyc.level || 0}</Descriptions.Item>
            </Descriptions>
          ) : (
            <Form
              layout="vertical"
              requiredMark={false}
              onFinish={async (values) => {
                const res = await attempt(() => api.submitKyc(values), { success: 'Verification submitted' });
                if (res) refresh();
              }}
            >
              <Form.Item name="fullLegalName" label="Full legal name" rules={[{ required: true, message: 'Required' }]}>
                <Input placeholder="As printed on your document" />
              </Form.Item>
              <Row gutter={12}>
                <Col span={12}>
                  <Form.Item name="documentType" label="Document type" rules={[{ required: true, message: 'Required' }]}>
                    <Select options={[{ value: 'passport', label: 'Passport' }, { value: 'id_card', label: 'National ID' }, { value: 'driver_license', label: "Driver's licence" }]} />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item name="documentNumber" label="Document number" rules={[{ required: true, message: 'Required' }]}>
                    <Input />
                  </Form.Item>
                </Col>
              </Row>
              <Form.Item name="dateOfBirth" label="Date of birth">
                <Input placeholder="YYYY-MM-DD" />
              </Form.Item>
              <Button type="primary" htmlType="submit">
                Submit for review
              </Button>
            </Form>
          )}
        </Card>
      </Col>
      <Col xs={24} lg={10}>
        <Card title="Verification levels">
          <DataList
            dataSource={[
              { level: 0, title: 'Unverified', limit: 'Withdraw up to 1,000 USDT' },
              { level: 1, title: 'Email verified', limit: 'Trading enabled' },
              { level: 2, title: 'Identity verified', limit: 'Unlimited withdrawals' },
            ]}
            renderItem={(l) => (
              <ListRow
                title={l.title}
                description={l.limit}
                extra={(kyc.level || 0) >= l.level ? <Tag color="green">Reached</Tag> : <Tag>Locked</Tag>}
              />
            )}
          />
        </Card>
      </Col>
    </Row>
  );
}
