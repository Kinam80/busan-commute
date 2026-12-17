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

const successBody = {
  bus: {
    stop_name: '영도구청',
    line_no: '88-1',
    arrivals: [
      { line_no: '88-1', min1: 3, station1: 4, min2: 12, station2: 9, lowplate1: 1, carno1: '4313' },
      { line_no: '88-1', min1: 12, station1: 9, min2: 21, station2: 15, lowplate1: 0, carno1: '4301' },
    ],
  },
  subway: {
    station_name: '중앙역',
    direction: '양산·노포 방면',
    trains: [
      { time: '08:05', minutes_until: 6, destination: '노포행' },
      { time: '08:13', minutes_until: 14, destination: '노포행' },
    ],
  },
  plan: {
    arrive_at: '08:42',
    total_minutes: 40,
    bus_ride_minutes: 11,
    transfer_walk_minutes: 3,
    subway_ride_minutes: 26,
    subway_board_at: '08:16',
  },
}

describe('App', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('503 missing_api_key 이면 가짜 숫자 없이 솔직한 안내와 재시도를 보여준다', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ error: 'missing_api_key', message: 'DATA_GO_KR_API_KEY is not configured' }, 503),
    )
    vi.stubGlobal('fetch', fetchMock)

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
    const fetchMock = vi.fn(async () => jsonResponse(successBody))
    vi.stubGlobal('fetch', fetchMock)

    render(<App />)

    expect(await screen.findByTestId('arrival-time')).toHaveTextContent('08:42')
    expect(screen.getByTestId('bus-minutes')).toHaveTextContent('3분')
    expect(screen.getByTestId('bus-stations')).toHaveTextContent('남은 4정거장')
    expect(screen.getByTestId('subway-minutes')).toHaveTextContent('6분')
    expect(screen.getByTestId('subway-time')).toHaveTextContent('08:05 출발')

    // 버스 상세 카드
    expect(screen.getByText('21분')).toBeInTheDocument() // 같은 노선 다음 차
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

    // commute 호출 질의에 기본 루트 값이 실린다
    const firstUrl = String((fetchMock.mock.calls[0] as unknown[])[0])
    expect(firstUrl).toContain('https://api.hancum.com/api/transit/commute')
    expect(firstUrl).toContain('bstopid=170990201')
    expect(firstUrl).toContain('lineno=88-1')
    expect(firstUrl).toContain('walk_minutes=3')
    expect(firstUrl).toContain('scode=113')
  })

  it('알림 토글을 켜면 설정이 저장되고, 5분 이내 버스면 앱 배너로 알려준다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(successBody)))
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
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(successBody)))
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
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(successBody)))
    render(<App />)
    await screen.findByTestId('arrival-time')

    fireEvent.click(screen.getByRole('button', { name: '내 루트 관리' }))
    const dialog = await screen.findByRole('dialog', { name: '내 루트 관리' })
    fireEvent.click(within(dialog).getByRole('button', { name: /새 루트 추가/ }))
    fireEvent.click(within(dialog).getByRole('button', { name: '저장' }))

    expect(await within(dialog).findByText('출발 정류장 이름을 입력해 주세요.')).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.routes) ?? 'null')).toBeNull()
  })
})
