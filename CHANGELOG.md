# 更新日志 · Changelog

本项目遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)。

## [1.0.0] - 2026-12-16

### 首次公开发布

- **核心协议 v1（`.mxc`）**：口令 + 16 字节随机盐 → PBKDF2-HMAC-SHA256（310,000 次）→ HKDF-SHA256 派生 2～4 层随机配方、每层独立密钥与 IV、AES-256-GCM 主密钥。
- **5 种可逆变换 / 200 种配方**：`AES-CBC`、`AES-CTR`、`XORSTREAM`、`BITROT`、`REVERSE`，不重复选取并随机排列；明文封装同时保护文件名与内容。
- **认证加密**：AES-256-GCM（12B nonce、16B salt、128-bit tag），AAD = `MXC1 + 头长度 + JSON 文件头`；可选 3 条随机诱饵 `recipeHints`。
- **多端应用**：
  - Android 10+ 原生 WebView 应用（`com.mixcipher.app`「秘方锁」），MediaStore 分块保存到「下载/MixCipher」；
  - Windows Electron 45 便携版，主进程临时文件 + rename 安全保存；
  - 网页 / PWA（manifest、Service Worker、严格 CSP）与离线单文件网页版；
  - Chrome / Edge MV3 加密插件与解密插件（零额外权限）；
  - Node.js 命令行 `encrypt / decrypt / inspect / keygen`。
- **界面升级**：深墨蓝 + 琥珀光视觉、高斯模糊玻璃卡片、镜面高光与渐变描边、`scaleX` 强度条、配方 chip 交错进入，并适配 `prefers-reduced-motion`。
- **工程与文档**：`node:test` 10 项单元测试、各端端到端与跨端互通验证、统一构建脚本、完整中文协议与安全说明、借物表 `CREDITS.md`。