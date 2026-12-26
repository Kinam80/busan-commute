import { afterEach, describe, expect, it, vi } from 'vitest'
import { arrivalsParams, commuteParams, directionParam, fetchCommute, fetchStopRoutes, fetchSubwayStations, subwayParams } from './api'
import { DEFAULT_ROUTE, createEmptyRoute } from './routes'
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

const DIRECT_ROUTE = {
  ...createEmptyRoute(),
  id: 'direct-8',
  name: '직통 8번 · 영도구청 → 사상',
  busStopName: '영도구청',
  busStopId: '170990201',
  arsNo: '04073',
  busNo: '8',
  lineId: '5200008000',
  transferMode: 'none' as const,
  destination: '사상',
  destStopName: '서부시외버스터미널(사상역)',
  destStopId: '514170000',
  destStopArsNo: '15290',
}

describe('fetchCommute — 직통 버스 환승 방식 분기', () => {
  it('transferMode none 이면 /commute 없이 도착정보 + 노선 정류소 순서만 조회한다', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/api/transit/bus/arrivals')) {
        return jsonResponse({
          ok: true,
          arrivals: [
            { route_no: '8', lineid: '5200008000', min1: 5, station1: 4, car_no1: '1234', low_plate1: false, stop_order: 13 },
            { route_no: '30', lineid: '5200030000', min1: 7, station1: 6 },
          ],
        })
      }
      if (url.includes('/api/transit/bus/route')) {
        return jsonResponse({
          ok: true,
          stops: [
            { order: 13, bstopid: '170990201', arsno: '04073', name: '영도구청' },
            { order: 44, bstopid: '514170000', arsno: '15290', name: '서부시외버스터미널(사상역)' },
          ],
        })
      }
      return jsonResponse({ ok: false, error: 'not_found' }, 404)
    })
    vi.stubGlobal('fetch', fetchMock)

    const data = await fetchCommute(DIRECT_ROUTE)
    expect(data.mode).toBe('none')
    expect(data.bus.arrivals).toHaveLength(1)
    expect(data.bus.arrivals[0]).toMatchObject({ lineNo: '8', min1: 5, station1: 4 })
    expect(data.plan.busRideSource).toBe('stops')
    expect(data.plan.busStops).toBe(31)
    expect(data.plan.busRideMinutes).toBe(49.1)
    expect(data.plan.arriveAt).toMatch(/^\d{2}:\d{2}$/)
    expect(data.subway.trains).toHaveLength(0)

    const urls = (fetchMock.mock.calls as unknown[][]).map((c) => String(c[0]))
    expect(urls.some((u) => u.includes('/api/transit/commute'))).toBe(false)
    expect(urls.some((u) => u.includes('/api/transit/subway/next'))).toBe(false)
    expect(urls.find((u) => u.includes('/api/transit/bus/route')) ?? '').toContain('lineid=5200008000')
  })

  it('노선 ID 가 다른 노선에 남아 도착정보가 비면 노선 번호만으로 한 번 더 조회한다', async () => {
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        calls.push(url)
        if (url.includes('/api/transit/bus/arrivals') && url.includes('lineid=5200088100')) {
          // 예전 88-1 노선 ID 가 남아 있으면 서버 필터에는 88-1A 만 와서 8번이 걸러진다
          return jsonResponse({ ok: true, arrivals: [{ route_no: '88-1A', lineid: '5200088100', min1: 3, station1: 2 }] })
        }
        if (url.includes('/api/transit/bus/arrivals')) {
          return jsonResponse({ ok: true, arrivals: [{ route_no: '8', lineid: '5200008000', min1: 5, station1: 4 }] })
        }
        return jsonResponse({ ok: true, stops: [] })
      }),
    )
    const data = await fetchCommute({ ...DIRECT_ROUTE, lineId: '5200088100' })
    expect(data.bus.arrivals).toHaveLength(1)
    expect(data.bus.arrivals[0]).toMatchObject({ lineNo: '8', min1: 5 })
    const arrivalCalls = calls.filter((u) => u.includes('/api/transit/bus/arrivals'))
    expect(arrivalCalls).toHaveLength(2)
    expect(arrivalCalls[0]).toContain('lineid=5200088100')
    expect(arrivalCalls[1]).not.toContain('lineid=')
  })

  it('직통에서 소요 시간을 입력했으면 정거장 수 대신 그 값을 쓴다', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/api/transit/bus/arrivals')) {
        return jsonResponse({ ok: true, arrivals: [{ route_no: '8', lineid: '5200008000', min1: 5, station1: 4 }] })
      }
      return jsonResponse({ ok: true, stops: [] })
    })
    vi.stubGlobal('fetch', fetchMock)

    const data = await fetchCommute({ ...DIRECT_ROUTE, busRideMinutes: 40 })
    expect(data.plan.busRideSource).toBe('given')
    expect(data.plan.busRideMinutes).toBe(40)
    expect(data.plan.totalMinutes).toBe(45)
  })

  it('직통 루트에서 실시간 도착정보 호출이 실패하면 오류를 숨기지 않는다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ ok: false, error: 'missing_api_key', message: '키 없음' }, 503)))
    await expect(fetchCommute(DIRECT_ROUTE)).rejects.toMatchObject({ kind: 'missing_api_key' })
  })

  it('transferMode bus 면 출발 정류장과 환승 정류장의 도착정보를 함께 조회한다', async () => {
    const busRoute = {
      ...createEmptyRoute(),
      id: 'bus-transfer',
      busStopName: '영도구청',
      busStopId: '170990201',
      arsNo: '04073',
      busNo: '8',
      lineId: '5200008000',
      transferMode: 'bus' as const,
      transferStopName: '서면',
      transferStopId: '509830000',
      transferBusNo: '101',
      transferBusLineId: '5200101000',
      walkMinutes: 3,
      destination: '사상',
      destStopId: '514170000',
    }
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/api/transit/bus/arrivals') && url.includes('bstopid=170990201')) {
        return jsonResponse({ ok: true, arrivals: [{ route_no: '8', lineid: '5200008000', min1: 5, station1: 4 }] })
      }
      if (url.includes('/api/transit/bus/arrivals') && url.includes('bstopid=509830000')) {
        return jsonResponse({ ok: true, arrivals: [{ route_no: '101', lineid: '5200101000', min1: 6, station1: 3 }] })
      }
      if (url.includes('/api/transit/bus/route') && url.includes('lineid=5200008000')) {
        return jsonResponse({ ok: true, stops: [{ order: 1, bstopid: '170990201', name: '영도구청' }, { order: 6, bstopid: '509830000', name: '서면' }] })
      }
      if (url.includes('/api/transit/bus/route') && url.includes('lineid=5200101000')) {
        return jsonResponse({ ok: true, stops: [{ order: 1, bstopid: '509830000', name: '서면' }, { order: 4, bstopid: '514170000', name: '사상' }] })
      }
      return jsonResponse({ ok: false, error: 'not_found' }, 404)
    })
    vi.stubGlobal('fetch', fetchMock)

    const data = await fetchCommute(busRoute)
    expect(data.mode).toBe('bus')
    expect(data.bus.arrivals[0]).toMatchObject({ lineNo: '8', min1: 5 })
    expect(data.transferBus?.arrivals[0]).toMatchObject({ lineNo: '101', min1: 6 })
    expect(data.plan.transferWalkMinutes).toBe(3)
    expect(data.plan.busStops).toBe(5)
    expect(data.plan.arriveAt).toMatch(/^\d{2}:\d{2}$/)
    const urls = (fetchMock.mock.calls as unknown[][]).map((c) => String(c[0]))
    expect(urls.some((u) => u.includes('/api/transit/commute'))).toBe(false)
  })
})

describe('검색 보조 API', () => {
  it('fetchStopRoutes 는 도착 예정이 없는 노선(min1 null)도 남긴다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          ok: true,
          arrivals: [
            { route_no: '8', lineid: '5200008000', min1: 5, station1: 4, stop_order: 13 },
            { route_no: '101', lineid: '5200101000', min1: null, station1: null, stop_order: 13 },
          ],
        }),
      ),
    )
    const routes = await fetchStopRoutes('170990201')
    expect(routes).toEqual([
      { routeNo: '8', lineId: '5200008000', min1: 5, station1: 4, stopOrder: 13 },
      { routeNo: '101', lineId: '5200101000', min1: null, station1: null, stopOrder: 13 },
    ])
  })

  it('fetchSubwayStations 는 역 이름·호선·역 코드를 돌려준다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ ok: true, stations: [{ scode: '112', name: '중앙', line: '1' }] })),
    )
    expect(await fetchSubwayStations('중앙')).toEqual([{ scode: '112', name: '중앙', line: '1' }])
  })
})
