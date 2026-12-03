// ============================================================
// 模組 3: 工時計劃 (依業界標準工時，輸入及產出計算結果)
// ============================================================
import type { StandardTimeEntry, LaborPlanInput, LaborPlanResult } from '../../types';
import { dbGetAll, dbPut, dbDelete, dbGet } from '../../db';
import { genId } from '../../utils/id';
import { nowIso, formatNumber, formatPercent, escapeHtml } from '../../utils/format';
import { renderTable } from '../../components/table';
import { renderShell, bindShellEvents, setPageTitle } from '../../components/layout';

export async function mountLaborPlanPage(root: HTMLElement): Promise<void> {
  const [times, plans] = await Promise.all([
    dbGetAll<StandardTimeEntry>('standardTimes'),
    dbGetAll<LaborPlanInput>('laborPlans'),
  ]);
  root.innerHTML = renderShell(renderLaborPlanView(times, plans));
  bindShellEvents(root);
  setPageTitle(root, '工時計劃');
  bindLaborPlanEvents(root, times);
}

function renderLaborPlanView(times: StandardTimeEntry[], plans: LaborPlanInput[]): string {
  const timeRows = times.map((t) => ({
    id: t.id,
    modelName: t.modelName,
    station: t.station,
    process: t.process,
    standardTimeSec: t.standardTimeSec,
    note: t.note || '',
  }));

  const latestPlan = plans.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

  return `
    <div class="tabs">
      <button class="tab-btn active" data-tab="standard">標準工時設定</button>
      <button class="tab-btn" data-tab="calc">工時計算</button>
    </div>

    <div id="tab-standard">
      <div class="toolbar">
        <button class="btn btn-primary" id="btn-new-time">+ 新增標準工時</button>
      </div>
      <div class="card">
        <div class="card-title">標準工時清單 (業界標準工時輸入)</div>
        ${renderTable({
          columns: [
            { key: 'modelName', label: '機種' },
            { key: 'station', label: '站別' },
            { key: 'process', label: '工序' },
            { key: 'standardTimeSec', label: '標準工時(秒)' },
            { key: 'note', label: '備註' },
          ],
          rows: timeRows,
          emptyText: '尚無標準工時資料',
          rowActions: (row) => `
            <button class="btn btn-sm" data-action="edit" data-id="${row.id}">編輯</button>
            <button class="btn btn-sm btn-danger" data-action="delete" data-id="${row.id}">刪除</button>
          `,
        })}
      </div>
    </div>

    <div id="tab-calc" style="display:none;">
      <div class="card">
        <div class="card-title">工時計算 (輸入計畫數量，計算所需人力/工時)</div>
        <div class="field-row">
          <div class="field"><label>機種</label><input id="calc-model" value="${escapeHtml(latestPlan?.modelName || '')}" /></div>
          <div class="field"><label>計畫數量</label><input id="calc-qty" type="number" value="${latestPlan?.plannedQty ?? 1000}" /></div>
        </div>
        <div class="field-row">
          <div class="field"><label>工作天數</label><input id="calc-days" type="number" value="${latestPlan?.workDays ?? 20}" /></div>
          <div class="field"><label>每日班次數</label><input id="calc-shifts" type="number" value="${latestPlan?.shiftsPerDay ?? 1}" /></div>
          <div class="field"><label>每班工時(小時)</label><input id="calc-hours" type="number" step="0.5" value="${latestPlan?.hoursPerShift ?? 8}" /></div>
          <div class="field"><label>現有人力</label><input id="calc-headcount" type="number" value="${latestPlan?.headcount ?? 10}" /></div>
        </div>
        <button class="btn btn-primary" id="btn-calc">計算</button>
        <div id="calc-result" style="margin-top:16px;"></div>
      </div>
    </div>
  `;
}

function bindLaborPlanEvents(root: HTMLElement, times: StandardTimeEntry[]): void {
  root.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      root.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const tab = btn.dataset.tab;
      (root.querySelector('#tab-standard') as HTMLElement).style.display = tab === 'standard' ? 'block' : 'none';
      (root.querySelector('#tab-calc') as HTMLElement).style.display = tab === 'calc' ? 'block' : 'none';
    });
  });

  root.querySelector('#btn-new-time')?.addEventListener('click', () => openTimeEditor(root));
  root.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id!;
      if (btn.dataset.action === 'edit') return openTimeEditor(root, id);
      if (btn.dataset.action === 'delete') {
        if (confirm('確定要刪除嗎？')) {
          await dbDelete('standardTimes', id);
          mountLaborPlanPage(root);
        }
      }
    });
  });

  root.querySelector('#btn-calc')?.addEventListener('click', async () => {
    const modelName = (root.querySelector('#calc-model') as HTMLInputElement).value;
    const plannedQty = Number((root.querySelector('#calc-qty') as HTMLInputElement).value) || 0;
    const workDays = Number((root.querySelector('#calc-days') as HTMLInputElement).value) || 1;
    const shiftsPerDay = Number((root.querySelector('#calc-shifts') as HTMLInputElement).value) || 1;
    const hoursPerShift = Number((root.querySelector('#calc-hours') as HTMLInputElement).value) || 8;
    const headcount = Number((root.querySelector('#calc-headcount') as HTMLInputElement).value) || 1;

    const modelTimes = times.filter((t) => t.modelName === modelName);
    const totalStandardSecPerUnit = modelTimes.reduce((sum, t) => sum + t.standardTimeSec, 0);
    const totalStandardHours = (totalStandardSecPerUnit * plannedQty) / 3600;
    const availableHours = workDays * shiftsPerDay * hoursPerShift * headcount;
    const requiredHeadcount = availableHours > 0 ? Math.ceil((totalStandardHours / (workDays * shiftsPerDay * hoursPerShift)) || 0) : 0;
    const requiredDays = headcount > 0 ? Math.ceil(totalStandardHours / (shiftsPerDay * hoursPerShift * headcount)) : 0;
    const utilizationRate = availableHours > 0 ? totalStandardHours / availableHours : 0;

    const result: LaborPlanResult = { totalStandardHours, requiredHeadcount, requiredDays, utilizationRate };

    const plan: LaborPlanInput = {
      id: genId(),
      modelName,
      plannedQty,
      workDays,
      shiftsPerDay,
      hoursPerShift,
      headcount,
      createdAt: nowIso(),
    };
    await dbPut('laborPlans', plan);

    const resultDiv = root.querySelector('#calc-result')!;
    if (modelTimes.length === 0) {
      resultDiv.innerHTML = `<div class="empty-state">找不到機種「${escapeHtml(modelName)}」的標準工時設定，請先於「標準工時設定」頁籤新增</div>`;
      return;
    }
    resultDiv.innerHTML = `
      <div class="grid-cards">
        <div class="stat-card">
          <div class="stat-label">單件標準工時合計</div>
          <div class="stat-value">${formatNumber(totalStandardSecPerUnit, 1)} 秒</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">總需求工時</div>
          <div class="stat-value">${formatNumber(result.totalStandardHours, 1)} 小時</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">所需人力 (以現有工作天計算)</div>
          <div class="stat-value">${result.requiredHeadcount} 人</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">所需天數 (以現有人力計算)</div>
          <div class="stat-value">${result.requiredDays} 天</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">產能利用率</div>
          <div class="stat-value">${formatPercent(result.utilizationRate)}</div>
          <div class="stat-sub">以目前輸入人力/天數/班次計算可用工時為基準</div>
        </div>
      </div>
    `;
  });
}

function newTimeEntry(): StandardTimeEntry {
  return { id: genId(), modelName: '', station: '', process: '', standardTimeSec: 0, note: '' };
}

async function openTimeEditor(root: HTMLElement, id?: string): Promise<void> {
  const entry: StandardTimeEntry = id ? (await dbGet<StandardTimeEntry>('standardTimes', id)) || newTimeEntry() : newTimeEntry();
  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-box">
      <div class="modal-header">
        <div class="modal-title">${id ? '編輯標準工時' : '新增標準工時'}</div>
        <button class="modal-close" id="t-close">&times;</button>
      </div>
      <div class="field-row">
        <div class="field"><label>機種</label><input id="t-model" value="${escapeHtml(entry.modelName)}" /></div>
        <div class="field"><label>站別</label><input id="t-station" value="${escapeHtml(entry.station)}" /></div>
      </div>
      <div class="field-row">
        <div class="field"><label>工序</label><input id="t-process" value="${escapeHtml(entry.process)}" /></div>
        <div class="field"><label>標準工時(秒)</label><input id="t-time" type="number" value="${entry.standardTimeSec}" /></div>
      </div>
      <div class="field"><label>備註</label><textarea id="t-note" rows="2">${escapeHtml(entry.note || '')}</textarea></div>
      <div class="modal-footer">
        <button class="btn" id="t-cancel">取消</button>
        <button class="btn btn-primary" id="t-save">儲存</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  const close = () => modal.remove();
  modal.querySelector('#t-close')?.addEventListener('click', close);
  modal.querySelector('#t-cancel')?.addEventListener('click', close);
  modal.querySelector('#t-save')?.addEventListener('click', async () => {
    const updated: StandardTimeEntry = {
      ...entry,
      modelName: (modal.querySelector('#t-model') as HTMLInputElement).value,
      station: (modal.querySelector('#t-station') as HTMLInputElement).value,
      process: (modal.querySelector('#t-process') as HTMLInputElement).value,
      standardTimeSec: Number((modal.querySelector('#t-time') as HTMLInputElement).value) || 0,
      note: (modal.querySelector('#t-note') as HTMLTextAreaElement).value,
    };
    await dbPut('standardTimes', updated);
    close();
    mountLaborPlanPage(root);
  });
}
