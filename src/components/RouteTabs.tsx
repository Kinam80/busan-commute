import type { CommuteRoute } from '../types'

interface RouteTabsProps {
  routes: CommuteRoute[]
  activeId: string
  onSelect: (id: string) => void
  onManage: () => void
}

export function RouteTabs({ routes, activeId, onSelect, onManage }: RouteTabsProps) {
  return (
    <nav className="tabs" aria-label="내 출퇴근 루트">
      <div className="tabs__scroll">
        {routes.map((r) => {
          const active = r.id === activeId
          return (
            <button
              key={r.id}
              type="button"
              className={`tab ${active ? 'is-active' : ''}`}
              aria-pressed={active}
              onClick={() => onSelect(r.id)}
              title={r.name}
            >
              <span className="tab__dot" aria-hidden="true" />
              {r.name}
            </button>
          )
        })}
      </div>
      <button type="button" className="tabs__manage" onClick={onManage} aria-label="내 루트 관리">
        ⚙︎ 루트 관리
      </button>
    </nav>
  )
}
