import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';

const $ = (id) => document.getElementById(id);
const SCREENS = ['loading', 'setup', 'login', 'home'];
const show = (name) => SCREENS.forEach((id) => { $(id).hidden = id !== name; });

// 2027년 첫 키워드. 처음 로그인할 때 한 번만 저장하고, 이후에는 저장된 값을 읽는다.
const FIRST_KEYWORDS = [
  { year: 2027, name: '기여', flower: 'yellow', sort_order: 0 },
  { year: 2027, name: '결론부터', flower: 'tulip', sort_order: 1 },
  { year: 2027, name: '내가 먼저', flower: 'white', sort_order: 2 },
];

if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) show('setup');
else start(window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY));

function start(db) {
  let userId = null;

  async function readKeywords() {
    const { data, error } = await db.from('keywords').select('name, flower').eq('year', 2027).order('sort_order');
    if (error) throw error;
    return data;
  }

  async function loadHome() {
    const forUser = userId;
    $('home-status').textContent = '키워드를 불러오는 중이에요.';
    $('keywords').replaceChildren();
    $('retry').hidden = true;
    try {
      let rows = await readKeywords();
      if (!rows.length) {
        const { error } = await db.from('keywords').upsert(FIRST_KEYWORDS, { onConflict: 'user_id,year,name', ignoreDuplicates: true });
        if (error) throw error;
        rows = await readKeywords();
      }
      if (forUser !== userId) return;
      $('keywords').replaceChildren(...rows.map((k) => {
        const li = document.createElement('li');
        li.textContent = k.name;
        li.dataset.flower = k.flower;
        return li;
      }));
      $('home-status').textContent = '저장과 불러오기가 잘 돼요. 2027년 키워드예요.';
    } catch {
      if (forUser !== userId) return;
      $('home-status').textContent = '키워드를 불러오지 못했어요. 인터넷 연결과 데이터 표 설정을 확인해 주세요.';
      $('retry').hidden = false;
    }
  }

  db.auth.onAuthStateChange((_event, session) => {
    const next = session?.user.id ?? null;
    if (next && next === userId) return;
    userId = next;
    if (!next) {
      $('keywords').replaceChildren();
      show('login');
      return;
    }
    show('home');
    // 로그인 처리가 끝난 뒤에 불러온다. 이 콜백 안에서 바로 요청하면 멈출 수 있다.
    setTimeout(loadHome, 0);
  });

  $('login').addEventListener('submit', async (e) => {
    e.preventDefault();
    const button = e.target.querySelector('button');
    button.disabled = true;
    $('login-error').textContent = '';
    const { error } = await db.auth.signInWithPassword({ email: $('email').value.trim(), password: $('password').value });
    button.disabled = false;
    if (!error) { $('password').value = ''; return; }
    $('login-error').textContent = error.code === 'invalid_credentials'
      ? '이메일이나 비밀번호가 맞지 않아요.'
      : '로그인하지 못했어요. 인터넷 연결을 확인하고 잠시 뒤 다시 시도해 주세요.';
  });

  $('retry').addEventListener('click', loadHome);
  $('logout').addEventListener('click', async () => {
    $('logout').disabled = true;
    const { error } = await db.auth.signOut({ scope: 'local' });
    $('logout').disabled = false;
    if (error) $('home-status').textContent = '로그아웃하지 못했어요. 다시 눌러 주세요.';
  });
}
