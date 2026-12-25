// 오늘 화면: 아침(집중할 것, 주요 일정)과 저녁(돌아보기, 일정 메모, 일기).
import { todayStr, seoulHour, addDays, dayLabel } from './dates.js';
import { swap, openSheet, closeSheet } from './motion.js';
import { createJournal } from './journal.js';
import { buildFeedUrl, fetchGoogleDay, planSync, CalendarError } from './calendar.js';

const $ = (id) => document.getElementById(id);
const MAX_FOCUS = 3;
const RESULTS = [['done', '했어요'], ['partial', '조금 했어요'], ['missed', '못 했어요']];
const TITLES = { morning: ['오늘은 무엇에', '마음을 쓸까요'], evening: ['실제로는 어땠나요'] };
const SKY = { morning: '#CFE6EC', evening: '#2C3560' };
const PLANT = { yellow: '#e1', tulip: '#e2', white: '#e3' };

// 처음 로그인할 때 한 번만 저장하는 2027년 키워드. 이후에는 저장된 값을 읽는다.
const FIRST_KEYWORDS = [
  { year: 2027, name: '기여', flower: 'yellow', sort_order: 0 },
  { year: 2027, name: '결론부터', flower: 'tulip', sort_order: 1 },
  { year: 2027, name: '내가 먼저', flower: 'white', sort_order: 2 },
];

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof el[k] !== 'object') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const timeText = (t) => (t ? t.slice(0, 5) : '종일');
const EVENT_COLUMNS = 'id, time, title, note, source, location, google_event_id';
const SYNC_GAP = 60 * 1000; // 플래너로 돌아올 때는 1분에 한 번까지만 가져온다
const clock = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit', hourCycle: 'h23' });
const byTime = (a, b) => (a.time ?? '').localeCompare(b.time ?? '') || a.title.localeCompare(b.title);

export function createToday(db) {
  let userId = null;
  let keywords = [];
  let date = null;
  let mode = 'morning';
  let day = { focus: [], events: [] };
  let loadToken = 0;
  let feedUrl = null; // 구글 캘린더 주소(열쇠 포함). 화면에 보이지 않게 한다.
  let cal = { busy: false, lastAt: 0, problem: null }; // problem: null | 'key' | 'bad' | 'network'

  const journal = createJournal({
    db,
    text: $('diary'),
    status: $('diary-status'),
    conflict: { box: $('conflict'), text: $('conflict-text'), merge: $('conflict-merge'), mine: $('conflict-mine'), theirs: $('conflict-theirs') },
    onKeyword: renderDiaryKeywords,
  });

  const keywordById = (id) => keywords.find((k) => k.id === id);
  function keywordsFor(d) {
    const years = [...new Set(keywords.map((k) => k.year))].sort();
    const y = Number(d.slice(0, 4));
    const year = years.includes(y) ? y : (years.filter((v) => v < y).pop() ?? years[0]);
    return keywords.filter((k) => k.year === year);
  }

  function dot(k, small) {
    return h('span', { class: small ? 'dot small' : 'dot', dataset: { flower: k?.flower ?? 'none' }, 'aria-hidden': 'true' });
  }

  function status(msg, retry = false) {
    $('day-status').textContent = msg;
    $('day-retry').hidden = !retry;
  }

  // ---------- 그리기 ----------

  function renderScene() {
    const scene = $('day-scene');
    scene.dataset.mode = mode;
    const [a, b] = TITLES[mode];
    $('day-title').replaceChildren(a, ...(b ? [h('br'), b] : []));
    $('day-label').textContent = dayLabel(date);
    const isToday = date === todayStr();
    $('next-day').disabled = isToday;
    $('to-today').hidden = isToday;
    $('mode-morning').setAttribute('aria-pressed', String(mode === 'morning'));
    $('mode-evening').setAttribute('aria-pressed', String(mode === 'evening'));
    $('morning').hidden = mode !== 'morning';
    $('evening').hidden = mode !== 'evening';
    document.querySelector('meta[name=theme-color]').content = SKY[mode];
    // 저녁 하늘: "했어요"는 그 키워드의 꽃, "조금 했어요"는 새싹
    const NS = 'http://www.w3.org/2000/svg';
    const plants = day.focus.filter((f) => f.result === 'done' || f.result === 'partial').map((f, i) => {
      const use = document.createElementNS(NS, 'use');
      use.setAttribute('href', f.result === 'done' ? PLANT[keywordById(f.keyword_id)?.flower] ?? '#e0' : '#e0');
      use.setAttribute('x', String(226 + i * 50));
      use.setAttribute('y', '214');
      return use;
    });
    $('day-plants').replaceChildren(...plants);
  }

  function renderMorning() {
    $('focus-list').replaceChildren(...day.focus.map((f) => {
      const k = keywordById(f.keyword_id);
      return h('li', {}, h('button', { type: 'button', class: 'focus-item', 'aria-label': `${f.text}, 키워드 ${k?.name ?? '없음'}. 눌러서 고치기`, onclick: () => focusSheet(f) },
        dot(k), h('span', { class: 'focus-text' }, h('span', {}, f.text), h('span', { class: 'sub' }, k?.name ?? ''))));
    }));
    $('focus-add').hidden = day.focus.length >= MAX_FOCUS;
    const events = [...day.events].sort(byTime);
    $('event-list').replaceChildren(...events.map((e) => {
      const google = e.source === 'google';
      return h('li', {}, h('button', { type: 'button', class: 'event-item', 'aria-label': `${timeText(e.time)} ${e.title}${e.location ? `, ${e.location}` : ''}${google ? ', 구글 일정' : '. 눌러서 고치기'}`, onclick: () => (google ? googleSheet(e) : eventSheet(e)) },
        h('span', { class: 'time' }, timeText(e.time)), eventMain(e), google && h('span', { class: 'gmark', 'aria-hidden': 'true' }, '구글')));
    }));
    if (!events.length) $('event-list').append(h('li', { class: 'empty' }, '일정 없음'));
  }

  function renderEvening() {
    const list = $('result-list');
    if (!day.focus.length) {
      list.replaceChildren(h('p', { class: 'hint' }, '정한 것이 없어요. ', h('button', { type: 'button', class: 'link', onclick: () => setMode('morning') }, '아침에 적기')));
    } else {
      list.replaceChildren(...day.focus.map((f) => {
        const k = keywordById(f.keyword_id);
        return h('div', { class: 'result-item' },
          h('div', { class: 'result-text' }, dot(k, true), f.text),
          h('div', { class: 'result-options', role: 'group', 'aria-label': f.text }, ...RESULTS.map(([value, label]) =>
            h('button', { type: 'button', 'aria-pressed': String(f.result === value), onclick: () => setResult(f, value) }, label))));
      }));
    }
    const events = [...day.events].sort(byTime);
    $('evening-events').hidden = !events.length;
    $('event-notes').replaceChildren(...events.map((e) => {
      const input = h('input', { type: 'text', value: e.note ?? '', maxLength: 200, placeholder: '메모', 'aria-label': `${e.title} 메모` });
      input.addEventListener('change', () => saveNote(e, input));
      return h('li', {}, h('div', { class: 'event-line' }, h('span', { class: 'time' }, timeText(e.time)), eventMain(e), e.source === 'google' && h('span', { class: 'gmark', 'aria-hidden': 'true' }, '구글')), input);
    }));
    renderDiaryKeywords();
  }

  function eventMain(e) {
    return h('span', { class: 'event-main' }, h('span', {}, e.title), e.location && h('span', { class: 'sub' }, e.location));
  }

  function renderDiaryKeywords(selected) {
    const current = selected === undefined ? $('diary-keywords').dataset.selected || null : selected;
    $('diary-keywords').dataset.selected = current ?? '';
    if (!date) return;
    $('diary-keywords').replaceChildren(...keywordsFor(date).map((k) =>
      h('button', { type: 'button', class: 'chip', 'aria-pressed': String(current === k.id), onclick: () => journal.setKeyword(current === k.id ? null : k.id) }, dot(k, true), k.name)));
  }

  function renderAll() {
    renderCalendar();
    renderScene();
    renderMorning();
    renderEvening();
  }

  // ---------- 불러오기 ----------

  async function loadKeywords() {
    const read = () => db.from('keywords').select('id, year, name, flower, sort_order').order('year').order('sort_order');
    let { data, error } = await read();
    if (error) throw error;
    if (!data.length) {
      ({ error } = await db.from('keywords').upsert(FIRST_KEYWORDS, { onConflict: 'user_id,year,name', ignoreDuplicates: true }));
      if (error) throw error;
      ({ data, error } = await read());
      if (error) throw error;
    }
    keywords = data;
  }

  async function fetchDay(d) {
    const [f, e, j] = await Promise.all([
      db.from('focus_items').select('id, text, keyword_id, result, sort_order').eq('date', d).order('sort_order'),
      db.from('events').select(EVENT_COLUMNS).eq('date', d).order('time', { nullsFirst: true }),
      db.from('journals').select('id, body, keyword_id, updated_at').eq('date', d).maybeSingle(),
    ]);
    for (const r of [f, e, j]) if (r.error) throw r.error;
    return { focus: f.data, events: e.data, journal: j.data };
  }

  // 다른 날로 간다. 데이터를 먼저 받은 뒤 화면을 바꾼다.
  async function goTo(d, transition) {
    const token = ++loadToken;
    const forUser = userId;
    if (date) await journal.flush();
    status('불러오는 중이에요.');
    try {
      if (!keywords.length) await loadKeywords();
      const data = await fetchDay(d);
      if (token !== loadToken || forUser !== userId) return;
      status('');
      await swap(transition, () => {
        date = d;
        day = { focus: data.focus, events: data.events };
        journal.open(userId, d, data.journal);
        renderAll();
      });
      syncGoogle();
    } catch {
      if (token !== loadToken || forUser !== userId) return;
      status('기록을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.', true);
      $('day-retry').onclick = () => goTo(d, transition);
    }
  }

  function setMode(next) {
    if (next === mode) return;
    const dir = next === 'evening' ? 'slide-left' : 'slide-right';
    swap(dir, () => { mode = next; renderScene(); });
  }

  // ---------- 저장 ----------

  const failText = '저장하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.';

  async function setResult(f, value) {
    const before = f.result;
    const next = before === value ? null : value; // 같은 것을 다시 누르면 비운다
    f.result = next;
    renderEvening(); renderScene();
    const { error } = await db.from('focus_items').update({ result: next }).eq('id', f.id);
    if (error) {
      f.result = before;
      renderEvening(); renderScene();
      status(failText);
    } else status('');
  }

  async function saveNote(e, input) {
    const note = input.value.trim() || null;
    if (note === (e.note ?? null)) return;
    const { error } = await db.from('events').update({ note }).eq('id', e.id);
    if (error) { status(failText); return; }
    e.note = note;
    status('');
  }

  // ---------- 시트 (집중할 것, 일정) ----------

  const sheet = $('sheet');
  let sheetSubmit = null;
  let sheetDelete = null;

  function showSheet(title, fields, onSubmit, onDelete, { saveLabel = '저장', deleteLabel = '지우기' } = {}) {
    $('sheet-title').textContent = title;
    $('sheet-fields').replaceChildren(...fields);
    $('sheet-error').textContent = '';
    $('sheet-save').hidden = !onSubmit;
    $('sheet-save').textContent = saveLabel;
    $('sheet-delete').hidden = !onDelete;
    $('sheet-delete').textContent = deleteLabel;
    sheetSubmit = onSubmit;
    sheetDelete = onDelete;
    setSheetBusy(false);
    openSheet(sheet);
    const first = $('sheet-fields').querySelector('input');
    if (first) setTimeout(() => first.focus(), 50);
  }

  function setSheetBusy(busy) {
    for (const b of sheet.querySelectorAll('button')) b.disabled = busy;
  }

  async function runSheet(action) {
    if (!action) return;
    setSheetBusy(true);
    $('sheet-error').textContent = '';
    const result = await action().catch(() => false); // true면 성공, 글자면 그 안내를 보여 준다
    setSheetBusy(false);
    if (result === true) { closeSheet(sheet); renderAll(); } else $('sheet-error').textContent = typeof result === 'string' ? result : failText;
  }

  $('sheet-form').addEventListener('submit', (e) => { e.preventDefault(); runSheet(sheetSubmit); });
  $('sheet-delete').addEventListener('click', () => runSheet(sheetDelete));
  $('sheet-close').addEventListener('click', () => closeSheet(sheet));
  sheet.addEventListener('cancel', (e) => { e.preventDefault(); closeSheet(sheet); });
  sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(sheet); });

  function focusSheet(item) {
    const list = keywordsFor(date);
    const text = h('input', { id: 'focus-text', type: 'text', required: true, maxLength: 200, value: item?.text ?? '', autocomplete: 'off' });
    let chosen = item?.keyword_id ?? list[0]?.id;
    const choices = h('div', { class: 'chips', role: 'radiogroup', 'aria-label': '키워드' });
    const drawChoices = () => choices.replaceChildren(...list.map((k) =>
      h('button', { type: 'button', class: 'chip', role: 'radio', 'aria-checked': String(chosen === k.id), onclick: () => { chosen = k.id; drawChoices(); } }, dot(k, true), k.name)));
    drawChoices();
    const fields = [h('label', { for: 'focus-text' }, '무엇에 마음을 쓸까요'), text, h('p', { class: 'field-label' }, '키워드'), choices];

    showSheet(item ? '집중할 것 고치기' : '집중할 것 적기', fields, async () => {
      const value = text.value.trim();
      if (!value) { text.focus(); return false; }
      if (item) {
        const { error } = await db.from('focus_items').update({ text: value, keyword_id: chosen }).eq('id', item.id);
        if (error) return false;
        Object.assign(item, { text: value, keyword_id: chosen });
      } else {
        const { data, error } = await db.from('focus_items')
          .insert({ date, text: value, keyword_id: chosen, sort_order: day.focus.length })
          .select('id, text, keyword_id, result, sort_order');
        if (error) return false;
        day.focus.push(data[0]);
      }
      return true;
    }, item && (async () => {
      const { error } = await db.from('focus_items').delete().eq('id', item.id);
      if (error) return false;
      day.focus = day.focus.filter((f) => f !== item);
      // 뒤에 있던 것들을 한 칸씩 당긴다
      for (const [i, f] of day.focus.entries()) {
        if (f.sort_order === i) continue;
        const { error: e2 } = await db.from('focus_items').update({ sort_order: i }).eq('id', f.id);
        if (e2) return false;
        f.sort_order = i;
      }
      return true;
    }));
  }

  function eventSheet(item) {
    const time = h('input', { id: 'event-time', type: 'time', value: item?.time?.slice(0, 5) ?? '' });
    const title = h('input', { id: 'event-title', type: 'text', required: true, maxLength: 300, value: item?.title ?? '', autocomplete: 'off' });
    const fields = [
      h('label', { for: 'event-title' }, '일정'), title,
      h('label', { for: 'event-time' }, '시간 · 비우면 종일'), time,
    ];
    showSheet(item ? '일정 고치기' : '일정 적기', fields, async () => {
      const value = title.value.trim();
      if (!value) { title.focus(); return false; }
      const row = { title: value, time: time.value || null };
      if (item) {
        const { error } = await db.from('events').update(row).eq('id', item.id);
        if (error) return false;
        Object.assign(item, row);
      } else {
        const { data, error } = await db.from('events').insert({ date, ...row }).select(EVENT_COLUMNS);
        if (error) return false;
        day.events.push(data[0]);
      }
      return true;
    }, item && (async () => {
      const { error } = await db.from('events').delete().eq('id', item.id);
      if (error) return false;
      day.events = day.events.filter((e) => e !== item);
      return true;
    }));
  }

  // ---------- 구글 캘린더 ----------

  function googleSheet(e) {
    const facts = [timeText(e.time), e.location].filter(Boolean).join(' · ');
    showSheet(e.title, [h('p', { class: 'note' }, facts), h('p', { class: 'note' }, '구글 캘린더에서 가져온 일정이에요. 고치려면 구글 캘린더에서 고쳐 주세요.')], null, null);
  }

  function renderCalendar() {
    const connected = !!feedUrl;
    const isPast = date && date < todayStr();
    $('cal-refresh').hidden = !connected || isPast;
    $('cal-refresh').setAttribute('aria-busy', String(cal.busy));
    $('cal-disconnect').hidden = !connected;
    $('cal-connect').hidden = connected && cal.problem !== 'key' && cal.problem !== 'bad';
    $('cal-connect').textContent = connected ? '다시 연결' : '연결하기';
    // 아래 줄은 아침, 저녁 어디서나 보이므로 마지막으로 가져온 때와 실패도 여기에 짧게 적는다
    $('cal-state').textContent = !connected ? '연결 안 됨'
      : cal.problem === 'key' || cal.problem === 'bad' ? '다시 연결이 필요해요'
      : cal.problem === 'network' ? '연결됨 · 가져오지 못함'
      : cal.lastAt ? `연결됨 · ${clock.format(new Date(cal.lastAt))}에 가져옴` : '연결됨';
    const line = $('cal-status');
    line.classList.toggle('warn', !!cal.problem);
    if (!connected || isPast) line.textContent = '';
    else if (cal.problem === 'key') line.textContent = '구글 캘린더 열쇠가 맞지 않아요. 아래에서 다시 연결해 주세요.';
    else if (cal.problem === 'bad') line.textContent = '구글 캘린더 주소에 닿지 않아요. 아래에서 다시 연결해 주세요.';
    else if (cal.problem === 'network') line.textContent = '구글 일정을 가져오지 못했어요. 저장해 둔 일정을 보여 드려요.';
    else if (cal.busy && !cal.lastAt) line.textContent = '구글 일정을 가져오는 중이에요.';
    else line.textContent = cal.lastAt ? `${clock.format(new Date(cal.lastAt))}에 가져옴` : '';
  }

  // 보고 있는 날이 오늘이나 앞날이면 구글 일정을 가져와 맞춘다. 지난 날은 회고 기록이라 건드리지 않는다.
  async function syncGoogle() {
    if (!feedUrl || !date || date < todayStr() || cal.busy) return;
    const forDate = date;
    const forUser = userId;
    const url = feedUrl;
    cal.busy = true;
    renderCalendar();
    try {
      const remote = await fetchGoogleDay(url, forDate);
      if (forDate !== date || forUser !== userId || url !== feedUrl) return;
      const local = day.events.filter((e) => e.source === 'google');
      const plan = planSync(local, remote);
      for (const { id, patch } of plan.updates) {
        const { error } = await db.from('events').update(patch).eq('id', id);
        if (error) throw error;
        Object.assign(day.events.find((e) => e.id === id) ?? {}, patch);
      }
      if (plan.deletes.length) {
        const { error } = await db.from('events').delete().in('id', plan.deletes);
        if (error) throw error;
        day.events = day.events.filter((e) => !plan.deletes.includes(e.id));
      }
      if (plan.inserts.length) {
        const rows = plan.inserts.map((r) => ({ date: forDate, title: r.title, time: r.time, location: r.location, source: 'google', google_event_id: r.id }));
        const { data, error } = await db.from('events').upsert(rows, { onConflict: 'user_id,google_event_id,date', ignoreDuplicates: true }).select(EVENT_COLUMNS);
        if (error) throw error;
        day.events.push(...data);
      }
      cal = { busy: false, lastAt: Date.now(), problem: null };
    } catch (e) {
      cal = { ...cal, busy: false, problem: e instanceof CalendarError ? e.kind : 'network' };
    } finally {
      cal.busy = false;
      if (forDate === date && forUser === userId) {
        renderCalendar();
        renderMorning();
        // 메모를 쓰는 중이면 저녁 목록을 다시 그리지 않는다(쓰던 글이 사라지지 않게)
        if (!$('event-notes').contains(document.activeElement)) renderEvening();
        renderScene();
      }
    }
  }

  async function loadLink() {
    const { data, error } = await db.from('calendar_links').select('feed_url').maybeSingle();
    if (error) throw error;
    feedUrl = data?.feed_url ?? null;
  }

  function connectSheet() {
    const urlInput = h('input', { id: 'cal-url', type: 'url', inputMode: 'url', autocomplete: 'off', spellcheck: false, placeholder: 'https://script.google.com/macros/s/…/exec' });
    const keyInput = h('input', { id: 'cal-key', type: 'text', autocomplete: 'off', spellcheck: false, autocapitalize: 'off' });
    const fields = [
      h('ol', { class: 'steps' },
        h('li', {}, 'Apps Script에서 배포한 뒤 나온 웹 앱 URL'),
        h('li', {}, '프로젝트 설정 › 스크립트 속성에 있는 KEY 값')),
      h('label', { for: 'cal-url' }, '웹 앱 URL'), urlInput,
      h('label', { for: 'cal-key' }, '열쇠'), keyInput,
      h('p', { class: 'note' }, '열쇠는 비밀번호와 같아요. 이 칸 말고 다른 곳에는 붙여 넣지 마세요.'),
    ];
    showSheet('구글 캘린더 연결', fields, async () => {
      const url = buildFeedUrl(urlInput.value, keyInput.value);
      if (!url) return '웹 앱 URL이나 열쇠의 모양이 맞지 않아요. 다시 복사해 주세요.';
      try {
        await fetchGoogleDay(url, todayStr());
      } catch (e) {
        if (e instanceof CalendarError && e.kind === 'key') return '열쇠가 맞지 않아요. setup을 다시 실행했다면 새 열쇠를 넣어 주세요.';
        if (e instanceof CalendarError && e.kind === 'bad') return '웹 앱 URL에 닿지 않아요. 배포가 끝났는지, 액세스 권한이 "모든 사용자"인지 확인해 주세요.';
        return '구글에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.';
      }
      const { error } = await db.from('calendar_links').upsert({ feed_url: url }, { onConflict: 'user_id' });
      if (error) return false;
      feedUrl = url;
      cal = { busy: false, lastAt: 0, problem: null };
      setTimeout(syncGoogle, 0);
      return true;
    }, null, { saveLabel: '연결' });
  }

  function disconnectSheet() {
    showSheet('구글 캘린더 연결 해제', [
      h('p', { class: 'note' }, '플래너에서 연결 주소를 지워요. 이미 가져온 일정과 메모, 일기는 그대로 남아요.'),
      h('p', { class: 'note' }, '구글 쪽까지 완전히 끊으려면 Apps Script에서 배포를 보관 처리해 주세요.'),
    ], null, async () => {
      const { error } = await db.from('calendar_links').delete().eq('user_id', userId);
      if (error) return false;
      feedUrl = null;
      cal = { busy: false, lastAt: 0, problem: null };
      return true;
    }, { deleteLabel: '해제' });
  }

  $('cal-refresh').addEventListener('click', () => syncGoogle());
  $('cal-connect').addEventListener('click', connectSheet);
  $('cal-disconnect').addEventListener('click', disconnectSheet);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - cal.lastAt > SYNC_GAP) syncGoogle();
  });

  // ---------- 버튼 ----------

  $('mode-morning').addEventListener('click', () => setMode('morning'));
  $('mode-evening').addEventListener('click', () => setMode('evening'));
  $('prev-day').addEventListener('click', () => goTo(addDays(date, -1), 'push-right'));
  $('next-day').addEventListener('click', () => { if (date < todayStr()) goTo(addDays(date, 1), 'push-left'); });
  $('to-today').addEventListener('click', () => goTo(todayStr(), 'push-left'));
  $('focus-add').addEventListener('click', () => { if (day.focus.length < MAX_FOCUS) focusSheet(null); });
  $('event-add').addEventListener('click', () => eventSheet(null));
  $('finish-day').addEventListener('click', async () => {
    $('finish-day').disabled = true;
    const ok = await journal.flush();
    $('finish-day').disabled = false;
    if (ok) $('diary-status').textContent = '모두 저장했어요';
  });

  return {
    flush: () => journal.flush(),
    open(id) {
      userId = id;
      keywords = [];
      date = null;
      mode = seoulHour() >= 17 ? 'evening' : 'morning';
      day = { focus: [], events: [] };
      date = todayStr();
      feedUrl = null;
      cal = { busy: false, lastAt: 0, problem: null };
      renderScene();
      // 구글 연결 정보를 먼저 읽는다. 실패해도 플래너는 그대로 쓴다.
      loadLink().catch(() => {}).finally(() => { if (userId === id) goTo(todayStr(), null); });
    },
    close() {
      userId = null;
      feedUrl = null;
      cal = { busy: false, lastAt: 0, problem: null };
      loadToken++;
      date = null;
      keywords = [];
      journal.close();
      closeSheet(sheet);
      for (const id of ['focus-list', 'event-list', 'result-list', 'event-notes', 'diary-keywords', 'day-plants']) $(id).replaceChildren();
      status('');
    },
  };
}
