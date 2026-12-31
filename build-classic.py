"""Build the standalone Edge extension from the common source tree (Python 3)."""
from pathlib import Path
import json, zipfile

base = Path(__file__).resolve().parent
def read(name):
    return (base / name).read_text(encoding="utf-8")

def classic():
    manifest = json.loads(read("manifest.json"))
    manifest.update(name="小黑盒收藏备份", version="1.0.1",
                    description="离线备份普通收藏，逐图加载长帖配图，自动跳过空帖。")
    manifest["action"]["default_title"] = "打开小黑盒收藏备份"
    src = read("index.html").replace(" · CY", "").replace("版本 1.1.2", "版本 1.0.1")
    src = src[:src.index('<section class="cy">')] + src[src.index('<section>\n<h2>1'):]
    src = src.replace("</details>\n</main>", "</main>")
    for file in ["cy-core.js", "cy-archive.js", "cy-run.js"]:
        src = src.replace(f'<script src="{file}"></script>', "")
    files = {name: read(name) for name in ("app.js", "extract.js", "open.js", "save.js", "LICENSE")}
    files["index.html"] = src
    files["manifest.json"] = json.dumps(manifest, indent=2, ensure_ascii=False)
    files["普通收藏说明.txt"] = ("小黑盒收藏备份 1.0.1\n解压后在 Edge 扩展管理页加载包含 manifest.json 的文件夹。\n"
                            + read("普通收藏说明.txt").split("\n",2)[2])
    return files

if __name__ == "__main__":
    with zipfile.ZipFile(base / "Heybox-Backup-Edge-Classic.zip", "w") as z:
        for name, text in sorted(classic().items()):
            z.writestr(zipfile.ZipInfo(name), text.encode("utf-8"), zipfile.ZIP_DEFLATED, compresslevel=9)

