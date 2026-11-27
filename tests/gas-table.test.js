// 시트를 열 번호가 아니라 제목(첫 줄)으로 읽고 쓰는 계산(gas/Table.js)을 시험한다.
// 선생님이 열 순서를 바꾸거나 열을 더해도 코드를 고치지 않아도 되게 하려는 것.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ctx = {};
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL("../gas/Table.js", import.meta.url), "utf8"), ctx);
const plain = (o) => JSON.parse(JSON.stringify(o));
const readTable = (...a) => plain(ctx.readTable(...a));
const rowFromObject = (...a) => plain(ctx.rowFromObject(...a));

test("제목 이름으로 칸을 읽고, 시트의 줄 번호(_row)를 붙인다", () => {
  const t = readTable([["ID", "이름"], ["a", "가"], ["b", "나"]], ["ID", "이름"]);
  assert.deepEqual(t.missing, []);
  assert.deepEqual(t.rows, [{ _row: 2, ID: "a", 이름: "가" }, { _row: 3, ID: "b", 이름: "나" }]);
});

test("열 순서가 바뀌어도, 모르는 열이 끼어 있어도 같은 값을 읽는다", () => {
  const t = readTable([["선생님 메모", "이름", "ID"], ["메모", "가", "a"]], ["ID", "이름"]);
  assert.equal(t.rows[0].ID, "a");
  assert.equal(t.rows[0].이름, "가");
  assert.equal(t.rows[0]["선생님 메모"], "메모");
});

test("제목 앞뒤 공백은 무시한다", () => {
  const t = readTable([[" ID ", "이름 "], ["a", "가"]], ["ID", "이름"]);
  assert.deepEqual(t.missing, []);
  assert.equal(t.rows[0].이름, "가");
});

test("꼭 필요한 열이 없으면 빠진 열 이름을 알려 주고 줄은 비운다", () => {
  const t = readTable([["ID", "설명"], ["a", "x"]], ["ID", "이름", "사용"]);
  assert.deepEqual(t.missing, ["이름", "사용"]);
  assert.deepEqual(t.rows, []);
});

test("같은 제목이 두 번 있으면 왼쪽 열을 쓴다", () => {
  const t = readTable([["ID", "ID"], ["왼쪽", "오른쪽"]], ["ID"]);
  assert.equal(t.rows[0].ID, "왼쪽");
});

test("빈 시트(제목 줄도 없음)는 모든 열이 빠진 것으로 본다", () => {
  assert.deepEqual(readTable([], ["ID"]).missing, ["ID"]);
});

test("저장할 줄은 시트의 제목 순서에 맞추고, 값이 없는 열은 빈칸", () => {
  const header = ["시각", "선생님 메모", "이메일", "학기"];
  assert.deepEqual(rowFromObject(header, { 학기: "2026-2", 이메일: "a@b.c", 시각: "t" }), ["t", "", "a@b.c", "2026-2"]);
});

test("저장할 줄에서도 제목 앞뒤 공백은 무시한다", () => {
  assert.deepEqual(rowFromObject([" 학기", "이메일 "], { 학기: "x", 이메일: "y" }), ["x", "y"]);
});
