/* ============================================================
   utext.js — 학생 글 정리(20261226a) · 러닝노트 · 정밀 분석 · 사례 · 코치룸 공용
   마라톤 앱은 줄바꿈을 <br> 로 저장(이스케이프된 &lt;br&gt; 도 섞임) → 화면에 글자 그대로 보이던 문제
   UText.clean(글) — <br> 계열(대소문자 · 슬래시 · 공백 · &lt;br&gt; · &amp;lt;br&amp;gt;) → 줄바꿈 · 문단 닫는 태그 → 줄바꿈
                    · 그 밖의 태그 지움 · 흔한 엔티티(&nbsp; &amp; &lt; &gt; &quot; &#39; &#숫자;) → 글자 · 빈 줄은 한 줄까지
   UText.deep(값) — 학생 글 칸(msg · sp · im · qa · fb · ai · message · self_praise · improvement · quiz_answer …)만 정리(새 값 · 원본 안 바꿈)
   서버 응답(이 사이트 Supabase 의 rest/v1 · functions/v1 JSON)은 받는 순간 한 번에 정리(fetch 감싸기) — 모든 화면이 같은 정리
   화면은 계속 글자로만 넣음(textContent 또는 이스케이프) · 줄바꿈은 white-space: pre-line · DB 원문은 그대로(SQL public.utext 와 같은 규칙)
   ============================================================ */
(function (w) {
  'use strict';
  var KEYS = { msg: 1, sp: 1, im: 1, qa: 1, fb: 1, ai: 1, message: 1, self_praise: 1, improvement: 1, quiz_answer: 1,
               studentMessage: 1, selfPraise: 1, quizAnswer: 1, learningComment: 1, marathonyComment: 1, feedback: 1, teacherFeedback: 1 };
  var ENT = { nbsp: ' ', lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };
  var NEED = /<\s*\/?\s*br|<\/?[a-z!]|&(?:amp;)?(?:lt|gt|nbsp|amp|quot|apos|#\d{1,6});/i;

  function tidy(s) {
    return s.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+\n/g, '\n\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  function clean(v) {
    if (v == null) return '';
    var s = String(v);
    if (NEED.test(s)) {
      s = s.replace(/&(?:amp;)?lt;\s*\/?\s*br\s*\/?\s*&(?:amp;)?gt;/gi, '\n')
           .replace(/<\s*\/?\s*br\s*\/?\s*>/gi, '\n')
           .replace(/<\s*\/\s*(?:p|div|li|h[1-6])\s*>/gi, '\n')
           .replace(/<\/?[a-zA-Z!][^<>]*>/g, '')
           .replace(/&(nbsp|lt|gt|quot|apos|amp|#\d{1,6});/gi, function (m, k) {
             k = k.toLowerCase();
             if (k.charAt(0) === '#') { var n = parseInt(k.slice(1), 10); return n > 0 && n < 0x110000 && (n < 0xD800 || n > 0xDFFF) ? String.fromCodePoint(n) : ''; }
             return ENT[k];
           });
    }
    return tidy(s);
  }
  function deep(o, key) {
    if (typeof o === 'string') return key && KEYS[key] ? clean(o) : o;
    if (Array.isArray(o)) return o.map(function (x) { return deep(x, key); });
    if (o && typeof o === 'object') {
      var out = {};
      Object.keys(o).forEach(function (k) { out[k] = deep(o[k], k); });
      return out;
    }
    return o;
  }
  /* 글자로만 넣기 — 줄바꿈은 pre-line */
  function put(el, v) { if (!el) return el; el.textContent = clean(v); el.style.whiteSpace = 'pre-line'; return el; }

  /* 서버 응답 정리 — 이 사이트 Supabase 의 rest/v1 · functions/v1 JSON 만 · 고칠 것이 없으면 받은 그대로 */
  function hook() {
    var C = w.CONFIG && w.CONFIG.supabase, base = C && C.url;
    if (!w.fetch || !base || w.fetch.__utext || typeof w.Response !== 'function') return;
    var f0 = w.fetch;
    var f1 = function (input) {
      var p = f0.apply(w, arguments);
      var u = typeof input === 'string' ? input : (input && input.url) || '';
      if (u.indexOf(base) !== 0 || !/\/(rest|functions)\/v1\//.test(u)) return p;
      return p.then(function (r) {
        var ct = (r && r.headers && r.headers.get && r.headers.get('content-type')) || '';
        if (!r || r.status === 204 || ct.indexOf('json') < 0) return r;
        return r.clone().text().then(function (t) {
          if (!t || !NEED.test(t)) return r;
          var o; try { o = JSON.parse(t); } catch (e) { return r; }
          var h = new w.Headers(r.headers); h.delete('content-length'); h.delete('content-encoding');
          return new w.Response(JSON.stringify(deep(o)), { status: r.status, statusText: r.statusText, headers: h });
        }, function () { return r; });
      });
    };
    f1.__utext = 1;
    w.fetch = f1;
  }
  w.UText = { clean: clean, deep: deep, put: put, hook: hook, KEYS: KEYS };
  hook();
})(typeof window !== 'undefined' ? window : globalThis);
