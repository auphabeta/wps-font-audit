const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
function fixture(){
 const selection={Start:0,End:0},sizes=[12,12,16,16];
 const range=(a,b)=>({Start:a,End:b,Text:'ABCD'.slice(a,b),Font:{Size:sizes.slice(a,b).every(x=>x===sizes[a])?sizes[a]:9999999},Select(){selection.Start=a;selection.End=b;}});
 const doc={Name:'test',FullName:'/test',Content:{Start:0,End:4,Text:'ABCD'},Range:range,
 Paragraphs:{Count:1,Item(){return {Range:{...range(0,4),ParagraphFormat:{Alignment:3,LineSpacingRule:4,LineSpacing:28,SpaceBefore:0,SpaceAfter:6,FirstLineIndent:24,LeftIndent:0,RightIndent:0}}};}},
 Sections:{Count:1,Item(){return {Range:range(0,4),PageSetup:{PageWidth:595,PageHeight:842,Orientation:0,TopMargin:72,BottomMargin:72,LeftMargin:90,RightMargin:90,SectionStart:2},Headers:{Item(){return {Exists:0};}},Footers:{Item(){return {Exists:0};}}};}},
 BuiltInDocumentProperties:{Item(name){return {Value:name==='Author'?'作者甲':''};}},Comments:{Count:0},Revisions:{Count:0},Hyperlinks:{Count:0}};
 const app={ActiveDocument:doc,Selection:{Range:selection}},context={Application:app,setTimeout};vm.runInNewContext(fs.readFileSync('js/font-audit-core.js','utf8'),context);return {api:context.DocumentAudit,app,doc,selection};
}
test('format scan splits mixed sizes, reads paragraph and section properties and metadata without writes',async()=>{
 const f=fixture(), result=await f.api.scan({size:true,alignment:true,lineSpacing:true,indent:true,margins:true,paper:true,author:true,comments:true});
 const item=k=>result.items.find(x=>x.key===k);
 assert.equal(item('size').rows.length,2);assert.match(item('lineSpacing').rows[0].value,/固定值.*28/);
 assert.match(item('margins').rows[0].value,/90/);assert.match(item('author').rows[0].value,/作者甲/);assert.equal(item('comments').rows.length,0);
 await f.api.locate(item('size').rows[1].locations[0]);assert.equal(f.selection.Start,2);
 f.doc.Content.Text='changed';await assert.rejects(f.api.locate(item('size').rows[0].locations[0]),/变化/);
});
test('missing collections and missing properties remain explicitly incomplete',async()=>{
 const f=fixture();delete f.doc.Paragraphs;delete f.doc.Comments;
 const result=await f.api.scan({lineSpacing:true,comments:true,color:true});
 assert.equal(result.items.find(x=>x.key==='comments').status,'partial');
 assert.equal(result.items.find(x=>x.key==='lineSpacing').status,'partial');
 assert.equal(result.items.find(x=>x.key==='color').rows[0].partial,true);
});
test('format scans reject non-Word hosts and document changes during read',async()=>{
 const f=fixture();f.app.ActiveDocument=null;await assert.rejects(f.api.scan({size:true}),/仅支持/);
 const g=fixture();g.doc.Paragraphs.Item=()=>{g.doc.Content.Text='edit';return null;};await assert.rejects(g.api.scan({alignment:true}),/发生变化/);
});


test('page numbers inspect PAGE fields and restart settings while absent headers are skipped',async()=>{
 const f=fixture();
 f.doc.Sections.Item=()=>({Range:{Start:0,End:4},Headers:{Item:()=>({Exists:0})},Footers:{Item:i=>i===1?{Exists:-1,Range:{Text:'1',Fields:{Count:1,Item:()=>({Type:33})}},PageNumbers:{RestartNumberingAtSection:-1,StartingNumber:1},LinkToPrevious:0}:{Exists:0}}});
 const result=await f.api.scan({header:true,pageNumber:true});
 const pages=result.items.find(x=>x.key==='pageNumber');assert.equal(pages.rows.length,1);assert.match(pages.rows[0].value,/PAGE 页码字段数: 1.*起始编号: 1/);
 assert.equal(result.items.find(x=>x.key==='header').rows.length,1);
});
test('missing auxiliary range cannot generate a misleading position zero',async()=>{
 const f=fixture();f.doc.Comments={Count:1,Item:()=>({Author:'甲'})};
 const result=await f.api.scan({comments:true});
 const loc=result.items[0].rows[0].locations[0];assert.equal(Number.isNaN(loc.start),true);
 await assert.rejects(f.api.locate(loc),/没有可定位/);
});

test('cancelled format scan retains only complete phases and guards subsequent locations',async()=>{
 const f=fixture();let checkpoints=0;
 f.doc.Paragraphs={Count:3,Item(){return {Range:{Start:0,End:4,Text:'ABCD',ParagraphFormat:{Alignment:3}}};}};
 let error;try{await f.api.scan({size:true,alignment:true},null,{shouldCancel(){return ++checkpoints===4;}});}catch(e){error=e;}
 assert.equal(error.code,'CANCELLED');assert.equal(error.partialResult.items.length,1);assert.equal(error.partialResult.items[0].key,'size');
 await f.api.locate(error.partialResult.items[0].rows[0].locations[0]);
});
test('requiring the font snapshot rejects scans without a matching prior document scan',async()=>{
 const f=fixture();await assert.rejects(f.api.scan({size:true},null,{requireFontSnapshot:true}),e=>e.code==='DOCUMENT_CHANGED');
});

test('hidden text audit skips visible text and reports only actually hidden or unreadable ranges',async()=>{
 const f=fixture();
 const hiddenFlags=[0,0,-1,-1];
 f.doc.Range=(a,b)=>({Start:a,End:b,Text:'ABCD'.slice(a,b),Font:{Hidden:hiddenFlags.slice(a,b).every(x=>x===hiddenFlags[a])?hiddenFlags[a]:9999999}});
 const result=await f.api.scan({hidden:true});
 const item=result.items.find(x=>x.key==='hidden');
 assert.equal(item.rows.length,1);
 assert.equal(item.rows[0].value,'隐藏: 是');
 assert.equal(item.rows[0].locations[0].start,2);
 assert.equal(item.rows[0].locations[0].end,4);

 const visibleOnly=fixture();
 visibleOnly.doc.Range=(a,b)=>({Start:a,End:b,Text:'ABCD'.slice(a,b),Font:{Hidden:0}});
 const clean=await visibleOnly.api.scan({hidden:true});
 assert.equal(clean.items.find(x=>x.key==='hidden').rows.length,0);
});

test('section-based paper and margin locations select a non-empty range and scroll view into place',async()=>{
 const f=fixture();
 const calls=[];
 f.doc.ActiveWindow={ScrollIntoView(r,start){calls.push(['scroll',r.Start,r.End,start]);}};
 f.doc.Activate=()=>{calls.push(['activate']);};
 f.app.ScreenRefresh=()=>{calls.push(['refresh']);};
 const result=await f.api.scan({paper:true,margins:true});
 for(const key of ['paper','margins']){
  const loc=result.items.find(x=>x.key===key).rows[0].locations[0];
  assert.equal(loc.start,0);
  assert.equal(loc.end,1);
  await f.api.locate(loc);
 }
 assert.deepEqual(calls,[['scroll',0,1,true],['activate'],['refresh'],['scroll',0,1,true],['activate'],['refresh']]);
});

test('replaceFormat updates size, color and hidden ranges with readback, persistence and undo',async()=>{
 const store=new Map();
 const sizes=[12,12,14,14], colors=[255,255,-16777216,-16777216], hiddens=[0,0,-1,-1];
 const readArr=(arr,a,b)=>arr.slice(a,b).every(x=>x===arr[a])?arr[a]:9999999;
 const range=(a,b)=>({Start:a,End:b,Text:'ABCD'.slice(a,b),Font:{
  get Size(){return readArr(sizes,a,b);},set Size(v){for(let i=a;i<b;i++)sizes[i]=v;},
  get Color(){return readArr(colors,a,b);},set Color(v){for(let i=a;i<b;i++)colors[i]=v;},
  get Hidden(){return readArr(hiddens,a,b);},set Hidden(v){for(let i=a;i<b;i++)hiddens[i]=v;}
 }});
 const doc={Name:'test',FullName:'/test',Content:{Start:0,End:4,Text:'ABCD'},Range:range};
 const app={ActiveDocument:doc,ScreenRefresh(){}};
 const ctx={Application:app,setTimeout,localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}};
 vm.runInNewContext(fs.readFileSync('js/font-audit-core.js','utf8'),ctx);

 await ctx.DocumentAudit.scan({size:true,color:true,hidden:true});
 const sz=await ctx.DocumentAudit.replaceFormat('size','字号（磅）: 14',12);
 assert.equal(sz.replaced,1);assert.deepEqual(sizes,[12,12,12,12]);
 await ctx.DocumentAudit.undoFormatReplacement();
 assert.deepEqual(sizes,[12,12,14,14]);

 await ctx.DocumentAudit.scan({color:true,hidden:true});
 const cl=await ctx.DocumentAudit.replaceFormat('color','颜色值: 255',-16777216);
 assert.equal(cl.replaced,1);assert.deepEqual(colors,[-16777216,-16777216,-16777216,-16777216]);
 const hd=await ctx.DocumentAudit.replaceFormat('hidden','隐藏: 是',0);
 assert.equal(hd.replaced,1);assert.deepEqual(hiddens,[0,0,0,0]);
 await ctx.DocumentAudit.undoFormatReplacement();
 assert.deepEqual(hiddens,[0,0,-1,-1]);
});
