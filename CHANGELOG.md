# DFlowERP Changelog

## v0.9.1 (Декември 2026)

### Поправено
- Каталожният синхрон четеше само първите 1000 артикула от Barsy, защото `Articles_getlist` връща най-много толкова на заявка. Сега обхожда всички страници, със защита срещу сървър, който не спазва `offset`.
- Модулите scm, pos и finance изискваха `@prisma/client` (а scm и pos и `fastify`) в компилирания си изход, без да ги обявяват в зависимостите си. При инсталация без сплескване на `node_modules` модулът не се зареждаше с `MODULE_NOT_FOUND`. Декларациите са добавени.

## v0.9.0 (Декември 2026)

### Добавено
- Нов модул „Интеграции“ с двупосочно заключен лиценз (`module:integrations`) и синхронизация на каталога от Barsy
- Планировчик на повтарящи се задачи в ядрото
- Промените по рецепти от външна система влизат като нова неактивна версия и изискват потвърждение
- Трайна защита срещу едновременни синхронизации
- Журнал на синхронизациите с таван на записите

### Поправено
- CI билд на пакетите преди тестовете
- Име на архива при издание: `dflow-engine-<version>.zip` се извежда от `package.json`, независимо от суфикса на тага

## v0.8.0 (Декември 2026)

### Добавено
- Версиониране на рецепти в MES: няколко версии на продукт, една активна, клониране и активиране
- Ролеви проверки в MES routes и проверка за включен модул
- Интеграционна тестова рамка с Vitest и PostgreSQL 16
- API ключове и импорт на исторически фактури (влезли след v0.7.1, но непускани досега)

## v0.7.1 (Юли 2026)

### Добавено
- POS Контрагенти + Фактури без Finance модул
  - PosInvoice модел, posInvoiceStartNumber/posInvoiceLastNumber в Tenant
  - /api/pos/counterparties — пълно CRUD
  - /api/pos/invoices — създаване, PDF (pdfmake + кирилица), анулиране
  - Настройки → Фирма → "Начален номер на фактури" (само без Finance)
  - Пълни ЗДДС реквизити в PDF фактурата

### Поправено
- Swagger UI — API документацията (/docs) работи на HTTP
- White screen ErrorBoundary — frontend показва грешка вместо бял екран
- moduleLoader — проверява dist/ първо (production), после .ts (dev)
- posInvoiceLastNumber — Prisma client се регенерира автоматично при build
- enabledModules — core routes (dashboard, users, settings) не се проверяват
- Cross-module imports (POS/SCM → Finance automation) bundled коректно
- Git pull conflicts с manifest.js файлове — решено чрез git checkout

### Backup модул — пълна преработка
- Реален pg_dump runner (без Go daemon)
- AES-256-GCM криптиране на архивите
- Path validation при запис на политика
- Реален restore-test в throwaway temp база
- Верификация с SHA-256 checksum
- GET /api/backup/status endpoint

## v0.7.0 (Юли 2026)
- Finance модул (5 фази): Customer, Invoice, Journal, Bank, Periods
- POS Контрагенти инфраструктура
- Role-based access control (RBAC)
- Tenant-level module toggle (enabledModules)

## v0.6.0 (Юни 2026)
- SCM redesign, MES fix, Backup improvements
- Role-based menu visibility
