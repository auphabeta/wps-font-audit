#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {parseStringPromise, Builder} = require('xml2js');
const ROOT = path.resolve(__dirname, '..');
const pkg = require('../package.json');
const PAYLOAD = ['index.html', 'main.js', 'ribbon.xml', 'js/font-audit-core.js','js/review-rules.js','js/document-review.js','js/submission-audit.js', 'ui/panel.html', 'ui/panel.css', 'ui/panel.js', 'ui/report.js', 'ui/audit-model.js'];

function addonsPath(platform = process.platform, home = os.homedir(), env = process.env) {
  if (platform === 'darwin') return path.posix.join(home, 'Library/Containers/com.kingsoft.wpsoffice.mac/Data/.kingsoft/wps/jsaddons');
  if (platform === 'win32') return path.win32.join(env.APPDATA || path.win32.join(home, 'AppData', 'Roaming'), 'kingsoft', 'wps', 'jsaddons');
  throw new Error('此安装脚本当前仅支持 macOS 和 Windows。');
}

async function readRegistry(filename) {
  if (!fs.existsSync(filename)) return {jsplugins:{}};
  const source = fs.readFileSync(filename, 'utf8');
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw Error('publish.xml 包含不支持的 DTD，未修改文件。');
  const data = await parseStringPromise(source);
  if (!data || !Object.hasOwn(data, 'jsplugins')) throw new Error('publish.xml 缺少 jsplugins 根节点，未修改任何文件。');
  if (data.jsplugins === '') data.jsplugins = {};
  if (!data.jsplugins || typeof data.jsplugins !== 'object') throw new Error('publish.xml 格式无效。');
  return data;
}

function removeOwnEntries(registry) {
  for (const tag of ['jsplugin', 'jspluginonline']) {
    if (!registry.jsplugins[tag]) continue;
    registry.jsplugins[tag] = registry.jsplugins[tag].filter(entry => !(entry.$ && entry.$.name === pkg.name));
    if (!registry.jsplugins[tag].length) delete registry.jsplugins[tag];
  }
}

function writeRegistry(filename, registry) {
  const tmp = filename + '.font-audit-tmp';
  try {
    fs.writeFileSync(tmp, new Builder().buildObject(registry), 'utf8');
    fs.renameSync(tmp, filename);
  } finally { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); }
}

async function manage(command, target = addonsPath()) {
  const registryPath = path.join(target, 'publish.xml');
  const registry = await readRegistry(registryPath);
  const folderName = pkg.name + '_' + pkg.version;
  const destination = path.join(target, folderName);
  if (command === 'status') {
    const offline = (registry.jsplugins.jsplugin || []).filter(item => item.$ && item.$.name === pkg.name).map(item => item.$);
    const online = (registry.jsplugins.jspluginonline || []).filter(item => item.$ && item.$.name === pkg.name).map(item => item.$);
    return {registryPath, offline, online, filesPresent: offline.length > 0 && offline.every(item => PAYLOAD.every(file => fs.existsSync(path.join(target, item.url, file))))};
  }
  if (!['install', 'uninstall'].includes(command)) throw new Error('用法：node scripts/install-local.cjs install|status|uninstall');
  if (command === 'install') for (const file of PAYLOAD) if (!fs.existsSync(path.join(ROOT, file))) throw new Error('缺少插件文件：' + file);
  fs.mkdirSync(target, {recursive:true});
  const stamp = new Date().toISOString().replace(/[:.]/g, '-') + '-' + process.pid + '-' + Math.random().toString(16).slice(2, 8);
  const backup = path.join(target, '.font-audit-backups', stamp);
  fs.mkdirSync(backup, {recursive:true});
  if (fs.existsSync(registryPath)) fs.copyFileSync(registryPath, path.join(backup, 'publish.xml'));
  removeOwnEntries(registry);
  if (command === 'uninstall') {
    writeRegistry(registryPath, registry);
    return {command, registryPath, backup, message:'已移除本插件注册，保留安装文件及备份。重启 WPS 后生效。'};
  }
  const stage = path.join(target, '.font-audit-stage-' + stamp);
  let movedOld = false, installed = false;
  try {
    fs.mkdirSync(stage);
    for (const file of PAYLOAD) {
      const output = path.join(stage, file);
      fs.mkdirSync(path.dirname(output), {recursive:true});
      fs.copyFileSync(path.join(ROOT, file), output);
    }
    fs.writeFileSync(path.join(stage, 'manifest.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<JsPlugin><ApiVersion>1.0.0</ApiVersion><Name>WPS Font Audit</Name><Description>字体审计工作台</Description></JsPlugin>\n');
    if (fs.existsSync(destination)) {
      fs.renameSync(destination, path.join(backup, folderName));
      movedOld = true;
    }
    fs.renameSync(stage, destination);
    installed = true;
    registry.jsplugins.jsplugin = registry.jsplugins.jsplugin || [];
    registry.jsplugins.jsplugin.push({$:{name:pkg.name, type:'wps', url:folderName, version:pkg.version, enable:'enable_dev', install:'null'}});
    writeRegistry(registryPath, registry);
  } catch (error) {
    if (installed) fs.rmSync(destination, {recursive:true});
    if (movedOld) fs.renameSync(path.join(backup, folderName), destination);
    throw error;
  } finally {if (fs.existsSync(stage)) fs.rmSync(stage, {recursive:true});}
  return {command, destination, registryPath, backup, message:'离线安装完成。保存文档并完全退出 WPS，重新启动后自动加载；无需 Node、npm 或本地 Web 服务常驻。'};
}

if (require.main === module && process.platform === 'win32') {
  const result = require('node:child_process').spawnSync('powershell.exe', ['-NoLogo', '-NoProfile', '-ExecutionPolicy', 'RemoteSigned', '-File', path.join(ROOT, 'scripts/install-windows.ps1'), '-Action', process.argv[2] || 'install', '-PackageRoot', ROOT], {stdio:'inherit'});
  if(result.error)console.error(result.error.message);
  process.exitCode = result.status == null ? 1 : result.status;
} else if (require.main === module) {
  manage(process.argv[2] || 'install').then(result => console.log(JSON.stringify(result, null, 2))).catch(error => {console.error('安装操作失败：' + error.message);if(['EPERM','EACCES'].includes(error.code)){console.error(process.platform === 'win32' ? '无法访问当前用户的 WPS 插件目录。请退出 WPS，确认使用同一 Windows 用户，并检查安全软件或企业权限策略；不要删除其他插件配置。' : '当前进程无法访问 WPS 插件目录。未修改系统权限。请检查系统设置 → 隐私与安全 → 文件与文件夹 → ChatGPT → WPS Office；请勿使用 chmod 777 或删除 WPS 配置。');} process.exitCode=1;});
}
module.exports = {manage, addonsPath, PAYLOAD};
