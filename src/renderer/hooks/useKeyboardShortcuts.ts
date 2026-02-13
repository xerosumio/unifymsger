import { useEffect } from 'react'
import { useAppStore } from '../stores/app-store'
import { DEFAULT_SHORTCUTS, matchesShortcut, getEffectiveBinding } from '../lib/shortcuts'

const api = typeof window !== 'undefined' ? window.electronAPI : undefined

/**
 * Central keyboard shortcut handler.
 * Reads user overrides from the store, merges with defaults,
 * and dispatches the matching action for each shortcut.
 */
export function useKeyboardShortcuts() {
  const settings = useAppStore((s) => s.settings)
  const showAIPanel = useAppStore((s) => s.showAIPanel)
  const showSettings = useAppStore((s) => s.showSettings)
  const showQuickSwitcher = useAppStore((s) => s.showQuickSwitcher)
  const showShortcutsOverlay = useAppStore((s) => s.showShortcutsOverlay)

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const tagName = target?.tagName?.toLowerCase() ?? ''
      const isEditable =
        tagName === 'input' || tagName === 'textarea' || target?.isContentEditable === true

      const overrides = settings.keyboardShortcuts ?? {}

      // We iterate all defined shortcuts and test against the event
      for (const shortcut of DEFAULT_SHORTCUTS) {
        const binding = getEffectiveBinding(shortcut.id, overrides)
        if (!binding) continue
        if (!matchesShortcut(e, binding)) continue

        // Escape always works; other shortcuts are suppressed while editing
        if (shortcut.id !== 'close-overlay' && isEditable) continue

        e.preventDefault()

        // Dispatch action
        const store = useAppStore.getState()

        switch (shortcut.id) {
          // ---- Navigation: service 1-9 ----
          case 'service-1':
          case 'service-2':
          case 'service-3':
          case 'service-4':
          case 'service-5':
          case 'service-6':
          case 'service-7':
          case 'service-8':
          case 'service-9': {
            const index = parseInt(shortcut.id.replace('service-', ''), 10) - 1
            const enabled = store.services.filter((s) => s.enabled)
            if (index < enabled.length) {
              store.setActiveServiceId(enabled[index].id)
              store.setShowSettings(false)
              api?.setActiveService(enabled[index].id)
            }
            return
          }

          // ---- Navigation: next / prev service ----
          case 'next-service':
          case 'prev-service': {
            const enabled = store.services.filter((s) => s.enabled)
            if (enabled.length === 0) return
            const currentIdx = enabled.findIndex((s) => s.id === store.activeServiceId)
            let nextIdx: number
            if (shortcut.id === 'next-service') {
              nextIdx = currentIdx < enabled.length - 1 ? currentIdx + 1 : 0
            } else {
              nextIdx = currentIdx > 0 ? currentIdx - 1 : enabled.length - 1
            }
            store.setActiveServiceId(enabled[nextIdx].id)
            store.setShowSettings(false)
            api?.setActiveService(enabled[nextIdx].id)
            return
          }

          // ---- Navigation: quick switcher ----
          case 'quick-switcher':
            store.setShowQuickSwitcher(!store.showQuickSwitcher)
            return

          // ---- App: settings ----
          case 'settings':
            store.setShowSettings(!store.showSettings)
            return

          // ---- App: reload service ----
          case 'reload-service':
            window.dispatchEvent(new CustomEvent('reload-active-webview'))
            return

          // ---- App: show shortcuts ----
          case 'show-shortcuts':
            store.setShowShortcutsOverlay(!store.showShortcutsOverlay)
            return

          // ---- App: close overlay ----
          case 'close-overlay': {
            // Close in priority order: quick switcher > shortcuts overlay > settings > AI panel
            if (store.showQuickSwitcher) {
              store.setShowQuickSwitcher(false)
            } else if (store.showShortcutsOverlay) {
              store.setShowShortcutsOverlay(false)
            } else if (store.showSettings) {
              store.setShowSettings(false)
            } else if (store.showAIPanel) {
              store.setShowAIPanel(false)
            }
            return
          }

          // ---- AI: toggle panel ----
          case 'toggle-ai':
            store.setShowAIPanel(!store.showAIPanel)
            return
        }
      }
    }

    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [settings.keyboardShortcuts, showAIPanel, showSettings, showQuickSwitcher, showShortcutsOverlay])
}
