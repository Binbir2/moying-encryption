#!/usr/bin/env python3
"""把各端已构建产物整理为 dist/ 下的「末影·Encryption / moying-encryption」交付压缩包，并生成 SHA256SUMS.txt。"""
import hashlib
import os
import shutil
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
DIST.mkdir(exist_ok=True)


def add_file(zf: zipfile.ZipFile, src: Path, arcname: str) -> None:
    zf.write(src, arcname)


def zip_dir(src: Path, out: Path, top: str, skip=None) -> None:
    skip = skip or (lambda p: False)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=6, allowZip64=True) as zf:
        for base, dirs, files in os.walk(src):
            base_p = Path(base)
            dirs[:] = [d for d in dirs if not skip(base_p / d)]
            for name in files:
                fp = base_p / name
                if skip(fp):
                    continue
                rel = fp.relative_to(src)
                add_file(zf, fp, str(Path(top) / rel))


def main() -> None:
    # 1. Android APK
    apk = ROOT / "mobile-app/android/app/build/outputs/apk/release/app-release.apk"
    shutil.copy2(apk, DIST / "moying-encryption-Android.apk")

    # 2. 单文件网页版
    shutil.copy2(ROOT / "mobile-app/moying-encryption-web.html", DIST / "moying-encryption-web.html")

    # 3. Windows 桌面版（精简语言包后压缩）
    win_dir = ROOT / "desktop-app/release/moying-encryption-win32-x64"
    keep_locales = {"zh-CN.pak", "zh-TW.pak", "en-US.pak", "en-GB.pak"}
    locales = win_dir / "locales"
    if locales.is_dir():
        for pak in locales.glob("*.pak"):
            if pak.name not in keep_locales:
                pak.unlink()
    zip_dir(win_dir, DIST / "moying-encryption-Windows-x64.zip", "moying-encryption")

    # 4. 浏览器插件
    zip_dir(ROOT / "plugins/encrypt-extension", DIST / "moying-encryption-encrypt-extension-Chrome.zip", "encrypt-extension")
    zip_dir(ROOT / "plugins/decrypt-extension", DIST / "moying-encryption-decrypt-extension-Chrome.zip", "decrypt-extension")

    # 5. 完整源码
    def skip(p: Path) -> bool:
        parts = set(p.parts)
        if "node_modules" in parts or ".scratch" in parts or ".gradle" in parts:
            return True
        if p.name in ("local.properties", "keystore.properties"):
            return True
        if p.suffix in (".jks", ".keystore", ".p12", ".pfx"):
            return True
        if p.suffix == ".zip" and p.parent == DIST:
            return True
        try:
            rp = p.relative_to(ROOT).as_posix()
        except ValueError:
            return True
        if rp in ("desktop-app/release", "dist") or rp.startswith("desktop-app/release/") or rp.startswith("dist/"):
            return True
        if rp in ("mobile-app/android/app/build", "mobile-app/android/build") or rp.startswith("mobile-app/android/app/build/") or rp.startswith("mobile-app/android/build/"):
            return True
        return False

    src_zip = DIST / "moying-encryption-source.zip"
    include_top = [
        "README.md", "SECURITY.md", "CHANGELOG.md", "package.json", "package-lock.json",
        "core", "web", "tests", "scripts", "mobile-app", "desktop-app", "plugins",
    ]
    with zipfile.ZipFile(src_zip, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for top in include_top:
            p = ROOT / top
            if p.is_file():
                add_file(zf, p, f"moying-encryption/{top}")
            elif p.is_dir():
                for base, dirs, files in os.walk(p):
                    base_p = Path(base)
                    dirs[:] = [d for d in dirs if not skip(base_p / d)]
                    for name in files:
                        fp = base_p / name
                        if skip(fp):
                            continue
                        rel = fp.relative_to(ROOT)
                        add_file(zf, fp, f"moying-encryption/{rel.as_posix()}")

    # 6. 校验和
    lines = []
    for item in sorted(DIST.iterdir()):
        if item.is_file() and item.name != "SHA256SUMS.txt":
            h = hashlib.sha256(item.read_bytes()).hexdigest()
            lines.append(f"{h}  {item.name}")
            print(f"{item.name:38s} {item.stat().st_size/1024/1024:8.2f} MB")
    for rel in ("web/index.html", "web/app.js", "web/moying-encryption.js", "web/styles.css"):
        fp = DIST / rel
        if fp.is_file():
            lines.append(f"{hashlib.sha256(fp.read_bytes()).hexdigest()}  {rel}")
    (DIST / "SHA256SUMS.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("SHA256SUMS.txt 已生成")


if __name__ == "__main__":
    main()