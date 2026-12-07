# WPS 字体审计工作台 · 0.2

用于检查文档的字体分布、查看文本片段、逐处定位，并对 WPS 文字执行可恢复的颜色标记。

## 下载安装包（Mac）

无需开发环境的用户可前往 [GitHub Releases](https://github.com/auphabeta/wps-font-audit/releases/latest) 下载 Mac ZIP，完整解压后双击 `install.command`。保存文档并完全退出、重启 WPS 后，在文字文档中使用“字体审计”。详见 [安装与使用说明](docs/distribution-macos.md)。

## 从源码安装与自动加载（Mac）

首次安装或更新代码时，在项目目录执行一次：

```bash
npm install
npm run install:local
```

也可以双击项目中的 `install.command`（使用 macOS 自带组件，无需 Node 或 npm）。安装器仅复制运行必需的静态文件到 WPS 的本地插件目录，备份 `publish.xml` 与同版本旧文件，保留其他插件注册，并替换本插件的在线调试注册。

安装后保存文档，完全退出 WPS 再启动。打开文字文档后会自动出现 **字体审计** 功能区；点击 **字体审计 → 字体统计与高亮** 打开嵌入式侧栏。日常使用不需要终端、Node、npm、本地 Web 服务或联网。插件自动加载不等于侧栏每次自动展开。

```bash
npm run status:local       # 查看本机安装状态
npm run install:local      # 更新已安装版本（重新复制当前代码）
npm run uninstall:local    # 移除本插件注册，保留文件与备份
```

Mac 安装目录：`~/Library/Containers/com.kingsoft.wpsoffice.mac/Data/.kingsoft/wps/jsaddons/wps-font-audit_0.2.2`。

配置与旧版本备份：同级 `.font-audit-backups` 目录。备份不会自动覆盖当前配置，避免影响之后安装的其他插件。

## 日常操作

1. 点击“扫描当前文件”，查看字体、字符数、占比和连续片段数。
2. 搜索或排序列表，选择字体查看片段与本机字体预览。
3. 点击片段或 ↑ ↓ 定位，直接在左侧正文查看选区。
4. 在字体详情中选择“标记颜色”（WPS 标准色板 16 色，会记住上次选择），点击“标记全部位置”，在正文查看所选颜色。可对其他字体选择不同颜色继续标记，已有字体的标记保留；同一字体重新标记只更新该字体的颜色；Mac 若未立即重绘，点击一下正文刷新。
5. 点击“清除标记”，确认原格式恢复后再保存。可用“清除标记并收起侧栏”收起面板；再次点击功能区入口可显示侧栏并保留扫描结果。
6. “导出全部字体 CSV”导出本次完整扫描结果，不受搜索条件影响。

**标记会修改文档高亮格式，并非原生临时高亮。标记期间不要保存或编辑正文。** 插件备份每段原颜色并读回验证；不能读取或确认颜色时显示失败。正文若已编辑，请先撤销正文编辑，再恢复旧位置的标记。关闭时会尽力恢复；异常退出后仍需主动恢复；使用 WPS 侧栏右上角关闭按钮仅隐藏面板时，也应先清除标记。恢复后文档可能仍显示已修改。

## 功能与支持范围

| 能力 | WPS 文字 | WPS 表格 / 演示 |
| --- | --- | --- |
| 字体统计与搜索排序 | 正文，含正文表格 | 保留扫描能力，尚未实机验收 |
| 位置列表 | 连续字体片段 | 单元格 / 文本框 |
| 定位 | 选区读回确认，Mac 已测 | 保留接口，尚未实机验收 |
| 黄色标记与原色恢复 | Mac 已观察正文验证 | 当前禁用 |
| CSV | Mac 已验证保存及内容 | 使用同一导出逻辑 |

文字不扫描页眉页脚、浮动文本框及批注。表格最多扫描 20000 个单元格；演示按整个文本框统计；每种字体最多保留 2000 条定位记录。字符统计排除段落和表格控制符，包含普通空格，与 WPS 字数统计口径不同。字体以宿主返回的 `Font.Name` 为准，预览可能发生本机字体替代，不代表字体安装检测结果。

## 目录与开发

```text
index.html                WPS 必需 HTML 入口
main.js                   功能区回调和窗口入口
ribbon.xml                功能区配置
js/font-audit-core.js      扫描、定位、标记和恢复
ui/panel.html/css/js       工作台界面
tests/core.test.js        核心回归测试
tests/font-audit-fixture.rtf  手动复测样本
docs/product-plan.md      功能规划与设计
docs/test-report.md       验证记录
```

`package.json` 的 `main` 不能代替 `index.html`。如遇 `ENOENT ... index.html`，确认入口存在且从项目根目录运行。

```bash
npm test
npm run debug             # 仅开发调试，会将本插件注册切回在线模式
npm run install:local     # 调试结束后重新安装，恢复离线自动加载
npm run build
npm run publish
```

调试环境需 Node.js 与 WPS 支持 JS 加载项，当前项目使用 `wpsjs ^2.2.3`。开发版注册文件由 wpsjs 写入 Mac 的 `~/Library/Containers/com.kingsoft.wpsoffice.mac/Data/.kingsoft/wps/jsaddons/publish.xml`。发布打包与客户端兼容性仍需单独验收。

[功能规划与界面设计](docs/product-plan.md) · [测试记录](docs/test-report.md)


## 字体替换

当前支持 **WPS 文字正文**，范围与字体扫描一致，不包含页眉页脚、浮动文本框及批注。表格、演示暂不提供替换。

1. 扫描文档，在左侧选择要替换的原字体。
2. 在右侧“替换字体 → 替换为”下拉框选择当前文档中已扫描到的其他字体。列表不包含所选原字体，也不加入文档外的常见字体。文档只有一种字体时，目标选择和替换按钮禁用。
3. 点击“替换此字体”，核对原字体、目标字体和片段数，点击“确认替换”。临时颜色标记会先恢复。
4. 替换会统一匹配片段的中西文字体名称，保留字号、粗体等其他格式，并直接更新统计（不重新扫描全文）。字体变化可能影响分页，请检查排版后保存。
5. 页脚展开“扫描范围与恢复”，点击“撤销上次替换”可恢复当前文件最近一次替换前的字体设置。每个文件只保留最近一次替换备份；备份跨面板重开保留。正文位置变化或替换后手动改过字体时会拒绝不安全的撤销。

写入前持久保存原字体名称，写入后重新获取原生 Range 读回验证。失败会尝试回滚；未恢复的位置保留备份。实现依据：[WPS Font 对象](https://open.wps.cn/documents/app-integration-dev/wps365/client/wpsoffice/jsapi/wps/Font/obj)。本轮已通过自动化与浏览器布局测试，Mac WPS 原生替换仍待实机验证（测试时 WPS 首页新建入口无响应）。


## 分享给其他 Mac 用户

开发机执行 `npm run package:mac`，生成 `dist/wps-font-audit-0.2.2-macos.zip` 及 SHA-256 校验文件。分享包只包含插件运行文件、无需 Node 的安装/卸载脚本与中文说明，不包含 node_modules、测试数据或个人配置。

接收者：先安装并启动过 WPS，保存并完全退出 WPS，完整解压 ZIP 后双击 `install.command`，再打开 WPS 文字使用。卸载入口是 `uninstall.command`。参见 [Mac 分享包安装说明](docs/distribution-macos.md)。本包是未签名的内部测试分发包；Intel 与其他 WPS 发行版兼容性尚待验证，不适用于 Windows。
