# DFlowERP — User Manual

{{COVER_META}}
**Version:** {{APP_VERSION}} | **Language:** English | **Date:** 2026

---

## Table of Contents

1. [Introduction](#introduction)
2. [Login](#login)
3. [Dashboard](#dashboard)
4. [Users](#users)
5. [Warehouse Management (WMS)](#warehouse-management-wms)
6. [Supply Chain Management (SCM)](#supply-chain-management-scm)
7. [Manufacturing (MES)](#manufacturing-mes)
8. [Point of Sale (POS)](#point-of-sale-pos)
9. [Finance](#finance)
10. [Backup](#backup)
11. [Integrations](#integrations)
12. [Working with Barsy and DFlowERP](#working-with-barsy-and-dflowerp)
13. [Settings](#settings)
14. [Support](#support)
15. [Roles and Permissions](#roles-and-permissions)

---

## 1. Introduction

DFlowERP is a modular ERP system designed for small and medium businesses.
The system runs entirely in the browser and does not require additional software installation.

### Supported Browsers

| Browser | Support |
|---------|---------|
| Google Chrome | ✅ Recommended |
| Mozilla Firefox | ✅ Supported |
| Microsoft Edge | ✅ Supported |
| Apple Safari | ⚠️ Partial support |

### System Access

The system is available at: `{{APP_URL}}`

---

## 2. Login

### Login Steps

1. Open your browser and enter the system address
2. Enter your **email address** and **password**
3. Click the **"Влез в системата"** button

### Forgotten Password

If you forget your password, contact your system administrator.

### Automatic Logout

The system automatically logs out after a period of inactivity for security.

---

## 3. Dashboard

The dashboard is the home page after logging in.

### What the Dashboard Shows

| 📦 Warehouse Management | Number of warehouses, items in stock, draft receipts |
|-------------------------|------------------------------------------------------|
| 🚚 Supply Chain | Number of suppliers, pending orders |
| 🏭 Manufacturing | Active BOMs, work orders in progress |
| 🛒 Point of Sale | Registers, today's sales, today's revenue |
| 💰 Finance | Outgoing invoices, revenue, receivables, payables |
| 💾 Backup | Active policies, last backup, errors in the last seven days |
| 🔌 Integrations | Last successful sync, last run status, recipes waiting for activation |

### Navigation

- Click **"Виж →"** on each card to open the corresponding module
- Red numbers indicate **warnings** (e.g. items below minimum stock)

---

## 4. Users

> 🔒 Access: SUPER_ADMIN, ADMIN

### Adding a User

1. Go to **Users** in the menu
2. Click **"+ Нов потребител"**
3. Fill in the form: Email, Password, Role
4. Click **"Запази"**

### User Roles

| Role | Description |
|------|-------------|
| SUPER_ADMIN | Full access to everything |
| ADMIN | User management and settings |
| MANAGER | Access to all modules without settings |
| OPERATOR | Work with modules without delete |
| READONLY | Read only |

### Changing a Password

1. Find the user in the list and click the row
2. Fill in **"Нова парола"**
3. Confirm with **"Запази промените"**

---

## 5. Warehouse Management (WMS)

This module manages warehouses, stock levels, and goods movements.

Stock quantities are read from Barsy on every sync and are **not** entered by hand in the ERP. Anything typed in manually is overwritten at the next sync.

### Warehouses

#### Adding a Warehouse

1. Go to **Warehouse Management → Warehouses**
2. Click **"Нов склад"**
3. Fill in: Code (e.g. WH-01), Name, Address
4. Click **"Създай"**

#### Warehouse Locations

Each warehouse has locations (e.g. A-01, B-02) for precise stock tracking.

### Products

#### Adding a Product

1. Go to **Warehouse Management → Products**
2. Click **"Нов продукт"**
3. Fill in: Code, Name, Unit of measure
4. Optional: Barcode, Minimum stock, Price
5. Leave **Начална наличност** empty
6. Click **"Създай продукт"**

#### Barcode Scanner

- Click the 📷 icon next to the barcode field
- Choose mode: **USB/Bluetooth scanner** or **Camera**
- Point the scanner at the barcode

### Stock

Shows current stock by product and location.

| Status | Meaning |
|--------|---------|
| ✅ Normal | Stock is above minimum |
| ⚠️ Below minimum | Stock is below the set minimum |
| Out of stock | Stock is zero |
| Negative | Stock is below zero. Negative stock comes from Barsy, where more was issued than received, and is corrected in Barsy |

#### Filter by Warehouse

Use the dropdown at the top right to filter by a specific warehouse.

### Приходни

Quantities come from Barsy and are not entered by hand in the ERP. The document changes the number in the ERP, but the change is not kept: at the next sync the stock returns to the Barsy value. Quantities are kept in Barsy.

#### Creating a receipt document

1. Go to **Warehouse Management → Приходни**
2. Click **"Нова приходна бележка"**
3. Select a warehouse and enter the supplier
4. Click **"Създай"**
5. In the detail view, add items
6. Click **"Потвърди"** to post the receipt

### Експедиции

Quantities come from Barsy and are not entered by hand in the ERP. The document changes the number in the ERP, but the change is not kept: at the next sync the stock returns to the Barsy value. Quantities are kept in Barsy. Confirmation returns an error when stock in the ERP is insufficient. This is resolved in Barsy, not in the ERP.

Same process as Приходни, but for outgoing goods. The button is **"Нова експедиция"**.

### Movements

Shows full history of all warehouse movements with type (In/Out/Transfer/Adjustment).

### Reports (WMS)

Three sections:

- **Movements** — chart of ins/outs by period
- **Stock** — stock by item with chart
- **Receipts** — receipt documents by period

#### Period Filter

Choose: 7 days / 30 days / 90 days / Custom (from-to date)

#### Excel Export

Click the **"Експорт Excel"** button at the top right.

---

## 6. Supply Chain Management (SCM)

### Suppliers

#### Adding a Supplier

1. Go to **Supply Chain → Suppliers**
2. Click **"Нов доставчик"**
3. Fill in: Code, Name, Contact, Phone, Email
4. Click **"Създай"**

### Purchase Orders

#### Creating an Order

1. Click **"Нова поръчка"**
2. Select a supplier from the dropdown
3. Click **"Създай"**
4. Add items and quantities
5. Click **"Изпрати"** when you send the order

#### Order Statuses

| Status | Meaning |
|--------|---------|
| 📝 Draft | Order is being prepared |
| 📤 Sent | Order sent to supplier |
| 📦 Received | Goods have been received |
| ❌ Cancelled | Order was cancelled |

### Deliveries

When receiving goods:

1. Go to **Deliveries**
2. Click **"Нова доставка"** and link to a purchase order
3. Confirm received quantities
4. **Потвърди доставка** → automatically creates a WMS receipt document. The document changes the number in the ERP, but the change is not kept: at the next sync the stock returns to the Barsy value. Quantities are kept in Barsy.

---

## 7. Manufacturing (MES)

### Bill of Materials (BOM)

A BOM describes what materials are needed to produce a finished product.

#### Creating a BOM

1. Go to **Manufacturing → Рецептури (BOM)**
2. Click **"Нова рецептура"**
3. Select finished product and version
4. Click **"Създай"**
5. In the detail view, add components (materials + quantities)

### Work Orders

#### Creating a Work Order

1. Click **"Ново нареждане"**
2. Select a BOM and quantity
3. Select warehouse and output location
4. Click **"Създай"**

#### Statuses

| Status | Meaning |
|--------|---------|
| 📋 Planned | Work order created |
| ⚙️ In Progress | Production started |
| ✅ Completed | Production finished |
| ❌ Cancelled | Work order cancelled |

Completion issues the materials and receives the finished product. This change is also reverted at the next sync.

---

## 8. Point of Sale (POS)

### Register (Terminal)

#### Making a Sale

1. Go to **Point of Sale → Каса**
2. Select a register
3. Add products:
   - Click a product to add it
   - Or click **"Сканирай"** for the barcode scanner
4. Select payment method: **Кеш** or **Карта**
5. Optionally check **"Издай фактура"**
6. Click **"Завърши продажба"**

#### Goods receipt

After a completed sale a goods receipt is shown. You can print it with **"Принтирай стокова разписка"**, download it with **"Свали стокова разписка"**, or continue with **"Нова продажба"**.

### Sales

**Point of Sale → Продажби** shows sales history with details.

### Registers

Manage physical registers. Each register is linked to a warehouse and a location.

1. Go to **Point of Sale → Каси**
2. Click **"Нова каса"**
3. Fill in code, name, warehouse and location
4. Click **"Създай"**

### Reports

**Point of Sale → Справки** shows sales and top items by period.

### Counterparties and invoices

When the Finance module is not enabled, **Контрагенти** and **Фактури** appear in the menu. From there you create a counterparty with **"Нов контрагент"** and review POS invoices.

---

## 9. Finance

Full accounting module with double-entry bookkeeping, compliant with Bulgarian regulations.

### Customers

Manage legal entity customers for invoicing.

1. Go to **Finance → Customers**
2. Click **"Нов клиент"**

### Invoices

Outgoing (to customers) and incoming (from suppliers) invoices.
Numbering: separate sequential numbers per document type.
Issued invoices are immutable (Bulgarian law).

### Receivables and Payables

Created automatically when an invoice is issued.
Record payments via the **"Плащане"** button.

### General ledger

Journal entries (double-entry) — automated from SCM.
Each delivery → debit Inventory/credit Suppliers.

### Bank operations

Manual bank transaction entry + matching with receivables/payables.

### Reports

Trial balance, P&L, Balance sheet — with Excel export.

### Accounting periods

Month closing prevents editing past entries.
Only SUPER_ADMIN can reopen a closed period.

---

## 10. Backup

### Policies

A policy is a rule for automatic backups. It sets:

- **График** — a cron expression, for example `0 2 * * *` (every day at 02:00)
- **Задържане (дни)** — how many days archives are kept
- **Цел** — LOCAL or S3, and a path when needed
- **Криптиране** — Да or Не

#### Creating a policy

1. Go to **Backup → Policies**
2. Click **"Нова политика"**
3. Fill in name, schedule, retention, target and encryption
4. Click **"Създай"**

From the same screen a policy is edited with **"Редактирай"** and saved with **"Запази"**. **"Спри"** stops the policy after confirmation. A stopped policy does not make automatic backups until you turn it on again with **"Включи"**. **"Стартирай сега"** runs a backup immediately.

### History

**Backup → History** shows completed jobs: policy, status, start, end and size.

Statuses: Изчакване, Изпълнява се, Завършено, Грешка, Верифицирано.

The history shows whether backups are running. Successful jobs have status Завършено or Верифицирано and a size. Failed jobs have status Грешка.

### Restore points

A restore point is a successful archive from which data can be brought back. Restore points are created automatically after a successful backup.

**"Тест на възстановяване"** restores the archive into a temporary database, counts tables and rows, and deletes the temporary database. This checks that the archive is usable. The live database is not changed.

Restoring onto the live database is an operation performed by the vendor on request.

---

## 11. Integrations

The module syncs the catalogue, recipes, and warehouse stock from Barsy into DFlowERP.

### What is synced

- New products are created in the system
- Existing products are updated (name, unit, price, category)
- Warehouse stock quantities are updated from Barsy
- New recipes are created as inactive versions
- A change to an existing recipe does **not** replace the active recipe. A new **inactive** version is created

A technologist must review the new version in **Manufacturing → Рецептури (BOM)** and activate it. Until then, production continues with the current active version.

### How often

By default, sync runs every 15 minutes (`*/15 * * * *`). The interval is set with a cron expression in **Integrations → Settings**. An administrator can also run sync immediately with **"Синхронизирай сега"**.

### Settings

> 🔒 Access: SUPER_ADMIN, ADMIN

1. Go to **Integrations → Settings**
2. Fill in URL, site id (bid), username and password
3. Set the cron expression, whether the connection is active, and the streams (default **СЛАДКАРСКИ ЦЕХ**)
4. Click **"Запази"**
5. **"Провери връзката"** checks access to Barsy. If permissions are missing, they are listed one by one — those permissions must be added to the Barsy user by their administrator
6. The password is never shown. When editing, the field is empty; an empty field means keep the current password

### Journal

> Access: SUPER_ADMIN, ADMIN, MANAGER

**Integrations → Journal** shows runs, newest first. Columns: start, duration, status, created products, updated products, updated stock, new recipes, new versions, skipped.

The status is coloured: success, failed, running.

If a sync finishes with no changes, every number in the row is zero. That is normal.

Open a row for details. Changes are readable, for example:

- New product: NAME (code)
- NAME (code): price from X to Y
- New recipe: NAME (code), version V
- NAME (code): new version V, waiting for activation — with a link to the recipe in MES
- NAME (code): skipped — REASON

On a failed run, the error text is shown clearly in the details.

---

## 12. Working with Barsy and DFlowERP

Barsy and DFlowERP sit side by side, but they do not do the same job. Barsy is the system where the site sells, receives deliveries, and keeps the warehouse. DFlowERP reads items, recipes, and quantities from it and is used for review, production, reports, and backup.

### What is done in Barsy

New items are entered in Barsy and given the **СЛАДКАРСКИ ЦЕХ** stream. Deliveries are received there, recipes are changed there, and sales are recorded there. Warehouse quantities are kept in Barsy.

### What is done in DFlowERP

In DFlowERP staff review stock and movements, work with recipe versions and activation, create work orders, run reports, and make backups.

### How a Barsy change reaches the ERP

A change reaches the ERP within 15 minutes. A new item is created in the system. A changed recipe arrives as a new **inactive** version and must be activated by a technologist before production uses it.

### What is not done in the ERP

Stock is not kept in the ERP. Every change made here is temporary.

### Barsy sales

{{BARSY_POS_ADDRESS}}Sign-in uses a personal PIN. The full description of registers, bills, payments, and fiscal operations is in Lukanet's official help: [https://www.barsyhelp.com/](https://www.barsyhelp.com/).

Barsy is the client's own system, maintained by Lukanet. DFlowERP connects to it for reading only.

---

## 13. Settings

> 🔒 Access: SUPER_ADMIN, ADMIN

### Profile

Change your own: Email, Password, Names

### Company

Company data used in invoices. ADMIN and SUPER_ADMIN save:

- Name, manager
- EIK/VAT ID, VAT number, VAT registered
- Address, city, country
- Phone, email
- Bank, IBAN
- Logo URL
- Starting invoice number — only when the Finance module is off

Only SUPER_ADMIN changes the identifier (slug), the enabled modules, and whether the tenant is active.

The logo address must be on the same domain as the system, or a `data:` URI. Otherwise the browser does not load it.

### License

ADMIN and SUPER_ADMIN can see the license. The screen is read-only: key, status, validity and expiry date, active modules, maximum number of users. Modules and tenant status are changed by SUPER_ADMIN under **Company**.

### System

Technical information about the installation: version, API URL, and environment.

The API documentation link asks for a separate username and password, provided by the vendor. That is not the login to the system.

---

## 14. Support

{{SUPPORT}}

---

## 15. Roles and Permissions

| Function | READONLY | OPERATOR | MANAGER | ADMIN | SUPER_ADMIN |
|----------|----------|----------|---------|-------|-------------|
| View data | ✅ | ✅ | ✅ | ✅ | ✅ |
| Create records | ❌ | ✅ | ✅ | ✅ | ✅ |
| Edit | ❌ | ✅ | ✅ | ✅ | ✅ |
| Delete | ❌ | ❌ | ✅ | ✅ | ✅ |
| User management | ❌ | ❌ | ❌ | ✅ | ✅ |
| System settings | ❌ | ❌ | ❌ | ✅ | ✅ |
| View the license | ❌ | ❌ | ❌ | ✅ | ✅ |
| Change modules and tenant status | ❌ | ❌ | ❌ | ❌ | ✅ |
