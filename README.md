# PhoneBox X08C

让 Redmi 小爱触屏音箱 8 在原厂 WebView 66 上运行 PhoneBox，查看 AI 剩余额度、电脑状态和 QQ 音乐歌词，保留小爱与米家。

基于 [Ersin KOÇ 的 PhoneBox v0.11.3](https://github.com/ersinkoc/phonebox/tree/v0.11.3) 的非官方二次开发。复用上游面板和交互组件，调整网页兼容层、Android 独立应用和 Windows Agent。仓库提供适配源码与构建脚本，构建时另外准备上游源码与原版发行文件。

[改造实录与复现指南（PDF）](docs/X08C-PhoneBox-Guide.pdf) · [构建和部署](BUILD.md) · [参考资料](REFERENCES.md) · [许可和署名](NOTICE.md)

## 三个页面

| 页面 | 功能 |
| --- | --- |
| 额度与电脑 | 跟随 Magpie 当前 Codex 账号，列出多账号 5 小时和每周剩余。显示 Antigravity 剩余、DeepSeek 余额与今日消费估算、电脑实时指标。 |
| 进程 | 默认按内存排序，支持切到 CPU。固定应用启动按钮由 Windows 端配置，禁用结束进程。 |
| QQ 音乐 | 通过 Windows 媒体会话显示进度、封面和同步歌词。播放时在音箱本地转动封面，暂停保持角度，停在音乐页不会超时返回。 |

点击底栏或在屏幕中部横滑切页。从右侧中间的灰条向左滑进入原厂米家。只在需要浮动返回键时给 PB WV 66 授予悬浮窗权限。点击箭头或从箭头右滑即可返回，箭头隐藏后也能从应用列表重新打开。

## 使用边界

- 现场设备为 X08C 2.10.61、Android 9、32 位 ARM、1280 × 800、WebView 66.0.3359.158、1 GB 内存。仅在这一台设备上做过现场验证。已有授权 ADB 和兼容环境时可直接从应用部署开始。
- 独立应用 `net.oxog.phonebox.panelwv66` 与官方应用 `net.oxog.phonebox.deskpanel` 可共存。使用专用 Agent，避免与上游 Agent 同时运行。首次配对用 USB，之后在同一个家庭局域网通过 Wi-Fi 连接。网络地址变化可能需要重新配对。
- 无线更新只支持打包后的网页脚本和样式。Android 原生代码改动要用原签名更新 APK。Agent 改动在电脑端部署。不要把面板端口开放到公网。
- DeepSeek 消费为余额减少量的本地估算。在线歌词为可选功能，向 LRCLIB 提交曲名及可能的歌手信息。本地 LRC 优先，未找到时间戳时无法保证逐句跟随。
- 曾验证小爱前台唤醒、米家进出、一次正常系统重启、关闭后重启 Agent 的恢复、无线发布以及音乐短播。尚未验证突然断电、跨夜稳定性和长期功耗。音乐页仍有慢帧。

## 源码结构

| 入口 | 负责内容 |
| --- | --- |
| [build.cjs](compat66/build.cjs) · [shims.js](compat66/shims.js) · [css66.cjs](compat66/css66.cjs) | JS、内联脚本、Web API 和旧版 CSS 兼容 |
| [make_apk.py](compat66/make_apk.py) · [mijia.py](compat66/columns/mijia.py) | 独立包名、USB 标识、米家入口、开机广播与本机签名 |
| [apply-agent66.py](compat66/apply-agent66.py) · [make_agent.py](compat66/make_agent.py) | 固定版本 Windows Agent 的补丁、离线检查与构建 |
| [columns](compat66/columns/) | 页面配置、额度、音乐、Wi-Fi 与签名更新 |
| [Build-Local.ps1](compat66/Build-Local.ps1) | 在准备好依赖后本地构建，不安装应用或连接设备 |

## 许可与致谢

依照 [MIT](LICENSE) 许可发布，保留上游版权声明。适配工作与 PhoneBox 官方、小米、腾讯或其他服务提供者没有隶属关系。感谢 [PhoneBox](https://github.com/ersinkoc/phonebox)、[elmagnifico 的 X08C 实践记录](https://elmagnifico.tech/2024/04/06/Redmi-xiaoai-sound8-X08C/) 和[其他参考项目](REFERENCES.md)。工具、固件、第三方服务与媒体内容各自适用其许可或条款。
