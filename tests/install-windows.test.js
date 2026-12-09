const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const {parseStringPromise}=require('xml2js');
const {PAYLOAD}=require('../scripts/install-local.cjs');
const pkg=require('../package.json');
const binary=process.env.WPS_AUDIT_PWSH||(process.platform==='win32'?'powershell.exe':'pwsh');
const probe=spawnSync(binary,['-NoLogo','-NoProfile','-Command','$PSVersionTable.PSVersion.ToString()'],{encoding:'utf8'});
const options={skip:probe.error?'PowerShell unavailable; set WPS_AUDIT_PWSH to run integration tests':false};
function invoke(action,target,root=path.resolve('.')){
 const r=spawnSync(binary,['-NoLogo','-NoProfile',...(process.platform==='win32'?['-ExecutionPolicy','RemoteSigned']:[]),'-File',path.resolve('scripts/install-windows.ps1'),'-Action',action,'-PackageRoot',root,'-TargetRoot',target],{encoding:'utf8',timeout:30000});
 return {status:r.status,output:r.stdout+r.stderr,error:r.error};
}
function sandbox(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wps-win-中文 空格-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;}
test('standalone Windows installer supports repeated install, Chinese paths, status and non-destructive uninstall',options,async t=>{
 const dir=sandbox(t),target=path.join(dir,'用户 配置');fs.mkdirSync(target);
 const original='<jsplugins><!--keep--><jsplugin name="other" url="other_1"/><jspluginonline name="wps-font-audit" url="http://127.0.0.1:3889"/><extra a="1"/></jsplugins>';
 const registry=path.join(target,'publish.xml');fs.writeFileSync(registry,original);
 for(let i=0;i<2;i++){const r=invoke('install',target);assert.equal(r.status,0,r.output);}
 const data=await parseStringPromise(fs.readFileSync(registry,'utf8'));assert.equal(data.jsplugins.jsplugin.length,2);assert.equal(data.jsplugins.extra[0].$.a,'1');assert.equal(data.jsplugins.jspluginonline,undefined);
 for(const file of PAYLOAD)assert.deepEqual(fs.readFileSync(path.join(target,pkg.name+'_'+pkg.version,file)),fs.readFileSync(file));
 const status=invoke('status',target);assert.equal(status.status,0,status.output);const parsed=JSON.parse(status.output);assert.equal(parsed.registrations[0].filesPresent,true);
 const backups=fs.readdirSync(path.join(target,'.font-audit-backups'));assert.ok(backups.some(b=>fs.readFileSync(path.join(target,'.font-audit-backups',b,'publish.xml'),'utf8')===original));
 const r=invoke('uninstall',target);assert.equal(r.status,0,r.output);
 const after=await parseStringPromise(fs.readFileSync(registry,'utf8'));assert.equal(after.jsplugins.jsplugin.length,1);assert.equal(after.jsplugins.jsplugin[0].$.name,'other');assert.ok(fs.existsSync(path.join(target,pkg.name+'_'+pkg.version)));
});
test('Windows installer creates first registration and read-only status does not create directories',options,t=>{
 const dir=sandbox(t),target=path.join(dir,'fresh');const status=invoke('status',target);assert.equal(status.status,0,status.output);assert.equal(fs.existsSync(target),false);
 const install=invoke('install',target);assert.equal(install.status,0,install.output);assert.ok(fs.existsSync(path.join(target,'publish.xml')));
});
test('Windows installer refuses malformed XML, DTD and wrong roots without changing original files',options,t=>{
 const dir=sandbox(t);
 for(const [i,xml] of ['<broken','<!DOCTYPE jsplugins [<!ENTITY x "unsafe">]><jsplugins/>','<wrong/>','<jsplugins xmlns="test"/>'].entries()){
  const target=path.join(dir,String(i));fs.mkdirSync(target);fs.writeFileSync(path.join(target,'publish.xml'),xml);
  const r=invoke('install',target);assert.notEqual(r.status,0,r.output);assert.equal(fs.readFileSync(path.join(target,'publish.xml'),'utf8'),xml);assert.equal(fs.existsSync(path.join(target,pkg.name+'_'+pkg.version)),false);
 }
});
test('Windows installer checks package completeness before touching target',options,t=>{
 const dir=sandbox(t),root=path.join(dir,'incomplete'),target=path.join(dir,'untouched');fs.mkdirSync(root);fs.writeFileSync(path.join(root,'package.json'),JSON.stringify({name:pkg.name,version:pkg.version}));
 const r=invoke('install',target,root);assert.notEqual(r.status,0,r.output);assert.match(r.output,/Missing plugin file/);assert.equal(fs.existsSync(target),false);
});
test('Windows wrappers use process-only RemoteSigned, retain policy diagnostics and never set persistent policy',()=>{
 for(const file of ['install.cmd','uninstall.cmd','diagnose.cmd']){
  const bytes=fs.readFileSync(file);assert.ok(bytes.includes(Buffer.from('\r\n')));const s=bytes.toString('ascii');assert.match(s,/DisableDelayedExpansion/);assert.match(s,/-File "%package_dir%scripts\\install-windows.ps1"/);assert.match(s,/log_file/);assert.match(s,/-ExecutionPolicy RemoteSigned -File/);assert.match(s,/Get-ExecutionPolicy -List/);assert.doesNotMatch(s,/-ExecutionPolicy\s+(Bypass|Unrestricted)|Set-ExecutionPolicy|taskkill/i);
 }
 assert.ok(fs.readFileSync('scripts/install-windows.ps1').subarray(0,3).equals(Buffer.from([239,187,191])));
});

test('Windows failed registry replacement restores the previous runtime directory',{...options,skip:options.skip||process.platform!=='win32'},t=>{
 const dir=sandbox(t),target=path.join(dir,'rollback');let r=invoke('install',target);assert.equal(r.status,0,r.output);
 const registry=path.join(target,'publish.xml'),original=fs.readFileSync(registry),main=path.join(target,pkg.name+'_'+pkg.version,'main.js');
 fs.writeFileSync(main,'previous runtime marker');fs.chmodSync(registry,0o444);
 try{r=invoke('install',target);assert.notEqual(r.status,0,r.output);assert.deepEqual(fs.readFileSync(registry),original);assert.equal(fs.readFileSync(main,'utf8'),'previous runtime marker');}
 finally{fs.chmodSync(registry,0o666);}
});

test('process classification allows helpers and windowless engines but blocks visible or unreadable editors',options,()=>{
 const script=`
 Set-StrictMode -Version Latest
 $tokens=$null; $errors=$null
 $ast=[System.Management.Automation.Language.Parser]::ParseFile($env:WPS_AUDIT_INSTALLER,[ref]$tokens,[ref]$errors)
 if($errors.Count -gt 0){throw 'Installer parse errors'}
 $fn=$ast.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-WpsProcessState'},$true)
 . ([scriptblock]::Create($fn.Extent.Text))
 $samples=@(
 [pscustomobject]@{ProcessName='wpsappext3';Id=1;MainWindowHandle=123;MainWindowTitle='helper'},
 [pscustomobject]@{ProcessName='wpscloudsvr';Id=2;MainWindowHandle=0;MainWindowTitle=''},
 [pscustomobject]@{ProcessName='wps';Id=3;MainWindowHandle=0;MainWindowTitle=''},
 [pscustomobject]@{ProcessName='wps';Id=4;MainWindowHandle=456;MainWindowTitle='Document'},
 [pscustomobject]@{ProcessName='et';Id=5;MainWindowHandle=0;MainWindowTitle='Sheet'},
 [pscustomobject]@{ProcessName='wpp';Id=6}
 )
 @(Get-WpsProcessState $samples) | ConvertTo-Json -Depth 5
 `;
 const r=spawnSync(binary,['-NoLogo','-NoProfile','-Command',script],{encoding:'utf8',env:{...process.env,WPS_AUDIT_INSTALLER:path.resolve('scripts/install-windows.ps1')}});
 assert.equal(r.status,0,r.stdout+r.stderr);const entries=JSON.parse(r.stdout);
 assert.deepEqual(entries.map(p=>p.blocksInstall),[false,false,false,true,true,true]);
 assert.equal(entries[0].kind,'background-service');assert.equal(entries[2].kind,'editor');assert.equal(entries[5].inspectionFailed,true);
});
