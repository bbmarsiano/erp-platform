import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DEFAULT_APP_URL,
  GENERAL_MANUAL_FEATURES,
  GENERAL_MANUAL_MODULES,
  filterManualForInstall
} from './manual-content.mjs'

const require = createRequire(import.meta.url)
const pdfParse = require('pdf-parse')

export const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
export const manualsOutDir = join(repoRoot, 'apps/web/public/docs')
export const manualsHashPath = join(manualsOutDir, 'manuals.sha256')

export const GENERAL_MANUALS = [
  { src: 'docs/manual/bg/manual.md', dest: 'DFlowERP-Manual-BG.pdf', lang: 'bg' },
  { src: 'docs/manual/en/manual.md', dest: 'DFlowERP-Manual-EN.pdf', lang: 'en' }
]

export function readAppVersion(root = repoRoot) {
  const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version
  if (!version) {
    throw new Error('Root package.json is missing version')
  }
  return version
}

export function renderGeneralManual(lang, root = repoRoot) {
  const manual = GENERAL_MANUALS.find((entry) => entry.lang === lang)
  if (!manual) {
    throw new Error(`Unknown manual language: ${lang}`)
  }
  const source = readFileSync(join(root, manual.src), 'utf8')
  return filterManualForInstall(source, lang, {
    version: readAppVersion(root),
    appUrl: DEFAULT_APP_URL[lang],
    enabledModules: GENERAL_MANUAL_MODULES,
    licensedFeatures: GENERAL_MANUAL_FEATURES
  })
}

export function generalManualFingerprint(root = repoRoot) {
  const hash = createHash('sha256')
  hash.update(`version:${readAppVersion(root)}\n`)
  hash.update(readFileSync(join(root, 'docs/manual/pdf.css')))
  for (const manual of GENERAL_MANUALS) {
    hash.update(`\n--- ${manual.lang} ---\n`)
    hash.update(renderGeneralManual(manual.lang, root))
  }
  return hash.digest('hex')
}

export function normalizeExtractedText(text) {
  return text.replace(/\s+/g, ' ').trim()
}

export async function extractPdfText(pdfPath) {
  const parsed = await pdfParse(readFileSync(pdfPath))
  return normalizeExtractedText(parsed.text || '')
}

function hashText(text) {
  return createHash('sha256').update(text).digest('hex')
}

export async function buildManualsFingerprint(root = repoRoot) {
  const pdfText = {}
  for (const manual of GENERAL_MANUALS) {
    const pdfPath = join(root, 'apps/web/public/docs', manual.dest)
    pdfText[manual.lang] = hashText(await extractPdfText(pdfPath))
  }
  return {
    inputs: generalManualFingerprint(root),
    pdfText
  }
}

export async function checkCommittedManualPdfs(root = repoRoot) {
  const errors = []
  if (!existsSync(manualsHashPath)) {
    errors.push('Липсва apps/web/public/docs/manuals.sha256. Пусни node scripts/generate-manual-pdfs.mjs --general')
    return errors
  }

  let committed
  try {
    committed = JSON.parse(readFileSync(manualsHashPath, 'utf8'))
  } catch {
    errors.push('apps/web/public/docs/manuals.sha256 не е валиден JSON fingerprint')
    return errors
  }

  const expectedInputs = generalManualFingerprint(root)
  if (committed.inputs !== expectedInputs) {
    errors.push(
      `Комитнатите PDF ръководства не отговарят на текущия markdown (очакван вход ${expectedInputs}, записан ${committed.inputs}).`
    )
  }

  const version = readAppVersion(root)
  for (const manual of GENERAL_MANUALS) {
    const pdfPath = join(root, 'apps/web/public/docs', manual.dest)
    if (!existsSync(pdfPath)) {
      errors.push(`Липсва ${manual.dest}`)
      continue
    }
    const pdfText = await extractPdfText(pdfPath)
    if (!pdfText.includes(version)) {
      errors.push(`${manual.dest} не съдържа текущата версия ${version}`)
    }
    const actualTextHash = hashText(pdfText)
    if (committed.pdfText?.[manual.lang] !== actualTextHash) {
      errors.push(`${manual.dest} не отговаря на записания извлечен текст`)
    }
  }

  return errors
}
