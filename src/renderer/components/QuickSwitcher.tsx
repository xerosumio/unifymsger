import { useEffect, useRef, useState, useMemo } from 'react'
import { useAppStore, type ServiceConfig } from '../stores/app-store'
import { SERVICE_ICONS } from './ServiceIcon'
import { Search } from 'lucide-react'

const api = typeof window !== 'undefined' ? window.electronAPI : undefined

export default function QuickSwitcher() {
  const { showQuickSwitcher, setShowQuickSwitcher, services, setActiveServiceId, setShowSettings } =
    useAppStore()

  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const enabledServices = useMemo(() => services.filter((s) => s.enabled), [services])

  const filtered = useMemo(() => {
    if (!query.trim()) return enabledServices
    const q = query.toLowerCase()
    return enabledServices.filter(
      (s) => s.name.toLowerCase().includes(q) || s.url.toLowerCase().includes(q)
    )
  }, [enabledServices, query])

  // Reset state when opening
  useEffect(() => {
    if (showQuickSwitcher) {
      setQuery('')
      setSelectedIndex(0)
      // Focus input after render
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [showQuickSwitcher])

  // Keep selected index in bounds
  useEffect(() => {
    if (selectedIndex >= filtered.length) {
      setSelectedIndex(Math.max(0, filtered.length - 1))
    }
  }, [filtered.length, selectedIndex])

  // Scroll selected item into view
  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const item = list.children[selectedIndex] as HTMLElement | undefined
    item?.scrollIntoView({ block: 'nearest' })
  }, [selectedIndex])

  const selectService = (service: ServiceConfig) => {
    setActiveServiceId(service.id)
    setShowSettings(false)
    setShowQuickSwitcher(false)
    api?.setActiveService(service.id)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        setSelectedIndex((i) => (i < filtered.length - 1 ? i + 1 : 0))
        break
      case 'ArrowUp':
        e.preventDefault()
        setSelectedIndex((i) => (i > 0 ? i - 1 : filtered.length - 1))
        break
      case 'Enter':
        e.preventDefault()
        if (filtered[selectedIndex]) {
          selectService(filtered[selectedIndex])
        }
        break
      case 'Escape':
        e.preventDefault()
        setShowQuickSwitcher(false)
        break
    }
  }

  if (!showQuickSwitcher) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh]"
      onClick={() => setShowQuickSwitcher(false)}
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />

      {/* Modal */}
      <div
        className="relative w-full max-w-md bg-[var(--color-bg-surface)] border border-[var(--color-border)] rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Search input */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--color-border)]">
          <Search className="w-5 h-5 text-[var(--color-text-muted)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setSelectedIndex(0)
            }}
            placeholder="Switch to service..."
            className="flex-1 bg-transparent text-sm text-[var(--color-text-primary)] placeholder-[var(--color-text-faint)] outline-none"
          />
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium text-[var(--color-text-faint)] bg-[var(--color-bg-hover)] border border-[var(--color-border)] rounded">
            ESC
          </kbd>
        </div>

        {/* Results list */}
        <div ref={listRef} className="max-h-[320px] overflow-y-auto py-1">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-[var(--color-text-muted)]">
              No services found
            </div>
          ) : (
            filtered.map((service, index) => (
              <button
                key={service.id}
                onClick={() => selectService(service)}
                onMouseEnter={() => setSelectedIndex(index)}
                className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors ${
                  index === selectedIndex
                    ? 'bg-indigo-600/15 text-[var(--color-text-bright)]'
                    : 'text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)]'
                }`}
              >
                {/* Service icon */}
                <div className="w-8 h-8 rounded-lg bg-[var(--color-bg-hover)] flex items-center justify-center shrink-0 text-[var(--color-text-secondary)]">
                  {service.iconUrl ? (
                    <img
                      src={service.iconUrl}
                      alt={service.name}
                      className="w-5 h-5 rounded-sm object-contain"
                    />
                  ) : (
                    <div className="w-5 h-5">
                      {SERVICE_ICONS[service.icon] || SERVICE_ICONS.custom}
                    </div>
                  )}
                </div>

                {/* Service info */}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{service.name}</p>
                  <p className="text-xs text-[var(--color-text-muted)] truncate">{service.url}</p>
                </div>

                {/* Index hint */}
                {index < 9 && (
                  <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium text-[var(--color-text-faint)] bg-[var(--color-bg-hover)] border border-[var(--color-border)] rounded">
                    {index + 1}
                  </kbd>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
