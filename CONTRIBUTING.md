# 参与共建「识局」（Contributing Guide）

诈骗套路不断翻新，防诈从来不是少数人的独行。我们非常欢迎社区伙伴一起把「识局」做得更全、更好！

你可以通过 **Fork → 新建分支 → 提交 Pull Request** 的标准流程参与以下任一方向的共建：

---

## 一、最受欢迎的 4 类贡献方向

1. **新增反诈情境剧本（`cases/<case-id>/case.json`）**
   - 结合真实公开反诈案例改编，尽量避免一眼假，也欢迎设计**不含诈骗、只需核实并办好正事的“正常对照案例”**，帮助用户摆脱“逢事必拒”的机械心态。
   - 完整剧本结构、评分规则与接入说明见 [案例开发指南.md](案例开发指南.md)。
   - 提交前务必运行校验脚本确认路径无死胡同、计分与字段合法：
     ```bash
     python validate_cases.py
     ```

2. **扩充与纠错 260 家官方渠道白名单（`src/toolbox/channelBook.ts`）**
   - 补充正规银行、保险、电商、快递、航司、运营商、高校或政务官方客服热线与官方主域名；
   - 或纠错已变更的官方热线/域名。**请务必附带官方公开网页或公告出处链接**，确保白名单零误导。

3. **新增或优化反诈工具箱能力（`src/toolbox/` & `backend/`）**
   - 原则要求：**本机离线优先、敏感数据前置脱敏、不强制依赖云端付费 API**；
   - 如涉及文件/链接解析，必须遵循“只读、不落盘、不执行、防 SSRF / 防压缩包炸弹”的安全隔离规范。

4. **文档、样例与无障碍体验改进**
   - 补充跨平台（macOS / Linux）安装说明、无害教学演示样例、字号与响应式优化。

---

## 二、本地开发与提交前检查

```bash
# 1. Fork 并克隆你自己的仓库
git clone https://github.com/<你的用户名>/shiju.git
cd shiju

# 2. 创建功能分支（不要直接在 main 上堆改动）
git checkout -b feat/your-feature-name

# 3. 安装依赖（Python 3.11+ & Node 20/24+）
python -m venv .venv
# Windows: .\.venv\Scripts\activate   |   macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
npm ci

# 4. 提交前必跑 3 项本地校验（与 GitHub Actions CI 完全一致）
npm run build
python validate_cases.py
pytest -q
```

---

## 三、提交规范与安全底线

- **严禁提交任何真实密钥或隐私数据**：不要把 `.env`、个人 API Key、真实个人身份证/银行卡/聊天截图或 `data/shiju.sqlite3` 提交进仓库。
- **严禁上传真实恶意病毒样本**：演示用压缩包/脚本样例必须使用 100% 惰性无害文本（例如用注释行模拟命令特征、使用 `.invalid` 保留域名）。
- Commit Message 推荐遵循 Conventional Commits（如 `feat:`、`fix:`、`docs:`、`case:`、`data:`），PR 描述请说明改动目的与验证方式。
