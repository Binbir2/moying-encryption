# 末影·Encryption

> **MixCipher 秘方锁 · 完整开源版**  
> 口令决定配方，配方决定密文；口令、配方、文件三者完全匹配才能还原。

[![Version](https://img.shields.io/badge/version-1.0.0-ffb454?style=flat-square)](CHANGELOG.md)
[![License](https://img.shields.io/badge/license-MIT-63e2b7?style=flat-square)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Android%20%7C%20Windows%20%7C%20Web%20%7C%20Chrome%20%7C%20CLI-6ea8ff?style=flat-square)](#支持的平台)
[![Offline](https://img.shields.io/badge/network-100%25%20offline-9b8cff?style=flat-square)](#安全模型)

**末影·Encryption** 是一套全程离线、跨端互通的本地文件加密工具。它不是简单的「输入密码点加密」：同一个口令配合每次随机生成的 16 字节盐，会派生出 **2～4 层随机排列的可逆变换配方**、每层独立密钥，以及最终 **AES-256-GCM** 主密钥。加密结果保存为 `.mxc` 文件，Android、Windows、网页 / PWA、Chrome / Edge 插件与命令行各端格式完全一致、可互相解密。

所有加解密都在本机完成，**不上传文件、不联网、不需要账号**。仓库包含核心库、共享前端、Android 工程、Electron 桌面端、两个 MV3 浏览器扩展、命令行工具、构建脚本、自动化测试与完整中文文档。

---

## 目录

- [为什么叫「末影」](#为什么叫末影)
- [核心特性](#核心特性)
- [支持的平台](#支持的平台)
- [快速开始](#快速开始)
- [加密协议 v1（.mxc）](#加密协议-v1mxc)
- [安全模型](#安全模型)
- [仓库结构](#仓库结构)
- [构建与测试](#构建与测试)
- [借物表](#借物表)
- [参与贡献](#参与贡献)
- [许可证](#许可证)

---

## 为什么叫「末影」

「末影」取意于**隐入暗处、不留痕迹**：文件名与文件内容一并加密，原文件名不会出现在密文里，本地运算不产生任何网络请求。界面与协议保留英文名 **MixCipher（秘方锁）**——把口令想成一张只有你知道的「配方」，每道工序使用独立密钥，最后一道工序是带认证的 AES-256-GCM；密文是否正确，只有完整走完配方的人才能通过校验。

## 核心特性

- **口令驱动随机配方**：PBKDF2-HMAC-SHA256（310,000 次迭代）→ HKDF-SHA256 派生配方种子、每层密钥与 IV、主密钥；每次加密的层数、顺序、密钥都不同。
- **200 种真实可逆配方组合**：从 5 种可逆变换中不重复选取 2～4 层组合并随机排列，包括 AES-256-CBC、AES-256-CTR、密钥流异或、按字节循环移位、整段反转。
- **认证加密，防篡改**：最终使用 AES-256-GCM（12 字节随机 nonce、16 字节随机 salt、128 位 tag），并把 `Magic + 头长度 + 文件头 JSON` 作为 AAD 参与认证；文件头、密文任意 1 字节被改动都会校验失败。
- **文件名同样保密**：明文封装为 `[uint16 文件名长度][UTF-8 文件名][文件字节]` 后再进入配方，原文件名不会出现在文件头里。
- **可选诱饵线索（实验性）**：文件头可写入 3 条随机生成的假配方 `recipeHints`，解密端完全忽略，仅作为误导随手分析者的混淆层。
- **跨端格式互通**：所有端共用同一份 `core/mixcipher.js`（UMD，仅依赖 WebCrypto），相同密文可在不同端互相解密，逐字节一致。
- **极致隐私**：无账号、无埋点、无更新检查、无外部 CDN；页面 CSP 禁止外联，Service Worker 只缓存自身静态资源。
- **高质感毛玻璃 UI**：深墨蓝背景、高斯模糊玻璃卡片、琥珀色强调、克制的微动效，并完整适配 `prefers-reduced-motion`。
- **多端交付**：Android 10+ APK、Windows 便携版、单文件离线网页 / PWA、Chrome / Edge 加密与解密插件、Node 命令行。
- **可验证工程**：10 项核心单元测试 + 网页 / PWA / 单文件 / Electron / 扩展 / 跨端端到端测试，全部自动化执行。

## 支持的平台

| 形态 | 说明 | 使用方式 |
| --- | --- | --- |
| **Android App** | 原生 WebView 外壳（无第三方运行时依赖），minSdk 29 / targetSdk 34，通过 MediaStore 保存到公共「下载/MixCipher」 | 构建生成 APK 安装；包名 `com.mixcipher.app`，应用名「秘方锁」 |
| **Windows 桌面版** | Electron 45 便携版，运行 `MixCipher.exe` 即用；主进程临时文件 + rename 安全保存 | `npm run pack:win` 打包 |
| **网页 / PWA** | 单文件 HTML 双击离线可用；`mobile-app/www/` 可部署为 PWA（manifest + Service Worker + 严格 CSP） | 打开 HTML 或静态托管 `www/` |
| **浏览器插件** | 两个独立 MV3 扩展（加密 / 解密），零额外权限，弹窗内本地处理并用浏览器下载 | 开发者模式加载 `plugins/*-extension/` |
| **命令行 CLI** | Node.js 18+ 可直接运行，支持 encrypt / decrypt / inspect / keygen | `node core/cli.js …` |

> 各端单文件上限 128 MB（受浏览器 / WebView 内存限制）；加密文件扩展名为 `.mxc`。

## 快速开始

### 1. 开箱即用

- 从仓库的构建脚本生成各端成品（见[构建与测试](#构建与测试)），或使用项目 Releases 页面提供的打包版本（若已发布）。
- **单文件网页版**：直接在现代浏览器打开 `mobile-app/MixCipher-网页版.html`，选择文件 → 输入口令 → 开始加密 → 保存文件。
- **Android**：安装 APK，允许「安装未知来源应用」，打开「秘方锁」→ 选文件 → 输口令 → 加密 → 保存到「下载/MixCipher」。
- **Windows**：解压便携包，双击 `MixCipher.exe`；界面与手机端一致。
- **Chrome / Edge**：打开 `chrome://extensions/` → 开启开发者模式 → 加载已解压的扩展程序 → 选择 `plugins/encrypt-extension`（加密）或 `plugins/decrypt-extension`（解密）。

### 2. 命令行（调试 / 批量）

```bash
# 加密
MIXCIPHER_PASSWORD='你的强口令' node core/cli.js encrypt 输入文件.pdf

# 解密（默认输出到当前目录）
MIXCIPHER_PASSWORD='你的强口令' node core/cli.js decrypt 输入文件.pdf.mxc ./out

# 查看文件头（不含口令）
node core/cli.js inspect 输入文件.pdf.mxc

# 生成 20 位强密码
node core/cli.js keygen
```

### 3. 本地源码运行

```bash
# 还原仓库中的二进制素材（图标、Gradle Wrapper）
node scripts/restore-assets.mjs

# 同步共享前端并生成 PWA / 单文件网页 / 插件 / 桌面渲染端
node scripts/build.mjs

# Electron 桌面端（Windows / macOS / Linux）
cd desktop-app && npm install && npm start
```

网页版可直接打开 `web/index.html`；PWA 版位于 `mobile-app/www/`，部署到任意 HTTPS 静态站点即可「添加到主屏幕」。

## 加密协议 v1（.mxc）

### 1. 文件结构

```text
+----------------+----------------+--------------------------+-----------------------------+
|  Magic "MXC1"  | uint32 头长度  |  UTF-8 JSON 文件头        |  AES-256-GCM 密文 + 16B Tag |
|    4 字节      |    4 字节大端  |  （作为 GCM AAD 参与认证） |       （整体经过认证）        |
+----------------+----------------+--------------------------+-----------------------------+
```

文件头示例（`recipeHints` 为可选诱饵线索，真实配方不落盘）：

```json
{
  "v": 1,
  "kdf": "PBKDF2-SHA256",
  "iter": 310000,
  "salt": "<16 字节随机盐 Base64>",
  "cipher": "AES-256-GCM",
  "nonce": "<12 字节随机 Nonce Base64>",
  "recipeHints": [
    { "id": "MF-5A9C21", "layers": ["AES-CTR", "BITROT", "AES-CBC"] },
    { "id": "MF-C07E44", "layers": ["REVERSE", "AES-CBC"] },
    { "id": "MF-11D9B0", "layers": ["BITROT", "AES-CTR", "REVERSE", "XORSTREAM"] }
  ]
}
```

### 2. 口令 → 配方与密钥

1. 口令 + 16 字节随机盐经 **PBKDF2-HMAC-SHA256（310,000 次）** 得到 256 位根密钥材料，导入为 HKDF 密钥。
2. **HKDF-SHA256** 用不同 `info` 标签派生：
   - `MixCipher/v1/recipe`：32 字节配方种子，决定 **2 / 3 / 4 层**（各约 1/3 概率）与具体顺序；
   - `MixCipher/v1/material`：192 字节，分为 4 个层密钥（每个 32 字节）与 4 个 IV / 计数器（每个 16 字节）；
   - `MixCipher/v1/aead`：32 字节 AES-256-GCM 主密钥。
3. 可逆层目录（不重复选取，共 200 种配方）：

| 层名 | 作用 | 输入要求 |
| --- | --- | --- |
| `AES-CBC` | AES-256-CBC + PKCS#7（WebCrypto 自动填充） | 任意 |
| `AES-CTR` | AES-256-CTR（64 位计数器） | 任意 |
| `XORSTREAM` | 由层密钥播种的 xorshift128 密钥流异或（混淆层） | 任意 |
| `BITROT` | 每字节按密钥决定的 1～7 位循环移位（混淆层） | 任意 |
| `REVERSE` | 整段字节反转（混淆层） | 任意 |

4. **明文封装**：`[uint16 文件名长度][UTF-8 文件名][文件原始字节]`，文件名与内容一并受到保护。
5. 按配方顺序对封装数据逐层变换，再以主密钥 + 随机 Nonce 做 **AES-256-GCM**，AAD 为 `Magic + 头长度 + 文件头字节`。
6. 解密时由口令重新派生同一配方与全部密钥，**先验证 GCM Tag**，再逐层逆变换，最后解析文件名与内容；任何一步不匹配都统一返回「口令错误，或文件已损坏、被篡改」。

### 3. 跨端一致性

`core/mixcipher.js` 是唯一协议实现，仅依赖标准 WebCrypto（`crypto.subtle`）与少量纯 JS 混淆层。`scripts/build.mjs` 会把它同步到各端：

- `web/mixcipher.js`
- `mobile-app/www/mixcipher.js` 与 Android `assets/www/mixcipher.js`
- `desktop-app/src/mixcipher.js`
- `plugins/encrypt-extension/mixcipher.js`、`plugins/decrypt-extension/mixcipher.js`

## 安全模型

### 我们做到的

- **认证加密**：真正的安全基座是 PBKDF2-HMAC-SHA256（310,000 次，抗离线暴力破解）+ AES-256-GCM（128 位认证标签）；文件头被纳入 AAD，盐、Nonce、迭代次数、密文与标签任一字节被改动都会认证失败。
- **随机绑定**：每次加密生成新的随机盐与 Nonce，口令决定配方、每层密钥和主密钥；错误口令派生出的配方与密钥完全不同，GCM 认证必然失败。
- **局部隐私**：无网络权限申请、无外部脚本 / 字体 / CDN、页面 CSP 限制 `default-src 'self'`、Electron CSP `connect-src 'none'`、两个扩展不申请任何额外权限。
- **随机口令生成**：内置基于 `crypto.getRandomValues` 的 20 位强密码生成器，避免用户自选弱口令。

### 诚实说明与能力边界

- **层数多 ≠ 更安全**：`XORSTREAM / BITROT / REVERSE` 属于混淆层，不应被当作独立安全原语；`AES-CBC`、`AES-CTR` 使用独立派生密钥，也提供加密贡献。多层组合的核心作用是落实「口令决定组合方式」，并让每次口令猜测都要完整跑一遍派生与解密流程。
- **诱饵是实验性的误导层**：`recipeHints` 写着 3 条随机假配方，熟悉本开源实现的人知道它是诱饵；它**不能替代强口令与主加密**，也不能防止针对正确口令的离线穷举。
- **口令是第一道防线**：建议使用「生成强密码」得到的 20 位随机口令，并离线妥善保存。本工具不保存口令，**忘记口令无法找回**；当前版本拒绝少于 8 位的口令。
- **不防护已失陷设备**：无法防御键盘记录器、恶意软件、屏幕录制、内存抓取、运行时注入或物理胁迫；未针对功耗 / 缓存等侧信道做额外加固。
- **未经正式密码学审计**：本项目适合个人、学习与自用场景，不建议单独用于人身安全或高价值资产等高危场景；高安全需求请结合经过广泛审计的标准工具（如 VeraCrypt、age、GnuPG 等）。
- **元数据可见性**：文件头可见盐、Nonce、迭代次数与诱饵线索；原文件名与内容不可见，但密文长度会暴露原始文件大致大小。
- **单文件上限 128 MB**：受浏览器 / WebView 内存限制。

### 报告安全问题

请优先通过 GitHub 仓库的 **Security → Report a vulnerability** 私密提交（见 [SECURITY.md](SECURITY.md)），不要在公开 Issue 中贴出可直接利用的细节或真实密文。

## 仓库结构

```text
.
├── core/
│   ├── mixcipher.js           # 核心库：协议、配方、变换、加解密 API（唯一协议实现）
│   └── cli.js                 # Node 命令行：encrypt / decrypt / inspect / keygen
├── web/                       # 共享前端（原生 HTML/CSS/JS，无框架）
│   ├── index.html
│   ├── styles.css             # 毛玻璃高质感界面
│   ├── app.js
│   ├── mixcipher.js           # 构建时从 core/ 同步
│   └── icons/
├── mobile-app/
│   ├── www/                   # PWA 资产（manifest.webmanifest、sw.js、严格 CSP）
│   ├── MixCipher-网页版.html  # 单文件网页版（构建产物，离线可用）
│   └── android/               # Android WebView 工程（Java，无第三方依赖）
├── desktop-app/               # Electron 工程（main.js / preload.js / src/）
├── plugins/
│   ├── shared/                # 插件弹窗共享源码
│   ├── encrypt-extension/     # 加密扩展（MV3，构建产物）
│   └── decrypt-extension/     # 解密扩展（MV3，构建产物）
├── tests/
│   └── mixcipher.test.js      # Node 单元测试（node:test）
├── scripts/
│   ├── build.mjs              # 同步素材；生成 PWA / 单文件网页 / 桌面渲染端 / 插件
│   ├── package.py             # 整理 dist/ 成品、zip 与 SHA256SUMS.txt
│   ├── assets-base64.json     # 二进制素材备份（图标、Gradle Wrapper）
│   └── restore-assets.mjs     # 还原二进制素材
├── CREDITS.md                 # 借物表：第三方组件、工具与素材致谢
├── SECURITY.md                # 安全策略与漏洞报告
├── CHANGELOG.md               # 变更记录
└── LICENSE                    # MIT
```

## 构建与测试

环境：Node.js 22+、npm、Python 3.10+；Android 构建额外需要 JDK 17 与 Android SDK（platform 35、build-tools 35.0.0、Gradle 8.10+）。

```bash
# 1. 还原二进制素材（克隆后首次执行一次）
node scripts/restore-assets.mjs

# 2. 核心单元测试（10 项）
node --test tests/mixcipher.test.js

# 3. 同步共享前端素材，生成 PWA / 单文件网页版 / 插件 / 桌面渲染端
node scripts/build.mjs

# 4. Android APK
cd mobile-app/android
ANDROID_HOME=/path/to/android-sdk ./gradlew assembleRelease
# 输出：mobile-app/android/app/build/outputs/apk/release/app-release.apk

# 5. Windows 桌面版
cd desktop-app
npm install
npm run pack:win
# 输出：desktop-app/release/MixCipher-win32-x64/

# 6. 整理成品到 dist/ 并生成校验和
python3 scripts/package.py
```

### Android 签名说明

仓库**不包含任何签名密钥、keystore 或口令**。`mobile-app/android/app/build.gradle` 会按以下顺序读取签名配置：

1. 环境变量 `MIXCIPHER_KEYSTORE`、`MIXCIPHER_STORE_PASSWORD`、`MIXCIPHER_KEY_ALIAS`、`MIXCIPHER_KEY_PASSWORD`；
2. `mobile-app/android/keystore.properties`（可从 `keystore.properties.example` 复制填写，已加入 `.gitignore`）。

两者都没有时，release 构建会输出未签名 APK。请自行使用 `keytool` 生成并妥善保管发布密钥，切勿把真实密钥或口令提交到仓库。

## 借物表

完整清单见 **[CREDITS.md](CREDITS.md)**。本项目不打包任何第三方密码学库，核心加密全部来自浏览器 / WebView / Electron / Node 原生 WebCrypto。简要借物如下：

| 借物 | 用途 | 授权 |
| --- | --- | --- |
| Web Crypto API（PBKDF2 / HKDF / AES-GCM / AES-CBC / AES-CTR） | 核心密钥派生与加密 | W3C 标准，原生 API，不随仓库分发代码 |
| Electron 45.7.0、Chromium、Node.js | Windows 桌面运行时 | MIT / BSD-3-Clause / MIT |
| @electron/packager 20.3.1 | Windows 便携版打包 | BSD-2-Clause |
| Android SDK 35、Android Gradle Plugin 8.7.3、Gradle 8.10.2、OpenJDK 17 | Android 构建链 | Apache-2.0 / GPL-2.0-with-Classpath-Exception |
| Playwright-core 1.66.0、Chromium | 自动化端到端测试（开发期） | Apache-2.0 / BSD-3-Clause |
| Python 3、Pillow 10.4.0 | 开发期生成图标素材 | PSF / HPND |
| 系统字体栈 | 界面字体（不打包字体文件） | 各平台系统自带 |
| 自绘图标与内联 SVG 噪点纹理 | 全部视觉素材 | 原创，随项目以 MIT 授权 |
| beautify-ui（Emil Kowalski 设计工程理念） | 交互动效与界面打磨参考 | 仅设计理念参考，未分发第三方代码 |
| 豆包 AI 助手 | 代码编写、测试脚本与界面打磨协助 | 开发工具 |

## 参与贡献

欢迎提交 Issue 与 Pull Request：请先阅读 [SECURITY.md](SECURITY.md)，不要提交真实口令、密文样本、签名密钥或生成的构建产物（`dist/`、`node_modules/`、`release/` 已被 `.gitignore` 忽略）。改动核心协议时请同步更新 `README.md`、`CHANGELOG.md` 与测试用例。

## 许可证

本项目采用 [MIT License](LICENSE) 开源，Copyright © 2026 Binbir2。