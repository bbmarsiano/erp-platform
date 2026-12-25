import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Button, Card, FormField, FormRow, Input, PageHeader, Select, StatusBadge } from '../../../components/ui'
import {
  useIntegrationConnections,
  useIntegrationRun,
  useIntegrationStatus,
  useSaveIntegrationConnection,
  useSyncIntegrationConnection,
  useTestIntegrationConnection
} from '../hooks/useIntegrations'
import { formatDate, readableApiError, runStatusMap } from '../integrationsUi'

const DEFAULT_STREAM = 'СЛАДКАРСКИ ЦЕХ'
const SYNC_POLL_INTERVAL_MS = 3000
const SYNC_POLL_TIMEOUT_MS = 10 * 60 * 1000

function StatCard({ title, value }: { title: string; value: React.ReactNode }) {
  return (
    <div
      style={{
        background: '#ffffff',
        border: '1px solid #e5e7eb',
        borderRadius: 12,
        padding: '18px 20px'
      }}
    >
      <div
        style={{
          fontSize: 11,
          fontWeight: 600,
          color: '#9ca3af',
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          marginBottom: 8
        }}
      >
        {title}
      </div>
      <div style={{ fontSize: 18, fontWeight: 800, color: '#0f172a', letterSpacing: '-0.3px', lineHeight: 1.3 }}>
        {value}
      </div>
    </div>
  )
}

function formatSyncSuccessMessage(run: {
  productsCreated: number
  productsUpdated: number
  recipesCreated: number
  recipeVersionsCreated: number
  skippedCount: number
}): string {
  const parts = [
    run.productsCreated > 0 ? `Нови продукти: ${run.productsCreated}` : null,
    run.productsUpdated > 0 ? `обновени: ${run.productsUpdated}` : null,
    run.recipesCreated > 0 ? `нови рецепти: ${run.recipesCreated}` : null,
    run.recipeVersionsCreated > 0 ? `нови версии: ${run.recipeVersionsCreated}` : null,
    run.skippedCount > 0 ? `пропуснати: ${run.skippedCount}` : null
  ].filter((part): part is string => Boolean(part))

  if (parts.length === 0) {
    return 'Синхронизацията завърши.'
  }

  const [first, ...rest] = parts
  const listed = [first.charAt(0).toUpperCase() + first.slice(1), ...rest].join(', ')
  return `Синхронизацията завърши. ${listed}.`
}

function parseMissingRights(rights: string): string[] {
  const cleaned = rights.replace(/^[\s\S]*?Нужни права:\s*/i, '').trim() || rights.trim()
  const parts = cleaned
    .split(/[,;\n]/)
    .map((item) => item.trim())
    .filter(Boolean)
  return parts.length > 0 ? parts : [rights]
}

function readStreams(settings: unknown): string[] {
  if (settings && typeof settings === 'object' && Array.isArray((settings as { streams?: unknown }).streams)) {
    const streams = ((settings as { streams: unknown[] }).streams).filter(
      (item): item is string => typeof item === 'string' && item.trim().length > 0
    )
    if (streams.length > 0) return streams
  }
  return [DEFAULT_STREAM]
}

export default function IntegrationSettings() {
  const queryClient = useQueryClient()
  const statusQuery = useIntegrationStatus()
  const connectionsQuery = useIntegrationConnections()
  const saveConnection = useSaveIntegrationConnection()
  const testConnection = useTestIntegrationConnection()
  const syncConnection = useSyncIntegrationConnection()

  const connection = connectionsQuery.data?.[0] ?? null
  const status = statusQuery.data?.connections.find((row) => row.connectionId === connection?.id) ?? statusQuery.data?.connections[0]

  const [baseUrl, setBaseUrl] = useState('')
  const [externalId, setExternalId] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [syncCron, setSyncCron] = useState('*/15 * * * *')
  const [isActive, setIsActive] = useState(true)
  const [streams, setStreams] = useState<string[]>([DEFAULT_STREAM])
  const [formError, setFormError] = useState('')
  const [formMessage, setFormMessage] = useState('')
  const [missingRights, setMissingRights] = useState<string[]>([])
  const [actionMessage, setActionMessage] = useState('')
  const [actionError, setActionError] = useState('')
  const [trackedRunId, setTrackedRunId] = useState('')
  const [pollStartedAt, setPollStartedAt] = useState<number | null>(null)
  const [pollTimedOut, setPollTimedOut] = useState(false)
  const trackedRunQuery = useIntegrationRun(trackedRunId, {
    refetchInterval: (query) => {
      if (!trackedRunId || pollTimedOut) return false
      const status = query.state.data?.status
      if (status && status !== 'RUNNING') return false
      return SYNC_POLL_INTERVAL_MS
    }
  })

  useEffect(() => {
    if (!connection) return
    setBaseUrl(connection.baseUrl)
    setExternalId(connection.externalId ?? '')
    setUsername(connection.username)
    setPassword('')
    setSyncCron(connection.syncCron)
    setIsActive(connection.isActive)
    setStreams(readStreams(connection.settings))
  }, [connection])

  const loading = statusQuery.isLoading || connectionsQuery.isLoading
  const loadError = statusQuery.error || connectionsQuery.error

  const lastStatus = useMemo(() => {
    if (!status?.lastRunStatus) return null
    return runStatusMap[status.lastRunStatus] ?? { label: status.lastRunStatus, bg: '#f3f4f6', color: '#374151' }
  }, [status?.lastRunStatus])

  const onSave = async () => {
    setFormError('')
    setFormMessage('')
    if (!baseUrl.trim() || !username.trim() || (!connection && !password)) {
      setFormError('Адресът, потребителят и паролата са задължителни при създаване.')
      return
    }
    try {
      await saveConnection.mutateAsync({
        id: connection?.id,
        baseUrl: baseUrl.trim(),
        externalId: externalId.trim(),
        username: username.trim(),
        password: password.trim() || undefined,
        syncCron: syncCron.trim() || '*/15 * * * *',
        isActive,
        settings: { streams: streams.map((item) => item.trim()).filter(Boolean) }
      })
      setPassword('')
      setFormMessage('Връзката е записана.')
    } catch (error: any) {
      setFormError(readableApiError(error, 'Грешка при запис на връзката'))
    }
  }

  const onTest = async () => {
    if (!connection) return
    setMissingRights([])
    setActionError('')
    setActionMessage('')
    try {
      await testConnection.mutateAsync(connection.id)
      setActionMessage('Връзката с Barsy е успешна.')
    } catch (error: any) {
      const data = error?.response?.data
      if (error?.response?.status === 501) {
        const rightsText = typeof data?.rights === 'string' ? data.rights : ''
        setMissingRights(rightsText ? parseMissingRights(rightsText) : ['Списъкът с права не беше върнат.'])
        return
      }
      setActionError(readableApiError(error, 'Проверката на връзката не успя.'))
    }
  }

  useEffect(() => {
    if (!trackedRunId || !pollStartedAt || pollTimedOut) return
    const remaining = SYNC_POLL_TIMEOUT_MS - (Date.now() - pollStartedAt)
    const timer = window.setTimeout(() => {
      setPollTimedOut(true)
      setActionError('')
      setActionMessage('Синхронизацията продължава. Състоянието се вижда в журнала.')
    }, Math.max(0, remaining))
    return () => window.clearTimeout(timer)
  }, [trackedRunId, pollStartedAt, pollTimedOut])

  useEffect(() => {
    const run = trackedRunQuery.data
    if (!trackedRunId || !run || pollTimedOut) return
    if (run.status === 'RUNNING') {
      setActionError('')
      setActionMessage('Синхронизацията е в ход.')
      return
    }

    setTrackedRunId('')
    setPollStartedAt(null)
    void queryClient.invalidateQueries({ queryKey: ['integrations'] })

    if (run.status === 'SUCCESS') {
      setActionError('')
      setActionMessage(formatSyncSuccessMessage(run))
      return
    }

    setActionMessage('')
    setActionError(run.error?.trim() || 'Синхронизацията не успя.')
  }, [trackedRunId, trackedRunQuery.data, pollTimedOut, queryClient])

  const onSync = async () => {
    if (!connection) return
    setActionError('')
    setActionMessage('')
    setPollTimedOut(false)
    try {
      const started = await syncConnection.mutateAsync(connection.id)
      setTrackedRunId(started.id)
      setPollStartedAt(Date.now())
      setActionMessage(
        started.alreadyRunning ? 'Синхронизация вече тече. Следя текущото пускане.' : 'Синхронизацията е в ход.'
      )
    } catch (error: any) {
      setTrackedRunId('')
      setPollStartedAt(null)
      setActionError(readableApiError(error, 'Синхронизацията не успя.'))
    }
  }

  return (
    <div style={{ padding: '28px 32px', maxWidth: 1400 }}>
      <PageHeader
        title="Интеграции"
        subtitle="Настройки на връзката с Barsy"
        help={{
          title: 'Интеграции',
          content:
            'Тук се задава връзката с Barsy. Синхронизацията обновява продуктите и създава нови неактивни версии на рецептурите, които технолог трябва да активира в MES.'
        }}
      />

      {loading ? (
        <div style={{ textAlign: 'center', padding: 60, color: '#9ca3af' }}>Зареждане...</div>
      ) : loadError ? (
        <div style={{ color: '#b91c1c', fontSize: 13 }}>Грешка при зареждане на състоянието.</div>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 12, marginBottom: 20 }}>
            <StatCard title="Последно успешно пускане" value={formatDate(status?.lastSuccessAt ?? connection?.lastSuccessAt)} />
            <StatCard
              title="Статус на последното пускане"
              value={
                lastStatus ? <StatusBadge label={lastStatus.label} bg={lastStatus.bg} color={lastStatus.color} /> : '—'
              }
            />
            <StatCard title="Тече в момента" value={status?.running ? 'Да' : 'Не'} />
            <StatCard title="Следващо пускане" value={formatDate(status?.nextRunAt)} />
          </div>

          <Card style={{ marginBottom: 20 }}>
            <div style={{ fontSize: 14 }}>
              Рецептури, чакащи активиране: <strong>{statusQuery.data?.pendingInactiveRecipes ?? 0}</strong>
              {' · '}
              <Link to="/mes/bom">Към рецептурите в MES</Link>
            </div>
          </Card>

          <Card>
            <FormRow columns={2}>
              <FormField label="Адрес" required>
                <Input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://firma.barsy.bg" />
              </FormField>
              <FormField label="Идентификатор на обекта (bid)">
                <Input value={externalId} onChange={(e) => setExternalId(e.target.value)} />
              </FormField>
              <FormField label="Потребител" required>
                <Input value={username} onChange={(e) => setUsername(e.target.value)} />
              </FormField>
              <FormField label="Парола" required={!connection}>
                <Input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                />
                {connection ? (
                  <div style={{ fontSize: 12, color: '#6b7280', marginTop: 6 }}>
                    Празно поле означава „запази текущата парола“.
                  </div>
                ) : null}
              </FormField>
              <FormField label="Cron израз">
                <Input value={syncCron} onChange={(e) => setSyncCron(e.target.value)} />
              </FormField>
              <FormField label="Активна">
                <Select value={isActive ? 'yes' : 'no'} onChange={(e) => setIsActive(e.target.value === 'yes')}>
                  <option value="yes">Да</option>
                  <option value="no">Не</option>
                </Select>
              </FormField>
            </FormRow>

            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 6 }}>Потоци</div>
              {streams.map((stream, index) => (
                <div key={index} style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                  <Input
                    value={stream}
                    onChange={(e) =>
                      setStreams((prev) => prev.map((item, itemIndex) => (itemIndex === index ? e.target.value : item)))
                    }
                  />
                  <Button
                    variant="secondary"
                    onClick={() => setStreams((prev) => prev.filter((_, itemIndex) => itemIndex !== index))}
                    disabled={streams.length === 1}
                  >
                    Премахни
                  </Button>
                </div>
              ))}
              <Button variant="secondary" onClick={() => setStreams((prev) => [...prev, ''])}>
                Добави поток
              </Button>
            </div>

            {formError ? <div style={{ color: '#b91c1c', fontSize: 13, marginBottom: 12 }}>{formError}</div> : null}
            {formMessage ? <div style={{ color: '#166534', fontSize: 13, marginBottom: 12 }}>{formMessage}</div> : null}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Button onClick={onSave} disabled={saveConnection.isPending}>
                {saveConnection.isPending ? 'Запис...' : 'Запази'}
              </Button>
              <Button variant="secondary" onClick={onTest} disabled={!connection || testConnection.isPending}>
                {testConnection.isPending ? 'Проверка...' : 'Провери връзката'}
              </Button>
              <Button variant="secondary" onClick={onSync} disabled={!connection || syncConnection.isPending}>
                {syncConnection.isPending ? 'Синхронизация...' : 'Синхронизирай сега'}
              </Button>
            </div>

            {actionMessage ? (
              <div style={{ color: '#166534', fontSize: 13, marginTop: 12 }}>
                {actionMessage}
                {pollTimedOut ? (
                  <>
                    {' '}
                    <Link to="/integrations/runs">Към журнала</Link>
                  </>
                ) : null}
              </div>
            ) : null}
            {actionError ? <div style={{ color: '#b91c1c', fontSize: 13, marginTop: 12 }}>{actionError}</div> : null}
            {missingRights.length > 0 ? (
              <div style={{ marginTop: 12, padding: 12, background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: 8 }}>
                <div style={{ fontWeight: 700, marginBottom: 8 }}>Липсват права в Barsy</div>
                <div style={{ fontSize: 13, marginBottom: 8 }}>
                  Тези права трябва да бъдат добавени на потребителя в Barsy от техния администратор:
                </div>
                <ul style={{ margin: 0, paddingLeft: 18 }}>
                  {missingRights.map((right) => (
                    <li key={right}>{right}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </Card>
        </>
      )}
    </div>
  )
}
