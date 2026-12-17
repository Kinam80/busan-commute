/** 고정 출퇴근 루트 기본값·저장(localStorage)·검증 */
import type { CommuteRoute, NotificationSettings } from '../types'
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
  transferStopName: '중앙동',
  walkMinutes: 3,
  subwayStationName: '중앙역',
  subwayLine: '1호선',
  scode: '112',
  direction: '양산·노포 방면',
  destination: '양산',
}

export function makeRouteId(): string {
  return `route-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

export function createEmptyRoute(): CommuteRoute {
  return {
    id: makeRouteId(),
    name: '새 루트',
    busStopName: '',
    busStopId: '',
    arsNo: '',
    busNo: '',
    lineId: '',
    transferStopName: '',
    walkMinutes: 3,
    subwayStationName: '',
    subwayLine: '1호선',
    scode: '',
    direction: '',
    destination: '',
  }
}

/** 저장된 값이 앱이 기대하는 모양인지 확인하고, 빠진 필드는 기본값으로 채운다. */
export function sanitizeRoute(input: unknown): CommuteRoute | null {
  if (typeof input !== 'object' || input === null) return null
  const r = input as Record<string, unknown>
  const text = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v.trim() : fallback)
  const walkNum = Number(r.walkMinutes)
  const busStopName = text(r.busStopName)
  const busNo = text(r.busNo)
  const subwayStationName = text(r.subwayStationName)
  const destination = text(r.destination)
  if (!busStopName && !busNo && !subwayStationName && !destination) return null

  return {
    id: text(r.id) || makeRouteId(),
    name: text(r.name) || `${busStopName || '출발'} → ${destination || '도착'}`,
    busStopName,
    busStopId: text(r.busStopId),
    arsNo: text(r.arsNo),
    busNo,
    lineId: text(r.lineId),
    transferStopName: text(r.transferStopName),
    walkMinutes: Number.isFinite(walkNum) && walkNum >= 0 ? Math.min(30, Math.round(walkNum)) : 0,
    subwayStationName,
    subwayLine: text(r.subwayLine, '1호선') || '1호선',
    scode: text(r.scode),
    direction: text(r.direction),
    destination,
  }
}

/** 루트 저장 페이로드 검증: 저장 전에 꼭 있어야 할 값 */
export function validateRouteDraft(route: CommuteRoute): string[] {
  const errors: string[] = []
  if (!route.busStopName.trim()) errors.push('출발 정류장 이름을 입력해 주세요.')
  if (!route.busNo.trim()) errors.push('버스 노선 번호를 입력해 주세요.')
  if (!route.subwayStationName.trim()) errors.push('환승 지하철역을 입력해 주세요.')
  if (!route.destination.trim()) errors.push('최종 도착지를 입력해 주세요.')
  if (!Number.isFinite(route.walkMinutes) || route.walkMinutes < 0) errors.push('도보 시간은 0 이상의 숫자여야 합니다.')
  if (route.walkMinutes > 30) errors.push('도보 시간은 30분 이하여야 합니다.')
  return errors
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
