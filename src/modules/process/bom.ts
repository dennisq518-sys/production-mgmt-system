// ============================================================
// 模組 1a: BOM 管理 (匯入/匯出、版本比對、上線用料勾選確認)
// ============================================================
import type { BomDocument, BomLine, BomComparisonResult, BomDiffItem, MaterialConfirmation } from '../../types';
import { dbGetAll, dbPut, dbDelete, dbGet } from '../../db';
import { genId } from '../../utils/id';
import { nowIso, formatDateTime, escapeHtml } from '../../utils/format';
import { renderTable } from '../../components/table';
import { exportRowsToExcel, readExcelFile, triggerFilePicker } from '../../utils/excel';
import { renderShell, bindShellEvents, setPageTitle } from '../../components/layout';
import { getCurrentUserName } from '../../store';

const BOM_COLUMN_MAP: Record<string, keyof BomLine> = {
  '項次': 'seq',
  '母階': 'parentLevel',
  '子階': 'childLevel',
  '料號': 'partNo',
  '品名': 'partName',
  '版本': 'version',
  '用量': 'qtyPer',
  '自訂欄位1': 'custom1',
  '自訂欄位2': 'custom2',
  '自訂欄位3': 'custom3',
  '備註': 'note',
};

export async function mountBomPage(root: HTMLElement): Promise<void> {
  const boms = await dbGetAll<BomDocument>('bomDocuments');
  root.innerHTML = renderShell(renderBomListView(boms));
  bindShellEvents(root);
  setPageTitle(root, '製程作業 - BOM 管理');
  bindBomListEvents(root);
}

function renderBomListView(boms: BomDocument[]): string {
  const rows = boms.map((b) => ({
    id: b.id,
    name: `${b.workOrderOrModel}_${b.masterPartNo}_${b.version}`,
    workOrderOrModel: b.workOrderOrModel,
    masterPartNo: b.masterPartNo,
    version: b.version,
    lineCount: b.lines.length,
    updatedAt: formatDateTime(b.updatedAt),
  }));

  return `
    <div class="toolbar">
      <button class="btn btn-primary" id="btn-new-bom">+ 新增 BOM</button>
      <button class="btn" id="btn-import-bom">匯入 BOM (Excel)</button>
      <button class="btn" id="btn-download-template">下載匯入範本</button>
      <div class="toolbar-spacer"></div>
      <button class="btn" id="btn-compare-bom">版本比對</button>
    </div>
    <div class="card">
      <div class="card-title">BOM 清單 (命名規則：工單/機種名稱_主料號_版本)</div>
      ${renderTable({
        columns: [
          { key: 'name', label: 'BOM 名稱' },
          { key: 'workOrderOrModel', label: '工單/機種名稱' },
          { key: 'masterPartNo', label: '主料號' },
          { key: 'version', label: '版本' },
          { key: 'lineCount', label: '展開項目數' },
          { key: 'updatedAt', label: '最後更新' },
        ],
        rows,
        emptyText: '尚無 BOM 資料，請新增或匯入',
        rowActions: (row) => `
          <button class="btn btn-sm" data-action="view" data-id="${row.id}">展開明細</button>
          <button class="btn btn-sm" data-action="confirm" data-id="${row.id}">上線用料確認</button>
          <button class="btn btn-sm" data-action="export" data-id="${row.id}">匯出</button>
          <button class="btn btn-sm btn-danger" data-action="delete" data-id="${row.id}">刪除</button>
        `,
      })}
    </div>
  `;
}

function bindBomListEvents(root: HTMLElement): void {
  root.querySelector('#btn-new-bom')?.addEventListener('click', () => openBomEditor(root));
  root.querySelector('#btn-import-bom')?.addEventListener('click', () => importBomFromExcel(root));
  root.querySelector('#btn-download-template')?.addEventListener('click', () => downloadBomTemplate());
  root.querySelector('#btn-compare-bom')?.addEventListener('click', () => openCompareModal(root));

  root.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id!;
      const action = btn.dataset.action!;
      if (action === 'view') return openBomEditor(root, id);
      if (action === 'confirm') return openMaterialConfirmModal(root, id);
      if (action === 'export') return exportBom(id);
      if (action === 'delete') {
        if (confirm('確定要刪除此 BOM 嗎？')) {
          await dbDelete('bomDocuments', id);
          mountBomPage(root);
        }
      }
    });
  });
}

// ---------- Import ----------

function downloadBomTemplate(): void {
  const sampleRows = [
    {
      '項次': 1,
      '母階': '0',
      '子階': '1',
      '料號': 'P-00001',
      '品名': '範例料件A',
      '版本': 'V1',
      '用量': 2,
      '自訂欄位1': '',
      '自訂欄位2': '',
      '自訂欄位3': '',
      '備註': '此為範例列，請替換成實際資料後匯入',
    },
  ];
  exportRowsToExcel(sampleRows, '工單或機種名稱_主料號_版本.xlsx', 'BOM');
}

function importBomFromExcel(root: HTMLElement): void {
  triggerFilePicker('.xlsx,.xls,.csv', async (file) => {
    try {
      const rows = await readExcelFile(file);
      if (rows.length === 0) {
        alert('檔案中沒有資料');
        return;
      }
      // Infer workOrderOrModel/masterPartNo/version from filename: name_masterpartno_version.xlsx
      const base = file.name.replace(/\.[^.]+$/, '');
      const parts = base.split('_');
      const workOrderOrModel = parts[0] || base;
      const masterPartNo = parts[1] || '';
      const version = parts[2] || 'V1';

      const lines: BomLine[] = rows.map((row, idx) => {
        const line: Partial<BomLine> = { id: genId() };
        for (const [col, field] of Object.entries(BOM_COLUMN_MAP)) {
          const raw = row[col];
          if (field === 'seq' || field === 'qtyPer') {
            (line as any)[field] = Number(raw) || (field === 'seq' ? idx + 1 : 0);
          } else {
            (line as any)[field] = raw !== undefined ? String(raw) : '';
          }
        }
        if (!line.seq) line.seq = idx + 1;
        return line as BomLine;
      });

      const bom: BomDocument = {
        id: genId(),
        workOrderOrModel,
        masterPartNo,
        version,
        lines,
        createdAt: nowIso(),
        updatedAt: nowIso(),
      };
      await dbPut('bomDocuments', bom);
      alert(`匯入成功：${lines.length} 筆料件資料`);
      mountBomPage(root);
    } catch (err) {
      alert('匯入失敗：' + (err as Error).message);
    }
  });
}

async function exportBom(bomId: string): Promise<void> {
  const bom = await dbGet<BomDocument>('bomDocuments', bomId);
  if (!bom) return;
  const rows = bom.lines.map((l) => ({
    '項次': l.seq,
    '母階': l.parentLevel,
    '子階': l.childLevel,
    '料號': l.partNo,
    '品名': l.partName,
    '版本': l.version,
    '用量': l.qtyPer,
    '自訂欄位1': l.custom1 || '',
    '自訂欄位2': l.custom2 || '',
    '自訂欄位3': l.custom3 || '',
    '備註': l.note || '',
  }));
  exportRowsToExcel(rows, `${bom.workOrderOrModel}_${bom.masterPartNo}_${bom.version}.xlsx`, 'BOM');
}

// ---------- BOM editor (view / create / edit lines) ----------

function openBomEditor(root: HTMLElement, bomId?: string): void {
  loadAndRenderEditor(root, bomId);
}

async function loadAndRenderEditor(root: HTMLElement, bomId?: string): Promise<void> {
  const bom: BomDocument = bomId
    ? (await dbGet<BomDocument>('bomDocuments', bomId)) || newBom()
    : newBom();

  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-box modal-wide">
      <div class="modal-header">
        <div class="modal-title">${bomId ? '編輯 BOM' : '新增 BOM'}</div>
        <button class="modal-close" id="bom-modal-close">&times;</button>
      </div>
      <div class="field-row">
        <div class="field">
          <label>工單/機種名稱</label>
          <input id="f-workorder" value="${escapeHtml(bom.workOrderOrModel)}" />
        </div>
        <div class="field">
          <label>主料號</label>
          <input id="f-masterpart" value="${escapeHtml(bom.masterPartNo)}" />
        </div>
        <div class="field">
          <label>版本</label>
          <input id="f-version" value="${escapeHtml(bom.version)}" />
        </div>
      </div>
      <div class="toolbar">
        <button class="btn btn-sm" id="btn-add-line">+ 新增項目</button>
      </div>
      <div id="lines-table"></div>
      <div class="modal-footer">
        <button class="btn" id="bom-cancel">取消</button>
        <button class="btn btn-primary" id="bom-save">儲存</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  let lines = [...bom.lines];

  function renderLines() {
    const container = modal.querySelector('#lines-table')!;
    container.innerHTML = renderTable({
      columns: [
        { key: 'seq', label: '項次', width: '60px' },
        { key: 'parentLevel', label: '母階' },
        { key: 'childLevel', label: '子階' },
        { key: 'partNo', label: '料號' },
        { key: 'partName', label: '品名' },
        { key: 'version', label: '版本' },
        { key: 'qtyPer', label: '用量' },
        { key: 'custom1', label: '自訂1' },
        { key: 'custom2', label: '自訂2' },
        { key: 'custom3', label: '自訂3' },
        { key: 'note', label: '備註' },
      ],
      rows: lines as unknown as Record<string, unknown>[],
      rowActions: (row: any) => `<button class="btn btn-sm" data-edit-line="${row.id}">編輯</button> <button class="btn btn-sm btn-danger" data-del-line="${row.id}">刪除</button>`,
    });
    container.querySelectorAll<HTMLButtonElement>('[data-edit-line]').forEach((btn) => {
      btn.addEventListener('click', () => openLineEditor(btn.dataset.editLine!));
    });
    container.querySelectorAll<HTMLButtonElement>('[data-del-line]').forEach((btn) => {
      btn.addEventListener('click', () => {
        lines = lines.filter((l) => l.id !== btn.dataset.delLine);
        renderLines();
      });
    });
  }

  function openLineEditor(lineId?: string) {
    const existing = lines.find((l) => l.id === lineId);
    const line: BomLine = existing || {
      id: genId(),
      seq: lines.length + 1,
      parentLevel: '',
      childLevel: '',
      partNo: '',
      partName: '',
      version: '',
      qtyPer: 1,
      custom1: '',
      custom2: '',
      custom3: '',
      note: '',
    };
    const lineModal = document.createElement('div');
    lineModal.className = 'modal-backdrop';
    lineModal.innerHTML = `
      <div class="modal-box">
        <div class="modal-header">
          <div class="modal-title">${existing ? '編輯項目' : '新增項目'}</div>
          <button class="modal-close" id="line-close">&times;</button>
        </div>
        <div class="field-row">
          <div class="field"><label>項次</label><input id="l-seq" type="number" value="${line.seq}" /></div>
          <div class="field"><label>母階</label><input id="l-parent" value="${escapeHtml(line.parentLevel)}" /></div>
          <div class="field"><label>子階</label><input id="l-child" value="${escapeHtml(line.childLevel)}" /></div>
        </div>
        <div class="field-row">
          <div class="field"><label>料號</label><input id="l-partno" value="${escapeHtml(line.partNo)}" /></div>
          <div class="field"><label>品名</label><input id="l-partname" value="${escapeHtml(line.partName)}" /></div>
          <div class="field"><label>版本</label><input id="l-version" value="${escapeHtml(line.version)}" /></div>
        </div>
        <div class="field-row">
          <div class="field"><label>用量</label><input id="l-qty" type="number" step="0.01" value="${line.qtyPer}" /></div>
          <div class="field"><label>自訂欄位1</label><input id="l-c1" value="${escapeHtml(line.custom1 || '')}" /></div>
          <div class="field"><label>自訂欄位2</label><input id="l-c2" value="${escapeHtml(line.custom2 || '')}" /></div>
          <div class="field"><label>自訂欄位3</label><input id="l-c3" value="${escapeHtml(line.custom3 || '')}" /></div>
        </div>
        <div class="field"><label>備註</label><textarea id="l-note" rows="2">${escapeHtml(line.note || '')}</textarea></div>
        <div class="modal-footer">
          <button class="btn" id="line-cancel">取消</button>
          <button class="btn btn-primary" id="line-save">儲存</button>
        </div>
      </div>
    `;
    document.body.appendChild(lineModal);
    const close = () => lineModal.remove();
    lineModal.querySelector('#line-close')?.addEventListener('click', close);
    lineModal.querySelector('#line-cancel')?.addEventListener('click', close);
    lineModal.querySelector('#line-save')?.addEventListener('click', () => {
      const updated: BomLine = {
        ...line,
        seq: Number((lineModal.querySelector('#l-seq') as HTMLInputElement).value) || line.seq,
        parentLevel: (lineModal.querySelector('#l-parent') as HTMLInputElement).value,
        childLevel: (lineModal.querySelector('#l-child') as HTMLInputElement).value,
        partNo: (lineModal.querySelector('#l-partno') as HTMLInputElement).value,
        partName: (lineModal.querySelector('#l-partname') as HTMLInputElement).value,
        version: (lineModal.querySelector('#l-version') as HTMLInputElement).value,
        qtyPer: Number((lineModal.querySelector('#l-qty') as HTMLInputElement).value) || 0,
        custom1: (lineModal.querySelector('#l-c1') as HTMLInputElement).value,
        custom2: (lineModal.querySelector('#l-c2') as HTMLInputElement).value,
        custom3: (lineModal.querySelector('#l-c3') as HTMLInputElement).value,
        note: (lineModal.querySelector('#l-note') as HTMLTextAreaElement).value,
      };
      if (existing) {
        lines = lines.map((l) => (l.id === line.id ? updated : l));
      } else {
        lines.push(updated);
      }
      close();
      renderLines();
    });
  }

  renderLines();

  const close = () => modal.remove();
  modal.querySelector('#bom-modal-close')?.addEventListener('click', close);
  modal.querySelector('#bom-cancel')?.addEventListener('click', close);
  modal.querySelector('#btn-add-line')?.addEventListener('click', () => openLineEditor());
  modal.querySelector('#bom-save')?.addEventListener('click', async () => {
    const updatedBom: BomDocument = {
      ...bom,
      workOrderOrModel: (modal.querySelector('#f-workorder') as HTMLInputElement).value,
      masterPartNo: (modal.querySelector('#f-masterpart') as HTMLInputElement).value,
      version: (modal.querySelector('#f-version') as HTMLInputElement).value,
      lines,
      updatedAt: nowIso(),
    };
    await dbPut('bomDocuments', updatedBom);
    close();
    mountBomPage(root);
  });
}

function newBom(): BomDocument {
  return {
    id: genId(),
    workOrderOrModel: '',
    masterPartNo: '',
    version: 'V1',
    lines: [],
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
}

// ---------- Version comparison ----------

function openCompareModal(root: HTMLElement): void {
  dbGetAll<BomDocument>('bomDocuments').then((boms) => {
    const modal = document.createElement('div');
    modal.className = 'modal-backdrop';
    const options = (sel: string) =>
      boms.map((b) => `<option value="${b.id}">${escapeHtml(`${b.workOrderOrModel}_${b.masterPartNo}_${b.version}`)}</option>`).join('');
    modal.innerHTML = `
      <div class="modal-box">
        <div class="modal-header">
          <div class="modal-title">BOM 版本比對</div>
          <button class="modal-close" id="cmp-close">&times;</button>
        </div>
        <div class="field"><label>基準 BOM</label><select id="cmp-base">${options('base')}</select></div>
        <div class="field"><label>比對 BOM</label><select id="cmp-target">${options('target')}</select></div>
        <div id="cmp-result"></div>
        <div class="modal-footer">
          <button class="btn" id="cmp-cancel">關閉</button>
          <button class="btn btn-primary" id="cmp-run">執行比對</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    const close = () => modal.remove();
    modal.querySelector('#cmp-close')?.addEventListener('click', close);
    modal.querySelector('#cmp-cancel')?.addEventListener('click', close);
    modal.querySelector('#cmp-run')?.addEventListener('click', async () => {
      const baseId = (modal.querySelector('#cmp-base') as HTMLSelectElement).value;
      const targetId = (modal.querySelector('#cmp-target') as HTMLSelectElement).value;
      const base = boms.find((b) => b.id === baseId);
      const target = boms.find((b) => b.id === targetId);
      if (!base || !target) return;
      const diffs = diffBoms(base, target);
      const result: BomComparisonResult = {
        id: genId(),
        baseBomId: base.id,
        compareBomId: target.id,
        comparedAt: nowIso(),
        diffs,
      };
      await dbPut('bomComparisons', result);
      const resultDiv = modal.querySelector('#cmp-result')!;
      resultDiv.innerHTML = renderDiffTable(diffs);
    });
  });
}

function diffBoms(base: BomDocument, target: BomDocument): BomDiffItem[] {
  const baseMap = new Map(base.lines.map((l) => [l.partNo, l]));
  const targetMap = new Map(target.lines.map((l) => [l.partNo, l]));
  const allPartNos = new Set([...baseMap.keys(), ...targetMap.keys()]);
  const diffs: BomDiffItem[] = [];

  for (const partNo of allPartNos) {
    const baseLine = baseMap.get(partNo);
    const targetLine = targetMap.get(partNo);
    if (baseLine && !targetLine) {
      diffs.push({ partNo, status: 'removed', baseLine });
    } else if (!baseLine && targetLine) {
      diffs.push({ partNo, status: 'added', compareLine: targetLine });
    } else if (baseLine && targetLine) {
      const changedFields: string[] = [];
      (['partName', 'version', 'qtyPer', 'parentLevel', 'childLevel'] as const).forEach((f) => {
        if (String(baseLine[f]) !== String(targetLine[f])) changedFields.push(f);
      });
      diffs.push({
        partNo,
        status: changedFields.length > 0 ? 'changed' : 'same',
        baseLine,
        compareLine: targetLine,
        changedFields,
      });
    }
  }
  return diffs;
}

function renderDiffTable(diffs: BomDiffItem[]): string {
  const statusBadge: Record<string, string> = {
    added: '<span class="badge badge-success">新增</span>',
    removed: '<span class="badge badge-danger">刪除</span>',
    changed: '<span class="badge badge-warning">變更</span>',
    same: '<span class="badge badge-neutral">相同</span>',
  };
  const rows = diffs
    .filter((d) => d.status !== 'same')
    .map(
      (d) => `
      <tr>
        <td>${escapeHtml(d.partNo)}</td>
        <td>${statusBadge[d.status]}</td>
        <td>${escapeHtml(d.baseLine?.partName || '')}</td>
        <td>${escapeHtml(d.compareLine?.partName || '')}</td>
        <td>${escapeHtml((d.changedFields || []).join(', '))}</td>
      </tr>`
    )
    .join('');
  const sameCount = diffs.filter((d) => d.status === 'same').length;
  return `
    <div class="hint-text">共 ${diffs.length} 筆料號，相同 ${sameCount} 筆，差異 ${diffs.length - sameCount} 筆</div>
    <div class="table-scroll" style="margin-top:8px;">
      <table class="data-table">
        <thead><tr><th>料號</th><th>狀態</th><th>基準品名</th><th>比對品名</th><th>變更欄位</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="5" style="text-align:center;color:#64748b;">無差異項目</td></tr>'}</tbody>
      </table>
    </div>
  `;
}

// ---------- Material confirmation (上線用料勾選確認) ----------

async function openMaterialConfirmModal(root: HTMLElement, bomId: string): Promise<void> {
  const bom = await dbGet<BomDocument>('bomDocuments', bomId);
  if (!bom) return;

  const allConfirmations = await dbGetAll<MaterialConfirmation>('materialConfirmations');
  let confirmation = allConfirmations.find((c) => c.bomId === bomId);
  if (!confirmation) {
    confirmation = {
      id: genId(),
      bomId,
      items: bom.lines.map((l) => ({ id: genId(), bomLineId: l.id, partNo: l.partNo, checked: false })),
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
  }

  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-box modal-wide">
      <div class="modal-header">
        <div class="modal-title">上線用料勾選確認 - ${escapeHtml(bom.workOrderOrModel)}_${escapeHtml(bom.masterPartNo)}_${escapeHtml(bom.version)}</div>
        <button class="modal-close" id="mc-close">&times;</button>
      </div>
      <div id="mc-table"></div>
      <div class="modal-footer">
        <button class="btn" id="mc-cancel">取消</button>
        <button class="btn btn-primary" id="mc-save">儲存確認結果</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  function renderMcTable() {
    const container = modal.querySelector('#mc-table')!;
    const rows = confirmation!.items.map((item) => {
      const line = bom!.lines.find((l) => l.id === item.bomLineId);
      return `
        <tr>
          <td><input type="checkbox" data-item-id="${item.id}" ${item.checked ? 'checked' : ''} /></td>
          <td>${escapeHtml(item.partNo)}</td>
          <td>${escapeHtml(line?.partName || '')}</td>
          <td>${escapeHtml(line?.version || '')}</td>
          <td>${escapeHtml(String(line?.qtyPer ?? ''))}</td>
        </tr>
      `;
    }).join('');
    container.innerHTML = `
      <div class="table-scroll">
        <table class="data-table">
          <thead><tr><th>確認</th><th>料號</th><th>品名</th><th>版本</th><th>用量</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
    container.querySelectorAll<HTMLInputElement>('[data-item-id]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const item = confirmation!.items.find((i) => i.id === cb.dataset.itemId);
        if (item) {
          item.checked = cb.checked;
          item.checkedBy = cb.checked ? getCurrentUserName() || '未具名' : undefined;
          item.checkedAt = cb.checked ? nowIso() : undefined;
        }
      });
    });
  }

  renderMcTable();
  const close = () => modal.remove();
  modal.querySelector('#mc-close')?.addEventListener('click', close);
  modal.querySelector('#mc-cancel')?.addEventListener('click', close);
  modal.querySelector('#mc-save')?.addEventListener('click', async () => {
    confirmation!.updatedAt = nowIso();
    await dbPut('materialConfirmations', confirmation!);
    close();
    alert('已儲存上線用料確認結果');
  });
}
