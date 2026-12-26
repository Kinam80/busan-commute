/**
 * 노선도(정류장 순서 타임라인) · 방면(종점) 계산 — v1.2.0.
 *
 * 부산 BIS `/api/transit/bus/route` 는 왕복 노선을 한 줄로 내려준다:
 *   기점(1) → … → 회차지(turnaround=true) → … → 마지막 정류장
 * 그래서 지금 타는 정류장에서 갈 수 있는 곳은 **같은 방향 구간의 끝**(회차지 또는 마지막 정류장)까지다.
 * 회차지 뒤의 정류장은 반대 방향(돌아오는 길)이라 이 정류장에서 탈 방향의 정류장이 아니다.
 * (예: 04072 영도구청은 회차지 뒤 → 동삼·태종대 방면, 04073 영도구청은 회차지 앞 → 사상·부산역 방면)
 */
import type { RouteStop } from '../types'

export interface RouteDirection {
  /** 이 정류장에서 버스가 향하는 쪽의 끝 정류장 이름 (예: 코레일사상역) */
  terminal: string
  /** "코레일사상역 방면" */
  label: string
  /** "종점: 코레일사상역" */
  terminalText: string
}

export interface RouteMapView {
  /** 지금 타는 정류장 — 노선 정류장 목록에서 찾았으면 그 항목, 아니면 null */
  current: RouteStop | null
  /** 지금 타는 정류장의 목록 위치 (못 찾으면 -1) */
  currentIndex: number
  /** 같은 방향 구간에서 이미 지나온 정류장 (현재 위치 앞쪽) */
  past: RouteStop[]
  /** 지금부터 갈 수 있는 정류장 — 가까운 순 (같은 방향 구간 끝까지) */
  upcoming: RouteStop[]
  /** 방면 표시 — 현재 위치를 못 찾았거나 이 정류장이 방향의 끝이면 null */
  direction: RouteDirection | null
}

/**
 * 노선 정류장 목록에서 지금 타는 정류장의 위치를 찾는다.
 * - bstopid(id) 우선, 없으면 arsno 로 찾는다.
 * - 왕복 노선에서 같은 정류장이 앞뒤로 두 번 나오면 남은 정류장이 있는 가장 가까운 위치를 고른다.
 */
export function findCurrentStopIndex(stops: RouteStop[], stopId: string, arsNo = ''): number {
  if (stops.length === 0) return -1
  const id = stopId.trim()
  const ars = arsNo.trim()
  let matches: number[] = []
  if (id) stops.forEach((s, i) => (s.id === id ? matches.push(i) : undefined))
  if (matches.length === 0 && ars) stops.forEach((s, i) => (s.arsNo === ars ? matches.push(i) : undefined))
  if (matches.length === 0) return -1
  const withNext = matches.find((i) => i < stops.length - 1)
  return withNext ?? matches[matches.length - 1]
}

/** 회차지(종점) 위치 — 없으면 -1 */
export function turnaroundIndex(stops: RouteStop[]): number {
  return stops.findIndex((s) => s.turnaround === true)
}

/**
 * 지금 위치에서 이어지는 같은 방향 구간의 끝 위치.
 * 회차지 이전이면 회차지(종점), 회차지에 서 있거나 그 뒤면 마지막 정류장.
 */
export function segmentEndIndex(stops: RouteStop[], index: number): number {
  if (stops.length === 0 || index < 0) return -1
  const last = stops.length - 1
  const turn = turnaroundIndex(stops)
  if (turn >= 0 && index <= turn) return turn
  return last
}

/** 노선도 화면에 필요한 현재 위치·이전 정류장·이후 정류장·방면을 한 번에 계산한다. */
export function buildRouteMapView(stops: RouteStop[], stopId: string, arsNo = ''): RouteMapView {
  const currentIndex = findCurrentStopIndex(stops, stopId, arsNo)
  if (currentIndex < 0) {
    return { current: null, currentIndex: -1, past: [], upcoming: [...stops], direction: null }
  }
  const end = segmentEndIndex(stops, currentIndex)
  const turn = turnaroundIndex(stops)
  // 같은 방향 구간의 시작 — 회차지 뒤(돌아오는 길)면 회차지 다음 칸부터
  const start = turn >= 0 && currentIndex > turn ? turn + 1 : 0
  const current = stops[currentIndex]
  const past = stops.slice(start, currentIndex)
  const upcoming = stops.slice(currentIndex + 1, end + 1)
  let direction: RouteDirection | null = null
  const endStop = stops[end]
  if (upcoming.length > 0 && endStop?.name) {
    direction = {
      terminal: endStop.name,
      label: `${endStop.name} 방면`,
      terminalText: `종점: ${endStop.name}`,
    }
  }
  return { current, currentIndex, past, upcoming, direction }
}

/** 지금 타는 정류장에서 같은 방향으로 갈 수 있는 정류장 (현재 위치 제외) — 도착 정류장 검색 필터용 */
export function reachableStops(stops: RouteStop[], stopId: string, arsNo = ''): RouteStop[] {
  return buildRouteMapView(stops, stopId, arsNo).upcoming
}

/**
 * 현재 정류장에서 이 정류장까지 정거장 수.
 * 노선 순번(order) 차이를 쓰고, 순번이 없으면 목록 칸 수로 대신한다.
 */
export function stopsAhead(stops: RouteStop[], currentIndex: number, stopIndex: number): number {
  const from = stops[currentIndex]?.order
  const to = stops[stopIndex]?.order
  if (typeof from === 'number' && typeof to === 'number' && to > from) return to - from
  return Math.max(0, stopIndex - currentIndex)
}
