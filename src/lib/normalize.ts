/**
 * 백엔드(`/api/transit/...`) 응답을 앱 내부 자료형으로 정리한다.
 *
 * 백엔드가 snake_case / camelCase 중 어느 쪽을 쓰더라도 동작하도록
 * 여러 별칭 키를 관대하게 읽는다. 값이 없으면 지어내지 않고 null 로 둔다.
 */
import type {
  BusArrival,
  CommuteData,
  CommutePlan,
  RouteStop,
  StopRoute,
  StopSearchResult,
  SubwayStation,
  TrainArrival,
} from '../types'
import { normalizeClockValue } from './time'

type Dict = Record<string, unknown>

function isDict(v: unknown): v is Dict {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function asDict(v: unknown): Dict {
  return isDict(v) ? v : {}
}

/** 첫 번째로 존재하는(undefined/null 이 아닌) 키 값을 돌려준다. */
export function pick(obj: unknown, ...keys: string[]): unknown {
  if (!isDict(obj)) return undefined
  for (const k of keys) {
    const v = obj[k]
    if (v !== undefined && v !== null) return v
  }
  return undefined
}

export function toNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'string') {
    const s = v.trim()
    if (!s) return null
    const n = Number(s)
    if (Number.isFinite(n)) return n
  }
  return null
}

export function toText(v: unknown): string | null {
  if (typeof v === 'string') {
    const s = v.trim()
    return s ? s : null
  }
  if (typeof v === 'number' && Number.isFinite(v)) return String(v)
  return null
}

export function toBool(v: unknown): boolean {
  if (typeof v === 'boolean') return v
  if (typeof v === 'number') return v !== 0
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase()
    return s === '1' || s === 'true' || s === 'y' || s === 'yes'
  }
  return false
}

/** HH:MM 시각 문자열을 정리하되, "HH:MM" 이 아니면 원문을 그대로 둔다. */
function clockOrRaw(v: unknown): string | null {
  const raw = toText(v)
  if (!raw) return null
  return normalizeClockValue(raw) ?? raw
}

function normalizeArrival(item: unknown): BusArrival | null {
  if (!isDict(item)) return null
  const lineNo =
    toText(pick(item, 'lineNo', 'lineno', 'line_no', 'bus_no', 'busNo', 'route_no', 'routeNo', 'line')) ?? ''
  const min1 = toNumber(pick(item, 'min1', 'min_1', 'arrmin1', 'arrival_minutes_1', 'eta1', 'first_min', 'min'))
  const station1 = toNumber(
    pick(item, 'station1', 'station_1', 'arrstation1', 'remaining_stops_1', 'stops1', 'station'),
  )
  const min2 = toNumber(pick(item, 'min2', 'min_2', 'arrmin2', 'arrival_minutes_2', 'eta2', 'second_min'))
  const station2 = toNumber(pick(item, 'station2', 'station_2', 'arrstation2', 'remaining_stops_2', 'stops2'))

  // 첫 차/두 번째 차 정보가 중첩 객체로 오는 경우도 지원
  const first = asDict(pick(item, 'first', 'next', 'arrival1'))
  const second = asDict(pick(item, 'second', 'following', 'arrival2'))
  // 백엔드(`_arrival_from_row`)는 `buses: [{car_no, minutes, stops_left, low_plate, seat}]` 도 함께 준다.
  const buses = Array.isArray(item.buses) ? item.buses : []
  const bus1 = asDict(buses[0])
  const bus2 = asDict(buses[1])

  const out: BusArrival = {
    lineNo: lineNo || '버스',
    min1: min1 ?? toNumber(pick(first, 'min', 'minutes', 'eta')) ?? toNumber(pick(bus1, 'minutes')),
    station1:
      station1 ??
      toNumber(pick(first, 'station', 'stations', 'remaining_stops')) ??
      toNumber(pick(bus1, 'stops_left', 'station')),
    min2: min2 ?? toNumber(pick(second, 'min', 'minutes', 'eta')) ?? toNumber(pick(bus2, 'minutes')),
    station2:
      station2 ??
      toNumber(pick(second, 'station', 'stations', 'remaining_stops')) ??
      toNumber(pick(bus2, 'stops_left', 'station')),
    lowFloor1: toBool(
      pick(item, 'low_plate1', 'lowplate1', 'lowPlate1', 'lowFloor1', 'low_floor_1') ??
        pick(first, 'lowFloor', 'low_plate', 'low_floor') ??
        pick(bus1, 'low_plate'),
    ),
    lowFloor2: toBool(
      pick(item, 'low_plate2', 'lowplate2', 'lowPlate2', 'lowFloor2', 'low_floor_2') ??
        pick(second, 'lowFloor', 'low_plate', 'low_floor') ??
        pick(bus2, 'low_plate'),
    ),
    carNo1:
      toText(pick(item, 'car_no1', 'carno1', 'carNo1', 'vehicle1', 'vehicle_no_1')) ??
      toText(pick(first, 'carNo', 'vehicle')) ??
      toText(pick(bus1, 'car_no')),
    carNo2:
      toText(pick(item, 'car_no2', 'carno2', 'carNo2', 'vehicle2', 'vehicle_no_2')) ??
      toText(pick(second, 'carNo', 'vehicle')) ??
      toText(pick(bus2, 'car_no')),
    stopOrder: toNumber(pick(item, 'stop_order', 'stopOrder', 'bstopidx', 'order')),
    lineId: toText(pick(item, 'lineid', 'lineId', 'line_id')),
  }

  // 남은 분 정보가 하나도 없으면 쓸모없는 항목으로 본다.
  if (out.min1 === null && out.min2 === null) return null
  return out
}

function firstArray(...candidates: unknown[]): unknown[] {
  for (const c of candidates) {
    if (Array.isArray(c)) return c
  }
  return []
}

export function normalizeBusArrivals(raw: unknown): BusArrival[] {
  const root = asDict(raw)
  const bus = root.bus
  const list = firstArray(
    pick(bus, 'arrivals', 'items', 'list', 'buses'),
    pick(root, 'arrivals', 'bus_arrivals', 'busArrivals', 'items', 'buses', 'data'),
    Array.isArray(bus) ? bus : undefined,
  )
  return list
    .map(normalizeArrival)
    .filter((a): a is BusArrival => a !== null)
    .sort((a, b) => (a.min1 ?? 9999) - (b.min1 ?? 9999))
}

function normalizeTrain(item: unknown): TrainArrival | null {
  if (!isDict(item)) return null
  // 백엔드는 `at`(ISO 8601) · `minutes_left` · `toward`(종착역명) 을 준다.
  const time = clockOrRaw(
    pick(item, 'at', 'time', 'arrival_time', 'arrivalTime', 'departure_time', 'departureTime', 'dep_time', 'depTime', 'train_time', 'eta_time', 'arrival'),
  )
  const minutesUntil =
    toNumber(
      pick(item, 'minutes_left', 'minutesUntil', 'minutes_until', 'remaining_minutes', 'remainingMinutes', 'minutes', 'min', 'in_minutes', 'eta_minutes', 'minutes_away', 'remaining'),
    ) ?? (() => {
      const secs = toNumber(pick(item, 'in_seconds'))
      return secs === null ? null : Math.max(0, Math.floor(secs / 60))
    })()
  const destination = toText(
    pick(item, 'toward', 'destination', 'dest', 'headsign', 'end_station', 'arrival_place', 'arrive_place', 'bound_for', 'express_dest'),
  )
  const direction = toText(pick(item, 'direction', 'dir', 'updown', 'way', 'line_name', 'line'))
  if (!time && minutesUntil === null) return null
  return { time: time ?? '', minutesUntil, destination, direction }
}

export function normalizeSubwayTrains(raw: unknown): TrainArrival[] {
  const root = asDict(raw)
  const subway = root.subway
  const list = firstArray(
    pick(subway, 'trains', 'next', 'arrivals', 'items', 'list'),
    pick(root, 'trains', 'next_trains', 'subway_next', 'subwayNext', 'subway_trains', 'items', 'data'),
    Array.isArray(subway) ? subway : undefined,
  )
  return list
    .map(normalizeTrain)
    .filter((t): t is TrainArrival => t !== null)
    .sort((a, b) => (a.minutesUntil ?? 9999) - (b.minutesUntil ?? 9999))
}

export function normalizePlan(raw: unknown): CommutePlan {
  const root = asDict(raw)
  const plan = asDict(pick(root, 'plan', 'commute', 'itinerary', 'summary', 'estimate', 'timeline'))
  const src = Object.keys(plan).length ? plan : root

  const arrive = clockOrRaw(
    pick(
      src,
      'arriveAt',
      'arrive_at',
      'arrival_time',
      'arrival_at',
      'arrivalTime',
      'estimated_arrival',
      'destination_arrival_time',
      'destination_arrival_at',
      'final_arrival_time',
      'arrive_time',
      'arrival_datetime',
      'arrival',
    ),
  )

  const walkFromPlan = toNumber(
    pick(src, 'transferWalkMinutes', 'transfer_walk_minutes', 'walkMinutes', 'walk_minutes', 'walking_minutes', 'transfer_minutes', 'transfer_time_minutes'),
  )
  const walkFromPlanObj = walkFromPlan ?? toNumber(pick(asDict(pick(src, 'transfer', 'walk')), 'minutes', 'walk_minutes'))

  const boardBus = clockOrRaw(pick(src, 'busBoardAt', 'bus_board_at', 'bus_departure_time', 'bus_board_time', 'board_bus_at', 'bus_eta_time'))
  const boardSubway = clockOrRaw(
    pick(src, 'subwayBoardAt', 'subway_board_at', 'subway_departure_time', 'subway_board_time', 'board_subway_at', 'train_time', 'next_train_time', 'subway_eta_time'),
  )

  const feasibleRaw = pick(src, 'feasible', 'can_catch', 'catchable', 'available')
  const feasible = typeof feasibleRaw === 'boolean' ? feasibleRaw : null

  // 백엔드(`plan_commute`)는 legs 배열에 구간별 값을 담아 준다:
  // [{kind:'bus', ride_min, board_at, ...}, {kind:'walk', minutes}, {kind:'subway', ride_min, board_at}, {kind:'transfer'}, {kind:'subway', ...}]
  const legs = Array.isArray(src.legs) ? src.legs.map(asDict) : Array.isArray(root.legs) ? root.legs.map(asDict) : []
  const legBus = legs.find((l) => pick(l, 'kind', 'type') === 'bus')
  const legWalk = legs.find((l) => pick(l, 'kind', 'type') === 'walk')
  const subwayLegs = legs.filter((l) => pick(l, 'kind', 'type') === 'subway')
  const subwayRideSum = subwayLegs.reduce<number | null>((acc, l) => {
    const v = toNumber(pick(l, 'ride_min', 'ride_minutes', 'minutes'))
    if (v === null) return acc
    return (acc ?? 0) + v
  }, null)
  const legBusRide = toNumber(pick(legBus, 'ride_min', 'ride_minutes', 'minutes'))
  const legBusBoard = clockOrRaw(pick(legBus, 'board_at', 'board_time', 'depart_at'))
  const legWalkMin = toNumber(pick(legWalk, 'minutes', 'walk_minutes', 'min'))
  const legSubwayBoard = clockOrRaw(pick(subwayLegs[0], 'board_at', 'board_time', 'depart_at'))

  return {
    arriveAt: arrive,
    totalMinutes: toNumber(
      pick(src, 'totalMinutes', 'total_minutes', 'total_duration_minutes', 'total_duration', 'total_min', 'duration_minutes', 'total_time_minutes'),
    ),
    busRideMinutes:
      toNumber(pick(src, 'busRideMinutes', 'bus_ride_minutes', 'bus_minutes', 'bus_duration_minutes', 'bus_travel_minutes', 'bus_time_minutes')) ??
      legBusRide,
    transferWalkMinutes: walkFromPlanObj ?? legWalkMin,
    subwayRideMinutes:
      toNumber(
        pick(src, 'subwayRideMinutes', 'subway_ride_minutes', 'subway_minutes', 'subway_duration_minutes', 'subway_travel_minutes', 'train_ride_minutes', 'train_minutes', 'subway_time_minutes'),
      ) ?? subwayRideSum,
    busBoardAt: boardBus ?? legBusBoard,
    subwayBoardAt: boardSubway ?? legSubwayBoard,
    feasible,
  }
}

/** `/api/transit/commute` (또는 arrivals 응답) → CommuteData */
export function normalizeCommute(raw: unknown, now: Date = new Date()): CommuteData {
  const root = asDict(raw)
  const busObj = asDict(pick(root, 'bus'))

  return {
    fetchedAt: now.toISOString(),
    bus: {
      stopName: toText(pick(busObj, 'stop_name', 'stopName', 'nodenm', 'name', 'stop')),
      lineNo: toText(pick(busObj, 'line_no', 'lineNo', 'lineno', 'bus_no', 'busNo', 'route_no')),
      arrivals: normalizeBusArrivals(raw),
    },
    subway: {
      stationName: toText(
        pick(asDict(pick(root, 'subway')), 'station_name', 'stationName', 'station', 'name') ??
          pick(asDict(pick(root, 'station')), 'name', 'station_name'),
      ),
      direction: toText(pick(asDict(pick(root, 'subway')), 'direction', 'dir', '방면') ?? pick(asDict(pick(root, 'direction')), 'label', 'toward')),
      trains: normalizeSubwayTrains(raw),
    },
    plan: normalizePlan(raw),
  }
}

/** `/api/transit/health` → API 키 설정 여부 등 */
export function normalizeHealth(raw: unknown): { apiKeyConfigured: boolean | null; status: string | null } {
  const root = asDict(raw)
  const nestedKey = asDict(pick(root, 'api_key', 'apiKey'))
  const keyVal = pick(
    root,
    'api_key_configured',
    'apiKeyConfigured',
    'api_key_set',
    'apiKeySet',
    'has_api_key',
    'hasApiKey',
    'key_configured',
    'keyConfigured',
    'data_go_kr_configured',
    'dataGoKrConfigured',
  ) ?? pick(nestedKey, 'configured', 'is_set', 'set')
  const status = toText(pick(root, 'status', 'service', 'state'))
  let configured: boolean | null = null
  if (typeof keyVal === 'boolean') configured = keyVal
  else if (typeof keyVal === 'string') configured = toBool(keyVal)
  return { apiKeyConfigured: configured, status }
}

/** `/api/transit/bus/stops` → 정류장 검색 결과 */
export function normalizeStops(raw: unknown): StopSearchResult[] {
  const root = asDict(raw)
  let list: unknown[] = firstArray(pick(root, 'stops', 'items', 'results', 'list'), root.data)
  if (list.length === 0 && Array.isArray(raw)) list = raw
  const out: StopSearchResult[] = []
  for (const it of list) {
    if (!isDict(it)) continue
    const name = toText(pick(it, 'name', 'stop_name', 'nodenm', 'bstopnm', 'nodenm_ko'))
    const id = toText(pick(it, 'id', 'bstopid', 'bstopId', 'nodeid', 'node_id', 'stop_id'))
    const arsNo = toText(pick(it, 'arsNo', 'arsno', 'ars_no', 'stop_no')) ?? ''
    const type = toText(pick(it, 'type', 'stoptype', 'stop_type'))
    if (!name) continue
    out.push(type ? { id: id ?? '', name, arsNo, type } : { id: id ?? '', name, arsNo })
  }
  return out
}

/**
 * `/api/transit/bus/arrivals` 응답에서 '이 정류장을 지나는 노선 목록' 을 뽑는다.
 * 도착 예정이 아직 없는 노선(min1·min2 없음)도 빼지 않고 모두 남긴다.
 */
export function normalizeStopRoutes(raw: unknown): StopRoute[] {
  const root = asDict(raw)
  const list = firstArray(pick(root, 'arrivals', 'routes', 'items', 'list', 'data'))
  const out: StopRoute[] = []
  const seen = new Set<string>()
  for (const it of list) {
    if (!isDict(it)) continue
    const routeNo = toText(pick(it, 'route_no', 'routeNo', 'lineno', 'line_no', 'lineNo', 'bus_no'))
    if (!routeNo) continue
    const lineId = toText(pick(it, 'lineid', 'lineId', 'line_id')) ?? ''
    const key = `${routeNo}|${lineId}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({
      routeNo,
      lineId,
      min1: toNumber(pick(it, 'min1', 'min_1', 'minutes')),
      station1: toNumber(pick(it, 'station1', 'station_1', 'stops_left')),
      stopOrder: toNumber(pick(it, 'stop_order', 'stopOrder', 'bstopidx')),
    })
  }
  return out
}

/** `/api/transit/bus/route` → 노선의 정류소 순서 */
export function normalizeRouteStops(raw: unknown): RouteStop[] {
  const root = asDict(raw)
  const list = firstArray(pick(root, 'stops', 'items', 'list', 'data'))
  const out: RouteStop[] = []
  for (const it of list) {
    if (!isDict(it)) continue
    const name = toText(pick(it, 'name', 'bstopnm', 'stop_name', 'nodenm'))
    const id = toText(pick(it, 'bstopid', 'id', 'nodeid', 'node_id', 'stop_id')) ?? ''
    if (!name) continue
    out.push({
      order: toNumber(pick(it, 'order', 'bstopidx', 'index')),
      id,
      name,
      arsNo: toText(pick(it, 'arsno', 'arsNo', 'ars_no')) ?? '',
      turnaround: toBool(pick(it, 'turnaround', 'rpoint', 'is_turnaround')) || undefined,
      routeNo: toText(pick(it, 'route_no', 'routeNo', 'lineno')) ?? undefined,
    })
  }
  out.sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999))
  return out
}

/** `/api/transit/subway/stations` → 역 검색 결과 */
export function normalizeSubwayStations(raw: unknown): SubwayStation[] {
  const root = asDict(raw)
  const list = firstArray(pick(root, 'stations', 'items', 'results', 'list', 'data'))
  const out: SubwayStation[] = []
  for (const it of list) {
    if (!isDict(it)) continue
    const name = toText(pick(it, 'name', 'station_name', 'stationName'))
    const scode = toText(pick(it, 'scode', 'code', 'station_code', 'id'))
    const line = toText(pick(it, 'line', 'line_name', 'lineName')) ?? ''
    if (!name || !scode) continue
    out.push({ scode, name, line })
  }
  return out
}

/** 역 코드 대역/문자열 → 화면 표시용 노선명 ("1" → "1호선", "동해선" 그대로) */
export function subwayLineLabel(line: string): string {
  const s = line.trim()
  if (!s) return ''
  if (/^\d+$/.test(s)) return `${s}호선`
  return s
}

/**
 * 응답 본문에서 서버 오류를 찾아낸다.
 * 백엔드 `TransitError.as_dict()` = { ok:false, error:'missing_api_key'|'bus_not_found'|..., message, hint?, detail? }
 * health 응답처럼 status 만 'missing_api_key' 인 정상(200) 응답은 오류로 보지 않는다.
 */
export function detectServerError(body: unknown): { code: string; message: string | null } | null {
  if (!isDict(body)) return null
  const ok = pick(body, 'ok', 'success')
  const errCode = toText(pick(body, 'error', 'code'))
  const status = toText(pick(body, 'status'))
  const message = toText(pick(body, 'message', 'detail'))

  const isError = ok === false || errCode !== null || status === 'error' || status === 'unavailable'
  if (!isError) return null

  const joined = [errCode, message, status].filter(Boolean).join(' ').toLowerCase()
  if (joined.includes('missing_api_key') || (joined.includes('api key') && (joined.includes('missing') || joined.includes('not configured')))) {
    return { code: 'missing_api_key', message: message ?? null }
  }
  return { code: errCode ?? status ?? 'error', message: message ?? null }
}
