# Ръководства в PDF

Скриптът `scripts/generate-manual-pdfs.mjs` прави двата файла в `apps/web/public/docs/`:

- `DFlowERP-Manual-BG.pdf`
- `DFlowERP-Manual-EN.pdf`

Бутонът **Свали PDF** на `/help` сваля точно тези файлове.

## Общо ръководство

Комитнатите PDF-и са общото ръководство на продукта: всички модули, включително POS и Финанси, с плейсхолдър за адрес (`http://[IP-адрес-на-сървъра]:3001` / `http://[server-IP-address]:3001`).

```bash
node scripts/generate-manual-pdfs.mjs --general
```

`--general` не чете базата и не ползва `VITE_API_URL`.

## Ръководство за конкретна инсталация

За клиентско ръководство скриптът включва само лицензираните и включените модули и слага адреса от конфигурацията.

```bash
node scripts/generate-manual-pdfs.mjs --tenant-slug metalkonstrukt
```

Нужни са:

- `DATABASE_URL` в `.env` или в средата
- `--tenant-slug` или `MANUAL_TENANT_SLUG`, ако в базата има повече от един наемател

Адресът се взима от `--app-url` / `MANUAL_APP_URL`, иначе от `VITE_API_URL`, иначе остава плейсхолдърът.

Възложител и проект се подават с `--client` / `MANUAL_CLIENT` и `--project` / `MANUAL_PROJECT`. По подразбиране са празни и редът не се появява в общото ръководство. `--general` ги игнорира.

Адресът на Barsy се подава с `--barsy-url` / `MANUAL_BARSY_URL`. По подразбиране е празен и адресът не се появява в общото ръководство. Когато е подаден, в текста стои пълният адрес.

Разделът „Поддръжка“ се подава с `--support` / `MANUAL_SUPPORT`. По подразбиране е празен и разделът липсва. `--general` игнорира и двата параметъра.

Ако базата не е достъпна:

```bash
node scripts/generate-manual-pdfs.mjs \
  --enabled-modules wms,scm,mes,backup \
  --licensed-features module:wms,module:scm,module:mes,module:backup \
  --app-url http://192.168.1.100:3001
```

Същото може през `MANUAL_ENABLED_MODULES` и `MANUAL_LICENSED_FEATURES`.

След клиентско генериране върнете общите PDF-и с `--general`, преди да ги комитнете.

`--general` записва и `apps/web/public/docs/manuals.sha256`. CI и `pnpm test` пускат `node scripts/check-manual-pdfs.mjs` и се провалят, ако комитнатите PDF-и не отговарят на текущия markdown.
