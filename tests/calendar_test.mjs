// js/calendar.js의 주소 만들기, 응답 정리, 맞추기 규칙을 시험한다. 실행: node tests/calendar_test.mjs
import assert from 'node:assert';
import { buildFeedUrl, fetchGoogleDay, planSync, CalendarError } from '../js/calendar.js';

const APP = 'https://script.google.com/macros/s/AKfycbx_A-1/exec';
const KEY = 'a'.repeat(64);
assert.equal(buildFeedUrl(` ${APP} `, ` ${KEY} `), `${APP}?key=${KEY}`);
assert.equal(buildFeedUrl(`${APP}?usp=sharing`, KEY), `${APP}?key=${KEY}`, '주소 뒤 꼬리는 버린다');
assert.equal(buildFeedUrl('https://script.google.com/macros/s/x/dev', KEY), null, '시험용(dev) 주소는 받지 않는다');
assert.equal(buildFeedUrl('https://evil.example.com/macros/s/x/exec', KEY), null);
assert.equal(buildFeedUrl(APP, 'short'), null);
assert.equal(buildFeedUrl(APP, 'a'.repeat(60) + '&x=1'), null);

const reply = (body, { status = 200, json = true } = {}) => async () => ({ ok: status < 400, status, json: async () => { if (!json) throw new Error('not json'); return body; } });
const kind = async (p) => { try { await p; return 'ok'; } catch (e) { assert.ok(e instanceof CalendarError); return e.kind; } };
assert.equal(await kind(fetchGoogleDay('u', '2027-01-05', { fetchImpl: reply({ error: 'key' }) })), 'key');
assert.equal(await kind(fetchGoogleDay('u', '2027-01-05', { fetchImpl: reply(null, { json: false }) })), 'bad');
assert.equal(await kind(fetchGoogleDay('u', '2027-01-05', { fetchImpl: reply({}, { status: 404 }) })), 'bad');
assert.equal(await kind(fetchGoogleDay('u', '2027-01-05', { fetchImpl: reply({}, { status: 500 }) })), 'network');
assert.equal(await kind(fetchGoogleDay('u', '2027-01-05', { fetchImpl: async () => { throw new TypeError('offline'); } })), 'network');
let asked;
const got = await fetchGoogleDay(`${APP}?key=${KEY}`, '2027-01-05', { fetchImpl: async (u, o) => { asked = [u, o]; return { ok: true, status: 200, json: async () => ({ events: [
  { id: 'a', title: ' 회의 ', time: '10:30', location: '', description: '비밀' },
  { id: 'a', title: '같은 ID', time: '11:00' },
  { id: 'b', title: '', time: '12:00' },
  { id: 'c', title: '종일', time: '25시' },
] }) }; } });
assert.equal(asked[0], `${APP}?key=${KEY}&date=2027-01-05`);
assert.equal(asked[1].credentials, 'omit');
assert.deepEqual(got, [{ id: 'a', title: '회의', time: '10:30', location: null }, { id: 'c', title: '종일', time: null, location: null }]);

const local = [
  { id: 1, google_event_id: 'same', title: 'A', time: '10:00:00', location: null, note: null },
  { id: 2, google_event_id: 'moved', title: 'B', time: '11:00:00', location: '집', note: null },
  { id: 3, google_event_id: 'gone', title: 'C', time: null, location: null, note: null },
  { id: 4, google_event_id: 'gone-noted', title: 'D', time: null, location: null, note: '남김' },
  { id: 5, google_event_id: 'gone-blank', title: 'E', time: null, location: null, note: '  ' },
];
const remote = [
  { id: 'same', title: 'A', time: '10:00', location: null },
  { id: 'moved', title: 'B2', time: '12:00', location: null },
  { id: 'new', title: 'N', time: null, location: '역' },
];
assert.deepEqual(planSync(local, remote), {
  inserts: [{ id: 'new', title: 'N', time: null, location: '역' }],
  updates: [{ id: 2, patch: { title: 'B2', time: '12:00', location: null } }],
  deletes: [3, 5],
});
console.log('통과');
