/* ============================================================
   profile.js — 학생이 채운 「내 정보」 · 얼굴 사진 (코치룸 · 20261031c · migration-035)

   · student_profile 을 한 번에 읽는다 (작은 사진 thumb · 내 정보 · 학생이 고친 때) — 큰 사진은 상담 카드를 열 때만
   · 이름 옆 작은 동그라미 — 사진이 있으면 얼굴, 없으면 이름 첫 글자 (avatar)
   · 「내 정보 안 채운 학생」 · 「사진 없는 학생」 (학생 명단)
   · 035 를 아직 안 돌렸으면 모두 첫 글자 동그라미 · 셈은 숨긴다
   · 작은 사진은 어느 화면이든 누르면 가운데에 크게 (20261227d) — 이름 · 반 · 학교 같이 · 바깥 · X 로 닫기 · 휴대폰은 두 손가락으로 확대
     사진이 없는 학생(첫 글자 · 캐릭터 동그라미)은 눌러도 열리지 않는다 · 이름 외우기 카드처럼 크게 열면 안 되는 곳은 avatar(s, size, true)
   학생 사진 · 정보는 이 표에만 있다 (깃허브에 없다 · 공개 주소 없음 · 직원만 읽음)
   ============================================================ */

(function (global) {
  'use strict';

  function sb() { return SB.client; }
  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  var st = { by: {}, loaded: false, missing: false };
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
    return Promise.all([c.from('student_profile').select('student_id,info,thumb,student_at'), loadGame(c)]).then(function (x) {
      var r = x[0];
      if (r.error) { st.missing = /does not exist|schema cache/i.test(r.error.message || ''); st.by = {}; }
      else { st.missing = false; st.by = {}; (r.data || []).forEach(function (x) { st.by[x.student_id] = x; }); }
      st.loaded = true;
      global.dispatchEvent(new CustomEvent('jt:profiles'));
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
  function hasPhoto(sid) { var p = of(sid); return !!(p && p.thumb); }
  /* 이름 옆 작은 동그라미 (size: s 24px · m 36px · l 56px) — 사진이 있으면 누르면 크게 (noBig = 크게 안 열기) */
  function avatar(s, size, noBig) {
    var p = s ? of(s.id) : null, cls = 'av av--' + (size || 's');
    if (p && p.thumb) return noBig ? '<img class="' + cls + '" src="' + esc(p.thumb) + '" alt="" aria-hidden="true">'
      : '<img class="' + cls + ' av--zoom" src="' + esc(p.thumb) + '" alt="' + esc((s.name || '') + ' 사진') + '" role="button" tabindex="0" title="사진 크게 보기" data-photo-big="' + esc(s.id) + '" data-photo-name="' + esc(s.name || '') + '">';
    var g = s ? charOf(s.id) : null;
    if (g && global.Game) return '<img class="' + cls + ' av--char" src="' + esc(Game.charSrc(g.char, '../assets/chars/')) + '" alt="" aria-hidden="true" data-av-char="' + esc(g.char) + '">';
    return '<span class="' + cls + ' av--none" aria-hidden="true">' + esc(String((s && s.name) || '?').charAt(0)) + '</span>';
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
    img.src = (p && p.thumb) || '';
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
  global.addEventListener('jt:remote', function (e) { if (e.detail && e.detail.table === 'student_profile') load(); });

  /* 코치룸에서 올리거나 지운 직후 — 다시 읽기 전에 이 화면 값만 바꾼다 (20261110b) */
  function setThumb(sid, thumb) { st.by[sid] = Object.assign({}, st.by[sid] || { student_id: sid, info: {} }, { thumb: thumb || null }); global.dispatchEvent(new CustomEvent('jt:profiles')); }
  global.Profile = { load: load, of: of, editedText: editedText, hasInfo: hasInfo, hasPhoto: hasPhoto, avatar: avatar, photo: photo, showBig: showBig, bigBtn: bigBtn, _zoom: function () { return Z; }, charOf: charOf, setThumb: setThumb,
                     INFO: INFO, missing: function () { return st.missing; }, loaded: function () { return st.loaded; } };
})(window);
