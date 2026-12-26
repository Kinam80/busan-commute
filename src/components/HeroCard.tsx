import type { CommuteData, CommuteRoute, NotificationSettings, TransitApiError } from '../types'
import type { PermissionState } from '../lib/notify'
import { formatKstHHMMSS, minutesText, normalizeClockValue, stationsText } from '../lib/time'
import { routeTransferMode } from '../lib/routes'

interface HeroCardProps {
  route: CommuteRoute
  data: CommuteData | null
  error: TransitApiError | null
  refreshing: boolean
  lastUpdated: Date | null
  onRefresh: () => void
  settings: NotificationSettings
  onToggle: (key: keyof NotificationSettings, value: boolean) => void
  permission: PermissionState
}

export function HeroCard({
  route,
  data,
  error,
  refreshing,
  lastUpdated,
  onRefresh,
  settings,
  onToggle,
  permission,
}: HeroCardProps) {
  const bus = data?.bus.arrivals[0] ?? null
  const train = data?.subway.trains[0] ?? null
  const mode = routeTransferMode(route)
  const transferBusFirst = data?.transferBus?.arrivals[0] ?? null

  const arrivalClock = normalizeClockValue(data?.plan.arriveAt)
  const totalMinutes = data?.plan.totalMinutes ?? null
  const walkMinutes = data?.plan.transferWalkMinutes ?? route.walkMinutes

  const busAvailable = Boolean(data)
  const trainAvailable = Boolean(data)

  const destText =
    mode === 'subway'
      ? `${route.destination} · 총 ${totalMinutes !== null ? `${totalMinutes}분` : '—'} · 환승 도보 ${walkMinutes}분`
      : mode === 'bus'
        ? `${route.destination} · 총 ${totalMinutes !== null ? `${Math.round(totalMinutes)}분` : '—'} · 버스 환승 ${walkMinutes}분`
        : `${route.destination} · 총 ${totalMinutes !== null ? `${Math.round(totalMinutes)}분` : '—'} · 환승 없음`

  const directBasis = (() => {
    if (!data) return '도착 정보 없음'
    if (totalMinutes === null || !data.plan.busRideSource || data.plan.busRideSource === 'none') return '소요시간 정보 없음'
    if (data.plan.busRideSource === 'given') return `입력한 소요 ${Math.round(data.plan.busRideMinutes ?? 0)}분 기준`
    return `정거장 ${data.plan.busStops ?? '—'}개 기준 어림`
  })()

  return (
    <section className="hero" aria-label="지금 나가면 도착 정보">
      <div className="hero__top">
        <span className={`hero__live ${data && !error ? 'is-live' : ''}`}>
          <span className="hero__dot" aria-hidden="true" />
          {data && !error ? '실시간' : '대기'}
        </span>
        <span className="hero__route-name">{route.name}</span>
      </div>

      <div className="hero__arrival">
        <div className="hero__arrival-label">지금 나가면 도착 예정</div>
        <div className="hero__time-row">
          <span className="hero__time" data-testid="arrival-time">
            {arrivalClock ?? '—:—'}
          </span>
          <span className="hero__time-unit">도착</span>
          {mode !== 'subway' && (
            <span className="tag tag--estimate" data-testid="estimate-tag" title="실시간 도착정보와 소요 시간으로 계산한 예상 시각이에요">
              예상
            </span>
          )}
        </div>
        <div className="hero__dest">{destText}</div>
      </div>

      <div className="hero__stats">
        <div className="stat">
          <div className="stat__label">
            <span className="stat__badge stat__badge--bus">버스</span>
            {route.busNo}번 · {route.busStopName}
          </div>
          <div className="stat__value" data-testid="bus-minutes">
            {busAvailable ? minutesText(bus?.min1 ?? null) : '—'}
          </div>
          <div className="stat__sub" data-testid="bus-stations">
            {busAvailable ? `남은 ${stationsText(bus?.station1 ?? null)}` : '도착 정보 없음'}
            {bus?.lowFloor1 && <span className="tag tag--low">저상</span>}
          </div>
        </div>
        {mode === 'subway' ? (
          <div className="stat">
            <div className="stat__label">
              <span className="stat__badge stat__badge--subway">지하철</span>
              {route.subwayLine} {route.subwayStationName} · {route.direction}
            </div>
            <div className="stat__value" data-testid="subway-minutes">
              {trainAvailable ? minutesText(train?.minutesUntil ?? null) : '—'}
            </div>
            <div className="stat__sub" data-testid="subway-time">
              {trainAvailable
                ? [train?.time ? `${train.time} 출발` : null, train?.minutesUntil === null || train?.minutesUntil === undefined ? '시각표 대기' : null, destinationLabel(train?.destination, route.direction)].filter(Boolean).join(' · ')
                : '다음 열차 정보 없음'}
            </div>
          </div>
        ) : mode === 'bus' ? (
          <div className="stat">
            <div className="stat__label">
              <span className="stat__badge stat__badge--subway">환승</span>
              {route.transferBusNo}번 · {route.transferStopName}
            </div>
            <div className="stat__value" data-testid="transfer-bus-minutes">
              {data ? minutesText(transferBusFirst?.min1 ?? null) : '—'}
            </div>
            <div className="stat__sub" data-testid="transfer-bus-stations">
              {data
                ? transferBusFirst
                  ? `남은 ${stationsText(transferBusFirst.station1 ?? null)}`
                  : '환승 버스 도착 정보 없음'
                : '도착 정보 없음'}
            </div>
          </div>
        ) : (
          <div className="stat">
            <div className="stat__label">
              <span className="stat__badge stat__badge--bus">직통</span>
              {route.busNo}번 → {route.destination}
            </div>
            <div className="stat__value" data-testid="direct-minutes">
              {totalMinutes !== null ? `${Math.round(totalMinutes)}분` : '—'}
            </div>
            <div className="stat__sub" data-testid="direct-basis">
              {directBasis}
            </div>
          </div>
        )}
      </div>

      {data?.notes && data.notes.length > 0 && (mode !== 'subway' || totalMinutes === null) && (
        <ul className="hero__notes" data-testid="plan-notes">
          {data.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}

      {error && data && (
        <div className="hero__stale" role="status">
          새로고침에 실패해 마지막 정보를 보여 주고 있어요.
        </div>
      )}

      <div className="hero__foot">
        <button
          type="button"
          className="btn btn--refresh"
          onClick={onRefresh}
          disabled={refreshing}
          aria-label="수동 새로고침"
        >
          <span className={refreshing ? 'spin' : 'refresh-icon'} aria-hidden="true">
            ↻
          </span>
          {refreshing ? '새로고침 중…' : '지금 새로고침'}
        </button>
        <div className="hero__updated">
          <span>마지막 업데이트</span>
          <strong data-testid="last-updated">{lastUpdated ? formatKstHHMMSS(lastUpdated) : '—'}</strong>
        </div>
      </div>

      <div className="hero__notify">
        <div className="hero__notify-head">
          <span className="hero__notify-title">🔔 알림</span>
          <span className="hero__notify-note">화면이 열려 있을 때 알려드려요</span>
        </div>
        <label className="toggle" htmlFor="notify-5min">
          <span className="toggle__text">
            <span className="toggle__label">버스 5분 전 알림</span>
            <span className="toggle__desc">{route.busNo}번 버스가 5분 이내로 오면 알려줘요</span>
          </span>
          <span className={`toggle__switch ${settings.notify5Min ? 'is-on' : ''}`}>
            <input
              id="notify-5min"
              type="checkbox"
              role="switch"
              aria-checked={settings.notify5Min}
              checked={settings.notify5Min}
              onChange={(e) => onToggle('notify5Min', e.target.checked)}
            />
            <span className="toggle__knob" aria-hidden="true" />
          </span>
        </label>
        <label className="toggle" htmlFor="notify-3stops">
          <span className="toggle__text">
            <span className="toggle__label">3정거장 전 알림</span>
            <span className="toggle__desc">버스가 3정거장 내로 들어오면 알려줘요</span>
          </span>
          <span className={`toggle__switch ${settings.notify3Stops ? 'is-on' : ''}`}>
            <input
              id="notify-3stops"
              type="checkbox"
              role="switch"
              aria-checked={settings.notify3Stops}
              checked={settings.notify3Stops}
              onChange={(e) => onToggle('notify3Stops', e.target.checked)}
            />
            <span className="toggle__knob" aria-hidden="true" />
          </span>
        </label>
        <div className="hero__notify-foot">
          <label className="toggle toggle--mini" htmlFor="notify-sound">
            <span className="toggle__text">
              <span className="toggle__label">비프 소리</span>
            </span>
            <span className={`toggle__switch ${settings.sound ? 'is-on' : ''}`}>
              <input
                id="notify-sound"
                type="checkbox"
                role="switch"
                aria-checked={settings.sound}
                checked={settings.sound}
                onChange={(e) => onToggle('sound', e.target.checked)}
              />
              <span className="toggle__knob" aria-hidden="true" />
            </span>
          </label>
          {settings.notify5Min || settings.notify3Stops ? (
            <span className="hero__perm">
              {permission === 'granted'
                ? '브라우저 알림 권한 허용됨'
                : permission === 'denied'
                  ? '알림 권한이 막혀 있어 소리·배너로 알려드려요'
                  : permission === 'unsupported'
                    ? '이 브라우저는 알림 미지원 · 소리·배너로 알려드려요'
                    : '알림 권한을 허용하면 휴대폰 알림으로도 받아요'}
            </span>
          ) : null}
        </div>
      </div>
    </section>
  )
}

function destinationLabel(destination: string | null | undefined, fallback: string): string | null {
  if (destination) return destination
  return fallback ? fallback : null
}
