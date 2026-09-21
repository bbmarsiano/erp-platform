# DFlowERP — инвентаризация на модулите

**Документ за оферта по обществена поръчка (BG16RFPR001-1.012-1367)**  
**Дата на изготвяне:** 21.09.2026  
**База:** монорепо `erp-platform` (пакет `dflow-erp`, `package.json` версия **0.7.1**)  
**Метод:** само реален код; всяко твърдение с файл-цитат. Няма предположения.

**Легенда за състояние:**

| Състояние | Значение |
|-----------|----------|
| **РАБОТИ** | Има модел + API + UI екран, достъпен от менюто |
| **ЧАСТИЧНО** | Има модел и/или API, но няма UI или е недостъпен от менюто / непълен поток |
| **НЕ СЪЩЕСТВУВА** | Липсва в кода |

---

## 1. Открити модули

Модулите се зареждат от `apps/api/src/plugins/moduleLoader.ts` чрез карта `MODULE_FEATURE_MAP` и license feature ключове `module:*`. Всеки модул има `manifest.ts` с `id`, `version`, `apiPrefix`, `requiredFeature`.

| Код (id) | Име (manifest) | Feature | API prefix | Зависимости (manifest) | Версия в manifest | Въвеждане според CHANGELOG |
|----------|----------------|---------|------------|------------------------|-------------------|----------------------------|
| **WMS** | Складово стопанство | `module:wms` | `/api/wms` | няма | `1.0.0` (`modules/wms/manifest.ts`) | Споменат в меню/редизайн контекст от `CHANGELOG.md` v0.6.0+; отделна дата на първо въвеждане **не е записана** в `CHANGELOG.md` |
| **SCM** | Верига на доставките | `module:scm` | `/api/scm` | `wms` | `1.0.0` (`modules/scm/manifest.ts`) | SCM redesign — `CHANGELOG.md` **v0.6.0** |
| **MES** | Производство | `module:mes` | `/api/mes` | `wms` | `1.0.0` (`modules/mes/manifest.ts`) | MES fix — `CHANGELOG.md` **v0.6.0** |
| **POS** | Точка на продажба | `module:pos` | `/api/pos` | `wms` | `1.0.0` (`modules/pos/manifest.ts`) | Контрагенти/фактури — `CHANGELOG.md` **v0.7.0 / v0.7.1** |
| **FIN** (`finance`) | Финанси | `module:finance` | `/api/finance` | няма | `1.0.0` (`modules/finance/manifest.ts`) | Finance модул — `CHANGELOG.md` **v0.7.0** |
| **BACKUP** | Архивиране | `module:backup` | `/api/backup` | няма | `1.0.0` (`modules/backup/manifest.ts`) | Пълна преработка — `CHANGELOG.md` **v0.7.1** |

Регистрация в loader: `apps/api/src/plugins/moduleLoader.ts` (редове с `MODULE_FEATURE_MAP`).  
Меню в UI: `apps/web/src/components/layout/Sidebar.tsx`.  
RBAC за видимост на менюто: `apps/web/src/lib/menuPermissions.ts`.  
Prisma схема (всички модели): `packages/db/prisma/schema.prisma`.  
Платформена версия: `package.json` → `"version": "0.7.1"`.

**DFlow CRM / CRM модул в това монорепо:** НЕ СЪЩЕСТВУВА като ERP модул. Съществува само продуктов код `crm` в license-server (`license-server/supabase/migrations/006_license_product.sql`, `license-server/README.md`). Виж §5.

---

## 2. Инвентаризация по модули

---

## WMS — Складово стопанство

### Предназначение
Управление на складове и локации, номенклатура продукти, наличности по локация (вкл. партида), приемане/изпращане на стоки, корекции на наличност, движения и справки.

### Prisma модели
Източник: `packages/db/prisma/schema.prisma`.

| Модел | Ключови полета | Релации |
|-------|----------------|---------|
| `Warehouse` | `code`, `name`, `address`, `isActive` | `locations`, `receipts`, `issues`, `purchaseOrders`, `deliveries`, `workOrders`, `cashRegisters` |
| `Location` | `code`, `name`, `zone`, `locationType` (`STORAGE`/`RECEIVING`/`DISPATCH`/`QUARANTINE`/`PRODUCTION`) | `warehouse`, `stockItems` |
| `Product` | `code`, `name`, `barcode`, `unit`, `category`, `minStock`, `maxStock`, `price`, `isActive` | `stockItems`, `movements`, `bom`, … |
| `StockItem` | `quantity`, `reservedQty`, `lotNumber`, `expiryDate`; уникалност `[productId, locationId, lotNumber]` | `product`, `location` |
| `StockMovement` | `movementType` (`IN`/`OUT`/`TRANSFER`/`ADJUSTMENT`), `quantity`, `fromLocationId`, `toLocationId`, `lotNumber`, `referenceType`/`referenceId` | `product` |
| `GoodsReceipt` / `GoodsReceiptLine` | документ за приемане + редове с `lotNumber`, `expiryDate` | `warehouse`, `lines` |
| `GoodsIssue` / `GoodsIssueLine` | документ за изпращане + редове с `lotNumber` | `warehouse`, `lines` |

### API endpoints
Префикс `/api/wms` — `modules/wms/module.plugin.ts`.

| Метод | Път | Файл | Какво прави |
|-------|-----|------|-------------|
| GET/POST | `/warehouses` | `modules/wms/src/routes/warehouses.route.ts` | Списък / създаване на склад |
| GET/PUT/DELETE | `/warehouses/:id` | същото | Четене / редакция / изтриване |
| GET/POST | `/warehouses/:id/locations` | същото | Локации на склад |
| GET/PUT/DELETE | локации | `modules/wms/src/routes/locations.route.ts` | CRUD локации |
| GET/POST/PUT/DELETE | `/products` | `modules/wms/src/routes/products.route.ts` | CRUD продукти (вкл. barcode уникалност) |
| GET | `/stock`, `/stock/products`, `/stock/movements` | `modules/wms/src/routes/stock.route.ts` | Наличности и история; филтър `type` включва `TRANSFER` |
| POST | `/stock/adjustment` | същото | Корекция наличност → движение `ADJUSTMENT` |
| GET | `/products/by-barcode/:barcode` | същото | Търсене по баркод |
| PUT | `/products/:id/barcode` | същото | Запис на баркод |
| GET/POST | `/receipts`, редове, confirm/cancel | `modules/wms/src/routes/receipts.route.ts` | Входящи стокови разписки |
| GET/POST | `/issues`, редове, confirm/cancel | `modules/wms/src/routes/issues.route.ts` | Изписвания |
| GET | `/reports/stock-summary`, `movements-summary`, `low-stock`, `movements-by-period`, `stock-by-product`, `receipts-by-period` | `modules/wms/src/routes/reports.route.ts` | Справки |

**Прехвърляне между складове:** enum `TRANSFER` съществува (`schema.prisma` `MovementType`), филтър в `GET /stock/movements` приема `TRANSFER` (`stock.route.ts`). **Няма** endpoint, който създава движение `TRANSFER` с от/към локации. UI етикет „Трансфер“ е само за показване на тип (`apps/web/src/modules/wms/pages/Movements.tsx`).

### UI екрани
Меню: `apps/web/src/components/layout/Sidebar.tsx` (секция `wms`).  
Роли за модул: `menuPermissions.wms` → `SUPER_ADMIN`, `ADMIN`, `MANAGER`, `OPERATOR` (`apps/web/src/lib/menuPermissions.ts`).  
Допълнително по navItems в `modules/wms/manifest.ts` (складове/справки — `ADMIN`/`MANAGER`).

| Път | Файл | Какво вижда потребителят |
|-----|------|--------------------------|
| `/wms` | `apps/web/src/modules/wms/pages/WmsDashboard.tsx` | Табло |
| `/wms/warehouses` | `Warehouses.tsx` | Складове и локации |
| `/wms/products` | `Products.tsx` | Продукти |
| `/wms/stock` | `Stock.tsx` | Наличности; редакция баркод; скенер |
| `/wms/receipts` (+ detail) | `Receipts.tsx`, `ReceiptDetail.tsx` | Приемане; поле партида (`lotNumber`) |
| `/wms/issues` (+ detail) | `Issues.tsx`, `IssueDetail.tsx` | Изпращане; партида |
| `/wms/movements` | `Movements.tsx` | Движения |
| `/wms/reports` | `Reports.tsx` | Справки + Excel export |

**UI за `POST /stock/adjustment`:** НЕ СЪЩЕСТВУВА (няма референция в `apps/web`).

### Бизнес правила (код)
- Потвърждение на receipt увеличава `StockItem` (с/без `lotNumber`) и създава `IN` движение — `modules/wms/src/routes/receipts.route.ts`.
- Потвърждение на issue намалява наличност; при липса на lot — консумация от налични lot-ове — `issues.route.ts`.
- Недостатъчна наличност → грешка `INSUFFICIENT_STOCK` — `issues.route.ts`.
- Уникален баркод в tenant — `products.route.ts`.
- Audit при създаване на продукт — `prisma.auditLog.create` в `products.route.ts`.

### Справки/отчети
API справки по-горе; UI експорт **Excel (.xlsx)** чрез `xlsx` — `apps/web/src/modules/wms/pages/Reports.tsx`.

### Зависимости
Няма към други модули (`modules/wms/manifest.ts` `dependencies: []`). Използва се от SCM, MES, POS.

### Интеграционни точки
- Баркод скенер (USB/камера) → `GET /api/wms/products/by-barcode/...` — `apps/web/src/components/BarcodeScanner.tsx`, `apps/web/src/hooks/useBarcodeScanner.ts`.
- SCM delivery confirm създава стоков прием / движения (виж SCM).
- MES complete / POS sale пишат `StockMovement` OUT/IN.

---

## SCM — Верига на доставките

### Предназначение
Карти на доставчици, поръчки за покупка (PO), доставки с потвърждение към склад и справки по доставки/доставчици.

### Prisma модели
| Модел | Ключови полета | Релации |
|-------|----------------|---------|
| `Supplier` | `code`, `name`, `contactName`, `email`, `phone`, `address`, `taxNumber`, `isActive` | `purchaseOrders`, `invoices`, `payables` |
| `PurchaseOrder` | `orderNo`, `status` (`DRAFT`/`SENT`/`PARTIALLY_RECEIVED`/`RECEIVED`/`CANCELLED`), `expectedDate`, `note` | `supplier`, `warehouse`, `lines`, `deliveries` |
| `PurchaseOrderLine` | `quantity`, `receivedQty`, `unitPrice`, `unit` | `product` |
| `Delivery` | `deliveryNo`, `status` (`DocumentStatus`), `deliveryDate`, `goodsReceiptId` | `purchaseOrder?`, `warehouse`, `lines` |
| `DeliveryLine` | `quantity`, `lotNumber`, `expiryDate` | `product`, `location` |

### API endpoints
Префикс `/api/scm`.

| Метод | Път | Файл | Какво прави |
|-------|-----|------|-------------|
| GET/POST/PUT/DELETE | `/suppliers`, `/suppliers/:id` | `modules/scm/src/routes/suppliers.route.ts` | CRUD доставчици |
| GET/POST | `/orders` | `modules/scm/src/routes/purchase-orders.route.ts` | Списък / създаване PO |
| GET/PUT | `/orders/:id` | същото | Детайл / редакция |
| POST | `/orders/:id/lines` | същото | Редове |
| POST | `/orders/:id/send`, `/cancel` | същото | Изпращане / анулиране |
| GET/POST | `/deliveries` | `modules/scm/src/routes/deliveries.route.ts` | Доставки |
| POST | `/deliveries/:id/lines`, PUT/DELETE items | същото | Редове |
| POST | `/deliveries/:id/confirm` | същото | Потвърждение → склад + опционално finance automation |
| POST | `/deliveries/:id/cancel` | същото | Анулиране |
| GET | `/reports/orders-summary`, `supplier-activity`, `pending-deliveries`, `orders-by-period`, `suppliers-summary`, `deliveries-by-period` | `modules/scm/src/routes/reports.route.ts` | Справки |

### UI екрани
Меню SCM в `Sidebar.tsx`. Роли: `menuPermissions.scm` → `SUPER_ADMIN`, `ADMIN`, `MANAGER` (OPERATOR **няма** достъп до SCM в `menuPermissions.ts`).

| Път | Файл |
|-----|------|
| `/scm` | `apps/web/src/modules/scm/pages/ScmDashboard.tsx` |
| `/scm/suppliers` | `Suppliers.tsx` |
| `/scm/orders` (+ detail) | `PurchaseOrders.tsx`, `PurchaseOrderDetail.tsx` |
| `/scm/deliveries` (+ detail) | `Deliveries.tsx`, `DeliveryDetail.tsx` (поле `lotNumber`; API поддържа и `expiryDate` в hooks) |
| `/scm/reports` | `Reports.tsx` — Excel export |

### Бизнес правила
- Статуси PO: `DRAFT` → `SENT` → … / `CANCELLED` — `purchase-orders.route.ts`.
- Confirm на доставка обновява наличности и може да извика `onScmDeliveryConfirmed` — `deliveries.route.ts` + `modules/finance/src/services/automation.service.ts` (при грешка в счетоводството цялата операция се отменя — `SCM_DELIVERY_CANCELLED_MESSAGE`).

### Справки
Excel (.xlsx) — `apps/web/src/modules/scm/pages/Reports.tsx`.

### Зависимости
`dependencies: ['wms']` — `modules/scm/manifest.ts`. Finance automation при enabled finance.

### Интеграционни точки
- `onScmDeliveryConfirmed` — `modules/finance/src/services/automation.service.ts`.
- Vendor Portal / самостоятелен вход за доставчик: НЕ СЪЩЕСТВУВА (няма отделен auth/portal код).

---

## MES — Производство

### Предназначение
Рецептури (BOM), производствени нареждания със статусна машина, автоматично изписване на суровини и зачисляване на готова продукция при complete, справки.

### Prisma модели
| Модел | Ключови полета | Релации |
|-------|----------------|---------|
| `BillOfMaterials` | `productId` (**@unique** — една BOM на продукт), `version` (string, default `"1.0"`), `isActive` | `items`, `workOrders` |
| `BomItem` | `quantity`, `unit`, `note` | `component` (Product) |
| `WorkOrder` | `orderNo`, `plannedQty`, `producedQty`, `status`, `plannedStart`, `plannedEnd`, `actualStart`, `actualEnd` | `product`, `bom?`, `warehouse`, `outputLocation`, `consumptions` |
| `MaterialConsumption` | `plannedQty`, `consumedQty`, `lotNumber` | `product`, `location` |

Статуси: `DRAFT` / `RELEASED` / `IN_PROGRESS` / `COMPLETED` / `CANCELLED` — `schema.prisma` `WorkOrderStatus`.

### API endpoints
| Метод | Път | Файл | Какво прави |
|-------|-----|------|-------------|
| GET/POST | `/bom` | `modules/mes/src/routes/products-bom.route.ts` | Списък / създаване BOM |
| GET/PUT | `/bom/:productId`, `/bom/:id` | същото | Четене / update version/isActive |
| POST/DELETE | `/bom/:id/items` | същото | Компоненти |
| GET/POST | `/orders` | `modules/mes/src/routes/work-orders.route.ts` | WO CRUD-подобно |
| POST | `/orders/:id/release`, `/start`, `/complete`, `/cancel` | същото | Статусна машина; complete изписва материали и зачислява продукция |
| GET | `/reports/summary`, `efficiency`, `orders-by-period`, `bom-summary` | `modules/mes/src/routes/reports.route.ts` | Справки |

### UI екрани
Роли: `menuPermissions.mes` → `SUPER_ADMIN`, `ADMIN`, `MANAGER`, `OPERATOR`.

| Път | Файл |
|-----|------|
| `/mes` | `MesDashboard.tsx` |
| `/mes/bom` (+ detail) | `BomList.tsx`, `BomDetail.tsx` |
| `/mes/orders` (+ detail) | `WorkOrders.tsx`, `WorkOrderDetail.tsx` |
| `/mes/reports` | `Reports.tsx` — Excel |

### Бизнес правила
- Complete само при `IN_PROGRESS`; проверява наличност на консумации (lotNumber null редове); създава `OUT` движения за суровини и зачислява output — `work-orders.route.ts` (`/orders/:id/complete`).
- Калкулация на себестойност: НЕ СЪЩЕСТВУВА (няма cost/себестойност полета или endpoints в MES).
- Фира/брак (scrap/wastage): НЕ СЪЩЕСТВУВА.
- Версии на рецепта: поле `version` string; **няма** история на версии (една BOM на продукт поради `@unique` на `productId`).
- Планиране по дати: полета `plannedStart`/`plannedEnd` се приемат в API (`work-orders.route.ts`); отделен планировъчен календар/UI за график: НЕ СЪЩЕСТВУВА.

### Справки
Excel — `apps/web/src/modules/mes/pages/Reports.tsx`.

### Зависимости
`wms` — `modules/mes/manifest.ts`.

### Интеграционни точки
Директни записи в `StockItem` / `StockMovement` при complete. Hooks/събития шина: НЕ СЪЩЕСТВУВА отделна event bus.

---

## POS — Точка на продажба

### Предназначение
Касов екран за продажба, каси (регистри), история продажби/сторно, справки; при липса на Finance — контрагенти и POS фактури (PDF).

### Prisma модели
| Модел | Ключови полета | Релации |
|-------|----------------|---------|
| `CashRegister` | `code`, `name`, `isActive` | `warehouse`, `location`, `sales` |
| `Sale` | `saleNo`, `paymentMethod` (`CASH`/`CARD`/`MIXED`), `totalAmount`, `status` (`COMPLETED`/`REFUNDED`/`CANCELLED`), `note`, `customerId?` | `cashRegister`, `lines`, `posInvoice?` |
| `SaleLine` | `quantity`, `unitPrice`, `totalPrice`, `lotNumber` | `product`, `location` |
| `PosInvoice` | `number`, `subtotal`, `vatAmount`, `totalAmount`, `status` | `sale`, `customer` |

**Няма** модели за: ценови листи, промоции, лоялност, смяна (shift), advance order, фискален драйвер в БД.

### API endpoints
| Метод | Път | Файл | Какво прави |
|-------|-----|------|-------------|
| GET/POST | `/registers`, GET `/:id` | `modules/pos/src/routes/cash-register.route.ts` | CRUD-подобно каси (няма open/close shift) |
| GET/POST | `/sales` | `modules/pos/src/routes/sales.route.ts` | Списък / продажба (намалява склад, опционално finance automation) |
| GET | `/sales/:id` | същото | Детайл |
| POST | `/sales/:id/refund` | същото | Сторно |
| GET | `/reports/daily`, `sales-by-period`, `top-products`, `summary` | `modules/pos/src/routes/reports.route.ts` | Справки |
| CRUD | `/counterparties` | `modules/pos/src/routes/counterparties.route.ts` | Контрагенти без Finance |
| invoices | `modules/pos/src/routes/pos-invoices.route.ts` | POS фактури + PDF |

### UI екрани
Роли: `menuPermissions.pos` (+ `pos-counterparties`, `pos-invoices`). Контрагенти/фактури се скриват при включен Finance (`hideWhenFinance` в `Sidebar.tsx`).

| Път | Файл |
|-----|------|
| `/pos` | `PosDashboard.tsx` — каса; интеграция `BarcodeScanner` |
| `/pos/sales` (+ detail) | `Sales.tsx`, `SaleDetail.tsx` |
| `/pos/registers` | `Registers.tsx` |
| `/pos/reports` | `Reports.tsx` — Excel |
| `/pos/counterparties` | `Counterparties.tsx`, `CounterpartyDetail.tsx` |
| `/pos/invoices` | `PosInvoices.tsx`, `PosInvoiceDetail.tsx` |

### Бизнес правила
- Продажба: проверка наличност; `unitPrice` се подава от клиента (няма сървърни ценови листи/промо) — `sales.route.ts`.
- При Finance: `onPosSaleCompleted` в същата транзакция; при грешка продажбата се отменя — `automation.service.ts`.
- Касова смяна (отваряне/затваряне, внос/износ, разлики): НЕ СЪЩЕСТВУВА.
- Фискално устройство: само TypeScript интерфейс `FiscalDeviceDriver` с коментар „for future driver implementation“ / „Actual hardware drivers to be implemented“ — `modules/pos/src/types/pos.types.ts`. Реализация/протокол/драйвер: НЕ СЪЩЕСТВУВА.
- Офлайн режим: НЕ СЪЩЕСТВУВА.
- Генериране на баркод / печат етикети / QR: НЕ СЪЩЕСТВУВА (няма qrcode/JsBarcode/label в кода; grep без резултат). Четене на баркод при продажба: РАБОТИ чрез UI скенер.

### Справки
Excel — `apps/web/src/modules/pos/pages/Reports.tsx`. Браузър print на бележка в `PosDashboard.tsx` (не фискален печат).

### Зависимости
`wms`; опционално Finance automation.

### Интеграционни точки
- `FiscalDeviceDriver` stub — `pos.types.ts`.
- `BarcodeScanner` interface stub — същото + реален web скенер към WMS barcode API.

---

## FIN (finance) — Финанси

### Предназначение
Клиенти, сметкоплан, фактури (вкл. import), вземания/задължения, главна книга, банки, периоди, справки; автоматични счетоводни записи от POS/SCM.

### Prisma модели (основни)
`Customer`, `ChartOfAccount`, `FinancialPeriod`, `DocumentSequence`, `Invoice`/`InvoiceLine`, `Receivable`, `Payable`, `JournalEntry`/`JournalEntryLine`, `BankAccount`, `BankTransaction` — `packages/db/prisma/schema.prisma`.

### API endpoints (префикс `/api/finance`)
Guards: `authenticate` + `requireRole('SUPER_ADMIN','MANAGER')` + `requireTenantModule('finance')` — напр. `modules/finance/src/routes/customers.route.ts`.

| Област | Пътища (примери) | Файл |
|--------|------------------|------|
| Клиенти | GET/POST/PUT/DELETE `/customers` | `customers.route.ts` |
| Сметкоплан | GET/POST `/chart-of-accounts` | `chart-of-accounts.route.ts` |
| Фактури | CRUD, `/issue`, `/cancel`, `/pdf`, **`POST /invoices/import`** | `invoices.route.ts` |
| Вземания/задължения | GET + `/payment` | `receivables.route.ts`, `payables.route.ts` |
| Журнал | GET `/journal-entries` | `journal-entries.route.ts` |
| Банки | CRUD accounts; transactions + reconcile | `bank-accounts.route.ts`, `bank-transactions.route.ts` |
| Периоди | GET; close; reopen (SUPER_ADMIN) | `financial-periods.route.ts` |
| Справки | trial-balance, income-statement, balance-sheet | `reports.route.ts` |

### UI екрани
Роли: `menuPermissions.finance` / `finance-periods` → `SUPER_ADMIN`, `MANAGER`.  
Страници под `apps/web/src/modules/finance/pages/` (Dashboard, Customers, ChartOfAccounts, Invoices, Receivables, Payables, JournalEntries, BankAccounts, BankTransactions, FinanceReports, FinancialPeriods) — меню в `Sidebar.tsx`.

### Бизнес правила
- Закрит период блокира automation — `period.service.ts` / `assertPeriodOpen` (използва се от `automation.service.ts`).
- Автоматични записи: `onPosSaleCompleted`, `onScmDeliveryConfirmed` — `automation.service.ts`.
- Import на исторически фактури: `POST /invoices/import` — `invoices.route.ts`.

### Справки/експорт
Финансови справки в UI; PDF фактури (pdfmake). Пълен tenant export е в core API (виж ОБЩИ).

### Зависимости
Няма в manifest; извиква се от POS/SCM.

### Интеграция с външна счетоводна система
НЕ СЪЩЕСТВУВА (няма конектор към външен софтуер; счетоводството е вътрешният Finance модул).

---

## BACKUP — Архивиране

### Предназначение
Политики за backup (график, retention, target LOCAL/NETWORK/S3), изпълнение на jobs (pg_dump), верификация checksum, тест на restore във временна БД.

### Prisma модели
`BackupPolicy` (`schedule`, `retentionDays`, `targetType`, `targetPath`, `isEncrypted`), `BackupJob` (`status`, `filePath`, `checksum`, `isVerified`) — `schema.prisma`.

### API endpoints
| Метод | Път | Файл |
|-------|-----|------|
| GET/POST/PUT/DELETE | `/policies`; POST `/policies/:id/run` | `modules/backup/src/routes/policies.route.ts` |
| GET | `/jobs`, `/jobs/:id`; POST verify; PUT status; cleanup-stale | `jobs.route.ts` |
| GET | `/restore/points`; POST `/restore/test` | `restore.route.ts` |
| GET | `/status` | `status.route.ts` |

**Продукционен restore върху работната БД:** НЕ СЪЩЕСТВУВА — само `POST /restore/test` чрез `runRestoreTest` (`restore.route.ts`, `restore-runner.service`).

### UI екрани
Роли: `menuPermissions.backup` → `SUPER_ADMIN`, `ADMIN`.  
`/backup`, `/backup/policies`, `/backup/jobs`, `/backup/restore` — `apps/web/src/modules/backup/pages/*`.

### Бизнес правила
AES-256-GCM, SHA-256, path validation — според `CHANGELOG.md` v0.7.1 и съответните services в `modules/backup/src/services/`.

---

## 3. Контролна таблица по изискванията на поръчката

### ВЕРИГА ЗА ДОСТАВКИ

| Изискване | Състояние | Доказателство | Ако ЧАСТИЧНО — какво липсва |
|-----------|-----------|---------------|------------------------------|
| Заявки за покупка (PO) | **РАБОТИ** | Модел `PurchaseOrder`; API `modules/scm/src/routes/purchase-orders.route.ts`; UI `/scm/orders` | — |
| Приемане на доставка / входящи разписки | **РАБОТИ** | SCM `deliveries.route.ts` confirm; WMS `receipts.route.ts`; UI Deliveries + Receipts | — |
| Управление на доставчици | **РАБОТИ** | `Supplier`; `suppliers.route.ts`; UI `/scm/suppliers` | — |
| Vendor Portal (самостоятелен вход) | **НЕ СЪЩЕСТВУВА** | Няма portal/auth за доставчик в repo | — |
| Multi-Warehouse (наличности по склад) | **РАБОТИ** | `Warehouse`/`Location`/`StockItem`; UI warehouses + stock | — |
| Прехвърляне между складове | **ЧАСТИЧНО** | Enum `TRANSFER` в `schema.prisma`; филтър в `stock.route.ts`; етикет в `Movements.tsx` | Няма API/UI за създаване на TRANSFER движение |
| Инвентаризация / ревизия | **ЧАСТИЧНО** | `POST /api/wms/stock/adjustment` в `stock.route.ts` | Няма UI; няма документ „инвентаризация/ревизия“ с протокол |
| Партиди и срокове на годност | **ЧАСТИЧНО** | Полета `lotNumber`/`expiryDate` в `StockItem`, `DeliveryLine`, `GoodsReceiptLine`; API receipts/deliveries; UI партида в Receipt/Issue/Delivery | UI за `expiryDate` в receipt/delivery екраните не е пълно (UI state фокус върху `lotNumber`); няма отделни справки „изтичащи партиди“ като самостоятелен екран |
| Справки за доставки и наличности | **РАБОТИ** | WMS/SCM reports routes + Excel UI | — |

### ПРОИЗВОДСТВО

| Изискване | Състояние | Доказателство | Ако ЧАСТИЧНО — какво липсва |
|-----------|-----------|---------------|------------------------------|
| Производствени поръчки / WO | **РАБОТИ** | `WorkOrder`; `work-orders.route.ts`; UI `/mes/orders` | — |
| Рецепти / BOM | **РАБОТИ** | `BillOfMaterials`/`BomItem`; `products-bom.route.ts`; UI `/mes/bom` | — |
| Автоматично изписване на суровини | **РАБОТИ** | `/orders/:id/complete` в `work-orders.route.ts` | — |
| Калкулация на себестойност | **НЕ СЪЩЕСТВУВА** | Няма cost модели/endpoints в MES | — |
| Фира и брак | **НЕ СЪЩЕСТВУВА** | Няма scrap/wastage в кода | — |
| Жизнен цикъл / версии продукт-рецепта | **ЧАСТИЧНО** | Поле `BillOfMaterials.version`; PUT в `products-bom.route.ts` | Една BOM на продукт (`productId` @unique); няма версионна история |
| Планиране по дати | **ЧАСТИЧНО** | `plannedStart`/`plannedEnd` в модел и POST/PUT orders | Няма календар/планировъчен UI |
| Справки производство | **РАБОТИ** | `mes/.../reports.route.ts` + `Reports.tsx` Excel | — |

### POS И ЦЕНООБРАЗУВАНЕ

| Изискване | Състояние | Доказателство | Ако ЧАСТИЧНО — какво липсва |
|-----------|-----------|---------------|------------------------------|
| POS екран | **РАБОТИ** | `PosDashboard.tsx`; `POST /api/pos/sales` | — |
| Ценови листи | **НЕ СЪЩЕСТВУВА** | Само `Product.price`; няма PriceList модел | — |
| Промоции и отстъпки | **НЕ СЪЩЕСТВУВА** | Цена = `unitPrice` от заявката (`sales.route.ts`); няма promo модели | — |
| Happy hours / timed discounts | **НЕ СЪЩЕСТВУВА** | — | — |
| Касова наличност / смяна | **НЕ СЪЩЕСТВУВА** | Само `CashRegister` CRUD (`cash-register.route.ts`); няма open/close/cash in-out | — |
| Advance orders (бъдеща дата) | **НЕ СЪЩЕСТВУВА** | `Sale` няма planned fulfillment date | — |
| Персонализирани поръчки | **НЕ СЪЩЕСТВУВА** | Само свободно `note` на `Sale` | — |
| Лоялна програма | **НЕ СЪЩЕСТВУВА** | Няма points/cards/tier модели | — |
| Баркод четене при продажба | **РАБОТИ** | `PosDashboard.tsx` + `BarcodeScanner.tsx` + WMS by-barcode | — |
| Генериране на баркод | **НЕ СЪЩЕСТВУВА** | Само ръчен запис на низ (`PUT .../barcode`) | — |
| Печат на етикети | **НЕ СЪЩЕСТВУВА** | — | — |
| QR код генериране/печат | **НЕ СЪЩЕСТВУВА** | — | — |
| Фискално устройство | **ЧАСТИЧНО** | Интерфейс `FiscalDeviceDriver` в `modules/pos/src/types/pos.types.ts` | Няма драйвер, протокол, конфигурация, UI |
| Офлайн работа | **НЕ СЪЩЕСТВУВА** | — | — |

### ОБЩИ

| Изискване | Състояние | Доказателство | Ако ЧАСТИЧНО — какво липсва |
|-----------|-----------|---------------|------------------------------|
| Многопотребителски достъп и права | **РАБОТИ** | `UserRole` в `schema.prisma`; JWT `authenticate` (`packages/core/src/middleware/authenticate.ts`); `requireRole` (`requireRole.ts`); меню `menuPermissions.ts`; finance guards | — |
| Одитна следа | **ЧАСТИЧНО** | Модел `AuditLog`; записи при login (`apps/api/src/routes/auth.route.ts`), users (`users.route.ts`), product create (`products.route.ts`) | Няма UI за одит; повечето бизнес промени не пишат AuditLog |
| Backup / restore | **ЧАСТИЧНО** | Backup модул РАБОТИ (policies/jobs); restore = **тест** (`POST /restore/test`) | Няма restore върху продукционната БД |
| Експорт на данни | **РАБОТИ** | `GET /api/export/all` (`apps/api/src/routes/export.route.ts`); UI `apps/web/src/pages/settings/ExportData.tsx` → **JSON, CSV, Excel (.xlsx)**; модулни справки също xlsx | — |
| Интеграция с външна счетоводна система | **НЕ СЪЩЕСТВУВА** | Има вътрешен Finance + automation; няма външен конектор | — |

---

## 4. Оценка на усилието (човекодни)

Оценките са за довеждане до **продукционно** състояние (модел + API + UI + базови тестове). Не са офертни цени — техническа оценка спрямо текущия код.

| Изискване (не РАБОТИ) | Човекодни | Обхват | Нов модул? |
|----------------------|-----------|--------|------------|
| Vendor Portal | **45–60** | Auth за доставчици, portal UI, видимост на PO/доставки, статуси | **ДА — нов модул/приложение** |
| Прехвърляне между складове | **8–12** | API TRANSFER (две локации), UI, валидации наличност, тестове | Не — разширение WMS |
| Инвентаризация / ревизия | **18–25** | Документ Stocktake, брой/разлики, ADJUSTMENT връзка, UI, тестове | Не — разширение WMS |
| Партиди/срок годност (пълно) | **8–12** | UI expiry навсякъде, FEFO, справка изтичащи | Не — разширение WMS/SCM |
| Себестойност | **20–30** | Cost на BOM/WO, методи (стандарт/фактически), справки | Не — разширение MES (+Finance връзка по желание) |
| Фира и брак | **10–15** | Модел scrap, причини, склад OUT, UI | Не — разширение MES |
| Версии рецепта (история) | **12–18** | Много версии BOM, активиране, история | Не — разширение MES |
| Планиране производство | **15–20** | Календар/график UI върху plannedStart/End, капацитет базов | Не — разширение MES |
| Ценови листи | **25–35** | Модели PriceList/PriceListItem, резолюция цена в POS | Не — разширение POS (или нов подмодул pricing) |
| Промоции / отстъпки | **30–40** | Правила, приоритети, приложение в касата | **По-скоро нов подмодул pricing/promo** |
| Happy hours | **8–12** | Ако има promo engine; иначе част от промоциите | Зависи от промо модула |
| Касови смени | **20–30** | Shift модел, open/close, cash in/out, Z/X логика без фискал, разлики | Не — разширение POS |
| Advance orders | **25–35** | Поръчки с дата, резервации склад, изпълнение | Не — разширение POS (или нов) |
| Персонализирани поръчки | **15–20** | Параметри/текст на ред, UI | Не — разширение POS |
| Лоялна програма | **40–60** | Карти, точки, нива, POS интеграция | **ДА — нов модул** |
| Генериране баркод | **5–8** | Алгоритъм/UI генериране + запис | Не — WMS |
| Печат етикети | **10–15** | Шаблони, печат към принтер | Не — WMS/POS |
| QR генериране/печат | **5–8** | Библиотека + UI | Не |
| Фискално устройство | **25–40** | Конкретен протокол/драйвер, конфигурация, печат от продажба | Не — POS hardware layer (зависи от устройство) |
| Офлайн POS | **60–90** | Локален store, sync, конфликти | **ДА — съществена нова архитектура** |
| Пълна одитна следа + UI | **15–20** | Middleware запис, екран филтри | Не — core |
| Продукционен restore | **10–15** | Restore върху target DB, safety checks, UI | Не — Backup |
| Външна счетоводна интеграция | **40–60** | Mapping, export/API към целева система | **ДА — нов конектор/модул** |

---

## 5. DFlow CRM / CRM в монорепото

**В това монорепо (`erp-platform`) CRM модул НЕ СЪЩЕСТВУВА.**

Доказателства:
- `apps/api/src/plugins/moduleLoader.ts` — `MODULE_FEATURE_MAP` съдържа само `wms`, `scm`, `mes`, `pos`, `backup`, `finance`.
- Няма директория `modules/crm` или `modules/sales`.
- Клиентска база в ERP е Finance `Customer` / POS counterparties — не CRM pipeline.

В **license-server** (отделна част от workspace) съществува продуктов код:
- `product` ∈ `{erp, crm}` — `license-server/supabase/migrations/006_license_product.sql`
- Описание DFlowCRM и feature списък `module:sales`, service, analytics, marketing, integrations — `license-server/README.md`, `license-server/supabase/functions/_shared/license.ts`

**Инвентаризация на CRM функционалност (клиентска база, лоялност, точки/карти, клиентски поръчки) в този код:** НЕ СЪЩЕСТВУВА.

Свързани възможности **в ERP** (не са CRM):
- Клиенти: Finance `Customer` — `modules/finance/src/routes/customers.route.ts`, UI `/finance/customers`
- POS контрагенти без Finance — `modules/pos/src/routes/counterparties.route.ts`
- Лоялност/точки/карти: НЕ СЪЩЕСТВУВА
- Клиентски поръчки (CRM/orders): НЕ СЪЩЕСТВУВА (има POS `Sale` за моментна продажба)

---

## 6. Обобщение на доказателствената база

| Източник | Път |
|----------|-----|
| Платформена версия | `package.json` |
| Changelog | `CHANGELOG.md` |
| Module loader | `apps/api/src/plugins/moduleLoader.ts` |
| Manifests | `modules/*/manifest.ts` |
| Prisma | `packages/db/prisma/schema.prisma` |
| Меню | `apps/web/src/components/layout/Sidebar.tsx` |
| RBAC меню | `apps/web/src/lib/menuPermissions.ts` |
| Auth / роли | `packages/core/src/middleware/authenticate.ts`, `requireRole.ts` |
| Export | `apps/api/src/routes/export.route.ts`, `apps/web/src/pages/settings/ExportData.tsx` |
| Finance automation | `modules/finance/src/services/automation.service.ts` |
| License CRM product (извън ERP runtime) | `license-server/` |

---

*Край на документа. Всички състояния са според кода към датата на изготвяне; липсваща функционалност е маркирана изрично като НЕ СЪЩЕСТВУВА или ЧАСТИЧНО без екстраполация.*
