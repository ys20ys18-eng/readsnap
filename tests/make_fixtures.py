# 화면 검사용 가짜 파일: 그림(색 다른 PNG), 긴 EUC-KR 소설, md, 한글 이름 zip
import sys, zipfile, zlib, struct, pathlib
d = pathlib.Path(sys.argv[1]); d.mkdir(parents=True, exist_ok=True)
def png(w, h, rgb):
    raw = b"".join(b"\x00" + bytes(rgb) * w for _ in range(h))
    ch = lambda t, b: struct.pack(">I", len(b)) + t + b + struct.pack(">I", zlib.crc32(t + b))
    return b"\x89PNG\r\n\x1a\n" + ch(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + ch(b"IDAT", zlib.compress(raw)) + ch(b"IEND", b"")
for i, c in [(1, (200, 60, 60)), (2, (60, 160, 60)), (10, (60, 60, 200))]:
    (d / f"그림_{i}.png").write_bytes(png(600, 800, c))
novel = "\n".join(f"{n}장. 그날 밤 비가 그치자 골목 끝 가로등이 켜졌다. 똠방각하가 웃었다. " * 3 for n in range(1, 3001))
(d / "소설.txt").write_bytes(novel.encode("cp949"))
(d / "노트.md").write_text("# 제목\n\n- **굵게** 항목\n- [[링크노트]]\n\n> 인용\n\n본문 문단\n<script>alert(1)</script>", encoding="utf-8")
with zipfile.ZipFile(d / "만화.zip", "w", zipfile.ZIP_DEFLATED) as z:
    for i in [3, 1, 2]: z.writestr(f"만화/쪽_{i}.png", png(500, 700, (40 * i, 100, 150)))
    z.writestr("만화/설명.txt", "zip 안 글".encode("cp949"))
