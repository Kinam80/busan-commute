import { useEffect, useRef } from 'react'

declare global {
  interface Window {
    adsbygoogle?: unknown[]
  }
}

interface AdSlotProps {
  /** AdSense 광고 단위(data-ad-slot). 환경변수 VITE_ADSENSE_SLOT_* 로 주입한다. */
  slot?: string
  variant: 'inline' | 'anchor'
  label?: string
}

/**
 * 고정 높이(min-height) 광고 컨테이너.
 * 광고가 로드되지 않아도 자리를 미리 차지해 CLS(레이아웃 밀림)를 막는다.
 * 버튼과 겹치지 않도록 충분한 여백을 두고 별도 영역에 배치한다.
 */
export function AdSlot({ slot, variant, label = '광고' }: AdSlotProps) {
  const pushed = useRef(false)

  useEffect(() => {
    if (!slot || pushed.current) return
    try {
      window.adsbygoogle = window.adsbygoogle || []
      window.adsbygoogle.push({})
      pushed.current = true
    } catch {
      /* 광고 스크립트가 차단된 환경에서도 앱은 그대로 동작해야 한다 */
    }
  }, [slot])

  return (
    <div className={`ad-slot ad-slot--${variant}`} data-ad-variant={variant} aria-label={label} role="complementary">
      <ins
        className="adsbygoogle ad-slot__ins"
        style={{ display: 'block' }}
        data-ad-client="ca-pub-6398827381664797"
        {...(slot ? { 'data-ad-slot': slot, 'data-ad-format': 'auto', 'data-full-width-responsive': 'true' } : {})}
      />
      {!slot && <span className="ad-slot__placeholder">광고</span>}
    </div>
  )
}
