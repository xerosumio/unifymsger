import { create } from 'zustand'

export interface ServiceConfig {
  id: string
  name: string
  url: string
  icon: string
  iconUrl?: string // favicon data-URL or uploaded image data-URL
  partition: string
  userAgent?: string
  enabled: boolean
}

export interface AppSettings {
  ollamaMode: 'embedded' | 'external'
  ollamaUrl: string
  ollamaModel: string
  theme: 'dark' | 'light' | 'system'
  launchAtLogin: boolean
  startMinimized: boolean
  notificationsEnabled: boolean
  serviceNotifications: Record<string, boolean>
  keyboardShortcuts: Record<string, string> // shortcut id -> custom binding override
}

export type VpnStatus = 'disconnected' | 'connecting' | 'connected' | 'error'

interface AppState {
  // Services
  services: ServiceConfig[]
  activeServiceId: string
  unreadCounts: Record<string, number>

  // UI
  showSettings: boolean
  settingsTab: 'services' | 'ai' | 'general' | 'shortcuts' | 'vpn'
  showAIPanel: boolean
  aiPanelMode: 'summarize' | 'reply' | 'search'
  showQuickSwitcher: boolean
  showShortcutsOverlay: boolean

  // Settings
  settings: AppSettings

  // Ollama
  ollamaConnected: boolean
  ollamaModels: Array<{ name: string; size: number; modified_at: string }>
  ollamaServerStatus: 'stopped' | 'starting' | 'running' | 'error'
  pullingModel: string | null
  pullProgress: { status: string; total?: number; completed?: number } | null

  // VPN / Outline
  vpnStatus: VpnStatus
  vpnPort: number
  vpnAccessKey: string
  vpnServiceMap: Record<string, boolean>
  vpnError: string | null

  // Browser
  browserUrl: string
  browserCanGoBack: boolean
  browserCanGoForward: boolean
  browserTitle: string

  // Auto-update
  updateChecking: boolean
  updateAvailable: boolean
  updateVersion: string
  updateDownloading: boolean
  updateDownloadProgress: number
  updateReady: boolean
  updateError: string | null

  // Actions
  setServices: (services: ServiceConfig[]) => void
  setActiveServiceId: (id: string) => void
  setUnreadCount: (serviceId: string, count: number) => void
  setShowSettings: (show: boolean) => void
  setSettingsTab: (tab: 'services' | 'ai' | 'general' | 'shortcuts' | 'vpn') => void
  setShowAIPanel: (show: boolean) => void
  setAIPanelMode: (mode: 'summarize' | 'reply' | 'search') => void
  setShowQuickSwitcher: (show: boolean) => void
  setShowShortcutsOverlay: (show: boolean) => void
  setSettings: (settings: AppSettings) => void
  updateSetting: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void
  setOllamaConnected: (connected: boolean) => void
  setOllamaModels: (models: Array<{ name: string; size: number; modified_at: string }>) => void
  setOllamaServerStatus: (status: 'stopped' | 'starting' | 'running' | 'error') => void
  setPullingModel: (model: string | null) => void
  setPullProgress: (progress: { status: string; total?: number; completed?: number } | null) => void

  // VPN actions
  setVpnStatus: (status: VpnStatus) => void
  setVpnPort: (port: number) => void
  setVpnAccessKey: (key: string) => void
  setVpnServiceMap: (map: Record<string, boolean>) => void
  setVpnServiceEnabled: (serviceId: string, enabled: boolean) => void
  setVpnError: (error: string | null) => void

  // Browser actions
  setBrowserUrl: (url: string) => void
  setBrowserCanGoBack: (can: boolean) => void
  setBrowserCanGoForward: (can: boolean) => void
  setBrowserTitle: (title: string) => void

  // Auto-update actions
  setUpdateChecking: (checking: boolean) => void
  setUpdateAvailable: (available: boolean, version?: string) => void
  setUpdateDownloading: (downloading: boolean) => void
  setUpdateDownloadProgress: (percent: number) => void
  setUpdateReady: (ready: boolean) => void
  setUpdateError: (error: string | null) => void
}

export const useAppStore = create<AppState>((set) => ({
  // Services
  services: [],
  activeServiceId: '',
  unreadCounts: {},

  // UI
  showSettings: false,
  settingsTab: 'services',
  showAIPanel: false,
  aiPanelMode: 'summarize',
  showQuickSwitcher: false,
  showShortcutsOverlay: false,

  // Settings
  settings: {
    ollamaMode: 'embedded',
    ollamaUrl: 'http://localhost:11434',
    ollamaModel: 'llama3.2',
    theme: 'dark',
    launchAtLogin: false,
    startMinimized: false,
    notificationsEnabled: true,
    serviceNotifications: {},
    keyboardShortcuts: {}
  },

  // Ollama
  ollamaConnected: false,
  ollamaModels: [],
  ollamaServerStatus: 'stopped',
  pullingModel: null,
  pullProgress: null,

  // VPN
  vpnStatus: 'disconnected',
  vpnPort: 0,
  vpnAccessKey: '',
  vpnServiceMap: {},
  vpnError: null,

  // Browser
  browserUrl: 'https://www.google.com',
  browserCanGoBack: false,
  browserCanGoForward: false,
  browserTitle: '',

  // Auto-update
  updateChecking: false,
  updateAvailable: false,
  updateVersion: '',
  updateDownloading: false,
  updateDownloadProgress: 0,
  updateReady: false,
  updateError: null,

  // Actions
  setServices: (services) => set({ services }),
  setActiveServiceId: (id) => set({ activeServiceId: id }),
  setUnreadCount: (serviceId, count) =>
    set((state) => ({
      unreadCounts: { ...state.unreadCounts, [serviceId]: count }
    })),
  setShowSettings: (show) => set({ showSettings: show }),
  setSettingsTab: (tab) => set({ settingsTab: tab }),
  setShowAIPanel: (show) => set({ showAIPanel: show }),
  setAIPanelMode: (mode) => set({ aiPanelMode: mode }),
  setShowQuickSwitcher: (show) => set({ showQuickSwitcher: show }),
  setShowShortcutsOverlay: (show) => set({ showShortcutsOverlay: show }),
  setSettings: (settings) => set({ settings }),
  updateSetting: (key, value) =>
    set((state) => ({
      settings: { ...state.settings, [key]: value }
    })),
  setOllamaConnected: (connected) => set({ ollamaConnected: connected }),
  setOllamaModels: (models) => set({ ollamaModels: models }),
  setOllamaServerStatus: (status) => set({ ollamaServerStatus: status }),
  setPullingModel: (model) => set({ pullingModel: model }),
  setPullProgress: (progress) => set({ pullProgress: progress }),

  // VPN actions
  setVpnStatus: (status) => set({ vpnStatus: status }),
  setVpnPort: (port) => set({ vpnPort: port }),
  setVpnAccessKey: (key) => set({ vpnAccessKey: key }),
  setVpnServiceMap: (map) => set({ vpnServiceMap: map }),
  setVpnServiceEnabled: (serviceId, enabled) =>
    set((state) => ({
      vpnServiceMap: { ...state.vpnServiceMap, [serviceId]: enabled }
    })),
  setVpnError: (error) => set({ vpnError: error }),

  // Browser actions
  setBrowserUrl: (url) => set({ browserUrl: url }),
  setBrowserCanGoBack: (can) => set({ browserCanGoBack: can }),
  setBrowserCanGoForward: (can) => set({ browserCanGoForward: can }),
  setBrowserTitle: (title) => set({ browserTitle: title }),

  // Auto-update actions
  setUpdateChecking: (checking) => set({ updateChecking: checking, updateError: null }),
  setUpdateAvailable: (available, version) =>
    set({ updateAvailable: available, updateVersion: version ?? '', updateChecking: false }),
  setUpdateDownloading: (downloading) => set({ updateDownloading: downloading }),
  setUpdateDownloadProgress: (percent) => set({ updateDownloadProgress: percent }),
  setUpdateReady: (ready) =>
    set({ updateReady: ready, updateDownloading: false, updateDownloadProgress: 100 }),
  setUpdateError: (error) =>
    set({ updateError: error, updateChecking: false, updateDownloading: false })
}))
