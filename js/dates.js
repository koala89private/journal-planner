// 날짜는 모두 한국 시간 기준의 'YYYY-MM-DD' 문자열로 다룬다.
const TZ = 'Asia/Seoul';
const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const hour = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' });
const weekday = new Intl.DateTimeFormat('ko-KR', { timeZone: 'UTC', weekday: 'long' });

const toUtc = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };

export const todayStr = (now = new Date()) => ymd.format(now);
export const seoulHour = (now = new Date()) => Number(hour.format(now)) % 24;
export const addDays = (s, n) => { const t = toUtc(s); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
export const dayLabel = (s) => { const [, m, d] = s.split('-').map(Number); return `${m}월 ${d}일 ${weekday.format(toUtc(s))}`; };
