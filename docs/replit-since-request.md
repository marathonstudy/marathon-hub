# Replit 요청 — 학생 기록 읽기 창구를 「최근 것만」 받을 수 있게 (20261222h)

> 이 글은 **요청서**입니다. 코치룸(이 저장소)은 앱(Replit) 코드를 고치지 않습니다. 원장님이 Replit 쪽에 전달해 주세요.
> 학생 이름 · 번호 · 열쇠 값은 넣지 않았습니다.

## 왜

- 코치룸 서버(app-sync)는 `GET /api/hub/student-records?userIds=…&from=…&to=…` 로 학생 기록을 받습니다.
- 12/19 이후 학생 한 명 응답이 약 28KB → 약 125KB 로 늘었습니다 (과제 기록 history 약 107KB — 선생님 피드백 · 메시지 · 풀이 글 전문, 강의 lectures 약 65KB, 달력 calendar 약 33KB).
- 그래서 받기 함수가 메모리 한도(546 WORKER_RESOURCE_LIMIT)에 자주 걸렸습니다.
- 코치룸은 20261222h 부터 **저장본이 있는 학생은 최근 14일만(밤 1 ~ 6시는 60일)** `from` 을 주고 받아, 저장본에 합칩니다.

## 지금 코치룸이 기대하는 것 (변경 없이도 돌아감)

- `from` · `to` 범위가 **과제 기록(homeworkHistory)** 에 적용되면 충분히 가벼워집니다.
- 달력(calendarData) · 강의(lectures)가 범위와 상관없이 전체로 와도 코치룸은 그대로 합칩니다(받은 것이 더 많으면 그 값을 씀).
  - 코치룸은 달력에 `from` 앞 날짜가 같이 오면 「범위로 안 줄였다」로 보고 통계(stats) · 영역(categoryStats)도 새 값을 씁니다.
  - 줄여서 오면 통계는 합친 강의에서 다시 셈하고, 영역 통계는 저장본을 그대로 둡니다.

## 요청 (우선순위 순)

1. **범위를 달력 · 강의에도 적용** — `from` ~ `to` 사이 날짜의 calendarData 만, 그 날짜에 걸친 lectures 만 보내 주세요.
   - 강의는 「그 범위에 과제 마감 · 영상이 있는 회차」면 충분합니다. 회차 번호(order) · 반 id(classInfo.id)는 지금처럼 같이.
2. **통계는 전체 기간 값 그대로** — `stats`(totalSubmitted · totalHomework · totalOnTime · totalCompleted · totalVideos)와 `categoryStats` 는 범위와 상관없이 **수강 전체 값**을 보내 주세요(숫자라 작습니다).
3. **글 전문 줄이기(선택)** — `includeText=0` 같은 값이 오면 history 의 긴 글(선생님 피드백 · 메시지 · 풀이 글)을 빼거나 200자로 잘라 주세요. 코치룸은 200자까지만 씁니다.
4. **바뀐 것만(선택)** — `since=<ISO 시각>` 을 주면 그 뒤에 만들어지거나 바뀐(제출 · 채점 · 피드백 · 영상 완료) 과제 · 날짜 · 강의만 보내 주세요. 있으면 코치룸이 14일 대신 이것을 씁니다.
5. 응답에 **`range: { from, to, filtered: ["history", "calendar", "lectures"] }`** 처럼 실제로 줄인 칸을 적어 주시면 코치룸이 추측하지 않아도 됩니다.

## 지키는 것

- 응답 모양(students[].classes[] · classInfo · calendarData · homeworkHistory · lectures · stats · categoryStats)은 바꾸지 말아 주세요. 새 칸은 더하기만.
- 분당 요청 한도(지금 30회)는 그대로 지키겠습니다. 범위가 짧아지면 한 번에 10명씩 그대로 묻습니다.

## 확인 방법 (Replit 쪽)

- 같은 학생 10명을 `from` = 오늘 − 13일로 물었을 때 응답 크기가 1년 범위의 1/5 이하인지.
- `stats` 숫자가 1년 범위로 물었을 때와 같은지.
