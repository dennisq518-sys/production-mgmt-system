// ============================================================
// 應用程式外框: 側邊導覽 + 頁首 (Logo / 公司名稱)
// ============================================================
import { getCompanySettings, saveCompanySettings } from '../store';
import { escapeHtml } from '../utils/format';
import { currentPath, navigate } from '../router';

export interface NavItem {
  path: string;
  label: string;
  icon: string; // inline svg path id, kept simple
}

export const NAV_ITEMS: NavItem[] = [
  { path: '/process/bom', label: '製程作業 - BOM', icon: 'layers' },
  { path: '/process/sop', label: '製程作業 - SOP', icon: 'list' },
  { path: '/process/clearance', label: '製程作業 - 上線點檢', icon: 'check' },
  { path: '/dispatch', label: '派工系統', icon: 'users' },
  { path: '/labor-plan', label: '工時計劃', icon: 'clock' },
  { path: '/station-board', label: '站點 / 工單看板', icon: 'grid' },
  { path: '/yield', label: '良率與產出目標', icon: 'chart' },
  { path: '/routing', label: '途程設置', icon: 'route' },
  { path: '/settings', label: '設定', icon: 'gear' },
];

function iconSvg(name: string): string {
  const icons: Record<string, string> = {
    layers: '<path d="M12 2 2 7l10 5 10-5-10-5Z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/>',
    list: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
    check: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
    chart: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
    route: '<circle cx="6" cy="19" r="3"/><circle cx="18" cy="5" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
  };
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="nav-icon">${icons[name] || ''}</svg>`;
}

export function renderShell(contentHtml: string): string {
  const settings = getCompanySettings();
  const active = currentPath();

  const navHtml = NAV_ITEMS.map((item) => {
    const isActive = active === item.path || (item.path !== '/' && active.startsWith(item.path));
    return `
      <a href="#${item.path}" class="nav-item ${isActive ? 'active' : ''}" data-path="${item.path}">
        ${iconSvg(item.icon)}
        <span>${escapeHtml(item.label)}</span>
      </a>
    `;
  }).join('');

  const logoHtml = settings.logoDataUrl
    ? `<img src="${settings.logoDataUrl}" alt="logo" class="company-logo" />`
    : `<div class="company-logo-placeholder">${escapeHtml(settings.companyName.slice(0, 1) || 'P')}</div>`;

  return `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="brand">
          ${logoHtml}
          <span class="brand-name">${escapeHtml(settings.companyName)}</span>
        </div>
        <nav class="nav-list">${navHtml}</nav>
        <div class="sidebar-footer">生產管理系統 · 離線版</div>
      </aside>
      <div class="main-area">
        <header class="topbar">
          <div class="topbar-title" id="page-title"></div>
        </header>
        <main class="page-content">${contentHtml}</main>
      </div>
    </div>
  `;
}

export function bindShellEvents(root: HTMLElement): void {
  root.querySelectorAll<HTMLAnchorElement>('.nav-item').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const path = a.dataset.path;
      if (path) navigate(path);
    });
  });
}

export function setPageTitle(root: HTMLElement, title: string): void {
  const el = root.querySelector('#page-title');
  if (el) el.textContent = title;
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function updateCompanyBranding(companyName: string, logoDataUrl?: string): void {
  saveCompanySettings({ companyName, ...(logoDataUrl ? { logoDataUrl } : {}) });
}
