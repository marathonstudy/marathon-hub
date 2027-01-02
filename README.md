작업 전 .local/HANDOVER.md를 먼저 읽을 것

# 마라톤 코치룸 · 마라톤국어 러닝노트

**마라톤 코치룸**(선생님·조교 관리 페이지)과 **마라톤국어 러닝노트**(학생·학부모 개인 페이지).
학생·학부모에게 **개인 링크 하나**로 반 공지 · 레포트 발송 · 앱 과제 기록을 보여 주는 정적 사이트.
서버 없이 GitHub Pages + Supabase 로 돌아간다.

| 주소 | 누가 | 로그인 |
|---|---|---|
| `/admin/` | 선생님·조교 — 명단 · 작성 · 공개 · 발송 · 반 공지 · 교재 | 이메일 (staff 에 등록된 계정만) |
| `/me/#개인링크코드` | 학생·학부모 — 반 공지 / 내 레포트 / 앱 과제 / 교재비 | 없음 |
| `/notice/#반코드` | 반 단톡방 — 반 공지만 (학생 정보 없음) | 없음 |
| `/s/` | 학생 공용 입구 — 반 → 이름 → 휴대폰 번호 8자리 → 그 학생의 학생 링크 화면 | 학생 연락처 뒤 8자리 (migration-024) |

## 저장소에 올리지 않는 것 (공개 저장소다)

- **학생 이름·연락처·점수·코멘트는 저장소에 절대 올리지 않는다.** 전부 Supabase 에만 있다.
  레포트도 파일로 만들지 않고, 개인 페이지가 Supabase 함수로 불러와 그린다.
- 엑셀·CSV 명단, 백업 파일(`.mhbak`)은 `.gitignore` 로 막아 두었다. 그래도 폴더에 두지 않는다.
- Supabase **secret key · service_role key**, 데이터베이스 비밀번호는 어디에도 적지 않는다.
  `assets/config.js` 에는 publishable key 만 있다. 모든 표에 RLS 가 켜져 있어 공개돼도 된다.
- **교재비 계좌번호·금액·납부 캡처도 저장소에 없다.** 계좌는 코치룸 교재 → 설정에서 입력하면
  Supabase(`app_settings`)에만 저장되고, 캡처는 비공개 보관함(`tb-receipts`)에만 올라간다.
  공급처 주문표 엑셀은 내 컴퓨터로만 내려받는다(`*.xlsx` 는 `.gitignore` 로 막혀 있다).

## 시험

- 시험 폴더 `C:\claude-code\marathon-hub-tests`(이 저장소 밖) — **로컬 git 으로 관리(원격 없음) · 시험을 고치면 그 폴더에서 커밋.** 결과물 · 스크린샷 · 로그 · node_modules · 비밀 값은 그 폴더 `.gitignore` 로 뺌
- 돌리는 법은 그 폴더 `시험방법.md` — 시험은 늘 시험 시계와 함께(`node --import ./clock.mjs e2eNN.mjs` · `runall.cjs` 는 저절로) · 시계 없이 돌리면 「오늘」이 진짜 날짜라 날짜 검사가 깨진다

## 폴더

```
admin/        코치룸 (명단 · 작성 · 공개 · 발송 · 반 공지 · 교재)
  tb.js         교재 — 뼈대 · 설정 · 일정
  tb-dash.js    교재 — 대시보드
  tb-issue.js   교재 — 지급
  tb-stock.js   교재 — 재고·주문·입고
  tb-bill.js    교재 — 청구·수납 · 납부 안내 · 선불 차액 · 환불
  card.js       학생 상담 카드 (기본 정보 · 내신 · 모의고사 · 상담·관찰 기록)
  exams.js      첫 화면 D-day 띠 · [시험 관리]
  sync.js       여러 기기 — 다시 불러오기 · 실시간 반영
  photo.js      학생 → 필기 노트 — 반·날짜별 올림 현황 · 숨기기 · 완전 삭제 · 저장 공간
  today.js      「오늘」 총괄 (로그인 첫 화면) — 요약 · 챙겨야 할 학생 · 반별 카드
  staff.js      더보기 → 운영진 — 들어온 사람 목록 · [사용 중지]/[다시 사용](원장 계정만)
  auth.js       로그인 (조교: 이름 · 번호 8자리 / 원장: 다른 방법으로 로그인 → 이메일) · 비밀번호 찾기
  weekly.js     레포트 발송 → 1 작성 반 공통 — 수업일 · 수업 영상 · 배부 자료/과제 파일 · 지난 파일 정리 · [미리보기 그림 만들기]
  filethumb.js  파일 「첫 페이지 그림」 만들기 — PDF 첫 페이지(pdf.js · cdnjs 3.11.174) · JPG/PNG 를 가로 400px JPG 로 (20261029i)
  summary.js    레포트 발송 → 1 작성 반 공통 — 자막으로 AI 수업 요약 (초안 → 확정)
  ../assets/app-week.js  러닝노트 앱 과제 · 강의 표 (레포트는 수업일 D 기준 지난 일주일 D-7 ~ D-1 · 코치룸 「오늘」 · AI 초안도 같은 계산)
  ytbm.js       즐겨찾기 버튼 「마라톤 자막 가져오기」 (PC 크롬 · 유튜브 화면에서 스크립트 복사 → AI 요약 [붙여 넣기])
  weeks.js      레포트 발송 → 1 작성 → 반별 「주차 현황」 (migration-018)
  review.js     레포트 발송 → 1 작성 반 공통 — 복습테스트 확인 표(시험별) · 고치기 · 대신 입력 · 지금 제출 현황 · 시험별 평균 (migration-025)
  draftguard.js 레포트 발송 → 1 작성 글 지키기 — 다른 사람이 고친 칸 알림 · 저장 안 된 내용 복구 · 이전 내용 보기
  preview.js    학부모 화면 · 학생 화면 미리보기 (조교 화면 · 링크 코드 없이 · 아무것도 안 바뀜)
  aipolish.js   글 칸 「AI로 다듬기」 · 「AI로 초안 쓰기」 공통 부품 — 학생 · 학부모가 읽는 모든 여러 줄 글 칸 (20261029g)
  rtabs.js      위쪽 탭 6개(오늘 · 레포트 발송 · 문자 발송 · 학생 · 교재 · 더보기) · 레포트 발송 세 단계(작성 ── 공개 ── 발송 n/전체) · 학생 두 화면 · 더보기 메뉴 (20261029a)
  nav.js        뒤로가기 · 새로고침 (탭 · 반 · 주차 · 창마다 기록) · 저장 안 된 글이 있으면 떠나기 전 확인
  send.js       레포트 발송 → 3 발송 — 주차 띠 · 반마다 카드 · 학생 줄 한 줄 · ⋯ 메뉴 (알림톡은 kakao.js)
  sms.js        「문자 발송」 탭 — 보내기(SMS · LMS · 카톡 알림톡 고르기) · 자주 쓰는 문구 · 보낸 기록 · 연결 상태 · 새 학생 앱 안내 문자 (20261031m)
me/           학생·학부모 개인 페이지
s/            학생 공용 입구 (반 · 이름 · 휴대폰 번호 8자리 → /me/#학생링크) — assets/entry.js
notice/       반 공용 공지 페이지
assets/
  config.js     ← 배포 주소 · Supabase 주소와 publishable key · 버전
  brand.js      ← 선생님 표기 · 학원명 · 문의처 (김종현 T / 마라톤국어) · 로고 고르기
  logo.png · logo-charcoal.png  로고 (보라 · 짙은 회색, 원본에서 줄인 웹용 사본)
  og.png · og-charcoal.png      카톡 미리보기 그림 (1200×630, 불투명)
  lesson.js     수업일 · 과제 기간 계산 (코치룸 · 러닝노트 · 반 공지가 같이 쓴다)
  review-card.js 러닝노트 「오늘 복습테스트 기록하기」 카드 · 복습테스트 점수 그래프
  icon-180.png · icon-192.png  홈 화면 아이콘 (로고)
  report.css    레포트 디자인
  report-view.js 레포트 그리기 (개인 페이지와 코치룸 미리보기가 같이 쓴다)
  hub.css · hub.js 개인 페이지(탭 레포트 · 수업 영상 · 과제 상세 · 내 필기) · 반 공지 페이지
  dday.js       주요 시험 D-day 계산 (한국 시간 · 코치룸과 학생 화면이 같이 쓴다)
  photos.js     러닝노트 「내 필기」 — 사진 줄이기 · 올리기(작은 그림 함께) · 날짜별 앨범 · 레포트 「오늘 수업 필기」 · 크게 보기(넘기기 · 확대)
supabase/
  schema.sql                  표 · RLS · 공개 함수 전부 (SQL Editor 에서 한 번 실행)
  migration-002-textbook.sql  2단계 교재 관리 표 · 계산 함수 · 학부모용 hub_textbook (schema.sql 다음에 한 번)
  migration-003-sync.sql      여러 기기 동시 사용 — 수정 시각 · 항목별 저장 함수 · 실시간 반영 (002 다음에 한 번)
  migration-004-notes.sql     상담 카드 · 성적 · 상담·관찰 기록 (staff 만, 공개 함수에 안 나감)
  migration-005-exams.sql     주요 시험 D-day — 개인·반 공지 페이지 함수에 시험 이름·날짜만 더함
  migration-006-notes-photos.sql  필기 노트 사진 — 비공개 보관함 · 사진 기록 · Edge Function 전용 함수
  functions/note-photo/index.ts   필기 사진 올리기·보기·지우기 Edge Function (개인 링크 코드 확인)
  migration-007-dashboard.sql     「오늘」 총괄 — 계산 함수 coach_today() 하나 + 설정 보호 (새 표 없음)
  migration-008-staff-join.sql    조교 직접 가입(팀 가입 코드) · 직원 관리(사용 중지 · 역할)
  migration-009-classes.sql       반 목록 한 곳(classes 표) — 학생 0명인 반도 모든 탭에 보이게
  migration-010-class-admin.sql   반 관리(선생님만) — 이름 바꾸기 · 보관/되살리기 · 빈 반 삭제 · 변경 기록
  migration-011-weekly.sql        수업일(요일 · 첫 수업일 · 이 주만 바꾸기) · 수업 영상 · 자료 파일(비공개 보관함 class-files)
  functions/class-file/index.ts   자료 파일 내려받기 Edge Function (링크 코드 · 파일의 반 확인 → 2분짜리 주소)
  migration-012-lesson-summary.sql  AI 수업 요약 — 초안 · 확정본 · 사용 기록 · 월 상한 · 「수업 영상(전체)」 칸
  functions/lesson-summary/index.ts 자막 → Claude(Sonnet 5.5) 요약 Edge Function (직원만 · 키는 Secrets 에만)
  migration-013-review-test.sql     복습테스트 — 회차 자동 생성 · 학생 제출 · 조교 확인 · 기록 · 시험지 사진 보관함
  functions/app-sync/index.ts       과제 기록을 서버가 미리 받아 app_records 에 저장 (5분마다 · [새로고침] · migration-065 · 066)
  functions/review-test/index.ts    복습테스트 학생 제출 Edge Function (개인 링크 · 수업일 당일 · 마감 확인)
  migration-014-draft-safety.sql    작성 글 안전장치 — 크게 줄면 · 10분마다 · 다른 글로 바뀔 때 이전 글을 서버에 보관
  migration-015-student-link.sql    학생 링크 · 학부모 링크 나누기 · 전환 기간 스위치 · 직원 미리보기 함수
  migration-016-attend-trend.sql    출결 기본값(출석 · 집중도 5, 빈 칸만) · 결석 기준에서 보강 빼기 · 러닝노트 누적 추이
  migration-017-settings-guard.sql  조교 · 선생님 같은 권한 (선생님 계정 보호만 예외) · 설정 이름 바꾸기 막기
  migration-018-class-weeks.sql     레포트 발송 → 1 작성 → 반별 「주차 현황」 한 번에 가져오기 (직원만 · 읽기 전용)
  migration-019-summary-discard.sql AI 수업 요약 [초안 지우기] · [확정 취소] (직원만)
  migration-020-kakao.sql           카카오 알림톡(솔라피) — 학부모 번호 2 · 발송 기록(뒤 4자리만) · 설정 · 발송 준비/기록 함수 (직원만)
  migration-021-written-rule.sql    주차 현황의 「작성 중」도 새 작성 완료 규칙(개별 코멘트 또는 지각 · 결석)으로
  migration-022-coach-cycle.sql     「오늘」을 반마다 수업 주기로 — 지난 수업일 레포트 · 그 주 복습테스트 · 주기별 필기 (직원만 · 읽기 전용)
  migration-023-sms.sql             사이트 문자(SMS · LMS) — 보낸 기록(뒤 4자리만) · 자주 쓰는 문구(직원 공용) · 설정 · 발송 준비/기록 함수 (직원만)
  functions/kakao-send/index.ts     알림톡 발송 Edge Function (키는 Secrets 에만 · 직원만)
  functions/sms-send/index.ts       문자 발송 Edge Function (알림톡과 같은 솔라피 키 · 직원만 · 번호는 DB 에서 찾음)
  migration-025-review-two.sql      복습테스트 시험 2개(복습 TEST · 화작문 TEST) · 전체 + 틀린 개수 · 사진 여러 장 · 날짜 이름(「10/22(목) 복습 TEST」) · 예전 기록 그대로
  migration-026-text-polish.sql     문자 「AI로 다듬기」 — 사용 기록(글은 저장 안 함) · 월 상한(기본 500회 · AI 요약과 따로) · 직원만
  functions/text-polish/index.ts    글 칸 다듬기 · 코멘트 초안 Edge Function — Claude(Haiku 5.5) · 칸 글(초안은 화면이 모은 자료)만 보냄 · 자리표시 · 링크 · 숫자 · 요일 검사 (직원만 · 키는 Secrets 에만)
  migration-027-review-status.sql   레포트 · 러닝노트 복습테스트 칸 — 확인 전 제출은 「제출 완료」만 (review_week_scores 에 status · 새 hub_review_week · 점수는 안 나감)
  migration-029-file-thumbs.sql     파일 카드 첫 페이지 그림 (class_files.thumb_path · thumb_bytes · class_file_thumbs · 지우기 권한 · 저장 공간에 그림 용량)
  migration-030-review-no-confirm.sql  복습테스트 「확인」 단계 없애기 — 평균 · 그래프 · 누적 추이 · 주차 현황이 낸 점수 그대로 · 사유 없는 미제출은 레포트에 「미응시」(status missing)
  migration-031-sent-time.sql       「오늘」 반 카드에 레포트 보낸 시각 (coach_cycle 학생마다 sent_at)
  migration-032-report-unit.sql     레포트를 반 + 수업일 단위로 (published · sent 에 class_name · lesson_date · 채우기 트리거) · 고친 레포트 알림 횟수(notify_n · report_notified)
  migration-033-course.sql          과정 + 회차 (courses · course_members · course_sync 가 과정 공통 내용을 반마다 복사) · 담당 조교 · 「이 반만 한 줄 추가」
  migration-034-exams.sql           D-day 시험 여러 개 · 시험마다 전체 반 / 반 · 과정 (_exam_for_class 가 가장 가까운 시험 + 목록)
  migration-035-student-profile.sql 학생이 채우는 「내 정보」 · 얼굴 사진 (student_profile · me_info_get · me_info_save · me_photo_save)
  migration-036-skips.sql           레포트 건너뛰기 · 챙길 학생 확인함 · 마라톤 사이트 로그인 정보 (report_skips · care_checks · staff_vault · 직원만)
  check-data.sql                    데이터 점검 (읽기 전용 · 숫자만) — 반마다 번호 없음 · 번호 같음 · 수업 요일 · 이번 주 공개 · 발송
  migration-028-review-absent.sql   복습테스트 미응시 사유 (review_absences 표 · review_absent_set / clear · 제출하면 저절로 풀림 · 「오늘」 미제출에서 빠짐 · 학부모에게는 사유 이름만)
  migration-024-student-login.sql   학생 공용 입구 — 반 · 이름 목록 · 휴대폰 번호 로그인(맞음/틀림 + 학생 링크 코드만) · 로그인 기록(직원만)
  kakao/template.txt · kakao/HOW-TO.md  알림톡 템플릿 초안 · 솔라피 등록 방법
  check-classes.sql               반 이름 점검 (읽기 전용 — 어느 표에 어떤 반이 있는지 · 비슷한 이름)
  functions/app-report/index.ts  앱 과제 기록을 대신 받아 오는 Edge Function
  migration-047-phone-login.sql   조교 이름 + 번호 8자리 로그인 (번호는 해시 · 뒤 4자리만) · 운영진 목록 · 사용 중지는 원장만 · 팀 가입 코드 닫기
  functions/staff-login/index.ts  조교 로그인 Edge Function (Supabase 기본 환경값만 함수 안에서 · 새 키 없음 · Verify JWT 끔)
```

## 고칠 때 규칙

파일을 고치면 **버전을 함께 올린다.** `assets/config.js` 의 `version` 과
`admin/index.html` · `me/index.html` · `notice/index.html` · `s/index.html` · `index.html` 의 `?v=…` 를 같은 값으로.
안 올리면 GitHub Pages 캐시 때문에 최대 10분간 옛 파일이 나간다.

---

## 처음 한 번 — 설치 순서

### 1. 표 만들기 (Supabase)
1. Supabase 대시보드 → 프로젝트 `marathon-hub` → 왼쪽 **SQL Editor** → **New query**
2. `supabase/schema.sql` 파일 내용을 전부 복사해 붙여 넣고 **Run**
3. 맨 아래 결과에 표들이 `rls_enabled = true` 로 나오면 끝. 여러 번 실행해도 안전하다.

### 2. 가입 설정 (조교 직접 가입 — migration-008 을 쓸 때)
- **Authentication → Sign In / Providers → Email**: **Allow new users to sign up** 켜기, **Confirm email** 끄기 → Save
  (누구나 계정은 만들 수 있지만 팀 가입 코드가 맞아야 staff 로 등록된다. 등록 안 된 계정은 아무것도 못 본다)
- **Authentication → URL Configuration**: Site URL 과 Redirect URLs 에 `https://marathonstudy.github.io/marathon-hub/admin/` (비밀번호 찾기 메일의 링크가 여기로 돌아온다)
- 직접 가입을 쓰지 않을 때만 Allow new users to sign up 을 끈다.

### 3. 선생님·조교 계정 만들기
1. **Authentication → Users → Add user → Create new user**
2. 이메일 · 비밀번호 입력, **Auto Confirm User** 체크 → Create user

### 4. staff 등록 — 처음 선생님 한 명만 (나머지는 코치룸에서 직접 가입)
SQL Editor 에서 아래를 고쳐서 Run. 이메일은 소문자로.

```sql
-- 선생님
insert into public.staff (email, name, role) values ('nopk890727@gmail.com', '김종현', 'teacher')
on conflict (email) do nothing;

-- 조교 (사람마다 한 줄)
insert into public.staff (email, name, role) values ('조교이메일@example.com', '조교 이름', 'assistant')
on conflict (email) do nothing;

-- 지금 등록된 사람 보기
select email, name, role from public.staff;

-- 조교가 그만두면 (계정은 Authentication → Users 에서 따로 지운다)
delete from public.staff where email = '조교이메일@example.com';
```

### 5. 앱 과제 Edge Function
1. **Edge Functions → Deploy a new function → Via Editor**
2. 함수 이름 `app-report`
3. 편집기 내용을 지우고 `supabase/functions/app-report/index.ts` 전체를 붙여 넣기 → **Deploy function**
4. 배포된 함수 → **Details**(또는 Settings) → **Verify JWT with legacy secret** 끄기 → Save
   (학부모는 로그인이 없으므로 끈다. 함수가 개인 링크 코드를 직접 검사한다.)

함수가 없거나 실패해도 개인 페이지의 **[앱 리포트 열기]** 버튼은 동작한다.

### 5-2. 교재 관리 표 (2단계)
1. SQL Editor → **New query** → `supabase/migration-002-textbook.sql` 전체 붙여 넣기 → **Run**
2. 맨 아래 결과에 `tb_` 로 시작하는 표 13개가 `rls_enabled = true` 로 나오면 끝. 여러 번 실행해도 안전하다.
3. 이 SQL 을 안 돌려도 1단계 기능은 그대로 동작한다(교재 탭에 안내만 뜬다).

### 5-3. 여러 기기 동시 사용 (migration-003)
1. SQL Editor → **New query** → `supabase/migration-003-sync.sql` 전체 붙여 넣기 → **Run**
2. 맨 아래 결과에 실시간 반영 표 이름이 14개 안팎 나오면 끝. 여러 번 실행해도 안전하다.
3. 실시간 반영이 안 되는 환경이면 코치룸이 30초마다 새로 불러온다(따로 할 일 없음).

### 5-4. 상담 카드 · 주요 시험 (migration-004 → 005)
1. SQL Editor → **New query** → `supabase/migration-004-notes.sql` 전체 → **Run** → 표 3개가 `rls_enabled = true`
2. 다시 **New query** → `supabase/migration-005-exams.sql` 전체 → **Run** → `exam_for_all` 이 null 이면 정상(아직 시험 없음)
3. 둘 다 여러 번 실행해도 안전하다. 반드시 004 다음에 005.

### 5-5. 필기 노트 사진 (migration-006 + Edge Function note-photo)
1. SQL Editor → **New query** → `supabase/migration-006-notes-photos.sql` 전체 → **Run**
   (보관함 `note-photos` 까지 만든다. 결과에 `note_photos = true`, `bucket public = false`)
2. **Edge Functions → Deploy a new function → Via Editor** → 이름 `note-photo`
   → `supabase/functions/note-photo/index.ts` 전체 붙여 넣기 → **Deploy function**
3. 배포된 함수 → **Details** → **Verify JWT with legacy secret** 끄기 → Save (학생은 로그인이 없다. 함수가 개인 링크 코드를 직접 검사한다)
4. **Storage** → `note-photos` 가 **Private** 인지만 확인 (Public 으로 바꾸지 않는다)

결제선생은 지금 수납 방법 값으로만 쓴다. 나중에 파트너 API 계약을 하면 콜백용 Edge Function 이
`tb_bills.provider_ref` 로 청구서를 찾아 `status='paid'`, `pay_method='payssam'`, `paid_at`, `provider_raw` 를
채우게 붙이면 된다(칸은 이미 만들어 두었다).

### 5-6. 반 목록 (migration-009)
1. SQL Editor → **New query** → `supabase/migration-009-classes.sql` 전체 → **Run**
2. 결과 표에 지금 쓰는 반이 모두 나오면 끝. **비슷한_이름** 칸에 값이 있으면 이름만 다른 같은 반일 수 있다
   (합치지 않는다. 필요하면 학생 [수정]에서 반을 하나로 골라 옮긴다)
3. 언제든 `supabase/check-classes.sql` 을 실행하면 반마다 어느 표에 몇 줄 있는지 볼 수 있다 (아무것도 바꾸지 않는다)

### 5-7. 반 관리 (migration-010)
1. SQL Editor → **New query** → `supabase/migration-010-class-admin.sql` 전체 → **Run**
2. 결과 표에 반 목록과 `보관 = false` 가 나오면 끝

### 5-8. 수업일 · 수업 영상 · 자료 파일 (migration-011 + Edge Function class-file)
1. SQL Editor → **New query** → `supabase/migration-011-weekly.sql` 전체 → **Run**
   (보관함 `class-files` 까지 만든다. 결과에 새 표 4개 `true`, `bucket class-files public = false`)
2. **Edge Functions → Deploy a new function → Via Editor** → 이름 `class-file`
   → `supabase/functions/class-file/index.ts` 전체 붙여 넣기 → **Deploy function**
3. 배포된 함수 → **Details** → **Verify JWT with legacy secret** 끄기 → Save (학부모는 로그인이 없다. 함수가 링크 코드를 직접 검사한다)
4. **Storage** → `class-files` 가 **Private** 인지만 확인 (Public 으로 바꾸지 않는다)

### 5-9. AI 수업 요약 (migration-012 + Edge Function lesson-summary + Claude 키)
1. SQL Editor → **New query** → `supabase/migration-012-lesson-summary.sql` 전체 → **Run**
   (결과에 `ai_usage` · `lesson_summaries` 가 `true`, `monthly_cap` 이 `80`)
2. **Edge Functions → Deploy a new function → Via Editor** → 이름 `lesson-summary`
   → `supabase/functions/lesson-summary/index.ts` 전체 붙여 넣기 → **Deploy function**
3. 배포된 함수 → **Details** → **Verify JWT with legacy secret** 끄기 → Save
   (끄더라도 아무나 못 쓴다 — 함수가 부른 사람의 로그인 토큰으로 DB 에 직원인지 · 월 상한이 남았는지 직접 묻는다)
4. **Claude 키 넣기** — 키는 이 저장소 · 코드 · 카톡 · 대화창에 절대 붙이지 않는다
   1. console.anthropic.com 로그인 → **Settings → Billing**: 결제 수단 · 크레딧 충전(5~10달러) · **Auto-reload 끄기**
   2. **Settings → Limits**: 월 사용 한도(Spend limit) — 예) 10달러
   3. (선택) **Workspaces** → `marathon-hub` 작업 공간 + 그 공간의 월 한도
   4. **API Keys → Create Key** → 이름 `marathon-lesson-summary` → 키가 한 번만 보인다. 복사만 하고 바로 다음 단계로
   5. Supabase → **Edge Functions → Secrets → Add new secret** → Name `ANTHROPIC_API_KEY`, Value 붙여 넣기 → Save
   6. 키가 새어 나간 것 같으면 Console → API Keys 에서 그 키를 **Delete** 하고 새로 만들어 5번만 다시 한다

### 5-10. 복습테스트 학생 직접 기록 (migration-013 + Edge Function review-test)
1. SQL Editor → **New query** → `supabase/migration-013-review-test.sql` 전체 → **Run**
   (결과에 새 표 3개 `true`, `bucket review-photos public = false`)
2. **Edge Functions → Deploy a new function → Via Editor** → 이름 `review-test`
   → `supabase/functions/review-test/index.ts` 전체 붙여 넣기 → **Deploy function**
3. 배포된 함수 → **Details** → **Verify JWT with legacy secret** 끄기 → Save (학생은 로그인이 없다. 함수가 개인 링크 코드를 직접 검사한다)

### 5-11. 작성 글 안전장치 (migration-014)
1. SQL Editor → **New query** → `supabase/migration-014-draft-safety.sql` 전체 → **Run**
   (결과에 `text_history rls = true`, `triggers = 2`)

### 5-12. 학생 링크 · 학부모 링크 (migration-015 + Edge Function 다시 배포)
1. SQL Editor → **New query** → `supabase/migration-015-student-link.sql` 전체 → **Run**
   (결과에 `student_code column = true`, `parentWrite (전환 기간) = true`)
2. Edge Function **note-photo** · **review-test** 를 각각 새 코드로 다시 배포 (Verify JWT 는 둘 다 끈 채로)

### 5-13. 출결 기본값 · 누적 추이 (migration-016)
1. SQL Editor → **New query** → `supabase/migration-016-attend-trend.sql` 전체 → **Run**
   (결과에 `entry_defaults · hub_trend · coach_today` 세 줄 모두 `true`)
2. 실행 전에도 사이트는 그대로 열린다 — 기본값 채우기와 「누적 추이」 카드만 나오지 않는다

### 5-14. 조교 · 선생님 같은 권한 (migration-017)
1. 016 다음에 SQL Editor → **New query** → `supabase/migration-017-settings-guard.sql` 전체 → **Run**
   (결과에 `same role` · `key guard` · `links row` 세 줄 모두 `true`)
2. 실행 뒤에는 조교도 반 관리 · 설정 · 직원 관리 · 삭제 · 되살리기를 모두 씁니다.
   조교는 선생님 계정을 사용 중지 · 조교로 바꾸기 못 하고, 누구도 선생님으로 올리지 못합니다

### 5-15. 반별 주차 현황 (migration-018)
1. 017 다음에 SQL Editor → **New query** → `supabase/migration-018-class-weeks.sql` 전체 → **Run**
   (결과에 `staff_class_weeks` · `anon blocked` 두 줄 모두 `true`)
2. 실행 전에는 주차 현황 자리에 안내만 나오고, [이번 주 작성하기]로 예전처럼 작성할 수 있습니다

### 5-16. AI 요약 초안 지우기 · 확정 취소 (migration-019)
1. 018 다음에 SQL Editor → **New query** → `supabase/migration-019-summary-discard.sql` 전체 → **Run**
   (결과에 `summary_discard` · `summary_unconfirm` 두 줄 모두 `true`)
2. Edge Function 다시 배포: **app-report**(과제 기록 전부 · 주차 표) · **lesson-summary**(학생 이름 · 잡담 빼는 지시문)

### 5-17. 카카오 알림톡 (migration-020 + Edge Function kakao-send + 솔라피)
1. 019 다음에 SQL Editor → **New query** → `supabase/migration-020-kakao.sql` 전체 → **Run** (세 줄 모두 `true`)
2. **Edge Functions → Deploy a new function → Via Editor** → 이름 `kakao-send` → `supabase/functions/kakao-send/index.ts` 전체 → Deploy
   → **Verify JWT with legacy secret 끄기** (함수가 부른 사람의 로그인으로 DB 에 직원인지 직접 묻는다)
3. 솔라피 채널 연동 · 템플릿 등록 · 키 만들기 · Secrets 다섯 개 — `kakao/HOW-TO.md`
4. 코치룸 「오늘」 → [설정] → 「내 시험 번호」 → 레포트 발송 → 3 발송 → [나에게 시험 발송]

### 5-18. 작성 완료 규칙 (migration-021)
1. 020 다음에 SQL Editor → **New query** → `supabase/migration-021-written-rule.sql` 전체 → **Run** (두 줄 모두 `true`)
2. 작성 완료 = 그 학생 개별 코멘트가 있거나 출결을 지각 · 결석으로 바꾼 때 (기본값 출석 · 5 와 반 공통 내용만 있으면 「작성 중」)

### 5-19. 「오늘」 반 수업 주기 (migration-022)
1. 021 다음에 SQL Editor → **New query** → `supabase/migration-022-coach-cycle.sql` 전체 → **Run** (두 줄 모두 `true`)
2. 실행 전에는 「오늘」이 예전처럼 달력 주로 세고, 카드 위에 안내 한 줄이 나온다

### 5-20. 사이트에서 문자 보내기 (migration-023 + Edge Function sms-send)
1. 022 다음에 SQL Editor → **New query** → `supabase/migration-023-sms.sql` 전체 → **Run** (세 줄 모두 `true`)
2. **Edge Functions → Deploy a new function → Via Editor** → 이름 `sms-send` → `supabase/functions/sms-send/index.ts` 전체 → Deploy
   → **Verify JWT with legacy secret 끄기** (함수가 부른 사람의 로그인으로 DB 에 직원인지 직접 묻는다)
3. Secrets 는 알림톡과 같은 `SOLAPI_API_KEY` · `SOLAPI_API_SECRET` · `SOLAPI_SENDER` 를 그대로 쓴다 (새로 넣을 것 없음)
4. 「오늘」 → [설정] → 「사이트 문자」 칸에서 키 세 개가 ✓ 인지 · 단가 · 상한 · 광고 발신처 · 무료수신거부 번호(광고 문자를 쓸 때만)
5. 레포트 발송 → 3 발송 → [반 전체 문자] → [나에게 시험 발송]으로 한 건 먼저 받아 본다
- 화면은 학생 id 와 보낼 곳(학부모 1 · 2 · 학생 본인)만 넘긴다. 번호는 함수가 DB 에서 찾고, 기록에는 뒤 4자리만 남는다.
- 같은 번호는 한 번만(형제는 「따로 보내기」를 직접 켰을 때만) · 한 번 200건 · 하루 500건(설정) · 광고 문자는 수신거부 번호가 없거나 밤 9시 ~ 아침 8시면 막는다.
- 실행 전에는 「문자 보내기」 창에 안내만 나오고, 알림톡 · 문구 복사 · 내 폰 문자는 그대로 쓴다.

### 5-21. 학생 공용 입구 /s/ (migration-024)
1. 023 다음에 SQL Editor → **New query** → `supabase/migration-024-student-login.sql` 전체 → **Run** (세 줄 모두 `true`)
2. Edge Function 은 없다. 코치룸 학생 → 명단 위쪽 [학생 입구 주소 복사] · [단톡방 안내 문구 복사]
- 학생: `/s/` → 반 → 이름 → 비밀번호(students.student_phone 뒤 8자리 · 따로 저장하지 않고 student_login 함수가 비교) → `/me/#학생링크`
- 누구나 부를 수 있는 함수는 student_entry_classes · student_entry_names · student_login 셋뿐. 이름 목록에는 이름과 고르기용 표시값만,
  로그인은 맞음/틀림(+ 맞으면 그 학생의 학생 링크 코드)만 돌려준다. 학부모 번호 · 상담 · 성적 · 금액 · 다른 학생 정보는 나가지 않는다.
- 로그인 유지(기본 켬)는 이 기기에 학생 링크 코드 하나만(`mhub.slogin`) 남긴다. 러닝노트 머리 [로그아웃]이 지운다.
- 로그인 기록(student_logins: 학생 · 시각 · 성공/실패 · 이유, 비밀번호 · 넣은 값은 저장 안 함)은 상담 카드에서 본다.
- 잠금 · 비밀번호 바꾸기는 없다(요청대로). 학생 연락처를 고치면 비밀번호도 바로 바뀐다.

### 5-22. 복습테스트 시험 2개 · 전체 + 틀린 개수 (migration-025 + Edge Function review-test 다시 배포)
1. 024 다음에 SQL Editor → **New query** → `supabase/migration-025-review-two.sql` 전체 → **Run** (세 줄 모두 `true`)
2. Edge Function **review-test** 를 새 코드로 다시 배포 (Verify JWT 는 끈 채로)
- 반 수업일마다 `classes.review_names`(처음엔 「복습 TEST」 · 「화작문 TEST」)가 저절로 생긴다. 두 번째 시험부터는 바꾼 날(처음 실행한 날, 늦어도 2026-10-22) 이후
  수업일에만 만든다 — 지난 수업일에 새 시험이 생겨 「미제출」로 잡히지 않게. 그 주만 끄기(review_test_set) · 더 넣기(review_test_add) · 반 목록(class_review_names_set).
- 학생은 시험마다 전체 문항 수 + 틀린 개수(wrong_n), 사진 여러 장(photos · 필수 · 두 시험이 같이 씀). 마감 · 확인 전 고치기 · 확인 후 잠김은 그대로.
- 예전 기록(틀린 번호)은 지우지 않는다 — 「복습 TEST」로 보이고 점수 그대로. round_no 칸도 그대로 둔다(화면에서만 안 쓴다).
- 아래 「복습테스트」 절의 회차 · 틀린 번호 · 자주 틀린 번호 설명은 예전 방식이다.

### 5-23. 문자 「AI로 다듬기」 (migration-026 + Edge Function text-polish)
1. 025 다음에 SQL Editor → **New query** → `supabase/migration-026-text-polish.sql` 전체 → **Run**
2. **Edge Functions → Deploy a new function → Via Editor** → 이름 `text-polish` → `supabase/functions/text-polish/index.ts` 전체 → Deploy,
   **Verify JWT 끄기** (로그인 확인은 함수가 DB 에 직접 한다). 키는 AI 요약과 같은 Secrets 의 `ANTHROPIC_API_KEY` — 새로 넣을 것 없음
- 문자 보내기 창 내용 칸 아래 [AI로 다듬기] · 길이(짧게 · 보통 · 자세히, 기본 보통) · 버튼 옆 「이번 달 n회 남음」.
  결과는 「다듬은 문장」으로만 보이고 [이걸로 바꾸기]를 눌러야 내용 칸이 바뀐다 ([다시] · [원래대로] · 바꾼 뒤 [되돌리기]).
- Claude 에는 내용 칸 글만 간다 — 학생 이름 · 번호 · 링크는 #{이름} #{링크} 같은 자리표시 그대로라 보내지 않는다.
  원래 글 · 다듬은 글은 저장하지 않는다(polish_usage 에는 시각 · 직원 · 글자 수 · 토큰 · 대략 비용만).
- 함수가 받은 글을 검사한다: 자리표시(#{이름} #{반} #{링크} #{수업일})가 원래와 같은지, 원래 글에 없던 숫자 · 날짜 · 요일이 생기지 않았는지,
  (광고) · 수신거부를 붙이지 않았는지. 어긋나면 돌려주지 않고 「지금은 다듬을 수 없어요. 직접 보내도 됩니다」. ** · 이모지는 지운다.
  원래 숫자가 빠지면 「확인할 것」에 적는다. 「짧게」인데 90바이트가 넘으면 그렇게 알려 준다.
- 월 상한 기본 500회(실패는 안 셈) — 「오늘」 → [설정] → 「문자 AI로 다듬기」 칸 (AI 요약 상한과 같은 권한). 상한 · 실패 · 키 없음이어도 문자 보내기는 그대로 된다.
- 모델 claude-haiku-5-5 · effort low · 정해 둔 JSON 모양. 1번 약 1원 안팎.

### 5-24. 20261029g — 수기 과제 · 점수 없애기 · 복습테스트 「제출 완료」 · 글 칸 AI 다듬기 · 코멘트 초안 (migration-027 + text-polish 다시 배포)
1. 026 다음에 SQL Editor → **New query** → `supabase/migration-027-review-status.sql` 전체 → **Run** (두 줄 모두 `true`)
2. Edge Functions → **text-polish** → **Code** 탭 → 새 `supabase/functions/text-polish/index.ts` 전체로 바꾸기 → **Deploy updates** (Verify JWT 는 끈 채로)
- 작성 화면의 수기 「리뷰테스트(테스트 이름)」 · 「필수과제」 · 「선택과제」 칸, 학생 카드의 점수 · 과제 칸을 뺐다. 예전 값(week_common.tests · homework,
  entries.scores · homework)은 지우지 않고 화면 · 레포트에서만 숨긴다. 작성 완료 · 진행률에도 안 센다. 시험은 복습테스트, 과제 수행은 앱 연동으로 보인다.
- 학생 카드 「복습테스트」 줄 — 그 주 기록(「복습 TEST 6/10 · 화작문 TEST 10/10 · 확인 전」 · 「아직 제출 안 함」) · [고치기] → 복습테스트 화면.
- 레포트 · 러닝노트 「이번 주」의 복습테스트 — 확인한 시험은 점수, 냈지만 확인 전이면 「제출 완료」만 (027). 027 전에는 확인한 점수만 (예전 그대로).
  러닝노트 이번 주 카드는 출결 · 집중도 · 복습테스트 세 칸(필수 과제 칸 없음). 레포트의 과제 수행 · 과제 제출률 카드도 그리지 않는다.
- 복습테스트 [이번 주 시험 빼기] — 제출이 있는 시험은 뺄 수 없다(서버 review_test_set 도 막는다). 뺀 시험은 요약 줄 「… 이번 주 안 봄 · 되돌리기」.
- 미리보기 — 「이 주차」(작성 화면에서 고른 주 · 공개 전 내용 그대로 · 띠 「아직 공개 전입니다 · 공개하면 학부모에게 이렇게 보입니다」) / 「지금 학부모가 보는 화면」.
  버튼 이름은 어디서나 「학부모 화면 미리보기」 · 「학생 화면 미리보기」.
  위 줄 [🔗 학부모 링크 복사] · [🔗 학생 링크 복사](20261116a) — 보고 있는 학생의 개인 링크 `/me/#코드/home`(홈부터 러닝노트 전체)를 복사 · 주소는 화면에 안 보임 ·
  있던 링크 그대로(재발급 · 무효화 없음) · 없으면 명단 [링크 만들기] · [학생 링크]와 같은 방식으로 만든 뒤 복사 · 퇴원 학생은 막힘 · 좁은 화면은 아이콘만.
- 이미 보낸 주를 고치면 작성 화면 위 「고친 내용은 다시 공개해야 학부모에게 반영됩니다 [다시 공개]」.
- 학부모 · 학생 화면의 선생님 한마디 · 수업 내용 · 공지에서 ** · __ · # 기호를 안 보이게 (저장된 글은 그대로 · ReportView.mdHtml).
- 글 칸 「AI로 다듬기」(aipolish.js) — 반 공통 코멘트 · 학생 코멘트 · 수업 내용 · 반 공지 6칸 · 교재 납부 안내 문구 · 납부 안내 글 · 인사말 · 상용구 · 문자 내용.
  안 붙인 칸: 이름 · 번호 · 비밀번호 · 숫자 · 날짜 · 링크 · 파일명 · 시험 이름 · 검색 · 한 줄 칸, 직원끼리만 보는 상담 기록 · 결제 메모 · 칸 보기.
- 코멘트 「AI로 초안 쓰기」 — text-polish 의 action draft. 자료는 화면에 이미 있는 것만(수업 내용 · 앱 과제 · 복습테스트 냄/안 냄 · 자료 이름 · 출결 · 집중도 · 최근 결석),
  점수 · 금액 · 상담 · 이름 · 번호는 안 보낸다. 받은 초안도 자료에 없던 숫자 · 자리표시 · 링크가 있으면 버린다.

### 5-25. 20261029h — 복습테스트 미응시 사유 · 레포트 앱 과제 「지난 일주일」 (migration-028)
1. 027 다음에 SQL Editor → **New query** → `supabase/migration-028-review-absent.sql` 전체 → **Run** (세 줄 모두 `true`)
- 복습테스트 확인 표 — 안 낸 칸 [대신 입력] 옆 [미응시] → 결석 · 지각 · 상담 중 · 다른 시험으로 대체 · 기타 (뒤의 둘은 메모 60자 · 코치룸에서만 보임).
  이름 옆 [이번 주 전부 미응시] — 그 주 안 낸 시험 모두에 같은 사유. 회색 「미응시 · 결석」을 누르면 사유 바꾸기 · [미응시 취소].
  학생이 내거나 [대신 입력]하면 서버 트리거가 미응시를 푼다. 누가 · 언제 했는지 review_log(absent_set · absent_clear · absent_auto_clear).
- 제출 현황은 미응시를 따로 센다 — 요약 줄 「복습 TEST 제출 9 · 미응시 1 / 11」 · 지금 제출 현황 · 「오늘」 「복습테스트 9/11 · 미응시 1」.
  「오늘」 미제출 알림(review_missing · coach_cycle)에서 빠지고, 시험별 평균(review_stats)은 원래 확인된 점수만 세므로 들어가지 않는다.
- 「결석」을 고르면 그 주 작성 화면 출결이 비어 있거나 미리 채운 「출석」 그대로일 때만 「출결도 결석으로 바꿀까요?」 한 번 (지각 · 결석이면 안 물음). 학생 카드 줄 「복습 TEST 미응시(결석)」.
- 학부모 · 학생 화면(레포트 · 이번 주 카드)은 「미응시 · 결석」 사유 이름까지만. 학생 화면은 미응시 시험에 입력 칸을 띄우지 않는다. AI 초안에도 「미응시(결석)」까지만.
- 레포트(수업일 D)의 앱 과제 요약 = 그 수업 전 일주일 D-7 ~ D-1 (AppWeek.forLesson). 「앱 과제 요약 · 지난 일주일 (10/15~10/21)」 · 「10/22 수업 전까지 한 것」.
  원형 3개 · n/n일 제출 · 날짜 7칸 · 전체 누적(시작일 ~ D-1)이 모두 같은 기간, 「날짜별 제출」 달력은 그 7일만 강조. 앱 기록이 그 뒤에 시작했으면 「첫 주라 지난 기록이 없습니다」.
  러닝노트 「이번 주」의 「다음 수업까지 진행 중」 카드는 뺐다 — 진행 중인 주는 「앱 과제」 탭(오늘 기준 · 그대로)에서만.
  같은 기간으로 맞춘 곳: 러닝노트 이번 주 · 각 주차 레포트 · 누적 추이 「과제」 · 코치룸 「오늘」 앱 과제 꼬리표 · 반 평균 · AI 초안 앱 과제 수치(그 앞 일주일 D-14 ~ D-8 과 비교).

### 5-26. 20261029i — 러닝노트 탭 정리 · 레포트 「오늘 수업 필기」 · 파일 카드 (migration-029 + class-file · note-photo 다시 배포)
1. 028 다음에 SQL Editor → **New query** → `supabase/migration-029-file-thumbs.sql` 전체 → **Run** (세 줄 모두 `true`)
2. Edge Functions → **class-file** → **Code** 탭 → 새 `supabase/functions/class-file/index.ts` 전체로 바꾸기 → **Deploy updates** (action thumbs)
3. Edge Functions → **note-photo** → **Code** 탭 → 새 `supabase/functions/note-photo/index.ts` 전체로 바꾸기 → **Deploy updates** (작은 그림)
4. 코치룸 → 레포트 발송 → 1 작성 → 반 공통 「배부 자료 · 과제 파일」 → 반마다 **[미리보기 그림 만들기]** 한 번 (이미 올린 PDF · 사진)
- 러닝노트 탭 네 개 — 레포트 · 수업 영상 · 과제 상세(예전 앱 과제) · 내 필기(예전 필기 노트). 「이번 주」 · 「내 레포트」를 「레포트」 하나로.
  열면 가장 최근 공개 레포트. 예전 주소(#코드/notice · /week · /this-week · /app · /photo)도 새 탭으로. 새 레포트 빨간 점은 레포트 탭.
- 레포트 한 편: 머리(수업일) → 출결 · 집중도 · 복습테스트 → 오늘 수업 필기 → 앱 과제 요약(지난 일주일) → 수업 내용(없으면 확정 요약)
  → 종합 코멘트 → 이 수업 과제 · 자료 카드 → 이 수업 영상 → 선생님 공지 → 학생 정보.
  가장 최근 레포트에는 예전 「이번 주」의 다른 주 과제 · 자료(접어서) · 지난 공지까지. 「이번 주」의 누적 추이 한 줄은 [누적 추이] 화면으로.
- 위 한 줄 「◀ 지난주 · 10/22(목) 수업 ▾ · 다음주 ▶ · 누적 추이」 — 날짜 칩 줄 · 「‹ 전체 주차 · 누적 추이」 줄은 없앴다.
  가운데를 누르면 공개된 수업일 목록. 학부모 · 학생 화면에 주 시작일을 쓰지 않는다(공지 · 자료 묶음 · 누적 추이 표 · 레포트 머리도 수업일).
- 오늘 수업 필기 — 그 수업일에 올라온 그 학생 필기. 첫 장 크게 · 나머지 2열 · 4장 넘으면 +n장 더 보기 · 크게 보기(넘기기 · 확대) ·
  「내 필기에서 전체 보기」 → 내 필기 탭 그 날짜(#코드/photo/날짜). 필기가 없으면 칸을 숨긴다.
  사진은 올릴 때 작은 그림(…_s.jpg · 긴 변 480px)을 같이 올려 목록에 먼저 쓰고, 크게 볼 때 원본(그 전 사진은 원본만).
- 파일 카드 — 한 줄 두 개 정사각형 · 필수 → 선택 → 배부 · 「필수」 · 「선택」 표시 · 첫 페이지 그림(PDF) · 그 그림(JPG · PNG) · 그 밖은 색 아이콘.
  그림은 코치룸이 올릴 때 브라우저에서 만들어 같은 폴더 「원래이름.thumb.jpg」로 둔다 (다른 이름은 SQL 이 막는다). 반 공지 /notice/ 도 같은 카드.

### 5-27. 20261030a — 「작성 중 / 작성 완료」 없애기 · 복습테스트 「확인」 없애기 · 과제 상세 (migration-030 + app-report 다시 배포)
1. 029 다음에 SQL Editor → **New query** → `supabase/migration-030-review-no-confirm.sql` 전체 → **Run** (세 줄 모두 `true`)
2. Edge Functions → **app-report** → **Code** 탭 → 새 `supabase/functions/app-report/index.ts` 전체로 바꾸기 → **Deploy updates** (shape — 앱이 보내는 항목 이름만)
- 「작성 중 / 작성 완료」 구분 없음 — 학생 카드 딱지 · 「작성 완료 n / 전체」 · 「작성 중 n명은 빠집니다」 · 「아직 덜 쓴 학생만」 · 공개의 「작성 중도 포함」을 없앴다.
  [공개 단계로] = 반 학생 전원. 개인 코멘트는 선택(비면 반 공통 코멘트). 비어 있는 칸(출결 · 집중도 · 코멘트 · 복습테스트)은 레포트에서 숨는다.
  공개 직전 확인 창에 정말 빠진 것만 한 줄(「출결 안 넣은 학생 2명: 김OO, 이OO」 · 출결 · 집중도 · 코멘트) — 막지 않는다. report.js gapsOf · gapLine.
  단계 숫자 · 「오늘」 반 카드 · 주차 현황은 공개 n/전체 · 발송 n/전체만. (staff_class_weeks 의 written 값은 남아 있지만 화면이 안 쓴다)
- 복습테스트 「확인」 없음 — [확인] 버튼 · 「확인 전 / 확인 완료 / 확인 0」 표시를 없앴다. 낸 값 그대로 쓰고 이상하면 [고치기] (고친 기록 · review_log 그대로).
  예전 확인 여부(status · confirmed_by · confirmed_at)는 지우지 않는다. 고치거나 대신 넣은 시험은 학생이 더 못 고친다(예전처럼 잠김).
  레포트 복습테스트 칸 「복습 TEST 8/10 · 화작문 TEST 10/10」 (▲▼ 는 문항 수가 같을 때 맞은 개수 차이).
- 사유 없는 미제출 — 수업일이 오늘이거나 지난 시험에 제출 · 대신 입력 · 미응시 사유가 모두 없으면 review_week_scores 가 status missing 줄을 주고,
  공개하면 학부모 · 학생 화면에 「미응시」. 「아직 입력 전」 · 「미제출」은 학부모 화면에 쓰지 않는다 (비면 칸을 숨긴다).
- 과제 상세 — 이번 주(진행 중) 요약 · 기간별 기록(지난 일주일 · 이번 달 · 전체: 제출 · 정시 · 늦게 · 미제출 · 평균 정답률 · 강의 시청 · 날짜별 과제 펼치기) ·
  영역별 정답률 막대 · 자주 틀리는 영역 TOP 3 · 차시별 진도. 코치룸 학생 카드(명단 · 작성) [과제 상세 보기] = 미리보기의 그 탭.
  app-report 가 넘기는 것만 쓴다. 문항별 정오 · 오답 문항 · 풀이 시간 · 시청 시간(분)은 앱이 주지 않아 없다.

### 5-28. 20261030b — 공개 반별 · 문자 표 · 보낸 결과 · 수업일 표기 · 영상 위치 · 휴대폰 화면 (migration-031)
1. 030 다음에 SQL Editor → **New query** → `supabase/migration-031-sent-time.sql` 전체 → **Run** (두 줄 모두 `true`)
2. (선택) 데이터 점검 — `supabase/check-data.sql` 전체 → **Run** (읽기 전용 · 반마다 숫자만)
- 공개 화면 = 지금 고른 반 학생만 · 다른 반은 맨 아래 접힌 「다른 반도 함께 공개」(미리 체크 안 함) · 학생 줄은 「공개 전 / 공개됨」만.
- 문자 — 보낼 곳 「학부모」 · 「학생」 둘(기본 둘 다). 학부모 = 등록된 학부모 번호 모두. 학생 번호가 학부모 번호와 같으면 학부모 링크로 한 통만(명단에도 「번호 같음」).
  미리보기 = 학생 한 줄 표(학생 · 학부모 · 학생 본인) · 줄 / 번호 체크 · 이름을 누르면 전문 · 요약 한 줄 「n명 · 학부모 n통 · 학생 n통 · 번호 없음 n · 총 n통 · 약 n원」.
  보낸 뒤 창 맨 위 큰 띠(초록 「✓ 보냄 완료 · 22건 · 시각」 / 빨간 「보냄 20건 · 실패 2건 · 실패만 다시 보내기」) · 칸마다 「보냄 시각」 / 「실패(사유)」 ·
  [보냄 완료](못 누름) · [다시 보내기](확인). 그 주 레포트를 이미 보낸 학생은 「이미 보냄 시각」 · 체크 꺼짐.
  [나에게 시험 발송] — 시험 번호가 없으면 「설정에 내 시험 번호를 먼저 넣어 주세요 · 설정 열기」.
  창이 열려 있을 때 알림(toast)이 창 뒤에 숨던 것 → 창 안에 (모든 코치룸 창 공통 · app.js).
- 단계 표시 「발송 11/11 ✓」 초록 · 발송 줄 「안 보냄」 회색 · 「오늘」 반 카드 「10/22 레포트 발송 완료 11/11 · 18:09」 / 「발송 8/11 · 안 보냄 3명」 (시각은 031 뒤).
- 날짜 = 수업일 「10/22(목) 수업」 (Store.lessonLabel) — 주차 현황 줄 · 공개 · 발송 · 문자 · 반 공지 · 복구 띠 · 수업일 바꾸기 · 지난 파일 정리.
- 레포트 「이 수업 영상」은 선생님 한마디 바로 아래 (학부모 · 학생 · 미리보기 같은 차례).
- 휴대폰 — 머리(.topbar)의 backdrop-filter 가 아래 고정 탭 줄을 머리 상자에 붙여 머리를 덮던 것 고침 · 작은 글자 키움 · 문자 표 360px 맞춤.

### 5-29. 20261030c — 공개 화면 반 체크 칸 (SQL 없음)
- 반 머리 체크 칸 = 아직 공개 안 한 학생이 모두 체크돼 있으면 켜짐 (이미 공개한 학생은 따지지 않음 · 반 전원이 공개됐으면 전원 기준).
  켜면 아직 공개 안 한 학생을 모두 체크(이미 고른 학생은 그대로) · 끄면 반 전원 해제.

### 5-30. 20261030d — 앱 과제 토 · 일 = 「주중 복습」 (SQL 없음)
- 날짜별로 앱 과제를 보여 주는 곳(레포트 앱 과제 요약 날짜 칸 · 「날짜별 제출」 달력 · 「과제 상세」 날짜 목록 · 코치룸 미리보기)에서
  토 · 일은 늘 「주중 복습」(옅은 색 · 앱 기록이 없어도) · 그날 앱에 제출한 기록이 있으면 「주중 복습 ✓」.
- 토 · 일은 미제출로 치지 않는다 — AppWeek.compute · cumulative 가 분자 · 분모에서 모두 뺀다 →
  「n/n일 제출」 · 과제 제출률 · 정시 제출률 · 강의 시청률 · 전체 누적 · 누적 추이 · 「오늘」 앱 과제 알림 · AI 초안 앱 수치가 모두 평일만.
  전체 누적은 날짜별 기록으로 직접 센다(앱이 주는 전체 % 는 날짜별 기록이 없을 때만).

### 5-31. 20261030e — 「오늘」 단순하게 · 레포트 발송(반 하나 + 수업 하나) · 단계 버튼 · 고친 레포트 알리기 (migration-032)
1. 031 다음에 SQL Editor → **New query** → `supabase/migration-032-report-unit.sql` 전체 → **Run** (네 줄 모두 `true`)
- 「오늘」 반 카드 = 반 이름 · 인원 / 최근 3번 수업 레포트 칩(보낸 학생 % · 초록 100 · 주황 일부 · 빨강 0 · 회색 수업 당일 「작성 중」 · 누르면 그 수업 발송) /
  「수업일 10/29(목)」 · 「수업까지 D-3!」(당일 D-day! · 수업일이 없으면 [수업일 미정 · 수업 요일 정하기]) / [문자] [이번 주 작성하기].
  급함 · 살펴보기 배지 · 공개 · 발송 줄 · 복습 · 필기 · 앱 평균 줄은 없앴다. 학생 목록은 접고 「학생 n명 보기 ▾」(반마다 기억) · 학생 줄 = 이름 · 「앱 n/5일」(평일만) · 상담 카드 · 문자 · 미리보기 둘.
- 「오늘 할 일」 = 발송 안 한 레포트가 있는 반만 「목동반 · 10/20 레포트 안 보냄 12명 [보내기]」 · 없으면 「오늘 할 일 없음」. 「오늘」 · 「레포트 발송」 탭 배지 = 같은 기준(학생 수).
- 위 탭 「주간 레포트」 → 「레포트 발송」. 반 고르기 → 수업일 고르기 → 1 작성 → 2 공개 → 3 발송 — 세 단계 모두 고른 반의 그 수업만(공개 · 발송에서 다른 반 안 보임 · 「다른 반도 함께 공개」 없앰).
  맨 위 띠 「고2 선수능반 · 10/22(목) 수업」 크게. 단계 버튼 「1 작성」→「2 공개 11/11」→「3 발송 11/11 ✓」(지금 단계 진한 보라 · 끝난 단계 초록 ✓) · 단계 맨 아래 [공개하러 가기 →] [발송하러 가기 →].
- 문자 창 — 내용에 「레포트」 · #{링크}가 있으면 레포트 안내: 그 수업 레포트가 공개 전인 학생은 「공개 전 · 발송 불가」(회색 · 체크 꺼짐).
- 보낸 뒤 고쳐 다시 공개 → 내용이 실제로 바뀐 학생만 「바뀐 내용 알리기」(학생마다 바뀐 것 한 줄 · 체크) → [바뀐 학생에게 알리기] = 문자 창 알림 모드
  (#{바뀐 내용} · 기본 문구 「#{수업일} 수업 #{이름} 학생 레포트에 #{바뀐 내용}이 반영되었습니다. #{링크}」 · 바뀐 내용이 같은 학생끼리 묶어 sms-send 를 부른다 · 함수 그대로) /
  [알리지 않고 공개만]. 러닝노트 레포트 위 「10/24 업데이트 · 복습테스트 결과 추가」(report_data._upd). 3 발송 표 「알림 2회 · 마지막 10/24 10:12」(032 뒤).
- 저장 — published · sent 에 반 · 수업일 칸(트리거가 채움 · 예전 기록도 채움 · 지우지 않음). 화면은 지금처럼 반 + 그 수업이 든 주로 다룬다(반마다 한 주에 레포트 한 편).
  주 2회 반을 수업마다 따로 쓰려면 작성(entries · week_common) · 영상 · 자료 · 복습테스트 열쇠도 수업일로 바꿔야 해서 이번에는 하지 않았다.

### 5-32. 20261031a — 과정 + 회차 · 「오늘」 챙길 학생 (migration-033)
1. 032 다음에 SQL Editor → **New query** → `supabase/migration-033-course.sql` 전체 → **Run** (다섯 줄 모두 `true`)
- 과정(courses) = 여러 반이 같은 회차를 요일만 다르게 듣는 묶음. 회차 = 첫 회차 시작일부터 7일씩. 반의 그 회차 수업일 = 그 7일 안의 반 수업 요일(그 반만 바꾼 날 · 휴강 그대로).
  course_members — 반은 과정 하나에만 · 넣은 회차부터(from_no) · 뺀 회차 앞까지(to_no). 기존 레포트는 옮기지 않는다.
- 과정 공통 내용 = 「§과정 이름」 칸의 회차 시작 주(week_common · lesson_videos · class_files · lesson_summaries) → course_sync 가 각 반 그 주 칸으로 복사
  (영상 · 자료는 course_src 로 원본을 가리킴 · 원본을 지우면 함께 빠짐 · 자료는 같은 보관 파일). 반에서 직접 고친 칸(week_common.local)은 덮지 않음 · 「이 반만 한 줄 추가」 = week_common.extra.
  복습테스트는 반마다 그 반 수업일(마감)로 — 회차 첫 반의 시험 목록에 다른 반을 맞춘다. 학부모 화면 · 파일 내려받기 · 반 공지 함수는 그대로.
- 코치룸 — 더보기 → 과정 관리(만들기 · 들어갈 반 · 「10월 4주」 표기 · 반마다 담당 조교). 레포트 발송 반 고르기에 📚 과정 → 회차 고르기 달력 → 1 작성(공통 칸 + 반마다 접힌 학생 카드 · 반별 현황 한 줄) →
  2 공개(마감 지난 반만 기본 체크 · 마감 전 반은 [마감 끝난 반만 공개]/[그래도 공개]/[취소] · 「미응시로 나갈 학생」 반별) → 3 발송(반별 「목동 100% · 반포 92%」 · 공개 전 반 회색).
- 「오늘」 — 과정은 한 묶음 카드(회차 · 날짜 범위 · 이번 회차 일주일 한 줄 달력 · 반별 줄) · 담당 조교 반이 맨 위.
  「챙길 학생」(오늘 할 일 아래 · 배지 제외) — 복습테스트 안 낸 학생(review_missing · 그 수업 레포트를 보내면 사라짐) · 결석 잦은 학생(마지막 결석 뒤 상담 기록이 있으면 사라짐).

### 5-33. 20261031b — 과제 기록 빨리 · 불러오는 중 표시 · 「앱 과제」 → 「과제」 (SQL · 함수 없음)
- 늦던 원인 — 「오늘」이 학생마다 app-report 를 4명씩 부르고 마지막 학생이 끝나야 학생 줄을 다시 그렸다(그때까지 모두 「앱 …」) · 시간 제한이 없어 느린 한 명이 전체를 붙잡았다 · 미리보기가 같은 기록을 또 불렀다.
  → admin/appfetch.js 한 곳에서 부른다(학부모 코드마다 한 번 · 부르는 중이면 같이 기다림 · 30분 메모리 · 15초 넘으면 실패) · 6명씩 동시에 · 한 명 받을 때마다 그 학생 칸만 바로.
  앱 서버가 여러 명을 한꺼번에 주는 주소가 없어 「한꺼번에 불러오기」는 함수로는 못 한다(앱 쪽에 그런 주소가 생기면 app-report 를 바꿀 수 있다).
- 불러오는 동안 빙글빙글 「과제 불러오는 중」 · 반 카드 위 「과제 기록 불러오는 중 3/11」(10초 넘으면 「조금 오래 걸리고 있습니다」 · 다 받으면 사라짐) · 실패 「과제 기록 못 불러옴 · 다시 시도」.
  러닝노트 · 미리보기 레포트 과제 요약 · 「과제 상세」도 같은 표시(실패하면 칸을 숨기지 않고 다시 시도).
- 코치룸 · 러닝노트의 「앱 과제」 「앱 n/5일」 → 「과제」 「과제 n/5일」 · 「과제 요약」 (「과제 상세」 탭 이름 · 앱 공유 링크 · 앱 리포트 열기는 그대로).
- 수업 요일 정하는 칸 안내 — 「이 반이 처음 수업한 날을 고르세요. 그 요일이 매주 수업 요일이 됩니다.」

### 5-34. 20261031c — 오늘 수업 D-day · 첫 수업일부터 칩 · 학생 「내 정보」 · 얼굴 사진 · 명단 정리 · D-day 시험 등록 (migration-034 · 035)
1. 033 다음에 SQL Editor → **New query** → `supabase/migration-034-exams.sql` 전체 → **Run** (한 줄 `true`)
2. 이어서 `supabase/migration-035-student-profile.sql` 전체 → **Run** (세 줄 모두 `true`) — Storage 설정 · 함수 배포는 필요 없다
- 「오늘」 · 과정 카드 — 수업 당일 「오늘 수업 D-day!」 · 발송 칩 · 오늘 할 일 · 탭 배지는 반의 첫 수업일(수업 요일 정하기)부터의 수업만.
- 학생 「내 정보」(학생 링크 · /s/ 로그인만) — 학교 · 학년 · 휴대폰 · 목표 대학·학과 · 선택과목 · 최근 모의고사 등급 · 다니는 학원 · 하고 싶은 말 · 얼굴 사진.
  이름 · 반은 못 바꿈 · 번호를 바꾸면 「로그인 비밀번호도 바뀝니다」. 사진은 정사각 400px · 96px JPEG 를 student_profile 에 data: 글자로 (공개 주소 없음 · 본인 · 직원만).
  코치룸 — 상담 카드 사진 · 「학생이 채운 내 정보」(「학생이 10/24 수정」) · 「오늘」 · 발송 · 명단의 동그란 사진(없으면 첫 글자) · 「얼굴 사진으로 보기」 바둑판 ·
  「내 정보 안 채운 학생 n명」 · 「사진 없는 학생 n명」 [문자로 알리기](학생 번호 · /s/ 주소). 상담 기록 · 특이사항 · 성적 · 결석은 학생 화면에 안 나감.
- 학생 명단 — 반마다 「학생 링크 모두 복사」 없앰 · 반 현황 칸 숨김(레포트 · 러닝노트 · 반 공지 어디에도 안 쓰임 · class_info 데이터 그대로) · 단톡방 안내 문구 새로.
- D-day 시험 등록(더보기) — 줄마다 시험 이름 · 날짜 · 대상(전체 반 / 반 · 과정 여러 개) · 지우기 · [+ 줄 추가]. 띠 「6월 모의평가 D-42」(당일 D-day · 지나면 다음) · 누르면 전체 날짜순(지난 시험 회색) · 없으면 숨김.
  예전 「반마다 고른 시험 · 고정」은 쓰지 않는다(저장된 값은 그대로 · 저장하면 비워짐).

### 5-35. 20261031d — 과제 링크 연결 필요 · 과제 많이/적게 한 순 (SQL · 함수 배포 없음)
- 원인 — 「오늘」 학생 줄 과제 칸은 앱 공유 링크가 없으면 아예 비었고, 학부모 링크 코드가 없으면 「불러오는 중」에 멈춰 있었다.
  이제 앱 링크 없음 · 학부모 링크 없음 · 앱에서 만료(expired) = 회색 「과제 링크 연결 필요」(누르면 applink.js 링크 넣는 칸),
  링크는 있는데 실패(시간 초과 · 앱 서버 오류) = 「과제 기록 못 불러옴 · 다시 시도」.
- 반 카드 · 과정 카드 위 「과제 링크 연결 필요 n명」 → 그 학생들만 차례로 링크 넣기 (학부모 링크 코드가 없으면 같이 발급).
- 학생 줄 정렬 [과제 많이 한 순](기본) · [과제 적게 한 순] — 같으면 이름순 · 연결 필요는 맨 아래 · localStorage mhub.appSort 에 기억.
  레포트 발송 학생 줄도 같은 정렬 · 같은 과제 칸(이름 아래 작은 줄 · 그 레포트 수업일 D-7 ~ D-1) · 같은 n명 버튼.

### 5-36. 20261031e — 반 상태 두 줄 · 건너뛰기 · 확인함 · 학생 한 명 문자 · 과제 칩 색 (migration-036 · sms-send 다시 배포)
1. 035 다음에 SQL Editor → **New query** → `supabase/migration-036-skips.sql` 전체 → **Run** (세 줄 모두 `true`)
2. Edge Functions → **sms-send** → `supabase/functions/sms-send/index.ts` 전체로 바꿔 **Deploy** (Verify JWT 끈 그대로) — 문자 창 「보내는 번호」.
   다시 배포하기 전에는 그 한 줄만 안 보이고 문자는 그대로 보내진다. Storage 설정은 필요 없다.
- 「오늘」 반 카드 · 과정 카드 — 「레포트 발송」 칩 줄 · 「과제 평균」 줄(같은 수업일 레포트 기간의 반 평균 과제율 · 80↑ 초록 · 50~79 파랑 · 50↓ 주황 ·
  링크 없는 학생 빼고 「(링크 없는 2명 제외)」 · 「이번 주 진행 중 40% · 2/5일 지남」 · 불러오는 동안 「불러오는 중」).
- 「+ 과제 링크 연결」 — 흰 테두리 버튼 · 누르면 그 줄 아래에 링크 칸(applink.js · 창 없음) · [마라톤 사이트 열기 ↗] · [아이디 복사] [비밀번호 복사]
  (설정 「마라톤 사이트 로그인 정보」 → staff_vault · 직원만 · 화면에 글자로 안 나옴) · 잘못된 링크 「앱 공유 링크가 아닙니다」.
- 학생 줄 [문자] = 그 학생 한 명 창(받는 사람 · 번호 뒤 4자리 · 기본 학부모만 · [+ 다른 학생 추가]) · 상담 카드에도 [문자]. 반 카드는 [전체 문자 발송].
- 상담 카드 — 「학생 입구 로그인 기록」 칸 대신 이름 옆 「마지막 로그인 10/24」 · 사진을 누르면 가운데 크게(바둑판도 같이).
- 버튼 이름 [레포트 작성](반 카드 · 과정 카드 · 수업일 고르기) · 정렬은 「학생 n명 접기 ▴」 띠 오른쪽 끝 [많이 한 순] [적게 한 순] (발송은 목록 머리줄).
- 「과제 —」 대신 「과제 · 수업일 정하면 보임」 · 「과제 없음(이 기간)」. 과제 칩 색 5일 초록 · 3~4 파랑 · 1~2 주황 · 0 빨강 (AppWeek.tone · 과제 상세도).
- 「오늘 할 일」 [건너뛰기] → report_skips (칩 회색 「건너뜀」 · 누르면 되돌리기 · 수업일 고르기 줄 옅게 · 작성 화면 「건너뛴 수업입니다 · 되돌리기」).
  「챙길 학생」 [확인함] · 이름 [×] → care_checks (같은 수업 · 같은 결석 건) · 「확인함 기록 보기」에서 되돌리기. 누가 · 언제는 서버 트리거가 채운다.

### 5-37. 20261031f — 과제 칩 자세히 보기 (SQL · 함수 배포 없음)
- 「과제 n/5일」 칩 — 마우스를 올리면 한 줄 말풍선(기간 · 평일 n일 중 n일 제출) · 누르면 그 줄 아래 7칸 표(today.js detailHtml · paintDetail · 한 번에 한 학생).
  과제 ● ◐ ○ · 강의 ✓ – · 토 · 일은 「주중 복습」 한 칸 · 칸을 누르면 그날 과제 이름 · 제출 시각(app-report history 의 title · submittedAt) · [과제 상세 보기 →].
- 「오늘」 · 레포트 발송 · 학생 명단 과제 칸이 같이 쓴다. 이미 불러온 기록만 쓴다 (새로 부르지 않음).

### 5-38. 20261031g — 세 기간 과제 · 반 단위로 한 번에 받기 · 10분 기억 · 5분마다 (app-report 다시 배포)
1. Edge Functions → **app-report** → `supabase/functions/app-report/index.ts` 전체로 바꿔 **Deploy** (Verify JWT 끈 그대로).
   새 `?codes=코드,코드,…`(30명까지) — 함수 안에서 8명씩 동시에 받아 한 번에 돌려준다(「오늘」용 가벼운 기록 · 최근 120일). `?code=` 한 명은 예전 그대로.
   다시 배포하기 전에는 코치룸이 알아서 예전처럼 학생마다 부른다(느리지만 빠지는 것 없음). SQL · Storage 는 필요 없다.
- 「오늘」 반 카드 — 펼친 학생 목록 머리칸 「10/8~14」 · 「10/15~21」 · 「진행 중 10/22~」(지지난 · 가장 최근 레포트 기간 · 최근 수업일 ~ 오늘) ·
  학생 줄은 숫자 칩만 「4/5」(비율 색 100 초록 · 60~80 파랑 · 20~40 주황 · 0 빨강 · AppWeek.tone) · 진행 중은 어제까지 지난 평일 · 점선 · 「시작 전」 ·
  링크 없는 학생은 세 칸을 합친 [+ 과제 링크 연결] · 머리칸을 누르면 그 기간 정렬(▼ 많이 한 순 ▲ 적게 한 순 · mhub.appSortP · mhub.appSort) ·
  과제 평균 줄도 같은 세 기간 · 과정 카드는 반별 목록마다 머리칸. 레포트 발송은 그 레포트 기간 칩 하나 그대로.
- 휴대폰(390px 이하) — 「이름 | 세 칸 | ⋯」 한 줄 · 머리칸 「10/8~」 「진행」 · 학생 줄 버튼은 「⋯」 메뉴.
- 불러오기 — 반마다 한 번(AppFetch.getMany) · 이 기기에 10분 기억(mhub.appCache · 최근 70일만) → 다시 열면 바로 보이고 뒤에서 새로 ·
  「오늘」이 보이는 동안 5분마다 · 「과제 10:35 기준 · 새로고침」 · 다시 받는 동안 칸만 바꾼다(깜빡임 · 줄 순서 바뀜 없음).
  흉내 낸 네트워크(4반 × 8명 · 학생 한 번 850ms)로 잰 첫 화면 — 예전 32명 모두 약 5.9초 → 지금 약 1.5초 · 10분 안에 다시 열면 약 0.8초(화면이 뜨는 시간).

### 5-39. 20261031h — 레포트 발송 첫 화면 · 반 고르기 「안 보냄 n」 · 작성 화면 학생 카드 「과제」 (SQL · 함수 배포 없음)
- 「레포트 발송」 탭 — 그날 처음이거나 마지막으로 보던 레포트를 다 보냈으면 가장 급한 레포트(지난 수업 · 안 보냄 · 가장 오래된 것 · 건너뜀 · 첫 수업일 앞은 빼고)의 반 · 수업일을 연다
  (반 전원 공개면 3 발송) · 「보낼 차례인 10/22(목) 고2 선수능반 레포트를 열었습니다 · 다른 반 고르기」 · 보낼 게 없으면 가장 최근 수업일.
  그 밖에는 마지막으로 보던 반 · 수업일(localStorage `mhub.reportLast` · 새로고침해도) · 「오늘」 [보내기] · 칩이 먼저. Today.sendState / nextToSend (「오늘」 반 카드 칩과 같은 기준).
- 반 고르기 — 순서 그대로 · 빨간 「안 보냄 12」 · 초록 ✓ (과정은 그 회차 반 합) · 수업일 고르기 「지금 보낼 차례」.
- 작성 화면 학생 카드 「과제」 — 그 레포트 기간 「과제 3/5일」 · 누르면 7칸 표 · 「과제 연동 전」 [+ 과제 링크 연결](그 자리 링크 칸) · 현황 줄 「과제 연동 전 n명」(차례로 이동) ·
  「오늘」이 반마다 받은 기록(10분 기억)을 그대로 — 새로 부르지 않는다. 과정 화면 반별 카드도 같다.

### 5-40. 20261031i — 출석 체크 · 결석생 챙기기 · 출석부 · 퇴원일 (migration-037-attendance.sql)
1. Supabase SQL Editor 에서 `supabase/migration-037-attendance.sql` 실행 (036 다음 · 여러 번 실행해도 안전 · 기존 출결은 지우지 않음). 함수 · Storage 배포는 없다.
   - entries 에 `att_material`(자료 배부) · `att_makeup`(보강 영상 신청 · 둘 다 기본 true) · `attend_by` · `attend_at` — 출결은 지금처럼 entries 한 곳 (출석 체크 = 레포트 학생 카드 출결)
   - `attend_checks`(반 + 주 「출석 체크 완료」 · 누가 언제) · `attend_log`(출결을 바꿀 때마다 한 줄 · 트리거가 씀 · 직원만 읽음)
   - `students.left_on` 퇴원일 · entry_patch 가 결석생 두 칸도 저장 · care_checks 종류에 material · makeup
- 「오늘」 반 카드(과정은 그날 수업하는 반) · 작성 화면 위 [출석 체크] — 수업 당일 · 다음 날 · 「출석 체크 완료 · 결석 2 · 지각 1 · 고치기」 (admin/attend.js)
  이름 타일 바둑판(전원 출석) · 한 번 결석 · 두 번 지각 · 세 번 출석 · 결석생 [✓ 자료 배부] [✓ 보강 영상 신청] · 지각 메모 · 「출석 10 · 결석 2 · 지각 0 / 12」
- 「챙길 학생」 — 결석생 자료 미배부 · 보강 영상 미신청 (반 + 수업마다 · 누르면 출석 체크 그 학생 · 확인함 · ×). 학부모 · 학생 레포트에는 넣지 않는다.
- 학생 → 출석부 (admin/attbook.js) — 반 · 월 · 학생 × 수업일 · 합계 · 반 전체 · CSV. 퇴원일 — 그 뒤 수업부터 출석 체크 · 레포트 · 「오늘」 · 문자에서 빠짐 (Store.isActiveOn).

### 5-41. 20261031j — 과제 수정 (migration-038-hw-fix.sql)
1. Supabase SQL Editor 에서 `supabase/migration-038-hw-fix.sql` 실행 (037 다음 · 여러 번 실행해도 안전). 함수 · Storage 배포는 없다 (app-report 는 그대로).
   - `hw_fixes` 「과제 수정」 기록 — 학생 · 날짜 · 바꾼 상태(onTime · late · none · exempt · app=원래대로) · 사유 · 원래 앱 값 · 고친 사람 · 시각(서버가 채움). 직원만 읽고 넣기만 (고치기 · 지우기 없음)
   - `hub_hw_fix(코드)` 러닝노트용 — 바꾼 상태만. 공개한 레포트 기간은 공개할 때 레포트에 담은 값(report_data.hwFix · hwFixTo)
   - `staff_hub_hw_fix` 미리보기 · `staff_hw_fix_cut` 「다시 공개해야 학부모에게 반영됩니다」
- 7칸 표 칸 → [고치기] → 정시 제출 · 늦게 제출 · 미제출 · 면제(셈에서 뺌) + 사유(앱 오류 · 종이로 제출 · 결석으로 면제 · 기타) → 작은 「수정」 · 「원래 앱: … → 수정: …」 · [원래대로] (admin/hwfix.js · today.js)
- 앱 기록 위에 덮어서 센다 (AppWeek.withFix · 면제는 분모에서 뺌) — 과제 칩 · 평균 · 정렬 · 레포트 · 러닝노트 · AI 초안. 앱에서 다시 받아 와도 유지.

### 5-42. 20261031k — 과제 링크 바꾸기 · 링크 확인 필요 (Edge Function app-report 다시 배포)
1. Supabase 대시보드 → Edge Functions → `app-report` → 코드 전체를 `supabase/functions/app-report/index.ts` 로 바꿔 Deploy (Verify JWT 끔 그대로). SQL 은 없다.
   - 앱에 등록된 학생 이름(`who` · 앱이 보낼 때만)을 함께 넘긴다 → 코치룸이 우리 학생 이름과 다르면 「링크 확인 필요」. shape 에 `student` 항목 이름도 더함
- 7칸 표 맨 아래 [링크 바꾸기] → 「+ 과제 링크 연결」과 같은 칸에 지금 링크 · [저장] [취소] [링크 지우기] (admin/applink.js · open(ids, { edit: true }))
- 저장하면 그 학생만 화면 메모리(AppFetch.forget) · 10분 기억(mhub.appCache)을 지우고 바로 다시 불러온다
- 만료(expired) · 이름이 다름 → 주황 「링크 확인 필요」 (「오늘」 · 레포트 발송 · 작성 화면 학생 카드 · 학생 명단)

### 5-43. 20261031l — 복습 노트 (한 장 요약 + OX 퀴즈 · migration-039-review-note.sql · Edge Function lesson-summary 다시 배포)
1. Supabase SQL Editor 에서 `supabase/migration-039-review-note.sql` 실행 (038 다음 · 여러 번 실행해도 안전).
   - `review_notes` 반 + 수업 주마다 노트 한 장 (draft 초안 · confirmed 확정본 — 러닝노트는 확정본만). 쓰기는 함수만 (`review_note_draft` · `review_note_confirm` · `review_note_unconfirm` · `review_note_discard`)
   - 과정(§) 칸에서 확정하면 `_course_member_dates` 로 그 회차의 반마다 같은 노트 (from_course · 반에서 따로 확정한 것은 그대로)
   - `hub_review_notes(코드)` 러닝노트 · `staff_hub_review_notes` 미리보기 · `hub_review_note_open` 학생 링크로 연 것만 · `staff_review_note_opens` 반 전체 숫자만
   - `review_note_opens` 는 아무도 직접 못 읽는다 (숫자만 함수로). OX 점수 · 풀었는지는 서버에 없다 (학생 기기 localStorage `mhub.rnox.주`)
2. Edge Functions → `lesson-summary` → 코드 전체를 `supabase/functions/lesson-summary/index.ts` 로 바꿔 Deploy. 키는 그대로 (ANTHROPIC_API_KEY · Secrets).
   - `kind: "review"` — op make(자막 → 노트 + OX → 두 번째 호출로 OX 문항마다 기준 검사 → 4개 미만이면 OX 없음) · field(칸 하나) · quiz · polish(자막 없이 말만)
   - 같은 Sonnet · 같은 월 상한(summary_begin · `review_note_usage`). 자막 원문은 저장하지 않는다
- 코치룸: 「수업 내용」 [📒 복습 노트 만들기] → 「복습 노트」 칸 (admin/reviewnote.js) · 자막은 「✨ 영상 자막으로 채우기」에 넣은 것 (Summary.source · 이 화면 메모리에만)
- 러닝노트: assets/review-note.js — 레포트 수업 영상 아래 「이번 수업 복습 노트」 · 「복습 노트 모음」 · 휴대폰 한 장 · OX 한 문제씩(학생) · 접어서(학부모) · 인쇄 / PDF
- 「오늘」 반 카드 「이번 복습 노트 연 학생 n/전체」

### 5-44. 20261031m — 「문자 발송」 탭 · 새 학생 앱 안내 문자 (migration-040-sms-tab.sql · Edge Function sms-send · kakao-send 다시 배포)
1. Supabase SQL Editor 에서 `supabase/migration-040-sms-tab.sql` 실행 (039 다음 · 여러 번 실행해도 안전).
   - `sms_batches` 한 번 보낸 묶음 (문구 이름 · 쓴 글 · 수업일 · 입장코드 — 보낸 기록 · 실패만 다시 보내기) · `sms_batch_list` · `sms_batch_get` (알림톡 kakao_log 도 직원 · 주 · 분마다 한 묶음)
   - `classes.app_code` 반 「앱 입장코드」 · `class_app_code_set`
   - 문자 설정에 한 달 최대(monthMax · 기본 3000) · 앱 설치 링크(androidUrl · iosUrl · `sms_app_links_set`) · `sms_settings_get` 에 이번 달 건수(month)
   - `sms_prepare` 새 칸 — #{입장코드}(p_vars · 학생마다) · #{앱 설치 링크} · p_label · p_purpose · 한 달 최대 · 묶음 줄. 예전 모양(8칸)은 지운다
   - 자주 쓰는 문구 순서(`sms_templates_reorder`) · 「앱 안내(기본)」 문구 (처음 한 번만 · 지우면 다시 안 생김)
2. Edge Functions → `sms-send` → `supabase/functions/sms-send/index.ts` 전체로 Deploy (label · purpose · vars 를 넘김 · 040 전이면 예전처럼)
3. Edge Functions → `kakao-send` → `supabase/functions/kakao-send/index.ts` 전체로 Deploy
   - action `health` — 필요한 Secrets 다섯 개가 들어갔는지 true/false 만 (값은 절대 안 돌려줌). `status` 도 템플릿 ID 값 대신 `templateSet`
   - `fallback: true` — 「카톡으로 보내기(안 받는 사람은 문자로)」 · 이번만 문자로 대신 (설정의 문자 대체는 그대로)
   - 둘 다 Verify JWT 는 끈 채로 (예전과 같음)
- 코치룸: 위쪽 탭 「문자 발송」(app.js TABS 9 · `#tab=sms`) — 보내기 · 자주 쓰는 문구 · 보낸 기록 · 연결 상태. 예전 문자 창(smsModal) · 기록 창 · 「오늘」 → [설정]의 알림톡 · 문자 칸은 이 탭으로 옮겼다
- 다른 화면의 [문자] · [전체 문자 발송] · [반 전체 문자] · [앱 안내 문자]는 모두 이 탭의 「보내기」를 골라진 채로 연다 (Sms.open · data-sms-cls · data-sms-sid · data-app-invite)
- 학생 등록(한 명 · 엑셀 · CSV) 「등록하면 마라톤 앱 안내 문자 보내기」 → 저장 뒤 확인(받는 사람 · 번호 뒤 4자리 · 실제 문구) → [보내기] → 상담 카드 「10/29 앱 안내 문자 보냄」

### 5-45. 20261031n — 「앱에서 보기 ↗」 · 「앱에서 자세히 보기 ↗」 (migration-041-app-more.sql · 함수 배포 없음)
1. Supabase SQL Editor 에서 `supabase/migration-041-app-more.sql` 실행 (040 다음 · 여러 번 실행해도 안전).
   - 문자 칸 `#{앱 안내}` — 앱 공유 링크(student_links.app_share_code)가 있는 학생만 「과제를 더 자세히 보시려면 레포트의 '12월 풀이 흔적 보기'를 눌러 주세요」(20261204i · migration-145 — 이름 「풀이 흔적」으로 통일 · 러닝노트 버튼 이름 · 달은 그 반 기준 · 현강 · 달 모름은 달 없이) · 없으면 그 줄을 뺀다 (`sms_prepare` 는 040 과 같고 이 칸만 더함 · `_sms_app_note`)
   - 「자주 쓰는 문구」의 「레포트 안내」 끝에 `#{앱 안내}` 한 줄 (이미 있으면 그대로)
- 코치룸: `AppLink.openHtml(학생 id)` (applink.js) — 공유 링크를 새 탭으로 · 없으면 [+ 과제 링크 연결] · 「링크 확인 필요」(today.js linkWarn)면 주황 점 + 먼저 「링크가 만료됐을 수 있습니다 · 링크 바꾸기」
  7칸 표 아래 · 작성 화면 학생 카드 과제 줄 · 레포트 발송 학생 ⋯ · 「오늘」 학생 ⋯ · 상담 카드 머리
- 러닝노트(hub.js appMoreHtml): 「과제 상세」(온라인 「기록」) 탭 맨 위 「12월 풀이 흔적」 카드 + [12월 풀이 흔적 보기 ↗] · 「지난 달 풀이 흔적」 · 레포트 과제 요약 아래 작은 한 줄 [풀이 흔적 보기 ↗] (20261204i — 예전 이름 「과제 원본」 「제출 과제 전부 보기」 「앱에서 자세히 보기」) · 링크 없으면 숨김 · 버튼 높이 44px · 반짝임 없음 (예전 맨 아래 「앱 리포트 열기 ›」는 없앴다). 학생 링크 · 학부모 링크 · /s/ 모두 같은 화면
- 러닝노트 여러 화면에 같이 나오는 값은 한 곳(assets/note-stats.js · 20261205a) — 반 이름(학생 기록의 지금 반 · 반 목록 첫 칸 아님) · 마라톤 N일째 · 연속(20261206a — 반이 바뀌어도 이어서 · streakAll · 서버 migration-146 _note_streak 와 같은 규칙 · 코치룸 「연속」 · 주간 레포트 #{연속}도 같은 값 · 이번 달 칸만 센 것은 「이번 달 연속」) · 배지 수(받는 중 「…」) · 정답률(문제 수 무게 · 이름에 기간 「이번 주 정답률」 「최근 4주 정답률」) · 「지금까지 낸 날」(레벨 XP 기준 · 앱 기록 날짜 칸 전체 · 20261206a 예전 이름 「이번 반 낸 날」) / 「누적 제출」(옛 반 기록까지) · 지난 달 풀이 흔적 이름(지금 반 빼고 · 같은 달 반이 여럿이면 「12월 예비고3」). 온라인 화면만 새 이름 · 현강 화면은 예전 그대로. 고정 경우 시험: e2e172 · mobile/test_case1205.py (옮겨 온 학생 · 겸반 · 미리 열린 반 · 늦게 오는 데이터 · 처음부터 이번 달 반)
- 20261206b (SQL 147) — 주중(월~금)만 센다: 토 · 일은 앱에 내면 달력에 ✓ 만 · 제출 수 · 구간 · 제출률 · 연속에는 넣지 않음(OnlineRun.compute · 서버 _online_calc · _online_period_calc · 주간 레포트 day_marks) · 「n월 활동 한눈에」 숙제 제출 · 정시 제출은 낸 날 기준(NoteStats.monthDays · 같은 과제가 옛 기록 · 지금 기록에 같이 와도 한 번 · HwCard all) · 기록 탭 지금 같이 듣는 겸반은 「같이 듣는 반」 줄(NoteStats.splitPast) · 「지난 달 풀이 흔적」에는 끝난 반만 · 루틴 「상위 N%」 꼬리표(원장 결정 · 연속 제출 · 이번 달 정시 제출률 · 지금까지 낸 날만 · 온라인 학생 전체 30명 이상 · 그 값 이상 학생 수 ÷ 집단 → 5% 올림 · 30% 안만 · hub_routine_pct 는 그 학생 퍼센트만 · 홈 학생 카드 하나 · 분석 탭 연속 카드 · 기록 칸 · 코치룸 반 목록 「루틴 상위 30% n명」 참고 online_routine_top). 시험: e2e174 · mobile/test_case1206.py
- 20261206c (SQL 148) — 「지금까지 낸 날」 한 값 · 한 이름(NoteStats.doneAll · 주중 · 지난 반 기록까지 · 서버 _routine_done) — 분석 탭 예전 「누적 제출」(과제 건수 · 토 · 일 포함)을 합침 · 배지 탭 · 홈 「지금까지 쌓은 것」 같은 값(레벨 XP 는 예전 그대로 game.js) · 루틴 꼬리표 항목 「이번 달 정시 제출률」 → 「최근 4주 정시 제출」(NoteStats.rate4 · 서버 _routine_rate4 · 오늘 기준 지난 28일 주중 과제 중 정시 · 10개 미만은 비교에서 빠짐). 시험: e2e175
- 20261206d — 기록 탭 「n월 숙제」 카드 목록 한 곳(NoteStats.hwList · SQL 없음): 날짜 내림차순(오늘이 맨 위) · 「최신순 · N개」 = 카드 수 · 같은 날 · 같은 반 · 같은 DAY 는 한 장(옛 기록 · 다시 낸 것) · 겸반은 반 짧은 이름 꼬리표(「예비고3」) · 오늘 과제를 아직 안 냈으면 맨 위 「오늘 · 마감 전」 · 지난 달 풀이 흔적 반 이름은 글자 수로 자르지 않음(NoteStats.nameShort — 끝의 「마라톤」 「온라인」 「반」만 뗌 · 길면 말줄임표 · 누르기 전 전체 이름). 시험: e2e176 · mobile/test_case1206.py
- 20261207a — 숙제 한 건씩 한 곳(NoteStats.hwItems · SQL 없음): 날짜 · 반 · 상태(onTime · late · pend 마감 전 · none · wk). 앱 기록은 반마다 강 번호 +1000 · 달력은 날짜마다 한 칸이라 겸반 둘째 반 숙제는 달력에 없다 → 안 낸 숙제는 같은 회차(raw) 날짜로. 같은 날 · 같은 반 · 같은 DAY · 같은 제목만 한 장(제목이 다르면 두 장). 「n월 숙제」(hwList) · 하루 활동(hwOn) · 「📅 날짜별 과제」(hub.js appDays) · 「🎬 날짜별 영상 시청」(둘째 반 줄 · 반 꼬리표) · 달력 칸이 모두 이것 — 오늘 안 낸 숙제는 어디서든 「마감 전」(「정시」 「미제출」 안 씀) · 겸반은 반마다 한 장 + 반 꼬리표. 시험: e2e177 · mobile/test_case1206.py(겸반 오늘 · 날짜별 과제 오늘 줄)
- 20261207b (SQL 149 · 함수 note-check) — 러닝노트 자동 점검(assets/note-check.js · 화면과 같은 함수): 「n월 숙제」 개수 = 카드 수 · 최신순 · 오늘 카드 맨 위 · 겸반 카드 · 반 꼬리표 · 오늘 안 낸 숙제 「마감 전」만 · 홈 · 기록 · 달력 과제 수 · 지금까지 낸 날 · 연속(화면 = 서버 요약표) · 연속 하루 만에 크게 줄어듦 · 반 이름 「N월」 = 기간 · 공유 토큰(지금 반) · 주말 ✓만. ① 밤 00:40 pg_cron → 함수 note-check(사이트의 화면 파일을 그대로 읽어 돌림) ② 코치룸 「온라인 반 가져오기」 직후 ③ 코치룸 온라인 탭 맨 위 「🩺 러닝노트 점검」 줄의 [러닝노트 점검 돌리기](admin/note-check-admin.js · 버튼 하나). 경고 있는 학생만 note_check_warns(id · 항목 코드 · 숫자 · 이름 · 글 없음) · 요약은 app_settings note_check_last · 30일 지나면 지움 · 앱 호출 · AI · 문자 0. 시험: e2e178
- 20261208a (SQL 없음 · 함수 다시 배포 필요 없음 — 밤 점검은 사이트 화면 파일을 읽음) — 겸반 · 같은 반 이중 기록 고침: 반 하나 = 앱 반 id(없으면 이름) — 같은 반이 두 번 들어오거나(강 번호만 +1000) 지난 반 기록이 이어붙어도 한 반 · 같은 숙제 id 는 한 장. 꼬리표는 실제로 다른 반이 둘 이상일 때만 · 글은 반 이름의 학년(「예비고3」) 또는 과정 — 「12월」처럼 달만 남으면 안 씀(NoteStats clsLabels). 점검: 날짜마다 「날짜별 과제」 낸 숙제 수 = 「n월 숙제」 카드 수(겸반은 dual · 단일반은 cnt) · 겸반 판정은 이번 달 이름 반만(끝난 시즌 반 빼고) · 공유 토큰은 지금 다니는 반이 있는 학생만. 코치룸 [러닝노트 점검 돌리기] — 누르는 순간 시작(반 목록이 다시 그려져도) · 줄이 둘이어도 모두 「점검 중…」. 시험: e2e177 · e2e178 · mobile/test_case1206.py(같은 반 이중 기록)
- 20261208b (SQL 없음 · 함수 다시 배포 없음) — 실제 기록 구조로 다시 고침: 앱은 학생이 다닌 반을 모두 보낸다(지난 달 반 · 긴 과정 반 · 반마다 강 번호 +1000) → 「지금 반」 = 이번 달 숙제가 있는 반만(겸반 판정 · 꼬리표 · 점검 모두). 반 정보 없는 강 번호(옛 기록 이어붙이기)는 「모름」 — 지금 반이 하나면 그 반. 겸반은 두 반에 같은 숙제가 따로 있고 한 반에서만 낸 경우가 있음 → 겸반이면 지난 주중 안 낸 반 숙제도 「미제출」 카드(「날짜별 과제」 과제 수 = 카드 수). 시험: e2e177 · e2e178(실제 구조 가짜 데이터) · mobile/test_case1206.py(다닌 반 모두)
- 20261208c (SQL 150 · 함수 다시 배포 없음) — 겸반 「등록 확인 필요」 반: 지금 반(이번 달 숙제가 있는 반)이 둘 이상인데 그중 이번 달 제출 0 인 반(다른 반에 제출이 1개 이상일 때만) → 러닝노트(숙제 목록 · 날짜별 과제 · 날짜별 영상 · 달력 · 과제 요약 · 반 꼬리표) 어디에도 안 넣음 · 남은 반이 하나면 단일반처럼(NoteStats.hwItems · regOf). 두 반 모두 제출이 있으면 지금처럼 반마다 카드 + 꼬리표. 점검 새 항목 reg 「반 등록 확인 필요」(겸반 카드 경고와 따로 · 저장은 학생 id · 반 id · 항목 코드) · 코치룸 경고 학생 목록에 「제출 있는 반 · 제출 0인 반」(SQL 150 이 앱 기록에서 반 이름을 찾아 화면에만). 앱에서 그 반을 빼면 다음 점검부터 저절로 사라짐(버튼 · 스위치 없음). 공유 토큰 항목은 이번 달 반(코치룸 반 이름에 이번 달)에 등록된 학생만(앱 반 기간이 오늘을 덮어도 11월 반 · 수능 파이널만 있으면 빼기). 시험: e2e177 · e2e178(잘못 등록 · 진짜 겸반 · 단일반) · mobile/test_case1206.py(잘못 등록)
- 20261208d (SQL 없음 · 함수 다시 배포 없음) — 지금 반 판정 한 곳(NoteStats.clsLive): 반 이름에 월이 있으면 그 달 1일 ~ 말일만(「[11-12월]」 범위면 그 범위 · 앱 끝날이 그 달 전이면 끝난 반) · 월이 없는 반만 앱 기간 · 기간도 없으면 지금 반 아님. 겸반 판정 · 반 꼬리표 · 등록 확인 필요 · 공유 토큰 점검(코치룸 반 이름도 같은 함수) 모두 이것. 끝난 반의 안 낸 숙제는 같은 회차 이번 달 날짜로 맞추지 않음(헛 「등록 확인 필요」의 원인). 「등록 확인 필요」 반은 기록 탭 「같이 듣는 반」 줄에서도 뺌. 코치룸 점검 경고 학생 줄마다 「러닝노트 열기 ↗」(새 탭 · 학생 링크 · 없으면 누를 때 만든 뒤 엶). 시험: e2e177 · e2e178(끝난 월 반 · 이번 달 반 · [11-12월] 범위 반 · 월 없는 긴 과정 반) · mobile/test_case1206.py(끝난 반 숙제 · 같이 듣는 반)
- 20261208e (SQL 없음 · 함수 다시 배포 없음) — 코치룸 「새 달 반이 있어요」 안내(admin/online-ended.js newMonthOk): 「지금 반」 판정 한 곳(NoteStats.clsLive) + 다음 달 월간 반(이름의 달 = 다음 달) · 앱 끝날이 지났으면 절대 안 넣음 · 날짜에 시각이 붙어 와도 날짜만. 20261208c 전 조건은 20261204f 그대로(이름의 달로 기간을 맞춘 뒤 시작일 ≤ 오늘 ≤ 끝날) — 바뀐 적 없음. 러닝노트 풀이 흔적 칸 그릇 <p> → <div>(<p> 안의 「더 보기」 <details> 가 첫 그림 때 밖으로 빠져, 다시 그리면 둘이 되던 것). 시험: e2e179 · mobile/test_case1206.py(더 보기 하나)
- 20261208f (SQL 없음 · 함수 다시 배포 없음) — 코치룸 관리 대상 반 기준(원장 확정) 한 곳(NoteStats.clsManaged · 「지금 반」 함수 옆): 월별 마라톤(이름에 「N월」 또는 「N-M월」 + 「마라톤」) · 썸머 · 윈터 마라톤(「썸머」 · 「윈터」 + 「마라톤」)만. 약점 정복 · 체험마라톤 · 수능특강 · 수능완성 패키지 · 언어와 매체 · 음운변동 · 내신대비 · 수학 · 과학 마라톤 · 월 없는 과정은 아님. 「새 달 반이 있어요」 안내 · 「온라인 반 가져오기」 목록은 관리 대상 반만(이번 달 · 다음 달 기준 그대로 · 썸머 · 윈터는 다음 달 안에 시작하면). 러닝노트 점검(겸반 · 반 등록 확인 필요 · 공유 토큰)도 관리 대상 반만 셈 — 관리 대상이 아닌 반에서 낸 기록은 러닝노트 화면에 그대로, 「제출 있는 반」으로는 안 씀. 이미 코치룸에 있는 반(수능 파이널 등)은 그대로 — 새로 들어오는 반에만. 반 기간을 보일 때 올해가 아닌 날짜는 연도까지(2028.8.31 · 안내 · 끝난 반 · 반 한눈에) · 안내의 월별 반 기간은 오늘에 가까운 그 달(앱 끝날이 2028 이어도 12/1~12/31). 시험: e2e179(안내 · 가져오기 목록) · e2e177 · e2e178(점검) · e2e134(가져오기 목록)
- 20261215a (SQL 없음 · 함수 배포 없음) — 결산 발송 전 러닝노트 정리. ① 현강 반이 하나도 없는 학생(온라인만 · 결산 전용 · 지금 듣는 반 없음)은 온라인 화면(hub_class_mode 반 목록에 현강 반이 없으면 MODE.noHyun → 온라인) — 레포트 · 영상·필기(필기 올리기 · 카메라 · 앨범 · 강의 다시 보기) · 모의고사 탭과 「이 수업 과제」 숨김 · 홈 · 달력 · 기록 · 분석 · 배지만. 예전엔 반이 하나도 없으면 현강 화면이 그대로 나왔다. 현강 반이 있으면 그대로. ② ?y= 결산 링크는 아래 탭 줄 · 현강 · 온라인 고르기 줄 없이 홈(결산 카드 · 이름 카드 · 안내 한 줄)만 · 다른 화면 주소로 와도 홈 · 안내 「평소 기록은 러닝노트 링크에서 볼 수 있어요」(body.hub-ye-only). ③ 영역별 정답률 — 「기타」 · 분류 없음 영역은 주력 스킬 · 성장 포인트(결산 강점 · 보완 · Ability.compute 한 곳 → 러닝노트 결산 카드 · 코치룸 ③ 결산 숫자 셈 같음) · 「자주 틀리는 영역 TOP 3」 · 완주증 「○○ 마스터」에서 뺌(막대 목록에는 그대로) · 자주 틀리는 영역은 정답률 100% 미만만. ③ 결산 숫자 셈을 이미 돌린 학생은 다시 셈해야 강점 · 보완이 바뀜. 시험 mobile/test_online1215.py
- 20261215b (SQL 없음 · 함수 배포 없음) — 러닝노트 결산 링크(?y=) 「1년 이야기」(assets/year-view.js · year-view.css). 지금 온라인 레포트 조각을 1년치로 모아 다시 씀 — 새로 모으는 데이터 없음(이미 받아 둔 앱 기록 data · old · 배지 · 완주증 · 공유 토큰). 차례: ① 첫 장면 「YYYY년, ○○는(은) 마라톤을 n일 달렸습니다」 · 처음 ~ 마지막 달린 날 · 함께한 달 → 결산 카드(YearSum.cardHtml · 결산 링크에선 강점 · 보완 작은 칸 없이) → ② 1년 달력(12달 · 낸 날 색 · 늦게 ▲ · 최장 연속 테두리 · 달 누르면 그 달 · 날짜 누르면 그날 낸 과제 = HwCard.dayHtml 「하루 활동」 · 영상 ✕ 줄 없이) → ③ 달마다 풀이 흔적(지금 반 토큰 + hub_share_past 지난 반 토큰 · 없는 달은 뺌) → ⑤ 정답률 성장(월별 선 그래프 · 가장 많이 오른 영역 · 「기타」 뺌) → ⑥ 숫자(푼 문제 · 낸 과제 · 정시 제출률 · 본 강의 영상 · 완주한 달(월간 배지) · 레벨) → ⑨ 강점과 보완(Ability.compute 1년 · 「기타」 · 분류 없음 뺌 · 강점은 칭찬 · 보완은 「이것만 채우면」) → ⑧ 베스트 순간(가장 많이 달린 달 · 최장 연속 · 정답률이 가장 높았던 날 · 가장 많이 오른 영역) → ④ 선생님과 주고받은 말(앱 기록 학생 메시지 · 선생님 피드백 · 최근 3개 + 더 보기) → ⑦ 명예의 전당(레벨 · 그해 주간 · 월간 배지 · 왕 배지 · 완주증 단추 → FinishHub 보기) → 이름 카드 → ⑩ 마지막 장면(학생 반말 · 학부모 존댓말 · 마라토니 · 마라부기). 데이터가 없는 칸은 그리지 않음 · ✕ · 미제출 · 「n일 연속」 · n/5일 · 이번 주 칸 · 비교 · 순위 · 신청 · 가격 없음(src=sms 신청 띠는 결산 카드에 그대로). y 없는 평소 러닝노트는 그대로. 코치룸 ③ 결산 숫자 셈 — YearSum.compute 가 「기타」 · 분류 없음을 한 번 더 막음(남는 영역이 없으면 기본 템플릿) · 예전에 「기타」로 저장된 학생은 ④ 보낼 수 없음 「강점 · 보완에 「기타」(③ 다시 셈)」 · 공유 토큰이 빈 학생은 기존 [새로고침](빈 토큰만 앱 명단에서 shareFill)으로 채움. 영상 코칭 · 학생 답장 칸은 앱 기록에 없어 넣지 않음. 시험 mobile/test_year1215.py
- 20261215c (SQL 없음 · 함수 배포 없음) — 결산 화면 보완 4가지. ① 정답률 성장 — 선 그래프 그대로 · 아래 「🚀 가장 많이 오른 영역」을 큰 칸으로(1등 이름 · 「n월 a% → m월 b%」 · 「+n%p」 크게 · 2 · 3등은 아래 줄 · 많이 오른 순 · 「기타」 뺌 · 없으면 칸 없음). ② 「완주한 달」은 완주증 하나로 — 숫자 칸 「완주증(과제를 낸 달) n장」 = 명예의 전당 「완주증 n장 · 과제를 낸 달마다 한 장」 · 월간 배지는 명예의 전당에만 「제출률이 특히 높았던 달」. ③ 선생님과 주고받은 말 — 앱 기록 맨 위 요약 피드백(data.fb · 최근 2개 · 기간 제한 없음)도 그해 것은 넣음(과제 칸 피드백 글은 app-sync 가 최근 200일 · 작성자 이름 있는 사람 피드백만 받음 · AI 피드백은 안 받음) · 코치룸 ③ 결산 숫자 셈 끝 줄에 「선생님과 주고받은 말이 있는 학생 n명」(YearSum.hasTalk · 화면과 같은 규칙). ④ 영역별 정답률 목록은 분류된 영역 전부(예전 8개까지라 보완 영역이 잘림) · 강점 💪 · 보완 🌱 표시 · 「기타」 계속 뺌. 시험 mobile/test_year1215.py(fix4)
- 20261215d (SQL 없음 · **함수 app-sync · app-report 다시 배포 필요**) — 결산 「선생님과 주고받은 말」 0명 고침. 앱 코드(읽기만) 확인: 숙제 제출 teacher_feedback = 선생님이 채점하며 쓴 글(작성자 = 채점한 계정 · 없으면 앱 화면도 「선생님」) · ai_feedback = 「마라토니 코멘트」(학생 앱에 보임 · 앱 응답 learningComment) · message = 학생 메시지(응답 studentMessage). app-sync · app-report hwMore — 글 기간 최근 200일 → 그해 1월 1일부터(txtFrom · 1 ~ 2월 중순은 지난해 1월 1일부터) · 선생님 피드백은 작성자 이름 없어도 · 편집기 HTML 은 글만(plainOf) · 마라토니 코멘트 ai(400자) · 학생 메시지 msg(400자) · 새 규칙 표시 data.tv 2. 결산 화면 — 날짜순(최근 먼저) 3개 + 더 보기 · 학생 메시지 · 선생님 피드백 · 「마라톤 코치」(러닝노트 숙제 카드도 같은 이름). 코치룸 ③ — 결산 숫자 셈 뒤 tv 표시가 없는 학생(지금 수강 중 · 1월 반 · 이미 보냄 빼고 · 지금 보낼 수 있는 학생 먼저)만 [새로고침] 5명씩 · 0.5초 쉬기 · 「피드백 다시 받는 중 n / m명」 · 첫 묶음 뒤 표시가 없으면(함수 배포 전) 멈춤 · 다시 누르면 남은 학생만 · 끝 줄 「선생님과 주고받은 말이 있는 결산 대상 n명(지금 보낼 수 있는 m명 중)」(YearSum.hasTalk · ai 포함). 배포: 대시보드 Edge Functions → app-sync · app-report 이 파일 전체로 Deploy(Verify JWT 끄기 그대로). 시험 e2e188 · e2e157 · mobile/test_talk1215d.py
- 20261215e (**SQL migration-159** · **함수 kakao-send · app-sync 다시 배포**) — 결산 두 가지. (A) 풀이 흔적 링크 채우기가 ③마다 40 ~ 50분 헛돌던 것: 코치룸의 앱 읽기 열쇠로는 앱 반 명단의 「이미 있는」 공유 토큰만 읽힘 · 토큰은 앱에서 선생님이 그 학생 레포트를 열거나 「리포트 링크 복사」 · 레포트 문자를 보낼 때만 생김(앱 코드 읽기만 확인 · 허브가 만들 길 없음) → 한 번도 안 만든 학생은 빈칸인데 매번 학생마다 [새로고침](1년치 기록)을 5명씩 돌았음. 이제 app-sync share_fill(그 학생 앱 반 명단만 · 10명씩 · 0.5초 · 기록 다시 받지 않음) · 못 채운 학생은 yearend_share_try 「만들 수 없음」 → 7일 동안 다시 묻지 않음(159 전에는 이 브라우저 localStorage) · ③ 끝 줄 「풀이 흔적 링크 채움 n명 · 만들 수 없음 m명 · 건너뜀 k명」 · 지금 수강 중 · 1월 반은 빼고 이미 보낸 학생은 넣음(다시 보내기용) · 함수가 옛 버전이면 예전 새로고침으로 한 번. (B) 「🧾 보낸 기록」 묶음마다 [다시 보내기] — 그 묶음에서 접수된 학생에게 같은 결산 알림톡 한 번 더 · 창이 ① 대상 찾기 결과로 지금 수강 중 · 직원 · 제외 명단 · 번호 없음 · 대상 찾기에 없음을 빼고 확인 창에 이유별 인원 · kakao-send resend → yearend_prepare_resend(이미 보냄 검사만 건너뜀 · 그 묶음에서 받은 사람만 · 같은 묶음 하루 한 번 · 밤 · 하루 한도 · 광고어 · 템플릿 그대로) · 보낸 기록 yearend_log.resend_of 「다시 보냄」 · 평소 발송 · 시험은 153 그대로(yearend_prepare → _yearend_prepare_core). 시험 e2e189 · e2e188
- 20261215f (**SQL migration-160** · **함수 kakao-send 다시 배포**) — 결산 1월 신청 문자(광고) 고침. ① 호칭 — 학생 문자 「이름아 · 야」 → 「이름 학습자님」 · 학부모 「이름 학생 학부모님,」 ② 문구 — 원장님 문구가 처음 값(학부모용은 존댓말) · 코치룸 결산 ⚙ 「1월 신청 문자(광고) 문구」 학생 · 학부모 칸(변수 {이름} {날수} {레포트링크} {신청링크} {마감일} {수신거부} · 미리보기 · 처음 문구로) · app_settings yearend.smsTpl · yearend_sms_tpl_set · (광고)로 시작 · 「무료수신거부 {수신거부}」 없으면 저장 막음 · 보낼 때도 규칙에 안 맞으면 처음 값 · 글은 그대로 _yearend_sms_text 하나(화면 YearSum.smsText 같은 규칙) ③ 대상 — 「낸 날 n일 미만」은 결산 알림톡만 · 신청 문자는 그해 낸 숙제만 있으면(레포트 링크 줄 그대로 · 서버는 원래 날수로 막지 않음) ④ 잔액 — 보내기 전 kakao-send balance(솔라피 잔액 + 포인트) × 통수 × 어림 단가(문자 50 · 알림톡 15원 · YE_PRICE) · 모자라면 확인 창 「잔액 부족 — 충전 후 보내기」로 막음 · 못 읽으면 확인 창에 알리고 그대로 · 보낸 뒤 잔액 부족 실패는 「잔액 부족 실패 n통」 · 그 학생만 골라 둠(실패는 보낸 것으로 세지 않아 다시 누르면 그 학생만) · 한 통도 못 보낸 묶음이면 나머지 멈춤 ⑤ 🧾 보낸 기록 — 「다시 보냄」 줄 · 신청 문자 줄은 [다시 보내기] 없음. 시험 e2e190 · e2e185
- 20261215g (SQL 없음 · 함수 배포 없음) — 결산 풀이 흔적 링크 「만들 수 없음」 정식 해결. 앱 공유 토큰은 선생님 로그인으로 「리포트 링크」(GET /api/teacher/classes/:반/students/:학생/report-link) · 레포트 열기 · 레포트 문자를 부를 때만 생김 · 허브 열쇠는 GET 넷뿐 · 앱은 CORS 없음 · 쿠키 lax → 코치룸에서는 못 만듦(앱 코드 읽기만 확인 · 경로 비교 · 앱 요청안은 docs/yearend-share-link.md). 결산 창 ③ 뒤 「🔗 풀이 흔적 링크 없는 n명 — 앱에서 한꺼번에 만들기」: [스크립트 복사] → 원장(관리자 계정)이 marathonstudy.com 콘솔에 붙여 넣기 → 앱의 그 「리포트 링크」 요청만 0.3초에 한 명([앱 반, 앱 학생 번호]만 · 이름 · 번호 없음 · marathonstudy.com 에서만 · 401 이면 멈춤 · 문자 없음) → [링크 다시 읽기](7일 쉬기 무시 · share_fill 로 반 명단에서 채움). 시험 e2e188
- 20261216a (**SQL migration-161** · 함수 배포 없음) — 결산 ① 대상 찾기 결과 저장. yearend_scan(해마다 한 줄 · 앱 반마다 명단 · 직원만 · yearend_scan_get · put) · 결산 창을 열면 저장된 결과로 바로(반 정보 now · jan · take 는 오늘 날짜로 다시 계산) · 「① 대상 찾기 — 12/16 14:03 결과(저장된 것)」 · [① 새로 세기] = 반 목록만 다시 받고 이름 · 날짜 · 인원이 바뀐 반 · 새 반만 명단 다시(못 읽은 반은 저장된 명단) · [처음부터 전부] = 모두 다시 · 161 전이면 예전처럼(저장 없이). 보내기 직전(결산 보내기 · 다시 보내기) freshCheck — 앱 반 목록 + 이번 달 · 다음 달(1월) 반 명단을 다시 읽어 「지금 수강 중」을 새로 붙이고 보낸 기록(yearend_lookup)도 다시 → 빠진 학생은 확인 창 「방금 다시 확인해서 n명은 뺐어요」 · 반 목록을 못 읽으면 저장된 결과로는 보내지 않음(이 창에서 1시간 안에 센 결과면 그대로) · 10분 안에 다시 보내면 반 명단은 건너뛰고 보낸 기록만 · 서버 「이미 보냄」 검사는 그대로. 시험 e2e191
- 20261216b (SQL · 함수 배포 없음) — 코치룸 「문자 보내기」 학생용 · 학부모용 문구 따로. 받는 사람이 「둘 다」(한 학생 창은 학생 + 학부모 체크)면 「학생 · 학부모 문구 따로 쓰기」 → 「학생에게」 · 「학부모에게」 두 칸(학부모 칸이 비면 지금처럼 한 문구) · 미리보기 학생용 · 학부모용 한 건씩 · 시험 발송 한 통씩 · 보낼 때 sms-send 를 학생 줄 · 학부모 줄로 두 번(같은 함수 · 같은 검사 · 결과 한 모양) · 칸 버튼은 마지막으로 쓴 칸에 · 카톡 알림톡 · 바뀐 내용 알림 · {밀린날짜} 글은 따로 쓰기 막음 · 창을 열면 꺼짐. {러닝노트주소} 안내 — 「개인 링크가 아니라 공용 첫 화면 주소 · 개인 링크는 #{링크}」. 시험 e2e192 · 크기 시험 e2e51 · 86 · 87 · 89(12/9부터 실패)는 화면 문제가 아니라 시험이 admin/style.css 줄 끝(CRLF)에 따라 달라지던 것 — 시험만 고침
- 20261216c (**SQL migration-162** · 함수 배포 없음) — 러닝노트 끝난(종강 · 보관) 현강 반 「완주 기록」. 지금 듣는 반(현강 · 온라인)이 하나도 없고 보관한 현강 반만 있는 학생은 그 반이 실제로 진행된 기간만 — 기간 = 첫 수업일 ~ 종강일(없으면 마지막 수업 주의 끝 = 마지막 수업일 + 6일 · 마지막 수업일은 그 반 공개 레포트 · 수업일 바꾼 주 · 수업 요약 · 영상 · 자료 주 · 휴강 주 빼고) · 홈 「이번 주」 칸 대신 「○○반 완주 기록 (10/15~11/11)」 기간 요약(과제 · 정시 · 영상 · 정답률) · 학생 카드 「🏁 완주 기록 · 기간」 · 낸 날 · 배지(연속 · 마라톤 N일째 없음) · 달력 · 기록 · 분석 · 배지는 그 기간 기록만(앱 기록 자르기 · 화면의 「오늘」은 기간 다음 날) · 기간 밖 날짜는 빈칸(✕ · 아직 안 온 날 · 달리는 중 · 구간 · n일 연속 · 이번 주 공부한 지문 · 이번 주 진행 중 없음) · 풀이 흔적 이름은 반 이름. 학생 · 학부모 링크 · 코치룸 미리보기 같음 · 지금 진행 중인 반(온라인 포함) · 결산(?y=) 화면은 그대로 · 162 전이면 예전 그대로. assets/ended-class.js · 시험 e2e193 · 휴대폰 test_ended1216
- 20261219l (**SQL migration-181**(180 다음) · 함수 배포 없음 · 앱 변경 없음) — 「📊 정밀 분석」 실제 화면 확인 후 고침. ① hub_deep 500(57014 statement timeout · 약 3.1초): 원인 — 화면을 열 때 모든 학생의 1년 기록을 처음부터 다시 셈(_deep_peer 의 6시간 저장 전 첫 계산)이 손님 시간 한도를 넘어 취소 → 저장도 함께 취소되어 매번 처음부터 · 사진 · 장면도 같은 함수에 묶여 함께 실패. 181: deep_peer_refresh(해) — 모든 학생 숫자를 미리 세어 deep_peer 에 저장 · 서버 예약 deep-peer(6시간마다 17분 UTC) · 파일 실행 때 바로 한 번 채움 · _deep_peer · hub_deep_peer(코드, 해) 는 저장된 표 읽기만(계산 없음 · 표가 없으면 { ok:false, why:'wait' }) · hub_deep_photos(코드, 해) 사진 목록 · 장면(그 학생 몫만) · hub_deep 은 예전 화면용으로 둘을 합쳐 읽기만 · king_weeks (kind, lesson_day) 인덱스 · _deep_bench() 실제 서버 처리 시간(ms만 · 학생 정보 없음 · 서버만) — 181 확인 표 끝 줄들. 화면은 사진 · 위치를 따로 부르고(각 8초) 실패한 칸만 「… 지금 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.」 · 나머지는 그대로. ② 처방 제목 · 행동 영역마다(가이드북 8장 영역별 접근 · 7장 문학 표 · 약점 챌린지 갈래 설명): 인문예술 「나만의 말로 바꿔 읽기부터」 · 사회문화 「원칙 · 예외와 이론 · 실제를 나눠 읽기부터」 · 과학기술 「과정마다 목적 확인부터」 · 현대소설 「장면과 심리로」 · 고전소설 「인물 관계로」 · 현대시가 「상황 → 반응으로」 · 고전시가 「대주제부터 잡고」 — 행동 3개 중 첫째 = 그 영역 고유 방법 · 나머지 = 지문 장악 · 어휘 · 3단 오답정리 중 그 영역에 맞는 것 · 8주 일정은 머리가 겹치지 않게 고름. ③ 어휘 한 값: 어휘 테스트 = 가장 흔한 문항 수(30)인 것만(평일 과제 안 짧은 어휘 칸은 안 섞음) · 전체 스탯 「어휘」 = 최근 석 달 평균 맞힌 개수 ÷ 문항 수 · 어휘 그래프 제목 · 숫자도 처음 석 달 평균 → 최근 석 달 평균으로 같은 값. ④ 영역 비교 기준 하나: 최근 석 달 지문 3개 이상인 영역만(영역 지도 카드 · 레이더 · 처방 「N개 영역 중」 같은 수) · 모자란 영역은 지도 설명에 「○○는 최근 석 달 지문이 3개 미만이라 비교에서 뺐습니다」. 시험 e2e205.
- 20261219m (**SQL migration-182**(181 다음) · **함수 app-sync · king-pick · sub-view · app-report 다시 배포** · 앱 변경 필요(아래 ④)) — 「📊 정밀 분석」 2차. ① 12월 전원 연결: 앱 연결이 빈 학생은 반의 앱 반 명단(이름 · 번호)으로 채움(app_roster_link · 하루 한 번 app-sync 예약 + 코치룸에서 앱 반 명단을 열 때) — 이름이 한 명이고 번호가 다르지 않거나 번호가 맞는 한 명이면 연결, 번호가 다르거나 같은 이름이 여럿이면 연결하지 않고 「앱 연결 필요」 목록에 「연결 확인 필요」(후보 앱 학생번호 · 골라서 연결) · 이 학생은 번호 찾기 예약에서 건너뜀 · 다음 달 반도 앱 반 번호만 있으면 같은 길로. ② 사진 선명하게: 원인 — 순간 포착 · 크게 보기가 미리보기(긴 변 600px)를 늘려 보여 줌 → 크게 보기 · 순간 포착은 정리한 사진(sub-scan 보관함 · 긴 변 2000px · 사진마다 한 번 · 코치룸 브라우저 admin/deep-scan.js + assets/scan.js: 종이 찾기 · 반듯하게 · 그림자 지우기 · 하얀 바탕 · 글씨 진하게 · 색 펜 · 형광펜 유지 · 이상하면 원본) · 없으면 앱 원본 · 확대 · 이동, 갤러리는 미리보기 그대로, 서명 주소는 보이는 사진만 10분. 흐림 수치(0~100 · 12 미만 = 초점 나감)는 순간 포착에서 빼고 갤러리 맨 뒤로. 하루 200장까지(설정 deep_photo_cfg.scan_day). ③ 사진 종류: 앱 제출 화면에 사진 칸이 하나뿐(종류 없음) → king-pick { action: "sort" }(예약 deep-sort · 10분마다 · 같은 AI 키 · claude-haiku-5-5 · 도구 강제 · 네 값만 text · wrong · both · etc · 사진마다 한 번 · 하루 1,500장 · 한 장 약 0.0002달러) · 아직 안 나눈 사진 · 기타는 갤러리에 넣지 않음. ④ 질문과 쌤 답변 · 성장 일기: 앱이 학생 메시지 · 잘한 점 · 발전하고 싶은 점을 공유 리포트(23119f0e · 2026-10-15)와 러닝노트용 길(/api/hub/student-records · c92c215b · 2026-11-11 · 허용 목록)에서 빼서 지금은 비어 있음(앱 DB 에는 그대로) — 앱 쪽 최소 수정(server/hubBatch.ts 의 제출 칸 · select 에 message · selfPraise · improvement · teacherFeedback 추가, server/hubRead.ts 허용 목록에 studentMessage · selfPraise · improvement · teacherFeedback 추가)만 되면 러닝노트는 바로 채움. 학부모 링크는 서버(hub_app_record)가 처음부터 거름: 학생이 「부모님께도 보여 주기」를 체크하지 않은 메시지 원문은 빼고 질문 번호 요약(qn · 「3번 질문」 「2·4번 질문」 · 날짜 · 점수 · 쪽수 제외 · 없으면 「학생 질문」)만 · 코치룸이 숨긴 성장 일기 카드(deep_marks hide)는 두 링크 모두에서 뺌(과제 상세 카드의 학생 메시지 말풍선도 같은 규칙). app-report(저장본이 없을 때 실시간 길)는 학생 글(msg · sp · im)을 내보내지 않음. 성장 일기: 「그때의 다짐 → 지금의 나」(같은 주제 낱말 묶음 · AI 없음 · 비용 0) · 「1년 동안 가장 많이 쓴 말」 5개 · 「매일의 한 줄」(초록 잘한 점 · 보라 발전) · 5개 미만이면 숨김 · 코치룸 학생 목록 줄 [성장 일기]에서 카드 숨기기 · 보이기(admin/deep-diary.js). ⑤ 순간 포착 4장면(🔍 지문 장악 · 📝 오답정리 · 💬 질문(가장 긴 쌤 답변의 날) · ✍️ 다짐(가장 길고 구체적인 한 줄)) · 서로 다른 날 · 되도록 다른 영역. 시험 e2e206(100 · SQL 182 두 번 · 연결 채우기 · 종류 판별 · 보정 · 거름 · 체크 · 숨기기 · 화면) · e2e205 · 화면 사진 deepshot2.mjs.
- 20261219n (**SQL migration-183**(182 다음) · **함수 sub-view 다시 배포**(2차의 app-sync · king-pick · sub-view · app-report 배포와 함께) · 앱 변경 없음) — 「📊 정밀 분석」 3차. ① 세 칸 같은 틀: 필기 · 주고받은 기록 · 성장 일기 — 위는 달마다 골라 흐르는 띠(기억에 남는 필기 = 달마다 지문 장악 1 · 오답정리 1(빼곡함 순) / 기억에 남는 질문 = 달마다 쌤 답변이 가장 긴 날 2 / 기억에 남는 한 줄 = 달마다 잘한 점 · 발전하고 싶은 점을 둘 다 쓴 가장 긴 날 2), 아래는 「전체」(달 탭 · 한 달 8 · 6 · 6개 + 「n월 … 더 보기」 · 안쪽 스크롤 없음). 흐름은 마우스를 올리면 멈추고, 내리거나 · 화면 밖으로 나가거나 · 창이 바뀌거나 · 6초 가만있으면 다시 흐름(움직임 줄이기 = 흐르지 않음). 학생 화면만 연보라 안내(🔒) · 글마다 「부모님께 내 글도 보이기」 스위치 · 「내가 쓴 글 모두 부모님께도 보여 주기」(hub_deep_share_many · 지금 있는 글에만) · 띠 카드의 「🔒 나만 보기 / 👀 부모님도 봄」 표시. 말풍선 이름 = 학생 이름 · 「마라톤쌤」. ② 순간 포착 사진 장면 = 빼곡함(보정본에서 격자 40칸 · 색 펜 · 형광펜 1 · 연필 0.8 · 인쇄 글자 0.35 · 가장자리 2% 뺌 → 0 ~ 100 · sub_files.dense · scan_put 이 함께 저장) 높은 순. 초점 나간 사진은 그대로 뺌. ③ 새 칸 — 풀이 시간(권장 독서 12분 · 문학 7분 = app_settings deep_time_cfg · 섞인 과제는 문항 수 비율로 나눔 · 1분 미만 · 60분 초과 뺌 · 10지문 미만이면 숨김) · 공부 시간대(그날 첫 제출 시각 8묶음 · 정답률 · 가장 많은 때 강조 · 크게 낮은 때 빨강 · 정시 제출과 크게 떨어진 달) · 관리 기록(쌤 피드백 수 · 오답정리 · 필기 점수 「상위 n% · N명 중 n위」 — deep_peer 에 wa · tc 미리 셈 · 영상 퀴즈는 맞았는지 값이 없어 뺌). ④ 수강 중(_deep_active: 학생 · 반 보관 안 함 · 반 끝나는 날 안 지남 · 반 이름에 「n월」이 있으면 이번 달 또는 다음 달) → 「● 수강 중」. 아니면 숫자 · 기간을 마지막 제출일까지로 멈추고 처방 문구 「다시 시작하면 이 처방부터」. ⑤ 새로운 소식(숫자 카드 바로 아래 · 기본 펼침 · 접기): 마감된 지난주(월 ~ 일) — 이 주의 발견 한 줄(처음 기록 → 올해 최고 → 약점 회복 → 연속 → 습관 변화 → 큰 숫자 · 지난 4주 문장 다시 안 씀 · 내려간 것은 말하지 않음) · 숫자 6칸(지난주보다 · 풀이 시간은 권장 안에 들어올 때만 초록) · 🏅 우수자 띠 · 그 주 주고받은 글 · 필기 · 성장 일기. ?w=2026-W51 로 그 주. 미수강이면 점선 · 흐린 견본 · 「🔒 미수강 중이라 …」(권유 문구 없음). ⑥ 「다음 8주 처방」 → 「약점 보강 솔루션」(큰 글자 · 처방 제목을 이은 문장) · 화면에 「8주」 없음(할 일 · 목표 · 주차별 일정) · 처방은 deep_rx 에 저장해 8주(56일) 동안 고정 → 제목의 「다음 공략 지점」도 고정(최강점은 열 때마다 새로). 「1년 평균」 → 「전체 평균」 · 「1년」은 수강 기간(첫 달 · n개월 · 1년). ⑦ 조사 메모 docs/deep-next.md(학생 글이 안 오는 까닭 = 앱 hubBatch · hubRead · 초개인화 · 가르치며 배우기 · 매주 알림톡 순서 · 사진 양). 시험 e2e205 · e2e206 고침 · e2e207 새로.
- 20261220a (**SQL migration-186**(185 다음) · **함수 app-sync · sub-view 다시 배포(--no-verify-jwt)** · 캐시 20261220a) — 정밀 분석 4차 · 1년 치 필기 사진. 원인: 사진(sub_files)은 사진 목록(app_records.subs)에서만 생겼는데 그 목록은 왕 후보용 「최근 120일」뿐이고, 학생 기준 주소로 받은 기록에는 쓸 수 있는 사진 주소가 없어 「있던 목록 그대로」 → 공유 코드로 받은 12/13 뒤로 멈춤. 고침: ① 받을 때마다(학생 기준 주소 · 공유 코드) 올해 과제의 사진을 기간 제한 없이 sub_files 에 더함(sub_files_add · 같은 주소 건너뜀 · 지우지 않음) · 실행 기록 photo 칸에 사진 칸 셈(과제 수 · 사진 칸 · 주소 없음 · 다른 곳 주소 · 사진 아님 — 숫자만) ② 1년 치 — 사진이 들어 있는 반 공유 리포트(지금 반 · 지난 반 student_share_hist · 앱 반 명단 app_roster_share 토큰)를 반(달)마다 하나씩: 옛 기록 받기 다음 · 5분마다 30번까지 · 요청 사이 0.3초 · photo_due / photo_share_save / photo_share_seen · 받은 반은 다시 안 물음 · 실패한 반만 10분 → 6시간 쉬고 다시 · 앱에 없는 리포트는 그만 · 진행 중인 반(최근 45일)은 하루 한 번 다시(새 사진 매일) ③ 미리보기(sub-view) — 10분마다 10장 → 70초 안에서 10장씩 8번까지(한 장마다 0.15초 쉼) ④ 종류 나누기 — 최근 사진부터 그대로 · 하루 한도는 올해 밀린 사진이 있는 동안 5,000장(deep_photo_cfg.sort_boost) · 다 끝나면 sort_boost 를 저절로 지워 원래 1,500장 · 186 을 다시 실행해도 다시 켜지지 않음 ⑤ 지금 수강 중(183 기준) 학생 전원 「사진 목록 다시 받을 차례」(photo_rush · settings photo_redo_186 · 두 번 실행해도 그대로) ⑥ 질문과 쌤 답변 「모든 날 n일」 = 날짜 수(전엔 과제 수). 확인 표 11줄(숫자만 · 토큰 · 주소 없음). 순서: SQL 186 → 함수 app-sync · sub-view 배포 → push. 시험 e2e208(새) · e2e206 · e2e207 · e2e184 · e2e156 · e2e203.
- 20261222a (**SQL migration-187**(186 다음) · **함수 app-sync · sub-view · king-pick 다시 배포(--no-verify-jwt)** · 캐시 20261222a) — 정밀 분석 5차 · 1년 치 필기 사진 빠짐없이. 원인: ① 앱 student-records 는 과제마다 files 를 보내는데 러닝노트가 버렸음 — 기록 저장(pick)은 사진 주소를 안 넣고, 사진 목록(subs)은 최근 120일 · 과제당 8장, 옛 기록 달별 받기는 files 를 sub_files 로 안 넘김, 합칠 때 정지 반 과제는 빠짐 ② 미리보기 예약이 서버 함수에서 원본(수 MB)을 풀다 WORKER_RESOURCE_LIMIT 로 매번 강제 종료 · 끊긴 사진이 줄 맨 앞을 막음. 고침: ① 사진 목록 — 학생 기준 주소로 학생 × 달(1월 → 이번 달 · 같은 달 학생 10명씩 한 번에 · 옛 기록 다음 · 분당 28회 한도 같이) · photo_user_month(달마다 진행 · 앱이 보낸 사진 수) · 받은 달은 다시 안 받음(지난달 · 이번 달만 하루 한 번) · 실패한 달만 10분 → 6시간 · 사진 주소는 sub_files 에만 · 과제당 30장 · 정지 반 과제도 · 옛 기록 받기도 사진 더함 · 공유 토큰 길은 앱 번호 없는 학생만(보조) ② 미리보기 — 앱 /api/hub/thumb(600px · x-hub-key)를 받아 저장(서버에서 원본을 풀지 않음) · sub_thumb_take(꺼내기 전에 시도 수 + 15분 가져감) · sub_thumb_put(이유: gone · too_big · format 그만 / busy · off · 열쇠는 시도 수 돌려놓고 나중에 · off · 열쇠면 10분 전체 쉼 / timeout 등은 6번까지) · 예약 1분마다 2번 · 회차마다 저녁 6시 ~ 자정 3장 · 새벽 28장 · 낮 20장(앱 분당 60 · 저녁 15 안) · 계산 0.9초 · 45초 안 ③ 빼곡함 — 미리보기를 저장할 때 작은 사진으로(dense_t · assets/scan.js 와 같은 셈) · 순간 포착 · 사진 점수는 보정본 값(dense)이 있으면 그것 · 갤러리 600 → 3000장 ④ 종류 나누기 — 밀린 사진이 있는 동안 하루 20,000장(sort_boost · 다 끝나면 저절로 1,500) · king-pick 6장씩 함께 · 최근 사진부터 ⑤ 경보 — 몰아 받는 중인 학생(사진 목록 · 옛 기록 다시 받기)은 「자동 복구 실패 · 밀림」 · 「갱신 늦음」 셈에서 뺌(_bulk_ids · app_sync_due_peek · app_sync_late) ⑥ 코치룸 「오늘」 과제 기준 줄에 「필기 사진 목록 n% · 미리보기 n% · 분류 n%」(직원만 · 숫자만 · 다 100% 면 안 보임) ⑦ 수강 중 학생 전원 「사진 목록 다시 받을 차례」(photo_redo_187 · 두 번 실행해도 그대로) · 서버에서 못 푼 예전 실패 사진은 처음 한 번 다시 기다림으로. 확인 표 17줄(숫자만). 순서: SQL 187 → 함수 app-sync · sub-view · king-pick 배포 → push. 앱 스위치 HUB_THUMB_ENABLED 를 켜야 미리보기가 만들어짐(꺼져 있으면 off → 10분씩 쉼). 시험 e2e209(새) · e2e208 · e2e126 · e2e206 · e2e207 · e2e205 · e2e163 · e2e166 · e2e197 · e2e184 · e2e203 · e2e156.
- 20261222b (SQL · 함수 변경 없음 · 캐시 20261222b) — 정밀 분석 6차 「스스로 쓴 기록 분석」 칸(시안 analysis-proto-v3 · 관리 기록 다음 · 약점 보강 솔루션 바로 위 · 학생 · 학부모 링크 둘 다). 재료는 레포트가 이미 받는 과제 기록(옛 기록 포함)의 칭찬하고픈 점(sp) · 발전하고 싶은 점(im) · 영역별 결과(parts) · 제출일만 — 코치룸에서 숨긴 글은 서버가 이미 뺌 · 학생 메시지(msg)는 쓰지 않음. 계산(assets/deep.js selfStats · 순수 함수): sp 또는 im 이 있는 글 20개 미만이면 한 줄(「지금 n번」) · 첫 ~ 마지막 제출 달 6개월 이상 4구간 / 3 ~ 5개월 2구간 / 더 짧으면 표 대신 안내 · im 주제 7개(시간 · 어휘 · 표현 외우기 · 내용 이해 · 요약 · 근거 · 감으로 풀기 · 집중 · 방심 · 고전 해석 · 읽은 부분 또 읽기 — 한 글 여러 주제 모두 셈 · 모든 구간 0이면 줄 뺌 · 칸 색 진하기 = %) · 극복한 약점(앞쪽 절반 3번 이상 · 마지막 구간 비중이 앞쪽의 1/3 이하 · 고전 해석 → 고전시가 · 고전소설, 어휘 → 어휘 테스트 오답도 줄어야 · 쓴 적 없는 분야 중 앞쪽 오답 5개 이상 → 뒤쪽 1/3 이하 1개 · 최대 4개) · 큰 숫자(a 둘 다 쓴 과제 / 전체 · b 마지막 구간 1위 주제 30% 이상 + 정답률 95% 이상이면 「정확도가 아니라 속도」 + 풀이 시간 칸이 계산되는 학생은 실제 평균 · c 뒤쪽 30문항 이상 분야 중 오답률 1위 · im 에 2번 이하면 「스스로 느끼지 못한 약점」 · d 마지막 구간 같은 sp + im 조합 40% 이상 + 글 길이 변화) · 해결책 3개(b · c · d 순서 · 없으면 꾸준함 유지 문구 · 학생이 im 에 직접 적은 「~하기」 해법 마디를 원문 그대로 달만 붙여 인용 · 분야 처방은 RX 사전 먼저). 계산이 실패해도 다른 칸은 그대로. 시안과 다른 점: 「실제 점수」 → 「실제 정답 기록」(화면 금지 말) · 오답 비교는 「상반기 → 하반기」 대신 실제 앞쪽 · 뒤쪽 달 범위와 문항 수 · 「1년」은 수강 기간 말(11개월 등). 시험 e2e210(새 · 가짜 학생 3명 + 2개월치 · 390 · 1200 화면) · e2e205 · e2e206 · e2e207 · e2e208.
- 20261222c (**SQL migration-188**(187 다음) · 함수 배포 없음 · 캐시 20261222c) — 정밀 분석 7차 · 휴대폰 정리 + 비교 인원 표시(시안 analysis-proto-v5). A 휴대폰(720px 이하에서만 · PC 는 칩 · 버튼 · 안내를 CSS 로 숨기고 접힘 규칙도 휴대폰 CSS 에만 — 칸 높이 그대로): 목차 칩(sticky · 위쪽 막대 바로 아래 · 없는 칸은 빼기 · 누르면 부드럽게 이동 · 지금 칸 보라 · 칩 줄 가운데로 · 맨 위면 처음으로) · 접기(이번 주 소식 640 · 순간 포착 520 · 필기 갤러리 560 · 쌤과 주고받은 기록 600 · 성장 일기 560 · 1년 기록 620 · 분석 칸 각 620 · 솔루션 1100 · 실제 높이가 + 220 보다 작으면 안 접음 · 그려진 뒤 0.4초 · 늦은 사진 · 달력 뒤 2.2초에 한 번 더 · 「접기 ▴」는 그 칸 맨 위로 · 칸 안 필터를 눌러도 접힘 유지) · 영역 카드 옆으로 넘기기(84% · 한 장씩 · 안내 문장 · 누르면 달별 상세 그대로) · 덜 빽빽하게(칸 안 상자 테두리 없앰 · 위아래 34px · 제목 21px · 큰 숫자 25px · 설명 13.5px). B 인원: migration-188 deep_peer_refresh — 앱 기록이 있는 보관 안 된 학생은 제출일 0이어도 비교 명단에(= 올해 함께한 학생) · 오답정리 · 필기는 5번 이상 받고 제출일 있는 학생만 · 올해 한 번 바로 계산 · 확인 표 8줄. deep.js rankTxt 하나로 순위 글(제출일 · 연속은 상위 10% 안이면 「1,029명 중 n위」 · 밖이면 「상위 n%」 / 오답정리 · 필기는 언제나 「상위 n%」 + 「…받은 학생 기준」) · 칸 이름 「함께 달린 학생 속의 위치」 · 맨 아래 「올해 n명이 국어 마라톤을 함께 달렸습니다」(+ 쌤 피드백 줄 · 0이면 뺌 · 비교 기록 없으면 칸 없음) · 솔루션 루틴 근거에도 10% 안이면 순위. 시험 e2e211(새 · SQL 188 · 인원 5가지 · 크롬 390 / 1200) · e2e210 · e2e205 · e2e206 · e2e207(관리 기록 「n명 중」 → 「받은 학생 기준」으로 고침) · e2e208.
- 20261222d (**SQL migration-189**(188 다음) · **함수 king-send 다시 배포** · 캐시 20261222d) — 주간 우수자 자동화 마무리 + 정밀 분석 보완. A 관리자 목록 문자: king_send_cfg.admin_phones(원장만 코치룸 ⚙ 자동 발송 설정에서 넣고 뺌 · 형식 검사 · 5개까지 · 값은 저장소에 없음) · king_sends 받는 사람 admin + 받는 사람 열쇠 rkey(번호 뒤 4자리 · 그 주 번호마다 한 번 · king_send_claim_to / done_to) · 월 12:00 발송 단계 끝에 번호마다 LMS 1통(「[마라톤국어 · 이번 주 우수자 M/D~M/D]」 · 반 이름 순 「[반] · 상 · 이름 · 학생 번호」 · 없으면 「학생 번호 없음 · 학부모 …」 · 기프티콘 꺼짐 · 미설정이면 끝 줄 「미발송 — 위 번호로 직접 보내 주세요」 · 켜짐이면 줄마다 「완료(쿠폰 …뒤4자리)」 / 「실패 — 직접 보내 주세요」 · 보류 반은 「보류: [반]」) · 축하 문자 자동이 꺼져도 승인된 수상자가 있으면 보냄. B 월요일 10:00(KST) 자동 승인: king_auto_report + 예약 king-auto(월 01:00 UTC) — 그 주 open 줄만 후보 순서대로(1순위 → 예비 · 같은 주 다른 상 · 반에 없음 · 보관 건너뜀 · 다 막히면 none) · picked_by 「자동」 · auto · 승인 · 바꾸기 · 이번 주 없음 · 보류 줄 그대로. 카드는 코치룸 브라우저 canvas(Pretendard 글꼴 · 🏆 그림 글자 · 앱 사진 조각 · JPG 200KB 맞춤)로만 만들어지고 서버(Edge Function)는 같은 모양을 만들 수 없어(글꼴 · 그림 글자 · 계산 한도) → 자동 승인 줄은 직원이 코치룸을 열면 그 브라우저가 대신 카드를 만들어 저장, 그 전에 발송되면 카드 없이 글 + 외부용 이유(LMS). 보고서 안내 「월요일 10시까지 손대지 않으면 1순위로 자동 승인」. D deep.js 스스로 쓴 기록: 이어진 분야(어휘 · 고전) 뒤쪽 절반 오답 0(30문항 이상)이면 요즘도 써도 극복 「요즘도 「외우기」를 다짐하지만, 오답은 n개 → 0개」(남은 과제에서 뺌) · 「직접 적은 해법」 인용은 방법 말(횟수 · 순서 · 표시 · 비교 · 요약 · 번갈아 · 먼저 · 문단 · 근거 등)이 있는 문장만 · 없으면 인용 없이. migration-178 의 잡기는 on conflict do nothing 으로(189 뒤 다시 실행해도 됨). 시험 e2e212(새) · e2e204 · e2e203 · e2e210(해법 인용 기대값 고침) · e2e211.
- 20261222e (**SQL migration-190**(189 다음) · **함수 king-send 다시 배포 · 새 함수 king-gift 배포**(--no-verify-jwt · 직원 로그인으로만) · 캐시 20261222e) — 🎁 기프티콘 보관함(기본 방법). 비공개 저장소 king-gifts(원본 orig/ · 문자용 JPG mms/) · 표 king_gifts(번호 G-0001 부터 바뀌지 않음 · 상품 · 유효기간 · 바코드 뒤 4자리만 · 상태 대기 · 보내는 중 · 발송됨 · 발송 실패 · 기간 임박 · 기간 만료 · 사용 중지 · 받은 줄 · 학생 · 보낸 시각 · 받은 번호 뒤 4자리 · 실패 이유 · 올린 사람 · 메모) · 같은 뒤 4자리 + 상품 + 유효기간은 「이미 있음」. 코치룸 admin/gifts.js(온라인 탭 보고서 아래 · 직원 누구나): 여러 장 · 폴더째 끌어다 놓기 → 파일 이름 순서 → 문자용 JPG 200KB 이하(긴 변 유지 → 화질 0.92~0.62 → 그래도 크면 0.9배씩) 미리보기 → 올리기 → king-gift 「read」(Claude haiku 가 상품명 · 유효기간 · 뒤 4자리) → 확인 · 고침 → king_gift_add · 표(번호 · 상품 · 유효기간 · 상태 · 받은 학생 · 보낸 날) · 보기(서명 주소 2분) · 사용 중지 / 되살리기(king_gift_hold) · 다시 보내기(king-gift 「resend」 · 같은 학생에게 한 번만) · 메모. king-send: king_send_cfg.gift_mode box(기본) / giftishow(예전 길 그대로) · box 면 수상자마다 king_gift_take(대기 중 유효기간 가장 짧은 것 · 오늘 + 14일 이후 · 먼저 잡기) → 학생 번호로 MMS(문구 「[마라톤국어] ○○ 학생, 이번 주 오답정리왕 축하 상품입니다. 매장에서 바코드를 보여 주세요. 유효기간 ~yyyy.mm.dd」) → 성공 발송됨 · 실패 이유 남기고 다시 대기 · 학생 번호 없음은 안 보냄 · 관리자 목록 새 형식(줄마다 「· 기프티콘 G-0002 발송」 · 「· 기프티콘 미발송 — 직접 보내 주세요」 · 「· 기프티콘 실패(이유) — 직접 보내 주세요」 · 끝 줄 「보관함 대기 n장」) · 알림(대기 < 다음 주 필요(관리 반 × 2) 또는 기간 임박 → 관리자 번호로 「[마라톤국어 알림] 기프티콘 대기 n장(필요 n장) · 기간 임박 n장 — 보관함 채워 주세요」 · 같은 내용 하루 한 번 · 기프티콘 자동이 켜져 있을 때만) · 예약 king-gift-daily(매일 00:00 UTC = 09:00 KST · king_gift_refresh 임박 · 만료 · 1시간 넘게 멈춘 보내는 중 → 발송 실패 확인 필요 + king-send 「daily」). 수상자 줄에 「🎁 기프티콘 ✓ G-0002」. 남은 기프티콘 14장은 Supabase CLI 가 이 터미널에서 막혀 코치룸 보관함에 폴더째 끌어다 놓아 넣음. 시험 e2e213(새) · e2e212(관리자 목록 새 형식) · e2e204 · e2e203.
- 20261222f (**SQL migration-191**(190 다음) · **함수 king-pick · king-send 다시 배포 · 새 함수 king-card 배포**(--no-verify-jwt · 로그인 없이 코드만) · 캐시 20261222f) — 주간 우수자 8차 · 사진 판정 기준 + 판정 예시 사진 + 짧은 카드 링크. ① AI 판정(king-pick PROMPT3 · 도구 report 에 photos 칸) — 사진마다 지문 장악 · 오답정리 · 빈 페이지 · 형태만 확인 · 해당 없음 + 코드 규칙(인쇄된 문제 → 오답정리 · 손글씨 없음/조금 → 빈 페이지 · 답 없음 → 형태만 확인) · 그 종류 사진이 없으면 그 상 0점 · best 는 그 종류 사진. ② 판정 예시 — 비공개 저장소 king-ref · 표 king_refs(직원 RPC king_ref_list · add · kind · del · 함수용 king_ref_pick 종류마다 2장 · stamp) · 함수 안 10분 캐시 · 「아래는 지문 장악 예시 / 오답정리 예시」 이름표 · 마지막 예시에 프롬프트 캐시 · 예시가 바뀌면(stamp) 그 주 판정을 다시 봄 · 예시가 없으면 글 기준만. 코치룸 admin/refs.js 「🧭 판정 예시 사진」(기프티콘 보관함 아래 · 끌어다 놓기 · 긴 변 768px JPG · 종류 고르기 · 바꾸기 · 지우기 두 번 누름 · 원장 [이번 주 다시 판정]). ③ 선정 — 1순위(초안)는 그 상 종류 사진 확인된(yes) · 내용 읽힌 학생만 · 확인된 학생 → 아직 안 본 학생 → 나머지 순 · 잉크도 상마다 그 종류 사진만 · 후보 conf(yes · shape · blank · no · unseen) · fids(선정 사진 2장) · 판단 방식 blank 추가 · king_weeks.conf(학생마다 두 상 확인 여부 · 승인된 줄에도 남김) · king_auto_report 는 conf yes + content 만 · 코치룸 ⚠ 경고 · 조교 안내 한 줄. ④ 짧은 링크 — 표 king_links(code 8자리 · 14일 · 7일 넘게 남으면 다시 씀) · king_link_make · king_link_get(만료 · 수상자 바뀜 → null) · 함수 king-card(새 서명 주소 · no-store · noindex) · 페이지 c/index.html(카드 → 선정된 과제 사진 화면 폭 가득 · 만료 안내) · king-send 학생 「고화질 카드 ▶」 · 학부모 「수상 카드 ▶」 · 11시 [테스트] 모두 짧은 링크(191 전이면 예전 서명 링크 · 카드 없으면 링크 없이 LMS). ⑤ 카드 새 디자인(CARD_V 2) — 맨 위 「🏆 12월 3주 · 지문장악왕 · 이름」 · 선정 사진 칸 980×1330(약 63% · contain · 2장 나란히) · 아래 작은 글씨 기준 문장 · 외부용 이유 · 1080×1920 · 문자용 JPG 195KB 이하 · king_weeks.card_v · king_card_set2 · 이번 주 예전 판 카드는 코치룸을 열면 다시(다시 승인 없음). 정밀 분석 분류(SORT_PROMPT)는 그대로. 시험 e2e214(92) · e2e203(214) · e2e204 · e2e206 · e2e209 · e2e212 · e2e213.
- 20261222g (**SQL migration-192**(191 다음) · **함수 king-send 다시 배포** · 캐시 20261222g) — 주간 우수자 8차 보충. A 11시 [테스트]: king_send_cfg.admin_phones 전체(비면 원장 시험 번호 · testTargets)에 수상자 1명당 1통 · 제목 「[테스트]」 · testText = 「[테스트] [반] · 상 · 학생명」 + 「— 학생에게 갈 문자 —」 studentText + 「— 학부모에게 갈 문자 —」 parentText(본 링크 그대로) + 「선정된 과제 사진 보기 ▶ 짧은 링크」(테스트 링크 · 24시간 · king_link_test) · 카드 있으면 MMS 첨부 · 기록은 수상자마다 target test(성공한 번호 뒤 4자리) · 「테스트가 나가야 본발송」 그대로(그 반 [테스트] 성공 한 줄 이상). 192: king_links.kind(main · test) · king_link_make 는 본 링크만 다시 씀 · king_link_test(24시간 · 12시간 넘게 남으면 같은 링크 · 함수만). B /c/ 카드 페이지: 카드 · 사진 누르면 전체 화면(role dialog · 두 손가락 확대 1~5배 · 두 번 눌러 2.5배 · 확대 중 끌기 · 옆으로 넘기기 · ‹ › · ← → · Esc · ✕ · 닫으면 초점 돌아감) · [카드 저장하기](그림 받아 marathon-card.png 내려받기 · 안 되면 저장소 &download= 주소) · 맨 아래 작은 글씨(기준 안내 문장 · 「스토리에 공유해 보세요! @marathonstudy」 · 열리는 날) · noindex · noarchive · noimageindex. 시험 e2e215(47) · e2e204 · e2e212 · e2e213 · e2e214.
- 20261227a (**SQL migration-226** · 함수 배포 없음 · 캐시 20261227a) 문자 칸 {부르는이름} — 성 빼기(3글자 → 앞 1글자 · 4글자 → 앞 2글자 · 그 밖 그대로 · 공백 · 영문 그대로) + 받침 있으면 「아」 없으면 「야」(정우야 · 정욱아) · 학생 칸 「부르는 이름」(없으면 226 이 글자 칸을 만듦 · key call_name)이 있으면 그 값 + 아/야 · 화면 sms.js callWord = 서버 public.call_word(sms_prepare 바이트 세기 앞 한 줄) · 칸 버튼(문자 · 문구) · 학부모에게 가면 「학생에게만 쓰는 말투」 경고 · 미리보기 「부르는 이름 n명 모두 보기」
- 20261227b (SQL 없음 · 함수 배포 없음 · 캐시 20261227b) 정밀 분석 — 주말에 방금 끝난 주가 안 보이던 문제: 「⏳ 이번 주 집계 중」 띠가 토 · 일에 다음 주로 넘어가던 것 → 한 주 기준 하나(AppWeek.weekNow · 월 ~ 일 · 월요일 0시 새 주)로 띠 · 「✅ 지난주 확정」 카드 · 홈 「이번 주」 · 사례 · 코치룸 미리보기가 같이 씀 · 토 · 일 띠는 그 주(월 ~ 금) 칸 그대로 + 「주말 어휘 테스트까지 모아 월요일에 확정돼요」
- 20261227c (**SQL migration-227** · 함수 배포 없음 · 캐시 20261227c) 반 이름은 고르기만 — 학생 추가 · 수정의 「반」은 고르기만(classes 표에 있고 보관 안 된 반 · 현강 / 온라인 묶음 · 「+ 새 반 만들기」 · 손으로 적는 칸 없앰) · 엑셀 · CSV 넣기는 「반」이 있는 반과 정확히 같지 않으면 그 줄을 넣지 않고 「없는 반: ○○ → 비슷한 반: △△?」 [이 반으로 바꾸기](새 반을 만들지 않음) · 새 반은 「반 관리 → 새 반 만들기」에서만(현강은 요일 · 시작/끝 시각 · 개강일 · 종강일 필수 · 「오늘」 현강 반 만들기도 같은 창) · 서버 227: 화면에서 학생을 저장할 때 없는 반 · 보관된 반이면 거절(반을 안 바꾼 저장 · 서버 함수가 넣는 학생은 그대로) · 화면에서 classes 바로 넣기 닫음 · class_create 현강 필수 칸 · 「오늘」 맨 위 「⚠ 설정이 빈 반 n개」 [설정하기](class-unset.js)
- 20261227d (**SQL migration-228** · 함수 배포 없음 · 캐시 20261227d) 학생 증명사진 — 학생 명단 [증명사진 한꺼번에 올리기](파일 이름 = 이름 · 같은 이름은 이름_반 / 이름_학교 → 자동 짝짓기 · 못 찾음 · 여럿 · 겹침은 직접 고르기 · 동의 체크 · 400px 로 줄여 저장) · 이름 옆 작은 사진은 어디서든 누르면 가운데 크게(이름 · 반 · 학교 · X · 두 손가락 확대 · 사진 없으면 안 열림) · 우수자 · 반 배정 줄에도 작은 사진 · 운영진 과제 현황 문자 끝 「미제출 n명 사진 명단 보기」 → 코치룸 #miss= 사진 카드(전화 · 문자 · 상담 메모 = 일반 상담 기록) · 명단 표는 직원만 읽기 · 사진은 그대로 직원만 읽는 표(공개 주소 없음) · 228 아래 「걸리는 반 이름 목록」은 확인만
- 20261227e (**SQL migration-229** · **함수 king-send 다시 배포** · 캐시 20261227e) 학부모 번호 — 기본은 첫 번째(보통 어머님)만 · 두 번째(보통 아버님)는 따로: students.parent_title2(지금 학생은 첫 번째 반대 호칭으로 채움) · 레포트 알림톡 · 고침 알림 · 월 우수상 · 온라인 레포트 · 연말 · 주간 우수자 · 웰컴 · 마무리 · 걱정 문자 · 여러 학생 문자 모두 첫 번째 번호로만(서버 함수도) · 두 번째 번호는 학생 한 명 화면 [아버님 번호 보기] → 「아버님께 보내기」 직접 고를 때만(sms_prepare 도 한 학생일 때만) · 학생 창 · 엑셀 「학부모 1(기본 연락)」「학부모 2(필요할 때만)」 + 호칭 고르기 · 앱 짝짓기 · 수신 거부 확인은 그대로(연락 안 감)
- 20261227f (**SQL migration-230** · **함수 king-send 다시 배포** · 캐시 20261227f) 학생 이름이 나오는 직원 화면에 사진 동그라미(일반 28px · 좁은 칸 20px · 누르면 크게 · 이름 표시 한 곳 Profile.nameHtml) · 목록용 작은 사진(64px)을 화면에 보이는 것만 불러오기 · 있는 사진은 코치룸이 조금씩 작은 사진으로 만들어 둠 · 직원 문자(과제 현황 · 필기 알림(운영진) · 주간 우수자 목록) 끝에 「사진 명단 보기」(제목 붙은 사진 카드) · 증명사진 한꺼번에 올리기 끌어다 놓기
- 20261227g (**SQL migration-231** · 배포할 함수 없음 · 캐시 20261227g) 📋 이번 주 알림장 — 러닝노트(학생 · 학부모 링크) 홈 맨 위에 이번 주 받은 자료(필수 과제 · 선택 과제 · 정규 교재 · 표지) · 요일별 스케줄(앱 기록으로 ✓ / 아직) · 공지 · 문의처 · 코치룸 더보기 → 「📋 이번 주 알림장」 편집(여러 반 한 번에 · PDF 첫 쪽 표지 · 꼬리표 꼭 · 앱에서 채우기 · 미리보기 · 공개 · 지난 알림장) · 인쇄본(반 공용 A4 한 장 · QR · PDF 저장) · 12/28 주 초안 세 반(공개 안 함)
- 20261227h (**SQL migration-232** · 배포할 함수 없음 · 표 구조 그대로 · 캐시 20261227h) 알림장 고치기 셋 — ① 꼬리표 「🎁 개강 선물」(gift · 받은 자료 아래 따로 묶음 · 사진 · 이름 · 사용법 · 장미색 점선 · 러닝노트 · 미리보기 · 인쇄본) ② 「다음 수업」을 보고 있는 주 안 첫 수업으로(없으면 그 주 다음) ③ 반 고르기 — 현강 반만 · 자동으로 첫 반 고르지 않음 · 그 주 알림장(초안)이 있는 반만 먼저 체크 · 없으면 「반을 골라 주세요」
- 20261227i (**SQL migration-233** · week_notes 에 contact 칼럼 하나 · 배포할 함수 없음 · 캐시 20261227i) 알림장 2차 — 자료를 📚 수업(정규 교재) · ✏️ 과제(필수 → 선택) · 🎁 기타(gift · 모르는 꼬리표도) 세 묶음으로(러닝노트 · 미리보기 · 인쇄본) · 「개강 선물」 → 「기타」 · 자료 20개까지 · 📂 보관함에서 꺼내기(week_note_library · 직원만) · ⏮ 지난주 그대로 불러오기 · 알림장마다 문의처 칸(전화 누르면 걸림 · 현강 반 기본값) · 처음 열 때 초안 있는 가장 가까운 주 · 주 바꿀 때마다 그 주 초안 반 다시 체크 · 공지의 https:// 주소는 링크(새 창 · 인쇄본은 글자)
- 20261227j (SQL 없음 · 함수 배포 없음 · 캐시 20261227j) 알림장 — 요일별 스케줄이 비어 있으면(줄이 없거나 날짜만 있고 내용이 모두 빈 줄뿐이면) 「요일별 스케줄」 칸을 제목까지 숨김(러닝노트 · 코치룸 미리보기 · 인쇄본)
- 20261227k (SQL: migration-234-class-files-upgrade.sql → move-week-notes-1228.sql · 함수 배포 없음 · 캐시 20261227k) 배부 자료 업그레이드 — 알림장 대체. ① 작성 「배부 자료 · 과제 파일」: 꼬리표 넷(📚 수업 · ★ 필수 · ☆ 선택 · 🎁 기타 · 예전 배부 자료는 기타) · 자료마다 이름 · 설명 · 쪽수 · 표지(PDF 첫 장 · 사진으로 바꾸기) · [+ 실물 자료 더하기] · [📂 보관함에서 꺼내기] · [⏮ 지난주 그대로 불러오기] · 반 문의처 칸(classes.contact · 현강 네 반 기본값) · [🖨️ 배부용 인쇄](반 공용 1장 QR=수업 영상 · 학생별 1장씩 러닝노트 QR · A4 한 장 자동 맞춤 · 넘치면 경고). 학생 화면(레포트 · 홈 「📦 이번 수업 배부 자료」 · 지난 주 · 반 공지): 📚 수업 → ✏️ 과제 → 🎁 기타 묶음 · 표지 크게 · 파일 열기 · 레포트 맨 아래 그 반 문의처. 홈 「이번 주 알림장」 칸 · 더보기 알림장 메뉴는 숨김(코드 · 데이터 그대로). 옮기기 SQL 은 app.upd_quiet 로 「레포트 업데이트 문자」 기록을 남기지 않음 (assets/handout.js · handout.css · qr.js · admin/handout-admin.js)
- 20261227l (SQL: migration-235-online-to-hyeongang.sql · 함수 배포 없음 · 캐시 20261227l) 온라인 → 현강 반영(더하기만). 현강 과제 탭: 「기간별 기록」에 그 기간 정답률 칸 · 맨 아래 🗂️ 이번 달 활동 한눈에(요약) · 🌱 나의 성장(지난 달과 비교) · 학부모 링크 💬 선생님 피드백. 현강 내 정보 탭: 🏅 우수 수행(우수 오답정리 · 지문 장악 · 우수 질문 · 내 수상 기록). 코치룸 학생 카드 🏅 우수 수행 관리 — 현강 학생도. 235 = 우수 수행 사진 예전 길(hub_best_file)을 현강 반 학생에게도. 탭 수 · 발송 · 비교 규칙은 그대로(원장 결정이 필요한 B · 맞지 않는 C 는 .local/온라인_현강_반영표.md)
- 20261227m (SQL: migration-236-hyeongang-kings-alimtalk.sql · 235 다음 · 현강 축하 문자 · 기프티콘을 켜기 전에만 함수 king-send 다시 배포 · 캐시 20261227m) 현강 반영 2차(원장 결정). 🎯 영역별 정답률 = 지난 앱 반까지 문항 단위 누적(TOP 3 도) · 주간 우수자 — 현강 정규반도 AI 보고서 → 검수 → 발표 · 도전하기 · 현강 축하 문자 · 기프티콘 스위치(기본 꺼짐 · 원장 번호 시험 1통) · 반 카드 👑 후보 칸 내림 · 학생 카드 상위 N% — 현강도 온라인과 한 집단(10% 안 「n명 중 n위」) · 3 발송 「보내는 방법」 문자(기본) / 알림톡(템플릿 승인 표시 뒤) · 개강 전 날짜 「✕ 미제출」 고침(hub_start_on · 날짜별 과제 · 기간별 기록 · 달력 · 레포트 과제 칸)
- 20261228a (SQL: migration-237-dday-classes-on.sql · 236 다음 · 캐시 20261228a) 수업 영상 썸네일 — 이모지 빼기(note-tidy)가 숨기던 썸네일 · ▶ 다시 보이게(영상 카드 · 그림 칸은 건너뜀) · 재생 칸 아래 [크게 보기](유튜브로 보던 시점부터 ?t=초) · [닫기] · D-day 문자 받는 사람 = 「보낼 반」만 고르기(기본 0개 · 새 반 저절로 안 켜짐 · [현강 반만 고르기] · 반마다 받을 n명) · 237 이 들어가면 한 번 일시정지 · 배부 자료 「PDF 학생에게 공개」 켜기/끄기(꺼진 파일은 서버에서 막음) · 카드 [PDF 받기 ↓] / 「실물로만 배부」
- 20261228b (SQL: migration-238-pdf-always-open.sql · 237 다음 · 캐시 20261228b) 배부 자료 — 올린 파일은 무조건 학생 · 학부모가 받기(코치룸 「PDF 학생에게 공개」 칸 없앰 · pdf_open 늘 true · 받기 관문 = 파일 있으면 받기) · 안 주려면 파일 없이 실물로만 · 레포트 학생 정보 = 맨 위 한 줄(학교 · 학년 · 이름 · 제목 아래 · 출결 위 · 코치룸 미리보기도)
- 20261228c (SQL: migration-239-hyeongang-group.sql · 238 다음 · 함수 hg-text 새로 배포 · 캐시 20261228c) 현강 묶음 — 현강 4반(목동 PGA · 여의도 공날 · 반포 송림 · 대전 온율)을 「회차」로 묶어 어느 반에서 올리거나 고치거나 지워도 4반 모두 반영(배부 자료 · 수업 영상 · 수업 내용 · 확정한 회차 요약 · 확정한 복습 노트 · 복습테스트 설정) · 자료마다 [이 반만 바꾸기] / [다시 공통으로](이 반 전용 파일은 보관함에 보관) · 「목동 PGA에서 올림 · 4반 공통」 한 줄 · 휴강이면 그 반만 회차가 한 주 밀림 · 관리자에게만 「⚠ 이 반 자료가 아닐 수 있어요」(다른 반 학원 · 지역 이름 · 요일 시각 · 날짜를 이름 · 설명 · PDF 앞 3쪽에서) + [공통 맞음] · 반 관리 창에서 묶음 넣고 빼기 · 첫 수업일 · 알아볼 이름 · 학생 · 학부모 화면은 그대로 · 반 × 자료 정리표 check-239-hg-table.sql
- 20261228d (SQL: migration-240-hg-notice.sql · 239 다음) — 현강 묶음에 반 공지도: 어느 반에서 쓰거나 고치거나 지워도 묶음의 모든 반 그 회차 주(대전은 그 반 수업 주) · 기본 공통 · 「목동 PGA에서 씀 · 4반 공통」 · [이 반만 바꾸기] · [다시 공통으로](이 반 글 보관) · 새로 쓸 때 「4반 공통 / 이 반만」 · 휴강이면 그 반 공지도 한 주 밀림 · 공지 제목 · 본문 관리자 경고(「확인 필요」에 합산) · 지금 공지는 같은 제목 · 본문이면 공통, 다르면 각 반 「이 반만」 · 학생 화면 그대로 · check-239-hg-table.sql 에 📢 공지 줄
- 20261228e (SQL: migration-241-real-attach.sql · 240 다음) — 배부 자료 「파일 없음 · 실물」 카드에 [📎 파일 붙이기](카드에 끌어다 놓아도 됨 · 꼬리표 · 이름 · 설명 · 쪽수 · 순서 · 표지 그대로 · 같은 id 로 새 줄 넣고 옛 줄 지움) · 파일 카드에 [파일 빼기](실물로 · 파일은 보관함에) · 현강 공통 자료면 묶음 반 모두 · 표지 칸에 그림 → 표지 · 파일 카드 표지 칸에 PDF → 첫 장으로 표지만 · 끄는 동안 「여기에 놓기」 안내 · 카드 위에 놓아도 새 자료 줄 안 생김
- 20261228f (SQL: migration-242-hg-task-start.sql · 241 다음) — 현강 묶음 경고: 「그 회차 수업 날짜」 검사를 빼고 「과제 시작일」 검사로 — 반마다 과제 시작일(기본: 수업 다음 날 · 토 · 일 수업이면 다음 월요일 · 반 관리에서 요일 바꿈 · 휴강이면 같이 밀림) · 자료 이름 · 설명 · PDF 앞 3쪽 · 공지 제목 · 본문의 과제 기간(M/D ~ M/D · M.D ~ M.D · M월 D일 ~) 시작일이 그 반과 다르면 그 반에만 「⚠ 과제 시작일이 이 반과 달라요 — 12/28(월) 시작 · 이 반은 12/29(화)부터」(처음 올린 반도) · 날짜 하나만 있으면 경고 없음 · 알아볼 이름 · 요일+시각 검사는 그대로 · 실행하면 [공통 맞음] 한 것도 과제 시작일이 다르면 다시 경고
- 20261228g — 배부 자료 파일 이름 자동 꼬리표 순서: ① 「선택과제 · 선택 과제」 → ☆ 선택 과제 ② 「과제」가 들어 있으면 → ★ 필수 과제(과제집 등) ③ 「교재」 → 📚 수업 ④ 그 밖 → 🎁 기타 · 올린 뒤 안내 · 올리기 칸 안내도 같은 규칙 (DB 변경 없음)
- 20261228h (SQL: migration-243-file-swap.sql · 242 다음) — 배부 자료 카드: 카드 어디든(표지 칸 포함) 자료 파일을 놓으면 그 카드의 파일 바꾸기(실물이면 붙이기 · 꼬리표 · 이름 · 설명 · 쪽수 · 순서 · 사진 표지 그대로 · 옛 파일은 보관함) · 4반 공통 카드는 [4반 모두 이 파일로] [이 반만 이 파일로] [취소] · 그림을 놓으면 표지만 · PDF 를 놓아 표지만 바꾸기는 없앰([사진으로 바꾸기] 버튼에서만) · 파일 카드에 [파일 바꾸기] · 표시를 쉬운 말로(「🔗 4반 공통 — 여기서 바꾸면 4반 모두 바뀝니다」 [이 반만 따로 쓰기] · 「✂ 대전 온율만 따로 — …」 [다시 4반 공통으로] · 누가 언제는 작게 회색) · 반 공지 · 수업 영상도 같은 말
- 20261228i — 러닝노트: 선택 과제 안내 「필수는 아니지만 수행하는 것을 추천해요!」(학생 · 학부모 · 코치룸 미리보기 · 인쇄본) · 홈 순서 이름 카드 → 이번 주 → 📦 배부 자료(접힌 한 줄 · 펼침은 이 기기에서 기억 · 새 회차는 NEW 만) → 바로가기 · 위쪽 탭 줄 지금 여기 표시를 보이는 화면에서 한 곳(markTabs)으로 · 보라 채움 + ▼ · 새 소식 표시(레포트 NEW · 과제 오늘 n · 영상·필기 점) · 앱 홈 상자 탭 줄 sticky · 390px 한 줄 · 주간 레포트 맛보기 한 줄(별 · 출결 · 한마디 도착) · 필기 없으면 학생은 버튼만 · 학부모는 칸 숨김
- 20261228j — 러닝노트 휴대폰: 아래 탭 줄 진한 보라 바(선 아이콘 + 글자 · 지금 탭 흰 알약 · 나머지 연보라 · 높이 60px · 홈 막대 여백 · 여섯 개 이상 옆으로 밀기 · 지금 탭 자동으로 보이게) · 새 소식 한 곳(NewMarks — 반 공지 · 주간 레포트 · 과제 오늘 n(학생만) · 수업 영상 · 배부 자료 · 모의고사) → 탭 배지 · 홈 바로가기 칸 NEW + 보라 테두리(현강 공지 포함) · 배부 자료 접힌 줄 NEW · 열어 보면 그것만 사라짐(이 기기) · 처음 한 번 안내 말풍선(휴대폰 아래 탭만 · 누르거나 탭을 누르면 다시 안 나옴 · 8초 · 최대 2번)
- 20261228k (**SQL migration-244**(243 다음) · **새 함수 note-comment 배포(--no-verify-jwt)** · 캐시 20261228k) — 개강 기준일 한 곳(hub_open · 묶음 첫 수업일 · 학생 시작일 중 늦은 날): 첫 수업 레포트는 과제 기간 · 지난주 과제 표 · 원형 · 누적 추이 대신 「첫 수업 레포트예요 · 과제는 12/28(월)부터 시작해요」 · 홈 「이번 주」 ◀ · 달력 · 과제 탭도 개강 전 주로 안 감 · 수업 영상 큰 카드(날짜 → 큰 영상 → 요약 → 키워드 · 폭 가득 16:9 · 가운데 보라 재생 · 이어 보기 · 다 봤어요 · NEW) · 학생별 코멘트(반 공통 코멘트는 레포트에서 뺌 · 예전 발행분은 화면에서만 숨김 · ① 작성 [이 반 코멘트 초안 만들기] → 학생마다 고쳐 [확정] · 이름은 「{이름}」 자리표 → 화면이 진짜 이름 · 월 상한 400회) · 홈 필기 칸 「오늘 올려 주세요」(수업 날 · 학생만)
- 20261228l (DB 변경 없음 · 캐시 20261228l) — 코치룸 「오늘」 우수자 보고서를 현강 · 온라인 탭에 맞춰 나눔: [현강] 탭은 현강 반 카드만 · [온라인] 탭은 온라인 반만 · 머리 숫자(반 · 승인 필요 · 우수자 도전)도 그 탭 반만 · 대상 반이 없으면 한 줄 · 공통(지금 만들기 · AI 비용 · PDF 재판정 · 자동 발송 설정)은 두 탭 모두 · 탭 옆 🏆 n 은 그 탭 반의 승인 필요 수 (화면만 · 서버 · 판정 · 승인 데이터 · 자동 발송 스위치 그대로)
- 20261228m (**SQL migration-245**(244 다음) · 캐시 20261228m) — 앱 새 학생 반 넣기 중복 막기: 반 배정에서 반을 누르면 같은 번호 학생이 있을 때 먼저 「이미 있는 ○○(반 · 등록일)과 같은 학생인가요?」(같은 학생이면 새로 만들지 않고 새 앱 연결 · 예전 연결은 기록 · 반이 다르면 옮길지 한 번 더) · 서버도 같은 규칙(reason dup) · 앱 반 명단 자동 연결은 같은 번호 학생이 하나면 「앱 연결 확인 필요 · 새 앱 계정 · 같은 번호」[이 학생에 연결] 한 번 · 중복 학생 합치기: 학생 명단 [중복 의심 n쌍] · 이름 옆 「중복 의심」(같은 반 · 학생 번호 같음 · 자동으로 안 합침) · [합치기](앱 연결 · 학년 · 학교 · 시작일 · 레포트 입력값 · 복습테스트 · 필기 사진 · 상담 기록 옮김 · 옮긴 쪽은 보관 · 옮긴 쪽 링크도 남길 학생으로) · 누가 · 언제 · [합치기 취소] 30일
- 20261228n (**SQL migration-246**(245 다음) · 캐시 20261228n) — 현강 묶음 넣기 · 바꾸기 단순하게 · 겹침 막기: 넣기는 항상 추가(영상 칸 · 자료 칸 위 「4반 공통 / 이 반만」 하나 · 기본 공통) · 바꾸기는 카드가 정함(영상 카드 [바꾸기] 새 유튜브 링크 · 자료 [파일 바꾸기]는 공통 카드면 4반 모두 · 「바꾸기 / 어디에」 선택창 없앰) · 같은 회차 같은 영상(영상 ID) · 같은 이름+꼬리표 자료 · 같은 제목+본문 공지면 「이미 있어요 (목동 PGA에서 12/27 올림)」 [취소] [그래도 넣기](여러 파일은 겹치는 것만 묻기 · 「이 반만」은 그 반 안에서만) · 서버도 같은 회차 같은 영상은 막음 · 지난주 그대로 불러오기는 이미 있는 자료 건너뜀(「n개는 이미 있어서 건너뜀」 · 「목동 PGA에서 이미 불러왔어요」)
- 20261228o (**SQL migration-247**(긴급 · 246 다음) → **migration-248** · 캐시 20261228o) — 복습테스트 시험지 QR 하나 → 「내 점수 입력하기」(/me/score/ · 현강 묶음 ?g= 공통 하나 · 묶음 밖 반 ?c= · 반 → 가린 이름 → 휴대폰 번호 뒤 4자리 → 맞은 개수 · 이 기기에 점수 열쇠만 기억 · 10분 5번 틀림 잠금 · 오늘 · 어제 수업 켜진 시험만 · 빼기 · 결석 안 보임 · 같은 제출 표) · 코치룸 복습테스트 [시험지 QR 받기](PNG · 인쇄 · 다시 만들기 · 이름 전체 보이기) · 예전 공용 입구는 닫힌 그대로 · migration-247: 복습테스트 alt_of 오류 고침 · 묶음 공통 자료 빈틈 채우기
- 20261228p (**SQL migration-249**(248 다음) · **함수 review-test 다시 배포** · 캐시 20261228p) — 복습테스트 입력 칸을 번호 동그라미로(러닝노트 · 시험지 QR 같은 부품 review-card.js · 그 주 문항 수만큼 · 틀린 번호만 누름 · 다 맞았어요 · 틀린 번호도 저장 · QR 사진 선택) · 코치룸 시험 설정 줄(이번 주 문항 수 · 이름 · 이미 낸 반은 안 바뀜) · 현강 묶음 4반 공통 / 이 반만(묶음 열쇠 hg_key · 순서로 잇기 · 이 반만 따로 · 다시 4반 공통으로 · 상태 표시) · 한 반만 이름 달라도 시험이 안 붙음
- 20261229a (**SQL migration-250b**(249 다음) · 함수 배포 없음 · 캐시 20261229a) — D-day 문자 「내 문장」 반마다 과제집 날짜 밀기(classes.dday_shift · 대전 온율 +1 · 내 문장 날짜 = 오늘 − n일 · 없으면 명언) · 미리보기 · 보낸 기록을 문장이 같은 반끼리 묶어 보임 · 받는 사람 반 줄에 「과제집 +n일」 고르기
- 20261229b — 러닝노트 · 레포트 과제 칸을 앱 달력 기준으로: 앱 달력 강 번호 0 날(쉬는 날)은 칸 · ✕ · 미제출 · 제출 일수에서 뺌 · 평일 수업 반(대전 월요일)은 과제 기간 = 수업 다음 날 ~ 다음 수업일 · 토 · 일 수업 반은 그대로 (app-week · hub · game) · 학생 레포트 알림톡 #{수업일} · #{코드} (migration-251 · kakao-send)
- 20261229c — 과제 탭 「날짜별 제출」 월 달력 · 과제 탭 「오늘 n」 · 홈 「오늘 낼 과제」도 앱 달력 기준(강 번호 0 날 ✕ 없음) · 온라인 반 화면(완주 · 온라인 이번 주 · 온라인만 듣는 학생 홈)은 쉬는 날 규칙 없이 예전 셈 그대로
- 20261229d — 쉬는 날 규칙 구조 바꿈: 기본 꺼짐 · 켜고 끄기는 AppWeek.restClass 한 곳(평일 수업 현강 반의 현강 화면에서만 켬) · 화면마다 끄던 noRest 걷어 냄 · 정밀 분석 · 연말 결산 연속 제출도 같은 기준 · 온라인 · 같이 듣는 학생 온라인 화면 · 토 · 일 수업 반 · 코치룸은 8f7d6f2 이전 셈 그대로
- 20261229e — 평일 수업 현강 반(대전) 요일 규칙: 스위치 켜진 반은 토요일도 과제일 · 수업 전날(일)만 주말 · 수업일(강 번호 0) 쉬는 날 · 월 달력 6칸 · 코치룸은 학생마다 그 학생 현강 반 기준(AppWeek.bind) · 서버 note-remind · achieve · migration-253(연속 · 낸 날 · 4주 정시 · 상위 N%) 같은 조건 · 토 · 일 수업 반 · 온라인은 예전 그대로
- 20261229f — 과제 달력 월 ~ 일 7칸(현강 · 온라인 · 보이는 모양만): 새 공용 부품 assets/day-cell.js(DayCell — 머리글 · 한 달 앞뒤 빈칸 · 기간 칸 놓기 · 과제 없는 날 칸 「수업」+출결 · 「어휘」(냈으면 ✓) · 빈칸) 하나를 러닝노트 월 달력 · 진행 중 칸 · 홈 「이번 주」 · 온라인 완주 달력 · 레포트 「지난주 과제」 표 · 퀘스트 · 정밀 분석 띠 · 연말 결산 달력 · 월간 배지 달력 · 앱 홈 요약 띠 · 코치룸 학생 기간 표 · 반 한눈에 표가 같이 씀. 무엇이 과제일인지와 모든 숫자(제출 일수 · 미제출 · 연속 · 점수 · 배지 …)는 그대로(AppWeek · OnlineRun 셈 손대지 않음 · migration 없음). 「수업」 칸은 과제일이 아닌 날(주말 · 강 번호 0 · 기록 없음)에만 — 수업일에 강 번호가 있는 반은 과제 칸 그대로. 평일 수업 현강 반 홈 「이번 주」 칸은 AppWeek 기준(토요일 과제일 · 월요일 수업). 시험 e2e286(dbfc01b 와 칸 밖 글자 · 숫자 같음). 같이 고침(20261229e 보완): 규칙 스위치가 켜지는 조건을 서버 note-remind 와 같게 — 앱 달력이 최근 수업 요일을 강 번호 0 으로 줄 때만(AppWeek.fits · under 한 곳 · 러닝노트 syncRest · 코치룸 반 단위는 그 반 학생 과반) · 수업일에도 강 번호가 있는 평일 수업 반은 예전(b70e64e) 셈 그대로 · achieve vendor/app-week.js 다시 복사(배포 필요).
- 20261229g — 7칸 주말 칸을 앱 달력 따라(A안 · DayCell.off · ordOf · 표시만): 앱 달력 강 번호 있는 주말 = 흰 칸 「어휘」(냈으면 「어휘 ✓」 · 정시 / 늦게 구분 없음 · ✕ 없음) · 강 번호 0 · 달력에 없는 날(공휴일 · 앱 기록 없는 학생 주말) = 회색 「복습」(✓ · ✕ 없음) · 수업일 「수업」 그대로 · 범례 · 툴팁 · LEGEND 「주중 복습」 문장 바꿈 · AppWeek · OnlineRun 셈 그대로 · 시험 e2e286(7f08ff0 과 칸 밖 숫자 같음).
- 20261229h — 앱 반이 둘(국어 마라톤 + 문법 특강)인 현강 학생의 셈 반 규칙 한 곳(assets/app-cls.js AppCls.view · SQL migration-254 _mh_cnt · achieve vendor 복사본): 반 이름에 「특강」이 있는 반은 과제 셈(● △ ✕ · 제출 일수 · 미제출 · 연속 · 우수자 · 배지)에서 뺌 · 반 하나 · 온라인 학생은 기록 그대로(같은 객체) · app-sync 가 반마다 달력(cals)도 저장(합친 달력 · 원본 그대로 · 특강 기록 보관) · 옛 기록은 합친 달력에서 특강 강 번호 칸을 뺌(강 번호 1001 = 둘째 반 1강이 날짜 합치기에서 이긴 것) · 「이번 주 문법 영상 · 열어 봄 n/m · 마감」 한 줄(과제 탭 · 홈 · 레포트 · 셈 안 함) · 차시별 진도 「1일 1지문」 · 「문법」 나눔(이번 주 마감 위 · 지난 · 다음 차시 접기 · 문법은 영상만) · 수업일 「수업 · 어휘(✓ 토 · 일 어느 날)」 · 「진행 중 · 다음 수업 M/D(요일)까지」 · 「이 수업 과제 · M/D(요일) 수업까지」 · 앱 달력 밖 날은 빈칸 · 현강 화면 · 코치룸 현강 반에 구간 · 환급 글 없음(온라인 화면 · 환급 셈 그대로) · 시험 e2e287.
- 20261229i — ① 「다음 수업까지 문법 영상」 줄 · 차시별 진도 「이번 수업」 묶음의 기간 = 마감 기간(AppWeek.dueSpan — 지난 수업일 다음 날 ~ 다음 수업일 · 진행 중 카드와 같은 다음 수업 · 달력 주 월 ~ 일이 아님 · 월요일 수업 반의 월요일 마감도 들어옴 · 반마다 따로 막지 않음 · AppCls.spIn) · 레포트는 그 레포트 수업일 기준 · 홈은 가장 최근 수업일 ② 학생용 주간 레포트 알림톡 — 3 발송 반 카드 「받는 사람 [학부모](기본) [학생] [둘 다]」 · 학생 = 학생 번호 · 학생 링크(#{코드} 학생 본인) · 학생 건너뜀 까닭(학생 번호 없음 · 학부모와 같은 번호 · 학생 링크 없음 · 이미 보냄) 표시 · 학생 시험 발송(내 시험 번호로만 · migration-255 kakao_prepare_student_test · 설정 학생용 템플릿 [시험 발송]) · 보냄 표시(sent)는 학부모 알림톡만 · 학생은 kakao_log target student ③ 셈 반 규칙(AppCls.view(data, online) = SQL _mh_cnt_s)을 도전 과제(_ch_days) · 주간 노트(week_note_view) · 달성 목표(achieve · ach_take onl) · 수업 전 과제 현황 · 루틴 우수자(note-remind · _hws_students · award_due) · 코치룸 「오늘」 · 알림장 [앱에서 채우기]까지 — 가벼운 기록(lite · app-sync · app-report)에 반 정보 · 반별 달력(120일)을 같이 실음(AppCls.keep) · 온라인 반 학생은 기록 그대로(254 의 루틴 % · 주간 우수자도) · migration-256 · 시험 e2e288(문법 영상 기간 · 셈 반) · e2e289(학생 알림톡 · 가짜 솔라피).
- 20261229j — 도전 과제(달성 목표) 「📚 과제 제출」 = 1일 1지문만 — 주말 어휘 제출은 셈에서 뺌(현강 · 온라인 모두 · 어휘는 의무 아님 · 문법 특강은 지금처럼 안 셈) · 규칙 한 곳 AppCls.hw(그 강 번호 칸이 모두 주말인 과제 · 주말 = AppWeek.isWeekend — 평일 수업 현강 반은 수업 전날만 · 대전 토요일 과제는 셈) · achieve 「과제 제출」 줄만 씀 · 「낸 날」 · 7칸 「어휘 ✓」 · 정시 연속 · 주말 복습 · 구간 환급 · 축하금 · 루틴 % · 주간 노트 · 노트 알림 그대로 · SQL 은 바뀌지 않음(그 수는 achieve 함수만 셈) · 이미 받은 달성(ach_done)은 그대로(새 달성만 새 셈) · 함수 achieve 다시 배포 · 시험 e2e290 · e2e258 · e2e276 지금 화면에 맞춤.
- 20261229k — 「다음 수업까지 문법 영상」 줄을 칸 모양으로(학생 · 학부모 · 코치룸 미리보기 — hub.js 한 곳): 강의마다 칸 하나 「n강」(AppCls.spIn items · 칸 수 = 그 마감 기간 안 마감 강의 수 · 고정 아님 · 7열 · 많으면 다음 줄) · 안 열어 봄 빈칸(회색 테두리) · 다 열어 봄 ✓ 연한 초록(7칸 제출 칸 색) · 일부만 n/m 작게 · 마감 하루 전(지난 것 포함)인데 다 안 열어 봄 주황 테두리 · 칸을 누르면 그 강 제목 · 마감 · 열어 봄 한 줄(앱 링크 없음) · 칸 크기 · 모서리 · 글자는 「이번 주」 7칸(.ocx__b)과 같음 · 줄 제목 · 열어 봄 n/m · 마감일 · 안내 글 그대로 · 제목에 마감일이 없는 강의는 빠짐(예전 그대로) · 0개면 줄 숨김 · 앱 미연결 현강 학생은 「앱 연결 후 보여요」(홈 · 과제 탭) · 숫자 · 셈 그대로 · 온라인 화면 그대로 · 시험 e2e291.
- 20261229l — 새 현강 반 「전국 줌 라이브」(화 22:00 ~ 24:00 · migration-257) · 반마다 과제 요일(classes.hw_dows · 규칙 한 곳 AppWeek.ruleOf · SQL _cls_hw_rule · 비면 예전 그대로 · 반 관리 → 수업 설정 「과제 요일」) · 화요일 수업 반은 토요일 과제일 아님 · 7칸 수업일 겸 과제일 「수업 ✓」 · 끝 시각 24:00(자정 · 입력 칸 00:00) · 필기 알림 시간창 초 비교 · 디데이 「현강 반만 고르기」 반 정보로 · 시험 e2e292
- 20261229m — 필기 사진 수업 날짜 = 그 반 가장 최근 수업일(처음 값 · 서버 반 수업일 규칙 한 곳 _cls_lesson_days · migration-258) · 수업 없는 날 고르면 「이 날은 수업이 없어요」 + 가까운 수업일로 바꾸기 · 올리기 · 트리거도 그 반 수업일만(미래 막음 · uploaded_on · 경로 그대로) · 이미 잘못 들어간 필기 옮김(줌 반 12/30 → 12/29 · 다음 날 올린 필기 → 3일 안 지난 수업일 · photo_redate_log) · 수업 영상 줌 녹화 공유 링크(_vid_url_ok · 러닝노트 새 창) · 시험 e2e293
- 20261229n — 첫 주 셈 시작일 · 첫 과제일 규칙 한 곳(반 이름 안 봄 · 학생 시작일 · 첫 수업일 · 반 과제 요일 — SQL _cls_hw_day · _cnt_start = AppWeek.hwDayOf · countFrom · migration-259) — 첫 수업일이 수업일 겸 과제일인 반(화요일 밤 줌 수업 · 월 ~ 금 과제)은 그날 세지 않고 다음 날부터 · 「첫 수업 레포트 · 과제는 X부터」 = 반 과제 요일로 계산(현강 묶음 「과제 시작 요일」은 자료 경고에만) · 러닝노트 7칸 · 달력 시작 주 그 앞 날 「시작 전」 회색 칸 · 첫 수업일 「수업」(세지 않음) · 과제 알림 · 주간 노트 · 수업 전 알림 · 루틴 우수자 · 반 한눈에 · 코치룸 오늘 같은 셈 시작일 · 복습테스트 「결석」 기본값 — 반에서 아무도 안 낸 시험(아직 안 본 시험 · 줌 첫 수업처럼) · 출석 · 지각 학생 빼고(출석했는데 안 냈으면 「미응시」) · 안 본 시험 레포트 미응시 줄 · 작성 화면 상태 없음(_rv_held) · 출결을 출석으로 넣으면 그 주 기본값 풂 · 최근 2주 안 본 시험 기본값 풂(기록 review_auto_undo) · 네 현강 반 · 온라인 화면 그대로
- 20261230a — 레포트 발송 반 고르기 — 반을 누르면 보던 주 그대로가 아니라 그 반 수업일로(안 보낸 지난 수업 먼저 · 없으면 가장 최근 수업 · 휴강 · 옮긴 수업 반영 · 주소 cls · week 같이) · ◀ ▶ · 이번 주 · 날짜 칸 · 주차 목록으로 고른 주는 그대로 · 과정(📚)은 회차 고르기 그대로 · 0명 칩 까닭(Store.zeroWhy — 수강 시작 전 「첫 수업 12/28」 누르면 그 수업 · 다 퇴원 「퇴원」 · 종강 「종강」 · 학생 없는 반만 0명) · 2 공개 · 3 발송 빈 화면도 같은 까닭 · 머리 띠 「반 · M/D(요일) 수업」 반 이름 굵게 · 바뀌면 반짝 · 「이번 수업만 바꾸기」로 다른 주 날짜로 옮긴 수업은 원래 주(Store.lessonWeekOf · 「오늘」 칩 · 가장 최근 수업 주 같은 기준) · 현강 묶음 「확인 필요」 [그 반 그 주로] 눌러도 안 옮겨 가던 것(없는 이름 Write → Writer) · 화면만 · DB 바뀜 없음
- 20261230b — 러닝노트 정밀 분석 = 올해 1월 1일 ~ 오늘 · 올해 들은 반 전체(지난 수강생도) — 「끝난 반 완주 기록」으로 열려도 그 반 기간으로 자른 기록 · 「오늘 = 그 반 끝난 다음 날」을 쓰지 않고 자르기 전 기록(appDataYear · 서버 더 안 부름) · 진짜 오늘 · 결산 카드도 같은 길 · 쌓은 문항 · 지문 = 결산 「푼 문제 · 지문」(YearSum.work 한 곳 · 정답률 칸 문항은 독서 · 문학 그대로) · 홈 「끝난 반 완주 기록」 · 새로운 소식 · 전체 속 위치 표(이미 1년 전체) 그대로 · 검수 SQL .local/check-deep-year-1230.sql(읽기만) · 함수 · SQL 없음
- 20261226e (**SQL migration-225** · **함수 sms-send 다시 배포** · 캐시 20261226e) 문자 보내는 번호 고르기 + 일반 문자 밤 발송 — 번호 목록은 app_settings 'sms_senders' 한 곳(원장 계정만 「문자 발송」 → 연결 상태 → 보내는 번호 목록에서 더하기 · 지우기 · 기본 · 번호 값은 저장소에 적지 않음 · 비면 SOLAPI_SENDER 하나) · 「문자 발송」 맨 위에서 고르기(둘 이상일 때) → 보내기 · 시험 발송 · 걱정 · 웰컴 · 완주증 문자도 고른 번호로(sms-send body.from · 목록 또는 SOLAPI_SENDER 에 있을 때만) · 솔라피가 미등록 번호로 거절하면 쉬운 말 + 솔라피 원문 · 밤 9시 ~ 아침 8시 — 광고 문자는 그대로 막음 · 일반 안내 문자는 「지금은 밤 시간입니다. 그래도 보낼까요?」 [보내기] 뒤 body.nightOk 로만(서버도 같은 규칙) · 알림톡 · 자동 발송(예약 · 정기) · 우수자 축하 문자의 밤 규칙은 그대로
- 20261231a — 복습테스트 반마다 「없음」 · 반 첫 수업 기본 시험 끔 · 현강 묶음에 들어간 반 시험도 묶음 공통(migration-260) — 반 관리 [복습테스트 없음](review_names 0개 · 수업일마다 시험 안 생김 · 필기 알림 「복습테스트 기록」 안 붙음 · 오늘 이후 기본 시험은 지우지 않고 「이번 주 빼기」 + 이 반만 · 다시 이름 넣으면 그 줄만 되살림 · 묶음 다른 반이 만들어도 안 생김) · 반 첫 수업 주(_rv_first_week · classes.first_lesson)에 새로 생기는 기본 시험은 끔 · 이 반만(묶음에 번지지 않음 · 「+ 시험 추가」 · 이미 있는 줄 그대로) · 묶음에 반을 넣으면 열쇠 없는 시험을 같은 회차 · 순서 공통 시험에 이음(_hg_fill_rtests · 오늘 이후 · 낸 학생 없음이면 공통 값) · 온라인 반 그대로
- 20261231b — 정밀 분석 쌓은 문항 · 지문 = 결산 — 수강 중이 아니면 숫자를 마지막으로 낸 강의 날까지 세는데 그 뒤에 늦게 낸 과제가 문항 셈에서 빠지던 것(낸 날 · 연속은 같고 문항만 적음) · 문항 · 지문만 진짜 오늘까지(YearSum.work) · 함수 · SQL 없음
- 20261231c — 결산 링크(?y=)를 연 탭에서 정밀 분석 링크가 결산으로 열리던 것 — 주소에 v=deep · v=trial · a= · m= 이 있으면 그 화면이 이김(?y= 와 같이 있어도) · 탭 기억(hubYe)은 다른 보기가 없는 ?y= 링크로만 남고 y= 없는 링크로 들어오면 지움 · 새로고침(#코드)은 결산 그대로 · #코드/deep 같은 다른 보기 주소면 꺼내지 않음 · 결산 링크 단독(카드 · 신청 띠) 그대로
- 20261231d — 코치룸 「왕」 카드 학생 이름 한 곳(kings.js nameHtml) — profile.js 가 있으면 Profile.nameHtml(얼굴 · 내 정보) · 못 불러왔으면 이름 글자만(예전엔 8곳이 Profile 을 바로 불러 profile.js 없이 「Profile is not defined」로 멈춤) · 시험 정리(cache-ok.mjs · 캐시 번호는 날짜와 상관없이 config = 화면 · e2e285 줄 끝 CRLF) · 캐시 20261231d
- 20261231e — 러닝노트 과제 탭 「진행 중 · 다음 수업 ○까지」 카드 — 정시 칸 ● → 「완주」 도장(코랄 · 기울임) · 과제 줄 아래 영상 줄(다 열어 봄 = 초록 「완주」 · 못 봄 – · 오늘 아직 「오늘」 · 영상 없는 날 · 수업 · 주말 · 시작 전 빈칸) · 아래 한 줄 「이번 주 과제 n/n일 · 영상 n/n일 완주」 — 숫자는 AppWeek.compute 그대로(hwDone/hwDays · lecDone/lecDays) · 표시 글자일 뿐 완주 판정 · 환급 · 우수자와 연결 없음 · 온라인 화면 그대로 · 캐시 20261231e
- 20261231f — 러닝노트 홈 · 탭 확정안 1~5단계. ① 탭: 온라인 홈 · 과제 · 달력 · 배지(기록 → 과제 · 분석 탭 없앰 · 내 정보는 배지 탭 맨 아래) / 현강 홈 · 레포트 · 과제 · 영상·필기 · 배지(모의고사 탭 없앰 · 내 정보 → 배지). ② 홈: 학생 카드 → 곧 달성 → 이번 주 월~일 7칸 「완주」 도장(과제 · 영상 · 온라인은 환급 구간 · 오늘 남은 것) → (현강) 다음 수업까지 할 일(과제집 · 문법 영상 · 선택 과제 체크 hub_task_checks · 공지 · 배부 자료) → 바로가기 4장(누르면 그 탭 반짝) · 기억하기는 홈 화면에 추가 칸 안으로 · 바닥글 MARATHON STUDY · 카카오채널 버튼. ③ 과제 탭: 진행 중 → 달력 → 이번 달 활동(평균 두 칸) → 날짜별 하루 한 장 DAY 카드(점수 2×2 · 최근만 펼침) · 「이 수업 과제」 · 「기간별 기록」 · 온라인 맨 위 풀이 흔적 뺌 · 화면 글자 늦게 → 지각. ④ 메달 달력(medal-cal.js) — 온라인 달력 탭 · 현강 과제 탭 같은 달력(🥇 · 🥈 · 실선 정시 · 점선 지각 · 수업 · 결석 · 보강 · n주차 · 날짜 누르면 한 줄 + DAY 카드 보기). ⑤ 배지 탭 정리 · 「내 정보 고치기 ›」 · 학생 · 학부모 화면 정밀 분석 → 성장 기록(학습 분석 · 능력치 · 모의고사 기록 안으로 · 코치룸 · 알림톡 · v=deep 그대로). 셈(온라인 반 · 환급 구간 · 정시 판정)은 그대로 · 현강 「제출률 상위 n%」만 현강 반끼리(migration-261 · 실행 전).
- 20270101a (**SQL migration-262 · 263** · **함수 app-sync 다시 배포**(262 다음) · 캐시 20270101a) 학생 링크 점검 문제 1~8. ① 끝난 온라인 반 달 이름 한 곳(OnlineRun.curYm). ② 현강 개강 기준일이 그 달 첫 주 뒤면 그 달 완주증 없음(FinishHub). ③ 「다음부터 바로 열기」는 홈 화면에 추가 띠 안에만. ④ 문법 서랍장 영상 — 마감 기간 안에 없으면 7일 안 「다음 마감」(spNow). ⑤ 수업일 「· 어휘」는 그 반 주말 수업일만(DayCell.off · AppWeek.isWeekend). ⑥ 달력 처음 여는 달 — 이번 주가 두 달에 걸치면 평일이 많은 달(OnlineRun.weekYm) · n주차 줄은 주마다 그 주 위. ⑦ 학생 한 명 · 앱 계정 여러 개 — 예전 계정(student_app_hist · 다른 학생에 붙지 않은 것 · 「잘못 넣은 번호」 빼고)도 같이 받아 한 기록으로(app-sync combineAccounts — 같은 반이면 날짜마다 정시 > 지각 > 미제출 · 같은 강 과제는 한 번 · 영상 숫자는 큰 쪽 · 다른 반은 반 하나 더) · 평소 받기 · 옛 기록 · 사진 모두 · 예전 계정 목록이 바뀐 학생은 처음부터 다시 받음(저장본 _olds) · 「번호 바꾸기」는 예전 번호를 기록(app_link_set p_keep_old) · 명단 맞추기 · 가져오기에서 이름 + 번호(학생 · 학부모 · 10자리 이상)가 같은 재원 학생(하나뿐)이 다른 앱 계정에 이어져 있으면 새 학생 대신 「앱 연결 필요 · 새 앱 계정 · 같은 번호」([이 학생에 연결] → 그 반은 추가 반 · [다른 학생] → 그 반 새 학생). ⑧ 학생 카드 「추가 반」 줄 · [×] 직원만 빼기(class_member_remove · 기본 반은 못 뺌 · 기록 그대로 · class_member_log) · 가져오기 미리보기 「현강 학생」은 현강 반이 있는 학생만 · 반 없는 학생 따로. 환급 · 완주 판정 · 과제율 셈 그대로.
- 20270101h (SQL 267 · 함수 app-sync 배포 · 화면 바뀜 없음 · 캐시 그대로 20270101f) 정규 반 기간 밖 「안 낸 날」 칸 빼기 — 새 규칙(ax 1)으로 다시 받은 학생도 12/28 ~ 31 ✕ 가 남던 것: 합치기(mergeRecent)가 예전 저장본 칸을 날짜로 그대로 두고, 덤 반 칸 빼기는 강 번호로만 반을 알아 강 번호 0 칸을 못 뺐고, 다시 받은 범위(수강 시작일부터) 앞 날짜는 건드리지 않았음. 한 곳 spanClean(regSpans · inSpans) — 지금 반 정보의 정규 반(정지 · 덤 반 제외) 어느 기간(monthSpan · 강 번호 있는 칸은 앱 날짜까지)에도 들지 않는 날의 none 칸은 저장 안 함 · 낸 칸은 늘 그대로 · 정규 반이 없거나 날짜 없는 정규 반이 있으면 그대로. pick(받은 기록 · 옛 기록 달마다) · mergeRecent(합친 기록) 두 곳. SQL 267 — 이미 저장된 data · lite 를 같은 규칙으로 한 번 정리(_cal_span_keep · 옛 기록 old · 제출 기록 · updated_at 그대로).
- 20270102a (함수 app-sync · app-report 배포 · SQL 없음 · 캐시는 마지막에 한 번) 러닝노트 「이번 주」 · 과제 달력의 잘못된 ✕ — ① 앱 반 시작 · 종료일(classInfo openDate · closeDate)은 세계 표준시 시각으로 오는데 앞 10글자만 잘라 한국 날짜보다 하루 앞당겨짐(윈터 반 2026-12-31T15:00Z → 12/31). 반 날짜 한 곳 dayStr — 시각이 붙어 오면 한국 시간(UTC+9) 날짜 · 날짜만 오면 그대로(앱 routes openKST · closeKST 와 같음) · classMeta · monthSpan · 반 목록(dateOf) 모두. 저장본 반 날짜는 배포 뒤 다음 동기화 때 새 값으로 바뀜. ② 과제 없는 칸 한 곳 AppWeek.noHw — 앱 달력의 강 번호 0 · none = 숙제 없는 날(앱은 빠진 숙제에 강 번호를 붙임) → 어떤 반이든 ✕ · 분모에 넣지 않음(compute · cumulative · 러닝노트 날짜별 과제 · 오늘 알림 · 온라인 달력) · 조교가 고친 칸은 그대로. ③ 지각 = 앱 판정 — lateOf 가 앱 late(true/false)를 그대로 · 없을 때만 날짜 어림 · normalize 는 앱 달력의 정시 · 늦게를 덮지 않음(번호 바꾸기 학생의 12/30 「지각」). 환급 구간(앱 sectionStats · 강의 숙제 수) · 기록증 · 연속 · 루틴 우수자(서버) 그대로.
- 20270102b (SQL 268 · 읽기만 점검 check-note-pre-20270102.sql · 함수 배포 없음 · 캐시는 마지막에 한 번) 수업 시작 전에 올린 필기 = 「보강 · 복습 필기」 — 한 학생이 수업 50분 전에 지난주 보강 필기를 올렸는데 「내 필기」 날짜 처음 값이 오늘이라 그날 필기로 저장돼 「끝나기 10분 전 필기 알림」에서 빠졌음. 규칙 한 곳 _np_pre(반, 수업 날짜, 올린 시각) — 그날 수업 필기 = 반 수업 시작 시각(classes.start_time) 이후에 올린 사진만 · 시작 전 사진은 표시(pre_class)와 붙일 날짜(review_of = 바로 앞 수업일)만 두고 지우거나 옮기지 않음 · 올릴 때 · 날짜 바로잡을 때 트리거(zz_note_photos_pre)가 정함 · 시작 시각 없는 반은 예전 그대로. 쓰는 곳: 필기 알림 · 제출 현황(_note_students) · 코치룸 오늘(coach_today) · 복습 주기(coach_cycle) · 학생 「내 필기」 · 레포트 「오늘 수업 필기」 · 러닝노트 홈 「오늘 올려 주세요」(photo_list 가 표시 · 붙인 날짜 · 시작 시각을 줌) · 코치룸 필기 노트(장수는 수업 필기 · 「보강 · 복습 n」 꼬리표) · 필기 코멘트 · 미리보기. 지문 장악 · 오답정리왕은 앱 숙제 사진이라 상관없음.
- 20270102c (화면만 · 캐시는 마지막에 한 번) 학생 「수업 필기 올리기」 제출 완료 표시 — 「사진만 찍으면 끝이에요?」 질문: 올리면 「오늘 9 / 10장」과 사진 목록만 보여 끝났는지 몰랐음. 확인 버튼 없이 올리는 순간 제출 그대로 · 올리기 전에 「지금 올리면 m/d(요일) 수업 필기로 들어가요」 크게(처음 값 = 보고 있던 수업 날짜 · 레포트 「내 필기에서 전체 보기」로 들어오면 그 수업 · 없으면 가장 최근 수업일) · 오늘 수업 시작 시각 전이면 「앞 수업에 붙는 보강 · 복습 필기로 들어가요 · 오늘 수업 필기는 수업이 시작된 뒤에 올려 주세요」(268 규칙과 같음) · 올리자마자 큰 완료 상자 「✓ m/d(요일) 수업 필기 제출 완료 · N장 / 더 할 일은 없어요. 빠진 장이 있으면 추가로 올리면 돼요.」 — 그 수업에 올린 장수로 다시 들어와도 보이고 지워서 0장이면 사라짐.
- 20270102d (함수 note-remind 다시 배포 · SQL 없음 · 캐시는 마지막에 한 번) 운영진 과제 현황 문자 「미제출 사진 명단 보기」(코치룸 #miss=…) 요일별 제출 줄 — 카드마다 이름 · 학교 줄 바로 아래 「이번 주 월● 화△ 수✕ 목✕ 금– (낸 수/전체)」(대전처럼 화 ~ 토 반은 화 ~ 토 · 수업일 뺌) · 기간 = 문자 둘째 줄 「이번 주 m/d~m/d」(명단 날짜 D-7 ~ D-1) · 칸 · 판정 = 코치룸 한 곳 Today.hwWeek / hwCount(AppWeek.compute — 반 한눈에 표 · 학생 카드와 같은 셈 · 과제 수정 · 등록 전 · 과제 없는 날) · [지난주 보기]로 지난주 줄 · 앱 기록이 늦게 오면 요일 줄만 다시 그림(메모 칸 그대로) · 필기 미제출 · 주간 우수자 명단에는 없음. 맞춰 보다 찾은 것: 문자 쪽 셈(note-remind hwCount)이 강 번호 0 「과제 없는 날」(1/1 같은 날)을 안 낸 날로 세어 문자 숫자 · 미제출 명단 · 수업 전 예고 「밀린 과제」 · 주간 퍼펙트 배지가 화면과 달랐음 → AppWeek.noHw 와 같은 조건으로 뺌(조교가 고친 칸 · 낸 칸은 그대로 · 루틴 우수자 달 셈 monthStats 는 그대로).
- 20270103a (함수 lesson-summary 다시 배포 · SQL 없음 · 캐시는 마지막에 한 번) 판서노트로 「수업 내용」 정리 — 수업 내용 제목 줄 [📝 판서노트로 정리] → AI 수업 요약 칸 맨 위 「판서노트」: (가) PDF · 사진 끌어다 놓기 / 파일 고르기 (나) [📂 배부 자료에서 가져오기] — 이 반 이 주 배부 자료 중 이름에 「판서」가 든 PDF · 사진(없으면 고르기 목록 · 내려받아 읽기만) (다) 자막 칸에 자막이 있으면 같이 읽음. 함수 lesson-summary mode board — PDF 는 document · 사진은 image 로 Claude 에 그대로 · 같은 모델 · 같은 월 상한(summary_begin) · 같은 초안 저장(summary_finish · 확정해야 보임) · 같은 문체 · 모양. 한도(화면 · 함수 같은 값) 파일 10개 · 한 파일 10MB · 모두 12MB · PDF 60쪽 · HEIC · 다른 형식은 쉬운 말 안내 · 사진은 브라우저에서 긴 쪽 2000px 로 줄여 보냄. 파일은 저장하지 않음(화면 메모리 · 초안이 생기면 지움 · 배부 자료 파일은 그대로). 「4반 공통 / 이 반만」 · 묶음으로 퍼지는 것(확정 → _hg_sum_after) · 전국 줌 라이브(묶음에 넣었을 때만 그 반 회차로) 모두 예전 그대로.
- 20270103b (SQL 269 · 함수 sms-send 다시 배포(건너뛴 사람 이름표만) · 캐시는 마지막에 한 번) 반 「입장 링크」 · 문자 {입장링크} — 반 관리 표 「입장 링크」 칸(https 주소만 · 띄어쓰기 없이 · 300자) → class_entry_url_set(반 이름 바꾸기 · 보관과 같은 확인 _need_teacher · 누가 · 언제 + 반 변경 기록 「입장 링크 바꿈」) · classes.entry_url(DB 도 https 만). 문자 {입장링크} = 받는 학생의 반 입장 링크 — 서버 sms_prepare(_class_entry_url 한 곳 · 바이트 세기 바로 앞 · 226 과 같은 방법) · 코치룸 문자 발송 · 웰컴(한 명 등록 · 엑셀 여러 명 · 반 전체 · 다시 보내기)은 Sms.entryUrl 한 곳. 반에 링크가 비어 있으면 보내기 전에 「⚠ 이 반은 입장 링크가 비어 있어요: 반 — 그 반 학생 n명은 보내지 않습니다」 · 서버도 그 사람은 건너뜀(noentry 「반 입장 링크 없음」) · 온라인 반은 링크 없음. {앱입장코드} · #{입장코드} · #{앱 설치 링크} · 형제(같은 번호) 한 번만 · 밤 규칙 그대로. SQL 이 반 링크를 채움(대전 온율 = …/hyeongang-entry/daejeon/ · 목동 PGA · 여의도 공날 · 반포 송림 · 전국 줌 라이브 = …/hyeongang-entry/ · 비어 있는 반만) · 신입생 웰컴(학생) · (학부모)의 「대전 온율: …」「그 외 반: …」 두 줄 → {입장링크} 한 줄(고치기 전 글 sms_templates_bak269). 문자 칸 단추 {입장링크}.
- 20270101g (SQL 266 · 함수 app-sync 배포 · 화면 바뀜 없음 · 캐시 그대로 20270101f) 디스크 I/O 줄이기 — 앱이 반 종료일(2028년까지)까지 주는 「안 낸 날」 칸 중 오늘 + 62일 뒤 것은 저장하지 않음(app-sync trimFut · pick · mergeRecent · 낸 칸 · 62일 안 칸은 그대로 — 이번 달 · 다음 달 「남은 숙제」 · 주말 어휘 칸 재료). 받은 기록이 전과 같으면 data · lite 를 다시 쓰지 않음(app_sync_save 같음 판정 그대로 · 시험으로 확인). SQL 266 — 이미 저장된 기록의 먼 미래 빈 칸 한 번 빼기(_rec_trim_fut · updated_at 그대로) · 예약 실행 기록(cron.job_run_details) 3일 지난 것 지움 + 매일 새벽 4:40 정리 예약(cron-log-clean). 읽기 전용 점검 check-io-20270101.sql(큰 표 · 표마다 읽기 · 쓰기 · 문장별 디스크 읽기 · 예약 작업 횟수 · 앱 기록 크기 · 캐시 적중률).
- 20270101f (SQL 265 · 함수 app-sync 배포 · 캐시 20270101f) 덤 반(체험반 — 반 이름에 「체험」 · 조건달성형 반 — 앱 openType completion: 약점 정복 · 문법 서랍장 특강 등) 규칙을 합치는 곳 한 곳(app-sync auxCls · mergeClasses)에 — 정규 반이 있으면 덤 반은 「낸 날」 칸 · 제출 기록 · 강의만 합치고 「안 낸 날」 칸 · 숙제 수(stats) · 「지금 반」 후보에서 뺌(7/5 체험반이 2028년까지 날마다 none 칸을 만들어 1월 반 학생 12/28 ~ 31 이 ✕ · 「이번 주 과제 0/4일」이던 것). 덤 반뿐인 학생(체험만 · 약점 정복만)은 예전 그대로. 러닝노트 · 코치룸 · 과제율 · 연속(_note_streak) · 주간 배지 · 옛 기록(oldOf · oldMonthOf)이 모두 이 합친 기록을 읽음. 이미 저장된 기록 — 새 함수가 ax 표시 없는 대상만 수강 시작일부터 한 번 다시 받아 저장본과 합침(redo · 덤 반 안 낸 날만 빠지고 제출 기록은 그대로) · 옛 기록은 SQL 265 가 대상만 다시 받을 차례로 표시(배포 뒤 실행). 러닝노트 지금 반 기간(OnlineRun.curSpan)도 정규 반이 있으면 덤 반을 고르지 않음.
- 20270101e (SQL 없음 · 캐시 20270101e) 기록증 「늦은 개강 달 빼기」 판단을 한 곳(hub.js finGate)으로 — 반 종류(hub_class_mode) · 개강 기준일(hub_open) 둘 다 답을 받은 뒤에만 정함 · 날짜는 서버 개강 기준일 하나만(예전엔 다른 화면이 나중에 아는 늦은 시작일 HUBSTART 가 섞여 1월로 밀리면 12월이 보였음) · 반 종류를 못 받으면 hub_open 이 날짜를 주는지로 현강 가름(예전엔 규칙 꺼짐) · 개강 기준일을 못 받으면 현강은 정하지 않고 다음에 다시 물음(예전엔 규칙 꺼짐). 홈 새 소식 · 배지 탭 모음 · 바로가기 「배지」 카드는 FinishHub 목록 하나 그대로. 온라인 · 12/1 현강 · 반이 바뀐 학생은 그대로.
- 20270101d (**SQL migration-264** · 함수 배포 없음 · 캐시 20270101d) 방침 바뀜 — 앱 아이디가 다르면 합치지 않고 원래 아이디로 안내. 함수 app-sync 는 262 전(28e2dd3)으로 되돌림(app_sync_olds · combineAccounts · _olds 없음 · 지금 이어진 아이디 하나만 받음 · 명단 맞추기 relink 숫자만 셈) — 262 판 함수는 배포한 적 없음 · 다른 일로 배포해도 합치기가 살아나지 않음. 264: app_sync_olds 늘 [] · app_link_info olds 늘 [] · 명단 맞추기 · 가져오기의 「같은 이름 · 번호 새 아이디 → 목록」(262)은 그대로 · [원래 아이디 안내함] app_relink_told(누가 · 언제 · 그 새 아이디에만) · 목록 줄에 원래 아이디 마지막 제출한 날(_app_last_sub) · 이 줄은 번호를 돌려주지 않음. 코치룸 「앱 연결 필요」: 「새 앱 계정 · 같은 번호」 → 「원래 아이디로 안내할 학생」(이름 · 반 · 마지막 제출 · 새 아이디 앱 반 · [원래 아이디 안내함] · [다른 학생] · [이 학생에 연결] 없앰 · 문자 자동 발송 없음) · 학생 카드 「예전 앱 계정 같이 받음」 줄 없앰.
- 20270101c (SQL 없음 · 캐시 20270101c) 달마다 증서 이름 「○월 완주증」 → 「○월 기록증」 — 그달 과제 기록이 있으면 매달 1일 저절로 생기는 「그달 기록 증서」라 환급용 완주 · 앱 클래스 완주증과 헷갈리지 않게. 러닝노트: 목록 이름 · 홈 바로가기 「배지」 카드(「12월 기록증 도착」 · 「기록증 n장」) · 배지 탭 새 카드(「12월 기록증이 도착했어요 · 한 달 동안의 기록을 담았어요」) · 모음 줄 · 모음 창(「기록증 모음」 · 1년 완주증이 같이 있으면 「완주증 · 기록증 모음」) · A4 증서(「12월 기록증 · MONTHLY RECORD」 · 띠 글자 MY RECORD · 칭호 「한 달의 기록을 남긴 러너」) · 사진 파일 이름 · 1년 결산 화면 「기록증」. 코치룸: 더보기 「완주증 · 기록증」 · 「이달의 기록증」 · 보내기 · 인쇄 · PDF 이름. 그대로: 1년 완주증 · 체험 완주증 · 보내는 문자 글(템플릿) · 본 표시 키(mh.fin.seen · mhub.finseen) · 증서 key(m:…).
- 20270101b (SQL 없음 · 캐시 20270101b) 문제 2 보완 — 「개강 기준일이 그 달 첫 주 뒤면 그 달 완주증 없음」은 현강 화면만: 반 종류(hub_class_mode)를 받기 전에는 완주증 목록을 만들지 않고 기다림(예전엔 반 종류가 오기 전 MODE.online = false 라 온라인 늦은 등록 학생도 잠깐 현강 규칙에 걸릴 수 있었음) · 온라인 · 현강 반 없음 · 반 종류를 못 받음 → 규칙 없음.
- 20261226d (**SQL migration-224** · 함수 배포 없음 · 캐시 20261226d) 저장 공간 한도 1GB → Pro 100GB — storage_usage().limit 은 app_settings 'storage_limit_bytes'(기본 107374182400) 한 곳에서 public.storage_limit_bytes() 로 읽음(앞으로 storage_usage() 를 다시 만들 때 숫자를 직접 적지 말 것) · 화면 문구 「무료 1GB 기준」 → 「Pro 100GB 기준」(photo.js · weekly.js) · 80% 경고 · 업로드 막기 그대로
- 20261226c (**SQL migration-223**(222 다음) · **함수 attend-photo 새로 배포**(--no-verify-jwt) · 캐시 20261226c) 📷 출석부 사진으로 채우기 — 출석 체크 창(「오늘」 · 레포트 발송 → 출석 체크 · 출석부 칸) 위쪽 · 학생 → 출석부 위 [📷 출석부 사진으로 채우기](attend-photo.js · 하나씩 누르는 체크 그대로) · 사진 1장 이상(촬영 · 갤러리 · 화면에서 긴 변 1600px JPEG) → 함수 attend-photo(운영진만 · 명단은 서버가 attend_photo_roster · 사진 1장에 AI 1번 claude-haiku-5-5) → 학생마다 출석 · 지각 · 결석 · 모름 + 근거(읽은 글자) · 이름이 비슷하면 가장 가까운 학생 + 확인 필요 · 명단에 없는 이름 n개 따로(저장 안 함) · 이미 체크한 학생이 바뀌면 「바뀌는 학생 n명」 · 칸을 눌러 고침 · [이대로 저장]을 눌러야 출석 체크와 같은 길(entry_patch · attend_checks)로 저장 · 모름은 지금 값 그대로 · 사진은 화면 · 함수 메모리에서만 쓰고 버림(저장소 · DB · 로그 없음) · 기록 attend_photo_runs 반 · 날짜 · 숫자만 · AI 비용(추정) 줄(king_cost_week att)에 출석부 판정 건수 · 사진 · 비용 · 사진 1장 평균
- 20261226b (**SQL migration-222**(221 다음) · **함수 app-sync 다시 배포** · 확인 check-hyeongang-1226 · 캐시 20261226b) 현강 정규반 1년 준비 — 반 관리 [+ 새 반 만들기](학생 0명이어도 · 이름 · 현강/온라인 · 요일 · 시작 · 끝 시간 · 개강일 · 종강일 · 연결할 앱 반 · class_create · 새 반은 필기 알림 · 수업 전 알림 · 레포트 자동 업데이트 꺼짐 · 복습 시험 기본 「복습 TEST, 선택과목(언매) TEST」) · 앱 반 기간별 이어 붙이기(class_app_links · [앱 반 잇기] 시작일을 넣으면 앞 앱 반은 그 전날까지 · 앱 기록은 학생 단위라 연결된 앱 반 기록이 모두 합쳐짐 · _cls_span apps) · 「지금 반」 코치룸 종강일이 적힌 현강 반은 개강 일주일 전 ~ 종강일 내내(_app_cur_classes · 앱 반 「윈터」 기간 끝남과 상관없이 · 수강 중 _hub_enrolled 은 원래 코치룸 종강일 기준) · 반 배정(app_assign_queue · app-sync runAssign 한 시간에 한 번 + 코치룸이 앱 명단을 볼 때 — 이어진 반에 이름 같은 학생 → 자동 연결 · 이어진 반이 하나(대전) → 자동 · 여럿 → 「오늘」 맨 위 「반 배정 필요 n명」(assign.js · 조교도) · 보관 반 · 퇴원 학생에 이름 + 번호 같으면 「작년 기록 이어 붙이기」 · [배정 안 함] · 배정 전 학생은 학생이 아니라 발송 · 우수자 · 레포트 밖) · 현강 정규반 4개(여의도 공날 있으면 시간 · 기간 · 앱 연결만 · 목동 PGA · 반포 송림 · 대전 온율 · 종강 2027-11-14 · 작년 목동반 · 반포반 그대로)
- 20261226a (**SQL migration-221**(220 다음) · 함수 배포 없음 · 확인 check-final-1225 12 줄 · 캐시 20261226a) — 학생 글에 <br> 글자가 그대로 보이던 문제. ① 공용 정리 assets/utext.js(UText.clean) = SQL public.utext — <br> 계열(대소문자 · 슬래시 · 공백 · &lt;br&gt; · &amp;lt;br&amp;gt;) → 줄바꿈 · 문단 닫는 태그 → 줄바꿈 · 그 밖의 태그 지움 · &nbsp; &amp; &lt; &gt; &quot; &#39; → 글자 · 빈 줄은 한 줄까지 ② 화면 — 러닝노트(me) · 사례(case) · 코치룸(admin)에서 config.js 바로 뒤에 불러 이 사이트 Supabase 응답(rest · functions JSON)의 학생 글 칸(msg · sp · im · qa · fb · ai · message · self_praise · improvement · quiz_answer …)을 받는 순간 정리 · 그리는 곳(hw-card · deep · year-view · online-best · student-notes)도 같은 함수 · 글자로만 넣고 줄바꿈은 pre-line ③ 서버 — 학생 글을 내보내는 함수 14개(hub_app_record · hub_sub_notes · staff_deep_diary · sub_notes_day(s) · sub_notes_yday · yearend_records · note_check_view_staff · hub_trial · staff_trial · case_view · sms_app_notes · king_report_inputs · staff_best_input)를 이름 그대로 감싸 결과만 정리(원래 함수는 이름__raw · 손님은 직접 못 부름) — 화면 · 문자 · 사례 사본 · AI 왕 선정 입력이 같은 정리 ④ DB 원문(app_records · sub_notes)은 그대로.
- 20261225k (함수 **pdf-cover · king-pick 다시 배포** → **SQL migration-220**(219 다음) · 확인 check-final-1225 5 · 11 줄 · 화면 그대로라 캐시 그대로) — 필기량을 AI 말고 색 획으로(비용 0). ① AI 로 필기량을 매기지 않음 — deep_hand_due 늘 빈 목록 · deep_sort_save 는 종류만 · king-pick 판별은 종류만 묻는 예전 모양 · 219 뒤 AI 가 매긴 필기량은 지우고 색으로 다시(원장이 멈춘 deep_photo_cfg.hand_day 는 그대로) ② pdf-cover 가 이미 있는 미리보기 이미지에서 「검정 · 회색 · 흰색이 아닌 색 획」 비율을 셈(strokeFacts — 색 점을 2×2 칸 덩어리로 묶어 넓고 고른 색 면 · 곧고 가는 인쇄 줄 · 큰 상자 테두리 · 아주 작은 점은 빼고 가늘고 불규칙한 선 · 동그라미 · 밑줄 · 손글씨 · 형광만) → sub_files.hand 0 ~ 100(hand_by color · hand_r 비율) · 색 획이 거의 없으면 「모름」(그 날짜 후보가 전부 모름이면 예전 기준 빼곡함 · 잉크) · 보라 바탕 해설 쪽 0 ③ 대상은 대표 후보만(hand_queue — 제출마다 예전 기준 상위 3장 + PDF 표지 + 쪽 미리보기 2개) · 차례 사례 학생 → 최근 7일 정밀 분석 화면을 연 학생(hub_seen) → 지금 반 학생 · 한 시간에 한 번 채움 · pdf-cover 예약 20초마다 한 요청 안에서 몇 장씩(계산 몫 따로 · 546 이면 줄임) ④ 고르는 곳(띠 · 날짜별 첫 장 · 표지 · 사례)은 219 순서 그대로(_hand_rk 25 이상 → 낮음 → 모름) · 원본 사진 · PDF 는 읽기만.
- 20261225j (함수 **king-pick · pdf-cover · achieve(note-stats 복사본) 다시 배포** → **SQL migration-219**(218 다음) · 확인 check-final-1225 · 캐시 20261225j) — 대표 필기 기준 + 끝난 반 판정 + 체험 레포트 고침 + 사례 고르기 설정. ① 필기량 — 대표(정밀 분석 「기억에 남는 필기」 띠 · 필기 전체 날짜별 첫 장 · 장면 · 사진 카드 대표 · PDF 표지 · 사례 사진)를 빼곡함(어두운 점) · 잉크로 골라 인쇄 글자가 많은 쪽(답 칸 몇 글자 인쇄 페이지 · 인쇄 해설)이 뽑히던 것이 원인 → king-pick 사진 판별(Haiku · 같은 한 번)이 종류와 함께 필기량(0 ~ 100 · 밑줄 · 동그라미 · 손글씨 요약 · 메모가 넓고 많을수록 높게 · 답 칸 몇 글자 · 체크만 · 인쇄 해설은 낮게) · 흐림/어두움을 매겨 sub_files.hand · hand_dim 에 저장(원본은 읽기만) · 이미 있는 올해 사진 · PDF 표지 · PDF 쪽은 deep_hand_due 차례로 다시(하루 deep_photo_cfg.hand_day 기본 20,000 · 예약 deep-sort 그대로) · 고르는 곳 모두 필기량 순서(25 미만 낮음 — 띠 · 장면 · 사례에서 뺌 · 필기 전체 목록 뒤쪽 · 10점 단위가 같으면 흐리거나 어두운 장 뒤로) · 띠는 서버가 고름(hub_deep_photos best · _deep_best) · PDF 표지는 필기량이 낮으면 pdf-cover 가 본 쪽을 빼고 다시 그림(avoid · 쪽 미리보기나 본 쪽 중 더 높은 쪽이 있으면 want · 20초마다 한 요청 그대로). ② 끝난 반 — 이름에 달이 없는 코치룸 반(파이널 마라톤 등)은 반 칸 end_on 이 비어 있으면 끝없이 「지금 반」 → 끝나는 날 한 곳 _cls_end(end_on · 없으면 online_class_period.close_d) · 수강 중(_hub_enrolled → 정밀 분석 · 홈 · 결산) · 동기화 지금 반(_app_cur_classes) · 화면 반 정보(_class_mode 반마다 end · from → NoteStats.hubLive · EndedClass.fromHub) 같은 기준 · 그 학생은 그 반 「완주 기록」. ③ 체험 — 날짜 칸은 낸 날만 ●(완료) · 나머지 빈 칸 · ✕ · △ · ⏳ · 「n일 중 n일」 · 「연속」 없음 · 「완료 n개」만 · ✍️ 필기 칸(1장부터 문장 · 필기량 높은 사진) · 기간이 끝나면 레포트 맨 위 🧾 체험 결과(낸 과제 · 정답률 · 풀이 시간 · 필기 + 신청 버튼) · 「체험 결과」 알림(기간 끝난 다음 날 · 낸 과제 1개 이상 · 같은 스위치 · 밤 규칙 · 템플릿 sr · pr) · [시험 발송](원장 시험 번호)은 밤에도 · 실제 발송 밤 규칙 그대로. ④ 사례 — 사본 학생마다 하나(여러 개) · 체험 화면 [실제 사례 보기]는 설정 하나(app_settings trial 의 case · 코치룸 [체험 화면에 연결] 또는 SQL 한 줄) · case_view 가 사진 필기량을 지금 점수로.
- 20261225i (**SQL migration-218**(217 다음) → 함수 **kakao-send · sub-view 다시 배포** · 캐시 20261225i) — 체험 학생 자동 레포트 알림 + 신청 버튼 + 실제 사례. ① 알림 — 앱 기록이 바뀌면(app_records 트리거) 체험 학생(217 `_hub_trial`)만 셈: 첫 제출(체험 기간 칸 1일 이상) · 체험 완주(칸 모두 · 같은 순간이면 완주만) × 학생 · 학부모 한 줄씩 `trial_notify`(같은 학생 · 종류 · 받는 사람 평생 한 번 · 고유 색인) · 받는 번호 = 앱 명단 phone · guardianPhone(app_roster_link 가 연결된 학생 줄에 저장 `student_links.app_phone · app_parent`) · 없으면 코치룸 번호 · 학부모 번호 = 학생 번호면 학생만 · 링크 = 각자 링크 `/me/?c=코드&v=trial`(체험 레포트 탭 · hub.js fromQuery) · 밤 22시 ~ 아침 8시에 생기면 아침 9시 · 예약 `trial-notify` 10분마다 3분째(동기화 · pdf-cover · achieve 와 안 겹침 · 보낼 줄이 있고 스위치가 켜졌을 때만 kakao-send 부름) · 24시간 지나면 건너뜀 · 통로 = 설정 `app_settings trial` tpl(sf · sd · pf · pd) 코드가 있으면 알림톡(#{이름} #{링크}) · 없으면 링크 든 LMS · 정보성 글(`_trial_msg` · 신청 · 할인 · 신청 링크 없음) · 온라인 반 발송 꺼짐과 상관없이 이 알림만(지금도 체험 학생인지 · 밤 · 번호는 SQL `trial_notify_due` 가 보내기 직전 다시 봄) · 스위치 「체험 자동 알림」 기본 꺼짐(꺼진 동안 생긴 줄은 「꺼짐」 기록만 · 켜도 안 보냄) · 템플릿 초안 docs/kakao-trial-template.md. ② 코치룸 🧪 체험반 — 스위치 · 템플릿 코드 넷(원장) · [시험 발송](kakao-send kind trial test · 원장 시험 번호로 네 가지 · 실제 양식) · 최근 발송 기록 40줄(번호 뒤 4자리). ③ 체험 홈 · 체험 레포트 맨 위 · 맨 아래 [n월 마라톤 신청하기] 큰 버튼(링크 설정 한 곳 · 문구 apply_label 있으면 그것). ④ 실제 사례 — 원장이 학생을 고르고 「학부모 동의를 받았습니다」 체크 → `staff_case_make` 가 그 순간 정밀 분석(학부모 화면 기준 hub_app_record · 사진 · 위치 · 더보기)을 `trial_case` 사본으로 · 학생 메시지(msg) 모두 뺌 · 이름만 가림(「박○○」 · 「○○아」 · 다 못 가리면 저장 안 함) · 별도 주소 `/case/?k=40자`(학생 링크 코드 없음 · deep.js 그대로 · 맨 위 「실제 수강생 사례 · 동의를 받아 이름을 가렸습니다」 · 닫기 없음) · 사진은 sub-view `{ action: "case" }`(사본에 든 사진만) · 체험 레포트 「정규반에서 열립니다」 칸에 [1년 하면 이런 레포트를 받습니다 → 실제 사례 보기](없으면 견본 그대로) · 다시 만들기 · 해제. 확인 SQL check-trial-notify-1225.sql(숫자만).
- 20261225h (**SQL migration-217**(216 다음) · 함수 **achieve 다시 배포**(계산 같음 · 복사본 note-stats 만 맞춤) · 캐시 20261225h) — 체험반 따로 빼기 + 체험 홈 · 체험 레포트 + 결산 판정 맞추기. ① 반 종류 한 곳 — 화면 NoteStats.clsKind = SQL _cls_kind(이름에 「체험」 → 'trial' · 월별 · 썸머 · 윈터 마라톤 → 'managed' · 그 밖 'other') · 앱 반 지금 열림 _app_cls_live(종류를 골라서) · 「수강 중」(_hub_enrolled · NoteStats.enrolled)은 관리 대상만(코치룸 반 이름에 「체험」이면 세지 않음) · 동기화 「지금 반」(_app_cls_open → _app_sync_cand.cur · 1시간)은 관리 대상 + 체험(체험 기간 동안 앱 기록을 늦지 않게) · 제출률 집계(_online_calc · OnlineRun.appOf)는 체험 반을 고르지 않음 · 주간 우수자(_king_live)는 216 부터 관리 대상만이라 체험 제외 그대로 · 정밀 분석은 체험 학생을 미수강으로(_deep_active = _hub_enrolled) · 달성 목표는 반과 상관없이 2026-01-01 부터 낸 기록으로(체험 「첫 제출」도 달성) ② 체험 학생 = 수강 중이 아니고 가장 늦게 시작한 반이 체험 반(그보다 늦게 시작한 관리 대상 반 없음 · 화면 TrialView.pick = SQL _hub_trial) → 「끝난 반 완주 기록」 대신 체험 화면(학생 · 학부모 · 앱 첫 화면 같은 /me) · 탭은 「홈 · 체험 레포트」 둘만 · 정밀 분석 모양(deep.css · .dp.dp-in) · 체험 홈 = 「체험 마라톤 n일째」 + 체험 기간 칸(이번 주 집계 중 띠와 같은 규칙 · 오늘은 ⏳) + n일 중 n일 제출 · 🔎 첫 진단 한 줄 + [체험 레포트 전체 보기] · 🏅 달성(공개 단계 staff 면 숨김) · 🎯 체험 완주까지 n개 · 🔒 정규반에서 열리는 것 + [n월 마라톤 보기](설정 표 app_settings 'trial' 한 곳 · 처음 jhkoreanlab.co.kr) · 체험 레포트 = 🔎 첫 진단(정답 수 · 문항 수 · 풀이 시간 · 갈래) · 📸 나의 제출(날짜별 · 사진 · PDF · 쌤 피드백 · 점수는 있을 때만 · 학생 메시지는 학생 화면만) · 🏅 달성 + 공유 카드 · 🔒 열리는 칸(2개 또래 비교 — 같은 과제를 낸 학생 기준 잘한 항목 하나 · 3개 갈래별 정답률 · 전부 체험 완주 배지 · 완주증(정규 완주증 모양) · 체험 요약) · 안 열린 칸은 흐린 견본(만든 숫자) · 정규반 미리보기 · 「이 페이스로 한 달이면」 · 제출 0개면 「첫 과제를 내면 레포트가 시작됩니다」 + 견본 · 칸마다 감싸 오류면 그 칸만 빠짐 ③ 코치룸 더보기 「🧪 체험반」(staff_trial_list) — 체험 학생 · [체험 레포트 미리보기](#코드/trial · staff_trial) ④ 결산 「지금 수강 중」(YearSum.liveClass · 마지막 장면 'now')도 NoteStats.enrolled · 관리 대상 반만 ⑤ 확인 SQL check-hub-home-1225 11 ~ 16 줄(판정별 학생 수 · 체험인데 끝난 반 화면 0 · 체험 제출 0 · 1 · 2 · 3개 이상)
- 20261225g (**SQL migration-216**(215 다음) · 함수 **achieve 다시 배포**(계산 같음 · 복사본 note-stats 만 맞춤) · 캐시 20261225g) — 러닝노트 홈 「관리 대상 아닌 반 · 끝난 현강반 숫자」. 원인: ① 앱 반 기간이 오늘을 덮으면 반 이름과 상관없이 「지금 반」(서버 _app_cls_open · 화면 OnlineRun.curSpan) → 「언어와 매체 8주완성」(openType completion · 1월 ~ 12월)처럼 월별 · 썸머 · 윈터 마라톤이 아닌 반만 남은 학생이 수강 중으로 잡혀 홈 이번 주 ✕ · 「0일 연속」 · 「언매 61/253일」 · 동기화 「지금 반」 차례 ② 끝난 현강반 학생 카드 「낸 날」은 날짜 칸 전부(옛 기록 · 수강 시작일 앞 포함 · NoteStats.doneAll)로, 기간 요약 「과제 n/m일」은 그 기간 · 시작일부터 · 낸 기록으로 채운 날 포함(AppWeek)으로 세어 25 ≠ 14 · 현강 과제는 마감 시간이 없어 앱이 모두 「늦게」 → 정시 0% · 0일. 고침: 관리 대상 반 판정 한 곳(화면 NoteStats.clsManaged = SQL _cls_managed · 173 _king_live 도 이것) · 「수강 중」 한 곳 = 코치룸 지금 반(183 규칙) 또는 앱의 지금 관리 대상 반(화면 NoteStats.enrolled = SQL _hub_enrolled) — 정밀 분석(_deep_active) · 동기화 우선순위(_app_cls_open → _app_sync_cand.cur) · 제출률 집계(_online_calc · 화면 appOf — 같은 달 반이 둘이면 관리 대상 반 앞) · 지금 반 기간(curSpan — 관리 대상 반 앞)이 같은 기준 · 미수강 학생 러닝노트 홈(학생 · 학부모)은 마지막 관리 대상 반 「완주 기록」(끝난 반과 같은 화면 · EndedClass.fromApp · 관리 대상 반이 하나도 없으면 「지난 기록」 · 반 정보를 못 받거나 오류면 예전 화면) · 끝난 반 · 미수강 학생 카드 「낸 날」 = 기간 요약 「과제 n일」 같은 셈 · 끝난 현강반에서 낸 날은 있는데 정시 0일이면 정시 「—」(원형 · 숫자 줄 · 기록 탭) · 달성 목표는 「수강 중」 판정을 쓰지 않음(2026-01-01 부터 낸 기록 전부를 셈 · 그대로) · 결산(year-sum)의 「지금 수강 중」은 이번에 안 바꿈 · 확인 SQL check-hub-home-1225(고치기 전 · 뒤 · 끝난 현강반 숫자 · 숫자만)
- 20261225f (함수 **app-sync · app-report 다시 배포** → **SQL migration-215** · 캐시 20261225f) — 📊 정밀 분석 새로운 소식. ① 「새로운 소식」 위 얇은 띠 「⏳ 이번 주 집계 중 · 12/21~25」(흐린 색 · 접기 없음 · 월 ~ 금 칸 · 러닝노트 달력과 같은 기호 ● 정시 · △ 늦게 · ✕ 안 냄 · 면제 · 과제 없는 날 — · 오늘은 기록이 왔으면 ● / △ 아니면 ⏳ 집계 중(✕ 안 씀) · 아직 안 온 날 · · 숫자는 n/m일 제출만(오늘 기록 없으면 「· 오늘 집계 중」 · 월요일 기록 전 · 토 · 일은 「이번 주 시작 · 월요일부터 집계」) · 주소로 지난 주차를 열거나 미수강이면 띠 없음). ② 카드 제목 「✅ 지난주 확정 · 12/14~18」(주소로 연 앞 주는 「✅ 확정 · …」 · 확정 뒤 3일 NEW · 내용 · 기준 그대로 · 미수강 카드는 그대로). ③ 띠 · 카드 따로 감싸 오류 · 데이터 없음이면 그 칸만 빠짐. ④ 평균 풀이 시간 「—」 원인: 앱은 풀이 시간을 분 칸 + 초 칸(0 ~ 59)으로 나눠 저장하는데 동기화가 초 칸만 저장(12분 34초 → 34초 → 화면이 1분 미만으로 버림) → secOf(분 × 60 + 초 · 초 칸이 60 이상이면 총 초 · 과제 칸이 비면 문항 범위별 시간 합) · 지금 기록은 다음 자동 받기 때 · 옛 기록은 215 로 한 번 다시 받기(185 와 같은 방식). 확인 SQL check-solve-time-1225.sql(숫자만)
- 20261225e (함수 **achieve 다시 배포** → **SQL migration-214** · 캐시 20261225e) — 🎯 달성 목표 정시 연속 어긋남 + 계산 속도. 원인: 과제 제출 · 100점은 과제 기록(옛 기록 2026-01-01부터)으로 세는데 정시 연속 · 주말 복습은 앱 날짜 칸 전부(2025년 칸까지)로 세어 「정시 연속 최고 > 제출 수」 · 2025-12 달성일이 나옴 · 같은 날짜 칸 두 번이면 두 날로 셀 수 있었고 집계 중(wait) 칸을 안 낸 날로 봄. 고침: 모든 목표가 같은 기간(설정 표 rules.from · 처음 2026-01-01 · 월간 배지 · 우수자 포함 · 저장 때 기간 앞 날짜 거절) · 날짜 칸은 기존 「연속 제출」(NoteStats.streakAll)과 같은 고르기(같은 날 한 칸 · 토 · 일 · 면제 · 집계 중 건너뜀). 이번 한 번만 다시 계산(ach_due.redo · 새 값과 다른 달성만 지움 · 원장 취소 기록 그대로 · ach_once 214-redo). 속도: 예약 10초마다(10분 중 8분째만 · 앞 요청 끝났을 때만) · 한 요청 안에서 여러 묶음(잰 계산 시간 1초 · 7초 안 · 밤 60 · 낮 40 · 저녁 20명). 확인 SQL check-achieve-1225 에 다시 계산 남은 학생 · 남은 시간 · 2026-01-01 이전 달성일
- 20261225d (새 함수 **achieve 배포**(--no-verify-jwt · 예약 열쇠로만) → **SQL migration-213** · 캐시 20261225d) — 🎯 러닝노트 달성 목표. 단계: 과제 제출 1 · 10 · 30 · 50 · 100 · 200 · 300개 / 정시 연속 5 · 10 · 20 · 30 · 60일(주말 · 과제 없던 날 · 면제 건너뜀 · 정시만 · 오늘 아직은 건너뜀 · 기존 연속 규칙과 같은 날 고르기) / 월간 배지 첫 배지 · 2 · 3 · 6 · 12달 연속(_badge_box months 그대로) / 오답정리 · 지문 장악 100점 5 · 20 · 50회 / 한 달 정답률 70 · 80 · 90%(끝난 달 · NoteStats.rateIn · 그 달 문항 30 이상) / 우수자 도전 첫 참여 · 첫 수상 · 3회 수상(king_challenges · king_weeks + _king_shown) / 주말 복습 제출 4 · 12회(토 · 일 칸 정시 · 늦게). 숫자 기준은 설정 표 ach_conf.rules 한 곳. 계산은 서버(함수 achieve 가 화면 JS app-week · ability · note-stats 복사본(vendor/ · assets 와 같아야 함 — assets 를 고치면 복사 · 다시 배포)으로 학생 몇 명씩 · 새 앱 기록이 들어오면 그 학생만(app_records 트리거 → ach_due) · 하루 두 번 전체(한국 3:08 · 13:08) · 예약 10분마다 8분째(동기화 · pdf-cover 와 안 겹침)) → 달성 날짜 저장(ach_done · 한 번 달성은 유지 · 원장만 코치룸 학생 상세에서 취소 · 되살리기). 공개 단계 ach_conf.stage 처음 staff(코치룸만) → 학생 공개: update public.ach_conf set stage = 'public' where id = 1; 화면(achieve.js): 홈 맨 위 「🎯 곧 달성」 3개(이름 · n/목표 · 남은 수 · 막대 · Lv 카드는 그 아래 그대로) · 배지 탭 [🎯 달성함 보기](딴 것 색 · 날짜 / 못 딴 것 회색 · 앞으로 n) · 축하 창(학생만 · 새 달성 한 화면 · 처음 공개는 「지금까지 n개 달성」 · 공유 카드 저장 · 이름은 학생 화면만) · 학부모 「이번 주 새로 달성」 줄 · 데이터 없음 · 오류면 그 칸만 숨김. 확인 SQL check-achieve-1225.sql(숫자만 · 분류별 달성 학생 수 · 이상값)
- 20261225c (**SQL migration-212** · 함수 **pdf-cover 다시 배포** → SQL · 캐시 20261225c) — pdf-cover 546 원인 고침: ① 211 이 한 회차에 3 ~ 4번을 한꺼번에 불러 같은 일꾼에서 겹쳐 돎 → 예약은 20초마다 한 요청(5분 중 1 · 4분째) · 일꾼 안에서는 하나씩 · 계산 시간은 일꾼 전체로 ② 사진을 찍어 만든 PDF 는 20쪽을 한 번에 그리면 2초 한도를 넘김(엔진 준비 · 600px · JPEG 를 안 셌음) → 한 요청 계산 시간 1초 안 · 남은 쪽은 다음 요청이 이어서(cover_facts · cover_next) ③ fn_runs 에 단계 · 메모리 기록(끊긴 단계를 확인 SQL 로) ④ 부하 판정은 pdf-cover 요청 응답만 / 사진 카드(정밀 분석 사진 · 풀이 흔적 대표)에서 보라 바탕 해설 사진이 「빼곡함」으로 뽑히던 것 — 미리보기로 208 과 같은 색 세기(보라 18% 이상 photo_solv) · 대표 고를 때 뒤로(_deep_scene_list · _deep_scene · hub_sub_list) · 시험 e2e236
- 20261225b (**SQL migration-211** · 함수 **pdf-cover 새로 배포** → SQL · 캐시 20261225b) — PDF 대표 쪽 다시 고르기를 서버에서(코치룸을 닫아도) — 함수 pdf-cover 가 pdfium(WASM)으로 쪽마다 320px 로 그려 208 과 같은 기준(형광펜 · 빨강 · 파랑 펜 손 흔적 · 보라 바탕 18% · 「정답 및 해설」 쪽 뺌) · 최근 달부터 · 그 달 안 수업 중 학생 먼저 / 예약 pdf-cover 5분마다 1 · 4분째(기록 받기 · 미리보기와 안 겹침) · 밤 4 · 낮 3 · 저녁 1번 · 12초씩 나눠 · 546 이 나면 4분째 1번 · 3번 넘으면 30분 쉼 · 하루 약 1,680개 / 서버에서 2번 안 된 PDF 만 밤 브라우저 작업으로 / 직원이 고른 쪽은 건드리지 않음 · 원본 PDF 읽기만 / 확인 SQL check-pdf-cover-1224(서버 · 브라우저 · 하루 처리 · 12월) · 시험 e2e235
- 20261225a (**SQL migration-210** · 함수 **king-send 먼저 다시 배포** → SQL · 캐시 20261225a) — 우수자 수상은 그 칸 학생 축하 문자가 실제로 나간 뒤에만 학생 · 학부모 화면에(정밀 분석 · 「내 수상 기록」 · 배지 · 달성 · 카드 링크 · 수업일 12/19 전 수상은 그대로) / 코치룸 「발송 뒤 · 앱 공지 올리기」 줄 — 발송 전엔 [📢 발표 글] · [📷 사진 받기] · [🖼 카드 받기] 회색(발송 후 사용) · [📦 사진 · 카드 한 번에(zip)] · [앱 공지 올림](누가 · 언제) · 안 올리면 다음 날 10시 관리자 번호로 「앱 공지 대기」 / 발표 글 두 상 한 글(이름 · 외부용 이유 · 축하 한 줄) / 확인 SQL check-king-visible-1224 · 시험 e2e234
- 20261224h (**SQL migration-209** · 함수 **king-send 먼저 다시 배포** → SQL · 캐시 20261224h) — 기프티콘 발송 실패 「기프티콘 이미지를 읽지 못함」 — king-send cardImage 가 실패 단계(저장소 읽기 · 크기 · 솔라피 업로드 응답 코드 · 메시지)를 남김(예전엔 빈 값) / 문자용 mms 이미지가 휴대폰 캡처 원래 크기(세로 2000px 넘음)라 솔라피 MMS 첨부가 막힌 것으로 봄(수상 카드 1080 × 1350 은 됨) → 가로 1000 · 세로 1440 · 200KB 안으로 새로 만듦(원본 orig/ 그대로 · 새 경로 mms2/ · 코치룸 보관함을 열면 예전 장 자동으로 다시 만듦 · mms_v 2 인 장만 보냄) / 이미지 문제로 못 보내면 그 장은 다시 만들기 · 학생은 「상품권 대기」 → 다시 만들면 자동으로 이어서(같은 학생 두 번 안 감) / 수상자 줄 기프티콘 실패 칸 [기프티콘 다시 보내기](원장 · 두 번 눌러 확인 · 축하 문자는 다시 안 보냄 · 이미 받은 칸은 막음) / 보관함 [이미지 시험(솔라피 업로드만)] · [예전 이미지 시험] · [상품권 문자 시험(원장 번호 1통 · 장은 소모 안 함)] · 시험 e2e233
- 20261224g (**SQL migration-208** · 함수 **sub-view 다시 배포**(먼저 해도 됨) → SQL · 캐시 20261224g) — PDF 제출물 대표 쪽이 「정답 및 해설」 쪽으로 나오던 문제 — 원인: 코치룸 브라우저(assets/sub-view.js)가 AI 가 고른 쪽이 없으면 앞 12쪽 중 어두운 점(r+g+b < 360)이 가장 많은 쪽을 대표로 골라, 보라 바탕으로 인쇄된 해설 쪽이 뽑힘 / 새 기준: 쪽마다 320px 로 그려 형광펜(노랑 · 주황 · 연두 · 분홍) · 빨강 · 파랑 펜 색만 「손 흔적」으로 셈(보라 · 검정 · 회색 인쇄는 안 셈) · 보라 바탕 비율 18% 이상이거나 머리글에 「정답 및 해설」 · 「1일 1코칭의 힘」이면 대표에서 뺌(모든 쪽이 그러면 빼지 않음) · AI 쪽은 해설 쪽이 아니고 손 흔적이 가장 많은 쪽의 절반 이상일 때만 / 코치룸 크게 보기(레포트 미리보기 · 오늘 제출물 · 학생 카드)에서 PDF 「‹ 쪽 · n / N쪽 · 쪽 ›」 넘겨 보기 + [이 쪽을 대표로](page_by staff · AI · 밤 작업이 다시 바꾸지 않음 · 학생 화면에는 막대 없음) / 이미 만든 대표 쪽(1/1 부터) 다시 고르기 — 코치룸이 열려 있을 때 밤 22시 ~ 아침 7시 · 5분마다 4분째 0 ~ 29초에만 하나씩(기록 받기 · 사진 미리보기와 겹치지 않게 · 최근 것부터 · 3번 안 되면 그만 · 원본 PDF 는 읽기만) · 진행 수는 설정 창 · 확인 SQL check-pdf-cover-1224 · 시험 e2e232
- 20261224f (**SQL migration-207** · 함수 **king-send 먼저 다시 배포** → SQL · 캐시 20261224f) — 기프티콘 항상 켜짐 · GS 상품권 이미지(보관함) 고정 · 부족하면 충전 안내 후 이어서 보냄. ① 원장 설정의 「기프티콘 자동」 스위치 · 기프티쇼 선택지 · 상품 코드 칸 없앰(서버 king_send_cfg_set 도 gift_auto = true · gift_mode = box 로만 저장). ② 보낼 때 보관함에 보낼 이미지가 없으면 그 학생 기프티콘은 「상품권 대기」(king_sends gift = wait · 예전처럼 skip 으로 끝내지 않음) · 축하 문자 · 카드는 그대로 · 그 순간 관리자 번호(없으면 원장 시험 번호)로 「[마라톤국어 알림] 상품권 이미지가 부족합니다. 충전해주세요. (대기 n명)」(같은 날 같은 글 한 번 · king_gift_alerts). ③ 코치룸 기프티콘 보관함에 이미지를 저장하면 king-send gift_fill(직원)이 상품권 대기 학생에게 오래 기다린 순으로 바로 보냄(아침 8시 ~ 밤 10시) · 예약 king-send(5분마다)도 대기 학생 + 보낼 이미지가 있으면 부름(아침 9시 ~ 밤 10시 → 밤에 올리면 아침 9시). 그래도 남으면 같은 알림. ④ 미리 알림 — 반의 두 칸 검수 완료(시험 문자) 때 보낼 수 있는 장수 < 이 반에 필요한 장수 + 이미 대기 학생이면 같은 글. ⑤ 코치룸 반 칸 「🎁 상품권 대기 n명 — 충전하면 자동 발송」 · 학생 줄 「🎁 상품권 대기」 · 보관함 요약 「상품권 대기 n명」 · 관리자 목록 「🎁 상품권 대기 — 충전하면 자동 발송」. ⑥ 최근 30일 「보관함에 보낼 기프티콘 없음」으로 끝난 줄은 상품권 대기로 되돌림. 확인 supabase/check-king-gift-1224.sql(남은 장수 · 대기 수 · 가장 오래 기다린 시간 · 오늘 알림 · 이름 · 번호 없이). 시험 e2e231.
- 20261224e (**SQL migration-206** · 함수 **king-send 먼저 다시 배포** → SQL · 캐시 20261224e) — 우수자 발송 흐름 · 조교 검수 완료 → [발송하기] / 2시간 뒤 자동. ① 칸마다 [조교 검수 완료](예전 「다시 확인 완료」 대신 · 매주 모든 칸 필수 · 이번 주 없음 칸 포함 · 승인 전 칸은 못 누름 · 다시 판정 중이면 못 누름 · 누가 언제 표시 · [검수 취소]) · 예전 「다시 확인 전」 칸은 검수 완료 때 새 근거로 고정본 교체. ② 칸의 수상자가 바뀌면(승인 · 승인 풀기 · [이 학생으로 바꾸기] · 이번 주 없음 · 자동 승인) 트리거가 그 칸을 「조교 검수 전」으로 · 학생이 바뀌면 그 칸 시험 문자 기록은 old…(새로 나감). ③ 반의 두 칸이 모두 검수 완료되면 원장 시험 번호(없으면 관리자 번호)로 시험 문자(수상자마다 · 카드 첨부 · 「자동 발송 예정 12/24 14:05」 · 검수 직후 코치룸이 king-send kick 으로 바로 · 카드는 검수 뒤 30분까지 기다리고 그 뒤엔 카드 없이 · 밤 10시 ~ 아침 8시면 아침 8시에) → [발송하기](확인창 → 바로 학생 · 학부모 축하 문자 + 카드 + 기프티콘 · 밤 10시 ~ 아침 8시는 막음 · 보류여도 보낼 수 있음) 또는 마지막 검수 2시간 뒤 자동(밤 10시 ~ 아침 8시에 걸리면 아침 9시 · [보류]면 안 감 · 보류 풀면 그때부터 2시간 · 자동은 원장 설정 스위치를 따르고 시험 문자가 나간 뒤에만) · 코치룸 반 칸에 「조교 검수 n/2 · 시험 문자 · 자동 발송 예정 · 남은 시간」. ④ 월 11:00 시험 · 12:00 전원 발송 고정 예약 없앰 → 예약 king-send 5분마다(할 일이 있을 때만 함수 · king_flow_any) · 3주 안의 주는 월요일을 놓쳐도 나감 · 관리자 목록은 반마다. ⑤ 검수 독려 — 예약 king-nudge 매일 10:00 · 16:00 · 선정 뒤 월요일 10:00부터 검수 안 끝난 반 이름을 관리자 번호로 「[마라톤 코치룸] 이번 주 우수자 조교 검수 대기: … — 검수 완료하면 바로 발송됩니다」(같은 때 한 번 · 학생에게는 안 감). ⑥ 보낸 칸은 바꾸기 · 승인 풀기 · 이번 주 없음 · 검수 취소 불가(king_pick · king_skip 도). ⑦ 12/19 6칸은 「조교 검수 전」으로 시작(예전 시험 문자 기록 old…). 발송 계획 · 수동 발송도 검수 전이면 보류. 확인 supabase/check-king-flow-1224.sql(반마다 검수 · 시험 문자 · 자동 발송 예정 · 보류 · 보냄 · 이름 없이). 시험 e2e230.
- 20261224d (**SQL migration-205**(204 다음 · 함수 배포 없음) · 캐시 20261224d) — 앱 기록 받기 · 끝난 반 학생 밀림(굶주림) · 경고 문자 기준. 현상: 지금 반 학생은 모두 1시간 안에 받는데 끝난 반 학생 26명은 다음 차례(next_try)가 지나도 못 받음(가장 오래 12/04) · 경고 문자는 이 학생들까지 세어 「24시간 넘게 못 받은 학생 26명」. 원인: 받을 차례(app_sync_due) 순서가 지금 반 먼저라 받기 함수(목록 앞부터 시간 안에서만)가 매 회차 지금 반에서 시간을 다 씀. ① app_sync_due — 회차마다 끝난 반 몫 3명(20시간 넘게 못 받은 학생 중 가장 오래된 순 · 3번 넘게 못 끝낸 학생은 뒤)을 목록 맨 앞에 · 나머지는 예전 순서 그대로(지금 반 1시간 안 받기 유지) · 돌려주는 목록 순서 고정 · 기록(app_sync_due_log)에 old_pick · late24 는 지금 반만 · old_late24 따로. ② _app_sync_old — 끝난 반 학생 수 · 다음 차례 지난 수 · 2일 넘게 밀린 수(마지막 받기 + 하루 · 결산 전용 7일 보다 2일 넘게) · 가장 오래 받은 날. ③ 경고 문자 app_sync_watch — 「24시간 넘게 못 받음」은 지금 반 학생만 · 끝난 반은 2일 넘게 밀린 학생만 둘째 줄(지금 반 경고가 없으면 끝난 반 한 줄만 late_old) · 종류마다 하루 한 번 이하 · 8 ~ 21시. ④ 코치룸 오늘 동기화 상태 — 「지금 반 앱 기록 갱신 늦음 n명」 · 「끝난 반 밀림 n명」 따로 · 말풍선에 끝난 반 학생 수 · 다음 차례 지난 수 · 가장 오래 받은 날(app_sync_late 에 old · old_due · old_late · old_oldest). ⑤ SQL 205 실행 때 밀린 끝난 반 학생은 다음 차례를 지금으로 · 끝내지 못한 횟수 0. 확인 supabase/check-app-sync-1224.sql(지금 반 1 · 24 · 48시간 · 끝난 반 다음 차례 지난 수 · 2일 넘게 밀림 · 가장 오래 받은 날 · 끝난 반 몫 · 오늘 경고 문자). 시험 e2e229.
- 20261224c (**SQL migration-204**(203 다음 · **함수 king-pick 을 먼저 다시 배포한 뒤** 실행 — 먼저 실행하면 예전 king-pick(v6 · 작은 미리보기)이 다시 판정해 비용만 나감) · 캐시 20261224c) — 우수자 판정 · 작은 미리보기 대신 큰 사진으로. 현상(v6 · 12/19 예비고2): 답 읽기는 정상인데 54장 중 20장이 D — AI 답이 readable false · 「판별 불가」. 원인: 첫 판정에 600px 미리보기(3장 합쳐 약 120KB)를 보내 손글씨를 못 읽음 · 큰 사진(1280px)은 앞 5명 다시 판정에만 써서 첫 판정에서 D 가 된 학생은 다시 볼 기회가 없음. ① 판정 v7(king-pick JUDGE_V 7) — 사진(image)은 처음부터 앱 큰 사진(/api/hub/thumb 긴 변 1400px JUDGE_W · 원래 작은 사진은 원본 크기 그대로 · 안 되면 원본 3.7MB 까지 · 그래도 안 되면 미리보기 · 원본은 읽기만) · PDF 는 그대로 문서 · 첫 판정이 큰 사진이면 앞 5명 큰 사진 다시 판정은 하지 않음. ② D 를 둘로 — 「D 빈 페이지」(blank · 학생이 거의 안 씀)와 「D 판별 불가」(unread · 글씨는 있는데 못 읽음) · 판별 불가 사진은 그 장만 긴 변 2000px(ZOOM_W · 안 되면 원본)로 한 번 더 판정(king_ai_runs kind zoom) · 그래도 판별 불가면 그대로(빈 페이지로 바꾸지 않음) · 근거 표 pages k unread · kc u · 코치룸 「D 빈 n · D 판별 불가 n」. ③ 한 요청 한도 — 학생 사진 6장 · 12MB(REQ_IMGS · REQ_KB) 넘으면 나눠 보내고 결과를 이어 붙여 상 다시 계산(PDF 문서는 첫 묶음). ④ 비용 기록은 그대로(king_ai_runs · 판정 1번 = thumb/pdf 한 줄 · 판별 불가 다시 보기 = zoom 한 줄 · kb). ⑤ 이번 주 12/19 — SQL 204 는 예비고2 반만 먼저 다시 판정 차례 · supabase/check-king-page-big-1224.sql(반마다 A · B · C · D 빈 페이지 · D 판별 불가 · 판정 실패 · D 비율 · 한 명당 비용 · 한 명당 kb) 확인 뒤 supabase/king-page-redo-rest-1224c.sql 로 나머지 두 반 · 6칸 발송 보류(recheck)는 그대로. 시험 e2e228.
- 20261224b (**SQL migration-203**(202 다음 · **함수 king-pick 을 먼저 다시 배포한 뒤** 실행 — 먼저 실행하면 예전 king-pick(v5)이 같은 오류로 다시 판정해 비용만 나감) · 캐시 20261224b) — 우수자 페이지 판정 · 실제 AI 답 읽기 오류 수정. 현상: 202 뒤 12/19 재판정에서 페이지 대부분이 D(빈 페이지 · 0점)로 저장(AI 는 답했는데 코드가 답을 페이지에 잇지 못함). 원인: 학생 사진 이름표가 「사진 1」뿐이고 번호 없는 「예시」 사진 8장 + 고친 페이지가 같은 요청 앞에 섞임 → AI 가 예시까지 세어 번호를 매기거나(9 · 10 · 11) · 0부터 · 칸 이름을 바꾸면 n 으로 못 찾은 페이지를 D 로 채움 · wrote 칸이 빠지면 A · B 를 D 로 내림. ① 판정 v6(king-pick JUDGE_V 6) — 학생 사진마다 「학생 사진 P1」 · 예시마다 「예시 R1」 이름표 · 답 photos 의 page 칸에 P1 로 받음 · 번호만 온 답(1부터 · 0부터 · 예시 포함 번호) · 칸 이름이 다른 답(photo_pages · id · type · written …) · 순서만 맞는 답도 읽음 · 예시(R) 답은 버림. ② 답에 없거나 읽을 수 없는 페이지는 D 가 아니라 「판정 실패(fail)」(근거 표 pages k fail · kc f · 상 계산에서 빼고 · 모두 실패면 conf unseen) → 다음 돌 때 그 학생 다시 판정(AI_TRIES 번까지 · 2분마다 돈이 새지 않게) · wrote 가 빠지면 AI 가 고른 종류를 믿음(false 일 때만 내림 · 손글씨가 있으면 C · 없으면 D). ③ AI 답 모양 king_ai_runs.raw — 학생 정보 없이(이름표 수 「R8 P3 D0」 · 칸 이름 · 종류 · 번호 · 점수 · 글 칸은 글자 수만 · 8000자까지) · err 「판정 실패 페이지 n」. ④ 코치룸 — 페이지 종류 「판정 실패(다시 봄)」 · 종류 수에 「판정 실패 n」. ⑤ 이번 주 12/19 — SQL 203 은 3개 반 중 반 이름 순 첫 반만 먼저 다시 판정 차례 · supabase/check-king-page-fail-1224.sql 로 D 비율 · 판정 실패 · 비용 · 답 모양을 본 뒤 정상이면 supabase/king-page-redo-rest-1224.sql 로 나머지 두 반 · 6칸 발송 보류(recheck)는 그대로. 시험 e2e227.
- 20261224a (**SQL migration-202**(201 다음 · **함수 king-pick · king-send · king-card 를 먼저 다시 배포한 뒤** 실행 — 먼저 실행하면 예전 king-pick 이 12/19 주를 예전 방식으로 다시 판정해 비용만 나감) · 캐시 20261224a) — 우수자 판정 · 대안 근본 수정. 원인: 판정이 사진 묶음 전체를 한 번에 보고 매겨서 문제가 인쇄된 풀이 페이지(지문 밑줄 · 메모 · O/X 채점)도 「지문 장악 yes」로 승인까지 감 · 대표 사진은 근거 페이지가 아니라 첫 사진 · 승인된 칸은 [승인 풀기]만 있고 대안은 AI yes 학생만. ① 판정 v5(king-pick JUDGE_V 5) — 페이지(사진 한 장 · PDF 한 쪽)마다 먼저 종류: A 지문 장악(인쇄된 문제가 없는 박스 페이지에 학생이 구조 · 요약을 직접 씀) · B 오답정리(틀린 문제를 다시 따져 이유 · 근거를 글로 · 문제 인쇄 페이지 옆이어도 됨) · C 풀이만(O/X · 정답 표시 · 밑줄 위주 → 어느 상에도 안 셈) · D 빈 페이지 · 판별 불가 · 페이지마다 printed_q · hand · wrote · score 를 받고 코드 규칙을 덧씌움(인쇄된 문제가 보이면 A 아님 → C · 직접 쓴 글이 없으면 A · B 아님) · 지문장악왕은 A 페이지만 · 오답정리왕은 B 페이지만으로 점수 · conf(그 종류 페이지가 없으면 no) · 가장 좋은 장 = 근거 페이지. 판정 예시 king_refs 8장(종류마다 4장) + 선생님이 고친 페이지 4장. ② 근거 — 대표 사진(fid · 카드 · 카드 페이지)은 그 상의 근거 페이지 · 근거 표 칸 v · evd(「12/18 사진 2」 · 그 날 낸 사진 순서) · pages(12장 · 종류 · 점수 · 선생님 고침) · kc(A · B · C · D 수) · 보고서 · 대안 · 카드(사진 아래) · 카드 페이지에 「근거: …」. ③ [대안 보기] — 모든 칸(승인 전 · 승인 후 · 이번 주 없음) · 승인을 풀지 않아도 · 원장 · 조교 · 그 주 제출한 반 학생 전부 점수순 · 「AI 추천만」(기본) / 「전체」 · 학생마다 근거 페이지 사진 · 점수 · 페이지 종류 수 · 다른 상 수상 경고 · [이 학생으로 바꾸기](king_swap · 승인 풀기 없이 바로 · 누가 언제 king_swaps · 승인 고정본도 새 학생 · 한 학생 한 상은 경고 창만 · 이미 학생 · 학부모에게 보낸 칸은 막음 · 이미 시험 발송한 칸이면 이전 시험 기록을 old… 로 돌려 「🔁 다시 시험 발송 필요」 · 다시 시험 전에는 12시 자동 발송 보류) · [사진 넘겨 보기](그 주 제출 전부 · 근거 페이지부터 · ← → · Esc · 원본은 sub-view 로 읽기만) · 페이지마다 [A · B · C · D] 종류 고치기 · 빠른 「지문 장악 아님」 / 「오답정리 아님」(king_page_fix · 근거 표 바로 반영 · 그 학생만 2분 안에 다시 판정 · 고친 종류를 알려 주고 · 다음 판정 예시로). 교체하면 카드를 새 학생으로 다시 만들고 발표 글 · 발송 대상도 새 학생. ④ 이번 주(12/14 ~ 18 · 토 12/19) — SQL 202 가 3개 반을 새 방식으로 다시 판정 차례에 넣음(근거 표 갱신 · 지우지 않음 · 승인된 줄 그대로) · 승인된 6칸은 「⏸ 다시 확인 전 — 발송 보류」(king-send 시험 · 실제 · 기프티콘 · 월요일 자동 포함 · 코치룸 수동 발송 king_sms_check recheck) · 다시 판정이 끝난 뒤 사람이 [다시 확인 완료](king_recheck_ok · 고정본을 새 근거로 · 카드 다시) · 새 판정과 승인이 안 맞으면 「⚠ 새 판정과 안 맞음」. ⑤ 확인 supabase/check-king-page-1223.sql(반 · 상별 A · B · C · D 페이지 수 · 승인 학생 근거 페이지 종류 · 어긋난 칸 수 · 이름 없이). 시험 e2e226.
- 20261223b (**SQL migration-201**(200 다음) · 함수 king-pick · king-send 다시 배포 · 캐시 20261223b) — 우수자 보고서 근거 사라짐 근본 수정. 원인: 사진 · 점수가 king_weeks.candidates(1명) · spares(2명)에만 있어서, 다시 판정으로 순서가 바뀌거나 [바꾸기]로 그 3명 밖의 학생을 승인하면 보고서에 사진 「—」 · 0점 · 카드에 사진 없음(12/14 ~ 18 주 6칸 중 5칸). ① 근거 표 king_evidence — 그 주에 판정한 학생 전부 · 상 종류마다(사진 · PDF 쪽 · fid · 점수 · 이유 · conf · 판단 방식) · king-pick 이 단계마다 king_evidence_save(고치기만 · 지우지 않음 · AI 로 본 근거는 안 본 근거로 덮지 않음 · 사진 칸은 빈 새 값으로 지우지 않음). ② 승인 고정본 king_weeks.pick_ev — 트리거가 승인되는 순간([승인] · [바꾸기] · 다른 학생 고르기 · 월요일 자동 승인) 그 학생 근거를 고정 · 사진 있는 고정본은 다시 계산이 있어도 그대로 · 사진 없던 고정본만 나중 근거로 채움 · 코치룸 candOf = 고정본 → 전체 근거 → 후보 · 예비(사진 있는 것 먼저). ③ [바꾸기] — 예비 2명만이 아니라 그 상 확인된(yes) 학생 전부를 점수순으로(사진 크게 보기 · 점수 · 판단 방식 · 이유) + 남은 예비 · 「다른 학생 고르기」에 📷 사진 있음/없음 · 고른 학생도 근거 사진이 보임. ④ 발송 — 승인 학생 사진(그 종류 사진 · 쪽 그림)이 없으면 「📷 사진 없음 — 발송 보류」(보고서 · 축하 문자 칸 · 자동 발송 목록 · 카드 칸) · 코치룸 시험 · 실제 발송 버튼에서 빠짐 · sms-send 확인 king_sms_check nophoto · king-send 자동(11시 시험 · 12시 문자 · 기프티콘) 그 줄 보류 · 관리자 목록에 「사진 없음 — 발송 보류」 · 카드는 사진을 못 받으면 만들지 않음(사진 없는 카드 금지) · 카드 판 3(사진 있는 카드만) — king_send_plan 은 판 3 카드만 첨부(예전 판 카드는 코치룸을 열면 사진 넣어 다시 만듦). ⑤ 카드 페이지(king_link_get · 함수 king-card 그대로) 같은 근거(고정본 → 전체 근거 → 후보 · 예비 · 사진 id 없으면 쪽 그림). ⑥ 근거 채우기(AI 없이) — 다시 판정 차례 king_redo.mode 'ev' · 원장 [근거 다시 채우기](king_ev_req) · 이미 있는 판정 기억(다시 판정 결과 · 「다시 볼 것」 표시여도)을 그대로 써서 근거만 저장 · 새 AI 는 승인된 학생 중 판정 기억이 아예 없는 학생만(비용은 king_ai_runs · 💰 줄) · 초안 · 예비 · 확인 여부 · 승인은 그대로 · 12/19 주(12/14 ~ 18)는 SQL 201 이 바로 차례에 넣음(2분마다 예약 king-redo 가 한 반씩). ⑦ 확인 supabase/check-king-evidence-1223.sql(이번 주 칸마다 승인 학생 사진 있음/없음 · 점수 · 바꾸기 목록 인원 · 이름 없이). 시험 e2e225.
- 20261223a (**SQL migration-200**(199 다음) · 함수 king-pick · king-card 다시 배포 · 캐시 20261223a) — 주간 우수자 PDF 판정 방식 변경 + 사진 공정성. ① PDF: 코치룸 브라우저(pdf.js)로 쪽 그림을 만들던 방식(PC · 창에 매여 멈춤)을 판정에서 뺌 → king-pick 이 그 주 PDF 를 앱에서 직접 받아(앱 주소만 · 읽기만 · 30초 · 50MB) Claude API 에 **PDF 문서 그대로**(document 블록) 넣어 판정 · 지시문: 손으로 쓴 오답정리 쪽 · 지문 장악 쪽을 찾아 기존 기준 · 예시 사진과 같은 방식으로 · 인쇄된 표지 · 안내 · 해설은 손글씨로 세지 않음 · 판정에 쓴 쪽 번호(pdf_pages · best_doc · best_page) · 학생마다 PDF 5개까지(도전자가 고른 날 먼저) · 한 번에 100쪽 · 20MB 까지 — 넘으면 pdf-lib 로 앞쪽만 잘라 보냄(그림 그리기 없음 · 쪽을 반씩 줄여 용량 맞춤) · 받기 실패 · 한도 초과 · 깨진 PDF 는 이유를 남기고(king_ai_runs pdf_get · 판정 기억 pdfErr) 3번까지 다시 · 못 받으면 쪽 그림 · 대표 그림이 있으면 그것으로 대신 봄 · PDF 만 낸 학생은 빼곡함 자리에 AI 점수(0 점이 되지 않게). ② 큰 사진 다시 판정: 1차(미리보기 약 600px)로 반 · 상마다 앞 5명을 고른 뒤 그 학생 사진을 앱의 긴 변 1280px(api/hub/thumb w=1280 · 안 되면 3.7MB 이하 원본 · 원본은 읽기만)로 다시 판정 · 순위가 바뀌면 새로 든 학생도 · 실패해도 1차 결과는 그대로(2번까지). 판정 버전 v4(예전 v3 판정 · 예시가 바뀐 판정은 다시 봄). ③ 카드: 쪽 그림이 있으면 그것 · 없으면 판정에 쓴 PDF 쪽 링크(후보 칸 pdfp · 카드 링크 pdfs · 카드 페이지 「📄 n쪽 열기 ↗」 · 앱 PDF + #page=쪽). ④ 코치룸 [PDF 쪽 만들고 다시 판정] → **[PDF 포함 다시 판정]**(원장 · king_redo_req) — 서버 차례 king_redo · 예약 king-redo 2분마다 한 반(가져감 표시 5분 · 한 번에 60초 · 창을 닫아도 계속 · 3일 · 200단계 넘으면 멈춤) · 그 주 판정 기억은 「다시 볼 것」(stale) 표시만 · 승인된 줄 · 축하 문자 보낸 줄은 그대로 · 진행(king_redo_stat) 「🔁 n/n반 끝 · 남은 학생」 · 다시 판정 중인 반은 15분 예약에서 빠짐 · 월요일 도전 다시 계산이 한 번에 안 끝나면 이어서(king_due cont). PDF 쪽 그림 만들기는 [PDF 쪽 그림 만들기(선택)](화면용 · 끝나도 다시 판정 안 함) · 코치룸을 열 때 자동으로 20개씩 만들던 것은 뺌. ⑤ 비용: AI 부를 때마다 한 줄(king_ai_runs · 종류 thumb · pdf · big · pdf_get · 토큰 · 비용 · 쪽 · 잘림 · 실패 이유 · 학생 이름 없음 · 120일) · 코치룸 「💰 PDF 1개 평균 · 큰 사진 1명 평균 · 미리보기 1명 · 이번 주 쓴 돈 · 예상」(king_cost_week — PDF 1개 = (PDF 포함 판정 평균 − 미리보기 판정 평균) ÷ PDF 수). ⑥ 12/14 ~ 18 주: 코치룸에서 12/19 주 [PDF 포함 다시 판정] → 끝나면 supabase/check-king-pdf-1219.sql(반 · 상마다 1순위 바뀜 · 후보 바뀐 수 · 새 판정 · PDF 그대로 · 큰 사진 · PDF 받기 실패 · 비용). 시험 e2e224.
- 20261222n (**SQL migration-199**(198 다음) · 함수 king-pick · king-send 다시 배포 · 캐시 20261222n) — 🙋 우수자 도전. 러닝노트 홈 「🙋 도전하기」(그 주 우수자 대상 반 · 온라인 마라톤 학생만 · 주소 #코드/challenge) — 그 주(월~금) 오답정리왕 · 지문장악왕 중 하나 + 그 주 자기 과제 날짜(낸 날만 · 여러 개 · 미리보기 사진 · 앱 기록 · 앱 달력) + 한 줄(60자) · 한 주 한 번(한 상) · **마감 일요일 밤 12시(월 0시 한국)** · 마감 전 고치기 · 취소 · 학부모 링크는 보기만(hub_challenge_get · save · cancel · 표 king_challenges). 우수자 보고서(king-pick): 도전자는 점수 · 제출 일수와 상관없이 후보 줄에 · 사진 · PDF 쪽 AI 판정을 꼭 함(예시 사진 포함 · 고른 날 사진 먼저) · 결과(순위 · 점수 · 확인 여부 · 초안/예비)를 king_weeks.chal 에 · 토 0시 초안 뒤에 들어온(고친 · 취소한) 도전이 있으면 월 0시 ~ 10시(15분 예약) 그 반만 다시 계산(king_due · chal_at 로 한 번만 · 승인된 줄은 그대로 · 10시 자동 승인 전). 코치룸 보고서: 「🙋 우수자 도전 n명 — 반별 수」 · 반 머리 「🙋 도전 n명」 「🙋 새 도전 n명」(토 0시 뒤 · 조교가 월요일 오전에 봄) · 도전자 목록(상 · 날짜 · 한 줄 · 결과) · 후보 카드 「🙋 도전 · 한 줄」. 안내 문자(king-send · 예약 king-challenge-sms 금 20:00 ~ 20:30 · 스위치 challenge_sms 기본 꺼짐 · 원장 [안내 문자 켜기]): 우수자 보고서 대상 반 학생 전원(학생 번호)에게 「마감: 일요일 밤 12시까지」 + 각자 러닝노트 개인 링크(/me/#학생코드/challenge · 없으면 만듦) · 학생마다 한 번 · 보냄 · 실패 · 번호 없음 기록(king_ch_sends · 번호 뒤 4자리만) · [테스트 발송](원장 · 관리자 번호 · 없으면 원장 시험 번호). 앱 공지: 앱(리플릿)에는 바깥에서 반 공지를 올리는 길이 없음(선생님 로그인 세션만) → 코치룸 [앱 공지 문구 복사] · 필요한 API 는 docs/replit-notice-request.md. 시험 e2e223.
- 20261222m (**SQL migration-198**(197 다음) · 함수 배포 없음 · 캐시 20261222m) — PDF 쪽 만들기 멈춤 고침. 현상: 12/14 ~ 18 PDF 149개 중 23개만 쪽 그림 · 원장 [PDF 쪽 만들고 다시 판정]을 눌러도 몇 장만 하고 끝남. 원인: ① 코치룸을 열면 45초 뒤 자동으로 최근 PDF 20개를 그리는데(admin/online-final.js), 그동안 원장 버튼을 누르면 batchPdfPages 가 「이미 하는 중」이라 바로 빈 결과로 끝남(그래서 버튼이 끝남으로 돌아오고 자동 일만 몇 장) ② 고를 때마다 시도 수를 올려 창이 닫혀 끊긴 PDF 도 실패로 셈 → 3번이면 다시 안 고름(이유도 없음). 고침: ① 원장 버튼(force)은 자동으로 하던 일을 지금 PDF 만 끝내게 하고 넘겨받음 · 하루 한 번 · 21일 · 개수 · 시도 수 제한 없이 그 주 쪽 그림 없는 PDF 를 끝까지(누른 뒤 한 번씩 · sub_pdf_take p_force · p_since) ② 가져감 표시 pg_lock(3분 지나면 끊긴 것으로 보고 다시 · 끝나면 지움) · 시도 수는 끝낼 때만(sub_pdf_end) → 창이 닫혀도 다음에 누르면 이어서 · 198 실행 때 이유 없이 「시도 3번」에 걸린 PDF 는 풀어 줌 ③ 실패 이유 pg_err(받기 · 열기(깨짐 · 암호) · 쪽 저장 · 시간 초과 2분 30초) · 진행 상황 sub_pdf_stat(전체 · 끝 · 남음 · 하는 중 · 실패 이유별 · PDF 1개 평균 초) → 버튼 옆 「n/전체 · 실패 n개(이유)」 · 15초마다 고침 ④ 빠르게 — 원장 버튼은 동시에 3개 · 쪽마다 글자 · 선 · 그림 · 주석을 먼저 세어 인쇄만 된 쪽(표지 · 안내 · 인쇄 해설) · 아무것도 없는 쪽은 작은 그림도 안 그림 ⑤ 다 끝나면 이번 주 다시 판정(승인된 줄 그대로)으로 이어짐(그대로). 예전 함수(sub_pdf_batch · sub_pdf_done · sub_pdf_left)도 같은 규칙. 원본 PDF 줄 · 앱 원본은 그대로. 시험 e2e222.
- 20261222l (**SQL migration-197**(196 다음) · **함수 app-sync · sub-view 다시 배포** · 캐시 20261222l) — 동기화 후속 2. 현상: 12/23 새벽 546 WORKER_RESOURCE_LIMIT 5번이 늘 2건씩 같은 시각 · 학생 1명당 받는 양(kbPer) 80 ~ 130KB. ① 546 — 같은 함수를 거의 같은 때 부르는 예약이 둘(app-sync 5분 · app-sync-side :02 — 둘 다 최대 110초 / sub-view 1분에 n1 · n2 — 밤 12장씩)이라 한 일꾼(worker)에서 겹쳐 메모리 · 계산 시간을 나눠 쓰다 일꾼째 죽음(그래서 2건씩). 고침: app-sync 는 한 일꾼 안에서 기록 받기 · 곁일을 차례로(isoTurn · 뒤 일은 기다린 만큼 덜 함) · sub-view 는 한 일꾼 안에서 사진 한 장씩(받기 · 풀기 · 저장) · 계산 시간을 일꾼 전체로 셈(1.2초) · 장수는 그대로. 죽어도 이어서: 기록 받기는 뽑힌 학생 10분 뒤 다시(sync_try) · 미리보기는 가져감 15분 뒤 다시(그대로). ② 회차 기록 fn_runs — 함수 · 일 · 시작 · 단계(곁일: 명단 · 빈 기록 · 옛 기록 · 사진 목록 · 사진 공유 / 기록 받기: 차례 · 묶음마다 / 미리보기: 꺼낼 때마다) · 끝 · 메모리 MB · 3일 · _fn546_guess(546 시각 → 그 앞 150초 안에 시작한 함수 예약 · 끝 기록 없는 회차 함수:일@단계). ③ 받는 양 — kbPer 는 앱 응답만(저장본 읽기 · 저장은 안 셈) · 이제 나눠 기록: kbWin(최근 창 학생) · kbFull(처음) · kbParts(영역 채우기) · prevKb(저장본 읽기) · saveKb(저장 보내기) · partKb(응답 칸별 — 달력 · 강의 · 과제 · 나머지 · 표본 5명) · wide(앱이 범위를 무시한 학생). ④ 앱이 범위를 무시해 달력 · 강의를 전체로 줘도 학생마다 하루 첫 회차만 전체 반영(_fullDay) · 나머지 회차는 범위 안 날짜 · 그 날짜와 범위 안 과제에 걸린 강의 · 과제 기록만(통계는 합친 강의로 다시 셈 · 영역은 저장본) — 전송량 자체는 앱이 줄여야 해서 docs/replit-since-request.md 갱신(parts=history 요청 · 실행 안 함). ⑤ 저장 — 합친 기록 · 가벼운 기록이 저장본과 같으면 그 칸은 그대로(디스크에 새로 안 씀 · 받은 시각 · 다음 차례만 고침 · same 수) · 저장 묶음은 줄마다 한 번만 문자열로. 확인 SQL check-app-sync-1222 28 ~ 32. 시험 e2e221.
- 20261222k (**SQL migration-196**(195 다음) · **함수 app-sync · sub-view 다시 배포** · 캐시 20261222k) — 옛 기록 22명 실패 + 사진 미리보기 밤 가속. 현상 A: 옛 기록 받기(곁일 runOldMonths)에서 같은 학생이 매번 「save: Empty or invalid json」 → 회차를 멈춰(stop) 뒤 21명이 못 받음 · 실패가 기록되지 않아(old_fails 0) 그 학생이 늘 맨 앞. 원인: 과제 제목 · 한마디를 길이로 자를 때(.slice) 이모지가 반쪽만 남으면 JSON.stringify 가 「\udXXX」로 내보내고 PostgREST 가 본문 전체를 거절(PGRST102). 고침: ① rpc 본문을 jsonBody 로 — 짝 없는 반쪽 글자는 �(U+FFFD) · NUL 은 지움(보통 글 · 온전한 이모지는 그대로 · 깨진 게 없으면 손대지 않음) · 모든 rpc 에 적용. ② 저장이 실패하면 그 학생만 작은 실패 줄(old_status fail · old_err 「저장 nKB 이유」)로 남기고 다음 학생으로 — DB 의 old_fails 간격(10분 → … 6시간)으로 같은 학생은 나중에 다시 · 실패 줄마저 안 들어가면 그때만 멈춤 · 회차 기록 err 에 「save(nKB)」 크기. 현상 B: 미리보기 한 회차 장수가 시간대 고정(저녁 3). 고침: ③ app_settings 'thumb_speed' = {day_cap 3, night_cap 12, night_from 23, night_to 7}(한국 시간 · 바꾸면 다음 회차부터) · 앱 한도 안(한 회차 30장 · 한국 18 ~ 24시 7장). ④ 안전장치 — 한 회차에서 두 장 이상 물어본 뒤 평균 응답 2초 넘음 · 실패(시간 초과 · 연결 · 깨짐)가 2장 이상이고 3분의 1 이상 → 그 회차부터 장수 반(남은 것은 시도 수 돌려놓고 1분 뒤) · thumb_slow(15분 · 다시 느리면 1/4 · 바닥 1/8) · 기록 app_sync_runs kind thumb_slow · 회차 결과 kind thumb(꺼낸 수 · 만든 수 · 평균 ms · 장수) · 기존 thumb_pause(앱 꺼짐 · 열쇠 10분 쉼)는 그대로. ⑤ sub_thumb_take 의 오래된 줄 정리도 잠긴 줄은 건너뜀(skip locked · 200줄씩) — 코치룸 [PDF 쪽 만들고 다시 판정](sub_pdf_batch · PDF 줄만) · 하루 한 번 미리보기와 서로 기다리지 않음(미리보기 예약은 사진 줄만 · 앱 /api/hub/thumb · PDF 쪽은 브라우저에서 그림). 확인 SQL check-app-sync-1222 20 ~ 27(옛 기록 멈춤 · 저장 실패 · 6시간 끝남 · 곁일 1시간 저장 실패 · left / 미리보기 남은 수 · 1시간 만든 수 · 평균 ms · 줄임 횟수 · 설정). 시험 e2e220.
- 20261222j (**SQL migration-195**(194 다음) · **함수 sub-view · king-pick 다시 배포** · 캐시 20261222j) — 주간 우수자 PDF 제출도 사진처럼 심사. 현상: sub_files.kind = pdf 는 쪽 나누기 · 잉크 · 판정을 안 해 PDF 로 내는 학생은 후보가 될 수 없었음. 고침: ① PDF 를 쪽마다 긴 변 1280px JPEG 로 만들어 sub_files 에 쪽 줄(kind page · status page · parent_id = PDF 줄 · pg 쪽 번호)로 넣음 — 원본 PDF 줄 · 앱 원본 파일은 그대로(읽기만) · 쪽 그림은 비공개 sub-thumbs(한 장 600KB). 그리는 곳: 코치룸 브라우저(pdf.js 3.11.174 · 이미 PDF 대표 쪽을 그리던 길) — 서버 함수는 그림 도구가 없고 계산 한도(WORKER_RESOURCE_LIMIT)에 자주 걸림 · 앱 서버는 건드리지 않음 · 비용 0. 코치룸을 열 때마다 최근 21일 새 PDF 20개까지(sub_pdf_batch · 같은 PDF 하루 한 번 · 3번 실패하면 그만). ② 쪽 고르기: 작게 그려 잉크 · 글자 · 칠한 선 · 그림 · 필기 주석을 셈 → 필기 주석이나 손 선(80개 이상)이 있으면 필기 흔적 2 · 글자 150자 이상인데 그림 · 손 선 · 주석이 없으면 인쇄만(표지 · 안내 · 인쇄된 해설) → 뺌 · 잉크가 거의 없으면 빈 쪽 → 뺌 · 나머지(스캔 그림)는 1(AI 가 봄) · PDF 하나에 6쪽까지(필기 흔적 → 잉크 순) · 뺀 쪽 수는 PDF 줄 pg_n. AI 지시에 「PDF 쪽도 같은 기준 · 인쇄된 표지 · 안내 · 해설 쪽은 손글씨 없음」 한 줄 → 손글씨 없음 = 빈 페이지(0점). ③ king_report_inputs — 쪽 줄이 있는 PDF 는 PDF 줄 대신 쪽 줄(그 뒤 ink · AI 판정 · 예시 비교는 사진과 같은 단계) · 학생마다 그 주 PDF 수 · 기존 목록(코치룸 학생 · 반 · 러닝노트 hub_sub_list)에는 쪽 줄 안 낌 · 정밀 분석은 status ok 만 봐서 그대로. ④ 코치룸 후보 카드 「📄 PDF 제출」 · 쪽 미리보기 4장까지(sub-view {action:"pages"}) · 보고서에 「📄 이번 주 PDF n개 — 쪽 그림 만듦 · 아직」 · 원장 [PDF 쪽 만들고 다시 판정](그 주 PDF 를 모두 쪽으로 → 이번 주 다시 판정 · 승인된 줄 그대로) · 수상 카드 · 카드 페이지 · 사진 받기도 쪽 그림으로. ⑤ 12/14 ~ 18 주 지금 결과를 king_snap_pdf_1219 에 남김 → check-king-pdf-1219.sql(반 · 상 · 1순위 바뀜 · 바뀐 수 · PDF 후보 수). 시험 e2e219.
- 20261222i (**SQL migration-194**(193 다음) · **함수 app-sync 다시 배포** · 캐시 20261222i) — 앱 기록 받기 후속. 현상: 저장본이 큰 지금 반 학생 95명이 6시간 넘게 그대로 · 그 학생이 뽑힌 회차는 app_sync_runs · net 응답 없이 사라지고 next_try +10분만 남음. 원인(함수 쪽): 193 부터 저장본 있는 학생은 10명씩 저장본 전체를 읽어(app_sync_prev) 합친 뒤 10명을 한 번에 저장 → 큰 학생이 모이면 메모리 · 보내는 양이 커지고 저장 한 번이 실패하면 오류를 잡지 않아 회차 전체가 끝 기록 없이 끝남(어느 한도였는지는 기록이 없어 194 뒤 cron_start 로 확인). 고침: ① 저장본을 통째로 주고받지 않음 — app_sync_prev_cut(오늘 − 125일 뒤 과제만) · 저장 때 그 앞 과제는 DB 안에서 붙임(_app_hist_splice · 최근 2000줄 · recent 10) ② 저장은 900KB씩 나눠 보내고 묶음이 실패하면 한 명씩 · 그래도 안 되는 학생만 save_err(5분 뒤 다시) — 회차는 끝까지 ③ 회차 시작 표시(cron_start) · runList 오류도 끝 기록에 ④ 뽑혔는데 끝내지 못한 횟수 app_records.sync_try — 1번 이상이면 한 명씩 따로 · 맨 뒤 · 3번 넘으면 같은 무리 안에서 뒤로 · 받으면 0 ⑤ 순서: 기록 미반영(주간 우수자) → 지금 반 · 온라인 진행 중 → 가장 오래 안 받은 순 → 종강(결산 전용)만 남은 학생 맨 뒤 ⑥ _parts_keep_list — 새 줄이 모두 영역 정보를 가지면 훑지 않음 · 필요할 때만 한 번 모아 짝 맞춤(결과 같음) ⑦ app-sync-side 빈 기록 다시 받기(app_stale_due) 시간 초과 — 학생마다 날짜 × 과제 줄을 다시 훑던 _note_stale_kinds 를 한 번 모아 세기로 · 3초 넘으면 거기까지 · 본 학생은 그날 다시 안 봄 ⑧ 실행 때 6시간 넘게 「나중에」만 남은 학생 풀고 바로 한 번 부름. 화면(공용 assets/sync-pend.js): 이번 주 칸이 모두 집계 중 · 오늘이면 「아직 과제 시작 전」 대신 「기록 집계 중」(과제 표 · 온라인 이번 주 · SyncPend.weekWait) · 「n월 숙제」에 집계 중인 날 「MM/DD · 집계 중」 줄(SyncPend.monthWait · 개수는 카드만). 확인 SQL check-app-sync-1222.sql 16~19(중간에 죽은 회차 · sync_try ≥ 2 · 저장본 1MB 넘는 학생 · 지금 반 6시간 넘게 못 받음). 시험 e2e218.
- 20261222h (**SQL migration-193**(192 다음) · **함수 app-sync · king-pick 다시 배포** · 캐시 20261222h) — 앱 기록 받기 구조 개편(방법 A). 원인: 학생마다 1년 치를 매번 다시 받음(학생당 약 125KB) + 한 함수가 기록 · 사진 · 옛 기록 · 노트 · 명단을 110초 안에 다 함 → 546 WORKER_RESOURCE_LIMIT · 24시간 넘게 밀림. ① 최근 것만: 저장본이 있는 학생은 `from` = 오늘 − 13일(밤 1 ~ 6시 59일 · [새로고침] 59일)만 받아 `mergeRecent` 로 합침 — 과제는 숙제 id(없으면 제출 시각 + 제목) · 달력은 날짜 · 강의는 (반 id + 반 안 회차)로 덮어쓰기(받은 반 수가 달라 띄움 값이 바뀌어도 반 id 로 저장본 값에 맞춤 · 새 반은 맨 뒤 다음 1000) · 범위 밖 · 범위 안 안 온 것은 그대로 · 통계는 앱이 달력을 범위로 줄였으면 합친 강의로 다시 셈(안 줄였으면 앱 값) · 영역은 저장본 · 제출물 목록은 `mergeSubs`. 저장본이 없는 학생만 수강 시작일부터. 저장본을 못 읽으면 그 묶음은 건너뜀(덮지 않음). ② 일 나누기: 예약 app-sync(5분 · 기록만 · 120명) · 새 예약 app-sync-side(5분 :02 · `job: "side"` — 명단 · 토큰 · 연결 · 빈 기록 · 한마디 · 옛 기록 · 사진 목록 · 사진 공유 · 연결 찾기). ③ app_sync_due: 가장 오래 안 받은 학생 먼저(처음인 학생 맨 앞) · 진행 중인 반 30분 · 지금 반 1시간 · 그 밖 24시간 → 2시간 · 밤에도 받음 · 한 번에 120명(200까지). ④ 화면(공용 assets/sync-pend.js · 러닝노트 · 레포트 · 코치룸 · 정밀 분석 모두): 지난 날 중 마지막으로 받은 날(fetched_at 한국 날짜) 뒤 평일 → 「집계 중」(연회색 · 분모에서 뺌 · 고친 칸은 그대로) · 오늘 칸은 「오늘」 그대로 + 오늘 기록 없고 받은 지 1시간 넘으면 작은 「집계 중」(계산은 예전 그대로) · 내일 이후는 흐린 빈칸 그대로 · 스위치 없음 · 러닝노트 「앱 기록 반영: n분 전」. ⑧ next_try NULL 학생 멈춤 — 받으면 NULL 로 비우던 것(108)이 원인: 그 뒤 시간 규칙만 봐서 결산 전용(7일) · 최종본 멈춤(freeze) 학생이 앱 12월 반을 들어도 안 받음 → NULL = 언제나 지금 차례 · 받으면 다음 차례 시각을 적음(_app_sync_gap) · 앱 기록에 진행 중인 반(cls)이 있으면 지금 반(1시간). ⑩ 주간 우수자 king_week_stale — 금요일 밤 12시 뒤 받은 기록 없는 학생 「기록 미반영」(king_weeks.stale · 후보 ⚠ · 반 줄 「⚠ 기록 미반영 n명」 · 승인된 줄은 그대로) · 받기 맨 앞(app_records.sync_rush) · 12/19 주 지금 결과 king_snap_1219 · 비교 supabase/check-king-1219.sql. 함수 king-pick 도 다시 배포. ⑤ 감시 app_sync_watch(30분 예약 app-sync-watch) — 24시간 넘게 못 받은 학생 20명 초과면 app_sync_alert(late24 · 8 ~ 21시 · 하루 1통). ⑥ 193 실행 때 실패 이유 없는 「나중에」 표시를 풀고 받기를 바로 한 번 부름. ⑦ 실행 기록에 받은 KB(kb · kbPer) · 확인 SQL `supabase/check-app-sync-1222.sql`. 앱 쪽 요청서 `docs/replit-since-request.md`(달력 · 강의도 범위 적용 · 통계는 전체 값 · since).
- 20261219k (**SQL migration-180**(179 다음) · **함수 sub-view 다시 배포(--no-verify-jwt)** · 앱 변경 없음) — 러닝노트 「📊 정밀 분석」(assets/deep.js · deep.css · 캐릭터 assets/chars/deep-maratoni.webp · deep-marabugi.webp). 확정 시안(analysis-proto.html)의 순서 · 문구 · 색 · 움직임 그대로 — ① 제목 한 문장(최강점 · 다음 공략 지점 자동) ② 숫자 카드 4개 ③ 순간 포착(사진 장면 — 질문 장면은 기록을 받지 않아 없음) ④ 올해 필기 갤러리 ⑤ 전체 속 위치 ⑥ 제출 달력 · 레이스 ⑦ 어휘 ⑧ 정답률 흐름 ⑨ 영역 지도 ⑩ 다음 8주 처방. 들어가는 길: 러닝노트 첫 화면 상자 「📊 정밀 분석 보기」 · 주소 #코드/deep · 월간 알림톡용 /me/?c=코드&v=deep(Deep.link · 발송 연결은 아직 없음). 「과제 낸 날」 = 올해 1월 1일 ~ 오늘 · 평일(월 ~ 금) · 앱 달력에서 정시 또는 늦게 낸 날(YearSum · NoteStats 와 같은 셈 · 서버 _deep_stat 도 같은 셈) — 제목 · 카드 · 달력 · 레이스 · 순위 모두 이 값. 분모 = 그 평일 중 과제가 있던 날(면제 · 오늘 아직 안 낸 것 뺌). 180: _deep_stat · deep_peer(해마다 한 줄 · 6시간마다 · 서버만) · hub_deep(학생 링크 · 다른 학생 숫자는 나 빼고 숫자만 · 그해 미리보기 사진 목록(숨긴 사진 뺌) · 장면 = 주간 우수자 판단 사진 먼저, 없으면 앱 지문 장악(tc) · 오답정리(wa) 점수가 가장 높은 날의 가장 빼곡한 사진) · hub_deep_rows(서버만 · 그 학생 사진만). sub-view { action: 'deep', code, ids } — 화면에 보이는 사진만 40장씩 서명. 처방: 최근 석 달 가장 낮은 영역 + 가장 많이 내려간 영역(5%p 이상 · 없으면 두 번째로 낮은) + 최강점(과제가 있던 평일 20일 이상 · 낸 비율 85% 이상이면 꾸준함 · 아니면 가장 높은 영역) · 할 일은 가이드북 영역별 묶음에서 고름 · 목표 = 지금 + (100 − 지금) ÷ 3 (반올림 · 95 넘지 않음). 숨김: 사진 없으면 순간 포착 · 갤러리 · 다른 학생 20명 미만이면 위치 · 순위 · 어휘 4회 미만 · 지문 15개 미만 정답률 흐름 · 영역 2개 미만 영역 지도 · 두 달 미만이면 처방(「두 달 이상 기록이 쌓이면 보여 드려요」) · 기록이 없으면 「기록이 쌓이면 보여 드려요」만. 학생 화면에 빼곡함 · 점수 · AI 말 없음. 움직임 줄이기 설정이면 모두 멈춤. 시험 e2e205.
- 20261219j (SQL 없음 · **함수 king-pick 다시 배포(--no-verify-jwt)** · 앱 변경 없음) — 이번 주 우수자 「AI 답을 읽지 못함」 고침. 원인: AI 답을 글로 받아 첫 { ~ 마지막 } 을 JSON 으로 읽었는데 max_tokens 600 이 한글 이유 · 메모 두 칸에 모자라 답이 잘리면(닫는 } 없음) · 따옴표가 깨지면 통째로 실패 · 실패는 저장돼 다시 안 봄. 이제 report 도구 호출 강제(tool_choice) · max_tokens 1500 · 글 답은 코드 블록 · 앞뒤 문장 벗기고 · 잘린 답은 닫아서 마지막 온전한 칸까지 · 그래도 안 되면 칸 이름으로 하나씩 · 한 칸만 읽히면 그 칸만(나머지 null) · 실패 시 답 앞 200자(숫자 줄 가림)를 int.aiRaw · 예전 실패 기록(fv 없음)은 다시 봄. 시험 e2e203(213) · e2e204(43).
- 20261219f ~ i (**SQL migration-179**(178 다음) · **함수 king-pick · king-send 다시 배포(둘 다 --no-verify-jwt)** · 앱 변경 없음) — 이번 주 우수자. ① AI 판단이 안 돌던 문제: 보고서 길은 AI 키가 없어도 조용히 진행 · 한 번 실패하면 그 주 내내 다시 안 봄 → 둘 다 「사진 없음 · 점수만」으로 보였음. 이제 사진이 있는데 AI 판단이 없으면 mode fail 「⚠ 사진 계산 실패」 · 이유(키 없음 · ai상태 · 계산 중 멈춤)는 내부 근거 · AI_TRIES 2번까지 다시 · 초안 · 예비는 반드시 봄 · [지금 만들기] 끝에 키 없음 알림 · 179 = _king_cand mode fail · king_report_inputs 미리보기 day. ② 지문 장악 정석 = 가이드북(공통 · 비문학 · 소설 · 시가 · 마지막 체크) · 오답정리 3단계 그대로. ③ 오답정리왕 대표 한 장(그 주 앱 오답정리 점수 최고 · 동점 빼곡함 → 늦은 날짜) · 사진 볼 8명 = 꾸준함 순 6명(WILD_KEEP) + 와일드카드 2명(WILD_N · 미수상 우선 · 대표 한 장 점수순) · 내용 확인 · 1 · 2 · 3단계 충실한 와일드카드만 약한(형태만 · 1 · 2단계 부실 · q 실패) 꾸준한 학생 앞 · 나머지 와일드카드는 꾸준한 학생 뒤 · 미수상 우선 · 한 주 한 상 그대로 · int.sub · wild · rep · 사진 = 대표 한 장. ④ 나가는 글 금지 말(BANNED: 빼곡 · 점수 · 정시 · 제때 · 제출 일수 · 순위 · AI · 사진 계산 · 형태만 확인 · 와일드카드) — extOf · reasonOf · king-send extClean 이 기준 칭찬으로 바꿈 · 외부용 이유 저장 막음 · 발표 글 새 형식(기준 두 문장 · 🔍 → 📝) · 카드 · 축하 문자에 같은 기준 문장(STD). 시험 e2e203(199) · e2e204(43) · e2e125(75).
- 20261219e (**SQL migration-176 → 177 → 178** · **함수 king-pick 다시 배포 · king-send 새로 배포(--no-verify-jwt)** · 앱 변경 없음) — 이번 주 우수자 ① 선정 이유 외부용 · 내부용(20261219c · 176): AI 답 { readable · ext_reason · int_note } · 후보마다 mode(내용 확인 · 형태만 확인 · 사진 없음 · 점수만) · ext(발표 글 · 카드 · 문자 · 문자 보내기 전까지 [고치기] · king_weeks.ext) · int(순위 · 건너뛴 학생과 이유 · 수상 이력 king_hist · 다음 차례) — 코치룸 칩 · 「내부 근거 ▾」 · 지문 장악 가이드 문구는 못 찾아 기본 기준. ② 수상 카드(20261219d · 177): [승인] 때 브라우저 canvas 로 1080×1920 PNG + 문자용 720×1280 JPG(200KB 이하) → 비공개 버킷 king-cards · king_card_set · [🖼 카드 받기] 반 전체 카드 · 개인 카드 · 앱 게시 = 글 + 반 전체 카드 1장 + 원본 사진 2장. ③ 자동 발송(20261219e · 178 · king-send): 원장 스위치 king_send_cfg(축하 문자 · 기프티콘 · 상품 코드 · 금액 · 기본 꺼짐) · 예약 king-send 월 11:00~14:50 KST 10분마다 — 11시대 원장 시험 번호로 반마다 1통 · 12시부터 [보류](king_hold) 없고 시험이 나간 반의 승인된 수상자 학생 · 학부모 MMS(카드 첨부 · 14일 서명 링크) · 기프티쇼 비즈(api 0204 · 학생 번호 · 쿠폰 뒤 4자리 기록 · 실패 알림 · 잔액 부족 멈춤 king_gift_stop) · king_sends(줄 · 받는 사람마다 한 번 · 번호 뒤 4자리만) · Secrets GIFTISHOW_AUTH_CODE · GIFTISHOW_AUTH_TOKEN · GIFTISHOW_USER_ID(없으면 「기프티콘 미설정」). 캐시 버전 20261219e. 시험 e2e203 169 · e2e204 39(새) · e2e125 75.
- 20261219b (SQL 없음 · 함수 배포 없음 · 앱 변경 없음) — 「🏆 이번 주 우수자 보고서」 위치를 **「오늘」 → 온라인 탭**으로만(현강 탭에서는 안 보임 · 1월 현강 반 카드 안 「👑 오답정리왕 · 지문 장악왕」 칸과 섞이지 않게). 온라인 탭 이름 옆에 승인 남은 줄 수 배지 「🏆 n」(0 이면 없음 · 현강 탭을 보고 있어도 보임 · 승인 · 바꾸기 · 이번 주 없음 하면 바로 줄어듦). [지금 만들기] · 승인 · 바꾸기 · 복사 · 사진 받기 · 원장 전용 규칙은 그대로. 캐시 버전 20261219b. 시험 e2e203.
- 20261219a (**SQL migration-175**(174 다음) · **함수 king-pick 다시 배포** · 앱 변경 없음) — 이번 주 우수자 보고서 계산 한도 초과(WORKER_RESOURCE_LIMIT) 고침. 원인: 한 번 부를 때 그 주 낸 학생 전원의 미리보기를 학생마다 6장까지 이미지 디코딩(CPU) + AI 8명을 3명씩 동시에 원본 사진 6장(장당 4.5MB까지) · PDF 2개를 통째로 base64(메모리). 고침: ① 사진을 볼 학생 = 정시 · 앱 점수 · 수상 이력으로만 매긴 순서에서 상마다 앞 8명 ② 한 번 부를 때 그중 2명만 · 작은 미리보기 3장을 한 장씩 받아 잉크를 재고 바로 버림 · AI 도 그 미리보기로(원본 · PDF 안 받음 · 동시에 안 함) ③ 잉크는 sub_files.ink · AI 결과는 king_ai_cache(서버만)에 남겨 다음 단계가 이어 씀 · 매 단계 초안 저장 · 남은 학생 수 king_weeks.calc_left ④ [지금 만들기]는 반마다 done 까지 이어 부르고, 15분 예약은 자기 자신을 한 단계씩 불러(단계마다 따로 계산 한도) 끝까지 · 남으면 다음 예약이 이어서 ⑤ 단계가 죽으면 계산 중 표시(-2 · trying)를 다음 단계가 실패로 보고 넘어가고, 그 반은 정시 · 앱 점수로 마무리(finish) · ⚠ 「사진 계산 실패」. 승인 · 이번 주 없음 · 문자 보낸 줄은 그대로. 시험 e2e203 133개 · e2e125 75개.
- 20261218l (**SQL migration-174**(173 다음) · **함수 king-pick 다시 배포** · 앱 변경 없음) — 이번 주 우수자 보고서 다시 만들기 · [지금 만들기]. ① 다시 계산하면 승인 안 된 초안(open · none)만 덮어씀 — 승인됨 · 이번 주 없음 · 축하 문자 보낸 줄은 후보 · 사진 · 이유까지 그대로(king_report_save). ② 토요일 0시(KST) 전에 미리 만든 보고서는 0시 자동 실행이 그날 제출분까지 넣어 다시 만듦(승인 안 된 줄이 남은 반만 · king_due). ③ 코치룸 보고서 자리 원장만 [지금 만들기] — 이번 주(월 ~ 금 · 주말이면 그 주) 대상 반(king_report_targets · 원장만)을 끝까지 하나씩 king-pick {action:calc, report:true} · 함수도 원장 · 대상 반만 받음. 시험 e2e203 117개.
- 20261218k (SQL 없음 · 함수 배포 없음 · 앱 변경 없음) — 「이번 주 우수자 보고서」 [📢 발표 글] 을 실제 앱 글 양식 그대로(제목 「📢 N월 국어마라톤(n주차) - 지문장악왕 & 오답정리왕 발표」 · 카카오채널 안내 3줄 · 「📢지문 장악왕 & 오답정리왕 발표!!」 소개 · 🏅오답정리왕 · 🔍 지문 장악왕 1 + 1명 · ♂️ · 🔥 기준 · 3단계) · 「이번 주 없음」인 상은 이름 줄만 뺌 · 두 상 모두 없으면 [복사] 없음 · [📷 사진 받기] 파일 이름 실제 앱처럼 「학생이름.png」(두 수상자 이름이 같으면 「학생이름_상이름.png」 · PNG 가 아니면 브라우저에서 PNG 로 바꿈 · PDF 는 .pdf). 시험 e2e203 99개.
- 20261218j (**SQL migration-173** · **함수 king-pick · sms-send 다시 배포** · 앱 변경 없음) — 「이번 주 우수자 보고서」(온라인 월별 마라톤 반 · 오답정리왕 · 지문장악왕 · AI 보고서 → 사람 승인). 새로 만들지 않고 기존 「이번 주 왕 뽑기」(king_weeks · 099 · 101 · 118 · king-pick)를 넓힘 · 현강 반 동작 그대로. 순서: ① 함수 **king-pick** · **sms-send** 를 먼저 전체 바꿔 Deploy(Verify JWT 설정 그대로 · 새 함수는 173 전에도 예전처럼 돎) → ② migration-173 SQL(다시 실행해도 안전 · 끝 확인 표 8줄 모두 true) — SQL 을 먼저 돌리고 예전 king-pick 이 남아 있으면 15분 예약이 토요일 보고서 줄을 예전 방식(1~3위)으로 채울 수 있음. ① 대상 = 코치룸 관리 대상 반(clsManaged · 「N월 · N-M월 · 썸머 · 윈터」 + 마라톤 · 약점 · 체험 · 수능특강 등 빼고 · 그 달만 · `_king_live`) · 한 주 = 월 ~ 금 · 토요일 0시(KST)가 지나면 15분 예약(king-pick)이 반마다 보고서를 만듦(한 번에 2반 · 반이 많으면 30분 ~ 1시간). 예전 온라인 「월요일 · kings_on」 길은 안 씀. ② 후보 점수 = 정시 제출 꾸준함 50(가장 중요) + 앱 두 점수 15(100 이 흔해 보조) + 사진 빼곡함 20(미리보기 sub-thumbs 잉크 면적 · 코치룸 PDF 대표 쪽 고르기 inkOf 와 같은 셈 · 반에서 가장 빼곡한 학생 = 100% · 한 번 잰 값은 sub_files.ink) + AI 15(오답정리 1단계 「나의 생각」 · 2단계 「해설지의 생각」 필수 · 3단계 「행동 기준」 가산 · 손글씨를 못 읽으면 빼곡함 · 정성 형태 · 앞선 8명만 · 이름 안 보냄). 순서 = 기준(정시 60% · 점수 50 · 오답정리 1 · 2단계) → 한 번도 안 받은 학생 → 가장 오래전 수상자 → 점수 · 수상 이력은 두 상 합쳐 학생 기준(반이 바뀌어도 · `_king_last` · 보기 king_awards). 반마다 초안 1 + 1 · 예비 2 + 2 · 같은 학생 두 상 금지 · 한 줄 이유 · 이상 표시(100점인데 사진 흔적 거의 없음 · 0점인데 빼곡함 · 채점 전 n건 · 반려 n건 · 미리보기 없음) · AI 키가 없거나 실패해도 보고서는 만듦. 「우수 질문」(kind question)은 칸만. ③ 코치룸 「오늘」 맨 위(현강 · 온라인 탭 모두) 「🏆 이번 주 우수자 보고서」 — 반마다 사진 · 이유 · ⚠ · [승인] [바꾸기](예비 또는 반 학생 · 수상 이력) [이번 주 없음] · 조교 · 원장 모두 · 승인 전엔 학생에게 아무것도 안 나감 · 반 카드 「👑」 칸(현강)은 그대로. ④ 승인 뒤 — 러닝노트 「우수 오답정리」 · 「우수 지문 장악」 칸 맨 위에 내 수상 기록 · 배지(hub_king_mine · 승인된 것만) + 내 점수 흐름(주마다 월 ~ 금 평균 · 6주) — 「앱 연결 준비 중」 문구 대신 · 「우수 질문」 칸은 그대로. [🎉 축하 문자 보내기] — 자동 발송 없음 · 학생 본인 번호만 · 원장님 번호 시험 발송 먼저(24시간 안) → [실제 발송](확인 창) · 밤 9시 ~ 아침 8시 막음 · 하루 한도는 기존 문자 장치 · 보낸 상은 다시 안 보냄 · sms-send purpose "king" 은 king_sms_check 통과 뒤 온라인 반(발송 꺼짐)에도 · ⚙ 문구(기본 「[마라톤스터디] {이름} 학생, 이번 주 {상이름}으로 선정됐어요! …」). ⑤ [📢 발표 글] 「📢 N월 국어마라톤(n주차) - 지문장악왕 & 오답정리왕 발표」 · 1 + 1명 · 기준 두 줄 · 기프티콘 안내 [복사] · [📷 사진 받기](파일 이름 「학생 이름_상이름」) — 조교가 앱 주말 칸에 붙여 넣음. 시험 e2e203(시계와 함께 97개 · 가짜 솔라피 · 가짜 AI · 실제 발송 없음).
- 20261218i 시험 정리 3 (README 만 · 앱 코드 · SQL 그대로) — 남은 시험 9개(e2e20 · 31 · 41 · 50 · 73 · 77 · 120 · 127 · 163)의 실패는 모두 일부러 바꾼 화면이었다: 20261217e(팀 피드백 · 이모지 줄임 · 「다음부터 바로 열기」 · 「아직 올라온 영상이 없어요」 · 레포트 「지난주 과제」 원형 3개 · 평일만 · 「10/14 주간 레포트」 · 내 필기 한 줄 안내) · 20261217g(과제 탭 「전체 누적」 없음) · 20261217h(「내 정보」 탭 모두에게) · 20261218e(「마지막 로그인」 없음). 「📱 홈 화면에 추가하는 법」 버튼은 그대로 있고 📱 만 화면에서 빠짐 · 실수로 빠진 기능 없음. 시험 폴더(로컬 git)에서 검사를 지금 화면에 맞추고 「20261218 시험 정리 — …」 주석 · 시험 시계와 함께 9개 모두 통과
- 20261218h 시험 정리 2 (앱 동작 · SQL 그대로 · 설명서 글자 한 곳) — 「날짜 문제」로 보이던 실패는 시험을 시험 시계 없이(`node e2eNN.mjs`) 돌려서 생긴 것이었다(`runall.cjs` 는 `--import ./clock.mjs` 로 화면 · PGlite 를 2026-10-16 에 맞춤). 날짜로 깨지던 시험 16개(e2e20 · 31 · 39 · 41 · 43 · 50 · 67 · 72 · 73 · 77 · 95 · 120 · 124 · 127 · 163 · 192)가 맨 위 `import './clock.mjs'` 로 스스로 시계를 불러와 어느 날 어떻게 돌려도 같은 날짜 · e2e39 에 바꿔 끼웠던 2027 날짜는 원래대로. 시험 폴더는 로컬 git(원격 없음). 설명서 「링크는 등록하자마자」의 「로그인 불가 · 반 없음 / 학생 번호 없음」 → 「반 없음」 · 「학생 번호 없음」. 남은 실패는 날짜가 아닌 화면 · 문구 변화(시험 폴더 커밋 메시지 · 이 줄 아래 보고 참고): e2e20 · 31 · 41 · 50 · 73 · 77 · 120 · 127 · 163
- 20261218g (**SQL migration-172** · 160 · 163 · 170 먼저 · 함수 배포 없음) — 결산 「1월 신청 문자(광고)」 탭에도 「지금 수강 중 학생 보기」(이번 달 수강 중인데 1월 결제를 안 한 학생에게). 직접 체크한 학생만 보낼 대상에 · 기본은 아무도 안 고름(탭을 바꾸면 체크 비움) · 1월 반에 이미 있는 학생은 「1월 반 이미 등록」으로 체크 못 함 · 이미 받음 · 번호 없음 · 숙제 기록 없음 · 밤 · 하루 한도 · 잔액 확인은 그대로. 수강 중 학생용 문구 — 설정 smsTplNow(학생 · 학부모) · ⚙ 「신청 문자 — 지금 수강 중 학생용」 칸 두 개(변수 · (광고) · 무료수신거부 규칙 · 미리보기 · 강점 없음 대체 줄은 일반 신청 문자와 똑같이 · 비우면 일반 신청 문자 문구 · [일반 문구로]) · 화면 YearSum.smsTplMix = 서버 _yearend_sms_text_n(새 · 10칸 · 170 _yearend_sms_text_s 는 이것을 수강 중 아님으로). 서버가 수강 중 학생을 아는 길 = 163 「수강 중 직접 선택」 기록(yearend_pick · 같은 직원 · 15분 안) — 화면이 시험 발송 · 보내기 직전에 남김(kakao-send 는 학생 id 만 넘겨 함수 배포 없이) · 다시 보내기는 그 묶음의 key. 문자 key 일반 s · p / 수강 중 sn · pn(시험 발송 따로 · 「먼저 시험 발송: 학부모용(수강 중)」) · 시험 발송은 수강 중 문구 견본도 강점 있음 · 없음 따로 · 확인 창 「수강 중 학생 n명 포함(… · 수강 중 학생용 문구)」 · 보낸 기록 「수강 중 직접 선택 n명」은 신청 문자 묶음도(yearend_pick_batches). 시험 e2e202(새) 64 · e2e194(신청 문자 칸 검사를 새 동작으로) 35 · e2e200 30 · e2e190 27 · e2e188 57 · e2e185 118 통과
- 20261218e 시험 정리 (앱 코드 · SQL 그대로 · marathon-hub-tests 의 시험 파일만) — 공용 입구를 닫은 뒤 옛 동작(반 · 이름 + 번호 8자리 로그인 · /s/ 주소 · 「학생 입구 주소 복사」 · 「마지막 로그인」 · 내 정보 휴대폰 수정 · 「로그인 불가」 · 「아직 로그인 안 한 학생만」)을 기대하던 검사를 새 동작 검사로: /s/ 는 안내 한 줄만 · 서버 안 부름 · 기억된 코드는 그대로 열기 · 입구 rpc 는 closed · 손님 실행 권한 없음 · {러닝노트주소} = 받는 사람 개인 링크 · 링크 없으면 nolink 로 안 보냄 · 필기 · 복습 문자도 링크 없으면 안 보냄 · 학교 · 학년 · 휴대폰은 학생이 보내도 무시. 고친 시험 e2e26 · e2e39 · e2e41 · e2e50 · e2e55 · e2e67 · e2e72 · e2e73 · e2e77 · e2e94 · e2e95 · e2e192(지운 검사마다 「20261218e 시험 정리」 주석 한 줄) · 함께 e2e185(hub-home 맨 위 칸 6곳 · 20261217h) · e2e195(me/index.html 은 <script ?v=> 줄끼리 순서). 통과: e2e26 54 · e2e55 21 · e2e94 83 · e2e185 118 · e2e195 65 · e2e201 33. 남은 실패는 공용 입구와 관계없는 날짜 문제(시험 시계 10/16 · 화면 · 서버 일부는 진짜 오늘): e2e39 · e2e41 · e2e50 · e2e67(1) · e2e72(1) · e2e73(1) · e2e77 · e2e95 · e2e192(1)
- 20261218e (**SQL migration-171** · 함수 배포 없음) — 러닝노트 공용 입구(/s/ · 반 · 이름 고르기 + 번호 뒤 8자리 로그인) 닫음. 학생 · 학부모는 개인 링크(레포트 · 결산 링크)와 마라톤 앱 안 러닝노트 상자로만. /s/ 는 「선생님께 받은 개인 링크나 마라톤 앱으로 들어와 주세요 · 문의 010-2599-9055」 한 줄만(이 기기에 기억된 러닝노트 코드가 있으면 그대로 열어 줌 — 홈 화면 앱 · 예전 필기 문자 링크 · 서버는 부르지 않음). 서버 student_entry_classes · student_entry_names → 빈 목록 · student_login → 늘 closed · anon · authenticated 실행 권한 거둠. 「내 정보」 — 「로그인 비밀번호(번호 뒤 8자리)와 같아요」 문구 · 번호 바꿈 확인 뺌 · 학교 · 학년 · 내 휴대폰 번호는 보기만(me_info_save 도 이 셋은 그대로 둠 · 코치룸에서만) · 목표 대학 · 선택과목 · 모의 등급 · 학원 · 하고 싶은 말은 그대로 입력. 문자 칸 {러닝노트주소} = 받는 사람의 개인 링크(학생 → 학생 링크 · 학부모 → 학부모 링크 · 없으면 「링크 없음」으로 빼고 안 보냄 · 서버 sms_prepare = 화면 sms.js · welcome.js). 수업 끝 필기 · 복습 문자(_note_prepare) — 개인 링크 없는 학생은 안 보냄(예전 /s/?note= 링크 없앰). 「입구 안내」 문구가 예전 8자리 글이면 개인 링크 글로. 코치룸 — 명단 위 「학생 입구」 줄 → 「러닝노트 개인 링크」 줄 [개인 링크 문자 보내기](학생 입구 주소 복사 · 「로그인 안 한 학생만」 거르기 뺌) · 「로그인 불가」 → 「반 없음」 · 「학생 번호 없음」 · 상담 카드 「마지막 로그인」 뺌 · 「내 정보 채워 주세요」 문자는 #{링크} · 문자 칸 설명 · 설명서(guide) 고침. 시험 e2e201(새 · 33) 통과 · e2e195 64 통과(me/index.html 주석 순서 검사 1개는 원래 실패 · 이번과 관계없음)
- 20261218d (**SQL migration-170** · 160 먼저 · 함수 배포 없음) — 결산 1월 신청 문자(광고) 문구에 강점 변수 {강점영역} {강점정답률}(숫자만 · 「정답률 {강점정답률}%」처럼). 값은 결산 숫자 yearend_stats.strong(알림톡 #{강점}과 같은 「영역(정답률 n%)」) 그대로. 쓸 수 있는 강점 = 영역 이름 있음 · 기타 · 분류 없음 아님 · 광고로 보일 말(_yearend_bad · BAN) 없음 · 정답률 70% 이상 — 아니면 「{강점영역}」 또는 「{강점정답률}」이 든 줄 전체를 학생 「{이름} 학습자님, 올해 쌓은 기록은 레포트에 그대로 남아 있습니다.」 · 학부모 「{이름} 학생 학부모님, {이름} 학생이 올해 쌓은 기록은 레포트에 그대로 남아 있습니다.」로. 서버 _yearend_sms_strong · _yearend_sms_text_s(새 9칸 · 예전 8칸 _yearend_sms_text 는 강점 없이 부르는 껍데기 · 160 을 다시 실행해도 이름 겹침 없음) = 화면 YearSum.smsStrong · smsText(10번째 칸 strong) 글자까지 같음. _yearend_prepare_core(159 본문 그대로) 문자에 x.strong · 시험 발송은 강점 있음 · 없음 견본 따로 한 통씩. 결산 창 ⚙ 문구 미리보기는 강점 변수를 쓰면 있음 · 없음 둘. 시험 e2e200(새 · 30) · e2e190 통과(e2e185 의 hub-home 맨 위 칸 개수 검사 1개는 20261217h 부터 실패 · 이번과 관계없음)
- 20261218c (**SQL migration-169** · 함수 배포 없음) — 앱 기록 받기 자동 복구 + 스스로 못 고칠 때만 원장 문자. 10분마다(:03 · :13 …) 예약 'app-sync-heal' → app_sync_heal(): ① 5분 예약 'app-sync' 가 없거나 꺼져 있으면 167 과 같은 명령으로 다시(_app_sync_schedule) ② app_sync_due_log 최근 30분 3번 중 2번 이상 「지금 반 1시간 밀림 > 0 인데 picked 0」(또는 busy) · 낮인데 20분 넘게 부름 없음 → 실패 이유 없는 「나중에 받기」 표시 풀기 · 오래 남은 잠금(idle in transaction 2분 넘음) 정리 · app-sync 바로 한 번 더(_app_sync_kick) ③ 고를 수 있는 밀린 학생 40명 넘으면 한 번에 80명(app_settings 'app_sync' cap · app_sync_due 는 받기 함수가 넘기는 60 대신 cap) · 40명 이하면 40 ④ 한 학생 연속 실패는 트리거로 그 학생만 10분 → 30분 → 2시간(만료 24시간 그대로) ⑤ app_sync_heal_log(숫자 · 코드만 · 3일). 원장 문자 — 1시간 넘게 ㉠ 받기 함수 기록 없음(함수 오류 · 시간 초과) ㉡ 받기는 도는데 모두 실패(앱 서버 응답 없음) ㉢ 지금 반 10명 이상 6시간 넘게 밀림(기타) → 원장 시험 번호(_copy_phone)로 「[마라톤 러닝노트] 앱 기록 자동 복구 실패 · 밀림 n명 · 원인 추정: … · 코치룸 확인」 · 하루 1통 · 풀리면 「해결됨」 · 21 ~ 08시 보류 · 새벽 1 ~ 7시 판단 안 함 · 번호 없으면 안 만듦(nophone 기록). 발송은 note-remind 매분 사본 길: copy_due 를 _copy_due_base 로 이름 바꾸고 감싸 app_sync_alert 줄(LMS)을 얹음 · copy_record 가 결과 표시(배포 없음). app_sync_due_log 시각 = 부른 시각(p_now). 직접 해 보기: select public.app_sync_heal(); · select public.app_sync_alert_test();. 코치룸 「오늘」 앱 기록 갱신 늦음 옆 「최근 자동 복구: HH:MM ○○」(늦음 없으면 2시간 안 복구만). 시험 e2e199(새 · 37)
- 20261218b (SQL · 함수 배포 없음) — 결산 링크(?y=) 맨 아래 마라토니 · 마라부기 카드 문구를 학생 상태별로. 지금 수강 중(결산 보기 yearOnly · 결산 도구 「지금 수강 중」과 같은 기준: 코치룸 현강 반 또는 앱 반 이번 달 · 다음 달)이면 「지금처럼 쭉 달리면 돼.」 · 「n일 동안 쌓은 힘으로, 이름, (다음 해)년도 같이 달리자!」(학부모 「지금처럼 꾸준히 달리면 됩니다.」 · 「… (다음 해)년에도 함께 달리겠습니다.」) · 그만둔 학생(반 정보 · 앱 반 목록을 다 받았는데 지금 반 없음)은 예전 「멈춘 자리에서 다시 출발하면 돼.」 그대로 · 판정 못 함(반 정보 오류 · 앱 기록 없음)은 중립 「올해도 정말 잘 달렸어.」 · 「n일 동안 쌓은 힘은 그대로 남아 있어.」. hub.js yearNow → ctx.yearNow → hub-home.js → YearView.model(now) → year-view.js endHtml 한 곳(개인 링크 · 앱 상자 같은 코드 · 코치룸 미리보기는 결산 화면을 띄우지 않음 그대로). 휴대폰 시험 test_yearend1218(새 · 5)
- 20261218a (**SQL migration-168** · 함수 배포 없음 · 화면 없음) — 긴급: 167 실행 뒤에도 5분 자동 받기가 「due 0」(받을 학생 0명)으로 끝나 지금 반 학생 49명이 하루 넘게 갱신 안 됨. 받기 함수(app-sync)는 app_sync_due 를 그대로 부르고 students 수를 due 로 씀(따로 세지 않음) → 빈손은 SQL 쪽: ① 잠금 pg_try_advisory_xact_lock 이 잡혀 있으면 기다리지 않고 {busy, students: []} — 함수는 busy 를 버려 「due 0」만 보임(SQL 편집기에서 여러 문장을 한 번에 돌리며 app_sync_due 를 부르면 그동안 자동 받기가 빈손 · 그 부름은 40명에게 「10분 뒤」 표시도 남김) ② 실패 이유 없이 미래에 남은 「10분 뒤」 표시 ③ 결산 전용 7일 간격이 지금 반보다 먼저 ④ 반 이름 글자 그대로 비교. 고침: 후보 한 곳 _app_sync_cand(지금 반 = 공백 · 대괄호 · 괄호 · 가운뎃점 · 대소문자 무시 · 기본 반 + 함께 듣는 반 · 지금 반은 최종본 검사 없음 · 지금 반 간격 30분 · 1시간이 결산 전용보다 먼저 · 실패 이유 없는 먼 미래 표시 무시 · 실패 학생은 기다림 그대로) · app_sync_due 는 잠금을 최대 20초 기다림(못 잡으면 busy) · 지금 반 먼저 · 가장 오래된 순 · 40명 · 밤 쉼 · 퇴원 제외 그대로 · 부를 때마다 숫자만 app_sync_due_log(3일) · 새 app_sync_due_peek()(세기만 · 표시 안 남김 · 직원 · SQL 편집기) · app_sync_late 도 같은 후보. 주의: select count(*) from app_sync_due(…) 는 jsonb 한 줄이라 늘 1. 시험 e2e198(새 · PGlite · 지금 반 3개 · 147명 중 49명 3일 전 → 40명 · 둘째 9명)
- 20261217h (SQL · 함수 배포 없음) — 러닝노트 현강 · 인강 홈 통일(개인 링크 · 앱 상자 같게 · 숫자 계산 · 기능 그대로). 현강 홈도 인강과 같은 틀: 보라 학생 카드(이름 · 「마라톤 n일째 · Lv.n」 · 🔥 n일 연속) → 이번 주 평일 5칸(◀ 지난주 · 칸 누르면 그날 활동 · hub.js weekFrontHtml 그대로) → 「이번 주 n일 중 n일 제출」 → 바로가기 카드(같은 카드 규칙 · 카드 전체 누름 · 오른쪽 위 ›). 현강 바로가기 4개: 현강 공지(레포트 탭 「선생님 공지」 칸까지) · 주간 레포트(「12/12 레포트」 · 안 본 레포트면 NEW) · 필기 올리기(학부모 · 미리보기는 「수업 필기」 · 영상 · 필기 탭) · 모의고사(탭이 있을 때만) · 선 아이콘(app-look.css). 홈에서 뺀 것 — 프로필 카드 2칸(연속 제출 · 총 제출) · 어두운 「내 학습 분석」 칸 · 「이번 주 퀘스트」 · 레포트 · 모의고사 · 영상 줄 카드. 프로필(Lv · XP · 숫자 칸 「지금까지 낸 날」 하나 · D-day) · 내 배지 · 완주증 · 학습 분석(자세히 보기 · 지난주 리캡) · 능력치는 지우지 않고 「내 정보」 탭 맨 위로(paintSide · 같은 부품 · 같은 id · 아래는 계정 정보 MeInfo · 현강 화면이면 학부모 · 미리보기도 내 정보 탭). 내 정보 숫자 칸은 현강 · 인강 같게(지금까지 낸 날 하나). 앱 상자 접힘은 현강 · 인강 같은 모양 그대로. 시험 e2e137 · e2e140 · 휴대폰 test_home1202 기대값만 고침
- 20261217g (SQL · 함수 배포 없음) — 러닝노트 과제 · 달력 탭 정리(개인 링크 · 앱 상자 같게 · 숫자 계산 · 기능 그대로 · 보여 주는 것만). 과제 탭: 「이 수업 과제」 원형 3개만(「과제 n/n일 · 영상 n/n일 시청 · 정시 n일」 줄 · 표 오른쪽 「n/n일 제출 · 시청」 · 「n/n 수업 레포트와 같은 기간」 없음 · 제목 옆 ⓘ) · 맨 아래 「전체 누적(시작일부터)」 줄 없음 · 「차시별 진도」 「이 기간 숙제」 「눌러서 펼치기」 안내 없음(펼치기 그대로) · 표 줄 머리 📝 🎬 → 글자 「과제」 「영상」(app-week.js · 코치룸 미리보기도) · 날짜별 「영상 ✓ 시청」 · 「영상 시청」 칸 이모지 없음. 달력 탭(온라인): 노란 안내 상자 없음(기호 설명은 「n월 날짜별 과제 · 영상」 제목 옆 ⓘ 그대로) · 「n월 과제 요약」 숫자 줄 없음(appBlockHtml noCounts) · 완주 꼬리표 · 완주 구간 막대 · 구간 완주 배지 · 오늘 지문 완료 · 연속 숫자 주황 → 보라(#7858FE · 상태 색 그대로) · 📖 🎉 🌿 🏅 🏁 🔥 없음 · 구간 글 짧게 「완주」 · 「~12/20」 · 「12/21 시작」(코치룸 직원 글은 그대로). 시험 e2e58 · e2e149 기대값만 고침
- 20261217f (**SQL migration-167** · 함수 배포 없음) — 앱 기록 받기가 지금 반 일부 학생에게 며칠씩 멈추던 것. 원인: app_sync_due(157)가 「order by … onl …」로 온라인 반만 듣는 학생을 늘 맨 뒤에 두고 한 번에 40명만 골라, 현강 · 끝난 반 학생이 40명 넘게 밀려 있으면 지금 온라인 반 학생은 차례가 오지 않음(빈 기록 다시 받기 · 직원 [새로고침]으로만 가끔 받음). 고침: 새 _app_cur_classes(지금 반 = 보관 안 함 · 종강일 안 지남 · 온라인은 최종본 없음 · 앱 기간 끝 + 3일 안 · 현강은 이번 주나 지난주 수업) · 지금 반 먼저 그 안에서 가장 오래 전에 받은 학생부터 · 간격 지금 반 + 이번 주 수업 현강 30분 · 그 밖 지금 반 1시간 · 끝난 반 · 반 없음 하루 · 결산만 7일 · 퇴원은 받지 않음 · 40명 · 잠금 · 밤 1~6시 쉼 · 실패 다시 시도 · 최종본 제외 그대로 · 5분 예약(app-sync) 다시 걸기. 코치룸 「오늘」 반 카드 오른쪽 위 「과제 … 기준」 옆 작은 빨간 글 「앱 기록 갱신 늦음 n명」(지금 반 학생 중 6시간 넘게 못 받은 수 · 마우스를 올리면 24시간 넘음 · 마지막 자동 받기 시각 · 최근 1시간 횟수) · 자동 받기가 30분 넘게 안 돌았거나 예약이 꺼지면 「자동 받기 멈춤」 · 새 함수 app_sync_late(직원만 · 숫자만) · 5분마다 · 167 전이면 안 보임. 점검(읽기만) supabase/check-app-sync-1217.sql(예약 · 실행 기록 · 응답 · 지금 반 갱신 상태 · 문의 2건 12/15 · 16 칸). 시험 e2e197(새 · PGlite)
- 20261217e (SQL · 함수 배포 없음) — 팀 피드백 「러닝노트 화면 정리 + 평일만」(개인 링크 · 앱 상자 같게 · 숫자 계산 · 기능 그대로 · 보여 주는 것만 줄임). ① 평일만 — 이번 주 칸 · 달력 · 레포트 「지난주 과제」 표 · 진행 중 칸 · 앱 상자 칸 · 우수자 달력 · 결산 달력 · 코치룸(오늘 화면 학생 칸 · 반 한눈에 학생 × 날짜 · 온라인 반 날짜별 제출률 막대)에서 토 · 일 칸 없음(셈은 원래 평일만 · 숫자 같음) · 토 · 일 앱 상자는 「오늘 과제 →」 없음. ② 기호 설명은 카드 제목 옆 작은 ⓘ(새 assets/tip.js · window.InfoTip — 코치룸 admin/tip.js 의 window.Tip 과 이름 · 속성(data-info) 겹치지 않게). ③ 홈 — 「이번 주 n일 중 n일 제출」 한 줄 · 바로가기 제목 · 아래 버튼 없음(카드 전체 누름 · 오른쪽 위 >) · 학생 카드 배지 수 없음(🔥 연속 그대로). ④ 내 정보(배지 탭 · 현강 홈 프로필) — 「Lv.n 이름 · 마라톤 n일째」 · 막대 + 「다음 레벨까지 n XP」 + ⓘ 한 줄 · 숫자 칸 하나(지금까지 낸 날 · 현강은 🔥 연속 + 총 제출) · 「누적 기록」 최장 연속 n일 · 내 배지 0개면 「아직 받은 배지가 없어요」 · 레포트 탭 아래 배지 칸 안 그림. ⑤ 레포트 — 「12/12 주간 레포트」 · 「지난주 과제」 원형 3개 + 평일 표 + ⓘ(합계 줄 · 누적 줄 · 오른쪽 합계 없음 · 칸 누르기 그대로). ⑥ 수업 필기 올리기 — 이름 · 회색 한 줄 「필기만 찍어 주세요 · 얼굴 X」 · 버튼 이모지 없음 · 빈 경우 「아직 올린 필기가 없어요」 · 연결 실패만 「다시 시도」. ⑦ 맨 아래 — 「마라톤국어 드림」 Pretendard 600(손글씨 글꼴 안 받음) · 「루틴이 점수를 만든다」 · 문의 · 카카오 · 「다음부터 바로 열기 [기억] [이번만]」 · 「다른 학생 · 나가기」. ⑧ 제목 · 버튼 앞 이모지는 화면에서 뺌(새 assets/note-tidy.js · 🔥 남김 · 누르는 칸은 안 건드림) · 꾸밈 노랑 · 주황 → 보라(카카오 노랑 · 과제 상태 색 그대로).
- 20261217d (SQL · 함수 배포 없음) — 러닝노트 앱 디자인 통일 + 앱 상자 펼친 상태 기본 + 가벼움. ① 앱(마라톤 앱 원본 읽기만) 디자인 값으로 겉모양만 — 새 assets/app-look.css(/me 에서만 · 개인 링크 · 앱 상자 같게): 앱 보라 #7858FE · 캐릭터 카드 거의 단색 보라 · 흰 카드 모서리 18px · 옅은 그림자 0 2px 10px rgba(0,0,0,.05) · Pretendard · 글자 간격 -0.025em · 제목 16/600 · 좌우 여백 20px · 카드 사이 12px · 탭은 이모지 대신 옅은 색 원(30px) + 선 아이콘 SVG(고정 글자 없음) · 고른 탭 보라 바탕 흰 글씨 · 안 고른 탭 #737380(앱 #999 는 흰 바탕 대비 2.8:1 이라 4.7:1 로) · 홈 바로가기 카드는 아래 굵은 테두리 없이 흰 카드 + 옅은 원 선 아이콘 · 버튼 모서리 14 · 알약 20 · 숫자 · 문구 · 기능 그대로. ② 앱 상자(?embed=app&compact=1): 바깥 투명 · 머리글 없음 · 좌우 여백 0 · 처음부터 펼침(오른쪽 위 작은 「접기 ▴」) · 접으면 지금 접힌 모양 · 접은 상태만 이 폰에 기억(localStorage mhub.ah.fold=1 · 못 쓰면 펼침 · 코드 · 이름 안 넣음) · 현강 학생 접힘에도 이번 주 7칸 + 「오늘 과제 →」(앱 과제 기록 calendar 로) · 높이 메시지 120ms 묶기 · 탭 누른 뒤 0.7초 줄지 않게 · 탭(홈 바로가기 카드 포함)을 누르면 부모에 새 메시지 { type: 'hub-home-scroll' }(상자 맨 위로 · 앱이 무시해도 됨 · docs/app-home-embed.md) · ready · 3초 · 창 보류 그대로. ③ 개인 링크는 연한 배경 · 머리 그대로 + ①만. ④ 가벼움: 앱 상자는 분석 · 배지 칸을 그 탭을 열 때 그림 · 레포트 누적 추이 · 내 배지는 레포트 탭 열 때 · 지난 레포트 · 수업 레포트 · 지난 공지는 최근 5개 + 「N개 더 보기」(개인 링크도) · 캐릭터 카드 그림 maratoni-s.png(256px 10KB · 예전 512px 134KB) · 숨은 그림(머리 로고 · 아바타) lazy · 서버 주소 미리 연결(preconnect) · ?app= 이면 머리(스타일 파일보다 먼저)에서 열쇠 확인 → 학생 코드 받는 즉시 p_code 하나짜리 서버 함수 15개를 미리 부름(창 메모리에만 · hub.js rpc · app-home-link open 이 한 번씩 꺼내 씀 · 열쇠 확인 한 번만 · config.js 는 머리로 옮김). 앱 상자 ready(가짜 서버 · CPU 4배 느리게): 크롬 Slow 4G 처음 열기 인강 9.1 → 7.0초 · 현강 9.0 → 7.6초 · 다시 열기(파일 캐시) 약 4~5초 / Lighthouse 느린 4G 처음 4.2 · 5.3초 · 다시 열기 2.0 · 2.9초(3초 안) — 처음 펼침은 긴 현강 홈(2,100px)을 바로 그려서 접힘 시작보다 그리기 시간이 늚. 시험 e2e195(1217d 7) · mobile test_apphome1216(1217d 6 · 예전 접힘 시험은 접어 둔 폰으로) · test_lite1204(탭 · 카드 모양 새 값)
- 20261217c (**SQL migration-166** · 함수 배포 없음) — 빈 기록 문구를 서버 상태값으로 정확히. 원인: hub_app_record 가 받아 둔 기록이 없으면 이유와 상관없이 null(받기 app-sync 는 이미 앱에 그 학생 기록이 없으면 app_records.fail_reason=user_notfound · fail_at 을 남김). 새 함수 hub_app_state(p_code) → none(연결 없음 · 공유 링크 만료 · 퇴원) / pending(since 연결 시각 · tried 마지막 시도) / empty(user_notfound · 시각) / ok · 상태만(번호 · 이유 글자 · 기록 없음) · hub_app_record 는 기록 있을 때 state 칸만 더함(null 그대로). 화면(hub.js emptyKind · 개인 링크 · 앱 상자 같게): 받은 기록이 없을 때만 상태 함수 · none 「아직 앱 기록과 연결되지 않았습니다…」 · pending 「앱 기록을 불러오고 있어요…」(연결 뒤 10분 넘으면 empty) · empty 또는 받았는데 제출 0건 「아직 받아 온 과제 기록이 없습니다.」 · 166 전이면 예전 판정 · 앱 학생번호로만 연결된 학생 개인 링크 한계 해결. 앱 상자 「펼치기 ▾」를 보라 카드 안 배지 알약 줄 오른쪽 끝 알약으로 · 카드 아무 곳이나 눌러도 펼침(칸 · 오늘 과제 → 는 앱 이동 그대로) · 빈 기록 문구는 카드 바로 아래 작은 회색 한 줄. 시험 e2e196(새) · e2e195 · mobile test_apphome1216(1217c 11)
- 20261217b (SQL · 함수 배포 없음) — 앱 상자 3안: 접힌 상태(?embed=app&compact=1 처음 화면)를 한 줄 요약 대신 러닝노트 홈 보라 캐릭터 카드(hub-home.js heroHtml 그대로 · HubHome.heroHtml · id 뺌 · 앱 상자 안에서만 조금 작게) → 이번 주 7칸(오늘 · ✕ → hub-home-go 그대로) → 「오늘 과제 →」(오늘 칸 있을 때만) + 「펼치기 ▾」 · 칸 없는 학생은 카드 + 펼치기 · 예전 한 줄 요약(이름 · Lv · 🔥) 없앰 · 펼치면 접힘 묶음 숨기고 「접기 ▴」만(카드 두 번 안 나옴) · 높이 hub-home-height · ready · 3초 · 창 보류 그대로 · 접힘 높이 360 · 430 폭 221px(칸 있음) · 200px(칸 없음) · 249px(제출 0건 문구) · 개인 링크 그대로. 시험 e2e195 · mobile test_apphome1216(1217b 6)
- 20261217a (SQL · 함수 배포 없음) — 러닝노트 빈 기록 문구를 셋으로(개인 링크 · 앱 상자 같은 문구 · hub.js emptyKind): 연결 없음 「아직 앱 기록과 연결되지 않았습니다. 궁금한 점은 카카오톡 채널 jh국어연구소로 문의해 주세요.」 · 연결됐지만 아직 못 받아 옴 「앱 기록을 불러오고 있어요. 잠시 뒤 다시 확인해 주세요.」 · 제출 0건 「아직 제출한 과제가 없습니다. 오늘 과제부터 시작해 보세요.」 — 가르는 값: 받아 온 기록(hub_app_record · 앱 함수) 있음/없음 · 제출 수(history · 달력 정시 · 지각) · 연결 표시(app.linked = 앱 공유 코드 · 앱 상자 ?app= 서명) · 링크 만료는 연결 없음 · 불러오기 실패는 예전 [다시 시도] · 한계: 앱 학생번호로만 연결된 학생을 개인 링크로 열면 「아직 못 받아 옴」을 가를 값이 없어 연결 없음(서버가 둘 다 null). 홈 · 기록 탭 · 현강 과제 탭 · 앱 상자 요약 줄. 앱 상자 다듬기 — 펼치면 요약 줄은 「접기 ▴」만 · 바깥 연보라 배경 모서리 16px · 접힌 요약 폭 = 앱 카드 폭(iframe 안 바깥 여백 0) · 개인 링크 모양 그대로. 시험 e2e195 · mobile test_apphome1216(1217 빈 문구 4)
- 20261216f (SQL · 함수 배포 없음) — 앱 홈 러닝노트 상자를 「과제로 이끄는」 모양으로. ?embed=app&compact=1 이면 처음엔 한 줄 요약(이름 · Lv. · 🔥연속 · 이번 주 칸 ● ▲ ✕ 오늘 · 「오늘 과제 →」(오늘 과제가 있고 안 냈을 때만) · 「펼치기」) · 펼치면 지금의 러닝노트 전체(탭 포함) · 「접기」 · 높이 바뀔 때마다 hub-home-height · ready 는 그대로 · 접힌 동안 뜬 창(레벨 업 등)은 펼칠 때 다시. 앱 상자 안에서 이번 주 칸 「오늘」 · ✕ · 「오늘 과제 →」를 누르면 부모 창에 hub-home-go{to:homework, date}(받는 곳 규칙 그대로) · 개인 링크는 예전처럼 그날 활동. assets/app-home-link.js · .css 만 · 앱 쪽 명세 docs/app-home-embed.md(오늘 과제 맨 위 그대로 · 상자는 그 아래 compact=1 · hub-home-go → 오늘/그 날짜 과제 화면 · 못 찾으면 숙제 탭). 시험 e2e195 · mobile test_apphome1216
- 20261216e (**SQL migration-164** · **새 함수 app-home-link 배포 · 비밀값 APP_HOME_LINK_SECRET**) — 마라톤 앱 학생 홈 맨 위 「내 러닝노트」 상자 통로. 앱 서버가 {앱 학생번호, 만료 5분}에 서명한 일회용 주소 /me/?app=h1.<번호>.<만료>.<서명>&embed=app 로 iframe → 함수 app-home-link 가 서명 · 만료 · 한 번만 씀을 확인하고 그 학생의 학생 링크 코드만 돌려줌(실패는 모두 「없음」) · 코드는 러닝노트 창 메모리에만(주소 #/보기 · 기억 안 함 · 서명은 주소창에서 바로 지움) · ?embed=app 이면 러닝노트 탭을 머리 밑으로(앱 아래 메뉴와 안 겹침) · 나가기 · 링크 없이 바로 열기 · 홈 화면에 추가 · 공유 · 바닥 글 숨김 · 다 뜨면 부모 창에 postMessage hub-home-ready{height} · 높이 바뀌면 hub-home-height · 실패 hub-home-fail(받는 곳 marathonstudy.com · www · *.replit.dev 만). assets/app-home-link.js · .css · hub.js(메모리 코드 · ?app= 없으면 예전 그대로) · 앱 쪽 명세 docs/app-home-embed.md. 개인 링크 · 앱 모드(?e=) · 코치룸 · 결산 그대로. 시험 e2e195 · mobile test_apphome1216
- 20261216d (**SQL migration-163** · 함수 배포 없음) — 결산 창 「지금 수강 중 학생 보기」(결산 알림톡만 · 처음엔 접힘). 이번 달 · 다음 달 반에 있어 빠지던 학생을 원장이 직접 체크한 학생만 보냄(저절로 고르지 않음 · 기본 고르기 · [오늘 보낼 만큼 고르기]도 안 고름) · 이름 검색 · 학생마다 낸 날 · 정시 제출률(정시로 낸 평일 ÷ 숙제가 있던 평일) · 정답률(③ 때 yearend_rate 에 저장) · 「기록 좋은 학생만 보기」(⚙ 기준 처음 낸 날 20일 · 정시 60%) · [모두 체크](보이는 학생 중 보낼 수 있는 학생만 · 누르기 전엔 아무도) · [체크 풀기]. 나머지 규칙(이미 받음 · 번호 없음 · 숙제 기록 없음 · 템플릿 · 밤 · 하루 한도 · 잔액 확인) 그대로 · 체크한 학생은 ② 링크 · ③ 기록 받기 · 풀이 흔적 · 피드백 받기도 똑같이. 보내기 확인 창 「수강 중 학생 n명 포함(직접 선택)」 + 이름 · 보내기 직전 yearend_pick 에 기록(못 남기면 한 통도 안 보냄) · 🧾 보낸 기록 「수강 중 직접 선택 n명」 · 그 묶음 [다시 보내기]도 그 학생은 그대로. 1월 신청 문자(광고)는 지금처럼 수강 중 학생을 뺌. 발송 함수 · yearend_prepare 는 그대로. 시험 e2e194
- 20261211g (SQL migration-157 · edge 함수 배포 없음) — 결산 대상 규칙 · 기록 빨리 받기. 보낼 수 없는 이유에 「지금 수강 중」(이번 달 월별 · 썸머 · 윈터 마라톤 반 또는 다음 달 1월 반 · YearSum.classInfo now · jan) · 「낸 날 n일 미만」(⚙ 최소 낸 날 · 처음 20일 · app_settings yearend.min_days · yearend_min_get / set) · 「이미 보냄」(알림톡은 학부모 · 학생 중 하나라도 받았으면) — 보낼 수 있음 · 기본 선택 · 제외 이유별 인원에 반영. ③ 결산 숫자 셈 안에서 먼저 「기록 받는 중」 학생(지금 수강 중 · 이미 보냄 빼고) 1년치 받기 — 왜 느렸나: ② 가 만든 학생은 수강 시작일 = 만든 날이라 [새로고침]은 그날부터만 · 1 ~ 11월은 5분 자동 동기화 옛 기록(1명 × 한 달씩 · 지난 온라인 학생은 맨 뒤). 157 — 결산 전용 학생 수강 시작일을 그해 1월 1일로(새로 만드는 학생도) · 다시 받을 때까지 기다림(yearend_refetch) · lookup fast · ready · 결산 전용은 자동 동기화 7일에 한 번(app_sync_due) · 그 밖은 옛 기록 차례 맨 앞(yearend_old_rush · 받은 달 그대로). 화면 — fast 학생은 app-sync refresh 5명씩 · 묶음 사이 0.5초 · 「기록 받는 중 n / m명」 · 다 돈 뒤 못 받은 학생만 한 번 더 · 그래도 안 되면 「못 받은 n명」 · 다시 누르면 남은 학생만 · 끝나면 이어서 결산 숫자 셈. 시험 e2e188(가짜 490명)
- 20261211f (SQL · 함수 배포 없음) — 러닝노트 결산 보기 추가 수정: ?y= 결산 링크로 들어오면 지금 듣는 반이 있든 없든(장기 반에 이름만 걸린 지난 수강생 포함) 홈은 결산 카드 + 이름 카드 + 안내 한 줄만 · 주간 칸 · 연속 · n/5일 · ✕ · 바로가기 늘 숨김 · 이름 카드 반 이름 = 지금 반(코치룸 현강 반 → 앱 반 이번 달 · 다음 달) · 없으면 「2026 마라톤」(YearSum.nowOrNextTitle) · 결산 링크는 현강 학생도 홈 탭부터 · y 없이는 예전 그대로 · src=kt 띠 없음 그대로
- 20261211e (SQL · 함수 배포 없음) — 러닝노트 결산만 보기: ?y= 결산 링크로 들어왔고 지금 듣는 반이 없으면(앱 반 이번 달 · 다음 달 없음(YearSum.nowOrNext) · 코치룸 현강 반 없음(hub_class_mode)) 홈은 결산 카드 → 이름 카드(반 이름 대신 「2026 마라톤」 · 레벨 · 배지만 · 연속 없음) → 「지금까지의 기록은 아래 [달력] · [기록]에서 볼 수 있어요」만 · 주간 칸 · n/5일 · ✕ · 바로가기 없음 · 위 머리 줄도 「2026 마라톤」 · 카드 끝 「아래는 지금 러닝노트예요」 숨김 · 탭 그대로 · 판단 전에는 「불러오는 중…」. 지금 수강 중이거나 y 없이 들어오면 예전 그대로 · src=kt 띠 없음 그대로. 모바일 시험 test_yearonly1211(test_year1210 의 지금 반 없는 경우도 맞춤)
- 20261211d (SQL migration-156 · 함수 다시 배포 없음) — 긴급: 슈파베이스 1000줄 제한(학생 1026명 중 1000명만 읽혀 반포반 현강 학생 26명이 빠짐). admin/sb-page.js — 코치룸 Supabase 연결(createClient global.fetch)에 끼운 나눠 받기 하나: 표를 여러 줄 읽는 요청(GET /rest/v1/표 · .from().select())은 첫 번에 1000줄이 차면 순서(부른 순서 + 표 기본 키 KEYS)를 붙여 1000줄씩(offset · limit) 끝까지 받아 합침 · limit · range · 한 줄 · 개수 · rpc · 저장은 그대로 · 중간 실패는 오류 그대로 · 기본 키 이름이 틀리면 키 없이 다시. 많이 읽는 표는 필요한 열만(db.js 링크 · 발송 · today.js 앱 연결은 두 열 · 앱 번호 있는 줄만). 러닝노트 · edge function 은 한 학생씩 읽거나 jsonb 하나를 돌려주는 rpc 라 해당 없음. 결산 전용 학생(결산 링크로 생긴 지난 수강생) — students.yearend_only(156 · 옛 학생은 같은 순간 학생 · 링크 둘 · 앱 번호가 생긴 줄로 찾음 · 다른 반으로 옮기거나 반 명단에 들어가면 저절로 풀림) · 「오늘」(coach_today) 셈에서 뺌 · 「학생」 목록 맨 아래 「🏁 결산 전용(지난 수강생)」 접힌 묶음 · 머리 학생 수 · 연락처 점검에서 뺌 · 결산 · 러닝노트 링크는 그대로. 시험 e2e187(가짜 1,500 · 2,500명 — 고치기 전 1000명 · 고친 뒤 전부)
- 20261211c (SQL migration-155 · 함수 다시 배포 없음) — 슈파베이스 과부하 줄이기(12-11 13시 DB 멈춤 · NANO). 결과는 그대로 · 덜 읽고 덜 다시 셈. ① app_records 반 목록 칸(cls · cls_old · 저장할 때 트리거가 채움) — share_past_due · share_past_save · _online_class_meta · _online_sync_frozen 이 큰 기록(data · old jsonb)을 열지 않음. ② 학생 통계 트리거 online_stats_rec 는 data · old · fetched_at 이 바뀔 때만(차례 표시 next_try 만 바꿀 때 _online_calc 안 돌림 — app_sync_due 가 느리던 까닭). ③ app_sync_due — 차례가 될 수 있는 학생(가장 짧은 간격 30분)만 먼저 거른 뒤 반 · 온라인 · 최종본 검사 · 한 번에 40명까지 · 겹쳐 돌면 둘째는 빈손(advisory lock). ④ award_due — 지난달 셈이 저장 안 되면 매분 전체 학생 기록을 다시 읽던 것을 30분에 한 번 · 그달 3번까지(award_try · 그다음은 코치룸 [다시 계산]). ⑤ share_past_due — 부를 반이 없으면 3시간 쉼(sync_gate). ⑥ 실시간 — 코치룸 sync.js TABLES 에 없는 표는 publication 에서 뺌 · 창을 5분 넘게 숨기면 구독을 끊고 다시 보이면 다시 연결. ⑦ 코치룸 「오늘」 저장본(app_records) — 전체 표 대신 그 화면 학생만 100명씩 · 필요한 열만. ⑧ 결산 링크 · 기록 받기 · 숫자 셈 · 저장 — 묶음 사이 0.4초 쉼. 시험 e2e186(154 DB 와 155 DB 에 같은 가짜 데이터 → 같은 결과)
- 20261211b (SQL migration-154 · 처음 값 .local/yearend-skip-seed.sql · 함수 다시 배포 없음) — 2026 결산 창 두 가지. ① ⚙ 「보내지 않을 사람」 칸(직원 등 · 이름 또는 앱 학생번호 · 한 줄에 하나) — 설정값 app_settings yearend.skip(yearend_skip_get · yearend_skip_set · 직원만 · 띄어쓰기 없앰 · 겹침 없음 · 100명까지) · ① 대상 찾기 때 반 · 학년 규칙보다 먼저 제외(이유 「직원 · 제외 명단」) · 명단을 고치면 대상에 바로 반영 · 이름은 코드 · migration 에 적지 않음(처음 값은 .local 파일). ② 링크 만들기 — 한 번에 50명씩 yearend_link_save · 진행 「링크 만드는 중 몇 / 몇명」 · 시간 초과 등으로 실패한 묶음만 3초 쉬고 한 번 더 · 그래도 실패면 그 묶음만 건너뛰고 나머지 계속 · 다시 누르면 남은 학생만(이미 앱 번호가 있는 학생은 서버가 다시 만들지 않음 — 시간 초과 뒤 실제로는 저장된 묶음도 have) · 만든 학생은 다시 읽어서(lookup) 공유 토큰 · 앱 기록 받기. 시험 e2e185 [10]
- 20261211a (SQL 없음 · 함수 다시 배포 없음) — 2026 결산 대상 규칙 고침(「학년 모름」 568명 — 앱 학년 칸이 「1」「2」「3」 숫자만이거나 비어 있음). 학년은 그해 다닌 반 이름으로 먼저 · 모를 때만 학년 칸(assets/year-sum.js). 학년 표시가 있는 대상 반 중 마지막 반이 [중등] · [중등 선행] · 중등 정규 · [PGA중등선행] · [예비고1] · [고1] · [예비고2] · [고2] · 11 ~ 12월 [예비고3]이면 대상(학년 칸 안 봄). 올해 고3 반([고3] · [고3 현장] · [고3 정규] · [고3·N수] · 9평 대비 · 수능 파이널 · EBS 수특 · 수완 · 그해 1 ~ 2월 [예비고3+N수] · [예비고3·N수] 윈터)에 있었으면 제외 · 이유 「올해 고3 반」 따로 셈. 12월 [예비고3·N수] 반은 학년 칸 — 「2」 · 고2 · 예비고3 대상 · 「3」 · 고3 · N수 · 재수 · 졸업 제외(비었으면 그 앞 반 이름 학년). 학년 표시 없는 반([현장] · [국어]PGA · 윈터 워밍업)만 다녔으면 학년 칸 — 「중학교 2학년」 「신서중3학년」 「이름(중3)」처럼 글이 섞여도 읽음 · 숫자 「1」「2」는 대상 · 「3」은 중3 · 고3 을 몰라 학년 모름. 시험 e2e185
- 20261210c (SQL migration-153 · 함수 다시 배포 kakao-send) — N년 결산 알림톡 + 1월 마라톤 신청 광고 문자. 코치룸 온라인 탭 한 줄 「🏁 2026년 결산 알림톡 · 1월 신청 문자」(11월 ~ 2월만) → 창(admin/yearend.js · 자동 발송 없음). ① 대상 찾기 — 앱 반 목록 · 반 명단(app-sync app_classes · app_roster · 읽기만)에서 그해 국어 월별 · 썸머 · 윈터(12월 윈터 워밍업 포함) 마라톤 반 학생 · 영어 · 수학 · 약점 정복 등 빼고 · 졸업 반([고3] · [고3·N수] · N수 · 수능 파이널)에 있었던 학생 · 학년 N수 · 재수 · 졸업 · 고3 제외 · [예비고3·N수] 반만 다닌 학생은 학년 예비고3(고2)만 · 학년 모름은 제외하고 이름 목록(창에만). ② 링크 만들기 — 러닝노트 링크가 없는 지난 수강생은 yearend_link_save(학생 + 학생 · 학부모 링크 코드 + 앱 학생번호 연결 roster · 반 = 그 앱 반의 코치룸 온라인 반 · 이름 같은 앱 미연결 재원생은 만들지 않고 후보) → 그 반 명단 다시(기존 shareFill 로 공유 토큰) → app-sync 새로고침(옛 기록은 5분 자동이 이어서). ③ 결산 숫자 — 앱 기록으로 assets/year-sum.js(러닝노트와 같은 함수): 합계 = 그해 낸 날(주중 · 정시 · 늦게 = doneDays) · 연속 = 최장 연속(streakAll 규칙 — 토일 · 면제 · 과제 없는 날 건너뜀) · 강점 · 보완 = 능력치 주력 스킬 · 성장 포인트 + 정답률(하나라도 없으면 기본 템플릿) → yearend_stats(숫자 · 짧은 글만). ④ 알림톡(정보성 · 템플릿 4개 2026결산_학생 · _학부모 · _학생_기본 · _학부모_기본 · ⚙ 템플릿 코드에 칸 4개(레포트 알림톡 ⚙ 에도) · 변수 #{이름} #{합계} #{연속} #{강점} #{보완} #{코드}=링크코드&y=2026&src=kt · 변수에 1월 · 신청 · 다시 · 할인 · 등록이면 그 학생 제외 · 대체 문자 없음) · 광고 문자(LMS · 1월 반에 이미 등록한 학생 제외 · (광고) · 문의 · 무료수신거부 080 · 신청 링크 · 마감일 · 080 은 창 입력 칸(저장) · 링크 &y=2026&src=sms) · 둘 다 학생 · 학부모 번호 각각(같은 번호면 학부모 한 통) · 대상 수 · 학생/학부모 수 · 제외 인원과 이유 · 원장 번호로 경우별 시험 → 확인 → 100명씩 발송 · 밤 9시 ~ 아침 8시 시험 · 발송 모두 막음(SQL · 창) · 하루 한도(알림톡 dailyMax)를 넘으면 오늘 보낼 만큼만 고르고 「나머지는 내일」 · 이미 보냄 막기 · 보낸 기록(yearend_log · 번호 뒤 4자리). ⑤ 러닝노트 — ?c=코드&y=2026 이면 홈 맨 위 「🏁 2026년 국어 마라톤 결산」(달린 날 · 최장 연속 · 함께한 달 · 강점/보완 · 월별 막대 · hub-home topHtml) · 아래는 기존 화면 · 신청 띠 「1월 마라톤으로 이어 달리기」는 src=kt 이면 절대 없음 · src=sms 면 늘 · src 없으면 지금 수강 반이 없을 때만(신청 링크 hub_yearend_info). 「열어 봄」 기록 기능은 없어 넣지 않음. 등록용 초안 .local/알림톡_결산_템플릿.md. 시험: e2e185 · mobile/test_year1210
- 20261210b (SQL 없음) — 러닝노트 달력 탭 한 달 칸도 홈 「이번 주」처럼 월요일부터(월 ~ 일). OnlineRun.calHtml 첫 줄 빈칸 = (1일 요일 + 6) % 7 · 요일 머리 WK_MON 하나(홈 · 달력 탭 같이) · 토 · 일 머리 주말색은 끝 두 칸. 구간 표시 · 주말 「주중 복습」 · 기호 · 누르면 그날 활동은 그대로. 현강 화면 그대로. 시험: mobile/test_cell1210(요일 머리 월부터 · 첫 줄 빈칸 · 날짜마다 그 요일 칸 자리)
- 20261210a (SQL 없음 · 함수 다시 배포 kakao-send) — 러닝노트 홈 · 달력 탭 역할 나누기(홈 = 오늘과 이번 주 · 달력 탭 = 한 달 전체) + 날짜 칸 모양 하나 + 실시간 레포트 링크. ① 날짜 칸(OnlineRun.cellHtml · 홈 「이번 주」와 달력 탭 같이): 날짜 숫자 아래 칸을 좌우 둘로 — 왼쪽 과제 ● 정시 · ▲ 늦게 · ✕ 미제출(아직 안 온 날 · 숙제 없는 날 빈칸) · 오른쪽 영상(본 날만 ✓ · 안 본 날 빈칸) · 토 · 일 「주중 복습」(점선 · 냈으면 ✓) · 오늘 「오늘」(✕ 로 안 셈) · 기호 설명 한 줄 · 판정은 compute kind · vidState 그대로. ② 홈: 「📊 N월 과제 요약」 카드를 빼고 「🗓️ 이번 주」 7칸만 — 제목 왼쪽 ◀(지난주 · 2주 전 … 앱 기록 첫 주까지) · 지난 주를 볼 때만 ▶ · 칸 아래 그 주 한 줄(n/n일 제출 · 영상 n/n일 · 정답률 — AppWeek.compute · NoteStats.rateIn · 두 달에 걸친 주는 달마다 그때 반 기간으로 잘라 더함) · 날짜 누르면 그날 활동. 나머지(학생 카드 · 바로가기)는 그대로. ③ 달력 탭: 맨 위 「📊 N월 과제 요약 (N/1~말일)」(원형 셋 · 현강과 같은 appBlockHtml · 제목 줄만 opt.titleHtml) · 제목 양옆 ◀ ▶ 가 달 넘기기 하나(이번 달 ▶ 없음 · 시작 달 전 ◀ 못 감 · 예전 달력 위 ◀ ▶ 는 없앰) → 날짜 칸 달력 → 구간 막대 → 완주 현황 → 지문 목록. ④ 주소 ?c=코드&m=YYYY-MM → #코드/run/YYYY-MM(달력 탭 그 달 · 모드가 정해진 뒤 열림) · m 없으면 홈. kakao-send — 실시간(월간) 레포트만 #{코드} 값 끝에 &m=그 달(템플릿 버튼 링크 /me/?c=#{코드} 그대로 · 주간은 그대로). 현강 화면(appBlockHtml · calMonthHtml · AppWeek 표) 그대로. 시험: mobile/test_cell1210(360 · 375 · 390 · 이번 주 · 지난주 · 이번 달 · 지난달 · ● ▲ ✕ · 영상 빈칸 · m 있음/없음) · e2e182(#{코드} &m=)
- 20261209f (SQL 없음 · 함수 다시 배포 app-sync) — 러닝노트 점검 「공유 토큰 없음」: 앱에서 레포트 링크를 만든 학생도 토큰은 밤 명단 맞추기(하루 한 번) · 코치룸에서 앱 반 명단 열기 · 온라인 반 가져오기 때만 들어와 기다려야 했음. 코치룸 [새로고침](학생 카드 · 온라인 오늘 · 오늘 탭 — 함수 refresh)이 받은 뒤, 앱 학생번호는 있는데 공유 토큰이 빈 학생만 받은 기록의 앱 반 번호(지금 반 먼저 · 정지 반 빼고 · 2개까지 · 반 4개까지)로 그 반 명단을 읽어 그 학생 줄만 같은 저장(shareFill · 비어 있거나 명단에서 채운 것만 · 손 토큰 그대로)으로 채움. 고르지 않은 같은 반 학생은 안 건드림 · 5분 자동 동기화는 그대로 · 기록은 숫자만. 시험: e2e184
- 20261209e (SQL migration-152 · 함수 다시 배포 kakao-send) — 월간 레포트 알림톡을 「#{월} 실시간 레포트」로(원장 결정 · 링크를 누르면 그 달 기록이 실시간 · 솔라피 등록 전에 바꿈). 새 변수 #{월}(보내는 기간의 달 · 반 이름 달 규칙 · 「지난달(전체)」이면 그 지난달 · 6개 템플릿 모두). 6개 본문 첫 줄 「#{이름} 학생, #{월} 실시간 레포트예요」 · 「#{이름} 학생 학부모님, #{월} 실시간 레포트 안내드립니다」 · 마지막 줄 「…[레포트 보기]에서 실시간으로 볼 수 있어요.」 · 「…실시간으로 보실 수 있습니다.」 · 나머지 그대로. 템플릿 이름 실시간레포트_*. migration-152 가 _online_report_mbody · mvars(#{월}) · mfill(#{월} = 기간 첫날의 달) · prepare2(변수 #{월}) 를 바꿈(151 은 그대로). kakao-send 는 월간이면 #{월} 을 늘 넘김(152 전이면 기간 첫날로). 코치룸 화면의 「월간」 표시 → 「실시간 레포트」(기간 고르기 「이번 달(1일~오늘)」 · 「지난달(전체)」 그대로) · 확인 창 「12/1~12/9 12월 실시간 레포트 알림톡」 · 대체 문자 「아래 링크에서 실시간으로」. 초안 .local/알림톡_월간레포트_템플릿.md 같은 글 · 변수 표 · 예시(#{월} 12월). 시험: e2e182(SQL 글 = 문서 글 · #{월} 이번 달 반 / 지난달 반 / 지난달 전체) · 휴대폰 test_orp1209(360 · 390)
- 20261209d (SQL migration-151 · 함수 다시 배포 kakao-send · app-sync · app-report) — ① 앱 「클래스 정지」 반은 지금 반이 아님: 앱은 반마다 student.isSuspended(그 반 수강만)를 줌(학생 목록 API 에는 정지 표시 없음). app-sync mergeClasses — 정지 반은 날짜 칸 · 숙제 · 강 · 숫자 · classes 에 합치지 않고 이름만 susCls(모든 반이 정지면 예전처럼 다 합침) · 지금 반으로 안 고름. 러닝노트 NoteStats.susList 한 곳 — hwItems(정지 반 숙제 · 달력 칸 · 반 꼬리표 없음 · 옛 기록은 반 고정 자리 classOff 로 알아봄 · 다른 반과 자리가 겹치면 안 뺌) · regOf.sus · 「같이 듣는 반」 줄(hub.js) · 점검 코치룸 반(note-check) · online-run 반 묶음 · 지금 반 기간이 같은 기준. 실제 「반 등록 확인 필요」 경고는 함수 다시 배포 + 다음 동기화 뒤에 사라짐. ② 달력으로 만든 카드(앱 기록 없음)에도 「· DAY n」(강 번호 회차 · 강 기록에 day 가 있으면 그 값). ③ 월간 레포트 알림톡(admin/online-report.js · migration-151 · kakao-send) — 기간 고르기에 「이번 달(1일~오늘)」 · 「지난달(전체)」(반 이름 달 규칙 · 서버도 막음) · 월간 템플릿 6종(학생/학부모 × 다 완주 / 1~n일 / n+1일 이상 · n 기본 3 · 1~10 설정) · 변수 이름 · 반 · 기간 · 제출(낸 날/열린 날) · 정시 · 연속 · 코드(「이번 주」 없음) · 월간 코드가 비면 「월간 템플릿을 먼저 등록해 주세요」로 막음 · 시험 → 확인 → 발송 · 하루 한도 · 같은 기간 이미 보냄(다른 반에서 받은 학생도 · 반 이름 표시) · 시험은 오늘 같은 기간 · 같은 템플릿이면 다른 반이어도 한 번만(서버 tested). 주간 함수(129~132)는 그대로 · 151 없으면 주간은 예전 길로. 검수용 초안 .local/알림톡_월간레포트_템플릿.md. 시험: e2e182 · e2e183 · 휴대폰 test_orp1209(360 · 390) · test_late1209(norec · DAY · 정지 반)
- 20261209c (SQL 없음 · 함수 다시 배포 없음) — 숙제 기록이 없는 낸 날(점검 「낸 날이 화면마다 다름」 실제 7명의 실제 원인 · 20261209b 로는 안 고쳐짐). 앱은 숙제 기록을 최근 몇 개만 주고 옛 기록(old · cut 앞)과 사이가 비면, 달력 · 강에는 「제출(늦음)」인데 숙제 기록은 어디에도 없음 → 숙제 목록 · 날짜별 과제 · 하루 활동에서 그날이 빠짐. 고침(note-stats.js hwItems 한 곳 · fillCal): 지금 달력 칸(정시 · 늦게 · 오늘까지)마다 그 강 번호 기록이 없고 그날 같은 반 낸 숙제도 없으면 ① 회차로 짝(옛 기록 강 번호 100000 + 반 자리 + 회차 · 예 148001 ↔ 지금 4001 — 끝 세 자리 · 같은 반 또는 옛 기록 · 14일 안 · 강 번호로 날짜를 못 정한 것) → 그 칸 날짜로 ② 없으면 그 칸에 카드(norec · 제목 = 같은 강 번호 강 제목 · 상태 = 달력 · 점수 칸 「앱 기록 없음」). 원래 날짜로 옮긴 숙제의 상태도 그날 달력 칸. 숙제 목록 · 날짜별 과제(hub.js) · 하루 활동(hw-card · 달력 탭 · 지문 목록 줄 online-run.js) · 활동 한눈에 · 점검이 모두 이 결과. 시험: e2e181 · 휴대폰 test_late1209(norec · 360 · 390)
- 20261209b (SQL 없음 · 함수 다시 배포 없음) — 러닝노트 「n월 숙제」 목록에서 늦게 낸 숙제가 빠지던 것(점검 「낸 날이 화면마다 다름」 실제 학생 6명). 원인: 숙제 날짜를 강 번호 → 달력 날짜로 못 찾으면 「낸 날」로 정해, 늦게 낸 숙제가 다음 날 「늦게 제출」 카드가 되고 원래 날짜 칸은 비었음(같은 숙제 기록 두 개를 합칠 때도 늦게 낸 기록의 낸 날로 덮임). 고침(note-stats.js hwItems 한 곳 · fixLate): 낸 날로만 날짜를 정한 숙제를 ① 같은 숙제 id ② 같은 반 같은 DAY ③ 달력에 낸 날인데 그 반 카드가 없는 날(14일 안 · 가까운 날부터)로 옮김 — 앱 지각 표시가 있거나 날짜를 아는 같은 반 숙제와 겹칠 때만 · 같은 숙제 합칠 때 날짜는 더 믿을 만한 쪽(강 번호 > 제목 날짜 > 낸 날) · 옮긴 날이 달력 「늦은 인증」이면 「늦게 제출」. 같은 날 두 숙제를 몰아 내도 각자 날짜. 시험: e2e180(실제 구조 가짜 데이터 · 점검 day 경고 0) · 휴대폰 test_late1209(360 · 390)
- 20261209a (SQL 없음 · 함수 다시 배포 없음 · 밤샘 점검) — ① 러닝노트 점검 새 항목 2개(점검 함수는 사이트 화면 파일을 그대로 읽어 push 만으로 반영): day = 날짜마다 낸 날이 같은지(「n월 숙제」 카드 · 앱 날짜 칸(홈 퀘스트 · 기록 「낸 날」) · 달력 — 개수만 같고 날짜가 다른 경우까지 · 면제 날 빼고) · abil = 능력치 카드 전체 정답률 · 등급 = 분석 탭 정답률(같은 기간 · 문제 수 가중 평균). ② 능력치 카드 전체 · 묶음 정답률을 영역마다 반올림하기 전 값으로(예전엔 분석 탭과 1%p 차이 · 등급 경계에서 등급도 달라짐 · 저장 모양 그대로). ③ 온라인 반 가져오기 「종류」 칩은 월간 마라톤 · 윈터/썸머만(예전에 고른 다른 종류 기억은 버림). ④ 코치룸 오늘 탭 자동 새로고침 — 도중에 다른 탭 · 숨긴 창이 되면 남은 반 묶음은 받지 않고 다시 보이면 이어서 · 다 있는 기록 새로 받기는 「오늘」이 보일 때만(e2e43 가끔 실패 원인). ⑤ 완주증 「기록 받기」 — 받아야 할 마지막 달 = 오늘과 고른 기간 끝 중 이른 달(예전엔 늘 이번 달 → 지난달에 끝난 반은 「아직 받는 중」에 멈춤). 시험: e2e178(day · abil) · e2e179(종류 칩) · e2e43(숨기면 멈춤 · 이어 받기) · e2e161(낡은 소스 비교 — 20261204i 완주 현황 카드 자리) · 휴대폰(낡은 시험 정리 — 20261204i 탭 다섯 · 완주 현황 카드 달력 탭으로 · 20261204a 「✓ 시청」 · 20261203b stale 글자 숨김 · 고정 날짜 → 오늘 기준 · 20261208f 관리 대상 반 이름)
- 레포트 발송 → 3 발송 문구 복사 · 카톡용 · 내 폰 문자 — 링크가 있는 학생은 끝에 같은 한 줄 · 「단톡방 안내 문구」에도 한 줄. 알림톡 템플릿은 그대로

### 5-46. 20261031o — 「오늘」 학생 줄에서 바로 상담 · 다음에 확인할 것 (migration-042-quick-note.sql · 함수 배포 없음)
- 앞서 만든 과제 현황 이미지 · 운영진 사진 문자(3ea6700)는 되돌렸다 (push · SQL · 함수 배포 전 · 그 migration-042-ops-mms.sql 은 없다)
1. Supabase SQL Editor 에서 `supabase/migration-042-quick-note.sql` 실행 (041 다음 · 여러 번 실행해도 안전 · 확인 세 줄 모두 true).
   - `student_notes.next_check` 「다음에 확인할 것」(200자 · 비워도 됨) · 분류에 과제 독려 · 학습 상담 · 학부모 연락 (예전 분류 그대로)
- 코치룸 quicknote.js — 「오늘」 · 레포트 발송 학생 줄 이름 아래 「마지막 상담 10/15」 · 「상담 없음」 · 「오늘 상담 ✓」, [상담 +] → 그 줄 아래 칸(지난 상담 · 지난번 약속 + 그 뒤 과제 기록 · 이전 상담 더 보기 · 분류 · 내용 · 다음에 확인할 것 · 확인 필요)
  저장하면 student_notes 에 한 줄 (상담 카드와 같은 표) · 줄 정렬은 그대로. 상담 카드에 「다음에 확인할 것」 칸 · 맨 위 「지난번 약속: …」
- 상담 내용 · 약속은 학생 · 학부모 화면(/me/ · /s/)이 읽지 않는다 (student_notes 는 직원만)

### 5-47. 20261031p — AI 초안 직접 고치기 · AI에게 고쳐 달라고 하기 (migration-043-ai-requests.sql · text-polish · lesson-summary 다시 배포)
1. Supabase SQL Editor 에서 `supabase/migration-043-ai-requests.sql` 실행 (042 다음 · 여러 번 실행해도 안전 · 확인 두 줄 모두 true).
   - `ai_requests` — 「이 요청을 이 반 기본으로 기억하기」(scope = 반 이름 · 과정은 「§과정 이름」 · 요청 2~300자 · 같은 글은 한 번) · 직원만
2. Edge Functions → `text-polish` → `supabase/functions/text-polish/index.ts` 전체로 Deploy
   - action `revise` — 지금 글(손으로 고친 것 포함)을 요청대로 (처음부터 새로 쓰지 않음 · 자리표시 · 링크는 그대로 · 숫자 · 날짜는 지금 글 · 자료 · 원래 글 안의 것만)
   - draft 에 `requests`(반 기본 요청) · `keep`(칸에 있던 글 — 화면이 초안 끝에 그대로 붙임) · 「확인할 것」은 일반 당부를 거르고 2개까지 (`cleanChecks`)
3. Edge Functions → `lesson-summary` → `supabase/functions/lesson-summary/index.ts` 전체로 Deploy (복습 노트 polish + `request` · make · polish 에 `requests`)
- 코치룸 aipolish.js — 모든 AI 칸(반 공통 · 학생 코멘트 · 수업 내용 · 반 공지 · 문자 · 문구 · 교재 안내 · 인사말 · 상용구): 초안 칸이 입력 칸(「직접 고친 내용 있음」 · AI 초안으로 되돌리기) ·
  「AI에게 고쳐 달라고 하기」(빠른 버튼 · 300자 · 이대로 고치기 · 한 단계 전으로 · 반 기본으로 기억하기) · 「빼 줘」 항목은 자료에서 뺌(`AiPolish.exclude`) · 「다시 쓰기」 → 「처음부터 다시 쓰기」
  초안은 늘 결과 창에 먼저 (칸이 비었으면 [칸에 넣기]). 복습 노트(reviewnote.js)도 같은 요청 칸 · 반 관리 「AI 기본 요청」 열 · 과정 관리 카드에서 보고 지운다

### 5-48. 20261031q — 신입생은 수강 시작일부터 · 「오늘 할 일」 이름과 짐작한 이유 (migration-044-start-on.sql · 함수 배포 없음)
1. Supabase SQL Editor 에서 `supabase/migration-044-start-on.sql` 실행 (043 다음 · 여러 번 실행해도 안전 · 확인 세 줄 모두 true).
   - `students.start_on` 수강 시작일 — 비어 있던 학생은 상담 카드 수강 시작일 → 등록일로 한 번 채움 (이미 공개 · 발송한 레포트가 있으면 그 주 첫날까지 당겨서 사라지지 않게)
   - 새로 등록할 때 비면 등록한 날 (코치룸은 그 반 다음 수업일을 기본값으로) · 상담 카드 수강 시작일과 서로 같은 값 (트리거)
   - `care_checks.kind` 에 report — 「오늘 할 일」 학생 이름 옆 × (그 학생만 그 수업 레포트 건너뛰기)
- 코치룸: `Store.isActiveOn(학생, 주)` 가 수강 시작일 앞 수업을 뺀다 → 작성 · 공개 · 발송 목록 · 공개 n/전체 · 보냄 n/전체 · 탭 배지. 「오늘」 칩 · 오늘 할 일 · 과정 카드는 `Store.inLesson`
  앱 기록에 `startOn` 을 붙여 AppWeek 가 그 앞 날을 「신입생」(hw 'new' · 셈에서 뺌 · allNew) · 첫 레포트 forLesson `newStudent` → 「첫 수업입니다 · 다음 레포트부터 과제 기록이 보입니다」
  레포트 데이터에 `startOn` (러닝노트가 날짜별 달력 · 과제 상세에서 같은 회색). 복습테스트 챙길 학생도 시작일 앞 시험은 뺀다. 시작 2주 안 된 학생은 「신입」
  「오늘 할 일」 — 안 보낸 학생 이름(3명까지 · 넘으면 「홍민기 외 4명」 펼치기) · 짐작한 이유(신입 · 10/29 등록 · 번호 없음 · 보내기 실패 · 결석 · 퇴원 예정) · 이름 옆 ×
  학생 등록 창 · 엑셀 넣기 — 수강 시작일 칸 (기본값 그 반 다음 수업일)

### 5-49. 20261031r — 여러 명에게 보낼 때 「내 번호로도 한 통 받기(맨 위 학생 기준)」 (SQL · 함수 배포 없음)
- 코치룸 sms.js — 문자 발송 → 보내기 · 레포트 발송 반 카드 [알림톡 n명 보내기](kakao.js) 에 체크(기본 켜짐 · 이 기기에 기억 `mhub.copyMe`)
  보낸 뒤 맨 위 학생 내용 그대로 「나에게 시험 발송」과 같은 길로 내 시험 번호에 한 통 (sms-send `test` · 알림톡이면 kakao-send `test`)
  확인 창 「+ 내 번호 1통」 · 보냄 표시(sent)에 세지 않음 · 보낸 기록의 시험 묶음은 「내 번호 확인용」 · 내 시험 번호가 비면 체크를 끄고 안내
- 실패만 다시 보내기 · 학생 한 명에게 보내기에는 붙이지 않는다

### 5-50. 20261031s — 새 학생 링크 바로 만들기 · 로그인 불가 표시 (migration-045-links.sql · 함수 배포 없음)
1. Supabase SQL Editor 에서 `supabase/migration-045-links.sql` 실행 (044 다음 · 여러 번 실행해도 안전).
   - 링크 없는 학생(퇴원 제외) 모두 학부모 · 학생 링크 · 맨 아래 「링크 만든 학생 n명」 · 새 학생은 트리거로 바로 · student_login 은 학생 링크가 없으면 그 자리에서 만들어 들어감
- 코치룸: 등록(한 명 · 엑셀 · CSV · 번호 한꺼번에 넣기) 직후 `UI.issueMissing` 이 학부모 · 학생 링크 둘 다 · 못 만들면 명단 [링크 만들기]
  `Store.loginBlock` — 명단 · 복습테스트 화면 「로그인 불가 · 반 없음 / 학생 번호 없음」(누르면 그 칸이 열린 수정 창)
- 학생 입구(/s/ · entry.js) 실패 문구 — 「이 반에 그 이름이 없습니다」 · 「비밀번호는 학생 휴대폰 번호에서 010을 뺀 8자리입니다」

### 5-51. 20261031t — 수업 영상 카드에 어떤 수업이었는지 · 키워드 (migration-046-video-keywords.sql · 함수 배포 없음)
1. Supabase SQL Editor 에서 `supabase/migration-046-video-keywords.sql` 실행 (045 다음 · 여러 번 실행해도 안전 · 확인 세 줄 모두 true).
   - `lesson_summaries.keywords` — 확정할 때 트리거로 (복습 노트 「다룬 지문」 → 「작품명」 → 요약 줄 말마디 · 5개까지 · AI 없음) · 지난 확정본은 한 번 채움
   - `summary_keywords_rebuild` · `summary_keywords_set` (직원만) · `_weekly_of` 주마다 `keywords`
- 러닝노트 hub.js — 수업 영상 탭 · 레포트 「이 수업 영상」 카드: 차시별 한 줄 · 키워드 칩 · 기본 제목이면 첫 차시 한 줄 크게 · 탭 맨 위 「키워드로 찾기」
- 코치룸 summary.js — 수업 내용 칸 아래 키워드 칩(× · 넣기 · 키워드 다시 만들기)

### 5-52. 20261031u — 조교는 이름 + 휴대폰 번호 8자리로 (migration-047-phone-login.sql · 새 함수 staff-login)
1. Supabase SQL Editor 에서 `supabase/migration-047-phone-login.sql` 실행 (046 다음 · 여러 번 실행해도 안전 · 확인 세 줄 모두 true).
   - `staff.phone_hash` · `phone_last4` · 비밀 값 표 `staff_phone_secret`(정책 없음) · 시도 기록 `staff_phone_attempts`
   - `staff_phone_login`(service_role 만) · `staff_list`(직원) · `staff_set_active` 는 원장만 · 팀 가입 코드 지움
2. Edge Functions → Deploy a new function → 이름 `staff-login` → `supabase/functions/staff-login/index.ts` 전체 → Deploy → **Verify JWT 끄기**. 새로 넣을 키는 없다.
3. (권장) Authentication → Sign In / Providers → Email → **Allow new users to sign up 끄기** — 이메일 가입은 더 이상 쓰지 않는다. 번호 로그인은 함수가 계정을 만들므로 꺼도 된다.
- 코치룸 로그인 화면: 이름 · 휴대폰 번호(010 뺀 8자리) · [들어가기] / 아래 「다른 방법으로 로그인」(이메일) · 더보기 → 운영진

### 5-53. 20261031v — 못 불러온 n명 다시 불러오기 · 테스트 결석 기본값 · 「오늘」 기준 · 과제 상세 두 덩어리 (migration-048-test-status.sql · 함수 배포 없음)
1. Supabase SQL Editor 에서 `supabase/migration-048-test-status.sql` 실행 (047 다음 · 여러 번 실행해도 안전 · 확인 세 줄 모두 true).
   - `review_absences.auto` · 사유 `none`(미응시) · `taken`(응시 · 점수 없음) · `review_default_absent`(마감 지난 수업 · 하나도 안 낸 · 표시 없는 학생만 결석) · `review_status_set` · 하나 내면 다른 시험 기본값 결석도 풀림
- 작성 화면(write.js · today.js) — 목록 위 「못 불러온 n명 다시 불러오기」 · 「불러오는 중 3/8」 · 끝나면 「다 불러왔습니다」 또는 이름(이유) · 처음 열 때 한 번 저절로
- 학생 카드 [결석] [미응시] [응시] (review.js) — 같이 바뀜 · [따로 정하기] · 「따로」 · 직접 고른 값은 덮지 않음 · 기본값 결석은 출결을 안 바꿈
- app-week.js — 오늘(밤 12시 마감 전)은 아직이면 안 셈 · 냈으면 셈 · 칸 「오늘」 (today.js 진행 중 기간도 어제 대신 오늘 기준)
- 러닝노트 hub.js — 과제 상세 「이 수업 과제 (L-7~L-1)」 · 「진행 중 · 다음 수업까지 (L~다음 수업 전날)」 · 맨 아래 전체 누적 · 달력 (L = 연 레포트 수업일 · 바로 열면 가장 최근 수업일)

### 5-54. 20261031w — 반 수업 시각 · 종강일 · 담당 운영진 · 필기 QR · 필기 알림 · 문의 안내 (migration-049 · 050 · 새 함수 note-remind)
1. Supabase SQL Editor 에서 `supabase/migration-049-class-time-notes.sql` 실행 (047 · 048 다음 · 여러 번 실행해도 안전 · 확인 다섯 줄 true + 마지막 줄 「시각 넣은 반」에 지금 반 세 개).
   - `staff_phones`(운영진 문자용 번호 · 운영진만 읽음 · 로그인할 때마다 맞춤) · `staff_phone_login` 다시 정의(047 과 같고 번호 저장만 더함)
   - `classes` start_time · end_time · end_on · staff_emails · note_remind(처음 끔) · remind_min(5) · 지금 반 세 개 값 · 12월 반 값(`app_settings.class_presets` · 만들지는 않음)
   - 필기 알림: `note_remind_log`(같은 날 한 번) · `note_remind_prepare`/`note_remind_record`(service_role) · `note_manual_prepare`(운영진) · `note_status` · 문구 두 개(문자 문구 관리)
   - 문의 안내: `app_settings.contact` · `contact_set` · `hub_contact()` · 「레포트 안내」 문구 끝에 카카오톡 채널 한 줄
2. Edge Functions → Deploy a new function → 이름 `note-remind` → `supabase/functions/note-remind/index.ts` → Deploy → **Verify JWT 끄기**. 솔라피 Secrets 는 sms-send 와 같은 것(새로 넣을 키 없음).
3. SQL Editor 에서 `supabase/migration-050-note-cron.sql` 실행 (매분 note-remind 호출 · pg_cron · pg_net). 「pg_cron is not available」이면 대시보드 → Integrations → Cron 을 켠 뒤 다시.
4. 코치룸 반 관리 → 수업 설정에서 반마다 「필기 알림 켜기」 (처음엔 모두 꺼짐 · 켜기 전에는 아무 문자도 안 감) · 설정 → 문의 연락처에 카카오채널 링크.

### 5-55. 20261031x — 「수업」 카드 읽기 쉽게 (함수 lesson-summary 다시 배포 · SQL 없음)
1. Edge Functions → `lesson-summary` 에 `supabase/functions/lesson-summary/index.ts` 다시 붙여 넣고 Deploy (Verify JWT 끔 그대로).
   - 요약 모양: 차시마다 `{ head, points[2~4] }` → 저장은 「머리말\n· 점\n· 점」 (번호는 화면이 「1교시」) · `mode: "reformat"` = 「요약 다시 만들기」(자막 없이 지금 요약을 새 모양으로)
- report-view.js `lessonBlocksHtml` — 새 모양 · 예전 한 줄(「1차시: … — …」)을 같은 모양으로 (러닝노트 레포트 · 수업 영상 탭 · 코치룸 미리보기 같다)
- hub.js — 카드 제목 「10/29(목) 수업」만 · 큰 제목 · 오른쪽 위 「n개」 · # 태그 없앰 · 영상 「▶ 수업 영상 보기」(여러 개면 차시 이름) · 키워드는 수업 영상 탭 카드에서만
- 코치룸 — 「수업 내용」 차시 칸 · 요약 초안 칸 여러 줄 · [요약 다시 만들기]

### 5-56. 20261031y — 날짜별 제출을 「과제 날짜」로 (SQL · 함수 배포 없음)
- app-week.js `normalize` — 과제 기록을 과제 날짜(강 번호의 달력 날짜 → 과제 이름 안의 「10/23(금)」 → 낸 날)로 묶고, 다음 날 마감을 넘겨 낸 과제는 늦게
  (달력이 정시라도 그날 과제가 모두 늦었으면 늦게 · 달력에 없던 과제 날짜는 새 칸 · 조교가 고친 칸은 그대로) — compute · cumulative · 정답률이 같은 기준
- 러닝노트 「날짜별 과제」 — 머리줄 「10/29(목) · 정시 · 67%」 · 개수는 2개 이상일 때만 · [숙제인증] · 이름 안 날짜 뺌 · 「늦게 · 10/29 제출」 · 「▶ 강의 다 봄 / 안 봄」

### 5-57. 20261031z — 새 조교 승인 (migration-051-staff-approval.sql · staff-login 배포)
1. SQL Editor 에서 `supabase/migration-051-staff-approval.sql` 실행 (049 다음 · 확인 줄: approval · 승인 대기 막기 true · 승인됨 n명 = 지금 운영진 모두).
   - `staff.approval` approved · pending · rejected (지금 있는 사람은 approved) · `is_staff` · 원장 확인 · `staff_status` 는 승인된 사람만
   - `staff_phone_login` 처음 보는 번호 → 승인 대기(사용 중 아님) · 거절 → rejected · 시간당 가입 제한 없앰
   - `staff_pending` · `staff_approve` — 사용 중인 운영진 누구나 · `approved_by` 를 운영진 목록에 · 사용 중지 · 다시 사용은 원장만(047 그대로)
2. Edge Function `staff-login` 배포 (문자는 보내지 않는다 · 새로 넣을 키 없음)
- 화면: 「승인을 기다리는 중입니다…」 · 「승인되지 않은 번호입니다」 · 「오늘」 맨 위 「새 조교 승인 대기: 이름(뒤 4자리) [승인] [거절]」(운영진 모두) · 운영진 맨 위 승인 대기

### 5-58. 20261101a — 챙길 학생을 학생 한 명당 한 줄로 (SQL · 함수 배포 없음)
- today.js — 「김민규 · 고2 선수능반 · 10/29 결석 → 보강 영상 안 봄, 자료 안 받음 [확인함]」 · 같은 학생 이유는 한 줄 · 반별 「n명」 · [모두 확인함] · 이름 = 상담 카드 · 최근 수업일이 위 · 2주 지난 것은 「지난 항목 n개」 · 종강 반 제외 · 「확인함 기록 보기」는 맨 아래 작게
- skips.js `checkMany` (여러 건 한 번에 확인함)

### 5-59. 20261101b — 「작성 중」 건너뛰기 · 수강 시작일 기본값 · 코치룸 아이콘 (SQL · 함수 배포 없음)
- today.js · skips.js — 반 카드 「작성 중」 칩 옆 [건너뛰기](묻지 않음 · 아래 「건너뜀 · 되돌리기」 5초) · 「건너뜀」 → [다시 작성하기] · [지난 작성 중 n개 모두 건너뛰기] · 공개한 레포트에는 없음 (report_skips 그대로)
- store.js `defaultStartDate` — 그 반 수업일 중 오늘이거나 앞선 가장 가까운 날 · 첫 수업 전이면 첫 수업일 · 한 명 등록 「수강 시작일: 11/1(토) · 바꾸기」 · 엑셀 넣기 반마다 같은 줄 · 이미 등록된 학생은 그대로
- `supabase/check-start-dates.sql` — 이미 등록된 학생 수강 시작일 분포 (읽기 전용)
- admin/index.html — 탭 아이콘 · 홈 화면 아이콘 `assets/coach-icon.svg` · `coach-icon-180/192.png` (보라 동그라미 · 러닝노트 · 학생 입구는 그대로)

### 5-60. 20261101c — 퇴원 처리를 상담 카드 맨 아래로 (SQL · 함수 배포 없음)
- card.js — 「기본 정보」의 퇴원일 칸(students.left_on · migration-037)을 맨 아래 [퇴원 처리]로 옮김 (마지막 수업일 기본 = 가장 최근 지난 수업일) · 퇴원한 학생은 [다시 다니는 중으로]
- today.js — 반 카드 학생 목록 맨 아래 「퇴원 n명」(접힘 · 이름 = 상담 카드) · 빠지는 곳은 그대로(Store.isActiveOn · inLesson · 서버 필기 알림 left_on)

### 5-61. 20261101d — 과제 기록 「못 불러옴」이 한꺼번에 생기던 것 (함수 app-report 다시 배포)
1. Edge Functions → `app-report` 에 `supabase/functions/app-report/index.ts` 다시 붙여 넣고 Deploy (Verify JWT 설정은 지금 그대로).
- 원인: 「오늘」이 반 4개를 동시에 · 함수가 반마다 8명씩 동시에 → 앱 서버에 한꺼번에 30여 건 · 12초에 끊고 다시 묻지 않음 · 25초가 넘으면 화면이 6명씩 또 부름
- 지금: 화면은 4명씩 한 묶음을 하나씩 차례로 · 함수는 3명씩 · 앱 서버가 바쁘거나(429 · 503) 응답이 없으면 0.7초 · 1.8초 쉬었다가 2번까지 다시 · 화면도 못 불러온 학생만 1.5초 · 4초 뒤 2번까지
- 「오늘」 반 카드 학생 목록 위 「못 불러온 n명 다시 불러오기」(작성 화면과 같음) · 칩에 짧은 이유(링크 없음 · 앱 응답 없음 · 앱 서버 바쁨 …) · 불러온 기록은 지금처럼 10분 기억(다시 불러오기 · 새로고침은 새로)

### 5-62. 20261101e — 입구 문자 · 신입생 웰컴 문자 (SQL 052 · 함수 sms-send 다시 배포)
1. SQL Editor → `supabase/migration-052-welcome-sms.sql` 전체 → Run → 맨 아래 다섯 줄 모두 `true`.
2. Edge Functions → `sms-send` 에 `supabase/functions/sms-send/index.ts` 다시 붙여 넣고 Deploy (Verify JWT 는 지금처럼 끈 채로 · Solapi Secrets 그대로 · 키는 새로 넣지 않는다).
- 학생 명단 「학생 입구」 줄: 「단톡방 안내 문구 복사」 → **입구 문자 보내기** (반 고르기 · 「아직 한 번도 로그인 안 한 학생만」 · 학생 본인 번호로만 · 글은 그 자리에서 고친다)
- 신입생 웰컴: 「자주 쓰는 문구」에 「신입생 웰컴(학생)」 · 「신입생 웰컴(학부모)」 (052 가 예전 「앱 안내(기본)」 글로 만든다) · 한 명 등록은 「웰컴 문자 보내기」(기본 켜짐)면 저장하는 순간 학생 · 학부모 1 · 2 로 · 엑셀 · CSV 는 다 넣은 뒤 묻는다
- 다시 보내기: 상담 카드 [웰컴·앱 설치 안내 다시 보내기] · 명단 반 이름 옆 [반 전체에 웰컴 안내](「아직 앱 링크 연결 안 된 학생만」) · 오늘 같은 사람에게 같은 종류를 이미 보냈으면 「오늘 이미 보냄」으로 빼 둔다
- 칸: {학생이름} {반이름} {첫수업일} {앱입장코드} {러닝노트주소} · 보낸 기록에 「입구 안내」 · 「웰컴 안내」 · 알림톡 템플릿은 그대로

### 5-63. 20261101f — 반 카드 수업 시각 [바꾸기] · 필기 QR 없앰 · 지금 반 세 개 값 넣기 (SQL 053)
1. (먼저 보기만) SQL Editor → `supabase/check-class-times.sql` → Run — 반마다 요일 · 시각 · 종강일 · 필기 문자가 지금 어떻게 들어 있는지 (아무것도 바꾸지 않음).
2. SQL Editor → `supabase/migration-053-class-times.sql` → Run → 맨 아래 세 줄(고2 선수능반 · 목동반 · 반포반)의 DB 이름 · 시각 · 종강 · 「필기 문자 켜짐 · 끝나기 5분 전」 확인. 「못 찾음」 · 「여러 반」이면 그 반은 「오늘」 반 카드 [바꾸기]로 넣는다.
- 「오늘」 반 카드: 「수업 토 18:30~22:00 · 필기 문자 21:55 켜짐 [바꾸기]」 → 그 자리에서 시작 · 끝 · 필기 문자 켜기/끄기 · 끝나기 몇 분 전 · 종강일 · 시각이 없으면 보라 테두리 [수업 시각 넣기]
- 「필기 미제출 n명」은 수업 날 끝나기 n분 전부터 그날 밤까지만 · [필기 QR 띄우기] · QR 화면은 없앴다 (운영진 필기 알림 문자에서도 QR 링크를 뺀다)

### 5-64. 20261101g — 과제 독려 문자 · 학생 줄 버튼 정리 (SQL 054)
1. SQL Editor → `supabase/migration-054-hw-nudge.sql` → Run → 맨 아래 두 줄 `true` (함수 배포 없음 · sms-send · Solapi Secrets 그대로).
- 「오늘」 반 카드 「과제 평균」 줄 「진행 중」 옆 [안 낸 학생 n명에게 독려 문자] — 진행 중 기간(지난 수업 ~ 오늘)에서 마감이 지난 평일 과제를 하나라도 안 낸 학생 (오늘 과제는 마감 전이라 세지 않음 · 앱 과제 기록 기준 · 링크 없는 · 못 불러온 학생은 판단 못 해 뺌) · 0명이면 「이번 주 모두 냄 👍」 · 번호 없음 n명
- 창: 이름 · 밀린 날짜 목록(체크를 빼면 제외) · 「학생에게」 기본 켜짐 · 「학부모에게도」 기본 꺼짐 · 「과제 독려(학생)」 · 「과제 독려(학부모)」 문구(그 자리에서 고치고 [문구 관리에 저장]) · 미리보기 1건 · 확인 한 번 · 오늘 보낸 학생은 「오늘 보냄」으로 빼 둠 · 반 카드에 「오늘 10:20 보냄 4명」 · 보낸 기록 「과제 독려」 · 상담 카드 「과제 독려 문자 10/31」
- 학생 줄 버튼은 [상담 카드] [문자]만 — 학부모 · 학생 화면 미리보기는 상담 카드 맨 위로

### 5-65. 20261101h — 과제 독려 대상 「지난 수업 이후」 (SQL 055)
1. SQL Editor → `supabase/migration-055-nudge-text.sql` → Run → 확인 한 줄 `true` (함수 배포 없음).
- 대상 = 직전 주(가장 최근 수업의 레포트 기간 D-7 ~ D-1 · 「10/24~30」 칩)와 진행 중(지난 수업 ~ 오늘)에서 마감이 지난 평일 과제를 하나라도 안 낸 학생 — 진행 중인 주가 막 시작해도 직전 주에 안 낸 학생이 잡힌다 · 오늘 과제는 마감 전이면 세지 않음
- 학생 줄 칩과 같은 계산 (칩 「3/5」면 밀린 날 2개) · 창 목록과 {밀린날짜}에 밀린 날짜를 모두(날짜 순) 「10/27(월) 10/28(화) 10/30(목)」
- 정말 0명일 때만 연하게 「밀린 과제 없음 👍」 (「이번 주 모두 냄」은 없앰) · 기본 문구도 「이번 주」 → 「지난 수업 이후」 (054 기본 글 그대로일 때만 · 고쳐 저장한 글은 그대로)

### 5-66. 20261101i — 「문자 발송」 보내기 화면 다시 만들기 (SQL · 함수 배포 없음)
- 휴대폰 기준 · 위에서 아래로 ① 누구에게 · ② 무엇을 · ③ 보내기
- ① 반 버튼 큼직하게(여러 개 · 종강한 반은 「종강한 반 보기」 안) → 바로 아래 그 반 학생 체크 목록(기본 전체 · 반별로 묶음 · 「전체 선택/해제」 · 「n명 중 n명」) · 이름 검색(고른 반 안 · 다른 반 학생은 「다른 반」 [+ 추가]) · 받는 사람 [학생] [학부모] [둘 다](기본 학생 · 3 발송 · 바뀐 내용 알리기는 둘 다) · 번호 없음 · 퇴원생은 저절로 빠지고 「번호 없음 n명」
- ② 「자주 쓰는 문구」 버튼 · 「짧게/보통/자세히」 없앰 → 「AI에게 부탁하기」 칸 하나(비었으면 새로 쓰기 · 글이 있으면 부탁대로 고치기 · 기존 text-polish 'revise' · 새 키 없음 · 되돌리기) · 칸 버튼 {학생이름} {반이름} … · 글자 수 · 단문/장문
- ③ 맨 아래 고정 「n명에게 보내기」 · 위에 첫 번째 받는 사람 미리보기 1건 · 확인 한 번 「목동반 학생 11명에게 보냅니다」 · 「보냄 n · 실패 n(이름)」 · 학생 줄 「보냄 18:09」 / 「실패(사유)」
- 다른 화면에서 채워서 여는 곳(반 카드 · 학생 줄 「문자」 · 상담 카드 · 명단 · 3 발송 · 바뀐 내용 알리기 · 내 정보 알리기 · 앱 안내)은 그대로 · 웰컴 · 입구 · 독려 문자는 자기 창(그대로)
- 광고 문자 규칙 · 보낸 기록 · 이미 보냄 · 공개 전 · 형제 번호 · 입장코드 · 카톡 알림톡 · 나에게 시험 발송 · 내 번호로도 한 통은 그대로

### 5-67. 20261101j — 수업 전 예고 문자 · 수업 끝 필기·복습 문자 (SQL 056 · 함수 note-remind 다시 배포)
- 수업 시작 n시간 전(기본 2시간 · 반 카드 [바꾸기]에서 켜기/끄기 · 1~12시간) 학생 본인에게 한 통 — 결석 · 퇴원 · 수강 시작 전 · 번호 없음 · 종강 · 보관 반 제외 · 학부모 안 감 · 같은 날 한 번(pre_remind_log)
- 지난 수업 이후(D-7 ~ D-1) 마감 지난 평일 과제 중 안 낸 날이 있으면 「수업 전 예고(밀린 과제)」 · 없으면 「수업 전 예고(다 함)」 · 칸 {학생이름} {반이름} {수업시각} {밀린날짜} {오늘수업} · 앱 기록을 못 받은 학생은 보내지 않음
- 056 을 처음 돌릴 때 지금 운영 중인 반(시작 시각 있음 · 종강 전)은 켜짐 · 반 카드 「수업 전 문자 16:30 켜짐」 · 보낸 날 「16:30 예고 문자 보냄 11명(밀린 4명)」 · 보낸 기록 「수업 전 예고」
- 수업 끝 n분 전 필기 문자 → 필기·복습 문자 — 둘 다 남음 「…오늘 필기 사진과 복습테스트 기록 올려 주세요: (링크)」 · 필기만 · 복습테스트만 · 둘 다 냈으면 안 보냄 · 그날 복습테스트가 없는 반은 필기 문구만 · 선생님 표시(미응시 · 결석 · 응시)는 낸 것으로
- 링크 — 필기만 `/me/#코드/photo/날짜` · 복습테스트만 `/me/#코드/review`(입력 카드가 바로 열림) · 둘 다 `/me/#코드/todo/날짜`(입력 카드 + 「📷 오늘 필기 사진도 올려 주세요 [필기 올리기]」) · 학생 링크가 없으면 `/s/?note=` · `?review=` · `?todo=` 반
- 문구 「필기·복습 알림(둘 다)」 「필기·복습 알림(복습테스트만)」 추가 (필기만은 예전 「필기 알림(학생)」) · 반 카드 「필기·복습 문자 21:55 켜짐」
- 배포: `supabase/migration-056-pre-remind.sql` 실행 → Edge Function `note-remind` 다시 배포 (050 매분 예약 · 솔라피 Secrets 그대로 · 새 키 없음)

### 5-68. 20261101k — 홈 화면 앱 · 안내 띠 (SQL 057 · 함수 배포 없음)
- 러닝노트 `s/manifest.webmanifest` — 이름 「러닝노트」 · RUN 아이콘(192 · 512 · maskable) · 시작 `/s/?app=1`(로그인돼 있으면 바로 내 러닝노트 · 학생 로그인이 없으면 이 기기에서 마지막으로 연 러닝노트) · 범위 `/marathon-hub/` · standalone
- 코치룸 `admin/manifest.webmanifest` — 이름 「코치룸」 · 보라 동그라미(192 · 512 · maskable) · 시작 `/admin/` · 범위 `/marathon-hub/admin/` (러닝노트와 다른 앱 · 더 좁은 범위라 /admin/ 은 코치룸 앱으로)
- `/me/` 는 아이폰이 아닐 때만 manifest 를 스크립트로 붙임 — 아이폰은 개인 링크 주소 그대로 홈 화면에 담김 · 세 화면 모두 apple-mobile-web-app-capable
- 서비스워커 `sw.js`(러닝노트) · `admin/sw.js`(코치룸) — 화면을 저장하지 않고 인터넷이 끊겼을 때 안내 한 장만
- `assets/a2hs.js` — 휴대폰에서 로그인한 직후 첫 화면 맨 위 띠 「📱 홈 화면에 추가하면 앱처럼 바로 열려요 [추가하기] [다음에]」 · 안드로이드 바로 설치 창 · 안 되면 ⋮ 그림 · 삼성 인터넷 ≡ 그림 · 아이폰 사파리 3단계 그림 · 아이폰 다른 브라우저 「사파리로 열어 주세요」 + 주소 복사 · 카카오톡 안은 「다른 브라우저로 열기」 먼저 · PC · 설치됨이면 없음 · [다음에] 7일 · 세 번이면 그만 · 러닝노트 내 정보 · 레포트 맨 아래 · 코치룸 더보기 「📱 홈 화면에 추가하는 법」
- 웰컴 · 입구 문자 기본 문구 끝 「홈 화면에 추가해 두면 앱처럼 바로 열려요.」 (`supabase/migration-057-a2hs-text.sql` — 052 기본 글 그대로일 때만)

### 5-69. 20261101l — 수업 전 예고 문자 3시간 전 · 학생마다 제출 수 (SQL 058 · 함수 note-remind 다시 배포)
- 기본 「수업 시작 3시간 전」 (반 카드 [바꾸기]는 그대로) · 058 이 지금 반 중 예전 기본 2시간 그대로인 반을 3시간으로 (결과에 반마다 시각)
- 함수가 학생마다 직전 수업 이후(D-7 ~ D-1) 마감 지난 평일 과제를 셈 — 전체수(과제 있던 평일 · 면제 · 수강 시작 전 제외) · 제출수(늦게 낸 것 포함) · 밀린날짜 · 오늘 과제 · 토 · 일 주중 복습은 안 셈
- 문구 넷 「수업 전 예고(다 냄)」 · 「(일부 냄)」(절반 이상) · 「(많이 밀림)」(절반 미만) · 「(과제 없음)」(전체 0) · 칸 {학생이름} {수업시각} {제출수} {전체수} {밀린날짜} {오늘수업} · 이모지 없음 · 056 의 두 문구는 고친 적 없으면 지움
- 문자 발송 → 자주 쓰는 문구 맨 위 「수업 전 예고 문자」 — 네 문구 나란히 · 우리 반 학생 한 명 기준 미리보기(숫자는 예시) · [고치기]
- 반 카드 「수업 전 문자 15:30 켜짐」 · 보낸 뒤 「15:30 보냄 11명(다 냄 5 · 일부 4 · 밀림 2)」
- 배포: `supabase/migration-058-pre-counts.sql` 실행 → Edge Function `note-remind` 다시 배포

### 5-70. 20261101m — 바뀌지 않은 칸 안전장치 · 과제 독려 {밀린날짜} (함수 sms-send · note-remind 다시 배포 · SQL 없음 · 확인용 check-unfilled-sms.sql)
- 원인: 「문자 발송 → 보내기」(학생 줄 [문자] 등 같은 화면)에서 「자주 쓰는 문구」의 「과제 독려(학생)」을 고르면 {밀린날짜}를 채우는 곳이 없었다 — 화면 미리보기(sms.js render)와 실제 발송(sms-send → SQL sms_prepare)은 다른 코드인데 둘 다 {밀린날짜}를 몰라 그대로 나갔다 · 「오늘」 독려 창(welcome.js)은 채워서 보낸다
- 문자 발송 화면도 {밀린날짜}를 「오늘」 과제 기록(과제 독려와 같은 계산 · Today.missFor)으로 채우고 같은 날짜끼리 묶어 보냄 · 날짜는 「10/27(화)·10/29(목)」
- 안전장치: 보내기 직전 글에 {…} · #{…} 칸이 남으면 그 사람에게는 보내지 않고 「바뀌지 않은 칸이 있어 보내지 않음: {밀린날짜}」로 실패 — 화면(sms.js · welcome.js 경고 · 확인 창 · 결과 띠) · 함수 sms-send(모든 화면 발송의 마지막 관문) · note-remind(수업 전 예고 · 필기·복습 알림 예약 실행) · 카톡 알림톡은 템플릿 칸 방식이라 제외
- `supabase/check-unfilled-sms.sql` — 오늘 칸이 남은 채 나간 문자(이름 · 시각 · 받는 곳 · 결과 · 묶음) · 묶음마다 몇 명 (읽기만)
- 배포: Edge Function `sms-send` · `note-remind` 다시 배포 (SQL 없음)

### 5-71. 20261101n — 과제 기호 ● 정시 · △ 늦게 · ✕ 미제출 (SQL · 함수 배포 없음)
- 「◐ 늦게 제출」 → 「△」 · 「○ 미제출」 → 「✕」 · 「● 정시 제출」 그대로 · 강의 줄 ✓ 다 봄 · – 안 봄 그대로
- 바뀐 곳: 코치룸 학생 7일 과제표(today.js) · 러닝노트 · 레포트 · 미리보기 7칸(app-week.js) · 아래 설명 한 줄 · 상담 「지난번 약속」 과제 기록(quicknote.js) · 설명서
- 색: 정시 초록 · 늦게 주황 · 미제출 빨강 — 러닝노트 · 레포트 7칸도 코치룸과 같게(예전 보라 · 주황 · 회색) · △ ✕ 는 ● 보다 가늘어 굵게 · 휴대폰 크기 맞춤

### 5-72. 20261101o — 수업 영상 없이 공개한 레포트 (SQL 059 · 함수 배포 없음)
- 지금까지: 영상이 없으면 레포트 · 러닝노트 수업 카드에 영상 칸이 아예 없었다 · 영상은 공개한 레포트에 담지 않고 러닝노트를 열 때마다 lesson_videos 에서 받아서 공개 뒤에 넣어도 다시 공개 없이 바로 보였다(그대로)
- 영상이 없으면 그 자리에 연하게 「수업 영상은 올라오는 대로 여기에 추가됩니다」 (학생 · 학부모 · 미리보기 같음)
- 반 전체 영상을 새로 넣고 저장하면 한 번 「수업 영상이 올라왔다고 알릴까요? [학생에게] [학생+학부모] [안 보냄]」 → 문자 발송 화면을 그 반 · 받는 사람 · 문구로 채워 연다 · 문구 「수업 영상 알림」(migration-059 · {날짜} {러닝노트주소})
- 「오늘」 반 카드 레포트 칩 — 공개한 레포트인데 그 수업 영상이 없으면 작게 「영상 없음」

### 5-73. 20261101p — 앱 클래스 · 앱 핀번호(입장코드) (SQL 060 · 함수 app-report 다시 배포)
- 마라톤 앱 「핀번호」 = 코치룸 「앱 핀번호(입장코드)」 = classes.app_code (040 그대로) · 사람에게 보이는 「앱 입장코드」를 「앱 핀번호(입장코드)」로 (반 관리 · 문자 발송 · 웰컴 창 · 학생 등록) · 문자 칸 {앱입장코드} 그대로 · 문자 치환 · 웰컴 자동 발송은 이 값
- 「오늘」 반 카드 수업 시각 줄 아래 「앱 클래스: … · 핀번호 … [바꾸기]」 — 클래스 이름 = 반 학생들 앱 링크 classTitle 중 가장 많은 값 · [바꾸기]로 그 자리에서 핀번호 저장(class_app_code_set)
- 클래스 바뀜 — classes.app_class(지난번 기억 · migration-060)와 다른 학생이 절반 이상이면 노란 띠 「앱 클래스가 바뀌었어요: 새 이름 · 핀번호를 확인해 주세요 [앱 관리자 열기 ↗] [핀번호 넣기] [그대로]」 · 핀번호를 넣거나 [그대로] → 새 이름 기억 · 사라짐 · 처음에는 조용히 기억만
- 반 안에서 클래스가 다른 학생 「앱 클래스가 다른 학생 n명」(누르면 이름 · 클래스)
- 설정 「마라톤 앱 관리자 주소」(app_settings app_admin · 주소만 · 계정은 기존 로그인 정보 복사 버튼으로만)
- app-report — 「오늘」 반 단위 기록에도 classTitle (다시 배포 전에는 앱 클래스 줄이 「아직 모름」)
- 배포: `supabase/migration-060-app-class.sql` 실행 → Edge Function `app-report` 다시 배포

### 5-74. 20261101q — 반 카드 앱 핀번호 줄 (SQL · 함수 배포 없음)
- 핀번호 없으면 「핀번호 [넣기]」(보라 테두리) · 있으면 「핀번호 993677 [바꾸기]」 (예전 「핀번호 없음 바꾸기」)
- [앱에서 확인 ↗] — 클래스 이름 복사 + 설정 「마라톤 앱 관리자 주소」 새 창 · 「클래스 이름이 복사됐어요. 앱에서 검색해 핀번호를 확인하세요」 · 주소 없으면 「설정 → 마라톤 앱 주소를 넣어 주세요」 · 바뀜 띠 [앱 관리자 열기 ↗]도 같은 동작
- [넣기] · [바꾸기] → 그 자리 숫자 입력칸 + [저장] · 붙여 넣기(띄어쓰기 · 다른 글 빼고 핀번호만) · 저장하면 바로 「핀번호 993677」
- 같은 앱 클래스(학생 링크 classTitle 대표값 · 없으면 기억한 값)를 쓰는 다른 반이 있으면 저장할 때 「같은 앱 클래스인 목동반에도 넣을까요? [같이 넣기] [이 반만]」 (핀번호가 이미 같은 반은 빼고)

### 5-75. 20261101r — 걱정 문자 · 과제 칸 메뉴 (SQL 061 · 함수 배포 없음)
- 걱정 문자 공통 창(worry.js) — 「오늘」 챙길 학생 줄 [문자](「확인함」 왼쪽) · 반 이름 줄 「n명에게 각각 문자」(학생별 초안 차례로 · 한 번에 보냄) · 과제 칸 메뉴 [걱정 문자 보내기]
- 받는 사람 [학생] [학부모] [둘 다] — 기본 결석 반복 → 학부모 · 과제 · 복습테스트 · 보강 영상 · 자료 → 학생
- 사유(숫자 · 날짜)로 만든 기본 문구 → text-polish revise 로 말투 원칙대로 3~4줄 (학부모: 부드럽게 · 답장 · 사유 설명 요구 없음 / 학생: 「걱정돼서 연락했어요」 + 작은 행동 하나 · 캐묻기 · 혼내기 없음 / 꼭 · 반드시 · 무조건 없음 — 어기면 기본 문구) · 「AI에게 부탁하기」 · Claude 에는 {학생이름} 자리표시 글만
- 상담 내용 · 약속은 넣지 않는다 · 학생 1명이면 확인 창 없이 · sms-send 목적 worry · { } 칸 남으면 안 보냄 · 「오늘 이미 걱정 문자 보냄」 · 보낸 뒤 그 사유 「확인함」 + 상담 카드 「걱정 문자 보냄 · 사유 · 받는 사람 · 날짜」
- 과제 칸 메뉴 — 「10/29(목) 과제 · 미제출」 · [상담 기록 남기기](분류 「과제」 · hw_day · 과제 상태 그대로 · 칸에 작은 점) · [걱정 문자 보내기] · 작게 접힌 「상태 고치기 ▾」 안에만 늦게 / 제출 / 면제 · 면제 확인 「면제는 그날 과제를 세지 않습니다… [그래도 면제] [취소]」 · 「면제 사유(예: 병결)」
- 학생 줄 「상담 +」 → 「상담 기록 +」
- 데이터 바로잡기 — `supabase/check-exempt-notes.sql`(읽기 전용 · 지난 3일 면제 + 사유) · `supabase/fix-exempt-to-notes.sql`(맨 위 목록 · id 를 넣어야 실행됨 · 면제 앞 상태로 되돌리고 사유를 상담 기록 「과제」로)
- 배포: `supabase/migration-061-worry-sms.sql` 실행

### 5-76. 20261101s — 퇴원 사유 · 퇴원 기록 (SQL 062 · 함수 배포 없음)
- 상담 카드 [퇴원 처리] — 마지막 수업일 + 「퇴원 사유」 버튼 하나 이상(일정 · 다른 학원 · 성적 · 거리·이사 · 비용 · 개인 사정 · 기타 · 필수 — 안 고르면 [퇴원 처리] 못 누름) + 메모(선택)
- 저장 → 상담 기록 분류 「퇴원」 「퇴원 · 마지막 수업 11/14 · 사유: 일정, 다른 학원 · 메모」(student_notes.leave_on · leave_reasons · 처리한 사람 · 날짜는 서버) · [다시 다니는 중으로] → 「재등록 · 11/20」
- 사유 · 메모는 상담 기록이라 운영진만 (학생 · 학부모 화면 · 문자는 student_notes 를 읽지 않음)
- 이미 퇴원했는데 사유 기록이 없으면 상담 카드에 작게 「퇴원 사유 넣기」
- 더보기 「퇴원 기록」(leaves.js) — 기간별 반 · 이름 · 마지막 수업일 · 사유 · 사유별 몇 명 · 「사유 없음 n명」
- 배포: `supabase/migration-062-leave-reasons.sql` 실행 (061 다음)

### 5-77. 20261102a — 학생 한 명 문자 받는 사람 한 줄씩 (SQL · 함수 배포 없음)
- 걱정 문자 창(챙길 학생 [문자] · 과제 칸 걱정 문자) · 학생 줄 / 상담 카드 [문자](문자 발송 화면 · 학생 한 명) — [학생][학부모][둘 다] 대신 실제 받는 사람 체크: 「학생 · 이름 · 1234」 「학부모1 · 관계 · 5678」 「학부모2 · 9012」
- 예전 [학부모]는 학부모1 · 2 번호 모두, [둘 다]는 학생 + 학부모1 + 학부모2 에 갔다
- 번호는 뒤 4자리만 · 관계 이름(호칭)은 저장돼 있을 때만 학부모1 줄에 · 번호 없음은 흐리게(못 고름) · 학부모2가 학부모1과 같은 번호면 못 고름
- 기본 한 명: 결석 반복 → 학부모1, 과제 · 복습테스트 · 그 밖 → 학생 (번호가 없으면 다음 사람) · 문자 발송 화면 학생 한 명은 학생
- 걱정 문자 — 학생을 고르면 학생용, 학부모를 고르면 학부모용 · 같이 고르면 「학생용」「학부모용」 탭 두 개(각각 고침) · [최지민 학부모1에게 보내기]
- 상담 카드 기록에 실제로 받은 사람 「걱정 문자 보냄 · 사유 · 학생 · 학부모1 · 날짜」
- 반 단위 창(전체 문자 발송 · 독려 · 웰컴)은 그대로

### 5-78. 20261102b — 설정 빈 칸 「예:」 · 「아직 비어 있음」 / 「저장됨」 (SQL · 함수 배포 없음)
- 「오늘」 설정 창 — 빈 칸의 회색 예시 글이 저장된 값처럼 보여 헷갈렸다 → 예시 글 앞에 「예:」 · 더 연한 색(기울임)
- 칸 아래 작게 「아직 비어 있음」 / 「✓ 저장됨」(setstate.js · 입력 중인 글이 아니라 저장된 값 기준): 마라톤 앱 관리자 주소 · 카카오채널 링크 · 마라톤 사이트 아이디 · 비밀번호

### 5-79. 20261102c — 설정 링크 칸 http:// → https:// (SQL · 함수 배포 없음)
- 마라톤 앱 관리자 주소 · 카카오채널 링크 · 앱 설치 링크(문자 발송 → 연결 상태) — 저장할 때 앞뒤 공백(줄바꿈 · 전각 공백 포함)을 지우고, http:// 로 넣으면 오류 없이 https:// 로 바꿔 저장 · 칸에도 고친 값(SetState.url)


### 5-80. 20261102d — 러닝노트 「날짜별 제출」 달력 기호 (SQL · 함수 배포 없음)
- 날짜 숫자 아래 ● 정시(초록) · △ 늦게(주황) · ✕ 미제출(빨강) — 7일 과제표(.aw-hw--*)와 같은 기호 · 같은 색 · 칸 배경은 아주 연하게
- 토 · 일 작게 「주중 복습」(앱에 냈으면 ✓) · 과제 없던 날 · 아직 오지 않은 날 빈칸 · 오늘 마감 전 「오늘」
- 수강 시작 전 = 흐린 빈칸(날마다 「신입생」 없음) · 달력 제목 옆에 「수강 시작 10/13」 한 번
- 「이 레포트 기간」 보라 테두리 그대로 · 설명 줄 「● 정시 △ 늦게 ✕ 미제출 · 주중 복습(토·일) ✓ 냄 · □ 이 레포트 기간」 · 휴대폰 기호 크기

### 5-81. 20261102e — 레포트 발송 목록 빠진 학생 (SQL 실행 · 함수 배포 없음)
- 세는 기준: 전체 = 그 반 다니는 학생(퇴원 처리 안 한 학생 · 수강 시작 전 신입생 포함) · 공개 = 그 주 공개된 레포트가 있는 학생 · 발송 = 그 주 「보냄」 기록(레포트 안내 문자 성공 · 카톡)
- 「미제출 레포트 n」(전체 − 발송 · 학생 과제 미제출이 아님) → 「레포트 발송 안 됨 n명」
- 상태 칩 칸 고정 폭(108px) 없앰 · 좁은 화면은 칩이 이름 아래 줄 · 칩 · 숫자 줄 줄바꿈 (겹침 없음)
- 「공개 n/전체 · 발송 n/전체」 · 「레포트 발송 안 됨 n명」을 누르면 바로 아래 빠진 학생 이름 · 이유(레포트 작성 전 · 작성 중(공개 안 함) · 번호 없음 · 문자 발송 실패(사유) · 바뀌지 않은 칸 · 수강 시작 전 · 퇴원 대상 제외 · 아직 안 보냄)
- 이름 → 그 주 작성 화면의 그 학생 카드 · 발송 실패 [다시 보내기] → 문자 발송 화면(그 학생 · 그 주 레포트 안내)
- 읽기 전용 확인 SQL `supabase/check-report-missing.sql` (맨 위 반 이름 · 수업일 · 지금 반포반 11/1)

### 5-82. 20261102f — 「오늘」 반 카드: 펼치기 버튼 · 나간 레포트 바로 보기 · 어제 반 전체 과제 0명 (SQL · 함수 배포 없음)
- 학생 목록 — 카드 아래 전체 폭 「▼ 학생 11명 펼치기」 / 「▲ 접기」(연한 보라 · 46px · 휴대폰 48px) · 반마다 이 기기에 기억(예전과 같은 mhub.today.open)
- 레포트 발송 칩 — 공개된 수업 칩(예: 「11/1(일) 100%」)은 누르면 그 수업 레포트를 학부모 화면 미리보기 · 위 ◀ 학생 이름 ▶(공개한 학생만 · ← → 키) · 「작성 중」은 예전처럼 작성 → 발송 화면
- 레포트 발송 줄 끝 「최근 레포트 보기 ↗」 — 최근 3번 수업 중 가장 최근에 공개된 수업 레포트를 같은 방식으로
- 어제(평일 · 공휴일 제외 holidays.js) 반 전체 과제 제출 0명이면 노란 띠 「어제(11/3 화) 반 전체 과제 제출 0명 · 앱 클래스가 바뀌었을 수 있어요 … [앱에서 확인 ↗] [링크 다시 연결] [괜찮아요]」
  - 안 띄움: 종강한 반 · 수강 시작 전 학생을 뺀 인원 3명 미만 · 그날 과제가 아무에게도 없던 날 · 아직 불러오는 중
  - 과제 기록을 못 불러온 학생(링크 없음 · 만료 · 실패) 절반 이상 → 「과제 기록을 못 불러와 확인할 수 없어요」
  - 「앱 클래스가 바뀌었어요」와 같은 날이면 한 띠 · [괜찮아요] = 그날만 숨김(이 기기) · 다음 평일도 0명이면 다시 · [링크 다시 연결] = 그 반 과제 링크 칸
- 공휴일 목록(holidays.js)은 손으로 넣었다 — 2026 · 2027 · 해마다 정부 발표를 보고 더한다

### 5-83. 20261102g — 학생 목록 펼치기 버튼 다시 (SQL · 함수 배포 없음)
- 20261102f 의 카드 아래 전체 폭 보라 버튼을 없애고 예전 자리(학생 목록 바로 위 머리줄 왼쪽)로 — 테두리 있는 작은 알약 「학생 11명 ▾」 / 같은 자리 「접기 ▴」 · 보라 글자 · 누르는 영역 40px(휴대폰 42px) · 마우스를 올리면 연한 배경
- 펼친 동안 머리줄(버튼 · 칸 이름)이 카드 안에서 화면 위(탭 막대 아래 · --td-sticky)에 붙어 따라옴 → 어디서든 바로 접기
- 접으면 그 반 카드 머리가 화면 위로 지나가 있을 때만 그 카드 머리로 부드럽게 이동 · 펼침 기억은 그대로

### 5-84. 20261103a — 설명 상자(툴팁)가 머리줄에 가리지 않게 (SQL · 함수 배포 없음)
- 과제 칸(5/5) · 칸 이름 머리줄의 설명 상자를 칸 안 CSS(::after)에서 화면 맨 위층 한 장(admin/tip.js · #tipLayer · position: fixed)으로 — 카드 테두리 · 머리줄 · 화면 위에 붙어 따라오는 머리줄 어디에도 가리지 않음
- 칸 위에 띄우되 위 자리가 모자라면(첫 줄 · 머리줄 바로 아래 · 위 탭 막대 · 화면 위 끝) 칸 아래쪽 · 오른쪽 · 왼쪽 끝은 화면 안으로 당겨 맞춤(8px 여백 · 최대 320px · 길면 줄바꿈)
- 휴대폰(마우스 없음): 칸을 누르면 같은 설명이 뜨고(누른 동작은 그대로) 바깥을 누르면 · 화면을 움직이면 닫힘 · 마우스: 올리면 뜨고 벗어나면 닫힘 · 키보드: 칸에 들어가면 뜸 · Esc 닫힘
- 「오늘」 화면의 다른 설명(레포트 칩 · 영상 없음 · 수업 시각 줄 · 띠 버튼 · 반 평균 칩 …, 예전 title)도 같은 상자 — 처음 쓸 때 title 을 data-tip 으로 옮겨 브라우저 기본 설명과 두 번 뜨지 않음

### 5-85. 20261103b — 복습테스트 「이번 주 다른 시험으로 바꾸기」 반 전체 (migration-063 · 함수 배포 없음)
- **SQL** `supabase/migration-063-review-alt.sql` (062 다음 · 여러 번 실행해도 안전 · 기록은 지우지 않음)
- 표의 시험 이름 머리를 누르면 메뉴 [이번 주 다른 시험으로 바꾸기] [이번 주 이 시험 빼기] (대체 시험 머리는 [원래 시험으로 되돌리기])
- 바꾸기 = 대체 시험 이름 · 전체 문항 수(선택) → [적용] — 이번 수업에만 반 전체. 서버(review_alt_set)는 대체 시험을 그 주 새 시험 한 줄(alt_of)로 만들고 원래 시험은 그 주만 끈다(alt_to)
  - 원래 시험 점수가 있으면 「n명이 원래 시험 점수가 있어요. 그대로 둘까요?」 [그대로 두기](keep_orig · 레포트에 원래 점수) / [대체 시험으로 바꾸기](원래 점수는 남겨 두고 쓰지 않음)
  - 결석은 결석 그대로 · 점수 안 넣은 학생 코치룸 「대체 · 점수 입력 전」 [점수 입력] · 레포트 「대체 시험 응시 · 파이널 모의고사」(미응시라고 쓰지 않음) · 점수 넣으면 「파이널 모의고사 17/20 · 85점」
  - 적용 뒤 5초 「반 전체를 파이널 모의고사로 바꿨어요 · 되돌리기」(review_alt_clear · 대체 점수가 있으면 되돌리지 않음)
- 평균 · 그래프에서 원래 시험과 섞지 않음(staff_class_weeks 주차 평균 · _hub_trend_of 복습 줄 · 시험별 평균은 따로 한 줄) · 결석 기본값 · 챙길 학생 · 「오늘」 반 카드(review_default_absent · review_missing · coach_cycle)에서 미응시로 세지 않음
- 학생 한 명 대체: 칸 [미응시] → 사유 「대체 시험」(예전 「다른 시험으로 대체」) · 칸 · 레포트 「대체 시험」 · 미응시로 세지 않음
- 휴대폰: 시험 머리 칸 폭 전체 44px · 메뉴 버튼 44px · 메뉴는 표 안 흐름이라 가로 스크롤 칸에 잘리지 않음

### 5-86. 20261106a — 휴대폰(480px 이하) 학생 목록 세 줄 카드 (SQL · 함수 배포 없음)
- 원인: 391px 이상은 격자가 고정 폭(이름 11.5em + 92px 칸 3개 = 473px)이라 412px 화면에서 줄이 목록(358px)보다 넓어 페이지 전체가 밀림 · 버튼 칸 폭이 0이라 버튼이 칸 위에 겹침 · 390px 이하는 이름 칸 73px 에 「링크 확인 필요」가 들어가 이름이 사라짐 · 보라 세로줄은 오늘 수업 반 카드의 테두리(넘친 줄이 가로지름)
- 「오늘」 학생 줄: 1줄 이름 · 신입 · 「상담 없음」(작게) · [⋯] / 2줄 기간 이름(아주 작게) / 3줄 세 칸(화면 폭에 맞춤) · 「링크 확인 필요」는 자리가 없으면 이름 다음 줄
- [⋯] 메뉴(아래로): 상담 카드 · 문자 · 상담 기록 + (앱 열기 링크가 있으면 그 아래) · 메뉴 안 버튼을 누르면 닫힘 (예전엔 상담 기록 + 를 눌러도 안 닫혔음)
- 이름을 누르면 과제 상세(가장 최근 레포트 기간) · 다시 누르면 닫힘 · 열 기간이 없는 학생(링크 없음 · 못 불러옴)은 예전처럼 상담 카드 · PC 는 이름 = 상담 카드 그대로
- 과제 상세: 칸을 좁히고 글자를 줄여 7칸이 폭 안 · 칸이 더 많은 기간은 그 칸만 옆으로 밀림 (예전 420px 이하 「7칸 고정」은 날 수와 안 맞았음)
- 보라 세로줄 없앰: 480px 이하에서 오늘 수업 · 내 반 카드는 위쪽 보라 띠로
- 학생 → 명단(720px 이하 카드): 버튼 여섯 개가 한 줄을 넘어 미리보기 두 개가 왼쪽 화면 밖으로 사라지던 것 → 줄바꿈 · 펼친 과제 상세가 칸 이름 자리(58px)만큼 밀리던 것 · 이름이 빨간 표시에 잘리던 것
- 레포트 발송 → 3 발송: 이름이 「라마바사…」로 줄던 것 → 이름 그대로 · 버튼이 다음 줄로. 1 작성 · 2 공개는 재 보니 넘침 없어 그대로
- PC · 481px 이상 「오늘」: 요소 위치 전부 예전과 같음(481 · 600 · 720 · 1024 · 1280px 비교) · 화면 시험 12개(375 · 412px)

### 5-87. 20261106b — 휴대폰 학생 목록 기준 480 → 600px (SQL · 함수 배포 없음)
- 5-86 의 세 줄 카드 · 이름 → 과제 상세 · 칸 좁히기 · 위쪽 보라 띠를 접는 폰 · 작은 태블릿(481~600px)까지 — 481~550px 에서 줄이 카드보다 넓어 페이지가 밀리던 것 · 601px 이상 그대로

### 5-88. 20261106c — 종강일 수업 레포트가 「오늘 할 일」에서 빠지던 것 (SQL · 함수 배포 없음)
- 원인: today.js 가 종강일이 지나면(isEnded) 그 반 학생 · 반 카드를 먼저 지워, 종강 다음 날 마지막 수업 레포트를 셀 반이 없었음
- 반이 「오늘」 · 발송 차례에서 빠지는 때 = 종강일이 지나고 마지막 수업 레포트를 다 보내거나 건너뛴 뒤 · 그 전까지 할 일 · 탭 배지 · 반 고르기 「안 보냄 n」 · 반 카드 「종강 · 마지막 레포트 남음」(다음 수업 · 자동 문자 줄 · 앱 클래스 칸 · 독려 문자 · 진행 중 칸 없음)
- 보내거나 건너뛰면 맨 아래 「종강 n개 반」으로 접힘 · 레포트 발송 반 고르기 「종강」 안에서 계속 볼 수 있음
- 종강일 뒤 같은 요일을 수업으로 세지 않음 · 필기 · 수업 전 자동 문자와 챙길 학생은 그대로 종강일 다음 날부터 멈춤

### 5-89. 20261106d — 코멘트 칸 하나 · AI에게 부탁하기 (text-polish 다시 배포)
1. Edge Functions → `text-polish` → `supabase/functions/text-polish/index.ts` 전체로 Deploy (push 전에 — 안 하면 빈 칸에 쓴 부탁을 함수가 무시한다)
- 「지금은 다듬기가 안 됩니다」 원인(코드로 확인): 함수 글 검사가 부탁 문장을 근거에서 빼서, 부탁에 쓴 날짜 · 숫자(12/27(일) …)가 글에 들어가면 「없던 숫자」로 거절 · 화면에는 이유 없이 같은 문구. 실제 이유별 횟수는 읽기 전용 `supabase/check-polish-errors.sql`
- 반 공통 · 학생 코멘트 — 칸 하나(그 글이 그대로 나감) · 칸 위 [비우기](5초 [되돌리기]) · [되돌리기](바로 전 글) · 칸 아래 빠른 버튼(더 짧게 · 더 따뜻하게 · 과제율 빼기 · 복습테스트 빼기 — 누르면 바로) · 「AI에게 부탁하기」 한 줄 + [써 줘]
- 빈 칸 = 부탁대로 새로 쓰기(자료 참고 · 부탁 없으면 자료만) · 글 있음 = 부탁대로 고치기 · 없앤 것: [AI로 초안 쓰기] [AI로 다듬기] [칸에 넣기] [처음부터 다시 쓰기] [그대로 두기] · 초안 칸 · 칸에 글이 있을 때 초안 끝에 붙이던 동작 · 이 칸의 「반 기본으로 기억하기」 체크(저장된 요청은 그대로 적용 · 반 관리에서 지움)
- 함수: 부탁 문장의 날짜 · 숫자 · 링크 허용(모든 revise) · ask 일 때 자료에 없는 숫자 · 요일은 거절 대신 「확인할 것」 · 실패 이유 why(timeout · auth-key · credit · rate-limit · overload · check …)를 돌려주고 함수 로그에 남김(글은 안 남김)
- 실패: 「AI 응답이 늦어요. 잠시 뒤 다시 눌러 주세요 (이유)」 · 칸 글 · 부탁 문장 그대로 · 브라우저 콘솔에 자세히 · 화면 70초 기다림
- 공지 · 문자 · 수업 내용 칸은 예전대로

### 5-90. 20261106e — 러닝노트 날짜별 과제 퍼센트를 정답률로 분명하게 (SQL 없음 · app-report 다시 배포하면 문제 수까지)
- 그 퍼센트 = 앱의 정답률(correctRate) · 날짜 줄은 그날 과제 평균 · 진행률 · 제출률이 아님
- 날짜 줄 · 지문 줄: 맞힌 수 · 문제 수를 알면 「정답 3/4 75%」(75%는 작게) · 모르면 「정답률 75%」 · 퍼센트에서 개수를 짐작하지 않음 · 날짜 줄은 모두 알 때만 합산
- app-report: 앱이 맞힌 수 · 문제 수 항목을 보내면 넘김 (이름이 다르면 코치룸 미리보기 「앱이 보내는 항목 이름」을 보고 CORRECT_KEYS · TOTAL_KEYS 에 추가)
- 코치룸: 같은 칸은 학부모 화면 미리보기뿐(같은 코드) · 레포트 과제 칸 · 기간 요약 · 영역별은 이미 「정답률」 글자가 있어 그대로

### 5-91. 20261106f — 러닝노트 과제 상세 파트 칩 (SQL · 함수 배포 없음)
- 지문 줄: [과학기술] 정답 3/4 75% … 정시 / 아래 줄에 지문 제목 작게 · 날짜 줄: 과제 하나면 「[과학기술] · 정답 3/4」 · 여럿이면 파트 이름만(정답률은 지문 줄)
- 파트 = 과제 이름 앞 「독서-」 「문학-」을 뗀 앱 이름 그대로 (AppWeek.partOf) · 앞부분이 없어도 아는 이름(현대시 · 과학기술 …)은 뗌 · 모르면 칩 없이 예전 한 줄 · 「독서 A」 「화작」 같은 이름은 칩 없음
- 칩 색 독서 보라 · 문학 분홍 두 가지 · 아래 「영역별 정답률」 막대도 같은 색(모르는 영역은 예전 색) · 코치룸 학부모 화면 미리보기도 같은 코드

### 5-92. 20261106g — 모든 발송 사본을 원장 휴대폰으로 (migration-064 · 함수 sms-send · note-remind 다시 배포)
1. SQL Editor → `supabase/migration-064-send-copy.sql` → Run (063 다음 · 여러 번 실행해도 안전 · 예전 기록은 보내지 않음)
2. Edge Functions → `sms-send` · `note-remind` 각각 index.ts 전체로 Deploy (Verify JWT 끈 채로 · kakao-send 는 그대로)
- 받는 번호: 새 칸 없음 · 원장 역할(teacher) 계정의 「내 시험 번호」(직원마다 따로 저장 · 조교 번호로는 안 감) · 비어 있으면 안 보냄(나중에 넣어도 밀린 것 안 보냄)
- 어떻게: sms-send · note-remind · kakao-send 가 남기는 기록(sms_log · kakao_log)이 기준 → DB copy_due 한 곳에서 묶음 · 글을 만들고 → note-remind 매분 실행 한 곳에서 보냄 → copy_record. 새 발송 경로도 기록만 남기면 빠지지 않음 · 사본이 실패해도 원래 발송은 그대로
- 묶음: 사람 발송 = 같은 사람 · 이름 · 종류 (화면이 나눠 보낸 것도 1통) · 자동 = 반 · 받는 쪽마다 1통 · 마지막 줄 뒤 1분 조용하면 보냄(늦어도 5분)이라 사본은 1~2분 늦게 옴
- 글: 「[사본] 목동반 학부모 11명 · 자동(수업 전 예고)」 · 「2명 실패」 · 「사람마다 숫자 다름」 · 「첫 사람: 이름」 · 첫 사람 실제 본문 · 휴대폰 번호 꼴은 (번호)로 · 알림톡은 템플릿 글로 만들어 LMS · 본문을 안 맡긴 경로는 기록의 앞부분
- 시험 발송: 문자는 맨 앞 「[테스트]」 · 알림톡 시험은 템플릿 고정이라 앞머리를 붙일 수 없음 · 사본 없음
- 설정: 문자 발송 → 연결 상태 「자동 발송 사본은 하루 한 번 저녁 9시에 모아서 받기」 (기본 바로) · 보낸 기록 줄에 사본 보냄 · 사본 실패 · 사본 곧 보냄 · 사본 저녁 9시 · 사본 없음(번호 없음)
- 사본 건수는 솔라피 비용이 들지만 하루 · 한 달 상한에는 세지 않음 · 글은 보내면 지움(3일 지나도 지움)

### 5-93. 20261106h — 과제 기록 저장본 (migration-065 · 함수 app-sync · migration-066)
1. SQL Editor → `supabase/migration-065-app-records.sql` → Run (064 다음)
2. Edge Functions → Deploy a new function → Via Editor → 이름 `app-sync` → `supabase/functions/app-sync/index.ts` → Deploy → **Verify JWT 끄기**
3. SQL Editor → `supabase/migration-066-app-sync-cron.sql` → Run (5분마다 · 050 의 열쇠를 같이 씀)
- 예전: 「오늘」을 열 때마다 브라우저 → app-report → 앱 서버 (4명씩 차례로 · 학생마다 요청 2번). 지금: 서버가 미리 받아 app_records 에 저장 → 화면은 저장본만
- 받을 차례: 진행 중인 반(이번 주 수업 있음) 30분 · 종강 · 이번 주 수업 없는 반 하루 · 밤 1~6시 쉼 · 5분마다 60명까지 · 3명씩 0.3초 쉬며 · 실패는 5 · 10 · 20 · 30분 뒤 · 링크 만료는 하루 뒤 · 있던 기록은 둠
- 화면: 「과제 기록 10분 전 기준」 · 반 카드 [새로고침](그 반만) · 학생 줄 [새로고침](휴대폰은 ⋯ 안 · 그 학생만) · 「과제 기록 불러오는 중 0/11」 없음
- 러닝노트 · 레포트 · 미리보기: hub_app_record(개인 링크 코드 · 그 학생 것만) 먼저 · 없거나 이틀이 넘으면 앱에서 직접 · 링크를 바꾸면 그 학생 저장본을 지움
- 과제 수정(hw_fixes)은 따로 — 자동 갱신은 app_records 만 바꾸고 화면이 읽을 때 위에 덮는다
- 저장 표가 없거나 비어 있으면(065 전 · 첫 예약 전) 예전 길로 동작 · 수업 전 예고 문자는 지금처럼 보낼 때 앱에서 직접 받음

### 5-94. 20261107a — 영상 연결하기 (SQL · 함수 배포 없음)
- 영상은 「반 + 주(월요일)」 단위로 lesson_videos 에 저장 (레포트 한 장마다가 아님). 러닝노트 · 레포트 화면은 열 때마다 읽으므로 보낸 뒤 넣어도 다시 공개 없이 바로 보임 · 문자는 다시 안 보냄
- 「오늘」 레포트 칩 옆 「영상 없음」 · 작성 → 반 공통 「수업 영상」 [🔗 영상 연결하기](비었으면 「영상 없음 · 연결하기」) · 발송 반 카드 「영상 없음」 → 「영상 연결하기」 창 (admin/vidlink.js)
- 창: 링크 붙여 넣기 → 「같은 수업 같아요」(같은 주 다른 반 · 근거: 복습 테스트 · 과제 지문 · 수업 자료 · 교재 범위 · 수업 내용, 차시 번호만 같은 것은 빼고 · 근거 없으면 칸 없음) → 「다른 반에 넣은 영상」(최근 순 · 내리면 더 · 같은 영상은 한 줄 「목동반 11/1 · 반포반 11/2」)
- 줄: 썸네일 · 반 · 날짜 · 제목(유튜브 oEmbed · 못 받으면 저장된 제목 · 링크) → [이 영상 넣기] → 「목동반 10/31 레포트에 넣었어요」 · 「영상 없음」 바로 사라짐
- 「같은 회차 영상 자동 채우기」는 없었음(과정으로 묶은 반의 공통 영상 복사만) — 판단은 VidLink.sameLessons 한 곳

### 5-95. 20261107b — 수업 전 예고: 미제출 문구 하나 · 모두 제출 칭찬 (migration-067 · 함수 배포 없음)
1. SQL Editor → `supabase/migration-067-pre-praise.sql` → Run (066 다음 · 맨 아래 「고친 문구라 그대로 둠」 줄이 나오면 그 문구는 원장이 고친 글 그대로)
- 안 낸 과제가 있으면 「수업 전 예고(미제출)」 하나(예전 일부 냄 · 많이 밀림을 합침) · 모두 냈으면(늦게 낸 것 포함 · 면제는 전체에서 뺌) 「수업 전 예고(다 냄)」 칭찬 · 이번 주 과제 0개면 안 보냄(예전 「과제 없음」 문구 없앰)
- 반마다 「모두 제출 칭찬 문자 보내기」 (classes.pre_praise · 기본 켜짐 · 「오늘」 반 카드 [바꾸기]) · 안 보낸 학생도 기록(band none · off)만 남겨 같은 날 다시 세지 않음
- 사본: 반마다 한 통 「[사본] 목동반 학생 11명 · 자동(수업 전 예고) · 미제출 8명 / 모두 제출 3명」 + 미제출 · 모두 제출 첫 사람 본문 하나씩
- 반 카드 「15:30 보냄 11명(미제출 8 · 모두 제출 3)」 · 문구 관리 맨 위 두 문구(미제출 · 모두 제출) 미리보기 · 고치기
- 두 문자 공통 한 문장 {기대문장} = 「수업 전 예고(공통 한 문장)」(기본 「오늘 수업 열심히 준비해 뒀으니 기대해 주세요!」) · 문구 관리 맨 위 한 칸에서 고치면 둘 다 바뀜 · 비우면 빠짐 · 두 문자 모두 LMS 길이

### 5-96. 20261107c — 과제 문자: 독려 + 칭찬을 한 번에 (migration-068 · 함수 배포 없음)
1. SQL Editor → `supabase/migration-068-hw-praise.sql` → Run (067 다음 · 맨 아래 「고친 문구라 그대로 둠」 줄이 나오면 그 문구는 원장이 고친 글 그대로)
- 「오늘」 반 카드 [과제 문자 · 독려 19 · 칭찬 3] (칭찬 0 → 「과제 문자 · 독려 19」 · 독려 0 → 「과제 문자 · 칭찬 3」 · 둘 다 0 → 버튼 없음 · 휴대폰 한 줄)
- 칭찬 = 「지난 수업 이후」(독려와 같은 기간) 지금까지 나온 과제를 모두 낸 학생 · 늦게 낸 것 포함 · 면제는 개수에서 뺌 · 0개면 없음 · 학생 본인에게만 · 문구 「과제 칭찬(학생)」 · {전체수}
- 창: 「독려 n명」 「칭찬 n명」 두 묶음 · 묶음마다 이름 · 문구 · 미리보기 · 학생마다 체크로 빼기 · 칭찬 묶음 끄기(기본 켜짐) · 오늘 이미 칭찬 받은 학생(직접 · 수업 전 예고 모두 제출)은 빼고 「오늘 이미 칭찬 받음 n명 제외」 (sms_praised_today)
- 보낸 기록 「과제 독려」 · 「과제 칭찬」(목적 praise) · 사본 한 통 「[사본] 반포반 · 사람 발송(김종현) · 독려 19명 / 칭찬 3명」 + 묶음마다 첫 사람 본문
- 수업 전 예고 모두 제출 기본 글 「한 주 동안 꾸준히 달리느라」 → 「한 주 동안 매일 루틴을 지켜 내느라」 (고친 문구는 그대로)
- 과제 독려는 「오늘」 반 카드에만 있다 (학생 줄 메뉴 · 문자 발송 화면에는 없음)

### 5-97. 20261108a — 수업 20분 전 운영진에게 과제 현황 명단 (migration-069 · 함수 note-remind 다시 배포)
1. SQL Editor → `supabase/migration-069-hw-status.sql` → Run (068 다음 · 맨 아래 「받는 사람」 줄에 원장 · 조교와 번호 뒤 4자리 / 번호 없음)
2. Edge Functions → note-remind → 이 저장소의 `supabase/functions/note-remind/index.ts` 전체로 다시 배포 (Verify JWT 끔 그대로)
- 반마다 수업 시작 20분 전 ~ 시작 전 · 매분 실행이 한 번 보낸다 (오늘 수업 · 휴강 · 종강 반영 · 같은 날 같은 반 한 번 · 시각을 바꿔도 · [지금 보내기]로 먼저 보냈으면 자동은 안 나감)
- 받는 사람 = 사용 중인 원장(내 시험 번호 · 없으면 로그인 번호) · 조교(로그인 번호 8자리 · staff_phones) · 승인 대기 · 사용 중지 제외 · 같은 번호 한 번 · 번호가 없으면 보낸 기록에 「번호 없음」 · **학생 · 학부모에게는 보내지 않는다**
- 더보기 → 운영진: 사람마다 「수업 전 과제 현황 받기 켜짐/꺼짐」(기본 켜짐 · 나 자신 · 원장은 누구나) · 맨 위 「상담 기준 60% 미만」(바꿀 수 있음)
- 글: 「[과제 현황] 반포반 · 오늘 09:30 수업 (11/1~11/7)」 · 「완료율 높은 순 · 23명」 · 「100% 김승윤」(같은 퍼센트면 가나다) · 기준 미만 「→ 상담 필요」 · 「과제 없음 · …」 · 「앱 기록 없음 · …」 · 끝 「60% 미만 N명은 반드시 상담해 주세요.」 / 「모두 60% 이상이에요.」 — 이름과 퍼센트만
- 기간 · 셈은 수업 전 예고와 같다 (D-7 ~ D-1 평일 · 늦게 낸 것은 냄 · 면제는 전체에서 뺌 · 과제 수정값 · 과제 기록 저장본) · 퍼센트는 버림
- LMS 한 통(2,000바이트)을 넘으면 나눠 첫 줄에 「(1/2)」 · 사본은 만들지 않는다 (원장도 받음)
- 「오늘」 반 카드(수업 날): 「과제 현황 문자 09:10 보냄 · 운영진 3명」(전에는 「09:10 보낼 예정」) · [미리보기](실제 글 · 받는 사람) · [지금 운영진에게 보내기]

### 5-98. 20261108b — 원장이 조교를 이름 + 휴대폰 번호로 직접 등록 (migration-070 · 함수 배포 없음)
1. SQL Editor → `supabase/migration-070-staff-add.sql` → Run (069 다음 · 맨 아래 줄 모두 true · 「번호 없는 운영진 n명」)
- 더보기 → 운영진 맨 위 [조교 추가] (원장만) — 이름 + 휴대폰 번호(어떤 형식이든) → 승인 대기 없이 바로 「사용 중」 · 로그인용 해시(staff.phone_hash) + 문자용 번호(staff_phones) 둘 다 저장
- 로그인은 지금처럼 이름 + 번호 8자리 (staff-login 그대로 · 처음 들어올 때 로그인 계정을 만든다) · 과제 현황 문자 · 필기 알림(운영진)은 등록하자마자 그 번호로
- 목록 번호는 뒤 4자리만 「010-****-5678」 · 없으면 「번호 없음 · 넣기」 · 있으면 [번호 바꾸기] (원장만 · staff_phone_set) — 조교는 로그인 번호도 같이 바뀐다고 확인창에서 알림 · 원장 번호는 문자용만
- 같은 번호가 다른 운영진에 있으면 서버가 막고 「이미 등록된 번호입니다 — 김조교(사용 중)」 · 그 번호로 승인 대기 · 거절된 사람이 있으면 새로 만들지 않고 그 사람을 이 이름으로 승인
- 조교가 직접 처음 로그인해 승인 대기로 들어오는 기존 방식 · 원장 이메일 로그인은 그대로

### 5-99. 20261108c — 레포트 안내를 학생에게도 학생용 알림톡으로 (migration-071 · 함수 kakao-send 다시 배포)
1. SQL Editor → `supabase/migration-071-student-kakao.sql` → Run (070 다음 · 맨 아래 줄 모두 true · 「학생용 코드 비어 있음 — 학생은 지금처럼 문자」)
2. Edge Functions → kakao-send → 이 저장소의 `supabase/functions/kakao-send/index.ts` 전체로 다시 배포 (Verify JWT 끔 그대로)
3. 솔라피에서 「주간레포트안내_학생」 템플릿이 승인되면 — 문자 발송 → 연결 상태 → 알림톡 칸 「학생용 레포트 알림톡 템플릿 코드」에 코드를 넣고 [저장] (원장 계정만)
- 템플릿 코드는 코드 파일에 쓰지 않는다 (app_settings 'kakao_tpl' · kakao_tpl_set 원장만) · 비어 있으면 학생은 지금처럼 문자 · 코드가 있으면 학생용 알림톡
- 학생용 템플릿: 변수 #{날짜} #{이름} #{링크}(학생 링크 전체 주소) · 버튼 [레포트 보기](웹링크 #{링크}) · 학부모는 그대로 「주간레포트안내」(SOLAPI_TEMPLATE_ID · #{이름} #{수업일} #{코드}) — 기존 템플릿은 건드리지 않음
- 문자 발송 → 보내기 「보내는 방법」 아래 「학부모 10명 알림톡 · 학생 10명 알림톡 (실패 시 문자)」 / 코드가 없으면 「… · 학생 10명 문자」 · 확인창에도
- 대체 문자: 카톡이 없어 나중에 실패하면 지금처럼 솔라피가 문자로 대신 · 솔라피가 바로 받지 않은 사람만 코치룸이 그 사람 문자 글로 한 번(학생 = 학생 문자 글 · 학부모 = 그 문자 글 · 보낸 기록 이름 「대체 문자」)
- 학생 번호가 학부모 번호와 같으면 학부모 알림톡 한 통만 · 「이미 보냄」은 학부모 · 학생 따로 (kakao_log.target)
- 사본은 한 번 발송에 한 통: 「[사본] 목동반 · 레포트 안내 · 알림톡 학부모 10명 / 학생 10명 · 대체 문자 1명」 (알림톡 · 그때 같이 나간 레포트 안내 문자 · 대체 문자를 묶음 · 예전 「알림톡 한 통 + 문자 한 통」 두 통이던 것)
- 레포트 발송 → 3 발송 [알림톡 n명 보내기] 옆 「학생에게도 학생용 알림톡 n명」(기본 켜짐 · 이 기기에 기억) — 코드가 있을 때만

### 5-100. 20261108d — 레포트 안내 알림톡(학부모) 템플릿 코드를 설정에서 (migration-072 · 함수 kakao-send 다시 배포)
1. SQL Editor → `supabase/migration-072-parent-tpl.sql` → Run (071 다음 · 맨 아래 줄 모두 true · 「학부모 코드 비어 있음 — 지금처럼 Secrets 의 SOLAPI_TEMPLATE_ID」)
2. Edge Functions → kakao-send → 이 저장소의 `supabase/functions/kakao-send/index.ts` 전체로 다시 배포 (Verify JWT 끔 그대로)
- 확인한 것: 「주간레포트안내」 코드는 코드 파일에 쓰여 있지 않고 Supabase Secrets 의 SOLAPI_TEMPLATE_ID 에만 있다 (kakao-send 가 읽음) — 그래서 Secrets 는 그대로 두고 기본값으로 쓴다
- 문자 발송 → 연결 상태 → 알림톡 칸 「레포트 안내 알림톡 템플릿 코드 (학부모)」 (원장만 · kakao_tpl_set 'parent') — 비어 있으면 Secrets 코드 그대로 · 코드를 넣으면 그 코드
- 「주간레포트안내_v2」가 승인되면 새 코드만 넣고 [저장] → 다음 발송부터 바로 (변수 #{이름} #{수업일} #{코드} · [레포트 보기] 버튼은 지금과 같아야 함)
- 칸 옆 [시험 발송] — 칸에 넣은 코드로(저장 전에도) 원장 내 시험 번호에 한 통 · 가장 최근 공개 레포트 내용 · 원장만
- 템플릿 내용은 건드리지 않는다 · 조교 화면은 「설정한 코드 / 지금 코드(Secrets)」만

### 5-101. 20261108e — 보낸 레포트가 바뀌면 업데이트 문자 (migration-073 · 함수 note-remind 다시 배포)
1. SQL Editor → `supabase/migration-073-report-update.sql` → Run (072 다음 · 맨 아래 줄 모두 true · 「학부모에게도 보내기 — 꺼짐(기본)」)
2. Edge Functions → note-remind → 이 저장소의 `supabase/functions/note-remind/index.ts` 전체로 다시 배포 (Verify JWT 끔 그대로 · 매분 실행 050 그대로)
- 확인한 것: 「보낸 레포트」 = sent 표에 그 주 · 그 학생 줄 · 받은 사람 = sms_log.mark_week · kakao_log (학생 · 학부모)
  - 수업 영상 lesson_videos · 수업 자료 class_files · 반 공지 class_notices — 다시 공개 없이 바로 보임 (러닝노트가 열 때 읽음)
  - 반 공통 코멘트 · 학생별 코멘트(합쳐서 레포트 코멘트) · 수업 내용 · 복습 테스트 — published.report_data (다시 공개해야 보임)
- 트리거가 바뀐 것을 report_upd_ev 에 남김 (보낸 레포트만) → note-remind 매분 report_upd_prepare: 마지막으로 바뀐 뒤 30분 조용하면 모아 한 통
  - 밤 10시 ~ 아침 8시는 8시 · 같은 레포트 하루 두 번까지(넘으면 다음 날 8시) · 반마다 「업데이트 문자 자동 발송」(classes.upd_auto · 기본 켜짐)
- 항목: · 수업 영상 · 수업 자료 n개 · 선생님 코멘트 · 수업 내용 · 복습 테스트 결과 · 반 공지 — 10글자 미만 수정 · 넣었다 지운 것은 뺌(처음 상태 report_upd_base 와 견줌) · 항목 없으면 안 보냄 · 상담 · 성적 · 금액 없음
- 받는 사람: 그 레포트를 받은 사람 — 학생 문자 · 학부모는 기본 끔(연결 상태 「학부모에게도 업데이트 문자 보내기」 · 일반 문자)
- 문구 관리 「레포트 업데이트」 {이름} {날짜} {바뀐 항목 목록} {링크}
- 코치룸 맨 위 띠 「반포반 11/7 레포트 · 수업 영상 · 받는 학생 10명 — 30분 뒤(14:35) 업데이트 문자가 나가요 [지금 보내기] [이번엔 안 보내기]」 · 다시 공개 뒤 「바뀐 학생에게 알리기」 창 대신 이 띠
- 사본 한 통 「[사본] 목동반 학생 10명 · 자동(레포트 업데이트) · 수업 영상, 수업 자료 1개」

### 5-102. 20261108f — 과제 칸 누르면 바로 상태 바꾸기 (migration-074 · 함수 배포 없음)
1. SQL Editor → `supabase/migration-074-hw-direct.sql` → Run (073 다음 · 맨 아래 줄 true) — 사유 없이도 저장되게
- 과제 칸 메뉴: 과제 이름 줄 바로 아래 큰 버튼 [○ 제출] [△ 늦게 제출] [✕ 미제출] [면제] 한 줄(지금 상태 진하게 · 420px 이하는 두 줄) — 작게 접힌 「상태 고치기 ▾」는 없앰
- 누르면 바로 저장 · 표 칸도 바로(먼저 덮고 저장 · 실패하면 되돌림) · 면제는 한 번 더 묻기(「면제는 그날 과제를 세지 않습니다…」 [그래도 면제] [취소])
- 바꾼 뒤 「사유(선택): 종이로 제출 / 앱 오류 / 기타 직접 입력」(면제는 「면제 사유(예: 병결)」 결석으로 면제 / 기타) — 안 골라도 저장 · 고르면 같은 상태로 한 줄 더
- 바꾼 칸 「직접」 · 상세 「김민서 · 11/8 15:10 바꿈 · 종이로 제출 · [원래대로]」 · 원래 앱 기록 · 공개한 기간 안내 · 수정 기록 n건 (예전 기능 그대로 옮김)
- 수동 값은 앱 자동 갱신이 덮지 않음(hw_fixes 따로) — 과제 평균 · 과제 문자 · 수업 전 예고 · 운영진 과제 현황 · 레포트 · 러닝노트가 이미 이 값을 씀 · 조교도 바꿈

### 5-103. 20261108g — 주간 퍼펙트 배지 ⭐ (migration-075 · 함수 note-remind 다시 배포)
1. SQL Editor → `supabase/migration-075-perfect-badge.sql` → Run (074 다음 · 맨 아래 네 줄 true)
2. Edge Functions → note-remind → 이 저장소의 `supabase/functions/note-remind/index.ts` 전체로 다시 배포 (Verify JWT 끔 그대로)
- 기준: 수업 전 예고와 같은 기간(D-7 ~ D-1 평일) 과제를 모두 냄 — 늦게 낸 것도 냄 · 면제 뺌 · 직접 바꾼 값 · 수강 시작일 반영 · 과제 0개면 없음
- 생기는 때: 수업 전 예고가 계산되는 시각(시작 pre_hours 시간 전 · 예고를 끈 반도) — note-remind 매분 hw_badge_due → 셈(앱에서 먼저 · 못 받으면 저장본) → hw_badge_save · 반 · 그날 한 번 · 원장 확인 없음
- hw_weeks — 한 학생 한 주(월~일) 한 줄(그 주 과제 수 · 낸 수 · 퍼펙트) · 한 번 퍼펙트면 그대로 · 수업 전 예고 · 과제 현황(076)도 같은 셈으로 남김
- 학생 알림 따로 없음 — 수업 전 예고 「모두 제출 칭찬 문자」 끝에 한 줄 「⭐ 이번 주 퍼펙트 배지를 받았어요! (지금까지 n개)」(문구 관리 「퍼펙트 배지 한 줄」 · {개수} · 비우면 안 붙임) · 칭찬을 끈 반은 배지만
- 같은 분에 퍼펙트 배지 · 수업 전 예고가 한 학생을 셈하면 앱은 한 번만 부름 · 다른 학생 이름 · 인원 · 순위 없음

### 5-104. 20261108h — 운영진 과제 현황 문자: 수업 30분 전 · 「⭐ 이번 주 퍼펙트 n명」 (migration-076 · 함수 note-remind 다시 배포)
1. SQL Editor → `supabase/migration-076-hws-30.sql` → Run (075 다음 · 맨 아래 세 줄 true)
2. Edge Functions → note-remind → 이 저장소의 `supabase/functions/note-remind/index.ts` 전체로 다시 배포 (주석만 바뀜 · 075 때 배포했다면 한 번만 해도 됨)
- 보내는 때 20분 전 → 30분 전 (반 카드 「09:00 보낼 예정」 · 운영진 창 「수업 30분 전」도 같이)
- 명단 위 「⭐ 이번 주 퍼펙트 n명」 + 「김승윤(6), 강지호(3)」(지금까지 모은 퍼펙트 배지 수 · 많은 순 · 같으면 이름순) · 0명이면 「⭐ 이번 주 퍼펙트 0명」만
  - 이번 주 이미 생긴 배지 + 이 명단의 셈으로 모두 낸 학생(그 자리에서 배지도 남김 · 미리보기는 남기지 않음)
- 나머지(완료율 높은 순 · 60% 미만 상담 필요 · 과제 없음 · 앱 기록 없음)는 그대로

### 5-105. 20261108i — 월간 과제 루틴 우수자 🏅 (migration-077 · 함수 note-remind 다시 배포)
1. SQL Editor → `supabase/migration-077-routine-award.sql` → Run (076 다음 · 맨 아래 네 줄 true)
2. Edge Functions → note-remind → 이 저장소의 `supabase/functions/note-remind/index.ts` 전체로 다시 배포 (알림톡으로 보낼 때는 Secrets 의 SOLAPI_PFID 를 씀 · 이미 있음)
- 매달 1일 08:00 note-remind 가 지난달 후보 계산(award_due → 셈 → award_save) · 자동 발송 없음
  - 기준(설정 app_settings 'award' · 원장만): 제출률 90% 이상 · 그달 과제 8개 이상 · 상위 % 는 30% 이내만 보여 줌 · 늦게 낸 것 냄 · 면제 뺌 · 직접 바꾼 값
  - 상위 % = (나보다 높은 사람 + 1) / 그달 과제 8개 이상 전체 수강생 × 100 · 같은 제출률 같은 % · 반올림 · 최소 1%
  - 연속 제출 최장 일수(면제 · 과제 없는 날은 건너뜀 · 안 낸 날에서 끊김) · 날짜별 ○△✕ · 영역별 정답률(과제 이름의 파트 · 지난달과 함께)
- 「오늘」 맨 위 띠 「10월 루틴 우수자 후보 7명 · 확인하고 보내기」 → 반별 후보 · 체크 빼기 · 선생님 한마디 · 미리보기 · [보내기](원장만 · 서버도 확인) · [우수자 다시 계산](보낸 학생 그대로)
- 문자(LMS) 학생 · 학부모 · 문구 관리 「루틴 우수자」 {이름} {월} {링크} · % 없음 · 발송 방식 문자 / 알림톡(템플릿 코드 · 비면 문자 · 변수 #{이름} #{월} #{링크}) · 같은 달 한 학생 한 번
- 사본 한 통 「[사본] 10월 루틴 우수자 · 학생 7명 / 학부모 7명」
- 링크 화면 — 러닝노트 #코드/award/2026-10 (assets/award-view.js · award.css · 학생 · 학부모 같은 화면 · 보낸 달만) · [이미지로 저장] 1080×1920 세로 카드

### 5-106. 20261108j — 배지 모음 「🏅 내 루틴 배지」 (migration-078 · 함수 배포 없음)
1. SQL Editor → `supabase/migration-078-badge-box.sql` → Run (077 다음 · 맨 아래 세 줄 true)
- 러닝노트(학생 · 학부모) 레포트 탭 위쪽 — hub_badges(그 학생 것만)
  - 월간 배지 12칸(두 줄 · 받은 달 금색 · 안 받은 달 회색 · 아직 안 온 달 흐리게 · ◀ 해 ▶) · 누르면 그달 우수자 화면 · 연속 2개월부터 「연속 달성 최장 n개월」 · 3개월 연속부터 화려한 테두리 · 보낸 달만
  - 「⭐ 퍼펙트 배지 n개」 + 최근 주 별 줄(금별 · 빈 별 · 누르면 그 주 날짜 · 과제 수) · 3주 이상 연속이면 「n주 연속 퍼펙트」 · 하나도 없으면 작은 안내
  - 지난달 우수자로 보냈으면 이번 달 내내 맨 위 「🏅 10월 루틴 우수자」
- 코치룸 — 학생 상세 배지 줄(staff_badges) · 반 카드 이름 옆 ⭐n(staff_badge_counts) · 미리보기는 학부모 화면 그대로(staff_badges · staff_award_view)

### 5-107. 20261108k — 반 카드 발송 표시 알아보기 쉽게 (migration-079 · 함수 배포 없음)
1. SQL Editor → `supabase/migration-079-send-names.sql` → Run (078 다음 · 맨 아래 두 줄 true)
- 「06:30 보냄 25명(미제출 15 · 모두 제출 10)」 → 「수업 전 문자 06:30 보냄 · 25명 (독려 15 · 칭찬 10)」 · 숫자를 누르면 그 묶음 이름 (pre_remind_status names · 칭찬 = 모두 제출 칭찬 · 배지 줄이 붙어도 칭찬)
- 「과제 현황 문자 09:00 보냄 · 운영진 1명」 · 번호 없어 못 받은 운영진은 옆에 「(번호 없음 2명 · 넣기)」 → 누르면 운영진 화면 (hw_status_status nophoneNames)

### 5-108. 20261108l — 조교도 [조교 추가] (migration-080 · 함수 배포 없음)
1. SQL Editor → `supabase/migration-080-staff-add-assistant.sql` → Run (079 다음 · 맨 아래 세 줄 true)
- 운영진 창 [조교 추가] — 원장뿐 아니라 사용 중인 조교도 (서버가 사용 중인 운영진인지 확인 · 승인 대기 · 사용 중지 계정은 안 됨) · 알림 문자 없음
- 목록 각 줄 작게 「추가한 사람: 김민서 · 11/8」(직접 가입해 승인받은 사람은 「승인한 사람: …」)
- 번호 바꾸기 · 사용 중지는 원장만 · 조교는 자기 번호만 (로그인 번호도 같이)

### 5-109. 20261108m — 운영진 과제 현황 문자에 지난주 기록 (migration-081 · 함수 note-remind 다시 배포)
1. SQL Editor → `supabase/migration-081-hws-lastweek.sql` → Run (080 다음 · 맨 아래 줄 true)
2. Edge Functions → note-remind → 이 저장소의 `supabase/functions/note-remind/index.ts` 전체로 다시 배포
- 둘째 줄 「이번 주 11/1~11/7 · 지난주 10/25~10/31」 — 지난주 = 바로 앞의 같은 길이 기간(D-14 ~ D-8 · 그 전 수업 기준) · 첫 줄은 「[과제 현황] 반포반 · 오늘 09:30 수업」
- 줄마다 「100% 강지호 (지난주 80% ↑)」 — 오르면 ↑ · 내리면 ↓ · 같으면 화살표 없음 · 20%p 이상 떨어지면 「↓↓」(이번 주 60% 이상이어도) · 지난주 과제 0개 · 신입이면 「(지난주 없음)」
- 정렬 · 60% 미만 「→ 상담 필요」 · 끝 문장은 이번 주 그대로 · 그 아래 「2주 연속 60% 미만: 이름, 이름」(없으면 뺌) · 퍼펙트 줄 그대로 · 미리보기 · 지금 보내기 같은 글 · 넘치면 나눔

### 5-110. 20261108n — 루틴 우수자 알림톡은 버튼으로 연결 (migration-082 · 함수 배포 없음)
1. SQL Editor → `supabase/migration-082-award-kakao-button.sql` → Run (081 다음 · 맨 아래 줄 true)
- 알림톡 템플릿 「과제루틴우수자」 — 변수 #{이름}(학생 이름) #{월}(10) #{코드}(받는 사람 각자의 링크 코드 · 학생 / 학부모) #{년월}(2026-10) · 본문에 #{링크} 없음
- 버튼 [리포트 보기] 웹링크(모바일 · PC) `https://marathonstudy.github.io/marathon-hub/me/?c=#{코드}&a=#{년월}` → 러닝노트가 #코드/award/2026-10 화면으로
- 문자로 보낼 때는 지금처럼 본문 끝에 링크 · 템플릿 코드 칸이 비어 있으면 문자

### 5-111. 20261108o — 월간 루틴 우수자 원장 확인 없이 자동 발송 (migration-083 · 함수 note-remind 다시 배포)
1. SQL Editor → `supabase/migration-083-award-auto.sql` → Run (082 다음 · 맨 아래 세 줄 true)
2. Edge Functions → note-remind → 이 저장소의 `supabase/functions/note-remind/index.ts` 전체로 다시 배포
- 매달 1일 08:00 후보 계산 → 같은 날 10:00 자동 발송(award_auto_prepare · 달마다 한 번 · 배지도 그때) · 그달 1일에만 (1일이 지나 계산된 달은 원장이 [보내기])
- 08:00~10:00 띠 「10월 루틴 우수자 7명 · 10:00 자동 발송 예정 · [미리보기·고치기]」 — 빼기 · 한마디 · [지금 보내기] 그대로 · 아무것도 안 하면 10:00 그대로
- 보낸 뒤 「10월 루틴 우수자 7명 · 10:00 보냄」(누르면 받은 학생) · 같은 달 한 학생 한 번
- 설정 「월간 루틴 우수자 자동 발송」(기본 켜짐 · 원장만) — 확인 창 · 문자 발송 → 연결 상태 「월간 루틴 우수자」(후보 계산 전에도 템플릿 코드 칸)

### 5-112. 20261108p — 알림톡이 실패하면 코치룸이 링크 든 문자로 (migration-084 · 함수 kakao-send · note-remind 다시 배포)
1. SQL Editor → `supabase/migration-084-kakao-alt.sql` → Run (083 다음 · 맨 아래 세 줄 true)
2. Edge Functions → kakao-send · note-remind → 이 저장소의 각 `index.ts` 전체로 다시 배포
- 확인한 것: 레포트 안내 알림톡 · 루틴 우수자 알림톡은 솔라피 자동 대체(disableSms false)라 카톡이 없으면 버튼 링크가 빠진 템플릿 글만 문자로 갔다 · 코치룸 재발송은 솔라피가 바로 받지 않은 경우(문자 발송 화면)뿐이었다
- 이제 disableSms true(솔라피 자동 대체 끔) · 보낸 알림톡 줄마다 kakao_alt 에 다시 보낼 문자(번호 · 글) — 레포트 안내는 문자 발송 화면의 그 사람 문자 글(없으면 문구 「레포트 안내」) · 루틴 우수자는 문구 「루틴 우수자」(본문에 …/me/#코드/award/2026-10)
- note-remind 매분 — 보낸 지 1분 지난 알림톡 결과를 솔라피(GET /messages/v4/list?messageId=)에 묻고 4000 받음 · 2000/3000 아직 · 그 밖 실패 → 실패만 문자 한 통(「대체 문자」 · 사본 없음 · 한 줄 한 번 · 3시간 지나면 그만)
- 솔라피가 바로 받지 않은 줄 — 문자 발송 화면은 예전처럼 바로 · 3 발송 [알림톡 보내기] · 루틴 우수자는 다음 분에 바로
- 레포트 안내는 대체 문자를 쓰는 때만(「카톡으로 보내기(안 받는 사람은 문자로)」 · 설정 「알림톡이 실패하면 문자로 대신 보내기」) · 번호는 그 학생의 번호만

### 5-113. 20261108q — 레포트가 나갔는지 한눈에 · 먼저 나에게 보내 보기 · 다시 보낼 때 확인 · 업데이트 문자 하루 한 번 (migration-085 · 함수 배포 없음)
1. SQL Editor → `supabase/migration-085-send-check.sql` → Run (084 다음 · 맨 아래 줄 모두 true)
- 11/8 반포반 레포트 안내 1건 — 원인 찾기용 `supabase/check-report-send-1108.sql` (읽기만 · ① ~ ⑥ 하나씩 골라 Run · 번호는 뒤 4자리)
- 받는 사람이 1명이면 보내기 전 제목 「1명에게만 보냅니다. 맞나요?」 (문자 발송 · 알림톡 · 과제 문자 · 입구 · 웰컴)
- 레포트 발송 → 3 발송 반 카드마다 크게 「11/8 레포트 · 보냄 24/25 (알림톡 20 · 문자 4 · 실패 0) · 11:26」 · 안 받은 학생이 있으면 [안 받은 n명 · 보내기](문자 발송 화면에 그 학생들만 · 보내기는 거기서)
- 「오늘」 반 카드 레포트 발송 칩도 같은 숫자 「11/8(일) 24/25」
- 문자 발송 → 보낸 기록 위 종류 고르기 (전체 / 레포트 안내 / 레포트 업데이트 / 수업 전 / 필기 / 과제 문자 / 기타) · 레포트 안내 줄은 파란 줄로
- 발송 확인 창마다 「먼저 나에게 보내 보기」 — 번호를 그 자리에서 넣고 [보내 보기] → 그 번호로 한 통 (알림톡이면 같은 알림톡 · 첫 학생 내용) · 이 기기에 마지막 번호 기억 · 기록은 「테스트 · 김민서 · 010-****-1234」 · 반 발송 숫자에는 안 셈
- 이미 보낸 것을 다시 보내려 하면 「11월 8일 11시 26분에 김종현 님이 이미 보냈어요(알림톡 24명). 다시 보내시겠어요?」 · 일부만 받았으면 「안 받은 n명에게만」(기본) / 「모두에게 다시」 · 시험 발송은 묻지 않음
- 레포트 업데이트 문자 — 수업 영상 · 자료 · 선생님 코멘트가 바뀔 때만 · 같은 레포트 하루 한 번 · 직접 보낸 항목(수업 영상 알림 · 바뀐 내용 알리기 등)은 뺌 · 마지막 변경 뒤 10분(문자 발송 → 연결 상태에서 5 ~ 60분) · 맨 위 띠를 눈에 띄게

### 5-114. 20261108r — 과제 문자 창: 기준 기간 · 독려 / 칭찬 탭 · 학생별 발송 이력 · 문구 5가지 돌려 쓰기 (migration-086 · 함수 배포 없음)
1. SQL Editor → `supabase/migration-086-hw-msg-rotate.sql` → Run (085 다음 · 맨 아래 줄 모두 true · 「예전 글로 남김」 줄이 있으면 원장이 고친 예전 문구 — 쓰지 않으니 필요 없으면 문구 관리에서 지운다)
- 창 맨 위에 크게 「11/1(일)~11/7(토) 과제 기준 · 11/8(일) 수업 전 주」 — 독려 · 칭찬 모두 이 기간만 센다
  - 수업 날: 그 수업 전 주 · 반 끝 시각이 지나면 노란 띠 「오늘 수업은 끝났어요. 지금 보내면 지난주(11/2~11/6) 과제 기준이에요」(괄호는 과제 있는 평일)
  - 다음 날부터: 새 주 과제가 하나라도 생기면 새 주(이번 주) 기준 · 아직 없으면 지난주 그대로(「새 주 과제가 아직 없어요 …」)
- [독려 9명 7/9] [칭찬 6명 5/6] 탭 — 체크 수 · 휴대폰 · 보통 화면은 탭 · 폭 900px 이상만 두 칸 나란히
- 학생 줄: 체크 · 이름 · 안 낸 날짜(독려) / 낸 과제 수(칭찬) · 이번 기간 받은 문자 「독려 2번 · 마지막 11/7(토) 15:30 수업 전 자동」 / 「아직 안 받음」 — 누르면 이력 전체(시각 · 종류 · 보낸 사람 · 문구 번호)
  - 직접 보낸 과제 문자 + 수업 전 예고 자동 문자 모두 (미제출 → 독려 · 모두 제출 → 칭찬)
- 오늘 같은 종류를 이미 받은 학생은 체크가 풀린 채 「오늘 이미 받음」(다시 체크하면 보냄) · 이번 기간 독려 3번 이상이면 「독려 많음」
- 보내기 버튼 「독려 7명 · 칭찬 5명 보내기」
- 문구 관리 「과제 독려(학생) 1~5」 · 「과제 칭찬(학생) 1~5」 — 학생마다 지난번 번호 다음 번호로 (처음이면 무작위) · 고치기 · 더하기 · 빼기(최소 1개)
  - 미리보기는 학생마다 실제 글(「학생마다 갈 글 모두 보기」) · 문구 칸을 직접 고치면 그 글을 모두에게(돌림 안 함 · [돌려 쓰기로 되돌리기])
  - {학생이름} {밀린날짜} {전체}는 학생마다 · 기준 기간이 이번 주(아직 수업 전)면 「지난주」를 「이번 주」로
  - 사본 첫 줄 「… · 독려 9명 / 칭찬 6명 · 문구 1~5번 돌림」 (학생별 번호는 적지 않음)
  - 086 을 실행하기 전에는 예전처럼 문구 하나(「과제 독려(학생)」 · 「과제 칭찬(학생)」) · 이력 없음
- 「오늘」 반 카드 과제 문자 버튼 옆 「이번 주 독려 18통 · 칭찬 6통」 (기준 기간 · 직접 + 자동)

### 5-115. 20261108s — 현장 빠른 상담 기록 · 학생 줄 [상담] 하나 (migration-087 · 함수 배포 없음)
1. SQL Editor → `supabase/migration-087-quick-consult.sql` → Run (086 다음 · 맨 아래 줄 모두 true)
- 학생 줄 [상담 카드] · [상담 기록 +] → [상담 3] 하나(지난 상담 수) · 이름 · 줄 아무 곳을 눌러도 같은 창 · 「새로고침」 → ↻
- 창(휴대폰은 아래에서 올라옴 · 키보드 위로 [저장]): 이름 · 「이번 주 과제 2/5」 · 「11/5 목 · 11/6 금 안 냄」 → 지난 약속(숫자 약속 판정 / 직접 약속 「지켰나요? [지킴] [일부] [못 지킴]」)
  - 종류 [과제] [학습] [생활] [기타] — 과제는 「과제 못 한 이유」 · 「다음 주 약속」(일반 입력칸 · 음성 입력 됨) · 다른 종류는 내용 칸 하나
  - 이유 [바빠서] [깜빡해서] [어려워서] [직접 입력] · 약속 [최소 n개] [전부 m개] [직접 입력] — 누르면 칸에 글(있으면 「 · 」로 이어 붙이고 커서는 끝) · 누른 버튼은 picks 로 따로(통계)
  - m = 다음 주 과제 수(모르면 이번 주 수) · n = m × 상담 기준(기본 60%) 올림 (5→3 · 4→3 · 6→4) · n = m 이면 [최소] 숨김 · 원장은 창 아래 「버튼 · 상담 기준 설정」
  - [저장] 한 번 = 한 기록 · 한 칸만 써도 됨 · 약속만 적으면 오늘 남긴 기록에 덧붙임 · 과제 상담은 안 낸 날짜 · 목표 개수 · 판정할 수업일을 함께 저장
  - 맨 아래 「지난 상담 n개 ▾」(접힘) · [걱정 문자] · [상담 카드 전체](기본 정보 · 성적 · 퇴원 사유 · 미리보기) · 확인 필요 📌 · 과제 칸 메뉴 [상담 기록 남기기]도 이 창(그 과제 날짜)
- 저장 뒤 학생 줄 「오늘 상담 ✓ 바빠서 → 최소 3개」 · 판정 뒤 「지난 약속 3개 → 4개 ✓」 · 조교 여럿이 써도 기록마다 한 줄(적은 사람 남음)
- 숫자 약속 자동 판정 — 다음 수업 전 예고가 학생을 셀 때(수업 전 예고를 끈 반은 코치룸이 같은 셈으로) · 전부 = 그 주 전체 · 최소 n = n 과 전체 중 작은 값 · 늦게 = 냄 · 면제 뺌
- 수업 시간(그 반 수업일 · 시작 30분 전 ~ 끝) — 안 낸 학생이 위로(✕ 개수 크게) · 오늘 상담한 학생은 아래로 · 그 밖에는 지금 순서
- 운영진 과제 현황 문자 「상담 필요」 줄 끝 「(약속 3개 → 2개 ✕)」 · 직접 약속은 「(약속: 앞 20자…)」
- 이유 · 약속 · 판정 · 상담 내용은 학생 · 학부모 화면 · 문자 어디에도 나가지 않음

### 5-116. 20261108t — 복습테스트 점수 칸: 누르면 「지금: …」 한 줄 + 할 일 버튼 (migration-088 · 함수 배포 없음)
1. SQL Editor → `supabase/migration-088-review-to-absent.sql` → Run (087 다음 · 맨 아래 줄 true)
- 예전: 「응시 · 점수 없음」 칸을 누르면 바로 「미응시 사유」 창이 열려 헷갈렸음
- 표시가 있는 칸(그 칸의 [대신 입력]도 · [고치기]는 바로 점수 고치기) → 「조재혁 · 지금: 응시 · 점수 없음」 [점수 입력](크게 · 맨 앞) [미응시로 바꾸기] [닫기]
  - 미응시: 「지금: 미응시 · 결석」 [점수 입력] [응시로 바꾸기] [닫기] · 점수: 「지금: 응시 · 84점」 [점수 고치기] [미응시로 바꾸기] [닫기]
- [점수 입력] · [점수 고치기] → 점수 칸에 바로 커서 (전체 문항 수를 알면 틀린 개수 칸) · 사유는 [미응시로 바꾸기] 뒤에만 · [닫기]는 그대로
- 미응시 · 응시 칸은 할 일 아래 작게 「사유 바꾸기 · 표시 지우기」(예전 사유 창의 [미응시 취소] 그대로)
- 점수가 있는 칸을 미응시로 — 점수를 지우고 미응시(지운 점수 · 누가 · 언제는 review_log 「score_to_absent」)
- 아직 표시가 없는 칸은 예전처럼 [대신 입력] [미응시] · 버튼 높이 44px 이상(휴대폰)

### 5-117. 20261109a — 공개 창 「학생·학부모에게 공개」 · 다시 공개 「다시 공개 (내용 업데이트)」 · 업데이트 띠 바로 다시 읽기 (SQL · 함수 배포 없음)
- 공개 확인 창 · 2 공개 화면 제목 「학부모에게 공개」 → 「학생·학부모에게 공개」 · 「다시 공개해야 학부모에게 반영됩니다」 → 「학생·학부모에게」 (작성 화면 띠 · 과제 칸 · 설명서)
- 고른 학생이 모두 이미 공개한 학생이면 제목 「다시 공개 (내용 업데이트)」 · 설명 「이미 보낸 레포트 내용이 새로 바뀝니다」 · 버튼 [다시 공개] (섞이면 「그중 n명은 다시 공개 — …」)
- 레포트 업데이트 띠 — 작성 화면에서 수업 자료 · 영상을 넣거나 지운 직후, [공개] 직후 바로 다시 읽는다 (예전엔 최대 1분 뒤) · 공개 뒤 알림 「30분 뒤」 → 설정한 기다리는 시간(기본 10분 · 밤은 아침 8시)
- 확인용(읽기만) `supabase/check-rupd-1109.sql` — 11/9 00:00 반포반 11/8 레포트 자료 · 업데이트 문자 대기 상태 (① ~ ⑦ 하나씩 Run)

### 5-118. 20261109b — 모의고사 분석 레포트(marathon-report) 연동 (migration-089 · 함수 mogo-sync 새로 배포 · Secrets MOGO_HUB_KEY)
연동 약속은 모고 폴더의 `연동약속.md`(버전 2) — 코치룸은 읽기만 한다.
1. Supabase → **Edge Functions → Secrets** → 이름 `MOGO_HUB_KEY` · 값은 모고 폴더 `연동키.txt` 의 `HUB_API_KEY=` 뒤 값(원장님이 직접 · 저장소 · 화면 · 채팅에 붙이지 않는다)
2. Edge Functions → Deploy a new function → Via Editor → 이름 `mogo-sync` → `supabase/functions/mogo-sync/index.ts` 전체 → Deploy → **Verify JWT 끄기**
3. SQL Editor → `supabase/migration-089-mogo-link.sql` → Run (088 다음 · 맨 아래 줄 모두 true · 20분마다 예약 포함)
- 구조 — 모고 연동 주소는 코치룸 함수 mogo-sync 만 부른다(키는 함수 안에서만). 받은 목록은 학생마다 `mogo_records` 에 저장 · 코치룸 · 러닝노트 화면은 저장본만 읽는다
  - 20분마다 받을 차례인 학생 15명까지(학생마다 8시간마다 · 못 받으면 30분 → 6시간 · 번호 없으면 하루 · 밤 1 ~ 6시 쉼) · 2명씩 천천히 · 429면 멈춤
  - 학생 찾기 — 학생 번호가 있으면 「이름 + 학생 번호」 · 없거나 못 찾으면 「이름 + 학부모 번호」(1 · 2 따로 · 모고는 둘 다 맞아야 준다 · 이름이 다른 형제 · 자매는 각자 따로)
  - 애매하면 연결하지 않고 「확인 필요(check)」 — 코치룸에 같은 이름 · 같은 번호 학생이 둘 이상(sibling) · 학부모 번호 1 · 2 가 서로 다른 모고 학생(multi) · 같은 시험 같은 응시 차례가 두 번(mixed) · 24시간 뒤 다시
  - 못 받으면 예전 결과 · 목록은 그대로 두고(러닝노트도 예전 저장본) 실패 횟수만 센다
  - 모르는 항목은 버리고 약속한 항목만 저장 · 받은 버전이 약속(2)보다 높으면 「모고 레포트에 새 항목이 생겼어요」
  - 키가 없으면 연동만 「모의고사 연동 설정 필요」로 꺼짐 · 다른 기능은 그대로
- 코치룸 — 빠른 상담 창 · 상담 카드 「모의고사」 칸: [나의 기록장] [종합 분석] · 대표 풀이 유형 · 한 줄 요약(있을 때만) · 회차 이름 · 응시일 · 점수 · 등급 · 완성/만드는 중 · 첫 응시/재응시 · 누르면 화면 안 창(높이는 레포트가 보내는 mogo:height) · [↻] 그 학생만 다시 받기 · 「일치하는 학생 없음」 → 「모의고사 기록 없음」 · 애매하면 「모의고사 기록 연결 확인 필요」 + 이유 · 못 읽으면 「모의고사 기록을 불러오지 못했어요」만
- 「오늘」 맨 위 작은 줄 — 「모고 레포트 연결 끊김」(연결 상태 확인 /api/hub/status · 20분마다) · 「모고 레포트에 새 항목이 생겼어요」 · 「학생 번호가 비어 있는 학생 n명」(펼치면 이름 · 학생 → 명단 → 번호 한꺼번에 넣기) · 「모의고사 기록 연결 확인 필요 n명」(펼치면 이름 · 이유)
- 러닝노트(학생 · 학부모) 「모의고사」 탭(완성된 레포트가 있을 때만) — 점수 추이 작은 그래프 · [나의 기록장] [종합 분석] · 회차 최근 순 · [레포트 열기] → 화면 안 창(+ 새 탭) · 못 읽으면 「모의고사 기록을 불러오지 못했어요」(이 기기에서 전에 본 학생만) · 마감 여부 · 작성 중은 안 보냄 · 주간 레포트 아래 「📝 모의고사 기록 · 지금까지 n회」(최근 3회 + 전체 보기 · 그 레포트 기간 이후 새 회차 NEW) · 다른 학생 정보 없음

### 5-119. 20261109c — 학생 카드 · 과제 상담 / 일반 상담 · 모고 받기 하루 한 번 · 러닝노트 탭 다섯 · 작성 화면 휴대폰 잘림 (migration-090 · 091 · 함수 배포 없음)
1. SQL Editor → `supabase/migration-090-consult-split.sql` → Run (089 다음 · 087 이 먼저 · 맨 아래 줄 모두 true)
2. SQL Editor → `supabase/migration-091-mogo-nightly.sql` → Run (090 다음 · 20분마다 예약 `mogo-sync` 없애고 밤 예약 `mogo-sync-night` · 맨 아래 줄 모두 true)
- 함수는 다시 배포하지 않는다 (mogo-sync 그대로)
- 빠른 상담 기준 기간 — 그 반의 가장 최근 수업 전 주(D-7 ~ D-1 · 과제 문자 · 수업 전 예고와 같은 레포트 기간)로 고정 (today.js consultInfo)
  - 예전엔 월요일에 새 주 과제가 하나라도 생기면 진행 중인 주로 넘어가 「이번 주 과제 0/0 · 1/1」 · 약속 「전부 1개」
  - 「지난주(11/2~11/6) 과제 3/5 · 안 낸 날 11/5 목 · 11/6 금」 + 작게 「이번 주 진행 중 1/1」 · m = 가장 최근에 다 끝난 주의 과제 수(다음 주 과제 수는 미리 알 수 없음) · 숫자 약속 판정 = 다음 수업 전 주
- 상담 두 가지 — [과제 상담] [일반 상담] (예전 [과제][학습][생활][기타])
  - 과제 상담: 이유 · 약속 · 그 기간 과제에 붙음(kind hw · hw_from · hw_to) · 학생 · 기간마다 하나(consult_hw_save · 다시 저장하면 고침 · 쓴 사람 그대로 「수정됨」) · 최근 4주 「11/2~11/6 · 3/5 · 이유 · 약속 · 지킴」
  - 「오늘」 과제 표 그 주 칸에 💬 (누르면 내용) · 약속 판정 · 운영진 과제 현황 문자 「(약속 …)」은 과제 상담만(_consult_tag)
  - 일반 상담: 「상담 내용」 한 칸 · 저장할 때마다 쌓임(kind general · 분류 상담) · 최근 3건 + [일반 상담 전체 보기] · 없으면 「첫 상담입니다」
  - 예전 기록은 그대로 — 분류 「과제」에 이유 · 약속이 있으면 그날까지 가장 최근 수업의 전 주 과제 상담으로 · 학습 · 생활 · 기타 등은 일반 상담으로 보인다
  - 상담 카드 전체 — 분류 고르기 [과제 상담] [일반 상담] [그 밖 기록](퇴원 · 재등록 · 걱정 문자) · 카드에서 남기는 기록은 일반 상담 · 고칠 때 분류는 그대로
- 학생 카드 (이름을 누르면 · stucard.js) — 기본 정보(반 · 수업 요일/시각 · n주째 · 모고 연결 상태 · 번호 누르면 전화 · 문자 · 없으면 「번호 없음」 · [📌 확인 필요] · 더 보기: 학교 · 학년 · 등록일 · [러닝노트 미리보기] · [정보 수정] 그 자리에서 학생 등록과 같은 저장)
  · 과제(지난주 · 이번 주 진행 중 · 최근 8주 막대 · 주를 누르면 날짜별 ✓/✕ · 그 주 과제 상담 · [과제 상세 전체]) · 모의고사 추이(요약 한 줄 · 꺾은선 [점수][등급 — 1등급이 위] · 점을 누르면 [레포트 보기] · 목록 최신 3개 + 더 보기 · ↻)
  · 상담(두 탭) · 적다가 닫으면 「저장하지 않고 닫을까요?」 · [상담] 버튼 · 챙길 학생 목록에서 열면 상담 칸으로
  - 영역별 점수는 연동 약속(버전 2)에 없어 [전체][독서][문학][선택]은 보이지 않는다
- 모고 — 매일 밤 23:00 ~ 23:55 5분마다 15명씩(재원 학생 모두 · 일치 없음도 하루 한 번 · 밤 쉬기 없음 · 못 받으면 10분 뒤) · 반 카드 [모고 기록 지금 받기](그 반 전체 · 「찾음 n명 · 일치 없음 n명」 · 같은 반 10분 안에 다시 못 누름)
  - 「오늘」 맨 위 「모고 기록 · 대상 n명 · 연결 n명 · 일치 없음 n명 · 번호 없음 n명」 · 일치 없음 이유는 코치룸에만(모고 연동은 「이름 + 번호」가 함께 맞는지만 알려 줘 「이름 없음」과 「번호 다름」은 가를 수 없다)
- 러닝노트 — 탭 다섯 [레포트][수업 영상][과제 상세][내 필기][모의고사] 모든 학생에게(휴대폰은 옆으로 밀어 봄) · 모의고사 「날짜 · 시험 이름 · [레포트 보기]」 · 없으면 「아직 받은 모의고사 레포트가 없어요」
  · 레포트 탭 — 레포트 먼저 · 루틴 배지는 아래 접어 둠 · 2026-11 앞 달은 안 보임
- 레포트 작성 화면 휴대폰 — 학생 칸 안쪽 격자가 긴 한 줄에 맞춰 넓어져 잘리던 것(출결 · 복습테스트 상태 · 미리보기 버튼 · 코멘트) · 버튼 줄은 같은 너비 · 좁으면 두 줄 · 코멘트 2줄 + 「더 보기」 · 머리 불투명 · 「출석인데 미응시 사유가 결석이에요」(기록은 안 바꿈)

### 5-120. 20261110a — 과제 문자 창: 학부모 독려 새 문구 · 학부모 독려 / 칭찬 1~5 돌려 쓰기 · 칭찬에도 받는 사람 (migration-092 · 함수 배포 없음)
1. SQL Editor → `supabase/migration-092-hw-parent-rotate.sql` → Run (091 다음 · 086 이 먼저 · 맨 아래 줄 모두 true)
- 함수는 다시 배포하지 않는다 (sms-send 그대로 · 사본 규칙 그대로)
- 「과제 독려(학부모) 1~5」 — 1번 「… 학생 학부모님, 안녕하세요. 이번 주 과제 중 {밀린날짜} 과제가 아직 제출되지 않아 안내드립니다. …따뜻한 응원 한마디 부탁드립니다.」 · 2~5번 같은 말투(~니다 · 학원이 함께 챙김 + 응원 부탁 · 확인 · 지도 부탁 없음 · 꼭 · 반드시 · 무조건 없음)
  - 예전 「과제 독려(학부모)」가 054 · 055 기본 글 그대로면 지우고 새 1번 · 사람이 고친 글이면 그 행은 그대로 두고 1번에 그 글
  - 학생 쪽처럼 학생마다 지난번 번호 다음 번호 (학부모에게 간 번호는 hw_tpl_mark_pa · hw_msg_history 의 pno)
- 칭찬 — 제목 아래 [☑ 학생에게] [☐ 학부모에게도] (독려와 같은 모양 · 기본 학생에게만) · 학부모에게도를 켜면 「학부모에게 갈 문구」 · 「과제 칭찬(학부모) 1~5」 돌려 쓰기
  - 학부모 번호가 없는 학생은 학부모 쪽에서만 빠지고 이름 옆 「학부모 번호 없음」
- 버튼 「독려 5명 · 칭찬 5명(학부모 5명 포함) 보내기」 · 확인 창 「독려: 학생 5명 · 학부모 3명 / 칭찬: 학생 5명 · 학부모 5명」
- 092 전에는 학부모 문구를 기본 다섯 개로 돌리고(사람이 고친 예전 글이 있으면 그 하나) 학부모 번호 기록은 남지 않는다

### 5-121. 20261110b — 러닝노트 홈 · 게임 프로필 · 캐릭터 고르기 · 학생 사진(코치룸 전용) · 이름 외우기 (migration-093 · 함수 배포 없음)
1. SQL Editor → `supabase/migration-093-game-face.sql` → Run (092 다음 · 035 가 먼저 · 맨 아래 줄 모두 true)
   - 한 번에: `supabase/run-20261110-092-093.sql` (만든 곳 `node tools/make-run-sql.cjs`) — 맨 앞에서 086 ~ 091 이 실제로 들어가 있는지 읽기만 하는 확인(칸 · 표 · 함수 · 예약) → 없는 번호만 순서대로 같이 넣고 → 092 → 093 → 맨 끝 전체 확인 표(「실행 전」 줄은 있었는지 · 나머지 모두 true)
- 사진 동의 — 코치룸이 대신 올릴 때는 「학생 동의 받음」 체크(face_staff_save p_agree) · 학생이 올릴 때는 안내 문구 확인 체크(me_photo_save 네 칸 · 예전 세 칸짜리는 지우기만) · 동의한 때(consent_at) · 올린 사람(photo_by: 직원 이름 · 「학생」) · 학생 카드에 「동의 11/10 · 올린 사람 김선생」 · 지우면 함께 지움
- 함수는 다시 배포하지 않는다 (사진은 035 의 student_profile 그대로 — 직원만 읽는 표 · 공개 주소 없음)
- 러닝노트 홈(hub-home.js) — 프로필 카드 · 이번 주 퀘스트 · 새 레포트 · 최근 모의고사 · 루틴 배지 요약 · 최근 수업 영상 · 새 데이터 없이 앱 과제 기록으로
- XP · 레벨 · 해금 표는 `assets/game.js` 한 곳 (CONFIG.game 으로 바꿀 수 있음)

| 레벨 | 필요한 XP |
|---|---|
| 워밍업 | 0 |
| 조깅 | 100 |
| 페이스러너 | 250 |
| 10K | 450 |
| 하프 | 700 |
| 풀코스 | 1,100 |
| 마라토너 | 1,600 |

  - 과제 1개 +10(늦게 낸 것도) · 퍼펙트 주(수업 기준 기간의 평일 과제 모두) +30 · 연속 제출 5일마다 +20 · 감점 없음 — 한 학기(16주) 90% 안팎이면 약 1,160 XP(풀코스)
  - 해금: 러닝 캡 조깅 · 남색 테두리 페이스러너 · 10K 운동화 10K · 은빛 테두리 · 하프 은메달 하프 · 금빛 테두리 · 풀코스 금메달 풀코스 · 마라토너 트로피 마라토너
- 캐릭터 14종 `assets/chars/<id>.svg` (마스코트 마라토니 · 마라부기는 임시 그림 — 진짜 그림 `maratoni.png` · `marabugi.png` 512×512 투명 PNG · game.js CHAR_FILES) · 다시 만들기 `node tools/make-chars.cjs`
- 고른 캐릭터 · 꾸미기 · 이미 본 레벨은 student_game(학생 링크만 저장 · 직원 읽기)
- 탭 [홈][레포트][과제][영상·필기][모의고사] — 휴대폰은 아래 고정 · 문자 · 알림톡 링크(#코드 · ?c=코드)는 그 레포트를 열고 뒤로 가면 홈 · 기억한 기기는 /me 만으로 홈 · 「다른 학생으로 보기 · 이 기기에서 나가기」 · 웹앱 이름 「마라톤 러닝노트」
- 학생 사진 — 코치룸 학생 카드 [사진 올리기](카메라) [사진 지우기] · face_staff_save · 학생은 러닝노트 「내 사진 올리기」(me_photo_save) · 정사각형 400px · 5MB · 이미지만 · 학생 화면엔 방금 올린 미리보기만(me_info_get 이 사진을 안 줌)
- 이름 외우기(faces.js) — 반 고르기 · 사진 카드 · [알았어요][헷갈려요] · 헷갈린 학생 더 자주 · 「사진 있음 n명 / 없음 n명」 · 없는 학생 바로 올리기

### 5-122. 20261110c — D-day 문자 매일 자동 발송 · 오늘의 명언 · 러닝노트 홈 게임 계정 화면 (migration-094 · 095 · 함수 note-remind 다시 배포)
1. SQL Editor → `supabase/migration-094-dday-sms.sql` → Run (093 다음 · 맨 아래 줄 모두 true)
2. SQL Editor → `supabase/migration-095-dday-quotes.sql` → Run (094 다음 · 여러 번 실행해도 안전)
   - 20261110e — 명언은 원장님 마라톤 앱 명언 66개(`supabase/dday-quotes-app.json` · C:\marathon-app\명언목록.csv 를 읽기만 · 문장 그대로 · 분야 비움)
   - 예전 판 095(웹에서 모은 500개 · `supabase/dday-quotes-old-500.json`)를 이미 실행했으면 그 500개는 지우지 않고 모두 끄기 · 실행 전이면 500개는 아예 안 들어감 (`node tools/read-quotes-csv.cjs <csv> --json …` → `node tools/make-quotes-sql.cjs …`)
3. Edge Functions → `note-remind` 다시 배포 (이 파일 전체 · Verify JWT 끄기 그대로) — 새 키 없음 · Secrets 그대로
4. 코치룸 → 문자 발송 → [D-day 문자] → 「D-day 문자 발신번호」에 번호를 넣고 [저장] (번호는 저장소에 넣지 않는다 · DB 설정에만) → D-day 목록 추가
- 매일 정해진 시각(기본 06:00 · 22시 전까지 · 밤 쉬기 규칙 예외) · 재원 학생 본인만 · 반 끄기 · 학생 받지 않기 · 번호 없음 빠짐 · 같은 날 같은 학생 한 번(dday_log) · 오늘 한 번(dday_runs) · [일시정지]
- 학생마다 그 학년(대상 학년 · 비면 전체)의 오늘 이후 가장 가까운 D-day · 당일 D-DAY · 지나면 다음 · 없으면 안 보냄 · 러닝노트 홈 D-day 도(hub_dday · 목록이 비면 예전 반 시험)
- 문자 모양 기본 「{짧은이름} D-{n} {명언}」 · {학생이름} {짧은이름} {n} {명언} · 단문/장문 미리 표시 · 장문이면 「장문(LMS)으로 나가요 · 비용이 더 들어요」
- 명언 — 하루 한 명언(모든 학생 같음) · 랜덤 · 켜진 명언을 한 바퀴 다 쓰기 전에는 다시 안 나옴(dday_plan · cycle) · 분야 · 인물(관리용) · 켜기/끄기 · 여러 줄 붙여 넣기 · 내 문장(특정 날짜 · D-n 이면 명언 대신 · 날짜가 먼저)
- 발신번호 — D-day 문자만 설정의 번호로 · 보내는 시각에 솔라피 「활성화된 발신번호」를 확인(등록 안 됐으면 D-day 문자만 막고 10분마다 다시 확인 · 승인되면 그날 보냄 · 보내다가 모두 발신번호로 실패해도 막고 그날 기록을 지움) · 다른 문자의 발신번호(SOLAPI_SENDER)는 그대로
- [시험 발송] 내 번호로만 오늘 글 한 통(시험 줄 · 숫자에 안 셈) · 앞으로 7일 미리보기 · 날짜별 기록(실패 이유) · 사본은 다른 문자처럼 시험 번호로(「[사본] 반포반 학생 n명 · 자동(D-day 문자)」)
- 20261110f — 홈이 아닌 탭(레포트 · 과제 · 영상·필기 · 모의고사)은 큰 보라 머리 대신 얇은 상단 바 하나(작은 캐릭터 · 이름 · Lv.n · 작은 XP 막대 · 학생용/학부모용 · 56px 안팎) · 레포트 큰 표지(로고 · 주간 학습 레포트 · 수업일) 없이 「◀ 11/7(토) 수업 주간 레포트 ▶ · 과제 10/31~11/6 · 누적 추이」 한 줄 · 카드 간격 · 제목은 홈과 같게 · 휴대폰 첫 화면에 출결 · 집중도
  - 마라토니 · 마라부기 진짜 그림 `assets/chars/maratoni.png` · `marabugi.png`(원본 클로드 코드\marathon\marathon\char-rabbit.png · char-turtle.png 를 512×512 로 · 투명) · 고르기 창 맨 앞 「마라톤국어 대표」 크게 · 소품은 테두리 배지로 · 동물 러너 토끼 · 거북 → 사슴 · 코알라
  - SQL Editor → `supabase/migration-096-mascot.sql` → Run (095 다음 · 이미 토끼 · 거북을 고른 학생은 마라토니 · 마라부기로 · 맨 아래 줄 모두 true)
- 러닝노트 홈(20261110d) — 홈 탭에서는 큰 머리 숨김 · 프로필 카드가 맨 위(작게 RUN 로고 · 학생용/학부모용) · 다른 탭은 머리 작게 · 캐릭터 104px · 레벨 배지(아이콘 + 이름) · XP 막대 굵게 「290 / 450 XP」 · 0 이면 「오늘 내면 🔥1일 시작!」 · 「이번 주 첫 퍼펙트 도전!」 · 학부모 링크 「○○ 학생의 이번 주」 · 꾸미기 버튼 없음

### 5-123. 20261110g — 배지 이름 「주간 배지」 · 「월간 배지」 · 「🏅 내 배지」 칸 다시 · 모고 「옛 연결」 (migration-097 · 098 · 함수 배포 없음)
1. SQL Editor → `supabase/migration-097-badge-names.sql` → Run (096 다음 · 078 · 087 이 먼저 · 여러 번 실행해도 안전 · 맨 끝 확인 표 모두 true)
2. SQL Editor → `supabase/migration-098-mogo-oldlink.sql` → Run (097 다음 · 089 · 091 이 먼저 · 맨 끝 확인 두 줄 true)
- 이름 — 「퍼펙트 배지」 → **주간 배지** · 「루틴 배지」 · 「(월간) 루틴 우수자」 → **월간 배지** (러닝노트 · 코치룸 · 운영진 과제 현황 문자 첫 줄 「⭐ 이번 주 주간 배지 n명」 · 수업 전 예고 칭찬 끝 한 줄 기본 글 · 설명서)
  - 그대로 둔 것: 알림톡 템플릿 글 · 템플릿 이름 「과제루틴우수자」 · 문구 이름(「퍼펙트 배지 한 줄」 · 「루틴 우수자」) · 루틴 우수자 문자 글(알림톡과 같은 글) · 사람이 고친 문구 · 환영 칭찬 「과제 {전체}개 퍼펙트!」 · 함수 코드
- 「🏅 내 배지」(award-view.js BadgeView) — 제목 하나(러닝노트 홈 · 레포트 탭 접는 칸 제목 「🏅 내 배지」 + 옆에 작게 「⭐ 주간 n · 🏅 월간 n」 · 칸 안 제목 없음) · ◀ 해 ▶
  - [주간 배지] 「⭐ 주간 배지 n개 · 최장 연속 n주」(2주 이상) · 「이번 주 진행 중」 · 「0/0주」 없음 · 주마다 작은 도장(1~4월 · 5~8월 · 9~12월 세 줄 · 한 줄 18칸 · 위에 작게 달 이름 · 휴대폰에서 한 해가 세 줄)
    받은 주 ⭐ 색 · 못 받은 주 연회색 빈 도장(빨강 없음) · 과제 0개인 주 「쉼」 점선 · 이번 주 은은한 빛 · 누르면 「11/2~11/6 · 5/5 · 주간 배지 ⭐」
  - 칸은 **학생이 시작한 주(수강 시작일)와 배지 기록이 실제로 있는 첫 주 중 늦은 쪽부터** — 기록 없는 지난 주는 빈 도장으로 채우지 않음(빈자리) · 나중에 지난 기록을 채우면 앞쪽 칸이 저절로 늘어남 · 예전 「2026-11 앞은 안 보임」 규칙은 없앰
  - [월간 배지] 「🏅 월간 배지 n개」 · 그 시작 달부터 달 칸 · 받은 달 금색(누르면 그달 화면) · 못 받은 달 연회색 · 아직 안 끝난 달 흐리게 · 3개월 연속부터 더 화려하게
  - 097 — 배지 모음(_badge_box)이 최근 12주가 아니라 모든 주(과제 0개인 주 포함) · start(수강 시작일 · 없으면 첫 주)를 준다 · 097 전이면 화면은 받은 주만으로 그림
- 모고 「옛 연결」(098 · mogo_save) — 모고 사이트가 같은 학생 기록을 합쳐(연동약속.md 버전 2 그대로 · 주소 · 응답 모양 그대로) 옛 번호가 STUDENT_NOT_FOUND 가 되면
  받은 목록을 지우지 않고 extra.old 에 남김 · 코치룸 「학생 없음(옛 번호)」 + 접힌 「옛 연결 n개 · 끊긴 날」 · 숫자 줄에도 · 다음 받기(밤 23시 · ↻)도 「이름 + 학생 번호 → 이름 + 학부모 번호」로 찾아 새 기록에 다시 연결(옛 연결은 지우지 않음)
  - 러닝노트(hub_mogo)는 「연결됨」 목록 · 기록장 주소만 주므로 옛 연결은 학생 · 학부모에게 안 보임 · mogo-sync 함수 코드는 그대로(저장하는 DB 함수만)
- 러닝노트 — 링크 코드 없이 들어온 화면에 휴대폰 아래 탭 바가 보이던 것 숨김(hub.css `.hub-tabs[hidden]`)
- 점검 SQL(읽기만) — 089 ~ 098 들어감 · 모고 연결 상태별 수 · 학생 없음(옛 번호) 이름 · 반 · mogo-sync 받은 시각 · 키 · 예약(밤 23시 모고 · note-remind 매분 + D-day 06:00) (시험 폴더 shots/check-1110g.sql · 저장소에 넣지 않음)

### 5-124. 20261110h — 러닝노트 「⚔️ 내 능력치」 · 레포트 탭 「🎯 영역별 정답률」 (SQL 없음 · 함수 배포 없음)
- 레포트 탭 영역별 정답률 — 확인해 보니 이 카드는 처음(20261030a)부터 「과제(과제 상세)」 탭에만 있었고 오늘 커밋들에서 지워지거나 숨겨진 것은 없음(바뀐 것은 20261110f 레포트 큰 표지뿐) · 원장님 요청대로 레포트 탭 과제 요약 바로 아래에도 같은 카드(#rpCats · 앱 영역 정답률 · 전체 기간) · 과제 탭 카드도 그대로
- 「⚔️ 내 능력치」(assets/ability.js · ability.css) — 홈 프로필 카드 바로 아래 · 퀘스트 위 · 앱 과제 기록(history)만 · 파트 칩과 같은 기준(AppWeek.partOf · hwDateOf · 정답 수/문제 수, 없으면 한 과제 = 4문제)
  - [이번 달][최근 4주(기본)][1년] · 앞 같은 길이 기간과 비교 ▲n 초록(은은하게 반짝 · 동작 줄이기면 멈춤) · ▼n 회색 · 1년이 안 되면 「가진 기록 전체 · n월부터」(비교 없음) · 지난 기록이 들어오면 저절로 늘어남
  - 영역 — 기록에 있는 것만 · 큰 영역(독서 · 문학 · 화작 · 언매) · 넉넉한(5문제+) 세부 파트 5개 이상이면 세부 · 3개 이하 막대 · 5개 이상 육각형 + 막대 · S/A/B/C/D · 5문제 미만 「기록 모으는 중」 · 주력 스킬 · 성장 포인트 · 비교 · 순위 없음
  - [성장 그래프 보기] 영역별 월별 정답률 꺾은선 + 「처음보다 독서 +12 · 가장 많이 큰 달 11월」 · 한 달뿐이면 안내 · 누르면 레포트 탭 영역별 정답률로 · 학부모 「○○ 학생의 능력치」 · 빈 상태 「과제를 내면 능력치가 열려요」
  - 코치룸 학생 카드(과제 아래) — 같은 능력치를 작게(app_records.data 를 그 학생 것만 읽음 · 직원만) · 기간 전환 · 성장 그래프

### 5-125. 20261110i — 이번 주 「오답정리왕」 · 「지문 장악왕」 후보 자동 계산 · 확정 · 배지 (migration-099 · 함수 app-sync 다시 배포 · 함수 king-pick 새로 배포)
1. SQL Editor → `supabase/migration-099-weekly-kings.sql` → Run (098 다음 · 065 · 078 · 097 이 먼저 · 맨 끝 확인 표 모두 true)
2. Edge Functions → **app-sync** → `supabase/functions/app-sync/index.ts` 전체로 바꿔 Deploy (제출 사진 주소 · 앱 점수를 app_records.subs 에 · 099 전이면 저장만 건너뜀)
3. Edge Functions → Deploy a new function → 이름 **king-pick** → `supabase/functions/king-pick/index.ts` 전체 → **Verify JWT 끄기** (AI 키는 AI 요약과 같은 `ANTHROPIC_API_KEY` · 새 키 없음)
- 어디서 오나 — 앱 공유 리포트 응답(GET /api/share/report/:token · 앱 server/routes.ts:9928 · 181~275)의 homeworkHistory 에 이미 있는 files[].url(제출 사진 주소 · 앱 업로드는 visibility public · server/objectStorage.ts:244 · routes.ts:694) · wrongAnswerScore · textComprehensionScore(앱 AI 「흔적 있음 100」 점수 · server/homeworkAiAnalysis.ts:1296~1299) — 앱 로그인 · 관리자 권한 · 앱 DB 는 쓰지 않음
  - 학생이 쓴 글(selfPraise · improvement · message)은 앱이 공유 응답에서 뺌(routes.ts:9951) — 오답정리 세 가지는 사진 속 손글씨로만 볼 수 있어 AI 가 사진을 본다
- app-sync — 최근 120일 낸 과제의 { title, submittedAt, wa, tc, files(이미지 주소 · 8장까지) } 만 app_records.subs (직원 · 서버만 · 러닝노트 hub_app_record 는 data 만) · 사진은 복사하지 않음
- king-pick — 15분마다(king_due: 그 주 배지가 생긴 반 · 수업일 0~6일 전 · 아직 안 함 · 2반까지) · 학생마다 그 주 사진 6장까지 읽어 Claude Haiku 한 번(이름 · 번호 안 보냄) → 종류마다 1~3위 { 점수 · 근거 한 줄 · 사진 주소 } · 사진 없는 종류는 none(사람이 고름) · 시간이 모자라면 저장 안 하고 다음 차례
  - 비용 — 사진 1장 약 1,600 토큰 · 학생 6장 약 1만 토큰 · Haiku $0.1/백만 입력 · $0.5/백만 출력 → 학생 약 $0.001 · 반 15명 · 주 약 $0.015 (king_weeks.cost 에 남김)
- 코치룸 「오늘」 반 카드 「👑 이번 주 오답정리왕 · 지문 장악왕」 — 1~3위 · 점수 · 근거 · 사진 미리보기 · [확정] [다른 학생으로] [확정 풀기] [후보 다시 계산] · 원장 설정 「n시간 안에 안 누르면 1위 자동 확정」(기본 0 = 끔) · 「매주 후보 자동 계산」
- 배지 — 확정된 것만 _badge_box.kings { wrong, text, weeks } → 러닝노트 「🏅 내 배지」 [수업 왕 배지] 📝 오답정리 배지 n개 · 🔍 지문장악 배지 n개 · 주(수업일) · 학부모 링크도 · 점수 · 근거 · 사진 · 순위 없음 · 문자 · 알림톡 없음

### 5-126. 20261110j — 학생 제출물 보기 · 작은 미리보기 (migration-100 · 함수 app-sync · king-pick 다시 배포 · sub-view 새로 배포)
1. SQL Editor → `supabase/migration-100-sub-thumbs.sql` → Run (099 다음 · 맨 끝 확인 표 모두 true)
2. Edge Functions → **app-sync** · **king-pick** — 각 `index.ts` 전체로 바꿔 Deploy (app-sync 는 PDF 주소도 · king-pick 은 PDF 대표 쪽 · 정성 점수)
3. Edge Functions → Deploy a new function → 이름 **sub-view** → `supabase/functions/sub-view/index.ts` 전체 → **Verify JWT 끄기** (새 키 없음)
- 새 데이터는 모으지 않음 — app-sync 가 저장하는 제출물 주소(app_records.subs · 099)를 sub_files 로(king_subs_save 가 같이 · 100 실행 때 이미 받은 것도 한 번)
- 미리보기 — 제출물마다 긴 변 600px JPEG 하나(보관함 sub-thumbs · 비공개 · 300KB) · 이미지는 10분마다 10장씩(imagescript) · 3번 실패하면 「미리보기 없음」 · 원본은 앱 주소 그대로(복사 안 함 · 누를 때만)
  - PDF — 서버에서 그리지 않음 · king-pick 이 사진을 볼 때 같은 호출로 「풀이 흔적이 가장 많은 쪽」을 고름(page · ai) · 코치룸이 그 PDF 를 처음 열 때 pdf.js 로 그 쪽을 그려 올림(AI 쪽이 없으면 12쪽까지 작게 그려 잉크가 가장 많은 쪽 · ink)
- 코치룸 — 학생 카드 과제 칸 낸 날 누르기 · 반 카드 [오늘 제출물 보기](학생별 넘겨 보기) · 크게 보기는 지금 장 하나만 · 탭 확대 · 두 손가락 확대 · [원본 열기 ↗]
- 러닝노트 레포트 탭 「✍️ 이번 주 풀이 흔적」(영역별 정답률 아래) — 그 칸이 화면에 들어올 때만 sub-view(hub) · 그 학생 링크로만 · 그 학생 것만(hub_sub_list) · 대표 1~2장(정성 점수 · 없으면 최근) + 날짜별 작은 칸 · 점수 · 순위 · AI 근거 · 보관함 경로 없음 · 사진이 안 열리면 「앱에서 열기」

### 5-127. 20261110k — 러닝노트 「공유하기」 · 기기 기억 묻기 (SQL 없음 · 함수 배포 없음)
- assets/share.js · share.css — 홈 프로필 카드 오른쪽 위 · 레포트 「주간 레포트」 줄 끝 공유 아이콘(코치룸 미리보기에는 없음)
  - 🔗 링크로 공유 — 지금 화면의 개인 링크(학부모 링크면 학부모 링크)를 Web Share 로 · 없으면 [링크 복사] · 「이 링크는 내 러닝노트 전체가 열려요 · 나와 가족에게만 보내 주세요」
  - 📸 사진으로 공유 — 공유 창을 열 때 공유 사진을 미리 만들어 두고 누르면 곧바로 Web Share 파일 공유 · 안 되면(카톡 안 · 일부 PC · 거절) [사진 저장] + 「저장한 사진을 카톡에서 보내 주세요」 · 카톡 안이면 「다른 브라우저로 열기」
  - 공유 사진 — 세로 1080×1920(기본) · 정사각 1080×1080 · 캐릭터 · 레벨 · 이번 주 퀘스트 n/m(퍼펙트 위크!) · 연속 제출 · 배지 네 가지 수 · RUN 로고 · 「1일 1지문 1코칭」 · 이름은 첫 글자 + ○○([이름 보이기]면 전체)
  - 넣지 않는 것 — 점수 · 정답률 · 모의고사 · 상담 · 제출물 사진 · 개인 링크 · QR · 값은 홈이 가진 것만(HubHome.shareData) · 서버에 보내는 것 없음
- 기기 기억 — 개인 링크를 처음 연 기기는 「📱 이 기기에 기억할까요?」 [기억하기][이번만] · 기본은 기억 안 함(예전: 저절로 기억) · 이미 기억한 기기 · 학생 입구 「로그인 유지」 기기는 묻지 않음 · [이번만]은 그 창(탭)에서 다시 안 물음

### 5-128. 20261110l — 능력치가 비어 보이는 문제 · 「📊 내 학습 분석」 (migration-101 · 함수 app-sync · app-report · king-pick 다시 배포)
1. SQL Editor → `supabase/migration-101-king-scores.sql` → Run (100 다음 · 맨 끝 확인 표 모두 true)
2. Edge Functions → **app-sync** · **app-report** · **king-pick** — 각 `index.ts` 전체로 바꿔 Deploy (새 키 없음)
- 원인 — 능력치는 과제 이름에서 영역을 읽고 과제 정답률(correctRate)만 썼는데, 여러 영역 과제는 앱이 과제 안 영역별 결과(categoryResults)로만 주고 정답률 칸이 비어 0개로 잡힘 · 과제 탭 카드는 앱 categoryStats(categories)라 보였음 · 받기 함수가 categoryResults 와 문제 수(correctTotal)를 버리고 있었음
- 고침 — app-sync · app-report 가 history[].parts [{ c 영역, k 맞힌 수, n 문제 수 }] · correctTotal 을 받음 · 능력치는 parts(없으면 이름 + 정답률 · 이름 가운데 영역도) · 가진 기록 전체(또는 날짜 있는 기록 없음)는 categories 그대로 · 5문제 미만 영역도 % 만 · 「기록 모으는 중」 없앰 · [최근 4주]가 적으면 저절로 전체 기간 · 「능력치가 열려요」는 기록 0개일 때만
- 학습 분석 — assets/analysis.js · analysis.css · 홈 능력치 아래 요약 · 전체 분석 · 지난주 리캡 · 코치룸 학생 카드 · 기간은 능력치와 같은 상태 · 데이터 없는 항목은 칸 없음 · 비교 · 순위 · 모의고사 · AI 근거 없음
- migration-101 — king_scores(학생 · 수업일 · wrong/text · 점수 숫자만 · 직원 · 서버만) · 이미 있던 1~3위 후보 점수 옮김 · king_scores_save(서버) · hub_scores(그 학생 링크로 · 그 학생 것만 · 숫자만) · staff_scores(직원) · king-pick 이 반의 모든 학생 두 점수를 남김(101 전이면 조용히 넘어감)
- 실제 학생 확인 — tests 폴더 `shots/check-ability-1110l.sql`(읽기만 · 학생별 단계 표)

### 5-129. 20261110m — 앱 학생 기준 읽기 주소로 학생 기록 받기 · 지난 주간 배지 채움 (migration-102 · 함수 app-sync 다시 배포)
1. SQL Editor → `supabase/migration-102-app-user.sql` → Run (101 다음 · 맨 끝 확인 표 모두 true)
2. Edge Functions → **app-sync** — `index.ts` 전체로 바꿔 Deploy · 열쇠는 Secrets 의 HUB_READ_KEY (이미 넣음 · 코드 · 화면 · 기록에 값 없음)
- 앱 주소 — GET /api/hub/student-records?userIds=…&from=…&to=… (50명 · 400일) · GET /api/hub/find-student?name=&phone= · 헤더 x-hub-key
- 연결 — student_links.app_user_id · 공유 응답 student.id(by share) → find-student 이름 + 학생 번호 → 학부모 번호(by find · 5분마다 20명 · 하루 한 번 다시) · 하나만이면 연결 · 없으면 need · 여럿이면 many(후보) · 코치룸 학생 카드 「앱 연결 필요」 → 후보 고르기 · 앱 학생 번호 넣기 · [다시 찾기] · [연결 풀기](by staff)
- 받기 — 앱 id 학생은 새 주소 50명씩(묶음 사이 1.5초 · 기간 = 수강 시작일 또는 1년 · 400일 한도) · 반 여러 개는 날짜 기준으로 합침(강 번호 반마다 1000 띄움 · 같은 날은 낸 쪽 · 영역별은 횟수로 · 통계 합) · 새 주소 403 · 429 · 오류 · 그 학생 없음이면 공유 코드로 받고 app_records.user_fail 에 이유 · 공유 코드도 없으면 실패(user_…) · 열쇠가 없으면 예전 방식만 · 새 주소가 제출물 주소를 주지 않으면 왕 후보 사진 주소는 있던 것 그대로
- 반 코드 바꾸기 경고 — 「앱 클래스가 바뀌었어요」 · 「어제 반 전체 0명 · 링크 다시 연결」 띠 셈에서 앱 id 학생은 뺌 · 공유 코드를 바꿔도 앱 id 학생 기록은 지우지 않음 · 러닝노트는 공유 코드 없는 앱 id 학생도 저장본으로
- 지난 주간 배지 채움 — 연결된 학생 처음 한 번(app_fill_at) · 받은 날짜별 기록으로 주(월~금)마다 · 과제 수정값 · 수강 시작일 · 면제 반영 · 이번 주 제외 · 빈 주에만 hw_weeks(filled) · 「🏅 내 배지」 「채움 n」 · 점선 · 문자 · 알림톡 배지 수(_badge_count)에는 안 셈 · 월간 배지는 그대로(원장이 보낸 달만) · 문자 · 알림톡 없음
- 연결 결과 — tests 폴더 `shots/check-app-link-1110m.sql`(읽기만) · 코치룸 app_link_status()

### 5-130. 20261110m — 러닝노트 모의고사 탭이 비던 문제 (migration-103 · 함수 배포 없음)
1. SQL Editor → `supabase/migration-103-hub-mogo-all.sql` → Run (맨 끝 표 — 연결된 학생마다 코치룸 회 수 = 학부모 링크 · 학생 링크 회 수 · 이름은 화면에만)
- 원인 ① 실제 링크 — hub_mogo 가 완성된 레포트(done)만 줬음 · 모고 사이트는 레포트를 열어야 AI 작성이 이어지므로 아무도 안 연 회는 done=false → 0개 · 코치룸 학생 카드는 완성 여부와 상관없이 셈
- 원인 ② 코치룸 미리보기 — preview.js 가 hub_mogo 를 넘겨주지 않아 늘 빈 값
- 고침 — hub_mogo 가 연결(ok)된 학생의 모든 회 + done · 러닝노트는 완성 전 회에 「분석 작성 중 · 열면 이어서 만들어져요」 · 미리보기는 코치룸 저장본(mogo_records)을 같은 모양으로 · 「확인 필요」 연결은 예전처럼 안 보임 · 미리보기도 학습 분석 점수(staff_scores)

### 5-131. 20261111a — 학습 분석 창이 학생 카드 뒤에 깔리던 문제 · 앱 옛 기록(1월부터) · 앱 연결 못 찾은 이유 (migration-104 · 함수 app-sync 다시 배포)
1. SQL Editor → `supabase/migration-104-app-old-why.sql` → Run (103 다음 · 맨 끝 확인 표 모두 true)
2. Edge Functions → **app-sync** — `index.ts` 전체로 바꿔 Deploy (열쇠는 그대로 Secrets 의 HUB_READ_KEY)
3. 확인 — `supabase/check-app-old-1111.sql`(읽기만) · 앱 연결 n명 / 못 찾음 n명(이유별 · 짐작 수) / 옛 기록 받은 학생 / 10월 전 기록이 있는 학생 수 / 가장 이른 기록 날짜
- 상세 창 — 원인: 코치룸 학생 카드가 `<dialog>`(브라우저 맨 위 층)라 body 의 div 는 z-index 가 아무리 커도 그 뒤 · 「자세히 보기」 · 「▶ 지난주 리캡」 · 제출물 크게 보기를 body 바로 아래 `<dialog>`(나중에 연 것이 맨 앞)로 · 열린 동안 뒤 화면 스크롤 막음 · X · 바깥 · Esc 로 닫힘(Esc 는 그 창만 — 학생 카드는 그대로) · 닫으면 학생 카드 창 안 스크롤 위치 그대로 · 러닝노트도 같은 방식
- 학습 분석 카드 — 위 능력치 그래프 범례(독서 · 문학 · 화작 …)와 14px 띄움 · 코치룸에도 안쪽 여백 · 「가진 기록 전체 · n월부터」는 그 학생의 실제 첫 제출 달(반이 먼저 시작했으면 그 앞 달이 나오던 것) · 기록이 없으면 문구 숨김
- 옛 기록 — 앱 id 로 받는 학생(src = user)만 · 5분 차례에 시간이 넉넉하면 한 번 2026-01-01 ~ 오늘(25명씩 · 400일 한도 · 분당 30회 한도 안) · 수강 시작일 앞 기록만 app_records.old(덮어쓰기 · old_at 뒤로는 안 받음 · 실패하면 30분 뒤) · 강 번호 100000 띄움 · 그 뒤 받기는 예전처럼 최근 것만
  반영 — 📊 학습 분석(그래프 · 추이선 · NEW 최고 기록) · ⚔️ 능력치(1년 보기 · 옛 기록이 있으면 앱 영역별 정답률 대신 날짜별로 셈) · 🏅 주간 · 월간 배지 칸(첫 기록 주부터 · 옛 주는 app_fill_old 「채움」 · 문자 · 알림톡 배지 수에는 안 셈)
  화면이 합칠 때 같은 과제(제출 시각 + 제목) · 같은 날은 한 번만 · 반영 안 함 — 경험치 · 레벨 · 퀘스트 · 코치룸 수강 기간 · 과제 8주 · 상담 · 러닝노트 홈 「이전 기록 n개」 작게 · 코치룸 미리보기 · 학생 카드도 같이
- 못 찾은 이유 — 번호 없음(앱에 안 물음) · 번호 불일치 · 이름 불일치 · 앱 계정 없음 · 후보 여러 명 (student_links.app_link_why · app_link_guess)
  가르는 법: 앱 응답에 이유 낱말이 있으면 그대로 → 번호만으로 나오면 이름 불일치(후보) → 이름만으로 나오면 번호 불일치(짐작 · 후보) → 둘 다 없으면 앱 계정 없음(짐작) · 나온 앱 학생이 이미 다른 학생에 연결돼 있으면 후보 여러 명(짐작) · 학부모 번호 2 도 물음
  코치룸 학생 → 명단 위 [앱 연결 필요 n명] — 학생별 이유 · 짐작 표시 · 학생 · 학부모 번호 고치기(학생 정보 저장과 같은 길) → DB 트리거가 다음 동기화(5분 안) 때 다시 찾음(「다시 찾는 중」) · 후보 [#번호로 연결] · 직접 연결 · [지금 다시 찾기] · 학생 카드 「앱 연결 필요」 칸도 같은 이유 글
  번호 · 후보 · 이유는 직원(app_link_need_list · app_link_info)만 — 러닝노트(hub_app_record)에는 옛 과제 기록만 나감

### 5-132. 20261111b — 앱 옛 기록 받기가 한 번도 안 돌던 문제 · 창 안에서 여는 창이 뒤에 깔리던 문제 전체 (migration-105 · 함수 app-sync 다시 배포)
1. SQL Editor → `supabase/migration-105-app-old-log.sql` → Run (104 다음 · 맨 끝 확인 표 모두 true)
2. Edge Functions → **app-sync** — `index.ts` 전체로 바꿔 Deploy
3. 10분쯤 뒤 확인 — `supabase/check-app-old-run-1111.sql`(읽기만 · 한 표) · 마지막 동기화 시각 · 5분 예약 · 앱 읽기 열쇠 있음/없음 · 받기 방법(학생 기준 주소 / 공유 코드 · 못 받은 이유) · 옛 기록 받음 · 옛 기록 없음 · 앱이 안 줌 · 실패(이유별) · 「앱이 지금 반 기간만 주나」 · 학생별 받은 가장 이른 날짜(이름은 성 + ○)
- 옛 기록 — 원인: 104 의 고르기(app_old_due)가 「학생 기준 주소로 받은 학생(app_records.src = 'user')」만 골랐다 → 공유 리포트 응답의 학생 id 로 연결된 학생 · 학생 기준 주소가 실패해 공유 코드로 받는 학생은 앱 id 가 있어도 한 번도 안 골라짐 · 고르기 · 저장 · 받기가 실패해도 함수가 조용히 넘어가 아무 기록이 없었다
  고친 것 — 앱 id 가 있는 재원 학생 모두(받기 방법 · 저장본과 상관없이) · 학생마다 결과 app_records.old_status(ok · empty · none · fail) · old_err · old_from ~ old_to(요청 기간) · old_got_first(앱이 실제로 준 가장 이른 날짜) · old_got_n · old_classes · old_tries
  실패하면 30분 · 1시간 · 2시간 … 6시간까지 늘려 다시 · 실패한 묶음도 학생마다 「fail · 이유」 · 건너뛰면 이유(night · nokey · time) · 고르기 · 저장 오류는 err
  동기화 기록 app_sync_runs — 5분마다 · [새로고침]마다 숫자 · 이유 코드만(이름 · 번호 · 열쇠 값 없음 · 열쇠는 있음/없음만) · 7일 · 서버 · SQL 편집기만
- 창 — 원인: 학생 카드 등 코치룸 창이 `<dialog>`(맨 위 층)라 body 에 붙인 div 겹창(러닝노트 미리보기 · 레포트 미리보기 · 사진 …)은 그 뒤에 깔림 · 미리보기는 Esc 에 학생 카드까지 닫히고 · 카드 머리의 [학부모 · 학생 화면 미리보기]는 카드를 닫고 다시 안 열었다
  공통 함수 `assets/layer.js`(Layer.show · hide · make · top) — 모든 창을 body 바로 아래 `<dialog>` 로(나중에 연 것이 맨 앞) · 열린 동안 뒤 화면 스크롤 막음 · Esc · 바깥 · X 는 맨 앞 창만 · 닫으면 아래 창들 스크롤 위치 그대로
  바꾼 창 — 코치룸 `<dialog>` 54곳(학생 카드 · 정보 · 확인 창 · 문자 · 앱 연결 필요 · 상담 · 모의고사 · 사진 …)을 모두 Layer.show 로 · 미리보기(pv-overlay) · 시험지 사진(rv-light) · 지금 제출 현황(rv-live) · 필기 사진 · 시험지 사진(ph-light) · 복습 노트(rn-reader) · 모의고사 레포트(mgv-ov) · 공유(sh-dim) · 레벨업 알림(gm-pop) · 캐릭터 고르기(gm-sheet) · 홈 화면 추가 안내(a2hs-dim) · 학습 분석 · 리캡 · 제출물 크게 보기를 div → `<dialog>`
  미리보기는 학생 카드 위에 겹쳐 뜬다(카드를 닫지 않음 · 닫으면 같은 카드 · 같은 스크롤) · 미리보기 안(iframe)에서 누른 Esc 도 러닝노트 쪽 창이 없으면 미리보기를 닫음
  답을 기다리는 창(확인 · 백업 암호 · 공개 경고 · 다른 분이 먼저 고침 · 파일 정리)은 바깥을 눌러도 안 닫힘(data-ly-keep) · 보통 창은 안에 쓰기 시작했으면 바깥으로 안 닫힘 · 확인 창은 Esc = 취소
  칸 안에서 먼저 처리한 Esc(편집 취소 · 메뉴 닫기)는 창을 닫지 않음 · 설명 풍선(tip)은 맨 앞 창 안에
  시험(e2e132) — 직접 showModal 하는 파일이 있거나 화면 전체 겹창(position: fixed · inset: 0)을 div 로 만들면 실패

### 5-133. 20261113a — 앱 옛 기록 timeout · 1명 × 한 달씩 나눠 받기 · 요청 시간 기록 (migration-106 · 함수 app-sync 다시 배포)
1. SQL Editor → `supabase/migration-106-app-old-month.sql` → Run (105 다음 · 맨 끝 확인 표 모두 true)
2. Edge Functions → **app-sync** — `index.ts` 전체로 바꿔 Deploy
3. 30분쯤 뒤 확인 — `supabase/check-app-old-month-1113.sql`(읽기만 · 한 표) · 1명 · 1달 요청 수 · 성공 · 실패 · 평균 · 최대 ms · 실패 이유 · 평소 동기화 요청(학생 수별) · 옛 기록 진행(끝남 · 받는 중 · 실패 · 아직) · 학생별 마지막으로 받은 달(이름은 성 + ○)
- 원인: check-app-old-run-1111.sql — 옛 기록 받기 50명 전원 「앱 timeout」(11-13 00:26 · 요청 2026-01-01 ~ 11-13 · 받은 과제 0) · 25명 × 10달을 한 번에 물어 앱이 25초 안에 답을 못 함 · 평소 동기화도 학생 기준 주소 39명 timeout(공유 코드로 받는 중) · 「앱이 지금 반 기간만 줌」 0명 → 개강일 문제 아님
- 옛 기록 — 한 번 요청 = 학생 1명 × 한 달(앞뒤 하루씩 넓혀 묻고 한국 날짜로 그 달 것만) · 학생마다 마지막으로 받은 달(app_records.old_month) · 받은 달 수(old_months) · 다음 차례는 그다음 달부터
  달마다 app_old_parts(학생 · 달)에 통째로 바꿔 넣고 app_records.old 를 모든 달로 다시 만듦(겹쳐 쌓이지 않음 · 받은 달까지는 바로 러닝노트 분석에) · 수강 시작일 앞 달까지 받으면 끝(old_at · ok / empty)
  실패하면 그 학생은 그 달에서 멈추고 다음 학생으로 · 연속 실패(old_fails) 1번 10분 · 2번 30분 · 3번 1시간 … 6시간 · 성공하면 0 · 열쇠 문제(401 · 403)면 모두 멈춤
  밤 1~6시에도 돈다(그 시간은 함수 시간을 옛 기록이 다 씀) · 평소 동기화의 밤 쉼은 그대로 · 낮에는 평소 동기화 다음 · 함수 시간의 70% 까지 · 요청 사이 1초
  달마다 오는 반 수가 달라도 같은 반은 같은 강 번호(반 id 로 띄움) · 105 때 실패한 학생은 106 실행 때 기다림 없이 다시
- 평소 동기화 — 학생 기준 주소 한 묶음 50명 → 10명 · 수강 시작일이 비슷한 학생끼리(기간이 짧아짐) · timeout 이면 같은 요청을 다시 묻지 않고(25초 × 2 를 쓰던 것) 다음 묶음을 반으로(1명까지) · 실패하면 지금처럼 공유 코드로
- 분당 30회 한도 — 앱 요청(받기 · 옛 기록 · 찾기) 모두 hubGate 를 거쳐 지난 60초 안 28번까지
- 요청 시간 app_hub_calls — 종류(old · sync · find) · 학생 수 · 날짜 수 · ms · 성공 · 이유 코드만(주소 · 이름 · 열쇠 값 없음) · 7일 · 서버 · SQL 편집기만
- 1명 × 1달로도 timeout 이면 앱 쪽 조회가 느린 것 — Replit 요청문 `.local/replit_합친요청.md`(속도 개선 + 반 명단 · git 에 안 올림)

### 5-134. 20261113b — 온라인 반 · 앱 반에서 학생 가져오기 · 온라인 반 발송 막기 (migration-107 · 함수 app-sync · sms-send · kakao-send · note-remind 다시 배포)
1. SQL Editor → `supabase/migration-107-online-class.sql` → Run (106 다음 · 맨 끝 확인 표 모두 true)
2. Edge Functions → **app-sync** · **sms-send** · **kakao-send** · **note-remind** — 각 `index.ts` 전체로 바꿔 Deploy (발송 막기는 세 발송 함수가 다 바뀌어야 빈틈이 없음)
3. 앱에 반 목록 · 명단 주소가 생긴 뒤(Replit `.local/replit_합친요청.md`) — 코치룸 → 학생 → 명단 → [반 관리] → [앱 반에서 학생 가져오기]
- 반 종류 — classes.kind(현강 '' · 온라인 'online') · use_time · use_consult · use_mogo · send_on · 반 관리 줄 [반 종류](현강 / 온라인 · 하나씩 켜고 끄기 · 직원) · 온라인 반 줄에 「온라인 · 발송 꺼짐」
  온라인으로 바꾸면 수업 시간 · 상담 · 모의고사 · 발송이 꺼진 채로 시작(현강으로 되돌리면 모두 켬) · 수업 시간을 끄면 필기 알림 · 수업 전 예고도 끔
  과제 · 학습 분석 · 능력치 · 배지 · 게임 홈은 학생마다(앱 기록)라 현강과 같음
- 학생 카드 — 그 반에서 상담을 껐으면 상담 칸 대신 「온라인 반이라 상담이 꺼져 있어요」(저장 버튼 없음) · 모의고사를 껐으면 모의고사 추이 칸 없음 · 모고 기록 받기(mogo_due)에서도 뺌
- 앱 반에서 학생 가져오기 (admin/online.js) — 앱 반 고르기 → 미리보기(새로 추가 n명 · 이미 있음 n명 · 겹침 의심 n명 · 학생마다 이름 · 학년 · 어떻게 · 번호는 안 보임) → [가져오기] → 확인 창 → 실제로 넣음
  넣을 반 이름 — 기본은 앱 반 이름(고칠 수 있음 · 없는 반이면 온라인 반으로 새로 · 수업 시간 · 상담 · 모의고사 · 발송 꺼짐 · 앱 반 id 남김)
  새로 추가 — 학생을 만들고 앱 학생 id 로 바로 연결(app_user_by 'roster') · 이미 있음(그 앱 id 로 연결된 재원 학생) — 학생을 새로 만들지 않고 class_members 로 반만 더함(현강 반 · 현강 발송 그대로)
  겹침 의심(앱 id 는 없고 이름 + 번호 또는 이름이 같은 재원 학생) — 넣지 않음 → 같은 학생이면 학생 카드 「앱 연결」에서 앱 학생 번호로 연결한 뒤 다시 가져오면 반만 더해짐 · 다시 가져와도 겹치지 않음
  앱에 주소가 아직 없으면(404 · 앱 화면이 옴) 「앱 업데이트 필요」만 · 아무것도 안 넣음 · 앱 주소: GET /api/hub/classes · GET /api/hub/classes/{id}/students (같은 x-hub-key)
- 온라인 반 발송 막기 — send_quiet()(발송 꺼진 온라인 반에만 있는 재원 학생 · 그 학생들만 쓰는 번호 · 다른 학생도 쓰는 번호는 안 막음 · 직원 · 서버만)
  sms-send(보내기 직전에 빼고 「온라인 반 · 발송 꺼짐」 실패로 기록) · kakao-send(기록 줄도 안 만들고 건너뜀 이유) · note-remind sendRows(자동 알림 · D-day · 대체 문자 모두) · 107 전이면 함수가 없어 그대로
  켜기 — 반 관리 → 그 반 [반 종류] → 「문자 · 알림톡 · 링크 발송」

### 5-164. 20261127a — 마라톤 앱 안 「내 러닝노트」(앱 모드) · 서명 링크 · 앱 홈 요약 카드 주소 · 끄는 스위치 · 오류 기록 (migration-133 · 함수 hub-embed 새로 배포 · Secrets HUB_EMBED_SECRET)
- 러닝노트 `/me/?e=v1.<앱 학생번호>.<만료>.<서명>` 으로 열 때만 앱 모드(assets/app-mode.js · app-mode.css) — 일반 링크(#코드 · ?c= · 기억한 기기) · 코치룸 미리보기 · 현강 화면은 그대로
  앱 막대(닫기 + 「내 러닝노트」) → 보라 프로필 카드 → 알약 탭 → 오늘 할 일 → 이번 달 완주 달력 미리보기(온라인 반) → 나머지 · 휴대폰 1단 · 패드 · 노트북 2단(최대 1100) · 노치 여백
  닫기 = 앱에 「닫기」 신호(React Native · iOS hubClose · 안드로이드 HubBridge · iframe 부모 postMessage {type:'hub:close'}) · 받는 곳이 없으면 아무 일 없음
  앱 모드에서는 「이 기기에 기억」 · 로그아웃 · 나가기 없음 · 이 기기(localStorage)에 코드를 남기지 않음(이 창 sessionStorage 만)
- 함수 hub-embed(Verify JWT 끔) — 서명 = HMAC-SHA256(HUB_EMBED_SECRET, "v1.<앱 학생번호>.<만료 유닉스초>") · 10분 · 만료 · 위조 → 「앱에서 다시 열어 주세요」
  { do: "open" } → 학생 링크 코드(없으면 하나 만듦 · 다른 링크 그대로) · { do: "card" } → 연속 제출 · 레벨 · 이번 주 n/n · NEW(새 레포트 3일 · 새 주간/월간 배지 · 레벨업) + 한 줄
  카드 계산은 러닝노트 홈과 같은 규칙(game.js · app-week.js — 시험 e2e160 이 맞춰 봄) · 수업일 기준 기간 대신 월~일 주(온라인 반은 러닝노트도 같음)
- 코치룸 「오늘」 → 설정 「앱 러닝노트」 — 켜기/끄기(기본 꺼짐) · 보여 줄 대상(원장 · 직원 계정 = 시험용 앱 학생번호 / 특정 반 / 전체) · 최근 7일 오류(서명 위조 · 만료 · 값 실패 · 느린 응답 · 연결 없음 — 시각 · 횟수만)
  꺼짐 · 대상 아님 → 카드 「숨김」(show false) · 앱 러닝노트 「잠시 쉬는 중」
- 되돌리기 · Replit 요청문 — .local/앱모드_되돌리기.md · .local/replit_요청_통합.md 4회차
- 배포 순서: SQL 133 → Secrets HUB_EMBED_SECRET(Supabase) → 함수 hub-embed(Verify JWT 끔) → push → Replit 4회차(같은 값을 Replit Secrets 에) → 코치룸에서 원장 · 직원 계정으로 켜서 시험 → 반 · 전체

### 5-163. 20261126e — 온라인 반 레포트 알림톡 문구 다듬기 (migration-132 · 함수 배포 없음)
- 1번 학생 완주 「하루도 빠짐없이 해 왔어요.」(다음 줄 「해냈어요」와 겹치지 않게) · 3번 학생 3일+ · 6번 학부모 3일+ 새 글(도전하고 있다는 것 자체 · 다시 이어 가기)
- 2 · 4 · 5번 · 변수 · 버튼 · 이미지첨부형(report_main.png) 그대로 · 원본 `_online_report_body` 하나(미리보기 · 대체 문자 같이)
- 시험 e2e159(66건 · 132 두 번 실행 · 템플릿 초안 = SQL 원본)
- 배포 순서: SQL 129 → 130 → 131 → 132 → 함수 kakao-send(129 때 것) → 솔라피에 템플릿 6개 등록 → 코드 넣기 → push

### 5-162. 20261126d — 온라인 반 레포트 알림톡 문구 과목 중립 (migration-131 · 함수 배포 없음)
- 국어 외 영어 · 수학 반에도 같은 템플릿 6개: 「[마라톤국어]」 → 「[마라톤스터디]」 · 「하루 한 지문을 매일 읽는 건(것은)」 → 「매일 꾸준히 해 나가는 건(것은)」
  · 「읽어 냈어요 / 읽었어요 / 읽었습니다」 → 「해냈어요 / 했어요 / 했습니다」 · 「오늘 한 지문부터」 → 「오늘 하루부터」 · 나머지 문장 · 변수 · 버튼 그대로
- 원본 `_online_report_body` 하나만 바꿈 → 미리보기 · 대체 문자가 같이 바뀜 · 코드(화면 · kakao-send)에 국어 · 지문 문구 없음 · 알림톡 그림(.local)은 「나의 마라톤 학습 기록」
- 시험 e2e159(64건 · 131 두 번 실행 · 템플릿 초안 = SQL 원본 · 국어 · 지문 · 읽 없음)
- 배포 순서: SQL 129 → 130 → 131 → 함수 kakao-send(129 때 것) → 솔라피에 템플릿 6개 등록 → 코드 넣기 → push

### 5-161. 20261126b — 온라인 반 레포트 알림톡 솔라피 등록 마무리 (migration-130 · 함수 배포 없음)
- 문구 2번(학생 1~2일) · 3번(학생 3일+) · 5번(학부모 1~2일)을 새 글로 · 1 · 4 · 6번 그대로 · 대체 문자도 같은 원본(`_online_report_body`)
- 버튼 링크를 현강 「주간레포트안내」(심사 통과)와 같은 형식으로: 모바일 · PC 모두 `https://marathonstudy.github.io/marathon-hub/me/?c=#{코드}`
  → 알림톡 변수 `#{링크}`(전체 주소) 대신 `#{코드}`(받는 사람 링크 코드) · 대체 문자는 그대로 본문 끝에 `…/me/#코드`
- 경우마다 템플릿에 있는 변수만: 완주 이름 · 제출 · 연속 · 반 · 코드 / 1~2일 이름 · 제출 · 반 · 코드 / 3일+ 이름 · 반 · 코드
- kakao-send 는 DB 가 돌려준 변수를 그대로 넘기므로 고치지 않음 · 등록용 초안(.local/알림톡_온라인레포트_템플릿.md)은 솔라피 입력 칸 순서 · 기본형 · 템플릿 이름 …_1to2 · …_3plus
- 시험 e2e159(61건 · 130 두 번 실행 · 본문 + 버튼 변수 = 넘기는 변수)
- 배포 순서: SQL 130 → 솔라피에 템플릿 6개 등록 → 코드 넣기 → push

### 5-160. 20261126a — 온라인 반 「📨 레포트 알림톡 보내기」 · 학생 카드 📌 확인 필요 · 문자 버튼 (migration-129 · 함수 kakao-send 다시 배포 · 알림톡 템플릿 6개 등록)
- 자동 발송 없음. 온라인 반 화면 제목 줄 [📨 레포트 알림톡 보내기](`admin/online-report.js`) → 주(이번 주 · 지난주 · 2주 전 · 월요일이면 지난주) · [학생] [학부모] · 「알림톡이 안 되면 문자로 대신」(기본 켬)
  → 학생마다 체크 · 이번 주 낸 날 · 경우(다 완주 / 1~n일 빠짐 / n+1일 이상 · 자동 · 바꿀 수 있음) · [문구 보기] · 이름 없음 · 번호 없음 · 링크 없음 · 학부모와 같은 번호 · 템플릿 등록 전 · 숙제 없는 주는 표시하고 빼 둠
  → [🧪 원장 번호로 시험 발송](설정의 내 시험 번호 · 경우마다 한 통) 을 거친 경우만 [📨 보내기] 켜짐 → 확인 창(이번 주 이미 보낸 학생 경고) → 발송 · 🧾 보낸 기록 · ⚙ 템플릿 코드(원장만)
- 현강 레포트 알림톡 재사용: 함수 `kakao-send` 에 `kind: "online"` 분기만 더함(현강 흐름 그대로) · 솔라피 키 · 채널 · 발신번호는 Secrets 그대로 · 템플릿 코드는 설정 표 `app_settings 'online_report'`(원장만) · 실패하면 `kakao_alt` → note-remind 가 같은 문구 문자(현강과 같은 길)
- migration-129: `_online_report_body`(문구 6개 · 하나뿐인 원본 = `.local/알림톡_온라인레포트_템플릿.md`) · `_online_week`(그 주 열린 날 · 낸 날 · 빠진 날 · 연속 — 오늘은 빠진 날로 안 셈) · 달이 바뀌면 지난달 표시를 `online_student_stats.prev_marks` 에 남김(트리거) ·
  `online_report_preview` · `online_report_prepare`(번호 · 링크 · 변수는 서버가 · 같은 주 같은 사람 「이미 보냄」 · 하루 최대는 현강 알림톡과 합쳐) · `online_report_record` · `online_report_log`(번호 뒤 4자리만 · 화면에서 직접 못 읽음) · `online_report_log_list` · `online_report_tpl_set` · `online_report_some_set`
- 온라인 반 「발송 꺼짐」(107)은 이 기능을 막지 않는다(직원이 직접 고른 온라인 레포트) · 내용은 이름 · 반 · 이번 주 낸 날 · 연속만
- 학생 카드 📌: 상담 「확인 필요」가 저장돼 있으면 진한 색 「📌 확인 필요 n」 + [해제](n개를 한 번에 확인 완료 · 기록은 남음) · 없으면 연한 테두리 「📌 확인 필요로 표시」(누르면 상담 칸 체크 → 「표시됨 · 상담 저장 때 남아요」)
- 학생 카드 문자: 예전엔 PC 에서도 `sms:` 링크라 눌러도 아무 일이 없었다 → PC 는 번호 복사 + 「휴대폰에서 문자 보내세요」 · 휴대폰은 문자 앱 · 휴대폰 번호가 아니면 꺼짐 + 「휴대폰 번호 아님」
- 배포 순서: SQL 129 → 함수 kakao-send 다시 배포(Verify JWT 끔 그대로) → 솔라피에 템플릿 6개 등록 · 코드 넣기 → push

### 5-159. 20261125a — 「📋 명단 받기」 반 명단 엑셀(.xlsx) · 받기 기록 (migration-128 · 함수 배포 없음)
- 버튼: 「오늘」 반 목록 위(🏫 현강 · 💻 온라인 탭 줄 — 반 고르기부터) · 현강 반 카드(그 반 골라 둠) · 과정 카드(과정의 반 모두) · 온라인 반 화면 제목 줄(⚙ 반 설정 옆)
- 창(`admin/roster.js`): 반 고르기(여러 개 · 찾기 · 🏫 현강 / 💻 온라인 / 📦 종강 · 보관 묶음 · 묶음마다 「모두 고르기」 · 반마다 재원 · 퇴원 수 · 퇴원생만 남은 반도) · 파일 모양(반마다 시트 하나 / 한 시트 + 「반」 열) · 넣을 열 · 퇴원생 포함
- 열: 반 · 이름(늘) · 학교 · 학년 · 학생 연락처 · 학부모 연락처(번호 1 · 2 「 / 」) · 등록일(수강 시작일 · 없으면 등록한 날) · 상태(재원 / 퇴원) + 퇴원일 · 앱 연결 여부(연결 · 공유 코드만 · 안 됨) — 기본: 반 · 이름 · 학교 · 학년 · 학생 연락처 · 학부모 연락처 · 상태 · 고른 열 · 모양은 이 기기에 기억
- 퇴원생 포함: 기본 끔 · 종강 · 보관한 반을 고르면 기본 켬(직접 바꾸면 그대로) · 퇴원 = 퇴원 표시 또는 퇴원일 지남(퇴원 예정 학생은 재원 + 퇴원일)
- 이름순(같은 이름은 학교순) · 한 시트면 고른 반 차례 → 이름순 · 파일 이름 「명단_목동반_반포반_20261125.xlsx」(반 5개 이상이면 「명단_목동반_반포반_외3개반_…」)
- 엑셀은 브라우저가 직접 만든다(글자 칸 · 번호 앞 0 그대로 · 첫 줄 굵게 · 고정 · 열 너비 · ZIP 은 finish-pdf.js 의 것 · 외부 라이브러리 · 서버 없음) · 파일은 직원 PC 에만
- migration-128: `roster_downloads`(누가 · 언제 · 반 · 열 · 퇴원생 포함 · 학생 수 · 파일 이름 — 학생 이름 · 번호는 남기지 않음 · 화면에서 직접 읽기 · 쓰기 막음) · `roster_log`(직원만 · 이름은 서버가 staff 에서) · `roster_log_list`(직원 화면 「🧾 받기 기록」 · 최근 100건) · `roster_app`(앱 연결 여부 · 직원만)
  기록이 남아야 파일을 만든다 — 128 전에는 「migration-128 SQL 을 먼저 실행해 주세요」
- 「반 없음」 학생은 고르는 목록에 없음 · 허브에 없는 칸 없음(요청한 열 모두 허브에 있음)
- 배포 순서: SQL 128 → push (함수 배포 없음)

### 5-158. 20261121a — 앱 숙제 · 활동 기록을 러닝노트 곳곳에: 「숙제 한 건」 카드 · 하루 활동 타임라인 (SQL 없음 · 함수 app-sync · app-report 다시 배포)
- 앱 기록 전수 목록 `.local/앱기록_전수목록.md`(표 · 칸 · 뜻 · 허브 상태 · 학생 · 학부모에게 보이는지) · 모자란 값은 Replit 요청서 1회차 ② ⑦ ⑧(스스로 칭찬 · 발전 · 퀴즈 답 · 피드백 시각 · 다시 제출 · 영상 본 시각) · 필기노트 연 시각은 앱에 칸이 없어 「보류」
- 받기(app-sync · app-report 같은 사본 `hwMore` · `lecMore`): 앱이 주는데 버리던 오답정리 · 지문 장악 점수(wa · tc) · 채점 끝(g) · 반려(rj · 사유 글은 안 받음) · 숙제마다 사람이 쓴 피드백과 시각(fb · fbAt · 500자) · 첨부 수(fc) · 앱 점수 칸 있음(sk)
  앱이 보내 주면 바로: sp(스스로 칭찬해 주고 싶은 점) · im(발전하고 싶은 점) · qa(영상 강의 퀴즈 답변) · re(다시 제출) · 강마다 va(영상 본 시각) · na(필기노트 연 시각)
  글은 최근 200일만 · AI 피드백(learningComment · aiFeedback) · AI 분석 · 반려 사유 · 제출 메시지 · 파일 이름은 받지 않음 · 저장본은 그 학생 링크(hub_app_record)로만
- 공통 `assets/hw-card.js` · `hw-card.css` — 「숙제 한 건」 카드(날짜 · DAY · 「장르 · 영역 · 제목」 / 정답 n/n · 풀이 · 오답정리 n점 · 지문 장악 n점(앱이 점수 칸을 보내는데 아직이면 「채점 전」) / 스스로 칭찬 · 발전 말풍선 · 퀴즈 답 · 사람 피드백 · 「다시 제출」 · 긴 글 3줄 + [더 보기])
  하루 활동 타임라인(영상 → 필기노트 → 숙제 제출(정시 · 늦게) + 점수 · 글 → 선생님 피드백 · 시간 순서 · 빠진 값은 그 줄만 숨김)
- 현강: 「이 수업 과제」 날짜 칸 → 표 아래로 타임라인 + 카드 · 오른쪽 요약 「오답정리 평균 · 지문 장악 평균」(AppWeek.compute wa · tc) · 수업 레포트 「📝 이 기간 숙제」(접어 두고 펼치기) · 과제 탭 날짜별 줄 끝 점수(오 · 장) · 펼치면 타임라인 + 카드
- 온라인: 홈 「오늘의 지문」 점수 줄 + 스스로 칭찬 · 발전 한 줄씩 · 완주 달력 날짜 → 타임라인 + 카드 · 지문 목록 날짜 → 줄 아래 펼침 · 줄 끝 점수 · 기록 탭 맨 위 「🗂️ n월 활동 한눈에」(숙제 제출 · 정시 · 영상 · 필기노트(앱이 보낼 때) · 피드백 · 스스로 쓴 칭찬/발전 · 평균 · 날짜별 작은 막대 · 숙제 카드 최신순)
- 스탯: 영역별 점수 아래 「오답정리 평균」 「지문 장악 평균」(그 기간 · S · A · B 같은 기준 · 없으면 숨김) · 우수 수행 카드에 스스로 칭찬 · 발전 · 퀴즈 답 · 이름 통일 「필기」 → 「지문 장악」
- 배포 순서: 함수 app-sync · app-report 다시 배포 → push (SQL 없음) · 다음 앱 기록 받기(1시간 · 밤)부터 점수 · 피드백이 채워짐(바로 보려면 코치룸 [다시 받기])

### 5-157. 20261120d — 러닝노트 온라인: 지문 목록 · 나의 성장 · 우수 수행 사진 · 선정 이유 (migration-126 · 함수 online-best 새로 · app-sync · app-report 다시 배포)
- **지문 목록**(완주 달력 탭 아래) — 반 달력에서 숙제가 열린 날을 DAY 순서대로 빠짐없이(오늘까지) · 하루 숙제가 여럿이면 같은 날짜 아래 줄을 나눠 모두(앱 강별 숙제 수 hwTotal 만큼) · 안 낸 날 「미제출」(회색) · 합류 전은 「합류 전」 한 줄
  · DAY 번호 = 앱 lectureDisplayNumber(반 안 강 번호 순서) — 예전에는 안 낸 날(앱 기록 줄 없음)에 강 번호 % 1000 을 DAY 로 써서, 강 번호에 빈 번호가 있으면 DAY 15 가 「DAY 16」으로 보여 15 가 빠진 것처럼 보였다
  · 제목 다듬기 OnlineRun.cleanTitle — 「[숙제인증]」 · 「11/20(금)」 같은 날짜 반복 · DAY 빼고 「독서 · 과학기술 · 지문 제목」 · 한 줄 말줄임 · 누르면 전체
  · 예전 기록이라 제목이 비면 「기록 다시 받는 중」 · 직원 화면(코치룸 미리보기)에만 [다시 받기](그 학생만 app-sync refresh)
  · 강 하나의 대표 숙제는 낸 것 중 가장 이른 것(예전: 안 낸 숙제의 빈 제출 시각이 먼저 잡힘)
- **나의 성장** — 지난 달 없는 영역 「이번 달 값 + 이번 달 첫 기록」 · 모두 첫 기록이면 「이번 달 기록」(화살표 없음) · 「72% → 83% ▲11」 오르면 초록 · 내리면 회색 ▼ · 평균 풀이 시간도 같은 규칙(오르내림 둘 다 회색) · 지난 달 영역 값이 빠진 학생은 직원 화면에만 「지난 달 기록 다시 받기 필요 [다시 받기]」
- **우수 수행** — 카드 날짜 = 지문 날짜(반 달력) · 제출일이 다르면 작게 「11/20 제출」 · 제목 다듬기 · 「오답정리 100점」 · 「필기 100점」
  · 사진: 함수 online-best 가 앱 `GET /api/hub/submission-file?submissionId=…&index=…`(x-hub-key · 5분 서명 주소)를 서버에서만 부름 · 직원 · 본인 학생 · 본인 학부모 링크만 · 숨긴 제출 · 사진 빼고 · 썸네일 → 크게
    앱 주소가 아직 없으면 자리표시(예전 미리보기가 있으면 그것) · 직원 화면에만 「앱 사진 연결 준비 중」 · 주소가 생기면 코드 수정 없이 보임
  · 선정 이유: 1순위 사람 피드백 「선생님 한마디」 · 없거나 한 줄 이하(40자 · 줄바꿈 없음)면 AI 초안(Claude · 카드 하나에 한 번 저장 · 오답정리 ① 틀린 이유 ② 정답 근거 ③ 비교해 깨달은 점 · 사진에 보이는 것만 · 흐리면 「사진이 흐려 확인이 어려움」 · 비교 · 과장 · 「꼭 · 반드시 · 무조건」 없음)
    코치룸 학생 카드 「우수 수행 관리」에서 직원이 고치고 [확인]해야 학생 · 학부모에게 · 확인 전 「선정 이유 준비 중」 · [다시 쓰기](사진 연결 뒤 사진 근거) · 크레딧 부족은 재시도 없이 「AI 크레딧 부족」(직원만)
- migration-126: online_best_notes · _best_of(지문 날짜 · 사진 순서 · reason) · hub_best_file(service_role만) · staff_best_file · staff_best_input · best_note_ai_save(service_role만) · best_note_set(직원)
- app-sync subsOf: 제출 id(sub) · 파일 순서(i) · 정답 수(k · n) · 주소 없이 index · type 만 와도 · pick: 숙제 id · 강 안 순서(io) (app-report pick 도 같게)
- Replit 요청서 최종본 `.local/replit_요청_통합.md`(1회차 사진 API · 반 정보 · 퀴즈 / 2회차 강의 항목 · 메시지 · 댓글 / 3회차 점검 문자)
- 배포 순서: SQL 126 → 함수 online-best 새로(Verify JWT 끄기) · app-sync · app-report 다시 → push

### 5-156. 20261120c — 「이번 달 평균 제출률」(날짜별 제출률 평균) · 날짜별 막대 (migration-125 · 함수 배포 없음)

- 반 카드 · 반 화면 제출률 = 숙제가 열린 날마다 (그날 낸 학생 ÷ 그날 반 학생)의 단순 평균 · 이번 달 1일 ~ 어제(오늘은 마감 뒤 내일 반영) · 마우스 안내 「매일 그날 낸 학생 비율을 이번 달 1일~어제까지 평균」.
  그날 반 학생 = 124 명단 규칙을 그날 기준으로(퇴원일이 그날 전이면 빼고 · 그 학생 반 달력에 그날 숙제가 있을 때만 — 합류 전 · 숙제 없는 날 빠짐) · 낸 날 = 앱 기록 정시 · 늦게.
- 서버: online_student_stats.day_marks(그 달 날마다 . o x -) · `_online_roster_all`(이번 달 중 이 반이었던 학생 · 퇴원일) · online_stats_sum 에 days(날짜 · 낸 학생 · 그날 반 학생) · avg.
- 반 화면 「날짜별 제출률」 막대(이번 달 날짜별 · 주말 · 숙제 없는 날 · 오늘 이후 비움 · 막대에 마우스 → 날짜 · n/n명 · % · 평균선). 학생별 「제출률」 열 · 「오늘 제출 n/n」은 그대로.

### 5-155. 20261120b — 온라인 탭 한 가지 길(반 목록 → 반 화면 · ⚙ 반 설정) · 학생 수 불일치 (migration-124 · 함수 배포 없음)

- 원인: 반 카드 「n명」은 코치룸 화면이 「원래 반이 이 반 · 퇴원일 안 지남」으로 셌고, 요약(오늘 제출 분모 · 오늘 미제출)은 서버가 「퇴원 표시만 빼고 · 반만 더한 학생 포함」으로 셌다 → 퇴원일이 지난 학생이 분모에 남고 두 숫자가 다른 명단.
  이제 `_online_roster(반)` 하나(퇴원 표시 · 퇴원일 지남 빼고 · 원래 반이거나 반만 더한 학생 · 같은 반 이름 겹침은 앱에 연결된 학생만) — 반 카드 · 반 화면 표 · 계산 모두. 데이터 확인용 `.local/check-count-1120.sql`(숫자만).
- 반 목록(첫 화면): 카드 한 줄 「💻 반 · n명 · 오늘 제출 n/n · 제출률 n% · 이틀 이상 미제출 n명」 + 앱 기록 받은 시각 · 카드 전체를 누르면 반 화면. 위쪽 「반 현황표 + 반 고르기」 상자 없앰.
- 반 화면: 큰 제목(붙어 있음) 「💻 반 · n명 · 제출률 n%」 [◀ 반 목록] [다른 반 ▾] [⚙ 반 설정] → 요약 줄(「오늘 기록 받는 중 n명」 따로) → 거르기 칩 → 버튼(다시 받기 · 엑셀 · 응원 문자 초안 · 오늘 제출물 보기 · 월말 정리 · 다시 읽기) → 학생 표(머리줄 붙어 있음) → 기호 설명 · 왕 뽑기 후보(켰을 때).
- ⚙ 반 설정 창: 이번 주 왕 뽑기 · 구간 환급 기준 저장 · 앱 클래스 연결 · 앱에서 확인 ↗ · 반 종류(현강/온라인 → 반 종류 창). 예전 반 카드 코드는 지우지 않음(cardHtmlOld). 현강 탭 그대로.

### 5-154. 20261120a — 반 현황표 구간 칸 정리: 「허」 · ◕ 완주 예정 · 「기본」 한 줄 (migration-123 · 함수 배포 없음)

- 「허」(허브 기준 다름)는 골든패스 · 사정 인정 때문에 결과가 실제로 달라질 때만. 예전에는 허브 구간(회차 3등분 · 다 내면 바로 완주 · 한 번 빠지면 놓침)과 앱 구간을 그대로 비교해
  판정 시점 차이 · 아직 시작 안 한 구간에도 붙었다. 이제 앱 구간과 같은 기간 · 같은 시점(구간이 끝나야 완주 확정)으로 「정시 + 골든패스 · 사정 인정」 % ≥ 기준(hpass)을 앱 판정(pass)과 비교 · 시작한 구간에서 다를 때만.
- 서버 `_online_calc`(123) = `OnlineRun.compute`: 구간마다 left(남은 숙제 · 오늘 아직 · 앞으로) · hx(오늘까지 골든패스 · 사정 인정 날) · pass · hpass. 123 전 요약 줄(hpass 없음)에는 「허」 안 붙임.
- 끝나기 전에 남은 숙제 없이 기준을 넘으면 ◐ 대신 「◕ 완주 예정」 · ● 완주는 구간이 끝난 뒤.
- 「기본」은 칸마다 붙이지 않고 표 맨 위 한 줄: 「구간은 기본값(그 달 1일~말일, 기준 n%)으로 계산 중 · 앱 반 정보가 오면 자동으로 바뀜」.
- 줄 아래 「허브 기준 n구간: 완주 (인정 n/n회 · 앱 기준 놓침)」은 「허」가 있을 때만(다시 읽어 「허」가 없어지면 같이 숨김).
- 학생 · 학부모 화면 · 학생 카드 · 월말 정리의 허브 기준 구간은 그대로.

### 5-153. 20261118d — 반 현황표 분모 · 「오늘」을 반 달력으로 · 기본 정렬 「제출 많은 순」 (migration-122 · 함수 배포 없음)

- 원인: 「숙제가 열린 날」을 반 달력이 아니라 학생마다 받아 온 앱 기록(날짜별 칸)에서 셌다 → 기록에서 빠진 날은 분모에서도 빠지고(14/14) · 오늘 칸이 없으면 평일인데 「—」.
- 반 달력(online-run.js compute = 서버 _online_calc 122): 그 달 평일 전부 + 주말은 같은 반 누구든 앱 기록에 숙제가 있는 날(online_class_extra) · 앱 반 정보가 다 있으면 그 기간 안만.
  학생마다 분모 = 그 달 1일 또는 앱 기록 첫날 중 늦은 날 ~ 오늘 · 기록이 빠진 날은 「안 냄」 · 연속 · 구간(기본 구간 포함) · 요약표 · 러닝노트 · 학생 카드 · 월말 정리 모두 같은 달력.
- 「오늘」: 열렸는데 안 냄 ✗ · 냄 ✓ · 오늘 앱 기록을 아직 못 받음 「확인 중」(회색) · 「—」는 반 달력에 오늘 숙제가 없을 때만.
- 정렬 기본 「제출 많은 순」(이번 달 제출률 → 연속 → 이름) · 「챙길 학생 먼저」 · 「이름순」은 선택지 · 고른 정렬은 이 기기에 기억(예전에 저장된 기본값은 새 기본으로).

### 5-152. 20261118c — 구간 기본값 · 연속 일수 고침 (migration-121 · 함수 배포 없음)

- 연속 원인: 앱이 「늦게 냄(late)」으로 준 날을 연속 계산이 끊김으로 셌다(이번 달 제출 14/16 인데 연속 0일).
  이제 끝에서부터 숙제 있는 날만 · 오늘 아직 안 냄(마감 전) · 앞으로 올 날은 건너뜀 · 낸 날(정시 · 늦게) +1 · 사정 인정은 끊지도 늘리지도 않음 · 안 낸 날에서 끊김 · 숙제 없는 날(주말 자율)은 세지 않음.
  `OnlineRun.streakOf`(러닝노트 · 학생 카드 · 월말 정리) = 서버 `_online_calc`(반 현황표 · 121). 러닝노트 글자 「연속 정시 인증」 → 「연속 인증」.
- 구간 기본값: 앱 반 정보가 없으면(「확인 전」 · 그 달 앱 반 없음) 온라인 반은 그 달 1일 ~ 말일(KST) · 앱 calculateSections 처럼 3등분(나머지는 3구간) · 회차 = 숙제 열린 날짜 ·
  구간마다 오늘까지 열린 숙제 중 정시 비율 ≥ 반 환급 기준(classes.refund_default · 반 카드 「구간 환급 기준 n% [저장]」 · 허브에만 · 기본 70).
  직원 화면에만 작은 「기본」(반 현황표 · 학생 카드 · 월말 정리 · 엑셀 「(기본)」) · 학생 · 학부모 화면은 표시 없이 같은 값 · 앱 반 정보가 오면 자동으로 앱 값. 앱이 「구간 반 아님」이라고 주면 그대로.

### 5-151. 20261118b — 온라인 학생 화면 판정 · 반 현황표 보강 · 🏅 우수 수행 탭 (migration-120 · 함수 app-sync 다시 배포)

- 원인: 코치룸 미리보기(preview.js)가 반 종류 함수(hub_class_mode)에 null 을 돌려 온라인 학생도 늘 현강 화면으로 보였다 → staff_hub_class_mode(120) · 120 전이면 코치룸 반 종류로.
  링크 · 미리보기 모두 `_class_mode(학생)` 한 곳. 현강 · 온라인 둘 다면 맨 위 [🏫 현강] [💻 온라인](기본 = 최근 활동 — 마지막 공개 레포트 주 vs 마지막 앱 제출일 · 고른 것은 이 기기에 기억).
- 온라인 탭: [홈][완주 달력][기록][🏅 우수 수행] · 수업 레포트 · 영상 · 필기 · 모의고사 · D-day 숨김(지우지 않음 · 예전 주소로 들어와도 홈).
- 우수 수행(online-best.js · hub_best): 우수 오답정리 · 우수 지문 장악(앱이 준 제출마다 점수 높은 3개 · 날짜 · 제목 · 점수 · 제출 사진 · 사람이 쓴 선생님 한마디) · 우수 질문(앱이 학생 메시지 · 댓글을 아직 안 보냄 → 「앱 연결 준비 중」 · 직원이 고른 것만 공개) ·
  이번 주 공부한 지문(월 ~ 일 · 제목 · DAY · 제출 · 영상 · 필기노트 링크는 앱 연결 준비 중). 코치룸 학생 카드 「🏅 우수 수행 관리」 — 항목 · 사진 [숨김](online_marks · 숨긴 사진은 풀이 흔적에서도 빠짐).
- 반 현황표: 「이 반 제출률 n% (제출 n / 숙제 n)」 · 제출률 열 · 열 제목 정렬(이름 · 제출률 · 연속 · 마지막 제출 ▲ ▼) · 앱 기록이 비면 「기록 없음」 + [다시 받기] · 학년 「1」 · 빈칸은 반 이름 학년 · 영문 이름은 학생 카드 「이름 확인 필요」 ·
  앱 반 정보가 없으면 1 · 2 · 3구간 한 칸 가운데 · 오늘 전원 ✗ 이고 오늘 기록을 아직 못 받았으면 「오늘 기록 받는 중」.
- app-sync: 제출마다(subs) DAY · 사람이 쓴 피드백(작성자 이름 있는 것 · 200자 · AI 피드백 안 받음).
- Replit 요청서 통합: `.local/replit_요청_통합.md`(반 정보 · 퀴즈 · 제출 사진 열람 주소 · 강의별 영상 · 필기노트 · 학생 메시지 · 댓글 · 영상 · 필기노트 점검 문자).

### 5-150. 20261118a — 온라인 반 화면 빠르게 · 📋 반 현황표 · 다시 받기 · 한국어 오류 (migration-119 · 함수 배포 없음)

- 원인: 「오늘」 💻 온라인 탭이 반마다 `online_run_class`(학생 전원의 앱 기록 통째 · 옛 기록 1년치까지)를 동시에 불러 브라우저에서 계산 → 49명 반에서 서버 8초 제한(statement timeout).
  가짜 6반 × 300명으로 재면 반 하나 응답 약 14MB · 온라인 탭 첫 화면 6.5초(전송 시간 빼고) → 지금 반 카드 한 줄 약 230B · 첫 화면 0.03초 · 반 현황표 0.05초(PGlite · 시험 perf1118).
- `online_student_stats`(119): 학생마다 한 줄 — 오늘 · 이번 달 제출 n/n · 연속 · 연속 미제출 · 1 · 2 · 3구간(앱 기준 · 허브 기준) · 구간 위험 · 마지막 제출 · 앱 기록 받은 시각 · 계산한 날.
  계산은 `_online_calc`(online-run.js · online-today.js 와 같은 규칙 · e2e151 이 가짜 220명 × 9날짜를 맞춰 봄).
  다시 계산: 앱 기록이 저장되면(app_records 트리거 — app-sync 그대로) · 사정 인정을 바꾸면(online_excuse 트리거) 그 학생만 · 자정(KST 00:01) pg_cron `online-stats-night` 전체 · 읽을 때 날짜 지난 줄은 60명까지 바로.
  직원만 읽기(RLS) · 러닝노트는 `hub_online_stats(링크)` 본인 것만(골든패스 · 사정 인정 · 허브 기준 · 기준 % 없음).
- 반 카드: 요약 한 줄만 먼저(`online_stats_sum`) — 「오늘 제출 n/n · 이틀 이상 미제출 n명 · 구간 위험 n명」 · 보이는 카드부터 · 동시에 2개 · 실패하면 그 카드만 「불러오지 못했어요 [다시 불러오기]」.
- 📋 반 현황표(예전 「챙길 학생」 자리 · 반을 고를 때 불러옴): 이름 | 오늘 | 이번 달 제출 | 연속 | 1구간 | 2구간 | 3구간 | 마지막 제출 · 맨 위 요약 · 거르기 칩 · 정렬(챙길 학생 먼저 · 이름순 · 제출 많은 순) ·
  체크 → 응원 문자 초안(복사만) · 엑셀(같은 열) · 학년 「중3 · 고1 · 고2 · 고3」 표시만 · 「허」 = 허브 기준과 다름(누르면 이유) · 390px 은 이름 · 오늘 · 이번 달 · 지금 구간 + 줄 펼치기.
  기록이 2시간 넘게 오래됐거나 없으면 「기록 늦음」 [다시 받기](app-sync refresh — 그 학생만 · 분당 28명 · 차례로 · 「받는 중… 약 n분」 · 한도면 기다렸다 이어서) · [이 반 전부 다시 받기] ·
  요약이 아직 없으면 「계산 중」 [지금 계산](`online_stats_calc`) · 앱 반 정보가 없으면 「앱 반 정보 없음 — Replit 요청 필요」(버튼 없음).
- 숨김(코드는 둠): 오늘 현황판 · 챙길 학생 목록(「이번 달 새로 합류」 · 거르기) · 반 카드 학생 목록 · 긴 구간 꼬리표 · 정답률. 월말 정리는 누를 때만(그대로).
- 오류 문구(`assets/err-ko.js`): DB · 네트워크 영어 원문 → 한국어(「불러오는 데 시간이 오래 걸려요. 잠시 후 다시 시도해 주세요」 …) · 코치룸 알림은 모두 거침 · 직원 화면 「자세히」 안에만 원문.
  러닝노트 온라인 화면은 실패하면 「잠시 후 다시 시도해 주세요 [다시 시도]」(앱에서 새로 받기는 직원 화면에만).
- 확인 SQL: `.local/check-slow-1118.sql`(이름 없이 반 번호 · 크기 · EXPLAIN ANALYZE).

### 5-149. 20261117c — 온라인 반 · 현강 나누기 (migration-118 · 함수 app-sync · app-report 다시 배포)
- 「오늘」 [🏫 현강 n] [💻 온라인 n] 탭(반 종류 classes.kind · 현강과 연결된 앱 반은 현강 · 마지막 탭 이 기기에 기억 · 기본 현강) · 찾기(반 · 학생 · 두 탭 모두 · 어느 탭인지) ·
  [+ 현강 반 만들기]는 현강 탭 · [📥 온라인 반 가져오기]는 온라인 탭
- 온라인에서 숨김(지우지 않음 · 반 종류를 현강으로 바꾸면 다시 보임): 반 카드 수업일 · 요일 · 레포트 칩 · 레포트 작성 · 전체 문자 · 출석 · 필기 알림 · 수업 시각 · 과제 현황 문자 · 모고 기록 받기 · 핀번호 /
  레포트 작성 · 공지 · 출석부 · 필기 · 문자 탭 반 고르기 / 학생 카드 「과제 8주」 / 러닝노트 이번 주 퀘스트 · 모의고사 탭(기록 없을 때)
  바꿈: 앱 클래스 줄 「(반 이름) 연결됨 · 앱에서 확인 ↗」 · 온라인 안내 「카카오톡 채널 jh국어연구소」 · 왕 뽑기 기본 끔 + [이번 주 왕 뽑기 켜기](월 ~ 일 · 일요일 밤 자동 · 확정은 직원) · 완주증 이달판 기본
- 💻 온라인 탭(online-today.js): 오늘 현황판 · 챙길 학생(이틀 연속 미제출 · 구간 아슬아슬 · 새로 합류 · 반 · 학년) · 응원 문자 초안(복사만) · 반 카드(앱 기록 받음 n분 전 · 구간 완주 n명 · 오늘 미제출) · 월말 정리(앱 · 허브 기준 · 골든패스 · 사정 인정 내역 · 엑셀)
- 러닝노트 온라인: 오늘의 지문(제목 · 장르 · 「오늘도 완주!」) · 구간 완주 배지 · 마라토니 · 마라부기 한마디 · 지문 목록 · 나의 성장(지난 달 → 이번 달 · 풀이 시간) · 학부모 요약 · 선생님 피드백 최근 2개(사람이 쓴 것만)
- app-sync · app-report: 앱 공유 리포트에 이미 있는 lectureDay · solvingTimeSeconds · teacherFeedback(작성자 있는 것 · 최근 2개 · 200자)을 저장(AI 피드백은 안 받음)

### 5-148. 20261117b — 온라인 구간을 앱 실제 코드 기준으로 (migration-117 고침 · 함수 app-sync 다시 배포)
- 앱(읽기만): shared/sections.ts calculateSections(총 일수 = 종료 - 시작 + 1 · 27일 이상 · has_sections 반만 · base = floor(총 일수/3) · 나머지는 3구간 · 회차 = lectures.order) ·
  server/storage.ts getSectionOnTimeStats(구간 안 열린 숙제 중 isLate=false 제출 % ≥ 기준(반 refund_threshold → 시스템 → 70)) · 영상은 페이지만 열어도 완료 · 퀴즈는 글만(채점 없음) · 골든패스 · 사정 인정 없음
- 허브에 있는 값: 강별 order · 열린 숙제 수(totalHomework) · 정시 수(onTimeHomework) · 영상 완료 수 · 과제 isLate · 제출 시각 · 날짜별 제출.
  없는 값: 반 시작 · 종료일 · has_sections · 환급 기준(앱 응답 classInfo 에 id · title · openType 만) · 퀴즈 답 제출 · 마감 시각 → .local/replit_구간요청.md
- 앱 기준(학생 · 학부모 · 직원) — 앱과 같은 계산 · 반 정보가 오기 전에는 「앱 기록 확인 전」 · 학생 화면은 기준 % · 금액 없이 「1구간 완주」(구간이 끝나야) · 영상 열어 봄 · 퀴즈 답 제출은 참고만
- 허브 기준(직원만) — 날짜별 인증 + 골든패스 + 사정 인정 · 학생 카드 · 반 표(앱 기준 · 허브 기준 나란히 · CSV) · 학생 · 학부모 화면에는 골든패스 · 사정 인정 없음(hub_online_excuse 지움)
- 주말 — 숙제(강 번호)가 걸린 날이면 회차 · app-sync — 앱이 classInfo(openDate · closeDate · hasSections · refundThreshold · sectionStats) · quizAnswered 를 보내면 data.classes · history.quiz 로 저장

### 5-147. 20261117a — 온라인 마라톤 구간 완주 · 과제 탭 「연결 안 됨」 고침 (migration-117 · 함수 배포 없음)
- [1] 과제 탭 — 예전에는 `_hub_payload` 의 `app.linked`(앱 공유 코드가 있나)만 보고 「과제 기록이 아직 연결되지 않았습니다」.
  온라인 반 가져오기 학생처럼 공유 코드 없이 앱 학생 번호로만 연결된 학생은 홈(저장해 둔 앱 기록)에는 보이는데 이 탭만 비었음 →
  저장해 둔 앱 기록(hub_app_record)부터 읽고 기록이 없을 때만 「연결 안 됨」 (현강 · 온라인 모두)
- 앱 기록에 있는 것 — 날짜별 제출(정시 · 지각 · 없음) · 강 번호(DAY) · 과제 제목 · 제출 시각 · 정답률 · 파트별 결과 · 강별 「완료 영상 수 / 전체」.
  날짜별 영상 시청률 · 퀴즈 제출 칸은 없다 → 영상 · 퀴즈는 판정에서 빼고 「영상·퀴즈 확인 전」 · 「구간 완주」 대신 「인증 완료」
  (calendar 에 video(%) · quiz(true/false) 가 생기면 세 조건 모두로 판정 · 지어내지 않음) · 소요시간도 앱 기록에 없어 뺌
- assets/online-run.js — 매월 1일 ~ 말일 · 평일이 일차(토 · 일 자율 · 앱 기록에 주말이 강 번호로 있으면 앱 기준) · 앱 기록이 있는 달은 앱 날짜가 일차(그 뒤 평일은 「아직 안 옴」) ·
  인정 = 정시 인증(늦은 인증은 인정 아님) · 3구간(나머지는 앞 구간부터) · 골든패스(그 달 첫 미제출 · 늦은 인증 자동 인정 · 날짜 표시) · 사정 인정(직원 체크 · 인정)
- 러닝노트(온라인 반만) — 홈 맨 위 「이번 달 완주 현황」(1 · 2 · 3구간 막대 · 오늘의 지문 · 연속 인증 · 골든패스) → 배지 → 프로필 · 탭 [홈][완주 달력][기록][영상·필기](레포트는 있을 때만 · 모의고사 숨김) ·
  완주 달력(색 · 아이콘 · 구간 경계 · 날짜 누르면 지문 제목 · DAY · 인증 시각 · 영상(앱 기준) · 지난 달 넘기기) · 기록(인증 일차 · 파트별 누적 정답률 · 오답정리 · 지문 장악 점수 · 날짜별 과제)
- 코치룸 — 온라인 반 학생 카드 「🏁 온라인 마라톤 구간 완주」(같은 계산 · 날짜마다 [사정 인정] 체크 · 직원만) · 반 관리 → 온라인 반 줄 [🏁 구간 완주 표](학생별 1 · 2 · 3구간 · 골든패스 · 사정 인정 · 📥 엑셀로 받기 CSV)
- migration-117 — online_excuse(직원만 RLS · 사유 글은 직원만) · hub_online_excuse(날짜만) · online_run_class(직원만) · 117 전이면 사정 인정 체크에 「SQL 117 먼저」 · 반 표에 같은 안내

### 5-146. 20261114g — 온라인 반 학생의 러닝노트 · 완주증 · 코치룸 학생 카드 (migration-112 · 함수 배포 없음)
1. SQL Editor → `supabase/migration-112-hub-class-mode.sql` → Run (107 · 110 다음 · 맨 끝 확인 표 모두 true) · 112 전이면 러닝노트는 예전 그대로
- 러닝노트 — 온라인 반만 듣는 학생(hub_class_mode · 모든 반이 온라인): 「모의고사」 탭 숨김 · 「레포트」 탭은 주간 레포트가 하나라도 있을 때만 · 남은 탭이 고르게 펼쳐짐 · 머리 D-day · 수업 일정 숨김 · 머리 반 줄 「온라인 · 앱 반 이름」
  홈 순서 프로필 → 내 배지 → 이번 주 퀘스트 → 🏁 완주증(새 카드 · 모음) → 학습 분석 → 능력치 (레포트 · 모의고사 줄 · D-day 없음) · 현강과 온라인을 둘 다 들으면 현강 기준(모든 탭 · 예전 홈)
- 완주증 반 이름 줄 — 현강 「목동반 · 토 18:30」(수업 요일 · 시작 시각) · 온라인 「온라인 · 고2 11월 마라톤」(앱 반 이름) · 코치룸(class_lines · 직원만) · 러닝노트 이달 완주증 같음
- 온라인 반 1년 완주증 — 학생마다 앱 학생 id 로 이어 붙인 기록(지금 기록 + 옛 기록 · 여러 앱 반)의 첫 기록 달 1일 ~ 마지막 기록 달 말일
- 코치룸 학생 카드 — 온라인 반이면 상담 · 모의고사 칸 대신 「🌐 온라인 반 학생 · 상담 · 모의고사 꺼짐」 한 줄
- 문자 · 알림톡 · 링크 발송은 그대로 꺼짐(온라인 반 send_on false · 보내는 코드 바꾸지 않음)
- 시험 e2e140 · 스크린샷 marathon-hub-tests/shots/1114g/me-(live|online|both)-(pc|m390).png (onshot1114.mjs)

### 5-145. 20261114f — 완주증 「🖨️ 인쇄 설정」 창 (SQL · 함수 배포 없음)
- [이 반 전체 인쇄] · [이 학생 인쇄](크게 보기 창 안도) → 바로 인쇄하지 않고 인쇄 설정 창 먼저(가운데 보통 창 · 공통 Layer.show) · 1년판 · 이달판 모두
- 빠른 선택 「🏅 상장처럼」(1쪽만 · 단면 · 두꺼운 상장 용지에 좋아요) · 「📘 기록까지 전부」(전체 쪽 · 양면)
- 인쇄 범위 전체 쪽 / 1쪽만 (완주증) / 2쪽부터 (레이스 기록 — 2쪽이 꺼진 반 · 이달판은 회색으로 막힘) · 인쇄 방식 양면(종이를 아껴요 · 학생마다 새 종이에서 시작) / 단면(양면이 안 되는 프린터 · 두꺼운 종이 · 액자용)
- 양면이면 고른 범위의 쪽 수가 홀수인 학생 뒤에 빈 쪽(완전 흰 종이) → 다음 학생은 늘 새 종이 앞면 · 맨 끝 학생 · 한 명만 인쇄면 빈 쪽 없음 · 쪽 수는 넘침 맞춘 뒤(2쪽이 넘치면 3쪽) 실제 쪽으로 셈
- 「1쪽만」을 고르면 방식이 단면으로 바뀌고 「1쪽만은 단면이 좋아요」(다시 양면 고를 수 있음) · 미리보기 처음 3장(종이 n 앞 / 뒤 — 「하윤서 1쪽」 「빈 쪽」 · 단면이면 앞만) · 요약 「학생 n명 · 총 n쪽 · 종이 n장」 · 「프린터 설정도 양면(단면)으로 맞춰 주세요」
- [인쇄하기] → 새 창 브라우저 인쇄 · 고른 범위 · 방식은 이 기기에 기억(mh.fin.print)
- 시험 e2e139(1 · 2 · 3쪽 학생이 섞인 반 — 전체 + 양면 첫 쪽 홀수 · 1쪽만 + 단면 학생 수 = 쪽 수 · 2쪽부터 + 양면 쪽 수 · 한 명은 빈 쪽 없음) · 휴대폰 mobile/test_finish1114 · 스크린샷 marathon-hub-tests/shots/1114a/coach-print-*.png

### 5-144. 20261114e — 완주증 하이라이트 기본값을 후보 전부 체크로 (SQL · 함수 배포 없음)
- 직원이 고르기 전에는 하이라이트 후보 전부(점수 높은 순) · 빼고 싶은 것만 끄면 됨 · 1쪽에는 앞의 6개 · 나머지는 2쪽 「더 빛난 기록」(넘치면 3쪽) · 러닝노트 이달 완주증도 같은 기본값
- 하이라이트 날짜를 「11/12」 대신 「11월 12일」로(분수처럼 보이지 않게)

### 5-143. 20261114d — 1년 완주증 2쪽 넘침 · 위아래 여백 · 기록 없는 영역 · 묶음 분류 · 능력치 칩 · 흐름선 ~ (SQL · 함수 배포 없음)
- 넘침 자동 맞춤(Finish.fit) — 그린 뒤 쪽마다 내용이 테두리 안쪽 여백 위에서 끝나는지 재고, 넘치면 1쪽은 캐릭터 · 간격을 줄이고 · 2쪽은 ① 능력치 칩을 더 작게 ② 그래도 넘치면 「더 빛난 기록」을 3쪽으로(같은 테두리 · 머리글 「… · 이어서」 · 칸을 키워 채움) · 인쇄 창 · 코치룸 크게 보기 모두
- 여백 — 모든 쪽 위아래 안쪽 여백 9mm 로 같게(머리글 위 = 마지막 칸 아래)
- 기록 없는 영역 — 완주증 능력치는 그 기간 과제 기록으로만 셈(앱 「영역별 정답률」 전체 값 안 씀 · 맞힌 수가 빈 것 · 문제 수 0 · 예전 버그 0점 빠짐) · 묶음 평균도 기록 있는 영역만 · 러닝노트 · 코치룸도 앱 영역별 정답률이 0 인데 과제 기록에 맞힌 것이 있으면 과제 기록 값
- 묶음 분류(러닝노트 · 코치룸 · 완주증) — 독서 = 인문 · 사회 · 과학기술 · 법학 · 경제 · 기술 … / 문학 = 현대시 · 고전시가 · 소설 · 산문 · 극 … / 선택과목 = 화작 · 언매 · 현대문법 · 문법 · 선택과목 … / 어디에도 안 맞는 것만 기타 · 「독서-법학」 「문학-현대산문」처럼 목록에 없는 세부도 이름 그대로
- 완주증 능력치 — 묶음마다 한 줄에 영역 칩(이름 · 숫자 · 등급) 4개(줄이면 5개) · 큰 카드는 러닝노트에서만
- 정답률 흐름 — 세로축은 자동 · 맨 아래 값이 0 이 아니면 축 아래 「~」
- 시험 e2e139(Playwright · 영역 4 · 8 · 13개 × 하이라이트 3 · 6 · 9개 PDF · 모든 쪽 테두리 안 · 위아래 여백 ±1mm · 3쪽 강제 · 칩 이름 안 잘림 · 화작 0 D 없음 · 묶음 분류) · 시안 `marathon-hub-tests/shots/1114d/`

### 5-142. 20261114c — 1년 완주증 다시 그리기(빈자리 없이 · 하이라이트 카드 · 2쪽 「나의 1년 레이스 기록」) · 크게 미리보기 · 옛 기록 받는 끝 고침 (migration-111 · 함수 app-sync 다시 배포)
1. SQL Editor → `supabase/migration-111-old-cut-fix.sql` → Run (110 다음 · 맨 끝 확인 표 모두 true · 「다시 받을 학생 수」는 숫자만)
2. Edge Functions → **app-sync** — index.ts 전체로 바꿔 Deploy (받는 끝 · 속도)
- 옛 기록 원인 — 옛 기록을 「수강 시작일 전」까지만 받아 1월 개강 학생(목동반 1/3 · 반포반 1/4)은 받을 기간이 1/1 ~ 1/2 뿐 → 바로 「다 받음」. 지금 기록(공유 코드)은 10월부터라 1 ~ 9월이 통째로 빔(하윤서 「함께 달린 시간 11주」 · 흐름 10 ~ 11월뿐) · 코치룸 「기록 받는 중」도 「다 받음」이라 안 떴음
- 고침 — app_old_due2 가 지금 기록의 첫 날(dfirst)도 주고 app-sync 는 그날 전까지 받음 · 111 이 「다 받음」인데 앞 달이 빈 학생을 다시 받는 중으로 · 요청 사이 1000 → 250ms · 낮에도 함수 시간의 70 → 80% 까지(분당 28회 한도 그대로 · 종강 반 먼저 그대로)
  코치룸 「기록 받는 중」 — 받은 끝(old.cut)이 지금 기록 첫 달보다 앞이면 「다 받음」이어도 받는 중 · 목록 위 「옛 기록 받은 달」(학생마다 n/11달 · 적은 학생부터 · 받는 중 빨강)
- 1쪽 「완주증」 — 머리글(제목 크게) → 이름 · 반 · 기간 → 캐릭터(지름 50 ~ 70mm · 예전 25mm) + 레벨 → 칭호 리본 → 하이라이트 카드(아이콘 · 큰 숫자 · 짧은 설명 · 1 ~ 3개 큰 카드 세로 · 4 ~ 6개 두 칸 · 7개부터 1쪽엔 앞 6개) → 선생님 한마디 → 결승선 · 서명 · 날짜
  위에서 아래로 고르게(space-between) · 하이라이트 개수 · 한마디 길이로 캐릭터 · 글자 크기를 맞춤 · 정답률 흐름선은 2쪽으로
- 2쪽 「나의 1년 레이스 기록」 — 같은 테두리 · 머리글 · 월간 메달 12칸(받은 달 금색) → 1년 정답률 흐름(크게 · 월 · 값 · 기록 없는 달 끊김) → 능력치 스탯 카드(묶음별 · 기록 없는 영역 없음) → 1쪽에 못 들어간 하이라이트 「더 빛난 기록」 · 남는 자리는 흐름 칸이 채움 · 3쪽은 하이라이트가 아주 많을 때만
  반마다 켜고 끄기(완주증 화면 「2쪽 …」 체크 · 이 기기에 기억 · 기본 켬)
- 하이라이트 3개 제한 없음(자동 추천은 3개 먼저 체크) · 썸네일을 누르면 A4 비율로 크게(공통 Layer · 여러 쪽 ◀ ▶ · 방향키 · 창 안 [이 학생 인쇄])
- 예전에 공개한 완주증(하이라이트가 글자만)도 카드로 보임 · 러닝노트 링크판은 1쪽
- 시험 e2e138 · 휴대폰 mobile/test_finish1114 · 시안 `marathon-hub-tests/shots/1114c/`(finshot1114c.mjs · 하이라이트 1 · 3 · 6 · 9개 · 한마디 없음 · 긴 한마디 PDF · 쪽마다 넘침 0)

### 5-141. 20261114b — 🏁 완주증 [5] 러닝노트 「완주증 모음」 · 사진 · 링크 공유 · [6] 자동 발송 없음 (SQL 110 · 함수 배포 없음)
- 러닝노트 홈 — 새 완주증이 나오면 내 배지 바로 아래 새 카드 「🏁 10월 완주증이 도착했어요 NEW」(1년판은 「1년을 끝까지 완주했어요」 · 한 번 보면 이 기기에서 사라짐) · 능력치 아래 「🏁 완주증 모음 n장」 한 줄
- 이달의 완주증 — 매달 1일부터 지난달 것이 저절로(그달 과제 기록이 조금이라도 있는 달만 · 최근 12달 · 러닝노트가 그 학생 기록으로 만듦) · 직원이 코치룸에서 고른 칭호 · 하이라이트 · 확정한 한마디가 있으면 그것
- 1년 완주증 — 직원이 한마디 [확정] + [러닝노트에 공개] 한 것만(공개할 때의 내용 그대로 · 한마디를 다시 고치면 내려가고 다시 확정 · 공개) · 링크판은 서명 칸 없이 「마라톤국어 대표 김종현」만
- 보기 — A4 한 장을 화면 폭에 맞춰 · 위쪽 탭으로 완주증 고르기 · 📸 사진으로 공유(1080 × 1527 PNG · 휴대폰 공유 창 · 안 되면 [사진 저장] + 「카톡에서 보내 주세요」 · 사진을 못 만드는 기기는 「화면을 캡처해 보내 주세요」) · 🔗 링크로 공유(기존 러닝노트 링크 공유 그대로)
- [6] 완주증은 문자 · 알림톡으로 자동 발송하지 않음 (보내는 코드 없음 · 나중에 켤 때 따로)
- 시험 e2e138(러닝노트 모음) · 시안 `marathon-hub-tests/shots/1114a/note-*.png`(finhub1114.mjs · 휴대폰 390 · PC)

### 5-140. 20261114a — 🏁 완주증 (1년 완주증 · 이달의 완주증 · 코치룸 인쇄) · 옛 기록 종강 반 먼저 (migration-110 · 함수 배포 없음)
1. SQL Editor → `supabase/migration-110-finish-cert.sql` → Run (106 ~ 109 다음 · 093(student_game) 이 있어야 함 · 맨 끝 확인 표 4줄 모두 true)
2. push → 코치룸 새로고침 → 더보기 「🏁 완주증」(직원 계정에만)
- 옛 기록 먼저 — app_old_due2: 종강일이 오늘 7일 전 ~ 21일 뒤인 반(목동반 · 반포반) 학생을 다른 학생보다 먼저 · 밤 1~6시에도(예전과 같음) · 분당 28회 그대로
- 개강일 · 종강일 — 목동반 2026-01-03 ~ 2026-11-14 · 반포반 2026-01-04 ~ 2026-11-15 (classes.first_lesson · end_on · 반 관리 → 수업 설정에서 바꿀 수 있음)
- 완주증 화면 — [1년 완주증 | 이달의 완주증] · 반 · 기간(개강일 ~ 종강일 · 이 화면에서만 바꿀 수 있음) / 달(기본 지난달)
  학생마다 작은 A4 미리보기 + 칭호 고르기 · 하이라이트 고르기(3개까지 · 모두 끄면 「함께 달렸어요」 한 줄) · 선생님 한마디
  1년판 한마디: [AI 초안](기존 text-polish draft · 이름 · 번호는 보내지 않음 · 키는 Secrets) → 고치고 [확정] 해야 인쇄 · 링크에 들어감 · 확정 전 빨간 「한마디 확인 필요」 · 한마디를 다시 고치면 확정이 풀림
  이달판 한마디: 기본 없음 · 넣고 [확정]하면 보임
  「확인 필요」(기록이 아주 적음 · 옛 기록을 다 못 받음 「기록 받는 중 n/11달」 = 1월 ~ 이번 달 중 기록이 있는 달 수)는 맨 위
  [이 반 전체 인쇄] · [이 학생 인쇄] — 새 창에 학생마다 A4 세로 한 장(쪽 나눔 · 넘치지 않게) → 인쇄 창(Ctrl+P) · 팝업이 막히면 안내 · 학생 정보는 화면에서만(파일로 남기지 않음)
- 완주증 내용(assets/finish.js · finish.css) — 제목(「완주증」 / 「10월 완주증」) · 이름 · 반 · 기간 · 고른 캐릭터 · 레벨 · 칭호 하나(꾸준함 「흔들림 없는 페이스메이커」 · 후반 상승 「막판 스퍼트 러너」 · 한 영역 강함 「○○ 마스터」 · 기록 적음 「끝까지 함께 달린 러너」 / 「이번 달도 함께 달린 러너」)
  하이라이트 3개(후보: 주간 배지 n주 연속 · 가장 성장한 영역 +n% · 주력 스킬 · 가장 꾸준했던 달(주) · 최고 정답률을 찍은 날 · 함께 달린 시간 n주 · 월간 · 주간 배지 수 · 연속 제출 최장 n일 · 기준에 못 미치면 후보에서 뺌 · 이달판은 기준을 낮춤)
  1년판에만 정답률 월별 흐름선(기록 없는 달은 끊김) · 아래 「마라톤국어 대표 김종현」 + 서명 칸 · 종강일 / 링크판은 서명 칸 없이 글자만
  흰 바탕 · 선 위주 · 마라톤국어 보라 · 금색 · 1년판 이중 테두리 + 모서리 장식 · 이달판 얇은 한 줄 테두리 · 마라토니 · 마라부기가 결승선(FINISH) 통과
  넣지 않음: 총 제출 과제 수 · 제출률 % · 분수 · 모의고사 점수 · 반 등수 · 다른 학생 비교 · 상담 · 전화번호 · 사진 · 문자 · 알림톡 자동 발송 없음
- 시험 e2e138 · 휴대폰 mobile/test_finish1114 · 시안 `marathon-hub-tests/shots/1114a/`(finish-year.pdf · finish-month.pdf · coach-*.png)

### 5-139. 20261113h — 「📥 온라인 반 가져오기」 「앱에서 받지 못했어요 (upstream)」 · 다시 시도 · 더보기 가로 넘침 (함수 app-sync 다시 배포)
- 원인(가장 유력) — 코치룸 화면이 서버 함수 app-sync 의 오류를 모두 「upstream」 한 단어로 덮었음. 배포된 app-sync 가 20261113b 전 버전이면
  action app_classes 를 모르는 요청으로 보고 400(input) → supabase-js 가 data 없이 error 를 주고 → 화면은 「upstream」. (앱 · Replit 쪽 문제가 아니어도 같은 글이 나옴)
- 고침 — admin/app-err.js(공통): 함수 응답 번호 · 이유를 살려 직원용 한 줄로 — 「서버 함수 app-sync 가 옛 버전이에요 (함수 응답 400)」 · 「… 찾지 못했어요 (함수 응답 404)」 · 「앱 응답 404 (/api/hub/classes)」 · 「앱 응답 401 · 키 확인」 · 「앱 응답 429 · 잠시 뒤 · n초 뒤」 · 「앱 시간 초과 25초」 · 「앱 응답 모양을 읽지 못했어요 · 받은 칸: …」(칸 이름만) · 키 값 · 학생 정보는 넣지 않음
  「다시 시도」 — 같은 창에서 바로 다시(반 목록 · 반 명단) · 429 면 앱이 준 Retry-After(없으면 60초)만큼 버튼이 막히고 숫자가 줄어듦 · 앱 연결 필요 목록 「지금 다시 찾기」 · 학생 카드 「앱 연결 → 다시 찾기」 실패에도 같은 버튼
- app-sync — 반 목록 · 명단: 실패하면 { reason, status, path, retry, sec, ver } · 404 · 405 · 501 은 「앱 업데이트 필요」 대신 상태 번호 그대로(JSON 이 아닌 화면(html)이 오면만 「앱 업데이트 필요」) · 모양 변형 받기(classes · items · results · list · rows · data · { data: { classes } } · id 숫자 / 글자 · title | name | className · openDate | open_date | startDate … · ended · studentCount | student_count … · userId | user_id | studentId … · phone | phone_number … · parentPhone | parent_phone …) · 끝난 반(ended)은 「종료」로 아래 · 반 목록 · 명단은 따로 분당 9회(앱 10회 제한) · 함수 Logs 에 「app-sync hub classes 404 http404 120ms」 한 줄(키 · 이름 없음) · 응답에 ver 20261113h
- 더보기 「📥 온라인 반 가져오기」 설명 「앱 반 명단으로 학생 가져오기」 · 더보기 메뉴 설명은 길면 아랫줄(가로 스크롤 없음) · 코치룸 모든 창(dialog) 가로 넘침 시험(PC 1280 · 휴대폰 390 · mobile/test_online1113)
- 함수 Logs 보는 법 — Supabase → Edge Functions → app-sync → Invocations: 코치룸에서 누른 시각의 POST 상태가 400 이면 옛 버전(다시 배포) · 401 로그인 · 403 운영진 아님 · 200 이면 Logs 탭에서 「app-sync hub classes」 줄의 상태 번호(404 · 401 · 429 · 0=네트워크/시간 초과)를 보면 됨

### 5-138. 20261113g — 러닝노트 홈 「🏅 내 배지」 위로 · 접힌 모양 · 「⚔️ 능력치」 스탯 창 (SQL · 함수 배포 없음)
- 홈 순서: 프로필 카드 → 🏅 내 배지 → 이번 주 퀘스트 → 📊 학습 분석 → ⚔️ 능력치 → 새 레포트 → 모의고사 → 수업 영상
- 내 배지(홈) — 접힌 모양: 「⭐ 주간 n · 🏅 월간 n · 최장 연속 n주」(📝 · 🔍 있으면) · 채움 n · 이번 주 진행 중 · 월간 메달 이번 달까지 12칸 한 줄(휴대폰 6칸 × 두 줄) · 주간 최근 8주 칸 · 「전체 보기 ▾」 → 지금의 1년치 전체 화면 · 펼침은 기기에 기억(localStorage mh.bdg.open · 못 쓰면 접힘)
- 능력치 — 맨 위 레이더(펼쳤을 때 · 축 3개 이상) 옆(휴대폰은 위)에 「종합 A · 86」(기록 있는 영역만 · 문제 수로 무게 · 문제 5개 미만이면 등급 없이 %) · 꼬리표 「주력 스킬: ○○ S」 · 「성장 포인트: ○○ B」
  영역은 막대 목록(20261204h · 예전 카드 격자) — 한 줄에 이름(안 자름) · 가로 막대(점수만큼 · 등급 색) · 숫자(줄바꿈 없음) · 등급 배지(글자 대비 4.5 이상) · ▲n / ▼n · 주력(금색) / 성장(초록) 꼬리표 · 칸 너비는 묶음 안 줄끼리 맞춤 · 화면에 들어올 때 막대가 왼쪽에서 차오름(동작 줄이기면 끔) · 정답 수가 적은 영역은 회색 막대 · % 만
  스탯 아래 「오답정리 평균 · 지문 장악 평균」 칸 이름은 .ab-avg (예전 .ab-sk 가 영역 줄과 겹쳐 배지 글자가 회색으로 덮였음)
  묶음 — 독서 / 문학 / 선택과목(화작 · 언매) / 기타(분류에 안 맞는 영역) · 묶음 제목 옆 묶음 평균 · 등급
  홈은 접힌 모양(종합 + 묶음 평균 · 기타 빼고) · 「전체 스탯 보기 ▾」 · 기기에 기억(mh.ab.open) · 코치룸 학생 카드는 처음부터 펼침 · [스탯 접기]
- 시험 e2e137 · 스크린샷 `marathon-hub-tests/shots/1113g/`(homeshot1113.mjs)

### 5-137. 20261113f — 「앱 반에서 학생 가져오기」를 더보기 맨 위 「📥 온라인 반 가져오기」로 (SQL · 함수 배포 없음)
- 예전 자리: 학생 탭 → 명단 위 [반 관리](직원 계정에만 보임) → 반 관리 창 맨 아래 [앱 반에서 학생 가져오기] — 찾기 어려움
- 지금: 위쪽 탭 [더보기] → 맨 위 「📥 온라인 반 가져오기」(직원 계정에만 · 반 관리 버튼과 같은 조건) → 앱 반 고르기 → 미리보기 → [가져오기] · 반 관리 창의 버튼은 뺌
- 반 종류(현강 / 온라인)는 그대로 학생 → 명단 → [반 관리] → 반 줄 [반 종류] (메뉴 설명 · 사용 설명서에 적음)

### 5-136. 20261113e — 학습 분석 🎯 정답률 그래프 정리 · 능력치 기록 없는 영역(0점 D · 성장 포인트) (migration-109 · 함수 배포 없음)
1. (먼저 보기) SQL Editor → `supabase/check-ability-zero-1113.sql`(읽기만 · 한 표) — 예전 버그로 남은 「맞힌 수 0」 과제 수 · 학생 수 · 영역(지금 기록 · 옛 기록 · 달별 옛 기록)
2. SQL Editor → `supabase/migration-109-parts-zero-strip.sql` → Run (108 다음 · 맨 끝 확인 표 3줄 모두 true) → 1 을 다시 돌리면 0건 · 「migration-109 실행됨 예」
- 정답률 그래프(러닝노트 · 코치룸 학습 분석) — 기본은 전체 정답률 선 하나 · 기간이 3개월(92일) 이하면 주 단위, 더 길면 달 단위 평균 · 기록 없는 주 · 달은 점 없이 선이 끊김
  영역 버튼은 기본으로 꺼짐 · 누르면 그 영역 선이 전체 선과 겹쳐 보임 · 동시에 2개까지(세 번째를 누르면 가장 먼저 켠 것이 꺼짐) · 켠 순서대로 두 색
  그래프 위 한 줄 두 개 「가장 오른 영역: ○○ +n%」 · 「요즘 주춤한 영역: ○○」(앞 기간 대비 · 앞 기간이 없는 「가진 기록 전체」는 이 기간 앞 절반 대비 · 양쪽 모두 과제 2개 · 문제 8개 이상인 영역만 · 없으면 숨김)
  그래프 아래 「영역 × 월」 칸 표 — 정답률이 높을수록 진한 노랑 · 기록 없는 칸은 회색 점선 빈칸 · 누르면 그 달 그 영역 정답률 · 문제 수(문제 수를 모르는 과제만 있으면 과제 수) · 휴대폰 13칸도 안 겹침 · 점 · 칸 누르면 고른 표시
- 기록 읽기(능력치 · 학습 분석 같이) — 영역 맞힌 수가 모두 0 이고 정답률도 0 보다 크지 않은데 과제 맞힌 수 0 · 문제 수 > 0 이 따로 없으면 「기록 없음」 · 맞힌 수가 빈 영역 · 문제 수 0 · 정답률 칸만 0 도 기록 없음 · 진짜로 풀고 다 틀린 것(맞힌 수 0 이 따로 옴)만 0
- 능력치 — 앱 「영역별 정답률」이 0 인 영역은 과제 기록에 그 영역을 실제로 푼 것이 있을 때만 · 성장 포인트 · 주력 스킬은 기록 있는 영역에서만 · 레이더는 축 3개 이상(3개 미만이면 막대 목록만) · 정답 수가 적은 영역은 등급 없이 %(그대로) · 이번 달 · 최근 4주 · 1년 · 코치룸 학생 카드 모두 같은 규칙
- migration-109 — 108 이 비우지 못한 것(맞힌 수 0 과제가 3개 미만이거나 바른 과제와 섞인 학생 · 지금 기록 · 달별 옛 기록)의 영역 정보(parts)만 뺌 · 과제 · 제출 · 지각 · 정답률 칸은 그대로(배지 셈 그대로)
- 시험 e2e136 · 스크린샷 `marathon-hub-tests/shots/1113e/`(anshot1113.mjs · PC 1280 · 휴대폰 390 · 1년치 학생 · 기록 적은 학생)

### 5-135. 20261113d — 능력치 「최근 4주」 모든 영역 0 · 옛 기록 달의 월간 배지 (migration-108 · 함수 app-sync · app-report 다시 배포)
1. SQL Editor → `supabase/migration-108-ability-parts-award-fill.sql` → Run (107 다음 · 맨 끝 확인 표 모두 true)
2. Edge Functions → **app-sync** · **app-report** — 각 `index.ts` 전체로 바꿔 Deploy
3. 30분쯤 뒤 확인 — `supabase/check-ability-parts-1113.sql`(읽기만 · 한 표) · 학생별 받는 경로(user / share · user 실패 이유) · 최근 4주 · 옛 기록 각각 영역 정보가 있는 과제 / 없는 과제 · 맞힌 수 0 인 과제(0점) · 정답률 0 / 비어 있음 · 앱이 보낸 영역 칸 이름 · 월간 채움 달(이름은 성 + 첫 글자)
- 원인 — 받기 함수가 과제 안 영역별 결과(categoryResults)의 맞힌 수를 Number() 로 읽어, 앱이 비워(null) 보내면 0 이 됨 → 「0개 맞힘」 영역 정보로 저장 → 능력치가 그 값을 과제 정답률보다 먼저 써서 모든 영역 0
  옛 기록(학생 기준 주소 · 맞힌 수가 옴)만 쓰는 「1년」은 나오고 10월 이후(공유 코드 · 맞힌 수가 빔)가 대부분인 「최근 4주」만 0 · 주간 레포트는 과제 정답률이라 정상 · 날짜(최근 4주 = 오늘 앞 27일 ~ 오늘)는 문제 없음
- 고침 — 맞힌 수 · 문제 수는 숫자(또는 숫자 글자)일 때만 · 칸 이름이 조금 달라도(correct · total …) · app-sync · app-report 같음
  영역 정보 채우기 — 학생 기준 주소로 받았는데 최근 4주 과제에 영역 정보가 없으면 공유 코드에서 · 공유 코드로 받았는데(학생 기준 주소 실패) 없으면 학생 기준 주소 1명 × 최근 4주로(요청 기록 「parts」 · 실패하면 그 차례에는 더 안 물음) · 같은 과제(제출 시각 + 제목)의 영역 · 맞힌 수 · 문제 수만 · 한 번에 6명
  영역 정보 유지 — 다음 받기에 영역 정보가 없어도 예전에 받은 같은 과제 것은 남김(app_sync_save · _parts_keep · 맞힌 수가 모두 0 인 것은 안 옮김)
  옛 기록 다시 받기 — 영역 정보 과제 3개 이상인데 맞힌 수가 모두 0 인 학생만 108 실행 때 옛 기록을 비우고 1월부터 다시(주간 배지 채움은 그대로)
  능력치 화면 — 한 반(강 번호 1000 단위) 안에서 점수 있는 과제가 3개 이상인데 모두 0 이면 「정답 정보 없음」으로 셈에서 뺌(진짜 0점은 다른 과제에 값이 있어 그대로) · 과제 하나 안에서 영역 맞힌 수가 모두 0 인데 정답률이 있으면 정답률 · 정답 수가 적은 영역은 등급 없이 % 만(그대로)
- 월간 배지 채움 — 기존 규칙 그대로(설정: 그달 제출률 90% 이상 · 과제 8개 이상 · 늦게 낸 것은 냄 · 면제 뺌 · 과제 수정값 · 토 · 일 안 셈)
  셈하는 달 — 끝난 달 중 수강 시작 전 달(옛 기록) · 코치룸이 그달을 아직 셈하지 않던 달(award_runs 없음) · 셈한 달(수강 중)은 예전처럼 원장이 보낸 달만 · 셈은 볼 때마다(_award_fill · 저장 · 발송 없음)
  「🏅 내 배지」 월간 칸에 받은 달과 똑같이 금색 · 「채움 n」 · 누르면 「채움 — 지난 기록으로 다시 셈 · 제출 n/n」(그달 화면은 원장이 보낸 달만) · 문자 · 알림톡 배지 수 · 월간 배지 발송 목록 · 반 카드 배지 수에는 안 셈

### 6. GitHub Pages
저장소 → **Settings → Pages** → Source **Deploy from a branch** → Branch `main` / `(root)` → Save.
1~2분 뒤 `https://marathonstudy.github.io/marathon-hub/admin/` 이 열린다.

---

## 매주 순서

코치룸 위쪽 탭은 **오늘 · 레포트 발송 · 문자 발송 · 학생 · 교재 · 더보기** 여섯 개다(번호 없음 · 휴대폰 폭 480px 이하는 화면 아래 아이콘 줄).
레포트 발송는 **작성 ── 공개 ── 발송** 세 단계가 맨 위 주차 띠를 함께 쓴다(작성에서 고른 주가 공개 · 발송에도 그대로).
학생 = 명단 · 필기 노트, 더보기 = 반 공지 · 시험 관리 · 설정 · 사용 설명서. 예전 주소(#tab=write · send · roster · photo · notice …)도 그대로 열린다.

1. **레포트 발송 → 1 작성** — 주차 · 반 공통(수업일 · 수업 내용 · 테스트 · 과제 · 수업 영상 · 자료 파일 · 코멘트) · 학생별 입력
2. **레포트 발송 → 2 공개** — 다 쓴 학생이 체크돼 있다 → [N명 공개]. 고친 뒤에는 다시 공개
3. **레포트 발송 → 3 발송** — 반 카드 [알림톡 n명 보내기] · [반 전체 문자], 학생 줄 ⋯ (내 폰으로 보내기 · 문구 · 카톡용 복사). 링크는 학생마다 매주 같다
4. **더보기 → 반 공지** — 반(여러 개 가능) · 주차 고르고 내용 → [공지 올리기] (영상 · 자료 파일은 레포트 발송 → 1 작성 반 공통에서)

## 여러 기기에서 같이 쓰기

노트북·패드·휴대폰에서 조교 여러 명이 동시에 들어와도 서로 덮어쓰거나 지우지 않는다.

- **고친 줄(항목)만 저장한다.** 화면 목록 전체를 서버에 덮어쓰지 않고, 화면에 없다는 이유로 서버 줄을 지우지 않는다.
  지우기는 그 줄의 [삭제] 버튼을 눌렀을 때 그 줄 하나만.
- **늘 서버가 기준이다.** 탭을 열 때, 브라우저 창으로 돌아올 때 서버에서 다시 받는다.
  출결·과제 체크·지급 체크·납부처럼 한 칸씩 누르는 기록은 누르는 순간 그 칸만 저장되고,
  다른 기기에서 누른 칸은 새로고침 없이 보인다(실시간 반영, 안 되면 30초마다).
- **같은 칸을 두 사람이 동시에 고치면** 늦게 저장한 쪽에 *"다른 분이 먼저 수정했습니다. 새로 불러올까요?"* 창이 뜬다.
  [새로 불러오기] = 다른 분 내용 보기 · [내 내용으로 덮어쓰기] · [나중에].
  한 학생이라도 출결과 코멘트처럼 서로 다른 칸이면 둘 다 그대로 저장된다.
- 브라우저에는 로그인과 화면 설정만 남는다. 학생·작성·교재 자료는 브라우저에 저장하지 않는다.
  예외 하나 — 레포트 발송 → 1 작성에서 **아직 서버에 저장되지 않은 칸**만 이 기기에 잠깐 보관했다가(인터넷이 끊겼을 때 · 화면이 멈췄을 때 복구용),
  저장되면 바로 지운다. **로그아웃하면 지운다.** 같이 쓰는 컴퓨터에서는 꼭 로그아웃한다.

### 레포트 발송 → 1 작성 글 지키기 (유실 방지)
- **자동 저장**: 입력을 멈추고 1.2초 뒤 · 칸을 벗어날 때 · 다른 화면으로 가거나 탭을 숨길 때. 코멘트 창도 [저장]을 안 눌러도 저장된다
  ([취소]는 연 때 글로 되돌린다 · Esc 로 닫으면 쓴 글을 지킨다). 칸 옆에 「저장 중 · 저장됨 · 저장 실패」가 작게 보인다.
  저장에 실패하면(인터넷 끊김) 10초마다 다시 보낸다.
- **덮어쓰지 않는다**: 지금 커서가 있거나 아직 저장 안 된 칸은 실시간 반영 · 다시 불러오기가 바꾸지 않는다.
  늦게 도착한 옛 알림(내 저장의 옛 알림 포함)은 줄의 수정 시각을 보고 버린다.
  다른 사람이 같은 칸을 바꾸면 「다른 사람이 이 칸을 수정했습니다 [그 내용 보기]」 → [그 내용으로 바꾸기] / [내 내용 유지].
  어느 쪽이든 바뀌는 쪽 글은 [이전 내용]에 남는다.
- **실행 취소(Ctrl+Z)**: 코드가 칸 값을 바꿀 때는 칸을 새로 만든다(코멘트 창은 열 때마다 새 칸). 그래서 Ctrl+Z 는 그 칸에서 직접 친 것만 되돌린다.
- **임시 보관 · 복구**: 저장 전 내용은 이 기기에 잠깐 보관한다. 화면이 멈췄다 다시 열면 「저장 안 된 내용이 있습니다 [복구]」.
- **이전 내용 보기**(반 공통 코멘트 · 수업 내용 · 코멘트 창): 글이 한 번에 절반 넘게 줄면 줄기 전 글, 같은 칸을 10분 넘게 고치면 10분마다 이전 글이
  서버에 남는다(칸마다 최근 30개 · 직원만 · 아무도 못 지움). 골라서 [되살리기].
- 백업 되살리기·엑셀 넣기는 더하거나 고치기만 하고, 파일에 없는 학생을 지우지 않는다.

## 상담 카드 · 상담·관찰 기록

- 명단에서 **학생 이름**을 누르면 열린다. 확인 필요 기록(맨 위) → 기본 정보 → 내신 → 모의고사 → 기록 타임라인.
- 이름·학교·학년은 명단과 같은 값이다(여기서 고치면 명단도 바뀐다). 수강 시작일·특이사항은 카드에만.
- 성적 칸은 비워 둬도 된다. 원점수는 숫자, 등급은 1~9. 칸에서 나오면 그 칸만 저장된다. 최신 학년이 위.
- 기록은 쌓기만 한다. 고치면 "수정됨(누가·언제)", **삭제는 선생님(teacher) 계정만 — 지우지 않고 숨김**(삭제됨·누가·언제).
  선생님 계정은 [숨긴 기록·성적 보기]에서 되살릴 수 있다.
- "다음 상담 때 확인"으로 남긴 기록은 카드 맨 위에 고정되고, 명단에 **확인 N** 배지가 붙는다. [확인 완료]를 누르면 내려간다.
- 레포트 발송 → 1 작성의 학생 줄 [상담 기록 ▾]을 펼치면 그 학생의 확인 필요 기록과 최근 기록 5개 · [기록 추가] · [상담 카드 열기].
- **민감 정보** — staff 만 읽고 쓴다. 학부모 개인 페이지 · 반 공지 · 레포트 · 백업 파일 어디에도 들어가지 않는다.
- 엑셀 넣기에 **수강시작일** 열(선택)을 쓸 수 있다.

## 주요 시험 D-day

- 코치룸 맨 위 띠 → **[시험 관리]**: 시험 이름·날짜·메모, 전체 기본(가장 가까운 시험 자동 / 특정 시험 고정), 반별 시험.
- 개인 페이지에는 "OO 학생 · ○○까지 D-00", 반 공지 페이지에는 "○○까지 D-00" (그 반 기준).
- 한국 시간 자정마다 하루씩 줄어든다. 당일은 "○○ 당일입니다. 모두 화이팅!". 고정한 시험이 지나면 다음 시험으로 넘어가고,
  다가오는 시험이 하나도 없으면 D-day 줄을 숨긴다.

## 조교 로그인 · 운영진 (20261031u · migration-047)

- 조교: 코치룸 주소 → **이름 · 번호 8자리(010 뺀)** → **[들어가기]**. 가입 버튼 · 승인 · 가입 코드 · 미리 등록은 없다.
  처음 보는 번호면 그 이름으로 바로 조교 등록 · 이미 있는 번호면 이름이 맞을 때만(띄어쓰기 · 대소문자 무시) · 다르면 「이름이나 번호가 맞지 않습니다」.
  같은 번호 15분에 5번 · 전체 10분에 50번 틀리면 잠깐 막힌다. 새 등록은 전체 한 시간에 20명까지.
- 번호는 DB 에 그대로 남지 않는다 — DB 에만 있는 비밀 값과 섞은 해시 + 뒤 4자리만. 로그인은 Edge Function staff-login 이 한다
  (Supabase 가 함수에 기본으로 주는 SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY 를 그 함수 안에서만 · 화면 · 저장소에는 없음).
- 원장(내 계정): 로그인 화면 아래 **[다른 방법으로 로그인]** → 이메일 · 비밀번호. 비밀번호 찾기도 그 안.
- 더보기 → **운영진**: 이름 · 번호 뒤 4자리 · 처음 들어온 날 · 마지막 접속. **[사용 중지]/[다시 사용]** 은 원장(teacher) 계정 화면에만 · 서버도 원장만 받는다.
  사용 중지하면 바로 아무것도 못 보고(열려 있던 화면도 곧 로그아웃), 쓴 기록은 그대로다.
- 예전 이메일 가입(팀 가입 코드)은 닫았다 — 047 이 남아 있던 코드를 지운다. 이미 이메일로 등록된 사람은 그대로 「다른 방법으로 로그인」으로 들어온다.

## 오늘 (코치룸 첫 화면 「오늘」)

- 머리 「오늘 · 10/23(금)」 · 제목 옆 ⓘ 를 누르면 급함 · 살펴보기 기준 줄 (20261029e).
- 맨 위 「오늘 할 일」(예전 숫자 카드 5개 대신): 반마다 주기 순서로 — 지난 수업일 레포트 「작성·공개·발송 보낸/전체 [작성하기]」(수업일부터, +2일[설정]부터 급함) ·
  오늘 수업 「복습테스트 진행 중 n/전체 [제출 현황]」 · 마감 지난 「복습테스트 미제출 n명 [확인하기]」 · 「확인 필요 상담 n건 [보기]」 · 「교재비 미납 n명 [교재]」(금액 없음).
  없으면 「지금 처리할 일이 없습니다 ✓」.
- 반 카드 줄: 「지난 레포트 공개 n/전체 · 발송 n/전체」 · 「복습테스트 n/전체 · 필기 n/전체 · 앱 과제 평균 n/7일」 · 「급함 n · 살펴보기 n」.
- 챙겨야 할 학생: 최근 4주 결석(보강 포함) 2회 이상 · 앱 과제 제출 50% 미만(지난 수업 전 일주일) · 필기 2주 연속 없음 · 확인 필요 상담. 탭 이름 옆 숫자가 이 인원.
- 레포트 발송 탭 옆 빨간 숫자(20261029f): 수업일 +n일([설정] 레포트 미발송 급함 날짜 · 기본 2)이 지나도 안 보낸 학생 수 — 「오늘」 급함과 같은 기준, 0 이면 숨김.
  마우스를 올리면 반별 「반포반 10/20 레포트 미발송 3명」. 레포트 발송 안 「작성 · 공개 · 발송 n/전체」는 고른 반 기준 그대로.
- 앱 과제(20261028b): app-report 의 앱 전체 누적(stats.submissionRate)은 쓰지 않는다. 날짜별 기록(calendar)을 러닝노트 「이번 주 과제·강의」 표와 같은
  `AppWeek.compute` 로 그 반 지난 수업일 D 전 일주일(D-7 ~ D-1 · 오늘이 수업일이면 오늘 기준)만 센다 (20261029h — 레포트 앱 과제 요약과 같은 기간).
  꼬리표 「앱 과제 3/6일」(제출일 / 과제 있던 날) · 누르면 「10/15~10/21 · 정시 2일 · 늦게 1일 · 미제출 3일」. 과제 있던 날이 없거나 수업 요일을 안 정한 반은 꼬리표 없음.
- 반별 카드(학원 → 반): 출결 · 작성/공개/발송 · 앱 과제 평균(실패 수) · 필기 · 미납 · 재고 부족 · 확인 필요. 누르면 학생 목록, 이름을 누르면 상담 카드.
- [설정](teacher 만 바꿈): 조교에게 교재비 금액 보이기(기본 보임 · 이 화면에만 적용), 결석 기준(몇 주 · 몇 회).
- 계산은 서버 함수 coach_today() 한 번. 반 카드는 공개 · 발송 수만 센다 (20261030a — 작성 완료 판정 없음). 앱 과제는 화면이 뜬 뒤 차례로 불러온다.
- `migration-007-dashboard.sql` 은 002 ~ 006 다음에 실행한다.

## 필기 노트 (러닝노트 「필기 노트」 · 코치룸 학생 → 필기 노트)

- 학생이 러닝노트 「필기 노트」 탭에서 카메라로 찍거나 앨범에서 여러 장 올린다. 수업 날짜는 기본 오늘, 지난 날짜도 고를 수 있다.
- 올리기 전에 휴대폰에서 긴 변 1600px · JPEG · 장당 0.3MB 안팎으로 줄인다. 서버는 JPEG · 600KB · 하루 10장(올린 날 기준)만 받는다.
- 학부모: 러닝노트 첫 화면 맨 위와 「내 레포트」 아래에 그 주 필기가 "○월 ○일 수업 필기입니다" 로 보인다.
- 학생은 자기 사진을 언제든 지울 수 있다(파일까지). 코치룸 학생 → 필기 노트에서 staff 는 숨기기, teacher 만 완전 삭제.
- 사진 보관함은 비공개다. 사진 주소는 10분만 유효한 서명 주소이고, 퇴원 학생은 올리기·보기 모두 막힌다.
- 코치룸 학생 → 필기 노트 위쪽에 저장 공간 사용량(무료 1GB 기준)이 보인다. 80% 를 넘으면 막대가 주황색이 된다.

## 수업일 · 수업 영상 · 자료 파일 (레포트 발송 → 1 작성 → 반 공통)

**수업일**
- 반마다 한 번 **[수업 요일 정하기]** — 기준 요일(레포트에 적히는 수업일) · 추가 요일(주 2회 반만) · 첫 수업일.
- 작성 주차(시작일 ~ 시작일+6일) 안에서 기준 요일인 날이 그 반의 수업일이다.
  과제 기간은 지난 수업일 ~ 이번 수업일 하루 전. 예) 10/15(목) 수업 → 과제 기간 10/8 ~ 10/14.
- 시작일만 고르면 종료일은 시작일+6일로 채워진다 (손으로 바꿀 수 있고, 그 주차만 바뀐다).
- 휴강 · 보강은 **[이 주만 바꾸기]** — 그 주 그 반만 다른 날 / 휴강 + 메모. 다음 주부터는 원래 요일로 계산한다.
- 레포트 머리와 러닝노트 · 반 공지에 "수업일 10/15(목) · 과제 기간 10/8~10/14" 로 보인다.
  **이미 공개한 레포트는 바뀌지 않는다** — 수업 요일을 정한 뒤 공개(다시 공개)한 레포트에만 들어간다. 첫 수업일 앞 주차는 예전처럼 기간만.

**수업 영상** (유튜브 링크만)
- [+ 영상 추가] → 1차시 / 2차시 / 보강 · 제목(비우면 "1차시 영상") · 링크. 링크 칸에서 나오면 바로 저장된다.
- 보강은 [반 전체] 버튼을 눌러 학생을 고르면 그 학생 개인 링크에만 보인다(반 공용 링크에는 안 나간다).
- 러닝노트 · 반 공지 맨 위 「○/○ 수업 영상 · 자료」 카드에 썸네일 버튼으로 나가고, 누르면 유튜브가 열린다.

**배부 자료 · 과제 파일**
- 끌어다 놓기(또는 눌러서 고르기)로 여러 개를 한 번에. PDF · HWP · HWPX · DOC · DOCX · PPT · PPTX · XLSX · JPG · PNG, 하나당 20MB까지.
- 파일명에 "필수과제"(또는 "필수 과제")가 있으면 **필수 과제**, "선택과제"(또는 "선택 과제")가 있으면 **선택 과제**, 아니면 **배부 자료**.
  보이는 이름은 파일명에서 확장자만 뺀 것. 올린 직후 분류 결과가 나오고, 틀린 것은 바로 고르는 칸으로 바꾼다(이름도 고칠 수 있다).
- 러닝노트 · 반 공지에 「배부 자료 / 필수 과제 / 선택 과제」로 나뉘어 보이고, 누르면 내려받는다.
- 파일은 비공개 보관함(`class-files`)에만 있다. 학부모가 누르면 Edge Function `class-file` 이 링크 코드와 파일의 반을 확인하고
  **2분짜리** 주소를 만들어 준다. 다른 반 링크 · 퇴원생 링크로는 받을 수 없고, 공개 주소는 만들지 않는다.
- 지우기: 올린 사람은 **하루 안에 자기 파일만**, 선생님은 언제든. 선생님은 **[지난 파일 정리]**로 고른 날짜 앞 주차 파일을 반별로 한꺼번에 지운다.
  지울 때마다 누가 · 무엇을 지웠는지 기록이 남는다(선생님만 보고, 아무도 못 지운다). 레포트 · 학생 기록은 지우지 않는다.
- 반 이름을 바꾸면(반 관리) 수업일 · 영상 · 파일도 따라간다. 영상 · 파일이 있는 반은 완전 삭제가 막힌다(보관만).

**저장 공간 (Supabase 무료 기준 — 대시보드 → Usage 에서 실제 값을 꼭 확인)**
- 무료: 저장 1GB(필기 사진과 함께 씀) · 내려받기 전송량 월 5GB 정도. 이 사이트는 파일 하나를 20MB로 막아 두었다.
- 반 6개 · 20주 기준 — 글자 PDF 위주(반마다 주 3MB)면 약 360MB, 스캔 PDF(주 10MB)면 약 1.2GB(넘침).
  필기 사진도 학기에 0.7GB 안팎 쌓이므로 둘을 합치면 1GB가 빠듯하다.
- 반 공통 「배부 자료 · 과제 파일」 위에 사용량 막대가 있다. 80% 를 넘으면 주황색 + 경고 → 선생님이 [지난 파일 정리].
  그래도 모자라면 Pro 요금제(월 25달러 · 저장 100GB)로 올린다.

**AI 수업 요약 (자막 → "1차시: … / 2차시: …")**
- 수업 영상 칸 옆 **[자막으로 AI 요약]** → 자막 파일(.srt · .vtt · .txt)을 끌어다 놓거나 스크립트를 붙여 넣는다.
  기본은 **영상 하나(1 · 2차시 함께)** — 한 영상을 차시 수(기본 2)만큼 나눠 요약한다. 차시마다 영상이 따로면 「차시마다 영상 따로」.
- 자막 파일 받는 법(유튜브 스튜디오 → 자막 → 그 영상 → 한국어(자동) ⋮ → 다운로드 → .srt)은 그 창 안 안내에 있다.
  조교 계정으로 받으려면 선생님이 스튜디오 **설정 → 권한**에서 조교를 초대해 둔다.
- 서버(Edge Function `lesson-summary`)가 Claude(Sonnet 5.5)로 요약해 **초안**을 만든다. 초안은 학부모에게 안 보인다.
  직원(조교 포함)이 읽고 고친 뒤 **[확정]** → 러닝노트 · 반 공지 「이번 주 수업」에 보이고, 「수업 내용」 칸에 들어가 레포트를 공개할 때 함께 나간다.
  누가 · 언제 확정했는지 남는다. 「수업 내용」 칸에 다른 글이 있으면 바꾸기 전에 묻는다.
- 자막 원문은 저장하지 않는다(요약에 쓸 때만 Anthropic 으로 보낸다). 저장되는 것은 요약 · 글자 수 · 토큰 수 · 대략 비용뿐.
- **비용 · 상한**: 3시간 수업 자막(약 6만 자) 한 번에 대략 0.1~0.15달러(150~200원, Sonnet 5.5 · 입력 100만 토큰 2달러 · 출력 10달러). 한 달 상한 기본 80회(실패는 안 셈)를 다 써도 대략 8~12달러 —
  선생님이 [상한 바꾸기]로 바꾼다. 이번 달 횟수와 대략 비용이 「AI 수업 요약」 옆에 보인다.
  Anthropic 쪽에도 충전액 · 월 한도(Spend limit)를 걸어 두어 이중으로 막는다.
- 유튜브 자막 자동 가져오기는 시험해 보니 Supabase 서버에서 유튜브가 "로봇 확인"으로 막아서 지금은 쓰지 않는다
  (나중에 선생님 채널 공식 연결 — YouTube Data API — 로 따로 붙일 수 있다).
- 자동 자막은 작품명 · 용어를 틀리게 받아 적을 때가 많다(예: "국어 강사" → "구어왕사"). AI 가 확실하지 않은 것은 「AI 확인 메모」에 적는다. 확정 전에 꼭 읽는다.

**복습테스트 학생 직접 기록**
- 수업 시작 때 복습테스트 → 학생이 자기 채점 → 그 자리에서 휴대폰으로 러닝노트(개인 링크)에 기록 → 조교는 확인만.
- **시험 등록**: 반의 기준 수업일마다 「복습테스트 n회」가 저절로 생긴다. 회차는 첫 수업일부터, 휴강 · [이번 주 없음]은 건너뛴다.
  반 기본 문항 수는 **[반 관리] → 복습 문항**(처음 20, 선생님만), 그 주만 바꾸기 · 끄기는 레포트 발송 → 1 작성 → 반 공통 → 복습테스트.
- **학생 입력(러닝노트)**: 수업일 당일 0시부터 맨 위에 「오늘 복습테스트 기록하기」. 틀린 번호만 누르면 "17 / 20 · 85점"이 바로 나오고,
  **시험지 사진이 있어야** 제출된다(휴대폰에서 긴 변 1280px · 0.15MB 안팎으로 줄여 비공개 보관함에). 마감은 수업일 **밤 12시**(한국 시간).
  마감 전 · 조교 확인 전에는 고칠 수 있고, 확인되면 잠긴다.
- **개인 링크는 학부모도 같이 본다** — 누가 입력했는지는 알 수 없어 「학생 입력」으로만 표시한다. 확인 전 입력(틀린 번호 · 점수 · 사진)도
  그 학생 링크에서 「확인 전」으로 보이고, **그래프 · 레포트에는 확인된 점수만** 쓴다. 반 공용 링크에는 아무것도 안 나간다.
- **지금 제출 현황**(레포트 발송 → 1 작성 → 반 공통 → 복습테스트): 교실 화면용. 이름 칸이 제출하면 실시간으로 초록색, **점수는 아예 불러오지 않는다**. [전체 화면] · Esc 로 닫기.
- **조교 확인**: 표에서 사진을 보고 [확인], 틀린 번호를 고치려면 [고치기](저장하면 확인까지). 휴대폰이 없는 학생은 [대신 입력](사진 선택 · 「조교 입력」).
  누가 · 언제 확인 · 고쳤는지(고치기 전 값 포함) 서버에 남고 아무도 지울 수 없다.
- 마감까지 안 낸 학생은 「오늘」 챙겨야 할 학생에 「복습테스트 n회 미제출」(지난 7일).
- **레포트**: 확인된 점수가 그 주 레포트 리뷰테스트에 「복습테스트 n회 · 17 / 20 · 85점 · 선생님 확인」으로 들어간다(공개할 때 — 이미 공개한 레포트는 그대로).
  러닝노트 「내 레포트」 위에 회차별 점수 그래프(확인된 것만). 반 단위 **자주 틀린 번호**(최근 4회)는 코치룸에서만.
- **저장 공간**: 시험지 사진 학기 약 180MB(60명 × 20주 × 0.15MB). 선생님은 [지난 시험지 사진 정리]로 사진만 지울 수 있다(점수는 남는다).
- **홈 화면에 추가**: 러닝노트 첫 화면 아래 안내(갤럭시 삼성 인터넷 · 크롬, 아이폰 Safari). 카톡 안에서는 안 되므로 「다른 브라우저로 열기」 먼저.
  아이콘은 로고이고, 개인 링크 주소가 그대로 담긴다(주소를 바꾸는 manifest 는 일부러 넣지 않았다).

**뒤로가기 · 새로고침**
- 코치룸: 탭 · 레포트 발송 → 1 작성의 반 · 주차를 바꿀 때마다 기록이 남는다(주소 `#tab=write&cls=…&week=…`). 창(학생 정보 · 코멘트 · 확인 창 · 미리보기 · 지금 제출 현황)이 열려 있으면 뒤로가기 = 창 닫기
  (코멘트 창은 쓴 글을 지키고 닫는다). 더 돌아갈 곳이 없을 때만 사이트 밖으로 나간다. 새로고침해도 보던 탭 · 반 · 주차가 그대로.
- 러닝노트: 탭 · 레포트 한 편 · 크게 본 사진마다 기록 (`#코드/reports` · `#코드/report/주차` · `#코드/photo` …). # 바로 뒤 개인 링크 코드는 바뀌지 않는다.
- 저장 안 된 글이 있을 때 사이트를 떠나려 하면 브라우저가 확인을 띄운다 (자동 저장이 끝났으면 안 띄운다).

**학생 링크 · 학부모 링크**
- 지금까지 보낸 개인 링크(`/me/#코드`)는 그대로 **학부모 링크** — 다시 안내할 필요 없다. 보기만 된다
  (반 공지 · 수업 영상 · 자료 · 레포트 · 교재비 · 선생님이 확인한 복습테스트 점수 · 필기 사진 보기).
- **학생 링크**는 학생마다 따로(주소 모양은 같고 코드만 다르다). 학부모 링크 내용 전부 + 복습테스트 제출 · 「확인 전」 내 기록 · 필기 사진 올리기 · 지우기.
  화면 맨 위에 「학생용」 / 「학부모용」이 작게 보인다.
- 서버도 막는다 — 학부모 코드로 사진 올리기 · 지우기 · 복습테스트 제출을 부르면 거절한다.
- **코치룸**: 명단에 [학부모 링크](보라) · [학생 링크](초록). 학생 링크는 처음 복사할 때 만든다.
  반 머리 아래 [학생 링크 모두 복사] = 그 반 전원(퇴원생 빼고) 「이름 링크」 목록 — 학생 단톡방 첫 안내용 (없는 학생 링크는 그때 만든다).
  학생 정보 창에서 두 링크를 따로 복사 · 재발급(재발급하면 그 링크만 바뀐다). 레포트 발송 → 3 발송 · 교재비 안내는 학부모 링크.
- **전환 기간**: 처음에는 학부모 링크로도 입력이 된다(지금처럼). 「오늘」 맨 위에 "전환 기간 — 학생 링크 다 보내면 끄세요" 알림.
  반마다 학생 링크를 다 보낸 뒤 선생님이 **「오늘」 → [설정] → 학부모 링크로도 입력 허용** 을 끄면 그때부터 입력은 학생 링크만 된다.
- **미리보기**: 명단 · 레포트 발송 → 1 작성 학생 카드 · 레포트 발송 → 3 발송의 [학부모 화면 보기] · [학생 화면 보기] → 그 링크로 열었을 때와 똑같이 보인다
  (맨 위 「미리보기 — 조교 화면」 띠 · [휴대폰 크기로 보기] · 공개 전 이번 주 레포트는 「공개하면 이렇게 보입니다」).
  미리보기에서는 제출 · 사진 올리기 · 지우기를 눌러도 아무것도 바뀌지 않는다. 주소에 링크 코드가 안 나오고, 로그인한 직원만 열 수 있다.

**로고 · 카톡 미리보기**
- 레포트 머리 · 러닝노트 · 반 공지 위에 로고(`assets/logo.png`, 보라)가 보인다. 짙은 회색으로 바꾸려면 `assets/brand.js` 의
  `logo: 'logo.png'` 를 `'logo-charcoal.png'` 로, `me/index.html` · `notice/index.html` 의 `og.png` 를 `og-charcoal.png` 로 바꾼다.
- 카톡은 링크 미리보기를 기억해 둔다. 그림을 바꾼 뒤 바로 보려면 카카오 개발자 사이트의 **공유 디버거**
  (developers.kakao.com/tool/debugger/sharing)에 주소를 넣고 **캐시 초기화**.

## 교재 (교재 탭)

처음 한 번 — **설정**: 학원 추가 → 교재 등록(회차형/단권 · 판매가 · 공급처 · 공급가) → 반마다 학원과 쓰는 교재 켜기 → 계좌 입력

| 언제 | 어디서 | 무엇을 |
|---|---|---|
| 달이 바뀌기 전 | 일정 | 반 고르고 요일로 수업 날짜 생성 (같은 날짜는 중복 안 됨) |
| 수업마다 | 지급 | 칸 클릭 = 바로 저장. 머리칸 = 반 전체 일괄. 그 순간 판매가로 고정된다 |
| 주문할 때 | 재고·주문 | 권장 부수 보고 반마다 주문 부수 고치기 → 확정 → 엑셀 → 들어오면 [입고 처리] |
| 월 1회 | 청구·수납 | 반·월 고르고 선불/후불 → 미리보기 → 청구서 만들기 → [안내]로 문구·링크 보내기 |
| 돈이 들어오면 | 청구·수납 | [납부 완료] — 일시 · 방법(이체/현장 카드/결제선생) · 캡처 · 메모 |
| 선불 달 월말 | 청구·수납 → 선불 차액 정리 | 다음 달 청구에서 차감 / 환불 / 그냥 두기 |
| 돌려줄 때 | 청구서 [환불] → 환불 탭 | 요청 → 돌려준 뒤 [완료 처리]. 실수납에서 자동으로 빠진다 |

- 교재 지급·청구 기록이 있는 학생은 명단에서 지울 수 없다. **퇴원** 처리하면 기록은 그대로 남는다.
- 합계는 전부 Supabase 함수가 계산한다(대시보드 · 청구 요약 · 학부모 화면이 같은 값).

## 자주 하는 일

- **새 반 만들기**: 학생 → 명단 → [학생 추가] (또는 학생 [수정]) → **반** 고르기 맨 아래 **+ 새 반 만들기** → 이름 적고 [만들기].
  학생이 아직 0명이어도 명단 · 작성 · 반 공지 · 시험 · 교재 · 필기 노트 · 「오늘」 반 목록에 바로 나온다.
  이름이 비슷한 반(예: 목동반 · 목동 반)이 있으면 한 번 알려 준다 — 같은 반이면 목록에서 고르고, 다른 반이면 [만들기]를 한 번 더.
- **반 관리 (선생님만)**: 학생 → 명단 → 위쪽 **[반 관리]**
  - **이름 바꾸기**: 그 반의 학생 · 레포트 · 반 현황 · 공용 링크 · 반 공지 · 시험 · 교재 · 필기 기록이 모두 새 이름을 따라간다.
    학부모가 받은 반 공지 링크는 그대로 열린다. 이미 있는 반 이름(보관된 반 포함)으로는 바꿀 수 없다
  - **보관**: 학생 추가 · 작성 · 반 공지 · 시험 · 교재 · 「오늘」 반 카드 등 모든 반 목록에서 숨긴다. 기록은 그대로.
    재원생이 있으면 "재원생 n명이 있습니다" 를 보여 주고 한 번 더 묻는다. 그 학생은 명단(보관됨 표시)과 「오늘」 챙겨야 할 학생에 계속 나온다
  - **되살리기**: 아래 [보관된 반 보기] 를 켜고 [되살리기]
  - **삭제**: 학생(퇴원생 포함) 0명 · 기록 0건인 반에만 버튼이 보인다. 기록이 있으면 보관만 할 수 있다
  - 누가 · 언제 · 무엇을 바꿨는지 창 아래 **최근 변경 기록** 에 남는다. 조교는 버튼이 안 보이고, 서버도 거절한다
- **앱 공유 코드 갱신(월마다)**: 학생 → 명단 → 학생 [수정] → 마라톤 앱 공유 링크 칸에 새 링크 붙여 넣기 → 저장
- **퇴원**: 학생 [수정] → [퇴원] 체크. 개인 링크가 바로 막힌다. 다시 다니면 체크를 풀면 된다
- **링크가 새어 나갔을 때**: 학생 [수정] → [재발급]. 예전 링크는 바로 막힌다
- **엑셀로 명단 넣기**: 학생 → 명단 → [엑셀·CSV로 넣기]. 이름+학부모 연락처가 같으면 기존 학생을 고친다
