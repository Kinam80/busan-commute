import { describe, expect, it } from 'vitest'
import type { RouteStop } from '../types'
import {
  buildRouteMapView,
  findCurrentStopIndex,
  reachableStops,
  segmentEndIndex,
  stopsAhead,
} from './routeMap'
import { estimateRideMinutes } from './directPlan'

/** 왕복 노선을 한 줄로 내려주는 실제 백엔드 모양: 기점 → 회차지(turnaround) → 반대 방향 → 마지막 */
const ROUND_TRIP: RouteStop[] = [
  { order: 1, id: 's1', name: '차고지', arsNo: '01001' },
  { order: 2, id: 's2', name: '영도구청', arsNo: '04073' },
  { order: 3, id: 's3', name: '청학주유소', arsNo: '04070' },
  { order: 4, id: 's4', name: '코레일사상역', arsNo: '15249', turnaround: true },
  { order: 5, id: 's5', name: '서부시외버스터미널', arsNo: '15073' },
  { order: 6, id: 's6', name: '영도구청', arsNo: '04072' },
  { order: 7, id: 's7', name: '태종대', arsNo: '04192' },
]

/** 회차지 표시가 없는 단방향 노선 */
const ONE_WAY: RouteStop[] = [
  { order: 1, id: 'a', name: '기점', arsNo: '' },
  { order: 2, id: 'b', name: '영도구청', arsNo: '04073' },
  { order: 3, id: 'c', name: '사상역', arsNo: '15290' },
  { order: 4, id: 'd', name: '종점', arsNo: '' },
]

describe('findCurrentStopIndex', () => {
  it('bstopid 로 찾고, 없으면 arsno 로 찾는다', () => {
    expect(findCurrentStopIndex(ROUND_TRIP, 's2')).toBe(1)
    expect(findCurrentStopIndex(ROUND_TRIP, '없는id', '04073')).toBe(1)
    expect(findCurrentStopIndex(ROUND_TRIP, '', '')).toBe(-1)
    expect(findCurrentStopIndex([], 's2')).toBe(-1)
  })

  it('왕복 노선에서 같은 정류장이 두 번 나오면 남은 정류장이 있는 가까운 위치를 고른다', () => {
    // 영도구청은 순번 2(04073)와 6(04072) — 반대 방향 정류장이라 bstopid 가 다르다
    expect(findCurrentStopIndex(ROUND_TRIP, 's2')).toBe(1)
    expect(findCurrentStopIndex(ROUND_TRIP, 's6')).toBe(5)
    // 같은 id 가 앞뒤로 두 번 있을 때는 뒤에 정류장이 남아 있는 앞쪽을 고른다
    const loop: RouteStop[] = [
      { order: 1, id: 'loop', name: '기점', arsNo: '' },
      { order: 2, id: 'x', name: '중간', arsNo: '' },
      { order: 3, id: 'loop', name: '기점', arsNo: '' },
    ]
    expect(findCurrentStopIndex(loop, 'loop')).toBe(0)
  })
})

describe('buildRouteMapView — 방면(종점)과 이후 정류장', () => {
  it('회차지 이전 정류장은 회차지가 종점이고, 회차지 뒤(반대 방향) 정류장은 빼 준다', () => {
    const view = buildRouteMapView(ROUND_TRIP, 's2') // 영도구청 04073
    expect(view.current?.name).toBe('영도구청')
    expect(view.past.map((s) => s.name)).toEqual(['차고지'])
    expect(view.upcoming.map((s) => s.name)).toEqual(['청학주유소', '코레일사상역'])
    expect(view.direction).toEqual({
      terminal: '코레일사상역',
      label: '코레일사상역 방면',
      terminalText: '종점: 코레일사상역',
    })
  })

  it('회차지 뒤 정류장은 마지막 정류장이 종점이고, 이전 정류장은 돌아오는 길(회차지 다음)부터다', () => {
    const view = buildRouteMapView(ROUND_TRIP, 's6') // 영도구청 04072 (반대 방향)
    expect(view.past.map((s) => s.name)).toEqual(['서부시외버스터미널'])
    expect(view.upcoming.map((s) => s.name)).toEqual(['태종대'])
    expect(view.direction?.label).toBe('태종대 방면')
    expect(view.direction?.terminalText).toBe('종점: 태종대')
  })

  it('회차지(종점) 정류장에서는 이후 정류장이 없고 방면도 없다', () => {
    const view = buildRouteMapView(ROUND_TRIP, 's4')
    expect(view.upcoming).toEqual([])
    expect(view.direction).toBeNull()
    expect(view.past.map((s) => s.name)).toEqual(['차고지', '영도구청', '청학주유소'])
  })

  it('마지막 정류장에서는 이후 정류장·방면이 없다', () => {
    const view = buildRouteMapView(ROUND_TRIP, 's7')
    expect(view.upcoming).toEqual([])
    expect(view.direction).toBeNull()
  })

  it('회차지 표시가 없는 노선은 마지막 정류장까지가 한 방향이다', () => {
    const view = buildRouteMapView(ONE_WAY, 'b')
    expect(view.upcoming.map((s) => s.name)).toEqual(['사상역', '종점'])
    expect(view.direction?.label).toBe('종점 방면')
    expect(view.direction?.terminalText).toBe('종점: 종점')
  })

  it('이 정류장이 노선 목록에 없으면 현재 위치 없이 전체 정류장을 돌려준다', () => {
    const view = buildRouteMapView(ONE_WAY, '없는id', '99999')
    expect(view.current).toBeNull()
    expect(view.currentIndex).toBe(-1)
    expect(view.upcoming.map((s) => s.name)).toEqual(['기점', '영도구청', '사상역', '종점'])
    expect(view.direction).toBeNull()
  })
})

describe('reachableStops · stopsAhead', () => {
  it('reachableStops 는 같은 방향 구간의 이후 정류장만 — 반대 방향(회차지 뒤) 정류장은 제외', () => {
    expect(reachableStops(ROUND_TRIP, 's2').map((s) => s.id)).toEqual(['s3', 's4'])
    expect(reachableStops(ONE_WAY, 'b').map((s) => s.id)).toEqual(['c', 'd'])
  })

  it('stopsAhead 는 노선 순번 차이로 정거장 수를 센다 (순번이 없으면 칸 수)', () => {
    expect(stopsAhead(ROUND_TRIP, 1, 3)).toBe(2) // 순번 2 → 4
    expect(stopsAhead(ONE_WAY, 1, 3)).toBe(2)
    const noOrder: RouteStop[] = [
      { order: null, id: 'a', name: 'A', arsNo: '' },
      { order: null, id: 'b', name: 'B', arsNo: '' },
      { order: null, id: 'c', name: 'C', arsNo: '' },
    ]
    expect(stopsAhead(noOrder, 0, 2)).toBe(2)
  })

  it('segmentEndIndex 는 회차지 이전이면 회차지, 이후면 마지막 정류장', () => {
    expect(segmentEndIndex(ROUND_TRIP, 0)).toBe(3)
    expect(segmentEndIndex(ROUND_TRIP, 3)).toBe(3)
    expect(segmentEndIndex(ROUND_TRIP, 4)).toBe(6)
    expect(segmentEndIndex(ONE_WAY, 0)).toBe(3)
    expect(segmentEndIndex(ROUND_TRIP, -1)).toBe(-1)
  })

  it('정거장 수 → 예상 소요(분)는 평균 95초 기준 (기존 directPlan 규칙 그대로)', () => {
    expect(estimateRideMinutes(31)).toBeCloseTo(49.1, 1)
    expect(estimateRideMinutes(12)).toBeCloseTo(19.0, 1)
    expect(estimateRideMinutes(null)).toBeNull()
  })
})
