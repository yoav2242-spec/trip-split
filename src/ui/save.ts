import type { Meta } from '../lib/types'
import { getState, deleteRec, restoreRec, saveRec, updateDevice } from '../lib/store'
import { rememberRate } from '../lib/rates'
import { COUNTRY_CURRENCY } from '../lib/currencies'
import { draftToRec, draftValid, type Draft } from './Draft'
import { showToast } from './common'

/** Saves drafts as expenses, remembers last-used values, and shows an undo bar. Returns false if a draft is invalid. */
export function saveDrafts(drafts: Draft[], meta: Meta, label = 'נשמר'): boolean {
  for (const d of drafts) if (draftValid(d, meta)) return false
  const ids: string[] = []
  for (const d of drafts) {
    saveRec(draftToRec(d, meta))
    ids.push(d.id)
    if (d.currency !== meta.home) rememberRate(d.currency, parseFloat(d.rate), d.rateSource === 'manual')
  }
  const last = drafts[drafts.length - 1]
  const dev = getState().device
  const cc = { ...dev.countryCurrency }
  if (last.country) cc[last.country] = last.currency
  updateDevice({ lastCurrency: last.currency, lastPayer: last.payer, country: last.country || dev.country, city: last.country || last.city ? last.city : dev.city, countryCurrency: cc })
  showToast(drafts.length > 1 ? `${label} ${drafts.length} הוצאות` : label, () => ids.forEach((id) => deleteRec(id)))
  return true
}

export function undoDelete(id: string) { restoreRec(id) }
export { COUNTRY_CURRENCY }
