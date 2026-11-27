// 오늘 탭 화면 계산 (src/daily.js): 서버의 today·check 답을 화면에 쓸 값으로 바꾼다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { todayView, toggleLocal, dateTitle } from "../src/daily.js";

const res = (doneIds, extra = {}) => {
  const items = [
    { id: "exercise", name: "운동 30분", emoji: "🏃" },
    { id: "study", name: "스터디 1시간", emoji: "📚" },
    { id: "apply", name: "지원서 쓰기", emoji: "📮" },
    { id: "code-ai", name: "코드·AI 공부", emoji: "💻" },
  ].map((i) => ({ ...i, done: doneIds.includes(i.id) }));
  const done = items.filter((i) => i.done).length;
  return {
    ok: true, day: "2026-11-27", items, done, total: items.length,
    complete: done === items.length, checkPoints: 10, bonusPoints: 30,
    todayPoints: done * 10 + (done === items.length ? 30 : 0),
    points: { earned: 100, spent: 30, balance: 70 },
    ...extra,
  };
};

test("날짜 제목: 서버가 정한 날짜(YYYY-MM-DD)를 '2026.11.27 (금)'으로", () => {
  assert.equal(dateTitle("2026-11-27"), "2026.11.27 (금)");
  assert.equal(dateTitle("2026-03-01"), "2026.03.01 (일)");
  assert.equal(dateTitle(""), "오늘");
});

test("화면 값: 달성률, 체크 수, 오늘 포인트, 내 포인트, 남은 금화", () => {
  const v = todayView(res(["exercise"]));
  assert.equal(v.pct, 25);
  assert.equal(v.doneText, "1 / 4");
  assert.equal(v.todayPoints, "+10");
  assert.equal(v.balance, 70);
  assert.equal(v.complete, false);
  assert.equal(v.nextGoal, "금화 3개 남음");
  assert.equal(v.bonusPoints, 30);
  assert.deepEqual(v.items.map((i) => [i.id, i.on, i.pts]), [
    ["exercise", true, "+10"], ["study", false, "+10"], ["apply", false, "+10"], ["code-ai", false, "+10"],
  ]);
});

test("모두 체크하면 complete, 다 찾았다는 문구", () => {
  const v = todayView(res(["exercise", "study", "apply", "code-ai"]));
  assert.equal(v.pct, 100);
  assert.equal(v.complete, true);
  assert.equal(v.todayPoints, "+70");
  assert.match(v.nextGoal, /모두 찾았어요/);
});

test("항목이 하나도 없으면 0%이고 complete가 아니다", () => {
  const v = todayView({ ...res([]), items: [], done: 0, total: 0, complete: false, todayPoints: 0 });
  assert.equal(v.pct, 0);
  assert.equal(v.complete, false);
  assert.equal(v.nextGoal, "선생님이 아직 매일 항목을 정하지 않았어요");
});

test("누르자마자 보이게: 서버 답을 기다리는 동안 한 항목만 뒤집은 임시 답", () => {
  const before = res(["exercise"]);
  const on = toggleLocal(before, "study");
  assert.deepEqual(on.items.map((i) => i.done), [true, true, false, false]);
  assert.equal(on.done, 2);
  assert.equal(on.todayPoints, 20);
  assert.equal(on.points.balance, 80);

  const off = toggleLocal(before, "exercise");
  assert.equal(off.done, 0);
  assert.equal(off.todayPoints, 0);
  assert.equal(off.points.balance, 60);
  assert.equal(before.items[0].done, true, "원래 답은 바꾸지 않는다");
});

test("임시 답: 마지막 하나를 체크하면 보너스까지, 다시 끄면 보너스도 뺀다", () => {
  const three = res(["exercise", "study", "apply"]);
  const all = toggleLocal(three, "code-ai");
  assert.equal(all.complete, true);
  assert.equal(all.todayPoints, 70);
  assert.equal(all.points.balance, 70 + 10 + 30);

  const back = toggleLocal(all, "study");
  assert.equal(back.complete, false);
  assert.equal(back.todayPoints, 30);
  assert.equal(back.points.balance, 110 - 10 - 30);
});

test("임시 답: 없는 항목 ID는 그대로 둔다", () => {
  const before = res(["exercise"]);
  assert.deepEqual(toggleLocal(before, "nope"), before);
});
