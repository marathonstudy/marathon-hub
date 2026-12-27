/* ============================================================
   face-bulk.js — 증명사진 한꺼번에 올리기 (코치룸 · 20261227d)

   학생 명단 [증명사진 한꺼번에 올리기] → 사진 여러 장을 한 번에 고르면 파일 이름으로 학생을 짝짓는다
     파일 이름 = 학생 이름 (예: 홍길동.jpg) · 같은 이름 학생이 둘 이상이면 이름 + 반 또는 이름 + 학교 (예: 홍길동_반포반.jpg · 홍길동(목동고).jpg)
     짝을 못 찾은 사진 · 같은 이름이 여럿인데 가를 수 없는 사진 · 두 장이 한 학생에게 간 사진 → 목록에서 직접 학생을 고른다
   저장은 한 장씩 올리기와 같다 — 정사각형 400px JPEG + 작은 사진 96px (face-crop.js · 휴대폰 사진도 가볍게) → face_staff_save (093 · 직원만)
     「학생 동의 받음」 체크가 있어야 올라간다 (서버도 확인) · 이미 사진이 있는 학생은 새 사진으로 바뀐다(목록에 「바꿈」)
   사진은 코치룸에서만 보인다 (student_profile — 직원만 읽는 표 · 공개 주소 없음) · 파일 이름 · 사진을 어디에도 남기지 않는다
   ============================================================ */
(function (global) {
  'use strict';

  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function sb() { return global.SB && SB.client; }
  function toast(m, k) { if (global.UI && UI.toast) UI.toast(m, k); }
  function roster() { return (global.UI && UI.activeStudents ? UI.activeStudents() : []).slice(); }
  function compact(v) { return String(v || '').normalize('NFC').replace(/[\s_\-.,()[\]{}·~+]+/g, '').toLowerCase(); }

  /* ---------- 파일 이름 → 학생 ---------- */
  /* → { sid, why: 'ok' | 'none' | 'many', cands: [sid…] } */
  function matchName(fileName, list) {
    var base = String(fileName || '').normalize('NFC').replace(/\.[a-z0-9]{2,5}$/i, '');
    var tokens = base.split(/[\s_\-.,()[\]{}·~+]+/).filter(Boolean).map(compact);
    var flat = compact(base);
    var hit = list.filter(function (s) { var n = compact(s.name); return n && (tokens.indexOf(n) !== -1 || flat.indexOf(n) === 0); });
    /* 「김가」 · 「김가나」가 함께 맞으면 긴 이름만 */
    var longest = hit.reduce(function (m, s) { return Math.max(m, compact(s.name).length); }, 0);
    hit = hit.filter(function (s) { return compact(s.name).length === longest; });
    if (!hit.length) return { sid: '', why: 'none', cands: [] };
    if (hit.length === 1) return { sid: hit[0].id, why: 'ok', cands: [hit[0].id] };
    /* 같은 이름 — 남은 글자가 반 이름 · 학교와 맞는 학생 */
    var rest = flat.replace(compact(hit[0].name), '');
    var by = rest ? hit.filter(function (s) {
      var c = compact(s.className), k = compact(s.school);
      return (c && (rest.indexOf(c) !== -1 || c.indexOf(rest) !== -1)) || (k && (rest.indexOf(k) !== -1 || k.indexOf(rest) !== -1));
    }) : [];
    if (by.length === 1) return { sid: by[0].id, why: 'ok', cands: [by[0].id] };
    return { sid: '', why: 'many', cands: (by.length ? by : hit).map(function (s) { return s.id; }) };
  }
  /* 여러 장 — 한 학생에게 두 장 이상이면 모두 「겹침」(직접 고르기) */
  function plan(files, list) {
    var rows = files.map(function (f, i) { var m = matchName(f.name, list); return { i: i, file: f, name: f.name, sid: m.sid, why: m.why, cands: m.cands, pick: '' }; });
    var cnt = {};
    rows.forEach(function (r) { if (r.sid) cnt[r.sid] = (cnt[r.sid] || 0) + 1; });
    rows.forEach(function (r) { if (r.sid && cnt[r.sid] > 1) { r.why = 'dup'; r.cands = [r.sid]; r.sid = ''; } });
    return rows;
  }
  function target(r) { return r.sid || r.pick || ''; }

  /* ---------- 창 ---------- */
  var S = { rows: [], agree: false, busy: false, done: {}, err: {}, urls: [] };
  function stu(sid) { return roster().find(function (s) { return s.id === sid; }) || null; }
  function label(s) { return s ? [s.name, s.className || '반 없음', [s.school, s.grade].filter(Boolean).join(' ')].filter(Boolean).join(' · ') : ''; }
  function ensure() {
    var d = document.getElementById('faceBulkModal');
    if (d) return d;
    d = document.createElement('dialog');
    d.className = 'modal modal--wide fb-modal'; d.id = 'faceBulkModal'; d.setAttribute('aria-label', '증명사진 한꺼번에 올리기');
    d.innerHTML = '<div class="modal__head"><h2 class="modal__title">증명사진 한꺼번에 올리기</h2><button type="button" class="btn btn--sm" data-fb="close">닫기</button></div>' +
      '<div class="modal__body">' +
        '<p class="fb-note">파일 이름을 <b>학생 이름</b>으로 해 주세요 (예: 홍길동.jpg). 같은 이름 학생이 있으면 <b>이름_반</b> 또는 <b>이름_학교</b> (예: 홍길동_반포반.jpg).<br>' +
        '사진은 정사각형으로 잘라 가볍게 줄여 저장하고, 코치룸 직원만 볼 수 있어요.</p>' +
        '<label class="fb-agree"><input type="checkbox" id="fbAgree"> 이 사진들 모두 학생(학부모) 동의를 받았어요</label>' +
        '<div class="fb-drop" id="fbDrop" data-fb-drop>' +
          '<p class="fb-drop__t">📂 사진 파일을 여기로 끌어다 놓기</p><p class="fb-drop__or">또는</p>' +
          '<label class="btn btn--primary fb-pick">사진 고르기 (여러 장)<input type="file" id="fbFiles" accept="image/*" multiple hidden></label>' +
        '</div>' +
        '<div id="fbList" class="fb-list" aria-live="polite"></div>' +
      '</div>' +
      '<div class="modal__foot"><span class="field__hint" id="fbSum" role="status"></span><div class="spacer"></div>' +
        '<button type="button" class="btn btn--primary" id="fbGo" disabled>올리기</button></div>';
    document.body.appendChild(d);
    d.addEventListener('close', clearUrls);
    /* 20261227f — 끌어다 놓기 (사진 고르기와 똑같이 — 이름 맞추기 · 동의 체크 · [올리기]) */
    var zone = d.querySelector('[data-fb-drop]');
    ['dragenter', 'dragover'].forEach(function (k) { zone.addEventListener(k, function (e) { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; zone.classList.add('is-over'); }); });
    ['dragleave', 'dragend'].forEach(function (k) { zone.addEventListener(k, function (e) { if (!e.relatedTarget || !zone.contains(e.relatedTarget)) zone.classList.remove('is-over'); }); });
    zone.addEventListener('drop', function (e) {
      e.preventDefault(); zone.classList.remove('is-over');
      if (S.busy) return;
      var fs = e.dataTransfer && e.dataTransfer.files;
      if (fs && fs.length) setFiles(fs);
    });
    /* 창 밖(바닥)에 떨어뜨려도 브라우저가 사진을 열어 버리지 않게 */
    d.addEventListener('dragover', function (e) { e.preventDefault(); });
    d.addEventListener('drop', function (e) { e.preventDefault(); });
    return d;
  }
  function clearUrls() { S.urls.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) {} }); S.urls = []; }
  function open() {
    var d = ensure();
    S.rows = []; S.done = {}; S.err = {}; S.busy = false; S.agree = false;
    clearUrls();
    document.getElementById('fbAgree').checked = false;
    document.getElementById('fbFiles').value = '';
    paint();
    if (!d.open) (global.Layer ? Layer.show(d) : d.showModal());
  }
  function rowHtml(r) {
    var t = target(r), s = t ? stu(t) : null;
    var url = r.url || '';
    var state = S.done[r.i] ? '<span class="fb-ok">올림 ✓</span>' : S.err[r.i] ? '<span class="fb-bad">' + esc(S.err[r.i]) + '</span>' : '';
    var why = r.why === 'ok' ? '' : r.why === 'none' ? '이름으로 학생을 못 찾았어요' : r.why === 'many' ? '같은 이름 학생이 여럿이에요' : '다른 사진도 이 학생으로 짝지어졌어요';
    var picker = '';
    if (r.why !== 'ok') {
      var all = roster().sort(function (a, b) { return (a.name || '').localeCompare(b.name || '', 'ko') || (a.className || '').localeCompare(b.className || '', 'ko'); });
      var first = r.cands.map(stu).filter(Boolean);
      var opt = function (x) { return '<option value="' + esc(x.id) + '"' + (r.pick === x.id ? ' selected' : '') + '>' + esc(label(x)) + '</option>'; };
      picker = '<select class="input fb-sel" data-fb-pick="' + r.i + '"' + (S.done[r.i] ? ' disabled' : '') + ' aria-label="이 사진의 학생 고르기"><option value="">학생 고르기 (안 고르면 올리지 않음)</option>' +
        (first.length ? '<optgroup label="이름이 비슷한 학생">' + first.map(opt).join('') + '</optgroup>' : '') +
        '<optgroup label="모든 학생">' + all.map(opt).join('') + '</optgroup></select>';
    }
    return '<div class="fb-row' + (r.why === 'ok' ? ' is-ok' : ' is-ask') + '" data-fb-row="' + r.i + '">' +
      '<span class="fb-thumb">' + (url ? '<img src="' + esc(url) + '" alt="">' : '') + '</span>' +
      '<div class="fb-main"><span class="fb-file">' + esc(r.name) + '</span>' +
        (s ? '<span class="fb-to">→ <b>' + Profile.nameHtml(s) + '</b> <small>' + esc(label(s).split(' · ').slice(1).join(' · ')) + '</small>' + (global.Profile && Profile.hasPhoto(s.id) ? ' <span class="fb-repl">사진 바꿈</span>' : '') + '</span>' : '') +
        (why ? '<span class="fb-why">' + esc(why) + '</span>' : '') + picker + state + '</div></div>';
  }
  function paint() {
    var list = document.getElementById('fbList');
    if (!list) return;
    var ask = S.rows.filter(function (r) { return r.why !== 'ok'; }), ok = S.rows.filter(function (r) { return r.why === 'ok'; });
    list.innerHTML = !S.rows.length ? '' :
      (ask.length ? '<h3 class="fb-h">직접 골라 주세요 · ' + ask.length + '장</h3>' + ask.map(rowHtml).join('') : '') +
      (ok.length ? '<h3 class="fb-h">자동으로 짝지음 · ' + ok.length + '장</h3>' + ok.map(rowHtml).join('') : '');
    var go = S.rows.filter(function (r) { return target(r) && !S.done[r.i]; });
    /* 직접 고른 학생이 겹치면 올리지 않는다 */
    var seen = {}, clash = 0;
    S.rows.forEach(function (r) { var t = target(r); if (!t) return; if (seen[t]) clash++; seen[t] = 1; });
    document.getElementById('fbSum').textContent = !S.rows.length ? '사진을 골라 주세요' :
      clash ? '한 학생에게 사진이 두 장 이상 골라졌어요 — 하나만 남겨 주세요' :
      '올릴 사진 ' + go.length + '장' + (S.rows.length - go.length - Object.keys(S.done).length > 0 ? ' · 안 올림 ' + (S.rows.length - go.length - Object.keys(S.done).length) + '장' : '') + (S.agree ? '' : ' · 동의 체크가 필요해요');
    var b = document.getElementById('fbGo');
    b.disabled = S.busy || !go.length || !S.agree || clash > 0;
    b.textContent = S.busy ? '올리는 중…' : '올리기';
  }
  function setFiles(files) {
    clearUrls();
    S.rows = plan(Array.prototype.slice.call(files || []).filter(function (f) { return f && (!f.type || /^image\//.test(f.type)); }), roster());
    S.rows.forEach(function (r) { try { r.url = URL.createObjectURL(r.file); S.urls.push(r.url); } catch (e) { r.url = ''; } });
    S.done = {}; S.err = {};
    paint();
  }
  function saveOne(r) {
    var sid = target(r), why = global.FaceCrop ? FaceCrop.check(r.file) : '사진 도구를 불러오지 못했어요';
    if (why) return Promise.resolve(why);
    return FaceCrop.makeData(r.file).then(function (x) {
      return Promise.resolve(sb().rpc('face_staff_save', { p_student: sid, p_photo: x.photo, p_thumb: x.thumb, p_agree: true })).then(function (res) {
        if (res.error) return res.error.message || '저장하지 못했어요';
        if (!res.data || !res.data.ok) return res.data && res.data.reason === 'agree' ? '동의 체크가 필요해요' : '저장하지 못했어요';
        if (global.Profile && Profile.setThumb) Profile.setThumb(sid, x.thumb);
        return '';
      });
    }).catch(function (e) { return (e && e.message) || '사진을 열지 못했어요'; });
  }
  function run() {
    if (S.busy || !S.agree) return Promise.resolve();
    var todo = S.rows.filter(function (r) { return target(r) && !S.done[r.i]; });
    S.busy = true; paint();
    var n = 0, bad = 0;
    return todo.reduce(function (p, r) {
      return p.then(function () { return saveOne(r).then(function (err) { if (err) { S.err[r.i] = err; bad++; } else { S.done[r.i] = 1; delete S.err[r.i]; n++; } paint(); }); });
    }, Promise.resolve()).then(function () {
      S.busy = false; paint();
      if (global.Faces && Faces.loadMeta) Faces.loadMeta(true);
      toast('사진 ' + n + '장을 올렸습니다' + (bad ? ' · ' + bad + '장은 못 올렸어요(목록 확인)' : ''), bad ? 'bad' : 'good');
    });
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (t.closest && t.closest('#btnFaceBulk')) { e.preventDefault(); open(); return; }
    if (!t.closest || !t.closest('#faceBulkModal')) return;
    if (t.closest('[data-fb="close"]')) { document.getElementById('faceBulkModal').close(); return; }
    if (t.closest('#fbGo')) { e.preventDefault(); run(); }
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t.closest || !t.closest('#faceBulkModal')) return;
    if (t.id === 'fbAgree') { S.agree = !!t.checked; paint(); return; }
    if (t.id === 'fbFiles') { setFiles(t.files); return; }
    var p = t.closest('[data-fb-pick]');
    if (p) { var r = S.rows[+p.getAttribute('data-fb-pick')]; if (r) { r.pick = p.value; paint(); } }
  });

  global.FaceBulk = { open: open, matchName: matchName, plan: plan, setFiles: setFiles, run: run, _s: function () { return S; } };
})(window);
