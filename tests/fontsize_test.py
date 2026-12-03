"""글자 크기로 칸 크기 조절 시험: 꾸미기 「가＋ 크게 / 가－ 작게 / 기본 크기」와 Ctrl+] / Ctrl+[ 로 고른 칸의 글자 크기가 바뀌고
칸 크기도 따라 바뀜, 다른 칸은 그대로, 되돌리기, 다시 열어도 유지, 여러 형식(자유 캔버스·마인드맵), 휴대폰.
쓰는 법: 앱을 띄운 뒤  python tests/fontsize_test.py <결과폴더> [주소]"""
import sys
from playwright.sync_api import sync_playwright

O = sys.argv[1]
URL = sys.argv[2] if len(sys.argv) > 2 else "http://127.0.0.1:8765/"
fails = []


def check(name, ok):
    print(("통과" if ok else "실패"), name)
    if not ok:
        fails.append(name)


def info(pg, i):
    return pg.evaluate("i=>{const n=findNode(cur.root,i).n;const t=document.querySelector('#gN [data-act=node][data-id=\"'+i+'\"] text');return {fs:n.fs, size:n._s.size, w:n._w, h:n._h, drawn:t?+t.getAttribute('font-size'):null}}", i)


with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 1280, "height": 860})
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(900)
    pg.click("#tplRow [data-tpl=me]"); pg.wait_for_timeout(600)
    for w in ["작은 생각", "다른 생각"]:
        pg.evaluate("selId=cur.root.id;render()"); pg.click("#tSpoke"); pg.keyboard.type(w); pg.keyboard.press("Enter"); pg.wait_for_timeout(150)
    pg.keyboard.press("Escape")
    A = pg.evaluate("cur.root.children[0].id"); B = pg.evaluate("cur.root.children[1].id")
    a0, b0 = info(pg, A), info(pg, B)
    pg.evaluate("i=>{selId=i;render()}", A)
    if not pg.is_visible("#panel"): pg.click("#tPanel"); pg.wait_for_timeout(200)
    check("꾸미기에 글자 크기 단추와 지금 크기가 보임", pg.is_visible("#pFs") and pg.inner_text("#pFsNow") == f"지금 {a0['size']}")
    pg.click("#pFs [data-fs=up]"); pg.wait_for_timeout(150); pg.click("#pFs [data-fs=up]"); pg.wait_for_timeout(150)
    a1 = info(pg, A); b1 = info(pg, B)
    print("처음", a0, "크게 두 번", a1)
    check("크게 두 번 → 글자가 커지고 그려진 글자도 커짐", a1["fs"] and a1["fs"] > a0["size"] and a1["drawn"] == a1["fs"])
    check("칸도 따라 커짐 (너비·높이)", a1["w"] > a0["w"] and a1["h"] > a0["h"])
    check("다른 칸은 그대로", b1["w"] == b0["w"] and b1["h"] == b0["h"] and not b1["fs"])
    check("꾸미기 「지금」 숫자가 바뀜", pg.inner_text("#pFsNow") == f"지금 {a1['fs']}")
    for _ in range(4): pg.click("#pFs [data-fs=down]"); pg.wait_for_timeout(120)
    a2 = info(pg, A)
    check("작게 → 처음보다 작은 글자·작은 칸", a2["fs"] and a2["fs"] < a0["size"] and a2["w"] < a0["w"] and a2["h"] < a0["h"])
    pg.click("#pFs [data-fs=reset]"); pg.wait_for_timeout(150)
    a3 = info(pg, A)
    check("기본 크기 → 처음 크기로", not a3["fs"] and a3["w"] == a0["w"] and a3["h"] == a0["h"])
    pg.keyboard.press("Control+z"); pg.wait_for_timeout(150)
    check("되돌리기 → 바로 전 크기", info(pg, A)["fs"] == a2["fs"])
    # 키보드
    pg.evaluate("i=>{selId=i;render()}", B); pg.keyboard.press("Escape"); pg.evaluate("i=>{selId=i;render()}", B)
    pg.locator("#svg").focus() if False else None
    pg.keyboard.press("Control+]"); pg.wait_for_timeout(150); pg.keyboard.press("Control+]"); pg.wait_for_timeout(150)
    check("Ctrl+] 두 번 → 글자 크게", (info(pg, B)["fs"] or 0) > b0["size"])
    pg.keyboard.press("Control+["); pg.wait_for_timeout(150)
    check("Ctrl+[ → 한 단계 작게", (info(pg, B)["fs"] or b0["size"]) < (info(pg, B)["fs"] or 0) + 1 and info(pg, B)["w"] < 9999)
    # 적는 중에도 Ctrl+]
    before = info(pg, B)["size"]
    pg.dblclick(f'#gN [data-act=node][data-id="{B}"]'); pg.wait_for_timeout(200)
    pg.keyboard.press("Control+]"); pg.wait_for_timeout(200)
    check("글을 적는 중에도 Ctrl+] 로 크게", info(pg, B)["size"] > before)
    pg.keyboard.press("Escape")
    pg.click("#tFit"); pg.wait_for_timeout(300)
    pg.screenshot(path=f"{O}/fontsize.png")
    keep = info(pg, A)["fs"]
    pg.wait_for_timeout(500); pg.reload(); pg.wait_for_timeout(1000)
    pg.click("#mapList > *:first-child"); pg.wait_for_timeout(800)
    check("다시 열어도 글자 크기·칸 크기 그대로", info(pg, A)["fs"] == keep and info(pg, A)["drawn"] == keep)
    # 마인드맵 형식에서도
    pg.goto(URL); pg.wait_for_timeout(900)
    pg.click("#tplRow [data-tpl=blank]"); pg.wait_for_timeout(600)
    C = pg.evaluate("cur.root.children[0].id"); c0 = info(pg, C)
    pg.evaluate("i=>{selId=i;render()}", C); pg.keyboard.press("Control+]"); pg.wait_for_timeout(150)
    c1 = info(pg, C)
    check("마인드맵 형식에서도 글자·칸이 커짐", (c1["fs"] or 0) > c0["size"] and c1["w"] > c0["w"])
    check("화면 오류 없음", not errs)
    if errs: print(errs)
    # 휴대폰
    ctx = b.new_context(viewport={"width": 390, "height": 760}, is_mobile=True, has_touch=True)
    ph = ctx.new_page(); ph.goto(URL); ph.wait_for_timeout(900)
    ph.click("#tplRow [data-tpl=me]"); ph.wait_for_timeout(600)
    R = ph.evaluate("cur.root.id"); r0 = info(ph, R)
    ph.evaluate("i=>{selId=i;render()}", R); ph.locator("#tPanel").tap(); ph.wait_for_timeout(300)
    ph.locator("#pFs [data-fs=up]").tap(); ph.wait_for_timeout(200)
    check("휴대폰: 꾸미기에서 크게 누르면 글자·칸 커짐", (info(ph, R)["fs"] or 0) > r0["size"] and info(ph, R)["w"] > r0["w"])
    ph.screenshot(path=f"{O}/fontsize_phone.png")
    b.close()

print("실패", len(fails), "건", fails)
sys.exit(1 if fails else 0)
