import { useEffect, useMemo, useRef, useState } from 'react'
import type { RouteStop } from '../types'
import { buildRouteMapView, stopsAhead } from '../lib/routeMap'
import { estimateRideMinutes } from '../lib/directPlan'

interface RouteMapProps {
  /** 노선 번호 (예: 88-1A) */
  routeNo: string
  /** 노선 정류장 순서 (/api/transit/bus/route) */
  stops: RouteStop[]
  loading: boolean
  /** 지금 타는 정류장 (출발 정류장 또는 환승 정류장) */
  stopId: string
  arsNo?: string
  /** 정류장을 눌렀을 때 — 이 정류장에서 내린다 */
  onPickStop: (stop: RouteStop) => void
  /** 이미 고른 도착 정류장이면 ✓ 로 표시 */
  pickedStopId?: string
  /** 정류장을 누르면 무슨 일이 일어나는지 */
  pickHint: string
  /** 정류장을 눌러 채운 결과 한 줄 요약 */
  summary?: string | null
  /** 노선 순서를 못 불러왔을 때 보여 줄 안내 */
  message?: string | null
  onCollapse: () => void
}

function minutesLabel(stopsCount: number): string | null {
  const ride = estimateRideMinutes(stopsCount)
  return ride === null ? null : `약 ${Math.round(ride)}분`
}

/**
 * 버스 칩을 누르면 바로 아래 펼쳐지는 노선도(v1.2.0).
 * - 상단: `○○ 방면 · 종점: △△`
 * - 이전 정류장은 접어 두고(펼치면 연하게)
 * - 지금 타는 정류장을 표시한 뒤, 이후 정류장을 수직 타임라인으로 보여 준다
 * - 정류장을 누르면 도착지(또는 환승 정류장)로 자동 입력
 */
export function RouteMap({
  routeNo,
  stops,
  loading,
  stopId,
  arsNo = '',
  onPickStop,
  pickedStopId,
  pickHint,
  summary,
  message,
  onCollapse,
}: RouteMapProps) {
  const [showPast, setShowPast] = useState(false)
  const rootRef = useRef<HTMLElement | null>(null)

  // 노선·정류장이 바뀌면 이전 정류장 펼침은 다시 접는다
  useEffect(() => {
    setShowPast(false)
  }, [routeNo, stopId, stops])

  // 칩을 누르면 노선도가 화면에 들어오도록 부드럽게 스크롤
  useEffect(() => {
    const el = rootRef.current
    if (el && typeof el.scrollIntoView === 'function') {
      try {
        el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      } catch {
        /* jsdom 등 미지원 환경 무시 */
      }
    }
  }, [])

  const view = useMemo(() => buildRouteMapView(stops, stopId, arsNo), [stops, stopId, arsNo])

  return (
    <section className="route-map" aria-label={`${routeNo}번 노선도`} data-testid="route-map" ref={rootRef}>
      <header className="route-map__head">
        <div className="route-map__head-main">
          <strong className="route-map__title">{routeNo}번 노선도</strong>
          {view.direction && (
            <p className="route-map__dir">
              <span className="route-map__dir-badge">{view.direction.label}</span>
              <span className="route-map__terminal">{view.direction.terminalText}</span>
            </p>
          )}
          {view.current && view.upcoming.length === 0 && (
            <p className="route-map__dir">
              <span className="route-map__dir-badge route-map__dir-badge--end">이 정류장이 이 방면의 종점이에요</span>
            </p>
          )}
        </div>
        <button type="button" className="route-map__close" onClick={onCollapse} aria-label="노선도 접기">
          접기
        </button>
      </header>

      {loading ? (
        <p className="search-msg">{routeNo}번 노선 정류장 순서를 불러오는 중…</p>
      ) : stops.length === 0 ? (
        <p className="search-msg">
          {message ?? '이 노선의 정류장 순서를 불러오지 못했어요. 버스를 다시 고르거나 도착 정류장 검색을 이용해 주세요.'}
        </p>
      ) : (
        <>
          <p className="route-map__hint">{pickHint}</p>

          {!view.current && (
            <p className="search-msg">
              이 정류장이 이 노선 정류장 목록에서 확인되지 않았어요. 아래 정류장에서 골라 주세요.
            </p>
          )}

          {view.current && view.past.length > 0 && (
            <div className="route-map__past">
              <button
                type="button"
                className="route-map__past-toggle"
                aria-expanded={showPast}
                onClick={() => setShowPast((v) => !v)}
              >
                {showPast ? `▲ 이전 정류장 ${view.past.length}개 숨기기` : `▼ 이전 정류장 ${view.past.length}개 보기`}
              </button>
              {showPast && (
                <ul className="route-map__past-list">
                  {view.past.map((s, i) => (
                    <li key={`past-${i}-${s.id || s.arsNo}-${s.order ?? ''}`} className="route-map__past-item">
                      <span className="route-map__past-order">{s.order ?? '·'}</span>
                      <span className="route-map__past-name">{s.name}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <ol className="route-map__stops">
            {view.current && (
              <li className="route-map__item route-map__item--current" aria-current="true">
                <span className="route-map__order route-map__order--current">{view.current.order ?? '●'}</span>
                <span className="route-map__current">
                  <span className="route-map__main">
                    <strong className="route-map__name">{view.current.name}</strong>
                    <small className="route-map__sub">
                      지금 타는 정류장{view.current.arsNo ? ` · 정류소 ${view.current.arsNo}` : ''}
                    </small>
                  </span>
                  <span className="route-map__badge">현재 위치</span>
                </span>
              </li>
            )}

            {(view.current ? view.upcoming : stops).map((s, i) => {
              const stopIndex = view.current ? view.currentIndex + 1 + i : i
              const ahead = view.current ? stopsAhead(stops, view.currentIndex, stopIndex) : null
              const ride = ahead !== null ? minutesLabel(ahead) : null
              const picked = !!pickedStopId && pickedStopId === s.id
              const isEnd = view.current ? i === view.upcoming.length - 1 : false
              return (
                <li key={`${stopIndex}-${s.id || s.arsNo}-${s.name}`} className="route-map__item">
                  <button
                    type="button"
                    className={`route-map__stop ${picked ? 'is-picked' : ''}`}
                    aria-pressed={picked}
                    onClick={() => onPickStop(s)}
                  >
                    <span className="route-map__order">{s.order ?? stopIndex + 1}</span>
                    <span className="route-map__main">
                      <strong className="route-map__name">{s.name}</strong>
                      <small className="route-map__sub">
                        {picked ? '✓ 선택됨 · ' : ''}
                        {s.arsNo ? `정류소 ${s.arsNo}` : '정류소 번호 없음'}
                        {isEnd ? ' · 종점' : ''}
                      </small>
                    </span>
                    {ahead !== null && (
                      <span className="route-map__eta">
                        <strong>{ahead}정거장</strong>
                        {ride && <small>{ride}</small>}
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ol>

          {summary && (
            <p className="route-map__summary" role="status">
              {summary}
            </p>
          )}
        </>
      )}
    </section>
  )
}
