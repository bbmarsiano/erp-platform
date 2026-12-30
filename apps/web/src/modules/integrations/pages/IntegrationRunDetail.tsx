import { Link, useParams } from 'react-router-dom'
import { BackButton, Card, PageHeader, StatusBadge } from '../../../components/ui'
import { useIntegrationProducts, useIntegrationRun } from '../hooks/useIntegrations'
import { formatChange, formatDate, formatDuration, runStatusMap, type SyncChange } from '../integrationsUi'

export default function IntegrationRunDetail() {
  const { id = '' } = useParams()
  const runQuery = useIntegrationRun(id)
  const productsQuery = useIntegrationProducts()
  const run = runQuery.data
  const productIdByCode = new Map((productsQuery.data ?? []).map((product) => [product.code, product.id]))
  const status = run ? runStatusMap[run.status] ?? { label: run.status, bg: '#f3f4f6', color: '#374151' } : null
  const changes = Array.isArray(run?.changes) ? (run?.changes as SyncChange[]) : []

  return (
    <div style={{ padding: '28px 32px', maxWidth: 1400 }}>
      <BackButton to="/integrations/runs" />
      <PageHeader title="Подробности за пускането" subtitle="Промени от синхронизацията" />

      {runQuery.isLoading ? (
        <div style={{ textAlign: 'center', padding: 60, color: '#9ca3af' }}>Зареждане...</div>
      ) : runQuery.error || !run ? (
        <div style={{ color: '#b91c1c', fontSize: 13 }}>Пускането не беше намерено.</div>
      ) : (
        <>
          <Card style={{ marginBottom: 16 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
              <div>
                <div style={{ fontSize: 12, color: '#6b7280' }}>Начало</div>
                <div>{formatDate(run.startedAt)}</div>
              </div>
              <div>
                <div style={{ fontSize: 12, color: '#6b7280' }}>Времетраене</div>
                <div>{formatDuration(run.startedAt, run.finishedAt)}</div>
              </div>
              <div>
                <div style={{ fontSize: 12, color: '#6b7280' }}>Статус</div>
                {status ? <StatusBadge label={status.label} bg={status.bg} color={status.color} /> : null}
              </div>
            </div>
          </Card>

          {run.status === 'FAILED' && run.error ? (
            <div
              style={{
                color: '#991b1b',
                background: '#fee2e2',
                border: '1px solid #fecaca',
                borderRadius: 8,
                padding: 12,
                marginBottom: 16,
                fontSize: 14
              }}
            >
              {run.error}
            </div>
          ) : null}

          <Card>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 12 }}>Промени</div>
            {changes.length === 0 ? (
              <div style={{ color: '#6b7280', fontSize: 13 }}>Няма записани промени.</div>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {changes.map((change, index) => (
                  <li key={`${change.type}-${index}`} style={{ marginBottom: 8, fontSize: 13 }}>
                    {formatChange(change)}
                    {change.type === 'recipe_version_created' ? (
                      <>
                        {' · '}
                        <Link to={change.code && productIdByCode.get(change.code) ? `/mes/bom/${productIdByCode.get(change.code)}` : '/mes/bom'}>
                          Към рецептурата в MES
                        </Link>
                      </>
                    ) : null}
                    {(change.type === 'products_missing_in_barsy' || change.type === 'unknown_stock_articles') &&
                    change.sample &&
                    change.sample.length > 0 ? (
                      <div style={{ color: '#6b7280', marginTop: 4 }}>Примерни кодове: {change.sample.join(', ')}</div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  )
}
