// 오늘 화면: 아침(집중할 것, 주요 일정)과 저녁(돌아보기, 일정 메모, 일기).
import { todayStr, seoulHour, addDays, dayLabel } from './dates.js';
import { swap, openSheet, closeSheet } from './motion.js';
import { createJournal } from './journal.js';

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
const byTime = (a, b) => (a.time ?? '').localeCompare(b.time ?? '') || a.title.localeCompare(b.title);

export function createToday(db) {
  let userId = null;
  let keywords = [];
  let date = null;
  let mode = 'morning';
  let day = { focus: [], events: [] };
  let loadToken = 0;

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
    $('event-list').replaceChildren(...events.map((e) => h('li', {}, h('button', { type: 'button', class: 'event-item', 'aria-label': `${timeText(e.time)} ${e.title}. 눌러서 고치기`, onclick: () => eventSheet(e) },
      h('span', { class: 'time' }, timeText(e.time)), h('span', {}, e.title)))));
    if (!events.length) $('event-list').append(h('li', { class: 'empty' }, '아직 적은 일정이 없어요.'));
  }

  function renderEvening() {
    const list = $('result-list');
    if (!day.focus.length) {
      list.replaceChildren(h('p', { class: 'hint' }, '아침에 정한 것이 없어요. ', h('button', { type: 'button', class: 'link', onclick: () => setMode('morning') }, '아침에서 적기')));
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
      const input = h('input', { type: 'text', value: e.note ?? '', maxLength: 200, placeholder: '한 줄 메모 (적지 않아도 돼요)', 'aria-label': `${e.title} 메모` });
      input.addEventListener('change', () => saveNote(e, input));
      return h('li', {}, h('div', { class: 'event-line' }, h('span', { class: 'time' }, timeText(e.time)), h('span', {}, e.title)), input);
    }));
    renderDiaryKeywords();
  }

  function renderDiaryKeywords(selected) {
    const current = selected === undefined ? $('diary-keywords').dataset.selected || null : selected;
    $('diary-keywords').dataset.selected = current ?? '';
    if (!date) return;
    $('diary-keywords').replaceChildren(...keywordsFor(date).map((k) =>
      h('button', { type: 'button', class: 'chip', 'aria-pressed': String(current === k.id), onclick: () => journal.setKeyword(current === k.id ? null : k.id) }, dot(k, true), k.name)));
  }

  function renderAll() {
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
      db.from('events').select('id, time, title, note, source').eq('date', d).order('time', { nullsFirst: true }),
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

  function showSheet(title, fields, onSubmit, onDelete) {
    $('sheet-title').textContent = title;
    $('sheet-fields').replaceChildren(...fields);
    $('sheet-error').textContent = '';
    $('sheet-delete').hidden = !onDelete;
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
    const ok = await action().catch(() => false);
    setSheetBusy(false);
    if (ok) { closeSheet(sheet); renderAll(); } else $('sheet-error').textContent = failText;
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
      h('label', { for: 'event-time' }, '시간 (비워 두면 종일)'), time,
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
        const { data, error } = await db.from('events').insert({ date, ...row }).select('id, time, title, note, source');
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
    if (ok) $('diary-status').textContent = '오늘 기록을 모두 저장했어요. 수고했어요.';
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
      renderScene();
      goTo(date, null);
    },
    close() {
      userId = null;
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
