import { APP_VERSION } from '../version'
import {
  isFinanceModuleEnabledForTenant,
  isIntegrationsModuleEnabledForTenant,
  isModuleEnabledForTenant
} from './tenantModules'

export type HelpLanguage = 'bg' | 'en'

export interface HelpSection {
  id: string
  icon: string
  title: string
  content: string
  keywords: string[]
  moduleId?: string
}

const SKIP_TITLES = new Set(['съдържание', 'table of contents'])

const SECTION_META: Record<
  HelpLanguage,
  Record<string, { id: string; icon: string; keywords: string[]; moduleId?: string }>
> = {
  bg: {
    Въведение: { id: 'intro', icon: '⚡', keywords: ['въведение', 'начало', 'браузър'] },
    'Вход в системата': { id: 'login', icon: '🔐', keywords: ['вход', 'логин', 'парола', 'имейл'] },
    'Табло (Dashboard)': { id: 'dashboard', icon: '📊', keywords: ['табло', 'dashboard', 'карти'] },
    Потребители: { id: 'users', icon: '👥', keywords: ['потребители', 'роля', 'парола', 'admin'] },
    'Складово стопанство (WMS)': {
      id: 'wms',
      icon: '📦',
      keywords: ['склад', 'наличност', 'продукт', 'баркод', 'приходни', 'експедиции', 'движения'],
      moduleId: 'wms'
    },
    'Верига на доставките (SCM)': {
      id: 'scm',
      icon: '🚚',
      keywords: ['доставчик', 'поръчка', 'доставка', 'покупка'],
      moduleId: 'scm'
    },
    'Производство (MES)': {
      id: 'mes',
      icon: '🏭',
      keywords: ['производство', 'рецептура', 'bom', 'нареждане', 'компонент'],
      moduleId: 'mes'
    },
    'Точка на продажба (POS)': {
      id: 'pos',
      icon: '🛒',
      keywords: ['pos', 'каса', 'продажба', 'каси', 'фактура', 'контрагент'],
      moduleId: 'pos'
    },
    Финанси: {
      id: 'finance',
      icon: '💰',
      keywords: ['финанси', 'фактура', 'клиент', 'вземане', 'задължение', 'банка'],
      moduleId: 'finance'
    },
    Архивиране: {
      id: 'backup',
      icon: '💾',
      keywords: ['архив', 'backup', 'политика', 'възстановяване'],
      moduleId: 'backup'
    },
    Интеграции: {
      id: 'integrations',
      icon: '🔌',
      keywords: ['интеграции', 'barsy', 'синхронизация', 'журнал', 'рецептура'],
      moduleId: 'integrations'
    },
    'Работа с Barsy и DFlowERP': {
      id: 'barsy',
      icon: '🔗',
      keywords: ['barsy', 'dflowerp', 'пин', 'posx2', 'луканет', 'синхронизация'],
      moduleId: 'integrations'
    },
    Настройки: { id: 'settings', icon: '⚙️', keywords: ['настройки', 'фирма', 'лиценз', 'профил'] },
    Поддръжка: { id: 'support', icon: '🛠️', keywords: ['поддръжка', 'поддръжка', 'контакт'] },
    'Роли и права': { id: 'roles', icon: '🛡️', keywords: ['роли', 'права', 'readonly', 'operator'] }
  },
  en: {
    Introduction: { id: 'intro', icon: '⚡', keywords: ['introduction', 'getting started', 'browser'] },
    Login: { id: 'login', icon: '🔐', keywords: ['login', 'password', 'email'] },
    Dashboard: { id: 'dashboard', icon: '📊', keywords: ['dashboard', 'home', 'cards'] },
    Users: { id: 'users', icon: '👥', keywords: ['users', 'role', 'password', 'admin'] },
    'Warehouse Management (WMS)': {
      id: 'wms',
      icon: '📦',
      keywords: ['warehouse', 'stock', 'product', 'barcode', 'receipts', 'issues', 'movements'],
      moduleId: 'wms'
    },
    'Supply Chain Management (SCM)': {
      id: 'scm',
      icon: '🚚',
      keywords: ['supplier', 'order', 'delivery', 'purchase'],
      moduleId: 'scm'
    },
    'Manufacturing (MES)': {
      id: 'mes',
      icon: '🏭',
      keywords: ['manufacturing', 'bom', 'work order', 'component'],
      moduleId: 'mes'
    },
    'Point of Sale (POS)': {
      id: 'pos',
      icon: '🛒',
      keywords: ['pos', 'register', 'sale', 'invoice', 'counterparty'],
      moduleId: 'pos'
    },
    Finance: {
      id: 'finance',
      icon: '💰',
      keywords: ['finance', 'invoice', 'customer', 'receivable', 'payable', 'bank'],
      moduleId: 'finance'
    },
    Backup: { id: 'backup', icon: '💾', keywords: ['backup', 'policy', 'restore'], moduleId: 'backup' },
    Integrations: {
      id: 'integrations',
      icon: '🔌',
      keywords: ['integrations', 'barsy', 'sync', 'journal', 'recipe'],
      moduleId: 'integrations'
    },
    'Working with Barsy and DFlowERP': {
      id: 'barsy',
      icon: '🔗',
      keywords: ['barsy', 'dflowerp', 'pin', 'posx2', 'lukanet', 'sync'],
      moduleId: 'integrations'
    },
    Settings: { id: 'settings', icon: '⚙️', keywords: ['settings', 'company', 'license', 'profile'] },
    Support: { id: 'support', icon: '🛠️', keywords: ['support', 'contact', 'maintenance'] },
    'Roles and Permissions': { id: 'roles', icon: '🛡️', keywords: ['roles', 'permissions', 'readonly'] }
  }
}

const DASHBOARD_ROW_MODULES: Record<HelpLanguage, Array<{ match: string; moduleId: string }>> = {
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

export function applyManualVersion(
  markdown: string,
  version = APP_VERSION,
  appUrl?: string,
  lang: HelpLanguage = 'bg'
): string {
  const barsyAddress =
    lang === 'en'
      ? 'The Barsy **Sales** screen is at `<domain>/posx2/`. '
      : 'Интерфейсът **Продажби** на Barsy е на адрес `<домейн>/posx2/`. '
  const withVersion = markdown
    .replaceAll('{{APP_VERSION}}', version)
    .replaceAll('{{COVER_META}}', '')
    .replaceAll('{{BARSY_POS_ADDRESS}}', barsyAddress)
    .replaceAll('{{SUPPORT}}', '')
  return appUrl ? withVersion.replaceAll('{{APP_URL}}', appUrl) : withVersion
}

export function isHelpModuleVisible(
  moduleId: string,
  options: { licensedFeatures?: string[] | null; enabledModules?: string[] | null }
): boolean {
  const licensedFeatures = options.licensedFeatures
  const licensed =
    !licensedFeatures || licensedFeatures.length === 0 || licensedFeatures.includes(`module:${moduleId}`)
  if (!licensed) return false
  const enabledModules = options.enabledModules ?? undefined
  if (moduleId === 'finance') return isFinanceModuleEnabledForTenant({ enabledModules })
  if (moduleId === 'integrations') {
    return isIntegrationsModuleEnabledForTenant({ enabledModules })
  }
  return isModuleEnabledForTenant({ enabledModules: enabledModules ?? [] }, moduleId)
}

const NUMBERED_SUBSECTION_CHAPTERS: Record<HelpLanguage, Set<string>> = {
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

export function numberHelpSubsections(
  content: string,
  chapterNumber: number,
  title: string,
  lang: HelpLanguage
): string {
  const numbered = NUMBERED_SUBSECTION_CHAPTERS[lang].has(title)
  let subsection = 0
  return content
    .split('\n')
    .map((line) => {
      if (!line.startsWith('### ')) return line
      const heading = line.slice(4).trim().replace(/^\d+\.\d+\s+/, '')
      if (!numbered) return `### ${heading}`
      subsection += 1
      return `### ${chapterNumber}.${subsection} ${heading}`
    })
    .join('\n')
}

export function filterDashboardRows(content: string, lang: HelpLanguage, visibleModuleIds: string[]): string {
  return content
    .split('\n')
    .filter((line) => {
      if (!line.includes('|')) return true
      const row = DASHBOARD_ROW_MODULES[lang].find((entry) => line.includes(entry.match))
      if (!row) return true
      return visibleModuleIds.includes(row.moduleId)
    })
    .join('\n')
}

export function parseManualSections(markdown: string, lang: HelpLanguage, appUrl?: string): HelpSection[] {
  const source = applyManualVersion(markdown, APP_VERSION, appUrl, lang)
  const chunks = source.split(/^## /m).slice(1)
  const sections: HelpSection[] = []

  for (const chunk of chunks) {
    const newline = chunk.indexOf('\n')
    const rawTitle = (newline === -1 ? chunk : chunk.slice(0, newline)).trim()
    const title = rawTitle.replace(/^\d+\.\s*/, '')
    if (SKIP_TITLES.has(title.toLowerCase())) continue

    const content = (newline === -1 ? '' : chunk.slice(newline + 1)).replace(/\n---\s*$/g, '').trim()
    if ((title === 'Поддръжка' || title === 'Support') && !content) continue
    const meta = SECTION_META[lang][title]
    sections.push({
      id: meta?.id ?? title.toLowerCase().replace(/\s+/g, '-'),
      icon: meta?.icon ?? '📄',
      title,
      content,
      keywords: meta?.keywords ?? [title.toLowerCase()],
      moduleId: meta?.moduleId
    })
  }

  return sections
}
