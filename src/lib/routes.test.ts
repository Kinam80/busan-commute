import { describe, expect, it } from 'vitest'
import {
  DEFAULT_ROUTE,
  STORAGE_KEYS,
  createEmptyRoute,
  loadActiveRouteId,
  loadRoutes,
  loadSettings,
  routeSummary,
  routeTransferMode,
  sanitizeRoute,
  saveActiveRouteId,
  saveRoutes,
  saveSettings,
  validateRouteDraft,
} from './routes'

describe('기본 루트', () => {
  it('영도구청 88-1 → 중앙동 도보 3분 → 중앙역 → 양산 으로 설정돼 있다', () => {
    expect(DEFAULT_ROUTE.busStopName).toBe('영도구청')
    expect(DEFAULT_ROUTE.busNo).toBe('88-1')
    expect(DEFAULT_ROUTE.transferStopName).toBe('중앙동')
    expect(DEFAULT_ROUTE.walkMinutes).toBe(3)
    expect(DEFAULT_ROUTE.subwayStationName).toBe('중앙역')
    expect(DEFAULT_ROUTE.subwayLine).toBe('1호선')
    expect(DEFAULT_ROUTE.direction).toContain('양산')
    expect(DEFAULT_ROUTE.destination).toBe('양산')
    expect(DEFAULT_ROUTE.busStopId).toBe('170990201')
    expect(DEFAULT_ROUTE.arsNo).toBe('04073')
    expect(DEFAULT_ROUTE.scode).toBe('112') // 부산 1호선 중앙역 역코드
  })
})

describe('저장·불러오기', () => {
  it('저장한 루트를 그대로 불러온다', () => {
    const custom = { ...DEFAULT_ROUTE, id: 'r2', name: '퇴근', destination: '영도' }
    saveRoutes([DEFAULT_ROUTE, custom])
    const loaded = loadRoutes()
    expect(loaded).toHaveLength(2)
    expect(loaded[1].name).toBe('퇴근')
    expect(loaded[1].destination).toBe('영도')
  })

  it('저장된 값이 없거나 깨져 있으면 기본 루트를 돌려준다', () => {
    expect(loadRoutes()).toEqual([DEFAULT_ROUTE])
    localStorage.setItem(STORAGE_KEYS.routes, '{not json')
    expect(loadRoutes()).toEqual([DEFAULT_ROUTE])
    localStorage.setItem(STORAGE_KEYS.routes, JSON.stringify([{ foo: 'bar' }]))
    expect(loadRoutes()).toEqual([DEFAULT_ROUTE])
  })

  it('활성 루트 id 와 알림 설정을 저장한다', () => {
    saveActiveRouteId('route-abc')
    expect(loadActiveRouteId()).toBe('route-abc')
    expect(loadSettings()).toEqual({ notify5Min: false, notify3Stops: false, sound: true })
    saveSettings({ notify5Min: true, notify3Stops: true, sound: false })
    expect(loadSettings()).toEqual({ notify5Min: true, notify3Stops: true, sound: false })
  })
})

describe('검증', () => {
  it('새 루트(직통)는 출발·버스 노선·최종 도착지 세 가지가 비면 오류를 알려준다', () => {
    const draft = createEmptyRoute()
    expect(draft.transferMode).toBe('none')
    const errors = validateRouteDraft(draft)
    expect(errors).toEqual([
      '출발 정류장 이름을 입력해 주세요.',
      '버스 노선 번호를 입력해 주세요.',
      '최종 도착지를 입력해 주세요.',
    ])
  })

  it('기본 루트는 검증을 통과한다', () => {
    expect(validateRouteDraft(DEFAULT_ROUTE)).toEqual([])
  })

  it('직통 버스 루트는 환승 지하철역이 없어도 검증을 통과한다 — 영도구청 8번 → 사상', () => {
    const direct = {
      ...createEmptyRoute(),
      busStopName: '영도구청',
      busNo: '8',
      destination: '사상',
      transferMode: 'none' as const,
    }
    expect(validateRouteDraft(direct)).toEqual([])
  })

  it('지하철 환승을 고르면 환승 지하철역이 필수다', () => {
    const subway = { ...createEmptyRoute(), busStopName: '영도구청', busNo: '88-1', destination: '양산', transferMode: 'subway' as const }
    expect(validateRouteDraft(subway)).toContain('환승 지하철역을 입력해 주세요.')
    expect(validateRouteDraft({ ...subway, subwayStationName: '중앙역' })).toEqual([])
  })

  it('버스 환승을 고르면 환승 정류장·환승 버스 노선이 필수다', () => {
    const bus = { ...createEmptyRoute(), busStopName: '영도구청', busNo: '8', destination: '사상', transferMode: 'bus' as const }
    const errors = validateRouteDraft(bus)
    expect(errors).toContain('환승 정류장 이름을 입력해 주세요.')
    expect(errors).toContain('환승 버스 노선 번호를 입력해 주세요.')
    expect(validateRouteDraft({ ...bus, transferStopName: '서면', transferBusNo: '101' })).toEqual([])
  })

  it('소요 시간 직접 입력은 1~300분만 허용한다', () => {
    const direct = { ...createEmptyRoute(), busStopName: '영도구청', busNo: '8', destination: '사상', busRideMinutes: 0 }
    expect(validateRouteDraft(direct)).toContain('버스 소요 시간은 1~300분 사이의 숫자여야 합니다.')
    expect(validateRouteDraft({ ...direct, busRideMinutes: 45 })).toEqual([])
  })

  it('sanitizeRoute 는 도보 시간을 숫자로 다듬는다', () => {
    const r = sanitizeRoute({ ...DEFAULT_ROUTE, walkMinutes: '4.6' })
    expect(r?.walkMinutes).toBe(5)
    expect(sanitizeRoute(null)).toBeNull()
    expect(sanitizeRoute({})).toBeNull()
  })

  it('v1.0.0 저장 루트(transferMode 없음)는 지하철역 유무로 환승 방식을 정한다', () => {
    const { transferMode: _mode, transferStopId: _t, ...legacy } = DEFAULT_ROUTE
    void _mode
    void _t
    const legacyNoSubway = { ...legacy, subwayStationName: '', scode: '' }
    expect(sanitizeRoute(legacy)?.transferMode).toBe('subway')
    expect(sanitizeRoute(legacyNoSubway)?.transferMode).toBe('none')
    expect(routeTransferMode(legacy as never)).toBe('subway')
  })

  it('직통·버스 환승 루트를 저장했다가 그대로 불러온다', () => {
    const direct = {
      ...createEmptyRoute(),
      id: 'direct-8',
      name: '직통 8번 · 영도구청 → 사상',
      busStopName: '영도구청',
      busStopId: '170990201',
      arsNo: '04073',
      busNo: '8',
      lineId: '5200008000',
      destination: '사상',
      destStopName: '서부시외버스터미널(사상역)',
      destStopId: '514170000',
      destStopArsNo: '15290',
      busRideMinutes: 45,
    }
    const bus = {
      ...createEmptyRoute(),
      id: 'bus-transfer',
      name: '버스 환승',
      busStopName: '영도구청',
      busNo: '8',
      transferMode: 'bus' as const,
      transferStopName: '서면',
      transferStopId: '123456',
      transferBusNo: '101',
      transferBusLineId: '5200101000',
      walkMinutes: 4,
      destination: '사상',
    }
    saveRoutes([direct, bus])
    const loaded = loadRoutes()
    expect(loaded).toHaveLength(2)
    expect(loaded[0]).toMatchObject({ transferMode: 'none', destStopId: '514170000', busRideMinutes: 45 })
    expect(loaded[1]).toMatchObject({ transferMode: 'bus', transferBusNo: '101', transferStopId: '123456' })
    expect(routeSummary(loaded[0])).toContain('환승 없음(직통)')
    expect(routeSummary(loaded[1])).toContain('서면 환승 101번')
  })
})
