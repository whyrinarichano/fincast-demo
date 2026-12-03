"""css, js 주소에 내용 해시를 붙인다. css나 js를 고친 뒤 커밋 전에 실행한다: python3 stamp.py
브라우저에 남은 옛 파일과 새 파일이 섞여 화면이 멈추는 것을 막는다."""
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ver = lambda p: f"{p}?v={hashlib.sha1((ROOT / p).read_bytes()).hexdigest()[:8]}"
page = ROOT / "index.html"
html = page.read_text(encoding="utf-8")
mods = sorted(str(p.relative_to(ROOT)) for p in (ROOT / "js").rglob("*.js"))
tag = '<script type="importmap">' + json.dumps({"imports": {f"./{m}": f"./{ver(m)}" for m in mods}}) + "</script>"
html = re.sub(r'  <script type="importmap">.*?</script>\n', "", html)
html = re.sub(r'(css/\w+\.css)(\?v=\w+)?"', lambda m: ver(m[1]) + '"', html)
html = re.sub(r'(js/app\.js)(\?v=\w+)?"></script>', lambda m: ver(m[1]) + '"></script>', html)
html = html.replace("</head>", f"  {tag}\n</head>")
page.write_text(html, encoding="utf-8")
print(f"버전 표시: js {len(mods)}개")
