import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { History } from 'lucide-react'
import { Button, PageHeader, StatusBadge } from '../../../components/ui'
import { EmptyStatePanel } from '../../backup/components/EmptyStatePanel'
import { useIntegrationRuns } from '../hooks/useIntegrations'
import {
  formatDate,
  formatDuration,
  integrationsTableRowStyle,
  integrationsTableTdStyle,
  integrationsTableThStyle,
  runStatusMap
} from '../integrationsUi'

export default function IntegrationRuns() {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const runsQuery = useIntegrationRuns(page)
  const rows = runsQuery.data?.data ?? []
  const pagination = runsQuery.data?.pagination

  const stockUpdated = (changes: unknown): number => {
    if (!Array.isArray(changes)) return 0
    const summary = changes.find(
      (change) =>
        change &&
        typeof change === 'object' &&
        'type' in change &&
        (change as { type?: string }).type === 'stock_mirror_summary'
    ) as { updated?: number } | undefined
    return typeof summary?.updated === 'number' ? summary.updated : 0
  }

  return (
    <div style={{ padding: '28px 32px', maxWidth: 1400 }}>
      <PageHeader
        title="Журнал"
        subtitle="История на синхронизациите с Barsy"
        help={{
          title: 'Журнал на интеграциите',
          content:
            'Пусканията са подредени от най-новото. Отворете ред, за да видите промените на български. Нова версия на рецептура чака активиране от технолог в MES.'
        }}
      />

      {runsQuery.isLoading ? (
        <div style={{ textAlign: 'center', padding: 60, color: '#9ca3af' }}>Зареждане...</div>
      ) : runsQuery.error ? (
        <div style={{ color: '#b91c1c', fontSize: 13 }}>Грешка при зареждане на журнала.</div>
      ) : rows.length === 0 ? (
        <EmptyStatePanel icon={<History size={28} />} title="Няма пускания" />
      ) : (
        <>
          <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #e5e7eb', background: '#f9fafb' }}>
                  <th style={integrationsTableThStyle}>Начало</th>
                  <th style={integrationsTableThStyle}>Времетраене</th>
                  <th style={integrationsTableThStyle}>Статус</th>
                  <th style={integrationsTableThStyle}>Създадени продукти</th>
                  <th style={integrationsTableThStyle}>Обновени продукти</th>
                  <th style={integrationsTableThStyle}>Обновени наличности</th>
                  <th style={integrationsTableThStyle}>Нови рецептури</th>
                  <th style={integrationsTableThStyle}>Нови версии</th>
                  <th style={integrationsTableThStyle}>Пропуснати</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((run) => {
                  const status = runStatusMap[run.status] ?? { label: run.status, bg: '#f3f4f6', color: '#374151' }
                  return (
                    <tr
                      key={run.id}
                      style={integrationsTableRowStyle}
                      onClick={() => navigate(`/integrations/runs/${run.id}`)}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = '#f9fafb'
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = 'transparent'
                      }}
                    >
                      <td style={integrationsTableTdStyle}>{formatDate(run.startedAt)}</td>
                      <td style={integrationsTableTdStyle}>{formatDuration(run.startedAt, run.finishedAt)}</td>
                      <td style={integrationsTableTdStyle}>
                        <StatusBadge label={status.label} bg={status.bg} color={status.color} />
                      </td>
                      <td style={integrationsTableTdStyle}>{run.productsCreated}</td>
                      <td style={integrationsTableTdStyle}>{run.productsUpdated}</td>
                      <td style={integrationsTableTdStyle}>{stockUpdated(run.changes)}</td>
                      <td style={integrationsTableTdStyle}>{run.recipesCreated}</td>
                      <td style={integrationsTableTdStyle}>{run.recipeVersionsCreated}</td>
                      <td style={integrationsTableTdStyle}>{run.skippedCount}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
            <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((prev) => prev - 1)}>
              Назад
            </Button>
            <div style={{ alignSelf: 'center', fontSize: 13, color: '#6b7280' }}>
              Страница {pagination?.page ?? page} от {pagination?.totalPages ?? 1}
            </div>
            <Button
              variant="secondary"
              disabled={!pagination || page >= pagination.totalPages}
              onClick={() => setPage((prev) => prev + 1)}
            >
              Напред
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
