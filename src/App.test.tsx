import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import App from './App'
import { STORAGE_KEYS } from './lib/routes'

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  } as unknown as Response
}

/** office-server-v2 /api/transit/commute 실제 응답 모양 그대로의 테스트 픽스처 */
const commuteBody = {
  ok: true,
  now: '2026-12-18T08:02:00+09:00',
  bus_available: true,
  arrive_at: '2026-12-18T08:42:00+09:00',
  total_min: 40.0,
  legs: [
    { kind: 'bus', route_no: '88-1A', board_at: '2026-12-18T08:05:00+09:00', wait_min: 3, car_no: '4313', low_plate: true, stops_left_at_board: 4, ride_min: 14.3 },
    { kind: 'walk', minutes: 3.0 },
    { kind: 'subway', line: '1호선', board_at: '2026-12-18T08:22:00+09:00', wait_min: 2, toward: '노포', ride_min: 12.0 },
    { kind: 'transfer', minutes: 5.5 },
    { kind: 'subway', line: '2호선', board_at: '2026-12-18T08:40:00+09:00', wait_min: 3, toward: '양산', ride_min: 20.0 },
  ],
  summary: '08:02 출발 → 08:42 도착 (약 40분)',
  assumptions: [],
  warnings: [],
  notes: [],
}

const arrivalsBody = {
  ok: true,
  count: 1,
  arrivals: [
    {
      route_no: '88-1A',
      lineid: '5200088100',
      min1: 3,
      station1: 4,
      car_no1: '4313',
      low_plate1: true,
      min2: 12,
      station2: 9,
      car_no2: '4301',
      low_plate2: false,
      buses: [
        { car_no: '4313', minutes: 3, stops_left: 4, low_plate: true },
        { car_no: '4301', minutes: 12, stops_left: 9, low_plate: false },
      ],
    },
  ],
}

const nextBody = {
  ok: true,
  station: { scode: '112', name: '중앙', line: '1호선' },
  direction: { label: '노포 방면', toward: '노포' },
  trains: [
    { train_no: 'T1', arrival: '08:05', at: '2026-12-18T08:05:00+09:00', in_seconds: 180, minutes_left: 3, line: '1호선', toward: '노포' },
    { train_no: 'T2', arrival: '08:13', at: '2026-12-18T08:13:00+09:00', in_seconds: 660, minutes_left: 11, line: '1호선', toward: '노포' },
  ],
}

type Handler = (url: string) => Response | Promise<Response>

function mockTransit(override?: Handler) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (override) return override(url)
    if (url.includes('/api/transit/commute')) return jsonResponse(commuteBody)
    if (url.includes('/api/transit/bus/arrivals')) return jsonResponse(arrivalsBody)
    if (url.includes('/api/transit/subway/next')) return jsonResponse(nextBody)
    if (url.includes('/api/transit/bus/stops')) return jsonResponse({ ok: true, stops: [] })
    return jsonResponse({ ok: false, error: 'not_found' }, 404)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function callUrls(fetchMock: ReturnType<typeof mockTransit>): string[] {
  return (fetchMock.mock.calls as unknown[][]).map((c) => String(c[0]))
}

describe('App', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('503 missing_api_key 이면 가짜 숫자 없이 솔직한 안내와 재시도를 보여준다', async () => {
    const fetchMock = mockTransit((url) => {
      void url
      return jsonResponse(
        { ok: false, error: 'missing_api_key', message: 'DATA_GO_KR_API_KEY 가 설정되지 않았습니다.', hint: '키 보관함에 넣어 주세요.' },
        503,
      )
    })

    render(<App />)

    expect(await screen.findByRole('alert')).toHaveTextContent('missing_api_key')
    expect(screen.getByText('실시간 정보를 아직 불러올 수 없어요')).toBeInTheDocument()
    expect(screen.getByText(/가짜 도착 시간은 보여 드리지 않아요/)).toBeInTheDocument()

    // 도착 시각·남은 분·정거장 수는 지어내지 않고 빈 값 표시
    expect(screen.getByTestId('arrival-time')).toHaveTextContent('—:—')
    expect(screen.getByTestId('bus-minutes')).toHaveTextContent('—')
    expect(screen.getByTestId('bus-stations')).toHaveTextContent('도착 정보 없음')
    expect(screen.getByTestId('subway-minutes')).toHaveTextContent('—')

    // 재시도 버튼을 누르면 다시 요청한다
    const before = fetchMock.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: /다시 시도/ }))
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(before))
    expect(await screen.findByText('실시간 정보를 아직 불러올 수 없어요')).toBeInTheDocument()
  })

  it('성공 응답이면 도착 예정 시각·버스 남은 분·정거장 수·지하철 시각을 크게 보여준다', async () => {
    const fetchMock = mockTransit()

    render(<App />)

    expect(await screen.findByTestId('arrival-time')).toHaveTextContent('08:42')
    expect(screen.getByTestId('bus-minutes')).toHaveTextContent('3분')
    expect(screen.getByTestId('bus-stations')).toHaveTextContent('남은 4정거장')
    expect(screen.getByTestId('subway-minutes')).toHaveTextContent('3분')
    expect(screen.getByTestId('subway-time')).toHaveTextContent('08:05 출발 · 노포')

    // 총 소요 시간·환승 도보 (commute legs 에서 읽음)
    expect(screen.getByText(/양산 · 총 40분 · 환승 도보 3분/)).toBeInTheDocument()

    // 버스 상세 카드 — 같은 노선 다음 차(12분), 저상버스, 차량번호
    expect(screen.getByText('12분')).toBeInTheDocument()
    expect(screen.getByText('저상버스')).toBeInTheDocument()
    expect(screen.getByText('4313호')).toBeInTheDocument()

    // 마지막 업데이트 시각이 표시된다
    await waitFor(() => expect(screen.getByTestId('last-updated')).not.toHaveTextContent('—'))

    // 버전 배지·광고 영역 2곳(본문 + 하단 고정)
    expect(screen.getAllByTestId('version-badge')[0]).toHaveTextContent('v1.2.0')
    expect(document.querySelectorAll('.ad-slot[data-ad-variant="inline"]')).toHaveLength(1)
    expect(document.querySelectorAll('.ad-slot[data-ad-variant="anchor"]')).toHaveLength(1)

    // 수동 새로고침 버튼
    const before = fetchMock.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: '수동 새로고침' }))
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(before))

    // 백엔드 계약(routers/transit.py) 그대로의 질의 이름으로 호출한다
    const urls = callUrls(fetchMock)
    const commuteUrl = urls.find((u) => u.includes('/api/transit/commute')) ?? ''
    expect(commuteUrl).toContain('https://api.hancum.com/api/transit/commute')
    expect(commuteUrl).toContain('bus_stop_id=170990201')
    expect(commuteUrl).toContain('bus_line=88-1')
    expect(commuteUrl).toContain('bus_line_id=5200088100')
    expect(commuteUrl).toContain('walk_min=3')
    expect(commuteUrl).toContain('board_station=112')
    expect(commuteUrl).toContain('board_direction=' + encodeURIComponent('노포'))
    expect(commuteUrl).toContain('dest_station=' + encodeURIComponent('양산'))

    const arrivalsUrl = urls.find((u) => u.includes('/api/transit/bus/arrivals')) ?? ''
    expect(arrivalsUrl).toContain('bstopid=170990201')
    expect(arrivalsUrl).toContain('route_no=88-1')

    const nextUrl = urls.find((u) => u.includes('/api/transit/subway/next')) ?? ''
    expect(nextUrl).toContain('scode=112')
    expect(nextUrl).toContain('direction=' + encodeURIComponent('노포'))
  })

  it('알림 토글을 켜면 설정이 저장되고, 5분 이내 버스면 앱 배너로 알려준다', async () => {
    mockTransit()
    render(<App />)
    await screen.findByTestId('arrival-time')

    const fiveMin = document.getElementById('notify-5min') as HTMLInputElement
    fireEvent.click(fiveMin)

    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.settings) ?? '{}')
      expect(saved.notify5Min).toBe(true)
    })
    expect(await screen.findByRole('alert')).toHaveTextContent('88-1번 버스 5분 전!')
  })

  it('루트 관리 시트에서 새 루트를 추가하면 localStorage 에 저장되고 탭이 늘어난다', async () => {
    mockTransit()
    render(<App />)
    await screen.findByTestId('arrival-time')

    fireEvent.click(screen.getByRole('button', { name: '내 루트 관리' }))
    const dialog = await screen.findByRole('dialog', { name: '내 루트 관리' })

    // 기본 루트가 목록에 있다
    expect(within(dialog).getByText('출근 · 영도구청 → 양산')).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('button', { name: /새 루트 추가/ }))

    fireEvent.change(within(dialog).getByPlaceholderText('예: 출근 · 영도구청 → 양산'), {
      target: { value: '퇴근 · 노포 → 영도' },
    })
    fireEvent.change(within(dialog).getByPlaceholderText('영도구청'), { target: { value: '노포역' } })
    fireEvent.change(within(dialog).getByPlaceholderText('88-1'), { target: { value: '1003' } })
    // 새 루트는 '환승 없음'이 기본 — 지하철 환승을 골라야 지하철 입력칸이 열린다
    fireEvent.click(within(dialog).getByRole('radio', { name: '지하철 환승' }))
    fireEvent.change(within(dialog).getByPlaceholderText('중앙동'), { target: { value: '서면' } })
    fireEvent.change(within(dialog).getByPlaceholderText('중앙역'), { target: { value: '노포역' } })
    fireEvent.change(within(dialog).getByPlaceholderText('양산·노포 방면'), { target: { value: '중앙동 방면' } })
    fireEvent.change(within(dialog).getByPlaceholderText('양산'), { target: { value: '영도' } })

    fireEvent.click(within(dialog).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.routes) ?? '[]')
      expect(saved).toHaveLength(2)
      expect(saved[1].name).toBe('퇴근 · 노포 → 영도')
      expect(saved[1].busNo).toBe('1003')
    })

    // 탭에 새 루트가 생겼다
    expect(screen.getByRole('button', { name: '퇴근 · 노포 → 영도' })).toBeInTheDocument()
  })

  it('루트 입력이 비어 있으면 저장하지 않고 오류를 보여준다', async () => {
    mockTransit()
    render(<App />)
    await screen.findByTestId('arrival-time')

    fireEvent.click(screen.getByRole('button', { name: '내 루트 관리' }))
    const dialog = await screen.findByRole('dialog', { name: '내 루트 관리' })
    fireEvent.click(within(dialog).getByRole('button', { name: /새 루트 추가/ }))
    fireEvent.click(within(dialog).getByRole('button', { name: '저장' }))

    expect(await within(dialog).findByText('출발 정류장 이름을 입력해 주세요.')).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.routes) ?? 'null')).toBeNull()
  })

  it('정류장 검색으로 출발 정류장을 고르면 이름·ID·arsno 가 채워진다', async () => {
    mockTransit((url) => {
      if (url.includes('/api/transit/commute')) return jsonResponse(commuteBody)
      if (url.includes('/api/transit/bus/arrivals')) return jsonResponse(arrivalsBody)
      if (url.includes('/api/transit/subway/next')) return jsonResponse(nextBody)
      if (url.includes('/api/transit/bus/stops')) {
        return jsonResponse({
          ok: true,
          stops: [
            { bstopid: '170990201', arsno: '04073', name: '영도구청', type: '일반', lat: 35.09, lon: 129.06 },
            { bstopid: '170990101', arsno: '04072', name: '영도구청(반대)', type: '일반', lat: 35.09, lon: 129.06 },
          ],
        })
      }
      return jsonResponse({ ok: false, error: 'not_found' }, 404)
    })
    render(<App />)
    await screen.findByTestId('arrival-time')

    fireEvent.click(screen.getByRole('button', { name: '내 루트 관리' }))
    const dialog = await screen.findByRole('dialog', { name: '내 루트 관리' })
    fireEvent.click(within(dialog).getByRole('button', { name: /새 루트 추가/ }))

    fireEvent.change(within(dialog).getByLabelText('출발 정류장 검색'), { target: { value: '영도' } })

    const option = await within(dialog).findByText('영도구청', { selector: 'strong' })
    fireEvent.click(option)

    expect((within(dialog).getByPlaceholderText('영도구청') as HTMLInputElement).value).toBe('영도구청')
    expect((within(dialog).getByPlaceholderText('170990201') as HTMLInputElement).value).toBe('170990201')
    expect((within(dialog).getByPlaceholderText('04073') as HTMLInputElement).value).toBe('04073')
  })

  it('환승 없음(직통) 루트는 지하철역 없이 저장된다 — 영도구청 8번 → 사상', async () => {
    mockTransit()
    render(<App />)
    await screen.findByTestId('arrival-time')

    fireEvent.click(screen.getByRole('button', { name: '내 루트 관리' }))
    const dialog = await screen.findByRole('dialog', { name: '내 루트 관리' })
    fireEvent.click(within(dialog).getByRole('button', { name: /새 루트 추가/ }))

    // 기본 환승 방식은 '환승 없음 (직통)'
    expect(within(dialog).getByRole('radio', { name: '환승 없음 (직통)' })).toHaveAttribute('aria-checked', 'true')
    expect(within(dialog).queryByPlaceholderText('중앙역')).toBeNull()

    fireEvent.change(within(dialog).getByPlaceholderText('영도구청'), { target: { value: '영도구청' } })
    fireEvent.change(within(dialog).getByPlaceholderText('88-1'), { target: { value: '8' } })
    fireEvent.change(within(dialog).getByPlaceholderText('양산'), { target: { value: '사상' } })
    fireEvent.click(within(dialog).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.routes) ?? '[]')
      expect(saved).toHaveLength(2)
      expect(saved[1]).toMatchObject({
        busStopName: '영도구청',
        busNo: '8',
        destination: '사상',
        transferMode: 'none',
        subwayStationName: '',
      })
      expect(saved[1].name).toBe('영도구청 8 → 사상')
    })
    expect(within(dialog).queryByText('환승 지하철역을 입력해 주세요.')).toBeNull()
  })

  it('직통 버스 루트(영도구청 8번 → 사상)는 지하철 없이 실시간 버스 도착과 예상 도착 시각을 보여준다', async () => {
    const direct = {
      ...DEFAULT_DIRECT_ROUTE,
    }
    localStorage.setItem(STORAGE_KEYS.routes, JSON.stringify([direct]))
    localStorage.setItem(STORAGE_KEYS.activeRouteId, direct.id)

    const fetchMock = mockTransit((url) => {
      if (url.includes('/api/transit/bus/arrivals')) {
        return jsonResponse({
          ok: true,
          arrivals: [
            {
              route_no: '8', lineid: '5200008000', min1: 5, station1: 4, car_no1: '1234', low_plate1: false,
              min2: 15, station2: 8, car_no2: '1235', low_plate2: false, stop_order: 13, stop_name: '영도구청',
              buses: [{ car_no: '1234', minutes: 5, stops_left: 4 }, { car_no: '1235', minutes: 15, stops_left: 8 }],
            },
          ],
        })
      }
      if (url.includes('/api/transit/bus/route')) {
        return jsonResponse({
          ok: true,
          stops: [
            { order: 13, bstopid: '170990201', arsno: '04073', name: '영도구청' },
            { order: 14, bstopid: '171000302', arsno: '04070', name: '청학주유소' },
            { order: 44, bstopid: '514170000', arsno: '15290', name: '서부시외버스터미널(사상역)' },
          ],
        })
      }
      return jsonResponse({ ok: false, error: 'not_found' }, 404)
    })

    render(<App />)

    // 도착 예정 시각: 지금 + 버스 5분 + (정거장 31개 × 95초 ≈ 49.1분) ≈ 54분 뒤
    const arrival = await screen.findByTestId('arrival-time')
    await waitFor(() => expect(arrival).not.toHaveTextContent('—:—'))
    expect(arrival).toHaveTextContent(/^\d{2}:\d{2}$/)
    expect(screen.getByTestId('direct-minutes')).toHaveTextContent('54분')
    expect(screen.getByTestId('direct-basis')).toHaveTextContent('정거장 31개 기준 어림')
    expect(screen.getByTestId('estimate-tag')).toHaveTextContent('예상')
    expect(screen.getByTestId('bus-minutes')).toHaveTextContent('5분')
    expect(screen.getByTestId('bus-stations')).toHaveTextContent('남은 4정거장')

    // 지하철·환승 카드 없이 직통 카드만
    expect(screen.getByTestId('direct-card')).toBeInTheDocument()
    expect(screen.queryByTestId('subway-minutes')).toBeNull()
    expect(screen.queryByLabelText('지하철 다음 열차 정보')).toBeNull()
    expect(screen.queryByLabelText('환승 도보 정보')).toBeNull()

    // 도착 예정 시각은 지어낸 값이 아니라 실시간 버스 도착 + 정거장 수 어림임을 밝힌다
    expect(screen.getByTestId('plan-notes')).toHaveTextContent('정거장 31개 × 평균 95초로 어림')

    const urls = callUrls(fetchMock)
    expect(urls.some((u) => u.includes('/api/transit/commute'))).toBe(false)
    expect(urls.some((u) => u.includes('/api/transit/subway/next'))).toBe(false)
    const arrivalsUrl = urls.find((u) => u.includes('/api/transit/bus/arrivals')) ?? ''
    expect(arrivalsUrl).toContain('bstopid=170990201')
    expect(arrivalsUrl).toContain('lineid=5200008000')
    expect(arrivalsUrl).toContain('route_no=8')
    expect(urls.find((u) => u.includes('/api/transit/bus/route')) ?? '').toContain('lineid=5200008000')
  })

  it('v1.0.0 형식(transferMode 없음) localStorage 루트도 그대로 지하철 환승으로 동작한다', async () => {
    // v1.0.0 이 저장하던 모양 그대로 — transferMode·destStopId 등 새 필드가 없다
    const legacy = {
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
    localStorage.setItem(STORAGE_KEYS.routes, JSON.stringify([legacy]))
    localStorage.setItem(STORAGE_KEYS.activeRouteId, 'default')
    const fetchMock = mockTransit()

    render(<App />)

    expect(await screen.findByTestId('arrival-time')).toHaveTextContent('08:42')
    expect(screen.getByTestId('subway-minutes')).toHaveTextContent('3분')
    expect(screen.getByText(/양산 · 총 40분 · 환승 도보 3분/)).toBeInTheDocument()
    expect(callUrls(fetchMock).some((u) => u.includes('/api/transit/commute'))).toBe(true)
  })

  it('검색 → 경유 버스 칩 → 노선 정류장에서 도착지 고르기 → 직통 루트 저장까지 한 번에 된다', async () => {
    mockTransit((url) => {
      if (url.includes('/api/transit/commute')) return jsonResponse(commuteBody)
      if (url.includes('/api/transit/subway/next')) return jsonResponse(nextBody)
      if (url.includes('/api/transit/bus/stops')) {
        return jsonResponse({
          ok: true,
          stops: [{ bstopid: '170990201', arsno: '04073', name: '영도구청', type: '일반' }],
        })
      }
      if (url.includes('/api/transit/bus/arrivals')) {
        return jsonResponse({
          ok: true,
          arrivals: [
            { route_no: '8', lineid: '5200008000', min1: 5, station1: 4, stop_order: 13 },
            { route_no: '88-1A', lineid: '5200088100', min1: 8, station1: 5, stop_order: 5 },
            { route_no: '101', lineid: '5200101000', min1: null, station1: null, stop_order: 13 },
          ],
        })
      }
      if (url.includes('/api/transit/bus/route')) {
        return jsonResponse({
          ok: true,
          stops: [
            { order: 13, bstopid: '170990201', arsno: '04073', name: '영도구청' },
            { order: 14, bstopid: '171000302', arsno: '04070', name: '청학주유소' },
            { order: 44, bstopid: '514170000', arsno: '15290', name: '서부시외버스터미널(사상역)' },
          ],
        })
      }
      return jsonResponse({ ok: false, error: 'not_found' }, 404)
    })
    render(<App />)
    await screen.findByTestId('arrival-time')

    fireEvent.click(screen.getByRole('button', { name: '내 루트 관리' }))
    const dialog = await screen.findByRole('dialog', { name: '내 루트 관리' })
    fireEvent.click(within(dialog).getByRole('button', { name: /새 루트 추가/ }))

    // ① 출발 정류장 검색 → 선택 → bstopid·arsno 자동 채움
    fireEvent.change(within(dialog).getByLabelText('출발 정류장 검색'), { target: { value: '영도' } })
    fireEvent.click(await within(dialog).findByText('영도구청', { selector: 'strong' }))
    expect((within(dialog).getByPlaceholderText('170990201') as HTMLInputElement).value).toBe('170990201')

    // 이 정류장을 지나는 버스 칩(도착 예정이 없는 101 도 포함) → 8번 선택 → lineid 자동 채움
    const chip8 = await within(dialog).findByRole('button', { name: /^8번/ })
    expect(within(dialog).getByRole('button', { name: /^101번/ })).toBeInTheDocument()
    fireEvent.click(chip8)
    expect((within(dialog).getByPlaceholderText('88-1') as HTMLInputElement).value).toBe('8')
    expect((within(dialog).getByPlaceholderText('5200088100') as HTMLInputElement).value).toBe('5200008000')

    // ③ 도착 정류장 — 이 노선 정류장에서 사상 검색 → 정거장 수 표시와 함께 선택
    // (v1.2.0 부터는 같은 정류장이 칩 아래 노선도에도 보이므로 검색 결과 목록 안의 항목을 고른다)
    fireEvent.change(within(dialog).getByLabelText('도착 정류장 검색'), { target: { value: '사상' } })
    const destOptions = await within(dialog).findAllByText('서부시외버스터미널(사상역)', { selector: 'strong' })
    const destOption = destOptions.find((el) => el.closest('.search-item')) as HTMLElement
    expect(destOption).toBeTruthy()
    expect(destOption.closest('button')).toHaveTextContent('출발에서 31정거장')
    fireEvent.click(destOption)
    expect((within(dialog).getByPlaceholderText('514170000') as HTMLInputElement).value).toBe('514170000')

    // 최종 도착지 이름은 짧게 '사상' 으로
    fireEvent.change(within(dialog).getByPlaceholderText('양산'), { target: { value: '사상' } })
    fireEvent.click(within(dialog).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.routes) ?? '[]')
      expect(saved).toHaveLength(2)
      expect(saved[1]).toMatchObject({
        name: '영도구청 8 → 사상',
        busStopName: '영도구청',
        busStopId: '170990201',
        arsNo: '04073',
        busNo: '8',
        lineId: '5200008000',
        destStopName: '서부시외버스터미널(사상역)',
        destStopId: '514170000',
        destination: '사상',
        transferMode: 'none',
      })
    })
    // 목록에 환승 없음 루트로 보인다
    expect(within(dialog).getByText(/영도구청 8 → 서부시외버스터미널\(사상역\) 사상 · 환승 없음\(직통\)/)).toBeInTheDocument()
  })

  it('지하철 환승 모드에서 역을 검색해 고르면 역 코드(scode)와 호선이 자동으로 채워진다', async () => {
    mockTransit((url) => {
      if (url.includes('/api/transit/commute')) return jsonResponse(commuteBody)
      if (url.includes('/api/transit/subway/next')) return jsonResponse(nextBody)
      if (url.includes('/api/transit/subway/stations')) {
        return jsonResponse({ ok: true, stations: [{ scode: '112', name: '중앙', line: '1' }] })
      }
      if (url.includes('/api/transit/bus/arrivals')) return jsonResponse(arrivalsBody)
      return jsonResponse({ ok: false, error: 'not_found' }, 404)
    })
    render(<App />)
    await screen.findByTestId('arrival-time')

    fireEvent.click(screen.getByRole('button', { name: '내 루트 관리' }))
    const dialog = await screen.findByRole('dialog', { name: '내 루트 관리' })
    fireEvent.click(within(dialog).getByRole('button', { name: /새 루트 추가/ }))
    fireEvent.change(within(dialog).getByPlaceholderText('영도구청'), { target: { value: '영도구청' } })
    fireEvent.change(within(dialog).getByPlaceholderText('88-1'), { target: { value: '88-1' } })
    fireEvent.change(within(dialog).getByPlaceholderText('양산'), { target: { value: '양산' } })

    fireEvent.click(within(dialog).getByRole('radio', { name: '지하철 환승' }))
    fireEvent.change(within(dialog).getByLabelText('환승 지하철역 검색'), { target: { value: '중앙' } })
    fireEvent.click(await within(dialog).findByText('중앙역', { selector: 'strong' }))

    expect((within(dialog).getByPlaceholderText('중앙역') as HTMLInputElement).value).toBe('중앙역')
    expect((within(dialog).getByPlaceholderText('112') as HTMLInputElement).value).toBe('112')
    expect((within(dialog).getByPlaceholderText('1호선') as HTMLInputElement).value).toBe('1호선')
    expect((within(dialog).getByPlaceholderText('중앙동') as HTMLInputElement).value).toBe('')
  })

  /* ---------- v1.2.0 노선도 자동 채움 ---------- */

  it('버스 칩을 누르면 노선도가 펼쳐지고(방면·종점 표시) 정류장을 누르면 도착지·정거장 수·예상 시간이 자동으로 채워진다', async () => {
    mockRouteMap()
    render(<App />)
    await screen.findByTestId('arrival-time')

    fireEvent.click(screen.getByRole('button', { name: '내 루트 관리' }))
    const dialog = await screen.findByRole('dialog', { name: '내 루트 관리' })
    fireEvent.click(within(dialog).getByRole('button', { name: /새 루트 추가/ }))

    // ① 출발 검색 — 같은 이름 두 곳(04072/04073)은 정류소 번호 배지와 안내로 구분
    fireEvent.change(within(dialog).getByLabelText('출발 정류장 검색'), { target: { value: '영도' } })
    const originOptions = await within(dialog).findAllByText('영도구청', { selector: 'strong' })
    expect(within(dialog).getByText(/같은 이름 정류장이 여러 곳이에요/)).toBeInTheDocument()
    const opt04073 = originOptions.find((el) => el.closest('.search-item')?.textContent?.includes('04073')) as HTMLElement
    expect(opt04073).toBeTruthy()
    fireEvent.click(opt04073)

    // 칩을 누르기 전에는 노선도가 없다
    const chip8 = await within(dialog).findByRole('button', { name: /^8번/ })
    expect(within(dialog).queryByTestId('route-map')).toBeNull()

    // ① 버스 칩 터치 → 바로 아래 노선도 펼침 + 종점 방면 표시
    fireEvent.click(chip8)
    const map = await within(dialog).findByTestId('route-map')
    expect(within(map).getByText('8번 노선도')).toBeInTheDocument()
    expect(await within(map).findByText('코레일사상역 방면')).toBeInTheDocument()
    expect(within(map).getByText('종점: 코레일사상역')).toBeInTheDocument()
    expect(within(map).getByText('지금 타는 정류장 · 정류소 04073')).toBeInTheDocument()

    // 이전 정류장은 접혀 있고(펼치면 보임), 반대 방향(회차지 뒤) 정류장은 노선도에 없다
    expect(within(map).queryByText('동삼주공')).toBeNull()
    fireEvent.click(within(map).getByRole('button', { name: /이전 정류장 1개 보기/ }))
    expect(within(map).getByText('동삼주공')).toBeInTheDocument()
    expect(within(map).queryByText('서부시외버스터미널.사상역')).toBeNull()

    // ② 정류장 터치 → 줄과 예상 시간이 함께 보이고, ③ 도착지가 자동으로 채워진다
    const destBtn = within(map).getByRole('button', { name: /서부시외버스터미널\(사상역\)/ })
    expect(destBtn).toHaveTextContent('31정거장')
    expect(destBtn).toHaveTextContent('약 49분')
    fireEvent.click(destBtn)

    expect((within(dialog).getByPlaceholderText('양산') as HTMLInputElement).value).toBe('서부시외버스터미널(사상역)')
    expect((within(dialog).getByPlaceholderText('514170000') as HTMLInputElement).value).toBe('514170000')
    const picked = within(dialog).getByText(/도착 정류장: 서부시외버스터미널\(사상역\)/)
    expect(picked).toHaveTextContent('정류소 15290')
    expect(picked).toHaveTextContent('출발에서 31정거장')
    expect(picked).toHaveTextContent('예상 약 49분')
    expect(within(map).getByRole('status')).toHaveTextContent('도착지로 설정')

    // 접기 버튼으로 노선도를 닫고 저장하면 루트에 도착 정류장이 저장된다
    fireEvent.click(within(map).getByRole('button', { name: '노선도 접기' }))
    expect(within(dialog).queryByTestId('route-map')).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.routes) ?? '[]')
      expect(saved).toHaveLength(2)
      expect(saved[1]).toMatchObject({
        busStopName: '영도구청',
        busStopId: '170990201',
        arsNo: '04073',
        busNo: '8',
        lineId: '5200008000',
        transferMode: 'none',
        destStopName: '서부시외버스터미널(사상역)',
        destStopId: '514170000',
        destStopArsNo: '15290',
        destination: '서부시외버스터미널(사상역)',
      })
    })
  })

  it('버스 환승 모드에서는 첫 버스 노선도의 정류장이 환승 정류장으로, 두 번째 버스 노선도의 정류장이 도착지로 채워진다', async () => {
    mockRouteMap()
    render(<App />)
    await screen.findByTestId('arrival-time')

    fireEvent.click(screen.getByRole('button', { name: '내 루트 관리' }))
    const dialog = await screen.findByRole('dialog', { name: '내 루트 관리' })
    fireEvent.click(within(dialog).getByRole('button', { name: /새 루트 추가/ }))

    fireEvent.change(within(dialog).getByLabelText('출발 정류장 검색'), { target: { value: '영도' } })
    const originOptions = await within(dialog).findAllByText('영도구청', { selector: 'strong' })
    const opt04073 = originOptions.find((el) => el.closest('.search-item')?.textContent?.includes('04073')) as HTMLElement
    fireEvent.click(opt04073)
    fireEvent.click(await within(dialog).findByRole('button', { name: /^8번/ }))
    const map = await within(dialog).findByTestId('route-map')
    await within(map).findByText('코레일사상역 방면')

    // 환승 방식을 버스 환승으로 → 노선도 안내가 "환승 정류장"으로 바뀐다
    fireEvent.click(within(dialog).getByRole('radio', { name: '버스 환승' }))
    expect(within(map).getByText(/환승 정류장으로 설정돼요/)).toBeInTheDocument()
    fireEvent.click(within(map).getByRole('button', { name: /청학주유소/ }))

    expect((within(dialog).getByPlaceholderText('중앙동') as HTMLInputElement).value).toBe('청학주유소')
    expect((within(dialog).getByPlaceholderText('510130000') as HTMLInputElement).value).toBe('171000302')
    expect((within(dialog).getByPlaceholderText('양산') as HTMLInputElement).value).toBe('')
    expect(within(dialog).queryByTestId('route-map')).toBeNull()

    // ② 환승 정류장(청학주유소)을 지나는 버스 칩 → 41번 노선도 → 정류장 터치 → 도착지 자동 채움
    const transferGroup = await within(dialog).findByRole('group', { name: '환승 정류장을 지나는 버스' })
    fireEvent.click(await within(transferGroup).findByRole('button', { name: /^41번/ }))
    const map2 = await within(dialog).findByTestId('route-map')
    expect(within(map2).getByText('41번 노선도')).toBeInTheDocument()
    expect(await within(map2).findByText('중앙역.부산우체국 방면')).toBeInTheDocument()
    fireEvent.click(within(map2).getByRole('button', { name: /중앙역\.부산우체국/ }))

    expect((within(dialog).getByPlaceholderText('양산') as HTMLInputElement).value).toBe('중앙역.부산우체국')
    expect((within(dialog).getByPlaceholderText('514170000') as HTMLInputElement).value).toBe('510130001')
    const picked = within(dialog).getByText(/도착 정류장: 중앙역\.부산우체국/)
    expect(picked).toHaveTextContent('정류소 01712')
    expect(picked).toHaveTextContent('환승 정류장에서 2정거장')
    expect(picked).toHaveTextContent('예상 약 3분')
  })

  it('지하철 환승 모드에서 버스 노선도의 정류장을 누르면 환승 하차 정류장으로 채워진다', async () => {
    mockRouteMap()
    render(<App />)
    await screen.findByTestId('arrival-time')

    fireEvent.click(screen.getByRole('button', { name: '내 루트 관리' }))
    const dialog = await screen.findByRole('dialog', { name: '내 루트 관리' })
    fireEvent.click(within(dialog).getByRole('button', { name: /새 루트 추가/ }))

    fireEvent.change(within(dialog).getByLabelText('출발 정류장 검색'), { target: { value: '영도' } })
    const originOptions = await within(dialog).findAllByText('영도구청', { selector: 'strong' })
    const opt04073 = originOptions.find((el) => el.closest('.search-item')?.textContent?.includes('04073')) as HTMLElement
    fireEvent.click(opt04073)
    fireEvent.click(await within(dialog).findByRole('button', { name: /^8번/ }))
    const map = await within(dialog).findByTestId('route-map')
    await within(map).findByText('코레일사상역 방면')

    fireEvent.click(within(dialog).getByRole('radio', { name: '지하철 환승' }))
    expect(within(map).getByText(/환승 하차 정류장으로 설정돼요/)).toBeInTheDocument()
    fireEvent.click(within(map).getByRole('button', { name: /청학주유소/ }))

    expect((within(dialog).getByPlaceholderText('중앙동') as HTMLInputElement).value).toBe('청학주유소')
    // 지하철 환승의 최종 도착지(양산)는 건드리지 않는다
    expect((within(dialog).getByPlaceholderText('양산') as HTMLInputElement).value).toBe('')
    expect(within(map).getByRole('status')).toHaveTextContent('환승 하차 정류장으로 설정: 청학주유소')
  })
})

/** v1.2.0 노선도 테스트용 — 영도구청 04073 이 회차지(코레일사상역) 앞인 8번 노선 */
const ROUTE_8_STOPS = [
  { order: 12, bstopid: '170990202', arsno: '04074', name: '동삼주공' },
  { order: 13, bstopid: '170990201', arsno: '04073', name: '영도구청' },
  { order: 14, bstopid: '171000302', arsno: '04070', name: '청학주유소' },
  { order: 44, bstopid: '514170000', arsno: '15290', name: '서부시외버스터미널(사상역)' },
  { order: 45, bstopid: '151450001', arsno: '15249', name: '코레일사상역', turnaround: true },
  { order: 46, bstopid: '151450002', arsno: '15073', name: '서부시외버스터미널.사상역' },
]

function mockRouteMap() {
  return mockTransit((url) => {
    if (url.includes('/api/transit/commute')) return jsonResponse(commuteBody)
    if (url.includes('/api/transit/subway/next')) return jsonResponse(nextBody)
    if (url.includes('/api/transit/bus/stops')) {
      return jsonResponse({
        ok: true,
        stops: [
          { bstopid: '170990201', arsno: '04073', name: '영도구청', type: '일반' },
          { bstopid: '170990101', arsno: '04072', name: '영도구청', type: '일반' },
        ],
      })
    }
    if (url.includes('/api/transit/bus/route')) {
      if (url.includes('lineid=5200041000')) {
        return jsonResponse({
          ok: true,
          stops: [
            { order: 1, bstopid: '171000302', arsno: '04070', name: '청학주유소' },
            { order: 2, bstopid: '510130000', arsno: '01711', name: '남포동' },
            { order: 3, bstopid: '510130001', arsno: '01712', name: '중앙역.부산우체국' },
          ],
        })
      }
      return jsonResponse({ ok: true, stops: ROUTE_8_STOPS })
    }
    if (url.includes('/api/transit/bus/arrivals')) {
      if (url.includes('bstopid=171000302')) {
        return jsonResponse({
          ok: true,
          arrivals: [
            { route_no: '41', lineid: '5200041000', min1: 4, station1: 2 },
            { route_no: '8', lineid: '5200008000', min1: 3, station1: 2 },
          ],
        })
      }
      return jsonResponse({
        ok: true,
        arrivals: [
          { route_no: '8', lineid: '5200008000', min1: 5, station1: 4, stop_order: 13 },
          { route_no: '88-1A', lineid: '5200088100', min1: 8, station1: 5, stop_order: 5 },
        ],
      })
    }
    return jsonResponse({ ok: false, error: 'not_found' }, 404)
  })
}

/** v1.1.0 직통 버스 루트 — 영도구청 8번 → 사상 (환승 없음) */
const DEFAULT_DIRECT_ROUTE = {
  id: 'direct-8',
  name: '직통 8번 · 영도구청 → 사상',
  busStopName: '영도구청',
  busStopId: '170990201',
  arsNo: '04073',
  busNo: '8',
  lineId: '5200008000',
  transferMode: 'none' as const,
  transferStopName: '',
  transferStopId: '',
  transferStopArsNo: '',
  walkMinutes: 0,
  subwayStationName: '',
  subwayLine: '1호선',
  scode: '',
  direction: '',
  transferBusNo: '',
  transferBusLineId: '',
  destination: '사상',
  destStopName: '서부시외버스터미널(사상역)',
  destStopId: '514170000',
  destStopArsNo: '15290',
  busRideMinutes: null,
}
