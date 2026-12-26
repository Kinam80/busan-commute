import { useCallback, useEffect, useState } from 'react'
import type {
  CommuteRoute,
  RouteStop,
  StopRoute,
  StopSearchResult,
  SubwayStation,
  TransferMode,
} from '../types'
import { TransitApiError } from '../types'
import { createEmptyRoute, routeSummary, routeTransferMode, validateRouteDraft } from '../lib/routes'
import { fetchBusRouteStops, fetchStopRoutes, fetchStops, fetchSubwayStations } from '../lib/api'
import { lineMatches, minutesText, normalizeLineNo } from '../lib/time'
import { estimateRideMinutes, stopsBetween } from '../lib/directPlan'
import { reachableStops } from '../lib/routeMap'
import { subwayLineLabel } from '../lib/normalize'
import { RouteMap } from './RouteMap'

interface RouteSheetProps {
  open: boolean
  routes: CommuteRoute[]
  activeId: string
  onClose: () => void
  onSave: (route: CommuteRoute, isNew: boolean) => void
  onDelete: (id: string) => void
  onSelect: (id: string) => void
}

type View = { mode: 'list' } | { mode: 'edit'; draft: CommuteRoute; isNew: boolean }

const EMPTY_DEST = { destStopName: '', destStopId: '', destStopArsNo: '' }

/* ---------------------------------------------------------------- 검색 훅 */

/** 정류장 이름 검색 (입력 350ms 디바운스, 2글자 이상) */
function useStopSearch(active: boolean) {
  const [query, setQueryState] = useState('')
  const [results, setResults] = useState<StopSearchResult[]>([])
  const [searching, setSearching] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!active) return
    const q = query.trim()
    if (q.length < 2) {
      setResults([])
      setSearching(false)
      setMessage(null)
      return
    }
    const ctrl = new AbortController()
    setSearching(true)
    setMessage(null)
    const timer = window.setTimeout(async () => {
      try {
        const stops = await fetchStops(q, ctrl.signal)
        setResults(stops)
        setSearching(false)
        if (stops.length === 0) setMessage('검색 결과가 없어요. 다른 이름으로 찾아보거나 정류장 이름을 직접 입력해 주세요.')
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setResults([])
        setSearching(false)
        if (err instanceof TransitApiError && err.kind === 'missing_api_key') {
          setMessage('정류장 검색 서버(API 키)가 준비 중이에요. 정류장 이름과 ID는 고급 코드 보기에서 직접 입력할 수 있어요.')
        } else {
          setMessage('정류장 검색에 실패했어요. 정류장 이름을 직접 입력하거나 고급 코드 보기에서 ID를 넣어 주세요.')
        }
      }
    }, 350)
    return () => {
      window.clearTimeout(timer)
      ctrl.abort()
    }
  }, [active, query])

  const reset = useCallback(() => {
    setQueryState('')
    setResults([])
    setSearching(false)
    setMessage(null)
  }, [])

  return { query, setQuery: setQueryState, results, searching, message, reset }
}

/** 지하철 역 검색 (입력 250ms 디바운스, 1글자 이상) */
function useSubwaySearch(active: boolean) {
  const [query, setQueryState] = useState('')
  const [results, setResults] = useState<SubwayStation[]>([])
  const [searching, setSearching] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!active) return
    const q = query.trim()
    if (q.length < 1) {
      setResults([])
      setSearching(false)
      setMessage(null)
      return
    }
    const ctrl = new AbortController()
    setSearching(true)
    setMessage(null)
    const timer = window.setTimeout(async () => {
      try {
        const stations = await fetchSubwayStations(q, ctrl.signal)
        setResults(stations)
        setSearching(false)
        if (stations.length === 0) setMessage('검색 결과가 없어요. 역 이름을 직접 입력할 수 있어요.')
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setResults([])
        setSearching(false)
        setMessage('역 검색에 실패했어요. 역 이름과 역 코드는 고급 코드 보기에서 직접 입력할 수 있어요.')
      }
    }, 250)
    return () => {
      window.clearTimeout(timer)
      ctrl.abort()
    }
  }, [active, query])

  const reset = useCallback(() => {
    setQueryState('')
    setResults([])
    setSearching(false)
    setMessage(null)
  }, [])

  return { query, setQuery: setQueryState, results, searching, message, reset }
}

/** 정류장을 지나는 버스 노선 목록 (도착 예정이 없어도 노선은 모두 보여 준다) */
function useStopRoutes(stopId: string, active: boolean) {
  const [routes, setRoutes] = useState<StopRoute[]>([])
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    const id = stopId.trim()
    if (!active || !id) {
      setRoutes([])
      setLoading(false)
      setMessage(null)
      return
    }
    const ctrl = new AbortController()
    setLoading(true)
    setMessage(null)
    fetchStopRoutes(id, ctrl.signal)
      .then((list) => {
        setRoutes(list)
        setLoading(false)
        if (list.length === 0) setMessage('이 정류장을 지나는 버스를 찾지 못했어요. 노선 번호를 직접 입력해 주세요.')
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setRoutes([])
        setLoading(false)
        if (err instanceof TransitApiError && err.kind === 'missing_api_key') {
          setMessage('경유 노선 서버(API 키)가 준비 중이에요. 노선 번호를 직접 입력할 수 있어요.')
        } else {
          setMessage('이 정류장을 지나는 버스를 불러오지 못했어요. 노선 번호를 직접 입력해 주세요.')
        }
      })
    return () => ctrl.abort()
  }, [stopId, active])

  return { routes, loading, message }
}

/** 노선의 정류소 순서 — 도착 정류장을 노선 위에서 고르고 정거장 수를 계산한다 */
function useRouteStops(lineId: string, active: boolean) {
  const [stops, setStops] = useState<RouteStop[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    const id = lineId.trim()
    if (!active || !id) {
      setStops([])
      setLoading(false)
      return
    }
    const ctrl = new AbortController()
    setLoading(true)
    fetchBusRouteStops(id, ctrl.signal)
      .then((list) => {
        setStops(list)
        setLoading(false)
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setStops([])
        setLoading(false)
      })
    return () => ctrl.abort()
  }, [lineId, active])

  return { stops, loading }
}

/* ---------------------------------------------------------------- 작은 UI */

function StopSearchResults({
  search,
  onPick,
}: {
  search: ReturnType<typeof useStopSearch>
  onPick: (stop: StopSearchResult) => void
}) {
  const shown = search.results.slice(0, 8)
  // 같은 이름 정류장이 여러 곳(반대편 포함)이면 정류소 번호로 구분하도록 알려 준다
  const nameCounts = new Map<string, number>()
  for (const s of shown) nameCounts.set(s.name, (nameCounts.get(s.name) ?? 0) + 1)
  const duplicateNames = [...nameCounts.entries()].filter(([, n]) => n > 1).map(([name]) => name)
  return (
    <div className="search-results" aria-live="polite">
      {search.searching && <p className="search-msg">정류장을 찾는 중…</p>}
      {search.message && <p className="search-msg">{search.message}</p>}
      {duplicateNames.length > 0 && (
        <p className="search-msg search-msg--warn">
          같은 이름 정류장이 여러 곳이에요({duplicateNames.join(', ')}). 정류소 번호(예: 04072 / 04073)로 구분해 고르고, 버스를 고르면
          방면이 표시돼요.
        </p>
      )}
      {shown.length > 0 && (
        <ul className="search-list">
          {shown.map((s) => (
            <li key={`${s.id}-${s.name}-${s.arsNo}`}>
              <button type="button" className="search-item search-item--stop" onClick={() => onPick(s)}>
                <span className="stop-ars" aria-label={`정류소 번호 ${s.arsNo || '없음'}`}>
                  {s.arsNo || '—'}
                </span>
                <span className="search-item__body">
                  <strong>{s.name}</strong>
                  <span>{s.type ? `${s.type} 정류장` : '정류장'}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function RouteChips({
  routes,
  selectedLineId,
  selectedBusNo,
  loading,
  message,
  label,
  onPick,
}: {
  routes: StopRoute[]
  selectedLineId: string
  selectedBusNo: string
  loading: boolean
  message: string | null
  label: string
  onPick: (route: StopRoute) => void
}) {
  if (loading) return <p className="search-msg">이 정류장을 지나는 버스를 찾는 중…</p>
  if (message) return <p className="search-msg">{message}</p>
  if (routes.length === 0) return null
  return <RouteChipList routes={routes} selectedLineId={selectedLineId} selectedBusNo={selectedBusNo} label={label} onPick={onPick} />
}

const CHIP_LIMIT = 12

function RouteChipList({
  routes,
  selectedLineId,
  selectedBusNo,
  label,
  onPick,
}: {
  routes: StopRoute[]
  selectedLineId: string
  selectedBusNo: string
  label: string
  onPick: (route: StopRoute) => void
}) {
  const [expanded, setExpanded] = useState(false)
  // 노선 번호 순으로 정렬 — 찾는 버스를 빨리 찾고, 아직 오지 않는 노선(min1 없음)도 뒤에 그대로 보인다.
  const ordered = [...routes].sort((a, b) => a.routeNo.localeCompare(b.routeNo, 'ko', { numeric: true }))
  // 선택한 노선이 접힌 목록 밖에 있으면 항상 보이게 한다
  const visible = expanded
    ? ordered
    : ordered.filter((r, i) => i < CHIP_LIMIT || (selectedLineId.trim() !== '' && r.lineId === selectedLineId))
  const hidden = ordered.length - visible.length
  return (
    <div className="route-chips" role="group" aria-label={label}>
      {visible.map((r) => {
        const selected =
          selectedLineId.trim() !== ''
            ? r.lineId === selectedLineId
            : selectedBusNo.trim() !== '' && lineMatches(r.routeNo, selectedBusNo)
        return (
          <button
            key={`${r.routeNo}-${r.lineId}`}
            type="button"
            className={`route-chip ${selected ? 'is-selected' : ''}`}
            aria-pressed={selected}
            onClick={() => onPick(r)}
          >
            <strong>{r.routeNo}번</strong>
            {r.min1 !== null && <small>{minutesText(r.min1)}</small>}
          </button>
        )
      })}
      {hidden > 0 && (
        <button type="button" className="route-chip route-chip--more" onClick={() => setExpanded(true)}>
          +{hidden}개 더 보기
        </button>
      )}
    </div>
  )
}

/* ---------------------------------------------------------------- 시트 */

export function RouteSheet({ open, routes, activeId, onClose, onSave, onDelete, onSelect }: RouteSheetProps) {
  const [view, setView] = useState<View>({ mode: 'list' })
  const [errors, setErrors] = useState<string[]>([])
  const [armedDeleteId, setArmedDeleteId] = useState<string | null>(null)
  /** 어느 노선도가 펼쳐져 있는지 — 버스 칩을 누르면 그 노선의 정류장 순서가 바로 아래에 펼쳐진다 */
  const [openMap, setOpenMap] = useState<'origin' | 'transfer' | null>(null)

  const editing = open && view.mode === 'edit'
  const draft = view.mode === 'edit' ? view.draft : null
  const mode: TransferMode = draft ? routeTransferMode(draft) : 'none'

  const originSearch = useStopSearch(editing)
  const transferSearch = useStopSearch(editing && mode === 'bus')
  const subwaySearch = useSubwaySearch(editing && mode === 'subway')

  const originRoutes = useStopRoutes(draft?.busStopId ?? '', editing)
  const transferRoutes = useStopRoutes(draft?.transferStopId ?? '', editing && mode === 'bus')
  const busRouteStops = useRouteStops(draft?.lineId ?? '', editing)
  const transferBusRouteStops = useRouteStops(draft?.transferBusLineId ?? '', editing && mode === 'bus')
  // 도착 정류장은 도착에 쓸 버스 노선 위에서 고른다 (직통: 첫 버스, 버스 환승: 두 번째 버스)
  const destStopsForSearch = mode === 'bus' ? transferBusRouteStops.stops : busRouteStops.stops
  const destStopsLoading = mode === 'bus' ? transferBusRouteStops.loading : busRouteStops.loading
  // 노선 정류소 순서를 불러오는 중에는 일반 정류장 검색을 띄우지 않는다(순서가 없는 다른 방향 정류장을 고르는 일 방지)
  const destStopSearch = useStopSearch(editing && mode !== 'subway' && destStopsForSearch.length === 0 && !destStopsLoading)

  const resetSearches = useCallback(() => {
    originSearch.reset()
    transferSearch.reset()
    subwaySearch.reset()
    destStopSearch.reset()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [originSearch.reset, transferSearch.reset, subwaySearch.reset, destStopSearch.reset])

  useEffect(() => {
    if (!open) return
    setView({ mode: 'list' })
    setErrors([])
    setArmedDeleteId(null)
    setOpenMap(null)
    resetSearches()
  }, [open, resetSearches])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const patch = useCallback((partial: Partial<CommuteRoute>) => {
    setView((prev) => (prev.mode === 'edit' ? { ...prev, draft: { ...prev.draft, ...partial } } : prev))
  }, [])

  // 노선 번호를 직접 입력했는데 그 정류장에 그 노선이 있으면 노선 ID 를 자동으로 채운다.
  const draftBusNo = draft?.busNo ?? ''
  const draftLineId = draft?.lineId ?? ''
  useEffect(() => {
    if (!editing || !draftBusNo.trim()) return
    const hit = originRoutes.routes.find((r) => lineMatches(r.routeNo, draftBusNo))
    if (!hit?.lineId) return
    const current = originRoutes.routes.find((r) => r.lineId === draftLineId)
    const stale = !draftLineId.trim() || (current !== undefined && !lineMatches(current.routeNo, draftBusNo))
    if (stale && hit.lineId !== draftLineId) {
      patch({ lineId: hit.lineId, ...EMPTY_DEST })
    }
  }, [editing, draftBusNo, draftLineId, originRoutes.routes, patch])

  const draftTransferBusNo = draft?.transferBusNo ?? ''
  const draftTransferBusLineId = draft?.transferBusLineId ?? ''
  useEffect(() => {
    if (!editing || mode !== 'bus' || !draftTransferBusNo.trim()) return
    const hit = transferRoutes.routes.find((r) => lineMatches(r.routeNo, draftTransferBusNo))
    if (!hit?.lineId) return
    const current = transferRoutes.routes.find((r) => r.lineId === draftTransferBusLineId)
    const stale =
      !draftTransferBusLineId.trim() || (current !== undefined && !lineMatches(current.routeNo, draftTransferBusNo))
    if (stale && hit.lineId !== draftTransferBusLineId) {
      patch({ transferBusLineId: hit.lineId, ...EMPTY_DEST })
    }
  }, [editing, mode, draftTransferBusNo, draftTransferBusLineId, transferRoutes.routes, patch])

  if (!open) return null

  const startAdd = () => {
    setErrors([])
    resetSearches()
    setOpenMap(null)
    setView({ mode: 'edit', draft: createEmptyRoute(), isNew: true })
  }

  const startEdit = (route: CommuteRoute) => {
    setErrors([])
    resetSearches()
    setOpenMap(null)
    setView({ mode: 'edit', draft: { ...route }, isNew: false })
  }

  /** 저장 직전에 노선 번호와 노선 ID 가 서로 맞는지 정류장 경유 노선 목록으로 확인한다. */
  const reconcileLineId = (routesAtStop: StopRoute[], busNo: string, currentLineId: string): string => {
    const current = currentLineId.trim()
    if (!busNo.trim() || routesAtStop.length === 0) return current
    const hit = routesAtStop.find((r) => lineMatches(r.routeNo, busNo))
    if (hit?.lineId) return hit.lineId
    // 지금 노선 ID 가 이 정류장의 다른 노선 것이라면 지운다 (번호만 바꿔 남은 값)
    return routesAtStop.some((r) => r.lineId === current) ? '' : current
  }

  const handleSave = () => {
    if (view.mode !== 'edit') return
    const raw = view.draft
    const modeNow = routeTransferMode(raw)
    const draftForCheck: CommuteRoute = {
      ...raw,
      walkMinutes: Number(raw.walkMinutes),
      busRideMinutes: raw.busRideMinutes === null ? null : Number(raw.busRideMinutes),
    }
    const found = validateRouteDraft(draftForCheck)
    if (found.length) {
      setErrors(found)
      return
    }
    const walk = Number.isFinite(draftForCheck.walkMinutes) ? Math.max(0, Math.min(30, Math.round(draftForCheck.walkMinutes))) : 0
    const ride =
      draftForCheck.busRideMinutes === null || !Number.isFinite(draftForCheck.busRideMinutes)
        ? null
        : Math.round(draftForCheck.busRideMinutes * 10) / 10
    const cleaned: CommuteRoute = {
      ...draftForCheck,
      name: raw.name.trim() || `${raw.busStopName.trim()} ${raw.busNo.trim()} → ${raw.destination.trim()}`,
      transferMode: routeTransferMode(draftForCheck),
      lineId: reconcileLineId(originRoutes.routes, raw.busNo, raw.lineId),
      transferBusLineId: modeNow === 'bus' ? reconcileLineId(transferRoutes.routes, raw.transferBusNo, raw.transferBusLineId) : raw.transferBusLineId.trim(),
      busStopName: raw.busStopName.trim(),
      busNo: raw.busNo.trim(),
      subwayStationName: raw.subwayStationName.trim(),
      destination: raw.destination.trim(),
      direction: raw.direction.trim(),
      transferStopName: raw.transferStopName.trim(),
      transferBusNo: raw.transferBusNo.trim(),
      subwayLine: raw.subwayLine.trim() || '1호선',
      walkMinutes: walk,
      destStopName: raw.destStopName.trim(),
      busRideMinutes: ride,
    }
    onSave(cleaned, view.isNew)
    setErrors([])
    setView({ mode: 'list' })
  }

  /* ---------- 고르기 동작 ---------- */

  const pickOriginStop = (stop: StopSearchResult) => {
    if (!draft) return
    const changed = draft.busStopId !== stop.id
    const hit = originRoutes.routes.find((r) => lineMatches(r.routeNo, draft.busNo))
    const nextLineId = hit?.lineId ?? (changed ? '' : draft.lineId)
    const lineChanged = nextLineId !== draft.lineId
    patch({
      busStopName: stop.name,
      busStopId: stop.id,
      arsNo: stop.arsNo,
      lineId: nextLineId,
      ...(changed || lineChanged ? EMPTY_DEST : {}),
    })
    originSearch.reset()
  }

  const pickOriginBus = (route: StopRoute) => {
    if (!draft) return
    const lineChanged = route.lineId !== draft.lineId
    patch({
      busNo: route.routeNo,
      lineId: route.lineId,
      ...(lineChanged ? EMPTY_DEST : {}),
    })
    // 버스 칩을 누르면 그 노선의 정류장 순서(노선도)가 바로 아래에 펼쳐진다
    setOpenMap('origin')
  }

  const onBusNoChange = (value: string) => {
    if (!draft) return
    const hit = originRoutes.routes.find((r) => lineMatches(r.routeNo, value))
    const same = normalizeLineNo(value) === normalizeLineNo(draft.busNo)
    const nextLineId = hit ? hit.lineId : same ? draft.lineId : ''
    const lineChanged = nextLineId !== draft.lineId
    patch({ busNo: value, lineId: nextLineId, ...(lineChanged ? EMPTY_DEST : {}) })
  }

  const pickTransferStop = (stop: StopSearchResult) => {
    if (!draft) return
    const hadSecondLine = draft.transferBusLineId.trim() !== ''
    patch({
      transferStopName: stop.name,
      transferStopId: stop.id,
      transferStopArsNo: stop.arsNo,
      transferBusLineId: '',
      ...(hadSecondLine ? EMPTY_DEST : {}),
    })
    transferSearch.reset()
  }

  const pickTransferBus = (route: StopRoute) => {
    if (!draft) return
    const lineChanged = route.lineId !== draft.transferBusLineId
    patch({
      transferBusNo: route.routeNo,
      transferBusLineId: route.lineId,
      ...(lineChanged ? EMPTY_DEST : {}),
    })
    setOpenMap('transfer')
  }

  const onTransferBusNoChange = (value: string) => {
    if (!draft) return
    const hit = transferRoutes.routes.find((r) => lineMatches(r.routeNo, value))
    const same = normalizeLineNo(value) === normalizeLineNo(draft.transferBusNo)
    const nextLineId = hit ? hit.lineId : same ? draft.transferBusLineId : ''
    const lineChanged = nextLineId !== draft.transferBusLineId
    patch({ transferBusNo: value, transferBusLineId: nextLineId, ...(lineChanged ? EMPTY_DEST : {}) })
  }

  const pickSubwayStation = (station: SubwayStation) => {
    const name = station.name.endsWith('역') ? station.name : `${station.name}역`
    patch({
      subwayStationName: name,
      scode: station.scode,
      subwayLine: subwayLineLabel(station.line) || draft?.subwayLine || '1호선',
    })
    subwaySearch.reset()
  }

  const pickDestStop = (stop: { id: string; name: string; arsNo: string }) => {
    if (!draft) return
    patch({
      destStopName: stop.name,
      destStopId: stop.id,
      destStopArsNo: stop.arsNo,
      destination: draft.destination.trim() ? draft.destination : stop.name,
    })
    destStopSearch.reset()
  }

  /**
   * 노선도에서 정류장을 눌렀을 때 (v1.2.0).
   * - 직통 · 환승 버스(두 번째 버스) 노선도 → 최종 도착지 자동 채움
   * - 버스 환승의 첫 버스 노선도 → 환승 정류장
   * - 지하철 환승의 버스 노선도 → 환승 하차 정류장
   */
  const handleMapPickStop = (which: 'origin' | 'transfer', stop: RouteStop) => {
    if (!draft) return
    if (which === 'transfer' || mode === 'none') {
      patch({
        destStopName: stop.name,
        destStopId: stop.id,
        destStopArsNo: stop.arsNo,
        destination: stop.name,
      })
      destStopSearch.reset()
      return
    }
    if (mode === 'subway') {
      patch({ transferStopName: stop.name, transferStopId: stop.id, transferStopArsNo: stop.arsNo })
      return
    }
    // 버스 환승 — 첫 버스 노선도에서 고른 정류장은 환승 정류장
    const hadSecondBus = draft.transferBusLineId.trim() !== ''
    patch({
      transferStopName: stop.name,
      transferStopId: stop.id,
      transferStopArsNo: stop.arsNo,
      transferBusLineId: '',
      ...(hadSecondBus ? EMPTY_DEST : {}),
    })
    transferSearch.reset()
    setOpenMap(null)
  }

  /* ---------- 도착 정류장 검색 결과 ---------- */

  const destQuery = destStopSearch.query.trim()
  const destFromStopId = draft ? (mode === 'bus' ? draft.transferStopId : draft.busStopId) : ''
  const destFromArsNo = draft ? (mode === 'bus' ? draft.transferStopArsNo : draft.arsNo) : ''
  const originOrder = draft
    ? (destStopsForSearch.find((s) => s.id === destFromStopId)?.order ?? null)
    : null
  // 왕복 노선은 회차지 뒤가 반대 방향이다 — 지금 타는 방향(같은 구간)의 정류장만 보여 준다
  const destReachable = destStopsForSearch.length > 0 ? reachableStops(destStopsForSearch, destFromStopId, destFromArsNo) : []
  const destRouteMatches =
    draft && destQuery.length >= 1 && destStopsForSearch.length > 0
      ? destReachable
          .filter(
            (s) =>
              s.name.toLowerCase().includes(destQuery.toLowerCase()) ||
              (s.arsNo !== '' && s.arsNo.includes(destQuery)),
          )
          .slice(0, 8)
      : []

  const originStopsBetween =
    draft && draft.busStopId && draft.destStopId
      ? stopsBetween(busRouteStops.stops, draft.busStopId, draft.destStopId)
      : null
  const transferStopsBetween =
    draft && draft.transferStopId && draft.destStopId
      ? stopsBetween(transferBusRouteStops.stops, draft.transferStopId, draft.destStopId)
      : null
  const originRideEstimate = estimateRideMinutes(originStopsBetween)
  const transferRideEstimate = estimateRideMinutes(transferStopsBetween)
  const destStopsCount = mode === 'bus' ? transferStopsBetween : mode === 'none' ? originStopsBetween : null
  const destRideEstimate = mode === 'bus' ? transferRideEstimate : mode === 'none' ? originRideEstimate : null
  const destFromLabel = mode === 'bus' ? '환승 정류장에서' : '출발에서'

  /** "31정거장 · 예상 약 49분" */
  const rideText = (stopsCount: number | null, estimate: number | null): string =>
    [stopsCount !== null ? `${stopsCount}정거장` : null, estimate !== null ? `예상 약 ${Math.round(estimate)}분` : null]
      .filter(Boolean)
      .join(' · ')

  // 노선도 하단에 보여 줄 '방금 채운 결과' 요약
  const originMapSummary = (() => {
    if (!draft) return null
    if (mode === 'none') {
      if (!draft.destStopId || !busRouteStops.stops.some((s) => s.id === draft.destStopId)) return null
      return `✓ 도착지로 설정: ${draft.destStopName}${draft.destStopArsNo ? ` · 정류소 ${draft.destStopArsNo}` : ''}${
        originStopsBetween !== null ? ` · 출발에서 ${rideText(originStopsBetween, originRideEstimate)}` : ''
      }`
    }
    if (!draft.transferStopId || !busRouteStops.stops.some((s) => s.id === draft.transferStopId)) return null
    return `✓ ${mode === 'bus' ? '환승 정류장' : '환승 하차 정류장'}으로 설정: ${draft.transferStopName}`
  })()

  const transferMapSummary = (() => {
    if (!draft || mode !== 'bus') return null
    if (!draft.destStopId || !transferBusRouteStops.stops.some((s) => s.id === draft.destStopId)) return null
    return `✓ 도착지로 설정: ${draft.destStopName}${draft.destStopArsNo ? ` · 정류소 ${draft.destStopArsNo}` : ''}${
      transferStopsBetween !== null ? ` · 환승 정류장에서 ${rideText(transferStopsBetween, transferRideEstimate)}` : ''
    }`
  })()

  const modeLabel = (m: TransferMode) => (m === 'none' ? '환승 없음' : m === 'subway' ? '지하철 환승' : '버스 환승')

  return (
    <div className="sheet-overlay" onClick={onClose}>
      <section
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label="내 루트 관리"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="sheet__head">
          <div>
            <h2>{view.mode === 'list' ? '내 루트 관리' : view.isNew ? '새 루트 추가' : '루트 수정'}</h2>
            <p>
              {view.mode === 'list'
                ? '출퇴근 루트를 탭으로 바꿔 쓸 수 있어요.'
                : '① 출발 → ② 환승(선택) → ③ 도착 순서로 편하게 입력하세요. 버스 칩을 누르면 노선도가 펼쳐져요.'}
            </p>
          </div>
          <button type="button" className="sheet__close" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </header>

        <div className="sheet__body">
          {view.mode === 'list' ? (
            <>
              <ul className="route-list">
                {routes.map((r) => {
                  const active = r.id === activeId
                  return (
                    <li key={r.id} className={`route-item ${active ? 'is-active' : ''}`}>
                      <div className="route-item__main">
                        <div className="route-item__name">
                          {r.name}
                          {active && <span className="tag tag--active">사용 중</span>}
                          <span className="tag tag--mode">{modeLabel(routeTransferMode(r))}</span>
                        </div>
                        <div className="route-item__summary">{routeSummary(r)}</div>
                      </div>
                      <div className="route-item__actions">
                        {!active && (
                          <button type="button" className="btn btn--ghost btn--sm" onClick={() => onSelect(r.id)}>
                            선택
                          </button>
                        )}
                        <button type="button" className="btn btn--ghost btn--sm" onClick={() => startEdit(r)}>
                          수정
                        </button>
                        {armedDeleteId === r.id ? (
                          <>
                            <button
                              type="button"
                              className="btn btn--danger btn--sm"
                              onClick={() => {
                                onDelete(r.id)
                                setArmedDeleteId(null)
                              }}
                            >
                              정말 삭제
                            </button>
                            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setArmedDeleteId(null)}>
                              취소
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm"
                            onClick={() => setArmedDeleteId(r.id)}
                            disabled={routes.length <= 1}
                            title={routes.length <= 1 ? '루트가 하나뿐이면 삭제할 수 없어요' : '루트 삭제'}
                          >
                            삭제
                          </button>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
              <button type="button" className="btn btn--primary btn--block" onClick={startAdd}>
                ＋ 새 루트 추가
              </button>
              <p className="sheet__hint">저장한 루트는 이 기기(브라우저)에만 저장돼요.</p>
            </>
          ) : (
            <form
              className="route-form"
              onSubmit={(e) => {
                e.preventDefault()
                handleSave()
              }}
            >
              <label className="field">
                <span className="field__label">루트 이름 (비워 두면 자동)</span>
                <input
                  type="text"
                  value={view.draft.name}
                  onChange={(e) => patch({ name: e.target.value })}
                  placeholder="예: 출근 · 영도구청 → 양산"
                />
              </label>

              {/* ① 출발 */}
              <section className="route-step" aria-label="출발">
                <h3 className="route-step__title">
                  <span className="route-step__num">1</span> 출발
                </h3>
                <div className="field">
                  <span className="field__label">출발 정류장 검색</span>
                  <input
                    type="search"
                    value={originSearch.query}
                    onChange={(e) => originSearch.setQuery(e.target.value)}
                    placeholder="정류장 이름 입력 (예: 영도구청)"
                    aria-label="출발 정류장 검색"
                  />
                  <StopSearchResults search={originSearch} onPick={pickOriginStop} />
                </div>

                <div className="field-grid">
                  <label className="field">
                    <span className="field__label">출발 정류장 이름 *</span>
                    <input
                      type="text"
                      value={view.draft.busStopName}
                      onChange={(e) => patch({ busStopName: e.target.value })}
                      placeholder="영도구청"
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">버스 노선 번호 *</span>
                    <input
                      type="text"
                      value={view.draft.busNo}
                      onChange={(e) => onBusNoChange(e.target.value)}
                      placeholder="88-1"
                    />
                  </label>
                </div>

                {view.draft.busStopId && (
                  <p className="picked-line">
                    ✓ {view.draft.busStopName}
                    {view.draft.arsNo ? ` · 정류소 ${view.draft.arsNo}` : ''} 선택됨
                  </p>
                )}
                <RouteChips
                  routes={originRoutes.routes}
                  selectedLineId={view.draft.lineId}
                  selectedBusNo={view.draft.busNo}
                  loading={originRoutes.loading}
                  message={originRoutes.message}
                  label="이 정류장을 지나는 버스"
                  onPick={pickOriginBus}
                />

                {openMap === 'origin' && (
                  <RouteMap
                    routeNo={view.draft.busNo.trim() || '버스'}
                    stops={busRouteStops.stops}
                    loading={busRouteStops.loading && view.draft.lineId.trim() !== ''}
                    stopId={view.draft.busStopId}
                    arsNo={view.draft.arsNo}
                    onPickStop={(stop) => handleMapPickStop('origin', stop)}
                    pickedStopId={mode === 'none' ? view.draft.destStopId : undefined}
                    pickHint={
                      mode === 'none'
                        ? '정류장을 누르면 도착지로 자동 입력돼요.'
                        : mode === 'bus'
                          ? '정류장을 누르면 이 버스에서 내려 갈아탈 환승 정류장으로 설정돼요.'
                          : '정류장을 누르면 이 버스에서 내려 지하철로 갈아탈 환승 하차 정류장으로 설정돼요.'
                    }
                    summary={originMapSummary}
                    message={
                      view.draft.lineId.trim()
                        ? null
                        : '이 노선의 노선 ID를 찾지 못해 정류장 순서를 불러올 수 없어요. 버스 번호를 직접 입력했으면 도착 정류장 검색을 이용해 주세요.'
                    }
                    onCollapse={() => setOpenMap(null)}
                  />
                )}
              </section>

              {/* ② 환승 */}
              <section className="route-step" aria-label="환승">
                <h3 className="route-step__title">
                  <span className="route-step__num">2</span> 환승 <span className="route-step__optional">(선택)</span>
                </h3>
                <div className="segmented" role="radiogroup" aria-label="환승 방식">
                  {(
                    [
                      ['none', '환승 없음 (직통)'],
                      ['subway', '지하철 환승'],
                      ['bus', '버스 환승'],
                    ] as [TransferMode, string][]
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={mode === value}
                      className={`segmented__item ${mode === value ? 'is-active' : ''}`}
                      onClick={() => patch({ transferMode: value })}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {mode === 'none' && (
                  <p className="route-step__note">버스 한 번으로 도착해요. 환승 입력 없이 그대로 저장할 수 있어요.</p>
                )}

                {mode === 'subway' && (
                  <>
                    <div className="field-grid">
                      <label className="field">
                        <span className="field__label">환승 하차 정류장</span>
                        <input
                          type="text"
                          value={view.draft.transferStopName}
                          onChange={(e) => patch({ transferStopName: e.target.value })}
                          placeholder="중앙동"
                        />
                      </label>
                      <label className="field">
                        <span className="field__label">환승 도보 시간(분)</span>
                        <input
                          type="number"
                          min={0}
                          max={30}
                          inputMode="numeric"
                          value={Number.isFinite(view.draft.walkMinutes) ? view.draft.walkMinutes : 0}
                          onChange={(e) => patch({ walkMinutes: e.target.value === '' ? 0 : Number(e.target.value) })}
                          placeholder="3"
                        />
                      </label>
                    </div>

                    <div className="field">
                      <span className="field__label">환승 지하철역 검색</span>
                      <input
                        type="search"
                        value={subwaySearch.query}
                        onChange={(e) => subwaySearch.setQuery(e.target.value)}
                        placeholder="역 이름 입력 (예: 중앙)"
                        aria-label="환승 지하철역 검색"
                      />
                      <div className="search-results" aria-live="polite">
                        {subwaySearch.searching && <p className="search-msg">역을 찾는 중…</p>}
                        {subwaySearch.message && <p className="search-msg">{subwaySearch.message}</p>}
                        {subwaySearch.results.length > 0 && (
                          <ul className="search-list">
                            {subwaySearch.results.map((s) => (
                              <li key={s.scode}>
                                <button type="button" className="search-item" onClick={() => pickSubwayStation(s)}>
                                  <strong>{s.name.endsWith('역') ? s.name : `${s.name}역`}</strong>
                                  <span>{subwayLineLabel(s.line) || '노선 정보 없음'}</span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>

                    <div className="field-grid">
                      <label className="field">
                        <span className="field__label">환승 지하철역 *</span>
                        <input
                          type="text"
                          value={view.draft.subwayStationName}
                          onChange={(e) => patch({ subwayStationName: e.target.value })}
                          placeholder="중앙역"
                        />
                      </label>
                      <label className="field">
                        <span className="field__label">지하철 노선</span>
                        <input
                          type="text"
                          value={view.draft.subwayLine}
                          onChange={(e) => patch({ subwayLine: e.target.value })}
                          placeholder="1호선"
                        />
                      </label>
                    </div>

                    <label className="field">
                      <span className="field__label">방면</span>
                      <input
                        type="text"
                        value={view.draft.direction}
                        onChange={(e) => patch({ direction: e.target.value })}
                        placeholder="양산·노포 방면"
                      />
                    </label>
                  </>
                )}

                {mode === 'bus' && (
                  <>
                    <div className="field">
                      <span className="field__label">환승 정류장 검색</span>
                      <input
                        type="search"
                        value={transferSearch.query}
                        onChange={(e) => transferSearch.setQuery(e.target.value)}
                        placeholder="환승할 정류장 이름 입력 (예: 서면)"
                        aria-label="환승 정류장 검색"
                      />
                      <StopSearchResults search={transferSearch} onPick={pickTransferStop} />
                    </div>

                    <div className="field-grid">
                      <label className="field">
                        <span className="field__label">환승 정류장 *</span>
                        <input
                          type="text"
                          value={view.draft.transferStopName}
                          onChange={(e) => patch({ transferStopName: e.target.value })}
                          placeholder="중앙동"
                        />
                      </label>
                      <label className="field">
                        <span className="field__label">환승 버스 노선 번호 *</span>
                        <input
                          type="text"
                          value={view.draft.transferBusNo}
                          onChange={(e) => onTransferBusNoChange(e.target.value)}
                          placeholder="예: 101"
                        />
                      </label>
                    </div>

                    <RouteChips
                      routes={transferRoutes.routes}
                      selectedLineId={view.draft.transferBusLineId}
                      selectedBusNo={view.draft.transferBusNo}
                      loading={transferRoutes.loading}
                      message={transferRoutes.message}
                      label="환승 정류장을 지나는 버스"
                      onPick={pickTransferBus}
                    />

                    {openMap === 'transfer' && (
                      <RouteMap
                        routeNo={view.draft.transferBusNo.trim() || '환승 버스'}
                        stops={transferBusRouteStops.stops}
                        loading={transferBusRouteStops.loading && view.draft.transferBusLineId.trim() !== ''}
                        stopId={view.draft.transferStopId}
                        arsNo={view.draft.transferStopArsNo}
                        onPickStop={(stop) => handleMapPickStop('transfer', stop)}
                        pickedStopId={view.draft.destStopId}
                        pickHint="정류장을 누르면 도착지로 자동 입력돼요."
                        summary={transferMapSummary}
                        message={
                          view.draft.transferBusLineId.trim()
                            ? null
                            : '이 노선의 노선 ID를 찾지 못해 정류장 순서를 불러올 수 없어요. 도착 정류장 검색을 이용해 주세요.'
                        }
                        onCollapse={() => setOpenMap(null)}
                      />
                    )}

                    <label className="field">
                      <span className="field__label">환승 도보·대기 시간(분)</span>
                      <input
                        type="number"
                        min={0}
                        max={30}
                        inputMode="numeric"
                        value={Number.isFinite(view.draft.walkMinutes) ? view.draft.walkMinutes : 0}
                        onChange={(e) => patch({ walkMinutes: e.target.value === '' ? 0 : Number(e.target.value) })}
                        placeholder="3"
                      />
                    </label>
                  </>
                )}
              </section>

              {/* ③ 도착 */}
              <section className="route-step" aria-label="도착">
                <h3 className="route-step__title">
                  <span className="route-step__num">3</span> 도착
                </h3>

                {mode !== 'subway' && (
                  <div className="field">
                    <span className="field__label">도착 정류장 찾기 (선택)</span>
                    <input
                      type="search"
                      value={destStopSearch.query}
                      onChange={(e) => destStopSearch.setQuery(e.target.value)}
                      placeholder={destStopsForSearch.length > 0 ? '이 노선의 정류장 이름 입력 (예: 사상)' : '정류장 이름 입력 (예: 사상)'}
                      aria-label="도착 정류장 검색"
                    />
                    {destStopsForSearch.length > 0 ? (
                      <div className="search-results" aria-live="polite">
                        {destStopSearch.message && <p className="search-msg">{destStopSearch.message}</p>}
                        {destRouteMatches.length > 0 && (
                          <ul className="search-list">
                            {destRouteMatches.map((s) => {
                              const diff = originOrder !== null && s.order !== null ? s.order - originOrder : null
                              return (
                                <li key={`${s.order ?? ''}-${s.id}-${s.name}`}>
                                  <button
                                    type="button"
                                    className="search-item"
                                    onClick={() => pickDestStop({ id: s.id, name: s.name, arsNo: s.arsNo })}
                                  >
                                    <strong>{s.name}</strong>
                                    <span>
                                      {s.arsNo ? `정류소 ${s.arsNo}` : '정류소 번호 없음'}
                                      {diff !== null && diff > 0 ? ` · ${mode === 'bus' ? '환승 정류장에서' : '출발에서'} ${diff}정거장` : ''}
                                    </span>
                                  </button>
                                </li>
                              )
                            })}
                          </ul>
                        )}
                      </div>
                    ) : destStopsLoading ? (
                      <p className="search-msg">노선의 정류장 순서를 불러오는 중…</p>
                    ) : (
                      <StopSearchResults search={destStopSearch} onPick={pickDestStop} />
                    )}
                    {view.draft.destStopId && (
                      <p className="picked-line">
                        ✓ 도착 정류장: {view.draft.destStopName}
                        {view.draft.destStopArsNo ? ` · 정류소 ${view.draft.destStopArsNo}` : ''}
                        {destStopsCount !== null ? ` · ${destFromLabel} ${destStopsCount}정거장` : ''}
                        {destRideEstimate !== null ? ` · 예상 약 ${Math.round(destRideEstimate)}분 (정거장×95초 어림)` : ''}
                      </p>
                    )}
                    {view.draft.destStopId && destStopsCount === null && destStopsLoading && (
                      <p className="search-msg">노선 정류장 순서를 불러오면 정거장 수와 예상 시간이 채워져요.</p>
                    )}
                  </div>
                )}

                <label className="field">
                  <span className="field__label">최종 도착지 *</span>
                  <input
                    type="text"
                    value={view.draft.destination}
                    onChange={(e) => patch({ destination: e.target.value })}
                    placeholder="양산"
                  />
                </label>

                {mode !== 'subway' && (
                  <label className="field">
                    <span className="field__label">버스 소요 시간(분, 선택 — 비우면 정거장 수로 어림)</span>
                    <input
                      type="number"
                      min={1}
                      max={300}
                      inputMode="numeric"
                      value={view.draft.busRideMinutes ?? ''}
                      onChange={(e) => patch({ busRideMinutes: e.target.value === '' ? null : Number(e.target.value) })}
                      placeholder="예: 45"
                    />
                  </label>
                )}
              </section>

              <details className="advanced">
                <summary>고급 코드 보기 (정류장 ID · 정류소 번호 · 역 코드 · 노선 ID)</summary>
                <div className="advanced__body">
                  <div className="field-grid">
                    <label className="field">
                      <span className="field__label">정류장 ID (bstopid)</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={view.draft.busStopId}
                        onChange={(e) => patch({ busStopId: e.target.value })}
                        placeholder="170990201"
                      />
                    </label>
                    <label className="field">
                      <span className="field__label">정류소 번호 (arsno)</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={view.draft.arsNo}
                        onChange={(e) => patch({ arsNo: e.target.value })}
                        placeholder="04073"
                      />
                    </label>
                  </div>
                  <div className="field-grid">
                    <label className="field">
                      <span className="field__label">환승 정류장 ID</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={view.draft.transferStopId}
                        onChange={(e) => patch({ transferStopId: e.target.value })}
                        placeholder="510130000"
                      />
                    </label>
                    <label className="field">
                      <span className="field__label">도착 정류장 ID</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={view.draft.destStopId}
                        onChange={(e) => patch({ destStopId: e.target.value })}
                        placeholder="514170000"
                      />
                    </label>
                  </div>
                  <div className="field-grid">
                    <label className="field">
                      <span className="field__label">지하철 역 코드 (scode)</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={view.draft.scode}
                        onChange={(e) => patch({ scode: e.target.value })}
                        placeholder="112"
                      />
                    </label>
                    <label className="field">
                      <span className="field__label">노선 ID (lineid)</span>
                      <input
                        type="text"
                        value={view.draft.lineId}
                        onChange={(e) => patch({ lineId: e.target.value })}
                        placeholder="5200088100"
                      />
                    </label>
                  </div>
                  <label className="field">
                    <span className="field__label">환승 버스 노선 ID</span>
                    <input
                      type="text"
                      value={view.draft.transferBusLineId}
                      onChange={(e) => patch({ transferBusLineId: e.target.value })}
                      placeholder="환승 버스 노선 ID"
                    />
                  </label>
                  <p className="search-msg">
                    정류장·노선·역을 검색해서 고르면 자동으로 채워집니다. 직접 고칠 때만 열어 보세요.
                  </p>
                </div>
              </details>

              {errors.length > 0 && (
                <ul className="form-errors" role="alert">
                  {errors.map((msg) => (
                    <li key={msg}>{msg}</li>
                  ))}
                </ul>
              )}

              <div className="sheet__actions">
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => {
                    setErrors([])
                    setView({ mode: 'list' })
                  }}
                >
                  취소
                </button>
                <button type="submit" className="btn btn--primary">
                  저장
                </button>
              </div>
            </form>
          )}
        </div>
      </section>
    </div>
  )
}
