// 오른쪽 버튼 열기 화면 검사: readsnap_open 서버로 가짜 폴더를 열어 실제 크롬으로 확인.
// 실행: node tests/e2e_open.mjs <가짜파일 폴더>   (가짜파일은 python -I tests/make_fixtures.py <폴더>로 만든다)
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const FX = resolve(process.argv[2]), real = n => readdirSync(FX).find(x => x.normalize() === n.normalize());

async function serve(start) { // 테스트용: 포트 0(빈 포트)으로 서버를 띄우고 창 주소를 받는다
  const code = "import sys,readsnap_open as r;from pathlib import Path;s=r.Server(0);"
    + "print(s.url(s.add(Path(sys.argv[1]),sys.argv[2])),flush=True);s.serve_forever()";
  const py = spawn("python", ["-c", code, FX, start], { cwd: resolve("."), env: { ...process.env, PYTHONIOENCODING: "utf-8" } });
  const url = await new Promise((ok, no) => { py.stdout.once("data", d => ok(d.toString().trim())); py.once("exit", no); });
  return { py, url };
}
const b = await chromium.launch({ channel: process.env.PW_CHANNEL }), p = await b.newPage({ viewport: { width: 1280, height: 800 } });
const errs = []; p.on("pageerror", e => errs.push(e.message));
const ok = (name, fn) => fn().then(() => console.log("ok", name), e => { console.log("FAIL", name, e.message); process.exitCode = 1; });
const t = id => p.textContent("#" + id);

await ok("사진 한 장으로 열면 폴더 전체가 이름 순, 고른 사진부터", async () => {
  const { py, url } = await serve(real("그림_2.png"));
  await p.setViewportSize({ width: 1920, height: 1300 }); // 가짜 그림(600×800)보다 보기 칸이 커야 키우기를 검사할 수 있다
  try {
    await p.goto(url); await p.waitForSelector("#list li");
    const names = await p.$$eval("#list li", l => l.map(x => x.title));
    assert.deepEqual(names.slice(0, 3).map(x => x.normalize()), ["그림_1.png", "그림_2.png", "그림_10.png"]);
    assert.equal(await p.getAttribute("body", "data-mode"), "img");
    assert.match(await t("pos"), /^2 \//);
    // 작은 그림도 창 틀에 맞게 키운다: 그림이 보기 칸의 가로나 세로를 꽉 채워야 함
    await p.waitForFunction(() => document.querySelector("#imgbox img")?.naturalWidth > 0);
    const fill = await p.$eval("#imgbox img", im => { const b = im.parentElement, s = Math.min(b.clientWidth / im.naturalWidth, b.clientHeight / im.naturalHeight);
      return { s, w: im.getBoundingClientRect().width, h: im.getBoundingClientRect().height, bw: b.clientWidth, bh: b.clientHeight }; });
    assert.ok(fill.s > 1, "가짜 그림이 칸보다 작아야 검사가 의미 있음");
    assert.ok(Math.abs(fill.w - fill.bw) < 2 || Math.abs(fill.h - fill.bh) < 2, JSON.stringify(fill));
    // 깜박임 없음: 넘기는 동안 보기 칸이 한 번도 비면 안 된다(새 그림을 다 읽은 뒤 바꿔 끼움)
    await p.evaluate(() => { window.__empty = 0; new MutationObserver(() => { if (!document.querySelector("#imgbox img")) window.__empty++; }).observe(document.getElementById("imgbox"), { childList: true }); });
    await p.keyboard.press("ArrowRight"); await p.waitForFunction(() => /^3 \//.test(document.getElementById("pos").textContent));
    assert.equal(await p.evaluate(() => window.__empty), 0, "넘길 때 보기 칸이 비었음(깜박임)");
    await p.keyboard.press("ArrowLeft"); await p.waitForFunction(() => /^2 \//.test(document.getElementById("pos").textContent));
  } finally { py.kill(); }
});
await ok("글 파일로 열면 글 모드", async () => {
  const { py, url } = await serve(real("소설.txt"));
  try {
    await p.goto(url); await p.waitForFunction(() => document.body.dataset.mode === "txt");
    assert.match(await t("title"), /소설\.txt/);
  } finally { py.kill(); }
});
await ok("화면 오류 없음", async () => assert.deepEqual(errs, []));
await b.close();
