# 识局

「识局」是第 16 组「反诈宣传队」开发的反诈情境演练系统。你可以从首页选择案例，在对话中回应、查证或结束联系。复盘页会列出你的选择和后果，也可以回到关键节点，试试另一种做法。

## 当前案例：《取消之后》

下午 4:42，你接到一通自称客服的电话，说一项你没印象的“账户保障服务”即将续费。你在一部模拟手机上经历这件事：可以接听或挂断，打开短信里的通知，切回自己的账户查账，也可以打字追问“这笔费用的依据是什么？”。什么时候继续、什么时候结束联系，由你决定。

走到协助申请这一步，你仍然可以离开会话，去自己的账单找这笔订单，再回来决定是否授权。结束后，展开一次关键选择，就能对照当时打开过的通知和账户材料。

## 本地运行（Windows）

先安装 Git、Python 3.11 或更高版本，以及 Node.js 24（含 npm）。取得私有仓库访问权限后，在 PowerShell 中运行：

```powershell
git clone https://github.com/BEARSXXX/shiju.git
cd shiju
powershell -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1
.\启动.cmd
```

打开 [本地首页](http://127.0.0.1:18765)。以后在这台电脑上双击 **启动.cmd** 即可。

## 多人协作

项目计划收录四个案例，共用首页、演练界面和复盘页。《取消之后》已覆盖“冒充客服，以取消续费为由要求远程协助”这一题材。其他成员选取不同的诈骗情境，在 `cases/` 下添加自己的剧本和材料；如需新的互动，可共同扩展现有组件。

在项目根目录新建分支，复制示范案例目录。将下面命令中的 `my-case` 换成自己的案例编号。

```powershell
git switch main
git pull --ff-only
git switch -c case/my-case
Copy-Item -Recurse cases/service-call cases/my-case
```

按[案例开发指南](案例开发指南.md)编辑 `cases/my-case/case.json`，先把 `id` 改为自己的案例编号，再填写来源、剧情、查证材料和结局。

提交前运行案例校验和测试，然后重启服务，从首页走完自己的案例，核对复盘是否对应刚才的选择。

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
