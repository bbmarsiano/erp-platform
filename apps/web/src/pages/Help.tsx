import { useState, useMemo } from 'react'
import { Search, X, BookOpen, ChevronRight, Download } from 'lucide-react'
import { useAuthStore } from '../store/auth.store'
import {
  filterDashboardRows,
  isHelpModuleVisible,
  numberHelpSubsections,
  parseManualSections,
  type HelpLanguage
} from '../lib/helpManual'
import { HelpMarkdown } from '../components/HelpMarkdown'
import bgManual from '../../../../docs/manual/bg/manual.md?raw'
import enManual from '../../../../docs/manual/en/manual.md?raw'

const manuals: Record<HelpLanguage, string> = {
  bg: bgManual,
  en: enManual
}

export default function Help() {
  const [lang, setLang] = useState<HelpLanguage>('bg')
  const [search, setSearch] = useState('')
  const [activeSection, setActiveSection] = useState<string | null>(null)
  const enabledModules = useAuthStore((s) => s.enabledModules)
  const licensedFeatures = useAuthStore((s) => s.licensedFeatures)
  const appUrl = typeof window !== 'undefined' ? window.location.origin : undefined

  const sections = useMemo(() => parseManualSections(manuals[lang], lang, appUrl), [lang, appUrl])

  const visibleSections = useMemo(() => {
    const visibleModuleIds = ['wms', 'scm', 'mes', 'pos', 'finance', 'backup', 'integrations'].filter((moduleId) =>
      isHelpModuleVisible(moduleId, { licensedFeatures, enabledModules })
    )
    return sections
      .filter((section) => !section.moduleId || visibleModuleIds.includes(section.moduleId))
      .map((section) =>
        section.id === 'dashboard'
          ? { ...section, content: filterDashboardRows(section.content, lang, visibleModuleIds) }
          : section
      )
      .map((section, index) => ({
        ...section,
        content: numberHelpSubsections(section.content, index + 1, section.title, lang)
      }))
  }, [sections, licensedFeatures, enabledModules, lang])

  const filtered = useMemo(() => {
    if (!search.trim()) return visibleSections
    const q = search.toLowerCase()
    return visibleSections.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.content.toLowerCase().includes(q) ||
        s.keywords.some((k) => k.includes(q))
    )
  }, [search, visibleSections])

  return (
    <div style={{ padding: '28px 32px', maxWidth: 1000 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: 24
        }}
      >
        <div>
          <h1
            style={{
              fontSize: 22,
              fontWeight: 700,
              margin: '0 0 4px',
              color: '#0f172a',
              display: 'flex',
              alignItems: 'center',
              gap: 10
            }}
          >
            <BookOpen size={22} color="#7c3aed" />
            {lang === 'bg' ? 'Помощ и документация' : 'Help & Documentation'}
          </h1>
          <p style={{ fontSize: 13, color: '#94a3b8', margin: 0 }}>
            {lang === 'bg' ? 'Ръководство за употреба на DFlowERP' : 'DFlowERP User Manual'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <div style={{ display: 'flex', background: '#f3f4f6', borderRadius: 8, padding: 3 }}>
            {(['bg', 'en'] as HelpLanguage[]).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLang(l)}
                style={{
                  padding: '5px 12px',
                  border: 'none',
                  borderRadius: 6,
                  cursor: 'pointer',
                  fontSize: 12,
                  fontWeight: 600,
                  fontFamily: 'inherit',
                  background: lang === l ? 'white' : 'transparent',
                  color: lang === l ? '#0f172a' : '#6b7280',
                  boxShadow: lang === l ? '0 1px 3px rgba(0,0,0,0.1)' : 'none'
                }}
              >
                {l === 'bg' ? '🇧🇬 БГ' : '🇬🇧 EN'}
              </button>
            ))}
          </div>
          <a
            href={`/docs/DFlowERP-Manual-${lang.toUpperCase()}.pdf`}
            download
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 16px',
              background: '#7c3aed',
              color: 'white',
              textDecoration: 'none',
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 600,
              boxShadow: '0 2px 8px rgba(124,58,237,0.3)'
            }}
          >
            <Download size={14} />
            {lang === 'bg' ? 'Свали PDF' : 'Download PDF'}
          </a>
        </div>
      </div>

      <div style={{ position: 'relative', marginBottom: 24 }}>
        <Search
          size={16}
          style={{
            position: 'absolute',
            left: 14,
            top: '50%',
            transform: 'translateY(-50%)',
            color: '#9ca3af'
          }}
        />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={
            lang === 'bg' ? '🔍 Търсете в документацията...' : '🔍 Search documentation...'
          }
          style={{
            width: '100%',
            padding: '11px 14px 11px 42px',
            border: '1.5px solid #e5e7eb',
            borderRadius: 10,
            fontSize: 14,
            fontFamily: 'inherit',
            outline: 'none',
            boxSizing: 'border-box',
            transition: 'border-color 0.15s'
          }}
          onFocus={(e) => {
            e.target.style.borderColor = '#7c3aed'
          }}
          onBlur={(e) => {
            e.target.style.borderColor = '#e5e7eb'
          }}
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch('')}
            style={{
              position: 'absolute',
              right: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: '#9ca3af'
            }}
          >
            <X size={16} />
          </button>
        )}
      </div>

      {search && (
        <div style={{ fontSize: 13, color: '#6b7280', marginBottom: 16 }}>
          {lang === 'bg'
            ? `${filtered.length} резултата за "${search}"`
            : `${filtered.length} results for "${search}"`}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {filtered.map((section) => (
          <div
            key={section.id}
            style={{
              background: 'white',
              border: '1px solid #e5e7eb',
              borderRadius: 12,
              overflow: 'hidden',
              boxShadow: activeSection === section.id ? '0 4px 12px rgba(124,58,237,0.1)' : 'none',
              transition: 'box-shadow 0.2s'
            }}
          >
            <button
              type="button"
              onClick={() => setActiveSection(activeSection === section.id ? null : section.id)}
              style={{
                width: '100%',
                padding: '16px 20px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                textAlign: 'left',
                fontFamily: 'inherit'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={{ fontSize: 22 }}>{section.icon}</span>
                <span style={{ fontSize: 15, fontWeight: 600, color: '#0f172a' }}>
                  {section.title}
                </span>
              </div>
              <ChevronRight
                size={16}
                color="#9ca3af"
                style={{
                  transform: activeSection === section.id ? 'rotate(90deg)' : 'none',
                  transition: 'transform 0.2s'
                }}
              />
            </button>

            {(activeSection === section.id || !!search) && (
              <div
                style={{
                  padding: '0 20px 20px',
                  borderTop: '1px solid #f3f4f6',
                  paddingTop: 16
                }}
              >
                <HelpMarkdown text={section.content} />
              </div>
            )}
          </div>
        ))}
      </div>

      {!filtered.length && (
        <div style={{ textAlign: 'center', padding: 60, color: '#9ca3af' }}>
          <BookOpen size={40} color="#e5e7eb" style={{ margin: '0 auto 12px' }} />
          <div style={{ fontSize: 15, fontWeight: 500 }}>
            {lang === 'bg' ? 'Няма резултати' : 'No results found'}
          </div>
        </div>
      )}
    </div>
  )
}
