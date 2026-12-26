import type { CommuteData, CommuteRoute } from '../types'
import { minutesText, stationsText } from '../lib/time'

interface SectionProps {
  route: CommuteRoute
  data: CommuteData | null
}

/** 버스 도착 상세 카드 */
export function BusCard({ route, data }: SectionProps) {
  const arrivals = data?.bus.arrivals ?? []
  const first = arrivals[0] ?? null
  // 백엔드는 한 노선 항목에 첫 차(min1)와 다음 차(min2)를 함께 준다.
  // 그 값이 없고 다른 노선 항목이 더 있으면 그 항목의 첫 차를 다음 차로 보여 준다.
  const second = first
    ? first.min2 !== null
      ? { min: first.min2, station: first.station2, lowFloor: first.lowFloor2, carNo: first.carNo2 }
      : arrivals[1]
        ? { min: arrivals[1].min1, station: arrivals[1].station1, lowFloor: arrivals[1].lowFloor1, carNo: arrivals[1].carNo1 }
        : null
    : null

  return (
    <section className="card" aria-label="버스 도착 정보">
      <header className="card__head">
        <h2 className="card__title">
          <span className="card__emoji" aria-hidden="true">
            🚌
          </span>
          버스 {route.busNo}번
        </h2>
        <span className="card__sub">{route.busStopName} 정류장</span>
      </header>

      {!data ? (
        <p className="card__empty">실시간 버스 도착 정보를 불러오는 중이에요.</p>
      ) : !first ? (
        <p className="card__empty">
          지금은 {route.busNo}번 도착 예정 정보가 없어요. 잠시 후 새로고침해 주세요.
        </p>
      ) : (
        <div className="arrivals">
          <div className="arrival arrival--first">
            <div className="arrival__main">
              <span className="arrival__min">{minutesText(first.min1)}</span>
              <span className="arrival__station">
                {first.station1 !== null ? `${first.station1}정거장 남음` : stationsText(null)}
              </span>
            </div>
            <div className="arrival__tags">
              {first.lowFloor1 && <span className="tag tag--low">저상버스</span>}
              {first.carNo1 && <span className="tag">{first.carNo1}호</span>}
            </div>
          </div>
          {second && (
            <div className="arrival arrival--second">
              <span className="arrival__min-sm">{minutesText(second.min)}</span>
              <span className="arrival__station-sm">{stationsText(second.station)}</span>
              {second.lowFloor && <span className="tag tag--low">저상</span>}
              {second.carNo && <span className="tag">{second.carNo}호</span>}
            </div>
          )}
        </div>
      )}
    </section>
  )
}

/** 환승 도보 카드 */
export function WalkCard({ route, data }: SectionProps) {
  const walkMinutes = data?.plan.transferWalkMinutes ?? route.walkMinutes
  return (
    <section className="card" aria-label="환승 도보 정보">
      <header className="card__head">
        <h2 className="card__title">
          <span className="card__emoji" aria-hidden="true">
            🚶
          </span>
          환승 도보 {walkMinutes}분
        </h2>
        <span className="card__sub">환승 안내</span>
      </header>
      <div className="walk">
        <div className="walk__stop">
          <span className="walk__pin" aria-hidden="true" />
          <div>
            <strong>{route.transferStopName || '환승 하차지'}</strong>
            <span>하차</span>
          </div>
        </div>
        <div className="walk__line" aria-hidden="true">
          <span>도보 {walkMinutes}분</span>
        </div>
        <div className="walk__stop walk__stop--end">
          <span className="walk__pin walk__pin--subway" aria-hidden="true" />
          <div>
            <strong>
              {route.subwayLine} {route.subwayStationName || '환승역'}
            </strong>
            <span>{route.direction || '방면'}</span>
          </div>
        </div>
      </div>
    </section>
  )
}

/** 지하철 다음 열차 카드 */
export function SubwayCard({ route, data }: SectionProps) {
  const trains = data?.subway.trains ?? []
  return (
    <section className="card" aria-label="지하철 다음 열차 정보">
      <header className="card__head">
        <h2 className="card__title">
          <span className="card__emoji" aria-hidden="true">
            🚇
          </span>
          {route.subwayLine} {route.subwayStationName}
        </h2>
        <span className="card__sub">{route.direction}</span>
      </header>

      {!data ? (
        <p className="card__empty">다음 열차 시각을 불러오는 중이에요.</p>
      ) : trains.length === 0 ? (
        <p className="card__empty">오늘 남은 열차 시각표 정보가 없어요.</p>
      ) : (
        <ul className="trains">
          {trains.slice(0, 3).map((t, i) => (
            <li key={`${t.time}-${i}`} className={`train ${i === 0 ? 'train--first' : ''}`}>
              <span className="train__time">{t.time || '—'}</span>
              <span className="train__eta">{minutesText(t.minutesUntil)}</span>
              <span className="train__dest">{t.destination ?? route.direction}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="card__goal">
        <span>최종 도착지</span>
        <strong>
          {route.subwayStationName} → {route.destination}
        </strong>
      </div>
    </section>
  )
}

/** 직통 버스 카드 — 환승 없이 한 노선으로 도착 */
export function DirectBusCard({ route, data }: SectionProps) {
  const plan = data?.plan
  const stops = plan?.busStops ?? null
  const rideMin = plan?.busRideMinutes ?? null
  const source = plan?.busRideSource ?? null
  return (
    <section className="card" aria-label="직통 버스 안내" data-testid="direct-card">
      <header className="card__head">
        <h2 className="card__title">
          <span className="card__emoji" aria-hidden="true">
            🚏
          </span>
          직통 · {route.busNo}번
        </h2>
        <span className="card__sub">환승 없음</span>
      </header>

      <div className="walk walk--wrap">
        <div className="walk__stop">
          <span className="walk__pin" aria-hidden="true" />
          <div>
            <strong>{route.busStopName}</strong>
            <span>승차</span>
          </div>
        </div>
        <div className="walk__line" aria-hidden="true">
          <span>{rideMin !== null ? `약 ${Math.round(rideMin)}분` : '소요 시간 미정'}</span>
        </div>
        <div className="walk__stop walk__stop--end">
          <span className="walk__pin walk__pin--subway" aria-hidden="true" />
          <div>
            <strong>{route.destStopName || route.destination}</strong>
            <span>하차</span>
          </div>
        </div>
      </div>

      {(stops !== null || source !== null) && (
        <div className="card__facts">
          {stops !== null && <span>출발 → 도착 {stops}정거장</span>}
          {source === 'given' && rideMin !== null && <span>입력한 소요 {Math.round(rideMin)}분 기준</span>}
          {source === 'stops' && rideMin !== null && <span>정거장 수 × 평균 95초 어림 약 {Math.round(rideMin)}분</span>}
          {source === 'none' && <span>소요 시간 정보 없음</span>}
        </div>
      )}

      {data?.notes && data.notes.length > 0 && (
        <ul className="card__notes">
          {data.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}

      <div className="card__goal">
        <span>최종 도착지</span>
        <strong>
          {route.busStopName} → {route.destination}
        </strong>
      </div>
    </section>
  )
}

/** 버스 환승 카드 — 환승 정류장에서 갈아타는 두 번째 버스의 실시간 도착 */
export function TransferBusCard({ route, data }: SectionProps) {
  const arrivals = data?.transferBus?.arrivals ?? []
  const first = arrivals[0] ?? null
  const second = first
    ? first.min2 !== null
      ? { min: first.min2, station: first.station2, lowFloor: first.lowFloor2, carNo: first.carNo2 }
      : arrivals[1]
        ? { min: arrivals[1].min1, station: arrivals[1].station1, lowFloor: arrivals[1].lowFloor1, carNo: arrivals[1].carNo1 }
        : null
    : null

  return (
    <section className="card" aria-label="환승 버스 도착 정보" data-testid="transfer-bus-card">
      <header className="card__head">
        <h2 className="card__title">
          <span className="card__emoji" aria-hidden="true">
            🚏
          </span>
          환승 · {route.transferBusNo}번
        </h2>
        <span className="card__sub">{route.transferStopName || '환승 정류장'}</span>
      </header>

      <div className="walk walk--wrap">
        <div className="walk__stop">
          <span className="walk__pin" aria-hidden="true" />
          <div>
            <strong>{route.transferStopName || '환승 하차지'}</strong>
            <span>하차</span>
          </div>
        </div>
        <div className="walk__line" aria-hidden="true">
          <span>도보·대기 {route.walkMinutes}분</span>
        </div>
        <div className="walk__stop walk__stop--end">
          <span className="walk__pin walk__pin--subway" aria-hidden="true" />
          <div>
            <strong>{route.transferBusNo}번</strong>
            <span>환승 승차</span>
          </div>
        </div>
      </div>

      {!data ? (
        <p className="card__empty">환승 버스 도착 정보를 불러오는 중이에요.</p>
      ) : !route.transferStopId ? (
        <p className="card__empty">환승 정류장을 검색에서 고르면 환승 버스의 실시간 도착을 보여 드려요.</p>
      ) : !first ? (
        <p className="card__empty">지금은 환승 정류장({route.transferStopName})의 {route.transferBusNo}번 도착 예정 정보가 없어요.</p>
      ) : (
        <div className="arrivals">
          <div className="arrival arrival--first">
            <div className="arrival__main">
              <span className="arrival__min">{minutesText(first.min1)}</span>
              <span className="arrival__station">
                {first.station1 !== null ? `${first.station1}정거장 남음` : stationsText(null)}
              </span>
            </div>
            <div className="arrival__tags">
              {first.lowFloor1 && <span className="tag tag--low">저상버스</span>}
              {first.carNo1 && <span className="tag">{first.carNo1}호</span>}
            </div>
          </div>
          {second && (
            <div className="arrival arrival--second">
              <span className="arrival__min-sm">{minutesText(second.min)}</span>
              <span className="arrival__station-sm">{stationsText(second.station)}</span>
              {second.lowFloor && <span className="tag tag--low">저상</span>}
              {second.carNo && <span className="tag">{second.carNo}호</span>}
            </div>
          )}
        </div>
      )}

      {data?.notes && data.notes.length > 0 && (
        <ul className="card__notes">
          {data.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}

      <div className="card__goal">
        <span>최종 도착지</span>
        <strong>
          {route.transferStopName} → {route.destination}
        </strong>
      </div>
    </section>
  )
}

