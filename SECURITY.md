# 安全说明 · 末影·Encryption（moying-encryption）v2

## 1. 支持版本

| 版本 | 状态 | 说明 |
| --- | --- | --- |
| 2.x | 支持 | 当前版本，支持 `MXC2`（keyless / password）并兼容解密 `MXC1` |
| 1.x | 仅兼容解密 | 旧版 `MXC1` 密文继续可解密；不再生成 v1 密文 |

## 2. 设计概览

### 密码保护模式（用于真正需要保密的文件）
- KDF：`PBKDF2-HMAC-SHA256`，随机 16B 盐，**600,000 次**迭代 → 256 位根密钥。
- 密钥派生：`HKDF-SHA256` 使用独立标签派生配方种子、每层独立密钥/IV 与 AES-256-GCM 主密钥。
- 随机配方：从 `AES-CBC / AES-CTR / XORSTREAM / BITROT / REVERSE / NIBBLESWAP / CHAINXOR` 中无重复随机抽取 **3~5 层**并随机排列。
- 认证加密：所有层变换后统一以 **AES-256-GCM** 加密；整个文件头（含盐、模式、Nonce、配方线索）作为 AAD 参与认证。
- 口令长度下限 8 位；错误口令或任何字节篡改统一返回失败，不泄露具体原因。

### 无密码模式（即开即解，非端到端秘密）
- 每个文件生成独立 256 位随机主密钥。
- 主密钥拆成 4 个 64 位分片；每个分片与 `SHA-256("MixCipher/v2/keyguard|" + fileId + "|" + salt)`（v2 格式的历史兼容命名空间，保持原值以便旧密文可解密）生成掩码后，编码为自创 **MX32**（13 字符，32 字符字母表）并打乱分片顺序写入文件头 `keyShards`。
- 解密端读取头部后自动重组主密钥、还原配方并解密；不需要任何用户输入。
- **安全边界**：因为密钥分片必须随密文保存，无密码模式只提供 **防随手查看 / 防云盘预览 / 误发保护**，不能防御拿到文件并针对格式逆向的人。高敏感文件请使用密码保护模式。

### 诱饵线索
`recipeHints` 是 3 条随机生成、与真实配方无关的假配方，仅增加随手分析成本；不参与任何密钥派生或加解密，不是安全边界。

## 3. 发布构建的源码防护

| 端 | 措施 |
| --- | --- |
| Web / PWA / `dist/web` | 核心与界面脚本经 javascript-obfuscator 混淆（标识符重命名、字符串数组 RC4、控制流平坦化、自防御、调试保护，无 source map）；严格 CSP（`script-src 'self'`、`object-src 'none'`、`base-uri 'none'` 等）；外链脚本 `integrity="sha384-…"` SRI |
| 单文件网页版 | 同样混淆；CSP 为 `default-src 'none'`，仅用 SHA-256 哈希白名单放行内联脚本与样式；无任何外部连接能力 |
| 浏览器插件 | 核心与弹窗脚本混淆；严格 CSP（`connect-src 'none'`）；最小权限（无网络/主机权限） |
| Windows 桌面（Electron） | `app.enableSandbox()`、渲染进程 `sandbox: true`、`contextIsolation: true`、`nodeIntegration: false`、`webviewTag: false`、默认 `devTools: false`；屏蔽 F12 / Ctrl+Shift+I·J·C·K / Ctrl+U·S·P；阻止新窗口、导航、重定向；`webRequest` 仅放行 `file://`；权限仅放行剪贴板写入；IPC 接口校验 `senderFrame.url` 必须为本地 `src/index.html`；`asar` 打包 |
| Android | Release 开启 R8 `minifyEnabled` + `shrinkResources`；`proguard-rules.pro` 保留 `@JavascriptInterface` 反射入口；WebView 禁用调试、弹窗、地理位置、混合内容、跨源文件访问、表单保存；禁用长按；仅允许加载 `file:///android_asset/www/index.html`；JS Bridge 每次调用校验当前页面来源 |

**诚实声明**：任何在用户设备上运行的客户端代码都可以被有足够资源与时间的攻击者分析、调试或修改；混淆与加固只能提高门槛，不能作为不可逆或密码学边界。核心机密性仍依赖 AES-256-GCM、PBKDF2 与口令强度。

## 4. 已知局限

- 未做内存清零、抗侧信道、抗电源/缓存攻击加固；不防御已失陷设备、键盘记录、恶意软件、屏幕录制。
- 密文头包含版本、模式、盐、Nonce、fileId、KDF 参数与可选诱饵，均可被读取；密文长度暴露原始大致大小。
- 单文件上限 128 MB，由浏览器 / WebView 内存决定；ZIP 打包一次最多 200 项。
- 未经过正式第三方密码学审计，不建议单独用于人身安全或高价值资产等高危场景。
- 插件通过浏览器下载 API 保存结果，桌面端保存框路径由用户选择；工具不会主动上传任何数据。

## 5. 漏洞反馈

如发现可复现的安全问题，请优先通过仓库私有渠道联系维护者，不要在公开 Issue 中直接贴出可利用细节或真实敏感文件。请在报告中说明版本、平台、复现步骤与影响范围。