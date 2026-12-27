/* ============================================================
   week-note.js — 「이번 주 알림장」 (20261227g · migration-231 · 20261227i 묶음 · 문의처 · 링크 · migration-233)
   · 자료는 세 묶음 — 📚 수업(정규 교재) · ✏️ 과제(필수 과제 → 선택 과제) · 🎁 기타(gift · 모르는 꼬리표도 여기 — 절대 필수 과제로 보이지 않게)

   · 러닝노트(학생 · 학부모 개인 링크) 홈 맨 위 — 이번 주 받은 자료(필수 과제 · 선택 과제 · 정규 교재) · 요일별 스케줄 · 공지 · 문의처
       week_note_view(개인 링크 코드) — 그 반 · 이번 주 · 공개된 것만 · 표지는 개인 링크로만 받는다(공개 주소 없음)
       날마다 제출: 앱 기록으로 ✓ 냈어요 / 아직이에요 / 미래 · 과제 없는 날은 빈칸 (X 표시는 쓰지 않는다)
   · 코치룸 미리보기(같은 그림 그대로) · 인쇄본(반 공용 A4 한 장 · 학생 정보 · 제출 기록 없음)도 이 파일의 html · printDoc 을 쓴다
   ============================================================ */
(function (global) {
  'use strict';

  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  var TAG = {
    must: { t: '필수 과제', s: '꼭 해 주세요', p: '★' },
    opt:  { t: '선택 과제', s: '필수는 아니지만 수행하는 것을 추천해요!', p: '☆' },
    book: { t: '정규 교재', s: '수업 시간에 쓰는 책', p: '▣' },
    gift: { t: '기타', s: '', p: '🎁' }   /* 20261227h 개강 선물 → 20261227i 「기타」 */
  };
  /* 묶음 순서 (20261227i) — 묶음 안에 자료가 없으면 제목도 숨김 */
  var GROUPS = [
    { k: 'class', t: '📚 수업', tags: ['book'] },
    { k: 'hw', t: '✏️ 과제', tags: ['must', 'opt'] },
    { k: 'gift', t: '🎁 기타', tags: ['gift'] }
  ];
  /* 꼬리표 읽기 — must · opt · book 만 그대로, 그 밖(gift · 모르는 값 · 빈 값)은 모두 기타 */
  function tagOf(it) { var t = it && it.tag; return t === 'must' || t === 'opt' || t === 'book' ? t : 'gift'; }
  function groups(v) {
    var named = (v.items || []).filter(function (it) { return String(it.name || '').trim(); });
    return GROUPS.map(function (g) {
      var list = [];
      g.tags.forEach(function (t) { named.forEach(function (it) { if (tagOf(it) === t) list.push(it); }); });
      return { g: g, list: list };
    }).filter(function (x) { return x.list.length; });
  }
  var APP_URL = 'https://winter-kor-live-2027.netlify.app';
  /* 앱 입장 QR (위 주소 · 33칸 · 오류 고침 M) — 고정 주소라 그림만 담아 둔다 */
  var QR_N = 33;
  var QR_D = 'M2 2h1v1h-1zM3 2h1v1h-1zM4 2h1v1h-1zM5 2h1v1h-1zM6 2h1v1h-1zM7 2h1v1h-1zM8 2h1v1h-1zM12 2h1v1h-1zM15 2h1v1h-1zM16 2h1v1h-1zM17 2h1v1h-1zM18 2h1v1h-1zM20 2h1v1h-1zM21 2h1v1h-1zM24 2h1v1h-1zM25 2h1v1h-1zM26 2h1v1h-1zM27 2h1v1h-1zM28 2h1v1h-1zM29 2h1v1h-1zM30 2h1v1h-1zM2 3h1v1h-1zM8 3h1v1h-1zM14 3h1v1h-1zM15 3h1v1h-1zM16 3h1v1h-1zM17 3h1v1h-1zM19 3h1v1h-1zM20 3h1v1h-1zM24 3h1v1h-1zM30 3h1v1h-1zM2 4h1v1h-1zM4 4h1v1h-1zM5 4h1v1h-1zM6 4h1v1h-1zM8 4h1v1h-1zM11 4h1v1h-1zM12 4h1v1h-1zM13 4h1v1h-1zM18 4h1v1h-1zM19 4h1v1h-1zM21 4h1v1h-1zM22 4h1v1h-1zM24 4h1v1h-1zM26 4h1v1h-1zM27 4h1v1h-1zM28 4h1v1h-1zM30 4h1v1h-1zM2 5h1v1h-1zM4 5h1v1h-1zM5 5h1v1h-1zM6 5h1v1h-1zM8 5h1v1h-1zM12 5h1v1h-1zM13 5h1v1h-1zM14 5h1v1h-1zM16 5h1v1h-1zM18 5h1v1h-1zM21 5h1v1h-1zM22 5h1v1h-1zM24 5h1v1h-1zM26 5h1v1h-1zM27 5h1v1h-1zM28 5h1v1h-1zM30 5h1v1h-1zM2 6h1v1h-1zM4 6h1v1h-1zM5 6h1v1h-1zM6 6h1v1h-1zM8 6h1v1h-1zM11 6h1v1h-1zM12 6h1v1h-1zM13 6h1v1h-1zM15 6h1v1h-1zM16 6h1v1h-1zM17 6h1v1h-1zM18 6h1v1h-1zM19 6h1v1h-1zM20 6h1v1h-1zM24 6h1v1h-1zM26 6h1v1h-1zM27 6h1v1h-1zM28 6h1v1h-1zM30 6h1v1h-1zM2 7h1v1h-1zM8 7h1v1h-1zM10 7h1v1h-1zM12 7h1v1h-1zM13 7h1v1h-1zM14 7h1v1h-1zM15 7h1v1h-1zM16 7h1v1h-1zM17 7h1v1h-1zM20 7h1v1h-1zM21 7h1v1h-1zM24 7h1v1h-1zM30 7h1v1h-1zM2 8h1v1h-1zM3 8h1v1h-1zM4 8h1v1h-1zM5 8h1v1h-1zM6 8h1v1h-1zM7 8h1v1h-1zM8 8h1v1h-1zM10 8h1v1h-1zM12 8h1v1h-1zM14 8h1v1h-1zM16 8h1v1h-1zM18 8h1v1h-1zM20 8h1v1h-1zM22 8h1v1h-1zM24 8h1v1h-1zM25 8h1v1h-1zM26 8h1v1h-1zM27 8h1v1h-1zM28 8h1v1h-1zM29 8h1v1h-1zM30 8h1v1h-1zM11 9h1v1h-1zM13 9h1v1h-1zM16 9h1v1h-1zM19 9h1v1h-1zM20 9h1v1h-1zM2 10h1v1h-1zM5 10h1v1h-1zM7 10h1v1h-1zM8 10h1v1h-1zM10 10h1v1h-1zM12 10h1v1h-1zM14 10h1v1h-1zM15 10h1v1h-1zM16 10h1v1h-1zM18 10h1v1h-1zM20 10h1v1h-1zM21 10h1v1h-1zM23 10h1v1h-1zM25 10h1v1h-1zM3 11h1v1h-1zM4 11h1v1h-1zM5 11h1v1h-1zM6 11h1v1h-1zM12 11h1v1h-1zM13 11h1v1h-1zM14 11h1v1h-1zM15 11h1v1h-1zM16 11h1v1h-1zM18 11h1v1h-1zM19 11h1v1h-1zM20 11h1v1h-1zM22 11h1v1h-1zM23 11h1v1h-1zM24 11h1v1h-1zM27 11h1v1h-1zM30 11h1v1h-1zM3 12h1v1h-1zM4 12h1v1h-1zM5 12h1v1h-1zM6 12h1v1h-1zM7 12h1v1h-1zM8 12h1v1h-1zM12 12h1v1h-1zM13 12h1v1h-1zM14 12h1v1h-1zM15 12h1v1h-1zM16 12h1v1h-1zM18 12h1v1h-1zM19 12h1v1h-1zM20 12h1v1h-1zM21 12h1v1h-1zM22 12h1v1h-1zM23 12h1v1h-1zM26 12h1v1h-1zM27 12h1v1h-1zM28 12h1v1h-1zM29 12h1v1h-1zM5 13h1v1h-1zM6 13h1v1h-1zM7 13h1v1h-1zM10 13h1v1h-1zM12 13h1v1h-1zM13 13h1v1h-1zM15 13h1v1h-1zM16 13h1v1h-1zM17 13h1v1h-1zM21 13h1v1h-1zM25 13h1v1h-1zM28 13h1v1h-1zM29 13h1v1h-1zM2 14h1v1h-1zM4 14h1v1h-1zM6 14h1v1h-1zM8 14h1v1h-1zM9 14h1v1h-1zM12 14h1v1h-1zM14 14h1v1h-1zM15 14h1v1h-1zM17 14h1v1h-1zM18 14h1v1h-1zM19 14h1v1h-1zM20 14h1v1h-1zM21 14h1v1h-1zM22 14h1v1h-1zM23 14h1v1h-1zM24 14h1v1h-1zM25 14h1v1h-1zM27 14h1v1h-1zM29 14h1v1h-1zM30 14h1v1h-1zM2 15h1v1h-1zM3 15h1v1h-1zM9 15h1v1h-1zM16 15h1v1h-1zM19 15h1v1h-1zM20 15h1v1h-1zM21 15h1v1h-1zM22 15h1v1h-1zM2 16h1v1h-1zM3 16h1v1h-1zM4 16h1v1h-1zM5 16h1v1h-1zM8 16h1v1h-1zM10 16h1v1h-1zM11 16h1v1h-1zM12 16h1v1h-1zM13 16h1v1h-1zM18 16h1v1h-1zM19 16h1v1h-1zM20 16h1v1h-1zM22 16h1v1h-1zM24 16h1v1h-1zM25 16h1v1h-1zM27 16h1v1h-1zM28 16h1v1h-1zM29 16h1v1h-1zM30 16h1v1h-1zM2 17h1v1h-1zM4 17h1v1h-1zM5 17h1v1h-1zM6 17h1v1h-1zM10 17h1v1h-1zM11 17h1v1h-1zM13 17h1v1h-1zM14 17h1v1h-1zM15 17h1v1h-1zM17 17h1v1h-1zM18 17h1v1h-1zM19 17h1v1h-1zM21 17h1v1h-1zM22 17h1v1h-1zM23 17h1v1h-1zM24 17h1v1h-1zM26 17h1v1h-1zM27 17h1v1h-1zM29 17h1v1h-1zM2 18h1v1h-1zM3 18h1v1h-1zM7 18h1v1h-1zM8 18h1v1h-1zM12 18h1v1h-1zM13 18h1v1h-1zM14 18h1v1h-1zM15 18h1v1h-1zM16 18h1v1h-1zM17 18h1v1h-1zM19 18h1v1h-1zM20 18h1v1h-1zM22 18h1v1h-1zM29 18h1v1h-1zM4 19h1v1h-1zM5 19h1v1h-1zM6 19h1v1h-1zM10 19h1v1h-1zM13 19h1v1h-1zM16 19h1v1h-1zM18 19h1v1h-1zM20 19h1v1h-1zM22 19h1v1h-1zM23 19h1v1h-1zM24 19h1v1h-1zM25 19h1v1h-1zM27 19h1v1h-1zM30 19h1v1h-1zM2 20h1v1h-1zM7 20h1v1h-1zM8 20h1v1h-1zM11 20h1v1h-1zM12 20h1v1h-1zM14 20h1v1h-1zM15 20h1v1h-1zM18 20h1v1h-1zM19 20h1v1h-1zM20 20h1v1h-1zM22 20h1v1h-1zM23 20h1v1h-1zM25 20h1v1h-1zM26 20h1v1h-1zM29 20h1v1h-1zM30 20h1v1h-1zM4 21h1v1h-1zM6 21h1v1h-1zM9 21h1v1h-1zM11 21h1v1h-1zM12 21h1v1h-1zM14 21h1v1h-1zM15 21h1v1h-1zM17 21h1v1h-1zM19 21h1v1h-1zM21 21h1v1h-1zM24 21h1v1h-1zM25 21h1v1h-1zM26 21h1v1h-1zM29 21h1v1h-1zM30 21h1v1h-1zM2 22h1v1h-1zM4 22h1v1h-1zM7 22h1v1h-1zM8 22h1v1h-1zM9 22h1v1h-1zM11 22h1v1h-1zM16 22h1v1h-1zM20 22h1v1h-1zM22 22h1v1h-1zM23 22h1v1h-1zM24 22h1v1h-1zM25 22h1v1h-1zM26 22h1v1h-1zM28 22h1v1h-1zM10 23h1v1h-1zM11 23h1v1h-1zM12 23h1v1h-1zM13 23h1v1h-1zM14 23h1v1h-1zM15 23h1v1h-1zM18 23h1v1h-1zM19 23h1v1h-1zM20 23h1v1h-1zM22 23h1v1h-1zM26 23h1v1h-1zM28 23h1v1h-1zM29 23h1v1h-1zM30 23h1v1h-1zM2 24h1v1h-1zM3 24h1v1h-1zM4 24h1v1h-1zM5 24h1v1h-1zM6 24h1v1h-1zM7 24h1v1h-1zM8 24h1v1h-1zM13 24h1v1h-1zM15 24h1v1h-1zM16 24h1v1h-1zM18 24h1v1h-1zM19 24h1v1h-1zM22 24h1v1h-1zM24 24h1v1h-1zM26 24h1v1h-1zM29 24h1v1h-1zM2 25h1v1h-1zM8 25h1v1h-1zM10 25h1v1h-1zM11 25h1v1h-1zM12 25h1v1h-1zM15 25h1v1h-1zM17 25h1v1h-1zM18 25h1v1h-1zM20 25h1v1h-1zM22 25h1v1h-1zM26 25h1v1h-1zM27 25h1v1h-1zM28 25h1v1h-1zM29 25h1v1h-1zM2 26h1v1h-1zM4 26h1v1h-1zM5 26h1v1h-1zM6 26h1v1h-1zM8 26h1v1h-1zM11 26h1v1h-1zM13 26h1v1h-1zM16 26h1v1h-1zM18 26h1v1h-1zM19 26h1v1h-1zM20 26h1v1h-1zM22 26h1v1h-1zM23 26h1v1h-1zM24 26h1v1h-1zM25 26h1v1h-1zM26 26h1v1h-1zM2 27h1v1h-1zM4 27h1v1h-1zM5 27h1v1h-1zM6 27h1v1h-1zM8 27h1v1h-1zM10 27h1v1h-1zM13 27h1v1h-1zM16 27h1v1h-1zM21 27h1v1h-1zM22 27h1v1h-1zM24 27h1v1h-1zM25 27h1v1h-1zM26 27h1v1h-1zM27 27h1v1h-1zM28 27h1v1h-1zM29 27h1v1h-1zM2 28h1v1h-1zM4 28h1v1h-1zM5 28h1v1h-1zM6 28h1v1h-1zM8 28h1v1h-1zM11 28h1v1h-1zM13 28h1v1h-1zM14 28h1v1h-1zM15 28h1v1h-1zM16 28h1v1h-1zM18 28h1v1h-1zM21 28h1v1h-1zM22 28h1v1h-1zM26 28h1v1h-1zM27 28h1v1h-1zM28 28h1v1h-1zM30 28h1v1h-1zM2 29h1v1h-1zM8 29h1v1h-1zM11 29h1v1h-1zM14 29h1v1h-1zM18 29h1v1h-1zM19 29h1v1h-1zM21 29h1v1h-1zM22 29h1v1h-1zM23 29h1v1h-1zM24 29h1v1h-1zM26 29h1v1h-1zM29 29h1v1h-1zM2 30h1v1h-1zM3 30h1v1h-1zM4 30h1v1h-1zM5 30h1v1h-1zM6 30h1v1h-1zM7 30h1v1h-1zM8 30h1v1h-1zM10 30h1v1h-1zM13 30h1v1h-1zM15 30h1v1h-1zM17 30h1v1h-1zM19 30h1v1h-1zM22 30h1v1h-1zM23 30h1v1h-1zM24 30h1v1h-1zM25 30h1v1h-1zM26 30h1v1h-1zM29 30h1v1h-1z';

  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function dt(s) { var p = String(s || '').split('-'); return new Date(+p[0], (+p[1] || 1) - 1, +p[2] || 1); }
  function md(s) { var d = dt(s); return (d.getMonth() + 1) + '/' + d.getDate(); }
  function dow(s) { return DOW[dt(s).getDay()]; }
  function okImg(u) { return /^data:image\/(jpeg|png|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(String(u || '')) ? String(u) : ''; }
  function brand() { return global.BRAND || {}; }
  /* 문의처 (20261227i) — 알림장마다 적는 칸(v.contact) · 비어 있으면 연구소 기본 문구 · 전화번호는 누르면 전화 */
  var PHONE = /(0\d{1,2})-(\d{3,4})-(\d{4})/g;
  function telify(t) { return esc(t).replace(PHONE, function (m, a, b, c) { return '<a href="tel:' + a + b + c + '">' + m + '</a>'; }); }
  function contactHtml(v) {
    var c = String(v && v.contact || '').trim();
    if (c) return '<p class="wn-ask">궁금한 점은 <b>' + telify(c) + '</b> 로 물어봐 주세요</p>';
    var B = brand();
    if (!B.contactPhone) return '';
    return '<p class="wn-ask">궁금한 점은 <b>' + esc(B.contactName || '연구소') + '</b> <a href="tel:' + esc(B.contactTel || '') + '">' + esc(B.contactPhone) + '</a> 로 물어봐 주세요</p>';
  }
  function contactText(v) { var c = String(v && v.contact || '').trim(), B = brand(); return c || ((B.contactName || '연구소') + ' ' + (B.contactPhone || '')); }
  /* 공지 링크 (20261227i) — https:// 주소만 · 새 창 · 끝의 문장부호는 링크에서 뺌 (인쇄본은 글자 그대로) */
  function linkify(line) {
    return esc(line).replace(/https:\/\/[^\s<>"]+/g, function (u) {
      var tail = ''; var m = u.match(/[).,!?\]」』]+$/); if (m) { tail = m[0]; u = u.slice(0, -tail.length); }
      return '<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + u + '</a>' + tail;
    });
  }
  function qrSvg(px) {
    return '<svg class="wn-qr" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + QR_N + ' ' + QR_N + '" width="' + px + '" height="' + px + '" shape-rendering="crispEdges" role="img" aria-label="앱 입장 QR 코드"><rect width="' + QR_N + '" height="' + QR_N + '" fill="#fff"/><path d="' + QR_D + '" fill="#111"/></svg>';
  }
  function dayLabel(x) {
    return x.d2 && x.d2 !== x.d ? md(x.d) + '·' + dt(x.d2).getDate() : md(x.d);
  }
  function dowLabel(x) { return x.d2 && x.d2 !== x.d ? dow(x.d) + '·' + dow(x.d2) : dow(x.d); }
  /* 요일별 스케줄 — 날짜만 있고 갈래 · 지문 · 출처 · 쪽수 · 할 일이 모두 빈 줄은 「빈 줄」 (20261227j) */
  function filledDays(v) {
    return (v.days || []).filter(function (x) {
      return x && ['genre', 'title', 'source', 'pages', 'todo'].some(function (k) { return String(x[k] || '').trim(); });
    }).sort(function (a, b) { return String(a.d).localeCompare(String(b.d)); });
  }
  function isToday(x, today) { return !!today && (x.d === today || (x.d2 && x.d <= today && today <= x.d2)); }

  /* ---------- 러닝노트 칸 (학생 · 학부모 · 코치룸 미리보기 같은 그림) ---------- */
  function html(v, opt) {
    opt = opt || {};
    if (!v || v.none || !v.week) return '';
    var G = groups(v);
    var days = filledDays(v);   /* 20261227j — 내용 없는 줄은 빼고 · 하나도 없으면 「요일별 스케줄」 칸(제목 포함) 숨김 */
    var st = v.status || {};
    var nx = v.next && v.next.d ? '<b>' + esc(md(v.next.d)) + '(' + esc(dow(v.next.d)) + ')' + (v.next.start ? ' ' + esc(v.next.start) + (v.next.end ? ' ~ ' + esc(v.next.end) : '') : '') + '</b>' : '<b>반 일정대로</b>';
    var h = '<section class="wn" aria-label="이번 주 알림장"' + (opt.id ? ' id="' + esc(opt.id) + '"' : '') + '>' +
      '<header class="wn-h">' +
        '<p class="wn-k">📋 이번 주 알림장</p>' +
        '<h2 class="wn-t num">' + esc(md(v.week)) + '(' + esc(dow(v.week)) + ') ~ ' + esc(md(v.to)) + '(' + esc(dow(v.to)) + ')</h2>' +
        '<p class="wn-head">' + esc(v.head || '이번 주는 이렇게 달려요') + '</p>' +
        '<div class="wn-meta">' +
          '<div class="wn-m"><span>다음 수업</span>' + nx + '</div>' +
          '<div class="wn-m"><span>제출 마감</span><b>매일 밤 12시</b></div>' +
        '</div>' +
      '</header>';
    G.forEach(function (x) {
      if (x.g.k === 'gift') {
        h += '<div class="wn-sec wn-sec--gift"><h3 class="wn-s">' + x.g.t + '</h3><ul class="wn-items">' + x.list.map(function (it) {
          var cv = okImg(it.cover);
          return '<li class="wn-it wn-it--gift">' +
            (cv ? '<button type="button" class="wn-cover wn-cover--gift" data-wn-big="g" aria-label="' + esc(it.name + ' 사진 크게 보기') + '"><img src="' + esc(cv) + '" alt="" loading="lazy"></button>'
                : '<span class="wn-cover wn-cover--gift wn-cover--none" aria-hidden="true">🎁</span>') +
            '<div class="wn-ib"><span class="wn-tag wn-tag--gift">🎁 기타</span>' +
              '<b class="wn-in">' + esc(it.name) + '</b>' +
              (it.desc ? '<p class="wn-id">' + esc(it.desc) + '</p>' : '') +
            '</div></li>';
        }).join('') + '</ul></div>';
        return;
      }
      /* 필수 · 선택 · 정규 자료 한 칸 — 글자 · 모양은 20261227g 그대로 */
      h += '<div class="wn-sec wn-sec--' + x.g.k + '"><h3 class="wn-s">' + x.g.t + '</h3><ul class="wn-items">' + x.list.map(function (it, i) {
        var T = TAG[tagOf(it)], cv = okImg(it.cover);
        return '<li class="wn-it wn-it--' + tagOf(it) + '">' +
          (cv ? '<button type="button" class="wn-cover" data-wn-big="' + i + '" aria-label="' + esc(it.name + ' 표지 크게 보기') + '"><img src="' + esc(cv) + '" alt="" loading="lazy"></button>'
              : '<span class="wn-cover wn-cover--none" aria-hidden="true">' + T.p + '</span>') +
          '<div class="wn-ib"><span class="wn-tag wn-tag--' + tagOf(it) + '">' + T.p + ' ' + T.t + '</span><small class="wn-tsub">' + T.s + '</small>' +
            '<b class="wn-in">' + esc(it.name) + '</b>' +
            (it.desc ? '<p class="wn-id">' + esc(it.desc) + '</p>' : '') +
            (it.pages ? '<p class="wn-ip num">' + esc(it.pages) + '</p>' : '') +
          '</div></li>';
      }).join('') + '</ul></div>';
    });
    if (days.length) {
      h += '<div class="wn-sec"><h3 class="wn-s">요일별 스케줄</h3><ol class="wn-days">' + days.map(function (x) {
        var s = st[x.d] || '', now = isToday(x, v.today);
        var mark = s === 'done' ? '<span class="wn-st wn-st--done">✓ 냈어요</span>' : s === 'todo' ? '<span class="wn-st wn-st--todo">아직이에요</span>' : '<span class="wn-st"></span>';
        var sub = [x.source ? esc(x.source) : '', x.pages ? '<span class="wn-nw">과제집 ' + esc(x.pages) + '</span>' : ''].filter(Boolean).join(' · ');
        return '<li class="wn-day' + (now ? ' is-today' : '') + '"' + (now ? ' aria-current="date"' : '') + '>' +
          '<div class="wn-dd num"><b>' + esc(dayLabel(x)) + '</b><span>' + esc(dowLabel(x)) + (now ? ' · 오늘' : '') + '</span></div>' +
          '<div class="wn-db">' + (x.genre ? '<span class="wn-g">' + esc(x.genre) + '</span>' : '') + '<b class="wn-dt">' + esc(x.title || '') + '</b>' +
            (sub ? '<small class="wn-dsub num">' + sub + '</small>' : '') + (x.todo ? '<p class="wn-todo">' + esc(x.todo) + '</p>' : '') + '</div>' +
          mark + '</li>';
      }).join('') + '</ol><p class="wn-foot">하루 과제는 그날 밤 12시까지 앱에 인증해 주세요. ✓ 표시는 앱 기록으로 자동으로 바뀌어요.</p></div>';
    }
    var nt = String(v.notice || '').trim();
    h += '<div class="wn-sec wn-sec--notice"><h3 class="wn-s">공지</h3>' +
      (nt ? '<div class="wn-notice">' + nt.split(/\r?\n/).map(function (l) { return l.trim() ? '<p>' + linkify(l) + '</p>' : ''; }).join('') + '</div>' : '<p class="wn-notice wn-notice--none">이번 주 공지는 따로 없어요.</p>') +
      contactHtml(v) + '</div>';
    return h + '</section>';
  }

  /* 표지 크게 — 화면 가운데 · 바깥 · 닫기로 닫힘 */
  var LAST = null;
  function big(src, name) {
    var o = document.createElement('div');
    o.className = 'wn-big'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-label', (name || '자료') + ' 표지');
    o.innerHTML = '<figure class="wn-big__f"><img src="' + esc(src) + '" alt="' + esc((name || '') + ' 표지') + '"><figcaption>' + esc(name || '') + '</figcaption></figure><button type="button" class="wn-big__x" aria-label="닫기">닫기 ✕</button>';
    o.addEventListener('click', function (e) { if (e.target === o || e.target.closest('.wn-big__x')) o.remove(); });
    document.body.appendChild(o);
    var b = o.querySelector('.wn-big__x'); if (b && b.focus) b.focus();
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-wn-big]');
    if (!b) return;
    /* 누른 표지 그림 그대로 크게 (data: 그림만) · 이름은 그 자료 줄에서 */
    var im = b.querySelector('img'), src = okImg(im && im.getAttribute('src'));
    var row = b.closest('.wn-it'), nm = row && row.querySelector('.wn-in') ? row.querySelector('.wn-in').textContent : '';
    if (src) { e.preventDefault(); big(src, nm); }
  });
  function bindAll(root, v) { root = root || (typeof document !== 'undefined' ? document : null); if (!root || !root.querySelectorAll) return; var l = root.querySelectorAll('.wn'); for (var i = 0; i < l.length; i++) l[i].__wn = v; }

  /* ---------- 러닝노트 홈 맨 위 (hub.js topHtml) ---------- */
  var S = { code: '', v: null, busy: false };
  function top(code, rpc) {
    if (!code) return '';
    if (S.code !== code) { S = { code: code, v: null, busy: false }; }
    if (!S.v && !S.busy && typeof rpc === 'function') {
      S.busy = true;
      Promise.resolve().then(function () { return rpc('week_note_view', { p_code: code }); }).then(function (v) {
        if (S.code !== code) return;
        S.busy = false; S.v = v && v.ok ? v : { none: true };
        if (!S.v.none && global.HubHome && HubHome.refresh) HubHome.refresh();
      }, function () { if (S.code === code) { S.busy = false; S.v = { none: true }; } });
    }
    if (!S.v || S.v.none) return '';
    LAST = S.v;
    setTimeout(function () { bindAll(document, S.v); }, 0);
    return html(S.v);
  }

  /* ---------- 인쇄본 — 반 공용 A4 한 장 (학생 정보 · 제출 기록 없음) ---------- */
  function printDoc(v, cls) {
    var B = brand();
    var G = groups(v), hasGift = G.some(function (x) { return x.g.k === 'gift'; });
    var days = filledDays(v);   /* 20261227j — 내용 없는 줄은 빼고 · 하나도 없으면 「요일별 스케줄」 칸(제목 포함) 숨김 */
    var nt = String(v.notice || '').trim();
    var css =
      '@page{size:A4 portrait;margin:10mm 11mm}' +
      '*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff}' +
      'body{font-family:"Pretendard","Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif;color:#1d1640;-webkit-print-color-adjust:exact;print-color-adjust:exact;font-size:11.5px;line-height:1.45}' +
      '.pg{width:188mm;margin:0 auto}' +
      '.ph{display:flex;align-items:center;gap:12px;padding:0 0 8px;border-bottom:3px solid #5A3FD0}' +
      '.ph img{height:34px;width:auto}.ph .k{font-size:11px;color:#5A3FD0;font-weight:800;letter-spacing:.08em;margin:0}' +
      '.ph h1{margin:0;font-size:24px;font-weight:900;letter-spacing:-.02em;color:#2A1E73}.ph .r{margin-left:auto;text-align:right}' +
      '.ph .c{font-size:14px;font-weight:800;margin:0}.ph .w{font-size:13px;margin:2px 0 0;font-weight:700;color:#4A34B8}' +
      '.hd{margin:8px 0 10px;padding:8px 12px;border-radius:10px;background:#F3EFFF;border-left:5px solid #5A3FD0;font-size:13.5px;font-weight:800}' +
      'h2{font-size:13px;margin:12px 0 6px;color:#2A1E73;display:flex;align-items:center;gap:6px}h2:before{content:"";width:6px;height:14px;border-radius:2px;background:#5A3FD0}' +
      '.its{display:grid;gap:8px}' +
      '.it{display:flex;gap:8px;padding:8px;border:1px solid #DDD5FA;border-radius:10px;break-inside:avoid}' +
      '.it img,.it .nc{width:62px;height:86px;object-fit:cover;border-radius:4px;border:1px solid #ccc;flex:none;display:grid;place-items:center;font-size:24px;color:#5A3FD0}' +
      '.tg{display:inline-block;font-size:11px;font-weight:900;padding:2px 7px;margin-bottom:3px}' +
      '.tg--must{background:#5A3FD0;color:#fff;border:2px solid #2A1E73;border-radius:4px}' +
      '.tg--opt{background:#fff;color:#4A34B8;border:2px dashed #5A3FD0;border-radius:999px}' +
      '.tg--book{background:#EEF0F6;color:#1d1640;border:3px double #1d1640;border-radius:0}' +
      (hasGift ? '.it--gift{border:2px dotted #C2416B;background:#FFF5F8}' +
        '.tg--gift{background:#FFE4EC;color:#8E1F47;border:2px dotted #C2416B;border-radius:8px}' : '') +
      '.it b{display:block;font-size:12px;word-break:keep-all;overflow-wrap:anywhere}.it p{margin:2px 0 0;font-size:10.5px;color:#4b4566}' +
      'table{width:100%;border-collapse:collapse;font-size:11px}th,td{border:1px solid #CFC6F2;padding:5px 6px;vertical-align:middle;text-align:left}' +
      'th{background:#EFEAFE;color:#2A1E73;font-weight:800;font-size:10.5px}td.d{white-space:nowrap;font-weight:800;text-align:center}td.d small{display:block;font-weight:600;color:#5A3FD0}' +
      'td.g{white-space:nowrap;text-align:center}td.ck{text-align:center;width:46px}.o{display:inline-block;width:18px;height:18px;border:2px solid #5A3FD0;border-radius:50%}' +
      'tr:nth-child(even) td{background:#FBFAFF}' +
      '.bt{display:grid;grid-template-columns:1fr auto;gap:12px;margin-top:10px;align-items:start}' +
      '.nb{border:1px solid #DDD5FA;border-radius:10px;padding:8px 10px}.nb p{margin:0 0 3px}.dl{font-weight:900;color:#2A1E73}' +
      '.qr{text-align:center;font-size:10px;font-weight:700;color:#2A1E73}.qr svg{display:block;margin:0 auto 3px;border:1px solid #DDD5FA;border-radius:6px}' +
      '.ft{margin-top:8px;padding-top:6px;border-top:1px solid #DDD5FA;font-size:10.5px;color:#4b4566;display:flex;justify-content:space-between}' +
      '@media screen{body{background:#ECE9F6;padding:16px 0}.pg{background:#fff;padding:10mm 11mm;width:210mm;min-height:297mm;box-shadow:0 4px 20px rgba(40,20,120,.18)}}';
    var body =
      '<div class="pg" id="pg">' +
        '<header class="ph">' + (B.logoUrl ? '<img src="' + esc(B.logoUrl) + '" alt="" onerror="this.remove()">' : '') +
          '<div><p class="k">' + esc((B.brandName || '마라톤국어') + ' · ' + (B.tagline || '')) + '</p><h1>이번 주 알림장</h1></div>' +
          '<div class="r"><p class="c">' + esc(cls || v.class || '') + '</p><p class="w">' + esc(md(v.week)) + '(' + esc(dow(v.week)) + ') ~ ' + esc(md(v.to)) + '(' + esc(dow(v.to)) + ')</p></div></header>' +
        '<p class="hd">' + esc(v.head || '이번 주는 이렇게 달려요') + '</p>' +
        G.map(function (x) {
          var cols = ' style="grid-template-columns:repeat(' + Math.max(1, Math.min(3, x.list.length)) + ',1fr)"';
          if (x.g.k === 'gift') return '<h2>' + x.g.t + '</h2><div class="its its--gift"' + cols + '>' + x.list.map(function (it) {
            var cv = okImg(it.cover);
            return '<div class="it it--gift">' + (cv ? '<img src="' + esc(cv) + '" alt="">' : '<span class="nc">🎁</span>') +
              '<div><span class="tg tg--gift">🎁 기타</span><b>' + esc(it.name) + '</b>' + (it.desc ? '<p>' + esc(it.desc) + '</p>' : '') + '</div></div>';
          }).join('') + '</div>';
          return '<h2>' + x.g.t + '</h2><div class="its"' + cols + '>' + x.list.map(function (it) {
            var T = TAG[tagOf(it)], cv = okImg(it.cover);
            return '<div class="it">' + (cv ? '<img src="' + esc(cv) + '" alt="">' : '<span class="nc">' + T.p + '</span>') +
              '<div><span class="tg tg--' + tagOf(it) + '">' + T.p + ' ' + T.t + '</span><b>' + esc(it.name) + '</b>' +
              (it.desc ? '<p>' + esc(it.desc) + '</p>' : '') + (it.pages ? '<p>' + esc(it.pages) + '</p>' : '') + '<p><i>' + T.s + '</i></p></div></div>';
          }).join('') + '</div>';
        }).join('') +
        (days.length ? '<h2>요일별 스케줄 — 다 하면 ○ 에 체크해 주세요</h2><table><thead><tr><th>날짜</th><th>갈래</th><th>지문</th><th>출처</th><th>쪽수</th><th>할 일</th><th>체크</th></tr></thead><tbody>' +
          days.map(function (x) {
            return '<tr><td class="d">' + esc(dayLabel(x)) + '<small>' + esc(dowLabel(x)) + '</small></td><td class="g">' + esc(x.genre || '') + '</td><td><b>' + esc(x.title || '') + '</b></td><td>' + esc(x.source || '') + '</td><td class="g">' + esc(x.pages || '') + '</td><td>' + esc(x.todo || '') + '</td><td class="ck"><span class="o"></span></td></tr>';
          }).join('') + '</tbody></table>' : '') +
        '<div class="bt"><div class="nb"><p class="dl">⏰ 제출 마감 — 매일 밤 12시까지 앱에 인증해 주세요</p>' +
          (nt ? nt.split(/\r?\n/).map(function (l) { return l.trim() ? '<p>' + esc(l) + '</p>' : ''; }).join('') : '<p>이번 주도 하루 한 지문, 끝까지 함께 달려 주세요.</p>') + '</div>' +
          '<div class="qr">' + qrSvg(86) + '앱 들어가기</div></div>' +
        '<footer class="ft"><span>' + esc(B.brandName || '마라톤국어') + ' · ' + esc(B.mottoShort || '') + '</span><span>문의 ' + esc(contactText(v)) + '</span></footer>' +
      '</div>';
    /* A4 한 장에 꼭 — 넘치면 줄여서 맞춘다(글자 · 표지 함께) */
    var fit = '<script>(function(){function f(){var p=document.getElementById("pg");if(!p)return;p.style.zoom="";var max=' + Math.round((297 - 20) * 96 / 25.4) + ';' +
      'var h=p.scrollHeight;if(window.matchMedia&&!matchMedia("print").matches){var cs=getComputedStyle(p);h-=parseFloat(cs.paddingTop)+parseFloat(cs.paddingBottom);}' +
      'if(h>max){p.style.zoom=String(Math.max(0.55,Math.floor(max/h*100)/100));}document.documentElement.setAttribute("data-fit",p.style.zoom||"1");}' +
      'if(document.readyState==="complete")f();else window.addEventListener("load",f);window.addEventListener("beforeprint",f);window.__wnFit=f;})();<\/script>';
    return '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>' + esc('이번 주 알림장 · ' + (cls || v.class || '') + ' · ' + md(v.week) + ' ~ ' + md(v.to)) + '</title><style>' + css + '</style></head><body>' + body + fit + '</body></html>';
  }

  global.WeekNote = { html: html, top: top, printDoc: printDoc, bind: bindAll, TAG: TAG, GROUPS: GROUPS, tagOf: tagOf, APP_URL: APP_URL, _s: function () { return S; } };
})(typeof window !== 'undefined' ? window : globalThis);
