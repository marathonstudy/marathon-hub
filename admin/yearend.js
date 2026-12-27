/* ============================================================
   yearend.js — 「🏁 N년 결산 알림톡 · 1월 신청 문자」 (20261210c · migration-153 · 함수 kakao-send kind "yearend" · 계산 assets/year-sum.js)

   온라인 탭 반 목록 맨 위 한 줄(11월 ~ 2월만) → 창 하나 · 자동 발송 없음
     ① 대상 찾기 — 앱 반 목록(app-sync app_classes) → 그해 국어 월별 · 썸머 · 윈터 마라톤 반 · 졸업 반([고3] · [고3·N수] · N수 · 수능 파이널) · 다음 1월 반
        → 그 반 명단(app_roster · 읽기만 · 명단을 열면 기존처럼 shareFill)을 차례로 → 학생마다 반 · 학년 → YearSum.decide(올해 고3 반 · 반 이름 학년 먼저 · 모를 때만 학년 칸 · 학년 모름)
        · ⚙ 「보내지 않을 사람」(설정값 yearend_skip_get · 이름 또는 앱 학생번호)은 규칙보다 먼저 제외(이유 「직원 · 제외 명단」)
     ② 링크 만들기 — 코치룸에 앱 학생번호가 없는 학생만 50명씩(진행 몇 / 몇 · 실패한 묶음만 한 번 더 · 이미 있으면 서버가 안 만듦) yearend_link_save(학생 + 링크 + 앱 번호 · 이름 같은 재원생은 후보) → 그 반 명단 다시(공유 토큰 shareFill) → app-sync 새로고침
     ③ 결산 숫자 — 앱 기록(yearend_records 30명씩) → YearSum.compute(러닝노트와 같은 함수) → yearend_stats_save · 옛 기록을 아직 받는 학생은 「기록 받는 중」(빼 둠)
        20261211g — 그 전에 「기록 받는 중」 학생 1년치를 app-sync 새로고침으로 받음(5명씩 · 157) · 보낼 수 없는 이유에 지금 수강 중 · 낸 날 n일 미만(⚙ 최소 낸 날) · 이미 보냄(알림톡 한 번이라도)
     ④ 보내기 — [알림톡(정보성)] · [1월 신청 문자(광고)] · 대상 수 · 학생/학부모 번호 수 · 제외 인원과 이유 · 시험 발송(원장 번호 · 경우별 견본) → 확인 → 발송(100명씩)
        밤 9시 ~ 아침 8시는 시험 · 발송 모두 막음(서버도) · 하루 한도를 넘으면 오늘 보낼 만큼만 고르고 「나머지는 내일」 · 이미 보낸 받는 사람은 서버가 뺌
   이름 · 번호는 이 화면에만(번호는 가린 것) · 저장은 학생 id · 숫자 · 짧은 글만
   ============================================================ */
(function (global) {
  'use strict';

  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function toast(m, k) { if (global.UI && UI.toast) UI.toast(m, k); }
  function sb() { return global.SB && SB.client; }
  function errText(e) { return global.ErrKo ? ErrKo.ko(e) : (e && e.message) || String(e || ''); }
  function needSql(e) { return /Could not find the function|does not exist|schema cache|PGRST202/i.test((e && (e.message || e.code)) || ''); }
  function today() { return global.DDay && DDay.today ? DDay.today() : new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); }
  function hourKst() { return new Date(Date.now() + 9 * 3600000).getUTCHours(); }
  function hm(ts) { var d = new Date(ts); if (isNaN(d)) return ''; var k = new Date(d.getTime() + 9 * 3600000); return (k.getUTCMonth() + 1) + '/' + k.getUTCDate() + ' ' + String(k.getUTCHours()).padStart(2, '0') + ':' + String(k.getUTCMinutes()).padStart(2, '0'); }
  function YS() { return global.YearSum; }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  var S = { minDays: 20, minIn: null, minErr: '', fetch: null, year: 0, cfg: null, cfgErr: '', scan: null, busy: '', msg: '', ch: 'kt', pick: {}, tested: {}, open: {}, view: 'form', log: null, logErr: '', tplIn: {}, smsIn: null, showWhy: '', skip: null, skipErr: '', skipIn: null,
            pickNow: {}, nowOpen: false, nowQ: '', nowGood: false, good: { days: 20, on: 60 }, goodIn: null, goodErr: '', rateErr: '', pickLog: null };   /* 20261216d — 지금 수강 중 직접 선택 */
  var dlg = null;
  var CH = { kt: '알림톡(정보성)', sms: '1월 신청 문자(광고)' };
  var NIGHT_MSG = '밤 9시 ~ 아침 8시에는 시험 · 발송을 하지 않아요';
  /* 밤 — 서버 설정(night · 서버 시각)이 있으면 그것 · 없으면 이 기기 시각 */
  function night() { return S.cfg && typeof S.cfg.night === 'boolean' ? S.cfg.night : (hourKst() >= 21 || hourKst() < 8); }

  /* ---------- 앱 함수 ---------- */
  function appSync(body) {
    var c = sb();
    if (!c || !c.functions) return Promise.resolve({ ok: false, reason: 'upstream' });
    return Promise.resolve(c.functions.invoke('app-sync', { body: body })).then(function (r) { return (r && r.data) || { ok: false, reason: 'upstream' }; }, function () { return { ok: false, reason: 'upstream' }; });
  }
  /* 앱이 바쁘면(분당 한도) 기다렸다 한 번 더 */
  function roster(id) {
    return appSync({ action: 'app_roster', classId: id }).then(function (r) {
      if (r && !r.ok && (r.reason === 'busy' || r.status === 429)) return wait(Math.min(60, +r.retry || 20) * 1000).then(function () { return appSync({ action: 'app_roster', classId: id }); });
      return r;
    });
  }
  function kakao(body) {
    var c = sb(), fns = c && c.functions;
    if (!fns || !fns.invoke) return Promise.resolve({ ok: false, message: '알림톡 함수(kakao-send)를 부를 수 없습니다.' });
    return fns.invoke('kakao-send', { body: body }).then(function (r) {
      if (!r.error) return r.data;
      var ctx = r.error.context;
      if (ctx && typeof ctx.json === 'function') return ctx.json().catch(function () { return null; }).then(function (j) { return j || { ok: false, message: '함수(kakao-send)를 부르지 못했습니다. 배포됐는지 확인해 주세요.' }; });
      return { ok: false, message: '함수(kakao-send)를 부르지 못했습니다 — ' + (r.error.message || '') };
    }).catch(function (e) { return { ok: false, message: '함수(kakao-send)를 부르지 못했습니다 — ' + ((e && e.message) || '') }; });
  }
  function rpc(name, args) {
    var c = sb();
    if (!c) return Promise.reject(new Error('서버에 연결되지 않았어요'));
    return Promise.resolve(c.rpc(name, args || {})).then(function (r) { if (r && r.error) throw r.error; return r && r.data; });
  }
  function loadCfg() {
    return rpc('yearend_cfg_get').then(function (d) { S.cfg = d || {}; S.cfgErr = ''; if (!S.smsIn) S.smsIn = { apply: S.cfg.apply || '', deadline: S.cfg.deadline || '', optout: S.cfg.optout || '' }; paint(); },
      function (e) { S.cfgErr = needSql(e) ? 'migration-153 SQL 을 먼저 실행해 주세요(결산)' : '설정을 읽지 못했어요 — ' + errText(e); paint(); });
  }

  /* 보내지 않을 사람(직원 등) — 설정값 · 못 읽으면 빈 명단으로 찾되 창에 경고 */
  function loadSkip() {
    return rpc('yearend_skip_get').then(function (d) { S.skip = YS().skipParse(d || []); S.skipErr = ''; },
      function (e) { S.skip = S.skip || []; S.skipErr = needSql(e) ? 'migration-154 SQL 을 먼저 실행해 주세요(보내지 않을 사람 명단 · 지금은 명단 없이 찾음)' : '보내지 않을 사람 명단을 읽지 못했어요 — ' + errText(e); });
  }
  /* 명단에 있는 사람은 반 · 학년 규칙보다 먼저 제외(이유 「직원 · 제외 명단」) · 명단을 고치면 다시 */
  function applySkip() {
    var sc = S.scan, Y = YS(); if (!sc) return;
    Object.keys(sc.people).forEach(function (u) {
      var p = sc.people[u]; if (!p.dec0) p.dec0 = p.dec;
      p.dec = Y.skipHit(p, S.skip || []) ? { ok: false, why: 'staff' } : p.dec0;
    });
  }

  /* ---------- ① 대상 찾기 ---------- */
  /* 20261216a · migration-161 — ① 대상 찾기 결과 저장(yearend_scan · 해마다 한 줄 · 앱 반마다 명단)
       · 창을 열면 저장된 결과로 바로(반 정보 now · jan · take 는 오늘 날짜로 다시 계산) · [① 새로 세기] = 반 목록만 다시 받고 이름 · 날짜 · 인원이 바뀐 반 · 새 반만 명단 다시
       · [처음부터 전부] = 모든 반 명단 다시 · 161 전이면 저장 없이 예전처럼(늘 전부)
       · 「지금 수강 중」 · 「이미 보냄」은 저장값을 믿지 않음 → 보내기 직전 freshCheck(이번 달 · 다음 달 반 명단 + 보낸 기록 다시) */
  function rosterRow(s) { return { uid: +s.uid, name: s.name || '', grade: s.grade || '', phone: s.phone || '', parent: s.parent || '' }; }
  function scanBuild(classes, year, t) {
    var Y = YS(), sc = { classes: [], take: 0, grad: 0, jan: 0, done: 0, err: 0, people: {}, reread: 0, kept: 0 };
    classes.forEach(function (c) {
      var info = Y.classInfo(c, year, t);
      if (!info.take && !info.grad && !info.jan) return;
      sc.classes.push({ id: c.id, title: c.title, open: c.open || '', close: c.close || '', count: c.count, info: info, students: c.students || null });
      if (info.take) sc.take++; else if (info.grad) sc.grad++; else sc.jan++;
    });
    sc.classes.sort(function (a, b) { return (b.open || '').localeCompare(a.open || ''); });     /* 최근 반 먼저 — 학년 · 반 고르기에 */
    return sc;
  }
  function scanPeople(sc) {
    var Y = YS();
    sc.classes.forEach(function (cl) {
      if (!cl.students) return;
      cl.students.forEach(function (s) {
        var p = sc.people[s.uid] || (sc.people[s.uid] = { uid: s.uid, name: s.name, grade: '', phone: '', parent: '', cls: [], take: [], grad: false, jan: false });
        if (!p.grade && s.grade) p.grade = s.grade;
        if (!p.phone && s.phone) p.phone = s.phone;
        if (!p.parent && s.parent) p.parent = s.parent;
        p.cls.push(cl.info);
        if (cl.info.take) p.take.push(cl.id);
        if (cl.info.grad) p.grad = true;
        if (cl.info.jan) p.jan = true;
        if (cl.info.now) p.now = true;                          /* 이번 달 반 (20261211g) */
      });
    });
    Object.keys(sc.people).forEach(function (u) { var p = sc.people[u]; p.dec0 = p.dec = Y.decide({ classes: p.cls, grade: p.grade }); });
  }
  function scanData(sc) {
    return { classes: sc.classes.filter(function (c) { return c.students; }).map(function (c) {
      return { id: c.id, title: c.title, open: c.open, close: c.close, count: c.count, students: c.students };
    }) };
  }
  function sameClass(a, c) {
    return a && a.students && a.title === c.title && (a.open || '') === (c.open || '') && (a.close || '') === (c.close || '') &&
      (typeof a.count === 'number' && typeof c.count === 'number' ? a.count === c.count : true);
  }
  function stamp(at) {
    var d = new Date(at); if (isNaN(d)) return '';
    var k = new Date(d.getTime() + 9 * 3600000);
    return (k.getUTCMonth() + 1) + '/' + k.getUTCDate() + ' ' + ('0' + k.getUTCHours()).slice(-2) + ':' + ('0' + k.getUTCMinutes()).slice(-2);
  }
  /* 창을 열 때 — 저장된 결과가 있으면 바로 */
  function loadScan() {
    if (S.scan || S.busy) return Promise.resolve();
    var year = S.year;
    return rpc('yearend_scan_get', { p_year: year }).then(function (r) {
      if (!r || !r.data || !Array.isArray(r.data.classes) || S.scan || S.busy || S.year !== year) { if (!r) S.scanSaved = S.scanSaved || null; return null; }
      var sc = scanBuild(r.data.classes, year, today());
      sc.done = sc.classes.filter(function (c) { return c.students; }).length; sc.kept = sc.done;
      scanPeople(sc);
      S.scan = sc; S.scanAt = r.at; S.scanBy = r.by || ''; S.scanFresh = false; applySkip();
      return lookup().then(function () {
        S.msg = '저장된 대상 찾기 결과예요(' + stamp(r.at) + (r.by ? ' · ' + r.by : '') + ') — 바뀐 반만 다시 세려면 [① 새로 세기] · 보내기 직전에 지금 수강 중 · 보낸 기록은 다시 확인해요';
        defaultPick(); paint();
      });
    }, function () { S.scanNoSql = true; });
  }
  function scan(mode) {
    if (S.busy) return;
    var year = S.year, t = today(), old = {};
    if (mode !== 'full' && S.scan) S.scan.classes.forEach(function (c) { if (c.students) old[c.id] = c; });
    S.busy = 'scan'; S.msg = '앱 반 목록을 읽는 중…'; S.scan = null; S.pick = {}; paint();
    var sc;
    return loadSkip().then(function () {
      if (mode === 'full' || Object.keys(old).length) return null;
      return rpc('yearend_scan_get', { p_year: year }).then(function (r) {                    /* 저장값으로 비교(창을 새로 열었을 때) */
        if (r && r.data && Array.isArray(r.data.classes)) r.data.classes.forEach(function (c) { if (c && c.students) old[c.id] = c; });
      }, function () { return null; });
    }).then(function () { return appSync({ action: 'app_classes' }); }).then(function (r) {
      if (!r || !r.ok) throw new Error(r && r.reason === 'noapi' ? '앱에 반 목록 주소가 아직 없어요(앱 업데이트 필요)' : r && r.reason === 'nokey' ? '앱 읽기 열쇠(HUB_READ_KEY)가 아직 없어요' : '앱 반 목록을 읽지 못했어요' + (r && r.reason ? ' (' + r.reason + ')' : ''));
      sc = scanBuild(r.classes || [], year, t);
      var i = 0;
      var next = function () {
        if (i >= sc.classes.length) return null;
        var cl = sc.classes[i++], o = old[cl.id];
        if (sameClass(o, cl)) { cl.students = o.students; sc.kept++; sc.done++; return next(); }     /* 바뀌지 않은 반 — 저장된 명단 */
        S.msg = '반 명단 읽는 중 ' + i + ' / ' + sc.classes.length + ' — ' + cl.title; paint();
        return roster(cl.id).then(function (rr) {
          if (!rr || !rr.ok) { if (o && o.students) { cl.students = o.students; sc.kept++; } sc.err++; return next(); }   /* 못 읽으면 저장된 명단이라도 */
          cl.students = (rr.students || []).map(rosterRow); sc.done++; sc.reread++;
          return next();
        });
      };
      return next();
    }).then(function () {
      scanPeople(sc);
      S.scan = sc; S.scanFresh = true; S.scanDone = Date.now(); S.freshAt = 0; applySkip();
      return rpc('yearend_scan_put', { p_year: year, p_data: scanData(sc) }).then(function (r) { S.scanAt = (r && r.at) || new Date().toISOString(); S.scanSaveErr = ''; },
        function (e) { S.scanAt = ''; S.scanSaveErr = needSql(e) ? 'migration-161 SQL 전이라 저장하지 않았어요' : '결과를 저장하지 못했어요'; });
    }).then(lookup).then(function () {
      S.busy = '';
      S.msg = '대상을 찾았어요' + (sc.kept ? ' — 명단 다시 읽은 반 ' + sc.reread + '개 · 그대로 쓴 반 ' + sc.kept + '개' : '') + (sc.err ? ' · 못 읽은 반 ' + sc.err + '개' : '') +
        (S.scanSaveErr ? ' · ' + S.scanSaveErr : '') + ' · 링크가 없는 학생은 ② 링크 만들기 · 그다음 ③ 결산 숫자 셈';
      paint();
    }, function (e) { S.busy = ''; S.msg = '대상을 찾지 못했어요 — ' + errText(e); paint(); toast(S.msg, 'bad'); });
  }
  /* 보내기 직전 — 지금 수강 중(이번 달 · 다음 달 반)과 보낸 기록을 앱 · 서버에서 다시(저장된 결과 · 오래된 화면을 믿지 않음)
     · 반 목록을 못 읽으면: 이 창에서 방금(1시간 안) 센 결과면 그대로 · 아니면 보내지 않음 */
  function freshCheck() {
    var Y = YS(), year = S.year, t = today(), recent = S.scanFresh && S.scanDone && (Date.now() - S.scanDone < 3600000);
    var ok = function () { return lookup().then(function () { return { ok: true }; }); };
    if (S.freshAt && Date.now() - S.freshAt < 600000) return ok();                 /* 10분 안에 이미 반 명단을 다시 봤으면 보낸 기록만 */
    return appSync({ action: 'app_classes' }).then(function (r) {
      if (!r || !r.ok) return recent ? ok() : { ok: false };
      var live = (r.classes || []).map(function (c) { return { c: c, info: Y.classInfo(c, year, t) }; }).filter(function (x) { return x.info.now || x.info.jan; });
      var i = 0, bad = false;
      var next = function () {
        if (i >= live.length) return null;
        var x = live[i++];
        return roster(x.c.id).then(function (rr) {
          if (!rr || !rr.ok) { bad = true; return next(); }
          (rr.students || []).forEach(function (st) {
            var p = S.scan && S.scan.people[st.uid]; if (!p) return;
            if (x.info.now) p.now = true;
            if (x.info.jan) p.jan = true;
          });
          return next();
        });
      };
      return Promise.resolve(next()).then(function () { if (bad && !recent) return { ok: false }; if (!bad) S.freshAt = Date.now(); return ok(); });
    }, function () { return recent ? ok() : { ok: false }; });
  }
  function eligible() { var sc = S.scan; return sc ? Object.keys(sc.people).map(function (u) { return sc.people[u]; }).filter(function (p) { return p.dec && p.dec.ok; }) : []; }
  function lookup() {
    var list = eligible(), uids = list.map(function (p) { return p.uid; });
    if (!uids.length) return Promise.resolve();
    return rpc('yearend_lookup', { p_uids: uids, p_year: S.year }).then(function (rows) {
      var by = {}; (rows || []).forEach(function (r) { if (!r.archived || !by[r.uid]) by[r.uid] = r; });
      list.forEach(function (p) { p.hub = by[p.uid] || null; });
    }).then(function () {                                                      /* 20261216d — ③ 때 저장한 정시 제출률 · 정답률(migration-163 · 없으면 이 창에서 방금 센 값) */
      var ids = list.filter(function (p) { return p.hub && p.hub.id; }).map(function (p) { return p.hub.id; });
      if (!ids.length) return null;
      return rpc('yearend_rate_get', { p_year: S.year, p_ids: ids }).then(function (m) {
        S.rateSql = true; list.forEach(function (p) { if (p.hub) p.hub.rate = (m && m[p.hub.id]) || null; });
      }, function () { S.rateSql = false; });
    });
  }

  /* ---------- ② 링크 만들기 ---------- */
  function noLink() { return eligible().filter(function (p) { return !p.hub; }); }
  /* 한 번에 50명씩 — 큰 묶음 · 서버가 바쁠 때 시간 초과(「불러오는 데 시간이 오래 걸려요」) 막기
     · 실패한 묶음만 잠깐 쉬고 한 번 더 · 그래도 실패면 그 묶음은 건너뛰고 다음 묶음(다시 누르면 남은 학생만)
     · 중복 없음 — 서버가 이미 앱 번호가 있는 학생은 만들지 않음(have) · 시간 초과로 실제로는 저장된 묶음도 다시 보내면 have */
  var LINK_PART = 50;
  /* 묶음 사이 쉼 — 큰 일괄 작업이 DB 를 혼자 쓰지 않게(20261211c) · 시험은 S.pauseMs = 0 */
  function pause() { return wait(S.pauseMs != null ? S.pauseMs : 400); }
  function makeLinks() {
    var list = noLink();
    if (!list.length || S.busy) return;
    var sc = S.scan;
    var rows = list.map(function (p) { return { uid: p.uid, name: p.name, grade: p.grade, phone: p.phone, parent: p.parent, cls: p.take.map(String) }; });
    var parts = []; for (var j = 0; j < rows.length; j += LINK_PART) parts.push(rows.slice(j, j + LINK_PART));
    var L = { created: 0, have: 0, cand: 0, err: 0, fail: 0, failErr: '' }, done = 0, pi = 0;
    var prog = function (extra) { S.msg = '링크 만드는 중 ' + done + ' / ' + rows.length + '명' + (L.fail ? ' · 실패 ' + L.fail + '명' : '') + (extra || ''); paint(); };
    S.busy = 'link'; sc.linked = L; prog();
    var add = function (part) { return function (r) { r = r || {}; ['created', 'have', 'cand', 'err'].forEach(function (k) { L[k] += +r[k] || 0; }); done += part.length; prog(); }; };
    var step = function () {
      if (pi >= parts.length) return null;
      var part = parts[pi++];
      return rpc('yearend_link_save', { p_rows: part }).then(add(part), function (e) {
        if (needSql(e)) throw e;
        prog(' — 이번 ' + part.length + '명 묶음을 한 번 더 시도하는 중…');
        return wait(S.retryMs != null ? S.retryMs : 3000).then(function () { return rpc('yearend_link_save', { p_rows: part }); }).then(add(part), function (e2) {
          if (needSql(e2)) throw e2;
          L.fail += part.length; L.failErr = errText(e2); done += part.length; prog();
        });
      }).then(function () { return pi < parts.length ? pause() : null; }).then(step);
    };
    var made = [];
    Promise.resolve(step()).then(lookup).then(function () {
      /* 새로 링크가 생긴 학생 = 처음에 링크 없던 학생 중 지금 있는 학생(시간 초과로 저장된 묶음도 포함) */
      made = list.filter(function (p) { return p.hub && p.hub.id; });
      /* 공유 토큰 — 그 학생들이 있는 반 명단을 다시 열면 기존 shareFill 이 채움 */
      var want = {}; made.forEach(function (p) { p.take.forEach(function (c) { want[c] = 1; }); });
      var cls = Object.keys(want), i = 0;
      var next = function () {
        if (i >= cls.length) return null;
        S.msg = '공유 토큰 채우는 중 ' + (i + 1) + ' / ' + cls.length; paint();
        return roster(cls[i++]).then(next);
      };
      return next();
    }).then(function () {
      /* 앱 기록 받기 — 새로 만든 학생만 60명씩(옛 기록은 5분 자동 동기화가 이어서) */
      var ids = made.map(function (p) { return p.hub.id; }), i = 0;
      var next = function () {
        if (i >= ids.length) return null;
        var part = ids.slice(i, i + 60); i += 60;
        S.msg = '앱 기록 받는 중 ' + Math.min(i, ids.length) + ' / ' + ids.length; paint();
        return appSync({ action: 'refresh', students: part }).then(pause).then(next);
      };
      return next();
    }).then(lookup).then(function () {
      var bad = L.err || L.fail;
      S.busy = ''; S.msg = '링크 ' + made.length + '명 만들었어요(' + rows.length + '명 중)' + (L.cand ? ' · 이름이 같은 재원생이 있어 후보로 둔 학생 ' + L.cand + '명(학생 카드 「앱 연결」에서 확인)' : '') + (L.err ? ' · 저장 실패 ' + L.err + '명' : '') +
        (L.fail ? ' · 두 번 시도해도 안 된 ' + L.fail + '명(' + L.failErr + ') — 잠시 뒤 ② 링크 만들기를 다시 누르면 남은 학생만 이어서 만들어요(이미 만든 학생은 다시 안 만듦)' : '') +
        ' — 지난 기록(1월부터)은 5분 자동 동기화가 이어서 받아요(몇 시간). 다 받은 뒤 ③ 결산 숫자 셈을 다시 눌러 주세요';
      paint(); toast(S.msg, bad ? 'bad' : 'good');
    }, function (e) { S.busy = ''; S.msg = '링크를 만들지 못했어요 — ' + (needSql(e) ? 'migration-153 SQL 을 먼저 실행해 주세요' : errText(e)); paint(); toast(S.msg, 'bad'); });
  }

  /* ---------- ③ 결산 숫자 ----------
     20261211g — 먼저 「기록 받는 중」 학생의 1년치 기록 받기(지금 수강 중 · 이미 보냄은 빼고)
       · 수강 시작일이 그해 1월 1일 앞(fast · 157 결산 전용 학생 포함) → app-sync [새로고침] 5명씩 · 묶음 사이 0.5초 · 「기록 받는 중 n / m명」
       · 다 돈 뒤 아직 못 받은 학생만 한 번 더 → 그래도 안 되면 건너뜀(「못 받은 n명」 · 다시 누르면 남은 학생만)
       · 그 밖(수강 시작이 그해 중간 · 옛 기록 필요) → 옛 기록 차례 맨 앞(yearend_old_rush · 5분 자동 동기화가 이어서)
       · 받은 뒤 이어서 결산 숫자 셈 */
  var FETCH_PART = 5;
  function needFetch() { return eligible().filter(function (p) { return p.hub && p.hub.id && (!p.hub.rec || !p.hub.ready) && !nowBlock(p) && !ktSent(p); }); }
  /* 20261216d — 지금 수강 중(이번 달 · 다음 달 반)은 기록 받기 · 풀이 흔적 · 피드백 받기에서 빼되, 「지금 수강 중 학생 보기」에서 직접 체크한 학생은 똑같이 */
  function nowBlock(p) { return !!(p.now || p.jan) && !(p.hub && S.pickNow[p.hub.id]); }
  function gotRec(p) { return p.hub && p.hub.rec && p.hub.ready; }
  function fetchRecs() {
    var all = needFetch();
    if (!all.length) { S.fetch = null; return Promise.resolve(); }
    var fast = all.filter(function (p) { return p.hub.fast; }), slow = all.filter(function (p) { return !p.hub.fast; });
    var F = S.fetch = { total: fast.length, done: 0, fail: 0, got: 0, slow: slow.length, rushErr: '', ids: fast.map(function (p) { return p.hub.id; }) };
    var gap = function () { return wait(S.fetchPauseMs != null ? S.fetchPauseMs : 500); };
    var pass = function (list, label) {
      var i = 0, n = 0;
      var step = function () {
        if (i >= list.length) return null;
        var part = list.slice(i, i + FETCH_PART); i += FETCH_PART; n += part.length;
        if (!label) F.done = n;
        S.msg = (label || '기록 받는 중 ') + (label ? n + ' / ' + list.length + '명' : F.done + ' / ' + F.total + '명'); paint();
        return appSync({ action: 'refresh', students: part.map(function (p) { return p.hub.id; }) }).then(gap).then(step);
      };
      return Promise.resolve(step());
    };
    var rush = slow.length ? rpc('yearend_old_rush', { p_ids: slow.map(function (p) { return p.hub.id; }) }).then(function () {}, function (e) { F.rushErr = needSql(e) ? 'migration-157 SQL 을 먼저 실행해 주세요' : errText(e); }) : Promise.resolve();
    return rush.then(function () { return pass(fast, ''); }).then(lookup).then(function () {
      var again = fast.filter(function (p) { return !gotRec(p); });
      if (!again.length) return null;
      return pass(again, '못 받은 학생 한 번 더 ').then(lookup);
    }).then(function () {
      F.fail = fast.filter(function (p) { return !gotRec(p); }).length;
      F.got = F.total - F.fail;
    });
  }
  /* 20261215e — 결산 링크 「달마다 풀이 흔적」: 공유 토큰이 빈 학생 채우기 — ③마다 40 ~ 50분 헛돌던 것 고침(migration-159)
       · 왜 헛돌았나 — 코치룸 앱 열쇠로는 앱 반 명단의 「이미 있는」 토큰만 읽음. 토큰은 앱에서 선생님이 그 학생 레포트를 열거나 「리포트 링크 복사」 · 레포트 문자를 보낼 때만 생김
         → 한 번도 안 만든 학생은 몇 번 물어도 빈칸인데, 매번 학생마다 [새로고침](1년치 기록 다시 받기)을 5명씩 돌았음
       · 이제 — 그 학생 앱 반 명단만 읽음(app-sync share_fill · 10명씩 · 0.5초 쉬기 · 기록은 다시 받지 않음) · 채우지 못한 학생은 「만들 수 없음」(yearend_share_try)으로 7일 동안 다시 묻지 않음
       · 지금 수강 중 · 1월 반은 빼고(다시 보내기 대상이 될 수 있어 이미 보낸 학생은 넣음) · 함수가 옛 버전이면(share_fill 없음) 예전 [새로고침]으로 한 번 · 그래도 표시는 남김 */
  var SHARE_PART = 10, SHARE_DAYS = 7;
  function shareTriesGet() {
    var key = 'mh-ye-share-try';
    var local = function () { try { var o = JSON.parse(global.localStorage.getItem(key) || '{}'); var cut = Date.now() - SHARE_DAYS * 864e5; Object.keys(o).forEach(function (k) { if (!(Date.parse(o[k]) > cut)) delete o[k]; }); return o; } catch (e) { return {}; } };
    return rpc('yearend_share_tries').then(function (d) { S.shareSql = true; return d && typeof d === 'object' ? d : {}; }, function () { S.shareSql = false; return local(); });
  }
  function shareTriesPut(miss, got) {
    if (S.shareSql) return rpc('yearend_share_tried', { p_miss: miss, p_got: got }).catch(function () {});
    try {
      var key = 'mh-ye-share-try', o = JSON.parse(global.localStorage.getItem(key) || '{}'), now = new Date().toISOString();
      miss.forEach(function (id) { o[id] = now; }); got.forEach(function (id) { delete o[id]; });
      global.localStorage.setItem(key, JSON.stringify(o));
    } catch (e) { /* 표시를 못 남겨도 셈은 그대로 */ }
    return Promise.resolve();
  }
  function shareBase() { return eligible().filter(function (p) { return p.hub && p.hub.id && p.hub.rec && !p.hub.share && !nowBlock(p); }); }
  function shareFix(force) {
    var base = shareBase();
    S.share = { n: 0, skip: 0, filled: 0, miss: 0, old: false };
    if (!base.length) return Promise.resolve();
    return (force ? Promise.resolve({}) : shareTriesGet()).then(function (tried) {     /* force — 앱에서 링크를 만든 뒤 [링크 다시 읽기] · 7일 쉬기 무시 */
      var list = base.filter(function (p) { return !tried[p.hub.id]; });
      var Sh = S.share; Sh.n = list.length; Sh.skip = base.length - list.length;
      if (!list.length) return null;
      var i = 0, gap = function () { return wait(S.fetchPauseMs != null ? S.fetchPauseMs : 500); };
      var old = function () {                                              /* app-sync 옛 버전 — 예전 길(학생마다 새로고침 · 5명씩) */
        Sh.old = true;
        var step = function () {
          if (i >= list.length) return null;
          var part = list.slice(i, i + FETCH_PART); i += FETCH_PART;
          S.msg = '공유 토큰 채우는 중 ' + Math.min(i, list.length) + ' / ' + list.length + '명'; paint();
          return appSync({ action: 'refresh', students: part.map(function (p) { return p.hub.id; }) }).then(gap).then(step);
        };
        return Promise.resolve(step());
      };
      var step = function () {
        if (i >= list.length) return null;
        var part = list.slice(i, i + SHARE_PART);
        S.msg = '공유 토큰 채우는 중 ' + Math.min(i + part.length, list.length) + ' / ' + list.length + '명'; paint();
        var rows = part.filter(function (p) { return p.cls && p.cls.length; }).map(function (p) { return { uid: p.uid, cls: p.cls }; });
        if (!rows.length) { i += part.length; return step(); }
        return appSync({ action: 'share_fill', rows: rows }).then(function (r) {
          if (r && !r.ok && (r.reason === 'input' || r.reason === 'upstream') && i === 0) return old();   /* 첫 묶음부터 모르는 요청 — 함수 배포 전 */
          i += part.length;
          return gap().then(step);
        });
      };
      return Promise.resolve(step()).then(lookup).then(function () {
        var got = list.filter(function (p) { return p.hub && p.hub.share; }), miss = list.filter(function (p) { return !(p.hub && p.hub.share); });
        Sh.filled = got.length; Sh.miss = miss.length;
        return shareTriesPut(miss.map(function (p) { return p.hub.id; }), got.map(function (p) { return p.hub.id; }));
      });
    });
  }
  /* ---------- 20261215g · 앱에서 리포트 링크 한꺼번에 만들기 ----------
     공유 토큰은 앱에서 선생님 로그인으로 「리포트 링크」(GET /api/teacher/classes/:반/students/:학생/report-link)를 부를 때만 생김(앱 코드 읽기만 확인)
     · 코치룸(다른 주소)에서는 앱 로그인 쿠키가 안 실려 부를 수 없음 → 원장이 앱(marathonstudy.com)에 로그인한 창에서 이 스크립트를 한 번 붙여 넣어 실행
     · 앱이 이미 쓰는 그 단추와 같은 요청만(새 토큰은 앱이 만듦 · 이미 있으면 그대로) · 0.3초에 한 명 · 학생 이름 · 번호 없음(앱 반 번호 · 앱 학생 번호만)
     · 끝나면 코치룸 [링크 다시 읽기] → 7일 쉬기 무시하고 반 명단에서 다시 채움 */
  function appLinkPairs() {
    var seen = {};
    return shareBase().filter(function (p) { return p.cls && p.cls.length && +p.uid > 0; }).map(function (p) { return [+p.cls[0], +p.uid]; })
      .filter(function (x) { var k = x.join('/'); if (seen[k]) return false; seen[k] = true; return true; });
  }
  function appLinkScript(pairs) {
    return "(async()=>{const P=" + JSON.stringify(pairs) + ";" +
      "if(!/(^|\\.)marathonstudy\\.com$/.test(location.hostname)){alert('marathonstudy.com 에 원장 계정으로 로그인한 창에서 실행해 주세요');return}" +
      "const b=document.createElement('div');b.style.cssText='position:fixed;z-index:2147483647;right:12px;bottom:12px;max-width:340px;background:#1f2937;color:#fff;padding:12px 14px;border-radius:10px;font:14px/1.5 sans-serif';document.body.appendChild(b);" +
      "let ok=0,no=0;for(let i=0;i<P.length;i++){let st=0;try{const r=await fetch('/api/teacher/classes/'+P[i][0]+'/students/'+P[i][1]+'/report-link',{credentials:'include'});st=r.status}catch(e){st=0}" +
      "if(st===401){b.textContent='앱 로그인이 풀렸어요 — 원장 계정으로 로그인한 뒤 다시 붙여 넣어 주세요 (만듦 '+ok+'명)';return}" +
      "if(st>=200&&st<300)ok++;else no++;b.textContent='리포트 링크 만드는 중 '+(i+1)+' / '+P.length+' · 만듦 '+ok+(no?' · 못 만듦 '+no:'');await new Promise(r=>setTimeout(r,300))}" +
      "b.textContent='끝 — 리포트 링크 '+ok+'명'+(no?' · 못 만듦 '+no+'명(그 반 권한 · 수강 정보 없음)':'')+' · 코치룸 결산 창에서 [링크 다시 읽기]를 눌러 주세요'})();";
  }
  function appLinkHtml() {
    var base = shareBase(); if (!base.length || !S.share || !(S.share.n || S.share.skip)) return '';
    var pairs = appLinkPairs(), nocls = base.length - pairs.length;
    if (!S.appLinkOpen) return '<p class="ye-applink"><button type="button" class="btn btn--sm" data-ye-applink>🔗 풀이 흔적 링크 없는 ' + base.length + '명 — 앱에서 한꺼번에 만들기</button></p>';
    return '<div class="ye-applink"><h3 class="orp-th">앱에서 리포트 링크 한꺼번에 만들기 (' + pairs.length + '명)</h3>' +
      '<ol class="muted-note"><li>아래 [스크립트 복사]를 누릅니다.</li><li>새 창에서 marathonstudy.com 에 <b>원장(관리자) 계정</b>으로 로그인합니다.</li>' +
      '<li>그 창에서 F12 → Console(콘솔)을 열고 붙여 넣은 뒤 Enter (처음이면 크롬이 「allow pasting」을 쳐 달라고 해요).</li>' +
      '<li>오른쪽 아래 「끝」이 뜨면 여기로 돌아와 [링크 다시 읽기]를 누릅니다.</li></ol>' +
      '<p class="muted-note">앱의 「리포트 링크 복사」 단추와 같은 요청만 보내요(0.3초에 한 명 · 약 ' + Math.max(1, Math.ceil(pairs.length * 0.4 / 60)) + '분) · 이미 링크가 있으면 그대로 · 문자는 보내지 않아요 · 스크립트에 이름 · 번호는 없어요(앱 반 · 학생 번호만)' +
      (nocls ? ' · 앱 반 정보가 없는 ' + nocls + '명은 빠져요(③을 다시 누르면 채워져요)' : '') + '</p>' +
      '<p><button type="button" class="btn btn--sm" data-ye-applinkcopy' + (pairs.length ? '' : ' disabled') + '>스크립트 복사</button> ' +
      '<button type="button" class="btn btn--sm btn--primary" data-ye-sharere>링크 다시 읽기</button> <button type="button" class="btn btn--sm btn--ghost" data-ye-applink>닫기</button></p></div>';
  }
  function appLinkCopy() {
    var pairs = appLinkPairs(); if (!pairs.length) return Promise.resolve();
    var txt = appLinkScript(pairs);
    var done = function () { S.msg = '스크립트를 복사했어요 — marathonstudy.com(원장 계정) 콘솔에 붙여 넣어 주세요 · ' + pairs.length + '명'; paint(); };
    return (window.UI && UI.copyText ? Promise.resolve(UI.copyText(txt)) : navigator.clipboard.writeText(txt)).then(done, function () { S.msg = '복사하지 못했어요 — 다시 눌러 주세요'; paint(); });
  }
  function shareRe() {
    if (S.busy) return Promise.resolve();
    S.busy = 'share'; paint();
    return shareFix(true).then(function () {
      S.busy = ''; var Sh = S.share || {};
      S.msg = '풀이 흔적 링크 다시 읽음 — 채움 ' + (Sh.filled || 0) + '명' + (Sh.miss ? ' · 아직 없음 ' + Sh.miss + '명' : ''); paint();
    }, function (e) { S.busy = ''; S.msg = '다시 읽지 못했어요 — ' + errText(e); paint(); });
  }
  function shareText() {
    var Sh = S.share;
    if (!Sh || !(Sh.n || Sh.skip)) return '';
    return ' · 풀이 흔적 링크 채움 ' + (Sh.filled || 0) + '명' + (Sh.miss ? ' · 앱에 링크가 아직 없어 만들 수 없음 ' + Sh.miss + '명(아래 「앱에서 한꺼번에 만들기」로 만든 뒤 [링크 다시 읽기] · 안 하면 7일 뒤 한 번 더)' : '') +
      (Sh.skip ? ' · 최근 7일 안에 못 채운 ' + Sh.skip + '명은 건너뜀' : '') + (Sh.old ? ' · app-sync 새 버전 배포 전(예전 방식으로 한 번)' : '');
  }
  function fetchText() {
    var F = S.fetch, sh = shareText();
    if (!F) return sh;
    return ' · 기록 받음 ' + F.got + '명' + (F.fail ? ' · 못 받은 ' + F.fail + '명(③을 다시 누르면 남은 학생만 이어서)' : '') +
      (F.slow ? ' · 옛 기록이 필요한 ' + F.slow + '명은 5분 자동 동기화 차례 맨 앞으로' + (F.rushErr ? '(못 함 — ' + F.rushErr + ')' : '') : '') + sh;
  }
  /* 20261215d — 「선생님과 주고받은 말」 글 다시 받기: 앱 기록에 새 규칙 표시(data.tv 2 · app-sync 20261215d)가 없는 학생만
       · 지금 수강 중 · 1월 반 · 이미 보냄은 빼고 · 지금 보낼 수 있는 학생 먼저 · [새로고침] 5명씩 · 묶음 사이 0.5초 · 「피드백 다시 받는 중 n / m명」
       · 첫 묶음 뒤 아무도 표시가 없으면(app-sync 배포 전) 멈춤 · 다 돈 뒤 다시 읽어 셈 · 아직 없는 학생은 ③을 다시 누르면 그 학생만 */
  function clsOf(d) {
    var cur = String((d && d.classTitle) || '');
    return ((d && Array.isArray(d.classes)) ? d.classes : []).filter(function (c) { return c && +c.id > 0 && !c.sus; })
      .sort(function (a, b) { return ((b.title === cur) - (a.title === cur)) || ((+b.off || 0) - (+a.off || 0)); })
      .map(function (c) { return +c.id; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).slice(0, 3);
  }
  function talkNeed(list) {
    return list.filter(function (p) { return p.hub && p.hub.id && p.hub.rec && p.tv === false && !nowBlock(p) && !ktSent(p); })
      .sort(function (a, b) { return (whyOf(a) === '' ? 0 : 1) - (whyOf(b) === '' ? 0 : 1); });
  }
  function talkText() {
    var T = S.talk;
    if (!T) return '';
    var s = ' · 선생님과 주고받은 말이 있는 결산 대상 ' + T.send + '명(지금 보낼 수 있는 ' + T.sendAll + '명 중 · 그해 기록 있는 학생 전체로는 ' + T.n + ' / ' + T.all + '명)';
    if (T.nodeploy) s += ' · 피드백 다시 받기 멈춤(app-sync 함수 새 버전 배포 전)';
    else if (T.tried) s += ' · 피드백 다시 받음 ' + (T.tried - T.left) + '명' + (T.left ? ' · 못 받은 ' + T.left + '명(③을 다시 누르면 남은 학생만)' : '');
    return s;
  }
  function count() {
    if (S.busy || !eligible().some(function (p) { return p.hub; })) return;
    var Y = YS(), t = today(), saved = 0, rows = {}, rates = {}, list = [], by = {};
    S.busy = 'count'; paint();
    var read = function (ids, label) {
      var i = 0;
      var next = function () {
        if (i >= ids.length) return null;
        var part = ids.slice(i, i + 30); i += 30;
        S.msg = label + Math.min(i, ids.length) + ' / ' + ids.length; paint();
        return rpc('yearend_records', { p_ids: part }).then(function (recs) {
          (recs || []).forEach(function (r) {
            var p = by[r.id]; if (!p) return;
            var data = r.data || {}; if (r.old) data = Object.assign({}, data, { old: r.old });
            var s = Y.compute(data, S.year, t);
            p.sum = s;
            p.tv = +(r.data && r.data.tv) >= 2;
            p.cls = clsOf(r.data);                                              /* 20261215e — 풀이 흔적 링크 채우기에 쓸 앱 반 번호(지금 반 먼저 · 정지 반 빼고 · 3개까지) */
            p.talk = s.total > 0 && !!(Y.hasTalk && Y.hasTalk(data, S.year, t));   /* 결산 화면 「선생님과 주고받은 말」이 나오는지 (이름 없이 숫자만 셈) */
            p.rateNow = rateRow(data, S.year, t); rates[r.id] = { id: r.id, on: p.rateNow.on, due: p.rateNow.due, rate: p.rateNow.rate };
            rows[r.id] = { id: r.id, uid: p.uid, total: s.total, streak: s.streak, months: s.months, strong: s.strong, weak: s.weak, jan: !!p.jan, grade: String(p.grade || '').slice(0, 10) };
          });
          return pause().then(next);
        });
      };
      return Promise.resolve(next());
    };
    var talkFix = function () {
      var need = talkNeed(list), T = S.talkRun = { tried: need.length, left: 0, nodeploy: false };
      if (!need.length) return null;
      var i = 0, first = true;
      var step = function () {
        if (i >= need.length) return null;
        var part = need.slice(i, i + FETCH_PART); i += FETCH_PART;
        S.msg = '피드백 다시 받는 중 ' + Math.min(i, need.length) + ' / ' + need.length + '명'; paint();
        var ids = part.map(function (p) { return p.hub.id; });
        return appSync({ action: 'refresh', students: ids }).then(function () { return wait(S.fetchPauseMs != null ? S.fetchPauseMs : 500); }).then(function () {
          if (!first) return step();
          first = false;
          return read(ids, '피드백 확인 ').then(function () {
            if (part.some(function (p) { return p.tv; })) return step();
            T.nodeploy = true; T.tried = 0; return null;                  /* 새 표시가 하나도 없음 — 함수 배포 전 · 나머지는 건너뜀 */
          });
        });
      };
      return Promise.resolve(step()).then(function () {
        if (T.nodeploy) return null;
        return read(need.map(function (p) { return p.hub.id; }), '피드백 받은 학생 다시 세는 중 ').then(function () {
          T.left = need.filter(function (p) { return !p.tv; }).length;
        });
      });
    };
    S.share = null; S.talk = null; S.talkRun = null;
    fetchRecs().then(function () {
      list = eligible().filter(function (p) { return p.hub && p.hub.rec; });
      list.forEach(function (p) { by[p.hub.id] = p; });
      return read(Object.keys(by), '결산 숫자 세는 중 ');
    }).then(function () {
      return shareFix().catch(function () { /* 토큰 채우기를 못 해도 숫자 셈은 그대로 */ });
    }).then(function () {
      return Promise.resolve(talkFix()).catch(function () { /* 피드백을 못 받아도 숫자 셈은 그대로 */ });
    }).then(function () {
      var all = Object.keys(rows).map(function (k) { return rows[k]; }), j = 0;
      var put = function () {
        if (j >= all.length) return null;
        var part = all.slice(j, j + 200); j += 200;
        return rpc('yearend_stats_save', { p_year: S.year, p_rows: part }).then(function (n) { saved += +n || 0; return pause(); }).then(put);
      };
      return put();
    }).then(function () {                                                      /* 20261216d — 정시 제출률 · 정답률(migration-163 · 못 해도 숫자 셈은 그대로) */
      var all = Object.keys(rates).map(function (k) { return rates[k]; }), j = 0;
      S.rateErr = '';
      var put = function () {
        if (j >= all.length) return null;
        var part = all.slice(j, j + 200); j += 200;
        return rpc('yearend_rate_save', { p_year: S.year, p_rows: part }).then(pause).then(put);
      };
      return Promise.resolve(put()).catch(function (e) { S.rateErr = needSql(e) ? 'migration-163 SQL 전이라 정시 제출률 · 정답률을 저장하지 못했어요(이 창에서만 보여요)' : '정시 제출률 · 정답률을 저장하지 못했어요'; });
    }).then(lookup).then(function () {
      var has = list.filter(function (p) { return p.sum && p.sum.total > 0; }), send = list.filter(function (p) { return whyOf(p) === ''; });
      var R = S.talkRun || {};
      S.talk = { n: has.filter(function (p) { return p.talk; }).length, all: has.length, send: send.filter(function (p) { return p.talk; }).length, sendAll: send.length, tried: R.tried || 0, left: R.left || 0, nodeploy: !!R.nodeploy };
      S.busy = ''; S.msg = '결산 숫자를 셌어요 · ' + saved + '명 저장' + talkText() + fetchText(); S.pick = {}; defaultPick(); paint(); toast(S.msg, S.fetch && S.fetch.fail ? 'bad' : 'good');
    }, function (e) { S.busy = ''; S.msg = '결산 숫자를 세지 못했어요 — ' + errText(e); paint(); toast(S.msg, 'bad'); });
  }

  /* 20261216d — 정시 제출률(정시로 낸 평일 ÷ 숙제가 있던 평일 · 면제 · 오늘 안 낸 날 빼고) · 정답률(그해 · NoteStats.rateIn) */
  function rateRow(data, year, t) {
    var a = year + '-01-01', z = year + '-12-31', end = t < z ? t : z, by = {}, o = data && data.old && typeof data.old === 'object' ? data.old : {};
    [].concat(Array.isArray(o.calendar) ? o.calendar : [], Array.isArray(data && data.calendar) ? data.calendar : []).forEach(function (c) {
      if (c && /^\d{4}-\d{2}-\d{2}$/.test(String(c.date || ''))) by[c.date] = String(c.status || '');
    });
    var on = 0, due = 0;
    Object.keys(by).forEach(function (d) {
      if (d < a || d > end) return;
      var w = new Date(d + 'T00:00:00Z').getUTCDay(); if (w === 0 || w === 6) return;
      var st = by[d];
      if (st === 'onTime') { on++; due++; } else if (st === 'late') due++; else if (st === 'none' && d !== t) due++;
    });
    var r = global.NoteStats && NoteStats.rateIn ? NoteStats.rateIn(data || {}, a, end) : null;
    return { on: on, due: due, rate: typeof r === 'number' && isFinite(r) ? Math.max(0, Math.min(100, Math.round(r))) : null };
  }

  /* ---------- ④ 보내기 ---------- */
  function tplSet(k) { return !!((S.cfg || {}).tplSet || {})[k]; }
  function stat(p) { return p.hub && p.hub.stat; }
  function caseOf(p) { var x = stat(p); return x && x.strong && x.weak ? 'full' : 'base'; }
  function targets(p) {
    var h = p.hub, t = [];
    if ((h.pp || []).length) t.push('parent');
    if (h.sp && !h.same) t.push('student');
    return t;
  }
  function sentKey(tg) { return S.ch + '_' + tg; }
  /* 보낼 수 없는 이유(없으면 '') — 서버 yearend_prepare 와 같은 순서 */
  /* ign — 「지금 수강 중 학생 보기」: 지금 수강 중 검사만 건너뜀(나머지 규칙은 그대로) */
  function whyOf(p, ign) {
    var h = p.hub;
    if ((p.now || p.jan) && !ign) return 'now';                                  /* 20261211g — 이번 달 · 다음 달(1월) 반에 있음 */
    if (S.ch === 'sms' && p.jan) return 'jan';                                   /* 20261218g — 1월 신청 문자: 1월 반에 이미 있는 학생은 직접 선택도 못 함 */
    if (!h) return 'nolink';
    if (S.ch === 'kt' && ktSent(p)) return 'already';                  /* 결산 알림톡을 한 번이라도 받았으면 다시 고르지 않음 */
    if (!h.rec || !h.ready) return 'wait';
    var x = stat(p);
    if (!x) return 'nostat';
    if (!(x.total > 0)) return 'nohw';
    if (YS().etcText && (YS().etcText(x.strong) || YS().etcText(x.weak))) return 'redo';   /* 20261215b — 예전에 「보완 기타」로 저장된 학생은 ③을 다시 세야 보냄 */
    if (S.ch === 'sms' && x.jan) return 'jan';
    if (S.ch === 'kt' && x.total < minDays()) return 'few';             /* 20261215f — 낸 날 n일 미만은 결산 알림톡만 · 1월 신청 문자(광고)는 그해 낸 숙제만 있으면(링크 줄 그대로) */
    if (S.ch === 'kt' && YS().badWords(h.name, x)) return 'word';
    var tg = targets(p);
    if (!tg.length) return 'nophone';
    var open = tg.filter(function (t) { return !(h.sent || {})[sentKey(t)]; });
    if (!open.length) return 'already';
    if (S.ch === 'kt' && open.some(function (t) { return !tplSet('y' + t.charAt(0) + '_' + caseOf(p)); })) return 'notpl';
    return '';
  }
  function minDays() { return Math.max(0, +S.minDays || 0); }
  function ktSent(p) { var s = (p.hub && p.hub.sent) || {}; return !!(s.kt_parent || s.kt_student); }
  function whyLabel(k) { return k === 'few' ? '낸 날 ' + minDays() + '일 미만' : WHY[k] || k; }
  var WHY = { now: '지금 수강 중', few: '낸 날 n일 미만', nolink: '러닝노트 링크 없음(② 링크 만들기)', wait: '기록 받는 중', nostat: '결산 숫자 아직(③)', nohw: '그해 낸 숙제 없음', jan: '1월 반 이미 등록', word: '변수에 광고로 보일 말',
              nophone: '번호 없음', already: '이미 보냄', notpl: '템플릿 등록 전', redo: '강점 · 보완에 「기타」(③ 다시 셈)' };
  function sendable() { return eligible().filter(function (p) { return !whyOf(p); }); }
  function msgsOf(p) {
    var h = p.hub, n = 0;
    targets(p).forEach(function (t) { if (!(h.sent || {})[sentKey(t)]) n += t === 'parent' ? (h.pp || []).length : 1; });
    return n;
  }
  function keysOf(p) {
    var h = p.hub;
    return targets(p).filter(function (t) { return !(h.sent || {})[sentKey(t)]; }).map(function (t) { return S.ch === 'kt' ? 'y' + t.charAt(0) + '_' + caseOf(p) : t.charAt(0) + (isNow(p) ? 'n' : ''); });   /* 20261218g — 수강 중 학생 문자는 sn · pn(따로 시험) */
  }
  function leftToday() { var c = S.cfg || {}; return Math.max(0, (+c.dailyMax || 0) - (S.ch === 'kt' ? +c.todayKt || 0 : +c.todaySms || 0)); }
  /* 고르기 — 보낼 수 있는 학생을 위에서부터 오늘 남은 통수만큼(넘으면 나머지는 내일) */
  function defaultPick() {
    S.pick = {}; var left = leftToday(), n = 0;
    sendable().forEach(function (p) { var m = msgsOf(p); if (n + m <= left) { S.pick[p.hub.id] = true; n += m; } });
  }
  /* 고른 학생 — 보통 학생(S.pick) + 「지금 수강 중 학생 보기」에서 원장이 직접 체크한 학생(S.pickNow · 저절로 고르지 않음)
     20261218g — 1월 신청 문자(광고)도: 이번 달 수강 중인데 1월 반에 없는 학생(1월 결제 전) · 수강 중 학생용 문구(smsTplNow) */
  function picked() {
    return eligible().filter(function (p) {
      if (!p.hub) return false;
      var id = p.hub.id;
      if (S.pick[id] && whyOf(p) === '') return true;
      return !!S.pickNow[id] && whyOf(p, true) === '';
    });
  }
  /* ---------- 지금 수강 중 학생 보기 (20261216d · migration-163 · 20261218g 신청 문자도) ---------- */
  function isNow(p) { return !!(p.now || p.jan); }
  function nowAll() { return eligible().filter(isNow); }
  function nowPicked() { return eligible().filter(function (p) { return isNow(p) && p.hub && S.pickNow[p.hub.id] && whyOf(p, true) === ''; }); }
  /* 문자 문구 — 수강 중(직접 선택) 학생은 smsTplNow(칸이 비면 일반 신청 문자 문구) · 서버 _yearend_sms_text_n 과 같음 */
  function smsTplFor(p) { var c = S.cfg || {}; return isNow(p) ? YS().smsTplMix(c.smsTpl, c.smsTplNow) : c.smsTpl; }
  function rateOf(p) { return (p.hub && p.hub.rate) || p.rateNow || null; }
  function onPct(p) { var r = rateOf(p); return r && +r.due > 0 ? Math.round(+r.on * 100 / +r.due) : null; }
  function goodDays() { return Math.max(0, +(S.good || {}).days || 0); }
  function goodOn() { return Math.max(0, +(S.good || {}).on || 0); }
  function good(p) { var x = stat(p), o = onPct(p); return !!x && x.total >= goodDays() && o != null && o >= goodOn(); }
  function nowShown() {
    var q = String(S.nowQ || '').replace(/\s+/g, '');
    return nowAll().filter(function (p) {
      var n = String((p.hub && p.hub.name) || p.name || '').replace(/\s+/g, '');
      return (!q || n.indexOf(q) >= 0) && (!S.nowGood || good(p));
    });
  }
  /* [모두 체크] — 지금 보이는(검색 · 기록 좋은 학생만) 학생 가운데 보낼 수 있는 학생만 · 누르기 전에는 아무도 체크하지 않음 */
  function nowCheckAll() { nowShown().forEach(function (p) { if (p.hub && whyOf(p, true) === '') S.pickNow[p.hub.id] = true; }); }
  function nowRowHtml(p) {
    var h = p.hub || {}, id = h.id || '', why = p.hub ? whyOf(p, true) : 'nolink', on = !why && !!S.pickNow[id], x = stat(p), o = onPct(p), r = rateOf(p);
    var nums = x ? '낸 날 ' + x.total + '일 · 정시 ' + (o != null ? o + '%' : '—') + ' · 정답률 ' + (r && r.rate != null ? r.rate + '%' : '—')
      : p.hub && (!h.rec || !h.ready) ? '기록 받는 중' : '결산 숫자 아직(③)';
    var tags = (why ? '<span class="orp-tag is-bad">' + esc(whyLabel(why)) + '</span>' : '') + (good(p) ? '<span class="orp-tag is-ok">기록 좋음</span>' : '');
    return '<li class="orp-r' + (on ? ' is-on' : '') + (why ? ' is-off' : '') + '">' +
      '<label class="orp-chk"><input type="checkbox" data-ye-picknow="' + esc(id) + '"' + (on ? ' checked' : '') + (why || !id ? ' disabled' : '') + ' aria-label="' + esc((h.name || p.name || '') + ' 수강 중이지만 보내기') + '"><span class="orp-nm">' + Profile.nameHtml({ id: h.id || (p.hub && p.hub.id) || '', name: h.name || p.name }, { narrow: true }) + '</span></label>' +
      '<span class="orp-ph">' + (phonesOf(p) || '<i>번호 없음</i>') + '</span><span class="orp-wk num">' + nums + '</span>' + (tags ? '<span class="orp-tags">' + tags + '</span>' : '') + '</li>';
  }
  function nowListHtml() {
    var list = nowShown();
    if (!list.length) return '<li class="muted-note">' + (S.nowQ || S.nowGood ? '조건에 맞는 학생이 없어요' : '지금 수강 중인 대상 학생이 없어요') + '</li>';
    return list.map(nowRowHtml).join('');
  }
  function nowBoxHtml() {
    var all = nowAll(); if (!all.length) return '';                     /* 20261218g — 1월 신청 문자(광고)에도(1월 반에 이미 있는 학생은 고를 수 없음) */
    var np = nowPicked().length;
    var head = '<button type="button" class="btn btn--sm btn--ghost ye-now__t" data-ye-nowopen aria-expanded="' + !!S.nowOpen + '">' + (S.nowOpen ? '▾' : '▸') + ' 지금 수강 중 학생 보기 (' + all.length + '명' + (np ? ' · 체크 ' + np + '명' : '') + ')</button>';
    if (!S.nowOpen) return '<div class="ye-now">' + head + '</div>';
    return '<div class="ye-now">' + head +
      (S.ch === 'sms'
        ? '<p class="muted-note">이번 달 수강 중이라 기본으로 빠진 학생이에요 — 1월 결제를 아직 안 한 학생에게 보낼 때 · <b>체크한 학생만 보내요(저절로 고르지 않아요)</b> · <b>수강 중 학생용 문구</b>(⚙ 「신청 문자 — 지금 수강 중 학생용」 · 비우면 일반 신청 문자 문구) · 1월 반에 이미 있는 학생은 고를 수 없어요 · 이미 받음 · 번호 없음 · 숙제 기록 없음 · 밤 · 하루 한도 · 잔액 확인은 그대로'
        : '<p class="muted-note">이번 달 · 다음 달(1월) 반에 있어 기본으로 빠진 학생이에요 · <b>체크한 학생만 보내요(저절로 고르지 않아요)</b> · 이미 받음 · 번호 없음 · 숙제 기록 없음 · 템플릿 · 밤 · 하루 한도 · 잔액 확인은 그대로') +
        (S.rateSql === false ? ' · 정시 · 정답률은 migration-163 SQL 뒤 ③을 누르면 저장돼요' : '') + '</p>' +
      '<div class="ye-now__bar"><input type="search" class="input input--sm" data-ye-nowq value="' + esc(S.nowQ) + '" placeholder="이름 검색" aria-label="지금 수강 중 학생 이름 검색">' +
        '<label class="ye-now__good"><input type="checkbox" data-ye-nowgood' + (S.nowGood ? ' checked' : '') + '> 기록 좋은 학생만 보기 <small>(낸 날 ' + goodDays() + '일 · 정시 ' + goodOn() + '% 이상)</small></label>' +
        '<button type="button" class="btn btn--sm" data-ye-nowall>모두 체크</button><button type="button" class="btn btn--sm btn--ghost" data-ye-nownone>체크 풀기</button></div>' +
      '<ul class="orp-list ye-now__list" data-ye-nowlist>' + nowListHtml() + '</ul></div>';
  }
  function keysIn(list) { var o = {}; list.forEach(function (p) { keysOf(p).forEach(function (k) { o[k] = (o[k] || 0) + 1; }); }); return o; }
  function testKey(k) { return S.year + '|' + S.ch + '|' + k; }
  function untested(list) { return Object.keys(keysIn(list)).filter(function (k) { return !S.tested[testKey(k)]; }); }
  function smsReady() { var c = S.cfg || {}; return !!(c.apply && c.deadline && c.optout); }
  function keyLabel(k) { return S.ch === 'kt' ? YS().KT_LABEL[k] || k : (k.charAt(0) === 's' ? '학생용' : '학부모용') + (k.charAt(1) === 'n' ? '(수강 중)' : ''); }

  function test() {
    var pk = picked();
    if (!pk.length || S.busy || night()) return;
    var need = untested(pk), list = need.length ? pk.filter(function (p) { return keysOf(p).some(function (k) { return need.indexOf(k) >= 0; }); }) : pk;
    S.busy = 'test'; S.msg = '시험 발송 중…'; paint();
    var ch = S.ch, part = list.slice(0, 100);
    /* 20261218g — 신청 문자 시험: 수강 중 직접 선택 학생이 있으면 「수강 중 직접 선택」 기록을 먼저(서버가 이 기록으로 수강 중 학생용 문구 · 견본을 따로 고름) */
    pickPut(ch === 'sms' ? part.filter(isNow) : []).then(function (bad) {
      if (bad) return { ok: false, message: bad.replace('보내지 않았어요', '시험 발송을 하지 않았어요') };
      return kakao({ kind: 'yearend', action: 'test', year: S.year, channel: ch, items: part.map(function (p) { return { id: p.hub.id }; }) });
    }).then(function (res) {
      S.busy = '';
      if (!res || !res.ok) { S.msg = '시험 발송 실패 — ' + ((res && res.message) || '보내지 못했어요') + skippedText(res); paint(); toast(S.msg, 'bad'); return; }
      (res.results || []).forEach(function (x) { if (x.ok) S.tested[S.year + '|' + ch + '|' + x.key] = true; });
      var bad = (res.results || []).filter(function (x) { return !x.ok; });
      S.msg = (res.sent ? '원장 시험 번호로 ' + res.sent + '통 보냈어요(경우마다 한 통) — 휴대폰에서 글을 확인한 뒤 보내기를 눌러 주세요' : '시험 발송이 접수되지 않았어요') + (bad.length ? ' · 실패 ' + bad.length + ' — ' + (bad[0].error || '') : '') + skippedText(res);
      paint(); toast(S.msg, res.sent && !bad.length ? 'good' : 'bad');
    });
  }
  function skippedText(res) {
    var sk = (res && res.skipped) || [], by = {};
    if (!sk.length) return '';
    sk.forEach(function (s) { by[s.label || s.reason] = (by[s.label || s.reason] || 0) + 1; });
    return ' · 건너뜀 ' + Object.keys(by).map(function (k) { return k + ' ' + by[k]; }).join(', ');
  }
  /* 20261215f — 보내기 전 솔라피 잔액 확인(kakao-send balance · 통수 × 단가) · 모자라면 확인 창에서 막음 · 못 읽으면 확인 창에 알리고 그대로
       보낸 뒤 잔액 부족으로 실패한 통은 「잔액 부족 실패 n통」 · 그 학생만 골라 둠(실패한 통은 보낸 것으로 세지 않아 다시 누르면 그 학생만) */
  function balanceOf() { return kakao({ kind: 'yearend', action: 'balance' }).then(function (r) { return r || { ok: false }; }, function () { return { ok: false }; }); }
  function won(n) { return String(Math.round(+n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원'; }
  function pickPut(list) {
    if (!list || !list.length) return Promise.resolve('');
    return rpc('yearend_pick_put', { p_year: S.year, p_ids: list.map(function (p) { return p.hub.id; }) }).then(function () { return ''; },
      function (e) { return '수강 중 직접 선택 기록을 남기지 못해 보내지 않았어요 — ' + (needSql(e) ? 'migration-163 SQL 을 먼저 실행해 주세요' : errText(e)); });
  }
  function go() {
    var pk = picked();
    if (!pk.length || S.busy || untested(pk).length || night() || (S.ch === 'sms' && !smsReady())) return;
    var n = pk.reduce(function (a, p) { return a + msgsOf(p); }, 0), ch0 = S.ch;
    S.busy = 'bal'; S.msg = '지금 수강 중 · 보낸 기록을 다시 확인하는 중…'; paint();
    freshCheck().then(function (F) {
      if (!F.ok) return { stop: '지금 수강 중인지 앱에서 다시 확인하지 못했어요 — 잠시 뒤 다시 눌러 주세요(저장된 대상 찾기 결과만으로는 보내지 않아요)' };
      var pk2 = picked(), gone = pk.length - pk2.length;                 /* 다시 확인해서 빠진 학생(지금 수강 중 · 이미 보냄) */
      pk = pk2; n = pk.reduce(function (a, p) { return a + msgsOf(p); }, 0);
      if (!pk.length) return { stop: '다시 확인해 보니 보낼 학생이 없어요' + (gone ? '(빠짐 ' + gone + '명 — 지금 수강 중 · 이미 보냄)' : '') };
      S.freshGone = gone;
      S.msg = '솔라피 잔액 확인 중…'; paint();
      return balanceOf();
    }).then(function (B) {
      S.busy = ''; S.msg = ''; paint();
      if (B && B.stop) { S.msg = B.stop; paint(); return null; }
      var price = (B.price || {})[ch0] || (ch0 === 'kt' ? 15 : 50), cost = n * price;
      if (B.ok && B.total < cost) {
        S.msg = '잔액 부족 — 충전 후 보내기 (잔액 ' + won(B.total) + ' · 이번 ' + n + '통 어림 ' + won(cost) + ')'; paint();
        return UI.confirmAsk('잔액 부족 — 충전 후 보내기', '솔라피 잔액 ' + won(B.total) + '로는 이번 ' + n + '통(1통 ' + won(price) + ' 어림 · ' + won(cost) + ')을 보낼 수 없어요.\n솔라피에서 충전한 뒤 다시 눌러 주세요.', '확인').then(function () { return null; });
      }
      var nowIn = pk.filter(isNow);     /* 20261218g — 신청 문자도 */
      var text = S.year + '년 결산 ' + CH[ch0] + '을 학생 ' + pk.length + '명(' + n + '통)에게 보냅니다.\n' + (ch0 === 'kt' ? '정보성 알림톡 · 대체 문자 없음' : '광고 문자 · 1월 반에 이미 등록한 학생은 뺐어요') +
        '\n' + (B.ok ? '솔라피 잔액 ' + won(B.total) + ' · 이번 어림 ' + won(cost) + '(1통 ' + won(price) + ')' : '솔라피 잔액을 읽지 못했어요 — 모자라면 그 통만 「잔액 부족 실패」로 남아요') +
        (S.freshGone ? '\n방금 다시 확인해서 ' + S.freshGone + '명은 뺐어요(지금 수강 중 · 이미 보냄).' : '') +
        (nowIn.length ? '\n\n수강 중 학생 ' + nowIn.length + '명 포함(직접 선택 · 보낸 기록에 「수강 중 직접 선택」' + (ch0 === 'sms' ? ' · 수강 중 학생용 문구' : '') + '): ' + nowIn.map(function (p) { return (p.hub && p.hub.name) || p.name || ''; }).join(', ') : '') +
        (sendable().length > pk.length ? '\n\n남은 ' + (sendable().length - pk.length) + '명은 이번에 고르지 않았어요(하루 한도 · 내일 이어서).' : '');
      return UI.confirmAsk(ch0 === 'kt' ? '결산 알림톡 보내기' : '1월 신청 문자 보내기', text, '보내기').then(function (ok) {
        if (!ok) return null;
        S.busy = 'send'; paint();
        var ch = ch0, i = 0, sum = { sent: 0, failed: 0, bal: 0, balIds: {}, skipped: [] }, stop = '', gate = null;
        var next = function () {
          if (gate === null) return pickPut(nowIn).then(function (bad) { gate = bad || ''; if (bad) stop = bad; return next(); });     /* 20261216d — 「수강 중 직접 선택」 기록을 먼저 · 못 남기면 한 통도 안 보냄 */
          if (i >= pk.length || stop) return null;
          var part = pk.slice(i, i + 100); i += 100;
          S.msg = '보내는 중… ' + Math.min(i, pk.length) + ' / ' + pk.length + '명'; paint();
          return kakao({ kind: 'yearend', action: 'send', year: S.year, channel: ch, items: part.map(function (p) { return { id: p.hub.id }; }) }).then(function (res) {
            if (!res || !res.ok) { stop = (res && res.message) || '보내지 못했어요'; sum.skipped = sum.skipped.concat((res && res.skipped) || []); return null; }
            sum.sent += res.sent || 0; sum.failed += res.failed || 0; sum.skipped = sum.skipped.concat(res.skipped || []);
            (res.results || []).forEach(function (x) { if (x.bal) { sum.bal++; sum.balIds[x.student_id] = true; } });
            if (res.balFail && !(res.sent > 0)) stop = '잔액 부족 — 충전 후 다시 눌러 주세요';     /* 한 통도 못 보냈으면 나머지 묶음은 멈춤 */
            return next();
          });
        };
        return Promise.resolve(next()).then(function () {
          S.busy = '';
          var balTxt = sum.bal ? ' · 잔액 부족 실패 ' + sum.bal + '통(충전한 뒤 보내기를 다시 누르면 그 학생만)' : '';
          S.msg = (ch === 'kt' ? '알림톡 ' : '문자 ') + sum.sent + '통 접수' + (sum.failed - sum.bal > 0 ? ' · 실패 ' + (sum.failed - sum.bal) + '통' : '') + balTxt + skippedText(sum) + (stop ? ' · 멈춤 — ' + stop : '');
          toast(S.msg, sum.failed || stop ? 'bad' : 'good');
          return Promise.all([loadCfg(), lookup()]).then(function () {
            defaultPick(); S.pickNow = {};
            var ids = Object.keys(sum.balIds);
            if (ids.length) {
              S.pick = {}; sendable().forEach(function (p) { if (sum.balIds[p.hub.id]) S.pick[p.hub.id] = true; }); S.balRetry = ids.length;
              eligible().forEach(function (p) { if (p.hub && sum.balIds[p.hub.id] && isNow(p)) S.pickNow[p.hub.id] = true; });     /* 잔액 부족으로 못 간 수강 중 직접 선택 학생은 그대로 체크 */
            }
            else S.balRetry = 0;
            paint();
          });
        });
      });
    });
  }

  /* ---------- 🧾 보낸 기록 → [다시 보내기] (20261215e · migration-159 · kakao-send resend) ----------
     그 묶음에서 접수된 학생에게만 같은 결산 알림톡을 한 번 더(결산 화면이 바뀐 뒤 새 화면 알림)
     · 빼는 사람: 지금 수강 중(이번 달 · 1월 반) · 보내지 않을 사람(직원) · 번호 없음 · ① 대상 찾기에 없는 학생(지금 반 · 직원 여부를 알 수 없음) — 확인 창에 이유별 인원
     · 서버가 한 번 더: 그 묶음에서 접수된 사람(학생 · 학부모)만 · 같은 묶음 하루 한 번 · 밤 막음 · 하루 한도 · 광고어 · 템플릿 */
  var RS_WHY = { now: '지금 수강 중', staff: '직원 · 제외 명단', nophone: '번호 없음', noscan: '① 대상 찾기에 없음' };
  function resendWhy(p, picked) {
    if (!p) return 'noscan';
    if (p.dec && p.dec.why === 'staff') return 'staff';
    if ((p.now || p.jan) && !picked) return 'now';                     /* 20261216d — 그 묶음에서 「수강 중 직접 선택」으로 받은 학생은 그대로 */
    if (!p.hub || !targets(p).length) return 'nophone';
    return '';
  }
  function resendPlan(rows, batch) {
    var pl = (batch && S.pickLog && S.pickLog[batch]) || [];
    var byId = {}, byUid = {};
    if (S.scan) Object.keys(S.scan.people).forEach(function (u) { var p = S.scan.people[u]; byUid[String(p.uid)] = p; if (p.hub && p.hub.id) byId[p.hub.id] = p; });
    var go = [], out = {};
    (rows || []).forEach(function (r) {
      var p = byId[r.id] || (r.uid != null ? byUid[String(r.uid)] : null), w = resendWhy(p, pl.indexOf(r.id) >= 0);
      if (w) out[w] = (out[w] || 0) + 1; else go.push(r.id);
    });
    return { go: go, out: out, all: (rows || []).length };
  }
  function resend(batch) {
    var g = (S.log || []).filter(function (x) { return x.batch === batch; })[0];
    if (!g || S.busy) return;
    if (night()) { S.msg = NIGHT_MSG; paint(); return; }
    if (g.resent_today) { S.msg = '이 묶음은 오늘 이미 다시 보냈어요 — 내일 다시 보낼 수 있어요'; paint(); return; }
    if (!S.scan) { S.msg = '먼저 보내기 화면에서 [① 대상 찾기]를 눌러 주세요 — 지금 수강 중 · 보내지 않을 사람을 빼야 해요'; paint(); return; }
    S.busy = 'resend'; S.msg = '지금 수강 중 · 보낸 기록을 다시 확인하는 중…'; paint();
    freshCheck().then(function (F) {
      if (!F.ok) throw new Error('지금 수강 중인지 앱에서 다시 확인하지 못했어요 — 잠시 뒤 다시 눌러 주세요');
      S.msg = '다시 보낼 학생 읽는 중…'; paint();
      return rpc('yearend_batch_students', { p_batch: batch });
    }).then(function (rows) {
      var P = resendPlan(rows || [], batch);
      S.busy = '';
      if (!P.go.length) { S.msg = '다시 보낼 학생이 없어요' + outText(P.out); paint(); return null; }
      var text = hm(g.at) + ' 묶음(학생 ' + P.all + '명)에 ' + S.year + '년 결산 ' + CH[g.channel] + '을 한 번 더 보냅니다.\n보낼 학생 ' + P.go.length + '명 · 받는 사람은 그 묶음에서 받은 학생 · 학부모 그대로' +
        (Object.keys(P.out).length ? '\n\n빠지는 학생 ' + (P.all - P.go.length) + '명 — ' + Object.keys(P.out).map(function (k) { return RS_WHY[k] + ' ' + P.out[k] + '명'; }).join(' · ') : '') +
        '\n\n보낸 기록에는 「다시 보냄」으로 남고, 같은 묶음은 오늘 다시 보낼 수 없어요.';
      return UI.confirmAsk('결산 알림톡 다시 보내기', text, '다시 보내기').then(function (ok) {
        if (!ok) { paint(); return null; }
        S.busy = 'resend'; paint();
        var i = 0, sum = { sent: 0, failed: 0, skipped: [] }, stop = '';
        var next = function () {
          if (i >= P.go.length || stop) return null;
          var part = P.go.slice(i, i + 100); i += 100;
          S.msg = '다시 보내는 중… ' + Math.min(i, P.go.length) + ' / ' + P.go.length + '명'; paint();
          return kakao({ kind: 'yearend', action: 'send', year: g.year || S.year, channel: g.channel, resend: batch, items: part.map(function (id) { return { id: id }; }) }).then(function (res) {
            if (!res || !res.ok) { stop = (res && res.message) || '보내지 못했어요'; sum.skipped = sum.skipped.concat((res && res.skipped) || []); return null; }
            sum.sent += res.sent || 0; sum.failed += res.failed || 0; sum.skipped = sum.skipped.concat(res.skipped || []);
            return next();
          });
        };
        return Promise.resolve(next()).then(function () {
          S.busy = '';
          S.msg = '다시 보냄 — ' + (g.channel === 'kt' ? '알림톡 ' : '문자 ') + sum.sent + '통 접수' + (sum.failed ? ' · 실패 ' + sum.failed + '통' : '') + outText(P.out) + skippedText(sum) + (stop ? ' · 멈춤 — ' + stop : '');
          toast(S.msg, sum.failed || stop ? 'bad' : 'good');
          return Promise.all([loadCfg(), loadLog()]).then(paint);
        });
      });
    }).catch(function (e) { S.busy = ''; S.msg = '다시 보내지 못했어요 — ' + (needSql(e) ? 'migration-159 SQL 을 먼저 실행해 주세요' : errText(e)); paint(); toast(S.msg, 'bad'); });
  }
  function outText(o) { var k = Object.keys(o || {}); return k.length ? ' · 뺌 ' + k.map(function (x) { return RS_WHY[x] + ' ' + o[x]; }).join(', ') : ''; }
  function loadLog() {
    S.log = null; S.logErr = '';
    var pl = rpc('yearend_pick_batches', { p_year: S.year }).then(function (m) { S.pickLog = m && typeof m === 'object' ? m : {}; }, function () { S.pickLog = {}; });     /* 20261216d · migration-163 */
    return Promise.all([pl, rpc('yearend_log_list', { p_year: S.year, p_limit: 50 }).then(function (d) { S.log = d || []; }, function (er) { S.logErr = needSql(er) ? 'migration-153 SQL 을 먼저 실행해 주세요' : errText(er); })]);
  }

  /* ---------- 그리기 ---------- */
  function phonesOf(p) {
    var h = p.hub; if (!h) return '';
    var a = (h.pp || []).map(function (x) { return '학부모 ' + esc(x); });
    if (h.sp && !h.same) a.push('학생 ' + esc(h.sp));
    if (h.sp && h.same) a.push('<small>학생 번호 = 학부모 번호(학부모 한 통)</small>');
    return a.join(' · ');
  }
  function sumLine(p) {
    var x = stat(p);
    if (!x) return p.hub && (!p.hub.rec || !p.hub.ready) ? '기록 받는 중' + (p.hub.old ? '(' + esc(p.hub.old) + ')' : '') : '';
    return '낸 날 ' + x.total + '일 · 최장 연속 ' + Math.max(1, x.streak) + '일' + (x.strong && x.weak ? ' · 강점 ' + esc(x.strong) + ' · 보완 ' + esc(x.weak) : ' · 강점 · 보완 없음(기본 템플릿)');
  }
  function textOf(p) {
    var Y = YS(), x = stat(p), h = p.hub; if (!x) return '';
    var sum = { total: x.total, streak: x.streak, strong: x.strong, weak: x.weak }, c = S.cfg || {};
    return targets(p).map(function (t) {
      if (S.ch === 'kt') return '— ' + (t === 'parent' ? '학부모' : '학생') + ' 알림톡 —\n' + Y.ktFill('y' + t.charAt(0) + '_' + caseOf(p), h.name, sum, S.year) + '\n\n[레포트 보기] 버튼';
      return '— ' + (t === 'parent' ? '학부모' : '학생') + ' 문자 —\n' + Y.smsText(t, h.name, S.year, x.total + '일', Y.linkOf('(링크코드)', S.year, 'sms'), c.apply || '(신청 링크)', c.deadline || '(마감일)', c.optout || '(080)', smsTplFor(p), x.strong);   /* 20261218d — 강점 변수(서버와 같은 규칙) */
    }).join('\n\n');
  }
  function rowHtml(p) {
    var why = whyOf(p), id = p.hub ? p.hub.id : 'u' + p.uid, on = !why && !!S.pick[id], h = p.hub || {};
    var tags = Object.keys(h.sent || {}).filter(function (k) { return h.sent[k] && k.indexOf(S.ch + '_') === 0; }).map(function (k) { return '<span class="orp-tag is-warn">' + (k.slice(-6) === 'parent' ? '학부모' : '학생') + ' 보냄 ' + esc(hm(h.sent[k])) + '</span>'; }).join('');
    if (why === 'now' && p.hub && S.pickNow[id] && whyOf(p, true) === '') tags += '<span class="orp-tag is-ok">수강 중 직접 선택</span>';
    else if (why && why !== 'already') tags += '<span class="orp-tag is-bad">' + esc(whyLabel(why)) + '</span>';
    else if (why === 'already' && !tags) tags += '<span class="orp-tag is-warn">이미 보냄</span>';
    return '<li class="orp-r' + (on ? ' is-on' : '') + (why ? ' is-off' : '') + '">' +
      '<label class="orp-chk"><input type="checkbox" data-ye-pick="' + esc(id) + '"' + (on ? ' checked' : '') + (why ? ' disabled' : '') + ' aria-label="' + esc((p.name || '') + ' 보내기') + '"><span class="orp-nm">' + Profile.nameHtml({ id: h.id || (p.hub && p.hub.id) || '', name: h.name || p.name }, { narrow: true }) + '</span></label>' +
      '<span class="orp-ph">' + (phonesOf(p) || '<i>번호 없음</i>') + '</span><span class="orp-wk num">' + sumLine(p) + '</span>' +
      (stat(p) ? '<button type="button" class="btn btn--sm btn--ghost orp-see" data-ye-see="' + esc(id) + '" aria-expanded="' + !!S.open[id] + '">' + (S.open[id] ? '문구 닫기' : '문구 보기') + '</button>' : '') +
      (tags ? '<span class="orp-tags">' + tags + '</span>' : '') + (S.open[id] ? '<pre class="orp-text" aria-label="나갈 글">' + esc(textOf(p)) + '</pre>' : '') + '</li>';
  }
  function groupCount(list, f) { var o = {}; list.forEach(function (p) { var k = f(p); if (k) o[k] = (o[k] || 0) + 1; }); return o; }
  function scanHtml() {
    var sc = S.scan;
    if (!sc) return '<p class="muted-note">아직 대상을 찾지 않았어요 — [① 대상 찾기]를 누르면 앱 반 목록 · 반 명단을 읽어요(읽기만 · 반 수만큼 1~3분)</p>';
    var all = Object.keys(sc.people).map(function (u) { return sc.people[u]; }), cand = all.filter(function (p) { return p.take.length; });
    var el = eligible(), out = groupCount(cand, function (p) { return p.dec.ok ? '' : p.dec.why; });
    var nog = cand.filter(function (p) { return p.dec.why === 'nograde'; });
    var nl = noLink(), wt = el.filter(function (p) { return p.hub && (!p.hub.rec || !p.hub.ready); }).length, cnt = el.filter(function (p) { return stat(p); }).length;
    var Y = YS();
    return '<div class="ye-scan">' + (S.skipErr ? '<p class="orp-err" role="alert">' + esc(S.skipErr) + '</p>' : '') + '<p><b>앱 반</b> 대상 반 ' + sc.take + '개 · 올해 고3 반 ' + sc.grad + '개 · 1월 반 ' + sc.jan + '개 · 명단 읽음 ' + sc.done + (sc.err ? ' · <span class="orp-warn">못 읽음 ' + sc.err + '</span>' : '') + '</p>' +
      '<p><b>학생</b> 그해 대상 반 학생 ' + cand.length + '명 → <b>대상 ' + el.length + '명</b> · 제외 ' + (cand.length - el.length) + '명' +
        (Object.keys(out).length ? ' (' + Object.keys(out).map(function (k) { return esc(Y.WHY[k] || k) + ' ' + out[k]; }).join(' · ') + ')' : '') + '</p>' +
      (nog.length ? '<p><button type="button" class="btn btn--sm btn--ghost" data-ye-why="nograde" aria-expanded="' + (S.showWhy === 'nograde') + '">학년 몰라 뺀 ' + nog.length + '명 보기</button>' +
        (S.showWhy === 'nograde' ? '<span class="ye-names">' + nog.map(function (p) { return esc(p.name) + (p.grade ? '(' + esc(p.grade) + ')' : ''); }).join(', ') + '</span>' : '') + '</p>' : '') +
      '<p><b>코치룸</b> 링크 있음 ' + (el.length - nl.length) + '명 · 링크 없음 ' + nl.length + '명' + (sc.linked ? ' · 이번에 만든 링크 ' + (sc.linked.created || 0) + '명' + (sc.linked.cand ? ' · 후보 ' + sc.linked.cand : '') : '') +
        ' · 기록 받는 중 ' + wt + '명 · 결산 숫자 ' + cnt + '명</p></div>';
  }
  function sendHtml() {
    var el = eligible(); if (!el.length) return '';
    var c = S.cfg || {}, Y = YS(), pk = picked(), ok = sendable(), nt = night();
    var why = groupCount(el, function (p) { return whyOf(p); });
    var people = pk.length, par = pk.reduce(function (a, p) { return a + (keysOf(p).some(function (k) { return S.ch === 'kt' ? k.charAt(1) === 'p' : k === 'p'; }) ? 1 : 0); }, 0), stu = pk.reduce(function (a, p) { return a + (keysOf(p).some(function (k) { return S.ch === 'kt' ? k.charAt(1) === 's' : k === 's'; }) ? 1 : 0); }, 0);
    var msgs = pk.reduce(function (a, p) { return a + msgsOf(p); }, 0), allMsgs = ok.reduce(function (a, p) { return a + msgsOf(p); }, 0), left = leftToday();
    var need = untested(pk), testReady = S.ch === 'kt' || smsReady();
    var tpls = S.ch === 'kt' ? '<div class="orp-tpls">' + Y.KT_KEYS.map(function (k) { return '<span class="orp-tpl ' + (tplSet(k) ? 'is-ok' : 'is-no') + '">' + esc(Y.KT_LABEL[k]) + ' <b>' + (tplSet(k) ? '등록됨' : '템플릿 등록 전') + '</b></span>'; }).join('') + '</div>' : '';
    var smsBox = S.ch === 'sms' ? '<div class="ye-sms"><label>신청 링크 <input class="input input--sm" data-ye-sms="apply" value="' + esc((S.smsIn || {}).apply) + '" placeholder="https://…"></label>' +
      '<label>마감일 <input class="input input--sm" data-ye-sms="deadline" value="' + esc((S.smsIn || {}).deadline) + '" placeholder="12/28(월)"></label>' +
      '<label>무료수신거부 <input class="input input--sm" data-ye-sms="optout" value="' + esc((S.smsIn || {}).optout) + '" placeholder="080-000-0000"></label>' +
      '<button type="button" class="btn btn--sm" data-ye-smssave>저장</button><small class="muted-note">저장해 두면 다음에도 이 값 · 러닝노트 「1월 마라톤으로 이어 달리기」 띠도 이 신청 링크</small></div>' : '';
    var testWhy = nt ? NIGHT_MSG : !c.testPhone ? '「문자 발송 → 연결 상태」에서 내 시험 번호를 먼저 넣어 주세요' : !testReady ? '신청 링크 · 마감일 · 080 을 먼저 저장해 주세요' : !pk.length ? '보낼 학생을 골라 주세요' : '';
    var goWhy = testWhy || (need.length ? '먼저 시험 발송: ' + need.map(keyLabel).join(' · ') : '');
    return '<div class="orp-seg ye-ch" role="group" aria-label="보낼 것">' + ['kt', 'sms'].map(function (k) { return '<button type="button" class="orp-sg' + (S.ch === k ? ' is-on' : '') + '" aria-pressed="' + (S.ch === k) + '" data-ye-ch="' + k + '">' + CH[k] + '</button>'; }).join('') + '</div>' +
      (nt ? '<p class="orp-err" role="alert">🌙 ' + NIGHT_MSG + '(서버도 막아요)</p>' : '') + tpls + smsBox +
      '<p class="muted-note">' + (S.ch === 'kt' ? '정보성 알림톡 — 광고 문구 없음 · 대체 문자 없음 · 변수에 1월 · 신청 · 다시 · 할인 · 등록이 들어가면 그 학생은 뺌 · 링크 끝에 &amp;y=' + S.year + '&amp;src=kt(러닝노트에 신청 띠 없음)'
        : '광고 문자(LMS) — 1월 반에 이미 등록한 학생은 뺌 · (광고) · 무료수신거부 080 · 링크 끝에 &amp;y=' + S.year + '&amp;src=sms(러닝노트에 신청 띠)') + ' · 같은 번호면 학부모 한 통</p>' +
      '<div class="orp-sum" aria-live="polite"><b>보낼 수 있음 ' + ok.length + '명(' + allMsgs + '통)</b> · 고름 ' + people + '명 — 학부모 ' + par + '명 · 학생 ' + stu + '명 · <b>' + msgs + '통</b>' +
        (nowPicked().length ? '<br><b>수강 중 학생 ' + nowPicked().length + '명 포함(직접 선택)</b>' : '') +
        (Object.keys(why).length ? '<br>제외 ' + Object.keys(why).map(function (k) { return esc(whyLabel(k)) + ' ' + why[k] + '명'; }).join(' · ') : '') +
        '<br><small class="muted-note">오늘 남은 ' + (S.ch === 'kt' ? '알림톡' : '문자') + ' ' + left + '통 / 하루 ' + (+c.dailyMax || 0) + '통' + (allMsgs > left ? ' — <b>오늘은 ' + left + '통까지만 골랐어요 · 나머지 ' + (allMsgs - msgs) + '통은 내일 이어서(이미 보낸 학생은 빠짐)</b>' : '') + '</small></div>' +
      '<div class="orp-all"><button type="button" class="btn btn--sm" data-ye-all>오늘 보낼 만큼 고르기</button><button type="button" class="btn btn--sm btn--ghost" data-ye-none>모두 풀기</button></div>' +
      '<ul class="orp-list">' + el.map(rowHtml).join('') + '</ul>' + nowBoxHtml() +
      '<div class="orp-go"><button type="button" class="btn" data-ye-test' + (testWhy || S.busy ? ' disabled' : '') + (testWhy ? ' title="' + esc(testWhy) + '"' : '') + '>🧪 원장 번호로 시험 발송' + (c.testPhone ? ' <small>(' + esc(c.testPhone) + ')</small>' : '') + '</button>' +
        '<button type="button" class="btn btn--primary" data-ye-go' + (goWhy || S.busy ? ' disabled' : '') + (goWhy ? ' title="' + esc(goWhy) + '"' : '') + '>📨 보내기 (' + people + '명)</button></div>' +
      '<p class="muted-note orp-why">' + esc(goWhy || '시험 발송을 마쳤어요 · 보내기 전에 한 번 더 물어봐요') + '</p>';
  }
  function formHtml() {
    var sc = S.scan, el = eligible();
    var steps = '<div class="ye-steps"><button type="button" class="btn btn--sm" data-ye-scan' + (S.busy ? ' disabled' : '') + '>' + (S.scan ? '① 새로 세기' : '① 대상 찾기') + '</button>' +
      (S.scan ? '<button type="button" class="btn btn--sm btn--ghost" data-ye-scanfull' + (S.busy ? ' disabled' : '') + ' title="앱의 모든 반 명단을 처음부터 다시 읽어요(약 8분)">처음부터 전부</button>' : '') +
      '<button type="button" class="btn btn--sm" data-ye-link' + (S.busy || !sc || !noLink().length ? ' disabled' : '') + '>② 링크 만들기' + (sc ? ' (' + noLink().length + '명)' : '') + '</button>' +
      '<button type="button" class="btn btn--sm" data-ye-count' + (S.busy || !el.some(function (p) { return p.hub; }) ? ' disabled' : '') + '>③ 결산 숫자 셈' + (sc && needFetch().length ? ' <small>(기록 먼저 받기 ' + needFetch().length + '명)</small>' : '') + '</button></div>';
    return '<div class="orp-body">' + (S.cfgErr ? '<p class="orp-err" role="alert">' + esc(S.cfgErr) + '</p>' : '') + steps + scanHtml() +
      (S.scan && S.scanAt && !S.busy ? '<p class="muted-note ye-scanat">① 대상 찾기 — ' + esc(stamp(S.scanAt)) + ' 결과' + (S.scanFresh ? '' : '(저장된 것)') + '</p>' : '') +
      (S.msg ? '<p class="orp-msg" role="status">' + esc(S.msg) + '</p>' : '') + appLinkHtml() + sendHtml() + '</div>' +
      '<div class="modal__foot orp-foot"><button type="button" class="btn btn--sm" data-ye-view="log">🧾 보낸 기록</button><button type="button" class="btn btn--sm" data-ye-view="tpl">⚙ 템플릿 코드 · 최소 낸 날 · 보내지 않을 사람</button><div class="spacer"></div><button type="button" class="btn" data-ye-close>닫기</button></div>';
  }
  /* ⚙ 템플릿 코드 — 「N년 결산」 칸 4개(원장만 고침) · 온라인 레포트 ⚙ 화면에도 같은 칸(tplListHtml) */
  function tplListHtml() {
    var c = S.cfg || {}, own = !!c.owner, Y = YS();
    if (!Y) return '';
    if (!S.cfg && !S.cfgErr && !S.cfgLoading) { S.cfgLoading = true; setTimeout(function () { loadCfg().then(function () { S.cfgLoading = false; repaintTpl(); }); }, 0); }
    return '<div data-ye-tpls><h3 class="orp-th">' + (S.year || Y.yearOf()) + ' 결산 (알림톡 · 정보성)</h3>' + (S.cfgErr ? '<p class="orp-err">' + esc(S.cfgErr) + '</p>' : '') + '<ul class="orp-tlist">' + Y.KT_KEYS.map(function (k) {
      var set = !!(c.tplSet || {})[k], v = S.tplIn[k] != null ? S.tplIn[k] : ((c.tpl || {})[k] || ''), lab = (S.year || Y.yearOf()) + Y.KT_NAME[k];
      return '<li class="orp-ti"><span class="orp-ti__n">' + esc(lab) + ' <small>(' + esc(Y.KT_LABEL[k]) + ')</small></span>' +
        (own ? '<input class="input input--sm" data-ye-tin="' + k + '" value="' + esc(v) + '" placeholder="솔라피 템플릿 코드 (비우면 등록 전)" aria-label="' + esc(lab + ' 템플릿 코드') + '"><button type="button" class="btn btn--sm" data-ye-tsave="' + k + '">저장</button>' : '') +
        '<b class="orp-tag ' + (set ? 'is-ok' : 'is-bad') + '">' + (set ? '등록됨' : '등록 전') + '</b></li>';
    }).join('') + '</ul><p class="muted-note">등록용 초안 코치룸 .local/알림톡_결산_템플릿.md · 버튼 [레포트 보기] 웹링크 https://marathonstudy.github.io/marathon-hub/me/?c=#{코드}' + (own ? '' : ' · 코드는 원장 계정만 바꿀 수 있어요') + '</p></div>';
  }
  /* ⚙ 보내지 않을 사람 — 이름 또는 앱 학생번호 · 한 줄에 하나(쉼표도 됨) · 직원 누구나 */
  function skipHtml() {
    var v = S.skipIn != null ? S.skipIn : (S.skip || []).join('\n');
    return '<div class="ye-skip"><h3 class="orp-th">보내지 않을 사람 <small>(직원 등 · ' + (S.skip || []).length + '명)</small></h3>' + (S.skipErr ? '<p class="orp-err">' + esc(S.skipErr) + '</p>' : '') +
      '<textarea class="input" rows="4" data-ye-skipin aria-label="보내지 않을 사람 — 이름 또는 앱 학생번호, 한 줄에 하나" placeholder="이름 또는 앱 학생번호 — 한 줄에 하나">' + esc(v) + '</textarea>' +
      '<button type="button" class="btn btn--sm" data-ye-skipsave>저장</button>' +
      '<p class="muted-note">① 대상 찾기 때 이 사람들은 제외 이유 「직원 · 제외 명단」으로 빼요 · 이름은 띄어쓰기 무시 · 숫자만 쓰면 앱 학생번호</p></div>';
  }
  /* ⚙ 최소 낸 날 (20261211g · migration-157 yearend_min_get / set) — 결산 숫자의 낸 날이 이보다 적으면 「낸 날 n일 미만」으로 뺌 */
  /* 20261215f · migration-160 — 1월 신청 문자(광고) 문구 고치기(학생 · 학부모) · (광고)로 시작 · 「무료수신거부 {수신거부}」는 빼지 못함
     20261218g · migration-172 — 「신청 문자 — 지금 수강 중 학생용」 칸 두 개(smsTplNow) · 변수 · 검사 규칙 · 미리보기 · 강점 없음 대체 줄은 위와 똑같이 · 비우면 일반 신청 문자 문구 */
  function smsTplHtml() { return smsTplBox(false) + smsTplBox(true); }
  function smsBase(now, k) { var Y = YS(), c = S.cfg || {}; return now ? Y.smsTplOf(k, c.smsTpl) : Y.SMS_DEFAULT[k]; }      /* 칸이 비었을 때 쓰는 글 */
  function smsTplBox(now) {
    var Y = YS(), c = S.cfg || {}, cur = (now ? c.smsTplNow : c.smsTpl) || {}, inn = (now ? S.smsNowIn : S.smsTplIn) || {}, at = now ? 'data-ye-smsn' : 'data-ye-smst', err = now ? S.smsNowErr : S.smsTplErr;
    var box = function (k, label) {
      var v = inn[k] != null ? inn[k] : (cur[k] || smsBase(now, k)), bad = !Y.smsOk(v);
      var one = function (strong) { return Y.smsText(k, '가짜이름', S.year, 120, Y.linkOf('(링크코드)', S.year, 'sms'), c.apply || '(신청 링크)', c.deadline || '(마감일)', c.optout || '(080)', { student: k === 'student' ? v : '', parent: k === 'parent' ? v : '' }, strong); };
      var hasSt = /\{강점(영역|정답률)\}/.test(v);       /* 20261218d — 강점 변수를 쓰면 미리보기 둘(강점 있음 · 없음) */
      return '<label class="ye-smst"><span>' + label + (bad ? ' <b class="orp-warn">(광고)로 시작하고 「무료수신거부 {수신거부}」가 있어야 해요</b>' : '') + '</span>' +
        '<textarea class="input" rows="7" ' + at + '="' + k + '" aria-label="' + label + ' 문구">' + esc(v) + '</textarea></label>' +
        (hasSt ? '<p class="muted-note">강점 있음(예: 독서-인문 85%)</p>' : '') +
        '<pre class="orp-text" aria-label="' + label + ' 미리보기">' + esc(one('독서-인문(정답률 85%)')) + '</pre>' +
        (hasSt ? '<p class="muted-note">강점 없음 · 기타 · 정답률 ' + Y.SMS_STRONG_MIN + '% 미만 — 강점이 든 줄은 이 문장으로</p><pre class="orp-text" aria-label="' + label + ' 미리보기(강점 없음)">' + esc(one('')) + '</pre>' : '');
    };
    var pre = now ? '수강 중 학생 ' : '';
    return '<div class="ye-smstpl' + (now ? ' ye-smstpl--now' : '') + '"><h3 class="orp-th">' + (now ? '신청 문자 — 지금 수강 중 학생용' : '1월 신청 문자(광고) 문구') + '</h3><p class="muted-note">' +
        (now ? '「지금 수강 중 학생 보기」에서 직접 고른 학생(이번 달 수강 중 · 1월 결제 전)에게 가는 글 · 비우면 위 일반 신청 문자 문구 · ' : '') +
        '변수 ' + Y.SMS_VARS.join(' ') + ' · {강점정답률}은 숫자만(「정답률 {강점정답률}%」처럼) · 강점이 없거나 기타 · ' + Y.SMS_STRONG_MIN + '% 미만이면 강점이 든 줄 전체를 「기록은 레포트에 그대로 남아 있습니다」 문장으로 · ' + (now ? '' : '비우면 처음 문구 · ') + '학생은 「이름 학습자님」, 학부모는 「이름 학생 학부모님,」</p>' +
      (err ? '<p class="orp-err">' + esc(err) + '</p>' : '') + box('student', pre + '학생 문자') + box('parent', pre + '학부모 문자') +
      '<button type="button" class="btn btn--sm" ' + (now ? 'data-ye-smsnsave' : 'data-ye-smstsave') + '>문구 저장</button> <button type="button" class="btn btn--sm btn--ghost" ' + (now ? 'data-ye-smsnreset>일반 문구로' : 'data-ye-smstreset>처음 문구로') + '</button></div>';
  }
  function saveSmsTpl(reset, now) {
    var Y = YS(), c = S.cfg || {}, cur = (now ? c.smsTplNow : c.smsTpl) || {}, inn = (now ? S.smsNowIn : S.smsTplIn) || {};
    var v = function (k) { var t = reset ? '' : String(inn[k] != null ? inn[k] : (cur[k] || '')).replace(/\r/g, '').trim(); return t === smsBase(now, k) ? '' : t; };
    var st = v('student'), pa = v('parent'), setErr = function (m) { if (now) S.smsNowErr = m; else S.smsTplErr = m; };
    if ((st && !Y.smsOk(st)) || (pa && !Y.smsOk(pa))) { setErr('(광고)로 시작하고 「무료수신거부 {수신거부}」 줄이 있어야 저장돼요'); paint(); return Promise.resolve(); }
    return rpc(now ? 'yearend_sms_tpl_now_set' : 'yearend_sms_tpl_set', { p_student: st, p_parent: pa }).then(function () {
      setErr('');
      if (now) { S.smsNowIn = null; c.smsTplNow = { student: st, parent: pa }; } else { S.smsTplIn = null; c.smsTpl = { student: st, parent: pa }; }
      S.cfg = c;
      Object.keys(S.tested).forEach(function (t) { if (t.split('|')[1] === 'sms') delete S.tested[t]; });     /* 글이 바뀌면 문자 시험 다시 */
      S.msg = now ? (reset ? '수강 중 학생용 문구를 비웠어요 — 일반 신청 문자 문구로 가요' : '수강 중 학생용 신청 문자 문구를 저장했어요 — 시험 발송으로 한 번 확인해 주세요')
        : reset ? '처음 문구로 되돌렸어요' : '신청 문자 문구를 저장했어요 — 시험 발송으로 한 번 확인해 주세요';
      paint();
    }, function (e) { setErr('저장하지 못했어요 — ' + (needSql(e) ? (now ? 'migration-172' : 'migration-160') + ' SQL 을 먼저 실행해 주세요' : errText(e))); paint(); });
  }
  function minHtml() {
    var v = S.minIn != null ? S.minIn : String(minDays());
    return '<div class="ye-min"><h3 class="orp-th">최소 낸 날</h3>' + (S.minErr ? '<p class="orp-err">' + esc(S.minErr) + '</p>' : '') +
      '<label>낸 날이 <input class="input input--sm" type="number" min="0" max="250" inputmode="numeric" data-ye-minin value="' + esc(v) + '" aria-label="최소 낸 날(일)" style="width:5em"> 일 미만이면 결산 알림톡을 보내지 않음</label> ' +
      '<button type="button" class="btn btn--sm" data-ye-minsave>저장</button>' +
      '<p class="muted-note">③ 결산 숫자의 「숙제를 낸 평일 수」 기준 · 처음 값 20일 · 1월 신청 문자(광고)에는 적용하지 않음(그해 낸 숙제만 있으면) · 지금 수강 중(이번 달 · 다음 달 반) · 이미 결산 알림톡을 받은 학생도 저절로 빠져요</p></div>';
  }
  function loadMin() {
    return rpc('yearend_min_get').then(function (n) { S.minDays = typeof n === 'number' && n >= 0 ? n : 20; S.minErr = ''; },
      function (e) { S.minDays = 20; S.minErr = needSql(e) ? 'migration-157 SQL 을 먼저 실행해 주세요(지금은 20일로 셈)' : '최소 낸 날을 읽지 못했어요(20일로 셈) — ' + errText(e); });
  }
  function saveMin() {
    var n = Math.max(0, Math.min(250, Math.round(+(S.minIn != null ? S.minIn : S.minDays) || 0)));
    return rpc('yearend_min_set', { p_n: n }).then(function (v) {
      S.minDays = typeof v === 'number' && v >= 0 ? v : n; S.minIn = null; S.minErr = ''; S.msg = '최소 낸 날 ' + S.minDays + '일로 저장했어요' + (S.scan ? ' — 대상에 바로 반영했어요' : '');
      defaultPick(); paint();
    }, function (e) { S.msg = '저장하지 못했어요 — ' + (needSql(e) ? 'migration-157 SQL 을 먼저 실행해 주세요' : errText(e)); paint(); });
  }
  /* ⚙ 기록 좋은 학생 기준 (20261216d · migration-163 yearend_good_get / set) — 「지금 수강 중 학생 보기」의 「기록 좋은 학생만 보기」 */
  function goodHtml() {
    var g = S.goodIn || {}, d = g.days != null ? g.days : String(goodDays()), o = g.on != null ? g.on : String(goodOn());
    return '<div class="ye-good"><h3 class="orp-th">기록 좋은 학생 기준 <small>(지금 수강 중 학생 보기)</small></h3>' + (S.goodErr ? '<p class="orp-err">' + esc(S.goodErr) + '</p>' : '') +
      '<label>낸 날 <input class="input input--sm" type="number" min="0" max="250" inputmode="numeric" data-ye-goodd value="' + esc(d) + '" aria-label="기록 좋은 학생 — 낸 날(일) 이상" style="width:5em"> 일 이상</label> · ' +
      '<label>정시 제출률 <input class="input input--sm" type="number" min="0" max="100" inputmode="numeric" data-ye-goodo value="' + esc(o) + '" aria-label="기록 좋은 학생 — 정시 제출률(%) 이상" style="width:5em"> % 이상</label> ' +
      '<button type="button" class="btn btn--sm" data-ye-goodsave>저장</button>' +
      '<p class="muted-note">처음 값 낸 날 20일 · 정시 제출률 60% · 걸러 보기만 해요(체크는 원장이 직접) · 정시 제출률 = 정시로 낸 평일 ÷ 숙제가 있던 평일</p></div>';
  }
  function loadGood() {
    return rpc('yearend_good_get').then(function (g) { S.good = { days: g && g.days != null ? +g.days : 20, on: g && g.on != null ? +g.on : 60 }; S.goodErr = ''; },
      function (e) { S.good = { days: 20, on: 60 }; S.goodErr = needSql(e) ? 'migration-163 SQL 을 먼저 실행해 주세요(지금은 낸 날 20일 · 정시 60%로 걸러요)' : '기준을 읽지 못했어요(20일 · 60%) — ' + errText(e); });
  }
  function saveGood() {
    var g = S.goodIn || {}, d = Math.max(0, Math.min(250, Math.round(+(g.days != null ? g.days : goodDays()) || 0))), o = Math.max(0, Math.min(100, Math.round(+(g.on != null ? g.on : goodOn()) || 0)));
    return rpc('yearend_good_set', { p_days: d, p_on: o }).then(function (v) {
      S.good = { days: v && v.days != null ? +v.days : d, on: v && v.on != null ? +v.on : o }; S.goodIn = null; S.goodErr = ''; S.msg = '기록 좋은 학생 기준 — 낸 날 ' + S.good.days + '일 · 정시 ' + S.good.on + '% 이상으로 저장했어요'; paint();
    }, function (e) { S.msg = '저장하지 못했어요 — ' + (needSql(e) ? 'migration-163 SQL 을 먼저 실행해 주세요' : errText(e)); paint(); });
  }
  function tplHtml() {
    return '<div class="orp-body">' + tplListHtml() + smsTplHtml() + minHtml() + goodHtml() + skipHtml() + (S.msg ? '<p class="orp-msg" role="status">' + esc(S.msg) + '</p>' : '') + '</div>' +
      '<div class="modal__foot orp-foot"><button type="button" class="btn btn--sm" data-ye-view="form">◀ 보내기로</button><div class="spacer"></div><button type="button" class="btn" data-ye-close>닫기</button></div>';
  }
  function logHtml() {
    var body = S.logErr ? '<p class="orp-err">' + esc(S.logErr) + '</p>' : !S.log ? '<p class="muted-note">불러오는 중…</p>' : !S.log.length ? '<p class="muted-note">아직 보낸 기록이 없어요</p>'
      : '<ul class="orp-log">' + S.log.map(function (g) {
        var canRe = !g.test && g.channel === 'kt' && !g.resend_of && +g.ok > 0;     /* 20261215f — 다시 보낸 줄 · 신청 문자(광고) 줄은 단추 없음 */
        return '<li class="orp-log__i"><b>' + esc(hm(g.at)) + '</b> · ' + esc(g.by || '') + (g.test ? ' <span class="orp-tag">시험</span>' : '') + (g.resend_of ? ' <span class="orp-tag">다시 보냄</span>' : '') +
          (S.pickLog && (S.pickLog[g.batch] || []).length ? ' <span class="orp-tag is-warn">수강 중 직접 선택 ' + S.pickLog[g.batch].length + '명</span>' : '') +
          (canRe ? ' <button type="button" class="btn btn--sm btn--ghost ye-re" data-ye-resend="' + esc(g.batch) + '"' + (g.resent_today || S.busy ? ' disabled' : '') + '>' + (g.resent_today ? '오늘 다시 보냄' : '다시 보내기') + '</button>' : '') + '<br>' + g.year + '년 결산 · ' + esc(CH[g.channel] || g.channel) + ' · 학생 ' + g.people + '명(' + g.msgs + '통 — 학부모 ' + g.parent + ' · 학생 ' + g.student + ')<br>' +
          '<span class="orp-res">접수 ' + g.ok + ' · 실패 ' + g.fail + (g.wait ? ' · 보내는 중 ' + g.wait : '') + (g.resent_at ? ' · 마지막으로 다시 보낸 때 ' + esc(hm(g.resent_at)) : '') + '</span></li>';
      }).join('') + '</ul>';
    return '<div class="orp-body">' + body + (S.msg ? '<p class="orp-msg" role="status">' + esc(S.msg) + '</p>' : '') + '</div><div class="modal__foot orp-foot"><button type="button" class="btn btn--sm" data-ye-view="form">◀ 보내기로</button><div class="spacer"></div><button type="button" class="btn" data-ye-close>닫기</button></div>';
  }
  function paint() {
    if (!dlg) return;
    var sc = dlg.querySelector('.orp-body'), top = sc ? sc.scrollTop : 0;
    var title = S.view === 'log' ? '🧾 결산 보낸 기록' : S.view === 'tpl' ? '⚙ 결산 — 템플릿 코드 · 최소 낸 날 · 보내지 않을 사람' : '🏁 ' + S.year + '년 결산 알림톡 · 1월 신청 문자';
    dlg.innerHTML = '<div class="modal__head"><h2 class="modal__title" id="yeTitle">' + esc(title) + '</h2>' +
      (S.view === 'form' ? '<p class="modal__desc">자동으로 보내지 않아요 · ① 대상 찾기 → ② 링크 만들기 → ③ 결산 숫자 셈 → 시험 발송 → 확인 → 발송 · 밤 9시 ~ 아침 8시는 막음</p>' : '') + '</div>' +
      (S.view === 'log' ? logHtml() : S.view === 'tpl' ? tplHtml() : formHtml());
    var b = dlg.querySelector('.orp-body'); if (b) b.scrollTop = top;
  }

  /* ---------- 누르기 ---------- */
  function saveTpl(k) {
    var v = String(S.tplIn[k] != null ? S.tplIn[k] : (((S.cfg || {}).tpl || {})[k] || '')).trim();
    rpc('yearend_tpl_set', { p_key: k, p_code: v }).then(function () {
      var c = S.cfg || (S.cfg = {}); c.tplSet = c.tplSet || {}; c.tpl = c.tpl || {}; c.tplSet[k] = v !== ''; c.tpl[k] = v; delete S.tplIn[k];
      Object.keys(S.tested).forEach(function (t) { if (t.split('|')[2] === k) delete S.tested[t]; });     /* 코드가 바뀌면 그 경우는 시험을 다시 */
      S.msg = YS().KT_NAME[k] + ' — ' + (v ? '저장했어요' : '비웠어요(등록 전)'); repaintTpl();
    }, function (e) { S.msg = '저장하지 못했어요 — ' + (needSql(e) ? 'migration-153 SQL 을 먼저 실행해 주세요' : errText(e)); repaintTpl(); });
  }
  function repaintTpl() {
    if (dlg && dlg.open) paint();
    Array.prototype.forEach.call(document.querySelectorAll('[data-ye-tpls]'), function (el) { if (!(dlg && dlg.contains(el))) el.outerHTML = tplListHtml(); });
  }
  function saveSms() {
    var v = S.smsIn || {};
    rpc('yearend_sms_set', { p_apply: v.apply || '', p_deadline: v.deadline || '', p_optout: v.optout || '' }).then(function () {
      Object.keys(S.tested).forEach(function (t) { if (t.split('|')[1] === 'sms') delete S.tested[t]; });   /* 글이 바뀌면 문자 시험 다시 */
      S.msg = '신청 링크 · 마감일 · 080 을 저장했어요'; return loadCfg();
    }, function (e) { S.msg = '저장하지 못했어요 — ' + errText(e); paint(); });
  }
  function saveSkip() {
    var list = YS().skipParse(S.skipIn != null ? S.skipIn : (S.skip || []));
    return rpc('yearend_skip_set', { p_list: list }).then(function (d) {
      S.skip = YS().skipParse(d || []); S.skipIn = null; S.skipErr = ''; applySkip();
      S.msg = '보내지 않을 사람 ' + S.skip.length + '명을 저장했어요' + (S.scan ? ' — 대상에 바로 반영했어요' : ' — ① 대상 찾기 때 빼요');
      return S.scan ? lookup() : null;
    }).then(function () { defaultPick(); paint(); }, function (e) { S.msg = '저장하지 못했어요 — ' + (needSql(e) ? 'migration-154 SQL 을 먼저 실행해 주세요' : errText(e)); paint(); });
  }
  function onClick(e) {
    var t = e.target, b;
    if (t.closest('[data-ye-close]')) { hide(); return; }
    if (t.closest('[data-ye-scanfull]')) { scan('full'); return; }
    if (t.closest('[data-ye-scan]')) { scan(); return; }
    if (t.closest('[data-ye-link]')) { makeLinks(); return; }
    if (t.closest('[data-ye-count]')) { count(); return; }
    if (t.closest('[data-ye-applinkcopy]')) { appLinkCopy(); return; }
    if (t.closest('[data-ye-applink]')) { S.appLinkOpen = !S.appLinkOpen; paint(); return; }
    if (t.closest('[data-ye-sharere]')) { shareRe(); return; }
    if ((b = t.closest('[data-ye-ch]'))) { S.ch = b.getAttribute('data-ye-ch'); S.msg = ''; defaultPick(); S.pickNow = {}; paint(); return; }   /* 20261218g — 탭을 바꾸면 직접 선택은 비움(기본은 아무도 안 고름) */
    if ((b = t.closest('[data-ye-why]'))) { var w = b.getAttribute('data-ye-why'); S.showWhy = S.showWhy === w ? '' : w; paint(); return; }
    if ((b = t.closest('[data-ye-see]'))) { var id = b.getAttribute('data-ye-see'); S.open[id] = !S.open[id]; paint(); return; }
    if (t.closest('[data-ye-all]')) { defaultPick(); paint(); return; }
    if (t.closest('[data-ye-none]')) { S.pick = {}; S.pickNow = {}; paint(); return; }
    if (t.closest('[data-ye-nowopen]')) { S.nowOpen = !S.nowOpen; paint(); return; }
    if (t.closest('[data-ye-nowall]')) { nowCheckAll(); paint(); return; }
    if (t.closest('[data-ye-nownone]')) { S.pickNow = {}; paint(); return; }
    if (t.closest('[data-ye-goodsave]')) { saveGood(); return; }
    if (t.closest('[data-ye-test]')) { test(); return; }
    if (t.closest('[data-ye-go]')) { go(); return; }
    if ((b = t.closest('[data-ye-resend]'))) { resend(b.getAttribute('data-ye-resend')); return; }
    if (t.closest('[data-ye-smssave]')) { saveSms(); return; }
    if (t.closest('[data-ye-skipsave]')) { saveSkip(); return; }
    if (t.closest('[data-ye-minsave]')) { saveMin(); return; }
    if (t.closest('[data-ye-smstsave]')) { saveSmsTpl(false); return; }
    if (t.closest('[data-ye-smstreset]')) { saveSmsTpl(true); return; }
    if (t.closest('[data-ye-smsnsave]')) { saveSmsTpl(false, true); return; }     /* 20261218g — 수강 중 학생용 문구 */
    if (t.closest('[data-ye-smsnreset]')) { saveSmsTpl(true, true); return; }
    if ((b = t.closest('[data-ye-view]'))) {
      S.view = b.getAttribute('data-ye-view'); S.msg = '';
      if (S.view === 'log') loadLog().then(paint);
      paint(); return;
    }
  }
  function onChange(e) {
    var t = e.target;
    if (t.hasAttribute && t.hasAttribute('data-ye-pick')) { S.pick[t.getAttribute('data-ye-pick')] = t.checked; paint(); }
    if (t.hasAttribute && t.hasAttribute('data-ye-picknow')) { var nid = t.getAttribute('data-ye-picknow'); if (t.checked) S.pickNow[nid] = true; else delete S.pickNow[nid]; paint(); }
    if (t.hasAttribute && t.hasAttribute('data-ye-nowgood')) { S.nowGood = t.checked; paint(); }
  }
  function onInput(e) {
    var t = e.target;
    if (!t.hasAttribute) return;
    if (t.hasAttribute('data-ye-tin')) S.tplIn[t.getAttribute('data-ye-tin')] = t.value;
    if (t.hasAttribute('data-ye-skipin')) S.skipIn = t.value;
    if (t.hasAttribute('data-ye-minin')) S.minIn = t.value;
    if (t.hasAttribute('data-ye-goodd')) { S.goodIn = S.goodIn || {}; S.goodIn.days = t.value; }
    if (t.hasAttribute('data-ye-goodo')) { S.goodIn = S.goodIn || {}; S.goodIn.on = t.value; }
    if (t.hasAttribute('data-ye-nowq')) { S.nowQ = t.value; var nl = dlg && dlg.querySelector('[data-ye-nowlist]'); if (nl) nl.innerHTML = nowListHtml(); }     /* 검색 — 목록만 다시(입력 칸 그대로) */
    if (t.hasAttribute('data-ye-smst')) { S.smsTplIn = S.smsTplIn || {}; S.smsTplIn[t.getAttribute('data-ye-smst')] = t.value; }
    if (t.hasAttribute('data-ye-smsn')) { S.smsNowIn = S.smsNowIn || {}; S.smsNowIn[t.getAttribute('data-ye-smsn')] = t.value; }
    if (t.hasAttribute('data-ye-sms')) { S.smsIn = S.smsIn || {}; S.smsIn[t.getAttribute('data-ye-sms')] = t.value; }
  }
  /* 온라인 레포트 ⚙ 화면에 넣은 칸 — 그 창 안에서도 저장 · 입력 */
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('[data-ye-tsave]');
    if (b) { e.preventDefault(); saveTpl(b.getAttribute('data-ye-tsave')); }
  }, true);
  document.addEventListener('input', function (e) { if (e.target && e.target.hasAttribute && e.target.hasAttribute('data-ye-tin') && !(dlg && dlg.contains(e.target))) onInput(e); }, true);

  function hide() { if (!dlg) return; if (global.Layer && Layer.hide) Layer.hide(dlg); else if (dlg.close) dlg.close(); }
  function open() {
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.className = 'modal orp-modal ye-modal'; dlg.id = 'yeModal'; dlg.setAttribute('aria-labelledby', 'yeTitle');
      document.body.appendChild(dlg);
      dlg.addEventListener('click', onClick);
      dlg.addEventListener('change', onChange);
      dlg.addEventListener('input', onInput);
    }
    S.year = YS().yearOf(today()); S.view = 'form'; S.msg = '';
    paint();
    if (global.Layer && Layer.show) Layer.show(dlg);
    loadCfg(); loadSkip().then(paint); loadGood().then(paint); loadMin().then(function () { defaultPick(); paint(); }).then(loadScan);     /* 20261216a — 저장된 ① 결과 */
  }
  /* 온라인 탭 반 목록 맨 위 한 줄 — 11월 ~ 2월만(결산 · 1월 신청 철) */
  function lineHtml() {
    var m = +today().slice(5, 7);
    if (!(m >= 11 || m <= 2) || !YS()) return '';
    return '<div class="ye-line"><span class="ye-line__t">🏁 ' + YS().yearOf(today()) + '년 결산 알림톡 · 1월 신청 문자</span><button type="button" class="btn btn--sm" data-ye-open>열기</button></div>';
  }
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('[data-ye-open]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation(); open();
  }, true);

  global.YearEnd = { open: open, lineHtml: lineHtml, tplListHtml: tplListHtml, state: function () { return S; }, whyOf: whyOf, targets: targets, keysOf: keysOf, msgsOf: msgsOf,
    eligible: eligible, sendable: sendable, needFetch: needFetch, fetchRecs: fetchRecs, loadMin: loadMin, saveMin: saveMin, minDays: minDays, FETCH_PART: FETCH_PART, applySkip: applySkip, saveSkip: saveSkip, loadSkip: loadSkip, LINK_PART: LINK_PART, defaultPick: defaultPick, picked: picked, untested: untested, scan: scan, count: count, makeLinks: makeLinks, night: night, paint: paint, resend: resend, resendPlan: resendPlan, scan: scan, loadScan: loadScan, freshCheck: freshCheck, go: go, appLinkPairs: appLinkPairs, appLinkScript: appLinkScript, shareRe: shareRe, loadLog: loadLog, shareFix: shareFix,
    nowAll: nowAll, nowShown: nowShown, nowPicked: nowPicked, nowCheckAll: nowCheckAll, nowBoxHtml: nowBoxHtml, good: good, onPct: onPct, rateRow: rateRow, loadGood: loadGood, saveGood: saveGood, isNow: isNow,
    test: test, textOf: textOf, smsTplFor: smsTplFor, saveSmsTpl: saveSmsTpl };   /* 20261218g — 시험용 */
})(window);
