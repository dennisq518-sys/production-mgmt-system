// ============================================================
// 模組 4b: 維修 (序號比對前5碼帶出工單，計入不良數)
// 刷入序號後比對該工單已刷入序號的前5碼，相符則帶出工單號/機種/作業站
// ============================================================
import type { StationPassRecord, SerialScanRecord, RepairRecord, YieldRecord } from '../../types';
import { dbGetAll, dbPut, dbDelete } from '../../db';
import { genId } from '../../utils/id';
import { nowIso, formatDate, formatDateTime, escapeHtml } from '../../utils/format';
import { renderTable } from '../../components/table';
import { bindScanInput, renderScanInput } from '../../utils/scan';
import { getCurrentUserName } from '../../store';

/**
 * Opens the repair modal scoped to a given pass record's work order/station.
 * Scanning a serial number: compares its first 5 characters against the
 * first-5-chars of serials already scanned for this work order/station; if
 * matched, auto-fills workOrderNo/modelName/station for the repair entry.
 */
export async function mountRepairPage(root: HTMLElement, contextRecord: StationPassRecord): Promise<void> {
  const [allScans, allRepairs] = await Promise.all([
    dbGetAll<SerialScanRecord>('serialScanRecords'),
    dbGetAll<RepairRecord>('repairRecords'),
  ]);

  const scansForOrder = allScans.filter((s) => s.workOrderNo === contextRecord.workOrderNo && s.station === contextRecord.station);
  const repairsForOrder = allRepairs
    .filter((r) => r.workOrderNo === contextRecord.workOrderNo && r.station === contextRecord.station)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-box modal-wide">
      <div class="modal-header">
        <div class="modal-title">維修 - ${escapeHtml(contextRecord.workOrderNo)} / ${escapeHtml(contextRecord.station)}</div>
        <button class="modal-close" id="rp-close">&times;</button>
      </div>
      <div class="field">
        <label>刷入序號 (將比對前 5 碼與此工單已過站序號是否相符)</label>
        ${renderScanInput('rp-serial-input', '掃描或輸入不良品序號後按 Enter')}
      </div>
      <div id="rp-match-info"></div>
      <div id="rp-form-area"></div>
      <div class="card-title" style="font-size:13px; margin-top:16px;">此工單維修紀錄</div>
      <div id="rp-history"></div>
      <div class="modal-footer">
        <button class="btn" id="rp-ok">關閉</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  function renderHistory() {
    const container = modal.querySelector('#rp-history')!;
    container.innerHTML = renderTable({
      columns: [
        { key: 'serialNo', label: '序號' },
        { key: 'defectCode', label: '不良代碼' },
        { key: 'defectReason', label: '不良原因' },
        { key: 'repairedBy', label: '維修員' },
        { key: 'completedDate', label: '完成日', render: (r: any) => formatDate(r.completedDate) },
        { key: 'createdAt', label: '建立時間', render: (r: any) => formatDateTime(r.createdAt) },
      ],
      rows: repairsForOrder as unknown as Record<string, unknown>[],
      emptyText: '尚無維修紀錄',
      rowActions: (row: any) => `<button class="btn btn-sm btn-danger" data-del-repair="${row.id}">刪除</button>`,
    });
    container.querySelectorAll<HTMLButtonElement>('[data-del-repair]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (confirm('確定要刪除此維修紀錄嗎？(刪除後將不再計入不良數)')) {
          await dbDelete('repairRecords', btn.dataset.delRepair!);
          const idx = repairsForOrder.findIndex((r) => r.id === btn.dataset.delRepair);
          if (idx >= 0) repairsForOrder.splice(idx, 1);
          renderHistory();
        }
      });
    });
  }
  renderHistory();

  function renderRepairForm(serialNo: string, matched: boolean) {
    const matchInfo = modal.querySelector('#rp-match-info')!;
    const formArea = modal.querySelector('#rp-form-area')!;

    if (!matched) {
      matchInfo.innerHTML = `<div class="hint-text" style="color:#dc2626;">序號「${escapeHtml(serialNo)}」前5碼與此工單(${escapeHtml(contextRecord.workOrderNo)})已過站序號不符，請確認序號是否正確，或此序號是否屬於其他工單。</div>`;
      formArea.innerHTML = '';
      return;
    }

    matchInfo.innerHTML = `
      <div class="card" style="background:#f0fdf4; border-color:#bbf7d0;">
        <div class="field-row">
          <div><strong>工單號：</strong>${escapeHtml(contextRecord.workOrderNo)}</div>
          <div><strong>機種：</strong>${escapeHtml(contextRecord.modelName)}</div>
          <div><strong>作業站：</strong>${escapeHtml(contextRecord.station)}</div>
        </div>
      </div>
    `;

    formArea.innerHTML = `
      <div class="field-row">
        <div class="field"><label>不良代碼</label><input id="rp-defect-code" /></div>
        <div class="field"><label>不良原因</label><input id="rp-defect-reason" /></div>
      </div>
      <div class="field-row">
        <div class="field"><label>維修員</label><input id="rp-repaired-by" value="${escapeHtml(getCurrentUserName())}" /></div>
        <div class="field"><label>完成日</label><input id="rp-completed-date" type="date" value="${nowIso().slice(0, 10)}" /></div>
      </div>
      <button class="btn btn-primary" id="rp-submit">提交維修紀錄 (計入不良數)</button>
    `;

    formArea.querySelector('#rp-submit')?.addEventListener('click', async () => {
      const defectCode = (formArea.querySelector('#rp-defect-code') as HTMLInputElement).value;
      const defectReason = (formArea.querySelector('#rp-defect-reason') as HTMLInputElement).value;
      const repairedBy = (formArea.querySelector('#rp-repaired-by') as HTMLInputElement).value;
      const completedDate = (formArea.querySelector('#rp-completed-date') as HTMLInputElement).value;

      if (!defectCode || !defectReason) {
        alert('請填寫不良代碼與不良原因');
        return;
      }

      const repair: RepairRecord = {
        id: genId(),
        serialNo,
        workOrderNo: contextRecord.workOrderNo,
        modelName: contextRecord.modelName,
        station: contextRecord.station,
        defectCode,
        defectReason,
        repairedBy,
        completedDate,
        createdAt: nowIso(),
      };
      await dbPut('repairRecords', repair);
      await syncYieldFailCount(contextRecord.workOrderNo, contextRecord.station);

      repairsForOrder.unshift(repair);
      renderHistory();
      matchInfo.innerHTML = '<div class="hint-text" style="color:#16a34a;">已記錄維修項目並計入不良數</div>';
      formArea.innerHTML = '';
      scanInput.value = '';
      scanInput.focus();
    });
  }

  const scanInput = modal.querySelector('#rp-serial-input') as HTMLInputElement;
  bindScanInput(scanInput, (serialNo) => {
    const prefix = serialNo.slice(0, 5);
    const matched = scansForOrder.some((s) => s.serialNo.slice(0, 5) === prefix);
    renderRepairForm(serialNo, matched);
  });
  scanInput.focus();

  const close = () => modal.remove();
  modal.querySelector('#rp-close')?.addEventListener('click', close);
  modal.querySelector('#rp-ok')?.addEventListener('click', close);
}

/**
 * Keeps a YieldRecord's failQty in sync with the count of repair records for
 * a given work order/station, so repairs feed into the yield dashboard's
 * defect-rate numerator.
 */
async function syncYieldFailCount(workOrderNo: string, station: string): Promise<void> {
  const [allRepairs, allYield, allPass] = await Promise.all([
    dbGetAll<RepairRecord>('repairRecords'),
    dbGetAll<YieldRecord>('yieldRecords'),
    dbGetAll<StationPassRecord>('stationPassRecords'),
  ]);
  const failCount = allRepairs.filter((r) => r.workOrderNo === workOrderNo && r.station === station).length;
  const passRecord = allPass.find((p) => p.workOrderNo === workOrderNo && p.station === station);
  const inputQty = passRecord?.passedQty || 0;

  let yieldRecord = allYield.find((y) => y.workOrderNo === workOrderNo && y.station === station);
  if (!yieldRecord) {
    yieldRecord = {
      id: genId(),
      workOrderNo,
      station,
      inputQty,
      passQty: Math.max(inputQty - failCount, 0),
      failQty: failCount,
      recordedAt: nowIso(),
    };
  } else {
    yieldRecord = {
      ...yieldRecord,
      inputQty,
      failQty: failCount,
      passQty: Math.max(inputQty - failCount, 0),
      recordedAt: nowIso(),
    };
  }
  await dbPut('yieldRecords', yieldRecord);
}
