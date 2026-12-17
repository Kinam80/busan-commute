import { describe, expect, it } from 'vitest'
import {
  formatKstHHMM,
  formatKstHHMMSS,
  lineMatches,
  minutesText,
  normalizeClockValue,
  stationsText,
} from './time'

describe('time utils', () => {
  it('formatKstHHMM 은 Asia/Seoul 기준으로 표시한다', () => {
    const d = new Date('2026-12-18T00:42:00Z') // KST 09:42
    expect(formatKstHHMM(d)).toBe('09:42')
    expect(formatKstHHMMSS(d)).toBe('09:42:00')
  })

  it('normalizeClockValue 는 HH:MM 문자열을 정리한다', () => {
    expect(normalizeClockValue('8:05')).toBe('08:05')
    expect(normalizeClockValue('08:05:30')).toBe('08:05')
    expect(normalizeClockValue('24:00')).toBe('00:00')
    expect(normalizeClockValue('')).toBeNull()
    expect(normalizeClockValue(null)).toBeNull()
    expect(normalizeClockValue('99:99')).toBeNull()
  })

  it('normalizeClockValue 는 ISO 날짜를 KST 시각으로 바꾼다', () => {
    expect(normalizeClockValue('2026-12-18T08:42:00+09:00')).toBe('08:42')
    expect(normalizeClockValue('2026-12-17T23:42:00Z')).toBe('08:42')
  })

  it('minutesText / stationsText 는 모르는 값을 지어내지 않는다', () => {
    expect(minutesText(null)).toBe('—')
    expect(minutesText(0)).toBe('곧 도착')
    expect(minutesText(3)).toBe('3분')
    expect(stationsText(null)).toBe('—')
    expect(stationsText(4)).toBe('4정거장')
    expect(stationsText(0)).toBe('도착 직전')
  })

  it('lineMatches 는 방향 접미사가 붙은 노선 표기를 허용한다', () => {
    expect(lineMatches('88-1', '88-1')).toBe(true)
    expect(lineMatches('88-1A', '88-1')).toBe(true)
    expect(lineMatches('88-1', '88')).toBe(false)
    expect(lineMatches('88(A)', '88-1')).toBe(false)
    expect(lineMatches('101', '88-1')).toBe(false)
  })
})
