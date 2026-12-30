import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Warehouse, Truck, Factory, ShoppingCart, HardDrive, Landmark, Plug, X } from 'lucide-react'
import { useAuthStore } from '../store/auth.store'
import { api } from '../lib/api'
import { formatCurrency } from '../lib/currency'
import {
  isIntegrationsModuleEnabledForTenant,
  isModuleEnabledForTenant,
  shouldFetchDashboardPosRegisters
} from '../lib/tenantModules'
import { canAccessModule } from '../lib/menuPermissions'
import { runStatusMap } from '../modules/integrations/integrationsUi'
import { HelpTooltip } from '../components/ui'

interface DashboardStats {
  wms: { warehouses: number; stockItems: number; draftReceipts: number; lowStock: number }
  scm: { suppliers: number; pendingOrders: number; openOrders: number }
  mes: { activeBoms: number; inProgressOrders: number; completedThisWeek: number }
  pos: { todaySales: number; todayRevenue: number; registers: number }
  finance: {
    outInvoices: number
    monthRevenue: number
    openReceivables: number
    openPayables: number
  }
  backup: { activePolicies: number; lastBackup: string | null; failedThisWeek: number }
  integrations: {
    lastSuccessAt: string | null
    lastRunStatus: string | null
    pendingInactiveRecipes: number
  }
  unavailable: {
    wms: boolean
    scm: boolean
    mes: boolean
    pos: boolean
    finance: boolean
    backup: boolean
    integrations: boolean
  }
}

const moduleIcons: Record<string, React.ReactNode> = {
  wms: <Warehouse size={20} color="white" />,
  scm: <Truck size={20} color="white" />,
  mes: <Factory size={20} color="white" />,
  pos: <ShoppingCart size={20} color="white" />,
  finance: <Landmark size={20} color="white" />,
  backup: <HardDrive size={20} color="white" />,
  integrations: <Plug size={20} color="white" />
}

const moduleColors: Record<string, { gradient: string; accent: string; text: string }> = {
  wms: { gradient: 'linear-gradient(135deg,#667eea,#764ba2)', accent: '#667eea', text: '#4f46e5' },
  scm: { gradient: 'linear-gradient(135deg,#11998e,#38ef7d)', accent: '#11998e', text: '#059669' },
  mes: { gradient: 'linear-gradient(135deg,#f093fb,#f5576c)', accent: '#f5576c', text: '#dc2626' },
  pos: { gradient: 'linear-gradient(135deg,#4facfe,#00f2fe)', accent: '#4facfe', text: '#0284c7' },
  finance: { gradient: 'linear-gradient(135deg,#fbbf24,#f59e0b)', accent: '#f59e0b', text: '#b45309' },
  backup: { gradient: 'linear-gradient(135deg,#43e97b,#38f9d7)', accent: '#38f9d7', text: '#0d9488' },
  integrations: { gradient: 'linear-gradient(135deg,#a78bfa,#7c3aed)', accent: '#7c3aed', text: '#6d28d9' }
}

export default function Dashboard() {
  const user = useAuthStore((s) => s.user)
  const licensedFeatures = useAuthStore((s) => s.licensedFeatures)
  const enabledModules = useAuthStore((s) => s.enabledModules)
  const navigate = useNavigate()
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [showWelcome, setShowWelcome] = useState(() => !localStorage.getItem('dflow_welcome_dismissed'))

  const isModuleLicensed = (moduleId: string): boolean => {
    const featureMap: Record<string, string> = {
      wms: 'module:wms',
      scm: 'module:scm',
      mes: 'module:mes',
      pos: 'module:pos',
      finance: 'module:finance',
      backup: 'module:backup',
      integrations: 'module:integrations'
    }
    const featureKey = featureMap[moduleId]
    if (!featureKey) return true
    if (!licensedFeatures || licensedFeatures.length === 0) return true
    return licensedFeatures.includes(featureKey)
  }

  const dismissWelcome = () => {
    localStorage.setItem('dflow_welcome_dismissed', '1')
    setShowWelcome(false)
  }

  useEffect(() => {
    const style = document.createElement('style')
    style.textContent = `
      @keyframes fadeInUp {
        from { opacity: 0; transform: translateY(16px); }
        to   { opacity: 1; transform: translateY(0); }
      }
      @keyframes pulse-dot {
        0%, 100% { opacity: 1; }
        50% { opacity: 0.4; }
      }
      .module-card {
        animation: fadeInUp 0.4s ease both;
        cursor: pointer;
        background: white;
        border-radius: 14px;
        padding: 22px;
        border: 1px solid #e5e7eb;
        transition: transform 0.18s cubic-bezier(0.4,0,0.2,1),
                    box-shadow 0.18s cubic-bezier(0.4,0,0.2,1);
        position: relative;
        overflow: hidden;
      }
      .module-card:hover {
        transform: translateY(-3px);
        box-shadow: 0 12px 32px rgba(0,0,0,0.08);
      }
      .stat-chip {
        border-radius: 10px;
        padding: 10px 12px;
        transition: transform 0.15s;
      }
      .stat-chip:hover { transform: scale(1.02); }
    `
    document.head.appendChild(style)
    return () => {
      document.head.removeChild(style)
    }
  }, [])

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const financeEnabled =
          isModuleLicensed('finance') && isModuleEnabledForTenant({ enabledModules }, 'finance')
        const posEnabled = shouldFetchDashboardPosRegisters({ licensedFeatures, enabledModules })
        const backupEnabled =
          isModuleLicensed('backup') && isModuleEnabledForTenant({ enabledModules }, 'backup')
        const integrationsEnabled =
          isModuleLicensed('integrations') &&
          isIntegrationsModuleEnabledForTenant({ enabledModules }) &&
          canAccessModule(user?.role, 'integrations')
        const now = new Date()
        const year = now.getFullYear()
        const month = now.getMonth() + 1

        const [
          wmsWh,
          wmsStock,
          wmsReceipts,
          wmsLow,
          scmSup,
          scmOrders,
          mesBom,
          mesOrders,
          posReg,
          backupPol,
          backupJobs,
          financeOutInvoices,
          financeIncome,
          financeReceivables,
          financePayables
        ] = await Promise.allSettled([
          api.get('/api/wms/warehouses'),
          api.get('/api/wms/stock'),
          api.get('/api/wms/receipts'),
          api.get('/api/wms/reports/low-stock'),
          api.get('/api/scm/suppliers'),
          api.get('/api/scm/orders'),
          api.get('/api/mes/bom'),
          api.get('/api/mes/orders'),
          posEnabled ? api.get('/api/pos/registers') : Promise.resolve({ data: { data: [] } }),
          backupEnabled ? api.get('/api/backup/policies') : Promise.resolve({ data: { data: [] } }),
          backupEnabled ? api.get('/api/backup/jobs') : Promise.resolve({ data: { data: [] } }),
          ...(financeEnabled
            ? [
                api.get('/api/finance/invoices', { params: { docType: 'INVOICE_OUT' } }),
                api.get('/api/finance/reports/income-statement', { params: { year, month } }),
                api.get('/api/finance/receivables'),
                api.get('/api/finance/payables')
              ]
            : [])
        ])

        const integrationsStatus = integrationsEnabled
          ? await api.get('/api/integrations/status').catch(() => null)
          : null

        const fulfilled = (r: PromiseSettledResult<unknown> | undefined) => r?.status === 'fulfilled'
        const get = (r: PromiseSettledResult<{ data: { data: unknown } }>) =>
          r.status === 'fulfilled' ? (r.value.data.data as unknown[]) : []

        const receipts = get(wmsReceipts) as Array<{ status: string }>
        const orders = get(scmOrders) as Array<{ status: string }>
        const mesOrdersData = get(mesOrders) as Array<{ status: string; actualEnd?: string }>
        const stock = get(wmsStock) as Array<{ quantity: number }>
        const suppliers = get(scmSup) as Array<{ isActive: boolean }>
        const boms = get(mesBom) as Array<{ isActive: boolean }>
        const policies = get(backupPol) as Array<{ isActive: boolean }>
        const jobs = get(backupJobs) as Array<{ status: string; createdAt: string }>
        const weekStart = new Date()
        weekStart.setDate(weekStart.getDate() - 7)
        const lastCompleted = jobs
          .filter((job) => job.status === 'COMPLETED' || job.status === 'VERIFIED')
          .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))[0]

        const receivables = financeEnabled ? (get(financeReceivables) as Array<{ status: string }>) : []
        const payables = financeEnabled ? (get(financePayables) as Array<{ status: string }>) : []
        const incomeData =
          financeEnabled && financeIncome.status === 'fulfilled'
            ? (financeIncome.value.data.data as { revenueTotal?: number })
            : null
        const integrationsData = integrationsStatus
          ? (integrationsStatus.data.data as {
              connections?: Array<{ lastSuccessAt?: string | null; lastRunStatus?: string | null }>
              pendingInactiveRecipes?: number
            })
          : null
        const firstConnection = integrationsData?.connections?.[0]

        setStats({
          wms: {
            warehouses: get(wmsWh).length,
            stockItems: stock.filter((s) => s.quantity > 0).length,
            draftReceipts: receipts.filter((r) => r.status === 'DRAFT').length,
            lowStock: get(wmsLow).length
          },
          scm: {
            suppliers: suppliers.filter((s) => s.isActive).length,
            pendingOrders: orders.filter((o) => o.status === 'SENT').length,
            openOrders: orders.filter((o) => !['RECEIVED', 'CANCELLED'].includes(o.status)).length
          },
          mes: {
            activeBoms: boms.filter((b) => b.isActive).length,
            inProgressOrders: mesOrdersData.filter((o) => o.status === 'IN_PROGRESS').length,
            completedThisWeek: mesOrdersData.filter((o) => {
              if (o.status !== 'COMPLETED') return false
              const weekAgo = new Date()
              weekAgo.setDate(weekAgo.getDate() - 7)
              return o.actualEnd ? new Date(o.actualEnd) > weekAgo : false
            }).length
          },
          pos: {
            registers: get(posReg).length,
            todaySales: 0,
            todayRevenue: 0
          },
          finance: {
            outInvoices: financeEnabled ? get(financeOutInvoices).length : 0,
            monthRevenue: incomeData?.revenueTotal ?? 0,
            openReceivables: receivables.filter((r) => ['OPEN', 'PARTIALLY_PAID'].includes(r.status)).length,
            openPayables: payables.filter((p) => ['OPEN', 'PARTIALLY_PAID'].includes(p.status)).length
          },
          backup: {
            activePolicies: policies.filter((p) => p.isActive).length,
            lastBackup: lastCompleted ? new Date(lastCompleted.createdAt).toLocaleString('bg-BG') : null,
            failedThisWeek: jobs.filter((job) => job.status === 'FAILED' && new Date(job.createdAt) >= weekStart)
              .length
          },
          integrations: {
            lastSuccessAt: firstConnection?.lastSuccessAt ?? null,
            lastRunStatus: firstConnection?.lastRunStatus ?? null,
            pendingInactiveRecipes: integrationsData?.pendingInactiveRecipes ?? 0
          },
          unavailable: {
            wms: ![wmsWh, wmsStock, wmsReceipts, wmsLow].every(fulfilled),
            scm: ![scmSup, scmOrders].every(fulfilled),
            mes: ![mesBom, mesOrders].every(fulfilled),
            pos: posEnabled && !fulfilled(posReg),
            finance:
              financeEnabled &&
              ![financeOutInvoices, financeIncome, financeReceivables, financePayables].every(fulfilled),
            backup: backupEnabled && ![backupPol, backupJobs].every(fulfilled),
            integrations: integrationsEnabled && integrationsStatus === null
          }
        })
      } finally {
        setLoading(false)
      }
    }
    void fetchStats()
  }, [enabledModules, licensedFeatures, user?.role])

  const modules = [
    {
      id: 'wms',
      name: 'Складово стопанство',
      path: '/wms',
      stats: stats && !stats.unavailable.wms
        ? [
            { label: 'Складове', value: stats.wms.warehouses },
            { label: 'Артикули в наличност', value: stats.wms.stockItems },
            { label: 'Чернови приходни', value: stats.wms.draftReceipts },
            { label: 'Под минимум', value: stats.wms.lowStock, alert: stats.wms.lowStock > 0 }
          ]
        : []
    },
    {
      id: 'scm',
      name: 'Верига на доставките',
      path: '/scm',
      stats: stats && !stats.unavailable.scm
        ? [
            { label: 'Доставчици', value: stats.scm.suppliers },
            {
              label: 'Поръчки в изчакване',
              value: stats.scm.pendingOrders,
              alert: stats.scm.pendingOrders > 0
            },
            { label: 'Незатворени поръчки', value: stats.scm.openOrders }
          ]
        : []
    },
    {
      id: 'mes',
      name: 'Производство',
      path: '/mes',
      stats: stats && !stats.unavailable.mes
        ? [
            { label: 'Активни рецептури', value: stats.mes.activeBoms },
            { label: 'В изпълнение', value: stats.mes.inProgressOrders },
            { label: 'Завършени тази седмица', value: stats.mes.completedThisWeek }
          ]
        : []
    },
    {
      id: 'pos',
      name: 'Точка на продажба',
      path: '/pos',
      stats: stats && !stats.unavailable.pos
        ? [
            { label: 'Каси', value: stats.pos.registers },
            { label: 'Продажби днес', value: stats.pos.todaySales },
            { label: 'Приход днес', value: formatCurrency(stats.pos.todayRevenue) }
          ]
        : []
    },
    {
      id: 'finance',
      name: 'Финанси',
      path: '/finance',
      stats: stats && !stats.unavailable.finance
        ? [
            { label: 'Изходящи фактури', value: stats.finance.outInvoices },
            { label: 'Приходи (текущ месец)', value: formatCurrency(stats.finance.monthRevenue) },
            {
              label: 'Неплатени вземания',
              value: stats.finance.openReceivables,
              alert: stats.finance.openReceivables > 0
            },
            {
              label: 'Неплатени задължения',
              value: stats.finance.openPayables,
              alert: stats.finance.openPayables > 0
            }
          ]
        : []
    },
    {
      id: 'backup',
      name: 'Архивиране',
      path: '/backup',
      stats: stats && !stats.unavailable.backup
        ? [
            { label: 'Активни политики', value: stats.backup.activePolicies },
            { label: 'Последно архивиране', value: stats.backup.lastBackup ?? 'Няма' },
            {
              label: 'Грешки тази седмица',
              value: stats.backup.failedThisWeek,
              alert: stats.backup.failedThisWeek > 0
            }
          ]
        : []
    },
    {
      id: 'integrations',
      name: 'Интеграции',
      path: canAccessModule(user?.role, 'integrations-settings') ? '/integrations' : '/integrations/runs',
      stats: stats && !stats.unavailable.integrations
        ? [
            {
              label: 'Последна успешна синхронизация',
              value: stats.integrations.lastSuccessAt
                ? new Date(stats.integrations.lastSuccessAt).toLocaleString('bg-BG')
                : 'Няма'
            },
            {
              label: 'Статус на последното пускане',
              value: stats.integrations.lastRunStatus
                ? runStatusMap[stats.integrations.lastRunStatus]?.label ?? stats.integrations.lastRunStatus
                : 'Няма',
              alert: stats.integrations.lastRunStatus === 'FAILED'
            },
            {
              label: 'Рецептури, чакащи активиране',
              value: stats.integrations.pendingInactiveRecipes,
              alert: stats.integrations.pendingInactiveRecipes > 0
            }
          ]
        : []
    }
  ]

  const visibleModules = modules.filter(
    (mod) =>
      isModuleLicensed(mod.id) &&
      (mod.id !== 'finance' || isModuleEnabledForTenant({ enabledModules }, 'finance')) &&
      (mod.id !== 'integrations' ||
        (isIntegrationsModuleEnabledForTenant({ enabledModules }) &&
          canAccessModule(user?.role, 'integrations')))
  )

  const greeting = () => {
    const h = new Date().getHours()
    if (h < 12) return 'Добро утро'
    if (h < 18) return 'Добърден'
    return 'Добър вечер'
  }

  return (
    <div>
      {showWelcome && (
        <div
          style={{
            background: 'linear-gradient(135deg, #f5f3ff, #ede9fe)',
            border: '1px solid #ddd6fe',
            borderRadius: 12,
            padding: '16px 20px',
            marginBottom: 24,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <span style={{ fontSize: 28 }}>👋</span>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#4c1d95', marginBottom: 2 }}>
                Добре дошли в DFlowERP!
              </div>
              <div style={{ fontSize: 13, color: '#6d28d9' }}>
                Нов потребител? Разгледайте ръководството за употреба или кликнете{' '}
                <a href="/help" style={{ color: '#7c3aed', fontWeight: 600 }}>
                  Помощ
                </a>{' '}
                в горния десен ъгъл.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={dismissWelcome}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: '#8b5cf6',
              flexShrink: 0
            }}
          >
            <X size={18} />
          </button>
        </div>
      )}

      <div style={{ marginBottom: 32 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <h1
                style={{
                  fontSize: 26,
                  fontWeight: 800,
                  margin: 0,
                  color: '#0f172a',
                  letterSpacing: '-0.5px'
                }}
              >
                {greeting()}, {user?.firstName ?? user?.email?.split('@')[0]} 👋
              </h1>
              <HelpTooltip
                title="Табло"
                content="Таблото показва обобщена информация за всички модули. Червените числа означават предупреждения — например артикули под минимум или поръчки в изчакване."
                position="bottom"
              />
            </div>
            <p style={{ fontSize: 13, color: '#94a3b8', margin: 0 }}>
              {new Date().toLocaleDateString('bg-BG', {
                weekday: 'long',
                year: 'numeric',
                month: 'long',
                day: 'numeric'
              })}
            </p>
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 14px',
              background: 'white',
              border: '1px solid #e5e7eb',
              borderRadius: 20,
              fontSize: 12,
              color: '#6b7280',
              boxShadow: '0 1px 4px rgba(0,0,0,0.04)'
            }}
          >
            <div
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: '#22c55e',
                animation: 'pulse-dot 2s ease infinite'
              }}
            />
            Онлайн
          </div>
        </div>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: 60, color: '#9ca3af', fontSize: 14 }}>
          Зареждане на данните...
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))',
            gap: 20
          }}
        >
          {visibleModules.map((mod, idx) => {
            const colors = moduleColors[mod.id]
            return (
              <div
                key={mod.id}
                className="module-card"
                style={{ animationDelay: `${idx * 0.07}s` }}
                onClick={() => navigate(mod.path)}
              >
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    height: 4,
                    background: colors.gradient,
                    borderRadius: '14px 14px 0 0'
                  }}
                />

                <div
                  style={{
                    position: 'absolute',
                    top: -20,
                    right: -20,
                    width: 100,
                    height: 100,
                    borderRadius: '50%',
                    background: colors.gradient,
                    opacity: 0.06
                  }}
                />

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    marginBottom: 18
                  }}
                >
                  <div>
                    <div
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 10,
                        marginBottom: 10,
                        background: colors.gradient,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        boxShadow: `0 4px 12px ${colors.accent}40`
                      }}
                    >
                      {moduleIcons[mod.id]}
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: '#111' }}>{mod.name}</div>
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 500,
                      color: colors.text,
                      background: `${colors.accent}15`,
                      padding: '3px 10px',
                      borderRadius: 20
                    }}
                  >
                    Виж →
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  {mod.stats.map((stat) => {
                    const hasAlert = 'alert' in stat && stat.alert
                    return (
                      <div
                        key={stat.label}
                        className="stat-chip"
                        style={{
                          background: hasAlert ? '#fef2f2' : '#f8faff',
                          border: hasAlert ? '1px solid #fecaca' : '1px solid #e8edf5'
                        }}
                      >
                        <div
                          style={{
                            fontSize: 22,
                            fontWeight: 800,
                            letterSpacing: '-0.5px',
                            color: hasAlert ? '#dc2626' : '#111',
                            lineHeight: 1.1
                          }}
                        >
                          {stat.value}
                        </div>
                        <div
                          style={{
                            fontSize: 11,
                            color: hasAlert ? '#ef4444' : '#6b7280',
                            marginTop: 3,
                            fontWeight: 500
                          }}
                        >
                          {stat.label}
                          {hasAlert && ' ⚠️'}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
