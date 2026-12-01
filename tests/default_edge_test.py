"""「선 직접 긋기」 지도의 기본 선 모양 시험: 고른 것이 없으면 곧은 선(그을 때 보이는 모양 그대로),
「선:」 칸도 「곧은 선」으로 보임, 곡선을 고르면 곡선으로 바뀌고 다시 열어도 유지, 보통 「나로 시작」은 곡선 그대로.
쓰는 법: 앱을 띄운 뒤  python tests/default_edge_test.py <결과폴더> [주소]"""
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


LINK_D = "[...document.querySelectorAll('#gE path[data-kind=link]')].map(e=>e.getAttribute('d'))"
TREE_D = "[...document.querySelectorAll('#gE path[data-kind=tree]')].map(e=>e.getAttribute('d'))"


def spokes(pg, words):
    for w in words:
        pg.evaluate("selId = cur.root.id; render()"); pg.click("#tSpoke"); pg.keyboard.type(w); pg.keyboard.press("Enter"); pg.wait_for_timeout(150)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(200)


with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 1280, "height": 860})
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(900)
    pg.click("#tplRow [data-tpl=me-lines]"); pg.wait_for_timeout(600)
    spokes(pg, ["가", "나"])
    A, B = nid(pg, "가"), nid(pg, "나")
    # 판 12 까지 만든 지도처럼 edge 값 없이 선 두 개를 둔다
    pg.evaluate(f"cur.links=[{{id:'L1',a:cur.root.id,b:{A!r}}},{{id:'L2',a:cur.root.id,b:{B!r}}}]; delete cur.edge; render(); save()")
    pg.wait_for_timeout(500)
    pg.reload(); pg.wait_for_timeout(1000)
    pg.click("#mapList > *:first-child"); pg.wait_for_timeout(800)
    ds = pg.evaluate(LINK_D); print(ds)
    check("선 직접 긋기 지도: 고른 것 없으면 곧은 선", len(ds) == 2 and all("C" not in d and d.count("L") == 1 for d in ds))
    check("「선:」 칸이 「곧은 선」으로 보임", pg.eval_on_selector("#selEdge", "e=>e.value") == "straight")
    pg.screenshot(path=f"{O}/manual_default.png")
    pg.select_option("#selEdge", "curve"); pg.wait_for_timeout(300)
    check("곡선을 고르면 곡선", all("C" in d for d in pg.evaluate(LINK_D)))
    pg.wait_for_timeout(500); pg.reload(); pg.wait_for_timeout(1000)
    pg.click("#mapList > *:first-child"); pg.wait_for_timeout(800)
    check("고른 곡선은 다시 열어도 유지", all("C" in d for d in pg.evaluate(LINK_D)) and pg.eval_on_selector("#selEdge", "e=>e.value") == "curve")
    pg.keyboard.press("Control+z"); pg.wait_for_timeout(200)
    # 보통 「나로 시작」은 그대로 곡선
    pg.goto(URL); pg.wait_for_timeout(900)
    pg.click("#tplRow [data-tpl=me]"); pg.wait_for_timeout(600)
    spokes(pg, ["다", "라"])
    td = pg.evaluate(TREE_D); print(td)
    check("보통 나로 시작은 곡선 그대로", td and all("C" in d for d in td) and pg.eval_on_selector("#selEdge", "e=>e.value") == "curve")
    check("화면 오류 없음", not errs)
    if errs: print(errs)
    b.close()

print("실패", len(fails), "건", fails)
sys.exit(1 if fails else 0)
