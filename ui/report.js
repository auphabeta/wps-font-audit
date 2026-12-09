/* 离线报告生成器。文档内容只作为转义后的文本写入，不加载外部资源。 */
(function(root){
  'use strict';
  function esc(value){return String(value==null?'':value).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function table(head,rows){return '<div class="table-wrap"><table><thead><tr>'+head.map(function(v){return '<th>'+esc(v)+'</th>';}).join('')+'</tr></thead><tbody>'+rows.map(function(row){return '<tr>'+row.map(function(v){return '<td>'+esc(v)+'</td>';}).join('')+'</tr>';}).join('')+'</tbody></table></div>';}
  var model=root.AuditModel||(typeof require==='function'?require('./audit-model.js'):null);
  function build(data,options){
    var opts=options||{},includeMetadata=!!opts.includeMetadata,includeSamples=!!opts.includeSamples;
    var fonts=data.fonts, formats=data.formats, items=formats?formats.items:[], checks=data.checks;
    var content='<header><small>DOCUMENT AUDIT / 扫描记录</small><h1>文档扫描报告</h1><p>'+esc(data.documentName)+'</p></header><dl><dt>扫描完成时间</dt><dd>'+esc(data.scannedAt)+'</dd><dt>插件版本</dt><dd>'+esc(data.version)+'</dd><dt>检查性质</dt><dd>格式分布与人工规范核对 · 具体标准见扫描摘要</dd></dl>';
    content+='<aside>本报告是扫描时的快照，不会随文档编辑自动更新。差异不等于错误，“未检查”或“无法读取”不表示没有问题。作者、批注等内容可能包含隐私，分享前请核对。</aside>';
    if(data.incomplete)content+='<aside>扫描未完整完成：'+esc(data.incomplete)+'。以下保留已完成的分类。</aside>';
    content+='<h2>扫描摘要</h2><p>'+esc(checks.filter(function(c){return model.status(c,fonts,formats)==='已完成';}).length)+' 项已完成 · '+esc(checks.filter(function(c){return c.enabled&&model.status(c,fonts,formats)!=='已完成';}).length)+' 项未完整完成 · '+esc(checks.filter(function(c){return !c.enabled;}).length)+' 项未启用</p><p>'+esc(model.ruleSummary(data.rules))+'</p><p>隐私选项：'+(includeMetadata?'包含':'隐藏')+'作者与元信息；'+(includeSamples?'包含':'隐藏')+'文字示例与附加内容。</p>';
    if(data.reviewSummary){var review=data.reviewSummary;content+='<h2>结构与角色审查</h2><p>模板：'+esc(review.template.name)+' · '+esc(review.template.mode==='rules'?'按分角色规范核对':'仅查看分布')+'</p><p>'+esc(review.summary.paragraphs)+' 段 · '+esc(review.coverage.tableCells)+' 个去重单元格 · '+esc(review.coverage.runs)+' 个字符格式片段 · '+esc(review.summary.suspects)+' 段疑似标题 · '+esc(review.summary.ignored)+' 段明确忽略</p><p>范围：'+esc(review.coverage.scope)+'</p>';if(review.coverage.missing.length)content+='<aside>'+review.coverage.missing.map(esc).join('<br>')+'</aside>';content+='<details><summary>本次角色模板与人工确认记录</summary><pre>'+esc(JSON.stringify({template:review.template,confirmedRoles:review.overrides||{}},null,2))+'</pre></details>'; }
    var attention=[];if(fonts)fonts.fonts.forEach(function(f){if(model.judge('font',f,data.rules)==='不符合')attention.push(['字体',f.name,f.occurrences]);});items.forEach(function(i){i.rows.forEach(function(r){var judgement=model.judge(i.key,r,data.rules);if(judgement==='不符合'||judgement==='待复核')attention.push([(checks.find(function(c){return c.key===i.key;})||{name:i.key}).name,r.review?r.review.current+' → '+r.review.expected:model.pretty(i.key,r),r.count]);});});
    if(attention.length)content+='<h2>需关注的规范差异</h2>'+table(['审计项','格式 / 属性','片段或项目数'],attention);
    content+='<h2>审计范围与完成情况</h2>'+table(['审计项','启用状态','检查状态'],checks.map(function(check){var item=items.find(function(v){return v.key===check.key;});return [check.name,check.enabled?'已启用':'未启用',!check.enabled?'未检查':(check.key==='author'||check.key==='metadata')&&!includeMetadata?'已隐藏（隐私选项） · '+model.status(check,fonts,formats):model.status(check,fonts,formats)];}));
    if(fonts){content+='<h2>字体统计</h2><p>'+esc(fonts.totalCharacters)+' 个字符 · '+esc(fonts.totalLocations)+' 个片段 · '+esc(fonts.fonts.length)+' 种字体</p>'+table(['字体','字符数','位置数','占比','示例'],fonts.fonts.map(function(f){return [f.name,f.characters,f.occurrences,fonts.totalCharacters?(f.characters/fonts.totalCharacters*100).toFixed(2)+'%':'0%',includeSamples?f.samples.join('；'):'已隐藏'];}));if(fonts.warnings.length)content+='<aside>'+fonts.warnings.map(esc).join('<br>')+'</aside>';}
    items.forEach(function(item){if((item.key==='author'||item.key==='metadata')&&!includeMetadata)return;var check=checks.find(function(c){return c.key===item.key;});content+='<section><h2>'+esc(check?check.name:item.key)+'</h2>';
      if(item.status==='partial')content+='<aside>所需接口或部分对象无法读取，结果不完整。</aside>';
      if(!item.rows.length)content+='<p>'+ (item.status==='partial'?'未获取到结果，需人工确认。':'本次范围内未发现项目。')+'</p>';
      else content+=table(['属性 / 格式（含当前 → 目标）','片段 / 项目数','记录的位置','读取情况 / 规范判断'],item.rows.map(function(row){return [!includeSamples&&['header','comments','revisions','links'].indexOf(item.key)>=0?'内容已隐藏':model.pretty(item.key,row),row.count,row.locations.map(function(loc){return loc.label+(Number.isFinite(loc.start)&&Number.isFinite(loc.end)?' [字符 '+loc.start+'–'+loc.end+']':'');}).join('\n'),(row.partial?'部分属性无法读取':'已读取')+' · '+model.judge(item.key,row,data.rules)];}));
      content+='</section>';
    });
    content+='<h2>范围与限制</h2><p>新增格式检查覆盖 WPS 文字正文及正文内表格、分节页面信息；不覆盖文本框、脚注、尾注等独立文字区域。页眉页脚单独读取。页码检查为 PAGE 字段及编号设置，不验证手工页码或视觉连续性。字体扫描范围依宿主组件而异，以界面及警告为准。</p><p>数量为格式片段数或项目数，不代表问题数量。每种格式最多保留前 100 处位置；字体定位记录也可能受扫描上限限制。仅对明确填写的规范值判断符合性；未设标准的项目仅统计。判断不覆盖未读取范围，不构成整份文档合格结论，不包含自动修复。</p><footer>由字体审计 '+esc(data.version)+' 离线生成</footer>';
    return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'"><title>'+esc(data.documentName)+' · 文档扫描报告</title><style>body{max-width:1100px;margin:36px auto;padding:0 28px;color:#20352d;background:#fff;font:14px/1.7 "PingFang SC","Microsoft YaHei",sans-serif}header{border-bottom:3px solid #205a45;padding-bottom:20px}h1{font-size:32px;margin:8px 0}h2{font-size:20px;margin-top:32px}small,footer{color:#697a72}dl{display:grid;grid-template-columns:120px 1fr}dd{margin:0}aside{background:#f2f5ee;padding:14px;border-left:3px solid #a47b37;margin:18px 0}table{border-collapse:collapse;width:100%;font-size:12px}pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:10px}th,td{border:1px solid #dce3da;padding:9px;text-align:left;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere}th{background:#edf2e9}.table-wrap{overflow:auto}footer{border-top:1px solid #dce3da;margin-top:32px;padding:16px 0}.toolbar{display:flex;gap:12px;align-items:center;margin-bottom:20px}button{background:#205a45;color:#fff;border:0;border-radius:6px;padding:10px 18px;cursor:pointer}@page{size:A4;margin:16mm}@media print{body{max-width:none;margin:0;padding:0;font-size:10pt}.toolbar{display:none}thead{display:table-header-group}h2{break-after:avoid}tr{break-inside:avoid}.table-wrap{overflow:visible}th,td{font-size:9pt}}</style></head><body><div class="toolbar"><button onclick="window.print()">打印 / 保存为 PDF</button><small>在打印目标中选择“另存为 PDF”</small></div>'+content+'</body></html>';
  }
  function utf8Binary(text){
    var bytes=[];
    for(var i=0;i<text.length;i++){
      var c=text.charCodeAt(i);
      if(c>=0xd800&&c<=0xdbff){var low=text.charCodeAt(i+1);if(low>=0xdc00&&low<=0xdfff){c=0x10000+((c-0xd800)<<10)+(low-0xdc00);i++;}else c=0xfffd;}
      else if(c>=0xdc00&&c<=0xdfff)c=0xfffd;
      if(c<0x80)bytes.push(String.fromCharCode(c));
      else if(c<0x800)bytes.push(String.fromCharCode(0xc0|(c>>6),0x80|(c&63)));
      else if(c<0x10000)bytes.push(String.fromCharCode(0xe0|(c>>12),0x80|((c>>6)&63),0x80|(c&63)));
      else bytes.push(String.fromCharCode(0xf0|(c>>18),0x80|((c>>12)&63),0x80|((c>>6)&63),0x80|(c&63)));
    }
    return bytes.join('');
  }
  function matchesReadback(actual,binary,html){
    if(typeof actual!=='string')return false;
    if(actual===binary||actual.replace(/^\ufeff/,'')===html.replace(/^\ufeff/,'')||actual==='\xef\xbb\xbf'+binary)return true;
    // 某些原生桥把有符号 8 位字节扩展为 U+FF80–U+FFFF；仅规范化这种明确的字节表示。
    var bytes=[];
    for(var i=0;i<actual.length;i++){
      var code=actual.charCodeAt(i);
      if(code>255&&code<0xff80)return false;
      bytes.push(String.fromCharCode(code&255));
    }
    var normalized=bytes.join('');return normalized===binary||normalized==='\xef\xbb\xbf'+binary;
  }
  // WPS 内嵌网页不一定处理 Blob 下载；使用宿主文件选择与文件读写接口确认落盘。
  async function save(html,name,environment){
    var env=environment||root,candidates=[env.Application,env.wps],app=null,fs=null;
    if(env.wps&&typeof env.wps.WpsApplication==='function'){try{candidates.push(env.wps.WpsApplication());}catch(e){}}
    for(var i=0;i<candidates.length;i++){
      var candidate=candidates[i];if(!candidate)continue;
      if(!fs&&candidate.FileSystem)fs=candidate.FileSystem;
      if(!app&&typeof candidate.FileDialog==='function')app=candidate;
    }
    if(!app||!fs||typeof fs.writeAsBinaryString!=='function'||typeof fs.readAsBinaryString!=='function')throw Error('当前 WPS 未提供完整的文件保存接口，请升级 WPS 后重试。报告尚未保存。');
    var dialog=await app.FileDialog(2);if(!dialog)throw Error('无法打开报告另存为窗口');
    dialog.Title='保存扫描报告（HTML）';dialog.InitialFileName=name;dialog.AllowMultiSelect=false;
    // SaveAs 的筛选器由宿主提供；选择已有 HTML 项，不修改宿主筛选器集合。
    try{var filters=await dialog.Filters,count=filters&&await filters.Count;
      for(var f=1;f<=Number(count||0);f++){var filter=await filters.Item(f);if(/\*\.html?(?:[; ,]|$)/i.test(String(await filter.Extensions))){dialog.FilterIndex=f;break;}}
    }catch(ignore){}
    var result=await dialog.Show();if(Number(result)!==-1)return {cancelled:true};
    var items=await dialog.SelectedItems,path=items&&await items.Item(1);
    if(typeof path!=='string'||!path.trim())throw Error('未取得保存路径，报告尚未保存');
    var selectedPath=path;
    // 部分 WPS SaveAs 仍会自动把默认 Word 后缀附在 HTML 文件名后。
    path=path.trim().replace(/(\.html?)\.(?:docx?|wps)$/i,'$1');
    if(!/\.html?$/i.test(path))path+='.html';
    // 改写后的目标没有经过宿主覆盖确认，必须确认它尚不存在。
    if(path!==selectedPath){
      var exists=typeof fs.Exists==='function'?await fs.Exists(path):typeof fs.existsSync==='function'?await fs.existsSync(path):null;
      if(exists==null)throw Error('WPS 自动追加了文档后缀，且无法检查最终文件是否存在；请在保存类型中选择 HTML 网页后重试');
      if(exists!==false&&exists!==0)throw Error('最终 HTML 文件已存在：'+path+'。请更换文件名后重试，未覆盖原文件');
    }
    var binary=utf8Binary(html);
    var written=await fs.writeAsBinaryString(path,binary);if(written===false)throw Error('WPS 拒绝写入报告，请选择可写目录');
    var actual,verified=false;
    // 部分宿主将 UTF-8 文件解码成 JS 文本；另一些返回每字符一字节的字节串。
    // 写入调用返回后文件也可能尚未就绪，仅重读，不重复写入。
    for(var attempt=0;attempt<5;attempt++){
      try{actual=await fs.readAsBinaryString(path);}catch(readError){actual=null;}
      verified=matchesReadback(actual,binary,html);
      if(!verified&&typeof fs.ReadFile==='function'){
        try{verified=matchesReadback(await fs.ReadFile(path),binary,html);}catch(textReadError){}
      }
      if(verified)break;
      if(attempt<4)await new Promise(function(resolve){setTimeout(resolve,150*(attempt+1));});
    }
    if(!verified){
      var offset=0;if(typeof actual==='string')while(offset<Math.min(actual.length,binary.length)&&actual.charCodeAt(offset)===binary.charCodeAt(offset))offset++;
      throw Error('已调用写入，但未能确认文件内容一致：'+path+'。请先检查该文件；读回类型 '+typeof actual+'，长度 '+(typeof actual==='string'?actual.length:'未知')+'，预期字节数 '+binary.length+'；首个差异位置 '+offset+'，读回编码 '+(typeof actual==='string'?actual.charCodeAt(offset):'未知')+'，预期编码 '+binary.charCodeAt(offset)+'。');
    }
    return {path:path};
  }
  root.AuditReport={build:build,save:save};
  if(typeof module!=='undefined')module.exports=root.AuditReport;
})(typeof window!=='undefined'?window:globalThis);
