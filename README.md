# 부산 출퇴근 (busan-commute)

부산 고정 출퇴근 루트 전용 **원클릭 실시간 대중교통(버스+지하철) 도착·도착 예정 시각 PWA**.

- 라이브: https://kinam80.github.io/busan-commute/
- 백엔드: https://api.hancum.com/api/transit/... (`Kinam80/office-server-v2`)

## 기본 고정 루트

영도구청 **88-1번** → 중앙동 하차 → 도보 **3분** → 부산 **1호선 중앙역**(양산·노포 방면) → **양산**

페이지를 열자마자 "지금 나가면 몇 분 뒤 버스가 오는지", "환승해서 양산에 몇 시에 도착하는지"를
큰 글씨로 보여 줍니다. 우측 상단 **⚙︎ 루트 관리**에서 출발지·환승(선택)·도착지를 등록·수정·삭제할 수 있으며
`localStorage` 에 저장되고 여러 루트를 탭으로 전환할 수 있습니다.

## v1.2.0 — 노선도 자동 채움

- **버스 칩 터치 → 노선도 펼침**: 출발(또는 환승) 정류장을 고르면 경유 버스 칩이 뜨고, 칩을 누르면 그 노선의
  정류장 순서(`/api/transit/bus/route`)가 바로 아래에 수직 타임라인으로 펼쳐집니다. 지금 타는 정류장에 `현재 위치` 표시,
  이전 정류장은 접어 두고(`이전 정류장 N개 보기`로 펼침), 이후 정류장마다 `N정거장 · 약 M분`(정거장 × 95초 어림)을 보여 줍니다.
- **정류장 터치 → 도착지 자동 채움**: 노선도에서 정류장을 누르면 최종 도착지(정류장명)·`bstopid`·`arsno`와 함께
  정거장 수·예상 시간이 채워지고(`예상 약 49분 (정거장×95초 어림)`), 노선도 하단에 `✓ 도착지로 설정: …` 요약이 뜹니다.
  - 환승 없음(직통): 최종 도착지로 채움
  - 버스 환승: 첫 버스 노선도의 정류장 → 환승 정류장, 두 번째 버스 노선도의 정류장 → 최종 도착지
  - 지하철 환승: 버스 노선도의 정류장 → 환승 하차 정류장(지하철 최종 도착지는 건드리지 않음)
- **방면·종점 표시**: 노선도 상단에 **`○○ 방면` / `종점: △△`**. 백엔드 `turnaround`(회차지)를 기준으로 왕복 노선을
  같은 방향 구간만 보여 주어, 반대 방향 정류장(예: 영도구청 `04072` ↔ `04073`)을 헷갈리지 않게 합니다.
  예) `04072` 8번 → `태종대.태종대온천 방면`, `04073` 8번 → `코레일사상역 방면`.
- **정류장 검색 결과**: 정류소 번호(arsno)를 앞쪽 배지로 크게 표시하고, 같은 이름 정류장이 여러 곳이면 번호로 고르라는 안내를 띄웁니다.
- **하위 호환**: v1.1.0의 3단계 등록·`localStorage` 저장 형식·고급 코드 아코디언은 그대로입니다.

## v1.1.0 — 루트 편집 개편

- **3단계 입력**: ① 출발 → ② 환승(선택) → ③ 도착.
- **환승 방식 세그먼트**: `환승 없음 (직통)` / `지하철 환승` / `버스 환승`. 새 루트는 직통이 기본이고,
  직통은 환승 지하철역 입력 없이 저장됩니다. 기존 저장 루트(`transferMode` 없음)는 지하철역 유무로 판별해 그대로 동작합니다.
- **검색 → 자동 매핑**: 정류장 검색(`/api/transit/bus/stops`) → 선택한 정류장을 지나는 버스 칩(`/api/transit/bus/arrivals`, 도착 예정 없는 노선 포함)
  → 노선 정류소 순서(`/api/transit/bus/route`)에서 도착 정류장 선택, 지하철역 검색(`/api/transit/subway/stations`) → `scode` 자동 채움.
  `bstopid`·`arsno`·`scode`·`lineid` 는 기본 접힌 **고급 코드 보기** 안에 있습니다.
- **직통 메인 화면**: 지하철 카드 없이 버스 실시간 도착(분·정거장) + 예상 도착 시각.
  예상 시각은 `지금 + 버스 도착 대기 + 버스 소요`이며, 소요는 사용자가 입력한 값(선택) 또는
  `정거장 수 × 평균 95초`(office-server-v2 `transit_api.BUS_SEC_PER_STOP` 과 같은 어림값)로 계산해 계산 근거를 화면에 그대로 밝힙니다.
  근거가 없으면 도착 시각을 지어내지 않고 `—:—` 로 둡니다.
- **버스 환승**: 환승 정류장 검색·환승 버스 노선 선택·도보/대기(분). 메인 화면은 두 정류장의 실시간 도착을 보여 주고
  확인 가능한 값만으로 도착 예정 시각을 어림합니다(환승 버스 도착은 지금 기준 실시간이라는 점을 안내).

## 원칙

- **더미 데이터 금지**: 백엔드가 `503 missing_api_key`·404·네트워크 오류를 반환하면 가짜 분/정거장 수를
  띄우지 않고 `—` 와 솔직한 상태 안내 배너 + 재시도 버튼을 보여 줍니다.
- 도착 정보는 20초마다 자동 새로고침되며, 수동 새로고침 버튼과 마지막 업데이트 시각(KST)이 있습니다.
- 웹 알림(화면 유지 기준): **버스 5분 전 알림**, **3정거장 전 알림** 토글. Notification API + Web Audio 비프 폴백.
- PWA: `manifest.webmanifest`, 192/512 PNG 아이콘, Apple touch icon, 서비스 워커(셸·아이콘 캐시, API 는 항상 네트워크).
- AdSense: `ads.txt`, `ca-pub-6398827381664797` 메타·스크립트, 고정 높이(`min-height`) 광고 컨테이너
  2곳(루트 카드 하단 인라인 + 화면 최하단 고정 배너). 광고 단위 슬롯은 `VITE_ADSENSE_SLOT_INLINE`,
  `VITE_ADSENSE_SLOT_ANCHOR` 환경변수로 주입합니다.

## 개발

```bash
npm install
npm run dev        # http://127.0.0.1:5173/busan-commute/
npm test           # vitest
npx tsc --noEmit
npm run build      # dist/
```

- `VITE_API_BASE` (기본 `https://api.hancum.com`)
- `VITE_BASE` (기본 `/busan-commute/`, 로컬 확인 시 `/`)

## 구조

- `src/lib/api.ts` — `/api/transit/{commute,bus/arrivals,bus/route,bus/stops,subway/stations,subway/next,health}` 클라이언트.
  `office-server-v2` `routers/transit.py` 계약 그대로의 질의 이름(`bus_stop_id`, `bus_line`, `bus_line_id`,
  `walk_min`, `board_station`, `board_direction`, `dest_station` / `bstopid`, `arsno`, `lineid`, `route_no` /
  `scode`, `direction`)을 사용합니다. `fetchCommute` 는 루트의 `transferMode` 에 따라
  지하철 환승(`/commute`, 실패 시 개별 엔드포인트 보강) · 직통 버스(도착정보 + 노선 정류소 순서) · 버스 환승(두 정류장 도착정보)으로 나뉩니다.
  응답 키 별칭도 관대하게 정규화합니다.
- `src/lib/directPlan.ts` — 직통·버스 환승 도착 예정 시각 어림(순수 함수)과 계산 근거 문구. 없는 값은 null.
- `src/lib/normalize.ts` — 응답 정규화 (없는 값은 null): `arrive_at`, `total_min`, `legs[]`, `low_plate1`, `car_no1`,
  `minutes_left`, `toward` 등 실제 백엔드 필드와 호환 별칭을 모두 읽습니다.
- `src/lib/routes.ts` — 기본 루트·localStorage 저장·검증 (기본 중앙역 scode `112`)
- `src/lib/notify.ts` — Notification API + Web Audio 비프
- `src/lib/useCommute.ts` — 20초 자동 새로고침 훅
- `src/components/*` — HeroCard, TransitCards, StatusBanner, RouteSheet, RouteMap, AdSlot, RouteTabs, Toggle
- `src/lib/routeMap.ts` — 노선도 방면(회차지)·이후 정류장·정거장 수 계산 (순수 함수)
- `scripts/gen_icons.py` — PWA 아이콘·og:image 생성
- `scripts/verify_live.py` — 390×844 라이브 검증(Playwright) + 스크린샷

## 배포

GitHub Pages 는 `gh-pages` 브랜치(루트)를 소스로 씁니다. `main` 을 고친 뒤:

```bash
bash scripts/deploy-gh-pages.sh   # tsc + vitest + build 후 gh-pages 브랜치로 push
```

GitHub Actions 워크플로 파일은 `.github/workflows/deploy.yml` 대신 `docs/github-actions-deploy.yml` 에 보관해 두었습니다
(현재 Pickle GitHub 연결에는 workflow 파일 푸시 권한이 없어 gh-pages 방식으로 배포합니다).
워크플로 권한이 있는 계정에서 그 파일을 `.github/workflows/deploy.yml` 로 복사하면 Actions 자동 배포로 바꿀 수 있습니다.
