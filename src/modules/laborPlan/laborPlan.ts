// ============================================================
// 模組 3: 工時計劃 (機種/工序由 SOP 同步帶入，逐工序填寫工時，加總為總工時)
// ============================================================
import type { StandardTimeEntry, StandardStepTime, LaborPlanInput, LaborPlanResult, SopDocument } from '../../types';
import { dbGetAll, dbPut, dbDelete, dbGet } from '../../db';
import { genId } from '../../utils/id';
import { nowIso, formatNumber, formatPercent, escapeHtml } from '../../utils/format';
import { renderTable } from '../../components/table';
import { renderShell, bindShellEvents, setPageTitle } from '../../components/layout';

export async function mountLaborPlanPage(root: HTMLElement): Promise<void> {
  const [times, plans, sops] = await Promise.all([
    dbGetAll<StandardTimeEntry>('standardTimes'),
    dbGetAll<LaborPlanInput>('laborPlans'),
    dbGetAll<SopDocument>('sopDocuments'),
  ]);
  await syncStandardTimesFromSop(times, sops);
  const refreshedTimes = await dbGetAll<StandardTimeEntry>('standardTimes');
  root.innerHTML = renderShell(renderLaborPlanView(refreshedTimes, plans));
  bindShellEvents(root);
  setPageTitle(root, '工時計劃');
  bindLaborPlanEvents(root, refreshedTimes, sops);
}

/**
 * 機種清單由 SOP 同步：每個 SOP 機種若尚無對應的標準工時紀錄，自動建立一筆
 * (工序清單依 SOP 工序展開，工時初始為 0，待使用者逐工序填入)。
 * 若 SOP 工序有異動(新增/刪除工序)，同步補上缺少的工序、移除已刪除的工序，
 * 但保留使用者已填寫的工時數值。
 */
async function syncStandardTimesFromSop(times: StandardTimeEntry[], sops: SopDocument[]): Promise<void> {
  const byModel = new Map(times.map((t) => [t.modelName, t]));
  for (const sop of sops) {
    const existing = byModel.get(sop.modelName);
    const sortedSteps = [...sop.steps].sort((a, b) => a.order - b.order);
    if (!existing) {
      const entry: StandardTimeEntry = {
        id: genId(),
        modelName: sop.modelName,
        sopId: sop.id,
        stepTimes: sortedSteps.map((s) => ({ sopStepId: s.id, station: s.station, process: s.process, standardTimeSec: s.standardTimeSec || 0 })),
        note: '',
      };
      await dbPut('standardTimes', entry);
    } else {
      // reconcile steps: keep existing time values, add new steps, drop removed steps
      const existingBySopStepId = new Map(existing.stepTimes.map((st) => [st.sopStepId, st]));
      const reconciled: StandardStepTime[] = sortedSteps.map((s) => {
        const prev = existingBySopStepId.get(s.id);
        return {
          sopStepId: s.id,
          station: s.station,
          process: s.process,
          standardTimeSec: prev ? prev.standardTimeSec : s.standardTimeSec || 0,
        };
      });
      const changed =
        reconciled.length !== existing.stepTimes.length ||
        reconciled.some((r, i) => r.sopStepId !== existing.stepTimes[i]?.sopStepId || r.station !== existing.stepTimes[i]?.station || r.process !== existing.stepTimes[i]?.process);
      if (changed || existing.sopId !== sop.id) {
        await dbPut('standardTimes', { ...existing, sopId: sop.id, stepTimes: reconciled });
      }
    }
  }
}

function totalSeconds(entry: StandardTimeEntry): number {
  return entry.stepTimes.reduce((sum, s) => sum + (s.standardTimeSec || 0), 0);
}

function renderLaborPlanView(times: StandardTimeEntry[], plans: LaborPlanInput[]): string {
  const timeRows = times.map((t) => ({
    id: t.id,
    modelName: t.modelName,
    stepCount: t.stepTimes.length,
    totalTime: formatNumber(totalSeconds(t), 0) + ' 秒',
    note: t.note || '',
  }));

  const latestPlan = plans.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

  return `
    <div class="tabs">
      <button class="tab-btn active" data-tab="standard">標準工時設定</button>
      <button class="tab-btn" data-tab="calc">工時計算</button>
    </div>

    <div id="tab-standard">
      <div class="hint-text" style="margin-bottom:10px;">機種清單由「SOP 管理」自動同步帶入，工序數依該機種 SOP 工序數計算。請點擊「編輯」逐工序填入完成工時。</div>
      <div class="card">
        <div class="card-title">標準工時清單</div>
        ${renderTable({
          columns: [
            { key: 'modelName', label: '機種' },
            { key: 'stepCount', label: '工序數' },
            { key: 'totalTime', label: '總工時' },
            { key: 'note', label: '備註' },
          ],
          rows: timeRows,
          emptyText: '尚無機種資料，請先於「SOP 管理」新增機種的 SOP',
          rowActions: (row) => `<button class="btn btn-sm" data-action="edit" data-id="${row.id}">編輯</button>`,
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

function bindLaborPlanEvents(root: HTMLElement, times: StandardTimeEntry[], sops: SopDocument[]): void {
  root.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      root.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const tab = btn.dataset.tab;
      (root.querySelector('#tab-standard') as HTMLElement).style.display = tab === 'standard' ? 'block' : 'none';
      (root.querySelector('#tab-calc') as HTMLElement).style.display = tab === 'calc' ? 'block' : 'none';
    });
  });

  root.querySelectorAll<HTMLButtonElement>('[data-action="edit"]').forEach((btn) => {
    btn.addEventListener('click', () => openStepTimeEditor(root, btn.dataset.id!));
  });

  root.querySelector('#btn-calc')?.addEventListener('click', async () => {
    const modelName = (root.querySelector('#calc-model') as HTMLInputElement).value;
    const plannedQty = Number((root.querySelector('#calc-qty') as HTMLInputElement).value) || 0;
    const workDays = Number((root.querySelector('#calc-days') as HTMLInputElement).value) || 1;
    const shiftsPerDay = Number((root.querySelector('#calc-shifts') as HTMLInputElement).value) || 1;
    const hoursPerShift = Number((root.querySelector('#calc-hours') as HTMLInputElement).value) || 8;
    const headcount = Number((root.querySelector('#calc-headcount') as HTMLInputElement).value) || 1;

    const entry = times.find((t) => t.modelName === modelName);
    const totalStandardSecPerUnit = entry ? totalSeconds(entry) : 0;
    const totalStandardHours = (totalStandardSecPerUnit * plannedQty) / 3600;
    const availableHours = workDays * shiftsPerDay * hoursPerShift * headcount;
    const requiredHeadcount = workDays * shiftsPerDay * hoursPerShift > 0 ? Math.ceil(totalStandardHours / (workDays * shiftsPerDay * hoursPerShift)) : 0;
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
    if (!entry) {
      resultDiv.innerHTML = `<div class="empty-state">找不到機種「${escapeHtml(modelName)}」的標準工時設定，請先確認該機種已建立 SOP</div>`;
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

// ---------- Step time editor (點編輯後，逐工序填入完成工時) ----------

async function openStepTimeEditor(root: HTMLElement, entryId: string): Promise<void> {
  const entry = await dbGet<StandardTimeEntry>('standardTimes', entryId);
  if (!entry) return;
  let stepTimes = [...entry.stepTimes];

  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-box modal-wide">
      <div class="modal-header">
        <div class="modal-title">標準工時 - ${escapeHtml(entry.modelName)}</div>
        <button class="modal-close" id="st-close">&times;</button>
      </div>
      <div class="field"><label>備註</label><textarea id="st-note" rows="2">${escapeHtml(entry.note || '')}</textarea></div>
      <div class="card-title" style="font-size:13px;">工序工時明細 (依 SOP 工序順序列出，請逐工序填入完成工時)</div>
      <div id="step-time-table"></div>
      <div class="hint-text" id="st-total" style="margin-top:8px; font-weight:600;"></div>
      <div class="modal-footer">
        <button class="btn" id="st-cancel">取消</button>
        <button class="btn btn-primary" id="st-save">儲存</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  function renderStepTable() {
    const container = modal.querySelector('#step-time-table')!;
    if (stepTimes.length === 0) {
      container.innerHTML = '<div class="empty-state">此機種的 SOP 尚無工序，請先至「SOP 管理」新增工序</div>';
    } else {
      container.innerHTML = `
        <div class="table-scroll">
          <table class="data-table">
            <thead><tr><th>順序</th><th>作業站</th><th>工序</th><th>完成工時(秒)</th><th class="col-actions">操作</th></tr></thead>
            <tbody>
              ${stepTimes
                .map(
                  (s, idx) => `
                <tr data-step-row="${s.sopStepId}">
                  <td>${idx + 1}</td>
                  <td>${escapeHtml(s.station)}</td>
                  <td>${escapeHtml(s.process)}</td>
                  <td><input type="number" class="step-time-input" data-step-id="${s.sopStepId}" value="${s.standardTimeSec}" style="width:100px;" /></td>
                  <td class="col-actions"><button class="btn btn-sm" data-apply-step="${s.sopStepId}">修改</button></td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
      container.querySelectorAll<HTMLButtonElement>('[data-apply-step]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const sopStepId = btn.dataset.applyStep!;
          const input = container.querySelector<HTMLInputElement>(`.step-time-input[data-step-id="${sopStepId}"]`);
          const st = stepTimes.find((s) => s.sopStepId === sopStepId);
          if (st && input) {
            st.standardTimeSec = Number(input.value) || 0;
            updateTotal();
            alert('已更新此工序工時 (請記得按下方「儲存」以完整保存)');
          }
        });
      });
    }
    updateTotal();
  }

  function updateTotal() {
    const total = stepTimes.reduce((sum, s) => sum + (s.standardTimeSec || 0), 0);
    const totalDiv = modal.querySelector('#st-total')!;
    totalDiv.textContent = `總工時：${total} 秒`;
  }

  renderStepTable();
  const close = () => modal.remove();
  modal.querySelector('#st-close')?.addEventListener('click', close);
  modal.querySelector('#st-cancel')?.addEventListener('click', close);
  modal.querySelector('#st-save')?.addEventListener('click', async () => {
    // sync any un-applied input values before saving
    modal.querySelectorAll<HTMLInputElement>('.step-time-input').forEach((input) => {
      const st = stepTimes.find((s) => s.sopStepId === input.dataset.stepId);
      if (st) st.standardTimeSec = Number(input.value) || 0;
    });
    const updated: StandardTimeEntry = {
      ...entry,
      note: (modal.querySelector('#st-note') as HTMLTextAreaElement).value,
      stepTimes,
    };
    await dbPut('standardTimes', updated);
    close();
    mountLaborPlanPage(root);
  });
}
