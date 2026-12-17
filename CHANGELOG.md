# 更新日志

## v2.0.0 · 2026-12-17

### 品牌更名（2026-12-17）
- 全项目由旧品牌更名为「**末影·Encryption**」，英文标识为 **moying-encryption**。
- 同步更新网页 / PWA / 浏览器插件 / Electron / Android 的界面名称、窗口标题、应用名、通知与提示文案；Android 包名更新为 `com.moying.encryption`，应用显示名为「末影·Encryption」，下载目录更新为 `下载/moying-encryption`。
- 工程与构建标识统一更新：核心库 `core/moying-encryption.js`、全局对象 `MoyingEncryptionCore`、生成脚本 `moying-encryption.js`、单文件网页版 `moying-encryption-web.html`、Electron 包 `moying-encryption-desktop` / 成品 `moying-encryption.exe`、PWA 缓存 `moying-encryption-v2`、主题存储键 `moying-encryption-theme`、IPC 通道 `moying-encryption:*`。
- CLI 口令环境变量改为 `MOYING_ENCRYPTION_PASSWORD`；Electron 调试开关改为 `MOYING_ENCRYPTION_DEV=1`。
- 交付物统一为 `moying-encryption-*` 命名，文档与源码包同步更新。
- **兼容性保持不变**：`.mxc` 扩展名、`MXC1` / `MXC2` 魔数与 v1/v2 密钥派生命名空间未改动，既有旧密文可继续正常解密。

### 修复
- 修复 Android 端保存结果时报「保存失败：Java exception was raised during method invocation」的问题：JS Bridge 运行在 JavaBridge 后台线程，避免在该线程调用 WebView 的 UI 线程方法；页面信任状态改由 `WebViewClient` 在 UI 线程维护，同时将 Bridge 内部类设为 `public`，确保反射调用正常。无密码与密码模式保存均受影响，现已一并修复。

### 新增
- **双模式加密**：无密码（keyless，即开即解）/ 密码保护（password）可在界面切换；解密自动识别密文模式，无密码直接还原，有密码要求输入口令。
- **无密码主密钥分片**：每个文件独立 256 位随机主密钥，经自创 **MX32** 编码为 4 个分片、掩码与顺序混淆后写入 `keyShards`，解密自动重组。
- **压缩包与多文件**：任意压缩包原样整体加密；网页/PWA/桌面/插件/Android 支持多选文件（网页端还支持拖入文件夹）自动打包为标准 ZIP（UTF-8 文件名、CRC32、deflate-raw/store）后再加密。
- **随机配方扩展至 7 种层**：新增 `NIBBLESWAP`、`CHAINXOR`；3~5 层无重复随机排列；密码模式 KDF 提升至 PBKDF2-HMAC-SHA256 600,000 次。
- **全新 UI**：双栏玻璃主卡 + bento 特性卡，Apple 风格高斯模糊材质与动效；**末地紫** 为深紫暗色主题，**天依蓝** 为动态浅蓝渐变浅色主题；主题滑块支持点击、左右拖动实时预览、方向键切换与 `localStorage` 记忆；响应式适配桌面与手机；`prefers-reduced-motion / transparency / contrast` 降级。
- **插件弹窗重做**：适配双模式、多文件自动 ZIP、双主题（末地紫深色 / 天依蓝浅色动态渐变）、主题滑块拖动切换与文件识别状态卡。
- **源码保护**：构建期 JS 混淆（核心/界面/插件）、严格 CSP、SRI(sha384)、单文件网页版哈希白名单 CSP；Electron 沙箱、DevTools 与快捷键封锁、导航/网络封锁、IPC 来源校验；Android R8 混淆、资源裁剪、WebView 与 JS Bridge 加固。
- **CLI 双模式**：不设置 `MOYING_ENCRYPTION_PASSWORD` 即走无密码加密；解密自动识别模式。
- 新增 `SECURITY.md`、`CHANGELOG.md`；根目录 `package.json` 构建脚本。

### 兼容性
- 继续支持解密 v1 `MXC1` 旧密文（PBKDF2 310,000 次，旧 5 种层 2~4 层）。
- v2 产物格式均为 `MXC2`，v1 客户端不能解密 v2 密文。

### 构建与验证
- 核心单元测试 17 项全部通过（含 v1 兼容夹具、无密码/密码、篡改检测、ZIP 与压缩包双模式往返）。
- 受保护网页版 e2e 11 项、插件 e2e 7 项全部通过；Python `zipfile` 校验还原 ZIP 的 CRC 与中文文件名。
- 单文件网页版 / PWA / Android assets / Electron 加固冒烟测试通过；Android Release 与 Windows x64 重新打包并校验签名。

## v1.0.0 · 2026-12-16

- 首个版本：口令决定 2~4 层随机配方（5 种层）+ AES-256-GCM；PBKDF2 310,000 次。
- Android APK、Windows Electron 便携版、PWA/单文件网页版、加密/解密 MV3 插件、CLI 与完整源码包。