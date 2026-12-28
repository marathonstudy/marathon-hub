/* ============================================================
   sync-pend.js — 「집계 중」 날 (20261222h)
   앱 기록은 서버가 때때로 받아 온다(app_records.fetched_at). 받는 일이 밀리면
   마지막으로 받은 날 뒤의 평일은 앱에 냈어도 아직 「안 냄(none)」으로 남아 ✕ 로 보였다.
   → 마지막으로 받은 날(fetched_at 의 한국 날짜) 뒤 ~ 오늘 앞의 평일은
     ✕ 대신 연회색 「집계 중」 · 제출 수 분모 · 미제출에서 모두 뺀다.
     · 받은 날 그 자체 · 그 앞 날은 그대로 · 오늘은 원래 「오늘(마감 전)」 그대로 · 토 · 일은 원래 세지 않음
     · 조교가 직접 고친 칸(fixed)은 그대로
   러닝노트 · 코치룸 · 레포트가 같이 쓴다 (AppWeek · OnlineRun · hub.js · today.js …)

   SyncPend.dayOf(at)                 — 받은 시각 → 한국 날짜 'YYYY-MM-DD' (모르면 '')
   SyncPend.isPend(iso, at, today)    — 그날이 「집계 중」인지 (평일 · 받은 날 뒤 · 오늘 앞)
   SyncPend.of(data, iso, today)      — data.syncAt 으로 isPend
   SyncPend.days(at, today)           — 「집계 중」 평일 목록
   SyncPend.mark(data, at, today)     — 복사본: data.syncAt = at · 그날들의 달력 칸 status 'none' → 'wait' (원본은 그대로)
   SyncPend.agoText(at, now)          — 「방금」 · 「n분 전」 · 「n시간 전」 · 「n일 전」
   SyncPend.agoHtml(at, now)          — 러닝노트 작은 줄 「앱 기록 반영: n분 전」 (받은 시각이 없으면 '')
   SyncPend.MARK · TIP · cellHtml(cls) — 칸 글자 · 설명
   SyncPend.todayWait(data, at, today, now) — 오늘 칸 밑 작은 「집계 중」을 붙일지
        (오늘 낸 기록이 아직 없고 · 받은 지 1시간이 넘음 · 오늘 칸 글자 「오늘」 · 셈은 그대로)
   SyncPend.todaySub() — 오늘 칸 밑 작은 「집계 중」 글자 조각
   ============================================================ */
(function (global) {
  'use strict';

  var MARK = '집계 중';
  var TIP = '집계 중 — 앱 기록을 아직 받지 못한 날';

  function valid(iso) { return /^\d{4}-\d{2}-\d{2}$/.test(String(iso || '')); }
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  /* 받은 시각 — 숫자(ms) · ISO 글 · Date 모두 받는다 */
  function msOf(at) {
    if (at == null || at === '') return NaN;
    if (typeof at === 'number') return at > 0 ? at : NaN;
    if (at instanceof Date) return at.getTime();
    return Date.parse(String(at));
  }
  function kstDay(ms) { return new Date(ms + 9 * 3600000).toISOString().slice(0, 10); }
  function todayKst() { return global.DDay && DDay.today ? DDay.today() : kstDay(Date.now()); }
  function dayOf(at) { var t = msOf(at); return isFinite(t) ? kstDay(t) : ''; }
  function weekday(iso) { var w = new Date(iso + 'T00:00:00Z').getUTCDay(); return global.AppWeek && AppWeek.isWeekend ? !AppWeek.isWeekend(iso) : w !== 0 && w !== 6; }   /* AppWeek 스위치 (20261229e) */
  function addDays(iso, n) { var d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

  function isPend(iso, at, today) {
    var d = String(iso || '').slice(0, 10), t = valid(today) ? today : todayKst(), f = dayOf(at);
    return !!f && valid(d) && d > f && d < t && weekday(d);
  }
  function of(data, iso, today) { return !!data && isPend(iso, data.syncAt, today); }
  function days(at, today) {
    var t = valid(today) ? today : todayKst(), f = dayOf(at), out = [];
    if (!f) return out;
    for (var d = addDays(f, 1), k = 0; d < t && k < 400; d = addDays(d, 1), k++) if (weekday(d)) out.push(d);
    return out;
  }

  /* 같은 data · 같은 받은 시각 · 같은 오늘이면 같은 복사본 (여러 번 그려도 한 번만 만든다) */
  var MEMO = typeof WeakMap === 'function' ? new WeakMap() : null;
  function mark(data, at, today) {
    if (!data || typeof data !== 'object') return data;
    var t = valid(today) ? today : todayKst(), ms = msOf(at);
    if (!isFinite(ms)) return data;
    var iso = new Date(ms).toISOString();
    if (data.syncAt === iso && data._pendT === t) return data;
    if (MEMO) { var m = MEMO.get(data); if (m && m.at === iso && m.t === t) return m.v; }
    var out = {};
    Object.keys(data).forEach(function (k) { out[k] = data[k]; });
    out.syncAt = iso;
    out._pendT = t;
    if (Array.isArray(data.calendar)) {
      out.calendar = data.calendar.map(function (c) {
        if (!c || c.fixed || c.status !== 'none' || !isPend(c.date, iso, t)) return c;
        var x = {}; Object.keys(c).forEach(function (k) { x[k] = c[k]; });
        x.status = 'wait';
        return x;
      });
    }
    if (MEMO) MEMO.set(data, { at: iso, t: t, v: out });
    return out;
  }

  /* 오늘 칸 (20261222h 추가) — 「오늘」 글자는 늘 그대로 · 오늘 낸 기록이 아직 없고 받은 지 1시간이 넘었으면 밑에 작게 「집계 중」
     셈(분모에서 뺌 · 냈으면 넣음)은 원래 그대로 — 표시만 */
  var HOUR = 3600000;
  function todayWait(data, at, today, now) {
    var t = valid(today) ? today : todayKst(), ms = msOf(at != null && at !== '' ? at : data && data.syncAt);
    if (!isFinite(ms)) return false;
    if ((now != null ? +now : Date.now()) - ms <= HOUR) return false;
    if (data && typeof data === 'object') {
      if ((data.calendar || []).some(function (c) { return c && c.date === t && (c.status === 'onTime' || c.status === 'late'); })) return false;
      if ((data.history || data.recent || []).some(function (h) { var x = h && h.submittedAt ? Date.parse(h.submittedAt) : NaN; return isFinite(x) && kstDay(x) === t; })) return false;
    }
    return true;
  }
  function todaySub() { return '<small class="sync-wait-sm" title="' + esc(TIP) + '">' + MARK + '</small>'; }
  function agoText(at, now) {
    var t = msOf(at);
    if (!isFinite(t)) return '';
    var m = Math.floor(Math.max(0, (now != null ? +now : Date.now()) - t) / 60000);
    return m < 1 ? '방금' : m < 60 ? m + '분 전' : m < 1440 ? Math.floor(m / 60) + '시간 전' : Math.floor(m / 1440) + '일 전';
  }
  function agoHtml(at, now) {
    var s = agoText(at, now);
    return s ? '<p class="sync-ago" data-sync-ago title="서버가 앱 기록을 마지막으로 받아 온 때">앱 기록 반영: ' + esc(s) + '</p>' : '';
  }
  /* 칸 하나 — 연회색 「집계 중」 (cls 는 부르는 쪽 칸 이름) */
  function cellHtml(cls, label) {
    return '<span class="' + esc(cls || '') + ' sync-wait" title="' + esc(label || TIP) + '" aria-label="' + esc(label || TIP) + '">' + MARK + '</span>';
  }

  /* 20261222i — 이번 주 칸이 모두 「집계 중」 · 「오늘」뿐이면(지난 평일 집계 중이 하나라도 · 또는 오늘 칸 작은 집계 중) 요약 「기록 집계 중」
     list: 칸 [{ hw | kind, tw }] — 앞으로 올 날 · 과제 없는 날 · 주말 · 신입생 칸은 보지 않음 */
  var WEEK = '기록 집계 중', SKIP = { future: 1, off: 1, weekend: 1, 'new': 1, rest: 1 };
  function weekWait(list) {
    var xs = (list || []).filter(function (x) { var k = x && (x.hw || x.kind); return k && !SKIP[k]; });
    if (!xs.length) return false;
    var all = xs.every(function (x) { var k = x.hw || x.kind; return k === 'wait' || k === 'today'; });
    return all && xs.some(function (x) { var k = x.hw || x.kind; return k === 'wait' || (k === 'today' && !!x.tw); });
  }
  /* 「n월 숙제」 목록 — 그 달의 집계 중인 날(지난 평일 · 받은 날 뒤) · 「MM/DD · 집계 중」 줄 */
  function monthWait(data, ym, today) {
    if (!data || !data.syncAt) return [];
    return days(data.syncAt, today).filter(function (d) { return d.slice(0, 7) === ym; });
  }
  function waitRowHtml(iso) {
    return '<p class="hwm-wait" title="' + esc(TIP) + '"><span class="num">' + iso.slice(5, 7) + '/' + iso.slice(8, 10) + '</span> · ' + MARK + '</p>';
  }
  /* 기록에 붙은 반 기준으로 셈 (AppWeek.under · 코치룸 학생마다 · 20261229e) — 붙지 않은 기록은 그대로 */
  function byData(fn) { return function () { var a = arguments, s = this; return global.AppWeek && AppWeek.under ? AppWeek.under(a[0], function () { return fn.apply(s, a); }) : fn.apply(s, a); }; }
  global.SyncPend = { WEEK: WEEK, weekWait: weekWait, monthWait: monthWait, waitRowHtml: waitRowHtml, MARK: MARK, TIP: TIP, dayOf: dayOf, isPend: isPend, of: of, days: days, mark: function (d, at, t) { var r = byData(mark).call(this, d, at, t); return global.AppWeek && AppWeek.copyBind ? AppWeek.copyBind(d, r) : r; }, agoText: agoText, agoHtml: agoHtml, cellHtml: cellHtml, todayWait: todayWait, todaySub: todaySub };
})(window);
