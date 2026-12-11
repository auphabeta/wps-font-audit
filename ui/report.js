/* 离线报告生成器。文档内容只作为转义后的文本写入，不加载外部资源。 */
(function(root){
  'use strict';
  function esc(value){return String(value==null?'':value).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function table(head,rows){return '<div class="table-wrap"><table><thead><tr>'+head.map(function(v){return '<th>'+esc(v)+'</th>';}).join('')+'</tr></thead><tbody>'+rows.map(function(row){return '<tr>'+row.map(function(v){return '<td>'+esc(v)+'</td>';}).join('')+'</tr>';}).join('')+'</tbody></table></div>';}
  var model=root.AuditModel||(typeof require==='function'?require('./audit-model.js'):null);
  function build(data,options){
    var fonts=data.fonts,formats=data.formats,items=formats?formats.items:[],checks=data.checks||[];
    var enabled=checks.filter(function(c){return c.enabled;}),completed=0,attention=0;
    var rows=checks.map(function(check){
      var status=check.enabled?model.status(check,fonts,formats):'未检查',item=items.find(function(i){return i.key===check.key;}),records=check.key==='font'&&fonts?fonts.fonts:item?item.rows:[];
      var counts={mismatch:0,manual:0};
      if(check.enabled){if(status==='已完成')completed++;else attention++;records.forEach(function(row){var judgement=model.judge(check.key,row,data.rules);if(judgement==='不符合')counts.mismatch++;if(judgement==='待复核')counts.manual++;});}
      return [check.name,check.enabled?'已启用':'未启用',status,check.enabled?records.length:'—',check.enabled?counts.mismatch:'—',check.enabled?counts.manual:'—'];
    });
    var hasTableTargets=data.reviewSummary&&data.reviewSummary.template&&enabled.some(function(c){return c.key==='imageAlignment'?data.reviewSummary.template.imageRules&&data.reviewSummary.template.imageRules.alignment!=null:['tableAlignment','cellVerticalAlignment','tableTextAlignment'].indexOf(c.key)>=0&&data.reviewSummary.template.tableRules&&data.reviewSummary.template.tableRules[c.key]!=null;});
    var content='<header><small>DOCUMENT AUDIT / 汇总摘要</small><h1>文档扫描报告</h1><p>'+esc(data.documentName)+'</p></header><dl><dt>扫描完成时间</dt><dd>'+esc(data.scannedAt)+'</dd><dt>插件版本</dt><dd>'+esc(data.version)+'</dd><dt>检查模式</dt><dd>'+esc(hasTableTargets?'包含图片/表格独立目标核对':data.rules&&data.rules.mode==='rules'?'按人工规范核对':'格式分布统计')+'</dd></dl>';
    content+='<h2>扫描摘要</h2>'+table(['已启用审计','读取已完成','未完整完成','未启用'],[[enabled.length,completed,attention,checks.length-enabled.length]]);
    if(data.incomplete)content+='<aside>本次扫描未完整完成，汇总仅包含已取得的结果，请在插件中查看具体原因。</aside>';
    if(fonts){content+='<h2>字体汇总</h2><p>'+esc(fonts.totalCharacters)+' 个字符 · '+esc(fonts.fonts.length)+' 种字体</p>'+table(['字体','字符数','占比'],fonts.fonts.map(function(f){return [f.name,f.characters,fonts.totalCharacters?(f.characters/fonts.totalCharacters*100).toFixed(2)+'%':'0%'];}));if(fonts.warnings&&fonts.warnings.length)content+='<aside>字体扫描存在范围或读取限制，请在插件中查看提示。</aside>';}
    content+='<h2>审计分类汇总</h2>'+table(['审计项','启用状态','读取状态','统计条目数','不符合条目','待复核条目'],rows);
    var riskItems=items.filter(function(i){return ['pageLimit','tocCover','identity','imageContentReview','tableAppearance'].indexOf(i.key)>=0;});
    if(riskItems.length)content+='<h2>项目规则与人工复核摘要</h2>'+table(['检查项','自动不符合','人工确认不符合','待复核'],riskItems.map(function(i){var all=i.rows.map(function(r){return r.review||{};});return [(checks.find(function(c){return c.key===i.key;})||{name:i.key}).name,all.filter(function(r){return r.status==='不符合'&&r.certainty!=='人工确认';}).length,all.filter(function(r){return r.status==='不符合'&&r.certainty==='人工确认';}).length,all.filter(function(r){return r.status==='待复核';}).length];}))+'<p>图片像素、图片表格及徽标未自动识别；人工结论仅对应本次复核，不能用来证明不存在未覆盖的风险。每类至多保留 2,000 条记录，超限标为读取不完整。</p>';
    if(data.reviewSummary&&data.reviewSummary.summary.tableAudit){var tables=data.reviewSummary.summary.tableAudit;content+='<h2>表格问题汇总（按表去重）</h2>'+table(['已读取表格','存在问题的表格','待复核的表格'],[[tables.checked,tables.problems,tables.manual]])+'<p>同一张表的多处或多类不符合只计为一张问题表；待复核单独统计，不等同于确定不符合。</p>';}
    if(data.reviewSummary){var review=data.reviewSummary;content+='<h2>角色审查汇总</h2>'+table(['已读段落','去重单元格','疑似标题','明确忽略'],[[review.summary.paragraphs,review.coverage.tableCells,review.summary.suspects,review.summary.ignored]]);if(review.coverage.missing&&review.coverage.missing.length)content+='<aside>角色审查存在未完整读取的范围，需人工复核。</aside>';}
    content+='<h2>说明</h2><p>本报告仅保留汇总统计，不包含正文示例、段落位置、逐项格式属性、作者及文档元信息、批注内容或模板明细。详细问题请返回插件查看。</p><p>统计条目数为格式分组或审查记录数，不代表字符数或实际问题位置数。“读取已完成”仅表示读取流程完成，不代表文档符合规范。未配置目标值时只统计，不给出整份文档合格结论。报告对应扫描时快照，不随文档编辑更新。</p><p>检查范围以本次启用的分类为准；主文档格式检查不覆盖独立文本框、脚注、尾注。未读取和未启用的项目不表示没有问题。</p><footer>由字体审计 '+esc(data.version)+' 离线生成</footer>';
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
