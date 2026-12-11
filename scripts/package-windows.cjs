#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const {PAYLOAD}=require('./install-local.cjs');
const pkg=require('../package.json');
function packageWindows(){
  if(!['darwin','win32'].includes(process.platform))throw Error('Windows package build currently supports macOS and Windows hosts.');
  const root=path.resolve(__dirname,'..'),dist=path.join(root,'dist');
  const name=pkg.name+'-'+pkg.version+'-windows',folder=path.join(dist,name),zip=folder+'.zip';
  fs.mkdirSync(dist,{recursive:true});fs.rmSync(folder,{recursive:true,force:true});
  for(const file of [...PAYLOAD,'scripts/install-windows.ps1','install.cmd','uninstall.cmd','diagnose.cmd']){
    const output=path.join(folder,file);fs.mkdirSync(path.dirname(output),{recursive:true});fs.copyFileSync(path.join(root,file),output);
  }
  fs.writeFileSync(path.join(folder,'package.json'),JSON.stringify({name:pkg.name,version:pkg.version},null,2)+'\n');
  fs.copyFileSync(path.join(root,'docs/role-review.md'),path.join(folder,'角色格式审查指南.md'));
  fs.copyFileSync(path.join(root,'docs/table-alignment-audit.md'),path.join(folder,'表格对齐审计指南.md'));
  fs.copyFileSync(path.join(root,'docs/image-alignment-audit.md'),path.join(folder,'图片对齐审计指南.md'));
  fs.copyFileSync(path.join(root,'docs/review-actions.md'),path.join(folder,'问题高亮与修复指南.md'));
  fs.copyFileSync(path.join(root,'docs/project-requirements.md'),path.join(folder,'项目规则与复核指南.md'));
  fs.copyFileSync(path.join(root,'docs/templates/project-10.2.json'),path.join(folder,'项目10.2示例模板.json'));
  fs.writeFileSync(path.join(folder,'安装与使用说明.txt'),'\ufeff'+fs.readFileSync(path.join(root,'docs/distribution-windows.md'),'utf8').replace(/\r?\n/g,'\r\n'),'utf8');
  fs.rmSync(zip,{force:true});
  if(process.platform==='darwin')execFileSync('/usr/bin/ditto',['-c','-k','--keepParent','--norsrc',folder,zip]);
  else execFileSync('powershell.exe',['-NoLogo','-NoProfile','-Command','Compress-Archive -LiteralPath $env:WPS_AUDIT_PACKAGE_DIR -DestinationPath $env:WPS_AUDIT_PACKAGE_ZIP -CompressionLevel Optimal'],{env:{...process.env,WPS_AUDIT_PACKAGE_DIR:folder,WPS_AUDIT_PACKAGE_ZIP:zip},stdio:'pipe'});
  const checksum=crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex');
  fs.writeFileSync(zip+'.sha256',checksum+'  '+path.basename(zip)+'\n');
  console.log('Windows 分享包：'+zip+'\nSHA-256：'+checksum+'\n大小：'+Math.ceil(fs.statSync(zip).size/1024)+' KB');
  return {folder,zip};
}
if(require.main===module)packageWindows();
module.exports={packageWindows};
