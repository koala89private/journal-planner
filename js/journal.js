// 일기 자동 저장.
// - 글자를 칠 때마다 이 기기(localStorage)에 임시 저장하고, 잠시 멈추면 Supabase에 올린다.
// - 연결이 끊기면 임시 저장만 해 두고, 다시 연결되면 올린다.
// - 마지막으로 읽은 뒤 다른 기기에서 고쳤으면 덮어쓰지 않고 두 글을 함께 보여 준다.
//   (updated_at이 읽을 때와 같을 때만 고치는 방식으로 확인한다)

const SAVE_DELAY = 800;
const RETRY_DELAY = 15000;
const COLUMNS = 'id, body, keyword_id, updated_at';
const EMPTY = { body: '', keyword_id: null, updated_at: null };

const same = (a, b) => a.body === b.body && (a.keyword_id ?? null) === (b.keyword_id ?? null);

export function createJournal({ db, text, status, conflict, onKeyword }) {
  let s = null; // 지금 열려 있는 날의 상태

  const draftKey = () => `journal-draft:${s.userId}:${s.date}`;
  const current = () => ({ body: text.value, keyword_id: s.keyword_id });
  const readDraft = () => { try { return JSON.parse(localStorage.getItem(draftKey())); } catch { return null; } };
  const writeDraft = () => { try { localStorage.setItem(draftKey(), JSON.stringify({ ...current(), base: s.base })); } catch { /* 저장 공간이 없으면 서버 저장만 한다 */ } };
  const clearDraft = () => localStorage.removeItem(draftKey());

  function say(msg) { status.textContent = msg; }

  function setFields(v) {
    text.value = v.body ?? '';
    s.keyword_id = v.keyword_id ?? null;
    onKeyword(s.keyword_id);
  }

  function showConflict(theirs) {
    s.conflict = theirs;
    conflict.text.textContent = theirs.body || '(비어 있음)';
    conflict.box.hidden = false;
    say('');
  }

  function hideConflict() {
    if (s) s.conflict = null;
    conflict.box.hidden = true;
  }

  function schedule(delay = SAVE_DELAY) {
    clearTimeout(s.timer);
    s.timer = setTimeout(save, delay);
  }

  async function readServer() {
    const { data, error } = await db.from('journals').select(COLUMNS).eq('date', s.date).maybeSingle();
    if (error) throw error;
    return data;
  }

  // 저장이 거절됐을 때: 서버 글이 우리 글과 같으면 그대로 받아들이고, 다르면 둘 다 보여 준다.
  async function checkConflict(ctx) {
    let row;
    try { row = await readServer(); } catch { if (ctx === s) { failed(); } return; }
    if (ctx !== s) return;
    if (row && same(row, current())) {
      s.base = row.updated_at; s.saved = row; clearDraft(); say('저장했어요');
      return;
    }
    showConflict(row ?? EMPTY);
  }

  function failed() {
    say(navigator.onLine === false
      ? '인터넷이 연결되지 않아 이 기기에 보관해 두었어요. 연결되면 올릴게요.'
      : '저장하지 못해 이 기기에 보관해 두었어요. 잠시 뒤 다시 올릴게요.');
    schedule(RETRY_DELAY);
  }

  async function save() {
    if (!s) return;
    clearTimeout(s.timer);
    if (s.conflict) return;
    if (s.inflight) { s.again = true; return s.inflight; }
    const ctx = s;
    const sent = current();
    if (same(sent, s.saved)) { clearDraft(); return; }
    say('저장하는 중이에요');
    const request = s.base === null
      ? db.from('journals').insert({ date: s.date, ...sent }).select(COLUMNS)
      : db.from('journals').update(sent).eq('date', s.date).eq('updated_at', s.base).select(COLUMNS);
    ctx.inflight = Promise.resolve(request).catch((error) => ({ error }));
    const res = await ctx.inflight;
    ctx.inflight = null;
    if (ctx !== s) return;
    if (res.error) {
      if (res.error.code === '23505') return checkConflict(ctx); // 그사이 다른 기기가 이 날 일기를 만들었다
      return failed();
    }
    if (!res.data?.length) return checkConflict(ctx); // 그사이 다른 기기가 고쳤다
    const row = res.data[0];
    s.base = row.updated_at;
    s.saved = row;
    if (same(current(), row)) { clearDraft(); say('저장했어요'); } else writeDraft();
    if (s.again || !same(current(), row)) { s.again = false; schedule(); }
  }

  text.addEventListener('input', () => {
    if (!s) return;
    writeDraft();
    if (!s.conflict) { say(''); schedule(); }
  });

  conflict.merge.addEventListener('click', () => {
    const theirs = s.conflict;
    const mine = current();
    const body = [mine.body.trimEnd(), theirs.body.trimEnd()].filter(Boolean).join('\n\n');
    s.base = theirs.updated_at;
    s.saved = theirs;
    hideConflict();
    setFields({ body, keyword_id: mine.keyword_id ?? theirs.keyword_id });
    writeDraft();
    save();
  });
  conflict.mine.addEventListener('click', () => {
    const theirs = s.conflict;
    s.base = theirs.updated_at;
    s.saved = theirs;
    hideConflict();
    writeDraft();
    save();
  });
  conflict.theirs.addEventListener('click', () => {
    const theirs = s.conflict;
    s.base = theirs.updated_at;
    s.saved = theirs;
    hideConflict();
    setFields(theirs);
    clearDraft();
    say('');
  });

  window.addEventListener('online', () => { if (s && !s.conflict) save(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && s) save(); });

  return {
    // 날을 연다. row는 서버에서 읽은 일기(없으면 null).
    open(userId, date, row) {
      if (s) clearTimeout(s.timer);
      s = { userId, date, base: row?.updated_at ?? null, saved: row ?? EMPTY, keyword_id: null, timer: 0, inflight: null, again: false, conflict: null };
      hideConflict();
      say('');
      const draft = readDraft();
      if (draft && !same(draft, s.saved)) {
        setFields(draft);
        if ((draft.base ?? null) === s.base) schedule(0); // 서버가 그대로면 못 올린 글을 마저 올린다
        else showConflict(row ?? EMPTY);
      } else {
        if (draft) clearDraft();
        setFields(s.saved);
      }
    },
    setKeyword(id) {
      if (!s) return;
      s.keyword_id = id;
      onKeyword(id);
      writeDraft();
      if (!s.conflict) schedule(0);
    },
    // 다른 날로 가거나 하루를 마칠 때 남은 글을 바로 올린다.
    async flush() {
      if (!s) return true;
      if (s.inflight) await s.inflight;
      await save();
      return !s.conflict && same(current(), s.saved);
    },
    close() { if (s) clearTimeout(s.timer); s = null; text.value = ''; hideConflict(); say(''); },
  };
}
