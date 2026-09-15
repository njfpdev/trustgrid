import { IconTrendUp, IconTrendDown, IconInbox } from './icons';

/* KPI stat card, optionally with a delta indicator and tinted icon chip. */
export function KpiCard({ label, value, icon: Icon, tone = 'primary', delta, deltaLabel }) {
  const toneColors = {
    primary: { bg: 'var(--color-primary-light)', fg: 'var(--color-primary)' },
    success: { bg: 'var(--color-success-light)', fg: 'var(--color-success)' },
    warning: { bg: 'var(--color-warning-light)', fg: 'var(--color-warning)' },
    danger: { bg: 'var(--color-danger-light)', fg: 'var(--color-danger)' },
    info: { bg: 'var(--color-info-light)', fg: 'var(--color-info)' },
  }[tone];

  let deltaClass = 'flat';
  if (typeof delta === 'number') deltaClass = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';

  return (
    <div className="kpi-card">
      <div className="kpi-top">
        <span className="kpi-label">{label}</span>
        {Icon && (
          <span className="kpi-icon" style={{ background: toneColors.bg, color: toneColors.fg }}>
            <Icon width={16} height={16} />
          </span>
        )}
      </div>
      <div className="kpi-value mono">{value}</div>
      {delta !== undefined && delta !== null && (
        <span className={`kpi-delta ${deltaClass}`}>
          {deltaClass === 'up' && <IconTrendUp width={13} height={13} />}
          {deltaClass === 'down' && <IconTrendDown width={13} height={13} />}
          {typeof delta === 'number' ? `${delta > 0 ? '+' : ''}${delta}%` : delta} {deltaLabel}
        </span>
      )}
    </div>
  );
}

/* Generic panel with title + optional description, wrapping arbitrary content. */
export function Card({ title, desc, right, children, style }) {
  return (
    <div className="card" style={style}>
      {(title || right) && (
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: desc ? 2 : 14 }}>
          <div>
            {title && <div className="card-title">{title}</div>}
          </div>
          {right}
        </div>
      )}
      {desc && <div className="card-desc">{desc}</div>}
      {children}
    </div>
  );
}

export function Badge({ tone = 'neutral', children }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function EmptyState({ icon: Icon = IconInbox, title, desc }) {
  return (
    <div className="empty-state">
      <Icon width={30} height={30} />
      {title && <div className="empty-state-title">{title}</div>}
      {desc && <div className="empty-state-desc">{desc}</div>}
    </div>
  );
}

export function Skeleton({ height = 16, width = '100%', style }) {
  return <div className="skeleton" style={{ height, width, ...style }} />;
}

export function ErrorBanner({ children }) {
  if (!children) return null;
  return <div className="alert danger">{children}</div>;
}
