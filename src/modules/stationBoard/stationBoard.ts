// ============================================================
// 模組 4: 各站點過站數/工單完成數/工單排程列表
// 過站紀錄改為序號刷入制：每刷入一個序號即過站數量+1
// ============================================================
import type { StationPassRecord, SerialScanRecord, WorkOrderScheduleItem, DispatchStatus } from '../../types';
import { dbGetAll, dbPut, dbDelete, dbGet } from '../../db';
import { genId } from '../../utils/id';
import { nowIso, formatDate, formatDateTime, escapeHtml } from '../../utils/format';
import { renderTable } from '../../components/table';
import { renderShell, bindShellEvents, setPageTitle } from '../../components/layout';
import { bindScanInput, renderScanInput } from '../../utils/scan';
import { mountRepairPage } from './repair';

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
      modelName: r.modelName,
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
            { key: 'modelName', label: '機種' },
            { key: 'station', label: '站別' },
            { key: 'passedQty', label: '過站數量' },
            { key: 'recordedAt', label: '最後刷入時間' },
          ],
          rows: passRows,
          emptyText: '尚無過站紀錄',
          rowActions: (row) => `
            <button class="btn btn-sm btn-primary" data-action="scan" data-id="${row.id}">過站刷核</button>
            <button class="btn btn-sm btn-danger" data-action="delete-pass" data-id="${row.id}">刪除</button>
            <button class="btn btn-sm" data-action="history" data-id="${row.id}">記錄</button>
            <button class="btn btn-sm" data-action="repair" data-id="${row.id}">維修</button>
          `,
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
      if (action === 'scan') return openScanModal(root, id);
      if (action === 'history') return openHistoryModal(id);
      if (action === 'repair') {
        const record = await dbGet<StationPassRecord>('stationPassRecords', id);
        if (record) await mountRepairPage(root, record);
        return;
      }
      if (action === 'delete-pass') {
        if (confirm('確定要刪除此過站紀錄嗎？此動作將同時刪除其所有刷入序號明細。')) {
          await deletePassRecordAndScans(id);
          mountStationBoardPage(root);
        }
      }
    });
  });
}

async function deletePassRecordAndScans(passRecordId: string): Promise<void> {
  const record = await dbGet<StationPassRecord>('stationPassRecords', passRecordId);
  await dbDelete('stationPassRecords', passRecordId);
  if (record) {
    const scans = await dbGetAll<SerialScanRecord>('serialScanRecords');
    const toDelete = scans.filter((s) => s.workOrderNo === record.workOrderNo && s.station === record.station);
    for (const s of toDelete) {
      await dbDelete('serialScanRecords', s.id);
    }
  }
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

// ---------- 新增過站紀錄 (建立工單/機種/站別骨架，不含手動數量) ----------

function newPassRecord(): StationPassRecord {
  return { id: genId(), workOrderNo: '', modelName: '', station: '', passedQty: 0, recordedAt: nowIso() };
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
        <div class="field"><label>機種</label><input id="pr-model" value="" /></div>
      </div>
      <div class="field"><label>站別</label><input id="pr-station" value="" /></div>
      <div class="hint-text">建立後請使用「過站刷核」按鈕刷入產品序號，每刷入一筆序號即累計過站數量 +1。</div>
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
      modelName: (modal.querySelector('#pr-model') as HTMLInputElement).value,
      station: (modal.querySelector('#pr-station') as HTMLInputElement).value,
    };
    await dbPut('stationPassRecords', updated);
    close();
    mountStationBoardPage(root);
  });
}

// ---------- 過站刷核 (掃描/手動輸入序號，每筆 +1) ----------

async function openScanModal(root: HTMLElement, passRecordId: string): Promise<void> {
  const record = await dbGet<StationPassRecord>('stationPassRecords', passRecordId);
  if (!record) return;

  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-box">
      <div class="modal-header">
        <div class="modal-title">過站刷核 - ${escapeHtml(record.workOrderNo)} / ${escapeHtml(record.station)}</div>
        <button class="modal-close" id="sm-close">&times;</button>
      </div>
      <div class="field">
        <label>產品序號 (支援二維碼 / QR Code 掃描器自帶 Enter 輸入，或手動輸入後按 Enter / 點輸入按鈕)</label>
        <div style="display:flex; gap:8px;">
          ${renderScanInput('sm-serial-input')}
          <button class="btn btn-primary" id="sm-manual-add">輸入</button>
        </div>
      </div>
      <div class="stat-card" style="margin-top:10px;">
        <div class="stat-label">目前累計過站數量</div>
        <div class="stat-value" id="sm-count">${record.passedQty}</div>
      </div>
      <div class="hint-text" id="sm-last-scan"></div>
      <div class="modal-footer">
        <button class="btn btn-primary" id="sm-done">完成</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  const countEl = modal.querySelector('#sm-count')!;
  const lastScanEl = modal.querySelector('#sm-last-scan')!;

  async function recordScan(serialNo: string) {
    const scan: SerialScanRecord = {
      id: genId(),
      workOrderNo: record!.workOrderNo,
      modelName: record!.modelName,
      station: record!.station,
      serialNo,
      scannedAt: nowIso(),
    };
    await dbPut('serialScanRecords', scan);
    record!.passedQty += 1;
    record!.recordedAt = scan.scannedAt;
    await dbPut('stationPassRecords', record!);
    countEl.textContent = String(record!.passedQty);
    lastScanEl.textContent = `最後刷入序號：${serialNo} (${new Date(scan.scannedAt).toLocaleTimeString()})`;
  }

  const scanInput = modal.querySelector('#sm-serial-input') as HTMLInputElement;
  bindScanInput(scanInput, recordScan);
  scanInput.focus();

  modal.querySelector('#sm-manual-add')?.addEventListener('click', () => {
    const value = scanInput.value.trim();
    if (value) {
      recordScan(value);
      scanInput.value = '';
    }
    scanInput.focus();
  });

  const close = () => {
    modal.remove();
    mountStationBoardPage(root);
  };
  modal.querySelector('#sm-close')?.addEventListener('click', close);
  modal.querySelector('#sm-done')?.addEventListener('click', close);
}

// ---------- 刷核記錄明細 (工單號/機種/作業站/過站時間) ----------

async function openHistoryModal(passRecordId: string): Promise<void> {
  const record = await dbGet<StationPassRecord>('stationPassRecords', passRecordId);
  if (!record) return;
  const allScans = await dbGetAll<SerialScanRecord>('serialScanRecords');
  const scans = allScans
    .filter((s) => s.workOrderNo === record.workOrderNo && s.station === record.station)
    .sort((a, b) => b.scannedAt.localeCompare(a.scannedAt));

  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-box modal-wide">
      <div class="modal-header">
        <div class="modal-title">刷核記錄 - ${escapeHtml(record.workOrderNo)} / ${escapeHtml(record.station)}</div>
        <button class="modal-close" id="hm-close">&times;</button>
      </div>
      ${
        scans.length === 0
          ? '<div class="empty-state">尚無刷核紀錄</div>'
          : `<div class="table-scroll"><table class="data-table">
              <thead><tr><th>工單號</th><th>機種</th><th>作業站</th><th>序號</th><th>過站時間</th></tr></thead>
              <tbody>
                ${scans
                  .map(
                    (s) => `<tr><td>${escapeHtml(s.workOrderNo)}</td><td>${escapeHtml(s.modelName)}</td><td>${escapeHtml(s.station)}</td><td>${escapeHtml(s.serialNo)}</td><td>${formatDateTime(s.scannedAt)}</td></tr>`
                  )
                  .join('')}
              </tbody>
            </table></div>`
      }
      <div class="modal-footer">
        <button class="btn" id="hm-ok">關閉</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  const close = () => modal.remove();
  modal.querySelector('#hm-close')?.addEventListener('click', close);
  modal.querySelector('#hm-ok')?.addEventListener('click', close);
}
