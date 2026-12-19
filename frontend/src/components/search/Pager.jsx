import { PAGE_SIZE } from '../../lib/api';

export default function Pager({ page, total, loading, onPage }) {
  if (total <= PAGE_SIZE) return null;
  const pages = Math.ceil(total / PAGE_SIZE);
  return (
    <nav className="pager" aria-label="Results pages">
      <button type="button" className="button ghost small" disabled={loading || page === 1} onClick={() => onPage(page - 1)}>
        ← Previous
      </button>
      <span className="muted">Page {page} of {pages.toLocaleString('en-IN')}</span>
      <button type="button" className="button ghost small" disabled={loading || page >= pages} onClick={() => onPage(page + 1)}>
        Next →
      </button>
    </nav>
  );
}
