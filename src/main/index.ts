import { app, BrowserWindow, shell, session } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import store from './store'
import { registerIpcHandlers } from './ipc-handlers'
import { createTray, destroyTray } from './tray'
import { initAutoUpdater } from './updater'

let mainWindow: BrowserWindow | null = null

function createWindow(): BrowserWindow {
  const bounds = store.get('windowBounds')

  mainWindow = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    minWidth: 800,
    minHeight: 600,
    title: 'Unified Chat',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 12, y: 12 },
    backgroundColor: '#0f0f14',
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true
    }
  })

  mainWindow.on('ready-to-show', () => {
    if (!store.get('startMinimized')) {
      mainWindow!.show()
    }
  })

  // Persist window bounds
  mainWindow.on('resize', saveBounds)
  mainWindow.on('move', saveBounds)

  // Open external links in browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  // Set a modern Chrome user agent for all sessions so services don't block us
  const chromeUA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
  session.defaultSession.setUserAgent(chromeUA)

  // Also set user agent on all partition sessions used by webviews
  const services = store.get('services')
  for (const svc of services) {
    const ses = session.fromPartition(svc.partition)
    ses.setUserAgent(chromeUA)
    ses.setPermissionRequestHandler((_webContents, permission, callback) => {
      const allowed = ['notifications', 'media', 'mediaKeySystem', 'geolocation', 'clipboard-read', 'clipboard-sanitized-write']
      callback(allowed.includes(permission))
    })
  }

  // Set permissive permissions for webviews (notifications, media, etc.)
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    const allowedPermissions = ['notifications', 'media', 'mediaKeySystem', 'geolocation', 'clipboard-read', 'clipboard-sanitized-write']
    callback(allowedPermissions.includes(permission))
  })

  // Load the renderer
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return mainWindow
}

let boundsTimer: ReturnType<typeof setTimeout> | null = null
function saveBounds(): void {
  if (boundsTimer) clearTimeout(boundsTimer)
  boundsTimer = setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      store.set('windowBounds', mainWindow.getBounds())
    }
  }, 500)
}

app.whenReady().then(() => {
  // Set app user model id
  electronApp.setAppUserModelId('com.unifiedchat.app')

  // Watch for shortcut optimization
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // Intercept new-window requests from webview webContents so they don't
  // spawn separate Electron windows. Internal navigations stay in the
  // webview; truly external URLs open in the system browser.
  app.on('web-contents-created', (_event, contents) => {
    if (contents.getType() === 'webview') {
      contents.setWindowOpenHandler(({ url }) => {
        // Allow Google auth / accounts flows to open as they must in a popup
        // for OAuth, but most in-app navigations should stay in the webview.
        try {
          const parsedUrl = new URL(url)
          const host = parsedUrl.hostname

          // Common auth / SSO domains that need a popup
          const authDomains = [
            'accounts.google.com',
            'login.microsoftonline.com',
            'login.live.com',
            'appleid.apple.com',
            'github.com/login',
            'auth0.com'
          ]
          const isAuthDomain = authDomains.some(
            (d) => host === d || host.endsWith('.' + d)
          )
          if (isAuthDomain) {
            // Open auth pages in the system browser so credentials work properly
            shell.openExternal(url)
            return { action: 'deny' }
          }

          // For same-origin or service-related URLs, navigate the webview itself
          const senderUrl = contents.getURL()
          const senderHost = new URL(senderUrl).hostname
          const senderBaseDomain = senderHost.split('.').slice(-2).join('.')
          const targetBaseDomain = host.split('.').slice(-2).join('.')

          if (senderBaseDomain === targetBaseDomain) {
            // Same service domain -- navigate in place
            contents.loadURL(url)
            return { action: 'deny' }
          }

          // External URL -- open in system browser
          shell.openExternal(url)
          return { action: 'deny' }
        } catch {
          shell.openExternal(url)
          return { action: 'deny' }
        }
      })
    }
  })

  const win = createWindow()
  registerIpcHandlers(win)
  createTray(win)
  initAutoUpdater(win)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      const w = createWindow()
      registerIpcHandlers(w)
    } else if (mainWindow) {
      mainWindow.show()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  destroyTray()
})
