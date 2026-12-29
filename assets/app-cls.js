/* 앱 반이 둘 이상일 때 셈에 쓰는 반 — 한 곳 (20261229h)
   앱 공유 리포트는 반마다 달력 · 과제 · 강의를 주고, 서버(app-sync mergeClasses)가 반마다 강 번호를 1000씩 띄워(off) 한 기록으로 합친다.
   달력은 날짜마다 한 칸만 남겨(낸 쪽 · 같으면 먼저 정렬된 반) 현강 학생은 「국어 마라톤」 달력과 「문법 특강」 달력이 날마다 섞였다
   (반 순서에 따라 학생마다 다른 반이 남고 · 둘째 반 1강은 강 번호 1001).
   규칙 — 반 이름에 「특강」이 있는 반은 과제 셈(● △ ✕ · 제출 일수 · 미제출 · 연속 · 우수자 · 배지)에서 뺀다 · 남는 반이 셈 반
     · 반이 하나 · 특강뿐 · 특강 없음 → 기록 그대로(같은 객체 — 온라인 학생 · 반 하나 현강 학생은 글자 하나까지 같음)
     · 저장된 반별 달력(cals · 20261229h 부터 app-sync 가 저장)이 있으면 그 셈 반 달력을 그대로 · 없으면 합친 달력에서 특강 강 번호 칸을 뺌(다음 동기화부터 cals)
     · 과제 · 강의 기록도 강 번호(off)로 나눔 · 특강 것은 sp 에 그대로 보관(문법 영상 한 줄 · 차시별 진도)
   셈 함수(AppWeek · NoteStats · 코치룸 · achieve · note-remind)는 이 결과(view)만 받는다 · 서버 SQL 은 migration-254 _mh_cnt 가 같은 규칙
   원본(app_records)은 바꾸지 않는다 — 보여 주고 셀 때만 나눔
   20261229i — view(data, online): 온라인 반 학생(online 참)은 늘 기록 그대로(구간 · 환급 · 축하금 · 도전 과제 · 노트 알림 숫자 그대로) · 서버 SQL 은 _mh_cnt_s(학생, 기록)
     keep(data, cut): 가벼운 기록(app-sync · app-report lite · 코치룸 「오늘」 저장본)에 반 정보(classes · susCls) · 반별 달력(cals · cut 날부터)을 같이 실어 거기서도 view 가 셈 반을 고름
   20261229j — hw(data, isWknd): 과제 수는 1일 1지문만 — 주말 어휘 제출(앱 달력에서 그 강 번호 칸이 모두 주말인 과제)을 기록에서 뺀 사본
     현강 · 온라인 모두(어휘는 의무 아님) · 주말 = 부르는 쪽 판정(AppWeek.isWeekend · 평일 수업 현강 반은 수업 전날만) · 안 주면 AppWeek(그 기록에 붙은 반 기준) · 없으면 토 · 일
     보여 주기(7칸 「어휘 ✓」 · 「낸 날」)는 그대로 — 셀 때(도전 과제 「과제 제출」)만 · 강 번호를 모르는 기록은 그대로 셈 · 지난 반 기록(old)도 그 달력으로 같은 규칙 */
(function (global) {
  'use strict';
  var SP = /특강/;                                   /* 셈에서 빼는 반 — 반 이름 낱말 하나(반 이름 자체는 적지 않음) */
  var RANK = { onTime: 3, late: 2, none: 1 };
  function arr(x) { return Array.isArray(x) ? x : []; }
  function num(x) { var n = Number(x); return isFinite(n) ? n : 0; }
  function isSp(c) { return SP.test(String((c && (c.title || c.classTitle)) || '')); }
  function metas(data) { return arr(data && data.classes).filter(function (c) { return c && typeof c === 'object' && !c.sus && c.off != null && isFinite(+c.off); }); }

  /* 반 나눔 — null 이면 나눌 것 없음(기록 그대로) */
  function split(data) {
    if (!data || typeof data !== 'object') return null;
    var cl = metas(data);
    if (cl.length < 2) return null;
    var sp = cl.filter(isSp), cnt = cl.filter(function (c) { return !isSp(c); });
    if (!sp.length || !cnt.length) return null;
    var offs = cl.concat(arr(data.susCls).filter(function (c) { return c && c.off != null && isFinite(+c.off); }))
      .map(function (c) { return +c.off; }).sort(function (a, b) { return a - b; });
    var C = {}, S = {};
    cnt.forEach(function (c) { C[+c.off] = 1; });
    sp.forEach(function (c) { S[+c.off] = 1; });
    return { offs: offs, cnt: C, sp: S, spCls: sp, cntCls: cnt };
  }
  /* 강 번호 → 그 반 띄움 값(off) — off 보다 큰 첫 반(강 번호는 off + 1 부터) · 0 이하는 null(어느 반인지 모름) */
  function offOf(order, offs) {
    order = num(order);
    if (!(order > 0)) return null;
    var b = null;
    for (var i = 0; i < offs.length; i++) if (offs[i] < order) b = offs[i];
    return b;
  }
  function byDate(list) {
    var m = {};
    list.forEach(function (c) {
      if (!c || !c.date) return;
      var k = String(c.date), o = m[k];
      if (!o || (RANK[c.status] || 0) > (RANK[o.status] || 0)) m[k] = c;
    });
    return Object.keys(m).sort().map(function (k) { return m[k]; });
  }

  var MEMO = typeof WeakMap === 'function' ? new WeakMap() : null;
  function view(data, online) {
    if (online) return data;
    var X = split(data);
    if (!X) return data;
    var hit = MEMO && MEMO.get(data);
    if (hit) return hit;
    var inC = function (o) { var f = offOf(o, X.offs); return f != null && !!X.cnt[f]; };
    var inS = function (o) { var f = offOf(o, X.offs); return f != null && !!X.sp[f]; };
    var cals = arr(data.cals).filter(function (x) { return x && x.off != null && Array.isArray(x.cal); });
    var cc = cals.filter(function (x) { return X.cnt[+x.off]; }), sc = cals.filter(function (x) { return X.sp[+x.off]; });
    var all = arr(data.calendar);
    /* 반별 달력이 덮는 날은 셈 반 달력 · 그 밖 날(cals 저장 전 옛 날짜)은 합친 달력에서 특강 강 번호 칸을 뺀 것 */
    var cov = {};
    cals.forEach(function (x) { x.cal.forEach(function (c) { if (c && c.date) cov[String(c.date)] = 1; }); });
    var merged = all.filter(function (c) { return c && !cov[String(c.date)] && (!(num(c.order) > 0) || inC(c.order) || c.fixed); });
    var calendar = cc.length ? byDate(merged.concat([].concat.apply([], cc.map(function (x) { return x.cal; })))) : merged;
    var spCal = sc.length ? byDate([].concat.apply([], sc.map(function (x) { return x.cal; }))) : all.filter(function (c) { return c && inS(c.order); });
    if (!cc.length) calendar = calendar.filter(function (c) { return c; });
    var keepH = function (h) { return !h || !(num(h.order) > 0) || inC(h.order); };
    var out = Object.assign({}, data, {
      calendar: calendar,
      history: arr(data.history).filter(keepH),
      lectures: arr(data.lectures).filter(function (l) { return l && inC(l.order); }),
      sp: {
        classes: X.spCls,
        calendar: spCal,
        history: arr(data.history).filter(function (h) { return h && inS(h.order); }),
        lectures: arr(data.lectures).filter(function (l) { return l && inS(l.order); })
      },
      cntSrc: cc.length ? 'cals' : 'merged'
    });
    if (Array.isArray(data.recent)) out.recent = data.recent.filter(keepH);
    if (MEMO) MEMO.set(data, out);
    return out;
  }

  /* 특강 강의 한 줄 — 「다음 수업까지 문법 영상」: 마감 기간(AppWeek.dueSpan — 지난 수업 다음 날 ~ 다음 수업일 · 20261229i) 안에 마감인 특강 강 · 영상 열어 봄 n/m · 마감일
     (수업 일정을 모를 때만 그 주 월 ~ 일 · spWeek)
     마감일 = 강 제목 · 과제 제목의 「n/n까지」(앱 제목) · 없으면 빠짐(20261229k · 예전엔 특강 달력 날짜) · 과제 0/1 은 쓰지 않음(표시 · 셈 없음) */
  function dueOf(l, sp, year) {
    var t = String((l && l.title) || '');
    (sp.history || []).forEach(function (h) { if (h && num(h.order) === num(l.order) && h.title) t += ' ' + h.title; });
    var m = /(\d{1,2})\s*[\/.월]\s*(\d{1,2})\s*일?\s*(?:\([^)]*\)\s*)?까지/.exec(t);
    if (m) {
      var mo = +m[1], d = +m[2];
      if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
        var y = +String(year).slice(0, 4), ref = String(year);
        var c = [y - 1, y, y + 1].map(function (yy) { return yy + '-' + (mo < 10 ? '0' : '') + mo + '-' + (d < 10 ? '0' : '') + d; })
          .sort(function (a, b) { return Math.abs(Date.parse(a) - Date.parse(ref)) - Math.abs(Date.parse(b) - Date.parse(ref)); })[0];
        return c;
      }
    }
    return '';                                        /* 20261229k — 제목에 「n/n까지」가 없는 강의는 빠짐(예전: 특강 달력 날짜로 대신) — 앱 제목 마감일만 */
  }
  function addD(d, n) { var t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
  function monOf(d) { var w = new Date(d + 'T00:00:00Z').getUTCDay(); return addD(d, -((w + 6) % 7)); }
  function spIn(data, from, to, ref) {
    var sp = data && data.sp;
    if (!sp || !from || !to) return null;
    var ls = arr(sp.lectures).map(function (l) { return { l: l, due: dueOf(l, sp, ref || to) }; }).filter(function (x) { return x.due && x.due >= from && x.due <= to; });
    var title = (sp.classes[0] && sp.classes[0].title) || '';
    if (!ls.length) return { from: from, to: to, n: 0, m: 0, due: '', lecs: 0, title: title };
    var n = 0, m = 0, due = '';
    ls.forEach(function (x) { m += num(x.l.videosTotal); n += Math.min(num(x.l.videosDone), num(x.l.videosTotal)); if (x.due > due) due = x.due; });
    /* 강의마다 칸 하나(20261229k · 표시만 — n · m · due · lecs 숫자는 그대로) — no = 그 특강 반 안의 강 번호 · name = 제목(마감 글 뺌) · done/total = 영상 열어 봄 */
    var offs = arr(sp.classes).map(function (c) { return num(c && c.off); });
    var items = ls.map(function (x) {
      var o = num(x.l.order), f = offOf(o, offs), tot = num(x.l.videosTotal), dn = Math.min(num(x.l.videosDone), tot);
      return { no: f != null && o - f > 0 ? o - f : o, name: lecName(x.l.title), due: x.due, done: dn, total: tot };
    }).sort(function (a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : a.no - b.no; });
    return { from: from, to: to, n: n, m: m, due: due, lecs: ls.length, title: title, items: items };
  }
  /* 강의 제목에서 「(1/4까지)」 · 「1/4(월)까지」 같은 마감 글과 앞의 「n강 · n회」를 빼고 짧게 */
  function lecName(t) {
    var s = String(t || '').replace(/[(\[]?\s*\d{1,2}\s*[\/.월]\s*\d{1,2}\s*일?\s*(?:\([^)]*\)\s*)?까지\s*[)\]]?/g, ' ')
      .replace(/^\s*\d{1,3}\s*(?:강|회|차시?)\s*[.:·\-]?\s*/, '').replace(/\s+/g, ' ').trim();
    return s.length > 40 ? s.slice(0, 39) + '…' : s;
  }
  function spWeek(data, today) {
    if (!today) return null;
    var mon = monOf(today), w = spIn(data, mon, addD(mon, 6), today);
    if (w) { w.mon = w.from; w.sun = w.to; }
    return w;
  }

  /* 가벼운 기록에 같이 싣는 반 정보 — 반이 둘 이상일 때만(하나면 view 가 쓰지 않음) · cut(YYYY-MM-DD)이 있으면 그날부터 달력만 */
  function keep(data, cut) {
    var cl = arr(data && data.classes);
    if (cl.length < 2) return {};
    var meta = function (c) { var o = { title: String((c && (c.title || c.classTitle)) || '').slice(0, 120), off: c && c.off }; if (c && c.sus) o.sus = c.sus; return o; };
    var out = { classes: cl.filter(Boolean).map(meta) };
    var sus = arr(data.susCls).filter(Boolean).map(meta);
    if (sus.length) out.susCls = sus;
    var cals = arr(data.cals).filter(function (x) { return x && x.off != null && Array.isArray(x.cal); })
      .map(function (x) { return { off: x.off, cal: x.cal.filter(function (c) { return c && (!cut || String(c.date) >= cut); }) }; });
    if (cals.length) out.cals = cals;
    return out;
  }

  /* 주말 어휘 제출 빼기 — 1일 1지문만 (20261229j) */
  function dowW(d) { var w = new Date(String(d).slice(0, 10) + 'T00:00:00Z').getUTCDay(); return w === 0 || w === 6; }
  function vocabOrders(src, isW) {
    var all = {}, wk = {}, out = {};
    arr(src && src.calendar).forEach(function (c) {
      if (!c || !(num(c.order) > 0) || !c.date) return;
      var o = num(c.order); all[o] = 1;
      if (isW(String(c.date).slice(0, 10))) { if (wk[o] !== false) wk[o] = true; } else wk[o] = false;
    });
    Object.keys(all).forEach(function (o) { if (wk[o] === true) out[o] = 1; });
    return out;
  }
  function dropVocab(src, isW) {
    if (!src || typeof src !== 'object') return src;
    var vo = vocabOrders(src, isW), key = Array.isArray(src.history) ? 'history' : Array.isArray(src.recent) ? 'recent' : '';
    if (!key || !Object.keys(vo).length) return src;
    var o = Object.assign({}, src);
    o[key] = src[key].filter(function (h) { return !(h && num(h.order) > 0 && vo[num(h.order)]); });
    return o;
  }
  function hw(data, isWknd) {
    if (!data || typeof data !== 'object') return data;
    var AW = global.AppWeek;
    var isW = typeof isWknd === 'function' ? isWknd
      : AW && AW.under && AW.isWeekend ? function (d) { return AW.under(data, function () { return AW.isWeekend(d); }); } : dowW;
    var out = dropVocab(data, isW);
    if (data.old && typeof data.old === 'object') { var od = dropVocab(data.old, isW); if (od !== data.old) { if (out === data) out = Object.assign({}, data); out.old = od; } }
    if (out !== data && AW && AW.copyBind) AW.copyBind(data, out);
    return out;
  }

  global.AppCls = { SP: SP, split: split, offOf: offOf, view: view, dueOf: dueOf, spWeek: spWeek, spIn: spIn, isSp: isSp, keep: keep, hw: hw };
})(typeof window !== 'undefined' ? window : globalThis);
