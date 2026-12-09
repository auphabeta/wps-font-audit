const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {execFileSync}=require('node:child_process');
const {parseStringPromise}=require('xml2js');
const {PAYLOAD}=require('../scripts/install-local.cjs');
const pkg=require('../package.json');
const installer=path.resolve('scripts/install-macos.js');
function run(command,root,target){return execFileSync('/usr/bin/osascript',['-l','JavaScript',installer,command,root,target],{encoding:'utf8',stdio:['ignore','pipe','pipe']});}
const mac={skip:process.platform!=='darwin'};
test('standalone Mac installer preserves other plugins and supports repeat install and uninstall',mac,async()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'font-audit-share-'));
  try{
    const target=path.join(temp,'用户 配置');fs.mkdirSync(target);
    fs.writeFileSync(path.join(target,'publish.xml'),'<jsplugins><jsplugin name="other" url="keep"/><jspluginonline name="wps-font-audit" url="http://127.0.0.1:3889"/><extra value="kept"/></jsplugins>');
    const root=path.resolve('.');run('install',root,target);run('install',root,target);
    const parsed=await parseStringPromise(fs.readFileSync(path.join(target,'publish.xml'),'utf8'));
    assert.equal(parsed.jsplugins.jsplugin.length,2);
    assert.equal(parsed.jsplugins.jsplugin[0].$.name,'other');assert.equal(parsed.jsplugins.extra[0].$.value,'kept');
    assert.equal(parsed.jsplugins.jspluginonline,undefined);
    const dest=path.join(target,pkg.name+'_'+pkg.version);
    for(const file of PAYLOAD) assert.equal(fs.readFileSync(path.join(dest,file),'utf8'),fs.readFileSync(file,'utf8'));
    assert.equal(JSON.parse(run('status',root,target)).filesPresent,true);
    run('uninstall',root,target);
    const remaining=await parseStringPromise(fs.readFileSync(path.join(target,'publish.xml'),'utf8'));
    assert.equal(remaining.jsplugins.jsplugin.length,1);assert.equal(remaining.jsplugins.jsplugin[0].$.name,'other');
    assert.ok(fs.existsSync(path.join(dest,'main.js')));
    assert.ok(fs.readdirSync(path.join(target,'.font-audit-backups')).length>=3);
  }finally{fs.rmSync(temp,{recursive:true,force:true});}
});
test('standalone installer refuses invalid XML and DTD without changing files',mac,()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'font-audit-share-'));
  try{
    for(const xml of ['<jsplugins><broken>','<wrong/>','<!DOCTYPE jsplugins [<!ENTITY x "test">]><jsplugins/>']){
      fs.writeFileSync(path.join(temp,'publish.xml'),xml);
      assert.throws(()=>run('install',path.resolve('.'),temp));
      assert.equal(fs.readFileSync(path.join(temp,'publish.xml'),'utf8'),xml);
      assert.deepEqual(fs.readdirSync(temp),['publish.xml']);
    }
  }finally{fs.rmSync(temp,{recursive:true,force:true});}
});
test('standalone installer checks payload before touching the destination',mac,()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'font-audit-share-'));
  try{
    const root=path.join(temp,'不完整的安装包');fs.mkdirSync(root);fs.copyFileSync('package.json',path.join(root,'package.json'));
    const target=path.join(temp,'profile');assert.throws(()=>run('install',root,target));assert.equal(fs.existsSync(target),false);
  }finally{fs.rmSync(temp,{recursive:true,force:true});}
});

test('command entry logs missing payload with a nonzero exit code',mac,()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'font-audit-command-'));
  try{
    const command=path.join(temp,'install.command');fs.copyFileSync('install.command',command);
    let error;try{execFileSync('/bin/zsh',[command],{input:'\n',encoding:'utf8'});}catch(e){error=e;}
    assert.equal(error.status,2);
    const log=fs.readFileSync(path.join(temp,'install.log'),'utf8');
    assert.match(log,/安装包不完整/);assert.match(log,/退出码：2/);assert.match(log,/ProductVersion/);
    assert.match(error.stdout,/完整日志/);
  }finally{fs.rmSync(temp,{recursive:true,force:true});}
});

test('command entry records even an installer that exits silently',mac,()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'font-audit-command-'));
  try{
    fs.copyFileSync('install.command',path.join(temp,'install.command'));
    fs.writeFileSync(path.join(temp,'package.json'),'{}');fs.mkdirSync(path.join(temp,'scripts'));
    fs.writeFileSync(path.join(temp,'scripts/install-macos.js'),"ObjC.import('stdlib');function run(){ $.exit(7); }");
    let error;try{execFileSync('/bin/zsh',[path.join(temp,'install.command')],{input:'\n',encoding:'utf8'});}catch(e){error=e;}
    assert.equal(error.status,7);
    assert.match(fs.readFileSync(path.join(temp,'install.log'),'utf8'),/退出码：7/);
    assert.match(error.stdout,/原因仍需诊断/);
  }finally{fs.rmSync(temp,{recursive:true,force:true});}
});

test('reinstall checks package before uninstall and stops after a failed phase',mac,()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'wps-reinstall-'));
 try{
  fs.mkdirSync(path.join(temp,'scripts'));fs.writeFileSync(path.join(temp,'package.json'),'{}');fs.copyFileSync('reinstall.command',path.join(temp,'reinstall.command'));
  const stub="ObjC.import('Foundation');ObjC.import('stdlib');function run(a){var p=a[1]+'/steps.txt';var old=$.NSString.stringWithContentsOfFileEncodingError($(p),$.NSUTF8StringEncoding,null);var s=old&&!old.isNil()?ObjC.unwrap(old):'';$(s+a[0]+'\\n').writeToFileAtomicallyEncodingError($(p),true,$.NSUTF8StringEncoding,null);if(a[0]==='uninstall')$.exit(7);}";
  fs.writeFileSync(path.join(temp,'scripts/install-macos.js'),stub);
  assert.throws(()=>execFileSync('/bin/zsh',[path.join(temp,'reinstall.command')],{input:'\n',encoding:'utf8'}));
  assert.equal(fs.readFileSync(path.join(temp,'steps.txt'),'utf8'),'check\nuninstall\n');assert.match(fs.readFileSync(path.join(temp,'reinstall.log'),'utf8'),/失败阶段：uninstall/);
  fs.writeFileSync(path.join(temp,'steps.txt'),'');fs.writeFileSync(path.join(temp,'scripts/install-macos.js'),stub.replace("if(a[0]==='uninstall')$.exit(7);",''));
  execFileSync('/bin/zsh',[path.join(temp,'reinstall.command')],{input:'\n',encoding:'utf8'});assert.equal(fs.readFileSync(path.join(temp,'steps.txt'),'utf8'),'check\nuninstall\ninstall\n');
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
});
