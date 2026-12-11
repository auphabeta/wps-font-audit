const {test}=require('node:test'),assert=require('node:assert/strict'),fixture=require('./review-fixture.cjs');
const enabled={tableAlignment:true,cellVerticalAlignment:true,tableTextAlignment:true},template={tableRules:{tableAlignment:1,cellVerticalAlignment:1,tableTextAlignment:0}};
function setup(options={}){return fixture([{text:'第一格。',table:true,vertical:0,format:{Alignment:3}},{text:'第二格。',table:true,row:2,vertical:0,format:{Alignment:3}}],options);}
test('table repair previews without writing, bulk applies only alignment fields and undo restores',async()=>{
 const f=setup(),result=await f.api.scan(enabled,template),ids=result.issues.filter(i=>i.repairable).map(i=>i.id);
 const preview=await f.api.preview(ids,template,enabled);assert.equal(f.doc.Tables.Item(1).Rows.Alignment,0);assert.equal(f.cells[0].VerticalAlignment,0);
 await f.api.apply(preview.token);assert.equal(f.doc.Tables.Item(1).Rows.Alignment,1);assert.equal(f.cells[0].VerticalAlignment,1);assert.equal(f.paragraphs[0].format.Alignment,0);assert.equal(f.paragraphs[0].format.FirstLineIndent,24);
 const rescanned=await f.api.scan(enabled,template);assert.equal(rescanned.summary.tableAudit.problems,0);await f.api.undo();assert.equal(f.doc.Tables.Item(1).Rows.Alignment,0);assert.equal(f.cells[0].VerticalAlignment,0);assert.equal(f.paragraphs[0].format.Alignment,3);
});
test('selected repair changes only the selected cell and rejects stale scan properties',async()=>{
 const f=setup(),r=await f.api.scan(enabled,template),issue=r.issues.find(i=>i.key==='cellVerticalAlignment');const p=await f.api.preview([issue.id],template,enabled);await f.api.apply(p.token);assert.equal(f.cells[0].VerticalAlignment,1);assert.equal(f.cells[1].VerticalAlignment,0);assert.equal(f.doc.Tables.Item(1).Rows.Alignment,0);
 await f.api.scan(enabled,template);f.cells[1].VerticalAlignment=3;const changed=f.api.evaluate(template,enabled).issues.find(i=>i.key==='cellVerticalAlignment'&&i.where.includes('第 2 行'));await assert.rejects(f.api.preview([changed.id],template,enabled),/扫描后/);
});
test('table structure changes invalidate preview; ignored native writes roll back touched entries',async()=>{
 const f=setup(),r=await f.api.scan(enabled,template),ids=r.issues.filter(i=>i.repairable).map(i=>i.id),p=await f.api.preview(ids,template,enabled);f.doc.Tables.Item(1).Range.End++;
 await assert.rejects(f.api.apply(p.token),/结构/);assert.equal(f.cells[0].VerticalAlignment,0);
 const g=setup(),rr=await g.api.scan(enabled,template),plan=await g.api.preview(rr.issues.filter(i=>i.repairable).map(i=>i.id),template,enabled);
 Object.defineProperty(g.cells[0],'VerticalAlignment',{get:()=>0,set(){}});await assert.rejects(g.api.apply(plan.token),/已恢复/);assert.equal(g.doc.Tables.Item(1).Rows.Alignment,0);
});
test('issue highlight uses persistent original colors and clear recovers after reopening',async()=>{
 const f=setup(),r=await f.api.scan(enabled,template),ids=r.issues.filter(i=>i.repairable).map(i=>i.id);const mark=await f.api.mark(ids,template,enabled,{},6);assert.ok(mark.applied>0);assert.ok(f.chars.every(c=>c.HighlightColorIndex===6));
 await f.api.clearMarks();assert.ok(f.chars.every(c=>c.HighlightColorIndex===7));
 const blocked=setup({noStorage:true}),rr=await blocked.api.scan(enabled,template);await assert.rejects(blocked.api.mark(rr.issues.filter(i=>i.repairable).map(i=>i.id),template,enabled,{},6),/恢复记录/);assert.ok(blocked.chars.every(c=>c.HighlightColorIndex===7));
});

test('pending highlight survives reopening and repair clears highlights before applying',async()=>{
 const f=setup(),r=await f.api.scan(enabled,template),ids=r.issues.filter(i=>i.repairable).map(i=>i.id);await f.api.mark(ids,template,enabled,{},6);
 const reopened=setup({storage:f.storage});reopened.chars.forEach(c=>c.HighlightColorIndex=6);await reopened.api.clearMarks();assert.ok(reopened.chars.every(c=>c.HighlightColorIndex===7));
 const g=setup(),rr=await g.api.scan(enabled,template),selected=rr.issues.filter(i=>i.repairable).map(i=>i.id);await g.api.mark(selected,template,enabled,{},6);const preview=await g.api.preview(selected,template,enabled);await g.api.apply(preview.token);assert.ok(g.chars.every(c=>c.HighlightColorIndex===7));
});

test('format repair recovery persists across reopening for table and cell entries',async()=>{
 const f=setup(),r=await f.api.scan(enabled,template),plan=await f.api.preview(r.issues.filter(i=>i.repairable).map(i=>i.id),template,enabled);await f.api.apply(plan.token);
 const reopened=setup({storage:f.storage,tableAlignment:1});reopened.cells.forEach(c=>c.VerticalAlignment=1);reopened.paragraphs.forEach(p=>p.format.Alignment=0);await reopened.api.undo();assert.equal(reopened.doc.Tables.Item(1).Rows.Alignment,0);assert.ok(reopened.cells.every(c=>c.VerticalAlignment===0));
});
