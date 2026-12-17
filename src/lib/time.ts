/** 시간 표시 유틸 (항상 한국 시간 Asia/Seoul 기준). */

export const KST_TIME_ZONE = 'Asia/Seoul'

function parts(date: Date): Record<string, string> {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: KST_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  const out: Record<string, string> = {}
  for (const p of fmt.formatToParts(date)) out[p.type] = p.value
  return out
}

/** Date → "HH:MM" (KST) */
export function formatKstHHMM(date: Date): string {
  const p = parts(date)
  const h = p.hour === '24' ? '00' : p.hour
  return `${h}:${p.minute}`
}

/** Date → "HH:MM:SS" (KST) */
export function formatKstHHMMSS(date: Date): string {
  const p = parts(date)
  const h = p.hour === '24' ? '00' : p.hour
  return `${h}:${p.minute}:${p.second}`
}

/**
 * 서버가 준 시각 값을 "HH:MM" 으로 정리한다.
 * - "8:05" / "08:05" / "08:05:00" → "08:05"
 * - ISO 날짜("2026-12-18T08:05:00+09:00") → KST "08:05"
 * - 해석 불가 → null
 */
export function normalizeClockValue(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'number' && Number.isFinite(value)) {
    // 숫자 하나만 온 경우: HHMM(예: 805) 또는 HH*60+MM 은 의미가 불분명해 처리하지 않는다.
    return null
  }
  if (typeof value !== 'string') return null
  const s = value.trim()
  if (!s) return null

  // 이미 HH:MM(:SS) 형태
  const m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/)
  if (m) {
    const h = Number(m[1])
    const mi = Number(m[2])
    if (h >= 0 && h <= 24 && mi >= 0 && mi < 60) {
      return `${String(h === 24 ? 0 : h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`
    }
    return null
  }

  // 날짜+시각 ISO
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(s)) {
    const d = new Date(s.includes('T') ? s : s.replace(' ', 'T'))
    if (!Number.isNaN(d.getTime())) return formatKstHHMM(d)
  }
  return null
}

/** 남은 분 표시: 0 이하면 "곧 도착" */
export function minutesText(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || Number.isNaN(minutes)) return '—'
  if (minutes <= 0) return '곧 도착'
  return `${minutes}분`
}

/** 남은 정거장 표시 */
export function stationsText(stations: number | null | undefined): string {
  if (stations === null || stations === undefined || Number.isNaN(stations)) return '—'
  if (stations <= 0) return '도착 직전'
  return `${stations}정거장`
}

/** 노선 번호 비교용 정규화: "88-1A" ↔ "88-1" 매칭에 쓴다. */
export function normalizeLineNo(lineNo: string): string {
  return lineNo.toUpperCase().replace(/\s+/g, '')
}

export function lineMatches(arrivalLine: string, routeBusNo: string): boolean {
  const a = normalizeLineNo(arrivalLine)
  const b = normalizeLineNo(routeBusNo)
  if (!a || !b) return false
  if (a === b) return true
  // "88-1A" 처럼 방향 접미사가 붙은 표기 허용
  return a.startsWith(b) && /^[A-Z가-힣]?$/.test(a.slice(b.length))
}
