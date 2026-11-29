"""칸 너비 손잡이 시험: 끌어 넓히면 한 줄, 좁히면 여러 줄, 왼쪽 끝 유지, 되돌리기, 새로고침 뒤 유지, 두 번 누르면 자동, 꾸미기 「자동 너비」, 다른 틀, 휴대폰 손가락.
쓰는 법: 앱을 http://127.0.0.1:8765 에 띄운 뒤  python tests/width_test.py <결과폴더>"""
import sys
from playwright.sync_api import sync_playwright

O = sys.argv[1]
URL = sys.argv[2] if len(sys.argv) > 2 else "http://127.0.0.1:8765/"
fails = []
T = "1.기획 PRD(제품 요구사항 문서) 만들기와 점검 순서"


def check(name, ok):
    print(("통과" if ok else "실패"), name)
    if not ok:
        fails.append(name)


def info(pg):
    return pg.evaluate("""(()=>{let o=null;walk(cur.root,n=>{if(n.text.startsWith('1.기획'))o={lines:n._lines.length,tw:n.tw,x:n._x,w:n._w,id:n.id}});return o})()""")


def handle(pg):
    return pg.locator("#gU [data-act=resize] circle").nth(1).bounding_box()


def drag(pg, dx, touch=False):
    h = handle(pg); x, y = h["x"] + h["width"] / 2, h["y"] + h["height"] / 2
    if touch:
        cdp = pg.context.new_cdp_session(pg)
        pt = lambda t, xx: cdp.send("Input.dispatchTouchEvent", {"type": t, "touchPoints": [] if t == "touchEnd" else [{"x": xx, "y": y}]})
        pt("touchStart", x)
        for i in range(1, 11): pt("touchMove", x + dx * i / 10); pg.wait_for_timeout(16)
        pt("touchEnd", x + dx)
    else:
        pg.mouse.move(x, y); pg.mouse.down()
        for i in range(1, 11): pg.mouse.move(x + dx * i / 10, y)
        pg.mouse.up()
    pg.wait_for_timeout(250)


def setup(pg, layout):
    pg.goto(URL); pg.wait_for_timeout(900)
    pg.click("#tplRow [data-tpl=me]" if layout == "free" else "#tplRow [data-tpl=blank]"); pg.wait_for_timeout(600)
    pg.evaluate(f"""(()=>{{const c=cur.root.children; const n={{id:newId(),text:{T!r},children:[]}}; if(cur.layout==='free'){{n.fx=260;n.fy=0}} c.unshift(n); selId=n.id; render(); save(); document.querySelector('#tFit').click();}})()""")
    pg.wait_for_timeout(500)


with sync_playwright() as p:
    b = p.chromium.launch()
    errs = []
    pg = b.new_context(viewport={"width": 1280, "height": 800}).new_page()
    pg.on("pageerror", lambda e: errs.append(str(e)))
    setup(pg, "free")
    a = info(pg)
    check("긴 글은 처음엔 여러 줄(자동 너비)", a["lines"] >= 2 and a["tw"] is None)
    check("고른 칸에 ↔ 너비 손잡이가 있음", pg.locator("#gU [data-act=resize]").count() == 1)
    pg.screenshot(path=O + "/w_before.png")
    drag(pg, 520)
    b1 = info(pg)
    check("오른쪽으로 끌면 한 줄이 됨", b1["lines"] == 1 and isinstance(b1["tw"], (int, float)))
    check("넓혀도 왼쪽 끝은 그대로", abs(b1["x"] - a["x"]) < 4)
    pg.screenshot(path=O + "/w_wide.png")
    pg.click("#tFit"); pg.wait_for_timeout(600)
    drag(pg, -700)
    c = info(pg)
    check("왼쪽으로 끌면 좁아져 여러 줄이 됨", c["lines"] >= 3 and c["w"] < a["w"])
    pg.screenshot(path=O + "/w_narrow.png")
    pg.keyboard.press("Control+z"); pg.wait_for_timeout(200)
    check("되돌리기 → 한 줄 너비로", info(pg)["lines"] == 1)
    pg.wait_for_timeout(1500); pg.reload(); pg.wait_for_timeout(900)
    pg.click("#mapList [data-open] >> nth=0"); pg.wait_for_timeout(700)
    check("새로고침 뒤에도 정한 너비 유지", info(pg)["lines"] == 1)
    pg.evaluate("selId=" + repr(info(pg)["id"]) + "; render()"); pg.wait_for_timeout(150)
    h = handle(pg); pg.mouse.click(h["x"] + 9, h["y"] + 9); pg.wait_for_timeout(80); pg.mouse.click(h["x"] + 9, h["y"] + 9); pg.wait_for_timeout(250)
    d = info(pg)
    check("손잡이 두 번 누르면 자동 너비로", d["tw"] is None and d["lines"] >= 2)
    drag(pg, 520)
    pg.click("#tPanel"); pg.wait_for_timeout(250)
    check("꾸미기 「자동 너비」 단추가 켜짐", pg.is_enabled("#pWidthAuto"))
    pg.click("#pWidthAuto"); pg.wait_for_timeout(250)
    check("「자동 너비」 누르면 자동으로", info(pg)["tw"] is None and not pg.is_enabled("#pWidthAuto"))
    pg.click("#pClose")
    # 사람처럼 칸을 직접 눌렀을 때 손잡이가 보이는지
    pg.keyboard.press("Escape"); pg.evaluate("selId=null; render()"); pg.wait_for_timeout(150)
    pg.locator("#gN [data-act=node]", has_text="기획").first.click(); pg.wait_for_timeout(250)
    hb = pg.locator("#gU [data-act=resize] circle").nth(1).bounding_box()
    check("칸을 직접 누르면 파란 ↔ 손잡이가 보임 (지름 20px 이상)", hb is not None and hb["width"] >= 20)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(150)
    pg.evaluate("selId=" + repr(info(pg)["id"]) + "; render()")
    pg.click("#tPanel"); pg.wait_for_timeout(250)
    w0 = info(pg)["w"]; pg.click("#pWidth [data-w=wide]"); pg.wait_for_timeout(150); w1 = info(pg)["w"]
    check("꾸미기 「넓게」 → 칸이 넓어짐", w1 > w0 + 30)
    pg.click("#pWidth [data-w=narrow]"); pg.click("#pWidth [data-w=narrow]"); pg.wait_for_timeout(150)
    check("꾸미기 「좁게」 → 칸이 좁아짐", info(pg)["w"] < w1 - 60)
    pg.click("#pWidth [data-w=one]"); pg.wait_for_timeout(150)
    check("꾸미기 「한 줄로」 → 한 줄", info(pg)["lines"] == 1)
    pg.click("#pClose")
    # 다른 틀(마인드맵)에서도
    setup(pg, "mind")
    a = info(pg); drag(pg, 520); b1 = info(pg)
    check("마인드맵 틀에서도 끌어 한 줄로", a["lines"] >= 2 and b1["lines"] == 1)
    # 휴대폰 손가락
    ph = b.new_context(viewport={"width": 390, "height": 800}, has_touch=True, is_mobile=True).new_page()
    ph.on("pageerror", lambda e: errs.append(str(e)))
    setup(ph, "free")
    a = info(ph); drag(ph, 150, touch=True); b1 = info(ph)
    check("휴대폰에서 손가락으로 끌어 넓힘", b1["w"] > a["w"] + 40 and b1["lines"] < a["lines"])
    check("휴대폰 가로 넘침 없음", ph.evaluate("document.documentElement.scrollWidth") <= 390)
    ph.screenshot(path=O + "/w_phone.png")
    check("브라우저 오류 0건", not errs)
    if errs: print(errs)
    b.close()
print("실패", len(fails), "건")
