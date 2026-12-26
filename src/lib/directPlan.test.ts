import { describe, expect, it } from 'vitest'
import { estimateBusTransfer, estimateDirectBus, estimateRideMinutes, stopsBetween } from './directPlan'
import type { RouteStop } from '../types'

const KST_NOW = new Date('2026-12-26T17:00:00+09:00')

const routeStops: RouteStop[] = [
  { order: 1, id: 's1', name: '차고지', arsNo: '' },
  { order: 13, id: '170990201', name: '영도구청', arsNo: '04073' },
  { order: 14, id: '171000302', name: '청학주유소', arsNo: '04070' },
  { order: 44, id: '514170000', name: '서부시외버스터미널(사상역)', arsNo: '15290' },
  { order: 45, id: '201620101', name: '코레일사상역', arsNo: '15249' },
  { order: 78, id: '170990101', name: '영도구청', arsNo: '04072' },
]

describe('stopsBetween', () => {
  it('출발·도착 정류장 순번 차이로 정거장 수를 계산한다 — 영도구청 → 사상 31정거장', () => {
    expect(stopsBetween(routeStops, '170990201', '514170000')).toBe(31)
  })

  it('같은 이름이 왕복으로 두 번 나와도 도착 정류장 ID 가 다르면 그 순번만 쓴다', () => {
    // 반대편 영도구청(170990101, order 78) → 사상(44)은 뒤라 계산 불가
    expect(stopsBetween(routeStops, '170990101', '514170000')).toBeNull()
    // 왕복 노선에서 같은 ID 가 두 번 나오면 가장 가까운 앞쪽 차이를 고른다
    const duplicated: RouteStop[] = [
      { order: 1, id: 'a', name: 'A', arsNo: '' },
      { order: 5, id: 'b', name: 'B', arsNo: '' },
      { order: 10, id: 'a', name: 'A', arsNo: '' },
      { order: 14, id: 'b', name: 'B', arsNo: '' },
    ]
    expect(stopsBetween(duplicated, 'a', 'b')).toBe(4)
  })

  it('정류장 ID 가 없거나 노선 목록이 비면 null', () => {
    expect(stopsBetween(routeStops, '', '514170000')).toBeNull()
    expect(stopsBetween(routeStops, '170990201', 'nope')).toBeNull()
    expect(stopsBetween([], 'a', 'b')).toBeNull()
  })
})

describe('estimateRideMinutes', () => {
  it('정거장 수 × 평균 95초 (31정거장 ≈ 49.1분)', () => {
    expect(estimateRideMinutes(31)).toBe(49.1)
  })

  it('정거장 수가 없거나 0 이하면 null — 지어내지 않는다', () => {
    expect(estimateRideMinutes(null)).toBeNull()
    expect(estimateRideMinutes(0)).toBeNull()
  })
})

describe('estimateDirectBus (버스 직통)', () => {
  it('버스 도착 5분 + 정거장 31개 어림 49.1분 = 지금(17:00) + 54.1분 → 17:54', () => {
    const est = estimateDirectBus({ now: KST_NOW, waitMinutes: 5, stops: 31, givenRideMinutes: null })
    expect(est.arriveAt).toBe('17:54')
    expect(est.totalMinutes).toBe(54.1)
    expect(est.rideMinutes).toBe(49.1)
    expect(est.rideSource).toBe('stops')
    expect(est.notes.join(' ')).toContain('정거장 31개 × 평균 95초로 어림한 약 49분')
  })

  it('소요 시간을 직접 입력하면 정거장 수 어림 대신 입력값을 쓴다', () => {
    const est = estimateDirectBus({ now: KST_NOW, waitMinutes: 5, stops: 31, givenRideMinutes: 40 })
    expect(est.arriveAt).toBe('17:45')
    expect(est.totalMinutes).toBe(45)
    expect(est.rideMinutes).toBe(40)
    expect(est.rideSource).toBe('given')
    expect(est.notes.join(' ')).toContain('입력한 40분 기준')
  })

  it('버스 도착 정보가 없으면 도착 시각을 계산하지 않는다', () => {
    const est = estimateDirectBus({ now: KST_NOW, waitMinutes: null, stops: 31, givenRideMinutes: null })
    expect(est.arriveAt).toBeNull()
    expect(est.totalMinutes).toBeNull()
    expect(est.notes.join(' ')).toContain('다음 버스 도착 예정 정보가 없어')
  })

  it('정거장 수도 입력 소요 시간도 없으면 도착 시각을 지어내지 않는다', () => {
    const est = estimateDirectBus({ now: KST_NOW, waitMinutes: 3, stops: null, givenRideMinutes: null })
    expect(est.arriveAt).toBeNull()
    expect(est.totalMinutes).toBeNull()
    expect(est.rideSource).toBe('none')
    expect(est.notes.join(' ')).toContain('도착 정류장을 고르거나 소요 시간을 입력하면')
  })
})

describe('estimateBusTransfer (버스 환승)', () => {
  it('대기·소요를 모두 확인할 수 있으면 합산해 도착 시각을 어림한다', () => {
    const est = estimateBusTransfer({
      now: KST_NOW,
      waitMinutes: 5,
      firstStops: 10, // 15.8분
      givenRideMinutes: null,
      walkMinutes: 3,
      secondWaitMinutes: 4,
      secondStops: 20, // 31.7분
    })
    expect(est.rideMinutes).toBe(15.8)
    expect(est.rideSource).toBe('stops')
    expect(est.totalMinutes).toBe(59.5)
    expect(est.arriveAt).toBe('17:59')
    expect(est.notes.join(' ')).toContain('환승 버스 도착은 지금 기준 실시간')
  })

  it('환승 버스 도착 정보가 없으면 도착 시각을 계산하지 않고 빠진 항목을 밝힌다', () => {
    const est = estimateBusTransfer({
      now: KST_NOW,
      waitMinutes: 5,
      firstStops: 10,
      walkMinutes: 3,
      secondWaitMinutes: null,
      secondStops: 20,
    })
    expect(est.arriveAt).toBeNull()
    expect(est.notes.join(' ')).toContain('환승 버스 도착')
  })
})
