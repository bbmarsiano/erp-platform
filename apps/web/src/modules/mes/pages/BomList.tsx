import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, Card, FormField, FormRow, Input, PageHeader, Select } from '../../../components/ui'
import { canAccessModule } from '../../../lib/menuPermissions'
import { useAuthStore } from '../../../store/auth.store'
import { useStock } from '../../wms/hooks/useWms'
import { useBoms, useCreateBom } from '../hooks/useMes'

type BomRow = {
  id: string
  productId: string
  version: string
  isActive: boolean
  items?: Array<unknown>
  product?: { name?: string; code?: string }
}

export default function BomList() {
  const boms = useBoms()
  const createBom = useCreateBom()
  const stock = useStock()
  const role = useAuthStore((s) => s.user?.role)
  const canWriteBom = canAccessModule(role, 'mes-bom-write')
  const [showForm, setShowForm] = useState(false)
  const [productId, setProductId] = useState('')
  const [version, setVersion] = useState('')
  const [formError, setFormError] = useState('')
  const products = Array.from(new Map(((stock.data ?? []) as Array<any>).map((r) => [r.product.id, r.product])).values())

  const rows = useMemo(() => {
    const grouped = new Map<
      string,
      { productId: string; product?: BomRow['product']; activeVersion: string; versionCount: number; componentCount: number }
    >()
    for (const bom of (boms.data ?? []) as BomRow[]) {
      const current = grouped.get(bom.productId) ?? {
        productId: bom.productId,
        product: bom.product,
        activeVersion: '—',
        versionCount: 0,
        componentCount: 0
      }
      current.versionCount += 1
      current.product = bom.product ?? current.product
      if (bom.isActive) {
        current.activeVersion = bom.version
        current.componentCount = bom.items?.length ?? 0
      }
      grouped.set(bom.productId, current)
    }
    return Array.from(grouped.values())
  }, [boms.data])

  const onCreate = async () => {
    if (!productId || !version.trim()) return
    setFormError('')
    try {
      await createBom.mutateAsync({ productId, version: version.trim() })
      setProductId('')
      setVersion('')
      setShowForm(false)
    } catch (error: any) {
      setFormError(error?.response?.data?.error ?? 'Грешка при създаване на рецептура')
    }
  }

  return (
    <div style={{ padding: '28px 32px', maxWidth: 1400 }}>
      <PageHeader
        title="Рецептури (BOM)"
        subtitle="Управление на рецептури за производство"
        help={{
          title: 'Рецептури (BOM)',
          content:
            'Рецептурата описва от какви суровини и в какви количества се произвежда даден продукт. Един продукт може да има няколко версии; активна е само една. Кликнете на рецептура, за да видите компонентите и версиите.'
        }}
        action={
          canWriteBom && !showForm ? <Button onClick={() => setShowForm(true)}>Нова рецептура</Button> : undefined
        }
      />

      {showForm && canWriteBom ? (
        <Card style={{ marginBottom: 20 }}>
          <FormRow columns={2}>
            <FormField label="Продукт" required>
              <Select value={productId} onChange={(e) => setProductId(e.target.value)}>
                <option value="">Изберете продукт</option>
                {products.map((p: any) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Версия" required>
              <Input value={version} onChange={(e) => setVersion(e.target.value)} placeholder="напр. 1.0" />
            </FormField>
          </FormRow>
          {formError ? (
            <div style={{ color: '#b91c1c', fontSize: 13, marginBottom: 12 }}>{formError}</div>
          ) : null}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <Button
              variant="secondary"
              onClick={() => {
                setShowForm(false)
                setFormError('')
              }}
            >
              Отказ
            </Button>
            <Button onClick={onCreate} disabled={createBom.isPending || !productId || !version.trim()}>
              {createBom.isPending ? 'Запис...' : 'Създай'}
            </Button>
          </div>
        </Card>
      ) : null}

      <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '1px solid #e5e7eb', background: '#f8fafc' }}>
              <th style={{ padding: '11px 16px', fontSize: 12, fontWeight: 600, color: '#6b7280' }}>Продукт</th>
              <th style={{ padding: '11px 16px', fontSize: 12, fontWeight: 600, color: '#6b7280' }}>Код</th>
              <th style={{ padding: '11px 16px', fontSize: 12, fontWeight: 600, color: '#6b7280' }}>Активна версия</th>
              <th style={{ padding: '11px 16px', fontSize: 12, fontWeight: 600, color: '#6b7280' }}>Брой версии</th>
              <th style={{ padding: '11px 16px', fontSize: 12, fontWeight: 600, color: '#6b7280' }}>Брой компоненти</th>
              <th style={{ padding: '11px 16px', fontSize: 12, fontWeight: 600, color: '#6b7280' }}>Действия</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.productId} style={{ borderBottom: '1px solid #f3f4f6' }}>
                <td style={{ padding: '12px 16px', fontSize: 13 }}>{row.product?.name}</td>
                <td style={{ padding: '12px 16px', fontFamily: 'monospace', fontSize: 13 }}>{row.product?.code}</td>
                <td style={{ padding: '12px 16px', fontSize: 13 }}>{row.activeVersion}</td>
                <td style={{ padding: '12px 16px', fontSize: 13 }}>{row.versionCount}</td>
                <td style={{ padding: '12px 16px', fontSize: 13 }}>{row.componentCount}</td>
                <td style={{ padding: '12px 16px', fontSize: 13 }}>
                  <Button as={Link} to={`/mes/bom/${row.productId}`} variant="secondary" size="sm">
                    Преглед
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
