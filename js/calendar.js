// 구글 캘린더 읽기 (Apps Script를 거친다. apps-script/Code.gs 참고)
// - 주소에는 열쇠가 들어 있으므로 화면, 로그, 저장소에 남기지 않는다. Supabase의 calendar_links(본인만 읽음)에만 둔다.
// - 받는 것은 제목, 시간, 장소, 일정 ID뿐이다.

const WEB_APP = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;
const KEY = /^[A-Za-z0-9]{32,128}$/;
const TIME = /^\d\d:\d\d$/;
const TIMEOUT = 20000;

export class CalendarError extends Error {
  // kind: 'key'(열쇠가 틀림) | 'bad'(주소가 틀렸거나 배포가 사라짐) | 'network'(잠깐 연결이 안 됨)
  constructor(kind) { super(kind); this.kind = kind; }
}

// Apps Script의 웹 앱 URL과 열쇠를 하나의 주소로 합친다. 모양이 틀리면 null.
export function buildFeedUrl(webAppUrl, key) {
  const url = String(webAppUrl ?? '').trim().replace(/[?#].*$/, '');
  const k = String(key ?? '').trim();
  return WEB_APP.test(url) && KEY.test(k) ? `${url}?key=${k}` : null;
}

const clean = (s, max) => {
  const t = typeof s === 'string' ? s.trim().slice(0, max) : '';
  return t || null;
};

// 그날의 구글 일정을 받아 온다.
export async function fetchGoogleDay(feedUrl, date, { fetchImpl = fetch } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT);
  try {
    let res;
    try {
      res = await fetchImpl(`${feedUrl}&date=${encodeURIComponent(date)}`, { signal: ctrl.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
    } catch {
      throw new CalendarError('network');
    }
    if (res.status === 404) throw new CalendarError('bad');
    if (!res.ok) throw new CalendarError('network');
    let body;
    try { body = await res.json(); } catch { throw new CalendarError('bad'); } // 배포가 지워지면 JSON이 아닌 안내 페이지가 온다
    if (body?.error === 'key') throw new CalendarError('key');
    if (!Array.isArray(body?.events)) throw new CalendarError('bad');
    const seen = new Set();
    const out = [];
    for (const e of body.events) {
      const id = clean(e?.id, 1024);
      const title = clean(e?.title, 300);
      if (!id || !title || seen.has(id)) continue;
      seen.add(id);
      out.push({ id, title, time: TIME.test(e?.time ?? '') ? e.time : null, location: clean(e?.location, 300) });
    }
    return out;
  } finally {
    clearTimeout(timer);
  }
}

// 저장된 구글 일정(local)과 지금 구글 일정(remote)을 비교해 할 일을 정한다.
// - 구글에서 바뀐 제목, 시간, 장소는 따라간다.
// - 구글에서 사라진 일정은 지운다. 단, 메모를 남긴 일정은 회고 기록이라 남긴다.
export function planSync(local, remote) {
  const byId = new Map(local.map((e) => [e.google_event_id, e]));
  const inserts = [];
  const updates = [];
  for (const r of remote) {
    const l = byId.get(r.id);
    if (!l) { inserts.push(r); continue; }
    byId.delete(r.id);
    const patch = {};
    if (l.title !== r.title) patch.title = r.title;
    if ((l.time ? l.time.slice(0, 5) : null) !== r.time) patch.time = r.time;
    if ((l.location ?? null) !== r.location) patch.location = r.location;
    if (Object.keys(patch).length) updates.push({ id: l.id, patch });
  }
  const deletes = [...byId.values()].filter((l) => !(l.note && l.note.trim())).map((l) => l.id);
  return { inserts, updates, deletes };
}
