#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {execFileSync} = require('node:child_process');
const {PAYLOAD} = require('./install-local.cjs');
const pkg = require('../package.json');
if (process.platform !== 'darwin') throw Error('Mac 分享包请在 macOS 上构建（使用系统 ditto 保留文件权限）。');
const root = path.resolve(__dirname, '..'), dist = path.join(root, 'dist');
const name = pkg.name + '-' + pkg.version + '-macos', folder = path.join(dist, name);
fs.mkdirSync(dist, {recursive:true});
fs.rmSync(folder, {recursive:true,force:true});
for (const file of [...PAYLOAD,'scripts/install-macos.js','install.command','uninstall.command','reinstall.command']) {
  const output = path.join(folder, file);
  fs.mkdirSync(path.dirname(output),{recursive:true});
  fs.copyFileSync(path.join(root,file),output);
}
for (const file of ['install.command','uninstall.command','reinstall.command']) fs.chmodSync(path.join(folder,file),0o755);
fs.writeFileSync(path.join(folder,'package.json'),JSON.stringify({name:pkg.name,version:pkg.version},null,2)+'\n');
fs.copyFileSync(path.join(root,'docs/distribution-macos.md'),path.join(folder,'安装与使用说明.md'));
fs.copyFileSync(path.join(root,'docs/role-review.md'),path.join(folder,'角色格式审查指南.md'));
fs.copyFileSync(path.join(root,'docs/table-alignment-audit.md'),path.join(folder,'表格对齐审计指南.md'));
  fs.copyFileSync(path.join(root,'docs/image-alignment-audit.md'),path.join(folder,'图片对齐审计指南.md'));
  fs.copyFileSync(path.join(root,'docs/review-actions.md'),path.join(folder,'问题高亮与修复指南.md'));
  fs.copyFileSync(path.join(root,'docs/project-requirements.md'),path.join(folder,'项目规则与复核指南.md'));
  fs.copyFileSync(path.join(root,'docs/templates/project-10.2.json'),path.join(folder,'项目10.2示例模板.json'));
const zip = folder + '.zip';
fs.rmSync(zip,{force:true});
execFileSync('/usr/bin/ditto',['-c','-k','--keepParent','--norsrc',folder,zip]);
const checksum = crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex');
fs.writeFileSync(zip+'.sha256',checksum+'  '+path.basename(zip)+'\n');
console.log('分享包：'+zip+'\nSHA-256：'+checksum+'\n大小：'+Math.ceil(fs.statSync(zip).size/1024)+' KB');
