/* ============================================================
   profile.js — 학생이 채운 「내 정보」 · 얼굴 사진 (코치룸 · 20261031c · migration-035)

   · student_profile 을 한 번에 읽는다 (작은 사진 thumb · 내 정보 · 학생이 고친 때) — 큰 사진은 상담 카드를 열 때만
   · 이름 옆 작은 동그라미 — 사진이 있으면 얼굴, 없으면 이름 첫 글자 (avatar)
   · 「내 정보 안 채운 학생」 · 「사진 없는 학생」 (학생 명단)
   · 035 를 아직 안 돌렸으면 모두 첫 글자 동그라미 · 셈은 숨긴다
   · 작은 사진은 어느 화면이든 누르면 가운데에 크게 (20261227d) — 이름 · 반 · 학교 같이 · 바깥 · X 로 닫기 · 휴대폰은 두 손가락으로 확대
     사진이 없는 학생(첫 글자 · 캐릭터 동그라미)은 눌러도 열리지 않는다 · 이름 외우기 카드처럼 크게 열면 안 되는 곳은 avatar(s, size, true)
   · 20261227f(migration-230) — 처음에는 「사진 있음」 표시만 읽고(사진 글자 없음) 목록용 작은 사진(64px)은 화면에 보이는 학생 것만 불러온다
     (face_minis · 한 번에 묶어서 · 한 번 받은 것은 사진이 바뀔 때까지 다시 받지 않음) · 400px 사진은 눌러서 크게 볼 때만
     작은 사진이 아직 없는 사진은 코치룸이 열려 있을 때 조금씩 64px 로 줄여 저장(face_mini_todo → face_mini_save · 원본은 읽기만)
   · 이름 표시는 nameHtml(s, { narrow }) 하나로 — 사진 동그라미(일반 28px · 좁은 칸 20px · 없으면 첫 글자) + 이름
     앞으로 만드는 학생 목록도 이 함수를 쓰면 사진이 저절로 붙는다
   학생 사진 · 정보는 이 표에만 있다 (깃허브에 없다 · 공개 주소 없음 · 직원만 읽음)
   ============================================================ */

(function (global) {
  'use strict';

  function sb() { return SB.client; }
  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  var st = { by: {}, loaded: false, missing: false, lazy: true };
  var mini = {}, miniAt = {};           /* sid → 작은 사진(data:) · 받은 사진의 pic_at */
  var BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  var INFO = [['target', '목표 대학 · 학과'], ['electives', '선택과목'], ['mock', '최근 모의고사 등급'], ['academy', '다니는 학원'], ['message', '선생님께 하고 싶은 말']];

  /* 러닝노트에서 학생이 고른 캐릭터 (student_game · migration-093 · 20261110b) — 사진이 없으면 동그라미에 캐릭터 */
  var game = {};
  function loadGame(c) {
    return Promise.resolve(c.from('student_game').select('student_id,char,frame,prop')).then(function (r) {
      game = {};
      if (r && !r.error) (r.data || []).forEach(function (x) { if (x.char) game[x.student_id] = x; });
    }, function () { game = {}; });
  }
  function load() {
    var c = sb();
    if (!c) return Promise.resolve();
    /* 230 — 사진 글자 없이 「있음」 · 바뀐 때만 (230 전이면 예전처럼 96px 사진까지 한 번에) */
    var q = function (cols) { return Promise.resolve(c.from('student_profile').select(cols)); };
    var prof = q('student_id,info,student_at,has_photo,pic_at').then(function (r) {
      /* 230 전 DB — 칸이 없다는 오류 · 또는 그 칸 없이 온 줄 */
      var old = r && r.error ? /has_photo|pic_at/.test(r.error.message || '') : !!(r && r.data && r.data.length && typeof r.data[0].has_photo !== 'boolean');
      if (old) { st.lazy = false; return q('student_id,info,thumb,student_at'); }
      st.lazy = true; return r;
    });
    return Promise.all([prof, loadGame(c)]).then(function (x) {
      var r = x[0];
      if (r.error) { st.missing = /does not exist|schema cache/i.test(r.error.message || ''); st.by = {}; }
      else {
        st.missing = false; st.by = {};
        (r.data || []).forEach(function (x) {
          if (!st.lazy) { x.has_photo = !!x.thumb; if (x.thumb) { mini[x.student_id] = x.thumb; miniAt[x.student_id] = 'old'; } delete x.thumb; }
          else if (miniAt[x.student_id] && miniAt[x.student_id] !== String(x.pic_at || '')) { delete mini[x.student_id]; delete miniAt[x.student_id]; }
          st.by[x.student_id] = x;
        });
      }
      st.loaded = true;
      global.dispatchEvent(new CustomEvent('jt:profiles'));
      scanLazy(document);
      if (st.lazy) setTimeout(backfill, 4000);
    }, function () { st.loaded = true; });
  }
  function charOf(sid) { return game[sid] || null; }
  function of(sid) { return st.by[sid] || null; }
  /* 「학생이 10/24 수정」 */
  function editedText(sid) {
    var p = of(sid);
    if (!p || !p.student_at) return '';
    var d = new Date(p.student_at);
    return '학생이 ' + (d.getMonth() + 1) + '/' + d.getDate() + ' 수정';
  }
  function hasInfo(sid) { var p = of(sid); return !!(p && (p.student_at || Object.keys(p.info || {}).length)); }
  function hasPhoto(sid) { var p = of(sid); return !!(p && (p.has_photo || p.thumb)); }
  function miniOf(sid) { return mini[sid] || ''; }
  /* 이름 옆 작은 동그라미 (size: xs 20px 좁은 칸 · s 28px 일반 목록 · m 36px · l 56px) — 사진이 있으면 누르면 크게 (noBig = 크게 안 열기)
     230 — 작은 사진을 아직 안 받았으면 빈 동그라미로 그리고(data-av-lazy) 화면에 보일 때 받아서 채운다 */
  function avatar(s, size, noBig) {
    var p = s ? of(s.id) : null, cls = 'av av--' + (size || 's');
    if (p && (p.has_photo || p.thumb)) {
      var src = mini[s.id] || p.thumb || '', lz = src ? '' : ' data-av-lazy="1"';
      return noBig ? '<img class="' + cls + '" src="' + esc(src || BLANK) + '" alt="" aria-hidden="true" data-av-sid="' + esc(s.id) + '"' + lz + '>'
        : '<img class="' + cls + ' av--zoom" src="' + esc(src || BLANK) + '" alt="' + esc((s.name || '') + ' 사진') + '" role="button" tabindex="0" title="사진 크게 보기" data-photo-big="' + esc(s.id) + '" data-photo-name="' + esc(s.name || '') + '" data-av-sid="' + esc(s.id) + '"' + lz + '>';
    }
    var g = s ? charOf(s.id) : null;
    if (g && global.Game) return '<img class="' + cls + ' av--char" src="' + esc(Game.charSrc(g.char, '../assets/chars/')) + '" alt="" aria-hidden="true" data-av-char="' + esc(g.char) + '">';
    return '<span class="' + cls + ' av--none" aria-hidden="true">' + esc(String((s && s.name) || '?').charAt(0)) + '</span>';
  }
  /* 학생 이름 한 곳 — 사진 동그라미 + 이름 (opt: narrow 좁은 칸 20px · noBig · name 다른 글자 · cls 이름 칸 class · tail 이름 뒤 HTML)
     s 는 { id, name } 만 있으면 된다 (서버 줄이면 { id: r.student_id, name: r.name }) */
  function nameHtml(s, opt) {
    opt = opt || {};
    var nm = opt.name != null ? opt.name : (s && s.name) || '';
    var av = s && s.id ? avatar(s, opt.narrow ? 'xs' : 's', opt.noBig) : avatar({ name: nm }, opt.narrow ? 'xs' : 's', true);
    return '<span class="sn' + (opt.narrow ? ' sn--xs' : '') + '">' + av + '<span class="sn__n' + (opt.cls ? ' ' + opt.cls : '') + '">' + esc(nm) + '</span>' + (opt.tail || '') + '</span>';
  }

  /* 화면에 보이는 빈 동그라미만 묶어서 받기 (IntersectionObserver · 없으면 바로) */
  var want = {}, wantT = null, seen = typeof WeakSet === 'function' ? new WeakSet() : null;
  var io = typeof IntersectionObserver === 'function' ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); ask(e.target.getAttribute('data-av-sid')); } });
  }, { rootMargin: '300px 0px' }) : null;
  function ask(sid) {
    if (!sid || mini[sid]) { paintSid(sid); return; }
    want[sid] = 1;
    if (!wantT) wantT = setTimeout(fetchWant, 40);
  }
  function paintSid(sid) {
    if (!sid || !mini[sid]) return;
    var l = document.querySelectorAll('img[data-av-lazy][data-av-sid="' + String(sid).replace(/"/g, '') + '"]');
    for (var i = 0; i < l.length; i++) { l[i].src = mini[sid]; l[i].removeAttribute('data-av-lazy'); }
  }
  function fetchWant() {
    wantT = null;
    var ids = Object.keys(want).slice(0, 150);
    ids.forEach(function (k) { delete want[k]; });
    if (!ids.length || !sb()) return;
    Promise.resolve(sb().rpc('face_minis', { p_ids: ids })).then(function (r) {
      (r && !r.error && r.data || []).forEach(function (x) { if (x && x.mini) { mini[x.student_id] = x.mini; miniAt[x.student_id] = String(x.pic_at || ''); paintSid(x.student_id); } });
      if (Object.keys(want).length && !wantT) wantT = setTimeout(fetchWant, 40);
    }, function () {});
  }
  function scanLazy(root) {
    if (!root || !root.querySelectorAll) return;
    var l = root.matches && root.matches('img[data-av-lazy]') ? [root] : root.querySelectorAll('img[data-av-lazy]');
    for (var i = 0; i < l.length; i++) {
      var im = l[i], sid = im.getAttribute('data-av-sid');
      if (mini[sid]) { im.src = mini[sid]; im.removeAttribute('data-av-lazy'); continue; }
      if (seen) { if (seen.has(im)) continue; seen.add(im); }
      if (io) io.observe(im); else ask(sid);
    }
  }
  if (typeof MutationObserver === 'function') {
    new MutationObserver(function (ms) {
      for (var i = 0; i < ms.length; i++) for (var j = 0; j < ms[i].addedNodes.length; j++) { var n = ms[i].addedNodes[j]; if (n.nodeType === 1) scanLazy(n); }
    }).observe(document.documentElement, { childList: true, subtree: true });
  }

  /* 작은 사진 만들어 두기 — 96px 사진을 64px 로 (원본은 읽기만) · 한 번에 20장 · 다 될 때까지 쉬엄쉬엄 */
  var bf = { busy: false, done: 0 };
  function shrink(src) {
    return new Promise(function (res) {
      var cv = document.createElement('canvas'), g = cv.getContext && cv.getContext('2d');
      if (!g || typeof Image !== 'function') return res('');
      var im = new Image();
      im.onload = function () {
        try { cv.width = 64; cv.height = 64; g.drawImage(im, 0, 0, 64, 64); var u = cv.toDataURL('image/jpeg', 0.8); res(/^data:image\/jpeg;base64,/.test(u) && u.length <= 12000 ? u : ''); }
        catch (e) { res(''); }
      };
      im.onerror = function () { res(''); };
      im.src = src;
    });
  }
  function backfill() {
    if (bf.busy || !sb() || document.hidden || /jsdom/i.test((global.navigator && navigator.userAgent) || '')) return;
    var cv = document.createElement('canvas');
    if (!(cv.getContext && cv.getContext('2d'))) return;
    bf.busy = true;
    Promise.resolve(sb().rpc('face_mini_todo', { p_limit: 20 })).then(function (r) {
      var list = r && !r.error && r.data || [];
      return list.reduce(function (p, x) {
        return p.then(function () { return shrink(x.thumb); }).then(function (u) {
          if (!u) return;
          return Promise.resolve(sb().rpc('face_mini_save', { p_student: x.student_id, p_mini: u, p_pic_at: x.pic_at })).then(function (q) {
            if (q && q.data === true) { bf.done++; mini[x.student_id] = u; miniAt[x.student_id] = String(x.pic_at || ''); }
          });
        });
      }, Promise.resolve()).then(function () { return list.length; });
    }).then(function (n) { bf.busy = false; if (n >= 20) setTimeout(backfill, 1500); }, function () { bf.busy = false; });
  }
  /* 상담 카드 — 큰 사진 (그때만 읽는다) */
  function photo(sid) {
    return sb().from('student_profile').select('photo').eq('student_id', sid).then(function (r) {
      return (!r.error && r.data && r.data[0] && r.data[0].photo) || '';
    }, function () { return ''; });
  }

  /* 사진 크게 보기 — 화면 가운데 400px 원본 (상담 카드 맨 위 사진 · 학생 명단 「얼굴 사진으로 보기」 · 20261031e)
     바깥을 누르거나 [닫기]로 닫힌다. 사진이 없으면 누를 수 없다 (bigBtn 이 버튼을 만들지 않는다) */
  function stuOf(sid) {
    var a = global.UI && UI.activeStudents ? UI.activeStudents() : [];
    return a.find(function (x) { return x.id === sid; }) || (global.Store && Store.getStudent ? Store.getStudent(sid) : null) || null;
  }
  function showBig(sid, name) {
    var m = document.getElementById('photoBigModal');
    if (!m || !hasPhoto(sid)) return;
    var img = document.getElementById('photoBigImg');
    var p = of(sid), s = stuOf(sid) || {};
    name = name || s.name || '';
    img.src = mini[sid] || (p && p.thumb) || BLANK;
    img.alt = name + ' 얼굴 사진';
    document.getElementById('photoBigName').textContent = name;
    var meta = document.getElementById('photoBigMeta');
    if (meta) meta.textContent = [s.className || '반 없음', [s.school, s.grade].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
    zoomReset();
    m.dataset.sid = sid;
    Layer.show(m);
    photo(sid).then(function (src) { if (src && m.open && m.dataset.sid === sid) img.src = src; });
  }
  /* 휴대폰 — 두 손가락으로 벌려 확대(1~4배) · 확대한 채 한 손가락으로 옮기기 · 두 번 누르면 2배 ↔ 원래 */
  var Z = { s: 1, x: 0, y: 0, pts: {}, d0: 0, s0: 1, last: null, tap: 0 };
  function zoomApply() {
    var img = document.getElementById('photoBigImg');
    if (img) img.style.transform = Z.s > 1 ? 'translate(' + Z.x + 'px,' + Z.y + 'px) scale(' + Z.s + ')' : '';
  }
  function zoomReset() { Z.s = 1; Z.x = 0; Z.y = 0; Z.pts = {}; Z.last = null; zoomApply(); }
  function dist() { var k = Object.keys(Z.pts); if (k.length < 2) return 0; var a = Z.pts[k[0]], b = Z.pts[k[1]]; return Math.hypot(a.x - b.x, a.y - b.y); }
  function clampMove() { var lim = 160 * (Z.s - 1); Z.x = Math.max(-lim, Math.min(lim, Z.x)); Z.y = Math.max(-lim, Math.min(lim, Z.y)); }
  document.addEventListener('pointerdown', function (e) {
    if (!e.target.closest || !e.target.closest('.photo-big__zoom')) return;
    Z.pts[e.pointerId] = { x: e.clientX, y: e.clientY };
    if (Object.keys(Z.pts).length === 2) { Z.d0 = dist(); Z.s0 = Z.s; }
    Z.last = { x: e.clientX, y: e.clientY };
    var now = Date.now();
    if (Object.keys(Z.pts).length === 1 && now - Z.tap < 300) { Z.s = Z.s > 1 ? 1 : 2; Z.x = 0; Z.y = 0; zoomApply(); Z.tap = 0; } else Z.tap = now;
  });
  document.addEventListener('pointermove', function (e) {
    if (!Z.pts[e.pointerId]) return;
    Z.pts[e.pointerId] = { x: e.clientX, y: e.clientY };
    var n = Object.keys(Z.pts).length;
    if (n >= 2 && Z.d0) { Z.s = Math.max(1, Math.min(4, Z.s0 * dist() / Z.d0)); if (Z.s === 1) { Z.x = 0; Z.y = 0; } }
    else if (n === 1 && Z.s > 1 && Z.last) { Z.x += e.clientX - Z.last.x; Z.y += e.clientY - Z.last.y; Z.last = { x: e.clientX, y: e.clientY }; }
    clampMove(); zoomApply();
  });
  function up(e) { delete Z.pts[e.pointerId]; if (Object.keys(Z.pts).length < 2) Z.d0 = 0; }
  document.addEventListener('pointerup', up);
  document.addEventListener('pointercancel', up);
  /* 누르면 크게 보이는 동그라미 (사진이 없으면 그냥 동그라미) */
  function bigBtn(s, size) {
    if (!s || !hasPhoto(s.id)) return avatar(s, size);
    return '<button type="button" class="av-big" data-photo-big="' + esc(s.id) + '" data-photo-name="' + esc(s.name || '') + '" aria-label="' + esc((s.name || '') + ' 얼굴 사진 크게 보기') + '" title="사진 크게 보기">' + avatar(s, size) + '</button>';
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-photo-big]');
    if (b) { e.preventDefault(); e.stopPropagation(); showBig(b.dataset.photoBig, b.dataset.photoName); return; }
    var m = document.getElementById('photoBigModal');
    if (m && m.open && (e.target === m || e.target.closest && e.target.closest('#btnPhotoBigClose, #btnPhotoBigX'))) m.close();
  }, true);
  /* 키보드 — 작은 사진에 맞춘 채 Enter · 스페이스 */
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var b = e.target && e.target.matches && e.target.matches('img[data-photo-big]') ? e.target : null;
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    showBig(b.dataset.photoBig, b.dataset.photoName);
  }, true);

  global.addEventListener('jt:loaded', load);
  /* 다른 직원이 사진을 바꾸면 다시 읽기 — 작은 사진 만들기로 줄줄이 바뀌어도 한 번만(0.8초 모아서) */
  var reT = null;
  global.addEventListener('jt:remote', function (e) { if (e.detail && e.detail.table === 'student_profile') { clearTimeout(reT); reT = setTimeout(load, 800); } });

  /* 코치룸에서 올리거나 지운 직후 — 다시 읽기 전에 이 화면 값만 바꾼다 (20261110b) */
  function setThumb(sid, thumb) {
    st.by[sid] = Object.assign({}, st.by[sid] || { student_id: sid, info: {} }, { has_photo: !!thumb });
    if (thumb) { mini[sid] = thumb; miniAt[sid] = 'new'; } else { delete mini[sid]; delete miniAt[sid]; }
    global.dispatchEvent(new CustomEvent('jt:profiles'));
    if (thumb && st.lazy) setTimeout(backfill, 1500);
  }
  global.Profile = { load: load, of: of, editedText: editedText, hasInfo: hasInfo, hasPhoto: hasPhoto, avatar: avatar, nameHtml: nameHtml, miniOf: miniOf, _bf: function () { return bf; }, photo: photo, showBig: showBig, bigBtn: bigBtn, _zoom: function () { return Z; }, charOf: charOf, setThumb: setThumb,
                     INFO: INFO, missing: function () { return st.missing; }, loaded: function () { return st.loaded; } };
})(window);
