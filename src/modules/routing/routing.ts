// ============================================================
// 模組 6: 途程設置 (依產品/現有工廠可規劃的製程)
// ============================================================
import type { RoutingDocument, RoutingStep } from '../../types';
import { dbGetAll, dbPut, dbDelete, dbGet } from '../../db';
import { genId } from '../../utils/id';
import { nowIso, formatDateTime, escapeHtml } from '../../utils/format';
import { renderTable } from '../../components/table';
import { renderShell, bindShellEvents, setPageTitle } from '../../components/layout';

export async function mountRoutingPage(root: HTMLElement): Promise<void> {
  const routings = await dbGetAll<RoutingDocument>('routingDocuments');
  root.innerHTML = renderShell(renderRoutingListView(routings));
  bindShellEvents(root);
  setPageTitle(root, '途程設置');
  bindRoutingListEvents(root);
}

function renderRoutingListView(routings: RoutingDocument[]): string {
  const rows = routings.map((r) => ({
    id: r.id,
    productOrModel: r.productOrModel,
    factoryArea: r.factoryArea,
    stepCount: r.steps.length,
    updatedAt: formatDateTime(r.updatedAt),
  }));

  return `
    <div class="toolbar">
      <button class="btn btn-primary" id="btn-new-routing">+ 新增途程</button>
    </div>
    <div class="card">
      <div class="card-title">途程清單</div>
      ${renderTable({
        columns: [
          { key: 'productOrModel', label: '產品/機種' },
          { key: 'factoryArea', label: '工廠區域' },
          { key: 'stepCount', label: '製程站數' },
          { key: 'updatedAt', label: '最後更新' },
        ],
        rows,
        emptyText: '尚無途程資料',
        rowActions: (row) => `
          <button class="btn btn-sm" data-action="edit" data-id="${row.id}">編輯 / 排序</button>
          <button class="btn btn-sm btn-danger" data-action="delete" data-id="${row.id}">刪除</button>
        `,
      })}
    </div>
  `;
}

function bindRoutingListEvents(root: HTMLElement): void {
  root.querySelector('#btn-new-routing')?.addEventListener('click', () => openRoutingEditor(root));
  root.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id!;
      if (btn.dataset.action === 'edit') return openRoutingEditor(root, id);
      if (btn.dataset.action === 'delete') {
        if (confirm('確定要刪除此途程嗎？')) {
          await dbDelete('routingDocuments', id);
          mountRoutingPage(root);
        }
      }
    });
  });
}

function newRouting(): RoutingDocument {
  return { id: genId(), productOrModel: '', factoryArea: '', steps: [], createdAt: nowIso(), updatedAt: nowIso() };
}

async function openRoutingEditor(root: HTMLElement, id?: string): Promise<void> {
  const routing: RoutingDocument = id ? (await dbGet<RoutingDocument>('routingDocuments', id)) || newRouting() : newRouting();
  let steps = [...routing.steps].sort((a, b) => a.order - b.order);

  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-box modal-wide">
      <div class="modal-header">
        <div class="modal-title">${id ? '編輯途程' : '新增途程'}</div>
        <button class="modal-close" id="rt-close">&times;</button>
      </div>
      <div class="field-row">
        <div class="field"><label>產品/機種</label><input id="f-product" value="${escapeHtml(routing.productOrModel)}" /></div>
        <div class="field"><label>工廠區域</label><input id="f-area" value="${escapeHtml(routing.factoryArea)}" /></div>
      </div>
      <div class="toolbar">
        <button class="btn btn-sm" id="btn-add-step">+ 新增製程站</button>
        <div class="hint-text">拖曳 ☰ 圖示可調整製程順序</div>
      </div>
      <div id="rt-steps-list"></div>
      <div class="modal-footer">
        <button class="btn" id="rt-cancel">取消</button>
        <button class="btn btn-primary" id="rt-save">儲存</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  let dragSrcIndex: number | null = null;

  function renderSteps() {
    const container = modal.querySelector('#rt-steps-list')!;
    if (steps.length === 0) {
      container.innerHTML = '<div class="empty-state">尚無製程站，請新增</div>';
      return;
    }
    container.innerHTML = `
      <div class="table-scroll">
        <table class="data-table">
          <thead><tr><th style="width:30px;"></th><th>順序</th><th>站別</th><th>工序</th><th>是否可選</th><th class="col-actions">操作</th></tr></thead>
          <tbody>
            ${steps
              .map(
                (s, idx) => `
              <tr class="sortable-row" draggable="true" data-idx="${idx}">
                <td><span class="drag-handle">☰</span></td>
                <td>${idx + 1}</td>
                <td>${escapeHtml(s.station)}</td>
                <td>${escapeHtml(s.process)}</td>
                <td>${s.isOptional ? '<span class="badge badge-neutral">選用</span>' : '<span class="badge badge-info">必經</span>'}</td>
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
    const step: RoutingStep = existing || { id: genId(), order: steps.length + 1, station: '', process: '', isOptional: false };
    const stepModal = document.createElement('div');
    stepModal.className = 'modal-backdrop';
    stepModal.innerHTML = `
      <div class="modal-box">
        <div class="modal-header">
          <div class="modal-title">${existing ? '編輯製程站' : '新增製程站'}</div>
          <button class="modal-close" id="rs-close">&times;</button>
        </div>
        <div class="field-row">
          <div class="field"><label>站別</label><input id="rs-station" value="${escapeHtml(step.station)}" /></div>
          <div class="field"><label>工序</label><input id="rs-process" value="${escapeHtml(step.process)}" /></div>
        </div>
        <div class="checkbox-row"><input type="checkbox" id="rs-optional" ${step.isOptional ? 'checked' : ''} /><label style="margin:0;">選用站點 (非必經)</label></div>
        <div class="modal-footer">
          <button class="btn" id="rs-cancel">取消</button>
          <button class="btn btn-primary" id="rs-save">儲存</button>
        </div>
      </div>
    `;
    document.body.appendChild(stepModal);
    const close = () => stepModal.remove();
    stepModal.querySelector('#rs-close')?.addEventListener('click', close);
    stepModal.querySelector('#rs-cancel')?.addEventListener('click', close);
    stepModal.querySelector('#rs-save')?.addEventListener('click', () => {
      const updated: RoutingStep = {
        ...step,
        station: (stepModal.querySelector('#rs-station') as HTMLInputElement).value,
        process: (stepModal.querySelector('#rs-process') as HTMLInputElement).value,
        isOptional: (stepModal.querySelector('#rs-optional') as HTMLInputElement).checked,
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
  modal.querySelector('#rt-close')?.addEventListener('click', close);
  modal.querySelector('#rt-cancel')?.addEventListener('click', close);
  modal.querySelector('#btn-add-step')?.addEventListener('click', () => openStepEditor());
  modal.querySelector('#rt-save')?.addEventListener('click', async () => {
    const updated: RoutingDocument = {
      ...routing,
      productOrModel: (modal.querySelector('#f-product') as HTMLInputElement).value,
      factoryArea: (modal.querySelector('#f-area') as HTMLInputElement).value,
      steps,
      updatedAt: nowIso(),
    };
    await dbPut('routingDocuments', updated);
    close();
    mountRoutingPage(root);
  });
}
