const {test}=require('node:test'),assert=require('node:assert/strict'),fixture=require('./review-fixture.cjs');
const enabled={tableAlignment:true,cellVerticalAlignment:true,tableTextAlignment:true};
const template={tableRules:{tableAlignment:1,cellVerticalAlignment:1,tableTextAlignment:0}};
test('three table alignments are independent, read-only, and include empty merged cells once',async()=>{
 const f=fixture([{text:'',table:true,vertical:0,format:{Alignment:0}},{text:'表内正文。',table:true,vertical:1,row:2,format:{Alignment:3}}],{duplicateCell:true,tableAlignment:1});
 const r=await f.api.scan(enabled,template);assert.equal(f.writes,0);
 assert.equal(r.items.find(i=>i.key==='tableAlignment').rows.length,1);
 assert.equal(r.items.find(i=>i.key==='tableAlignment').rows[0].review.status,'符合');
 const cells=r.items.find(i=>i.key==='cellVerticalAlignment').rows;assert.equal(cells.length,2);assert.equal(cells[0].review.status,'不符合');assert.equal(cells[1].review.status,'符合');
 const paras=r.items.find(i=>i.key==='tableTextAlignment').rows;assert.equal(paras.length,2);assert.equal(paras[0].review.status,'符合');assert.equal(paras[1].review.status,'不符合');assert.match(paras[1].review.where,/第 2 行/);
 assert.ok(r.issues.filter(i=>i.status==='不符合').every(i=>i.repairable));await f.api.locate(paras[1].locations[0]);assert.equal(f.app.Selection.Range.Start,f.paragraphs[1].start);
});
test('table horizontal checks read all paragraphs in a cell',async()=>{
 const f=fixture([{text:'第一段。',table:true,format:{Alignment:0}},{text:'第二段。',table:true,format:{Alignment:1}}]);
 const ranges=f.cells.map(c=>c.Range.Paragraphs.Item(1).Range);f.cells[0].Range.Paragraphs={Count:2,Item:i=>({Range:ranges[i-1]})};f.doc.Tables.Item=()=>({Rows:{Alignment:1},NestingLevel:1,Range:{Start:0,End:f.doc.Content.End,Cells:{Count:1,Item:()=>f.cells[0]}}});
 const r=await f.api.scan({tableTextAlignment:true},template);assert.equal(r.items[0].rows.length,2);assert.equal(r.items[0].rows[1].review.status,'不符合');assert.match(r.items[0].rows[1].review.where,/段 2/);
});
test('disabled table properties are not read and unset targets only collect distribution',async()=>{
 const f=fixture([{text:'内容。',table:true}]);let verticalReads=0;Object.defineProperty(f.cells[0],'VerticalAlignment',{get(){verticalReads++;return 0;}});
 const r=await f.api.scan({tableAlignment:true},{});assert.equal(verticalReads,0);assert.deepEqual(Array.from(r.items,i=>i.key),['tableAlignment']);assert.equal(r.items[0].rows[0].review.status,'仅统计');
 const old=await f.api.scan({paragraphRoles:true},template);assert.equal(verticalReads,0);assert.ok(!old.items.some(i=>i.key==='tableAlignment'));
});
test('nested, mixed and unavailable properties are review findings, not passes',async()=>{
 const f=fixture([{text:'内容。',table:true}],{nested:true,tableAlignment:1});const r=await f.api.scan(enabled,template);assert.ok(r.issues.every(i=>i.status==='待复核'));
 const missing=fixture([{text:'内容。',table:true}],{tableAlignment:9999999});delete missing.cells[0].VerticalAlignment;missing.paragraphs[0].format.Alignment=null;
 const unknown=await missing.api.scan(enabled,template);assert.ok(unknown.issues.every(i=>i.status==='待复核'));assert.ok(unknown.items.every(i=>i.rows[0].partial));
});
test('missing table or paragraph collections remain explicitly incomplete',async()=>{
 const f=fixture([{text:'正文。'}]);f.doc.Tables={Count:9999999};const r=await f.api.scan(enabled,template);assert.ok(r.items.every(i=>i.status==='partial'));
 const p=fixture([{text:'内容。',table:true}]);delete p.cells[0].Range.Paragraphs;const partial=await p.api.scan({tableTextAlignment:true},template);assert.equal(partial.items[0].status,'partial');assert.equal(partial.items[0].rows.length,0);
});
test('no tables is a completed empty scope and stale table locations are refused',async()=>{
 const f=fixture([{text:'正文。'}]);const r=await f.api.scan(enabled,template);assert.ok(r.items.every(i=>i.status==='complete'&&!i.rows.length));
 const t=fixture([{text:'内容。',table:true}]);const scanned=await t.api.scan(enabled,template);t.doc.Content.Text+='编辑';await assert.rejects(t.api.locate(scanned.items[0].rows[0].locations[0]),/正文已变化/);
});
test('table targets and audit switches survive template export and validate native enum values',()=>{
 const f=fixture([]),model=f.model;const t=model.importTemplate(model.exportTemplate({...template,checks:enabled}));assert.equal(t.tableRules.cellVerticalAlignment,1);assert.equal(t.checks.tableTextAlignment,true);
 assert.throws(()=>model.normalize({tableRules:{cellVerticalAlignment:2}}),/目标无效/);assert.throws(()=>model.normalize({tableRules:{tableAlignment:true}}),/目标无效/);assert.deepEqual(Object.keys(model.normalize({}).tableRules),[]);
});

test('problem tables deduplicate across cells and categories and separate manual review',async()=>{
 const f=fixture([{text:'第一格。',table:true,vertical:0,format:{Alignment:3}},{text:'第二格。',table:true,vertical:0,row:2,format:{Alignment:3}}],{tableAlignment:0});
 const r=await f.api.scan(enabled,template);assert.equal(r.summary.tableAudit.checked,1);assert.equal(r.summary.tableAudit.problems,1);assert.equal(r.summary.tableAudit.manual,0);assert.equal(r.issues.filter(i=>i.status==='不符合').length,5);
 assert.ok(r.items.every(i=>i.tableSummary.problems===1));
 const nested=fixture([{text:'内容。',table:true}],{nested:true});const m=await nested.api.scan(enabled,template);assert.equal(m.summary.tableAudit.problems,0);assert.equal(m.summary.tableAudit.manual,1);
});
