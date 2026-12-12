// 화면 검사: 크롬으로 file:// 페이지를 열어 실제 조작. 실행: node tests/e2e.mjs <가짜파일 폴더> <스크린샷 폴더>
import { createRequire } from "node:module";
import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const [FX, SHOT] = process.argv.slice(2), page_ = "file://" + resolve("index.html");
const f = n => join(FX, readdirSync(FX).find(x => x.normalize() === n.normalize()));
const b = await chromium.launch({ channel: process.env.PW_CHANNEL }), p = await b.newPage({ viewport: { width: 1280, height: 800 } });
const errs = []; p.on("pageerror", e => errs.push(e.message)); p.on("console", m => m.type() === "error" && errs.push(m.text()));
await p.goto(page_);
const t = id => p.textContent("#" + id), shot = n => p.screenshot({ path: join(SHOT, n + ".png") });
const ok = (name, fn) => fn().then(() => console.log("ok", name), e => { console.log("FAIL", name, e.message); process.exitCode = 1; });
await shot("0_home");

await ok("사진 여러 개 열기 → 사람 순서·어두운 모드", async () => {
  await p.setInputFiles("#fileIn", ["그림_10.png", "그림_2.png", "그림_1.png", "소설.txt"].map(f));
  assert.equal(await p.getAttribute("body", "data-mode"), "img");
  assert.deepEqual(await p.$$eval("#list li", l => l.map(x => x.title)), ["그림_1.png", "그림_2.png", "그림_10.png", "소설.txt"]);
  assert.equal(await t("pos"), "1 / 4");
});
await ok("→ 키로 다음 그림, D 두 쪽", async () => {
  await p.keyboard.press("ArrowRight"); assert.equal(await t("pos"), "2 / 4");
  await p.keyboard.press("d"); await p.waitForTimeout(200);
  assert.equal(await p.$$eval("#imgbox img", l => l.length), 2); await shot("1_img_spread");
  await p.keyboard.press("d");
});
await ok("확대·회전", async () => {
  await p.keyboard.press("+"); await p.keyboard.press("r"); await p.waitForTimeout(200);
  assert.match(await p.getAttribute("#imgbox img", "style"), /rotate\(90deg\).*width: 750px/);
  await p.keyboard.press("0"); await p.keyboard.press("r"); await p.keyboard.press("r"); await p.keyboard.press("r");
});
await ok("PageDown으로 글 파일 → 종이 모드·EUC-KR·똠", async () => {
  await p.keyboard.press("PageDown"); await p.keyboard.press("PageDown"); await p.waitForTimeout(300);
  assert.equal(await p.getAttribute("body", "data-mode"), "txt");
  assert.match(await t("info"), /^EUC-KR/);
  assert.match(await t("pages"), /똠방각하/);
  assert.match(await t("pos"), /^1 \/ \d+쪽 · 1\/\d+부/); await shot("2_txt_paper");
});
await ok("→ 쪽 넘기기, 책갈피, 다시 열면 이어 읽기", async () => {
  for (let i = 0; i < 5; i++) await p.keyboard.press("ArrowRight");
  assert.match(await t("pos"), /^6 \//);
  await p.keyboard.press("b"); assert.equal(await p.$$eval("#marks option", l => l.length), 2);
  await p.reload(); await p.setInputFiles("#fileIn", f("소설.txt")); await p.waitForTimeout(300);
  assert.match(await t("pos"), /^6 \//); assert.match(await t("msg"), /이어 읽기/);
});
await ok("글자 크기·배경 바꾸기", async () => {
  await p.keyboard.press("+"); await p.keyboard.press("p"); await p.keyboard.press("p");
  assert.equal(await p.getAttribute("body", "data-paper"), "dark"); await shot("3_txt_dark");
  await p.keyboard.press("p"); await p.keyboard.press("-");
});
await ok("md: 제목·목록 표시, 스크립트 안 실행", async () => {
  await p.setInputFiles("#fileIn", f("노트.md")); await p.waitForTimeout(200);
  assert.equal(await p.textContent("#pages h1"), "제목");
  assert.equal(await p.$$eval("#pages script", l => l.length), 0); await shot("4_md");
});
await ok("zip 열기 → 안 그림 순서, 글, Backspace 없음(맨 위)", async () => {
  await p.setInputFiles("#fileIn", f("만화.zip")); await p.waitForTimeout(300);
  assert.deepEqual(await p.$$eval("#list li", l => l.map(x => x.title)), ["설명.txt", "쪽_1.png", "쪽_2.png", "쪽_3.png"]);
  assert.equal(await p.getAttribute("body", "data-mode"), "txt"); assert.match(await t("pages"), /zip 안 글/);
  await p.keyboard.press("PageDown"); await p.waitForFunction(() => document.body.dataset.mode === "img", null, { timeout: 3000 }); await shot("5_zip"); // zip 안 그림은 꺼내는 데 시간이 걸린다
});
await ok("폴더 안 zip → 들어갔다 Backspace로 나오기", async () => {
  await p.setInputFiles("#dirIn", FX); await p.waitForTimeout(300);
  const zi = (await p.$$eval("#list li", l => l.map(x => x.title))).indexOf("만화.zip");
  await p.click(`#list li:nth-child(${zi + 1})`); await p.waitForTimeout(300);
  assert.equal(await p.textContent("#list li"), "↩상위로 (Backspace)");
  await p.keyboard.press("Backspace"); await p.waitForTimeout(200);
  assert.ok((await p.$$eval("#list li", l => l.map(x => x.title))).includes("만화.zip"));
});
await ok("페이지 오류 없음", async () => assert.deepEqual(errs, []));
await b.close();
