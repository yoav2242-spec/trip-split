// Exchange-rate SUGGESTIONS (free, no key). The user can always override the rate.
import { getState, updateDevice } from './store'

const KEY = 'ts_ratecache'
interface Cache { home: string; at: number; rates: Record<string, number> } // rates: 1 home = X foreign

function readCache(): Cache | null {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null') } catch { return null }
}

export async function refreshRates(home: string): Promise<void> {
  const c = readCache()
  if (c && c.home === home && Date.now() - c.at < 6 * 3600 * 1000) return
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return
  try {
    const res = await fetch(`https://open.er-api.com/v6/latest/${home}`)
    if (!res.ok) return
    const data = (await res.json()) as { result?: string; rates?: Record<string, number> }
    if (data.result !== 'success' || !data.rates) return
    localStorage.setItem(KEY, JSON.stringify({ home, at: Date.now(), rates: data.rates } satisfies Cache))
  } catch { /* offline: keep old cache */ }
}

export function suggestedRate(cur: string, home: string): number | undefined {
  if (cur === home) return 1
  const c = readCache()
  if (!c || c.home !== home) return undefined
  const r = c.rates[cur]
  return r ? 1 / r : undefined
}

// Rough values (1 unit = X shekels) so a brand-new offline install is usable. Replaced by the live suggestion when online.
const FALLBACK_ILS: Record<string, number> = { USD: 3.6, EUR: 3.9, GBP: 4.6, THB: 0.105, JPY: 0.024, KRW: 0.0026, VND: 0.00014, INR: 0.043, IDR: 0.00022, MYR: 0.8, SGD: 2.7, PHP: 0.063, CNY: 0.5, AUD: 2.4, CAD: 2.6, CHF: 4.1, TRY: 0.1, AED: 0.98, MXN: 0.2, BRL: 0.65, NZD: 2.2, HKD: 0.46, TWD: 0.11, LKR: 0.012, NPR: 0.027, EGP: 0.075, JOD: 5.1, ZAR: 0.2, CZK: 0.16, PLN: 0.9, HUF: 0.01 }

export type RateSource = 'same' | 'manual' | 'auto' | 'last' | 'none'
export function defaultRate(cur: string): { rate: number; source: RateSource } {
  const { meta, device } = getState()
  if (cur === meta.home) return { rate: 1, source: 'same' }
  const last = device.rates[cur]
  if (last?.manual && Date.now() - last.at < 3 * 86400000) return { rate: last.rate, source: 'manual' }
  const s = suggestedRate(cur, meta.home)
  if (s) return { rate: s, source: 'auto' }
  if (last) return { rate: last.rate, source: 'last' }
  if (meta.home === 'ILS' && FALLBACK_ILS[cur]) return { rate: FALLBACK_ILS[cur], source: 'last' }
  return { rate: 0, source: 'none' }
}

export function rememberRate(cur: string, rate: number, manual: boolean) {
  const { device } = getState()
  updateDevice({ rates: { ...device.rates, [cur]: { rate, at: Date.now(), manual } } })
}

export function rateLabel(r: number): string {
  if (!r) return ''
  return r >= 1 ? r.toFixed(3).replace(/\.?0+$/, '') : r.toPrecision(3)
}
