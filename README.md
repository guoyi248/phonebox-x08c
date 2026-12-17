# PhoneBox X08C

把 **Redmi 小爱触屏音箱 8（X08C）** 变成电脑旁的触控副屏。查看 AI 剩余额度和电脑负载，启动常用应用，跟着 QQ 音乐看歌词。保留原厂桌面、WebView 66、小爱和米家。

[下载 APK 和 Windows Agent](https://github.com/guoyi248/phonebox-x08c/releases/tag/v1.0.0-beta.1) · [构建与配对](BUILD.md) · [改造实录 PDF](docs/X08C-PhoneBox-Guide.pdf) · [参考资料](REFERENCES.md) · [许可和署名](NOTICE.md)

## 额度与电脑

[![额度与电脑，左侧为当前 Codex 账号及多账号剩余额度，中间为 Antigravity 和 DeepSeek，右侧为电脑实时指标](docs/screenshots/dashboard.png)](docs/screenshots/dashboard.png)

左上角跟随 Magpie 当前登录的 Codex 账号。左下角按账号列出 **5 小时剩余** 和 **每周剩余**。中间显示 Antigravity 剩余额度、DeepSeek 余额与今日消费估算，右侧显示电脑负载和网速。

| 进程与快捷启动 | QQ 音乐 |
| --- | --- |
| [![按内存排序的进程列表和十个应用快捷按钮](docs/screenshots/processes.png)](docs/screenshots/processes.png) | [![QQ 音乐页的唱片封面、逐句歌词和播放控制](docs/screenshots/music.png)](docs/screenshots/music.png) |
| 默认按 RAM 排序，可切换到 CPU。点击右侧按钮在电脑上启动应用，未配置的应用自动隐藏。 | 电脑播放，音箱显示封面和同步歌词。播放时唱片在音箱上旋转，暂停后停在原处。音乐页不会自动跳回首页。 |

三张整屏截图来自项目实际前端在 Chromium 66 中的离线运行，使用示例账号、进程和虚构曲目。点击图片可查看 1280 × 800 原图。[复现截图](BUILD.md#复现界面截图)

## 从米家回到额度页

点击底栏或在屏幕中部横滑切页。从屏幕右侧中间的灰条向左滑，即可打开原厂米家家庭。为 **PB WV 66** 允许「显示在其他应用上层」后，离开面板时左下角会出现返回按钮。

| 默认入口 | 收起后 |
| :---: | :---: |
| ![实机左下角的额度按钮](docs/screenshots/quota-button.png) | ![实机收起后的箭头](docs/screenshots/quota-small.png) |
| 点一下或从按钮向右滑，回到额度页 | 长按按钮约 0.65 秒，在两种大小间切换 |

这两张是 X08C 实机局部截图。**带「额度」文字的按钮已合入 `main`，下载版 `v1.0.0-beta.1` 仍使用原来的返回箭头。** 更新此功能需要同签名的 APK。若重启后没有入口，或系统回收了后台进程，已配对的源码版可接回 USB，运行 [Open-Panel-USB.cmd](compat66/Open-Panel-USB.cmd) 重新打开面板。

## 快速开始

1. 准备已授权 USB 调试的 X08C、Windows 10/11 x64 电脑、PowerShell 7.5+ 和 Android Platform-Tools。已有可用 ADB 连接的音箱可直接安装应用。
2. 打开[下载页](https://github.com/guoyi248/phonebox-x08c/releases/tag/v1.0.0-beta.1)，按说明解压 Agent，把同版 APK 放到 `Pair-USB.cmd` 旁边，准备好 `Tools\platform-tools\adb.exe`。
3. 音箱保持独立供电，与电脑接入同一家庭局域网。接上 USB 数据线，双击 `Pair-USB.cmd`。看到 `Wi-Fi live` 后可拔数据线。日常在电脑上运行 `Start-WiFi.cmd`。

使用最新源码请看[构建与配对](BUILD.md)。账号、音乐和应用快捷方式按需配置，发布包不包含个人凭据。

## 使用边界

- 现场设备为 X08C 2.10.61、Android 9、32 位 ARM、1280 × 800、WebView 66.0.3359.158、1 GB 内存。仅在这一台设备上做过现场验证。已有授权 ADB 和兼容环境时可直接从应用部署开始。
- 独立应用 `net.oxog.phonebox.panelwv66` 与官方应用 `net.oxog.phonebox.deskpanel` 可共存。使用专用 Agent，避免与上游 Agent 同时运行。首次配对用 USB，之后在同一个家庭局域网通过 Wi-Fi 连接。网络地址变化可能需要重新配对。
- 无线更新只支持打包后的网页脚本和样式。Android 原生代码改动要用原签名更新 APK。Agent 改动在电脑端部署。不要把面板端口开放到公网。
- DeepSeek 消费为余额减少量的本地估算。在线歌词为可选功能，向 LRCLIB 提交曲名及可能的歌手信息。本地 LRC 优先，未找到时间戳时无法保证逐句跟随。
- 实机验证过小爱前台唤醒、米家进出、Agent 重启恢复、无线发布和音乐短播。开机自动打开曾成功，也遇到过重启后停在原厂桌面的情况。新版入口尚未复测重启。突然断电、跨夜稳定性和长期功耗仍待验证，音乐页偶有慢帧。

## 源码结构

基于 [Ersin KOÇ 的 PhoneBox v0.11.3](https://github.com/ersinkoc/phonebox/tree/v0.11.3) 的非官方二次开发。复用上游面板和交互组件，调整网页兼容层、Android 独立应用和 Windows Agent。构建时需另备上游源码与原版发行文件。

| 入口 | 负责内容 |
| --- | --- |
| [build.cjs](compat66/build.cjs) · [shims.js](compat66/shims.js) · [css66.cjs](compat66/css66.cjs) | JS、内联脚本、Web API 和旧版 CSS 兼容 |
| [make_apk.py](compat66/make_apk.py) · [mijia.py](compat66/columns/mijia.py) | 独立包名、USB 标识、米家入口、开机广播与本机签名 |
| [apply-agent66.py](compat66/apply-agent66.py) · [make_agent.py](compat66/make_agent.py) | 固定版本 Windows Agent 的补丁、离线检查与构建 |
| [columns](compat66/columns/) | 页面配置、额度、音乐、Wi-Fi 与签名更新 |
| [Build-Local.ps1](compat66/Build-Local.ps1) | 在准备好依赖后本地构建，不安装应用或连接设备 |

## 许可与致谢

依照 [MIT](LICENSE) 许可发布，保留上游版权声明。适配工作与 PhoneBox 官方、小米、腾讯或其他服务提供者没有隶属关系。感谢 [PhoneBox](https://github.com/ersinkoc/phonebox)、[elmagnifico 的 X08C 实践记录](https://elmagnifico.tech/2024/04/06/Redmi-xiaoai-sound8-X08C/) 和[其他参考项目](REFERENCES.md)。工具、固件、第三方服务与媒体内容各自适用其许可或条款。
