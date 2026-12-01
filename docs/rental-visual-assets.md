# 租房实景资产与重建

正常运行只需使用原有启动.cmd。生产构建和单文件离线版使用仓库内相同的模型、动作和材质，无需在线角色服务、账号或API密钥。

## 当前人物：Microsoft Rocketbox

许明采用用户选定的年轻侧分人物Business Male 01（原始角色m005），陈师傅采用中年人物Business Male 04（m015）。这两个成品角色保留原始面貌、发型、服装、UV贴图、蒙皮和面部骨骼，未再用程序重新雕刻脸部。

资产原始项目为[Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox)，版权为Microsoft，使用MIT许可。GLB网页转换文件来自[CodeLove](https://models.codelove.in/)。原始版权与完整许可嵌入在模型中，同目录另存LICENSE.txt；下载地址、SHA256和处理说明保存在src/assets/rental/stock-people/sources.json。

people.ts使用Three.js的GLTFLoader与MeshoptDecoder加载本地GLB，AnimationMixer切换原有站立、交谈、行走动作。不同角色保留自身骨长；姿态动画使用骨骼旋转，根部位移转换为相对起始高度，去掉水平位移，由房间的路线控制实际位置。模型高度和地面位置归一化到现场尺度。

视线、眨眼、嘴角、眉毛和下颌小幅控制基于角色原有面部骨骼；交互检测使用独立简化体积，避免对精细蒙皮逐三角形检测。退出时释放模型、贴图、材质、骨骼和动画绑定。模型或动作加载失败可继续使用同一剧情会话的空间导航。

MeshoptDecoder是Three.js附带的meshoptimizer解码器，其MIT许可另存LICENSE-MESHOPT.txt。单文件离线构建同时内嵌模型、动作、解码代码和许可说明，不从CDN请求资源。

## 室内

房间布局、窗帘/被褥曲面和生活物件由本地代码构建；橡木皮革椅采用Poly Haven的modern_arm_chair_01原始网格和1k材质。织物和墙面使用法线及粗糙度贴图，以统一的浅色/木色搭配。来源在src/assets/rental/interior/sources.json。

details.ts按材质合并静物。新增家具占地同步维护在navigation.ts，自动路线和WASD共用碰撞。模型与动作加载完成后才启用开始按钮。

## 需要重新取得原始文件时

正常构建与体验使用已打包的文件。仅在需要更新源资产时执行：

```cmd
python tools\fetch_stock_people.py --download
python tools\prepare_room_assets.py
npm run build
```

人物下载脚本检查GLB中的Microsoft MIT许可后再复制文件，并写入来源哈希。室内打包脚本使用忽略的.cache/realism-source源文件；其下载准备命令见tools/fetch_realism_assets.py。不将.cache、node_modules或虚拟环境提交到Git。

qa/people-preview.html、qa/rental-world-preview.html是开发用的实际模型/实景检查页。qa/character-candidates.html保留选型时的本地查看器；其中的其他供应商样例只在忽略缓存中用于评估，不打包到正式应用。

早期MakeHuman实验脚本和衍生素材仅保留在开发机，不随正式代码提交。正式体验始终从首页的进入这段经历按钮打开，并使用原有剧情、模拟确认和公共结果页。
