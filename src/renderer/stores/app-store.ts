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
  ollamaUrl: string
  ollamaModel: string
  theme: 'dark' | 'light' | 'system'
  launchAtLogin: boolean
  startMinimized: boolean
  notificationsEnabled: boolean
  serviceNotifications: Record<string, boolean>
  keyboardShortcuts: Record<string, string> // shortcut id -> custom binding override
}

interface AppState {
  // Services
  services: ServiceConfig[]
  activeServiceId: string
  unreadCounts: Record<string, number>

  // UI
  showSettings: boolean
  settingsTab: 'services' | 'ai' | 'general' | 'shortcuts'
  showAIPanel: boolean
  aiPanelMode: 'summarize' | 'reply' | 'search'
  showQuickSwitcher: boolean
  showShortcutsOverlay: boolean

  // Settings
  settings: AppSettings

  // Ollama
  ollamaConnected: boolean
  ollamaModels: Array<{ name: string; size: number; modified_at: string }>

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
  setSettingsTab: (tab: 'services' | 'ai' | 'general' | 'shortcuts') => void
  setShowAIPanel: (show: boolean) => void
  setAIPanelMode: (mode: 'summarize' | 'reply' | 'search') => void
  setShowQuickSwitcher: (show: boolean) => void
  setShowShortcutsOverlay: (show: boolean) => void
  setSettings: (settings: AppSettings) => void
  updateSetting: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void
  setOllamaConnected: (connected: boolean) => void
  setOllamaModels: (models: Array<{ name: string; size: number; modified_at: string }>) => void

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
