# 末影·Encryption v1.0.0 · MixCipher 秘方锁

首个完整公开版本：口令驱动 2～4 层随机配方 + 每层独立密钥，最终以 AES-256-GCM 认证加密；Android / Windows / 网页 PWA / Chrome 插件 / 命令行全端互通，全程离线。

## 本版亮点

- **协议 v1（.mxc）**：PBKDF2-HMAC-SHA256（310,000 次）→ HKDF-SHA256 → 200 种可逆配方组合 → AES-256-GCM（AAD 认证文件头）。
- **全套成品**：Android APK、Windows x64 便携版、单文件离线网页版、加密插件、解密插件、完整源码。
- **全新毛玻璃界面**：深墨蓝 + 琥珀光、高斯模糊玻璃卡片、镜面高光描边、`scaleX` 强度条、配方 chip 交错进入，并支持 `prefers-reduced-motion`。
- **可验证**：核心单元测试 10/10 通过；网页 / PWA / 单文件 / Electron / 双插件端到端与跨端互通验证通过；APK 通过 `apksigner verify`（v2）。

## 下载资产

| 文件 | 平台 / 用途 |
| --- | --- |
| `MixCipher-Android.apk` | Android 10+（minSdk 29，自签名，应用名「秘方锁」） |
| `MixCipher-Windows-x64.zip` | Windows x64 便携版，解压运行 `MixCipher.exe` |
| `MixCipher-Web-Offline.html` | 单文件离线网页版，浏览器双击打开即可 |
| `MixCipher-Encrypt-Chrome.zip` | Chrome / Edge MV3 加密扩展（开发者模式加载） |
| `MixCipher-Decrypt-Chrome.zip` | Chrome / Edge MV3 解密扩展（开发者模式加载） |
| `MixCipher-Source-v1.0.0.zip` | 完整源码（不含任何密钥、签名证书与本地配置） |
| `SHA256SUMS.txt` | 以上全部资产的 SHA-256 校验和 |

## 校验和（SHA-256）

`SHA256SUMS.txt` 随 Release 资产附上，仓库根目录的 `RELEASE_SHA256SUMS.txt` 保持同步；下载后可运行 `sha256sum -c SHA256SUMS.txt` 校验。

## 使用提示

- Windows 便携版未购买商业代码签名证书，首次运行如遇 SmartScreen 提示，请选择「更多信息 → 仍要运行」。
- Android APK 使用自签名证书构建；仓库不包含签名密钥，若需长期分发请自行生成并保管发布密钥后重新签名。
- 口令无法找回：请使用应用内「生成强密码」并离线妥善保存。
- 真正的安全性来自 PBKDF2 + AES-256-GCM；多层混淆与可选诱饵不能替代强口令，本项目未经正式密码学审计。
- 完整协议、安全边界与借物表见仓库 [README.md](README.md) 与 [CREDITS.md](CREDITS.md)。
