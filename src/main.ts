import { createApp } from 'vue'
import App from './App.vue'
import './style.css'
import './redesign.css'
import './immersion.css'
import './user-qa.css'
import './typography.css'
import './aesthetic.css'
declare global {
  interface Window {
    shijuBoot?: { ready: () => void; fail: (message: string) => void }
  }
}

try {
  let startupFailed = false
  const app = createApp(App)
  // Vue catches render errors internally; keep startup failures visible too.
  app.config.errorHandler = (error) => {
    startupFailed = true
    window.shijuBoot?.fail(error instanceof Error ? error.message : String(error))
    console.error(error)
  }
  app.mount('#app')
  if (!startupFailed) window.shijuBoot?.ready()
} catch (error) {
  window.shijuBoot?.fail(error instanceof Error ? error.message : String(error))
  console.error(error)
}
