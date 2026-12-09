const {test}=require('node:test'),assert=require('node:assert/strict'),fixture=require('./review-fixture.cjs');
const enabled={paragraphRoles:true,fakeIndent:true,mixedFormatting:true,tableFormatting:true,scriptFonts:true};
const template={mode:'rules',roles:{body:{cnFonts:['宋体'],enFonts:['Times New Roman'],sizes:[12],alignment:3},heading1:{sizes:[16]},tableBody:{sizes:[10.5]}}};
test('role scan distinguishes language slots, true headings, suspect headings and fake indentation without writes',async()=>{
 const f=fixture([{text:'正常中文 English。'},{text:'疑似标题',bold:true,size:16},{text:'正式标题',style:'Heading 1',size:18},{text:'  缩进正文。'}]);
 const r=await f.api.scan(enabled,template);assert.equal(f.writes,0);
 assert.deepEqual(Array.from(r.paragraphs,p=>p.role),['body','suspect','heading1','body']);
 assert.equal(r.issues.filter(i=>i.key==='mixedFormatting').length,0);assert.equal(r.issues.filter(i=>i.key==='fakeIndent').length,1);
 assert.ok(r.issues.some(i=>i.paragraphId===r.paragraphs[2].id&&i.field==='sizes'&&i.status==='不符合'));
});
test('table roles have row/column labels and merged cells are deduplicated',async()=>{
 const f=fixture([{text:'表头',table:true,header:true,row:1,size:14},{text:'表体',table:true,row:2,size:12}],{duplicateCell:true});
 const r=await f.api.scan(enabled,template);assert.equal(r.coverage.tableCells,2);assert.equal(r.paragraphs.length,2);assert.equal(r.paragraphs[0].role,'tableHeader');assert.match(r.paragraphs[1].label,/第 2 行第 1 列/);
 assert.ok(r.issues.some(i=>i.key==='tableFormatting'&&i.status==='不符合'));
});
test('mixed font detection is within each language and unknown values never pass a rule',async()=>{
 const f=fixture([{text:'中文中文。',char:i=>({NameFarEast:i<2?'宋体':'黑体'})},{text:'未知字号。'}]);f.chars.slice(f.paragraphs[1].start).forEach(c=>{c.Size=null;});
 const r=await f.api.scan(enabled,template);assert.ok(r.issues.some(i=>i.key==='mixedFormatting'));assert.ok(r.issues.some(i=>i.field==='sizes'&&i.status==='待复核'));
});
test('suspected title needs role confirmation before automatic repair is available',async()=>{
 const f=fixture([{text:'疑似标题',bold:true,size:18}]);let r=await f.api.scan(enabled,template);assert.equal(r.paragraphs[0].role,'suspect');assert.equal(r.issues.filter(i=>i.repairable).length,0);
 r=f.api.evaluate(template,enabled,{[r.paragraphs[0].id]:'heading1'});assert.ok(r.issues.some(i=>i.repairable));
});
test('repair preview is read-only, applies only selected fields and undo survives reopening',async()=>{
 const f=fixture([{text:'正文测试。',size:14}]);let r=await f.api.scan(enabled,template),issue=r.issues.find(i=>i.field==='sizes'&&i.status==='不符合');
 const p=await f.api.preview([issue.id],template,enabled);assert.equal(f.writes,0);await f.api.apply(p.token);assert.equal(f.chars[0].Size,12);assert.equal(f.doc.Content.Text,'正文测试。\r');
 const reopened=fixture([{text:'正文测试。',size:12}],{storage:f.storage});await reopened.api.undo();assert.equal(reopened.chars[0].Size,14);
});
test('complex objects and stale preview are refused before formatting changes',async()=>{
 const f=fixture([{text:'正文测试。',size:14,complex:true}]);const r=await f.api.scan(enabled,template),issue=r.issues.find(i=>i.repairable);await assert.rejects(f.api.preview([issue.id],template,enabled),/包含域/);assert.equal(f.writes,0);
 const g=fixture([{text:'正文测试。',size:14}]);const result=await g.api.scan(enabled,template),preview=await g.api.preview([result.issues.find(i=>i.field==='sizes').id],template,enabled);g.chars[0].Size=15;await assert.rejects(g.api.apply(preview.token),/格式已变化/);assert.equal(g.writes,0);
});
test('storage denial prevents repair writes, ignored host writes roll back and later manual changes block undo',async()=>{
 const f=fixture([{text:'正文测试。',size:14}],{noStorage:true});let r=await f.api.scan(enabled,template),p=await f.api.preview([r.issues.find(i=>i.field==='sizes').id],template,enabled);await assert.rejects(f.api.apply(p.token),/storage denied/);assert.equal(f.writes,0);
 const g=fixture([{text:'正文测试。',size:14}],{ignoreWrite:(key,value)=>key==='Size'&&value===12});r=await g.api.scan(enabled,template);p=await g.api.preview([r.issues.find(i=>i.field==='sizes').id],template,enabled);await assert.rejects(g.api.apply(p.token),/已恢复/);assert.equal(g.chars[0].Size,14);
 const h=fixture([{text:'正文测试。',size:14}]);r=await h.api.scan(enabled,template);p=await h.api.preview([r.issues.find(i=>i.field==='sizes').id],template,enabled);await h.api.apply(p.token);h.chars[0].Size=15;await assert.rejects(h.api.undo(),/手动修改/);
});

test('font-slot repair preserves Western font and paragraph fields while newline content stays unchanged',async()=>{
 const f=fixture([{text:'中文 English。',char:()=>({NameFarEast:'黑体'})}]);const r=await f.api.scan(enabled,template),issue=r.issues.find(i=>i.field==='cnFonts'&&i.status==='不符合');
 const plan=await f.api.preview([issue.id],template,enabled);await f.api.apply(plan.token);assert.equal(f.chars[0].NameFarEast,'宋体');assert.equal(f.chars[0].NameAscii,'Times New Roman');assert.equal(f.paragraphs[0].format.Alignment,3);
 await f.api.undo();assert.equal(f.chars[0].NameFarEast,'黑体');assert.equal(f.chars[0].NameAscii,'Times New Roman');
});
test('paragraph fixes restore line spacing and character-unit indentation through undo',async()=>{
 const f=fixture([{text:'正文测试。',format:{LineSpacingRule:4,LineSpacing:28,CharacterUnitFirstLineIndent:0,FirstLineIndent:0}}]);const t={mode:'rules',roles:{body:{lineRule:1,indentChars:2}}};
 const r=await f.api.scan(enabled,t),ids=r.issues.filter(i=>i.repairable).map(i=>i.id),p=await f.api.preview(ids,t,enabled);await f.api.apply(p.token);assert.equal(f.paragraphs[0].format.LineSpacingRule,1);assert.equal(f.paragraphs[0].format.CharacterUnitFirstLineIndent,2);
 await f.api.undo();assert.equal(f.paragraphs[0].format.LineSpacingRule,4);assert.equal(f.paragraphs[0].format.LineSpacing,28);assert.equal(f.paragraphs[0].format.CharacterUnitFirstLineIndent,0);
});
test('unsaved documents and added complex objects after preview cannot be repaired',async()=>{
 const f=fixture([{text:'正文测试。',size:14}]);const r=await f.api.scan(enabled,template);f.doc.FullName='未保存文档';await assert.rejects(f.api.preview([r.issues.find(i=>i.repairable).id],template,enabled),/切换|变化/);assert.equal(f.writes,0);
 const g=fixture([{text:'正文测试。',size:14}]);const result=await g.api.scan(enabled,template),plan=await g.api.preview([result.issues.find(i=>i.repairable).id],template,enabled);g.paragraphs[0].spec.complex=true;await assert.rejects(g.api.apply(plan.token),/包含域/);assert.equal(g.writes,0);
});
test('cancelled role scans do not expose incomplete snapshots for repair',async()=>{
 const f=fixture([{text:'正文测试。',size:14}]);await assert.rejects(f.api.scan(enabled,template,{shouldCancel:()=>true}),e=>e.code==='CANCELLED');await assert.rejects(f.api.preview(['0:6:sizes'],template,enabled),/切换|变化/);assert.equal(f.writes,0);
});

test('partially failed batches roll back previously completed entries and retain no false success',async()=>{
 const f=fixture([{text:'第一段正文。',size:14},{text:'第二段正文。',size:14}],{ignoreWrite:(key,value,count)=>key==='Size'&&value===12&&count>=2});
 const r=await f.api.scan(enabled,template),p=await f.api.preview(r.issues.filter(i=>i.field==='sizes').map(i=>i.id),template,enabled);await assert.rejects(f.api.apply(p.token),/已恢复/);
 assert.equal(f.chars[0].Size,14);assert.equal(f.chars[f.paragraphs[1].start].Size,14);assert.equal(f.storage.has('font-audit-format-fixes-v1'),false);
});
test('repair and undo refuse read-only or tracked revisions and do not auto-save',async()=>{
 const f=fixture([{text:'正文测试。',size:14}]);let saved=0;f.doc.Save=()=>{saved++;};const r=await f.api.scan(enabled,template),id=r.issues.find(i=>i.repairable).id;
 f.doc.TrackRevisions=true;await assert.rejects(f.api.preview([id],template,enabled),/启用修订/);f.doc.TrackRevisions=false;const p=await f.api.preview([id],template,enabled);await f.api.apply(p.token);assert.equal(saved,0);
 f.doc.ReadOnly=true;await assert.rejects(f.api.undo(),/只读/);
});

test('nested tables remain manual even if a user overrides the paragraph role',async()=>{
 const f=fixture([{text:'嵌套表格正文。',table:true,row:1,size:14}],{nested:true});let r=await f.api.scan(enabled,template);assert.equal(r.paragraphs[0].confidence,'unknown');
 const overrides={[r.paragraphs[0].id]:'body'};r=f.api.evaluate(template,enabled,overrides);const issue=r.issues.find(i=>i.repairable);await assert.rejects(f.api.preview([issue.id],template,enabled,overrides),/嵌套表格/);assert.equal(f.writes,0);
});

test('protection enabled after preview prevents applying the cached plan',async()=>{
 const f=fixture([{text:'正文测试。',char:()=>({NameFarEast:'黑体'})}]);
 const template={mode:'rules',roles:{body:{cnFonts:['宋体']}}},enabled={paragraphRoles:true};
 const result=await f.api.scan(enabled,template),issue=result.issues.find(i=>i.repairable);
 const plan=await f.api.preview([issue.id],template,enabled);f.doc.ProtectionType=2;
 await assert.rejects(f.api.apply(plan.token),/受保护/);assert.equal(f.writes,0);
});
