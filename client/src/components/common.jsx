import { Avatar, Card, Empty, Segmented, Space, Statistic, Tag, Typography } from 'antd';
import { ArrowDownOutlined, ArrowUpOutlined } from '@ant-design/icons';
import { assetColor, fmtPct, label, statusColor } from '../format';

const { Title, Text } = Typography;

export function PageHeader({ title, subtitle, extra }) {
  return (
    <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
      <div>
        <Title level={3} style={{ margin: 0 }}>
          {title}
        </Title>
        {subtitle && (
          <Text type="secondary" className="paragraph-03">
            {subtitle}
          </Text>
        )}
      </div>
      {extra && <Space wrap>{extra}</Space>}
    </div>
  );
}

export function CoinAvatar({ symbol, size = 28 }) {
  return (
    <Avatar
      size={size}
      style={{ background: assetColor(symbol), color: '#fff', fontWeight: 700, fontSize: size * 0.38 }}
    >
      {String(symbol || '?').slice(0, symbol?.length > 3 ? 4 : 3)}
    </Avatar>
  );
}

export function Delta({ value, suffix = '%', showIcon = true }) {
  const v = Number(value) || 0;
  const up = v >= 0;
  return (
    <span className={`num font-semibold ${up ? 'up' : 'down'}`}>
      {showIcon && (up ? <ArrowUpOutlined /> : <ArrowDownOutlined />)} {suffix === '%' ? fmtPct(v) : `${v}`}
    </span>
  );
}

export function StatCard({ title, value, prefix, suffix, delta, precision = 2, loading, hint }) {
  return (
    <Card size="small" loading={loading} className="shadow-xs">
      <Statistic
        title={<span className="caption">{title}</span>}
        value={value}
        precision={precision}
        prefix={prefix}
        suffix={suffix}
      />
      <div className="mt-1 flex items-center gap-2">
        {delta !== undefined && delta !== null && <Delta value={delta} />}
        {hint && <Text type="secondary" className="caption">{hint}</Text>}
      </div>
    </Card>
  );
}

export const StatusTag = ({ status }) => <Tag color={statusColor(status)}>{label(status)}</Tag>;

export const SideTag = ({ side }) => (
  <Tag color={side === 'buy' ? 'success' : 'error'} style={{ fontWeight: 600 }}>
    {String(side || '').toUpperCase()}
  </Tag>
);

export function IntervalPicker({ value, onChange }) {
  return (
    <Segmented
      size="small"
      value={value}
      onChange={onChange}
      options={['1m', '5m', '15m', '1h', '4h', '1d']}
    />
  );
}

export const Nothing = ({ text = 'Nothing here yet' }) => (
  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={<Text type="secondary">{text}</Text>} />
);

/**
 * Lightweight vertical list. Replaces antd's deprecated List while keeping
 * the same title / description / trailing-content shape.
 */
export function DataList({ dataSource = [], renderItem, empty = 'Nothing here yet' }) {
  if (!dataSource.length) return <Nothing text={empty} />;
  return (
    <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
      {dataSource.map((item, index) => (
        <div key={item._id || item.id || index}>{renderItem(item, index)}</div>
      ))}
    </div>
  );
}

export function ListRow({ title, description, extra, onClick, active }) {
  const Tag_ = onClick ? 'button' : 'div';
  return (
    <Tag_
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`flex w-full items-center justify-between gap-3 border-none bg-transparent px-1 py-3 text-left ${
        onClick ? 'cursor-pointer hover:bg-primary-600/5' : ''
      } ${active ? 'bg-primary-600/5' : ''}`}
    >
      <div className="min-w-0 flex-1">
        <div className="heading-06 truncate">{title}</div>
        {description && <div className="caption opacity-70">{description}</div>}
      </div>
      {extra && <div className="shrink-0">{extra}</div>}
    </Tag_>
  );
}
