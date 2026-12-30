import type { CSSProperties } from 'react'

export const integrationsTableThStyle: CSSProperties = {
  padding: '12px 16px',
  fontSize: 11,
  fontWeight: 600,
  color: '#6b7280',
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
  textAlign: 'left'
}

export const integrationsTableTdStyle: CSSProperties = {
  padding: '12px 16px',
  fontSize: 14
}

export const integrationsTableRowStyle: CSSProperties = {
  borderBottom: '1px solid #f3f4f6',
  transition: 'background 0.1s',
  cursor: 'pointer'
}

export const runStatusMap: Record<string, { label: string; bg: string; color: string }> = {
  SUCCESS: { label: 'Успешно', bg: '#dcfce7', color: '#166534' },
  FAILED: { label: 'Неуспешно', bg: '#fee2e2', color: '#991b1b' },
  RUNNING: { label: 'Тече', bg: '#dbeafe', color: '#1e40af' }
}

export const fieldLabels: Record<string, string> = {
  name: 'име',
  unit: 'мярка',
  price: 'цена',
  category: 'категория'
}

export function formatDate(value?: string | Date | null): string {
  if (!value) return '—'
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('bg-BG')
}

export function formatDuration(startedAt?: string | null, finishedAt?: string | null): string {
  if (!startedAt) return '—'
  const start = new Date(startedAt).getTime()
  const end = finishedAt ? new Date(finishedAt).getTime() : Date.now()
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return '—'
  const seconds = Math.round((end - start) / 1000)
  if (seconds < 60) return `${seconds} сек`
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return `${minutes} мин ${rest} сек`
}

export type SyncChange = {
  type: string
  code?: string
  name?: string
  field?: string
  from?: string | number | null
  to?: string | number | null
  version?: string
  reason?: string
  count?: number
  sample?: string[]
  omitted?: number
  updated?: number
  unchanged?: number
  unknown?: number
}

export function readableApiError(error: unknown, fallback: string): string {
  const raw =
    typeof error === 'object' &&
    error !== null &&
    'response' in error &&
    typeof (error as { response?: { data?: { error?: unknown } } }).response?.data?.error === 'string'
      ? ((error as { response: { data: { error: string } } }).response.data.error)
      : ''
  const text = raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  if (!text) return fallback
  return text.length > 280 ? `${text.slice(0, 280)}…` : text
}

export function formatChange(change: SyncChange): string {
  const product = `${change.name ?? '—'} (${change.code ?? '—'})`
  switch (change.type) {
    case 'product_created':
      return `Нов продукт: ${product}`
    case 'product_updated': {
      const field = fieldLabels[change.field ?? ''] ?? change.field ?? 'поле'
      return `${product}: ${field} от ${change.from ?? '—'} на ${change.to ?? '—'}`
    }
    case 'recipe_created':
      return `Нова рецептура: ${product}, версия ${change.version ?? '—'}`
    case 'recipe_version_created':
      return `${product}: нова версия ${change.version ?? '—'}, чака активиране`
    case 'recipe_skipped':
      return `${product}: пропусната — ${change.reason ?? 'няма причина'}`
    case 'products_missing_in_barsy':
      return `${change.count ?? 0} продукта липсват в Barsy и са оставени непроменени`
    case 'stock_mirror_summary':
      return `Наличности: ${change.updated ?? 0} обновени, ${change.unchanged ?? 0} без промяна, ${change.unknown ?? 0} непознати артикула`
    case 'unknown_stock_articles':
      return `${change.count ?? 0} артикула от Barsy нямат продукт в ERP-то и са подминати`
    case 'changes_truncated':
      return `Още ${change.omitted ?? 0} промени не са записани`
    default:
      return JSON.stringify(change)
  }
}
