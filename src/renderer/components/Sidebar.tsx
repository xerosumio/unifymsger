import { useAppStore } from '../stores/app-store'
import ServiceIcon from './ServiceIcon'
import { Settings, Sparkles, Plus, Shield, Globe } from 'lucide-react'
import { BROWSER_SERVICE_ID } from './WebViewContainer'
import { formatBinding, getEffectiveBinding } from '../lib/shortcuts'

export default function Sidebar() {
  const {
    services,
    activeServiceId,
    setActiveServiceId,
    unreadCounts,
    setShowSettings,
    setSettingsTab,
    showSettings,
    showAIPanel,
    setShowAIPanel,
    ollamaConnected,
    vpnStatus,
    vpnServiceMap,
    settings
  } = useAppStore()

  const aiBinding = formatBinding(
    getEffectiveBinding('toggle-ai', settings.keyboardShortcuts ?? {})
  )

  const enabledServices = services.filter((s) => s.enabled)

  const handleServiceClick = (serviceId: string) => {
    setActiveServiceId(serviceId)
    setShowSettings(false)
    window.electronAPI?.setActiveService(serviceId)
  }

  const handleAddClick = () => {
    setSettingsTab('services')
    setShowSettings(true)
  }

  return (
    <div className="flex flex-col items-center w-[84px] min-w-[84px] shrink-0 h-full bg-[var(--color-bg-surface)] border-r border-[var(--color-border-strong)] py-2 px-2 gap-1">
      {/* Draggable titlebar area */}
      <div className="titlebar-drag w-full h-8 shrink-0" />

      {/* Service icons */}
      <div className="flex flex-col items-center gap-1.5 flex-1 overflow-y-auto overflow-x-visible scrollbar-hide py-1">
        {enabledServices.map((service) => (
          <ServiceIcon
            key={service.id}
            service={service}
            isActive={activeServiceId === service.id && !showSettings}
            unreadCount={unreadCounts[service.id] || 0}
            onClick={() => handleServiceClick(service.id)}
          />
        ))}

        {/* Separator */}
        <div className="w-6 border-t border-[var(--color-border-strong)] my-0.5" />

        {/* Browser button */}
        <button
          onClick={() => handleServiceClick(BROWSER_SERVICE_ID)}
          className={`titlebar-no-drag relative flex items-center justify-center w-10 h-10 rounded-xl transition-all duration-200 group ${
            activeServiceId === BROWSER_SERVICE_ID && !showSettings
              ? 'bg-sky-500/20 text-sky-400'
              : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)]'
          }`}
          title="Browser"
        >
          {activeServiceId === BROWSER_SERVICE_ID && !showSettings && (
            <div className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full -ml-[7px] bg-sky-400" />
          )}
          <div className="transition-transform duration-200 group-hover:scale-110">
            <Globe className="w-5 h-5" />
          </div>
        </button>

        {/* Add service button */}
        <button
          onClick={handleAddClick}
          className="titlebar-no-drag flex items-center justify-center w-8 h-8 rounded-lg border border-dashed border-[var(--color-border-strong)] text-[var(--color-text-faint)] hover:text-[var(--color-text-secondary)] hover:border-[var(--color-text-muted)] transition-all"
          title="Add service"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      {/* Bottom actions */}
      <div className="flex flex-col items-center gap-1.5 pb-1">
        {/* AI Panel toggle */}
        <button
          onClick={() => setShowAIPanel(!showAIPanel)}
          className={`titlebar-no-drag relative flex items-center justify-center w-10 h-10 rounded-xl transition-all ${
            showAIPanel
              ? 'bg-indigo-500/20 text-indigo-400'
              : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)]'
          }`}
          title={`AI Assistant (${aiBinding})`}
        >
          <Sparkles className="w-5 h-5" />
          {/* Ollama connection indicator */}
          <span
            className={`absolute bottom-1 right-1 w-2 h-2 rounded-full ${
              ollamaConnected ? 'bg-emerald-400' : 'bg-red-400'
            }`}
          />
        </button>

        {/* VPN status indicator */}
        <button
          onClick={() => {
            setSettingsTab('vpn')
            setShowSettings(true)
          }}
          className={`titlebar-no-drag relative flex items-center justify-center w-10 h-10 rounded-xl transition-all ${
            vpnStatus === 'connected'
              ? 'bg-emerald-500/15 text-emerald-400'
              : vpnStatus === 'error'
                ? 'bg-red-500/15 text-red-400'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)]'
          }`}
          title={
            vpnStatus === 'connected'
              ? 'VPN Connected'
              : vpnStatus === 'connecting'
                ? 'VPN Connecting...'
                : vpnStatus === 'error'
                  ? 'VPN Error'
                  : 'VPN Disconnected'
          }
        >
          <Shield className="w-5 h-5" />
          {/* VPN status dot */}
          <span
            className={`absolute bottom-1 right-1 w-2 h-2 rounded-full ${
              vpnStatus === 'connected'
                ? 'bg-emerald-400'
                : vpnStatus === 'connecting'
                  ? 'bg-amber-400 animate-pulse'
                  : vpnStatus === 'error'
                    ? 'bg-red-400'
                    : 'bg-[var(--color-text-faint)]'
            }`}
          />
        </button>

        {/* Settings */}
        <button
          onClick={() => {
            setShowSettings(!showSettings)
          }}
          className={`titlebar-no-drag flex items-center justify-center w-10 h-10 rounded-xl transition-all ${
            showSettings
              ? 'bg-[var(--color-bg-active)] text-[var(--color-text-primary)]'
              : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)]'
          }`}
          title="Settings"
        >
          <Settings className="w-5 h-5" />
        </button>
      </div>
    </div>
  )
}
