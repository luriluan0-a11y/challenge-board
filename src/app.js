// 화면 연결. 계산은 daily.js·game.js, 저장은 서버(gas/)에 맡기고 여기서는 그리기와 클릭 처리만 한다.
// 매일 체크와 포인트는 서버(시트 "체크기록")에 저장한다. 브라우저에는 로그인 세션만 저장한다.
import { dayKey } from "./core.js";
import { callApi, loadSession, saveSession, clearSession, loginStep } from "./auth.js";
import { API_URL, GOOGLE_CLIENT_ID } from "./config.js";
import { fitSize, gemSlots, drawState, proofForm } from "./game.js";
import { todayView, toggleLocal, dateTitle } from "./daily.js";

const $ = (id) => document.getElementById(id);

let storage;
try { storage = window.localStorage; } catch { storage = null; }
if (!storage) showBanner("이 브라우저는 로그인을 기억하지 못해요 (사생활 보호 모드 등). 체크는 서버에 저장돼요.");

function showBanner(text) {
  const b = $("banner");
  b.textContent = text;
  b.hidden = false;
}

/* ───────── 오늘 탭 (서버) ───────── */
let daily = null;   // 서버가 준 마지막 today 답 (또는 답을 기다리는 동안의 임시 답)
let pending = 0;    // 보내는 중인 체크 요청 수
let checkQueue = Promise.resolve(); // 체크 요청은 누른 순서대로 하나씩 보낸다

const localDay = () => dayKey(new Date(), 4); // 서버와 같은 규칙: 새벽 4시에 하루가 바뀜

function setWallet(points) {
  if (!points) return;
  $("earned").textContent = Number(points.earned || 0).toLocaleString("ko-KR");
}

async function loadToday() {
  if (pending) return;
  const res = await authed({ action: "today" });
  if (pending) return; // 기다리는 동안 체크를 눌렀으면 그 답을 따른다
  if (!res.ok) { setMsg("todayMsg", res.message); if (!daily) renderLoading(res.message); return; }
  setMsg("todayMsg", "");
  daily = res;
  render();
}

function onCheck(id) {
  if (!daily) return;
  const wasComplete = daily.complete;
  daily = toggleLocal(daily, id);
  render();
  if (!wasComplete && daily.complete) celebrate();
  pending++;
  checkQueue = checkQueue.then(async () => {
    let res;
    try { res = await authed({ action: "check", challengeId: id }); }
    catch { res = { ok: false, message: "서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요." }; }
    pending--;
    if (res.ok) {
      setMsg("todayMsg", "");
      if (!pending) { daily = res; render(); }
    } else {
      setMsg("todayMsg", res.message);
      if (!pending) loadToday(); // 화면을 서버 기록으로 되돌린다
    }
  });
}

function celebrate() {
  const box = $("celebrate");
  $("bonusPts").textContent = daily?.bonusPoints ?? 0;
  box.hidden = false;
  clearTimeout(celebrate.timer);
  celebrate.timer = setTimeout(() => { box.hidden = true; }, 2200);
}
$("celebrate").addEventListener("click", () => { $("celebrate").hidden = true; });

function renderLoading(text = "오늘 항목을 불러오는 중…") {
  const list = $("items");
  list.replaceChildren();
  const li = document.createElement("li");
  li.className = "loading-card";
  li.textContent = text;
  list.appendChild(li);
}

function render() {
  $("dateTitle").textContent = dateTitle(daily?.day);
  if (!daily) { renderLoading(); return; }

  const v = todayView(daily);
  $("pct").textContent = `${v.pct}%`;
  $("doneText").textContent = v.doneText;
  $("todayPoints").textContent = v.todayPoints;
  $("myPoints").textContent = v.balance.toLocaleString("ko-KR");
  $("nextGoal").textContent = v.nextGoal;
  $("stamp").hidden = !v.complete;
  $("stampEmpty").hidden = v.complete;
  $("stampBox").classList.toggle("done", v.complete);
  $("itemCount").textContent = `${v.items.length}개`;
  setWallet(daily.points);

  renderCoins(v.items);
  renderItems(v.items);
}

/* 탁자 위 금화: 항목 하나에 금화 하나, 체크하면 금화가 뒤집혀 금색이 된다 */
function renderCoins(items) {
  const box = $("coins");
  box.replaceChildren();
  for (const item of items) {
    const c = document.createElement("span");
    c.className = item.on ? "coin on" : "coin";
    c.textContent = item.emoji;
    c.title = `${item.name}${item.on ? " (완료)" : ""}`;
    box.appendChild(c);
  }
}

function renderItems(items) {
  const list = $("items");
  list.replaceChildren();
  if (!items.length) { renderLoading("선생님이 아직 매일 항목을 정하지 않았어요."); return; }
  for (const item of items) {
    const li = document.createElement("li");
    li.className = "item";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "check";
    btn.setAttribute("aria-pressed", String(item.on));
    btn.innerHTML = '<span class="emo"></span><span class="txt"><span class="name"></span><span class="meta"></span></span><span class="pts"></span><span class="box" aria-hidden="true"></span>';
    btn.querySelector(".emo").textContent = item.emoji;
    btn.querySelector(".name").textContent = item.name;
    btn.querySelector(".meta").textContent = item.on ? "완료" : "체크하기";
    btn.querySelector(".pts").textContent = item.pts;
    btn.querySelector(".box").textContent = item.on ? "✓" : "";
    btn.addEventListener("click", () => onCheck(item.id));
    li.appendChild(btn);
    list.appendChild(li);
  }
}

/* 탭 */
function go(name) {
  document.querySelectorAll(".tab").forEach((t) => { t.hidden = t.dataset.tab !== name; });
  document.querySelectorAll(".tabs button").forEach((b) => {
    if (b.dataset.go === name) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  moveIndicator();
  window.scrollTo(0, 0);
  if (name === "today") loadToday();
  if (name === "missions") loadMissions();
  if (name === "rewards") loadGems();
}
document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => go(b.dataset.go)));

/* 현재 탭 아래 파란 막대 */
function moveIndicator() {
  const active = document.querySelector('.tabs button[aria-current="page"]');
  const bar = $("tabIndicator");
  if (!active || !bar) return;
  const nav = active.parentElement.getBoundingClientRect();
  const r = active.getBoundingClientRect();
  bar.style.left = `${r.left - nav.left + r.width / 2 - bar.offsetWidth / 2}px`;
}
window.addEventListener("resize", moveIndicator);

/* 날짜가 바뀌면(새벽 4시) 서버에서 새 날을 받아 온다 */
function checkDayChange() {
  if (document.body.classList.contains("locked")) return;
  if (daily && localDay() !== daily.day) loadToday();
}
setInterval(checkDayChange, 60 * 1000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkDayChange(); });

render();

/* ───────── 로그인 ───────── */
// 확인 중 → (세션이 살아 있으면) 보드 / (아니면) 구글 로그인 → 처음이면 이름 입력 → 보드
const api = (body) => callApi((...a) => fetch(...a), API_URL, body);
let pendingIdToken = null; // 이름을 물을 때 다시 보낼 구글 토큰 (약 1시간 유효)

function showPane(name, message = "") {
  $("paneLoading").hidden = name !== "loading";
  $("paneLogin").hidden = name !== "login";
  $("paneName").hidden = name !== "name";
  if (name === "login") { $("loginMsg").textContent = message; renderGoogleButton(); }
  if (name === "name") {
    if (message) $("nameLead").textContent = message;
    $("nameMsg").textContent = "";
    $("nameInput").focus();
  }
}

function enterBoard(student, semester) {
  $("meName").textContent = student?.name ?? "";
  $("meEmail").textContent = student?.email ?? "";
  $("meSemester").textContent = semester ? `${semester} 학기` : "";
  document.body.classList.remove("locked");
  render();
  moveIndicator();
  loadToday();
}

function apply(step, { fromName = false } = {}) {
  if (step.screen === "board") {
    if (step.session) saveSession(storage, step.session);
    pendingIdToken = null;
    enterBoard(step.student, step.semester);
  } else if (step.screen === "name") {
    if (fromName) $("nameMsg").textContent = step.message;
    else showPane("name", step.message);
  } else {
    pendingIdToken = null;
    showPane("login", step.message);
  }
}

async function onGoogleCredential({ credential }) {
  pendingIdToken = credential;
  showPane("loading");
  apply(loginStep(await api({ action: "login", idToken: credential })));
}

$("paneName").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("nameInput").value.trim();
  if (!name || !pendingIdToken) return;
  const btn = $("nameSubmit");
  btn.disabled = true;
  try {
    apply(loginStep(await api({ action: "login", idToken: pendingIdToken, name })), { fromName: true });
  } finally { btn.disabled = false; }
});
$("nameBack").addEventListener("click", () => { pendingIdToken = null; showPane("login"); });

$("logoutBtn").addEventListener("click", async () => {
  const session = loadSession(storage);
  clearSession(storage);
  try { window.google?.accounts.id.disableAutoSelect(); } catch { /* 없어도 된다 */ }
  document.body.classList.add("locked");
  showPane("login", "로그아웃했어요.");
  if (session) api({ action: "logout", session });
});

/* 구글 로그인 버튼: 라이브러리가 늦게 오면 올 때까지 기다린다 */
let googleReady = false;
function renderGoogleButton() {
  const box = $("googleBtn");
  if (!window.google?.accounts?.id) {
    box.textContent = "구글 로그인 버튼을 불러오는 중…";
    clearTimeout(renderGoogleButton.timer);
    renderGoogleButton.timer = setTimeout(renderGoogleButton, 300);
    return;
  }
  if (!googleReady) {
    window.google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: onGoogleCredential, ux_mode: "popup" });
    googleReady = true;
  }
  box.textContent = "";
  window.google.accounts.id.renderButton(box, { theme: "filled_black", size: "large", shape: "pill", text: "signin_with", locale: "ko", width: 260 });
}

async function start() {
  const session = loadSession(storage);
  if (!session) { showPane("login"); return; }
  showPane("loading");
  const res = await api({ action: "me", session });
  if (res.ok) { enterBoard(res.student, res.semester); return; }
  if (res.code === "SESSION_EXPIRED") clearSession(storage);
  showPane("login", res.code === "SESSION_EXPIRED" ? "" : res.message);
}
start();

/* ───────── 서버 요청 (로그인한 학생) ───────── */
// 세션을 붙여 보낸다. 세션이 끝났으면 로그인 화면으로 돌아간다.
async function authed(body) {
  const res = await api({ ...body, session: loadSession(storage) });
  if (!res.ok && res.code === "SESSION_EXPIRED") {
    clearSession(storage);
    document.body.classList.add("locked");
    showPane("login", res.message);
  }
  return res;
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function setMsg(id, text, ok = false) {
  const m = $(id);
  m.textContent = text || "";
  m.classList.toggle("ok", ok);
}

/* ───────── 미션 탭 ───────── */
let missionsBusy = false;

async function loadMissions() {
  if (missionsBusy) return;
  missionsBusy = true;
  try {
    const [m, g] = await Promise.all([authed({ action: "missions" }), authed({ action: "gallery" })]);
    if (!m.ok) { setMsg("missionMsg", m.message); return; }
    $("mPoints").textContent = m.points.balance;
    setWallet(m.points);
    $("mEach").textContent = `+${m.missionPoints}`;
    const done = m.missions.filter((x) => x.done).length;
    $("mCount").textContent = `${done} / ${m.missions.length} 완료`;
    renderMissions(m.missions);
    if (g.ok) renderGallery(g.items);
    else setMsg("missionMsg", g.message);
  } finally {
    missionsBusy = false;
  }
}

function renderMissions(list) {
  const box = $("missions");
  box.replaceChildren();
  if (!list.length) { box.appendChild(el("li", "empty-card", "아직 선생님이 등록한 미션이 없어요.")); return; }
  for (const m of list) {
    const li = el("li", m.done ? "mission done" : "mission");
    const head = el("div", "mission-head");
    head.append(el("h3", "", m.name), el("span", "method", m.method));
    li.appendChild(head);
    if (m.desc) li.appendChild(el("p", "", m.desc));
    if (m.done) {
      li.appendChild(el("span", "done-tag", "✓ 인증 완료"));
    } else {
      const open = el("button", "gold-btn open-btn", "인증하기");
      open.type = "button";
      open.addEventListener("click", () => { open.remove(); li.appendChild(buildProofForm(m)); });
      li.appendChild(open);
    }
    box.appendChild(li);
  }
}

function buildProofForm(mission) {
  const spec = proofForm(mission.method);
  const form = el("form", "proof-form");
  form.appendChild(el("p", "hint", spec.hint));
  const msg = el("p", "msg");
  msg.setAttribute("role", "alert");
  let input;
  let photoData = "";
  if (spec.input === "file") {
    input = el("input");
    input.type = "file";
    input.accept = "image/jpeg,image/png,image/*";
    const preview = el("img", "preview");
    preview.alt = "올릴 사진 미리 보기";
    preview.hidden = true;
    input.addEventListener("change", async () => {
      photoData = "";
      preview.hidden = true;
      msg.textContent = "";
      const file = input.files?.[0];
      if (!file) return;
      try {
        photoData = await shrinkPhoto(file);
        preview.src = photoData;
        preview.hidden = false;
      } catch { msg.textContent = "사진을 읽지 못했어요. 다른 사진을 골라 주세요."; }
    });
    form.append(input, preview);
  } else if (spec.input === "url") {
    input = el("input", "memo");
    input.type = "url";
    input.placeholder = "https://";
    form.appendChild(input);
  } else {
    input = el("textarea", "memo");
    input.maxLength = 1000;
    form.appendChild(input);
  }
  input.setAttribute("aria-label", `${mission.name} 인증`);

  const row = el("div", "row");
  const submit = el("button", "gold-btn", "올리기");
  submit.type = "submit";
  row.appendChild(submit);
  form.append(row, msg);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    msg.textContent = "";
    const content = spec.input === "file" ? photoData : input.value.trim();
    if (!content) { msg.textContent = spec.input === "file" ? "사진을 골라 주세요." : "내용을 넣어 주세요."; return; }
    submit.disabled = true;
    submit.textContent = "올리는 중…";
    const res = await authed({ action: "submitProof", missionId: mission.id, content });
    if (res.ok) {
      setMsg("missionMsg", `"${mission.name}" 인증 완료! 내 포인트 ${res.points.balance}`, true);
      loadMissions();
    } else {
      msg.textContent = res.message;
      submit.disabled = false;
      submit.textContent = "올리기";
    }
  });
  setTimeout(() => input.focus(), 0);
  return form;
}

/** 사진을 긴 쪽 1280px JPEG로 줄인다. 보내는 크기가 줄고, 사진 속 위치정보 같은 메타데이터도 빠진다. */
async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, fail) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = fail;
      i.src = url;
    });
    const { width, height } = fitSize(img.naturalWidth, img.naturalHeight, 1280);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d").drawImage(img, 0, 0, width, height);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const photoCache = new Map();

function renderGallery(items) {
  const box = $("gallery");
  box.replaceChildren();
  if (!items.length) { box.appendChild(el("div", "empty-card", "아직 올라온 인증이 없어요. 첫 번째로 인증해 보세요!")); return; }
  const photos = [];
  for (const it of items) {
    const card = el("article", it.mine ? "g-card mine" : "g-card");
    if (it.kind === "사진" && it.fileId) {
      const ph = el("div", "g-photo", "사진 불러오는 중…");
      card.appendChild(ph);
      photos.push({ ph, fileId: it.fileId, alt: `${it.name}의 ${it.missionName} 인증 사진` });
    }
    const body = el("div", "g-body");
    body.append(el("span", "who", it.mine ? `${it.name} (나)` : it.name), el("span", "what", it.missionName));
    if (it.kind === "링크" && /^https?:\/\//i.test(it.content)) {
      const a = el("a", "", it.content);
      a.href = it.content;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      body.appendChild(a);
    } else if (it.content) {
      body.appendChild(el("p", "text", it.content));
    }
    if (it.time) body.appendChild(el("time", "", it.time));
    card.appendChild(body);
    box.appendChild(card);
  }
  loadPhotos(photos);
}

/** 갤러리 사진을 세 장씩 차례로 불러온다 (사진마다 서버 요청이 하나씩 든다). */
async function loadPhotos(list) {
  const queue = [...list];
  const worker = async () => {
    while (queue.length) {
      const { ph, fileId, alt } = queue.shift();
      let src = photoCache.get(fileId);
      if (!src) {
        const res = await authed({ action: "proofImage", fileId });
        if (!res.ok) { ph.textContent = "사진을 불러오지 못했어요"; continue; }
        src = res.dataUrl;
        photoCache.set(fileId, src);
      }
      const img = el("img");
      img.alt = alt;
      img.src = src;
      ph.replaceChildren(img);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
}

/* ───────── 보석 탭 ───────── */
let gemInfo = null;

async function loadGems() {
  setMsg("gemMsg", "");
  const res = await authed({ action: "gems" });
  if (!res.ok) { setMsg("gemMsg", res.message); return; }
  gemInfo = res;
  renderGems();
}

function renderGems() {
  const { points, cost, ready, odds, summary } = gemInfo;
  $("gPoints").textContent = points.balance;
  setWallet(points);
  const st = drawState(points, cost, ready);
  const btn = $("drawBtn");
  btn.disabled = !st.enabled;
  btn.textContent = st.label;
  $("gemScore").textContent = `${summary.kinds} / 5종류 · ${summary.score}점`;
  $("completeBadge").hidden = !summary.complete;

  const shelf = $("gemShelf");
  shelf.replaceChildren();
  for (const s of gemSlots(odds, summary)) {
    const li = el("li", s.owned ? "gem-slot owned" : "gem-slot");
    li.append(el("span", "emo", s.emoji), el("span", "nm", s.name), el("span", "cnt", `${s.count}개`), el("span", "meta", `${s.score}점 · 확률 ${s.pct}%`));
    shelf.appendChild(li);
  }
}

$("drawBtn").addEventListener("click", async () => {
  const btn = $("drawBtn");
  btn.disabled = true;
  btn.textContent = "뽑는 중…";
  setMsg("gemMsg", "");
  const reveal = $("gemReveal");
  reveal.classList.remove("pop");
  reveal.classList.add("shake");
  $("revealEmo").textContent = "🎁";
  $("revealTxt").textContent = "두근두근…";
  const [res] = await Promise.all([authed({ action: "draw" }), new Promise((r) => setTimeout(r, 700))]);
  reveal.classList.remove("shake");
  if (!res.ok) {
    $("revealTxt").textContent = "포인트로 보석을 뽑아 보세요";
    setMsg("gemMsg", res.message);
    if (gemInfo) renderGems();
    return;
  }
  void reveal.offsetWidth; // 애니메이션을 처음부터 다시
  reveal.classList.add("pop");
  $("revealEmo").textContent = res.gem.emoji;
  $("revealTxt").textContent = `${res.gem.name}! (+${res.gem.score}점)`;
  gemInfo = { ...gemInfo, points: res.points, summary: res.summary };
  renderGems();
});
