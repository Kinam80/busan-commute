import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { RouteMap } from './RouteMap'
import type { RouteStop } from '../types'

const STOPS: RouteStop[] = [
  { order: 1, id: 's1', name: '차고지', arsNo: '01001' },
  { order: 2, id: 's2', name: '영도구청', arsNo: '04073' },
  { order: 3, id: 's3', name: '코레일사상역', arsNo: '15249', turnaround: true },
  { order: 4, id: 's4', name: '영도구청', arsNo: '04072' },
  { order: 5, id: 's5', name: '태종대', arsNo: '04192' },
]

function renderMap(overrides: Partial<Parameters<typeof RouteMap>[0]> = {}) {
  const onPickStop = vi.fn()
  const onCollapse = vi.fn()
  render(
    <RouteMap
      routeNo="8"
      stops={STOPS}
      loading={false}
      stopId="s2"
      pickHint="정류장을 누르면 도착지로 자동 입력돼요."
      onPickStop={onPickStop}
      onCollapse={onCollapse}
      {...overrides}
    />,
  )
  return { onPickStop, onCollapse }
}

describe('RouteMap', () => {
  it('불러오는 중이면 안내를 보여 주고 접기 버튼은 항상 있다', () => {
    const { onCollapse } = renderMap({ loading: true })
    expect(screen.getByText('8번 노선 정류장 순서를 불러오는 중…')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '노선도 접기' }))
    expect(onCollapse).toHaveBeenCalledTimes(1)
  })

  it('정류장 순서가 비어 있으면 이유를 알려 준다', () => {
    renderMap({ stops: [], message: '노선 ID를 찾지 못했어요.' })
    expect(screen.getByText('노선 ID를 찾지 못했어요.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /영도구청/ })).toBeNull()
  })

  it('방면·종점을 보여 주고, 정류장을 누르면 onPickStop 이 불린다', () => {
    const { onPickStop } = renderMap()
    expect(screen.getByText('코레일사상역 방면')).toBeInTheDocument()
    expect(screen.getByText('종점: 코레일사상역')).toBeInTheDocument()
    expect(screen.getByText('지금 타는 정류장 · 정류소 04073')).toBeInTheDocument()
    const stop = screen.getByRole('button', { name: /코레일사상역/ })
    expect(stop).toHaveTextContent('약 2분') // 1정거장 × 95초 ≈ 1.6분 → 약 2분
    fireEvent.click(stop)
    expect(onPickStop).toHaveBeenCalledWith(expect.objectContaining({ id: 's3', name: '코레일사상역' }))
  })

  it('이미 고른 도착 정류장은 선택됨으로 표시된다', () => {
    renderMap({ pickedStopId: 's3' })
    const stop = screen.getByRole('button', { name: /코레일사상역/ })
    expect(stop).toHaveAttribute('aria-pressed', 'true')
    expect(stop).toHaveTextContent('선택됨')
  })

  it('현재 위치가 방면의 끝(회차지)이면 종점 안내만 보여 준다', () => {
    renderMap({ stopId: 's3' })
    expect(screen.getByText('이 정류장이 이 방면의 종점이에요')).toBeInTheDocument()
    expect(screen.queryByText(/방면$/)).toBeNull()
  })

  it('현재 정류장이 노선 목록에 없으면 전체 정류장에서 고르게 한다', () => {
    const { onPickStop } = renderMap({ stopId: '없는id' })
    expect(screen.getByText(/노선 정류장 목록에서 확인되지 않았어요/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /태종대/ }))
    expect(onPickStop).toHaveBeenCalledWith(expect.objectContaining({ id: 's5' }))
  })
})
