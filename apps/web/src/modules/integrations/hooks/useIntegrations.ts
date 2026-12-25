import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../../lib/api'

export type IntegrationConnection = {
  id: string
  provider: string
  baseUrl: string
  externalId: string | null
  username: string
  isActive: boolean
  syncCron: string
  settings: { streams?: string[] } | Record<string, unknown>
  lastSuccessAt: string | null
}

export type IntegrationStatus = {
  connections: Array<{
    connectionId: string
    provider: string
    isActive: boolean
    lastSuccessAt: string | null
    lastRunStatus: string | null
    lastRunAt: string | null
    running: boolean
    nextRunAt: string | null
  }>
  pendingInactiveRecipes: number
}

export type IntegrationRun = {
  id: string
  connectionId: string
  kind: string
  status: string
  startedAt: string
  finishedAt: string | null
  productsCreated: number
  productsUpdated: number
  recipesCreated: number
  recipeVersionsCreated: number
  skippedCount: number
  error: string | null
  changes?: unknown
}

export const useIntegrationStatus = () =>
  useQuery({
    queryKey: ['integrations', 'status'],
    queryFn: () => api.get('/api/integrations/status').then((r) => r.data.data as IntegrationStatus),
    refetchInterval: 15_000
  })

export const useIntegrationConnections = () =>
  useQuery({
    queryKey: ['integrations', 'connections'],
    queryFn: () => api.get('/api/integrations/connections').then((r) => r.data.data as IntegrationConnection[])
  })

export const useSaveIntegrationConnection = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (payload: {
      id?: string
      baseUrl: string
      externalId: string
      username: string
      password?: string
      syncCron: string
      isActive: boolean
      settings: { streams: string[] }
    }) => {
      const body = {
        baseUrl: payload.baseUrl,
        externalId: payload.externalId,
        username: payload.username,
        syncCron: payload.syncCron,
        isActive: payload.isActive,
        settings: payload.settings,
        ...(payload.password ? { password: payload.password } : {})
      }
      if (payload.id) {
        return api.put(`/api/integrations/connections/${payload.id}`, body).then((r) => r.data.data)
      }
      return api.post('/api/integrations/connections', { ...body, password: payload.password }).then((r) => r.data.data)
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['integrations'] })
    }
  })
}

export const useTestIntegrationConnection = () =>
  useMutation({
    mutationFn: (id: string) => api.post(`/api/integrations/connections/${id}/test`).then((r) => r.data.data)
  })

export type IntegrationSyncStart = {
  id: string
  alreadyRunning: boolean
}

export const useSyncIntegrationConnection = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      api.post(`/api/integrations/connections/${id}/sync`).then((r) => r.data.data as IntegrationSyncStart),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['integrations', 'status'] })
      void qc.invalidateQueries({ queryKey: ['integrations', 'runs'] })
    }
  })
}

export const useIntegrationRuns = (page: number, limit = 20) =>
  useQuery({
    queryKey: ['integrations', 'runs', page, limit],
    queryFn: () =>
      api.get('/api/integrations/runs', { params: { page, limit } }).then((r) => ({
        data: r.data.data as IntegrationRun[],
        pagination: r.data.pagination as { page: number; limit: number; total: number; totalPages: number }
      }))
  })

export const useIntegrationRun = (
  id: string,
  options?: {
    refetchInterval?:
      | number
      | false
      | ((query: { state: { data?: IntegrationRun } }) => number | false | undefined)
  }
) =>
  useQuery({
    queryKey: ['integrations', 'runs', id],
    queryFn: () => api.get(`/api/integrations/runs/${id}`).then((r) => r.data.data as IntegrationRun),
    enabled: Boolean(id),
    refetchInterval: options?.refetchInterval
  })

export const useIntegrationProducts = () =>
  useQuery({
    queryKey: ['wms', 'products'],
    queryFn: () => api.get('/api/wms/products').then((r) => r.data.data as Array<{ id: string; code: string }>)
  })
