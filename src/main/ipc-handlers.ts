import { ipcMain, BrowserWindow, net, session, webContents } from 'electron'
import store from './store'
import { ServiceConfig } from './services'
import { showNotification, updateUnreadCount, getServiceUnreadCounts } from './notifications'
import {
  checkOllamaConnection,
  listModels,
  summarizeMessages,
  generateSmartReplies,
  searchWithAI
} from './ai-service'
import {
  pullModel,
  cancelPull,
  deleteModel,
  getServerStatus,
  type PullProgress
} from './ollama-service'
import { updateTrayMenu } from './tray'
import { ShadowsocksProxy, parseShadowsocksUri, type VpnStatus } from './vpn-service'

// ============================================================
// VPN proxy singleton
// ============================================================
let vpnProxy: ShadowsocksProxy | null = null

/** Apply or remove proxy on a single partition session.
 *  Chromium's SOCKS5 sends hostnames to the proxy for DNS resolution through the
 *  tunnel. The empty proxyBypassRules ensures no traffic bypasses the proxy. */
async function applyProxyToPartition(partition: string, proxyPort: number | null): Promise<void> {
  const ses = session.fromPartition(partition)
  if (proxyPort) {
    await ses.setProxy({ proxyRules: `socks5://127.0.0.1:${proxyPort}`, proxyBypassRules: '' })
  } else {
    await ses.setProxy({})
  }

  // Prevent WebRTC from leaking the real IP when proxied — this is the #1 cause
  // of Cloudflare challenges through VPN. The API is on webContents, not session,
  // so we apply it to every webContents using this partition.
  const policy = proxyPort ? 'disable_non_proxied_udp' : 'default'
  for (const wc of webContents.getAllWebContents()) {
    // Match webview webContents whose session uses this partition
    if (wc.getType() === 'webview' && wc.session === ses) {
      wc.setWebRTCIPHandlingPolicy(policy)
    }
  }
}

/** Apply proxy settings for all services according to vpnServiceMap */
async function applyAllServiceProxies(): Promise<void> {
  const services: ServiceConfig[] = store.get('services')
  const serviceMap: Record<string, boolean> = store.get('vpnServiceMap')
  const port = vpnProxy?.isRunning ? vpnProxy.port : null

  await Promise.all(
    services.map((svc) => {
      const shouldProxy = port && serviceMap[svc.id] === true
      return applyProxyToPartition(svc.partition, shouldProxy ? port : null)
    })
  )
}

/** Clear proxy from all service partitions */
async function clearAllProxies(): Promise<void> {
  const services: ServiceConfig[] = store.get('services')
  await Promise.all(services.map((svc) => applyProxyToPartition(svc.partition, null)))
}

export function getVpnStatus(): { status: VpnStatus; port: number } {
  return {
    status: vpnProxy?.status ?? 'disconnected',
    port: vpnProxy?.port ?? 0
  }
}

/**
 * Start VPN proxy and apply per-service rules. Called from IPC or auto-reconnect.
 */
export async function vpnConnect(
  accessKey: string
): Promise<{ success: boolean; error?: string; port?: number }> {
  // Stop existing proxy if running
  if (vpnProxy) {
    vpnProxy.stop()
    vpnProxy = null
  }

  try {
    const config = parseShadowsocksUri(accessKey)
    vpnProxy = new ShadowsocksProxy(config)

    // Listen for runtime errors (e.g. cipher failures during relay) so they
    // don't become uncaught exceptions and so the renderer can be notified.
    vpnProxy.on('error', (err) => {
      console.error('[VPN] Proxy error:', err)
    })

    const port = await vpnProxy.start(0) // auto-pick port

    // Persist
    store.set('vpnAccessKey', accessKey)
    store.set('vpnEnabled', true)

    // Apply proxy to enabled services
    await applyAllServiceProxies()

    return { success: true, port }
  } catch (err) {
    vpnProxy = null
    const message = err instanceof Error ? err.message : String(err)
    return { success: false, error: message }
  }
}

export async function vpnDisconnect(): Promise<void> {
  if (vpnProxy) {
    vpnProxy.stop()
    vpnProxy = null
  }
  store.set('vpnEnabled', false)
  await clearAllProxies()
}

/**
 * Fetch a site's favicon and return it as a base64 data-URL.
 * Tries Google's favicon service first (most reliable), then falls back to /favicon.ico.
 */
async function fetchFavicon(siteUrl: string): Promise<string | null> {
  let domain: string
  try {
    const urlObj = new URL(siteUrl.startsWith('http') ? siteUrl : `https://${siteUrl}`)
    domain = urlObj.hostname
  } catch {
    return null
  }

  // Strategy 1: Google favicon service (reliable, always returns a PNG)
  try {
    const googleUrl = `https://www.google.com/s2/favicons?domain=${domain}&sz=128`
    const response = await net.fetch(googleUrl)
    if (response.ok) {
      const buffer = Buffer.from(await response.arrayBuffer())
      // Google returns a default globe icon (very small) when no favicon found;
      // only accept if the image is reasonably sized (> 1 KB)
      if (buffer.length > 1024) {
        const contentType = response.headers.get('content-type') || 'image/png'
        return `data:${contentType};base64,${buffer.toString('base64')}`
      }
    }
  } catch {
    /* continue to fallback */
  }

  // Strategy 2: Direct /favicon.ico
  try {
    const origin = new URL(siteUrl.startsWith('http') ? siteUrl : `https://${siteUrl}`).origin
    const response = await net.fetch(`${origin}/favicon.ico`)
    if (response.ok) {
      const buffer = Buffer.from(await response.arrayBuffer())
      if (buffer.length > 0) {
        const contentType = response.headers.get('content-type') || 'image/x-icon'
        return `data:${contentType};base64,${buffer.toString('base64')}`
      }
    }
  } catch {
    /* no favicon available */
  }

  return null
}

export function registerIpcHandlers(mainWindow: BrowserWindow): void {
  // --- Service Management ---
  ipcMain.handle('get-services', () => {
    return store.get('services')
  })

  ipcMain.handle('set-services', (_event, services: ServiceConfig[]) => {
    store.set('services', services)
    updateTrayMenu(mainWindow)
    return true
  })

  ipcMain.handle('get-active-service', () => {
    return store.get('activeServiceId')
  })

  ipcMain.handle('set-active-service', (_event, serviceId: string) => {
    store.set('activeServiceId', serviceId)
    return true
  })

  // --- Settings ---
  ipcMain.handle('get-settings', () => {
    return {
      ollamaMode: store.get('ollamaMode'),
      ollamaUrl: store.get('ollamaUrl'),
      ollamaModel: store.get('ollamaModel'),
      theme: store.get('theme'),
      launchAtLogin: store.get('launchAtLogin'),
      startMinimized: store.get('startMinimized'),
      notificationsEnabled: store.get('notificationsEnabled'),
      serviceNotifications: store.get('serviceNotifications')
    }
  })

  ipcMain.handle('set-setting', (_event, key: string, value: unknown) => {
    store.set(key as keyof typeof store.store, value as never)
    return true
  })

  // --- Notifications ---
  ipcMain.on(
    'show-notification',
    (_event, { serviceId, serviceName, title, body }: {
      serviceId: string
      serviceName: string
      title: string
      body: string
    }) => {
      showNotification(serviceId, serviceName, title, body, mainWindow)
    }
  )

  ipcMain.on(
    'update-unread-count',
    (_event, { serviceId, count }: { serviceId: string; count: number }) => {
      updateUnreadCount(serviceId, count, mainWindow)
      updateTrayMenu(mainWindow)
    }
  )

  ipcMain.handle('get-unread-counts', () => {
    return getServiceUnreadCounts()
  })

  // --- AI / Ollama ---
  ipcMain.handle('ai-check-connection', async () => {
    return checkOllamaConnection()
  })

  ipcMain.handle('ai-list-models', async () => {
    return listModels()
  })

  ipcMain.handle('ai-summarize', async (_event, chatContent: string) => {
    try {
      return { success: true, result: await summarizeMessages(chatContent) }
    } catch (error) {
      return { success: false, error: String(error) }
    }
  })

  ipcMain.handle('ai-smart-reply', async (_event, chatContent: string) => {
    try {
      return { success: true, result: await generateSmartReplies(chatContent) }
    } catch (error) {
      return { success: false, error: String(error) }
    }
  })

  ipcMain.handle('ai-search', async (_event, query: string, chatContent: string) => {
    try {
      return { success: true, result: await searchWithAI(query, chatContent) }
    } catch (error) {
      return { success: false, error: String(error) }
    }
  })

  // --- Ollama Model Management ---
  ipcMain.handle('ollama-pull-model', async (_event, modelName: string) => {
    try {
      const result = await pullModel(modelName, (progress: PullProgress) => {
        mainWindow.webContents.send('ollama-pull-progress', progress)
      })
      return result
    } catch (error) {
      return { success: false, error: String(error) }
    }
  })

  ipcMain.handle('ollama-cancel-pull', () => {
    cancelPull()
    return { success: true }
  })

  ipcMain.handle('ollama-delete-model', async (_event, modelName: string) => {
    return deleteModel(modelName)
  })

  ipcMain.handle('ollama-server-status', () => {
    return { status: getServerStatus() }
  })

  // --- Favicon ---
  ipcMain.handle('fetch-favicon', async (_event, siteUrl: string) => {
    return fetchFavicon(siteUrl)
  })

  // --- Clear Cache ---

  // Helper: wrap a promise with a timeout so it never hangs
  function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | void> {
    return Promise.race([
      promise,
      new Promise<void>((resolve) => setTimeout(resolve, ms))
    ])
  }

  async function clearPartition(partition: string): Promise<void> {
    const ses = session.fromPartition(partition)
    // clearStorageData() with no options clears everything (cookies, localStorage, indexedDB, etc.)
    await withTimeout(ses.clearStorageData().catch(() => {}), 5000)
    await withTimeout(ses.clearCache().catch(() => {}), 5000)
  }

  ipcMain.handle('clear-service-cache', async (_event, partition: string) => {
    try {
      await clearPartition(partition)
      return { success: true }
    } catch (error) {
      return { success: false, error: String(error) }
    }
  })

  ipcMain.handle('clear-all-cache', async () => {
    try {
      const services: ServiceConfig[] = store.get('services')
      await Promise.all(services.map((svc) => clearPartition(svc.partition)))
      return { success: true }
    } catch (error) {
      return { success: false, error: String(error) }
    }
  })

  // --- Window bounds persistence ---
  ipcMain.on('save-window-bounds', (_event, bounds: { x: number; y: number; width: number; height: number }) => {
    store.set('windowBounds', bounds)
  })

  // --- VPN / Outline ---
  ipcMain.handle('vpn-connect', async (_event, accessKey: string) => {
    return vpnConnect(accessKey)
  })

  ipcMain.handle('vpn-disconnect', async () => {
    await vpnDisconnect()
    return { success: true }
  })

  ipcMain.handle('vpn-status', () => {
    return {
      ...getVpnStatus(),
      accessKey: store.get('vpnAccessKey'),
      serviceMap: store.get('vpnServiceMap')
    }
  })

  ipcMain.handle('vpn-set-service', async (_event, serviceId: string, enabled: boolean) => {
    const serviceMap = store.get('vpnServiceMap')
    serviceMap[serviceId] = enabled
    store.set('vpnServiceMap', serviceMap)

    // Apply immediately if proxy is running
    const services: ServiceConfig[] = store.get('services')
    const svc = services.find((s) => s.id === serviceId)
    if (svc && vpnProxy?.isRunning) {
      await applyProxyToPartition(svc.partition, enabled ? vpnProxy.port : null)
    }

    // Tell renderer to reload the webview so connections use the new proxy
    mainWindow.webContents.send('reload-service-webview', serviceId)

    return { success: true }
  })

  ipcMain.handle('vpn-save-key', (_event, accessKey: string) => {
    store.set('vpnAccessKey', accessKey)
    return { success: true }
  })
}
