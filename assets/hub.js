/* ============================================================
   hub.js — 학생·학부모 화면 (개인 페이지 /me/ · 반 공지 /notice/)

   로그인이 없다. 주소의 # 뒤 코드를 Supabase 공개 함수에 넘기고,
   함수가 돌려준 것만 그린다. 표를 직접 읽지 않는다.
     /me/#개인링크코드          → 레포트 탭 — 가장 최근 수업 레포트 (hub_get · hub_report · Edge Function(app-report))
     /me/#개인링크코드/report/주 → 그 수업 레포트 · /reports → 누적 추이
     /me/#개인링크코드/app      → 과제 상세 탭 (예전 「앱 과제」)
     /me/#개인링크코드/book     → 교재비 탭 (hub_textbook — 그 학생 청구서만)
     /me/#개인링크코드/photo    → 내 필기 탭 (예전 「필기 노트」 · Edge Function note-photo — 그 학생 사진만)
     예전 주소 #코드/notice · /week · /this-week 는 레포트 탭으로 (20261029i)
     /notice/#반코드            → class_notice_get
     자료 파일 내려받기          → Edge Function(class-file) — 링크 코드 · 파일의 반을 확인하고 2분짜리 주소
     자료 카드의 첫 페이지 그림  → 같은 함수의 action thumbs (migration-029 · 10분짜리 주소)

   # 뒤의 값은 서버 로그에도, 다른 사이트로 넘어가는 주소(referrer)에도
   남지 않는다. 그래서 코드를 ?code= 가 아니라 # 뒤에 둔다.
   ============================================================ */

(function (global) {
  'use strict';

  var CFG = global.CONFIG;
  var esc = function (v) { return global.ReportView ? ReportView.esc(v) : String(v == null ? '' : v); };

  /* 코치룸 미리보기 — 코치룸 창 안의 틀(iframe)로 열렸을 때만. 링크 코드 없이, 코치룸이 직원 권한으로 내용을 대신 준다.
     미리보기에서는 제출 · 사진 올리기 · 지우기가 아무것도 바꾸지 않는다. */
  var PV = (function () {
    try {
      if (/[?&]preview=1\b/.test(global.location.search) && global.parent && global.parent !== global && global.parent.HubPreview) {
        return global.parent.HubPreview;
      }
    } catch (e) {}
    return null;
  })();
  global.HUB_PREVIEW = PV;

  /* ============================================================
     서버 부르기
     ============================================================ */

  function rpc(name, args) {
    if (PV) return PV.rpc(name, args || {});
    /* 앱 상자 미리 부른 것 (me/index.html 머리 · 20261217d) — 같은 코드 · 인자 p_code 하나일 때만 한 번 꺼내 쓰고 버림 */
    var pre = global.__ahPre;
    if (pre && args && args.p_code === pre.code && Object.keys(args).length === 1 && pre.m[name]) { var pp = pre.m[name]; delete pre.m[name]; return pp; }
    return fetch(CFG.supabase.url + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: { 'apikey': CFG.supabase.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(args || {})
    }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  /* 러닝노트 기능 — 늘 켜짐 (20261204a · 원장 원칙: 허브는 스위치 없이 바로 적용 · 되돌리기는 git revert)
     level · start · keep · stale · exit (135) · vid2 · thumbs (136) — DB 스위치(hub_note_flags)는 더 읽지 않는다
     화면 오류는 그대로 종류만 hub_note_err (미리보기는 안 남김) · 그리다 오류 나면 그 칸만 빠짐 */
  var FLAGS = { level: true, start: true, keep: true, stale: true, exit: true, vid2: true, thumbs: true }, flagsP = null;
  function noteFlags() {
    if (!flagsP) { shareFlags(); flagsP = Promise.resolve(FLAGS); }
    return flagsP;
  }
  /* app-week.js · sub-view.js · online-run.js · hw-card.js 는 window.MH_FLAGS 의 err(화면 오류 남기기)를 쓴다 */
  function shareFlags() {
    var o = {};
    Object.keys(FLAGS).forEach(function (k) { o[k] = FLAGS[k]; });
    o.err = function (kind) { noteErr(kind); };
    global.MH_FLAGS = o;
  }
  function noteErr(kind) { if (PV) return; try { Promise.resolve(rpc('hub_note_err', { p_kind: kind })).catch(function () {}); } catch (e) {} }

  /* 과제 기록 — 15초 안에 답이 없으면 실패로 (「과제 기록 못 불러옴 · 다시 시도」 · 20261031b) */
  var APP_TIMEOUT = 15000;
  function appReport(code) {
    if (PV) return PV.app();
    /* 저장본을 먼저 (서버가 미리 받아 둔 것 · migration-065 · 20261106h) — 없을 때만 앱에서 직접 */
    return Promise.resolve().then(function () { return rpc('hub_app_record', { p_code: code }); }).then(function (d) {
      return d && (d.ok ? d.data : d.reason) ? d : appLive(code);
    }, function () { return appLive(code); });
  }
  function appLive(code) {
    var url = CFG.supabase.url + '/functions/v1/' + CFG.appFunction + '?code=' + encodeURIComponent(code);
    return Promise.race([
      fetch(url, { headers: { 'apikey': CFG.supabase.key } })
        .then(function (r) { return r.json().catch(function () { return { ok: false, reason: 'http' + r.status }; }); }),
      new Promise(function (res) { setTimeout(function () { res({ ok: false, reason: 'timeout' }); }, APP_TIMEOUT); })
    ]);
  }

  /* ============================================================
     작은 도구
     ============================================================ */

  function $(s, r) { return (r || document).querySelector(s); }

  function safeUrl(u) {
    var v = String(u || '').trim();
    return /^https?:\/\/[^\s<>"']+$/i.test(v) ? v : '';
  }

  /* 글 안의 주소를 눌러지는 링크로. 먼저 이스케이프하고 나서 바꾼다. */
  /* 글 칸 — ** · __ · # 같은 표시 기호는 보이지 않게 (report-view.js 의 mdHtml · 저장된 글은 그대로 · 20261029g) */
  function md(text) { return global.ReportView && ReportView.mdHtml ? ReportView.mdHtml(text) : esc(text); }
  function linkify(text) {
    return md(text).replace(/https?:\/\/[^\s<>"']+/g, function (u) {
      return '<a href="' + u + '" target="_blank" rel="noopener">' + u + '</a>';
    });
  }

  function youtubeId(url) {
    var u = String(url || '');
    var m = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/))([A-Za-z0-9_-]{11})/.exec(u);
    return m ? m[1] : '';
  }

  /* ============================================================
     수업 영상 — 눌러서 그 자리에서 재생 (youtube-nocookie · 16:9 · 한 번에 하나만)
       아래에 [유튜브 앱에서 보기]. 영상 번호를 못 찾는 주소는 예전처럼 링크로 연다.
     20261228a — 재생 칸 아래 맨 앞 큰 버튼 [크게 보기] · [닫기]는 그대로
       누르면 유튜브(앱이 있으면 앱 · 없으면 사이트 — youtu.be 주소)로 보던 시점부터(?t=초) · 시각은 유튜브 IFrame API(enablejsapi · postMessage)로 받음
       시각을 못 받으면 처음부터 · 넘어갈 때 이 자리 영상은 멈춤 · 앱 안 화면(in-app · embed)에서는 예전처럼 안 보임(.yt-app)
     ============================================================ */
  function videoHtml(url, titleHtml) {
    var u = safeUrl(url), id = youtubeId(u);
    var thumb = id
      ? '<span class="nt-video__thumb" style="background-image:url(https://i.ytimg.com/vi/' + id + '/mqdefault.jpg)">' +
          '<span class="nt-video__play" aria-hidden="true">▶</span></span>'
      : '<span class="nt-video__thumb nt-video__thumb--none"><span class="nt-video__play" aria-hidden="true">▶</span></span>';
    if (!id) {
      /* 줌 녹화 공유 링크(20261229m) — 안에 넣어 재생할 수 없으니 새 창으로 열기 · 「줌 녹화 · 새 창」 표시 */
      var zm = /^https:\/\/([a-z0-9-]+\.)*zoom\.us\/rec\//i.test(u);
      return '<a class="nt-video' + (zm ? ' nt-video--zoom' : '') + '" href="' + esc(u) + '" target="_blank" rel="noopener">' + thumb +
               '<span class="nt-video__title">' + titleHtml + (zm ? '<small class="nt-video__zoom">줌 녹화 · 새 창으로 열려요</small>' : '') + '</span></a>';
    }
    return '<div class="nt-video nt-video--yt" data-yt="' + id + '" data-url="' + esc(u) + '">' +
             '<button type="button" class="nt-video__btn" data-yt-play>' + thumb +
               '<span class="nt-video__title">' + titleHtml + '</span></button>' +
           '</div>';
  }

  function closePlayers(except) {
    Array.prototype.forEach.call(document.querySelectorAll('.nt-video.is-playing'), function (v) {
      if (v === except) return;
      var p = v.querySelector('.yt-player');
      if (p) p.remove();
      v.classList.remove('is-playing');
      Array.prototype.forEach.call(v.querySelectorAll('[data-yt-play]'), function (b) { b.hidden = false; });
      if (v.classList.contains('vd-big')) vRelabel(v);
    });
  }

  function playVideo(box) {
    var id = box.dataset.yt;
    if (!/^[A-Za-z0-9_-]{11}$/.test(id || '')) return;
    closePlayers(box);
    if (box.classList.contains('is-playing')) return;
    var title = (box.querySelector('.nt-video__title') || {}).textContent || '수업 영상';
    var org = /^https?:\/\//.test(location.origin || '') ? '&enablejsapi=1&origin=' + encodeURIComponent(location.origin) : '';
    var vs = vGet(id), from = box.__from0 || vs.d ? 0 : Math.floor(+vs.p || 0);   /* 이어 보기 — 보다 만 곳부터 (20261228k) */
    if (from < 30) from = 0;
    box.__from0 = false;
    box.__ytT = from;
    if (box.__from0 === false && vs.d && !from) vPut(id, { p: 0, l: vs.l || 0, d: false });
    var p = document.createElement('div');
    p.className = 'yt-player';
    p.innerHTML =
      '<div class="yt-frame"><iframe src="https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&playsinline=1&rel=0' + (from ? '&start=' + from : '') + org + '" ' +
        'title="' + esc(title) + '" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen ' +
        'referrerpolicy="strict-origin-when-cross-origin"></iframe></div>' +
      '<div class="yt-actions">' +
        '<a class="yt-app yt-big" href="https://youtu.be/' + id + '" target="_blank" rel="noopener" data-yt-big>크게 보기</a>' +
        '<button type="button" class="yt-close" data-yt-close>닫기</button>' +
      '</div>';
    var pbs = box.querySelectorAll('[data-yt-play]');
    Array.prototype.forEach.call(pbs, function (b) { b.hidden = true; });
    if (box.classList.contains('vd-big') && pbs[0]) pbs[0].parentNode.insertBefore(p, pbs[0].nextSibling); else box.appendChild(p);
    box.classList.add('is-playing');
    var fr = p.querySelector('iframe');
    if (org && fr) fr.addEventListener('load', function () { ytSay(fr, { event: 'listening', id: id, channel: 'widget' }); });
  }
  /* 유튜브 IFrame API(postMessage) — 듣기 시작 · 멈춤 · 지금 시각 받기 (20261228a · 스크립트를 따로 읽지 않음) */
  function ytSay(fr, msg) {
    try { if (fr && fr.contentWindow) fr.contentWindow.postMessage(JSON.stringify(msg), '*'); } catch (e) { /* 못 보내면 처음부터 */ }
  }
  window.addEventListener('message', function (e) {
    if (!/^https:\/\/www\.youtube(?:-nocookie)?\.com$/.test(String(e.origin || ''))) return;
    var m; try { m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch (x) { return; }
    var t = m && m.info && typeof m.info === 'object' ? +m.info.currentTime : NaN;
    if (!isFinite(t) || t < 0) return;
    var dur = m && m.info && +m.info.duration;
    Array.prototype.forEach.call(document.querySelectorAll('.nt-video.is-playing iframe'), function (fr) {
      if (fr.contentWindow === e.source) { var b = fr.closest('.nt-video'); if (b) { b.__ytT = t; vSave(b, t, dur); } }
    });
  });
  /* 이어 보기 저장 — 5초마다 · 길이를 알면 끝 30초 안(또는 95%)이면 「다 봤어요」 */
  function vSave(box, t, dur) {
    var id = box && box.dataset.yt;
    if (!id || !box.classList.contains('vd-big')) return;
    var o = vGet(id), l = isFinite(dur) && dur > 0 ? dur : (+o.l || 0);
    var done = !!(l && (t >= l - 30 || t / l >= 0.95));
    if (!done && Math.abs((+o.p || 0) - t) < 5 && (+o.l || 0) === l && !!o.d === done) return;
    vPut(id, { p: Math.floor(t), l: Math.round(l), d: done || (!!o.d && t < 5) });
  }
  function vRelabel(box) {
    var id = box.dataset.yt, st = vGet(id), pos = +st.p || 0, t = box.querySelector('.vd-big__go .nt-video__title'), go = box.querySelector('.vd-big__go');
    if (!t || !go) return;
    var base = t.getAttribute('data-base') || '';
    if (!base) { base = /^▶ /.test(t.textContent) && !/이어 보기/.test(t.textContent) ? t.textContent : '▶ 수업 영상 보기'; t.setAttribute('data-base', base); }
    t.textContent = st.d ? '✓ 다 봤어요 · 다시 보기' : pos >= 30 ? '▶ 이어 보기 (' + hms(pos) + '부터)' : base;
    if (st.d) go.setAttribute('data-yt-from', '0'); else go.removeAttribute('data-yt-from');
    box.classList.toggle('is-done', !!st.d);
  }
  /* [크게 보기] 주소 — youtu.be/영상번호(?t=초) · 1초 미만이면 처음부터 */
  function ytBigUrl(box) {
    var id = box && box.dataset.yt, t = Math.floor(+(box && box.__ytT) || 0);
    return /^[A-Za-z0-9_-]{11}$/.test(id || '') ? 'https://youtu.be/' + id + (t >= 1 ? '?t=' + t : '') : '';
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var play = t.closest('[data-yt-play]');
    if (play) { var pv = play.closest('.nt-video'); if (pv && play.hasAttribute('data-yt-from')) pv.__from0 = true; playVideo(pv); return; }
    var big = t.closest('[data-yt-big]');
    if (big) {
      var vb = big.closest('.nt-video'), url = ytBigUrl(vb);
      if (url) big.href = url;                                         /* 보던 시점부터 · 링크 그대로 열림(앱이 있으면 앱) */
      var fr = vb && vb.querySelector('.yt-player iframe');
      if (fr) ytSay(fr, { event: 'command', func: 'pauseVideo', args: '' });
      return;
    }
    if (t.closest('[data-yt-close]')) closePlayers(null);
  });

  /* 공지 · 자료 묶음의 날짜 — 그 주 수업일 「10/22(목) 수업」 (주 시작일은 쓰지 않는다 · 20261029i) */
  function weekLabel(n) { return weekName(n.week_start); }

  function setTitle(t) { document.title = t; }

  /* 주요 시험 D-day — hub_get · class_notice_get 이 돌려준 그 반 시험 하나 (이름 · 날짜).
     한국 날짜 기준, 자정마다 다시 센다. 지났거나 없으면 줄을 숨긴다. */
  /* D-day 띠 — 「6월 모의평가 D-42」 (당일 「D-day」 · 지나면 다음 시험 · 그 반에 드는 시험이 없으면 숨김 · migration-034)
     누르면 그 반에 드는 시험 전체가 날짜순으로 작게 펼쳐진다 (지난 시험은 회색 · 20261031c) */
  function renderDday(exam, who) {
    var el = $('#hubDday');
    if (!el || !global.DDay) return;
    var open = false;
    function pickNow() {
      var t = DDay.today(), list = (exam && exam.list) || (exam ? [exam] : []);
      return list.filter(function (x) { return x && x.date >= t; })[0] || null;
    }
    function draw() {
      var t = DDay.today(), cur = pickNow();
      el.hidden = !cur;
      if (!cur) { el.innerHTML = ''; return; }
      var list = (exam && exam.list) || [cur];
      el.innerHTML = '<button type="button" class="dd-btn" aria-expanded="' + open + '">' + esc((who ? who + ' · ' : '') + cur.name + ' ' + DDay.badge(cur, t)) +
          (list.length > 1 ? ' <span class="dd-caret" aria-hidden="true">▾</span>' : '') + '</button>' +
        (open && list.length > 1 ? '<ul class="dd-list">' + list.map(function (x) {
          var past = x.date < t;
          return '<li class="dd-item' + (past ? ' is-past' : '') + (x === cur || (x.name === cur.name && x.date === cur.date) ? ' is-cur' : '') + '"><span>' + esc(x.name) + '</span><span class="num">' +
            esc(global.Lesson && Lesson.md ? Lesson.md(x.date) : x.date) + ' · ' + (past ? '지남' : esc(DDay.badge(x, t))) + '</span></li>';
        }).join('') + '</ul>' : '');
    }
    el.onclick = function (e) { if (e.target.closest('.dd-btn')) { open = !open; draw(); } };
    draw();
    DDay.everyMidnight(draw);
  }

  /* ============================================================
     반 공지 그리기 (두 화면이 같이 쓴다)
     ============================================================ */

  var NOTICE_ROWS = [
    ['curriculum', '📚 커리큘럼'],
    ['literature', '📖 문학 수업'],
    ['reading',    '📰 독서 수업'],
    ['homework',   '✏️ 다음주까지 과제'],
    ['notes',      '💬 특이사항']
  ];

  function noticeBodyHtml(n) {
    var html = '';

    if (String(n.special || '').trim()) {
      html += '<div class="nt-special"><div class="nt-special__label">📌 특별 공지</div>' +
              '<div class="nt-text">' + linkify(n.special) + '</div></div>';
    }

    var rows = NOTICE_ROWS.filter(function (r) { return String(n[r[0]] || '').trim(); });
    if (rows.length) {
      html += '<dl class="nt-rows">' + rows.map(function (r) {
        return '<div class="nt-row"><dt>' + r[1] + '</dt>' +
               '<dd class="nt-text">' + linkify(n[r[0]]) + '</dd></div>';
      }).join('') + '</dl>';
    }

    var mats = (n.materials || []).filter(function (m) { return m && safeUrl(m.url); });
    if (mats.length) {
      html += '<div class="nt-sub">📎 자료</div><div class="nt-files">' + mats.map(function (m) {
        return '<a class="nt-file" href="' + esc(safeUrl(m.url)) + '" target="_blank" rel="noopener">' +
                 '<span class="nt-file__icon" aria-hidden="true">📄</span>' +
                 '<span class="nt-file__name">' + esc(m.name || '자료') + '</span>' +
                 '<span class="nt-file__go" aria-hidden="true">›</span>' +
               '</a>';
      }).join('') + '</div>';
    }

    var vids = (n.videos || []).filter(function (v) { return v && safeUrl(v.url); });
    if (vids.length) {
      html += '<div class="nt-sub">▶️ 수업 영상</div><div class="nt-videos">' + vids.map(function (v) {
        return videoHtml(v.url, esc(v.title || '수업 영상'));
      }).join('') + '</div>';
    }

    return html || '<p class="hub-muted">내용이 없습니다.</p>';
  }

  function noticesHtml(list) {
    if (!list || !list.length) {
      return '<div class="empty">아직 올라온 반 공지가 없습니다.</div>';
    }
    var latest = list[0];
    var html =
      '<div class="card nt-card">' +
        '<h2 class="card-title">📢 ' + esc(weekLabel(latest)) + ' 공지' +
          '<span class="card-note">최신</span></h2>' +
        (String(latest.title || '').trim() ? '<p class="nt-title">' + md(latest.title) + '</p>' : '') +
        lessonLineHtml(latest.week_start) +
        noticeBodyHtml(latest) +
      '</div>';

    if (list.length > 1) {
      html += '<div class="card"><h2 class="card-title">🗂️ 지난 공지<span class="card-note">' +
              (list.length - 1) + '개</span></h2><div class="nt-archive">' +
              moreList(list.slice(1).map(function (n, i) {
                return '<details class="nt-past" data-i="' + (i + 1) + '">' +
                         '<summary><span class="nt-past__week num">' + esc(weekLabel(n)) + '</span>' +
                         '<span class="nt-past__title">' + md(n.title || '') + '</span></summary>' +
                         '<div class="nt-past__body"></div>' +
                       '</details>';
              })) + '</div></div>';
    }
    return html;
  }

  /* 지난 공지는 펼칠 때 그린다. 52주를 한꺼번에 그리지 않는다. */
  function bindArchive(root, list) {
    root.addEventListener('toggle', function (e) {
      var d = e.target;
      if (!d.classList || !d.classList.contains('nt-past') || d.classList.contains('wk-past') || !d.open) return;
      var body = d.querySelector('.nt-past__body');
      if (body && !body.dataset.done) {
        body.innerHTML = lessonLineHtml(list[+d.dataset.i].week_start) + noticeBodyHtml(list[+d.dataset.i]);
        body.dataset.done = '1';
      }
    }, true);
  }

  /* ============================================================
     이번 주 수업 — 수업일 · 과제 기간 · 수업 영상 · 배부 자료/과제 파일 (migration-011)
     hub_get · class_notice_get 의 weekly 만 쓴다. 파일 보관 위치는 받지 않는다.
     ============================================================ */

  var WEEKLY = null;
  var MOGO = null;           /* 모의고사 저장본 (hub_mogo · 20261109b) */
  /* 주간 레포트 아래 「📝 모의고사 기록」 — 그 레포트 기간 시작일부터의 회차는 NEW */
  function drawMogoWeek() {
    var host = document.getElementById('rwMogo');
    if (!host || !global.MogoView) return;
    var since = (RP.data && (RP.data.periodFrom || RP.data.startDate)) || (RP.r && RP.r.week_start) || '';
    host.innerHTML = MogoView.reportBlockHtml(MOGO, String(since).slice(0, 10));
  }
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('[data-mgv-all]') && global.HubMogo) HubMogo.open();
  });
  /* 목록 「더 보기」 (20261217d) — 지난 레포트 · 지난 공지가 많아도 최근 MORE_N 개만 먼저 · 나머지는 눌러서 */
  var MORE_N = 5;
  function moreList(items, li) {
    items = items.filter(Boolean);
    if (items.length <= MORE_N) return items.join('');
    var btn = '<button type="button" class="hub-more" data-more>' + (items.length - MORE_N) + '개 더 보기</button>';
    return items.map(function (h, i) { return i < MORE_N ? h : h.replace(/^<(\w+)/, '<$1 hidden data-more-i'); }).join('') +
      (li ? '<li class="hub-more-li">' + btn + '</li>' : btn);
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-more]');
    if (!b) return;
    var box = b.closest('ul, .nt-archive');
    if (box) Array.prototype.forEach.call(box.querySelectorAll('[data-more-i]'), function (x) { x.hidden = false; x.removeAttribute('data-more-i'); });
    (b.closest('.hub-more-li') || b).remove();
  });
  var PART_NAME = { full: '수업 전체', '1': '1차시', '2': '2차시', makeup: '보강' };
  var PART_ORDER = { full: 0, '1': 1, '2': 2, makeup: 3 };
  /* 한 주 안에서 수업 전체 → 1차시 → 2차시 → 보강 */
  function sortVideos(list) {
    function o(v) { return PART_ORDER[v.part] == null ? 9 : PART_ORDER[v.part]; }
    return list.map(function (v, i) { return { v: v, i: i }; })
      .sort(function (a, b) { return (o(a.v) - o(b.v)) || (a.i - b.i); })
      .map(function (x) { return x.v; });
  }
  /* 영상 한 줄 — 「▶ 수업 영상 보기」 · 여러 개면 차시 이름을 붙인다 (「▶ 1교시 영상 보기」 · 20261031x) */
  var PART_WATCH = { full: '수업 전체 영상 보기', '1': '1교시 영상 보기', '2': '2교시 영상 보기', makeup: '보강 영상 보기' };
  var VD_PLAIN = /^\s*(수업\s*영상|수업\s*전체|전체\s*영상|전체|영상|\d\s*(차시|교시)(\s*영상)?|강의\s*영상|보강(\s*영상)?)?\s*$/;
  function weekVideoHtml(v, i, all, w) {
    var many = all && all.length > 1;
    /* 선생님이 붙인 제목(예: 관동별곡 해설 · 가나 보강)은 그 제목 한 줄 · 기본값이면 「수업 영상 보기」 */
    var label = !VD_PLAIN.test(v.title || '') ? String(v.title).trim()
      : many ? (PART_WATCH[v.part] || '수업 영상 보기') : (v.part === 'makeup' ? '보강 영상 보기' : '수업 영상 보기');
    var u = safeUrl(v.url), id = youtubeId(u);
    if (!id) return videoHtml(v.url, '<span class="vd-watch">▶ ' + esc(label) + (v.personal ? ' · 나만 보는 영상' : '') + '</span>');
    return bigVideoHtml(v, id, u, label, w);
  }
  /* ---------- 큰 수업 영상 카드 (20261228k) ----------
     폭 가득 16:9 썸네일 + 가운데 큰 보라 재생 버튼(아무 데나 누르면 그 자리에서 재생 · [크게 보기] 그대로)
     아래 「12/26(토) 수업 · 3시간 1분」(길이는 이 기기에서 한 번 열어 알게 된 것만) + 폭 가득 보라 버튼
     이 기기에서 보다 만 영상 「▶ 이어 보기 (1:12:30부터)」 · 끝까지 본 영상 「✓ 다 봤어요 · 다시 보기」 (로컬 저장 · 못 써도 오류 없음)
     아직 안 본 새 영상(새 소식 한 곳 NewMarks)이면 썸네일 왼쪽 위 「NEW」 */
  var VNEW = { fresh: '' };
  function vGet(id) { try { var x = JSON.parse(global.localStorage.getItem('mhub.v.' + id) || 'null'); return x && typeof x === 'object' ? x : {}; } catch (e) { return {}; } }
  function vPut(id, o) { if (PV) return; try { global.localStorage.setItem('mhub.v.' + id, JSON.stringify(o)); } catch (e) { /* 저장 못 함 — 이어 보기만 빠짐 */ } }
  function hms(s) {
    s = Math.max(0, Math.floor(+s || 0));
    var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60, p = function (n) { return (n < 10 ? '0' : '') + n; };
    return h ? h + ':' + p(m) + ':' + p(x) : m + ':' + p(x);
  }
  function lenText(s) {
    s = Math.round(+s || 0);
    if (s < 60) return '';
    var h = Math.floor(s / 3600), m = Math.round(s % 3600 / 60);
    return h ? h + '시간' + (m ? ' ' + m + '분' : '') : m + '분';
  }
  function vidIsNew(w) {
    var ws = w && String(w.week_start || '').slice(0, 10);
    if (!ws) return false;
    var nw = global.NewMarks && NewMarks.get ? NewMarks.get().video : false, k = NEWVID_KEY();
    return (nw && k.slice(0, 10) === ws) || (VNEW.fresh && VNEW.fresh.slice(0, 10) === ws);
  }
  var NEWVID_KEY = function () { return ''; };
  var PLAY_SVG = '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true" focusable="false"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.6-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" fill="currentColor"/></svg>';
  function bigVideoHtml(v, id, u, label, w) {
    var st = vGet(id), len = lenText(st.l), done = !!st.d, pos = +st.p || 0;
    var go = done ? '✓ 다 봤어요 · 다시 보기' : pos >= 30 ? '▶ 이어 보기 (' + hms(pos) + '부터)' : '▶ ' + label;
    var meta = [w && w.week_start ? weekName(w.week_start) : '', len].filter(Boolean).join(' · ');
    var custom = label !== '수업 영상 보기';
    return '<div class="nt-video nt-video--yt vd-big' + (done ? ' is-done' : '') + '" data-yt="' + id + '" data-url="' + esc(u) + '">' +
      '<button type="button" class="nt-video__btn vd-big__thumb" data-yt-play aria-label="' + esc(label + ' 재생') + '">' +
        '<span class="vd-big__img" style="background-image:url(https://i.ytimg.com/vi/' + id + '/hqdefault.jpg)"></span>' +
        '<span class="vd-big__play">' + PLAY_SVG + '</span>' +
        (vidIsNew(w) ? '<span class="vd-big__new">NEW</span>' : '') +
      '</button>' +
      '<p class="vd-big__meta num">' + esc(meta) + (custom ? '<span class="vd-big__lbl">' + esc(label) + '</span>' : '') + (v.personal ? '<span class="vd-big__lbl">나만 보는 영상</span>' : '') + '</p>' +
      '<button type="button" class="vd-big__go" data-yt-play' + (done ? ' data-yt-from="0"' : '') + '><span class="nt-video__title">' + esc(go) + '</span></button>' +
    '</div>';
  }

  /* 「어떤 수업이었는지」 (20261031t · migration-046) — 확정된 수업 내용 요약 · 키워드 칩(복습 노트 「다룬 지문」 우선) */
  function lessonLines(w) { return ((w && w.lessons) || []).map(function (x) { return String(x || '').trim(); }).filter(Boolean); }
  /* 「수업」 카드 안 (20261031x) — 큰 제목 없이 차시마다 「1교시  독서 · 인문」 머리말 + 점 목록 (예전 한 줄 요약도 같은 모양)
     키워드는 # 없이 · 수업 영상 탭 카드(opt.kws)에서만 */
  function lessonInfoHtml(w, vids, opt) {
    var lines = lessonLines(w), kws = opt && opt.kws ? ((w && w.keywords) || []).filter(function (k) { return String(k || '').trim(); }).slice(0, 5) : [];
    if (!lines.length && !kws.length) return '';
    return '<div class="vd-info">' +
      (lines.length ? ReportView.lessonBlocksHtml(lines) : '') +
      (kws.length ? '<div class="vd-kws" aria-label="수업 영상 키워드">' + kws.map(function (k) { return '<span class="vd-kw">' + esc(k) + '</span>'; }).join('') + '</div>' : '') +
    '</div>';
  }
  function vdText(x) { return [weekName(x.w.week_start)].concat(lessonLines(x.w), (x.w.keywords || []), x.vids.map(function (v) { return v.title || ''; })).join(' ').toLowerCase(); }

  function plusDays(iso, n) {
    var d = new Date(iso + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }

  function lessonOf(weekStart) {
    if (!WEEKLY || !WEEKLY.schedule || !global.Lesson || !weekStart) return null;
    return Lesson.of(WEEKLY.schedule, String(weekStart).slice(0, 10));
  }

  /* 공지 · 자료 카드 위의 "수업일 10/15(목) · 과제 기간 10/8~10/14" */
  function lessonLineHtml(weekStart) {
    var L = lessonOf(weekStart);
    if (!L) return '';
    return '<p class="nt-lesson' + (L.canceled ? ' nt-lesson--off' : '') + '">' + (L.canceled ? '🔕 ' : '🗓️ ') + esc(Lesson.line(L)) + '</p>';
  }

  /* 레포트 목록 — 수업일이 있는 레포트는 "10/15(목) 수업", 예전 레포트는 기간 */
  function reportLabel(r) {
    if (r.lesson_date && ReportView.dowDate) return ReportView.dowDate(r.lesson_date) + ' 수업';
    return weekName(r.week_start);
  }

  /* 그 주 수업일 「10/22(목) 수업」 — 수업 요일을 정하기 전 예전 주는 「10/18까지」 (주 시작일은 쓰지 않는다 · 20261029i) */
  function weekName(weekStart) {
    var L = lessonOf(weekStart);
    if (L && L.date) return Lesson.md(L.date) + ' 수업';
    var ws = String(weekStart || '').slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(ws) ? ReportView.shortDate(plusDays(ws, 6)) + '까지' : '';
  }

  function sizeText(b) {
    b = Number(b) || 0;
    return b >= 1048576 ? (b / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(b / 1024)) + 'KB';
  }

  /* 확정된 수업 내용 (AI 요약을 직원이 [확정]한 것만 · migration-012) — "1차시: …" */
  function lessonsHtml(lines) {
    var list = (lines || []).filter(function (t) { return String(t || '').trim(); });
    if (!list.length) return '';
    return '<div class="nt-sub">📖 수업 내용</div>' + ReportView.lessonBlocksHtml(list);
  }

  function weekBodyHtml(w) {
    var html = lessonsHtml(w.lessons);
    var vids = sortVideos((w.videos || []).filter(function (v) { return v && safeUrl(v.url); }));
    if (vids.length) {
      html = '<div class="nt-sub">▶️ 수업 영상</div><div class="nt-videos">' + vids.map(function (v, i, a) { return weekVideoHtml(v, i, a, w); }).join('') + '</div>' + html;   /* 영상이 요약보다 위 (20261228k) */
    }
    html += filesOf(w);                 /* 카드 — 필수 과제 → 선택 과제 → 배부 자료 (20261029i) */
    return html || '<p class="hub-muted">이 주에는 영상 · 자료가 없습니다.</p>';
  }

  function weeklyHtml(weekly) {
    if (!weekly) return '';
    var weeks = weekly.weeks || [];
    if (!weeks.length) {
      /* 영상 · 자료는 아직 없지만 수업 요일은 있을 때 — 이번 주 수업일만 */
      var t = (global.DDay && DDay.today) ? DDay.today() : new Date().toISOString().slice(0, 10);
      var mon = plusDays(t, -((new Date(t + 'T00:00:00Z').getUTCDay() + 6) % 7));
      var line = lessonLineHtml(mon);
      return line ? '<div class="card wk-card"><h2 class="card-title">🏃 이번 주 수업</h2>' + line + '</div>' : '';
    }
    var latest = weeks[0];
    var html =
      '<div class="card wk-card">' +
        '<h2 class="card-title">🏃 ' + esc(weekName(latest.week_start)) + ' 영상 · 자료' +
          '<span class="card-note">최신</span></h2>' +
        lessonLineHtml(latest.week_start) +
        weekBodyHtml(latest) +
      '</div>';
    if (weeks.length > 1) {
      html += '<div class="card"><h2 class="card-title">🗂️ 지난 수업 영상 · 자료<span class="card-note">' +
              (weeks.length - 1) + '주</span></h2><div class="nt-archive">' +
              weeks.slice(1).map(function (w, i) {
                return '<details class="nt-past wk-past" data-w="' + (i + 1) + '">' +
                         '<summary><span class="nt-past__week num">' + esc(weekName(w.week_start)) + '</span>' +
                         '<span class="nt-past__title">' + esc(weekCount(w)) + '</span></summary>' +
                         '<div class="nt-past__body"></div>' +
                       '</details>';
              }).join('') + '</div></div>';
    }
    return html;
  }

  function weekCount(w) {
    var parts = [];
    if ((w.lessons || []).length) parts.push('수업 내용');
    if ((w.videos || []).length) parts.push('영상 ' + w.videos.length);
    if ((w.files || []).length) parts.push('자료 ' + w.files.length);
    return parts.join(' · ');
  }

  /* 자료 내려받기 — 앱 안 모드면 앱 밖 주소로 가지 않고 AppMode 규칙(사진은 크게 보기 · 그 밖은 안내 한 줄 · 20261204b) */
  function goUrl(url, near) {
    if (global.AppMode && global.AppMode.on && global.AppMode.go) { global.AppMode.go(url, near); return; }
    location.href = url;
  }
  function bindFiles(root, code) {
    root.addEventListener('click', function (e) {
      var b = e.target.closest('[data-file]');
      if (!b || b.disabled) return;
      b.disabled = true;
      fileUrl(code, b.dataset.file).then(function (res) {
        if (res && res.ok && res.url) { goUrl(res.url, b); return; }
        flash((res && res.message) || '내려받지 못했습니다. 잠시 뒤 다시 눌러 주세요');
      }).catch(function () { flash('내려받지 못했습니다. 인터넷 연결을 확인해 주세요'); })
        .then(function () { setTimeout(function () { b.disabled = false; }, 1200); });
    });
  }

  /* 지난 주 펼치기 · 파일 내려받기 */
  function bindWeekly(root, code) {
    root.addEventListener('toggle', function (e) {
      var d = e.target;
      if (!d.classList || !d.classList.contains('wk-past') || !d.open) return;
      var body = d.querySelector('.nt-past__body');
      if (body && !body.dataset.done && WEEKLY) {
        var w = (WEEKLY.weeks || [])[+d.dataset.w];
        if (w) body.innerHTML = lessonLineHtml(w.week_start) + weekBodyHtml(w);
        body.dataset.done = '1';
        loadThumbs(body, code);
      }
    }, true);

    root.addEventListener('click', function (e) {
      var b = e.target.closest('[data-file]');
      if (!b || b.disabled) return;
      b.disabled = true;
      b.classList.add('is-busy');
      fileUrl(code, b.dataset.file).then(function (res) {
        if (res && res.ok && res.url) { goUrl(res.url, b); return; }
        flash((res && res.message) || '내려받지 못했습니다. 잠시 뒤 다시 눌러 주세요');
      }).catch(function () {
        flash('내려받지 못했습니다. 인터넷 연결을 확인해 주세요');
      }).then(function () {
        setTimeout(function () { b.disabled = false; b.classList.remove('is-busy'); }, 1200);
      });
    });
  }

  /* ============================================================
     수업 영상 탭 (#코드/videos · 탭 이름 「수업 영상」, 안 제목 「강의 다시 보기」) — 영상이 있는 주만, 최신 주가 위.
       최근 4주는 펼쳐 두고, 그 앞 주는 [이전 주 더 보기].
       보강 영상은 서버가 대상 학생에게만 준다 (그대로 쓴다).
     ============================================================ */
  function videoWeeks() {
    return ((WEEKLY && WEEKLY.weeks) || []).map(function (w) {
      return { w: w, vids: sortVideos((w.videos || []).filter(function (v) { return v && safeUrl(v.url); })) };
    }).filter(function (x) { return x.vids.length; });
  }
  function videoWeekCard(x) {
    return '<div class="card vd-week">' +
             '<h2 class="card-title">' + esc(weekName(x.w.week_start)) + '</h2>' +
             '<div class="nt-videos">' + x.vids.map(function (v, i, a) { return weekVideoHtml(v, i, a, x.w); }).join('') + '</div>' +   /* 날짜 제목 → 큰 영상 → 요약 → 키워드 (20261228k 원장 결정) */
             lessonInfoHtml(x.w, x.vids, { kws: true }) +
           '</div>';
  }
  function renderVideos(host) {
    var list = videoWeeks();
    var head = '<h2 class="vd-title">강의 다시 보기</h2>';
    if (!list.length) { host.innerHTML = head + '<div class="empty">아직 올라온 수업 영상이 없습니다.</div>'; return; }
    /* 맨 위 키워드로 찾기 — 키워드 · 차시 한 줄 · 영상 제목 · 수업일에서 (찾는 중에는 모든 주에서) */
    host.innerHTML = head +
      '<label class="vd-find"><span class="sr-only">키워드로 찾기</span><input type="search" class="vd-find__in" data-vd-find placeholder="키워드로 찾기 (예: 진달래꽃 · 비문학)" autocomplete="off"></label>' +
      '<div class="vd-list" data-vd-list></div>';
    var box = host.querySelector('[data-vd-list]'), all = false;
    function draw(q) {
      q = String(q || '').trim().toLowerCase();
      var hit = q ? list.filter(function (x) { return vdText(x).indexOf(q) !== -1; }) : list;
      if (q) { box.innerHTML = hit.length ? hit.map(videoWeekCard).join('') : '<div class="empty">「' + esc(q) + '」이(가) 들어간 수업 영상이 없습니다.</div>'; return; }
      box.innerHTML = (all ? list : list.slice(0, 4)).map(videoWeekCard).join('') +
        (!all && list.length > 4 ? '<div id="vdMore"><button type="button" class="hub-more" data-vd-more>이전 주 더 보기 <span class="num">(' + (list.length - 4) + '주)</span></button></div>' : '');
    }
    draw('');
    host.oninput = function (e) { if (e.target.hasAttribute && e.target.hasAttribute('data-vd-find')) draw(e.target.value); };
    host.onclick = function (e) {
      if (!e.target.closest('[data-vd-more]')) return;
      all = true;
      draw(host.querySelector('[data-vd-find]').value);
    };
  }

  function fileUrl(code, id) {
    if (PV) return PV.fileUrl(id);
    return fetch(CFG.supabase.url + '/functions/v1/' + (CFG.fileFunction || 'class-file'), {
      method: 'POST',
      headers: { 'apikey': CFG.supabase.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'url', code: code, id: id })
    }).then(function (r) { return r.json().catch(function () { return { ok: false }; }); });
  }


  /* 머리 — 「학생용」 / 「학부모용」 작게 */
  function roleTag(role) {
    var top = $('.hub-head__top');
    if (!top || !role) return;
    var t = document.createElement('span');
    t.className = 'hub-role hub-role--' + role;
    t.textContent = role === 'student' ? '학생용' : '학부모용';
    var id = top.querySelector('.hub-head__id');
    (id || top).appendChild(t);
  }

  /* 학생 입구로 로그인한 기기 — 머리에 [로그아웃] (이 기기에 남긴 학생 링크 코드를 지우고 입구로) */
  function logoutButton(EL) {
    var head = $('#hubHead');
    if (!head || document.getElementById('hubLogout')) return;
    var b = document.createElement('button');
    b.type = 'button';
    b.id = 'hubLogout';
    b.className = 'hub-logout';
    b.textContent = '로그아웃';
    b.addEventListener('click', function () {
      EL.clear();
      if (EL.last) EL.last('');
      global.location.replace('../s/?out=1');
    });
    head.appendChild(b);
  }

  /* 이 기기에 기억할까요? (20261110k)
     이미 기억한 기기 · 학생 입구에서 「로그인 유지」로 들어온 기기 → 그대로 기억(묻지 않음)
     처음 연 기기 → 맨 위에 묻는 칸 · [기억하기]를 눌러야만 기억 · [이번만]이면 이 창(탭)에서는 다시 묻지 않음 */
  /* 20261202a — 맨 위 큰 상자 대신 페이지 맨 아래(「다른 학생으로 보기」 바로 위) 작은 한 줄
     「📱 이 폰에서 링크 없이 바로 열기 [기억하기] [이번만]」 · 한 번 고르면 이 기기에서 다시 안 뜸(이 링크 기준 · localStorage · 못 쓰면 이 창만)
     「홈 화면에 추가」 띠(a2hs.js)도 맨 위에서 이 자리로 — 어느 탭이든 맨 위는 게임 카드 · 탭 내용부터 */
  function bottomHost() {
    var b = document.getElementById('hubBottom');
    if (b) return b;
    var root = $('#hubRoot');
    if (!root) return null;
    b = document.createElement('div');
    b.className = 'hub-bottom';
    b.id = 'hubBottom';
    var exit = document.getElementById('hubExit');
    if (exit && exit.parentNode === root.parentNode) root.parentNode.insertBefore(b, exit);
    else root.parentNode.insertBefore(b, root.nextSibling);
    return b;
  }
  /* 20261231f — 「다음부터 바로 열기 [기억] [이번만]」은 「홈 화면에 추가하기」 칸 안으로 합침 · 홈 화면에 추가를 누르면 이 기기 기억도 같이 */
  /* 20270101c — 묻는 줄은 따로 붙이지 않고 늘 띠 안에만(띠가 없으면 — 컴퓨터 · 홈 화면 앱 · [다음에] 7일 — 묻는 줄도 없음 · 예전엔 홈 맨 아래에 홀로 남았다)
     기억 기능(localStorage · 로그인 유지로 들어온 기기 · 이미 기억한 기기 · 홈 화면에 추가 누르면 기억)은 그대로 */
  var KEEP = { EL: null, code: '', box: null };
  function keepMerge() {
    var band = document.getElementById('a2hsBand'), box = KEEP.box;
    if (!box) return;
    if (band && box.parentNode !== band) { box.classList.add('hub-mem--in'); band.appendChild(box); }
    else if (!band && box.parentNode) box.parentNode.removeChild(box);
  }
  document.addEventListener('click', function (e) {
    if (!(e.target.closest && e.target.closest('#a2hsBand [data-a2hs-add]')) || PV || !KEEP.EL || !KEEP.code) return;
    try { KEEP.EL.last(KEEP.code); } catch (er) { /* 기억만 빠짐 */ }
    try { global.localStorage.setItem('mhub.memask.' + KEEP.code, '1'); } catch (er) {}
    var box = document.getElementById('hubMem'); if (box) box.remove(); KEEP.box = null;
  });
  function rememberAsk(EL, code, kept) {
    if (KEEP.box && KEEP.code !== code) { if (KEEP.box.parentNode) KEEP.box.parentNode.removeChild(KEEP.box); KEEP.box = null; }   /* 다른 학생 링크로 바뀌면 앞 학생 줄은 버림 */
    KEEP.EL = EL; KEEP.code = code;
    var ls = function (k) { try { return global.localStorage.getItem(k) || ''; } catch (e) { return ''; } };
    if (kept || EL.last() === code || ls(EL.KEY) === code) { EL.last(code); return; }
    var SK = 'mhub.memask.' + code;
    if (ls(SK)) return;
    try { if (global.sessionStorage.getItem(SK)) return; } catch (e) {}
    if (KEEP.box || document.getElementById('hubMem')) { keepMerge(); return; }
    var box = document.createElement('div');
    box.className = 'hub-mem';
    box.id = 'hubMem';
    box.setAttribute('role', 'region');
    box.setAttribute('aria-label', '이 기기에 기억');
    /* 20261217e (팀 피드백) — 짧게 「다음부터 바로 열기 [기억] [이번만]」 · 기능 그대로 */
    box.innerHTML = '<span class="hub-mem__t">다음부터 바로 열기</span>' +
      '<span class="hub-mem__b"><button type="button" data-mem="yes">기억</button><button type="button" data-mem="no">이번만</button></span>';
    box.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-mem]');
      if (!b) return;
      if (b.getAttribute('data-mem') === 'yes') EL.last(code);
      try { global.localStorage.setItem(SK, '1'); } catch (er) {}
      try { global.sessionStorage.setItem(SK, '1'); } catch (er) {}
      box.remove(); KEEP.box = null;
    });
    KEEP.box = box;
    keepMerge();
  }

  /* 코치룸 미리보기 띠 */
  /* 띠 글은 코치룸(preview.js)이 정한다 — 「이 주차 · 아직 공개 전입니다 · 공개하면 학부모에게 이렇게 보입니다」 등 (20261029g) */
  function previewBand() {
    var b = document.getElementById('pvBand');
    if (!b) {
      b = document.createElement('div');
      b.id = 'pvBand';
      b.className = 'pv-band';
      document.body.insertBefore(b, document.body.firstChild);
    }
    b.textContent = PV.band || ('미리보기 — 조교 화면 · ' + (PV.role === 'student' ? '학생 링크' : '학부모 링크') + '로 열었을 때 모습입니다. 눌러도 아무것도 바뀌지 않습니다');
  }

  /* ============================================================
     홈 화면에 추가하는 법 (개인 페이지) · 카톡 안에서 열었을 때 안내
     ============================================================ */

  function inKakao() { return /KAKAOTALK/i.test(navigator.userAgent || ''); }

  function kakaoNoteHtml() {
    if (!inKakao()) return '';
    return '<div class="card a2hs-kakao">💡 카톡 안에서 열었어요. 홈 화면에 추가하려면 오른쪽 아래(또는 위) <b>⋮ · ⋯</b> → <b>다른 브라우저로 열기</b> 를 눌러 주세요.</div>';
  }

  function homeGuideHtml() {
    /* a2hs.js 가 있으면 버튼 하나 — 누르면 지금 브라우저에 맞는 방법 그림 (20261101k) */
    if (global.A2HS) return '<div class="card a2hs-how"><button type="button" class="a2hs-how__btn" data-a2hs-how>📱 홈 화면에 추가하는 법</button><p class="hub-muted">다음부터 링크를 찾지 않고 앱처럼 바로 열려요.</p></div>';
    return '<details class="card a2hs">' +
      '<summary>📲 홈 화면에 추가하는 법 — 다음부터 링크를 찾지 않고 바로 열어요</summary>' +
      '<p class="a2hs__warn">카톡 안에서는 추가가 안 돼요. 먼저 <b>⋮ · ⋯ → 다른 브라우저로 열기</b> 로 연 다음 아래대로 하세요.</p>' +
      '<div class="a2hs__os"><b>갤럭시 (삼성 인터넷)</b><ol><li>아래쪽 <b>≡ 메뉴</b></li><li><b>현재 페이지 추가</b> → <b>홈 화면</b></li></ol></div>' +
      '<div class="a2hs__os"><b>갤럭시 (크롬)</b><ol><li>오른쪽 위 <b>⋮</b></li><li><b>홈 화면에 추가</b> → <b>추가</b></li></ol></div>' +
      '<div class="a2hs__os"><b>아이폰 (Safari)</b><ol><li>아래쪽 <b>공유 버튼 (□↑)</b></li><li><b>홈 화면에 추가</b> → <b>추가</b></li></ol></div>' +
      '<p class="hub-muted">홈 화면 아이콘에는 이 학생의 개인 링크가 그대로 담깁니다. 다른 사람과 휴대폰을 같이 쓰면 주의해 주세요.</p>' +
    '</details>';
  }


  /* ============================================================
     앱 기록 — 한 번만 불러와 레포트 · 과제 상세 탭 · 누적 추이가 같이 쓴다 (app-week.js)
     ============================================================ */
  var APP = { code: '', p: null, info: null, asof: '', syncAt: '' };
  /* 끝난(종강 · 보관) 현강 반 「완주 기록」 (20261216c · ended-class.js · migration-162) — 지금 듣는 반이 하나도 없을 때만 { name, line, from, to, next }
     켜지면 앱 기록은 그 기간만(appData) · 화면의 「오늘」은 기간 다음 날(todayISO) — 기간 뒤 ✕ · 아직 안 온 날 · 달리는 중 · 0일 연속 없음 */
  var END = null;
  /* 미수강 (20261225g · migration-216 과 같은 규칙) — 반 정보(hub_class_mode)와 앱 기록이 모두 오면 NoteStats.enrolled 로 「수강 중」인지 봄
     코치룸 지금 반도 · 앱의 지금 관리 대상 반(월별 · 썸머 · 윈터 마라톤)도 없으면(「언어와 매체 8주완성」 같은 반만 남음) 마지막 관리 대상 반 「완주 기록」(EndedClass.fromApp)
     — 이번 주 ✕ · 「0일 연속」 · 「n/253일」 대신 끝난 반과 같은 화면 · 반 정보를 못 받았거나 결산(?y=) 화면이면 예전 그대로 */
  var APP_RAW = { code: '', v: null }, END_HOOK = null;
  /* 체험 (20261225h · trial-view.js · migration-217 _hub_trial 과 같은 규칙) — 수강 중이 아니고 가장 늦게 시작한 반이 체험 반(체험마라톤 3일 · 5일)이면
     「끝난 반 완주 기록」 대신 체험 홈 · 체험 레포트(탭 둘만) · 코치룸의 보관한 현강 반(END · src 없음)이 체험보다 늦게 시작했으면 끝난 반 그대로 */
  var TRIAL = null, TRIAL_INFO = { code: '', v: null }, TRIAL_WANT = false;
  function appEndCheck(code, v) {
    if (TRIAL || !v || !MODE || !MODE.m || MODE.yeOn || MODE.code !== code || !global.NoteStats || !NoteStats.enrolled) return false;
    var t = realToday();
    try {
      if (NoteStats.enrolled(MODE.m, v, t) !== false) return false;
      var tr = global.TrialView && TrialView.pick ? TrialView.pick(v, t) : null;
      if (tr && !(END && END.src !== 'app' && END.from > tr.from)) { TRIAL = tr; END = null; MODE.end = null; return true; }
      if (END || !global.EndedClass || !EndedClass.fromApp) return false;
      var p = EndedClass.fromApp(v, t);
      /* 20261225j — 코치룸 반이 끝났는데(끝나는 날 지남 · 반은 아직 보관 전) 그 반이 앱 관리 대상 반보다 늦게 끝났으면 그 반 「완주 기록」 */
      var hp = EndedClass.fromHub ? EndedClass.fromHub(MODE.m, t) : null;
      if (hp && (!p || p.gen || hp.to > p.to)) p = hp;
      if (!p) return false;
      END = p; MODE.end = p;
      return true;
    } catch (e) { return false; }
  }
  /* 「11월 28일 기준」 — 앱에서 계정을 찾지 못해 예전 값을 보여 줄 때만 (20261203a) */
  function asofText() {
    var t = APP.asof ? new Date(APP.asof) : null;
    if (!t || isNaN(t)) return '';
    var k = new Date(t.getTime() + 9 * 3600000);
    return (k.getUTCMonth() + 1) + '월 ' + k.getUTCDate() + '일 기준';
  }
  function asofHtml() { var s = asofText(); return (s ? '<p class="app-asof" data-app-asof>📅 앱 기록 ' + esc(s) + '</p>' : '') + syncAgoHtml(); }
  /* 「앱 기록 반영: n분 전」 작은 줄 (20261222h · sync-pend.js) — 서버가 앱 기록을 마지막으로 받은 때 · 모르면 없음 */
  function syncAgoHtml() { return APP.syncAt && global.SyncPend ? SyncPend.agoHtml(APP.syncAt) : ''; }
  /* 과제 수정 (migration-038 · 20261031j) — 선생님이 고친 날은 고친 값으로 (바꾼 상태만 · 사유나 「수정」 표시는 없다)
     공개한 레포트 기간은 공개할 때 담은 값 · SQL 이 아직 없으면 앱 기록 그대로 */
  function hwFix(code) {
    return Promise.resolve().then(function () { return rpc('hub_hw_fix', { p_code: code }); })
      .then(function (m) { return m && typeof m === 'object' ? m : {}; }, function () { return {}; });
  }
  /* 수강 시작일 — 레포트(report_data.startOn · 코치룸이 공개할 때 담는다)에서 · 그 앞 날은 「신입생」 (20261031q) */
  var HUBSTART = '';
  /* 셈 시작일 (20261229n · migration-259 hub_open.count) — 개강 기준일 · 학생 시작일 중 늦은 날이 그 반 수업일이면서 과제일이면(화요일 밤 줌 수업 · 월 ~ 금 과제) 다음 날
     그 밖의 반은 count 가 학생 시작일 그대로라 예전과 같다 · 259 전이면 count 없음(예전 그대로) */
  function cntFrom() { var c = OPEN.count || ''; return c > HUBSTART ? c : HUBSTART; }
  function withStart(d) { var s = cntFrom(); return d && s && !(d.startOn && String(d.startOn).slice(0, 10) >= s) ? Object.assign({}, d, { startOn: s }) : d; }   /* 둘 중 늦은 날 (20261227m) */
  /* 20261227m — 현강 학생 수강 시작일을 서버에서 늘 받는다(hub_start_on · migration-236 · 학생 시작일과 반 첫 수업일 중 늦은 날)
     예전에는 공개한 레포트에서만 받아 첫 레포트 전에는 앱 반 달력의 개강 전 날짜가 「✕ 미제출」로 보였다 · 레포트 값과 둘 중 늦은 날 · 236 전 · 실패면 예전 그대로 */
  /* 20261228k — 개강 기준일(한 곳 · migration-244 hub_open) { start: 반 첫 수업일 · 학생 수강 시작일 중 늦은 날, task: 그 반 첫 과제 시작일 }
     레포트 과제 기간 · 홈 「이번 주」 ◀ · 달력 · 과제 탭이 그 앞 주로 가지 않게 · 코치룸 미리보기도 같은 규칙(staff_hub_open) · 244 전이면 hub_start_on 만 */
  var OPEN = { code: '', p: null, start: '', task: '', count: '' };
  function isDay(x) { return /^\d{4}-\d{2}-\d{2}$/.test(String(x || '')); }
  function openOf(code) {
    if (OPEN.code === code && OPEN.p) return OPEN.p;
    var prev = OPEN.code === code ? OPEN.src || '' : '';
    if (OPEN.code !== code) { OPEN.start = ''; OPEN.task = ''; OPEN.count = ''; }       /* 같은 학생 다시 물음(finRetry)이면 받은 값은 그대로 두고 답이 오면 바꿈 */
    OPEN.code = code; OPEN.ok = false; OPEN.src = '';
    /* 20270101e — 어디서 받았는지(OPEN.src) — 'open' = hub_open 이 날짜를 줌(서버: 기본 반이 현강) · 'noday' = hub_open 이 답했는데 날짜 없음(기본 반이 온라인 등)
       'start' = hub_open 을 못 받아 hub_start_on 으로 · '' = 둘 다 못 받음(개강 기준일 모름) — 기록증 판단(finGate)이 씀 */
    var asked = false;
    OPEN.p = Promise.resolve().then(function () { return rpc('hub_open', { p_code: code }); }).then(function (o) {
      asked = true;
      if (o && typeof o === 'object' && isDay(String(o.start || '').slice(0, 10))) return { src: 'open', start: String(o.start).slice(0, 10), task: isDay(String(o.task || '').slice(0, 10)) ? String(o.task).slice(0, 10) : '', count: isDay(String(o.count || '').slice(0, 10)) ? String(o.count).slice(0, 10) : '' };
      throw new Error('none');
    }).catch(function () {
      if (PV) return { src: asked ? 'noday' : '', start: '', task: '' };
      return Promise.resolve().then(function () { return rpc('hub_start_on', { p_code: code }); })
        .then(function (v) { v = String(v || '').slice(0, 10); return { src: asked ? 'noday' : isDay(v) ? 'start' : '', start: isDay(v) ? v : '', task: '' }; }, function () { return { src: asked ? 'noday' : '', start: '', task: '' }; });
    }).then(function (o) {
      if (OPEN.code === code) { if (o.src || !OPEN.start) { OPEN.start = o.start; OPEN.task = o.task; OPEN.count = o.count || ''; } OPEN.src = o.src || prev; OPEN.ok = true; if (o.start && o.start > HUBSTART) HUBSTART = o.start; }
      return o;
    });
    return OPEN.p;
  }
  function startOnOf(code) { return openOf(code).then(function (o) { return o.start || ''; }); }
  /* 개강 기준일(아는 것 중 늦은 날) */
  function openDay(d) {
    var a = OPEN.start || '', b = HUBSTART || '', c = d && isDay(String(d.startOn || '').slice(0, 10)) ? String(d.startOn).slice(0, 10) : '';
    return [a, b, c].filter(isDay).sort().pop() || '';
  }
  /* 달마다 기록증 「늦은 개강 달 빼기」 판단 — 한 곳 (20270101e · FinishHub 한 목록 → 홈 새 소식 카드 · 배지 탭 모음 · 바로가기 「배지」 카드가 모두 이 값)
     null = 아직 모름(그리지 않고 기다림) · '' = 규칙 없음(온라인 화면 · 현강 반 없음) · 'YYYY-MM-DD' = 개강 기준일(그 달 첫 주 뒤면 그 달 뺌)
     · 반 종류(hub_class_mode)와 개강 기준일(hub_open) 둘 다 답을 받은 뒤에만 정함(먼저 오는 쪽 · 늦게 오는 쪽 상관없이)
     · 날짜는 서버 개강 기준일(OPEN.start) 하나만 — 예전엔 openDay(다른 화면이 나중에 아는 늦은 날 HUBSTART 도 섞음)라 과제 탭 · 레포트를 먼저 열면 1월로 밀려 12월이 다시 보였다
     · 반 종류를 못 받으면 서버 개강 기준일로 가름(hub_open 이 날짜를 주면 기본 반이 현강) · 예전엔 '' 라 늦은 개강 달이 보였다
     · 개강 기준일을 못 받으면(hub_open · hub_start_on 둘 다 실패) 현강이면 모름(null) — 다음에 다시 물음 · 예전엔 '' 라 보였다 */
  function finGate(code, M) {
    if (!M || !M.got || OPEN.code !== code || !OPEN.ok) return null;
    if (!M.fail) {
      if (M.online || M.noHyun) return '';
      return OPEN.src ? OPEN.start || '' : null;
    }
    if (OPEN.src === 'open') return OPEN.start;
    if (OPEN.src === 'noday') return '';
    return null;                                                          /* 반 종류도 개강 기준일도 못 받음 · hub_start_on 만 받음(현강인지 모름) */
  }
  function finRetry(code, M) {                                             /* 개강 기준일을 못 받아 정하지 못했으면 한 번 더 물음(그릴 때마다 · 한 번에 하나) */
    if (OPEN.code === code && OPEN.ok && (!OPEN.src || (OPEN.src === 'start' && M && M.fail))) OPEN.p = null;
    return openOf(code);
  }
  /* 첫 수업 레포트 — 그 레포트 과제 기간(수업 전 일주일)이 통째로 개강 기준일 앞 */
  function preOpen(ld) {
    var o = openDay(null), pw = ld && global.AppWeek ? AppWeek.lastWeek(ld) : null;
    return !!(o && pw && (pw.rest ? plusDays(pw.to, -1) : pw.to) < o);          /* 평일 수업 반 — 기간 끝 수업일은 과제 없는 날 (20261229b) */
  }
  /* 「첫 수업 레포트예요 · 과제는 12/28(월)부터 시작해요」 */
  function firstRepText() { return '첫 수업 레포트예요' + (OPEN.task ? ' · 과제는 ' + Lesson.md(OPEN.task) + '부터 시작해요' : ''); }
  function firstRepHtml() { return '<div class="card awb aw-card rw-first" id="rwFirst"><h2 class="card-title">지난주 과제</h2><p class="awb-wait">' + esc(firstRepText()) + '</p></div>'; }
  function appData(code) {
    /* 셈 반 나눔(AppCls)은 현강 화면만 — 온라인 화면은 예전 기록 그대로(구간 · 환급 셈 그대로) · 화면을 바꾸면 다시 만든다 (20261229h) */
    if (APP.code !== code || !APP.p || (APP.split && APP.cv !== !!MODE.online)) {
      APP.code = code;
      APP.cv = !!MODE.online;
      APP.syncAt = '';
      APP.p = Promise.all([appReport(code), hwFix(code), startOnOf(code)]).then(function (x) {
        if (x[2] && x[2] > HUBSTART) HUBSTART = x[2];
        var r = x[0];
        APP.why = r && !r.ok ? String(r.reason || '') : '';      /* 'expired' — 링크 만료 (과제 상세 탭 안내 · 20261031n) */
        /* 연결이 안 된 것(nolink · expired · 저장본 없음)과 불러오기 실패(시간 초과 · 서버 · 네트워크)를 가른다 (20261118a · 온라인 화면 [다시 시도]) */
        APP.fail = !!(r && !r.ok && APP.why && APP.why !== 'nolink' && APP.why !== 'expired');
        /* 끊긴 연결(앱에서 계정을 못 찾음 · migration-134 stale) — 값은 그대로 두고 「n월 n일 기준」만 붙인다 (20261203a) */
        APP.asof = r && r.ok && r.stale && r.at ? String(r.at) : '';
        /* 받은 기록이 없으면 상태만 따로(hub_app_state · migration-166 · 20261217c) — 연결 없음 · 아직 안 받아 봄 · 받아 봤는데 없음 · 166 전이면 예전 판정 */
        if (!(r && r.ok)) {
          APP.st = null;
          if (PV || APP.fail) return null;
          return Promise.resolve().then(function () { return rpc('hub_app_state', { p_code: code }); })
            .then(function (st) { APP.st = st && typeof st === 'object' && st.state ? st : null; return null; }, function () { return null; });
        }
        /* 앱 옛 기록(수강 시작일 앞 · 104) — data.old 로 붙여 두면 능력치 · 학습 분석 · 배지 칸만 합친다(경험치 · 퀘스트 · 과제 칸은 안 씀) */
        var base = r.data || {};
        APP.split = !!(global.AppCls && AppCls.split(base));
        if (global.AppCls && !MODE.online) base = AppCls.view(base);                     /* 앱 반이 둘 이상(국어 마라톤 + 문법 특강)이면 셈 반 기록만 · 특강은 base.sp (AppCls 한 곳 · 20261229h) */
        if (r.old && typeof r.old === 'object' && Array.isArray(r.old.history)) base = Object.assign({}, base, { old: r.old });
        base = global.AppWeek && AppWeek.withFix ? AppWeek.withFix(base, x[1]) : base;
        APP.raw = base; syncRest();                                   /* 규칙이 그 앱 달력에 맞는지(AppWeek.fits) 다시 (20261229f) */
        if (x[2] && !(base.startOn && String(base.startOn).slice(0, 10) >= x[2])) base = Object.assign({}, base, { startOn: x[2] });
        /* 집계 중 (20261222h · sync-pend.js) — 저장본은 받은 시각(r.at = fetched_at) · 앱에서 바로 받은 것은 지금
           받은 날 뒤 · 오늘 앞 평일의 안 낸 칸은 ✕ 대신 「집계 중」(세지 않음) */
        APP.syncAt = r.at ? String(r.at) : new Date().toISOString();
        return global.SyncPend ? SyncPend.mark(base, APP.syncAt, todayISO()) : base;
      }, function () { APP.fail = true; return null; });
      /* 실패는 남기지 않는다 — [다시 시도]는 새로 부른다 */
      APP.p.then(function (d) { if (!d && APP.code === code) APP.p = null; });
    }
    return APP.p.then(withStart).then(function (v) {
      if (v && APP.code === code) { APP_RAW = { code: code, v: v }; if (appEndCheck(code, v) && END_HOOK) setTimeout(END_HOOK, 0); }   /* 미수강 (20261225g) */
      return END && v && global.EndedClass ? EndedClass.clip(v, END) : v;
    });
  }
  /* 1년 기록 (20261230b) — 정밀 분석 · N년 결산은 「끝난 반 완주 기록」(END)으로 열려도 그 반 기간으로 자르지 않은 기록(올해 들은 반 전체 · 지난 반 old 포함)
     appData 가 자르기 전 값(APP_RAW)을 그대로 · 서버를 더 부르지 않음 · END 가 없으면 appData 와 같음 */
  function appDataYear(code) {
    return appData(code).then(function (v) { return v && END && APP_RAW && APP_RAW.code === code ? APP_RAW.v : v; });
  }
  /* 빈 기록 문구 세 가지 (20261217a · 20261217c 서버 상태값) — 개인 링크 · 앱 상자 같은 규칙 · 같은 문구
     none    — 연결 없음(hub_app_state 'none')
     pending — 연결됐고 아직 한 번도 못 받아 옴('pending') · 연결 뒤 10분이 지나면 empty 와 같게(「불러오는 중」에 갇히지 않게)
     empty   — 받아 봤는데 앱에 기록 없음('empty') · 또는 받아 왔는데 제출 0건(history 0 · 달력 정시 · 지각 0)
     fail    — 불러오기 실패(시간 초과 · 서버) → 예전 「잠시 후 다시 시도해 주세요 [다시 시도]」
     상태 함수가 없으면(166 전) 예전 판정: 연결 표시(app.linked · 앱 상자 서명) 있으면 pending · 없으면 none */
  var EMPTY_TEXT = {
    none: '아직 앱 기록과 연결되지 않았습니다. 궁금한 점은 카카오톡 채널 jh국어연구소로 문의해 주세요.',
    pending: '앱 기록을 불러오고 있어요. 잠시 뒤 다시 확인해 주세요.',
    empty: '아직 받아 온 과제 기록이 없습니다.'
  };
  var PENDING_MAX = 10 * 60 * 1000;
  function subCount(data) {
    if (!data) return 0;
    var n = (data.history || data.recent || []).filter(Boolean).length;
    (data.calendar || []).forEach(function (c) { if (c && (c.status === 'onTime' || c.status === 'late')) n++; });
    return n;
  }
  function emptyKind(data) {
    if (data) return subCount(data) ? '' : 'empty';
    if (APP.fail) return 'fail';
    var st = APP.st && APP.st.state;
    if (st === 'none' || st === 'empty') return st;
    if (st === 'pending') {
      var t = Date.parse(APP.st.since || '');
      return isFinite(t) && Date.now() - t < PENDING_MAX ? 'pending' : 'empty';
    }
    var linked = APP.why !== 'expired' && !!((APP.info && APP.info.linked) || (global.AppHome && global.AppHome.on));
    return linked ? 'pending' : 'none';
  }
  function emptyHtml(kind) { return EMPTY_TEXT[kind] ? '<div class="empty" data-empty="' + kind + '">' + esc(EMPTY_TEXT[kind]) + '</div>' : ''; }
  /* 불러오는 동안 — 빙글빙글 「과제 불러오는 중」 (10초가 넘으면 「조금 오래 걸리고 있습니다」) · 실패 — 「과제 기록 못 불러옴 · 다시 시도」 */
  function appWaitHtml() {
    return '<div class="card app-wait" data-app-wait><p class="tw-loading"><i class="spin" aria-hidden="true"></i> <span data-app-wait-t>과제 불러오는 중</span></p></div>';
  }
  function appWaitSlow(box) {
    setTimeout(function () {
      var t = box && box.querySelector('[data-app-wait-t]');
      if (t) t.textContent = '조금 오래 걸리고 있습니다 · 과제 불러오는 중';
    }, 10000);
  }
  function appFailHtml(key) {
    return '<div class="card app-fail"><span>과제 기록 못 불러옴</span> <button type="button" class="hub-btn hub-btn--sm" data-app-retry="' + esc(key) + '">다시 시도</button></div>';
  }
  var APP_RETRY = {};
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-app-retry]');
    if (!b || !APP_RETRY[b.dataset.appRetry]) return;
    APP.p = null;
    APP_RETRY[b.dataset.appRetry]();
  });
  function todayISO() { if (END) return END.next; return realToday(); }
  function realToday() { return (global.DDay && DDay.today) ? DDay.today() : new Date().toISOString().slice(0, 10); }
  function mondayOf(iso) {
    if (global.AppWeek && AppWeek.monOf) return AppWeek.monOf(iso);   /* 20261227b — 한 주 기준 하나(AppWeek.weekNow) */
    var s = String(iso).slice(0, 10);
    return plusDays(s, -((new Date(s + 'T00:00:00Z').getUTCDay() + 6) % 7));
  }
  function weekOf(mon) {
    return ((WEEKLY && WEEKLY.weeks) || []).filter(function (x) { return x.week_start && mondayOf(x.week_start) === mon; })[0] || null;
  }

  /* ============================================================
     「앱 과제 요약」 한 덩어리 — 각 레포트 · 과제 상세 탭 · 코치룸 미리보기가 같이 쓴다
       큰 동그라미 3개 = 그 기간(주간) 기준 — 아래 표(app-week.js)와 같은 날짜 계산
         과제 제출 = 제출일 / 과제 있던 날 · 정시 제출 = 정시 제출일 / 과제 있던 날 · 강의 시청 = ✓ 날 / 강의 있던 날
       아래 작은 줄 = 앱이 주는 전체 누적 그대로 · 「날짜별 제출」 달력은 한 달씩 (◀ ▶ 는 앱 기록이 있는 달 사이만)
       레포트(수업일 D)에서는 모두 「지난 일주일」 D-7 ~ D-1 — 전체 누적도 시작일 ~ D-1, 달력은 그 7일만 강조 (reportAppHtml · 20261029h)
     ============================================================ */
  var AWB = { n: 0, list: {} };
  function pctOf(a, b) { return b ? Math.round(a / b * 100) : 0; }
  function dashRing(label) {
    return ring(0, label).replace(/<div class="rate-num num">0<small>%<\/small><\/div>/, '<div class="rate-num num">—</div>');
  }
  function calMonths(data, first) {
    var set = {}, om = openDay(data).slice(0, 7);
    ((data && data.calendar) || []).forEach(function (c) { if (c && /^\d{4}-\d{2}/.test(c.date || '')) set[c.date.slice(0, 7)] = 1; });
    if (first) set[first] = 1;
    var out = Object.keys(set).sort(), cut = om ? out.filter(function (m) { return m >= om; }) : out;   /* 개강 기준일 앞 달로는 안 감 (20261228k) */
    return cut.length ? cut : out;
  }
  /* 달력 제목 옆 「수강 시작 10/13」 — 달력에 수강 시작 전 날이 보일 수 있을 때 한 번만 (20261102d) */
  function calStart(data, months) {
    var so = data && data.startOn ? String(data.startOn).slice(0, 10) : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(so) || !months.length || so <= months[0] + '-01') return '';
    return ' <span class="awb-cal__start">수강 시작 ' + (+so.slice(5, 7)) + '/' + (+so.slice(8, 10)) + '</span>';
  }
  /* ---------- 메달 달력 (20261231f 4단계 · medal-cal.js) — 현강 과제 탭 · 온라인 달력 탭 같은 달력 ----------
     현강 칸 판정은 AppWeek.compute(진행 중 · 이번 주 칸과 같은 셈) 그대로 · 수업일 출결(DayCell.lessonAt) · 주말 어휘 · 복습(DayCell.off) · 그리기만 메달로
     아래 「n주차 n/n일」 줄 — 그 반 과제 요일 기준(AppWeek.compute 의 hwDays) · 첫 수업 주부터 1주차 */
  function mcLesson(date) {
    var les = global.DayCell && DayCell.lessonAt ? DayCell.lessonAt(date) : null;
    if (!les) return null;
    return les.canceled ? { k: 'canceled', t: '휴강' } : les.att === 'absent' ? { k: 'absent', t: '결석' } : les.att === 'makeup' ? { k: 'makeup', t: '보강' } : { k: 'class', t: '수업' };
  }
  function hyMedalCells(d, ym) {
    var t = todayISO(), last = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate(), from = ym + '-01', to = ym + '-' + String(last).padStart(2, '0');
    var W = AppWeek.compute(d, from, to, t), by = {}, s = cntFrom() || (d.startOn ? String(d.startOn).slice(0, 10) : '');
    ((W && W.days) || []).forEach(function (x) { by[x.date] = x; });
    var out = [];
    for (var i = 1; i <= last; i++) {
      var date = ym + '-' + String(i).padStart(2, '0'), x = by[date] || { date: date, hw: date > t ? 'future' : 'off' };
      var c = { date: date, tap: date <= t, today: date === t, future: date > t, hw: '', lec: '', les: mcLesson(date) };
      if (s && date < s) { c.pre = true; c.tap = false; out.push(c); continue; }
      if (x.weekend || x.rest || x.hw === 'off' || x.hw === 'wk' || x.hw === 'wkDone') {
        if (!c.les && global.DayCell) { var o = DayCell.off({ date: date, weekend: AppWeek.isWeekend(date), done: x.hw === 'wkDone' }); if (o.k === 'vocab' || o.k === 'rest') { c.txt = o.t; c.sub = o.sub; } }
        out.push(c); continue;
      }
      c.hw = x.hw === 'onTime' ? 'on' : x.hw === 'late' ? 'late' : '';
      c.lec = x.lec === 'done' || x.lec === 'todo' || x.lec === 'today' ? x.lec : '';
      if (x.hw === 'wait') c.txt = '집계 중'; else if (x.hw === 'exempt') c.txt = '면제'; else if (x.hw === 'new') c.txt = '신입';
      out.push(c);
    }
    return out;
  }
  /* n주차 (20270101f) — 주마다 그 주 줄에 붙임(MedalCal o.wk(월요일) → 그 줄 머리) · 예전엔 달력 맨 아래 한 줄로만 모아 보였다
     첫 수업 주 = 1주차 · 과제일이 없는 주 · 시작 전 주 · 아직 안 온 주는 없음 · 숫자는 AppWeek.compute 그 주(월 ~ 일) 그대로 */
  function hyWeekOf(d) {
    var t = todayISO(), base = cntFrom() || openDay(d) || '';
    if (!base) return null;
    var b0 = mondayOf(base), memo = {};
    return function (mon) {
      if (mon in memo) return memo[mon];
      var sun = plusDays(mon, 6), out = '';
      if (sun >= base && mon <= t) {
        var w = AppWeek.compute(d, mon, sun, t);
        if (w && w.hwDays) out = '<b>' + (Math.round((Date.parse(mon) - Date.parse(b0)) / 6048e5) + 1) + '주차</b> <span class="num">' + w.hwDone + '/' + w.hwDays + '일</span>' + (w.hwDone >= w.hwDays ? ' <span class="mc-wkr__ok">완주</span>' : '');
      }
      return (memo[mon] = out);
    };
  }
  /* 날짜 누르면 아래 한 줄 — 과제 · 영상 · 정답 · 오답정리 · 지문 장악 + DAY 카드 보기 (값은 그날 앱 기록 그대로) */
  function mcLineHtml(data, cells, date) {
    var c = cells.filter(function (x) { return x.date === date; })[0] || {};
    var its = global.HwCard && HwCard.itemsOn ? HwCard.itemsOn(AppWeek.normalize ? AppWeek.normalize(data) : data, date).filter(function (h) { return h && h.submittedAt; }) : [];
    var h = its[0], n = function (v) { return typeof v === 'number' && isFinite(v) ? Math.round(v) : null; };
    var bits = [c.hw === 'on' ? '과제 정시' : c.hw === 'late' ? '과제 지각' : c.today ? '과제 오늘' : c.txt ? c.txt + (c.sub ? ' ' + c.sub : '') : '과제 미제출'];
    if (c.lec) bits.push(c.lec === 'done' ? '영상 ✓' : c.lec === 'today' ? '영상 오늘' : '영상 ✕');
    if (h) {
      bits.push(n(h.total) > 0 && n(h.correct) != null ? '정답 ' + h.correct + '/' + h.total : h.correctRate != null && isFinite(+h.correctRate) ? '정답 ' + Math.round(+h.correctRate) + '%' : '정답 –');
      bits.push('오답정리 ' + (n(h.wa) != null ? n(h.wa) + '점' : '–'));
      bits.push('지문 장악 ' + (n(h.tc) != null ? n(h.tc) + '점' : '–'));
    }
    return '<p class="mc-line__t num"><b>' + esc(MedalCal.mdw(date)) + '</b> ' + esc(bits.join(' · ')) + '</p>' +
      (AppWeek.isWeekend(date) ? '' : '<button type="button" class="mc-go" data-dc-go="' + esc(date) + '">DAY 카드 보기 ›</button>');
  }
  function medalMonthHtml(id) {
    var b = AWB.list[id], ym = b.months[b.i], y = +ym.slice(0, 4), m = +ym.slice(5, 7), cells = hyMedalCells(b.data, ym);
    var nav = '<div class="cal-nav"><button type="button" class="cal-step" data-awb="' + id + '" data-cal-step="-1" aria-label="이전 달"' + (b.i > 0 ? '' : ' disabled') + '>◀</button>' +
      '<span class="cal-month">' + y + '년 ' + m + '월</span>' +
      '<button type="button" class="cal-step" data-awb="' + id + '" data-cal-step="1" aria-label="다음 달"' + (b.i < b.months.length - 1 ? '' : ' disabled') + '>▶</button></div>';
    return MedalCal.html({ id: id + 'mc', ym: ym, cells: cells, nav: nav, hy: !!(global.DayCell && DayCell.lessonAt), wk: hyWeekOf(b.data),
      line: function (date) { return mcLineHtml(b.data, cells, date); } });
  }
  /* 「DAY 카드 보기 ›」 — 과제 탭 날짜별 과제의 그날 카드를 펼쳐 보여 줌(다른 탭이면 과제 탭으로) */
  var DC_WANT = '';
  function dcFocus() {
    if (!DC_WANT) return;
    var el = document.querySelector('#apDays [data-dc="' + DC_WANT + '"]');
    if (!el) return;
    DC_WANT = '';
    el.open = true;
    if (el.scrollIntoView) el.scrollIntoView({ block: 'start' });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-dc-go]');
    if (!b) return;
    DC_WANT = b.getAttribute('data-dc-go');
    var pa = document.getElementById('panelApp');
    if (pa && pa.hidden) { var tb = document.getElementById('tabApp'); if (tb) tb.click(); }
    setTimeout(dcFocus, 0);
  });

  function calMonthHtml(id) {
    var b = AWB.list[id];
    if (!b || !b.months.length) return '';
    if (b.medal && global.MedalCal) return medalMonthHtml(id);
    var ym = b.months[b.i];
    var byDay = {};
    ((b.data && b.data.calendar) || []).forEach(function (c) { if (c && String(c.date || '').slice(0, 7) === ym) byDay[c.date] = c; });
    var y = +ym.slice(0, 4), m = +ym.slice(5, 7);
    /* 월 ~ 일 7칸 (20261229f · DayCell) — 1일 앞 빈칸 · 마지막 줄 뒤 빈칸 · 과제일 칸은 예전 그대로 · 셈 없음 */
    var last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    var cells = '', subs = AppWeek.subDaysOf(b.data), t = todayISO(), lessonAt = global.DayCell && DayCell.lessonAt;
    for (var i = 0, fi = DayCell.lead(ym); i < fi; i++) cells += '<span class="cal-cell cal-cell--blank"></span>';
    for (var dd = 1; dd <= last; dd++) {
      var key = ym + '-' + String(dd).padStart(2, '0'), info = byDay[key];
      var inR = b.range && key >= b.range.from && key <= b.range.to;
      /* 7일 과제표와 같은 기호 (20261102d) — 날짜 숫자 아래 ● 정시(초록) · △ 늦게(주황) · ✕ 미제출(빨강) · 칸 배경은 아주 연하게
         과제가 없던 날 · 아직 오지 않은 날 = 빈칸 · 오늘 마감 전 = 「오늘」 · 수강 시작 전 = 흐린 빈칸(「신입생」 글 없음 · 제목 옆에 「수강 시작 10/13」 한 번)
         과제 없는 주말 · 쉬는 날 = 앱 달력 따라(20261229g · DayCell.off) — 강 번호 있는 주말 「어휘」(냈으면 ✓) · 강 번호 0 · 달력에 없는 날 회색 「복습」 · 「이 레포트 기간」 보라 테두리는 그대로 */
      var rg = inR ? ' cal-cell--range' : '';
      if (b.data && b.data.startOn && key < b.data.startOn) {
        cells += '<span class="cal-cell cal-cell--pre' + rg + '" title="' + esc(dd + '일 · 수강 시작 전 (세지 않음)') + '"><b>' + dd + '</b></span>';
        continue;
      }
      /* 현강 수업일 — 「수업」 + 출결 (휴강) · ✕ 없음 (DayCell.off) · 그날이 과제일(강 번호 있음)이면 과제 칸 그대로 */
      var les = lessonAt && (!info || AppWeek.isWeekend(key) || (AppWeek.restDay && AppWeek.restDay(b.data, info))) ? lessonAt(key) : null;
      if (les) {
        var lo = DayCell.off({ lesson: les, date: key, ord: DayCell.ordOf(b.data), doneF: DayCell.doneOf(b.data) });   /* 수업일 주말 어휘 「수업 · 어휘」 (20261229h) */
        cells += '<span class="cal-cell cal-cell--class' + rg + '" title="' + esc(dd + '일 · ' + lo.tip) + '"><b>' + dd + '</b><small>' + lo.t + (lo.sub ? ' ' + lo.sub : '') + '</small></span>';
        continue;
      }
      var isWe = AppWeek.isWeekend(key), isRest = !isWe && info && AppWeek.restDay && AppWeek.restDay(b.data, info);
      if (isWe || isRest) {
        /* 과제 없는 주말 · 쉬는 날 — 앱 달력 따라 「어휘」(냈으면 ✓) · 「복습」 · ✕ · 오늘 · 집계 중 없음 · 세지 않음 (20261229g) */
        var wkd = key <= t && ((info && (info.status === 'onTime' || info.status === 'late')) || !!subs[key]);
        var vo = DayCell.off({ date: key, weekend: isWe, ord: DayCell.ordOf(b.data), doneF: DayCell.doneOf(b.data), done: wkd });
        if (vo.k === 'blank') { cells += '<span class="cal-cell cal-cell--future' + rg + '"><b>' + dd + '</b></span>'; continue; }   /* 앱 달력 밖 — 날짜만 (20261229h) */
        cells += vo.k === 'vocab'
          ? '<span class="cal-cell cal-cell--wk' + (wkd ? ' cal-cell--wkdone' : '') + rg + '" title="' + esc(dd + '일 · ' + vo.tip) + '"><b>' + dd + '</b><small>' + vo.t + (vo.sub ? ' ' + vo.sub : '') + '</small></span>'
          : '<span class="cal-cell cal-cell--wk cal-cell--rv' + rg + '" title="' + esc(dd + '일 · ' + vo.tip) + '"><b>' + dd + '</b><small>' + vo.t + '</small></span>';
        continue;
      }
      if (key > t) { cells += '<span class="cal-cell cal-cell--future' + rg + '"><b>' + dd + '</b></span>'; continue; }
      var stt = info ? (key === t && info.status === 'none' ? 'today' : info.status) : '';
      if (stt === 'wait') {
        /* 집계 중 — 앱 기록을 아직 받지 못한 날 · ✕ 대신 연회색 (20261222h) */
        cells += '<span class="cal-cell cal-cell--wait' + rg + '" title="' + esc(dd + '일 · ' + CAL_LABEL.wait) + '" aria-label="' + esc(dd + '일 · ' + CAL_LABEL.wait) + '"><b>' + dd + '</b><small>집계 중</small></span>';
        continue;
      }
      var sym = CAL_SYM[stt];
      cells += '<span class="cal-cell' + (stt ? ' cal-cell--' + stt : ' cal-cell--empty') + rg + '"' +
               (stt ? ' title="' + esc(dd + '일 · ' + CAL_LABEL[stt]) + '"' : '') + '><b>' + dd + '</b>' +
               (sym ? '<i class="cal-sym cal-sym--' + stt + '" aria-hidden="true">' + sym + '</i>' : stt === 'today' ? '<small>오늘</small>' + (global.SyncPend && SyncPend.todayWait && b.data && b.data.syncAt && SyncPend.todayWait(b.data, b.data.syncAt, t) ? SyncPend.todaySub() : '') : stt === 'exempt' ? '<small>면제</small>' : '') + '</span>';
    }
    for (var tl = 0, tn = DayCell.tail(ym); tl < tn; tl++) cells += '<span class="cal-cell cal-cell--blank"></span>';
    return '<div class="cal">' +
        '<div class="cal-nav"><button type="button" class="cal-step" data-awb="' + id + '" data-cal-step="-1" aria-label="이전 달"' + (b.i > 0 ? '' : ' disabled') + '>◀</button>' +
          '<span class="cal-month">' + y + '년 ' + m + '월</span>' +
          '<button type="button" class="cal-step" data-awb="' + id + '" data-cal-step="1" aria-label="다음 달"' + (b.i < b.months.length - 1 ? '' : ' disabled') + '>▶</button></div>' +
        '<div class="cal-grid cal-grid--7">' + DayCell.head('cal-dow') + cells + '</div>' +
      '</div>';
      /* 설명 줄(● 정시 △ 늦게 ✕ 미제출 · □ 이 레포트 기간)은 「날짜별 제출」 제목 옆 ⓘ 로 (calTip · 20261217e) */
  }
  function calTip(range) {
    return global.InfoTip ? InfoTip.btn('● 정시 제출 · △ 지각 제출 · ✕ 미제출\n수업 = 현강 수업일 · 어휘 = 주말 어휘 과제(냈으면 ✓ · 숫자에 안 셈) · 복습 = 과제 없는 날\n빈칸은 아직 안 온 날 · 기록 없는 날 · 「오늘」은 밤 12시 마감 전\n「집계 중」은 앱 기록을 아직 받지 못한 날(세지 않음)' + (range ? '\n보라 테두리 = 이 레포트 기간' : ''), '날짜별 제출') : '';
  }
  /* opt: { title, sub, month('YYYY-MM'), pending(진행 중 기간), card(false 면 겉 카드 없이),
           total(전체 누적을 앱 값 대신 · AppWeek.cumulative), range({from,to} 달력에서 강조), first(첫 주 — 지난 기록 없음) } */
  function appBlockHtml(data, w, opt) {
    opt = opt || {};
    var id = 'awb' + (++AWB.n), V2 = !!(AppWeek.vid2 && AppWeek.vid2());
    var months = calMonths(data, opt.month || '');
    AWB.list[id] = { data: data, months: months, i: Math.max(0, months.indexOf(opt.month || '')), range: opt.range || null };
    var s = (data && data.stats) || {};
    if (opt.first) {
      var fin = '<h2 class="card-title">' + esc(opt.title || '과제 요약') + '</h2>' +
        (opt.sub ? '<p class="awb-sub">' + opt.sub + '</p>' : '') + '<p class="awb-wait">' + (opt.newStudent ? esc(firstRepText()) : '첫 주라 지난 기록이 없습니다') + '</p>';
      return opt.card === false ? '<div class="awb" id="' + id + '">' + fin + '</div>' : '<div class="card awb aw-card" id="' + id + '">' + fin + '</div>';
    }
    var body = !w || !w.hwDays
      ? '<p class="awb-wait">' + (w && w.allNew ? '신입생 — 수강 시작 전 기간입니다' : opt.range ? '이 기간에는 과제가 없었습니다' : '아직 과제 시작 전') + '</p>'
      : '<div class="rate-grid rate-grid--three">' +
          ring(pctOf(w.hwDone, w.hwDays), '과제 제출') + (opt.noDue ? dashRing('정시 제출') : ring(pctOf(w.hwOnTime, w.hwDays), '정시 제출')) +   /* opt.noDue — 마감 없는 현강 과제 (20261225g) */
          (w.lecDays ? ring(pctOf(w.lecDone, w.lecDays), V2 ? '영상 시청' : '영상 열어 봄') : dashRing(V2 ? '영상 시청' : '영상 열어 봄')) +   /* 20261130a — 앱 강의 영상(열기만 해도 기록) · 계산 그대로 · 20261203c 스위치 vid2 면 「시청」 */
        '</div>' +
        /* 20261217e — 원형 아래 「과제 n/n일 · 영상 n/n일 시청 · 정시 n일」은 opt.slim(레포트 「지난주 과제」)이면 없음(원형과 같은 숫자) */
        /* 20261217g — opt.noCounts(온라인 달력 탭 「n월 과제 요약」)도 같은 줄 없음 */
        (opt.slim || opt.noCounts ? '' : V2 ? '<p class="app-counts num"><span class="hw-tone hw-tone--' + AppWeek.tone(w.hwDone, w.hwDays) + '">' + esc(AppWeek.sumText(w)) + '</span> · 정시 ' + (opt.noDue ? '—' : w.hwOnTime + '일') + '</p>'
          : '<p class="app-counts num"><span class="hw-tone hw-tone--' + AppWeek.tone(w.hwDone, w.hwDays) + '">' + w.hwDone + '/' + w.hwDays + '일 제출</span> · 정시 ' + (opt.noDue ? '—' : w.hwOnTime + '일') + ' · 🎬 영상 열어 봄 ' + w.lecDone + '/' + w.lecDays + '강</p>');
    /* 전체 누적은 날짜별 기록으로 직접 센다 (토 · 일 주중 복습은 빼고 · 20261030d) — 날짜별 기록이 없을 때만 앱 값 그대로 */
    var tt = opt.total || ((data && data.calendar && data.calendar.length && AppWeek.cumulative) ? AppWeek.cumulative(data, todayISO(), todayISO()) : null);
    var total = tt
      ? '<p class="awb-total">전체 누적(시작일부터): 과제 ' + tt.hw + '% · 정시 ' + tt.onTime + '% · 영상 열어 봄 ' + (tt.lec == null ? '—' : tt.lec + '%') + '</p>'
      : '<p class="awb-total">전체 누적(시작일부터): 과제 ' + Math.round(Number(s.submissionRate) || 0) + '% · 정시 ' +
        Math.round(Number(s.onTimeRate) || 0) + '% · 영상 열어 봄 ' + Math.round(Number(s.lectureRate) || 0) + '%</p>';
    /* opt.titleHtml — 제목 줄을 통째로(온라인 달력 탭 「◀ N월 과제 요약 ▶」 · 20261210a) · 없으면 예전 그대로(현강 화면 같음) */
    /* 20261217e — 제목 앞 이모지 없음 · opt.slim 이면 제목 옆 ⓘ(표 기호 설명) · 아래 표는 오른쪽 숫자 없이 */
    var tipB = opt.slim && w && global.InfoTip && AppWeek.TIP ? InfoTip.btn(AppWeek.TIP, opt.title || '과제') : '';
    var inner = '<h2 class="card-title">' + (opt.titleHtml || esc(opt.title || '과제 요약')) + tipB + '</h2>' +
      (opt.sub ? '<p class="awb-sub">' + opt.sub + '</p>' : '') +
      body + (opt.noTotal || opt.slim ? '' : total) +
      /* opt.tableW — 원형은 기간 전체(w) · 표는 다른 기간(온라인 첫 화면 「이번 주」 · 20261204f) */
      (opt.tableW !== undefined ? (opt.tableW ? '<p class="awb-wk">🗓️ ' + esc(opt.tableT || '이번 주') + '</p>' + AppWeek.tableHtml(opt.tableW, { pending: true, rateLabel: global.NoteStats ? NoteStats.LABEL.weekRate : '', fold: true }) : '')
        : w ? AppWeek.tableHtml(w, { pending: !!opt.pending, noSum: !!opt.slim, noTip: !!opt.slim }) : '') +
      (months.length && !opt.noCal ? '<div class="awb-cal"><div class="awb-cal__t">날짜별 제출' + calStart(data, months) + calTip(opt.range) + '</div><div class="awb-cal__m" data-awb-cal="' + id + '">' + calMonthHtml(id) + '</div></div>' : '');
    return opt.card === false ? '<div class="awb" id="' + id + '">' + inner + '</div>' : '<div class="card awb aw-card" id="' + id + '">' + inner + '</div>';
  }
  function periodTitle(label, from, to) { return '과제 요약 · ' + label + ' (' + Lesson.md(from, false) + '~' + Lesson.md(to, false) + ')'; }
  /* ---------- 온라인 러닝노트 첫 화면 (20261204f · 학생 · 학부모 같게) — 현강 화면 틀 그대로(appBlockHtml · AppWeek 표 · 날짜별 달력 · 새로 그리지 않음)
       ① 원형 3개(과제 제출 · 정시 제출 · 영상 시청) + 「과제 n/n일 · 영상 n/n일 시청 · 정시 n일」 — 지금 반 기간(월별 마라톤 규칙 · OnlineRun.curSpan)
       ② 이번 주 한 줄(반 기간 안만 · 칸 누르면 그날 활동) ③ 날짜별 달력(달 넘기기 · 초록 · 주황 · 빨강 · 주말 주중 복습)
       12월 반을 11/30 에 미리 열었어도 11/30 제출은 원형 · 이번 주 숫자에서 빠짐(달력에는 그날 기록 그대로) ---------- */
  function spanW(d, from, to, t) {
    var out = null;
    for (var a = from; a <= to; a = plusDays(a, 31)) {
      var b = plusDays(a, 30) < to ? plusDays(a, 30) : to, w = AppWeek.compute(d, a, b, t);
      if (!w) break;
      out = !out ? w : { from: out.from, to: w.to, days: out.days.concat(w.days), hwDone: out.hwDone + w.hwDone, hwOnTime: out.hwOnTime + w.hwOnTime, hwDays: out.hwDays + w.hwDays,
                         lecDone: out.lecDone + w.lecDone, lecDays: out.lecDays + w.lecDays, rate: null, wa: null, tc: null, allNew: out.allNew && w.allNew, any: out.any || w.any };
    }
    return out;
  }
  /* 원형 색(그라데이션 brandGrad) — 현강 레포트(report-view.js)와 같은 값 · 온라인만 보는 학생은 레포트를 안 그려 없을 수 있어 한 번 넣음 */
  function ringGrad() {
    if (document.getElementById('brandGrad')) return;
    var h = document.createElement('div');
    h.innerHTML = '<svg width="0" height="0" aria-hidden="true" focusable="false" style="position:absolute"><defs><linearGradient id="brandGrad" x1="0%" y1="0%" x2="100%" y2="0%">' +
      '<stop offset="0%" stop-color="#9A82F0"/><stop offset="100%" stop-color="#5B42D6"/></linearGradient></defs></svg>';
    document.body.appendChild(h.firstChild);
  }
  /* ---------- 20261210a — 홈 = 오늘과 이번 주 · 달력 탭 = 한 달 전체 ----------
     홈 「이번 주」 칸(OnlineRun.weekHtml · 달력 탭과 같은 날짜 칸) · ◀ 지난주 · 2주 전 … · 지난 주를 볼 때만 ▶
     칸 = 그 달 OnlineRun.compute(runOf · 달력 탭과 같은 값) · 한 줄 숫자 = AppWeek.compute(예전 「이번 주」 표와 같은 셈) · 정답률 = NoteStats.rateIn
     숫자는 그 주를 그때 반 기간(curSpan)으로 자름(12월 반을 11/30 에 미리 열어도 11/30 은 빼던 것 그대로) */
  var OCW = { off: 0, open: '', data: null, run: null };
  function firstDayOf(d) {
    var ds = [].concat((d && d.calendar) || [], (d && d.old && d.old.calendar) || []).map(function (c) { return c && String(c.date || ''); })
      .filter(function (x) { return /^\d{4}-\d{2}-\d{2}$/.test(x); }).sort();
    return ds[0] || '';
  }
  function weekFrontHtml(d, run) {
    if (!d || !global.AppWeek || !global.OnlineRun || !OnlineRun.weekHtml || !run) return '';
    OCW.data = d; OCW.run = run;
    var t = todayISO(), mon0 = AppWeek.weekNow ? AppWeek.weekNow(t).mon : mondayOf(t), f = firstDayOf(d), minMon = f ? mondayOf(f) : mon0;
    var od = openDay(d);
    if (od && mondayOf(od) > minMon) minMon = mondayOf(od) > mon0 ? mon0 : mondayOf(od);   /* 개강 기준일이 든 주 앞으로는 ◀ 없음 (20261228k) */
    var maxOff = Math.max(0, Math.min(52, Math.round((Date.parse(mon0) - Date.parse(minMon)) / (7 * 864e5))));
    OCW.off = Math.max(0, Math.min(OCW.off, maxOff));
    var mon = plusDays(mon0, -7 * OCW.off), sun = plusDays(mon, 6);
    /* 두 달에 걸친 주(11/30~12/6)는 달마다 그때 반 기간으로 잘라 더함 */
    var parts = [], a = mon;
    while (a <= sun) {
      var pe = a.slice(0, 7) === sun.slice(0, 7) ? sun : plusDays(a.slice(0, 7) + '-01', 40).slice(0, 7) + '-01';
      if (pe !== sun) pe = plusDays(pe, -1);
      var sp = OnlineRun.curSpan(d, pe < t ? pe : t), f0 = a < sp.open ? sp.open : a, t0 = pe > sp.close ? sp.close : pe;
      if (f0 <= t0) parts.push([f0, t0]);
      a = plusDays(pe, 1);
    }
    if (!parts.length) parts.push([mon, sun]);
    var w = null;
    parts.forEach(function (p) {
      var x = AppWeek.compute(d, p[0], p[1], t);
      if (!x) return;
      if (!w) w = { hwDone: 0, hwDays: 0, lecDone: 0, lecDays: 0 };
      w.hwDone += x.hwDone || 0; w.hwDays += x.hwDays || 0; w.lecDone += x.lecDone || 0; w.lecDays += x.lecDays || 0;
    });
    var rate = w && global.NoteStats ? NoteStats.rateIn(d, parts[0][0], parts[parts.length - 1][1]) : null;
    var name = OCW.off === 0 ? '이번 주' : OCW.off === 1 ? '지난주' : OCW.off + '주 전';
    /* 20261217e (팀 피드백) — 요약 줄은 「이번 주 n일 중 n일 제출」 하나(영상 · 정답률은 분석 · 달력 탭에 · 숫자 계산 그대로 hwDays · hwDone) */
    var days = OnlineRun.weekDays(run, mon);
    /* 평일 수업 현강 반(AppWeek 규칙 켜짐) — 칸 표시는 AppWeek 기준(토요일 과제일 · 수업일 쉬는 날) · 숫자(w)는 위 그대로 (20261229f) */
    if (AppWeek.restOn && AppWeek.restOn()) {
      var aw = AppWeek.compute(d, mon, sun, t);
      if (aw && aw.days && aw.days.length === 7) days = aw.days.map(awCellOf);
    }
    if (!MODE.online) days = days.map(startCell);                         /* 셈 시작일 앞 칸 — 「시작 전」 · 첫 수업일 「수업」 (20261229n) */
    /* 20261222i — 칸이 모두 집계 중 · 오늘이면 「아직 과제 시작 전」 대신 「기록 집계 중」(SyncPend.weekWait) */
    var sum = !w ? '' : !w.hwDays ? (OCW.off ? '이 주는 과제가 없었어요' : global.SyncPend && SyncPend.weekWait(days) ? SyncPend.WEEK : '아직 과제 시작 전') :
      esc(name) + ' <b>' + w.hwDays + '일</b> 중 <b>' + w.hwDone + '일</b> 제출';
    if (OCW.open && !days.some(function (x) { return x.date === OCW.open; })) OCW.open = '';
    var box = OCW.open && global.HwCard ? HwCard.dayHtml(AppWeek.normalize ? AppWeek.normalize(d) : d, OCW.open) : '';
    if (OCW.open && !box) box = '<p class="ocw-none">' + esc(Lesson.md(OCW.open, true)) + ' · 과제 없는 날</p>';      /* 주말 · 수업일 칸을 눌러도 빈 상자 없이 (20261229f) */
    /* 현강 화면 — 구간(n구간 · 구간 시작) 글 없음 · 구간 · 환급은 인강(온라인 화면)만 (20261229h) */
    if (!MODE.online) days = days.map(function (x) { return x && (x.seg || x.segStart) ? Object.assign({}, x, { seg: 0, segStart: 0 }) : x; });
    return OnlineRun.weekHtml({ title: name + ' (' + Lesson.md(mon, false) + '~' + Lesson.md(sun, false) + ')', days: days, today: t,   /* 월 ~ 일 7칸 (20261229f) */
                                prev: OCW.off < maxOff, next: OCW.off > 0, sum: sum, open: OCW.open, box: box }) + (OCW.off ? '' : spLineHtml(d));
  }
  /* 셈 시작일이 든 주의 그 앞 날 (20261229n) — 현강 화면만 · 반 이름을 보지 않음(학생 시작일 · 첫 수업일 · 반 과제 요일 → cntFrom)
     수업일 → 「수업」(출결 · 세지 않음) · 그 밖 → 「시작 전」 회색 칸(세지 않음) · 셈 시작일부터 · 그 앞 주는 그대로 */
  function startCell(x) {
    var s = MODE.online || END ? '' : cntFrom();
    if (!x || !s || !x.date || x.date >= s || x.date < mondayOf(s)) return x;
    var les = global.DayCell && DayCell.lessonAt ? DayCell.lessonAt(x.date) : null;
    var wd = !/^(0|6)$/.test(String(new Date(x.date + 'T00:00:00Z').getUTCDay()));
    return Object.assign({}, x, { counted: false, kind: 'off', pre: false, nw: false, wkDone: false, tw: false, preStart: !les }, les && wd ? { order: 0 } : {});   /* 평일 수업일 — 「수업」 + 출결(어휘 아님) */
  }
  /* AppWeek 하루 → OnlineRun 날짜 칸 모양 (cellHtml) — 표시만 */
  var AW_KIND = { onTime: 'ok', late: 'late', none: 'miss', today: 'today', wait: 'wait', exempt: 'excused', future: 'future' };
  function awCellOf(x) {
    var od = global.DayCell && DayCell.ordAt ? (DayCell.ordAt(x.date) ? 1 : 0) : 0;     /* 앱 달력 강 번호 — 주말 「어휘」 · 「복습」 (20261229g) */
    if (x.weekend) return { date: x.date, counted: false, kind: 'weekend', order: od, wkDone: x.hw === 'wkDone' };
    if (x.rest || !AW_KIND[x.hw]) return { date: x.date, counted: false, kind: 'off', order: od, nw: x.hw === 'new' };
    return { date: x.date, counted: true, kind: AW_KIND[x.hw], tw: !!x.tw,
             vids: x.lec === 'done' ? { done: 1, total: 1 } : x.lec === 'todo' || x.lec === 'today' ? { done: 0, total: 1 } : null };
  }
  function weekRepaint() {
    var el = document.getElementById('gmSum');
    if (el && OCW.data) el.innerHTML = weekFrontHtml(OCW.data, OCW.run);
  }
  document.addEventListener('click', function (e) {
    var s = e.target.closest && e.target.closest('[data-ocw-step]');
    if (s && !s.disabled) { OCW.off = Math.max(0, OCW.off + Number(s.getAttribute('data-ocw-step'))); OCW.open = ''; weekRepaint(); return; }
    var c = e.target.closest && e.target.closest('[data-ocw-day]');
    if (c) { var dd = c.getAttribute('data-ocw-day'); OCW.open = OCW.open === dd ? '' : dd; weekRepaint(); }
  });
  /* 끝난 현강 반 「완주 기록」 (20261216c) — 그 기간 전체 숫자(낸 날 · 정시 · 영상 · 정답률) · 홈 첫 칸 · 기록 탭 · 바로가기 카드가 같은 값 */
  function endSum(d) {
    if (!END || !d || !global.AppWeek) return null;
    var w = spanW(d, END.from, END.to, todayISO());
    /* 20261225g — 코치룸 현강 반 과제는 마감 시간이 없어 앱이 모두 「늦게」로 줌(낸 날은 있는데 정시 0일) → 정시는 「—」(0% 로 보이지 않게) · 앱 반 기간(미수강)은 그대로 */
    var noDue = END.src !== 'app' && !!w && w.hwDone > 0 && !w.hwOnTime;
    return { title: global.EndedClass ? EndedClass.title(END) : END.name, months: global.EndedClass ? EndedClass.months(END) : [], w: w,
             done: w ? w.hwDone : 0, days: w ? w.hwDays : 0, on: w ? w.hwOnTime : 0, noDue: noDue, rate: global.NoteStats ? NoteStats.rateIn(d, END.from, END.to) : null };
  }
  function endFrontHtml(d) {
    var e = endSum(d);
    if (!e) return '';
    var sub = '수업이 끝난 반이에요 · 이 기간 기록만 보여요' + (e.rate != null ? ' · 정답률 ' + e.rate + '%' : '');
    return '<div class="end-sum" id="endSum">' + appBlockHtml(d, e.w, { icon: '🏁', title: e.title, sub: esc(sub), month: END.to.slice(0, 7), noTotal: true, noCal: true, tableW: null, range: { from: END.from, to: END.to }, noDue: e.noDue }) + '</div>';
  }
  /* 달력 탭 맨 위 「📊 N월 과제 요약 (1일~말일)」 — 홈에서 옮겨 옴 · 원형 3개(과제 제출 · 정시 제출 · 영상 시청) · 제목 양옆 ◀ ▶(달 넘기기 하나) */
  function monthSumHtml(d, ym, ms) {
    if (!d || !global.AppWeek || !global.OnlineRun) return '';
    var t = todayISO(), end = ym + '-' + String(new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate()).padStart(2, '0');
    var cur = ym === t.slice(0, 7), sp = OnlineRun.curSpan(d, cur ? t : end);
    var from = sp.open > ym + '-01' ? sp.open : ym + '-01', to = sp.close < end ? sp.close : end;
    if (from > to) { from = ym + '-01'; to = end; }
    var w = spanW(d, from, to, t), i = (ms || []).indexOf(ym), prev = i >= 0 && i < ms.length - 1 ? ms[i + 1] : '', next = i > 0 ? ms[i - 1] : '';
    var th = '<span class="orn-mnav orn-mnav--sum">' +
      '<button type="button" class="orn-mnav__b" data-orn-m="' + esc(prev) + '" aria-label="지난달"' + (prev ? '' : ' disabled') + '>◀</button>' +
      '<span class="orn-mnav__t">' + (+ym.slice(5, 7)) + '월 과제 요약 <small class="num">(' + Lesson.md(from, false) + '~' + Lesson.md(to, false) + ')</small></span>' +
      (next && !cur ? '<button type="button" class="orn-mnav__b" data-orn-m="' + esc(next) + '" aria-label="다음 달">▶</button>' : '<span class="orn-mnav__b orn-mnav__b--none" aria-hidden="true"></span>') + '</span>';
    return appBlockHtml(d, w, { titleHtml: th, month: ym, noTotal: true, noCal: true, tableW: null, pending: cur, noCounts: true });   /* 20261217g — 원형 아래 숫자 줄 없음 */
  }
  /* 예전 홈 「📊 12월 과제 요약 + 이번 주 표」(20261204f) — 지금은 쓰지 않음(달력 탭 monthSumHtml · 홈 weekFrontHtml) · 되돌리기용으로 남김 */
  function onlineFrontHtml(d) {
    if (!d || !global.AppWeek || !global.OnlineRun || !OnlineRun.curSpan) return '';
    var t = todayISO(), sp = OnlineRun.curSpan(d, t);
    var w = spanW(d, sp.open, sp.close, t);
    var mon = mondayOf(t), sun = plusDays(mon, 6), wf = mon < sp.open ? sp.open : mon, wt = sun > sp.close ? sp.close : sun;
    var ww = wf <= wt && t >= sp.open && t <= sp.close ? AppWeek.compute(d, wf, wt, t) : null;
    /* 「이번 주 정답률」 — 분석 탭 · 능력치와 같은 식(문제 수 무게 · NoteStats.rateIn · 20261205a) */
    if (ww && global.NoteStats) ww.rate = NoteStats.rateIn(d, wf, wt);
    var label = sp.m ? sp.m + '월' : sp.title ? OnlineRun.shortName(sp.title, null) : '';
    /* 20261204i — 첫 화면 간결하게: 「📊 12월 과제 요약 (12/1~12/31)」 원형 3개 + 한 줄 요약 + 이번 주 한 줄 · 날짜별 달력은 달력 탭으로(여기선 안 그림) */
    return appBlockHtml(d, w, { icon: '📊', title: (label || '지금 반') + ' 과제 요약 (' + Lesson.md(sp.open, false) + '~' + Lesson.md(sp.close, false) + ')', month: t.slice(0, 7), noTotal: true, noCal: true,
                                tableW: ww, tableT: ww ? '이번 주 (' + Lesson.md(ww.from, false) + '~' + Lesson.md(ww.to, false) + ')' : '' });
  }
  /* 홈 바로가기 카드 숫자 (20261204i) — 달력 카드 「12월 n/n일 · n구간 달리는 중」(원형 「과제 제출」과 같은 n/n) */
  /* 지금 반의 달 — OnlineRun.curYm 한 곳(20270101a) */
  function curYmOf(d) { return global.OnlineRun && OnlineRun.curYm ? OnlineRun.curYm(d || {}, todayISO()) : todayISO().slice(0, 7); }
  function onlineFrontSum(d) {
    if (!d || !global.AppWeek || !global.OnlineRun || !OnlineRun.curSpan) return null;
    var t = todayISO(), sp = OnlineRun.curSpan(d, t), w = spanW(d, sp.open, sp.close, t);
    return { m: sp.m ? sp.m + '월' : sp.title ? OnlineRun.shortName(sp.title, null) : '', ym: curYmOf(d), done: w ? w.hwDone : 0, days: w ? w.hwDays : 0 };
  }
  /* 레포트(수업일 D)의 앱 과제 요약 — 「앱 과제 요약 · 지난 일주일 (10/15~10/21)」 · 「10/22 수업 전까지 한 것」 (20261029h)
     원형 3개 · n/n일 제출 · 날짜 칸(7칸) · 전체 누적(시작일 ~ D-1)이 모두 같은 기간. 앱 기록이 그 뒤에 시작했으면 「첫 주라 지난 기록이 없습니다」 */
  function reportAppHtml(data, lessonDate, card) {
    var p = data && global.AppWeek ? AppWeek.forLesson(data, lessonDate, todayISO()) : null;
    if (!p || (!p.first && !(p.w && p.w.any))) return '';      /* 그 일주일에 과제 · 강의가 하나도 없던 주는 그리지 않는다 (예전 그대로) */
    /* 20261217e (팀 피드백) — 제목 「지난주 과제」 · 원형 3개만(아래 n/n일 줄 · 표 오른쪽 숫자 · 전체 누적 줄 없음) · 표는 평일만 · 기호 설명은 제목 옆 ⓘ */
    return appBlockHtml(data, p.w, { title: '지난주 과제', slim: true,
                                     month: p.to.slice(0, 7), total: p.total, range: { from: p.from, to: p.to }, first: p.first, newStudent: !!p.newStudent, card: card }) + spLineHtml(data, lessonDate);
  }
  /* 마감 기간 (20261229i) — 수업일 L(없으면 가장 최근 수업일 · 오늘 포함) 다음 날 ~ 다음 수업일 · 진행 중 카드 「다음 수업 X까지」와 같은 다음 수업(nextLessonAfter)
     기간 계산은 AppWeek.dueSpan 한 곳 · 수업 일정을 모르면 null(그 주 월 ~ 일로) */
  function duePeriod(L) {
    L = L || latestLessonDate();
    if (!L || !global.AppWeek || !AppWeek.dueSpan) return null;
    var nx = nextLessonAfter(L);
    return AppWeek.dueSpan(L, nx ? nx.date : '');
  }
  /* 「다음 수업까지 문법 영상」 한 줄 (20261229h · 현강 화면만 · 20261229i 기간 = 마감 기간 duePeriod — 달력 주(월 ~ 일)가 아님 · 월요일 수업 반의 월요일 마감도 들어옴)
     앱 「문법 특강」 반(AppCls · sp)에서 그 기간 안 마감인 강의 영상 열어 봄 n/m · 마감일
     L = 그 화면의 수업일(레포트 · 과제 탭) · 없으면 가장 최근 수업일(홈) · 문법 과제 0/1 은 표시 · 셈 안 함 · 1일 1지문 숫자에 섞지 않음 · 특강 반이 없으면 없음 */
  /* 20261229k — 강의마다 칸 하나(「이번 주」 7칸과 같은 크기 · 모서리 · 글자) · 칸 수는 그 기간 마감 강의 수(AppCls.spIn items · 고정 아님 · 많으면 다음 줄)
     안 열어 봄 = 빈칸(회색 테두리) · 다 열어 봄 = ✓ 연한 초록(7칸 제출 칸 색) · 일부만 = n/m 작게 · 마감 하루 전(지난 것 포함)인데 다 안 열어 봄 = 주황 테두리
     칸을 누르면 그 강 제목 · 마감 · 열어 봄을 아래 한 줄로(앱 링크 없음 · 다시 누르면 닫힘) · 줄 제목 · 열어 봄 n/m · 마감일 · 안내 글은 그대로 */
  function spCellHtml(x, i, t) {
    var ok = x.total > 0 && x.done >= x.total, soon = !ok && x.due && t >= plusDays(x.due, -1);
    var cls = 'sp-c' + (ok ? ' sp-c--ok' : '') + (soon ? ' sp-c--soon' : '') + (!ok && x.done > 0 ? ' sp-c--part' : '');
    var st = !x.total ? '영상 없음' : ok ? '열어 봄 ✓' : x.done ? '열어 봄 ' + x.done + '/' + x.total : '안 열어 봄';
    var tip = [x.no + '강', x.name, x.due ? Lesson.md(x.due, true) + '까지' : '', st].filter(Boolean).join(' · ');
    return '<button type="button" class="' + cls + '" data-sp-c="' + i + '" data-sp-tip="' + esc(tip) + '" aria-label="' + esc(tip) + '" aria-expanded="false">' +
           '<span class="sp-c__n num">' + esc(String(x.no)) + '강</span>' + (ok ? '<span class="sp-c__v" aria-hidden="true">✓</span>' : x.done ? '<span class="sp-c__p num" aria-hidden="true">' + x.done + '/' + x.total + '</span>' : '') + '</button>';
  }
  /* 문법 영상 강의 고르기 — 한 곳(20270101d · 줄 · 홈 「다음 수업까지 할 일」이 같이 씀)
     마감 기간(duePeriod) 안 마감 강의 · 없으면 기간 바로 뒤 7일 안 가장 이른 마감일 강의(「다음 마감」)
     4반은 문법 강의 마감일이 같은데(예: 월요일) 수업 요일이 달라 — 토 · 일 수업 반은 그 마감이 다음 수업 뒤라 줄이 통째로 빠졌다(월 · 화 수업 반만 보임) */
  function spNow(d, L) {
    var t = todayISO(), p = duePeriod(L), w = p ? AppCls.spIn(d, p.from, p.to, t) : AppCls.spWeek(d, t);
    if (p && w && !w.lecs && p.to >= t) {                 /* 지금 기간만(지난 수업 레포트의 줄은 예전 그대로) */
      var nx = AppCls.spIn(d, plusDays(p.to, 1), plusDays(p.to, 7), t), f = nx && nx.items && nx.items[0] ? nx.items[0].due : '';
      if (f) { var x = AppCls.spIn(d, f, f, t); if (x && x.lecs) { x.next = true; w = x; } }
    }
    return { p: p, w: w };
  }
  function spLineHtml(d, L) {
    if (MODE.online || !global.AppCls) return '';
    if (!d || !d.sp) return spWaitHtml();                 /* 앱 미연결이면 「앱 연결 후 보여요」 · 연결됐는데 문법 반이 없으면 없음(예전 그대로) */
    var sn = spNow(d, L), p = sn.p, w = sn.w;
    if (!w || !w.lecs) return '';
    var head = w.next ? '다음 마감 문법 영상' : p && p.next ? '다음 수업까지 문법 영상' : p ? '이번 수업 문법 영상' : '이번 주 문법 영상', t = todayISO();
    return '<div class="card sp-line" data-sp-from="' + esc(w.from) + '" data-sp-to="' + esc(w.to) + '" title="' + esc(Lesson.md(w.from, false) + '~' + Lesson.md(w.to, false) + ' 마감 강의') + '">' +
           '<p class="sp-line__h"><b>' + head + '</b> <span>' + (w.m ? '열어 봄 <b class="num">' + w.n + '/' + w.m + '</b>' : '영상 없음') + '</span>' +
           (w.due ? ' <small>· ' + esc(Lesson.md(w.due, true)) + '까지</small>' : '') + '</p>' +
           '<div class="sp-grid" role="group" aria-label="강의별 영상 열어 봄">' + (w.items || []).map(function (x, i) { return spCellHtml(x, i, t); }).join('') + '</div>' +
           '<p class="sp-line__tip" role="status" hidden></p>' +
           '<small class="sp-line__n">영상만 확인 · 과제 셈에는 안 넣어요</small></div>';
  }
  /* 앱 미연결 현강 학생 — 같은 줄 자리에 「앱 연결 후 보여요」(20261229k · 홈 · 과제 탭) */
  function appUnlinked() { return !(APP.info && APP.info.linked) && !(global.AppHome && global.AppHome.on); }
  function spWaitHtml() {
    if (MODE.online || !appUnlinked()) return '';
    return '<div class="card sp-line sp-line--wait"><p class="sp-line__h"><b>다음 수업까지 문법 영상</b> <small>앱 연결 후 보여요</small></p></div>';
  }
  /* 칸 누르기 — 그 강 제목 한 줄 (페이지에 한 번만 걸어 둠 · 홈 · 과제 탭 · 레포트 · 코치룸 미리보기 같이) */
  if (global.document && global.document.addEventListener) global.document.addEventListener('click', function (ev) {
    var c = ev.target && ev.target.closest ? ev.target.closest('.sp-c') : null;
    if (!c) return;
    var box = c.closest('.sp-line'), tip = box && box.querySelector('.sp-line__tip');
    if (!tip) return;
    var was = c.classList.contains('is-open');
    box.querySelectorAll('.sp-c.is-open').forEach(function (x) { x.classList.remove('is-open'); x.setAttribute('aria-expanded', 'false'); });
    if (was) { tip.hidden = true; tip.textContent = ''; return; }
    c.classList.add('is-open'); c.setAttribute('aria-expanded', 'true');
    tip.textContent = c.getAttribute('data-sp-tip') || ''; tip.hidden = false;
  });
  function animateRings(root) {
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        (root || document).querySelectorAll('.rate-circle-fill').forEach(function (el) { el.setAttribute('stroke-dashoffset', el.getAttribute('data-offset')); });
      });
    });
  }
  /* 「이 수업 과제」 · 레포트 과제 칸 — 날짜 칸(●·△·✕·오늘)을 누르면 그날 하루 활동 · 숙제 한 건 카드가 표 아래로 (20261121a · hw-card.js) · 다시 누르면 접기 */
  function awdOpen(cell) {
    var blk = cell.closest('.awb'), info = blk && AWB.list[blk.id], aw = cell.closest('.aw'), box = aw && aw.querySelector('[data-hwx]');
    if (!info || !box || !global.HwCard) return;
    var date = cell.getAttribute('data-awd'), again = box.getAttribute('data-date') === date && !box.hidden;
    aw.querySelectorAll('[data-awd].is-open').forEach(function (x) { x.classList.remove('is-open'); x.setAttribute('aria-expanded', 'false'); });
    if (again) { box.hidden = true; box.innerHTML = ''; box.removeAttribute('data-date'); return; }
    cell.classList.add('is-open'); cell.setAttribute('aria-expanded', 'true');
    box.setAttribute('data-date', date);
    box.innerHTML = HwCard.dayHtml(AppWeek.normalize ? AppWeek.normalize(info.data) : info.data, date);
    box.hidden = false;
  }
  document.addEventListener('click', function (e) {
    var c = e.target.closest && e.target.closest('[data-awd]');
    if (c) awdOpen(c);
  });
  document.addEventListener('keydown', function (e) {
    var c = (e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('[data-awd]');
    if (c) { e.preventDefault(); awdOpen(c); }
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-cal-step]');
    if (!b || b.disabled) return;
    var blk = AWB.list[b.dataset.awb];
    if (!blk) return;
    blk.i = Math.max(0, Math.min(blk.months.length - 1, blk.i + Number(b.dataset.calStep)));
    var host = document.querySelector('[data-awb-cal="' + b.dataset.awb + '"]');
    if (host) host.innerHTML = calMonthHtml(b.dataset.awb);
  });
  /* ---------- 과제 상세 탭 — 레포트 수업일 L 기준 두 덩어리 (20261031v) ----------
       「이 수업 과제 (L-7 ~ L-1)」 레포트 과제 칸과 같은 기간 · 숫자 (AppWeek.forLesson) — 원형 3개 · 요일 칸 · 정답률
       「진행 중 · 다음 수업까지 (L ~ 다음 수업 전날)」 원형 없이 요일 칸 한 줄 · 「지금까지 n/n일 제출」(작고 연하게 · 다음 레포트에 반영)
       L = 지금 열어 둔 레포트의 수업일 (지난 레포트를 열면 그 수업일) · 바로 열면 가장 최근 수업일(오늘 포함)
       전체 누적(시작일부터) · 날짜별 제출 달력은 맨 아래 */
  function latestLessonDate() {
    var t = todayISO(), mon = mondayOf(t);
    for (var k = 0; k < 9; k++) {
      var L = lessonOf(plusDays(mon, -7 * k));
      if (L && !L.canceled && L.date && L.date <= t) return L.date;
    }
    return '';
  }
  function appBaseDate(reports) {
    if (RP.cur >= 0 && RP.cur !== RP.latest && RP.list[RP.cur]) { var ld = lessonDateOf(RP.list[RP.cur], RP.cur === RP.list.indexOf(RP.r) ? RP.data : null); if (ld) return ld; }
    var L = latestLessonDate();
    if (L) return L;
    var rep = (reports || []).filter(function (r) { return r && r.week_start && !r.draft; })[0];
    return rep ? lessonDateOf(rep, null) : '';
  }
  /* 진행 중 기간 — 토 · 일 수업 반 = 수업일 ~ 다음 수업 전날 · 평일 수업 반(수업일이 과제 없는 날) = 수업 다음 날 ~ 다음 수업일 (AppWeek.nextSpan · 20261229b) */
  function nextPeriod(L, data) {
    var nx = nextLessonAfter(L);
    if (global.AppWeek && AppWeek.nextSpan) return AppWeek.nextSpan(L, nx ? nx.date : '', data || null);
    return { from: L, to: nx ? plusDays(nx.date, -1) : plusDays(L, 6), next: nx ? nx.date : '' };
  }
  /* 진행 중 덩어리 — 요일 칸 두 줄(과제 · 영상) · 「이번 주 과제 n/n일 · 영상 n/n일 완주」 · 아직 안 온 날은 비움 · 오늘은 「오늘」
     「완주」 도장 (20261231e) — 이 카드의 표시 글자일 뿐(완주 판정 · 환급 · 우수자와 연결 없음) · 과제 = 정시(onTime) 코랄 · 영상 = 다 열어 봄(lec done) 초록
     숫자 · 칸 값은 AppWeek.compute 그대로(hw · lec · hwDone/hwDays · lecDone/lecDays) — 지난주 과제 칸 · 레포트 「🎬 영상 열어 봄」과 같은 기준 */
  function stampHtml(kind, tip) { return '<em class="apg-st apg-st--' + kind + '" role="img" aria-label="' + esc(tip) + '">완주</em>'; }
  function progressHtml(w, p, o) {
    o = o || {};
    var t = todayISO(), live = p.from <= t && t <= p.to;
    /* 제목 = 다음 수업일만(20261229h) — 칸은 월 ~ 일 7칸이라 기간 글(12/26~1/1)과 어긋나지 않게 · 과제 기간 밖 칸은 흐리게 */
    var nx = p.next || plusDays(p.to, 1);
    var head = o.title || (live ? '진행 중 · ' : '') + '다음 수업 ' + Lesson.md(nx, true) + '까지';
    /* 월 ~ 일 7칸 (20261229f · DayCell.fit) — 그 반 과제 기간 칸 · 기간 밖 칸은 흐리게 · 수업일 「수업」 · 과제 없는 주말 「어휘」 · 숫자는 w 그대로 */
    var hwOf = function (d) { return !d.weekend && !d.rest; };
    var row = !w ? [] : o.all7 ? w.days : (global.DayCell && DayCell.fit(w.days, hwOf)) || w.days.filter(hwOf);   /* 홈 「이번 주」 = 월 ~ 일 7칸 그대로 (20261231f) */
    var lessonAt = global.DayCell && DayCell.lessonAt;
    var cells = row.map(function (d) {
      var dw = '일월화수목금토'.charAt(new Date(d.date + 'T00:00:00Z').getUTCDay());
      var les = lessonAt && (d.out || d.weekend || d.rest) ? lessonAt(d.date) : null;      /* 과제일이면 과제 칸 그대로 */
      if (d.out || d.weekend || d.rest) {
        var o = DayCell.off({ lesson: les, date: d.date, out: !!d.out, weekend: d.out ? AppWeek.isWeekend(d.date) : !!d.weekend, done: d.hw === 'wkDone' });   /* 앱 달력 따라 어휘 · 복습 (20261229g · DayCell.ordAt) */
        return '<span class="apg-c apg-c--' + o.k + (d.out ? ' apg-c--out' : '') + '" title="' + esc(Lesson.md(d.date, false) + ' ' + (d.out ? '이 기간 밖' + (o.t ? ' · ' + o.tip : '') : o.tip)) + '"><b class="num">' + (+d.date.slice(8)) + '</b><small>' + dw + '</small><i>' + esc(o.t + (o.sub ? ' ' + o.sub : '')) + '</i></span>';
      }
      var v = d.hw;
      var mark = d.hw === 'new' ? '신입' : v === 'future' ? '' : (AppWeek.HW_MARK[v] || '');
      var tip = Lesson.md(d.date, false) + ' ' + (d.hw === 'new' ? '신입생' : AppWeek.HW_TIP[v] || '');
      return '<span class="apg-c apg-c--' + esc(v) + '" title="' + esc(tip) + '"><b class="num">' + (+d.date.slice(8)) + '</b><small>' + d.dow + '</small><i>' +
        (v === 'onTime' ? stampHtml('hw', '정시 제출 · 완주') : esc(mark)) + '</i></span>';
    }).join('');
    /* 영상 줄 — 다 열어 봄 「완주」(초록) · 못 봄 – · 오늘 아직 「오늘」 · 영상 없는 날 · 아직 안 온 날 · 수업일 · 주말 · 시작 전 · 기간 밖은 빈칸 */
    var LEC_T = { done: '영상 다 열어 봄 · 완주', todo: '영상 아직 안 봄', today: '오늘 — 밤 12시 마감 전 (아직 세지 않음)' };
    var vcells = row.map(function (d) {
      var v = d.out || d.weekend || d.rest || d.hw === 'new' ? '' : d.lec;
      var mark = v === 'done' ? stampHtml('lec', LEC_T.done) : v === 'todo' ? '–' : v === 'today' ? '오늘' : '';
      return '<span class="apg-v apg-v--' + (mark ? esc(v) : 'blank') + (d.out ? ' apg-c--out' : '') + '"' + (mark ? ' title="' + esc(Lesson.md(d.date, false) + ' ' + LEC_T[v]) + '"' : '') + '><i>' + mark + '</i></span>';
    }).join('');
    var sum = !w ? '' : w.allNew ? '신입생' : w.hwDays || w.lecDays ? '이번 주 과제 ' + w.hwDone + '/' + w.hwDays + '일 · 영상 ' + w.lecDone + '/' + w.lecDays + '일 완주' : '아직 센 날이 없어요';
    var cols = 'grid-template-columns:2.2em repeat(' + row.length + ', minmax(0, 1fr))';
    return '<div class="card apg' + (o.cls ? ' ' + o.cls : '') + '"' + (o.attrs || '') + ' aria-label="' + esc(head) + '">' +
      '<div class="apg-h"><span class="apg-t">' + esc(head) + '</span>' + (o.headR || '') + '</div>' +           /* 「다음 레포트에 반영돼요」 없앰 (20261217e) */
      (cells ? '<div class="apg-row" style="' + cols + '"><span class="apg-lb">과제</span>' + cells + '</div>' +
               '<div class="apg-row apg-row--v" style="' + cols + '"><span class="apg-lb">영상</span>' + vcells + '</div>' : '') +
      (sum ? '<p class="apg-sum num">' + esc(sum) + '</p>' : '') + (o.extra || '') +
    '</div>';
  }
  /* ---------- 홈 「이번 주」 칸 (20261231f · 온라인 · 현강 같게) ----------
     월 ~ 일 7칸 · 과제 줄 · 영상 줄 「완주」 도장(과제 탭 진행 중 카드와 같은 부품 progressHtml) · 칸 · 숫자는 AppWeek.compute 그대로
     반 기간(OnlineRun.curSpan) 밖 날은 흐리게 · 숫자에서 뺌 — 예전 홈 「이번 주」 칸(weekFrontHtml)과 같은 자르기 · 계산은 바꾸지 않음
     온라인만 아래에 환급 구간 한 줄(OnlineRun.secLine) · 「오늘 남은 것」 한 줄 · 누르면 과제 탭 */
  function weekParts(d, mon, sun, t) {
    var parts = [], a = mon;
    if (!global.OnlineRun || !OnlineRun.curSpan) return [[mon, sun]];
    while (a <= sun) {
      var pe = a.slice(0, 7) === sun.slice(0, 7) ? sun : plusDays(a.slice(0, 7) + '-01', 40).slice(0, 7) + '-01';
      if (pe !== sun) pe = plusDays(pe, -1);
      var sp = OnlineRun.curSpan(d, pe < t ? pe : t), f0 = a < sp.open ? sp.open : a, t0 = pe > sp.close ? sp.close : pe;
      if (f0 <= t0) parts.push([f0, t0]);
      a = plusDays(pe, 1);
    }
    return parts.length ? parts : [[mon, sun]];
  }
  function weekNowW(d) {
    if (!d || !global.AppWeek) return null;
    var t = todayISO(), mon = AppWeek.weekNow ? AppWeek.weekNow(t).mon : mondayOf(t), sun = plusDays(mon, 6);
    var all = AppWeek.compute(d, mon, sun, t);
    if (!all || !all.days || all.days.length !== 7) return null;
    var parts = weekParts(d, mon, sun, t), w = { from: mon, to: sun, hwDone: 0, hwDays: 0, hwOnTime: 0, lecDone: 0, lecDays: 0, allNew: true, any: false };
    parts.forEach(function (p) {
      var x = AppWeek.compute(d, p[0], p[1], t);
      if (!x) return;
      w.hwDone += x.hwDone || 0; w.hwDays += x.hwDays || 0; w.hwOnTime += x.hwOnTime || 0; w.lecDone += x.lecDone || 0; w.lecDays += x.lecDays || 0;
      w.allNew = w.allNew && !!x.allNew; w.any = w.any || !!x.any;
    });
    var inn = function (dt) { return parts.some(function (p) { return p[0] <= dt && dt <= p[1]; }); };
    var s = MODE.online || END ? '' : cntFrom();
    w.days = all.days.map(function (x) { return inn(x.date) && !(s && x.date < s) ? x : Object.assign({}, x, { out: true }); });
    return w;
  }
  function weekSumOf(d) { var w = weekNowW(d); return w ? { done: w.hwDone, days: w.hwDays, lec: w.lecDone, lecDays: w.lecDays } : null; }
  /* 「오늘 남은 것」 — 오늘 칸 하나만 봄(오늘 = 아직 세지 않은 칸) · 표시만 */
  function todayLeftHtml(w) {
    var t = todayISO(), x = w && w.days.filter(function (y) { return y.date === t; })[0];
    if (!x || x.out) return '';
    var btn = function (s, cls) { return '<button type="button" class="hw-today' + (cls ? ' ' + cls : '') + '" data-gm-go="app">' + s + ' <span aria-hidden="true">›</span></button>'; };
    if (x.weekend || AppWeek.isWeekend(t)) return btn('주말 어휘 테스트 (자율)', 'hw-today--wk');
    if (x.rest || x.hw === 'new' || x.hw === 'off' || x.hw === 'future' || x.hw === 'exempt') return '';
    var left = [];
    if (x.hw === 'today' || x.hw === 'wait') left.push('과제');
    if (x.lec === 'today') left.push('영상');
    if (left.length) return btn('오늘 남은 것: <b>' + left.join(' · ') + '</b> → 밤 12시까지', 'hw-today--left');
    if (x.hw === 'onTime' || x.hw === 'late') {
      var tm = plusDays(t, 1), wk = AppWeek.isWeekend(tm);
      return btn('오늘 ' + (x.lec === 'done' ? '과제·영상' : '과제') + ' 완주!' + (wk ? '' : ' 내일 지문은 밤 12시에 열려요'), 'hw-today--done');
    }
    return '';
  }
  /* tab — 온라인 과제 탭 맨 위 「진행 중」 카드(같은 칸 · 같은 숫자 · 과제 보기 버튼 · 오늘 남은 것 줄 없이) */
  function weekStampHtml(d, run, tab) {
    var w = weekNowW(d);
    if (!w) return '';
    var t = todayISO(), extra = '';
    if (MODE.online) {
      var sec = '';
      try { sec = run && OnlineRun.secLine ? OnlineRun.secLine(run().app) : ''; } catch (e) { sec = ''; }
      extra = (sec ? '<p class="hw-seg"><span class="hw-seg__k">환급 구간</span> ' + esc(sec) + '</p>' : '') + (tab ? '' : todayLeftHtml(w));
    }
    return progressHtml(w, { from: w.from, to: w.to, next: '' }, { all7: true, cls: 'apg--home' + (tab ? ' apg--tab' : ''), attrs: tab ? ' id="apWeek"' : ' id="gmWeek"',
      title: (tab ? '진행 중 · ' : '') + '이번 주 (' + Lesson.md(w.from, false) + '~' + Lesson.md(w.to, false) + ')',
      headR: tab ? '' : '<button type="button" class="apg-go" data-gm-go="app">과제 보기 ›</button>', extra: extra });
  }

  /* ---------- 현강 홈 「다음 수업까지 할 일」 (20261231f) ----------
     한 칸에: 1일 1지문 과제집(필수 · 기록으로 자동 체크) · 문법 서랍장 영상(필수 · 열어 봄 자동) · 선택 과제(학생이 직접 체크 · hub_task_checks · migration-261)
              · 현강 공지(NEW) · 배부 자료 전체(펼치기) — 예전 문법 영상 줄 · 배부 자료 칸 · 현강 공지 카드를 합침
     수업 날짜는 그 반 다음 수업일(nextLessonAfter) · 기간은 과제 탭 진행 중 카드와 같은 nextPeriod · 문법 영상은 마감 기간 duePeriod(예전 줄과 같음)
     선택 과제 체크는 학생 링크에서만(서버가 다시 확인) · 학부모 링크는 보기만 · 261 전이면 체크칸만 숨김 */
  var TDC = { code: '', ok: false, can: false, on: {}, busy: {}, asked: false, open: false };
  function tdcLoad(code) {
    if (PV || !code || (TDC.asked && TDC.code === code)) return;
    TDC = { code: code, ok: false, can: false, on: {}, busy: {}, asked: true, open: TDC.open };
    Promise.resolve().then(function () { return rpc('hub_task_checks', { p_code: code }); }).then(function (v) {
      if (TDC.code !== code || !v || v.ok !== true) return;
      TDC.ok = true; TDC.can = v.can === true;
      (v.items || []).forEach(function (x) { if (x && x.id) TDC.on[x.id] = true; });
      tdRepaint();
    }, function () { /* 261 전 — 체크칸 없이 */ });
  }
  function tdRepaint() { var el = document.getElementById('gmTodo'); if (el && TDC.html) el.outerHTML = TDC.html(); }
  function todoHtml(d, loading, code) {
    if (MODE.online || END || TRIAL) return '';
    var t = todayISO(), L = latestLessonDate(), nx = nextLessonAfter(L || plusDays(t, -1));
    var p = nx ? (L ? nextPeriod(L, d || null) : { from: nx.hwFrom || t, to: plusDays(nx.date, -1), next: nx.date }) : null;
    var fw = homeFilesWeek(), opt = fw ? (fw.files || []).filter(function (f) { return f && f.id && f.kind === 'optional' && String(f.name || '').trim(); }) : [];
    var nt = noticeItems()[0], NM = global.NewMarks ? NewMarks.get() : {};
    var files = homeFilesHtml(code);
    if (!p && !opt.length && !nt && !files) return '';
    tdcLoad(code);
    TDC.html = function () { return todoHtml(d, loading, code); };
    var row = function (ok, title, tag, n, extra) {
      return '<li class="td-row' + (ok ? ' is-done' : '') + '"><span class="td-ck" aria-hidden="true">' + (ok ? '✓' : '') + '</span>' +
        '<span class="td-t">' + title + '</span>' + (tag ? '<span class="td-tag td-tag--' + (tag === '필수' ? 'req' : 'opt') + '">' + tag + '</span>' : '') +
        '<span class="td-n num">' + n + '</span>' + (extra || '') + '</li>';
    };
    var rows = '';
    /* 1. 1일 1지문 과제집 — 그 기간 과제일 수(아직 안 온 날 포함) · 낸 날(정시 · 지각) */
    if (p && d && global.AppWeek) {
      var w = AppWeek.compute(d, p.from, p.to, t), all = 0, dn = 0;
      ((w && w.days) || []).forEach(function (x) { if (x.weekend || x.rest) return; if (/^(onTime|late)$/.test(x.hw)) { dn++; all++; } else if (/^(none|today|future|wait)$/.test(x.hw)) all++; });
      if (all) rows += row(dn >= all, '1일 1지문 과제집', '필수', dn + '/' + all + '일');
    } else if (p && !d) rows += row(false, '1일 1지문 과제집', '필수', loading ? '…' : '앱 연결 후 보여요');
    /* 2. 문법 서랍장 영상 — 예전 「다음 수업까지 문법 영상」 줄과 같은 셈(AppCls.spIn · 마감 기간) */
    if (p && d && d.sp && global.AppCls) {
      var g = spNow(d, L).w;
      if (g && g.lecs && g.m) rows += row(g.n >= g.m, '문법 서랍장 영상', '필수', g.n + '/' + g.m + '강' + (g.due ? ' <small>· ' + esc(Lesson.md(g.due, true)) + '까지</small>' : ''));
    }
    /* 3. 선택 과제 — 접은 한 줄 「첫 자료 이름 외 n개 · 선택 ›」 · 누르면 펼침 · 체크는 학생 링크(261 뒤) */
    if (opt.length) {
      var nOn = opt.filter(function (f) { return TDC.on[f.id]; }).length;
      var head = esc(opt[0].name) + (opt.length > 1 ? ' 외 ' + (opt.length - 1) + '개' : '');
      rows += '<li class="td-row td-row--opt' + (TDC.open ? ' is-open' : '') + (TDC.ok && nOn >= opt.length ? ' is-done' : '') + '">' +
        '<button type="button" class="td-opt" data-td-opt aria-expanded="' + (TDC.open ? 'true' : 'false') + '"><span class="td-ck" aria-hidden="true">' + (TDC.ok && nOn >= opt.length ? '✓' : '') + '</span>' +
        '<span class="td-t">' + head + '</span><span class="td-tag td-tag--opt">선택</span><span class="td-n num">' + (TDC.ok ? nOn + '/' + opt.length : '') + ' ' + (TDC.open ? '▴' : '›') + '</span></button>' +
        (TDC.open ? '<ul class="td-sub">' + opt.map(function (f) {
          var on = !!TDC.on[f.id], can = TDC.ok && TDC.can && canWriteNow();
          return '<li class="td-sub__r' + (on ? ' is-done' : '') + '">' + (TDC.ok ? (can ? '<label class="td-cb"><input type="checkbox" data-td-ck="' + esc(f.id) + '"' + (on ? ' checked' : '') + (TDC.busy[f.id] ? ' disabled' : '') + '><span>' + esc(f.name) + '</span></label>'
                                                                        : '<span class="td-ro">' + (on ? '✓ ' : '· ') + esc(f.name) + '</span>') : '<span class="td-ro">' + esc(f.name) + '</span>') + '</li>';
        }).join('') + '</ul>' + (TDC.ok && !TDC.can ? '<p class="td-note">체크는 학생 링크에서 해요</p>' : '') : '') + '</li>';
    }
    /* 4. 현강 공지 */
    if (nt) rows += '<li class="td-row td-row--nt"><button type="button" class="td-go" data-gm-go="notice"><span class="td-ck td-ck--i" aria-hidden="true">📢</span><span class="td-t">현강 공지' +
      (String(nt.title || '').trim() ? ' · ' + esc(String(nt.title).replace(/[#*_>\[\]`]/g, '').trim().slice(0, 40)) : '') + '</span>' + (NM.notice ? '<span class="gm-go__new2">NEW</span>' : '') + '<span class="td-n" aria-hidden="true">›</span></button></li>';
    var title = p && (p.next || (nx && nx.date)) ? '다음 수업 ' + Lesson.md(p.next || nx.date, true) + '까지 할 일' : '다음 수업까지 할 일';
    return '<section class="gm-card td-card" id="gmTodo" aria-label="' + esc(title) + '"><h2 class="gm-h">' + esc(title) + '</h2>' +
      (rows ? '<ul class="td-list">' + rows + '</ul>' : '') + (files ? '<div class="td-files">' + files + '</div>' : '') + '</section>';
  }
  var canWriteNow = function () { return false; };
  document.addEventListener('click', function (e) {
    var o = e.target.closest && e.target.closest('[data-td-opt]');
    if (o) { TDC.open = !TDC.open; tdRepaint(); }
  });
  document.addEventListener('change', function (e) {
    var c = e.target.closest && e.target.closest('[data-td-ck]');
    if (!c || !TDC.ok || !TDC.can || PV) return;
    var id = c.getAttribute('data-td-ck'), want = !!c.checked, code = TDC.code;
    TDC.busy[id] = true;
    Promise.resolve().then(function () { return rpc('hub_task_check', { p_code: code, p_file: id, p_on: want }); }).then(function (r) {
      delete TDC.busy[id];
      if (r && r.ok) { if (want) TDC.on[id] = true; else delete TDC.on[id]; }
      tdRepaint();
    }, function () { delete TDC.busy[id]; tdRepaint(); });
  });
  /* 맨 아래 — 전체 누적(시작일부터) · 날짜별 제출 달력 */
  function apBottomHtml(d, range) {
    var id = 'awb' + (++AWB.n), t = todayISO(), months = calMonths(d, t.slice(0, 7));
    var oy = global.OnlineRun && OnlineRun.weekYm ? OnlineRun.weekYm(t, openDay(d) || cntFrom(), t) : t.slice(0, 7);   /* 20270101f — 처음 여는 달 = 이번 주 평일이 더 많은 달(온라인 달력 탭과 같은 OnlineRun.weekYm) */
    AWB.list[id] = { data: d, months: months, i: Math.max(0, months.indexOf(oy) >= 0 ? months.indexOf(oy) : months.indexOf(t.slice(0, 7))), range: range || null, medal: !!global.MedalCal };   /* 20261231f — 메달 달력 */
    /* 20261217g — 「전체 누적(시작일부터): 과제 n% · 정시 n% · 강의 n%」 줄 없음(보여 주는 것만 · AppWeek.cumulative 는 그대로) */
    return '<div class="card awb aw-card ap-bottom" id="' + id + '">' +
      (months.length ? '<div class="awb-cal"><div class="awb-cal__t">과제 달력' + calStart(d, months) + '</div><div class="awb-cal__m" data-awb-cal="' + id + '">' + calMonthHtml(id) + '</div></div>' : '') + '</div>';
  }

  /* 과제 상세 탭의 진행 중 기간 — 가장 최근 공개 레포트 수업일 ~ 다음 수업일 전날 (레포트가 없으면 오늘 기준 다음 수업의 과제 기간) */
  function currentPeriod(rep, lessonDate) {
    var start = rep ? (lessonDate || rep.lesson_date || ((lessonOf(rep.week_start) || {}).date) || '') : '';
    start = /^\d{4}-\d{2}-\d{2}/.test(start) ? start.slice(0, 10) : '';
    if (rep && !start) return null;
    var next = nextLessonAfter(start || plusDays(todayISO(), -1));
    if (!next) return null;
    var from = start || next.hwFrom || '', to = plusDays(next.date, -1);
    return { next: next.date, from: from && from <= to ? from : '', to: to };
  }

  /* 누적 추이의 과제 칸 — 앱이 연결된 학생은 그 주 과제 기간의 앱 제출일 비율로 */
  function appAdjust(weeks, data) {
    if (!data || !global.AppWeek) return weeks;
    return weeks.map(function (w) {
      /* 그 레포트 수업 전 일주일 (D-7 ~ D-1 · 레포트 앱 과제 요약과 같은 기간 · 20261029h) */
      var L = lessonOf(w.week_start);
      var p = AppWeek.lastWeek(/^\d{4}-\d{2}-\d{2}/.test(w.lesson_date || '') ? w.lesson_date : (L && !L.canceled ? L.date : ''), data);
      if (!p) return w;
      var r = AppWeek.hwRate(AppWeek.compute(data, p.from, p.to, todayISO(), { rest: p.rest }));
      var x = {}; Object.keys(w).forEach(function (k) { x[k] = w[k]; });
      x.hw = r;
      return x;
    });
  }

  /* ============================================================
     「레포트」 탭의 수업 레포트 한 편 (20261029i — 예전 「이번 주」 · 「내 레포트」를 하나로 합쳤다)
       열면 가장 최근에 공개된 수업 레포트. 위 한 줄 「◀ 지난주 · 10/22(목) 수업 ▾ · 다음주 ▶ · 누적 추이」로 다른 수업.
       차례: 머리(수업일) → 출결 · 집중도 · 복습테스트 → 오늘 수업 필기 → 앱 과제 요약 · 지난 일주일
             → 수업 내용(레포트에 담긴 것 · 없으면 확정된 요약 「오늘 배운 것」) → 종합 코멘트(선생님 한마디)
             → 수업 영상(20261030b — 선생님 한마디 바로 아래) → 이 수업 과제 · 자료(카드) → 선생님 공지 (학생 정보는 20261228b 부터 맨 위 한 줄)
       예전 「이번 주」에만 있던 것도 빠뜨리지 않는다 — 가장 최근 레포트에는 「다른 주 과제 · 자료」(접어서) · 지난 공지까지.
       [복습테스트 입력하기](학생 링크 · 제출 기간)는 탭 맨 위, 홈 화면 추가 안내는 맨 아래.
       공개된 레포트 · 낸 복습 점수 · 확정된 요약 · 앱 기록 · 학생이 올린 필기만. 상담 · 성적 · 금액 · 다른 학생 정보는 넣지 않는다.
       주 시작일(10/12 같은 날짜)은 화면에 쓰지 않는다 — 수업일로 (레포트에 없으면 반 일정의 수업일).
     ============================================================ */
  var MODE = { online: false, classes: [] };   /* 반 종류 (20261114g) */
  var ONST = null;                             /* 온라인 요약표 (20261118a · migration-119 hub_online_stats) */
  var PAST = { asked: false, list: [], m: null, name: '', cls: '' };   /* 지난 달 과제 [{ label, title, m, url }] · m = 지금 반 달(월별 반) · name = 지금 반 이름(시즌 반) (20261204e · 143 hub_share_past) */
  /* 짧은 이름 — 달이 안 겹치면 「11월」 · 겹치면(같은 달 국어 + 수학) 「11월 국어」 · 시즌 반 「파이널 VOL.1」 (OnlineRun.shortName · 월별 마라톤 기간 규칙 20261204f) */
  function pastName(x, all) {
    var raw = String(x.title || x.label || '').replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    var dup = x.m && all.filter(function (y) { return y.m === x.m; }).length > 1;
    if (x.m && !dup) return x.m + '월';
    var sn = global.OnlineRun && OnlineRun.shortName ? OnlineRun.shortName(raw, x.m) : raw.slice(0, 12);
    if (x.m && dup && sn === x.m + '월') sn = raw.slice(0, 12);                  /* 같은 달 반이 둘인데 과목 이름이 없으면 반 이름 앞부분 */
    return sn || '지난 반';
  }
  /* 지난 달 목록 (20261205a · NoteStats.pastList) — 지금 반(이름이 같거나 같은 달 같은 학년)은 빼고 · 같은 달 반이 여럿이면 「12월 예비고3」 */
  /* 20261206b — 지금 같이 듣는 다른 반(겸반)은 「같이 듣는 반」 줄로 따로 · 「지난 달 풀이 흔적」에는 끝난 반만 (NoteStats.splitPast) */
  function pastSplit() {
    if (!global.NoteStats) return { past: PAST.list.map(function (x) { return { url: x.url, name: pastName(x, PAST.list) }; }), now: [] };
    var also = (MODE.classes || []).filter(function (c) { return c && c.kind === 'online' && c.name && PAST.m && NoteStats.monthOf(c.name) === PAST.m && !NoteStats.sameCls(c.name, PAST.name) && !NoteStats.sameCls(c.name, PAST.cls); })
      .map(function (c) { return c.name; });
    /* 20261208d — 「등록 확인 필요」 반(이번 달 제출 0 · NoteStats.regOf)은 「같이 듣는 반」 줄에서도 뺌 */
    /* 20261209d — 앱에서 「클래스 정지」된 반(NoteStats.susList)도 같은 기준으로 뺌 */
    var badT = APD.data && NoteStats.regOf ? NoteStats.regOf(APD.data, todayISO()).bad.concat(NoteStats.susList ? NoteStats.susList(APD.data) : []).map(function (k) { return k.title; }).filter(Boolean) : [];
    var isBad = function (n) { return badT.some(function (t) { return NoteStats.sameCls(t, n); }); };
    also = also.filter(function (n) { return !isBad(n); });
    var cur = { m: PAST.m, names: [PAST.name, PAST.cls], also: also };
    var S = NoteStats.splitPast ? NoteStats.splitPast(PAST.list, cur) : { past: NoteStats.pastList(PAST.list, cur), now: [] };
    if (badT.length) S.now = S.now.filter(function (x) { return !isBad(x.full) && !isBad(x.name); });
    return S;
  }
  function pastL() { return pastSplit().past; }
  function pastInner() {
    var S = pastSplit(), L = S.past;
    if (!L.length && !S.now.length) return '';
    var a = function (x) { return '<a class="ap-past__a" href="' + esc(safeUrl(x.url)) + '" target="_blank" rel="noopener" title="' + esc(x.full || x.name) + '">' + esc(x.name) + ' ↗</a>'; };
    return (S.now.length ? '<span class="ap-past__line ap-past__line--now"><span class="ap-past__t">같이 듣는 반</span>' + S.now.map(a).join('') + '</span>' : '') +
      (L.length ? '<span class="ap-past__line"><span class="ap-past__t">지난 달 풀이 흔적</span>' + L.slice(0, 3).map(a).join('') +
      (L.length > 3 ? '<details class="ap-past__more"><summary>더 보기 ▾</summary>' + L.slice(3).map(a).join('') + '</details>' : '') + '</span>' : '');
  }
  /* 20261208e — <p> 안의 <details>(더 보기)는 첫 그림 때 브라우저가 <p> 밖으로 빼서, 다시 그리면 「더 보기」가 둘 → <div> */
  function pastHtml() { return '<div class="ap-past" data-ap-past>' + pastInner() + '</div>'; }
  function paintPast() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-ap-past]'), function (el) { el.innerHTML = pastInner(); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-ap-title]'), function (el) { el.textContent = nowM() + '풀이 흔적'; });
    Array.prototype.forEach.call(document.querySelectorAll('[data-ap-now]'), function (el) { el.textContent = nowM() + '풀이 흔적 보기 ↗'; });
  }
  var HUBD = null;        /* hub_get 이 준 것 (낸 복습 점수 · 공지 — 030 부터 확인 단계 없이 낸 점수 그대로) */
  var RVW = {};           /* 주(월요일) → hub_review_week (낸 것 · 맞은 수 / 전체 · 미응시 사유 이름) */

  /* 그 주 복습테스트 — 시험마다 맞은 수 / 전체 · 같은 시험 지난번과의 차이 (migration-025 · 030) */
  function reviewOfWeek(list, mon) {
    var end = plusDays(mon, 6), out = [];
    list.forEach(function (x, k) {
      var d = String(x.lesson_date || '').slice(0, 10);
      if (d < mon || d > end) return;
      var name = x.test_name || '복습 TEST', prev = null;
      for (var j = k - 1; j >= 0; j--) if ((list[j].test_name || '복습 TEST') === name) { prev = list[j]; break; }
      out.push({ name: name, score: Number(x.score), correct: x.correct, q: x.q_count, diff: diffOf(x, prev) });
    });
    return out.length ? out : null;
  }
  /* ▲▼ — 문항 수가 같으면 맞은 개수 차이, 다르면 표시하지 않는다 */
  function diffOf(x, prev) {
    if (!prev || x.correct == null || prev.correct == null || Number(x.q_count) !== Number(prev.q_count)) return null;
    return Number(x.correct) - Number(prev.correct);
  }

  function tile(label, value, wide) {
    return '<div class="tw-tile' + (wide ? ' tw-tile--wide' : '') + '"><div class="tw-tile__k">' + label + '</div><div class="tw-tile__v">' + value + '</div></div>';
  }

  /* 그 레포트의 수업일 — 레포트에 저장된 수업일, 없으면 반 일정으로 */
  function lessonDateOf(r, data) {
    var d = (data && data.lessonDate) || (r && r.lesson_date) || '';
    if (!/^\d{4}-\d{2}-\d{2}/.test(d) && r && r.week_start) { var L = lessonOf(r.week_start); d = L && !L.canceled ? L.date : ''; }
    return /^\d{4}-\d{2}-\d{2}/.test(d || '') ? String(d).slice(0, 10) : '';
  }
  function stripDay(n) { return String(n || '').replace(/^\d+\/\d+(\([^)]*\))?\s*/, ''); }

  /* 복습테스트 칸 — 「복습 TEST 8/10 · 화작문 TEST 10/10」 (낸 점수 그대로 · 확인 단계 없음 · 20261030a)
     미응시면 「미응시 · 결석」, 낸 것도 사유도 없이 공개됐으면 「미응시」. 「아직 입력 전」 · 「미제출」은 쓰지 않는다 (비면 칸을 숨긴다)
     낸 것 · 미응시는 hub_review_week(027 · 028 · 030)와 레포트에 담긴 것을 합친다 — 나중에 낸 점수가 있으면 그것이 이긴다 */
  function rvTileHtml(r, data) {
    var mon = mondayOf(r.week_start);
    var got = reviewOfWeek((HUBD && HUBD.review) || [], mon) || [];
    var tests = (data && data.tests) || [];
    var has = function (n) { return got.some(function (x) { return x.name === n; }) || done.indexOf(n) !== -1 || abs.some(function (a) { return a.name === n; }); };
    var done = [], abs = [];
    tests.forEach(function (t) {
      if (!t || t.kind !== 'review' || t.submitted || t.absent || t.score == null) return;
      var n = stripDay(t.name);
      if (n && !has(n)) got.push({ name: n, score: Number(t.score), correct: t.correct, q: t.total, diff: null, alt: !!t.alt });
    });
    var live = Array.isArray(RVW[mon]) ? RVW[mon] : null;
    (live || []).forEach(function (x) {
      if (!x || has(x.test_name)) return;
      if (x.status === 'absent') abs.push({ name: x.test_name, reason: x.reason_label || '' });
      else if (x.correct != null && x.q_count != null) got.push({ name: x.test_name, score: x.alt ? x.score : null, correct: x.correct, q: x.q_count, diff: null, alt: !!x.alt });
      else done.push(x.test_name);         /* 030 전 서버 — 맞은 수가 안 오면 「제출 완료」 */
    });
    tests.forEach(function (t) {
      if (!t || t.kind !== 'review') return;
      var n = stripDay(t.name);
      if (!n || has(n)) return;
      if (t.submitted) done.push(n);
      else if (t.absent) abs.push({ name: n, reason: t.absent });
    });
    if (!got.length && !done.length && !abs.length) return '';
    var dot = '<span class="tw-dot"> · </span>';
    return '<span class="tw-rvs">' + got.map(function (x) {
      var df = x.diff;
      return '<span>' + esc(x.name) + ' <b class="num">' + (x.q != null && x.correct != null ? esc(x.correct) + '/' + esc(x.q) + (x.alt && x.score != null ? ' · ' + esc(x.score) + '점' : '') : esc(x.score) + '점') + '</b>' +
        (df > 0 ? ' <span class="tw-up num">▲' + df + '</span>' : df < 0 ? ' <span class="tw-down num">▼' + (-df) + '</span>' : '') + '</span>';
    }).concat(done.map(function (n) {
      return '<span>' + esc(n) + ' <b class="tw-ok">제출 완료</b></span>';
    })).concat(abs.map(function (a) {
      return '<span>' + esc(a.name) + ' <b class="tw-abs">' + esc(ReportView.absentText(a.reason)) + '</b></span>';
    })).join(dot) + '</span>';
  }

  /* 출결 · 집중도 · 복습테스트 칸 — 비어 있는 칸은 숨긴다 (20261030a) */
  function sumHtml(r, data) {
    var a = (data && data.attendance) || {};
    var st = a.status === 'makeup' ? 'attend' : a.status;
    var ATT = { attend: '출석', late: '지각', absent: '결석' };
    var note = String(a.note == null ? '' : a.note).trim();
    var att = ATT[st] ? '<b class="tw-att tw-att--' + st + '">' + ATT[st] + '</b>' + (note ? '<small class="tw-note">' + esc(note) + '</small>' : '') : '';
    var focus = '';
    if (st !== 'absent' && Number(data && data.focusScore) > 0) {
      var sc = Math.max(0, Math.min(5, Math.round(Number(data.focusScore))));
      var stars = '';
      for (var i = 1; i <= 5; i++) stars += '<span class="tw-star' + (i <= sc ? ' is-on' : '') + '">★</span>';
      focus = '<span class="tw-stars" aria-label="5점 만점에 ' + sc + '점">' + stars + '</span>';
    }
    var rv = rvTileHtml(r, data);
    var small = (att ? 1 : 0) + (focus ? 1 : 0);
    var html = (att ? tile('출결', att, small === 1) : '') + (focus ? tile('집중도', focus, small === 1) : '') + (rv ? tile('복습테스트', rv, true) : '');
    if (!html) return '';
    return '<div class="card tw-card rw-sum" id="rwSum"><div class="tw-tiles">' + html + '</div></div>';
  }

  /* 확정된 수업 요약 — 레포트에 수업 내용이 없을 때 「오늘 배운 것」으로 */
  function learnHtml(w) {
    var list = ((w && w.lessons) || []).filter(function (t) { return String(t || '').trim(); });
    if (!list.length) return '';
    var html = lessonsHtml(list).replace('<div class="nt-sub">📖 수업 내용</div>', '');
    return '<div class="card tw-learn' + (list.length > 3 ? ' is-short' : '') + '" id="twLearn">' +
      '<h2 class="card-title">📖 오늘 배운 것</h2>' + html +
      (list.length > 3 ? '<button type="button" class="tw-more" data-tw-more>더 보기 (' + list.length + '차시)</button>' : '') + '</div>';
  }

  /* ============================================================
     배부 자료 · 과제 파일 카드 (20261029i) — 한 줄에 두 개, 정사각형. 필수 과제 → 선택 과제 → 배부 자료 (빈 묶음은 숨김)
       윗부분 = PDF 첫 페이지 그림 · JPG/PNG 는 그 그림 (코치룸이 올릴 때 만든 작은 그림 · migration-029 · class-file 함수 action thumbs)
       그림이 없거나 HWP · DOC · PPT · XLSX 는 종류별 색 아이콘. 아래 = 파일 이름 두 줄 · 「PDF · 2.4MB」. 카드 전체를 누르면 내려받기.
     ============================================================ */
  var FILE_ORDER = [['required', '✏️ 필수 과제'], ['optional', '➕ 선택 과제'], ['material', '📄 배부 자료']];
  var THUMB_EXT = { pdf: 1, jpg: 1, jpeg: 1, png: 1 };
  var EXT_KIND = { pdf: 'pdf', hwp: 'hwp', hwpx: 'hwp', doc: 'doc', docx: 'doc', ppt: 'ppt', pptx: 'ppt', xlsx: 'xls', jpg: 'img', jpeg: 'img', png: 'img' };
  function kindOf(f) { return f.kind === 'required' || f.kind === 'optional' ? f.kind : 'material'; }
  function extName(ext) { ext = String(ext || '').toLowerCase(); return ext === 'jpeg' ? 'JPG' : ext.toUpperCase(); }
  function fileCardHtml(f) {
    var ext = String(f.ext || '').toLowerCase(), kd = kindOf(f);
    return '<button type="button" class="fc fc--' + (EXT_KIND[ext] || 'etc') + '" data-file="' + esc(f.id) + '"' + (THUMB_EXT[ext] ? ' data-thumb="1"' : '') +
             ' aria-label="' + esc(f.name + ' 내려받기') + '">' +
             '<span class="fc__top"><span class="fc__icon" aria-hidden="true">' + esc(extName(ext) || '파일') + '</span>' +
               (kd === 'required' ? '<span class="fc__tag fc__tag--req">필수</span>' : kd === 'optional' ? '<span class="fc__tag fc__tag--opt">선택</span>' : '') + '</span>' +
             '<span class="fc__name">' + esc(f.name) + '</span>' +
             '<span class="fc__meta num">' + esc(extName(ext)) + ' · ' + sizeText(f.bytes) + '</span>' +
           '</button>';
  }
  function filesOf(w) {
    var files = (w && w.files) || [], html = '';
    /* 20261227k — 배부 자료 묶음(handout.js · 알림장 모양) · 표지 · 이름 · 설명 · 쪽수 · 파일 있는 자료는 누르면 열기 */
    if (global.Handout) return global.Handout.listHtml(files);
    FILE_ORDER.forEach(function (k) {
      var list = files.filter(function (f) { return kindOf(f) === k[0]; });
      if (list.length) html += '<div class="nt-sub">' + k[1] + '</div><div class="fc-grid">' + list.map(fileCardHtml).join('') + '</div>';
    });
    return html;
  }
  /* 홈 「📦 이번 수업 배부 자료」 (20261227k · 알림장 대신) — 이번 주 또는 지난주(2주 안)에 자료가 있는 가장 최근 수업 하나
     다음 주 자료를 미리 올려 두어도 그 주가 되기 전에는 홈에 안 나온다 (레포트 · 반 공지 화면은 예전처럼)
     20261228i — 자리는 이름 카드 · 이번 주 아래(hub-home.js filesHtml) · 기본은 접힌 한 줄 「📦 12/26(토) 수업 배부 자료 · 수업 n · 필수 n · 선택 n · PDF n개」 [펼치기 ▾]
       펼침은 이 기기에서 기억(mhub.hofiles.open · 못 써도 오류 없음) · 새 회차는 처음 한 번 「NEW」만 붙이고 접힌 채로(mhub.hofiles.seen.코드) */
  var HOF = { bound: false, code: '' };
  function hofThumbs(el, code) { if (el && !el.dataset.th) { el.dataset.th = '1'; loadThumbs(el, code); } }
  function hofStore(k, v) { if (PV) return null; return global.HubHome && HubHome.store ? HubHome.store(k, v) : null; }
  function homeFilesWeek() {
    var t = realToday(), mon = mondayOf(t), lo = plusDays(mon, -7);
    return ((WEEKLY && WEEKLY.weeks) || []).filter(function (x) {
      var m = x.week_start ? mondayOf(x.week_start) : '';
      return m && m <= mon && m >= lo && (x.files || []).some(function (f) { return f && String(f.name || '').trim(); });
    })[0] || null;
  }
  function homeFilesHtml(code) {
    if (!global.Handout) return '';
    var w = homeFilesWeek();
    if (!w) return '';
    /* 20261228j — NEW 는 새 소식 한 곳(NewMarks)에서 · 펼쳐 보면 사라짐 · NEW 인 동안은 접힌 채로 */
    var isNew = !!(global.NewMarks && NewMarks.get().files);
    var open = !isNew && hofStore('mhub.hofiles.open') === '1';
    var fs = (w.files || []).filter(function (f) { return f && String(f.name || '').trim(); });
    var cnt = function (k) { return fs.filter(function (f) { return (f.kind || '') === k; }).length; };
    var pdf = fs.filter(function (f) { return f.file !== false && String(f.ext || '').toLowerCase() === 'pdf'; }).length;
    var bits = [['수업', cnt('book')], ['필수', cnt('required')], ['선택', cnt('optional')]].filter(function (x) { return x[1]; }).map(function (x) { return x[0] + ' ' + x[1]; });
    if (pdf) bits.push('PDF ' + pdf + '개');
    if (!bits.length) bits.push('자료 ' + fs.length + '개');
    setTimeout(function () {
      var el = document.getElementById('hoFiles');
      if (!el || el.dataset.bound) return;
      el.dataset.bound = '1';
      bindFiles(el, code);
      if (open) hofThumbs(el, code);
    }, 0);
    /* [펼치기] — 문서 한 곳에서 받음(홈을 다시 그린 바로 뒤에 눌러도 · 20261228j) */
    if (!HOF.bound) {
      HOF.bound = true;
      document.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('#hoFiles [data-hof-tog]');
        if (!b) return;
        var el = b.closest('#hoFiles'), on = el.classList.toggle('is-open');
        b.setAttribute('aria-expanded', on ? 'true' : 'false');
        b.querySelector('.ho-files__tg').textContent = on ? '접기 ▴' : '펼치기 ▾';
        el.querySelector('.ho-files__body').hidden = !on;
        var nw = el.querySelector('.ho-files__new'); if (nw && on) nw.parentNode.removeChild(nw);
        if (on) { hofThumbs(el, HOF.code); if (global.NewMarks) NewMarks.seen('files'); }
        hofStore('mhub.hofiles.open', on ? '1' : '0');
      });
    }
    HOF.code = code;
    return '<section class="gm-card ho-files' + (open ? ' is-open' : '') + '" id="hoFiles" aria-label="이번 수업 배부 자료">' +
      '<button type="button" class="ho-files__head" data-hof-tog aria-expanded="' + open + '" aria-controls="hoFilesBody">' +
        '<span class="ho-files__t">📦 ' + esc(weekName(w.week_start)) + ' 배부 자료' + (isNew ? ' <b class="ho-files__new">NEW</b>' : '') + '</span>' +
        '<span class="ho-files__n num">' + esc(bits.join(' · ')) + '</span>' +
        '<span class="ho-files__tg">' + (open ? '접기 ▴' : '펼치기 ▾') + '</span>' +
      '</button>' +
      '<div class="ho-files__body" id="hoFilesBody"' + (open ? '' : ' hidden') + '>' + global.Handout.listHtml(w.files) + '</div></section>';
  }

  /* 가장 최근 레포트 아래 — 그 수업 말고 다른 주에 올린 과제 · 자료 (예전 「이번 주」의 지난 과제 · 자료) */
  function otherFilesHtml(mon) {
    var other = ((WEEKLY && WEEKLY.weeks) || []).filter(function (x) { return x.week_start && mondayOf(x.week_start) !== mon && (x.files || []).length; });
    if (!other.length) return '';
    return '<details class="card tw-pastfiles"><summary>🗂️ 다른 주 과제 · 자료 <span class="card-note">' + other.length + '주</span></summary>' +
      other.map(function (x) { return '<div class="tw-pastweek"><div class="nt-past__week num">' + esc(weekName(x.week_start)) + '</div>' + filesOf(x) + '</div>'; }).join('') +
      '</details>';
  }

  /* 카드 윗부분 그림 — 10분짜리 서명 주소를 받아 넣는다 (못 받으면 아이콘 카드 그대로) */
  var THUMBS = {};
  function fileThumbs(code, ids) {
    if (PV) return PV.fileThumbs ? PV.fileThumbs(ids) : Promise.resolve({ ok: false });
    return fetch(CFG.supabase.url + '/functions/v1/' + (CFG.fileFunction || 'class-file'), {
      method: 'POST',
      headers: { 'apikey': CFG.supabase.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'thumbs', code: code, ids: ids })
    }).then(function (r) { return r.json().catch(function () { return { ok: false }; }); });
  }
  function setThumb(b, url) {
    var top = b.querySelector('.fc__top');
    if (!top || top.querySelector('.fc__img')) return;
    var img = document.createElement('img');
    img.className = 'fc__img';
    img.alt = '';
    img.setAttribute('loading', 'lazy');
    img.setAttribute('decoding', 'async');
    img.onerror = function () { img.remove(); b.classList.remove('has-img'); };
    img.src = url;
    top.insertBefore(img, top.firstChild);
    b.classList.add('has-img');
  }
  function loadThumbs(root, code) {
    /* 20261227k — 표지 사진(hub_file_covers · 개인 · 반 링크로만) · PDF 첫 장 그림(class-file 함수) */
    if (root && global.Handout) {
      global.Handout.load(root, {
        thumbs: function (ids) { return fileThumbs(code, ids); },
        covers: function (ids) { return PV ? (PV.fileCovers ? PV.fileCovers(ids) : []) : rpc('hub_file_covers', { p_code: code, p_ids: ids }); }
      });
    }
    if (!root || !code) return;
    var btns = Array.prototype.filter.call(root.querySelectorAll('.fc[data-thumb]'), function (b) { return !b.dataset.thumbDone; });
    if (!btns.length) return;
    var now = Date.now(), need = [];
    btns.forEach(function (b) {
      b.dataset.thumbDone = '1';
      var c = THUMBS[b.dataset.file];
      if (c && now - c.at < 540000) setThumb(b, c.url);
      else if (need.indexOf(b.dataset.file) === -1) need.push(b.dataset.file);
    });
    for (var k = 0; k < need.length; k += 60) {
      fileThumbs(code, need.slice(k, k + 60)).then(function (res) {
        var urls = (res && res.ok && res.urls) || {};
        Object.keys(urls).forEach(function (id) { THUMBS[id] = { url: urls[id], at: Date.now() }; });
        btns.forEach(function (b) { if (urls[b.dataset.file]) setThumb(b, urls[b.dataset.file]); });
      }).catch(function () {});
    }
  }

  /* 그 수업 영상 (수업 영상 탭과 같은 목록에서)
     영상이 없으면 그 자리에 연하게 「수업 영상은 올라오는 대로 여기에 추가됩니다」 (20261101o) — 영상은 공개한 레포트에 담지 않고
     러닝노트를 열 때마다 lesson_videos 에서 받으므로, 공개한 뒤 넣어도 「다시 공개」 없이 바로 보인다 */
  function weekVideosHtml(w) {
    var vids = w ? sortVideos((w.videos || []).filter(function (v) { return v && safeUrl(v.url); })) : [];
    if (!vids.length) return '<div class="card tw-videos rw-videos rw-videos--none"><h2 class="card-title">수업 영상</h2><p class="rw-novid">아직 올라온 영상이 없어요</p></div>';
    return '<div class="card tw-videos rw-videos"><h2 class="card-title">' + esc(weekName(w.week_start)) + '</h2>' + '<div class="nt-videos">' + vids.map(function (v, i, a) { return weekVideoHtml(v, i, a, w); }).join('') + '</div>' + lessonInfoHtml(w, vids) + '</div>';
  }

  /* 선생님 공지 — 수업일 · 영상 · 자료는 위 칸과 겹치므로 빼고, 공지 글만 */
  function noticeHasText(n) {
    return !!(String(n.special || '').trim() || NOTICE_ROWS.some(function (r) { return String(n[r[0]] || '').trim(); }) ||
      (n.materials || []).some(function (m) { return m && safeUrl(m.url); }) || (n.videos || []).some(function (v) { return v && safeUrl(v.url); }));
  }
  function noticeItems() { return ((HUBD && HUBD.notices) || []).filter(noticeHasText); }
  /* 가장 최근 레포트(과 레포트가 없을 때) — 가장 최근 공지 + 지난 공지(접어서) · 예전 「이번 주」와 같다 */
  function teacherNoticeHtml(items) {
    if (!items.length) return '';
    var latest = items[0];
    return '<div class="card tw-notice" id="twNotice">' +
      '<h2 class="card-title">📢 선생님 공지<span class="card-note">' + esc(weekLabel(latest)) + '</span></h2>' +
      (String(latest.title || '').trim() ? '<p class="nt-title">' + md(latest.title) + '</p>' : '') +
      noticeBodyHtml(latest) +
      (items.length > 1 ? '<details class="tw-pastnotice"><summary>지난 공지 ' + (items.length - 1) + '개</summary><div class="nt-archive">' +
        moreList(items.slice(1).map(function (n, i) {
          return '<details class="nt-past" data-i="' + (i + 1) + '"><summary><span class="nt-past__week num">' + esc(weekLabel(n)) + '</span>' +
                 '<span class="nt-past__title">' + md(n.title || '') + '</span></summary><div class="nt-past__body"></div></details>';
        })) + '</div></details>' : '') +
    '</div>';
  }
  /* 지난 레포트 — 그 수업 주의 공지만 */
  function weekNoticeHtml(mon) {
    var n = noticeItems().filter(function (x) { return x.week_start && mondayOf(x.week_start) === mon; })[0];
    if (!n) return '';
    return '<div class="card tw-notice"><h2 class="card-title">📢 선생님 공지<span class="card-note">' + esc(weekLabel(n)) + '</span></h2>' +
      (String(n.title || '').trim() ? '<p class="nt-title">' + md(n.title) + '</p>' : '') + noticeBodyHtml(n) + '</div>';
  }

  /* 쉬는 날 규칙 켜기 · 끄기 — 한 곳 (20261229d · AppWeek.restClass)
     지금 현강 화면(온라인 화면 아님 · 현강 반이 있음)이고 그 현강 반 수업일이 평일일 때만 켠다(대전 월요일 수업 → 과제 화요일부터)
     온라인 화면 · 온라인만 듣는 학생 · 토 · 일 수업 반 · 수업일을 모르면 꺼짐 → 공용 계산이 모두 예전 셈 그대로 */
  /* 수업일 출결 — hub_trend 주마다 출결(수업일 · 주 시작) · DayCell 「수업」 칸 옆 작은 글 (20261229f) */
  var HY_ATT = {};
  function syncRest() {
    /* 과제 달력 「수업」 칸 — 현강 화면만 · 온라인 화면 · 현강 안 듣는 학생은 없음 (DayCell.lessonAt · 20261229f) */
    if (global.DayCell) DayCell.lessonAt = MODE.online || MODE.noHyun || !WEEKLY || !WEEKLY.schedule ? null :
      DayCell.lessonFn(WEEKLY.schedule, function (mon, d) { return HY_ATT[d] || HY_ATT['w' + mon] || ''; });
    /* 주말 칸 「어휘」 · 「복습」 — 그 학생 앱 달력 강 번호 (20261229g · 앱 기록이 없으면 모두 「복습」) */
    if (global.DayCell) DayCell.ordAt = APP.raw && DayCell.ordOf ? DayCell.ordOf(APP.raw) : null;
    if (global.DayCell) DayCell.doneAt = APP.raw && DayCell.doneOf ? DayCell.doneOf(APP.raw) : null;   /* 주말 어휘 — 토 · 일 어느 날 냈어도 ✓ (20261229h) */
    if (!global.AppWeek || !AppWeek.restClass) return;
    if (MODE.online || MODE.noHyun) { AppWeek.restClass(null); return; }
    /* 반 정해 둔 수업 요일(schedule.dow) — 「이번 수업만 바꾸기」로 한 주만 옮겨도 규칙은 그대로 (20261229e) · 요일을 모르면 수업일로 */
    var sc = WEEKLY && WEEKLY.schedule, dw = sc && (sc.dow != null ? sc.dow : sc.lesson_dow);
    var hw = sc && Array.isArray(sc.hw) ? sc.hw : null;                 /* 반 과제 요일(classes.hw_dows · migration-257 · 비면 자동) — 판단은 AppWeek.ruleOf 한 곳 (20261229l) */
    if (dw != null && dw !== '' && isFinite(+dw)) { AppWeek.restClass({ dow: +dw, hw: hw }); fitRest(); return; }
    var L = latestLessonDate();
    if (!L) { var nx = nextLessonAfter(plusDays(todayISO(), -1)); L = nx ? nx.date : ''; }
    AppWeek.restClass(L ? { lesson: L, hw: hw } : null);
    fitRest();
  }
  /* 수업일에도 강 번호가 있는 반(앱 달력)은 규칙 끔 — 서버 · 셈(AppWeek.under)과 같은 조건 (20261229f) */
  function fitRest() { if (AppWeek.restOn() && AppWeek.fits && APP.raw && !AppWeek.fits(APP.raw)) AppWeek.restClass(null); }
  /* date 보다 뒤의 첫 수업 (휴강 주는 건너뛴다 · 8주 안) — 과제 상세 탭의 진행 중 기간 */
  function nextLessonAfter(date) {
    if (!WEEKLY || !WEEKLY.schedule || !date) return null;
    var mon = mondayOf(date);
    for (var k = 0; k < 9; k++) {
      var L = lessonOf(plusDays(mon, 7 * k));
      if (L && !L.canceled && L.date && L.date > date) return L;
    }
    return null;
  }

  /* 그 기간(지문 날짜 from ~ to) 낸 숙제 — 「숙제 한 건」 카드를 날짜 순으로 · 접어 두고 펼치기 (20261121a) */
  function periodCardsHtml(dd, from, to) {
    if (!global.HwCard || !dd) return '';
    var d = AppWeek.normalize ? AppWeek.normalize(dd) : dd, its = [];
    [].concat(d.history || d.recent || []).forEach(function (h) { if (!h || !h.submittedAt) return; var day = HwCard.dayOf(h, d); if (day >= from && day <= to) its.push({ h: h, day: day }); });
    if (!its.length) return '';
    its.sort(function (a, b) { return a.day.localeCompare(b.day) || String(a.h.submittedAt).localeCompare(String(b.h.submittedAt)); });
    var av = HwCard.avg(d, from, to), at = HwCard.avgText(av);
    return '<div class="card hwm-list rp-hw"><h2 class="card-title">이 기간 숙제<span class="card-note">' + its.length + '개</span></h2>' +   /* 20261217g — 「눌러서 펼치기」 안내 없음 */
      (at ? '<p class="hwm-avg num">' + esc(at) + '</p>' : '') +
      its.map(function (x) { return HwCard.itemHtml(x.h, d, { date: x.day, fold: true }); }).join('') + '</div>';
  }
  /* 레포트의 앱 과제 요약 — 그 레포트 수업일 D 기준 「지난 일주일」 D-7 ~ D-1 (20261029h).
     지금 진행 중인 주(D ~ 다음 수업 전날)는 「과제 상세」 탭에서만. 수업일을 모르는 예전 레포트는 저장된 과제 기간으로 */
  function drawReportApp(box, code, r, data, idx) {
    if (!box) return;
    var ld = lessonDateOf(r, data);
    if (ld && preOpen(ld)) { box.innerHTML = firstRepHtml(); return; }        /* 첫 수업 레포트 — 표 · 원형 대신 한 줄 (20261228k) */
    if (!(APP.info && APP.info.linked)) { box.innerHTML = ''; return; }
    if (data && data.startOn && String(data.startOn).slice(0, 10) > HUBSTART) HUBSTART = String(data.startOn).slice(0, 10);   /* 늦은 날만 (20261227m) */
    box.innerHTML = appWaitHtml();
    appWaitSlow(box);
    APP_RETRY.report = function () { drawReportApp(box, code, r, data, idx); };
    appData(code).then(function (dd) {
      if (RP.cur !== idx) return;
      if (!dd) {
        box.innerHTML = appFailHtml('report');      /* 멈춰 있지 않고 다시 시도 (20261031b) */
        return;
      }
      var pr = null;
      if (ld) { box.innerHTML = reportAppHtml(dd, ld); pr = AppWeek.lastWeek(ld, dd); }
      else {
        var L = lessonOf(r.week_start) || {};
        var from = data.hwFrom || L.hwFrom, to = data.hwTo || L.hwTo;
        var aw = from && to ? AppWeek.compute(dd, from, to, todayISO()) : null;
        box.innerHTML = aw && aw.any ? appBlockHtml(dd, aw, { title: periodTitle('과제 기간', from, to), month: to.slice(0, 7) }) : '';
        if (from && to) pr = { from: from, to: to };
      }
      /* 그 기간 숙제 — 「숙제 한 건」 카드(접어 두고 펼치기 · 20261121a) */
      if (box.innerHTML && pr) box.innerHTML += periodCardsHtml(dd, pr.from, pr.to);
      /* 과제 요약 칸 아래 작은 한 줄 — 「앱에서 자세히 보기 ↗」 */
      if (box.innerHTML) box.innerHTML += appMoreHtml(APP.info, true);
      animateRings(box);
      /* 🎯 영역별 정답률 — 레포트 탭에도 (과제 탭과 같은 앱 영역 값 · 없으면 빈칸 · 능력치에서 누르면 여기로) */
      var cb = $('#rwCats');
      if (cb) cb.innerHTML = apCatsHtml(catsOf(dd), 'rpCats');
      /* ✍️ 이번 주 풀이 흔적 — 그 레포트 과제 기간(수업 전 일주일) · 그 학생 링크로만 · 화면에 들어올 때만 부른다 (코치룸 미리보기(PV)에는 없음 — 코치룸은 학생 카드에서) */
      var sv = $('#rwSubs'), pw = ld && global.AppWeek ? AppWeek.lastWeek(ld, dd) : null;
      if (sv && pw && global.SubView && !PV) SubView.mountHub(sv, code, pw.from, pw.to, { note: Lesson.md(pw.from, false) + '~' + Lesson.md(pw.to, false) });
    });
  }

  /* ============================================================
     복습 노트 (review-note.js · migration-039 · 20261031l) — 확정된 노트만 (hub_review_notes · 그 학생 반)
       레포트 수업 영상 아래 「이번 수업 복습 노트」 칸 · 레포트 위 줄 「복습 노트 모음」(수업일 순 목록)
       학생 링크로 열면 「연 학생」 숫자에만 남는다 (hub_review_note_open · 학부모 링크 · 미리보기는 남기지 않는다)
       OX 결과는 이 기기에만 (review-note.js) — 학부모 화면에는 풀었는지 · 점수가 없다
     ============================================================ */
  var RN = { code: '', p: null, list: [] };
  function notesOf(code) {
    if (RN.code !== code || !RN.p) {
      RN.code = code;
      RN.p = Promise.resolve().then(function () { return rpc('hub_review_notes', { p_code: code }); })
        .then(function (l) { RN.list = Array.isArray(l) ? l.filter(function (x) { return x && x.note; }) : []; return RN.list; }, function () { RN.list = []; return []; });
    }
    return RN.p;
  }
  function noteRole() { return (PV ? PV.role : HUBD && HUBD.role) === 'student' ? 'student' : 'parent'; }
  function openNote(code, week) {
    if (!global.ReviewNote) return;
    var it = RN.list.filter(function (x) { return x.week_start === week; })[0];
    if (!it) return;
    ReviewNote.open(it, {
      role: noteRole(),
      onOpen: function (item) {
        if (PV || noteRole() !== 'student') return;
        Promise.resolve().then(function () { return rpc('hub_review_note_open', { p_code: code, p_week: item.week_start }); }).catch(function () {});
      }
    });
  }
  /* 그 레포트 수업의 노트 칸 (확정하지 않은 수업은 칸 없음) */
  function drawNote(code, r, idx) {
    var box = $('#rwNote');
    if (!box || !global.ReviewNote) return;
    var mon = mondayOf(r.week_start);
    notesOf(code).then(function (list) {
      if (RP.cur !== idx) return;
      var it = list.filter(function (x) { return mondayOf(x.week_start) === mon; })[0];
      box.innerHTML = it ? ReviewNote.cardHtml(it) : '';
    });
  }
  function showNotesList(code) {
    var box = $('#reportNotes'), view = $('#reportView');
    if (!box) return;
    box.hidden = false;
    if (view) view.hidden = true;
    var body = $('#reportNotesBody');
    body.innerHTML = '<p class="hub-muted">불러오는 중…</p>';
    notesOf(code).then(function (list) { body.innerHTML = ReviewNote.listHtml(list); });
    window.scrollTo(0, 0);
  }

  /* 레포트 한 편 — latest: 가장 최근 레포트 (다른 주 과제 · 자료와 지난 공지까지) */
  /* 공개한 뒤 고쳐 다시 공개했을 때 — 「10/24 업데이트 · 복습테스트 결과 추가」 (코치룸 publish.js 가 report_data._upd 에 남긴다 · 바뀐 게 없으면 없음 · 20261030e) */
  function updHtml(u) {
    if (!u || !/^\d{4}-\d{2}-\d{2}/.test(String(u.date || '')) || !String(u.what || '').trim()) return '';
    return '<p class="rw-upd">' + esc(Lesson.md(String(u.date).slice(0, 10), false) + ' 업데이트 · ' + String(u.what).trim()) + '</p>';
  }
  function reportHtml(r, data, latest) {
    var ld = lessonDateOf(r, data);
    var d2 = {};
    Object.keys(data || {}).forEach(function (k) { d2[k] = data[k]; });
    if (!d2.lessonDate && ld) d2.lessonDate = ld;
    var mon = mondayOf(r.week_start);
    var w = weekOf(mon);
    var hasLessons = (d2.lessons || []).some(function (t) { return String(t || '').trim(); });
    var files = filesOf(w);
    return (r.draft ? '<div class="pv-draft">아직 공개 전 — 지금 작성 내용으로 공개하면 이렇게 보입니다</div>' : '') +
      /* 큰 표지(로고 · 주간 학습 레포트 · 수업일)는 위 한 줄로 합쳤다 (20261110f · 홈이 있는 러닝노트) */
      (global.HubHome && global.Game ? '' : ReportView.partsHtml(d2, ['header'], { noPeriod: true })) +
      ReportView.partsHtml(d2, ['studentLine']) +    /* 학생 정보 한 줄 — 제목 · 과제 기간 바로 아래 · 출결 · 집중도 위 (20261228b · 예전엔 맨 아래 카드) */
      updHtml(d2._upd) +
      sumHtml(r, d2) +
      '<div id="rwNotes"></div>' +
      '<div id="rwApp"></div>' +
      '<div id="rwCats"></div>' +                 /* 🎯 영역별 정답률 — 과제 요약 바로 아래 (과제 탭과 같은 카드 · 20261110h) */
      '<div id="rwSubs"></div>' +                 /* ✍️ 이번 주 풀이 흔적 — 그 칸이 화면에 들어올 때만 (sub-view.js · 20261110j) */
      (hasLessons ? ReportView.partsHtml(d2, ['lessons']) : learnHtml(w)) +
      cmtHtml(d2) +
      weekVideosHtml(w) +                         /* 이 수업 영상 — 선생님 한마디 바로 아래 (영상이 없으면 안내 한 줄 · 20261101o) */
      '<div id="rwNote"></div>' +                 /* 이번 수업 복습 노트 — 확정된 노트가 있을 때만 (20261031l) */
      (files ? '<div class="card tw-files rw-files"><h2 class="card-title">📦 이 수업 배부 자료</h2>' + files + '</div>' : '') +
      (latest ? otherFilesHtml(mon) : '') +
      (latest ? teacherNoticeHtml(noticeItems()) : weekNoticeHtml(mon)) +
      contactHtml();
  }

  /* 코멘트 (20261228k) — 학생별 코멘트(commentSrc 'student')는 바로 · 그 칸이 없는 예전 레포트는 숨겨 두고
     서버가 「반 공통 코멘트 글이 아님」이라고 하면 보임(hub_cmt_hide · 반 공통 글은 화면에서만 숨김 · 지우지 않음) */
  function cmtHtml(d) {
    var h = ReportView.partsHtml(d, ['comment']);
    if (!h || d.commentSrc === 'student') return h;
    return '<div id="rwCmt" hidden>' + h + '</div>';
  }
  function cmtCheck(code, r, idx) {
    var box = $('#rwCmt');
    if (!box || r.draft) { if (box) box.hidden = false; return; }
    Promise.resolve().then(function () { return rpc('hub_cmt_hide', { p_code: code, p_week: r.week_start }); }).then(function (hide) {
      if (RP.cur !== idx) return;
      var b = $('#rwCmt');
      if (b && hide !== true) b.hidden = false;
    }, function () { var b = $('#rwCmt'); if (b && RP.cur === idx) b.hidden = false; });
  }

  /* 문의 안내 (20261031w · migration-049) — 레포트 맨 아래 · 학생 · 학부모 · 미리보기 같다
     [문의하기] = 코치룸 설정의 「문의 연락처(카카오채널 링크)」 · 비어 있으면 버튼 없이 문구만 · 전화번호는 쓰지 않는다 */
  var CONTACT_TEXT = '수정하실 내용이나 궁금한 점은 카카오톡 채널 \'jh국어연구소\'로 언제든 편하게 문의해 주세요.';
  var CONTACT = { url: null, p: null };
  function contactHtml() {
    if (CONTACT.url === null && !CONTACT.p) {
      CONTACT.p = Promise.resolve().then(function () { return rpc('hub_contact', {}); }).then(function (u) {
        CONTACT.url = /^https:\/\/[^\s<>"]{4,300}$/.test(String(u || '')) ? String(u) : '';
      }, function () { CONTACT.url = ''; }).then(function () {
        Array.prototype.forEach.call(document.querySelectorAll('.rw-contact'), function (el) { el.outerHTML = contactHtml(); });
      });
    }
    var cline = global.Handout && WEEKLY && WEEKLY.contact ? global.Handout.contactLine(WEEKLY.contact) : '';   /* 20261227k */
    return '<div class="card rw-contact"><p class="rw-contact__t">' + (cline || esc(CONTACT_TEXT)) + '</p>' +
      (CONTACT.url ? '<a class="hub-btn rw-contact__btn" href="' + esc(CONTACT.url) + '" target="_blank" rel="noopener">문의하기</a>' : '') + '</div>';
  }

  /* ============================================================
     막혔을 때 보여 줄 화면
     ============================================================ */

  function stopScreen(root, kind) {
    var msg = {
      /* 코드가 없는 기기 — 아이디 · 비밀번호 로그인은 만들지 않는다 (20261110b) */
      nocode:   '<span class="hub-nocode">선생님께 받은 링크로 들어와 주세요</span>',
      notfound: '링크를 찾을 수 없습니다.<br>받으신 링크가 맞는지 확인해 주세요.',
      closed:   '더 이상 열 수 없는 링크입니다.<br>궁금한 점은 아래 문의처로 연락해 주세요.',
      network:  '불러오지 못했습니다.<br>인터넷 연결을 확인하고 새로고침해 주세요.'
    }[kind] || '불러오지 못했습니다.';
    root.innerHTML = '<div class="empty">' + msg + '</div>';
  }

  /* ============================================================
     개인 페이지 /me/
     ============================================================ */

  /* 앱 연결 통로(?app= · app-home-link.js · 20261216e) — 학생 코드는 이 창 메모리에만 · 주소는 #/보기 만(코드 없이) · 그 밖에는 MEM 이 비어 예전 그대로 */
  var MEM = '';
  function parseHash() {
    var h = decodeURIComponent(String(location.hash || '').replace(/^#/, ''));
    var parts = h.split('/');
    if (MEM) return { code: MEM, view: parts[1] || '', arg: parts[2] || '' };
    return { code: parts[0] || '', view: parts[1] || '', arg: parts[2] || '' };
  }

  /* ============================================================
     뒤로가기 (개인 페이지) — 탭 · 레포트 한 편 · 크게 보기 사진마다 기록
       주소: #코드(레포트) · #코드/reports(누적 추이) · #코드/report/주차 · #코드/app · #코드/photo(/날짜) · #코드/book · #코드/award/2026-10(루틴 우수자 · 077)
         · #코드/review(복습테스트 입력 카드 바로) · #코드/todo/날짜(복습테스트 입력 + 「필기 사진도 올려 주세요」) — 수업 끝 필기·복습 문자 링크 (migration-056)
       # 바로 뒤의 개인 링크 코드는 절대 바꾸지 않는다 (뒤에 /보기 만 붙였다 뗐다 한다)
       코치룸 미리보기(틀 안)에서는 기록하지 않는다 — 코치룸 뒤로가기를 흐트러뜨리지 않게
     ============================================================ */
  var nav = { on: false, code: '', ignore: 0, apply: null };
  function navHash(v, arg) {
    return '#' + (MEM ? '' : nav.code) + (v && v !== 'notice' && v !== 'week' ? '/' + v + (arg ? '/' + arg : '') : '');
  }
  function navPush(v, arg) {
    if (!nav.on) return;
    var hh = navHash(v, arg);
    if (location.hash === hh) return;
    history.pushState({ hub: { v: v, arg: arg || '' }, p: 1 }, '', hh);     /* p = 이 페이지 안에서 쌓은 기록 */
  }
  function lightboxOpen() { return document.querySelector('.ph-light'); }

  /* 알림톡 버튼은 /me/?c=코드 로 연다 (알림톡 변수 #{…} 와 # 주소가 겹쳐서). 열리면 #코드 주소로 바꾼다 */
  function fromQuery() {
    var m = /[?&]c=([A-Za-z0-9]{20,64})(?:&|$)/.exec(global.location.search || '');
    if (!m || PV) return;
    var aw = /[?&]a=(\d{4}-\d{2})(?:&|$)/.exec(global.location.search || '');     /* 루틴 우수자 알림톡 ?c=코드&a=2026-10 (077) */
    var mo = /[?&]m=(\d{4}-\d{2})(?:&|$)/.exec(global.location.search || '');      /* 실시간 레포트 알림톡 ?c=코드&m=2026-12 → 달력 탭 그 달 (20261210a) */
    /* N년 결산 (20261210c · migration-153) — ?c=코드&y=2026&src=kt|sms → 홈 맨 위 「2026 결산」 · src 는 신청 띠에만(kt 는 띠 없음) · 새로고침해도 이 탭에서는 그대로 */
    var yy = /[?&]y=(20\d{2})(?:&|$)/.exec(global.location.search || ''), sr = /[?&]src=(kt|sms)(?:&|$)/.exec(global.location.search || '');
    var dv = /[?&]v=deep(?:&|$)/.test(global.location.search || '');                /* 월간 알림톡 「📊 정밀 분석」 ?c=코드&v=deep (20261219k) */
    var dw = /[?&]w=(\d{4}-W\d{1,2})(?:&|$)/.exec(global.location.search || '');      /* 「새로운 소식」 주차 ?c=코드&v=deep&w=2026-W51 (20261219n) */
    var tv = /[?&]v=trial(?:&|$)/.test(global.location.search || '');                /* 체험 알림 「체험 레포트」 ?c=코드&v=trial (20261225i · migration-218) */
    /* 20261231c — 결산(?y=)은 다른 보기(v=deep · v=trial · a= · m=)가 없을 때만 · 이 탭 기억(hubYe)도 그때만 남김
       y= 없는 링크(정밀 분석 · 레포트 · 다른 학생)로 들어오면 기억을 지움 → 전에 연 결산에 끌려가지 않음 */
    if (yy && !(aw || mo || dv || tv)) { YE.y = +yy[1]; YE.src = sr ? sr[1] : ''; YE.code = m[1]; try { sessionStorage.setItem('hubYe', JSON.stringify({ y: YE.y, src: YE.src, c: m[1] })); } catch (e) { /* 저장 못 해도 이번 화면은 그대로 */ } }
    else { try { sessionStorage.removeItem('hubYe'); } catch (e) { /* 그대로 */ } }
    var to = m[1] + (aw ? '/award/' + aw[1] : mo ? '/run/' + mo[1] : dv ? '/deep' + (dw ? '/' + dw[1] : '') : tv ? '/trial' : '');
    try { history.replaceState(null, '', global.location.pathname + '#' + to); } catch (e) { global.location.hash = to; }
  }

  /* ---------- N년 결산 카드 (20261210c) — 앱 기록으로 YearSum.compute(코치룸 결산 알림톡과 같은 함수) · 홈 맨 위(hub-home topHtml) ----------
     신청 띠(「1월 마라톤으로 이어 달리기」) — src kt(알림톡)는 절대 없음 · sms(광고 문자)면 늘 · src 없이 열면 지금 수강 반이 없을 때만 · 신청 링크는 코치룸 설정(hub_yearend_info) */
  var YE = { y: 0, src: '', code: '', html: '', p: null, seen: false };
  /* 새로고침해도 결산 — 이 탭에서 ?y= 링크로 연 그 학생 · 주소가 #코드(홈)일 때 한 번만 (20261231c)
     #코드/deep · #코드/award … 처럼 다른 보기 주소면 지난 결산을 꺼내지 않음 */
  function yeKeep(code, view) {
    if (YE.y || PV || YE.seen) return;
    YE.seen = true;
    if (view == null) { try { view = parseHash().view; } catch (e) { view = ''; } }      /* 부르는 곳 순서와 상관없이 주소로 */
    if (view && view !== 'home') return;
    try { var k = JSON.parse(sessionStorage.getItem('hubYe') || 'null'); if (k && k.c === code && +k.y >= 2020) { YE.y = +k.y; YE.src = k.src === 'kt' || k.src === 'sms' ? k.src : ''; YE.code = code; } } catch (e) { /* 없음 */ }
  }
  function yearTop(code) {
    yeKeep(code);
    if (!YE.y || !global.YearSum || YE.code !== code) return '';
    if (!YE.p) {
      var t = realToday();                                                                 /* 20261230b — 끝난 반 완주 기록이어도 진짜 오늘 · 1년 기록 */
      YE.p = Promise.all([appDataYear(code).catch(function () { return null; }), YE.src === 'kt' ? null : rpc('hub_yearend_info', { p_code: code }).catch(function () { return null; })]).then(function (x) {
        var data = x[0] || {}, info = x[1];
        var sum = YearSum.compute(data, YE.y, t), band = YearSum.bannerOn(YE.src, YearSum.liveClass(data, t, MODE.got && !MODE.fail ? MODE.m : null), info) ? YearSum.bannerHtml(info, '1월') : '';
        YE.html = YearSum.cardHtml(sum, { band: band, noAb: document.body.classList.contains('hub-ye-only') });       /* 결산 링크는 강점 · 보완을 아래 「강점과 보완」 칸에서 크게 (20261215b) */
        var host = $('#panelHome'), home = host && (host.querySelector('.gm-home') || host), hero = host && host.querySelector('#yeHero');
        if (home && !host.querySelector('#yeCard')) { if (hero) hero.insertAdjacentHTML('afterend', YE.html); else home.insertAdjacentHTML('afterbegin', YE.html); }   /* 첫 장면 바로 아래 */
      });
    }
    return YE.html;
  }

  /* 결산 「달마다 풀이 흔적」 (20261215b) — 지금 반 토큰(APP.info.share_url) + 지난 반 토큰(hub_share_past · 최근 12개) → [{ m, name, url }] 달 순서
     달을 모르는 반(시즌 반)은 짧은 반 이름 · 같은 링크는 한 번 · https 만 · 토큰이 없는 달은 조용히 없음 */
  function yearLinks(st) {
    var out = [], seen = {};
    var add = function (m, name, url) {
      var u = safeUrl(url);
      if (!/^https:\/\//.test(u) || seen[u]) return;
      seen[u] = 1; out.push({ m: m || 0, name: name, url: u });
    };
    var a = APP.info, NS = global.NoteStats;
    if (a && a.linked && a.share_url) {
      var cm = PAST.m || (NS && NS.monthOf ? NS.monthOf(st.class_name || '') : 0) || 0;
      add(cm, cm ? cm + '월' : (nowM().trim() || '지금 반'), a.share_url);
    }
    (PAST.list || []).forEach(function (x) {
      if (!x || !x.url) return;
      var m = +x.m || (NS && NS.monthOf ? NS.monthOf(x.title || x.label || '') : 0) || 0;
      add(m, pastName(x, PAST.list), x.url);
    });
    return out.sort(function (p, q) { return (p.m || 99) - (q.m || 99); });
  }

  /* 결산 보기 (20261211e → 20261211f) — ?y= 결산 링크로 들어오면 지금 듣는 반이 있든 없든
     홈은 결산 카드 + 이름 카드(연속 없음) + 「지금까지의 기록은 아래 [달력] · [기록]」 안내만 · 주간 칸 · 연속 · n/5일 · ✕ · 바로가기 없음
     이름 카드 반 이름 — 지금 듣는 반(코치룸 현강 반 · 앱 반 이번 달 · 다음 달)이 있으면 그 이름 · 없으면 「2026 마라톤」
     '' = 평소 화면(y 없음) · 'wait' = 아직 반 정보 · 앱 기록 받는 중 · 그 밖 = 이름 카드에 쓸 반 이름 */
  function yearOnly(code, data, loading) {
    yeKeep(code);
    if (!YE.y || !global.YearSum || YE.code !== code || PV) return '';
    if (!MODE.got || loading) return 'wait';
    var hy = (MODE.classes || []).filter(function (c) { return c && c.kind !== 'online' && c.name; })[0];
    if (hy) return hy.name;
    return (data && YearSum.nowOrNextTitle ? YearSum.nowOrNextTitle(data, todayISO()) : '') || YE.y + ' 마라톤';
  }

  /* 결산 마지막 장면 문구 (20261218b) — 'now' 지금 수강 중(yearOnly 와 같은 기준: 코치룸 현강 반 · 앱 반 이번 달 · 다음 달)
     'gone' 그만둔 학생(반 정보 · 앱 반 목록을 다 받았는데 지금 반 없음) · '' 모름(반 정보 실패 · 아직 · 앱 기록 없음 → 중립 문구) */
  function yearNow(data) {
    if (!MODE.got || MODE.fail) return '';
    if ((MODE.classes || []).some(function (c) { return c && c.kind !== 'online' && c.name && !/체험/.test(String(c.name)); })) return 'now';
    if (!data || !Array.isArray(data.classes)) return '';
    try { if (YearSum.liveClass(data, todayISO(), MODE.m)) return 'now'; } catch (e) { /* 아래 */ }     /* 20261225h — 수강 중 한 곳(NoteStats.enrolled) */
    try { return YearSum.nowOrNextTitle(data, todayISO()) ? 'now' : 'gone'; } catch (e) { return ''; }
  }

  function bootMe(o) {
    END = null; END_HOOK = null;                                                            /* 끝난 반 완주 기록 — 코치룸 미리보기가 다른 학생으로 다시 열 때 앞 학생 기간이 남지 않게 (20261216c) */
    TRIAL = null; TRIAL_INFO = { code: '', v: null }; TRIAL_WANT = false; if (document.body) document.body.classList.remove('hub-trial');   /* 체험 (20261225h) — 미리보기가 다른 학생으로 다시 열 때 */
    if (o && /^[A-Za-z0-9]{20,64}$/.test(o.code || '') && !PV) MEM = o.code;   /* 앱 연결 통로만 — 주소에 남기지 않는다 */
    if (PV) { APP.p = null; RN.p = null; RN.list = []; }                  /* 코치룸 미리보기 — 열 때마다 과제 기록 · 고친 값을 새로 (20261031j) */
    fromQuery();
    var root = $('#hubRoot');
    var head = $('#hubHead');
    var tabs = $('#hubTabs');
    var h = parseHash();

    /* 학생 입구(/s/)에서 로그인해 둔 기기 — 주소에 코드가 없으면 남겨 둔 학생 링크로 (migration-024) */
    var EL = PV || MEM ? null : global.EntryLogin;
    /* 링크로 들어왔나(주소에 코드) · 이 기기에 기억한 것으로 들어왔나 (20261110b — 기억한 것이면 홈부터)
       개인 링크(?c= · #코드)로 한 번 들어오면 이 기기에 기억(EntryLogin.last) — 다음부터 /me 만 열어도 내 홈 */
    var linked = /^[A-Za-z0-9]{20,64}$/.test(h.code);
    var kept = !PV && !linked && EL ? (EL.get() || (EL.last ? EL.last() : '')) : '';
    if (kept) {
      try { history.replaceState(null, '', global.location.pathname + '#' + kept + (h.view ? '/' + h.view + (h.arg ? '/' + h.arg : '') : '/home')); } catch (e) { global.location.hash = kept + '/home'; }
      h = parseHash();
    }

    if (PV) { h = { code: 'preview', view: PV.view || '', arg: PV.arg || '' }; previewBand(); }
    else if (!/^[A-Za-z0-9]{20,64}$/.test(h.code)) { stopScreen(root, 'nocode'); return; }

    rpc('hub_get', { p_code: h.code }).then(function (d) {
      /* DAY 상세(hw-card.js) — 제출 사진은 그 학생 링크로만(미리보기는 없음) · 주간 점수는 본인 것만 (20261130b) */
      var SCP = d && d.ok ? rpc('hub_scores', { p_code: h.code }).catch(function () { return null; }) : Promise.resolve(null);
      if (global.HwCard && HwCard.setCtx) HwCard.setCtx({ code: PV ? '' : h.code, scoresP: SCP, rpc: PV ? null : rpc });   /* rpc — DAY 상세 「내가 남긴 한마디」(138 · 본인 링크만 · 20261203e) */
      if (PV) previewBand();          /* 공개 여부를 안 뒤 띠 글을 다시 */
      if (!d || !d.ok) {
        /* 남겨 둔 로그인이 더 이상 열리지 않으면(재발급 · 퇴원) 지우고 입구 안내 */
        if (EL && EL.get() === h.code) EL.clear();
        stopScreen(root, (d && d.reason) || 'notfound');
        return;
      }

      /* 학생 링크 · 학부모 링크 (migration-015). 015 전에는 role 이 없다 — 예전처럼 모두 입력 가능 */
      var canWrite = d.can_write !== false;
      /* 마라톤 앱 안(앱 모드 · app-mode.js · 20261127a) — 로그아웃 · 「이 기기에 기억」 · 나가기는 앱이 맡는다 (이 기기에 코드를 남기지 않는다) */
      var INAPP = !PV && !!(global.AppMode && global.AppMode.on);
      roleTag(d.role);
      if (EL && EL.get() === h.code && !INAPP) logoutButton(EL);
      /* 이 기기에 기억 — 홈 화면 앱 시작 주소(/s/?app=1) · /me 만 열어도 이 러닝노트로 (20261101k · 20261110b)
         개인 링크를 이 기기에서 처음 열면 「이 기기에 기억할까요?」 — 기본은 기억하지 않음 (가족 · 친구 휴대폰에 저절로 남지 않게 · 20261110k) */
      if (!PV && EL && EL.last && !INAPP) rememberAsk(EL, h.code, !!kept);
      /* 공유하기 (share.js · 20261110k) — 홈 프로필 카드 · 레포트 「주간 레포트」 줄 끝 · 미리보기에는 없음 */
      if (!PV && !INAPP && global.HubShare) HubShare.init({ code: h.code, role: d.role || '', base: '../assets/', data: function () { return global.HubHome && HubHome.shareData ? HubHome.shareData() : null; } });
      /* 맨 아래 「다른 학생으로 보기 · 이 기기에서 나가기」 — 이 기기에 기억한 코드를 지운다 */
      var exitBox = $('#hubExit');
      noteFlags();
      if (exitBox && !PV && EL && !INAPP) {
        exitBox.hidden = false;
        /* 스위치 exit (20261203b) — 학부모 링크는 숨김 · 학생 링크는 「이 기기에서 나가기」 한 줄(작은 글씨) · 기능은 그대로 */
        noteFlags().then(function (f) {
          if (!f || f.exit !== true) return;
          try {
            if (d.role && d.role !== 'student') { exitBox.hidden = true; return; }
            exitBox.classList.add('hub-exit--one');
            $('#hubOther').hidden = true;
            var dot = exitBox.querySelector('span'); if (dot) dot.hidden = true;
          } catch (e) { noteErr('ui_exit'); }
        });
        var forget = function () { try { EL.clear(); if (EL.last) EL.last(''); } catch (e) {} };
        $('#hubOther').onclick = function () { forget(); global.location.replace('../s/?out=1'); };
        $('#hubLeave').onclick = function () {
          forget();
          try { history.replaceState(null, '', global.location.pathname); } catch (e) {}
          head.hidden = true; tabs.hidden = true; exitBox.hidden = true;
          stopScreen(root, 'nocode');
        };
      }

      var st = d.student || {};
      /* 온라인 반만 듣는 학생 (20261114g · migration-112 hub_class_mode) — 모의고사 탭 숨김 · 레포트 탭은 주간 레포트가 있을 때만 · D-day · 수업 일정 숨김
         현강과 온라인을 둘 다 들으면 현강 기준(모든 탭) · 112 전이거나 못 읽으면 예전 그대로 */
      /* 20261118b — 현강 · 온라인 둘 다 다니면 맨 위 [🏫 현강] [💻 온라인] 고르기(기본 = 최근 활동 쪽 · 고른 것은 이 기기에 기억)
         미리보기(코치룸)도 같은 답(migration-120 staff_hub_class_mode — 예전에는 미리보기가 반 종류를 못 받아 늘 현강으로 보였다) */
      MODE = { online: false, classes: [], both: false, pick: '', got: false };
      var MKEY = 'mh.hub.mode.' + String(MEM && global.AppHome && AppHome.key ? AppHome.key(h.code) : h.code || '').slice(-8);   /* 앱 홈 상자 — 코드 조각도 남기지 않게 */
      function modeRecent(m) { var o = String(m.online_last || ''), c = String(m.hyun_last || ''); return o && (!c || o >= c) ? 'online' : 'class'; }
      function modeSaved() { if (PV) return MODE.mem || ''; try { var v = localStorage.getItem(MKEY); return v === 'online' || v === 'class' ? v : ''; } catch (e) { return ''; } }
      var yeView = false;                                                  /* 결산 링크 — 탭 줄 없이 홈만 (20261215a) */
      function drawModeBar() {
        var bar = $('#hubMode');
        if (!MODE.both || yeView) { if (bar) bar.hidden = true; return; }
        if (!bar) { bar = document.createElement('div'); bar.id = 'hubMode'; bar.className = 'hub-mode'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', '현강 · 온라인 고르기'); head.parentNode.insertBefore(bar, head.nextSibling); }
        bar.hidden = false;
        bar.innerHTML = '<button type="button" class="hub-mode__b' + (MODE.online ? '' : ' is-on') + '" aria-pressed="' + !MODE.online + '" data-hub-mode="class">🏫 현강</button>' +
          '<button type="button" class="hub-mode__b' + (MODE.online ? ' is-on' : '') + '" aria-pressed="' + MODE.online + '" data-hub-mode="online">💻 온라인</button>';
        bar.onclick = function (e) { var b = e.target.closest('[data-hub-mode]'); if (b) setMode(b.getAttribute('data-hub-mode'), true); };
        placeModeBar();
      }
      /* 20261202a — 홈 탭에서는 고르기 줄을 게임 카드 바로 아래(#gmModeSlot)로 · 다른 탭은 예전처럼 맨 위 */
      function placeModeBar() {
        var bar = $('#hubMode');
        if (!bar) return;
        var slot = document.body.classList.contains('hub-on-home') ? $('#gmModeSlot') : null;
        if (slot) { if (bar.parentNode !== slot) slot.appendChild(bar); }
        else if (bar.previousSibling !== head) head.parentNode.insertBefore(bar, head.nextSibling);
      }
      /* 지난 반 레포트 (20261204e · migration-142 hub_share_past) — 반마다 다른 앱 공유 레포트 · 그 학생 것만 · 142 전이면 조용히 없음 */
      if (!PAST.asked) { PAST.asked = true; PAST.p = Promise.resolve().then(function () { return rpc('hub_share_past', { p_code: h.code }); }).then(function (v) { PAST.list = v && Array.isArray(v.past) ? v.past : []; PAST.m = v && +v.m > 0 ? +v.m : null; PAST.name = v && typeof v.name === 'string' ? v.name : ''; PAST.cls = st.class_name || ''; paintPast(); }, function () { PAST.list = []; }); }
      function loadOnst() { Promise.resolve().then(function () { return rpc('hub_online_stats', { p_code: h.code }); }).then(function (v) { ONST = v && typeof v === 'object' && v.ym ? v : null; }, function () { ONST = null; }); }
      function setMode(x, save) {
        var on = x === 'online';
        if (save) { if (PV) MODE.mem = x; else try { localStorage.setItem(MKEY, x); } catch (e) { /* 그대로 */ } }
        if (on === MODE.online && MODE.pick) { drawModeBar(); return; }
        MODE.online = on; MODE.pick = x;
        syncRest();                                                    /* 온라인 화면이면 쉬는 날 규칙 끔 · 현강이면 반 기준 (20261229d) */
        drawModeBar();
        if (on) { loadOnst(); applyOnline(); } else if (MODE.applied) unapplyOnline();
      }
      /* 반 정보를 받으면(못 받아도) 결산 보기 판단 — 홈 다시 그림 (20261211e) */
      var modeGot = function () { var w = !MODE.got; MODE.got = true; if (w && YE.y && global.HubHome && HubHome.refresh) HubHome.refresh(); };
      MODE.p = rpc('hub_class_mode', { p_code: h.code }).then(function (m) {
        if (!m || !m.ok) { MODE.fail = true; modeGot(); return; }
        MODE.classes = m.classes || []; MODE.both = !!m.both;
        /* 20261215a — 현강 반이 하나도 없으면(온라인만 · 결산 전용 · 지금 듣는 반 없음) 온라인 화면 — 현강 탭(레포트 · 영상·필기 · 모의고사 · 이 수업 과제)은 숨김
           예전엔 반이 하나도 없으면(m.online = false) 현강 화면이 그대로 나왔다 · 현강 반이 있으면 그대로 */
        MODE.noHyun = !MODE.classes.some(function (c) { return c && c.kind !== 'online'; });
        syncRest();
        /* 20261216c — 지금 듣는 반이 하나도 없고 끝난(보관한) 현강 반만 있으면 그 반 「완주 기록」(결산 ?y= 화면은 그대로) */
        yeKeep(h.code);
        var yeOn = !!(YE.y && YE.code === h.code && !PV && global.YearSum);
        var end0 = !yeOn && global.EndedClass ? EndedClass.pick(m, realToday()) : null;
        if (end0) { END = end0; MODE.end = end0; APP_END_REDRAW = true; }
        /* 미수강 (20261225g) — 앱 기록을 먼저 받아 뒀으면 지금 판단 · 아니면 앱 기록이 올 때(appData) */
        MODE.m = m; MODE.yeOn = yeOn; MODE.code = h.code; END_HOOK = endRedraw;
        if (APP_RAW.code === h.code && appEndCheck(h.code, APP_RAW.v)) APP_END_REDRAW = true;     /* 체험은 끝난 현강 반보다 먼저 봄 (20261225h) */
        Promise.resolve().then(modeGot);
        /* 서버가 미리 계산해 둔 요약(migration-119 hub_online_stats · 본인 것만 · 앱 기준만) — 홈 카드 인증 일 · 연속은 이 값 (없으면 기록으로 계산) */
        setMode(MODE.both ? (modeSaved() || modeRecent(m)) : (m.online || MODE.noHyun ? 'online' : 'class'), false);
        if (APP_END_REDRAW) { APP_END_REDRAW = false; endRedraw(); }
      }, function () { MODE.fail = true; modeGot(); });
      var APP_END_REDRAW = false;
      /* 🔎 체험 홈 · 체험 레포트 (20261225h · trial-view.js) — 홈 탭은 #panelTrialHome · 체험 레포트 탭은 #panelTrial · 그 밖 탭은 숨김(trial.css body.hub-trial)
         숫자는 앱 기록(APP_RAW)으로 · 또래 비교 · 정규반 링크는 hub_trial(217) — 못 받으면 그 칸만 빠짐 · 화면을 못 그리면 예전 화면으로 */
      function trialPaint(which) {
        var el = $(which === 'report' ? '#panelTrial' : '#panelTrialHome');
        if (!el || !TRIAL || !global.TrialView || !TrialView.mount) return;
        var ok = TrialView.mount(el, which, {
          T: TRIAL, today: realToday(), data: APP_RAW.code === h.code ? APP_RAW.v : null, role: d.role || '', name: st.name || '', code: h.code, rpc: rpc,
          info: TRIAL_INFO.code === h.code ? TRIAL_INFO.v : null, base: '../assets/chars/',
          go: function (v) { var w = v === 'report' ? 'trial' : 'home'; select(w); navPush(w); window.scrollTo(0, 0); } });
        if (!ok) trialOff();
      }
      function trialOff() {
        TRIAL = null; document.body.classList.remove('hub-trial');
        var tt = $('#tabTrial'); if (tt) tt.hidden = true;
        layoutTabs(); select('home');
      }
      function trialApply() {
        document.body.classList.add('hub-trial');
        var tt = $('#tabTrial'); if (tt) tt.hidden = false;
        layoutTabs();
        var meta = $('#hubMeta'); if (meta) meta.textContent = [TRIAL.title, st.school, st.grade].filter(Boolean).join(' · ');
        if (TRIAL_INFO.code !== h.code) {
          var mine = TRIAL_INFO = { code: h.code, v: null };
          Promise.resolve().then(function () { return rpc('hub_trial', { p_code: h.code }); }).then(function (v) {
            if (TRIAL_INFO !== mine || !TRIAL) return;
            mine.v = v && v.ok ? v : null;
            if (!mine.v) return;
            var a = $('#panelTrialHome'), b = $('#panelTrial');
            if (a && !a.hidden) trialPaint('home');
            if (b && !b.hidden) trialPaint('report');
          }, function () { /* 그 칸만 빠짐 */ });
        }
        select(TRIAL_WANT ? 'trial' : 'home');
        /* 알림 링크(?c=코드&v=trial · #코드/trial) — 체험인지 알기 전에 홈 주소가 쌓였으면 주소도 체험 레포트로 (새로고침해도 그 탭 · 20261225i) */
        if (TRIAL_WANT && nav.on && !/\/trial$/.test(location.hash)) { try { history.replaceState({ hub: { v: 'trial', arg: '' } }, '', navHash('trial')); } catch (e) { /* 그대로 */ } }
      }
      /* 끝난 반 — 홈을 그 기간 기록 · 그 기간 「오늘」로 다시 그림(처음 그린 홈은 반 정보를 받기 전 값) · 열려 있는 탭도 */
      function endRedraw() {
        if (TRIAL) { trialApply(); return; }                                    /* 체험 (20261225h) */
        var meta = $('#hubMeta'); if (meta && END) meta.textContent = [END.line, st.school, st.grade].filter(Boolean).join(' · ');
        if (homeOn && homeDrawn) drawHome();
        if ($('#panelRun') && !$('#panelRun').hidden) openRun();
        if ($('#panelApp') && !$('#panelApp').hidden) { appLoaded = null; openApp(); }
        if ($('#panelBest') && !$('#panelBest').hidden) openBest();
      }
      $('#hubName').textContent = (st.name || '') + ' 학생의 러닝노트';
      $('#hubMeta').textContent = [st.class_name, st.school, st.grade].filter(Boolean).join(' · ');
      renderDday(d.exam, (st.name || '') + ' 학생');
      head.hidden = false;
      tabs.hidden = false;
      setTitle(global.BRAND ? BRAND.noteTitle : '마라톤국어 러닝노트');

      /* 탭 네 개 — 레포트 · 수업 영상 · 과제 상세 · 내 필기 (교재비는 청구서가 있을 때만 · 20261029i)
         예전 「이번 주」 · 「내 레포트」는 「레포트」 하나로 합쳤다 */
      root.innerHTML =
        '<section class="hub-panel" id="panelHome" role="tabpanel" hidden></section>' +
        '<section class="hub-panel" id="panelTrialHome" role="tabpanel" hidden></section>' +      /* 🔎 체험 홈 (20261225h) */
        '<section class="hub-panel" id="panelTrial" role="tabpanel" hidden></section>' +          /* 🔎 체험 레포트 (20261225h) */
        '<section class="hub-panel" id="panelRun" role="tabpanel" hidden></section>' +
        /* 20261204i — 온라인 배지 탭: 위 레벨 카드 · 배지 · 완주증(hub-home.js paintSide) · 아래 우수 수행(online-best.js) */
        '<section class="hub-panel" id="panelBest" role="tabpanel" hidden><div id="hubBadgeTop"></div><div id="hubBestBody"></div><div id="hubBestInfo"></div></section>' +
        '<section class="hub-panel" id="panelAna" role="tabpanel" hidden></section>' +
        '<section class="hub-panel" id="panelReport" role="tabpanel"></section>' +
        '<section class="hub-panel" id="panelAward" hidden></section>' +
        '<section class="hub-panel" id="panelVideo" role="tabpanel" hidden></section>' +
        '<section class="hub-panel" id="panelApp" role="tabpanel" hidden></section>' +
        '<section class="hub-panel" id="panelBook" role="tabpanel" hidden></section>' +
        '<section class="hub-panel" id="panelPhoto" role="tabpanel" hidden></section>' +
        '<section class="hub-panel" id="panelMogo" role="tabpanel" hidden></section>' +
        /* 20261217g — 내 정보 위: 현강 홈에서 옮긴 프로필 · 배지 · 완주증 · 학습 분석 · 능력치(hub-home.js paintSide) · 아래: 계정 정보(MeInfo) */
        '<section class="hub-panel" id="panelInfo" role="tabpanel" hidden><div id="hubInfoTop"></div><div id="hubInfoBest"></div><div id="hubInfoBody"></div></section>';   /* hubInfoBest — 현강 🏅 우수 수행 (20261227l) */
      /* 홈 화면 앱 띠 — 휴대폰 · 앱으로 연 게 아닐 때 · [다음에] 7일 · 세 번이면 그만 (a2hs.js · 20261101k) */
      if (!PV && !INAPP && global.A2HS) { A2HS.band(bottomHost(), 'hub'); keepMerge(); }   /* 20261202a — 맨 위가 아니라 맨 아래 · 20261231f 기억하기 줄은 이 칸 안으로 */

      WEEKLY = d.weekly || null;
      syncRest();                                                      /* 현강 반 수업일을 알게 되면 (20261229d) */
      APP.info = d.app || null;
      HUBD = d;

      /* 레포트 — 새 레포트 알림 빨간 점은 탭을 눌러 볼 때까지 */
      var reports = d.reports || [];
      renderReportList(h.code, reports, d.draft || null);
      if (RP.later) { var trendLater = RP.later; RP.later = function () { trendLater(); loadBadges(h.code); }; }   /* 앱 상자 — 레포트 탭 열 때 (20261217d) */
      else loadBadges(h.code);
      if (reports.length) $('#tabReport').classList.add('has-new');

      /* 탭 다섯 개는 모든 학생에게 — [레포트][수업 영상][과제 상세][내 필기][모의고사] (20261109c)
         휴대폰에서 한 줄에 안 들어가면 옆으로 밀어 본다 (hub.css .hub-tabs) */
      var tabVideo = $('#tabVideo');
      if (tabVideo) tabVideo.hidden = false;
      /* 모의고사 (mogo-view.js · migration-089 hub_mogo) — 코치룸 저장본만 · 그 학생 링크로만 · 완성된 레포트만
         기록이 없으면 「아직 받은 모의고사 레포트가 없어요」 · 못 읽으면 「모의고사 기록을 불러오지 못했어요」 · 주간 레포트 아래 「📝 모의고사 기록」 */
      var tabMogo = $('#tabMogo');
      if (tabMogo) tabMogo.hidden = true;                                           /* 20261231f — 모의고사 탭 없앰 · 기록은 그대로 받아 성장 기록 · 레포트 탭에서 */
      if (global.MogoView && tabMogo) {
        rpc('hub_mogo', { p_code: h.code }).then(function (v) {
          MOGO = v || { reports: [] };
          if (MODE.online && tabMogo) { tabMogo.hidden = true; layoutTabs(); }        /* 온라인 — 모의고사 탭 숨김 (20261118b) */
          drawMogoWeek();
          if ($('#panelMogo') && !$('#panelMogo').hidden) { $('#panelMogo').innerHTML = MogoView.panelHtml(MOGO); NewMarks.seen('mogo'); } else NewMarks.paint();
        }, function () {
          MOGO = { failed: true };
          if ($('#panelMogo') && !$('#panelMogo').hidden) $('#panelMogo').innerHTML = MogoView.failHtml();
        });
      }
      var videoOpened = false;
      function openVideos() {
        if (videoOpened) return;
        videoOpened = true;
        renderVideos($('#panelVideo'));
      }

      /* 복습테스트 (migration-013) — 수업일 당일 레포트 탭 맨 위 기록 카드, 누적 추이 화면 점수 그래프.
         기록 카드와 최근 내 기록은 입력할 수 있는 링크(학생 링크)에서만 */
      if (global.ReviewCard) {
        ReviewCard.history($('#reviewHist'), d.review || [], []);
        if (canWrite) {
          ReviewCard.bind($('#reviewCard'));
          ReviewCard.mount($('#reviewCard'), h.code, function (rv) {
            ReviewCard.history($('#reviewHist'), d.review || [], rv ? rv.recent : []);
            /* 제출 기간이고 아직 안 냈으면 큰 [복습테스트 입력하기] → 누르면 입력 카드. 냈으면 「제출함」 카드 그대로 */
            var btn = $('#twRvBtn'), card = $('#reviewCard');
            if (!btn || !card) return;
            /* 시험 여러 개 (migration-025) — 하나라도 냈으면 카드를 그대로 (남은 시험도 거기서 낸다) */
            var open = !!(rv && ((rv.tests && rv.tests.length) || rv.test));
            if (!open) { btn.hidden = true; card.hidden = true; return; }
            var anySub = !!rv.submission || (rv.tests || []).some(function (t) { return t.submission; });
            /* 선생님이 미응시로 둔 시험만 남았으면 입력하라고 띄우지 않는다 (migration-028) */
            var left = rv.tests ? ReviewCard.pendingOf(rv).length : (rv.submission ? 0 : 1);
            if (anySub) { btn.hidden = true; card.hidden = false; }
            else if (!left) { btn.hidden = true; card.hidden = true; }
            else if (card.hidden) btn.hidden = false;
            rvLast = { left: left, any: anySub };
            rvShow();
          });
        }
      }

      /* 문자 링크 #코드/review · #코드/todo/날짜 — 남은 복습테스트가 있으면 입력 카드를 바로 연다 (한 번만) */
      var rvLast = null, rvWant = null;
      function rvShow() {
        if (!rvWant || !rvLast) return;
        var btn = $('#twRvBtn'), card = $('#reviewCard'), top = $('#rvTop');
        if (!btn || !card || !top) return;
        if (rvLast.left || rvLast.any) { btn.hidden = true; card.hidden = false; }
        var old = $('#twTodo'); if (old) old.remove();
        if (rvWant.photo) top.insertAdjacentHTML('afterbegin', '<div class="tw-todo" id="twTodo"><span>📷 오늘 필기 사진도 올려 주세요</span>' +
          '<button type="button" class="tw-todo__btn" data-photo-go="' + esc(rvWant.photo) + '">필기 올리기</button></div>');
        var go = (rvLast.left || rvLast.any) ? card : top;
        if (go.scrollIntoView) go.scrollIntoView({ block: 'start' });
        rvWant = null;
      }

      /* 과제 상세 (예전 「앱 과제」) — 처음 열 때 불러온다 */
      var appLoaded = null;
      function openApp() {
        if (MODE.online && global.OnlineRun) { if (appLoaded === 'online') return; appLoaded = 'online'; openRecord(); return; }
        var b = appBaseDate(d.reports || []);
        if (appLoaded === b) return;
        appLoaded = b;
        renderApp(h.code, d.app || {}, d.reports || [], b, { parent: !!(d.role && d.role !== 'student') });
      }

      /* ---------- 온라인 마라톤 (20261117b · online-run.js) — 완주 달력 · 기록 · 홈 카드 ----------
         이미 받아 둔 앱 기록만 · 앱 기준 구간만(골든패스 · 사정 인정은 코치룸 「허브 기준」에만 · 학생 · 학부모 화면에는 없음) */
      var RUN = { ym: '', open: '', want: false };
      function runOf(data, ym) {
        /* 반 환급 기준(허브 · 서버 요약 th · 없으면 70) — 앱 반 정보가 없을 때 기본 구간 (20261118c · 학생 · 학부모 화면엔 「기본」 표시 없음) */
        if (END) return OnlineRun.compute(data || {}, ym || OnlineRun.ymOf(END.to), { today: todayISO(), range: { from: END.from, to: END.to } });   /* 끝난 반 — 그 기간만 · 서버 요약 안 씀 (20261216c) */
        var r = OnlineRun.compute(data || {}, ym || curYmOf(data), { today: todayISO(), th: ONST && ONST.th != null ? ONST.th : null, extra: (ONST && ONST.extra) || [] });   /* 반 달력 주말 숙제 날 (20261118d) */
        /* 요약표 값이 오늘 · 같은 달이면 그대로 읽는다(서버 · 코치룸과 같은 숫자 · 20261118a) */
        if (ONST && ONST.ym === r.ym && ONST.day === todayISO()) { if (ONST.ok != null) r.okN = +ONST.ok || 0; r.fromStats = true; }   /* 연속은 읽지 않음 — 요약표 연속은 반 넘어 이어 센 값(146) · 여기 r.streak 는 「이번 달 연속」 (20261206a) */
        return r;
      }
      /* 앱 모드 홈 「이번 달 완주 달력」 미리보기 (app-mode.js · 20261127a) — 완주 달력 탭과 같은 달력 · 온라인 반만 (아니면 빈 글) */
      if (INAPP) global.AppMode.runPreview = function () {
        return appData(h.code).then(function (data) {
          if (!data || !MODE.online || !global.OnlineRun) return '';
          var ms = END && global.EndedClass ? EndedClass.months(END) : OnlineRun.months(data, todayISO());
          return OnlineRun.calHtml(runOf(data, ms[0]), { months: ms, staff: false, hideStale: FLAGS.stale === true, data: data });
        }, function () { return ''; });
      };
      /* 불러오기 실패(시간 초과 · 서버 · 네트워크) — 「잠시 후 다시 시도해 주세요 [다시 시도]」 · 연결이 안 된 학생은 예전 안내 (앱에서 새로 받기는 직원 화면에만) */
      function noData(host, again) {
        if (APP.fail) {
          host.innerHTML = '<div class="empty errko" role="alert"><p>잠시 후 다시 시도해 주세요</p><button type="button" class="btn-ghost" data-orn-retry>다시 시도</button></div>';
          var b = host.querySelector('[data-orn-retry]');
          if (b) b.onclick = function (e) { e.stopPropagation(); APP.p = null; APP.fail = false; host.innerHTML = ''; again(); };
          return;
        }
        host.innerHTML = emptyHtml(emptyKind(null));   /* 20261217a — 연결 없음 · 불러오는 중 나눔 */
      }
      /* 20261120d — 지문 제목 누르면 전체(한 줄 말줄임 풀기) · [다시 받기](직원 미리보기만 · 코치룸이 그 학생만 앱에서 새로 받음 → 다시 그림) */
      function ornTap(e, again) {
        var t = e.target.closest && e.target.closest('[data-orn-t]');
        if (t) { var on = !t.classList.contains('is-full'); t.classList.toggle('is-full', on); t.setAttribute('aria-expanded', on ? 'true' : 'false'); return true; }
        var rb = e.target.closest && e.target.closest('[data-orn-refetch]');
        if (!rb) return false;
        if (!PV || !PV.refetch || rb.disabled) return true;
        rb.disabled = true; rb.textContent = '받는 중…';
        Promise.resolve(PV.refetch()).then(function (res) {
          if (res && res.ok) { APP.p = null; again(); return; }
          rb.disabled = false; rb.textContent = '다시 받기';
          var m = document.createElement('span'); m.className = 'orn-stale__m'; m.setAttribute('role', 'status'); m.textContent = ' ' + ((res && res.message) || '지금은 받지 못했어요 · 잠시 후 다시');
          if (rb.parentNode && !rb.parentNode.querySelector('.orn-stale__m')) rb.parentNode.appendChild(m);
        }, function () { rb.disabled = false; rb.textContent = '다시 받기'; });
        return true;
      }
      /* 🏅 우수 수행 (20261118b · online-best.js · migration-120 hub_best) — 열 때마다 새로 */
      function openBest() {
        if (global.HubHome && HubHome.seenBadge) HubHome.seenBadge();      /* 배지 탭 빨간 점 끄기 (20261204i) */
        bestInto($('#hubBestBody') || $('#panelBest'), openBest);
        openInfo();                                                                 /* 20261231f — 온라인 내 정보는 배지 탭 맨 아래 */
      }
      /* 20261227l — 현강: 「내 정보」 탭 프로필 · 배지 아래에 🏅 우수 수행(같은 부품 · 같은 서버 hub_best · 탭은 늘리지 않음) · 1분 안에 다시 열면 그대로 */
      var infoBestAt = 0;
      function openInfoBest() {
        var host = $('#hubInfoBest');
        if (!host) return;
        if (MODE.online || END || TRIAL || !global.OnlineBest) { host.innerHTML = ''; return; }
        if (host.innerHTML && Date.now() - infoBestAt < 60000) return;
        infoBestAt = Date.now();
        bestInto(host, function () { infoBestAt = 0; openInfoBest(); }, true);
      }
      function bestInto(host, again, hy) {
        if (!host || !global.OnlineBest) return;
        host.innerHTML = OnlineBest.html(undefined);
        Promise.all([Promise.resolve().then(function () { return rpc('hub_best', { p_code: h.code }); }).then(function (v) { return v && typeof v === 'object' ? v : { __fail: true }; }, function () { return { __fail: true }; }),
                     appData(h.code),
                     /* 내 수상 기록 (20261218j · migration-173 hub_king_mine · 코치룸에서 승인된 것만) — 173 전이면 null */
                     Promise.resolve().then(function () { return rpc('hub_king_mine', { p_code: h.code }); }).then(function (v) { return Array.isArray(v) ? v : null; }, function () { return null; })]).then(function (x) {
          host.innerHTML = (hy ? '<h2 class="ob-hy-h">🏅 우수 수행</h2>' : '') + OnlineBest.html(x[0], x[1], { today: todayISO(), preview: !!PV, ended: !!END, kings: x[2] });
          /* 사진 — 함수 online-best(앱 서명 주소 · 20261120d) · 미리보기는 코치룸이 직원 권한으로 · 직원(미리보기)에만 「앱 사진 연결 준비 중」 */
          OnlineBest.mountPhotos(host, PV ? '' : h.code, PV ? { staff: true, staffFiles: PV.bestFiles, subFetch: PV.bestSubs } : {});   /* 20261201a — 먼저 sub-view 작은 미리보기(DAY 상세와 같은 길) */
          host.onclick = function (e) {
            var t = e.target.closest && e.target.closest('[data-ob-t]');
            if (t) { var on = !t.classList.contains('is-full'); t.classList.toggle('is-full', on); t.setAttribute('aria-expanded', on ? 'true' : 'false'); return; }
            if (e.target.closest && e.target.closest('[data-ob-retry]')) again();
          };
        });
      }
      function openRun() {
        var host = $('#panelRun');
        if (!host || !global.OnlineRun) return;
        if (!host.innerHTML) host.innerHTML = appWaitHtml();
        Promise.all([appData(h.code), noteFlags()]).then(function (x) { return x[0]; }).then(function (data) {
          if (!data) { noData(host, openRun); return; }
          var ms = END && global.EndedClass ? EndedClass.months(END) : OnlineRun.months(data, todayISO());   /* 끝난 반 — 그 기간 달만 (20261216c) */
          if (!RUN.ym || ms.indexOf(RUN.ym) < 0) { var cy = END ? '' : curYmOf(data); RUN.ym = cy && ms.indexOf(cy) >= 0 ? cy : ms[0]; }   /* 20270101a — 처음 여는 달 = 지금 반의 달(끝난 반은 그 반 달 · 홈 바로가기와 같은 값) */
          var rr = runOf(data, RUN.ym);
          /* 20261204i — 홈에서 옮겨 온 「🏁 n월 완주 현황」(구간 · 오늘의 지문 · 연속) 카드를 달력 위에 (이번 달 · 학부모는 한눈에 요약) */
          var top = '';
          try { top = END ? '' : OnlineRun.cardHtml(runOf(data), { parent: d.role !== 'student', base: '../assets/chars/', noSegs: true }); } catch (e) { top = ''; }   /* 구간은 달력 위 하나만 (20261205a) */
          /* 스위치 stale (20261203b) — 학생 · 학부모 화면은 「기록 다시 받는 중」 글자 없이 날짜와 「제출 · 미제출」만 · 직원 미리보기는 그대로 [다시 받기] */
          /* 20261210a — 맨 위 「📊 N월 과제 요약」(홈에서 옮김 · 제목 양옆 ◀ ▶ 가 달 넘기기 하나) → 날짜 칸 달력 → 구간 막대 → 완주 현황 → 지문 목록 */
          var head = ''; try { head = monthSumHtml(data, RUN.ym, ms); } catch (e) { head = ''; }
          var mcs = global.MedalCal && OnlineRun.medalCells ? OnlineRun.medalCells(rr) : null;      /* 20261231f — 메달 달력(현강 과제 탭과 같은 달력) */
          var grid = mcs ? MedalCal.html({ id: 'mcOn', ym: RUN.ym, cells: mcs, line: function (date) { return mcLineHtml(data, mcs, date); } }) : '';
          host.innerHTML = asofHtml() + OnlineRun.calHtml(rr, { head: head, mid: top, months: ms, open: RUN.open, staff: !!PV, hideStale: !PV && FLAGS.stale === true, data: data, more: appMoreHtml(APP.info, true), grid: grid });   /* 직원(미리보기)만 [다시 받기] (20261120d) · 날짜 → 하루 활동(20261121a) · DAY 상세 안 「앱에서 자세히 보기 ↗」(20261201a) */
          if (head) { ringGrad(); animateRings(host); }   /* 월 요약 원형 색 · 움직임(홈과 같게) */
          host.onclick = function (e) {
            var rw = e.target.closest && e.target.closest('[data-orn-row]');
            if (rw && OnlineRun.rowTap) { OnlineRun.rowTap(rw, rr, data); return; }
            if (ornTap(e, openRun)) return;
            var dd = e.target.closest && e.target.closest('[data-orn-day]'), mm = e.target.closest && e.target.closest('[data-orn-m]');
            if (dd) { RUN.open = RUN.open === dd.getAttribute('data-orn-day') ? '' : dd.getAttribute('data-orn-day'); openRun(); }
            else if (mm && mm.getAttribute('data-orn-m')) { RUN.ym = mm.getAttribute('data-orn-m'); RUN.open = ''; openRun(); }
          };
        });
      }
      function onFirstDay(data) {
        if (END) return END.from;
        var ms = OnlineRun.months(data, todayISO());
        return ms.length ? ms[ms.length - 1] + '-01' : '';
      }
      function openRecord() {
        var host = $('#panelApp');
        host.innerHTML = appWaitHtml();
        host.onclick = null;
        Promise.all([appData(h.code), SCP]).then(function (x) {
          var data = x[0];
          if (!data) { noData(host, openRecord); return; }
          /* 20261231f 3단계 — 진행 중(이번 주 「완주」 도장) → 이번 달 활동 한눈에 → 날짜별 과제(하루 한 장 DAY 카드) → 나머지(기록 · 파트별 · 성장 · 피드백)
             맨 위 풀이 흔적 카드 · 기간별 기록 칸은 뺌(달력은 달력 탭) · 숫자는 그대로(같은 부품) */
          var rr = runOf(data), E = endSum(data);
          host.innerHTML = asofHtml() + emptyHtml(emptyKind(data)) + (END ? '' : weekStampHtml(data, function () { return rr; }, true)) +
            monthSumsHtml(data, E && E.months && E.months.length ? E.months : [rr.ym], rr.today) + dayCardsHtml(data, onFirstDay(data)) +
            OnlineRun.recordHtml(data, rr, { scores: Array.isArray(x[1]) ? x[1] : [], parent: d.role !== 'student', staff: !!PV, ended: E, noMonth: true });
          dcFocus();
          host.onclick = function (e) { if (ornTap(e, openRecord)) return; };
        });
      }

      /* 내 필기 (예전 「필기 노트」) — date 가 있으면 그 수업일 칸으로 */
      var photoOpened = false;
      function openPhoto(date) {
        if (!global.Photos) return;
        var host = $('#panelPhoto');
        if (photoOpened) { if (date && host.phFocus) host.phFocus(date); return; }
        photoOpened = true;
        Photos.renderTab(host, h.code, { readOnly: !canWrite, focus: date || '' });
      }

      /* 내 정보 — 학생 링크(/s/ 로그인)에서만 (학부모 링크 · 반 공용 링크 · 코치룸 미리보기에는 없다 · 20261031c) */
      var tabInfo = $('#tabInfo');
      var infoOn = !PV && d.role === 'student' && !!global.MeInfo;
      /* 20261217g — 현강 화면(인강 첫 화면이 아닐 때)은 학부모 · 미리보기도 내 정보 탭(위 프로필 · 배지 · 분석만 · 계정 정보는 학생만) */
      var infoTab = function () { return infoOn || !!(global.HubHome && global.Game); };
      if (tabInfo) tabInfo.hidden = !infoTab();
      var infoOpened = false, infoBox = null;
      /* 20261231f — 내 정보(계정 · 학교 · 사진)는 한 상자만 그려 지금 화면 배지 탭 맨 아래로 옮김(현강 #hubInfoBody · 온라인 #hubBestInfo) */
      /* 20261231f 5단계 — 배지 탭 맨 아래 한 줄 「내 정보 고치기 ›」 · 누르면 입력 칸이 펼쳐짐(같은 상자 · MeInfo 그대로) */
      function openInfo() {
        if (!infoOn) return;
        var ib = (MODE.online ? $('#hubBestInfo') : $('#hubInfoBody')) || $('#panelInfo');
        if (infoBox && infoBox.parentNode !== ib) ib.appendChild(infoBox);
        if (infoOpened) return;
        infoOpened = true;
        infoBox = document.createElement('details');
        infoBox.className = 'me-edit';
        infoBox.id = 'hubMeEdit';
        infoBox.innerHTML = '<summary class="me-edit__s">내 정보 고치기 <span aria-hidden="true">›</span></summary><div id="hubMeInfo"></div>';
        ib.appendChild(infoBox);
        ib = infoBox.querySelector('#hubMeInfo');
        MeInfo.render(ib, h.code, rpc);
        /* 「홈 화면에 추가하는 법」 — 언제든 (20261101k) */
        if (global.A2HS && !INAPP && !ib.querySelector('[data-a2hs-how]')) {
          var hw = document.createElement('div');
          hw.className = 'card a2hs-how';
          hw.innerHTML = '<button type="button" class="a2hs-how__btn" data-a2hs-how>📱 홈 화면에 추가하는 법</button><p class="hub-muted">홈 화면에 추가해 두면 링크를 찾지 않고 앱처럼 바로 열려요.</p>';
          ib.appendChild(hw);
        }
      }

      /* 온라인 반만 — 탭 · 머리 정리 (20261114g) */
      /* 온라인 마라톤 탭 (20261118b) — [홈][완주 달력][기록][우수 수행] · 수업 레포트 · 영상 · 필기 · 모의고사 · D-day 는 숨김(지우지 않음 · [현강]을 고르면 다시) */
      var HIDE_ON = ['#tabReport', '#tabVideo', '#tabPhoto', '#tabMogo'];
      function applyOnline() {
        MODE.applied = true;
        var ibx = $('#hubInfoBest'); if (ibx) ibx.innerHTML = '';   /* 현강 내 정보 탭의 우수 수행 (20261227l) */
        HIDE_ON.forEach(function (s) { var t = $(s); if (t) t.hidden = true; });
        var dd = $('#hubDday'); if (dd) dd.hidden = true;
        /* 지금 반의 줄(NoteStats.className — 반 목록 첫 칸은 이름순이라 지난 반일 수 있다 · 20261205a) */
        var curN = global.NoteStats ? NoteStats.className(st, MODE, todayISO()) : '';
        var onL = MODE.classes.filter(function (c) { return c.kind === 'online'; });
        var line = (onL.filter(function (c) { return curN && c.name === curN; })[0] || {}).line || onL.map(function (c) { return c.line; }).filter(Boolean)[0];
        if (END) line = END.line;                                                      /* 끝난 반 — 그 반 이름 줄 (20261216c) */
        if (line) $('#hubMeta').textContent = [line, st.school, st.grade].filter(Boolean).join(' · ');
        if (global.OnlineRun) {
          /* 20261204i — 아래 탭 다섯: 홈 · 달력 · 기록 · 분석 · 배지 (내 정보는 홈 맨 아래 작은 줄로 · 지우지 않음)
             20261231f — 탭 넷: 홈 · 과제 · 달력 · 배지 (기록 → 과제 · 분석 탭 없앰 → 성장 기록 · 내 정보는 배지 탭 맨 아래) */
          var lite = !!(global.HubHome && global.Game);
          document.body.classList.toggle('hub-lite', lite);
          var tRun = $('#tabRun'); if (tRun) { tRun.hidden = false; tRun.textContent = lite ? '달력' : '완주 달력'; tRun.setAttribute('data-i', lite ? '📅' : '🗓️'); }
          var tApp = $('#tabApp'); if (tApp) { tApp.textContent = '과제'; tApp.setAttribute('data-i', '✅'); }
          var tAna = $('#tabAna'); if (tAna) tAna.hidden = true;
          var tBest = $('#tabBest'); if (tBest) { tBest.hidden = !(lite || global.OnlineBest); tBest.textContent = lite ? '배지' : '우수 수행'; tBest.setAttribute('data-i', '🏅'); }
          if (tabInfo && lite) tabInfo.hidden = true;
          appLoaded = null;
          if ($('#panelApp') && !$('#panelApp').hidden) openApp();
        }
        afterMode();
      }
      function unapplyOnline() {
        MODE.applied = false;
        var tr = $('#tabReport'); if (tr) tr.hidden = false;
        if (tabVideo) tabVideo.hidden = false;
        if (tabMogo) tabMogo.hidden = true;                                         /* 20261231f — 모의고사 탭 없음 */
        ['#tabRun', '#tabBest', '#tabAna'].forEach(function (s) { var t = $(s); if (t) t.hidden = true; });
        document.body.classList.remove('hub-lite');
        if (tabInfo) tabInfo.hidden = !infoTab();
        var tApp = $('#tabApp'); if (tApp) { tApp.textContent = '과제'; tApp.setAttribute('data-i', '✅'); }
        $('#hubMeta').textContent = [st.class_name, st.school, st.grade].filter(Boolean).join(' · ');
        renderDday(d.exam, (st.name || '') + ' 학생');
        appLoaded = null;
        if ($('#panelApp') && !$('#panelApp').hidden) openApp();
        afterMode();
      }
      function afterMode() {
        layoutTabs();
        if (RUN.want && $('#tabRun') && !$('#tabRun').hidden) { RUN.want = false; select('run'); return; }
        if (MODE.online && $('#panelInfo') && !$('#panelInfo').hidden && $('#tabBest') && !$('#tabBest').hidden) { select('best'); return; }   /* 20261231f — 온라인 #코드/info → 배지 탭 맨 아래 */
        var cur = tabs.querySelector('.hub-tab[aria-selected="true"]');
        if ((!cur || cur.hidden) && $('#tabHome') && !$('#tabHome').hidden) { select('home'); try { navPush('home'); } catch (e) { /* 그대로 */ } }
        if (global.HubHome && HubHome.refresh) HubHome.refresh();
      }
      /* 탭 수에 맞춰 칸을 나눈다 (교재비 탭은 청구서가 있을 때만) */
      function layoutTabs() {
        var tr = document.body.classList.contains('hub-trial');      /* 체험 — 홈 · 체험 레포트 둘만 (20261225h) */
        var n = Array.prototype.filter.call(tabs.querySelectorAll('.hub-tab'), function (b) { return !b.hidden && (!tr || b.id === 'tabHome' || b.id === 'tabTrial'); }).length;
        tabs.style.gridTemplateColumns = 'repeat(' + n + ', 1fr)';
        tabs.classList.toggle('hub-tabs--many', n >= 5);
        tabs.classList.toggle('hub-tabs--six', n >= 6);
      }
      layoutTabs();

      /* 홈 (20261110b · hub-home.js) — 처음 열 때 그린다 */
      var homeOn = !!(global.HubHome && global.Game), homeDrawn = false;
      var tabHome = $('#tabHome');
      if (tabHome) tabHome.hidden = !homeOn;
      function lessonBounds() {
        var out = {};
        ((WEEKLY && WEEKLY.weeks) || []).forEach(function (w) { var L = w.week_start ? lessonOf(mondayOf(w.week_start)) : null; if (L && !L.canceled && L.date) out[L.date] = 1; });
        reports.forEach(function (r) { var ld = r && !r.draft ? lessonDateOf(r, null) : ''; if (/^\d{4}-\d{2}-\d{2}$/.test(ld || '')) out[ld] = 1; });
        return Object.keys(out).sort();
      }
      function questPeriod() {
        var L = latestLessonDate(), t = todayISO();
        if (L) { var p = nextPeriod(L); if (p.to >= t) return { from: p.from, to: p.to, rest: p.rest || '' }; }
        var mon = mondayOf(t);
        return { from: mon, to: plusDays(mon, 6) };
      }
      function drawHome() {
        if (!homeOn) return;
        homeDrawn = true;
        HubHome.render($('#panelHome'), {
          code: h.code, student: st, canWrite: canWrite, role: d.role || '', preview: !!PV, rpc: rpc, base: '../assets/chars/',
          appData: function () { return appData(h.code); }, today: todayISO(), bounds: lessonBounds(), period: questPeriod,
          /* D-day — 코치룸 「D-day 문자」 목록(그 학생 학년 · 오늘 이후 가장 먼저 · hub_dday · 094) · 094 전이면 예전 반 시험 */
          ddayP: rpc('hub_dday', { p_code: h.code }).catch(function () { return null; }),
          dday: function () {
            if (!global.DDay || !d.exam) return null;
            var t = DDay.today(), list = (d.exam.list || [d.exam]).filter(function (x) { return x && x.date >= t; });
            return list[0] ? { name: list[0].name, badge: DDay.badge(list[0], t) } : null;
          },
          latestReport: function () { var r = RP.list[RP.latest]; return r ? { week_start: r.week_start, label: reportLabel(r) } : null; },
          mogo: function () { return MOGO && !MOGO.failed ? MOGO : null; },
          mogoOn: function () { return !!(tabMogo && !tabMogo.hidden); },          /* 현강 홈 바로가기 「모의고사」 — 모의고사 탭이 있을 때만 (20261217g) */
          latestVideo: function () { var x = videoWeeks()[0]; return x ? { label: weekName(x.w.week_start) } : null; },
          badges: rpc('hub_badges', { p_code: h.code }).then(function (b) { return END && global.EndedClass ? EndedClass.clipBadges(b, END) : b; }).catch(function () { return null; }),
          ended: function () { return END; },                                       /* 끝난 반 완주 기록 (20261216c) — 학생 카드 · 쌓은 것 · 연속 */
          /* 루틴 「상위 N%」 꼬리표 (20261206b · migration-147 hub_routine_pct) — 그 학생 퍼센트만 · 온라인 화면만 씀 · 147 전이면 조용히 없음 */
          routine: rpc('hub_routine_pct', { p_code: h.code }).catch(function () { return null; }),
          appFail: function () { return !!APP.fail; }, appRetry: function () { APP.p = null; APP.fail = false; },
          emptyKind: emptyKind, emptyText: function (k) { return EMPTY_TEXT[k] || ''; },   /* 빈 기록 문구 (20261217a) */
          spWait: function () { return spWaitHtml(); },                             /* 앱 미연결 현강 — 「다음 수업까지 문법 영상 · 앱 연결 후 보여요」(20261229k) */
          run: function () { return global.OnlineRun && MODE.online ? { compute: function (data) { return runOf(data); }, parent: d.role !== 'student' } : null; },
          /* 온라인 첫 화면 (20261204f) — ① 원형 3개 ② 이번 주 ③ 날짜별 달력(현강 틀) → 겹치는 문장형 카드(접음) → ④ 앱 링크 카드 · 현강은 쓰지 않음 */
          front: function (data) { return END ? endFrontHtml(data) : weekStampHtml(data, function () { return runOf(data); }); },   /* 20261231f — 월 ~ 일 7칸 「완주」 도장 두 줄(예전 weekFrontHtml 은 되돌리기용으로 남김) */
          todo: function (data, loading) { return todoHtml(data, loading, h.code); },   /* 현강 「다음 수업까지 할 일」 (20261231f) */
          weekSum: function (data) { return END ? null : weekSumOf(data); },             /* 바로가기 「과제」 맛보기 (20261231f) */   /* 끝난 반 — 「이번 주」 대신 기간 전체 요약 (20261216c) */   /* 20261210a — 홈은 「이번 주」 칸만(◀ 지난주) · 월 요약은 달력 탭으로 */
          /* 홈 바로가기 카드 (20261204i) — 달력 숫자 · 구간 한 줄 · 풀이 흔적 링크(지금 반 앱 공유 링크 · 앱 안 모드면 없음) */
          infoOn: function () { return infoOn; },                                   /* 온라인 홈 맨 아래 「👤 내 정보」 작은 줄 (탭 다섯에서 빠짐 · 20261204i) */
          frontSum: function (data) { if (END) { var es = endSum(data); return es ? { m: END.name, ym: OnlineRun.ymOf(END.to), done: es.done, days: es.days, sec: '' } : null; } var s = onlineFrontSum(data); if (s && global.OnlineRun && OnlineRun.secLine) { try { s.sec = OnlineRun.secLine(runOf(data).app); } catch (e) { s.sec = ''; } } return s; },
          appLink: function () {
            var a = APP.info;
            if ((!PV && global.AppMode && global.AppMode.on) || !(a && a.linked && a.share_url)) return null;
            return { url: safeUrl(a.share_url), name: nowM() };
          },
          topHtml: function () { return yearTop(h.code); },
          filesHtml: function () { return homeFilesHtml(h.code); },   /* 20261228i — 배부 자료는 이름 카드 · 이번 주 아래로 */   /* 20261227k — 「📋 이번 주 알림장」은 내림 · 「📦 이번 수업 배부 자료」 */   /* 20261227g — 맨 위 「📋 이번 주 알림장」(공개된 주만) */                        /* 20261210c — ?y=2026 이면 맨 위 「2026 결산」 */
          /* 20261215b — 결산 링크 「1년 이야기」(year-view.js) — 해 · 달마다 풀이 흔적 링크(지금 반 토큰 + 지난 반 토큰 hub_share_past · 이미 부른 것 다시 씀 · 앱 서버는 안 부름) */
          yearInfo: function () {
            if (!YE.y || YE.code !== h.code || PV) return null;
            return { y: YE.y, src: YE.src, links: function () { return (PAST.p || Promise.resolve()).then(function () { return yearLinks(st); }); } };
          },
          yearNow: function (data) { try { return yearNow(data); } catch (e) { return ''; } },   /* 20261218b — 결산 마지막 장면 재원생 · 그만둔 학생 · 중립 */
          yearOnly: function (data, loading) {                                      /* 20261211e — 지금 듣는 반 없는 결산 보기 */
            var y = yearOnly(h.code, data, loading);
            var meta = $('#hubMeta');
            if (meta && y && y !== 'wait') meta.textContent = [y, st.school, st.grade].filter(Boolean).join(' · ');
            return y;
          },
          afterPaint: function (root) { ringGrad(); animateRings(root); NewMarks.paint(); },   /* 탭 새 소식(오늘 n) — 홈 기록이 오면 다시 (20261228i) */
          /* 홈 「주간 레포트」 맛보기 (20261228i) — 가장 최근 레포트 한 번만 읽어 별(집중도) · 출결 글자 · 한마디 도착만(점수 숫자 · 이름 없음) */
          reportPeek: function (cb) { return reportPeek(h.code, cb); },   /* 학부모 링크는 요약 카드 (20261117c) */   /* 온라인 마라톤 완주 현황 카드 (20261117a) */
          mode: function () { return MODE; },
          /* 이달의 완주증 시작 기준 (20270101b) — 현강은 개강 기준일(openDay · 반 첫 수업일 · 학생 수강 시작일 중 늦은 날) · 아직 모르면 null(받은 뒤 다시) · 온라인 화면은 ''(예전 그대로) */
          /* 20270101c — 「개강 기준일이 그 달 첫 주 뒤면 그 달 완주증 없음」은 현강 화면만 · 반 종류(hub_class_mode)를 받기 전에는 기다림(null)
             (예전엔 반 종류가 오기 전 MODE.online = false 라 온라인 늦은 등록 학생도 잠깐 현강 규칙에 걸림) · 온라인 · 현강 반 없음 · 반 종류를 못 받음 → 규칙 없음('') */
          /* 20270101e — 판단은 finGate 한 곳(반 종류 · 개강 기준일 둘 다 받은 뒤 · 서버 개강 기준일 하나만 · 하나가 실패해도 늦은 개강 달은 안 보임) */
          finFrom: function () { return finGate(h.code, MODE); },
          finReady: function () { var M = MODE; return Promise.all([finRetry(h.code, M), M && M.p]).then(null, function () {}).then(function () { return new Promise(function (r) { setTimeout(r, 0); }); }); },
          placeMode: function () { placeModeBar(); },
          asof: function () { return asofText(); },                                 /* 앱 숫자 「n월 n일 기준」 — 끊긴 연결일 때만 (20261203a) */
          syncAgo: function () { return APP.syncAt && global.SyncPend ? SyncPend.agoText(APP.syncAt) : ''; },   /* 「앱 기록 반영: n분 전」 (20261222h) */
          flags: function () { return FLAGS; }, noteErr: noteErr,                   /* 끊기 싫게 스위치 · 오류 종류만 (20261203b · migration-135) */                              /* 현강 · 온라인 고르기 줄 — 홈에서는 게임 카드 아래 (20261202a) */                                       /* 온라인 반만인지 · 반 이름 줄 (20261114g) */
          /* 학습 분석 — 오답정리 · 지문 장악 점수 숫자만 (migration-101 · 없으면 그 칸 없음 · 20261110l) */
          scoresP: SCP,
          go: function (v) {
            flashTab(v);                                                            /* 20261231f — 바로가기 → 그 탭이 잠깐 반짝 */
            if (v === 'deep') { navPush('deep'); openDeep(); return; }     /* 📊 정밀 분석 — 전체 화면 (20261219k) */
            if (v === 'challenge') { navPush('challenge'); openChallenge(); return; }     /* 🙋 우수자 도전 (20261222n · challenge.js) */
            if (v === 'report' || v === 'report-cats' || v === 'notice') { $('#tabReport').classList.remove('has-new'); select('report'); showLatest(); navPush('week'); }
            /* 현강 홈 「현강 공지」 (20261217g) — 레포트 탭 「선생님 공지」 칸까지 내려 줌(칸이 없으면 레포트 맨 위) */
            if (v === 'notice') {
              var nt = 0;
              (function seekN() {
                var el = document.querySelector('#panelReport .tw-notice');
                if (el && el.scrollIntoView) { el.scrollIntoView({ block: 'start' }); NewMarks.seen('notice'); return; }
                if (++nt < 25) setTimeout(seekN, 120); else { window.scrollTo(0, 0); NewMarks.seen('notice'); }
              })();
              return;
            }
            /* 능력치를 누르면 — 레포트 탭 「🎯 영역별 정답률」까지 내려 준다 (과제 기록은 이미 받아 둠 · 칸이 그려질 때까지 잠깐 기다림 · 20261110h) */
            if (v === 'report-cats') {
              var tries = 0;
              (function seek() {
                var el = document.getElementById('rpCats');
                if (el && el.scrollIntoView) { el.scrollIntoView({ block: 'start' }); return; }
                if (++tries < 25) setTimeout(seek, 120);
              })();
              return;
            }
            else if (v === 'video') { select('video'); navPush('videos'); }
            else { select(v); navPush(v); }
            window.scrollTo(0, 0);
          }
        });
      }

      /* 홈 바로가기를 누르면 가는 탭이 잠깐 반짝 (20261231f · 표시만) */
      function flashTab(v) {
        var id = { app: '#tabApp', run: '#tabRun', best: '#tabBest', info: '#tabInfo', report: '#tabReport', notice: '#tabReport', video: '#tabVideo' }[v];
        var b = id && $(id);
        if (!b || b.hidden) return;
        b.classList.remove('is-flash'); void b.offsetWidth; b.classList.add('is-flash');
        setTimeout(function () { b.classList.remove('is-flash'); }, 1400);
      }
      canWriteNow = function () { return !!canWrite && d.role === 'student'; };
      function select(which) {
        if (yeView) which = 'home';                                       /* 결산 링크 — 홈만 (20261215a) */
        if (TRIAL) which = which === 'trial' ? 'trial' : 'thome';         /* 체험 — 홈 · 체험 레포트만 (20261225h) */
        else if (which === 'trial') which = 'home';
        if (which === 'week') which = 'report';
        /* 온라인 — 수업 레포트 · 영상 · 필기 · 모의고사 탭은 숨김 → 예전 주소로 들어와도 홈으로 (20261118b) */
        if (MODE.online && /^(report|video|photo|mogo)$/.test(which)) which = homeOn ? 'home' : 'run';
        if (which === 'best' && !(MODE.online && (global.OnlineBest || document.body.classList.contains('hub-lite')))) which = 'home';
        if (which === 'ana') which = 'home';                                        /* 20261231f — 분석 탭 없앰(성장 기록으로) */
        if (which === 'mogo') which = 'home';                                       /* 20261231f — 모의고사 탭 없앰(성장 기록으로) */
        if (which === 'info' && MODE.online && $('#tabBest') && !$('#tabBest').hidden) which = 'best';   /* 온라인 — 내 정보 = 배지 탭 맨 아래 */
        if (which === 'home' && !homeOn) which = 'report';
        /* 영상 · 필기는 한 탭 — 수업 영상 위 · 내 필기 아래 (20261110b) */
        var media = which === 'video' || which === 'photo';
        if (media && !(tabVideo && !tabVideo.hidden)) { which = which === 'photo' ? 'photo' : 'report'; media = which === 'photo'; }
        closePlayers(null);
        [['home',   '#tabHome',   '#panelHome'],
         ['thome',  '#tabHome',   '#panelTrialHome'],
         ['trial',  '#tabTrial',  '#panelTrial'],
         ['run',    '#tabRun',    '#panelRun'],
         ['report', '#tabReport', '#panelReport'],
         ['video',  '#tabVideo',  '#panelVideo'],
         ['app',    '#tabApp',    '#panelApp'],
         ['photo',  '#tabPhoto',  '#panelPhoto'],
         ['mogo',   '#tabMogo',   '#panelMogo'],
         ['best',   '#tabBest',   '#panelBest'],
         ['ana',    '#tabAna',    '#panelAna'],
         ['book',   '#tabBook',   '#panelBook'],
         ['info',   '#tabInfo',   '#panelInfo']].forEach(function (t) {
          if (!$(t[1]) || !$(t[2])) return;
          var on = t[0] === which || (media && (t[0] === 'video' || t[0] === 'photo'));
          $(t[1]).setAttribute('aria-selected', on ? 'true' : 'false');      /* 숨긴 #tabPhoto 도 (예전 주소 · 영상·필기) */
          $(t[2]).hidden = !on;
        });
        document.body.classList.toggle('hub-on-home', which === 'home' || which === 'thome');
        if (which === 'thome' || which === 'trial') trialPaint(which === 'trial' ? 'report' : 'home');
        if (which === 'home' && !homeDrawn) drawHome();
        else if (which === 'home' && global.HubHome) HubHome.refresh();
        placeModeBar();
        /* 루틴 우수자 화면 (#코드/award/2026-10 · 20261108i) — 레포트 탭 안의 한 화면 */
        var pa = $('#panelAward');
        if (pa) {
          pa.hidden = which !== 'award';
          if (which === 'award') { $('#panelReport').hidden = true; $('#tabReport').setAttribute('aria-selected', 'true'); }
        }
        if (which === 'report' && RP.later) { var rl = RP.later; RP.later = null; rl(); }   /* 앱 상자 — 누적 추이 · 내 배지 (20261217d) */
        if (which === 'app') openApp();
        if (which === 'run') openRun();
        if (which === 'best') openBest();
        if ((which === 'ana' || which === 'best' || which === 'info') && global.HubHome && HubHome.paintSide) HubHome.paintSide();   /* info — 현강 내 정보 위 칸 (20261217g) */
        if (media) { openPhoto(''); if (tabVideo && !tabVideo.hidden) openVideos(); }
        if (which === 'info') { openInfo(); openInfoBest(); }
        if (which === 'mogo' && $('#panelMogo') && global.MogoView) $('#panelMogo').innerHTML = MOGO && MOGO.failed ? MogoView.failHtml() : MogoView.panelHtml(MOGO);
        if (media && tabVideo && !tabVideo.hidden && global.NewMarks) NewMarks.seen('video');
        if (which === 'mogo' && global.NewMarks) NewMarks.seen('mogo');
        markTabs();
        tabNews();
        tabTip(which);
      }
      /* ---------- 위쪽 탭 줄 (20261228i) ----------
         ① 지금 여기 — 탭 표시는 「지금 보이는 화면」에서 한 곳(markTabs)으로만 정한다 · 숨긴 탭(내 필기 → 영상·필기 · 우수자 화면 → 레포트 · 체험 홈 → 홈)은 보이는 탭으로
            select 말고 다른 길로 화면이 바뀌어도(앱 안 · 미리보기 · 뒤로 가기 · 새로고침) 아래 지켜보기가 다시 맞춘다
         ② 새 소식 — 레포트 「NEW」(이번 회차를 아직 안 열었을 때 · 이 기기) · 과제 「오늘 n」(오늘 낼 과제가 남았을 때 · 학생 링크만) · 영상·필기 점(새 수업 영상 · 아직 안 열었을 때) */
      var PANEL_TAB = [['panelHome', 'tabHome'], ['panelTrialHome', 'tabHome'], ['panelTrial', 'tabTrial'], ['panelRun', 'tabRun'], ['panelReport', 'tabReport'], ['panelAward', 'tabReport'],
        ['panelVideo', 'tabVideo'], ['panelPhoto', 'tabPhoto'], ['panelApp', 'tabApp'], ['panelMogo', 'tabMogo'], ['panelBest', 'tabBest'], ['panelAna', 'tabAna'], ['panelBook', 'tabBook'], ['panelInfo', 'tabInfo']];
      function markTabs() {
        var id = '';
        for (var i = 0; i < PANEL_TAB.length && !id; i++) { var p = $('#' + PANEL_TAB[i][0]); if (p && !p.hidden) id = PANEL_TAB[i][1]; }
        if (id === 'tabPhoto' && tabVideo && !tabVideo.hidden) id = 'tabVideo';
        if (id === 'tabHome' && document.body.classList.contains('hub-trial') && $('#panelTrial') && !$('#panelTrial').hidden) id = 'tabTrial';
        Array.prototype.forEach.call(tabs.querySelectorAll('.hub-tab'), function (b) {
          var on = b.id === id;
          if (b.getAttribute('aria-selected') !== (on ? 'true' : 'false')) b.setAttribute('aria-selected', on ? 'true' : 'false');
          if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
        });
        /* 탭이 많아 옆으로 밀리면 — 지금 탭이 가운데 보이게 (20261228j) */
        var cur = id && $('#' + id);
        if (cur && tabs.scrollWidth > tabs.clientWidth + 2) {
          var x = cur.offsetLeft - (tabs.clientWidth - cur.offsetWidth) / 2;
          try { tabs.scrollTo({ left: Math.max(0, x), behavior: 'auto' }); } catch (e) { tabs.scrollLeft = Math.max(0, x); }
        }
      }
      /* 처음 한 번 안내 말풍선 (20261228j) — 휴대폰 아래 탭 줄일 때만(앱 안 · 앱 홈 상자 · 넓은 화면 없음) · 홈에서 탭 줄 바로 위
         누르거나 아래 탭을 한 번 누르면 다시 안 나옴 · 8초 지나면 저절로 사라짐(다음에 열면 한 번 더 · 최대 2번) · 이 기기에 저장 */
      var TIP = { on: false };
      function tabTip(which) {
        try {
          if (TIP.on || PV || which !== 'home' || tabs.hidden) return;
          var root = document.documentElement;
          if (root.classList.contains('in-app') || root.classList.contains('hub-embed') || document.body.classList.contains('hub-ye-only')) return;
          if (!global.matchMedia || !global.matchMedia('(max-width: 720px)').matches) return;
          if (nmStore('mhub.tabtip.done') === '1') return;
          var n = +(nmStore('mhub.tabtip.n') || 0);
          if (n >= 2) return;
          TIP.on = true;
          nmStore('mhub.tabtip.n', String(n + 1));
          var tip = document.createElement('button');
          tip.type = 'button'; tip.className = 'hub-tabtip'; tip.id = 'hubTabTip';
          tip.textContent = d.role === 'parent' ? '레포트 · 공지는 아래에서 볼 수 있어요 ↓' : '레포트 · 과제 · 영상은 아래에서 볼 수 있어요 ↓';
          tip.setAttribute('aria-label', tip.textContent + ' (누르면 닫기)');
          var tm = 0;
          var hide = function () { if (tm) clearTimeout(tm); tm = 0; tabs.removeEventListener('click', done); if (tip.parentNode) tip.parentNode.removeChild(tip); };
          var done = function () { nmStore('mhub.tabtip.done', '1'); hide(); };
          tip.addEventListener('click', done);
          tabs.addEventListener('click', done);
          tip.style.bottom = (Math.round(tabs.getBoundingClientRect().height) || 72) + 10 + 'px';
          document.body.appendChild(tip);
          tm = setTimeout(hide, 8000);
        } catch (e) { /* 말풍선만 빠짐 */ }
      }
      if (global.MutationObserver && $('#hubRoot')) new MutationObserver(function () { markTabs(); }).observe($('#hubRoot'), { attributes: true, attributeFilter: ['hidden'], subtree: true });
      function vidKey() {
        var t = realToday(), ws = ((WEEKLY && WEEKLY.weeks) || []).filter(function (x) { return x.week_start && String(x.week_start).slice(0, 10) <= t && (x.videos || []).some(function (v) { return v && safeUrl(v.url); }); })
          .map(function (x) { return String(x.week_start).slice(0, 10) + ':' + x.videos.length; }).sort();
        return ws.length ? ws[ws.length - 1] : '';
      }
      function todayLeft() {
        var S = global.HubHome && HubHome._state ? HubHome._state() : null, dd = S && S.data, t = S && S.ctx && S.ctx.today;
        if (!dd || !/^\d{4}-\d{2}-\d{2}$/.test(t || '')) return 0;
        var wd = new Date(t + 'T00:00:00Z').getUTCDay();
        if (AppWeek.isWeekend ? AppWeek.isWeekend(t) : wd === 0 || wd === 6) return 0;
        try { if (global.AppWeek && AppWeek.normalize) dd = AppWeek.normalize(dd); } catch (e) { return 0; }
        return (dd.calendar || []).filter(function (c) { return c && c.date === t && c.status === 'none' && !(AppWeek.restDay && AppWeek.restDay(dd, c)) && !(AppWeek.noHw && AppWeek.noHw(c)); }).length;   /* 쉬는 날 빼고 (규칙이 켜졌을 때만 · 20261229d) */
      }
      /* ---------- 새 소식 — 한 곳 (NewMarks · 20261228j) ----------
         판단은 여기서만: 반 공지(안 읽은 최근 공지) · 주간 레포트(안 연 최근 레포트) · 과제(오늘 낼 과제 · 학생 링크만) · 수업 영상(새 영상) · 배부 자료(새 회차) · 모의고사(새 레포트)
         「본 것」은 이 기기에 저장(HubHome.store · 못 써도 오류 없음) · 열어서 보면 그 표시만 사라짐
         쓰는 곳: 탭 배지(아래 · 위 탭 줄) · 홈 바로가기 칸 NEW · 홈 배부 자료 접힌 줄 NEW — 모두 NewMarks.get() 결과만 */
      function nmStore(k, v) { return global.HubHome && HubHome.store ? HubHome.store(k, v) : null; }
      function noticeKey() {
        var n = noticeItems()[0];
        return n ? [n.id || '', String(n.week_start || '').slice(0, 10), n.updated_at || '', String(n.title || '').length + ':' + String(n.special || '').length].join('|') : '';
      }
      function mogoKey() {
        var m = MOGO && !MOGO.failed && MOGO.reports && MOGO.reports[0];
        return m ? [m.id || '', String(m.date || '').slice(0, 10), m.examName || ''].join('|') : '';
      }
      var NM_KEYS = {
        notice: function () { return noticeKey(); },
        report: function () { var r = RP.list[RP.latest]; return r && RP.code === h.code ? String(r.week_start) : ''; },
        video: function () { return vidKey(); },
        files: function () { var w = homeFilesWeek(); return w ? String(w.week_start).slice(0, 10) : ''; },
        mogo: function () { return !MODE.online && global.MogoView ? mogoKey() : ''; }   /* 20261231f — 탭 없음 · 현강 화면이면 */
      };
      var NM_STORE = { notice: 'mhub.seen.notice.', report: 'mhub.seenrep.', video: 'mhub.seenvid.', files: 'mhub.hofiles.seen.', mogo: 'mhub.seen.mogo.' };
      /* 필기 (20261228k) — 그 반 수업 날(그날 · 다음 날 자정까지) 그 학생이 그날 필기를 아직 안 올렸으면 「오늘 올려 주세요」 · 학생 링크만
         올렸는지는 그 수업일 하루만 물어봄(Photos.list) · 올리면(mhub:photo) 다시 물어봄 · 못 물어보면 표시 없음 */
      var PHN = { date: '', has: null, busy: false };
      function photoDay() {
        var t = realToday(), out = '';
        [plusDays(t, -1), t].forEach(function (x) {
          var L = lessonOf(mondayOf(x));
          if (L && !L.canceled && (L.days && L.days.length ? L.days : [L.date]).indexOf(x) !== -1) out = x;
        });
        return out;
      }
      function photoDue() {
        if (PV || !canWrite || d.role === 'parent' || !global.Photos || !Photos.list) return false;
        var D = photoDay();
        if (!D) return false;
        if (PHN.date !== D && !PHN.busy) {
          PHN.busy = true; PHN.date = D; PHN.has = null;
          Promise.resolve().then(function () { return Photos.list(h.code, D, D); }).then(function (r) {
            PHN.busy = false;
            PHN.has = r && r.ok ? (r.photos || []).some(function (p) { return p && !p.pre_class && String(p.lesson_date).slice(0, 10) === D; }) : null;   /* 268 — 수업 시작 전 사진(보강 · 복습)은 그날 필기 아님 */
            NewMarks.paint();
          }, function () { PHN.busy = false; PHN.has = null; });
        }
        return PHN.date === D && PHN.has === false;
      }
      global.addEventListener('mhub:photo', function () { PHN.date = ''; PHN.has = null; NewMarks.paint(); });
      NEWVID_KEY = function () { try { return vidKey() || ''; } catch (e) { return ''; } };
      var NewMarks = {
        get: function () {
          var out = { notice: false, report: false, video: false, files: false, mogo: false, app: 0, photo: false };
          if (PV) return out;
          try {
            Object.keys(NM_KEYS).forEach(function (k) { var v = NM_KEYS[k](); out[k] = !!(v && nmStore(NM_STORE[k] + h.code) !== v); });
            out.app = canWrite && d.role !== 'parent' ? todayLeft() : 0;
            out.photo = photoDue();
          } catch (e) { /* 표시만 빠짐 */ }
          return out;
        },
        seen: function (kind) {
          if (PV || !NM_KEYS[kind]) return;
          var v = NM_KEYS[kind]();
          if (kind === 'video' && v && nmStore(NM_STORE[kind] + h.code) !== v) VNEW.fresh = v;   /* 이번에 연 동안은 큰 영상 카드에 NEW 그대로 */
          if (v) nmStore(NM_STORE[kind] + h.code, v);
          NewMarks.paint();
        },
        paint: function () { tabNews(); if (global.HubHome && HubHome.marks) HubHome.marks(NewMarks.get()); }
      };
      global.NewMarks = NewMarks;
      function tabNews() {
        try {
          var put = function (b, txt) {
            if (!b) return;
            var s = b.querySelector('.hub-tab__nb');
            if (!txt) { if (s) s.parentNode.removeChild(s); return; }
            if (!s) { s = document.createElement('b'); s.className = 'hub-tab__nb'; b.appendChild(s); }
            if (s.textContent !== txt) s.textContent = txt;
          };
          var m = NewMarks.get();
          put($('#tabReport'), m.report || m.notice ? 'N' : '');      /* 반 공지는 레포트 탭 안 「선생님 공지」 */
          put($('#tabApp'), m.app ? '오늘 ' + m.app : '');
          put(tabVideo, m.video ? 'N' : '');
          put(tabMogo, m.mogo ? 'N' : '');
        } catch (e) { /* 표시만 빠짐 */ }
      }
      if (tabMogo) tabMogo.onclick = function () { select('mogo'); navPush('mogo'); };
      global.HubMogo = { open: function () { if (!MODE.online && global.MogoView) { navPush('deep'); openDeep(); } } };   /* 20261231f — 모의고사 기록은 성장 기록 안 */

      /* 레포트 — 가장 최근 수업 레포트를 바로 연다 (위 한 줄 ◀ ▶ · 수업일 목록으로 다른 수업) */
      $('#tabReport').onclick = function () {
        $('#tabReport').classList.remove('has-new');
        select('report'); showLatest(); navPush('week');
      };
      if (tabHome) tabHome.onclick = function () { select('home'); navPush('home'); window.scrollTo(0, 0); };
      if ($('#tabTrial')) $('#tabTrial').onclick = function () { select('trial'); navPush('trial'); window.scrollTo(0, 0); };     /* 🔎 체험 레포트 (20261225h) */
      /* 홈이 아닌 탭은 큰 머리 대신 얇은 상단 바 (20261110f) — 바에 레벨 · XP 가 있어 홈 계산을 먼저 해 둔다 (문자 · 알림톡 링크로 바로 들어와도) */
      if (homeOn) { document.body.classList.add('hub-bar-on'); drawHome(); }
      if (tabVideo) tabVideo.onclick = function () { select('video'); navPush('videos'); };
      $('#tabApp').onclick    = function () { select('app'); navPush('app'); };
      if ($('#tabRun')) $('#tabRun').onclick = function () { select('run'); navPush('run'); };
      if ($('#tabBest')) $('#tabBest').onclick = function () { select('best'); navPush('best'); };
      if ($('#tabAna')) $('#tabAna').onclick = function () { select('ana'); navPush('ana'); window.scrollTo(0, 0); };
      $('#tabBook').onclick   = function () { select('book'); navPush('book'); };
      $('#tabPhoto').onclick  = function () { select('photo'); navPush('photo'); };
      if (tabInfo) tabInfo.onclick = function () { select('info'); navPush('info'); };
      /* 루틴 우수자 화면 — 그 학생 링크로만 · 원장이 보낸 달만 (hub_award · migration-077) */
      function openAward(code, month) {
        var pa = $('#panelAward');
        if (!pa) return;
        if (!global.AwardView) { pa.innerHTML = '<div class="empty">화면을 불러오지 못했습니다</div>'; return; }
        pa.innerHTML = '<div class="awb-wait">불러오는 중…</div>';
        rpc('hub_award', { p_code: code, p_month: month }).then(function (v) {
          pa.innerHTML = AwardView.html(v || null, { back: true });
          pa.onclick = function (e) {
            if (e.target.closest('[data-awd-back]')) { select('report'); showLatest(); navPush('week'); return; }
            if (e.target.closest('[data-awd-save]') && v) AwardView.saveImage(v);
          };
        }).catch(function () { pa.innerHTML = AwardView.html(null, { back: true }); });
      }
      global.HubAward = { open: function (m) { select('award'); openAward(h.code, m); navPush('award', m); } };
      /* 레포트 「오늘 수업 필기」의 「내 필기에서 전체 보기」 → 내 필기 탭의 그 날짜 */
      $('#panelReport').addEventListener('click', function (e) {
        var g = e.target.closest('[data-photo-go]');
        if (!g) return;
        var date = g.getAttribute('data-photo-go');
        select('photo'); openPhoto(date); navPush('photo', date);
      });

      /* 뒤로가기 — 주소(#코드/보기)를 보고 그 화면으로
         예전 주소도 새 탭으로: #코드/notice · /week · /this-week → 레포트, /app → 과제 상세, /photo → 내 필기 */
      /* 📊 정밀 분석 (20261219k · deep.js · migration-180) — #코드/deep · 알림톡 /me/?c=코드&v=deep · 닫으면 뒤로(홈) */
      function growExtra(el) {
        var mg = !MODE.online && global.MogoView && MOGO && !MOGO.failed && MOGO.reports && MOGO.reports.length;
        el.innerHTML = '<div class="gm-home gm-side dp-hub"><h2 class="dp-hub__t">학습 분석 · 능력치</h2><div id="gmAnaHost"></div><div id="gmAbilityHost"></div>' +
          (mg ? '<h2 class="dp-hub__t">모의고사 기록</h2><div id="dpMogo">' + MogoView.panelHtml(MOGO) + '</div>' : '') + '</div>';
        if (global.HubHome && HubHome.paintGrow) HubHome.paintGrow();
      }
      function openDeep(week) {
        if (!global.Deep) return;
        /* 20261230b — 끝난 반 학생도 1년 전체(appDataYear) · 오늘은 진짜 오늘(END.next 아님) → 결산과 같은 숫자 */
        /* 20261231f 5단계 — 학생 · 학부모 화면 이름 「성장 기록」(코치룸 · 알림톡은 「정밀 분석」 그대로 · 주소 v=deep 그대로)
           맨 아래에 학습 분석 · 능력치(예전 배지 탭 · 온라인 분석 탭) · 현강 모의고사 기록(예전 모의고사 탭)을 같은 부품으로 */
        Deep.open({ code: h.code, name: st.name || '', today: realToday(), rpc: rpc, data: function () { return appDataYear(h.code); }, week: /^\d{4}-W\d{1,2}$/.test(week || '') ? week : '',
          title: '성장 기록', extra: growExtra,
          onClose: function () { if (nav.on && history.state && history.state.hub && history.state.hub.v === 'deep') history.back(); } });
      }
      /* 🙋 우수자 도전 (20261222n · migration-199) — 창 · 뒤로 가면 닫힘 · 학부모 링크는 보기만 */
      function openChallenge() {
        if (!global.HubChallenge) return;
        HubChallenge.open({ code: h.code, rpc: rpc, role: d.role || '',
          onClose: function () { if (nav.on && history.state && history.state.hub && history.state.hub.v === 'challenge') history.back(); } });
      }
      nav.code = h.code;
      nav.on = !PV;
      nav.apply = function (v, arg) {
        if (v !== 'deep' && global.Deep) Deep.close(true);
        if (v !== 'challenge') { var hcd = document.getElementById('hchDlg'); if (hcd && global.Layer && hcd.open) Layer.hide(hcd); }
        if (v === 'deep') { select(homeOn ? 'home' : 'report'); if (!homeOn) showLatest(); openDeep(arg); return; }
        if (v === 'challenge') { select(homeOn ? 'home' : 'report'); if (!homeOn) showLatest(); openChallenge(); return; }
        if (v === 'trial') { TRIAL_WANT = true; select(TRIAL ? 'trial' : 'home'); return; }     /* #코드/trial · 코치룸 체험 레포트 미리보기 (20261225h) */
        if (v === 'home') { select('home'); return; }
        if (v === 'report' && arg) {
          select('report');
          var rr = reports.find(function (x) { return x.week_start === arg; });
          if (rr) openReport(h.code, rr); else showLatest();
        } else if (v === 'reports') { select('report'); showReportList(); }
        else if (v === 'videos' || v === 'video') select('video');
        else if (v === 'app') select('app');
        else if (v === 'run') {
          /* #코드/run/2026-12 — 그 달 달력(없는 달이면 openRun 이 이번 달로) · 온라인 탭이 아직 안 보이면 모드가 정해진 뒤 연다 (20261210a) */
          if (/^\d{4}-\d{2}$/.test(arg || '')) { RUN.ym = arg; RUN.open = ''; }
          var runOk = $('#tabRun') && !$('#tabRun').hidden;
          RUN.want = !runOk;
          select(runOk ? 'run' : 'home');
        }
        else if (v === 'best') select('best');
        else if (v === 'ana' || v === 'mogo') { select(homeOn ? 'home' : 'report'); if (!homeOn) showLatest(); openDeep(); }   /* 20261231f — 분석 · 모의고사 탭 없앰 → 성장 기록 */
        else if (v === 'photo') { select('photo'); if (arg) openPhoto(arg); }
        else if (v === 'review' || v === 'todo') {
          select('report'); showLatest();
          rvWant = { photo: v === 'todo' ? (/^\d{4}-\d{2}-\d{2}$/.test(arg) ? arg : new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10)) : '' };
          rvShow();
        }
        else if (v === 'award' && /^\d{4}-\d{2}$/.test(arg || '')) { select('award'); openAward(h.code, arg); }
        else if (v === 'book' && !$('#tabBook').hidden) select('book');
        else if (v === 'info' && MODE.online && $('#tabBest') && !$('#tabBest').hidden) select('best');   /* 20261231f — 온라인 내 정보 = 배지 탭 맨 아래 */
        else if (v === 'info' && infoTab()) select('info');
        else { select('report'); showLatest(); }
      };
      if (/^(notice|week|this-week|thisweek)$/.test(h.view)) { h.view = ''; h.arg = ''; if (nav.on) history.replaceState(null, '', navHash('week')); }
      if (h.view === 'report' && !h.arg) h.view = '';
      /* 결산 링크(?y=)는 홈(결산 카드)부터 — 현강 학생도 레포트 탭이 아니라 (20261211f) */
      yeKeep(h.code, h.view);
      if (!h.view && homeOn && YE.y && YE.code === h.code) h.view = 'home';
      /* 20261215a — 결산 링크(?y=)는 아래 탭 줄 · 현강 · 온라인 고르기 줄 없이 홈(결산 카드 · 이름 카드 · 안내 한 줄)만 · 다른 화면 주소로 와도 홈 · 미리보기는 그대로 */
      if (homeOn && !PV && YE.y && YE.code === h.code) { yeView = true; h.view = 'home'; h.arg = ''; document.body.classList.add('hub-ye-only'); tabs.hidden = true; var mb = $('#hubMode'); if (mb) mb.hidden = true; }
      /* 문자 · 알림톡 링크(#코드 · ?c=코드 · #코드/report/주차 …)로 들어오면 그 화면을 바로 열고, 뒤로 가면 홈 (20261110b)
         홈을 아래에 한 칸 깔고(replace) 그 화면을 위에(push). 기억한 기기로 /me 만 열면 홈부터 */
      if (nav.on && homeOn && linked && h.view !== 'home') {
        var want = location.hash;
        history.replaceState({ hub: { v: 'home', arg: '' } }, '', navHash('home'));
        history.pushState({ hub: { v: h.view || 'week', arg: h.arg || '' }, p: 1 }, '', want);
      } else if (nav.on) history.replaceState({ hub: { v: h.view || (homeOn && !PV ? 'home' : 'week'), arg: h.arg || '' } }, '', location.hash);
      nav.apply(h.view || 'week', h.arg || '');

      /* 교재비 — 청구서가 있는 학생에게만 탭이 보인다.
         2단계 SQL 을 아직 안 돌렸거나 실패해도 다른 탭은 그대로 쓴다. */
      rpc('hub_textbook', { p_code: h.code }).then(function (tb) {
        if (!tb || !tb.ok || !(tb.bills || []).length) return;
        renderBook(tb);
        $('#tabBook').hidden = false;
        layoutTabs();
        if (tb.unpaid_total > 0) $('#tabBook').classList.add('has-new');
        if (h.view === 'book') select('book');
      }).catch(function () {});
    }).catch(function () { stopScreen(root, 'network'); });
  }

  /* ---------- 교재비 ---------- */

  var BK_STATUS = { unpaid: '미납', paid: '납부 완료', waived: '면제' };
  var BK_METHOD = { transfer: '계좌이체', card: '현장 카드', payssam: '결제선생' };

  function won(n) { return (Math.round(Number(n) || 0)).toLocaleString('ko-KR') + '원'; }
  function signedWon(n) {
    n = Math.round(Number(n) || 0);
    return (n < 0 ? '− ' : '+ ') + Math.abs(n).toLocaleString('ko-KR') + '원';
  }
  function monthLabel(m) {
    var x = /^(\d{4})-(\d{2})/.exec(m || '');
    return x ? x[1] + '년 ' + (+x[2]) + '월' : '';
  }
  function shortDT(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    return (d.getMonth() + 1) + '/' + d.getDate();
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(fallback);
    }
    return fallback();
    function fallback() {
      return new Promise(function (resolve, reject) {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
        document.body.appendChild(ta);
        ta.select();
        var ok = false;
        try { ok = document.execCommand('copy'); } catch (e) {}
        ta.remove();
        ok ? resolve() : reject(new Error('copy'));
      });
    }
  }

  function flash(msg) {
    var el = document.createElement('div');
    el.className = 'bk-toast';
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1800);
  }

  function renderBook(tb) {
    var host = $('#panelBook');
    var bank = tb.bank || null;
    var unpaid = tb.unpaid_total || 0;
    var html = '';

    if (unpaid > 0) {
      html += '<div class="card bk-due">' +
        '<h2 class="card-title">💳 납부하실 교재비</h2>' +
        '<div class="bk-due__amount num">' + won(unpaid) + '</div>';
      if (bank && bank.account) {
        html += '<div class="bk-bank">' +
            '<div class="bk-bank__row"><span class="bk-bank__label">은행</span><span>' + esc(bank.bank) + '</span></div>' +
            '<div class="bk-bank__row"><span class="bk-bank__label">계좌번호</span><span class="num">' + esc(bank.account) + '</span></div>' +
            (bank.holder ? '<div class="bk-bank__row"><span class="bk-bank__label">예금주</span><span>' + esc(bank.holder) + '</span></div>' : '') +
          '</div>' +
          '<div class="bk-copy">' +
            '<button type="button" class="hub-btn bk-btn" data-copy="' + esc(String(bank.account).replace(/[^\d-]/g, '')) + '" data-msg="계좌번호를 복사했습니다">계좌번호 복사</button>' +
            '<button type="button" class="hub-btn bk-btn bk-btn--ghost" data-copy="' + unpaid + '" data-msg="금액을 복사했습니다">금액 복사</button>' +
          '</div>';
      } else {
        html += '<p class="hub-muted">납부 방법은 선생님 안내를 확인해 주세요.</p>';
      }
      html += '</div>';
    } else {
      html += '<div class="card bk-done"><h2 class="card-title">💳 교재비</h2>' +
              '<p class="bk-done__msg">모든 교재비 납부가 완료되었습니다. 감사합니다 😊</p></div>';
    }

    html += (tb.bills || []).map(function (b) {
      var items = (b.items || []).map(function (it) {
        return '<li class="bk-item"><span class="bk-item__name">' + esc(it.name) +
                 ' <span class="bk-item__qty num">' + it.qty + (it.kind === 'single' ? '권' : '회') + ' × ' + won(it.unit_price) + '</span></span>' +
               '<span class="bk-item__amt num">' + won(it.amount) + '</span></li>';
      }).join('');
      if (b.carry_in) {
        items += '<li class="bk-item bk-item--sub"><span class="bk-item__name">지난 선불 차액</span>' +
                 '<span class="bk-item__amt num">' + signedWon(b.carry_in) + '</span></li>';
      }
      if (b.adjust) {
        items += '<li class="bk-item bk-item--sub"><span class="bk-item__name">조정' +
                 (b.adjust_reason ? ' · ' + esc(b.adjust_reason) : '') + '</span>' +
                 '<span class="bk-item__amt num">' + signedWon(b.adjust) + '</span></li>';
      }
      var refunds = (b.refunds || []).map(function (r) {
        return '<div class="bk-refund">환불 ' + won(r.amount) + ' · ' +
               (r.status === 'done' ? '완료' + (r.done_at ? ' (' + shortDT(r.done_at) + ')' : '') : '진행 중') + '</div>';
      }).join('');
      return '<div class="card bk-bill">' +
        '<h2 class="card-title">' + esc(monthLabel(b.month)) + ' 교재비' +
          (b.status === 'unpaid' && !b.total
            ? '<span class="bk-status">납부할 금액 없음</span>'
            : '<span class="bk-status bk-status--' + esc(b.status) + '">' + (BK_STATUS[b.status] || '') + '</span>') + '</h2>' +
        '<ul class="bk-items">' + (items || '<li class="bk-item"><span class="hub-muted">내역 없음</span></li>') + '</ul>' +
        '<div class="bk-total"><span>합계</span><span class="num">' + won(b.total) + '</span></div>' +
        (b.status === 'paid'
          ? '<div class="bk-paid">' + shortDT(b.paid_at) + ' · ' + (BK_METHOD[b.pay_method] || '') + ' 납부</div>' : '') +
        refunds +
      '</div>';
    }).join('');

    host.innerHTML = html;
    host.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-copy]');
      if (!btn) return;
      copyText(btn.dataset.copy).then(function () { flash(btn.dataset.msg); })
        .catch(function () { flash('복사하지 못했습니다. 길게 눌러 복사해 주세요'); });
    });
  }

  /* ---------- 「레포트」 탭 (20261029i) ---------- */

  /* 공개된 레포트 목록 (최신이 앞. 코치룸 미리보기의 '공개 전' 은 맨 앞) · latest = 가장 최근 공개 레포트 */
  var RP = { code: '', list: [], cur: -1, latest: -1, data: null, r: null };
  var PEEK = { k: '', v: null, ask: '' };
  function peekOf(data) {
    if (!data) return null;
    var a = data.attendance || {}, s = a.status === 'makeup' ? 'attend' : a.status, out = [];
    var sc = s !== 'absent' && Number(data.focusScore) > 0 ? Math.max(0, Math.min(5, Math.round(Number(data.focusScore)))) : 0;
    if (sc) out.push(new Array(sc + 1).join('★') + new Array(6 - sc).join('☆'));
    else if ({ attend: 1, late: 1, absent: 1 }[s]) out.push({ attend: '출석', late: '지각', absent: '결석' }[s]);
    if (String(data.comment == null ? '' : data.comment).trim()) out.push('💬 한마디 도착');
    return out;
  }
  function reportPeek(code, cb) {
    var r = RP.list[RP.latest];
    if (!r || RP.code !== code) return null;
    var k = r.week_start;
    if (PEEK.k === k) return PEEK.v;
    if (RP.r === r && RP.data) { PEEK.k = k; PEEK.v = peekOf(RP.data); return PEEK.v; }
    if (PEEK.ask !== k) {
      PEEK.ask = k;
      rpc('hub_report', { p_code: code, p_week: k }).then(function (data) { PEEK.k = k; PEEK.v = peekOf(data); if (cb) cb(PEEK.v); }, function () { PEEK.ask = ''; });
    }
    return null;
  }

  function firstHtml() {
    return '<div class="card tw-card tw-card--first" id="twCard"><p class="tw-first">첫 레포트는 첫 수업 날 올라옵니다</p></div>' +
      teacherNoticeHtml(noticeItems());
  }

  /* 「🏅 내 배지」(주간 배지 · 월간 배지) — 레포트 탭 아래 · 그 학생 것만 (hub_badges · migration-078 · 097 · 20261108j → 20261110g)
     그달 월간 배지를 받았으면 맨 위 「🏅 10월 월간 배지」(한 달 동안) · 받은 달 배지를 누르면 그달 화면 */
  function loadBadges(code) {
    /* 20261217e (팀 피드백 「배지는 한 곳에서만」) — 레포트 탭 아래 「🏅 내 배지」 접는 칸은 그리지 않음(홈 · 배지 탭 「내 배지」 하나) · 칸(#badgeFold)은 숨긴 채 */
    if (code) return;
    var host = $('#badgeBox');
    if (!host || !global.BadgeView) return;
    rpc('hub_badges', { p_code: code }).then(function (v) {
      var el = $('#badgeBox');
      if (!el || !v) return;
      /* 제목은 접는 칸 「🏅 내 배지」 하나만 · 칸은 시작한 주와 기록이 있는 첫 주 중 늦은 쪽부터 (20261110g) */
      BadgeView.mount(el, v, function (m) { if (global.HubAward) HubAward.open(m); }, { noTitle: true });
      var fold = $('#badgeFold'), sum = $('#badgeFoldSum');
      if (sum && BadgeView.sumText) sum.textContent = BadgeView.sumText(v);
      if (fold) fold.hidden = false;
    }).catch(function () {});
  }
  /* 「선생님 공지」 칸이 화면에 보이면 반 공지 NEW 를 끈다 (IntersectionObserver · 없으면 홈 「현강 공지」를 눌렀을 때만 · 20261228j) */
  function noticeWatch(root) {
    var el = root && root.querySelector('#twNotice');
    if (!el || !global.NewMarks || !global.IntersectionObserver) return;
    var io = new IntersectionObserver(function (es) {
      if (es.some(function (e) { return e.isIntersecting; })) { io.disconnect(); NewMarks.seen('notice'); }
    }, { threshold: 0.3 });
    io.observe(el);
  }
  function renderReportList(code, reports, draft) {
    var host = $('#panelReport');
    if (draft) reports = [{ week_start: draft.week_start, week_end: draft.week_end, lesson_date: draft.lesson_date || '', draft: true }].concat(reports);
    RP.code = code; RP.list = reports; RP.cur = -1;
    RP.latest = -1;
    for (var k = 0; k < reports.length; k++) if (!reports[k].draft) { RP.latest = k; break; }
    host.innerHTML =
      '<div id="rvTop"><button type="button" class="tw-rv-btn" id="twRvBtn" hidden>📝 복습테스트 입력하기</button><div id="reviewCard" hidden></div></div>' +
      '<div id="reportView">' +
        '<div class="rw-nav" id="reportNav"></div>' +
        '<div id="reportBody">' + (reports.length ? '' : firstHtml()) + '</div>' +
        /* 지난 레포트 목록(주차별 · 최신 먼저) — 레포트 탭 아래 (20261110b) */
        (reports.filter(function (r) { return !r.draft; }).length > 1
          ? '<div class="card rp-past" id="rpPast"><h2 class="card-title">🗂️ 지난 레포트<span class="card-note">' + reports.filter(function (r) { return !r.draft; }).length + '편</span></h2>' +
              '<ul class="rp-list">' + moreList(reports.map(function (r, i) {
                if (r.draft) return '';
                return '<li><button type="button" class="rp-item" data-i="' + i + '"><span class="rp-item__week num">' + esc(reportLabel(r)) + '</span><span class="rp-item__label">레포트</span><span class="rp-item__go" aria-hidden="true">›</span></button></li>';
              }), true) + '</ul></div>'
          : '') +
      '</div>' +
      /* 「🏅 내 배지」 — 레포트 아래 · 접어 둠 · 옆에 작게 「⭐ 주간 n · 🏅 월간 n」 (078 · 20261108j → 20261109c → 20261110g) */
      '<details class="bdg-fold" id="badgeFold" hidden><summary class="bdg-fold__s">🏅 내 배지 <span class="bdg-fold__n num" id="badgeFoldSum"></span></summary><div id="badgeBox" class="bdg-host"></div></details>' +
      '<div id="reportNotes" class="rn-all" hidden>' +
        '<button type="button" class="hub-back" id="notesBack">‹ 레포트로</button>' +
        '<div class="card"><h2 class="card-title">📒 복습 노트 모음<span class="card-note">수업일 순서</span></h2><div id="reportNotesBody"></div></div>' +
      '</div>' +
      '<div id="reportOverview" hidden>' +
        '<button type="button" class="hub-back" id="reportBack">‹ 레포트로</button>' +
        '<div id="reviewHist"></div>' +
        '<div id="trendCard"></div>' +
        (reports.length
          ? '<div class="card" id="reportListCard">' +
              '<h2 class="card-title">🗓️ 수업 레포트<span class="card-note">' + reports.length + '편</span></h2>' +
              '<ul class="rp-list">' + moreList(reports.map(function (r, i) {
                return '<li><button type="button" class="rp-item' + (r.draft ? ' rp-item--draft' : '') + '" data-i="' + i + '">' +
                         '<span class="rp-item__week num">' + esc(reportLabel(r)) + '</span>' +
                         '<span class="rp-item__label">' + (r.draft ? '공개하면 이렇게 보입니다 (미리보기)' : '레포트')     /* 「10/15(목) 수업 레포트」 — 「수업 수업 레포트」로 겹치지 않게 (20261030b) */ + '</span>' +
                         (i === RP.latest ? '<span class="rp-item__new">NEW</span>' : '') +
                         '<span class="rp-item__go" aria-hidden="true">›</span>' +
                       '</button></li>';
              }), true) + '</ul>' +
            '</div>'
          : '') +
      '</div>' +
      kakaoNoteHtml() + homeGuideHtml();

    /* 앱 상자(?app=…&embed=app)는 레포트 탭을 처음 열 때 (20261217d · 가벼움) — 개인 링크는 예전처럼 바로 */
    if (global.AppHome && global.AppHome.embed) RP.later = function () { loadTrend(code); };
    else loadTrend(code);
    /* 확정된 복습 노트가 있으면 위 줄에 「복습 노트 모음」 */
    if (global.ReviewNote) notesOf(code).then(function (l) { if (l.length && RP.cur !== -1 && !document.querySelector('[data-rw-notes]')) drawReportNav(RP.cur); });
    bindArchive(host, noticeItems());
    bindFiles(host, code);

    host.addEventListener('toggle', function (e) {
      if (e.target.classList && e.target.classList.contains('tw-pastfiles') && e.target.open) loadThumbs(e.target, code);
    }, true);
    host.addEventListener('click', function (e) {
      var b = e.target.closest('.rp-item');
      if (b) {
        var rp = reports[+b.dataset.i];
        openReport(code, rp);
        if (!rp.draft) navPush('report', rp.week_start);
        return;
      }
      /* 가운데 수업일 — 공개된 수업일 목록을 작게 펼친다 */
      if (e.target.closest('#rwNow')) {
        var pick = $('#rwPick'), now = $('#rwNow');
        if (pick) { pick.hidden = !pick.hidden; now.setAttribute('aria-expanded', String(!pick.hidden)); }
        return;
      }
      /* ◀ 지난주 · 다음주 ▶ · 목록에서 고르기 — 같은 화면 안에서 수업만 바꾼다 (주소는 바꾸되 기록은 쌓지 않는다) */
      var w = e.target.closest('[data-rw]');
      if (w && !w.disabled) {
        var i = +w.dataset.rw;
        if (reports[i]) { openReport(code, reports[i]); navReplace(reports[i]); }
        return;
      }
      /* 복습 노트 — 레포트 칸 · 모음 목록에서 열기 · 모음 (20261031l) */
      var rno = e.target.closest('[data-rn-open]');
      if (rno) { openNote(code, rno.dataset.rnOpen); return; }
      if (e.target.closest('[data-rw-notes]')) { showNotesList(code); return; }
      if (e.target.closest('#notesBack')) { $('#reportNotes').hidden = true; $('#reportView').hidden = false; return; }
      if (e.target.closest('[data-rw-trend]')) {
        showReportList(); navPush('reports');
        var tc = $('#trendCard'); if (tc && tc.scrollIntoView) tc.scrollIntoView({ block: 'start' });
        return;
      }
      var tp = e.target.closest('[data-tw]');
      if (tp) {
        var k2 = indexOfWeek(tp.getAttribute('data-tw'));
        if (k2 !== -1) { openReport(code, reports[k2]); navPush('report', reports[k2].week_start); }
        return;
      }
      if (e.target.closest('[data-tw-more]')) {
        var c = $('#twLearn'); if (c) c.classList.remove('is-short');
        e.target.closest('[data-tw-more]').remove();
        return;
      }
      if (e.target.closest('#twRvBtn')) {
        $('#twRvBtn').hidden = true;
        $('#reviewCard').hidden = false;
        var rc = $('#reviewCard'); if (rc.scrollIntoView) rc.scrollIntoView({ block: 'start' });
        return;
      }
      if (e.target.closest('#reportBack')) {
        /* 레포트로 — 뒤로가기 기록이 누적 추이면 뒤로가기와 같게 */
        var hs = nav.on && history.state;
        if (hs && hs.p && hs.hub && hs.hub.v === 'reports') history.back();
        else { showLatest(); if (nav.on) history.replaceState({ hub: { v: 'week', arg: '' }, p: hs && hs.p }, '', navHash('week')); }
      }
    });
  }

  /* 누적 추이 (전체 수업 · 복습테스트 점수 그래프) */
  function showReportList() {
    var ov = $('#reportOverview'), view = $('#reportView');
    if (ov) ov.hidden = false;
    if (view) view.hidden = true;
    RP.cur = -1;
    closePlayers(null);
  }
  /* 가장 최근 공개 레포트 (레포트가 없으면 「첫 레포트는 첫 수업 날 올라옵니다」) */
  function showLatest() {
    var r = RP.list[RP.latest] || RP.list[0];
    if (r) { openReport(RP.code, r); return; }
    var ov = $('#reportOverview'), view = $('#reportView');
    if (ov) ov.hidden = true;
    if (view) view.hidden = false;
  }

  function indexOfWeek(week) {
    for (var i = 0; i < RP.list.length; i++) if (!RP.list[i].draft && RP.list[i].week_start === week) return i;
    return -1;
  }
  function navReplace(r) {
    if (!nav.on) return;
    var hh = r.draft ? navHash('week') : navHash('report', r.week_start);
    var p = history.state && history.state.p;
    history.replaceState({ hub: r.draft ? { v: 'week', arg: '' } : { v: 'report', arg: r.week_start }, p: p }, '', hh);
  }

  /* 한 줄 — ◀ 지난주 · [10/22(목) 수업 ▾] · 다음주 ▶ · 누적 추이 (목록은 최신이 앞이므로 '지난주' = 다음 칸)
     가운데를 누르면 공개된 수업일 목록. 주 시작일은 쓰지 않는다 */
  function reportNavHtml(i) {
    var L = RP.list, n = L.length;
    if (!n) return '';
    var cur = L[i] || L[0];
    var name = function (r) { return (r.draft ? '공개 전 · ' : '') + reportLabel(r); };
    /* 한 줄 (20261110f) — 「◀ 11/7(토) 수업 주간 레포트 ▶ · 과제 10/31~11/6 · 누적 추이」 */
    if (global.HubHome && global.Game) {
      var ld = lessonDateOf(cur, null), pw = ld && global.AppWeek ? AppWeek.lastWeek(ld) : null, pre = preOpen(ld), od = openDay(null);
      if (pre) pw = null;                                                        /* 첫 수업 레포트 — 과제 기간 · 누적 추이 없음 (20261228k) */
      else if (pw && od && pw.from < od) pw = { from: od, to: pw.to, lesson: pw.lesson };   /* 걸친 주 — 개강 기준일부터 */
      return '<div class="rw-one' + (global.HubShare && !PV && HubShare.btnHtml('report') ? ' rw-one--sh' : '') + '">' +
          '<button type="button" class="rw-arrow" data-rw="' + (i + 1) + '"' + (i + 1 >= n ? ' disabled' : '') + ' aria-label="지난 수업 레포트">◀</button>' +
          '<div class="rw-one__mid"><button type="button" class="rw-now num" id="rwNow" aria-haspopup="listbox" aria-expanded="false"' + (n < 2 ? ' disabled' : '') + '>' +
            esc((cur.draft ? '공개 전 · ' : '') + shortRep(cur)) + ' 주간 레포트' + (n > 1 ? '<span class="rw-caret" aria-hidden="true">▾</span>' : '') + '</button>' +
            '<span class="rw-one__p num">' + (pw ? '<span id="rwPeriod">과제 ' + esc(Lesson.md(pw.from, false) + '~' + Lesson.md(pw.to, false)) + '</span>' : '') +
            (pre ? '' : '<button type="button" class="rw-trend" data-rw-trend>누적 추이</button>') + '</span></div>' +
          '<button type="button" class="rw-arrow" data-rw="' + (i - 1) + '"' + (i - 1 < 0 ? ' disabled' : '') + ' aria-label="다음 수업 레포트">▶</button>' +
          (global.HubShare && !PV ? HubShare.btnHtml('report') : '') +          /* 공유하기 (20261110k) */
        '</div>' +
        (RN.list.length ? '<div class="rw-bar2"><button type="button" class="rw-notes" data-rw-notes>📒 복습 노트 모음</button></div>' : '') +
        (n > 1 ? '<div class="rw-pick" id="rwPick" role="listbox" aria-label="공개된 수업 레포트" hidden>' + L.map(function (r, k) {
          return '<button type="button" class="rw-pick__i num' + (k === i ? ' is-on' : '') + '" role="option" aria-selected="' + (k === i) + '" data-rw="' + k + '">' + esc(name(r)) + '</button>';
        }).join('') + '</div>' : '');
    }
    return '<div class="rw-bar">' +
             '<button type="button" class="rw-arrow" data-rw="' + (i + 1) + '"' + (i + 1 >= n ? ' disabled' : '') + ' aria-label="지난 수업 레포트">◀ 지난주</button>' +
             '<button type="button" class="rw-now num" id="rwNow" aria-haspopup="listbox" aria-expanded="false"' + (n < 2 ? ' disabled' : '') + '>' +
               esc(name(cur)) + (n > 1 ? '<span class="rw-caret" aria-hidden="true">▾</span>' : '') + '</button>' +
             '<button type="button" class="rw-arrow" data-rw="' + (i - 1) + '"' + (i - 1 < 0 ? ' disabled' : '') + ' aria-label="다음 수업 레포트">다음주 ▶</button>' +
             '<button type="button" class="rw-trend" data-rw-trend>누적 추이</button>' +
           '</div>' +
           (RN.list.length ? '<div class="rw-bar2"><button type="button" class="rw-notes" data-rw-notes>📒 복습 노트 모음</button></div>' : '') +
           (n > 1 ? '<div class="rw-pick" id="rwPick" role="listbox" aria-label="공개된 수업 레포트" hidden>' + L.map(function (r, k) {
             return '<button type="button" class="rw-pick__i num' + (k === i ? ' is-on' : '') + '" role="option" aria-selected="' + (k === i) + '" data-rw="' + k + '">' + esc(name(r)) + '</button>';
           }).join('') + '</div>' : '');
  }
  /* 맨 위 제목 「12/12 주간 레포트」 (20261217e · 팀 피드백 — 360px 한 줄 · 요일 · 「수업」 뺌) · 목록 고르기는 예전 이름 그대로 */
  function shortRep(r) {
    var ld = r && /^\d{4}-\d{2}-\d{2}/.test(r.lesson_date || '') ? r.lesson_date.slice(0, 10) : '';
    if (!ld) { var L = lessonOf(r && r.week_start); ld = L && L.date ? L.date : ''; }
    return ld ? Lesson.md(ld, false) : weekName(r && r.week_start);
  }
  function drawReportNav(i) {
    var box = $('#reportNav');
    if (box) box.innerHTML = reportNavHtml(i);
  }

  function openReport(code, r) {
    /* 홈 「새 레포트 NEW」 — 가장 최근 레포트를 열면 본 것으로 (이 기기 · 지난 레포트를 열어도 최근 것의 NEW 는 그대로 · 20261228j 새 소식 한 곳) */
    if (r && !r.draft && !PV && r === RP.list[RP.latest] && global.HubHome) { HubHome.markSeen(code, r.week_start); if (global.NewMarks) NewMarks.paint(); }
    var body = $('#reportBody');
    var ov = $('#reportOverview');
    if (ov) ov.hidden = true;
    var nb = $('#reportNotes');
    if (nb) nb.hidden = true;
    $('#reportView').hidden = false;
    closePlayers(null);
    var idx = RP.list.indexOf(r);
    if (idx === -1 && !r.draft) idx = indexOfWeek(r.week_start);
    RP.cur = idx;
    drawReportNav(idx);
    openOf(code).then(function () { if (RP.cur === idx) drawReportNav(idx); });    /* 개강 기준일을 받은 뒤 한 번 더 (첫 레포트 과제 기간 숨김 · 20261228k) */
    body.innerHTML = '<div class="empty">레포트를 불러오는 중입니다…</div>';
    window.scrollTo(0, 0);
    var mon = mondayOf(r.week_start);
    /* 그 주 복습테스트 낸 것(맞은 수 / 전체) · 미응시 (027 · 028 · 030). 함수가 없으면 레포트에 담긴 것으로 */
    if (!(mon in RVW)) {
      RVW[mon] = 'loading';
      rpc('hub_review_week', { p_code: code, p_week: mon }).then(function (list) {
        RVW[mon] = Array.isArray(list) ? list : null;
        if (RP.cur === idx && RP.data) { var s = $('#rwSum'); if (s) s.outerHTML = sumHtml(RP.r, RP.data); }
      }, function () { RVW[mon] = null; });
    }

    Promise.all([rpc('hub_report', { p_code: code, p_week: r.draft ? '__draft' : r.week_start }), openOf(code)]).then(function (x) { return x[0]; }).then(function (data) {
      if (RP.cur !== idx) return;                       /* 그 사이 다른 수업을 눌렀다 */
      if (!data) { body.innerHTML = '<div class="empty">이 레포트는 지금 볼 수 없습니다.</div>'; return; }
      RP.data = data; RP.r = r;
      try {
        body.innerHTML = reportHtml(r, data, idx === RP.latest);
      } catch (e) {
        body.innerHTML = '<div class="empty">레포트를 그리지 못했습니다.<br>선생님께 다시 확인 부탁드립니다.</div>';
        return;
      }
      if (ReportView.animate) ReportView.animate(body);
      noticeWatch(body);
      cmtCheck(code, r, idx);
      /* 오늘 수업 필기 — 그 수업일에 올라온 그 학생 필기 (없으면 칸이 없다) */
      var ld = lessonDateOf(r, data);
      if (global.Photos && Photos.lessonCard && ld) Photos.lessonCard($('#rwNotes'), code, ld);
      drawReportApp($('#rwApp'), code, r, data, idx);
      drawNote(code, r, idx);
      if (!$('#rwMogo')) body.insertAdjacentHTML('beforeend', '<div id="rwMogo"></div>');
      drawMogoWeek();
      loadThumbs(body, code);
    }).catch(function () {
      body.innerHTML = '<div class="empty">불러오지 못했습니다. 새로고침해 주세요.</div>';
    });
  }

  /* ============================================================
     누적 추이 — 출석률 · 집중도 평균 · 복습 점수 · 과제 완료율 (hub_trend · migration-016)
       공개된 레포트의 출결 · 집중도 · 필수과제율, 낸 복습 점수만. 상담 · 성적 · 금액은 없다.
       출석률 = (출석 + 지각) / 기록이 있는 주 — 그래프는 그 주까지의 누적
       집중도 평균은 결석한 주(0)를 뺀다. 과제는 필수과제 완료율 — 앱이 연결된 학생은 그 주 과제 기간의 앱 제출일 비율(app-week.js).
       점을 누르면 그 수업 레포트가 열린다. 레포트가 하나뿐이면 "레포트가 두 번 쌓이면 추이가 보입니다".
     ============================================================ */
  var TREND_INK = '#7858E8';

  function loadTrend(code) {
    var host = $('#trendCard');
    if (!host) return;
    rpc('hub_trend', { p_code: code }).then(function (t) {
      if (!t || !t.ok || !Array.isArray(t.weeks)) { host.innerHTML = ''; return; }
      t.weeks.forEach(function (w) { if (w && w.status) { if (w.lesson_date) HY_ATT[String(w.lesson_date).slice(0, 10)] = w.status; if (w.week_start) HY_ATT['w' + mondayOf(String(w.week_start).slice(0, 10))] = w.status; } });
      host.innerHTML = trendHtml(t.weeks);
      if (APP.info && APP.info.linked) appData(code).then(function (data) { if (data) host.innerHTML = trendHtml(appAdjust(t.weeks, data)); });
    }).catch(function () { host.innerHTML = ''; });   /* 016 실행 전 — 카드 없이 */
  }

  function avg(list) {
    var v = list.filter(function (x) { return x != null && !isNaN(x); });
    return v.length ? v.reduce(function (a, b) { return a + b; }, 0) / v.length : null;
  }
  function round1(x) { return Math.round(x * 10) / 10; }

  function trendSeries(weeks) {
    var present = 0, counted = 0;
    var rows = weeks.map(function (w) {
      var st = w.status === 'makeup' ? 'attend' : w.status;
      var known = st === 'attend' || st === 'late' || st === 'absent';
      if (known) { counted++; if (st !== 'absent') present++; }
      var focus = (st === 'absent' || w.focus == null || !(Number(w.focus) > 0)) ? null : Number(w.focus);
      return {
        week: w.week_start, date: w.lesson_date || '',
        att: counted ? Math.round(present / counted * 100) : null,
        focus: focus,
        review: w.review == null ? null : Number(w.review),
        reviews: w.reviews || null,
        hw: w.hw == null ? null : Math.round(Number(w.hw))
      };
    });
    /* 시험별 점수 (migration-025 — 「복습 TEST」 · 「화작문 TEST」 …) — 시험마다 따로 선을 그린다 */
    var names = [];
    rows.forEach(function (x) { Object.keys(x.reviews || {}).forEach(function (n) { if (names.indexOf(n) === -1) names.push(n); }); });
    names.sort(function (a, b) { return (a === '복습 TEST' ? 0 : 1) - (b === '복습 TEST' ? 0 : 1) || a.localeCompare(b, 'ko'); });
    rows.forEach(function (x) { names.forEach(function (n) { var v = x.reviews ? x.reviews[n] : null; x['rv:' + n] = v == null ? null : Number(v); }); });
    return { rows: rows, present: present, counted: counted, reviewNames: names };
  }

  function trendHtml(weeks) {
    var head = '<h2 class="card-title">📈 누적 추이</h2>';
    if (weeks.length < 2) return '<div class="card tr-card">' + head + '<p class="hub-muted">레포트가 두 번 쌓이면 추이가 보입니다.</p></div>';
    var S = trendSeries(weeks), rows = S.rows;
    var fAvg = avg(rows.map(function (x) { return x.focus; }));
    var rAvg = avg(rows.map(function (x) { return x.review; }));
    var hAvg = avg(rows.map(function (x) { return x.hw; }));
    var summary = [];
    if (S.counted) summary.push('출석 ' + S.present + '/' + S.counted);
    if (fAvg != null) summary.push('집중도 ' + round1(fAvg).toFixed(1));
    if (rAvg != null) summary.push('복습 평균 ' + Math.round(rAvg) + '점');
    if (hAvg != null) summary.push('과제 ' + Math.round(hAvg) + '%');

    var charts = [
      { key: 'att',    name: '출석률',    max: 100, fmt: function (v) { return v + '%'; } },
      { key: 'focus',  name: '집중도',    max: 5,   fmt: function (v) { return round1(v).toFixed(1); } },
    ].concat(S.reviewNames.length
      ? S.reviewNames.map(function (n) { return { key: 'rv:' + n, name: esc(n.replace(/ TEST$/, '')) + ' 점수', max: 100, fmt: function (v) { return Math.round(v) + '점'; } }; })
      : [{ key: 'review', name: '복습 점수', max: 100, fmt: function (v) { return Math.round(v) + '점'; } }]
    ).concat([
      { key: 'hw',     name: '과제 완료', max: 100, fmt: function (v) { return v + '%'; } }
    ]).filter(function (c) { return rows.some(function (x) { return x[c.key] != null; }); });

    return '<div class="card tr-card">' + head +
      (summary.length ? '<p class="tr-sum num">' + esc(summary.join(' · ')) + '</p>' : '') +
      '<div class="tr-grid">' + charts.map(function (c) { return miniChart(c, rows); }).join('') + '</div>' +
      '<p class="tr-hint">점을 누르면 그 수업 레포트가 열립니다</p>' +
      tableHtml(rows, charts) +
    '</div>';
  }

  function weekShort(x) {
    if (x.date && global.Lesson && Lesson.md) return Lesson.md(x.date);
    return weekName(x.week).replace(/ 수업$/, '');
  }

  /* 작은 꺾은선 — 한 줄짜리라 범례 없이, 마지막 점에만 값. 값이 빈 주는 선을 끊는다 */
  function miniChart(c, rows) {
    var W = 160, H = 64, padX = 8, top = 8, bot = 8;
    var n = rows.length;
    function X(i) { return n === 1 ? W / 2 : padX + i * (W - padX * 2) / (n - 1); }
    function Y(v) { return top + (1 - Math.max(0, Math.min(c.max, v)) / c.max) * (H - top - bot); }
    var segs = [], cur = [], last = null;
    rows.forEach(function (x, i) {
      var v = x[c.key];
      if (v == null) { if (cur.length) segs.push(cur); cur = []; return; }
      cur.push([X(i), Y(v)]);
      last = { i: i, v: v };
    });
    if (cur.length) segs.push(cur);
    var grid = [0, .5, 1].map(function (g) {
      var y = top + g * (H - top - bot);
      return '<line x1="0" x2="' + W + '" y1="' + y + '" y2="' + y + '" class="tr-gridline"/>';
    }).join('');
    var area = segs.filter(function (sg) { return sg.length > 1; }).map(function (sg) {
      return '<path class="tr-area" d="M' + sg[0][0] + ' ' + (H - bot) + ' L' + sg.map(function (p) { return p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' L') +
             ' L' + sg[sg.length - 1][0].toFixed(1) + ' ' + (H - bot) + ' Z"/>';
    }).join('');
    var lines = segs.map(function (sg) {
      return '<polyline class="tr-line" points="' + sg.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') + '"/>';
    }).join('');
    var dots = rows.map(function (x, i) {
      var v = x[c.key];
      if (v == null) return '';
      var label = weekShort(x) + ' ' + c.name + ' ' + c.fmt(v);
      return '<g class="tr-pt" data-tw="' + esc(x.week) + '" role="button" tabindex="0" aria-label="' + esc(label + ' — 레포트 열기') + '">' +
               '<title>' + esc(label) + '</title>' +
               '<circle class="tr-hit" cx="' + X(i).toFixed(1) + '" cy="' + Y(v).toFixed(1) + '" r="15"/>' +
               '<circle class="tr-dot" cx="' + X(i).toFixed(1) + '" cy="' + Y(v).toFixed(1) + '" r="4"/>' +
             '</g>';
    }).join('');
    return '<div class="tr-chart">' +
             '<div class="tr-chart__head"><span class="tr-chart__name">' + c.name + '</span>' +
               (last ? '<span class="tr-chart__val num">' + esc(c.fmt(last.v)) + '</span>' : '') + '</div>' +
             '<svg class="tr-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(c.name + ' 추이') + '"' +
               ' style="--tr-ink:' + TREND_INK + '">' + grid + area + lines + dots + '</svg>' +
           '</div>';
  }

  function tableHtml(rows, charts) {
    return '<details class="tr-table"><summary>표로 보기</summary><div class="tr-table__wrap"><table>' +
      '<thead><tr><th>주</th>' + charts.map(function (c) { return '<th>' + c.name + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.slice().reverse().map(function (x) {
        return '<tr><th><button type="button" class="tr-week" data-tw="' + esc(x.week) + '">' + esc(weekShort(x)) + '</button></th>' +
          charts.map(function (c) { var v = x[c.key]; return '<td class="num">' + (v == null ? '—' : esc(c.fmt(v))) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table></div></details>';
  }

  /* 키보드로 점을 고를 때도 */
  document.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.classList && e.target.classList.contains('tr-pt')) {
      e.preventDefault();
      e.target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }
  });

  /* ---------- 과제 상세 (예전 「앱 과제」 탭 · 20261029i) — 지금 진행 중인 주는 여기에서만 ---------- */

  /* 원형 그라데이션은 원형마다 그 svg 안에 직접(20261204g) — 화면 어딘가의 #brandGrad 가 숨은 svg 안에 있으면 크롬이 못 그려 회색 테두리만 보이던 것 */
  var RING_N = 0;
  function ring(value, label) {
    var v = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
    var R = 45, C = 2 * Math.PI * R, gid = 'rcg' + (++RING_N);
    return '<div class="rate-circle-wrapper' + (v === 0 ? ' is-zero' : '') + '">' +
             '<div class="rate-circle">' +
               '<svg viewBox="0 0 110 110" aria-hidden="true" focusable="false">' +
                 '<defs><linearGradient id="' + gid + '" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="#9A82F0"/><stop offset="100%" stop-color="#5B42D6"/></linearGradient></defs>' +
                 '<circle class="rate-circle-bg" cx="55" cy="55" r="' + R + '" fill="none" stroke-width="10"/>' +
                 '<circle class="rate-circle-fill" cx="55" cy="55" r="' + R + '" fill="none" stroke-width="10"' + (v === 0 ? '' : ' style="stroke:url(#' + gid + ')"') +
                   ' stroke-dasharray="' + C.toFixed(2) + '" stroke-dashoffset="' + C.toFixed(2) + '"' +
                   ' data-offset="' + (C - v / 100 * C).toFixed(2) + '"/>' +
               '</svg>' +
               '<div class="rate-num num">' + v + '<small>%</small></div>' +
             '</div>' +
             '<div class="rate-label">' + esc(label) + '</div>' +
           '</div>';
  }

  var CAL_LABEL = { onTime: '정시 제출', late: '지각 제출', none: '미제출', exempt: '면제', today: '오늘 — 밤 12시 마감 전', wait: '집계 중 — 앱 기록을 아직 받지 못한 날' };
  var CAL_SYM = { onTime: '●', late: '△', none: '✕' };   /* 7일 과제표와 같은 기호 (20261102d) */

  function categoriesHtml(list) {
    if (!list.length) return '';
    return list.slice().sort(function (a, b) { return b.rate - a.rate; }).map(function (c) {
      return '<div class="test-item">' +
               '<div class="test-header">' +
                 '<span class="test-name">' + esc(c.name) +
                   (c.count ? '<span class="test-badge">' + c.count + '회</span>' : '') + '</span>' +
                 '<span class="test-score-text num">' + c.rate + ' <small>%</small></span>' +
               '</div>' +
               '<div class="progress-bar"><div class="progress-fill' + genreCls(c.name) + '" data-width="' + c.rate + '"></div></div>' +
             '</div>';
    }).join('');
  }
  /* 독서 · 문학 두 색 — 지문 칩과 영역별 막대가 같이 쓴다 (20261106f) */
  function genreCls(name) { var g = window.AppWeek && AppWeek.genreOf ? AppWeek.genreOf(name) : ''; return g ? ' is-' + g : ''; }

  /* ============================================================
     과제 상세 — 앱이 주는 세부 기록을 모두 (20261030a). 레포트는 큰 흐름만, 여기는 자세히.
       app-report 함수가 넘기는 것만 쓴다 (없는 것은 만들어 내지 않는다):
         stats(전체 누적 %) · calendar(과제 날짜 · 정시/늦게/미제출) · lectures(차시 제목 · 강의 영상 n/n · 차시 과제 n/n)
         history(과제 제목 · 제출 시각 · 지각 · 정답률) · categories(영역 이름 · 정답률 · 횟수 — 앱이 전체 기간만 준다)
       기간 고르기 「지난 일주일 · 이번 달 · 전체」 — 요약 칸 · 날짜별 과제가 바뀐다 (영역별 정답률 · 차시별 진도는 전체 기간)
       문항별 정오 · 오답 문항 · 풀이 시간 · 시청 시간(분)은 앱이 주지 않아 화면에 없다
     ============================================================ */
  var APD = { period: 'week' };
  var PERIODS = [['week', '지난 일주일'], ['month', '이번 달'], ['all', '전체']];
  function isDay(x) { return /^\d{4}-\d{2}-\d{2}$/.test(String(x || '')); }

  /* 기간 — 지난 일주일 = 오늘까지 7일 · 이번 달 = 1일부터 오늘 · 전체 = 앱 기록 첫날부터 오늘 */
  function periodRange(d, key) {
    var t = todayISO();
    if (key === 'week') return { from: plusDays(t, -6), to: t };
    if (key === 'month') return { from: t.slice(0, 8) + '01', to: t };
    var first = (global.AppWeek && AppWeek.startOf) ? AppWeek.startOf(d) : '';
    (d.history || []).forEach(function (h) { var x = String(h.submittedAt || '').slice(0, 10); if (isDay(x) && (!first || x < first)) first = x; });
    var od = openDay(d);
    if (od && (!first || first < od) && od <= t) first = od;                 /* 개강 기준일부터 (20261228k) */
    return { from: first || t, to: t };
  }

  /* 과제 날짜마다 — 앱 달력의 그날 상태 · 그날 차시(강의 영상) · 그 차시 과제 기록
     토 · 일은 앱 기록이 없어도 늘 「주중 복습」 줄 (weekend · 제출 기록이 있으면 ✓ · 요약 칸에서는 세지 않는다 · 20261030d) */
  function appDays(d, from, to) {
    d = AppWeek.normalize ? AppWeek.normalize(d) : d;           /* 과제 날짜로 맞춘 달력 (요약 · 요일 칸과 같은 정시 기준 · 20261031y) */
    var t = todayISO(), lec = {}, byOrder = AppWeek.orderDays ? AppWeek.orderDays(d) : {}, days = {};
    var so = /^\d{4}-\d{2}-\d{2}/.test(String(d.startOn || '')) ? String(d.startOn).slice(0, 10) : '';   /* 수강 시작 전 날 — 미제출로 안 셈 (20261227m) */
    if (so && so > from) from = so;
    for (var wd = from, k = 0; wd <= to && wd <= t && k < 400; wd = plusDays(wd, 1), k++) {
      if (AppWeek.isWeekend(wd)) days[wd] = { date: wd, status: 'wk', weekend: true, lecture: null, items: [] };
    }
    (d.lectures || []).forEach(function (l) { if (l && l.order) lec[l.order] = l; });
    (d.calendar || []).forEach(function (c) {
      if (!c || !isDay(c.date) || c.date < from || c.date > to || c.date > t) return;
      if (AppWeek.restDay && AppWeek.restDay(d, c)) return;                 /* 쉬는 날(앱 달력 강 번호 0) — 날짜별 과제 · 기간 요약에서 뺌 (20261229b) */
      if (AppWeek.noHw && AppWeek.noHw(c)) return;                          /* 20270102a — 과제 없는 칸(강 번호 0 · none)은 미제출 아님(AppWeek.noHw 한 곳) */
      var we = AppWeek.isWeekend(c.date);
      days[c.date] = { date: c.date, status: we ? (c.status === 'onTime' || c.status === 'late' ? 'wkDone' : 'wk') : c.date === t && c.status === 'none' ? 'today' : c.status, weekend: we,
                       lecture: c.order ? lec[c.order] || null : null, items: [] };
      if (c.order) byOrder[c.order] = c.date;
    });
    /* 20261207a — 그날 숙제는 NoteStats.hwItems 한 곳(같은 과제 한 건 · 겸반 둘째 반 · 오늘 안 낸 것은 「마감 전」 · 반 꼬리표) · 없으면 예전 */
    var NS = global.NoteStats, xs = NS && NS.hwItems ? NS.hwItems(d, t).filter(function (x) { return !x.synth && x.st !== 'future' && !(x.st === 'wk'); }) : null;
    (xs || (d.history || d.recent || []).map(function (h) { return h ? { h: h, date: AppWeek.hwDateOf ? AppWeek.hwDateOf(h, byOrder).date : String(h.submittedAt || '').slice(0, 10) } : null; })).forEach(function (x) {
      if (!x) return;
      var h = x.h, day = x.date;
      if (!isDay(day) || day < from || day > to) return;
      if (!days[day]) days[day] = { date: day, status: x.st === 'pend' ? 'today' : x.st === 'none' ? 'none' : x.st === 'wait' ? 'wait' : AppWeek.lateOf(h, day) ? 'late' : 'onTime', weekend: AppWeek.isWeekend(day), lecture: h.order ? lec[h.order] || null : null, items: [] };
      if (days[day].weekend) days[day].status = h.submittedAt ? 'wkDone' : days[day].status;
      else if (x.st === 'pend') days[day].status = 'today';                /* 오늘 안 낸 숙제가 있으면 머리줄도 「오늘 · 마감 전」 */
      days[day].items.push(h);
      (days[day].meta = days[day].meta || []).push({ st: x.st || '', cls: x.cls || '' });
    });
    return Object.keys(days).sort().reverse().map(function (k) { return days[k]; });
  }

  function hhmm(iso) {
    var m = /T(\d{2}):(\d{2})/.exec(String(iso || ''));
    return m ? m[1] + ':' + m[2] : '';
  }
  /* 정답률 표기 (20261106e) — 진행률로 오해하지 않게. 맞힌 수 · 문제 수를 앱이 주면 「정답 3/4 75%」, 모르면 「정답률 75%」
     (75% 에서 3/4 를 짐작하지 않는다 — 6/8 일 수도 있다) */
  function rateOf(h) {
    var c = h && h.correct, n = h && h.total;
    if (typeof c === 'number' && typeof n === 'number' && n > 0 && c >= 0 && c <= n) return { c: c, n: n, pct: h.correctRate != null ? Number(h.correctRate) : Math.round(c / n * 100) };
    return h && h.correctRate != null ? { pct: Number(h.correctRate) } : null;
  }
  function rateText(c, n, pct) { return c != null ? '정답 ' + c + '/' + n + ' <small>' + pct + '%</small>' : '정답률 ' + pct + '%'; }
  /* 날짜 줄 — 그날 과제가 모두 문제 수를 알면 합쳐서, 아니면 평균 정답률 */
  function dayRateHtml(items) {
    var rs = items.map(rateOf).filter(Boolean);
    if (!rs.length) return '';
    if (rs.every(function (r) { return r.c != null; })) {
      var c = rs.reduce(function (a, r) { return a + r.c; }, 0), n = rs.reduce(function (a, r) { return a + r.n; }, 0);
      return rateText(c, n, Math.round(c / n * 100));
    }
    return rateText(null, null, rateAvg(items));
  }
  /* 파트 칩 · 날짜 줄 (20261106f) */
  function partOfItem(h) { return window.AppWeek && AppWeek.partOf ? AppWeek.partOf(h && h.title) : null; }
  function chipHtml(p) { return '<span class="ap-part ap-part--' + p.genre + '">' + esc(p.part) + '</span>'; }
  /* 하나면 「과학기술 · 정답 3/4」 · 여럿이면 파트 이름만 (정답률은 지문 줄) · 파트를 모르면 '' (예전처럼) */
  function dayPartHtml(items) {
    var ps = items.map(partOfItem).filter(Boolean);
    if (!ps.length) return '';
    if (items.length === 1) { var r = dayRateHtml(items); return '<span class="ap-day__parts">' + chipHtml(ps[0]) + (r ? '<span class="ap-day__sep" aria-hidden="true">·</span><span class="ap-day__r num">' + r + '</span>' : '') + '</span>'; }
    var seen = {};
    return '<span class="ap-day__parts">' + ps.filter(function (p) { if (seen[p.part]) return false; seen[p.part] = 1; return true; }).map(chipHtml).join('') + '</span>';
  }
  function itemRateHtml(h) { var r = rateOf(h); return r ? rateText(r.c, r.n, r.pct) : ''; }
  function rateAvg(items) {
    var r = items.filter(function (h) { return h.correctRate != null; }).map(function (h) { return Number(h.correctRate); });
    return r.length ? Math.round(r.reduce(function (a, b) { return a + b; }, 0) / r.length) : null;
  }

  /* 기간 요약 칸 — 과제 제출 · 정시 · 늦게 · 미제출 · 평균 정답률 · 강의 시청 */
  /* rn(온라인) — { label: 「지난 일주일 정답률」, v: NoteStats.rateIn } · 기간 이름 · 분석 탭과 같은 식 (20261205a) · 현강은 예전 그대로 */
  function apSumHtml(list, rn) {
    var all = list, on = 0, late = 0, none = 0, lecN = 0, lecDone = 0, items = [];
    all.forEach(function (x) { items = items.concat(x.items); });
    list = list.filter(function (x) { return !x.weekend && x.status !== 'exempt'; });      /* 토 · 일(주중 복습) · 면제한 날은 제출 · 정시 · 강의 수에 넣지 않는다 */
    var tday = todayISO();
    list.forEach(function (x) {
      var seen = !!x.lecture && x.lecture.videosTotal > 0 && x.lecture.videosDone >= x.lecture.videosTotal;
      if (x.lecture && x.lecture.videosTotal > 0 && !(x.date === tday && !seen)) { lecN++; if (seen) lecDone++; }
    });
    list = list.filter(function (x) { return x.status !== 'today'; });                     /* 오늘 — 마감 전 · 아직이면 세지 않는다 (20261031v) */
    var n = list.length;
    list.forEach(function (x) {
      if (x.status === 'onTime') on++; else if (x.status === 'late') late++; else none++;
    });
    if (!n) return '<p class="awb-wait">이 기간에는 과제가 없었습니다</p>';
    var avg = rn ? rn.v : rateAvg(items);
    var t = function (k, v, sub) { return '<div class="ap-stat"><div class="ap-stat__k">' + k + '</div><div class="ap-stat__v num">' + v + '</div>' + (sub ? '<div class="ap-stat__s">' + sub + '</div>' : '') + '</div>'; };
    return '<div class="ap-stats">' +
      t('과제 제출', (on + late) + '<small>/' + n + '일</small>', pctOf(on + late, n) + '%') +
      t('정시 · 지각', on + '<small> · </small>' + late, none ? '미제출 ' + none + '일' : '미제출 없음') +
      t(rn ? esc(rn.label) : '평균 정답률', avg == null ? '—' : avg + '<small>%</small>', items.length ? '과제 ' + items.length + '개' : '') +
      (AppWeek.vid2 && AppWeek.vid2()
        ? t('영상 시청', lecN ? lecDone + '<small>/' + lecN + '일</small>' : '—', lecN ? pctOf(lecDone, lecN) + '% · 앱에서 영상을 연 기록 기준' : '')   /* 20261203c 스위치 vid2 — 같은 수(날짜별) · 글자만 */
        : t('🎬 영상 열어 봄', lecN ? lecDone + '<small>/' + lecN + '강</small>' : '—', lecN ? pctOf(lecDone, lecN) + '% · 강 기준' : '')) +   /* 20261130a — 날짜가 아니라 강 기준 · 계산 그대로 */
    '</div>';
  }

  /* 영역별 정답률 막대 + 자주 틀리는 영역 TOP 3 (정답률이 낮은 순)
     20261215a — 「기타」 · 분류 없음 영역은 순위에서 빼고(막대 목록에는 그대로) · 틀린 적 있는 영역(정답률 100% 미만)만 */
  function catRanked(c) {
    var n = String((c && c.name) || '').replace(/\s+/g, '');
    if (!n || /^(기타|분류없음|미분류|없음)$/.test(n)) return false;
    return !(global.Ability && Ability.groupOf && Ability.groupOf(n, n) === '기타');
  }
  /* 20261227m — 🎯 영역별 정답률을 문항 단위 누적으로(원장 결정 · 온라인 「파트별 정답률」과 같은 셈)
     지난 앱 반 기록(data.old · 분기마다 새 앱 반으로 옮겨도 이어짐) + 지금 기록 · 같은 제출은 한 번만 · 파트(정답 k / 문항 n)를 영역별로 더함
     파트 값이 하나도 없으면(예전 기록) 앱이 보낸 영역 값 그대로 */
  function cumCats(d) {
    if (!d) return null;
    var seen = {}, by = {}, order = [], any = false;
    [].concat((d.old && d.old.history) || [], d.history || d.recent || []).forEach(function (h) {
      if (!h || !Array.isArray(h.parts)) return;
      var key = (h.id != null ? 'i' + h.id : 't' + (h.title || '')) + '|' + (h.submittedAt || '');
      if (seen[key]) return;
      seen[key] = 1;
      var hit = {};
      h.parts.forEach(function (p) {
        if (!p || !(+p.n > 0)) return;
        var nm = String(p.c || '기타').trim() || '기타', b = by[nm];
        if (!b) { b = by[nm] = { k: 0, n: 0, cnt: 0 }; order.push(nm); }
        b.k += Math.max(0, Math.min(+p.k || 0, +p.n)); b.n += +p.n; any = true;
        if (!hit[nm]) { hit[nm] = 1; b.cnt++; }
      });
    });
    if (!any) return null;
    return order.map(function (nm) { var b = by[nm]; return { name: nm, rate: Math.round(b.k / b.n * 100), count: b.cnt, k: b.k, n: b.n }; });
  }
  function catsOf(d) { return cumCats(d) || (d && d.categories) || []; }
  function apCatsHtml(cats, id) {
    if (!cats.length) return '';
    var cum = cats.some(function (c) { return c.n != null; });
    var low = cats.filter(function (c) { return (c.count == null || c.count > 0) && catRanked(c) && +c.rate < 100; }).slice().sort(function (a, b) { return a.rate - b.rate; }).slice(0, 3);
    return '<div class="card ap-cats"' + (id ? ' id="' + id + '"' : '') + '><h2 class="card-title">🎯 영역별 정답률<span class="card-note">' + (cum ? '지금까지 누적' : '전체 기간') + '</span></h2>' +
      (cats.length > 1 && low.length ? '<div class="ap-top"><div class="ap-top__t">자주 틀리는 영역 TOP ' + low.length + '</div><ol class="ap-top__list">' + low.map(function (c) {
        return '<li><b>' + esc(c.name) + '</b> <span class="num">' + c.rate + '%</span>' + (c.n != null ? ' <span class="ap-muted num">' + c.k + '/' + c.n + '문항</span>' : c.count ? ' <span class="ap-muted num">' + c.count + '회</span>' : '') + '</li>';
      }).join('') + '</ol></div>' : '') +
      categoriesHtml(cats) +
      (cum ? '<p class="ap-muted ap-cats__note">지난 앱 반 기록까지 문항 단위로 더한 값이에요</p>' : '') + '</div>';
  }

  var AP_ST = { onTime: ['정시', 'app-tag'], late: ['지각', 'app-tag app-tag--late'], none: ['미제출', 'app-tag app-tag--none'],
                exempt: ['면제', 'app-tag app-tag--wk'], today: ['오늘 · 마감 전', 'app-tag app-tag--wk'], wait: ['집계 중', 'app-tag app-tag--wait'],
                wk: ['주말 · 세지 않음', 'app-tag app-tag--wk'], wkDone: ['주말 · 냄 ✓', 'app-tag app-tag--wk app-tag--wkdone'] };
  /* 날짜별 과제 — 펼치면 그날 과제마다 제목 · 제출 시각 · 정답률, 그날 강의 영상 */
  function apDaysHtml(list) {
    list = list.filter(function (x) { return !x.weekend; });          /* 평일만 (20261217e · 팀 피드백) — 토 · 일 줄 없음 · 숫자(apSumHtml)는 그대로 */
    if (!list.length) return '';
    var nWeek = list.filter(function (x) { return !x.weekend; }).length;
    /* 처음 펼치는 줄 = 가장 최근 평일 과제 (없으면 맨 위) */
    var openAt = Math.max(0, list.findIndex(function (x) { return !x.weekend || x.items.length; }));
    return '<div class="card ap-days"><h2 class="card-title">날짜별 과제<span class="card-note">' + (nWeek ? '과제 ' + nWeek + '일' : '') + '</span></h2>' +
      list.map(function (x, i) {
        /* 머리줄 「10/29(목) · 정시 · 정답 3/4 75%」(문제 수를 모르면 「정답률 75%」) — 과제 날짜 칸 · 정시 기준은 과제 요약과 같다 · 개수는 하루 2개 이상일 때만 (20261031y) */
        var st = AP_ST[x.status] || AP_ST.none, dr = dayRateHtml(x.items), dp = dayPartHtml(x.items), L = x.lecture;
        return '<details class="ap-day' + (x.weekend ? ' ap-day--wk' : '') + '"' + (i === openAt ? ' open' : '') + '><summary>' +
            '<span class="ap-day__d num">' + esc(Lesson.md(x.date)) + '</span>' +
            dp + '<span class="' + st[1] + '">' + st[0] + '</span>' +
            (dr && !dp ? '<span class="ap-day__r num">' + dr + '</span>' : '') +
            (x.items.length >= 2 ? '<span class="ap-muted">과제 ' + x.items.length + '개</span>' : '') +
            (global.HwCard ? x.items.map(HwCard.chipHtml).join('') : '') +            /* 오답정리 · 지문 장악 점수 (20261121a) */
          '</summary><div class="ap-day__body">' +
            (x.items.length ? '<ul class="app-recent">' + x.items.map(function (h, j) {
              var late = h.norec ? !!h.late : AppWeek.lateOf ? AppWeek.lateOf(h, x.date) : !!h.late, sub = AppWeek.kstDay ? AppWeek.kstDay(h.submittedAt) : String(h.submittedAt || '').slice(0, 10);
              var mt = (x.meta && x.meta[j]) || {}, ct = mt.cls ? '<span class="app-tag app-tag--cls">' + esc(mt.cls) + '</span>' : '';     /* 20261207a — 겸반 반 꼬리표 */
              var tag = ct + (h.norec ? (late ? '<span class="app-tag app-tag--late">지각</span>' : '<span class="app-tag">정시</span>') + '<span class="ap-muted">앱 기록 없음</span>' : !h.submittedAt ? (mt.st === 'pend' || x.status === 'today' ? '<span class="app-tag app-tag--wk">마감 전</span>' : mt.st === 'wait' || x.status === 'wait' ? '<span class="app-tag app-tag--wait" title="' + esc(CAL_LABEL.wait) + '">집계 중</span>' : '<span class="app-tag app-tag--none">미제출</span>') : late ? '<span class="app-tag app-tag--late">지각' + (isDay(sub) ? ' · ' + esc(Lesson.md(sub, false)) + ' 제출' : '') + '</span>' : '<span class="app-tag">정시</span>');
              var rate = itemRateHtml(h) ? '<span class="app-recent__rate num">' + itemRateHtml(h) + '</span>' : '';
              /* 파트를 알면 — [과학기술] 정답 3/4 … 정시 / 아래 줄에 지문 제목 작게 (20261106f) · 모르면 예전 한 줄 */
              var pt = partOfItem(h);
              if (pt) return '<li class="app-recent__row app-recent__row--part"><span class="app-recent__top">' + chipHtml(pt) + rate + '<span class="app-recent__tag">' + tag + '</span></span>' +
                (pt.rest ? '<span class="app-recent__sub" title="' + esc(pt.rest) + '">' + esc(pt.rest) + '</span>' : '') + '</li>';
              return '<li class="app-recent__row">' +
                '<span class="app-recent__title">' + esc(AppWeek.cleanTitle ? AppWeek.cleanTitle(h.title || '과제') : (h.title || '과제')) + '</span>' +
                tag + rate +
              '</li>';
            }).join('') + '</ul>' : '<p class="ap-muted">' + (x.weekend ? '과제 없는 주말입니다 (주말 어휘 · 복습 · 제출 수에 넣지 않아요)' : x.status === 'exempt' ? '면제한 날입니다 (제출 수에 넣지 않아요)' : x.status === 'today' ? '오늘은 밤 12시 마감 전이에요 (아직 세지 않아요)' : x.status === 'wait' ? '집계 중이에요 — 앱 기록을 아직 받지 못한 날이라 제출 수에 넣지 않아요' : x.status === 'none' ? '제출한 과제가 없습니다' : '과제 기록이 없습니다') + '</p>') +
            /* 그 아래 — 그날 하루 활동 타임라인 + 숙제 한 건 카드 (20261121a · 예전 한 줄 목록은 그대로) */
            (global.HwCard && APD.data && x.items.length ? HwCard.dayHtml(APD.data, x.date, { noVid: true }) : '') +   /* 🎬 은 바로 아래 한 줄(20261130b) */
            /* 🎬 앱 강의 영상 — 📝 과제와 섞지 않고 따로 · 강 기준(날짜 아님) · 20261130a */
            (L && L.videosTotal ? (AppWeek.vid2 && AppWeek.vid2()
              ? '<p class="ap-lec">영상 ' + (L.videosDone >= L.videosTotal ? '<b>✓ 시청</b>' : x.date === todayISO() ? '<b>오늘</b>' : '<b class="ap-lec--no">✕ 미시청</b>') + ' <small>앱에서 영상을 연 기록 기준</small></p>'
              : '<p class="ap-lec">🎬 이 날 숙제의 강의 영상 열어 봄 <b class="num">' + L.videosDone + '/' + L.videosTotal + '</b> <small>강 기준 · ' + esc(AppWeek.VID_NOTE || '') + '</small></p>') : '') +
          '</div></details>';
      }).join('') + '</div>';
  }

  /* 차시별 진도 — 차시 제목 · 강의 영상 n/n · 차시 과제 n/n (정시 n) */
  /* 20261229h (현강 화면 · d 를 주면) — 이번 수업 마감 강이 위(마감 가까운 순 · 20261229i 기간 = 마감 기간 duePeriod · 문법 영상 한 줄과 같음 · 일정을 모르면 월 ~ 일) · 「1일 1지문」 · 「문법」 나눔 · 지난 · 다음 차시는 접기 · 문법은 영상 열어 봄만
     마감 = 1일 1지문은 앱 달력에서 그 강 번호가 걸린 날 · 문법은 앱 제목의 「n/n까지」(AppCls.dueOf) · 표(ap-table)는 그대로 */
  function apLecGroupHtml(name, rows, hw, p) {
    if (!rows.length) return '';
    var mon = p.from, sun = p.to;
    var cur = rows.filter(function (x) { return x.due && x.due >= mon && x.due <= sun; }).sort(function (a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : 0; });
    var past = rows.filter(function (x) { return !x.due || x.due < mon; }).sort(function (a, b) { return (b.due || '') < (a.due || '') ? -1 : (b.due || '') > (a.due || '') ? 1 : (b.l.order || 0) - (a.l.order || 0); });
    var next = rows.filter(function (x) { return x.due && x.due > sun; }).sort(function (a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : 0; });
    var tb = function (xs) {
      return '<table class="ap-table"><thead><tr><th>차시</th><th>영상 열어 봄</th>' + (hw ? '<th>과제</th>' : '') + '<th>마감</th></tr></thead><tbody>' + xs.map(function (x) {
        var l = x.l;
        return '<tr><td>' + esc(l.title || '') + '</td><td class="num">' + (l.videosTotal ? l.videosDone + '/' + l.videosTotal : '—') + '</td>' +
          (hw ? '<td class="num">' + (l.hwTotal ? l.hwSubmitted + '/' + l.hwTotal + (l.hwOnTime < l.hwSubmitted ? ' <span class="ap-muted">(정시 ' + l.hwOnTime + ')</span>' : '') : '—') + '</td>' : '') +
          '<td class="num">' + (x.due ? esc(Lesson.md(x.due, true)) : '—') + '</td></tr>';
      }).join('') + '</tbody></table>';
    };
    return '<div class="ap-lecs__g"><h3 class="ap-lecs__h">' + esc(name) + (hw ? '' : ' <small>영상 열어 봄만 · 과제 셈 안 함</small>') + '</h3>' +
      (cur.length ? tb(cur) : '<p class="ap-muted">' + (p.next ? '다음 수업까지' : '이번 주') + ' 마감인 차시가 없어요</p>') +
      (next.length ? '<details class="ap-lecs__more"><summary>다음 차시 ' + next.length + '개</summary>' + tb(next) + '</details>' : '') +
      (past.length ? '<details class="ap-lecs__more"><summary>지난 차시 ' + past.length + '개</summary>' + tb(past) + '</details>' : '') + '</div>';
  }
  function apLecturesHtml(list, d, L) {
    if (d && !MODE.online) {
      var t0 = todayISO(), m0 = mondayOf(t0), p = duePeriod(L) || { from: m0, to: plusDays(m0, 6), next: '' };
      var byO = {};
      (d.calendar || []).forEach(function (c) { if (c && +c.order > 0 && (!byO[c.order] || c.date > byO[c.order])) byO[c.order] = c.date; });
      var ok = function (l) { return l && (l.title || l.order); };
      var main = (list || []).filter(ok).map(function (l) { return { l: l, due: byO[l.order] || '' }; });
      var sp = d.sp && global.AppCls ? (d.sp.lectures || []).filter(ok).map(function (l) { return { l: l, due: AppCls.dueOf(l, d.sp, todayISO()) }; }) : [];
      if (!main.length && !sp.length) return '';
      return '<details class="card ap-lecs" open><summary class="card-title">차시별 진도</summary>' +
        apLecGroupHtml('1일 1지문', main, true, p) + apLecGroupHtml('문법', sp, false, p) + '</details>';
    }
    list = (list || []).filter(function (l) { return l && (l.title || l.order); }).slice().sort(function (a, b) { return (b.order || 0) - (a.order || 0); });
    if (!list.length) return '';
    /* 20261217g — 「n차시 · 눌러서 펼치기」 안내 없음(펼치기 그대로) · 이모지 없이 글자 */
    return '<details class="card ap-lecs"><summary class="card-title">차시별 진도</summary>' +
      '<table class="ap-table"><thead><tr><th>차시</th><th>영상 열어 봄</th><th>과제</th></tr></thead><tbody>' +
      list.map(function (l) {
        return '<tr><td>' + esc(l.title || '') + '</td>' +
          '<td class="num">' + (l.videosTotal ? l.videosDone + '/' + l.videosTotal : '—') + '</td>' +
          '<td class="num">' + (l.hwTotal ? l.hwSubmitted + '/' + l.hwTotal + (l.hwOnTime < l.hwSubmitted ? ' <span class="ap-muted">(정시 ' + l.hwOnTime + ')</span>' : '') : '—') + '</td></tr>';
      }).join('') + '</tbody></table></details>';
  }

  function apDetailHtml(d) {
    var hadApd = !!APD.data;
    APD.data = AppWeek.normalize ? AppWeek.normalize(d) : d;            /* 날짜를 펼치면 그날 하루 활동 · 숙제 카드 (20261121a) */
    if (!hadApd) setTimeout(paintPast, 0);                                /* 「같이 듣는 반」에서 등록 확인 필요 반 빼기 — 앱 기록이 처음 들어오면 한 번 다시 (20261208d) */
    var r = periodRange(d, APD.period), list = appDays(d, r.from, r.to);
    return '<div class="card ap-period">' +
        '<h2 class="card-title">📊 기간별 기록</h2>' +
        '<div class="ap-seg" role="group" aria-label="기간">' + PERIODS.map(function (p) {
          return '<button type="button" class="ap-seg__b' + (p[0] === APD.period ? ' is-on' : '') + '" data-ap-period="' + p[0] + '" aria-pressed="' + (p[0] === APD.period) + '">' + p[1] + '</button>';
        }).join('') + '</div>' +
        '<p class="awb-sub">' + esc(Lesson.md(r.from, false) + ' ~ ' + Lesson.md(r.to, false)) + '</p>' +
        apSumHtml(list, global.NoteStats ? {   /* 20261227l — 현강도(온라인 → 현강 반영) */ label: ((PERIODS.filter(function (p) { return p[0] === APD.period; })[0] || [])[1] || '이 기간') + ' 정답률', v: NoteStats.rateIn(d, r.from, r.to) } : null) +
      '</div>' +
      apDaysHtml(list);
  }

  /* 코치룸 미리보기에서만 — 앱이 실제로 보내는 항목 이름 (app-report 의 shape · 값은 없다) */
  function apShapeHtml(d) {
    if (!PV || !d.shape) return '';
    var sh = d.shape;
    return '<details class="card ap-shape"><summary class="card-title">🔎 앱이 보내는 항목 이름<span class="card-note">코치룸 미리보기에서만</span></summary><ul>' +
      Object.keys(sh).map(function (k) { return '<li><b>' + esc(k) + '</b> ' + esc([].concat(sh[k] || []).join(', ')) + '</li>'; }).join('') + '</ul></details>';
  }

  /* 「앱에서 자세히 보기 ↗」 (20261031n) — 과제 상세 탭 맨 위(차분한 안내 한 줄 + 버튼) · 레포트 과제 요약 아래(작은 글씨 한 줄)
     공유 링크가 없는 학생은 아무것도 그리지 않는다. 반짝임 같은 효과는 넣지 않는다 */
  /* 앱 링크 카드 (20261204e) — 「레포트」라는 말은 안 씀(러닝노트가 레포트) · 학생 · 학부모 같은 화면
     제목 「{지금 반의 달}월 과제 원본」 · 큰 버튼 「{달}월 제출 과제 전부 보기 ↗」(지금 반 토큰) · 달은 반 시작일 기준(모르면 달 없이)
     아래 한 줄 「지난 달 과제」 + 「11월 ↗」 작은 버튼 — 최근 3개 · 나머지 「더 보기 ▾」 · 토큰 없는 반은 안 보임 */
  var APP_MORE = '학생이 직접 푼 과제를 앱 화면 그대로 볼 수 있어요';   /* 20261204i — 이름 「풀이 흔적」으로 통일 */
  /* 카드 달 이름 — 월별 반 「12월 」 · 시즌 반 「파이널 VOL.1 」(짧은 반 이름) · 모르면 '' (월별 마라톤 기간 규칙 · 20261204f) */
  function nowM() {
    if (END) return END.name + ' ';                                       /* 끝난 반 완주 기록 — 「반 이름 풀이 흔적」 (20261216c) */
    if (PAST.m) return PAST.m + '월 ';
    var sn = PAST.name && global.OnlineRun && OnlineRun.shortName ? OnlineRun.shortName(PAST.name, null) : '';
    return sn ? sn + ' ' : '';
  }
  function appMoreHtml(app, small, warn) {
    if (!PV && global.AppMode && global.AppMode.on) return '';         /* 앱 안 모드 — 이미 앱 안이라 그리지 않음 (20261204b) */
    if (!(app && app.linked && app.share_url)) return small || !(pastL().length || pastSplit().now.length) ? '' : '<div class="ap-more ap-more--past"><div class="ap-more__t"><b class="ap-more__h">지난 달 풀이 흔적</b><p>' + APP_MORE + '</p></div>' + pastHtml() + '</div>';
    return appMoreOne(app, small, warn);
  }
  function appMoreOne(app, small, warn) {
    var url = esc(safeUrl(app.share_url));
    /* 링크가 만료됐을 때 — 코치룸 미리보기에서만 주황 점 · 「링크가 만료됐을 수 있습니다 · 링크 바꾸기」(코치룸 과제 칩 아래에서) */
    if (warn && PV) {
      return '<div class="ap-more ap-more--warn"><p class="ap-more__t"><i class="ap-more__dot" aria-hidden="true"></i>링크가 만료됐을 수 있습니다 · 코치룸 과제 칩의 [링크 바꾸기]에서 새 링크를 넣어 주세요</p>' +
        '<a class="hub-btn hub-btn--ghost ap-more__btn" href="' + url + '" target="_blank" rel="noopener">그래도 앱에서 열기 ↗</a></div>';
    }
    return small
      ? '<p class="ap-more ap-more--sm"><span>' + APP_MORE + '</span> <a class="ap-more__btn" href="' + url + '" target="_blank" rel="noopener">' + nowM() + '풀이 흔적 보기 ↗</a></p>'
      : '<div class="ap-more"><div class="ap-more__t"><b class="ap-more__h" data-ap-title>' + nowM() + '풀이 흔적</b><p>' + APP_MORE + '</p></div>' +
        '<a class="hub-btn ap-more__btn" href="' + url + '" target="_blank" rel="noopener" data-ap-now>' + nowM() + '풀이 흔적 보기 ↗</a>' + pastHtml() + '</div>';
  }

  /* 20261227l — 온라인 「기록」 탭에만 있던 칸을 현강 과제 탭 맨 아래에 더하기만 (온라인 → 현강 반영 · 현강 칸 순서 · 내용은 그대로)
     🗂️ 이번 달 활동 한눈에(요약만 — 숙제 카드 목록은 위 「날짜별 과제」와 겹쳐서 뺌) · 🌱 나의 성장(지난 달과 비교) · 학부모 링크만 💬 선생님 피드백 */
  function hyeonMoreHtml(d, o) {
    if (!global.OnlineRun) return '';
    var t = todayISO(), out = '';
    try { if (OnlineRun.growthHtml) out += OnlineRun.growthHtml(d, t, {}); } catch (e) { /* 그 칸만 빠짐 */ }
    try { if (o && o.parent && OnlineRun.fbHtml) out += OnlineRun.fbHtml(d); } catch (e) { /* 그 칸만 빠짐 */ }
    return out ? '<div class="ap-onmore" id="apOnMore">' + out + '</div>' : '';
  }

  /* ---------- 과제 탭 공용 (20261231f 3단계 · 온라인 · 현강 같은 부품) ----------
     🗂️ 이번 달 활동 한눈에(요약만 · HwCard.monthHtml sumOnly) · 날짜별 과제 = 하루 한 장 DAY 카드
     DAY 카드 — 머리줄(날짜 · 정시/지각/미제출 · 점수 칩 · 펼치기 ▾ / 접기 ▴) · 안에 과제마다 현강 DAY 카드 모양(점수 2×2 · 제출 사진 · 스스로 칭찬 · 발전 · 선생님 한마디) · 🎬 영상 줄
     오늘 · 최근(사흘 안) 날은 펼쳐 두고 그보다 앞은 한 줄로 접음(줄 전체를 눌러 펼침) · 날짜 · 상태는 예전 「날짜별 과제」(appDays)와 같은 셈 */
  function monthSumsHtml(d, yms, t) {
    if (!global.HwCard || !HwCard.monthHtml) return '';
    try { return yms.map(function (ym) { return HwCard.monthHtml(d, ym, t, { sumOnly: true }); }).join(''); } catch (e) { return ''; }
  }
  /* from — 온라인은 달력 탭과 같은 첫날(그 반 달력의 가장 앞 달 1일 · 끝난 반은 그 기간) · 현강은 예전 「전체」 기간(개강 기준일부터) */
  function dayCardsHtml(d, from) {
    var hadApd = !!APD.data;
    APD.data = AppWeek.normalize ? AppWeek.normalize(d) : d;
    if (!hadApd) setTimeout(paintPast, 0);
    var r = periodRange(d, 'all');
    if (from && from < r.from) r.from = from;
    var list = appDays(d, r.from, r.to).filter(function (x) { return !x.weekend; });
    if (!list.length) return '';
    var recent = plusDays(todayISO(), -2);
    return '<section class="card dc-list" id="apDays"><h2 class="card-title">날짜별 과제<span class="card-note">과제 ' + list.length + '일</span></h2>' +
      list.map(function (x, i) { return dayCardHtml(x, i === 0 || x.date >= recent); }).join('') + '</section>';
  }
  function dayCardHtml(x, open) {
    var st = AP_ST[x.status] || AP_ST.none, data = APD.data, L = x.lecture;
    var its = x.items.filter(function (h) { return h && (h.submittedAt || h.title || h.norec); });
    var body = its.length ? its.map(function (h, j) {
      var mt = (x.meta && x.meta[j]) || {};
      return global.HwCard ? HwCard.itemHtml(h, data, { date: x.date, detail: true, pend: mt.st === 'pend' || (!h.submittedAt && x.status === 'today'), wait: mt.st === 'wait', cls: mt.cls }) : '';
    }).join('') : '<p class="ap-muted">' + (x.status === 'exempt' ? '면제한 날입니다 (제출 수에 넣지 않아요)' : x.status === 'today' ? '오늘은 밤 12시 마감 전이에요 (아직 세지 않아요)' : x.status === 'wait' ? '집계 중이에요 — 앱 기록을 아직 받지 못한 날이라 제출 수에 넣지 않아요' : x.status === 'none' ? '제출한 과제가 없습니다' : '과제 기록이 없습니다') + '</p>';
    var vid = global.HwCard && HwCard.vidHtml ? HwCard.vidHtml(data, x.date) : '';
    if (!vid && L && L.videosTotal) vid = '<p class="hwd-vid">🎬 영상 <b>' + (L.videosDone >= L.videosTotal ? '✓ 시청' : x.date === todayISO() ? '오늘' : '✕ 미시청') + '</b><small>앱에서 영상을 연 기록 기준</small></p>';
    return '<details class="dc' + (x.status === 'none' ? ' dc--none' : '') + '"' + (open ? ' open' : '') + ' data-dc="' + esc(x.date) + '"><summary class="dc-h">' +
        '<span class="dc-d num">' + esc(Lesson.md(x.date)) + '</span><span class="' + st[1] + '">' + st[0] + '</span>' +
        '<span class="dc-chips">' + (global.HwCard ? its.map(HwCard.chipHtml).join('') : '') + '</span>' +
        '<span class="dc-tog"><span class="dc-tog__o">펼치기 ▾</span><span class="dc-tog__c">접기 ▴</span></span>' +
      '</summary><div class="dc-b">' + body + vid + '</div></details>';
  }

  function renderApp(code, app, reports, base, ro) {
    var host = $('#panelApp');
    /* 20261117a — 예전에는 app.linked(앱 「공유 코드」가 있나)만 보고 「연결 안 됨」을 띄웠다.
       온라인 반 가져오기 학생처럼 공유 코드 없이 「앱 학생 번호」로만 연결된 학생은 홈(저장해 둔 앱 기록)에는 과제가 보이는데 이 탭만 비었음.
       이제 저장해 둔 앱 기록(hub_app_record)부터 읽고, 기록이 없을 때만 「연결 안 됨」 */

    host.innerHTML = appMoreHtml(app) + appWaitHtml();
    appWaitSlow(host);
    APP_RETRY.detail = function () { renderApp(code, app, reports, base, ro); };

    appData(code).then(function (dd) {
      var res = dd ? { ok: true, data: dd } : { ok: false, reason: APP.why || '' };
      if (!res.ok && !app.linked) { host.innerHTML = (emptyHtml(emptyKind(null)) || appFailHtml('detail')) + spWaitHtml(); return; }   /* 앱 미연결 현강 — 「문법 영상 · 앱 연결 후 보여요」(20261229k) */
      if (!res || !res.ok) {
        /* Edge Function 이 아직 없거나 앱 서버가 응답하지 않을 때.
           맨 위 「앱에서 자세히 보기 ↗」로 원래 화면을 볼 수 있게 남겨 둔다. */
        var why = res && res.reason === 'expired'
          ? '앱 공유 링크가 바뀐 것 같습니다. 선생님께 새 링크를 요청해 주세요.'
          : '';
        host.innerHTML = appMoreHtml(app, false, !!why) + (why ? '<div class="empty">' + why + '</div>' : appFailHtml('detail'));
        return;
      }

      var d = res.data || {};
      if (d.startOn && String(d.startOn).slice(0, 10) > HUBSTART) HUBSTART = String(d.startOn).slice(0, 10);
      d = withStart(d);                                                     /* 늦은 날 · 셈 시작일 (20261229n) */
      /* 레포트 수업일 L 기준 (20261031v) — 이 수업 과제 (L-7 ~ L-1) · 진행 중 (L ~ 다음 수업 전날) */
      var L = base || appBaseDate(reports), t = todayISO();
      var lp = L && global.AppWeek ? AppWeek.forLesson(d, L, t) : null;
      var np = L ? nextPeriod(L, d) : null;
      var nw = np ? AppWeek.compute(d, np.from, np.to, t, { rest: np.rest }) : null;
      /* 20261231f 3단계 — 진행 중 카드 → 달력 → 이번 달 활동 한눈에 → 날짜별 과제(하루 한 장 DAY 카드) → 나머지
         「이 수업 과제」 · 「기간별 기록」 칸은 뺌 · 풀이 흔적 카드는 맨 아래로 · 숫자 · 기준은 그대로(같은 부품) */
      host.innerHTML = syncAgoHtml() + emptyHtml(emptyKind(res.data)) +
        (np ? progressHtml(nw, np) : '') + spLineHtml(d, L) +
        apBottomHtml(d, lp ? { from: lp.from, to: lp.to } : null) +
        monthSumsHtml(d, [t.slice(0, 7)], t) + dayCardsHtml(d) +
        apCatsHtml(catsOf(d)) +
        apLecturesHtml(d.lectures, MODE.online ? null : d, L) +
        apShapeHtml(d) +
        hyeonMoreHtml(d, ro) + appMoreHtml(app);
      host.onclick = null;
      dcFocus();

      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          host.querySelectorAll('.progress-fill').forEach(function (el) {
            el.style.width = el.getAttribute('data-width') + '%';
          });
          host.querySelectorAll('.rate-circle-fill').forEach(function (el) {
            el.setAttribute('stroke-dashoffset', el.getAttribute('data-offset'));
          });
        });
      });
    }).catch(function () {
      host.innerHTML = appMoreHtml(app) + appFailHtml('detail');
    });
  }

  /* ============================================================
     반 공용 공지 /notice/
     ============================================================ */

  function bootNotice() {
    var root = $('#hubRoot');
    var code = parseHash().code;
    if (!/^[A-Za-z0-9]{16,64}$/.test(code)) { stopScreen(root, 'nocode'); return; }

    rpc('class_notice_get', { p_code: code }).then(function (d) {
      if (!d || !d.ok) { stopScreen(root, 'notfound'); return; }
      $('#hubName').textContent = d.class_name + ' 반 공지';
      renderDday(d.exam, '');
      $('#hubHead').hidden = false;
      setTitle(global.BRAND ? BRAND.noticeTitle : '마라톤국어 반 공지');
      WEEKLY = d.weekly || null;
      root.innerHTML = weeklyHtml(WEEKLY) + noticesHtml(d.notices || []);
      bindArchive(root, d.notices || []);
      bindWeekly(root, code);
      loadThumbs(root, code);
    }).catch(function () { stopScreen(root, 'network'); });
  }

  /* 주소의 # 뒤 코드를 바꿔 다른 링크를 열면 새로 읽는다 (/보기 만 바뀐 것은 뒤로가기 — 새로 읽지 않는다) */
  global.addEventListener('hashchange', function () {
    var c = parseHash().code;
    if (nav.code && c === nav.code) return;
    if (!nav.code && !PV && c) { location.reload(); return; }
    if (nav.code && c !== nav.code) location.reload();
  });

  global.addEventListener('popstate', function (e) {
    if (!nav.on) return;
    if (nav.ignore > 0) { nav.ignore--; return; }
    var lb = lightboxOpen();
    if (lb) { nav.lbClosing = true; if (global.Layer) Layer.hide(lb); if (lb.parentNode) lb.parentNode.removeChild(lb); return; }       /* 크게 보던 사진 닫기 (Layer 창 · 20261111b) */
    if (parseHash().code !== nav.code) return;
    var st = (e.state && e.state.hub) || { v: parseHash().view, arg: parseHash().arg };
    if (nav.apply) nav.apply(st.v, st.arg);
  });

  /* 사진을 크게 열면 기록 하나 — 뒤로가기 = 닫기. 눌러서 닫으면 그 기록도 지운다 */
  if (global.MutationObserver) {
    new MutationObserver(function (list) {
      if (!nav.on) return;
      list.forEach(function (m) {
        Array.prototype.forEach.call(m.addedNodes, function (n) {
          if (n.classList && n.classList.contains('ph-light')) history.pushState({ hub: (history.state && history.state.hub) || { v: 'notice' }, lb: 1 }, '', location.hash);
        });
        Array.prototype.forEach.call(m.removedNodes, function (n) {
          if (!(n.classList && n.classList.contains('ph-light'))) return;
          if (nav.lbClosing) { nav.lbClosing = false; return; }
          if (history.state && history.state.lb) { nav.ignore++; history.back(); }
        });
      });
    }).observe(document.body, { childList: true });
  }

  global.Hub = { bootMe: bootMe, bootNotice: bootNotice, youtubeId: youtubeId, trendSeries: trendSeries };

})(window);
