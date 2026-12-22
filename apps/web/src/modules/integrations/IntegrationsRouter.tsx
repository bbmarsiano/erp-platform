import { Navigate, Route, Routes } from 'react-router-dom'
import { canAccessModule } from '../../lib/menuPermissions'
import { useAuthStore } from '../../store/auth.store'
import IntegrationRunDetail from './pages/IntegrationRunDetail'
import IntegrationRuns from './pages/IntegrationRuns'
import IntegrationSettings from './pages/IntegrationSettings'

export default function IntegrationsRouter() {
  const role = useAuthStore((s) => s.user?.role)
  const canOpenSettings = canAccessModule(role, 'integrations-settings')

  return (
    <Routes>
      <Route
        index
        element={canOpenSettings ? <IntegrationSettings /> : <Navigate to="/integrations/runs" replace />}
      />
      <Route path="runs" element={<IntegrationRuns />} />
      <Route path="runs/:id" element={<IntegrationRunDetail />} />
    </Routes>
  )
}
