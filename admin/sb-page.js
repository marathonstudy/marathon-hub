/* ============================================================
   sb-page.js — 슈파베이스 1000줄 제한 넘어서 끝까지 받기 (20261211d)

   서버(PostgREST)는 한 번에 1000줄까지만 준다(max rows). 학생이 1000명을 넘자
   Store.getStudents() 가 1000명만 읽어 반 학생이 빠졌다.
   → 코치룸의 Supabase 연결(createClient)에 이 fetch 를 끼워, 표를 여러 줄 읽는 요청
     (.from(표).select(…) · GET /rest/v1/표)은 모두 1000줄씩 나눠(offset · limit = range) 끝까지 받는다.

   · 첫 번에 1000줄이 안 되면 그대로(요청 한 번 · 대부분의 화면)
   · 1000줄이 차면 처음부터 순서(order)를 붙여 1000줄씩 다시 받아 합친다
     — 순서가 없거나 같은 값이 겹치면 표의 기본 키를 끝에 붙여(KEYS) 쪽 사이에 빠지거나 겹치는 줄이 없게
   · 건드리지 않는 것: limit · range · offset 을 직접 준 요청 · 한 줄(single · maybeSingle) · 개수(count · head) · 함수(rpc) · 저장(POST · PATCH · DELETE)
   · 열은 부르는 쪽이 고른 그대로(select) — 많이 읽는 곳은 필요한 열만 고른다(db.js · today.js)
   ============================================================ */
(function (global) {
  'use strict';

  var PAGE = 1000;           /* 서버 max rows 와 같게 */
  var MAX_PAGES = 100;       /* 10만 줄까지 — 그 이상이면 멈춤(오류) */
  /* 표 → 기본 키(순서 끝에 붙여 쪽이 겹치지 않게) */
  var KEYS = {
    students: 'id', student_links: 'student_id', app_records: 'student_id', entries: 'student_id,week_start',
    published: 'week_start,student_id', sent: 'week_start,student_id', week_meta: 'week_start', week_common: 'class_name,week_start',
    class_info: 'class_name', classes: 'name', class_weeks: 'class_name,week_start', snippets: 'id', field_defs: 'key',
    student_notes: 'id', student_grades: 'id', student_cards: 'student_id', student_profile: 'student_id', student_game: 'student_id',
    attend_checks: 'class_name,week_start,lesson_date', hw_fixes: 'id', lesson_videos: 'id', class_files: 'id', class_notices: 'id',
    note_photos: 'id', report_skips: 'class_name,lesson_date', care_checks: 'ckey',
    kakao_log: 'id', sms_log: 'id', mogo_records: 'student_id', tb_issues: 'id', tb_bills: 'id', tb_refunds: 'id',
    tb_class_dates: 'class_name,lesson_date', tb_stock_moves: 'id', tb_orders: 'id', review_notes: 'class_name,week_start', lesson_summaries: 'class_name,week_start',
    course_members: 'course_id,class_name,from_no', courses: 'id', online_excuse: 'student_id,day', ai_requests: 'id', sms_templates: 'id'
  };

  function hget(h, k) {
    if (!h) return '';
    if (typeof h.get === 'function') return h.get(k) || '';
    var lk = k.toLowerCase();
    for (var x in h) if (Object.prototype.hasOwnProperty.call(h, x) && x.toLowerCase() === lk) return String(h[x] || '');
    return '';
  }
  /* 나눠 받을 요청인가 — GET /rest/v1/표 · limit · offset · 한 줄 · 개수 · Range 없음 */
  function tableOf(url, init) {
    var u; try { u = new URL(String(url)); } catch (e) { return ''; }
    var m = /\/rest\/v1\/([A-Za-z0-9_]+)$/.exec(u.pathname);
    if (!m || m[1] === 'rpc') return '';
    var method = String((init && init.method) || 'GET').toUpperCase();
    if (method !== 'GET') return '';
    if (u.searchParams.has('limit') || u.searchParams.has('offset')) return '';
    var h = init && init.headers;
    if (/vnd\.pgrst\.object/i.test(hget(h, 'Accept')) || /count=/i.test(hget(h, 'Prefer')) || hget(h, 'Range')) return '';
    return m[1];
  }
  /* 쪽 주소 — 순서(부른 쪽 것 + 기본 키) · offset · limit */
  function pageUrl(url, table, from, noKey) {
    var u = new URL(String(url));
    var ord = u.searchParams.get('order') || '', have = ord ? ord.split(',').map(function (x) { return x.split('.')[0]; }) : [];
    var add = (noKey ? '' : KEYS[table] || '').split(',').filter(function (k) { return k && have.indexOf(k) < 0; }).map(function (k) { return k + '.asc'; });
    if (add.length) u.searchParams.set('order', (ord ? ord + ',' : '') + add.join(','));
    u.searchParams.set('offset', String(from));
    u.searchParams.set('limit', String(PAGE));
    return u.toString();
  }
  function make(base) {
    var f = base || (global.fetch && global.fetch.bind(global));
    return function pagedFetch(input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || String(input);
      var table = typeof input === 'string' || (input && !input.method) ? tableOf(url, init) : '';
      if (!table) return f(input, init);
      return f(input, init).then(function (first) {
        if (!first || !first.ok) return first;
        return first.clone().json().then(function (rows) {
          if (!Array.isArray(rows) || rows.length < PAGE) return first;
          /* 1000줄이 참 — 처음부터 순서를 붙여 1000줄씩 */
          var all = [], n = 0, noKey = false;
          var next = function () {
            if (n >= MAX_PAGES) throw new Error('너무 많은 줄(' + (PAGE * MAX_PAGES) + '줄 넘음) — ' + table);
            return f(pageUrl(url, table, n * PAGE, noKey), init).then(function (r) {
              /* 기본 키 이름이 표와 다르면(400) — 키 없이 처음부터 한 번 더 */
              if (!r.ok && !noKey && KEYS[table] && r.status === 400) { noKey = true; all = []; n = 0; return next(); }
              if (!r.ok) return r;                                   /* 오류는 그대로 돌려줌 */
              return r.json().then(function (part) {
                all = all.concat(part || []); n++;
                return part && part.length >= PAGE ? next() : null;
              });
            });
          };
          return Promise.resolve(next()).then(function (bad) {
            if (bad) return bad;
            var hd = new Headers(first.headers);
            hd.set('Content-Range', (all.length ? '0-' + (all.length - 1) : '*') + '/*');
            return new Response(JSON.stringify(all), { status: 200, statusText: 'OK', headers: hd });
          });
        }, function () { return first; });
      });
    };
  }

  global.SBPage = { make: make, PAGE: PAGE, KEYS: KEYS, tableOf: tableOf, pageUrl: pageUrl };
})(typeof window !== 'undefined' ? window : globalThis);
