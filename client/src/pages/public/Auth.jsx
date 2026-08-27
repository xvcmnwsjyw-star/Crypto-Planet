import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Alert, Button, Card, Checkbox, Form, Input, Radio, Result, Segmented, Steps, Typography, message } from 'antd';
import { LockOutlined, MailOutlined, ThunderboltOutlined, UserOutlined } from '@ant-design/icons';
import { api } from '../../api';
import { useAuth } from '../../store';

const { Title, Text, Paragraph } = Typography;

function AuthFrame({ title, subtitle, children, footer }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* left: brand panel, mirrors the V2 desktop auth screens */}
      <div className="hero-grid hidden flex-col justify-between border-r border-neutral-200 p-10 dark:border-neutral-800 lg:flex">
        <Link to="/" className="flex items-center gap-2 no-underline">
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-primary-600 text-white">
            <ThunderboltOutlined />
          </div>
          <span className="heading-04">Crypto Planet</span>
        </Link>
        <div>
          <Title level={2} className="display-02" style={{ marginBottom: 8 }}>
            Your market, always open
          </Title>
          <Paragraph type="secondary" className="paragraph-01" style={{ maxWidth: 420 }}>
            Spot trading, instant swaps, portfolio tracking and price alerts across every listed pair.
          </Paragraph>
          <div className="mt-6 space-y-2">
            {['Live prices streamed to every screen', 'Card, bank and UPI funding', 'Role-aware access for traders and viewers'].map((t) => (
              <div key={t} className="paragraph-03 flex items-center gap-2">
                <span className="text-primary-600">✓</span> {t}
              </div>
            ))}
          </div>
        </div>
        <Text type="secondary" className="caption">
          Module 4 project build — demo credentials are listed on the login form.
        </Text>
      </div>

      {/* right: form */}
      <div className="flex items-center justify-center p-5 sm:p-10">
        <div className="w-full max-w-md">
          <div className="mb-6 lg:hidden">
            <Link to="/" className="flex items-center gap-2 no-underline">
              <div className="grid h-8 w-8 place-items-center rounded-lg bg-primary-600 text-white">
                <ThunderboltOutlined />
              </div>
              <span className="heading-05">Crypto Planet</span>
            </Link>
          </div>
          <Title level={3} style={{ marginBottom: 4 }}>
            {title}
          </Title>
          {subtitle && (
            <Text type="secondary" className="paragraph-03">
              {subtitle}
            </Text>
          )}
          <div className="mt-6">{children}</div>
          {footer && <div className="mt-5 text-center paragraph-03">{footer}</div>}
        </div>
      </div>
    </div>
  );
}

/** 25/30_Login — TRD-LOG01 / VWR-LOG01 */
export function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [form] = Form.useForm();

  const onFinish = async (values) => {
    setLoading(true);
    setError(null);
    try {
      const res = await login(values.email, values.password);
      message.success(`Welcome back, ${res.user.name}`);
      navigate(res.user.role === 'admin' ? '/admin' : location.state?.from || '/market', { replace: true });
    } catch (err) {
      setError(err.friendlyMessage || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const demo = [
    { role: 'Admin', email: 'admin@cryptoplanet.io', password: 'Admin@12345' },
    { role: 'Trader', email: 'trader@cryptoplanet.io', password: 'Trader@12345' },
    { role: 'Viewer', email: 'viewer@cryptoplanet.io', password: 'Viewer@12345' },
  ];

  return (
    <AuthFrame
      title="Log in"
      subtitle="Use your email and password to access the exchange"
      footer={
        <>
          New to Crypto Planet? <Link to="/register">Create an account</Link>
        </>
      }
    >
      {error && <Alert type="error" showIcon title={error} className="mb-4" />}
      <Form form={form} layout="vertical" onFinish={onFinish} size="large" requiredMark={false}>
        <Form.Item
          name="email"
          label="Email"
          rules={[
            { required: true, message: 'Email is required' },
            { type: 'email', message: 'Enter a valid email' },
          ]}
        >
          <Input prefix={<MailOutlined />} placeholder="you@example.com" autoComplete="email" />
        </Form.Item>
        <Form.Item name="password" label="Password" rules={[{ required: true, message: 'Password is required' }]}>
          <Input.Password prefix={<LockOutlined />} placeholder="••••••••" autoComplete="current-password" />
        </Form.Item>
        <div className="mb-4 flex items-center justify-between">
          <Checkbox defaultChecked>Keep me signed in</Checkbox>
          <Link to="/forgot-password" className="paragraph-03">
            Forgot password?
          </Link>
        </div>
        <Button type="primary" htmlType="submit" block loading={loading}>
          Log in
        </Button>
      </Form>

      <Card size="small" className="mt-5" title={<span className="caption">Demo accounts</span>}>
        <div className="space-y-1">
          {demo.map((d) => (
            <button
              type="button"
              key={d.role}
              onClick={() => form.setFieldsValue({ email: d.email, password: d.password })}
              className="flex w-full cursor-pointer items-center justify-between rounded-md border-none bg-transparent px-1 py-1 text-left paragraph-03 hover:bg-primary-600/10"
            >
              <span className="font-semibold">{d.role}</span>
              <span className="num opacity-70">{d.email}</span>
            </button>
          ))}
        </div>
      </Card>
    </AuthFrame>
  );
}

/** 27/32_Register + 28/29/33_Confirm — TRD-REG01 / VWR-REG01 */
export function Register() {
  const navigate = useNavigate();
  const { signInWithToken } = useAuth();
  const [step, setStep] = useState(0);
  const [pending, setPending] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (values) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.register({
        name: values.name,
        email: values.email,
        password: values.password,
        confirmPassword: values.confirmPassword,
        role: values.role,
        acceptTerms: values.acceptTerms,
      });
      setPending({ email: values.email, code: res.data.verification.code });
      setStep(1);
    } catch (err) {
      setError(err.friendlyMessage || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  const confirm = async (values) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.verify({ email: pending.email, code: values.code });
      signInWithToken(res.data.token, res.data.user);
      setStep(2);
    } catch (err) {
      setError(err.friendlyMessage || 'Confirmation failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthFrame
      title="Create your account"
      subtitle="Trader accounts can buy, sell and swap. Viewer accounts follow the market."
      footer={
        <>
          Already registered? <Link to="/login">Log in</Link>
        </>
      }
    >
      <Steps
        size="small"
        current={step}
        className="mb-6"
        items={[{ title: 'Details' }, { title: 'Confirm' }, { title: 'Done' }]}
      />
      {error && <Alert type="error" showIcon title={error} className="mb-4" />}

      {step === 0 && (
        <Form layout="vertical" size="large" onFinish={submit} requiredMark={false} initialValues={{ role: 'trader' }}>
          <Form.Item name="role" label="Account type">
            <Radio.Group buttonStyle="solid" className="w-full">
              <Radio.Button value="trader" className="w-1/2 text-center">
                Trader
              </Radio.Button>
              <Radio.Button value="viewer" className="w-1/2 text-center">
                Viewer
              </Radio.Button>
            </Radio.Group>
          </Form.Item>
          <Form.Item name="name" label="Full name" rules={[{ required: true, message: 'Name is required' }, { min: 2, message: 'Name is too short' }]}>
            <Input prefix={<UserOutlined />} placeholder="Le Minh Tien" />
          </Form.Item>
          <Form.Item
            name="email"
            label="Email"
            rules={[
              { required: true, message: 'Email is required' },
              { type: 'email', message: 'Enter a valid email' },
            ]}
          >
            <Input prefix={<MailOutlined />} placeholder="you@example.com" />
          </Form.Item>
          <Form.Item
            name="password"
            label="Password"
            rules={[
              { required: true, message: 'Password is required' },
              { min: 8, message: 'Use at least 8 characters' },
            ]}
          >
            <Input.Password prefix={<LockOutlined />} placeholder="At least 8 characters" />
          </Form.Item>
          <Form.Item
            name="confirmPassword"
            label="Confirm password"
            dependencies={['password']}
            rules={[
              { required: true, message: 'Confirm your password' },
              ({ getFieldValue }) => ({
                validator: (_, value) =>
                  !value || getFieldValue('password') === value ? Promise.resolve() : Promise.reject(new Error('Passwords do not match')),
              }),
            ]}
          >
            <Input.Password prefix={<LockOutlined />} placeholder="Repeat your password" />
          </Form.Item>
          <Form.Item
            name="acceptTerms"
            valuePropName="checked"
            rules={[{ validator: (_, v) => (v ? Promise.resolve() : Promise.reject(new Error('You must accept the terms'))) }]}
          >
            <Checkbox>
              I agree to the <a href="#terms">terms of service</a> and risk disclosure
            </Checkbox>
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={loading}>
            Continue
          </Button>
        </Form>
      )}

      {step === 1 && (
        <Form layout="vertical" size="large" onFinish={confirm} requiredMark={false}>
          <Alert
            type="info"
            showIcon
            className="mb-4"
            title={`Confirmation code sent to ${pending?.email}`}
            description={
              <span className="paragraph-03">
                This build shows the code instead of sending email: <b className="num">{pending?.code}</b>
              </span>
            }
          />
          <Form.Item name="code" label="6-digit code" rules={[{ required: true, message: 'Enter the code' }, { len: 6, message: 'The code is 6 digits' }]}>
            <Input.OTP length={6} />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={loading}>
            Confirm email
          </Button>
          <Button
            type="link"
            block
            className="mt-2"
            onClick={async () => {
              const res = await api.resendCode({ email: pending.email });
              setPending({ ...pending, code: res.data.code });
              message.success('A new code was issued');
            }}
          >
            Resend code
          </Button>
        </Form>
      )}

      {step === 2 && (
        <Result
          status="success"
          title="Account ready"
          subTitle="Your email is confirmed and you are signed in."
          extra={
            <Button type="primary" onClick={() => navigate('/market')}>
              Go to market
            </Button>
          }
        />
      )}
    </AuthFrame>
  );
}

/** 26/31_Login_Password Recovery */
export function ForgotPassword() {
  const [stage, setStage] = useState('request');
  const [issued, setIssued] = useState(null);
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  const request = async (values) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.forgotPassword({ email: values.email });
      setEmail(values.email);
      setIssued(res.data.code);
      setStage('reset');
    } catch (err) {
      setError(err.friendlyMessage);
    } finally {
      setLoading(false);
    }
  };

  const reset = async (values) => {
    setLoading(true);
    setError(null);
    try {
      await api.resetPassword({ email, code: values.code, password: values.password });
      message.success('Password updated. Log in with your new password.');
      navigate('/login');
    } catch (err) {
      setError(err.friendlyMessage);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthFrame
      title="Password recovery"
      subtitle={stage === 'request' ? 'We will send a reset code to your email' : 'Enter the code and choose a new password'}
      footer={<Link to="/login">Back to login</Link>}
    >
      {error && <Alert type="error" showIcon title={error} className="mb-4" />}
      {stage === 'request' ? (
        <Form layout="vertical" size="large" onFinish={request} requiredMark={false}>
          <Form.Item name="email" label="Email" rules={[{ required: true, type: 'email', message: 'Enter a valid email' }]}>
            <Input prefix={<MailOutlined />} placeholder="you@example.com" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={loading}>
            Send reset code
          </Button>
        </Form>
      ) : (
        <Form layout="vertical" size="large" onFinish={reset} requiredMark={false}>
          {issued && <Alert type="info" showIcon className="mb-4" title={<span>Reset code: <b className="num">{issued}</b></span>} />}
          <Form.Item name="code" label="Reset code" rules={[{ required: true, message: 'Enter the code' }]}>
            <Input.OTP length={6} />
          </Form.Item>
          <Form.Item name="password" label="New password" rules={[{ required: true, min: 8, message: 'Use at least 8 characters' }]}>
            <Input.Password prefix={<LockOutlined />} />
          </Form.Item>
          <Form.Item
            name="confirm"
            label="Confirm new password"
            dependencies={['password']}
            rules={[
              { required: true, message: 'Confirm your password' },
              ({ getFieldValue }) => ({
                validator: (_, v) => (!v || getFieldValue('password') === v ? Promise.resolve() : Promise.reject(new Error('Passwords do not match'))),
              }),
            ]}
          >
            <Input.Password prefix={<LockOutlined />} />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={loading}>
            Update password
          </Button>
        </Form>
      )}
    </AuthFrame>
  );
}
