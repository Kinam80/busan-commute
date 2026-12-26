import { useCallback, useEffect, useRef, useState } from 'react'
import type { CommuteData, CommuteRoute, TransitApiError } from '../types'
import { TransitApiError as TransitError } from '../types'
import { fetchCommute } from './api'

export interface CommuteState {
  data: CommuteData | null
  error: TransitApiError | null
  loading: boolean
  refreshing: boolean
  lastUpdated: Date | null
}

const AUTO_REFRESH_MS = 20000

function toTransitError(err: unknown): TransitApiError {
  if (err instanceof TransitError) return err
  return new TransitError('unknown', '실시간 정보를 불러오지 못했습니다.')
}

export function useCommute(route: CommuteRoute | null) {
  const [state, setState] = useState<CommuteState>({
    data: null,
    error: null,
    loading: true,
    refreshing: false,
    lastUpdated: null,
  })

  const routeRef = useRef(route)
  routeRef.current = route
  const reqIdRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)

  const routeKey = route
    ? [
        route.id,
        route.transferMode,
        route.busStopId,
        route.arsNo,
        route.lineId,
        route.busNo,
        route.transferStopId,
        route.transferStopArsNo,
        route.transferBusNo,
        route.transferBusLineId,
        route.walkMinutes,
        route.scode,
        route.direction,
        route.destination,
        route.destStopId,
        route.busRideMinutes,
      ].join('|')
    : ''

  const run = useCallback(async (mode: 'initial' | 'refresh' | 'silent') => {
    const current = routeRef.current
    if (!current) return
    const reqId = ++reqIdRef.current
    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl

    setState((prev) => ({
      ...prev,
      loading: mode === 'initial' ? true : prev.loading,
      refreshing: mode === 'refresh' ? true : prev.refreshing,
    }))

    try {
      const data = await fetchCommute(current, ctrl.signal)
      if (reqId !== reqIdRef.current) return
      setState({
        data,
        error: null,
        loading: false,
        refreshing: false,
        lastUpdated: new Date(),
      })
    } catch (err) {
      if (reqId !== reqIdRef.current) return
      if (err instanceof DOMException && err.name === 'AbortError') return
      setState((prev) => ({
        ...prev,
        error: toTransitError(err),
        loading: false,
        refreshing: false,
      }))
    }
  }, [])

  useEffect(() => {
    if (!route) return
    setState({ data: null, error: null, loading: true, refreshing: false, lastUpdated: null })
    void run('initial')

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void run('silent')
    }, AUTO_REFRESH_MS)

    const onVisibility = () => {
      if (document.visibilityState === 'visible') void run('silent')
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      abortRef.current?.abort()
    }
    // routeKey 가 바뀔 때만 다시 시작한다 (run 은 안정된 함수)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey, run])

  const refresh = useCallback(() => {
    void run('refresh')
  }, [run])

  return { ...state, refresh }
}
