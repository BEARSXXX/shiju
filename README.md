# 识局

第 16 组「反诈宣传队」的软件结构设计课程项目。研究主题为「面向反诈情境演练的交互式训练系统」。

## 带到教室演示

将已打包的 `识局-课堂演示-Windows-x64.zip` 放进 U 盘。到教室后，复制到 Windows 10/11 x64 电脑桌面，右键选择「全部解压」，进入「识局课堂演示」文件夹，双击 **开始演示.cmd**。保持启动窗口打开。若浏览器没有自动打开，把窗口里显示的地址复制到 Edge 或 Chrome。

演示包自带运行环境和已构建的网页，离线即可演练和复盘。组长更新代码或合并新案例后，先运行 `npm run build`，再在项目根目录运行 `.\.venv\Scripts\python.exe tools\build_classroom.py 识局-课堂演示-Windows-x64.zip`，即可制作新版演示包。

## 组员开发环境

组员首次使用可在 GitHub 仓库选择 **Code → HTTPS**，复制地址并运行 `git clone <复制的地址>`。在克隆得到的项目根目录打开 PowerShell。Windows 需要先装好 Python 3.11 或更高版本，以及 Node.js 24（含 npm），并能在终端运行 `python --version` 和 `node --version`。

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1
.\启动.cmd
```

在浏览器打开 **http://127.0.0.1:18765**。之后再次启动只需双击 **启动.cmd**。每位成员在自己电脑上启动服务并保留服务窗口。

## 多人协作

全组共同开发一个「识局」系统，最终在同一个首页的「选择一段经历」下展示四个案例。体验者点选其中一个，就在同一套演练界面里经历该案例的剧情，结束后在统一的复盘页查看自己的选择和后果。

组长负责公共框架和示范案例《取消之后》。其余三位成员各负责一个案例，把真实来源、人物、情节、选项、查证材料和结局写进 `cases/<案例编号>/case.json`。默认只需新增自己的案例目录。遇到现有组件无法表现的互动时，由组长和负责该案例的成员一起扩展公共组件，供其他案例复用。

每人用一个 Git 分支提交自己的改动。分支合并到 `main` 后，重启项目，系统就会从 `cases/` 加载所有案例，在同一个首页生成入口。下面的 `my-case` 请换成自己的案例编号。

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

开发时后端运行 `run.py`，前端运行 `npm run dev`。Vite 将 `/api` 转发给本地 18765 端口。改端口时同步修改 `config.toml` 和 `vite.config.ts`。

## 数据与验证

会话及其剧本快照存于 `data/shiju.sqlite3`；浏览器 localStorage 仅保留当前浏览器的历史入口。当前没有账号登录和跨设备历史同步，适合本机课堂原型。

2026-11-11 验证了 24 项后端测试，TypeScript 检查和前端生产构建均通过。测试涵盖 32 个节点、证据条件、手动追问的原话与回放、重复请求、旧版会话兼容以及资料送达时机。

12 项真实 Chrome 浏览器测试全部通过，并检查了桌面与手机尺寸截图：主动查证、继续办理并授权后回放改选、手机尺寸下暂停恢复、资料读取失败重试、键盘焦点和发送失败草稿保护。浏览器测试位于 `tests/browser/journeys.spec.ts`，最新机器结果见 `qa/browser-results.json`，截图及具体缺陷见 `开发记录.md`。手机检查使用 360×640 和 390×844 的 Chrome 视口模拟，不等同于实机 Safari 或安卓浏览器验收。

复现浏览器测试：先用项目 Python 运行 `qa/serve_test_app.py`，再运行 `npm run test:browser`。这会在 18766 端口使用独立的 `qa/user-qa.sqlite3`，不污染课堂演示数据库。测试复用已安装的 Chrome，以独立的无界面浏览器上下文运行；首次安装项目依赖使用 `setup.ps1`。该配置依照 [Playwright 的 Chrome 通道支持](https://playwright.dev/docs/browsers#google-chrome--microsoft-edge)。

pytest 仍有依赖弃用和 Windows 临时目录清理警告，不影响功能断言；未清理系统临时目录。没有验证真实模型接口、真实手机设备或多浏览器兼容性，也没有做防骗效果的用户研究。

案例接入细节见[案例开发指南](案例开发指南.md)。开发记录、演练数据库、浏览器测试报告和截图保存在运行它们的电脑上。
