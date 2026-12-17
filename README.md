# 末影·Encryption · v2（moying-encryption）

> 双模式本地文件加密：无密码即开即解，有密码高强度保护；随机配方、随机格式、自创 MX32 编码。

末影·Encryption（英文名 **moying-encryption**）是一个全端互通的本地文件加密工具，支持 Android、Windows 桌面、受保护网页版 / PWA、Chrome/Edge 加密与解密插件、命令行和核心库。文件扩展名保持为 `.mxc`。

**v2 新增与升级**

- **无密码 / 密码保护双模式**：界面一键切换保护方式，解密时自动读取密文头识别模式。
- **压缩包与多文件**：`ZIP / RAR / 7Z / TAR / GZ` 等任意压缩包按原始字节整体加密；多选文件（或网页端拖入文件夹）自动打包为标准 ZIP 后再加密。
- **更强的随机配方**：密码模式采用 `PBKDF2-HMAC-SHA256 600,000 次 → HKDF-SHA256 → 3~5 层无重复可逆层 → AES-256-GCM`，层数扩至 7 种。
- **自创 MX32 分片编码**：无密码模式为每个文件生成独立 256 位随机主密钥，经四片 MX32 编码后封装在密文头，解密时自动重组。
- **全新双主题界面**：Apple 风格高斯模糊玻璃材质与物理动效；**末地紫** 为深紫暗色主题，**天依蓝** 为动态浅蓝渐变浅色主题；顶部胶囊滑块支持点击、左右拖动、方向键切换与本地记忆。
- **发布构建源码保护**：JS 混淆、严格 CSP、SRI 完整性校验、Electron 沙箱与 DevTools/导航封锁、Android R8 混淆与 WebView 加固。
- **兼容 v1**：旧版 `.mxc`（`MXC1`，口令模式）仍可正常解密。
- **品牌更名**：原「MixCipher 秘方锁」已全面更名为「末影·Encryption」，英文标识为 `moying-encryption`；`.mxc` 扩展名、`MXC1` / `MXC2` 魔数与既有密钥派生命名空间保持不变，确保旧密文能继续解密。

---

## 一、安全边界（请先阅读）

| 模式 | 机密性来源 | 适用场景 | 局限 |
| --- | --- | --- | --- |
| **无密码（keyless）** | AES-256-GCM 加密；256 位随机主密钥以 MX32 四片分片随密文头保存，解密端自动重组 | 平台内自动识别、即开即解；防止云盘随手预览、误发后被人直接打开 | 密钥分片是"藏起来的钥匙"，不是端到端秘密；能拿到文件并愿逆向的人可以恢复，**只提供防随手查看级别保护** |
| **密码保护（password）** | PBKDF2-HMAC-SHA256 600,000 次 + HKDF-SHA256 + AES-256-GCM（认证加密） | 高敏感文件、需要真正保密的内容 | 安全依赖口令强度；口令丢失无法找回；8 位以下拒绝 |

- 真正的密码学强度来自 **AES-256-GCM + PBKDF2**；随机配方、层变换、MX32、诱饵 `recipeHints` 属于增强与混淆层，**不替代**标准密码学，也不宣称"绝对无法破解"。
- 本工具不防护已失陷设备、键盘记录、恶意软件、内存抓取或屏幕录制；未经过正式第三方密码学审计，不建议单独用于人身安全或高价值资产等高危场景。
- **客户端代码无法做到绝对不可逆向**：发布构建通过混淆、CSP、SRI、沙箱和 R8 显著提高逆向与篡改门槛，但任何本地运行的 JS/应用逻辑最终都可能被有足够资源与时间的攻击者分析。不要把"源码保护"当作密码学安全边界。
- 单文件上限 128 MB；密文头会暴露版本、模式、盐 / Nonce 等元数据，密文长度会暴露原始大小；文件名与内容本身均被加密。

---

## 二、交付物

| 交付物 | 位置 | 说明 |
| --- | --- | --- |
| Android 安装包 | `dist/moying-encryption-Android.apk` | Android 10+，v2 自签名，R8 混淆与资源裁剪；保存到「下载/moying-encryption」 |
| Windows 桌面版 | `dist/moying-encryption-Windows-x64.zip` | 免安装，解压运行 `moying-encryption.exe`；Electron 沙箱 + 混淆 + 严格 CSP |
| 单文件网页版 | `dist/moying-encryption-web.html` | 双击离线可用；内联脚本混淆，哈希白名单 CSP；文件下载到浏览器下载目录 |
| 受保护静态网站 | `dist/web/` | 可直接部署 HTTPS 的网页版；混淆脚本 + 严格 CSP + 两份 SRI(sha384) |
| PWA 工程 | `mobile-app/www/`、`dist/web/` | 含 `manifest.webmanifest` 与 Service Worker，可「添加到主屏幕」 |
| 加密插件（MV3） | `dist/moying-encryption-encrypt-extension-Chrome.zip` | Chrome/Edge；支持无密码/密码双模式、多文件自动 ZIP、双主题 |
| 解密插件（MV3） | `dist/moying-encryption-decrypt-extension-Chrome.zip` | 自动识别无密码/密码密文，无密码直接还原 |
| 完整源码 | `dist/moying-encryption-source.zip` | 核心、测试、脚本、各端工程与文档（`node_modules` 不打包） |
| 校验和 | `dist/SHA256SUMS.txt` | 上述成品 SHA-256 清单 |
| 核心库 | `core/moying-encryption.js` | 仅依赖 WebCrypto（Node 18+ 可用 `crypto.webcrypto`） |

> Windows 成品未购买商业代码签名证书，首次运行可能出现 SmartScreen 提示；选择「更多信息 → 仍要运行」即可。Android APK 使用仓库内演示自签名证书，仅适合自用/演示。

---

## 三、怎么用

### 1. Android
1. 安装 `moying-encryption-Android.apk`（允许安装未知来源应用）。
2. 打开「末影·Encryption」，默认「无密码」；点击虚线框可多选文件，选多个时自动打包为 ZIP 再加密。
3. 想用密码：在「保护方式」点「密码保护」→ 输入至少 8 位口令（可点「生成强密码」）→「开始加密」→「保存文件」。
4. 解密：切到「解密文件」→ 选择 `.mxc`；无密码密文直接点「开始解密」，密码密文会展开口令框，输入后还原。
5. 顶部胶囊滑块可点击或左右拖动切换「末地紫（深色）/ 天依蓝（浅色）」，选择会本地记忆。

### 2. Windows 桌面版
1. 解压 `moying-encryption-Windows-x64.zip`，运行 `moying-encryption.exe`（不需要安装 Node/网络）。
2. 界面与步骤同 Android；保存时弹出系统保存对话框。
3. 已禁用 DevTools、F12/Ctrl+Shift+I 等快捷键、外部导航与网络外联；所有运算在本机完成。

源码运行（开发调试）：
```bash
cd desktop-app
npm install
MOYING_ENCRYPTION_DEV=1 npm start   # 仅开发时显式开启 DevTools
```

### 3. 网页版 / PWA
- **单文件离线版**：直接打开 `dist/moying-encryption-web.html`。脚本已混淆，CSP 只放行哈希匹配的内联脚本与样式。
- **部署版**：把 `dist/web/` 整个目录部署到任意 HTTPS 静态站点（Nginx / GitHub Pages / 对象存储均可），页面带严格 CSP 与 SRI；`mobile-app/www/` 与 Android assets 为同源构建。
- 多选文件会自动打包为 `moying-encryption-archive-YYYYMMDD-HHmmss.zip` 再加密；拖入文件夹可保留相对路径；单个压缩包则原样加密不拆包。
- 浏览器保存通过 Blob 下载进入浏览器下载目录。

### 4. 浏览器插件（Chrome / Edge）
1. 打开 `chrome://extensions/`（Edge 为 `edge://extensions/`），开启「开发者模式」。
2. 分别解压两个插件 zip 到独立文件夹，点「加载已解压的扩展程序」选择对应目录。
3. 加密插件：选一个或多个文件 → 选择「无密码 / 密码保护」→ 加密 → 保存；解密插件：选 `.mxc` → 自动识别 → 直接解密或输入口令 → 保存。
4. 插件弹窗同样支持末地紫（深色）/ 天依蓝（动态浅蓝浅色）点击或拖动切换，发布脚本已混淆并启用严格 CSP。

### 5. 命令行
```bash
# 无密码：不设置环境变量即可
node core/cli.js encrypt 输入文件.pdf
node core/cli.js decrypt 输入文件.pdf.mxc ./out

# 密码保护：通过环境变量提供口令（避免写入命令历史）
MOYING_ENCRYPTION_PASSWORD='你的口令' node core/cli.js encrypt 输入文件.pdf
MOYING_ENCRYPTION_PASSWORD='你的口令' node core/cli.js decrypt 输入文件.pdf.mxc ./out

node core/cli.js inspect 输入文件.pdf.mxc
node core/cli.js keygen 20
```

### 6. 作为库调用（Node 18+）
```js
const mc = require('./core/moying-encryption.js');

// 无密码模式
const a = await mc.encryptFile(new Uint8Array([1, 2, 3]), 'demo.bin', null, { mode: 'keyless' });
const ar = await mc.decryptFile(a.bytes);            // 不需要口令

// 密码模式
const b = await mc.encryptFile(new Uint8Array([1, 2, 3]), 'demo.bin', 'Correct-Horse-2026!');
const br = await mc.decryptFile(b.bytes, 'Correct-Horse-2026!');

// 多文件打包为标准 ZIP（UTF-8 文件名、CRC32）
const zip = await mc.createZip([{ name: '目录/a.txt', bytes: new Uint8Array([65]) }]);
```

---

## 四、加密格式 v2（`MXC2`）

### 1. 容器结构
```
+----------------+----------------+-----------------------------------+-------------------------------+
|  Magic "MXC2"  | uint32 头长度  | UTF-8 JSON 文件头（GCM AAD 认证） |  密文主体 + 16 字节 GCM Tag    |
|    4 字节      |    4 字节大端  |  ≤ 64 KB                          |  [uint16 名长][UTF-8 文件名][数据] 已加密 |
+----------------+----------------+-----------------------------------+-------------------------------+
```
文件头字段：`v: 2`、`mode: "password" | "keyless"`、`cipher: "AES-256-GCM"`、`salt`、`nonce`、`fileId`；可选 `recipeHints` 3 条诱饵。

- **密码模式**：`kdf: "PBKDF2-SHA256"`、`iter: 600000`。口令 + 16B 随机盐经 PBKDF2 得根密钥，HKDF-SHA256 分别派生配方、层材料与主密钥。
- **无密码模式**：`kdf: "HKDF-SHA256"`、`keyShards: [{i, d} × 4]`。每个文件生成独立 256 位主密钥，分成四片，每片用 `MixCipher/v2/keyguard|fileId|salt`（历史格式兼容命名空间）的 SHA-256 生成掩码后以自创 **MX32**（13 字符，字母表 `0123456789ABCDEFGHJKMNPQRSTVWXYZ`）编码；分片顺序混淆后存于头部，解密自动重组主密钥。

### 2. 随机配方与 7 种可逆层
密码模式下由配方种子从 7 种层中**无重复抽取 3~5 层**并随机排列：

| 层 | 作用 |
| --- | --- |
| `AES-CBC` | AES-256-CBC + PKCS#7 |
| `AES-CTR` | AES-256-CTR（64 位计数器） |
| `XORSTREAM` | 层密钥播种的 xorshift128 密钥流异或 |
| `BITROT` | 每字节按密钥决定的 1~7 位循环移位 |
| `REVERSE` | 整段字节反转 |
| `NIBBLESWAP` | 密钥流异或 + 半字节交换 |
| `CHAINXOR` | 链式异或扩散（后字节依赖前字节状态） |

配方顺序逐层变换后，统一由 **AES-256-GCM** 认证加密；头部作为 AAD 参与认证。任何密文或头部改动都会导致 Tag 校验失败。

### 3. v1 兼容
`MXC1`（PBKDF2 310,000 次，旧 5 种层中抽 2~4 层，仅密码模式）继续支持解密；v2 新生成文件均为 `MXC2`。

### 4. ZIP 归档
`mc.createZip(entries)` 生成标准 ZIP（UTF-8 文件名、CRC32、deflate-raw 压缩或 store 存储、路径规范化、最多 200 项），可被 Windows 资源管理器、macOS 归档实用工具、7-Zip、Python `zipfile` 等正常打开。

---

## 五、源码保护与发布构建

`node scripts/build.mjs` 从可读源码生成各端**受保护产物**（`web/moying-encryption.js` 为开发用混淆核心，`web/app.js` 保持源码可读）：

1. **JavaScript 混淆**：对核心库、界面脚本、插件脚本分别执行标识符重命名、字符串数组 RC4 加密与轮换、控制流平坦化、数字转表达式、字符串拆分、自防御（self-defending）与调试保护（debug protection），固定种子保证可复现构建。
2. **严格 CSP**：`default-src 'self'` / `script-src 'self'`（或单文件哈希白名单）、`style-src 'self'`、`object-src 'none'`、`base-uri 'none'`、`form-action 'none'`、`frame-src 'none'`；桌面端 `connect-src 'none'`，完全禁止网络外联。
3. **SRI 完整性**：`dist/web` 与 PWA 的外链脚本注入 `integrity="sha384-…"`，脚本被改动即拒绝执行；单文件网页版用 SHA-256 哈希白名单放行内联脚本和样式。
4. **Electron 加固**：`app.enableSandbox()`；渲染窗口 `sandbox: true`、`contextIsolation: true`、`nodeIntegration: false`、`webviewTag: false`、`devTools: false`（仅 `MOYING_ENCRYPTION_DEV=1` 且未打包时可开）；`will-navigate / will-redirect / setWindowOpenHandler` 封锁跳转与新窗口；`before-input-event` 屏蔽 F12、Ctrl+Shift+I/J/C/K、Ctrl+U/S/P；webRequest 仅允许 `file://`；权限仅允许 `clipboard-sanitized-write`；所有 IPC 保存接口校验 `senderFrame.url` 必须为本地 `src/index.html`；`asar` 打包。
5. **Android 加固**：Release 开启 `minifyEnabled true` + `shrinkResources true`（R8，规则见 `app/proguard-rules.pro`，保留 `@JavascriptInterface` 反射入口）；WebView 禁用调试、文件跨源访问、弹窗、地理位置、表单保存与混合内容；长按禁用；仅允许加载 `file:///android_asset/www/index.html`；JS Bridge 每次调用校验页面来源。
6. **产物不含源码映射**：混淆产物不生成 source map；源码仓库与发布产物分离。

> 再次强调：以上措施提高破解与篡改门槛，不等于不可逆向；密码模式的安全性最终取决于 AES-256-GCM / PBKDF2 与你的口令强度。

---

## 六、源码结构

```
moying-encryption/
├── core/moying-encryption.js          # 核心库 v2（双模式、7 层、MX32、ZIP、v1 兼容）
├── core/cli.js                # Node 命令行（可选密码）
├── web/                       # 共享界面源码（index.html / styles.css / app.js）
├── plugins/shared/            # 插件弹窗源码（popup.html/css/js）
├── mobile-app/www/            # PWA 构建产物（混淆 + CSP + SRI）
├── mobile-app/moying-encryption-web.html  # 单文件网页版构建产物
├── mobile-app/android/        # Android WebView 工程（含 R8 规则）
├── desktop-app/               # Electron 工程（main.js 加固、preload.js、src/ 产物）
├── plugins/{encrypt,decrypt}-extension/  # 插件构建产物
├── tests/moying-encryption.test.js  # 17 项 node:test 单元测试
├── tests/legacy-v1.json       # v1 兼容夹具
├── scripts/build.mjs          # 受保护构建与多端同步
├── scripts/restore-assets.mjs # 图标资源恢复
├── dist/                      # 最终成品、dist/web、校验和
├── SECURITY.md                # 威胁模型与安全说明
└── CHANGELOG.md
```

### 构建与测试
环境：Node.js 22+、JDK 17、Android SDK（platform 35、build-tools 35.0.0）。

```bash
npm install                      # 安装构建期依赖（javascript-obfuscator）
npm test                         # 17 项核心单元测试
npm run build                    # 混淆 + CSP/SRI 同步到各端并生成 dist/web 与单文件网页版

cd mobile-app/android
JAVA_HOME=/path/to/jdk17 ./gradlew assembleRelease --no-daemon
# 输出：app/build/outputs/apk/release/app-release.apk

cd desktop-app
npm install
npm run pack:win                 # 输出：release/moying-encryption-win32-x64/
```

`local.properties`、`keystore.properties`、签名密钥与 `node_modules` 不应提交到版本库。

---

## 七、已完成的验证（v2.0.0）

- **核心单元测试**：`node --test tests/moying-encryption.test.js` 17 项通过（空文件到 100 KB、中文文件名、无密码往返、密码往返、错误口令、密文/头部/标签篡改、zlib/未压缩 ZIP 往返、压缩包双模式往返、v1 兼容、MX32 编解码、诱饵隔离、配方分布等）。
- **受保护网页版端到端（11 项全通过）**：CSP + 双脚本 SRI + 混淆核心加载；双主题点击切换、拖动实时预览与释放持久化、方向键切换、localStorage 记忆；无密码加密 → 下载 → 自动识别 → 无密码解密逐字节一致；密码加密 → 错口令拒绝 → 正确口令还原；多文件自动 ZIP → 解密后 Python `zipfile` 校验 CRC、中文名与内容；单个压缩包原样加密往返 SHA-256 一致；全程无 console/page 错误。
- **插件端到端（7 项全通过）**：加密/解密两个混淆插件页，无密码与密码双模式往返、错口令拒绝、多文件自动 ZIP；弹窗主题滑块拖拽与持久化单独验证通过；CSP 下无错误。
- **单文件网页版 / PWA / Android 资产**：file:// 哈希白名单 CSP 放行内联脚本与样式并可下载；PWA 静态托管 SRI + manifest + Service Worker(active)；Android assets file:// 加载正常。
- **Electron 加固冒烟**：真实 Electron 窗口内混淆核心往返成功；`window.require/process` 不可见；内联脚本注入被 CSP 拦截；外部导航被阻止；DevTools 未打开；无意外页面错误。
- **Android Release**：Gradle `assembleRelease`（JDK 17）成功，APK 通过 `apksigner verify`，体积约 304 KB；R8 映射确认 `MainActivity$Bridge` 反射入口被保留。
- **Windows 成品**：`electron-packager` 打包成功，`resources/app.asar` 内为混淆后的 `src/`。

---

## License
MIT