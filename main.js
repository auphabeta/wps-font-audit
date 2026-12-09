/*
 * WPS 加载项入口：只负责在功能区打开字体统计面板。
 * 面板页面 ui/panel.html 直接调用 js/font-audit-core.js 中的 WPS JSAPI 能力。
 */

function GetUrlPath() {
  var href = document.location.toString().replace(/\\/g, '/');
  var drivePath = /^[A-Za-z]:\//.test(href), uncPath = /^\/\/[^/]/.test(href);
  if (drivePath || uncPath) {
    var base = href.substring(0, href.lastIndexOf('/') + 1);
    return (drivePath ? 'file:///' : 'file:') + encodeURI(base).replace(/#/g, '%23').replace(/\?/g, '%3F');
  }
  href = href.split('#')[0].split('?')[0];
  var index = href.lastIndexOf('/');
  return index >= 0 ? href.substring(0, index + 1) : '';
}

function GetApp() {
  if (window.Application) return window.Application;
  if (window.wps && typeof window.wps.WpsApplication === 'function') {
    try {
      var app = window.wps.WpsApplication();
      if (app) return app;
    } catch (e) {}
  }
  return window.wps || null;
}

function OnAddInLoad(ribbon) {
  // 保留回调名，便于后续扩展功能区状态。
  return true;
}

var FONT_AUDIT_VERSION = '0.5.0-beta.11';

var FONT_AUDIT_PANE_KEY = 'font_audit_taskpane_id';

function OnOpenFontAuditPanel() {
  var app = GetApp();
  if (!app || typeof app.CreateTaskPane !== 'function') {
    alert('当前 WPS 版本未提供嵌入式任务窗格接口，请升级 WPS 后重试。');
    return false;
  }

  try {
    var pane = null;
    var storage = app.PluginStorage;
    var paneId = storage ? storage.getItem(FONT_AUDIT_PANE_KEY) : null;
    if (paneId !== null && paneId !== undefined && paneId !== '' && typeof app.GetTaskPane === 'function') {
      try { pane = app.GetTaskPane(paneId); } catch (e) { pane = null; }
    }
    var url = GetUrlPath() + 'ui/panel.html#taskpane';
    var revision = 'version-' + FONT_AUDIT_VERSION;
    if (pane && storage && storage.getItem('font_audit_pane_revision') !== revision && typeof pane.Navigate === 'function') pane.Navigate(url);
    // 重复点击仅显示已有侧栏，保留扫描结果和当前位置。
    if (!pane) {
      pane = app.CreateTaskPane(url, '字体审计');
      if (!pane) throw new Error('WPS 未返回可用的任务窗格。');
      if (storage) storage.setItem(FONT_AUDIT_PANE_KEY, pane.ID);
      pane.DockPosition = 2; // msoCTPDockPositionRight
      pane.Width = 380;
    }
    if (storage) storage.setItem('font_audit_pane_revision', revision);
    pane.Visible = true;
    return true;
  } catch (e) {
    alert('打开嵌入式字体审计失败：' + (e && e.message ? e.message : e));
    return false;
  }
}

function GetImage() {
  // 不提供自定义图标，功能区可使用默认图标。
  return '';
}
