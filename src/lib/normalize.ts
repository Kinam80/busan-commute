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
  StopSearchResult,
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

  const out: BusArrival = {
    lineNo: lineNo || '버스',
    min1: min1 ?? toNumber(pick(first, 'min', 'minutes', 'eta')),
    station1: station1 ?? toNumber(pick(first, 'station', 'stations', 'remaining_stops')),
    min2: min2 ?? toNumber(pick(second, 'min', 'minutes', 'eta')),
    station2: station2 ?? toNumber(pick(second, 'station', 'stations', 'remaining_stops')),
    lowFloor1: toBool(pick(item, 'lowplate1', 'lowFloor1', 'low_floor_1') ?? pick(first, 'lowFloor', 'low_floor')),
    lowFloor2: toBool(pick(item, 'lowplate2', 'lowFloor2', 'low_floor_2') ?? pick(second, 'lowFloor', 'low_floor')),
    carNo1: toText(pick(item, 'carno1', 'carNo1', 'vehicle1', 'vehicle_no_1') ?? pick(first, 'carNo', 'vehicle')),
    carNo2: toText(pick(item, 'carno2', 'carNo2', 'vehicle2', 'vehicle_no_2') ?? pick(second, 'carNo', 'vehicle')),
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
  const time = clockOrRaw(pick(item, 'time', 'arrival_time', 'arrivalTime', 'departure_time', 'departureTime', 'dep_time', 'depTime', 'train_time', 'eta_time'))
  const minutesUntil = toNumber(
    pick(item, 'minutesUntil', 'minutes_until', 'remaining_minutes', 'remainingMinutes', 'minutes', 'min', 'in_minutes', 'eta_minutes', 'minutes_away', 'remaining'),
  )
  const destination = toText(pick(item, 'destination', 'dest', 'headsign', 'end_station', 'arrival_place', 'arrive_place', 'bound_for', 'express_dest'))
  const direction = toText(pick(item, 'direction', 'dir', 'updown', 'way', 'line_name'))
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

  return {
    arriveAt: arrive,
    totalMinutes: toNumber(pick(src, 'totalMinutes', 'total_minutes', 'total_duration_minutes', 'total_duration', 'total_min', 'duration_minutes', 'total_time_minutes')),
    busRideMinutes: toNumber(pick(src, 'busRideMinutes', 'bus_ride_minutes', 'bus_minutes', 'bus_duration_minutes', 'bus_travel_minutes', 'bus_time_minutes')),
    transferWalkMinutes: walkFromPlanObj,
    subwayRideMinutes: toNumber(
      pick(src, 'subwayRideMinutes', 'subway_ride_minutes', 'subway_minutes', 'subway_duration_minutes', 'subway_travel_minutes', 'train_ride_minutes', 'train_minutes', 'subway_time_minutes'),
    ),
    busBoardAt: boardBus,
    subwayBoardAt: boardSubway,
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
      stationName: toText(pick(asDict(pick(root, 'subway')), 'station_name', 'stationName', 'station', 'name')),
      direction: toText(pick(asDict(pick(root, 'subway')), 'direction', 'dir', '방면')),
      trains: normalizeSubwayTrains(raw),
    },
    plan: normalizePlan(raw),
  }
}

/** `/api/transit/health` → API 키 설정 여부 등 */
export function normalizeHealth(raw: unknown): { apiKeyConfigured: boolean | null; status: string | null } {
  const root = asDict(raw)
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
  )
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
    if (!name) continue
    out.push({ id: id ?? '', name, arsNo })
  }
  return out
}

/** 응답 본문에서 서버 오류(missing_api_key 등)를 찾아낸다. */
export function detectServerError(body: unknown): { code: string; message: string | null } | null {
  if (!isDict(body)) return null
  const err = pick(body, 'error', 'code', 'detail', 'message')
  const ok = pick(body, 'ok', 'success')
  const status = toText(pick(body, 'status'))
  const codeText = typeof err === 'string' ? err : toText(pick(asDict(err), 'code', 'error', 'type'))
  const message = typeof err === 'string' ? null : toText(pick(asDict(err), 'message', 'detail'))
  const detail = typeof body.detail === 'string' ? body.detail : null
  const joined = [codeText, message, detail, status].filter(Boolean).join(' ').toLowerCase()

  if (joined.includes('missing_api_key') || joined.includes('api key') || joined.includes('api_key')) {
    if (joined.includes('missing') || joined.includes('not configured') || joined.includes('미설정') || joined.includes('없')) {
      return { code: 'missing_api_key', message: message ?? detail }
    }
  }
  if (ok === false || status === 'error' || status === 'unavailable') {
    return {
      code: codeText ?? detail ?? status ?? 'error',
      message: message ?? detail,
    }
  }
  return null
}
