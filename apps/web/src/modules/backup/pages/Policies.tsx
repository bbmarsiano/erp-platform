import { useCallback, useEffect, useState } from 'react'
import { Loader } from 'lucide-react'
import { Button, Card, FormField, FormRow, Input, PageHeader, Select, StatusBadge } from '../../../components/ui'
import { useToastStore } from '../../../store/toast.store'
import {
  useBackupPolicies,
  useCreateBackupPolicy,
  useRunPolicy,
  useUpdateBackupPolicy
} from '../hooks/useBackup'
import {
  backupTableRowStyle,
  backupTableTdStyle,
  backupTableThStyle,
  cronLabel
} from '../backupUi'

const PATH_HINT_ABSOLUTE =
  'Пътят трябва да е абсолютен (да започва с /). Празно поле — системна директория по подразбиране.'
const INVALID_SCHEDULE_MESSAGE = 'Невалиден график. Проверете cron израза.'
const STOP_CONFIRM_MS = 10000
const STOP_CONFIRM_MESSAGE =
  'Политиката ще спре и няма да се правят автоматични архиви, докато не я включите отново.'

type PolicyFormState = {
  name: string
  schedule: string
  retentionDays: number
  targetType: 'LOCAL' | 'NETWORK' | 'S3'
  targetPath: string
  isEncrypted: boolean
}

type BackupPolicyRow = {
  id: string
  name: string
  schedule: string
  retentionDays: number
  targetType: 'LOCAL' | 'NETWORK' | 'S3'
  targetPath: string | null
  isEncrypted: boolean
  isActive: boolean
}

const emptyForm = (): PolicyFormState => ({
  name: '',
  schedule: '0 2 * * *',
  retentionDays: 30,
  targetType: 'LOCAL',
  targetPath: '',
  isEncrypted: true
})

function readApiError(err: unknown): { status?: number; code?: string; message?: string } {
  const apiErr = err as { response?: { status?: number; data?: { error?: string; code?: string } } }
  return {
    status: apiErr?.response?.status,
    code: apiErr?.response?.data?.code,
    message: apiErr?.response?.data?.error
  }
}

export default function Policies() {
  const policies = useBackupPolicies()
  const createPolicy = useCreateBackupPolicy()
  const updatePolicy = useUpdateBackupPolicy()
  const runPolicy = useRunPolicy()
  const showToast = useToastStore((s) => s.show)
  const [showForm, setShowForm] = useState(false)
  const [editingPolicyId, setEditingPolicyId] = useState<string | null>(null)
  const [runningPolicyId, setRunningPolicyId] = useState<string | null>(null)
  const [togglingPolicyId, setTogglingPolicyId] = useState<string | null>(null)
  const [confirmingStopId, setConfirmingStopId] = useState<string | null>(null)
  const [disabledPolicyIds, setDisabledPolicyIds] = useState<Set<string>>(new Set())
  const [pathError, setPathError] = useState<string | null>(null)
  const [scheduleError, setScheduleError] = useState<string | null>(null)
  const [form, setForm] = useState<PolicyFormState>(emptyForm)

  const resetForm = () => {
    setShowForm(false)
    setEditingPolicyId(null)
    setPathError(null)
    setScheduleError(null)
    setForm(emptyForm())
  }

  const applySaveError = (err: unknown, fallback: string) => {
    const apiError = readApiError(err)
    if (apiError.status === 400 && apiError.code === 'BACKUP_SCHEDULE_INVALID') {
      setScheduleError(apiError.message?.trim() || INVALID_SCHEDULE_MESSAGE)
      setPathError(null)
      return
    }
    if (apiError.status === 400 && apiError.message) {
      setPathError(apiError.message)
      setScheduleError(null)
      return
    }
    showToast(apiError.message ?? fallback, 'error')
  }

  const onSave = async () => {
    if (!form.name || !form.schedule) return
    setPathError(null)
    setScheduleError(null)
    try {
      if (editingPolicyId) {
        await updatePolicy.mutateAsync({ id: editingPolicyId, ...form })
      } else {
        await createPolicy.mutateAsync(form)
      }
    } catch (err: unknown) {
      applySaveError(err, editingPolicyId ? 'Грешка при запис на политиката' : 'Грешка при създаване на политика')
      return
    }
    resetForm()
  }

  const startEdit = (policy: BackupPolicyRow) => {
    setShowForm(true)
    setEditingPolicyId(policy.id)
    setPathError(null)
    setScheduleError(null)
    setForm({
      name: policy.name,
      schedule: policy.schedule,
      retentionDays: policy.retentionDays,
      targetType: policy.targetType,
      targetPath: policy.targetPath ?? '',
      isEncrypted: policy.isEncrypted
    })
  }

  useEffect(() => {
    if (!confirmingStopId) return
    const timer = window.setTimeout(() => setConfirmingStopId(null), STOP_CONFIRM_MS)
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest('[data-stop-confirm]')) return
      setConfirmingStopId(null)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('mousedown', onPointerDown)
    }
  }, [confirmingStopId])

  const handleToggleActive = useCallback(
    async (policy: BackupPolicyRow) => {
      setConfirmingStopId(null)
      setTogglingPolicyId(policy.id)
      try {
        await updatePolicy.mutateAsync({
          id: policy.id,
          name: policy.name,
          schedule: policy.schedule,
          retentionDays: policy.retentionDays,
          targetType: policy.targetType,
          targetPath: policy.targetPath ?? '',
          isEncrypted: policy.isEncrypted,
          isActive: !policy.isActive
        })
        showToast(policy.isActive ? 'Политиката е спряна' : 'Политиката е включена', 'success')
      } catch (err: unknown) {
        const apiError = readApiError(err)
        showToast(apiError.message ?? 'Грешка при смяна на състоянието на политиката', 'error')
      } finally {
        setTogglingPolicyId(null)
      }
    },
    [showToast, updatePolicy]
  )

  const handleStopClick = (policy: BackupPolicyRow) => {
    if (!policy.isActive) {
      void handleToggleActive(policy)
      return
    }
    if (confirmingStopId !== policy.id) {
      setConfirmingStopId(policy.id)
      return
    }
    void handleToggleActive(policy)
  }

  const handleRunPolicy = useCallback(
    async (policyId: string) => {
      setRunningPolicyId(policyId)
      try {
        await runPolicy.mutateAsync(policyId)
        showToast('Архивирането е стартирано успешно', 'success')
        setDisabledPolicyIds((prev) => new Set(prev).add(policyId))
        setTimeout(() => {
          setDisabledPolicyIds((prev) => {
            const next = new Set(prev)
            next.delete(policyId)
            return next
          })
        }, 5000)
      } catch (err: unknown) {
        const apiErr = err as { response?: { data?: { error?: string } } }
        showToast(apiErr?.response?.data?.error ?? 'Грешка при стартиране на архивиране', 'error')
      } finally {
        setRunningPolicyId(null)
      }
    },
    [runPolicy, showToast]
  )

  const rows = (policies.data ?? []) as BackupPolicyRow[]
  const saving = createPolicy.isPending || updatePolicy.isPending

  return (
    <div style={{ padding: '28px 32px', maxWidth: 1400 }}>
      <style>{`@keyframes dflow-spin { to { transform: rotate(360deg); } }`}</style>
      <PageHeader
        title="Политики"
        subtitle="Управление на политики за архивиране"
        help={{
          title: 'Политики за архивиране',
          content:
            'Политиката определя кога автоматично да се архивират данните. Препоръчва се дневно архивиране за защита от загуба на данни.'
        }}
        action={!showForm ? <Button onClick={() => setShowForm(true)}>Нова политика</Button> : undefined}
      />

      {showForm ? (
        <Card style={{ marginBottom: 20 }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: '#0f172a', marginBottom: 16 }}>
            {editingPolicyId ? `Редакция на политика „${form.name}“` : 'Нова политика'}
          </div>
          <FormRow columns={3}>
            <FormField label="Наименование" required>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Дневно архивиране"
              />
            </FormField>
            <FormField label="График (cron)" required>
              <Input
                value={form.schedule}
                onChange={(e) => {
                  setForm({ ...form, schedule: e.target.value })
                  if (scheduleError) setScheduleError(null)
                }}
                placeholder="0 2 * * *"
              />
              {scheduleError ? (
                <div style={{ marginTop: 6, fontSize: 12, color: '#dc2626', fontWeight: 500 }}>{scheduleError}</div>
              ) : null}
            </FormField>
            <FormField label="Задържане (дни)" required>
              <Input
                type="number"
                value={form.retentionDays}
                onChange={(e) => setForm({ ...form, retentionDays: Number(e.target.value) })}
                min={1}
              />
            </FormField>
          </FormRow>
          <FormRow columns={3}>
            <FormField label="Цел" required>
              <Select
                value={form.targetType}
                onChange={(e) => {
                  const targetType = e.target.value as 'LOCAL' | 'S3'
                  setForm({ ...form, targetType })
                  if (targetType !== 'LOCAL') setPathError(null)
                }}
              >
                <option value="LOCAL">LOCAL</option>
                <option value="S3">S3</option>
              </Select>
            </FormField>
            <FormField label="Път">
              <Input
                value={form.targetPath}
                onChange={(e) => {
                  setForm({ ...form, targetPath: e.target.value })
                  if (pathError && e.target.value.trim()) setPathError(null)
                }}
                placeholder="/opt/dflow-erp/backups/dflow"
              />
              {pathError ? (
                <div style={{ marginTop: 6, fontSize: 12, color: '#dc2626', fontWeight: 500 }}>{pathError}</div>
              ) : form.targetType === 'LOCAL' && form.targetPath.trim() ? (
                <div style={{ marginTop: 6, fontSize: 12, color: '#6b7280' }}>{PATH_HINT_ABSOLUTE}</div>
              ) : null}
            </FormField>
            <FormField label="Криптиране">
              <Select
                value={form.isEncrypted ? 'yes' : 'no'}
                onChange={(e) => setForm({ ...form, isEncrypted: e.target.value === 'yes' })}
              >
                <option value="yes">Да</option>
                <option value="no">Не</option>
              </Select>
            </FormField>
          </FormRow>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <Button variant="secondary" onClick={resetForm}>
              Отказ
            </Button>
            <Button onClick={onSave} disabled={saving}>
              {saving ? 'Запис...' : editingPolicyId ? 'Запази' : 'Създай'}
            </Button>
          </div>
        </Card>
      ) : null}

      <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid #e5e7eb', background: '#f9fafb' }}>
              <th style={backupTableThStyle}>Наименование</th>
              <th style={backupTableThStyle}>График</th>
              <th style={backupTableThStyle}>Задържане (дни)</th>
              <th style={backupTableThStyle}>Цел</th>
              <th style={backupTableThStyle}>Криптиране</th>
              <th style={backupTableThStyle}>Статус</th>
              <th style={backupTableThStyle}>Действия</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ ...backupTableTdStyle, color: '#6b7280', textAlign: 'center' }}>
                  Няма политики
                </td>
              </tr>
            ) : (
              rows.map((p) => {
                const isRunning = runningPolicyId === p.id
                const isDisabled = disabledPolicyIds.has(p.id) || isRunning
                const isToggling = togglingPolicyId === p.id
                const isConfirmingStop = confirmingStopId === p.id
                return (
                  <tr
                    key={p.id}
                    style={{
                      ...backupTableRowStyle,
                      background: p.isActive ? 'transparent' : '#f3f4f6',
                      opacity: p.isActive ? 1 : 0.78
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = p.isActive ? '#f9fafb' : '#e5e7eb'
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = p.isActive ? 'transparent' : '#f3f4f6'
                    }}
                  >
                    <td style={{ ...backupTableTdStyle, fontWeight: 700, color: p.isActive ? '#0f172a' : '#6b7280' }}>
                      {p.name}
                    </td>
                    <td style={backupTableTdStyle}>{cronLabel(p.schedule)}</td>
                    <td style={backupTableTdStyle}>{p.retentionDays}</td>
                    <td style={backupTableTdStyle}>{p.targetType}</td>
                    <td style={backupTableTdStyle}>{p.isEncrypted ? 'Да' : 'Не'}</td>
                    <td style={backupTableTdStyle}>
                      <StatusBadge
                        label={p.isActive ? 'Активна' : 'Спряна'}
                        bg={p.isActive ? '#dcfce7' : '#fee2e2'}
                        color={p.isActive ? '#166534' : '#991b1b'}
                      />
                    </td>
                    <td style={backupTableTdStyle}>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => handleRunPolicy(p.id)}
                          disabled={isDisabled}
                          icon={
                            isRunning ? (
                              <Loader size={14} style={{ animation: 'dflow-spin 1s linear infinite' }} />
                            ) : undefined
                          }
                        >
                          {isRunning ? 'Стартиране...' : 'Стартирай сега'}
                        </Button>
                        <Button variant="secondary" size="sm" onClick={() => startEdit(p)}>
                          Редактирай
                        </Button>
                        <span data-stop-confirm={isConfirmingStop ? 'true' : undefined}>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => handleStopClick(p)}
                            disabled={isToggling}
                          >
                            {isToggling
                              ? 'Запис...'
                              : isConfirmingStop
                                ? 'Потвърди спиране'
                                : p.isActive
                                  ? 'Спри'
                                  : 'Включи'}
                          </Button>
                        </span>
                      </div>
                      {isConfirmingStop ? (
                        <div
                          data-stop-confirm="true"
                          style={{ marginTop: 8, fontSize: 12, color: '#991b1b', maxWidth: 280 }}
                        >
                          {STOP_CONFIRM_MESSAGE}
                        </div>
                      ) : null}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
