// ReadSnap 화면: 목록 → 사진 모드/글 모드. 파일은 브라우저 안에서만 읽고 어디로도 보내지 않는다.
(() => {
const { kindOf, byName, decodeText, zipEntries, zipRead, chunkText, locate, startOf, mdToHtml } = globalThis.RS;
const $ = id => document.getElementById(id), body = document.body;
const S = { stack: [], list: [], cur: -1, zoom: 1, rot: 0, spread: false, urls: [], doc: null };
const set = Object.assign({ fs: 18, lh: 1.9, font: 0, paper: "paper", list: true }, JSON.parse(localStorage.getItem("rs.set") || "{}"));
const FONTS = ['"Malgun Gothic",sans-serif', '"Batang","바탕",serif', '"NanumGothic","나눔고딕",sans-serif'];
const FONT_NAMES = ["맑은 고딕", "바탕", "나눔고딕"], LHS = [1.6, 1.9, 2.2];

function msg(text, err) { $("msg").textContent = text; $("msg").className = err ? "err" : ""; if (err) console.error(text); }
const saveSet = () => localStorage.setItem("rs.set", JSON.stringify(set));
const fileItem = f => ({ name: f.webkitRelativePath ? f.webkitRelativePath.split("/").pop() : f.name, kind: kindOf(f.name), get: async () => f });

// ---------- 목록 ----------
function showList(items, title, start = -1) {
  S.list = items.filter(x => x.kind).sort(byName); S.title = title;
  const ul = $("list"); ul.textContent = "";
  if (S.stack.length) ul.append(li("↩", "상위로 (Backspace)", () => back()));
  S.list.forEach((it, i) => ul.append(li({ img: "🖼", txt: "📄", md: "📝", zip: "🗜" }[it.kind], it.name, () => open(i))));
  if (!S.list.length) { msg("열 수 있는 사진·글·zip이 없습니다", true); return; }
  const first = Math.max(0, S.list.findIndex(x => x.kind !== "zip"));
  open(S.list[start] && S.list[start].kind !== "zip" ? start : first);
}
function li(icon, name, onclick) {
  const el = document.createElement("li"); el.tabIndex = 0; el.title = name; el.onclick = onclick;
  el.innerHTML = `<span class="k"></span>`; el.firstChild.textContent = icon; el.append(name); return el;
}
function markCurrent() {
  const lis = [...$("list").children].slice(S.stack.length ? 1 : 0);
  lis.forEach((el, i) => el.classList.toggle("cur", i === S.cur || (S.spread && S.mode === "img" && i === S.cur + 1)));
  lis[S.cur]?.scrollIntoView({ block: "nearest" });
}
async function openZip(blob, name, push = true) {
  const es = await zipEntries(blob);
  if (push) S.stack.push({ list: S.list, cur: S.cur, title: S.title });
  showList(es.map(e => ({ name: e.name.split("/").pop(), kind: kindOf(e.name) === "zip" ? null : kindOf(e.name), get: () => zipRead(blob, e) })), name);
}
function back() { const p = S.stack.pop(); if (p) showList(p.list, p.title, p.cur); }

// ---------- 열기 ----------
async function open(i) {
  if (i < 0 || i >= S.list.length) return;
  const it = S.list[i]; S.cur = i;
  try {
    const blob = await it.get();
    if (it.kind === "zip") return await openZip(blob, it.name);
    if (it.kind === "img") await showImg(); else await showTxt(it, blob);
    $("title").textContent = (S.title ? S.title + " › " : "") + it.name;
    markCurrent();
  } catch (e) { msg(it.name + " 열기 실패: " + e.message, true); }
}
function mode(m) { S.mode = m; body.dataset.mode = m; $("home").hidden = true; $("imgbox").hidden = m !== "img"; $("txtbox").hidden = m !== "txt"; }

// ---------- 사진 ----------
async function showImg() {
  mode("img"); msg("");
  const box = $("imgbox"), cur = S.cur, idx = [cur], urls = [], ims = [];
  if (S.spread && S.list[cur + 1]?.kind === "img") idx.push(cur + 1);
  $("pos").textContent = `${cur + 1} / ${S.list.length}`; markCurrent();
  for (const i of idx) { // 새 그림을 화면 밖에서 다 읽은 뒤 한 번에 바꿔 끼운다(먼저 비우면 깜박인다)
    const url = URL.createObjectURL(await S.list[i].get()), im = new Image(); urls.push(url);
    im.src = url; im.alt = S.list[i].name; ims.push(im);
    await im.decode().catch(() => msg(S.list[i].name + ": 브라우저가 못 여는 그림 형식", true));
  }
  if (cur !== S.cur) return urls.forEach(URL.revokeObjectURL); // 읽는 사이 다른 그림으로 넘어감
  S.urls.forEach(URL.revokeObjectURL); S.urls = urls; box.replaceChildren(...ims);
  $("info").textContent = `${ims[0].naturalWidth}×${ims[0].naturalHeight}`;
  box.classList.toggle("spread", idx.length > 1); applyImg();
}
function applyImg() {
  const box = $("imgbox"); box.classList.toggle("zoomed", S.zoom !== 1);
  [...box.children].forEach(im => {
    im.style.transform = `rotate(${S.rot}deg)`;
    im.style.width = S.zoom === 1 ? "" : im.naturalWidth * S.zoom + "px";
  });
  $("bSpread").classList.toggle("on", S.spread);
}
const zoom = f => { S.zoom = f === 0 ? 1 : Math.min(8, Math.max(0.1, +(S.zoom * f).toFixed(2))); applyImg(); msg("확대 " + Math.round(S.zoom * 100) + "%"); };

// ---------- 글 ----------
const posKey = it => "rs.pos:" + S.title + "/" + it.name;
async function showTxt(it, blob) {
  mode("txt");
  const { enc, text } = decodeText(await blob.arrayBuffer());
  const saved = JSON.parse(localStorage.getItem(posKey(it)) || "{}");
  S.doc = { it, enc, md: it.kind === "md", chunks: it.kind === "md" ? [text] : chunkText(text), marks: saved.marks || [] };
  const at = locate(S.doc.chunks, saved.pos || 0);
  renderChunk(at.chunk, at.offset / (S.doc.chunks[at.chunk].length || 1));
  $("info").textContent = `${enc} · ${text.length.toLocaleString()}자`;
  msg(saved.pos ? "읽던 자리에서 이어 읽기" : ""); fillMarks();
}
function renderChunk(ci, frac) {
  const d = S.doc, pg = $("pages"); d.ci = ci; applyTxt();
  pg.className = d.md ? "" : "plain";
  if (d.md) pg.innerHTML = mdToHtml(d.chunks[ci]); else pg.textContent = d.chunks[ci];
  d.pages = Math.max(1, Math.ceil((pg.scrollWidth + gap()) / step()));
  goPage(frac === "end" ? d.pages - 1 : Math.round(frac * (d.pages - 1)));
}
const gap = () => 64, step = () => $("pages").clientWidth + gap();
function applyTxt() {
  const pg = $("pages"), w = $("txtbox").clientWidth, col = Math.min(760, w - 64);
  pg.style.columnWidth = col + "px"; pg.style.columnGap = gap() + "px";
  pg.style.width = col + "px"; pg.style.marginLeft = Math.max(32, (w - col) / 2) + "px";
  pg.style.setProperty("--fs", set.fs + "px"); pg.style.setProperty("--lh", set.lh); pg.style.setProperty("--rf", FONTS[set.font]);
  body.dataset.paper = set.paper;
}
function goPage(p) {
  const d = S.doc;
  if (p < 0) return d.ci > 0 ? renderChunk(d.ci - 1, "end") : msg("처음입니다");
  if (p >= d.pages) return d.ci < d.chunks.length - 1 ? renderChunk(d.ci + 1, 0) : msg("마지막 쪽입니다");
  d.page = p; $("pages").scrollLeft = p * step();
  const pos = startOf(d.chunks, d.ci) + Math.round(d.chunks[d.ci].length * (d.pages > 1 ? p / (d.pages - 1) : 0));
  const total = d.chunks.reduce((s, c) => s + c.length, 0) || 1;
  d.pos = pos; $("pos").textContent = `${p + 1} / ${d.pages}쪽` + (d.chunks.length > 1 ? ` · ${d.ci + 1}/${d.chunks.length}부` : "") + ` · ${Math.round(pos / total * 100)}%`;
  localStorage.setItem(posKey(d.it), JSON.stringify({ pos, marks: d.marks }));
}
function relayout() { if (S.mode === "txt" && S.doc) { const d = S.doc; renderChunk(d.ci, d.pages > 1 ? d.page / (d.pages - 1) : 0); } }
function fillMarks() {
  const sel = $("marks"); sel.length = 1;
  const total = S.doc.chunks.reduce((s, c) => s + c.length, 0) || 1;
  S.doc.marks.forEach(m => sel.add(new Option(`${Math.round(m / total * 100)}% 지점`, m)));
}
function addMark() { const d = S.doc; if (!d.marks.includes(d.pos)) d.marks.push(d.pos); d.marks.sort((a, b) => a - b); goPage(d.page); fillMarks(); msg("책갈피 추가"); }
function jumpTo(pos) { const at = locate(S.doc.chunks, pos); renderChunk(at.chunk, at.offset / (S.doc.chunks[at.chunk].length || 1)); }
function txtSet(k) {
  if (k === "+") set.fs = Math.min(40, set.fs + 2); if (k === "-") set.fs = Math.max(12, set.fs - 2);
  if (k === "g") set.lh = LHS[(LHS.indexOf(set.lh) + 1) % LHS.length];
  if (k === "t") { set.font = (set.font + 1) % FONTS.length; msg("글꼴: " + FONT_NAMES[set.font]); }
  if (k === "p") set.paper = { paper: "white", white: "dark", dark: "paper" }[set.paper];
  saveSet(); relayout();
}

// ---------- 이동·입력 ----------
function nav(dir) {
  if (S.mode === "txt") return goPage(S.doc.page + dir);
  const n = S.spread ? 2 : 1, i = S.cur + dir * n;
  if (i < 0 || i >= S.list.length) return msg(dir > 0 ? "마지막 파일입니다" : "첫 파일입니다");
  open(i);
}
function fileStep(dir) { const i = S.cur + dir; if (i >= 0 && i < S.list.length) open(i); else msg(dir > 0 ? "마지막 파일입니다" : "첫 파일입니다"); }
async function openDir() {
  if (!window.showDirectoryPicker) return $("dirIn").click();
  try {
    const dir = await showDirectoryPicker(), items = [];
    for await (const h of dir.values()) if (h.kind === "file" && kindOf(h.name)) items.push({ name: h.name, kind: kindOf(h.name), get: () => h.getFile() });
    S.stack = []; showList(items, dir.name);
  } catch (e) { if (e.name !== "AbortError") msg("폴더 열기 실패: " + e.message, true); }
}
function openFiles(files, title) {
  const items = [...files].map(fileItem);
  S.stack = [];
  if (items.length === 1 && items[0].kind === "zip") return items[0].get().then(b => openZip(b, items[0].name, false)).catch(e => msg(e.message, true));
  showList(items, title || "");
}
const KEYS = {
  ArrowRight: () => nav(1), ArrowLeft: () => nav(-1), " ": () => nav(1), PageDown: () => fileStep(1), PageUp: () => fileStep(-1),
  Home: () => S.mode === "txt" ? renderChunk(0, 0) : open(0), End: () => S.mode === "txt" ? renderChunk(S.doc.chunks.length - 1, "end") : open(S.list.length - 1),
  Backspace: back, l: toggleList, f: full, "?": () => ($("help").hidden = !$("help").hidden), o: () => $("fileIn").click(), O: openDir,
  "+": () => S.mode === "img" ? zoom(1.25) : txtSet("+"), "=": () => KEYS["+"](), "-": () => S.mode === "img" ? zoom(0.8) : txtSet("-"),
  "0": () => S.mode === "img" && zoom(0), r: () => { S.rot = (S.rot + 90) % 360; applyImg(); }, d: () => { S.spread = !S.spread; showImg(); },
  g: () => txtSet("g"), t: () => txtSet("t"), p: () => txtSet("p"), b: () => S.mode === "txt" && addMark(),
};
function toggleList() { set.list = !set.list; body.classList.toggle("nolist", !set.list); saveSet(); setTimeout(relayout, 0); }
function full() { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); }

document.addEventListener("keydown", e => {
  if (e.ctrlKey || e.altKey || e.metaKey || e.target.tagName === "SELECT") return;
  const k = e.key.length === 1 && !e.shiftKey ? e.key.toLowerCase() : e.key, fn = KEYS[k];
  if (!fn || (S.mode !== "img" && ["r", "d", "0"].includes(k)) || (S.mode !== "txt" && ["g", "t", "p", "b"].includes(k))) return;
  if (!S.list.length && !["o", "O", "?", "l", "f"].includes(k)) return;
  e.preventDefault(); fn();
});
$("imgbox").addEventListener("wheel", e => { e.preventDefault(); e.ctrlKey ? zoom(e.deltaY < 0 ? 1.1 : 0.9) : nav(e.deltaY > 0 ? 1 : -1); }, { passive: false });
$("txtbox").addEventListener("wheel", e => { e.preventDefault(); nav(e.deltaY > 0 ? 1 : -1); }, { passive: false });
$("txtbox").addEventListener("click", e => { if (e.target.tagName !== "A") nav(e.clientX > innerWidth / 2 ? 1 : -1); });
$("fileIn").onchange = e => { openFiles(e.target.files); e.target.value = ""; };
$("dirIn").onchange = e => { const f = e.target.files; openFiles(f, f[0]?.webkitRelativePath.split("/")[0]); e.target.value = ""; };
$("marks").onchange = e => { if (e.target.value) jumpTo(+e.target.value); e.target.value = ""; e.target.blur(); };
const click = { bOpen: KEYS.o, bDir: openDir, bList: toggleList, bFull: full, bHelp: KEYS["?"], bZoomOut: () => zoom(0.8), bZoomIn: () => zoom(1.25), bFit: () => zoom(0),
  bRot: KEYS.r, bSpread: KEYS.d, bSmall: () => txtSet("-"), bBig: () => txtSet("+"), bLine: KEYS.g, bFont: KEYS.t, bPaper: KEYS.p, bMark: KEYS.b };
Object.entries(click).forEach(([id, fn]) => $(id).onclick = () => { fn(); $(id).blur(); });
addEventListener("dragover", e => { e.preventDefault(); body.classList.add("drag"); });
addEventListener("dragleave", () => body.classList.remove("drag"));
addEventListener("drop", e => { e.preventDefault(); body.classList.remove("drag"); if (e.dataTransfer.files.length) openFiles(e.dataTransfer.files); });
addEventListener("resize", () => { clearTimeout(S.rt); S.rt = setTimeout(relayout, 150); });
body.classList.toggle("nolist", !set.list); body.dataset.paper = set.paper;

// 오른쪽 버튼 열기(readsnap_open.py)로 열린 창: 주소의 src로 내 PC 안 서버에서 폴더 목록을 받는다.
async function openServed(src) {
  const get = async url => { const r = await fetch(url); if (!r.ok) throw new Error(r.status + " " + url); return r; };
  try {
    const { title, start, names } = await (await get(`/s/${src}/list`)).json();
    const items = names.map(name => ({ name, kind: kindOf(name), get: async () => (await get(`/s/${src}/f/${encodeURIComponent(name)}`)).blob() }));
    const sorted = items.filter(x => x.kind).sort(byName), i = sorted.findIndex(x => x.name === start);
    if (sorted[i]?.kind === "zip") openZip(await sorted[i].get(), start, false); else showList(items, title, i);
    setInterval(() => fetch("/ping").catch(() => {}), 30000); // 창이 열려 있는 동안 서버가 꺼지지 않게
  } catch (e) { msg("폴더 받기 실패: " + e.message, true); }
}
const src = new URLSearchParams(location.search).get("src");
if (src) openServed(src);
})();
