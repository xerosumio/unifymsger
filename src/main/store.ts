import Store from 'electron-store'
import { DEFAULT_SERVICES, ServiceConfig } from './services'

interface StoreSchema {
  services: ServiceConfig[]
  activeServiceId: string
  ollamaUrl: string
  ollamaModel: string
  theme: 'dark' | 'light' | 'system'
  launchAtLogin: boolean
  startMinimized: boolean
  notificationsEnabled: boolean
  serviceNotifications: Record<string, boolean>
  keyboardShortcuts: Record<string, string>
  windowBounds: { x?: number; y?: number; width: number; height: number }
}

const store = new Store<StoreSchema>({
  defaults: {
    services: DEFAULT_SERVICES,
    activeServiceId: 'whatsapp',
    ollamaUrl: 'http://localhost:11434',
    ollamaModel: 'llama3.2',
    theme: 'dark',
    launchAtLogin: false,
    startMinimized: false,
    notificationsEnabled: true,
    serviceNotifications: {},
    keyboardShortcuts: {},
    windowBounds: { width: 1200, height: 800 }
  }
})

export default store
export type { StoreSchema }
