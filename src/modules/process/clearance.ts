// ============================================================
// 模組 1c: 上線點檢管制 (帶出 BOM/SOP 版本與比對/用料確認結果，品保確認)
// ============================================================
import type {
  LineClearance,
  BomDocument,
  SopDocument,
  BomComparisonResult,
  MaterialConfirmation,
} from '../../types';
import { dbGetAll, dbPut, dbDelete, dbGet } from '../../db';
import { genId } from '../../utils/id';
import { nowIso, formatDateTime, escapeHtml } from '../../utils/format';
import { renderTable } from '../../components/table';
import { renderShell, bindShellEvents, setPageTitle } from '../../components/layout';
import { getCurrentUserName } from '../../store';

export async function mountClearancePage(root: HTMLElement): Promise<void> {
  const clearances = await dbGetAll<LineClearance>('lineClearances');
  root.innerHTML = renderShell(renderClearanceListView(clearances));
  bindShellEvents(root);
  setPageTitle(root, '製程作業 - 上線點檢管制');
  bindClearanceListEvents(root);
}

function renderClearanceListView(items: LineClearance[]): string {
  const rows = items.map((c) => ({
    id: c.id,
    workOrderOrModel: c.workOrderOrModel,
    bomVersion: c.bomVersion || '-',
    sopVersion: c.sopVersion || '-',
    comparisonStatus: c.bomComparisonPassed === undefined ? '-' : c.bomComparisonPassed ? '<span class="badge badge-success">通過</span>' : '<span class="badge badge-danger">未通過</span>',
    materialStatus: c.materialConfirmationComplete ? '<span class="badge badge-success">已完成</span>' : '<span class="badge badge-warning">未完成</span>',
    allComplete: c.allItemsComplete ? '<span class="badge badge-success">是</span>' : '<span class="badge badge-neutral">否</span>',
    qaStatus: c.qaConfirmed
      ? `<span class="badge badge-success">已確認 (${escapeHtml(c.qaConfirmedBy || '')})</span>`
      : '<span class="badge badge-warning">待品保確認</span>',
    updatedAt: formatDateTime(c.updatedAt),
  }));

  return `
    <div class="toolbar">
      <button class="btn btn-primary" id="btn-new-clearance">+ 新增點檢項目</button>
    </div>
    <div class="card">
      <div class="card-title">上線點檢清單</div>
      ${renderTable({
        columns: [
          { key: 'workOrderOrModel', label: '工單/機種' },
          { key: 'bomVersion', label: 'BOM 版本' },
          { key: 'sopVersion', label: 'SOP 版本' },
          { key: 'comparisonStatus', label: 'BOM 比對結果', render: (r: any) => r.comparisonStatus },
          { key: 'materialStatus', label: '用料勾選確認', render: (r: any) => r.materialStatus },
          { key: 'allComplete', label: '皆完成及符合', render: (r: any) => r.allComplete },
          { key: 'qaStatus', label: '品保確認', render: (r: any) => r.qaStatus },
          { key: 'updatedAt', label: '更新時間' },
        ],
        rows,
        emptyText: '尚無點檢項目',
        rowActions: (row) => `
          <button class="btn btn-sm" data-action="edit" data-id="${row.id}">編輯</button>
          <button class="btn btn-sm btn-danger" data-action="delete" data-id="${row.id}">刪除</button>
        `,
      })}
    </div>
  `;
}

function bindClearanceListEvents(root: HTMLElement): void {
  root.querySelector('#btn-new-clearance')?.addEventListener('click', () => openClearanceEditor(root));
  root.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id!;
      if (btn.dataset.action === 'edit') return openClearanceEditor(root, id);
      if (btn.dataset.action === 'delete') {
        if (confirm('確定要刪除嗎？')) {
          await dbDelete('lineClearances', id);
          mountClearancePage(root);
        }
      }
    });
  });
}

function newClearance(): LineClearance {
  return {
    id: genId(),
    workOrderOrModel: '',
    allItemsComplete: false,
    qaConfirmed: false,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
}

async function openClearanceEditor(root: HTMLElement, clearanceId?: string): Promise<void> {
  const clearance: LineClearance = clearanceId
    ? (await dbGet<LineClearance>('lineClearances', clearanceId)) || newClearance()
    : newClearance();

  const [boms, sops, comparisons, confirmations] = await Promise.all([
    dbGetAll<BomDocument>('bomDocuments'),
    dbGetAll<SopDocument>('sopDocuments'),
    dbGetAll<BomComparisonResult>('bomComparisons'),
    dbGetAll<MaterialConfirmation>('materialConfirmations'),
  ]);

  const bomOptions = boms
    .map((b) => `<option value="${b.id}" ${clearance.bomId === b.id ? 'selected' : ''}>${escapeHtml(`${b.workOrderOrModel}_${b.masterPartNo}_${b.version}`)}</option>`)
    .join('');
  const sopOptions = sops
    .map((s) => `<option value="${s.id}" ${clearance.sopId === s.id ? 'selected' : ''}>${escapeHtml(`${s.modelName}_${s.version}`)}</option>`)
    .join('');

  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-box modal-wide">
      <div class="modal-header">
        <div class="modal-title">${clearanceId ? '編輯點檢項目' : '新增點檢項目'}</div>
        <button class="modal-close" id="lc-close">&times;</button>
      </div>
      <div class="field"><label>工單/機種名稱</label><input id="f-wo" value="${escapeHtml(clearance.workOrderOrModel)}" /></div>
      <div class="field-row">
        <div class="field"><label>對應 BOM</label><select id="f-bom"><option value="">(未選擇)</option>${bomOptions}</select></div>
        <div class="field"><label>對應 SOP</label><select id="f-sop"><option value="">(未選擇)</option>${sopOptions}</select></div>
      </div>
      <div id="derived-info" class="card" style="background:#f8fafc;"></div>
      <div class="checkbox-row" style="margin:12px 0;">
        <input type="checkbox" id="f-allcomplete" ${clearance.allItemsComplete ? 'checked' : ''} />
        <label style="margin:0;">所有項目皆已完成及符合</label>
      </div>
      <div class="field"><label>備註</label><textarea id="f-note" rows="2">${escapeHtml(clearance.note || '')}</textarea></div>
      <div class="card" style="background:#fffbeb; border-color:#fde68a;">
        <div class="card-title" style="font-size:13px;">品保確認</div>
        <div class="checkbox-row">
          <input type="checkbox" id="f-qa" ${clearance.qaConfirmed ? 'checked' : ''} />
          <label style="margin:0;">品保已確認通過上線</label>
        </div>
        <div class="hint-text" id="qa-meta">${clearance.qaConfirmed ? `確認人：${escapeHtml(clearance.qaConfirmedBy || '')}　確認時間：${formatDateTime(clearance.qaConfirmedAt)}` : '尚未確認'}</div>
      </div>
      <div class="modal-footer">
        <button class="btn" id="lc-cancel">取消</button>
        <button class="btn btn-primary" id="lc-save">儲存</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  function updateDerivedInfo() {
    const bomId = (modal.querySelector('#f-bom') as HTMLSelectElement).value;
    const sopId = (modal.querySelector('#f-sop') as HTMLSelectElement).value;
    const bom = boms.find((b) => b.id === bomId);
    const sop = sops.find((s) => s.id === sopId);
    const comparison = comparisons.filter((c) => c.baseBomId === bomId || c.compareBomId === bomId).sort((a, b) => b.comparedAt.localeCompare(a.comparedAt))[0];
    const confirmation = confirmations.find((c) => c.bomId === bomId);
    const matComplete = confirmation ? confirmation.items.every((i) => i.checked) : false;
    const comparisonPassed = comparison ? comparison.diffs.every((d) => d.status === 'same') : undefined;

    const infoBox = modal.querySelector('#derived-info')!;
    infoBox.innerHTML = `
      <div class="card-title" style="font-size:13px;">自動帶出資訊</div>
      <div class="field-row">
        <div><strong>BOM 版本：</strong>${escapeHtml(bom?.version || '-')}</div>
        <div><strong>SOP 版本：</strong>${escapeHtml(sop?.version || '-')}</div>
        <div><strong>BOM 比對結果：</strong>${comparisonPassed === undefined ? '尚無比對紀錄' : comparisonPassed ? '<span class="badge badge-success">無差異</span>' : '<span class="badge badge-warning">有差異</span>'}</div>
        <div><strong>上線用料勾選：</strong>${confirmation ? (matComplete ? '<span class="badge badge-success">已完成</span>' : '<span class="badge badge-warning">未全部完成</span>') : '尚未執行確認'}</div>
      </div>
    `;

    (modal as any)._derived = {
      bomId: bomId || undefined,
      bomVersion: bom?.version,
      sopId: sopId || undefined,
      sopVersion: sop?.version,
      bomComparisonResultId: comparison?.id,
      bomComparisonPassed: comparisonPassed,
      materialConfirmationId: confirmation?.id,
      materialConfirmationComplete: matComplete,
    };
  }

  updateDerivedInfo();
  modal.querySelector('#f-bom')?.addEventListener('change', updateDerivedInfo);
  modal.querySelector('#f-sop')?.addEventListener('change', updateDerivedInfo);

  const close = () => modal.remove();
  modal.querySelector('#lc-close')?.addEventListener('click', close);
  modal.querySelector('#lc-cancel')?.addEventListener('click', close);
  modal.querySelector('#lc-save')?.addEventListener('click', async () => {
    const derived = (modal as any)._derived || {};
    const qaChecked = (modal.querySelector('#f-qa') as HTMLInputElement).checked;
    const updated: LineClearance = {
      ...clearance,
      ...derived,
      workOrderOrModel: (modal.querySelector('#f-wo') as HTMLInputElement).value,
      allItemsComplete: (modal.querySelector('#f-allcomplete') as HTMLInputElement).checked,
      note: (modal.querySelector('#f-note') as HTMLTextAreaElement).value,
      qaConfirmed: qaChecked,
      qaConfirmedBy: qaChecked ? (clearance.qaConfirmedBy || getCurrentUserName() || '未具名') : undefined,
      qaConfirmedAt: qaChecked ? (clearance.qaConfirmedAt || nowIso()) : undefined,
      updatedAt: nowIso(),
    };
    await dbPut('lineClearances', updated);
    close();
    mountClearancePage(root);
  });
}
