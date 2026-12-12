// ReadSnap 핵심 부품: 화면과 무관한 순수 함수만 둔다 (node --test로 검사).
// 모듈(import) 대신 일반 스크립트: 크롬이 file:// 에서 모듈 스크립트를 막기 때문.
(() => {
const IMG = /\.(jpe?g|png|gif|webp|bmp|avif|ico)$/i;
const TXT = /\.(txt|log|csv)$/i;
const MD = /\.(md|markdown)$/i;
const ZIP = /\.(zip|cbz)$/i;
const kindOf = name => IMG.test(name) ? "img" : MD.test(name) ? "md" : TXT.test(name) ? "txt" : ZIP.test(name) ? "zip" : null;

const coll = new Intl.Collator("ko", { numeric: true, sensitivity: "base" });
const byName = (a, b) => coll.compare(a.name, b.name);

// 글자 저장 방식 감지: BOM → UTF-8(엄격) → EUC-KR(브라우저에선 CP949 확장 글자까지 포함)
function decodeText(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) return { enc: "UTF-8", text: new TextDecoder().decode(b.subarray(3)) };
  if (b[0] === 0xFF && b[1] === 0xFE) return { enc: "UTF-16", text: new TextDecoder("utf-16le").decode(b.subarray(2)) };
  if (b[0] === 0xFE && b[1] === 0xFF) return { enc: "UTF-16", text: new TextDecoder("utf-16be").decode(b.subarray(2)) };
  try { return { enc: "UTF-8", text: new TextDecoder("utf-8", { fatal: true }).decode(b) }; }
  catch { return { enc: "EUC-KR", text: new TextDecoder("euc-kr").decode(b) }; }
}

const u16 = (v, o) => v.getUint16(o, true), u32 = (v, o) => v.getUint32(o, true);
const readAt = async (blob, start, end) => new DataView(await blob.slice(start, end).arrayBuffer());

// zip 목록: 파일 끝의 목차만 읽는다 (큰 zip도 통째로 메모리에 올리지 않기 위해)
async function zipEntries(blob) {
  const tailLen = Math.min(blob.size, 65557), tail = await readAt(blob, blob.size - tailLen, blob.size);
  let p = -1;
  for (let i = tailLen - 22; i >= 0; i--) if (u32(tail, i) === 0x06054b50) { p = i; break; }
  if (p < 0) throw new Error("zip 파일이 아니거나 손상됨");
  const count = u16(tail, p + 10), cdSize = u32(tail, p + 12), cdOff = u32(tail, p + 16);
  if (cdOff === 0xFFFFFFFF || count === 0xFFFF) throw new Error("4GB 넘는 zip(zip64)은 아직 못 엶");
  const cd = await readAt(blob, cdOff, cdOff + cdSize), out = [];
  for (let k = 0, q = 0; k < count; k++) {
    const nl = u16(cd, q + 28), el = u16(cd, q + 30), cl = u16(cd, q + 32);
    const raw = new Uint8Array(cd.buffer, cd.byteOffset + q + 46, nl);
    const name = (u16(cd, q + 8) & 0x800) ? new TextDecoder().decode(raw) : decodeText(raw).text;
    if (!name.endsWith("/")) out.push({ name, method: u16(cd, q + 10), csize: u32(cd, q + 20), off: u32(cd, q + 42) });
    q += 46 + nl + el + cl;
  }
  return out;
}

async function zipRead(blob, e) {
  const h = await readAt(blob, e.off, e.off + 30);
  if (u32(h, 0) !== 0x04034b50) throw new Error("zip 안 파일 위치가 맞지 않음: " + e.name);
  const start = e.off + 30 + u16(h, 26) + u16(h, 28), raw = blob.slice(start, start + e.csize);
  if (e.method === 0) return raw;
  if (e.method !== 8) throw new Error("지원하지 않는 압축 방식(" + e.method + "): " + e.name);
  return new Response(raw.stream().pipeThrough(new DecompressionStream("deflate-raw"))).blob();
}

// 긴 글을 덩어리로 나눈다: 수 MB 소설도 화면이 한 번에 다 그리지 않게. 줄바꿈에서 자른다.
function chunkText(text, size = 60000) {
  const out = [];
  for (let i = 0; i < text.length;) {
    let j = Math.min(text.length, i + size);
    if (j < text.length) { const nl = text.lastIndexOf("\n", j); if (nl > i) j = nl + 1; }
    out.push(text.slice(i, j)); i = j;
  }
  return out.length ? out : [""];
}

// 읽은 위치(글자 번호) ↔ 덩어리 번호·덩어리 안 위치
function locate(chunks, charPos) {
  let acc = 0;
  for (let i = 0; i < chunks.length; i++) {
    if (charPos < acc + chunks[i].length || i === chunks.length - 1) return { chunk: i, offset: Math.max(0, charPos - acc) };
    acc += chunks[i].length;
  }
  return { chunk: 0, offset: 0 };
}
const startOf = (chunks, i) => chunks.slice(0, i).reduce((s, c) => s + c.length, 0);

const esc = s => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const inline = s => esc(s)
  .replace(/`([^`]+)`/g, "<code>$1</code>")
  .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
  .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
  .replace(/\[\[([^\]|]+)(\|([^\]]+))?\]\]/g, (_, a, __, b) => "<u>" + (b || a) + "</u>");

// 마크다운 최소판: 제목·목록·인용·코드 블록·굵게·링크. 글은 먼저 이스케이프해서 파일 속 HTML이 실행되지 않게 한다.
function mdToHtml(md) {
  const out = []; let code = false, list = false;
  const closeList = () => { if (list) { out.push("</ul>"); list = false; } };
  for (const line of md.replace(/^---\n[\s\S]*?\n---\n/, "").split(/\r?\n/)) {
    if (/^```/.test(line)) { closeList(); out.push(code ? "</pre>" : "<pre>"); code = !code; continue; }
    if (code) { out.push(esc(line)); continue; }
    let m;
    if ((m = line.match(/^(#{1,6})\s+(.*)/))) { closeList(); out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); }
    else if ((m = line.match(/^\s*[-*+]\s+(.*)/))) { if (!list) { out.push("<ul>"); list = true; } out.push("<li>" + inline(m[1]) + "</li>"); }
    else if ((m = line.match(/^>\s?(.*)/))) { closeList(); out.push("<blockquote>" + inline(m[1]) + "</blockquote>"); }
    else if (!line.trim()) closeList();
    else { closeList(); out.push("<p>" + inline(line) + "</p>"); }
  }
  closeList(); if (code) out.push("</pre>");
  return out.join("\n");
}

globalThis.RS = { IMG, TXT, MD, ZIP, kindOf, byName, decodeText, zipEntries, zipRead, chunkText, locate, startOf, mdToHtml };
})();
