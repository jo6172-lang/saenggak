"""선 직접 긋기 시험: 「나로 시작 (선 직접 긋기)」로 시작하면 선 없이 칸만, 손잡이로 칸끼리 선 긋기·지우기·되돌리기, 선 모양 따름,
새로고침 뒤 유지, 보통 「나로 시작」은 선 그대로, 선 꺾기 기능은 없음, 휴대폰.
쓰는 법: 앱을 띄운 뒤  python tests/line_test.py <결과폴더> [주소]"""
import sys
from playwright.sync_api import sync_playwright

O = sys.argv[1]
URL = sys.argv[2] if len(sys.argv) > 2 else "http://127.0.0.1:8765/"
fails = []


def check(name, ok):
    print(("통과" if ok else "실패"), name)
    if not ok:
        fails.append(name)


SPT = """((s,f=0.5)=>{const el=document.querySelector(s); if(!el) return null; if(el.tagName==='path'){const L=el.getTotalLength(),p=el.getPointAtLength(L*f),m=el.getScreenCTM();return [p.x*m.a+m.e,p.y*m.d+m.f]}
  const b=el.getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})"""
VISIBLE_LINES = "document.querySelectorAll('#gE path:not([data-act])').length"


def spt(pg, sel, f=0.5):
    return pg.evaluate(SPT + "(" + repr(sel) + "," + str(f) + ")")


def nid(pg, text):
    return pg.evaluate("(t=>{let i;walk(cur.root,n=>{if(n.text===t)i=n.id});return i})(" + repr(text) + ")")


def mdrag(pg, x, y, dx, dy, touch=False):
    if touch:
        cdp = pg.context.new_cdp_session(pg)
        send = lambda t, xx, yy: cdp.send("Input.dispatchTouchEvent", {"type": t, "touchPoints": [] if t == "touchEnd" else [{"x": xx, "y": yy}]})
        send("touchStart", x, y)
        for i in range(1, 13): send("touchMove", x + dx * i / 12, y + dy * i / 12); pg.wait_for_timeout(16)
        send("touchEnd", x + dx, y + dy)
    else:
        pg.mouse.move(x, y); pg.mouse.down()
        for i in range(1, 13): pg.mouse.move(x + dx * i / 12, y + dy * i / 12)
        pg.mouse.up()
    pg.wait_for_timeout(250)


def link(pg, a, b, touch=False):
    pg.evaluate(f"selId={a!r}; render()"); pg.wait_for_timeout(120)
    lx, ly = spt(pg, "#gU [data-act=link] circle:nth-child(2)")
    tx, ty = spt(pg, f'#gN [data-act=node][data-id="{b}"]')
    mdrag(pg, lx, ly, tx - lx, ty - ly, touch)


def start_manual(pg):
    pg.goto(URL); pg.wait_for_timeout(900)
    pg.click("#tplRow [data-tpl=me-lines]"); pg.wait_for_timeout(600)
    for w in ["목표", "배경", "사용자"]:
        pg.evaluate("selId = cur.root.id; render()"); pg.click("#tSpoke"); pg.keyboard.type(w); pg.keyboard.press("Enter"); pg.wait_for_timeout(150)
    pg.keyboard.press("Escape"); pg.click("#tFit"); pg.wait_for_timeout(600)


with sync_playwright() as p:
    b = p.chromium.launch()
    errs = []
    pg = b.new_context(viewport={"width": 1280, "height": 800}).new_page()
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(900)
    tpl = pg.eval_on_selector_all("#tplRow [data-tpl]", "e=>e.map(x=>x.dataset.tpl)")
    check("시작 틀에 「나로 시작 (선 직접 긋기)」가 있음 (보통 「나로 시작」 바로 옆)", tpl[:2] == ["me", "me-lines"])
    start_manual(pg)
    R = pg.evaluate("cur.root.id"); G = nid(pg, "목표"); B = nid(pg, "배경"); U = nid(pg, "사용자")
    check("선 직접 긋기로 시작 → 지도에 표시가 남음", pg.evaluate("cur.lines") == "manual")
    check("하위 칸을 만들어도 선이 하나도 없음 (칸만)", pg.evaluate("cur.root.children.length") == 3 and pg.evaluate(VISIBLE_LINES) == 0)
    pg.screenshot(path=O + "/manual_boxes.png")
    link(pg, R, G)
    check("「나」 손잡이를 「목표」까지 끌면 선이 생김", len(pg.evaluate("cur.links")) == 1 and pg.evaluate(VISIBLE_LINES) == 1)
    check("그은 선은 실선(점선 아님)", pg.locator("#gE path[stroke-dasharray]").count() == 0)
    check("선을 그은 뒤에도 「나」가 골라져 있어 바로 또 그을 수 있음", pg.evaluate("selId") == R and pg.locator("#gU [data-act=link]").count() == 1)
    link(pg, R, B); link(pg, G, U)
    check("칸 아무끼리나 선 긋기 (나→배경, 목표→사용자)", len(pg.evaluate("cur.links")) == 3 and pg.evaluate(VISIBLE_LINES) == 3)
    old_ids = pg.evaluate("cur.links.map(l=>l.id)")
    link(pg, U, G)
    new_ids = pg.evaluate("cur.links.map(l=>l.id)")
    # 판 18부터: 같은 두 칸에 다시 그으면 새 선으로 바뀐다 (두 개가 되지 않음)
    check("같은 두 칸에 다시 그으면 새 선으로 바뀜 (두 개 안 됨)", len(new_ids) == 3 and len(set(new_ids) - set(old_ids)) == 1 and pg.evaluate("cur.links.filter(l=>(l.a===%r&&l.b===%r)||(l.a===%r&&l.b===%r)).length" % (U, G, G, U)) == 1)
    # 판 15부터: 그은 선은 끈 길 그대로라 「선:」 칸이 바꾸지 않는다 → 이 지도에선 「선:」 칸을 숨긴다
    check("그은 선마다 끈 길이 저장되고 「선:」 칸은 숨겨짐", all(len(l.get("pts", [])) >= 2 for l in pg.evaluate("cur.links")) and pg.eval_on_selector("#selEdge", "e=>getComputedStyle(e).display") == "none")
    pg.screenshot(path=O + "/manual_lines.png")
    lid = pg.evaluate("cur.links[0].id")
    x, y = spt(pg, f'#gE [data-act=line][data-id="{lid}"]'); pg.mouse.click(x, y); pg.wait_for_timeout(200)
    check("선을 누르면 골라짐", pg.evaluate("selLine && selLine.id") == lid)
    # 선 색 바꾸기
    x, y = spt(pg, f'#gE [data-act=line][data-id="{lid}"]'); pg.mouse.click(x, y); pg.wait_for_timeout(200)
    check("선을 누르면 아래에 「선 색」 막대가 보임", pg.is_visible("#lineBar") and pg.locator("#lineColors button").count() >= 8)
    pg.click('#lineColors [data-lc="#e03131"]'); pg.wait_for_timeout(200)
    vis_d = pg.evaluate(f"(()=>{{const h=document.querySelector('#gE [data-act=line][data-id=\"{lid}\"]');return h.previousElementSibling.getAttribute('stroke')}})()")
    check("색을 누르면 그 선만 그 색으로 바뀜", pg.evaluate("cur.links[0].color") == "#e03131" and vis_d == "#e03131" and pg.evaluate("cur.links[1].color") is None)
    pg.screenshot(path=O + "/line_color.png")
    pg.keyboard.press("Control+z"); pg.wait_for_timeout(150)
    check("되돌리기 → 원래 색", pg.evaluate("cur.links[0].color") is None)
    pg.keyboard.press("Control+y"); pg.wait_for_timeout(150)
    x, y = spt(pg, f'#gE [data-act=line][data-id="{lid}"]'); pg.mouse.click(x, y); pg.wait_for_timeout(150)
    pg.click('#lineColors [data-lc="#2b2a28"]'); pg.click('#lineColors [data-lc=""]'); pg.wait_for_timeout(150)
    check("「자동」 → 칸 색을 따라감", pg.evaluate("cur.links[0].color") is None)
    pg.click('#lineColors [data-lc="#1971c2"]'); pg.wait_for_timeout(150)
    pg.mouse.click(120, 700); pg.wait_for_timeout(150)
    check("빈 곳 누르면 색 막대가 사라짐", not pg.is_visible("#lineBar"))
    x, y = spt(pg, f'#gE [data-act=line][data-id="{lid}"]'); pg.mouse.click(x, y); pg.wait_for_timeout(150)
    check("선 꺾기 점은 나오지 않음 (꺾기 기능 없앰)", pg.locator("#gU [data-act=bend], #gU [data-act=bendadd]").count() == 0)
    pg.click("#tDel"); pg.wait_for_timeout(200)
    check("선 고르고 「지우기」 → 그 선만 없어짐 (칸은 그대로)", len(pg.evaluate("cur.links")) == 2 and nid(pg, "목표") == G)
    pg.keyboard.press("Control+z"); pg.wait_for_timeout(200)
    check("되돌리기 → 선 돌아옴", len(pg.evaluate("cur.links")) == 3)
    x, y = spt(pg, f'#gE [data-act=line][data-id="{lid}"]'); pg.mouse.click(x, y); pg.wait_for_timeout(150)
    pg.keyboard.press("Delete"); pg.wait_for_timeout(150)
    check("선 고르고 Delete 키 → 선 지움", len(pg.evaluate("cur.links")) == 2)
    pg.keyboard.press("Control+z"); pg.wait_for_timeout(150)
    # 선에서 갈래 선 (그림 21: 선 중간에서 아래로 내려가 꺾여 다른 칸으로)
    nl = len(pg.evaluate("cur.links"))
    src = pg.evaluate(f"cur.links.find(l=>l.a==={R!r}&&l.b==={G!r}).id")
    sx, sy = spt(pg, f'#gE [data-act=line][data-id="{src}"]'); tx, ty = spt(pg, f'#gN [data-act=node][data-id="{U}"]')
    mdrag(pg, sx, sy, tx - sx, ty - sy)
    L = pg.evaluate("cur.links"); br = L[-1] if L else {}
    check("선 위를 누른 채 칸까지 끌면 갈래 선이 생김", len(L) == nl + 1 and br.get("src", {}).get("id") == src and br.get("b") == U)
    bd = pg.get_attribute(f'#gE [data-act=line][data-id="{br["id"]}"]', "d")
    check("갈래 선은 끈 길 그대로 남음 (판 15부터: 길 점 저장)", bd is not None and len(br.get("pts", [])) >= 2)
    on = pg.evaluate(f"""(()=>{{const s=pathPts(document.querySelector('#gE [data-act=line][data-id="{src}"]').getAttribute('d'));const b=pathPts({bd!r})[0];return Math.min(...s.map((p,i)=>i?(()=>{{const a=s[i-1],dx=p[0]-a[0],dy=p[1]-a[1],k=Math.max(0,Math.min(1,((b[0]-a[0])*dx+(b[1]-a[1])*dy)/((dx*dx+dy*dy)||1)));return Math.hypot(a[0]+dx*k-b[0],a[1]+dy*k-b[1])}})():1e9))}})()""")
    check("갈래 선은 원래 선 위에서 시작함", on < 2)
    pg.screenshot(path=O + "/branch.png")
    pg.click('#lineColors [data-lc="#2f9e44"]'); pg.wait_for_timeout(150)
    check("갈래 선도 색을 바꿀 수 있음", pg.evaluate("cur.links[cur.links.length-1].color") == "#2f9e44")
    gx, gy = spt(pg, f'#gN [data-act=node][data-id="{G}"]'); mdrag(pg, gx, gy, 0, -80)
    bd2 = pg.get_attribute(f'#gE [data-act=line][data-id="{br["id"]}"]', "d")
    check("칸을 옮기면 갈래 선 시작점도 선을 따라 움직임", bd2 is not None and bd2 != bd)
    pg.keyboard.press("Control+z"); pg.wait_for_timeout(150)
    bx2, by2 = spt(pg, f'#gE [data-act=line][data-id="{br["id"]}"]'); kx, ky = spt(pg, f'#gN [data-act=node][data-id="{B}"]')
    mdrag(pg, bx2, by2, kx - bx2, ky - by2)
    check("갈래 선에서 또 갈래 선", pg.evaluate("cur.links[cur.links.length-1].src && cur.links[cur.links.length-1].src.id") == br["id"])
    n_before = pg.evaluate(VISIBLE_LINES)
    pg.evaluate(f"selId=null; selLine={{id:{src!r}}}; render()"); pg.wait_for_timeout(150); pg.click("#lineDel"); pg.wait_for_timeout(200)
    check("원래 선을 지우면 거기서 나온 갈래 선도 함께 사라짐", pg.evaluate(VISIBLE_LINES) == n_before - 3)
    pg.keyboard.press("Control+z"); pg.wait_for_timeout(200)
    check("되돌리기 → 갈래 선까지 모두 돌아옴", pg.evaluate(VISIBLE_LINES) == n_before)
    ax, ay = spt(pg, f'#gN [data-act=node][data-id="{G}"]'); mdrag(pg, ax, ay, 0, 90)
    check("칸을 옮기면 선이 따라감", pg.evaluate(VISIBLE_LINES) == n_before)
    pg.evaluate(f"(()=>{{const f=findNode(cur.root,{U!r});f.p.children.splice(f.p.children.indexOf(f.n),1);render();save()}})()"); pg.wait_for_timeout(200)
    check("칸을 지우면 그 칸에 걸린 선도 안 그려짐", pg.evaluate(VISIBLE_LINES) == 2)
    pg.keyboard.press("Control+z"); pg.wait_for_timeout(1600)
    pg.reload(); pg.wait_for_timeout(900); pg.click("#mapList [data-open] >> nth=0"); pg.wait_for_timeout(700)
    check("새로고침 뒤에도 칸만·그은 선 유지", pg.evaluate("cur.lines") == "manual" and pg.evaluate(VISIBLE_LINES) == len(pg.evaluate("liveLinks()")) >= 2)
    check("새로고침 뒤에도 선 색 유지", "#1971c2" in [l.get("color") for l in pg.evaluate("cur.links")])
    # 보통 「나로 시작」은 지금 선 그대로
    pg.goto(URL); pg.wait_for_timeout(900); pg.click("#tplRow [data-tpl=me]"); pg.wait_for_timeout(600)
    for w in ["가", "나나"]:
        pg.evaluate("selId = cur.root.id; render()"); pg.click("#tSpoke"); pg.keyboard.type(w); pg.keyboard.press("Enter"); pg.wait_for_timeout(150)
    check("보통 「나로 시작」은 가지 선이 그대로 그려짐", pg.evaluate("cur.lines") is None and pg.evaluate(VISIBLE_LINES) == 2)
    check("보통 「나로 시작」 가지 선에 꺾기 점 없음", pg.locator("#gU [data-act=bend], #gU [data-act=bendadd]").count() == 0)
    t1 = nid(pg, "가"); t2 = nid(pg, "나나")
    sx, sy = spt(pg, f'#gE [data-act=line][data-kind=tree][data-id="{t1}"]'); tx, ty = spt(pg, f'#gN [data-act=node][data-id="{t2}"]')
    mdrag(pg, sx, sy, tx - sx, ty - sy)
    L = pg.evaluate("cur.links")
    check("보통 「나로 시작」에서도 가지 선에서 갈래 선", len(L) == 1 and L[0]["src"]["k"] == "tree" and L[0]["b"] == t2)
    pg.screenshot(path=O + "/branch_tree.png")
    # 휴대폰
    ph = b.new_context(viewport={"width": 390, "height": 800}, has_touch=True, is_mobile=True).new_page()
    ph.on("pageerror", lambda e: errs.append(str(e)))
    start_manual(ph)
    check("휴대폰: 칸만 생김", ph.evaluate(VISIBLE_LINES) == 0)
    link(ph, ph.evaluate("cur.root.id"), nid(ph, "목표"), touch=True)
    check("휴대폰 손가락으로 선 긋기", len(ph.evaluate("cur.links")) == 1 and ph.evaluate(VISIBLE_LINES) == 1)
    l0 = ph.evaluate("cur.links[0].id"); sx, sy = spt(ph, f'#gE [data-act=line][data-id="{l0}"]'); tx, ty = spt(ph, f'#gN [data-act=node][data-id="{nid(ph, "사용자")}"]')
    mdrag(ph, sx, sy, tx - sx, ty - sy, touch=True)
    check("휴대폰 손가락으로 선에서 갈래 선", len(ph.evaluate("cur.links")) == 2 and ph.evaluate("!!cur.links[1].src"))
    ph.evaluate("selLine=null; selId=null; render()")
    lid2 = ph.evaluate("cur.links[0].id"); hs = f'#gE [data-act=line][data-id="{lid2}"]'
    # 선 위에서 칸·갈래 선에 가리지 않은 자리를 골라 누른다 (곧은 선은 칸 가운데에서 시작해 앞부분이 칸 밑에 있다)
    for fr in (0.2, 0.3, 0.4, 0.6, 0.7, 0.8):
        x, y = spt(ph, hs, fr)
        if ph.evaluate(f"document.elementFromPoint({x},{y}) === document.querySelector({hs!r})"): break
    ph.touchscreen.tap(x, y); ph.wait_for_timeout(250)
    ph.locator('#lineColors [data-lc="#e03131"]').tap(); ph.wait_for_timeout(200)
    bb = ph.locator("#lineBar").bounding_box()
    check("휴대폰: 선 색 막대가 아래 단추줄 위에 보이고 색이 바뀜", ph.evaluate("cur.links[0].color") == "#e03131" and bb and bb["y"] + bb["height"] < 740)
    check("휴대폰 가로 넘침 없음", ph.evaluate("document.documentElement.scrollWidth") <= 390)
    ph.screenshot(path=O + "/manual_phone.png")
    check("브라우저 오류 0건", not errs)
    if errs: print(errs)
    b.close()
print("실패", len(fails), "건")
