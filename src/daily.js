// 오늘 탭 화면 계산. 서버(gas/Code.js의 today·check)가 준 답을 화면 값으로 바꾼다.
// 날짜, 체크 여부, 포인트의 최종 판정은 서버가 한다.

const WEEKDAYS = "일월화수목금토";

/** 서버 날짜(YYYY-MM-DD)를 "2026.11.27 (금)"으로. 날짜가 없으면 "오늘". */
export function dateTitle(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day || "");
  if (!m) return "오늘";
  const [, y, mo, d] = m;
  const weekday = WEEKDAYS[new Date(Number(y), Number(mo) - 1, Number(d)).getDay()];
  return `${y}.${mo}.${d} (${weekday})`;
}

/** 서버 답 → 화면에 쓸 값. */
export function todayView(res) {
  const total = res.total ?? res.items.length;
  const done = res.done ?? res.items.filter((i) => i.done).length;
  const complete = total > 0 && done === total;
  let nextGoal;
  if (!total) nextGoal = "선생님이 아직 매일 항목을 정하지 않았어요";
  else if (complete) nextGoal = "오늘의 보물을 모두 찾았어요! 🏴‍☠️";
  else nextGoal = `금화 ${total - done}개 남음`;
  return {
    pct: total ? Math.round((done / total) * 100) : 0,
    doneText: `${done} / ${total}`,
    todayPoints: `+${res.todayPoints ?? 0}`,
    balance: res.points?.balance ?? 0,
    bonusPoints: res.bonusPoints ?? 0,
    complete,
    nextGoal,
    items: res.items.map((i) => ({ id: i.id, name: i.name, emoji: i.emoji, on: Boolean(i.done), pts: `+${res.checkPoints ?? 0}` })),
  };
}

/** 서버 답을 기다리는 동안 보여 줄 임시 답: 한 항목만 뒤집고 포인트를 서버와 같은 규칙으로 다시 센다. */
export function toggleLocal(res, id) {
  if (!res.items.some((i) => i.id === id)) return res;
  const cp = res.checkPoints ?? 0;
  const bp = res.bonusPoints ?? 0;
  const pointsOf = (r) => r.done * cp + (r.complete ? bp : 0);

  const items = res.items.map((i) => (i.id === id ? { ...i, done: !i.done } : { ...i }));
  const done = items.filter((i) => i.done).length;
  const next = { ...res, items, done, total: items.length, complete: items.length > 0 && done === items.length };
  next.todayPoints = pointsOf(next);
  const diff = next.todayPoints - pointsOf(res);
  const p = res.points ?? { earned: 0, spent: 0, balance: 0 };
  next.points = { ...p, earned: (p.earned ?? 0) + diff, balance: (p.balance ?? 0) + diff };
  return next;
}
