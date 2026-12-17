import { useEffect, useState } from 'react'
import type { CommuteRoute, StopSearchResult } from '../types'
import { TransitApiError } from '../types'
import { createEmptyRoute, validateRouteDraft } from '../lib/routes'
import { fetchStops } from '../lib/api'

interface RouteSheetProps {
  open: boolean
  routes: CommuteRoute[]
  activeId: string
  onClose: () => void
  onSave: (route: CommuteRoute, isNew: boolean) => void
  onDelete: (id: string) => void
  onSelect: (id: string) => void
}

type View = { mode: 'list' } | { mode: 'edit'; draft: CommuteRoute; isNew: boolean }

export function RouteSheet({ open, routes, activeId, onClose, onSave, onDelete, onSelect }: RouteSheetProps) {
  const [view, setView] = useState<View>({ mode: 'list' })
  const [errors, setErrors] = useState<string[]>([])
  const [armedDeleteId, setArmedDeleteId] = useState<string | null>(null)

  const [searchQuery, setSearchQuery] = useState('')
  const [results, setResults] = useState<StopSearchResult[]>([])
  const [searching, setSearching] = useState(false)
  const [searchMessage, setSearchMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setView({ mode: 'list' })
    setErrors([])
    setArmedDeleteId(null)
    setSearchQuery('')
    setResults([])
    setSearchMessage(null)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  // 정류장 검색 (입력 350ms 디바운스)
  const editing = view.mode === 'edit'
  useEffect(() => {
    if (!open || !editing) return
    const q = searchQuery.trim()
    if (q.length < 2) {
      setResults([])
      setSearching(false)
      setSearchMessage(null)
      return
    }
    const ctrl = new AbortController()
    setSearching(true)
    setSearchMessage(null)
    const timer = window.setTimeout(async () => {
      try {
        const stops = await fetchStops(q, ctrl.signal)
        setResults(stops)
        setSearching(false)
        if (stops.length === 0) setSearchMessage('검색 결과가 없어요. 정류장 이름과 ID를 직접 입력할 수 있어요.')
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setResults([])
        setSearching(false)
        if (err instanceof TransitApiError && err.kind === 'missing_api_key') {
          setSearchMessage('정류장 검색 서버(API 키)가 준비 중이에요. 정류장 이름과 ID·arsno 를 직접 입력할 수 있어요.')
        } else {
          setSearchMessage('정류장 검색에 실패했어요. 정류장 이름과 ID를 직접 입력할 수 있어요.')
        }
      }
    }, 350)
    return () => {
      window.clearTimeout(timer)
      ctrl.abort()
    }
  }, [open, editing, searchQuery])

  if (!open) return null

  const startAdd = () => {
    setErrors([])
    setSearchQuery('')
    setResults([])
    setSearchMessage(null)
    setView({ mode: 'edit', draft: createEmptyRoute(), isNew: true })
  }

  const startEdit = (route: CommuteRoute) => {
    setErrors([])
    setSearchQuery('')
    setResults([])
    setSearchMessage(null)
    setView({ mode: 'edit', draft: { ...route }, isNew: false })
  }

  const patch = (partial: Partial<CommuteRoute>) => {
    setView((prev) => (prev.mode === 'edit' ? { ...prev, draft: { ...prev.draft, ...partial } } : prev))
  }

  const handleSave = () => {
    if (view.mode !== 'edit') return
    const draft: CommuteRoute = {
      ...view.draft,
      walkMinutes: Number(view.draft.walkMinutes),
    }
    const found = validateRouteDraft(draft)
    if (found.length) {
      setErrors(found)
      return
    }
    const cleaned: CommuteRoute = {
      ...draft,
      name: draft.name.trim() || `${draft.busStopName} → ${draft.destination}`,
      busStopName: draft.busStopName.trim(),
      busNo: draft.busNo.trim(),
      subwayStationName: draft.subwayStationName.trim(),
      destination: draft.destination.trim(),
      direction: draft.direction.trim(),
      transferStopName: draft.transferStopName.trim(),
      subwayLine: draft.subwayLine.trim() || '1호선',
      walkMinutes: Math.max(0, Math.round(draft.walkMinutes)),
    }
    onSave(cleaned, view.isNew)
    setErrors([])
    setView({ mode: 'list' })
  }

  const pickStop = (stop: StopSearchResult) => {
    patch({
      busStopName: stop.name,
      busStopId: stop.id,
      arsNo: stop.arsNo,
    })
    setSearchQuery('')
    setResults([])
    setSearchMessage(`'${stop.name}' 정류장을 선택했어요.${stop.arsNo ? ` (arsno ${stop.arsNo})` : ''}`)
  }

  return (
    <div className="sheet-overlay" onClick={onClose}>
      <section
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label="내 루트 관리"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="sheet__head">
          <div>
            <h2>{view.mode === 'list' ? '내 루트 관리' : view.isNew ? '새 루트 추가' : '루트 수정'}</h2>
            <p>{view.mode === 'list' ? '출퇴근 루트를 탭으로 바꿔 쓸 수 있어요.' : '출발 정류장부터 최종 도착지까지 입력하세요.'}</p>
          </div>
          <button type="button" className="sheet__close" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </header>

        <div className="sheet__body">
          {view.mode === 'list' ? (
            <>
              <ul className="route-list">
                {routes.map((r) => {
                  const active = r.id === activeId
                  return (
                    <li key={r.id} className={`route-item ${active ? 'is-active' : ''}`}>
                      <div className="route-item__main">
                        <div className="route-item__name">
                          {r.name}
                          {active && <span className="tag tag--active">사용 중</span>}
                        </div>
                        <div className="route-item__summary">
                          {r.busStopName} {r.busNo} → {r.transferStopName || '환승'} 도보 {r.walkMinutes}분 → {r.subwayLine}{' '}
                          {r.subwayStationName} → {r.destination}
                        </div>
                      </div>
                      <div className="route-item__actions">
                        {!active && (
                          <button type="button" className="btn btn--ghost btn--sm" onClick={() => onSelect(r.id)}>
                            선택
                          </button>
                        )}
                        <button type="button" className="btn btn--ghost btn--sm" onClick={() => startEdit(r)}>
                          수정
                        </button>
                        {armedDeleteId === r.id ? (
                          <>
                            <button
                              type="button"
                              className="btn btn--danger btn--sm"
                              onClick={() => {
                                onDelete(r.id)
                                setArmedDeleteId(null)
                              }}
                            >
                              정말 삭제
                            </button>
                            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setArmedDeleteId(null)}>
                              취소
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm"
                            onClick={() => setArmedDeleteId(r.id)}
                            disabled={routes.length <= 1}
                            title={routes.length <= 1 ? '루트가 하나뿐이면 삭제할 수 없어요' : '루트 삭제'}
                          >
                            삭제
                          </button>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
              <button type="button" className="btn btn--primary btn--block" onClick={startAdd}>
                ＋ 새 루트 추가
              </button>
              <p className="sheet__hint">저장한 루트는 이 기기(브라우저)에만 저장돼요.</p>
            </>
          ) : (
            <form
              className="route-form"
              onSubmit={(e) => {
                e.preventDefault()
                handleSave()
              }}
            >
              <label className="field">
                <span className="field__label">루트 이름</span>
                <input
                  type="text"
                  value={view.draft.name}
                  onChange={(e) => patch({ name: e.target.value })}
                  placeholder="예: 출근 · 영도구청 → 양산"
                />
              </label>

              <div className="field">
                <span className="field__label">출발 정류장 검색</span>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="정류장 이름 입력 (예: 영도구청)"
                  aria-label="출발 정류장 검색"
                />
                <div className="search-results" aria-live="polite">
                  {searching && <p className="search-msg">정류장을 찾는 중…</p>}
                  {searchMessage && <p className="search-msg">{searchMessage}</p>}
                  {results.length > 0 && (
                    <ul className="search-list">
                      {results.slice(0, 8).map((s) => (
                        <li key={`${s.id}-${s.name}-${s.arsNo}`}>
                          <button type="button" className="search-item" onClick={() => pickStop(s)}>
                            <strong>{s.name}</strong>
                            <span>
                              ID {s.id || '—'}
                              {s.arsNo ? ` · arsno ${s.arsNo}` : ''}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div className="field-grid">
                <label className="field">
                  <span className="field__label">출발 정류장 이름 *</span>
                  <input
                    type="text"
                    value={view.draft.busStopName}
                    onChange={(e) => patch({ busStopName: e.target.value })}
                    placeholder="영도구청"
                  />
                </label>
                <label className="field">
                  <span className="field__label">버스 노선 번호 *</span>
                  <input
                    type="text"
                    value={view.draft.busNo}
                    onChange={(e) => patch({ busNo: e.target.value })}
                    placeholder="88-1"
                  />
                </label>
              </div>

              <div className="field-grid">
                <label className="field">
                  <span className="field__label">정류장 ID (bstopid)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={view.draft.busStopId}
                    onChange={(e) => patch({ busStopId: e.target.value })}
                    placeholder="170990201"
                  />
                </label>
                <label className="field">
                  <span className="field__label">정류소 번호 (arsno)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={view.draft.arsNo}
                    onChange={(e) => patch({ arsNo: e.target.value })}
                    placeholder="04073"
                  />
                </label>
              </div>

              <div className="field-grid">
                <label className="field">
                  <span className="field__label">환승 하차 정류장</span>
                  <input
                    type="text"
                    value={view.draft.transferStopName}
                    onChange={(e) => patch({ transferStopName: e.target.value })}
                    placeholder="중앙동"
                  />
                </label>
                <label className="field">
                  <span className="field__label">환승 도보 시간(분)</span>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    inputMode="numeric"
                    value={Number.isFinite(view.draft.walkMinutes) ? view.draft.walkMinutes : 0}
                    onChange={(e) => patch({ walkMinutes: e.target.value === '' ? 0 : Number(e.target.value) })}
                    placeholder="3"
                  />
                </label>
              </div>

              <div className="field-grid">
                <label className="field">
                  <span className="field__label">환승 지하철역 *</span>
                  <input
                    type="text"
                    value={view.draft.subwayStationName}
                    onChange={(e) => patch({ subwayStationName: e.target.value })}
                    placeholder="중앙역"
                  />
                </label>
                <label className="field">
                  <span className="field__label">지하철 노선</span>
                  <input
                    type="text"
                    value={view.draft.subwayLine}
                    onChange={(e) => patch({ subwayLine: e.target.value })}
                    placeholder="1호선"
                  />
                </label>
              </div>

              <div className="field-grid">
                <label className="field">
                  <span className="field__label">방면</span>
                  <input
                    type="text"
                    value={view.draft.direction}
                    onChange={(e) => patch({ direction: e.target.value })}
                    placeholder="양산·노포 방면"
                  />
                </label>
                <label className="field">
                  <span className="field__label">최종 도착지 *</span>
                  <input
                    type="text"
                    value={view.draft.destination}
                    onChange={(e) => patch({ destination: e.target.value })}
                    placeholder="양산"
                  />
                </label>
              </div>

              <div className="field-grid">
                <label className="field">
                  <span className="field__label">지하철 역 코드 (scode)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={view.draft.scode}
                    onChange={(e) => patch({ scode: e.target.value })}
                    placeholder="113"
                  />
                </label>
                <label className="field">
                  <span className="field__label">노선 ID (lineid)</span>
                  <input
                    type="text"
                    value={view.draft.lineId}
                    onChange={(e) => patch({ lineId: e.target.value })}
                    placeholder="5200088100"
                  />
                </label>
              </div>

              {errors.length > 0 && (
                <ul className="form-errors" role="alert">
                  {errors.map((msg) => (
                    <li key={msg}>{msg}</li>
                  ))}
                </ul>
              )}

              <div className="sheet__actions">
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => {
                    setErrors([])
                    setView({ mode: 'list' })
                  }}
                >
                  취소
                </button>
                <button type="submit" className="btn btn--primary">
                  저장
                </button>
              </div>
            </form>
          )}
        </div>
      </section>
    </div>
  )
}
