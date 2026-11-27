// 오늘 탭(매일 챌린지 체크)을 가짜 시트 위에서 시험한다.
// 항목은 시트 "매일챌린지"에서 읽고, 체크는 "체크기록"에 쌓는다. 선생님이 항목을 바꿔도 코드는 그대로다.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createGas } from "./helpers/fake-gas.js";

let g, kim, lee;
const kst = (y, mo, d, h, mi = 0) => Date.UTC(y, mo - 1, d, h - 9, mi);
const at = (ms) => { g.ctx.now_ = () => ms; };
const checkRows = () => g.sheet("체크기록").data.slice(1);
const check = (session, challengeId) => g.call({ action: "check", session, challengeId });

beforeEach(() => {
  g = createGas();
  // 예시 매일 챌린지 4개: exercise, study, apply, code-ai (모두 Y)
  kim = g.login("kim@gmail.com", "김학생");
  lee = g.login("lee@gmail.com", "이학생");
  at(kst(2026, 11, 27, 15));
});

test("세션이 없거나 틀리면 오늘 요청을 거절한다", () => {
  for (const action of ["today", "check"]) {
    assert.equal(g.call({ action }).code, "SESSION_EXPIRED", action);
    assert.equal(g.call({ action, session: "made-up" }).code, "SESSION_EXPIRED", action);
  }
});

test("오늘 항목은 시트 '매일챌린지'에서 읽는다", () => {
  const r = g.call({ action: "today", session: kim });
  assert.equal(r.ok, true);
  assert.equal(r.day, "2026-11-27");
  assert.deepEqual(r.items.map((i) => [i.id, i.name, i.emoji, i.done]), [
    ["exercise", "운동 30분", "🏃", false],
    ["study", "스터디 1시간", "📚", false],
    ["apply", "지원서 쓰기", "📮", false],
    ["code-ai", "코드·AI 공부", "💻", false],
  ]);
  assert.deepEqual([r.done, r.total, r.complete], [0, 4, false]);
  assert.deepEqual([r.checkPoints, r.bonusPoints, r.todayPoints], [10, 30, 0]);
  assert.deepEqual(r.points, { earned: 0, spent: 0, balance: 0 });
});

test("선생님이 시트에 항목을 더하거나 끄면 코드 수정 없이 바로 바뀐다", () => {
  const sh = g.sheet("매일챌린지");
  sh.appendRow(["read", "책 10쪽", "📖", "Y"]);
  sh.data.find((r) => r[0] === "apply")[3] = "N";
  const ids = g.call({ action: "today", session: kim }).items.map((i) => i.id);
  assert.deepEqual(ids, ["exercise", "study", "code-ai", "read"]);
});

test("체크하면 체크기록에 한 줄 쌓이고 +10점", () => {
  const r = check(kim, "exercise");
  assert.equal(r.ok, true);
  assert.equal(r.items.find((i) => i.id === "exercise").done, true);
  assert.deepEqual([r.done, r.todayPoints, r.points.balance], [1, 10, 10]);
  assert.deepEqual(checkRows().map((x) => x.slice(0, 4)), [["2026-2", "2026-11-27", "kim@gmail.com", "exercise"]]);
  // 다른 학생은 따로
  assert.equal(g.call({ action: "today", session: lee }).done, 0);
});

test("모두 체크하면 보너스 +30 (보너스 줄을 한 번만 쌓는다)", () => {
  for (const id of ["exercise", "study", "apply"]) check(kim, id);
  const r = check(kim, "code-ai");
  assert.equal(r.complete, true);
  assert.equal(r.todayPoints, 4 * 10 + 30);
  assert.equal(r.points.balance, 70);
  const bonus = checkRows().filter((x) => x[3] === "모두체크");
  assert.equal(bonus.length, 1);
});

test("같은 항목을 다시 누르면 체크를 취소한다 (보너스도 함께 취소)", () => {
  for (const id of ["exercise", "study", "apply", "code-ai"]) check(kim, id);
  const r = check(kim, "study");
  assert.equal(r.ok, true);
  assert.equal(r.items.find((i) => i.id === "study").done, false);
  assert.deepEqual([r.done, r.complete, r.todayPoints, r.points.balance], [3, false, 30, 30]);
  assert.deepEqual(checkRows().map((x) => x[3]), ["exercise", "apply", "code-ai"]);
});

test("뽑기에 이미 쓴 포인트는 체크를 취소해서 되돌릴 수 없다", () => {
  for (const id of ["exercise", "study", "apply", "code-ai"]) check(kim, id); // 70점
  g.setSetting("보석 뽑기 비용", 60);
  assert.equal(g.call({ action: "draw", session: kim }).ok, true); // 남은 10점
  const r = check(kim, "study"); // 취소하면 −40 → 음수
  assert.equal(r.code, "POINTS_SPENT");
  assert.ok(r.message);
  assert.equal(checkRows().length, 5); // 그대로
});

test("없거나 꺼 둔 항목은 체크할 수 없다", () => {
  g.sheet("매일챌린지").data.find((r) => r[0] === "apply")[3] = "N";
  assert.equal(check(kim, "apply").code, "NO_CHALLENGE");
  assert.equal(check(kim, "nope").code, "NO_CHALLENGE");
  assert.equal(check(kim, "모두체크").code, "NO_CHALLENGE");
  assert.equal(checkRows().length, 0);
});

test("새벽 4시가 지나면 새 날로 센다 (어제 체크는 포인트에 남는다)", () => {
  at(kst(2026, 11, 28, 3, 59));
  check(kim, "exercise"); // 아직 27일
  at(kst(2026, 11, 28, 4, 0));
  const r = g.call({ action: "today", session: kim });
  assert.equal(r.day, "2026-11-28");
  assert.deepEqual([r.done, r.todayPoints, r.points.balance], [0, 0, 10]);
});

test("시트가 날짜 칸을 날짜 형식으로 바꿔 저장해도 오늘 체크로 읽는다", () => {
  check(kim, "exercise");
  checkRows()[0][1] = new Date(kst(2026, 11, 27, 0)); // 구글 시트가 "2026-11-27"을 날짜로 바꾼 경우
  g.ctx.Utilities.formatDate = (d, tz, fmt) => (fmt === "yyyy-MM-dd" ? "2026-11-27" : "11.27 15:00");
  const r = g.call({ action: "today", session: kim });
  assert.equal(r.items.find((i) => i.id === "exercise").done, true);
});

test("학기가 바뀌면 지난 학기 체크는 세지 않는다", () => {
  check(kim, "exercise");
  g.setSetting("학기", "2027-1");
  const r = g.call({ action: "today", session: kim });
  assert.deepEqual([r.done, r.points.balance], [0, 0]);
});

test("미션·보석 탭의 포인트에도 매일 체크가 들어간다", () => {
  check(kim, "exercise");
  assert.equal(g.call({ action: "missions", session: kim }).points.balance, 10);
  assert.equal(g.call({ action: "gems", session: kim }).points.balance, 10);
});
