import { useEffect, useRef } from 'react'
import { useAppStore } from '../stores/app-store'
import {
  DEFAULT_SHORTCUTS,
  CATEGORY_LABELS,
  formatBinding,
  getEffectiveBinding,
  type ShortcutDefinition
} from '../lib/shortcuts'
import { X } from 'lucide-react'

export default function ShortcutsOverlay() {
  const { showShortcutsOverlay, setShowShortcutsOverlay, settings } = useAppStore()
  const panelRef = useRef<HTMLDivElement>(null)

  // Close on Escape (handled by the hook already, but also close on outside click)
  useEffect(() => {
    if (!showShortcutsOverlay) return
    const handleClick = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setShowShortcutsOverlay(false)
      }
    }
    // Delay to avoid immediate close from the triggering click
    const timer = setTimeout(() => {
      document.addEventListener('mousedown', handleClick)
    }, 100)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('mousedown', handleClick)
    }
  }, [showShortcutsOverlay, setShowShortcutsOverlay])

  if (!showShortcutsOverlay) return null

  const overrides = settings.keyboardShortcuts ?? {}

  // Group shortcuts by category
  const grouped = DEFAULT_SHORTCUTS.reduce<
    Record<ShortcutDefinition['category'], ShortcutDefinition[]>
  >(
    (acc, s) => {
      acc[s.category].push(s)
      return acc
    },
    { navigation: [], app: [], ai: [] }
  )

  const categories: ShortcutDefinition['category'][] = ['navigation', 'app', 'ai']

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />

      {/* Modal */}
      <div
        ref={panelRef}
        className="relative w-full max-w-lg bg-[var(--color-bg-surface)] border border-[var(--color-border)] rounded-2xl shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--color-border)]">
          <h2 className="text-lg font-semibold text-[var(--color-text-bright)]">
            Keyboard Shortcuts
          </h2>
          <button
            onClick={() => setShowShortcutsOverlay(false)}
            className="p-1.5 rounded-lg text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-4 max-h-[60vh] overflow-y-auto space-y-5">
          {categories.map((cat) => {
            const shortcuts = grouped[cat]
            if (shortcuts.length === 0) return null
            return (
              <div key={cat}>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)] mb-2">
                  {CATEGORY_LABELS[cat]}
                </h3>
                <div className="space-y-0.5">
                  {shortcuts.map((shortcut) => {
                    const binding = getEffectiveBinding(shortcut.id, overrides)
                    return (
                      <div
                        key={shortcut.id}
                        className="flex items-center justify-between py-2 px-3 rounded-lg hover:bg-[var(--color-bg-hover)] transition-colors"
                      >
                        <span className="text-sm text-[var(--color-text-primary)]">
                          {shortcut.label}
                        </span>
                        <ShortcutBadge binding={binding} />
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-[var(--color-border)] text-center">
          <p className="text-xs text-[var(--color-text-faint)]">
            Customize shortcuts in Settings &rarr; Shortcuts
          </p>
        </div>
      </div>
    </div>
  )
}

function ShortcutBadge({ binding }: { binding: string }) {
  const formatted = formatBinding(binding)
  const isMac =
    typeof navigator !== 'undefined'
      ? navigator.platform.toUpperCase().indexOf('MAC') >= 0
      : false

  // On Mac, show each modifier as its own badge; on other platforms show the full combo
  if (isMac) {
    // Split on empty string between symbols/key parts won't work well,
    // so just show the whole formatted string as one badge
    return (
      <kbd className="inline-flex items-center gap-0.5 px-2 py-1 text-xs font-medium text-[var(--color-text-secondary)] bg-[var(--color-bg-hover)] border border-[var(--color-border)] rounded-md">
        {formatted}
      </kbd>
    )
  }

  // Non-mac: split on "+" and render each part
  const parts = formatted.split('+')
  return (
    <span className="inline-flex items-center gap-1">
      {parts.map((part, i) => (
        <kbd
          key={i}
          className="inline-flex items-center px-1.5 py-0.5 text-xs font-medium text-[var(--color-text-secondary)] bg-[var(--color-bg-hover)] border border-[var(--color-border)] rounded"
        >
          {part}
        </kbd>
      ))}
    </span>
  )
}
