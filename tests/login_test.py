"""가짜 Supabase 응답으로 로그인 화면을 시험한다. 실제 서버에는 연결하지 않는다."""
import functools, http.server, json, os, pathlib, sys, threading
from playwright.sync_api import sync_playwright, expect
ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOT = os.environ.get('SHOTS')
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=str(ROOT)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{srv.server_port}/'
CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
rows, state = [], {'fail': False, 'inserts': 0}
def api(route):
    r = route.request
    def out(code, body): route.fulfill(status=code, headers=CORS, content_type='application/json', body=json.dumps(body))
    if r.method == 'OPTIONS': return out(200, {})
    if '/auth/v1/token' in r.url:
        if r.post_data_json.get('password') != 'right': return out(400, {'code': 400, 'error_code': 'invalid_credentials', 'msg': 'Invalid login credentials'})
        return out(200, {'access_token': 'a.b.c', 'token_type': 'bearer', 'expires_in': 3600, 'refresh_token': 'r', 'user': {'id': 'u1', 'aud': 'authenticated', 'email': 'me@example.com'}})
    if '/auth/v1/logout' in r.url: return route.fulfill(status=204, headers=CORS)
    if '/rest/v1/keywords' in r.url:
        if state['fail']: return out(500, {'message': 'x'})
        if r.method == 'POST':
            state['inserts'] += 1; rows.extend(r.post_data_json); return out(201, [])
        return out(200, rows)
    out(404, {})
with sync_playwright() as p:
    b = p.chromium.launch()
    c = b.new_context(viewport={'width': 390, 'height': 844})
    errors = []
    c.route('**/fonts.googleapis.com/**', lambda r: r.abort())
    pg = c.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)))
    c.route('**/js/config.js', lambda r: r.fulfill(content_type='text/javascript', body="export const SUPABASE_URL='';export const SUPABASE_PUBLISHABLE_KEY='';"))
    pg.goto(URL); expect(pg.locator('#setup')).to_be_visible()
    c.unroute('**/js/config.js')
    c.route('**/js/config.js', lambda r: r.fulfill(content_type='text/javascript', body="export const SUPABASE_URL='https://test.supabase.co';export const SUPABASE_PUBLISHABLE_KEY='sb_publishable_test';"))
    c.route('https://test.supabase.co/**', api)
    pg.goto(URL); expect(pg.locator('#login')).to_be_visible()
    if SHOT: pg.screenshot(path=SHOT + '/login.png')
    pg.fill('#email', 'me@example.com'); pg.fill('#password', 'wrong'); pg.click('#login button')
    expect(pg.locator('#login-error')).to_have_text('이메일이나 비밀번호가 맞지 않아요.')
    pg.fill('#password', 'right'); pg.click('#login button')
    expect(pg.locator('#keywords li')).to_have_text(['기여', '결론부터', '내가 먼저'])
    assert pg.input_value('#password') == ''
    if SHOT: pg.screenshot(path=SHOT + '/home.png')
    pg.reload(); expect(pg.locator('#keywords li')).to_have_count(3); assert state['inserts'] == 1
    state['fail'] = True; pg.reload(); expect(pg.locator('#retry')).to_be_visible(timeout=20000)
    state['fail'] = False; pg.click('#retry'); expect(pg.locator('#keywords li')).to_have_count(3)
    pg.click('#logout'); expect(pg.locator('#login')).to_be_visible(); expect(pg.locator('#keywords li')).to_have_count(0)
    pg.reload(); expect(pg.locator('#login')).to_be_visible()
    assert not errors, errors
    b.close()
print('통과')
