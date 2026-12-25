# rayneo-rapps

雷鸟（RayNeo iO）智能眼镜 **rApp** 应用集合。仓库根目录下的每个子文件夹都是一个独立的 rApp 工程，后续新增应用直接新建同级目录即可。

## 应用列表

| 目录 | 应用名称 | 说明 |
| --- | --- | --- |
| [`bird-spotter/`](./bird-spotter) | 听声识鸟 (BirdSpotter) | 调用眼镜麦克风（优先四麦全向 `microphone.4mic`）录制鸟声，POST 上传至 BirdNET 识别服务并在眼镜 HUD 与手机端展示结果 |

## 环境要求

* **Node.js**：`22.18+` 或 `24.11+`
* **RayNeo CLI**：
  ```bash
  npm install -g @rayneo/rapp-pack
  ```
* **调试端**：手机安装 **RayNeo AI App**（开启开发者模式 → DevTool），搭配雷鸟 iO 眼镜真机或 PC 端 [RayNeo 模拟器](https://open.rayneo.cn/portal/emulator/index.html)

## 本地运行与热更新（推荐 iOS / Android）

以 `bird-spotter` 为例：

```bash
cd bird-spotter
npm install
npm run dev
```

执行 `npm run dev` 后，电脑浏览器会弹出工程配对二维码：
1. 在手机 **RayNeo AI App → 个人中心 → DevTool** 底部「眼镜或模拟器管理」中配对电脑模拟器（或真机眼镜）。
2. 在 DevTool 顶部点击 **「扫描工程二维码」** 扫描电脑上的二维码（手机与电脑需在同一 Wi-Fi）。
3. 应用会自动推送到手机并在模拟器/眼镜上实时热更新运行。

## 打包 `.rpk`

```bash
cd bird-spotter
npm run check
npm run build
```

构建产物位于 `bird-spotter/build/bird-spotter.rpk`（或对应目录名 `.rpk`）。
