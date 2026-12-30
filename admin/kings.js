/* ============================================================
   kings.js — 「이번 주 오답정리왕 · 지문 장악왕 후보」 (코치룸 「오늘」 반 카드 · 20261110i · migration-099 · 함수 king-pick)

   반 카드 안 접는 칸 「👑 이번 주 오답정리왕 · 지문 장악왕」 — 그 반 가장 최근 수업일(수업 전 예고와 같은 기간) 한 주
     종류마다 1~3위: 이름 · 점수(0~100) · 근거 한 줄 · 사진 미리보기(앱 사진 주소 그대로 · 복사하지 않음) · [확정]
     확정되면 「확정: 이름 (누가 · 자동이면 자동)」 · [다른 학생으로](그 반 학생 고르기) · [확정 풀기]
     사진이 없던 종류는 「사진이 없어 자동 후보가 없어요 — 학생을 골라 주세요」(사람이 고름)
     [후보 다시 계산] — king-pick 에 그 반 · 수업일만 (AI 비용 · 확정은 그대로)
   설정(원장만) — 「n시간 안에 안 누르면 1위 자동 확정」 0 = 끔(기본) · 자동 계산 켜기 / 끄기
   점수 · 근거 · 사진은 코치룸에서만 — 학생 화면에는 확정된 배지(📝 · 🔍)만 · 문자 · 알림톡 없음
   099 전이면 칸이 없다
   20261218j(migration-173) — 온라인 월별 마라톤 반은 「오늘」 맨 위 「🏆 이번 주 우수자 보고서」(reportHtml · 아래) · 반 카드 칸에는 안 나옴
   ============================================================ */
(function () {
  'use strict';

  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  /* 학생 이름 한 곳 (20261231d) — profile.js(Profile.nameHtml · 얼굴 · 내 정보)가 있으면 그것 · 못 불러왔으면 이름 글자만(「왕」 카드가 멈추지 않게) */
  function nameHtml(o) { o = o || {}; return window.Profile && Profile.nameHtml ? Profile.nameHtml(o) : esc(o.name || '(학생)'); }
  function sb() { return window.SB && SB.client; }
  function toast(m, k) { if (window.UI) UI.toast(m, k); }
  function md(iso) { return iso ? (+String(iso).slice(5, 7)) + '/' + (+String(iso).slice(8, 10)) : ''; }
  var KIND = { wrong: ['📝', '오답정리왕'], text: ['🔍', '지문 장악왕'] };
  var st = { sql: null, rows: [], cfg: { on: true, auto_hours: 0 }, owner: false, open: {}, other: {}, busy: {} };

  function load() {
    if (!sb()) return Promise.resolve();
    return Promise.resolve(sb().rpc('king_list', { p_days: 21 })).then(function (r) {
      if (r.error || !r.data) { st.sql = false; paint(); return; }
      st.sql = true; st.rows = r.data.rows || []; st.cfg = r.data.cfg || st.cfg; st.owner = !!r.data.owner; st.tpl = r.data.sms_tpl || '';
      /* 20261219e(migration-178) — 자동 발송 설정 · 보낸 기록 · 없으면(178 전) 예전처럼 수동 */
      return Promise.all([Promise.resolve(sb().rpc('king_send_cfg_get')).then(function (x) { return x && !x.error ? x.data : null; }, function () { return null; }),
                          Promise.resolve(sb().rpc('king_send_list', { p_days: 21 })).then(function (x) { return x && !x.error ? x.data : null; }, function () { return null; }),
                          /* 20261224e(migration-206) — 반마다 조교 검수 · 시험 문자 · 자동 발송 예정 · 보류(206 전이면 null) */
                          Promise.resolve(sb().rpc('king_flow_list', { p_days: 21 })).then(function (x) { return x && !x.error && Array.isArray(x.data) ? x.data : null; }, function () { return null; })]).then(function (a) {
        st.scfg = a[0] || null; st.sends = {}; st.flows = null;
        if (a[2]) { st.flows = {}; a[2].forEach(function (f) { st.flows[String(f.sat).slice(0, 10) + '|' + f.class] = f; }); }
        (a[1] || []).forEach(function (x) { (st.sends[String(x.week)] = st.sends[String(x.week)] || {})[x.target] = x; });
        paint();
        autoCards();
      });
    }, function () { st.sql = false; paint(); });
  }
  /* 그 반 가장 최근 수업일의 두 줄 — 이번 주 우수자 보고서 줄(report · 173)은 「오늘」 맨 위 보고서에서만 */
  function weekOf(cls) {
    var rows = st.rows.filter(function (r) { return r.class === cls && !r.report && (r.kind === 'wrong' || r.kind === 'text'); });
    if (!rows.length) return null;
    var L = rows[0].lesson;
    return { lesson: L, from: rows[0].from, to: rows[0].to, rows: rows.filter(function (r) { return r.lesson === L; }) };
  }
  function students(cls) { return (window.UI && UI.activeStudents ? UI.activeStudents() : []).filter(function (s) { return (s.className || '') === cls; }); }
  function kindHtml(r, cls) {
    var K = KIND[r.kind] || ['', r.kind], h = '<div class="kg-k" data-kg-row="' + r.id + '"><p class="kg-k__t"><span aria-hidden="true">' + K[0] + '</span> <b>' + K[1] + '</b>';
    if (r.status === 'picked') h += ' <span class="kg-done">확정: <b>' + esc(r.picked_name || '') + '</b> <small>(' + esc(r.auto ? r.picked_by || '자동' : r.picked_by || '') + ')</small></span>';
    h += '</p>';
    if (r.cands && r.cands.length) h += '<ol class="kg-list">' + r.cands.map(function (c, i) {
      var on = r.status === 'picked' && r.picked === c.sid;
      return '<li class="kg-c' + (on ? ' is-on' : '') + '">' +
        (c.img ? '<a class="kg-img" href="' + esc(c.img) + '" target="_blank" rel="noopener" aria-label="' + esc((c.name || '') + ' 사진 크게 보기') + '"><img src="' + esc(c.img) + '" alt="" loading="lazy" referrerpolicy="no-referrer"></a>' : '<span class="kg-img kg-img--none" aria-hidden="true">—</span>') +
        '<span class="kg-c__m"><span class="kg-c__n"><span class="num">' + (i + 1) + '위</span> ' + (window.Profile && c.sid ? Profile.avatar({ id: c.sid, name: c.name }, 's') : '') + '<b>' + esc(c.name || '(학생)') + '</b> <span class="kg-score num">' + (+c.score || 0) + '점</span></span>' +
        (c.why ? '<span class="kg-why">' + esc(c.why) + '</span>' : '') + '</span>' +
        (on ? '' : '<button type="button" class="btn btn--sm kg-pick" data-kg-pick="' + r.id + '" data-kg-sid="' + esc(c.sid) + '">확정</button>') +
      '</li>';
    }).join('') + '</ol>';
    else h += '<p class="muted-note kg-none">사진이 없어 자동 후보가 없어요 — 학생을 골라 주세요</p>';
    var key = String(r.id), list = students(cls);
    h += '<div class="kg-acts">' +
      (st.other[key] ? '<select class="input kg-sel" data-kg-sel="' + r.id + '" aria-label="' + esc(K[1] + ' 학생 고르기') + '"><option value="">학생 고르기</option>' +
        list.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>'; }).join('') + '</select>'
        : '<button type="button" class="btn btn--sm btn--ghost" data-kg-other="' + r.id + '">다른 학생으로</button>') +
      (r.status === 'picked' ? '<button type="button" class="btn btn--sm btn--ghost" data-kg-unpick="' + r.id + '">확정 풀기</button>' : '') +
    '</div></div>';
    return h;
  }
  function bodyHtml(cls) {
    var w = weekOf(cls);
    var calc = '<button type="button" class="btn btn--sm kg-calc" data-kg-calc="' + esc(cls) + '"' + (w ? ' data-kg-lesson="' + esc(w.lesson) + '"' : ' disabled title="이번 주 후보가 생긴 뒤에 할 수 있어요"') + (st.busy[cls] ? ' disabled' : '') + '>' + (st.busy[cls] ? '계산 중…' : '후보 다시 계산') + '</button>';
    var cfg = st.owner ? '<div class="kg-cfg"><label>자동 확정 <input class="input kg-hours num" type="number" min="0" max="72" step="1" value="' + (+st.cfg.auto_hours || 0) + '" data-kg-hours aria-label="몇 시간 안에 안 누르면 1위 자동 확정"> 시간 (0 = 끔 · 사람이 확정)</label>' +
      '<label><input type="checkbox" data-kg-on' + (st.cfg.on !== false ? ' checked' : '') + '> 매주 후보 자동 계산</label></div>' : '';
    var onl = !!(window.OnlineClass && OnlineClass.isOnline(cls));   /* 온라인 반 — 월 ~ 일 한 주 · 일요일 밤 자동 (migration-118 · 20261117c) */
    if (!w) return '<p class="muted-note">' + (onl ? '아직 이번 주 후보가 없어요 — 일요일 밤이 지나면 지난주(월 ~ 일) 후보가 생겨요' : '아직 이번 주 후보가 없어요 — 수업 전 예고가 계산되면 15분 안에 생겨요') + '</p>' + calc + cfg;
    var order = ['wrong', 'text'];
    return '<p class="kg-period muted-note num">' + esc(onl ? md(w.from) + '~' + md(w.to) + ' 한 주(월 ~ 일)' : md(w.lesson) + ' 수업 전 주 (' + md(w.from) + '~' + md(w.to) + ')') + ' · 사진을 AI 가 보고 매긴 점수 · 학생 화면엔 확정된 배지만</p>' +
      order.map(function (k) { var r = w.rows.find(function (x) { return x.kind === k; }); return r ? kindHtml(r, cls) : ''; }).join('') + calc + cfg;
  }
  function classHtml(cls) {
    if (!st.sql) return '<div class="kg-host" data-kg-cls="' + esc(cls) + '" hidden></div>';
    var w = weekOf(cls), pend = w ? w.rows.filter(function (r) { return r.status === 'open'; }).length : 0;
    var sum = w ? w.rows.map(function (r) { var K = KIND[r.kind] || ['', '']; return K[0] + ' ' + (r.status === 'picked' ? esc(r.picked_name || '') : r.status === 'open' ? '후보 ' + r.cands.length + '명' : '없음'); }).join(' · ') : '아직 없음';
    return '<details class="kg-host" data-kg-cls="' + esc(cls) + '"' + (st.open[cls] ? ' open' : '') + '><summary class="kg-s">👑 이번 주 오답정리왕 · 지문 장악왕 <span class="kg-s__n num">' + sum + '</span>' + (pend ? ' <span class="kg-need">확정 필요</span>' : '') + '</summary>' +
      '<div class="kg-b">' + bodyHtml(cls) + '</div></details>';
  }
  function paint(cls) {
    Array.prototype.forEach.call(document.querySelectorAll('[data-kg-cls]'), function (h) {
      var c = h.getAttribute('data-kg-cls');
      if (!cls || c === cls) h.outerHTML = classHtml(c);
    });
    var kr = document.getElementById('krHost');
    if (kr) kr.outerHTML = reportHtml(rp.tab);
    /* 20261222j — PDF 쪽 미리보기 빈 칸 채우기 · 그 주 PDF 상태 */
    if (kr) { setTimeout(fillPages, 0); if (st.sql) { pdfLoad(reportWeek()); chLoad(reportWeek()); redoLoad(reportWeek()); costLoad(reportWeek()); } }
    Array.prototype.forEach.call(document.querySelectorAll('[data-kr-badge]'), function (b) { b.innerHTML = badgeHtml(b.getAttribute('data-kr-badge') || ''); });   /* 「오늘」 탭 배지 — 그 탭 반만 (20261219b · 20261228l) */
  }
  /* 승인 남은 보고서 줄 수(초안 · 이번 주 없음 후보) — 「오늘」 온라인 탭 이름 옆 「🏆 n」 · 0 이면 없음 (20261219b) */
  /* 20261228l — 「오늘」 현강 · 온라인 탭에 맞춰 나눔(화면만 · 서버 · 판정 · 승인 데이터는 그대로) — tab 'class' 현강 · 'online' 온라인 · 빈 값이면 전체 */
  function tabOfCls(cls) { return isHy(cls) ? 'class' : 'online'; }
  function weekFor(tab) {
    var w = st.sql ? reportWeek() : null;
    if (!w || (tab !== 'class' && tab !== 'online')) return w;
    var cs = w.classes.filter(function (c) { return tabOfCls(c.cls) === tab; }), keep = {};
    cs.forEach(function (c) { keep[c.cls] = 1; });
    return { lesson: w.lesson, from: w.from, to: w.to, classes: cs, rows: w.rows.filter(function (r) { return keep[r.class]; }), all: w };
  }
  function pending(tab) { var w = weekFor(tab); return w ? w.rows.filter(function (r) { return r.status === 'open' || r.status === 'none'; }).length : 0; }
  function badgeHtml(tab) { var n = pending(tab); return n ? ' <span class="td-kr-badge num" title="이번 주 우수자 보고서 — 승인 남은 ' + n + '줄">🏆 ' + n + '</span>' : ''; }

  /* ============================================================
     이번 주 우수자 보고서 (20261218j · migration-173 · king-pick runReport) — 「오늘」 온라인 탭 맨 위 (20261219b — 현강 탭에서는 안 보임 · 탭 이름 옆 🏆 배지는 늘)
     온라인 월별 마라톤 반 · 그 주 월 ~ 금 · 토요일 0시 자동 초안 — 반마다 오답정리왕 1 · 지문장악왕 1 + 예비 2명씩
     [승인] [바꾸기](예비 또는 반 학생) [이번 주 없음] — 조교 · 원장 모두 · 승인 전엔 학생에게 아무것도 안 나감
     ============================================================ */
  var RK = { wrong: ['📝', '오답정리왕'], text: ['🔍', '지문장악왕'] };
  var rp = { swap: {}, open: null, kids: {}, kidsBusy: {}, ext: {}, altAll: {} };
  /* 가장 최근 보고서 토요일 · 반마다 두 줄 */
  function reportWeek() {
    var rows = st.rows.filter(function (r) { return r.report && (r.kind === 'wrong' || r.kind === 'text'); });
    if (!rows.length) return null;
    var L = rows.map(function (r) { return String(r.lesson); }).sort().pop();
    rows = rows.filter(function (r) { return String(r.lesson) === L; });
    var by = {}, list = [];
    rows.forEach(function (r) { if (!by[r.class]) { by[r.class] = { cls: r.class, rows: {} }; list.push(by[r.class]); } by[r.class].rows[r.kind] = r; });
    list.sort(function (a, b) { return a.cls.localeCompare(b.cls, 'ko'); });
    return { lesson: L, from: rows[0].from, to: rows[0].to, classes: list, rows: rows };
  }
  /* 20261223b(migration-201) — 근거 찾기: 승인 고정본(pick_ev) → 그 주 전체 근거(ev · 판정한 학생 전부) → 후보 · 예비 · 사진 있는 것 먼저
     예전에는 후보 1명 · 예비 2명에만 사진 · 점수가 있어서 그 밖의 학생을 승인하면 사진 「—」 · 0점이 됐음 */
  function photoOk(c) { return !!(c && ((Array.isArray(c.fids) && c.fids.length) || (Array.isArray(c.pgs) && c.pgs.length) || (c.fid && c.img))); }
  function candOf(r, sid) {
    if (!r || !sid) return null;
    var L = [];
    if (r.pick_ev && r.pick_ev.sid === sid && r.status === 'picked' && r.picked === sid) L.push(r.pick_ev);
    var e = (r.ev || []).find(function (c) { return c.sid === sid; }); if (e) L.push(e);
    var c = (r.cands || []).concat(r.spares || []).find(function (c) { return c.sid === sid; }); if (c) L.push(c);
    return L.find(photoOk) || L[0] || null;
  }
  /* 승인 줄 — 사진 있음(카드 · 축하 문자 · 기프티콘을 보낼 수 있음) · 없으면 발송 보류 */
  /* 20261224a(migration-202) — 다시 판정 뒤 사람이 [다시 확인 완료]를 누르기 전(recheck)도 발송 보류
     20261224e(migration-206) — 매주 모든 칸 [조교 검수 완료] 필수(review_at) · 206 전이면 예전 recheck */
  function hasReview(r) { return !!(r && r.x && 'review_at' in r.x); }
  function reviewed(r) { return hasReview(r) ? !!r.x.review_at : !(r && r.recheck); }
  function sendable(r) { return !!(r && r.status === 'picked' && r.picked && reviewed(r) && photoOk(candOf(r, r.picked))); }
  var NOPHOTO = '📷 사진 없음 — 발송 보류', RECHECK = '⏸ 조교 검수 전 — 발송 보류';
  function holdWhy(r) { return r && !reviewed(r) ? RECHECK : NOPHOTO; }
  /* 20261224a — 페이지 종류(v5) A 지문 장악 · B 오답정리 · C 풀이만 · D 빈 페이지 · 판별 불가 · 근거 페이지 이름 「12/18 사진 2」 */
  var KN = { text: 'A 지문 장악', wrong: 'B 오답정리', solve: 'C 풀이만', blank: 'D 빈 페이지', unread: 'D 판별 불가', fail: '판정 실패(다시 봄)' };      /* unread — 20261224c 글씨는 있는데 못 읽음(더 크게 다시 봄) */      /* fail — 20261224b AI 답에 없던 페이지 */
  function kcTxt(c) { var k = c && c.kc; return k ? 'A ' + (+k.a || 0) + ' · B ' + (+k.b || 0) + ' · C ' + (+k.c || 0) + ' · D 빈 ' + (+k.d || 0) + ((+k.u || 0) ? ' · D 판별 불가 ' + (+k.u) : '') + ((+k.f || 0) ? ' · 판정 실패 ' + (+k.f) : '') : ''; }
  function evdHtml(c) { return c && c.evd ? '<span class="kr-evd">근거: ' + esc(c.evd) + '</span>' : ''; }
  function evPage(c, kind) {
    var L = (c && Array.isArray(c.pages) ? c.pages : []).filter(function (p) { return p && p.k === kind; });
    return L.find(function (p) { return p.f && String(p.f) === String(c.fid); }) || L.sort(function (a, b) { return (+b.s || 0) - (+a.s || 0); })[0] || null;
  }
  function awardTxt(a) { return a && a.times ? '수상 ' + a.times + '회 · 마지막 ' + md(a.last) : '첫 수상'; }
  /* ---------- 20261219c(migration-176) — 선정 이유 외부용(발표 글 · 카드 · 축하 문자) · 내부 근거(코치룸만) ---------- */
  var MODE = { content: ['🔎', '내용 확인'], shape: ['🖼', '형태만 확인(불확실)'], score: ['📊', '사진 없음 · 점수만'], fail: ['⚠', '사진 계산 실패'], blank: ['⬜', '빈 페이지'] };
  /* 20261222f(migration-191) — 그 상 종류 사진 확인 여부 · 승인된 줄은 다시 판정 결과(r.x.conf)가 먼저 */
  var NOCONF = { text: '지문 장악 페이지 확인 안 됨', wrong: '오답정리 확인 안 됨' };
  function confOf(c, r) {
    var x = r && r.x && r.x.conf && c && c.sid ? r.x.conf[c.sid] : null;
    return (x && x[r.kind]) || (c && c.conf) || '';
  }
  function confWarn(c, r) {
    var v = confOf(c, r);
    if (!v || v === 'yes') return '';
    var why = v === 'shape' ? ' — 형태만 확인(불확실)' : v === 'blank' ? ' — 빈 페이지' : v === 'unseen' ? ' — 사진을 아직 안 봄' : '';
    return '<p class="kr-warn" role="note">⚠ ' + NOCONF[r.kind] + why + '</p>';
  }
  function nameOf(sid) {
    var n = '';
    st.rows.some(function (r) { return (r.cands || []).concat(r.spares || [], r.ev || []).some(function (c) { if (c.sid === sid && c.name) { n = c.name; return true; } return false; }) || (r.picked === sid && r.picked_name && (n = r.picked_name)); });
    if (!n && window.UI && UI.activeStudents) (UI.activeStudents() || []).some(function (x) { if (x.id === sid) { n = x.name; return true; } return false; });
    return n || '(학생)';
  }
  /* 20261219i — 학생 · 학부모에게 나가는 글: 기준 문장 · 선정 과정 말 금지(들어 있으면 기준에 맞춘 칭찬으로) */
  var STD = {
    wrong: '오답정리왕의 기준은 「나의 생각」과 「해설지의 생각」을 나란히 비교해, 다음에 어떻게 읽고 판단할지 기준을 세우는 것입니다.',
    text: '지문장악왕의 기준은 문단(장면)마다 핵심을 잡아, 지문이 어떤 구조로 전개됐는지 한눈에 보이게 정리하는 것입니다.'
  };
  var CHEER = { text: '🎉 지문을 끝까지 장악한 정리, 정말 축하합니다!', wrong: '🎉 끝까지 파고든 오답정리, 정말 축하합니다!' };
  var BANNED = /빼곡|점수|정시|제때|제출 ?일수|순위|AI|사진 ?계산|형태만 확인|와일드카드/;
  var SAFE = { wrong: '모든 단계를 끝까지 채운 정성스러운 오답정리입니다.', text: '문단마다 핵심을 놓치지 않고 정리한 지문 장악입니다.' };
  function reasonOf(r, sid) {
    var e = (r && r.ext) || {}, c = candOf(r, sid), t = String(e[sid] || (c && c.ext) || '').replace(/\s+/g, ' ').trim();
    return t && !BANNED.test(t) ? t : (r && SAFE[r.kind]) || '';
  }
  function extLocked(r) { return !!(r && ((r.sms_n || 0) > 0 || r.sms_at)); }
  function extHtml(r, sid) {
    var key = r.id + ':' + sid, t = reasonOf(r, sid), lock = extLocked(r);
    if (rp.ext[key] && !lock) return '<div class="kr-ext"><label class="kr-ext__t" for="krExt' + r.id + '">외부용 이유 <span class="muted-note">학생 · 학부모가 봐요 · 존댓말 1~2문장 · 200자</span></label>' +
      '<textarea class="input kr-ext__ta" id="krExt' + r.id + '" rows="3" maxlength="200" data-kr-extta="' + esc(key) + '">' + esc(t) + '</textarea>' +
      '<div class="kg-acts"><button type="button" class="btn btn--sm btn--primary" data-kr-extsave="' + r.id + '" data-kr-sid="' + esc(sid) + '">저장</button><button type="button" class="btn btn--sm btn--ghost" data-kr-extedit="' + r.id + '" data-kr-sid="' + esc(sid) + '">취소</button></div></div>';
    return '<p class="kr-ext"><span class="kr-ext__t">외부용 이유</span> ' + (t ? esc(t) : '<span class="muted-note">아직 없음</span>') +
      (lock ? ' <span class="muted-note">(축하 문자를 보내 고칠 수 없어요)</span>' : ' <button type="button" class="btn btn--sm btn--ghost kr-ext__b" data-kr-extedit="' + r.id + '" data-kr-sid="' + esc(sid) + '">고치기</button>') + '</p>';
  }
  function intHtml(c, r) {
    var I = c.int || {}, K = RK[r.kind] || ['', ''];
    if (!I.rank) return '';
    var sk = (I.skip || []).map(function (z) { return '<li>' + z.rank + '위 ' + nameHtml({ id: z.sid, name: nameOf(z.sid) }) + ' — ' + esc(z.why || '') + '</li>'; }).join('');
    var h = (I.hist || []).map(function (a) { return (RK[a.k] || ['', ''])[0] + ' ' + (RK[a.k] || ['', ''])[1] + ' ' + md(a.d); }).join(' · ');
    var nx = +I.next || 0;
    return '<details class="kr-int"><summary>내부 근거 ▾</summary><div class="kr-int__b">' +
      '<p>이번 주 점수 순위 <b class="num">' + I.rank + '위</b> / ' + (I.of || 0) + '명' + (I.note ? ' · AI 메모: ' + esc(I.note) : '') + '</p>' +
      (I.sub != null ? '<p>제출 <b class="num">' + (+I.sub || 0) + '/5일</b>' + (I.wild ? ' · 🃏 와일드카드(제출 일수와 상관없이 대표 한 장이 뛰어나 사진을 봄)' : '') + '</p>' : '') +
      (I.rep && I.rep.day ? '<p>대표 한 장(' + md(I.rep.day) + ' · 앱 오답정리 ' + (+I.rep.wa || 0) + '점)으로 선정' + (I.rep.photo ? '' : ' — 그 날 사진이 없어 다른 날 사진') + '</p>' : '') +
      (I.aiWhy ? '<p class="kg-need">⚠ 사진 판단 실패 이유: ' + esc(I.aiWhy) + '</p>' : '') +
      (I.aiRaw ? '<p class="kr-int__raw">AI 답 앞부분: <code>' + esc(I.aiRaw) + '</code></p>' : '') +
      (sk ? '<p>이 학생보다 위였는데 뽑히지 않은 학생</p><ul>' + sk + '</ul>' : '<p>이 학생보다 위인 학생 없음</p>') +
      '<p>수상 이력: ' + (h || '첫 수상') + ' · 이번이 ' + K[1] + ' <b class="num">' + (I.nth || 1) + '번째</b></p>' +
      '<p>다음 차례 예상: ' + (nx ? '이 상을 아직 못 받은 학생(이번 주 제출) ' + nx + '명이 먼저 받은 뒤 다시 차례 → 빨라야 약 ' + (nx + 1) + '주 뒤' : '이번 주 낸 학생이 모두 한 번씩 받았어요 — 가장 오래전 수상자 순') + '</p>' +
      '</div></details>';
  }
  function chipsHtml(c) {
    var M = MODE[c.mode] || (c.int ? MODE.score : null), I = c.int || {};
    if (c.mode === 'score' && I.photos) M = ['📊', '점수만(사진 안 봄)'];
    return (M ? '<span class="kr-mode kr-mode--' + esc(c.mode || 'score') + '">' + M[0] + ' ' + M[1] + '</span>' : '') +
      (c.mode !== 'fail' && (c.flags || []).indexOf('사진 계산 실패') >= 0 ? '<span class="kr-mode kr-mode--fail">⚠ 사진 계산 실패</span>' : '') +
      (I.wild ? '<span class="kr-mode kr-mode--wild">🃏 와일드카드</span>' : '') +
      (I.big ? '<span class="kr-mode kr-mode--big" title="1차(미리보기)로 앞 5명에 들어 큰 사진(긴 변 1280px)으로 다시 판정했어요">🔍 큰 사진 판정</span>' : '') +
      (c.pdf ? '<span class="kr-mode kr-mode--pdf" title="이번 주 PDF 로 낸 과제가 있어요 — 서버가 PDF 를 그대로 AI 에 넣어 사진과 같은 기준으로 봐요">📄 PDF 제출</span>' : '') +
      (I.rank ? '<span class="kr-rank num">' + I.rank + '위 / ' + (I.of || 0) + '명</span>' : '');
  }
  /* ---------- 20261222j(migration-195) — PDF 쪽 미리보기 · PDF 쪽 만들기 ----------
     후보의 pgs(판정한 PDF 쪽 줄 id · 4개까지) → 함수 sub-view {action:"pages"} 로 서명 주소(10분) · 화면을 그릴 때마다 빈 칸만 채움 */
  var PGC = {};      /* id → { url, pg, pages, at } */
  function pgsOf(c) { return c && Array.isArray(c.pgs) ? c.pgs.slice(0, 4) : []; }
  /* 20261223a(migration-200) — 판정에 쓴 PDF 쪽(쪽 그림이 없어도) → 앱 PDF 그 쪽 링크(marathonstudy.com 만) */
  function pdfpOf(c) { return c && Array.isArray(c.pdfp) ? c.pdfp.filter(function (p) { return p && /^https:\/\/(www\.)?marathonstudy\.com\//.test(String(p.u || '')) && +p.pg >= 1; }).slice(0, 4) : []; }
  function pdfpHtml(c) {
    var L = pdfpOf(c), I = c.int || {}, d = I.pdfd;
    if (!L.length && !d && !I.pdfWhy) return '';
    return '<span class="kr-pdfp">' + (L.length ? '판정에 쓴 PDF 쪽 ' + L.map(function (p) { return '<a href="' + esc(p.u + '#page=' + p.pg) + '" target="_blank" rel="noopener" class="num">' + (+p.pg) + '쪽 ↗</a>'; }).join(' ') : '') +
      (d && +d.n ? ' <span class="muted-note num">(PDF ' + d.n + '개 · ' + (+d.sent || 0) + '쪽' + (d.cut ? ' · 전체 ' + d.all + '쪽 중 앞쪽만' : '') + ')</span>' : '') +
      (I.pdfWhy ? ' <span class="kg-need">⚠ PDF ' + esc(I.pdfWhy) + ' — 다음 계산 때 다시</span>' : '') + '</span>';
  }
  function pgSlot(id, cls, label) {
    var x = PGC[String(id)], ok = x && x.url && Date.now() - x.at < 9 * 60000;
    return ok ? '<a class="' + cls + ' kr-pg" href="' + esc(x.url) + '" target="_blank" rel="noopener" data-kr-pgid="' + esc(id) + '" data-kr-pgok="1" aria-label="' + esc(label + ' ' + x.pg + '쪽') + '"><img src="' + esc(x.url) + '" alt="" loading="lazy"></a>'
      : '<span class="' + cls + ' kr-pg kr-pg--wait" data-kr-pgid="' + esc(id) + '" aria-label="' + esc(label) + '">📄</span>';
  }
  function pgsHtml(c) {
    var ids = pgsOf(c);
    if (!ids.length) return '';
    return '<span class="kr-pgs" aria-label="PDF 쪽 미리보기">' + ids.map(function (id) {
      var x = PGC[String(id)];
      return '<span class="kr-pgs__i">' + pgSlot(id, 'kr-pgs__a', 'PDF 쪽') + '<small class="num">' + (x && x.pg ? x.pg + '쪽' + (x.pages ? '/' + x.pages : '') : '') + '</small></span>';
    }).join('') + '</span>';
  }
  var pgBusy = false;
  function fillPages() {
    var fns = sb() && sb().functions;
    if (!fns || pgBusy) return;
    var need = [];
    Array.prototype.forEach.call(document.querySelectorAll('[data-kr-pgid]:not([data-kr-pgok])'), function (el) {
      var id = el.getAttribute('data-kr-pgid'), x = PGC[id];
      if ((!x || Date.now() - x.at >= 9 * 60000) && need.indexOf(id) < 0 && !(x && x.miss)) need.push(id);
    });
    if (!need.length) return;
    pgBusy = true;
    var parts = []; for (var i = 0; i < need.length && i < 40; i += 8) parts.push(need.slice(i, i + 8));
    parts.reduce(function (p, ids) {
      return p.then(function () {
        return Promise.resolve(fns.invoke('sub-view', { body: { action: 'pages', ids: ids.map(Number) } })).then(function (x) {
          var got = (x && x.data && x.data.pages) || [], at = Date.now();
          ids.forEach(function (id) { var g = got.find(function (y) { return String(y.id) === id; }); PGC[id] = g && g.url ? { url: g.url, pg: g.pg, pages: g.pages, at: at } : { miss: true, at: at }; });
        }, function () { ids.forEach(function (id) { PGC[id] = { miss: true, at: Date.now() }; }); });
      });
    }, Promise.resolve()).then(function () { pgBusy = false; paint(); }, function () { pgBusy = false; });
  }
  /* 그 주 PDF 상태(쪽 만듦 · 아직 · 실패) — 보고서 주가 바뀌면 다시 셈
     20261222m(migration-198) — 진행 상황 n/전체 · 하는 중 · 실패 n개(이유별) · 평균 걸린 초(sub_pdf_stat · 198 전이면 sub_pdf_left) */
  var pdfSt = { key: '', v: null, busy: false, msg: '', err: false, run: null };
  var PDF_WHY = { fetch: '받기 실패', open: '열기 실패(깨짐 · 암호)', put: '쪽 저장 실패', timeout: '시간 초과', unknown: '이유 모름' };
  function pdfLoad(w, again) {
    if (!w || (!again && pdfSt.key === w.lesson) || !sb()) return;
    pdfSt.key = w.lesson;
    var a = { p_from: String(w.from).slice(0, 10), p_to: String(w.to).slice(0, 10) };
    Promise.resolve(sb().rpc('sub_pdf_stat', a)).then(function (r) {
      if (r && !r.error && r.data) { pdfSt.v = r.data; paint(); return; }
      return Promise.resolve(sb().rpc('sub_pdf_left', a)).then(function (q) {
        var v = q && !q.error ? q.data : null;
        pdfSt.v = v ? { total: (+v.left || 0) + (+v.done || 0) + (+v.fail || 0), done: +v.done || 0, left: (+v.left || 0) + (+v.fail || 0), fail: +v.fail || 0, pages: +v.pages || 0, why: {} } : null;
        paint();
      });
    }, function () {});
  }
  function whyText(why) {
    return Object.keys(why || {}).filter(function (k) { return +why[k] > 0; }).map(function (k) { return (PDF_WHY[k] || k) + ' ' + why[k]; }).join(' · ');
  }
  /* 20261223a(migration-200) — PDF 는 서버(king-pick)가 앱에서 받아 문서 그대로 AI 판정 · 쪽 그림(브라우저 pdf.js)은 화면용 선택 기능
     [PDF 포함 다시 판정](원장) → 서버 차례 king_redo(2분마다 한 반 · 창을 닫아도 계속 · 승인된 줄 그대로) · 진행은 king_redo_stat · 비용은 king_cost_week */
  var redoSt = { key: '', v: null, busy: false, msg: '', err: false, timer: 0 };
  function redoLoad(w, again) {
    if (!w || (!again && redoSt.key === w.lesson) || !sb()) return;
    redoSt.key = w.lesson;
    Promise.resolve(sb().rpc('king_redo_stat', { p_sat: String(w.lesson).slice(0, 10) })).then(function (r) {
      var was = redoOn();
      redoSt.v = r && !r.error && Array.isArray(r.data) ? r.data : null;
      clearTimeout(redoSt.timer);
      if (redoOn()) redoSt.timer = setTimeout(function () { var x = reportWeek(); if (x) { redoLoad(x, true); costLoad(x, true); } }, 20000);
      else if (was) { redoSt.msg = '다시 판정이 끝났어요(승인된 줄은 그대로 · 맞지 않으면 ⚠)'; redoSt.err = false; load(); return; }
      paint();
    }, function () {});
  }
  function redoOn() { return (redoSt.v || []).some(function (x) { return !x.done && !x.stop; }); }
  var costSt = { key: '', v: null };
  function costLoad(w, again) {
    if (!w || (!again && costSt.key === w.lesson) || !sb()) return;
    costSt.key = w.lesson;
    Promise.resolve(sb().rpc('king_cost_week', { p_sat: String(w.lesson).slice(0, 10) })).then(function (r) { costSt.v = r && !r.error && r.data ? r.data : null; paint(); }, function () {});
  }
  function usd(v) { return v == null ? '–' : '$' + (+v < 0.01 ? (+v).toFixed(4) : (+v).toFixed(3)); }
  function redoLine() {
    var L = redoSt.v || [];
    if (!L.length) return '';
    var done = L.filter(function (x) { return x.done; }).length, stop = L.filter(function (x) { return x.stop; }).length;
    var left = L.reduce(function (s, x) { return s + (!x.done && typeof x.left === 'number' ? x.left : 0); }, 0);
    var busy = L.filter(function (x) { return x.busy; }).map(function (x) { return x.class; });
    var fail = L.map(function (x) { return x.fail; }).filter(Boolean)[0];
    var evAll = L.every(function (x) { return x.mode === 'ev'; });
    return (evAll ? '🧾 근거 채우기(AI 없이) <b>' : '🔁 PDF 포함 다시 판정 <b>') + done + '/' + L.length + '반</b> 끝' + (done < L.length ? (busy.length ? ' · 지금 ' + esc(busy.join(', ')) : ' · 차례 기다림(2분마다)') + (left ? ' · 남은 학생 ' + left + '명' : '') : '') +
      (stop ? ' · <span class="kr-pdf__fail">멈춤 ' + stop + '반(3일 · 200단계 넘음 — 다시 누르면 처음부터)</span>' : '') + (fail ? ' · <span class="kr-pdf__fail">마지막 실패: ' + esc(String(fail)) + '</span>' : '');
  }
  function costLine() {
    var c = costSt.v;
    if (!c) return '';
    var n = c.runs && c.runs.n ? c.runs.n : {};
    return '💰 AI 비용(추정) — PDF 1개 평균 ' + usd(c.avg_doc) + ' · 큰 사진 다시 판정 1명 평균 ' + usd(c.avg_big) + ' · 미리보기 판정 1명 ' + usd(c.avg_thumb) +
      ' · 이번 주 쓴 돈 ' + usd(c.spent) + ' · 예상 ' + usd(c.est) + ' <span class="muted-note">(PDF ' + (+c.week_pdfs || 0) + '개 · 반 ' + (+c.classes || 0) + '개 · 판정 ' + ((+n.thumb || 0) + (+n.pdf || 0)) + '번 · 큰 사진 ' + (+n.big || 0) + '번' +
      (+n.pdf_get ? ' · PDF 받기 실패 ' + n.pdf_get : '') + (+n.cut ? ' · 앞쪽만 보냄 ' + n.cut : '') + ')</span>' +
      /* 📷 출석부 판정(attend-photo · migration-223 · 20261226c) — 이번 주 건수 · 사진 · 비용 · 사진 1장 평균 */
      (c.att && (+c.att.runs || +c.att.avg_photo) ? ' · 📷 출석부 판정 ' + (+c.att.runs || 0) + '건(사진 ' + (+c.att.photos || 0) + '장) ' + usd(c.att.spent) +
        (c.att.avg_photo != null ? ' <span class="muted-note">(사진 1장 평균 ' + usd(c.att.avg_photo) + ')</span>' : '') : '');
  }
  function pdfHtml(w) {
    var v = pdfSt.v, total = v ? +v.total || 0 : 0, done = v ? +v.done || 0 : 0, left = v ? +v.left || 0 : 0, fail = v ? +v.fail || 0 : 0;
    var rl = redoLine(), cl = costLine();
    if (!total && !rl && !cl && !st.owner) return '';      /* 20261223b — 원장은 늘 버튼([PDF 포함 다시 판정] · [근거 다시 채우기]) */
    var run = pdfSt.run, wt = v ? whyText(v.why) : '';
    var line = total ? '📄 이번 주 PDF <b>' + total + '개</b> — 서버가 PDF 를 그대로 AI 에 넣어 판정해요(쪽 그림 없어도 됨) · 쪽 그림(화면용 · 선택) ' + done + '/' + total +
      (+v.running ? ' · 그리는 중 ' + v.running : '') + (fail ? ' · <span class="kr-pdf__fail">그림 실패 ' + fail + '개' + (wt ? '(' + esc(wt) + ')' : '') + '</span>' : '') : '';
    if (run) line += '<br>쪽 그림 이번 실행: ' + run.done + '개 끝 · 쪽 ' + run.pages + '장' + (run.fail ? ' · 실패 ' + run.fail + '(' + esc(whyText(run.why)) + ')' : '');
    var on = redoOn();
    return '<div class="kr-mk kr-pdf">' + (line ? '<p class="muted-note num" role="status">' + line + '</p>' : '') + (rl ? '<p class="muted-note num" role="status">' + rl + '</p>' : '') +
      (cl ? '<p class="muted-note num">' + cl + '</p>' : '') +
      (st.owner ? '<button type="button" class="btn btn--sm" data-kr-redo' + (redoSt.busy || on ? ' disabled' : '') + '>' + (on ? '다시 판정 중(서버)…' : 'PDF 포함 다시 판정') + '</button>' +
        ' <button type="button" class="btn btn--sm btn--ghost" data-kr-ev' + (redoSt.busy || on ? ' disabled' : '') + ' title="이미 있는 판정 기억으로 판정한 학생 전부의 근거(사진 · 점수)를 채워요 — AI 는 승인된 학생 중 판정 기억이 아예 없는 학생만">근거 다시 채우기</button>' +
        (left ? ' <button type="button" class="btn btn--sm btn--ghost" data-kr-pdf' + (pdfSt.busy ? ' disabled' : '') + '>' + (pdfSt.busy ? '쪽 그림 그리는 중…' : 'PDF 쪽 그림 만들기(선택)') + '</button>' : '') : '') +
      (redoSt.msg ? '<p class="' + (redoSt.err ? 'cs-err' : 'fa-fs__res') + '" role="status">' + esc(redoSt.msg) + '</p>' : '') +
      (pdfSt.msg ? '<p class="' + (pdfSt.err ? 'cs-err' : 'fa-fs__res') + '" role="status">' + esc(pdfSt.msg) + '</p>' : '') + '</div>';
  }
  /* 원장 — [PDF 포함 다시 판정]: 그 주 보고서 대상 반을 서버 차례에 넣기만(판정은 서버 · 창을 닫아도 계속) */
  function redoReq() {
    var w = st.sql ? reportWeek() : null;
    if (!w || !st.owner || redoSt.busy || !sb()) return;
    redoSt.busy = true; redoSt.err = false; redoSt.msg = ''; paint();
    Promise.resolve(sb().rpc('king_redo_req', { p_sat: String(w.lesson).slice(0, 10) })).then(function (r) {
      redoSt.busy = false;
      var d = r && r.data;
      if (r.error || !d || !d.ok) {
        redoSt.err = true;
        redoSt.msg = d && d.reason === 'owner' ? '원장 계정만 다시 판정할 수 있어요' : d && d.reason === 'input' ? '4주 넘은 주는 다시 판정하지 않아요' : '차례에 넣지 못했어요(migration-200 확인)';
        paint(); return;
      }
      redoSt.msg = '반 ' + d.n + '개를 서버 차례에 넣었어요 — PDF 는 그대로 · 앞 5명은 큰 사진으로 다시 봐요. 이 창을 닫아도 계속돼요(반마다 몇 분 · 승인된 줄은 그대로)';
      redoLoad(w, true);
    }, function () { redoSt.busy = false; redoSt.err = true; redoSt.msg = '차례에 넣지 못했어요(연결)'; paint(); });
  }
  /* 20261223b(migration-201) — 원장 [근거 다시 채우기]: 그 주 보고서 반을 서버 차례(mode ev)에 · 판정 기억 그대로(새 AI 는 꼭 필요한 학생만) · 승인 · 초안은 그대로 */
  function evReq() {
    var w = st.sql ? reportWeek() : null;
    if (!w || !st.owner || redoSt.busy || !sb()) return;
    redoSt.busy = true; redoSt.err = false; redoSt.msg = ''; paint();
    Promise.resolve(sb().rpc('king_ev_req', { p_sat: String(w.lesson).slice(0, 10) })).then(function (r) {
      redoSt.busy = false;
      var d = r && r.data;
      if (r.error || !d || !d.ok) {
        redoSt.err = true;
        redoSt.msg = d && d.reason === 'owner' ? '원장 계정만 할 수 있어요' : d && d.reason === 'input' ? '4주 넘은 주는 하지 않아요' : '차례에 넣지 못했어요(migration-201 확인)';
        paint(); return;
      }
      redoSt.msg = '반 ' + d.n + '개를 근거 채우기 차례에 넣었어요 — 이미 있는 판정 기억으로 사진 · 점수를 채워요(창을 닫아도 계속 · 승인된 줄 그대로)';
      redoLoad(w, true);
    }, function () { redoSt.busy = false; redoSt.err = true; redoSt.msg = '차례에 넣지 못했어요(연결)'; paint(); });
  }
  /* ---------- 🙋 우수자 도전 (20261222n · migration-199) ----------
     학생이 러닝노트에서 고른 상 · 날짜 · 한 줄 · 반마다 도전자 수 · 목록 · 「🙋 새 도전 n명」(토 0시 초안 뒤 · 월 0시에 그 반만 다시 계산 · 승인된 줄 그대로)
     안내 문자 스위치(금 20:00 · 기본 꺼짐) · [테스트 발송](관리자 번호) · 「앱 공지 문구 복사」(앱에 바깥에서 공지 올리는 길이 없음) · 199 전이면 칸 없음 */
  var chSt = { key: '', v: null, busy: false, msg: '', err: false };
  var CH_CONF = { yes: '사진 확인', shape: '형태만 확인', blank: '빈 페이지', no: '그 종류 사진 없음', unseen: '아직 안 봄' };
  var CH_NOTICE = '🙋 이번 주 우수자 도전! 오답정리왕 · 지문장악왕 중 하나를 고르고, 자신 있는 과제 날짜와 한 줄을 남겨 주세요. 러닝노트 홈 「🙋 도전하기」에서 할 수 있어요. 마감: 일요일 밤 12시까지';
  function chLoad(w, again) {
    if (!w || (!again && chSt.key === w.lesson) || !sb()) return;
    chSt.key = w.lesson;
    Promise.resolve(sb().rpc('king_ch_admin', { p_sat: String(w.lesson).slice(0, 10) })).then(function (r) {
      chSt.v = r && !r.error && r.data ? r.data : null; paint();
    }, function () {});
  }
  function chCls(cls) { var v = chSt.v; return v && v.classes && v.classes[cls] ? v.classes[cls] : null; }
  function chOf(cls, sid, kind) { var c = chCls(cls); return c ? (c.list || []).filter(function (x) { return x.sid === sid && (!kind || x.kind === kind); })[0] || null : null; }
  function chTag(c, r) {
    var x = c && r ? chOf(r.class, c.sid, r.kind) : null;
    return x ? '<span class="kr-chal">🙋 도전' + (x.note ? ' · 「' + esc(x.note) + '」' : '') + '</span>' : '';
  }
  function chBadge(c) {
    var x = chCls(c.cls);
    if (!x || !+x.n) return '';
    var picked = ['wrong', 'text'].some(function (k) { return c.rows[k] && c.rows[k].status === 'picked'; });
    return ' <span class="kr-chn num">🙋 도전 ' + x.n + '명</span>' + (+x.new_n ? ' <span class="kg-need" data-kr-chnew title="토요일 0시 초안 뒤에 들어온 도전 — 월요일 0시에 이 반만 다시 계산(10시 자동 승인 전)' + (picked ? ' · 승인된 줄은 그대로' : '') + '">🙋 새 도전 ' + x.new_n + '명' + (+x.unseen ? ' · 반영 전' : '') + '</span>' : '');
  }
  function chList(c) {
    var x = chCls(c.cls);
    if (!x || !(x.list || []).length) return '';
    return '<details class="kr-chl"><summary>🙋 도전자 ' + x.list.length + '명 보기</summary><ul>' + x.list.map(function (y) {
      var K = RK[y.kind] || ['', ''], g = y.r || null;
      var res = g ? (g.pick === 'draft' ? '초안 1순위' : g.pick === 'spare' ? '예비' : g.rank ? g.rank + '/' + g.of + '위' : '') + (g.sc != null ? ' · ' + g.sc + '점' : '') + ' · ' + (CH_CONF[g.conf] || '') + (g.ai != null ? ' · AI ' + g.ai : '') : '다음 계산 때 반영';
      return '<li><b>' + nameHtml({ id: y.sid, name: y.name || nameOf(y.sid) }) + '</b> ' + K[0] + ' ' + esc(K[1]) + ' <span class="num">' + (y.days || []).map(md).join(' · ') + '</span>' +
        (y.late ? ' <span class="kr-chn">토 0시 뒤</span>' : '') + (y.note ? '<br>「' + esc(y.note) + '」' : '') + '<br><span class="muted-note">' + esc(res) + '</span></li>';
    }).join('') + '</ul></details>';
  }
  function chHtml(w) {
    var v = chSt.v;
    if (!v) return '';
    var cls = w.classes.map(function (c) { var x = chCls(c.cls); return esc(c.cls) + ' ' + (x ? +x.n : 0) + '명' + (x && +x.new_n ? '(새 ' + x.new_n + ')' : ''); }).join(' · ');
    var tot = w.classes.reduce(function (a, c) { var x = chCls(c.cls); return a + (x ? +x.n : 0); }, 0);
    var s = v.sends || {}, why = Object.keys(s.why || {}).map(function (k) { return esc(k || '이유 모름') + ' ' + s.why[k]; }).join(' · ');
    var sent = (+s.ok || +s.fail || +s.skip || +s.sending) ? '지난 금 20:00 안내 — 보냄 ' + (+s.ok || 0) + ' · 실패 ' + (+s.fail || 0) + ' · 못 보냄 ' + (+s.skip || 0) + (+s.sending ? ' · 보내는 중 ' + s.sending : '') + (why ? '(' + why + ')' : '') : '이번 주 안내 문자 기록 없음';
    var test = s.test ? ' · 마지막 테스트 ' + ago(s.test.at) + ' ' + (s.test.status === 'ok' ? '✓' : '✕ ' + esc(s.test.error || '')) : '';
    return '<div class="kr-mk kr-ch"><p><b>🙋 우수자 도전</b> <span class="num">' + tot + '명</span> — ' + cls + ' <span class="muted-note">마감 일요일 밤 12시 · 월 0시에 새 도전 반만 다시 계산</span></p>' +
      '<p class="muted-note">안내 문자(금 20:00 · 반 학생 전원 · 개인 링크) <b>' + (v.challenge_sms ? '켜짐' : '꺼짐') + '</b> · ' + sent + test + ' · 앱 공지 자동 <b>없음</b>(앱에 공지 올리는 길이 없어 문구 복사)</p>' +
      (v.owner ? '<button type="button" class="btn btn--sm" data-kr-chsw' + (chSt.busy ? ' disabled' : '') + '>안내 문자 ' + (v.challenge_sms ? '끄기' : '켜기') + '</button>' +
        '<button type="button" class="btn btn--sm" data-kr-chtest' + (chSt.busy ? ' disabled' : '') + '>' + (chSt.busy === 'test' ? '보내는 중…' : '테스트 발송(관리자 번호)') + '</button>' : '') +
      '<button type="button" class="btn btn--sm btn--ghost" data-kr-chcopy>앱 공지 문구 복사</button>' +
      (chSt.msg ? '<p class="' + (chSt.err ? 'cs-err' : 'fa-fs__res') + '" role="status">' + esc(chSt.msg) + '</p>' : '') + '</div>';
  }
  function chSwitch() {
    var v = chSt.v;
    if (!v || !v.owner || chSt.busy) return;
    chSt.busy = 'sw'; paint();
    Promise.resolve(sb().rpc('king_ch_cfg_set', { p_on: !v.challenge_sms })).then(function (r) {
      chSt.busy = false;
      var d = r && r.data;
      if (r.error || !d || !d.ok) { chSt.err = true; chSt.msg = '스위치를 바꾸지 못했어요(원장 계정 · migration-199 확인)'; paint(); return; }
      chSt.err = false; chSt.msg = '안내 문자 ' + (d.challenge_sms ? '켜짐 — 금요일 20:00 에 반 학생 전원에게 나가요' : '꺼짐');
      chLoad(reportWeek(), true);
    }, function () { chSt.busy = false; paint(); });
  }
  function chTest() {
    var fns = sb() && sb().functions;
    if (!fns || chSt.busy) return;
    chSt.busy = 'test'; chSt.msg = ''; paint();
    fns.invoke('king-send', { body: { action: 'challenge_test' } }).then(function (r) {
      var d = (r && r.data) || {};
      chSt.busy = false; chSt.err = !d.ok;
      chSt.msg = d.ok ? '테스트 문자를 관리자 번호 ' + d.sent + '/' + d.to + '곳에 보냈어요(학생에게는 안 감)' : '테스트 발송 실패 — ' + (d.message || d.reason || '함수 king-send 배포 확인');
      chLoad(reportWeek(), true);
    }, function () { chSt.busy = false; chSt.err = true; chSt.msg = '테스트 발송 실패 — 함수 king-send 배포 확인'; paint(); });
  }
  function chCopy() {
    var done = function (ok) { chSt.err = !ok; chSt.msg = ok ? '앱 공지 문구를 복사했어요 — 앱 반 공지에 붙여 넣어 주세요' : '복사하지 못했어요 — 문구: ' + CH_NOTICE; paint(); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(CH_NOTICE).then(function () { done(true); }, function () { done(false); });
      else done(false);
    } catch (e) { done(false); }
  }
  /* 원장 — [PDF 쪽 그림 만들기(선택)] 그 주 쪽 그림 없는 PDF 를 끝까지(동시에 3개 · 창이 닫혀 끊겨도 다음에 누르면 이어서)
     20261223a — 화면용(카드 · 쪽 미리보기)만 · 끝나도 다시 판정하지 않음(판정은 서버가 PDF 그대로) */
  function pdfRun() {
    var w = st.sql ? reportWeek() : null;
    if (!w || !st.owner || pdfSt.busy || !window.SubView || !SubView.batchPdfPages) return;
    pdfSt.busy = true; pdfSt.err = false; pdfSt.run = { done: 0, ok: 0, fail: 0, pages: 0, why: {} };
    pdfSt.msg = 'PDF 쪽 그리는 중 — 이 창을 닫지 마세요(닫혀도 다음에 누르면 이어서)'; paint();
    var tick = setInterval(function () { pdfLoad(w, true); }, 15000);
    SubView.batchPdfPages({ from: String(w.from).slice(0, 10), to: String(w.to).slice(0, 10), force: true, par: 3, gap: 200,
      onStep: function (o) { pdfSt.run = o; paint(); } }).then(function (o) {
      clearInterval(tick);
      pdfSt.busy = false;
      o = o || pdfSt.run || { done: 0, ok: 0, fail: 0, pages: 0, why: {} };
      pdfSt.run = o;
      pdfSt.msg = '쪽 그림 PDF ' + o.ok + '개 → ' + o.pages + '쪽' + (o.fail ? ' · 실패 ' + o.fail + '개(' + whyText(o.why) + ' — 다시 누르면 다시 해 봄)' : '') + ' — 화면용(판정은 서버가 PDF 그대로)';
      paint(); pdfLoad(w, true);
    });
  }
  function candHtml(c, r, role) {
    var flags = (c.flags || []).filter(function (f) { return f !== '사진 계산 실패' && f !== NOCONF.text && f !== NOCONF.wrong; }).map(function (f) { return '<span class="kr-flag">⚠ ' + esc(f) + '</span>'; }).join('');
    var main = role === '초안' || role === '';
    return '<div class="kr-c"><span class="kr-c__ph">' +
      (c.img ? '<a class="kg-img kr-img" href="' + esc(c.img) + '" target="_blank" rel="noopener" aria-label="' + esc((c.name || '') + ' 사진 크게 보기') + '"><img src="' + esc(c.img) + '" alt="" loading="lazy" referrerpolicy="no-referrer"></a>'
        : pgsOf(c).length ? pgSlot(pgsOf(c)[0], 'kg-img kr-img', (c.name || '') + ' PDF 쪽 크게 보기')
        : pdfpOf(c).length ? '<a class="kg-img kr-img kr-pg kr-pg--pdf" href="' + esc(pdfpOf(c)[0].u + '#page=' + pdfpOf(c)[0].pg) + '" target="_blank" rel="noopener" aria-label="' + esc((c.name || '') + ' PDF ' + pdfpOf(c)[0].pg + '쪽 열기') + '">📄<small class="num">' + pdfpOf(c)[0].pg + '쪽</small></a>'
        : '<span class="kg-img kg-img--none kr-img" aria-hidden="true">—</span>') + evdHtml(c) + '</span>' +
      '<span class="kr-c__m">' + confWarn(c, r) + '<span class="kr-c__n">' + (role ? '<span class="kr-role">' + role + '</span> ' : '') + (window.Profile && c.sid ? Profile.avatar({ id: c.sid, name: c.name }, 's') : '') + '<b>' + esc(c.name || '(학생)') + '</b> <span class="kg-score num">' + (+c.score || 0) + '점</span></span>' +
        '<span class="kr-chips">' + chipsHtml(c) + '</span>' + (c.kc ? '<span class="kr-kc num">페이지 ' + kcTxt(c) + '</span>' : '') +
        chTag(c, r) + (c.why ? '<span class="kg-why">' + esc(c.why) + '</span>' : '') + (flags ? '<span class="kr-flags">' + flags + '</span>' : '') +
        pgsHtml(c) + pdfpHtml(c) +
        (main && c.sid ? extHtml(r, c.sid) : (c.ext ? '<span class="kr-ext kr-ext--sp"><span class="kr-ext__t">외부용</span> ' + esc(c.ext) + '</span>' : '')) +
        intHtml(c, r) + '</span>' +
    '</div>';
  }
  function kidsSel(r) {
    var k = rp.kids[r.class];
    if (!k) return '<p class="muted-note">반 학생 불러오는 중…</p>';
    return '<label class="kr-sel"><span class="muted-note">반 학생 중에서</span> <select class="input kg-sel" data-kr-sel="' + r.id + '" aria-label="' + esc((RK[r.kind] || ['', ''])[1] + ' 반 학생 고르기') + '"><option value="">학생 고르기</option>' +
      k.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(s.name) + ' · ' + esc(awardTxt(s.award)) + (photoOk(candOf(r, s.id)) ? ' · 📷 사진 있음' : ' · 사진 없음') + '</option>'; }).join('') + '</select></label>';
  }
  /* 20261224a(migration-202) — [대안 보기] 모든 칸(승인 전 · 승인 후 · 이번 주 없음) · 원장 · 조교
     그 주 제출한 반 학생 전부(근거 표) · 점수순 · 「AI 추천만」(그 상 페이지 확인 · 기본) / 「전체」 · 근거 페이지 사진 · 종류 A/B/C/D · 다른 상 수상
     [이 학생으로 바꾸기] — 승인을 풀지 않고 바로 교체(king_swap · 누가 언제 · 한 학생 한 상은 경고만) */
  function otherAward(r, sid) {
    var o = st.rows.find(function (x) { return x.report && x.class === r.class && String(x.lesson) === String(r.lesson) && x.kind !== r.kind && x.status === 'picked' && x.picked === sid; });
    return o ? '⚠ 이번 주 ' + RK[o.kind][1] + ' 수상(한 학생 한 상)' : '';
  }
  function altList(r) {
    var seen = {}, out = [];
    (r.ev || []).concat(r.cands || [], r.spares || []).forEach(function (c) {
      if (!c || !c.sid || seen[c.sid]) return;
      seen[c.sid] = 1; out.push(c);
    });
    out.sort(function (a, b) { return (+b.score || 0) - (+a.score || 0); });
    var ai = out.filter(function (c) { return confOf(c, r) === 'yes'; });
    return { all: out, ai: ai, list: rp.altAll[String(r.id)] ? out : ai };
  }
  function altItem(c, r, n, cur) {
    var yes = confOf(c, r) === 'yes', ow = otherAward(r, c.sid), K = r.kind === 'text' ? '지문 장악' : '오답정리', evp = yes ? evPage(c, r.kind) : null;
    var st0 = yes ? '<span class="kg-done">✓ AI 추천(' + K + ' 페이지 확인)</span>' : '<span class="muted-note">' + (+c.v >= 5 ? '추천 아님 — ' + K + ' 페이지 없음' : c.mode === 'score' || !c.ai ? 'AI 판정 전' : '추천 아님') + '</span>';
    return '<div class="kr-sp kr-alt__i" data-kr-alt-sid="' + esc(c.sid) + '">' + candHtml(c, r, (c.sid === cur ? '지금 승인 · ' : '') + n + '위') +
      '<p class="kr-alt__m">' + st0 + (ow ? ' <span class="kg-need">' + esc(ow) + '</span>' : '') + ' <span class="muted-note">' + esc(awardTxt(c)) + '</span></p>' +
      '<div class="kg-acts">' + (c.sid === cur ? '<span class="kg-done">지금 승인된 학생</span>' : '<button type="button" class="btn btn--sm btn--primary" data-kr-swapto="' + r.id + '" data-kr-sid="' + esc(c.sid) + '">이 학생으로 바꾸기</button>') +
        '<button type="button" class="btn btn--sm" data-kr-view="' + r.id + '" data-kr-sid="' + esc(c.sid) + '">사진 넘겨 보기</button>' +
        (evp ? '<button type="button" class="btn btn--sm btn--ghost" data-kr-fix="' + r.id + '" data-kr-sid="' + esc(c.sid) + '" data-kr-f="' + esc(evp.f || '') + '" data-kr-d="' + esc(evp.d || '') + '" data-kr-pg="' + esc(evp.pg || '') + '" data-kr-k="solve">' + K + ' 아님</button>' : '') +
      '</div></div>';
  }
  function altHtml(r) {
    var A = altList(r), all = !!rp.altAll[String(r.id)], cur = r.status === 'picked' ? r.picked : '';
    return '<div class="kr-swap kr-alt" data-kr-swaplist="' + r.id + '"><p class="kr-swap__t">대안 — 그 주 제출한 학생 · 점수순 <span class="muted-note">사진을 누르면 크게 · [사진 넘겨 보기]로 그 주 제출 전부 · 페이지 종류를 고칠 수 있어요</span></p>' +
      '<div class="kg-acts kr-alt__f" role="group" aria-label="대안 거르기">' +
        '<button type="button" class="btn btn--sm' + (all ? '' : ' btn--primary') + '" data-kr-altf="' + r.id + '" data-kr-v="ai" aria-pressed="' + String(!all) + '">AI 추천만 <span class="num">' + A.ai.length + '</span></button>' +
        '<button type="button" class="btn btn--sm' + (all ? ' btn--primary' : '') + '" data-kr-altf="' + r.id + '" data-kr-v="all" aria-pressed="' + String(all) + '">전체 <span class="num">' + A.all.length + '</span></button></div>' +
      (A.list.length ? A.list.map(function (c, i) { return altItem(c, r, i + 1, cur); }).join('')
        : '<p class="muted-note">' + (A.all.length ? 'AI 추천 학생이 없어요 — [전체]에서 사진을 보고 고르세요' : '근거가 아직 없어요(다시 판정이 끝나면 생겨요) — 아래에서 반 학생을 고를 수 있어요') + '</p>') +
      kidsSel(r) + '</div>';
  }
  function redoBusy(cls) { return (redoSt.v || []).some(function (x) { return x.class === cls && !x.done && !x.stop; }); }
  function altBtn(r) { return '<button type="button" class="btn btn--sm" data-kr-swap="' + r.id + '" aria-expanded="' + String(!!rp.swap[String(r.id)]) + '">대안 보기</button>'; }
  /* 20261224e(migration-206) — [조교 검수 완료](누가 언제) · 수상자가 바뀌면 다시 검수 전 · 보낸 칸은 취소 못 함 */
  function sentRow(r) { var S = sendsOf(r); return (r.sms_n || 0) > 0 || !!(r.x && r.x.flow_done_at) || ['student', 'parent1', 'parent2', 'gift'].some(function (t) { return S[t] && S[t].status === 'ok'; }); }
  function reviewHtml(r, busy) {
    if (!hasReview(r)) {
      return r.recheck ? '<p class="kg-need kr-recheck" role="note">⏸ 다시 확인 전 — 발송 보류 <span class="muted-note">' + (busy ? '새 방식으로 다시 판정 중이에요' : '새 판정을 보고 이 학생이 맞으면 [다시 확인 완료]') + '</span>' +
        (busy ? '' : ' <button type="button" class="btn btn--sm btn--primary" data-kr-recheck="' + r.id + '">다시 확인 완료</button>') + '</p>' : '';
    }
    if (r.x.review_at) return '<p class="kr-review kr-review--ok" role="note"><span class="kg-done">✓ 조교 검수 완료</span> <span class="muted-note">' + esc(r.x.review_by || '') + ' · ' + esc(ago(r.x.review_at)) + '</span>' +
      (sentRow(r) ? '' : ' <button type="button" class="btn btn--sm btn--ghost" data-kr-unreview="' + r.id + '">검수 취소</button>') + '</p>';
    return '<p class="kg-need kr-review" role="note">' + RECHECK + ' <span class="muted-note">' + (busy ? '다시 판정 중이에요 — 끝나면 사진 · 판정을 보고 검수해 주세요' : r.status === 'skip' ? '이번 주 없음이 맞으면 [조교 검수 완료]' : '사진 · 근거를 보고 이 학생이 맞으면 [조교 검수 완료], 아니면 [대안 보기]에서 바꾸기') + '</span>' +
      (busy ? '' : ' <button type="button" class="btn btn--sm btn--primary" data-kr-review="' + r.id + '">조교 검수 완료</button>') + '</p>';
  }
  function kindBlock(r) {
    var K = RK[r.kind], h = '<div class="kr-k kr-k--' + r.kind + '" data-kr-row="' + r.id + '"><p class="kr-k__t"><span aria-hidden="true">' + K[0] + '</span> <b>' + K[1] + '</b> ';
    if (r.status === 'picked') {
      var pc = candOf(r, r.picked) || { name: r.picked_name, sid: r.picked };
      var ne = (r.ev || []).find(function (c) { return c.sid === r.picked; }), sw = (r.swaps || [])[0], busy = redoBusy(r.class);
      h += '<span class="kg-done">✓ 승인 <small>(' + esc(r.picked_by || '') + ')</small></span></p>' + candHtml(pc, r, '') +
        reviewHtml(r, busy) +
        (ne && +ne.v >= 5 && ne.conf !== 'yes' ? '<p class="kr-warn kr-mismatch" role="note">⚠ 새 판정과 안 맞음 — ' + (r.kind === 'text' ? '지문 장악(A)' : '오답정리(B)') + ' 페이지가 없어요' + (ne.kc ? ' (새 판정 ' + kcTxt(ne) + ')' : '') + ' · [대안 보기]에서 사진을 보고 정해 주세요</p>' : '') +
        (photoOk(pc) ? '' : '<p class="kg-need kr-nophoto" role="note">' + NOPHOTO + ' <span class="muted-note">카드 · 축하 문자 · 기프티콘이 안 나가요 — 원장 [근거 다시 채우기] 또는 [대안 보기]에서 사진 있는 학생으로</span></p>') +
        (r.retest && !hasReview(r) ? '<p class="kg-need kr-retest" role="note">🔁 다시 시험 발송 필요 — 학생을 바꿔서 이전 시험 발송은 무효예요</p>' : '') +
        (sw ? '<p class="muted-note kr-swlog">바꿈 기록: ' + esc(sw.from || '(승인 전)') + ' → ' + esc(sw.to || '') + ' · ' + esc(sw.by || '') + ' · ' + esc(ago(sw.at)) + (sw.dup ? ' · ⚠ 한 학생 두 상' : '') + '</p>' : '') +
        '<div class="kg-acts">' + altBtn(r) + '<button type="button" class="btn btn--sm btn--ghost" data-kr-unpick="' + r.id + '">승인 풀기</button></div>' + (rp.swap[String(r.id)] ? altHtml(r) : '');
    } else if (r.status === 'skip') {
      h += '<span class="kr-skip">이번 주 없음</span></p>' + reviewHtml(r, redoBusy(r.class)) + '<div class="kg-acts">' + altBtn(r) + '<button type="button" class="btn btn--sm btn--ghost" data-kr-unskip="' + r.id + '">되돌리기</button></div>' + (rp.swap[String(r.id)] ? altHtml(r) : '');
    } else {
      var d = (r.cands || [])[0];
      h += '<span class="kg-need">승인 필요</span></p>' + (d ? candHtml(d, r, '초안') : '<p class="muted-note kg-none">이번 주 낸 학생이 없거나 기준을 넘은 학생이 없어요 — [바꾸기]로 고르거나 [이번 주 없음]</p>') +
        '<div class="kg-acts">' + (d ? '<button type="button" class="btn btn--sm btn--primary" data-kr-ok="' + r.id + '" data-kr-sid="' + esc(d.sid) + '">승인</button>' : '') +
        altBtn(r) + '<button type="button" class="btn btn--sm btn--ghost" data-kr-skip="' + r.id + '">이번 주 없음</button></div>';
      if (rp.swap[String(r.id)]) h += altHtml(r);
    }
    return h + '</div>';
  }
  function classBlock(c) {
    var w = c.rows.wrong, t = c.rows.text, rows = [w, t].filter(Boolean);
    var pend = rows.filter(function (r) { return r.status === 'open' || r.status === 'none'; }).length;
    var n = rows.length ? (rows[0].students || 0) : 0;
    /* 20261222h(migration-193 ⑩) — 금요일 밤 12시 뒤에 받은 앱 기록이 없는 학생 수(아직 승인 안 된 줄 · 받기가 먼저 받는 중 · 다 받으면 [다시 계산]) */
    var sx = rows.map(function (r) { return r.x && r.x.stale && +r.x.stale.n > 0 && (r.status === 'open' || r.status === 'none') ? +r.x.stale.n : 0; }).sort(function (a, b) { return b - a; })[0] || 0;
    return '<div class="kr-cls" data-kr-cls="' + esc(c.cls) + '"><p class="kr-cls__t"><b>' + esc(c.cls) + '</b>' + (isHy(c.cls) ? ' <span class="kr-hychip">현강</span>' : '') + ' <span class="muted-note num">학생 ' + n + '명</span>' + (sx ? ' <span class="kg-need" data-kr-stale title="금요일 밤 12시 뒤에 받은 앱 기록이 없는 학생 — 앱 기록을 먼저 받는 중이에요. 다 받은 뒤 [후보 다시 계산]">⚠ 기록 미반영 ' + sx + '명</span>' : '') + (pend ? ' <span class="kg-need">승인 ' + pend + '개 남음</span>' : ' <span class="kg-done">✓ 다 정함</span>') + chBadge(c) + '</p>' + chList(c) +
      '<div class="kr-kinds">' + (w ? kindBlock(w) : '') + (t ? kindBlock(t) : '') + '</div>' + afterHtml(c) + '</div>';
  }

  /* ---------- 승인 뒤 — [축하 문자 보내기] (자동 발송 없음 · 원장 번호 시험 발송 먼저 · 밤 9시 ~ 아침 8시 막음 · 하루 한도는 문자 함수가) ---------- */
  var DEF_TPL = '[마라톤스터디] {이름} 학생, 이번 주 {상이름}으로 선정됐어요! 카카오채널 「JH국어연구소」로 「{상이름} 수상자입니다!」라고 보내 주면 기프티콘을 드려요.';
  var sm = {};      /* 반마다 { open, busy, tested, msg, err, cfg, tpl } */
  function tplNow() { return st.tpl || DEF_TPL; }
  function kstHour() { return new Date(Date.now() + 9 * 3600000).getUTCHours(); }
  function isNight() { var h = kstHour(); return h >= 21 || h < 8; }
  function pickedOf(c) { return ['wrong', 'text'].map(function (k) { return c.rows[k]; }).filter(function (r) { return r && r.status === 'picked' && r.picked; }); }
  function smsText(tpl, name, kind) { var a = RK[kind][1]; return String(tpl).replace(/\{이름\}/g, name || '').replace(/\{상이름\}/g, a); }
  function smsBody(tpl, kind) { return String(tpl).replace(/\{이름\}/g, '{학생이름}').replace(/\{상이름\}/g, RK[kind][1]); }
  function ago(iso) { if (!iso) return ''; var d = new Date(iso); var k = new Date(d.getTime() + 9 * 3600000); return (k.getUTCMonth() + 1) + '/' + k.getUTCDate() + ' ' + k.getUTCHours() + ':' + ('0' + k.getUTCMinutes()).slice(-2); }
  function testedOk(rows) {
    return rows.length && rows.every(function (r) { return r.sms_test_at && Date.now() - new Date(r.sms_test_at).getTime() < 24 * 3600000; });
  }
  function smsPanel(c) {
    var S = sm[c.cls] || {}, rows = pickedOf(c), todo = rows.filter(function (r) { return !(r.sms_n > 0) && sendable(r); });
    var h = '<div class="kr-sms" data-kr-smsbox="' + esc(c.cls) + '"><p class="kr-swap__t">축하 문자 — 학생 본인 번호 · 자동으로는 안 나가요</p>';
    h += '<ul class="kr-sms__to">' + rows.map(function (r) {
      return '<li>' + RK[r.kind][0] + ' ' + RK[r.kind][1] + ' · <b>' + nameHtml({ id: r.picked, name: r.picked_name || '' }) + '</b>' + (r.sms_n > 0 ? ' <span class="kg-done">✓ 보냄 (' + esc(r.sms_by || '') + ' · ' + ago(r.sms_at) + ')</span>' : !sendable(r) ? ' <span class="kg-need">' + holdWhy(r) + '</span>' : '') + '</li>';
    }).join('') + '</ul>';
    var first = todo[0] || rows[0];
    if (first) h += '<p class="fa-fs__msg kr-sms__pv"><small>미리보기 · ' + esc(first.picked_name || '') + '</small>' + esc(smsText(tplNow(), first.picked_name, first.kind)) + '</p>';
    if (S.cfg) h += '<label class="field__label" for="krTpl">축하 문구 <span class="muted-note">{이름} · {상이름}(오답정리왕 / 지문장악왕) · 비우면 기본 문구</span></label>' +
      '<textarea class="input" id="krTpl" rows="3" maxlength="500" data-kr-tpl>' + esc(st.tpl || '') + '</textarea>' +
      '<div class="kr-after"><button type="button" class="btn btn--sm" data-kr-tplsave="' + esc(c.cls) + '">문구 저장</button></div>';
    var tested = S.tested || testedOk(todo), night = isNight();
    if (S.msg) h += '<p class="' + (S.err ? 'cs-err' : 'fa-fs__res') + '" role="' + (S.err ? 'alert' : 'status') + '">' + esc(S.msg) + '</p>';
    if (night && todo.length) h += '<p class="muted-note">밤 9시 ~ 아침 8시에는 보내지 않아요 — 시험 발송만 할 수 있어요.</p>';
    h += '<div class="kr-after"><button type="button" class="btn btn--sm btn--ghost" data-kr-cfg="' + esc(c.cls) + '">⚙ 문구</button>' +
      '<button type="button" class="btn btn--sm" data-kr-test="' + esc(c.cls) + '"' + (todo.length && !S.busy ? '' : ' disabled') + '>원장님 번호로 시험 발송</button>' +
      '<button type="button" class="btn btn--sm btn--primary" data-kr-send="' + esc(c.cls) + '"' + (todo.length && tested && !night && !S.busy ? '' : ' disabled title="먼저 시험 발송을 해 보세요 (밤 9시 ~ 아침 8시는 막힘)"') + '>실제 발송 (' + todo.length + '명)</button></div>';
    return h + '</div>';
  }
  /* ---------- 20261219e(migration-178) — 축하 문자 · 기프티콘 자동 발송 (월 11:00 원장 시험 번호로 반마다 1통 → 12:00 [보류] 없으면 수상자 전원) ---------- */
  var TG = { student: '학생', parent1: '학부모', parent2: '학부모2', gift: '🎁 기프티콘', test: '시험 발송' };
  function autoOn() { return !!(st.scfg && (st.scfg.sms_auto || st.scfg.gift_auto)); }
  function sendsOf(r) { return (st.sends || {})[String(r.id)] || {}; }
  /* 20261222e(migration-190) — 보관함에서 나간 기프티콘 번호(G-0002) */
  function giftCode(r) { return r && window.Gifts && Gifts.codeOf ? Gifts.codeOf(r.id) : ''; }
  var GR = { arm: 0, busy: 0 };
  function giftRetry(id) {
    id = +id;
    if (!id || GR.busy) return;
    if (GR.arm !== id) { GR.arm = id; paint(); setTimeout(function () { if (GR.arm === id) { GR.arm = 0; paint(); } }, 6000); return; }
    GR.arm = 0; GR.busy = id; paint();
    var fns = window.SB && SB.client && SB.client.functions;
    Promise.resolve(fns ? fns.invoke('king-send', { body: { action: 'gift_retry', week: id } }) : null).then(function (x) {
      var d = (x && x.data) || {}, f = d.fill || {};
      if (!d.ok) toast(d.reason === 'sent' ? '이 칸은 이미 기프티콘을 받았어요 — 다시 보내지 않아요' : d.reason === 'owner' ? '원장 계정만 할 수 있어요' : '다시 보내지 못했어요 (migration-209 · 함수 king-send 배포 확인)', 'bad');
      else if (f.night) toast('상품권 대기로 바꿨어요 — 밤이라 아침 9시에 보내요', 'good');
      else if (f.fill) toast('기프티콘을 다시 보냈어요' + (f.left ? ' · 아직 상품권 대기 ' + f.left + '명' : ''), 'good');
      else toast('상품권 대기로 바꿨어요 — 보낼 수 있는 이미지가 생기면 자동으로 보내요(기프티콘 보관함 확인)', 'good');
    }, function () { toast('다시 보내지 못했어요', 'bad'); }).then(function () { GR.busy = 0; return load(); }).then(function () { paint(); }, function () { paint(); });
  }
  function sendChip(x, t, r) {
    if (!x) return '';
    /* 20261224f(migration-207) — 보관함 이미지가 모자라 기다리는 학생 · 충전하면 자동으로 감 */
    if (t === 'gift' && x.status === 'wait') return '<span class="kg-need">🎁 상품권 대기' + (/^상품권 이미지 문제|이미지 문제로 다시/.test(String(x.error || '')) ? ' (이미지 다시 만들면 자동)' : '') + '</span>';
    /* 20261224h(migration-209) — 기프티콘 실패 칸 [기프티콘 다시 보내기](원장 · 두 번 눌러 확인 · 축하 문자는 다시 안 보냄 · 이미 받은 칸은 서버가 막음) */
    if (t === 'gift' && x.status === 'fail' && r && st.owner) {
      var arm = GR.arm === r.id;
      return '<span class="kg-need">' + TG[t] + ' ✕' + (x.error ? ' ' + esc(x.error) : '') + '</span> <button type="button" class="btn btn--sm' + (arm ? ' btn--primary' : '') + '" data-kr-giftretry="' + esc(r.id) + '"' + (GR.busy ? ' disabled' : '') + '>' + (GR.busy === r.id ? '보내는 중…' : arm ? '한 번 더 누르면 보냄' : '기프티콘 다시 보내기') + '</button>';
    }
    var ok = x.status === 'ok', cls = ok ? 'kg-done' : x.status === 'skip' ? 'kr-skip' : x.status === 'pending' ? 'muted-note' : 'kg-need';
    var gc = t === 'gift' && ok ? giftCode(r) : '';
    var tail = gc ? ' ' + esc(gc) : t === 'gift' && ok && x.coupon4 ? ' 끝 ' + esc(x.coupon4) : (!ok && x.error ? ' ' + esc(x.error) : '');
    return '<span class="' + cls + '">' + TG[t] + ' ' + (ok ? '✓' : x.status === 'skip' ? '—' : x.status === 'pending' ? '보내는 중' : '✕') + tail + '</span>';
  }
  function autoHtml(c) {
    var cfg = st.scfg || {}, rows = pickedOf(c), held = [c.rows.wrong, c.rows.text].some(function (r) { return r && r.x && r.x.hold; });
    var heldBy = ([c.rows.wrong, c.rows.text].find(function (r) { return r && r.x && r.x.hold; }) || { x: {} }).x.hold_by || '';
    var anySent = rows.some(function (r) { var S = sendsOf(r); return ['student', 'parent1', 'parent2', 'gift'].some(function (t) { return S[t] && S[t].status === 'ok'; }); });
    var test = rows.map(function (r) { return sendsOf(r).test; }).find(Boolean);
    var lesson = (c.rows.wrong || c.rows.text || {}).lesson;
    var h = '<div class="kr-sms kr-auto"><p class="kr-swap__t">🤖 자동 발송 — ' + (cfg.sms_auto ? '축하 문자(학생 · 학부모 · 카드 첨부)' : '') + (cfg.sms_auto && cfg.gift_auto ? ' + ' : '') + (cfg.gift_auto ? '기프티콘(학생)' : '') +
      ' · migration-206 을 실행하면 조교 검수 완료 → [발송하기] / 2시간 뒤 자동으로 나가요</p>';
    if (cfg.gift_auto && cfg.gift_mode === 'giftishow' && !cfg.gift_goods) h += '<p class="kg-need">🎁 기프티콘 미설정 — 원장 설정에서 상품 코드를 넣어 주세요</p>';
    if (test) h += '<p class="muted-note">시험 발송: ' + sendChip(test, 'test') + ' <small>' + esc(ago(test.at)) + '</small></p>';
    h += '<ul class="kr-sms__to">' + rows.map(function (r) {
      var S = sendsOf(r), chips = ['student', 'parent1', 'parent2', 'gift'].map(function (t) { return sendChip(S[t], t, r); }).filter(Boolean).join(' · ');
      return '<li>' + RK[r.kind][0] + ' ' + RK[r.kind][1] + ' · <b>' + nameHtml({ id: r.picked, name: r.picked_name || '' }) + '</b> ' + (chips || (r.sms_n > 0 ? '<span class="kg-done">✓ 이미 보냄</span>' : !sendable(r) ? '<span class="kg-need">' + holdWhy(r) + '</span>' : '<span class="muted-note">아직 안 보냄</span>')) + '</li>';
    }).join('') + '</ul>';
    if (!anySent && lesson) h += '<div class="kr-after">' + (held ? '<span class="kg-need">⏸ 보류 중' + (heldBy ? ' (' + esc(heldBy) + ')' : '') + ' — 자동으로 안 나가요</span> <button type="button" class="btn btn--sm" data-kr-hold="' + esc(c.cls) + '" data-kr-on="0">보류 풀기</button>'
      : '<button type="button" class="btn btn--sm btn--ghost" data-kr-hold="' + esc(c.cls) + '" data-kr-on="1">⏸ 보류</button> <span class="muted-note">누르면 이 반은 자동으로 안 나가요</span>') + '</div>';
    return h + '</div>';
  }
  /* 20261227m(migration-236) — 현강 반(흐름 hy · 없으면 반 종류) · 현강 기프티콘 스위치 */
  function isHy(cls) {
    var w = reportWeek(), c = w && w.classes.find(function (x) { return x.cls === cls; }), f = c ? flowOf(c) : null;
    if (f && 'hy' in f) return !!f.hy;
    return !!(window.OnlineClass && OnlineClass.isOnline && !OnlineClass.isOnline(cls) && OnlineClass.state);
  }
  function hyGiftOn() { return !!(st.scfg && st.scfg.hy_gift_auto); }
  /* 20261224e(migration-206) — 반 흐름: 조교 검수 n/2 → 시험 문자(원장 시험 번호) → [발송하기] 또는 자동 발송 예정(2시간 뒤 · 밤이면 아침 9시) · [보류] */
  function flowOf(c) { var r = c.rows.wrong || c.rows.text; return r && st.flows ? st.flows[String(r.lesson).slice(0, 10) + '|' + c.cls] || null : null; }
  function leftTxt(iso) {
    var ms = Date.parse(iso) - Date.now();
    if (!isFinite(ms)) return '';
    if (ms <= 0) return '곧 나가요';
    var m = Math.ceil(ms / 60000), h = Math.floor(m / 60);
    return (h ? h + '시간 ' : '') + (m % 60) + '분 남음';
  }
  var TEST_TXT = { ok: '✓ 시험 문자 보냄(원장 시험 번호)', fail: '✕ 시험 문자 실패 — 자동 발송은 기다려요 · [발송하기]로 보낼 수 있어요', busy: '시험 문자 보내는 중', card: '카드 만드는 중 — 카드가 생기면 시험 문자가 나가요(30분 안에 안 생기면 카드 없이)', wait: '시험 문자 곧 나가요', none: '' };
  function flowHtml(c) {
    var f = flowOf(c), rows = pickedOf(c);
    if (!f) return '';
    var h = '<div class="kr-sms kr-flow" data-kr-flow="' + esc(c.cls) + '"><p class="kr-swap__t">📮 발송 — 조교 검수 <span class="num">' + (+f.rev || 0) + '/' + (+f.n || 0) + '</span>' +
      (f.ready ? ' <span class="kg-done">✓ 검수 완료</span>' : ' <span class="kg-need">두 칸 모두 [조교 검수 완료]를 눌러야 보낼 수 있어요</span>') + '</p>';
    if (!f.ready) return h + '</div>';
    if (!rows.length) return h + '<p class="muted-note">보낼 수상자가 없어요(이번 주 없음)</p></div>';
    /* 20261227m(migration-236) — 현강 · 현강 축하 문자 꺼짐: 문자 · 시험 문자 없이 2시간 뒤(밤이면 아침 9시) 학생 화면에 발표 · [지금 발표] */
    if (f.hy && f.quiet) {
      h += '<ul class="kr-sms__to">' + rows.map(function (r) {
        var S = sendsOf(r), chips = ['student', 'parent1', 'parent2', 'gift'].map(function (t) { return sendChip(S[t], t, r); }).filter(Boolean).join(' · ');
        return '<li>' + RK[r.kind][0] + ' ' + RK[r.kind][1] + ' · <b>' + nameHtml({ id: r.picked, name: r.picked_name || '' }) + '</b> ' + (chips || '<span class="muted-note">문자 없음(현강)</span>') + '</li>';
      }).join('') + '</ul>';
      if (f.shown) return h + '<p class="kg-done kr-hyshown">✓ 학생 · 학부모 화면에 발표됨 <span class="muted-note">(현강 축하 문자 꺼짐 · 문자 없이)</span></p></div>';
      var qw = f.hold ? '<span class="kg-need">⏸ 보류 중' + (f.hold_by ? ' (' + esc(f.hold_by) + ')' : '') + ' — 자동으로 발표하지 않아요</span>'
        : f.due ? '<span class="kr-flow__due">학생 화면 발표 예정 <b class="num">' + esc(ago(f.due)) + '</b> <span class="muted-note">(' + esc(leftTxt(f.due)) + ' · 현강 축하 문자 꺼짐 — 문자 없이)</span></span>' : '';
      if (qw) h += '<p class="kr-flow__when">' + qw + '</p>';
      if (+f.pending > 0) h += '<div class="kr-after"><button type="button" class="btn btn--sm btn--primary" data-kr-go="' + esc(c.cls) + '">지금 발표</button>' +
        (f.hold ? '<button type="button" class="btn btn--sm" data-kr-hold="' + esc(c.cls) + '" data-kr-on="0">보류 풀기</button>'
          : '<button type="button" class="btn btn--sm btn--ghost" data-kr-hold="' + esc(c.cls) + '" data-kr-on="1">⏸ 보류</button>') + '</div>';
      return h + '</div>';
    }
    var sentAll = +f.pending === 0 && +f.done > 0;
    if (TEST_TXT[f.test]) h += '<p class="' + (f.test === 'ok' ? 'kg-done' : f.test === 'fail' ? 'kg-need' : 'muted-note') + ' kr-flow__test">' + TEST_TXT[f.test] + '</p>';
    h += '<ul class="kr-sms__to">' + rows.map(function (r) {
      var S = sendsOf(r), chips = ['student', 'parent1', 'parent2', 'gift'].map(function (t) { return sendChip(S[t], t, r); }).filter(Boolean).join(' · ');
      return '<li>' + RK[r.kind][0] + ' ' + RK[r.kind][1] + ' · <b>' + nameHtml({ id: r.picked, name: r.picked_name || '' }) + '</b> ' + (chips || (r.sms_n > 0 ? '<span class="kg-done">✓ 이미 보냄</span>' : !sendable(r) ? '<span class="kg-need">' + holdWhy(r) + '</span>' : '<span class="muted-note">아직 안 보냄</span>')) + '</li>';
    }).join('') + '</ul>';
    h += giftWaitHtml(rows);
    if (sentAll) return h + '<p class="kg-done">✓ 보냄' + (f.go_by ? ' ([발송하기] ' + esc(f.go_by) + ')' : ' (자동)') + '</p></div>';
    if (+f.pending === 0) return h + '</div>';
    var when = f.go_at ? '<span class="kg-done">[발송하기] ' + esc(f.go_by || '') + ' · ' + esc(ago(f.go_at)) + ' — 보내는 중</span>'
      : f.hold ? '<span class="kg-need">⏸ 보류 중' + (f.hold_by ? ' (' + esc(f.hold_by) + ')' : '') + ' — 자동으로 안 나가요</span>'
      : f.due ? '<span class="kr-flow__due">자동 발송 예정 <b class="num">' + esc(ago(f.due)) + '</b> <span class="muted-note">(' + esc(leftTxt(f.due)) + (f.test === 'ok' ? '' : ' · 시험 문자가 나간 뒤') + ')</span></span>'
      : '<span class="muted-note">자동 발송 꺼짐(원장 설정) — [발송하기]로 보내요</span>';
    h += '<p class="kr-flow__when">' + when + '</p>';
    if (!f.go_at) h += '<div class="kr-after"><button type="button" class="btn btn--sm btn--primary" data-kr-go="' + esc(c.cls) + '">발송하기</button>' +
      (f.hold ? '<button type="button" class="btn btn--sm" data-kr-hold="' + esc(c.cls) + '" data-kr-on="0">보류 풀기</button> <span class="muted-note">풀면 그때부터 2시간 뒤 자동</span>'
        : '<button type="button" class="btn btn--sm btn--ghost" data-kr-hold="' + esc(c.cls) + '" data-kr-on="1">⏸ 보류</button>') + '</div>';
    return h + '</div>';
  }
  /* 20261224f — 반 칸 「🎁 상품권 대기 n명 — 충전하면 자동 발송」 */
  function giftWaitHtml(rows) {
    var n = rows.filter(function (r) { var g = sendsOf(r).gift; return g && g.status === 'wait'; }).length;
    return n ? '<p class="kg-need kr-giftwait">🎁 상품권 대기 <b class="num">' + n + '명</b> — 충전하면 자동 발송 <span class="muted-note">(기프티콘 보관함에 GS 상품권 이미지를 올리면 바로 · 밤이면 아침 9시)</span></p>' : '';
  }
  function afterHtml(c) {
    var rows = pickedOf(c);
    if (!rows.length) return flowOf(c) ? '<div class="kr-afterbox">' + flowHtml(c) + '</div>' : '';
    if (flowOf(c)) {
      /* 206 — 발송은 반 흐름으로 · 자동이 실패한 학생이 있을 때만 예전 수동 패널 */
      var S0 = sm[c.cls] || {}, failed0 = rows.some(function (r) { var x = sendsOf(r).student; return x && x.status === 'fail' && !(r.sms_n > 0); });
      return '<div class="kr-afterbox"><div class="kr-after"><span class="kr-swap__t">발송 뒤 · 앱 공지 올리기</span>' +
        (failed0 ? '<button type="button" class="btn btn--sm" data-kr-sms="' + esc(c.cls) + '" aria-expanded="' + String(!!S0.open) + '">🎉 실패분 수동 발송</button>' : '') +
        postBtns(c) + '</div>' + flowHtml(c) + postPanel(c) + cardPanel(c) + (failed0 && S0.open ? smsPanel(c) : '') + '</div>';
    }
    var S = sm[c.cls] || {}, sent = rows.filter(function (r) { return r.sms_n > 0; }).length, auto = autoOn();
    /* 자동이 켜지면 수동 [축하 문자 보내기]는 숨김 — 자동이 실패한 학생이 있을 때만 「실패분 수동 발송」 */
    var failed = auto && st.scfg.sms_auto && rows.some(function (r) { var x = sendsOf(r).student; return x && x.status === 'fail' && !(r.sms_n > 0); });
    var manual = !auto || !st.scfg.sms_auto || failed;
    return '<div class="kr-afterbox"><div class="kr-after"><span class="kr-swap__t">발송 뒤 · 앱 공지 올리기</span>' +
      (manual ? '<button type="button" class="btn btn--sm" data-kr-sms="' + esc(c.cls) + '" aria-expanded="' + String(!!S.open) + '">' + (failed ? '🎉 실패분 수동 발송' : '🎉 축하 문자 보내기') + (sent ? ' <small class="num">(' + sent + '/' + rows.length + ' 보냄)</small>' : '') + '</button>'
        : (sent === rows.length ? '<span class="kg-done">✓ 축하 문자 이미 보냄</span>' : '')) +
      postBtns(c) + '</div>' + (auto ? autoHtml(c) : '') + postPanel(c) + cardPanel(c) + (manual && S.open ? smsPanel(c) : '') + '</div>';
  }
  /* 원장 설정 — 「축하 문자 자동」 · 관리자 번호 (20261224f — 기프티콘은 항상 켜짐 · 보관함 고정 · 기프티쇼 칸 숨김) */
  var acfg = { open: false };
  function autoCfgHtml() {
    if (!st.owner || !st.scfg) return '';
    var c = st.scfg;
    /* 20261224f(migration-207) — 기프티콘은 항상 켜짐 · 보관함(GS 상품권 이미지) 고정 — 끄기 스위치 · 기프티쇼 선택지 없음 */
    return '<details class="kr-acfg"' + (acfg.open ? ' open' : '') + '><summary>⚙ 자동 발송 설정 (원장) <span class="muted-note">축하 문자 ' + (c.sms_auto ? '<b>켜짐</b>' : '꺼짐') + ' · 기프티콘 <b>항상 켜짐</b> · 보관함' + ('hy_sms_auto' in c ? ' · 현강 ' + (c.hy_sms_auto || c.hy_gift_auto ? '<b>켜짐</b>' : '꺼짐') : '') + '</span></summary>' +
      '<div class="kr-acfg__b"><label class="kr-tg"><input type="checkbox" data-kr-acfg="sms_auto"' + (c.sms_auto ? ' checked' : '') + '> 축하 문자 자동 — 반의 두 칸 조교 검수 완료 2시간 뒤(밤이면 아침 9시) · 학생 · 학부모 · 카드 첨부</label>' +
      '<p class="kr-tg kr-giftfix">🎁 기프티콘 — <b>항상 켜짐</b> · 보관함(GS 상품권 이미지)을 학생 번호로 1장(MMS · 유효기간 짧은 것부터) · 이미지가 모자라면 「상품권 대기」로 남고 관리자 번호로 충전 알림 → 충전하면 자동 발송</p>' +
      aphonesBox(c) +
      (c.gift_stop ? '<p class="kg-need">' + md(c.gift_stop) + ' 주 기프티콘 — 잔액 부족으로 멈춤</p>' : '') +
      '<div class="kr-after"><button type="button" class="btn btn--sm btn--primary" data-kr-acfgsave>저장</button></div>' + hyCfgHtml(c) + '</div></details>';
  }
  /* 20261227m(migration-236) — 현강 반만 따로 끄는 스위치(기본 꺼짐) · 켜기 전 원장 번호로 시험 1통 · 온라인 설정과 따로 저장 */
  var hyc = { busy: '', msg: '', err: false };
  function hyCfgHtml(c) {
    if (!('hy_sms_auto' in c)) return '';
    var t = c.hy_test, last = t && t.at ? (t.ok ? '✓ ' : '✕ ') + ago(t.at) + (t.sample ? ' · 예시 문구' : '') : '아직 안 보냄';
    return '<div class="kr-hycfg" data-kr-hycfg><p class="field__label">🏫 현강 반(정규반) <span class="muted-note">온라인 설정과 따로 · 기본 꺼짐 — 꺼져 있으면 조교 검수 2시간 뒤 문자 없이 학생 화면에만 발표</span></p>' +
      '<label class="kr-tg"><input type="checkbox" data-kr-hy="sms"' + (c.hy_sms_auto ? ' checked' : '') + '> 현강 축하 문자 — 학생 · 학부모(카드 첨부) · 금요일 20:00 도전 안내 문자도</label>' +
      '<label class="kr-tg"><input type="checkbox" data-kr-hy="gift"' + (c.hy_gift_auto ? ' checked' : '') + '> 현강 기프티콘 — 보관함 1장(학생 번호)</label>' +
      '<p class="muted-note kr-hytest">원장 번호 시험 1통: <span class="num">' + esc(last) + '</span> — 켜기 전에 먼저 보내 보세요(학생 · 학부모에게는 안 감)</p>' +
      (hyc.msg ? '<p class="' + (hyc.err ? 'cs-err' : 'fa-fs__res') + '" role="' + (hyc.err ? 'alert' : 'status') + '">' + esc(hyc.msg) + '</p>' : '') +
      '<div class="kr-after"><button type="button" class="btn btn--sm" data-kr-hytest' + (hyc.busy ? ' disabled' : '') + '>' + (hyc.busy === 'test' ? '보내는 중…' : '원장 번호로 시험 1통') + '</button>' +
      '<button type="button" class="btn btn--sm btn--primary" data-kr-hysave' + (hyc.busy ? ' disabled' : '') + '>현강 설정 저장</button></div></div>';
  }
  function hyCfgSave() {
    var g = function (k) { var i = document.querySelector('[data-kr-hy="' + k + '"]'); return !!(i && i.checked); };
    var vs = g('sms'), vg = g('gift'), on = vs || vg, was = !!(st.scfg && (st.scfg.hy_sms_auto || st.scfg.hy_gift_auto)), t = st.scfg && st.scfg.hy_test;
    if (on && !was && !(t && t.ok)) { hyc.err = true; hyc.msg = '먼저 [원장 번호로 시험 1통]을 보내 문구를 확인해 주세요'; acfg.open = true; paint(); return; }
    hyc.busy = 'save'; paint();
    Promise.resolve(sb().rpc('king_hy_cfg_set', { p_sms: vs, p_gift: vg })).then(function (x) {
      var d = x && x.data; hyc.busy = '';
      if (x.error || !d || !d.ok) { hyc.err = true; hyc.msg = d && d.reason === 'owner' ? '원장 계정만 바꿀 수 있어요' : '저장하지 못했어요 (migration-236 확인)'; paint(); return; }
      hyc.err = false; hyc.msg = '현강 설정 저장 — 축하 문자 ' + (d.hy_sms_auto ? '켜짐' : '꺼짐') + ' · 기프티콘 ' + (d.hy_gift_auto ? '켜짐' : '꺼짐') + (d.fixed ? ' · 이미 발표된 ' + d.fixed + '칸은 문자 없이 그대로' : '');
      acfg.open = true; toast(hyc.msg, 'good');
      return load();
    }, function () { hyc.busy = ''; hyc.err = true; hyc.msg = '저장하지 못했어요(연결)'; paint(); });
  }
  function hyTest() {
    var fns = sb() && sb().functions;
    if (!fns || hyc.busy) return;
    hyc.busy = 'test'; hyc.msg = ''; acfg.open = true; paint();
    fns.invoke('king-send', { body: { action: 'hy_test' } }).then(function (r) {
      var d = (r && r.data) || {};
      hyc.busy = ''; hyc.err = !d.ok;
      hyc.msg = d.ok ? '원장 번호(끝 ' + (d.to4 || '') + ')로 시험 1통을 보냈어요' + (d.sample ? ' — 아직 현강 수상자가 없어 예시 문구' : '') : '시험 발송 실패 — ' + (d.message || d.reason || '함수 king-send 배포 확인');
      return load();
    }, function () { hyc.busy = ''; hyc.err = true; hyc.msg = '시험 발송 실패 — 함수 king-send 배포 확인'; paint(); });
  }
  /* 20261222d(migration-189) — 관리자 번호(최대 5) · 월 12:00 「이번 주 우수자 목록」 문자 · 원장만 넣고 뺌 · 저장을 눌러야 반영 */
  var PHONE_RE = /^01[016789]\d{7,8}$/;
  function phoneFmt(p) { var d = String(p || '').replace(/\D/g, ''); return d.length === 11 ? d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7) : d.length === 10 ? d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6) : d; }
  function aphonesList() {
    return (acfg.phones || []).map(function (p, i) { return '<li><span class="num">' + esc(phoneFmt(p)) + '</span> <button type="button" class="btn btn--sm btn--ghost" data-kr-aphdel="' + i + '">빼기</button></li>'; }).join('')
      || '<li class="muted-note">아직 없음</li>';
  }
  function aphonesBox(c) {
    if (!acfg.dirty) acfg.phones = (c.admin_phones || []).slice();
    return '<p class="field__label">관리자 번호 <span class="muted-note">최대 5개 · 반을 보낼 때 수상자 목록(학생 번호 · 기프티콘 결과) · 검수 독려 문자(매일 10:00 · 16:00)를 받음</span></p>' +
      '<ul class="kr-sms__to" data-kr-aphones>' + aphonesList() + '</ul>' +
      '<div class="kr-after"><input class="input" type="tel" inputmode="numeric" maxlength="13" placeholder="010-0000-0000" aria-label="관리자 번호 더하기" data-kr-aphnew> <button type="button" class="btn btn--sm" data-kr-aphadd>더하기</button></div>';
  }
  function aphonesPaint() { var u = document.querySelector('[data-kr-aphones]'); if (u) u.innerHTML = aphonesList(); }
  function aphoneAdd() {
    var i = document.querySelector('[data-kr-aphnew]'), d = i ? i.value.replace(/\D/g, '') : '';
    acfg.phones = acfg.phones || [];
    if (!PHONE_RE.test(d)) { toast('휴대폰 번호(010으로 시작 · 10~11자리)를 넣어 주세요', 'bad'); return; }
    if (acfg.phones.indexOf(d) >= 0) { toast('이미 있는 번호예요', 'bad'); return; }
    if (acfg.phones.length >= 5) { toast('관리자 번호는 5개까지예요', 'bad'); return; }
    acfg.phones.push(d); acfg.dirty = true; if (i) i.value = '';
    aphonesPaint(); toast('더했어요 — [저장]을 눌러야 반영돼요', 'good');
  }
  function aphoneDel(i) { acfg.phones = (acfg.phones || []).filter(function (_, k) { return k !== +i; }); acfg.dirty = true; aphonesPaint(); }
  function autoCfgSave() {
    var g = function (k) { return document.querySelector('[data-kr-acfg="' + k + '"]'); };
    var p = { sms_auto: !!(g('sms_auto') && g('sms_auto').checked) };      /* 20261224f — 기프티콘은 항상 켜짐(서버도 고정) */
    if (acfg.phones) p.admin_phones = acfg.phones.slice();
    Promise.resolve(sb().rpc('king_send_cfg_set', { p: p })).then(function (x) {
      var d = x && x.data;
      if (x.error || !d || !d.ok) { toast(d && d.reason === 'goods' ? '상품 코드는 영문 · 숫자만 넣어 주세요' : d && d.reason === 'phone' ? '관리자 번호 형식이 맞지 않아요' : d && d.reason === 'phone_max' ? '관리자 번호는 5개까지예요' : '설정을 저장하지 못했습니다 (원장 계정 · migration-178 · 189 · 190 확인)', 'bad'); return; }
      acfg.open = true; acfg.dirty = false; toast('자동 발송 설정을 저장했습니다 — 축하 문자 ' + (d.sms_auto ? '켜짐' : '꺼짐') + ' · 기프티콘 항상 켜짐', 'good');
      return load();
    });
  }
  function holdSet(name, on) {
    var c = clsOf(name), r = c && (c.rows.wrong || c.rows.text);
    if (!r) return;
    Promise.resolve(sb().rpc('king_hold', { p_class: name, p_sat: String(r.lesson).slice(0, 10), p_on: on })).then(function (x) {
      if (x.error || !x.data || !x.data.ok) { toast('보류를 바꾸지 못했습니다', 'bad'); return; }
      toast(on ? '보류했습니다 — 이 반은 자동으로 안 나가요([발송하기]로는 보낼 수 있어요)' : '보류를 풀었습니다 — 지금부터 2시간 뒤 자동으로 나가요(밤이면 아침 9시)', 'good');
      return load();
    });
  }
  function clsOf(name) { var w = reportWeek(); return w && w.classes.find(function (c) { return c.cls === name; }); }
  function smsCall(body) {
    if (window.Sms && Sms.invoke) return Promise.resolve(Sms.invoke(body));
    var f = sb() && sb().functions;
    return Promise.resolve(f.invoke('sms-send', { body: body })).then(function (r) { return (r && r.data) || { ok: false, message: '보내지 못했어요' }; });
  }
  function smsTest(name) {
    var c = clsOf(name); if (!c) return;
    var S = sm[name] = sm[name] || {}, rows = pickedOf(c).filter(function (r) { return !(r.sms_n > 0) && sendable(r); }), x = rows[0];
    if (!x || S.busy) return;
    S.busy = true; S.msg = '시험 발송 중…'; S.err = false; paint(name);
    smsCall({ action: 'test', items: [{ student_id: x.picked, to: 'student' }], body: smsBody(tplNow(), x.kind), purpose: 'king', kings: rows.map(function (r) { return r.id; }), label: '우수자 축하 시험 ' + x.lesson }).then(function (r) {
      S.busy = false;
      if (r && r.ok && r.sent) {
        S.tested = true; S.msg = '✓ 원장님 시험 번호로 한 건 보냈어요(맨 앞 「[테스트]」). 받은 문자를 확인한 뒤 [실제 발송]을 누르세요.';
        return Promise.resolve(sb().rpc('king_sms_mark', { p_ids: rows.map(function (r) { return r.id; }), p_test: true, p_n: 0 })).then(load, load);
      }
      S.err = true; S.msg = '시험 발송 실패 — ' + ((r && (r.message || (r.results && r.results[0] && r.results[0].error))) || '설정 → 문자에서 내 시험 번호를 확인해 주세요');
      paint(name);
    }, function () { S.busy = false; S.err = true; S.msg = '시험 발송 실패'; paint(name); });
  }
  function smsSend(name) {
    var c = clsOf(name); if (!c) return;
    var S = sm[name] = sm[name] || {}, rows = pickedOf(c).filter(function (r) { return !(r.sms_n > 0) && sendable(r); });
    if (!rows.length || S.busy) return;
    if (isNight()) { S.err = true; S.msg = '밤 9시 ~ 아침 8시에는 보내지 않아요.'; paint(name); return; }
    UI.confirmAsk('축하 문자 보내기', rows.map(function (r) { return RK[r.kind][1] + ' ' + (r.picked_name || ''); }).join(' · ') + ' — 학생 본인 번호로 보낼까요?', rows.length + '명에게 보내기').then(function (ok) {
      if (!ok) return;
      S.busy = true; S.err = false; S.msg = '보내는 중…'; paint(name);
      var sent = 0, failed = 0, why = '', done = [];
      (function next(i) {
        var r = rows[i];
        if (!r) {
          S.busy = false; S.tested = false;
          S.err = !!failed; S.msg = '보냈어요 — 접수 ' + sent + '건' + (failed ? ' · 실패 ' + failed + '건' + (why ? ' (' + why + ')' : '') : '');
          toast('축하 문자 — 접수 ' + sent + '건' + (failed ? ' · 실패 ' + failed + '건' : ''), failed ? 'bad' : 'good');
          var fin = function () { return load(); };
          if (done.length) Promise.resolve(sb().rpc('king_sms_mark', { p_ids: done, p_test: false, p_n: 1 })).then(fin, fin); else fin();
          return;
        }
        smsCall({ action: 'send', items: [{ student_id: r.picked, to: 'student' }], body: smsBody(tplNow(), r.kind), purpose: 'king', kings: [r.id], label: '우수자 축하 ' + r.lesson }).then(function (x) {
          var good = x && x.ok && (x.results || []).some(function (y) { return y.ok; });
          if (good) { sent++; done.push(r.id); } else { failed++; why = why || (x && (x.message || (x.results && x.results[0] && x.results[0].error))) || ''; }
          next(i + 1);
        }, function () { failed++; next(i + 1); });
      })(0);
    });
  }
  function tplSave(name) {
    var ta = document.querySelector('[data-kr-tpl]'), v = ta ? ta.value.trim() : '';
    Promise.resolve(sb().rpc('king_sms_tpl_set', { p_tpl: v })).then(function (r) {
      var d = r && r.data;
      if (r.error || !d || !d.ok) { toast(d && d.reason === 'name' ? '문구에 {이름} 을 꼭 넣어 주세요' : '문구를 저장하지 못했습니다', 'bad'); return; }
      st.tpl = d.tpl; (sm[name] = sm[name] || {}).cfg = false;
      toast(v ? '축하 문구를 저장했습니다' : '기본 문구로 돌렸습니다', 'good'); paint(name);
    });
  }

  /* ---------- 승인 뒤 — 앱 발표 글 [복사] · [사진 받기] (조교가 앱 주말 칸에 붙여 넣음 · 이 화면은 앱에 아무것도 안 올림) ---------- */
  var post = {};    /* 반마다 열림 */
  /* n주차 = 그 주 금요일이 그 달 몇 번째 금요일인지 · 달 = 금요일의 달 */
  function weekNo(to) { var d = +String(to).slice(8, 10); return { m: +String(to).slice(5, 7), n: Math.max(1, Math.ceil(d / 7)) }; }
  /* 20261218k — 실제 앱 발표 글 양식 그대로(원장님 원문) · 1 + 1명 · 「이번 주 없음」인 상은 이름 줄만 뺌 */
  function postText(c) {
    var rows = pickedOf(c), byK = {};
    rows.forEach(function (r) { byK[r.kind] = r; });
    var any = rows[0] || c.rows.wrong || c.rows.text, wk = weekNo(any.to);
    /* 20261219i — 발표 글 형식: 제목 · 기준 두 문장 · 상마다 두 줄(이번 주 없음이면 그 두 줄만 빠짐) */
    /* 20261225a — 반의 두 상을 한 글로 · 상마다 이름 · 외부용 이유 · 축하 한 줄 · 앱 공지에 바로 붙여 넣게 빈 줄로 나눔 */
    var L = ['📢 ' + wk.m + '월 ' + wk.n + '주차 지문장악왕 · 오답정리왕 발표', '', STD.wrong, STD.text];
    if (byK.text) L.push('', '🔍 이번 주 지문장악왕은! ' + (byK.text.picked_name || nameOf(byK.text.picked)) + ' 학생입니다.', '→ ' + reasonOf(byK.text, byK.text.picked), CHEER.text);
    if (byK.wrong) L.push('', '📝 이번 주 오답정리왕은! ' + (byK.wrong.picked_name || nameOf(byK.wrong.picked)) + ' 학생입니다.', '→ ' + reasonOf(byK.wrong, byK.wrong.picked), CHEER.wrong);
    L.push('', '다음 주 주인공은 누구일까요? 모두 수고 많았습니다 👏');
    return L.join('\n');
  }
  /* 20261225a(migration-210) — 그 반 발송이 끝났나(수상 칸 모두 학생 축하 문자가 실제로 나감) · 210 전이면 줄마다 보고 셈 */
  function rowShown(r) { var x = sendsOf(r).student; return !!(r && (r.sms_at || (r.sms_n || 0) > 0 || (x && x.status === 'ok'))); }
  function appSent(c) {
    var f = flowOf(c), rows = pickedOf(c);
    if (f && typeof f.app_sent === 'boolean') return f.app_sent;
    return rows.length > 0 && rows.every(rowShown);
  }
  function appPostHtml(c) {
    var f = flowOf(c) || {}, on = !!f.post_at;
    if (!f || typeof f.app_sent !== 'boolean') return '';
    return '<button type="button" class="btn btn--sm' + (on ? ' kr-apppost--on' : ' btn--ghost') + '" role="checkbox" aria-checked="' + String(on) + '" data-kr-apppost="' + esc(c.cls) + '" data-kr-on="' + (on ? '0' : '1') + '">' + (on ? '☑' : '☐') + ' 앱 공지 올림</button>' +
      (on ? ' <span class="muted-note">' + esc(f.post_by || '') + ' · ' + esc(ago(f.post_at)) + '</span>' : ' <span class="muted-note">앱에 올린 뒤 체크 · 안 하면 다음 날 10시 관리자 번호로 알림</span>');
  }
  function postBtns(c) {
    var p = !!post[c.cls];
    if (!appSent(c)) {
      return '<button type="button" class="btn btn--sm" disabled aria-disabled="true">📢 발표 글</button>' +
        '<button type="button" class="btn btn--sm" disabled aria-disabled="true">📷 사진 받기</button>' +
        '<button type="button" class="btn btn--sm" disabled aria-disabled="true">🖼 카드 받기</button>' +
        '<span class="muted-note kr-postwait">발송 후 사용 — 학생에게 축하 문자가 나간 뒤 앱에 올려요</span>';
    }
    return '<button type="button" class="btn btn--sm" data-kr-post="' + esc(c.cls) + '" aria-expanded="' + String(p) + '">📢 발표 글</button>' +
      '<button type="button" class="btn btn--sm" data-kr-photo="' + esc(c.cls) + '">📷 사진 받기</button>' +
      '<button type="button" class="btn btn--sm" data-kr-card="' + esc(c.cls) + '" aria-expanded="' + String(!!cardOpen[c.cls]) + '">🖼 카드 받기</button>' +
      '<button type="button" class="btn btn--sm btn--primary" data-kr-zip="' + esc(c.cls) + '"' + (zp[c.cls] ? ' disabled' : '') + '>' + (zp[c.cls] ? '묶는 중…' : '📦 사진 · 카드 한 번에(zip)') + '</button>' +
      appPostHtml(c);
  }
  function postPanel(c) {
    if (!post[c.cls] || !pickedOf(c).length || !appSent(c)) return '';      /* 두 상 모두 「이번 주 없음」이면 글 · [복사] 없음 */
    return '<div class="kr-post"><p class="kr-swap__t">앱 발표 글 — [복사] 뒤 앱 주말 칸에 붙여 넣으세요 (사진은 [📷 사진 받기])</p>' +
        '<textarea class="input kr-post__ta" rows="12" readonly data-kr-posttext="' + esc(c.cls) + '">' + esc(postText(c)) + '</textarea>' +
        '<div class="kr-after"><button type="button" class="btn btn--sm btn--primary" data-kr-copy="' + esc(c.cls) + '">복사</button></div></div>';
  }
  function copyPost(name) {
    var ta = document.querySelector('[data-kr-posttext="' + (window.CSS && CSS.escape ? CSS.escape(name) : name) + '"]');
    var c = clsOf(name), txt = c ? postText(c) : (ta ? ta.value : '');
    var done = function () { toast('발표 글을 복사했습니다 — 앱 주말 칸에 붙여 넣으세요', 'good'); };
    var fall = function () { if (ta) { ta.focus(); ta.select(); try { document.execCommand('copy'); done(); return; } catch (e) { /* 아래 */ } } toast('복사하지 못했어요 — 글을 길게 눌러 직접 복사해 주세요', 'bad'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, fall); else fall();
  }
  /* 사진 받기 — 고른 사진(초안 · 예비의 대표 사진 sub_files id) 원본을 함수 sub-view 로 받아 실제 앱처럼 「학생이름.png」
     (두 수상자 이름이 같으면 「학생이름_상이름.png」) · PNG 가 아니면 브라우저에서 PNG 로 바꿈 · 못 바꾸면 원본 확장자 · PDF 는 .pdf */
  function save(blob, file) {
    var a = document.createElement('a'), u = URL.createObjectURL(blob);
    a.href = u; a.download = file; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
  }
  function extOf(blob) {
    var head = blob.slice(0, 8), buf;
    try {
      buf = head.arrayBuffer ? head.arrayBuffer() : new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { res(fr.result); }; fr.onerror = rej; fr.readAsArrayBuffer(head); });
    } catch (e) { return Promise.resolve('jpg'); }
    return buf.then(function (b) {
      var x = new Uint8Array(b);
      return x[0] === 0x89 && x[1] === 0x50 ? 'png' : x[0] === 0x25 && x[1] === 0x50 ? 'pdf' : x[0] === 0x52 && x[1] === 0x49 ? 'webp' : 'jpg';
    }, function () { return 'jpg'; });
  }
  function toPng(blob) {
    if (typeof createImageBitmap !== 'function') return Promise.resolve(null);
    return createImageBitmap(blob).then(function (bm) {
      var cv = document.createElement('canvas'); cv.width = bm.width; cv.height = bm.height;
      cv.getContext('2d').drawImage(bm, 0, 0);
      return new Promise(function (res) { cv.toBlob(function (b) { res(b && b.size ? b : null); }, 'image/png'); });
    }).catch(function () { return null; });
  }
  function getPhotos(name, keep) {
    var c = clsOf(name), fns = sb() && sb().functions;
    if (!c || !fns) return Promise.resolve();
    if (!keep && !appSent(c)) { toast('발송 후 사용 — 학생에게 축하 문자가 나간 뒤 받을 수 있어요', 'bad'); return Promise.resolve(); }
    var rows = pickedOf(c), miss = [], put = keep ? function (b, f) { keep.push({ name: f, blob: b }); } : save;
    var same = rows.length > 1 && rows.every(function (r) { return (r.picked_name || '') === (rows[0].picked_name || ''); });
    return rows.reduce(function (p, r) {
      return p.then(function () {
        var cd = candOf(r, r.picked), fid = cd && cd.fid, file = (r.picked_name || '학생') + (same ? '_' + RK[r.kind][1] : '');
        if (!fid) { miss.push(file); return; }
        var get = function (act) { return fns.invoke('sub-view', { body: { action: act, id: fid } }).then(function (x) { var b = x && x.data; return b && typeof b.size === 'number' && b.size ? b : null; }, function () { return null; }); };
        return get('img').then(function (b) { return b || get('pdf'); }).then(function (b) {
          if (!b) { miss.push(file); return; }
          return extOf(b).then(function (ext) {
            if (ext === 'png' || ext === 'pdf') { put(b, file + '.' + ext); return; }
            return toPng(b).then(function (png) { if (png) put(png, file + '.png'); else put(b, file + '.' + ext); });
          });
        });
      });
    }, Promise.resolve()).then(function () {
      if (keep) { keep.miss = miss.length; return; }
      if (miss.length) toast('사진을 받지 못한 학생: ' + miss.length + '명 — 앱에서 그 학생 제출 사진을 받아 주세요', 'bad');
      else toast('사진 ' + rows.length + '장을 받았어요 (파일 이름 = 학생 이름.png)', 'good');
    });
  }
  /* ---------- 20261219d(migration-177) — 수상 카드 (1080×1920 · 인스타 스토리 9:16 · 브라우저 canvas)
     [승인] 하면 개인 카드를 만들어 비공개 저장소 king-cards 에 — 고화질 PNG + 문자 첨부용 JPG(720×1280 · 200KB 이하)
     [🖼 카드 받기] — 발표 글 첨부용 「반 전체 카드 1장」(두 수상자 · 정석 포인트 · 다음 주 주인공은 누구?) · 개인 카드
     카드에는 외부용 이유만(내부 근거 · 순위 · 판단 방식은 안 들어감) ---------- */
  var CARD = { W: 1080, H: 1920, MW: 720, MH: 1280, MMS: 195000, BUCKET: 'king-cards' };
  var FONT = "'Pretendard Variable', Pretendard, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
  var GOLD = '#E8C77A', cardOpen = {};
  function wkLabel(r) { var w = weekNo(r.to); return w.m + '월 ' + w.n + '주차'; }
  function fontsReady() {
    try { return document.fonts && document.fonts.load ? Promise.all([document.fonts.load('800 80px Pretendard'), document.fonts.load('500 40px Pretendard')]).then(null, function () { return null; }) : Promise.resolve(); }
    catch (e) { return Promise.resolve(); }
  }
  function canvasOf(w, h) {
    var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    var g = cv.getContext && cv.getContext('2d');
    if (!g || typeof g.fillText !== 'function') throw new Error('nocanvas');
    return { cv: cv, g: g };
  }
  function blobOf(cv, type, q) {
    return new Promise(function (res, rej) { try { cv.toBlob(function (b) { if (b && b.size) res(b); else rej(new Error('blob')); }, type, q); } catch (e) { rej(e); } });
  }
  /* 글 줄 나누기 — 띄어쓰기 단위 · 너무 긴 낱말은 글자 단위 · 넘치면 … */
  function lines(g, text, maxW, max) {
    var out = [], line = '';
    String(text || '').replace(/\s+/g, ' ').trim().split(' ').forEach(function (wd) {
      var t = line ? line + ' ' + wd : wd;
      if (g.measureText(t).width <= maxW) { line = t; return; }
      if (line) out.push(line);
      line = '';
      wd.split('').forEach(function (ch) { if (g.measureText(line + ch).width > maxW) { out.push(line); line = ch; } else line += ch; });
    });
    if (line) out.push(line);
    if (out.length > max) { out = out.slice(0, max); out[max - 1] = out[max - 1].replace(/.$/, '…'); }
    return out;
  }
  function txt(g, s, x, y, size, weight, color, align) {
    g.font = (weight || 500) + ' ' + size + 'px ' + FONT; g.fillStyle = color || '#fff'; g.textAlign = align || 'center'; g.textBaseline = 'alphabetic';
    g.fillText(s, x, y);
  }
  function bg(g, W, H) {
    var gr = g.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, '#1B1240'); gr.addColorStop(0.55, '#33208A'); gr.addColorStop(1, '#5B42D6');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.globalAlpha = 0.08; g.fillStyle = '#fff';
    g.beginPath(); g.arc(W * 0.92, H * 0.08, 260, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(W * 0.05, H * 0.9, 320, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 0.55; g.strokeStyle = GOLD; g.lineWidth = 3; g.strokeRect(44, 44, W - 88, H - 88);
    g.globalAlpha = 1;
    txt(g, '마라톤국어', W / 2, 150, 46, 800, '#fff');
    txt(g, 'MARATHON KOREAN', W / 2, 196, 22, 600, GOLD);
    txt(g, '마라톤국어 · @marathonstudy', W / 2, H - 96, 32, 600, 'rgba(255,255,255,.82)');
  }
  function rule(g, x, y, w) { g.fillStyle = GOLD; g.fillRect(x - w / 2, y, w, 4); }
  function photoBox(g, bm, x, y, w, h) {
    var s = Math.max(w / bm.width, h / bm.height), sw = w / s, sh = h / s;
    g.save(); g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w, h, 28); else g.rect(x, y, w, h);
    g.clip(); g.drawImage(bm, (bm.width - sw) / 2, (bm.height - sh) / 2, sw, sh, x, y, w, h); g.restore();
    g.strokeStyle = GOLD; g.lineWidth = 4; g.strokeRect(x, y, w, h);
  }
  /* ---------- 20261222f(migration-191) — 개인 카드 새 디자인(판 2) ----------
     맨 위 한 줄 「🏆 12월 3주 · 지문장악왕 · 이름」 → 선정된 과제 사진이 카드 면적의 약 63%(980×1330 · 페이지 전체가 보이게 contain · 2장이면 나란히)
     → 맨 아래 작은 글씨로 「~왕의 기준」 · 외부용 이유 · 1080×1920 · Pretendard · 이모지 · 문자용 JPG 200KB 미만 그대로 · 사진이 없으면 예전 모양 */
  var CARD_V = 3, PH = { x: 50, y: 262, w: 980, h: 1330, gap: 12 };
  function wk2(r) { var w = weekNo(r.to); return w.m + '월 ' + w.n + '주'; }
  function fitLine(g, s, maxW, size, weight, min) {
    var z = size;
    for (; z > (min || 30); z -= 2) { g.font = weight + ' ' + z + 'px ' + FONT; if (g.measureText(s).width <= maxW) break; }
    return z;
  }
  function photoFit(g, bm, x, y, w, h) {
    g.save(); g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w, h, 24); else g.rect(x, y, w, h);
    g.fillStyle = '#fff'; g.fill(); g.clip();
    var s = Math.min(w / bm.width, h / bm.height), dw = bm.width * s, dh = bm.height * s;
    g.drawImage(bm, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    g.restore();
    g.strokeStyle = GOLD; g.lineWidth = 4; g.strokeRect(x, y, w, h);
  }
  function drawOne(o, bms) {
    var list = (Array.isArray(bms) ? bms : bms ? [bms] : []).filter(Boolean).slice(0, 2);
    if (!list.length) return drawPlain(o, null);
    var c = canvasOf(CARD.W, CARD.H), g = c.g, W = CARD.W, H = CARD.H;
    var gr = g.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, '#1B1240'); gr.addColorStop(0.55, '#33208A'); gr.addColorStop(1, '#5B42D6');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.globalAlpha = 0.55; g.strokeStyle = GOLD; g.lineWidth = 3; g.strokeRect(28, 28, W - 56, H - 56); g.globalAlpha = 1;
    var top = '🏆 ' + o.week + ' · ' + o.award + ' · ' + o.name;
    txt(g, top, W / 2, 168, fitLine(g, top, W - 120, 60, 800, 34), 800, '#fff');
    txt(g, o.cls, W / 2, 224, 30, 500, 'rgba(255,255,255,.72)');
    if (list.length === 1) photoFit(g, list[0], PH.x, PH.y, PH.w, PH.h);
    else { var hw = (PH.w - PH.gap) / 2; photoFit(g, list[0], PH.x, PH.y, hw, PH.h); photoFit(g, list[1], PH.x + hw + PH.gap, PH.y, hw, PH.h); }
    /* 20261224a — 사진 아래 근거 페이지 이름(「근거: 12/18 사진 2」) */
    var y = PH.y + PH.h + 56;
    if (o.evd) { txt(g, '근거: ' + o.evd, W / 2, PH.y + PH.h + 40, 24, 600, GOLD); y += 28; }
    g.font = '500 26px ' + FONT;
    lines(g, o.std || '', W - 160, 2).forEach(function (l) { txt(g, l, W / 2, y, 26, 500, 'rgba(255,255,255,.78)'); y += 36; });
    y += 8;
    g.font = '600 30px ' + FONT;
    lines(g, '→ ' + (o.ext || ''), W - 160, 2).forEach(function (l) { txt(g, l, W / 2, y, 30, 600, '#fff'); y += 42; });
    txt(g, '마라톤국어 · @marathonstudy', W / 2, H - 58, 26, 600, GOLD);
    return c.cv;
  }
  /* 사진이 없을 때 — 예전 개인 카드 */
  function drawPlain(o, bm) {
    var c = canvasOf(CARD.W, CARD.H), g = c.g, W = CARD.W;
    bg(g, W, CARD.H);
    txt(g, '🏆', W / 2, 370, 130, 400, '#fff');
    txt(g, o.week, W / 2, 470, 44, 700, GOLD);
    txt(g, o.award, W / 2, 590, 112, 800, '#fff');
    txt(g, o.cls, W / 2, 668, 38, 500, 'rgba(255,255,255,.75)');
    txt(g, o.name, W / 2, 830, 124, 800, '#fff');
    rule(g, W / 2, 890, 180);
    txt(g, '정석 포인트', W / 2, 960, 36, 700, GOLD);
    g.font = '500 30px ' + FONT;
    var sl = lines(g, o.std || '', W - 220, 3);
    sl.forEach(function (l, i) { txt(g, l, W / 2, 1020 + i * 44, 30, 500, 'rgba(255,255,255,.8)'); });
    g.font = '600 42px ' + FONT;
    lines(g, o.ext, W - 220, 3).forEach(function (l, i) { txt(g, l, W / 2, 1060 + sl.length * 44 + i * 62, 42, 600, '#fff'); });
    if (bm) photoBox(g, bm, 190, 1420, 700, 330);
    return c.cv;
  }
  /* 반 전체 카드 — 두 수상자 · 정석 포인트 · 다음 주 주인공은 누구? */
  function drawClass(o) {
    var c = canvasOf(CARD.W, CARD.H), g = c.g, W = CARD.W, y = 330;
    bg(g, W, CARD.H);
    txt(g, '🏆 ' + o.week + ' 우수자', W / 2, y, 64, 800, '#fff');
    txt(g, o.cls, W / 2, y + 70, 38, 500, 'rgba(255,255,255,.75)');
    y += 170;
    o.list.forEach(function (p) {
      txt(g, p.icon + ' ' + p.award, W / 2, y, 50, 700, GOLD);
      txt(g, p.name, W / 2, y + 110, 96, 800, '#fff');
      g.font = '500 38px ' + FONT;
      lines(g, p.ext, W - 240, 3).forEach(function (l, i) { txt(g, l, W / 2, y + 180 + i * 58, 38, 500, '#fff'); });
      y += 470;
    });
    rule(g, W / 2, y - 60, 180);
    txt(g, '정석 포인트', W / 2, y + 10, 36, 700, GOLD);
    g.font = '500 28px ' + FONT;
    var yy = y + 66;
    [STD.text, STD.wrong].forEach(function (s) { lines(g, s, W - 200, 3).forEach(function (l) { txt(g, l, W / 2, yy, 28, 500, '#fff'); yy += 42; }); yy += 14; });
    txt(g, '다음 주 주인공은 누구?', W / 2, Math.max(CARD.H - 170, yy + 60), 64, 800, GOLD);
    return c.cv;
  }
  /* 문자 첨부용 — 720×1280 JPG · 200KB 이하가 될 때까지 화질을 낮춤 */
  function jpgSmall(cv) {
    var s = canvasOf(CARD.MW, CARD.MH);
    s.g.drawImage(cv, 0, 0, CARD.MW, CARD.MH);
    var qs = [0.86, 0.78, 0.7, 0.62, 0.54, 0.46, 0.38];
    return (function next(i) {
      return blobOf(s.cv, 'image/jpeg', qs[i]).then(function (b) { return b.size <= CARD.MMS || i === qs.length - 1 ? (b.size <= CARD.MMS ? b : Promise.reject(new Error('big'))) : next(i + 1); });
    })(0);
  }
  /* 선정된 과제 사진 — 후보의 fids(그 종류 사진 최대 2장 · 191) · 없으면 fid 한 장 · 원본을 함수 sub-view 로(읽기만) */
  function photoIds(r) {
    var cd = candOf(r, r.picked);
    var ids = cd && Array.isArray(cd.fids) && cd.fids.length ? cd.fids : cd && Array.isArray(cd.pgs) && cd.pgs.length ? cd.pgs : cd && cd.fid ? [cd.fid] : [];
    return ids.slice(0, 2);
  }
  function photoBitmaps(r) {
    var ids = photoIds(r), fns = sb() && sb().functions;
    if (!ids.length || !fns || typeof createImageBitmap !== 'function') return Promise.resolve([]);
    return ids.reduce(function (p, id) {
      return p.then(function (out) {
        return Promise.resolve(fns.invoke('sub-view', { body: { action: 'img', id: id } })).then(function (x) {
          var b = x && x.data; return b && typeof b.size === 'number' && b.size ? createImageBitmap(b) : null;
        }).then(function (bm) { if (bm) out.push(bm); return out; }, function () { return out; });
      });
    }, Promise.resolve([]));
  }
  function oneInfo(r) { return { week: wk2(r), award: RK[r.kind][1], cls: r.class, name: r.picked_name || nameOf(r.picked), ext: reasonOf(r, r.picked), std: STD[r.kind] || '', evd: (candOf(r, r.picked) || {}).evd || '' }; }
  /* 개인 카드 — 과제 사진을 크게 넣음 · 20261223b: 사진을 못 받으면(사진 없음 · 브라우저가 막음) 카드를 만들지 않음(nophoto) — 사진 없는 카드는 절대 안 나감 */
  function cardFiles(r) {
    return fontsReady().then(function () { return photoBitmaps(r); }).then(function (bms) {
      if (!bms.length) throw new Error('nophoto');
      var cv = drawOne(oneInfo(r), bms);
      return blobOf(cv, 'image/png').then(function (png) { return jpgSmall(cv).then(function (jpg) { return { png: png, jpg: jpg }; }); });
    });
  }
  function cardStored(r) { return !!(r && r.x && r.x.card_jpg && r.x.card_sid === r.picked); }
  /* 예전 디자인 카드(191 뒤 card_v 칸이 있을 때만 · 없으면 다시 만들지 않음) */
  function cardOld(r) { return !!(r && r.x && r.x.card_v != null && (+r.x.card_v || 0) < CARD_V); }
  function cardSave(r, files) {
    var stg = sb() && sb().storage;
    if (!stg || !r || r.status !== 'picked' || !r.picked) return Promise.reject(new Error('nostorage'));
    var pre = String(r.lesson).slice(0, 10) + '/' + r.id + '-' + r.picked;
    return (files ? Promise.resolve(files) : cardFiles(r)).then(function (f) {
      var up = function (p, b, t) { return Promise.resolve(stg.from(CARD.BUCKET).upload(p, b, { contentType: t, upsert: true })).then(function (x) { if (x && x.error) throw new Error(x.error.message || 'upload'); }); };
      return up(pre + '.png', f.png, 'image/png').then(function () { return up(pre + '.jpg', f.jpg, 'image/jpeg'); })
        .then(function () { return sb().rpc('king_card_set2', { p_id: +r.id, p_sid: r.picked, p_png: pre + '.png', p_jpg: pre + '.jpg', p_v: CARD_V }); })
        .then(function (x) { return x && x.error ? sb().rpc('king_card_set', { p_id: +r.id, p_sid: r.picked, p_png: pre + '.png', p_jpg: pre + '.jpg' }) : x; })      /* 191 전 */
        .then(function (x) { if (x.error || !x.data || !x.data.ok) throw new Error('set'); return f; });
    });
  }
  /* [승인] 뒤 — 개인 카드를 만들어 저장 (승인은 그대로 · 실패해도 [카드 받기]에서 다시) */
  function cardAfterPick(id) {
    var r = rowById(id);
    if (!r || !r.report || r.status !== 'picked' || !(sb() && sb().storage)) return Promise.resolve();
    return cardSave(r).then(function () { toast('수상 카드를 만들어 저장했어요 — 축하 문자에 붙어 가요', 'good'); return load(); },
      function (e) { toast(e && e.message === 'nophoto' ? '사진이 없어 수상 카드를 만들지 않았어요 — 발송 보류(사진 없는 카드는 안 나가요)' : '수상 카드를 만들지 못했어요 — [🖼 카드 받기]에서 다시 만들 수 있어요', 'bad'); });
  }
  /* 20261222d(migration-189) — 월요일 10시 자동 승인 줄은 카드가 없음(서버에서는 같은 모양을 못 만듦) → 직원이 코치룸을 열면 이 브라우저가 대신 만들어 저장
     이번 주 보고서 · 자동 승인 · 카드 없음 · 축하 문자 전 · 한 번 열 때 줄마다 한 번만 · 실패해도 조용히(문자는 카드 없이 나감) */
  var autoTried = {};
  function autoCards() {
    var w = reportWeek(), stg = sb() && sb().storage;
    if (!w || !stg) return Promise.resolve();
    /* 20261222f — 이번 주 카드가 예전 디자인이면 새 디자인으로 다시(다시 승인할 필요 없음 · 같은 파일에 덮어씀 · 이미 보낸 링크도 새 카드를 보여 줌) */
    var key = function (r) { return r.id + ':' + r.picked + ':' + CARD_V; };
    var todo = w.rows.filter(function (r) {
      return r.status === 'picked' && r.picked && !autoTried[key(r)] &&
        ((r.auto && !cardStored(r) && !((r.sms_n || 0) > 0)) || (cardStored(r) && cardOld(r)));
    });
    if (!todo.length) return Promise.resolve();
    todo.forEach(function (r) { autoTried[key(r)] = true; });
    return todo.reduce(function (p, r) { return p.then(function () { return cardSave(r).then(function () { return true; }, function () { return false; }); }); }, Promise.resolve())
      .then(function () { return load(); });
  }
  function cardPanel(c) {
    if (!cardOpen[c.cls] || !appSent(c)) return '';
    var rows = pickedOf(c);
    return '<div class="kr-post kr-card"><p class="kr-swap__t">수상 카드 — 앱 발표 글에는 「반 전체 카드 1장 + 원본 사진 2장([📷 사진 받기])」 · 개인 카드는 축하 문자에 붙어 가요</p>' +
      '<div class="kr-after"><button type="button" class="btn btn--sm btn--primary" data-kr-cardcls="' + esc(c.cls) + '">반 전체 카드 받기</button></div>' +
      '<ul class="kr-sms__to">' + rows.map(function (r) {
        return '<li>' + RK[r.kind][0] + ' ' + RK[r.kind][1] + ' · <b>' + nameHtml({ id: r.picked, name: r.picked_name || '' }) + '</b> ' + (!sendable(r) ? '<span class="kg-need">' + holdWhy(r) + '</span>' : cardStored(r) && !cardOld(r) ? '<span class="kg-done">✓ 저장됨</span>' : '<span class="kg-need">아직 저장 안 됨</span>') +
          ' <button type="button" class="btn btn--sm" data-kr-cardone="' + r.id + '">개인 카드 받기</button></li>';
      }).join('') + '</ul></div>';
  }
  function cardOneGet(id) {
    var r = rowById(id); if (!r) return;
    var file = (r.picked_name || '학생') + '_' + RK[r.kind][1] + '_카드.png';
    cardFiles(r).then(function (f) {
      save(f.png, file);
      if (!cardStored(r)) return cardSave(r, f).then(function () { toast('개인 카드를 받고 저장했어요', 'good'); return load(); }, function () { toast('카드는 받았지만 저장하지 못했어요', 'bad'); });
      toast('개인 카드를 받았어요', 'good');
    }, function (e) { toast(e && e.message === 'nophoto' ? '사진이 없어 카드를 만들지 않았어요 — 발송 보류' : '카드를 만들지 못했어요 — 이 브라우저에서 그림을 만들 수 없어요', 'bad'); });
  }
  /* 20261225a — [📦 사진 · 카드 한 번에(zip)] — 발표 글(txt) · 원본 사진 · 반 전체 카드 · 개인 카드를 파일 하나로(압축 없이 묶기 · 이름 UTF-8) */
  var zp = {};
  var CRC = (function () { var t = [], c, n, k; for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u) { var c = 0xFFFFFFFF; for (var i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function bytesOf(b) { return b.arrayBuffer ? b.arrayBuffer().then(function (x) { return new Uint8Array(x); }) : new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { res(new Uint8Array(fr.result)); }; fr.onerror = rej; fr.readAsArrayBuffer(b); }); }
  function zipOf(files) {
    return Promise.all(files.map(function (f) { return bytesOf(f.blob); })).then(function (datas) {
      var enc = new TextEncoder(), parts = [], cen = [], off = 0, used = {};
      var u16 = function (v) { return [v & 255, (v >>> 8) & 255]; }, u32 = function (v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; };
      files.forEach(function (f, i) {
        var nm = f.name, k = 2; while (used[nm]) { nm = f.name.replace(/(\.[^.]+)?$/, '_' + (k++) + '$1'); } used[nm] = 1;
        var name = enc.encode(nm), d = datas[i], crc = crc32(d);
        var head = [].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(d.length), u32(d.length), u16(name.length), u16(0));
        parts.push(new Uint8Array(head), name, d);
        cen.push(new Uint8Array([].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(d.length), u32(d.length), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(off))), name);
        off += head.length + name.length + d.length;
      });
      var csize = cen.reduce(function (a, x) { return a + x.length; }, 0);
      var end = new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(csize), u32(off), u16(0)));
      return new Blob(parts.concat(cen, [end]), { type: 'application/zip' });
    });
  }
  function zipGet(name) {
    var c = clsOf(name), rows = c ? pickedOf(c) : [];
    if (!rows.length || zp[name]) return Promise.resolve();
    if (!appSent(c)) { toast('발송 후 사용 — 학생에게 축하 문자가 나간 뒤 받을 수 있어요', 'bad'); return Promise.resolve(); }
    zp[name] = true; paint(name);
    var files = [{ name: '발표글.txt', blob: new Blob([postText(c).replace(/\n/g, '\r\n')], { type: 'text/plain;charset=utf-8' }) }], wk = wkLabel(rows[0]).replace(/\s+/g, ''), bad = 0;
    return getPhotos(name, files).then(function () {
      bad += files.miss || 0;
      var list = ['wrong', 'text'].map(function (k) { return rows.find(function (r) { return r.kind === k; }); }).filter(Boolean).map(function (r) {
        return { icon: RK[r.kind][0], award: RK[r.kind][1], name: r.picked_name || nameOf(r.picked), ext: reasonOf(r, r.picked) };
      });
      return fontsReady().then(function () { return blobOf(drawClass({ week: wkLabel(rows[0]), cls: name, list: list }), 'image/png'); })
        .then(function (png) { files.push({ name: '반전체카드.png', blob: png }); }, function () { bad++; });
    }).then(function () {
      return rows.reduce(function (p, r) { return p.then(function () { return cardFiles(r).then(function (f) { files.push({ name: (r.picked_name || '학생') + '_' + RK[r.kind][1] + '_카드.png', blob: f.png }); }, function () { bad++; }); }); }, Promise.resolve());
    }).then(function () { return zipOf(files); }).then(function (z) {
      save(z, name + '_' + wk + '_앱공지.zip');
      toast('파일 ' + files.length + '개를 한 번에 받았어요(발표 글 · 사진 · 카드)' + (bad ? ' — 못 넣은 것 ' + bad + '개' : ''), bad ? 'bad' : 'good');
    }, function () { toast('묶지 못했어요 — [📷 사진 받기] · [🖼 카드 받기]로 따로 받아 주세요', 'bad'); })
      .then(function () { zp[name] = false; paint(name); });
  }
  function appPostSet(name, on) {
    var c = clsOf(name), r = c && (c.rows.wrong || c.rows.text);
    if (!r) return;
    Promise.resolve(sb().rpc('king_post_set', { p_class: name, p_sat: String(r.lesson).slice(0, 10), p_on: on })).then(function (x) {
      var d = x && x.data;
      if (x.error || !d || !d.ok) { toast(d && d.reason === 'notsent' ? '아직 발송이 끝나지 않았어요 — 발송 뒤에 체크해 주세요' : '앱 공지 올림을 저장하지 못했습니다 (migration-210 확인)', 'bad'); return; }
      toast(on ? '앱 공지 올림으로 표시했어요' : '앱 공지 올림 표시를 풀었어요', 'good');
      return load();
    });
  }
  function cardClassGet(name) {
    var c = clsOf(name), rows = c ? pickedOf(c) : [];
    if (!rows.length) return;
    var order = ['wrong', 'text'], list = order.map(function (k) { return rows.find(function (r) { return r.kind === k; }); }).filter(Boolean).map(function (r) {
      return { icon: RK[r.kind][0], award: RK[r.kind][1], name: r.picked_name || nameOf(r.picked), ext: reasonOf(r, r.picked) };
    });
    fontsReady().then(function () { return blobOf(drawClass({ week: wkLabel(rows[0]), cls: name, list: list }), 'image/png'); }).then(function (png) {
      save(png, name + '_' + wkLabel(rows[0]).replace(/\s+/g, '') + '_반전체카드.png'); toast('반 전체 카드를 받았어요 — 앱 발표 글에 원본 사진 2장과 함께 올리세요', 'good');
    }, function () { toast('카드를 만들지 못했어요 — 이 브라우저에서 그림을 만들 수 없어요', 'bad'); });
  }
  /* ---------- [지금 만들기] (원장만 · 20261218l · migration-174) — 이번 주(월 ~ 금) 보고서를 지금 · 대상 반을 하나씩 끝까지
     승인 안 된 초안만 새로 계산해 덮어씀 · 승인됨 · 이번 주 없음 · 축하 문자 보낸 줄은 그대로 · 토요일 0시 자동 실행이 그날 제출분까지 넣어 다시 만듦 ---------- */
  var mk = { busy: false, msg: '', err: false };
  /* 이번 주 토요일 — 월 ~ 금이면 다가오는 토요일 · 토요일이면 오늘 · 일요일이면 어제 (KST) */
  function thisSat() {
    var t = new Date(Date.now() + 9 * 3600000), dow = t.getUTCDay();
    var add = dow === 6 ? 0 : dow === 0 ? -1 : 6 - dow;
    return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() + add)).toISOString().slice(0, 10);
  }
  function mkHtml() {
    if (!st.owner) return '';
    var sat = thisSat(), from = new Date(Date.parse(sat + 'T00:00:00Z') - 5 * 864e5).toISOString().slice(0, 10), fri = new Date(Date.parse(sat + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);
    return '<div class="kr-mk"><button type="button" class="btn btn--sm" data-kr-make' + (mk.busy ? ' disabled' : '') + '>' + (mk.busy ? '만드는 중…' : '지금 만들기') + '</button>' +
      '<span class="muted-note num">원장만 · ' + md(from) + '~' + md(fri) + ' 주 · 승인 안 된 초안만 새로 · 토요일 0시에 그날 제출분까지 넣어 다시 만들어요</span>' +
      (mk.msg ? '<p class="' + (mk.err ? 'cs-err' : 'fa-fs__res') + '" role="status">' + esc(mk.msg) + '</p>' : '') + '</div>';
  }
  function makeNow() { runWeek(thisSat(), mk, function () { paint(); }, false); }
  /* 20261222f(migration-191) — [이번 주 다시 판정](원장 · 🧭 판정 예시 사진 칸) — 가장 최근 보고서 주(토요일)를 새 기준 · 예시로
     king-pick 이 예시가 바뀐 · 예전 형식(v2) 판정을 다시 봄 · 승인된 줄은 그대로(확인 안 되면 ⚠ 경고만 · king_weeks.conf) */
  var rj = { busy: false, msg: '', err: false };
  function rejudge(after) {
    var w = st.sql ? reportWeek() : null;
    if (!st.owner) { toast('원장 계정만 다시 판정할 수 있어요', 'bad'); return; }
    if (!w) { toast('다시 판정할 보고서 주가 없어요', 'bad'); return; }
    runWeek(String(w.lesson).slice(0, 10), rj, function () { paint(); if (after) after(); }, true);
  }
  function runWeek(sat, mk, paint, re) {
    var fns = sb() && sb().functions;
    if (!fns || mk.busy || !st.owner) return;
    mk.busy = true; mk.err = false; mk.msg = '대상 반 찾는 중…'; rp.open = true; paint();
    Promise.resolve(sb().rpc('king_report_targets', { p_sat: sat })).then(function (r) {
      var list = r && !r.error && Array.isArray(r.data) ? r.data : null;
      if (!list) { mk.busy = false; mk.err = true; mk.msg = '대상 반을 찾지 못했습니다 — migration-174 SQL 을 먼저 실행해 주세요(원장 계정만)'; paint(); return; }
      if (!list.length) { mk.busy = false; mk.msg = '이번 주 보고서 대상 반이 없어요(이달 관리 대상 온라인 마라톤 반 · 종강 전 현강 정규반)'; paint(); return; }
      var done = 0, fail = 0, aiFail = '', photoFail = 0, nokey = false;
      (function next(k) {
        var c = list[k];
        if (!c) {
          mk.busy = false; mk.err = !!fail;
          mk.msg = (re ? '다시 판정했어요(승인된 줄은 그대로 · 맞지 않으면 ⚠) — 반 ' : '다 만들었어요 — 반 ') + done + '개' + (fail ? ' · 실패 ' + fail + '개(한 번 더 누르면 그 반만 다시)' : '') + (photoFail ? ' · 사진 계산 실패로 정시 · 앱 점수만 본 반 ' + photoFail + '개(⚠ 표시)' : '') + (aiFail ? ' · AI 일부 실패(' + aiFail + ') — ⚠ 표시된 학생은 내부 근거에 이유가 있어요' : '') +
            (nokey ? ' · ⚠ AI 키(ANTHROPIC_API_KEY)가 함수에 없어 사진 판단을 못 했어요 — Supabase → Edge Functions → Secrets 확인' : '');
          if (nokey) mk.err = true;
          toast(mk.msg, fail || nokey ? 'bad' : 'good');
          paint(); load(); return;
        }
        /* 20261219a — 반 하나를 여러 단계로(한 번에 학생 2명씩 사진) · done 이 될 때까지 · 단계가 실패하면 그 반은 마무리(정시 · 앱 점수 · 「사진 계산 실패」) */
        var call = function (fin) { return fns.invoke('king-pick', { body: { action: 'calc', class: c.class, lesson: sat, report: true, finish: !!fin } }).then(function (x) { return (x && x.data) || {}; }, function () { return {}; }); };
        (function step(n) {
          mk.msg = (k + 1) + ' / ' + list.length + ' 반 만드는 중 — ' + c.class + (n ? ' · 사진 보는 중 ' + n + '단계' : ''); paint();
          call(false).then(function (d) {
            if (d.ok && d.aiFail) aiFail = d.aiFail;
            if (d.ok && d.nokey) nokey = true;      /* 20261219f — AI 키가 없으면 분명히 알림 */
            if (d.ok && (d.done || n >= 40)) { if (d.done) { done++; next(k + 1); } else call(true).then(function (e) { if (e.ok) done++; else fail++; next(k + 1); }); return; }
            if (d.ok) { step(n + 1); return; }
            call(true).then(function (e) { if (e.ok) { done++; photoFail++; } else fail++; next(k + 1); });     /* 계산 한도 등으로 실패 → 사진 없이 마무리 */
          });
        })(0);
      })(0);
    }, function () { mk.busy = false; mk.err = true; mk.msg = '대상 반을 찾지 못했습니다'; paint(); });
  }
  var GUIDE = '지문장악왕: 문제 없이 상자 안에 직접 정리한 페이지가 있어야 합니다. 오답정리왕: 문제 페이지에 틀린 이유·깨달음을 직접 쓴 사진이 있어야 합니다.';
  var EMPTY_TAB = { 'class': '이번 주 현강 반은 우수자 대상 과제가 없어요(개강 전 주 등)', online: '이번 주 온라인 반 우수자 보고서가 없어요' };
  function reportHtml(tab) {
    tab = tab === 'class' || tab === 'online' ? tab : (rp.tab || '');
    rp.tab = tab;
    var w = weekFor(tab);
    if (st.sql && tab && (!w || !w.classes.length)) {
      /* 이 탭에 대상 반이 없음 — 한 줄 + 공통(지금 만들기 · AI 비용 · PDF 재판정 · 자동 발송 설정) */
      return '<section class="kr" id="krHost" aria-label="이번 주 우수자 보고서"><details class="kr-d"' + (rp.open ? ' open' : '') + '><summary class="kr-s">🏆 이번 주 우수자 보고서 <span class="kg-s__n kr-none">' + esc(EMPTY_TAB[tab]) + '</span></summary>' +
        '<div class="kr-b"><p class="panel__hint kr-none-t">' + esc(EMPTY_TAB[tab]) + '</p>' + mkHtml() + pdfHtml(w) + autoCfgHtml() + '</div></details></section>';
    }
    if (!w) return st.sql && st.owner ? '<section class="kr" id="krHost" aria-label="이번 주 우수자 보고서"><details class="kr-d"' + (rp.open ? ' open' : '') + '><summary class="kr-s">🏆 이번 주 우수자 보고서 <span class="kg-s__n">아직 없음 · 토요일 0시에 자동</span></summary><div class="kr-b">' + mkHtml() + '</div></details></section>'
      : '<section class="kr" id="krHost" hidden></section>';
    var pend = w.rows.filter(function (r) { return r.status === 'open' || r.status === 'none'; }).length;
    var open = rp.open == null ? !!pend : rp.open;
    return '<section class="kr" id="krHost" aria-label="이번 주 우수자 보고서"><details class="kr-d"' + (open ? ' open' : '') + '><summary class="kr-s">🏆 이번 주 우수자 보고서 <span class="kg-s__n num">' + md(w.from) + '~' + md(w.to) + '(월~금) · 반 ' + w.classes.length + '개</span>' +
      (pend ? ' <span class="kg-need">승인 필요 ' + pend + '</span>' : ' <span class="kg-done">✓ 모두 정함</span>') + '</summary>' +
      '<div class="kr-b"><p class="panel__hint kr-hint">토요일 0시에 AI 가 만든 초안이에요 — 사람이 승인하기 전엔 학생에게 아무것도 가지 않아요. 월요일 10시까지 손대지 않으면 1순위로 자동 승인돼요(한 주에 한 학생 한 상 · 후보 순서 그대로). 점수 = 정시 제출 꾸준함(가장 큼) + 앱 두 점수(100 이 흔해 보조) + 사진 빼곡함 + AI(오답정리 1 · 2단계 필수 · 3단계 가산) · 한 번도 안 받은 학생 → 가장 오래전 수상자 순 · 한 주에 한 학생 한 상.</p>' +
      '<p class="kr-guide" role="note">' + GUIDE + '</p>' + mkHtml() + pdfHtml(w) + chHtml(w) + autoCfgHtml() + w.classes.map(classBlock).join('') + '</div></details></section>';
  }

  function loadKids(cls) {
    if (rp.kids[cls] || rp.kidsBusy[cls] || !sb()) return;
    rp.kidsBusy[cls] = true;
    Promise.resolve(sb().rpc('king_class_students', { p_class: cls })).then(function (r) {
      rp.kidsBusy[cls] = false; rp.kids[cls] = (r && !r.error && r.data) || []; paint(cls);
    }, function () { rp.kidsBusy[cls] = false; rp.kids[cls] = []; paint(cls); });
  }
  function skip(id, on) {
    Promise.resolve(sb().rpc('king_skip', { p_id: +id, p_on: !!on })).then(function (x) {
      if (x.error || !x.data || !x.data.ok) { toast('바꾸지 못했습니다', 'bad'); return; }
      rp.swap[String(id)] = false;
      toast(on ? '「이번 주 없음」으로 정했습니다' : '다시 후보로 돌렸습니다', 'good');
      return load();
    });
  }
  function extSave(id, sid) {
    var r = rowById(id), key = id + ':' + sid, ta = document.querySelector('[data-kr-extta="' + key + '"]');
    if (!r || !ta) return;
    var bad = ta.value.match(BANNED);
    if (bad) { toast('학생 · 학부모에게 나가는 글이라 「' + bad[0] + '」 같은 선정 과정 말은 넣을 수 없어요', 'bad'); return; }
    Promise.resolve(sb().rpc('king_ext_set', { p_id: +id, p_sid: sid, p_text: ta.value })).then(function (x) {
      var d = x && x.data;
      if (x.error || !d || !d.ok) { toast(d && d.reason === 'sent' ? '축하 문자를 보낸 뒤라 고칠 수 없어요' : '외부용 이유를 저장하지 못했습니다 (migration-176 확인)', 'bad'); return; }
      rp.ext[key] = false; toast(d.text ? '외부용 이유를 저장했습니다 — 발표 글 · 카드 · 축하 문자에 이 문장이 들어가요' : 'AI 가 쓴 문장으로 돌렸습니다', 'good');
      return load();
    });
  }
  function rowById(id) { return st.rows.find(function (r) { return String(r.id) === String(id); }); }
  function pick(id, sid) {
    var r = rowById(id);
    return Promise.resolve(sb().rpc('king_pick', { p_id: +id, p_student: sid || null })).then(function (x) {
      var why = x.data && x.data.reason;
      if (x.error || !x.data || !x.data.ok) { toast((r && r.report ? '승인하지 못했습니다' : '확정하지 못했습니다') + (why === 'class' ? ' — 그 반 학생만 고를 수 있어요' : why === 'dup' ? ' — 같은 주에 다른 상을 받은 학생이에요(한 주에 한 상만)' : ''), 'bad'); return; }
      st.other[String(id)] = false; rp.swap[String(id)] = false;
      if (r && r.report) toast(sid ? '승인했습니다 — 학생 러닝노트에 수상 기록이 생겨요 (축하 문자는 ' + (st.flows ? '[조교 검수 완료] 뒤 [발송하기] 또는 2시간 뒤 자동' : '[조교 검수 완료] 뒤') + ')' : '승인을 풀었습니다', 'good');
      else toast(sid ? '확정했습니다 — 학생 러닝노트 「내 배지」에 쌓여요 (문자는 가지 않아요)' : '확정을 풀었습니다', 'good');
      return load().then(function () { if (sid && r && r.report) return cardAfterPick(id); });
    }).then(function () { if (r) paint(r.class); });
  }
  /* 20261224a(migration-202) — [이 학생으로 바꾸기] · 한 학생 한 상은 경고만(사람이 정함) · 카드는 새 학생으로 다시 */
  function swapTo(id, sid, force) {
    var r = rowById(id);
    return Promise.resolve(sb().rpc('king_swap', { p_id: +id, p_student: sid, p_force: !!force })).then(function (x) {
      var d = x && x.data;
      if (x.error || !d) { toast('바꾸지 못했어요 (migration-202 확인)', 'bad'); return; }
      if (!d.ok && d.reason === 'dup') {
        return Promise.resolve(UI.confirmAsk('같은 주 다른 상 수상자', nameOf(sid) + ' 학생은 이번 주 다른 상을 이미 받았어요(한 학생 한 상 규칙). 그래도 이 학생으로 바꿀까요?', '그래도 바꾸기'))
          .then(function (yes) { if (yes) return swapTo(id, sid, true); });
      }
      if (!d.ok) { toast('바꾸지 못했어요' + (d.reason === 'sent' ? ' — 이미 학생 · 학부모에게 보낸 칸이에요' : d.reason === 'class' ? ' — 그 반 학생만 고를 수 있어요' : ''), 'bad'); return; }
      rp.swap[String(id)] = false;
      toast(nameOf(sid) + ' 학생으로 바꿨어요 — 카드 · 발표 글 · 발송 대상이 새 학생으로 바뀌어요' + (d.retest ? ' · 🔁 이미 시험 발송한 칸이라 다시 시험 발송이 필요해요' : '') + (d.dup ? ' · ⚠ 한 학생 두 상' : ''), 'good');
      return load().then(function () { return cardAfterPick(id); });
    }, function () { toast('바꾸지 못했어요(연결)', 'bad'); }).then(function () { if (r) paint(r.class); });
  }
  /* 20261224e(migration-206) — [조교 검수 완료] — 카드가 없거나 예전 판이면 먼저 만들어 둠(시험 문자에 붙어 가게) · 두 칸 다 끝나면 시험 문자 바로(kick) */
  function kick(r) {
    var fns = sb() && sb().functions;
    if (!fns || !r) return Promise.resolve();
    return Promise.resolve(fns.invoke('king-send', { body: { action: 'kick', sat: String(r.lesson).slice(0, 10), class: r.class } })).then(function () { return load(); }, function () {});
  }
  function cardsFor(cls) {
    var rows = st.rows.filter(function (r) { return r.class === cls && r.report && r.status === 'picked' && r.picked && (!cardStored(r) || cardOld(r)) && photoOk(candOf(r, r.picked)); });
    if (!rows.length || !(sb() && sb().storage)) return Promise.resolve(false);
    return rows.reduce(function (p, r) { return p.then(function () { return cardSave(r).then(function () {}, function () {}); }); }, Promise.resolve()).then(function () { return true; });
  }
  function reviewOk(id) {
    var r = rowById(id);
    return Promise.resolve(sb().rpc('king_review_ok', { p_id: +id })).then(function (x) {
      var d = x && x.data;
      if (x.error || !d || !d.ok) { toast(d && d.reason === 'redo' ? '아직 다시 판정 중이에요 — 끝난 뒤에 검수해 주세요' : d && d.reason === 'open' ? '먼저 승인하거나 [이번 주 없음]을 눌러 주세요' : '검수 표시를 하지 못했어요 (migration-206 확인)', 'bad'); return; }
      var ready = !!(d.flow && d.flow.ready);
      toast(ready ? '조교 검수 완료 — 이 반 두 칸 모두 끝났어요. 원장 시험 번호로 시험 문자가 가고, [발송하기]를 안 누르면 2시간 뒤 자동으로 나가요' : '조교 검수 완료 — 나머지 칸도 검수하면 보낼 수 있어요', 'good');
      return load().then(function () { return cardsFor(r ? r.class : ''); }).then(function (made) { if (ready) return kick(rowById(id) || r); if (made) return load(); });
    }, function () { toast('검수 표시를 하지 못했어요(연결)', 'bad'); }).then(function () { if (r) paint(r.class); });
  }
  function reviewUndo(id) {
    var r = rowById(id);
    return Promise.resolve(sb().rpc('king_review_undo', { p_id: +id })).then(function (x) {
      var d = x && x.data;
      if (x.error || !d || !d.ok) { toast(d && d.reason === 'sent' ? '이미 학생 · 학부모에게 보낸 칸이라 취소할 수 없어요' : '검수를 취소하지 못했어요', 'bad'); return; }
      toast('검수를 취소했어요 — 이 반은 다시 검수할 때까지 안 나가요', 'good');
      return load();
    }, function () { toast('검수를 취소하지 못했어요(연결)', 'bad'); }).then(function () { if (r) paint(r.class); });
  }
  var GO_WHY = { review: '두 칸 모두 조교 검수 완료가 필요해요', night: '밤 10시 ~ 아침 8시에는 보낼 수 없어요(자동은 아침 9시)', nothing: '보낼 수상자가 없어요(이미 보냈거나 사진 없음)', auth: '직원 로그인이 필요해요' };
  function goSend(name) {
    var c = clsOf(name), r = c && (c.rows.wrong || c.rows.text), f = c && flowOf(c), fns = sb() && sb().functions;
    if (!r || !f || !fns) return Promise.resolve();
    var who = pickedOf(c).filter(sendable).map(function (x) { return RK[x.kind][1] + ' ' + (x.picked_name || ''); }).join(' · ');
    var quiet = !!(f.hy && f.quiet);      /* 20261227m(migration-236) — 현강 · 축하 문자 꺼짐: 문자 없이 학생 화면에 지금 발표 */
    var msg = name + ' — ' + (who || '수상자') + (quiet ? '\n현강 축하 문자가 꺼져 있어 문자 없이 학생 · 학부모 화면에 지금 발표합니다' + (hyGiftOn() ? '(현강 기프티콘은 켜져 있어 보냄)' : '(기프티콘 없음)') + '.'
      : '\n학생 · 학부모 축하 문자(카드 첨부)와 기프티콘을 지금 바로 보냅니다. 보낸 뒤에는 바꾸거나 취소할 수 없어요.');
    return Promise.resolve(UI.confirmAsk(quiet ? '지금 발표' : '지금 실제 발송', msg, quiet ? '발표하기' : '발송하기')).then(function (yes) {
      if (!yes) return;
      return Promise.resolve(fns.invoke('king-send', { body: { action: 'go', sat: String(r.lesson).slice(0, 10), class: name } })).then(function (x) {
        var d = x && x.data;
        if (!d || !d.ok) { toast('보내지 못했어요 — ' + (GO_WHY[d && d.reason] || '함수 king-send 배포 · migration-206 확인'), 'bad'); return load(); }
        var cl = (d.classes || [])[0] || {};
        if (quiet && !(+cl.sms || 0) && !(+cl.gift || 0)) { toast('발표했어요 — 학생 · 학부모 화면에 수상이 보여요(문자 없음)', 'good'); return load(); }
        toast('보냈어요 — 축하 문자 ' + (+cl.sms || 0) + '통 · 기프티콘 ' + (+cl.gift || 0) + '장' + (cl.nokeys ? ' (문자 키 없음)' : ''), 'good');
        return load();
      }, function () { toast('보내지 못했어요(연결)', 'bad'); });
    }).then(function () { paint(name); });
  }
  function recheckOk(id) {
    var r = rowById(id);
    return Promise.resolve(sb().rpc('king_recheck_ok', { p_id: +id })).then(function (x) {
      var d = x && x.data;
      if (x.error || !d || !d.ok) { toast(d && d.reason === 'redo' ? '아직 다시 판정 중이에요 — 끝난 뒤에 확인해 주세요' : '확인 표시를 하지 못했어요 (migration-202 확인)', 'bad'); return; }
      toast('다시 확인했어요 — 이제 발송할 수 있어요(카드는 새 근거 사진으로 다시 만들어요)', 'good');
      return load().then(function () { return cardAfterPick(id); });
    }, function () { toast('확인 표시를 하지 못했어요(연결)', 'bad'); }).then(function () { if (r) paint(r.class); });
  }
  /* 사진 넘겨 보기 — 그 주 그 학생 사진 · 쪽 그림 전부(king_week_photos) · 원본은 sub-view 로 읽기만 · 페이지마다 종류 고치기 */
  var VW = null;
  function pageKinds(c) { var o = {}; (c && c.pages || []).forEach(function (p) { if (p && p.f) o[String(p.f)] = { k: p.k, h: !!p.h, s: +p.s || 0 }; }); return o; }
  function viewOpen(id, sid) {
    var r = rowById(id);
    if (!r || !sb()) return Promise.resolve();
    return Promise.resolve(sb().rpc('king_week_photos', { p_class: r.class, p_sat: String(r.lesson).slice(0, 10), p_sid: sid })).then(function (x) {
      var L = x && !x.error && Array.isArray(x.data) ? x.data : null;
      if (!L) { toast('사진 목록을 불러오지 못했어요 (migration-202 확인)', 'bad'); return; }
      if (!L.length) { toast('그 주에 낸 사진이 없어요 — PDF 는 [PDF 쪽] 링크로 봐 주세요', 'bad'); return; }
      var c = (r.ev || []).find(function (e) { return e.sid === sid; }) || candOf(r, sid) || {};
      var at = L.findIndex(function (p) { return String(p.f) === String(c.fid); });
      viewClose();
      VW = { id: id, sid: sid, name: c.name || nameOf(sid), list: L, i: Math.max(0, at), url: {}, k: pageKinds(c) };
      viewPaint();
    }, function () { toast('사진 목록을 불러오지 못했어요', 'bad'); });
  }
  function viewLoad(f) {
    var v = VW, fns = sb() && sb().functions;
    if (!v || v.url[f] !== undefined) return;
    v.url[f] = '';
    if (!fns) { v.url[f] = 'x'; return; }
    Promise.resolve(fns.invoke('sub-view', { body: { action: 'img', id: Number(f) } })).then(function (x) {
      var b = x && x.data;
      if (v !== VW) return;
      v.url[f] = b && typeof b.size === 'number' && b.size && window.URL && URL.createObjectURL ? URL.createObjectURL(b) : 'x';
      viewPaint();
    }, function () { if (v === VW) { v.url[f] = 'x'; viewPaint(); } });
  }
  function viewPaint() {
    if (!VW) return;
    var host = document.getElementById('krView');
    if (!host) {
      host = document.createElement('div'); host.id = 'krView'; host.className = 'kr-view';
      host.setAttribute('role', 'dialog'); host.setAttribute('aria-modal', 'true'); document.body.appendChild(host);
    }
    var p = VW.list[VW.i], f = String(p.f), kk = VW.k[f];
    if (VW.url[f] === undefined) viewLoad(f);
    var u = VW.url[f], lab = md(p.day) + (p.kind === 'page' ? ' PDF ' + (+p.pg || 1) + '쪽' : ' 사진 ' + (+p.n || 1));
    host.setAttribute('aria-label', VW.name + ' 사진 크게 보기');
    host.innerHTML = '<div class="kr-view__box"><p class="kr-view__t"><b>' + nameHtml({ id: VW.sid, name: VW.name }) + '</b> <span class="num">' + (VW.i + 1) + ' / ' + VW.list.length + '</span> · ' + esc(lab) +
      ' · 종류 <b>' + (kk ? esc(KN[kk.k] || kk.k) + (kk.h ? '(선생님)' : '(AI)') : '판정 안 한 페이지') + '</b>' + (kk && (kk.k === 'text' || kk.k === 'wrong') ? ' <span class="num">' + kk.s + '점</span>' : '') + '</p>' +
      '<div class="kr-view__img">' + (u && u !== 'x' ? '<img src="' + esc(u) + '" alt="' + esc(lab) + '">' : '<p class="muted-note">' + (u === 'x' ? '사진을 불러오지 못했어요' : '불러오는 중…') + '</p>') + '</div>' +
      '<div class="kg-acts kr-view__nav"><button type="button" class="btn btn--sm" data-kr-vprev' + (VW.i ? '' : ' disabled') + '>◀ 이전</button>' +
        '<button type="button" class="btn btn--sm" data-kr-vnext' + (VW.i < VW.list.length - 1 ? '' : ' disabled') + '>다음 ▶</button>' +
        '<button type="button" class="btn btn--sm btn--ghost" data-kr-vclose>닫기</button></div>' +
      '<div class="kg-acts kr-view__fix" role="group" aria-label="이 페이지 종류 고치기"><span class="muted-note">이 페이지 종류 고치기</span>' + ['text', 'wrong', 'solve', 'blank'].map(function (k) {
        return '<button type="button" class="btn btn--sm' + (kk && kk.k === k ? ' btn--primary' : '') + '" data-kr-vfix="' + k + '" aria-pressed="' + String(!!(kk && kk.k === k)) + '">' + KN[k] + '</button>';
      }).join('') + '</div></div>';
  }
  function viewClose() {
    if (VW) Object.keys(VW.url).forEach(function (f) { var u = VW.url[f]; if (u && u !== 'x' && window.URL && URL.revokeObjectURL) URL.revokeObjectURL(u); });
    VW = null;
    var h = document.getElementById('krView'); if (h && h.parentNode) h.parentNode.removeChild(h);
  }
  function viewMove(d) { if (!VW) return; VW.i = Math.max(0, Math.min(VW.list.length - 1, VW.i + d)); viewPaint(); }
  /* 페이지 종류 고치기 — 근거 표 바로 반영 · 그 학생만 2분 안에 다시 판정 · 다음 판정 예시 */
  function pageFix(id, sid, f, d, pg, k) {
    var r = rowById(id);
    if (!r || !sb()) return Promise.resolve();
    return Promise.resolve(sb().rpc('king_page_fix_set', { p_class: r.class, p_sat: String(r.lesson).slice(0, 10), p_sid: sid, p_fid: f ? Number(f) : null, p_doc: d ? Number(d) : null, p_pg: pg ? Number(pg) : null, p_kind: k })).then(function (x) {
      var dd = x && x.data;
      if (x.error || !dd || !dd.ok) { toast('페이지 종류를 고치지 못했어요' + (dd && dd.reason === 'photo' ? ' — 그 주 이 학생 사진이 아니에요' : ' (migration-202 확인)'), 'bad'); return; }
      if (VW && f) VW.k[String(f)] = { k: k, h: true, s: (VW.k[String(f)] || {}).s || 0 };
      toast('「' + KN[k] + '」로 고쳤어요 — 이 학생만 2분 안에 다시 판정하고, 다음 판정 예시로도 써요', 'good');
      viewPaint();
      return load();
    }, function () { toast('페이지 종류를 고치지 못했어요(연결)', 'bad'); });
  }
  function calc(cls, lesson) {
    var fns = sb() && sb().functions;
    if (!fns || st.busy[cls]) return;
    st.busy[cls] = true; paint(cls);
    fns.invoke('king-pick', { body: { action: 'calc', class: cls, lesson: lesson } }).then(function (r) {
      var d = (r && r.data) || {};
      st.busy[cls] = false;
      if (!d.ok) toast(d.message || (d.reason === 'time' ? '시간이 모자라 다 못 했어요 — 한 번 더 눌러 주세요' : '후보를 계산하지 못했습니다'), 'bad');
      else toast('후보를 다시 계산했습니다 · 사진 있는 학생 ' + (d.photos || 0) + '명 · 비용 약 $' + (d.cost || 0), 'good');
      return load();
    }, function () { st.busy[cls] = false; toast('후보를 계산하지 못했습니다', 'bad'); paint(cls); });
  }
  function saveCfg(host) {
    var h = host.querySelector('[data-kg-hours]'), on = host.querySelector('[data-kg-on]');
    var p = { auto_hours: Math.max(0, Math.min(72, Math.round(+((h && h.value) || 0)))), on: on ? on.checked : true };
    Promise.resolve(sb().rpc('king_cfg_set', { p: p })).then(function (r) {
      if (r.error) { toast('설정을 저장하지 못했습니다 (원장 계정만)', 'bad'); return; }
      st.cfg = r.data || p;
      toast(p.auto_hours ? p.auto_hours + '시간 안에 안 누르면 1위를 자동 확정합니다' : '자동 확정 끔 — 사람이 확정합니다', 'good');
      paint();
    });
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t.closest) return;
    var b;
    if ((b = t.closest('[data-kg-pick]'))) { pick(b.getAttribute('data-kg-pick'), b.getAttribute('data-kg-sid')); return; }
    if ((b = t.closest('[data-kg-unpick]'))) { pick(b.getAttribute('data-kg-unpick'), null); return; }
    if ((b = t.closest('[data-kg-other]'))) { var r = rowById(b.getAttribute('data-kg-other')); st.other[String(r.id)] = true; paint(r.class); return; }
    if ((b = t.closest('[data-kg-calc]'))) { calc(b.getAttribute('data-kg-calc'), b.getAttribute('data-kg-lesson')); return; }
    /* 이번 주 우수자 보고서 */
    if ((b = t.closest('[data-kr-ok]'))) { pick(b.getAttribute('data-kr-ok'), b.getAttribute('data-kr-sid')); return; }
    if ((b = t.closest('[data-kr-unpick]'))) { pick(b.getAttribute('data-kr-unpick'), null); return; }
    if ((b = t.closest('[data-kr-extedit]'))) { var ek = b.getAttribute('data-kr-extedit') + ':' + b.getAttribute('data-kr-sid'), er = rowById(b.getAttribute('data-kr-extedit')); rp.ext[ek] = !rp.ext[ek]; if (er) paint(er.class); return; }
    if ((b = t.closest('[data-kr-extsave]'))) { extSave(b.getAttribute('data-kr-extsave'), b.getAttribute('data-kr-sid')); return; }
    if ((b = t.closest('[data-kr-skip]'))) { skip(b.getAttribute('data-kr-skip'), true); return; }
    if ((b = t.closest('[data-kr-unskip]'))) { skip(b.getAttribute('data-kr-unskip'), false); return; }
    if ((b = t.closest('[data-kr-swap]'))) {
      var sr = rowById(b.getAttribute('data-kr-swap')), key = String(sr.id);
      rp.swap[key] = !rp.swap[key];
      if (rp.swap[key]) loadKids(sr.class);
      paint(sr.class); return;
    }
    if ((b = t.closest('[data-kr-swapto]'))) { swapTo(b.getAttribute('data-kr-swapto'), b.getAttribute('data-kr-sid'), false); return; }
    if ((b = t.closest('[data-kr-altf]'))) { var ar = rowById(b.getAttribute('data-kr-altf')); if (ar) { rp.altAll[String(ar.id)] = b.getAttribute('data-kr-v') === 'all'; paint(ar.class); } return; }
    if ((b = t.closest('[data-kr-view]'))) { viewOpen(b.getAttribute('data-kr-view'), b.getAttribute('data-kr-sid')); return; }
    if ((b = t.closest('[data-kr-fix]'))) { pageFix(b.getAttribute('data-kr-fix'), b.getAttribute('data-kr-sid'), b.getAttribute('data-kr-f'), b.getAttribute('data-kr-d'), b.getAttribute('data-kr-pg'), b.getAttribute('data-kr-k')); return; }
    if ((b = t.closest('[data-kr-recheck]'))) { recheckOk(b.getAttribute('data-kr-recheck')); return; }
    if ((b = t.closest('[data-kr-review]'))) { reviewOk(b.getAttribute('data-kr-review')); return; }
    if ((b = t.closest('[data-kr-unreview]'))) { reviewUndo(b.getAttribute('data-kr-unreview')); return; }
    if ((b = t.closest('[data-kr-go]'))) { goSend(b.getAttribute('data-kr-go')); return; }
    if ((b = t.closest('[data-kr-giftretry]'))) { if (!b.disabled) giftRetry(b.getAttribute('data-kr-giftretry')); return; }
    if (t.closest('[data-kr-vprev]')) { viewMove(-1); return; }
    if (t.closest('[data-kr-vnext]')) { viewMove(1); return; }
    if (t.closest('[data-kr-vclose]') || (t.id === 'krView')) { viewClose(); return; }
    if ((b = t.closest('[data-kr-vfix]'))) { if (VW) { var vp = VW.list[VW.i]; pageFix(VW.id, VW.sid, vp.f, null, null, b.getAttribute('data-kr-vfix')); } return; }
    if ((b = t.closest('[data-kr-sms]'))) { var sn = b.getAttribute('data-kr-sms'); sm[sn] = sm[sn] || {}; sm[sn].open = !sm[sn].open; paint(sn); return; }
    if ((b = t.closest('[data-kr-cfg]'))) { var cn = b.getAttribute('data-kr-cfg'); sm[cn] = sm[cn] || {}; sm[cn].cfg = !sm[cn].cfg; paint(cn); return; }
    if ((b = t.closest('[data-kr-tplsave]'))) { tplSave(b.getAttribute('data-kr-tplsave')); return; }
    if ((b = t.closest('[data-kr-test]'))) { smsTest(b.getAttribute('data-kr-test')); return; }
    if ((b = t.closest('[data-kr-send]'))) { smsSend(b.getAttribute('data-kr-send')); return; }
    if ((b = t.closest('[data-kr-post]'))) { var pn = b.getAttribute('data-kr-post'); post[pn] = !post[pn]; paint(pn); return; }
    if ((b = t.closest('[data-kr-copy]'))) { copyPost(b.getAttribute('data-kr-copy')); return; }
    if ((b = t.closest('[data-kr-zip]'))) { zipGet(b.getAttribute('data-kr-zip')); return; }
    if ((b = t.closest('[data-kr-apppost]'))) { appPostSet(b.getAttribute('data-kr-apppost'), b.getAttribute('data-kr-on') === '1'); return; }
    if (t.closest('[data-kr-make]')) { makeNow(); return; }
    if (t.closest('[data-kr-pdf]')) { pdfRun(); return; }
    if (t.closest('[data-kr-redo]')) { redoReq(); return; }
    if (t.closest('[data-kr-ev]')) { evReq(); return; }
    if (t.closest('[data-kr-chsw]')) { chSwitch(); return; }
    if (t.closest('[data-kr-chtest]')) { chTest(); return; }
    if (t.closest('[data-kr-chcopy]')) { chCopy(); return; }
    if ((b = t.closest('[data-kr-hold]'))) { holdSet(b.getAttribute('data-kr-hold'), b.getAttribute('data-kr-on') === '1'); return; }
    if (t.closest('[data-kr-acfgsave]')) { autoCfgSave(); return; }
    if (t.closest('[data-kr-hysave]')) { hyCfgSave(); return; }
    if (t.closest('[data-kr-hytest]')) { hyTest(); return; }
    if (t.closest('[data-kr-aphadd]')) { aphoneAdd(); return; }
    if ((b = t.closest('[data-kr-aphdel]'))) { aphoneDel(b.getAttribute('data-kr-aphdel')); return; }
    if ((b = t.closest('[data-kr-photo]'))) { getPhotos(b.getAttribute('data-kr-photo')); return; }
    if ((b = t.closest('[data-kr-card]'))) { var cc = b.getAttribute('data-kr-card'); cardOpen[cc] = !cardOpen[cc]; paint(cc); return; }
    if ((b = t.closest('[data-kr-cardcls]'))) { cardClassGet(b.getAttribute('data-kr-cardcls')); return; }
    if ((b = t.closest('[data-kr-cardone]'))) { cardOneGet(b.getAttribute('data-kr-cardone')); return; }
  });
  document.addEventListener('keydown', function (e) {
    if (!VW) return;
    if (e.key === 'Escape') viewClose(); else if (e.key === 'ArrowLeft') viewMove(-1); else if (e.key === 'ArrowRight') viewMove(1);
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.matches && t.matches('[data-kr-sel]') && t.value) { var sx = rowById(t.getAttribute('data-kr-sel')); if (sx && sx.report) swapTo(sx.id, t.value, false); else pick(t.getAttribute('data-kr-sel'), t.value); return; }
    if (t.matches && t.matches('[data-kg-sel]') && t.value) { pick(t.getAttribute('data-kg-sel'), t.value); return; }
    if (t.matches && (t.matches('[data-kg-hours]') || t.matches('[data-kg-on]'))) saveCfg(t.closest('.kg-b'));
  });
  document.addEventListener('toggle', function (e) {
    var d = e.target;
    if (d && d.classList && d.classList.contains('kg-host')) st.open[d.getAttribute('data-kg-cls')] = d.open;
    if (d && d.classList && d.classList.contains('kr-d')) rp.open = d.open;
  }, true);
  window.addEventListener('jt:loaded', load);
  window.addEventListener('jt:remote', function (e) { var t = e.detail && e.detail.table; if (t === 'king_weeks' || t === '*') load(); });

  window.Kings = { load: load, classHtml: classHtml, reportHtml: reportHtml, reportWeek: reportWeek, pending: pending, badgeHtml: badgeHtml, paint: paint, state: function () { return st; }, rp: rp, rowById: rowById,
                   rejudge: rejudge, rejudgeState: function () { return rj; }, drawOne: function (o, bms) { return drawOne(o, bms); }, CARD_V: CARD_V };
})();
