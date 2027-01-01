#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mdToPdf } from 'md-to-pdf'
import {
  DEFAULT_APP_URL,
  GENERAL_MANUAL_FEATURES,
  GENERAL_MANUAL_MODULES,
  filterManualForInstall
} from './manual-content.mjs'
import { buildManualsFingerprint, manualsHashPath, readAppVersion } from './manual-pdfs.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = join(root, 'apps/web/public/docs')
mkdirSync(outDir, { recursive: true })

function loadEnvFile(path) {
  if (!existsSync(path)) return
  for (const rawLine of readFileSync(path, 'utf8').split('\n')) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/)
    if (!match || process.env[match[1]]) continue
    process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '')
  }
}

function parseArgs(argv) {
  const options = {}
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (!arg.startsWith('--')) continue
    const key = arg.slice(2)
    const value = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true'
    options[key] = value
  }
  return options
}

function splitList(value) {
  if (!value) return null
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

function parsePgArray(value) {
  if (!value) return []
  return value
    .replace(/^{|}$/g, '')
    .split(',')
    .map((item) => item.replace(/^"|"$/g, '').trim())
    .filter(Boolean)
}

function queryInstallConfig(databaseUrl, tenantSlug) {
  const slugFilter = tenantSlug ? `WHERE slug = '${tenantSlug.replace(/'/g, "''")}'` : ''
  const tenantSql = `SELECT slug, "enabledModules" FROM "Tenant" ${slugFilter} ORDER BY "createdAt" ASC;`
  const tenantOut = execFileSync('psql', [databaseUrl, '-t', '-A', '-F', '\t', '-c', tenantSql], {
    encoding: 'utf8'
  }).trim()
  if (!tenantOut) {
    throw new Error(tenantSlug ? `Tenant not found: ${tenantSlug}` : 'No tenant found in the installation database')
  }
  const tenants = tenantOut.split('\n').map((line) => {
    const [slug, enabled] = line.split('\t')
    return { slug, enabledModules: parsePgArray(enabled) }
  })
  if (!tenantSlug && tenants.length > 1) {
    throw new Error(
      `Multiple tenants found (${tenants.map((tenant) => tenant.slug).join(', ')}). Pass --tenant-slug.`
    )
  }
  const tenant = tenants[0]
  const featuresSql = `SELECT features FROM "LicenseKey" WHERE "tenantId" = (SELECT id FROM "Tenant" WHERE slug = '${tenant.slug.replace(/'/g, "''")}') LIMIT 1;`
  const featuresOut = execFileSync('psql', [databaseUrl, '-t', '-A', '-c', featuresSql], {
    encoding: 'utf8'
  }).trim()
  let licensedFeatures = []
  if (featuresOut) {
    try {
      licensedFeatures = JSON.parse(featuresOut)
    } catch {
      licensedFeatures = []
    }
  }
  return { tenantSlug: tenant.slug, enabledModules: tenant.enabledModules, licensedFeatures }
}

loadEnvFile(join(root, '.env'))
const args = parseArgs(process.argv.slice(2))

const appVersion = readAppVersion(root)
const chromeCandidates = [
  process.env.PUPPETEER_EXECUTABLE_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium'
].filter(Boolean)
const executablePath = chromeCandidates.find((candidate) => existsSync(candidate))
const pdfCss = readFileSync(join(root, 'docs/manual/pdf.css'), 'utf8')

const general = args.general === 'true' || process.env.MANUAL_GENERAL === '1'
const cliEnabled = splitList(args['enabled-modules'] ?? process.env.MANUAL_ENABLED_MODULES)
const cliLicensed = splitList(args['licensed-features'] ?? process.env.MANUAL_LICENSED_FEATURES)
const tenantSlug = args['tenant-slug'] ?? process.env.MANUAL_TENANT_SLUG
const cliAppUrl = args['app-url'] ?? process.env.MANUAL_APP_URL
const coverClient = general ? '' : (args.client ?? process.env.MANUAL_CLIENT ?? '')
const coverProject = general ? '' : (args.project ?? process.env.MANUAL_PROJECT ?? '')
const barsyUrl = general ? '' : (args['barsy-url'] ?? process.env.MANUAL_BARSY_URL ?? '')
const support = general ? '' : (args.support ?? process.env.MANUAL_SUPPORT ?? '')

let enabledModules = general ? GENERAL_MANUAL_MODULES : cliEnabled
let licensedFeatures = general ? GENERAL_MANUAL_FEATURES : cliLicensed
let resolvedTenant = general ? 'general product manual' : (tenantSlug ?? null)

if (!general && (!enabledModules || !licensedFeatures) && process.env.DATABASE_URL) {
  const fromDb = queryInstallConfig(process.env.DATABASE_URL, tenantSlug)
  enabledModules = enabledModules ?? fromDb.enabledModules
  licensedFeatures = licensedFeatures ?? fromDb.licensedFeatures
  resolvedTenant = fromDb.tenantSlug
}

if (!enabledModules || !licensedFeatures) {
  throw new Error(
    'Manual PDF generation needs installation modules. Pass --general, DATABASE_URL, or --enabled-modules and --licensed-features.'
  )
}

const manuals = [
  { src: 'docs/manual/bg/manual.md', dest: 'DFlowERP-Manual-BG.pdf', lang: 'bg' },
  { src: 'docs/manual/en/manual.md', dest: 'DFlowERP-Manual-EN.pdf', lang: 'en' }
]

console.log(
  `Install modules for ${resolvedTenant ?? 'CLI config'}: enabled=[${enabledModules.join(', ')}] licensed=[${licensedFeatures.join(', ')}]`
)

for (const { src, dest, lang } of manuals) {
  const appUrl = general ? DEFAULT_APP_URL[lang] : cliAppUrl || process.env.VITE_API_URL || DEFAULT_APP_URL[lang]
  const source = readFileSync(join(root, src), 'utf8')
  const content = filterManualForInstall(source, lang, {
    version: appVersion,
    appUrl,
    enabledModules,
    licensedFeatures,
    client: coverClient,
    project: coverProject,
    barsyUrl,
    support
  })
  console.log(`Generating ${dest} (v${appVersion}, ${appUrl})...`)
  await mdToPdf(
    { content },
    {
      dest: join(outDir, dest),
      css: pdfCss,
      ...(executablePath ? { launch_options: { executablePath } } : {})
    }
  )
  console.log(`✓ ${dest}`)
}

if (general) {
  writeFileSync(manualsHashPath, `${JSON.stringify(await buildManualsFingerprint(root), null, 2)}\n`)
  console.log(`✓ ${manualsHashPath}`)
}

console.log('Done.')
