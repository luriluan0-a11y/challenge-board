/**
 * 시트를 열 번호가 아니라 제목(첫 줄)으로 읽고 쓰는 계산 (앱스 스크립트용).
 * 선생님이 열 순서를 바꾸거나 새 열을 더해도 코드를 고치지 않아도 된다.
 * 시트에 접근하지 않는 순수 함수만 둔다. Node 테스트(tests/gas-table.test.js)로 검사한다.
 * 붙여 넣는 곳: Apps Script 새 스크립트 파일 "Table.gs"
 */

/**
 * 시트 값(제목 줄 포함 2차원 배열)을 { 제목: 값 } 줄 목록으로 바꾼다.
 * 줄마다 _row(시트의 줄 번호, 2부터)를 붙인다. 같은 제목이 두 번 있으면 왼쪽 열을 쓴다.
 * need의 제목 중 시트에 없는 것이 있으면 missing에 담고 rows는 비운다.
 */
function readTable(values, need) {
  const header = ((values && values[0]) || []).map((h) => String(h).trim());
  const missing = (need || []).filter((n) => header.indexOf(n) === -1);
  if (missing.length) return { header: header, missing: missing, rows: [] };
  const rows = values.slice(1).map((r, i) => {
    const o = { _row: i + 2 };
    header.forEach((h, j) => {
      if (h && !Object.prototype.hasOwnProperty.call(o, h)) o[h] = r[j];
    });
    return o;
  });
  return { header: header, missing: [], rows: rows };
}

/** 저장할 값({ 제목: 값 })을 시트의 제목 순서에 맞춘 한 줄로. 값이 없는 열은 빈칸. */
function rowFromObject(header, obj) {
  return header.map((h) => {
    const key = String(h).trim();
    return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : "";
  });
}
