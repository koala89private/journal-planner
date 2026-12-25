/* 개인 저널 플래너: 구글 캘린더 읽기 전용 다리 (Apps Script) */
/* 하는 일: 플래너가 열쇠와 날짜를 보내면, 구글 캘린더 왼쪽 목록에서 체크해 둔 캘린더들의 그날 일정에서 제목, 시간, 장소, 일정 ID만 돌려준다. */
/* 설명, 참석자는 밖으로 내보내지 않는다. 캘린더를 바꾸는 기능은 없다. */
/* 휴대폰 복사로 줄바꿈이 사라져도 동작하도록 한 줄 주석(//)을 쓰지 않고 문장마다 세미콜론을 붙인다. */

var TZ = 'Asia/Seoul';
var MAX_TEXT = 300;

/* 처음 한 번, 그리고 열쇠를 바꾸고 싶을 때 편집기에서 실행한다. */
/* 열쇠는 실행 기록에 남기지 않는다. 프로젝트 설정 > 스크립트 속성의 KEY 값에서 복사한다. */
function setup() {
  var key = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('KEY', key);
  CalendarApp.getDefaultCalendar().getName();
  console.log('새 열쇠를 만들었어요. 예전 열쇠는 이제 쓸 수 없어요. 왼쪽 톱니바퀴(프로젝트 설정) > 스크립트 속성 > KEY 값을 복사하세요.');
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  var key = PropertiesService.getScriptProperties().getProperty('KEY');
  if (!key || !sameText(String(p.key || ''), key)) {
    return reply({ error: 'key' });
  }
  var date = String(p.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return reply({ error: 'date' });
  }
  var start = Utilities.parseDate(date + ' 00:00:00', TZ, 'yyyy-MM-dd HH:mm:ss');
  var end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  var calendars = CalendarApp.getAllCalendars();
  var out = [];
  var seen = {};
  for (var c = 0; c < calendars.length; c++) {
    var cal = calendars[c];
    if (!cal.isSelected() || cal.isHidden()) {
      continue;
    }
    var owned = cal.isOwnedByMe();
    var events = cal.getEvents(start, end);
    for (var i = 0; i < events.length; i++) {
      var item = toItem(events[i], date, owned);
      if (item && !seen[item.id]) {
        seen[item.id] = true;
        out.push(item);
      }
    }
  }
  return reply({ date: date, events: out });
}

function toItem(ev, date, owned) {
  if (myStatus(ev) === CalendarApp.GuestStatus.NO) {
    return null;
  }
  var begin = ev.getStartTime();
  var allDay = ev.isAllDayEvent();
  var startsToday = Utilities.formatDate(begin, TZ, 'yyyy-MM-dd') === date;
  return {
    id: String(ev.getId()) + '@' + begin.getTime(),
    title: cut(ev.getTitle()) || (owned ? '(제목 없음)' : '바쁨'),
    time: allDay || !startsToday ? null : Utilities.formatDate(begin, TZ, 'HH:mm'),
    location: cut(ev.getLocation()) || null
  };
}

/* 공유받은 캘린더에서는 내 응답 상태를 읽을 수 없을 때가 있다. */
function myStatus(ev) {
  try {
    return ev.getMyStatus();
  } catch (e) {
    return null;
  }
}

function cut(text) {
  return String(text || '').trim().slice(0, MAX_TEXT);
}

function sameText(a, b) {
  if (a.length !== b.length) {
    return false;
  }
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
