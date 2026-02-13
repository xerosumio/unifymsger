import { useState, useEffect, useCallback, useRef } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { useAppStore } from '../stores/app-store'
import {
  X,
  FileText,
  MessageSquare,
  Search,
  Loader2,
  Copy,
  Check,
  Sparkles,
  ChevronDown
} from 'lucide-react'

type AIMode = 'summarize' | 'reply' | 'search'

export default function AIPanel() {
  const {
    showAIPanel,
    setShowAIPanel,
    aiPanelMode,
    setAIPanelMode,
    ollamaConnected,
    activeServiceId
  } = useAppStore()

  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<string>('')
  const [replies, setReplies] = useState<string[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [error, setError] = useState<string>('')
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)
  const [extractedContent, setExtractedContent] = useState('')
  const extractedRef = useRef('')

  // Listen for extracted content from webviews
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail
      const content = detail.content || ''
      extractedRef.current = content
      setExtractedContent(content)
    }
    window.addEventListener('webview-content-extracted', handler)
    return () => window.removeEventListener('webview-content-extracted', handler)
  }, [])

  // Request content extraction when panel opens or mode changes
  const requestContent = useCallback(() => {
    window.dispatchEvent(new Event('request-content-extraction'))
  }, [])

  useEffect(() => {
    if (showAIPanel) {
      requestContent()
    }
  }, [showAIPanel, activeServiceId, requestContent])

  // Helper: ensure content is extracted, retrying if necessary.
  // Uses the ref (not state) so we always see the latest value.
  const ensureContent = async (): Promise<string> => {
    if (extractedRef.current) return extractedRef.current
    // First retry
    requestContent()
    await new Promise((r) => setTimeout(r, 800))
    if (extractedRef.current) return extractedRef.current
    // Second retry with longer wait (for heavy SPAs like Google Chat)
    requestContent()
    await new Promise((r) => setTimeout(r, 1500))
    return extractedRef.current
  }

  const handleSummarize = async () => {
    setLoading(true)
    setError('')
    setResult('')

    const content = await ensureContent()
    if (!content) {
      setError('Could not extract chat content from the current service.')
      setLoading(false)
      return
    }

    const response = await window.electronAPI.aiSummarize(content)
    if (response.success) {
      setResult(response.result || '')
    } else {
      setError(response.error || 'Failed to summarize')
    }
    setLoading(false)
  }

  const handleSmartReply = async () => {
    setLoading(true)
    setError('')
    setReplies([])

    const content = await ensureContent()
    if (!content) {
      setError('Could not extract chat content from the current service.')
      setLoading(false)
      return
    }

    const response = await window.electronAPI.aiSmartReply(content)
    if (response.success && response.result) {
      setReplies(response.result)
    } else {
      setError(response.error || 'Failed to generate replies')
    }
    setLoading(false)
  }

  const handleSearch = async () => {
    if (!searchQuery.trim()) return

    setLoading(true)
    setError('')
    setResult('')

    const content = await ensureContent()
    const response = await window.electronAPI.aiSearch(searchQuery, content || extractedContent)
    if (response.success) {
      setResult(response.result || '')
    } else {
      setError(response.error || 'Failed to search')
    }
    setLoading(false)
  }

  const copyToClipboard = async (text: string, index: number) => {
    await navigator.clipboard.writeText(text)
    setCopiedIndex(index)
    setTimeout(() => setCopiedIndex(null), 2000)
  }

  const modes: { id: AIMode; label: string; icon: typeof FileText }[] = [
    { id: 'summarize', label: 'Summarize', icon: FileText },
    { id: 'reply', label: 'Reply', icon: MessageSquare },
    { id: 'search', label: 'Search', icon: Search }
  ]

  if (!showAIPanel) return null

  return (
    <div className="w-[360px] h-full bg-[var(--color-bg-surface)] border-l border-[var(--color-border)] flex flex-col shrink-0">
      {/* Header with titlebar safe area */}
      <div className="shrink-0 pt-10 px-4 pb-0 border-b border-[var(--color-border)]">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-indigo-400" />
            <span className="text-sm font-semibold text-[var(--color-text-primary)]">AI Assistant</span>
            <span
              className={`w-2 h-2 rounded-full ${
                ollamaConnected ? 'bg-emerald-400' : 'bg-red-400'
              }`}
            />
          </div>
          <button
            onClick={() => setShowAIPanel(false)}
            className="p-1.5 rounded-lg text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode tabs */}
        <div className="flex">
          {modes.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => {
                setAIPanelMode(id)
                setResult('')
                setReplies([])
                setError('')
              }}
              className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium transition-colors relative ${
                aiPanelMode === id
                  ? 'text-indigo-400'
                  : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
              {aiPanelMode === id && (
                <span className="absolute bottom-0 left-2 right-2 h-[2px] bg-indigo-500 rounded-full" />
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-4 py-5 space-y-4">
        {!ollamaConnected && (
          <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs leading-relaxed">
            Ollama is not connected. Please make sure it is running and check your settings.
          </div>
        )}

        {/* Summarize mode */}
        {aiPanelMode === 'summarize' && (
          <div className="space-y-4">
            <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">
              Extract and summarize the visible chat messages from the current service.
            </p>
            <button
              onClick={handleSummarize}
              disabled={loading || !ollamaConnected}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium text-white transition-colors"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileText className="w-4 h-4" />
              )}
              {loading ? 'Summarizing...' : 'Summarize Chat'}
            </button>
          </div>
        )}

        {/* Reply mode */}
        {aiPanelMode === 'reply' && (
          <div className="space-y-4">
            <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">
              Generate smart reply suggestions based on the recent messages.
            </p>
            <button
              onClick={handleSmartReply}
              disabled={loading || !ollamaConnected}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium text-white transition-colors"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <MessageSquare className="w-4 h-4" />
              )}
              {loading ? 'Generating...' : 'Generate Replies'}
            </button>
          </div>
        )}

        {/* Search mode */}
        {aiPanelMode === 'search' && (
          <div className="space-y-4">
            <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">
              Search through chat content using natural language.
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                placeholder="Ask about the conversation..."
                className="flex-1 px-3 py-2 rounded-lg bg-[var(--color-bg-input)] border border-[var(--color-border-strong)] text-sm text-[var(--color-text-primary)] placeholder-[var(--color-text-faint)] focus:outline-none focus:border-indigo-500 transition-colors"
              />
              <button
                onClick={handleSearch}
                disabled={loading || !ollamaConnected || !searchQuery.trim()}
                className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white transition-colors"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Search className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        )}

        {/* Error display */}
        {error && (
          <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-300 text-xs">
            {error}
          </div>
        )}

        {/* Result display */}
        {result && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--color-text-secondary)]">Result</span>
              <button
                onClick={() => copyToClipboard(result, -1)}
                className="p-1 rounded text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] transition-colors"
                title="Copy"
              >
                {copiedIndex === -1 ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
            <div className="ai-markdown p-3 rounded-lg bg-[var(--color-bg-card)] border border-[var(--color-border)] text-sm text-[var(--color-text-primary)] leading-relaxed">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{result}</ReactMarkdown>
            </div>
          </div>
        )}

        {/* Reply suggestions */}
        {replies.length > 0 && (
          <div className="space-y-2">
            <span className="text-xs font-medium text-[var(--color-text-secondary)]">Suggested Replies</span>
            {replies.map((reply, i) => (
              <button
                key={i}
                onClick={() => copyToClipboard(reply, i)}
                className="w-full text-left p-3 rounded-lg bg-[var(--color-bg-card)] border border-[var(--color-border)] text-sm text-[var(--color-text-primary)] hover:border-indigo-500/50 hover:bg-indigo-500/5 transition-colors group"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="leading-relaxed">{reply}</span>
                  <span className="shrink-0 mt-0.5">
                    {copiedIndex === i ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-[var(--color-text-faint)] group-hover:text-[var(--color-text-secondary)]" />
                    )}
                  </span>
                </div>
                <p className="text-[10px] text-[var(--color-text-faint)] mt-1">Click to copy</p>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
