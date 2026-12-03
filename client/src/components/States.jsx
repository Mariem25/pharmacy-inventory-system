// The three states every list has (DESIGN.md): loading, empty, error.
// DataTable puts them together so no table can forget one.
import { CircleAlert, Inbox } from 'lucide-react';
import { Button } from './ui';
import { Illustration } from './Illustrations';
import { t } from '../i18n';

// What failed, and a "Try again" button. Never a blank page.
export function ErrorState({ error, onRetry, boxed = true }) {
  return (
    <div className={`state ${boxed ? 'state-boxed' : ''}`} role="alert">
      <CircleAlert size={20} aria-hidden="true" />
      <p>{error?.message || t('Something went wrong.')}</p>
      {onRetry && <Button onClick={onRetry}>{t('Try again')}</Button>}
    </div>
  );
}

// One sentence saying what would be here, and optionally the action to create it.
// illustration="cart" (storefront pages only) shows a small drawing instead of
// the icon; see components/Illustrations.jsx.
export function EmptyState({ message, action, boxed = true, illustration }) {
  return (
    <div className={`state ${boxed ? 'state-boxed' : ''} ${illustration ? 'state-illustrated' : ''}`}>
      {illustration ? <Illustration name={illustration} /> : <Inbox size={20} aria-hidden="true" />}
      <p>{message}</p>
      {action}
    </div>
  );
}

// Gray placeholder blocks while a page that is not a table loads.
export function SkeletonBlocks({ count = 3 }) {
  return (
    <div className="stack" aria-busy="true" aria-label={t('Loading')}>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="skeleton-block" />
      ))}
    </div>
  );
}

// A table with its loading, empty and error states built in.
//
//   <DataTable
//     columns={[{ label: 'Product' }, { label: 'Price', num: true }]}
//     loading={loading} error={error} onRetry={reload}
//     isEmpty={rows.length === 0}
//     emptyMessage="No suppliers yet." emptyAction={<Button>Add supplier</Button>}
//   >
//     {rows.map((row) => <tr key={row.id}>...</tr>)}
//   </DataTable>
export function DataTable({ columns, loading, error, onRetry, isEmpty, emptyMessage, emptyAction, skeletonRows = 6, children }) {
  if (error) return <ErrorState error={error} onRetry={onRetry} />;
  if (!loading && isEmpty) return <EmptyState message={emptyMessage} action={emptyAction} />;

  return (
    <div className="table-wrap">
      <table className="table" aria-busy={loading ? 'true' : undefined}>
        <thead>
          <tr>
            {columns.map((column, index) => (
              <th key={column.label || index} className={column.num ? 'num' : undefined} style={{ width: column.width }}>
                {column.header || t(column.label)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading
            ? // Skeleton rows at the table's row height, not a full-page spinner.
              Array.from({ length: skeletonRows }, (_, rowIndex) => (
                <tr key={rowIndex} className="skeleton-row">
                  {columns.map((column, columnIndex) => (
                    <td key={columnIndex}>
                      <span className="skeleton" style={{ width: columnIndex === 0 ? '70%' : '50%' }} />
                    </td>
                  ))}
                </tr>
              ))
            : children}
        </tbody>
      </table>
    </div>
  );
}
