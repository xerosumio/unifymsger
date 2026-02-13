import { autoUpdater, UpdateInfo } from 'electron-updater'
import { BrowserWindow, ipcMain } from 'electron'
import { is } from '@electron-toolkit/utils'

let mainWindow: BrowserWindow | null = null

// How often to check for updates automatically (4 hours)
const AUTO_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000

/**
 * Initialize the auto-updater. Call once after the main window is created.
 */
export function initAutoUpdater(win: BrowserWindow): void {
  mainWindow = win

  // Don't auto-download – let the user decide
  autoUpdater.autoDownload = false
  // Install on quit if an update was downloaded but not yet installed
  autoUpdater.autoInstallOnAppQuit = true

  // In development, skip actual update checks (no published releases to find)
  if (is.dev) {
    console.log('[updater] Skipping auto-update in development mode')
    return
  }

  // --- Event handlers ---

  autoUpdater.on('checking-for-update', () => {
    sendToRenderer('update-checking', null)
  })

  autoUpdater.on('update-available', (info: UpdateInfo) => {
    sendToRenderer('update-available', {
      version: info.version,
      releaseDate: info.releaseDate
    })
  })

  autoUpdater.on('update-not-available', (_info: UpdateInfo) => {
    sendToRenderer('update-not-available', null)
  })

  autoUpdater.on('download-progress', (progress) => {
    sendToRenderer('update-download-progress', {
      percent: Math.round(progress.percent),
      bytesPerSecond: progress.bytesPerSecond,
      transferred: progress.transferred,
      total: progress.total
    })
  })

  autoUpdater.on('update-downloaded', (info: UpdateInfo) => {
    sendToRenderer('update-downloaded', {
      version: info.version,
      releaseDate: info.releaseDate
    })
  })

  autoUpdater.on('error', (error: Error) => {
    sendToRenderer('update-error', {
      message: error.message
    })
  })

  // --- IPC handlers ---

  ipcMain.handle('check-for-updates', async () => {
    try {
      const result = await autoUpdater.checkForUpdates()
      return { success: true, version: result?.updateInfo?.version ?? null }
    } catch (error) {
      return { success: false, error: String(error) }
    }
  })

  ipcMain.handle('download-update', async () => {
    try {
      await autoUpdater.downloadUpdate()
      return { success: true }
    } catch (error) {
      return { success: false, error: String(error) }
    }
  })

  ipcMain.handle('install-update', () => {
    autoUpdater.quitAndInstall(false, true)
  })

  // --- Initial check + periodic checks ---

  // Check for updates shortly after launch (give the app time to settle)
  setTimeout(() => {
    autoUpdater.checkForUpdates().catch(() => {
      // Silently fail on startup check
    })
  }, 10_000)

  // Periodic checks
  setInterval(() => {
    autoUpdater.checkForUpdates().catch(() => {
      // Silently fail on periodic checks
    })
  }, AUTO_CHECK_INTERVAL_MS)
}

/**
 * Manually trigger an update check. Can be called from tray menu.
 */
export async function checkForUpdatesManually(): Promise<void> {
  if (is.dev) return
  try {
    await autoUpdater.checkForUpdates()
  } catch {
    // Error is forwarded via the 'error' event
  }
}

function sendToRenderer(channel: string, data: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, data)
  }
}
