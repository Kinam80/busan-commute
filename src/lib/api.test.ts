import { afterEach, describe, expect, it, vi } from 'vitest'
import { arrivalsParams, commuteParams, directionParam, fetchCommute, subwayParams } from './api'
import { DEFAULT_ROUTE } from './routes'
import { TransitApiError } from '../types'

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  } as unknown as Response
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('api 파라미터 — 백엔드 계약', () => {
  it('directionParam 은 화면 표시("양산·노포 방면")에서 종착역명(노포)을 뽑는다', () => {
    expect(directionParam(DEFAULT_ROUTE)).toBe('노포')
    expect(directionParam({ ...DEFAULT_ROUTE, direction: '양산 방면' })).toBe('양산')
    expect(directionParam({ ...DEFAULT_ROUTE, direction: '하행' })).toBe('하행')
    expect(directionParam({ ...DEFAULT_ROUTE, direction: '' })).toBe('')
  })

  it('commuteParams 는 routers/transit.py 의 질의 이름을 쓴다', () => {
    expect(commuteParams(DEFAULT_ROUTE)).toEqual({
      bus_stop_id: '170990201',
      bus_line: '88-1',
      bus_line_id: '5200088100',
      walk_min: 3,
      board_station: '112',
      board_direction: '노포',
      dest_station: '양산',
    })
  })

  it('arrivalsParams · subwayParams', () => {
    expect(arrivalsParams(DEFAULT_ROUTE)).toMatchObject({
      bstopid: '170990201',
      arsno: '04073',
      lineid: '5200088100',
      route_no: '88-1',
    })
    expect(subwayParams(DEFAULT_ROUTE)).toMatchObject({ scode: '112', direction: '노포', count: 3 })
    expect(subwayParams({ ...DEFAULT_ROUTE, scode: '', subwayStationName: '중앙역' })).toMatchObject({
      name: '중앙',
      direction: '노포',
    })
  })
})

describe('fetchCommute', () => {
  it('commute 응답에 목록이 없으면 arrivals·subway/next 로 보강한다', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/api/transit/commute')) {
        return jsonResponse({
          ok: true,
          arrive_at: '2026-12-18T08:42:00+09:00',
          total_min: 40,
          legs: [{ kind: 'bus', board_at: '2026-12-18T08:05:00+09:00', ride_min: 14.3 }, { kind: 'walk', minutes: 3 }],
        })
      }
      if (url.includes('/api/transit/bus/arrivals')) {
        return jsonResponse({ ok: true, arrivals: [{ route_no: '88-1A', min1: 3, station1: 4, car_no1: '4313', low_plate1: true }] })
      }
      if (url.includes('/api/transit/subway/next')) {
        return jsonResponse({ ok: true, trains: [{ at: '2026-12-18T08:05:00+09:00', minutes_left: 3, toward: '노포' }] })
      }
      return jsonResponse({ ok: false, error: 'not_found' }, 404)
    })
    vi.stubGlobal('fetch', fetchMock)

    const data = await fetchCommute(DEFAULT_ROUTE)
    expect(data.bus.arrivals).toHaveLength(1)
    expect(data.bus.arrivals[0]).toMatchObject({ lineNo: '88-1A', min1: 3, station1: 4, carNo1: '4313', lowFloor1: true })
    expect(data.subway.trains[0]).toMatchObject({ time: '08:05', minutesUntil: 3, destination: '노포' })
    expect(data.plan.arriveAt).toBe('08:42')
    expect(data.plan.totalMinutes).toBe(40)
    expect(data.plan.transferWalkMinutes).toBe(3)
  })

  it('commute 이 404 여도 개별 엔드포인트가 살아 있으면 대체한다', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/api/transit/commute')) return jsonResponse({ detail: 'Not Found' }, 404)
      if (url.includes('/api/transit/bus/arrivals')) {
        return jsonResponse({ ok: true, arrivals: [{ route_no: '88-1A', min1: 8, station1: 7 }] })
      }
      if (url.includes('/api/transit/subway/next')) {
        return jsonResponse({ ok: true, trains: [{ at: '2026-12-18T09:05:00+09:00', minutes_left: 12, toward: '노포' }] })
      }
      return jsonResponse({ detail: 'Not Found' }, 404)
    })
    vi.stubGlobal('fetch', fetchMock)

    const data = await fetchCommute(DEFAULT_ROUTE)
    expect(data.bus.arrivals[0].min1).toBe(8)
    expect(data.subway.trains[0].minutesUntil).toBe(12)
    expect(data.plan.arriveAt).toBeNull()
    expect(data.plan.transferWalkMinutes).toBe(3) // 루트의 도보 시간으로만 채운다
  })

  it('missing_api_key 오류는 그대로 TransitApiError(kind=missing_api_key) 로 던진다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ ok: false, error: 'missing_api_key', message: '키 없음' }, 503)),
    )
    await expect(fetchCommute(DEFAULT_ROUTE)).rejects.toMatchObject({ kind: 'missing_api_key', status: 503 })
  })

  it('모든 엔드포인트가 503 이면 오류를 숨기지 않는다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ ok: false, error: 'upstream_error', message: '공공데이터 응답 오류' }, 502)),
    )
    const err = await fetchCommute(DEFAULT_ROUTE).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(TransitApiError)
    expect((err as TransitApiError).kind).toBe('unavailable')
  })

  it('네트워크 오류는 network 로 분류한다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
    )
    await expect(fetchCommute(DEFAULT_ROUTE)).rejects.toMatchObject({ kind: 'network' })
  })
})
