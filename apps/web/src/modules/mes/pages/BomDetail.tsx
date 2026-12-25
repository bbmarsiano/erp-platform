import { useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { BackButton, Button, Card, FormField, Input, PageHeader } from '../../../components/ui'
import { canAccessModule } from '../../../lib/menuPermissions'
import { useAuthStore } from '../../../store/auth.store'
import { useStock } from '../../wms/hooks/useWms'
import { useActivateBom, useAddBomItem, useBom, useBomVersions, useBoms, useCloneBom } from '../hooks/useMes'

type BomVersion = {
  id: string
  version: string
  isActive: boolean
  componentCount: number
  createdAt: string
}

function formatDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('bg-BG')
}

export default function BomDetail() {
  const { productId = '' } = useParams()
  const bomQuery = useBom(productId)
  const versionsQuery = useBomVersions(productId)
  const allBoms = useBoms()
  const addItem = useAddBomItem()
  const cloneBom = useCloneBom()
  const activateBom = useActivateBom()
  const stock = useStock()
  const role = useAuthStore((s) => s.user?.role)
  const canWriteBom = canAccessModule(role, 'mes-bom-write')
  const products = Array.from(new Map(((stock.data ?? []) as Array<any>).map((r) => [r.product.id, r.product])).values())
  const [form, setForm] = useState({ componentId: '', quantity: 1, unit: '', note: '' })
  const [cloneSourceId, setCloneSourceId] = useState<string | null>(null)
  const [cloneVersion, setCloneVersion] = useState('')
  const [cloneError, setCloneError] = useState('')
  const [actionError, setActionError] = useState('')
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null)

  const bom = bomQuery.data as any
  const versions = (versionsQuery.data ?? []) as BomVersion[]
  const selectedVersion = versions.find((row) => row.id === selectedVersionId) ?? versions.find((row) => row.isActive) ?? null
  const selectedBom = useMemo(() => {
    if (!selectedVersion) return null
    if (bom?.id === selectedVersion.id) return bom
    return ((allBoms.data ?? []) as Array<any>).find((row) => row.id === selectedVersion.id) ?? null
  }, [allBoms.data, bom, selectedVersion])

  const productById = useMemo(() => {
    return new Map(products.map((p: any) => [p.id, p]))
  }, [products])

  const onAdd = async () => {
    if (!bom?.id || !form.componentId || !form.quantity) return
    setActionError('')
    try {
      await addItem.mutateAsync({
        id: bom.id,
        componentId: form.componentId,
        quantity: Number(form.quantity),
        unit: form.unit || undefined,
        note: form.note || undefined
      })
      setForm({ componentId: '', quantity: 1, unit: '', note: '' })
    } catch (error: any) {
      setActionError(error?.response?.data?.error ?? 'Грешка при добавяне на компонент')
    }
  }

  const onClone = async () => {
    if (!cloneSourceId || !cloneVersion.trim()) return
    setCloneError('')
    try {
      const cloned = await cloneBom.mutateAsync({ id: cloneSourceId, version: cloneVersion.trim() })
      setCloneSourceId(null)
      setCloneVersion('')
      setSelectedVersionId(cloned.id)
    } catch (error: any) {
      setCloneError(error?.response?.data?.error ?? 'Грешка при създаване на нова версия')
    }
  }

  const onActivate = async (version: BomVersion) => {
    const confirmed = window.confirm(
      `Текущата активна рецепта ще бъде деактивирана. Да активирам ли версия ${version.version}?`
    )
    if (!confirmed) return
    setActionError('')
    try {
      await activateBom.mutateAsync(version.id)
      setSelectedVersionId(version.id)
    } catch (error: any) {
      setActionError(error?.response?.data?.error ?? 'Грешка при активиране на версия')
    }
  }

  return (
    <div style={{ padding: '28px 32px', maxWidth: 1400 }}>
      <BackButton to="/mes/bom" />
      <PageHeader
        title={`Рецептура: ${bom?.product?.name ?? selectedBom?.product?.name ?? ''}`}
        subtitle={bom ? `Активна версия ${bom.version}` : 'Няма активна рецепта'}
      />

      {actionError ? (
        <div style={{ color: '#b91c1c', fontSize: 13, marginBottom: 12 }}>{actionError}</div>
      ) : null}

      <div style={{ marginTop: 14, background: '#fff', border: '1px solid #e5e7eb', borderRadius: 10, padding: 12 }}>
        <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 10 }}>Активна рецепта</div>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '1px solid #e5e7eb' }}>
              <th style={{ padding: 8 }}>Компонент</th>
              <th style={{ padding: 8 }}>Код</th>
              <th style={{ padding: 8 }}>Количество</th>
              <th style={{ padding: 8 }}>М.Е.</th>
              <th style={{ padding: 8 }}>Бележка</th>
            </tr>
          </thead>
          <tbody>
            {(bom?.items ?? []).map((i: any) => (
              <tr key={i.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                <td style={{ padding: 8 }}>{i.component?.name}</td>
                <td style={{ padding: 8, fontFamily: 'monospace' }}>{i.component?.code}</td>
                <td style={{ padding: 8 }}>{i.quantity}</td>
                <td style={{ padding: 8 }}>{i.unit ?? i.component?.unit ?? '—'}</td>
                <td style={{ padding: 8 }}>{i.note ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {canWriteBom ? (
          <div
            style={{
              marginTop: 12,
              display: 'flex',
              flexWrap: 'wrap',
              gap: 8,
              alignItems: 'flex-end',
              width: '100%',
              maxWidth: '100%',
              minWidth: 0
            }}
          >
            <select
              value={form.componentId}
              onChange={(e) => setForm({ ...form, componentId: e.target.value })}
              style={{ padding: 8, flex: '2 1 12rem', minWidth: 0, maxWidth: '100%', width: '100%', boxSizing: 'border-box' }}
            >
              <option value="">Изберете компонент</option>
              {products.map((p: any) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </select>
            <input
              type="number"
              value={form.quantity}
              onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })}
              style={{ padding: 8, flex: '1 1 6rem', minWidth: 0, maxWidth: '100%', width: '100%', boxSizing: 'border-box' }}
            />
            <input
              value={form.unit}
              onChange={(e) => setForm({ ...form, unit: e.target.value })}
              placeholder="М.Е."
              style={{ padding: 8, flex: '1 1 5rem', minWidth: 0, maxWidth: '100%', width: '100%', boxSizing: 'border-box' }}
            />
            <input
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              placeholder="Бележка"
              style={{ padding: 8, flex: '2 1 10rem', minWidth: 0, maxWidth: '100%', width: '100%', boxSizing: 'border-box' }}
            />
            <div style={{ flex: '0 0 auto', marginLeft: 'auto' }}>
              <Button onClick={onAdd} disabled={!bom?.id}>Добави компонент</Button>
            </div>
          </div>
        ) : null}
      </div>

      <Card style={{ marginTop: 20 }} padding={16}>
        <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 10 }}>Версии</div>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '1px solid #e5e7eb' }}>
              <th style={{ padding: 8 }}>Версия</th>
              <th style={{ padding: 8 }}>Статус</th>
              <th style={{ padding: 8 }}>Компоненти</th>
              <th style={{ padding: 8 }}>Създадена</th>
              <th style={{ padding: 8 }}>Действия</th>
            </tr>
          </thead>
          <tbody>
            {versions.map((version) => (
              <tr
                key={version.id}
                style={{
                  borderBottom: '1px solid #f3f4f6',
                  background: selectedVersion?.id === version.id ? '#f8fafc' : undefined
                }}
              >
                <td style={{ padding: 8 }}>{version.version}</td>
                <td style={{ padding: 8 }}>{version.isActive ? 'Активна' : 'Неактивна'}</td>
                <td style={{ padding: 8 }}>{version.componentCount}</td>
                <td style={{ padding: 8 }}>{formatDate(version.createdAt)}</td>
                <td style={{ padding: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <Button size="sm" variant="secondary" onClick={() => setSelectedVersionId(version.id)}>
                    Преглед
                  </Button>
                  {canWriteBom ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setCloneSourceId(version.id)
                        setCloneVersion('')
                        setCloneError('')
                      }}
                    >
                      Нова версия от тази
                    </Button>
                  ) : null}
                  {canWriteBom && !version.isActive ? (
                    <Button size="sm" onClick={() => onActivate(version)} disabled={activateBom.isPending}>
                      Активирай
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {selectedVersion ? (
        <Card style={{ marginTop: 20 }} padding={16}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 10 }}>
            Компоненти на версия {selectedVersion.version}
            {selectedVersion.isActive ? ' (активна)' : ''}
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid #e5e7eb' }}>
                <th style={{ padding: 8 }}>Компонент</th>
                <th style={{ padding: 8 }}>Код</th>
                <th style={{ padding: 8 }}>Количество</th>
                <th style={{ padding: 8 }}>М.Е.</th>
                <th style={{ padding: 8 }}>Бележка</th>
              </tr>
            </thead>
            <tbody>
              {(selectedBom?.items ?? []).map((i: any) => {
                const component = i.component ?? productById.get(i.componentId)
                return (
                  <tr key={i.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                    <td style={{ padding: 8 }}>{component?.name ?? i.componentId}</td>
                    <td style={{ padding: 8, fontFamily: 'monospace' }}>{component?.code ?? '—'}</td>
                    <td style={{ padding: 8 }}>{i.quantity}</td>
                    <td style={{ padding: 8 }}>{i.unit ?? component?.unit ?? '—'}</td>
                    <td style={{ padding: 8 }}>{i.note ?? '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Card>
      ) : null}

      {cloneSourceId && canWriteBom ? (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 40
          }}
        >
          <Card style={{ width: 420 }}>
            <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 12 }}>Нова версия от тази</div>
            <FormField label="Номер на версия" required>
              <Input value={cloneVersion} onChange={(e) => setCloneVersion(e.target.value)} placeholder="напр. 2.0" />
            </FormField>
            {cloneError ? (
              <div style={{ color: '#b91c1c', fontSize: 13, marginTop: 10 }}>{cloneError}</div>
            ) : null}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 16 }}>
              <Button
                variant="secondary"
                onClick={() => {
                  setCloneSourceId(null)
                  setCloneError('')
                }}
              >
                Отказ
              </Button>
              <Button onClick={onClone} disabled={cloneBom.isPending || !cloneVersion.trim()}>
                {cloneBom.isPending ? 'Запис...' : 'Създай версия'}
              </Button>
            </div>
          </Card>
        </div>
      ) : null}
    </div>
  )
}
