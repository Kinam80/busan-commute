/**
 * `https://api.hancum.com/api/transit/...` 백엔드 클라이언트.
 *
 * - 실패(503 missing_api_key, 404, 네트워크 오류 등)를 절대 더미 데이터로 가리지 않는다.
 * - 모든 실패는 TransitApiError 로 던져 UI 가 솔직한 상태 배너를 띄운다.
 */
import type {
  BusArrival,
  CommuteData,
  CommutePlan,
  CommuteRoute,
  RouteStop,
  StopRoute,
  StopSearchResult,
  SubwayStation,
  TrainArrival,
} from '../types'
import { TransitApiError } from '../types'
import {
  detectServerError,
  normalizeBusArrivals,
  normalizeCommute,
  normalizeHealth,
  normalizePlan,
  normalizeRouteStops,
  normalizeStopRoutes,
  normalizeStops,
  normalizeSubwayStations,
  normalizeSubwayTrains,
} from './normalize'
import { lineMatches } from './time'
import { routeTransferMode } from './routes'
import { estimateBusTransfer, estimateDirectBus, stopsBetween } from './directPlan'

export const API_BASE = (import.meta.env.VITE_API_BASE ?? 'https://api.hancum.com').replace(/\/+$/, '')

type Params = Record<string, string | number | null | undefined>

function buildUrl(path: string, params?: Params): string {
  const url = new URL(`${API_BASE}${path}`)
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v === null || v === undefined) continue
      const s = String(v).trim()
      if (!s) continue
      url.searchParams.set(k, s)
    }
  }
  return url.toString()
}

function classifyHttpError(status: number, body: unknown, rawText: string): TransitApiError {
  const text = rawText.toLowerCase()
  const serverErr = detectServerError(body)
  const rawDetail = body && typeof body === 'object' ? (body as Record<string, unknown>).detail : null
  const detail = serverErr?.message ?? (typeof rawDetail === 'string' ? rawDetail : null)

  if (
    serverErr?.code === 'missing_api_key' ||
    text.includes('missing_api_key') ||
    (status === 503 && (text.includes('api') || text.includes('키')))
  ) {
    return new TransitApiError(
      'missing_api_key',
      '서버에 공공데이터 API 키가 아직 설정되지 않았습니다. (missing_api_key)',
      status,
      detail ?? 'missing_api_key',
    )
  }
  // 백엔드가 구체적인 오류 코드를 JSON 으로 준 경우(bus_not_found, direction_not_found, no_more_trains …)
  if (serverErr && serverErr.code !== 'error') {
    return new TransitApiError('unavailable', serverErr.message ?? '실시간 정보를 불러올 수 없습니다.', status, serverErr.code)
  }
  if (status === 404) {
    return new TransitApiError('not_found', '실시간 교통 API 주소를 찾을 수 없습니다. (404)', status, detail)
  }
  if (status === 503) {
    return new TransitApiError('unavailable', detail ?? '실시간 교통 서버가 일시적으로 응답할 수 없습니다. (503)', status, detail)
  }
  return new TransitApiError('http', detail ?? `서버가 오류를 반환했습니다. (HTTP ${status})`, status, detail)
}

async function requestJson(path: string, params?: Params, signal?: AbortSignal): Promise<unknown> {
  let res: Response
  try {
    res = await fetch(buildUrl(path, params), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
      cache: 'no-store',
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new TransitApiError('network', '네트워크에 연결할 수 없습니다. 연결을 확인한 뒤 다시 시도해 주세요.')
  }

  let rawText = ''
  try {
    rawText = await res.text()
  } catch {
    rawText = ''
  }
  let body: unknown = null
  if (rawText) {
    try {
      body = JSON.parse(rawText)
    } catch {
      body = null
    }
  }

  if (!res.ok) throw classifyHttpError(res.status, body, rawText)

  if (body === null && rawText.trim()) {
    throw new TransitApiError('parse', '서버 응답을 JSON 으로 해석하지 못했습니다.', res.status)
  }

  const serverErr = detectServerError(body)
  if (serverErr) {
    if (serverErr.code === 'missing_api_key' || serverErr.code.toLowerCase().includes('missing_api_key')) {
      throw new TransitApiError(
        'missing_api_key',
        '서버에 공공데이터 API 키가 아직 설정되지 않았습니다. (missing_api_key)',
        res.status,
        serverErr.message ?? serverErr.code,
      )
    }
    throw new TransitApiError('unavailable', serverErr.message ?? '실시간 정보를 지금 불러올 수 없습니다.', res.status, serverErr.code)
  }
  return body
}

/**
 * 화면용 방면 표시("양산·노포 방면")에서 백엔드 `direction` 인자(종착역명)를 뽑는다.
 * 백엔드 resolve_direction 은 '노포', '양산', 역코드, up/down 만 받는다.
 */
export function directionParam(route: CommuteRoute): string {
  const raw = route.direction.trim()
  if (!raw) return ''
  for (const name of ['노포', '양산']) {
    if (raw.includes(name)) return name
  }
  return raw.replace(/방면/g, '').replace(/[·,/]/g, ' ').trim().split(/\s+/)[0] ?? ''
}

/**
 * `/api/transit/commute` 질의 값 — office-server-v2 `routers/transit.py` 계약 그대로.
 * (bus_stop_id, bus_line, bus_line_id, walk_min, board_station, board_direction, dest_station)
 */
export function commuteParams(route: CommuteRoute): Params {
  return {
    bus_stop_id: route.busStopId,
    bus_line: route.busNo,
    bus_line_id: route.lineId,
    walk_min: route.walkMinutes,
    board_station: route.scode || route.subwayStationName,
    board_direction: directionParam(route),
    dest_station: route.destination,
  }
}

export function arrivalsParams(route: CommuteRoute): Params {
  return {
    bstopid: route.busStopId,
    arsno: route.arsNo,
    lineid: route.lineId,
    route_no: route.busNo,
    limit: 60,
  }
}

export function subwayParams(route: CommuteRoute): Params {
  return {
    scode: route.scode || undefined,
    name: route.scode ? undefined : route.subwayStationName.replace(/역$/, '') || undefined,
    direction: directionParam(route) || undefined,
    count: 3,
  }
}

function filterRouteBus(arrivals: BusArrival[], route: CommuteRoute): BusArrival[] {
  const matching = arrivals.filter((a) => lineMatches(a.lineNo, route.busNo))
  return matching.length ? matching : []
}

function emptyPlan(): CommutePlan {
  return {
    arriveAt: null,
    totalMinutes: null,
    busRideMinutes: null,
    transferWalkMinutes: null,
    subwayRideMinutes: null,
    busBoardAt: null,
    subwayBoardAt: null,
    feasible: null,
  }
}

export async function fetchBusArrivals(route: CommuteRoute, signal?: AbortSignal): Promise<BusArrival[]> {
  const body = await requestJson('/api/transit/bus/arrivals', arrivalsParams(route), signal)
  let arrivals = filterRouteBus(normalizeBusArrivals(body), route)
  // 노선 ID 가 다른 노선에 남아 있어(예전 화면에서 번호만 바꿈) 서버 필터가 비어 버리면
  // 노선 번호만으로 한 번 더 찾는다.
  if (arrivals.length === 0 && route.lineId.trim() && route.busNo.trim()) {
    const retryBody = await requestJson(
      '/api/transit/bus/arrivals',
      { ...arrivalsParams(route), lineid: undefined },
      signal,
    )
    arrivals = filterRouteBus(normalizeBusArrivals(retryBody), route)
  }
  return arrivals
}

/** 임의의 정류장에서 특정 노선의 실시간 도착 (버스 환승 두 번째 구간용) */
export async function fetchBusArrivalsAtStop(
  stop: { stopId?: string; arsNo?: string; busNo?: string; lineId?: string },
  signal?: AbortSignal,
): Promise<BusArrival[]> {
  const body = await requestJson(
    '/api/transit/bus/arrivals',
    {
      bstopid: stop.stopId || undefined,
      arsno: stop.stopId ? undefined : stop.arsNo || undefined,
      lineid: stop.lineId || undefined,
      route_no: stop.busNo || undefined,
      limit: 60,
    },
    signal,
  )
  const arrivals = normalizeBusArrivals(body)
  if (!stop.busNo) return arrivals
  return arrivals.filter((a) => lineMatches(a.lineNo, stop.busNo as string))
}

export async function fetchSubwayNext(route: CommuteRoute, signal?: AbortSignal): Promise<TrainArrival[]> {
  const body = await requestJson('/api/transit/subway/next', subwayParams(route), signal)
  return normalizeSubwayTrains(body)
}

/**
 * 출퇴근 전체 정보를 가져온다 — 루트의 환승 방식에 따라 경로를 나눈다.
 * - subway: `/api/transit/commute` (실패 시 개별 엔드포인트로 보강)
 * - none:   버스 직통 — 도착정보 실시간 + (정거장 수 또는 입력한 소요 시간으로) 도착 예정 어림
 * - bus:    버스 환승 — 출발·환승 정류장 도착정보 실시간 + 도착 예정 어림
 * 어느 경우에도 없는 값을 지어내지 않는다.
 */
export async function fetchCommute(route: CommuteRoute, signal?: AbortSignal): Promise<CommuteData> {
  const mode = routeTransferMode(route)
  if (mode === 'none') return fetchDirectBusCommute(route, signal)
  if (mode === 'bus') return fetchBusTransferCommute(route, signal)
  return fetchSubwayCommute(route, signal)
}

async function fetchSubwayCommute(route: CommuteRoute, signal?: AbortSignal): Promise<CommuteData> {
  let data: CommuteData | null = null
  let primaryError: TransitApiError | null = null

  try {
    const body = await requestJson('/api/transit/commute', commuteParams(route), signal)
    data = normalizeCommute(body)
    data.bus.arrivals = filterRouteBus(data.bus.arrivals, route)
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    if (err instanceof TransitApiError) {
      primaryError = err
      if (err.kind === 'network' || err.kind === 'missing_api_key') throw err
    } else {
      throw err
    }
  }

  if (!data) {
    // commute 미구현(404) 또는 일시 오류 → 개별 엔드포인트로 시도
    const [busRes, subwayRes] = await Promise.allSettled([
      fetchBusArrivals(route, signal),
      fetchSubwayNext(route, signal),
    ])
    const arrivals = busRes.status === 'fulfilled' ? busRes.value : []
    const trains = subwayRes.status === 'fulfilled' ? subwayRes.value : []

    if (arrivals.length === 0 && trains.length === 0) {
      // 개별 호출도 실패했다면 첫 번째 오류를 그대로 알린다.
      const errs = [busRes, subwayRes]
        .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
        .map((r) => r.reason)
      const preferred = errs.find((e) => e instanceof TransitApiError && e.kind === 'missing_api_key') ?? errs[0] ?? primaryError
      if (preferred instanceof DOMException && preferred.name === 'AbortError') throw preferred
      throw preferred instanceof TransitApiError
        ? preferred
        : new TransitApiError('unknown', '실시간 정보를 불러오지 못했습니다.')
    }

    data = {
      fetchedAt: new Date().toISOString(),
      bus: { stopName: route.busStopName, lineNo: route.busNo, arrivals },
      subway: { stationName: route.subwayStationName, direction: route.direction, trains },
      plan: emptyPlan(),
    }
  } else {
    // commute 응답에 개별 목록이 빠져 있으면 보강
    if (data.bus.arrivals.length === 0) {
      try {
        data.bus.arrivals = await fetchBusArrivals(route, signal)
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err
      }
    }
    if (data.subway.trains.length === 0) {
      try {
        data.subway.trains = await fetchSubwayNext(route, signal)
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err
      }
    }
  }

  // 표시용 기본 이름을 채운다 (서버가 준 값이 있으면 그대로).
  data.bus.stopName = data.bus.stopName ?? route.busStopName
  data.bus.lineNo = data.bus.lineNo ?? route.busNo
  data.subway.stationName = data.subway.stationName ?? route.subwayStationName
  data.subway.direction = data.subway.direction ?? route.direction
  data.fetchedAt = new Date().toISOString()
  data.mode = 'subway'

  // commute 응답이 계획 없이 개별 목록만 준 경우, 도착 예정 시각을 계산할 수 있는 만큼만 계산한다.
  data.plan = fillPlan(data.plan, route)

  return data
}

/** 노선 ID 가 비어 있으면 정류장 경유 노선 목록에서 번호로 찾아낸다 (정류소 순서 조회용). */
async function resolveLineId(route: CommuteRoute, signal?: AbortSignal): Promise<string> {
  if (route.lineId.trim()) return route.lineId.trim()
  if (!route.busStopId.trim()) return ''
  try {
    const routes = await fetchStopRoutes(route.busStopId, signal)
    return routes.find((r) => lineMatches(r.routeNo, route.busNo))?.lineId ?? ''
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    return ''
  }
}

async function fetchRouteStopsSafe(lineId: string, signal?: AbortSignal): Promise<RouteStop[]> {
  if (!lineId) return []
  try {
    return await fetchBusRouteStops(lineId, signal)
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    return []
  }
}

/** 버스 직통 루트 — 실시간 버스 도착 + 도착 예정 시각(어림, 근거를 notes 로 밝힘) */
async function fetchDirectBusCommute(route: CommuteRoute, signal?: AbortSignal): Promise<CommuteData> {
  const arrivals = await fetchBusArrivals(route, signal)
  let stops: number | null = null
  if (route.destStopId.trim()) {
    const lineId = await resolveLineId(route, signal)
    const routeStops = await fetchRouteStopsSafe(lineId, signal)
    stops = stopsBetween(routeStops, route.busStopId, route.destStopId)
  }
  const waitMinutes = arrivals[0]?.min1 ?? null
  const est = estimateDirectBus({
    now: new Date(),
    waitMinutes,
    stops,
    givenRideMinutes: route.busRideMinutes,
  })
  return {
    fetchedAt: new Date().toISOString(),
    mode: 'none',
    bus: { stopName: route.busStopName, lineNo: route.busNo, arrivals },
    subway: { stationName: null, direction: null, trains: [] },
    notes: est.notes,
    plan: {
      ...emptyPlan(),
      arriveAt: est.arriveAt,
      totalMinutes: est.totalMinutes,
      busRideMinutes: est.rideMinutes,
      busRideSource: est.rideSource,
      busStops: est.stops,
    },
  }
}

/** 버스 환승 루트 — 출발 정류장 첫 버스 + 환승 정류장 갈아탈 버스 실시간 도착 + 도착 예정 어림 */
async function fetchBusTransferCommute(route: CommuteRoute, signal?: AbortSignal): Promise<CommuteData> {
  const secondStopId = route.transferStopId.trim()
  const [firstRes, secondRes] = await Promise.allSettled([
    fetchBusArrivals(route, signal),
    secondStopId
      ? fetchBusArrivalsAtStop(
          {
            stopId: secondStopId,
            arsNo: route.transferStopArsNo,
            busNo: route.transferBusNo,
            lineId: route.transferBusLineId,
          },
          signal,
        )
      : Promise.resolve([] as BusArrival[]),
  ])

  if (firstRes.status === 'rejected' && secondRes.status === 'rejected') {
    const errs = [firstRes.reason, secondRes.reason]
    if (errs.some((e) => e instanceof DOMException && e.name === 'AbortError')) {
      throw errs.find((e) => e instanceof DOMException && e.name === 'AbortError')
    }
    const preferred = errs.find((e) => e instanceof TransitApiError && e.kind === 'missing_api_key') ?? errs[0]
    throw preferred instanceof TransitApiError ? preferred : new TransitApiError('unknown', '실시간 정보를 불러오지 못했습니다.')
  }

  const arrivals = firstRes.status === 'fulfilled' ? firstRes.value : []
  const secondArrivals = secondRes.status === 'fulfilled' ? secondRes.value : []
  const notes: string[] = []
  if (!secondStopId) {
    notes.push('환승 정류장을 검색에서 고르면 환승 버스의 실시간 도착도 보여 드려요.')
  } else if (secondRes.status === 'rejected') {
    notes.push('환승 버스의 실시간 도착 정보를 불러오지 못했어요.')
  }

  const [firstLineId, secondLineId] = await Promise.all([
    resolveLineId(route, signal),
    route.transferBusLineId.trim() ||
      (secondStopId && route.transferBusNo.trim()
        ? fetchStopRoutes(secondStopId, signal)
            .then((list) => list.find((r) => lineMatches(r.routeNo, route.transferBusNo))?.lineId ?? '')
            .catch((err) => {
              if (err instanceof DOMException && err.name === 'AbortError') throw err
              return ''
            })
        : Promise.resolve('')),
  ])
  const [firstRouteStops, secondRouteStops] = await Promise.all([
    fetchRouteStopsSafe(firstLineId, signal),
    fetchRouteStopsSafe(secondLineId, signal),
  ])
  const firstStops = stopsBetween(firstRouteStops, route.busStopId, secondStopId)
  const secondStops = stopsBetween(secondRouteStops, secondStopId, route.destStopId)

  const waitMinutes = arrivals[0]?.min1 ?? null
  const secondWaitMinutes = secondArrivals[0]?.min1 ?? null
  const est = estimateBusTransfer({
    now: new Date(),
    waitMinutes,
    firstStops,
    givenRideMinutes: route.busRideMinutes,
    walkMinutes: route.walkMinutes,
    secondWaitMinutes,
    secondStops,
  })

  return {
    fetchedAt: new Date().toISOString(),
    mode: 'bus',
    bus: { stopName: route.busStopName, lineNo: route.busNo, arrivals },
    subway: { stationName: null, direction: null, trains: [] },
    transferBus: { stopName: route.transferStopName || null, lineNo: route.transferBusNo || null, arrivals: secondArrivals },
    notes: [...notes, ...est.notes],
    plan: {
      ...emptyPlan(),
      arriveAt: est.arriveAt,
      totalMinutes: est.totalMinutes,
      busRideMinutes: est.rideMinutes,
      transferWalkMinutes: route.walkMinutes,
      busRideSource: est.rideSource,
      busStops: firstStops,
    },
  }
}

/** 백엔드가 계산해 준 계획이 비어 있을 때, 확인 가능한 값만으로 보수적으로 계산한다. */
export function fillPlan(plan: CommutePlan, route: CommuteRoute): CommutePlan {
  const out: CommutePlan = { ...plan }
  if (out.transferWalkMinutes === null) out.transferWalkMinutes = route.walkMinutes
  return out
}

/** 단위 테스트·필요 시 사용: 응답 본문에서 계획만 정규화 */
export { normalizePlan }

export async function fetchStops(query: string, signal?: AbortSignal): Promise<StopSearchResult[]> {
  const body = await requestJson('/api/transit/bus/stops', { q: query }, signal)
  return normalizeStops(body)
}

/** 정류장을 지나는 버스 노선 목록 (도착 예정이 없는 노선도 포함) */
export async function fetchStopRoutes(stopId: string, signal?: AbortSignal): Promise<StopRoute[]> {
  const id = stopId.trim()
  if (!id) return []
  const body = await requestJson('/api/transit/bus/arrivals', { bstopid: id, limit: 60 }, signal)
  return normalizeStopRoutes(body)
}

/** 노선의 정류소 순서 — 출발·도착 정류장 정거장 수 계산과 도착 정류장 선택에 쓴다. */
export async function fetchBusRouteStops(lineId: string, signal?: AbortSignal): Promise<RouteStop[]> {
  const id = lineId.trim()
  if (!id) return []
  const body = await requestJson('/api/transit/bus/route', { lineid: id }, signal)
  return normalizeRouteStops(body)
}

/** 도시철도 역 검색 — 역 코드(scode) 자동 채움용 */
export async function fetchSubwayStations(query: string, signal?: AbortSignal): Promise<SubwayStation[]> {
  const body = await requestJson('/api/transit/subway/stations', { q: query.trim(), limit: 20 }, signal)
  return normalizeSubwayStations(body)
}

export async function fetchHealth(signal?: AbortSignal): Promise<{ apiKeyConfigured: boolean | null; status: string | null }> {
  const body = await requestJson('/api/transit/health', undefined, signal)
  return normalizeHealth(body)
}
