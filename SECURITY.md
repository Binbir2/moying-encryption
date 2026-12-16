# 安全策略 · Security Policy

## 支持版本

| 版本 | 状态 |
| --- | --- |
| 1.0.x | 接收安全报告 |

## 报告漏洞

请不要在公开 Issue 中披露可直接利用的漏洞细节、真实密文或口令。优先使用 GitHub 仓库的 **Security → Report a vulnerability** 私密渠道提交，内容建议包含：

- 受影响的版本、平台与文件（如 `core/mixcipher.js`）；
- 复现步骤或最小概念验证；
- 影响评估与可能的修复方向。

收到报告后会尽快确认并回复；修复发布后会在 `CHANGELOG.md` 中致谢（如你希望署名）。

## 设计中的安全边界

**末影·Encryption（MixCipher 秘方锁）** 使用 PBKDF2-HMAC-SHA256（310,000 次迭代）+ HKDF-SHA256 + AES-256-GCM 认证加密，文件头作为 AAD 参与认证；可选的 `recipeHints` 是诱饵，不参与真实密钥派生。

以下内容**不在**安全承诺范围内：

- 已失陷设备上的键盘记录、恶意软件、屏幕录制、内存抓取或运行时注入；
- 口令被弱选、复用、泄露或遭受社会工程攻击；
- 功耗 / 缓存等侧信道攻击与量子计算威胁；
- 文件长度等元数据泄露；
- 未经正式第三方密码学审计的高危场景（如人身安全、高价值资产托管）。

## 仓库密钥规范

仓库不包含、也不应包含任何真实签名密钥、keystore、口令或令牌。`mobile-app/android/keystore.properties`、`*.keystore`、`*.jks` 与 `local.properties` 已被 `.gitignore` 忽略。如误提交，请立即撤销并更换密钥。