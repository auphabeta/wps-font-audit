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
  vm.runInNewContext(fs.readFileSync('ui/panel.js','utf8'),{window,document,setTimeout:uiTimeout,clearTimeout:uiClearTimeout,console});
  const choose = (element,attribute,value)=>elements[element].events.click({target:{closest(){return {getAttribute:key=>key===attribute?value:null};}}});
  return {elements,storage,calls,choose,api:window.FontAudit,flushDismiss(){dismissTimers.forEach(t=>{if(t.active){t.active=false;t.fn();}});},get scans(){return scans;}};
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
