# WPS 字体审计 · WPS Font Audit

**在 WPS 侧栏检查字体、字号、段落和页面格式，定位文字，生成离线扫描报告。**

面向 macOS 与 Windows 的 WPS 文字用户：按需启用审计分类，查看格式分布，按人工填写的标准核对，并保留字体标记、替换和恢复功能。

[![Release](https://img.shields.io/github/v/release/auphabeta/wps-font-audit?label=下载版本)](https://github.com/auphabeta/wps-font-audit/releases/tag/v0.5.0-beta.9)
![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Windows-205a45)
![Status](https://img.shields.io/badge/status-beta-a47b37)
[![Stars](https://img.shields.io/github/stars/auphabeta/wps-font-audit?style=social)](https://github.com/auphabeta/wps-font-audit/stargazers)

[下载安装包](https://github.com/auphabeta/wps-font-audit/releases/tag/v0.5.0-beta.9) · [Mac 安装](docs/distribution-macos.md) · [Windows 安装](docs/distribution-windows.md) · [反馈问题](https://github.com/auphabeta/wps-font-audit/issues/new/choose) · [English](README.en.md)

![字体审计工作流示意：查看字体分布、定位少量混用字体、替换为文档已有字体。图中为示例数据，非实机截图。](docs/assets/overview.svg)

> 当前源码为 **v0.6.0-beta.1 双平台预览版**，新增独立表格对齐检查。新版离线包已在本地构建，GitHub 下载链接仍为此前已发布的版本。Mac 安装流程已有实机记录，用户已反馈 Windows 安装成功；新增审计和不同 WPS 版本仍需继续验收。安装脚本未签名，Mac 包未公证。建议先用文档副本试用。

## 你是否遇到过这些情况？

- 从多份材料复制内容后，文档里混入了好几种字体。
- 方案、论文或投标文件要求统一字体，却不知道遗漏在哪里。
- 整份文档看着差不多，仍有少量字符用了其他字体。
- 想像 PPT 的“替换字体”一样，把 WPS 文字正文中的某一种字体统一掉。

这个插件将 **查字体 → 找位置 → 看分布 → 统一字体** 放在 WPS 侧栏里，检查时可以对照正文操作。

## 可以做什么？

| 功能 | 具体用途 |
| --- | --- |
| 字体清单 | 列出正文中的字体、字符数、占比和连续片段数；支持搜索与排序 |
| 逐处定位 | 点击片段，跳到对应文字；用上一处 / 下一处检查遗漏 |
| 多色标记 | 为不同字体选择不同高亮色，同时查看分布；支持 16 色和原色恢复 |
| 字体统一替换 | 目标从当前文档已有字体中选择；替换前核对范围，可撤销最近一次替换 |
| 替换进度 | 分阶段显示校验、备份、替换进度、片段数与已用时；有稳定数据后估算替换阶段剩余时间 |
| 替换后免全文重扫 | 写入验证成功后直接更新统计，可接着替换其他字体 |
| 文档格式审计 | 按需启用字号、颜色、段落、行距、缩进、页面与分节、页码和元信息等检查 |
| 角色审查与模板 | 区分正文、标题和表格，检查伪缩进与段内混排；按角色配置标准，模板可保存、导入与导出 |
| 选定格式修复 | 当前值与目标值预览，确认后写入；保留属性恢复记录，支持撤销和修复后重扫 |
| 人工规范 | 核对允许字体/字号、对齐、行距和页边距；未设标准的项目仅统计 |
| 扫描进度与取消 | 显示阶段与耗时，可在检查点取消，并保留完整阶段的结果 |
| 扫描报告 | 离线 HTML 摘要，支持打印为 PDF；仅展示汇总统计，不导出正文、位置和元信息 |
| CSV 导出 | 导出本次字体检查清单，便于校对与留档 |
| 内嵌侧栏与离线加载 | 安装后随 WPS 加载，使用时不需要启动终端或本地 Web 服务 |

**使用场景示例：** 文档主体是宋体，少量段落混入另一种字体。先查看占比，再定位或标记这些片段，确认后将它替换为文档里的宋体。示例不代表字体识别或排版修复的准确率承诺。

## 如何安装？无需 Node.js 或 npm

**Windows：** 从本预发布版本下载 `windows.zip`，完整解压，保存并关闭 WPS 窗口后运行 `install.cmd`。若提示未签名，确认来源与校验值后在 ZIP 属性中手动解除锁定并重新解压。[完整 Windows 说明](docs/distribution-windows.md)。

**Mac：**

1. 先安装并启动过 Mac 版 WPS Office，保存文档并 **完全退出 WPS（Command + Q）**。
2. 在 [最新 Release](https://github.com/auphabeta/wps-font-audit/releases/tag/v0.5.0-beta.9) 的 **Assets** 中下载名称以 **macos.zip** 结尾的安装包。不要选择 GitHub 自动生成的 Source code ZIP。
3. **完整解压**，双击包内的 `install.command`；不要单独移动这个文件。
4. 安装完成后重新打开 WPS 文字，在功能区点击 **字体审计 → 字体统计与高亮**。

安装仅针对当前用户，不需要管理员权限。可用的 WPS 版本与企业加载项策略仍可能影响运行。

**Apple 提示“无法验证 install.command”？** 当前安装脚本未签名。确认来源可信后，按 [Apple 官方说明](https://support.apple.com/zh-cn/102445) 在“系统设置 → 隐私与安全性”中手动确认。不要关闭系统安全保护。

**只出现“操作未完成”？** 使用最新安装包重试，查看解压目录中的 `install.log`（目录不可写时，终端会打印临时日志路径）。[提交安装问题](https://github.com/auphabeta/wps-font-audit/issues/new?template=bug_report.yml) 时请附上系统、WPS 和插件版本，并隐去日志中的个人路径。

[完整安装、更新、卸载与排查说明 →](docs/distribution-macos.md)

## 第一次检查文档

1. 用一份副本文档打开侧栏，点击“扫描”。
2. 选择占比较少或不符合要求的字体，点击片段定位。
3. 需要查看分布时，选择颜色并点击“标记全部位置”；其他字体可以使用其他颜色。
4. 需要统一字体时，在“替换为”中选择文档里的目标字体，核对范围后确认。
5. **保存前先清除临时标记**，再检查分页与排版。

字体替换后直接更新统计，不自动重扫全文；手动改过正文或字体后，应重新扫描。原字体备份、替换前校验和逐段写入验证仍需要时间，匹配片段较多时并非瞬间完成。

新增角色审查、模板与选定格式修复的操作步骤见 [角色格式审查指南](docs/role-review.md)。默认仍只启用字体检查，新增项目需在设置中开启。

## 支持范围与当前限制

| 项目 | 当前状态 |
| --- | --- |
| macOS + WPS 文字 | 主要支持路径；扫描、定位和原色恢复已有 Mac 实机检查记录 |
| 自动化验证 | 本次 macOS 回归：114 项通过、1 项 Windows 专属测试跳过；新版角色审查与修复尚待双平台 WPS 实机验收 |
| Intel Mac / 其他 WPS 发行版 | 尚未完成兼容性验证 |
| Windows | 提供独立离线包，用户已反馈安装成功；完整宿主功能与版本兼容仍待验收 |
| WPS 表格 / 演示 | 保留扫描和定位接口，未实机验收；没有字体替换功能 |
| 页眉页脚、批注 | 可单独读取信息；不属于字体扫描和替换范围 |
| 浮动文本框、脚注、尾注 | 不在新增正文格式审计的扫描范围内 |
| 缺失字体、字体授权、嵌入字体提取 | 不提供检测或处理 |

字体以 WPS 返回的名称为准，不等于本机字体安装检测。预览也可能使用本机替代字体。每种字体最多展示 2,000 条定位记录；字符统计排除部分控制符，和 WPS 字数统计口径不同。

**关于文档改动：** 颜色标记使用文档高亮格式，标记期间不要保存或编辑正文，保存前请清除。字体替换会修改字体名称，可能改变换行与分页；仅保留当前文件最近一次替换的备份，正文或字体再次手动变化后可能不能安全撤销。

**关于数据：** 插件在本机通过 WPS 接口读取文档，不主动上传文档正文。恢复记录保存在加载项的本地存储中；WPS 自身的云同步由用户的 WPS 设置决定。

## 长文档扫描

采用自适应块扫描：从 4,096 字符开始，字体较统一时扩大到最多 32,768 字符，混合区域继续细分。正文长度与 WPS 字符位置严格对齐时复用文本快照，减少跨进程读取；不对齐时回退原生读取。递归处理中定期刷新进度。

40 万字符单一字体的模拟测试中，Range 调用少于 20 次；这不是实际 WPS 耗时承诺。字体高度交错时仍需较多读取。WPS 加载项接口是同步跨进程调用，因此本版优化接口调用数量，不宣称已实现多线程宿主扫描。[WPS 性能说明](https://open.wps.cn/documents/app-integration-dev/wps365/client/wpsoffice/jsapi/addin-api/wps-addin-performance)

## 更新与卸载

- **更新：** 下载新版、完整解压，退出 WPS 后运行新包中的 `install.command`。
- **卸载：** 先清除文档中的临时标记，退出 WPS，再运行 `uninstall.command`。卸载保留安装文件与备份，不影响其他插件，也不会撤销已保存的字体替换。

## 反馈、参与与 Star

如果它帮你找到了字体遗漏，欢迎点一个 **Star**，方便以后找到更新。遇到失败也欢迎反馈：一个可复现的兼容性问题比一句“不能用”更能帮助改进。

- [报告 Bug / 安装问题](https://github.com/auphabeta/wps-font-audit/issues/new?template=bug_report.yml)：提供 macOS、芯片、WPS 版本与最小复现步骤，无需上传真实业务文档。
- [提出功能建议](https://github.com/auphabeta/wps-font-audit/issues/new?template=feature_request.yml)：说明你要解决的排版或校对问题。
- 参与适配、测试或文档改进，先阅读 [贡献说明](CONTRIBUTING.md)。

接下来重点是补齐不同 Mac / Windows WPS 版本的宿主验收、长文档实测和报告打印分页检查。[功能与限制](docs/format-audit.md) · [实机验收清单](docs/acceptance-checklist.md)。

[原生 Windows CI 验证记录](https://github.com/auphabeta/wps-font-audit/actions/runs/48232462135)（包含安装失败回滚；不代表 WPS 宿主界面验收）。

## 开发

```bash
npm ci
npm test
npm run install:local
npm run package:all
```

源码调试需要 Node.js 与支持 JS 加载项的 WPS。用户安装 ZIP 无需 Node.js。更多实现、目录及调试说明见 [开发文档](docs/development.md)，验证范围见 [测试记录](docs/test-report.md)。

本仓库公开源码，目前尚未指定开源许可证。项目为非官方工具，与 WPS / 金山办公无隶属关系。


### Windows 预览适配

Windows 用户完整解压对应 ZIP 后，保存并退出 WPS，运行 `install.cmd`；`uninstall.cmd` 仅移除本插件注册，`diagnose.cmd` 输出诊断日志。使用系统 Windows PowerShell 5.1，无需 Node.js 或 debug 服务。Windows 必须允许运行该本地脚本；脚本仅为本次进程指定 RemoteSigned，不更改系统/用户全局策略或 WPS 安全配置。

开发者运行 `npm run package:win` 生成 Windows 包，`install:local/status:local/uninstall:local` 在 Windows 使用当前用户 APPDATA。详见 [Windows 安装说明](docs/distribution-windows.md)。Windows 实机运行与版本兼容尚未验收；Mac 测试不代表 Windows WPS 通过。


### 双平台离线包同步构建

在 macOS 运行 `npm run package:all`，一次生成同版本的 Mac 和 Windows ZIP 及各自 SHA-256。Windows 构建机仍可单独运行 `npm run package:win`。侧栏只列出当前已启用的审计项目；首次使用默认仅启用字体，已有用户的保存选择继续保留。

### 独立表格对齐审计（本地源码 v0.5.0-beta.13）

可分别启用表格整体对齐、单元格垂直对齐、表内段落水平对齐，并分别设置目标。保存后重新扫描生效，默认关闭；本轮只读检查。详细操作见 [表格对齐审计指南](docs/table-alignment-audit.md)。双平台离线包已在本地更新，尚未发布该版本 Release。

### 图片整体对齐（本地源码 v0.5.0-beta.14）

在设置中独立启用图片整体对齐并设置目标，支持嵌入型与浮动型的属性核对、复杂图片待复核、定位及摘要报告。详见 [图片检查指南](docs/image-alignment-audit.md)。双平台本地离线包已更新，尚未发布该版本 Release。

新增 [问题高亮与按规则修复](docs/review-actions.md)：主动开启临时标记，预览修复选中或全部明确问题，支持属性备份、撤销和修复后复查。

### 项目规则预览（本地源码 v0.6.0-beta.1）

新增 A4、黑色/常规字形/高亮/空段/页眉页脚/PAGE 字段规则，可选页数上限，以及本次 10.2 条款示例模板。身份词和原生目录自动检查，封面和图片内容采用显式人工复核清单，不宣称已实现 OCR/徽标识别。见 [项目规则说明](docs/project-requirements.md)。
