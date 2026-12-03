// ============================================================
// 模組 7: 設定 (人員資格權限設定, 自訂資格欄位, 公司品牌設定, 資料備份)
// ============================================================
import type { Operator, Qualification, CustomQualificationField, QualificationFieldType, StationRole } from '../../types';
import { dbGetAll, dbPut, dbDelete, dbExportAll, dbImportAll } from '../../db';
import { genId } from '../../utils/id';
import { nowIso, formatDate, escapeHtml } from '../../utils/format';
import { renderTable } from '../../components/table';
import { exportRowsToExcel, readExcelFile, triggerFilePicker } from '../../utils/excel';
import { renderShell, bindShellEvents, setPageTitle, readFileAsDataUrl, updateCompanyBranding } from '../../components/layout';
import { getCompanySettings, getCurrentUserName, setCurrentUserName } from '../../store';

const STATION_ROLES: StationRole[] = ['作業員', '測試員', '前加工', '組立', '包裝', '重工', '維修', '物料', '其他'];
const FIELD_TYPE_LABEL: Record<QualificationFieldType, string> = {
  text: '文字',
  number: '數字',
  date: '日期',
  boolean: '是/否',
  select: '下拉選單',
};

export async function mountSettingsPage(root: HTMLElement): Promise<void> {
  const [operators, qualifications, customFields] = await Promise.all([
    dbGetAll<Operator>('operators'),
    dbGetAll<Qualification>('qualifications'),
    dbGetAll<CustomQualificationField>('customFields'),
  ]);
  root.innerHTML = renderShell(renderSettingsView(operators, qualifications, customFields));
  bindShellEvents(root);
  setPageTitle(root, '設定');
  bindSettingsEvents(root, operators, qualifications, customFields);
}

function renderSettingsView(operators: Operator[], qualifications: Qualification[], customFields: CustomQualificationField[]): string {
  const settings = getCompanySettings();

  const opRows = operators.map((o) => ({
    id: o.id,
    employeeNo: o.employeeNo,
    name: o.name,
    roles: o.roles.join(', '),
    qualCount: o.qualificationIds.length,
    active: o.active ? '<span class="badge badge-success">在職</span>' : '<span class="badge badge-neutral">停用</span>',
  }));

  const qualRows = qualifications.map((q) => ({
    id: q.id,
    name: q.name,
    role: q.role || '-',
    expiryDate: q.expiryDate ? formatDate(q.expiryDate) : '-',
    note: q.note || '',
  }));

  const fieldRows = customFields.map((f) => ({
    id: f.id,
    label: f.label,
    type: FIELD_TYPE_LABEL[f.type],
    options: f.options?.join(', ') || '-',
  }));

  return `
    <div class="tabs">
      <button class="tab-btn active" data-tab="branding">公司品牌</button>
      <button class="tab-btn" data-tab="operators">人員資格權限</button>
      <button class="tab-btn" data-tab="qualifications">資格清單</button>
      <button class="tab-btn" data-tab="fields">自訂資格欄位</button>
      <button class="tab-btn" data-tab="data">資料備份 / 還原</button>
    </div>

    <div id="tab-branding">
      <div class="card">
        <div class="card-title">公司名稱與 Logo</div>
        <div class="field"><label>公司名稱</label><input id="st-company-name" value="${escapeHtml(settings.companyName)}" /></div>
        <div class="field">
          <label>公司 Logo</label>
          <div style="display:flex; align-items:center; gap:12px;">
            ${settings.logoDataUrl ? `<img src="${settings.logoDataUrl}" style="width:48px;height:48px;border-radius:8px;border:1px solid #dfe4ea;object-fit:contain;background:#fff;" />` : '<div class="hint-text">尚未上傳 Logo</div>'}
            <button class="btn btn-sm" id="btn-upload-logo">上傳 Logo</button>
          </div>
          <div class="hint-text">支援 PNG / JPG / SVG，建議尺寸 128x128px 以上</div>
        </div>
        <button class="btn btn-primary" id="btn-save-branding">儲存品牌設定</button>
      </div>
      <div class="card">
        <div class="card-title">目前操作人員 (用於紀錄確認/勾選人員)</div>
        <div class="field"><label>姓名</label><input id="st-current-user" value="${escapeHtml(getCurrentUserName())}" /></div>
        <button class="btn btn-primary" id="btn-save-user">儲存</button>
      </div>
    </div>

    <div id="tab-operators" style="display:none;">
      <div class="toolbar"><button class="btn btn-primary" id="btn-new-operator">+ 新增人員</button></div>
      <div class="card">
        ${renderTable({
          columns: [
            { key: 'employeeNo', label: '員工編號' },
            { key: 'name', label: '姓名' },
            { key: 'roles', label: '可擔任站別' },
            { key: 'qualCount', label: '持有資格數' },
            { key: 'active', label: '狀態', render: (r: any) => r.active },
          ],
          rows: opRows,
          emptyText: '尚無人員資料',
          rowActions: (row) => `
            <button class="btn btn-sm" data-action="edit-op" data-id="${row.id}">編輯</button>
            <button class="btn btn-sm btn-danger" data-action="delete-op" data-id="${row.id}">刪除</button>
          `,
        })}
      </div>
    </div>

    <div id="tab-qualifications" style="display:none;">
      <div class="toolbar">
        <button class="btn btn-primary" id="btn-new-qual">+ 新增資格</button>
        <button class="btn" id="btn-import-qual">匯入資格清單 (Excel)</button>
      </div>
      <div class="card">
        ${renderTable({
          columns: [
            { key: 'name', label: '資格名稱' },
            { key: 'role', label: '對應站別' },
            { key: 'expiryDate', label: '到期日' },
            { key: 'note', label: '備註' },
          ],
          rows: qualRows,
          emptyText: '尚無資格資料',
          rowActions: (row) => `
            <button class="btn btn-sm" data-action="edit-qual" data-id="${row.id}">編輯</button>
            <button class="btn btn-sm btn-danger" data-action="delete-qual" data-id="${row.id}">刪除</button>
          `,
        })}
      </div>
    </div>

    <div id="tab-fields" style="display:none;">
      <div class="toolbar"><button class="btn btn-primary" id="btn-new-field">+ 新增自訂欄位</button></div>
      <div class="card">
        <div class="hint-text" style="margin-bottom:10px;">自訂資格欄位可用於資格清單紀錄額外資訊，例如發證單位、證號等。</div>
        ${renderTable({
          columns: [
            { key: 'label', label: '欄位名稱' },
            { key: 'type', label: '類型' },
            { key: 'options', label: '選項 (下拉選單用)' },
          ],
          rows: fieldRows,
          emptyText: '尚無自訂欄位',
          rowActions: (row) => `<button class="btn btn-sm btn-danger" data-action="delete-field" data-id="${row.id}">刪除</button>`,
        })}
      </div>
    </div>

    <div id="tab-data" style="display:none;">
      <div class="card">
        <div class="card-title">資料備份與還原</div>
        <div class="hint-text" style="margin-bottom:12px;">本系統所有資料皆儲存於您目前使用的瀏覽器中 (離線運作)。建議定期匯出備份，避免清除瀏覽器資料時遺失。</div>
        <button class="btn btn-primary" id="btn-export-all">匯出全部資料備份 (JSON)</button>
        <button class="btn" id="btn-import-all" style="margin-left:8px;">還原資料備份 (JSON)</button>
      </div>
    </div>
  `;
}

function bindSettingsEvents(
  root: HTMLElement,
  operators: Operator[],
  qualifications: Qualification[],
  customFields: CustomQualificationField[]
): void {
  const tabs = ['branding', 'operators', 'qualifications', 'fields', 'data'];
  root.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      root.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const tab = btn.dataset.tab;
      tabs.forEach((t) => {
        const el = root.querySelector(`#tab-${t}`) as HTMLElement | null;
        if (el) el.style.display = t === tab ? 'block' : 'none';
      });
    });
  });

  // Branding
  let pendingLogoDataUrl: string | undefined;
  root.querySelector('#btn-upload-logo')?.addEventListener('click', () => {
    triggerFilePicker('image/png,image/jpeg,image/svg+xml,image/webp', async (file) => {
      pendingLogoDataUrl = await readFileAsDataUrl(file);
      const preview = root.querySelector('#btn-upload-logo')!.parentElement!;
      const img = preview.querySelector('img');
      if (img) {
        img.setAttribute('src', pendingLogoDataUrl);
      } else {
        const newImg = document.createElement('img');
        newImg.src = pendingLogoDataUrl;
        newImg.style.cssText = 'width:48px;height:48px;border-radius:8px;border:1px solid #dfe4ea;object-fit:contain;background:#fff;';
        preview.insertBefore(newImg, preview.firstChild);
      }
    });
  });
  root.querySelector('#btn-save-branding')?.addEventListener('click', () => {
    const name = (root.querySelector('#st-company-name') as HTMLInputElement).value || '生產管理系統';
    updateCompanyBranding(name, pendingLogoDataUrl);
    mountSettingsPage(root);
  });
  root.querySelector('#btn-save-user')?.addEventListener('click', () => {
    setCurrentUserName((root.querySelector('#st-current-user') as HTMLInputElement).value);
    alert('已儲存');
  });

  // Operators
  root.querySelector('#btn-new-operator')?.addEventListener('click', () => openOperatorEditor(root, qualifications));
  root.querySelectorAll<HTMLButtonElement>('[data-action="edit-op"]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      const op = operators.find((o) => o.id === btn.dataset.id);
      openOperatorEditor(root, qualifications, op);
    })
  );
  root.querySelectorAll<HTMLButtonElement>('[data-action="delete-op"]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      if (confirm('確定要刪除此人員嗎？')) {
        await dbDelete('operators', btn.dataset.id!);
        mountSettingsPage(root);
      }
    })
  );

  // Qualifications
  root.querySelector('#btn-new-qual')?.addEventListener('click', () => openQualEditor(root, customFields));
  root.querySelector('#btn-import-qual')?.addEventListener('click', () => importQualifications(root));
  root.querySelectorAll<HTMLButtonElement>('[data-action="edit-qual"]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      const q = qualifications.find((x) => x.id === btn.dataset.id);
      openQualEditor(root, customFields, q);
    })
  );
  root.querySelectorAll<HTMLButtonElement>('[data-action="delete-qual"]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      if (confirm('確定要刪除此資格嗎？')) {
        await dbDelete('qualifications', btn.dataset.id!);
        mountSettingsPage(root);
      }
    })
  );

  // Custom fields
  root.querySelector('#btn-new-field')?.addEventListener('click', () => openFieldEditor(root));
  root.querySelectorAll<HTMLButtonElement>('[data-action="delete-field"]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      if (confirm('確定要刪除此欄位嗎？')) {
        await dbDelete('customFields', btn.dataset.id!);
        mountSettingsPage(root);
      }
    })
  );

  // Data backup/restore
  root.querySelector('#btn-export-all')?.addEventListener('click', async () => {
    const data = await dbExportAll();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `production_data_backup_${nowIso().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });
  root.querySelector('#btn-import-all')?.addEventListener('click', () => {
    triggerFilePicker('.json', (file) => {
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const data = JSON.parse(reader.result as string);
          await dbImportAll(data);
          alert('資料還原完成');
          mountSettingsPage(root);
        } catch (err) {
          alert('還原失敗：檔案格式錯誤');
        }
      };
      reader.readAsText(file);
    });
  });
}

// ---------- Operator editor ----------

function newOperator(): Operator {
  return { id: genId(), employeeNo: '', name: '', roles: [], qualificationIds: [], active: true, createdAt: nowIso(), updatedAt: nowIso() };
}

function openOperatorEditor(root: HTMLElement, qualifications: Qualification[], existing?: Operator): void {
  const op = existing || newOperator();
  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-box">
      <div class="modal-header">
        <div class="modal-title">${existing ? '編輯人員' : '新增人員'}</div>
        <button class="modal-close" id="op-close">&times;</button>
      </div>
      <div class="field-row">
        <div class="field"><label>員工編號</label><input id="op-no" value="${escapeHtml(op.employeeNo)}" /></div>
        <div class="field"><label>姓名</label><input id="op-name" value="${escapeHtml(op.name)}" /></div>
      </div>
      <div class="field">
        <label>可擔任站別 (可多選)</label>
        <div style="display:flex; flex-wrap:wrap; gap:10px;">
          ${STATION_ROLES.map(
            (r) => `<label style="display:flex;align-items:center;gap:4px;font-weight:400;"><input type="checkbox" class="op-role" value="${r}" ${op.roles.includes(r) ? 'checked' : ''}/> ${r}</label>`
          ).join('')}
        </div>
      </div>
      <div class="field">
        <label>持有資格 (需具備才能操作)</label>
        <div style="display:flex; flex-wrap:wrap; gap:10px; max-height:140px; overflow-y:auto; border:1px solid #dfe4ea; border-radius:6px; padding:8px;">
          ${
            qualifications.length === 0
              ? '<div class="hint-text">尚無資格資料，請先於「資格清單」頁籤新增</div>'
              : qualifications
                  .map(
                    (q) => `<label style="display:flex;align-items:center;gap:4px;font-weight:400;"><input type="checkbox" class="op-qual" value="${q.id}" ${op.qualificationIds.includes(q.id) ? 'checked' : ''}/> ${escapeHtml(q.name)}</label>`
                  )
                  .join('')
          }
        </div>
      </div>
      <div class="checkbox-row" style="margin-top:10px;"><input type="checkbox" id="op-active" ${op.active ? 'checked' : ''} /><label style="margin:0;">在職 (啟用)</label></div>
      <div class="modal-footer">
        <button class="btn" id="op-cancel">取消</button>
        <button class="btn btn-primary" id="op-save">儲存</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  const close = () => modal.remove();
  modal.querySelector('#op-close')?.addEventListener('click', close);
  modal.querySelector('#op-cancel')?.addEventListener('click', close);
  modal.querySelector('#op-save')?.addEventListener('click', async () => {
    const roles = Array.from(modal.querySelectorAll<HTMLInputElement>('.op-role:checked')).map((el) => el.value as StationRole);
    const qualificationIds = Array.from(modal.querySelectorAll<HTMLInputElement>('.op-qual:checked')).map((el) => el.value);
    const updated: Operator = {
      ...op,
      employeeNo: (modal.querySelector('#op-no') as HTMLInputElement).value,
      name: (modal.querySelector('#op-name') as HTMLInputElement).value,
      roles,
      qualificationIds,
      active: (modal.querySelector('#op-active') as HTMLInputElement).checked,
      updatedAt: nowIso(),
    };
    await dbPut('operators', updated);
    close();
    mountSettingsPage(root);
  });
}

// ---------- Qualification editor ----------

function newQualification(): Qualification {
  return { id: genId(), name: '', customFieldValues: {} };
}

function openQualEditor(root: HTMLElement, customFields: CustomQualificationField[], existing?: Qualification): void {
  const qual = existing || newQualification();
  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-box">
      <div class="modal-header">
        <div class="modal-title">${existing ? '編輯資格' : '新增資格'}</div>
        <button class="modal-close" id="q-close">&times;</button>
      </div>
      <div class="field"><label>資格名稱</label><input id="q-name" value="${escapeHtml(qual.name)}" /></div>
      <div class="field">
        <label>對應站別</label>
        <select id="q-role"><option value="">(不限)</option>${STATION_ROLES.map((r) => `<option value="${r}" ${qual.role === r ? 'selected' : ''}>${r}</option>`).join('')}</select>
      </div>
      <div class="field"><label>到期日</label><input id="q-expiry" type="date" value="${qual.expiryDate || ''}" /></div>
      ${customFields
        .map(
          (f) => `
        <div class="field">
          <label>${escapeHtml(f.label)}</label>
          <input class="q-custom-field" data-field-id="${f.id}" data-type="${f.type}" value="${escapeHtml(qual.customFieldValues?.[f.id] || '')}" />
        </div>
      `
        )
        .join('')}
      <div class="field"><label>備註</label><textarea id="q-note" rows="2">${escapeHtml(qual.note || '')}</textarea></div>
      <div class="modal-footer">
        <button class="btn" id="q-cancel">取消</button>
        <button class="btn btn-primary" id="q-save">儲存</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  const close = () => modal.remove();
  modal.querySelector('#q-close')?.addEventListener('click', close);
  modal.querySelector('#q-cancel')?.addEventListener('click', close);
  modal.querySelector('#q-save')?.addEventListener('click', async () => {
    const customFieldValues: Record<string, string> = {};
    modal.querySelectorAll<HTMLInputElement>('.q-custom-field').forEach((el) => {
      customFieldValues[el.dataset.fieldId!] = el.value;
    });
    const updated: Qualification = {
      ...qual,
      name: (modal.querySelector('#q-name') as HTMLInputElement).value,
      role: ((modal.querySelector('#q-role') as HTMLSelectElement).value || undefined) as StationRole | undefined,
      expiryDate: (modal.querySelector('#q-expiry') as HTMLInputElement).value || undefined,
      note: (modal.querySelector('#q-note') as HTMLTextAreaElement).value,
      customFieldValues,
    };
    await dbPut('qualifications', updated);
    close();
    mountSettingsPage(root);
  });
}

function importQualifications(root: HTMLElement): void {
  triggerFilePicker('.xlsx,.xls,.csv', async (file) => {
    try {
      const rows = await readExcelFile(file);
      let count = 0;
      for (const row of rows) {
        const qual: Qualification = {
          id: genId(),
          name: String(row['資格名稱'] ?? row['name'] ?? ''),
          role: (String(row['對應站別'] ?? row['role'] ?? '') || undefined) as StationRole | undefined,
          expiryDate: String(row['到期日'] ?? row['expiryDate'] ?? '') || undefined,
          note: String(row['備註'] ?? row['note'] ?? ''),
        };
        if (qual.name) {
          await dbPut('qualifications', qual);
          count++;
        }
      }
      alert(`成功匯入 ${count} 筆資格資料`);
      mountSettingsPage(root);
    } catch (err) {
      alert('匯入失敗：' + (err as Error).message);
    }
  });
}

// ---------- Custom field editor ----------

function openFieldEditor(root: HTMLElement): void {
  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-box">
      <div class="modal-header">
        <div class="modal-title">新增自訂資格欄位</div>
        <button class="modal-close" id="fl-close">&times;</button>
      </div>
      <div class="field"><label>欄位名稱</label><input id="fl-label" /></div>
      <div class="field">
        <label>類型</label>
        <select id="fl-type">
          ${Object.entries(FIELD_TYPE_LABEL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}
        </select>
      </div>
      <div class="field" id="fl-options-wrap" style="display:none;">
        <label>選項 (以逗號分隔)</label>
        <input id="fl-options" placeholder="例如：初級,中級,高級" />
      </div>
      <div class="modal-footer">
        <button class="btn" id="fl-cancel">取消</button>
        <button class="btn btn-primary" id="fl-save">儲存</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  const typeSelect = modal.querySelector('#fl-type') as HTMLSelectElement;
  const optionsWrap = modal.querySelector('#fl-options-wrap') as HTMLElement;
  typeSelect.addEventListener('change', () => {
    optionsWrap.style.display = typeSelect.value === 'select' ? 'block' : 'none';
  });
  const close = () => modal.remove();
  modal.querySelector('#fl-close')?.addEventListener('click', close);
  modal.querySelector('#fl-cancel')?.addEventListener('click', close);
  modal.querySelector('#fl-save')?.addEventListener('click', async () => {
    const label = (modal.querySelector('#fl-label') as HTMLInputElement).value;
    if (!label) {
      alert('請輸入欄位名稱');
      return;
    }
    const type = typeSelect.value as QualificationFieldType;
    const optionsRaw = (modal.querySelector('#fl-options') as HTMLInputElement).value;
    const field: CustomQualificationField = {
      id: genId(),
      label,
      type,
      options: type === 'select' ? optionsRaw.split(',').map((s) => s.trim()).filter(Boolean) : undefined,
    };
    await dbPut('customFields', field);
    close();
    mountSettingsPage(root);
  });
}
