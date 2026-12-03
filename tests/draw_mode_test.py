"""「긋기: 손 가는 대로 / 꺾은 선」 시험: 자동 선을 끈 지도에서만 단추가 보이고, 꺾은 선으로 두면 ●╱●·선 위에서 그은 선이 ㄱ자 선,
손 가는 대로로 두면 끈 길 그대로. 이미 그은 선은 안 바뀜, 다시 열어도 유지, 되돌리기, 휴대폰.
쓰는 법: 앱을 띄운 뒤  python tests/draw_mode_test.py <결과폴더> [주소]"""
import sys
from playwright.sync_api import sync_playwright

O = sys.argv[1]
URL = sys.argv[2] if len(sys.argv) > 2 else "http://127.0.0.1:8765/"
fails = []


def check(name, ok):
    print(("통과" if ok else "실패"), name)
    if not ok:
        fails.append(name)


def nid(pg, text):
    return pg.evaluate("t=>{let i;walk(cur.root,n=>{if(n.text===t)i=n.id});return i}", text)


def center(pg, i):
    return pg.evaluate("i=>{const r=document.querySelector('#gN [data-act=node][data-id=\"'+i+'\"]').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}", i)


def handle(pg, i):
    pg.evaluate("i=>{selId=i;render()}", i); pg.wait_for_timeout(120)
    return pg.evaluate("(()=>{const r=document.querySelector('#gU [data-act=link] circle:nth-child(2)').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()")


def stroke(pg, path, touch=False):
    if touch:
        cdp = pg.context.new_cdp_session(pg)
        cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": path[0][0], "y": path[0][1]}]})
        for (x0, y0), (x1, y1) in zip(path, path[1:]):
            for i in range(1, 7):
                cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x0 + (x1 - x0) * i / 6, "y": y0 + (y1 - y0) * i / 6}]}); pg.wait_for_timeout(12)
        cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    else:
        pg.mouse.move(*path[0]); pg.mouse.down()
        for (x0, y0), (x1, y1) in zip(path, path[1:]):
            for i in range(1, 7): pg.mouse.move(x0 + (x1 - x0) * i / 6, y0 + (y1 - y0) * i / 6)
        pg.mouse.up()
    pg.wait_for_timeout(300)


def link_d(pg, lid):
    return pg.evaluate("i=>document.querySelector('#gE [data-act=line][data-id=\"'+i+'\"]').getAttribute('d')", lid)


def spokes(pg, words):
    for w in words:
        pg.evaluate("selId = cur.root.id; render()"); pg.click("#tSpoke"); pg.keyboard.type(w); pg.keyboard.press("Enter"); pg.wait_for_timeout(150)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(200)


def is_elbow(d):
    return d is not None and "C" not in d and ("H" in d or "V" in d)


def is_ortho(pg, d):
    """선이 가로·세로 토막으로만 이뤄졌고 꺾인 데가 있는가"""
    if d is None or "C" in d:
        return False
    pts = pg.evaluate("d=>pathPts(d)", d)
    segs = list(zip(pts, pts[1:]))
    return len(segs) >= 2 and all(abs(a[0] - b[0]) < 0.6 or abs(a[1] - b[1]) < 0.6 for a, b in segs)


with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 1280, "height": 860})
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(900)
    # 보통 나로 시작(자동 선 켬)에선 단추가 안 보임
    pg.click("#tplRow [data-tpl=me]"); pg.wait_for_timeout(600)
    check("자동 선 켬 지도: 「긋기」 단추 안 보임", not pg.is_visible("#bDraw"))
    pg.click("#bAuto"); pg.wait_for_timeout(300)
    check("자동 선을 끄면 「긋기: 손 가는 대로」 단추가 보임", pg.is_visible("#bDraw") and pg.inner_text("#bDraw") == "긋기: 손 가는 대로")
    # 선 직접 긋기 틀로 시험
    pg.goto(URL); pg.wait_for_timeout(900)
    pg.click("#tplRow [data-tpl=me-lines]"); pg.wait_for_timeout(600)
    spokes(pg, ["가", "나", "다", "라"])
    R, A, B, C, D = pg.evaluate("cur.root.id"), nid(pg, "가"), nid(pg, "나"), nid(pg, "다"), nid(pg, "라")
    pg.click("#tFit"); pg.wait_for_timeout(500)
    check("선 직접 긋기 지도: 처음엔 「긋기: 손 가는 대로」", pg.is_visible("#bDraw") and pg.inner_text("#bDraw") == "긋기: 손 가는 대로")
    # 손 가는 대로 하나 긋기 (위로 크게 돌아서)
    hx, hy = handle(pg, R); ax, ay = center(pg, A)
    stroke(pg, [(hx, hy), (hx + 30, hy - 150), ((hx + ax) / 2, hy - 200), (ax, ay)])
    L1 = pg.evaluate("cur.links[0].id"); d1 = link_d(pg, L1)
    check("손 가는 대로: 끈 길이 저장됨", len(pg.evaluate("cur.links[0].pts || []")) >= 3)
    # 꺾은 선으로 바꾸기
    pg.click("#bDraw"); pg.wait_for_timeout(300)
    check("누르면 「긋기: 꺾은 선」", pg.inner_text("#bDraw") == "긋기: 꺾은 선" and pg.evaluate("cur.draw") == "elbow")
    check("이미 그은 선은 그대로", link_d(pg, L1) == d1)
    # 꺾은 선으로 긋기: 위로 크게 돌아 그려도 ㄱ자 선
    hx, hy = handle(pg, R); bx, by = center(pg, B)
    pg.mouse.move(hx, hy); pg.mouse.down()
    for i in range(1, 7): pg.mouse.move(hx + 10 * i, hy - 25 * i)
    pg.mouse.move(bx, by + 4)
    shot = pg.evaluate("document.querySelectorAll('#gU path[stroke-dasharray]').length")
    pv = pg.evaluate("[...document.querySelectorAll('#gU path[stroke-dasharray]')].map(e=>e.getAttribute('d'))")
    print("미리보기:", pv)
    check("긋는 동안 가로·세로로 꺾인 선을 미리 보여 줌", any(is_ortho(pg, d) for d in pv))
    pg.mouse.up(); pg.wait_for_timeout(300)
    ls = pg.evaluate("cur.links"); l2 = ls[-1]
    check("꺾은 선으로 그은 선: 가로·세로로 꺾인 선", len(ls) == 2 and l2.get("ortho") == 1 and is_ortho(pg, link_d(pg, l2["id"])))
    # 그림 속 문제: 가운데 칸을 사이에 둔 두 칸(나 ― 가운데 ― 가)을 위로 돌아서 그으면 가운데 칸 위로 돌아가는 꺾은 선 (겹치지 않아 보임)
    pg.evaluate("selId=null; render()")
    hx, hy = handle(pg, B); ax, ay = center(pg, A)
    top = pg.evaluate("(()=>{const r=document.querySelector('#gN [data-act=node][data-id=\"'+cur.root.id+'\"]').getBoundingClientRect();return r.y})()")
    stroke(pg, [(hx, hy), (hx + 4, top - 90), (ax - 6, top - 95), (ax, ay)])
    ls = pg.evaluate("cur.links"); l3 = ls[-1]
    d3 = link_d(pg, l3["id"]); p3 = pg.evaluate("d=>pathPts(d)", d3)
    rt = pg.evaluate("(()=>{const n=cur.root;return n._y})()")
    check("가운데 칸을 돌아서 그으면 가운데 칸 위로 돌아가는 꺾은 선 (겹쳐 숨지 않음)", l3.get("a") == B and l3.get("b") == A and is_ortho(pg, d3) and min(p[1] for p in p3) < rt - 20)
    # 선 위에서 갈래 선도 ㄱ자
    pg.evaluate("selId=null; render()")
    L2 = l2["id"]
    # 선 위에서 칸·단추에 가리지 않은 자리를 고른다
    sx, sy = pg.evaluate("i=>{const el=document.querySelector('#gE [data-act=line][data-id=\"'+i+'\"]'),L=el.getTotalLength(),m=el.getScreenCTM();for(const f of [0.6,0.5,0.7,0.4,0.8,0.3]){const q=el.getPointAtLength(L*f),x=q.x*m.a+m.e,y=q.y*m.d+m.f;if(document.elementFromPoint(x,y)===el)return [x,y]}const q=el.getPointAtLength(L*0.6);return [q.x*m.a+m.e,q.y*m.d+m.f]}", L2)
    cx, cy = center(pg, C)
    print("시작 자리:", pg.evaluate(f"(()=>{{const e=document.elementFromPoint({sx},{sy});return e.tagName+' '+(e.dataset.act||'')+' '+(e.dataset.id||'')}})()"), L2, (sx, sy), (cx, cy))
    stroke(pg, [(sx, sy), (sx + 60, sy + 80), (cx, cy)]); print("알림:", pg.inner_text("#toast"))
    ls = pg.evaluate("cur.links"); br = ls[-1]; print("갈래:", len(ls), br, link_d(pg, br["id"]))
    check("꺾은 선으로 둔 채 선 위에서 갈래 선 → 가로·세로로 꺾인 선", len(ls) == 4 and br.get("src") and br.get("ortho") == 1 and is_ortho(pg, link_d(pg, br["id"])))
    pg.screenshot(path=f"{O}/draw_elbow.png")
    # 다시 열어도 유지
    pg.wait_for_timeout(500); pg.reload(); pg.wait_for_timeout(1000)
    pg.click("#mapList > *:first-child"); pg.wait_for_timeout(800)
    check("다시 열어도 「긋기: 꺾은 선」과 선 모양 그대로", pg.inner_text("#bDraw") == "긋기: 꺾은 선" and link_d(pg, L1) == d1 and is_ortho(pg, link_d(pg, L2)))
    # 되돌리기 / 다시 손 가는 대로
    pg.click("#bDraw"); pg.wait_for_timeout(200)
    check("다시 누르면 「긋기: 손 가는 대로」", pg.inner_text("#bDraw") == "긋기: 손 가는 대로" and not pg.evaluate("cur.draw"))
    pg.keyboard.press("Control+z"); pg.wait_for_timeout(200)
    check("되돌리기 → 「긋기: 꺾은 선」", pg.inner_text("#bDraw") == "긋기: 꺾은 선")
    pg.click("#bDraw"); pg.wait_for_timeout(200)
    pg.click("#tFit"); pg.wait_for_timeout(400)
    hx, hy = handle(pg, R); dx_, dy_ = center(pg, D)
    w = ((hx + dx_) / 2, max(hy, dy_) + 140)
    stroke(pg, [(hx, hy), w, (dx_, dy_)])
    ls = pg.evaluate("cur.links")
    check("손 가는 대로로 돌리면 다시 끈 길 그대로", len(ls) == 5 and len(ls[-1].get("pts", [])) >= 3 and not ls[-1].get("ortho"))
    check("화면 오류 없음", not errs)
    if errs: print(errs)

    # 휴대폰
    ctx = b.new_context(viewport={"width": 390, "height": 760}, is_mobile=True, has_touch=True)
    ph = ctx.new_page(); perr = []; ph.on("pageerror", lambda e: perr.append(str(e)))
    ph.goto(URL); ph.wait_for_timeout(900)
    ph.click("#tplRow [data-tpl=me-lines]"); ph.wait_for_timeout(600)
    spokes(ph, ["하나", "둘"])
    ph.click("#tFit"); ph.wait_for_timeout(400)
    check("휴대폰: 「긋기」 단추 보임", ph.is_visible("#bDraw"))
    ph.locator("#bDraw").tap(); ph.wait_for_timeout(200)
    R2, H = ph.evaluate("cur.root.id"), nid(ph, "하나")
    hx, hy = handle(ph, R2); tx, ty = center(ph, H)
    stroke(ph, [(hx, hy), ((hx + tx) / 2, hy + 100), (tx, ty)], touch=True)
    ls = ph.evaluate("cur.links")
    check("휴대폰: 꺾은 선으로 손가락 긋기 → 가로·세로로 꺾인 선", len(ls) == 1 and ls[0].get("ortho") == 1 and is_ortho(ph, link_d(ph, ls[0]["id"])))
    check("휴대폰: 화면 오류 없음", not perr)
    ph.screenshot(path=f"{O}/draw_phone.png")
    b.close()

print("실패", len(fails), "건", fails)
sys.exit(1 if fails else 0)
