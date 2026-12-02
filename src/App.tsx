import { useEffect } from 'react'
import { isWorkspace, setWorkspaceMode, useStore } from './lib/store'
import { Icon, ToastBar, go, useHash } from './ui/common'
import Home, { CountryList } from './ui/Home'
import AddPage from './ui/AddPage'
import History from './ui/History'
import Summary from './ui/Summary'
import Settle from './ui/Settle'
import Settings from './ui/Settings'
import Setup from './ui/Setup'
import Privacy from './ui/Privacy'
import { rejoinWithSecret } from './lib/sync'
import { applyTheme } from './lib/theme'

const NAV = [
  { to: '', icon: 'home', label: 'בית' },
  { to: 'history', icon: 'list', label: 'היסטוריה' },
  { to: 'summary', icon: 'chart', label: 'סיכום' },
  { to: 'settle', icon: 'swap', label: 'התחשבנות' },
  { to: 'settings', icon: 'gear', label: 'הגדרות' },
]

export default function App() {
  const { device } = useStore()
  const hash = useHash()
  const route = hash.split('?')[0]

  useEffect(() => {
    applyTheme(device.theme)
    if (device.theme !== 'auto') return
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const f = () => applyTheme('auto')
    mq.addEventListener('change', f)
    return () => mq.removeEventListener('change', f)
  }, [device.theme])

  if (route === 'workspace') {
    setWorkspaceMode(true)
    location.hash = '#/'
    location.reload()
    return null
  }
  if (route === 'privacy') return <Shell><Privacy /></Shell>

  const joinMatch = route.match(/^join\/([A-Za-z0-9-]+)/)
  if (joinMatch && device.setupDone) return <Shell><Rejoin secret={joinMatch[1]} /></Shell>
  if (!device.setupDone) return <Shell><Setup joinSecret={joinMatch?.[1]} /></Shell>

  let page
  if (route === 'add') page = <AddPage />
  else if (route.startsWith('edit/')) page = <AddPage key={route} editId={route.slice(5)} />
  else if (route === 'history') page = <History />
  else if (route === 'summary') page = <Summary tab="summary" />
  else if (route === 'habits') page = <Summary tab="habits" />
  else if (route === 'settle') page = <Settle />
  else if (route === 'settings') page = <Settings />
  else page = <Home />

  const active = route === 'habits' ? 'summary' : route.startsWith('edit/') || route === 'add' ? '' : route
  return (
    <Shell>
      {isWorkspace() && (
        <div className="banner">
          🧪 מצב ניסיון – נתוני דמה, לא נוגע בנתונים האמיתיים
          <button onClick={() => { setWorkspaceMode(false); location.hash = '#/'; location.reload() }}>יציאה</button>
        </div>
      )}
      {page}
      <nav className="nav" aria-label="ניווט">
        {NAV.map((n) => (
          <button key={n.to} className={active === n.to ? 'on' : ''} onClick={() => go(n.to)} aria-current={active === n.to ? 'page' : undefined}>
            <span className="nav-ic"><Icon name={n.icon} /></span><small>{n.label}</small>
          </button>
        ))}
      </nav>
    </Shell>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="app">{children}<CountryList /><ToastBar /></div>
}

function Rejoin({ secret }: { secret: string }) {
  return (
    <div className="page">
      <h1>מפתח חיבור חדש</h1>
      <p>נמצא מפתח סנכרון בקישור. להתחבר איתו? הנתונים שבטלפון הזה יישארו וימוזגו.</p>
      <button className="big-btn primary" onClick={async () => { const ok = await rejoinWithSecret(secret); alert(ok ? 'חובר ✓' : 'המפתח לא נמצא בשרת'); go('') }}>כן, התחבר</button>
      <button className="big-btn" onClick={() => go('')}>לא עכשיו</button>
    </div>
  )
}
