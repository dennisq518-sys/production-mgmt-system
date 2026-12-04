// ============================================================
// 全域設定儲存 (公司名稱 / Logo) - 使用 localStorage
// ============================================================
import type { CompanySettings } from './types';

const SETTINGS_KEY = 'pms_company_settings';

const DEFAULT_SETTINGS: CompanySettings = {
  companyName: '生產管理系統',
  logoDataUrl: '',
  updatedAt: new Date().toISOString(),
};

export function getCompanySettings(): CompanySettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveCompanySettings(settings: Partial<CompanySettings>): CompanySettings {
  const merged: CompanySettings = {
    ...getCompanySettings(),
    ...settings,
    updatedAt: new Date().toISOString(),
  };
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged));
  window.dispatchEvent(new CustomEvent('pms:settings-changed', { detail: merged }));
  return merged;
}

// ---------- simple in-memory current-user (for QA-confirm / operator-recorded fields) ----------
const CURRENT_USER_KEY = 'pms_current_user_name';

export function getCurrentUserName(): string {
  return localStorage.getItem(CURRENT_USER_KEY) || '';
}

export function setCurrentUserName(name: string): void {
  localStorage.setItem(CURRENT_USER_KEY, name);
}
