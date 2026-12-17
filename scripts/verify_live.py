#!/usr/bin/env python3
"""부산 출퇴근 PWA 라이브 검증 (390x844 모바일 뷰포트).

- 라이브 https://kinam80.github.io/busan-commute/ 를 실제 Chromium 으로 열어
  콘솔 오류·요청 실패·가로 넘침·광고 영역 높이·버튼 겹침·버전 배지·PWA 자원을 확인하고
  스크린샷을 /workspace/downloads/busan-commute-v100/ 에 저장한다.
- 성공 상태 레이아웃 확인용으로, 검증 스크립트 안에서만 /api/transit 응답을 테스트 픽스처로 가로채
  다크 카드 UI 가 어떻게 그려지는지도 캡처한다 (앱/배포 코드에는 어떤 더미 데이터도 없음).
"""
from __future__ import annotations

import json
import os
import sys

from playwright.sync_api import sync_playwright

CHROME = "/workspace/.cache/puppeteer/chrome/linux-131.0.6778.204/chrome-linux64/chrome"
LIBS = ":".join([
    "/workspace/.tools/chromelibs/root/usr/lib/x86_64-linux-gnu",
    "/workspace/.tools/chromelibs/root/lib/x86_64-linux-gnu",
    "/workspace/.chromium-libs/lib/x86_64-linux-gnu",
    "/workspace/.chromium-libs/usr/lib/x86_64-linux-gnu",
])
os.environ["LD_LIBRARY_PATH"] = LIBS + ":" + os.environ.get("LD_LIBRARY_PATH", "")

def launch(p):
    return p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])

URL = "https://kinam80.github.io/busan-commute/"
OUT = "/workspace/downloads/busan-commute-v100"
os.makedirs(OUT, exist_ok=True)

FIXTURE_COMMUTE = {
    "ok": True,
    "now": "2026-12-18T08:02:00+09:00",
    "bus_available": True,
    "arrive_at": "2026-12-18T08:42:00+09:00",
    "total_min": 40.0,
    "legs": [
        {"kind": "bus", "route_no": "88-1A", "board_at": "2026-12-18T08:05:00+09:00", "wait_min": 3, "car_no": "4313", "low_plate": True, "stops_left_at_board": 4, "ride_min": 14.3},
        {"kind": "walk", "minutes": 3.0},
        {"kind": "subway", "line": "1호선", "board_at": "2026-12-18T08:22:00+09:00", "wait_min": 2, "toward": "노포", "ride_min": 12.0},
        {"kind": "transfer", "minutes": 5.5},
        {"kind": "subway", "line": "2호선", "board_at": "2026-12-18T08:40:00+09:00", "wait_min": 3, "toward": "양산", "ride_min": 20.0},
    ],
    "summary": "08:02 출발 → 08:42 도착 (약 40분)",
    "assumptions": [],
    "warnings": [],
    "notes": [],
}
FIXTURE_ARRIVALS = {
    "ok": True,
    "count": 1,
    "arrivals": [
        {
            "route_no": "88-1A", "lineid": "5200088100", "min1": 3, "station1": 4, "car_no1": "4313", "low_plate1": True,
            "min2": 12, "station2": 9, "car_no2": "4301", "low_plate2": False,
            "buses": [{"car_no": "4313", "minutes": 3, "stops_left": 4, "low_plate": True}, {"car_no": "4301", "minutes": 12, "stops_left": 9, "low_plate": False}],
        }
    ],
}
FIXTURE_NEXT = {
    "ok": True,
    "station": {"scode": "112", "name": "중앙", "line": "1호선"},
    "direction": {"label": "노포 방면", "toward": "노포"},
    "trains": [
        {"train_no": "T1", "arrival": "08:05", "at": "2026-12-18T08:05:00+09:00", "in_seconds": 180, "minutes_left": 3, "line": "1호선", "toward": "노포"},
        {"train_no": "T2", "arrival": "08:13", "at": "2026-12-18T08:13:00+09:00", "in_seconds": 660, "minutes_left": 11, "line": "1호선", "toward": "노포"},
        {"train_no": "T3", "arrival": "08:21", "at": "2026-12-18T08:21:00+09:00", "in_seconds": 1140, "minutes_left": 19, "line": "1호선", "toward": "노포"},
    ],
}


def measure(page):
    return page.evaluate(
        """() => {
          const q = (s) => document.querySelector(s);
          const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return {x:Math.round(r.x), y:Math.round(r.y), w:Math.round(r.width), h:Math.round(r.height), bottom:Math.round(r.bottom)}; };
          const style = (el) => el ? getComputedStyle(el) : null;
          const refresh = q('.btn--refresh');
          const anchor = q('.ad-slot--anchor');
          const inline = q('.ad-slot--inline');
          const rr = refresh ? refresh.getBoundingClientRect() : null;
          const topEl = rr ? document.elementFromPoint(rr.left + rr.width/2, rr.top + rr.height/2) : null;
          return {
            viewport: {w: window.innerWidth, h: window.innerHeight},
            scrollWidth: document.documentElement.scrollWidth,
            horizOverflow: document.documentElement.scrollWidth > window.innerWidth,
            title: document.title,
            versionBadge: q('[data-testid="version-badge"]')?.textContent,
            arrivalTime: q('[data-testid="arrival-time"]')?.textContent,
            arrivalFont: style(q('.hero__time'))?.fontSize,
            statFont: style(q('.stat__value'))?.fontSize,
            bannerText: q('.banner--error .banner__title')?.textContent || null,
            bannerCode: q('.banner__code')?.textContent || null,
            retryVisible: !!q('.btn--retry'),
            lastUpdated: q('[data-testid="last-updated"]')?.textContent,
            inlineAd: box(inline),
            inlineAdMinHeight: style(inline)?.minHeight,
            anchorAd: box(anchor),
            anchorAdMinHeight: style(anchor)?.minHeight,
            anchorPosition: style(anchor)?.position,
            refreshBox: box(refresh),
            refreshClickable: !!topEl && (topEl === refresh || refresh.contains(topEl)),
            refreshCoveredBy: topEl && topEl !== refresh && !refresh.contains(topEl) ? (topEl.className || topEl.tagName) : null,
            tabs: [...document.querySelectorAll('.tab')].map(e => ({text: e.textContent, active: e.classList.contains('is-active')})),
            anchors: {adsTxt: 'ads.txt', manifest: q('link[rel="manifest"]')?.href, ogImage: q('meta[property="og:image"]')?.content, adsenseMeta: q('meta[name="google-adsense-account"]')?.content},
            docHeight: document.documentElement.scrollHeight,
          };
        }"""
    )


def run_live(p):
    browser = launch(p)
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR", timezone_id="Asia/Seoul")
    page = ctx.new_page()
    console, errors, failed, bad_responses = [], [], [], []
    page.on("console", lambda m: console.append({"type": m.type, "text": m.text[:300]}) if m.type in ("error", "warning") else None)
    page.on("pageerror", lambda e: errors.append(str(e)[:300]))
    page.on("requestfailed", lambda r: failed.append({"url": r.url[:160], "err": r.failure}))
    page.on("response", lambda r: bad_responses.append({"status": r.status, "url": r.url[:200]}) if r.status >= 400 else None)

    page.goto(URL, wait_until="domcontentloaded")
    page.wait_for_selector(".hero", timeout=20000)
    page.wait_for_timeout(3500)  # API 오류 응답·배너·AdSense 스크립트 대기

    info = measure(page)
    page.screenshot(path=f"{OUT}/live-01-error-state.png")
    page.screenshot(path=f"{OUT}/live-02-error-state-full.png", full_page=True)

    # 새로고침 버튼 클릭 → 마지막 업데이트 시각 갱신 확인
    before = page.locator('[data-testid="last-updated"]').text_content()
    page.locator(".btn--refresh").click()
    page.wait_for_timeout(1500)
    after = page.locator('[data-testid="last-updated"]').text_content()

    # 루트 관리 시트 열기 → 스크린샷 → 새 루트 폼
    page.locator(".tabs__manage").click()
    page.wait_for_selector('[role="dialog"]')
    page.screenshot(path=f"{OUT}/live-03-route-sheet.png")
    page.get_by_role("button", name="＋ 새 루트 추가").click()
    page.wait_for_timeout(400)
    page.screenshot(path=f"{OUT}/live-04-route-form.png")
    form_fields = page.locator('[role="dialog"] input').count()
    page.locator(".sheet__close").click()
    page.wait_for_timeout(300)

    # PWA 자원 상태 확인
    pwa = {}
    for path in ["manifest.webmanifest", "sw.js", "ads.txt", "icons/icon-192.png", "icons/icon-512.png", "og-image.png"]:
        r = page.request.get(URL + path)
        pwa[path] = r.status
    sw_registered = page.evaluate("async () => { const r = await navigator.serviceWorker.getRegistration(); return Boolean(r); }")

    ctx.close()
    browser.close()
    return {"info": info, "before": before, "after": after, "form_fields": form_fields, "pwa": pwa, "sw_registered": sw_registered, "console": console, "pageerrors": errors, "failed": failed, "bad_responses": bad_responses}


def run_fixture(p):
    """레이아웃 확인용: 스크립트에서만 API 응답을 테스트 픽스처로 가로채 성공 화면을 캡처."""
    browser = launch(p)
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR", timezone_id="Asia/Seoul")
    page = ctx.new_page()
    console, errors = [], []
    page.on("console", lambda m: console.append({"type": m.type, "text": m.text[:300]}) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)[:300]))

    def handle(route, request):
        u = request.url
        if "/api/transit/commute" in u:
            route.fulfill(status=200, content_type="application/json", body=json.dumps(FIXTURE_COMMUTE))
        elif "/api/transit/bus/arrivals" in u:
            route.fulfill(status=200, content_type="application/json", body=json.dumps(FIXTURE_ARRIVALS))
        elif "/api/transit/subway/next" in u:
            route.fulfill(status=200, content_type="application/json", body=json.dumps(FIXTURE_NEXT))
        elif "/api/transit/bus/stops" in u:
            route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "stops": [{"bstopid": "170990201", "nodenm": "영도구청", "arsno": "04073"}, {"bstopid": "170990101", "nodenm": "영도구청(반대방향)", "arsno": "04072"}]}))
        else:
            route.continue_()

    page.route("https://api.hancum.com/api/transit/**", handle)
    page.goto(URL, wait_until="domcontentloaded")
    page.wait_for_function("() => document.querySelector('[data-testid=arrival-time]')?.textContent?.includes(':') && !document.querySelector('[data-testid=arrival-time]')?.textContent?.includes('—')", timeout=20000)
    page.wait_for_timeout(1200)
    info = measure(page)
    page.screenshot(path=f"{OUT}/fixture-01-success-top.png")
    page.screenshot(path=f"{OUT}/fixture-02-success-full.png", full_page=True)

    # 맨 아래까지 스크롤 — 하단 고정 광고가 푸터/카드를 가리지 않는지 실측
    page.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)")
    page.wait_for_timeout(500)
    page.screenshot(path=f"{OUT}/fixture-05-success-bottom.png")
    bottom_check = page.evaluate("""() => {
      const footer = document.querySelector('.footer').getBoundingClientRect();
      const anchor = document.querySelector('.ad-slot--anchor').getBoundingClientRect();
      const lastCard = [...document.querySelectorAll('.card')].pop().getBoundingClientRect();
      return {footerBottom: Math.round(footer.bottom), lastCardBottom: Math.round(lastCard.bottom), anchorTop: Math.round(anchor.top), footerHidden: footer.bottom > anchor.top};
    }""")
    page.evaluate("window.scrollTo(0, 0)")
    page.wait_for_timeout(300)

    # 알림 토글 5분 켜기 → 토글 켜짐 상태 + 배너 확인
    page.locator("#notify-5min").click()
    page.wait_for_timeout(600)
    page.screenshot(path=f"{OUT}/fixture-03-alert-toast.png")
    toast = page.locator(".toast").text_content() if page.locator(".toast").count() else None

    # 루트 관리 → 새 루트 폼에서 정류장 검색 결과 확인
    page.locator(".tabs__manage").click()
    page.wait_for_selector('[role="dialog"]')
    page.get_by_role("button", name="＋ 새 루트 추가").click()
    page.get_by_label("출발 정류장 검색").fill("영도")
    page.wait_for_timeout(1200)
    page.screenshot(path=f"{OUT}/fixture-04-stop-search.png")
    results = page.locator(".search-item").count()
    ctx.close()
    browser.close()
    return {"info": info, "toast": toast, "stop_results": results, "bottom_check": bottom_check, "console": console, "pageerrors": errors}


with sync_playwright() as pw:
    live = run_live(pw)
    fixture = run_fixture(pw)

with open(f"{OUT}/verify.json", "w", encoding="utf-8") as f:
    json.dump({"live": live, "fixture": fixture}, f, ensure_ascii=False, indent=2)

print(json.dumps({
    "live_banner": live["info"].get("bannerText"),
    "live_banner_code": live["info"].get("bannerCode"),
    "live_arrival": live["info"].get("arrivalTime"),
    "live_refresh_before_after": [live["before"], live["after"]],
    "live_overflow": live["info"].get("horizOverflow"),
    "live_refresh_clickable": live["info"].get("refreshClickable"),
    "live_anchor": live["info"].get("anchorAd"),
    "live_inline": live["info"].get("inlineAd"),
    "live_pwa": live["pwa"],
    "live_sw": live["sw_registered"],
    "live_console_errors": [c for c in live["console"] if c["type"] == "error"],
    "live_pageerrors": live["pageerrors"],
    "live_failed": live["failed"],
    "live_bad_responses": live.get("bad_responses"),
    "fixture_arrival": fixture["info"].get("arrivalTime"),
    "fixture_version": fixture["info"].get("versionBadge"),
    "fixture_overflow": fixture["info"].get("horizOverflow"),
    "fixture_refresh_clickable": fixture["info"].get("refreshClickable"),
    "fixture_console_errors": fixture["console"],
    "fixture_pageerrors": fixture["pageerrors"],
    "fixture_toast": fixture["toast"],
    "fixture_stop_results": fixture["stop_results"],
    "fixture_bottom_check": fixture["bottom_check"],
}, ensure_ascii=False, indent=2))
