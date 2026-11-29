"""자유 캔버스 연결선 모양 고르기 시험: 곡선·꺾은 선·곧은 선, 저장·되돌리기·다른 틀에선 숨김, 휴대폰 넘침.
쓰는 법: 앱을 http://127.0.0.1:8765 에 띄운 뒤  python tests/edge_test.py <결과폴더>"""
import sys
from playwright.sync_api import sync_playwright

O = sys.argv[1]
URL = "http://127.0.0.1:8765/"
fails = []


def check(name, ok):
    print(("통과" if ok else "실패"), name)
    if not ok:
        fails.append(name)


def paths(pg):
    return pg.eval_on_selector_all("#gE path", "els=>els.map(e=>e.getAttribute('d'))")


SETUP = """(()=>{const r=cur.root;const mk=(t,x,y)=>({id:'n'+Math.random().toString(36).slice(2),text:t,children:[],fx:x,fy:y});
  const a=mk('PRD 문서',200,0);['배경','목표','대상','장면'].forEach((t,i)=>a.children.push(mk(t,470,-90+i*60)));
  r.children=[a,mk('가족',-260,-120),mk('위 생각',-40,-220)];render();save();document.querySelector('#tFit').click();})()"""

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_context(viewport={"width": 1280, "height": 800}).new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(800)
    pg.click("#tplRow [data-tpl=me]"); pg.wait_for_timeout(600)
    pg.evaluate(SETUP); pg.wait_for_timeout(300)
    check("자유 캔버스에서 「선 모양」 칸이 보임", pg.is_visible("#selEdge"))
    check("처음 값은 곡선", pg.input_value("#selEdge") == "curve")
    check("곡선이면 선이 C(곡선)로 그려짐", all(" C" in d for d in paths(pg)))
    pg.screenshot(path=O + "/edge_curve.png")
    pg.select_option("#selEdge", "elbow"); pg.wait_for_timeout(200)
    d = paths(pg)
    check("꺾은 선이면 H·V(꺾임)로 그려짐", all(("H" in x and "V" in x and "C" not in x) for x in d))
    pg.screenshot(path=O + "/edge_elbow.png")
    pg.select_option("#selEdge", "straight"); pg.wait_for_timeout(200)
    d = paths(pg)
    check("곧은 선이면 L(직선)로 그려짐", all((" L" in x and "C" not in x and "H" not in x) for x in d))
    pg.screenshot(path=O + "/edge_straight.png")
    pg.keyboard.press("Control+z"); pg.wait_for_timeout(200)
    check("되돌리기 → 꺾은 선으로 돌아감", pg.input_value("#selEdge") == "elbow" and all("H" in x for x in paths(pg)))
    pg.wait_for_timeout(1500)
    pg.reload(); pg.wait_for_timeout(900)
    pg.click("#mapList [data-open] >> nth=0"); pg.wait_for_timeout(700)
    check("새로고침 뒤에도 꺾은 선 유지", pg.input_value("#selEdge") == "elbow" and all("H" in x for x in paths(pg)))
    check("백업 파일에 선 모양이 들어감", pg.evaluate("JSON.parse(JSON.stringify({edge:record().edge})).edge") == "elbow")
    pg.select_option("#selLayout", "mind"); pg.wait_for_timeout(300)
    check("다른 형식(마인드맵)에선 「선 모양」 칸 숨김", not pg.is_visible("#selEdge"))
    pg.select_option("#selLayout", "free"); pg.wait_for_timeout(300)
    check("자유 캔버스로 돌아오면 다시 보이고 꺾은 선 그대로", pg.is_visible("#selEdge") and pg.input_value("#selEdge") == "elbow")
    # 칸(가지)마다 따로 고르기
    pg.evaluate("selId = cur.root.children[0].children[1].id; render()")
    pg.click("#tPanel"); pg.wait_for_timeout(300)
    check("꾸미기 판에 「연결선」 고르기가 보임", pg.is_visible("#pEdgeBox") and pg.locator("#pEdges button").count() == 4)
    pg.click("#pEdges [data-edge=curve]"); pg.wait_for_timeout(200)
    pg.evaluate("selId = cur.root.children[1].id; render()"); pg.wait_for_timeout(100)
    pg.click("#pEdges [data-edge=straight]"); pg.wait_for_timeout(200)
    info = pg.evaluate("""(()=>{const out={};const ds=[...document.querySelectorAll('#gE path')].map(e=>e.getAttribute('d'));
      const c=cur.root.children; out.n=ds.length; out.edges=[c[0].children[1].edge,c[1].edge,c[0].edge||'']; out.ds=ds; return out})()""")
    ds = info["ds"]
    check("고른 가지에만 값이 붙음 (목표=곡선, 가족=곧은 선, 나머지 없음)", info["edges"] == ["curve", "straight", ""])
    check("한 지도 안에 곡선·꺾은 선·곧은 선이 함께 그려짐", any(" C" in d for d in ds) and any(("H" in d and "C" not in d) for d in ds) and any((" L" in d and "H" not in d and "C" not in d) for d in ds))
    pg.screenshot(path=O + "/edge_mixed.png")
    pg.evaluate("selId = cur.root.id; render()"); pg.wait_for_timeout(150)
    check("가운데 「나」를 고르면 연결선 고르기 숨김 (들어오는 선이 없음)", not pg.is_visible("#pEdgeBox"))
    pg.evaluate("selId = cur.root.children[1].id; render()"); pg.wait_for_timeout(100)
    pg.click("#pEdges [data-edge='']"); pg.wait_for_timeout(150)
    check("「전체 따름」을 누르면 다시 전체 선 모양을 따름", "edge" not in pg.evaluate("Object.keys(cur.root.children[1])"))
    pg.click("#pEdges [data-edge=straight]"); pg.wait_for_timeout(1500)
    pg.reload(); pg.wait_for_timeout(900); pg.click("#mapList [data-open] >> nth=0"); pg.wait_for_timeout(700)
    check("새로고침 뒤에도 가지별 선 모양 유지", pg.evaluate("cur.root.children[1].edge") == "straight" and pg.evaluate("cur.root.children[0].children[1].edge") == "curve")
    # 휴대폰
    ph = b.new_context(viewport={"width": 360, "height": 740}, has_touch=True, is_mobile=True).new_page()
    ph.on("pageerror", lambda e: errs.append(str(e)))
    ph.goto(URL); ph.wait_for_timeout(800)
    ph.click("#tplRow [data-tpl=me]"); ph.wait_for_timeout(600)
    check("휴대폰에서도 「선 모양」 칸이 보임", ph.is_visible("#selEdge"))
    check("휴대폰 가로 넘침 없음", ph.evaluate("document.documentElement.scrollWidth") <= 360)
    ph.screenshot(path=O + "/edge_phone.png")
    check("브라우저 오류 0건", not errs)
    if errs: print(errs)
    b.close()
print("실패", len(fails), "건")
