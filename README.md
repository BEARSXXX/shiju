# 识局

「识局」是第 16 组「反诈宣传队」开发的反诈情境演练系统。你可以从首页选择案例，在对话中回应、查证或结束联系。结束时可以看到选择带来的后果和评分依据。退出后不保存进度和成绩。

## 反诈工具箱

在顶部导航点“情境演练”右侧的“反诈工具箱”，可以检查消息中的风险请求、预览二维码和链接、给截图做不透明遮挡，或按实际情况查看应急步骤并导出含凭证的事件材料包。四项均在浏览器本地处理，服务版和单文件版都可用。各工具的输入只保留到离开工具箱或刷新页面。

## 当前案例《五点，楼下见》

你在二手平台挂了一部旧手机。买家看中了手机，自己不方便到场，请一位朋友来取。你可以查看平台订单和银行流水，下楼和这位朋友当面核对，再决定手机怎么交接、多付的钱怎么处理。每个结局都会说明手机和款项的去向，并给出本次成绩。

## 本地运行（Windows）

先安装 Git、Python 3.11 或更高版本，以及 Node.js 24（含 npm）。取得私有仓库访问权限后，在 PowerShell 中运行：

```powershell
git clone https://github.com/BEARSXXX/shiju.git
cd shiju
powershell -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1
.\启动.cmd
```

打开 [本地首页](http://127.0.0.1:18765)。以后在这台电脑上双击 **启动.cmd** 即可。

## 单文件离线版

安装项目依赖后，运行 `npm run build:offline`，生成 `../../03_课堂演示/识局-单文件离线版.html`。只复制这一个 HTML，用 Edge 或 Chrome 双击打开即可，无需启动服务或联网。刷新或关闭后清空本次进度和成绩；结果中的外部来源链接需要联网访问。

离线版共用现有界面和案例配置。改动剧本后需要重新构建 HTML；原有服务端开发方式继续可用。

## 多人协作

项目计划收录四个案例，共用首页、演练界面和结果页。《五点，楼下见》已覆盖二手平台交易、第三方付款和线下面交。其他成员选取不同的诈骗情境，在 `cases/` 下添加自己的剧本和材料；如需新的互动，可共同扩展现有组件。

在项目根目录新建分支，复制示范案例目录。将下面命令中的 `my-case` 换成自己的案例编号。

```powershell
git switch main
git pull --ff-only
git switch -c case/my-case
Copy-Item -Recurse cases/extra-700 cases/my-case
```

按[案例开发指南](案例开发指南.md)编辑 `cases/my-case/case.json`，先把 `id` 改为自己的案例编号，再填写来源、剧情、查证材料和结局。

提交前运行案例校验和测试，然后重启服务，从首页走完自己的案例，核对得分和后果是否对应刚才的选择。

```powershell
.\.venv\Scripts\python.exe validate_cases.py
.\.venv\Scripts\python.exe -m pytest -q
```

```powershell
git add -- cases/my-case
git commit -m "添加 my-case 案例"
git push -u origin case/my-case
```

在 GitHub 向 `main` 发起 Pull Request，附上案例来源和一条可复现的体验路线。合并后，组员更新本地 `main` 分支并重启服务，即可在首页看到新案例。
