# 识局

第 16 组「反诈宣传队」的软件结构设计课程项目。研究主题为「面向反诈情境演练的交互式训练系统」。

## 启动与体验

组员首次使用可在 GitHub 仓库选择 **Code → HTTPS**，复制地址并运行 `git clone <复制的地址>`。在克隆得到的项目根目录打开 PowerShell。Windows 需要先装好 Python 3.11 或更高版本，以及 Node.js 24（含 npm），并能在终端运行 `python --version` 和 `node --version`。

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1
.\启动.cmd
```

在浏览器打开 **http://127.0.0.1:18765**。之后再次启动只需双击 **启动.cmd**。每位成员在自己电脑上启动服务并保留服务窗口。

## 多人协作

组长维护公共框架和示范案例。每位成员选定一个案例，用自己的案例编号命名目录和分支。下面以 `my-case` 为示例，请换成实际编号。

```powershell
git switch main
git pull --ff-only
git switch -c case/my-case
Copy-Item -Recurse cases/service-call cases/my-case
```

修改 `cases/my-case/case.json` 中的 `id`、标题、来源、人物、节点、材料和复盘规则。具体字段见[案例开发指南](案例开发指南.md)。完成后从项目根目录运行：

```powershell
.\.venv\Scripts\python.exe validate_cases.py
.\.venv\Scripts\python.exe -m pytest -q
git add -- cases/my-case
git diff --cached --stat
git commit -m "添加 my-case 案例"
git push -u origin case/my-case
```

在 GitHub 选择 **Compare & pull request**，目标分支选 `main`。在说明里附上来源、测试结果和组长可以照着体验的一条路线。组长审核合并后，其他人可回到 `main` 并执行 `git pull --ff-only` 获取新案例。更改案例配置后重启后端，并从首页开始新体验。

示范案例为 **《取消之后》v2.5.0**。从首页「进入这个下午」开始新体验。接听后可看完字幕、结束通话，再自行打开短信。历史会话使用创建时的剧本。

另一条查证路线从短信里的「打开自己的账单」开始。返回短信后，可以向客服索要订单号，随后追问收费依据或结束联系。工具查看和实际作出的选择分别记录在复盘里。

可在课堂上演示一次手动追问。进入客服聊天，选择「我先看看自己的账户」，在打开的「我的服务」里点「账户保障」查看记录。回到聊天，输入「为什么我的账户里显示免费？」，再问「有书面依据吗？」。最后选择「等确认清楚再处理」，在复盘里查看自己输入的两句话，或从其中一次追问重新选择。

进入后可接听或拒接来电，通过底部横条回到模拟手机桌面。消息、澄云生活、备忘录均可打开。澄云生活中的「我的」可进入服务与账单；帮助中心可查询说明并联系模拟应用内客服。所有电话、消息和权限决定都只发生在本地演练中。

这版有 32 个剧情节点、3 种结局。通常的继续处理路线有 14 次关键动作，另有追问身份、核对矛盾、索要依据、拒绝授权等分支。建议预留 8–12 分钟阅读与探索，这是体验安排，不是已测得的完成时长；提前退出或查明后可以更快结束。

已登记后选择重新核对，可以回看原回执、独立查证或结束联系。复盘在成败标题下列出这条路径的实际后果，并附江门、开平、广州三份警方通报。2.2.0、2.3.0、2.4.0 的已完成记录也可显示这些补充，对话、事件、判定及原始改编来源继续取自会话快照。

## 当前实现与边界

- 独立的故事入口、全屏手机情境、事后复盘；深色场景和浅色记录区使用不同视觉样式。
- 电话字幕、短信、聊天、转接名片、意向登记、处理回执、权限确认与应用内查证页面。
- 消息逐条出现，操作推动后续；不使用倒计时强制体验者继续。
- 复盘引用实际动作事件；返回节点创建另一条会话，原经历保留。
- 默认在本地运行。可用自己的话询问身份、收费依据和权限范围。剧本列出了各阶段支持的表达，输入命中时沿对应分支继续，未命中时使用当前节点的预设回复。可选模型适配器只处理回复措辞，尚未做真实模型验证。
- 来电使用文字字幕，没有真人配音。案例工作台可查看接入信息和下载示范配置，尚无可视化剧本编辑器。
- 手机外壳及澄云应用是这一类客服场景的表现层。换成完全不同题材时，除了配置剧情，还可能需要增加相应应用界面。

## 技术结构

前端 Vue 3 + TypeScript；后端 Python + FastAPI；数据保存到 SQLite。配置见 `config.toml`，个案见 `cases/service-call/case.json`。

```text
src/HomeScreen.vue       故事入口
src/ImmersiveScene.vue   模拟手机、应用导航及消息呈现
src/App.vue              会话、历史、复盘和案例工作台
src/redesign.css         首页与复盘视觉
src/immersion.css        手机情境及响应式布局
backend/cases.py         案例读取和结构校验
backend/engine.py        可执行动作、证据标记、剧情推进和复盘
backend/repository.py    会话版本、SQLite 事务、重复请求保护、分支回放
backend/dialogue.py      预设回复与可选模型适配
tests/test_app.py        剧情与数据行为测试
```

新电脑需要 Python 3.11+ 与匹配 Vite 要求的 Node.js；本机使用 Python 3.14 和 Node 24。安装后执行 `setup.ps1`，再执行 `启动.cmd`。`runtime.local.json` 是当前电脑的运行时路径配置，换电脑需调整或移除，不能照搬其中的个人路径。不要复制 `.venv` 或 `node_modules` 代替安装。

开发时后端运行 `run.py`，前端运行 `npm run dev`。Vite 将 `/api` 转发给本地 18765 端口。改端口时同步修改 `config.toml` 和 `vite.config.ts`。

## 数据与验证

会话及其剧本快照存于 `data/shiju.sqlite3`；浏览器 localStorage 仅保留当前浏览器的历史入口。当前没有账号登录和跨设备历史同步，适合本机课堂原型。

2026-11-11 验证了 24 项后端测试，TypeScript 检查和前端生产构建均通过。测试涵盖 32 个节点、证据条件、手动追问的原话与回放、重复请求、旧版会话兼容以及资料送达时机。

12 项真实 Chrome 浏览器测试全部通过，并检查了桌面与手机尺寸截图：主动查证、继续办理并授权后回放改选、手机尺寸下暂停恢复、资料读取失败重试、键盘焦点和发送失败草稿保护。浏览器测试位于 `tests/browser/journeys.spec.ts`，最新机器结果见 `qa/browser-results.json`，截图及具体缺陷见 `开发记录.md`。手机检查使用 360×640 和 390×844 的 Chrome 视口模拟，不等同于实机 Safari 或安卓浏览器验收。

复现浏览器测试：先用项目 Python 运行 `qa/serve_test_app.py`，再运行 `npm run test:browser`。这会在 18766 端口使用独立的 `qa/user-qa.sqlite3`，不污染课堂演示数据库。测试复用已安装的 Chrome，以独立的无界面浏览器上下文运行；首次安装项目依赖使用 `setup.ps1`。该配置依照 [Playwright 的 Chrome 通道支持](https://playwright.dev/docs/browsers#google-chrome--microsoft-edge)。

pytest 仍有依赖弃用和 Windows 临时目录清理警告，不影响功能断言；未清理系统临时目录。没有验证真实模型接口、真实手机设备或多浏览器兼容性，也没有做防骗效果的用户研究。

案例接入细节见[案例开发指南](案例开发指南.md)。开发记录、演练数据库、浏览器测试报告和截图保存在运行它们的电脑上。
