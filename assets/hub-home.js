/* ============================================================
   hub-home.js — 러닝노트(/me) 홈 + 게임 프로필 + 캐릭터 고르기 + 내 사진 올리기 (20261110b)

   위에서 아래로 — 프로필 카드(캐릭터 · 레벨 · XP 막대 · 숫자 4개) → 이번 주 퀘스트 → 새 레포트 → 최근 모의고사 레포트 1개
                    → 「🏅 내 배지」(주간 배지 · 월간 배지 · 누르면 펼침) → 최근 수업 영상 1개
   새 데이터는 모으지 않는다 — 앱 과제 기록(hub.js appData) · 공개 레포트 · 모의고사 저장본 · 배지(주간 · 월간) · 수업 영상만
   XP · 레벨 · 해금은 game.js 한 곳. 다른 학생과 비교 · 순위 없음. 상담 · 약속 · 금액 · 번호 · 모의고사 점수 그래프 · 얼굴 사진은 여기 없다
   (내 사진은 올릴 때 이 기기에서 만든 미리보기만 잠깐 — 서버 사진 주소는 받지 않는다)
   고른 캐릭터 · 꾸미기 · 이미 본 레벨 · 이미 본 퍼펙트는 학생 기록(student_game · migration-093) — 093 전이면 이 기기에만
   내 사진은 035 의 student_profile(직원만 읽음) — me_photo_save 로 올리고 지운다 · 서버 사진은 이 화면에 오지 않는다
   ============================================================ */
(function (global) {
  'use strict';

  var G = function () { return global.Game; };
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  var DOWK = ['일', '월', '화', '수', '목', '금', '토'];
  function md(iso) { return (+iso.slice(5, 7)) + '/' + (+iso.slice(8, 10)); }
  function mdw(iso) { return md(iso) + '(' + DOWK[new Date(iso + 'T00:00:00Z').getUTCDay()] + ')'; }
  function store(k, v) {
    if (global.AppHome && global.AppHome.on && global.AppHome.key) k = global.AppHome.key(k);   /* 앱 홈 상자 — 저장 이름에 학생 코드 대신 짧은 해시 (20261216e) */
    try { if (v === undefined) return global.localStorage.getItem(k); if (v === null) global.localStorage.removeItem(k); else global.localStorage.setItem(k, v); } catch (e) {}
    return null;
  }
  function reduced() { try { return !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } }

  var H = null;   /* 지금 홈 { host, ctx, prof, g, q, open } */

  /* ---------- 프로필 ---------- */
  function localProf(code) { try { return JSON.parse(store('mhub.gm.' + code) || 'null') || {}; } catch (e) { return {}; } }
  function loadProfile(ctx) {
    var local = localProf(ctx.code);
    var role = ctx.role === 'student' || (!ctx.role && ctx.canWrite);
    return Promise.resolve().then(function () { return ctx.rpc('hub_profile', { p_code: ctx.code }); }).then(function (p) {
      if (!p || typeof p !== 'object') return Object.assign({ can_edit: role && !ctx.preview, local: true }, local);
      /* 학부모 링크는 저장하지 못한다 — 이미 본 레벨 · 퍼펙트는 이 기기 것과 큰 쪽 (연출은 기기마다 한 번) */
      p.seen_level = Math.max(Number(p.seen_level) || 0, Number(local.seen_level) || 0);
      if (String(local.seen_perfect || '') > String(p.seen_perfect || '')) p.seen_perfect = local.seen_perfect;
      return p;
    }, function () { return Object.assign({ can_edit: role && !ctx.preview, local: true }, local); });
  }
  function saveProfile(patch) {
    var ctx = H.ctx;
    Object.assign(H.prof, patch);
    var keep = { char: H.prof.char, frame: H.prof.frame, prop: H.prof.prop, seen_level: H.prof.seen_level, seen_perfect: H.prof.seen_perfect };
    store('mhub.gm.' + ctx.code, JSON.stringify(keep));
    if (H.prof.local || ctx.preview) return Promise.resolve({ ok: true, local: true });
    return Promise.resolve().then(function () { return ctx.rpc('hub_profile_save', { p_code: ctx.code, p: patch }); })
      .then(function (r) { return r || { ok: false }; }, function () { return { ok: false }; });
  }

  /* ---------- 그리기 ---------- */
  function statTile(icon, n, label, extra) {
    return '<div class="gm-stat' + (extra || '') + '"><span class="gm-stat__n num">' + icon + ' ' + n + '</span><span class="gm-stat__l">' + esc(label) + '</span></div>';
  }
  /* 숫자가 0 이면 기죽지 않게 — 「오늘 내면 🔥1일 시작!」 · 「이번 주 첫 주간 배지 도전!」 (학부모 링크는 학부모 시점 · 20261110d) */
  function zeroTile(kind) {
    var pa = isParent();
    var t = kind === 'streak' ? (pa ? '오늘 제출하면 🔥1일 시작' : '오늘 내면 🔥1일 시작!') : (pa ? '이번 주 첫 주간 배지 도전 중' : '이번 주 첫 주간 배지 도전!');
    return '<div class="gm-stat gm-stat--zero" data-gm-zero="' + kind + '"><span class="gm-stat__z">' + esc(t) + '</span><span class="gm-stat__l">' + (kind === 'streak' ? '연속 제출' : '주간 배지') + '</span></div>';
  }
  function isParent() { return !!H && H.ctx.role === 'parent'; }
  var LV_ICON = ['🌱', '👟', '⚡', '🏃', '🥈', '🥇', '🏆'];

  /* ---------- 끊기 싫게 (20261203b · migration-135 스위치 note_keep · 기본 꺼짐) ----------
     level — 「레벨은 이렇게 올라요」 펼치기: game.js 의 RULES · LEVELS 를 그대로 꺼내 보여 준다(새 계산 없음)
     start — 이름 아래 「마라톤 시작 N일째 · 첫 기록 2026.11.3」: 앱 기록상 첫 제출일(이전 기록 data.old 포함)
     keep  — 「지금까지 쌓은 것」 한 줄 + 다음 한 걸음(오늘 내면 🔥N+1일 · 다음 레벨 · 주간 배지까지)
     순위 · 비교 · 금액 · 환급 기준은 없다. 그리다 오류가 나면 그 칸만 빼고(예전 화면) 종류만 기록(hub_note_err) */
  function flag(k) { try { var f = H && H.ctx && H.ctx.flags ? H.ctx.flags() : null; return !!(f && f[k] === true); } catch (e) { return false; } }
  function safe(kind, fn) {
    try { return fn() || ''; }
    catch (e) { try { if (H && H.ctx && H.ctx.noteErr) H.ctx.noteErr('ui_' + kind); } catch (e2) {} return ''; }
  }
  function isoOk(v) { return /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')); }
  function kstDay(v) { var t = Date.parse(String(v || '')); return isFinite(t) ? new Date(t + 9 * 3600000).toISOString().slice(0, 10) : ''; }
  function dayN(from, to) { return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000) + 1; }
  function dotDate(iso) { return iso.slice(0, 4) + '.' + (+iso.slice(5, 7)) + '.' + (+iso.slice(8, 10)); }
  /* 앱 기록상 첫 제출일 — 지금 기록 + 이전 기록(data.old) 의 제출 시각 · 낸 날 칸(정시 · 늦게) 중 가장 이른 날 · 오늘 뒤는 빼고 */
  function firstRec() { return H && global.NoteStats ? NoteStats.firstDay(H.data, H.ctx.today) : ''; }      /* 한 곳(note-stats.js · 20261205a) */
  /* 여러 화면에 같이 나오는 값 (note-stats.js · 20261205a) — 배지는 서버 목록(받는 중 「…」)
     연속은 반이 바뀌어도 이어서(NoteStats.streakAll · 서버 146 _note_streak 와 같은 규칙 · 코치룸 「연속」과 같은 값 · 20261206a) */
  function NS() { return global.NoteStats; }
  function streakV() { return NS() ? NS().streak(H.data, H.ctx.today, H.g) : H.g ? H.g.streak : null; }
  function badgeTxt() { var b = badgeN(); return NS() ? NS().show(b, !!H.bdgWait) : String(b == null ? 0 : b); }
  /* 끝난(종강 · 보관) 현강 반 「완주 기록」 (20261216c · hub.js ctx.ended) — { name, from, to, next } · 아니면 null */
  function endOf() { try { return H && H.ctx && H.ctx.ended ? H.ctx.ended() || null : null; } catch (e) { return null; } }
  function endBest() { return H && H.g && +H.g.best > 0 ? +H.g.best : 0; }
  function startHtml() {
    if (endOf()) return '';                                                           /* 끝난 반 — 「시작 N일째」 없음 */
    var f = firstRec(), t = H.ctx.today;
    if (!f || !isoOk(t)) return '';
    return '<span class="gm-start num" id="gmStart">🏁 마라톤 시작 <b>' + dayN(f, t) + '일째</b> · 첫 기록 ' + esc(dotDate(f)) + '</span>';
  }
  /* 「레벨은 이렇게 올라요」 → XP 줄 옆 ⓘ 작은 창 (20261217e · 팀 피드백) — 같은 규칙 · 같은 표(RULES · LEVELS 그대로) · 글자만 */
  function levelTip(lv) {
    var R = G().RULES, L = G().LEVELS;
    var t = ['과제 1개 제출 +' + R.hw + ' XP' + (R.late === R.hw ? ' (늦게 내도 같아요)' : ' · 늦게 내면 +' + R.late + ' XP'),
             '주간 배지(그 주 과제를 모두 냄) +' + R.perfect + ' XP',
             '연속 제출 ' + R.streakEvery + '일마다 +' + R.streakBonus + ' XP (주말 · 과제 없던 날은 건너뜀)',
             'XP는 줄지 않아요'];
    L.forEach(function (x) { t.push('Lv.' + (x.i + 1) + ' ' + x.name + ' · ' + x.xp + ' XP' + (x.i === lv.i ? ' ← 지금' : '')); });
    return global.InfoTip ? InfoTip.btn(t.join('\n'), '레벨') : '';
  }
  function startShort() {
    if (endOf()) return '';
    var f = firstRec(), t = H.ctx.today;
    return f && isoOk(t) ? '<span class="gm-start num" id="gmStart"> · 마라톤 ' + dayN(f, t) + '일째</span>' : '';
  }
  function moreHw(toNext) { var hw = +G().RULES.hw || 10; return Math.ceil(toNext / hw); }
  function levelInfoHtml(lv) {
    var R = G().RULES, L = G().LEVELS;
    return '<details class="gm-lvinfo" id="gmLvInfo"' + (H.lvOpen ? ' open' : '') + '><summary>레벨은 이렇게 올라요</summary>' +
      '<ul class="gm-lvinfo__r">' +
        '<li>과제 1개 제출 <b class="num">+' + R.hw + ' XP</b>' + (R.late === R.hw ? ' · 늦게 내도 같아요' : ' · 늦게 내면 <b class="num">+' + R.late + ' XP</b>') + '</li>' +
        '<li>주간 배지 — 한 주(수업일 ~ 다음 수업 전날) 과제가 있던 평일을 모두 내면 <b class="num">+' + R.perfect + ' XP</b></li>' +
        '<li>연속 제출 ' + R.streakEvery + '일마다 <b class="num">+' + R.streakBonus + ' XP</b> (주말 · 과제 없던 날 · 면제는 건너뛰어요)</li>' +
        '<li>XP는 줄지 않아요 · ' + (lite() ? '지금까지 낸 앱 과제 기록으로 세요' : '이번 반 앱 과제 기록으로 세요') + '</li>' +   /* 온라인 — 값(앱 기록 전체)에 맞는 말 (20261206a) */
      '</ul>' +
      '<table class="gm-lvinfo__t"><thead><tr><th>레벨</th><th>이름</th><th>필요 XP</th></tr></thead><tbody>' +
        L.map(function (x) {
          return '<tr' + (x.i === lv.i ? ' class="is-me"' : '') + '><td class="num">' + LV_ICON[x.i] + ' Lv.' + (x.i + 1) + '</td><td>' + esc(x.name) + '</td><td class="num">' + x.xp + '</td></tr>';
        }).join('') +
      '</tbody></table>' +
      '<p class="gm-lvinfo__n num">' + (lv.next ? esc(lv.next) + '까지 ' + lv.toNext + ' XP · 과제 약 ' + moreHw(lv.toNext) + '개 더' : '최고 레벨이에요') + '</p>' +
    '</details>';
  }
  /* 오늘 과제가 있고 아직 안 냄 */
  function todayOpen() {
    var t = H.ctx.today;
    if (!isoOk(t)) return false;
    if (H.q && H.q.cells) { var c = H.q.cells.filter(function (x) { return x.date === t; })[0]; if (c) return c.state === 'today'; }
    var d = H.data;
    if (!d) return false;
    if (global.AppWeek && AppWeek.normalize) d = AppWeek.normalize(d);
    var w = new Date(t + 'T00:00:00Z').getUTCDay();
    if (global.AppWeek && AppWeek.isWeekend ? AppWeek.isWeekend(t) : w === 0 || w === 6) return false;
    return (d.calendar || []).some(function (c) { return c && c.date === t && c.status === 'none' && !(global.AppWeek && AppWeek.restDay && AppWeek.restDay(d, c)); });   /* 쉬는 날 빼고 (규칙이 켜졌을 때만 · 20261229d) */
  }
  /* 지금까지 낸 날 — 한 곳(NoteStats.doneAll · 주중 · 지난 반 기록까지 · 20261206c) · 분석 탭 · 배지 탭 같은 값 */
  function doneV() {
    /* 20261225g — 끝난 반 · 미수강 「완주 기록」은 아래 기간 요약 「과제 n/m일」과 같은 셈(hub.js endSum · 그 기간 평일 · 수강 시작일부터 · 낸 기록으로 채운 날 포함)
       — 예전엔 학생 카드 「낸 날」만 날짜 칸 전부(옛 기록 · 시작일 앞 포함)로 세어 「낸 날 25일」과 「과제 14/24일」이 달랐다 */
    if (endOf() && H.ctx.frontSum && H.data) { try { var e = H.ctx.frontSum(H.data); if (e && e.done != null) return e.done; } catch (x) { /* 아래 예전 값 */ } }
    var v = NS() && NS().doneAll ? NS().doneAll(H.data, H.ctx.today) : null; return v != null ? v : H.g ? H.g.total : 0;
  }
  function badgeN() { var x = NS() ? NS().badges(H.badges) : null; return x ? x.total : null; }
  function keepHtml() {
    var g = H.g;
    if (!g || H.loading || !H.data) return '';
    var E = endOf();
    /* 20261217e (팀 피드백) — 이름 「누적 기록」 · 다른 칸과 겹치는 숫자(시작 n일째 · 낸 날 · 배지 · 다음 한 걸음) 빼고 「최장 연속 n일」 한 줄만 */
    var best = E ? endBest() : lite() ? Math.max(g.best, streakV() || 0) : g.best;
    if (!best) return '';
    return '<div class="gm-keep" id="gmKeep"><p class="gm-keep__h">누적 기록</p><p class="gm-keep__s num">최장 연속 ' + best + '일</p></div>';
  }
  /* ---------- 온라인 첫 화면 간결하게 (20261204i · 원장 확정 시안 · 학생 · 학부모 같게 · 현강은 그대로) ----------
     ① 학생 카드(보라) — 마라토니 · 「학부모용 · 반 이름」 · 이름 · 「🏁 마라톤 N일째 · 🏆 Lv.N 레벨이름」 · 「🔥 N일 연속」「⭐ 배지 N」
     ② 「📊 12월 과제 요약 (12/1~12/31)」 원형 3개 · 한 줄 요약 · 이번 주 한 줄 (hub.js front)
     ③ 「👉 눌러서 자세히 보기」 바로가기 4개(2×2) — 달력 · 학습 분석 · 배지 · 완주증 · 풀이 흔적(앱 링크)
     나머지는 탭으로 옮김(지우지 않음) — 달력 탭(완주 현황 · 달력) · 기록 탭 · 분석 탭(학습 분석 · 능력치) · 배지 탭(레벨 · 배지 · 완주증 · 우수 수행) */
  function lite() { return !!(H && isOnline() && runOn() && H.ctx.front); }
  /* 지금 반 이름 — 한 곳(NoteStats.className) · 반 목록 첫 칸(이름순이라 지난 반)이 아니라 학생 기록의 지금 반 (20261205a) */
  function clsName() {
    var st = H.ctx.student || {}, m = H.ctx.mode ? H.ctx.mode() : null;
    if (endOf()) return endOf().name;
    return NS() ? NS().className(st, m, H.ctx.today) : st.class_name || '';
  }
  /* 루틴 「상위 N%」 꼬리표 (20261206b) — 온라인 홈 학생 카드 꼬리표 줄에 가장 좋은 항목 하나만 · 상위 30% 밖 · 받기 전이면 없음
     20261227m (migration-236 · 원장 결정 23 「가」안) — 현강 홈(gm-home--hyeon)도 같은 꼬리표 · 온라인 학생과 한 집단(서버 _routine_pct_all)
     · 상위 10% 안(서버가 그 항목 순위 r · 인원 n 을 보낼 때만)이면 「n명 중 n위」 · 밖이면 「상위 n%」 (정밀 분석 rankTxt 와 같은 규칙 · 루틴 항목만 · 성적 항목 없음) */
  function tagOn() { return lite() || !(isOnline() && runOn()); }   /* 온라인 첫 화면 · 현강 홈(paint 의 else 갈래)만 — 예전 온라인 긴 화면은 그대로 없음 */
  function heroTag() {
    if (endOf()) return '';
    var t = tagOn() && NS() && NS().routineBest ? NS().routineBest(H.rpct) : null;
    if (!t) return '';
    var rk = H.rpct && H.rpct.rank && typeof H.rpct.rank === 'object' ? H.rpct.rank[t.key] : null, r = rk ? +rk.r : 0, n = rk ? +rk.n : 0;
    var txt = r >= 1 && n >= 30 && r === Math.floor(r) && r <= Math.max(1, Math.round(n * 0.1)) ? t.label + ' ' + n.toLocaleString('ko-KR') + '명 중 ' + r + '위' : t.text;
    return '<span id="gmHeroTag" class="gm-hero__tag">' + esc(txt) + '</span>';
  }
  function heroHtml() {
    var c = H.ctx, st = c.student || {}, g = H.g, lv = g ? g.level : G().levelOf(0), f = firstRec(), b = badgeN();
    var base = (c.base || '../assets/chars/');
    var role = c.role ? (c.role === 'student' ? '학생용' : '학부모용') : '';
    var E = endOf();
    if (E) return '<section class="gm-hero gm-hero--end" id="gmHero" aria-label="' + esc((st.name || '') + ' 학생 카드') + '">' +       /* 끝난 반 — 「🏁 반 완주 기록 · 기간」 · 낸 날 · 배지 (마라톤 N일째 · 연속 없음 · 20261216c) */
      '<img class="gm-hero__ava" src="' + esc(base + 'maratoni-s.png') + '" alt="마라토니" width="84" height="84">' +   /* 카드용 작은 그림 256px · 10KB (20261217d · 원본 512px 134KB) */
      '<div class="gm-hero__t">' +
        '<p class="gm-hero__k">' + esc([role, E.name].filter(Boolean).join(' · ')) + '</p>' +
        '<b class="gm-hero__n">' + esc(st.name || '') + '</b>' +
        '<p class="gm-hero__l num" id="gmHeroEnd">완주 기록 · ' + esc(md(E.from) + '~' + md(E.to)) + ' · Lv.' + (lv.i + 1) + ' ' + esc(lv.name) + '</p>' +
        '<p class="gm-hero__c num"><span id="gmHeroDone">낸 날 ' + (H.loading && NS() ? NS().WAIT : H.data ? doneV() : 0) + '일</span></p>' +   /* 배지 수는 「내 배지」에만 (20261217e) */
      '</div>' +
      (global.HubShare && !c.preview ? '<span class="gm-hero__sh">' + HubShare.btnHtml('home') + '</span>' : '') +
    '</section>';
    return '<section class="gm-hero" id="gmHero" aria-label="' + esc((st.name || '') + ' 학생 카드') + '">' +
      '<img class="gm-hero__ava" src="' + esc(base + 'maratoni-s.png') + '" alt="마라토니" width="84" height="84">' +
      '<div class="gm-hero__t">' +
        '<p class="gm-hero__k">' + esc([role, clsName()].filter(Boolean).join(' · ')) + '</p>' +
        '<b class="gm-hero__n">' + esc(st.name || '') + '</b>' +
        /* 20261217e (팀 피드백) — 이모지 없이 「마라톤 n일째 · Lv.n 이름」 · 🔥 연속만 남김(배지 수는 내 정보 「내 배지」에만) */
        '<p class="gm-hero__l num">' + (f && isoOk(c.today) ? '마라톤 ' + dayN(f, c.today) + '일째 · ' : '') + 'Lv.' + (lv.i + 1) + ' ' + esc(lv.name) + '</p>' +
        '<p class="gm-hero__c num"><span id="gmHeroStreak">🔥 ' + (H.loading && NS() ? NS().WAIT : H.data ? streakV() || 0 : 0) + '일 연속</span>' + heroTag() + '</p>' +
      '</div>' +
      (global.HubShare && !c.preview ? '<span class="gm-hero__sh">' + HubShare.btnHtml('home') + '</span>' : '') +
    '</section>';
  }
  /* 결산 보기 이름 카드 (20261211e · f) — 지금 반 이름 또는 「2026 마라톤」 · 레벨 · 배지만(연속 · 마라톤 N일째 없음) */
  function yearHeroHtml(label) {
    var c = H.ctx, st = c.student || {}, lv = H.g ? H.g.level : G().levelOf(0);
    var role = c.role ? (c.role === 'student' ? '학생용' : '학부모용') : '';
    return '<section class="gm-hero gm-hero--year" id="gmHero" aria-label="' + esc((st.name || '') + ' 학생 카드') + '">' +
      '<img class="gm-hero__ava" src="' + esc((c.base || '../assets/chars/') + 'maratoni-s.png') + '" alt="마라토니" width="84" height="84">' +
      '<div class="gm-hero__t">' +
        '<p class="gm-hero__k">' + esc([role, label].filter(Boolean).join(' · ')) + '</p>' +
        '<b class="gm-hero__n">' + esc(st.name || '') + '</b>' +
        '<p class="gm-hero__l num">Lv.' + (lv.i + 1) + ' ' + esc(lv.name) + '</p>' +
        (badgeN() ? '<p class="gm-hero__c num"><span id="gmHeroBadge">배지 ' + badgeTxt() + '</span></p>' : '') +     /* 배지 0개면 숨김 (20261217e) */
      '</div></section>';
  }
  function frontHtml() {
    if (H.loading || !H.data) return runHtml();                       /* 불러오는 중 · 실패 · 연결 안 됨 — 예전 안내 그대로 */
    return safe('front', function () { return '<div class="gm-sum" id="gmSum">' + H.ctx.front(H.data) + '</div>'; });
  }
  /* 20261217g — 현강 홈 「이번 주」 칸 — 인강과 같은 칸(hub.js weekFrontHtml · ctx.front) · 불러오는 중 · 실패 · 연결 없음은 같은 모양의 작은 카드 */
  function hyeonFront() {
    var box = function (inner, alert) { return '<section class="gm-card gm-wk-wait" id="gmWkWait"' + (alert ? ' role="alert"' : '') + '><h2 class="gm-h">이번 주</h2>' + inner + '</section>'; };
    if (H.loading) return box('<p class="gm-hint">과제 기록을 불러오는 중…</p>');
    if (!H.data && H.ctx.appFail && H.ctx.appFail()) return box('<p class="gm-hint">잠시 후 다시 시도해 주세요</p><button type="button" class="gm-link" data-gm-retry>다시 시도</button>', true);
    if (!H.data) return box(emptyNote(true) || '<p class="gm-hint">과제 기록이 연결되면 여기에 보여요</p>') + (H.ctx.spWait ? safe('spWait', function () { return H.ctx.spWait(); }) : '');   /* 앱 미연결 — 문법 영상 줄 자리 (20261229k) */
    var f = H.ctx.front ? safe('front', function () { return H.ctx.front(H.data); }) : '';
    return f ? '<div class="gm-sum" id="gmSum">' + f + '</div>' : box('<p class="gm-hint">이번 주 과제가 나오면 여기에 보여요</p>');
  }
  function finInfo() {
    var F = global.FinishHub && FinishHub._state ? FinishHub._state() : null;
    return { n: F && F.list ? F.list.length : 0, fresh: global.FinishHub && FinishHub.fresh ? FinishHub.fresh(H) : null };
  }
  /* 홈 「학습 분석」 카드 글 — 분석 탭 맨 위 첫 숫자(Analysis.first)를 그대로 · 이름도 같게(「최근 4주 정답률 97%」 · 20261205a) */
  function anaLine() {
    if (!global.Analysis || !Analysis.first || !H.data) return '과제를 내면 열려요';
    try {
      var c = Analysis.first(anaCtx());
      return c ? c.label + ' ' + c.v + c.unit : '과제를 내면 열려요';
    } catch (e) { return '정답률 · 능력치 보기'; }
  }
  function shortcutsHtml() {
    var c = H.ctx, s = H.data && c.frontSum ? c.frontSum(H.data) : null, fi = finInfo(), b = badgeN(), link = c.appLink ? c.appLink() : null;
    /* 20261217e (팀 피드백) — 「👉 눌러서 자세히 보기」 제목 · 아래 보라 버튼 없음 · 카드 전체를 누르면 이동 · 오른쪽 위 「›」 · 설명은 360px 에서 안 잘리는 짧은 한 줄 */
    var calT = s ? (s.m ? s.m + ' ' : '') + s.done + '/' + s.days + '일' : '날짜별 제출';
    var m = link && link.name ? link.name : (s && s.m ? s.m + ' ' : '');
    var card = function (k, icon, t, d, btn, attrs, extra) {
      return '<' + (attrs.href ? 'a' : 'button type="button"') + ' class="gm-go gm-go--' + k + '" ' + (attrs.href ? 'href="' + esc(attrs.href) + '" target="_blank" rel="noopener"' : 'data-gm-go="' + attrs.go + '"') + ' id="gmGo' + k.charAt(0).toUpperCase() + k.split(' ')[0].slice(1) + '">' +
        '<span class="gm-go__arr" aria-hidden="true">›</span>' + (extra || '') +
        '<span class="gm-go__i" aria-hidden="true">' + icon + '</span><b class="gm-go__t">' + t + '</b><span class="gm-go__d">' + esc(d) + '</span>' +
        '<span class="sr-only">' + btn + '</span></' + (attrs.href ? 'a' : 'button') + '>';
    };
    /* 20261217g — 현강(인강 화면이 아닐 때): 같은 카드 규칙으로 현강 공지 · 주간 레포트 · 필기 올리기 · 모의고사 (홈 아래 줄 카드 · 「이번 주 퀘스트」 · 능력치 · 학습 분석은 내 정보 탭으로) */
    if (!lite()) {
      var r = c.latestReport ? c.latestReport() : null, mg = c.mogo ? c.mogo() : null, mr = mg && mg.reports && mg.reports[0];
      /* 20261228j — NEW 는 새 소식 한 곳(hub.js NewMarks)에서 · 칸: 현강 공지(공지) · 주간 레포트(레포트) · 필기 올리기(영상·필기 탭의 새 영상) · 모의고사(새 레포트) */
      var NM = global.NewMarks ? NewMarks.get() : { report: !!(r && store('mhub.seenrep.' + c.code) !== r.week_start) };
      var rNew = !!(r && NM.report);
      var nw = function (k, t, on) { return on ? [k + ' is-new', t + ' <span class="gm-go__new2">NEW</span>'] : [k, t]; };
      var cN = nw('notice', '현강 공지', NM.notice), cR = nw('rep', '주간 레포트', rNew), cP = c.canWrite && NM.photo ? ['photo is-new is-due', '필기 올리기 <span class="gm-go__new2 gm-go__due">오늘 올려 주세요</span>'] : ['photo', c.canWrite ? '필기 올리기' : '수업 필기'], cM = nw('mogo', '모의고사', NM.mogo);
      /* 20261228i — 둘째 줄은 맛보기 한 줄 「12/26 · ★★★★☆ · 💬 한마디 도착」(그 레포트에 있는 것만 · 점수 숫자 · 이름 없음) · 못 읽으면 「12/26 레포트」 · 없으면 「첫 레포트는 수업 뒤에 와요」 */
      var rMd = r ? String(r.label || '').replace(/\s*\([월화수목금토일]\)/, '').replace(/\s*수업$/, '') : '';
      var rPeek = r && c.reportPeek ? c.reportPeek(function (v) { var el = document.querySelector('#gmGoRep .gm-go__d'); if (el && v && v.length) el.textContent = [rMd].concat(v).join(' · '); }) : null;
      var rT = r ? (rPeek && rPeek.length ? [rMd].concat(rPeek).join(' · ') : rMd + ' 레포트') : '첫 레포트는 수업 뒤에 와요';
      var mT = mr ? [mr.date ? md(String(mr.date).slice(0, 10)) : '', mr.examName || ''].filter(Boolean).join(' · ') : '기록 보기';
      return '<section class="gm-gos gm-gos--hyeon" id="gmGos" aria-label="바로가기"><div class="gm-gos__g">' +
        card(cN[0], '📢', cN[1], '선생님 공지', '공지 보기 ›', { go: 'notice' }) +
        card(cR[0], '🗞️', cR[1], rT, '레포트 보기 ›', { go: 'report' }) +
        card(cP[0], '📷', cP[1], '수업 필기 사진', '필기 보기 ›', { go: 'video' }) +
        (c.mogoOn && c.mogoOn() ? card(cM[0], '📝', cM[1], mT, '모의고사 보기 ›', { go: 'mogo' }) : '') +
      '</div>' + deepBtn() + chSlot() + '</section>';
    }
    var finT = fi.fresh ? fi.fresh.label + ' 도착' : '완주증 ' + fi.n + '장';            /* 배지 수는 「내 배지」에만 (20261217e) */
    return '<section class="gm-gos" id="gmGos" aria-label="바로가기"><div class="gm-gos__g">' +
      card('cal', '📅', '완주 달력', calT, '달력 보기 ›', { go: 'run' }) +
      card('ana', '📈', '학습 분석', anaLine(), '분석 보기 ›', { go: 'ana' }) +
      card('bdg', '🏅', '배지 · 완주증', finT, '배지 보기 ›', { go: 'best' }, fi.fresh ? '<span class="gm-go__new">NEW</span>' : '') +
      (link ? card('trace', '📝', '<span data-ap-title>' + esc(m + '풀이 흔적') + '</span>', '직접 푼 과제', '풀이 흔적 보기 ↗', { href: link.url })
            : card('trace', '📝', esc(m + '풀이 흔적'), '직접 푼 과제', '풀이 흔적 보기 ›', { go: 'app' })) +
    '</div>' + deepBtn() + chSlot() + '</section>' +
    (c.infoOn && c.infoOn() ? '<p class="gm-info"><button type="button" class="gm-link" data-gm-go="info">내 정보 ›</button></p>' : '');
  }
  /* 🎯 달성 목표 (20261225d · achieve.js · migration-213) — 홈 맨 위 「곧 달성」 · 배지 탭 [달성함 보기] · 축하 창
     서버에 저장된 결과만 읽음 · 공개 전 · 계산 전 · 오류면 그 칸만 숨김(나머지 러닝노트는 그대로) */
  function achSlot() { try { return global.HubAchieve ? global.HubAchieve.slotHtml() : ''; } catch (e) { return ''; } }
  function achBtn() { try { return global.HubAchieve ? global.HubAchieve.btnSlot() : ''; } catch (e) { return ''; } }
  function achPaint() {
    try {
      var A = global.HubAchieve, c = H && H.ctx;
      if (!A || !c) return;
      A.paint({ code: c.code, rpc: c.preview ? null : c.rpc, role: c.role || '', name: (c.student && c.student.name) || '', preview: !!c.preview });
    } catch (e) { var s = document.getElementById('gmAchSlot'); if (s) { s.innerHTML = ''; s.hidden = true; } }
  }
  /* 🙋 도전하기 (20261222n · challenge.js) — 그 주 우수자 대상 반일 때만(처음 한 번 물어보고 칸을 채움) */
  var chPeeked = {};
  function chSlot() {
    var C = global.HubChallenge, code = H.ctx && H.ctx.code;
    if (!C || !code) return '';
    if (!chPeeked[code]) { chPeeked[code] = 1; C.peek(code, H.ctx.rpc); }
    return '<div id="gmChSlot">' + C.btnHtml(code) + '</div>';
  }
  /* 📊 정밀 분석 보기 (20261219k · deep.js) — 앱 과제 기록이 있을 때만 · 누르면 전체 화면(#코드/deep) */
  function deepBtn() {
    var d = H.data, AB = global.Ability;
    if (!global.Deep || !d || !(AB && AB.submitted ? AB.submitted(d) : ((d.history || []).length))) return '';
    return '<button type="button" class="gm-deep" id="gmDeep" data-gm-go="deep">📊 정밀 분석 보기 <small>1년 기록 한눈에 ›</small></button>';
  }
  /* 분석 · 배지 탭 내용 — 홈에서 옮겨 온 칸 (같은 부품 · 같은 id · 홈을 다시 그릴 때마다 같이) */
  function paintSide() {
    var it = document.getElementById('hubInfoTop');
    /* 20261217g — 현강: 홈에서 뺀 프로필(Lv · XP · 지금까지 낸 날 · D-day) · 내 배지 · 완주증 · 학습 분석 · 능력치를 내 정보 탭 맨 위에(같은 부품 · 같은 id · 기능 그대로) */
    if (!lite()) {
      if (!it) return;
      if (!it.querySelector('#gmAnaHost')) it.innerHTML = '<div class="gm-home gm-side gm-side--info"><div id="gmInfoProf"></div><div id="gmAnaHost"></div><div id="gmAbilityHost"></div></div>';
      var ip = document.getElementById('gmInfoProf');
      if (ip) ip.innerHTML = profileHtml(true) + badgeHtml() + achBtn() + '<div id="gmFinNew"></div><div id="gmFinRow"></div>';
      paintBadge(); paintFinish(); paintAbility(); paintAnalysis(); achPaint();
      return;
    }
    if (it && it.innerHTML) it.innerHTML = '';                                      /* 인강으로 바꾸면 비움(같은 id 겹침 없게) */
    var a = document.getElementById('panelAna');
    if (a && !a.querySelector('#gmAnaHost')) a.innerHTML = '<div class="gm-home gm-side"><div id="gmAnaHost"></div><div id="gmAbilityHost"></div></div>';
    var t = document.getElementById('hubBadgeTop');
    if (t) t.innerHTML = '<div class="gm-home gm-side">' + profileHtml(true) + badgeHtml() + achBtn() + '<div id="gmFinNew"></div><div id="gmFinRow"></div></div>';
    paintBadge(); paintFinish(); paintAbility(); paintAnalysis(); achPaint();
    dot();
  }
  /* 20261217d — 앱 상자(?app=…&embed=app)에서는 분석 · 배지 탭을 볼 때만 그린다(홈을 다시 그릴 때마다 미리 그리지 않음 · 탭을 누르면 hub.js select 가 paintSide)
     빨간 점(새 완주증 · 배지)은 그대로 — 완주증 목록만 세고(화면 칸 없음) 점만 · 개인 링크는 예전처럼 늘 그림 */
  function sideLater() {
    var embed = !!(global.AppHome && global.AppHome.embed);
    var a = document.getElementById('panelAna'), b = document.getElementById('panelBest'), inf = document.getElementById('panelInfo');
    if (!embed || (a && !a.hidden) || (b && !b.hidden) || (!lite() && inf && !inf.hidden)) { paintSide(); return; }
    if (global.FinishHub && H && H.data) { try { FinishHub.mount(null, null, H); } catch (e) { /* 점만 못 셈 */ } }
    dot();
  }
  /* 배지 탭 빨간 점 — 새 완주증(아직 안 본 것) · 배지 수가 지난번 배지 탭을 열었을 때보다 늘면 · 배지 탭을 열면 꺼짐 */
  function dot() {
    var tb = document.getElementById('tabBest');
    if (!tb || !H) return;
    var fi = finInfo(), b = badgeN(), code = H.ctx.code;
    var seenB = +(store('mhub.bdgseen.' + code) || -1), seenF = store('mhub.finseen.' + code) || '';
    var on = lite() && ((fi.fresh && fi.fresh.key !== seenF) || (b != null && seenB >= 0 && b > seenB));
    if (b != null && seenB < 0) store('mhub.bdgseen.' + code, String(b));      /* 처음 연 기기 — 지금 수를 기준으로 */
    tb.classList.toggle('has-new', !!on);
  }
  function seenBadge() {
    if (!H) return;
    var fi = finInfo(), b = badgeN();
    if (b != null) store('mhub.bdgseen.' + H.ctx.code, String(b));
    if (fi.fresh) store('mhub.finseen.' + H.ctx.code, fi.fresh.key);
    var tb = document.getElementById('tabBest'); if (tb) tb.classList.remove('has-new');
  }
  /* 온라인 배지 탭 숫자 셋 (20261205a) — 연속은 완주 달력과 같은 값 · 주간 배지는 서버 배지 목록(받는 중 「…」) · 「이번 반 낸 날」(분석 탭 「누적 제출」과 기준이 달라 이름도 다르게) */
  function liteStats(g) {
    /* 20261217e (팀 피드백) — 숫자 칸 하나(지금까지 낸 날) · 연속은 홈 학생 카드 🔥 · 주간 배지는 「내 배지」 · 「첫 주간 배지 도전!」 칸 없음 */
    return statTile('', g && H.data ? doneV() + '일' : H.loading ? NS().WAIT : '–', NS().LABEL.done);   /* 20261217g 현강도 같은 값(낸 날 · doneV) */
  }
  function profileHtml(lvAlways) {
    var c = H.ctx, st = c.student || {}, g = H.g, lv = g ? g.level : G().levelOf(0), p = G().clean(H.prof, lv.i);
    /* D-day — 「D-day 문자」 목록(hub_dday)이 있으면 그것 · 그 학생에게 남은 D-day 가 없으면 숨김 · 094 전이면 예전 시험 */
    var dd = isOnline() ? null : H.dd ? H.dd : H.dd === false ? null : (c.dday ? c.dday() : null);       /* 온라인 반만이면 D-day 없음 (20261114g) */
    var ava = G().avatarHtml(p, { size: 104, label: (isParent() ? (st.name || '') + ' 학생의 캐릭터 ' : '내 캐릭터 ') + G().charOf(p.char).name });
    var nx = G().LEVELS[lv.i + 1];
    /* 홈의 주인공 — 맨 위 작게 RUN 로고 · 학생용/학부모용 (큰 보라 머리는 홈에서 숨김) */
    return '<section class="gm-card gm-profile" id="gmProfile" aria-label="' + (isParent() ? esc((st.name || '') + ' 학생의 프로필') : '내 프로필') + '">' +
      '<div class="gm-brand"><img class="gm-brand__logo" src="' + esc((c.base || '../assets/chars/').replace(/chars\/$/, '') + 'logo.png') + '" alt="마라톤국어" width="44" height="25">' +
        /* 오른쪽 위 — 학생용/학부모용 · 공유 아이콘 (share.js · 20261110k · 미리보기에는 없음) */
        '<span class="gm-brand__r">' + (c.role ? '<span class="gm-brand__role">' + (c.role === 'student' ? '학생용' : '학부모용') + '</span>' : '') +
        (global.HubShare && !c.preview ? HubShare.btnHtml('home') : '') + '</span></div>' +
      '<div class="gm-top">' +
        (H.prof.can_edit ? '<button type="button" class="gm-ava-btn" data-gm-pick aria-label="캐릭터 고르기">' + ava + '<span class="gm-ava-edit" aria-hidden="true">✎</span></button>' : '<span class="gm-ava-btn is-static">' + ava + '</span>') +
        '<div class="gm-id">' +
          '<b class="gm-name">' + esc(st.name || '') + '</b>' +
          ((lite() ? clsName() : st.class_name) ? '<span class="gm-cls">' + esc(lite() ? clsName() : st.class_name) + '</span>' : '') +
          /* 20261217e (팀 피드백) — 「마라톤 시작 n일째 · 첫 기록」과 레벨을 한 줄로 「Lv.n 이름 · 마라톤 n일째」 */
          '<span class="gm-lv" id="gmLevel"><b class="num">Lv.' + (lv.i + 1) + '</b> <span class="gm-lv__n">' + esc(lv.name) + '</span>' +
            (flag('start') ? safe('start', startShort) : '') + '</span>' +
        '</div>' +
      '</div>' +
      /* 20261217e — 진행 막대 + 「다음 레벨까지 n XP」 한 줄 · 레벨 이름은 위 한 번만 · 「레벨은 이렇게 올라요」는 옆 ⓘ */
      '<div class="gm-xp gm-xp--one" aria-label="경험치 ' + (nx ? lv.xp + ' / ' + nx.xp : lv.xp) + ' XP">' +
        '<div class="gm-xp__bar"><i style="width:' + lv.pct + '%"></i></div>' +
        '<span class="gm-xp__t num" id="gmToNext">' + (lv.next ? '다음 레벨까지 ' + lv.toNext + ' XP' : '최고 레벨이에요') + '</span>' +
        (flag('level') || lvAlways ? safe('level', function () { return levelTip(lv); }) : '') +
      '</div>' +
      '<div class="gm-stats">' +
        /* 20261217g — 현강 · 인강 같게: 숫자 칸 하나(지금까지 낸 날) · 연속은 홈 학생 카드 🔥 한 곳 */
        liteStats(g) +
        (dd ? statTile('', esc(dd.badge), dd.name, ' gm-stat--dday') : '') +
      '</div>' +
      (flag('keep') ? safe('keep', keepHtml) : '') +                                       /* 지금까지 쌓은 것 · 다음 한 걸음 (20261203b) */
      /* 앱에서 계정을 찾지 못해 예전 값일 때만 — 「📅 앱 기록 11월 28일 기준」 (hub.js asof · migration-134 · 20261203a) */
      (c.asof && c.asof() ? '<p class="gm-asof" id="gmAsof">앱 기록 ' + esc(c.asof()) + '</p>' : '') +
      /* 「앱 기록 반영: n분 전」 작게 — 서버가 앱 기록을 마지막으로 받은 때 (hub.js syncAgo · sync-pend.js · 20261222h) */
      (c.syncAgo && c.syncAgo() ? '<p class="sync-ago" data-sync-ago>앱 기록 반영: ' + esc(c.syncAgo()) + '</p>' : '') +
      (H.empty ? '<p class="gm-hint">' + (isParent() ? esc((st.name || '') + ' 학생이 과제를 내면 XP가 쌓여요') : '과제를 내면 XP가 쌓여요') + '</p>' : '') +
      /* 앱 옛 기록(수강 시작 전 · 104) — XP · 레벨 · 퀘스트에는 안 넣고 작게 수만 (분석 · 능력치 · 배지 칸에는 같이 보임 · 20261111a) */
      (oldN() ? '<p class="gm-old num" id="gmOld">이전 기록 ' + oldN() + '개</p>' : '') +
    '</section>';
  }
  function oldN() { return H && H.data && global.Ability && Ability.oldCount ? Ability.oldCount(H.data) : 0; }
  /* 학부모 링크 — 「예진 학생의 이번 주」 */
  function questTitle() { return isParent() ? ((H.ctx.student || {}).name || '') + ' 학생의 이번 주' : '이번 주 퀘스트'; }
  var Q_TEXT = { done: '✓', todo: '아직', today: '오늘', future: '예정', exempt: '면제', off: '—' };
  function questRow(q) { return (global.DayCell && q.cells.length && DayCell.fit(q.cells)) || q.cells; }
  function questHtml() {
    var q = H.q;
    if (!q) return '<section class="gm-card gm-quest" id="gmQuest"><h2 class="gm-h" id="gmQuestT">' + esc(questTitle()) + '</h2><p class="gm-hint">' + (H.loading ? '과제 기록을 불러오는 중…' : '이번 주 과제가 나오면 여기에 보여요') + '</p></section>';
    var pct = q.m ? Math.round(q.done / q.m * 100) : 0;
    return '<section class="gm-card gm-quest' + (q.perfect ? ' is-perfect' : '') + '" id="gmQuest" aria-label="이번 주 퀘스트">' +
      '<div class="gm-quest__h"><h2 class="gm-h" id="gmQuestT">' + esc(questTitle()) + '</h2><span class="gm-quest__p num">' + esc(md(q.from) + '~' + md(q.to)) + '</span></div>' +
      '<div class="gm-quest__sum num"><b>' + q.done + '/' + q.m + ' 완료</b><span>' + (q.perfect ? '주간 배지 달성! +' + G().RULES.perfect + 'XP' : '주간 배지까지 ' + q.toPerfect + '개') + '</span></div>' +
      '<div class="gm-bar"><i style="width:' + pct + '%"></i></div>' +
      /* 월 ~ 일 7칸 (20261229f · DayCell.fit) — 퀘스트 칸(q.cells · 셈)은 그대로 · 빈 요일은 「수업」 · 「어휘」 · 빈칸 표시 칸(누르지 않음) */
      '<div class="gm-days" style="grid-template-columns:repeat(' + questRow(q).length + ', minmax(0, 1fr))">' + questRow(q).map(function (x) {
        if (x.out) {
          var DC = global.DayCell, les = DC.lessonAt ? DC.lessonAt(x.date) : null, o = DC.off({ lesson: les, date: x.date, out: true, weekend: !!(global.AppWeek && AppWeek.isWeekend(x.date)) });   /* 어휘 · 복습 = 앱 달력 따라 (20261229g) */
          return '<span class="gm-day gm-day--x gm-day--' + o.k + '" title="' + esc(mdw(x.date) + ' ' + o.tip) + '"><small>' + DOWK[new Date(x.date + 'T00:00:00Z').getUTCDay()] + '</small><b class="num">' + (+x.date.slice(8)) + '</b><span class="gm-day__m">' + esc(o.t + (o.sub ? ' ' + o.sub : '')) + '</span></span>';
        }
        return '<button type="button" class="gm-day gm-day--' + x.state + (x.today ? ' is-today' : '') + (H.open === x.date ? ' is-open' : '') + '" data-gm-day="' + x.date + '" aria-label="' + esc(mdw(x.date) + ' ' + (x.state === 'done' ? '냈어요' : x.state === 'todo' ? '아직 안 냈어요' : x.state === 'today' ? '오늘 과제' : x.state === 'future' ? '예정' : x.state === 'exempt' ? '면제' : '과제 없음')) + '">' +
          '<small>' + DOWK[new Date(x.date + 'T00:00:00Z').getUTCDay()] + '</small><b class="num">' + (+x.date.slice(8)) + '</b>' +
          '<span class="gm-day__m">' + Q_TEXT[x.state] + '</span>' + (x.state === 'done' ? '<span class="gm-day__xp num">+' + G().RULES.hw + 'XP</span>' : '') + '</button>';
      }).join('') + '</div>' +
      (H.open ? dayDetailHtml(H.open) : '') +
    '</section>';
  }
  function dayDetailHtml(date) {
    var x = (H.q.cells || []).filter(function (c) { return c.date === date; })[0];
    if (!x) return '';
    var t = x.state === 'done' ? (x.late ? '늦게 냈어요 · 그래도 +' + G().RULES.late + 'XP' : '냈어요 · +' + G().RULES.hw + 'XP') : x.state === 'todo' ? '아직 안 냈어요 · 지금 내도 XP를 받아요' :
            x.state === 'today' ? '오늘 과제 · 밤 12시까지' : x.state === 'future' ? '예정된 날이에요' : x.state === 'exempt' ? '면제된 날이에요' : '과제가 없는 날이에요';
    return '<div class="gm-dayinfo" id="gmDayInfo"><b class="num">' + esc(mdw(date)) + '</b> <span>' + esc(t) + '</span>' +
      '<button type="button" class="gm-link" data-gm-go="app">과제 상세 ›</button></div>';
  }
  function reportCardHtml() {
    var r = H.ctx.latestReport ? H.ctx.latestReport() : null;
    if (!r) return '<section class="gm-card gm-row" id="gmReport"><span class="gm-row__i" aria-hidden="true">🗞️</span><div class="gm-row__t"><b>수업 레포트</b><span>첫 레포트는 첫 수업 날 올라와요</span></div></section>';
    var isNew = store('mhub.seenrep.' + H.ctx.code) !== r.week_start;
    return '<button type="button" class="gm-card gm-row gm-row--btn" id="gmReport" data-gm-go="report">' +
      /* 20261217e — 「12/12 주간 레포트」 한 줄(요일 · 수업 · 설명 줄 뺌) */
      '<span class="gm-row__i" aria-hidden="true">🗞️</span><div class="gm-row__t"><b>' + esc(String(r.label || '').replace(/\s*\([월화수목금토일]\)/, '').replace(/\s*수업$/, '')) + ' 주간 레포트' + (isNew ? ' <span class="gm-new">NEW</span>' : '') + '</b></div><span class="gm-row__go" aria-hidden="true">›</span></button>';
  }
  function mogoHtml() {
    var m = H.ctx.mogo ? H.ctx.mogo() : null, r = m && m.reports && m.reports[0];
    if (!r) return '';
    return '<button type="button" class="gm-card gm-row gm-row--btn" id="gmMogo" data-gm-go="mogo"><span class="gm-row__i" aria-hidden="true">📝</span>' +
      '<div class="gm-row__t"><b>최근 모의고사 레포트</b><span>' + esc([r.date ? md(String(r.date).slice(0, 10)) : '', r.examName || ''].filter(Boolean).join(' · ')) + '</span></div><span class="gm-row__go" aria-hidden="true">›</span></button>';
  }
  /* 「🏅 내 배지」 — 프로필 카드 바로 아래 · 접힌 모양(요약 · 월간 12칸 · 최근 8주) · 「전체 보기 ▾」로 1년치 (펼침은 기기에 기억 · 20261113g) */
  function badgeHtml() {
    if (!H.badges) return '';
    return '<section class="gm-card gm-bdg" id="gmBadge" aria-label="내 배지"><div id="gmBadgeBox"></div></section>';
  }
  /* 온라인 반만 듣는 학생 (hub.js ctx.mode · migration-112) */
  function isOnline() { var m = H && H.ctx && H.ctx.mode ? H.ctx.mode() : null; return !!(m && m.online); }
  /* 온라인 마라톤 완주 현황 카드 (online-run.js · 20261117b) — 앱 기준 구간만 */
  function runOn() { return !!(global.OnlineRun && H.ctx.run && H.ctx.run()); }
  function runHtml() {
    var rc = H.ctx.run();
    if (H.loading) return '<section class="gm-card orn-card" id="ornCard"><h2 class="gm-h">🏁 이번 달 완주 현황</h2><p class="gm-hint">과제 기록을 불러오는 중…</p></section>';
    /* 불러오기 실패 — 「잠시 후 다시 시도해 주세요 [다시 시도]」 (20261118a · 연결 안 된 학생은 예전 안내) */
    if (!H.data && H.ctx.appFail && H.ctx.appFail()) return '<section class="gm-card orn-card" id="ornCard" role="alert"><h2 class="gm-h">🏁 이번 달 완주 현황</h2><p class="gm-hint">잠시 후 다시 시도해 주세요</p><button type="button" class="gm-link" data-gm-retry>다시 시도</button></section>';
    if (!H.data) return '<section class="gm-card orn-card" id="ornCard"><h2 class="gm-h">🏁 이번 달 완주 현황</h2>' + emptyNote(true) + '</section>';
    return OnlineRun.cardHtml(rc.compute(H.data), { go: true, parent: !!rc.parent, base: H.ctx.base }).replace('data-orn-go="run"', 'data-gm-go="run"');
  }
  /* 빈 기록 문구 (20261217a · hub.js emptyKind) — 연결 없음 · 불러오는 중 · 제출 0건 · 불러오는 동안 · 실패는 그리지 않음 */
  function emptyNote(inner) {
    var k = '';
    if (H.loading || !H.ctx.emptyKind) return inner ? '<p class="gm-hint">과제 기록이 연결되면 여기에 보여요 · ' + OnlineRun.KAKAO + '</p>' : '';
    try { k = H.ctx.emptyKind(H.data) || ''; } catch (e) { k = ''; }
    var t = k && H.ctx.emptyText ? H.ctx.emptyText(k) : '';
    if (!t) return '';
    var p = '<p class="gm-hint gm-empty__t" data-empty="' + k + '">' + esc(t) + '</p>';
    return inner ? p : '<section class="gm-card gm-empty" id="gmEmpty">' + p + '</section>';
  }
  function paintFinish() { if (global.FinishHub && H) FinishHub.mount(document.getElementById('gmFinNew'), document.getElementById('gmFinRow'), H); }
  function paintBadge() {
    var box = document.getElementById('gmBadgeBox');
    if (!box || !H.badges || !global.BadgeView || !BadgeView.mountHome) return;
    BadgeView.mountHome(box, H.badges, function (m) { if (global.HubAward) HubAward.open(m); }, { remember: true });
  }
  function videoHtml() {
    var v = H.ctx.latestVideo ? H.ctx.latestVideo() : null;
    if (!v) return '';
    return '<button type="button" class="gm-card gm-row gm-row--btn" id="gmVideo" data-gm-go="video"><span class="gm-row__i" aria-hidden="true">▶️</span>' +
      '<div class="gm-row__t"><b>최근 수업 영상</b><span>' + esc(v.label || '') + '</span></div><span class="gm-row__go" aria-hidden="true">›</span></button>';
  }
  /* 홈이 아닌 탭의 얇은 상단 바 (20261110f) — 작은 캐릭터 · 이름 · Lv.n 레벨 이름 · 작은 XP 막대 · 오른쪽 학생용/학부모용 */
  function barHtml() {
    var c = H.ctx, st = c.student || {}, lv = H.g ? H.g.level : G().levelOf(0), p = G().clean(H.prof, lv.i);
    return '<div class="hub-bar__in">' +
      '<span class="hub-bar__ava">' + G().avatarHtml({ char: p.char, frame: p.frame, prop: 'none' }, { size: 36, label: G().charOf(p.char).name }) + '</span>' +
      '<span class="hub-bar__id"><b class="hub-bar__n">' + esc(st.name || '') + '</b><span class="hub-bar__lv num" id="hubBarLv">Lv.' + (lv.i + 1) + ' ' + esc(lv.name) + '</span></span>' +
      '<span class="hub-bar__xp" aria-label="경험치 ' + lv.pct + '%"><i style="width:' + lv.pct + '%"></i></span>' +
      (c.role ? '<span class="hub-bar__role">' + (c.role === 'student' ? '학생용' : '학부모용') + '</span>' : '') +
    '</div>';
  }
  /* 능력치 — 과제 기록을 받은 뒤에만(그 전에는 빈칸) · 누르면 레포트 탭 「🎯 영역별 정답률」로 */
  /* 능력치 · 학습 분석은 기간 상태 하나를 같이 쓴다 (H.per — 한쪽에서 바꾸면 둘 다 · 20261110l) */
  function paintAbility() {
    var host = document.getElementById('gmAbilityHost');
    if (!host || !global.Ability || H.loading || H.data === undefined) return;
    H.per.exact = lite();
    Ability.mount(host, H.data || {}, { today: H.ctx.today, parent: isParent(), name: (H.ctx.student || {}).name || '', state: H.per, remember: true,
      onKind: function () { paintAnalysis(); if (global.Analysis) Analysis.refresh(); },
      onGo: function () { if (H.ctx.go && !lite()) H.ctx.go('report-cats'); } });   /* 온라인 분석 탭에서는 그 자리 그대로 (레포트 탭 없음 · 20261204i) */
  }
  /* 「📊 내 학습 분석」 — 능력치 바로 아래 요약 카드 · [자세히 보기] · [▶ 지난주 리캡] (analysis.js · 20261110l) */
  function anaCtx() {
    var c = H.ctx, nm = (c.student || {}).name || '';
    return { data: H.data || {}, today: c.today, state: H.per, badges: H.badges, scores: H.scores || [], streak: endOf() ? 0 : H.g ? (lite() ? streakV() : H.g.streak) : null, named: lite(), routine: lite() && !endOf() ? H.rpct || null : null, ended: !!endOf(),
      parent: isParent(), name: nm,
      onKind: function () { paintAbility(); paintAnalysis(); },
      openSubs: global.SubView && !c.preview ? function (from, to, host) { if (host) SubView.mountHub(host, c.code, from, to); } : null,
      share: global.HubShare && !c.preview ? function () { HubShare.open(); HubShare.sharePhoto(); } : null,
      prepareShare: global.HubShare && !c.preview ? function () { HubShare.prepare(); } : null };
  }
  function paintAnalysis() {
    var host = document.getElementById('gmAnaHost');
    if (!host || !global.Analysis || H.loading || H.data === undefined) return;
    Analysis.mountSummary(host, anaCtx());
  }
  function paint() {
    if (!H) return;
    /* 「⚔️ 내 능력치」 — 프로필 카드 바로 아래 · 이번 주 퀘스트보다 위 (ability.js · 20261110h) · 기간 · 그래프 상태는 H.per 에 남김
       「📊 내 학습 분석」 — 능력치 바로 아래 (20261110l) */
    /* 20261113g — 프로필 → 🏅 내 배지(접힌 모양) → 이번 주 퀘스트 → 📊 학습 분석 → ⚔️ 능력치 → 새 레포트 → 모의고사 → 수업 영상 */
    /* 🏁 완주증 (20261114b · finish-hub.js) — 새 이달의 완주증 카드는 내 배지 바로 아래 · 「완주증 모음」 한 줄은 능력치 아래 */
    /* 온라인 마라톤 (20261117a) — 맨 위 「이번 달 완주 현황」 → 배지 → 프로필 … (이번 주 퀘스트 대신 완주 현황 · 현강 학생은 그대로) */
    /* 20261202a — 「게임처럼, 들어오면 내 카드가 제일 먼저」: 온라인 · 현강 · 학생 · 학부모 모두 게임 카드(프로필)가 맨 위
       온라인 — 예전 「완주 현황 → 배지 → 프로필」을 「프로필 → 완주 현황 → 배지」로 · 현강 · 온라인 둘 다 다니면 [🏫 현강][💻 온라인] 고르기는 게임 카드 바로 아래(#gmModeSlot · hub.js 가 옮김) */
    var mb = document.getElementById('hubMode'), mbIn = !!(mb && H.host.contains(mb));
    if (mbIn) mb.parentNode.removeChild(mb);           /* 다시 그릴 때 고르기 줄이 지워지지 않게 잠깐 떼어 둔다 */
    /* 20261210c — 맨 위 칸(러닝노트 「N년 결산」 · ?y= 로 들어왔을 때만 · hub.js yearTop) — 다시 그려도 그대로 */
    var topHtml = function () { try { return (H.ctx.topHtml && H.ctx.topHtml()) || ''; } catch (e) { return ''; } };
    /* 20261228i — 「📦 이번 수업 배부 자료」는 이름 카드(gm-hero) → 이번 주(gm-sum) 다음 · 바로가기(gm-gos) 앞 */
    var filesHtml = function () { try { return (H.ctx.filesHtml && H.ctx.filesHtml()) || ''; } catch (e) { return ''; } };
    /* 20261211f — 결산 보기(?y= · 지금 반 있든 없든): 결산 카드 + 이름 카드(지금 반 이름 · 없으면 「2026 마라톤」 · 연속 없음) + 안내 한 줄 · 주간 칸 · n/5일 · ✕ · 바로가기 없음 · 탭은 그대로 */
    var yo = '';
    try { yo = H.ctx.yearOnly ? H.ctx.yearOnly(H.data, H.loading) || '' : ''; } catch (e) { yo = ''; }
    if (yo) {
      ['panelAna', 'hubBadgeTop'].forEach(function (id) { var x = document.getElementById(id); if (x && x.innerHTML) x.innerHTML = ''; });
      /* 20261215b — 결산 링크 「1년 이야기」(year-view.js): 첫 장면 → 결산 카드 → 1년 달력 → 풀이 흔적 → 성장 → 숫자 → 강점 · 보완 → 베스트 → 선생님과 주고받은 말 → 명예의 전당 → 이름 카드 → 마지막 장면 → 안내 */
      var YV = global.YearView, yi = H.ctx.yearInfo ? H.ctx.yearInfo() : null, yp = null;
      if (yo !== 'wait' && YV && yi && yi.y) {
        try {
          if (global.FinishHub && H.data) FinishHub.mount(null, null, H);        /* 완주증 목록만(홈 칸 없음) — 명예의 전당에서 [n월 완주증] */
          var stY = H.ctx.student || {};
          var M = YV.model(H.data || {}, { year: yi.y, today: H.ctx.today, name: stY.name || '', parent: isParent(), badges: H.badges, level: H.data && H.g ? H.g.level : null,
                                          now: H.ctx.yearNow ? H.ctx.yearNow(H.data) : '' });   /* 20261218b — 마지막 장면 문구 */
          yp = YV.parts(M, { key: H.ctx.code + '|' + yi.y, base: H.ctx.base || '../assets/chars/', data: H.data || {} });
        } catch (e) { yp = null; }
      }
      var more = '<p class="gm-ye-more" id="gmYeMore">평소 기록은 러닝노트 링크에서 볼 수 있어요</p>';   /* 20261215a — 결산 링크는 탭 줄이 없어 [달력] · [기록] 안내 대신 */
      H.host.innerHTML = '<div class="gm-home gm-home--year">' +
        (yo === 'wait' ? topHtml() + '<p class="gm-ye-wait" id="gmYeWait">불러오는 중…</p>'
          : yp ? yp.hero + topHtml() + yp.body + yearHeroHtml(yo) + yp.end + more
          : topHtml() + yearHeroHtml(yo) + more) + '</div>';
      if (yp) {
        YV.after();
        if (yi.links && !H.yeLinks) { H.yeLinks = true; var lk = H.ctx.code + '|' + yi.y; Promise.resolve().then(yi.links).then(function (L) { YV.setLinks(lk, L); }, function () { YV.setLinks(lk, []); }); }
      }
      var hb0 = document.getElementById('hubBar'); if (hb0) hb0.hidden = true;
      if (mbIn) { var hd0 = document.getElementById('hubHead'); if (hd0 && hd0.parentNode) hd0.parentNode.insertBefore(mb, hd0.nextSibling); }   /* 고르기 줄은 맨 위로 돌려 둠 */
      return;
    }
    var modeSlot = H.ctx.mode && H.ctx.mode() && H.ctx.mode().both ? '<div id="gmModeSlot" class="gm-mode-slot"></div>' : '';
    /* 20261204f — 온라인(학생 · 학부모 같게): 현강 화면 틀 ① 원형 3개 ② 이번 주 ③ 날짜별 달력 → 겹치는 「완주 현황 · n월 한눈에」 카드는 달력 아래 접어 둠 → ④ 앱 링크 카드
       → ⑤ 레벨 · 연속(프로필) · 배지 · 완주증 · 학습 분석(지문 장악 · 오답정리) · 능력치 — 지우지 않고 아래로 · 현강 학생 화면은 그대로 */
    /* 20261204i — 온라인 첫 화면 간결하게: 학생 카드 → 📊 과제 요약 → 👉 바로가기 4개 · 나머지는 탭(달력 · 기록 · 분석 · 배지)으로 옮김(paintSide) */
    if (lite()) {
      H.host.innerHTML = '<div class="gm-home gm-home--online gm-home--front gm-home--lite">' + topHtml() + modeSlot + achSlot() + heroHtml() + (H.data ? emptyNote() : '') + frontHtml() + filesHtml() + shortcutsHtml() + '</div>';
      if (mbIn) { var sl = document.getElementById('gmModeSlot'); if (sl) sl.appendChild(mb); }
      if (H.ctx.placeMode) H.ctx.placeMode();
      if (H.ctx.afterPaint) H.ctx.afterPaint(H.host);
      achPaint();
      sideLater();
      var hb = document.getElementById('hubBar');
      if (hb) { hb.innerHTML = barHtml(); hb.hidden = false; }
      return;
    }
    ['panelAna', 'hubBadgeTop'].forEach(function (id) { var x = document.getElementById(id); if (x && x.innerHTML) x.innerHTML = ''; });   /* 현강으로 바꾸면 옮겨 둔 칸 비움(같은 id 겹침 없게) */
    if (isOnline() && runOn()) H.host.innerHTML = '<div class="gm-home gm-home--online">' + topHtml() + achSlot() + profileHtml() + modeSlot + (H.data ? emptyNote() : '') + runHtml() + badgeHtml() + '<div id="gmFinNew"></div><div id="gmFinRow"></div><div id="gmAnaHost"></div><div id="gmAbilityHost"></div>' + videoHtml() + '</div>';
    /* 20261217g — 현강 홈도 인강과 같은 틀: 보라 학생 카드(이름 · Lv. · 🔥 n일 연속) → 이번 주 5칸 → 「이번 주 n일 중 n일 제출」 → 바로가기 카드
       (프로필 2칸 · 어두운 분석 칸 · 「이번 주 퀘스트」 · 레포트 · 모의고사 줄 카드는 홈에서 뺌 · 프로필 · 배지 · 완주증 · 학습 분석 · 능력치는 내 정보 탭 맨 위로 — paintSide) */
    else {
      H.host.innerHTML = '<div class="gm-home gm-home--front gm-home--lite gm-home--hyeon">' + topHtml() + modeSlot + achSlot() + heroHtml() + (H.data ? emptyNote() : '') + hyeonFront() + filesHtml() + shortcutsHtml() + '</div>';
      if (mbIn) { var sh = document.getElementById('gmModeSlot'); if (sh) sh.appendChild(mb); }
      if (H.ctx.placeMode) H.ctx.placeMode();
      if (H.ctx.afterPaint) H.ctx.afterPaint(H.host);
      achPaint();
      sideLater();
      var bh = document.getElementById('hubBar');
      if (bh) { bh.innerHTML = barHtml(); bh.hidden = false; }
      return;
    }
    if (mbIn) { var slot = document.getElementById('gmModeSlot'); if (slot) slot.appendChild(mb); }
    if (H.ctx.placeMode) H.ctx.placeMode();
    if (H.ctx.afterPaint && H.host.querySelector('.gm-home--front')) H.ctx.afterPaint(H.host);
    paintBadge();
    paintFinish();
    paintAbility();
    paintAnalysis();
    achPaint();
    var bar = document.getElementById('hubBar');
    if (bar) { bar.innerHTML = barHtml(); bar.hidden = false; }
  }

  /* ---------- 레벨 업 · 퍼펙트 위크 연출 — 처음 한 번만 (학생 기록 · 093 전이면 이 기기) ---------- */
  function celebrate() {
    if (!H || !H.g) return;
    var lv = H.g.level, seen = Math.max(0, Number(H.prof.seen_level) || 0);
    if (lv.i > seen) {
      var items = [];
      for (var k = seen + 1; k <= lv.i; k++) items = items.concat(G().newItemsAt(k));
      pop('레벨 업!', lv.name + ' 달성' + (items.length ? ' · 새 아이템 열림!' : ''), items.map(function (x) { return x.name; }));
      saveProfile({ seen_level: lv.i });
      return;
    }
    if (H.q && H.q.perfect && String(H.prof.seen_perfect || '') < H.q.from) {
      pop('주간 배지 ⭐', '이번 주 과제를 모두 냈어요 · +' + G().RULES.perfect + 'XP', []);
      saveProfile({ seen_perfect: H.q.from });
    }
  }
  function pop(title, sub, items) {
    var old = document.getElementById('gmPop'); if (old) { global.Layer.hide(old); if (old.parentNode) old.parentNode.removeChild(old); }
    /* 맨 앞 층 (20261111b) — Layer · <dialog> (Esc · 바깥 · 좋아요는 이 창만) */
    var el = global.Layer.make('gm-pop' + (reduced() ? ' is-still' : ''), 'gmPop', title);
    el.innerHTML = '<div class="gm-pop__in" role="status"><b class="gm-pop__t">' + esc(title) + '</b><span class="gm-pop__s">' + esc(sub) + '</span>' +
      (items.length ? '<span class="gm-pop__i">' + items.map(function (n) { return '<i>' + esc(n) + '</i>'; }).join('') + '</span>' : '') +
      '<button type="button" class="gm-pop__x" data-gm-popx>좋아요</button></div>';
    global.Layer.show(el, { full: true, remove: true });
    el.addEventListener('click', function (e) { if (e.target.closest('[data-gm-popx]')) global.Layer.hide(el); });
  }

  /* ---------- 캐릭터 고르기 ---------- */
  function pickerHtml() {
    var lv = H.g ? H.g.level : G().levelOf(0), d = H.draft;
    var row = function (kind, list) {
      return list.map(function (x) {
        var open = G().isOpen(kind, x.id, lv.i), on = d[kind] === x.id;
        return '<button type="button" class="gm-opt gm-opt--' + kind + (on ? ' is-on' : '') + (open ? '' : ' is-locked') + '" data-gm-' + kind + '="' + x.id + '"' + (open ? '' : ' aria-disabled="true"') +
          ' aria-pressed="' + on + '">' + (kind === 'frame' ? '<i style="background:' + x.color + '"></i>' : '') + '<span>' + esc(x.name) + '</span>' +
          (open ? '' : '<small class="gm-lock">🔒 ' + esc(G().lockText(x)) + '</small>') + '</button>';
      }).join('');
    };
    return '<div class="gm-sheet__in" role="dialog" aria-modal="true" aria-label="캐릭터 고르기">' +
      '<div class="gm-sheet__h"><b>캐릭터 고르기</b><button type="button" class="gm-x" data-gm-close aria-label="닫기">✕</button></div>' +
      '<div class="gm-sheet__pv">' + G().avatarHtml(d, { size: 112 }) + '<span class="gm-sheet__nm">' + esc(G().charOf(d.char).name) + '</span></div>' +
      /* 맨 앞 「마라톤국어 대표」 — 마라토니 · 마라부기 크게 (20261110f) · 그 아래 동물 러너 12종 */
      (function () {
        var btn = function (c, big) {
          var on = d.char === c.id, sz = big ? 96 : 56;
          return '<button type="button" class="gm-char' + (big ? ' gm-char--big' : '') + (on ? ' is-on' : '') + '" data-gm-char-pick="' + c.id + '" role="option" aria-selected="' + on + '">' +
            '<img src="' + esc(G().charSrc(c.id, H.ctx.base)) + '" alt="" width="' + sz + '" height="' + sz + '" loading="lazy"><span>' + esc(c.name) + '</span></button>';
        };
        var ms = G().CHARS.filter(function (c) { return c.mascot; }), rs = G().CHARS.filter(function (c) { return !c.mascot; });
        return '<div class="gm-chars-wrap" role="listbox" aria-label="캐릭터 14종">' +
          '<h3 class="gm-sub gm-sub--rep">마라톤국어 대표</h3><div class="gm-chars gm-chars--rep">' + ms.map(function (c) { return btn(c, true); }).join('') + '</div>' +
          '<h3 class="gm-sub">동물 러너</h3><div class="gm-chars">' + rs.map(function (c) { return btn(c, false); }).join('') + '</div></div>';
      })() +
      '<h3 class="gm-sub">테두리</h3><div class="gm-opts">' + row('frame', G().ITEMS.frame) + '</div>' +
      '<h3 class="gm-sub">소품</h3><div class="gm-opts">' + row('prop', G().ITEMS.prop) + '</div>' +
      faceHtml() +
      '<div class="gm-sheet__f"><button type="button" class="gm-btn gm-btn--ghost" data-gm-close>닫기</button><button type="button" class="gm-btn" data-gm-save>저장</button></div>' +
      '<p class="gm-msg" id="gmMsg" hidden></p>' +
    '</div>';
  }
  /* 내 사진 — 학생 링크만 (hub_face · 093) · 미리보기는 방금 고른 사진만 이 기기에서 */
  function faceHtml() {
    var f = H.face;
    if (!f || !f.can) return '';
    return '<div class="gm-face" id="gmFace"><h3 class="gm-sub">선생님이 이름을 익힐 수 있게 내 사진 올리기</h3>' +
      '<p class="gm-face__note">' + esc(global.FaceCrop ? FaceCrop.NOTE : '') + '</p>' +
      (H.facePv ? '<img class="gm-face__pv" src="' + esc(H.facePv) + '" alt="방금 올린 내 사진 (확인용)" width="96" height="96">' : '') +
      /* 안내 문구 확인 체크 — 체크해야 올라간다 (093 · 동의한 날짜 · 「학생」이 올림을 남긴다) */
      '<label class="gm-agree"><input type="checkbox" data-gm-agree' + (H.faceAgree ? ' checked' : '') + '> <span>위 안내를 읽었고 사진을 올리는 데 동의해요</span></label>' +
      '<div class="gm-face__b"><label class="gm-btn gm-btn--ghost gm-file' + (H.faceAgree ? '' : ' is-off') + '">' + (f.has ? '사진 바꾸기' : '사진 올리기') + '<input type="file" accept="image/*" data-gm-face hidden' + (H.faceAgree ? '' : ' disabled') + '></label>' +
      (f.has ? '<button type="button" class="gm-btn gm-btn--ghost" data-gm-face-del>사진 지우기</button>' : '') + '</div>' +
      '<p class="gm-face__s" id="gmFaceMsg">' + (f.has ? '사진이 올라가 있어요' : '아직 올린 사진이 없어요') + '</p></div>';
  }
  function openPicker() {
    if (!H || !H.prof.can_edit) return;
    var lv = H.g ? H.g.level : G().levelOf(0);
    H.draft = G().clean(H.prof, lv.i);
    if (!H.draft.char) H.draft.char = 'maratoni';
    var el = document.getElementById('gmSheet');
    /* 맨 앞 층 (20261111b) — Layer · <dialog> (Esc · 바깥 · 닫기는 이 창만) */
    if (!el) {
      el = global.Layer.make('gm-sheet', 'gmSheet', '캐릭터 고르기');
      el.addEventListener('close', function () { if (!el.open) document.documentElement.classList.remove('gm-noscroll'); });
      document.body.appendChild(el);
    }
    el.innerHTML = pickerHtml();
    global.Layer.show(el, { full: true });
    document.documentElement.classList.add('gm-noscroll');
    if (!H.face && H.ctx.rpc) {
      Promise.resolve().then(function () { return H.ctx.preview ? { has: false, can: false } : H.ctx.rpc('hub_face', { p_code: H.ctx.code }); })
        .then(function (f) { H.face = f || { can: false }; repaintPicker(); }, function () { H.face = { can: false }; });
    }
  }
  function repaintPicker() { var el = document.getElementById('gmSheet'); if (el && el.open) { var sc = el.querySelector('.gm-sheet__in'), top = sc ? sc.scrollTop : 0; el.innerHTML = pickerHtml(); var s2 = el.querySelector('.gm-sheet__in'); if (s2) s2.scrollTop = top; } }
  function closePicker() {
    var el = document.getElementById('gmSheet');
    if (el) global.Layer.hide(el);
    document.documentElement.classList.remove('gm-noscroll');
  }
  function msg(t) { var m = document.getElementById('gmMsg'); if (m) { m.hidden = !t; m.textContent = t || ''; } }
  function faceMsg(t) { var m = document.getElementById('gmFaceMsg'); if (m) m.textContent = t; }
  /* 올리기 · 지우기 — 035 me_photo_save (학생 링크만 · 비우면 표에서 지움) · 화면에는 방금 만든 미리보기만 */
  function uploadFace(file) {
    if (!global.FaceCrop) return;
    var why = FaceCrop.check(file);
    if (why) { faceMsg(why); return; }
    if (!H.faceAgree) { faceMsg('먼저 안내를 읽고 동의에 체크해 주세요'); return; }
    faceMsg('올리는 중…');
    FaceCrop.makeData(file).then(function (x) {
      var a3 = { p_code: H.ctx.code, p_photo: x.photo, p_thumb: x.thumb };
      return Promise.resolve(H.ctx.rpc('me_photo_save', Object.assign({ p_agree: true }, a3))).catch(function () { return H.ctx.rpc('me_photo_save', a3); }).then(function (r) {   /* 093 전이면 세 칸짜리로 */
        if (!r || !r.ok) { faceMsg(r && r.reason === 'agree' ? '먼저 안내를 읽고 동의에 체크해 주세요' : '올리지 못했어요. 잠시 뒤 다시 해 주세요.'); return; }
        H.face.has = true; H.facePv = x.thumb; repaintPicker(); faceMsg('올렸어요 · 선생님만 볼 수 있어요');
      });
    }).catch(function (e) { faceMsg(e.message || '올리지 못했어요.'); });
  }
  function deleteFace() {
    faceMsg('지우는 중…');
    var d3 = { p_code: H.ctx.code, p_photo: '', p_thumb: '' };
    Promise.resolve(H.ctx.rpc('me_photo_save', Object.assign({ p_agree: false }, d3))).catch(function () { return H.ctx.rpc('me_photo_save', d3); }).then(function (r) {
      if (!r || !r.ok) { faceMsg('지우지 못했어요.'); return; }
      H.face.has = false; H.facePv = ''; repaintPicker(); faceMsg('사진을 지웠어요');
    }, function () { faceMsg('지우지 못했어요.'); });
  }

  /* ---------- 이벤트 (한 번만) ---------- */
  var bound = false;
  function bind() {
    if (bound) return;
    bound = true;
    document.addEventListener('click', function (e) {
      if (!H) return;
      var t = e.target;
      if (t.closest('[data-gm-pick]')) { openPicker(); return; }
      if (t.closest('[data-gm-retry]') && H && H.ctx && H.ctx.appRetry) { H.ctx.appRetry(); render(H.host, H.ctx); return; }
      var go = t.closest('[data-gm-go]');
      if (go && H.ctx.go) { H.ctx.go(go.getAttribute('data-gm-go')); return; }
      var day = t.closest('[data-gm-day]');
      if (day) { var dt = day.getAttribute('data-gm-day'); H.open = H.open === dt ? '' : dt; var qs = document.getElementById('gmQuest'); if (qs) qs.outerHTML = questHtml(); return; }
      var sheet = t.closest('#gmSheet');
      if (!sheet) return;
      if (t.closest('[data-gm-close]') || t === sheet) { closePicker(); return; }
      var c = t.closest('[data-gm-char-pick]');
      if (c) { H.draft.char = c.getAttribute('data-gm-char-pick'); repaintPicker(); return; }
      var lv = H.g ? H.g.level.i : 0;
      var fr = t.closest('[data-gm-frame]');
      if (fr) { var fid = fr.getAttribute('data-gm-frame'); if (G().isOpen('frame', fid, lv)) { H.draft.frame = fid; repaintPicker(); } else msg('🔒 ' + G().lockText(G().item('frame', fid))); return; }
      var pr = t.closest('[data-gm-prop]');
      if (pr && pr.tagName === 'BUTTON') { var pid = pr.getAttribute('data-gm-prop'); if (G().isOpen('prop', pid, lv)) { H.draft.prop = pid; repaintPicker(); } else msg('🔒 ' + G().lockText(G().item('prop', pid))); return; }
      if (t.closest('[data-gm-face-del]')) { deleteFace(); return; }
      if (t.closest('[data-gm-save]')) {
        var d = { char: H.draft.char, frame: H.draft.frame, prop: H.draft.prop };
        msg('저장하는 중…');
        saveProfile(d).then(function (r) {
          if (r && r.ok) { closePicker(); paint(); }
          else msg(r && r.reason === 'parent' ? '캐릭터는 학생 링크에서 고를 수 있어요' : '저장하지 못했어요 · 이 기기에는 남겨 두었어요');
          if (!(r && r.ok)) paint();
        });
      }
    });
    /* 「레벨은 이렇게 올라요」 펼침 — 다시 그려도 그대로 (20261203b) */
    document.addEventListener('toggle', function (e) { if (H && e.target && e.target.id === 'gmLvInfo') H.lvOpen = !!e.target.open; }, true);
    document.addEventListener('change', function (e) {
      if (H && e.target.matches && e.target.matches('[data-gm-agree]')) { H.faceAgree = !!e.target.checked; repaintPicker(); return; }
      if (H && e.target.matches && e.target.matches('[data-gm-face]') && e.target.files && e.target.files[0]) uploadFace(e.target.files[0]);
    });
  }

  /* ---------- 홈 열기 ----------
     ctx = { code, student, canWrite, preview, rpc, appData() → Promise<data>, today, bounds[], period { from, to }, dday() → { name, badge },
             latestReport() → { week_start, label }, mogo() → { reports }, latestVideo() → { label }, badges Promise, go(view), base } */
  function render(host, ctx) {
    if (!host || !G()) return;
    bind();
    H = { host: host, ctx: ctx, prof: { can_edit: false }, g: null, q: null, open: '', loading: true, empty: false, badges: null, face: null, facePv: '',
          per: { kind: 'w4', picked: false, graph: false }, scores: [] };
    var mine = H;
    paint();
    /* 오답정리 · 지문 장악 점수 (숫자만 · hub_scores · migration-101 전이면 없음) */
    if (ctx.scoresP) ctx.scoresP.then(function (v) { if (H !== mine || !Array.isArray(v) || !v.length) return; H.scores = v; paintAnalysis(); }, function () {});
    loadProfile(ctx).then(function (p) { if (H !== mine) return; H.prof = p || { can_edit: false }; paint(); });
    /* 배지 받는 중이면 학생 카드 · 바로가기 「배지 …」 — 받으면 다시 그림 · 못 받으면 「–」 (0 으로 보였다가 바뀌던 것 · 20261205a) */
    if (ctx.routine) ctx.routine.then(function (v) { if (H !== mine) return; H.rpct = v && typeof v === 'object' ? v : null; if (H.rpct) paint(); }, function () { /* 꼬리표 없이 그대로 */ });
    H.bdgWait = !!ctx.badges;
    if (ctx.badges) ctx.badges.then(function (v) { if (H !== mine) return; H.bdgWait = false; if (v) H.badges = v; paint(); }, function () { if (H !== mine) return; H.bdgWait = false; paint(); });
    H.dd = null;
    if (ctx.ddayP) ctx.ddayP.then(function (v) {
      if (H !== mine || !v || typeof v !== 'object') return;
      H.dd = v.none ? false : { name: v.short || v.name, badge: v.n === 0 ? 'D-DAY' : 'D-' + v.n };
      paint();
    }, function () {});
    Promise.resolve().then(function () { return ctx.appData(); }).then(function (data) {
      if (H !== mine) return;
      H.loading = false;
      H.data = data || null;
      var period = typeof ctx.period === 'function' ? ctx.period() : ctx.period;
      H.g = data ? G().compute(data, { today: ctx.today, bounds: ctx.bounds || [], period: period }) : null;
      H.q = H.g ? H.g.quest : null;
      H.empty = !H.g || !H.g.total;
      if (!H.g) H.g = G().compute({ calendar: [] }, { today: ctx.today });
      paint();
      if (!ctx.preview && !(ctx.ended && ctx.ended())) celebrate();          /* 끝난 반 완주 기록 — 그 기간만 센 레벨이라 레벨 업 연출 없음 (20261216c) */
    }, function () { if (H !== mine) return; H.loading = false; H.data = null; H.g = G().compute({ calendar: [] }, { today: ctx.today }); H.empty = true; paint(); });
  }
  function refresh() { paint(); }
  /* 공유 사진에 쓰는 값 (share.js · 20261110k) — 홈이 이미 가진 것 중 캐릭터 · 레벨 · 이번 주 퀘스트 · 연속 제출 · 배지 수 · 이름만
     점수 · 정답률 · 모의고사 · 상담 · 제출물 · 링크 코드는 넘기지 않는다 */
  function shareData() {
    if (!H) return null;
    var c = H.ctx, st = c.student || {}, g = H.g, lv = g ? g.level : G().levelOf(0), p = G().clean(H.prof, lv.i);
    var ch = G().charOf(p.char), fr = G().item('frame', p.frame) || G().ITEMS.frame[0], b = H.badges || {}, k = b.kings || {};
    return {
      ready: !H.loading, name: st.name || '',
      char: { name: ch.name, src: G().charSrc(ch.id, c.base), mascot: !!ch.mascot, prop: ch.mascot ? '' : (G().PROP_SVG[p.prop] || ''), ring: fr.color },
      level: { n: lv.i + 1, name: lv.name, icon: LV_ICON[lv.i] },
      quest: H.q ? { done: H.q.done, m: H.q.m, perfect: !!H.q.perfect } : null,
      streak: g ? (lite() ? streakV() : g.streak) || 0 : 0,
      badges: { weekly: +b.perfect || 0, monthly: (b.months || []).length, wrong: +k.wrong || 0, text: +k.text || 0 }
    };
  }
  function markSeen(code, week) { if (code && week) store('mhub.seenrep.' + code, week); }
  /* 새 소식 표시를 홈 칸에 바로 (NewMarks.paint · 20261228j) — 다시 그리지 않고 NEW · 보라 테두리만 붙였다 뗌 */
  function marks(m) {
    if (!m) return;
    /* 필기 칸은 「오늘 올려 주세요」(그 반 수업 날 · 아직 안 올림 · 학생만 · 20261228k) — 영상 NEW 는 영상·필기 탭 「N」에만 */
    [['gmGoNotice', m.notice, 'NEW'], ['gmGoRep', m.report, 'NEW'], ['gmGoPhoto', m.photo, '오늘 올려 주세요'], ['gmGoMogo', m.mogo, 'NEW']].forEach(function (x) {
      var el = document.getElementById(x[0]);
      if (!el) return;
      el.classList.toggle('is-new', !!x[1]);
      if (x[0] === 'gmGoPhoto') el.classList.toggle('is-due', !!x[1]);
      var t = el.querySelector('.gm-go__t'), s = t && t.querySelector('.gm-go__new2');
      if (x[1] && t && !s) t.insertAdjacentHTML('beforeend', ' <span class="gm-go__new2' + (x[2] !== 'NEW' ? ' gm-go__due' : '') + '">' + x[2] + '</span>');
      if (!x[1] && s) s.parentNode.removeChild(s);
    });
    var fh = document.querySelector('#hoFiles .ho-files__t'), fn = fh && fh.querySelector('.ho-files__new');
    if (fh && m.files && !fn) fh.insertAdjacentHTML('beforeend', ' <b class="ho-files__new">NEW</b>');
    if (fn && !m.files) fn.parentNode.removeChild(fn);
  }

  /* 완주증 목록을 늦게 받으면 — 바로가기 카드 글 · 배지 탭 점만 고침 (홈 전체를 다시 그리지 않음) */
  global.addEventListener('mh:fin', function () {
    if (!lite()) return;
    var g = document.getElementById('gmGoBdg');
    if (g) { var tmp = document.createElement('div'); tmp.innerHTML = shortcutsHtml(); var nb = tmp.querySelector('#gmGoBdg'); if (nb) g.parentNode.replaceChild(nb, g); }
    dot();
  });
  global.HubHome = { render: render, refresh: refresh, markSeen: markSeen, store: store, marks: marks, heroHtml: function () { return H && !H.loading && H.g ? heroHtml() : ""; },   /* 앱 상자 접힘 카드 (app-home-link.js · 20261217b) */ openPicker: openPicker, shareData: shareData, paintSide: function () { if (H) paintSide(); }, seenBadge: seenBadge, _state: function () { return H; },
                     _keep: { firstRec: function () { return firstRec(); }, todayOpen: function () { return todayOpen(); } } };
})(window);
