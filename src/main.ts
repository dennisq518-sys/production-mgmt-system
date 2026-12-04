// ============================================================
// 應用程式入口：路由註冊
// ============================================================
import './style.css';
import { registerRoute, setNotFound, startRouter, navigate } from './router';
import { mountBomPage } from './modules/process/bom';
import { mountSopPage } from './modules/process/sop';
import { mountClearancePage } from './modules/process/clearance';
import { mountDispatchPage } from './modules/dispatch/dispatch';
import { mountLaborPlanPage } from './modules/laborPlan/laborPlan';
import { mountStationBoardPage } from './modules/stationBoard/stationBoard';
import { mountYieldPage } from './modules/yieldDashboard/yieldDashboard';
import { mountRoutingPage } from './modules/routing/routing';
import { mountSettingsPage } from './modules/settings/settings';

const app = document.getElementById('app')!;

registerRoute('/', () => navigate('/process/bom'));
registerRoute('/process/bom', () => mountBomPage(app));
registerRoute('/process/sop', () => mountSopPage(app));
registerRoute('/process/clearance', () => mountClearancePage(app));
registerRoute('/dispatch', () => mountDispatchPage(app));
registerRoute('/labor-plan', () => mountLaborPlanPage(app));
registerRoute('/station-board', () => mountStationBoardPage(app));
registerRoute('/yield', () => mountYieldPage(app));
registerRoute('/routing', () => mountRoutingPage(app));
registerRoute('/settings', () => mountSettingsPage(app));

setNotFound(() => navigate('/process/bom'));

startRouter();
