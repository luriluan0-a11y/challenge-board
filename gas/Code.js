/**
 * 챌린지보드 서버 (구글 앱스 스크립트 웹 앱)
 *
 * 붙여 넣는 곳: 구글 시트 → 확장 프로그램 → Apps Script
 *   - 이 파일 → "Code.gs"
 *   - gas/Auth.js → 새 스크립트 파일 "Auth.gs"
 *   - gas/Game.js → 새 스크립트 파일 "Game.gs"
 *   - gas/Table.js → 새 스크립트 파일 "Table.gs"
 * 처음 한 번: 시트 메뉴 "챌린지보드 → 처음 설정" (또는 편집기에서 setupSheets 실행)
 *
 * 계산은 Auth.gs(명단 대조, 토큰 확인, 세션 만료), Game.gs(매일 챌린지, 미션 확인, 보석 확률, 포인트),
 * Table.gs(시트를 열 번호가 아니라 첫 줄 제목으로 읽고 쓰기)에 있고 Node 테스트로 검사한다.
 * 선생님이 미션·챌린지를 더하거나 열 순서를 바꿔도 이 코드는 고치지 않는다.
 * 이 파일은 시트 읽기·쓰기와 요청 처리만 한다.
 */

const SHEETS = {
  roster: {
    name: "학생명단",
    header: ["이메일", "이름", "이름확인", "메모"],
    sample: [["student@example.com", "홍길동", "", "예시 줄이에요. 지우고 학생 이메일과 이름을 적어 주세요"]],
  },
  daily: {
    name: "매일챌린지",
    header: ["ID", "이름", "이모지", "사용"],
    sample: [
      ["exercise", "운동 30분", "🏃", "Y"],
      ["study", "스터디 1시간", "📚", "Y"],
      ["apply", "지원서 쓰기", "📮", "Y"],
      ["code-ai", "코드·AI 공부", "💻", "Y"],
    ],
  },
  missions: {
    name: "미션",
    header: ["ID", "이름", "설명", "인증방법", "사용"],
    sample: [
      ["portfolio", "포트폴리오 사이트 만들기", "GitHub Pages로 내 소개 페이지를 올리고 주소로 인증해요", "링크", "Y"],
      ["resume", "이력서 첫 버전 완성", "이력서 화면을 찍어 인증해요 (개인정보는 가리기)", "사진", "Y"],
    ],
  },
  settings: {
    name: "설정",
    header: ["항목", "값", "설명"],
    sample: [
      ["학기", "2026-2", "바꾸면 새 학기로 시작해요. 지난 기록은 시트에 남아요"],
      ["로그인 클라이언트 ID", "", "구글 클라우드에서 만든 OAuth 클라이언트 ID (비밀 정보 아님)"],
      ["매일 체크 포인트", 10, ""],
      ["모두 체크 보너스", 30, ""],
      ["미션 인증 포인트", 20, ""],
      ["보석 뽑기 비용", 30, "테스트하며 정해요"],
      ["확률 투명", 40, "% (다섯 개 합이 100)"],
      ["확률 흰색", 28, "%"],
      ["확률 핑크", 18, "%"],
      ["확률 골드", 10, "%"],
      ["확률 검은색", 4, "%"],
      ["세션 유지 일수", 14, "한 번 로그인하면 며칠 동안 다시 로그인하지 않아도 되는지"],
    ],
  },
  sessions: { name: "세션", header: ["토큰해시", "이메일", "만료(ms)", "만든시각"], hidden: true },
  checks: { name: "체크기록", header: ["학기", "날짜", "이메일", "챌린지ID", "시각"] },
  proofs: { name: "미션인증", header: ["학기", "이메일", "미션ID", "종류", "내용", "파일ID", "시각"] },
  draws: { name: "보석뽑기", header: ["학기", "이메일", "보석", "점수", "사용포인트", "시각"] },
};

const MESSAGES = {
  NOT_REGISTERED: "등록되지 않은 계정이에요. 선생님께 이 이메일을 알려 주세요.",
  NEED_NAME: "처음 로그인이에요. 선생님께 알려 드린 이름을 입력해 주세요.",
  NAME_MISMATCH: "이름이 명단과 달라요. 선생님께 등록한 이름을 확인해 주세요.",
  INVALID_TOKEN: "구글 로그인을 확인하지 못했어요. 다시 로그인해 주세요.",
  SERVER_NOT_CONFIGURED: "선생님이 아직 로그인 설정을 마치지 않았어요.",
  SESSION_EXPIRED: "로그인 시간이 끝났어요. 다시 로그인해 주세요.",
  BAD_REQUEST: "요청을 이해하지 못했어요.",
  SERVER_ERROR: "서버에서 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.",
  NO_MISSION: "없거나 꺼 둔 미션이에요. 화면을 새로 고쳐 주세요.",
  ALREADY_DONE: "이미 인증한 미션이에요.",
  EMPTY_PROOF: "인증 내용을 넣어 주세요.",
  BAD_LINK: "링크는 https://로 시작하는 주소를 넣어 주세요.",
  BAD_PHOTO: "사진 파일(JPG·PNG)을 골라 주세요.",
  TOO_LONG: "글은 1000자까지 쓸 수 있어요.",
  TOO_LARGE: "사진이 너무 커요. 다른 사진을 골라 주세요.",
  NOT_FOUND: "인증 사진을 찾지 못했어요.",
  NOT_ENOUGH_POINTS: "포인트가 모자라요. 미션을 인증해서 포인트를 모아 주세요.",
  GEMS_NOT_READY: "선생님이 보석 확률을 정하는 중이에요. (설정의 확률 합이 100이 아니에요)",
  NO_CHALLENGE: "없거나 꺼 둔 챌린지예요. 화면을 새로 고쳐 주세요.",
  POINTS_SPENT: "이미 보석 뽑기에 쓴 포인트라 체크를 취소할 수 없어요.",
};

/* ───────── 시트 메뉴와 처음 설정 ───────── */

function onOpen() {
  SpreadsheetApp.getUi().createMenu("챌린지보드").addItem("처음 설정", "setupSheets").addToUi();
}

/** 필요한 탭을 만들고 제목 줄과 예시를 넣는다. 이미 있는 탭과 내용은 건드리지 않는다. */
function setupSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const made = [];
  Object.keys(SHEETS).forEach((key) => {
    const def = SHEETS[key];
    let sh = ss.getSheetByName(def.name);
    if (!sh) {
      sh = ss.insertSheet(def.name);
      made.push(def.name);
    }
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, def.header.length).setValues([def.header]).setFontWeight("bold").setBackground("#e8f3ff");
      sh.setFrozenRows(1);
      if (def.sample) sh.getRange(2, 1, def.sample.length, def.header.length).setValues(def.sample);
      sh.autoResizeColumns(1, def.header.length);
    }
    if (def.hidden) sh.hideSheet();
  });
  // 처음 있던 빈 탭("시트1" 등)은 우리 탭이 아니고 비어 있으면 지운다.
  const ours = Object.keys(SHEETS).map((k) => SHEETS[k].name);
  ss.getSheets().forEach((sh) => {
    if (ours.indexOf(sh.getName()) === -1 && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });
  ss.setActiveSheet(ss.getSheetByName(SHEETS.roster.name));
  const msg = made.length ? `만든 탭: ${made.join(", ")}` : "이미 모든 탭이 있어요.";
  try { SpreadsheetApp.getUi().alert(`${msg}\n\n다음: "학생명단"에 학생을, "설정"에 로그인 클라이언트 ID를 적어 주세요.`); } catch (e) { Logger.log(msg); }
}

/* ───────── 웹 앱 입구 ───────── */

/** 주소가 살아 있는지 확인용. */
function doGet() {
  return json_({ ok: true, service: "challenge-board" });
}

/** 화면에서 보내는 요청. 본문은 JSON 글자(text/plain)로 받는다. */
function doPost(e) {
  let req;
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || "{}");
  } catch (err) {
    return fail_("BAD_REQUEST");
  }
  try {
    switch (req.action) {
      case "login": return json_(login_(req));
      case "me": return json_(me_(req));
      case "logout": return json_(logout_(req));
      case "today": return json_(withStudent_(req, today_));
      case "check": return json_(withStudent_(req, check_));
      case "missions": return json_(withStudent_(req, missions_));
      case "submitProof": return json_(withStudent_(req, submitProof_));
      case "gallery": return json_(withStudent_(req, gallery_));
      case "proofImage": return json_(withStudent_(req, proofImage_));
      case "gems": return json_(withStudent_(req, gems_));
      case "draw": return json_(withStudent_(req, draw_));
      default: return fail_("BAD_REQUEST");
    }
  } catch (err) {
    console.error(err);
    // 선생님이 시트에서 꼭 필요한 열을 지운 경우: 어느 탭의 어느 열인지 알려 준다.
    if (err && err.userCode) return json_({ ok: false, code: err.userCode, message: err.userMessage });
    return fail_("SERVER_ERROR");
  }
}

/* ───────── 로그인 ───────── */

function login_(req) {
  const settings = readSettings_();
  const clientId = String(settings["로그인 클라이언트 ID"] || "").trim();
  if (!clientId) return failObj_("SERVER_NOT_CONFIGURED");

  const claims = fetchTokenInfo_(req.idToken);
  if (!claims) return failObj_("INVALID_TOKEN");
  const tokenError = checkTokenClaims(claims, clientId, Math.floor(Date.now() / 1000));
  if (tokenError) return failObj_(tokenError === "SERVER_NOT_CONFIGURED" ? tokenError : "INVALID_TOKEN");

  const roster = table_("roster");
  const student = findStudent(roster.rows, claims.email);
  const decision = decideLogin(student, req.name);
  if (decision.code !== "OK") {
    const out = failObj_(decision.code);
    if (decision.code === "NOT_REGISTERED") out.email = normalizeEmail(claims.email);
    return out;
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    if (decision.markVerified) {
      const col = roster.header.indexOf("이름확인") + 1;
      roster.sheet.getRange(student.row, col).setValue(Utilities.formatDate(new Date(), "Asia/Seoul", "yyyy-MM-dd HH:mm"));
    }
    const days = Number(settings["세션 유지 일수"]) || 14;
    const token = Utilities.getUuid() + Utilities.getUuid();
    const now = Date.now();
    removeExpiredSessions_(now);
    append_("sessions", { "토큰해시": sha256_(token), "이메일": student.email, "만료(ms)": sessionExpiry(now, days), "만든시각": new Date(now) });
    return { ok: true, session: token, student: { name: student.name, email: student.email }, semester: semesterOf_(settings) };
  } finally {
    lock.releaseLock();
  }
}

/** 저장해 둔 세션으로 "나는 누구인가"를 확인한다. 명단에서 빠진 학생은 거절한다. */
function me_(req) {
  const student = studentFromSession_(req.session);
  if (!student) return failObj_("SESSION_EXPIRED");
  return { ok: true, student: { name: student.name, email: student.email }, semester: semesterOf_(readSettings_()) };
}

function logout_(req) {
  if (!req.session) return { ok: true };
  const hash = sha256_(String(req.session));
  const t = table_("sessions");
  deleteRows_(t.sheet, t.rows.filter((r) => r["토큰해시"] === hash));
  return { ok: true };
}

/** 다른 기능(체크, 인증, 뽑기)에서도 쓰는 공통 확인. 유효하면 학생, 아니면 null. */
function studentFromSession_(token) {
  if (!token) return null;
  const hash = sha256_(String(token));
  const now = Date.now();
  const s = rows_("sessions").find((r) => r["토큰해시"] === hash && isSessionValid(r["만료(ms)"], now));
  return s ? findStudent(rows_("roster"), s["이메일"]) : null;
}

/** 세션을 확인한 뒤에만 handler(req, student, settings)를 부른다. */
function withStudent_(req, handler) {
  const student = studentFromSession_(req.session);
  if (!student) return failObj_("SESSION_EXPIRED");
  return handler(req, student, readSettings_());
}

function semesterOf_(settings) {
  return String(settings["학기"] || "");
}

/* ───────── 기록 읽기 (이번 학기, 나) ───────── */

/** 이번 학기 줄만. 기록 탭(체크기록·미션인증·보석뽑기)은 모두 "학기" 열이 있다. */
function semesterRows_(key, semester) {
  return rows_(key).filter((r) => String(r["학기"]) === semester);
}

const mine_ = (rows, email) => rows.filter((r) => normalizeEmail(r["이메일"]) === email);

/** 내 포인트 = 매일 체크 + 모두 체크 보너스 + 미션 인증 − 뽑기. */
function myPoints_(email, settings) {
  const sem = semesterOf_(settings);
  const checks = mine_(semesterRows_("checks", sem), email);
  const bonuses = checks.filter((r) => String(r["챌린지ID"]) === ALL_DONE_ID).length;
  const proofs = mine_(semesterRows_("proofs", sem), email).length;
  const spent = mine_(semesterRows_("draws", sem), email).map((r) => r["사용포인트"]);
  return pointBalance({ checks: checks.length - bonuses, bonuses: bonuses, proofs: proofs }, settings, spent);
}

/* ───────── 오늘 (매일 챌린지) ───────── */

/** 지금 시각. 테스트에서 바꿔 끼울 수 있게 함수로 둔다. */
function now_() {
  return Date.now();
}

/** 내 오늘 체크기록 줄 (시트가 날짜 칸을 날짜 형식으로 바꿔 저장했어도 읽는다). */
function myDayChecks_(rows, email, day) {
  return mine_(rows, email).filter((r) => dayText_(r["날짜"]) === day);
}

function today_(req, student, settings) {
  const sem = semesterOf_(settings);
  const day = dayKeyKST(now_());
  const mine = myDayChecks_(semesterRows_("checks", sem), student.email, day);
  const done = {};
  mine.forEach((r) => { done[String(r["챌린지ID"]).trim()] = true; });
  const items = activeDaily(rows_("daily")).map((i) => Object.assign({}, i, { done: Boolean(done[i.id]) }));
  const doneCount = items.filter((i) => i.done).length;
  const checkPoints = Number(settings["매일 체크 포인트"]) || 0;
  const bonusPoints = Number(settings["모두 체크 보너스"]) || 0;
  const bonuses = mine.filter((r) => String(r["챌린지ID"]) === ALL_DONE_ID).length;
  return {
    ok: true,
    day: day,
    items: items,
    done: doneCount,
    total: items.length,
    complete: items.length > 0 && doneCount === items.length,
    checkPoints: checkPoints,
    bonusPoints: bonusPoints,
    todayPoints: (mine.length - bonuses) * checkPoints + bonuses * bonusPoints,
    points: myPoints_(student.email, settings),
  };
}

/** 체크를 켜고 끈다. 그날 모두 체크하면 보너스 줄(챌린지ID "모두체크")을 한 번 더한다. */
function check_(req, student, settings) {
  const items = activeDaily(rows_("daily"));
  const item = items.find((i) => i.id === String(req.challengeId || "").trim());
  if (!item) return failObj_("NO_CHALLENGE");

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sem = semesterOf_(settings);
    const day = dayKeyKST(now_());
    const t = table_("checks");
    const mine = myDayChecks_(t.rows.filter((r) => String(r["학기"]) === sem), student.email, day);
    const same = mine.filter((r) => String(r["챌린지ID"]).trim() === item.id);
    const bonusRows = mine.filter((r) => String(r["챌린지ID"]) === ALL_DONE_ID);

    if (same.length) {
      // 취소: 이미 뽑기에 쓴 포인트까지 되돌릴 수는 없다.
      const lose = same.length * (Number(settings["매일 체크 포인트"]) || 0) + bonusRows.length * (Number(settings["모두 체크 보너스"]) || 0);
      if (myPoints_(student.email, settings).balance - lose < 0) return failObj_("POINTS_SPENT");
      deleteRows_(t.sheet, same.concat(bonusRows));
    } else {
      const row = { "학기": sem, "날짜": day, "이메일": student.email, "챌린지ID": item.id, "시각": new Date() };
      t.sheet.appendRow(rowFromObject(t.header, row));
      const done = {};
      mine.forEach((r) => { done[String(r["챌린지ID"]).trim()] = true; });
      done[item.id] = true;
      if (!bonusRows.length && items.every((i) => done[i.id])) {
        t.sheet.appendRow(rowFromObject(t.header, Object.assign({}, row, { "챌린지ID": ALL_DONE_ID })));
      }
    }
    return today_(req, student, settings);
  } finally {
    lock.releaseLock();
  }
}

/* ───────── 미션 ───────── */

const PROOF_FOLDER_KEY = "PROOF_FOLDER_ID";

function missions_(req, student, settings) {
  const done = {};
  mine_(semesterRows_("proofs", semesterOf_(settings)), student.email).forEach((r) => { done[String(r["미션ID"])] = true; });
  const list = activeMissions(rows_("missions")).map((m) => Object.assign({}, m, { done: Boolean(done[m.id]) }));
  return { ok: true, missions: list, points: myPoints_(student.email, settings), missionPoints: Number(settings["미션 인증 포인트"]) || 0 };
}

function submitProof_(req, student, settings) {
  const mission = activeMissions(rows_("missions")).find((m) => m.id === String(req.missionId || ""));
  if (!mission) return failObj_("NO_MISSION");
  const problem = checkProof(mission.method, req.content);
  if (problem) return failObj_(problem);
  const content = String(req.content).trim();

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sem = semesterOf_(settings);
    const already = mine_(semesterRows_("proofs", sem), student.email).some((r) => String(r["미션ID"]) === mission.id);
    if (already) return failObj_("ALREADY_DONE");

    let text = content;
    let fileId = "";
    if (mission.method === "사진") {
      const m = content.match(/^data:(image\/(jpeg|png));base64,(.+)$/);
      const name = `${sem}_${mission.id}_${Utilities.getUuid().slice(0, 8)}.${m[2] === "png" ? "png" : "jpg"}`;
      fileId = proofFolder_().createFile(Utilities.newBlob(Utilities.base64Decode(m[3]), m[1], name)).getId();
      text = "";
    }
    append_("proofs", { "학기": sem, "이메일": student.email, "미션ID": mission.id, "종류": mission.method, "내용": text, "파일ID": fileId, "시각": new Date() });
    return { ok: true, points: myPoints_(student.email, settings) };
  } finally {
    lock.releaseLock();
  }
}

/** 인증 사진을 모아 두는 선생님 드라이브 폴더. 없으면 만든다 (공유하지 않는다). */
function proofFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty(PROOF_FOLDER_KEY);
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) { /* 지워졌으면 새로 만든다 */ }
  }
  const folder = DriveApp.createFolder("챌린지보드 인증사진");
  props.setProperty(PROOF_FOLDER_KEY, folder.getId());
  return folder;
}

/** 같은 반 인증 모음 (최신 60개). 이메일은 내보내지 않는다. */
function gallery_(req, student, settings) {
  const names = {};
  rows_("roster").forEach((r) => { names[normalizeEmail(r["이메일"])] = String(r["이름"] || "").trim(); });
  const missionNames = {};
  rows_("missions").forEach((r) => { missionNames[String(r["ID"]).trim()] = String(r["이름"] || ""); });
  const items = semesterRows_("proofs", semesterOf_(settings)).slice(-60).reverse().map((r) => {
    const email = normalizeEmail(r["이메일"]);
    const time = r["시각"];
    return {
      name: names[email] || "(명단에서 빠진 학생)",
      mine: email === student.email,
      missionName: missionNames[String(r["미션ID"])] || String(r["미션ID"]),
      kind: String(r["종류"]),
      content: String(r["내용"] || ""),
      fileId: String(r["파일ID"] || ""),
      time: time instanceof Date ? Utilities.formatDate(time, "Asia/Seoul", "MM.dd HH:mm") : String(time || ""),
    };
  });
  return { ok: true, items: items };
}

/** 인증 사진 한 장. 미션인증 기록에 있는 파일만 연다 (선생님 드라이브의 다른 파일은 열 수 없게). */
function proofImage_(req) {
  const fileId = String(req.fileId || "");
  if (!fileId || !rows_("proofs").some((r) => String(r["파일ID"]) === fileId)) return failObj_("NOT_FOUND");
  let blob;
  try { blob = DriveApp.getFileById(fileId).getBlob(); } catch (e) { return failObj_("NOT_FOUND"); }
  return { ok: true, dataUrl: `data:${blob.getContentType()};base64,${Utilities.base64Encode(blob.getBytes())}` };
}

/* ───────── 보석 ───────── */

function myGemKeys_(email, settings) {
  return mine_(semesterRows_("draws", semesterOf_(settings)), email).map((r) => String(r["보석"]));
}

function gems_(req, student, settings) {
  const odds = gemOdds(settings);
  return {
    ok: true,
    ready: Boolean(odds),
    odds: odds || [],
    cost: Number(settings["보석 뽑기 비용"]) || 0,
    points: myPoints_(student.email, settings),
    summary: gemSummary(odds, myGemKeys_(student.email, settings)),
  };
}

/** 뽑기. 보석과 비용은 화면이 보낸 값을 쓰지 않고 서버에서 정한다. */
function draw_(req, student, settings) {
  const odds = gemOdds(settings);
  if (!odds) return failObj_("GEMS_NOT_READY");
  const cost = Number(settings["보석 뽑기 비용"]) || 0;

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (myPoints_(student.email, settings).balance < cost) return failObj_("NOT_ENOUGH_POINTS");
    const gem = pickGem(odds, random_());
    append_("draws", { "학기": semesterOf_(settings), "이메일": student.email, "보석": gem.key, "점수": gem.score, "사용포인트": cost, "시각": new Date() });
    return {
      ok: true,
      gem: gem,
      points: myPoints_(student.email, settings),
      summary: gemSummary(odds, myGemKeys_(student.email, settings)),
    };
  } finally {
    lock.releaseLock();
  }
}

/** 난수. 테스트에서 바꿔 끼울 수 있게 함수로 둔다. */
function random_() {
  return Math.random();
}

/* ───────── 시트 읽기·쓰기 (열은 제목 이름으로 찾는다) ───────── */

/** 없어도 되는 열. 나머지 제목은 시트에 꼭 있어야 한다. */
const OPTIONAL_COLUMNS = ["메모", "설명"];

/** SHEETS의 탭 하나를 제목으로 읽는다: { sheet, header, rows }. 꼭 필요한 열이 없으면 오류를 던진다. */
function table_(key) {
  const def = SHEETS[key];
  const sh = sheet_(def.name);
  const need = def.header.filter((h) => OPTIONAL_COLUMNS.indexOf(h) === -1);
  const t = readTable(sh.getDataRange().getValues(), need);
  if (t.missing.length) {
    const err = new Error(`"${def.name}" 탭에 열이 없음: ${t.missing.join(", ")}`);
    err.userCode = "SHEET_COLUMN_MISSING";
    err.userMessage = `시트 "${def.name}" 탭에 "${t.missing.join('", "')}" 열이 없어요. 선생님께 알려 주세요. (열 이름은 첫 줄에 있어야 해요)`;
    throw err;
  }
  return { sheet: sh, header: t.header, rows: t.rows };
}

function rows_(key) {
  return table_(key).rows;
}

/** 한 줄 더하기. 값은 시트의 제목 순서에 맞춰 넣는다. */
function append_(key, obj) {
  const t = table_(key);
  t.sheet.appendRow(rowFromObject(t.header, obj));
}

/** 줄 지우기. 아래 줄부터 지워야 위 줄 번호가 밀리지 않는다. */
function deleteRows_(sh, rows) {
  rows.map((r) => r._row).sort((a, b) => b - a).forEach((n) => sh.deleteRow(n));
}

/** 날짜 칸 값을 YYYY-MM-DD 글자로. 구글 시트가 글자를 날짜 형식으로 바꿔 저장한 경우도 읽는다. */
function dayText_(v) {
  if (Object.prototype.toString.call(v) === "[object Date]") {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const tz = ss.getSpreadsheetTimeZone ? ss.getSpreadsheetTimeZone() : "Asia/Seoul";
    return Utilities.formatDate(v, tz, "yyyy-MM-dd");
  }
  return String(v || "").trim();
}

function fetchTokenInfo_(idToken) {
  if (!idToken) return null;
  const res = UrlFetchApp.fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(idToken), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) return null;
  try { return JSON.parse(res.getContentText()); } catch (e) { return null; }
}

/** 설정 탭: "항목" 열의 이름 → "값" 열의 값. */
function readSettings_() {
  const out = {};
  rows_("settings").forEach((r) => {
    const k = String(r["항목"] || "").trim();
    if (k) out[k] = r["값"];
  });
  return out;
}

function removeExpiredSessions_(now) {
  const t = table_("sessions");
  deleteRows_(t.sheet, t.rows.filter((r) => !isSessionValid(r["만료(ms)"], now)));
}

function sheet_(name) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw new Error(`"${name}" 탭이 없어요. 시트 메뉴에서 "챌린지보드 → 처음 설정"을 실행해 주세요.`);
  return sh;
}

function sha256_(text) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return bytes.map((b) => ((b + 256) % 256).toString(16).padStart(2, "0")).join("");
}

function failObj_(code) {
  return { ok: false, code: code, message: MESSAGES[code] || MESSAGES.SERVER_ERROR };
}

function fail_(code) {
  return json_(failObj_(code));
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
