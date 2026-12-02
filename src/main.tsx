import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import App from './App'
import '@fontsource-variable/heebo/wght.css'
import './styles.css'
import { generateRecurring, getState, persistentStorage } from './lib/store'
import { startAutoSync } from './lib/sync'
import { refreshRates } from './lib/rates'

declare const __APP_BUILT__: string
;(window as unknown as { __built: string }).__built = __APP_BUILT__

persistentStorage()
if (getState().device.setupDone) {
  generateRecurring()
  void refreshRates(getState().meta.home)
}
startAutoSync()

registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return
    const check = () => reg.update().catch(() => {})
    setInterval(check, 60 * 60 * 1000)
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check())
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
