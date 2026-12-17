import type { TransitApiError } from '../types'

interface StatusBannerProps {
  error: TransitApiError | null
  loading: boolean
  hasData: boolean
  refreshing: boolean
  onRetry: () => void
}

function describe(error: TransitApiError): { title: string; body: string; code: string } {
  switch (error.kind) {
    case 'missing_api_key':
      return {
        title: '실시간 정보를 아직 불러올 수 없어요',
        body: '서버에 공공데이터포털 API 키가 아직 설정되지 않았습니다. 키가 등록되면 자동으로 표시됩니다. 가짜 도착 시간은 보여 드리지 않아요.',
        code: 'missing_api_key',
      }
    case 'not_found':
      return {
        title: '실시간 교통 서버가 아직 준비 중이에요',
        body: '교통 API 주소를 찾지 못했습니다(404). 서버가 열리면 자동으로 표시됩니다.',
        code: 'HTTP 404',
      }
    case 'network':
      return {
        title: '네트워크에 연결할 수 없어요',
        body: '인터넷 연결을 확인한 뒤 다시 시도해 주세요.',
        code: 'network',
      }
    case 'unavailable':
      return {
        title: '지금은 실시간 정보를 받을 수 없어요',
        body: error.message || '교통 서버가 일시적으로 응답하지 않습니다. 잠시 후 다시 시도해 주세요.',
        code: error.detail ?? '503',
      }
    case 'parse':
      return {
        title: '응답을 알아볼 수 없어요',
        body: '교통 서버 응답 형식이 예상과 달랐습니다. 잠시 후 다시 시도해 주세요.',
        code: 'parse error',
      }
    case 'http':
      return {
        title: '교통 서버가 오류를 반환했어요',
        body: error.message || '잠시 후 다시 시도해 주세요.',
        code: error.status ? `HTTP ${error.status}` : 'error',
      }
    default:
      return {
        title: '실시간 정보를 불러오지 못했어요',
        body: '잠시 후 다시 시도해 주세요.',
        code: 'error',
      }
  }
}

export function StatusBanner({ error, loading, hasData, refreshing, onRetry }: StatusBannerProps) {
  if (loading && !hasData && !error) {
    return (
      <div className="banner banner--loading" role="status" aria-live="polite">
        <span className="spinner" aria-hidden="true" />
        <div className="banner__text">
          <strong>실시간 정보를 불러오는 중…</strong>
          <span>버스 도착과 지하철 시각을 확인하고 있어요.</span>
        </div>
      </div>
    )
  }

  if (!error) return null

  const { title, body, code } = describe(error)
  return (
    <div className="banner banner--error" role="alert">
      <div className="banner__icon" aria-hidden="true">
        !
      </div>
      <div className="banner__body">
        <strong className="banner__title">{title}</strong>
        <p className="banner__desc">{body}</p>
        <div className="banner__foot">
          <code className="banner__code">{code}</code>
          {hasData && <span className="banner__stale">아래는 마지막으로 받은 정보예요.</span>}
        </div>
        <button type="button" className="btn btn--retry" onClick={onRetry} disabled={refreshing}>
          {refreshing ? '다시 시도 중…' : '↻ 다시 시도'}
        </button>
      </div>
    </div>
  )
}
