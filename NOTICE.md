# 第三方开源组件、模型与素材声明（NOTICE）

「识局（SHIJU）」本身以 MIT 协议开源，项目中集成了以下优秀的第三方开源项目、预训练模型及公共授权素材，特此致谢并保留原许可证说明：

## 1. 3D 情境场景素材（案例《钥匙已经拿到了》）
- **Microsoft Rocketbox Avatar Library**：人物角色模型（Business Male 01 / Business Male 04），Copyright Microsoft，基于 **MIT License** 使用；详细来源与哈希校验见 `src/assets/rental/stock-people/sources.json` 与 `docs/rental-visual-assets.md`。
- **meshoptimizer / MeshoptDecoder**：GLB 几何解码器，基于 **MIT License** 使用。
- **Poly Haven 材质与家具模型**：`modern_arm_chair_01`、`brick_wall_001`、`concrete_floor_02`、`pavement_03` 纹理与模型，基于 **CC0 1.0 Public Domain** 许可使用，来源记录见 `src/assets/rental/interior/sources.json` 与 `src/assets/rental/outdoor/sources.json`。

## 2. 本机离线 AI 与识别引擎
- **ONNX Runtime**（MIT License）：本地离线视觉推理引擎。
- **RapidOCR (`rapidocr-onnxruntime`)**（Apache-2.0 License）：本地离线文字检测与识别引擎，用于「截图隐私处理」自动定位敏感隐私区域。
- **本机视觉鉴伪模型（可选独立下载，托管于 GitHub Releases）**：
  - `ai_image_detect.onnx`（ViT-Distilled 通用画面 AI 生成检测）
  - `deepfake_v2_int8.onnx`（DeepFake-v2 人像伪造检测 INT8 量化版）
  - 以上模型遵循其原始开源模型权重发布协议，仅用于本机防诈教学与材料真实性辅助核查。

## 3. 核心前端与后端开源框架
- **Vue 3 / Vite / TypeScript / Three.js / Lucide Icons / jsQR / fflate**：MIT License
- **FastAPI / Uvicorn / HTTPX / Pydantic / Pytest**：MIT / BSD License
- **Pillow / OpenCV / PyPDFium2 / Playwright**：HPND / Apache-2.0 License

## 4. 可选第三方云服务接口（用户自行申请个人 Key）
- **智谱 BigModel 开放平台**（https://open.bigmodel.cn/）：用于「消息疑点检查」与「官方渠道核验」可选 AI 深度研判（兼容任意 OpenAI 协议视觉大模型）。
- **微步在线 ThreatBook**（https://x.threatbook.com/）：用于「陌生内容安全预检」可选多引擎病毒库、云沙箱、域名失陷与 IP 信誉查询。

> 本仓库不包含任何第三方服务的商业或个人 API Key，使用者需自行向对应服务商注册并遵守其服务条款。
