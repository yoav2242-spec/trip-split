export type PID = 'a' | 'b'
export type SplitMode = 'equal' | 'percent' | 'exact' | 'shares' | 'only'
export interface Split {
  mode: SplitMode
  who?: PID // for 'only': the person who bears the whole cost
  a?: number // percent / exact (minor units of the local currency) / shares weight
  b?: number
}
export type CatDefault = 'equal' | 'payer' | 'other'

export interface Rec {
  id: string
  kind: 'expense' | 'payment'
  amountMinor: number // money in the LOCAL currency, integer cents
  currency: string
  rate: number // 1 unit of local currency = rate units of home currency
  payer: PID
  category: string
  split: Split
  note: string
  date: string // YYYY-MM-DD
  country: string
  city: string
  updatedAt: number
  deleted?: boolean
  createdBy?: PID
}

export interface Recurring {
  id: string
  title: string
  amountMinor: number
  currency: string
  rate: number
  payer: PID
  category: string
  split: Split
  every: 'week' | 'month'
  day: number // month: 1..28, week: 0..6 (Sunday=0)
  start: string
  country: string
  city: string
}

export interface Meta {
  names: { a: string; b: string }
  home: string
  favorites: string[]
  catDefaults: Record<string, CatDefault>
  dailyBudgetMinor?: number
  tripBudgetMinor?: number
  tripEnd?: string
  countryBudgets?: Record<string, number> // per day, home minor
  recurring: Recurring[]
  updatedAt: number
}

export interface Device {
  me: PID
  setupDone: boolean
  country: string
  city: string
  lastCurrency: string
  lastPayer: PID
  rates: Record<string, { rate: number; at: number; manual?: boolean }>
  countryCurrency: Record<string, string>
  theme: 'auto' | 'light' | 'dark'
  sync: { secret: string; rev: number; lastAt: number; error?: string; lost?: boolean }
  dirty: string[]
  metaDirty: boolean
}

export interface State {
  meta: Meta
  records: Record<string, Rec>
  device: Device
}
