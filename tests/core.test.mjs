import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import "../core.js";
const C = globalThis.RS;

const euckr = Buffer.from("c7d1b1db20bcd2bcb3", "hex"); // "한글 소설". 똠 같은 CP949 확장 글자는 Node가 못 풀어 크롬 화면 검사에서 확인

test("UTF-8 글은 UTF-8로 읽는다", () => assert.deepEqual(C.decodeText(Buffer.from("안녕 abc")), { enc: "UTF-8", text: "안녕 abc" }));
test("EUC-KR 글을 깨지지 않게 읽는다", () => assert.deepEqual(C.decodeText(euckr), { enc: "EUC-KR", text: "한글 소설" }));
test("BOM 붙은 UTF-8은 BOM을 뺀다", () => assert.equal(C.decodeText(Buffer.from("﻿가", "utf8")).text, "가"));
test("UTF-16 BOM 글을 읽는다", () => assert.equal(C.decodeText(Buffer.from("﻿가나", "utf16le")).text, "가나"));

test("이름은 사람 순서(1,2,10)로 정렬한다", () =>
  assert.deepEqual(["p10.jpg", "p2.jpg", "p1.jpg"].map(name => ({ name })).sort(C.byName).map(x => x.name), ["p1.jpg", "p2.jpg", "p10.jpg"]));
test("확장자로 종류를 가른다", () =>
  assert.deepEqual(["a.JPG", "b.txt", "c.md", "d.cbz", "e.psd"].map(C.kindOf), ["img", "txt", "md", "zip", null]));

function makeZip() { // 파이썬 zipfile로 한글 이름(UTF-8 표시)·압축/무압축 섞인 zip을 만든다
  const d = mkdtempSync(join(tmpdir(), "rs-")), p = join(d, "t.zip");
  execFileSync("python3", ["-I", "-c", `import zipfile,sys
with zipfile.ZipFile(sys.argv[1],"w") as z:
  z.writestr("폴더/", "")
  z.writestr("그림_10.png", b"P10", compress_type=zipfile.ZIP_DEFLATED)
  z.writestr("그림_2.png", b"P2"*500, compress_type=zipfile.ZIP_STORED)
  z.writestr("소설.txt", "안녕".encode("cp949"), compress_type=zipfile.ZIP_DEFLATED)`, p]);
  return new Blob([readFileSync(p)]);
}
test("zip 목록을 읽고 폴더 항목은 뺀다", async () => {
  const names = (await C.zipEntries(makeZip())).map(e => e.name);
  assert.deepEqual(names, ["그림_10.png", "그림_2.png", "소설.txt"]);
});
test("zip 안 파일을 압축·무압축 모두 꺼낸다", async () => {
  const z = makeZip(), es = await C.zipEntries(z);
  assert.equal(await (await C.zipRead(z, es[0])).text(), "P10");
  assert.equal((await (await C.zipRead(z, es[1])).text()).length, 1000);
  assert.equal(C.decodeText(await (await C.zipRead(z, es[2])).arrayBuffer()).text, "안녕");
});
test("zip이 아니면 알아듣는 오류를 낸다", async () => {
  await assert.rejects(C.zipEntries(new Blob(["hello"])), /zip 파일이 아니거나/);
});

test("긴 글은 줄바꿈에서 덩어리로 나뉘고 합치면 원문과 같다", () => {
  const t = Array.from({ length: 50 }, (_, i) => "줄" + i).join("\n");
  const ch = C.chunkText(t, 40);
  assert.ok(ch.length > 1);
  assert.equal(ch.join(""), t);
  assert.ok(ch.slice(0, -1).every(c => c.endsWith("\n")));
});
test("빈 글도 덩어리 하나", () => assert.deepEqual(C.chunkText(""), [""]));
test("글자 위치 ↔ 덩어리 위치가 서로 맞다", () => {
  const ch = ["abc", "defg", "hi"];
  assert.deepEqual(C.locate(ch, 4), { chunk: 1, offset: 1 });
  assert.equal(C.startOf(ch, 2), 7);
  assert.deepEqual(C.locate(ch, 999), { chunk: 2, offset: 992 });
});

test("마크다운: 제목·목록·굵게·링크", () => {
  const h = C.mdToHtml("# 제목\n- **굵게**\n- [링크](https://a.b)\n\n본문");
  assert.match(h, /<h1>제목<\/h1>/); assert.match(h, /<ul>\n<li><b>굵게<\/b><\/li>/);
  assert.match(h, /<a href="https:\/\/a.b"/); assert.match(h, /<p>본문<\/p>/);
});
test("마크다운 안 HTML·자바스크립트 링크는 실행되지 않는다", () => {
  const h = C.mdToHtml("<img src=x onerror=alert(1)>\n[x](javascript:alert(1))");
  assert.ok(!h.includes("<img")); assert.ok(!h.includes('href="javascript'));
});
test("마크다운 앞머리(---) 속성은 숨긴다", () => assert.equal(C.mdToHtml("---\ntags: a\n---\n본문"), "<p>본문</p>"));
