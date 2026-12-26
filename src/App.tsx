import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CommuteRoute, NotificationSettings } from './types'
import {
  DEFAULT_ROUTE,
  loadActiveRouteId,
  loadRoutes,
  loadSettings,
  routeTransferMode,
  saveActiveRouteId,
  saveRoutes,
  saveSettings,
} from './lib/routes'
import { lineMatches } from './lib/time'
import { useCommute } from './lib/useCommute'
import {
  notificationPermission,
  playBeep,
  requestNotificationPermission,
  sendBrowserNotification,
  type PermissionState,
} from './lib/notify'
import { APP_VERSION } from './version'
import { RouteTabs } from './components/RouteTabs'
import { StatusBanner } from './components/StatusBanner'
import { HeroCard } from './components/HeroCard'
import { BusCard, DirectBusCard, SubwayCard, TransferBusCard, WalkCard } from './components/TransitCards'
import { AdSlot } from './components/AdSlot'
import { RouteSheet } from './components/RouteSheet'

interface Toast {
  id: number
  title: string
  body: string
}

const BASE_URL = import.meta.env.BASE_URL

export default function App() {
  const [routes, setRoutes] = useState<CommuteRoute[]>(() => loadRoutes())
  const [activeId, setActiveId] = useState<string>(() => {
    const saved = loadActiveRouteId()
    const list = loadRoutes()
    if (saved && list.some((r) => r.id === saved)) return saved
    return list[0]?.id ?? DEFAULT_ROUTE.id
  })
  const [settings, setSettings] = useState<NotificationSettings>(() => loadSettings())
  const [permission, setPermission] = useState<PermissionState>(() => notificationPermission())
  const [sheetOpen, setSheetOpen] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)

  const route = useMemo(
    () => routes.find((r) => r.id === activeId) ?? routes[0] ?? DEFAULT_ROUTE,
    [routes, activeId],
  )
  const transferMode = routeTransferMode(route)

  const { data, error, loading, refreshing, lastUpdated, refresh } = useCommute(route)

  // --- 루트 관리 ---
  const handleSelectRoute = useCallback((id: string) => {
    setActiveId(id)
    saveActiveRouteId(id)
  }, [])

  const handleSaveRoute = useCallback(
    (next: CommuteRoute, isNew: boolean) => {
      setRoutes((prev) => {
        const list = isNew ? [...prev, next] : prev.map((r) => (r.id === next.id ? next : r))
        saveRoutes(list)
        return list
      })
      if (isNew) {
        setActiveId(next.id)
        saveActiveRouteId(next.id)
      }
    },
    [],
  )

  const handleDeleteRoute = useCallback(
    (id: string) => {
      setRoutes((prev) => {
        const filtered = prev.filter((r) => r.id !== id)
        const list = filtered.length ? filtered : [DEFAULT_ROUTE]
        saveRoutes(list)
        setActiveId((cur) => {
          if (cur !== id) return cur
          const nextId = list[0].id
          saveActiveRouteId(nextId)
          return nextId
        })
        return list
      })
    },
    [],
  )

  // --- 알림 설정 ---
  const showToast = useCallback((title: string, body: string) => {
    setToast({ id: Date.now(), title, body })
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 8000)
    return () => window.clearTimeout(t)
  }, [toast])

  const handleToggle = useCallback(
    async (key: keyof NotificationSettings, value: boolean) => {
      setSettings((prev) => {
        const next = { ...prev, [key]: value }
        saveSettings(next)
        return next
      })
      if (value && (key === 'notify5Min' || key === 'notify3Stops')) {
        // 켜는 순간 이미 조건(5분 이내·3정거장 이내)이면 바로 알려준다.
        prevBusRef.current = null
        if (key === 'notify5Min') lastFiredRef.current.min5 = 0
        if (key === 'notify3Stops') lastFiredRef.current.stops3 = 0
      }
      if (key !== 'sound' && value) {
        const current = notificationPermission()
        if (current === 'default') {
          const result = await requestNotificationPermission()
          setPermission(result)
        } else {
          setPermission(current)
        }
      }
    },
    [],
  )

  // --- 버스 5분 전 / 3정거장 전 알림 트리거 ---
  const prevBusRef = useRef<{ min: number | null; station: number | null; key: string } | null>(null)
  const lastFiredRef = useRef<{ min5: number; stops3: number }>({ min5: 0, stops3: 0 })

  const fireAlert = useCallback(
    (title: string, body: string) => {
      showToast(title, body)
      if (settings.sound) playBeep()
      sendBrowserNotification(title, body)
    },
    [settings.sound, showToast],
  )

  useEffect(() => {
    const arrivals = data?.bus.arrivals ?? []
    const bus = arrivals.find((a) => lineMatches(a.lineNo, route.busNo)) ?? arrivals[0] ?? null
    if (!bus) {
      prevBusRef.current = null
      return
    }
    const min = bus.min1
    const station = bus.station1
    const key = bus.carNo1 ?? bus.lineNo
    const prev = prevBusRef.current
    const sameBus = prev !== null && prev.key === key
    const now = Date.now()

    if (
      settings.notify5Min &&
      min !== null &&
      min <= 5 &&
      (!sameBus || prev?.min === null || prev!.min > 5) &&
      now - lastFiredRef.current.min5 > 90000
    ) {
      lastFiredRef.current.min5 = now
      fireAlert(
        `${route.busNo}번 버스 5분 전!`,
        `${route.busStopName} 정류장에 ${min <= 0 ? '곧 도착' : `${min}분 후`} 도착합니다. 지금 나가세요!`,
      )
    }

    if (
      settings.notify3Stops &&
      station !== null &&
      station <= 3 &&
      (!sameBus || prev?.station === null || prev!.station > 3) &&
      now - lastFiredRef.current.stops3 > 90000
    ) {
      lastFiredRef.current.stops3 = now
      fireAlert(
        `${route.busNo}번 버스 3정거장 전!`,
        `${bus.station1}정거장 남았습니다. 정류장으로 나갈 준비를 하세요.`,
      )
    }

    prevBusRef.current = { min, station, key }
  }, [
    data,
    route.busNo,
    route.busStopName,
    settings.notify5Min,
    settings.notify3Stops,
    fireAlert,
  ])

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <img className="brand__icon" src={`${BASE_URL}icons/icon-192.png`} alt="" width={40} height={40} />
          <div className="brand__text">
            <h1>부산 출퇴근</h1>
            <p>실시간 버스·지하철 도착</p>
          </div>
        </div>
        <span className="version-badge" data-testid="version-badge" aria-label={`버전 ${APP_VERSION}`}>
          v{APP_VERSION}
        </span>
      </header>

      <RouteTabs routes={routes} activeId={route.id} onSelect={handleSelectRoute} onManage={() => setSheetOpen(true)} />

      <main className="main">
        <StatusBanner error={error} loading={loading} hasData={Boolean(data)} refreshing={refreshing} onRetry={refresh} />

        <HeroCard
          route={route}
          data={data}
          error={error}
          refreshing={refreshing}
          lastUpdated={lastUpdated}
          onRefresh={refresh}
          settings={settings}
          onToggle={handleToggle}
          permission={permission}
        />

        <AdSlot variant="inline" slot={import.meta.env.VITE_ADSENSE_SLOT_INLINE} />

        {transferMode === 'subway' && (
          <>
            <BusCard route={route} data={data} />
            <WalkCard route={route} data={data} />
            <SubwayCard route={route} data={data} />
          </>
        )}
        {transferMode === 'none' && (
          <>
            <BusCard route={route} data={data} />
            <DirectBusCard route={route} data={data} />
          </>
        )}
        {transferMode === 'bus' && (
          <>
            <BusCard route={route} data={data} />
            <TransferBusCard route={route} data={data} />
          </>
        )}

        <footer className="footer">
          <p>데이터 출처 · 공공데이터포털 부산버스정보시스템, 부산교통공사</p>
          <p className="footer__meta">
            <span className="version-badge version-badge--small">v{APP_VERSION}</span>
            <span>도착 정보는 20초마다 자동으로 새로고침됩니다.</span>
          </p>
        </footer>
      </main>

      <AdSlot variant="anchor" slot={import.meta.env.VITE_ADSENSE_SLOT_ANCHOR} />

      <RouteSheet
        open={sheetOpen}
        routes={routes}
        activeId={route.id}
        onClose={() => setSheetOpen(false)}
        onSave={handleSaveRoute}
        onDelete={handleDeleteRoute}
        onSelect={handleSelectRoute}
      />

      {toast && (
        <div className="toast" role="alert" key={toast.id}>
          <strong>{toast.title}</strong>
          <span>{toast.body}</span>
        </div>
      )}
    </div>
  )
}
