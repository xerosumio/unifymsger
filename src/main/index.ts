import { app, BrowserWindow, shell, session } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import store from './store'
import { registerIpcHandlers, vpnConnect } from './ipc-handlers'
import { createTray, destroyTray } from './tray'
import { initAutoUpdater } from './updater'
import { startOllamaServer, stopOllamaServer } from './ollama-service'

// Chromium anti-automation flags — MUST be set before app.ready.
// AutomationControlled prevents Chromium from setting internal automation
// markers that Cloudflare Turnstile detects.
app.commandLine.appendSwitch('disable-blink-features', 'AutomationControlled')

let mainWindow: BrowserWindow | null = null

// Build user agent dynamically from the REAL Chromium version bundled with
// this Electron build. Module-level so both createWindow() and the
// web-contents-created handler can reference it.
const chromeVersion = process.versions.chrome
const chromeMajor = chromeVersion.split('.')[0]
const chromeUA = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Safari/537.36`

// Set the global fallback UA so that NO request can leak "Electron" in the UA string.
// This covers any internal Chromium requests that bypass session.setUserAgent().
app.userAgentFallback = chromeUA

// Stealth script injected into EVERY frame (main page + cross-origin iframes).
// Cloudflare Turnstile runs inside an iframe from challenges.cloudflare.com and
// checks navigator.userAgentData, navigator.webdriver, etc. in its own JS context.
// If any of these reveal "Electron", the challenge loops.
const stealthScript = `(function(){
  // Capture the original GREASE brand from the real userAgentData before
  // overriding — this way the JS API matches the sec-ch-ua HTTP header exactly.
  var _ob = (typeof navigator!=='undefined' && navigator.userAgentData
    && navigator.userAgentData.brands) ? navigator.userAgentData.brands.slice() : [];
  var _grease = null;
  for (var i=0;i<_ob.length;i++){
    if (_ob[i].brand!=='Chromium' && _ob[i].brand!=='Electron' && _ob[i].brand!=='Google Chrome'){
      _grease = { brand: _ob[i].brand, version: _ob[i].version }; break;
    }
  }
  if (!_grease) _grease = { brand:'Not)A;Brand', version:'99' };

  var _uaMatch = (typeof navigator!=='undefined') && navigator.userAgent.match(/Chrome\\/([\\d.]+)/);
  var _cv = _uaMatch ? _uaMatch[1] : '${chromeVersion}';
  var _major = _cv.split('.')[0];

  // 0. navigator.userAgentData — replace "Electron" brand with "Google Chrome"
  try {
    Object.defineProperty(navigator, 'userAgentData', {
      value: {
        brands: [ _grease, { brand:'Google Chrome', version:_major }, { brand:'Chromium', version:_major } ],
        mobile: false,
        platform: 'macOS',
        getHighEntropyValues: function(){
          return Promise.resolve({
            brands: [ _grease, { brand:'Google Chrome', version:_major }, { brand:'Chromium', version:_major } ],
            mobile:false, platform:'macOS', platformVersion:'15.0.0',
            architecture:'arm', model:'', uaFullVersion:_cv,
            fullVersionList: [ _grease, { brand:'Google Chrome', version:_cv }, { brand:'Chromium', version:_cv } ]
          });
        }
      },
      configurable: true
    });
  } catch(e){}

  // 1. Strip "Electron/x.y.z" and any app-name/version from navigator.userAgent
  try {
    var _rawUA = navigator.userAgent || '';
    if (_rawUA.indexOf('Electron') !== -1 || /\\S+\\/\\d+\\.\\d+\\.\\d+\\s+Chrome/.test(_rawUA)) {
      var _cleanUA = _rawUA
        .replace(/\\s*Electron\\/[\\d.]+/g, '')
        .replace(/\\s*[a-zA-Z][\\w-]*\\/\\d+\\.\\d+\\.\\d+(?=\\s+Chrome)/g, '')
        .replace(/\\s+/g, ' ').trim();
      Object.defineProperty(navigator,'userAgent',{get:function(){return _cleanUA;},configurable:true});
      // Also fix navigator.appVersion which mirrors userAgent
      Object.defineProperty(navigator,'appVersion',{
        get:function(){return _cleanUA.replace(/^Mozilla\\//,'');},configurable:true
      });
    }
  } catch(e){}

  // 2. Hide navigator.webdriver (true in automation = instant bot flag)
  try { Object.defineProperty(navigator,'webdriver',{get:()=>undefined}); } catch(e){}

  // 3. Add window.chrome runtime object (always present in real Chrome)
  try {
    if(!window.chrome){window.chrome={runtime:{},csi:function(){},loadTimes:function(){}};}
    else if(!window.chrome.runtime){window.chrome.runtime={};}
  } catch(e){}

  // 4. Populate navigator.plugins (empty = headless/bot)
  try {
    Object.defineProperty(navigator,'plugins',{get:()=>{
      var a=[
        {name:'Chrome PDF Plugin',filename:'internal-pdf-viewer',description:'Portable Document Format',length:1},
        {name:'Chrome PDF Viewer',filename:'mhjfbmdgcfjbbpaeojofohoefgiehjai',description:'',length:1},
        {name:'Native Client',filename:'internal-nacl-plugin',description:'',length:2}
      ];
      a.item=function(i){return this[i]||null;};
      a.namedItem=function(n){for(var j=0;j<this.length;j++){if(this[j].name===n)return this[j];}return null;};
      a.refresh=function(){};
      return a;
    }});
  } catch(e){}

  // 5. navigator.languages
  try { Object.defineProperty(navigator,'languages',{get:()=>['en-US','en']}); } catch(e){}

  // 6. Patch permissions.query
  try {
    var oq=navigator.permissions.query.bind(navigator.permissions);
    navigator.permissions.query=function(p){
      if(p.name==='notifications')return Promise.resolve({state:Notification.permission});
      return oq(p);
    };
  } catch(e){}
})();`

function createWindow(): BrowserWindow {
  const bounds = store.get('windowBounds')

  mainWindow = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    minWidth: 800,
    minHeight: 600,
    title: 'Unified Chat',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 12, y: 12 },
    backgroundColor: '#0f0f14',
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true
    }
  })

  mainWindow.on('ready-to-show', () => {
    if (!store.get('startMinimized')) {
      mainWindow!.show()
    }
  })

  // Persist window bounds
  mainWindow.on('resize', saveBounds)
  mainWindow.on('move', saveBounds)

  // Open external links in browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  // Apply the dynamic Chrome UA to the default session.
  session.defaultSession.setUserAgent(chromeUA)

  // Helper: configure a session with our spoofed UA, sec-ch-ua headers
  // (to hide the Electron brand from User-Agent Client Hints), and permissions.
  function configureSession(ses: Electron.Session): void {
    ses.setUserAgent(chromeUA)

    // Override sec-ch-ua* headers so sites don't see the "Electron" brand.
    // Instead of hardcoding the entire header (which gets the GREASE brand/order
    // wrong and is a detectable inconsistency), we surgically replace ONLY the
    // "Electron" brand with "Google Chrome" in whatever header Chromium naturally
    // generates — preserving GREASE values and brand ordering that match the
    // real Chromium version baked into this Electron build.
    ses.webRequest.onBeforeSendHeaders((details, callback) => {
      const h = details.requestHeaders
      for (const key of Object.keys(h)) {
        const lk = key.toLowerCase()
        if (lk === 'sec-ch-ua') {
          h[key] = h[key].replace(/"Electron";v="[^"]*"/g, `"Google Chrome";v="${chromeMajor}"`)
        } else if (lk === 'sec-ch-ua-full-version-list') {
          h[key] = h[key].replace(/"Electron";v="[^"]*"/g, `"Google Chrome";v="${chromeVersion}"`)
        }
      }
      callback({ requestHeaders: h })
    })

    ses.setPermissionRequestHandler((_webContents, permission, callback) => {
      const allowed = [
        'notifications', 'media', 'mediaKeySystem', 'geolocation',
        'clipboard-read', 'clipboard-sanitized-write'
      ]
      callback(allowed.includes(permission))
    })
  }

  // Configure the default session
  configureSession(session.defaultSession)

  // Also configure all partition sessions used by webviews
  const services = store.get('services')
  for (const svc of services) {
    configureSession(session.fromPartition(svc.partition))
  }

  // Configure the built-in browser partition
  configureSession(session.fromPartition('persist:browser'))

  // Load the renderer
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return mainWindow
}

let boundsTimer: ReturnType<typeof setTimeout> | null = null
function saveBounds(): void {
  if (boundsTimer) clearTimeout(boundsTimer)
  boundsTimer = setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      store.set('windowBounds', mainWindow.getBounds())
    }
  }, 500)
}

app.whenReady().then(() => {
  // Set app user model id
  electronApp.setAppUserModelId('com.unifiedchat.app')

  // Watch for shortcut optimization
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // Intercept new-window requests from webview webContents so they don't
  // spawn separate Electron windows. Internal navigations stay in the
  // webview; truly external URLs open in the system browser.
  app.on('web-contents-created', (_event, contents) => {
    if (contents.getType() === 'webview') {
      // If this webview's partition is currently proxied through VPN,
      // prevent WebRTC from leaking the real IP (triggers Cloudflare challenges).
      const vpnEnabled = store.get('vpnEnabled')
      if (vpnEnabled) {
        const serviceMap: Record<string, boolean> = store.get('vpnServiceMap')
        const svcs = store.get('services')
        const svc = svcs.find((s: { partition: string }) => {
          const ses = session.fromPartition(s.partition)
          return contents.session === ses
        })
        if (svc && serviceMap[svc.id]) {
          contents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')
        }
      }

      // Stealth patches: make the webview look like a real Chrome browser so
      // Cloudflare Turnstile and similar bot-detection scripts pass their checks.
      //
      // NOTE: We intentionally do NOT use CDP (debugger.attach) because anti-bot
      // systems like Turnstile actively detect CDP attachment as an automation signal.
      // Instead we inject via dom-ready (main frame) and frame events (subframes).

      // Increase max listeners to avoid spurious warnings with many webviews
      contents.setMaxListeners(25)

      // Main frame injection on dom-ready
      contents.on('dom-ready', () => {
        contents.executeJavaScript(stealthScript).catch(() => {})
      })

      // Subframe injection: inject into every subframe as they load.
      // This catches the Turnstile cross-origin iframe.
      contents.on('did-frame-finish-load' as string, (...args: unknown[]) => {
        const isMainFrame = args[1] as boolean
        if (isMainFrame) return
        try {
          for (const frame of contents.mainFrame.framesInSubtree) {
            if (frame !== contents.mainFrame) {
              frame.executeJavaScript(stealthScript).catch(() => {})
            }
          }
        } catch (_e) { /* frame may have been destroyed */ }
      })

      contents.setWindowOpenHandler(({ url }) => {
        // Browser partition: navigate in-place for all URLs (general browsing)
        const browserSession = session.fromPartition('persist:browser')
        if (contents.session === browserSession) {
          contents.loadURL(url)
          return { action: 'deny' }
        }

        // Allow Google auth / accounts flows to open as they must in a popup
        // for OAuth, but most in-app navigations should stay in the webview.
        try {
          const parsedUrl = new URL(url)
          const host = parsedUrl.hostname

          // Common auth / SSO domains that need a popup
          const authDomains = [
            'accounts.google.com',
            'login.microsoftonline.com',
            'login.live.com',
            'appleid.apple.com',
            'github.com/login',
            'auth0.com'
          ]
          const isAuthDomain = authDomains.some(
            (d) => host === d || host.endsWith('.' + d)
          )
          if (isAuthDomain) {
            // Open auth pages in the system browser so credentials work properly
            shell.openExternal(url)
            return { action: 'deny' }
          }

          // For same-origin or service-related URLs, navigate the webview itself
          const senderUrl = contents.getURL()
          const senderHost = new URL(senderUrl).hostname
          const senderBaseDomain = senderHost.split('.').slice(-2).join('.')
          const targetBaseDomain = host.split('.').slice(-2).join('.')

          if (senderBaseDomain === targetBaseDomain) {
            // Same service domain -- navigate in place
            contents.loadURL(url)
            return { action: 'deny' }
          }

          // External URL -- open in system browser
          shell.openExternal(url)
          return { action: 'deny' }
        } catch {
          shell.openExternal(url)
          return { action: 'deny' }
        }
      })
    }
  })

  const win = createWindow()
  registerIpcHandlers(win)
  createTray(win)
  initAutoUpdater(win)

  // Auto-reconnect VPN if it was enabled before quit
  const vpnEnabled = store.get('vpnEnabled')
  const vpnKey = store.get('vpnAccessKey')
  if (vpnEnabled && vpnKey) {
    vpnConnect(vpnKey).catch(() => {
      // Silently fail — user can reconnect manually from Settings
    })
  }

  // Start embedded Ollama server if in embedded mode
  const ollamaMode = store.get('ollamaMode') || 'embedded'
  if (ollamaMode === 'embedded') {
    startOllamaServer().catch((err) => {
      console.error('[Ollama] Failed to start embedded server:', err)
    })
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      const w = createWindow()
      registerIpcHandlers(w)
    } else if (mainWindow) {
      mainWindow.show()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  destroyTray()
  stopOllamaServer()
})
