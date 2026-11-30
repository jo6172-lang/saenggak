"""선 그리기 시험(나로 시작): 있는 선 꺾기·점 옮기기·점 없애기·선 펴기, 칸끼리 새 선 긋기·꺾기·지우기, 되돌리기, 칸 옮기면 점도 함께, 새로고침 뒤 유지, 다른 틀엔 없음, 휴대폰.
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


SETUP = """(()=>{const mk=(t,x,y)=>({id:newId(),text:t,children:[],fx:x,fy:y});const r=cur.root;
  const A=mk('PRD에 들어가는 아홉 가지',260,0), B=mk('1. 배경과 문제',560,-80), C=mk('3. 대상 사용자',330,230);
  A.children.push(B,C); r.children=[A]; selId=null; render(); save(); document.querySelector('#tFit').click();})()"""
# 요소 위 점(화면 좌표): 선은 길이 중간, 그 밖은 가운데
SPT = """(s=>{const el=document.querySelector(s); if(!el) return null; if(el.tagName==='path'){const L=el.getTotalLength(),p=el.getPointAtLength(L/2),m=el.getScreenCTM();return [p.x*m.a+m.e,p.y*m.d+m.f]}
  const b=el.getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})"""


def spt(pg, sel):
    return pg.evaluate(SPT + "(" + repr(sel) + ")")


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


def bends(pg, text):
    return pg.evaluate("(t=>{let b;walk(cur.root,n=>{if(n.text===t)b=n.bends});return b||null})(" + repr(text) + ")")


with sync_playwright() as p:
    b = p.chromium.launch()
    errs = []
    pg = b.new_context(viewport={"width": 1280, "height": 800}).new_page()
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(900)
    pg.click("#tplRow [data-tpl=me]"); pg.wait_for_timeout(600)
    pg.evaluate(SETUP); pg.wait_for_timeout(700)
    C = nid(pg, "3. 대상 사용자"); B = nid(pg, "1. 배경과 문제"); A = nid(pg, "PRD에 들어가는 아홉 가지")
    line = f'#gE [data-act=line][data-kind=tree][data-id="{C}"]'
    check("자유 캔버스 선마다 누를 자리가 있음", pg.locator("#gE [data-act=line]").count() == 3)
    x, y = spt(pg, line); pg.mouse.click(x, y); pg.wait_for_timeout(250)
    check("선을 누르면 그 선이 골라짐", pg.evaluate("selLine && selLine.id") == C and pg.evaluate("selId") is None)
    check("고른 선 가운데에 끌 점이 하나", pg.locator("#gU [data-act=bendadd]").count() == 1)
    hx, hy = spt(pg, "#gU [data-act=bendadd] circle:nth-child(2)")
    mdrag(pg, hx, hy, -160, 0)
    bs = bends(pg, "3. 대상 사용자")
    check("점을 끌면 선이 꺾임(꺾는 점 1개 저장)", bs is not None and len(bs) == 1)
    d = pg.get_attribute(line, "d")
    check("꺾인 선은 직선 마디(L)로 그려짐", d.count(" L") == 2 and "C" not in d)
    pg.screenshot(path=O + "/line_bend1.png")
    old = bs[0]
    bx, by = spt(pg, "#gU [data-act=bend] circle:nth-child(2)")
    mdrag(pg, bx, by, 0, -60)
    bs = bends(pg, "3. 대상 사용자")
    check("꺾는 점을 끌어 옮김", len(bs) == 1 and bs[0][1] < old[1] - 30)
    check("점 사이 작은 점이 2개로 늘어남", pg.locator("#gU [data-act=bendadd]").count() == 2)
    hx, hy = spt(pg, "#gU [data-act=bendadd]:nth-of-type(2) circle:nth-child(2)")
    mdrag(pg, hx, hy, 40, 70)
    check("두 번째 꺾는 점 생김(마음대로 여러 번 꺾기)", len(bends(pg, "3. 대상 사용자")) == 2)
    pg.screenshot(path=O + "/line_bend2.png")
    bx, by = spt(pg, "#gU [data-act=bend][data-i=\"1\"] circle:nth-child(2)")
    pg.mouse.click(bx, by); pg.wait_for_timeout(80); pg.mouse.click(bx, by); pg.wait_for_timeout(250)
    check("꺾는 점 두 번 누르면 그 점만 없어짐", len(bends(pg, "3. 대상 사용자")) == 1)
    pg.click("#tDel"); pg.wait_for_timeout(200)
    check("선을 고르고 「지우기」 → 선이 원래대로 펴짐(가지는 그대로)", bends(pg, "3. 대상 사용자") is None and nid(pg, "3. 대상 사용자") == C)
    pg.keyboard.press("Control+z"); pg.wait_for_timeout(200)
    check("되돌리기 → 꺾인 선이 돌아옴", bends(pg, "3. 대상 사용자") is not None)
    # 칸끼리 새 선 긋기
    pg.evaluate(f"selId={B!r}; render()"); pg.wait_for_timeout(150)
    check("고른 칸 오른쪽 아래에 새 선 손잡이", pg.locator("#gU [data-act=link]").count() == 1)
    lx, ly = spt(pg, "#gU [data-act=link] circle:nth-child(2)")
    tx, ty = spt(pg, f'#gN [data-act=node][data-id="{C}"]')
    mdrag(pg, lx, ly, tx - lx, ty - ly)
    links = pg.evaluate("cur.links")
    check("손잡이를 다른 칸까지 끌면 두 칸 사이에 새 선", len(links) == 1 and {links[0]["a"], links[0]["b"]} == {B, C})
    check("새 선은 점선으로 그려짐", pg.locator("#gE path[stroke-dasharray]").count() == 1)
    lid = links[0]["id"]
    mdrag(pg, lx, ly, tx - lx, ty - ly) if pg.locator("#gU [data-act=link]").count() else None
    pg.evaluate(f"selId={B!r}; render()"); pg.wait_for_timeout(100)
    lx, ly = spt(pg, "#gU [data-act=link] circle:nth-child(2)"); mdrag(pg, lx, ly, tx - lx, ty - ly)
    check("같은 두 칸에 선이 두 번 생기지 않음", len(pg.evaluate("cur.links")) == 1)
    lk = f'#gE [data-act=line][data-kind=link][data-id="{lid}"]'
    x, y = spt(pg, lk); pg.mouse.click(x, y); pg.wait_for_timeout(200)
    hx, hy = spt(pg, "#gU [data-act=bendadd] circle:nth-child(2)"); mdrag(pg, hx, hy, 120, 40)
    check("새 선도 점을 끌어 꺾음", len(pg.evaluate("cur.links[0].bends||[]")) == 1)
    pg.screenshot(path=O + "/line_link.png")
    pg.keyboard.press("Delete"); pg.wait_for_timeout(200)
    check("새 선 고르고 Delete → 선 지워짐", pg.evaluate("cur.links.length") == 0)
    pg.keyboard.press("Control+z"); pg.wait_for_timeout(200)
    check("되돌리기 → 새 선 돌아옴", pg.evaluate("cur.links.length") == 1)
    # 위 칸을 끌어 옮기면 그 아래 선의 꺾는 점도 함께
    before = bends(pg, "3. 대상 사용자")[0]
    ax, ay = spt(pg, f'#gN [data-act=node][data-id="{A}"]')
    k = pg.evaluate("view.k")
    mdrag(pg, ax, ay, 0, 100)
    after = bends(pg, "3. 대상 사용자")[0]
    check("위 칸을 옮기면 아래 선 꺾는 점도 함께 옮겨짐", abs((after[1] - before[1]) - 100 / k) < 6)
    pg.wait_for_timeout(1500)
    pg.reload(); pg.wait_for_timeout(900); pg.click("#mapList [data-open] >> nth=0"); pg.wait_for_timeout(700)
    check("새로고침 뒤에도 꺾인 선·새 선 유지", bends(pg, "3. 대상 사용자") is not None and pg.evaluate("cur.links.length") == 1 and pg.locator("#gE path[stroke-dasharray]").count() == 1)
    pg.select_option("#selLayout", "mind"); pg.wait_for_timeout(300)
    pg.evaluate(f"selId={B!r}; render()")
    check("다른 틀(마인드맵)에선 선 그리기 없음", pg.locator("#gE [data-act=line]").count() == 0 and pg.locator("#gU [data-act=link]").count() == 0 and pg.locator("#gE path[stroke-dasharray]").count() == 0)
    pg.select_option("#selLayout", "free"); pg.wait_for_timeout(300)
    check("자유 캔버스로 돌아오면 그린 선이 그대로", pg.locator("#gE path[stroke-dasharray]").count() == 1)
    # 휴대폰
    ph = b.new_context(viewport={"width": 390, "height": 800}, has_touch=True, is_mobile=True).new_page()
    ph.on("pageerror", lambda e: errs.append(str(e)))
    ph.goto(URL); ph.wait_for_timeout(900); ph.click("#tplRow [data-tpl=me]"); ph.wait_for_timeout(600)
    ph.evaluate(SETUP); ph.wait_for_timeout(700)
    B2 = nid(ph, "1. 배경과 문제"); C2 = nid(ph, "3. 대상 사용자")
    ph.evaluate(f"selId={B2!r}; render()"); ph.wait_for_timeout(150)
    lx, ly = spt(ph, "#gU [data-act=link] circle:nth-child(2)"); tx, ty = spt(ph, f'#gN [data-act=node][data-id="{C2}"]')
    mdrag(ph, lx, ly, tx - lx, ty - ly, touch=True)
    check("휴대폰 손가락으로 새 선 긋기", ph.evaluate("cur.links.length") == 1)
    x, y = spt(ph, f'#gE [data-act=line][data-kind=tree][data-id="{C2}"]')
    ph.touchscreen.tap(x, y); ph.wait_for_timeout(250)
    hx, hy = spt(ph, "#gU [data-act=bendadd] circle:nth-child(2)"); mdrag(ph, hx, hy, -60, 0, touch=True)
    check("휴대폰 손가락으로 선 꺾기", bends(ph, "3. 대상 사용자") is not None)
    check("휴대폰 가로 넘침 없음", ph.evaluate("document.documentElement.scrollWidth") <= 390)
    ph.screenshot(path=O + "/line_phone.png")
    check("브라우저 오류 0건", not errs)
    if errs: print(errs)
    b.close()
print("실패", len(fails), "건")
