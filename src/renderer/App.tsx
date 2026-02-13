import { useEffect } from 'react'
import { useAppStore } from './stores/app-store'
import Sidebar from './components/Sidebar'
import WebViewContainer, { BROWSER_SERVICE_ID } from './components/WebViewContainer'
import AddressBar from './components/AddressBar'
import Settings from './components/Settings'
import AIPanel from './components/AIPanel'
import QuickSwitcher from './components/QuickSwitcher'
import ShortcutsOverlay from './components/ShortcutsOverlay'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'

const api = typeof window !== 'undefined' ? window.electronAPI : undefined

export default function App() {
  const {
    setServices,
    activeServiceId,
    setActiveServiceId,
    setSettings,
    setUnreadCount,
    showSettings,
    setOllamaConnected,
    setOllamaModels,
    settings,
    setUpdateChecking,
    setUpdateAvailable,
    setUpdateDownloading,
    setUpdateDownloadProgress,
    setUpdateReady,
    setUpdateError
  } = useAppStore()

  const showAddressBar = activeServiceId === BROWSER_SERVICE_ID && !showSettings

  // Central keyboard shortcut handler
  useKeyboardShortcuts()

  // Initialize app state from the main process
  useEffect(() => {
    if (!api) return

    async function init() {
      const [services, activeId, settings, unreadCounts] = await Promise.all([
        api!.getServices(),
        api!.getActiveService(),
        api!.getSettings(),
        api!.getUnreadCounts()
      ])

      setServices(services)
      setActiveServiceId(activeId)
      setSettings(settings)

      // Restore unread counts
      Object.entries(unreadCounts).forEach(([serviceId, count]) => {
        setUnreadCount(serviceId, count)
      })

      // Check Ollama connection
      const connected = await api!.aiCheckConnection()
      setOllamaConnected(connected)
      if (connected) {
        const models = await api!.aiListModels()
        setOllamaModels(models)
      }
    }

    init()
  }, [])

  // Listen for service switch events from main process (tray, notifications)
  useEffect(() => {
    if (!api) return

    api.onSwitchService((serviceId) => {
      setActiveServiceId(serviceId)
    })

    api.onUnreadCountUpdated((data) => {
      setUnreadCount(data.serviceId, data.count)
    })

    // Auto-update events
    api.onUpdateChecking(() => {
      setUpdateChecking(true)
    })

    api.onUpdateAvailable((data) => {
      setUpdateAvailable(true, data.version)
    })

    api.onUpdateNotAvailable(() => {
      setUpdateChecking(false)
      setUpdateAvailable(false)
    })

    api.onUpdateDownloadProgress((data) => {
      setUpdateDownloading(true)
      setUpdateDownloadProgress(data.percent)
    })

    api.onUpdateDownloaded((data) => {
      setUpdateReady(true)
      setUpdateAvailable(true, data.version)
    })

    api.onUpdateError((data) => {
      setUpdateError(data.message)
    })

    // VPN: reload webview when proxy setting changes for a service
    api.onReloadServiceWebview((serviceId) => {
      window.dispatchEvent(
        new CustomEvent('reload-webview', { detail: { serviceId } })
      )
    })
  }, [])

  // Apply theme to document
  useEffect(() => {
    const root = document.documentElement

    const applyTheme = (theme: string) => {
      if (theme === 'light') {
        root.classList.add('theme-light')
      } else if (theme === 'dark') {
        root.classList.remove('theme-light')
      } else {
        // system
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
        if (prefersDark) {
          root.classList.remove('theme-light')
        } else {
          root.classList.add('theme-light')
        }
      }
    }

    applyTheme(settings.theme)

    // Listen for system theme changes when in 'system' mode
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    const handleChange = () => {
      if (useAppStore.getState().settings.theme === 'system') {
        applyTheme('system')
      }
    }
    mediaQuery.addEventListener('change', handleChange)
    return () => mediaQuery.removeEventListener('change', handleChange)
  }, [settings.theme])

  // Periodically check Ollama connection
  useEffect(() => {
    if (!api) return
    const interval = setInterval(async () => {
      const connected = await api.aiCheckConnection()
      setOllamaConnected(connected)
    }, 30000)
    return () => clearInterval(interval)
  }, [])

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--color-bg-app)]">
      <Sidebar />

      {/* Content area: webviews + settings stacked with absolute positioning */}
      <div className="flex-1 min-w-0 h-full flex flex-col relative">
        {/* Address bar for browser mode */}
        {showAddressBar && <AddressBar />}

        {/* WebViewContainer is always mounted (hidden when settings shown) */}
        <div
          className="flex-1 min-h-0 relative"
          style={{
            visibility: showSettings ? 'hidden' : 'visible',
            zIndex: showSettings ? 0 : 1
          }}
        >
          <WebViewContainer />
        </div>

        {/* Settings overlays the webview area */}
        {showSettings && (
          <div className="absolute inset-0" style={{ zIndex: 2 }}>
            <Settings />
          </div>
        )}
      </div>

      {/* AI Panel sits to the right, outside the content area */}
      <AIPanel />

      {/* Overlays */}
      <QuickSwitcher />
      <ShortcutsOverlay />
    </div>
  )
}
