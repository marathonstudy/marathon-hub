/* ============================================================
   stucard.js — 학생 카드 위쪽 세 칸 (20261109c · 빠른 상담 창 quicknote.js 안에 그린다)

   학생 이름을 누르면 「학생 카드」 — 위에서 아래로
     1) 기본 정보 — 반 · 수업 요일/시각 · n주째 · 모고 연결 상태 / 학생 · 학부모 번호(누르면 전화 · 문자, 없으면 흐리게 「번호 없음」) · [확인 필요 📌]
        「더 보기」 — 학교 · 학년 · 등록일 · [러닝노트 미리보기] · [정보 수정](그 자리에서 · 학생 등록과 같은 저장 Store.upsertStudent)
     2) 과제 — 「지난주(11/2~11/6) 과제 3/5 · 안 낸 날 …」 · 「이번 주 진행 중 n/n」
        「더 보기」 — 최근 8주 제출률 막대(주를 누르면 날짜별 ✓/✕ · 그 주 과제 상담 💬) · [과제 상세 전체](러닝노트 과제 상세 미리보기)
     3) 모의고사 추이 — 요약 한 줄 「최근 3회 평균 · 첫 시험 대비 · 최고(날짜)」 · 기록 1개면 그 점수만 크게 · 없으면 모의고사 칸이 「모의고사 기록 없음」
        「더 보기」 — 꺾은선 그래프(가로 날짜 · 세로 점수) [점수][등급](1등급이 위) · 점을 누르면 날짜 · 이름 · 점수 · 등급 · [레포트 보기]
        영역별 점수는 연동 약속(버전 2)에 없어 [전체][독서][문학][선택] 전환은 보이지 않는다 (없는 값은 만들지 않는다)
   번호 · 과제 · 모의고사 점수는 코치룸(직원)만 본다 — 러닝노트 · 문자에는 나가지 않는다
   ============================================================ */

(function () {
  'use strict';

  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  var DOWK = ['일', '월', '화', '수', '목', '금', '토'];
  function today() { return window.DDay ? DDay.today() : Store.toISO(new Date()); }
  function md(iso) { return (+iso.slice(5, 7)) + '/' + (+iso.slice(8, 10)); }
  function mdw(iso) { return md(iso) + '(' + DOWK[Lesson.dowOf(iso)] + ')'; }
  function stu(sid) { return (Store.getStudents() || []).find(function (s) { return s.id === sid; }) || null; }
  function digits(v) { return String(v || '').replace(/\D/g, ''); }
  function phoneFmt(v) { var d = digits(v); return d.length === 11 ? d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7) : d.length === 10 ? d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6) : String(v || ''); }

  /* 열린 학생마다 펼침 · 고르기 상태 (창을 다시 그려도 그대로) */
  var ui = { sid: '', infoMore: false, edit: false, hwMore: false, wk: -1, mgMore: false, mgMode: 'score', mgPt: -1 };
  function reset(sid) { ui = { sid: sid, infoMore: false, edit: false, hwMore: false, wk: -1, mgMore: false, mgMode: 'score', mgPt: -1 }; }

  /* ---------- 1) 기본 정보 ---------- */
  /* 문자 버튼 (20261126a) — 예전엔 PC 에서도 sms: 링크라 문자 앱이 없는 PC 에서는 눌러도 아무 일이 없어 꺼진 것처럼 보였다
       휴대폰(터치 · 좁은 화면) → 문자 앱 열기(sms:) · PC → 누르면 번호 복사 + 「휴대폰에서 문자 보내세요」
       못 쓸 때(휴대폰 번호가 아님 01X…)는 꺼 두고 이유를 작은 글씨로 */
  function isPhoneDevice() {
    var ua = navigator.userAgent || '';
    if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return true;
    if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) return true;   /* 아이패드 데스크톱 모드 */
    return false;
  }
  function phoneHtml(label, num) {
    var d = digits(num);
    if (d.length < 9) return '<span class="sc-ph is-none">' + esc(label) + ' 번호 없음</span>';
    var call = '<a class="sc-ph__call" href="tel:' + d + '" aria-label="' + esc(label + ' 전화 ' + phoneFmt(num)) + '">📞 ' + esc(label) + '</a>';
    var sms;
    if (!/^01\d{8,9}$/.test(d)) sms = '<button type="button" class="sc-ph__sms" disabled aria-label="' + esc(label + ' 문자 — 휴대폰 번호가 아니에요') + '">문자</button><small class="sc-ph__why">휴대폰 번호 아님</small>';
    else if (isPhoneDevice()) sms = '<a class="sc-ph__sms" href="sms:' + d + '" aria-label="' + esc(label + ' 문자') + '">문자</a>';
    else sms = '<button type="button" class="sc-ph__sms" data-sc-smscopy="' + d + '" title="PC 에는 문자 앱이 없어요 — 누르면 번호를 복사해요" aria-label="' + esc(label + ' 문자 — 번호 복사') + '">문자</button>';
    return '<span class="sc-ph">' + call + sms + '</span>';
  }
  /* 📌 확인 필요 (20261126a) — 상담 기록의 「확인 필요」(follow_up · 다음 상담 때 확인)
       저장된 것 있음 → 진한 「📌 확인 필요 n」 + [해제](저장된 n개를 한 번에 확인 완료) · 없음 → 연한 테두리 「📌 확인 필요로 표시」(누르면 상담 칸 체크)
       상담 칸에 체크만 하고 아직 저장 전 → 「📌 표시됨 · 상담 저장 때 남아요」 */
  function pinHtml(sid) {
    var n = window.Card && Card.followCount ? Card.followCount(sid) : 0;
    if (n > 0) {
      return '<span class="sc-pinset"><button type="button" class="sc-pin is-on" data-sc-pin aria-pressed="true" title="상담 기록에 확인 필요가 ' + n + '개 저장돼 있어요 — 누르면 상담 칸으로">📌 확인 필요 <b class="num">' + n + '</b></button>' +
        '<button type="button" class="sc-unpin" data-sc-unpin aria-label="확인 필요 ' + n + '개 해제">해제</button></span>';
    }
    var qs = window.QuickNote && QuickNote.state ? QuickNote.state() : null;
    var draft = !!(qs && qs.open === sid && qs.draft && qs.draft.follow);
    if (draft) return '<button type="button" class="sc-pin is-draft" data-sc-pin aria-pressed="true" title="상담을 저장하면 확인 필요로 남아요">📌 표시됨 · 상담 저장 때 남아요</button>';
    return '<button type="button" class="sc-pin" data-sc-pin aria-pressed="false" title="누르면 상담 칸의 「확인 필요」에 체크해요">📌 확인 필요로 표시</button>';
  }
  function unpin(sid) {
    var n = window.Card && Card.followCount ? Card.followCount(sid) : 0;
    if (!n) return;
    UI.confirmAsk('확인 필요 해제', '이 학생의 「확인 필요」 상담 ' + n + '개를 모두 확인 완료로 바꿉니다. 기록은 지워지지 않고 일반 기록으로 내려가요.', '해제').then(function (ok) {
      if (!ok) return;
      SB.client.from('student_notes').update({ followed_at: new Date().toISOString() })
        .eq('student_id', sid).eq('follow_up', true).is('followed_at', null).is('deleted_at', null).select('id')
        .then(function (r) {
          if (r.error) { UI.toast('해제하지 못했습니다 — ' + r.error.message, 'bad'); return; }
          UI.toast('확인 필요 ' + ((r.data || []).length || n) + '개를 해제했어요', 'good');
          if (window.Card && Card.notesChanged) Card.notesChanged(sid);
        });
    });
  }
  function smsCopy(d) {
    UI.copyText(d).then(function () { UI.toast('번호(' + phoneFmt(d) + ')를 복사했어요 — 휴대폰에서 문자 보내세요', 'good'); },
      function (e) { UI.toast((e && e.message) || '복사하지 못했습니다', 'bad'); });
  }
  /* 확인 필요 개수가 바뀌면(저장 · 해제) 열린 카드를 다시 그린다 */
  window.addEventListener('jt:roster-changed', function () { if (window.QuickNote && QuickNote.state && QuickNote.state().open) QuickNote.repaint(true); });
  function whenOf(cls) {
    var sc = Store.schedOf ? Store.schedOf(cls) : null, m = (Store.metaOf && Store.metaOf(cls)) || {};
    var ds = sc ? [sc.dow].concat(sc.extra || []).filter(function (x) { return x !== null && x !== undefined && x !== '' && !isNaN(+x); }).map(function (x) { return DOWK[+x % 7]; }) : [];
    return [ds.join('·'), m.start ? m.start + (m.end ? '~' + m.end : '') : ''].filter(Boolean).join(' ');
  }
  function infoHtml(sid) {
    var s = stu(sid) || {}, cls = s.className || '', start = Store.joinedOf ? Store.joinedOf(s) : (s.startOn || '');
    var wk = start && start <= today() ? Math.floor((Date.parse(today()) - Date.parse(start)) / (7 * 864e5)) + 1 : 0;
    var ln = window.Mogo && Mogo.linkState && !(window.OnlineClass && OnlineClass.off(cls, 'mogo')) ? Mogo.linkState(sid) : null;   /* 모의고사가 꺼진 온라인 반은 모고 표시 없음 (107) */
    var line1 = [cls, whenOf(cls), wk ? wk + '주째' : ''].filter(Boolean).map(esc).join(' · ') +
      (ln ? ' <span class="sc-mg is-' + esc(ln.k) + '">모고 ' + esc(ln.t) + '</span>' : '') + alTagHtml(sid);
    var t1 = Store.parentTitleOf(s);
    /* 학부모는 첫 번째 번호(보통 어머님)만 · 두 번째(보통 아버님)는 [아버님 번호 보기]를 눌러야 (229 · 20261227e) */
    var line2 = phoneHtml('학생', s.studentPhone) + phoneHtml(t1, s.parentPhone) + (window.Parent2 ? Parent2.html(s, 'sc-p2') : '') +
      '<span class="sc-pinwrap" data-sc-pinwrap>' + pinHtml(sid) + '</span>';
    var more = '';
    if (ui.edit) {
      var tsel = function (k, label, v) {
        var o = ['어머님', '아버님', '보호자님'];
        if (v && o.indexOf(v) === -1) o.push(v);
        return '<label class="sc-f"><span>' + label + '</span><select class="input" data-sc-f="' + k + '">' + o.map(function (x) { return '<option value="' + esc(x) + '"' + (x === v ? ' selected' : '') + '>' + esc(x === '보호자님' ? '기타(보호자님)' : x) + '</option>'; }).join('') + '</select></label>';
      };
      var f = function (k, label, v, type) { return '<label class="sc-f"><span>' + label + '</span><input class="input" data-sc-f="' + k + '"' + (type ? ' type="' + type + '" inputmode="numeric"' : '') + ' value="' + esc(v || '') + '"></label>'; };
      more = '<div class="sc-edit">' + f('school', '학교', s.school) + f('grade', '학년', s.grade) + f('studentPhone', '학생 번호', s.studentPhone, 'tel') +
        tsel('parentTitle', '학부모 1 호칭 (기본 연락)', s.parentTitle || '어머님') + f('parentPhone', '학부모 1 번호 (기본 연락)', s.parentPhone, 'tel') +
        tsel('parentTitle2', '학부모 2 호칭 (필요할 때만)', s.parentTitle2 || (Store.parentTitle2Of(s) === '학부모 2' ? '아버님' : Store.parentTitle2Of(s))) + f('parentPhone2', '학부모 2 번호 (필요할 때만)', s.parentPhone2, 'tel') +
        '<div class="sc-acts"><button type="button" class="btn btn--sm btn--primary" data-sc-save>정보 저장</button><button type="button" class="btn btn--sm" data-sc-edit>취소</button></div></div>';
    } else if (ui.infoMore) {
      more = '<dl class="sc-dl"><dt>학교</dt><dd>' + esc(s.school || '—') + '</dd><dt>학년</dt><dd>' + esc(s.grade || '—') + '</dd>' +
        '<dt>등록일</dt><dd class="num">' + esc(start ? mdw(start) + (wk ? ' · ' + wk + '주째' : '') : '—') + '</dd>' +
        '<dt>학생 번호</dt><dd class="num">' + esc(digits(s.studentPhone) ? phoneFmt(s.studentPhone) : '번호 없음') + '</dd>' +
        '<dt>' + esc(t1) + ' (기본 연락)</dt><dd class="num">' + esc(digits(s.parentPhone) ? phoneFmt(s.parentPhone) : '번호 없음') + '</dd></dl>' +
        '<div class="sc-acts"><button type="button" class="btn btn--sm" data-sc-pv>러닝노트 미리보기</button><button type="button" class="btn btn--sm" data-sc-edit>정보 수정</button></div>';
    }
    return '<section class="sc-sec sc-info" id="scInfo" aria-label="기본 정보">' +
      '<p class="sc-l1">' + line1 + '</p>' + cmHtml(sid) + alPanelHtml(sid) + '<div class="sc-l2">' + line2 + '</div>' + more +
      (ui.edit ? '' : '<button type="button" class="sc-more" data-sc-tg="infoMore" aria-expanded="' + ui.infoMore + '">' + (ui.infoMore ? '접기 ▴' : '더 보기 ▾') + '</button>') +
      '</section>';
  }
  /* ---------- 1-1) 앱 학생 연결 (20261110m · migration-102) ----------
     앱 학생 id 로 연결된 학생은 반이 바뀌어도 기록을 그대로 받는다 · 못 찾은 학생은 「앱 연결 필요」 → 후보 고르기 · 앱 학생 번호 넣기 · [다시 찾기]
     열쇠 · 학생 번호(전화)는 화면에 내지 않는다 (찾기는 서버 app-sync 가) */
  /* ---------- 1-0) 추가 반 (20270101h · migration-263) ----------
     앱 반 가져오기가 이미 있는 학생에게 더한 반(class_members) — 기본 반은 그대로 · [×] 로 그 반 소속만 뺌(기록은 그대로) · 누가 · 언제 뺐는지 남김 */
  var CM = { sid: '', also: null, log: [], busy: false };
  function cmLoad(sid) {
    var c = window.SB && SB.client;
    if (!c || CM.busy) return;
    CM.busy = true;
    Promise.all([c.rpc('student_class_opts', { p_student: sid }), c.rpc('class_member_log_of', { p_student: sid })].map(function (p) { return Promise.resolve(p).then(function (r) { return r; }, function () { return null; }); }))
      .then(function (rs) {
        CM.busy = false;
        if (CM.sid !== sid) return;
        var o = rs[0] && !rs[0].error && rs[0].data;
        CM.also = o && Array.isArray(o.also) ? o.also : false;
        CM.log = rs[1] && !rs[1].error && Array.isArray(rs[1].data) ? rs[1].data : [];
        if (window.QuickNote && QuickNote.state().open) QuickNote.repaint();
      });
  }
  function cmHtml(sid) {
    if (CM.sid !== sid) CM = { sid: sid, also: null, log: [], busy: false };
    if (CM.also === null) { cmLoad(sid); return ''; }
    var base = (stu(sid) || {}).className || '';
    var also = (CM.also || []).filter(function (n) { return n && n !== base; });
    if (!also.length && !CM.log.length) return '';
    var lg = CM.log[0];
    return '<p class="sc-also">' + (also.length ? '<span class="sc-also__t">추가 반</span>' + also.map(function (n) {
        return '<span class="sc-also__c">' + esc(n) + '<button type="button" class="sc-also__x" data-sc-also-rm="' + esc(n) + '" aria-label="' + esc('‘' + n + '’ 추가 반 빼기') + '">×</button></span>';
      }).join('') : '') +
      (lg ? '<span class="sc-also__log">' + esc('‘' + lg.class + '’ 뺌 · ' + (lg.at ? md(Store.toISO(new Date(lg.at))) : '') + (lg.by ? ' · ' + String(lg.by).replace(/@.*$/, '') : '')) + '</span>' : '') + '</p>';
  }
  function cmRemove(sid, name) {
    var c = window.SB && SB.client;
    if (!c || !name) return;
    UI.confirmAsk('추가 반 빼기', '‘' + name + '’ 반에서 이 학생을 뺍니다. 기본 반(' + ((stu(sid) || {}).className || '없음') + ')은 그대로이고, 과제 · 앱 기록 · 사진 · 상담 기록은 지워지지 않아요. 뺀 사람 · 시각이 남아요.', '빼기').then(function (ok) {
      if (!ok) return;
      Promise.resolve(c.rpc('class_member_remove', { p_student: sid, p_class: name })).then(function (r) {
        var d = r && r.data;
        if (r && !r.error && d && d.ok) { UI.toast('‘' + name + '’ 추가 반에서 뺐어요', 'good'); CM.also = null; window.dispatchEvent(new CustomEvent('jt:roster-changed')); }
        else UI.toast(d && d.reason === 'base' ? '기본 반은 여기서 뺄 수 없어요 — 「정보 수정」에서 바꿔 주세요' : d && d.reason === 'gone' ? '이미 빠진 반이에요' : '빼지 못했어요 — ' + ((r && r.error && r.error.message) || ''), 'bad');
        if (window.QuickNote && QuickNote.state().open) QuickNote.repaint();
      }, function () { UI.toast('빼지 못했어요', 'bad'); });
    });
  }
  var AL = { sid: '', info: null, busy: false, msg: '', open: false };
  function alLoad(sid) {
    var c = window.SB && SB.client;
    if (!c || AL.busy) return;
    AL.busy = true;
    Promise.resolve(c.rpc('app_link_info', { p_student: sid })).then(function (r) {
      AL.busy = false;
      if (AL.sid !== sid) return;
      AL.info = r && !r.error && r.data ? r.data : false;
      if (window.QuickNote && QuickNote.state().open) QuickNote.repaint();
    }, function () { AL.busy = false; AL.info = false; });
  }
  var AL_BY = { share: '공유 코드로', find: '이름 · 번호로 찾음', staff: '직접 넣음' };
  function alTagHtml(sid) {
    if (AL.sid !== sid) { AL = { sid: sid, info: null, busy: false, msg: '', open: false }; }
    if (AL.info === null) { alLoad(sid); return ''; }
    if (!AL.info) return '';                                    /* 102 전 · 권한 없음 — 아무것도 안 그림 */
    return AL.info.uid ? ' <button type="button" class="sc-al is-ok" data-sc-al aria-expanded="' + AL.open + '">앱 연결</button>'
                       : ' <button type="button" class="sc-al is-need" data-sc-al aria-expanded="' + AL.open + '">앱 연결 필요</button>';
  }
  function alPanelHtml(sid) {
    var i = AL.info;
    if (!AL.open || !i || AL.sid !== sid) return '';
    var body = '';
    if (i.uid) {
      body = '<p class="sc-al__t">앱 학생 <b class="num">#' + esc(i.uid) + '</b> · ' + esc(AL_BY[i.by] || '연결됨') + (i.src === 'user' ? ' · 반이 바뀌어도 그대로 받는 중' : '') + '</p>' +
        (i.user_fail ? '<p class="sc-al__w">새 주소로 못 받아 공유 코드로 받았어요 (' + esc(i.user_fail) + ')</p>' : '') +
        ((i.olds || []).length ? '<p class="sc-al__s">예전 앱 계정 ' + i.olds.map(function (u) { return '<b class="num">#' + esc(u) + '</b>'; }).join(' · ') + ' 기록도 같이 받아 합쳐요</p>' : '') +
        (i.fill ? '<p class="sc-al__s">지난 주간 배지 채움 끝</p>' : '') +
        (i.old_n ? '<p class="sc-al__s">옛 기록 ' + esc(i.old_n) + '개 받음' + (i.old_first ? ' · ' + esc(md(String(i.old_first))) + '부터' : '') + ' (분석 · 능력치 · 배지 칸에만)</p>' : '');
    } else {
      /* 못 찾은 이유 (104 · 번호 없음 · 번호 불일치 · 이름 불일치 · 앱 계정 없음 · 후보 여러 명 · 짐작) — 「앱 연결 필요」 목록과 같은 글 */
      body = (window.AppNeed && (i.why || i.state === 'retry') ? '<p class="sc-al__t">' + AppNeed.whyHtml(i) + '</p>'
        : '<p class="sc-al__t">' + (i.state === 'many' ? '같은 이름 · 번호의 앱 학생이 여럿이에요. 맞는 번호를 골라 주세요' : i.state === 'need' ? '앱에서 이 학생을 찾지 못했어요 (이름 + 학생 번호 · 학부모 번호)' : '아직 찾아보기 전이에요') + '</p>') +
        ((i.cands || []).length ? '<div class="sc-al__c">' + i.cands.map(function (u) { return '<button type="button" class="btn btn--sm" data-sc-al-pick="' + esc(u) + '">#' + esc(u) + '으로 연결</button>'; }).join('') + '</div>' : '');
    }
    return '<div class="sc-al__p" role="region" aria-label="앱 학생 연결">' + body +
      '<div class="sc-al__f"><input class="input" data-sc-al-in inputmode="numeric" placeholder="앱 학생 번호" aria-label="앱 학생 번호"><button type="button" class="btn btn--sm btn--primary" data-sc-al-set>' + (i.uid ? '번호 바꾸기' : '연결') + '</button>' +
      '<button type="button" class="btn btn--sm" data-sc-al-find>다시 찾기</button>' + (i.uid ? '<button type="button" class="btn btn--sm btn--ghost" data-sc-al-clear>연결 풀기</button>' : '') + '</div>' +
      (AL.msg ? '<p class="sc-al__m" role="status">' + esc(AL.msg) + (AL.err && window.AppErr ? ' ' + AppErr.retryHtml('data-sc-al-find', AL.err).replace('btn--primary', 'btn--sm') : '') + '</p>' : '') + '</div>';
  }
  function alRepaint() { if (window.QuickNote && QuickNote.state().open) QuickNote.repaint(); }
  function alSet(sid, uid) {
    var c = window.SB && SB.client;
    if (!c) return;
    AL.msg = '저장하는 중…'; alRepaint();
    Promise.resolve(c.rpc('app_link_set', { p_student: sid, p_user: uid })).then(function (r) {
      var d = r && r.data;
      AL.msg = r && !r.error && d && d.ok ? (uid ? '연결했어요 · 다음 받기 때 새 주소로 받아요' : '연결을 풀었어요') : d && d.reason === 'taken' ? '다른 학생이 이미 쓰는 번호예요' : '저장하지 못했어요';
      AL.info = null; alRepaint();
    }, function () { AL.msg = '저장하지 못했어요'; alRepaint(); });
  }
  function alFind(sid) {
    var fns = window.SB && SB.client && SB.client.functions;
    if (!fns || !fns.invoke) return;
    AL.msg = '앱에서 찾는 중…'; AL.err = null; alRepaint();
    (window.AppErr ? AppErr.call({ action: 'link', students: [sid] }) : Promise.resolve(fns.invoke('app-sync', { body: { action: 'link', students: [sid] } })).then(function (r) { return r && r.data; })).then(function (d) {
      AL.err = !(d && d.ok) ? d : d.stopped ? { reason: d.stopped } : null;           /* 앱에서 받지 못했으면 원인 + 「다시 시도」 (20261113h) */
      AL.msg = d && d.ok ? (d.linked ? '찾아서 연결했어요' : d.many ? '여럿이 나왔어요 · 골라 주세요' : d.stopped ? (window.AppErr ? AppErr.text({ reason: d.stopped }) : '앱이 지금 답하지 않아요 (' + d.stopped + ')') : '찾지 못했어요') : window.AppErr ? AppErr.text(d) : (d && d.message) || '찾지 못했어요';
      AL.info = null; alRepaint();
    }, function () { AL.msg = '찾지 못했어요'; AL.err = { reason: 'fnnet' }; alRepaint(); });
  }
  function saveInfo(sid, root) {
    var s = stu(sid);
    if (!s) return;
    var v = {};
    Array.prototype.forEach.call(root.querySelectorAll('[data-sc-f]'), function (i) { v[i.getAttribute('data-sc-f')] = i.value.trim(); });
    var bad = ['studentPhone', 'parentPhone', 'parentPhone2'].filter(function (k) { var d = digits(v[k]); return d && !/^01\d{8,9}$/.test(d); });
    if (bad.length) { UI.toast('휴대폰 번호는 010으로 시작하는 10~11자리로 적어 주세요', 'bad'); return; }
    var rec = Object.assign({}, s, v);
    Store.upsertStudent(rec);                                   /* 학생 등록 · 상담 카드 기본 정보와 같은 저장 */
    Promise.resolve(Store.flushNow(Store.KEYS.students)).then(function () {
      window.dispatchEvent(new CustomEvent('jt:roster-changed'));
      ui.edit = false; ui.infoMore = true;
      UI.toast((s.name || '') + ' 정보를 저장했습니다', 'good');
      if (window.QuickNote) QuickNote.repaint();
    }, function (e) { UI.toast('저장하지 못했습니다 — ' + ((e && e.message) || ''), 'bad'); });
  }

  /* ---------- 2) 과제 ---------- */
  function info(sid) { return window.Today && Today.consultInfo ? Today.consultInfo(sid) : null; }
  function hwHtml(sid, hwOf) {
    var h = info(sid), head;
    if (h && h.known) {
      head = '<p class="sc-hwl"><b class="cs-hw num">' + esc(h.period.word + '(' + h.period.label + ') 과제 ' + h.done + '/' + h.total) + '</b>' +
        (h.miss.length ? ' <span class="cs-miss num">' + esc('안 낸 날 ' + h.miss.map(function (d) { return md(d) + ' ' + DOWK[Lesson.dowOf(d)]; }).join(' · ')) + '</span>' : ' <span class="cs-miss is-ok">안 낸 과제 없음</span>') + '</p>' +
        (h.live ? '<p class="cs-live num">이번 주 진행 중 ' + h.live.done + '/' + h.live.total + '</p>' : '');
    } else if (h) head = '<p class="sc-hwl"><span class="cs-hw is-mute">' + esc(h.period.word + '(' + h.period.label + ') 과제 기록 없음') + '</span></p>';
    else head = '<p class="sc-hwl"><span class="cs-hw is-mute">과제 기록 없음</span></p>';
    var more = '';
    if (ui.hwMore) {
      var ws = window.Today && Today.recentWeeks ? Today.recentWeeks(sid, 8) : [];
      more = ws.length ? '<div class="sc-bars" role="group" aria-label="최근 ' + ws.length + '주 제출률">' + ws.map(function (w, i) {
        var pct = w.total ? Math.round(w.done * 100 / w.total) : 0, cm = hwOf && hwOf(w.from);
        return '<button type="button" class="sc-bar' + (ui.wk === i ? ' is-on' : '') + '" data-sc-wk="' + i + '" aria-pressed="' + (ui.wk === i) + '" aria-label="' + esc(md(w.from) + '~' + md(w.to) + ' ' + (w.total ? w.done + '/' + w.total : '기록 없음') + (cm ? ' · 과제 상담 있음' : '')) + '">' +
          '<span class="sc-bar__v"><i style="height:' + (w.total ? Math.max(4, pct) : 0) + '%" class="' + (pct >= 80 ? 'is-hi' : pct >= 50 ? 'is-mid' : 'is-lo') + '"></i></span>' +
          '<span class="sc-bar__n num">' + (w.total ? w.done + '/' + w.total : '–') + '</span><span class="sc-bar__d num">' + md(w.lesson) + (cm ? '💬' : '') + '</span></button>';
      }).join('') + '</div>' : '<p class="cs-first">수업일이 정해지면 주마다 보여요</p>';
      if (ui.wk >= 0 && ws[ui.wk]) {
        var w = ws[ui.wk], days = window.Today && Today.hwWeek ? Today.hwWeek(sid, w.from, w.to) : null, cm2 = hwOf && hwOf(w.from);
        var MARK = { onTime: '✓', late: '△', none: '✕', exempt: '면제', off: '·', today: '오늘', future: '·', wait: '집계 중' };   /* 집계 중 — 앱 기록을 아직 받지 못한 날 (20261222h) */
        more += '<div class="sc-wk"><p class="sc-wk__t num">' + esc(md(w.from) + '~' + md(w.to) + ' · ' + md(w.lesson) + ' 수업 전 주') + '</p>' +
          /* 낸 날을 누르면 그날 제출물 (sub-view.js · 20261110j) */
          (days ? '<ol class="sc-days">' + days.map(function (d) {
            var inner = '<span class="num">' + esc(md(d.date)) + ' ' + DOWK[Lesson.dowOf(d.date)] + '</span><b>' + esc(MARK[d.hw] || '·') + '</b>' + (d.tw && window.SyncPend ? SyncPend.todaySub() : '');
            return '<li class="is-' + esc(d.hw) + '"' + (d.hw === 'wait' ? ' title="집계 중 — 앱 기록을 아직 받지 못한 날"' : '') + '>' + ((d.hw === 'onTime' || d.hw === 'late') && window.SubView
              ? '<button type="button" class="sc-day-b" data-sc-sub="' + esc(d.date) + '" aria-label="' + esc(md(d.date) + ' 제출물 보기') + '">' + inner + '</button>' : inner) + '</li>';
          }).join('') + '</ol>' : '<p class="cs-first">과제 기록을 불러오지 못했어요</p>') +
          (cm2 ? '<div class="sc-wk__cm"><span class="sc-wk__cmt">💬 그 주 과제 상담</span>' + cm2 + '</div>' : '') + '</div>';
      }
      more += '<button type="button" class="btn btn--sm" data-sc-hwall>과제 상세 전체</button>';
    }
    return '<section class="sc-sec sc-hw" id="scHw" aria-label="과제"><h3 class="sc-t">과제</h3>' + head + more +
      '<button type="button" class="sc-more" data-sc-tg="hwMore" aria-expanded="' + ui.hwMore + '">' + (ui.hwMore ? '접기 ▴' : '최근 8주 더 보기 ▾') + '</button></section>';
  }

  /* ---------- 3) 모의고사 추이 ---------- */
  function gradeNum(g) { var m = /(\d)/.exec(String(g || '')); return m ? +m[1] : null; }
  function scored(sid) {
    var r = window.Mogo && Mogo.state ? Mogo.state().rec[sid] : null;
    return ((r && r.reports) || []).filter(function (x) { return x && typeof x.score === 'number' && /^\d{4}-\d{2}-\d{2}$/.test(x.date || ''); })
      .slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  }
  function summary(pts) {
    var last3 = pts.slice(-3), avg = Math.round(last3.reduce(function (a, x) { return a + x.score; }, 0) / last3.length * 10) / 10;
    var best = pts.reduce(function (a, x) { return !a || x.score > a.score ? x : a; }, null), diff = pts[pts.length - 1].score - pts[0].score;
    return '최근 ' + last3.length + '회 평균 ' + avg + '점 · 첫 시험 대비 ' + (diff >= 0 ? '+' : '') + diff + '점 · 최고 ' + best.score + '점(' + md(best.date) + ')';
  }
  function chartHtml(pts) {
    var byGrade = ui.mgMode === 'grade', W = 320, H = 150, L = 30, R = 10, T = 12, B = 24;
    var vals = pts.map(function (x) { return byGrade ? gradeNum(x.grade) : x.score; });
    var use = vals.filter(function (v) { return v != null; });
    if (!use.length) return '<p class="cs-first">' + (byGrade ? '등급 기록이 없어요' : '점수 기록이 없어요') + '</p>';
    var lo, hi;
    if (byGrade) { lo = 1; hi = 9; } else { lo = Math.max(0, Math.min.apply(null, use) - 5); hi = Math.min(100, Math.max.apply(null, use) + 5); if (hi - lo < 10) { hi = Math.min(100, lo + 10); lo = Math.max(0, hi - 10); } }
    var t0 = Date.parse(pts[0].date), t1 = Date.parse(pts[pts.length - 1].date), span = Math.max(1, t1 - t0);
    var X = function (d) { return pts.length === 1 ? (L + W - R) / 2 : L + (W - L - R) * (Date.parse(d) - t0) / span; };
    /* 점수는 높을수록 위 · 등급은 1등급이 위 */
    var Y = function (v) { return byGrade ? T + (H - T - B) * (v - lo) / (hi - lo) : T + (H - T - B) * (1 - (v - lo) / (hi - lo)); };
    var seg = [], path = '';
    pts.forEach(function (x, i) { var v = vals[i]; if (v == null) return; path += (path ? 'L' : 'M') + X(x.date).toFixed(1) + ' ' + Y(v).toFixed(1); });
    var ticks = byGrade ? [1, 3, 5, 7, 9] : [lo, Math.round((lo + hi) / 2), hi];
    var grid = ticks.map(function (v) { var y = Y(v).toFixed(1); return '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" class="sc-grid"/><text x="' + (L - 4) + '" y="' + (+y + 4) + '" class="sc-ax" text-anchor="end">' + v + (byGrade ? '' : '') + '</text>'; }).join('');
    var xl = [pts[0], pts[pts.length - 1]].filter(function (x, i, a) { return i === 0 || x !== a[0]; }).map(function (x, i) {
      return '<text x="' + X(x.date).toFixed(1) + '" y="' + (H - 6) + '" class="sc-ax" text-anchor="' + (i ? 'end' : 'start') + '">' + md(x.date) + '</text>'; }).join('');
    var dots = pts.map(function (x, i) {
      var v = vals[i]; if (v == null) return '';
      return '<circle cx="' + X(x.date).toFixed(1) + '" cy="' + Y(v).toFixed(1) + '" r="' + (ui.mgPt === i ? 7 : 5) + '" class="sc-dot' + (ui.mgPt === i ? ' is-on' : '') + '" data-sc-pt="' + i + '" tabindex="0" role="button" aria-label="' + esc(mdw(x.date) + ' ' + (x.examName || '') + ' ' + x.score + '점' + (x.grade ? ' ' + x.grade : '')) + '"/>';
    }).join('');
    seg.push('<svg class="sc-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + (byGrade ? '모의고사 등급 추이 (1등급이 위)' : '모의고사 점수 추이') + '">' + grid + '<path d="' + path + '" class="sc-line"/>' + dots + xl + '</svg>');
    return seg.join('');
  }
  function mogoHtml(sid) {
    if (!window.Mogo) return '';
    var pts = scored(sid), top = '', more = '';
    if (pts.length === 1) {
      var x = pts[0];
      top = '<p class="sc-big"><b class="num">' + x.score + '점</b>' + (x.grade ? ' <span>' + esc(x.grade) + '</span>' : '') + ' <small class="num">' + esc(mdw(x.date) + ' · ' + (x.examName || '')) + '</small></p>';
    } else if (pts.length > 1) {
      top = '<p class="sc-sum num">' + esc(summary(pts)) + '</p>';
      if (ui.mgMore) {
        var p = ui.mgPt >= 0 ? pts[ui.mgPt] : null;
        more = '<div class="sc-mode" role="group" aria-label="그래프 기준">' +
          '<button type="button" class="sc-mode__b' + (ui.mgMode === 'score' ? ' is-on' : '') + '" data-sc-mode="score" aria-pressed="' + (ui.mgMode === 'score') + '">점수</button>' +
          '<button type="button" class="sc-mode__b' + (ui.mgMode === 'grade' ? ' is-on' : '') + '" data-sc-mode="grade" aria-pressed="' + (ui.mgMode === 'grade') + '">등급</button></div>' +
          chartHtml(pts) +
          (p ? '<div class="sc-pt"><span class="num">' + esc(mdw(p.date)) + '</span> · ' + esc(p.examName || '모의고사') + ' · <b class="num">' + p.score + '점</b>' + (p.grade ? ' · ' + esc(p.grade) : '') +
            ' <button type="button" class="btn btn--sm" data-mg-open="' + esc(p.id) + '" data-mg-title="' + esc(p.examName || '모의고사') + '">레포트 보기</button></div>' : '<p class="sc-hint">점을 누르면 그 시험을 볼 수 있어요</p>');
      }
    }
    return '<section class="sc-sec sc-mogo" id="scMogo" aria-label="모의고사 추이">' + top + more +
      (pts.length > 1 ? '<button type="button" class="sc-more" data-sc-tg="mgMore" aria-expanded="' + ui.mgMore + '">' + (ui.mgMore ? '그래프 접기 ▴' : '그래프 더 보기 ▾') + '</button>' : '') +
      '<div class="cs-mogo" data-mg-host="' + esc(sid) + '" data-mg-limit="3">' + Mogo.sectionHtml(sid, { limit: 3 }) + '</div></section>';
  }

  /* ---------- 2-1) 능력치 (ability.js · 러닝노트 홈과 같은 계산 · 20261110h) ----------
     과제 기록 저장본(app_records.data — 직원만 읽음)을 그 학생 것만 한 번 읽어 기억 · 기간 [이번 달][최근 4주][1년] · 성장 그래프 */
  var AB = { sid: '', data: null, busy: false, st: { kind: 'w4', graph: false } };
  function abLoad(sid) {
    var c = window.SB && SB.client;
    if (!c || AB.busy) return;
    AB.busy = true;
    /* 학습 분석(20261110l) — 배지 · 오답정리 · 지문 장악 점수(숫자만 · staff_scores · 101 전이면 없음)도 같이 */
    var side = Promise.all([
      Promise.resolve(c.rpc('staff_badges', { p_student: sid })).then(function (r) { return r && !r.error ? r.data : null; }, function () { return null; }),
      Promise.resolve(c.rpc('staff_scores', { p_student: sid })).then(function (r) { return r && !r.error && Array.isArray(r.data) ? r.data : []; }, function () { return []; })
    ]);
    /* 옛 기록(old · 104)도 같이 — 104 전이면 칸이 없어 오류 → data 만 다시 */
    var rec = Promise.resolve(c.from('app_records').select('data,old,fetched_at').eq('student_id', sid)).then(function (r) {
      return r && r.error ? c.from('app_records').select('data,fetched_at').eq('student_id', sid) : r;
    });
    Promise.all([rec, side]).then(function (x) {
      var r = x[0];
      AB.busy = false;
      if (AB.sid !== sid) return;
      AB.badges = x[1][0]; AB.scores = x[1][1];
      var row = (!r.error && r.data && r.data[0]) || null;
      AB.data = (row && row.data) || {};
      /* 앱 반이 둘 이상(국어 마라톤 + 문법 특강)이면 셈 반 기록만 — 규칙 한 곳 AppCls (20261229h) · 온라인 반 학생은 그대로 */
      var sv = stu(sid), onl = !!(sv && window.OnlineClass && OnlineClass.isOnline && OnlineClass.isOnline(sv.class_name || sv.className));
      if (window.AppCls && !onl) AB.data = AppCls.view(AB.data);
      if (row && row.old && typeof row.old === 'object' && Array.isArray(row.old.history)) AB.data = Object.assign({}, AB.data, { old: row.old });   /* 능력치 · 학습 분석만 합침 */
      /* 집계 중 (20261222h · sync-pend.js) — 받은 날 뒤 · 오늘 앞 평일의 안 낸 칸은 ✕ 대신 「집계 중」(세지 않음) */
      if (row && row.fetched_at && window.SyncPend) AB.data = SyncPend.mark(AB.data, row.fetched_at, today());
      if (window.QuickNote && QuickNote.state().open) QuickNote.repaint();
    }, function () { AB.busy = false; if (AB.sid === sid) { AB.data = {}; if (window.QuickNote && QuickNote.state().open) QuickNote.repaint(); } });
  }
  function abilityHtml(sid) {
    if (!window.Ability || !sid) return '';
    if (AB.sid !== sid) { AB = { sid: sid, data: null, busy: false, st: { kind: 'w4', graph: false } }; }
    if (AB.data === null) { abLoad(sid); return '<section class="sc-sec sc-ab" id="scAbility" aria-label="능력치"><p class="ab-note">능력치 불러오는 중…</p></section>'; }
    return '<section class="sc-sec sc-ab" id="scAbility" aria-label="능력치">' +
      Ability.html(AB.data, AB.st, { today: today(), small: true, card: false, id: 'scAb', open: true }) +
      (window.Analysis ? Analysis.summary(anCtx(sid)) : '') + '</section>';
  }
  /* 학습 분석 — 러닝노트와 같은 계산 · 기간은 능력치와 같이 (AB.st) */
  function anCtx(sid) {
    var s0 = stu(sid) || {};
    return { data: AB.data || {}, today: today(), state: AB.st, badges: AB.badges || null, scores: AB.scores || [], small: true, id: 'scAn', staff: true,
      parent: true, name: s0.name || '',
      onKind: function () { if (window.QuickNote) QuickNote.repaint(); },
      openSubs: window.SubView ? function (from, to) { SubView.openStaff({ student: sid, from: from, to: to, who: s0.name || '', title: (s0.name || '') + ' ' + md(from) + (from === to ? '' : '~' + md(to)) }); } : null };
  }

  /* ---------- 2-2) 온라인 마라톤 구간 (online-run.js · migration-117 · 20261117a · 20261117b 앱 기준) ----------
     온라인 반 학생만 · 앱 기준(앱과 같은 정시 제출률 · 기준 % · 학생 화면과 같은 판정) + 허브 기준(골든패스 · 사정 인정 · 직원만)
     날짜마다 「사정 인정」 체크(직원만 · online_excuse · RLS) · 허브 기준에만 반영 · 학생 · 학부모 화면에는 안 보임 */
  var RN = { sid: '', ex: null, ym: '', busy: false, msg: '', openList: false };
  function rnLoad(sid) {
    var c = window.SB && SB.client;
    if (!c) { RN.ex = []; return; }
    Promise.resolve(c.from('online_excuse').select('day').eq('student_id', sid)).then(function (r) {
      if (RN.sid !== sid) return;
      RN.ex = r && !r.error && Array.isArray(r.data) ? r.data.map(function (x) { return String(x.day).slice(0, 10); }) : [];
      RN.no117 = !!(r && r.error);
      if (window.QuickNote && QuickNote.state().open) QuickNote.repaint();
    }, function () { if (RN.sid === sid) { RN.ex = []; RN.no117 = true; } });
  }
  function onlineHtml(sid) {
    var s0 = stu(sid) || {}, OC = window.OnlineClass;
    if (!window.OnlineRun || !sid || !(OC && OC.isOnline(s0.className || s0.class_name))) return '';
    if (RN.sid !== sid) { RN = { sid: sid, ex: null, ym: '', busy: false, msg: '', openList: false }; rnLoad(sid); }
    var head = '<h3 class="sc-t">🏁 온라인 마라톤 구간</h3>';
    if (AB.sid !== sid || AB.data === null || RN.ex === null) return '<section class="sc-sec sc-run" id="scRun">' + head + '<p class="sc-hint">불러오는 중…</p></section>';
    var data = AB.data || {}, ms = OnlineRun.months(data, today());
    if (!RN.ym || ms.indexOf(RN.ym) < 0) RN.ym = ms[0];
    var o0 = OC.opts ? OC.opts(s0.className || s0.class_name) : null;     /* 반 환급 기준(허브 · 없으면 70 · 기본 구간 · 20261118c) */
    var r = OnlineRun.compute(data, RN.ym, { today: today(), excuse: RN.ex, staff: true, th: o0 && o0.refund_th != null ? o0.refund_th : null, extra: (o0 && o0.extra) || [] });   /* 반 달력 주말 숙제 날 (20261118d · 122) */
    return '<section class="sc-sec sc-run" id="scRun" aria-label="구간 완주">' + head +
      OnlineRun.staffHtml(r, { months: ms, excuse: RN.ex, busy: RN.busy || RN.no117, msg: RN.no117 ? 'migration-117 SQL 을 먼저 실행해 주세요 (사정 인정 체크)' : RN.msg, openList: RN.openList }) + '</section>';
  }
  function rnToggle(sid, day, on) {
    var c = window.SB && SB.client;
    if (!c || RN.busy) return;
    RN.busy = true; RN.openList = true; RN.msg = '';
    var q = on ? c.from('online_excuse').upsert({ student_id: sid, day: day }, { onConflict: 'student_id,day' }) : c.from('online_excuse').delete().eq('student_id', sid).eq('day', day);
    Promise.resolve(q).then(function (r) {
      RN.busy = false;
      if (r && r.error) { RN.msg = '저장하지 못했습니다 — ' + r.error.message; }
      else {
        RN.ex = (RN.ex || []).filter(function (d) { return d !== day; }).concat(on ? [day] : []);
        RN.msg = md(day) + (on ? ' 사정 인정으로 표시했어요' : ' 사정 인정을 풀었어요');
      }
      if (window.QuickNote) QuickNote.repaint();
    }, function (e) { RN.busy = false; RN.msg = '저장하지 못했습니다'; if (window.QuickNote) QuickNote.repaint(); });
  }

  /* ---------- 클릭 (창 안) — 처리했으면 true ---------- */
  function onClick(t, sid, root) {
    var rx = t.closest('[data-orn-ex]');
    if (rx && t.closest('#scRun')) { rnToggle(sid, rx.getAttribute('data-orn-ex'), !!rx.checked); return true; }
    var rm = t.closest('#scRun [data-orn-sm]');
    if (rm) { if (rm.getAttribute('data-orn-sm')) { RN.ym = rm.getAttribute('data-orn-sm'); if (window.QuickNote) QuickNote.repaint(); } return true; }
    var rs = t.closest('#scRun .orn-sdbox summary');
    if (rs) { RN.openList = !RN.openList; }
    var sv = t.closest('[data-sc-sub]');
    if (sv && window.SubView) { var dd = sv.getAttribute('data-sc-sub'), s0 = stu(sid) || {}; SubView.openStaff({ student: sid, from: dd, to: dd, who: s0.name || '', title: (s0.name || '') + ' ' + md(dd) }); return true; }
    if (window.Analysis && t.closest('#scAbility [data-an-root]') && Analysis.click(t, anCtx(sid))) return true;
    var cmx = t.closest('[data-sc-also-rm]');
    if (cmx) { cmRemove(sid, cmx.getAttribute('data-sc-also-rm')); return true; }
    if (t.closest('[data-sc-al]')) { AL.open = !AL.open; AL.msg = ''; alRepaint(); return true; }
    var alp = t.closest('[data-sc-al-pick]');
    if (alp) { alSet(sid, +alp.getAttribute('data-sc-al-pick')); return true; }
    if (t.closest('[data-sc-al-set]')) { var inp = root && root.querySelector('[data-sc-al-in]'), v = inp ? String(inp.value || '').replace(/\D/g, '') : ''; if (!v) { AL.msg = '앱 학생 번호를 넣어 주세요'; alRepaint(); } else alSet(sid, +v); return true; }
    if (t.closest('[data-sc-al-clear]')) { alSet(sid, null); return true; }
    if (t.closest('[data-sc-al-find]')) { alFind(sid); return true; }
    var ab = t.closest('#scAbility [data-ab-k], #scAbility [data-ab-graph], #scAbility [data-ab-go], #scAbility [data-ab-open]');
    if (ab) {
      if (ab.hasAttribute('data-ab-k')) { AB.st.kind = ab.getAttribute('data-ab-k'); AB.st.picked = true; }
      else if (ab.hasAttribute('data-ab-graph')) AB.st.graph = !AB.st.graph;
      else if (ab.hasAttribute('data-ab-open')) AB.st.open = !Ability.isOpen(AB.st, { open: true });         /* 코치룸은 처음부터 펼침 (20261113g) */
      else { if (window.Preview) Preview.open(sid, 'parent', 'app'); return true; }
      if (window.QuickNote) QuickNote.repaint();
      return true;
    }
    var b = t.closest('[data-sc-tg], [data-sc-wk], [data-sc-mode], [data-sc-pt], [data-sc-edit], [data-sc-save], [data-sc-pv], [data-sc-hwall], [data-sc-pin], [data-sc-unpin], [data-sc-smscopy]');
    if (!b) return false;
    if (b.hasAttribute('data-sc-unpin')) { unpin(sid); return true; }
    if (b.hasAttribute('data-sc-smscopy')) { smsCopy(b.getAttribute('data-sc-smscopy')); return true; }
    if (b.hasAttribute('data-sc-tg')) { var k = b.getAttribute('data-sc-tg'); ui[k] = !ui[k]; if (k === 'hwMore' && !ui[k]) ui.wk = -1; }
    else if (b.hasAttribute('data-sc-wk')) { var i = +b.getAttribute('data-sc-wk'); ui.wk = ui.wk === i ? -1 : i; }
    else if (b.hasAttribute('data-sc-mode')) ui.mgMode = b.getAttribute('data-sc-mode') === 'grade' ? 'grade' : 'score';
    else if (b.hasAttribute('data-sc-pt')) { var j = +b.getAttribute('data-sc-pt'); ui.mgPt = ui.mgPt === j ? -1 : j; }
    else if (b.hasAttribute('data-sc-edit')) { ui.edit = !ui.edit; }
    else if (b.hasAttribute('data-sc-save')) { saveInfo(sid, root); return true; }
    else if (b.hasAttribute('data-sc-pv')) { if (window.Preview) Preview.open(sid, 'parent'); return true; }
    else if (b.hasAttribute('data-sc-hwall')) { if (window.Preview) Preview.open(sid, 'parent', 'app'); return true; }
    else if (b.hasAttribute('data-sc-pin')) { if (window.QuickNote) QuickNote.pin(); return true; }
    if (window.QuickNote) QuickNote.repaint();
    return true;
  }

  window.StuCard = { reset: reset, pinRefresh: function (sid) { var w = document.querySelector('[data-sc-pinwrap]'); if (w) w.innerHTML = pinHtml(sid); }, infoHtml: infoHtml, hwHtml: hwHtml, abilityHtml: abilityHtml, onlineHtml: onlineHtml, mogoHtml: mogoHtml, onClick: onClick, state: function () { return ui; },
    mogoChanged: function () { if (window.QuickNote && QuickNote.state().open) QuickNote.repaint(true); } };
  window.StudentCard = window.StuCard;
})();
