import { Tray, Menu, nativeImage, BrowserWindow, app } from 'electron'
import { getTotalUnreadCount } from './notifications'
import store from './store'
import { ServiceConfig } from './services'
import { checkForUpdatesManually } from './updater'

let tray: Tray | null = null

function createTrayIcon(): nativeImage {
  // Create a simple 16x16 tray icon programmatically
  const size = 16
  const canvas = Buffer.alloc(size * size * 4)
  // Draw a simple filled circle (white on transparent)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - size / 2
      const dy = y - size / 2
      const dist = Math.sqrt(dx * dx + dy * dy)
      const idx = (y * size + x) * 4
      if (dist < size / 2 - 1) {
        canvas[idx] = 100     // R
        canvas[idx + 1] = 130 // G
        canvas[idx + 2] = 255 // B
        canvas[idx + 3] = 255 // A
      }
    }
  }
  return nativeImage.createFromBuffer(canvas, { width: size, height: size })
}

export function createTray(mainWindow: BrowserWindow): Tray {
  const icon = createTrayIcon()
  tray = new Tray(icon)
  tray.setToolTip('AllInOne Messenger')

  updateTrayMenu(mainWindow)

  tray.on('click', () => {
    if (mainWindow.isVisible()) {
      mainWindow.hide()
    } else {
      mainWindow.show()
      mainWindow.focus()
    }
  })

  return tray
}

export function updateTrayMenu(mainWindow: BrowserWindow): void {
  if (!tray) return

  const services: ServiceConfig[] = store.get('services')
  const enabledServices = services.filter((s) => s.enabled)
  const unreadCount = getTotalUnreadCount()

  const contextMenu = Menu.buildFromTemplate([
    {
      label: `AllInOne Messenger${unreadCount > 0 ? ` (${unreadCount})` : ''}`,
      enabled: false
    },
    { type: 'separator' },
    {
      label: mainWindow.isVisible() ? 'Hide Window' : 'Show Window',
      click: () => {
        if (mainWindow.isVisible()) {
          mainWindow.hide()
        } else {
          mainWindow.show()
          mainWindow.focus()
        }
      }
    },
    { type: 'separator' },
    ...enabledServices.map((service) => ({
      label: service.name,
      click: () => {
        mainWindow.show()
        mainWindow.focus()
        mainWindow.webContents.send('switch-service', service.id)
      }
    })),
    { type: 'separator' },
    {
      label: 'Check for Updates...',
      click: () => {
        checkForUpdatesManually()
      }
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        app.quit()
      }
    }
  ])

  tray.setContextMenu(contextMenu)
}

export function destroyTray(): void {
  if (tray) {
    tray.destroy()
    tray = null
  }
}
