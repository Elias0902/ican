const RELEASE = "100c1a035a4d8713"
const PRECACHE = ["assets/index-BVdtPtcR.css","assets/index-By1qojIJ.js","assets/poppins-devanagari-600-normal-ClASKHrr.woff","assets/poppins-devanagari-600-normal-STEjXBNN.woff2","assets/poppins-devanagari-800-normal-ACzlZF75.woff2","assets/poppins-devanagari-800-normal-BLmXVokE.woff","assets/poppins-latin-600-normal-BJdTmd5m.woff","assets/poppins-latin-600-normal-zEkxB9Mr.woff2","assets/poppins-latin-800-normal-Bd8-pIP1.woff2","assets/poppins-latin-800-normal-YoItoZZV.woff","assets/poppins-latin-ext-600-normal-CAhIAdZj.woff2","assets/poppins-latin-ext-600-normal-Df5ffKXP.woff","assets/poppins-latin-ext-800-normal-CDgOlX-1.woff2","assets/poppins-latin-ext-800-normal-CIZaRbSk.woff","icon-192.png","icon-512.png","icon-maskable.png","icon.svg","index.html","manifest.webmanifest"]

// The build supplies RELEASE and PRECACHE from the published app shell.
const SCOPE = new URL(self.registration.scope)
const CACHE_PREFIX = `ican:${SCOPE}:`
const SHELL_PREFIX = `${CACHE_PREFIX}shell-`
const SHELL = `${SHELL_PREFIX}${RELEASE}`
const IMAGES = `${CACHE_PREFIX}images`
const INDEX = new URL('index.html', SCOPE)
const STATIC = new Set(PRECACHE.map((file) => new URL(file, SCOPE).href))
const MAX_IMAGES = 400

async function installShell() {
  const indexUrl = new URL(INDEX)
  indexUrl.searchParams.set('release', RELEASE)
  const html = await fetch(indexUrl, { cache: 'reload' })
  if (!html.ok || !(await html.clone().text()).includes(`name="ican-release" content="${RELEASE}"`)) {
    throw new Error('The app shell for this release is not available yet')
  }

  const cache = await caches.open(SHELL)
  await cache.addAll([...STATIC].filter((url) => url !== INDEX.href).map((url) => new Request(url, { cache: 'reload' })))
  await cache.put(INDEX.href, html)

  // The old worker has no update button and reloads on controllerchange.
  const legacy = await caches.match(INDEX.href, { cacheName: 'ican-v4-shell' })
  if (legacy && !(await hasVersionedShell())) await self.skipWaiting()
}

async function hasVersionedShell() {
  const keys = await caches.keys()
  const otherShells = keys.filter((key) => key.startsWith(SHELL_PREFIX) && key !== SHELL)
  const pages = await Promise.all(otherShells.map((cacheName) => caches.match(INDEX.href, { cacheName })))
  return pages.some(Boolean)
}

self.addEventListener('install', (event) => {
  event.waitUntil(installShell())
})

self.addEventListener('message', (event) => {
  if (event.data?.type === 'ACTIVATE_UPDATE') event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    // Keys are in creation order. A later shell may still be installing.
    const olderKeys = keys.slice(0, Math.max(0, keys.indexOf(SHELL)))
    await Promise.all(olderKeys.filter((key) => key.startsWith(SHELL_PREFIX)).map((key) => caches.delete(key)))
    await self.clients.claim()
  })())
})

async function loadImage(request) {
  const cache = await caches.open(IMAGES)
  const cached = await cache.match(request)
  if (cached) return cached

  const response = await fetch(request)
  if (response.ok || response.type === 'opaque') {
    try {
      await cache.put(request, response.clone())
      const keys = await cache.keys()
      await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_IMAGES)).map((key) => cache.delete(key)))
    } catch {
      // A full cache should never prevent a cover from rendering.
    }
  }
  return response
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || request.headers.has('range')) return

  const url = new URL(request.url)
  const appPage = url.origin === SCOPE.origin && (url.pathname === SCOPE.pathname || url.pathname === INDEX.pathname)
  if (request.mode === 'navigate' && appPage) {
    event.respondWith(caches.match(INDEX.href, { cacheName: SHELL }).then((cached) => cached || fetch(request)))
  } else if (STATIC.has(url.href)) {
    // Build assets have identical bytes for this URL. Module and stylesheet requests
    // can send an Origin header that was absent when precaching them.
    event.respondWith(caches.match(url.href, { cacheName: SHELL, ignoreVary: true }).then((cached) => cached || fetch(request)))
  } else if (request.destination === 'image') {
    event.respondWith(loadImage(request))
  }
})
