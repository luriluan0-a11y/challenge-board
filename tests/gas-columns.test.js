// 선생님이 시트의 열 순서를 바꾸거나 새 열을 더해도 서버 코드를 고치지 않고 동작하는지 시험한다.
// 서버는 열 번호가 아니라 첫 줄의 제목 이름으로 칸을 찾는다.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createGas, CLIENT_ID } from "./helpers/fake-gas.js";

let g;

/** 시트의 열 순서를 newHeader 순서로 바꾸고, 없던 제목은 빈 열로 더한다. */
function reorder(name, newHeader) {
  const sh = g.sheet(name);
  const old = sh.data[0];
  sh.data = sh.data.map((row) => newHeader.map((h) => {
    const j = old.indexOf(h);
    return j === -1 ? (row === sh.data[0] ? h : "") : row[j];
  }));
  sh.data[0] = [...newHeader];
}

/** 제목 이름으로 칸 값을 읽는다 (테스트용). */
const cell = (name, row, h) => g.sheet(name).data[row][g.sheet(name).data[0].indexOf(h)];

beforeEach(() => { g = createGas(); });

test("학생명단: 열을 섞고 열을 더해도 로그인하고, 이름확인은 제자리에 적는다", () => {
  reorder("학생명단", ["번호", "이름", "메모", "이름확인", "이메일"]);
  g.sheet("학생명단").appendRow(["1", "김학생", "", "", "kim@gmail.com"]);
  const r1 = g.call({ action: "login", idToken: g.googleToken("kim@gmail.com") });
  assert.equal(r1.code, "NEED_NAME");
  const r2 = g.call({ action: "login", idToken: g.googleToken("kim@gmail.com"), name: "김 학생" });
  assert.equal(r2.ok, true);
  const row = g.sheet("학생명단").data.findIndex((x) => x[4] === "kim@gmail.com");
  assert.ok(cell("학생명단", row, "이름확인"));
  assert.equal(cell("학생명단", row, "번호"), "1"); // 다른 칸은 그대로
  assert.equal(cell("학생명단", row, "메모"), "");
});

test("설정: 열 순서를 바꿔도 항목 이름으로 값을 읽는다", () => {
  reorder("설정", ["설명", "값", "항목"]);
  g.sheet("학생명단").appendRow(["kim@gmail.com", "김학생", "2026-11-13", ""]);
  const r = g.call({ action: "login", idToken: g.googleToken("kim@gmail.com") });
  assert.equal(r.ok, true);
  assert.equal(r.semester, "2026-2");
  assert.ok(CLIENT_ID);
});

test("미션: 열을 섞고 새 열을 더해도 목록·인증·갤러리가 그대로 동작한다", () => {
  reorder("미션", ["사용", "선생님 메모", "인증방법", "ID", "설명", "이름"]);
  const kim = g.login("kim@gmail.com", "김학생");
  const list = g.call({ action: "missions", session: kim });
  assert.deepEqual(list.missions.map((m) => [m.id, m.method]), [["portfolio", "링크"], ["resume", "사진"]]);
  assert.equal(list.missions[0].name, "포트폴리오 사이트 만들기");

  reorder("미션인증", ["시각", "미션ID", "이메일", "학기", "검토", "내용", "종류", "파일ID"]);
  const r = g.call({ action: "submitProof", session: kim, missionId: "portfolio", content: "https://kim.github.io" });
  assert.equal(r.ok, true);
  const last = g.sheet("미션인증").data.length - 1;
  assert.equal(cell("미션인증", last, "미션ID"), "portfolio");
  assert.equal(cell("미션인증", last, "내용"), "https://kim.github.io");
  assert.equal(cell("미션인증", last, "검토"), "");
  assert.equal(g.call({ action: "submitProof", session: kim, missionId: "portfolio", content: "https://x.y" }).code, "ALREADY_DONE");
  assert.equal(g.call({ action: "gallery", session: kim }).items[0].missionName, "포트폴리오 사이트 만들기");
});

test("매일챌린지·체크기록·보석뽑기: 열을 섞어도 체크와 뽑기가 동작한다", () => {
  reorder("매일챌린지", ["이모지", "사용", "이름", "ID", "비고"]);
  reorder("체크기록", ["이메일", "챌린지ID", "날짜", "학기", "시각"]);
  reorder("보석뽑기", ["시각", "보석", "점수", "사용포인트", "이메일", "학기"]);
  const kim = g.login("kim@gmail.com", "김학생");
  const today = g.call({ action: "today", session: kim });
  assert.deepEqual(today.items.map((i) => i.id), ["exercise", "study", "apply", "code-ai"]);
  for (const id of ["exercise", "study", "apply", "code-ai"]) g.call({ action: "check", session: kim, challengeId: id });
  assert.equal(cell("체크기록", 1, "챌린지ID"), "exercise");
  const r = g.call({ action: "draw", session: kim }); // 70점, 비용 30
  assert.equal(r.ok, true);
  assert.equal(r.points.balance, 40);
  assert.equal(cell("보석뽑기", 1, "사용포인트"), 30);
});

test("꼭 필요한 열이 없으면 어느 탭의 어느 열인지 알려 준다", () => {
  const kim = g.login("kim@gmail.com", "김학생");
  reorder("미션", ["ID", "이름", "설명", "인증방법"]); // "사용" 열을 지움
  const r = g.call({ action: "missions", session: kim });
  assert.equal(r.ok, false);
  assert.equal(r.code, "SHEET_COLUMN_MISSING");
  assert.match(r.message, /미션/);
  assert.match(r.message, /사용/);
});

test("없어도 되는 열(학생명단 메모, 설정 설명, 미션 설명)은 지워도 된다", () => {
  reorder("학생명단", ["이메일", "이름", "이름확인"]);
  reorder("설정", ["항목", "값"]);
  reorder("미션", ["ID", "이름", "인증방법", "사용"]);
  const kim = g.login("kim@gmail.com", "김학생");
  const r = g.call({ action: "missions", session: kim });
  assert.equal(r.ok, true);
  assert.equal(r.missions[0].desc, "");
});
