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
  StopSearchResult,
  TrainArrival,
} from '../types'
import { TransitApiError } from '../types'
import {
  detectServerError,
  normalizeBusArrivals,
  normalizeCommute,
  normalizeHealth,
  normalizePlan,
  normalizeStops,
  normalizeSubwayTrains,
} from './normalize'
import { lineMatches } from './time'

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
  return filterRouteBus(normalizeBusArrivals(body), route)
}

export async function fetchSubwayNext(route: CommuteRoute, signal?: AbortSignal): Promise<TrainArrival[]> {
  const body = await requestJson('/api/transit/subway/next', subwayParams(route), signal)
  return normalizeSubwayTrains(body)
}

/**
 * 출퇴근 전체 정보를 가져온다.
 * 1) `/api/transit/commute` 를 먼저 호출
 * 2) 응답에 버스/지하철 항목이 비어 있으면 각각의 엔드포인트로 보강
 * 3) commute 엔드포인트 자체가 아직 없으면(404) 개별 엔드포인트로 대체
 */
export async function fetchCommute(route: CommuteRoute, signal?: AbortSignal): Promise<CommuteData> {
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

  // commute 응답이 계획 없이 개별 목록만 준 경우, 도착 예정 시각을 계산할 수 있는 만큼만 계산한다.
  data.plan = fillPlan(data.plan, route)

  return data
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

export async function fetchHealth(signal?: AbortSignal): Promise<{ apiKeyConfigured: boolean | null; status: string | null }> {
  const body = await requestJson('/api/transit/health', undefined, signal)
  return normalizeHealth(body)
}
