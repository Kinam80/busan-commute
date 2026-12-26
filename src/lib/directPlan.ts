/**
 * 버스 직통 · 버스 환승 루트의 도착 예정 시각 어림 계산.
 *
 * - 실시간으로 확인할 수 있는 값: 지금 정류장의 버스 도착 예정(분), 노선 정류소 순서(정거장 수).
 * - 실시간으로 확인할 수 없는 값(버스 승차 중 소요): 사용자가 입력한 소요 시간이 있으면 그것을 쓰고,
 *   없으면 정거장 수 × 평균 95초로 어림한다(office-server-v2 `transit_api.BUS_SEC_PER_STOP` 과 같은 가정).
 * - 어느 값도 없으면 도착 시각을 지어내지 않고 null 로 둔다.
 */
import type { RouteStop } from '../types'
import { formatKstHHMM } from './time'

/** 버스 1정거장 평균 소요(초) — office-server-v2 transit_api.BUS_SEC_PER_STOP 과 같은 어림값 */
export const BUS_SEC_PER_STOP = 95

export type RideSource = 'given' | 'stops' | 'none'

export interface BusEstimate {
  /** 도착 예정 시각 "HH:MM" (계산할 수 없으면 null) */
  arriveAt: string | null
  /** 지금부터 도착까지 총 소요(분) */
  totalMinutes: number | null
  /** 버스 승차 중 소요(분) */
  rideMinutes: number | null
  /** 승차 중 소요 산정 근거 */
  rideSource: RideSource
  /** 승차→하차 정거장 수 */
  stops: number | null
  /** 화면에 그대로 보여 줄 계산 근거 문구 */
  notes: string[]
}

/**
 * 노선의 정류소 목록에서 출발 정류장 → 도착 정류장 정거장 수.
 * 같은 정류장이 왕복 노선에 두 번 나올 수 있어 가장 가까운 앞쪽 순번 차이를 고른다.
 * 순서를 확인할 수 없으면(또는 뒤쪽이면) null.
 */
export function stopsBetween(stops: RouteStop[], fromStopId: string, toStopId: string): number | null {
  const fromId = fromStopId.trim()
  const toId = toStopId.trim()
  if (!fromId || !toId) return null
  let best: number | null = null
  for (const from of stops) {
    if (from.id !== fromId || from.order === null) continue
    for (const to of stops) {
      if (to.id !== toId || to.order === null) continue
      const diff = to.order - from.order
      if (diff > 0 && (best === null || diff < best)) best = diff
    }
  }
  return best
}

export function roundMinutes(value: number): number {
  return Math.round(value * 10) / 10
}

/** 정거장 수 → 어림 소요(분). 정거장 수가 없거나 0 이하면 null */
export function estimateRideMinutes(stops: number | null): number | null {
  if (stops === null || stops <= 0) return null
  return roundMinutes((stops * BUS_SEC_PER_STOP) / 60)
}

function normalizeGiven(given: number | null | undefined): number | null {
  if (given === null || given === undefined) return null
  if (!Number.isFinite(given) || given <= 0) return null
  return Math.round(given * 10) / 10
}

export interface DirectBusInput {
  now: Date
  /** 지금 출발 정류장의 다음 버스까지 남은 분 (min1) */
  waitMinutes: number | null
  /** 승차→하차 정거장 수 */
  stops: number | null
  /** 사용자가 입력한 소요 시간(분, 선택) */
  givenRideMinutes?: number | null
}

/** 버스 직통: 지금 나가면 도착 예정 시각 = 지금 + 버스 도착 대기 + 버스 승차 중 소요 */
export function estimateDirectBus({ now, waitMinutes, stops, givenRideMinutes }: DirectBusInput): BusEstimate {
  const notes: string[] = []
  const given = normalizeGiven(givenRideMinutes)
  let rideMinutes: number | null
  let rideSource: RideSource
  if (given !== null) {
    rideMinutes = given
    rideSource = 'given'
    notes.push(`버스 소요 시간은 루트에 입력한 ${given}분 기준이에요.`)
  } else {
    rideMinutes = estimateRideMinutes(stops)
    rideSource = rideMinutes === null ? 'none' : 'stops'
    if (rideMinutes !== null) {
      notes.push(
        `버스 승차 중 소요는 정거장 ${stops}개 × 평균 95초로 어림한 약 ${Math.round(rideMinutes)}분이에요. 실제와 차이가 날 수 있어요.`,
      )
    }
  }

  if (waitMinutes === null) {
    notes.push('지금은 다음 버스 도착 예정 정보가 없어 도착 시각을 계산할 수 없어요.')
    return { arriveAt: null, totalMinutes: null, rideMinutes, rideSource, stops, notes }
  }
  if (rideMinutes === null) {
    notes.push('도착 정류장을 고르거나 소요 시간을 입력하면 도착 예정 시각을 계산해 드려요.')
    return { arriveAt: null, totalMinutes: null, rideMinutes: null, rideSource: 'none', stops, notes }
  }

  const totalMinutes = roundMinutes(waitMinutes + rideMinutes)
  const arrive = new Date(now.getTime() + totalMinutes * 60000)
  return {
    arriveAt: formatKstHHMM(arrive),
    totalMinutes,
    rideMinutes,
    rideSource,
    stops,
    notes,
  }
}

export interface BusTransferInput {
  now: Date
  /** 출발 정류장 첫 버스까지 남은 분 */
  waitMinutes: number | null
  /** 출발 정류장 → 환승 정류장 정거장 수 */
  firstStops: number | null
  /** 사용자가 입력한 첫 버스 소요(분, 선택) */
  givenRideMinutes?: number | null
  /** 환승 정류장 도보·대기(분) */
  walkMinutes: number
  /** 환승 정류장에서 갈아탈 버스까지 남은 분 (지금 기준 실시간) */
  secondWaitMinutes: number | null
  /** 환승 정류장 → 도착 정류장 정거장 수 */
  secondStops: number | null
}

/** 버스 환승: 지금 나가면 도착 예정 시각(어림) */
export function estimateBusTransfer({
  now,
  waitMinutes,
  firstStops,
  givenRideMinutes,
  walkMinutes,
  secondWaitMinutes,
  secondStops,
}: BusTransferInput): BusEstimate {
  const notes: string[] = []
  const given = normalizeGiven(givenRideMinutes)
  let rideMinutes: number | null
  let rideSource: RideSource
  if (given !== null) {
    rideMinutes = given
    rideSource = 'given'
    notes.push(`첫 버스 소요 시간은 루트에 입력한 ${given}분 기준이에요.`)
  } else {
    rideMinutes = estimateRideMinutes(firstStops)
    rideSource = rideMinutes === null ? 'none' : 'stops'
    if (rideMinutes !== null) {
      notes.push(`첫 버스 승차 중 소요는 정거장 ${firstStops}개 × 평균 95초로 어림한 약 ${Math.round(rideMinutes)}분이에요.`)
    }
  }
  const secondRide = estimateRideMinutes(secondStops)
  if (secondRide !== null) {
    notes.push(`환승 버스 승차 중 소요는 정거장 ${secondStops}개 × 평균 95초로 어림한 약 ${Math.round(secondRide)}분이에요.`)
  }

  const missing: string[] = []
  if (waitMinutes === null) missing.push('첫 버스 도착')
  if (rideMinutes === null) missing.push('첫 버스 소요 시간')
  if (secondWaitMinutes === null) missing.push('환승 버스 도착')
  if (secondRide === null) missing.push('환승 버스 소요 시간')

  if (missing.length || waitMinutes === null || rideMinutes === null || secondWaitMinutes === null || secondRide === null) {
    notes.push(`${missing.join('·')} 정보가 없어 도착 예정 시각을 계산하지 못했어요.`)
    return { arriveAt: null, totalMinutes: null, rideMinutes, rideSource, stops: firstStops, notes }
  }

  notes.push('환승 버스 도착은 지금 기준 실시간이라 환승 정류장에 도착하는 시각과 차이가 날 수 있어요.')
  const totalMinutes = roundMinutes(waitMinutes + rideMinutes + walkMinutes + secondWaitMinutes + secondRide)
  const arrive = new Date(now.getTime() + totalMinutes * 60000)
  return {
    arriveAt: formatKstHHMM(arrive),
    totalMinutes,
    rideMinutes,
    rideSource,
    stops: firstStops,
    notes,
  }
}
