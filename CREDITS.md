# 借物表 · Credits & Acknowledgements

> 本文档列明 **末影·Encryption（moying-encryption）** 直接或间接使用的第三方软件、标准、工具与素材。  
> 本项目**没有打包或引入任何第三方密码学库**：核心密钥派生与加密全部调用运行环境内置的 Web Crypto API。除另有说明外，列出的第三方组件均不被本仓库再分发，而是由包管理器、构建工具链或用户系统按各自许可证提供。

## 一、运行时与核心组件

| 借物 | 版本 / 来源 | 用途 | 授权 / 说明 |
| --- | --- | --- | --- |
| Web Crypto API（`crypto.subtle`） | W3C Web Cryptography API / 各端原生实现 | PBKDF2-HMAC-SHA256、HKDF-SHA256、AES-256-GCM、AES-256-CBC、AES-256-CTR 与安全随机数 | W3C 标准，浏览器 / WebView / Electron / Node.js 原生 API，不随仓库分发代码 |
| PBKDF2 | NIST SP 800-132 / RFC 8018 | 口令拉伸（v2 600,000 次；兼容 v1 310,000 次） | 公开密码学标准，未复制第三方实现 |
| HKDF | RFC 5869 | 从根密钥材料派生配方种子、层密钥、IV 与主密钥 | 公开密码学标准，未复制第三方实现 |
| AES-256-GCM | NIST SP 800-38D | 最终认证加密（128 位标签、AAD 认证文件头） | 公开密码学标准，未复制第三方实现 |

## 二、各端运行时与打包工具

| 借物 | 版本 | 用途 | 授权 |
| --- | --- | --- | --- |
| Electron | 45.7.0 | Windows 桌面端运行时 | MIT |
| Chromium（内置于 Electron） | 随 Electron 分发 | 桌面端渲染引擎与 WebCrypto 实现 | BSD-3-Clause 等开源许可（以 Electron 分发包内 `LICENSES.chromium.html` 为准） |
| Node.js（内置于 Electron） | 随 Electron 分发 | 桌面端主进程 / preload 运行时 | MIT |
| @electron/packager | 20.3.1 | 在开发期打包 Windows 便携版 | BSD-2-Clause |
| Node.js | 18+（开发与验证使用 22） | 命令行工具、构建脚本、单元测试运行时 | MIT |
| Android SDK | Platform 35 / Build-Tools 35.0.0 | Android 应用编译与签名验证 | Apache-2.0 及 Android SDK 条款 |
| Android Gradle Plugin（AGP） | 8.7.3 | Android 构建插件 | Apache-2.0 |
| Gradle | 8.10.2（含 Gradle Wrapper） | Android 构建系统；`gradle-wrapper.jar` 按原样随 Wrapper 文件分发 | Apache-2.0 |
| OpenJDK | 17 | Android 构建 JDK | GPL-2.0 with Classpath Exception |
| Chrome / Edge（MV3） | 用户浏览器 | 两个浏览器扩展的宿主环境 | Google / Microsoft 浏览器许可；扩展本身不额外申请权限 |
| Android WebView | Android 10+ 系统组件 | Android 端界面渲染与 WebCrypto 实现 | Android 开源项目许可 |

## 三、开发、测试与素材工具（不进入运行时）

| 借物 | 版本 | 用途 | 授权 / 备注 |
| --- | --- | --- | --- |
| Playwright-core | 1.66.0 | 无头浏览器端到端与跨端互通测试（开发期） | Apache-2.0 |
| Chromium（测试用无头浏览器） | Playwright 配套版本 | 网页 / PWA / 单文件 / 插件端到端验收 | BSD-3-Clause 等开源许可 |
| Python | 3.12 | 打包脚本 `scripts/package.py` 与开发期辅助脚本 | PSF License |
| Pillow（PIL） | 10.4.0 | 开发期生成并缩放应用图标 PNG | HPND License |
| Xvfb | 系统提供 | 无头环境下运行真实 Electron 窗口测试 | MIT 等开源许可 |
| zip / unzip | 系统提供 | 成品压缩包整理 | Info-ZIP License |

## 四、视觉、字体与设计参考

| 借物 | 来源 | 用途 | 说明 |
| --- | --- | --- | --- |
| 应用图标与全部界面图形 | 本项目原创绘制 | 应用 Logo、SVG 图标、PNG 多尺寸图标、Android 启动图标 | 原创素材，随项目以 MIT 许可授权；PNG 与 Gradle Wrapper 的 Base64 备份见 `scripts/assets-base64.json` |
| 内联 SVG 噪点纹理 | 本项目使用 SVG `feTurbulence` 滤镜自行生成 | 毛玻璃背景颗粒质感 | 不依赖外部图片或 CDN |
| 系统字体栈 | 各操作系统自带字体 | 界面排版（SF Pro / Segoe UI / 苹方 / 微软雅黑 / Noto Sans SC 等回退栈） | 不打包、不分发任何字体文件 |
| beautify-ui（Emil Kowalski 设计工程哲学） | 设计原则参考 | 缓动曲线、动效时长、按压反馈、`prefers-reduced-motion` 与界面打磨 | 仅参考设计理念与公开的 CSS 缓动曲线取值，未复制或分发其源代码 |

## 五、标准与文档参考

- W3C **Web Cryptography API**：https://www.w3.org/TR/WebCryptoAPI/
- NIST **SP 800-132**（基于口令的密钥派生建议）：https://csrc.nist.gov/pubs/sp/800/132/final
- NIST **SP 800-38D**（GCM 分组密码工作模式）：https://csrc.nist.gov/pubs/sp/800/38/d/final
- **RFC 5869**（HKDF）：https://www.rfc-editor.org/rfc/rfc5869
- **RFC 8018**（PKCS #5 / PBKDF2）：https://www.rfc-editor.org/rfc/rfc8018
- Electron 许可证：https://github.com/electron/electron/blob/main/LICENSE
- @electron/packager 许可证：https://github.com/electron/packager/blob/main/LICENSE
- Gradle 许可证：https://gradle.org/license/
- Android Gradle Plugin 许可证：https://developer.android.com/studio/terms

## 六、开发协作

| 角色 | 说明 |
| --- | --- |
| 作者 / 维护者 | Binbir2 |
| AI 开发助手 | 豆包 AI（参与代码编写、测试脚本、文档与毛玻璃界面打磨） |

## 七、第三方许可原文获取

- JavaScript 依赖（Electron、@electron/packager、Playwright 等）的完整许可原文，可在对应目录执行 `npm install` 后于 `node_modules/<包名>/LICENSE*` 查看。
- Electron 安装包内附 `LICENSE` 与 `LICENSES.chromium.html`，包含 Chromium 等全部内嵌组件的许可声明。
- 若你发现本项目遗漏了应署名的借物，请提交 Issue 或 Pull Request，我们会尽快补充致谢。