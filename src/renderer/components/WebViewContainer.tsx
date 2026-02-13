import { useEffect, useRef, useCallback } from 'react'
import { useAppStore } from '../stores/app-store'

// Script injected via executeJavaScript into each webview.
// This runs in the page context (no Node.js / require available).
// Communication back to host uses window.postMessage or direct polling.
const WEBVIEW_INJECT_SCRIPT = `
(function() {
  if (window.__allinone_injected) return;
  window.__allinone_injected = true;

  // ---- 0. Override navigator.userAgentData ----
  // Safety-net: hide the "Electron" brand from the User-Agent Client Hints
  // JS API so WhatsApp / Telegram don't detect a non-standard browser.
  // Captures the GREASE brand from the REAL userAgentData before patching
  // so it matches what Chromium sends in sec-ch-ua HTTP headers exactly.
  try {
    var _ob = navigator.userAgentData ? navigator.userAgentData.brands.slice() : [];
    var _grease = null;
    for (var _i = 0; _i < _ob.length; _i++) {
      if (_ob[_i].brand !== 'Chromium' && _ob[_i].brand !== 'Electron' && _ob[_i].brand !== 'Google Chrome') {
        _grease = { brand: _ob[_i].brand, version: _ob[_i].version }; break;
      }
    }
    if (!_grease) _grease = { brand: 'Not)A;Brand', version: '99' };
    var _uaMatch = navigator.userAgent.match(/Chrome\\/([\\d.]+)/);
    var _cv = _uaMatch ? _uaMatch[1] : '132.0.0.0';
    var _major = _cv.split('.')[0];
    Object.defineProperty(navigator, 'userAgentData', {
      value: {
        brands: [
          _grease,
          { brand: 'Google Chrome', version: _major },
          { brand: 'Chromium', version: _major }
        ],
        mobile: false,
        platform: 'macOS',
        getHighEntropyValues: function() {
          return Promise.resolve({
            brands: [
              _grease,
              { brand: 'Google Chrome', version: _major },
              { brand: 'Chromium', version: _major }
            ],
            mobile: false,
            platform: 'macOS',
            platformVersion: '15.0.0',
            architecture: 'arm',
            model: '',
            uaFullVersion: _cv,
            fullVersionList: [
              _grease,
              { brand: 'Google Chrome', version: _cv },
              { brand: 'Chromium', version: _cv }
            ]
          });
        }
      },
      configurable: true
    });
  } catch(e) {}

  // ---- 1. Notification Interceptor ----
  var OrigNotification = window.Notification;
  function FakeNotification(title, options) {
    options = options || {};
    // Store notification data where the host can poll it
    window.__allinone_lastNotification = {
      title: title,
      body: options.body || '',
      time: Date.now()
    };
    try { return new OrigNotification(title, options); } catch(e) {}
  }
  FakeNotification.permission = 'granted';
  FakeNotification.requestPermission = function(cb) {
    if (cb) cb('granted');
    return Promise.resolve('granted');
  };
  try {
    Object.defineProperty(window, 'Notification', {
      value: FakeNotification, writable: true, configurable: true
    });
  } catch(e) {}

  // ---- 2. Expose unread count from title ----
  window.__allinone_getUnread = function() {
    var t = document.title || '';
    var m = t.match(/^\\((\\d+)\\)/);
    if (m) return parseInt(m[1], 10);
    var m2 = t.match(/(\\d+)\\s+(unread|new)/i);
    if (m2) return parseInt(m2[1], 10);
    return 0;
  };

  // ---- 3. Expose content extractor ----
  // Helper: extract innerText from a NodeList, taking the last N items.
  // Returns non-empty string only if useful content was found.
  function __extractFromEls(els, max) {
    max = max || 50;
    var msgs = [];
    var start = Math.max(0, els.length - max);
    for (var j = start; j < els.length; j++) {
      var txt = els[j].innerText;
      if (txt && txt.trim().length > 1) msgs.push(txt.trim());
    }
    return msgs.length > 0 ? msgs.join('\\n---\\n') : '';
  }

  // Helper: try multiple selectors against a scope element, return first
  // that produces non-empty extracted text.
  function __trySelectors(scope, selectors, minMatches) {
    minMatches = minMatches || 1;
    for (var i = 0; i < selectors.length; i++) {
      var els = scope.querySelectorAll(selectors[i]);
      if (els.length >= minMatches) {
        var result = __extractFromEls(els);
        if (result) return result;
      }
    }
    return '';
  }

  // Helper: get the main scrollable conversation area.
  // Finds the largest scrollable element inside the main content zone.
  function __findConversationArea() {
    // Candidate scopes in priority order
    var scopes = [
      document.querySelector('[role="main"]'),
      document.querySelector('main'),
      document.querySelector('#app'),
      document.body
    ];
    var scope = null;
    for (var i = 0; i < scopes.length; i++) {
      if (scopes[i]) { scope = scopes[i]; break; }
    }
    if (!scope) return document.body;

    // Among scrollable children, find the one with the most text
    // (the conversation area is usually the tallest/largest scrollable div)
    var scrollables = scope.querySelectorAll('div, section');
    var best = scope;
    var bestLen = 0;
    for (var j = 0; j < scrollables.length; j++) {
      var el = scrollables[j];
      if (el.scrollHeight > el.clientHeight + 100 &&
          el.clientHeight > 200) {
        var len = (el.innerText || '').length;
        if (len > bestLen) {
          bestLen = len;
          best = el;
        }
      }
    }
    return best;
  }

  window.__allinone_extractContent = function() {
    var host = location.hostname;
    var result = '';

    // ---- Google Chat (chat.google.com) ----
    if (host === 'chat.google.com' || host.indexOf('.google.com') !== -1) {
      // Strategy 1: Try known Google Chat data attributes
      result = __trySelectors(document, [
        '[data-local-message-id]',
        '[data-message-id]',
        '[data-topic-id]'
      ]);
      if (result) return result;

      // Strategy 2: Find the conversation area and extract [role="listitem"] from it
      var mainArea = document.querySelector('[role="main"]');
      if (mainArea) {
        result = __trySelectors(mainArea, ['[role="listitem"]'], 2);
        if (result) return result;
      }

      // Strategy 3: Find the largest scrollable area (the message thread)
      // and grab its full text. This is the bulletproof fallback.
      var convArea = __findConversationArea();
      var convText = (convArea.innerText || '').trim();
      if (convText.length > 50) return convText.slice(-5000);

      // Strategy 4: absolute fallback - full body text
      var bodyText = (document.body.innerText || '').trim();
      if (bodyText.length > 50) return bodyText.slice(-8000);
    }

    // ---- WhatsApp ----
    if (host.indexOf('whatsapp') !== -1) {
      result = __trySelectors(document, [
        '[data-testid="msg-container"]',
        '.message-in, .message-out'
      ]);
      if (result) return result;
    }

    // ---- Slack ----
    if (host.indexOf('slack.com') !== -1) {
      result = __trySelectors(document, [
        '[data-qa="message_container"]',
        '.c-message__body'
      ]);
      if (result) return result;
    }

    // ---- Discord ----
    if (host.indexOf('discord.com') !== -1) {
      result = __trySelectors(document, ['[class*="messageContent"]']);
      if (result) return result;
    }

    // ---- Telegram ----
    if (host.indexOf('telegram') !== -1) {
      result = __trySelectors(document, ['.Message', '.message']);
      if (result) return result;
    }

    // ---- Messenger ----
    if (host.indexOf('messenger.com') !== -1) {
      result = __trySelectors(document, ['[role="row"]'], 2);
      if (result) return result;
    }

    // ---- Generic fallback (custom services / anything else) ----
    var scope = document.querySelector('[role="main"]')
      || document.querySelector('main')
      || document.querySelector('#app')
      || document.body;

    result = __trySelectors(scope, [
      '[data-testid="msg-container"]',
      '[data-testid="message-container"]',
      '[data-message-id]',
      '[class*="messageContent"]',
      '[class*="message-body"]',
      '.message-in, .message-out',
      '.Message, .message',
      '[data-qa="message_container"]',
      '.c-message__body'
    ]);
    if (result) return result;

    // Role-based selectors (need >2 matches to skip nav items)
    result = __trySelectors(scope, ['[role="listitem"]', '[role="row"]'], 3);
    if (result) return result;

    // Largest scrollable area
    var convArea = __findConversationArea();
    var convText = (convArea.innerText || '').trim();
    if (convText.length > 50 && convArea !== document.body) return convText.slice(-5000);

    // Absolute last resort: raw body text
    var text = (document.body.innerText || '').trim();
    return text.slice(-8000);
  };

  'injected';
})();
`

// Extend the webview element type for Electron
declare global {
  namespace JSX {
    interface IntrinsicElements {
      webview: React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement> & {
          src?: string
          partition?: string
          preload?: string
          allowpopups?: boolean
          webpreferences?: string
          useragent?: string
        },
        HTMLElement
      >
    }
  }
}

interface WebViewState {
  element: HTMLElement | null
  ready: boolean
  injected: boolean
  lastNotificationTime: number
}

/** Sentinel ID for the built-in browser "service" */
export const BROWSER_SERVICE_ID = '__browser__'

export default function WebViewContainer() {
  const {
    services,
    activeServiceId,
    setUnreadCount,
    browserUrl,
    setBrowserUrl,
    setBrowserCanGoBack,
    setBrowserCanGoForward,
    setBrowserTitle
  } = useAppStore()
  const webviewStates = useRef<Map<string, WebViewState>>(new Map())
  const containerRef = useRef<HTMLDivElement>(null)
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const browserWebviewRef = useRef<HTMLElement | null>(null)
  const browserListenersAttached = useRef(false)

  const enabledServices = services.filter((s) => s.enabled)
  const isBrowserActive = activeServiceId === BROWSER_SERVICE_ID

  // Poll webviews for notification & unread changes
  const pollWebviews = useCallback(() => {
    enabledServices.forEach((service) => {
      const state = webviewStates.current.get(service.id)
      if (!state?.element || !state.ready) return

      const webview = state.element as Electron.WebviewTag

      // Check for new notifications
      webview
        .executeJavaScript('window.__allinone_lastNotification')
        .then((notif: { title: string; body: string; time: number } | undefined) => {
          if (notif && notif.time > state.lastNotificationTime) {
            state.lastNotificationTime = notif.time
            window.electronAPI.showNotification({
              serviceId: service.id,
              serviceName: service.name,
              title: notif.title,
              body: notif.body
            })
          }
        })
        .catch(() => {})

      // Check unread count from title
      webview
        .executeJavaScript('window.__allinone_getUnread ? window.__allinone_getUnread() : 0')
        .then((count: number) => {
          setUnreadCount(service.id, count)
          window.electronAPI.updateUnreadCount({ serviceId: service.id, count })
        })
        .catch(() => {})
    })
  }, [enabledServices, setUnreadCount])

  // Start polling
  useEffect(() => {
    pollTimerRef.current = setInterval(pollWebviews, 3000)
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current)
    }
  }, [pollWebviews])

  // Set up webview event listeners and inject scripts
  // Track which service IDs already have listeners attached to avoid duplicates
  const listenersAttached = useRef<Set<string>>(new Set())

  useEffect(() => {
    const cleanups: (() => void)[] = []

    enabledServices.forEach((service) => {
      // Skip if listeners already attached for this service
      if (listenersAttached.current.has(service.id)) return

      const state = webviewStates.current.get(service.id)
      if (!state?.element) return

      const webview = state.element as Electron.WebviewTag

      const onDomReady = () => {
        state.ready = true
        webview.setZoomFactor(1)
        webview.executeJavaScript(WEBVIEW_INJECT_SCRIPT).catch(() => {})
        state.injected = true
      }

      const onDidNavigate = () => {
        state.injected = false
        state.ready = false
      }

      const onDidFinishLoad = () => {
        if (!state.injected) {
          state.ready = true
          webview.executeJavaScript(WEBVIEW_INJECT_SCRIPT).catch(() => {})
          state.injected = true
        }
      }

      // Log loading failures so we can diagnose issues with services
      // like WhatsApp or Telegram that silently fail to load.
      const onFailLoad = (event: Event) => {
        const e = event as unknown as { errorCode: number; errorDescription: string; validatedURL: string }
        // errorCode -3 is ERR_ABORTED which is normal during navigation
        if (e.errorCode === -3) return
        console.error(
          `[${service.id}] Failed to load:`,
          e.errorCode,
          e.errorDescription,
          e.validatedURL
        )
      }

      webview.addEventListener('dom-ready', onDomReady)
      webview.addEventListener('did-navigate', onDidNavigate)
      webview.addEventListener('did-finish-load', onDidFinishLoad)
      webview.addEventListener('did-fail-load', onFailLoad)
      listenersAttached.current.add(service.id)

      cleanups.push(() => {
        webview.removeEventListener('dom-ready', onDomReady)
        webview.removeEventListener('did-navigate', onDidNavigate)
        webview.removeEventListener('did-finish-load', onDidFinishLoad)
        webview.removeEventListener('did-fail-load', onFailLoad)
        listenersAttached.current.delete(service.id)
      })
    })

    return () => {
      cleanups.forEach((fn) => fn())
    }
  }, [enabledServices])

  // Handle reload-active-webview events from the keyboard shortcut hook
  useEffect(() => {
    const handleReload = () => {
      const state = webviewStates.current.get(activeServiceId)
      if (state?.element && state.ready) {
        const webview = state.element as Electron.WebviewTag
        webview.reload()
      }
    }

    window.addEventListener('reload-active-webview', handleReload)
    return () => window.removeEventListener('reload-active-webview', handleReload)
  }, [activeServiceId])

  // Handle reload-webview events (e.g. after clearing cache)
  // Uses stop() + delayed loadURL to do a full fresh load
  useEffect(() => {
    const reloadWebview = (serviceId: string) => {
      const state = webviewStates.current.get(serviceId)
      if (!state?.element) return
      const webview = state.element as Electron.WebviewTag
      state.injected = false
      state.ready = false
      // Stop any in-progress navigation first, then reload after a brief delay
      try { webview.stop() } catch { /* ignore */ }
      const service = enabledServices.find((s) => s.id === serviceId)
      const url = service?.url
      setTimeout(() => {
        try {
          if (url) {
            webview.loadURL(url)
          } else {
            webview.reload()
          }
        } catch { /* ignore ERR_ABORTED */ }
      }, 500)
    }

    const handleCacheReload = (e: Event) => {
      const detail = (e as CustomEvent).detail
      if (!detail) return

      if (detail.serviceId === 'all') {
        webviewStates.current.forEach((_state, id) => reloadWebview(id))
      } else {
        reloadWebview(detail.serviceId)
      }
    }

    window.addEventListener('reload-webview', handleCacheReload)
    return () => window.removeEventListener('reload-webview', handleCacheReload)
  }, [enabledServices])

  // Handle content extraction requests from the AI panel
  useEffect(() => {
    const handler = async () => {
      const state = webviewStates.current.get(activeServiceId)
      if (state?.element && state.ready) {
        const webview = state.element as Electron.WebviewTag
        try {
          const content = await webview.executeJavaScript(
            'window.__allinone_extractContent ? window.__allinone_extractContent() : ""'
          )
          window.dispatchEvent(
            new CustomEvent('webview-content-extracted', {
              detail: { serviceId: activeServiceId, content: content || '' }
            })
          )
        } catch {
          window.dispatchEvent(
            new CustomEvent('webview-content-extracted', {
              detail: { serviceId: activeServiceId, content: '' }
            })
          )
        }
      }
    }

    window.addEventListener('request-content-extraction', handler)
    return () => window.removeEventListener('request-content-extraction', handler)
  }, [activeServiceId])

  // ── Browser webview: attach navigation listeners ──
  useEffect(() => {
    const el = browserWebviewRef.current
    if (!el || browserListenersAttached.current) return

    const webview = el as Electron.WebviewTag

    const updateNavState = () => {
      setBrowserUrl(webview.getURL())
      setBrowserCanGoBack(webview.canGoBack())
      setBrowserCanGoForward(webview.canGoForward())
      setBrowserTitle(webview.getTitle())
    }

    const onDomReady = () => {
      webview.setZoomFactor(1)
      updateNavState()
    }
    const onDidNavigate = () => updateNavState()
    const onDidNavigateInPage = () => updateNavState()
    const onPageTitleUpdated = () => {
      setBrowserTitle(webview.getTitle())
    }

    webview.addEventListener('dom-ready', onDomReady)
    webview.addEventListener('did-navigate', onDidNavigate)
    webview.addEventListener('did-navigate-in-page', onDidNavigateInPage)
    webview.addEventListener('page-title-updated', onPageTitleUpdated)
    browserListenersAttached.current = true

    return () => {
      webview.removeEventListener('dom-ready', onDomReady)
      webview.removeEventListener('did-navigate', onDidNavigate)
      webview.removeEventListener('did-navigate-in-page', onDidNavigateInPage)
      webview.removeEventListener('page-title-updated', onPageTitleUpdated)
      browserListenersAttached.current = false
    }
  }, [setBrowserUrl, setBrowserCanGoBack, setBrowserCanGoForward, setBrowserTitle])

  // ── Browser webview: listen for AddressBar commands ──
  useEffect(() => {
    const getWebview = () => {
      const el = browserWebviewRef.current
      return el ? (el as Electron.WebviewTag) : null
    }

    const onNavigate = (e: Event) => {
      const url = (e as CustomEvent).detail?.url
      if (url) getWebview()?.loadURL(url)
    }
    const onGoBack = () => getWebview()?.goBack()
    const onGoForward = () => getWebview()?.goForward()
    const onReload = () => getWebview()?.reload()

    window.addEventListener('browser-navigate', onNavigate)
    window.addEventListener('browser-go-back', onGoBack)
    window.addEventListener('browser-go-forward', onGoForward)
    window.addEventListener('browser-reload', onReload)

    return () => {
      window.removeEventListener('browser-navigate', onNavigate)
      window.removeEventListener('browser-go-back', onGoBack)
      window.removeEventListener('browser-go-forward', onGoForward)
      window.removeEventListener('browser-reload', onReload)
    }
  }, [])

  return (
    <div ref={containerRef} className="w-full h-full relative bg-[var(--color-bg-app)] overflow-hidden">
      {enabledServices.map((service) => (
        <div
          key={service.id}
          className="absolute inset-0"
          style={{
            visibility: activeServiceId === service.id ? 'visible' : 'hidden',
            zIndex: activeServiceId === service.id ? 1 : 0
          }}
        >
          <webview
            ref={(el: HTMLElement | null) => {
              if (el && !webviewStates.current.has(service.id)) {
                webviewStates.current.set(service.id, {
                  element: el,
                  ready: false,
                  injected: false,
                  lastNotificationTime: 0
                })
              }
            }}
            src={service.url}
            partition={service.partition}
            useragent={service.userAgent || undefined}
            allowpopups={true}
            className="w-full h-full"
          />
        </div>
      ))}

      {/* Built-in browser webview */}
      <div
        className="absolute inset-0"
        style={{
          visibility: isBrowserActive ? 'visible' : 'hidden',
          zIndex: isBrowserActive ? 1 : 0
        }}
      >
        <webview
          ref={(el: HTMLElement | null) => {
            if (el) browserWebviewRef.current = el
          }}
          src={browserUrl}
          partition="persist:browser"
          allowpopups={true}
          className="w-full h-full"
        />
      </div>

      {/* Empty state */}
      {enabledServices.length === 0 && !isBrowserActive && (
        <div className="flex items-center justify-center h-full text-[var(--color-text-muted)]">
          <div className="text-center">
            <p className="text-lg font-medium">No services enabled</p>
            <p className="text-sm mt-2 text-[var(--color-text-faint)]">Go to Settings to add messaging services</p>
          </div>
        </div>
      )}
    </div>
  )
}
