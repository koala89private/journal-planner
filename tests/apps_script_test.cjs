// apps-script/Code.gs를 가짜 구글 환경(CalendarApp 등)에서 시험한다. 실제 구글에는 연결하지 않는다.
// 휴대폰 복사로 줄바꿈이 사라진 경우도 같이 시험한다.
// 실행: node tests/apps_script_test.cjs
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const crypto = require('crypto');

const SOURCE = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Code.gs'), 'utf8');

const seoul = (s) => new Date(`${s}+09:00`);
const fmt = (d, pattern) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((p) => [p.type, p.value]));
  if (pattern === 'yyyy-MM-dd') return `${parts.year}-${parts.month}-${parts.day}`;
  if (pattern === 'HH:mm') return `${parts.hour}:${parts.minute}`;
  throw new Error(`형식 ${pattern}`);
};

function fakeEvent({ id, title, start, end, allDay = false, location = '', description = '비밀 설명', status = 'YES' }) {
  return {
    getId: () => id, getTitle: () => title, getStartTime: () => seoul(start), getEndTime: () => seoul(end),
    isAllDayEvent: () => allDay, getLocation: () => location, getDescription: () => description, getMyStatus: () => status,
    getGuestList: () => [{ getEmail: () => 'guest@example.com' }],
  };
}

function fakeCalendar(name, events, { selected = true, hidden = false, owned = true } = {}, calls) {
  return {
    getName: () => name, isSelected: () => selected, isHidden: () => hidden, isOwnedByMe: () => owned,
    getEvents: (start, end) => {
      calls.getEvents.push([name, start.toISOString(), end.toISOString()]);
      return events.filter((e) => e.getStartTime() < end && e.getEndTime() > start);
    },
  };
}

function load(source, calendars) {
  const props = {};
  const logs = [];
  const calls = { getEvents: [] };
  const calendarList = calendars.map(([name, events, opts]) => fakeCalendar(name, events, opts, calls));
  const sandbox = {
    console: { log: (...a) => logs.push(a.join(' ')) },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      parseDate: (s, tz, pattern) => { assert.equal(tz, 'Asia/Seoul'); assert.equal(pattern, 'yyyy-MM-dd HH:mm:ss'); return seoul(s.replace(' ', 'T')); },
      formatDate: (d, tz, pattern) => { assert.equal(tz, 'Asia/Seoul'); return fmt(d, pattern); },
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    CalendarApp: {
      GuestStatus: { NO: 'NO', YES: 'YES' },
      getDefaultCalendar: () => calendarList[0],
      getAllCalendars: () => calendarList,
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (text) => ({ text, setMimeType(m) { this.mime = m; return this; } }) },
  };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  const get = (parameter) => { const out = sandbox.doGet({ parameter }); assert.equal(out.mime, 'json'); return JSON.parse(out.text); };
  return { sandbox, props, logs, calls, get };
}

const EVENTS = [
  fakeEvent({ id: 'a', title: '팀 회의', start: '2027-01-05T10:30:00', end: '2027-01-05T11:30:00', location: '3층 회의실' }),
  fakeEvent({ id: 'b', title: '휴가', start: '2027-01-05T00:00:00', end: '2027-01-06T00:00:00', allDay: true }),
  fakeEvent({ id: 'c', title: '야간 작업', start: '2027-01-04T22:00:00', end: '2027-01-05T02:00:00' }),
  fakeEvent({ id: 'd', title: '거절한 모임', start: '2027-01-05T19:00:00', end: '2027-01-05T20:00:00', status: 'NO' }),
  fakeEvent({ id: 'e', title: '', start: '2027-01-05T15:00:00', end: '2027-01-05T15:30:00', location: '가'.repeat(400) }),
  fakeEvent({ id: 'f', title: '다음 날', start: '2027-01-06T09:00:00', end: '2027-01-06T10:00:00' }),
];
const SHARED = [
  fakeEvent({ id: 'a', title: '팀 회의', start: '2027-01-05T10:30:00', end: '2027-01-05T11:30:00', location: '3층 회의실' }), // 내 캘린더와 겹침
  fakeEvent({ id: 's', title: '가족 저녁', start: '2027-01-05T18:00:00', end: '2027-01-05T20:00:00', location: '집' }),
  fakeEvent({ id: 'busy', title: '', start: '2027-01-05T13:00:00', end: '2027-01-05T14:00:00' }),
  Object.assign(fakeEvent({ id: 'odd', title: '상태 못 읽음', start: '2027-01-05T09:00:00', end: '2027-01-05T09:30:00' }), { getMyStatus: () => { throw new Error('no'); } }),
];
const CALENDARS = [
  ['내 캘린더', EVENTS],
  ['가족', SHARED, { owned: false }],
  ['꺼 둔 캘린더', [fakeEvent({ id: 'off', title: '꺼 둔 일정', start: '2027-01-05T08:00:00', end: '2027-01-05T09:00:00' })], { selected: false, owned: false }],
  ['숨긴 캘린더', [fakeEvent({ id: 'hid', title: '숨긴 일정', start: '2027-01-05T08:00:00', end: '2027-01-05T09:00:00' })], { hidden: true, owned: false }],
];

function run(label, source) {
  console.log(`- ${label}`);
  const t = load(source, CALENDARS);

  // 열쇠를 만들기 전에는 아무것도 주지 않는다
  assert.deepEqual(t.get({ key: '', date: '2027-01-05' }), { error: 'key' });

  t.sandbox.setup();
  const key = t.props.KEY;
  assert.match(key, /^[0-9a-f]{64}$/);
  assert.ok(!t.logs.some((l) => l.includes(key)), '실행 기록에 열쇠를 남기지 않는다');
  assert.ok(t.logs.some((l) => l.includes('스크립트 속성')), '열쇠가 있는 곳을 알려 준다');

  assert.deepEqual(t.get({ key: 'x'.repeat(64), date: '2027-01-05' }), { error: 'key' });
  assert.deepEqual(t.get({ key: key.slice(1), date: '2027-01-05' }), { error: 'key' });
  assert.deepEqual(t.get({ date: '2027-01-05' }), { error: 'key' });
  assert.deepEqual(t.get({ key, date: '2027-1-5' }), { error: 'date' });
  assert.equal(t.calls.getEvents.length, 0, '열쇠나 날짜가 틀리면 캘린더를 읽지 않는다');

  const res = t.get({ key, date: '2027-01-05' });
  const day = ['2027-01-04T15:00:00.000Z', '2027-01-05T15:00:00.000Z'];
  assert.deepEqual(t.calls.getEvents, [['내 캘린더', ...day], ['가족', ...day]], '서울 기준 하루, 체크해 둔 캘린더만');
  assert.equal(res.date, '2027-01-05');
  const byTitle = Object.fromEntries(res.events.map((e) => [e.title, e]));
  assert.deepEqual(Object.keys(byTitle).sort(), ['(제목 없음)', '야간 작업', '팀 회의', '휴가', '가족 저녁', '바쁨', '상태 못 읽음'].sort());
  assert.equal(res.events.filter((e) => e.title === '팀 회의').length, 1, '겹친 일정은 한 번만');
  assert.equal(byTitle['가족 저녁'].location, '집');
  assert.deepEqual(byTitle['팀 회의'], { id: `a@${seoul('2027-01-05T10:30:00').getTime()}`, title: '팀 회의', time: '10:30', location: '3층 회의실' });
  assert.equal(byTitle['휴가'].time, null, '종일 일정은 시간이 없다');
  assert.equal(byTitle['야간 작업'].time, null, '전날 시작한 일정은 시간 없이');
  assert.equal(byTitle['(제목 없음)'].location.length, 300, '긴 장소는 자른다');
  for (const e of res.events) assert.deepEqual(Object.keys(e).sort(), ['id', 'location', 'time', 'title'], '설명과 참석자는 내보내지 않는다');
  assert.ok(!JSON.stringify(res).includes('비밀 설명'));
  assert.ok(!JSON.stringify(res).includes('guest@'));

  // 열쇠를 바꾸면 예전 열쇠는 막힌다
  t.sandbox.setup();
  assert.notEqual(t.props.KEY, key);
  assert.deepEqual(t.get({ key, date: '2027-01-05' }), { error: 'key' });
}

run('그대로', SOURCE);
run('줄바꿈이 모두 사라진 경우', SOURCE.replace(/\r?\n/g, ' '));
assert.ok(!/(^|[^:])\/\/(?![^\n]*\*\/)/m.test(SOURCE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/'[^']*'/g, "''").replace(/\/[^/\n]+\/g/g, '')), '한 줄 주석(//)이 없어야 한다');
console.log('통과');
