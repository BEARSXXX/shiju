"""材料真实性核查 · 本机 AI 生成画面识别（零费用、离线 CPU 推理）。

采用双开源 ViT 视觉分类模型集成（onnxruntime CPU 离线运行，不调用付费视觉大模型 API）：
1. `onnx-community/ai-image-detect-distilled-ONNX`（`data/models/ai_image_detect.onnx`，通用 AI 画面 vs 真实画面，id2label: 0=fake, 1=real）
2. `onnx-community/Deep-Fake-Detector-v2-Model-ONNX`（`data/models/deepfake_v2_int8.onnx`，人物/实景 Deepfake 与 AI 生成检测，id2label: 0=Realism, 1=Deepfake）

专门弥补「微信压缩/截屏抹掉元数据后」的 AI 生成人物、实景图片与视频关键帧核查。
"""
import io
import time
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

from .message_analysis import AnalysisError, parse_image

ROOT = Path(__file__).resolve().parents[1]
MODELS_DIR = ROOT / 'data' / 'models'


@dataclass(frozen=True)
class ModelSpec:
    id: str
    label: str
    filename: str
    ai_index: int
    weight: float


MODEL_SPECS: tuple[ModelSpec, ...] = (
    ModelSpec(
        id='vit_distilled',
        label='ViT-Distilled（通用画面）',
        filename='ai_image_detect.onnx',
        ai_index=0,  # {'0': 'fake', '1': 'real'}
        weight=0.40,
    ),
    ModelSpec(
        id='deepfake_v2',
        label='DeepFake-v2（人物/实景）',
        filename='deepfake_v2_int8.onnx',
        ai_index=1,  # {'0': 'Realism', '1': 'Deepfake'}
        weight=0.60,
    ),
)

_sessions: list[tuple[ModelSpec, object, str]] | None = None


def _get_sessions() -> list[tuple[ModelSpec, object, str]]:
    global _sessions
    if _sessions is not None:
        return _sessions

    available = [spec for spec in MODEL_SPECS if (MODELS_DIR / spec.filename).is_file()]
    if not available:
        raise AnalysisError(
            503,
            '本机尚未下载 AI 画面检测模型文件（data/models/*.onnx），元数据与像素取证仍可正常使用。',
        )
    try:
        import onnxruntime as ort
    except ImportError:
        raise AnalysisError(503, '本机缺少 onnxruntime 推理组件，请检查 Python 依赖。')

    loaded: list[tuple[ModelSpec, object, str]] = []
    for spec in available:
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 4
        sess = ort.InferenceSession(
            str(MODELS_DIR / spec.filename),
            sess_options=opts,
            providers=['CPUExecutionProvider'],
        )
        loaded.append((spec, sess, sess.get_inputs()[0].name))
    _sessions = loaded
    return _sessions


def _preprocess(raw: bytes) -> np.ndarray:
    """与两模型 HuggingFace preprocessor_config.json 完全对齐：RGB -> 224x224 -> [-1, 1] -> NCHW float32。"""
    try:
        with Image.open(io.BytesIO(raw)) as opened:
            img = ImageOps.exif_transpose(opened).convert('RGB')
            resized = img.resize((224, 224), Image.Resampling.BILINEAR)
            arr = np.asarray(resized, dtype=np.float32) / 255.0
            arr = (arr - 0.5) / 0.5
            return np.transpose(arr, (2, 0, 1))[np.newaxis, :, :, :]
    except (OSError, ValueError):
        raise AnalysisError(400, '图片内容损坏或格式无法解码，请更换图片再试。')


def _softmax(logits: np.ndarray) -> np.ndarray:
    shifted = logits - np.max(logits, axis=-1, keepdims=True)
    exps = np.exp(shifted)
    return exps / np.sum(exps, axis=-1, keepdims=True)


def _aggregate_frames(scores: list[float]) -> float:
    avg = float(np.mean(scores))
    peak = float(np.max(scores))
    return avg if len(scores) == 1 else (0.70 * avg + 0.30 * peak)


def detect_ai_images(data_urls: list[str]) -> dict:
    """对 1 张图片或多帧视频关键帧运行本机双 ONNX 模型 AI 生成概率推理。"""
    if not data_urls or len(data_urls) > 8:
        raise AnalysisError(400, '请提供 1 至 8 张待检测图片或视频帧。')

    sessions = _get_sessions()
    started = time.perf_counter()

    batch = []
    for url in data_urls:
        _, raw = parse_image(url)
        batch.append(_preprocess(raw))
    tensor = np.concatenate(batch, axis=0)

    n_frames = len(data_urls)
    total_weight = sum(spec.weight for spec, _, _ in sessions)
    frame_weighted = np.zeros(n_frames, dtype=np.float64)
    model_results = []
    by_id: dict[str, float] = {}

    for spec, sess, input_name in sessions:
        logits = sess.run(None, {input_name: tensor})[0]
        probs = _softmax(np.asarray(logits, dtype=np.float32))
        ai_probs = [float(p[spec.ai_index]) for p in probs]
        agg = _aggregate_frames(ai_probs)
        by_id[spec.id] = agg
        model_results.append({
            'id': spec.id,
            'label': spec.label,
            'ai_score': round(agg, 4),
        })
        frame_weighted += np.asarray(ai_probs, dtype=np.float64) * (spec.weight / total_weight)

    per_frame = [
        {'ai_score': round(float(s), 4), 'real_score': round(float(1.0 - s), 4)}
        for s in frame_weighted
    ]
    combined_ai = _aggregate_frames([x['ai_score'] for x in per_frame])

    # 双模型协同判定阈值（经实拍纹理、真机截图与去元数据 AI 人物/实景样本校准）：
    # - 双模型都在场时，综合分 >= 0.65，或人物/实景模型 >= 0.75 且通用模型 >= 0.44 -> 疑似 AI 生成
    # - 单模型退化模式 -> >= 0.65 疑似 AI，0.45~0.65 存疑
    has_dual = 'vit_distilled' in by_id and 'deepfake_v2' in by_id
    if has_dual:
        dual_agree_ai = by_id['deepfake_v2'] >= 0.75 and by_id['vit_distilled'] >= 0.44
        single_spike = by_id['deepfake_v2'] >= 0.74 or by_id['vit_distilled'] >= 0.62
        if combined_ai >= 0.65 or dual_agree_ai:
            verdict = 'likely_ai'
        elif combined_ai >= 0.60 or single_spike:
            verdict = 'uncertain'
        else:
            verdict = 'likely_real'
        model_name = 'ViT-Distilled + DeepFake-v2 双模型（本机 ONNX）'
    else:
        if combined_ai >= 0.65:
            verdict = 'likely_ai'
        elif combined_ai >= 0.50:
            verdict = 'uncertain'
        else:
            verdict = 'likely_real'
        model_name = f'{sessions[0][0].label}（本机 ONNX）'

    pct = combined_ai * 100
    real_pct = (1.0 - combined_ai) * 100
    scope = f'这 {n_frames} 帧视频画面' if n_frames > 1 else '这张画面'

    if verdict == 'likely_ai':
        headline = f'本机模型判定高度疑似 AI 生成画面（AI 倾向 {pct:.1f}%）'
        detail = (
            f'即便文件元数据已被微信转发或截屏抹除，本机离线视觉模型仍从{scope}的纹理与高频特征中识别出较强的 AI 生成迹象。'
            '若对方用此人像或实景作为身份、房源或现场证明，请高度警惕并通过独立实时核验确认。'
        )
    elif verdict == 'uncertain':
        headline = f'本机模型提示存在一定合成/渲染特征（AI 倾向 {pct:.1f}%）'
        detail = (
            f'{scope}的视觉分布处于临界区间（手机桌面壁纸/系统图标渲染、重度美颜滤镜、强压缩或局部 P 图都会推高分值），'
            '建议结合原文件元数据、分辨率及独立官方渠道进一步核实。'
        )
    else:
        headline = f'本机模型未见明显 AI 生成特征（真实倾向 {real_pct:.1f}%）'
        detail = (
            f'本机离线视觉模型认为{scope}更接近常规拍摄或正常系统截图'
            '（注意：视觉模型主要识别 AI 生成人物与场景，若截图仅改动个别数字仍需看上方元数据、噪点与 ELA 结果）。'
        )

    return {
        'model': model_name,
        'models': model_results,
        'verdict': verdict,
        'ai_score': round(combined_ai, 4),
        'real_score': round(1.0 - combined_ai, 4),
        'frame_count': n_frames,
        'per_frame': per_frame,
        'headline': headline,
        'detail': detail,
        'latency_ms': round((time.perf_counter() - started) * 1000),
    }
