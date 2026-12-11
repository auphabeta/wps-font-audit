const {test}=require('node:test');
const assert=require('node:assert/strict');
const {build}=require('../ui/report.js');
function data(){return {documentName:'文档<script>alert(1)</script>.docx',scannedAt:'2026/12/9 12:00',version:'0.3.1',checks:[{key:'font',name:'字体',enabled:true},{key:'size',name:'字号',enabled:true},{key:'comments',name:'批注',enabled:false},{key:'author',name:'作者',enabled:true}],fonts:{totalCharacters:10,totalLocations:2,warnings:['范围不完整'],fonts:[{name:'宋体',characters:10,occurrences:2,samples:['<img src=x onerror=alert(1)>']}]},formats:{items:[{key:'size',status:'complete',rows:[{value:'字号: 12',count:2,partial:false,locations:[{label:'正文字符 0–5',start:0,end:5}]}]},{key:'author',status:'partial',rows:[]}]}};}
test('summary report includes aggregate counts, scope, status and print support',()=>{
 const html=build(data());for(const value of ['汇总摘要','未启用','未检查','10 个字符','100.00%','window.print()','@media print','扫描完成时间','审计分类汇总'])assert.ok(html.includes(value),value);
 assert.doesNotMatch(html,/字号: 12|字符 0–5|<script src|<img /);assert.match(html,/&lt;script&gt;alert/);
});
test('summary never serializes private details even when legacy options request them',()=>{
 const d=data();d.formats.items.push({key:'comments',status:'complete',rows:[{value:'秘密正文-ABC',count:1,locations:[{label:'私密位置',start:0,end:4}]}]});
 d.formats.items[1].rows=[{value:'作者私密姓名',locations:[],count:1}];
 d.reviewSummary={summary:{paragraphs:1,suspects:0,ignored:0},coverage:{tableCells:0,missing:['敏感范围描述']},template:{name:'秘密模板',roles:{}},overrides:{'私密角色位置':'body'}};
 const html=build(d,{includeMetadata:true,includeSamples:true});assert.doesNotMatch(html,/作者私密姓名|秘密正文-ABC|私密位置|私密角色位置|秘密模板|敏感范围描述|&lt;img src=x|confirmedRoles/);assert.match(html,/角色审查汇总/);
});
test('partial and format-only summaries do not invent font results or overall passes',()=>{
 const d=data();d.fonts=null;d.checks[0].enabled=false;d.incomplete='秘密失败细节';
 const html=build(d);assert.doesNotMatch(html,/<h2>字体汇总|秘密失败细节/);assert.match(html,/未完整完成|无法读取/);assert.match(html,/不代表文档符合规范/);
});
test('summary counts rule mismatches without exporting current-target evidence',()=>{
 const d=data();d.rules=require('../ui/audit-model.js').parseRules({mode:'rules',sizes:'16'});d.formats.items[0].rows[0].values={Size:12};
 const html=build(d);assert.match(html,/按人工规范核对/);assert.match(html,/不符合条目/);assert.doesNotMatch(html,/字号: 12|允许字号：16|正文字符/);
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

test('table audit summary reports counts without table positions or cell contents',()=>{
 const d=data();d.checks=[{key:'tableAlignment',name:'表格整体对齐',enabled:true}];d.fonts=null;d.formats={items:[{key:'tableAlignment',status:'complete',rows:[{count:1,locations:[{label:'表 9 私密定位',start:2,end:20}],review:{status:'不符合',current:'私密当前',expected:'私密目标'}}]}]};d.reviewSummary={summary:{paragraphs:0,suspects:0,ignored:0},coverage:{tableCells:0,missing:[]},template:{tableRules:{tableAlignment:1}}};
 const html=build(d);assert.match(html,/包含图片\/表格独立目标核对/);assert.match(html,/表格整体对齐/);assert.doesNotMatch(html,/私密定位|私密当前|私密目标/);
});

test('submission summary separates automatic/manual failures and does not leak identity or image notes',()=>{
 const d=data();d.checks.push({key:'identity',name:'身份信息',enabled:true},{key:'imageContentReview',name:'图片内容复核',enabled:true});d.formats.items.push({key:'identity',status:'complete',rows:[{value:'秘密供应商词',count:1,locations:[{label:'秘密位置',start:0,end:5}],review:{status:'不符合',certainty:'确定文本匹配',current:'秘密供应商词'}}]},{key:'imageContentReview',status:'complete',rows:[{value:'内部图片说明',count:1,locations:[],review:{status:'不符合',certainty:'人工确认',current:'内部图片说明'}}]});
 const html=build(d);assert.match(html,/项目规则与人工复核摘要/);assert.match(html,/人工确认不符合/);assert.doesNotMatch(html,/秘密供应商词|秘密位置|内部图片说明/);
});
