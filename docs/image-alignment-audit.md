# 图片整体对齐检查 · v0.5.0-beta.14

在“设置 → 审计项目”启用“图片整体对齐”，选择左对齐、居中或右对齐，并设置浮动图片的参照区域（页边距内正文区域、页面、文本栏），保存并扫描后生效。首次默认关闭；未设对齐目标时仅统计。配置与开关可持久保存、导入和导出企业模板，独立于全局检查模式。

## 判断方法

- 嵌入型图片：读取图片所在段落的水平对齐。只有独立成段、该段仅一张图片和空白、段落左右及首行缩进为零且信息完整时，才按配置目标判断。位于正文表格单元格内的独立图片也包含在内，居中参照其所在段落/单元格。
- 浮动图片：读取图片自身的 Left 对齐定位常量及 RelativeHorizontalPosition。只对明确的左、居中、右定位、零旋转、非百分比定位以及与配置相同的参照区域判断。不能用锚点段落居中代替图片整体居中。
- 图文混排、多图同段、带缩进、旋转、数值坐标/百分比定位、组合或画布、类型/区域/属性不明等，显示待复核。即使看上去居中，也不根据不完整信息误报符合。

v0.5.0-beta.16 已支持独立嵌入图的段落对齐修复与撤销，复杂和浮动图片仍仅检查定位；不转换图片，不进行 OCR、不读取图片二进制内容，也不联网下载链接图片。已知非图片形状跳过；组合/画布作为复杂候选对象提示人工复核，不逐个展开其内部图片。

## 范围、定位和报告

范围为主文档图片，包括正文表格内图片；不包含页眉页脚、脚注尾注和独立文本框中的图片。嵌入型定位到图片文字范围，浮动型定位到锚点（并非选中浮动图片）。编辑正文后旧定位会拒绝执行，需重新扫描。

缺失图片集合时显示读取不完整；集合存在且为空时完成空范围检查。摘要报告只保留图片分类的数量、状态、不符合/待复核条目数，不输出图片内容、链接、锚点位置或详细属性。读取完成不代表整体合格；视觉排版、组合图等仍需人工核对。

## 接口依据与验证

- [WPS Shape 对象](https://open.wps.cn/documents/app-integration-dev/wps365/client/wpsoffice/jsapi/wps/Shape/obj)
- [WPS WdRelativeHorizontalPosition](https://open.wps.cn/documents/app-integration-dev/wps365/client/wpsoffice/jsapi/wps/enum/WdRelativeHorizontalPosition)
- [WPS WdInlineShapeType](https://open.wps.cn/documents/app-integration-dev/wps365/client/wpsoffice/jsapi/wps/enum/WdInlineShapeType)
- [WdShapePosition 对齐定位常量](https://learn.microsoft.com/en-us/office/vba/api/word.wdshapeposition)

模拟接口测试覆盖独立配置生效、嵌入型独立段落、浮动对齐常量与参照、复杂候选对象、缺失集合、关闭时不读取图片、重复范围去重和模板往返。实际 Mac/Windows WPS 属性读取、复杂图片和定位仍待实机验收。
