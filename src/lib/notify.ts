/** 웹 알림(Notification API) + 비프 소리(Web Audio API) 폴백 */

export type PermissionState = NotificationPermission | 'unsupported'

export function notificationPermission(): PermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported'
  return Notification.permission
}

export async function requestNotificationPermission(): Promise<PermissionState> {
  if (notificationPermission() === 'unsupported') return 'unsupported'
  try {
    return await Notification.requestPermission()
  } catch {
    return Notification.permission
  }
}

/** 브라우저 알림을 보낸다. 권한이 없으면 false (호출한 쪽이 앱 내 배너/소리로 폴백) */
export function sendBrowserNotification(title: string, body: string, tag?: string): boolean {
  if (notificationPermission() !== 'granted') return false
  try {
    const n = new Notification(title, { body, tag, badge: 'icons/icon-192.png', icon: 'icons/icon-192.png' })
    // 일정 시간 뒤 자동으로 닫기
    window.setTimeout(() => {
      try {
        n.close()
      } catch {
        /* noop */
      }
    }, 12000)
    return true
  } catch {
    return false
  }
}

let audioCtx: AudioContext | null = null

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  try {
    if (!audioCtx) audioCtx = new Ctor()
    return audioCtx
  } catch {
    return null
  }
}

/** 짧은 알림음 2회 (삐- 삐-) */
export function playBeep(): boolean {
  const ctx = getAudioContext()
  if (!ctx) return false
  try {
    if (ctx.state === 'suspended') void ctx.resume()
    const now = ctx.currentTime
    ;[0, 0.28].forEach((offset) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(880, now + offset)
      gain.gain.setValueAtTime(0.0001, now + offset)
      gain.gain.exponentialRampToValueAtTime(0.22, now + offset + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.22)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + offset)
      osc.stop(now + offset + 0.24)
    })
    return true
  } catch {
    return false
  }
}
