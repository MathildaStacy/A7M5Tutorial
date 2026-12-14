# 快门学院

一个面向摄影新手的 Android App，适配 Sony α7 V 和 FE 24–70mm F2.8 GM II。可以在 3D 机身上认键，从开箱学到曝光与对焦，再用自己的照片做复盘。

## 当前开发版

<img src="docs/reviews/app-icon.png" alt="快门学院光圈图标" width="80">

**[v0.4.0 预览版](https://github.com/MathildaStacy/A7M5Tutorial/releases/tag/v0.4.0-preview.1)** · [产品与技术评审](docs/reviews/v0.4.0.md)

**[下载 ARM64 独立预览 APK](https://github.com/MathildaStacy/A7M5Tutorial/releases/download/v0.4.0-preview.1/ShutterAcademy-0.4.0-preview.1-arm64-v8a.apk)** · Android 9 及以上

安装后打开「快门学院 预览」，进入「我的」配置 API Key 和模型。新包和旧版独立运行，旧版的进度、对话和密钥不会自动迁入。请保留旧版及其数据。

**历史安装包 · Android 9 及以上 · ARM64**　[下载 v0.2.2 预览安装包](https://github.com/MathildaStacy/A7M5Tutorial/releases/download/v0.2.2-preview.1/ShutterAcademy-0.2.2-preview.1-arm64-v8a.apk) · [发布说明](https://github.com/MathildaStacy/A7M5Tutorial/releases/tag/v0.2.2-preview.1)

- **错题与实拍复习**　答错课内题后，从「学习 → 错题本」单独重练，答对自动移出。首页按最近 10 次复盘给出试拍建议，显示有记录的常用档位和焦段。
- **个性化辅导**　在「我的」保存模型服务和 API Key 后，可预览并开启学习摘要。默认关闭，每个协议和服务地址单独设置。开启后，提问与照片复盘会附带进度、待复习题和统计。模型回答中的标准 MENU 路径会与本地索尼手册索引核对。
- **模拟拍摄**　用 P 档转前拨盘或后拨盘 L 练习 P*。拍摄后按回放、AF-ON，用控制拨轮调倍率或移动观察位置。演示采用简化程序线和倍率。
- **实拍验收**　发送前提示明确的参数冲突，L3 光圈对比不限顺序，L4 先人像后流水。未知参数不会单独导致失败，明确冲突会保留点评并指出重拍方法。
- **从上次进度继续**　学习首页显示下一段和练习题号。查看任务不覆盖断点。演示、讲义和练习可以离线使用，实拍验收需要联网并配置模型服务。找键答错后可近看正确部件。
- **曝光实验室**　切换四种光线场景，观察光圈、快门与 ISO 对背景、运动拖影和噪点的影响。切换模式时沿用当前读数，支持一键重置。画面是教学示意。
- **模型设置与草稿**　「测试连接」不会改动已保存的服务和密钥，测试通过后点「保存设置」生效。切换对话保留本次运行期间的草稿，关联部件只跟随当前问题。
- **教练对话**　回复支持中文 Markdown 加粗、标题、嵌套列表、表格和代码。断网或手动停止后，点原问题下的「重新发送」即可用当前模型再问一次，输入框中的草稿会保留。点教练页顶部的模型名称可选择或手动填写模型 ID。「对话记录」可打开本机保存的旧对话，重启后也能继续提问或重发。
- **课程**　L0–L5 包含 44 步 3D 演示和 54 道练习。可点选机身部件、操作拨盘、回答选择题和调整曝光。演示、讲义、练习和任务的进度保存在本机，完成四段即可解锁下一课。
- **照片复盘**　在「AI 教练」选择 1–4 张 JPEG 或 HEIF，或从课程提交指定数量的照片。L0 按验收标准只收 JPEG。可调整顺序，损坏或重复照片会跳过。App 在本机缩图、计算直方图、读取标准拍摄参数，只在点击发送后向所配置的服务提交。复盘中的部件可打开 3D 近景。L1 通过十题找键满分完成任务，其余五课按实拍标准验收。
- **3D 相机**　离线模型有 36 个可点选部件。v3 增加可开合的存储卡仓、上下插槽和导轨，仓盖外侧按实拍补上皮纹、拨片和 OPEN 方向标记。可在开箱演示或相机页近看。握柄纹理、镜片镀膜与机械行程仍待实机核对。[v3 卡仓评审](docs/reviews/model-v3/README.md) · [五视角材质对照（下载源码后打开）](docs/reviews/model-v2/index.html)

## 运行 Android

使用 Node 24.22、JDK 17、Android SDK Platform 37.0、Build Tools 37.0.0 和 36.0.0、NDK 27.1.12297006 和 CMake 3.22.1。部分原生依赖会请求 Build Tools 36。请让 `JAVA_HOME` 与 `ANDROID_HOME` 指向本机的 JDK 和 SDK。

```sh
nvm use
npm ci
node content/lessons/build.cjs
npm run typecheck
npm test -- --runInBand
node scripts/check-manual-kb.cjs
npm run camera:check
cd android
./gradlew :app:assemblePreview -PreactNativeArchitectures=arm64-v8a
adb install -r app/build/outputs/apk/preview/app-preview.apk
```

如果没有原安装包的开发签名，给上述 Gradle 命令加上 `-PparallelPreview=true`，即可构建名为「快门学院 预览」的独立包 `com.shutteracademy.preview`。它和原包 `com.shutteracademy` 分别保存数据，需要重新配置服务，无法直接读取旧进度或密钥。保留旧版即可保留原有数据。

Preview 使用开发签名，并内置 JS、字体、模型和环境光，可直接在 Android 9 及以上的 ARM64 设备上启动。日常开发可在两个终端分别运行 `npm start` 和 `npm run android`。修改模型源文件后先运行 `node scripts/export-model.mjs`。Gradle 会在构建时重新打包 3D 页面及资源。

在电脑执行 `npm run mock:ai`，然后在模拟器的「我的」中填写 `http://10.0.2.2:8787`，模型名称填写 `shutter-mock`，即可分别测试 Messages 和 Responses。连接测试使用内置色块，点「保存设置」启用该服务。选图提交后，本地模拟服务会返回标明「本地模拟」的复盘。在任务的拍摄意图里填写「演示未通过」可检查重拍流程。

## 文档

| 文件 | 内容 |
|---|---|
| [docs/DEV-HANDOFF.md](docs/DEV-HANDOFF.md) | **开发从这里开始**：范围、工程结构、移植清单、任务和完成标准 |
| [docs/PRD.md](docs/PRD.md) | 产品需求文档 |
| [docs/spec/camera-tools.json](docs/spec/camera-tools.json) | AI 教练的 13 个工具定义（唯一来源） |
| [docs/spec/controls.json](docs/spec/controls.json) | 36 个部件的字典（id 同时是 3D 节点名） |
| [docs/spec/camera-model.md](docs/spec/camera-model.md) | 3D 模型规范：必须和真机一模一样；参考照片清单、绑定格式、验收标准 |
| [docs/prompts/manual-kb.md](docs/prompts/manual-kb.md) | 知识库编写任务（交给 Astra） |
| [content/lessons/](content/lessons/) | 课程 L0–L5（JSON）；改内容请改 `build.cjs` 后运行 `node content/lessons/build.cjs` |
| [prototype/index.html](prototype/index.html) | 可交互的 HTML 原型，用浏览器打开 |

## 原型

```sh
cd prototype && ./build.sh && open index.html
```

源码在 `prototype/src/`：`1-shell.html` 是界面和样式，`2-camera.js` 是 3D 相机和曝光模拟，`3-app.js` 是课程、实验室和 AI 教练的演示。

## 技术栈

React Native 0.87 + TypeScript，和 QuantWise 一致；AI 协议层移植自 QuantWise 的 `src/ai/`，所以本工程使用 GPL-3.0 许可证。
