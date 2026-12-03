"""「자동 선: 켬/끔」 시험: 이미 만든 지도에서 자동 선을 끄면 지금 선은 모양·색 그대로 남고, 새 칸에는 선이 안 생김.
갈래 선 유지, 다시 열어도 유지, 다시 켜면 원래대로, 되돌리기, 휴대폰에서 단추 보임.
쓰는 법: 앱을 띄운 뒤  python tests/auto_toggle_test.py <결과폴더> [주소]"""
import sys
from playwright.sync_api import sync_playwright

O = sys.argv[1]
URL = sys.argv[2] if len(sys.argv) > 2 else "http://127.0.0.1:8765/"
fails = []


def check(name, ok):
    print(("통과" if ok else "실패"), name)
    if not ok:
        fails.append(name)


VIS = "[...document.querySelectorAll('#gE path:not([data-act])')].map(e=>e.getAttribute('d')+'|'+e.getAttribute('stroke')).sort()"
NVIS = "document.querySelectorAll('#gE path:not([data-act])').length"


def add(pg, sel, w, parent="cur.root.id"):
    pg.evaluate(f"selId={parent};render()"); pg.click(sel); pg.wait_for_timeout(100); pg.keyboard.type(w); pg.keyboard.press("Enter"); pg.wait_for_timeout(150)


with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 1280, "height": 860})
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(900)
    pg.click("#tplRow [data-tpl=me]"); pg.wait_for_timeout(600)
    for w in ["가", "나", "다"]: add(pg, "#tSpoke", w)
    ga = pg.evaluate("cur.root.children[0].id")
    add(pg, ".tools .dir[data-dir=D]", "가아래", repr(ga))
    pg.keyboard.press("Escape")
    # 꾸미기로 한 가지만 꺾은 선, 그리고 가지 선에서 갈래 선 하나
    pg.evaluate(f"findNode(cur.root,{ga!r}).n.edge='elbow'; cur.links=[{{id:'kb1',src:{{k:'tree',id:cur.root.children[1].id,t:0.5}},b:cur.root.children[2].id}}]; render(); save()")
    pg.click("#tFit"); pg.wait_for_timeout(400)
    check("보통 나로 시작: 단추가 「자동 선: 곡선」", pg.inner_text("#bAuto") == "자동 선: 곡선" and pg.is_visible("#bAuto"))
    other = pg.evaluate("cur.root.children[1].id")
    TD = lambda i: pg.evaluate("i=>document.querySelector('#gE path[data-kind=tree][data-id=\"'+i+'\"]').getAttribute('d')", i)
    pg.click("#bAuto"); pg.wait_for_timeout(300)
    check("한 번 누르면 「자동 선: 꺾은 선」, 가지 선이 꺾은 선", pg.inner_text("#bAuto") == "자동 선: 꺾은 선" and pg.evaluate("cur.edge") == "elbow" and "C" not in TD(other) and ("H" in TD(other) or "V" in TD(other)))
    add(pg, "#tSpoke", "꺾은새칸"); pg.keyboard.press("Escape")
    nk = pg.evaluate("(()=>{let i;walk(cur.root,n=>{if(n.text==='꺾은새칸')i=n.id});return i})()")
    check("꺾은 선일 때 새 칸에 꺾은 선이 저절로 생김", "C" not in TD(nk) and ("H" in TD(nk) or "V" in TD(nk)))
    pg.click("#bAuto"); pg.wait_for_timeout(300)
    check("두 번째는 「자동 선: 곧은 선」", pg.inner_text("#bAuto") == "자동 선: 곧은 선" and TD(other).count("L") == 1)
    pg.click("#tFit"); pg.wait_for_timeout(300)
    before = pg.evaluate(VIS); n_before = pg.evaluate(NVIS)
    pg.click("#bAuto"); pg.wait_for_timeout(300)
    after = pg.evaluate(VIS)
    check("끄면 단추가 「자동 선: 끔」, 지도는 선 직접 긋기", pg.inner_text("#bAuto") == "자동 선: 끔" and pg.evaluate("cur.lines") == "manual")
    check("끄기 전후로 보이는 선(모양·색)이 똑같음", before == after)
    if before != after:
        print(before); print(after)
    check("갈래 선은 바뀐 선에서 그대로 나옴", pg.evaluate("cur.links.find(l=>l.id==='kb1').src.k") == "link")
    pg.screenshot(path=f"{O}/auto_off.png")
    add(pg, "#tSpoke", "새칸"); pg.keyboard.press("Escape")
    check("자동 선을 끈 뒤 새 칸에는 선이 안 생김", pg.evaluate(NVIS) == n_before)
    pg.wait_for_timeout(500); pg.reload(); pg.wait_for_timeout(1000)
    pg.click("#mapList > *:first-child"); pg.wait_for_timeout(800)
    check("다시 열어도 「자동 선: 끔」과 선 그대로", pg.inner_text("#bAuto") == "자동 선: 끔" and pg.evaluate(NVIS) == n_before)
    pg.click("#bAuto"); pg.wait_for_timeout(300)
    check("다시 켜면 「자동 선: 곡선」, 가지 선으로 돌아오고 새 칸에도 선이 생김", pg.inner_text("#bAuto") == "자동 선: 곡선" and pg.evaluate("cur.lines") in (None, "") and pg.evaluate(NVIS) == n_before + 1 and pg.evaluate("cur.links.length") == 1 and pg.evaluate("cur.links[0].src.k") == "tree")
    pg.keyboard.press("Control+z"); pg.wait_for_timeout(300)
    check("되돌리기 → 다시 끈 상태", pg.evaluate("cur.lines") == "manual" and pg.evaluate(NVIS) == n_before)
    check("화면 오류 없음", not errs)
    if errs: print(errs)
    # 휴대폰에서도 단추가 보임
    ctx = b.new_context(viewport={"width": 390, "height": 760}, is_mobile=True, has_touch=True)
    ph = ctx.new_page(); ph.goto(URL); ph.wait_for_timeout(900)
    ph.click("#tplRow [data-tpl=me]"); ph.wait_for_timeout(600)
    check("휴대폰: 「자동 선」 단추가 보임", ph.is_visible("#bAuto"))
    ph.screenshot(path=f"{O}/auto_phone.png")
    b.close()

print("실패", len(fails), "건", fails)
sys.exit(1 if fails else 0)
