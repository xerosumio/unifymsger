import Store from 'electron-store'
import { DEFAULT_SERVICES, ServiceConfig } from './services'

interface StoreSchema {
  services: ServiceConfig[]
  activeServiceId: string
  ollamaMode: 'embedded' | 'external'
  ollamaUrl: string
  ollamaModel: string
  theme: 'dark' | 'light' | 'system'
  launchAtLogin: boolean
  startMinimized: boolean
  notificationsEnabled: boolean
  serviceNotifications: Record<string, boolean>
  keyboardShortcuts: Record<string, string>
  windowBounds: { x?: number; y?: number; width: number; height: number }
  // VPN / Outline
  vpnAccessKey: string
  vpnEnabled: boolean // whether VPN should auto-connect on launch
  vpnServiceMap: Record<string, boolean> // serviceId → route through VPN
}

const store = new Store<StoreSchema>({
  defaults: {
    services: DEFAULT_SERVICES,
    activeServiceId: 'whatsapp',
    ollamaMode: 'embedded',
    ollamaUrl: 'http://localhost:11434',
    ollamaModel: 'llama3.2',
    theme: 'dark',
    launchAtLogin: false,
    startMinimized: false,
    notificationsEnabled: true,
    serviceNotifications: {},
    keyboardShortcuts: {},
    windowBounds: { width: 1200, height: 800 },
    vpnAccessKey: '',
    vpnEnabled: false,
    vpnServiceMap: {}
  }
})

export default store
export type { StoreSchema }
