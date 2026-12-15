import { reactive } from 'vue'
import { api } from '@runtime'

export interface ThreatBookQuotaItem {
  limit: number
  used: number
  remaining: number
  period: 'day' | 'month'
  period_cn: string
  bucket: string
}

export interface ThreatBookQuotas {
  file_report: ThreatBookQuotaItem
  file_upload: ThreatBookQuotaItem
  dns: ThreatBookQuotaItem
  ip_reputation: ThreatBookQuotaItem
}

export interface ThreatBookStatusResponse {
  configured: boolean
  quotas: ThreatBookQuotas
}

const DEFAULT_QUOTAS: ThreatBookQuotas = {
  file_report: { limit: 300, used: 0, remaining: 300, period: 'day', period_cn: '每天', bucket: '' },
  file_upload: { limit: 300, used: 0, remaining: 300, period: 'day', period_cn: '每天', bucket: '' },
  dns: { limit: 20, used: 0, remaining: 20, period: 'month', period_cn: '每月', bucket: '' },
  ip_reputation: { limit: 20, used: 0, remaining: 20, period: 'month', period_cn: '每月', bucket: '' },
}

export const threatbookState = reactive<{
  loaded: boolean
  configured: boolean
  quotas: ThreatBookQuotas
}>({
  loaded: false,
  configured: false,
  quotas: { ...DEFAULT_QUOTAS },
})

const canReachLocalApi = typeof location !== 'undefined'
  && location.protocol !== 'file:'
  && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)

export function syncThreatBookQuotas(quotas?: ThreatBookQuotas | null) {
  if (!quotas) return
  threatbookState.quotas = {
    file_report: quotas.file_report || threatbookState.quotas.file_report,
    file_upload: quotas.file_upload || threatbookState.quotas.file_upload,
    dns: quotas.dns || threatbookState.quotas.dns,
    ip_reputation: quotas.ip_reputation || threatbookState.quotas.ip_reputation,
  }
  threatbookState.loaded = true
}

export async function refreshThreatBookStatus() {
  if (!canReachLocalApi) return
  try {
    const res = await api<ThreatBookStatusResponse>('/tools/threatbook/status', 'GET', undefined, 5000)
    threatbookState.configured = Boolean(res.configured)
    syncThreatBookQuotas(res.quotas)
  } catch {
    // Offline or non-server mode: keep defaults silently
  }
}
