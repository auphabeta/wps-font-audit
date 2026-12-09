#!/usr/bin/env node
'use strict';
const path=require('node:path');
const {execFileSync}=require('node:child_process');
// The Mac archive preserves executable permissions using system ditto.
if(process.platform!=='darwin')throw Error('双平台离线包请在 macOS 构建；Windows 可单独运行 npm run package:win。');
for(const script of ['package-macos.cjs','package-windows.cjs']){
  execFileSync(process.execPath,[path.join(__dirname,script)],{stdio:'inherit'});
}
