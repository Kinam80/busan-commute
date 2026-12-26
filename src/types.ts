/** 앱 전역에서 쓰는 자료형. */

/** 환승 방식 — none: 버스 직통 / subway: 지하철 환승 / bus: 버스 환승 */
export type TransferMode = 'none' | 'subway' | 'bus'

export interface CommuteRoute {
  id: string
  /** 루트 탭에 보이는 이름 */
  name: string
  /** 출발 정류장 이름 (예: 영도구청) */
  busStopName: string
  /** 부산 BIS 정류장 ID (bstopid / nodeid) */
  busStopId: string
  /** 부산 BIS 정류소 번호 (arsno) */
  arsNo: string
  /** 버스 노선 번호 (예: 88-1) */
  busNo: string
  /** 부산 BIS 노선 ID (lineid) */
  lineId: string
  /** 환승 방식 (없으면 subwayStationName 유무로 판단 — 기존 저장 루트 호환) */
  transferMode: TransferMode
  /** 환승 하차 정류장 이름 (예: 중앙동) */
  transferStopName: string
  /** 환승 정류장 ID (버스 환승) */
  transferStopId: string
  /** 환승 정류장 정류소 번호 (버스 환승) */
  transferStopArsNo: string
  /** 환승 도보(지하철)·도보·대기(버스) 시간(분) */
  walkMinutes: number
  /** 환승 지하철역 이름 (예: 중앙역) */
  subwayStationName: string
  /** 지하철 노선 표시명 (예: 1호선) */
  subwayLine: string
  /** 부산교통공사 역 코드 (scode) */
  scode: string
  /** 방면 표시 (예: 양산·노포 방면) */
  direction: string
  /** 버스 환승: 환승할 버스 노선 번호 (예: 101) */
  transferBusNo: string
  /** 버스 환승: 환승할 버스 노선 ID */
  transferBusLineId: string
  /** 최종 도착지 (예: 양산) */
  destination: string
  /** 도착 정류장 이름 (버스 모드에서 검색/선택) */
  destStopName: string
  /** 도착 정류장 ID (bstopid) — 있으면 정거장 수로 소요 시간을 어림한다 */
  destStopId: string
  /** 도착 정류장 정류소 번호 (arsno) */
  destStopArsNo: string
  /** 버스 소요 시간 직접 입력(분, 선택). 없으면 null */
  busRideMinutes: number | null
}

export interface BusArrival {
  lineNo: string
  min1: number | null
  station1: number | null
  min2: number | null
  station2: number | null
  lowFloor1: boolean
  lowFloor2: boolean
  carNo1: string | null
  carNo2: string | null
  /** 정류장 순번 (bstopidx) — 있으면 정거장 수 계산에 쓴다 */
  stopOrder?: number | null
  /** 노선 ID (lineid) */
  lineId?: string | null
}

export interface TrainArrival {
  /** HH:MM 형식의 열차 시각 (없으면 빈 문자열) */
  time: string
  /** 지금부터 남은 분 */
  minutesUntil: number | null
  /** 행선지 (예: 노포행) */
  destination: string | null
  direction: string | null
}

export interface CommutePlan {
  /** 최종 목적지 도착 예정 시각 (HH:MM 또는 ISO 문자열) */
  arriveAt: string | null
  /** 총 소요 시간(분) */
  totalMinutes: number | null
  /** 버스 탑승~하차까지 걸리는 시간(분) */
  busRideMinutes: number | null
  /** 환승 도보 시간(분) */
  transferWalkMinutes: number | null
  /** 지하철 탑승~도착까지 걸리는 시간(분) */
  subwayRideMinutes: number | null
  /** 버스 탑승(출발) 예정 시각 */
  busBoardAt: string | null
  /** 지하철 탑승 예정 시각 */
  subwayBoardAt: string | null
  /** 지금 출발하면 버스를 놓치지 않고 탈 수 있는지 (백엔드가 주면 사용) */
  feasible: boolean | null
  /** 버스 소요 시간 산정 근거: 입력값(given) / 정거장 수 어림(stops) / 지하철 환승 계획(subway) / 없음(none) */
  busRideSource?: 'given' | 'stops' | 'subway' | 'none' | null
  /** 버스 승차→하차 정거장 수 (노선 정류소 순서로 계산) */
  busStops?: number | null
}

export interface CommuteData {
  fetchedAt: string
  /** 이 데이터를 만든 루트의 환승 방식 */
  mode?: TransferMode
  bus: {
    stopName: string | null
    lineNo: string | null
    arrivals: BusArrival[]
  }
  subway: {
    stationName: string | null
    direction: string | null
    trains: TrainArrival[]
  }
  /** 버스 환승 모드의 두 번째 버스 실시간 도착 */
  transferBus?: {
    stopName: string | null
    lineNo: string | null
    arrivals: BusArrival[]
  }
  /** 계산 근거·주의 문구 (투명하게 화면에 표시) */
  notes?: string[]
  plan: CommutePlan
}

export type TransitErrorKind =
  | 'missing_api_key'
  | 'not_found'
  | 'http'
  | 'network'
  | 'parse'
  | 'unavailable'
  | 'unknown'

export class TransitApiError extends Error {
  kind: TransitErrorKind
  status: number | null
  detail: string | null

  constructor(kind: TransitErrorKind, message: string, status: number | null = null, detail: string | null = null) {
    super(message)
    this.name = 'TransitApiError'
    this.kind = kind
    this.status = status
    this.detail = detail
  }
}

export interface StopSearchResult {
  id: string
  name: string
  arsNo: string
  /** 정류소 유형 (일반·마을 등, 있으면) */
  type?: string
}

/** 정류장을 지나는 버스 노선 (도착정보 응답의 노선 목록) */
export interface StopRoute {
  routeNo: string
  lineId: string
  min1: number | null
  station1: number | null
  stopOrder: number | null
}

/** 노선의 정류소 순서 (/api/transit/bus/route) */
export interface RouteStop {
  order: number | null
  id: string
  name: string
  arsNo: string
  /** 회차지(종점) 여부 — 백엔드 bus_route_stops 의 turnaround(rpoint) */
  turnaround?: boolean
  /** 노선 번호 (예: 88-1) */
  routeNo?: string
}

/** 도시철도 역 검색 결과 (/api/transit/subway/stations) */
export interface SubwayStation {
  scode: string
  name: string
  line: string
}

export interface NotificationSettings {
  /** 버스 5분 전 알림 */
  notify5Min: boolean
  /** 3정거장 전 알림 */
  notify3Stops: boolean
  /** 비프 소리 알림 */
  sound: boolean
}

export const DEFAULT_SETTINGS: NotificationSettings = {
  notify5Min: false,
  notify3Stops: false,
  sound: true,
}
