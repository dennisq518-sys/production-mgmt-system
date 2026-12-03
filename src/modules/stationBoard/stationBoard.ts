// ============================================================
// 模組 4: 各站點過站數/工單完成數/工單排程列表
// ============================================================
import type { StationPassRecord, WorkOrderScheduleItem, DispatchStatus } from '../../types';
import { dbGetAll, dbPut, dbDelete, dbGet } from '../../db';
import { genId } from '../../utils/id';
import { nowIso, formatDate, formatDateTime, escapeHtml } from '../../utils/format';
import { renderTable } from '../../components/table';
import { renderShell, bindShellEvents, setPageTitle } from '../../components/layout';

const STATUS_LABEL: Record<DispatchStatus, string> = {
  pending: '待排程',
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

export async function mountStationBoardPage(root: HTMLElement): Promise<void> {
  const [passRecords, schedules] = await Promise.all([
    dbGetAll<StationPassRecord>('stationPassRecords'),
    dbGetAll<WorkOrderScheduleItem>('workOrderSchedules'),
  ]);
  root.innerHTML = renderShell(renderStationBoardView(passRecords, schedules));
  bindShellEvents(root);
  setPageTitle(root, '各站點過站數 / 工單完成數 / 排程列表');
  bindStationBoardEvents(root);
}

function renderStationBoardView(passRecords: StationPassRecord[], schedules: WorkOrderScheduleItem[]): string {
  // Aggregate pass counts by station
  const byStation = new Map<string, number>();
  for (const r of passRecords) {
    byStation.set(r.station, (byStation.get(r.station) || 0) + r.passedQty);
  }
  const stationCards = Array.from(byStation.entries())
    .map(([station, qty]) => `
      <div class="stat-card">
        <div class="stat-label">${escapeHtml(station)}</div>
        <div class="stat-value">${qty}</div>
        <div class="stat-sub">累計過站數</div>
      </div>
    `)
    .join('');

  const scheduleRows = schedules
    .sort((a, b) => a.priority - b.priority)
    .map((s) => ({
      id: s.id,
      workOrderNo: s.workOrderNo,
      modelName: s.modelName,
      qty: `${s.completedQty} / ${s.plannedQty}`,
      plannedStart: formatDate(s.plannedStart),
      plannedEnd: formatDate(s.plannedEnd),
      status: `<span class="badge ${STATUS_BADGE[s.status]}">${STATUS_LABEL[s.status]}</span>`,
      priority: s.priority,
    }));

  const passRows = passRecords
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
    .map((r) => ({
      id: r.id,
      workOrderNo: r.workOrderNo,
      station: r.station,
      passedQty: r.passedQty,
      recordedAt: formatDateTime(r.recordedAt),
    }));

  return `
    <div class="grid-cards">
      ${stationCards || '<div class="empty-state">尚無過站紀錄</div>'}
    </div>

    <div class="tabs">
      <button class="tab-btn active" data-tab="schedule">工單排程列表</button>
      <button class="tab-btn" data-tab="pass">過站紀錄</button>
    </div>

    <div id="tab-schedule">
      <div class="toolbar">
        <button class="btn btn-primary" id="btn-new-schedule">+ 新增排程項目</button>
      </div>
      <div class="card">
        ${renderTable({
          columns: [
            { key: 'priority', label: '優先序', width: '70px' },
            { key: 'workOrderNo', label: '工單號' },
            { key: 'modelName', label: '機種' },
            { key: 'qty', label: '完成/計畫數量' },
            { key: 'plannedStart', label: '預計開始' },
            { key: 'plannedEnd', label: '預計完成' },
            { key: 'status', label: '狀態', render: (r: any) => r.status },
          ],
          rows: scheduleRows,
          emptyText: '尚無排程資料',
          rowActions: (row) => `
            <button class="btn btn-sm" data-action="edit-sched" data-id="${row.id}">編輯</button>
            <button class="btn btn-sm btn-danger" data-action="delete-sched" data-id="${row.id}">刪除</button>
          `,
        })}
      </div>
    </div>

    <div id="tab-pass" style="display:none;">
      <div class="toolbar">
        <button class="btn btn-primary" id="btn-new-pass">+ 新增過站紀錄</button>
      </div>
      <div class="card">
        ${renderTable({
          columns: [
            { key: 'workOrderNo', label: '工單號' },
            { key: 'station', label: '站別' },
            { key: 'passedQty', label: '過站數量' },
            { key: 'recordedAt', label: '紀錄時間' },
          ],
          rows: passRows,
          emptyText: '尚無過站紀錄',
          rowActions: (row) => `<button class="btn btn-sm btn-danger" data-action="delete-pass" data-id="${row.id}">刪除</button>`,
        })}
      </div>
    </div>
  `;
}

function bindStationBoardEvents(root: HTMLElement): void {
  root.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      root.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const tab = btn.dataset.tab;
      (root.querySelector('#tab-schedule') as HTMLElement).style.display = tab === 'schedule' ? 'block' : 'none';
      (root.querySelector('#tab-pass') as HTMLElement).style.display = tab === 'pass' ? 'block' : 'none';
    });
  });

  root.querySelector('#btn-new-schedule')?.addEventListener('click', () => openScheduleEditor(root));
  root.querySelector('#btn-new-pass')?.addEventListener('click', () => openPassEditor(root));

  root.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id!;
      const action = btn.dataset.action!;
      if (action === 'edit-sched') return openScheduleEditor(root, id);
      if (action === 'delete-sched') {
        if (confirm('確定要刪除此排程嗎？')) {
          await dbDelete('workOrderSchedules', id);
          mountStationBoardPage(root);
        }
      }
      if (action === 'delete-pass') {
        if (confirm('確定要刪除此過站紀錄嗎？')) {
          await dbDelete('stationPassRecords', id);
          mountStationBoardPage(root);
        }
      }
    });
  });
}

function newSchedule(): WorkOrderScheduleItem {
  return {
    id: genId(),
    workOrderNo: '',
    modelName: '',
    plannedQty: 0,
    completedQty: 0,
    plannedStart: nowIso().slice(0, 10),
    plannedEnd: nowIso().slice(0, 10),
    status: 'pending',
    priority: 1,
  };
}

async function openScheduleEditor(root: HTMLElement, id?: string): Promise<void> {
  const item: WorkOrderScheduleItem = id ? (await dbGet<WorkOrderScheduleItem>('workOrderSchedules', id)) || newSchedule() : newSchedule();
  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-box">
      <div class="modal-header">
        <div class="modal-title">${id ? '編輯排程' : '新增排程'}</div>
        <button class="modal-close" id="sc-close">&times;</button>
      </div>
      <div class="field-row">
        <div class="field"><label>工單號</label><input id="sc-wo" value="${escapeHtml(item.workOrderNo)}" /></div>
        <div class="field"><label>機種</label><input id="sc-model" value="${escapeHtml(item.modelName)}" /></div>
      </div>
      <div class="field-row">
        <div class="field"><label>計畫數量</label><input id="sc-planned" type="number" value="${item.plannedQty}" /></div>
        <div class="field"><label>完成數量</label><input id="sc-completed" type="number" value="${item.completedQty}" /></div>
        <div class="field"><label>優先序</label><input id="sc-priority" type="number" value="${item.priority}" /></div>
      </div>
      <div class="field-row">
        <div class="field"><label>預計開始</label><input id="sc-start" type="date" value="${item.plannedStart}" /></div>
        <div class="field"><label>預計完成</label><input id="sc-end" type="date" value="${item.plannedEnd}" /></div>
      </div>
      <div class="field">
        <label>狀態</label>
        <select id="sc-status">${Object.entries(STATUS_LABEL).map(([k, v]) => `<option value="${k}" ${item.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
      </div>
      <div class="modal-footer">
        <button class="btn" id="sc-cancel">取消</button>
        <button class="btn btn-primary" id="sc-save">儲存</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  const close = () => modal.remove();
  modal.querySelector('#sc-close')?.addEventListener('click', close);
  modal.querySelector('#sc-cancel')?.addEventListener('click', close);
  modal.querySelector('#sc-save')?.addEventListener('click', async () => {
    const updated: WorkOrderScheduleItem = {
      ...item,
      workOrderNo: (modal.querySelector('#sc-wo') as HTMLInputElement).value,
      modelName: (modal.querySelector('#sc-model') as HTMLInputElement).value,
      plannedQty: Number((modal.querySelector('#sc-planned') as HTMLInputElement).value) || 0,
      completedQty: Number((modal.querySelector('#sc-completed') as HTMLInputElement).value) || 0,
      priority: Number((modal.querySelector('#sc-priority') as HTMLInputElement).value) || 1,
      plannedStart: (modal.querySelector('#sc-start') as HTMLInputElement).value,
      plannedEnd: (modal.querySelector('#sc-end') as HTMLInputElement).value,
      status: (modal.querySelector('#sc-status') as HTMLSelectElement).value as DispatchStatus,
    };
    await dbPut('workOrderSchedules', updated);
    close();
    mountStationBoardPage(root);
  });
}

function newPassRecord(): StationPassRecord {
  return { id: genId(), workOrderNo: '', station: '', passedQty: 0, recordedAt: nowIso() };
}

async function openPassEditor(root: HTMLElement): Promise<void> {
  const item = newPassRecord();
  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-box">
      <div class="modal-header">
        <div class="modal-title">新增過站紀錄</div>
        <button class="modal-close" id="pr-close">&times;</button>
      </div>
      <div class="field-row">
        <div class="field"><label>工單號</label><input id="pr-wo" value="" /></div>
        <div class="field"><label>站別</label><input id="pr-station" value="" /></div>
      </div>
      <div class="field"><label>過站數量</label><input id="pr-qty" type="number" value="0" /></div>
      <div class="modal-footer">
        <button class="btn" id="pr-cancel">取消</button>
        <button class="btn btn-primary" id="pr-save">儲存</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  const close = () => modal.remove();
  modal.querySelector('#pr-close')?.addEventListener('click', close);
  modal.querySelector('#pr-cancel')?.addEventListener('click', close);
  modal.querySelector('#pr-save')?.addEventListener('click', async () => {
    const updated: StationPassRecord = {
      ...item,
      workOrderNo: (modal.querySelector('#pr-wo') as HTMLInputElement).value,
      station: (modal.querySelector('#pr-station') as HTMLInputElement).value,
      passedQty: Number((modal.querySelector('#pr-qty') as HTMLInputElement).value) || 0,
    };
    await dbPut('stationPassRecords', updated);
    close();
    mountStationBoardPage(root);
  });
}
