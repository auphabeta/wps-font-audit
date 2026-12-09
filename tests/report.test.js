const {test}=require('node:test');
const assert=require('node:assert/strict');
const {build}=require('../ui/report.js');
function data(){return {documentName:'文档<script>alert(1)</script>.docx',scannedAt:'2026/12/9 12:00',version:'0.3.1',checks:[{key:'font',name:'字体',enabled:true},{key:'size',name:'字号',enabled:true},{key:'comments',name:'批注',enabled:false},{key:'author',name:'作者',enabled:true}],fonts:{totalCharacters:10,totalLocations:2,warnings:['范围不完整'],fonts:[{name:'宋体',characters:10,occurrences:2,samples:['<img src=x onerror=alert(1)>']}]},formats:{items:[{key:'size',status:'complete',rows:[{value:'字号: 12',count:2,partial:false,locations:[{label:'正文字符 0–5',start:0,end:5}]}]},{key:'author',status:'partial',rows:[]}]}};}
test('report includes scan scope, counts, incomplete reads, locations and print support',()=>{
 const html=build(data(),{includeMetadata:true,includeSamples:true});for(const value of ['未启用','未检查','无法读取','10 个字符','100.00%','字号: 12','字符 0–5','范围不完整','window.print()','@media print','扫描完成时间'])assert.ok(html.includes(value),value);
 assert.match(html,/<meta http-equiv="Content-Security-Policy"/);assert.doesNotMatch(html,/<link|<script src|<img /);
});
test('all document supplied strings are escaped as inert report text',()=>{
 const html=build(data(),{includeMetadata:true,includeSamples:true});assert.doesNotMatch(html,/<script>alert|<img src/);
 assert.match(html,/&lt;script&gt;alert/);assert.match(html,/&lt;img src=x/);
});
test('format-only reports never invent font results or mark failed reads as absent findings',()=>{
 const d=data();d.fonts=null;d.checks[0].enabled=false;const html=build(d,{includeMetadata:true,includeSamples:true});
 assert.doesNotMatch(html,/<h2>字体统计/);assert.match(html,/未获取到结果，需人工确认/);
});

test('privacy options remove metadata and samples from actual exported HTML',()=>{
 const d=data();d.formats.items.push({key:'comments',status:'complete',rows:[{value:'秘密正文-ABC',count:1,locations:[{label:'第 1 项',start:0,end:4}],partial:false}]});
 d.formats.items.find(i=>i.key==='author').rows=[{value:'作者私密姓名',count:1,locations:[],partial:false}];
 const html=build(d);assert.doesNotMatch(html,/作者私密姓名|秘密正文-ABC|&lt;img src=x/);assert.match(html,/内容已隐藏/);
 assert.match(build(d,{includeMetadata:true,includeSamples:true}),/作者私密姓名|秘密正文-ABC/);
});
test('partial report records failure reason and manual standards without a global pass claim',()=>{
 const d=data();d.incomplete='扫描已取消';d.rules=require('../ui/audit-model.js').parseRules({mode:'rules',sizes:'16'});d.formats.items[0].rows[0].values={Size:12};
 const html=build(d);assert.match(html,/扫描已取消/);assert.match(html,/需关注的规范差异/);assert.match(html,/不符合/);assert.match(html,/允许字号：16/);
});
