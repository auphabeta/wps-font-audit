const {test}=require('node:test'),assert=require('node:assert/strict'),fixture=require('./review-fixture.cjs');
const enabled={imageAlignment:true},template={imageRules:{alignment:1,relativeTo:0}};
function imageFixture(){
 const f=fixture([{text:'\u0001',format:{Alignment:1,LeftIndent:0,RightIndent:0,FirstLineIndent:0}}]);
 const range=f.doc.Range(0,1),pr=f.doc.Range(0,2);pr.InlineShapes={Count:1};pr.StoryType=range.StoryType=1;range.Paragraphs={Count:1,Item:()=>({Range:pr})};
 const inline={Type:3,Range:range};f.doc.InlineShapes={Count:1,Item:()=>inline};f.doc.Shapes={Count:0};return {...f,inline,pr,range};
}
test('standalone inline images support independent targets, missing target statistics and read-only location',async()=>{
 const f=imageFixture(),r=await f.api.scan(enabled,template);assert.equal(r.items.length,1);assert.equal(r.items[0].key,'imageAlignment');assert.equal(r.issues[0].status,'符合');assert.equal(r.issues[0].repairable,false);await f.api.locate(r.items[0].rows[0].locations[0]);
 f.paragraphs[0].format.Alignment=0;assert.equal((await f.api.scan(enabled,template)).issues[0].status,'不符合');assert.equal((await f.api.scan(enabled,{})).issues[0].status,'仅统计');
});
test('inline image mixed text, multiple pictures, indents and missing properties are manual review',async()=>{
 const f=imageFixture();f.doc.Content.Text='图文';let r=await f.api.scan(enabled,template);assert.equal(r.issues[0].status,'待复核');
 f.doc.Content.Text='\u0001\r';f.pr.InlineShapes.Count=2;r=await f.api.scan(enabled,template);assert.equal(r.issues[0].status,'待复核');
 f.pr.InlineShapes.Count=1;f.paragraphs[0].format.FirstLineIndent=24;r=await f.api.scan(enabled,template);assert.equal(r.issues[0].status,'待复核');
 f.paragraphs[0].format.FirstLineIndent=0;delete f.range.StoryType;r=await f.api.scan(enabled,template);assert.equal(r.issues[0].status,'待复核');
});
test('floating images compare actual alignment constants and reference, never anchor paragraph alignment',async()=>{
 const f=imageFixture();f.doc.InlineShapes.Count=0;f.doc.Shapes={Count:1,Item:()=>({Type:13,ID:1,Anchor:f.range,Left:-999995,RelativeHorizontalPosition:0,Rotation:0,LeftRelative:-999999})};
 f.paragraphs[0].format.Alignment=0;let r=await f.api.scan(enabled,template);assert.equal(r.issues[0].status,'符合');assert.match(r.issues[0].where,/锚点/);
 r=await f.api.scan(enabled,{imageRules:{alignment:1,relativeTo:1}});assert.equal(r.issues[0].status,'待复核');
 f.doc.Shapes.Item=()=>({Type:13,ID:1,Anchor:f.range,Left:123,RelativeHorizontalPosition:0,Rotation:0,LeftRelative:-999999});r=await f.api.scan(enabled,template);assert.equal(r.issues[0].status,'待复核');
});
test('groups and unknown types are manual, unrelated shapes and other stories are excluded',async()=>{
 const f=imageFixture();f.doc.InlineShapes.Count=0;const objects=[{Type:6,Anchor:f.range},{Type:17,Anchor:f.range},{Type:13,Anchor:{StoryType:2}},{Anchor:f.range}];f.doc.Shapes={Count:objects.length,Item:i=>objects[i-1]};const r=await f.api.scan(enabled,template);assert.equal(r.issues.length,2);assert.ok(r.issues.every(i=>i.status==='待复核'));
});
test('missing image collections are incomplete and disabled image checks read no collections',async()=>{
 const f=imageFixture();delete f.doc.Shapes;const r=await f.api.scan(enabled,template);assert.equal(r.items[0].status,'partial');let reads=0;Object.defineProperty(f.doc,'InlineShapes',{get(){reads++;return {Count:0};}});await f.api.scan({tableAlignment:true},{});assert.equal(reads,0);
});
test('empty image scope completes, duplicate ranges deduplicate, and image templates round-trip',async()=>{
 const f=imageFixture();f.doc.InlineShapes.Count=2;let r=await f.api.scan(enabled,template);assert.equal(r.issues.length,1);
 f.doc.InlineShapes.Count=0;r=await f.api.scan(enabled,template);assert.equal(r.items[0].rows.length,0);assert.equal(r.items[0].status,'complete');
 const t=f.model.importTemplate(f.model.exportTemplate({...template,checks:enabled}));assert.equal(t.imageRules.alignment,1);assert.equal(t.checks.imageAlignment,true);assert.throws(()=>f.model.normalize({imageRules:{alignment:3}}),/无效/);
});

test('independent inline image can repair paragraph alignment and undo; floating repair remains unavailable',async()=>{
 const f=imageFixture();f.paragraphs[0].format.Alignment=0;const originalRange=f.doc.Range;f.doc.Range=(a,b)=>{const r=originalRange(a,b);r.InlineShapes={Count:1};return r;};
 const result=await f.api.scan(enabled,template),issue=result.issues[0];assert.equal(issue.repairable,true);const plan=await f.api.preview([issue.id],template,enabled);await f.api.apply(plan.token);assert.equal(f.paragraphs[0].format.Alignment,1);await f.api.undo();assert.equal(f.paragraphs[0].format.Alignment,0);
});
