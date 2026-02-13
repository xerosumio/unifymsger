import { Notification, app, BrowserWindow } from 'electron'
import store from './store'

let totalUnreadCount = 0
const serviceUnreadCounts: Record<string, number> = {}

export function showNotification(
  serviceId: string,
  serviceName: string,
  title: string,
  body: string,
  mainWindow: BrowserWindow | null
): void {
  if (!store.get('notificationsEnabled')) return

  const serviceNotifs = store.get('serviceNotifications')
  if (serviceNotifs[serviceId] === false) return

  const notification = new Notification({
    title: `${serviceName}: ${title}`,
    body,
    silent: false
  })

  notification.on('click', () => {
    if (mainWindow) {
      mainWindow.show()
      mainWindow.focus()
      mainWindow.webContents.send('switch-service', serviceId)
    }
  })

  notification.show()
}

export function updateUnreadCount(
  serviceId: string,
  count: number,
  mainWindow: BrowserWindow | null
): void {
  serviceUnreadCounts[serviceId] = count
  totalUnreadCount = Object.values(serviceUnreadCounts).reduce((a, b) => a + b, 0)

  // Update dock badge on macOS
  if (process.platform === 'darwin') {
    app.dock.setBadge(totalUnreadCount > 0 ? String(totalUnreadCount) : '')
  }

  // Notify renderer of badge update
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('unread-count-updated', {
      serviceId,
      count,
      total: totalUnreadCount
    })
  }
}

export function getTotalUnreadCount(): number {
  return totalUnreadCount
}

export function getServiceUnreadCounts(): Record<string, number> {
  return { ...serviceUnreadCounts }
}
