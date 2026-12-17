/* 부산 출퇴근 PWA 서비스 워커
 * - 앱 셸(HTML·JS·CSS·아이콘·매니페스트)은 캐시로 오프라인에서도 열린다.
 * - /api/ 를 포함한 교통 API 응답은 절대 캐시하지 않는다 (항상 네트워크 최신).
 */
const VERSION = 'v1.0.0'
const CACHE = `busan-commute-shell-${VERSION}`
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './og-image.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => Promise.all(SHELL.map((url) => cache.add(url).catch(() => null))))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('busan-commute-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return

  const url = new URL(req.url)
  // 교통 API(often api.hancum.com) 는 서비스 워커가 가로채지 않는다 → 항상 네트워크 최신
  if (url.origin !== self.location.origin) return
  if (url.pathname.includes('/api/')) return

  // 페이지 이동: 네트워크 우선, 실패 시 캐시된 셸
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone()
          caches.open(CACHE).then((cache) => cache.put('./index.html', copy)).catch(() => null)
          return res
        })
        .catch(() => caches.match('./index.html').then((hit) => hit || caches.match('./')).then((hit) => hit || Response.error())),
    )
    return
  }

  // 정적 자산: 캐시 우선(stale-while-revalidate)
  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone()
            caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => null)
          }
          return res
        })
        .catch(() => cached || Response.error())
      return cached || network
    }),
  )
})
