const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
function panel(storage = new Map(), host = 'wps') {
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
  const document={getElementById:id=>elements[id],body:{classList:{add(){},toggle(){}}}};
  const window={location:{hash:'#taskpane',search:''},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},addEventListener(){},FontAudit:{VERSION:require("../package.json").version,
    async scan(){scans++;return {host:host,documentName:'sample',totalCharacters:4,totalLocations:1,warnings:[],fonts:[{name:'Arial',characters:4,occurrences:1,samples:['Test'],locations:[{component:'wps',start:0,end:4,sample:'Test'}]},{name:'宋体',characters:2,occurrences:1,samples:['示例'],locations:[]}]};},
    async highlightFont(name,options){calls.push({name,index:options.colorIndex});return {applied:1};},
    async replaceFont(source,target,options){options.onProgress({phase:'replace',percent:75,completed:1,total:2,elapsedMs:5000});options.onProgress({phase:'complete',percent:100,completed:1,total:1,elapsedMs:6000});calls.push({source,target});return {source,target,replaced:1,result:{host:'wps',documentName:'sample',totalCharacters:6,totalLocations:1,warnings:[],fonts:[{name:target,characters:6,occurrences:1,samples:['Test'],locations:[]}]}};},
    async undoFontReplacement(){calls.push({undo:true});return {restored:1};},
    async clearHighlight(){return {cleared:1};}
  }};
  window.DocumentAudit={async scan(){return {documentName:'sample',items:[{key:'size',status:'complete',rows:[{value:'字号: 12',values:{Size:12},count:3,locations:[{start:0,end:4,label:'正文'}],partial:false}]}]};},async locate(){}};
  vm.runInNewContext(fs.readFileSync('ui/audit-model.js','utf8'),{window});
  vm.runInNewContext(fs.readFileSync('ui/panel.js','utf8'),{window,document,setTimeout:uiTimeout,clearTimeout:uiClearTimeout,setInterval,clearInterval,console});
  const choose = (element,attribute,value)=>elements[element].events.click({target:{closest(){return {getAttribute:key=>key===attribute?value:null};}}});
  return {elements,storage,calls,choose,api:window.FontAudit,formats:window.DocumentAudit,flushDismiss(){dismissTimers.forEach(t=>{if(t.active){t.active=false;t.fn();}});},get scans(){return scans;}};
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
 assert.equal(f.elements.reportOptions.hidden,false);assert.equal(f.elements.reportIncludeMetadata.checked,false);assert.equal(f.elements.reportIncludeSamples.checked,false);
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
