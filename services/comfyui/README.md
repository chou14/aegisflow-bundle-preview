# ComfyUI — 本地视觉资产生成（P2 预留）

ComfyUI 为 Personal OS 提供 PPT 插图、费曼卡片封面图、视频素材等视觉资产生成能力。

## 状态

ComfyUI 为 **P2 可选模块**，默认关闭。P0/P1 不依赖它。

## 前置条件

- 本地 GPU（推荐 NVIDIA）
- ComfyUI 已安装在本地或 Docker 中

## 启动（可选）

```bash
# 通过 Docker
docker compose -f docker-compose.visualization.yml up comfyui -d

# 或直接运行
python main.py --listen 127.0.0.1 --port 8188
```

## 工作流模板

工作流文件位于 `services/comfyui/workflows/`：

- `ppt-illustration.template.json` — PPT 风格技术插图
- `feynman-card-cover.template.json` — 费曼输出卡片封面
- `short-video.template.json` — 短视频素材

## 约束

- 无 GPU 时 graceful fallback。
- 不允许调用云端生图服务作为默认路径。
- 输出图片必须标注 prompt、workflow、model、created_at。
