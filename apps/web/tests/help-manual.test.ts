import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { applyManualVersion, parseManualSections } from '../src/lib/helpManual'
import {
  DEFAULT_APP_URL,
  GENERAL_MANUAL_FEATURES,
  GENERAL_MANUAL_MODULES,
  filterManualForInstall
} from '../../../scripts/manual-content.mjs'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const bgManual = readFileSync(join(repoRoot, 'docs/manual/bg/manual.md'), 'utf8')
const enManual = readFileSync(join(repoRoot, 'docs/manual/en/manual.md'), 'utf8')
const appVersion = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')).version as string

const allModules = {
  version: appVersion,
  appUrl: 'http://erp.example:3001',
  enabledModules: GENERAL_MANUAL_MODULES,
  licensedFeatures: GENERAL_MANUAL_FEATURES
}

function chapterHeadings(markdown: string) {
  return [...markdown.matchAll(/^## \d+\. .+$/gm)].map((match) => match[0])
}

function subsectionHeadings(markdown: string) {
  return [...markdown.matchAll(/^### \d+\.\d+ .+$/gm)].map((match) => match[0])
}

describe('Help manuals', () => {
  it('reads the cover version from APP_VERSION', () => {
    expect(appVersion).toBeTruthy()
    expect(bgManual).toContain('{{APP_VERSION}}')
    expect(enManual).toContain('{{APP_VERSION}}')
    expect(applyManualVersion(bgManual, appVersion)).toContain(`**Версия:** ${appVersion}`)
    expect(applyManualVersion(enManual, appVersion)).toContain(`**Version:** ${appVersion}`)
  })

  it('parses the same module sections the help screen shows', () => {
    const bg = parseManualSections(bgManual, 'bg')
    const en = parseManualSections(enManual, 'en')
    expect(bg.map((section) => section.id)).toEqual([
      'intro',
      'login',
      'dashboard',
      'users',
      'wms',
      'scm',
      'mes',
      'pos',
      'finance',
      'backup',
      'integrations',
      'barsy',
      'settings',
      'roles'
    ])
    expect(en.map((section) => section.id)).toEqual(bg.map((section) => section.id))
    expect(bg.find((section) => section.id === 'integrations')?.content).toContain('Barsy')
    expect(bg.find((section) => section.id === 'wms')?.content).toContain('четат от Barsy')
    expect(bg.find((section) => section.id === 'barsy')?.content).toContain('https://www.barsyhelp.com/')
    expect(bg.find((section) => section.id === 'barsy')?.content).toContain('<домейн>/posx2/')
    expect(bg.find((section) => section.id === 'wms')?.content).toContain('Начална наличност')
    expect(bg.find((section) => section.id === 'wms')?.content).toContain('оставете празно')
    expect(bg.find((section) => section.id === 'support')).toBeUndefined()
    expect(bgManual).toContain('{{COVER_META}}')
    expect(enManual).toContain('{{COVER_META}}')
    expect(bgManual).toContain('**Дата:** 2026')
    expect(enManual).toContain('**Date:** 2026')
    expect(bg.find((section) => section.id === 'backup')?.content).toContain('Тест на възстановяване')
    expect(bg.find((section) => section.id === 'pos')?.content).toContain('Завърши продажба')
  })

  it('keeps subsection numbers aligned with chapters when every module is present', () => {
    const bg = filterManualForInstall(bgManual, 'bg', {
      ...allModules,
      appUrl: DEFAULT_APP_URL.bg
    })
    const en = filterManualForInstall(enManual, 'en', {
      ...allModules,
      appUrl: DEFAULT_APP_URL.en
    })

    expect(chapterHeadings(bg)).toEqual([
      '## 1. Въведение',
      '## 2. Вход в системата',
      '## 3. Табло (Dashboard)',
      '## 4. Потребители',
      '## 5. Складово стопанство (WMS)',
      '## 6. Верига на доставките (SCM)',
      '## 7. Производство (MES)',
      '## 8. Точка на продажба (POS)',
      '## 9. Финанси',
      '## 10. Архивиране',
      '## 11. Интеграции',
      '## 12. Работа с Barsy и DFlowERP',
      '## 13. Настройки',
      '## 14. Роли и права'
    ])
    expect(subsectionHeadings(bg)).toContain('### 8.1 Каса (терминал)')
    expect(subsectionHeadings(bg)).toContain('### 10.1 Политики')
    expect(subsectionHeadings(bg)).toContain('### 11.1 Какво се синхронизира')
    expect(subsectionHeadings(bg)).toContain('### 12.1 Какво се прави в Barsy')
    expect(subsectionHeadings(bg)).toContain('### 13.1 Профил')
    expect(bg).toContain('1. [Въведение](#въведение)')
    expect(bg).toContain('14. [Роли и права](#роли-и-права)')
    expect(bg).not.toContain('{{COVER_META}}')
    expect(bg).not.toContain('{{BARSY_POS_ADDRESS}}')
    expect(bg).not.toContain('{{SUPPORT}}')
    expect(bg).not.toContain('## 14. Поддръжка')
    expect(bg).toContain('`<домейн>/posx2/`')
    expect(bg).not.toContain('Възложител:')
    expect(bg).toContain(DEFAULT_APP_URL.bg)
    expect(bg).toContain('| 🛒 Точка на продажба |')
    expect(bg).toContain('| 💰 Финанси |')

    expect(chapterHeadings(en)).toContain('## 8. Point of Sale (POS)')
    expect(chapterHeadings(en)).toContain('## 10. Backup')
    expect(chapterHeadings(en)).toContain('## 12. Working with Barsy and DFlowERP')
    expect(subsectionHeadings(en)).toContain('### 10.1 Policies')
    expect(subsectionHeadings(en)).toContain('### 13.1 Profile')
    expect(en).toContain(DEFAULT_APP_URL.en)
    expect(en).not.toContain('Contracting authority:')
    expect(en).not.toContain('## 14. Support')
    expect(en).toContain('`<domain>/posx2/`')
  })

  it('omits unlicensed or disabled modules and renumbers the remaining subsections', () => {
    const filtered = filterManualForInstall(bgManual, 'bg', {
      ...allModules,
      enabledModules: ['wms', 'scm', 'mes', 'backup'],
      licensedFeatures: ['module:wms', 'module:scm', 'module:mes', 'module:backup']
    })
    expect(filtered).not.toContain('## 9. Финанси')
    expect(filtered).not.toContain('| 💰 Финанси |')
    expect(filtered).not.toContain('Интеграции')
    expect(filtered).not.toContain('Работа с Barsy и DFlowERP')
    expect(filtered).not.toContain('Точка на продажба')
    expect(filtered).toContain('## 8. Архивиране')
    expect(filtered).toContain('### 8.1 Политики')
    expect(filtered).toContain('### 8.2 История')
    expect(filtered).toContain('### 8.3 Точки за възстановяване')
    expect(filtered).not.toContain('### 9.1 Политики')
    expect(filtered).not.toContain('### 10.1 Политики')
    expect(filtered).toContain('## 9. Настройки')
    expect(filtered).toContain('### 9.1 Профил')
    expect(filtered).toContain('## 10. Роли и права')
    expect(filtered).toContain('8. [Архивиране](#архивиране)')
    expect(filtered).toContain('10. [Роли и права](#роли-и-права)')
    expect(filtered).toContain('http://erp.example:3001')
  })

  it('prints contracting authority and project on the cover only when they are passed', () => {
    const withCover = filterManualForInstall(bgManual, 'bg', {
      ...allModules,
      appUrl: DEFAULT_APP_URL.bg,
      client: 'Община Пример',
      project: 'BG16RFPR001-1.012-1367'
    })
    expect(withCover).toContain('**Възложител:** Община Пример | **Проект:** BG16RFPR001-1.012-1367')
    const general = filterManualForInstall(bgManual, 'bg', {
      ...allModules,
      appUrl: DEFAULT_APP_URL.bg
    })
    expect(general).not.toContain('Възложител:')
    expect(general).not.toContain('Проект:')
  })

  it('prints the Barsy sales address only when --barsy-url is passed', () => {
    const withUrl = filterManualForInstall(bgManual, 'bg', {
      ...allModules,
      appUrl: DEFAULT_APP_URL.bg,
      barsyUrl: 'https://example.barsy.bg/posx2/'
    })
    expect(withUrl).toContain('[https://example.barsy.bg/posx2/](https://example.barsy.bg/posx2/)')
    const general = filterManualForInstall(bgManual, 'bg', {
      ...allModules,
      appUrl: DEFAULT_APP_URL.bg
    })
    expect(general).toContain('`<домейн>/posx2/`')
    expect(general).toContain('Интерфейсът **Продажби** на Barsy е на адрес')
    expect(general).toContain('Входът е с личен ПИН.')
  })

  it('shows the Support chapter only when support text is passed', () => {
    const withSupport = filterManualForInstall(bgManual, 'bg', {
      ...allModules,
      appUrl: DEFAULT_APP_URL.bg,
      support: 'За въпроси към доставчика пишете на support@example.com.'
    })
    expect(withSupport).toContain('## 14. Поддръжка')
    expect(withSupport).toContain('support@example.com')
    expect(withSupport).toContain('## 15. Роли и права')
    const general = filterManualForInstall(bgManual, 'bg', {
      ...allModules,
      appUrl: DEFAULT_APP_URL.bg
    })
    expect(general).not.toContain('## 14. Поддръжка')
    expect(general).not.toContain('[Поддръжка](#поддръжка)')
    expect(general).toContain('## 14. Роли и права')
  })
})

function tocEntries(markdown: string) {
  return [...markdown.matchAll(/^(\d+)\. \[([^\]]+)\]\([^)]+\)$/gm)].map((match) => ({
    number: Number(match[1]),
    title: match[2]
  }))
}

function chapterEntries(markdown: string) {
  return [...markdown.matchAll(/^## (\d+)\. (.+)$/gm)].map((match) => ({
    number: Number(match[1]),
    title: match[2]
  }))
}

describe('Manual chapter numbering', () => {
  const manuals = [
    { lang: 'bg' as const, source: bgManual, supportTitle: 'Поддръжка', rolesTitle: 'Роли и права', appUrl: DEFAULT_APP_URL.bg },
    {
      lang: 'en' as const,
      source: enManual,
      supportTitle: 'Support',
      rolesTitle: 'Roles and Permissions',
      appUrl: DEFAULT_APP_URL.en
    }
  ]

  it.each(manuals)('keeps TOC numbers aligned with chapter headings when support is present ($lang)', ({
    lang,
    source,
    supportTitle,
    rolesTitle,
    appUrl
  }) => {
    const filtered = filterManualForInstall(source, lang, {
      ...allModules,
      appUrl,
      support: lang === 'en' ? 'Contact the vendor at support@example.com.' : 'За въпроси към доставчика пишете на support@example.com.'
    })
    const toc = tocEntries(filtered)
    const chapters = chapterEntries(filtered)
    expect(toc.map((entry) => entry.number)).toEqual(chapters.map((entry) => entry.number))
    expect(toc.map((entry) => entry.title)).toEqual(chapters.map((entry) => entry.title))
    const lastTwo = chapters.slice(-2)
    expect(lastTwo.map((entry) => entry.title)).toEqual([supportTitle, rolesTitle])
    expect(toc.slice(-2).map((entry) => entry.number)).toEqual(lastTwo.map((entry) => entry.number))
    expect(filtered).toContain(`${lastTwo[0].number}. [${supportTitle}]`)
    expect(filtered).toContain(`${lastTwo[1].number}. [${rolesTitle}]`)
  })

  it.each(manuals)('omits Support from headings and TOC when support is empty ($lang)', ({
    lang,
    source,
    supportTitle,
    rolesTitle,
    appUrl
  }) => {
    const filtered = filterManualForInstall(source, lang, {
      ...allModules,
      appUrl
    })
    const toc = tocEntries(filtered)
    const chapters = chapterEntries(filtered)
    expect(toc.map((entry) => entry.number)).toEqual(chapters.map((entry) => entry.number))
    expect(toc.map((entry) => entry.title)).toEqual(chapters.map((entry) => entry.title))
    expect(chapters.some((entry) => entry.title === supportTitle)).toBe(false)
    expect(toc.some((entry) => entry.title === supportTitle)).toBe(false)
    expect(chapters.at(-1)?.title).toBe(rolesTitle)
    expect(toc.at(-1)?.title).toBe(rolesTitle)
    expect(toc.at(-1)?.number).toBe(chapters.at(-1)?.number)
  })
})
