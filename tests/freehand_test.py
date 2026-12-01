"""손 가는 대로 선 긋기 시험: ●╱● 손잡이·선 위에서 끈 길 그대로 선이 남는다(「선:」 칸과 상관없음),
다시 열어도 유지, 칸을 옮기면 선 끝이 따라감, 되돌리기, 휴대폰 손가락, 보통 「나로 시작」에서도.
쓰는 법: 앱을 띄운 뒤  python tests/freehand_test.py <결과폴더> [주소]"""
import math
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
    return pg.evaluate("(t=>{let i;walk(cur.root,n=>{if(n.text===t)i=n.id});return i})(" + repr(text) + ")")


def center(pg, i):
    return pg.evaluate(f"(()=>{{const r=document.querySelector('#gN [data-act=node][data-id=\"{i}\"]').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}})()")


def to_map(pg, x, y):
    return pg.evaluate(f"(()=>{{const p=toMap({x},{y});return [p.x,p.y]}})()")


def stroke(pg, path, touch=False):
    """화면 점들을 차례로 지나며 끈다"""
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
    return pg.evaluate(f"document.querySelector('#gE [data-act=line][data-id=\"{lid}\"]').getAttribute('d')")


def near(pg, lid, mp, tol=6):
    """그려진 선이 지도 자리 mp 를 tol 안으로 지나는가"""
    pts = pg.evaluate(f"pathPts({link_d(pg, lid)!r})")
    return min(math.hypot(p[0] - mp[0], p[1] - mp[1]) for p in pts) <= tol


def spokes(pg, words):
    for w in words:
        pg.evaluate("selId = cur.root.id; render()"); pg.click("#tSpoke"); pg.keyboard.type(w); pg.keyboard.press("Enter"); pg.wait_for_timeout(150)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(200)


def handle(pg, i):
    pg.evaluate(f"selId={i!r}; render()"); pg.wait_for_timeout(120)
    return pg.evaluate("(()=>{const r=document.querySelector('#gU [data-act=link] circle:nth-child(2)').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()")


with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 1280, "height": 860})
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(900)
    pg.click("#tplRow [data-tpl=me-lines]"); pg.wait_for_timeout(600)
    spokes(pg, ["가", "나", "다"])
    R, A, B, C = pg.evaluate("cur.root.id"), nid(pg, "가"), nid(pg, "나"), nid(pg, "다")
    pg.click("#tFit"); pg.wait_for_timeout(500)
    # 손잡이에서 위로 크게 돌아 「가」로 가는 길
    hx, hy = handle(pg, R); ax, ay = center(pg, A)
    w1 = (hx + 30, hy - 160); w2 = ((hx + ax) / 2, hy - 220)
    stroke(pg, [(hx, hy), w1, w2, (ax, ay)])
    links = pg.evaluate("cur.links")
    check("손잡이로 선 하나 생김", len(links) == 1 and links[0]["a"] == R and links[0]["b"] == A)
    L1 = links[0]["id"] if links else None
    check("끈 길(점들)이 저장됨", links and len(links[0].get("pts", [])) >= 3)
    m1, m2 = to_map(pg, *w1), to_map(pg, *w2)
    check("그려진 선이 끈 길을 그대로 지남(위로 돌아간 두 점)", L1 and near(pg, L1, m1) and near(pg, L1, m2))
    check("「선:」 칸이 이 선을 바꾸지 않음(숨겨짐)", pg.eval_on_selector("#selEdge", "e=>getComputedStyle(e).display") == "none")
    pg.screenshot(path=f"{O}/freehand.png")
    # 선 위에서 아래로 S자로 끌어 「다」에 닿는 갈래 선
    pg.evaluate("selId=null; render()")
    sx, sy = pg.evaluate(f"(()=>{{const el=document.querySelector('#gE [data-act=line][data-id=\"{L1}\"]'),L=el.getTotalLength(),q=el.getPointAtLength(L*0.5),m=el.getScreenCTM();return [q.x*m.a+m.e,q.y*m.d+m.f]}})()")
    cx, cy = center(pg, C)
    v1 = (sx + 80, sy + 60); v2 = (sx - 40, (sy + cy) / 2 + 40)
    stroke(pg, [(sx, sy), v1, v2, (cx, cy)])
    links = pg.evaluate("cur.links")
    br = [l for l in links if l.get("src")]
    check("선 위에서 갈래 선 생김", len(br) == 1 and br[0]["b"] == C and br[0]["src"]["id"] == L1)
    if br:
        L2 = br[0]["id"]
        check("갈래 선도 끈 길 그대로", near(pg, L2, to_map(pg, *v1)) and near(pg, L2, to_map(pg, *v2)))
        # 고리·튐 없음: 그려진 선이 저장된 길 둘레(+10)를 벗어나지 않음
        for lid in (L1, L2):
            ok = pg.evaluate(f"""(()=>{{const l=cur.links.find(x=>x.id==={lid!r}),d=document.querySelector('#gE [data-act=line][data-id="{lid}"]').getAttribute('d');
              const P=pathPts(d),S=[...l.pts,...P.slice(0,1),...P.slice(-1)];const x1=Math.min(...S.map(p=>p[0]))-10,x2=Math.max(...S.map(p=>p[0]))+10,y1=Math.min(...S.map(p=>p[1]))-10,y2=Math.max(...S.map(p=>p[1]))+10;
              return P.every(p=>p[0]>=x1&&p[0]<=x2&&p[1]>=y1&&p[1]<=y2)}})()""")
            check("선에 고리·튐 없음 " + ("(손잡이 선)" if lid == L1 else "(갈래 선)"), ok)
    # 다시 열어도 그대로
    d_before = link_d(pg, L1)
    pg.wait_for_timeout(500); pg.reload(); pg.wait_for_timeout(1000)
    pg.click("#mapList > *:first-child"); pg.wait_for_timeout(800)
    check("다시 열어도 같은 선", link_d(pg, L1) == d_before)
    # 「가」를 옮기면 선 끝이 따라감, 시작 쪽은 그대로
    pg.click("#tFit"); pg.wait_for_timeout(500)
    ax, ay = center(pg, A)
    pg.mouse.move(ax, ay); pg.mouse.down()
    for i in range(1, 13): pg.mouse.move(ax + 90 * i / 12, ay + 70 * i / 12)
    pg.mouse.up(); pg.wait_for_timeout(400)
    pts = pg.evaluate(f"pathPts({link_d(pg, L1)!r})")
    a = pg.evaluate(f"(()=>{{const n=findNode(cur.root,{A!r}).n;return [n._x,n._y,n._w,n._h]}})()")
    end = pts[-1]
    on_edge = a[0] - 2 <= end[0] <= a[0] + a[2] + 2 and a[1] - 2 <= end[1] <= a[1] + a[3] + 2
    check("칸을 옮기면 선 끝이 그 칸 테두리에 붙어 따라감", on_edge)
    p0 = pg.evaluate(f"pathPts({d_before!r})[0]")
    print("시작점 전후:", p0, pts[0])
    r = pg.evaluate("(()=>{const n=cur.root;return [n._x,n._y,n._w,n._h]})()")
    on_r = (abs(pts[0][1] - r[1]) < 1 or abs(pts[0][1] - r[1] - r[3]) < 1 or abs(pts[0][0] - r[0]) < 1 or abs(pts[0][0] - r[0] - r[2]) < 1) and r[0] - 1 <= pts[0][0] <= r[0] + r[2] + 1 and r[1] - 1 <= pts[0][1] <= r[1] + r[3] + 1
    check("선 시작은 그대로 「나」 칸 테두리에 붙어 있음", on_r)
    pg.keyboard.press("Control+z"); pg.wait_for_timeout(300)
    check("되돌리기로 원래 선", link_d(pg, L1) == d_before)
    check("화면 오류 없음", not errs)
    if errs: print(errs)

    # 휴대폰 손가락
    ctx = b.new_context(viewport={"width": 390, "height": 760}, is_mobile=True, has_touch=True)
    ph = ctx.new_page(); perr = []; ph.on("pageerror", lambda e: perr.append(str(e)))
    ph.goto(URL); ph.wait_for_timeout(900)
    ph.click("#tplRow [data-tpl=me-lines]"); ph.wait_for_timeout(600)
    spokes(ph, ["하나", "둘"])
    ph.click("#tFit"); ph.wait_for_timeout(500)
    R2, H = ph.evaluate("cur.root.id"), nid(ph, "하나")
    hx, hy = handle(ph, R2); tx, ty = center(ph, H)
    t1 = ((hx + tx) / 2, max(hy, ty) + 120)
    stroke(ph, [(hx, hy), t1, (tx, ty)], touch=True)
    ls = ph.evaluate("cur.links")
    check("휴대폰: 손가락으로 끈 길 그대로 선", len(ls) == 1 and len(ls[0].get("pts", [])) >= 3 and near(ph, ls[0]["id"], to_map(ph, *t1), 8))
    check("휴대폰: 화면 오류 없음", not perr)
    ph.screenshot(path=f"{O}/freehand_phone.png")

    # 보통 「나로 시작」에서도 그은 선은 끈 길 그대로
    pg.goto(URL); pg.wait_for_timeout(900)
    pg.click("#tplRow [data-tpl=me]"); pg.wait_for_timeout(600)
    spokes(pg, ["라", "마"])
    pg.click("#tFit"); pg.wait_for_timeout(500)
    R3, X, Y = pg.evaluate("cur.root.id"), nid(pg, "라"), nid(pg, "마")
    hx, hy = handle(pg, X); yx, yy = center(pg, Y)
    u1 = ((hx + yx) / 2, max(hy, yy) + 150)
    stroke(pg, [(hx, hy), u1, (yx, yy)])
    ls = pg.evaluate("cur.links")
    check("보통 나로 시작: 그은 선도 끈 길 그대로", len(ls) == 1 and near(pg, ls[0]["id"], to_map(pg, *u1)))
    check("보통 나로 시작: 「선:」 칸은 그대로 보임(가지 선에 쓰임)", pg.eval_on_selector("#selEdge", "e=>getComputedStyle(e).display") != "none")
    b.close()

print("실패", len(fails), "건", fails)
sys.exit(1 if fails else 0)
