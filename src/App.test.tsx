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
    expect(screen.getAllByTestId('version-badge')[0]).toHaveTextContent('v1.0.0')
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
})
