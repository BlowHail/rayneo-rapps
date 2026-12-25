# 听声识鸟 (BirdSpotter)

基于 `@rayneo/rapp-pack` 开发的雷鸟 iO 智能眼镜双端应用（眼镜 HUD + 手机控制页），用于录制环境鸟声并调用 BirdNET 后端接口识别物种。

## 功能特点

* **智能声源选择**：优先调用眼镜四麦全向通道（`kind === 'glasses' && channelId === 'microphone.4mic'`，保留环境鸟鸣不滤除）；无真机时自动回退至其他眼镜麦或模拟器/手机麦。
* **完整录音与上传链路**：使用 `audioCapture.startRecording` + `http.uploadFile` 直接以 `multipart/form-data`（字段 `file`）POST 上传，支持 `3s / 5s / 8s / 10s` 时长切换、提前「立即识别」、随时取消，并在上传完成后自动清理沙箱临时文件。
* **双端同步体验**：
  * **眼镜端 (`GlassesBirdScene`, 540×220)**：高对比 HUD 显示声源、倒计时、进度条、首选鸟类名称与置信度、摘要与 Bark 推送状态，支持焦点按键一键触发。
  * **手机端 (`PhoneBirdScene`)**：同步控制识别、切换时长和 Bark 推送开关（`push=1/0`）、配置并本地持久化 `API Token`、查看最近 20 条历史识别记录。

## 对接接口

* 请求地址：`POST https://bird.blowhail.com/api/identify?token=<token>&push=<1|0>`
* 表单字段：`file`（音频文件）
* 查询参数：`token`（可选，在手机页设置并存入本地 `storage`）、`push`（`1` 开启 Bark 推送，`0` 关闭）
* 已在 `manifest.json` 中声明 `permissions: ["microphone"]` 与 `networkHosts: ["bird.blowhail.com"]`。

## 快速运行

```bash
npm install
npm run check
npm run dev
```

打包 `.rpk`：

```bash
npm run build
```
