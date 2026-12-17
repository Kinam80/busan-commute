import { describe, expect, it } from 'vitest'
import {
  DEFAULT_ROUTE,
  STORAGE_KEYS,
  createEmptyRoute,
  loadActiveRouteId,
  loadRoutes,
  loadSettings,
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
  it('필수 항목이 비어 있으면 오류를 알려준다', () => {
    const draft = createEmptyRoute()
    const errors = validateRouteDraft(draft)
    expect(errors.length).toBeGreaterThanOrEqual(4)
  })

  it('기본 루트는 검증을 통과한다', () => {
    expect(validateRouteDraft(DEFAULT_ROUTE)).toEqual([])
  })

  it('sanitizeRoute 는 도보 시간을 숫자로 다듬는다', () => {
    const r = sanitizeRoute({ ...DEFAULT_ROUTE, walkMinutes: '4.6' })
    expect(r?.walkMinutes).toBe(5)
    expect(sanitizeRoute(null)).toBeNull()
    expect(sanitizeRoute({})).toBeNull()
  })
})
