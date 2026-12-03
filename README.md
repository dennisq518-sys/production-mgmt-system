# 生產管理系統 (Production Management System)

離線通用版生產管理網頁應用，使用 **Vite + TypeScript**（純前端，無後端）開發，資料儲存於瀏覽器本機 **IndexedDB**（結構化資料）與 **localStorage**（公司設定）。可自行上傳公司 Logo 及設定公司名稱，並可透過 GitHub Actions 自動建置並部署到 GitHub Pages。

## 功能模組

1. **製程作業**
   - BOM 管理：匯入/匯出 (Excel)、依工單/機種名稱/主料號/版本命名、展開明細 (項次/母階/子階/料號/品名/版本/用量/自訂欄位3欄/備註)、版本比對、上線用料勾選確認
   - SOP 管理：機種名稱/作業站/工序/版本，工序可拖曳調整順序
   - 上線點檢管制：自動帶出 BOM/SOP 版本、比對結果、用料確認結果，是否皆完成及符合，並具備品保確認欄位
2. **派工系統**：各站人員指派 (作業員/測試員/前加工/組立/包裝/其他/重工/維修/物料)
3. **工時計劃**：輸入業界標準工時，計算所需人力與工時
4. **站點看板**：各站點過站數、工單完成數、工單排程列表
5. **良率及產出目標看板**
6. **途程設置**：依產品/工廠區域規劃製程站順序 (可拖曳排序)
7. **設定**：
   - 公司名稱與 Logo 上傳
   - 人員資格權限設定 (可匯入資格清單、自訂資格欄位)
   - 資料備份與還原 (JSON 匯出/匯入)

## 技術棧

- Vite + TypeScript (vanilla，無額外前端框架)
- `xlsx` 套件：Excel 匯入/匯出
- IndexedDB：結構化資料儲存 (離線可用)
- localStorage：公司品牌設定

## 本機開發

```bash
npm install
npm run dev
```

瀏覽器開啟 http://localhost:5173

## 建置

```bash
npm run build
```

建置產物輸出於 `dist/` 資料夾，為完全靜態網頁，可直接以瀏覽器開啟 `dist/index.html` 離線使用，或部署到任何靜態網頁主機。

## 部署到 GitHub Pages (自動化)

本專案已內建 GitHub Actions 工作流程 (`.github/workflows/deploy.yml`)：

1. 將本專案推送到您的 GitHub repository
2. 到 repository 的 **Settings → Pages**，將 Source 設定為 **GitHub Actions**
3. 推送到 `main` 分支後，GitHub Actions 會自動建置並部署
4. 部署完成後，網站網址為 `https://<您的帳號>.github.io/<repository名稱>/`

> 若要離線使用（不透過網路），可直接下載 `dist/` 資料夾內容，用瀏覽器開啟 `index.html`，或將其複製到隨身碟/內部伺服器中使用。所有資料都儲存在瀏覽器本機，不會上傳到任何伺服器。

## 資料儲存說明

- 本系統 **不含後端伺服器**，所有資料都儲存在您目前使用的瀏覽器中 (IndexedDB + localStorage)
- 換瀏覽器、換電腦、或清除瀏覽器資料會導致資料遺失，請至「設定 → 資料備份/還原」定期匯出 JSON 備份檔
- 若需要多台設備/多站點共享資料，需另外規劃後端同步機制（目前版本不含此功能）

## 專案結構

```
production-mgmt-system/
├── .github/workflows/deploy.yml   # GitHub Actions 自動建置部署
├── src/
│   ├── main.ts                    # 入口 / 路由註冊
│   ├── types.ts                   # 共用型別定義
│   ├── db.ts                      # IndexedDB 封裝
│   ├── store.ts                   # 公司設定 (localStorage)
│   ├── router.ts                  # 簡易 Hash 路由器
│   ├── utils/                     # 工具函式 (Excel/ID/格式化)
│   ├── components/                # 共用元件 (外框/表格)
│   └── modules/
│       ├── process/                # 1. 製程作業 (BOM/SOP/點檢)
│       ├── dispatch/                # 2. 派工系統
│       ├── laborPlan/               # 3. 工時計劃
│       ├── stationBoard/            # 4. 站點看板
│       ├── yieldDashboard/          # 5. 良率/產出目標
│       ├── routing/                 # 6. 途程設置
│       └── settings/                # 7. 設定
└── README.md
```
