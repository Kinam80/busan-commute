/** 앱 전역에서 쓰는 자료형. */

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
  /** 환승 하차 정류장 이름 (예: 중앙동) */
  transferStopName: string
  /** 환승 도보 시간(분) */
  walkMinutes: number
  /** 환승 지하철역 이름 (예: 중앙역) */
  subwayStationName: string
  /** 지하철 노선 표시명 (예: 1호선) */
  subwayLine: string
  /** 부산교통공사 역 코드 (scode) */
  scode: string
  /** 방면 표시 (예: 양산·노포 방면) */
  direction: string
  /** 최종 도착지 (예: 양산) */
  destination: string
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
}

export interface CommuteData {
  fetchedAt: string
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
