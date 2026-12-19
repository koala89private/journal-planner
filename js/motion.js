// 화면 전환 효과. 설계서 5장의 기준대로 정해진 곳에서만 짧게 쓴다.
// 브라우저가 지원하지 않거나 '동작 줄이기'가 켜져 있으면 효과 없이 바로 바꾼다.
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// kind: 없음(효과 없음) | 'fade' | 'slide-left' | 'slide-right' | 'push-left' | 'push-right'
export function swap(kind, update) {
  if (!kind || !document.startViewTransition || reduced()) { update(); return Promise.resolve(); }
  const root = document.documentElement;
  root.dataset.vt = kind;
  const t = document.startViewTransition(update);
  return t.finished.catch(() => {}).finally(() => { if (root.dataset.vt === kind) delete root.dataset.vt; });
}

// 아래에서 올라오는 시트. <dialog>를 열고 닫을 때 위아래로 움직인다.
export function openSheet(dialog) {
  dialog.classList.remove('up');
  dialog.showModal();
  requestAnimationFrame(() => requestAnimationFrame(() => dialog.classList.add('up')));
}

export function closeSheet(dialog) {
  if (!dialog.open) return;
  dialog.classList.remove('up');
  if (reduced()) { dialog.close(); return; }
  let done = false;
  const finish = () => { if (!done) { done = true; dialog.close(); } };
  dialog.addEventListener('transitionend', finish, { once: true });
  setTimeout(finish, 400);
}
