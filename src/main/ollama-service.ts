import { app } from 'electron'
import { join } from 'path'
import { existsSync, mkdirSync } from 'fs'
import { spawn, ChildProcess } from 'child_process'
import { is } from '@electron-toolkit/utils'

// ============================================================
// Embedded Ollama server manager
// ============================================================

export type OllamaServerStatus = 'stopped' | 'starting' | 'running' | 'error'
export interface PullProgress {
  status: string
  digest?: string
  total?: number
  completed?: number
}

const OLLAMA_PORT = 11435
// OLLAMA_HOST env var expects host:port (no scheme)
const OLLAMA_HOST_ENV = `127.0.0.1:${OLLAMA_PORT}`
export const OLLAMA_BASE_URL = `http://${OLLAMA_HOST_ENV}`

let serverProcess: ChildProcess | null = null
let serverStatus: OllamaServerStatus = 'stopped'
let activePullController: AbortController | null = null

// ---- Binary path resolution ----

function getOllamaBinaryPath(): string {
  const binaryName = process.platform === 'win32' ? 'ollama.exe' : 'ollama'

  if (is.dev) {
    // Dev mode: look in the project's bin/ directory
    let platformDir: string
    if (process.platform === 'darwin') platformDir = 'mac'
    else if (process.platform === 'win32') platformDir = 'win'
    else platformDir = 'linux'

    const devPath = join(app.getAppPath(), 'bin', platformDir, binaryName)
    if (existsSync(devPath)) return devPath

    // Fallback: try system-installed ollama
    const systemPath = process.platform === 'win32' ? 'ollama.exe' : '/usr/local/bin/ollama'
    if (existsSync(systemPath)) return systemPath

    throw new Error(
      `Ollama binary not found. Run: scripts/download-ollama.sh\nLooked at: ${devPath}`
    )
  }

  // Production: binary is in resources/bin/
  const prodPath = join(process.resourcesPath, 'bin', binaryName)
  if (existsSync(prodPath)) return prodPath

  throw new Error(`Ollama binary not found at: ${prodPath}`)
}

function getModelsDir(): string {
  const dir = join(app.getPath('userData'), 'ollama-models')
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true })
  }
  return dir
}

// The shared library dir is the same directory as the binary.
// On macOS, Ollama loads .dylib and .so files from the binary's parent dir.
function getLibraryDir(): string {
  const binaryPath = getOllamaBinaryPath()
  return join(binaryPath, '..')
}

// ---- Server lifecycle ----

export function getServerStatus(): OllamaServerStatus {
  return serverStatus
}

export async function startOllamaServer(): Promise<void> {
  if (serverStatus === 'running' || serverStatus === 'starting') return

  serverStatus = 'starting'

  const binaryPath = getOllamaBinaryPath()
  const modelsDir = getModelsDir()
  const libraryDir = getLibraryDir()

  console.log('[Ollama] Starting embedded server...')
  console.log('[Ollama] Binary:', binaryPath)
  console.log('[Ollama] Models dir:', modelsDir)

  const env: Record<string, string> = {
    ...process.env as Record<string, string>,
    OLLAMA_HOST: OLLAMA_HOST_ENV,
    OLLAMA_MODELS: modelsDir
  }

  // On macOS, add library dir to DYLD_LIBRARY_PATH so shared libs are found
  if (process.platform === 'darwin') {
    const existing = process.env.DYLD_LIBRARY_PATH || ''
    env.DYLD_LIBRARY_PATH = existing ? `${libraryDir}:${existing}` : libraryDir
  } else if (process.platform === 'linux') {
    const existing = process.env.LD_LIBRARY_PATH || ''
    env.LD_LIBRARY_PATH = existing ? `${libraryDir}:${existing}` : libraryDir
  }

  serverProcess = spawn(binaryPath, ['serve'], {
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: false
  })

  serverProcess.stdout?.on('data', (data: Buffer) => {
    console.log('[Ollama]', data.toString().trim())
  })

  serverProcess.stderr?.on('data', (data: Buffer) => {
    console.log('[Ollama:err]', data.toString().trim())
  })

  serverProcess.on('exit', (code, signal) => {
    console.log(`[Ollama] Process exited: code=${code} signal=${signal}`)
    serverProcess = null
    if (serverStatus !== 'stopped') {
      serverStatus = 'error'
    }
  })

  serverProcess.on('error', (err) => {
    console.error('[Ollama] Failed to start:', err)
    serverProcess = null
    serverStatus = 'error'
  })

  // Wait for server to be ready (poll health endpoint)
  const ready = await waitForServer(30000)
  if (ready) {
    serverStatus = 'running'
    console.log('[Ollama] Server is ready on', OLLAMA_BASE_URL)
  } else {
    serverStatus = 'error'
    console.error('[Ollama] Server failed to start within timeout')
    stopOllamaServer()
  }
}

export function stopOllamaServer(): void {
  if (!serverProcess) {
    serverStatus = 'stopped'
    return
  }

  console.log('[Ollama] Stopping server...')
  serverStatus = 'stopped'

  // Cancel any active pull
  if (activePullController) {
    activePullController.abort()
    activePullController = null
  }

  try {
    if (process.platform === 'win32') {
      serverProcess.kill()
    } else {
      serverProcess.kill('SIGTERM')
    }
  } catch {
    // Process may already be gone
  }

  serverProcess = null
}

async function waitForServer(timeoutMs: number): Promise<boolean> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(OLLAMA_BASE_URL, { signal: AbortSignal.timeout(2000) })
      if (res.ok) return true
    } catch {
      // Server not ready yet
    }
    await sleep(500)
  }
  return false
}

// ---- Model operations ----

export async function pullModel(
  modelName: string,
  onProgress: (progress: PullProgress) => void
): Promise<{ success: boolean; error?: string }> {
  // Cancel any existing pull
  if (activePullController) {
    activePullController.abort()
  }

  activePullController = new AbortController()

  try {
    const res = await fetch(`${OLLAMA_BASE_URL}/api/pull`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: modelName, stream: true }),
      signal: activePullController.signal
    })

    if (!res.ok) {
      const text = await res.text()
      return { success: false, error: `Pull failed: ${res.status} ${text}` }
    }

    const reader = res.body?.getReader()
    if (!reader) {
      return { success: false, error: 'No response body' }
    }

    const decoder = new TextDecoder()
    let buffer = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })

      // Process complete JSON lines
      const lines = buffer.split('\n')
      buffer = lines.pop() || '' // Keep the incomplete last line

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed) continue
        try {
          const progress: PullProgress = JSON.parse(trimmed)
          onProgress(progress)

          // Check for error in progress
          if (progress.status && progress.status.startsWith('error')) {
            return { success: false, error: progress.status }
          }
        } catch {
          // Ignore malformed JSON
        }
      }
    }

    // Process any remaining buffer
    if (buffer.trim()) {
      try {
        const progress: PullProgress = JSON.parse(buffer.trim())
        onProgress(progress)
      } catch {
        // Ignore
      }
    }

    activePullController = null
    return { success: true }
  } catch (err) {
    activePullController = null
    if (err instanceof Error && err.name === 'AbortError') {
      return { success: false, error: 'Pull cancelled' }
    }
    return { success: false, error: err instanceof Error ? err.message : String(err) }
  }
}

export function cancelPull(): void {
  if (activePullController) {
    activePullController.abort()
    activePullController = null
  }
}

export async function deleteModel(
  modelName: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetch(`${OLLAMA_BASE_URL}/api/delete`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: modelName })
    })

    if (!res.ok) {
      const text = await res.text()
      return { success: false, error: `Delete failed: ${res.status} ${text}` }
    }

    return { success: true }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
