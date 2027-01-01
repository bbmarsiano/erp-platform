import { useEffect, useState } from 'react'
import { useAuthStore } from '../store/auth.store'
import { api } from '../lib/api'
import { isFinanceModuleEnabledForTenant } from '../lib/tenantModules'
import { APP_VERSION } from '../version'
import { HelpTooltip } from '../components/ui'
import ExportData from './settings/ExportData'
import ApiKeysSettings from './settings/ApiKeysSettings'

type SettingsTab = 'profile' | 'system' | 'license' | 'company' | 'export' | 'api-keys'

interface LicenseInfo {
  valid?: boolean
  key?: string
  features?: string[]
  expiresAt?: string | null
  maxUsers?: number
  daysRemaining?: number
  billingType?: string | null
  isLifetime?: boolean
}

const MODULE_LABELS: Record<string, string> = {
  'module:wms': 'WMS',
  'module:scm': 'SCM',
  'module:mes': 'MES',
  'module:pos': 'POS',
  'module:backup': 'Backup',
  'module:integrations': 'Интеграции'
}

function LicenseSettings() {
  const [licenseInfo, setLicenseInfo] = useState<LicenseInfo | null>(null)
  const [keyRevealed, setKeyRevealed] = useState(false)

  useEffect(() => {
    api
      .get('/api/license/info')
      .then((r) => setLicenseInfo(r.data.data))
      .catch(() => setLicenseInfo(null))
  }, [])

  const isLifetime = licenseInfo?.billingType === 'lifetime' || licenseInfo?.isLifetime
  const isExpiringSoon =
    !isLifetime && licenseInfo?.daysRemaining != null && licenseInfo.daysRemaining < 30

  const rows: { label: string; value: React.ReactNode }[] = [
    {
      label: 'Лиценз ключ',
      value: licenseInfo?.key ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontFamily: 'monospace', fontSize: 13 }}>
            {keyRevealed
              ? licenseInfo.key
              : `${licenseInfo.key.substring(0, 4)}-****-****-****`}
          </span>
          <button
            type="button"
            onClick={() => setKeyRevealed((r) => !r)}
            style={{
              background: 'none',
              border: '1px solid #e5e7eb',
              borderRadius: 5,
              padding: '2px 8px',
              cursor: 'pointer',
              fontSize: 11,
              color: '#6b7280',
              fontFamily: 'inherit'
            }}
          >
            {keyRevealed ? '🔒 Скрий' : '👁 Покажи'}
          </button>
          {keyRevealed && (
            <button
              type="button"
              onClick={() => navigator.clipboard.writeText(licenseInfo.key || '')}
              style={{
                background: 'none',
                border: '1px solid #e5e7eb',
                borderRadius: 5,
                padding: '2px 8px',
                cursor: 'pointer',
                fontSize: 11,
                color: '#6b7280',
                fontFamily: 'inherit'
              }}
            >
              📋 Копирай
            </button>
          )}
        </div>
      ) : (
        '—'
      )
    },
    { label: 'Статус', value: licenseInfo?.valid ? '✅ Активен' : '❌ Неактивен' },
    { label: 'Тип', value: isLifetime ? '♾️ Lifetime' : '📅 Годишен (SaaS)' },
    ...(!isLifetime
      ? [
          {
            label: 'Изтича на',
            value: licenseInfo?.expiresAt
              ? new Date(licenseInfo.expiresAt).toLocaleDateString('bg-BG')
              : '—'
          }
        ]
      : []),
    { label: 'Максимален брой потребители', value: licenseInfo?.maxUsers || '—' }
  ]

  return (
    <div
      style={{
        background: 'white',
        border: '1px solid #e5e7eb',
        borderRadius: 10,
        padding: 24
      }}
    >
      <h2 style={{ fontSize: 16, fontWeight: 600, margin: '0 0 20px' }}>Информация за лиценза</h2>

      {isLifetime && (
        <div
          style={{
            padding: '12px 16px',
            marginBottom: 20,
            background: 'linear-gradient(135deg, #f0fdf4, #dcfce7)',
            border: '1px solid #86efac',
            borderRadius: 10,
            display: 'flex',
            alignItems: 'center',
            gap: 10
          }}
        >
          <span style={{ fontSize: 20 }}>♾️</span>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#15803d' }}>Lifetime лиценз</div>
            <div style={{ fontSize: 12, color: '#166534' }}>
              Безсрочен лиценз — всички бъдещи версии са включени
            </div>
          </div>
        </div>
      )}

      {isExpiringSoon && !isLifetime && (
        <div
          style={{
            padding: '12px 16px',
            marginBottom: 20,
            background: '#fef9c3',
            border: '1px solid #fde047',
            borderRadius: 10,
            display: 'flex',
            alignItems: 'center',
            gap: 10
          }}
        >
          <span style={{ fontSize: 20 }}>⚠️</span>
          <div style={{ fontSize: 13, color: '#854d0e' }}>
            Лицензът изтича след <strong>{licenseInfo?.daysRemaining} дни</strong>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {rows.map((row) => (
          <div
            key={row.label}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              padding: '10px 0',
              borderBottom: '1px solid #f3f4f6'
            }}
          >
            <span style={{ fontSize: 13, color: '#6b7280' }}>{row.label}</span>
            <span style={{ fontSize: 13, fontWeight: 600, color: '#0f172a' }}>{row.value}</span>
          </div>
        ))}
      </div>

      <div style={{ marginTop: 16 }}>
        <div style={{ fontSize: 13, color: '#6b7280', marginBottom: 8 }}>Активни модули</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {(licenseInfo?.features || []).map((f) => (
            <span
              key={f}
              style={{
                padding: '4px 12px',
                borderRadius: 20,
                background: '#f0fdf4',
                color: '#166534',
                fontSize: 12,
                fontWeight: 700,
                border: '1px solid #86efac'
              }}
            >
              {MODULE_LABELS[f] || f}
            </span>
          ))}
          {!licenseInfo?.features?.length && (
            <span style={{ fontSize: 12, color: '#9ca3af' }}>—</span>
          )}
        </div>
      </div>
    </div>
  )
}

function companySaveError(error: unknown): string {
  const raw =
    typeof error === 'object' &&
    error !== null &&
    'response' in error &&
    typeof (error as { response?: { data?: { error?: unknown } } }).response?.data?.error === 'string'
      ? (error as { response: { data: { error: string } } }).response.data.error
      : ''
  return raw.trim() || 'Грешка при запис на настройките на фирмата'
}

function CompanySettings() {
  const user = useAuthStore((s) => s.user)
  const enabledModules = useAuthStore((s) => s.enabledModules)
  const financeEnabled = isFinanceModuleEnabledForTenant({ enabledModules })
  const isSuperAdmin = user?.role === 'SUPER_ADMIN'
  const [form, setForm] = useState({
    name: '',
    slug: '',
    logoUrl: '',
    address: '',
    eik: '',
    vatNumber: '',
    vatRegistered: false,
    mol: '',
    city: '',
    country: 'България',
    phone: '',
    email: '',
    bankName: '',
    bankIban: '',
    posInvoiceStartNumber: 1,
    enabledModules: '',
    isActive: true
  })
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [logoError, setLogoError] = useState('')

  useEffect(() => {
    api
      .get('/api/tenant')
      .then((r) => {
        const t = r.data.data
        setForm({
          name: t.name || '',
          slug: t.slug || '',
          logoUrl: t.logoUrl || '',
          address: t.address || '',
          eik: t.eik || '',
          vatNumber: t.vatNumber || '',
          vatRegistered: t.vatRegistered || false,
          mol: t.mol || '',
          city: t.city || '',
          country: t.country || 'България',
          phone: t.phone || '',
          email: t.email || '',
          bankName: t.bankName || '',
          bankIban: t.bankIban || '',
          posInvoiceStartNumber: t.posInvoiceStartNumber ?? 1,
          enabledModules: Array.isArray(t.enabledModules) ? t.enabledModules.join(', ') : '',
          isActive: t.isActive !== false
        })
        setLogoError('')
        if (Array.isArray(t.enabledModules)) {
          useAuthStore.getState().setEnabledModules(t.enabledModules)
        }
      })
      .catch((error) => setSaveError(companySaveError(error)))
  }, [])

  const save = async () => {
    setSaving(true)
    setSaveError('')
    try {
      const payload = {
        name: form.name,
        logoUrl: form.logoUrl,
        address: form.address,
        eik: form.eik,
        vatNumber: form.vatNumber,
        vatRegistered: form.vatRegistered,
        mol: form.mol,
        city: form.city,
        country: form.country,
        phone: form.phone,
        email: form.email,
        bankName: form.bankName,
        bankIban: form.bankIban,
        posInvoiceStartNumber: form.posInvoiceStartNumber,
        ...(isSuperAdmin
          ? {
              slug: form.slug,
              enabledModules: form.enabledModules
                .split(',')
                .map((item) => item.trim())
                .filter(Boolean),
              isActive: form.isActive
            }
          : {})
      }
      const response = await api.put('/api/tenant', payload)
      if (Array.isArray(response.data?.data?.enabledModules)) {
        useAuthStore.getState().setEnabledModules(response.data.data.enabledModules)
      }
      setSaved(true)
      setTimeout(() => setSaved(false), 3000)
    } catch (error) {
      setSaved(false)
      setSaveError(companySaveError(error))
    } finally {
      setSaving(false)
    }
  }

  const fieldStyle: React.CSSProperties = {
    width: '100%',
    padding: '9px 12px',
    border: '1.5px solid #e5e7eb',
    borderRadius: 8,
    fontSize: 13,
    fontFamily: 'inherit',
    boxSizing: 'border-box',
    outline: 'none'
  }

  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: 12,
    fontWeight: 600,
    color: '#374151',
    marginBottom: 6
  }

  const section = (title: string) => (
    <div
      style={{
        fontSize: 11,
        fontWeight: 700,
        color: '#7c3aed',
        textTransform: 'uppercase',
        letterSpacing: '0.06em',
        marginTop: 20,
        marginBottom: 12,
        paddingBottom: 6,
        borderBottom: '1px solid #e5e7eb'
      }}
    >
      {title}
    </div>
  )

  return (
    <div style={{ background: 'white', border: '1px solid #e5e7eb', borderRadius: 10, padding: 24 }}>
      <h2 style={{ fontSize: 16, fontWeight: 600, margin: '0 0 4px' }}>Настройки на фирмата</h2>
      <p style={{ fontSize: 13, color: '#94a3b8', margin: '0 0 20px' }}>
        Тези данни се използват във фактури
      </p>

      {saveError ? (
        <div
          style={{
            marginBottom: 16,
            padding: '10px 12px',
            background: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: 8,
            color: '#b91c1c',
            fontSize: 13
          }}
        >
          {saveError}
        </div>
      ) : null}

      {section('Самоличност на наемателя')}
      <p style={{ fontSize: 12, color: '#6b7280', margin: '0 0 12px', lineHeight: 1.5 }}>
        Идентификаторът, модулите и статусът определят самоличността и лиценза на наемателя. Само SUPER_ADMIN
        може да ги променя.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
        <div>
          <label style={labelStyle}>Идентификатор (slug)</label>
          <input
            value={form.slug}
            disabled={!isSuperAdmin}
            onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
            style={{ ...fieldStyle, background: isSuperAdmin ? 'white' : '#f9fafb', color: isSuperAdmin ? '#0f172a' : '#6b7280' }}
          />
        </div>
        <div>
          <label style={labelStyle}>Активен наемател</label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: isSuperAdmin ? '#0f172a' : '#6b7280' }}>
            <input
              type="checkbox"
              checked={form.isActive}
              disabled={!isSuperAdmin}
              onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
              style={{ width: 16, height: 16 }}
            />
            Наемателят е активен
          </label>
        </div>
      </div>
      <div style={{ marginBottom: 12 }}>
        <label style={labelStyle}>Включени модули</label>
        <input
          value={form.enabledModules}
          disabled={!isSuperAdmin}
          onChange={(e) => setForm((f) => ({ ...f, enabledModules: e.target.value }))}
          placeholder="wms, scm, mes, pos, backup"
          style={{ ...fieldStyle, background: isSuperAdmin ? 'white' : '#f9fafb', color: isSuperAdmin ? '#0f172a' : '#6b7280' }}
        />
      </div>

      {section('Основни данни')}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
        <div>
          <label style={labelStyle}>Наименование на фирмата *</label>
          <input
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            style={fieldStyle}
            onFocus={(e) => (e.target.style.borderColor = '#7c3aed')}
            onBlur={(e) => (e.target.style.borderColor = '#e5e7eb')}
          />
        </div>
        <div>
          <label style={labelStyle}>МОЛ (Управител)</label>
          <input
            value={form.mol}
            onChange={(e) => setForm((f) => ({ ...f, mol: e.target.value }))}
            placeholder="Иван Иванов"
            style={fieldStyle}
            onFocus={(e) => (e.target.style.borderColor = '#7c3aed')}
            onBlur={(e) => (e.target.style.borderColor = '#e5e7eb')}
          />
        </div>
      </div>

      {section('Данъчни данни')}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
        <div>
          <label style={labelStyle}>ЕИК / Булстат *</label>
          <input
            value={form.eik}
            onChange={(e) => setForm((f) => ({ ...f, eik: e.target.value }))}
            placeholder="123456789"
            style={fieldStyle}
            onFocus={(e) => (e.target.style.borderColor = '#7c3aed')}
            onBlur={(e) => (e.target.style.borderColor = '#e5e7eb')}
          />
        </div>
        <div>
          <label style={labelStyle}>ДДС номер</label>
          <input
            value={form.vatNumber}
            onChange={(e) => setForm((f) => ({ ...f, vatNumber: e.target.value }))}
            placeholder="BG123456789"
            style={fieldStyle}
            onFocus={(e) => (e.target.style.borderColor = '#7c3aed')}
            onBlur={(e) => (e.target.style.borderColor = '#e5e7eb')}
          />
        </div>
      </div>
      <div style={{ marginBottom: 12 }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
          <input
            type="checkbox"
            checked={form.vatRegistered}
            onChange={(e) => setForm((f) => ({ ...f, vatRegistered: e.target.checked }))}
            style={{ width: 16, height: 16, cursor: 'pointer' }}
          />
          Регистриран по ДДС
        </label>
      </div>

      {section('Адрес')}
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 12, marginBottom: 12 }}>
        <div>
          <label style={labelStyle}>Адрес на седалище</label>
          <input
            value={form.address}
            onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
            placeholder="ул. Примерна 1"
            style={fieldStyle}
            onFocus={(e) => (e.target.style.borderColor = '#7c3aed')}
            onBlur={(e) => (e.target.style.borderColor = '#e5e7eb')}
          />
        </div>
        <div>
          <label style={labelStyle}>Град</label>
          <input
            value={form.city}
            onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
            placeholder="София"
            style={fieldStyle}
            onFocus={(e) => (e.target.style.borderColor = '#7c3aed')}
            onBlur={(e) => (e.target.style.borderColor = '#e5e7eb')}
          />
        </div>
        <div>
          <label style={labelStyle}>Държава</label>
          <input
            value={form.country}
            onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))}
            style={fieldStyle}
            onFocus={(e) => (e.target.style.borderColor = '#7c3aed')}
            onBlur={(e) => (e.target.style.borderColor = '#e5e7eb')}
          />
        </div>
      </div>

      {section('Контакти')}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
        <div>
          <label style={labelStyle}>Телефон</label>
          <input
            value={form.phone}
            onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
            placeholder="+359 2 000 0000"
            style={fieldStyle}
            onFocus={(e) => (e.target.style.borderColor = '#7c3aed')}
            onBlur={(e) => (e.target.style.borderColor = '#e5e7eb')}
          />
        </div>
        <div>
          <label style={labelStyle}>Имейл</label>
          <input
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            placeholder="info@firma.bg"
            style={fieldStyle}
            onFocus={(e) => (e.target.style.borderColor = '#7c3aed')}
            onBlur={(e) => (e.target.style.borderColor = '#e5e7eb')}
          />
        </div>
      </div>

      {section('Банкова информация')}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 12, marginBottom: 12 }}>
        <div>
          <label style={labelStyle}>Банка</label>
          <input
            value={form.bankName}
            onChange={(e) => setForm((f) => ({ ...f, bankName: e.target.value }))}
            placeholder="ОББ"
            style={fieldStyle}
            onFocus={(e) => (e.target.style.borderColor = '#7c3aed')}
            onBlur={(e) => (e.target.style.borderColor = '#e5e7eb')}
          />
        </div>
        <div>
          <label style={labelStyle}>IBAN</label>
          <input
            value={form.bankIban}
            onChange={(e) => setForm((f) => ({ ...f, bankIban: e.target.value }))}
            placeholder="BG80BNBG96611020345678"
            style={{ ...fieldStyle, fontFamily: 'monospace' }}
            onFocus={(e) => (e.target.style.borderColor = '#7c3aed')}
            onBlur={(e) => (e.target.style.borderColor = '#e5e7eb')}
          />
        </div>
      </div>

      {section('Лого')}
      <div style={{ marginBottom: 16 }}>
        <label style={labelStyle}>URL на лого</label>
        <input
          value={form.logoUrl}
          onChange={(e) => {
            setLogoError('')
            setForm((f) => ({ ...f, logoUrl: e.target.value }))
          }}
          placeholder="/logo.png или data:image/png;base64,..."
          style={fieldStyle}
          onFocus={(e) => (e.target.style.borderColor = '#7c3aed')}
          onBlur={(e) => (e.target.style.borderColor = '#e5e7eb')}
        />
        <p style={{ fontSize: 12, color: '#6b7280', marginTop: 8, lineHeight: 1.5 }}>
          Адресът трябва да е от същия домейн или вградени данни (`data:`). Външни адреси няма да се заредят.
        </p>
        {form.logoUrl ? (
          <img
            key={form.logoUrl}
            src={form.logoUrl}
            alt="Преглед на логото"
            style={{ marginTop: 8, maxHeight: 40, objectFit: 'contain' }}
            onLoad={() => setLogoError('')}
            onError={() => setLogoError('Логото не може да бъде заредено.')}
          />
        ) : null}
        {logoError ? (
          <div style={{ marginTop: 8, fontSize: 13, color: '#b91c1c' }}>{logoError}</div>
        ) : null}
      </div>

      {!financeEnabled ? (
        <>
          {section('Фактури')}
          <div style={{ marginBottom: 16, maxWidth: 280 }}>
            <label style={labelStyle}>Начален номер на фактури</label>
            <input
              type="number"
              min={1}
              value={form.posInvoiceStartNumber}
              onChange={(e) =>
                setForm((f) => ({ ...f, posInvoiceStartNumber: Math.max(1, Number(e.target.value) || 1) }))
              }
              style={fieldStyle}
              onFocus={(e) => (e.target.style.borderColor = '#7c3aed')}
              onBlur={(e) => (e.target.style.borderColor = '#e5e7eb')}
            />
            <p style={{ fontSize: 12, color: '#6b7280', marginTop: 8, lineHeight: 1.5 }}>
              Следващата издадена фактура ще получи този номер. Променете само ако трябва да синхронизирате с
              номерация от друг счетоводен софтуер.
            </p>
          </div>
        </>
      ) : null}

      {saveError ? (
        <div
          style={{
            marginBottom: 12,
            padding: '10px 12px',
            background: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: 8,
            color: '#b91c1c',
            fontSize: 13
          }}
        >
          {saveError}
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => void save()}
        disabled={saving}
        style={{
          padding: '10px 24px',
          background: saving ? '#6b7280' : '#0f172a',
          color: 'white',
          border: 'none',
          borderRadius: 8,
          fontSize: 14,
          fontWeight: 600,
          cursor: 'pointer',
          fontFamily: 'inherit'
        }}
      >
        {saving ? 'Запазване...' : saved ? '✓ Запазено!' : 'Запази настройките'}
      </button>
    </div>
  )
}

export default function Settings() {
  const user = useAuthStore((s) => s.user)
  const [activeTab, setActiveTab] = useState<SettingsTab>('profile')
  const isSuperAdmin = user?.role === 'SUPER_ADMIN'

  const tabs = [
    { id: 'profile' as const, label: 'Профил' },
    { id: 'system' as const, label: 'Система' },
    { id: 'license' as const, label: 'Лиценз' },
    { id: 'company' as const, label: 'Фирма' },
    ...(isSuperAdmin ? [{ id: 'api-keys' as const, label: 'API ключове' }] : []),
    { id: 'export' as const, label: '📤 Експорт на данни' }
  ]

  return (
    <div style={{ padding: '32px', maxWidth: 800 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 24 }}>
        <h1 style={{ fontSize: 22, fontWeight: 600, margin: 0 }}>Настройки</h1>
        <HelpTooltip
          title="Настройки"
          content="Профил — лични данни. Фирма — данни за фактури. Лиценз — информация за абонамента. Експорт — изтегляне на данни в Excel/JSON/CSV. Система — техническа информация."
        />
        {activeTab === 'export' && (
          <HelpTooltip
            title="Експорт на данни"
            content="Изтеглете всички ваши данни в Excel, JSON или CSV формат. Съвместимо с SAP, Odoo и всяко друго ERP. Гарантирано право на преносимост по GDPR Чл. 20."
          />
        )}
      </div>

      <div
        style={{
          display: 'flex',
          gap: 4,
          marginBottom: 24,
          borderBottom: '1px solid #e5e7eb'
        }}
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            style={{
              padding: '8px 16px',
              border: 'none',
              cursor: 'pointer',
              background: 'none',
              fontSize: 14,
              fontWeight: 500,
              color: activeTab === tab.id ? '#111' : '#6b7280',
              borderBottom: activeTab === tab.id ? '2px solid #111' : '2px solid transparent',
              marginBottom: -1
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'profile' && (
        <div
          style={{
            background: 'white',
            border: '1px solid #e5e7eb',
            borderRadius: 10,
            padding: 24
          }}
        >
          <h2 style={{ fontSize: 16, fontWeight: 600, margin: '0 0 20px' }}>Информация за профила</h2>
          <div style={{ display: 'grid', gap: 16 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 500, color: '#6b7280', marginBottom: 4 }}>Имейл</div>
              <div
                style={{
                  fontSize: 14,
                  padding: '10px 12px',
                  background: '#f9fafb',
                  borderRadius: 8,
                  border: '1px solid #e5e7eb'
                }}
              >
                {user?.email}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 500, color: '#6b7280', marginBottom: 4 }}>Роля</div>
              <div
                style={{
                  fontSize: 14,
                  padding: '10px 12px',
                  background: '#f9fafb',
                  borderRadius: 8,
                  border: '1px solid #e5e7eb'
                }}
              >
                {user?.role}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 500, color: '#6b7280', marginBottom: 4 }}>Tenant ID</div>
              <div
                style={{
                  fontSize: 13,
                  padding: '10px 12px',
                  fontFamily: 'monospace',
                  background: '#f9fafb',
                  borderRadius: 8,
                  border: '1px solid #e5e7eb',
                  color: '#6b7280'
                }}
              >
                {user?.tenantId}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'system' && (
        <div
          style={{
            background: 'white',
            border: '1px solid #e5e7eb',
            borderRadius: 10,
            padding: 24
          }}
        >
          <h2 style={{ fontSize: 16, fontWeight: 600, margin: '0 0 20px' }}>Системна информация</h2>
          <div style={{ display: 'grid', gap: 12, fontSize: 14 }}>
            {[
              { label: 'Версия', value: `DFlowERP v${APP_VERSION}` },
              { label: 'API URL', value: window.location.origin },
              { label: 'Среда', value: import.meta.env.MODE },
              {
                label: 'API Документация',
                value: (
                  <a
                    href={`${window.location.origin}/docs`}
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: '#2563eb' }}
                  >
                    Отвори Swagger UI →
                  </a>
                )
              }
            ].map(({ label, value }) => (
              <div
                key={label}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 12px',
                  background: '#f9fafb',
                  borderRadius: 8,
                  border: '1px solid #e5e7eb'
                }}
              >
                <span style={{ fontWeight: 500, color: '#374151' }}>{label}</span>
                <span style={{ color: '#6b7280' }}>{value}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'license' && <LicenseSettings />}

      {activeTab === 'company' && <CompanySettings />}

      {activeTab === 'api-keys' && isSuperAdmin && <ApiKeysSettings />}

      {activeTab === 'export' && <ExportData />}
    </div>
  )
}
