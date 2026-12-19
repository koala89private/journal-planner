import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';
import { swap } from './motion.js';
import { createToday } from './today.js';

const $ = (id) => document.getElementById(id);
const GATE = ['loading', 'setup', 'login'];

// name: 'loading' | 'setup' | 'login' | 'shell'
function show(name, kind) {
  return swap(kind, () => {
    $('gate').hidden = name === 'shell';
    $('shell').hidden = name !== 'shell';
    GATE.forEach((id) => { $(id).hidden = id !== name; });
  });
}

if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) show('setup');
else start(window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY));

function start(db) {
  let userId = null;
  const today = createToday(db);

  function showTab(name, kind = 'fade') {
    const tabs = document.querySelectorAll('.tabs button');
    if ([...tabs].find((b) => b.dataset.tab === name)?.getAttribute('aria-current') === 'page') return;
    swap(kind, () => {
      for (const b of tabs) {
        if (b.dataset.tab === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
        $(`tab-${b.dataset.tab}`).hidden = b.dataset.tab !== name;
      }
      window.scrollTo(0, 0);
      bar.classList.remove('tucked');
    });
  }
  for (const b of document.querySelectorAll('.tabs button')) b.addEventListener('click', () => showTab(b.dataset.tab));

  // 휴대폰에서 아래 바: 글을 쓰는 동안과 아래로 스크롤할 때는 숨기고, 위로 올리거나 끝에 닿으면 다시 보인다.
  const bar = document.querySelector('.tabs');
  const isField = (el) => el?.matches?.('input, textarea');
  document.addEventListener('focusin', (e) => { if (isField(e.target)) bar.classList.add('typing'); });
  document.addEventListener('focusout', (e) => { if (isField(e.target) && !isField(e.relatedTarget)) bar.classList.remove('typing'); });
  let lastY = window.scrollY;
  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    const atEnd = window.innerHeight + y >= document.documentElement.scrollHeight - 8;
    if (atEnd || y < 80) bar.classList.remove('tucked');
    else if (Math.abs(y - lastY) > 8) bar.classList.toggle('tucked', y > lastY);
    if (Math.abs(y - lastY) > 8 || atEnd) lastY = y;
  }, { passive: true });

  let firstSession = true;
  db.auth.onAuthStateChange((_event, session) => {
    const next = session?.user.id ?? null;
    const wasFirst = firstSession;
    firstSession = false;
    if (next && next === userId) return;
    userId = next;
    if (!next) {
      today.close();
      show('login', wasFirst ? null : 'fade');
      return;
    }
    // 로그인 처리가 끝난 뒤에 불러온다. 이 콜백 안에서 바로 요청하면 멈출 수 있다.
    setTimeout(() => {
      if (userId !== next) return;
      showTab('today', null);
      show('shell', wasFirst ? null : 'fade');
      today.open(next);
    }, 0);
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

  $('logout').addEventListener('click', async () => {
    $('logout').disabled = true;
    await today.flush();
    const { error } = await db.auth.signOut({ scope: 'local' });
    $('logout').disabled = false;
    if (error) $('day-status').textContent = '로그아웃하지 못했어요. 다시 눌러 주세요.';
  });
}
