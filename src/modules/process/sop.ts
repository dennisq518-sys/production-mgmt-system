// ============================================================
// 模組 1b: SOP 管理 (機種/作業站/工序/版本, 可調整工序順序)
// ============================================================
import type { SopDocument, SopStep, SopSubStep } from '../../types';
import { dbGetAll, dbPut, dbDelete, dbGet } from '../../db';
import { genId } from '../../utils/id';
import { nowIso, formatDateTime, escapeHtml } from '../../utils/format';
import { renderTable } from '../../components/table';
import { renderShell, bindShellEvents, setPageTitle } from '../../components/layout';
import { compressImageFile, triggerImagePicker } from '../../utils/image';

const MAX_SUB_STEPS = 5;
const MAX_PHOTOS_PER_SUB_STEP = 2;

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
          <thead><tr><th style="width:30px;"></th><th>順序</th><th>作業站</th><th>工序</th><th>標準工時(秒)</th><th>說明</th><th>步驟數</th><th class="col-actions">操作</th></tr></thead>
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
                <td>${(s.subSteps || []).length} / 5</td>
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
      subSteps: [],
    };
    let subSteps: SopSubStep[] = (existing?.subSteps ? [...existing.subSteps] : []).sort((a, b) => a.order - b.order);
    const stepModal = document.createElement('div');
    stepModal.className = 'modal-backdrop';
    stepModal.innerHTML = `
      <div class="modal-box modal-wide">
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
        <div class="toolbar">
          <div class="card-title" style="margin:0;">作業步驟 (步驟1~步驟5，每步驟可貼1~2張照片並輸入說明文字)</div>
          <div class="toolbar-spacer"></div>
          <button class="btn btn-sm" id="btn-add-substep">+ 新增步驟</button>
        </div>
        <div id="substeps-list"></div>
        <div class="modal-footer">
          <button class="btn" id="step-cancel">取消</button>
          <button class="btn btn-primary" id="step-save">儲存</button>
        </div>
      </div>
    `;
    document.body.appendChild(stepModal);

    function renderSubSteps() {
      const container = stepModal.querySelector('#substeps-list')!;
      if (subSteps.length === 0) {
        container.innerHTML = '<div class="empty-state">尚無步驟，請新增 (最多 5 個步驟)</div>';
        return;
      }
      container.innerHTML = subSteps
        .map(
          (sub, idx) => `
        <div class="card" style="background:#f8fafc; margin-bottom:10px;" data-substep-card="${sub.id}">
          <div class="field-row" style="align-items:flex-start;">
            <div style="flex:0 0 auto; font-weight:700; padding-top:7px;">步驟 ${idx + 1}</div>
            <div class="field" style="flex:1;">
              <label>說明文字</label>
              <textarea data-substep-text="${sub.id}" rows="2">${escapeHtml(sub.text)}</textarea>
            </div>
            <button class="btn btn-sm btn-danger" data-del-substep="${sub.id}" style="margin-top:20px;">刪除步驟</button>
          </div>
          <div class="field">
            <label>照片 (最多 2 張)</label>
            <div style="display:flex; gap:8px; flex-wrap:wrap;" data-substep-photos="${sub.id}">
              ${sub.photoDataUrls
                .map(
                  (url, pIdx) => `
                <div style="position:relative;">
                  <img src="${url}" style="width:90px;height:90px;object-fit:cover;border-radius:6px;border:1px solid #dfe4ea;" />
                  <button data-del-photo="${sub.id}:${pIdx}" style="position:absolute;top:-6px;right:-6px;width:20px;height:20px;border-radius:50%;background:#dc2626;color:#fff;border:none;font-size:12px;line-height:1;">&times;</button>
                </div>
              `
                )
                .join('')}
              ${sub.photoDataUrls.length < MAX_PHOTOS_PER_SUB_STEP ? `<button class="btn btn-sm" data-add-photo="${sub.id}" style="width:90px;height:90px;">+ 新增照片</button>` : ''}
            </div>
          </div>
        </div>
      `
        )
        .join('');

      container.querySelectorAll<HTMLTextAreaElement>('[data-substep-text]').forEach((el) => {
        el.addEventListener('input', () => {
          const sub = subSteps.find((s) => s.id === el.dataset.substepText);
          if (sub) sub.text = el.value;
        });
      });
      container.querySelectorAll<HTMLButtonElement>('[data-del-substep]').forEach((btn) => {
        btn.addEventListener('click', () => {
          subSteps = subSteps.filter((s) => s.id !== btn.dataset.delSubstep);
          subSteps.forEach((s, i) => (s.order = i + 1));
          renderSubSteps();
        });
      });
      container.querySelectorAll<HTMLButtonElement>('[data-add-photo]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const subId = btn.dataset.addPhoto!;
          triggerImagePicker(async (file) => {
            try {
              const dataUrl = await compressImageFile(file);
              const sub = subSteps.find((s) => s.id === subId);
              if (sub && sub.photoDataUrls.length < MAX_PHOTOS_PER_SUB_STEP) {
                sub.photoDataUrls.push(dataUrl);
                renderSubSteps();
              }
            } catch (err) {
              alert('照片處理失敗：' + (err as Error).message);
            }
          });
        });
      });
      container.querySelectorAll<HTMLButtonElement>('[data-del-photo]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const [subId, photoIdxStr] = btn.dataset.delPhoto!.split(':');
          const sub = subSteps.find((s) => s.id === subId);
          if (sub) {
            sub.photoDataUrls.splice(Number(photoIdxStr), 1);
            renderSubSteps();
          }
        });
      });
    }

    renderSubSteps();
    stepModal.querySelector('#btn-add-substep')?.addEventListener('click', () => {
      if (subSteps.length >= MAX_SUB_STEPS) {
        alert(`最多只能新增 ${MAX_SUB_STEPS} 個步驟`);
        return;
      }
      subSteps.push({ id: genId(), order: subSteps.length + 1, photoDataUrls: [], text: '' });
      renderSubSteps();
    });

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
        subSteps,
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
