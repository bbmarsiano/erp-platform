const MODULE_IDS = ['wms', 'scm', 'mes', 'pos', 'finance', 'backup', 'integrations']

const ALWAYS_ENABLED_WHEN_EMPTY = new Set(['wms', 'scm', 'mes', 'pos', 'backup'])

export const GENERAL_MANUAL_MODULES = [
  'wms',
  'scm',
  'mes',
  'pos',
  'finance',
  'backup',
  'integrations'
]

export const GENERAL_MANUAL_FEATURES = GENERAL_MANUAL_MODULES.map((moduleId) => `module:${moduleId}`)

const CHAPTER_MODULES = {
  bg: {
    'Складово стопанство (WMS)': 'wms',
    'Верига на доставките (SCM)': 'scm',
    'Производство (MES)': 'mes',
    'Точка на продажба (POS)': 'pos',
    Финанси: 'finance',
    Архивиране: 'backup',
    Интеграции: 'integrations',
    'Работа с Barsy и DFlowERP': 'integrations'
  },
  en: {
    'Warehouse Management (WMS)': 'wms',
    'Supply Chain Management (SCM)': 'scm',
    'Manufacturing (MES)': 'mes',
    'Point of Sale (POS)': 'pos',
    Finance: 'finance',
    Backup: 'backup',
    Integrations: 'integrations',
    'Working with Barsy and DFlowERP': 'integrations'
  }
}

const NUMBERED_SUBSECTION_CHAPTERS = {
  bg: new Set([
    'Складово стопанство (WMS)',
    'Верига на доставките (SCM)',
    'Производство (MES)',
    'Точка на продажба (POS)',
    'Финанси',
    'Архивиране',
    'Интеграции',
    'Работа с Barsy и DFlowERP',
    'Настройки'
  ]),
  en: new Set([
    'Warehouse Management (WMS)',
    'Supply Chain Management (SCM)',
    'Manufacturing (MES)',
    'Point of Sale (POS)',
    'Finance',
    'Backup',
    'Integrations',
    'Working with Barsy and DFlowERP',
    'Settings'
  ])
}

const CHAPTER_ANCHORS = {
  bg: {
    Въведение: 'въведение',
    'Вход в системата': 'вход-в-системата',
    'Табло (Dashboard)': 'табло',
    Потребители: 'потребители',
    'Складово стопанство (WMS)': 'складово-стопанство',
    'Верига на доставките (SCM)': 'верига-на-доставките',
    'Производство (MES)': 'производство',
    'Точка на продажба (POS)': 'точка-на-продажба',
    Финанси: 'финанси',
    Архивиране: 'архивиране',
    Интеграции: 'интеграции',
    'Работа с Barsy и DFlowERP': 'работа-с-barsy-и-dflowerp',
    Настройки: 'настройки',
    Поддръжка: 'поддръжка',
    'Роли и права': 'роли-и-права'
  },
  en: {
    Introduction: 'introduction',
    Login: 'login',
    Dashboard: 'dashboard',
    Users: 'users',
    'Warehouse Management (WMS)': 'warehouse-management-wms',
    'Supply Chain Management (SCM)': 'supply-chain-management-scm',
    'Manufacturing (MES)': 'manufacturing-mes',
    'Point of Sale (POS)': 'point-of-sale-pos',
    Finance: 'finance',
    Backup: 'backup',
    Integrations: 'integrations',
    'Working with Barsy and DFlowERP': 'working-with-barsy-and-dflowerp',
    Settings: 'settings',
    Support: 'support',
    'Roles and Permissions': 'roles-and-permissions'
  }
}

const DASHBOARD_ROW_MODULES = {
  bg: [
    { match: 'Складово стопанство', moduleId: 'wms' },
    { match: 'Верига на доставките', moduleId: 'scm' },
    { match: 'Производство', moduleId: 'mes' },
    { match: 'Точка на продажба', moduleId: 'pos' },
    { match: 'Финанси', moduleId: 'finance' },
    { match: 'Архивиране', moduleId: 'backup' },
    { match: 'Интеграции', moduleId: 'integrations' }
  ],
  en: [
    { match: 'Warehouse Management', moduleId: 'wms' },
    { match: 'Supply Chain', moduleId: 'scm' },
    { match: 'Manufacturing', moduleId: 'mes' },
    { match: 'Point of Sale', moduleId: 'pos' },
    { match: 'Finance', moduleId: 'finance' },
    { match: 'Backup', moduleId: 'backup' },
    { match: 'Integrations', moduleId: 'integrations' }
  ]
}

const TOC_TITLES = {
  bg: 'Съдържание',
  en: 'Table of Contents'
}

export const DEFAULT_APP_URL = {
  bg: 'http://[IP-адрес-на-сървъра]:3001',
  en: 'http://[server-IP-address]:3001'
}

export function isModuleLicensed(licensedFeatures, moduleId) {
  if (!licensedFeatures || licensedFeatures.length === 0) return true
  return licensedFeatures.includes(`module:${moduleId}`)
}

export function isModuleEnabled(enabledModules, moduleId) {
  if (moduleId === 'finance' || moduleId === 'integrations') {
    return Boolean(enabledModules?.includes(moduleId))
  }
  if (!ALWAYS_ENABLED_WHEN_EMPTY.has(moduleId)) return true
  if (!enabledModules || enabledModules.length === 0) return true
  return enabledModules.includes(moduleId)
}

export function isManualModuleVisible(moduleId, { licensedFeatures, enabledModules }) {
  return isModuleLicensed(licensedFeatures, moduleId) && isModuleEnabled(enabledModules, moduleId)
}

export function visibleManualModules(config) {
  return MODULE_IDS.filter((moduleId) => isManualModuleVisible(moduleId, config))
}

function stripChapterNumber(title) {
  return title.replace(/^\d+\.\s*/, '')
}

export function stripSubsectionNumber(title) {
  return title.replace(/^\d+\.\d+\s+/, '')
}

export function shouldNumberSubsections(title, lang) {
  return NUMBERED_SUBSECTION_CHAPTERS[lang].has(title)
}

export function numberChapterSubsections(lines, chapterNumber, title, lang) {
  const numbered = shouldNumberSubsections(title, lang)
  let subsection = 0
  return lines.map((line) => {
    if (!line.startsWith('### ')) return line
    const heading = stripSubsectionNumber(line.slice(4).trim())
    if (!numbered) return `### ${heading}`
    subsection += 1
    return `### ${chapterNumber}.${subsection} ${heading}`
  })
}

function filterDashboardTable(markdown, lang, visibleModules) {
  const rows = DASHBOARD_ROW_MODULES[lang]
  return markdown
    .split('\n')
    .filter((line) => {
      if (!line.includes('|')) return true
      const row = rows.find((entry) => line.includes(entry.match))
      if (!row) return true
      return visibleModules.includes(row.moduleId)
    })
    .join('\n')
}

export function buildCoverMeta(lang, { client = '', project = '' } = {}) {
  const clientValue = String(client ?? '').trim()
  const projectValue = String(project ?? '').trim()
  if (!clientValue && !projectValue) return ''
  const parts = []
  if (lang === 'en') {
    if (clientValue) parts.push(`**Contracting authority:** ${clientValue}`)
    if (projectValue) parts.push(`**Project:** ${projectValue}`)
  } else {
    if (clientValue) parts.push(`**Възложител:** ${clientValue}`)
    if (projectValue) parts.push(`**Проект:** ${projectValue}`)
  }
  return `${parts.join(' | ')}\n`
}

export function buildBarsyPosAddress(lang, barsyUrl = '') {
  const url = String(barsyUrl ?? '').trim()
  if (lang === 'en') {
    const address = url ? `[${url}](${url})` : '`<domain>/posx2/`'
    return `The Barsy **Sales** screen is at ${address}. `
  }
  const address = url ? `[${url}](${url})` : '`<домейн>/posx2/`'
  return `Интерфейсът **Продажби** на Barsy е на адрес ${address}. `
}

export function applyManualPlaceholders(
  markdown,
  { version, appUrl, client = '', project = '', barsyUrl = '', support = '', lang = 'bg' }
) {
  return markdown
    .replaceAll('{{APP_VERSION}}', version)
    .replaceAll('{{APP_URL}}', appUrl)
    .replaceAll('{{COVER_META}}', buildCoverMeta(lang, { client, project }))
    .replaceAll('{{BARSY_POS_ADDRESS}}', buildBarsyPosAddress(lang, barsyUrl))
    .replaceAll('{{SUPPORT}}', String(support ?? '').trim())
}

export function filterManualForInstall(markdown, lang, config) {
  const visibleModules = visibleManualModules(config)
  const withPlaceholders = applyManualPlaceholders(markdown, { ...config, lang })
  const lines = withPlaceholders.split('\n')
  const chapters = []
  let current = null
  const preamble = []

  for (const line of lines) {
    if (line.startsWith('## ')) {
      const title = stripChapterNumber(line.slice(3).trim())
      if (title === TOC_TITLES[lang]) {
        current = { title, toc: true, lines: [line] }
        chapters.push(current)
        continue
      }
      current = { title, toc: false, lines: [] }
      chapters.push(current)
      current.lines.push(line)
      continue
    }
    if (!current) preamble.push(line)
    else current.lines.push(line)
  }

  const supportText = String(config.support ?? '').trim()
  const supportTitle = lang === 'en' ? 'Support' : 'Поддръжка'
  const keptChapters = chapters.filter((chapter) => {
    if (chapter.toc) return true
    if (chapter.title === supportTitle && !supportText) return false
    const moduleId = CHAPTER_MODULES[lang][chapter.title]
    return !moduleId || visibleModules.includes(moduleId)
  })

  let chapterNumber = 0
  const tocEntries = []
  const rendered = []

  for (const chapter of keptChapters) {
    if (chapter.toc) {
      rendered.push(chapter)
      continue
    }
    chapterNumber += 1
    tocEntries.push({ number: chapterNumber, title: chapter.title })
    chapter.lines[0] = `## ${chapterNumber}. ${chapter.title}`
    chapter.lines = numberChapterSubsections(chapter.lines, chapterNumber, chapter.title, lang)
    rendered.push(chapter)
  }

  const output = [...preamble]
  for (const chapter of rendered) {
    if (chapter.toc) {
      output.push(`## ${TOC_TITLES[lang]}`, '')
      for (const entry of tocEntries) {
        const anchor = CHAPTER_ANCHORS[lang][entry.title] ?? entry.title.toLowerCase()
        output.push(`${entry.number}. [${entry.title}](#${anchor})`)
      }
      const rest = chapter.lines.slice(1)
      const dashIndex = rest.findIndex((line) => line.startsWith('---'))
      output.push(...(dashIndex === -1 ? rest : rest.slice(dashIndex)))
      continue
    }
    output.push(...chapter.lines)
  }

  return filterDashboardTable(output.join('\n'), lang, visibleModules)
}
