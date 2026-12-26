/** 고정 출퇴근 루트 기본값·저장(localStorage)·검증 */
import type { CommuteRoute, NotificationSettings, TransferMode } from '../types'
import { DEFAULT_SETTINGS } from '../types'

export const STORAGE_KEYS = {
  routes: 'busan-commute.routes.v1',
  activeRouteId: 'busan-commute.active-route-id.v1',
  settings: 'busan-commute.settings.v1',
} as const

/** 기본 고정 루트: 영도구청 88-1 → 중앙동 도보 3분 → 1호선 중앙역(양산·노포 방면) → 양산 */
export const DEFAULT_ROUTE: CommuteRoute = {
  id: 'default',
  name: '출근 · 영도구청 → 양산',
  busStopName: '영도구청',
  busStopId: '170990201',
  arsNo: '04073',
  busNo: '88-1',
  lineId: '5200088100',
  transferMode: 'subway',
  transferStopName: '중앙동',
  transferStopId: '',
  transferStopArsNo: '',
  walkMinutes: 3,
  subwayStationName: '중앙역',
  subwayLine: '1호선',
  scode: '112',
  direction: '양산·노포 방면',
  transferBusNo: '',
  transferBusLineId: '',
  destination: '양산',
  destStopName: '',
  destStopId: '',
  destStopArsNo: '',
  busRideMinutes: null,
}

/** 저장된 루트의 환승 방식. transferMode 가 없는 기존 루트는 지하철역 유무로 판단한다. */
export function routeTransferMode(route: Pick<CommuteRoute, 'transferMode' | 'subwayStationName' | 'scode'>): TransferMode {
  if (route.transferMode === 'none' || route.transferMode === 'subway' || route.transferMode === 'bus') {
    return route.transferMode
  }
  return route.subwayStationName?.trim() || route.scode?.trim() ? 'subway' : 'none'
}

export function makeRouteId(): string {
  return `route-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

/** 새 루트는 가장 단순한 '환승 없음(직통)'으로 시작한다. */
export function createEmptyRoute(): CommuteRoute {
  return {
    id: makeRouteId(),
    name: '',
    busStopName: '',
    busStopId: '',
    arsNo: '',
    busNo: '',
    lineId: '',
    transferMode: 'none',
    transferStopName: '',
    transferStopId: '',
    transferStopArsNo: '',
    walkMinutes: 3,
    subwayStationName: '',
    subwayLine: '1호선',
    scode: '',
    direction: '',
    transferBusNo: '',
    transferBusLineId: '',
    destination: '',
    destStopName: '',
    destStopId: '',
    destStopArsNo: '',
    busRideMinutes: null,
  }
}

/** 저장된 값이 앱이 기대하는 모양인지 확인하고, 빠진 필드는 기본값으로 채운다. */
export function sanitizeRoute(input: unknown): CommuteRoute | null {
  if (typeof input !== 'object' || input === null) return null
  const r = input as Record<string, unknown>
  const text = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v.trim() : fallback)
  const num = (v: unknown): number | null => {
    if (v === null || v === undefined || v === '') return null
    const n = Number(v)
    return Number.isFinite(n) ? n : null
  }
  const walkNum = Number(r.walkMinutes)
  const busStopName = text(r.busStopName)
  const busNo = text(r.busNo)
  const subwayStationName = text(r.subwayStationName)
  const destination = text(r.destination)
  const destStopName = text(r.destStopName)
  if (!busStopName && !busNo && !subwayStationName && !destination && !destStopName) return null

  const rawMode = text(r.transferMode)
  const transferMode: TransferMode =
    rawMode === 'none' || rawMode === 'subway' || rawMode === 'bus'
      ? rawMode
      : subwayStationName || text(r.scode)
        ? 'subway'
        : 'none'

  const rideRaw = num(r.busRideMinutes)
  const busRideMinutes = rideRaw !== null && rideRaw > 0 && rideRaw <= 300 ? Math.round(rideRaw * 10) / 10 : null

  return {
    id: text(r.id) || makeRouteId(),
    name: text(r.name) || `${busStopName || '출발'} → ${destination || destStopName || '도착'}`,
    busStopName,
    busStopId: text(r.busStopId),
    arsNo: text(r.arsNo),
    busNo,
    lineId: text(r.lineId),
    transferMode,
    transferStopName: text(r.transferStopName),
    transferStopId: text(r.transferStopId),
    transferStopArsNo: text(r.transferStopArsNo),
    walkMinutes: Number.isFinite(walkNum) && walkNum >= 0 ? Math.min(30, Math.round(walkNum)) : 0,
    subwayStationName,
    subwayLine: text(r.subwayLine, '1호선') || '1호선',
    scode: text(r.scode),
    direction: text(r.direction),
    transferBusNo: text(r.transferBusNo),
    transferBusLineId: text(r.transferBusLineId),
    destination,
    destStopName,
    destStopId: text(r.destStopId),
    destStopArsNo: text(r.destStopArsNo),
    busRideMinutes,
  }
}

/** 루트 저장 페이로드 검증: 저장 전에 꼭 있어야 할 값 (환승은 선택) */
export function validateRouteDraft(route: CommuteRoute): string[] {
  const errors: string[] = []
  const mode = routeTransferMode(route)
  if (!route.busStopName.trim()) errors.push('출발 정류장 이름을 입력해 주세요.')
  if (!route.busNo.trim()) errors.push('버스 노선 번호를 입력해 주세요.')
  if (mode === 'subway' && !route.subwayStationName.trim()) errors.push('환승 지하철역을 입력해 주세요.')
  if (mode === 'bus') {
    if (!route.transferStopName.trim()) errors.push('환승 정류장 이름을 입력해 주세요.')
    if (!route.transferBusNo.trim()) errors.push('환승 버스 노선 번호를 입력해 주세요.')
  }
  if (!route.destination.trim()) errors.push('최종 도착지를 입력해 주세요.')
  if (mode !== 'none') {
    if (!Number.isFinite(route.walkMinutes) || route.walkMinutes < 0) errors.push('도보·대기 시간은 0 이상의 숫자여야 합니다.')
    if (route.walkMinutes > 30) errors.push('도보·대기 시간은 30분 이하여야 합니다.')
  }
  if (route.busRideMinutes !== null && route.busRideMinutes !== undefined) {
    if (!Number.isFinite(route.busRideMinutes) || route.busRideMinutes <= 0 || route.busRideMinutes > 300) {
      errors.push('버스 소요 시간은 1~300분 사이의 숫자여야 합니다.')
    }
  }
  return errors
}

/** 루트 목록에 보여 줄 한 줄 요약 */
export function routeSummary(route: CommuteRoute): string {
  const mode = routeTransferMode(route)
  const dest = route.destination || route.destStopName || '도착'
  if (mode === 'none') {
    const stop = route.destStopName && route.destStopName !== dest ? `${route.destStopName} ` : ''
    return `${route.busStopName} ${route.busNo} → ${stop}${dest} · 환승 없음(직통)`
  }
  if (mode === 'bus') {
    const transfer = route.transferStopName || '환승'
    const second = route.transferBusNo ? ` ${route.transferBusNo}번` : ''
    return `${route.busStopName} ${route.busNo} → ${transfer} 환승${second} → ${dest}`
  }
  return `${route.busStopName} ${route.busNo} → ${route.transferStopName || '환승'} 도보 ${route.walkMinutes}분 → ${route.subwayLine} ${route.subwayStationName} → ${dest}`
}

export function loadRoutes(storage: Pick<Storage, 'getItem'> = localStorage): CommuteRoute[] {
  try {
    const raw = storage.getItem(STORAGE_KEYS.routes)
    if (!raw) return [DEFAULT_ROUTE]
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return [DEFAULT_ROUTE]
    const cleaned = parsed.map(sanitizeRoute).filter((r): r is CommuteRoute => r !== null)
    return cleaned.length ? cleaned : [DEFAULT_ROUTE]
  } catch {
    return [DEFAULT_ROUTE]
  }
}

export function saveRoutes(routes: CommuteRoute[], storage: Pick<Storage, 'setItem'> = localStorage): void {
  try {
    storage.setItem(STORAGE_KEYS.routes, JSON.stringify(routes))
  } catch {
    /* 저장 공간 부족·사생활 보호 모드 등은 조용히 넘긴다 */
  }
}

export function loadActiveRouteId(storage: Pick<Storage, 'getItem'> = localStorage): string | null {
  try {
    return storage.getItem(STORAGE_KEYS.activeRouteId)
  } catch {
    return null
  }
}

export function saveActiveRouteId(id: string, storage: Pick<Storage, 'setItem'> = localStorage): void {
  try {
    storage.setItem(STORAGE_KEYS.activeRouteId, id)
  } catch {
    /* noop */
  }
}

export function loadSettings(storage: Pick<Storage, 'getItem'> = localStorage): NotificationSettings {
  try {
    const raw = storage.getItem(STORAGE_KEYS.settings)
    if (!raw) return { ...DEFAULT_SETTINGS }
    const parsed = JSON.parse(raw) as Partial<NotificationSettings>
    return {
      notify5Min: parsed.notify5Min === true,
      notify3Stops: parsed.notify3Stops === true,
      sound: parsed.sound !== false,
    }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(settings: NotificationSettings, storage: Pick<Storage, 'setItem'> = localStorage): void {
  try {
    storage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings))
  } catch {
    /* noop */
  }
}
