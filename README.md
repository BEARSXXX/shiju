# 识局

「识局」是第 16 组「反诈宣传队」的软件结构设计课程项目，研究主题为「面向反诈情境演练的交互式训练系统」。体验者从同一个首页选择案例，在模拟情境中做出选择，结束后可以查看后果、回到关键节点重试。

## 带到教室演示

1. 把 `识局-课堂演示-Windows-x64.zip` 拷到 U 盘，再复制到教室的 Windows 10/11 x64 电脑桌面。
2. 右键选择「全部解压」，打开「识局课堂演示」文件夹，双击 **开始演示.cmd**。
3. 演示期间保持启动窗口打开。若浏览器没有自动打开，将窗口中显示的网址复制到 Edge 或 Chrome。

演示包可离线运行。组长合并新案例后，在项目根目录执行以下命令，生成新的 U 盘演示包：

```powershell
npm run build
.\.venv\Scripts\python.exe tools\build_classroom.py 识局-课堂演示-Windows-x64.zip
```

## 组员首次启动

先安装 Git、Python 3.11 或更高版本，以及 Node.js 24（含 npm）。取得私有仓库访问权限后，在 PowerShell 中运行：

```powershell
git clone https://github.com/BEARSXXX/shiju.git
cd shiju
powershell -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1
.\启动.cmd
```

打开 [本地首页](http://127.0.0.1:18765)。以后在这台电脑上双击 **启动.cmd** 即可。

## 多人协作

全组共建一个系统。组长维护公共框架和示范案例《取消之后》，其余三位成员各接入一个案例。四个案例共用首页、演练界面和复盘页。公共界面如需增加新的互动，由组长和对应成员一起扩展。

**开始自己的案例。** 在项目根目录新建分支，复制示范案例目录。将下面命令中的 `my-case` 换成自己的案例编号。

```powershell
git switch main
git pull --ff-only
git switch -c case/my-case
Copy-Item -Recurse cases/service-call cases/my-case
```

按[案例开发指南](案例开发指南.md)编辑 `cases/my-case/case.json`，先把 `id` 改为自己的案例编号，再填写来源、剧情、查证材料和结局。

**检查并提交。** 运行以下两项检查。通过后重启服务，从首页进入自己的案例，完整走一遍并核对复盘。

```powershell
.\.venv\Scripts\python.exe validate_cases.py
.\.venv\Scripts\python.exe -m pytest -q
```

```powershell
git add -- cases/my-case
git commit -m "添加 my-case 案例"
git push -u origin case/my-case
```

在 GitHub 向 `main` 发起 Pull Request，附上案例来源和一条供组长体验的路线。合并后，其他组员切回 `main`，运行 `git pull --ff-only` 并重启服务，即可在同一个首页看到新案例。
