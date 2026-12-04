// ============================================================
// 模組 2: 派工系統 (各站人員: 作業員/測試員/前加工/組立/包裝/其他/重工/維修/物料)
// ============================================================
import type { DispatchOrder, DispatchStatus, Operator, StationRole } from '../../types';
import { dbGetAll, dbPut, dbDelete, dbGet } from '../../db';
import { genId } from '../../utils/id';
import { nowIso, formatDateTime, escapeHtml } from '../../utils/format';
import { renderTable } from '../../components/table';
import { renderShell, bindShellEvents, setPageTitle } from '../../components/layout';
import { bindScanInput, renderScanInput } from '../../utils/scan';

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
  bindDispatchEvents(root, orders, operators);
}

function renderDispatchView(orders: DispatchOrder[], operators: Operator[]): string {
  const opMap = new Map(operators.map((o) => [o.id, o]));
  const rows = orders.map((o) => {
    const assignedIds = o.assignedOperatorIds && o.assignedOperatorIds.length > 0 ? o.assignedOperatorIds : o.operatorId ? [o.operatorId] : [];
    const headcount = assignedIds.length;
    return {
      id: o.id,
      workOrderNo: o.workOrderNo,
      modelName: o.modelName,
      station: o.station,
      role: o.role,
      headcountDisplay: `${headcount} 人 ${headcount > 0 ? `<button class="btn btn-sm" data-action="roster" data-id="${o.id}">名單</button>` : ''}`,
      qty: `${o.completedQty} / ${o.plannedQty}`,
      status: `<span class="badge ${STATUS_BADGE[o.status]}">${STATUS_LABEL[o.status]}</span>`,
      flags: [o.isRework ? '<span class="badge badge-warning">重工</span>' : '', o.isRepair ? '<span class="badge badge-danger">維修</span>' : ''].filter(Boolean).join(' '),
      updatedAt: formatDateTime(o.updatedAt),
    };
  });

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
          { key: 'headcountDisplay', label: '派工人數', render: (r: any) => r.headcountDisplay },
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

function bindDispatchEvents(root: HTMLElement, orders: DispatchOrder[], operators: Operator[]): void {
  root.querySelector('#btn-new-dispatch')?.addEventListener('click', () => openDispatchEditor(root, operators));
  root.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.dataset.id!;
      const action = btn.dataset.action!;
      if (action === 'edit') return openDispatchEditor(root, operators, id);
      if (action === 'roster') {
        const order = orders.find((o) => o.id === id);
        if (order) openRosterModal(order, operators);
        return;
      }
      if (action === 'delete') {
        if (confirm('確定要刪除此派工單嗎？')) {
          await dbDelete('dispatchOrders', id);
          mountDispatchPage(root);
        }
      }
    });
  });
}

function openRosterModal(order: DispatchOrder, operators: Operator[]): void {
  const opMap = new Map(operators.map((o) => [o.id, o]));
  const assignedIds = order.assignedOperatorIds && order.assignedOperatorIds.length > 0 ? order.assignedOperatorIds : order.operatorId ? [order.operatorId] : [];
  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-box">
      <div class="modal-header">
        <div class="modal-title">派工人員名單 - ${escapeHtml(order.workOrderNo)} / ${escapeHtml(order.station)}</div>
        <button class="modal-close" id="ro-close">&times;</button>
      </div>
      ${
        assignedIds.length === 0
          ? '<div class="empty-state">尚未指派人員</div>'
          : `<div class="table-scroll"><table class="data-table"><thead><tr><th>員工編號</th></tr></thead><tbody>
              ${assignedIds.map((id) => `<tr><td>${escapeHtml(opMap.get(id)?.employeeNo || '(未知)')}</td></tr>`).join('')}
            </tbody></table></div>`
      }
      <div class="modal-footer">
        <button class="btn" id="ro-ok">關閉</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  const close = () => modal.remove();
  modal.querySelector('#ro-close')?.addEventListener('click', close);
  modal.querySelector('#ro-ok')?.addEventListener('click', close);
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
    assignedOperatorIds: [],
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
}

async function openDispatchEditor(root: HTMLElement, operators: Operator[], id?: string): Promise<void> {
  const order: DispatchOrder = id ? (await dbGet<DispatchOrder>('dispatchOrders', id)) || newDispatch() : newDispatch();
  const eligibleOps = operators.filter((o) => o.active);
  let assignedIds: string[] = order.assignedOperatorIds && order.assignedOperatorIds.length > 0
    ? [...order.assignedOperatorIds]
    : order.operatorId
    ? [order.operatorId]
    : [];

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
        <label>指派人員 (可用 QR Code / 條碼掃描員工編號刷入，或手動輸入後按 Enter)</label>
        ${renderScanInput('d-scan-operator', '掃描或輸入員工編號後按 Enter')}
        <div class="hint-text">已指派人員 (點擊名牌可移除)：</div>
        <div id="d-assigned-list" style="display:flex; flex-wrap:wrap; gap:6px; margin-top:6px;"></div>
        <div class="hint-text" style="margin-top:8px;">或由清單中手動選取新增：</div>
        <select id="d-operator-select">
          <option value="">選擇人員手動新增</option>
          ${eligibleOps.map((o) => `<option value="${o.id}">${escapeHtml(o.name)} (${escapeHtml(o.employeeNo)})</option>`).join('')}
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

  function renderAssignedList() {
    const container = modal.querySelector('#d-assigned-list')!;
    if (assignedIds.length === 0) {
      container.innerHTML = '<span class="hint-text">尚未指派</span>';
      return;
    }
    container.innerHTML = assignedIds
      .map((opId) => {
        const op = operators.find((o) => o.id === opId);
        return `<span class="badge badge-info" style="cursor:pointer;" data-remove-assigned="${opId}">${escapeHtml(op?.employeeNo || opId)} ${escapeHtml(op?.name || '')} &times;</span>`;
      })
      .join('');
    container.querySelectorAll<HTMLElement>('[data-remove-assigned]').forEach((el) => {
      el.addEventListener('click', () => {
        assignedIds = assignedIds.filter((x) => x !== el.dataset.removeAssigned);
        renderAssignedList();
      });
    });
  }
  renderAssignedList();

  function addOperatorByEmployeeNo(value: string) {
    const op = operators.find((o) => o.employeeNo === value || o.id === value);
    if (!op) {
      alert(`找不到員工編號「${value}」對應的人員，請確認人員資料是否已於設定中建立`);
      return;
    }
    if (!assignedIds.includes(op.id)) {
      assignedIds.push(op.id);
      renderAssignedList();
    }
  }

  const scanInput = modal.querySelector('#d-scan-operator') as HTMLInputElement;
  bindScanInput(scanInput, addOperatorByEmployeeNo);

  modal.querySelector('#d-operator-select')?.addEventListener('change', (e) => {
    const select = e.target as HTMLSelectElement;
    if (select.value) {
      if (!assignedIds.includes(select.value)) {
        assignedIds.push(select.value);
        renderAssignedList();
      }
      select.value = '';
    }
  });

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
      assignedOperatorIds: assignedIds,
      operatorId: assignedIds[0] || undefined,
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
