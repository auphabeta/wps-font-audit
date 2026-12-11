/* Standalone macOS installer: Foundation only; no Node, npm or GUI automation. */
ObjC.import('Foundation');

function run(args) {
  var fm = $.NSFileManager.defaultManager;
  function exists(path) { return fm.fileExistsAtPath($(path)); }
  function check(ok, error, message) {
    if (!ok) throw new Error(message + (error[0] ? ': ' + ObjC.unwrap(error[0].localizedDescription) : ''));
  }
  function mkdir(path) { var e = Ref(); check(fm.createDirectoryAtPathWithIntermediateDirectoriesAttributesError($(path), true, $(), e), e, '无法创建目录：' + path); }
  function copy(from, to) { var e = Ref(); check(fm.copyItemAtPathToPathError($(from), $(to), e), e, '无法复制文件：' + from + ' → ' + to); }
  function move(from, to) { var e = Ref(); check(fm.moveItemAtPathToPathError($(from), $(to), e), e, '无法移动文件：' + from + ' → ' + to); }
  function remove(path) { if (exists(path)) { var e = Ref(); check(fm.removeItemAtPathError($(path), e), e, '无法清理临时文件'); } }
  function read(path) { var e = Ref(), s = $.NSString.stringWithContentsOfFileEncodingError($(path), $.NSUTF8StringEncoding, e); check(s && !s.isNil(), e, '无法读取文件：' + path); return ObjC.unwrap(s); }
  function write(path, text) { var e = Ref(); check($(text).writeToFileAtomicallyEncodingError($(path), true, $.NSUTF8StringEncoding, e), e, '无法写入文件：' + path); }
  var command = args[0] || 'install';
  var rootPath = args[1];
  if (!rootPath || ['install','uninstall','status','check'].indexOf(command) < 0) throw new Error('安装参数无效。');
  var pkg = JSON.parse(read(rootPath + '/package.json'));
  // Test-only override allows validating the installer without touching a real WPS profile.
  var target = args[2] || ObjC.unwrap($.NSHomeDirectory()) + '/Library/Containers/com.kingsoft.wpsoffice.mac/Data/.kingsoft/wps/jsaddons';
  var registryPath = target + '/publish.xml';
  var xml = exists(registryPath) ? read(registryPath) : '<jsplugins/>';
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('publish.xml 包含不支持的 DTD，未修改文件。');
  var parseError = Ref();
  var doc = $.NSXMLDocument.alloc.initWithXMLStringOptionsError($(xml), 0, parseError);
  if (!doc || doc.isNil() || (parseError[0] && !parseError[0].isNil())) throw new Error('publish.xml XML 格式无效，未修改文件：' + registryPath);
  var root = doc.rootElement;
  if (!root || root.isNil() || ObjC.unwrap(root.name) !== 'jsplugins') throw new Error('publish.xml 缺少 jsplugins 根节点，未修改文件。');
  var folder = pkg.name + '_' + pkg.version, destination = target + '/' + folder;
  var payload = ['index.html','main.js','ribbon.xml','js/font-audit-core.js','js/review-rules.js','js/document-review.js','js/submission-audit.js','ui/panel.html','ui/panel.css','ui/panel.js', 'ui/report.js', 'ui/audit-model.js'];
  var ownNodes = [], registrations = [];
  ['jsplugin','jspluginonline'].forEach(function (tag) {
    var nodes = ObjC.unwrap(root.elementsForName($(tag))) || [];
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i], name = node.attributeForName('name');
      if (name && !name.isNil() && ObjC.unwrap(name.stringValue) === pkg.name) {
        ownNodes.push(node); registrations.push(ObjC.unwrap(node.XMLString));
      }
    }
  });
  if (command === 'status') return JSON.stringify({registryPath: registryPath, registrations: registrations, filesPresent: payload.every(function (file) { return exists(destination + '/' + file); })});
  if (command === 'install' || command === 'check') payload.forEach(function (file) { if (!exists(rootPath + '/' + file)) throw new Error('缺少插件文件：' + file); });
  if (command === 'check') return '安装包与注册文件检查通过，尚未修改插件。';
  mkdir(target);
  var stamp = new Date().toISOString().replace(/[:.]/g, '-') + '-' + Math.random().toString(16).slice(2,10);
  var backup = target + '/.font-audit-backups/' + stamp;
  mkdir(backup);
  if (exists(registryPath)) copy(registryPath, backup + '/publish.xml');
  ownNodes.forEach(function (node) { node.detach; });
  function saveRegistry() { write(registryPath, ObjC.unwrap(doc.XMLStringWithOptions($.NSXMLNodePrettyPrint))); }
  if (command === 'uninstall') {
    saveRegistry();
    return '已卸载本插件注册，保留文件与备份。重启 WPS 后生效。\n备份：' + backup;
  }
  var stage = target + '/.font-audit-stage-' + stamp, movedOld = false, installed = false;
  try {
    mkdir(stage);
    payload.forEach(function (file) {
      var output = stage + '/' + file;
      mkdir(output.slice(0, output.lastIndexOf('/'))); copy(rootPath + '/' + file, output);
    });
    write(stage + '/manifest.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<JsPlugin><ApiVersion>1.0.0</ApiVersion><Name>WPS Font Audit</Name><Description>字体审计工作台</Description></JsPlugin>\n');
    if (exists(destination)) { move(destination, backup + '/' + folder); movedOld = true; }
    move(stage, destination); installed = true;
    var plugin = $.NSXMLElement.elementWithName('jsplugin');
    var attributes = {name:pkg.name, type:'wps', url:folder, version:pkg.version, enable:'enable_dev', install:'null'};
    Object.keys(attributes).forEach(function (key) {plugin.addAttribute($.NSXMLNode.attributeWithNameStringValue($(key), $(attributes[key])));});
    root.addChild(plugin); saveRegistry();
  } catch (e) {
    if (installed) remove(destination);
    if (movedOld) move(backup + '/' + folder, destination);
    throw e;
  } finally { remove(stage); }
  return '安装完成。完全退出并重新启动 WPS，打开文字文档后点击“字体审计”。\n无需 Node.js、npm 或本地服务常驻。\n备份：' + backup;
}
