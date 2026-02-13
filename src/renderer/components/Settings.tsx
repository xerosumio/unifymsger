import { useEffect, useRef, useState, useCallback } from 'react'
import { useAppStore, type ServiceConfig } from '../stores/app-store'
import { SERVICE_ICONS, PRESET_ICON_KEYS, PRESET_ICON_LABELS } from './ServiceIcon'
import {
  ArrowLeft,
  Bell,
  BellOff,
  Monitor,
  Moon,
  Sun,
  RefreshCw,
  Trash2,
  Eraser,
  GripVertical,
  Eye,
  EyeOff,
  Plus,
  Wifi,
  WifiOff,
  Upload,
  Loader2,
  Image as ImageIcon,
  Pencil,
  RotateCcw,
  Download,
  CheckCircle2,
  AlertCircle,
  RotateCw,
  Shield,
  ShieldCheck,
  ShieldOff,
  ShieldAlert
} from 'lucide-react'
import {
  DEFAULT_SHORTCUTS,
  CATEGORY_LABELS,
  formatBinding,
  getEffectiveBinding,
  eventToBinding,
  type ShortcutDefinition
} from '../lib/shortcuts'

export default function Settings() {
  const {
    services,
    setServices,
    settings,
    updateSetting,
    setShowSettings,
    settingsTab: activeTab,
    setSettingsTab: setActiveTab,
    ollamaConnected,
    setOllamaConnected,
    ollamaModels,
    setOllamaModels,
    ollamaServerStatus,
    setOllamaServerStatus,
    pullingModel,
    setPullingModel,
    pullProgress,
    setPullProgress,
    vpnStatus,
    setVpnStatus,
    vpnPort,
    setVpnPort,
    vpnAccessKey,
    setVpnAccessKey,
    vpnServiceMap,
    setVpnServiceMap,
    setVpnServiceEnabled,
    vpnError,
    setVpnError,
    updateChecking,
    updateAvailable,
    updateVersion,
    updateDownloading,
    updateDownloadProgress,
    updateReady,
    updateError,
    setUpdateChecking,
    setUpdateError
  } = useAppStore()

  const [customUrl, setCustomUrl] = useState('')
  const [customName, setCustomName] = useState('')
  const [showAddCustom, setShowAddCustom] = useState(false)
  const [clearingCache, setClearingCache] = useState<string | null>(null) // service id or 'all'
  const [cacheCleared, setCacheCleared] = useState<string | null>(null)

  // Icon selection state
  type IconMode = 'favicon' | 'preset' | 'upload'
  const [iconMode, setIconMode] = useState<IconMode>('favicon')
  const [faviconUrl, setFaviconUrl] = useState<string | null>(null)
  const [faviconLoading, setFaviconLoading] = useState(false)
  const [faviconError, setFaviconError] = useState(false)
  const [selectedPreset, setSelectedPreset] = useState<string>('globe')
  const [uploadedIcon, setUploadedIcon] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const faviconDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [vpnKeyInput, setVpnKeyInput] = useState('')
  const [vpnConnecting, setVpnConnecting] = useState(false)

  // Ollama model management
  const [modelNameInput, setModelNameInput] = useState('')
  const [deletingModel, setDeletingModel] = useState<string | null>(null)

  // Load services if empty (e.g. if opened before init completes)
  useEffect(() => {
    async function loadIfNeeded() {
      if (services.length === 0 && window.electronAPI) {
        const loaded = await window.electronAPI.getServices()
        if (loaded && loaded.length > 0) {
          setServices(loaded)
        }
      }
    }
    loadIfNeeded()
  }, [services.length, setServices])

  // Check Ollama connection on mount
  useEffect(() => {
    checkOllama()
  }, [])

  // Listen for model pull progress
  useEffect(() => {
    if (!window.electronAPI) return
    window.electronAPI.onOllamaPullProgress((data) => {
      setPullProgress({
        status: data.status,
        total: data.total,
        completed: data.completed
      })
    })
  }, [setPullProgress])

  // Model management handlers
  const handlePullModel = async () => {
    const name = modelNameInput.trim()
    if (!name || pullingModel) return
    setPullingModel(name)
    setPullProgress(null)
    const result = await window.electronAPI.ollamaPullModel(name)
    setPullingModel(null)
    setPullProgress(null)
    if (result.success) {
      setModelNameInput('')
      // Refresh model list
      const models = await window.electronAPI.aiListModels()
      setOllamaModels(models)
    }
  }

  const handleCancelPull = async () => {
    await window.electronAPI.ollamaCancelPull()
    setPullingModel(null)
    setPullProgress(null)
  }

  const handleDeleteModel = async (modelName: string) => {
    const result = await window.electronAPI.ollamaDeleteModel(modelName)
    if (result.success) {
      setDeletingModel(null)
      // Refresh model list
      const models = await window.electronAPI.aiListModels()
      setOllamaModels(models)
      // If the deleted model was the active one, clear or pick another
      if (settings.ollamaModel === modelName && models.length > 0) {
        handleSettingChange('ollamaModel', models[0].name)
      }
    }
  }

  // Load VPN status on mount
  useEffect(() => {
    loadVpnStatus()
  }, [])

  const loadVpnStatus = async () => {
    if (!window.electronAPI) return
    try {
      const status = await window.electronAPI.vpnStatus()
      setVpnStatus(status.status)
      if (status.port) setVpnPort(status.port)
      if (status.accessKey) {
        setVpnAccessKey(status.accessKey)
        setVpnKeyInput(status.accessKey)
      }
      if (status.serviceMap) {
        setVpnServiceMap(status.serviceMap)
      }
    } catch {
      // Ignore
    }
  }

  const handleVpnConnect = async () => {
    if (!window.electronAPI || !vpnKeyInput.trim()) return
    setVpnConnecting(true)
    setVpnError(null)
    try {
      const result = await window.electronAPI.vpnConnect(vpnKeyInput.trim())
      if (result.success) {
        setVpnStatus('connected')
        if (result.port) setVpnPort(result.port)
        setVpnAccessKey(vpnKeyInput.trim())
      } else {
        setVpnStatus('error')
        setVpnError(result.error || 'Connection failed')
      }
    } catch (err) {
      setVpnStatus('error')
      setVpnError(String(err))
    } finally {
      setVpnConnecting(false)
    }
  }

  const handleVpnDisconnect = async () => {
    if (!window.electronAPI) return
    try {
      await window.electronAPI.vpnDisconnect()
      setVpnStatus('disconnected')
      setVpnPort(0)
      setVpnError(null)
    } catch {
      // Ignore
    }
  }

  const handleVpnServiceToggle = async (serviceId: string) => {
    if (!window.electronAPI) return
    const newValue = !vpnServiceMap[serviceId]
    setVpnServiceEnabled(serviceId, newValue)
    try {
      await window.electronAPI.vpnSetService(serviceId, newValue)
    } catch {
      // Revert on error
      setVpnServiceEnabled(serviceId, !newValue)
    }
  }

  const checkOllama = async () => {
    if (!window.electronAPI) return
    // Check server status (for embedded mode)
    const { status } = await window.electronAPI.ollamaServerStatus()
    setOllamaServerStatus(status)
    // Check connection
    const connected = await window.electronAPI.aiCheckConnection()
    setOllamaConnected(connected)
    if (connected) {
      const models = await window.electronAPI.aiListModels()
      setOllamaModels(models)
    }
  }

  const toggleService = (id: string) => {
    const updated = services.map((s) =>
      s.id === id ? { ...s, enabled: !s.enabled } : s
    )
    setServices(updated)
    window.electronAPI?.setServices(updated)
  }

  const removeService = (id: string) => {
    const updated = services.filter((s) => s.id !== id || !s.id.startsWith('custom-'))
    setServices(updated)
    window.electronAPI?.setServices(updated)
  }

  // Fetch favicon when URL changes (debounced)
  const fetchFaviconForUrl = useCallback(
    async (url: string) => {
      if (!url || !window.electronAPI) return
      setFaviconLoading(true)
      setFaviconError(false)
      try {
        const dataUrl = await window.electronAPI.fetchFavicon(url)
        if (dataUrl) {
          setFaviconUrl(dataUrl)
          setFaviconError(false)
        } else {
          setFaviconUrl(null)
          setFaviconError(true)
        }
      } catch {
        setFaviconUrl(null)
        setFaviconError(true)
      } finally {
        setFaviconLoading(false)
      }
    },
    []
  )

  const handleUrlChange = (url: string) => {
    setCustomUrl(url)
    // Reset favicon state and debounce fetch
    setFaviconUrl(null)
    setFaviconError(false)
    if (faviconDebounceRef.current) clearTimeout(faviconDebounceRef.current)
    if (url.length > 3) {
      faviconDebounceRef.current = setTimeout(() => fetchFaviconForUrl(url), 600)
    }
  }

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) return
    const reader = new FileReader()
    reader.onload = () => {
      setUploadedIcon(reader.result as string)
      setIconMode('upload')
    }
    reader.readAsDataURL(file)
    // Reset so the same file can be re-selected
    e.target.value = ''
  }

  const resetIconState = () => {
    setIconMode('favicon')
    setFaviconUrl(null)
    setFaviconLoading(false)
    setFaviconError(false)
    setSelectedPreset('globe')
    setUploadedIcon(null)
  }

  const addCustomService = () => {
    if (!customUrl || !customName) return

    // Determine final icon and iconUrl
    let icon = 'custom'
    let iconUrl: string | undefined
    if (iconMode === 'favicon' && faviconUrl) {
      iconUrl = faviconUrl
    } else if (iconMode === 'preset') {
      icon = selectedPreset
      iconUrl = undefined
    } else if (iconMode === 'upload' && uploadedIcon) {
      iconUrl = uploadedIcon
    }

    const newService: ServiceConfig = {
      id: `custom-${Date.now()}`,
      name: customName,
      url: customUrl.startsWith('http') ? customUrl : `https://${customUrl}`,
      icon,
      ...(iconUrl ? { iconUrl } : {}),
      partition: `persist:custom-${Date.now()}`,
      enabled: true
    }
    const updated = [...services, newService]
    setServices(updated)
    window.electronAPI?.setServices(updated)
    setCustomUrl('')
    setCustomName('')
    setShowAddCustom(false)
    resetIconState()
  }

  const handleSettingChange = async (key: string, value: unknown) => {
    updateSetting(key as keyof typeof settings, value as never)
    await window.electronAPI?.setSetting(key, value)
  }

  const themeOptions = [
    { value: 'dark', icon: Moon, label: 'Dark' },
    { value: 'light', icon: Sun, label: 'Light' },
    { value: 'system', icon: Monitor, label: 'System' }
  ]

  return (
    <div className="w-full h-full overflow-y-auto bg-[var(--color-bg-app)]">
      {/* Header */}
      <div className="sticky top-0 z-10 bg-[var(--color-bg-app)]/80 backdrop-blur-xl border-b border-[var(--color-border)]">
        <div className="titlebar-drag h-8" />
        <div className="flex items-center gap-3 px-6 pb-4">
          <button
            onClick={() => setShowSettings(false)}
            className="titlebar-no-drag p-1.5 rounded-lg hover:bg-[var(--color-bg-hover)] transition-colors text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-xl font-semibold text-[var(--color-text-bright)]">Settings</h1>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 px-6 pb-2">
          {(['services', 'vpn', 'ai', 'general', 'shortcuts'] as const).map((tab) => {
            const tabLabels: Record<string, string> = {
              services: 'Services',
              vpn: 'VPN',
              ai: 'AI / Local LLM',
              general: 'General',
              shortcuts: 'Shortcuts'
            }
            return (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`titlebar-no-drag px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  activeTab === tab
                    ? 'bg-[var(--color-bg-active)] text-[var(--color-text-bright)]'
                    : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)]'
                }`}
              >
                {tabLabels[tab]}
              </button>
            )
          })}
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-6 py-6 space-y-6">
        {/* Services Tab */}
        {activeTab === 'services' && (
          <>
            <div className="space-y-2">
              {services.map((service) => (
                <div
                  key={service.id}
                  className="flex items-center gap-3 p-3 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border)] group"
                >
                  <GripVertical className="w-4 h-4 text-[var(--color-text-faint)] cursor-grab" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-[var(--color-text-primary)] truncate">{service.name}</p>
                    <p className="text-xs text-[var(--color-text-muted)] truncate">{service.url}</p>
                  </div>
                  <button
                    onClick={async () => {
                      setClearingCache(service.id)
                      setCacheCleared(null)
                      try {
                        await window.electronAPI?.clearServiceCache(service.partition)
                      } catch {
                        // Ignore errors
                      } finally {
                        // Reload the webview so changes take effect
                        window.dispatchEvent(
                          new CustomEvent('reload-webview', { detail: { serviceId: service.id } })
                        )
                        setClearingCache(null)
                        setCacheCleared(service.id)
                        setTimeout(() => setCacheCleared(null), 2000)
                      }
                    }}
                    disabled={clearingCache === service.id}
                    className="p-1.5 rounded-lg text-[var(--color-text-faint)] hover:text-amber-400 hover:bg-amber-400/10 transition-colors opacity-0 group-hover:opacity-100"
                    title="Clear cache & data"
                  >
                    {clearingCache === service.id ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : cacheCleared === service.id ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Eraser className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    onClick={() => toggleService(service.id)}
                    className={`p-1.5 rounded-lg transition-colors ${
                      service.enabled
                        ? 'text-emerald-400 hover:bg-emerald-400/10'
                        : 'text-[var(--color-text-faint)] hover:bg-[var(--color-bg-hover)]'
                    }`}
                    title={service.enabled ? 'Disable' : 'Enable'}
                  >
                    {service.enabled ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                  {service.id.startsWith('custom-') && (
                    <button
                      onClick={() => removeService(service.id)}
                      className="p-1.5 rounded-lg text-[var(--color-text-faint)] hover:text-red-400 hover:bg-red-400/10 transition-colors opacity-0 group-hover:opacity-100"
                      title="Remove service"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {/* Add custom service */}
            {showAddCustom ? (
              <div className="p-4 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border)] space-y-4">
                <input
                  type="text"
                  placeholder="Service name (e.g. Teams)"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[var(--color-bg-input)] border border-[var(--color-border-strong)] text-sm text-[var(--color-text-primary)] placeholder-[var(--color-text-faint)] focus:outline-none focus:border-indigo-500"
                />
                <input
                  type="url"
                  placeholder="URL (e.g. https://teams.microsoft.com)"
                  value={customUrl}
                  onChange={(e) => handleUrlChange(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[var(--color-bg-input)] border border-[var(--color-border-strong)] text-sm text-[var(--color-text-primary)] placeholder-[var(--color-text-faint)] focus:outline-none focus:border-indigo-500"
                />

                {/* Icon selection */}
                <div className="space-y-3">
                  <p className="text-xs font-medium text-[var(--color-text-secondary)] uppercase tracking-wider">Icon</p>

                  {/* Icon mode tabs */}
                  <div className="flex gap-1 rounded-lg bg-[var(--color-bg-input)] p-0.5">
                    {(['favicon', 'preset', 'upload'] as const).map((mode) => (
                      <button
                        key={mode}
                        onClick={() => setIconMode(mode)}
                        className={`flex-1 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                          iconMode === mode
                            ? 'bg-indigo-600 text-white shadow-sm'
                            : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]'
                        }`}
                      >
                        {mode === 'favicon' ? 'Auto (Favicon)' : mode === 'preset' ? 'Choose Icon' : 'Upload'}
                      </button>
                    ))}
                  </div>

                  {/* Favicon mode */}
                  {iconMode === 'favicon' && (
                    <div className="flex items-center gap-3 p-3 rounded-lg bg-[var(--color-bg-input)] border border-[var(--color-border)]">
                      <div className="w-10 h-10 rounded-lg bg-[var(--color-bg-hover)] flex items-center justify-center flex-shrink-0 overflow-hidden">
                        {faviconLoading ? (
                          <Loader2 className="w-5 h-5 text-[var(--color-text-muted)] animate-spin" />
                        ) : faviconUrl ? (
                          <img src={faviconUrl} alt="Favicon" className="w-7 h-7 rounded-sm object-contain" />
                        ) : (
                          <ImageIcon className="w-5 h-5 text-[var(--color-text-faint)]" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        {faviconLoading ? (
                          <p className="text-xs text-[var(--color-text-muted)]">Fetching favicon...</p>
                        ) : faviconUrl ? (
                          <p className="text-xs text-emerald-400">Favicon found! This will be used as the icon.</p>
                        ) : faviconError ? (
                          <p className="text-xs text-amber-400">No favicon found. Try choosing a preset icon or uploading one.</p>
                        ) : (
                          <p className="text-xs text-[var(--color-text-muted)]">Enter a URL above to auto-detect the site's icon.</p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Preset icon picker */}
                  {iconMode === 'preset' && (
                    <div className="grid grid-cols-6 gap-2">
                      {PRESET_ICON_KEYS.map((key) => (
                        <button
                          key={key}
                          onClick={() => setSelectedPreset(key)}
                          className={`flex flex-col items-center gap-1 p-2 rounded-lg transition-colors ${
                            selectedPreset === key
                              ? 'bg-indigo-600/20 ring-2 ring-indigo-500 text-indigo-400'
                              : 'bg-[var(--color-bg-input)] hover:bg-[var(--color-bg-hover)] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]'
                          }`}
                          title={PRESET_ICON_LABELS[key]}
                        >
                          <div className="w-6 h-6">{SERVICE_ICONS[key]}</div>
                          <span className="text-[10px] leading-tight truncate w-full text-center">
                            {PRESET_ICON_LABELS[key]}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Upload mode */}
                  {iconMode === 'upload' && (
                    <div className="flex items-center gap-3 p-3 rounded-lg bg-[var(--color-bg-input)] border border-[var(--color-border)]">
                      <div className="w-10 h-10 rounded-lg bg-[var(--color-bg-hover)] flex items-center justify-center flex-shrink-0 overflow-hidden">
                        {uploadedIcon ? (
                          <img src={uploadedIcon} alt="Uploaded" className="w-7 h-7 rounded-sm object-contain" />
                        ) : (
                          <Upload className="w-5 h-5 text-[var(--color-text-faint)]" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <button
                          onClick={() => fileInputRef.current?.click()}
                          className="px-3 py-1.5 rounded-lg bg-[var(--color-bg-hover)] hover:bg-[var(--color-bg-active)] text-xs font-medium text-[var(--color-text-primary)] transition-colors"
                        >
                          {uploadedIcon ? 'Change Image' : 'Choose Image'}
                        </button>
                        <p className="text-[10px] text-[var(--color-text-faint)] mt-1">PNG, JPG, SVG, or ICO</p>
                      </div>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                    </div>
                  )}
                </div>

                <div className="flex gap-2 pt-1">
                  <button
                    onClick={addCustomService}
                    disabled={!customName || !customUrl}
                    className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-sm font-medium text-white transition-colors"
                  >
                    Add
                  </button>
                  <button
                    onClick={() => {
                      setShowAddCustom(false)
                      setCustomUrl('')
                      setCustomName('')
                      resetIconState()
                    }}
                    className="px-4 py-1.5 rounded-lg bg-[var(--color-bg-hover)] hover:bg-[var(--color-bg-active)] text-sm font-medium text-[var(--color-text-primary)] transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setShowAddCustom(true)}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-dashed border-[var(--color-border-strong)] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:border-[var(--color-text-muted)] transition-colors w-full"
              >
                <Plus className="w-4 h-4" />
                <span className="text-sm">Add custom service</span>
              </button>
            )}
          </>
        )}

        {/* VPN Tab */}
        {activeTab === 'vpn' && (
          <div className="space-y-6">
            {/* Connection Card */}
            <div className="p-4 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border)] space-y-4">
              <div className="flex items-center gap-3">
                {vpnStatus === 'connected' ? (
                  <ShieldCheck className="w-5 h-5 text-emerald-400" />
                ) : vpnStatus === 'error' ? (
                  <ShieldAlert className="w-5 h-5 text-red-400" />
                ) : (
                  <ShieldOff className="w-5 h-5 text-[var(--color-text-muted)]" />
                )}
                <div>
                  <p className="text-sm font-medium text-[var(--color-text-primary)]">
                    Outline VPN {vpnStatus === 'connected' ? 'Connected' : vpnStatus === 'error' ? 'Error' : 'Disconnected'}
                  </p>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    {vpnStatus === 'connected'
                      ? 'Local SOCKS5 proxy is running — toggle services below'
                      : 'Paste your ss:// access key from Outline Manager'}
                  </p>
                </div>
              </div>

              {/* Access key input */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-[var(--color-text-secondary)]">Access Key</label>
                <input
                  type="text"
                  value={vpnKeyInput}
                  onChange={(e) => setVpnKeyInput(e.target.value)}
                  placeholder="ss://..."
                  disabled={vpnStatus === 'connected'}
                  className="w-full px-3 py-2 rounded-lg bg-[var(--color-bg-input)] border border-[var(--color-border)] text-sm text-[var(--color-text-primary)] placeholder-[var(--color-text-faint)] focus:outline-none focus:border-indigo-500 disabled:opacity-50 font-mono"
                />
              </div>

              {/* Connect / Disconnect button */}
              <div className="flex items-center gap-3">
                {vpnStatus === 'connected' ? (
                  <button
                    onClick={handleVpnDisconnect}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600/10 text-red-400 hover:bg-red-600/20 text-sm font-medium transition-colors"
                  >
                    <ShieldOff className="w-4 h-4" />
                    Disconnect
                  </button>
                ) : (
                  <button
                    onClick={handleVpnConnect}
                    disabled={!vpnKeyInput.trim().startsWith('ss://') || vpnConnecting}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-sm font-medium text-white transition-colors"
                  >
                    {vpnConnecting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Connecting...
                      </>
                    ) : (
                      <>
                        <Shield className="w-4 h-4" />
                        Connect
                      </>
                    )}
                  </button>
                )}
              </div>

              {/* Error message */}
              {vpnError && (
                <div className="flex items-center gap-2 text-xs text-red-400">
                  <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                  <span className="break-all">{vpnError}</span>
                </div>
              )}

              {/* Connection details when connected */}
              {vpnStatus === 'connected' && (
                <div className="mt-1 pt-3 border-t border-[var(--color-border)] space-y-2">
                  <p className="text-xs font-medium text-[var(--color-text-secondary)] uppercase tracking-wider">Connection Details</p>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="px-3 py-2 rounded-lg bg-[var(--color-bg-input)]">
                      <p className="text-[var(--color-text-faint)]">Status</p>
                      <p className="text-emerald-400 font-medium flex items-center gap-1.5 mt-0.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        Active
                      </p>
                    </div>
                    <div className="px-3 py-2 rounded-lg bg-[var(--color-bg-input)]">
                      <p className="text-[var(--color-text-faint)]">Local Proxy</p>
                      <p className="text-[var(--color-text-primary)] font-mono mt-0.5">
                        127.0.0.1:{vpnPort || '...'}
                      </p>
                    </div>
                    <div className="px-3 py-2 rounded-lg bg-[var(--color-bg-input)]">
                      <p className="text-[var(--color-text-faint)]">Protocol</p>
                      <p className="text-[var(--color-text-primary)] font-mono mt-0.5">SOCKS5</p>
                    </div>
                    <div className="px-3 py-2 rounded-lg bg-[var(--color-bg-input)]">
                      <p className="text-[var(--color-text-faint)]">Services Routed</p>
                      <p className="text-[var(--color-text-primary)] font-medium mt-0.5">
                        {Object.values(vpnServiceMap).filter(Boolean).length} of {services.filter(s => s.enabled).length}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Per-service VPN toggles */}
            <div className="space-y-3">
              <div>
                <h3 className="text-sm font-medium text-[var(--color-text-primary)]">Route Services Through VPN</h3>
                <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
                  Choose which services route their traffic through the Outline VPN. Services with VPN off connect directly.
                </p>
              </div>

              <div className="space-y-2">
                {services.filter((s) => s.enabled).map((service) => {
                  const isVpnOn = vpnServiceMap[service.id] === true
                  const isProxyActive = vpnStatus === 'connected' && isVpnOn

                  return (
                    <div
                      key={service.id}
                      className="flex items-center gap-3 p-3 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border)]"
                    >
                      {isProxyActive ? (
                        <ShieldCheck className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                      ) : isVpnOn ? (
                        <Shield className="w-4 h-4 text-amber-400 flex-shrink-0" />
                      ) : (
                        <ShieldOff className="w-4 h-4 text-[var(--color-text-faint)] flex-shrink-0" />
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-[var(--color-text-primary)] truncate">
                          {service.name}
                        </p>
                        <p className="text-xs text-[var(--color-text-muted)] truncate">
                          {isProxyActive
                            ? 'Routed through VPN'
                            : isVpnOn
                              ? 'VPN enabled — connect to activate'
                              : 'Direct connection'}
                        </p>
                      </div>
                      <button
                        onClick={() => handleVpnServiceToggle(service.id)}
                        className={`relative w-11 h-6 rounded-full transition-colors ${
                          isVpnOn ? 'bg-indigo-600' : 'bg-[var(--color-border-strong)]'
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${
                            isVpnOn ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  )
                })}
              </div>

              {services.filter((s) => s.enabled).length === 0 && (
                <p className="text-sm text-[var(--color-text-muted)] text-center py-4">
                  No services enabled. Enable services in the Services tab first.
                </p>
              )}
            </div>
          </div>
        )}

        {/* AI / Local LLM Tab */}
        {activeTab === 'ai' && (
          <div className="space-y-6">
            {/* Server Mode Toggle */}
            <div className="space-y-3">
              <label className="text-sm font-medium text-[var(--color-text-secondary)]">Server Mode</label>
              <div className="flex gap-2">
                {([
                  { value: 'embedded', label: 'Built-in' },
                  { value: 'external', label: 'External Server' }
                ] as const).map(({ value, label }) => (
                  <button
                    key={value}
                    onClick={() => handleSettingChange('ollamaMode', value)}
                    className={`flex-1 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                      settings.ollamaMode === value
                        ? 'bg-indigo-600 text-white'
                        : 'bg-[var(--color-bg-card)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-hover)] border border-[var(--color-border)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Server Status */}
            <div className="flex items-center justify-between p-4 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border)]">
              <div className="flex items-center gap-3">
                {ollamaConnected ? (
                  <Wifi className="w-5 h-5 text-emerald-400" />
                ) : ollamaServerStatus === 'starting' ? (
                  <Loader2 className="w-5 h-5 text-amber-400 animate-spin" />
                ) : (
                  <WifiOff className="w-5 h-5 text-red-400" />
                )}
                <div>
                  <p className="text-sm font-medium text-[var(--color-text-primary)]">
                    {settings.ollamaMode === 'embedded'
                      ? ollamaServerStatus === 'starting'
                        ? 'Starting Ollama...'
                        : ollamaServerStatus === 'running' && ollamaConnected
                          ? 'Ollama Running'
                          : ollamaServerStatus === 'error'
                            ? 'Ollama Error'
                            : 'Ollama Stopped'
                      : ollamaConnected
                        ? 'Connected'
                        : 'Disconnected'}
                  </p>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    {ollamaConnected
                      ? `${ollamaModels.length} model${ollamaModels.length !== 1 ? 's' : ''} available`
                      : settings.ollamaMode === 'embedded'
                        ? 'Built-in Ollama server'
                        : 'Check that Ollama is running at the URL below'}
                  </p>
                </div>
              </div>
              <button
                onClick={checkOllama}
                className="p-2 rounded-lg text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)] transition-colors"
                title="Refresh status"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>

            {/* External server URL (only shown in external mode) */}
            {settings.ollamaMode === 'external' && (
              <div className="space-y-2">
                <label className="text-sm font-medium text-[var(--color-text-secondary)]">
                  Ollama Server URL
                </label>
                <input
                  type="url"
                  value={settings.ollamaUrl}
                  onChange={(e) => handleSettingChange('ollamaUrl', e.target.value)}
                  placeholder="http://localhost:11434"
                  className="w-full px-3 py-2 rounded-lg bg-[var(--color-bg-input)] border border-[var(--color-border)] text-sm text-[var(--color-text-primary)] placeholder-[var(--color-text-faint)] focus:outline-none focus:border-indigo-500"
                />
              </div>
            )}

            {/* Download Model */}
            <div className="space-y-3">
              <label className="text-sm font-medium text-[var(--color-text-secondary)]">
                Download Model
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={modelNameInput}
                  onChange={(e) => setModelNameInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handlePullModel()}
                  placeholder="e.g. llama3.2, mistral, phi3..."
                  disabled={!!pullingModel}
                  className="flex-1 px-3 py-2 rounded-lg bg-[var(--color-bg-input)] border border-[var(--color-border)] text-sm text-[var(--color-text-primary)] placeholder-[var(--color-text-faint)] focus:outline-none focus:border-indigo-500 disabled:opacity-50"
                />
                {pullingModel ? (
                  <button
                    onClick={handleCancelPull}
                    className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-medium transition-colors"
                  >
                    Cancel
                  </button>
                ) : (
                  <button
                    onClick={handlePullModel}
                    disabled={!modelNameInput.trim() || !ollamaConnected}
                    className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-medium transition-colors flex items-center gap-1.5"
                  >
                    <Download className="w-4 h-4" />
                    Download
                  </button>
                )}
              </div>

              {/* Pull progress */}
              {pullingModel && pullProgress && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-[var(--color-text-muted)]">
                    <span className="truncate mr-2">
                      {pullProgress.status || 'Preparing...'}
                    </span>
                    {pullProgress.total && pullProgress.total > 0 && pullProgress.completed != null && (
                      <span className="shrink-0">
                        {Math.round((pullProgress.completed / pullProgress.total) * 100)}%
                      </span>
                    )}
                  </div>
                  <div className="w-full h-2 rounded-full bg-[var(--color-bg-input)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-indigo-500 transition-all duration-300"
                      style={{
                        width: pullProgress.total && pullProgress.total > 0 && pullProgress.completed != null
                          ? `${Math.min(100, (pullProgress.completed / pullProgress.total) * 100)}%`
                          : '0%'
                      }}
                    />
                  </div>
                </div>
              )}
              {pullingModel && !pullProgress && (
                <div className="flex items-center gap-2 text-xs text-[var(--color-text-muted)]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Connecting to Ollama registry...</span>
                </div>
              )}
            </div>

            {/* Downloaded Models */}
            <div className="space-y-3">
              <label className="text-sm font-medium text-[var(--color-text-secondary)]">
                Downloaded Models
              </label>
              {ollamaModels.length > 0 ? (
                <div className="space-y-2">
                  {ollamaModels.map((model) => {
                    const isActive = settings.ollamaModel === model.name
                    const isDeleting = deletingModel === model.name
                    return (
                      <div
                        key={model.name}
                        className={`flex items-center justify-between p-3 rounded-lg border transition-colors ${
                          isActive
                            ? 'bg-indigo-500/10 border-indigo-500/30'
                            : 'bg-[var(--color-bg-card)] border-[var(--color-border)]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {isActive && (
                            <CheckCircle2 className="w-4 h-4 text-indigo-400 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className={`text-sm font-medium truncate ${
                              isActive ? 'text-indigo-300' : 'text-[var(--color-text-primary)]'
                            }`}>
                              {model.name}
                            </p>
                            <p className="text-xs text-[var(--color-text-muted)]">
                              {(model.size / 1e9).toFixed(1)} GB
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {!isActive && (
                            <button
                              onClick={() => handleSettingChange('ollamaModel', model.name)}
                              className="px-3 py-1 rounded-md text-xs font-medium bg-[var(--color-bg-hover)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-active)] transition-colors"
                            >
                              Use
                            </button>
                          )}
                          {isDeleting ? (
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => handleDeleteModel(model.name)}
                                className="px-2 py-1 rounded-md text-xs font-medium bg-red-600 hover:bg-red-500 text-white transition-colors"
                              >
                                Confirm
                              </button>
                              <button
                                onClick={() => setDeletingModel(null)}
                                className="px-2 py-1 rounded-md text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] transition-colors"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setDeletingModel(model.name)}
                              className="p-1.5 rounded-md text-[var(--color-text-muted)] hover:text-red-400 hover:bg-red-500/10 transition-colors"
                              title="Delete model"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className="p-4 rounded-lg bg-[var(--color-bg-card)] border border-[var(--color-border)] text-center">
                  <p className="text-sm text-[var(--color-text-muted)]">
                    {ollamaConnected
                      ? 'No models downloaded yet. Enter a model name above to download one.'
                      : 'Connect to Ollama to see available models.'}
                  </p>
                </div>
              )}
            </div>

            {/* Active Model Selector (dropdown fallback) */}
            {ollamaConnected && ollamaModels.length > 0 && (
              <div className="space-y-2">
                <label className="text-sm font-medium text-[var(--color-text-secondary)]">
                  Active Model
                </label>
                <select
                  value={settings.ollamaModel}
                  onChange={(e) => handleSettingChange('ollamaModel', e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[var(--color-bg-input)] border border-[var(--color-border)] text-sm text-[var(--color-text-primary)] focus:outline-none focus:border-indigo-500"
                >
                  {ollamaModels.map((model) => (
                    <option key={model.name} value={model.name}>
                      {model.name} ({(model.size / 1e9).toFixed(1)} GB)
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {/* General Tab */}
        {activeTab === 'general' && (
          <div className="space-y-6">
            {/* Theme */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-[var(--color-text-secondary)]">Theme</label>
              <div className="flex gap-2">
                {themeOptions.map(({ value, icon: Icon, label }) => (
                  <button
                    key={value}
                    onClick={() => handleSettingChange('theme', value)}
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                      settings.theme === value
                        ? 'bg-indigo-600 text-white'
                        : 'bg-[var(--color-bg-card)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] border border-[var(--color-border)]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Notifications */}
            <div className="flex items-center justify-between p-4 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border)]">
              <div className="flex items-center gap-3">
                {settings.notificationsEnabled ? (
                  <Bell className="w-5 h-5 text-indigo-400" />
                ) : (
                  <BellOff className="w-5 h-5 text-[var(--color-text-muted)]" />
                )}
                <div>
                  <p className="text-sm font-medium text-[var(--color-text-primary)]">Notifications</p>
                  <p className="text-xs text-[var(--color-text-muted)]">Show native desktop notifications</p>
                </div>
              </div>
              <button
                onClick={() =>
                  handleSettingChange('notificationsEnabled', !settings.notificationsEnabled)
                }
                className={`relative w-11 h-6 rounded-full transition-colors ${
                  settings.notificationsEnabled ? 'bg-indigo-600' : 'bg-[var(--color-border-strong)]'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${
                    settings.notificationsEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Launch at login */}
            <div className="flex items-center justify-between p-4 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border)]">
              <div>
                <p className="text-sm font-medium text-[var(--color-text-primary)]">Launch at Login</p>
                <p className="text-xs text-[var(--color-text-muted)]">Start AllInOne Messenger when you log in</p>
              </div>
              <button
                onClick={() => handleSettingChange('launchAtLogin', !settings.launchAtLogin)}
                className={`relative w-11 h-6 rounded-full transition-colors ${
                  settings.launchAtLogin ? 'bg-indigo-600' : 'bg-[var(--color-border-strong)]'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${
                    settings.launchAtLogin ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Start minimized */}
            <div className="flex items-center justify-between p-4 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border)]">
              <div>
                <p className="text-sm font-medium text-[var(--color-text-primary)]">Start Minimized</p>
                <p className="text-xs text-[var(--color-text-muted)]">Open in system tray on startup</p>
              </div>
              <button
                onClick={() => handleSettingChange('startMinimized', !settings.startMinimized)}
                className={`relative w-11 h-6 rounded-full transition-colors ${
                  settings.startMinimized ? 'bg-indigo-600' : 'bg-[var(--color-border-strong)]'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${
                    settings.startMinimized ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Clear All Cache */}
            <div className="flex items-center justify-between p-4 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border)]">
              <div>
                <p className="text-sm font-medium text-[var(--color-text-primary)]">Clear App Data</p>
                <p className="text-xs text-[var(--color-text-muted)]">Clear cache, cookies, and login data for all services</p>
              </div>
              <button
                onClick={async () => {
                  setClearingCache('all')
                  setCacheCleared(null)
                  try {
                    await window.electronAPI?.clearAllCache()
                  } catch {
                    // Ignore errors
                  } finally {
                    // Reload all webviews so changes take effect
                    window.dispatchEvent(
                      new CustomEvent('reload-webview', { detail: { serviceId: 'all' } })
                    )
                    setClearingCache(null)
                    setCacheCleared('all')
                    setTimeout(() => setCacheCleared(null), 2000)
                  }
                }}
                disabled={clearingCache === 'all'}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors bg-red-600/10 text-red-400 hover:bg-red-600/20 disabled:opacity-50"
              >
                {clearingCache === 'all' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Clearing...
                  </>
                ) : cacheCleared === 'all' ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span className="text-emerald-400">Cleared</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    Clear All Data
                  </>
                )}
              </button>
            </div>

            {/* App Updates */}
            <div className="p-4 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border)] space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-[var(--color-text-primary)]">App Updates</p>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    Current version: v1.0.0
                  </p>
                </div>
                {updateReady ? (
                  <button
                    onClick={() => window.electronAPI?.installUpdate()}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-sm font-medium text-white transition-colors"
                  >
                    <RotateCw className="w-4 h-4" />
                    Restart to Update
                  </button>
                ) : updateDownloading ? (
                  <span className="text-xs text-indigo-400">Downloading...</span>
                ) : updateAvailable ? (
                  <button
                    onClick={async () => {
                      await window.electronAPI?.downloadUpdate()
                    }}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    Download v{updateVersion}
                  </button>
                ) : (
                  <button
                    onClick={async () => {
                      setUpdateChecking(true)
                      setUpdateError(null)
                      await window.electronAPI?.checkForUpdates()
                    }}
                    disabled={updateChecking}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[var(--color-bg-hover)] hover:bg-[var(--color-bg-active)] text-sm font-medium text-[var(--color-text-primary)] transition-colors disabled:opacity-50"
                  >
                    <RefreshCw className={`w-4 h-4 ${updateChecking ? 'animate-spin' : ''}`} />
                    {updateChecking ? 'Checking...' : 'Check for Updates'}
                  </button>
                )}
              </div>

              {/* Download progress bar */}
              {updateDownloading && (
                <div className="space-y-1">
                  <div className="w-full h-2 rounded-full bg-[var(--color-bg-hover)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-indigo-500 transition-all duration-300"
                      style={{ width: `${updateDownloadProgress}%` }}
                    />
                  </div>
                  <p className="text-xs text-[var(--color-text-muted)] text-right">
                    {updateDownloadProgress}%
                  </p>
                </div>
              )}

              {/* Update ready message */}
              {updateReady && (
                <div className="flex items-center gap-2 text-xs text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>v{updateVersion} downloaded and ready to install</span>
                </div>
              )}

              {/* Error message */}
              {updateError && (
                <div className="flex items-center gap-2 text-xs text-red-400">
                  <AlertCircle className="w-3.5 h-3.5" />
                  <span>{updateError}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Shortcuts Tab */}
        {activeTab === 'shortcuts' && (
          <ShortcutsSettings
            overrides={settings.keyboardShortcuts ?? {}}
            onSave={(updated) => handleSettingChange('keyboardShortcuts', updated)}
          />
        )}
      </div>
    </div>
  )
}

// ============================================================
// Shortcuts Settings sub-component
// ============================================================

function ShortcutsSettings({
  overrides,
  onSave
}: {
  overrides: Record<string, string>
  onSave: (updated: Record<string, string>) => void
}) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [conflict, setConflict] = useState<string | null>(null)
  const captureRef = useRef<HTMLDivElement>(null)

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

  // Key capture handler
  useEffect(() => {
    if (!editingId) return

    const handler = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()

      const binding = eventToBinding(e)
      if (!binding) return // bare modifier press

      // Check for conflicts
      const conflictingShortcut = DEFAULT_SHORTCUTS.find((s) => {
        if (s.id === editingId) return false
        const existingBinding = getEffectiveBinding(s.id, overrides)
        return existingBinding === binding
      })

      if (conflictingShortcut) {
        setConflict(`Already used by "${conflictingShortcut.label}"`)
        // Still set the binding after a brief warning
        setTimeout(() => {
          const updated = { ...overrides, [editingId]: binding }
          // Also remove the conflicting shortcut's override so it falls back to default
          // (or clear it if it was a default)
          onSave(updated)
          setConflict(null)
          setEditingId(null)
        }, 1200)
        return
      }

      setConflict(null)
      const updated = { ...overrides, [editingId]: binding }
      onSave(updated)
      setEditingId(null)
    }

    window.addEventListener('keydown', handler, true)
    return () => window.removeEventListener('keydown', handler, true)
  }, [editingId, overrides, onSave])

  // Close capture on outside click
  useEffect(() => {
    if (!editingId) return
    const handler = (e: MouseEvent) => {
      if (captureRef.current && !captureRef.current.contains(e.target as Node)) {
        setEditingId(null)
        setConflict(null)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [editingId])

  const resetSingle = (id: string) => {
    const updated = { ...overrides }
    delete updated[id]
    onSave(updated)
  }

  const resetAll = () => {
    onSave({})
  }

  const hasAnyOverrides = Object.keys(overrides).length > 0

  return (
    <div className="space-y-6">
      {/* Header with reset all */}
      <div className="flex items-center justify-between">
        <p className="text-sm text-[var(--color-text-muted)]">
          Click the edit button to reassign a shortcut. Press any key combination to set the new binding.
        </p>
        {hasAnyOverrides && (
          <button
            onClick={resetAll}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-amber-400 hover:bg-amber-400/10 transition-colors shrink-0 ml-4"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset all
          </button>
        )}
      </div>

      {categories.map((cat) => {
        const shortcuts = grouped[cat]
        if (shortcuts.length === 0) return null
        return (
          <div key={cat}>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)] mb-2">
              {CATEGORY_LABELS[cat]}
            </h3>
            <div className="space-y-1">
              {shortcuts.map((shortcut) => {
                const binding = getEffectiveBinding(shortcut.id, overrides)
                const isEditing = editingId === shortcut.id
                const isOverridden = !!overrides[shortcut.id]

                return (
                  <div
                    key={shortcut.id}
                    ref={isEditing ? captureRef : undefined}
                    className={`flex items-center justify-between py-2.5 px-3 rounded-xl transition-colors ${
                      isEditing
                        ? 'bg-indigo-600/10 ring-1 ring-indigo-500'
                        : 'bg-[var(--color-bg-card)] border border-[var(--color-border)]'
                    }`}
                  >
                    <span className="text-sm text-[var(--color-text-primary)]">
                      {shortcut.label}
                    </span>

                    <div className="flex items-center gap-2">
                      {isEditing ? (
                        <span className="text-xs text-indigo-400 animate-pulse">
                          {conflict || 'Press a key combination...'}
                        </span>
                      ) : (
                        <>
                          <kbd
                            className={`inline-flex items-center px-2 py-1 text-xs font-medium rounded-md border ${
                              isOverridden
                                ? 'text-indigo-400 bg-indigo-600/10 border-indigo-500/30'
                                : 'text-[var(--color-text-secondary)] bg-[var(--color-bg-hover)] border-[var(--color-border)]'
                            }`}
                          >
                            {formatBinding(binding)}
                          </kbd>

                          {isOverridden && (
                            <button
                              onClick={() => resetSingle(shortcut.id)}
                              className="p-1 rounded text-[var(--color-text-faint)] hover:text-amber-400 hover:bg-amber-400/10 transition-colors"
                              title="Reset to default"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}

                          <button
                            onClick={() => {
                              setEditingId(shortcut.id)
                              setConflict(null)
                            }}
                            className="p-1 rounded text-[var(--color-text-faint)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)] transition-colors"
                            title="Edit shortcut"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}
