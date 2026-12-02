import type { PersonSel, Scope } from '../lib/stats'
import type { Meta } from '../lib/types'
import { nameOf } from './common'

export function ScopeBar({ scope, person, setScope, setPerson, meta }: { scope: Scope; person: PersonSel; setScope: (s: Scope) => void; setPerson: (p: PersonSel) => void; meta: Meta }) {
  return (
    <div className="scopebar">
      <div className="seg" role="tablist" aria-label="סוג הוצאות">
        {([['all', 'הכול'], ['shared', 'משותף'], ['personal', 'אישי']] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={scope === k} className={scope === k ? 'on' : ''} onClick={() => setScope(k)}>{l}</button>
        ))}
      </div>
      {scope === 'personal' && (
        <div className="seg small" role="tablist" aria-label="של מי">
          {([['both', 'שניינו'], ['a', nameOf(meta, 'a')], ['b', nameOf(meta, 'b')]] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={person === k} className={person === k ? 'on' : ''} onClick={() => setPerson(k)}>{l}</button>
          ))}
        </div>
      )}
    </div>
  )
}
