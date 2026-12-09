# Windows 安装与使用说明

适用：Windows 10/11，Windows PowerShell 5.1 及以上，支持 JS 加载项的 WPS Office 文字。普通用户安装，无需 Node.js、npm 或常驻本地服务。本版为预览版；Windows WPS 实机兼容与界面尚待验收，不能保证所有个人版、企业版或受管控版本均开放 JS 加载项。

## 安装

1. 完整解压 `wps-font-audit-版本号-windows.zip`。不要直接在 ZIP 中运行，也不要只移动一个脚本。
2. 保存文档并关闭 WPS 文字、表格和演示窗口。新版检查编辑器是否存在主窗口；账号、云存储、wpsappext 等后台服务无需结束。安装器不会强制结束进程。
3. 双击 `install.cmd`，查看窗口结果。入口仅为本次 PowerShell 进程使用 `RemoteSigned`，退出后失效，不写入系统/用户全局执行策略。成功后会显示插件版本、注册路径和备份目录。
4. 重新启动 WPS，打开文字文档，点击“字体审计”打开侧栏，核对面板中的版本号。
5. 首次启用若 WPS 显示加载项授权提示，由用户确认。安装不修改 WPS 的安全策略或企业配置。

用户级安装目录为 `%APPDATA%\kingsoft\wps\jsaddons`。脚本只更新名为 `wps-font-audit` 的注册，保留其他插件。运行文件复制到版本目录后，原解压包可以移动；请保留卸载脚本或重新解压同一安装包用于卸载。

不要“以管理员身份运行”：切换到不同 Windows 账户会安装到错误用户配置中。

## 卸载与诊断

- 保存并完全退出 WPS，双击 `uninstall.cmd`：移除本插件离线和在线注册，保留安装文件、恢复数据及备份，不删除其他插件。重开 WPS 后生效。
- 双击 `diagnose.cmd`：只读查看注册、文件完整性和运行中的 WPS 进程。
- 每个入口将完整输出、退出码、系统版本和架构保存在 `%TEMP%` 下唯一日志文件中，并打印日志路径。日志可能包含用户目录路径和 WPS 窗口标题（可能含文档名），不包含文档正文或凭据；分享前可遮去用户名。

## 常见问题

### PowerShell 提示无法加载脚本或脚本未签名

安装包未进行代码签名。新版入口以进程级 `RemoteSigned` 解决普通 Windows 默认 `Restricted` 导致的“禁止运行脚本”；企业 MachinePolicy/UserPolicy 仍然优先，可能继续阻止运行。Windows 从互联网下载的 ZIP 可能附带来源标记，即使 RemoteSigned 也可能拒绝运行。诊断入口同样受该策略约束，但 CMD 窗口仍会留下启动失败日志。

确认文件来自可信发布来源并核对 SHA-256 后，可在 ZIP 的“属性”中手动选择“解除锁定”（若系统提供），再重新完整解压安装。由用户决定是否解除来源标记。不要关闭杀毒软件、SmartScreen 或将全局执行策略改为 Unrestricted/Bypass。企业设备需按 IT 策略处理；安装器不会自动解除下载标记或绕过企业组策略。

### 提示 WPS editor window is open

beta.4 起仅在检测到 wps.exe / et.exe / wpp.exe 的主窗口，或无法检查这些编辑器状态时阻止安装。日志列出进程名、PID、窗口标题及检查是否失败，可在任务管理器“详细信息”中对照。先保存文档，再正常关闭相应编辑器窗口。wpsappext、账号登录和云存储后台服务无需结束。无主窗口的编辑器进程不再一律拦截，但该判断不保证没有隐藏的自动化任务；安装后须重启 WPS 才能加载新注册。

### 安装成功但没有功能区

确认安装在当前登录用户的 `%APPDATA%` 下，已完全重启 WPS，正在打开文字文档。先运行 `diagnose.cmd` 检查注册和文件，记录 WPS 完整版本与发行版。部分版本或企业策略限制 JS 加载项，复制文件不能解除这些限制；不要自行修改 `oem.ini` 或注册表规避策略。

### 访问拒绝或文件被占用

使用同一普通用户安装；退出 WPS 后重试，检查安全软件的明确提示或联系 IT。不要删除整个 `jsaddons` 目录。注册文件格式损坏或包含 DTD 时安装会停止，保留原内容供诊断。

## 开发者

项目中可运行 `npm run install:local`、`npm run status:local`、`npm run uninstall:local`，Windows 自动使用 APPDATA。面向普通用户优先分发无需 Node 的脚本包。

使用 `npm run package:win` 构建 Windows ZIP 和 SHA-256；支持在 macOS 或 Windows 构建。`npm run package:mac` 单独构建 Mac 包，两种包不要混用。

官方机制参考：[WPS 加载项开发说明](https://open.wps.cn/documents/app-integration-dev/wps365/client/wpsoffice/wps-integration-mode/wps-addin-development/wps-addin-development-instructions)。

执行策略说明参考：[Microsoft PowerShell 执行策略](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_execution_policies?view=powershell-5.1)。命令行 ExecutionPolicy 参数只作用于新建会话，不永久修改策略。
