import * as crypto from 'crypto'
import * as net from 'net'
import { EventEmitter } from 'events'
import { chacha20poly1305 } from '@noble/ciphers/chacha.js'

// ============================================================
// SS URI Parser
// ============================================================

export interface SSConfig {
  method: string
  password: string
  host: string
  port: number
  tag?: string
}

/**
 * Decode URL-safe base64 (used by SIP002 / Outline Manager keys)
 */
function base64Decode(str: string): Buffer {
  let b64 = str.replace(/-/g, '+').replace(/_/g, '/')
  while (b64.length % 4 !== 0) b64 += '='
  return Buffer.from(b64, 'base64')
}

/**
 * Parse a Shadowsocks ss:// URI (supports both SIP002 and legacy formats).
 * Outline Manager generates SIP002 format:
 *   ss://BASE64(method:password)@host:port[/?outline=1][#tag]
 */
export function parseShadowsocksUri(uri: string): SSConfig {
  if (!uri.startsWith('ss://')) {
    throw new Error('Invalid Shadowsocks URI: must start with ss://')
  }

  let withoutScheme = uri.slice(5)

  // Extract tag (fragment)
  const hashIndex = withoutScheme.indexOf('#')
  const tag =
    hashIndex >= 0 ? decodeURIComponent(withoutScheme.slice(hashIndex + 1)) : undefined
  if (hashIndex >= 0) withoutScheme = withoutScheme.slice(0, hashIndex)

  // Strip query params (e.g. ?outline=1)
  const qIndex = withoutScheme.indexOf('?')
  if (qIndex >= 0) withoutScheme = withoutScheme.slice(0, qIndex)

  // Determine format: SIP002 has a plain `@` separating userinfo from host:port
  // Legacy has the entire thing base64-encoded (no plain `@`)
  const atIndex = withoutScheme.lastIndexOf('@')

  if (atIndex >= 0 && atIndex < withoutScheme.length - 1) {
    // --- SIP002 format: userinfo@host:port ---
    const userinfo = withoutScheme.slice(0, atIndex)
    const hostPort = withoutScheme.slice(atIndex + 1)

    const decoded = base64Decode(userinfo).toString('utf-8')
    const colonIndex = decoded.indexOf(':')
    if (colonIndex < 0) throw new Error('Invalid userinfo: expected method:password')

    const method = decoded.slice(0, colonIndex)
    const password = decoded.slice(colonIndex + 1)

    // Parse host:port (handle IPv6 [::1]:port)
    let host: string
    let port: number
    if (hostPort.startsWith('[')) {
      const closeBracket = hostPort.indexOf(']')
      host = hostPort.slice(1, closeBracket)
      port = parseInt(hostPort.slice(closeBracket + 2), 10)
    } else {
      const lastColon = hostPort.lastIndexOf(':')
      host = hostPort.slice(0, lastColon)
      port = parseInt(hostPort.slice(lastColon + 1), 10)
    }

    if (isNaN(port) || port <= 0 || port > 65535) throw new Error('Invalid port number')

    return { method, password, host, port, tag }
  } else {
    // --- Legacy format: everything is base64 ---
    const decoded = base64Decode(withoutScheme).toString('utf-8')
    const atIdx = decoded.lastIndexOf('@')
    if (atIdx < 0) throw new Error('Invalid legacy format: expected method:password@host:port')

    const methodPassword = decoded.slice(0, atIdx)
    const hostPort = decoded.slice(atIdx + 1)

    const colonIndex = methodPassword.indexOf(':')
    if (colonIndex < 0) throw new Error('Invalid legacy format: expected method:password')

    const method = methodPassword.slice(0, colonIndex)
    const password = methodPassword.slice(colonIndex + 1)

    const lastColon = hostPort.lastIndexOf(':')
    const host = hostPort.slice(0, lastColon)
    const port = parseInt(hostPort.slice(lastColon + 1), 10)

    if (isNaN(port) || port <= 0 || port > 65535) throw new Error('Invalid port number')

    return { method, password, host, port, tag }
  }
}

// ============================================================
// AEAD Cipher definitions
// ============================================================

interface CipherDef {
  keySize: number
  saltSize: number
  nonceSize: number
  tagSize: number
  nodeCipher: string
}

const CIPHERS: Record<string, CipherDef> = {
  'chacha20-ietf-poly1305': {
    keySize: 32,
    saltSize: 32,
    nonceSize: 12,
    tagSize: 16,
    nodeCipher: 'chacha20-poly1305'
  },
  'aes-256-gcm': {
    keySize: 32,
    saltSize: 32,
    nonceSize: 12,
    tagSize: 16,
    nodeCipher: 'aes-256-gcm'
  },
  'aes-192-gcm': {
    keySize: 24,
    saltSize: 24,
    nonceSize: 12,
    tagSize: 16,
    nodeCipher: 'aes-192-gcm'
  },
  'aes-128-gcm': {
    keySize: 16,
    saltSize: 16,
    nonceSize: 12,
    tagSize: 16,
    nodeCipher: 'aes-128-gcm'
  }
}

export function getSupportedCiphers(): string[] {
  return Object.keys(CIPHERS)
}

/**
 * Ciphers natively available in this runtime (cached at module load).
 * Electron uses BoringSSL which may not expose all ciphers that standard
 * Node.js (OpenSSL) does — notably `chacha20-poly1305`.
 * When a cipher isn't native we fall back to @noble/ciphers (pure JS).
 */
const nativeCiphers = new Set(crypto.getCiphers())

// ============================================================
// Key derivation helpers
// ============================================================

/** OpenSSL EVP_BytesToKey — derives a fixed-length key from a password */
function evpBytesToKey(password: Buffer, keyLen: number): Buffer {
  const bufs: Buffer[] = []
  let prev = Buffer.alloc(0)
  let total = 0
  while (total < keyLen) {
    prev = crypto.createHash('md5').update(Buffer.concat([prev, password])).digest()
    bufs.push(prev)
    total += prev.length
  }
  return Buffer.concat(bufs).subarray(0, keyLen)
}

/** HKDF-SHA1 subkey derivation for AEAD sessions */
function deriveSubkey(masterKey: Buffer, salt: Buffer, keyLen: number): Buffer {
  return Buffer.from(crypto.hkdfSync('sha1', masterKey, salt, 'ss-subkey', keyLen))
}

// ============================================================
// AEAD Encryptor / Decryptor
// ============================================================

const MAX_PAYLOAD = 0x3fff // 16383

class AEADEncryptor {
  private key: Buffer
  private nonce: Buffer
  private ci: CipherDef

  constructor(key: Buffer, ci: CipherDef) {
    this.key = key
    this.ci = ci
    this.nonce = Buffer.alloc(ci.nonceSize)
  }

  private incrementNonce(): void {
    for (let i = 0; i < this.nonce.length; i++) {
      this.nonce[i]++
      if (this.nonce[i] !== 0) break
    }
  }

  /** Encrypt a single AEAD block and return ciphertext+tag */
  private seal(plaintext: Buffer): Buffer {
    // Use @noble/ciphers fallback when native chacha20-poly1305 is unavailable
    // (Electron bundles BoringSSL which often doesn't expose it via createCipheriv)
    if (this.ci.nodeCipher === 'chacha20-poly1305' && !nativeCiphers.has('chacha20-poly1305')) {
      const aead = chacha20poly1305(
        new Uint8Array(this.key),
        new Uint8Array(this.nonce)
      )
      const sealed = aead.encrypt(new Uint8Array(plaintext))
      this.incrementNonce()
      return Buffer.from(sealed)
    }

    const cipher = crypto.createCipheriv(
      this.ci.nodeCipher as string,
      this.key,
      this.nonce,
      { authTagLength: this.ci.tagSize } as crypto.CipherGCMOptions
    )
    const enc = Buffer.concat([cipher.update(plaintext), cipher.final()])
    const tag = (cipher as crypto.CipherGCM).getAuthTag()
    this.incrementNonce()
    return Buffer.concat([enc, tag])
  }

  /** Encrypt data as Shadowsocks AEAD chunks: [enc_len|tag][enc_payload|tag] ... */
  encryptPayload(data: Buffer): Buffer {
    const chunks: Buffer[] = []
    let offset = 0
    while (offset < data.length) {
      const chunkLen = Math.min(data.length - offset, MAX_PAYLOAD)
      const chunk = data.subarray(offset, offset + chunkLen)

      // Encrypted length (2 bytes big-endian)
      const lenBuf = Buffer.alloc(2)
      lenBuf.writeUInt16BE(chunkLen)
      chunks.push(this.seal(lenBuf))

      // Encrypted payload
      chunks.push(this.seal(chunk))

      offset += chunkLen
    }
    return Buffer.concat(chunks)
  }
}

class AEADDecryptor {
  private key: Buffer
  private nonce: Buffer
  private ci: CipherDef

  constructor(key: Buffer, ci: CipherDef) {
    this.key = key
    this.ci = ci
    this.nonce = Buffer.alloc(ci.nonceSize)
  }

  private incrementNonce(): void {
    for (let i = 0; i < this.nonce.length; i++) {
      this.nonce[i]++
      if (this.nonce[i] !== 0) break
    }
  }

  /** Decrypt a single AEAD block: ciphertext(dataLen) + tag(tagSize) */
  open(ciphertextWithTag: Buffer, dataLen: number): Buffer {
    // Use @noble/ciphers fallback when native chacha20-poly1305 is unavailable
    if (this.ci.nodeCipher === 'chacha20-poly1305' && !nativeCiphers.has('chacha20-poly1305')) {
      const sealed = new Uint8Array(ciphertextWithTag.subarray(0, dataLen + this.ci.tagSize))
      const aead = chacha20poly1305(
        new Uint8Array(this.key),
        new Uint8Array(this.nonce)
      )
      const decrypted = aead.decrypt(sealed)
      this.incrementNonce()
      return Buffer.from(decrypted)
    }

    const encrypted = ciphertextWithTag.subarray(0, dataLen)
    const tag = ciphertextWithTag.subarray(dataLen, dataLen + this.ci.tagSize)

    const decipher = crypto.createDecipheriv(
      this.ci.nodeCipher as string,
      this.key,
      this.nonce,
      { authTagLength: this.ci.tagSize } as crypto.CipherGCMOptions
    )
    ;(decipher as crypto.DecipherGCM).setAuthTag(tag)
    const dec = Buffer.concat([decipher.update(encrypted), decipher.final()])
    this.incrementNonce()
    return dec
  }
}

// ============================================================
// Shadowsocks SOCKS5 Proxy
// ============================================================

export type VpnStatus = 'disconnected' | 'connecting' | 'connected' | 'error'

export class ShadowsocksProxy extends EventEmitter {
  private server: net.Server | null = null
  private config: SSConfig
  private masterKey: Buffer
  private ci: CipherDef
  private connections = new Set<net.Socket>()
  private _port = 0
  private _status: VpnStatus = 'disconnected'

  get port(): number {
    return this._port
  }
  get status(): VpnStatus {
    return this._status
  }
  get isRunning(): boolean {
    return this.server !== null && this.server.listening
  }

  constructor(config: SSConfig) {
    super()
    const ci = CIPHERS[config.method]
    if (!ci) {
      throw new Error(
        `Unsupported cipher: ${config.method}. Supported: ${Object.keys(CIPHERS).join(', ')}`
      )
    }

    this.config = config
    this.ci = ci
    this.masterKey = evpBytesToKey(Buffer.from(config.password), ci.keySize)
  }

  /**
   * Start the local SOCKS5 proxy. Pass 0 for an auto-assigned port.
   * Returns the actual port number.
   */
  async start(localPort = 0): Promise<number> {
    if (this.server) throw new Error('Proxy already running')
    this._status = 'connecting'
    this.emit('status', this._status)

    return new Promise((resolve, reject) => {
      this.server = net.createServer((socket) => this.handleConnection(socket))

      this.server.on('error', (err) => {
        this._status = 'error'
        this.emit('status', this._status)
        reject(err)
      })

      this.server.listen(localPort, '127.0.0.1', () => {
        const addr = this.server!.address() as net.AddressInfo
        this._port = addr.port
        this._status = 'connected'
        this.emit('status', this._status)
        this.emit('listening', this._port)
        resolve(this._port)
      })
    })
  }

  /** Stop the proxy and close all connections */
  stop(): void {
    for (const conn of this.connections) {
      conn.destroy()
    }
    this.connections.clear()
    if (this.server) {
      this.server.close()
      this.server = null
    }
    this._port = 0
    this._status = 'disconnected'
    this.emit('status', this._status)
    this.emit('stopped')
  }

  // ---- SOCKS5 handling ----

  private handleConnection(client: net.Socket): void {
    this.connections.add(client)
    client.once('close', () => this.connections.delete(client))
    client.once('error', () => {
      client.destroy()
      this.connections.delete(client)
    })

    let state: 'greeting' | 'request' = 'greeting'
    let buf = Buffer.alloc(0)

    const onData = (data: Buffer): void => {
      buf = Buffer.concat([buf, data])

      if (state === 'greeting') {
        // VER(1) NMETHODS(1) METHODS(N)
        if (buf.length < 2) return
        const nMethods = buf[1]
        if (buf.length < 2 + nMethods) return

        // Respond: no authentication required
        client.write(Buffer.from([0x05, 0x00]))
        buf = buf.subarray(2 + nMethods)
        state = 'request'

        if (buf.length > 0) onData(Buffer.alloc(0))
        return
      }

      if (state === 'request') {
        // VER(1) CMD(1) RSV(1) ATYP(1) ADDR(var) PORT(2)
        if (buf.length < 4) return

        const cmd = buf[1]
        const atyp = buf[3]

        let addrEnd: number
        if (atyp === 0x01) {
          // IPv4
          addrEnd = 4 + 4 + 2
        } else if (atyp === 0x03) {
          // Domain
          if (buf.length < 5) return
          addrEnd = 4 + 1 + buf[4] + 2
        } else if (atyp === 0x04) {
          // IPv6
          addrEnd = 4 + 16 + 2
        } else {
          client.write(Buffer.from([0x05, 0x08, 0x00, 0x01, 0, 0, 0, 0, 0, 0]))
          client.destroy()
          return
        }

        if (buf.length < addrEnd) return

        if (cmd !== 0x01) {
          // Only CONNECT supported
          client.write(Buffer.from([0x05, 0x07, 0x00, 0x01, 0, 0, 0, 0, 0, 0]))
          client.destroy()
          return
        }

        // SS target address = ATYP + ADDR + PORT (skip VER/CMD/RSV)
        const ssAddr = Buffer.from(buf.subarray(3, addrEnd))
        const remaining = Buffer.from(buf.subarray(addrEnd))

        // Pause client BEFORE removing the SOCKS5 handler to prevent data loss.
        // The relay method will send SOCKS5 success and resume the client once
        // the Shadowsocks server connection is actually established.
        client.pause()
        client.removeListener('data', onData)
        this.relay(client, ssAddr, remaining)
      }
    }

    client.on('data', onData)
  }

  // ---- Relay through Shadowsocks ----

  private relay(client: net.Socket, targetAddr: Buffer, initialData: Buffer): void {
    const remote = net.connect(this.config.port, this.config.host)
    this.connections.add(remote)

    const cleanup = (): void => {
      remote.destroy()
      client.destroy()
      this.connections.delete(remote)
    }

    // If SS server connection fails, send a SOCKS5 error back to the browser
    // so it shows a proper network error instead of a blank page.
    remote.once('error', () => {
      if (!client.destroyed) {
        // 0x05 = connection refused
        client.write(Buffer.from([0x05, 0x05, 0x00, 0x01, 0, 0, 0, 0, 0, 0]))
      }
      cleanup()
    })
    remote.once('close', cleanup)
    client.once('error', cleanup)
    client.once('close', () => {
      remote.destroy()
      this.connections.delete(remote)
    })

    remote.once('connect', () => {
      try {
        // SS server is connected — NOW tell the browser SOCKS5 CONNECT succeeded.
        // This was previously sent before the SS connection was ready, which caused
        // the browser to send data (TLS ClientHello) before we had a handler for it.
        client.write(Buffer.from([0x05, 0x00, 0x00, 0x01, 0, 0, 0, 0, 0, 0]))

        // ---- Client → SS Server (encrypt) ----
        const sendSalt = crypto.randomBytes(this.ci.saltSize)
        const sendKey = deriveSubkey(this.masterKey, sendSalt, this.ci.keySize)
        const encryptor = new AEADEncryptor(sendKey, this.ci)

        // Send salt
        remote.write(sendSalt)

        // Send encrypted target address (+ any initial data from SOCKS5)
        const firstPayload =
          initialData.length > 0 ? Buffer.concat([targetAddr, initialData]) : targetAddr
        remote.write(encryptor.encryptPayload(firstPayload))

        // Set up client→server forwarding BEFORE resuming the client
        client.on('data', (data: Buffer) => {
          try {
            if (!remote.destroyed) {
              remote.write(encryptor.encryptPayload(data))
            }
          } catch {
            cleanup()
          }
        })

        // Now it's safe to resume — handler is in place, no data will be lost
        client.resume()

        // ---- SS Server → Client (decrypt) ----
        let recvBuf = Buffer.alloc(0)
        let decryptor: AEADDecryptor | null = null
        let expectLen = true
        let chunkLen = 0

        remote.on('data', (data: Buffer) => {
          recvBuf = Buffer.concat([recvBuf, data])

          // First: read salt to derive decryption key
          if (!decryptor) {
            if (recvBuf.length < this.ci.saltSize) return
            const recvSalt = recvBuf.subarray(0, this.ci.saltSize)
            recvBuf = recvBuf.subarray(this.ci.saltSize)
            const recvKey = deriveSubkey(this.masterKey, recvSalt, this.ci.keySize)
            decryptor = new AEADDecryptor(recvKey, this.ci)
          }

          // Process AEAD chunks
          // eslint-disable-next-line no-constant-condition
          while (true) {
            if (expectLen) {
              const needed = 2 + this.ci.tagSize
              if (recvBuf.length < needed) break
              try {
                const lenPlain = decryptor.open(recvBuf.subarray(0, needed), 2)
                chunkLen = lenPlain.readUInt16BE(0)
                recvBuf = recvBuf.subarray(needed)
                expectLen = false
              } catch {
                cleanup()
                return
              }
            }

            if (!expectLen) {
              const needed = chunkLen + this.ci.tagSize
              if (recvBuf.length < needed) break
              try {
                const payload = decryptor.open(recvBuf.subarray(0, needed), chunkLen)
                recvBuf = recvBuf.subarray(needed)
                if (!client.destroyed) client.write(payload)
                expectLen = true
              } catch {
                cleanup()
                return
              }
            }
          }
        })
      } catch (err) {
        // Catch cipher/encryption errors so they don't become uncaught exceptions
        this._status = 'error'
        this.emit('status', this._status)
        this.emit('error', err)
        cleanup()
      }
    })
  }
}
