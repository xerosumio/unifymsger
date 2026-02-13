import { contextBridge, ipcRenderer } from 'electron'

// ============================================================
// Expose API to renderer process
// ============================================================
contextBridge.exposeInMainWorld('electronAPI', {
  // Services
  getServices: () => ipcRenderer.invoke('get-services'),
  setServices: (services: unknown) => ipcRenderer.invoke('set-services', services),
  getActiveService: () => ipcRenderer.invoke('get-active-service'),
  setActiveService: (id: string) => ipcRenderer.invoke('set-active-service', id),

  // Settings
  getSettings: () => ipcRenderer.invoke('get-settings'),
  setSetting: (key: string, value: unknown) => ipcRenderer.invoke('set-setting', key, value),

  // Notifications
  showNotification: (data: { serviceId: string; serviceName: string; title: string; body: string }) =>
    ipcRenderer.send('show-notification', data),
  updateUnreadCount: (data: { serviceId: string; count: number }) =>
    ipcRenderer.send('update-unread-count', data),
  getUnreadCounts: () => ipcRenderer.invoke('get-unread-counts'),

  // AI / Ollama
  aiCheckConnection: () => ipcRenderer.invoke('ai-check-connection'),
  aiListModels: () => ipcRenderer.invoke('ai-list-models'),
  aiSummarize: (content: string) => ipcRenderer.invoke('ai-summarize', content),
  aiSmartReply: (content: string) => ipcRenderer.invoke('ai-smart-reply', content),
  aiSearch: (query: string, content: string) => ipcRenderer.invoke('ai-search', query, content),

  // Ollama model management
  ollamaPullModel: (name: string) => ipcRenderer.invoke('ollama-pull-model', name),
  ollamaCancelPull: () => ipcRenderer.invoke('ollama-cancel-pull'),
  ollamaDeleteModel: (name: string) => ipcRenderer.invoke('ollama-delete-model', name),
  ollamaServerStatus: () => ipcRenderer.invoke('ollama-server-status'),
  onOllamaPullProgress: (callback: (data: { status: string; digest?: string; total?: number; completed?: number }) => void) =>
    ipcRenderer.on('ollama-pull-progress', (_event, data) => callback(data)),

  // Favicon
  fetchFavicon: (url: string) => ipcRenderer.invoke('fetch-favicon', url),

  // Events from main process
  onSwitchService: (callback: (serviceId: string) => void) =>
    ipcRenderer.on('switch-service', (_event, serviceId) => callback(serviceId)),
  onUnreadCountUpdated: (callback: (data: { serviceId: string; count: number; total: number }) => void) =>
    ipcRenderer.on('unread-count-updated', (_event, data) => callback(data)),

  // Window
  saveWindowBounds: (bounds: { x: number; y: number; width: number; height: number }) =>
    ipcRenderer.send('save-window-bounds', bounds),

  // Clear cache
  clearServiceCache: (partition: string) => ipcRenderer.invoke('clear-service-cache', partition),
  clearAllCache: () => ipcRenderer.invoke('clear-all-cache'),

  // Auto-update
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  downloadUpdate: () => ipcRenderer.invoke('download-update'),
  installUpdate: () => ipcRenderer.invoke('install-update'),
  onUpdateChecking: (callback: () => void) =>
    ipcRenderer.on('update-checking', () => callback()),
  onUpdateAvailable: (callback: (data: { version: string; releaseDate: string }) => void) =>
    ipcRenderer.on('update-available', (_event, data) => callback(data)),
  onUpdateNotAvailable: (callback: () => void) =>
    ipcRenderer.on('update-not-available', () => callback()),
  onUpdateDownloadProgress: (callback: (data: { percent: number; bytesPerSecond: number; transferred: number; total: number }) => void) =>
    ipcRenderer.on('update-download-progress', (_event, data) => callback(data)),
  onUpdateDownloaded: (callback: (data: { version: string; releaseDate: string }) => void) =>
    ipcRenderer.on('update-downloaded', (_event, data) => callback(data)),
  onUpdateError: (callback: (data: { message: string }) => void) =>
    ipcRenderer.on('update-error', (_event, data) => callback(data)),

  // VPN / Outline
  vpnConnect: (accessKey: string) => ipcRenderer.invoke('vpn-connect', accessKey),
  vpnDisconnect: () => ipcRenderer.invoke('vpn-disconnect'),
  vpnStatus: () => ipcRenderer.invoke('vpn-status'),
  vpnSetService: (serviceId: string, enabled: boolean) =>
    ipcRenderer.invoke('vpn-set-service', serviceId, enabled),
  vpnSaveKey: (accessKey: string) => ipcRenderer.invoke('vpn-save-key', accessKey),
  onReloadServiceWebview: (callback: (serviceId: string) => void) =>
    ipcRenderer.on('reload-service-webview', (_event, serviceId) => callback(serviceId))
})

// Type declarations for window.electronAPI
export {}
