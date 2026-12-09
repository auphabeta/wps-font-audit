const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const {packageWindows}=require('../scripts/package-windows.cjs');
const {PAYLOAD}=require('../scripts/install-local.cjs');
test('Windows package contains standalone payload and wrappers with matching checksum',{skip:!['darwin','win32'].includes(process.platform)},()=>{
 const {folder,zip}=packageWindows(),base=path.basename(folder);
 for(const file of [...PAYLOAD,'scripts/install-windows.ps1','install.cmd','uninstall.cmd','diagnose.cmd','安装与使用说明.txt'])assert.ok(fs.existsSync(path.join(folder,file)),file);
 assert.equal(fs.existsSync(path.join(folder,'node_modules')),false);
 assert.equal(fs.existsSync(path.join(folder,'install.command')),false);
 const checksum=crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex');assert.ok(fs.readFileSync(zip+'.sha256','utf8').startsWith(checksum+'  '));
 let entries;
 if(process.platform==='darwin')entries=execFileSync('/usr/bin/unzip',['-Z1',zip],{encoding:'utf8'});
 else entries=execFileSync('powershell.exe',['-NoProfile','-Command','Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[System.IO.Compression.ZipFile]::OpenRead($env:WPS_AUDIT_TEST_ZIP); try { $z.Entries.FullName } finally { $z.Dispose() }'],{encoding:'utf8',env:{...process.env,WPS_AUDIT_TEST_ZIP:zip}});
 for(const file of [...PAYLOAD,'scripts/install-windows.ps1','install.cmd','uninstall.cmd','diagnose.cmd'])assert.ok(entries.includes(base+'/'+file),file);
});
