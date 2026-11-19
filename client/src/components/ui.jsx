// Small building blocks used on every page: Button, Badge, Alert,
// PageHeader, SearchInput, Pagination. Their look is in styles/components.css.
import { Link } from 'react-router-dom';
import { Search, CircleAlert, Info, CircleCheck, TriangleAlert } from 'lucide-react';
import { t } from '../i18n';

// <Button variant="primary" loading={saving}>Receive batch</Button>
// While `loading` is true the button shows a spinner and cannot be
// clicked, so the same sale or order cannot be submitted twice.
// With `to`, it renders a link that looks like a button.
export function Button({ variant = 'secondary', small, block, loading, disabled, icon: Icon, to, className: extraClass, children, ...rest }) {
  const className = ['btn', `btn-${variant}`, small && 'btn-small', block && 'btn-block', extraClass]
    .filter(Boolean)
    .join(' ');
  const content = (
    <>
      {loading ? <span className="spinner" aria-hidden="true" /> : Icon && <Icon size={16} aria-hidden="true" />}
      {children}
    </>
  );
  if (to) {
    return (
      <Link className={className} to={to} {...rest}>
        {content}
      </Link>
    );
  }
  return (
    <button type="button" className={className} disabled={disabled || loading} {...rest}>
      {content}
    </button>
  );
}

// <Badge color="orange">Low stock</Badge> — always text, never color alone.
export function Badge({ color = 'gray', children }) {
  return <span className={`badge badge-${color}`}>{children}</span>;
}

// The "Rx" badge on prescription-only products.
export const RxBadge = () => (
  <span className="badge badge-blue" title={t('Prescription required')}>
    Rx
  </span>
);

const ALERT_ICONS = { error: CircleAlert, warning: TriangleAlert, info: Info, success: CircleCheck };

// Inline message at the top of a page or form.
export function Alert({ type = 'info', children }) {
  const Icon = ALERT_ICONS[type];
  return (
    <div className={`alert alert-${type}`} role={type === 'error' ? 'alert' : 'status'}>
      <Icon size={16} aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

// Page title on the left, the page's one primary action on the right.
// breadcrumb: [{ label: 'Inventory', to: '/inventory' }, { label: 'Receive batch' }]
export function PageHeader({ title, breadcrumb, action, children }) {
  return (
    <header className="page-header">
      <div>
        {breadcrumb && (
          <nav className="breadcrumb" aria-label={t('Breadcrumb')}>
            {breadcrumb.map((crumb, index) => (
              <span key={crumb.label} className="row">
                {index > 0 && <span aria-hidden="true">/</span>}
                {crumb.to ? <Link to={crumb.to}>{crumb.label}</Link> : <span>{crumb.label}</span>}
              </span>
            ))}
          </nav>
        )}
        <h1>{title}</h1>
        {children}
      </div>
      {action}
    </header>
  );
}

export function SearchInput({ value, onChange, placeholder = t('Search'), label = t('Search'), className = '' }) {
  return (
    <div className={`input-with-icon ${className}`}>
      <Search size={16} aria-hidden="true" />
      <input
        className="input"
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={label}
      />
    </div>
  );
}

// "Showing 1–20 of 142" with Previous / Next. Hidden when everything fits on one page.
export function Pagination({ page, pageSize, total, onPage }) {
  if (total <= pageSize) return null;
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(total, page * pageSize);
  return (
    <div className="table-footer">
      <span>{t('Showing {first}–{last} of {total}', { first, last, total })}</span>
      <div className="row">
        <Button small disabled={page <= 1} onClick={() => onPage(page - 1)}>
          {t('Previous')}
        </Button>
        <Button small disabled={last >= total} onClick={() => onPage(page + 1)}>
          {t('Next')}
        </Button>
      </div>
    </div>
  );
}
