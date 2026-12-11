const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
function panel(storage = new Map(), host = 'wps', reviewApi = null) {
  const elements = {};
  for (const match of fs.readFileSync('ui/panel.html','utf8').matchAll(/\bid="([^"]+)"/g)) {
    elements[match[1]] = {textContent:'',innerHTML:'',value:'',disabled:false,hidden:false,style:{},events:{},addEventListener(name,fn){this.events[name]=fn;}};
  }
  elements.sortOrder.value='characters';
  const calls=[];
  const dismissTimers=[];
  const uiTimeout=(fn,ms)=>{if(ms===2000){const timer={fn,active:true};dismissTimers.push(timer);return timer;}return setTimeout(fn,ms);};
  const uiClearTimeout=timer=>{if(timer && timer.fn)timer.active=false;else clearTimeout(timer);};
  let scans=0;
  const bodyClasses=new Set();
  const document={getElementById:id=>elements[id],body:{classList:{add(c){bodyClasses.add(c);},toggle(c,force){if(force===undefined){if(bodyClasses.has(c))bodyClasses.delete(c);else bodyClasses.add(c);}else if(force)bodyClasses.add(c);else bodyClasses.delete(c);}}}};
  const winEvents={};
  const window={location:{hash:'#taskpane',search:''},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},addEventListener(name,fn){winEvents[name]=fn;},FontAudit:{VERSION:require("../package.json").version,
    async scan(){scans++;return {host:host,documentName:'sample',totalCharacters:4,totalLocations:1,warnings:[],fonts:[{name:'Arial',characters:4,occurrences:1,samples:['Test'],locations:[{component:'wps',start:0,end:4,sample:'Test'}]},{name:'宋体',characters:2,occurrences:1,samples:['示例'],locations:[]}]};},
    async highlightFont(name,options){calls.push({name,index:options.colorIndex});return {applied:1};},
    async replaceFont(source,target,options){options.onProgress({phase:'replace',percent:75,completed:1,total:2,elapsedMs:5000});options.onProgress({phase:'complete',percent:100,completed:1,total:1,elapsedMs:6000});calls.push({source,target});return {source,target,replaced:1,result:{host:'wps',documentName:'sample',totalCharacters:6,totalLocations:1,warnings:[],fonts:[{name:target,characters:6,occurrences:1,samples:['Test'],locations:[]}]}};},
    async undoFontReplacement(){calls.push({undo:true});return {restored:1};},
    async clearHighlight(){return {cleared:1};}
  }};
  window.DocumentReview=reviewApi;
  window.DocumentAudit={async scan(){return {documentName:'sample',items:[{key:'size',status:'complete',rows:[{value:'字号: 12',values:{Size:12},count:3,locations:[{start:0,end:4,label:'正文'}],partial:false}]}]};},async locate(){}};
  vm.runInNewContext(fs.readFileSync('js/review-rules.js','utf8'),{window});
  vm.runInNewContext(fs.readFileSync('ui/audit-model.js','utf8'),{window});
  vm.runInNewContext(fs.readFileSync('ui/panel.js','utf8'),{window,document,setTimeout:uiTimeout,clearTimeout:uiClearTimeout,setInterval,clearInterval,console});
  const choose = (element,attribute,value)=>elements[element].events.click({target:{closest(selector){return selector==='['+attribute+']'?{getAttribute:key=>key===attribute?value:null}:null;}}});
  return {window,winEvents,elements,storage,calls,choose,bodyClasses,api:window.FontAudit,formats:window.DocumentAudit,flushDismiss(){dismissTimers.forEach(t=>{if(t.active){t.active=false;t.fn();}});},get scans(){return scans;}};
}
test('color palette initializes, persists preference and sends selected index to native marking',async()=>{
  const f=panel();
  assert.equal(f.elements.colorName.textContent,'黄色');
  assert.equal(f.elements.pluginVersion.textContent,'v'+require('../package.json').version);
  assert.equal((f.elements.colorOptions.innerHTML.match(/class="color-swatch"/g)||[]).length,16);
  await f.elements.btnScan.events.click();
  f.choose('fontList','data-font','Arial');
  f.choose('colorOptions','data-color','5');
  assert.equal(f.elements.colorName.textContent,'粉红色');
  f.elements.btnHighlight.events.click();
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.deepEqual(f.calls,[{name:'Arial',index:5}]);
  assert.match(f.elements.status.textContent,/粉红色/);
  const reopened=panel(f.storage);
  assert.equal(reopened.elements.colorName.textContent,'粉红色');
});


test('font replacement requires selection, target and explicit inline confirmation',async()=>{
  const f=panel();assert.equal(f.elements.btnReplace.disabled,true);
  await f.elements.btnScan.events.click();f.choose('fontList','data-font','Arial');
  f.elements.targetFont.value='Arial';f.elements.targetFont.events.change();assert.equal(f.elements.btnReplace.disabled,true);
  f.elements.targetFont.value='宋体';f.elements.targetFont.events.change();assert.equal(f.elements.btnReplace.disabled,false);
  f.elements.btnReplace.events.click();assert.equal(f.elements.replaceConfirm.hidden,false);assert.match(f.elements.replaceSummary.textContent,/Arial.*宋体/);
  assert.equal(f.calls.length,0);
  f.elements.btnReplaceCancel.events.click();assert.equal(f.elements.replaceConfirm.hidden,true);
  await f.elements.btnReplaceConfirm.events.click();assert.equal(f.calls.length,0);
  f.elements.btnReplace.events.click();await f.elements.btnReplaceConfirm.events.click();
  assert.deepEqual(f.calls,[{source:'Arial',target:'宋体'}]);assert.equal(f.elements.replaceConfirm.hidden,true);
  assert.match(f.elements.status.textContent,/已将/);
  assert.equal(f.elements.replaceProgress.hidden,false);assert.equal(f.elements.replaceProgressBar.value,100);assert.match(f.elements.replaceProgressTitle.textContent,/替换完成/);
  f.flushDismiss();assert.equal(f.elements.replaceProgress.hidden,true);
  assert.equal(f.scans,1);assert.equal(f.elements.sumFonts.textContent,'1');assert.equal(f.elements.selectedName.textContent,'宋体');
  await f.elements.btnUndoReplace.events.click();assert.deepEqual(f.calls[1],{undo:true});assert.match(f.elements.status.textContent,/已撤销/);
});

test('changing font or target cancels pending replacement; non-Word host disables replacement',async()=>{
  const f=panel();await f.elements.btnScan.events.click();f.choose('fontList','data-font','Arial');
  f.elements.targetFont.value='宋体';f.elements.targetFont.events.change();f.elements.btnReplace.events.click();
  f.elements.targetFont.value='黑体';f.elements.targetFont.events.change();assert.equal(f.elements.replaceConfirm.hidden,true);
  f.elements.btnReplace.events.click();f.choose('fontList','data-font','Arial');assert.equal(f.elements.replaceConfirm.hidden,true);
  const ppt=panel(new Map(),'wpp');await ppt.elements.btnScan.events.click();ppt.choose('fontList','data-font','Arial');
  ppt.elements.targetFont.value='宋体';ppt.elements.targetFont.events.change();assert.equal(ppt.elements.btnReplace.disabled,true);
});


test('replacement dropdown only includes other scanned document fonts',async()=>{
  const f=panel();await f.elements.btnScan.events.click();f.choose('fontList','data-font','Arial');
  assert.match(f.elements.targetFont.innerHTML,/<option value="宋体">宋体<\/option>/);
  assert.doesNotMatch(f.elements.targetFont.innerHTML,/<option value="Arial"|黑体|Times New Roman/);
  f.elements.targetFont.value='黑体';f.elements.targetFont.events.change();assert.equal(f.elements.btnReplace.disabled,true);
  f.elements.targetFont.value='宋体';f.elements.targetFont.events.change();assert.equal(f.elements.btnReplace.disabled,false);
  f.choose('fontList','data-font','宋体');assert.equal(f.elements.targetFont.value,'');
  assert.doesNotMatch(f.elements.targetFont.innerHTML,/<option value="宋体"/);
  assert.match(f.elements.targetFont.innerHTML,/<option value="Arial"/);
});

test('failed replacement keeps its popup until dismissed',async()=>{
  const f=panel();await f.elements.btnScan.events.click();f.choose('fontList','data-font','Arial');
  f.elements.targetFont.value='宋体';f.elements.targetFont.events.change();f.elements.btnReplace.events.click();
  f.api.replaceFont=async()=>{throw Error('写入失败');};
  await f.elements.btnReplaceConfirm.events.click();
  f.flushDismiss();assert.equal(f.elements.replaceProgress.hidden,false);
  assert.equal(f.elements.btnDismissProgress.hidden,false);assert.match(f.elements.replaceProgressDetail.textContent,/写入失败/);
  f.elements.btnDismissProgress.events.click();assert.equal(f.elements.replaceProgress.hidden,true);
});

test('in-page target font picker avoids native select popup and enables replacement immediately',async()=>{
  const f=panel();await f.elements.btnScan.events.click();f.choose('fontList','data-font','Arial');
  assert.equal(f.elements.targetFontTrigger.disabled,false);
  assert.equal(f.elements.targetFontMenu.hidden,true);
  f.elements.targetFontTrigger.events.click();
  assert.equal(f.elements.targetFontMenu.hidden,false);
  assert.match(f.elements.targetFontMenu.innerHTML,/data-target-font="宋体"/);
  assert.doesNotMatch(f.elements.targetFontMenu.innerHTML,/data-target-font="Arial"/);
  f.choose('targetFontMenu','data-target-font','宋体');
  assert.equal(f.elements.targetFontMenu.hidden,true);
  assert.equal(f.elements.targetFont.value,'宋体');
  assert.equal(f.elements.targetFontTrigger.textContent,'宋体');
  assert.equal(f.elements.btnReplace.disabled,false);
});


test('audit settings persist, gate scan and retain results with a configuration warning', async()=>{
  const storage = new Map(), f = panel(storage);
  await f.elements.btnScan.events.click();
  f.elements.btnSettings.events.click();
  assert.match(f.elements.auditOptions.innerHTML, /data-audit="size">/);
  f.elements.auditOptions.events.change({target:{getAttribute:()=> 'font',checked:false}});
  f.elements.btnSettingsSave.events.click();
  assert.equal(f.elements.btnScan.disabled,true);
  assert.match(f.elements.configNotice.textContent,/旧配置/);
  assert.match(f.elements.fontList.innerHTML,/Arial/);
  const reopened = panel(storage);
  assert.equal(reopened.elements.btnScan.disabled,true);
  reopened.elements.btnSettings.events.click();
  reopened.elements.btnSettingsDefault.events.click();
  reopened.elements.btnSettingsCancel.events.click();
  assert.equal(reopened.elements.btnScan.disabled,true);
  reopened.elements.btnSettings.events.click();
  reopened.elements.btnSettingsDefault.events.click();
  reopened.elements.btnSettingsSave.events.click();
  assert.equal(reopened.elements.btnScan.disabled,false);
  await reopened.elements.btnScan.events.click();
  assert.equal(reopened.elements.configNotice.hidden,true);
});

test('invalid settings fall back safely and failed persistence leaves settings open',()=>{
  const storage = new Map([['font-audit-settings-v1','{"version":1,"font":"false"}']]);
  const f = panel(storage);
  assert.equal(f.elements.btnScan.disabled,false);
  f.elements.btnSettings.events.click();
  storage.set = ()=>{throw Error('quota');};
  f.elements.btnSettingsSave.events.click();
  assert.equal(f.elements.settingsPanel.hidden,false);
  assert.match(f.elements.settingsMessage.textContent,/无法保存/);
});

test('report export is enabled only after completed scan and invalidated by replacement',async()=>{
 const f=panel();assert.equal(f.elements.btnReport.disabled,true);
 await f.elements.btnScan.events.click();assert.equal(f.elements.btnReport.disabled,false);
 f.choose('fontList','data-font','Arial');f.elements.targetFont.value='宋体';f.elements.targetFont.events.change();f.elements.btnReplace.events.click();
 await f.elements.btnReplaceConfirm.events.click();assert.equal(f.elements.btnReport.disabled,true);
});

test('category navigation hides font workspace and renders normalized, searchable format results',async()=>{
 const f=panel(new Map([['font-audit-settings-v1',JSON.stringify({version:1,font:true,size:true})]]));
 assert.equal(f.elements.fontWorkspace.hidden,true);
 await f.elements.btnScan.events.click();
 assert.equal(f.elements.countDone.textContent,2);
 f.choose('categoryNav','data-audit-nav','size');assert.equal(f.elements.fontWorkspace.hidden,true);
 assert.match(f.elements.formatResults.innerHTML,/小四（12 磅）/);assert.match(f.elements.formatResults.innerHTML,/查看原始属性/);
 f.elements.formatResults.events.input({target:{id:'formatSearch',value:'不匹配',selectionStart:3}});assert.match(f.elements.formatResults.innerHTML,/没有匹配结果/);
 f.choose('categoryNav','data-audit-nav','font');assert.equal(f.elements.fontWorkspace.hidden,false);assert.equal(f.elements.formatResults.hidden,true);
});
test('invalid manual rules do not save and valid allowed alternatives persist for the next scan',async()=>{
 const f=panel();f.elements.btnSettings.events.click();f.elements.ruleMode.value='rules';f.elements.ruleSizes.value='小四';f.elements.btnSettingsSave.events.click();
 assert.match(f.elements.settingsMessage.textContent,/允许字号/);assert.equal(f.storage.has('font-audit-settings-v1'),false);
 f.elements.ruleSizes.value='12, 16';f.elements.ruleFonts.value='宋体';f.elements.btnSettingsSave.events.click();
 assert.equal(f.elements.settingsPanel.hidden,true);
 await f.elements.btnScan.events.click();assert.match(f.elements.fontList.innerHTML,/不符合/);
 const next=panel(f.storage);next.elements.btnSettings.events.click();assert.equal(next.elements.ruleSizes.value,'12, 16');
});
test('report dialog defaults to hidden private content and supports cancellation',async()=>{
 const f=panel();await f.elements.btnScan.events.click();f.elements.btnReport.events.click();
 assert.equal(f.elements.reportOptions.hidden,false);assert.equal(f.elements.reportIncludeMetadata,undefined);assert.equal(f.elements.reportIncludeSamples,undefined);
 f.elements.btnReportCancel.events.click();assert.equal(f.elements.reportOptions.hidden,true);
});
test('format failure retains completed font results and enables an explicitly partial report',async()=>{
 const f=panel(new Map([['font-audit-settings-v1',JSON.stringify({version:1,font:true,size:true})]]));
 f.formats.scan=async()=>{throw Error('读取失败');};await f.elements.btnScan.events.click();
 assert.equal(f.elements.btnReport.disabled,false);assert.match(f.elements.fontList.innerHTML,/Arial/);assert.match(f.elements.status.textContent,/已完成分类已保留/);
 assert.match(f.elements.categoryNav.innerHTML,/未完成/);
});
test('cancel request stops before additional formats and retains the completed font phase',async()=>{
 const f=panel(new Map([['font-audit-settings-v1',JSON.stringify({version:1,font:true,size:true})]]));
 const original=f.api.scan;let formatCalls=0;f.api.scan=async()=>{const r=await original();f.elements.btnCancelScan.events.click();return r;};f.formats.scan=async()=>{formatCalls++;};
 await f.elements.btnScan.events.click();assert.equal(formatCalls,0);assert.match(f.elements.status.textContent,/已取消/);assert.equal(f.elements.btnReport.disabled,false);assert.equal(f.elements.scanProgress.hidden,true);
});

test('sidebar defaults to font only and never lists disabled audits in navigation or search',()=>{
 const f=panel();assert.match(f.elements.categoryNav.innerHTML,/data-audit-nav="font"/);
 assert.doesNotMatch(f.elements.categoryNav.innerHTML,/data-audit-nav="size"|data-audit-nav="margins"/);
 f.elements.categorySearch.value='字号';f.elements.categorySearch.events.input();
 assert.doesNotMatch(f.elements.categoryNav.innerHTML,/data-audit-nav="size"/);assert.match(f.elements.categoryNav.innerHTML,/没有匹配项目/);
 f.choose('categoryNav','data-audit-nav','size');assert.match(f.elements.categoryNav.innerHTML,/data-audit-nav="overview" aria-current="true"/);
});
test('saved config hides disabled categories immediately and returns from a disabled detail to overview',async()=>{
 const f=panel(new Map([['font-audit-settings-v1',JSON.stringify({version:1,font:true,size:true})]]));
 await f.elements.btnScan.events.click();f.choose('categoryNav','data-audit-nav','size');assert.equal(f.elements.formatResults.hidden,false);
 f.elements.btnSettings.events.click();f.elements.auditOptions.events.change({target:{getAttribute:()=> 'size',checked:false}});f.elements.btnSettingsSave.events.click();
 assert.doesNotMatch(f.elements.categoryNav.innerHTML,/data-audit-nav="size"/);assert.equal(f.elements.formatResults.hidden,true);assert.equal(f.elements.overviewContent.hidden,false);
 assert.equal(f.elements.btnReport.disabled,false);assert.match(f.elements.configNotice.textContent,/旧配置/);
 const next=panel(f.storage);assert.match(next.elements.categoryNav.innerHTML,/data-audit-nav="font"/);assert.doesNotMatch(next.elements.categoryNav.innerHTML,/data-audit-nav="size"/);
});
test('newly enabled categories appear as pending scan while disabled font stays hidden',async()=>{
 const f=panel();await f.elements.btnScan.events.click();f.elements.btnSettings.events.click();
 for(const [key,checked] of [['font',false],['size',true]])f.elements.auditOptions.events.change({target:{getAttribute:()=>key,checked}});
 f.elements.btnSettingsSave.events.click();
 assert.doesNotMatch(f.elements.categoryNav.innerHTML,/data-audit-nav="font"/);assert.match(f.elements.categoryNav.innerHTML,/data-audit-nav="size"[^>]*><strong>字号<\/strong><small>待扫描/);
});

test('role rules and saved templates persist without changing the default audit choices',()=>{
 const f=panel();f.elements.btnSettings.events.click();f.elements.ruleMode.value='rules';f.elements.templateName.value='企业方案';f.elements.roleSizes.value='12';f.elements.roleCnFonts.value='宋体';
 f.elements.roleSelect.value='heading1';f.elements.roleSelect.events.change();f.elements.roleSizes.value='16';f.elements.roleCnFonts.value='黑体';f.elements.templateStyleRoles.value='公司一级标题=heading1';
 f.elements.btnSaveTemplate.events.click();const saved=JSON.parse(f.storage.get('font-audit-review-templates-v1'))[0];
 assert.equal(saved.roles.body.sizes[0],12);assert.equal(saved.roles.heading1.sizes[0],16);assert.equal(saved.checks.font,true);assert.equal(saved.checks.paragraphRoles,undefined);
 f.elements.btnSettingsSave.events.click();const next=panel(f.storage);next.elements.btnSettings.events.click();assert.equal(next.elements.roleSizes.value,'12');next.elements.roleSelect.value='heading1';next.elements.roleSelect.events.change();assert.equal(next.elements.roleSizes.value,'16');
});
test('template import validates schema and imports audit switches only after saving settings',async()=>{
 const f=panel();f.elements.btnSettings.events.click();const template={schema:'wps-format-template',version:1,name:'测试模板',mode:'rules',checks:{font:false,paragraphRoles:true},roles:{body:{sizes:[12]}}};
 f.elements.templateFile.files=[{size:100,text:async()=>JSON.stringify(template)}];await f.elements.templateFile.events.change();assert.match(f.elements.settingsMessage.textContent,/已导入/);assert.match(f.elements.categoryNav.innerHTML,/data-audit-nav="font"/);
 f.elements.btnSettingsSave.events.click();assert.doesNotMatch(f.elements.categoryNav.innerHTML,/data-audit-nav="font"/);assert.match(f.elements.categoryNav.innerHTML,/data-audit-nav="paragraphRoles"/);
 f.elements.btnSettings.events.click();f.elements.templateFile.files=[{size:2,text:async()=> '{}'}];await f.elements.templateFile.events.change();assert.match(f.elements.settingsMessage.textContent,/v1 格式模板/);
});
test('review problem cards expose current/expected values, preview is explicit and successful repairs rescan',async()=>{
 let scans=0,applied=0,size=14;const nativeModel=require('../js/review-rules.js');
 const template=nativeModel.normalize({mode:'rules',roles:{body:{sizes:[12]}}});
 function result(){const r=nativeModel.evaluate({paragraphs:[{id:'0:6',start:0,end:6,label:'第 1 段',text:'正文测试。',style:'Normal',inTable:false,runs:[{start:0,end:6,text:'正文测试。',size,cnFont:'宋体',enFont:'Arial',hasCn:true,hasEn:false}]}],coverage:{missing:[],tableCells:0,runs:1}},template,{paragraphRoles:true});r.documentName='sample';return r;}
 const api={async scan(){scans++;return result();},evaluate(){return result();},async preview(){return {token:'safe-preview',entries:1,issues:[{where:'第 1 段',role:'正文',current:'14 磅',expected:'12 磅'}],backup:'格式属性备份'};},async apply(token){assert.equal(token,'safe-preview');applied++;size=12;return {issues:1};}};
 const storage=new Map([['font-audit-settings-v1',JSON.stringify({version:1,font:false,paragraphRoles:true,reviewTemplate:template})]]),f=panel(storage,'wps',api);
 await f.elements.btnScan.events.click();f.choose('categoryNav','data-audit-nav','paragraphRoles');assert.match(f.elements.formatResults.innerHTML,/当前/);assert.match(f.elements.formatResults.innerHTML,/目标 \/ 建议/);
 const issue=result().issues[0];await f.choose('formatResults','data-preview-review',issue.id);assert.equal(applied,0);assert.equal(f.elements.formatFixDialog.hidden,false);assert.equal(f.elements.btnApplyFormatFix.disabled,true);
 f.elements.confirmFormatCopy.checked=true;f.elements.confirmFormatCopy.events.change();await f.elements.btnApplyFormatFix.events.click();assert.equal(applied,1);assert.equal(scans,2);assert.match(f.elements.status.textContent,/已重新扫描/);
});

test('report export shows save, cancellation and failure outcomes inside its dialog',async()=>{
 const f=panel();let calls=0;f.window.AuditReport={build:()=>'<html>报告</html>',save:async()=>{calls++;return {cancelled:true};}};
 await f.elements.btnScan.events.click();f.elements.btnReport.events.click();
 await f.elements.btnReportDownload.events.click();assert.match(f.elements.reportMessage.textContent,/已取消/);assert.equal(f.elements.reportOptions.hidden,false);
 f.window.AuditReport.save=async()=>{throw Error('无权限');};await f.elements.btnReportDownload.events.click();assert.match(f.elements.reportMessage.textContent,/无权限/);assert.equal(f.elements.btnReportDownload.disabled,false);
 f.window.AuditReport.save=async()=>({path:'/tmp/报告.html'});await f.elements.btnReportDownload.events.click();assert.equal(f.elements.reportOptions.hidden,true);assert.match(f.elements.status.textContent,/已保存至.*报告.html/);
});

test('window skin switcher updates body theme class, persists preference and rejects unknown themes',()=>{
  const storage=new Map(), f=panel(storage);
  assert.equal(f.bodyClasses.has('theme-paper'),true);
  assert.equal(f.elements.themeMenu.hidden,true);
  f.elements.btnTheme.events.click();
  assert.equal(f.elements.themeMenu.hidden,false);
  f.choose('themeMenu','data-theme','dark');
  assert.equal(f.elements.themeMenu.hidden,true);
  assert.equal(f.bodyClasses.has('theme-dark'),true);
  assert.equal(f.bodyClasses.has('theme-paper'),false);
  assert.equal(storage.get('font-audit-theme-v1'),'dark');
  const reopened=panel(storage);
  assert.equal(reopened.bodyClasses.has('theme-dark'),true);
  const invalid=panel(new Map([['font-audit-theme-v1','neon']]));
  assert.equal(invalid.bodyClasses.has('theme-paper'),true);
});

test('settings dialog switches cleanly across three tabs and keeps valid alignment options',()=>{
  const html=fs.readFileSync('ui/panel.html','utf8');
  assert.match(html,/<option value="">不限制<\/option>\s*<option value="0">左对齐<\/option>/);
  const f=panel();
  f.elements.btnSettings.events.click();
  assert.equal(f.elements.tabChecks.hidden,false);
  assert.equal(f.elements.tabGlobal.hidden,true);
  assert.equal(f.elements.tabRoles.hidden,true);
  f.choose('settingsTabs','data-settings-tab','global');
  assert.equal(f.elements.tabChecks.hidden,true);
  assert.equal(f.elements.tabGlobal.hidden,false);
  f.choose('settingsTabs','data-settings-tab','roles');
  assert.equal(f.elements.tabRoles.hidden,false);
  assert.equal(f.elements.tabGlobal.hidden,true);
  f.elements.btnSettingsCancel.events.click();
  f.elements.btnSettings.events.click();
  assert.equal(f.elements.tabChecks.hidden,false);
});

test('single-category scan opens font workspace directly without staying on overview',async()=>{
  const f=panel();
  await f.elements.btnScan.events.click();
  assert.equal(f.elements.fontWorkspace.hidden,false);
  assert.equal(f.elements.overviewContent.hidden,true);
});

test('three-column format workbench supports size, color and hidden replacement with undo',async()=>{
  const storage=new Map([['font-audit-settings-v1',JSON.stringify({version:1,font:false,size:true,color:true,hidden:true})]]);
  const f=panel(storage);
  const replaced=[];
  f.formats.scan=async()=>({documentName:'sample',items:[
    {key:'size',status:'complete',rows:[{value:'字号（磅）: 14',values:{Size:14},count:5,locations:[{start:0,end:4,label:'正文字符 0–4'}],partial:false},{value:'字号（磅）: 12',values:{Size:12},count:10,locations:[{start:4,end:10,label:'正文字符 4–10'}],partial:false}]},
    {key:'color',status:'complete',rows:[{value:'颜色值: 255',values:{Color:255},count:2,locations:[{start:0,end:2,label:'正文字符 0–2'}],partial:false}]},
    {key:'hidden',status:'complete',rows:[{value:'隐藏: 是',values:{Hidden:-1},count:1,locations:[{start:2,end:4,label:'正文字符 2–4'}],partial:false}]}
  ]});
  f.formats.replaceFormat=async(key,src,val)=>{replaced.push({key,src,val});return {key,prop:key==='size'?'Size':key==='color'?'Color':'Hidden',replaced:1,sourceValue:src,targetText:key==='size'?'字号（磅）: '+val:key==='color'?'颜色值: '+val:'隐藏: 否',targetRaw:key==='size'?{Size:val}:key==='color'?{Color:val}:{Hidden:0}};};
  f.formats.undoFormatReplacement=async()=>{replaced.push({undo:true});return {restored:1};};

  await f.elements.btnScan.events.click();
  f.choose('categoryNav','data-audit-nav','size');
  assert.match(f.elements.formatResults.innerHTML,/format-workspace/);
  assert.match(f.elements.formatResults.innerHTML,/常用中文字号/);
  f.elements.formatResults.events.input({target:{id:'attrCustomSize',value:'15',selectionStart:2}});
  f.choose('formatResults','data-attr-replace-open','size');
  await f.choose('formatResults','data-attr-replace-confirm','size');
  assert.deepEqual(replaced[0],{key:'size',src:'字号（磅）: 12',val:15});

  f.choose('categoryNav','data-audit-nav','color');
  assert.match(f.elements.formatResults.innerHTML,/自动（默认黑色）/);
  f.choose('formatResults','data-attr-option','-16777216');
  f.choose('formatResults','data-attr-replace-open','color');
  await f.choose('formatResults','data-attr-replace-confirm','color');
  assert.deepEqual(replaced[1],{key:'color',src:'颜色值: 255',val:-16777216});

  f.choose('categoryNav','data-audit-nav','hidden');
  f.choose('formatResults','data-attr-replace-open','hidden');
  await f.choose('formatResults','data-attr-replace-confirm','hidden');
  assert.deepEqual(replaced[2],{key:'hidden',src:'隐藏: 是',val:0});

  await f.elements.btnUndoAttrReplace.events.click();
  assert.deepEqual(replaced[3],{undo:true});
});

test('switching to a new document resets previous scan results while keeping user preferences',async()=>{
  const storage=new Map();
  const f=panel(storage);
  let activeDoc={host:'wps',name:'文档A.docx',identity:'wps:/docs/A.docx'};
  let cleared=0;
  f.api.getActiveDocumentMeta=async()=>activeDoc;
  f.api.clearSession=()=>{cleared++;};
  f.choose('themeMenu','data-theme','slate');
  await f.elements.btnScan.events.click();
  assert.equal(f.elements.sumFonts.textContent,'2');
  assert.equal(f.elements.btnReport.disabled,false);

  activeDoc={host:'wps',name:'文档B.docx',identity:'wps:/docs/B.docx'};
  await f.winEvents.focus();
  assert.equal(cleared,1);
  assert.equal(f.elements.sumFonts.textContent,'—');
  assert.equal(f.elements.documentName.textContent,'文档B.docx');
  assert.equal(f.elements.btnReport.disabled,true);
  assert.equal(f.elements.overviewContent.hidden,false);
  assert.equal(f.bodyClasses.has('theme-slate'),true);
  assert.match(f.elements.status.textContent,/文档B\.docx/);
});

test('independent table checks default off, save targets, cancel drafts and scan only enabled keys',async()=>{
 const storage=new Map(),calls=[];
 const review={async scan(config,template){calls.push({config:JSON.parse(JSON.stringify(config)),template});return {documentName:'sample',items:Object.keys(config).filter(k=>config[k]&&k!=='font').map(key=>({key,status:'complete',rows:[]})),summary:{paragraphs:0,suspects:0,ignored:0},coverage:{tableCells:0,runs:0,missing:[]},template};}};
 const f=panel(storage,'wps',review);f.elements.btnSettings.events.click();assert.equal(f.elements.tableAlignmentTarget.disabled,true);assert.doesNotMatch(f.elements.categoryNav.innerHTML,/data-audit-nav="tableAlignment"/);
 f.elements.auditOptions.events.change({target:{getAttribute:()=> 'tableAlignment',checked:true}});assert.equal(f.elements.tableAlignmentTarget.disabled,false);f.elements.tableAlignmentTarget.value='1';f.elements.btnSettingsCancel.events.click();
 await f.elements.btnScan.events.click();assert.equal(calls.length,0);
 f.elements.btnSettings.events.click();assert.equal(f.elements.tableAlignmentTarget.value,'');
 for(const key of ['tableAlignment','cellVerticalAlignment','tableTextAlignment'])f.elements.auditOptions.events.change({target:{getAttribute:()=>key,checked:true}});
 f.elements.tableAlignmentTarget.value='1';f.elements.cellVerticalTarget.value='1';f.elements.tableTextTarget.value='0';f.elements.btnSettingsSave.events.click();
 assert.equal(calls.length,0);await f.elements.btnScan.events.click();assert.equal(calls.length,1);assert.equal(calls[0].template.tableRules.tableTextAlignment,0);assert.equal(calls[0].template.mode,'distribution');
 const reopened=panel(storage,'wps',review);reopened.elements.btnSettings.events.click();assert.equal(reopened.elements.tableAlignmentTarget.value,1);assert.equal(reopened.elements.cellVerticalTarget.value,1);
 reopened.elements.auditOptions.events.change({target:{getAttribute:()=> 'cellVerticalAlignment',checked:false}});reopened.elements.btnSettingsSave.events.click();await reopened.elements.btnScan.events.click();assert.equal(calls[1].config.cellVerticalAlignment,false);assert.equal(calls[1].config.tableAlignment,true);assert.doesNotMatch(reopened.elements.categoryNav.innerHTML,/data-audit-nav="cellVerticalAlignment"/);
});

test('image alignment default off and targets apply only after saving settings',async()=>{
 const storage=new Map(),calls=[];const review={async scan(config,template){calls.push({config,template});return {documentName:'sample',items:[{key:'imageAlignment',status:'complete',rows:[]}],summary:{paragraphs:0,suspects:0,ignored:0},coverage:{tableCells:0,runs:0,missing:[]},template};}};
 const f=panel(storage,'wps',review);f.elements.btnSettings.events.click();assert.equal(f.elements.imageAlignmentTarget.disabled,true);assert.equal(f.elements.imageReferenceTarget.disabled,true);
 f.elements.auditOptions.events.change({target:{getAttribute:()=> 'imageAlignment',checked:true}});f.elements.imageAlignmentTarget.value='1';f.elements.imageReferenceTarget.value='1';f.elements.btnSettingsCancel.events.click();await f.elements.btnScan.events.click();assert.equal(calls.length,0);
 f.elements.btnSettings.events.click();f.elements.auditOptions.events.change({target:{getAttribute:()=> 'imageAlignment',checked:true}});assert.equal(f.elements.imageAlignmentTarget.disabled,false);f.elements.imageAlignmentTarget.value='1';f.elements.imageReferenceTarget.value='2';f.elements.btnSettingsSave.events.click();assert.equal(calls.length,0);await f.elements.btnScan.events.click();assert.equal(calls[0].template.imageRules.alignment,1);assert.equal(calls[0].template.imageRules.relativeTo,2);
 const reopened=panel(storage,'wps',review);reopened.elements.btnSettings.events.click();assert.equal(reopened.elements.imageAlignmentTarget.value,1);assert.equal(reopened.elements.imageReferenceTarget.value,2);
});

test('bulk repair previews all repairable issues and document marking requires explicit opt-in',async()=>{
 let previews=[],marks=0;const issue={id:'fix:1',key:'tableAlignment',paragraphId:'p1',repairable:true,status:'不符合',where:'表 1',current:'左',expected:'中',roleLabel:'表格',targets:[]};
 const api={async scan(){return {documentName:'sample',issues:[issue,{...issue,id:'manual:1',repairable:false,status:'待复核'}],items:[{key:'tableAlignment',status:'complete',rows:[{count:1,locations:[],review:issue}]}],summary:{paragraphs:0,suspects:0,ignored:0},coverage:{tableCells:0,runs:0,missing:[]}};},async preview(ids){previews=Array.from(ids);return {token:'token',entries:1,issues:[{where:'表1',role:'表格',current:'左',expected:'中'}],backup:'备份'};},async mark(){marks++;return {applied:1};},async clearMarks(){return {cleared:1};}};
 const f=panel(new Map(),'wps',api);f.elements.btnSettings.events.click();f.elements.auditOptions.events.change({target:{getAttribute:()=> 'tableAlignment',checked:true}});f.elements.btnSettingsSave.events.click();await f.elements.btnScan.events.click();
 await f.elements.btnPreviewAllIssues.events.click();assert.deepEqual(previews,['fix:1']);assert.equal(f.elements.formatFixDialog.hidden,false);assert.equal(f.elements.confirmFormatCopy.checked,false);f.elements.btnCancelFormatFix.events.click();
 await f.elements.btnMarkReview.events.click();assert.equal(marks,0);assert.match(f.elements.status.textContent,/请先勾选/);
 f.elements.formatResults.events.change({target:{getAttribute:k=>k==='data-review-select'?'fix:1':null,checked:true}});f.elements.allowReviewMarks.checked=true;f.elements.allowReviewMarks.events.change();assert.equal(f.elements.btnMarkReview.disabled,false);await f.elements.btnMarkReview.events.click();assert.equal(marks,1);
});

test('table setting switches and targets share the same row without a separate target section',()=>{
 const html=fs.readFileSync('ui/panel.html','utf8');assert.doesNotMatch(html,/<legend>表格对齐目标<\/legend>/);
 for(const pair of [['checkTableAlignment','tableAlignmentTarget'],['checkCellVertical','cellVerticalTarget'],['checkTableText','tableTextTarget']])assert.ok(new RegExp('<div class="audit-setting-row">(?:(?!<\/div>)[\\s\\S])*id="'+pair[0]+'"(?:(?!<\/div>)[\\s\\S])*id="'+pair[1]+'"').test(html));
 const f=panel();f.elements.btnSettings.events.click();f.elements.tableAuditOptions.events.change({target:{getAttribute:()=> 'tableAlignment',checked:true}});assert.equal(f.elements.tableAlignmentTarget.disabled,false);f.elements.tableAlignmentTarget.value='1';f.elements.btnSettingsSave.events.click();f.elements.btnSettings.events.click();assert.equal(f.elements.checkTableAlignment.checked,true);assert.equal(f.elements.tableAlignmentTarget.value,1);
});
test('table results default to problems and select-all spans filtered pages but excludes manual and passing rows',async()=>{
 let selected=[];const issues=Array.from({length:27},(_,i)=>({id:'p'+i,key:'tableAlignment',title:i===26?'合格项目-SECRET':i===25?'待复核项目':'问题-'+String(i).padStart(2,'0'),where:'表 '+i,current:'左',expected:'中',status:i===26?'符合':i===25?'待复核':'不符合',repairable:i<25,tableId:i+1}));
 const api={async scan(){return {documentName:'sample',issues,items:[{key:'tableAlignment',status:'complete',rows:issues.map(i=>({value:i.title,count:1,locations:[],review:i}))}],summary:{paragraphs:0,suspects:0,ignored:0},coverage:{tableCells:0,runs:0,missing:[]}};},async preview(ids){selected=Array.from(ids);return {token:'x',entries:ids.length,issues:[],backup:''};}};
 const f=panel(new Map(),'wps',api);f.elements.btnSettings.events.click();f.elements.tableAuditOptions.events.change({target:{getAttribute:()=> 'tableAlignment',checked:true}});f.elements.btnSettingsSave.events.click();await f.elements.btnScan.events.click();f.choose('categoryNav','data-audit-nav','tableAlignment');
 assert.doesNotMatch(f.elements.formatResults.innerHTML,/合格项目-SECRET/);assert.match(f.elements.formatResults.innerHTML,/26 项/);
 f.choose('formatResults','data-review-select-all','1');await f.elements.btnPreviewSelected.events.click();assert.equal(selected.length,25);assert.ok(!selected.includes('p25'));f.elements.btnCancelFormatFix.events.click();
 f.elements.formatResults.events.change({target:{id:'formatStatusFilter',value:'all'}});
 f.choose('formatResults','data-result-page','1');assert.match(f.elements.formatResults.innerHTML,/合格项目-SECRET|待复核项目/);
 f.elements.formatResults.events.input({target:{id:'formatSearch',value:'问题-01',selectionStart:5}});f.choose('formatResults','data-review-select-all','1');await f.elements.btnPreviewSelected.events.click();assert.deepEqual(selected,['p1']);
});

test('current-item highlighting follows detail selection instead of stale repair selection',async()=>{
 const marks=[];let cleared=0;const issues=[0,1].map(i=>({id:'h'+i,key:'tableAlignment',title:'表 '+(i+1),where:'表 '+(i+1),status:'不符合',repairable:true,current:'左',expected:'中'}));
 const api={async scan(){return {documentName:'sample',issues,items:[{key:'tableAlignment',status:'complete',rows:issues.map(review=>({review,value:review.title,count:1,locations:[]}))}],summary:{paragraphs:0},coverage:{missing:[]}};},async mark(ids){marks.push(Array.from(ids));return {applied:1};},async clearMarks(){cleared++;return {cleared:1};}};
 const f=panel(new Map(),'wps',api);f.elements.btnSettings.events.click();f.elements.tableAuditOptions.events.change({target:{getAttribute:()=> 'tableAlignment',checked:true}});f.elements.btnSettingsSave.events.click();await f.elements.btnScan.events.click();f.choose('categoryNav','data-audit-nav','tableAlignment');
 f.elements.formatResults.events.change({target:{getAttribute:k=>k==='data-review-select'?'h0':null,checked:true}});
 f.elements.formatResults.events.change({target:{getAttribute:k=>k==='data-review-mark-allow'?'1':null,checked:true}});
 await f.choose('formatResults','data-review-mark-current','h0');await f.choose('formatResults','data-format-select','1');assert.deepEqual(marks,[['h0'],['h1']]);
 assert.equal(f.elements.reviewActions.hidden,true);assert.equal(f.elements.tableProblemSummary.hidden,true);assert.match(f.elements.formatResults.innerHTML,/data-review-mark-current="h1"/);assert.doesNotMatch(f.elements.categoryNav.innerHTML,/>tableAlignment</);
 await f.choose('formatResults','data-review-clear-marks','1');assert.equal(cleared,1);
});
test('settings are collapsible with font first and picture target on its own switch row',()=>{
 const f=panel();f.elements.btnSettings.events.click();assert.match(f.elements.auditOptions.innerHTML,/^<details[^>]* open><summary>字体与字符/);
 const html=fs.readFileSync('ui/panel.html','utf8');assert.ok(html.indexOf('id="auditOptions"')<html.indexOf('id="tableAuditOptions"'));assert.doesNotMatch(html,/<legend>图片对齐目标/);
 f.elements.checkImageAlignment.checked=true;f.elements.checkImageAlignment.events.change();assert.equal(f.elements.imageAlignmentTarget.disabled,false);f.elements.imageAlignmentTarget.value='1';f.elements.btnSettingsSave.events.click();f.elements.btnSettings.events.click();assert.equal(f.elements.checkImageAlignment.checked,true);assert.equal(f.elements.imageAlignmentTarget.value,1);
});

test('project template loads a draft without enabling page limit or applying before save',()=>{
 const f=panel();f.elements.btnSettings.events.click();f.elements.btnProjectTemplate.events.click();assert.equal(f.elements.rulePaper.value,'A4');assert.equal(f.elements.ruleBlack.value,'1');assert.equal(f.elements.submissionMaxPages.value,200);assert.equal(f.elements.roleIndentChars.value,2);assert.doesNotMatch(f.elements.categoryNav.innerHTML,/data-audit-nav="identity"/);
 f.elements.submissionTerms.value='测试供应商';f.elements.btnSettingsSave.events.click();assert.match(f.elements.categoryNav.innerHTML,/data-audit-nav="identity"/);assert.doesNotMatch(f.elements.categoryNav.innerHTML,/data-audit-nav="pageLimit"/);
 const stored=JSON.parse(f.storage.get('font-audit-settings-v1'));assert.equal(stored.reviewTemplate.roles.tableBody.lineValue,undefined);assert.deepEqual(stored.reviewTemplate.submissionRules.identityTerms,['测试供应商']);
});
