<div align="center">

# 识局（SHIJU）

**先停一下，再看清一点 —— 沉浸式反诈情境演练 × 本机离线优先反诈工具箱**

[![License: MIT](https://img.shields.io/badge/License-MIT-0071e3.svg)](LICENSE)
[![Vue 3](https://img.shields.io/badge/Frontend-Vue%203%20%2B%20TypeScript%20%2B%20Three.js-42b883.svg)](#技术栈与目录结构)
[![FastAPI](https://img.shields.io/badge/Backend-FastAPI%20%2B%20Python%203.11%2B-009688.svg)](#技术栈与目录结构)
[![Privacy](https://img.shields.io/badge/Privacy-本机离线优先%20%C2%B7%20隐私前置脱敏-15622c.svg)](#核心架构设计原则)

</div>

> 真实世界里的骗局千变万化，防诈从来不是少数人的独行。
> 「识局」面向公众防诈教育与个人日常辅助核查开源，包含 **「情境演练」**（在安全模拟中亲历骗局与正常日常）和 **「反诈工具箱」**（6 大全生命周期核验与应急工具）两大独立空间。

---

## 界面预览

| 情境演练大厅（温润象牙白空间） | 反诈工具箱大厅（清冽冰瓷蓝空间） |
| :---: | :---: |
| ![情境演练首页](docs/screenshots/01-home-stories.png) | ![反诈工具箱大厅](docs/screenshots/02-toolbox-hub.png) |

| 工具技术架构介绍卡（一键弹窗查看） | 陌生内容安全预检（3 层嵌套 ZIP 内存深扫） |
| :---: | :---: |
| ![工具架构介绍卡](docs/screenshots/03-tool-intro-card.png) | ![陌生文件安全深扫](docs/screenshots/04-safety-nested-zip.png) |

---

## 核心功能一览

### 一、情境演练（4 段沉浸式经历：含真实骗局与正常日常对照）
不搞说教式选择题，而是让你以当事人身份走完整件事——**里面既有暗藏骗局的经历，也有不涉及诈骗、只需独立核实并办好正事的正常日常**，避免养成“逢事必拒”的机械心态：

| 序号 | 剧本名称 | 交互形式 | 核心训练目标 |
| :---: | :--- | :--- | :--- |
| 01 | **五点，楼下见** | 线下二手面交对话 | 识别“朋友代取 + 假转账截图”交割陷阱 |
| 02 | **钥匙已经拿到了** | **第一人称 3D 看房**（Three.js） | 在真实走动、看合同与物业独立核查中识破假房东租房骗局 |
| 03 | **下周一来报到** | 报到桌面与纸面材料核对 | 拆解“招转培 / 实训分期贷”话术与合同暗坑 |
| 04 | **一年前的那笔订单** | 手机短信对话（正常对照案例） | 练习通过独立官方途径核实旧订单退差价，区分正常售后与骗局 |

### 二、反诈工具箱（6 大独立全宽核验与应急工作区）

| 序号 | 工具名称 | 运行方式 | 核心能力 |
| :---: | :--- | :--- | :--- |
| **01** | **材料真实性核查** | 纯本机离线 | 查图片 / 视频 / PDF 元数据与国标 AIGC 标识、**ELA 重压缩误差图**、**纯色背景噪点热区**、PDF 修订留痕，并集成**本机双 ONNX 视觉模型（ViT-Distilled 40% + DeepFake-v2 60%）**识别无元数据 AI 图与动态视频 |
| **02** | **官方渠道核验** | 本机离线 + 可选 AI | 内置 **260 家**银行/保险/电商/快递/航司/运营商/政务官方档案，一键整段提取短信，四维交叉核验**号码规则、主域名、高危远控软件、银行卡 BIN 码发卡行**；小众未收录机构支持脱敏后按需 AI 补充研判 |
| **03** | **陌生内容安全预检** | 内存隔离 + 可选微步 | **二维码**多码离屏解码；**网址**本机高仿比对 + 后端防 SSRF **一次性无头浏览器实景快照** + 微步域名失陷/IP 信誉；**陌生文件**魔数拆伪装、Word/PDF 去活化、**最多 3 层 / 累计 16MB / 100 倍压缩比熔断的 ZIP 内存深扫**与安全只读阅读、SHA-256 查微步多引擎病毒库 |
| **04** | **截图隐私处理** | 纯本机离线 | 本机 **RapidOCR** 文本定位 + 多二维码循环识别，自动打码手机号、身份证、银行卡、地址与收款码且**不误遮金额与时间**，支持一键将脱敏图送入 05 号工具 |
| **05** | **消息疑点检查** | 隐私前置 + AI 识图 | 文字模式默认本机自动脱敏；支持一次上传 **1～5 张连续聊天截图**自动拼接上下文，拆解连环诈骗套路并一键联动 02 / 03 工具复核线索 |
| **06** | **受骗应急与材料整理** | 纯本机离线 | 黄金 30 分钟分级止损清单、银行与 `110 / 96110` 速查、零打字动态生成 30 秒报警/挂失口述稿、6 步证据向导拖拽贴图，一键导出带图文 `报案材料总览.html` 与 `SHA-256` 防篡改指纹的 ZIP 报案包 |

---

## 核心架构设计原则

1. **本机离线优先**：所有情境演练、官方渠道库核验、截图 OCR 打码、文件内存拆包、材料 ELA / ONNX 鉴伪、报案包生成均在本机完成，**零 API Key 即可直接使用绝大部分核心功能**。
2. **隐私数据前置脱敏**：需调用外部大模型时，先在本机剥离或打码手机号、身份证、银行卡与验证码，不让敏感隐私明文上云。
3. **只看内容、不让运行（应用层隔离）**：陌生网页降维成一次性无头环境拍回的静态快照，陌生文件在纯内存降维成纯文本或像素点，并带防压缩包炸弹四重熔断。
4. **云端能力按需兜底、用户自配个人 Key**：本仓库**不内置任何开发者的 API Key**；需要 AI 深度拆解或微步权威查毒时，按下方教程免费领取并配置自己的个人 Key 即可。

---

## 3 分钟快速启动

### 环境要求
- **Python 3.11 或 3.12**（推荐 `3.11` / `3.12`，兼容 RapidOCR 离线打码；`3.13+` 将自动跳过 RapidOCR 仅保留手动打码）
- **Node.js 20 / 22 / 24**（含 `npm`）
- **Chrome 或 Microsoft Edge**（用于「陌生内容安全预检」的网页隔离实景快照，自动探测系统已装浏览器）

### Windows 一键安装与启动

```powershell
git clone https://github.com/BEARSXXX/shiju.git
cd shiju
powershell -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1
.\启动.cmd
```

### macOS / Linux 启动

```bash
git clone https://github.com/BEARSXXX/shiju.git
cd shiju

# 1. 创建 Python 虚拟环境并安装后端依赖
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# 2. 构建前端
npm ci --ignore-scripts
npm run build

# 3. 启动本地服务（默认监听 http://127.0.0.1:18765/）
python run.py --open-browser
```

> **提示**：国内网络下载 Python 依赖较慢时，可追加清华源：
> `pip install -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple`

---

## 可选增强配置（全部可免费自配，无需使用开发者 Key）

**不配置以下任意一项，识局的 4 大情境演练与所有离线核验能力照常可用。** 如需体验完整云端与本机 ONNX 视觉鉴伪能力，按需配置：

### 1. 复制环境变量模板 `.env`
在项目根目录将 `.env.example` 复制为 `.env`（`.env` 已被 `.gitignore` 严格忽略，**绝不会被提交到 Git**）：

```bash
# Windows PowerShell
Copy-Item .env.example .env

# macOS / Linux
cp .env.example .env
```

然后在 `.env` 中填入你自己免费申请的个人 Key（也可直接配置为系统环境变量）：

```env
SHIJU_VISION_API_KEY=你的智谱_API_Key
SHIJU_THREATBOOK_API_KEY=你的微步在线_API_Key
```

### 2. 如何免费申请智谱 BigModel API Key（用于 AI 识图与话术拆解）
1. 访问智谱开放平台：[https://open.bigmodel.cn/](https://open.bigmodel.cn/) 并注册/登录账号；
2. 进入控制台右上角 **「API 密钥」** → 点击 **「添加新的 API Key」** 复制密钥；
3. 将密钥填入 `.env` 的 `SHIJU_VISION_API_KEY=` 中；
4. 本项目 [config.toml](config.toml) 默认已配置为智谱免费多模态模型 `glm-4v-flash`（`https://open.bigmodel.cn/api/paas/v4`）。如果你更习惯使用其他兼容 OpenAI 协议的视觉大模型（如 DeepSeek、通义千问、硅基流动等），直接修改 [config.toml](config.toml) 的 `[vision]` 节点即可。

### 3. 如何免费申请微步在线 API Key（用于多引擎查毒、云沙箱与域名失陷）
1. 访问微步在线 X 威胁情报社区：[https://x.threatbook.com/](https://x.threatbook.com/) 并注册/登录个人账号；
2. 进入 **「个人中心」→「API Key」** 页面，复制你的个人免费 Key（个人账号享有免费的每日文件查毒 / 云沙箱及每月域名失陷 / IP 信誉额度，且「识局」已内置按需手动触发 + 本机缓存省额机制，重复查询零消耗）；
3. 将密钥填入 `.env` 的 `SHIJU_THREATBOOK_API_KEY=` 中，重启服务即可看到「已接入微步免费 API」。

### 4. 下载本机离线 ONNX 视觉鉴伪模型（用于 01 工具识别无元数据 AI 图/视频）
两个 ONNX 模型合计约 139 MB，托管于本仓库的 **GitHub Releases**，不占用 Git 代码库体积。运行一键下载与 SHA-256 校验脚本：

```bash
python tools/download_models.py
# 如国内访问 GitHub Releases 较慢，可指定加速镜像前缀：
# python tools/download_models.py --mirror https://gh-proxy.com/
```

下载完成后模型会自动存入 `data/models/`（已被 `.gitignore` 忽略），重启服务即生效。未下载时，01 号工具的元数据、ELA、噪点热区与 PDF 鉴伪依然完全可用。

---

## 技术栈与目录结构

```text
shiju/
├── backend/              # FastAPI 后端：剧本引擎、安全隔离预览、微步情报、AI 鉴伪、多图拼接
├── cases/                # 4 套沉浸式情境剧本（JSON 驱动，支持社区扩展）
├── src/                  # Vue 3 + TypeScript + Vite 前端（含 Three.js 3D 场景与 6 大反诈工具）
├── tools/                # 实用脚手架（含 ONNX 模型一键下载校验脚本 download_models.py）
├── tests/                # 159 项后端自动化测试（pytest）
├── docs/                 # 场景设计文档、素材来源记录与展示截图
├── config.toml           # 服务端端口与大模型接口配置（不含任何密钥）
├── .env.example          # 个人 API 密钥环境变量配置模板
├── validate_cases.py     # 剧本路径、得分与数据完整性校验工具
└── run.py                # 启动入口（自动加载 .env 与环境变量）
```

---

## 参与开源共建

我们非常欢迎你通过 **Issue** 或 **Pull Request** 参与共建：
- **投稿新骗局情境剧本**（或“正常日常”对照剧本）：见 [案例开发指南.md](案例开发指南.md) 与 [CONTRIBUTING.md](CONTRIBUTING.md)
- **补充或纠错 260 家官方渠道库**：欢迎提交「官方渠道白名单补充 / 纠错」Issue 或直接修改 `src/toolbox/channelBook.ts`
- **新增或改进反诈工具**：遵循离线优先、隐私前置脱敏与只读隔离原则

---

## 安全边界与免责声明

1. **仅限本机部署使用**：本工具默认绑定 `127.0.0.1:18765`，请勿直接暴露在公网上运行，避免「网页隔离快照」等接口被滥用或消耗个人配额（详见 [SECURITY.md](SECURITY.md)）。
2. **辅助核查定位**：本工具面向防诈教育与个人日常辅助核查，**不构成法律意见，亦不能替代专业杀毒软件或公安机关的正式立案鉴定**。涉及大额资金或已发生财产损失，请立即拨打 **110** 或全国反诈专线 **96110**。
3. **开源协议与致谢**：本项目基于 [MIT License](LICENSE) 开源；第三方 3D 素材、开源模型与依赖许可声明详见 [NOTICE.md](NOTICE.md)。
