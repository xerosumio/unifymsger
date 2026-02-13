// ============================================================
// Keyboard shortcut definitions, matching logic, and display helpers
// ============================================================

export interface ShortcutDefinition {
  id: string
  label: string
  category: 'navigation' | 'app' | 'ai'
  defaultBinding: string // e.g. "CmdOrCtrl+K"
}

// --------------- Default shortcut map ---------------

export const DEFAULT_SHORTCUTS: ShortcutDefinition[] = [
  // Navigation
  {
    id: 'service-1',
    label: 'Switch to service 1',
    category: 'navigation',
    defaultBinding: 'CmdOrCtrl+1'
  },
  {
    id: 'service-2',
    label: 'Switch to service 2',
    category: 'navigation',
    defaultBinding: 'CmdOrCtrl+2'
  },
  {
    id: 'service-3',
    label: 'Switch to service 3',
    category: 'navigation',
    defaultBinding: 'CmdOrCtrl+3'
  },
  {
    id: 'service-4',
    label: 'Switch to service 4',
    category: 'navigation',
    defaultBinding: 'CmdOrCtrl+4'
  },
  {
    id: 'service-5',
    label: 'Switch to service 5',
    category: 'navigation',
    defaultBinding: 'CmdOrCtrl+5'
  },
  {
    id: 'service-6',
    label: 'Switch to service 6',
    category: 'navigation',
    defaultBinding: 'CmdOrCtrl+6'
  },
  {
    id: 'service-7',
    label: 'Switch to service 7',
    category: 'navigation',
    defaultBinding: 'CmdOrCtrl+7'
  },
  {
    id: 'service-8',
    label: 'Switch to service 8',
    category: 'navigation',
    defaultBinding: 'CmdOrCtrl+8'
  },
  {
    id: 'service-9',
    label: 'Switch to service 9',
    category: 'navigation',
    defaultBinding: 'CmdOrCtrl+9'
  },
  {
    id: 'next-service',
    label: 'Next service',
    category: 'navigation',
    defaultBinding: 'CmdOrCtrl+]'
  },
  {
    id: 'prev-service',
    label: 'Previous service',
    category: 'navigation',
    defaultBinding: 'CmdOrCtrl+['
  },
  {
    id: 'quick-switcher',
    label: 'Quick switcher',
    category: 'navigation',
    defaultBinding: 'CmdOrCtrl+K'
  },

  // App
  {
    id: 'settings',
    label: 'Toggle settings',
    category: 'app',
    defaultBinding: 'CmdOrCtrl+,'
  },
  {
    id: 'reload-service',
    label: 'Reload current service',
    category: 'app',
    defaultBinding: 'CmdOrCtrl+R'
  },
  {
    id: 'show-shortcuts',
    label: 'Show keyboard shortcuts',
    category: 'app',
    defaultBinding: 'CmdOrCtrl+/'
  },
  {
    id: 'close-overlay',
    label: 'Close overlay / panel',
    category: 'app',
    defaultBinding: 'Escape'
  },

  // AI
  {
    id: 'toggle-ai',
    label: 'Toggle AI panel',
    category: 'ai',
    defaultBinding: 'CmdOrCtrl+Shift+A'
  }
]

// Build a quick lookup map by id
export const SHORTCUT_MAP = new Map<string, ShortcutDefinition>(
  DEFAULT_SHORTCUTS.map((s) => [s.id, s])
)

// Category labels for display
export const CATEGORY_LABELS: Record<ShortcutDefinition['category'], string> = {
  navigation: 'Navigation',
  app: 'Application',
  ai: 'AI'
}

// --------------- Binding parser ---------------

interface ParsedBinding {
  ctrl: boolean
  meta: boolean
  cmdOrCtrl: boolean
  shift: boolean
  alt: boolean
  key: string // lowercase
}

function parseBinding(binding: string): ParsedBinding {
  const parts = binding.split('+')
  const result: ParsedBinding = {
    ctrl: false,
    meta: false,
    cmdOrCtrl: false,
    shift: false,
    alt: false,
    key: ''
  }

  for (const part of parts) {
    const lower = part.toLowerCase()
    if (lower === 'cmdorctrl') {
      result.cmdOrCtrl = true
    } else if (lower === 'ctrl' || lower === 'control') {
      result.ctrl = true
    } else if (lower === 'meta' || lower === 'cmd' || lower === 'command') {
      result.meta = true
    } else if (lower === 'shift') {
      result.shift = true
    } else if (lower === 'alt' || lower === 'option') {
      result.alt = true
    } else if (lower === 'escape') {
      result.key = 'escape'
    } else {
      result.key = lower
    }
  }

  return result
}

// --------------- Event matcher ---------------

export function matchesShortcut(event: KeyboardEvent, binding: string): boolean {
  const parsed = parseBinding(binding)

  // Resolve CmdOrCtrl based on platform
  const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0
  let needsMeta = parsed.meta
  let needsCtrl = parsed.ctrl
  if (parsed.cmdOrCtrl) {
    if (isMac) {
      needsMeta = true
    } else {
      needsCtrl = true
    }
  }

  // Check modifiers
  if (event.metaKey !== needsMeta) return false
  if (event.ctrlKey !== needsCtrl) return false
  if (event.shiftKey !== parsed.shift) return false
  if (event.altKey !== parsed.alt) return false

  // Check the key
  const eventKey = event.key.toLowerCase()

  // Handle special cases
  if (parsed.key === 'escape') return eventKey === 'escape'
  if (parsed.key === ',') return eventKey === ','
  if (parsed.key === '/') return eventKey === '/'
  if (parsed.key === '[') return eventKey === '['
  if (parsed.key === ']') return eventKey === ']'

  return eventKey === parsed.key
}

// --------------- Display helpers ---------------

const isMac =
  typeof navigator !== 'undefined'
    ? navigator.platform.toUpperCase().indexOf('MAC') >= 0
    : process.platform === 'darwin'

/** Convert a binding string to a human-readable label for the current platform */
export function formatBinding(binding: string): string {
  const parts = binding.split('+')
  const display: string[] = []

  for (const part of parts) {
    const lower = part.toLowerCase()
    if (lower === 'cmdorctrl') {
      display.push(isMac ? '⌘' : 'Ctrl')
    } else if (lower === 'ctrl' || lower === 'control') {
      display.push(isMac ? '⌃' : 'Ctrl')
    } else if (lower === 'meta' || lower === 'cmd' || lower === 'command') {
      display.push('⌘')
    } else if (lower === 'shift') {
      display.push(isMac ? '⇧' : 'Shift')
    } else if (lower === 'alt' || lower === 'option') {
      display.push(isMac ? '⌥' : 'Alt')
    } else if (lower === 'escape') {
      display.push('Esc')
    } else {
      display.push(part.toUpperCase())
    }
  }

  return isMac ? display.join('') : display.join('+')
}

/** Build the effective binding for a shortcut id, using user overrides where present */
export function getEffectiveBinding(
  shortcutId: string,
  userOverrides: Record<string, string>
): string {
  if (userOverrides[shortcutId]) {
    return userOverrides[shortcutId]
  }
  const def = SHORTCUT_MAP.get(shortcutId)
  return def?.defaultBinding ?? ''
}

/** Convert a KeyboardEvent into a binding string (for recording new bindings) */
export function eventToBinding(event: KeyboardEvent): string | null {
  const key = event.key
  // Ignore bare modifier presses
  if (['Control', 'Meta', 'Shift', 'Alt'].includes(key)) return null

  const parts: string[] = []

  // Use CmdOrCtrl for cross-platform bindings
  if ((isMac && event.metaKey) || (!isMac && event.ctrlKey)) {
    parts.push('CmdOrCtrl')
  } else {
    if (event.ctrlKey) parts.push('Ctrl')
    if (event.metaKey) parts.push('Meta')
  }
  if (event.shiftKey) parts.push('Shift')
  if (event.altKey) parts.push('Alt')

  // Normalize key name
  const lower = key.toLowerCase()
  if (lower === 'escape') {
    parts.push('Escape')
  } else if (key.length === 1) {
    parts.push(key.toUpperCase())
  } else {
    // Named keys like ArrowUp, Tab, etc.
    parts.push(key)
  }

  return parts.join('+')
}
