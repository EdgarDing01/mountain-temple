#!/usr/bin/env python3
"""把 three.js 与场景源码打包成单个自包含 HTML（可直接双击打开 / 内嵌预览）。"""
import pathlib, re, sys

root = pathlib.Path(__file__).resolve().parent
src = root / "src"
out = root / "mountain-temple.html"

shell = (src / "shell.html").read_text(encoding="utf-8")
three = (root / "vendor" / "three.min.js").read_text(encoding="utf-8")

core = (src / "00_core.js").read_text(encoding="utf-8")
temple = (src / "10_temple.js").read_text(encoding="utf-8")
life = (src / "20_life.js").read_text(encoding="utf-8")

# core 末尾的 IIFE 收尾要去掉，让 temple / life 继续共享同一作用域
core = re.sub(r"\n\}\)\(\);\s*$", "\n", core)
for frag, name in ((temple, "10_temple.js"), (life, "20_life.js")):
    if frag.rstrip().endswith("})();"):
        sys.exit(f"{name} 不应自带 IIFE 收尾")

app = core.rstrip() + "\n" + temple.rstrip() + "\n" + life.rstrip() + "\n})();\n"

if "/*__THREE__*/" not in shell or "/*__APP__*/" not in shell:
    sys.exit("shell.html 缺少占位符")

html = shell.replace("/*__THREE__*/", three).replace("/*__APP__*/", app)
out.write_text(html, encoding="utf-8")

kb = len(html.encode("utf-8")) / 1024.0
print(f"OK  {out.name}  {kb:.0f} KB  ->  {out}")
