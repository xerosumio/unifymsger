import { useState, useEffect, useRef, KeyboardEvent } from 'react'
import { ArrowLeft, ArrowRight, RotateCw, Lock } from 'lucide-react'
import { useAppStore } from '../stores/app-store'

export default function AddressBar() {
  const { browserUrl, browserCanGoBack, browserCanGoForward, browserTitle } = useAppStore()
  const [inputValue, setInputValue] = useState(browserUrl)
  const [isFocused, setIsFocused] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  // Sync input with store URL when not editing
  useEffect(() => {
    if (!isFocused) {
      setInputValue(browserUrl)
    }
  }, [browserUrl, isFocused])

  const handleNavigate = () => {
    let url = inputValue.trim()
    if (!url) return

    // Add protocol if missing
    if (!/^https?:\/\//i.test(url)) {
      // If it looks like a domain (contains a dot), add https://
      // Otherwise treat as a search query
      if (/^[\w-]+(\.[\w-]+)+/.test(url)) {
        url = 'https://' + url
      } else {
        url = `https://www.google.com/search?q=${encodeURIComponent(url)}`
      }
    }

    setInputValue(url)
    window.dispatchEvent(new CustomEvent('browser-navigate', { detail: { url } }))
    inputRef.current?.blur()
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleNavigate()
    } else if (e.key === 'Escape') {
      setInputValue(browserUrl)
      inputRef.current?.blur()
    }
  }

  const handleFocus = () => {
    setIsFocused(true)
    // Select all text on focus for easy replacement
    setTimeout(() => inputRef.current?.select(), 0)
  }

  const handleBlur = () => {
    setIsFocused(false)
  }

  const goBack = () => window.dispatchEvent(new CustomEvent('browser-go-back'))
  const goForward = () => window.dispatchEvent(new CustomEvent('browser-go-forward'))
  const reload = () => window.dispatchEvent(new CustomEvent('browser-reload'))

  const isHttps = browserUrl.startsWith('https://')

  return (
    <div className="flex items-center gap-1.5 h-[40px] px-2 bg-[var(--color-bg-surface)] border-b border-[var(--color-border-strong)] shrink-0">
      {/* Navigation buttons */}
      <button
        onClick={goBack}
        disabled={!browserCanGoBack}
        className="flex items-center justify-center w-7 h-7 rounded-md transition-colors disabled:opacity-30 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)] disabled:hover:bg-transparent disabled:hover:text-[var(--color-text-muted)]"
        title="Back"
      >
        <ArrowLeft className="w-4 h-4" />
      </button>

      <button
        onClick={goForward}
        disabled={!browserCanGoForward}
        className="flex items-center justify-center w-7 h-7 rounded-md transition-colors disabled:opacity-30 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)] disabled:hover:bg-transparent disabled:hover:text-[var(--color-text-muted)]"
        title="Forward"
      >
        <ArrowRight className="w-4 h-4" />
      </button>

      <button
        onClick={reload}
        className="flex items-center justify-center w-7 h-7 rounded-md transition-colors text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)]"
        title="Reload"
      >
        <RotateCw className="w-3.5 h-3.5" />
      </button>

      {/* URL bar */}
      <div className="flex-1 flex items-center h-[28px] rounded-md bg-[var(--color-bg-app)] border border-[var(--color-border-strong)] px-2.5 gap-1.5 min-w-0 focus-within:border-indigo-500/50 transition-colors">
        {!isFocused && isHttps && (
          <Lock className="w-3 h-3 text-emerald-400 shrink-0" />
        )}
        <input
          ref={inputRef}
          type="text"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={handleFocus}
          onBlur={handleBlur}
          placeholder="Search or enter URL"
          className="flex-1 bg-transparent text-[13px] text-[var(--color-text-primary)] placeholder:text-[var(--color-text-faint)] outline-none min-w-0"
          spellCheck={false}
        />
      </div>

      {/* Page title (subtle, only when not focused) */}
      {!isFocused && browserTitle && (
        <span className="text-[11px] text-[var(--color-text-faint)] truncate max-w-[200px] hidden lg:block">
          {browserTitle}
        </span>
      )}
    </div>
  )
}
