"""예전(판 9)에 꺾어 둔 선 되살림 시험: 저장된 꺾은 점(bends)이 있는 선은 그 점을 지나는 곧은 토막으로 그린다.
꺾지 않은 선은 지금 모양(곡선) 그대로, 다시 열어도 유지, 가지를 옮기면 그 안의 꺾은 점도 따라옴, 꾸미기에서 연결선을 고르면 그 모양으로 바뀜.
쓰는 법: 앱을 띄운 뒤  python tests/bend_test.py <결과폴더> [주소]"""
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


def tree_d(pg, i):
    return pg.evaluate(f"(document.querySelector('#gE path[data-kind=tree][data-id=\"{i}\"]')||{{}}).getAttribute?.('d')")


with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 1280, "height": 860})
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(900)
    pg.click("#tplRow [data-tpl=me]"); pg.wait_for_timeout(600)
    for w in ["가", "나", "다", "가아래"]:
        pg.evaluate("selId = cur.root.id; render()"); pg.click("#tSpoke"); pg.keyboard.type(w); pg.keyboard.press("Enter"); pg.wait_for_timeout(150)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
    A, B, C, D = (nid(pg, t) for t in ["가", "나", "다", "가아래"])
    # 「가아래」를 「가」 밑으로 옮겨 붙이고, 판 9 처럼 꺾은 점을 저장해 둔다
    pg.evaluate(f"""(()=>{{
      const f=findNode(cur.root,{D!r}); f.p.children=f.p.children.filter(x=>x!==f.n); findNode(cur.root,{A!r}).n.children.push(f.n);
      const a=findNode(cur.root,{A!r}).n; a.bends=[[400,-300],[420,-200]];
      f.n.bends=[[600,-260]];
      cur.links=[{{id:'L1',a:{B!r},b:{C!r},bends:[[0,400]]}}];
      render(); save();
    }})()""")
    pg.wait_for_timeout(600)
    pg.reload(); pg.wait_for_timeout(1000)
    pg.click("#mapList > *:first-child"); pg.wait_for_timeout(800)
    da, dd, db = tree_d(pg, A), tree_d(pg, D), tree_d(pg, B)
    print("가:", da); print("나:", db)
    check("다시 열어도 꺾은 점이 저장돼 있음", pg.evaluate(f"!!findNode(cur.root,{A!r}).n.bends") is True)
    check("꺾어 둔 선은 곧은 토막(곡선 없음)", da and "C" not in da and da.count("L") == 3)
    check("꺾어 둔 선이 저장된 점을 지남", da and "400,-300" in da and "420,-200" in da)
    check("아래 가지의 꺾은 선도 그대로", dd and "C" not in dd and "600,-260" in dd)
    check("꺾지 않은 선은 지금 모양(곡선) 그대로", db and "C" in db)
    ld = pg.evaluate("[...document.querySelectorAll('#gE path[data-kind=link]')].map(e=>e.getAttribute('d'))")
    check("칸끼리 그은 선의 꺾은 점도 그대로", len(ld) == 1 and "0,400" in ld[0] and "C" not in ld[0])
    # 「가」를 끌어 옮기면 그 안(가아래)의 꺾은 점은 따라오고, 「가」 자신의 선 점은 그대로
    pg.click("#tFit"); pg.wait_for_timeout(500)
    bx = pg.evaluate(f"(()=>{{const r=document.querySelector('#gN [data-act=node][data-id=\"{A}\"]').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}})()")
    pg.mouse.move(*bx); pg.mouse.down()
    for i in range(1, 13): pg.mouse.move(bx[0] + 60 * i / 12, bx[1] + 40 * i / 12)
    pg.mouse.up(); pg.wait_for_timeout(400)
    sub = pg.evaluate(f"findNode(cur.root,{D!r}).n.bends[0]")
    own = pg.evaluate(f"findNode(cur.root,{A!r}).n.bends[0]")
    print("옮긴 뒤 가아래 점:", sub, " 가 점:", own)
    check("옮긴 가지 안의 꺾은 점은 함께 움직임", sub[0] > 600 and sub[1] > -260)
    check("옮긴 가지로 들어오는 선의 점은 제자리", own == [400, -300])
    pg.keyboard.press("Control+z"); pg.wait_for_timeout(300)
    check("되돌리기로 점도 원래대로", pg.evaluate(f"findNode(cur.root,{D!r}).n.bends[0]") == [600, -260])
    # 꾸미기에서 연결선 모양을 고르면 꺾은 모양 대신 그 모양
    pg.evaluate(f"selId={A!r}; render()"); pg.click("#tPanel"); pg.wait_for_timeout(300)
    pg.click("#pEdges [data-edge=straight]"); pg.wait_for_timeout(300)
    da2 = tree_d(pg, A)
    check("연결선 고르면 꺾은 점이 빠지고 곧은 선 하나", pg.evaluate(f"!findNode(cur.root,{A!r}).n.bends") and da2 and da2.count("L") == 1)
    pg.keyboard.press("Control+z"); pg.wait_for_timeout(300)
    check("되돌리면 꺾은 선 다시 나옴", "400,-300" in (tree_d(pg, A) or ""))
    pg.screenshot(path=f"{O}/bend.png")
    # 그림 내보내기용 SVG 에도 꺾은 선
    svg = pg.evaluate("standaloneSVG(cur, THEMES[cur.theme])")
    check("내보내기 그림에도 꺾은 선", "400,-300" in svg)
    check("화면 오류 없음", not errs)
    if errs: print(errs)
    b.close()

print("실패", len(fails), "건", fails)
sys.exit(1 if fails else 0)
