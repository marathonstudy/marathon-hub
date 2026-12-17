# 마라톤 앱 학생 홈 — 「내 러닝노트」 상자 붙이기 (앱 쪽 명세 · Replit Agent용)

> 허브(러닝노트) 쪽은 준비가 끝났습니다(20261216e · 함수 `app-home-link` · migration-164 · 20261216f 접힘 요약 · 과제로 가기).
> 이 문서는 **앱(marathonstudy.com · Replit) 쪽에서 할 일**만 적습니다. 허브 코드 · Supabase는 고치지 않습니다.

## 0. 한눈에

```
학생이 앱 홈을 연다
 → 앱 서버가 {앱 학생번호, 만료 5분}에 서명(APP_HOME_LINK_SECRET)
 → 앱 홈: 맨 위 「오늘 과제」(지금 그대로) → 그 아래 iframe(러닝노트 상자)
     https://marathonstudy.github.io/marathon-hub/me/?app=<서명값>&embed=app&compact=1
 → 러닝노트가 서명을 확인받고 펼친 상태(러닝노트 전체 · 탭 · 오른쪽 위 작은 「접기 ▴」)를 그린다 (20261217d)
     학생이 이 폰에서 「접기」를 눌러 두었으면 다음에도 접힌 상태(보라 캐릭터 카드 · 이번 주 칸 · 오늘 과제 → · 펼치기)로
 → 다 뜨면 postMessage { type: 'hub-home-ready', height }  → 앱이 상자를 보여 주고 높이를 맞춘다
 → 펼치기 · 접기 · 탭 바꿈으로 높이가 바뀌면 { type: 'hub-home-height', height } (0.12초씩 묶어서)
 → 학생이 러닝노트 탭을 바꾸면 { type: 'hub-home-scroll' } → 앱이 상자 맨 위가 보이게 스크롤 (20261217d · 안 해도 문제없음)
 → 「오늘」 · ✕(안 낸 날) 칸이나 「오늘 과제 →」를 누르면 { type: 'hub-home-go', to: 'homework', date } → 앱이 과제 화면으로 이동
 → 실패면 { type: 'hub-home-fail' } · 3초 안에 ready 가 없으면 앱이 상자를 숨긴다
```

- 학생 개인 링크 코드는 앱에 오지 않습니다. 앱은 **앱 학생번호(uid)만** 서명합니다.
- 주소는 **일회용**입니다. 한 번 열린 서명값은 다시 열리지 않으므로, 홈을 그릴 때마다 서버에서 새로 만듭니다(캐시 금지).

## 1. 비밀값

| 이름 | 어디에 | 값 |
|---|---|---|
| `APP_HOME_LINK_SECRET` | Replit → Secrets (앱 서버 환경 변수) | 원장이 직접 만든 값. Supabase Secrets 에 넣은 것과 **같은 값** |

- 코드 · 로그 · 화면 · 응답에 값을 절대 쓰지 않습니다. 브라우저(클라이언트) 코드로 보내지 않습니다.
- 서명은 **반드시 앱 서버(백엔드)에서만** 합니다.
- 기존 `HUB_EMBED_SECRET`(앱 모드 `?e=` 링크)와는 다른 값 · 다른 통로입니다. 섞어 쓰지 않습니다.

## 2. 서명 만드는 법 (정확한 형식)

| 항목 | 값 |
|---|---|
| uid | 앱 학생번호(정수, 1~18자리 숫자). 허브의 `student_links.app_user_id` 와 같은 번호 |
| exp | 만료 시각 = 지금 유닉스 **초** + **300** (5분). 허브는 「지금 + 330초」보다 먼 exp 는 거절합니다 |
| 서명할 글자 | `h1.<uid>.<exp>` (예: `h1.12345.1765850400`) — UTF-8 |
| 서명 | HMAC-SHA256(키 = `APP_HOME_LINK_SECRET` 글자 그대로 UTF-8, 내용 = 위 글자) |
| 인코딩 | base64url (`+`→`-`, `/`→`_`, 끝의 `=` 없음) · 43자 |
| 최종 값 t | `h1.<uid>.<exp>.<서명>` |
| 주소 | `https://marathonstudy.github.io/marathon-hub/me/?app=<t>&embed=app&compact=1` (`compact=1` = 처음엔 접힌 한 줄 요약 · 빼면 처음부터 전체) |

t 에는 `.` `-` `_` 영문 · 숫자만 있어 그대로 주소에 넣어도 됩니다(encodeURIComponent 해도 같음).

### Node 예시 (앱 서버)

```js
// server/hubHomeLink.js
const crypto = require('crypto');

const HUB_ME = 'https://marathonstudy.github.io/marathon-hub/me/';

function hubHomeUrl(appUserId) {
  const secret = process.env.APP_HOME_LINK_SECRET;
  if (!secret || secret.length < 32) return null;            // 비밀값이 없으면 상자를 그리지 않는다
  const uid = String(appUserId);
  if (!/^[0-9]{1,18}$/.test(uid)) return null;
  const exp = Math.floor(Date.now() / 1000) + 300;             // 5분
  const body = `h1.${uid}.${exp}`;
  const sig = crypto.createHmac('sha256', secret).update(body, 'utf8').digest('base64url');
  return `${HUB_ME}?app=${body}.${sig}&embed=app&compact=1`;
}

// 예: 로그인한 학생만 · 캐시하지 않음
// app.get('/api/hub-home-url', requireStudent, async (req, res) => {
//   res.set('Cache-Control', 'no-store');
//   if (!(await hubHomeEnabledFor(req.user))) return res.json({ url: null });   // 아래 5. 끄기 스위치
//   res.json({ url: hubHomeUrl(req.user.id) });
// });

module.exports = { hubHomeUrl };
```

- 학생 본인(로그인한 학생)의 번호로만 만듭니다. 다른 사람 번호를 받아서 만들지 않습니다.
- 응답에 `Cache-Control: no-store`.

## 3. iframe

```html
<iframe src="(위 주소)" title="내 러닝노트"
        style="width:100%; height:0; border:0; display:block"
        loading="eager" referrerpolicy="strict-origin-when-cross-origin"></iframe>
```

- 처음에는 **숨긴 채(높이 0 또는 display:none 아닌 visibility 숨김)** 엽니다. ready 를 받으면 보여 줍니다.
- `sandbox` 를 쓰면 `allow-scripts allow-same-origin allow-popups` 가 필요합니다(안 쓰는 것을 권장).
- `referrerpolicy` 는 `no-referrer` 로 하지 마세요(허브가 부모 주소를 확인하는 데 씁니다).
- **자리: 홈의 기존 「오늘 과제」 부분은 맨 위 그대로 두고, 러닝노트 상자는 그 바로 아래**에 `compact=1` 로 넣습니다. 그 아래가 나머지 기존 홈(오늘의 문장 · 진도 · 정답률)입니다.
- 20261217e — 이번 주 칸은 **평일 5칸(월~금)**. 토 · 일에는 「오늘」 칸이 없으므로 「오늘 과제 →」 단추도 없고 그 자리는 비지 않고 줄어듭니다. `hub-home-go` 의 `date` 는 늘 평일 날짜입니다(앱이 받는 형식 · 규칙 그대로).
- 20261217d — 처음에는 **펼친 상태**(러닝노트 전체 · 탭 · 오른쪽 위 작은 「접기 ▴」)로 열립니다. 상자 바깥 배경은 투명 · 러닝노트 머리글 없음 · 좌우 여백 0 이라 **iframe 폭 = 앱 카드 폭**으로 두면 됩니다(앱 화면 좌우 여백 20px 안쪽).
- 학생이 「접기」를 누르면 보라 캐릭터 카드 · 이번 주 평일 5칸(월~금 · 20261217e 부터 토 · 일 칸 없음) · 「오늘 과제 →」 + 「펼치기」(폰에서 높이 약 140~260px)로 작아지고, 그 상태를 그 폰에 기억합니다(다음에 홈을 열어도 접힘). 「펼치기」를 누르면 다시 전체로 커집니다. 높이가 바뀔 때마다 `hub-home-height` 가 옵니다.
- 펼친 높이는 탭마다 다릅니다(가짜 학생 기준 폰 360px 폭: 홈 약 950~2,150px · 기록 · 레포트 탭은 3,500px 안팎). 앱은 받은 높이를 그대로 iframe 높이로 둡니다(상자 안 스크롤 없음).

## 4. postMessage (러닝노트 → 앱)

| type | 언제 | 내용 |
|---|---|---|
| `hub-home-ready` | 러닝노트 홈이 다 떴을 때 1번 | `{ type, height }` height = 내용 높이(px, 정수) |
| `hub-home-height` | 그 뒤 높이가 바뀔 때마다(탭 바꿈 등) | `{ type, height }` |
| `hub-home-fail` | 서명 틀림 · 만료 · 이미 쓴 주소 · 연결된 학생 없음 · 15초 안에 못 뜸 | `{ type }` (다른 값 없음) |
| `hub-home-go` | 학생이 이번 주 칸의 「오늘」 · ✕(아직 안 낸 날)이나 「오늘 과제 →」를 누름 | `{ type, to: 'homework', date: 'YYYY-MM-DD' }` |
| `hub-home-scroll` (20261217d) | 학생이 펼친 상자 안에서 탭(홈 · 달력 · 기록 · 분석 · 배지 / 현강: 홈 · 레포트 · 과제 …)이나 홈 바로가기 카드를 눌러 화면이 바뀜 | `{ type }` (다른 값 없음) — 앱은 **상자 맨 위가 화면에 보이게** 스크롤. 처리하지 않아도 아무 문제 없음 |

- 높이 메시지는 0.12초씩 묶어서 보내고(2px 넘게 바뀔 때만), 탭을 누른 직후 0.7초 동안은 줄어들지 않게 보냅니다 — 새 탭이 그려지는 동안 상자가 짧아졌다 길어지며 화면이 튀지 않게. 앱은 높이를 받는 대로 그대로 맞추면 됩니다.

- 러닝노트는 메시지를 **https://marathonstudy.com · https://www.marathonstudy.com · https://*.replit.dev** 에만 보냅니다. 다른 주소에 올리면 아무것도 오지 않습니다.
- 앱은 받을 때 반드시 보낸 곳을 확인합니다.

```js
const HUB_ORIGIN = 'https://marathonstudy.github.io';

function mountHubHome(iframe, box) {
  let ready = false;
  const onMsg = (e) => {
    if (e.origin !== HUB_ORIGIN || e.source !== iframe.contentWindow) return;   // 허브가 보낸 것만
    const d = e.data || {};
    if (d.type === 'hub-home-ready' || d.type === 'hub-home-height') {
      const h = Math.max(0, Math.min(Number(d.height) || 0, 6000));
      if (h > 0) { iframe.style.height = h + 'px'; box.hidden = false; ready = true; }
    } else if (d.type === 'hub-home-fail') {
      box.hidden = true; window.removeEventListener('message', onMsg);
    } else if (d.type === 'hub-home-go' && d.to === 'homework' && /^\d{4}-\d{2}-\d{2}$/.test(d.date || '')) {
      goHomework(d.date);                                   // 아래 「과제로 가기」 규칙
    } else if (d.type === 'hub-home-scroll' && ready) {     // 20261217d — 탭을 바꾸면 상자 맨 위가 보이게
      const top = box.getBoundingClientRect().top;
      const HEADER = 80;                                    // 앱 위쪽 막대 높이(앱에 맞게)
      if (top < HEADER || top > window.innerHeight * 0.5) window.scrollBy({ top: top - HEADER - 8, behavior: 'smooth' });
    }
  };
  window.addEventListener('message', onMsg);
  // 3초 안전장치 — ready 가 3초 안에 안 오면 상자를 숨긴다(앱 홈은 그대로)
  setTimeout(() => { if (!ready) { box.hidden = true; window.removeEventListener('message', onMsg); } }, 3000);
}
```

### 3초 안전장치 규칙
1. iframe 을 넣은 순간부터 3초를 잽니다.
2. 3초 안에 `hub-home-ready` 가 오면 상자를 보여 주고 높이를 맞춥니다. 그 뒤 `hub-home-height` 가 오면 높이만 바꿉니다.
3. 3초 안에 안 오거나 `hub-home-fail` 이 오면 상자를 숨기고 끝냅니다. 다시 시도하지 않습니다(다음에 홈을 다시 열 때 새 주소로).
4. 3초가 지난 뒤 늦게 온 ready 는 무시합니다.
5. 상자가 실패해도 앱 홈의 다른 부분은 영향이 없어야 합니다.

### 과제로 가기 (`hub-home-go`) 규칙
1. `date` 가 오늘이면 앱의 **오늘 과제 화면**으로, 지난 날짜면 **그 날짜 과제 화면**으로 이동합니다(그 반 · 그 학생 기준).
2. 이동할 화면을 못 찾으면(그날 과제 없음 · 화면 경로 모름 · 날짜 모양이 이상함) 하단 **「숙제」 탭**으로 보냅니다.
3. `to` 는 지금은 `'homework'` 하나뿐입니다. 모르는 `to` 는 무시합니다.
4. 메시지는 위와 같이 보낸 곳(`https://marathonstudy.github.io`) · 그 iframe 인지 확인한 뒤에만 따릅니다.
5. 러닝노트는 이 메시지를 앱 상자 안(서명된 주소)에서만 보냅니다. 학생 개인 링크로 연 러닝노트는 예전처럼 그날 활동을 보여 줍니다.

```js
function goHomework(date) {
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);   // 한국 날짜
  const path = date === today ? findTodayHomeworkPath() : findHomeworkPathByDate(date);   // 앱에 맞게
  navigate(path || '/homework');                                                 // 못 찾으면 하단 「숙제」 탭
}
```

## 5. 앱 쪽 끄기 스위치 (제안 · 스키마 변경 없음)

기존 `system_settings` 표에 **키 하나**만 추가합니다(새 열 · 새 표 없음). 표의 실제 열 이름(예: key / value)은 앱 코드에서 확인해서 맞춥니다.

| 키 | 값(JSON 문자열) |
|---|---|
| `hub_home_embed` | `{"mode":"off"}` (처음 값) |

| mode | 뜻 |
|---|---|
| `off` | 아무에게도 상자 없음 (처음 · 문제 생기면 바로 이것) |
| `test` | `testUserIds` 에 있는 앱 학생번호만 (원장 · 직원 시험 계정) — 예: `{"mode":"test","testUserIds":[12345]}` |
| `classes` | `classIds` 에 있는 반(앱의 클래스 번호)을 듣는 학생만 — 예: `{"mode":"classes","classIds":[7,9]}` |
| `all` | 모든 학생 |

- 값을 못 읽거나 모양이 이상하면 `off` 로 봅니다.
- 스위치는 **주소를 만들기 전에** 서버에서 확인합니다(꺼져 있으면 주소 자체를 만들지 않음 → iframe 없음).
- 관리자 화면이 있으면 이 한 키만 고르는 칸(off / 시험 계정만 / 선택한 반만 / 전체)을 둡니다.

## 6. 확인 순서 (권장)

1. 원장이 Supabase · Replit 에 같은 `APP_HOME_LINK_SECRET` 을 넣는다.
2. `hub_home_embed` = `{"mode":"test","testUserIds":[시험 계정 번호]}`.
3. 시험 계정으로 앱 홈 → 맨 위 「오늘 과제」 아래에 펼친 러닝노트(탭 포함)가 뜨는지 · 탭을 바꾸면 상자 맨 위로 스크롤되는지(hub-home-scroll) · 「접기 ▴」→ 접힌 요약 · 앱을 다시 열어도 접힌 채인지 · 「오늘」 · ✕ · 「오늘 과제 →」가 과제 화면(못 찾으면 숙제 탭)으로 가는지 · 앱 아래 메뉴와 안 겹치는지.
4. 앱 주소를 그대로 새로고침 → 새 주소가 만들어져야 정상(같은 주소 재사용이면 fail → 상자 숨김).
5. 이상 없으면 `classes` → `all`.

## 7. 하지 않는 것

- 허브 Supabase 를 앱에서 직접 부르지 않습니다(함수 `app-home-link` 는 러닝노트 페이지만 부릅니다).
- 학생 이름 · 전화번호 · 허브 코드를 앱이 받거나 저장하지 않습니다.
- 서명값 · 비밀값을 로그에 남기지 않습니다(주소 전체를 로그에 찍지 말 것).
