# Windows 构建与配对

以下步骤供搭建独立开发环境使用。已经运行的音箱无需因这份归档重装。不要把归档解压覆盖正在使用的工作目录。新签名不能直接替换另一套签名的 PB WV 66。

## 1. 准备隔离目录

在 Windows x64 上使用便于命令行访问的固定路径。构建时用到 PowerShell 7.5 或更高版本、系统 Windows PowerShell、JDK 21（含 javac 和 keytool）、Python 3.14、Node.js 24 与 npm。上述为本机验证环境，未逐一寻找最低版本。

以仓库根目录为基准，准备下列输入。上游版本请固定为 [v0.11.3](https://github.com/ersinkoc/phonebox/releases/tag/v0.11.3)。不要把本机补齐的文件重新打进公开包。

| 目标路径 | 内容 |
| --- | --- |
| `compat66/upstream/` | [上游源码](https://github.com/ersinkoc/phonebox/tree/v0.11.3)，该目录下应直接看到 LICENSE、android、agent |
| `APK/PhoneBox-0.11.3.apk` | 上游 Android 发行包 |
| `Windows/PhoneBoxAgent-0.11.3-win-x64.zip` | 上游 Windows x64 便携包 |
| `Tools/signing/build-tools-36/` | 官方 Android Build Tools 36 的 zipalign.exe、依赖 DLL 及 apksigner.jar。若 JAR 在 lib 下，复制到此目录 |
| `Tools/aapt2-8.7.3/aapt2.exe` | Android AAPT2 8.7.3，Windows 版本 |
| `Tools/d8/r8-8.7.18.jar` | Android R8 8.7.18，脚本调用其中的 D8，摘要须与 `columns/mijia.py` 相符 |
| `Tools/platform-tools/adb.exe` | [Android Platform Tools](https://developer.android.com/tools/releases/platform-tools) 及随附 DLL。设备部署和配对时使用 |
| `compat66/compiler.nupkg` | [Microsoft.Net.Compilers.Toolset 5.0.0](https://www.nuget.org/packages/Microsoft.Net.Compilers.Toolset/5.0.0) 的原始包 |
| `compat66/core-ref.nupkg` | [Microsoft.NETCore.App.Ref 10.0.0](https://www.nuget.org/packages/Microsoft.NETCore.App.Ref/10.0.0) 的原始包 |

上游提交为 `3eb494d8381157b0e345d47cf3fdf9c9046b1742`。可在仓库根目录用以下命令获取，并检查两份发行文件的 SHA-256。

```powershell
git clone --depth 1 --branch v0.11.3 https://github.com/ersinkoc/phonebox.git compat66/upstream
git -C compat66/upstream rev-parse HEAD
Get-FileHash -Algorithm SHA256 -LiteralPath APK/PhoneBox-0.11.3.apk,Windows/PhoneBoxAgent-0.11.3-win-x64.zip
```

| 文件 | 预期 SHA-256 |
| --- | --- |
| APK | `8773c440936e4ef7d3e4a9a2c6f6a8e1a460db00c37326718aac48c66f7984a5` |
| Windows ZIP | `cbff6f57c2880573d6b00c5d40f40ece05e6c90ec1db5c107bdf9eb1fb853f44` |

## 2. 只构建，不安装

```powershell
Set-Location compat66
npm ci --ignore-scripts --no-audit --no-fund
.\Build-Local.ps1
```

脚本依次准备补丁树、生成基础 APK 和三页 APK，运行两组离线测试，再构建 Windows Agent。基础 APK 是差异校验输入，请保留到整个构建结束。Python 不要加 `-O`。实际使用的两个文件为

- `dist/PhoneBox-0.11.3-X08C-WV66-three.apk`
- `dist/PhoneBoxAgent-0.11.3-WV66-Magpie-win-x64.zip`

Android 包基于指定原包重组资源与新增 DEX，再用本地证书签名。Agent 用 Roslyn 编译，沿用指定发行包的单文件运行时结构。该流程只适配此版本的文件布局。若输入校验失败，应先确认提交、换行与发行包版本。请勿关闭校验。若切换源码版本，使用独立构建目录。

**本次归档验证**　在本地隔离副本中用已准备好的依赖完成构建，APK v2 签名与 zipalign 检查通过，原 classes.dex 未变。`results/usb-check.txt` 和 `results/magpie-usb-check.txt` 分别记录 25 和 49 项通过，后者包含重复的基础项目。Agent 正式编译有 14 条警告，涉及程序集引用的版本匹配、可空参数与未赋值测试字段。未在另一台电脑从零下载全部依赖，未把归档新生成的签名包再装到音箱。

### 复现界面截图

完成本地构建后，在隔离的测试目录中用 Electron 3.1.13（Chromium 66）运行以下命令。请将可执行文件路径换成本地副本。此旧版引擎仅用于离线兼容性测试。

```powershell
& 'C:\Tools\Electron-3.1.13\electron.exe' .\test66.js --readme
```

测试加载 `build/stock-ui/www`，用内存中的模拟接口提供额度、进程、曲目、封面和歌词，无需连接音箱、运行 Agent 或登录账号。生成的 `results/readme-dashboard.png`、`results/readme-processes.png` 和 `results/readme-music.png` 供人工检查，不会自动覆盖 README 里的图片。用 `--columns` 替换 `--readme` 可运行原有三页交互测试。原生悬浮按钮需在实机验证。

## 3. 首次部署前配置电脑

以下命令均从 `compat66` 运行。下表均为可选设置，按需在 Windows 当前用户环境变量中配置，重新打开终端使其生效。环境变量值不写入公开模板。

| 变量 | 填写内容 |
| --- | --- |
| `X08C_SERIAL` | 仅手动指定设备时需要。`Pair-USB.cmd` 自动识别唯一已授权的 USB 设备，日常启动可读取已配对的设备记录 |
| `X08C_MAGPIE` | 要显示 Codex 账号时，指定支持 `accounts codex --json` 的 Magpie 命令行程序完整路径 |
| `X08C_QQMUSIC`、`X08C_WEIXIN` | 本机 QQ 音乐与微信的可执行文件完整路径 |
| `X08C_CHATGPT_AUMID`、`X08C_CLAUDE_AUMID` | 可选的已注册 Windows 应用 ID。留空或名称不匹配时使用固定网站入口 |

- 首次设置会检查 [three.json](compat66/columns/three.json) 中前八个应用的路径，包括 Edge、Antigravity 和 Windows Terminal。路径不存在的按钮自动隐藏。如需修改路径，请保留按钮 ID 和顺序。个性化后的配置不要提交。
- 反重力可选。参考 [Google 文档](https://antigravity.google/docs/install/) 准备本机已登录的官方 agy。本次使用 1.5.31，放在 `tools/agy/agy.exe`，启动脚本校验固定 SHA-512。此版本缺失时不提供该项额度，请勿用不明来源程序代替。
- DeepSeek 可选。用 `Set-DeepSeek.cmd` 在本机输入密钥，使用 Windows 当前用户 DPAPI 保护。无需写进代码。消费估计与账单可能不同。
- QQ 音乐启用 SMTC。歌词放入 `private/X08C-Magpie/lyrics/歌手 - 歌名.lrc`，编码 UTF-8。缺图时可在 `covers` 子目录放同名 JPG 或 PNG。只有在同意发送曲名和歌手时，才在 `private/X08C-Magpie/lyrics-online.flag` 中写入 `lrclib`。

## 4. 配对、无线运行与退出

保持音箱独立供电，双方在同一受信任家庭 /24 网段。脚本要求该网段只有一个匹配的电脑网卡，端口 18765 和 8766 可用。退出其他 PhoneBox Agent。仅连接一台已授权 USB 调试的 X08C。

```powershell
Expand-Archive -LiteralPath .\dist\PhoneBoxAgent-0.11.3-WV66-Magpie-win-x64.zip -DestinationPath .\run\Agent
.\Pair-USB.cmd
```

配对脚本核对机型。若尚未安装 PB WV 66，脚本会检查 `dist` 中三页 APK 和相邻的 `.apk.sha256`，再询问是否安装。已有同包名应用时跳过安装。保持面板打开，脚本收到 USB 配对回执后自动切换到 Wi-Fi。看到 `Wi-Fi live` 才拔掉 USB 数据线，保留音箱电源。

日常运行 `.\Start-WiFi.cmd`，用 `.\Test-X08C.ps1` 检查连接。双方 IP 变化后可执行 `.\Start-X08C.ps1 -Stop`，接回 USB 并重新运行 `.\Pair-USB.cmd`。

### 返回面板与升级

- 若要从米家一键回到额度页，为 PB WV 66 开启“显示在其他应用上层”权限。离开面板后轻点左下角「额度」或从按钮向右滑。长按约 0.65 秒切换到小箭头，再次长按展开。
- 若系统回收了面板或开机后找不到入口，可接回已配对的音箱，运行 `.\Open-Panel-USB.cmd`。只检查连接用 `.\Open-Panel-USB.ps1 -CheckOnly`。打开脚本不负责安装、配对或修改权限。
- 更新原生功能需要继续使用原 APK 签名。下载版与自行生成的签名通常不同，请保留已有安装和配对配置。仅当确定是同一签名、只连接了目标音箱时，才执行下面的覆盖更新。

```powershell
& '..\Tools\platform-tools\adb.exe' -d install -r .\dist\PhoneBox-0.11.3-X08C-WV66-three.apk
.\Open-Panel-USB.cmd
```

## 5. 维护和回退

- Windows 用户登录启动为可选项。先确认手动连接正常，再运行 `.\Install-Startup.ps1`。`-Check` 只检查，`-Uninstall` 只撤销本项目的登录启动项。公开版不会尝试修复开发机以前的桌面文件。可自行为 `Start-WiFi.cmd` 创建快捷方式。
- 修改前端后在签名匹配的构建目录运行 `.\Update-WiFi.cmd`。音箱前台约每 45 秒检查更新，`.\Test-X08C.ps1` 的 `uiActive` 和 `uiPublished` 一致且 `uiState` 为 `ready` 时表示收到回执。
- 退回上一版用 `node columns/release66.cjs --previous`，恢复内置页面用 `node columns/release66.cjs --builtin`。回退也需要原发布密钥。网页更新不更新原生 APK 或 Windows Agent。
- 单独保管 `private/` 里的 APK 签名材料、发布密钥、配对配置和 `columns/update66.pub`。首次生成的密钥仅属于自己的环境。不要对外提供密钥，不要用新副本覆盖正在运行的原工程。
- 发布前只选择干净源码。请检查 Git 暂存区、历史提交和下载附件，尤其要排除个人应用路径、账户、设备备份、截图与日志。第三方许可见 [NOTICE.md](NOTICE.md)。
