/* ============================================================
   ended-class.js — 끝난(종강 · 보관) 현강 반 「완주 기록」 (20261216c · migration-162 _class_mode.ended)

   지금 듣는 반이 하나도 없고 보관한 현강 반만 있는 학생 — 러닝노트를 그 반이 실제로 진행된 기간만으로 보여 준다
     기간 = 첫 수업일 ~ 종강일 · 종강일이 없으면 마지막 수업 주의 끝(마지막 수업일 + 6일) · 그것도 없으면 보관한 날
     앱 기록은 그 기간 날짜만 남기고(clip) 화면의 「오늘」은 기간 다음 날(next)로 — 기간 뒤 날짜에 ✕ · 아직 안 온 날 · 달리는 중 · 0일 연속이 생기지 않음
     배지도 그 기간에 걸친 주 · 달만(clipBadges)
   지금 진행 중인 반(현강 · 온라인)이 하나라도 있으면 쓰지 않는다(hub.js) · 결산(?y=) 화면은 그대로
   20261225g — 미수강(코치룸 · 앱 모두 지금 관리 대상 반 없음 · NoteStats.enrolled)이면 마지막 관리 대상 앱 반 기간(fromApp)으로 같은 화면
   ============================================================ */
(function (global) {
  'use strict';

  function valid(d) { return /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')); }
  function iso(d) { var s = String(d == null ? '' : d).slice(0, 10); return valid(s) ? s : ''; }
  function plus(d, n) { return new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
  function md(d) { return (+d.slice(5, 7)) + '/' + (+d.slice(8, 10)); }
  function kstDay(v) { var t = Date.parse(String(v || '')); return isFinite(t) ? new Date(t + 9 * 3600000).toISOString().slice(0, 10) : ''; }

  /* 한 반의 기간 — { name, line, from, to, next } · 못 정하면 null
     today 를 주면 기간 끝은 늦어도 어제(보관한 반인데 계산상 끝이 오늘 뒤면 보관한 날 · 그것도 오늘 뒤면 어제) */
  function period(c, today) {
    if (!c || typeof c !== 'object' || !c.name) return null;
    var first = iso(c.first), last = iso(c.last), endOn = iso(c.end_on), arch = iso(c.archived);
    var from = first || (last ? last : '');
    var to = endOn || (last ? plus(last, 6) : '') || arch || (from ? plus(from, 27) : '');
    if (!from || !to) return null;
    if (valid(today) && to >= today) to = arch && arch < today && arch >= from ? arch : plus(today, -1);
    if (to < from) return null;
    return { name: String(c.name), line: String(c.line || c.name), from: from, to: to, next: plus(to, 1) };
  }

  /* 고르기 — 지금 듣는 반이 하나도 없을 때만 · 끝난 반 중 가장 늦게 끝난 반 */
  function pick(mode, today) {
    if (!mode || !Array.isArray(mode.ended) || !mode.ended.length) return null;
    if (Array.isArray(mode.classes) && mode.classes.some(function (x) { return x && x.name; })) return null;
    var best = null;
    mode.ended.forEach(function (c) { var p = period(c, today); if (p && (!best || p.to > best.to)) best = p; });
    return best;
  }

  /* 미수강(20261225g) — 코치룸에도 앱에도 지금 관리 대상 반이 없을 때(NoteStats.enrolled === false) 마지막 관리 대상 앱 반의 기간
     · 앱 반 중 월별 · 썸머 · 윈터 마라톤(NoteStats.clsManaged · 정지 반 뺌) · 이름에 달이 있으면 그 달 1일 ~ 말일(OnlineRun.metaSpan) · 어제까지 끝난 반 중 가장 늦게 끝난 반
     · 관리 대상 반이 하나도 없으면 낸 기록(정시 · 늦게)의 첫날 ~ 마지막 날을 「지난 기록」으로(관리 대상 아닌 반 이름은 쓰지 않음)
     · 고를 수 없으면 null(예전 화면) */
  /* 20261225j(migration-219) — 코치룸 반 목록에 남아 있지만 끝나는 날(end · _cls_end)이 지난 반(이름에 달이 없는 반 · 예: 파이널 마라톤) 중 가장 늦게 끝난 반 */
  function fromHub(mode, today) {
    if (!mode || !Array.isArray(mode.classes) || !valid(today)) return null;
    var best = null;
    mode.classes.forEach(function (c) {
      if (!c || !c.name || /체험/.test(String(c.name)) || !valid(c.end) || c.end >= today) return;
      var from = valid(c.from) && c.from <= c.end ? c.from : plus(c.end, -27);
      if (!best || c.end > best.to) best = { name: String(c.name), line: String(c.line || c.name), from: from, to: c.end, next: plus(c.end, 1), src: 'hub' };
    });
    return best;
  }
  function fromApp(data, today) {
    if (!data || typeof data !== 'object' || !valid(today)) return null;
    var NS = global.NoteStats, OR = global.OnlineRun, best = null;
    var cs = [].concat(Array.isArray(data.classes) ? data.classes : [], data.old && Array.isArray(data.old.classes) ? data.old.classes : []);
    cs.forEach(function (c) {
      if (!c || typeof c !== 'object' || c.sus || !(NS && NS.clsManaged && NS.clsManaged(c.title))) return;
      var m = OR && OR.metaSpan ? OR.metaSpan(c) : c, from = iso(m.openDate), to = iso(m.closeDate);
      if (!from || !to || to < from || to >= today) return;
      if (!best || to > best.to) best = { name: String(c.title), line: String(c.title), from: from, to: to, next: plus(to, 1), src: 'app' };
    });
    if (best) return best;
    var ds = [];
    [].concat(Array.isArray(data.calendar) ? data.calendar : [], data.old && Array.isArray(data.old.calendar) ? data.old.calendar : []).forEach(function (c) {
      if (c && valid(c.date) && c.date < today && (c.status === 'onTime' || c.status === 'late')) ds.push(c.date);
    });
    if (!ds.length) return null;
    ds.sort();
    return { name: '지난 기록', line: '지난 기록', from: ds[0], to: ds[ds.length - 1], next: plus(ds[ds.length - 1], 1), src: 'app', gen: true };
  }

  /* 앱 기록 자르기 — 그 기간 날짜 칸만 · 그 날짜에 걸린 강(회차)의 과제 · 강 정보만 · 반 정보는 그 기간 · 구간 없음 */
  var MEMO = { src: null, key: '', out: null };
  function inP(d, p) { return valid(d) && d >= p.from && d <= p.to; }
  function clip(data, p) {
    if (!data || typeof data !== 'object' || !p) return data;
    var key = p.from + '|' + p.to;
    if (MEMO.src === data && MEMO.key === key) return MEMO.out;
    var old = data.old && typeof data.old === 'object' ? data.old : null;
    var cal = (Array.isArray(data.calendar) ? data.calendar : []).filter(function (c) { return c && inP(c.date, p); });
    var oCal = old && Array.isArray(old.calendar) ? old.calendar.filter(function (c) { return c && inP(c.date, p); }) : null;
    var keep = {}, seen = {};
    [].concat(cal, oCal || []).forEach(function (c) { if (+c.order > 0) keep[+c.order] = 1; });
    [].concat(Array.isArray(data.calendar) ? data.calendar : [], old && Array.isArray(old.calendar) ? old.calendar : []).forEach(function (c) { if (c && +c.order > 0) seen[+c.order] = 1; });
    /* 과제 한 건 — 그 기간 날짜 칸의 강이면 · 날짜 칸이 없는 강이면 낸 날이 그 기간일 때만 */
    var hOk = function (h) {
      if (!h || typeof h !== 'object') return false;
      if (h.order != null && keep[+h.order]) return true;
      if (h.order != null && seen[+h.order]) return false;
      return inP(kstDay(h.submittedAt), p);
    };
    var out = Object.assign({}, data, { calendar: cal });
    if (Array.isArray(data.history)) out.history = data.history.filter(hOk);
    if (Array.isArray(data.recent)) out.recent = data.recent.filter(hOk);
    if (Array.isArray(data.lectures)) out.lectures = data.lectures.filter(function (l) { return l && l.order != null && keep[+l.order]; });
    if (old) out.old = Object.assign({}, old, { calendar: oCal || [], history: Array.isArray(old.history) ? old.history.filter(hOk) : old.history });
    /* 반 정보 — 기간과 겹치는 앱 반(없으면 그 기간 반 하나) · 날짜는 기간 안으로 · 구간 없음(「n구간 달리는 중」 없음) */
    var offs = {};
    (out.lectures || []).forEach(function (l) { var o = Math.floor(+l.order / 1000) * 1000; offs[o] = (offs[o] || 0) + 1; });
    var off = +Object.keys(offs).sort(function (a, b) { return offs[b] - offs[a]; })[0] || 0;
    var cs = (Array.isArray(data.classes) ? data.classes : []).filter(function (c) {
      return c && typeof c === 'object' && !(valid(c.openDate) && c.openDate > p.to) && !(valid(c.closeDate) && c.closeDate < p.from);
    }).map(function (c) {
      var o = Object.assign({}, c, { openDate: valid(c.openDate) && c.openDate > p.from ? c.openDate : p.from, closeDate: valid(c.closeDate) && c.closeDate < p.to ? c.closeDate : p.to, hasSections: false });
      delete o.sectionStats;
      return o;
    });
    if (!cs.length) cs = [{ title: p.name, openDate: p.from, closeDate: p.to, hasSections: false, refundThreshold: 70, off: off }];
    out.classes = cs;
    out.ended = { name: p.name, from: p.from, to: p.to };
    MEMO = { src: data, key: key, out: out };
    return out;
  }

  /* 배지 — 그 기간에 걸친 주 · 달만 · 「오늘」은 기간 끝 */
  function clipBadges(b, p) {
    if (!b || typeof b !== 'object' || !p) return b;
    var wIn = function (w) { var f = iso(w && (w.from || w.week)), t = iso(w && (w.to || w.lesson || w.week)); return !!f && !!t && f <= p.to && t >= p.from; };
    var weeks = (Array.isArray(b.weeks) ? b.weeks : []).filter(wIn);
    var yf = p.from.slice(0, 7), yt = p.to.slice(0, 7), mIn = function (m) { m = String(m || '').slice(0, 7); return m >= yf && m <= yt; };
    var out = Object.assign({}, b, {
      today: p.to, weeks: weeks, ended: true,
      perfect: weeks.filter(function (w) { return w.perfect; }).length,
      filled: weeks.filter(function (w) { return w.perfect && w.filled; }).length,
      months: (Array.isArray(b.months) ? b.months : []).filter(mIn),
      cur: b.cur && mIn(b.cur) ? b.cur : null
    });
    if (Array.isArray(b.mfill)) out.mfill = b.mfill.filter(function (f) { return f && mIn(f.m); });
    if (iso(b.start) && iso(b.start) < p.from) out.start = p.from;
    if (iso(b.first) && iso(b.first) < p.from) out.first = p.from;
    if (b.kings && typeof b.kings === 'object') {
      var kw = (Array.isArray(b.kings.weeks) ? b.kings.weeks : []).filter(function (k) { var l = iso(k && k.lesson); return l && l >= p.from && l <= plus(p.to, 7); });
      out.kings = Object.assign({}, b.kings, { weeks: kw, wrong: kw.filter(function (k) { return k.kind === 'wrong'; }).length, text: kw.filter(function (k) { return k.kind === 'text'; }).length });
    }
    return out;
  }

  /* 기간 달 — 최근 달부터(달력 탭 ◀ ▶) */
  function months(p) {
    var out = [];
    if (!p) return out;
    for (var ym = p.to.slice(0, 7); ym >= p.from.slice(0, 7) && out.length < 12;) {
      out.push(ym);
      var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1;
      ym = m ? y + '-' + String(m).padStart(2, '0') : (y - 1) + '-12';
    }
    return out;
  }

  function label(p) { return p ? md(p.from) + '~' + md(p.to) : ''; }
  function title(p) { return p ? p.name + (p.gen ? '' : ' 완주 기록') + ' (' + label(p) + ')' : ''; }

  global.EndedClass = { period: period, pick: pick, fromApp: fromApp, fromHub: fromHub, clip: clip, clipBadges: clipBadges, months: months, label: label, title: title };
})(window);
