# ReadSnap 0.1.0 — 사진·글 통합 뷰어 (꿀뷰 + 텍스북)

사진과 txt/md 글을 한 창에서 봅니다. 폴더나 zip을 열면 왼쪽에 목록이 뜨고 ← → 로 넘깁니다.
파일은 브라우저 안에서만 읽고 어디로도 보내지 않습니다. 지우기·옮기기 기능은 없습니다(보기 전용).

## 실행
- PC: `ReadSnap.bat` 더블클릭 → 크롬 앱 창으로 열림. 파일·폴더·zip을 창에 끌어다 놓아도 됩니다.
- 폰·다른 PC: https://ys20ys18-eng.github.io/readsnap/ (같은 화면)
- 탐색기 오른쪽 버튼: 한 번만 `menu_register.ps1`을 실행하면 폴더·사진·글·zip을 오른쪽 버튼 → **ReadSnap으로 열기**로 엽니다. 사진 한 장을 골라도 같은 폴더 전체가 이름 순으로 뜨고 그 사진부터 보입니다. Windows 11은 '더 많은 옵션 표시'(Shift+F10, 또는 Shift+오른쪽 클릭) 안에 있습니다.
  - 등록: `powershell -ExecutionPolicy Bypass -File menu_register.ps1` (먼저 `-DryRun`으로 미리 보기)
  - 지우기: `powershell -ExecutionPolicy Bypass -File menu_register.ps1 -Remove`
  - 이 창은 끌어다 놓기 창과 읽던 자리·설정이 따로 저장됩니다(주소가 달라서).

## 단축키
| 어디서 | 키 | 하는 일 |
|---|---|---|
| 공통 | O / Shift+O | 파일 열기 / 폴더 열기 |
| 공통 | ← → (Space) | 다음·이전 그림, 글은 쪽 넘기기 |
| 공통 | PageUp / PageDown | 이전·다음 파일 |
| 공통 | Home / End | 처음 / 끝 |
| 공통 | Backspace | zip 밖(원래 목록)으로 |
| 공통 | L / F / ? | 목록 숨기기 / 전체 화면 / 단축키 보기 |
| 사진 | + − 0 | 확대 / 축소 / 화면 맞춤 (Ctrl+휠도 확대) |
| 사진 | R / D | 90도 회전 / 두 쪽 펼침 |
| 사진 | 휠 | 다음·이전 그림 |
| 글 | + − | 글자 크게·작게 |
| 글 | G / T / P | 줄 간격 / 글꼴(맑은 고딕·바탕·나눔고딕) / 배경(종이·흰·검정) |
| 글 | B | 책갈피 추가 (위 '책갈피 ▾'에서 이동) |
| 글 | 화면 오른쪽·왼쪽 클릭 | 다음·이전 쪽 |

## 되는 것 / 안 되는 것
- 사진: jpg png gif webp bmp avif ico. 글: txt log csv md. 묶음: zip cbz(안에 든 사진·글).
- 글자 저장 방식 자동 감지: UTF-8, EUC-KR(CP949), UTF-16. 다시 열면 읽던 쪽부터.
- 안 됨: PSD·TIFF·RAW, RAR·7z, 4GB 넘는 zip, 암호 걸린 zip, zip 안의 zip.
- 읽던 자리·책갈피는 그 기기 브라우저에만 저장됩니다(PC와 폰이 따로).

## 검사(개발용)
- `node --test` : 핵심 부품 15개 (zip·글자 감지·쪽 나누기·md 안전)
- `python -I tests/make_fixtures.py <폴더>` 후 `node tests/e2e.mjs <폴더> <스크린샷폴더>` : 화면 10개 (playwright 필요, 설치된 크롬으로 돌리려면 ``PW_CHANNEL=chrome``)
- `python tests/test_open.py` : 오른쪽 버튼 서버 7개 (빈 경로·목록 밖 파일·다른 주소 막기)
- `node tests/e2e_open.mjs <가짜파일폴더>` : 오른쪽 버튼 화면 3개 (설치된 크롬으로 돌리려면 `PW_CHANNEL=chrome`)
