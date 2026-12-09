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

test('role review report preserves current-target evidence, coverage and template without executing supplied text',()=>{
 const d=data();d.checks.push({key:'paragraphRoles',name:'段落角色与规范',enabled:true});d.formats.items.push({key:'paragraphRoles',status:'complete',rows:[{value:'第 1 段 · 字号 14 → 12',count:1,locations:[{start:0,end:6,label:'第 1 段'}],review:{current:'14 磅',expected:'12 磅',status:'不符合'},partial:false}]});
 d.reviewSummary={summary:{paragraphs:1,suspects:0,ignored:0},coverage:{tableCells:0,runs:1,missing:['文本框未检查'],scope:'正文'},template:{name:'<script>bad</script>',mode:'rules',roles:{body:{sizes:[12]}}},overrides:{'0:6':'body'}};
 const html=build(d);assert.match(html,/结构与角色审查/);assert.match(html,/14 磅 → 12 磅/);assert.match(html,/文本框未检查/);assert.match(html,/confirmedRoles/);assert.doesNotMatch(html,/<script>bad/);
});

test('native report save verifies disk contents, cancellation and unsupported hosts',async()=>{
 const report=require('../ui/report.js');let writes=0,body='',path='';
 const dialog={Show:()=>-1,SelectedItems:{Item:()=>'/tmp/扫描报告.html'}};
 const env={Application:{FileDialog:type=>{assert.equal(type,2);return dialog;},FileSystem:{writeFileString:()=>{throw Error('path cannot contains /');},readFileString:()=>{throw Error('legacy read must not run');},writeAsBinaryString:(p,t)=>{writes++;path=p;body=t;},readAsBinaryString:()=>body}}};
 assert.equal((await report.save('<html>中文 Aa 😀</html>','报告.html',env)).path,'/tmp/扫描报告.html');assert.equal(writes,1);assert.equal(path,'/tmp/扫描报告.html');assert.equal(Buffer.from(body,'latin1').toString('utf8'),'<html>中文 Aa 😀</html>');
 dialog.Show=()=>0;assert.equal((await report.save('x','报告.html',env)).cancelled,true);assert.equal(writes,1);
 await assert.rejects(report.save('x','报告.html',{}),/尚未保存/);
 dialog.Show=()=>-1;env.Application.FileSystem.readAsBinaryString=()=>'';await assert.rejects(report.save('x','报告.html',env),/未能确认文件内容一致/);
 dialog.SelectedItems.Item=()=>'/tmp/original.docx';await assert.rejects(report.save('x','报告.html',env),/无法检查/);assert.equal(writes,2);
});

test('report save handles Word suffixes and selects HTML filter without overwriting corrected targets',async()=>{
 const report=require('../ui/report.js');let selected='/tmp/报告.html.docx',written='',body='';
 const dialog={Show:()=>-1,SelectedItems:{Item:()=>selected},Filters:{Count:2,Item:i=>({Extensions:i===2?'*.htm;*.html':'*.docx'})}};
 const fs={Exists:()=>false,writeAsBinaryString:(p,t)=>{written=p;body=t;},readAsBinaryString:()=>body};const env={Application:{FileDialog:()=>dialog,FileSystem:fs}};
 assert.equal((await report.save('内容','报告.html',env)).path,'/tmp/报告.html');assert.equal(dialog.FilterIndex,2);
 selected='/tmp/原文件.docx.html';assert.equal((await report.save('内容','报告.html',env)).path,selected);
 selected='C:\\报告\\审计.html.docx';assert.equal((await report.save('内容','报告.html',env)).path,'C:\\报告\\审计.html');
 selected='/tmp/报告';assert.equal((await report.save('内容','报告.html',env)).path,'/tmp/报告.html');
 fs.Exists=()=>true;written='';await assert.rejects(report.save('内容','报告.html',env),/已存在/);assert.equal(written,'');
});

test('report verification accepts decoded UTF-8 text, BOM and delayed native reads but rejects corruption',async()=>{
 const report=require('../ui/report.js'),html='<html>中文 😀</html>';let saved='',reads=0;
 const fs={writeAsBinaryString:(p,b)=>{saved=b;},readAsBinaryString:()=>{reads++;return reads===1?'':html;}};
 const env={Application:{FileDialog:()=>({Show:()=>-1,SelectedItems:{Item:()=>'/tmp/报告.html'}}),FileSystem:fs}};
 await report.save(html,'报告.html',env);assert.equal(reads,2);
 fs.readAsBinaryString=()=>'\ufeff'+html;await report.save(html,'报告.html',env);
 fs.readAsBinaryString=()=>'\xef\xbb\xbf'+saved;await report.save(html,'报告.html',env);
 fs.readAsBinaryString=()=>saved.slice(0,-1);await assert.rejects(report.save(html,'报告.html',env),/预期字节数/);
});

test('overwrite verification accepts signed-byte bridge representations and independent exact text reads',async()=>{
 const report=require('../ui/report.js'),html='<html>覆盖报告 😀</html>';let stored='',writes=0;
 const fs={writeAsBinaryString:(p,b)=>{stored=b;writes++;},readAsBinaryString:()=>Array.from(stored,c=>String.fromCharCode(c.charCodeAt(0)>127?0xff00|c.charCodeAt(0):c.charCodeAt(0))).join('')};
 const env={Application:{FileDialog:()=>({Show:()=>-1,SelectedItems:{Item:()=>'/tmp/已有报告.html'}}),FileSystem:fs}};
 await report.save(html,'报告.html',env);assert.equal(writes,1);
 fs.readAsBinaryString=()=>stored.replace('html','xxxx');fs.ReadFile=()=>html;await report.save(html,'报告.html',env);
 fs.ReadFile=()=>'<html>旧报告</html>';await assert.rejects(report.save(html,'报告.html',env),/首个差异位置/);
});
