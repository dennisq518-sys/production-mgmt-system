// ============================================================
// 生產管理系統 - 共用型別定義 (Shared Type Definitions)
// ============================================================

export type ID = string;

// ---------- 0. 系統設定 / Settings ----------

export interface CompanySettings {
  companyName: string;
  logoDataUrl: string; // base64 data URL, stored locally
  updatedAt: string;
}

export type QualificationFieldType = 'text' | 'number' | 'date' | 'boolean' | 'select';

export interface CustomQualificationField {
  id: ID;
  label: string;
  type: QualificationFieldType;
  options?: string[]; // for 'select' type
}

export type StationRole =
  | '作業員'
  | '測試員'
  | '前加工'
  | '組立'
  | '包裝'
  | '重工'
  | '維修'
  | '物料'
  | '其他';

export interface Qualification {
  id: ID;
  name: string; // 資格名稱，例如 "SMT 機台操作證"
  role?: StationRole;
  customFieldValues?: Record<string, string>; // keyed by CustomQualificationField.id
  expiryDate?: string;
  note?: string;
}

export interface Operator {
  id: ID;
  employeeNo: string;
  name: string;
  roles: StationRole[]; // 可擔任站別
  qualificationIds: ID[]; // 持有資格
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PermissionSettings {
  customFields: CustomQualificationField[];
  qualifications: Qualification[];
}

// ---------- 1a. BOM ----------

export interface BomCustomFields {
  custom1?: string;
  custom2?: string;
  custom3?: string;
}

export interface BomLine extends BomCustomFields {
  id: ID;
  seq: number; // 項次
  parentLevel: string; // 母階
  childLevel: string; // 子階
  partNo: string; // 料號
  partName: string; // 品名
  version: string; // 版本
  qtyPer: number; // 用量
  note?: string; // 備註
}

export interface BomDocument {
  id: ID;
  workOrderOrModel: string; // 工單/機種名稱
  masterPartNo: string; // 主料號
  version: string; // 版本
  lines: BomLine[];
  createdAt: string;
  updatedAt: string;
}

export interface BomComparisonResult {
  id: ID;
  baseBomId: ID;
  compareBomId: ID;
  comparedAt: string;
  diffs: BomDiffItem[];
}

export interface BomDiffItem {
  partNo: string;
  status: 'added' | 'removed' | 'changed' | 'same';
  baseLine?: BomLine;
  compareLine?: BomLine;
  changedFields?: string[];
}

export interface MaterialConfirmationItem {
  id: ID;
  bomLineId: ID;
  partNo: string;
  checked: boolean; // 上線用料勾選確認
  checkedBy?: string;
  checkedAt?: string;
}

export interface MaterialConfirmation {
  id: ID;
  bomId: ID;
  items: MaterialConfirmationItem[];
  createdAt: string;
  updatedAt: string;
}

// ---------- 1b. SOP ----------

export interface SopSubStep {
  id: ID;
  order: number; // 1-5
  photoDataUrls: string[]; // max 2, compressed
  text: string;
}

export interface SopStep {
  id: ID;
  order: number; // 順序 (可調整)
  station: string; // 作業站
  process: string; // 工序
  description?: string;
  standardTimeSec?: number;
  imageDataUrl?: string;
  subSteps?: SopSubStep[]; // 步驟1-5，每步驟可貼1-2張照片+文字
}

export interface SopDocument {
  id: ID;
  modelName: string; // 機種名稱
  version: string; // 版本
  steps: SopStep[];
  createdAt: string;
  updatedAt: string;
}

// ---------- 1c. 上線前確認 (BOM/SOP correlation & QA confirmation) ----------

export interface LineClearance {
  id: ID;
  workOrderOrModel: string;
  bomId?: ID;
  bomVersion?: string;
  sopId?: ID;
  sopVersion?: string;
  bomComparisonResultId?: ID;
  bomComparisonPassed?: boolean;
  materialConfirmationId?: ID;
  materialConfirmationComplete?: boolean;
  allItemsComplete: boolean; // 是否皆完成及符合
  qaConfirmed: boolean; // 品保確認欄位
  qaConfirmedBy?: string;
  qaConfirmedAt?: string;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

// ---------- 2. 派工系統 ----------

export type DispatchStatus = 'pending' | 'in_progress' | 'completed' | 'rework' | 'repair' | 'hold';

export interface DispatchOrder {
  id: ID;
  workOrderNo: string;
  modelName: string;
  station: string;
  role: StationRole;
  operatorId?: ID;
  plannedQty: number;
  completedQty: number;
  status: DispatchStatus;
  isRework: boolean;
  isRepair: boolean;
  assignedOperatorIds?: ID[]; // 多人派工 (QR 刷入員工編號後解析得出的人員清單)
  materialRequestNote?: string;
  startedAt?: string;
  endedAt?: string;
  createdAt: string;
  updatedAt: string;
}

// ---------- 3. 工時計劃 ----------

// 標準工時：以機種為單位，工序清單與工序數由 SOP 同步帶入
export interface StandardTimeEntry {
  id: ID;
  modelName: string;
  sopId?: ID; // 對應的 SOP 文件 (用於同步工序)
  stepTimes: StandardStepTime[]; // 各工序工時明細 (由 SOP 工序展開)
  note?: string;
}

export interface StandardStepTime {
  sopStepId: ID; // 對應 SOP 工序 id
  station: string;
  process: string;
  standardTimeSec: number;
}

export interface LaborPlanInput {
  id: ID;
  modelName: string;
  plannedQty: number;
  workDays: number;
  shiftsPerDay: number;
  hoursPerShift: number;
  headcount: number;
  createdAt: string;
}

export interface LaborPlanResult {
  totalStandardHours: number;
  requiredHeadcount: number;
  requiredDays: number;
  utilizationRate: number;
}

// ---------- 4. 站點過站數/工單完成數/排程 ----------

// 刷入序號紀錄 (單筆刷核明細)
export interface SerialScanRecord {
  id: ID;
  workOrderNo: string;
  modelName: string;
  station: string;
  serialNo: string;
  scannedAt: string;
}

export interface StationPassRecord {
  id: ID;
  workOrderNo: string;
  modelName: string;
  station: string;
  passedQty: number; // = 該工單所有刷入序號數量加總
  recordedAt: string;
}

// 維修紀錄 (序號比對前5碼帶出工單)
export interface RepairRecord {
  id: ID;
  serialNo: string;
  workOrderNo: string;
  modelName: string;
  station: string;
  defectCode: string; // 不良代碼
  defectReason: string; // 不良原因
  repairedBy: string; // 維修員
  completedDate: string; // 完成日
  createdAt: string;
}

export interface WorkOrderScheduleItem {
  id: ID;
  workOrderNo: string;
  modelName: string;
  plannedQty: number;
  completedQty: number;
  plannedStart: string;
  plannedEnd: string;
  status: DispatchStatus;
  priority: number;
}

// ---------- 5. 良率及產出目標 ----------

export interface YieldRecord {
  id: ID;
  workOrderNo: string;
  station: string;
  inputQty: number;
  passQty: number;
  failQty: number;
  recordedAt: string;
}

export interface OutputTarget {
  id: ID;
  modelName: string;
  targetDate: string;
  targetQty: number;
  actualQty: number;
}

// ---------- 6. 途程設置 (Routing) ----------

export interface RoutingStep {
  id: ID;
  order: number;
  station: string;
  process: string;
  isOptional?: boolean;
}

export interface RoutingDocument {
  id: ID;
  productOrModel: string;
  factoryArea: string; // 現有工廠區域
  steps: RoutingStep[];
  createdAt: string;
  updatedAt: string;
}

// ---------- Generic envelope for DB collections ----------

export type CollectionName =
  | 'bomDocuments'
  | 'bomComparisons'
  | 'materialConfirmations'
  | 'sopDocuments'
  | 'lineClearances'
  | 'dispatchOrders'
  | 'standardTimes'
  | 'laborPlans'
  | 'stationPassRecords'
  | 'serialScanRecords'
  | 'repairRecords'
  | 'workOrderSchedules'
  | 'yieldRecords'
  | 'outputTargets'
  | 'routingDocuments'
  | 'operators'
  | 'qualifications'
  | 'customFields';
