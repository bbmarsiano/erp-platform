# DFlowERP — одит на конвенциите в монорепото

**Цел:** да се опише как реално се правят промени в това репо, преди версиониране на рецепти (BOM) в MES.  
**Дата на одита:** 20.12.2026  
**HEAD към момента на одита:** `e7f9590` (`docs: module inventory for Mr. Dino tender`)  
**origin/main:** `087266c` (локалният `main` е с 1 комит напред)  
**Платформена версия в кода:** `0.7.1`  
**Метод:** само реален код и git история. Всяко твърдение сочи файл. Липсващото е записано като **НЕ СЪЩЕСТВУВА**.

---

## 1. ВЕРСИОНИРАНЕ И РЕЛИЙЗИ

### 1.1 Къде живее версията

Платформената версия **не** се чете от едно място. Тя е записана ръчно в няколко файла. Няма скрипт, който да ги синхронизира.

| Място | Стойност към HEAD | Файл |
|-------|-------------------|------|
| Коренен пакет | `"version": "0.7.1"` | `package.json` |
| Health API | `version: '0.7.1'` | `apps/api/src/routes/health.route.ts` |
| Frontend константа | `export const APP_VERSION = '0.7.1'` | `apps/web/src/version.ts` |
| Installer binary | `var VERSION = "0.7.1"` | `installer/main.go` |
| Updater | `const CURRENT_VERSION = "0.7.1"` | `installer/internal/updater/updater.go` |
| README badge | `version-0.7.1` | `README.md` |
| CHANGELOG | `## v0.7.1 (Юли 2026)` | `CHANGELOG.md` |
| Export payload | `version: '0.5.1'` | `apps/api/src/routes/export.route.ts` |

`apps/web/src/version.ts` се ползва от:

- `apps/web/src/components/layout/TopBar.tsx` — показва `v{APP_VERSION}`
- `apps/web/src/pages/Settings.tsx` — „DFlowERP v{APP_VERSION}“
- `apps/web/src/components/UpdateBanner.tsx` — сравнява с `allowedVersion` от лиценза

Workspace пакетите **не** следват платформената версия:

| Пакет | `version` | Файл |
|-------|-----------|------|
| `@dflow/api` | `0.1.0` | `apps/api/package.json` |
| `@dflow/web` | `0.1.0` | `apps/web/package.json` |
| `@dflow/db` | `0.1.0` | `packages/db/package.json` |
| `@dflow/core` | `0.1.0` | `packages/core/package.json` |
| `@dflow/wms` | `1.0.0` | `modules/wms/package.json` |
| `@dflow/scm` | `1.0.0` | `modules/scm/package.json` |
| `@dflow/mes` | `1.0.0` | `modules/mes/package.json` |
| `@dflow/pos` | `1.0.0` | `modules/pos/package.json` |
| `@dflow/backup` | `1.0.0` | `modules/backup/package.json` |
| `@dflow/finance` | `1.0.0` | `modules/finance/package.json` |
| license-server admin | `0.1.0` | `license-server/admin/package.json` |

Manifest-ите на модулите също държат собствена версия `1.0.0`, независима от платформата:

| Модул | `manifest.version` | Файл |
|-------|--------------------|------|
| WMS | `'1.0.0'` | `modules/wms/manifest.ts` |
| SCM | `'1.0.0'` | `modules/scm/manifest.ts` |
| MES | `'1.0.0'` | `modules/mes/manifest.ts` |
| POS | `'1.0.0'` | `modules/pos/manifest.ts` |
| Backup | `'1.0.0'` | `modules/backup/manifest.ts` |
| Finance | `'1.0.0'` | `modules/finance/manifest.ts` |

**Синхронизация между тези места:** НЕ СЪЩЕСТВУВА като автоматичен механизъм. При релийз v0.7.1 комитът `8b0966b` ръчно сменя петте платформени низа (`package.json`, health, `version.ts`, `updater.go`, `main.go`). Manifest версиите не са пипани.

`installer/Makefile` има `VERSION ?= 0.1.0` — това е default за локален `make build-all`, не източникът на истината за текущия релийз.

### 1.2 Как се прави релийз

Няма `npm version`, няма `standard-version`, няма `changesets`. Релийзът е ръчен комит + git таг `v*`.

| Стъпка | Какво съществува | Файл |
|--------|------------------|------|
| Ръчно вдигане на версията | Да, в release комита | виж §1.3 |
| CHANGELOG | Да, Markdown | `CHANGELOG.md` |
| Скрипт за пакетиране на engine | Да | `scripts/package-engine.sh` |
| Build на модули | Да | `scripts/build-modules.sh` |
| CI при таг `v*` | Да | `.github/workflows/release.yml` |
| GitHub Release с installer + engine zip | Да | `.github/workflows/release.yml` (`softprops/action-gh-release@v2`) |
| Автоматично създаване на таг | НЕ СЪЩЕСТВУВА | — |
| Скрипт, който bump-ва всички version низове | НЕ СЪЩЕСТВУВА | — |

Потокът в `.github/workflows/release.yml`:

1. Тригер: `push` на таг `v*`.
2. Job `build-engine`: `pnpm install`, `pnpm db:generate`, `bash scripts/package-engine.sh "${VERSION}"`, качва `dist/engine/*.zip`.
3. Job `build-installer`: кръстосан Go build за windows/amd64, darwin/arm64, darwin/amd64, linux/amd64 с `-X main.VERSION=${VERSION}`.
4. Job `publish-release`: създава GitHub Release с installer binaries и engine zip.

`scripts/package-engine.sh` пакетира:

- билднат frontend (`apps/web/dist`)
- билднат API (`apps/api/dist`)
- `packages/*` (за `db` и `core` без да маха `dist`)
- компилирани модули от `modules/{wms,scm,mes,pos,backup,finance}`
- `packages/db/prisma/schema.prisma` и `packages/db/prisma/migrations`
- генерирани `start.sh`, `start.bat`, `install-deps.sh`, `install-deps.bat`, `.env.example`

Engine zip **не** копира изрично seed файловете в отделна стъпка. `packages/db` се копира с `rsync` без `node_modules`, така че `packages/db/prisma/seed.ts` и клиентските seed-ове влизат в пакета като част от `packages/db`.

Installer-ът тегли engine от:

```text
https://github.com/bbmarsiano/erp-platform/releases/download/v{VERSION}-engine/dflow-engine-{VERSION}.zip
```

Източник: `installer/internal/engine/engine.go` (`RELEASE_URL`).

На GitHub към датата на одита съществуват релиъзи `v0.7.1`, `v0.7.1-engine`, `v0.7.1-installer`, всички сочат комит `8b0966b`. По-стари: `v0.7.0*`, `v0.6.0*`, `v0.5.1*`.

Локални тагове в това копие: `v0.1.0` … `v0.6.0`. Локален таг `v0.7.1`: **НЕ СЪЩЕСТВУВА** (таговете `v0.7.0` и `v0.7.1` са на `origin`, не са fetch-нати локално).

### 1.3 Как е издаден v0.7.1

Комит: `8b0966b` — `release: v0.7.1 — POS invoicing, Backup rewrite, fixes`  
Автор: marsiano, 07.07.2026.  
Таговете на origin `v0.7.1`, `v0.7.1-engine`, `v0.7.1-installer` сочат същия комит.

Променени файлове в `8b0966b` (7 файла):

| Файл | Промяна |
|------|---------|
| `CHANGELOG.md` | Създаден като нов файл (преди този комит CHANGELOG.md в `543b663` / v0.7.0 **НЕ СЪЩЕСТВУВА**) |
| `apps/api/src/routes/health.route.ts` | `version: '0.7.0'` → `'0.7.1'` |
| `apps/web/src/version.ts` | `APP_VERSION` `'0.7.0'` → `'0.7.1'` |
| `installer/internal/updater/updater.go` | `CURRENT_VERSION` `"0.7.0"` → `"0.7.1"` |
| `installer/main.go` | `VERSION` `"0.7.0"` → `"0.7.1"` |
| `package.json` | `"version": "0.7.0"` → `"0.7.1"` |
| `scripts/package-engine.sh` | Премахнат излишен `done` (поправка на shell синтаксис) |

Следващ комит `9883fb5` (`docs: update README for v0.7.1`) обновява само `README.md`. Той **не** е част от тага `v0.7.1`.

Функционалността, описана в CHANGELOG за v0.7.1 (POS фактури, Backup rewrite, поправки), е влязла в `main` **преди** release комита. Release комитът само вдига версията и създава CHANGELOG.

След v0.7.1 в `main` има още комити (API keys, invoice import, license-server и др.), но платформената версия остава `0.7.1`. Нови миграции след тага:

| Миграция | Какво добавя |
|----------|----------------|
| `packages/db/prisma/migrations/20260710120000_add_api_keys/migration.sql` | таблица `ApiKey` |
| `packages/db/prisma/migrations/20260826120000_add_invoice_source_import/migration.sql` | колона `Invoice.source` |

Тези две миграции **не** са в дървото на `8b0966b`. Инсталация на v0.7.1 няма `ApiKey` и няма `Invoice.source`.

Схема на BOM в `8b0966b` е същата като на HEAD: `productId String @unique`, `version String @default("1.0")`.

---

## 2. GIT КОНВЕНЦИИ

### 2.1 Модел на клоните

| Факт | Стойност |
|------|----------|
| Локални клони | само `main` |
| Remote клони | само `origin/main` (`git ls-remote --heads origin`) |
| Клон `dev` | НЕ СЪЩЕСТВУВА в git, въпреки че CI слуша `main` и `dev` (`.github/workflows/ci.yml`) |
| Feature клони | НЕ СЪЩЕСТВУВАТ |
| Merge комити в цялата история | 0 (`git log --merges`) |
| Pull requests в GitHub API (`/repos/bbmarsiano/erp-platform/pulls?state=all`) | празен списък `[]` |
| PR template | НЕ СЪЩЕСТВУВА (`.github/` съдържа само `workflows/`) |
| CONTRIBUTING.md | НЕ СЪЩЕСТВУВА |

Реалният модел е **линейна история директно в `main`**. Няма evidence за merge на feature клони.

### 2.2 Формат на commit съобщенията (последните 50)

Общо комити в `HEAD`: 176.

От последните 50:

| Префикс / форма | Брой |
|-----------------|------|
| `fix:` / `fix(...)` | 20 |
| `feat:` / `feat(...)` | 17 |
| `docs:` | 3 |
| `chore:` | 2 |
| `release:` | 1 |
| `refactor:` | 1 |
| `security:` | 1 |
| Свободно изречение без префикс | 5 |

Петте без conventional префикс:

| Комит | Съобщение |
|-------|-----------|
| `087266c` | Add frontend import form for historical invoices (Finance > Fakturi) |
| `b5caa09` | Add historical invoice import endpoint (POST /finance/invoices/import) with Zod validation |
| `6509a62` | Clarify product archive UX: rename to Архивирай/Върни от архив, add Active/Archived/All filter |
| `c7ff4cb` | Add customer edit UI in Finance module (address/city/email columns + edit form) |
| `3c0e258` | Allow editing user email from Settings > Users |

Наблюдавани конвенции в последните 50:

- Език: английски.
- Често има scope: `feat(license-server):`, `fix(license-server):`.
- Release съобщения: `chore: release v0.7.0`, `release: v0.7.1 — POS invoicing, Backup rewrite, fixes`.
- Много комити имат trailer `Co-authored-by: Cursor <cursoragent@cursor.com>`.
- Conventional Commits като задължителен hook: НЕ СЪЩЕСТВУВА (`husky`, `commitlint`, `lint-staged` липсват).

Пълният списък на последните 50 (най-новият първи):

```text
e7f9590 docs: module inventory for Mr. Dino tender (BG16RFPR001-1.012-1367)
087266c Add frontend import form for historical invoices (Finance > Fakturi)
b5caa09 Add historical invoice import endpoint (POST /finance/invoices/import) with Zod validation
6509a62 Clarify product archive UX: rename to Архивирай/Върни от архив, add Active/Archived/All filter
c7ff4cb Add customer edit UI in Finance module (address/city/email columns + edit form)
3c0e258 Allow editing user email from Settings > Users
5f0290a refactor: admin pricing page now reads live Stripe prices instead of legacy per-tier config
358a3ab fix(license-server): generate-trial now honors product field for license record and email content
bdc35a2 feat(license-server): add stripe-webhook Edge Function for automatic license provisioning
ce5af6b feat(license-server): add products reference table, Stripe FK, and create-checkout-session Edge Function
8d6016b chore: untrack backup dumps and supabase .temp from previous add -A
60b024f security: migrate license-server to new Supabase secret/publishable keys, remove service_role exposure from admin SPA, gate privileged ops behind authenticated edge functions
19d6394 feat(license-server): multi-product support for ERP and CRM
f755bec feat: long-lived API keys for M2M integrations (dfk_live_*)
9883fb5 docs: update README for v0.7.1
8b0966b release: v0.7.1 — POS invoicing, Backup rewrite, fixes
8457dd3 fix: stop overwriting detailed restore-test note from frontend
96b3b06 feat: implement real restore-to-temp-database test
cf2c7d2 fix: anchor backup default path via package.json lookup, not dirname depth counting
a16069c fix: require absolute backup paths, remove cwd-dependent default
829d135 feat: validate backup target path at policy save time
1400644 feat: encrypt backup files with AES-256-GCM
ef66526 fix: backup runner target directory resolution
59770c0 fix: backup agent — remove Go daemon dependency, use Node.js direct implementation
585be0c fix: swagger UI serve static assets locally for HTTP access
3f6f0bb feat: help docs for POS counterparties/invoices + Finance module help
474bbf9 fix: white screen after login — tenant sync loop + error boundary
f79180c fix: POS counterparties and invoices menu visibility when Finance is disabled
79e0195 fix: posInvoiceLastNumber prisma client + wmsManifest import alias
a3a476f feat: POS counterparties and invoicing without Finance module
286af45 fix: bundle cross-module finance automation imports in pos/scm production build
ae4c4c1 fix: moduleLoader checks dist/ first for production module loading
3fcb23f fix: cast jwt.verify result to JwtPayload type in authenticate middleware
f346a39 fix: add FastifyRequest user type augmentation in @dflow/core middleware
4450b55 fix: production build module path resolution for server deployment
543b663 chore: release v0.7.0
b4ac463 fix: add Периоди to Finance sidebar menu
c9051de feat: finance module phase 5 — period closing, period enforcement, finance dashboard card
f4681e2 feat: finance module phase 4 — bank accounts, transactions, reconciliation, financial reports
9272401 fix: invoices generate real PDF files instead of printable HTML
ce871af feat: finance module phase 3 — journal entries, double-entry bookkeeping, POS/SCM automation
33f89b8 feat: finance module phase 2 — invoices, receivables, payables, document numbering
a96b4b8 feat: finance module phase 1 — schema foundation, customers, chart of accounts, tenant module toggle
2728602 docs: update TESTING.md to v0.6.0
78e7190 feat: v0.6.0 — RBAC, SCM redesign, MES fix, Backup improvements, стокова разписка, session warning, data export, trial system
ab79ad9 fix: BigInt serialization in backup restore/points endpoint
2ec0d7e fix: backup job startedAt, dev simulation mode, verify handler
fe41a80 fix: backup stale jobs cleanup, targetPath validation and button feedback
f447928 feat: backup module UI redesign
49209da feat: role-based menu visibility and route protection
```

### 2.3 CI

Конфигурация: `.github/workflows/ci.yml`, `.github/workflows/release.yml`, `.github/workflows/deploy.yml`.

**CI** (`.github/workflows/ci.yml`):

| Тригер | Стойност |
|--------|----------|
| `push` | клони `main`, `dev` |
| `pull_request` | към `main` |

Jobs:

| Job | Какво пуска |
|-----|-------------|
| `typecheck` | `pnpm install --no-frozen-lockfile`, `pnpm db:generate`, `tsc --noEmit` за `@dflow/api` и `@dflow/web` |
| `build` | същият install/generate, после `pnpm --filter @dflow/api build` и `pnpm --filter @dflow/web build` |
| `installer-build` | `go build` на `installer/` за linux |

CI **не** пуска:

- unit/integration тестове (няма такава стъпка)
- `go test`
- Prisma migrate
- lint
- typecheck на модулите (`modules/*`) като отделен `tsc`

**Release** — виж §1.2. Тригер само таг `v*`.

**Deploy** (`.github/workflows/deploy.yml`): `workflow_dispatch` only. Коментарът в файла казва, че Vercel е вързан към GitHub и auto-deploy-ва при push към `main`; workflow-ът е изключен. `vercel.json` билд-ва само `@dflow/web`.

---

## 3. КАК СЕ ДОБАВЯ ФУНКЦИОНАЛНОСТ — пример: POS контрагенти и фактури без Finance

Избраният пример е реалната функционалност от `CHANGELOG.md` v0.7.1: „POS Контрагенти + Фактури без Finance модул“. Тя е влязла в няколко последователни комита в `main`, без feature клон и без PR.

Git **не** пази реда, в който файловете са редактирани вътре в един комит. По-долу комитите са в хронологичен ред; файловете във всеки комит са в реда на `git show --name-only` (азбучен ред на git).

### 3.1 Комит `a3a476f` — основната функционалност

Съобщение: `feat: POS counterparties and invoicing without Finance module`  
Дата: 02.07.2026.

| Ред в `git show --name-only` | Файл | Роля в слоя |
|------------------------------|------|-------------|
| 1 | `apps/api/src/routes/users.route.ts` | Tenant update приема `posInvoiceStartNumber` |
| 2 | `apps/web/src/components/layout/Sidebar.tsx` | Меню: Контрагенти / Фактури, `hideWhenFinance` |
| 3 | `apps/web/src/modules/pos/PosRouter.tsx` | Frontend маршрути |
| 4 | `apps/web/src/modules/pos/hooks/usePos.ts` | React Query hooks |
| 5 | `apps/web/src/modules/pos/pages/Counterparties.tsx` | UI списък |
| 6 | `apps/web/src/modules/pos/pages/CounterpartyDetail.tsx` | UI детайл |
| 7 | `apps/web/src/modules/pos/pages/PosDashboard.tsx` | Каса |
| 8 | `apps/web/src/modules/pos/pages/PosInvoiceDetail.tsx` | UI фактура |
| 9 | `apps/web/src/modules/pos/pages/PosInvoices.tsx` | UI списък фактури |
| 10 | `apps/web/src/pages/Settings.tsx` | Настройки → Фирма → начален номер на фактури |
| 11 | `modules/pos/manifest.ts` | `navItems` за Контрагенти и Фактури |
| 12 | `modules/pos/module.plugin.ts` | Регистрация на routes в plugin |
| 13 | `modules/pos/package.json` | зависимост `pdfmake` |
| 14 | `modules/pos/src/routes/counterparties.route.ts` | HTTP route `/api/pos/counterparties` |
| 15 | `modules/pos/src/routes/pos-invoices.route.ts` | HTTP route `/api/pos/invoices` |
| 16 | `modules/pos/src/services/counterparty.service.ts` | Service слой |
| 17 | `modules/pos/src/services/pos-invoice-pdf.service.ts` | PDF |
| 18 | `modules/pos/src/services/pos-invoice.service.ts` | Service слой |
| 19 | `modules/pos/src/utils/module-check.ts` | Проверка дали Finance е включен |
| 20 | `packages/db/prisma/migrations/20260702120000_add_pos_invoices_and_counterparties/migration.sql` | SQL миграция |
| 21 | `packages/db/prisma/schema.prisma` | Модели `PosInvoice`, полета в `Tenant`/`Sale`/`Customer` |
| 22 | `pnpm-lock.yaml` | lockfile след `pdfmake` |
| 23 | `scripts/build-modules.sh` | `--external:pdfmake` за POS |

Слоевете, поискани в заданието, в този пример:

| Слой | Как е направен в този пример |
|------|------------------------------|
| Prisma модел | `PosInvoice` + `Tenant.posInvoiceStartNumber` / `posInvoiceLastNumber` в `packages/db/prisma/schema.prisma`. Контрагентите ползват вече съществуващия модел `Customer`, не нов модел. |
| Миграция | Нов каталог `packages/db/prisma/migrations/20260702120000_add_pos_invoices_and_counterparties/migration.sql`. SQL-ът е с `IF NOT EXISTS` / `duplicate_object` guards. |
| Route | `modules/pos/src/routes/counterparties.route.ts`, `modules/pos/src/routes/pos-invoices.route.ts` |
| Service | `modules/pos/src/services/counterparty.service.ts`, `pos-invoice.service.ts`, `pos-invoice-pdf.service.ts` |
| Frontend страница | `Counterparties.tsx`, `CounterpartyDetail.tsx`, `PosInvoices.tsx`, `PosInvoiceDetail.tsx` |
| Регистрация в менюто | `apps/web/src/components/layout/Sidebar.tsx` (реалното меню **не** чете `manifest.navItems`; Sidebar има собствен `navGroups`) + `modules/pos/manifest.ts` |
| Права по роли | В този комит POS routes ползват само `authenticate`. `requireRole` в POS counterparties: **НЕ СЪЩЕСТВУВА**. Ролеви ключове `pos-counterparties` / `pos-invoices` са добавени в следващия fix комит. |
| Manifest | `modules/pos/manifest.ts` — добавени два `navItems` |
| CHANGELOG | В този комит CHANGELOG **не** е пипан. CHANGELOG.md се появява едва в release комита `8b0966b`. |

Plugin регистрация след комита (`modules/pos/module.plugin.ts`):

```text
fastify.register(counterpartiesRoute, { prefix: '/api/pos' })
fastify.register(posInvoicesRoute, { prefix: '/api/pos' })
```

Зареждане на модула: `apps/api/src/plugins/moduleLoader.ts` чете `modules/pos/dist/module.plugin.js` в production или `module.plugin.ts` в dev. Картата е `MODULE_FEATURE_MAP.pos = 'module:pos'`.

### 3.2 Комит `79e0195` — Prisma client след ново поле

Съобщение: `fix: posInvoiceLastNumber prisma client + wmsManifest import alias`

| Файл | Промяна |
|------|---------|
| `packages/db/package.json` | `build` става `prisma generate && tsc`; добавен script `db:seed:stadlogistik` |
| `modules/*/manifest.js` и `manifest.d.ts` | изтрити компилирани manifest файлове от git |

Това е конвенцията след schema промяна: `@dflow/db` build първо вика `prisma generate`. `apps/api/package.json` build е `pnpm --filter @dflow/db build && tsc`.

### 3.3 Комит `f79180c` — меню и права

Съобщение: `fix: POS counterparties and invoices menu visibility when Finance is disabled`

| Файл | Промяна |
|------|---------|
| `apps/web/src/components/layout/Sidebar.tsx` | видимост при изключен Finance |
| `apps/web/src/lib/menuPermissions.ts` | ключове `pos-counterparties`, `pos-invoices` → `SUPER_ADMIN`, `ADMIN`, `MANAGER`, `OPERATOR` |
| `apps/web/src/lib/tenantModules.ts` | helper за Finance |
| `apps/web/src/modules/pos/PosRouter.tsx` | `PosFinanceDisabledRoute` пренасочва към `/pos` ако Finance е включен |
| `apps/web/src/modules/pos/pages/PosDashboard.tsx` | UI |
| `apps/web/src/pages/Settings.tsx` | UI |
| `apps/web/src/store/auth.store.ts` | tenant module state |

Frontend route guard: `apps/web/src/App.tsx` → `ProtectedModule moduleId="pos"` → `RoleProtectedRoute` → `canAccessModule` от `menuPermissions.ts`.

### 3.4 Комит `3f6f0bb` — help текстове

`apps/web/src/pages/Help.tsx` плюс два license-server admin файла.

### 3.5 Какво този пример показва за MES/BOM работа

Реалният ред в историята е:

1. Schema + SQL миграция в `packages/db/prisma/`
2. Backend route + service в `modules/<mod>/src/`
3. Регистрация в `modules/<mod>/module.plugin.ts`
4. Manifest `navItems`
5. Frontend pages/hooks/router
6. Sidebar (отделно от manifest)
7. `menuPermissions.ts` (понякога в следващ комит)
8. `prisma generate` чрез `@dflow/db` build
9. CHANGELOG едва при release комит, не при feature комит

За сравнение, Finance модулът е добавен на фази (`a96b4b8` … `c9051de`), всяка фаза със собствена миграция (`20260626120000_add_finance_foundation` и следващите). Същият слоест модел: schema → migration → routes/services → frontend → Sidebar → `menuPermissions` → `moduleLoader` (`MODULE_FEATURE_MAP.finance`).

---

## 4. PRISMA МИГРАЦИИ

### 4.1 Къде са и как се създават

Единствената работна схема: `packages/db/prisma/schema.prisma`.  
`modules/wms/prisma/schema.prisma` е само коментар: „WMS module schema definitions are merged into packages/db/prisma/schema.prisma.“

Миграции: `packages/db/prisma/migrations/<timestamp>_<name>/migration.sql`  
Lock: `packages/db/prisma/migrations/migration_lock.toml` (`provider = "postgresql"`)

Списък на HEAD:

| Каталог | Тип |
|---------|-----|
| `20260506090052_init_core_schema` | начална схема |
| `20260507055755_wms_schema` | нови таблици |
| `20260507115000_scm_schema` | нови таблици |
| `20260507124500_mes_schema` | нови таблици, вкл. BOM |
| `20260507170500_pos_schema` | нови таблици |
| `20260507184500_backup_schema` | нови таблици |
| `20260608140500_add_barcode_to_product` | `ALTER TABLE Product ADD barcode` |
| `20260609103000_add_product_price` | `ALTER TABLE Product ADD price` |
| `20260610120000_add_legal_fields_to_tenant` | `ALTER TABLE Tenant ADD` няколко колони |
| `20260626120000_add_finance_foundation` | нови таблици + `Tenant.enabledModules` |
| `20260626140000_add_finance_invoices_phase2` | нови таблици |
| `20260626160000_add_finance_journal_phase3` | нови таблици + `Sale.customerId` |
| `20260630120000_add_finance_banking_phase4` | нови таблици |
| `20260702120000_add_pos_invoices_and_counterparties` | нови таблици + колони в `Tenant` |
| `20260710120000_add_api_keys` | нова таблица (след v0.7.1) |
| `20260826120000_add_invoice_source_import` | `Invoice.source` (след v0.7.1) |

Скриптове:

| Команда | Какво прави | Файл |
|---------|-------------|------|
| `pnpm db:generate` | `prisma generate` | коренов `package.json` → `packages/db/package.json` |
| `pnpm db:migrate` | `prisma migrate dev --name init_core_schema` | `packages/db/package.json` — името е фиксирано към `init_core_schema` |
| `pnpm db:studio` | Prisma Studio | същото |

Документирана production команда: `prisma migrate deploy --schema packages/db/prisma/schema.prisma` (`README.md`, `SERVER_INSTALL.md`).

Дали миграциите се генерират с `prisma migrate dev`, или SQL се пише на ръка: в repo няма лог от генератора. Факт: по-късните SQL файлове ползват `IF NOT EXISTS` и `DO $$ ... duplicate_object`, което не е default изход на `prisma migrate dev`. Пример: `20260702120000_add_pos_invoices_and_counterparties/migration.sql`, `20260626120000_add_finance_foundation/migration.sql`.

### 4.2 Прилагане при вече инсталиран клиент

Автоматично прилагане при update: **ДА**, през updater-а.

`installer/main.go`: флаг `--update` вика `updater.Run`.

`installer/internal/updater/updater.go` стъпки:

1. Лиценз + `allowedVersion`
2. Чете `DATABASE_URL` от `.env`
3. `pg_dump` към `backups/backup-v{CURRENT_VERSION}-{timestamp}.sql`
4. Тегли нов engine zip, трие `apps`, `modules`, `packages`, `scripts`, разархивира
5. `runMigrations` → `prismacli.RunMigrateDeploy`
6. Записва версията в `~/.dflow/version`

`installer/internal/prismacli/prismacli.go` пуска:

```text
prisma migrate deploy --schema <installPath>/packages/db/prisma/schema.prisma
```

или fallback `npx prisma@5.22.0 migrate deploy --schema ...`.

Ръчен път: `SERVER_INSTALL.md` секция „Обновяване на версията“ — stop service, `pg_dump`, нова версия, `prisma migrate deploy`, start.

При **нова** инсталация: `installer/internal/setup/setup.go` вика същия `RunMigrateDeploy` след създаване на базата. Seed се пуска по-късно от wizard-а (`installer/internal/wizard/wizard.go` → `setup.Seed`).

`prisma generate` в updater-а: **НЕ СЪЩЕСТВУВА**. Updater-ът не вика generate. `SERVER_INSTALL.md` описва generate като ръчна стъпка след инсталация. `CHANGELOG.md` v0.7.1 записва, че Prisma client се регенерира при build (`packages/db/package.json` script `build`).

### 4.3 Примери за промяна на съществуващ модел

В ERP Prisma миграциите има `ALTER TABLE ... ADD COLUMN` върху съществуващи таблици. Няма `DROP COLUMN`, няма `ALTER COLUMN`, няма `DROP INDEX` (`grep` по `packages/db/prisma/migrations`).

| Миграция | Промяна на съществуващ модел |
|----------|------------------------------|
| `20260608140500_add_barcode_to_product` | `Product.barcode` + unique index |
| `20260609103000_add_product_price` | `Product.price` |
| `20260610120000_add_legal_fields_to_tenant` | правни полета на `Tenant` |
| `20260626120000_add_finance_foundation` | `Tenant.enabledModules` |
| `20260626160000_add_finance_journal_phase3` | `Sale.customerId` + FK + index |
| `20260702120000_add_pos_invoices_and_counterparties` | `Tenant.posInvoiceStartNumber`, `posInvoiceLastNumber` |
| `20260826120000_add_invoice_source_import` | `Invoice.source` |

Промяна, която маха unique constraint или сменя типа на колона: **НЕ СЪЩЕСТВУВА** в `packages/db/prisma/migrations`.

### 4.4 Какво прави инсталаторът / ъпдейтърът при нова миграция

| Момент | Действие | Файл |
|--------|----------|------|
| Fresh install | `CREATE DATABASE`, пише `.env`, `prisma migrate deploy` | `installer/internal/setup/setup.go` |
| Fresh install seed | wizard вика `packages/db/prisma/seed.ts` | `installer/internal/setup/setup.go` `Seed`, `wizard.go` |
| Update | backup → смяна на engine файлове → `prisma migrate deploy` | `installer/internal/updater/updater.go` |
| Update seed | НЕ СЪЩЕСТВУВА (seed не се пуска при `--update`) | `updater.go` |
| Update generate | НЕ СЪЩЕСТВУВА в updater кода | `updater.go`, `prismacli.go` |
| Неуспешна миграция | rollback: `DROP SCHEMA public CASCADE; CREATE SCHEMA public;` после `psql -f backup.sql` | `updater.go` `rollback` |

Engine пакетът носи schema + migrations (`scripts/package-engine.sh` стъпка 11). Без новата папка в `migrations/` `migrate deploy` няма какво да приложи.

---

## 5. ТЕСТОВЕ

### 5.1 Рамка

| Рамка | Състояние |
|-------|-----------|
| Vitest | НЕ СЪЩЕСТВУВА (няма `vitest` в package.json файловете, няма `vitest.config`) |
| Jest | НЕ СЪЩЕСТВУВА |
| Mocha | НЕ СЪЩЕСТВУВА |
| Файлове `*.test.ts` / `*.spec.ts` / `*.test.tsx` | 0 |
| Go тестове | 1 файл: `installer/internal/config/config_test.go` |

`TESTING.md` е ръководство за ръчно приемане след installer (health, login, barcode), не автоматизирана suite.

CI не пуска тестове (§2.3).

### 5.2 Колко теста има и какво покриват

Единствените автоматизирани тестове в repo (извън `node_modules`):

| Тест | Файл | Какво проверява |
|------|------|-----------------|
| `TestExtractPortFromDatabaseURL` | `installer/internal/config/config_test.go` | 4 URL случая за порт, default 5432 |
| `TestParseDatabaseURL` | същият файл | host/port/user/password/dbname |

Покритие на API, MES, BOM, frontend, Prisma: **НЕ СЪЩЕСТВУВА**.

### 5.3 Тестова база данни

| Елемент | Състояние |
|---------|-----------|
| `docker-compose` | НЕ СЪЩЕСТВУВА |
| `TEST_DATABASE_URL` / `dflow_erp_test` | НЕ СЪЩЕСТВУВА |
| Скрипт за вдигане на тестова БД | НЕ СЪЩЕСТВУВА |
| Dev URL в `.env.example` | `postgresql://dimitarmitrev@localhost:5432/erp_dev` |

### 5.4 Изрично

Автоматизирани тестове за приложния код (API, модули, UI) **НЯМА**. Има само два Go unit теста за parse на `DATABASE_URL` в installer config.

---

## 6. MES И BOM — текущо състояние

### 6.1 Карта на `BillOfMaterials` и `BomItem`

Източник на истината: `packages/db/prisma/schema.prisma`. SQL създаване: `packages/db/prisma/migrations/20260507124500_mes_schema/migration.sql`. След тази миграция BOM таблиците не са променяни.

#### `BillOfMaterials`

| Поле | Тип Prisma | DB | Ограничения / default |
|------|------------|----|------------------------|
| `id` | `String @id @default(cuid())` | `TEXT PK` | PK `BillOfMaterials_pkey` |
| `tenantId` | `String` | `TEXT NOT NULL` | FK → `Tenant.id` `ON DELETE RESTRICT` |
| `productId` | `String @unique` | `TEXT NOT NULL` | **UNIQUE** индекс `BillOfMaterials_productId_key`; FK → `Product.id` `ON DELETE RESTRICT` |
| `version` | `String @default("1.0")` | `TEXT NOT NULL DEFAULT '1.0'` | няма unique по `(productId, version)` |
| `isActive` | `Boolean @default(true)` | `BOOLEAN NOT NULL DEFAULT true` | |
| `createdAt` | `DateTime @default(now())` | `TIMESTAMP(3)` | |
| `updatedAt` | `DateTime @updatedAt` | `TIMESTAMP(3) NOT NULL` | |
| `items` | `BomItem[]` | — | 1:N |
| `workOrders` | `WorkOrder[]` | — | 1:N през `WorkOrder.bomId` |

Индекси върху `BillOfMaterials`:

| Индекс | Колони | Файл |
|--------|--------|------|
| PK | `id` | migration.sql |
| UNIQUE | `productId` | `CREATE UNIQUE INDEX "BillOfMaterials_productId_key"` |
| `@@index([tenantId])` | — | **НЕ СЪЩЕСТВУВА** в schema.prisma |
| Unique `(tenantId, productId)` | — | **НЕ СЪЩЕСТВУВА** |

Релация от продукта: `Product.bom BillOfMaterials?` — optional **1:1**, защото `productId` е `@unique`.

#### `BomItem`

| Поле | Тип Prisma | DB | Ограничения |
|------|------------|----|-------------|
| `id` | `String @id @default(cuid())` | `TEXT PK` | |
| `bomId` | `String` | `TEXT NOT NULL` | FK → `BillOfMaterials.id` `ON DELETE RESTRICT` |
| `componentId` | `String` | `TEXT NOT NULL` | FK → `Product.id` `ON DELETE RESTRICT`; relation name `BomComponent` |
| `quantity` | `Float` | `DOUBLE PRECISION NOT NULL` | |
| `unit` | `String?` | `TEXT` | |
| `note` | `String?` | `TEXT` | |

Индекси / unique върху `BomItem`: само PK. Unique `(bomId, componentId)`: **НЕ СЪЩЕСТВУВА**. Index по `bomId`: **НЕ СЪЩЕСТВУВА** (PostgreSQL не създава автоматичен индекс за FK).

`BomItem` няма `createdAt` / `updatedAt`.

### 6.2 Всички места, където се чете или пише BOM

#### Schema / SQL

| Файл | Операция |
|------|----------|
| `packages/db/prisma/schema.prisma` | модели + `Product.bom` + `Tenant.billOfMaterials` |
| `packages/db/prisma/migrations/20260507124500_mes_schema/migration.sql` | CREATE TABLE / UNIQUE / FK |

#### Backend MES

| Файл | Четене / писане |
|------|-----------------|
| `modules/mes/src/routes/products-bom.route.ts` | `findMany`, `create`, `findFirst` по `productId`, `updateMany` (`version`, `isActive`), `bomItem.create`, `bomItem.deleteMany` |
| `modules/mes/src/routes/work-orders.route.ts` | `resolveBomId` → `billOfMaterials.findFirst({ tenantId, productId, isActive: true })`; `findFirst` + `items`; запис на `WorkOrder.bomId` |
| `modules/mes/src/routes/reports.route.ts` | `GET /reports/bom-summary` → `billOfMaterials.findMany` + items; orders-by-period include `bom` |
| `modules/mes/src/services/production.service.ts` | **не** пипа BOM; само `workOrder.findMany` |
| `modules/mes/src/types/mes.types.ts` | `BomItemInput`, `WorkOrderCreateInput.bomId?` |
| `modules/mes/module.plugin.ts` | регистрира `productsBomRoute` на `/api/mes` |
| `modules/mes/manifest.ts` | nav `/mes/bom` |

MES routes ползват само `authenticate`. `requireRole` / `requireTenantModule` в `modules/mes`: **НЕ СЪЩЕСТВУВА**.

Няма DELETE на цял BOM. Няма PUT на `BomItem` (само POST add и DELETE item). Frontend hook за `PUT /api/mes/bom/:id`: **НЕ СЪЩЕСТВУВА** в `apps/web/src/modules/mes/hooks/useMes.ts`. Полето `version` се показва, но UI за редакция на version: **НЕ СЪЩЕСТВУВА**. `BomList.tsx` създава с hardcoded `version: '1.0'`.

#### Друг backend

| Файл | Как ползва BOM |
|------|----------------|
| `apps/api/src/routes/export.route.ts` | `billOfMaterials.findMany`, `bomItem.findMany`; export `version: '0.5.1'` |
| `modules/finance/src/services/automation.service.ts` | `product.bom` (1:1) за `isFinishedGood`; include `bom: { select: { id: true } }` при POS продажба и SCM доставка |

#### Seeds

| Файл | Операция |
|------|----------|
| `packages/db/prisma/seed.ts` | `billOfMaterials.upsert({ where: { productId: prod001.id } })` — разчита на `@unique productId` |
| `packages/db/prisma/seed-metalkonstrukt.ts` | `bomItem.deleteMany`, `billOfMaterials.deleteMany`, после `create` на две BOM |
| `packages/db/prisma/seed-stadlogistik.ts` | пише `prisma.bOM` / `prisma.bOMLine` — тези модели **НЕ СЪЩЕСТВУВАТ** в `schema.prisma` (реалните имена са `BillOfMaterials` / `BomItem`) |
| `packages/db/prisma/seed-chart-of-accounts.ts` | не пипа BOM |

#### Frontend

| Файл | Как ползва BOM |
|------|----------------|
| `apps/web/src/modules/mes/hooks/useMes.ts` | `GET/POST /api/mes/bom`, `GET /api/mes/bom/${productId}`, `POST /api/mes/bom/${id}/items` |
| `apps/web/src/modules/mes/pages/BomList.tsx` | списък; линк `/mes/bom/${b.productId}`; create по `productId` |
| `apps/web/src/modules/mes/pages/BomDetail.tsx` | `useParams().productId` → `useBom(productId)` |
| `apps/web/src/modules/mes/MesRouter.tsx` | `bom/:productId` |
| `apps/web/src/modules/mes/pages/WorkOrders.tsx` | select продукт от `bomList` с `key={b.productId}`; optional `bomId` |
| `apps/web/src/modules/mes/pages/WorkOrderDetail.tsx` | `wo.bom.items` за показ на количества |
| `apps/web/src/modules/mes/pages/MesDashboard.tsx` | брой активни BOM |
| `apps/web/src/modules/mes/pages/Reports.tsx` | таб „Рецептури“, `GET /api/mes/reports/bom-summary` |
| `apps/web/src/components/layout/Sidebar.tsx` | `/mes/bom` |
| `apps/web/src/pages/settings/ExportData.tsx` | секция `boms` / `billsOfMaterials` + `bomItems` |
| `apps/web/src/pages/Help.tsx` | help текст за MES BOM |
| `apps/web/src/App.tsx` | `/mes/*` зад `ProtectedModule moduleId="mes"` |

Роли за MES меню: `menuPermissions.mes` = `SUPER_ADMIN`, `ADMIN`, `MANAGER`, `OPERATOR` (`apps/web/src/lib/menuPermissions.ts`). Manifest `navItems` за BOM иска `ADMIN`, `MANAGER` (`modules/mes/manifest.ts`), но Sidebar **не** прилага `manifest.requiredRole` — MES items в Sidebar нямат `permissionId`.

Документация: `docs/manual/bg/manual.md` §7.1, `docs/MODULE_INVENTORY.md` секция MES.

### 6.3 Къде `WorkOrder` сочи към BOM

| Място | Как |
|-------|-----|
| `packages/db/prisma/schema.prisma` `WorkOrder.bomId String?` + `bom BillOfMaterials?` | optional FK |
| `packages/db/prisma/migrations/20260507124500_mes_schema/migration.sql` | `"bomId" TEXT`; FK `WorkOrder_bomId_fkey` `ON DELETE SET NULL` |
| `modules/mes/src/routes/work-orders.route.ts` `POST /orders` | `resolveBomId(...)` записва `bomId` |
| същият файл `ensureWorkOrderConsumptions` | ако няма consumptions, взима BOM по `order.bomId` или по product; ако `!order.bomId`, прави `workOrder.update({ bomId })` |
| същият файл `PUT /orders/:id` | приема `bomId: body.bomId` |
| същият файл `workOrderInclude` | `bom: { include: { items: { include: { component: true } } } }` |
| `modules/mes/src/routes/reports.route.ts` | orders-by-period include `bom` |
| `apps/web/src/modules/mes/pages/WorkOrders.tsx` | формата праща `bomId` |
| `apps/web/src/modules/mes/hooks/useMes.ts` | `useCreateWorkOrder` приема `bomId?` |
| `apps/web/src/modules/mes/pages/WorkOrderDetail.tsx` | чете `wo.bom.items` |
| `apps/api/src/routes/export.route.ts` | експортва `workOrders` (включително `bomId` като колона на реда) |
| `packages/db/prisma/seed-metalkonstrukt.ts` | трие `workOrder` преди BOM; в показания seed няма създаване на work order с `bomId` |

`WorkOrder.bomId` е nullable. Нареждане може да съществува без BOM.

### 6.4 Какво се чупи, ако `productId` престане да бъде `@unique`

Това са конкретни зависимости от уникалността, не хипотези за бъдещ код.

| Място | Текущо поведение | Какво се чупи при повече от една BOM на продукт |
|-------|------------------|--------------------------------------------------|
| `schema.prisma` `productId String @unique` | Prisma третира връзката като 1:1 | `Product.bom BillOfMaterials?` става невалидна 1:1 релация; Prisma изисква unique от страната на FK за 1:1 |
| SQL `BillOfMaterials_productId_key` | Втора BOM за същия продукт се отказва от PostgreSQL | Unique index трябва да се махне в миграция; такава миграция днес **НЕ СЪЩЕСТВУВА** |
| `packages/db/prisma/seed.ts` `upsert({ where: { productId } })` | Валиден unique where | Prisma Client няма да приеме `where: { productId }` без unique |
| `GET /api/mes/bom/:productId` | `findFirst({ tenantId, productId })` връща единствения ред | `findFirst` без `orderBy` връща произволен ред измежду версиите |
| `MesRouter` `bom/:productId` + `BomDetail` | URL е продуктов id | Детайлът не може да адресира конкретна версия |
| `BomList` линк `/mes/bom/${b.productId}` | Един линк на продукт | Няколко реда сочат към един и същ URL |
| `WorkOrders.tsx` `<option key={b.productId}>` | Един option на продукт | Дублирани React keys; списъкът продукти идва от BOM редове |
| `resolveBomId` | `findFirst({ tenantId, productId, isActive: true })` | При две активни BOM изборът е неопределен |
| `automation.service.ts` `product.bom` | `if (product.bom) return true` | Include на 1:1 `bom` спира да компилира / работи след смяна на релацията към масив |
| `POST /api/mes/bom` | Втора BOM за същия продукт пада от DB unique | След махане на unique втората BOM минава без проверка в route (няма application-level unique check) |

Места, които **няма** да се счупят само от махането на unique, защото работят по `bom.id` или по списък:

- `PUT /bom/:id`, `POST /bom/:id/items`, `DELETE /bom/:id/items/:itemId`
- `GET /bom` (`findMany`)
- `GET /reports/bom-summary`
- `WorkOrder.bomId` (сочи към конкретен BOM id)
- export `findMany`

---

## 7. СЪВМЕСТИМОСТ С ВЕЧЕ ИНСТАЛИРАНИ КЛИЕНТИ

Има работеща продукционна инсталация на v0.7.1 (тагове и GitHub Releases от 07.07.2026, engine/installer от `8b0966b`). Schema на BOM при тази инсталация е същата като HEAD: една BOM на продукт.

### 7.1 Какво реално прави update-ът днес

За клиент с installer:

1. Операторът пуска `dflow-installer --update` (`installer/main.go`, `UpdateBanner.tsx` стъпка 2).
2. Updater сравнява `CURRENT_VERSION` (`0.7.1`) с `allowedVersion` от лицензния сървър.
3. Прави `pg_dump` в `backups/`.
4. Сменя `apps/`, `modules/`, `packages/`, `scripts/`. Пази `.env`, `backups/`, `node_modules`.
5. Пуска `prisma migrate deploy`.
6. При грешка прави destructive rollback: drop на `public` schema + restore от dump.

Ръчен сървър: `SERVER_INSTALL.md` — stop, `pg_dump`, нови файлове, `prisma migrate deploy`, start.

Няма отделен migration runner в Node API при boot. `apps/api/src/server.ts` не вика migrate.

### 7.2 Факти за данните, които BOM миграцията трябва да запази

| Факт | Доказателство |
|------|----------------|
| В продукционната БД има най-много една BOM на `productId` | unique index от `20260507124500_mes_schema` |
| Съществуващите `WorkOrder.bomId` сочат към тези BOM id-та | FK `WorkOrder_bomId_fkey` |
| `BomItem.bomId` сочи към `BillOfMaterials.id` с `ON DELETE RESTRICT` | същата миграция |
| Изтриване на BOM, към която има items, се отказва от DB | `ON DELETE RESTRICT` |
| Изтриване на BOM, към която има work order, слага `bomId = NULL` | `ON DELETE SET NULL` |
| Полето `version` вече е попълнено (`'1.0'` default) | schema + seed |
| Seed/demo BOM ползват `version: '1.0'` | `seed.ts`, `seed-metalkonstrukt.ts` |

Миграция, която само **добавя** колони с default и **маха** unique index, запазва съществуващите редове, ако:

- не се трият `BillOfMaterials` / `BomItem` / `WorkOrder`
- `WorkOrder.bomId` продължава да сочи към същите `BillOfMaterials.id`
- `BomItem.bomId` остава валиден

Това следва от текущите FK. Отделен data-migration скрипт за BOM: **НЕ СЪЩЕСТВУВА**.

### 7.3 Стъпки, които текущият toolchain изисква, за да стигне schema промяна до клиента

Това са съществуващите стъпки, не нов процес:

1. Промяна в `packages/db/prisma/schema.prisma`.
2. Нова папка в `packages/db/prisma/migrations/` със SQL, който работи върху **вече съществуващи** таблици `BillOfMaterials` / `BomItem` / `WorkOrder` (клиентът вече е минал `20260507124500_mes_schema`).
3. SQL трябва да е безопасен при повторно пускане само ако следва стила на по-късните миграции (`IF NOT EXISTS`). По-старите MES SQL нямат такива guards.
4. `prisma generate` (локално / CI `pnpm db:generate` / `@dflow/db` build).
5. Промяна на всички места от §6.4, които разчитат на unique/`Product.bom` 1:1 — иначе TypeScript build в CI (`tsc --noEmit` за api/web) или runtime seed ще паднат.
6. Engine zip трябва да включва новата миграция (`scripts/package-engine.sh` копира `packages/db/prisma/migrations`).
7. Нова платформена версия в петте файла от §1.1, таг `v*`, GitHub Release — иначе updater-ът няма да види по-нова `allowedVersion` / engine zip.
8. На клиента: `--update` или ръчен `migrate deploy`.

### 7.4 Рискове, които следват от текущия код

| Риск | Защо е реален |
|------|----------------|
| Загуба на данни при неуспешен update | `rollback` в `updater.go` прави `DROP SCHEMA public CASCADE` и restore от dump. Ако dump-ът е непълен, данните след drop не се връщат от приложението. |
| Unique index остане | Втора версия на BOM няма да може да се запише; `POST /bom` ще гърми от PostgreSQL. |
| Unique се махне, а кодът остане 1:1 | Виж §6.4: seed upsert, `Product.bom`, URL по `productId`, `resolveBomId`. |
| `prisma migrate deploy` не е пуснат | Updater го пуска; ръчният път в `SERVER_INSTALL.md` също. Ако някой само смени файлове без migrate, Prisma Client ще очаква schema, която БД няма. |
| Prisma Client не е regenerate-нат | Updater не вика generate. Документираният риск е в `TESTING.md` / `SERVER_INSTALL.md`: `Cannot find module '.prisma/client/default'`. |
| Клиент на v0.7.1 няма по-късните миграции | HEAD има `ApiKey` и `Invoice.source`. BOM промяна върху v0.7.1 трябва да се прилага върху schema **без** тези таблици/колони, освен ако update-ът носи и тях. |
| `seed-metalkonstrukt.ts` | `deleteMany` на BOM — опасен върху продукционна БД; installer-ът **не** го пуска. |
| Няма тестове | Няма автоматизирана проверка, че migrate + MES complete работят след schema change (§5). |
| Версията не се bump-не | Кодът на HEAD вече е след v0.7.1, но `package.json` още е `0.7.1`. Updater сравнява semver низове. Без нов таг клиентът няма да изтегли нов engine. |

Стратегия за expand/contract, dual-write, backfill job, feature flag за BOM версии: **НЕ СЪЩЕСТВУВА** в кода.

---

## 8. СИДОВЕ

### 8.1 Устройство и пускане

| Файл | Роля |
|------|------|
| `packages/db/prisma/seed.ts` | Основен seed. Закачен в `packages/db/package.json` → `"prisma"."seed"`. Ползва env `COMPANY_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `LICENSE_KEY`. |
| `packages/db/prisma/seed-metalkonstrukt.ts` | Клиентски demo seed |
| `packages/db/prisma/seed-stadlogistik.ts` | Клиентски seed |
| `packages/db/prisma/seed-chart-of-accounts.ts` | Helper, викан от metalkonstrukt seed; не е самостоятелен npm script |

Команди:

| Команда | Файл | Какво пуска |
|---------|------|-------------|
| `pnpm db:seed` | коренов `package.json` | `pnpm --filter @dflow/db db:seed` → `dotenv -e ../../.env -- tsx prisma/seed.ts` |
| `pnpm db:seed:metalkonstrukt` | коренов `package.json` | `dotenv -e ../../.env -- tsx prisma/seed-metalkonstrukt.ts` |
| `pnpm --filter @dflow/db db:seed:stadlogistik` | само `packages/db/package.json` | `ts-node prisma/seed-stadlogistik.ts` |
| Коренов script `db:seed:stadlogistik` | НЕ СЪЩЕСТВУВА в кореновия `package.json` | |

Installer fresh install: `setup.Seed` пуска **само** `packages/db/prisma/seed.ts` чрез `tsxcli` (`installer/internal/setup/setup.go`). Клиентските seed-ове installer-ът не пуска.

`seed.ts` прави upsert (не трие базата):

- Tenant, SUPER_ADMIN user, LicenseKey с features `module:wms|mes|scm|pos|backup` (без finance)
- Warehouse `WH-01` + локации
- Продукти `PROD-001..003`
- Доставчици `SUP-001`, `SUP-002`
- Една BOM за `PROD-001` с два компонента (`upsert` по `productId`)
- Каса `CASH-01`
- Backup policy `default-backup-policy`

### 8.2 Клиентски seed-ове и разлики

| | `seed.ts` | `seed-metalkonstrukt.ts` | `seed-stadlogistik.ts` |
|--|-----------|--------------------------|-------------------------|
| Предназначение | default / installer / demo фирма от env | „Металконструкт ООД“ | „Стад Логистик ООД“, ЕИК 201249679 |
| Изтрива съществуващи данни | Не (upsert) | **Да** — `deleteMany` на почти всички модели, вкл. BOM, users, tenants | Не (upsert) |
| Tenant slug | `slugify(COMPANY_NAME)` | `metalkonstrukt` | `stadlogistik` |
| Finance модул | License features без `module:finance`; `enabledModules` default | `enabledModules` включва `finance`; вика `seedChartOfAccounts` | няма finance seed в прочетения BOM блок |
| BOM | 1 BOM, upsert по `productId`, модели `billOfMaterials` / nested `items` | 2 BOM (`PRD-001`, `PRD-002`), `billOfMaterials.create` + `bomItem.createMany` | опит за BOM чрез `prisma.bOM` / `prisma.bOMLine` и `where: { tenantId_productId }` — тези Prisma модели и compound unique **НЕ СЪЩЕСТВУВАТ** в `schema.prisma` |
| Парола admin | от env, default `admin123` | `Metal2024` | `Stad2024` |
| User password поле | `hashedPassword` (съвпада със schema) | `hashedPassword` | `passwordHash` — полето в `User` е `hashedPassword`; `passwordHash` **НЕ СЪЩЕСТВУВА** в schema |
| Коренов npm script | `db:seed` | `db:seed:metalkonstrukt` | само filter script |
| Пуска се от installer | Да | Не | Не |
| Версия в header | няма | няма | коментар `Версия: v0.6.0` |

`seed-chart-of-accounts.ts` upsert-ва 12 сметки (`501`, `503`, `411`, `302`, `304`, `401`, `4532`, `4538`, `702`, `703`, `601`, `602`, `604`) по `tenantId_code`.

---

## Приложение — бърз указател за MES BOM промяна

Файлове, които една BOM schema промяна реално докосва, ако следва конвенциите от този репо:

| Слой | Файлове |
|------|---------|
| Schema | `packages/db/prisma/schema.prisma` |
| Миграция | нова папка под `packages/db/prisma/migrations/` |
| Generate | `packages/db/package.json` (`prisma generate`) |
| MES API | `modules/mes/src/routes/products-bom.route.ts`, `work-orders.route.ts`, `reports.route.ts` |
| Finance 1:1 | `modules/finance/src/services/automation.service.ts` |
| Export | `apps/api/src/routes/export.route.ts`, `apps/web/src/pages/settings/ExportData.tsx` |
| Frontend | `apps/web/src/modules/mes/hooks/useMes.ts`, `MesRouter.tsx`, `pages/BomList.tsx`, `pages/BomDetail.tsx`, `pages/WorkOrders.tsx`, `pages/WorkOrderDetail.tsx`, `pages/Reports.tsx`, `pages/MesDashboard.tsx` |
| Меню | `apps/web/src/components/layout/Sidebar.tsx`, `modules/mes/manifest.ts`, `apps/web/src/lib/menuPermissions.ts` |
| Seeds | `packages/db/prisma/seed.ts`, `seed-metalkonstrukt.ts` (`seed-stadlogistik.ts` не ползва текущите модели) |
| Update на клиент | `installer/internal/updater/updater.go`, `installer/internal/prismacli/prismacli.go`, `scripts/package-engine.sh` |
| Версия / релийз | `package.json`, `apps/api/src/routes/health.route.ts`, `apps/web/src/version.ts`, `installer/main.go`, `installer/internal/updater/updater.go`, `CHANGELOG.md`, git tag `v*` |

---

*Край на одита. Всички твърдения са към кода и git историята на 20.12.2026. Липсващото е маркирано НЕ СЪЩЕСТВУВА.*
