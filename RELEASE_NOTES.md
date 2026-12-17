# 末影·Encryption v2.0.0（moying-encryption）

双模式本地文件加密：无密码即开即解，有密码高强度保护；随机多层配方、自创 MX32 分片编码，Android / Windows / 网页 PWA / Chrome 插件 / CLI 全端互通，全程离线。

## 本版亮点

- **无密码 / 密码保护双模式**：界面一键切换保护方式，解密自动识别密文模式；无密码模式使用 256 位随机主密钥与 MX32 四片分片。
- **随机配方扩展至 7 种层**：密码模式采用 `PBKDF2-HMAC-SHA256 600,000 次 → HKDF-SHA256 → 3~5 层无重复可逆层 → AES-256-GCM`。
- **压缩包与多文件**：任意压缩包原样整体加密；多选文件自动打包为标准 ZIP 后再加密。
- **双主题玻璃界面**：末地紫深色主题 / 天依蓝动态浅蓝渐变浅色主题，主题滑块支持点击、拖动实时预览、方向键切换与本地记忆。
- **品牌更名**：全项目统一为「末影·Encryption / moying-encryption」；`.mxc` 扩展名、`MXC1` / `MXC2` 魔数与既有密钥派生命名空间保持不变，旧密文继续可解密。
- **Android 保存修复**：修复 JS Bridge 在后台线程访问 WebView 导致的保存异常，无密码与密码模式保存均已修复。
- **源码保护**：核心/界面/插件脚本混淆、严格 CSP、SRI(sha384)、单文件哈希白名单 CSP、Electron 沙箱与导航封锁、Android R8 混淆与 WebView 加固。

## 下载资产（当前交付文件名）

| 文件 | 平台 / 用途 |
| --- | --- |
| `moying-encryption-Android.apk` | Android 10+，应用名「末影·Encryption」，包名 `com.moying.encryption` |
| `moying-encryption-Windows-x64.zip` | Windows x64 便携版，解压运行 `moying-encryption.exe` |
| `moying-encryption-web.html` | 单文件离线网页版 |
| `moying-encryption-encrypt-extension-Chrome.zip` | Chrome / Edge MV3 加密插件 |
| `moying-encryption-decrypt-extension-Chrome.zip` | Chrome / Edge MV3 解密插件 |
| `moying-encryption-source.zip` | 完整源码（不含密钥、签名证书与本地配置） |
| `SHA256SUMS.txt` | 交付资产 SHA-256 校验清单（根目录同步于 `RELEASE_SHA256SUMS.txt`） |

## 使用提示

- Windows 便携版未购买商业代码签名证书，首次运行如遇 SmartScreen 提示，请选择「更多信息 → 仍要运行」。
- Android APK 使用自签名证书构建；仓库不包含签名密钥，若需长期分发请自行生成并保管发布密钥后重新签名。
- 口令无法找回：请使用应用内「生成强密码」并离线妥善保存。
- 真正的安全性来自 PBKDF2 + AES-256-GCM；多层混淆与诱饵不能替代强口令，本项目未经正式密码学审计。
- 完整协议、安全边界与借物表见 [README.md](README.md)、[SECURITY.md](SECURITY.md) 与 [CREDITS.md](CREDITS.md)。
