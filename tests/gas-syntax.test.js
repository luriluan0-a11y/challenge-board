// Apps Script에 붙여 넣을 파일(gas/*.js)에 Apps Script가 읽지 못하는 문법이 없는지 검사한다.
// Node에서는 통과해도 Apps Script 편집기에서 구문 오류가 나는 것들 (2026-11-13 Game.js 9번 줄에서 실제로 났다).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const dir = new URL("../gas/", import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith(".js"));

/** 주석(// …, /* … *\/)과 문자열·정규식 안은 검사하지 않도록 대충 지운다. */
const codeOnly = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")) // 줄 번호가 맞도록 줄바꿈은 남긴다
  .replace(/(^|[^:\\])\/\/.*$/gm, "$1")
  .replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, '""');

const RULES = [
  { name: "숫자 구분자 (4_000_000)", re: /\b\d+_\d/ },
  { name: "옵셔널 체이닝 (a?.b)", re: /\?\.(?!\d)/ },
  { name: "널 병합 (a ?? b)", re: /\?\?/ },
];

for (const f of files) {
  test(`${f}: Apps Script가 읽지 못하는 문법이 없다`, () => {
    const code = codeOnly(readFileSync(new URL(f, dir), "utf8"));
    code.split("\n").forEach((line, i) => {
      for (const r of RULES) assert.ok(!r.re.test(line), `${f} ${i + 1}번 줄: ${r.name}\n${line.trim()}`);
    });
  });
}
