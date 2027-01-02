/* ============================================================
   classes.js — 반 관리 (학생 → 명단 → [반 관리] · 직원 모두)

   · 이름 바꾸기 — 그 반의 모든 기록이 새 이름을 따라간다 (서버 함수 class_rename 이 한 번에)
   · 보관 / 되살리기 — 보관한 반은 모든 반 목록에서 숨긴다. 기록 · 학생은 그대로
   · 삭제 — 학생(퇴원생 포함) 0명 · 기록 0건인 반만 버튼이 보인다
   · 수업 설정 (20261031w · migration-049) — 수업 시작 · 끝 시각 · 종강일 · 담당 운영진(여러 명) · 필기 알림 켜기/끄기 · 끝나기 몇 분 전(기본 5)
     종강일 다음 날부터 필기 알림 · 챙길 학생에서 빠지고, 마지막 수업 레포트를 보내거나 건너뛰면 「오늘」 · 레포트 발송 대상에서 빠져 반 고르기에서 「종강」으로 접힌다 · 언제든 바꿀 수 있다
   · 입장 링크 (20270103b · migration-269) — 반 입장 페이지 주소(https 만) · 문자 {입장링크} · 웰컴 문자에 그 학생 반 주소로 · 저장은 class_entry_url_set(반 관리와 같은 확인 _need_teacher · 반 변경 기록 「입장 링크 바꿈」)
   · 앱 핀번호(입장코드 · 마라톤 앱 「핀번호」) — 그 반 학생을 등록할 때 「마라톤 앱 안내 문자」의 입장코드 칸에 저절로 (classes.app_code · migration-040 · 20261031m)
   전부 서버 함수(class_*)가 teacher 인지 다시 확인한다. 바뀐 내용은 class_log 에 남는다.
   ============================================================ */

(function () {
  'use strict';

  var $ = UI.$;
  function sb() { return SB.client; }
  function toast(m, k) { UI.toast(m, k); }
  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function fmtDT(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function classKey(n) { return String(n || '').replace(/\s+/g, '').replace(/반$/, '').toLowerCase(); }

  var modal = $('#classAdminModal');
  var data = null;
  var editing = '';          /* 이름을 바꾸고 있는 반 */
  var busy = false;

  var TABLE_NAMES = {
    students: '학생', class_info: '반 현황', class_codes: '공용 링크', class_notices: '반 공지', week_common: '레포트 반 공통',
    tb_class_academy: '교재 학원', tb_class_books: '교재', tb_class_dates: '교재 일정', tb_issues: '교재 지급',
    tb_order_lines: '교재 주문', tb_bill_plans: '청구 계획', tb_bills: '청구서', note_photos: '필기 사진', exams: '시험'
  };

  function isMissing(msg) { return /Could not find the function|does not exist|schema cache/i.test(msg || ''); }

  function load() {
    return sb().rpc('class_admin_get').then(function (r) {
      if (r.error) {
        $('#caBody').innerHTML = isMissing(r.error.message)
          ? '<p class="panel__hint">반 관리용 함수가 아직 없습니다. Supabase SQL Editor 에서 <code>migration-010-class-admin.sql</code> 을 먼저 실행해 주세요.</p>'
          : '<p class="panel__hint">' + esc(r.error.message) + '</p>';
        data = null;
        return;
      }
      data = r.data;
      if (editing && !data.classes.some(function (c) { return c.name === editing; })) editing = '';
      /* 앱 입장코드 — classes 표에서 (040 전이면 칸 없이 「—」) */
      return sb().from('classes').select('*').then(function (q) {
        var by = {};
        if (!q.error) (q.data || []).forEach(function (x) { by[x.name] = x; });
        data.classes.forEach(function (c) {
          var x = by[c.name] || {};
          c.app_code = q.error || !('app_code' in x) ? (q.error ? null : '') : (x.app_code || '');
          c.entry_url = q.error || !('entry_url' in x) ? null : (x.entry_url || '');   /* 269 전이면 칸 없이 「—」 */
          c.meta = 'end_time' in x ? { start: String(x.start_time || '').slice(0, 5), end: String(x.end_time || '').slice(0, 5), endOn: x.end_on || '', staff: x.staff_emails || [], remind: !!x.note_remind, min: x.remind_min || 5 } : null;
        });
      }, function () {}).then(function () {
        return (window.ClassNew ? ClassNew.loadLinks() : Promise.resolve()).then(function () { return window.OnlineClass ? OnlineClass.load() : null; });   /* 이어진 앱 반 (class-new.js · 222) */                         /* 반 종류 (online.js · 107) */
      }).then(function () {
        /* AI 기본 요청 — 「이 요청을 이 반 기본으로 기억하기」 (aipolish.js · migration-043 · 20261031p) · 043 전이면 「—」 */
        return window.AiPolish ? AiPolish.memAll().then(function (m) { aiReq = m; }) : null;
      }).then(render);
    });
  }

  var aiReq = null;
  /* 「수업 · 종강」 칸 — 18:30~22:00 · 종강 11/5 · 담당 2명 · 필기 알림 5분 전 [수업 설정] (049 전이면 「—」) */
  function mdOf(iso) { return iso ? (+iso.slice(5, 7)) + '/' + (+iso.slice(8, 10)) : ''; }
  function metaCell(c) {
    if (!c.meta) return '<span class="muted-note">—</span>';
    var m = c.meta, ended = m.endOn && m.endOn < DDay.today();
    return '<span class="ca-meta__t num">' + (m.start || m.end ? esc((m.start || '?') + '~' + (m.end || '?')) : '<span class="muted-note">시각 없음</span>') +
      (m.endOn ? ' · ' + (ended ? '<b class="ca-ended">종강</b> ' : '종강 ') + esc(mdOf(m.endOn)) : '') + '</span>' +
      '<span class="muted-note ca-meta__s">' + (m.staff.length ? '담당 ' + m.staff.length + '명' : '담당 전체') + ' · ' + (m.remind ? '필기 알림 ' + m.min + '분 전' : '필기 알림 끔') + '</span>' +
      '<button class="btn btn--sm" type="button" data-ca="meta">수업 설정</button>';
  }

  /* ---------- 수업 설정 창 ---------- */
  var metaFor = '';
  var staffList = null;
  function openMeta(c) {
    metaFor = c.name;
    var m = c.meta || { start: '', end: '', endOn: '', staff: [], remind: false, min: 5 };
    $('#cmTitle').textContent = c.name + ' · 수업 설정';
    $('#cmtStart').value = m.start || ''; $('#cmtEnd').value = window.Lesson && Lesson.endIn ? Lesson.endIn(m.end) : (m.end || ''); $('#cmtEndOn').value = m.endOn || '';
    $('#cmtRemind').checked = !!m.remind; $('#cmtMin').value = m.min || 5;
    var hwSel = $('#cmtHw'), hm0 = Store.hwMode ? Store.hwMode(c.name) : 'auto';                 /* 과제 요일 (migration-257 · 20261229l) */
    if (hwSel) { hwSel.value = hm0 === 'other' ? 'auto' : hm0; hwSel.dataset.was = hwSel.value; var sc0 = Store.schedOf(c.name); hwSel.querySelector('[value="after"]').disabled = !(sc0 && sc0.dow >= 1 && sc0.dow <= 5); }
    $('#cmtStaff').innerHTML = '<p class="muted-note">운영진 불러오는 중…</p>';
    $('#cmtError').textContent = '';
    Layer.show($('#classMetaModal'));
    sb().rpc('staff_list').then(function (r) {
      staffList = r.error ? [] : ((r.data && r.data.staff) || []).filter(function (s) { return s.active; });
      $('#cmtStaff').innerHTML = staffList.length ? staffList.map(function (s) {
        return '<label class="chk-inline cm-staff"><input type="checkbox" value="' + esc(s.email) + '"' + (m.staff.indexOf(s.email) !== -1 ? ' checked' : '') + '> ' + esc(s.name || s.email) + '</label>';
      }).join('') : '<p class="muted-note">운영진 목록을 불러오지 못했습니다 (migration-047)</p>';
    });
  }
  function saveMeta() {
    var c = find(metaFor);
    if (!c) return;
    var staff = Array.prototype.map.call(document.querySelectorAll('#cmtStaff input:checked'), function (x) { return x.value; });
    var args = { p_class: c.name, p_start: $('#cmtStart').value || '', p_end: window.Lesson && Lesson.endOut ? Lesson.endOut($('#cmtStart').value, $('#cmtEnd').value) : ($('#cmtEnd').value || ''), p_end_on: $('#cmtEndOn').value || null,   /* 끝 00:00 = 자정 24:00 */
                 p_staff: staff, p_remind: $('#cmtRemind').checked, p_min: parseInt($('#cmtMin').value, 10) || 5 };
    if (args.p_remind && !args.p_end) { $('#cmtError').textContent = '필기 알림을 켜려면 수업 끝 시각을 넣어 주세요.'; return; }
    sb().rpc('class_meta_set', args).then(function (r) {
      if (r.error) { $('#cmtError').textContent = isMissing(r.error.message) ? 'migration-049 SQL 을 먼저 실행해 주세요.' : r.error.message; return; }
      var m = { start: args.p_start, end: args.p_end, endOn: args.p_end_on || '', staff: (r.data && r.data.staff) || staff, remind: args.p_remind, min: args.p_min };
      c.meta = m;
      Store.setMetaLocal(c.name, m);
      var hwSel = $('#cmtHw'), hwP = hwSel && Store.setHw && hwSel.value !== hwSel.dataset.was ? Store.setHw(c.name, hwSel.value) : Promise.resolve(null);
      hwP.then(function () {
        $('#classMetaModal').close();
        toast(c.name + ' 수업 설정을 저장했습니다', 'good');
        render();
        window.dispatchEvent(new CustomEvent('jt:roster-changed'));
      }, function (e) { $('#cmtError').textContent = '과제 요일 — ' + ((e && e.message) || e); });
    });
  }
  $('#cmtSave').addEventListener('click', saveMeta);
  $('#cmtCancel').addEventListener('click', function () { $('#classMetaModal').close(); });
  function aiCell(c) {
    if (!aiReq) return '<span class="muted-note">—</span>';
    var l = aiReq[c.name] || [];
    return l.length ? '<span class="ca-ai">' + l.map(function (x) {
      return '<span class="aip-mem__c">' + esc(x.request) + '<button type="button" class="aip-mem__x" data-ca-aidel="' + esc(x.id) + '" aria-label="' + esc('「' + x.request + '」 지우기') + '">×</button></span>';
    }).join('') + '</span>' : '<span class="muted-note">없음</span>';
  }
  function records(c) {
    var p = [];
    if (+c.reports)  p.push('레포트 ' + c.reports);
    if (+c.notices)  p.push('공지 ' + c.notices);
    if (+c.textbook) p.push('교재 ' + c.textbook);
    if (+c.exam)     p.push('시험');
    if (+c.photos)   p.push('필기 ' + c.photos);
    if (+c.info)     p.push('반 현황');
    if (+c.videos)   p.push('영상 ' + c.videos);
    if (+c.files)    p.push('자료 ' + c.files);
    if (+c.summaries) p.push('AI 요약 ' + c.summaries);
    if (+c.reviews)  p.push('복습테스트 ' + c.reviews);
    return p.length ? p.join(' · ') : '<span class="muted-note">없음</span>';
  }

  /* 복습테스트 칸 — 기본 시험 목록 + [복습테스트 없음] (20261231a · migration-260 · 0개) */
  function namesCell(c) {
    var none = !(c.review_names || []).length;
    return '<input class="input ca-names" type="text" maxlength="110" data-ca-names value="' + esc((c.review_names || []).join(', ')) + '"' + (none ? ' disabled placeholder="복습테스트 없음"' : '') +
      ' aria-label="복습테스트 기본 시험 목록 (쉼표로 나눠 순서대로)">' +
      '<label class="ca-none"><input type="checkbox" data-ca-none' + (none ? ' checked' : '') + '> 복습테스트 없음</label>';
  }
  function canDelete(c) { return +c.active === 0 && +c.records === 0; }

  function row(c, keys) {
    var like = data.classes.filter(function (x) { return x.name !== c.name && classKey(x.name) === classKey(c.name); })
      .map(function (x) { return x.name; });
    var nameCell = editing === c.name
      ? '<div class="ca-rename"><input class="input" id="caNewName" type="text" maxlength="30" autocomplete="off" value="' + esc(c.name) + '">' +
        '<button class="btn btn--sm btn--primary" type="button" data-ca="rename-ok">바꾸기</button>' +
        '<button class="btn btn--sm btn--ghost" type="button" data-ca="rename-cancel">취소</button></div>'
      : '<span class="roster__name">' + esc(c.name) + '</span>' +
        (window.OnlineClass ? OnlineClass.kindHtml(c.name) : '') +                       /* 온라인 반 표시 (online.js · migration-107 · 20261113b) */
        (window.ClassNew ? ClassNew.linksHtml(c.name, c.archived) : '') +                /* 앱 반 이어 붙이기 (222) */
        (like.length ? ' <span class="ca-like" title="이름이 비슷한 반 — 합치지 않습니다">비슷한 이름: ' + esc(like.join(', ')) + '</span>' : '') +
        (c.archived ? '<br><span class="muted-note">보관 — ' + esc(c.archived_by || '') + ' · ' + esc(fmtDT(c.archived_at)) + '</span>' : '');
    var acts = editing === c.name ? '' :
      '<button class="btn btn--sm" type="button" data-ca="rename">이름 바꾸기</button>' +
      (window.OnlineClass && !c.archived ? '<button class="btn btn--sm" type="button" data-ca="kind">반 종류</button>' : '') +
      /* 온라인 반 — 학생별 1 · 2 · 3구간 완주 표 · 월말 환급 확인용 (online-run-admin.js · 117 · 20261117a) */
      (window.OnlineRunTable && window.OnlineClass && !c.archived && OnlineClass.isOnline(c.name) ? '<button class="btn btn--sm" type="button" data-ca="run">🏁 구간 완주 표</button>' : '') +
      (c.archived ? '<button class="btn btn--sm btn--primary" type="button" data-ca="restore">되살리기</button>'
                  : '<button class="btn btn--sm" type="button" data-ca="archive">보관</button>') +
      (canDelete(c) ? '<button class="btn btn--sm btn--danger" type="button" data-ca="delete">삭제</button>' : '');
    return '<tr data-name="' + esc(c.name) + '"' + (c.archived ? ' class="is-archived"' : '') + '>' +
      '<td>' + nameCell + '</td>' +
      '<td class="num">' + (+c.active) + '</td>' +
      '<td class="num">' + (+c.left) + '</td>' +
      '<td>' + records(c) + '</td>' +
      '<td>' + (c.review_names == null ? '<span class="muted-note">—</span>'
        : namesCell(c)) + '</td>' +
      '<td>' + (c.app_code == null ? '<span class="muted-note">—</span>'
        : '<input class="input ca-code" type="text" maxlength="30" autocomplete="off" spellcheck="false" data-ca-code value="' + esc(c.app_code) + '" placeholder="예: 993677" aria-label="' + esc(c.name) + ' 앱 핀번호(입장코드)">') + '</td>' +
      '<td>' + (c.entry_url == null ? '<span class="muted-note">—</span>'
        : '<input class="input ca-url" type="url" inputmode="url" maxlength="300" autocomplete="off" spellcheck="false" data-ca-url value="' + esc(c.entry_url) + '" placeholder="https://…" aria-label="' + esc(c.name) + ' 입장 링크">') + '</td>' +
      '<td>' + aiCell(c) + '</td>' +
      '<td class="ca-meta">' + metaCell(c) + '</td>' +
      '<td class="roster__actions tb-acts">' + acts + '</td></tr>';
  }

  function table(list, empty) {
    if (!list.length) return '<p class="panel__hint">' + empty + '</p>';
    return '<div class="roster-scroll"><table class="roster tb-table ca-table"><thead><tr>' +
      '<th>반</th><th>재원</th><th>퇴원</th><th>기록</th><th title="반 수업일마다 저절로 생기는 복습테스트 — 쉼표로 나눠 순서대로 (예: 복습 TEST, 화작문 TEST). 그 주만 끄기 · 더 넣기는 레포트 발송 → 1 작성 반 공통에서">복습 시험 (순서대로)</th><th title="마라톤 앱 관리자 → 클래스 → 클래스 정보 → 핀번호 (예: 993677). 문자 {앱입장코드} · 웰컴 문자에 저절로 들어갑니다 (바꿀 수 있음)">앱 핀번호(입장코드)</th><th title="반 입장 페이지 주소 (https 만) — 문자 {입장링크} · 웰컴 문자에 그 학생 반 주소로 들어갑니다 · 비어 있는 반 학생에게는 {입장링크} 글을 보내지 않음 · 반 관리 화면과 같은 사람만 바꿈">입장 링크</th><th title="AI 결과 창 「이 요청을 이 반 기본으로 기억하기」로 남긴 요청 — 다음 AI 초안부터 처음부터 따릅니다 · ×로 지웁니다">AI 기본 요청</th><th title="수업 시작 · 끝 시각 · 종강일 · 담당 운영진 · 필기 알림">수업 · 종강</th><th></th></tr></thead><tbody>' +
      list.map(row).join('') + '</tbody></table></div>';
  }

  var ACT = { rename: '이름 바꿈', archive: '보관', restore: '되살림', delete: '삭제', entry: '입장 링크 바꿈' };

  function logLine(l) {
    var what = l.action === 'rename' ? '‘' + l.old_name + '’ → ‘' + l.new_name + '’' : '‘' + l.old_name + '’';
    var d = l.detail || {};
    var extra = '';
    if (l.action === 'rename') {
      extra = Object.keys(d).map(function (k) { return (TABLE_NAMES[k] || k) + ' ' + d[k]; }).join(' · ');
    } else if (l.action === 'entry') {
      extra = d.url ? d.url : '지움';
    } else if (l.action === 'archive' && +d.active) {
      extra = '재원생 ' + d.active + '명';
    }
    return '<li><span class="num">' + esc(fmtDT(l.at)) + '</span> <b>' + esc(l.by_name || '') + '</b> — ' +
      esc(ACT[l.action] || l.action) + ' ' + esc(what) + (extra ? ' <span class="muted-note">(' + esc(extra) + ')</span>' : '') + '</li>';
  }

  function render() {
    if (!data) return;
    var on = data.classes.filter(function (c) { return !c.archived; });
    var off = data.classes.filter(function (c) { return c.archived; });
    var showOff = $('#caShowArchived').checked;
    $('#caBody').innerHTML =
      (window.ClassNew ? '<div class="ca-newbar"><button class="btn btn--sm btn--primary" type="button" data-ca-new>+ 새 반 만들기</button>' +
        '<span class="field__hint">학생이 없어도 · 요일 · 시간 · 개강 · 종강 · 앱 반까지 한 번에</span></div>' : '') +
      table(on, '반이 없습니다. 위 [+ 새 반 만들기]로 만들 수 있습니다.') +
      '<p class="field__hint">[삭제]는 학생(퇴원생 포함)이 0명이고 레포트 · 공지 · 교재 · 시험 · 필기 기록이 하나도 없는 반에만 보입니다. 기록이 있으면 보관만 할 수 있습니다.</p>' +
      (showOff ? '<div class="extra-head" style="margin-top:14px"><span class="extra-head__title">보관된 반 ' + off.length + '개</span></div>' +
                 table(off, '보관된 반이 없습니다.') : (off.length ? '<p class="field__hint">보관된 반 ' + off.length + '개 — 아래 [보관된 반 보기]를 켜면 되살릴 수 있습니다.</p>' : '')) +
      '<div class="extra-head" style="margin-top:14px"><span class="extra-head__title">최근 변경 기록</span></div>' +
      (data.log.length ? '<ul class="ca-log">' + data.log.map(logLine).join('') + '</ul>' : '<p class="panel__hint">아직 없습니다.</p>');
    if (editing) {
      var inp = $('#caNewName');
      if (inp) { inp.focus(); inp.select(); }
    }
  }

  function find(name) { return data && data.classes.find(function (c) { return c.name === name; }); }

  /* 서버에서 바꾼 뒤 — 이 창 · 다른 탭들의 반 목록을 새로 */
  function after(msg) {
    toast(msg, 'good');
    return Promise.all([load(), Store.refreshAll().catch(function () {})]).then(function () {
      window.dispatchEvent(new CustomEvent('jt:roster-changed'));
    });
  }

  function fail(x) {
    var m = x && x.message || String(x);
    toast(m, 'bad');
    if (/없습니다|먼저/.test(m)) load();
  }

  function call(fn, args) {
    return sb().rpc(fn, args).then(function (r) {
      if (r.error) throw new Error(r.error.message);
      return r.data;
    });
  }

  function doRename(c) {
    var w = ($('#caNewName').value || '').replace(/\s+/g, ' ').trim();
    if (!w) { toast('새 반 이름을 적어 주세요', 'bad'); return; }
    if (w === c.name) { editing = ''; render(); return; }
    if (w.length > 30) { toast('반 이름은 30자까지 적을 수 있습니다', 'bad'); return; }
    if (find(w)) { toast('‘' + w + '’ 반이 이미 있습니다' + (find(w).archived ? ' (보관된 반)' : '') + '. 다른 이름을 적어 주세요', 'bad'); return; }
    var like = data.classes.filter(function (x) { return x.name !== c.name && classKey(x.name) === classKey(w); });
    UI.confirmAsk('반 이름 바꾸기',
      '‘' + c.name + '’ → ‘' + w + '’ 으로 바꿉니다. 학생 ' + (+c.active + +c.left) + '명과 레포트 · 반 현황 · 공용 링크 · 반 공지 · 시험 · 교재 · 필기 기록이 모두 새 이름을 따라갑니다.' +
      ' 학부모가 받은 반 공지 링크는 그대로 열립니다.' +
      (like.length ? ' (이름이 비슷한 반: ' + like.map(function (x) { return x.name; }).join(', ') + ' — 합치지 않습니다)' : ''), '바꾸기')
      .then(function (ok) {
        if (!ok) return;
        busy = true;
        return call('class_rename', { p_old: c.name, p_new: w }).then(function () {
          editing = '';
          return after('‘' + c.name + '’ 반 이름을 ‘' + w + '’ 으로 바꿨습니다');
        });
      }).catch(fail).then(function () { busy = false; });
  }

  function doArchive(c) {
    busy = true;
    call('class_archive', { p_name: c.name, p_archive: true, p_confirm: false }).then(function (r) {
      if (r && r.need_confirm) {
        return UI.confirmAsk('반 보관',
          '재원생 ' + r.active + '명이 있습니다. 보관하면 학생 추가 · 작성 · 반 공지 · 시험 · 교재 · 「오늘」 반 카드 등 모든 반 목록에서 ‘' + c.name + '’ 반이 숨겨집니다.' +
          ' 학생과 기록은 그대로이고, 학생은 명단과 「오늘」의 챙겨야 할 학생에 계속 나옵니다. 그래도 보관할까요?', '보관')
          .then(function (ok) {
            if (!ok) return;
            return call('class_archive', { p_name: c.name, p_archive: true, p_confirm: true })
              .then(function () { return after('‘' + c.name + '’ 반을 보관했습니다'); });
          });
      }
      return after('‘' + c.name + '’ 반을 보관했습니다');
    }).catch(fail).then(function () { busy = false; });
  }

  function doRestore(c) {
    busy = true;
    call('class_archive', { p_name: c.name, p_archive: false, p_confirm: false })
      .then(function () { return after('‘' + c.name + '’ 반을 되살렸습니다'); })
      .catch(fail).then(function () { busy = false; });
  }

  function doDelete(c) {
    UI.confirmAsk('반 삭제', '‘' + c.name + '’ 반을 완전히 지웁니다. 학생과 기록이 하나도 없는 반이라 지워도 잃는 기록은 없습니다.', '삭제')
      .then(function (ok) {
        if (!ok) return;
        busy = true;
        return call('class_delete', { p_name: c.name }).then(function () { return after('‘' + c.name + '’ 반을 지웠습니다'); });
      }).catch(fail).then(function () { busy = false; });
  }

  $('#caBody').addEventListener('click', function (e) {
    if (e.target.closest('[data-ca-new]')) { if (!busy) ClassNew.open(); return; }
    var ad = e.target.closest('[data-ca-aidel]');
    if (ad) { AiPolish.memDel(ad.dataset.caAidel).then(function (ok) { if (ok) { UI.toast('기억한 요청을 지웠습니다', 'good'); render(); } }); return; }
    var b = e.target.closest('[data-ca]');
    if (!b || busy) return;
    var c = find(b.closest('tr').dataset.name);
    if (!c) return;
    var act = b.dataset.ca;
    if (act === 'meta') { openMeta(c); return; }
    if (act === 'applink') { ClassNew.openLink(c.name); return; }
    if (act === 'appdel') { var lk = ClassNew.linkOf(c.name, b.dataset.lid); ClassNew.delLink(b.dataset.lid, (lk && lk.title) || '앱 반').then(function (ok) { if (ok) after(c.name + ' 앱 반 연결을 끊었습니다'); }); return; }
    if (act === 'kind') { OnlineClass.openKind(c.name); return; }
    if (act === 'run') { OnlineRunTable.open(c.name); return; }
    if (act === 'rename') { editing = c.name; render(); return; }
    if (act === 'rename-cancel') { editing = ''; render(); return; }
    if (act === 'rename-ok') { doRename(c); return; }
    if (act === 'archive') doArchive(c);
    if (act === 'restore') doRestore(c);
    if (act === 'delete') doDelete(c);
  });

  /* 복습테스트 기본 시험 목록 (migration-025) — 쉼표로 나눠 순서대로 · 칸에서 나오면 저장. 이미 만들어진 주는 그대로, 앞으로 생기는 주부터
     20261231a(migration-260) — [복습테스트 없음] 고르면 0개: 수업일마다 시험이 안 생김 · 필기 알림에 「복습테스트 기록」 안 붙음 ·
     오늘 이후 그 반 기본 시험(낸 학생 없음)은 지우지 않고 「이번 주 빼기」 · 다시 이름을 넣으면 그 줄만 되살림 */
  function saveNames(c, names, inp) {
    var back = function () { if (inp) { inp.value = (c.review_names || []).join(', '); inp.disabled = !(c.review_names || []).length; } var b = inp && inp.parentNode.querySelector('[data-ca-none]'); if (b) b.checked = !(c.review_names || []).length; };
    sb().rpc('class_review_names_set', { p_name: c.name, p_names: names }).then(function (r) {
      if (r.error) {
        var m = r.error.message || '';
        UI.toast(/Could not find the function|schema cache/i.test(m) ? 'migration-025 SQL 을 먼저 실행해 주세요' : /1 ~ 5개/.test(m) && !names.length ? '「복습테스트 없음」은 migration-260 SQL 을 먼저 실행해 주세요' : m, 'bad');
        back(); return;
      }
      c.review_names = (r.data && r.data.review_names) || names;
      back();
      var k = r.data && +r.data.changed || 0;
      UI.toast(c.review_names.length ? '‘' + c.name + '’ 복습테스트 — ' + c.review_names.join(' · ') + ' (앞으로 생기는 수업일부터' + (k ? ' · 꺼 둔 ' + k + '개 되살림' : '') + ')'
        : '‘' + c.name + '’ 복습테스트 없음 — 수업일마다 시험이 생기지 않아요' + (k ? ' (이미 만든 ' + k + '개는 지우지 않고 「이번 주 빼기」)' : ''), 'good');
    });
  }
  $('#caBody').addEventListener('change', function (e) {
    var none = e.target.dataset.caNone != null;
    if (e.target.dataset.caNames == null && !none) return;
    var c = find(e.target.closest('tr').dataset.name);
    if (!c) return;
    var inp = e.target.closest('td').querySelector('[data-ca-names]');
    if (none) {
      if (e.target.checked) { saveNames(c, [], inp); return; }
      inp.disabled = false; inp.focus();
      UI.toast('시험 이름을 쉼표로 나눠 적고 칸에서 나오면 저장돼요', 'info');
      return;
    }
    var names = e.target.value.split(/[,，]/).map(function (x) { return x.trim(); }).filter(Boolean);
    if (!names.length || names.length > 5 || names.some(function (n) { return n.length > 20; })) {
      UI.toast('시험은 1 ~ 5개, 이름은 20자까지 — 쉼표로 나눠 적어 주세요 (시험을 안 보면 「복습테스트 없음」)', 'bad'); e.target.value = (c.review_names || []).join(', '); return;
    }
    saveNames(c, names, inp);
  });

  /* 앱 입장코드 (migration-040) — 칸에서 나오면 저장 · 비우면 지움 */
  $('#caBody').addEventListener('change', function (e) {
    if (e.target.dataset.caCode == null) return;
    var c = find(e.target.closest('tr').dataset.name);
    if (!c) return;
    var code = e.target.value.trim();
    if (code && !/^[A-Za-z0-9가-힣_-]{2,30}$/.test(code)) {
      UI.toast('앱 핀번호(입장코드)는 숫자 · 영문 2 ~ 30자로 적어 주세요 (띄어쓰기 없이)', 'bad'); e.target.value = c.app_code || ''; return;
    }
    sb().rpc('class_app_code_set', { p_name: c.name, p_code: code }).then(function (r) {
      if (r.error) { UI.toast(/Could not find the function|schema cache/i.test(r.error.message) ? 'migration-040 SQL 을 먼저 실행해 주세요' : r.error.message, 'bad'); e.target.value = c.app_code || ''; return; }
      c.app_code = code;
      UI.toast('‘' + c.name + '’ 앱 핀번호(입장코드) — ' + (code || '지움'), 'good');
    });
  });

  /* 입장 링크 (migration-269) — 칸에서 나오면 저장 · https 만 · 비우면 지움 · 서버가 반 관리와 같은 확인(_need_teacher) */
  $('#caBody').addEventListener('change', function (e) {
    if (e.target.dataset.caUrl == null) return;
    var c = find(e.target.closest('tr').dataset.name);
    if (!c) return;
    var url = e.target.value.trim();
    if (url && !(url.length <= 300 && /^https:\/\/[A-Za-z0-9.-]+(\/[^\s<>"'{}]*)?$/.test(url))) {
      UI.toast('입장 링크는 https:// 로 시작하는 주소만 넣을 수 있어요 (띄어쓰기 없이)', 'bad'); e.target.value = c.entry_url || ''; return;
    }
    if (url === (c.entry_url || '')) return;
    sb().rpc('class_entry_url_set', { p_name: c.name, p_url: url }).then(function (r) {
      if (r.error) { UI.toast(/Could not find the function|schema cache/i.test(r.error.message) ? 'migration-269 SQL 을 먼저 실행해 주세요' : r.error.message, 'bad'); e.target.value = c.entry_url || ''; return; }
      c.entry_url = url;
      UI.toast('‘' + c.name + '’ 입장 링크 — ' + (url || '지움'), 'good');
    });
  });

  /* (예전) 복습테스트 기본 문항 수 — migration-025 뒤로는 학생이 전체 문항 수를 적으므로 칸이 없다 */
  $('#caBody').addEventListener('change', function (e) {
    if (e.target.dataset.caQ == null) return;
    var c = find(e.target.closest('tr').dataset.name);
    var q = Math.round(Number(e.target.value));
    if (!c) return;
    if (!(q >= 1 && q <= 100)) { UI.toast('문항 수는 1 ~ 100 으로 적어 주세요', 'bad'); e.target.value = c.review_q; return; }
    sb().rpc('class_review_q_set', { p_name: c.name, p_q: q }).then(function (r) {
      if (r.error) { UI.toast(/Could not find the function|schema cache/i.test(r.error.message) ? 'migration-013 SQL 을 먼저 실행해 주세요' : r.error.message, 'bad'); e.target.value = c.review_q; return; }
      c.review_q = q;
      UI.toast('‘' + c.name + '’ 복습테스트 기본 ' + q + '문항 — 앞으로 생기는 주부터', 'good');
    });
  });

  $('#caBody').addEventListener('keydown', function (e) {
    if (e.target.id !== 'caNewName') return;
    if (e.key === 'Enter') { e.preventDefault(); var c = find(editing); if (c && !busy) doRename(c); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); editing = ''; render(); }
  });

  $('#caShowArchived').addEventListener('change', render);
  /* 새 반 · 앱 반 잇기 저장 뒤 — 이 창 · 다른 탭 반 목록 새로 (class-new.js) */
  window.addEventListener('jt:class-made', function () { Promise.all([load(), Store.refreshAll().catch(function () {})]).then(function () { window.dispatchEvent(new CustomEvent('jt:roster-changed')); }); });
  window.addEventListener('jt:class-kinds', function () { if (modal.open) render(); });
  $('#btnClassAdminClose').addEventListener('click', function () { modal.close(); });

  $('#btnClassAdmin').addEventListener('click', function () {
    editing = '';
    data = null;
    $('#caBody').innerHTML = '<p class="panel__hint">불러오는 중…</p>';
    Layer.show(modal);
    load();
  });

  /* 직원(조교 · 선생님) 계정에 버튼을 보인다 (서버 함수도 직원인지 다시 확인한다) */
  window.addEventListener('jt:loaded', function () {
    var oi = $('#moreOnlineImport'), fi = $('#moreFinish'), ti = $('#moreTrial');   /* 더보기 「📥 온라인 반 가져오기」 (20261113f) · 「🏁 완주증」 (20261114a) · 「🧪 체험반」 (20261225h) */
    $('#btnClassAdmin').hidden = true;
    if (oi) oi.hidden = true;
    if (fi) fi.hidden = true;
    if (ti) ti.hidden = true;
    DB.myStaff().then(function (m) { $('#btnClassAdmin').hidden = !(m && m.role); if (oi) oi.hidden = !(m && m.role); if (fi) fi.hidden = !(m && m.role); if (ti) ti.hidden = !(m && m.role); }).catch(function () {});
  });

  /* 다른 기기에서 반이 바뀌면 — 이름을 고치는 중이 아니면 새로 */
  window.addEventListener('jt:refreshed', function (e) {
    if (modal.open && !editing && !busy && !(e.detail && e.detail.local)) load();
  });

})();
