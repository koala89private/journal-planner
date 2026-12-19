// 가짜 Supabase(메모리 안의 작은 PostgREST 흉내)로 앱 전체를 시험한다. 실제 서버에는 연결하지 않는다.
// 실행: node tests/app_test.cjs   (캡처를 남기려면 SHOTS=폴더 를 앞에 붙인다)
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = process.env.SHOTS;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };

// ---------- 정적 파일 서버 ----------
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    const index = path.join(file, 'index.html');
    if (fs.existsSync(index)) { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(fs.readFileSync(index)); }
    res.writeHead(404); return res.end();
  }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
  res.end(fs.readFileSync(file));
});

// ---------- 가짜 Supabase ----------
const USER = 'u1';
const db = { keywords: [], focus_items: [], events: [], journals: [], weekly_resets: [] };
const UNIQUE = { journals: ['user_id', 'date'], keywords: ['user_id', 'year', 'name'], focus_items: ['user_id', 'date', 'sort_order'] };
const state = { down: false, requests: [] };
let seq = 0;
const stamp = () => new Date(Date.UTC(2027, 0, 1) + ++seq * 1000).toISOString().replace('Z', '+00:00');
const newId = () => `id-${++seq}`;
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };

function normalize(table, row) {
  if (table === 'events' && typeof row.time === 'string' && /^\d\d:\d\d$/.test(row.time)) row.time += ':00';
  return row;
}

function filtersOf(url) {
  const out = [];
  for (const [k, v] of url.searchParams) {
    if (['select', 'order', 'on_conflict', 'columns', 'limit'].includes(k)) continue;
    const m = /^eq\.(.*)$/s.exec(v);
    if (!m) throw new Error(`지원하지 않는 필터 ${k}=${v}`);
    out.push([k, m[1]]);
  }
  return out;
}
const match = (row, filters) => filters.every(([k, v]) => String(row[k]) === v);

function sortRows(rows, order) {
  if (!order) return rows;
  const keys = order.split(',').map((p) => p.split('.'));
  return [...rows].sort((a, b) => {
    for (const [col, dir = 'asc', nulls] of keys) {
      const x = a[col], y = b[col];
      if (x === y) continue;
      if (x === null || x === undefined) return nulls === 'nullsfirst' ? -1 : 1;
      if (y === null || y === undefined) return nulls === 'nullsfirst' ? 1 : -1;
      const c = x < y ? -1 : 1;
      return dir === 'desc' ? -c : c;
    }
    return 0;
  });
}

function violates(table, row, except) {
  const cols = UNIQUE[table];
  return cols && db[table].some((r) => r !== except && cols.every((c) => String(r[c]) === String(row[c])));
}

async function api(route) {
  const req = route.request();
  const out = (status, body, headers = {}) => route.fulfill({ status, headers: { ...CORS, ...headers }, contentType: 'application/json', body: body === undefined ? '' : JSON.stringify(body) });
  if (req.method() === 'OPTIONS') return out(200, {});
  if (state.down) return route.abort('internetdisconnected');
  const url = new URL(req.url());
  state.requests.push(`${req.method()} ${url.pathname}`);

  if (url.pathname === '/auth/v1/token') {
    if (req.postDataJSON().password !== 'right') return out(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
    return out(200, { access_token: 'a.b.c', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user: { id: USER, aud: 'authenticated', email: 'me@example.com' } });
  }
  if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, headers: CORS });

  const m = /^\/rest\/v1\/(\w+)$/.exec(url.pathname);
  if (!m || !db[m[1]]) return out(404, { code: 'PGRST205', message: 'not found' });
  const table = m[1];
  const prefer = req.headers()['prefer'] ?? '';
  const single = (req.headers()['accept'] ?? '').includes('vnd.pgrst.object');
  const wantRows = prefer.includes('return=representation');
  const filters = filtersOf(url);

  if (req.method() === 'GET') {
    const rows = sortRows(db[table].filter((r) => match(r, filters)), url.searchParams.get('order'));
    if (single) return rows.length === 1 ? out(200, rows[0]) : out(406, { code: 'PGRST116', message: `${rows.length} rows` });
    return out(200, rows);
  }
  if (req.method() === 'POST') {
    let body = req.postDataJSON();
    body = Array.isArray(body) ? body : [body];
    const made = [];
    for (const input of body) {
      const row = normalize(table, { id: newId(), user_id: USER, created_at: stamp(), ...input });
      row.updated_at = row.created_at;
      if (violates(table, row)) {
        if (prefer.includes('resolution=ignore-duplicates')) continue;
        return out(409, { code: '23505', message: 'duplicate key value violates unique constraint' });
      }
      db[table].push(row); made.push(row);
    }
    return wantRows ? out(201, made) : out(201, undefined);
  }
  if (req.method() === 'PATCH') {
    const patch = normalize(table, req.postDataJSON());
    const rows = db[table].filter((r) => match(r, filters));
    for (const r of rows) {
      if (violates(table, { ...r, ...patch }, r)) return out(409, { code: '23505', message: 'duplicate' });
    }
    for (const r of rows) Object.assign(r, patch, { updated_at: stamp() });
    return wantRows ? out(200, rows) : out(204, undefined);
  }
  if (req.method() === 'DELETE') {
    const rows = db[table].filter((r) => match(r, filters));
    db[table] = db[table].filter((r) => !rows.includes(r));
    return wantRows ? out(200, rows) : out(204, undefined);
  }
  return out(405, {});
}

// ---------- 시험 ----------
async function main() {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const URL_ = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Seoul', locale: 'ko-KR' });
  if (!SHOTS) await ctx.route('**/fonts.googleapis.com/**', (r) => r.abort()); // 캡처할 때만 실제 글꼴을 받는다
  const errors = [];
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.clock.setFixedTime(new Date('2027-01-05T00:30:00Z')); // 서울 오전 9시 30분
  const shot = async (name) => { if (!SHOTS) return; await page.evaluate(() => document.fonts.ready); await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true }); };
  const text = (sel) => page.locator(sel).innerText();
  const until = async (fn, what) => { for (let i = 0; i < 100; i++) { if (await fn()) return; await page.waitForTimeout(100); } throw new Error(`기다려도 안 됨: ${what} / 상태: ${await page.locator('#diary-status').innerText().catch(() => '')} / 일기: ${await page.inputValue('#diary').catch(() => '')} / 요청: ${state.requests.slice(-5).join(', ')} / 서버: ${JSON.stringify(db.journals.map((j) => [j.date, j.body, j.updated_at]))}`); };
  const step = (name) => console.log(`- ${name}`);
  const toEvening = async () => {
    await page.locator('#shell').waitFor();
    await until(async () => (await text('#day-status')) === '', '불러오기 끝');
    if (!(await page.locator('#evening').isVisible())) await page.click('#mode-evening');
    await page.locator('#evening').waitFor();
    await page.waitForTimeout(350); // 전환 효과가 끝날 때까지
  };

  step('설정 전 화면');
  await ctx.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: "export const SUPABASE_URL='';export const SUPABASE_PUBLISHABLE_KEY='';" }));
  await page.goto(URL_);
  await page.locator('#setup').waitFor();
  await ctx.unroute('**/js/config.js');
  await ctx.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: "export const SUPABASE_URL='https://test.supabase.co';export const SUPABASE_PUBLISHABLE_KEY='sb_publishable_test';" }));
  await ctx.route('https://test.supabase.co/**', api);

  step('로그인');
  await page.goto(URL_);
  await page.locator('#login').waitFor();
  await shot('01-login');
  await page.fill('#email', 'me@example.com');
  await page.fill('#password', 'wrong');
  await page.click('#login button');
  await until(async () => (await text('#login-error')) === '이메일이나 비밀번호가 맞지 않아요.', '틀린 비밀번호 안내');
  await page.fill('#password', 'right');
  await page.click('#login button');
  await page.locator('#shell').waitFor();
  await until(async () => (await text('#day-label')) === '1월 5일 화요일', '날짜 표시');
  assert.equal(await page.inputValue('#password'), '');
  assert.equal(db.keywords.length, 3, '처음 키워드 3개 저장');
  assert.equal(await page.locator('#morning').isVisible(), true, '오전에는 아침 화면');

  step('집중할 것 적기 (세 개까지)');
  const addFocus = async (t, keywordName) => {
    await page.click('#focus-add');
    await page.locator('#sheet.up').waitFor();
    await page.fill('#focus-text', t);
    if (keywordName) await page.locator('#sheet .chip', { hasText: keywordName }).click();
    await page.click('#sheet-save');
    await page.locator('#sheet').waitFor({ state: 'hidden' });
  };
  await addFocus('첫째 할 일', '결론부터');
  await addFocus('둘째 할 일', '기여');
  await shot('02-sheet-before');
  await page.click('#focus-add');
  await page.locator('#sheet.up').waitFor();
  await page.waitForTimeout(350);
  await shot('03-sheet');
  await page.fill('#focus-text', '셋째 할 일');
  await page.locator('#sheet .chip', { hasText: '내가 먼저' }).click();
  await page.click('#sheet-save');
  await page.locator('#sheet').waitFor({ state: 'hidden' });
  assert.equal(await page.locator('#focus-list li').count(), 3);
  assert.equal(await page.locator('#focus-add').isVisible(), false, '세 개면 더하기 버튼이 숨는다');
  assert.deepEqual(db.focus_items.map((f) => [f.text, f.sort_order, f.date]), [['첫째 할 일', 0, '2027-01-05'], ['둘째 할 일', 1, '2027-01-05'], ['셋째 할 일', 2, '2027-01-05']]);
  const kw = (name) => db.keywords.find((k) => k.name === name).id;
  assert.equal(db.focus_items[0].keyword_id, kw('결론부터'));

  step('빈 내용은 저장하지 않음');
  await page.locator('#focus-list button').first().click();
  await page.locator('#sheet.up').waitFor();
  await page.fill('#focus-text', '   ');
  await page.click('#sheet-save');
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#sheet').isVisible(), true);
  assert.equal(db.focus_items[0].text, '첫째 할 일');

  step('고치기와 지우기');
  await page.fill('#focus-text', '첫째 할 일 고침');
  await page.locator('#sheet .chip', { hasText: '기여' }).click();
  await page.click('#sheet-save');
  await page.locator('#sheet').waitFor({ state: 'hidden' });
  assert.equal(db.focus_items[0].text, '첫째 할 일 고침');
  assert.equal(db.focus_items[0].keyword_id, kw('기여'));
  await page.locator('#focus-list button', { hasText: '둘째 할 일' }).click();
  await page.locator('#sheet.up').waitFor();
  await page.click('#sheet-delete');
  await page.locator('#sheet').waitFor({ state: 'hidden' });
  assert.deepEqual(db.focus_items.map((f) => [f.text, f.sort_order]), [['첫째 할 일 고침', 0], ['셋째 할 일', 1]]);
  assert.equal(await page.locator('#focus-add').isVisible(), true);

  step('일정 적기 (시간순, 시간 없으면 종일)');
  const addEvent = async (title, time) => {
    await page.click('#event-add');
    await page.locator('#sheet.up').waitFor();
    await page.fill('#event-title', title);
    if (time) await page.fill('#event-time', time);
    await page.click('#sheet-save');
    await page.locator('#sheet').waitFor({ state: 'hidden' });
  };
  await addEvent('오후 약속', '15:00');
  await addEvent('아침 회의', '10:30');
  await addEvent('종일 일정');
  const times = await page.locator('#event-list .time').allInnerTexts();
  assert.deepEqual(times, ['종일', '10:30', '15:00']);
  assert.equal(db.events.find((e) => e.title === '종일 일정').time, null);
  await shot('04-morning');

  step('저녁: 돌아보기');
  await page.click('#mode-evening');
  await page.locator('#evening').waitFor();
  assert.equal(await text('#day-title'), '실제로는 어땠나요');
  const options = (i) => page.locator('.result-item').nth(i).locator('button');
  await options(0).nth(0).click(); // 했어요
  await options(1).nth(1).click(); // 조금 했어요
  await until(async () => db.focus_items[0].result === 'done' && db.focus_items[1].result === 'partial', '결과 저장');
  assert.equal(await page.locator('#day-plants use').count(), 2, '꽃 하나, 새싹 하나');
  assert.deepEqual(await page.locator('#day-plants use').evaluateAll((els) => els.map((e) => e.getAttribute('href'))), ['#e1', '#e0']);
  await options(1).nth(1).click(); // 다시 누르면 비움
  await until(async () => db.focus_items[1].result === null, '결과 비우기');

  step('일정 메모');
  const note = page.locator('#event-notes input').nth(1);
  await note.fill('결론을 먼저 말했다');
  await note.press('Tab');
  await until(async () => db.events.find((e) => e.title === '아침 회의').note === '결론을 먼저 말했다', '메모 저장');

  step('일기 자동 저장');
  await page.fill('#diary', '시험용 일기 첫 줄');
  await until(async () => (await text('#diary-status')) === '저장했어요', '저장했어요 표시');
  assert.equal(db.journals.length, 1);
  assert.equal(db.journals[0].body, '시험용 일기 첫 줄');
  await page.locator('#diary-keywords .chip', { hasText: '내가 먼저' }).click();
  await until(async () => db.journals[0].keyword_id === kw('내가 먼저'), '일기 키워드 저장');
  await page.type('#diary', ' 이어서');
  await until(async () => db.journals[0].body === '시험용 일기 첫 줄 이어서', '이어 쓴 글 저장');
  step('글 쓰는 동안 아래 바 숨김');
  await page.focus('#diary');
  assert.equal(await page.locator('.tabs.typing').count(), 1);
  await page.locator('.tabs').evaluate((el) => new Promise((r) => setTimeout(r, 300)));
  assert.ok((await page.locator('.tabs').boundingBox()).y >= 844 - 1, '바가 화면 밖으로 내려감');
  await page.locator('#diary').blur();
  assert.equal(await page.locator('.tabs.typing').count(), 0);
  await shot('05-evening');

  step('새로고침해도 남아 있음');
  await page.reload();
  await page.locator('#shell').waitFor();
  await until(async () => (await page.inputValue('#diary')) === '시험용 일기 첫 줄 이어서', '새로고침 뒤 일기');
  assert.equal(await page.locator('#diary-keywords .chip[aria-pressed=true]').innerText(), '내가 먼저');

  step('연결이 끊겼을 때: 기기에 보관했다가 다시 연결되면 올림');
  await toEvening();
  state.down = true;
  await page.type('#diary', ' 끊김');
  await until(async () => (await text('#diary-status')).includes('보관해 두었어요'), '보관 안내');
  assert.equal(db.journals[0].body, '시험용 일기 첫 줄 이어서');
  state.down = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await until(async () => db.journals[0].body === '시험용 일기 첫 줄 이어서 끊김', '다시 연결 뒤 저장');

  step('끊긴 채로 창을 닫았다가 다시 열면 올림');
  state.down = true;
  await page.type('#diary', ' 닫기전');
  await until(async () => (await text('#diary-status')).includes('보관해 두었어요'), '보관 안내 2');
  state.down = false;
  await page.reload();
  await until(async () => db.journals[0].body === '시험용 일기 첫 줄 이어서 끊김 닫기전', '다시 열 때 올림');

  step('다른 기기에서 고쳤을 때: 덮어쓰지 않고 둘 다 보여 줌');
  await toEvening();
  await until(async () => (await page.inputValue('#diary')).endsWith('닫기전'), '일기 열림');
  Object.assign(db.journals[0], { body: '다른 기기에서 쓴 글', updated_at: stamp() });
  await page.type('#diary', ' 이 기기');
  await page.locator('#conflict').waitFor({ timeout: 5000 }).catch(async (e) => { console.log(await text('#diary-status'), await page.inputValue('#diary'), state.requests.slice(-6), db.journals); throw e; });
  assert.equal(await text('#conflict-text'), '다른 기기에서 쓴 글');
  assert.equal(db.journals[0].body, '다른 기기에서 쓴 글', '다른 기기 글을 덮어쓰지 않음');
  await shot('06-conflict');
  await page.click('#conflict-merge');
  await until(async () => db.journals[0].body === '시험용 일기 첫 줄 이어서 끊김 닫기전 이 기기\n\n다른 기기에서 쓴 글', '이어 붙여 저장');
  assert.equal(await page.locator('#conflict').isVisible(), false);

  step('지난 날 쓰기');
  assert.equal(await page.locator('#next-day').isDisabled(), true, '오늘보다 뒤로는 못 감');
  await page.click('#prev-day');
  await until(async () => (await text('#day-label')) === '1월 4일 월요일', '어제로 이동');
  assert.equal(await page.locator('#to-today').isVisible(), true);
  assert.equal(await page.inputValue('#diary'), '');
  await page.fill('#diary', '어제 일기');
  await until(async () => db.journals.some((j) => j.date === '2027-01-04' && j.body === '어제 일기'), '어제 일기 저장');
  await page.click('#to-today');
  await until(async () => (await text('#day-label')) === '1월 5일 화요일', '오늘로 이동');
  assert.ok((await page.inputValue('#diary')).startsWith('시험용 일기'));

  step('하루 마치기');
  await page.click('#finish-day');
  await until(async () => (await text('#diary-status')) === '모두 저장했어요', '하루 마치기 안내');

  step('아래 탭');
  await page.click('.tabs button[data-tab=reset]');
  await page.locator('#tab-reset').waitFor();
  assert.equal(await page.locator('#tab-today').isVisible(), false);
  await page.click('.tabs button[data-tab=today]');
  await page.locator('#tab-today').waitFor();

  step('불러오기 실패 뒤 다시 시도');
  state.down = true;
  await page.click('#prev-day');
  await page.locator('#day-retry').waitFor();
  state.down = false;
  await page.click('#day-retry');
  await until(async () => (await text('#day-label')) === '1월 4일 월요일', '다시 불러오기');

  step('로그아웃');
  await page.click('#logout');
  await page.locator('#login').waitFor();
  assert.equal(await page.inputValue('#diary'), '');
  await page.reload();
  await page.locator('#login').waitFor();

  step('저녁 5시 이후에는 저녁 화면으로 시작 (PC 크기)');
  await page.clock.setFixedTime(new Date('2027-01-05T09:00:00Z')); // 서울 오후 6시
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.fill('#email', 'me@example.com');
  await page.fill('#password', 'right');
  await page.click('#login button');
  await page.locator('#evening').waitFor();
  await until(async () => (await page.inputValue('#diary')).startsWith('시험용 일기'), 'PC 일기');
  step('PC: 왼쪽 아이콘 막대, 마우스를 올리면 펼쳐짐');
  const rail = page.locator('.tabs');
  assert.equal(Math.round((await rail.boundingBox()).width), 72);
  assert.equal(Math.round((await rail.boundingBox()).x), 0);
  await page.waitForTimeout(400);
  assert.deepEqual(await page.locator('.tab-label').evaluateAll((els) => els.map((e) => getComputedStyle(e).opacity)), ['0', '0', '0'], '접힌 막대에는 이름이 안 보임');
  await shot('07-pc');
  await rail.hover();
  await page.waitForTimeout(300);
  assert.equal(Math.round((await rail.boundingBox()).width), 200);
  await shot('08-pc-rail-open');
  await page.locator('.tabs button[data-tab=memoir]').click();
  await page.locator('#tab-memoir').waitFor();

  assert.deepEqual(errors, []);
  await browser.close();
  server.close();
  console.log('통과');
}

main().catch((e) => { console.error(e); process.exit(1); });
