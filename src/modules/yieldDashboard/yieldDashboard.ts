// ============================================================
// 模組 5: 良率及產出目標看板
// ============================================================
import type { YieldRecord, OutputTarget } from '../../types';
import { dbGetAll, dbPut, dbDelete } from '../../db';
import { genId } from '../../utils/id';
import { nowIso, formatDate, formatDateTime, formatPercent, escapeHtml } from '../../utils/format';
import { renderTable } from '../../components/table';
import { renderShell, bindShellEvents, setPageTitle } from '../../components/layout';

export async function mountYieldPage(root: HTMLElement): Promise<void> {
  const [yieldRecords, targets] = await Promise.all([
    dbGetAll<YieldRecord>('yieldRecords'),
    dbGetAll<OutputTarget>('outputTargets'),
  ]);
  root.innerHTML = renderShell(renderYieldView(yieldRecords, targets));
  bindShellEvents(root);
  setPageTitle(root, '良率及產出目標看板');
  bindYieldEvents(root);
}

function renderYieldView(records: YieldRecord[], targets: OutputTarget[]): string {
  const totalInput = records.reduce((s, r) => s + r.inputQty, 0);
  const totalPass = records.reduce((s, r) => s + r.passQty, 0);
  const totalFail = records.reduce((s, r) => s + r.failQty, 0);
  const overallYield = totalInput > 0 ? totalPass / totalInput : 0;

  const byStation = new Map<string, { input: number; pass: number }>();
  for (const r of records) {
    const cur = byStation.get(r.station) || { input: 0, pass: 0 };
    cur.input += r.inputQty;
    cur.pass += r.passQty;
    byStation.set(r.station, cur);
  }
  const stationCards = Array.from(byStation.entries())
    .map(([station, v]) => {
      const rate = v.input > 0 ? v.pass / v.input : 0;
      const cls = rate >= 0.95 ? 'badge-success' : rate >= 0.85 ? 'badge-warning' : 'badge-danger';
      return `
        <div class="stat-card">
          <div class="stat-label">${escapeHtml(station)}</div>
          <div class="stat-value">${formatPercent(rate)}</div>
          <div class="stat-sub"><span class="badge ${cls}">良率</span> 投入 ${v.input} / 合格 ${v.pass}</div>
        </div>
      `;
    })
    .join('');

  const targetRows = targets
    .sort((a, b) => b.targetDate.localeCompare(a.targetDate))
    .map((t) => {
      const rate = t.targetQty > 0 ? t.actualQty / t.targetQty : 0;
      return {
        id: t.id,
        modelName: t.modelName,
        targetDate: formatDate(t.targetDate),
        targetQty: t.targetQty,
        actualQty: t.actualQty,
        achievement: formatPercent(rate),
      };
    });

  const yieldRows = records
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
    .map((r) => ({
      id: r.id,
      workOrderNo: r.workOrderNo,
      station: r.station,
      inputQty: r.inputQty,
      passQty: r.passQty,
      failQty: r.failQty,
      yieldRate: formatPercent(r.inputQty > 0 ? r.passQty / r.inputQty : 0),
      recordedAt: formatDateTime(r.recordedAt),
    }));

  return `
    <div class="grid-cards">
      <div class="stat-card">
        <div class="stat-label">整體良率</div>
        <div class="stat-value">${formatPercent(overallYield)}</div>
        <div class="stat-sub">投入 ${totalInput} / 合格 ${totalPass} / 不良 ${totalFail}</div>
      </div>
      ${stationCards}
    </div>

    <div class="tabs">
      <button class="tab-btn active" data-tab="target">產出目標</button>
      <button class="tab-btn" data-tab="yield">良率紀錄</button>
    </div>

    <div id="tab-target">
      <div class="toolbar"><button class="btn btn-primary" id="btn-new-target">+ 新增產出目標</button></div>
      <div class="card">
        ${renderTable({
          columns: [
            { key: 'modelName', label: '機種' },
            { key: 'targetDate', label: '目標日期' },
            { key: 'targetQty', label: '目標數量' },
            { key: 'actualQty', label: '實際數量' },
            { key: 'achievement', label: '達成率' },
          ],
          rows: targetRows,
          emptyText: '尚無產出目標資料',
          rowActions: (row) => `<button class="btn btn-sm btn-danger" data-action="delete-target" data-id="${row.id}">刪除</button>`,
        })}
      </div>
    </div>

    <div id="tab-yield" style="display:none;">
      <div class="toolbar"><button class="btn btn-primary" id="btn-new-yield">+ 新增良率紀錄</button></div>
      <div class="card">
        ${renderTable({
          columns: [
            { key: 'workOrderNo', label: '工單號' },
            { key: 'station', label: '站別' },
            { key: 'inputQty', label: '投入數量' },
            { key: 'passQty', label: '合格數量' },
            { key: 'failQty', label: '不良數量' },
            { key: 'yieldRate', label: '良率' },
            { key: 'recordedAt', label: '紀錄時間' },
          ],
          rows: yieldRows,
          emptyText: '尚無良率紀錄',
          rowActions: (row) => `<button class="btn btn-sm btn-danger" data-action="delete-yield" data-id="${row.id}">刪除</button>`,
        })}
      </div>
    </div>
  `;
}

function bindYieldEvents(root: HTMLElement): void {
  root.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      root.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const tab = btn.dataset.tab;
      (root.querySelector('#tab-target') as HTMLElement).style.display = tab === 'target' ? 'block' : 'none';
      (root.querySelector('#tab-yield') as HTMLElement).style.display = tab === 'yield' ? 'block' : 'none';
    });
  });

  root.querySelector('#btn-new-target')?.addEventListener('click', () => openTargetEditor(root));
  root.querySelector('#btn-new-yield')?.addEventListener('click', () => openYieldEditor(root));

  root.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id!;
      const action = btn.dataset.action!;
      if (action === 'delete-target' && confirm('確定要刪除嗎？')) {
        await dbDelete('outputTargets', id);
        mountYieldPage(root);
      }
      if (action === 'delete-yield' && confirm('確定要刪除嗎？')) {
        await dbDelete('yieldRecords', id);
        mountYieldPage(root);
      }
    });
  });
}

async function openTargetEditor(root: HTMLElement): Promise<void> {
  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-box">
      <div class="modal-header">
        <div class="modal-title">新增產出目標</div>
        <button class="modal-close" id="tg-close">&times;</button>
      </div>
      <div class="field-row">
        <div class="field"><label>機種</label><input id="tg-model" /></div>
        <div class="field"><label>目標日期</label><input id="tg-date" type="date" value="${nowIso().slice(0, 10)}" /></div>
      </div>
      <div class="field-row">
        <div class="field"><label>目標數量</label><input id="tg-target" type="number" value="0" /></div>
        <div class="field"><label>實際數量</label><input id="tg-actual" type="number" value="0" /></div>
      </div>
      <div class="modal-footer">
        <button class="btn" id="tg-cancel">取消</button>
        <button class="btn btn-primary" id="tg-save">儲存</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  const close = () => modal.remove();
  modal.querySelector('#tg-close')?.addEventListener('click', close);
  modal.querySelector('#tg-cancel')?.addEventListener('click', close);
  modal.querySelector('#tg-save')?.addEventListener('click', async () => {
    const target: OutputTarget = {
      id: genId(),
      modelName: (modal.querySelector('#tg-model') as HTMLInputElement).value,
      targetDate: (modal.querySelector('#tg-date') as HTMLInputElement).value,
      targetQty: Number((modal.querySelector('#tg-target') as HTMLInputElement).value) || 0,
      actualQty: Number((modal.querySelector('#tg-actual') as HTMLInputElement).value) || 0,
    };
    await dbPut('outputTargets', target);
    close();
    mountYieldPage(root);
  });
}

async function openYieldEditor(root: HTMLElement): Promise<void> {
  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-box">
      <div class="modal-header">
        <div class="modal-title">新增良率紀錄</div>
        <button class="modal-close" id="yr-close">&times;</button>
      </div>
      <div class="field-row">
        <div class="field"><label>工單號</label><input id="yr-wo" /></div>
        <div class="field"><label>站別</label><input id="yr-station" /></div>
      </div>
      <div class="field-row">
        <div class="field"><label>投入數量</label><input id="yr-input" type="number" value="0" /></div>
        <div class="field"><label>合格數量</label><input id="yr-pass" type="number" value="0" /></div>
        <div class="field"><label>不良數量</label><input id="yr-fail" type="number" value="0" /></div>
      </div>
      <div class="modal-footer">
        <button class="btn" id="yr-cancel">取消</button>
        <button class="btn btn-primary" id="yr-save">儲存</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  const close = () => modal.remove();
  modal.querySelector('#yr-close')?.addEventListener('click', close);
  modal.querySelector('#yr-cancel')?.addEventListener('click', close);
  modal.querySelector('#yr-save')?.addEventListener('click', async () => {
    const record: YieldRecord = {
      id: genId(),
      workOrderNo: (modal.querySelector('#yr-wo') as HTMLInputElement).value,
      station: (modal.querySelector('#yr-station') as HTMLInputElement).value,
      inputQty: Number((modal.querySelector('#yr-input') as HTMLInputElement).value) || 0,
      passQty: Number((modal.querySelector('#yr-pass') as HTMLInputElement).value) || 0,
      failQty: Number((modal.querySelector('#yr-fail') as HTMLInputElement).value) || 0,
      recordedAt: nowIso(),
    };
    await dbPut('yieldRecords', record);
    close();
    mountYieldPage(root);
  });
}
