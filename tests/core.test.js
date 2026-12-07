const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('js/font-audit-core.js', 'utf8');
function fixture(options = {}) {
  const colors = options.colors || [4,4,0,0,0,0];
  const names = options.names || ['Arial','Arial','Arial','Arial','Calibri','Calibri'];
  const selection = {Start:0, End:0};
  const metrics={ranges:0,textReads:0};
  const storage = options.storage || new Map();
  const doc = {
    Name:'test.docx', FullName:'/test.docx',
    Content:{Start:0,End:options.text ? options.text.length : 6,Text:options.text || 'ABCDef'},
    Range(start,end) {
      metrics.ranges++;
      const range = {
        get Text(){metrics.textReads++;return doc.Content.Text.slice(start,end);},
        Font:{},
        Select() {if (!options.noSelect) {selection.Start = start; selection.End = end;}},
      };
      const slots = {Name:names,...(options.scriptNames || {})};
      for (const [key,values] of Object.entries(slots)) Object.defineProperty(range.Font,key,{
        get() {if (key==='Name' && options.mixedComposite && end-start>1) return '';return values.slice(start,end).every(n=>n===values[start]) ? values[start] : '';},
        set(value) {
          if (options.ignoreFontWrite || (options.rejectFont && value === options.rejectFont)) return;
          for(let i=start;i<end;i++) values[i]=value;
          if (key==='Name') for(const extra of Object.values(options.scriptNames || {})) for(let i=start;i<end;i++) extra[i]=value;
        }
      });
      if (options.expando) return range;
      Object.defineProperty(range,'HighlightColorIndex',{
        get() {return colors.slice(start,end).every(c => c === colors[start]) ? colors[start] : 9999999;},
        set(value) {if (options.ignoreWrite || (options.failRestore && value !== 7)) return; for(let i=start;i<end;i++) colors[i]=value;}
      });
      return range;
    }
  };
  const app = {ActiveDocument:doc,Selection:{Range:selection}};
  const localStorage = {
    getItem:k=>storage.get(k)||null,
    setItem(k,v) {if (options.noStorage) throw Error('denied');storage.set(k,v);},
    removeItem:k=>storage.delete(k)
  };
  const context = {Application:app,localStorage,setTimeout,console};
  vm.runInNewContext(source,context);
  return {api:context.FontAudit,doc,app,colors,storage,options,names,metrics};
}
test('scan mixed fonts and count text, locate verifies native selection', async()=>{
  const f=fixture(), result=await f.api.scan();
  assert.equal(result.totalCharacters,6);assert.equal(result.fonts.length,2);
  const arial=result.fonts.find(x=>x.name==='Arial');
  assert.equal(arial.characters,4);assert.equal(arial.samples[0],"ABCD");
  await f.api.locate(arial.locations[0]);
  assert.equal(f.app.Selection.Range.End,4);
});
test('mixed original colors survive mark, clear and repeated mark',async()=>{
  const f=fixture();await f.api.scan();
  await f.api.highlightFont('Arial');assert.deepEqual(f.colors,[7,7,7,7,0,0]);
  await f.api.highlightFont('Calibri');assert.deepEqual(f.colors,[7,7,7,7,7,7]);
  await f.api.clearHighlight();assert.deepEqual(f.colors,[4,4,0,0,0,0]);assert.equal(f.storage.size,0);
});
test('plain JavaScript property cannot produce false highlight success',async()=>{
  const f=fixture({expando:true});await f.api.scan();
  await assert.rejects(f.api.highlightFont('Arial'),/不支持读取/);assert.equal(f.storage.size,0);
});
test('ignored native writes fail readback and rollback',async()=>{
  const f=fixture({ignoreWrite:true});await f.api.scan();
  await assert.rejects(f.api.highlightFont('Arial'),/未通过读回/);
  assert.deepEqual(f.colors,[4,4,0,0,0,0]);assert.equal(f.storage.size,0);
});
test('failed restore keeps backup for retry',async()=>{
  const f=fixture({failRestore:true});await f.api.scan();await f.api.highlightFont('Arial');
  await assert.rejects(f.api.clearHighlight(),/未恢复/);assert.equal(f.storage.size,1);
  f.options.failRestore=false;await f.api.clearHighlight();assert.equal(f.storage.size,0);
  assert.deepEqual(f.colors,[4,4,0,0,0,0]);
});
test('storage failure stops all formatting changes',async()=>{
  const f=fixture({noStorage:true});await f.api.scan();
  await assert.rejects(f.api.highlightFont('Arial'),/无法保存/);assert.deepEqual(f.colors,[4,4,0,0,0,0]);
});
test('document switch blocks stale marking; clear restores original owner',async()=>{
  const f=fixture();await f.api.scan();await f.api.highlightFont('Arial');
  f.app.ActiveDocument={Name:'other.docx',FullName:'/other.docx',Content:{Text:'other'}};
  await assert.rejects(f.api.highlightFont('Calibri'),/切换/);
  await f.api.clearHighlight();assert.deepEqual(f.colors,[4,4,0,0,0,0]);
});
test('body edits block stale navigation and unsafe restore',async()=>{
  const f=fixture();const r=await f.api.scan();await f.api.highlightFont('Arial');
  f.doc.Content.Text='changed';
  await assert.rejects(f.api.locate(r.fonts[0].locations[0]),/正文已编辑/);
  await assert.rejects(f.api.clearHighlight(),/原正文已编辑/);assert.equal(f.storage.size,1);
  f.doc.Content.Text='ABCDef';await f.api.clearHighlight();
});
test('reopened panel recovers pending native colors before scan',async()=>{
  const f=fixture();await f.api.scan();await f.api.highlightFont('Arial');
  // New JS context with the same native document and persisted recovery journal.
  const context={Application:f.app,localStorage:{getItem:k=>f.storage.get(k)||null,setItem:(k,v)=>f.storage.set(k,v),removeItem:k=>f.storage.delete(k)},setTimeout};
  vm.runInNewContext(source,context);await context.FontAudit.scan();
  assert.deepEqual(f.colors,[4,4,0,0,0,0]);assert.equal(f.storage.size,0);
});
test('no-op native Select must not be reported as successful navigation',async()=>{
  const f=fixture({noSelect:true});const r=await f.api.scan();
  await assert.rejects(f.api.locate(r.fonts[0].locations[0]),/未确认文档选区/);
});

test('custom color and recoloring preserve every original color',async()=>{
  const f=fixture();await f.api.scan();
  const info=await f.api.highlightFont('Arial',{colorIndex:5});
  assert.equal(info.colorIndex,5);assert.deepEqual(f.colors,[5,5,5,5,0,0]);
  await f.api.highlightFont('Arial',{colorIndex:3});assert.deepEqual(f.colors,[3,3,3,3,0,0]);
  await f.api.clearHighlight();assert.deepEqual(f.colors,[4,4,0,0,0,0]);
});
test('invalid color does not change or clear existing marks',async()=>{
  const f=fixture();await f.api.scan();await f.api.highlightFont('Arial');
  for (const colorIndex of [0,17,-1,1.5,'5',null,NaN]) {
    await assert.rejects(f.api.highlightFont('Arial',{colorIndex}),/请选择 WPS 支持/);
    assert.deepEqual(f.colors,[7,7,7,7,0,0]);
  }
  await f.api.clearHighlight();
});


test('legacy recovery from another file does not block scan or overwrite its backup', async()=>{
  const storage=new Map();
  const legacy={identity:'wps:/original.docx',fingerprint:'6:old',highlights:[{start:0,end:2,oldIndex:4}]};
  storage.set('font-audit-recovery-v2',JSON.stringify(legacy));
  const f=fixture({storage});
  const result=await f.api.scan();assert.equal(result.totalCharacters,6);
  await f.api.highlightFont('Arial');
  let saved=JSON.parse(storage.get('font-audit-recovery-v2'));
  assert.equal(saved.records.length,2);assert.deepEqual(saved.records[0],legacy);
  await f.api.clearHighlight();
  saved=JSON.parse(storage.get('font-audit-recovery-v2'));
  assert.deepEqual(saved.records,[legacy]);assert.deepEqual(f.colors,[4,4,0,0,0,0]);
});

test('edited original remains scannable while unsafe marking stays blocked',async()=>{
  const f=fixture();await f.api.scan();await f.api.highlightFont('Arial');
  f.doc.Content.Text='abcdef';
  const result=await f.api.scan();assert.equal(result.totalCharacters,6);
  assert.match(result.warnings.join(' '),/待恢复标记/);
  await assert.rejects(f.api.highlightFont('Arial'),/未恢复/);
  assert.deepEqual(f.colors,[7,7,7,7,0,0]);assert.equal(f.storage.size,1);
  f.doc.Content.Text='ABCDef';await f.api.scan();
  assert.deepEqual(f.colors,[4,4,0,0,0,0]);assert.equal(f.storage.size,0);
});

test('switching and scanning keeps both document recovery records independent',async()=>{
  const f=fixture();await f.api.scan();await f.api.highlightFont('Arial');
  const other=fixture();other.doc.Name='other.docx';other.doc.FullName='/other.docx';
  f.app.ActiveDocument=other.doc;
  await f.api.scan();await f.api.highlightFont('Calibri');await f.api.clearHighlight();
  assert.deepEqual(other.colors,[4,4,0,0,0,0]);
  assert.deepEqual(f.colors,[7,7,7,7,0,0]);
  f.app.ActiveDocument=f.doc;await f.api.scan();
  assert.deepEqual(f.colors,[4,4,0,0,0,0]);assert.equal(f.storage.size,0);
});


test('three fonts retain independent colors and recoloring restores the original mixed colors',async()=>{
  const f=fixture({names:['Arial','Arial','Calibri','Calibri','宋体','宋体']});
  await f.api.scan();
  await f.api.highlightFont('Arial',{colorIndex:5});
  await f.api.highlightFont('Calibri',{colorIndex:3});
  await f.api.highlightFont('宋体',{colorIndex:6});
  assert.deepEqual(f.colors,[5,5,3,3,6,6]);
  const count=JSON.parse(f.storage.get('font-audit-recovery-v2')).records[0].highlights.length;
  await f.api.highlightFont('Calibri',{colorIndex:2});
  assert.deepEqual(f.colors,[5,5,2,2,6,6]);
  assert.equal(JSON.parse(f.storage.get('font-audit-recovery-v2')).records[0].highlights.length,count);
  await f.api.clearHighlight();assert.deepEqual(f.colors,[4,4,0,0,0,0]);assert.equal(f.storage.size,0);
});

test('failed additional marking preserves earlier font colors and recovery',async()=>{
  const f=fixture();await f.api.scan();await f.api.highlightFont('Arial',{colorIndex:5});
  const saved=f.storage.get('font-audit-recovery-v2');
  f.options.ignoreWrite=true;
  await assert.rejects(f.api.highlightFont('Calibri',{colorIndex:3}),/未通过读回/);
  assert.deepEqual(f.colors,[5,5,5,5,0,0]);assert.equal(f.storage.get('font-audit-recovery-v2'),saved);
  f.options.ignoreWrite=false;await f.api.clearHighlight();assert.deepEqual(f.colors,[4,4,0,0,0,0]);
});

test('storage failure while adding a font preserves previous journal and marks',async()=>{
  const f=fixture();await f.api.scan();await f.api.highlightFont('Arial',{colorIndex:5});
  const saved=f.storage.get('font-audit-recovery-v2');f.options.noStorage=true;
  await assert.rejects(f.api.highlightFont('Calibri',{colorIndex:3}),/无法保存/);
  assert.deepEqual(f.colors,[5,5,5,5,0,0]);assert.equal(f.storage.get('font-audit-recovery-v2'),saved);
  f.options.noStorage=false;await f.api.clearHighlight();assert.deepEqual(f.colors,[4,4,0,0,0,0]);
});


test('font replacement changes only matching runs and undo restores names and highlight originals',async()=>{
  const f=fixture();await f.api.scan();await f.api.highlightFont('Arial',{colorIndex:5});
  const result=await f.api.replaceFont('Arial','宋体');assert.equal(result.replaced,1);
  assert.deepEqual(f.names,['宋体','宋体','宋体','宋体','Calibri','Calibri']);
  assert.deepEqual(f.colors,[4,4,0,0,0,0]);
  await assert.rejects(f.api.highlightFont('Arial'),/没有匹配/);
  assert.equal((await f.api.scan()).fonts.find(x=>x.name==='宋体').characters,4);
  await f.api.undoFontReplacement();assert.deepEqual(f.names,['Arial','Arial','Arial','Arial','Calibri','Calibri']);assert.equal(f.storage.size,0);
});

test('replacement rollback preserves mixed script font settings',async()=>{
  const script=['黑体','宋体','黑体','宋体','黑体','宋体'];
  const f=fixture({scriptNames:{NameFarEast:script}});await f.api.scan();
  await f.api.replaceFont('Arial','Times New Roman');
  assert.deepEqual(script.slice(0,4),Array(4).fill('Times New Roman'));
  await f.api.undoFontReplacement();
  assert.deepEqual(script,['黑体','宋体','黑体','宋体','黑体','宋体']);
  assert.deepEqual(f.names,['Arial','Arial','Arial','Arial','Calibri','Calibri']);
});

test('ignored font writes cannot report successful replacement',async()=>{
  const f=fixture({ignoreFontWrite:true});await f.api.scan();
  await assert.rejects(f.api.replaceFont('Arial','宋体'),/未通过读回验证，已恢复/);
  assert.deepEqual(f.names,['Arial','Arial','Arial','Arial','Calibri','Calibri']);assert.equal(f.storage.size,0);
});

test('font replacement requires valid target, unchanged document and persistent backup',async()=>{
  const f=fixture();await f.api.scan();
  for(const name of ['', '  ', 'Arial', 'bad\nname']) await assert.rejects(f.api.replaceFont('Arial',name));
  f.names[0]='other';await assert.rejects(f.api.replaceFont('Arial','宋体'),/字体已被修改/);
  f.names[0]='Arial';f.options.noStorage=true;
  await assert.rejects(f.api.replaceFont('Arial','宋体'),/无法保存字体替换备份/);
  assert.deepEqual(f.names,['Arial','Arial','Arial','Arial','Calibri','Calibri']);
});

test('replacement undo survives reopening and guards document edits and manual font changes',async()=>{
  const f=fixture();await f.api.scan();await f.api.replaceFont('Arial','宋体');
  const context={Application:f.app,localStorage:{getItem:k=>f.storage.get(k)||null,setItem:(k,v)=>f.storage.set(k,v),removeItem:k=>f.storage.delete(k)},setTimeout};
  vm.runInNewContext(source,context);
  f.doc.Content.Text='edited';await assert.rejects(context.FontAudit.undoFontReplacement(),/正文已编辑/);
  f.doc.Content.Text='ABCDef';f.names[0]='黑体';
  await assert.rejects(context.FontAudit.undoFontReplacement(),/手动修改/);
  f.names[0]='宋体';await context.FontAudit.undoFontReplacement();
  assert.deepEqual(f.names,['Arial','Arial','Arial','Arial','Calibri','Calibri']);
});

test('replacement returns updated merged statistics and supports another replacement without scanning',async()=>{
  const f=fixture();await f.api.scan();
  const changed=await f.api.replaceFont('Arial','Calibri');
  assert.equal(changed.result.fonts.length,1);
  assert.equal(changed.result.fonts[0].characters,6);
  assert.equal(changed.result.fonts[0].occurrences,1);
  assert.equal(changed.result.fonts[0].locations[0].start,0);
  assert.equal(changed.result.fonts[0].locations[0].end,6);
  await f.api.locate(changed.result.fonts[0].locations[0]);
  const second=await f.api.replaceFont('Calibri','宋体');
  assert.equal(second.result.fonts[0].name,'宋体');
  assert.deepEqual(f.names,Array(6).fill('宋体'));
});

test('unsaved replacement accepts merged ranges reporting mixed fonts and still detects real edits',async()=>{
  const f=fixture({mixedComposite:true});await f.api.scan();
  const result=await f.api.replaceFont('Arial','Calibri');
  assert.equal(result.result.fonts.length,1);assert.equal(result.result.totalCharacters,6);
  await f.api.replaceFont('Calibri','宋体');
  assert.deepEqual(f.names,Array(6).fill('宋体'));
  f.names[2]='黑体';
  await assert.rejects(f.api.replaceFont('宋体','Arial'),/字体已被修改/);
  assert.equal(f.names[2],'黑体');
});

test('replacement reports monotonic staged progress and yields during recursive batches',async()=>{
  const count=256, phases=[], f=fixture({text:'A'.repeat(count),names:Array(count).fill('Arial'),mixedComposite:true});
  await f.api.scan();
  let timerRan=false;setTimeout(()=>{timerRan=true;},0);
  await f.api.replaceFont('Arial','宋体',{onProgress:p=>{phases.push({...p});}});
  assert.equal(timerRan,true);
  for(const phase of ['prepare','validate','clear','backup','persist','replace','finish','complete']) assert.ok(phases.some(p=>p.phase===phase),phase);
  assert.equal(phases.at(-1).percent,100);
  for(let i=1;i<phases.length;i++) assert.ok(phases[i].percent>=phases[i-1].percent);
  const writing=phases.filter(p=>p.phase==='replace');assert.equal(writing.at(-1).completed,count);
  assert.deepEqual(f.names,Array(count).fill('宋体'));
});
test('failed replacement reports rollback without a false completed event',async()=>{
  const f=fixture({ignoreFontWrite:true}),phases=[];await f.api.scan();
  await assert.rejects(f.api.replaceFont('Arial','宋体',{onProgress:p=>phases.push(p)}),/未通过读回/);
  assert.ok(phases.some(p=>p.phase==='rollback'));assert.ok(!phases.some(p=>p.phase==='complete'));
});
test('progress observer errors do not interrupt document writes or backup recovery',async()=>{
  const f=fixture();await f.api.scan();
  await f.api.replaceFont('Arial','宋体',{onProgress(){throw Error('observer');}});
  await f.api.undoFontReplacement();assert.deepEqual(f.names,['Arial','Arial','Arial','Arial','Calibri','Calibri']);
});

test('400000-character uniform document scans with fewer than 20 range calls',async()=>{
  const count=400000,f=fixture({text:'A'.repeat(count),names:Array(count).fill('Arial')}),progress=[];
  const result=await f.api.scan({onProgress:p=>progress.push(p)});
  assert.equal(result.totalCharacters,count);assert.equal(result.fonts.length,1);assert.equal(result.totalLocations,1);
  assert.ok(f.metrics.ranges<20,JSON.stringify(f.metrics));assert.equal(f.metrics.textReads,0);
  assert.equal(progress.at(-1).scanned,count);
  for(let i=1;i<progress.length;i++)assert.ok(progress[i].scanned>=progress[i-1].scanned);
});
test('snapshot scan preserves mixed font character counts and control character exclusions',async()=>{
  const count=12000,names=[],text=[];
  const expected={Arial:0,Calibri:0};
  for(let i=0;i<count;i++){
    const name=i%37<20?'Arial':'Calibri',char=i%53===0?'\r':'X';
    names.push(name);text.push(char);if(char!=='\r')expected[name]++;
  }
  const f=fixture({text:text.join(''),names});
  const result=await f.api.scan();
  for(const font of result.fonts)assert.equal(font.characters,expected[font.name]);
  assert.equal(result.totalCharacters,expected.Arial+expected.Calibri);assert.equal(f.metrics.textReads,0);
});
test('scan falls back to native text when WPS positions do not match snapshot length',async()=>{
  const f=fixture();f.doc.Content.End=7;
  const result=await f.api.scan();assert.equal(result.totalCharacters,6);assert.ok(f.metrics.textReads>0);
});
