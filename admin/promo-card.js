/* ============================================================
   promo-card.js — 📸 홍보 캡처 · 시연 모드 도우미 (20261203e · migration-138 · 스위치 promo · 처음엔 꺼짐 · 강사 · 조교만)
   홍보 캡처 — 4:5 (1080 × 1350) PNG 한 장
     넣는 것: 퍼센트와 누적 숫자만(평균 제출률 · 정시 비율 · 영상 시청률 · 누적 제출 과제 수 · 최고 연속 일수 · 학생 글 참여율) · 기간 · 로고
     넣지 않는 것: 이름 · 얼굴(사진) · 학교 · 전화번호 · 인원(n/N) · 반 이름(학교 이름이 들어 있을 수 있어서 「온라인 반」 · 「현강 반」으로만)
     숫자는 반 한눈에 · 제출률 일지와 같은 값 · 부풀리지 않음(반올림만) · 값이 없으면 그 줄을 뺌
   시연 모드 — 이름 「학생 A · B…」 · 글 안의 이름 · 학교 · 전화번호는 ○○ · 사진 숨김 · 글씨 크게 (class-glance.js · student-notes.js)
   ============================================================ */
(function (global) {
  'use strict';
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function md(d) { return d ? (+String(d).slice(5, 7)) + '월 ' + (+String(d).slice(8, 10)) + '일' : ''; }
  function note(kind) { var c = global.SB && SB.client; if (c) Promise.resolve(c.rpc('class_c_err', { p_kind: kind })).catch(function () {}); }

  /* ---------- 글 안의 개인정보 지우기 ---------- */
  var PHONE = /(?:\+?82[-\s.]?)?0?1[016789][-\s.]?\d{3,4}[-\s.]?\d{4}|0\d{1,2}[-\s.]\d{3,4}[-\s.]\d{4}/g;
  var MAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
  var SCHOOL = /[가-힣A-Za-z]{1,12}(?:고등학교|중학교|초등학교|여자고등학교|여자중학교|외국어고|과학고|국제고|예술고|여고|여중|고교|고|중)(?=$|[\s,.·!?)\]」』"'은는이가을를의에도와과랑])/g;
  function scrub(s, names) {
    var t = String(s == null ? '' : s);
    (names || []).filter(function (n) { return n && String(n).trim().length >= 2; })
      .sort(function (a, b) { return String(b).length - String(a).length; })
      .forEach(function (n) {
        n = String(n).trim();
        t = t.split(n).join('○○');
        if (n.length === 3) t = t.split(n.slice(1)).join('○○');            /* 「민준아」처럼 성 없이 부른 이름 */
      });
    return t.replace(PHONE, '○○○').replace(MAIL, '○○○').replace(SCHOOL, '○○학교');
  }

  /* ---------- 숫자 모으기 — 반 한눈에 데이터(AppWeek) 또는 제출률 일지 ---------- */
  function fromGlance(d, P) {
    var done = 0, days = 0, on = 0, vd = 0, vn = 0, best = 0;
    (d && d.students || []).forEach(function (s) {
      var a = P.from, w;
      for (; a <= P.to; a = add(a, 31)) {
        var b = add(a, 30) < P.to ? add(a, 30) : P.to;
        w = global.AppWeek ? AppWeek.compute(s.data || {}, a, b, P.to) : null;
        if (!w) break;
        done += w.hwDone; days += w.hwDays; on += w.hwOnTime; vd += w.lecDone; vn += w.lecDays;
      }
      if (s.stat && s.stat.streak > best) best = s.stat.streak;
    });
    return { rate: pc(done, days), ontime: pc(on, done), vid: pc(vd, vn), total: done, best: best };
  }
  function fromLog(log) {
    var done = 0, n = 0, on = 0, vd = 0, vn = 0, w = 0, ns = 0;
    (log || []).forEach(function (x) { done += x.done || 0; n += x.n || 0; on += x.ontime || 0; vd += x.vid_done || 0; vn += x.vid_n || 0; w += x.note_w || 0; ns += x.note_sub || 0; });
    return { rate: pc(done, n), ontime: pc(on, done), vid: pc(vd, vn), total: done, notes: pc(w, ns) };
  }
  function add(iso, k) { var d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10); }
  function pc(a, b) { return b > 0 ? Math.round(a / b * 100) : null; }

  /* 그릴 줄 — 퍼센트 · 누적 숫자만 (값 없는 줄은 뺌) */
  function lines(st) {
    var L = [];
    if (st.rate != null) L.push({ big: st.rate + '%', label: '평균 과제 제출률' });
    if (st.ontime != null) L.push({ big: st.ontime + '%', label: '낸 과제 중 정시 제출' });
    if (st.vid != null) L.push({ big: st.vid + '%', label: '강의 영상 시청률' });
    if (st.total) L.push({ big: Number(st.total).toLocaleString('ko-KR') + '개', label: '함께 쌓은 과제' });
    if (st.best) L.push({ big: st.best + '일', label: '가장 길게 이어 간 연속 기록' });
    if (st.notes != null) L.push({ big: st.notes + '%', label: '과제마다 스스로 한마디를 남긴 비율' });
    return L.slice(0, 5);
  }
  function title(o) { return (o.kind === 'online' ? '온라인 마라톤 반' : o.kind === 'all' ? '마라톤 전체 반' : '마라톤 현강 반'); }
  /* 캔버스에 쓰는 글자 전부 — 시험에서 개인정보가 없는지 본다 */
  function texts(st, o) {
    var B = global.BRAND || {};
    return [title(o), (o.from && o.to ? md(o.from) + ' ~ ' + md(o.to) : '')].concat(lines(st).reduce(function (a, x) { return a.concat([x.big, x.label]); }, []))
      .concat([(B.signEmoji || '') + ' ' + (B.brandName || '마라톤국어')]).filter(Boolean);
  }
  function draw(st, o, cb) {
    var cv = document.createElement('canvas');
    cv.width = 1080; cv.height = 1350;
    var c = cv.getContext && cv.getContext('2d');
    if (!c) { note('ui_png'); return null; }
    var g = c.createLinearGradient(0, 0, 1080, 1350);
    g.addColorStop(0, '#6f5cf0'); g.addColorStop(1, '#9b6cf3');
    c.fillStyle = g; c.fillRect(0, 0, 1080, 1350);
    c.fillStyle = '#ffffff';
    c.font = 'bold 64px sans-serif'; c.fillText(title(o), 80, 170);
    c.font = '36px sans-serif'; c.globalAlpha = 0.85; c.fillText(o.from && o.to ? md(o.from) + ' ~ ' + md(o.to) : '', 80, 230); c.globalAlpha = 1;
    var L = lines(st), y = 360;
    L.forEach(function (x) {
      c.fillStyle = 'rgba(255,255,255,0.14)'; c.fillRect(80, y - 80, 920, 150);
      c.fillStyle = '#ffffff'; c.font = 'bold 76px sans-serif'; c.fillText(x.big, 120, y + 10);
      c.font = '34px sans-serif'; c.fillText(x.label, 120, y + 54);
      y += 180;
    });
    var B = global.BRAND || {};
    c.font = 'bold 40px sans-serif'; c.fillText((B.signEmoji || '') + ' ' + (B.brandName || '마라톤국어'), 80, 1290);
    var fin = function () { if (cb) cb(cv); };
    if (B.logo && global.Image) {
      var im = new Image();
      im.onload = function () { try { c.drawImage(im, 1080 - 80 - 120, 1350 - 80 - 120 + 30, 120, 120 * (im.height / im.width || 1)); } catch (e) { /* 로고 없이 */ } fin(); };
      im.onerror = fin;
      im.src = '../assets/' + B.logo;
    } else fin();
    return cv;
  }
  function save(cv, name) {
    try {
      var a = document.createElement('a');
      a.download = name; a.href = cv.toDataURL('image/png');
      document.body.appendChild(a); a.click(); a.parentNode.removeChild(a);
    } catch (e) { note('ui_png'); }
  }

  /* 반 한눈에 [📸 홍보 캡처] — 이 반 / 전체 반 고르기 → 미리보기 → 저장 */
  function open(x) {
    try {
      var dlg = document.createElement('dialog');
      dlg.className = 'modal pc-dlg';
      dlg.innerHTML = '<div class="pc-in"><b>📸 홍보 캡처 (4:5)</b><p class="muted-note">퍼센트와 누적 숫자만 들어가요 — 이름 · 사진 · 학교 · 전화번호 · 인원수 · 반 이름은 넣지 않아요</p>' +
        '<div class="pc-pick"><label><input type="radio" name="pcScope" value="cls" checked> 이 반</label> <label><input type="radio" name="pcScope" value="all"> 전체 반(제출률 일지 기준)</label></div>' +
        '<div class="pc-prev" data-pc-prev></div><div class="modal__foot"><button type="button" class="btn" data-pc-save>PNG 저장</button> <button type="button" class="btn btn--ghost" data-pc-x>닫기</button></div></div>';
      document.body.appendChild(dlg);
      var cur = null, P = x.period || {};
      var paint = function (scope) {
        var host = dlg.querySelector('[data-pc-prev]');
        var go = function (st, o) {
          cur = { st: st, o: o };
          if (!lines(st).length) { host.innerHTML = '<p class="muted-note">아직 그릴 숫자가 없어요</p>'; cur = null; return; }
          draw(st, o, function (cv) { host.innerHTML = ''; cv.className = 'pc-cv'; host.appendChild(cv); cur.cv = cv; });
        };
        if (scope === 'all') {
          var c = global.SB && SB.client;
          host.innerHTML = '<p class="muted-note">불러오는 중…</p>';
          if (!c) return;
          Promise.resolve(c.rpc('class_day_log_get', { p_class: '', p_from: P.from, p_to: P.to })).then(function (r) {
            var log = r && !r.error && Array.isArray(r.data) ? r.data : [];
            if (!log.length) { host.innerHTML = '<p class="muted-note">제출률 일지가 쌓이면 전체 반 캡처를 만들 수 있어요</p>'; cur = null; return; }
            go(fromLog(log), { kind: 'all', from: log[0].day, to: log[log.length - 1].day });
          }, function () { host.innerHTML = '<p class="muted-note">불러오지 못했어요</p>'; });
        } else {
          var st = fromGlance(x.d, P), lg = x.log && x.log.length ? fromLog(x.log) : null;
          if (lg && lg.notes != null) st.notes = lg.notes;
          go(st, { kind: x.d && x.d.kind === 'online' ? 'online' : 'live', from: P.from, to: P.to });
        }
      };
      dlg.addEventListener('change', function (e) { if (e.target.name === 'pcScope') paint(e.target.value); });
      dlg.addEventListener('click', function (e) {
        if (e.target.closest('[data-pc-x]')) { if (global.Layer) Layer.hide(dlg); else dlg.removeAttribute('open'); }
        if (e.target.closest('[data-pc-save]') && cur && cur.cv) save(cur.cv, '마라톤_' + (cur.o.kind === 'all' ? '전체' : '반') + '_' + (cur.o.to || '') + '.png');
      });
      if (global.Layer) Layer.show(dlg, { remove: true }); else dlg.setAttribute('open', '');
      paint('cls');
    } catch (e) { note('ui_promo'); }
  }

  global.PromoCard = { scrub: scrub, fromGlance: fromGlance, fromLog: fromLog, lines: lines, texts: texts, draw: draw, open: open };
})(window);
