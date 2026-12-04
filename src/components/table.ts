// ============================================================
// 可重用資料表格元件
// ============================================================
import { escapeHtml } from '../utils/format';

export interface ColumnDef<T> {
  key: string;
  label: string;
  render?: (row: T) => string;
  width?: string;
}

export interface TableOptions<T> {
  columns: ColumnDef<T>[];
  rows: T[];
  emptyText?: string;
  rowActions?: (row: T) => string; // returns HTML for action buttons, with data-* attrs
}

export function renderTable<T extends Record<string, unknown>>(opts: TableOptions<T>): string {
  const { columns, rows, emptyText = '尚無資料', rowActions } = opts;

  if (rows.length === 0) {
    return `<div class="empty-state">${escapeHtml(emptyText)}</div>`;
  }

  const headCells = columns
    .map((c) => `<th style="${c.width ? `width:${c.width}` : ''}">${escapeHtml(c.label)}</th>`)
    .join('');
  const actionHead = rowActions ? '<th class="col-actions">操作</th>' : '';

  const bodyRows = rows
    .map((row) => {
      const cells = columns
        .map((c) => {
          const val = c.render ? c.render(row) : escapeHtml(String(row[c.key] ?? ''));
          return `<td>${val}</td>`;
        })
        .join('');
      const actionCell = rowActions ? `<td class="col-actions">${rowActions(row)}</td>` : '';
      return `<tr data-row-id="${escapeHtml(String(row['id'] ?? ''))}">${cells}${actionCell}</tr>`;
    })
    .join('');

  return `
    <div class="table-scroll">
      <table class="data-table">
        <thead><tr>${headCells}${actionHead}</tr></thead>
        <tbody>${bodyRows}</tbody>
      </table>
    </div>
  `;
}
