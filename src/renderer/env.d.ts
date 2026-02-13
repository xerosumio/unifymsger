/// <reference types="vite/client" />

interface ElectronAPI {
  // Services
  getServices: () => Promise<import('../main/services').ServiceConfig[]>
  setServices: (services: import('../main/services').ServiceConfig[]) => Promise<boolean>
  getActiveService: () => Promise<string>
  setActiveService: (id: string) => Promise<boolean>

  // Settings
  getSettings: () => Promise<{
    ollamaMode: 'embedded' | 'external'
    ollamaUrl: string
    ollamaModel: string
    theme: 'dark' | 'light' | 'system'
    launchAtLogin: boolean
    startMinimized: boolean
    notificationsEnabled: boolean
    serviceNotifications: Record<string, boolean>
  }>
  setSetting: (key: string, value: unknown) => Promise<boolean>

  // Notifications
  showNotification: (data: { serviceId: string; serviceName: string; title: string; body: string }) => void
  updateUnreadCount: (data: { serviceId: string; count: number }) => void
  getUnreadCounts: () => Promise<Record<string, number>>

  // AI / Ollama
  aiCheckConnection: () => Promise<boolean>
  aiListModels: () => Promise<Array<{ name: string; size: number; modified_at: string }>>
  aiSummarize: (content: string) => Promise<{ success: boolean; result?: string; error?: string }>
  aiSmartReply: (content: string) => Promise<{ success: boolean; result?: string[]; error?: string }>
  aiSearch: (query: string, content: string) => Promise<{ success: boolean; result?: string; error?: string }>

  // Ollama model management
  ollamaPullModel: (name: string) => Promise<{ success: boolean; error?: string }>
  ollamaCancelPull: () => Promise<{ success: boolean }>
  ollamaDeleteModel: (name: string) => Promise<{ success: boolean; error?: string }>
  ollamaServerStatus: () => Promise<{ status: 'stopped' | 'starting' | 'running' | 'error' }>
  onOllamaPullProgress: (callback: (data: { status: string; digest?: string; total?: number; completed?: number }) => void) => void

  // Favicon
  fetchFavicon: (url: string) => Promise<string | null>

  // Events
  onSwitchService: (callback: (serviceId: string) => void) => void
  onUnreadCountUpdated: (callback: (data: { serviceId: string; count: number; total: number }) => void) => void

  // Window
  saveWindowBounds: (bounds: { x: number; y: number; width: number; height: number }) => void

  // Clear cache
  clearServiceCache: (partition: string) => Promise<{ success: boolean; error?: string }>
  clearAllCache: () => Promise<{ success: boolean; error?: string }>

  // Auto-update
  checkForUpdates: () => Promise<{ success: boolean; version?: string; error?: string }>
  downloadUpdate: () => Promise<{ success: boolean; error?: string }>
  installUpdate: () => Promise<void>
  onUpdateChecking: (callback: () => void) => void
  onUpdateAvailable: (callback: (data: { version: string; releaseDate: string }) => void) => void
  onUpdateNotAvailable: (callback: () => void) => void
  onUpdateDownloadProgress: (callback: (data: { percent: number; bytesPerSecond: number; transferred: number; total: number }) => void) => void
  onUpdateDownloaded: (callback: (data: { version: string; releaseDate: string }) => void) => void
  onUpdateError: (callback: (data: { message: string }) => void) => void

  // VPN / Outline
  vpnConnect: (accessKey: string) => Promise<{ success: boolean; error?: string; port?: number }>
  vpnDisconnect: () => Promise<{ success: boolean }>
  vpnStatus: () => Promise<{
    status: 'disconnected' | 'connecting' | 'connected' | 'error'
    port: number
    accessKey: string
    serviceMap: Record<string, boolean>
  }>
  vpnSetService: (serviceId: string, enabled: boolean) => Promise<{ success: boolean }>
  vpnSaveKey: (accessKey: string) => Promise<{ success: boolean }>
  onReloadServiceWebview: (callback: (serviceId: string) => void) => void
}

interface Window {
  electronAPI: ElectronAPI
}
