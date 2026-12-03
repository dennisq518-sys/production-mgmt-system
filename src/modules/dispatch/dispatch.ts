// ============================================================
// 模組 2: 派工系統 (各站人員: 作業員/測試員/前加工/組立/包裝/其他/重工/維修/物料)
// ============================================================
import type { DispatchOrder, DispatchStatus, Operator, StationRole } from '../../types';
import { dbGetAll, dbPut, dbDelete, dbGet } from '../../db';
import { genId } from '../../utils/id';
import { nowIso, formatDateTime, escapeHtml } from '../../utils/format';
import { renderTable } from '../../components/table';
import { renderShell, bindShellEvents, setPageTitle } from '../../components/layout';

const STATION_ROLES: StationRole[] = ['作業員', '測試員', '前加工', '組立', '包裝', '重工', '維修', '物料', '其他'];

const STATUS_LABEL: Record<DispatchStatus, string> = {
  pending: '待派工',
  in_progress: '進行中',
  completed: '已完成',
  rework: '重工',
  repair: '維修',
  hold: '暫停',
};

const STATUS_BADGE: Record<DispatchStatus, string> = {
  pending: 'badge-neutral',
  in_progress: 'badge-info',
  completed: 'badge-success',
  rework: 'badge-warning',
  repair: 'badge-danger',
  hold: 'badge-warning',
};

export async function mountDispatchPage(root: HTMLElement): Promise<void> {
  const [orders, operators] = await Promise.all([
    dbGetAll<DispatchOrder>('dispatchOrders'),
    dbGetAll<Operator>('operators'),
  ]);
  root.innerHTML = renderShell(renderDispatchView(orders, operators));
  bindShellEvents(root);
  setPageTitle(root, '派工系統');
  bindDispatchEvents(root, operators);
}

function renderDispatchView(orders: DispatchOrder[], operators: Operator[]): string {
  const opMap = new Map(operators.map((o) => [o.id, o]));
  const rows = orders.map((o) => ({
    id: o.id,
    workOrderNo: o.workOrderNo,
    modelName: o.modelName,
    station: o.station,
    role: o.role,
    operatorName: o.operatorId ? opMap.get(o.operatorId)?.name || '(未知人員)' : '未指派',
    qty: `${o.completedQty} / ${o.plannedQty}`,
    status: `<span class="badge ${STATUS_BADGE[o.status]}">${STATUS_LABEL[o.status]}</span>`,
    flags: [o.isRework ? '<span class="badge badge-warning">重工</span>' : '', o.isRepair ? '<span class="badge badge-danger">維修</span>' : ''].filter(Boolean).join(' '),
    updatedAt: formatDateTime(o.updatedAt),
  }));

  return `
    <div class="toolbar">
      <button class="btn btn-primary" id="btn-new-dispatch">+ 新增派工單</button>
    </div>
    <div class="card">
      <div class="card-title">派工清單</div>
      ${renderTable({
        columns: [
          { key: 'workOrderNo', label: '工單號' },
          { key: 'modelName', label: '機種' },
          { key: 'station', label: '站別' },
          { key: 'role', label: '角色' },
          { key: 'operatorName', label: '人員' },
          { key: 'qty', label: '完成/計畫數量' },
          { key: 'status', label: '狀態', render: (r: any) => r.status },
          { key: 'flags', label: '標記', render: (r: any) => r.flags },
          { key: 'updatedAt', label: '更新時間' },
        ],
        rows,
        emptyText: '尚無派工資料',
        rowActions: (row) => `
          <button class="btn btn-sm" data-action="edit" data-id="${row.id}">編輯</button>
          <button class="btn btn-sm btn-danger" data-action="delete" data-id="${row.id}">刪除</button>
        `,
      })}
    </div>
  `;
}

function bindDispatchEvents(root: HTMLElement, operators: Operator[]): void {
  root.querySelector('#btn-new-dispatch')?.addEventListener('click', () => openDispatchEditor(root, operators));
  root.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id!;
      if (btn.dataset.action === 'edit') return openDispatchEditor(root, operators, id);
      if (btn.dataset.action === 'delete') {
        if (confirm('確定要刪除此派工單嗎？')) {
          await dbDelete('dispatchOrders', id);
          mountDispatchPage(root);
        }
      }
    });
  });
}

function newDispatch(): DispatchOrder {
  return {
    id: genId(),
    workOrderNo: '',
    modelName: '',
    station: '',
    role: '作業員',
    plannedQty: 0,
    completedQty: 0,
    status: 'pending',
    isRework: false,
    isRepair: false,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
}

async function openDispatchEditor(root: HTMLElement, operators: Operator[], id?: string): Promise<void> {
  const order: DispatchOrder = id ? (await dbGet<DispatchOrder>('dispatchOrders', id)) || newDispatch() : newDispatch();
  const eligibleOps = operators.filter((o) => o.active);

  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-box">
      <div class="modal-header">
        <div class="modal-title">${id ? '編輯派工單' : '新增派工單'}</div>
        <button class="modal-close" id="d-close">&times;</button>
      </div>
      <div class="field-row">
        <div class="field"><label>工單號</label><input id="d-wo" value="${escapeHtml(order.workOrderNo)}" /></div>
        <div class="field"><label>機種</label><input id="d-model" value="${escapeHtml(order.modelName)}" /></div>
      </div>
      <div class="field-row">
        <div class="field"><label>站別</label><input id="d-station" value="${escapeHtml(order.station)}" /></div>
        <div class="field">
          <label>角色</label>
          <select id="d-role">${STATION_ROLES.map((r) => `<option value="${r}" ${order.role === r ? 'selected' : ''}>${r}</option>`).join('')}</select>
        </div>
      </div>
      <div class="field">
        <label>指派人員</label>
        <select id="d-operator">
          <option value="">未指派</option>
          ${eligibleOps.map((o) => `<option value="${o.id}" ${order.operatorId === o.id ? 'selected' : ''}>${escapeHtml(o.name)} (${escapeHtml(o.employeeNo)})</option>`).join('')}
        </select>
      </div>
      <div class="field-row">
        <div class="field"><label>計畫數量</label><input id="d-planned" type="number" value="${order.plannedQty}" /></div>
        <div class="field"><label>完成數量</label><input id="d-completed" type="number" value="${order.completedQty}" /></div>
      </div>
      <div class="field">
        <label>狀態</label>
        <select id="d-status">
          ${Object.entries(STATUS_LABEL).map(([k, v]) => `<option value="${k}" ${order.status === k ? 'selected' : ''}>${v}</option>`).join('')}
        </select>
      </div>
      <div class="field-row">
        <div class="checkbox-row field"><input type="checkbox" id="d-rework" ${order.isRework ? 'checked' : ''} /><label style="margin:0;">重工</label></div>
        <div class="checkbox-row field"><input type="checkbox" id="d-repair" ${order.isRepair ? 'checked' : ''} /><label style="margin:0;">維修</label></div>
      </div>
      <div class="field"><label>物料需求備註</label><textarea id="d-material-note" rows="2">${escapeHtml(order.materialRequestNote || '')}</textarea></div>
      <div class="modal-footer">
        <button class="btn" id="d-cancel">取消</button>
        <button class="btn btn-primary" id="d-save">儲存</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  const close = () => modal.remove();
  modal.querySelector('#d-close')?.addEventListener('click', close);
  modal.querySelector('#d-cancel')?.addEventListener('click', close);
  modal.querySelector('#d-save')?.addEventListener('click', async () => {
    const status = (modal.querySelector('#d-status') as HTMLSelectElement).value as DispatchStatus;
    const updated: DispatchOrder = {
      ...order,
      workOrderNo: (modal.querySelector('#d-wo') as HTMLInputElement).value,
      modelName: (modal.querySelector('#d-model') as HTMLInputElement).value,
      station: (modal.querySelector('#d-station') as HTMLInputElement).value,
      role: (modal.querySelector('#d-role') as HTMLSelectElement).value as StationRole,
      operatorId: (modal.querySelector('#d-operator') as HTMLSelectElement).value || undefined,
      plannedQty: Number((modal.querySelector('#d-planned') as HTMLInputElement).value) || 0,
      completedQty: Number((modal.querySelector('#d-completed') as HTMLInputElement).value) || 0,
      status,
      isRework: (modal.querySelector('#d-rework') as HTMLInputElement).checked,
      isRepair: (modal.querySelector('#d-repair') as HTMLInputElement).checked,
      materialRequestNote: (modal.querySelector('#d-material-note') as HTMLTextAreaElement).value,
      startedAt: order.startedAt || (status === 'in_progress' ? nowIso() : order.startedAt),
      endedAt: status === 'completed' ? order.endedAt || nowIso() : order.endedAt,
      updatedAt: nowIso(),
    };
    await dbPut('dispatchOrders', updated);
    close();
    mountDispatchPage(root);
  });
}
