import { ipcMain, BrowserWindow, net } from 'electron'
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
import { updateTrayMenu } from './tray'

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

  // --- Favicon ---
  ipcMain.handle('fetch-favicon', async (_event, siteUrl: string) => {
    return fetchFavicon(siteUrl)
  })

  // --- Window bounds persistence ---
  ipcMain.on('save-window-bounds', (_event, bounds: { x: number; y: number; width: number; height: number }) => {
    store.set('windowBounds', bounds)
  })
}
