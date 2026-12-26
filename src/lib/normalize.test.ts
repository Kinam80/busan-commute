import { describe, expect, it } from 'vitest'
import {
  detectServerError,
  normalizeBusArrivals,
  normalizeCommute,
  normalizeHealth,
  normalizePlan,
  normalizeStops,
  normalizeSubwayTrains,
} from './normalize'

describe('normalize: 버스 도착', () => {
  it('snake_case 응답을 읽고 남은 분 순으로 정렬한다', () => {
    const raw = {
      bus: {
        stop_name: '영도구청',
        line_no: '88-1',
        arrivals: [
          { line_no: '88-1', min1: 12, station1: 9, min2: 21, station2: 15, lowplate1: 0, carno1: '4301' },
          { line_no: '88-1', min1: 3, station1: 4, min2: 12, station2: 9, lowplate1: 1, carno1: '4313', carno2: '4301' },
        ],
      },
    }
    const list = normalizeBusArrivals(raw)
    expect(list).toHaveLength(2)
    expect(list[0].min1).toBe(3)
    expect(list[0].station1).toBe(4)
    expect(list[0].lowFloor1).toBe(true)
    expect(list[0].carNo1).toBe('4313')
    expect(list[1].min1).toBe(12)
  })

  it('camelCase · 중첩(first/second) 응답도 읽는다', () => {
    const raw = {
      arrivals: [
        {
          lineNo: '88-1',
          first: { min: 5, station: 6, lowFloor: true },
          second: { min: 14, station: 11 },
          vehicle: '9999',
        },
      ],
    }
    const list = normalizeBusArrivals(raw)
    expect(list[0].min1).toBe(5)
    expect(list[0].station1).toBe(6)
    expect(list[0].min2).toBe(14)
    expect(list[0].lowFloor1).toBe(true)
  })

  it('남은 분이 전혀 없는 항목은 버린다', () => {
    expect(normalizeBusArrivals({ arrivals: [{ line_no: '88-1' }] })).toEqual([])
    expect(normalizeBusArrivals({})).toEqual([])
  })
})

describe('normalize: 지하철', () => {
  it('다음 열차 목록을 읽고 남은 분 순으로 정렬한다', () => {
    const raw = {
      subway: {
        station_name: '중앙역',
        direction: '양산·노포 방면',
        trains: [
          { time: '08:20', minutes_until: 15, destination: '노포행' },
          { time: '08:05', minutes_until: 6, destination: '노포행' },
        ],
      },
    }
    const trains = normalizeSubwayTrains(raw)
    expect(trains).toHaveLength(2)
    expect(trains[0]).toMatchObject({ time: '08:05', minutesUntil: 6, destination: '노포행' })
    expect(trains[1].time).toBe('08:20')
  })

  it('top-level next_trains / camelCase 도 읽는다', () => {
    const trains = normalizeSubwayTrains({
      next_trains: [{ arrivalTime: '8:07', remainingMinutes: 4, headsign: '양산행' }],
    })
    expect(trains[0]).toMatchObject({ time: '08:07', minutesUntil: 4, destination: '양산행' })
  })
})

describe('normalize: 계획', () => {
  it('plan 객체의 도착 시각·소요 시간을 읽는다', () => {
    const plan = normalizePlan({
      plan: {
        arrive_at: '08:42',
        total_minutes: 40,
        bus_ride_minutes: 11,
        transfer_walk_minutes: 3,
        subway_ride_minutes: 26,
        subway_board_at: '08:16',
      },
    })
    expect(plan.arriveAt).toBe('08:42')
    expect(plan.totalMinutes).toBe(40)
    expect(plan.busRideMinutes).toBe(11)
    expect(plan.transferWalkMinutes).toBe(3)
    expect(plan.subwayRideMinutes).toBe(26)
    expect(plan.subwayBoardAt).toBe('08:16')
  })

  it('최상위 camelCase 필드와 ISO 도착 시각도 읽는다', () => {
    const plan = normalizePlan({
      arriveAt: '2026-12-18T08:42:00+09:00',
      totalMinutes: 38,
      walkMinutes: 3,
    })
    expect(plan.arriveAt).toBe('08:42')
    expect(plan.totalMinutes).toBe(38)
    expect(plan.transferWalkMinutes).toBe(3)
  })

  it('값이 없으면 null 을 지어내지 않는다', () => {
    const plan = normalizePlan({})
    expect(plan.arriveAt).toBeNull()
    expect(plan.totalMinutes).toBeNull()
    expect(plan.busRideMinutes).toBeNull()
  })
})

describe('normalize: 전체 응답', () => {
  it('commute 응답을 CommuteData 로 정리한다', () => {
    const data = normalizeCommute(
      {
        bus: {
          stop_name: '영도구청',
          arrivals: [{ line_no: '88-1', min1: 3, station1: 4 }],
        },
        subway: {
          station_name: '중앙역',
          direction: '양산·노포 방면',
          trains: [{ time: '08:05', minutes_until: 6, destination: '노포행' }],
        },
        plan: { arrive_at: '08:42', total_minutes: 40, transfer_walk_minutes: 3 },
      },
      new Date('2026-12-18T00:00:00Z'),
    )
    expect(data.bus.stopName).toBe('영도구청')
    expect(data.bus.arrivals[0].min1).toBe(3)
    expect(data.subway.trains[0].minutesUntil).toBe(6)
    expect(data.plan.arriveAt).toBe('08:42')
    expect(data.fetchedAt).toBe('2026-12-18T00:00:00.000Z')
  })
})

describe('normalize: 정류장 검색·health·오류 감지', () => {
  it('정류장 목록을 읽는다', () => {
    const stops = normalizeStops({
      stops: [
        { bstopid: '170990201', nodenm: '영도구청', arsno: '04073' },
        { id: '170990101', name: '영도구청(반대)', ars_no: '04072' },
      ],
    })
    expect(stops).toEqual([
      { id: '170990201', name: '영도구청', arsNo: '04073' },
      { id: '170990101', name: '영도구청(반대)', arsNo: '04072' },
    ])
  })

  it('health 응답에서 API 키 설정 여부를 읽는다 (중첩 api_key.configured 포함)', () => {
    expect(normalizeHealth({ api_key_configured: false, status: 'degraded' })).toEqual({
      apiKeyConfigured: false,
      status: 'degraded',
    })
    expect(normalizeHealth({ apiKeySet: true }).apiKeyConfigured).toBe(true)
    expect(normalizeHealth({}).apiKeyConfigured).toBeNull()
    // office-server-v2 /api/transit/health 실제 모양
    expect(normalizeHealth({ status: 'missing_api_key', api_key: { configured: false } })).toEqual({
      apiKeyConfigured: false,
      status: 'missing_api_key',
    })
    expect(normalizeHealth({ status: 'ok', api_key: { configured: true } }).apiKeyConfigured).toBe(true)
  })

  it('health 정상 응답의 status:missing_api_key 는 오류로 취급하지 않는다', () => {
    expect(detectServerError({ status: 'missing_api_key', api_key: { configured: false } })).toBeNull()
  })

  it('missing_api_key 오류를 알아본다', () => {
    expect(detectServerError({ error: 'missing_api_key', message: 'DATA_GO_KR_API_KEY is not configured' })?.code).toBe(
      'missing_api_key',
    )
    expect(detectServerError({ ok: false, detail: 'missing_api_key' })?.code).toBe('missing_api_key')
    expect(detectServerError({ ok: true, status: 'ok', arrivals: [] })).toBeNull()
    // TransitError.as_dict() 모양
    expect(detectServerError({ ok: false, error: 'bus_not_found', message: '없음' })).toEqual({
      code: 'bus_not_found',
      message: '없음',
    })
    expect(detectServerError({ ok: true, count: 0, arrivals: [] })).toBeNull()
  })
})

describe('normalize: office-server-v2 /api/transit 실제 응답 모양', () => {
  it('버스 도착 — route_no · low_plate1 · car_no1', () => {
    const list = normalizeBusArrivals({
      ok: true,
      arrivals: [
        {
          route_no: '88-1A',
          lineid: '5200088100',
          min1: 8,
          station1: 7,
          car_no1: '4313',
          low_plate1: false,
          min2: 18,
          station2: 12,
          car_no2: '4301',
          low_plate2: true,
          buses: [
            { car_no: '4313', minutes: 8, stops_left: 7, low_plate: false },
            { car_no: '4301', minutes: 18, stops_left: 12, low_plate: true },
          ],
        },
      ],
    })
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({
      lineNo: '88-1A',
      min1: 8,
      station1: 7,
      carNo1: '4313',
      lowFloor1: false,
      min2: 18,
      station2: 12,
      carNo2: '4301',
      lowFloor2: true,
    })
  })

  it('다음 열차 — at(ISO) · minutes_left · toward', () => {
    const trains = normalizeSubwayTrains({
      ok: true,
      station: { scode: '112', name: '중앙', line: '1호선' },
      direction: { label: '노포 방면', toward: '노포' },
      trains: [
        { train_no: 'T2', arrival: '08:13', at: '2026-12-18T08:13:00+09:00', in_seconds: 660, minutes_left: 11, line: '1호선', toward: '노포' },
        { train_no: 'T1', arrival: '08:05', at: '2026-12-18T08:05:00+09:00', in_seconds: 180, minutes_left: 3, line: '1호선', toward: '노포' },
      ],
    })
    expect(trains[0]).toMatchObject({ time: '08:05', minutesUntil: 3, destination: '노포' })
    expect(trains[1]).toMatchObject({ time: '08:13', minutesUntil: 11, destination: '노포' })
  })

  it('commute — arrive_at · total_min · legs 배열에서 구간별 시간을 읽는다', () => {
    const plan = normalizePlan({
      ok: true,
      now: '2026-12-18T08:02:00+09:00',
      bus_available: true,
      arrive_at: '2026-12-18T08:42:00+09:00',
      total_min: 40.0,
      legs: [
        { kind: 'bus', board_at: '2026-12-18T08:05:00+09:00', wait_min: 3, ride_min: 14.3 },
        { kind: 'walk', minutes: 3.0 },
        { kind: 'subway', board_at: '2026-12-18T08:22:00+09:00', ride_min: 12.0 },
        { kind: 'transfer', minutes: 5.5 },
        { kind: 'subway', board_at: '2026-12-18T08:40:00+09:00', ride_min: 20.0 },
      ],
      summary: '08:02 출발 → 08:42 도착 (약 40분)',
      warnings: [],
    })
    expect(plan.arriveAt).toBe('08:42')
    expect(plan.totalMinutes).toBe(40)
    expect(plan.busRideMinutes).toBe(14.3)
    expect(plan.transferWalkMinutes).toBe(3)
    expect(plan.subwayRideMinutes).toBe(32)
    expect(plan.busBoardAt).toBe('08:05')
    expect(plan.subwayBoardAt).toBe('08:22')
  })

  it('정류장 검색 — bstopid · arsno · name', () => {
    const stops = normalizeStops({
      ok: true,
      stops: [{ bstopid: '170990201', arsno: '04073', name: '영도구청', type: '일반', lat: 35.09, lon: 129.06 }],
    })
    expect(stops).toEqual([{ id: '170990201', name: '영도구청', arsNo: '04073', type: '일반' }])
  })
})
