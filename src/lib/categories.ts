import type { CatDefault } from './types'
export interface Cat { id: string; label: string; emoji: string; def: CatDefault }
export const CATEGORIES: Cat[] = [
  { id: 'food', label: 'אוכל', emoji: '🍽️', def: 'equal' },
  { id: 'groceries', label: 'סופר', emoji: '🛒', def: 'equal' },
  { id: 'transport', label: 'תחבורה', emoji: '🚕', def: 'equal' },
  { id: 'lodging', label: 'לינה', emoji: '🏨', def: 'equal' },
  { id: 'activities', label: 'פעילויות', emoji: '🎟️', def: 'equal' },
  { id: 'shopping', label: 'קניות', emoji: '🛍️', def: 'equal' },
  { id: 'personal', label: 'אישי', emoji: '🙋', def: 'payer' },
  { id: 'health', label: 'בריאות', emoji: '💊', def: 'equal' },
  { id: 'comms', label: 'סלולר ואינטרנט', emoji: '📶', def: 'equal' },
  { id: 'fees', label: 'עמלות ויזות', emoji: '🧾', def: 'equal' },
  { id: 'other', label: 'אחר', emoji: '📦', def: 'equal' },
  { id: 'settle', label: 'התחשבנות', emoji: '🤝', def: 'other' },
]
export const catOf = (id: string) => CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[10]
export const PICKABLE = CATEGORIES.filter((c) => c.id !== 'settle')
