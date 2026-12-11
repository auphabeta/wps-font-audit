const {test}=require('node:test'),assert=require('node:assert/strict'),fixture=require('./review-fixture.cjs'),model=require('../ui/audit-model.js');
test('deterministic rules distinguish explicit black, unknown auto color, style and A4 violations',()=>{
 const rules=model.parseRules({mode:'rules',paper:'A4',blackOnly:'1',forbidEmphasis:'1',forbidHighlight:'1',forbidEmpty:'1',forbidHeader:'1',forbidPageNumber:'1'});
 const judge=(key,values)=>model.judge(key,{values,partial:false},rules);
 assert.equal(judge('paper',{PageWidth:595.28,PageHeight:841.89}),'符合');assert.equal(judge('paper',{PageWidth:612,PageHeight:792}),'不符合');assert.equal(judge('color',{Color:0}),'符合');assert.equal(judge('color',{Color:-16777216}),'待复核');assert.equal(judge('color',{Color:255}),'不符合');
 assert.equal(judge('emphasis',{Bold:0,Italic:0,Underline:0}),'符合');assert.equal(judge('emphasis',{Bold:-1,Italic:0,Underline:0}),'不符合');assert.equal(judge('emphasis',{Bold:0,Italic:null,Underline:0}),'待复核');assert.equal(judge('highlight',{HighlightColorIndex:7}),'不符合');assert.equal(judge('header',{hasContent:false}),'符合');assert.equal(judge('header',{hasContent:null}),'待复核');assert.equal(judge('pageNumber',{PAGE:1}),'不符合');
 assert.equal(model.judge('color',{values:{Color:255}},model.parseRules({mode:'distribution',blackOnly:'1'})),'仅统计');
});
test('project template separates body and table rules and leaves optional page limit disabled',()=>{
 const f=fixture([]),t=f.model.projectTemplate();assert.equal(t.roles.body.indentChars,2);assert.equal(t.roles.body.lineValue,30);assert.equal(t.roles.tableBody.firstLinePt,0);assert.equal(t.roles.tableBody.lineRule,undefined);assert.equal(t.checks.pageLimit,false);assert.equal(t.submissionRules.maxPages,200);assert.equal(t.submissionRules.identityTerms.length,0);assert.equal(f.model.importTemplate(f.model.exportTemplate(t)).global.forbidEmphasis,'1');
});
test('repaginated page count and native TOC are explicit findings, cover remains manual',async()=>{
 const f=fixture([{text:'技术标\r目录'}]);let repages=0;f.doc.Repaginate=()=>{repages++;};f.doc.ComputeStatistics=()=>201;f.doc.TablesOfContents={Count:1,Item:()=>({Range:{Start:0,End:1}})};
 const r=await f.submission.scan({pageLimit:true,tocCover:true},{submissionRules:{maxPages:200,forbidToc:true,forbidCover:true}});assert.equal(repages,1);assert.equal(r.items[0].rows[0].review.status,'不符合');assert.ok(r.items[1].rows.some(row=>row.review.certainty==='确定发现'&&row.review.status==='不符合'));assert.ok(r.items[1].rows.some(row=>row.review.title==='首页/封面复核'&&row.review.status==='待复核'));
});
test('identity terms are literal matches and phone/email remain candidates; stale confirmation is refused',async()=>{
 const f=fixture([{text:'供应商甲公司 联系13812345678 x@example.com'}]);const r=await f.submission.scan({identity:true},{submissionRules:{identityTerms:['甲公司']}});assert.ok(r.items[0].rows.some(row=>row.review.status==='不符合'&&row.review.certainty==='确定文本匹配'));const candidate=r.items[0].rows.find(row=>row.review.title==='疑似联系方式');assert.equal(candidate.review.status,'待复核');await f.submission.confirm(candidate.review.id,'符合');assert.equal(candidate.review.certainty,'人工确认');f.doc.Content.Text+='编辑';await assert.rejects(f.submission.confirm(candidate.review.id,'不符合'),/变化/);
});
test('image content review is an explicit manual queue and resets confirmation on rescan',async()=>{
 const f=fixture([{text:'\u0001'}]);f.doc.InlineShapes={Count:1,Item:()=>({Type:3,Range:{Start:0,End:1,StoryType:1}})};f.doc.Shapes={Count:0};let r=await f.submission.scan({imageContentReview:true},{});assert.equal(r.items[0].rows.length,3);const row=r.items[0].rows[0];assert.match(row.review.current,/未分析图片像素/);assert.equal(row.review.status,'待复核');await f.submission.confirm(row.review.id,'符合');assert.equal(row.review.status,'符合');r=await f.submission.scan({imageContentReview:true},{});assert.equal(r.items[0].rows[0].review.status,'待复核');
});
test('missing collections and pagination do not create passes, disabled modules do not read their API',async()=>{
 const f=fixture([{text:'正文'}]);const r=await f.submission.scan({pageLimit:true,tocCover:true,imageContentReview:true},{});assert.ok(r.items.every(i=>i.status==='partial'));let read=0;Object.defineProperty(f.doc,'InlineShapes',{get(){read++;return {Count:0};}});await f.submission.scan({identity:true},{});assert.equal(read,0);
});

test('table appearance checks visible border colors and non-colorful background without inventing pixels',async()=>{
 const f=fixture([{text:'表体。',table:true}]);f.cells[0].Shading={BackgroundPatternColor:16777215,Texture:0};f.cells[0].Borders={Item:side=>({LineStyle:1,Color:side===-1?255:0})};const r=await f.submission.scan({tableAppearance:true},{});assert.equal(r.items[0].rows.filter(row=>row.review.status==='不符合').length,1);assert.equal(r.items[0].rows.filter(row=>row.review.status==='符合').length,4);
});
test('submission stage rejects a changed prior snapshot and respects cancellation',async()=>{
 const f=fixture([{text:'正文。'}]),expected=await f.submission.capture();f.doc.Content.Text+='修改';await assert.rejects(f.submission.scan({identity:true},{},{expected}),e=>e.code==='DOCUMENT_CHANGED');
 const many=fixture([{text:'甲公司 '.repeat(30)}]);await assert.rejects(many.submission.scan({identity:true},{submissionRules:{identityTerms:['甲公司']}},{shouldCancel:()=>true}),e=>e.code==='CANCELLED');
});
