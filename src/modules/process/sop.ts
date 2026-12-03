// ============================================================
// 模組 1b: SOP 管理 (機種/作業站/工序/版本, 可調整工序順序)
// ============================================================
import type { SopDocument, SopStep } from '../../types';
import { dbGetAll, dbPut, dbDelete, dbGet } from '../../db';
import { genId } from '../../utils/id';
import { nowIso, formatDateTime, escapeHtml } from '../../utils/format';
import { renderTable } from '../../components/table';
import { renderShell, bindShellEvents, setPageTitle } from '../../components/layout';

export async function mountSopPage(root: HTMLElement): Promise<void> {
  const sops = await dbGetAll<SopDocument>('sopDocuments');
  root.innerHTML = renderShell(renderSopListView(sops));
  bindShellEvents(root);
  setPageTitle(root, '製程作業 - SOP 管理');
  bindSopListEvents(root);
}

function renderSopListView(sops: SopDocument[]): string {
  const rows = sops.map((s) => ({
    id: s.id,
    modelName: s.modelName,
    version: s.version,
    stepCount: s.steps.length,
    updatedAt: formatDateTime(s.updatedAt),
  }));

  return `
    <div class="toolbar">
      <button class="btn btn-primary" id="btn-new-sop">+ 新增 SOP</button>
    </div>
    <div class="card">
      <div class="card-title">SOP 清單</div>
      ${renderTable({
        columns: [
          { key: 'modelName', label: '機種名稱' },
          { key: 'version', label: '版本' },
          { key: 'stepCount', label: '工序數' },
          { key: 'updatedAt', label: '最後更新' },
        ],
        rows,
        emptyText: '尚無 SOP 資料',
        rowActions: (row) => `
          <button class="btn btn-sm" data-action="edit" data-id="${row.id}">編輯 / 排序</button>
          <button class="btn btn-sm btn-danger" data-action="delete" data-id="${row.id}">刪除</button>
        `,
      })}
    </div>
  `;
}

function bindSopListEvents(root: HTMLElement): void {
  root.querySelector('#btn-new-sop')?.addEventListener('click', () => openSopEditor(root));
  root.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id!;
      if (btn.dataset.action === 'edit') return openSopEditor(root, id);
      if (btn.dataset.action === 'delete') {
        if (confirm('確定要刪除此 SOP 嗎？')) {
          await dbDelete('sopDocuments', id);
          mountSopPage(root);
        }
      }
    });
  });
}

function newSop(): SopDocument {
  return { id: genId(), modelName: '', version: 'V1', steps: [], createdAt: nowIso(), updatedAt: nowIso() };
}

async function openSopEditor(root: HTMLElement, sopId?: string): Promise<void> {
  const sop: SopDocument = sopId ? (await dbGet<SopDocument>('sopDocuments', sopId)) || newSop() : newSop();
  let steps = [...sop.steps].sort((a, b) => a.order - b.order);

  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-box modal-wide">
      <div class="modal-header">
        <div class="modal-title">${sopId ? '編輯 SOP' : '新增 SOP'}</div>
        <button class="modal-close" id="sop-close">&times;</button>
      </div>
      <div class="field-row">
        <div class="field"><label>機種名稱</label><input id="f-model" value="${escapeHtml(sop.modelName)}" /></div>
        <div class="field"><label>版本</label><input id="f-version" value="${escapeHtml(sop.version)}" /></div>
      </div>
      <div class="toolbar">
        <button class="btn btn-sm" id="btn-add-step">+ 新增工序</button>
        <div class="hint-text">拖曳 ☰ 圖示可調整工序順序</div>
      </div>
      <div id="steps-list"></div>
      <div class="modal-footer">
        <button class="btn" id="sop-cancel">取消</button>
        <button class="btn btn-primary" id="sop-save">儲存</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  let dragSrcIndex: number | null = null;

  function renderSteps() {
    const container = modal.querySelector('#steps-list')!;
    if (steps.length === 0) {
      container.innerHTML = '<div class="empty-state">尚無工序，請新增</div>';
      return;
    }
    container.innerHTML = `
      <div class="table-scroll">
        <table class="data-table">
          <thead><tr><th style="width:30px;"></th><th>順序</th><th>作業站</th><th>工序</th><th>標準工時(秒)</th><th>說明</th><th class="col-actions">操作</th></tr></thead>
          <tbody>
            ${steps
              .map(
                (s, idx) => `
              <tr class="sortable-row" draggable="true" data-idx="${idx}">
                <td><span class="drag-handle">☰</span></td>
                <td>${idx + 1}</td>
                <td>${escapeHtml(s.station)}</td>
                <td>${escapeHtml(s.process)}</td>
                <td>${escapeHtml(String(s.standardTimeSec ?? '-'))}</td>
                <td>${escapeHtml(s.description || '')}</td>
                <td class="col-actions">
                  <button class="btn btn-sm" data-edit-step="${s.id}">編輯</button>
                  <button class="btn btn-sm btn-danger" data-del-step="${s.id}">刪除</button>
                </td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    container.querySelectorAll<HTMLTableRowElement>('.sortable-row').forEach((row) => {
      row.addEventListener('dragstart', () => {
        dragSrcIndex = Number(row.dataset.idx);
        row.classList.add('dragging');
      });
      row.addEventListener('dragend', () => row.classList.remove('dragging'));
      row.addEventListener('dragover', (e) => e.preventDefault());
      row.addEventListener('drop', (e) => {
        e.preventDefault();
        const targetIdx = Number(row.dataset.idx);
        if (dragSrcIndex === null || dragSrcIndex === targetIdx) return;
        const [moved] = steps.splice(dragSrcIndex, 1);
        steps.splice(targetIdx, 0, moved);
        steps.forEach((s, i) => (s.order = i + 1));
        dragSrcIndex = null;
        renderSteps();
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-edit-step]').forEach((btn) => {
      btn.addEventListener('click', () => openStepEditor(btn.dataset.editStep!));
    });
    container.querySelectorAll<HTMLButtonElement>('[data-del-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        steps = steps.filter((s) => s.id !== btn.dataset.delStep);
        steps.forEach((s, i) => (s.order = i + 1));
        renderSteps();
      });
    });
  }

  function openStepEditor(stepId?: string) {
    const existing = steps.find((s) => s.id === stepId);
    const step: SopStep = existing || {
      id: genId(),
      order: steps.length + 1,
      station: '',
      process: '',
      description: '',
      standardTimeSec: 0,
    };
    const stepModal = document.createElement('div');
    stepModal.className = 'modal-backdrop';
    stepModal.innerHTML = `
      <div class="modal-box">
        <div class="modal-header">
          <div class="modal-title">${existing ? '編輯工序' : '新增工序'}</div>
          <button class="modal-close" id="step-close">&times;</button>
        </div>
        <div class="field-row">
          <div class="field"><label>作業站</label><input id="s-station" value="${escapeHtml(step.station)}" /></div>
          <div class="field"><label>工序</label><input id="s-process" value="${escapeHtml(step.process)}" /></div>
        </div>
        <div class="field"><label>標準工時 (秒)</label><input id="s-time" type="number" value="${step.standardTimeSec ?? 0}" /></div>
        <div class="field"><label>說明</label><textarea id="s-desc" rows="3">${escapeHtml(step.description || '')}</textarea></div>
        <div class="modal-footer">
          <button class="btn" id="step-cancel">取消</button>
          <button class="btn btn-primary" id="step-save">儲存</button>
        </div>
      </div>
    `;
    document.body.appendChild(stepModal);
    const close = () => stepModal.remove();
    stepModal.querySelector('#step-close')?.addEventListener('click', close);
    stepModal.querySelector('#step-cancel')?.addEventListener('click', close);
    stepModal.querySelector('#step-save')?.addEventListener('click', () => {
      const updated: SopStep = {
        ...step,
        station: (stepModal.querySelector('#s-station') as HTMLInputElement).value,
        process: (stepModal.querySelector('#s-process') as HTMLInputElement).value,
        standardTimeSec: Number((stepModal.querySelector('#s-time') as HTMLInputElement).value) || 0,
        description: (stepModal.querySelector('#s-desc') as HTMLTextAreaElement).value,
      };
      if (existing) {
        steps = steps.map((s) => (s.id === step.id ? updated : s));
      } else {
        steps.push(updated);
      }
      close();
      renderSteps();
    });
  }

  renderSteps();
  const close = () => modal.remove();
  modal.querySelector('#sop-close')?.addEventListener('click', close);
  modal.querySelector('#sop-cancel')?.addEventListener('click', close);
  modal.querySelector('#btn-add-step')?.addEventListener('click', () => openStepEditor());
  modal.querySelector('#sop-save')?.addEventListener('click', async () => {
    const updatedSop: SopDocument = {
      ...sop,
      modelName: (modal.querySelector('#f-model') as HTMLInputElement).value,
      version: (modal.querySelector('#f-version') as HTMLInputElement).value,
      steps,
      updatedAt: nowIso(),
    };
    await dbPut('sopDocuments', updatedSop);
    close();
    mountSopPage(root);
  });
}
