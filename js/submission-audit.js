/* 招标项目的确定性补充检查和人工复核清单；不上传正文，不修改文档。 */
(function(root){'use strict';
 var keys=['pageLimit','tocCover','identity','imageContentReview','tableAppearance'];
 root.createSubmissionAudit=function(host){
  var g=host.g,call=host.call,owner=null,last=null;
  function count(v){return v!=null&&typeof v!=='boolean'&&Number.isInteger(Number(v))&&Number(v)>=0&&Number(v)!==9999999;}
  async function current(){return host.documentInfo(host.getApp(),'wps');}
  async function check(){var c=await current();if(!owner||owner.identity!==c.identity||owner.fingerprint!==c.fingerprint)throw Error('文档已切换或正文已变化，请重新扫描');return c;}
  async function scan(enabled,template,options){
   owner=null;last=null;var opts=options||{},before=await current();if(opts.expected&&(opts.expected.identity!==before.identity||opts.expected.fingerprint!==before.fingerprint)){var changed=Error('各阶段之间文档已变化，请重新扫描');changed.code='DOCUMENT_CHANGED';throw changed;}var doc=before.doc,rules=root.WordReviewRules.normalize(template).submissionRules,rows={},incomplete={},n=0;
   keys.forEach(function(k){if(enabled[k])rows[k]=[];});
   async function tick(){if(opts.shouldCancel&&opts.shouldCancel()){var e=Error('项目规则检查已取消');e.code='CANCELLED';throw e;}if(++n%20===0)await new Promise(function(r){setTimeout(r,0);});}
   function add(key,title,value,expected,status,start,end,certainty){if(!rows[key])return;if(rows[key].length>=2000){incomplete[key]=true;return;}var locations=Number.isFinite(start)&&Number.isFinite(end)&&start>=0&&end>=start?[{start:start,end:end,label:title}]:[];rows[key].push({count:1,value:title+' · '+value,values:{},locations:locations,partial:status==='待复核'&&certainty==='读取不完整',review:{id:key+':'+rows[key].length,key:key,title:title,where:title,current:String(value),expected:String(expected),status:status,repairable:false,certainty:certainty||'原生属性',manualAllowed:status==='待复核'&&certainty!=='读取不完整'}});}
   function missing(key,message){incomplete[key]=true;add(key,message,'无法读取','需人工核对','待复核',NaN,NaN,'读取不完整');}
   var content=await g(doc,'Content'),text=await g(content,'Text'),start=await g(content,'Start'),end=await g(content,'End'),aligned=text!=null&&Number(end)-Number(start)===String(text).length;
   if(rows.pageLimit){
    var pages=null,repaginated=false;try{if(typeof doc.Repaginate==='function'){await doc.Repaginate();repaginated=true;}if(typeof doc.ComputeStatistics==='function')pages=await doc.ComputeStatistics(2);else if(content&&typeof content.ComputeStatistics==='function')pages=await content.ComputeStatistics(2);}catch(e){}
    if(!count(pages)||Number(pages)<1)missing('pageLimit','文档页数');else add('pageLimit','当前完整文档页数',pages+' 页',rules.maxPages==null?'未设页数上限':rules.maxPages+' 页以内',!repaginated?'待复核':rules.maxPages==null?'仅统计':Number(pages)>rules.maxPages?'不符合':'符合',NaN,NaN,!repaginated?'未确认重新分页':'重新分页后原生统计');
   }
   if(rows.tocCover){
    var toc=await g(doc,'TablesOfContents'),tc=await g(toc,'Count');if(!count(tc))missing('tocCover','原生目录集合');else if(Number(tc)>0){for(var i=1;i<=Number(tc);i++){var t=await call(toc,'Item',[i]),r=await g(t,'Range');add('tocCover','原生目录 '+i,'发现目录对象',rules.forbidToc?'不允许目录':'未禁止目录',rules.forbidToc?'不符合':'仅统计',await g(r,'Start'),await g(r,'End'),'确定发现');await tick();}}else add('tocCover','原生目录对象','未发现目录对象','手工目录仍需复核',rules.forbidToc?'符合':'仅统计',NaN,NaN,'原生对象范围');
    if(text==null)missing('tocCover','封面与手工目录文本');else{
     var prefix=String(text).slice(0,3000),tocMatch=/(?:^|[\r\n])\s*目\s*录\s*(?:[\r\n]|$)/.exec(prefix);
     if(tocMatch)add('tocCover','疑似手工目录','开头存在“目录”标题','人工确认是否为目录','待复核',aligned?Number(start)+tocMatch.index:NaN,aligned?Number(start)+tocMatch.index+tocMatch[0].length:NaN,'疑似风险');
     if(rules.forbidCover)add('tocCover','首页/封面复核',/项目名称|投标人|供应商|技术标|投标文件/.test(prefix.slice(0,1200))?'开头存在项目/投标相关标题线索':'不能仅凭正文确认是否存在封面','确认无封面（本项需人工复核）','待复核',aligned?Number(start):NaN,aligned?Math.min(Number(end),Number(start)+1):NaN,'人工必查');
    }
   }
   if(rows.identity){
    if(text==null)missing('identity','正文身份信息');else{
     var terms=rules.identityTerms||[];if(!terms.length)add('identity','身份词配置','尚未填写供应商全称、简称或人员姓名','请配置禁用身份词后重新扫描','待复核',NaN,NaN,'配置缺失');
     for(var ti=0;ti<terms.length;ti++){var word=terms[ti],offset=0,hits=0,index;while((index=String(text).indexOf(word,offset))>=0){hits++;if(hits<=500)add('identity','命中已配置身份词',word,'正文不得出现该配置词','不符合',aligned?Number(start)+index:NaN,aligned?Number(start)+index+word.length:NaN,'确定文本匹配');offset=index+Math.max(1,word.length);await tick();}if(hits>500)missing('identity','身份词命中超过 500 处，明细已截断');}
     var regex=/(?:1[3-9]\d{9}|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/gi,match,hits=0;while((match=regex.exec(String(text)))&&hits<500){hits++;add('identity','疑似联系方式',match[0],'核对是否可识别供应商身份','待复核',aligned?Number(start)+match.index:NaN,aligned?Number(start)+match.index+match[0].length:NaN,'疑似风险');await tick();}
     add('identity','身份信息覆盖边界','正文关键词和联系方式线索已检查','其他身份线索、徽标及图片内人员姓名仍需人工复核','待复核',NaN,NaN,'人工必查');
    }
   }
   if(rows.imageContentReview){
    for(var name of ['InlineShapes','Shapes']){var collection=await g(doc,name),ic=await g(collection,'Count');if(!count(ic)){missing('imageContentReview',name+' 图片内容清单');continue;}
     for(var i=1;i<=Number(ic);i++){var image=await call(collection,'Item',[i]),raw=await g(image,'Type'),type=raw==null?null:Number(raw);if(type!=null&&(name==='Shapes'?[6,11,13,20]:[3,4,7,8,9,14]).indexOf(type)<0)continue;var r=await g(image,name==='Shapes'?'Anchor':'Range'),story=await g(r,'StoryType');if(story!=null&&Number(story)!==1)continue;
      for(var criterion of [['颜色','无彩色内容（黑白图允许白色背景）'],['图片表格','未将表格作为图片插入'],['身份标记','无供应商徽标、姓名或其他身份线索']])add('imageContentReview',(name==='Shapes'?'浮动图片/复杂对象 ':'嵌入图片 ')+i+' · '+criterion[0],'未分析图片像素或 OCR',criterion[1],'待复核',await g(r,'Start'),await g(r,'End'),'人工必查');await tick();}
    }
   }
   if(rows.tableAppearance){
    var tables=await g(doc,'Tables'),tc=await g(tables,'Count');if(!count(tc))missing('tableAppearance','表格外观集合');else for(var i=1;i<=Number(tc);i++){
     var table=await call(tables,'Item',[i]),tr=await g(table,'Range'),cells=await g(tr,'Cells'),cc=await g(cells,'Count');if(!count(cc)){missing('tableAppearance','表 '+i+' 单元格');continue;}var seen={};
     for(var c=1;c<=Number(cc);c++){var cell=await call(cells,'Item',[c]),r=await g(cell,'Range'),a=await g(r,'Start'),b=await g(r,'End'),id=a+':'+b;if(seen[id])continue;seen[id]=true;var label='表 '+i+' · 单元格 '+c,shading=await g(cell,'Shading'),bg=await g(shading,'BackgroundPatternColor'),texture=await g(shading,'Texture');
      if(bg==null||texture==null)missing('tableAppearance',label+' 底纹');else add('tableAppearance',label+' 底纹','背景色 '+bg+'；纹理 '+texture,'白底/无填充；纹理人工复核',Number(texture)!==0?'待复核':[0,16777215,-16777216].indexOf(Number(bg))>=0?'符合':'不符合',a,b,Number(texture)!==0?'疑似风险':'原生属性');
      var borders=await g(cell,'Borders');for(var side of [-1,-2,-3,-4]){var border=await call(borders,'Item',[side]),style=await g(border,'LineStyle');if(style==null){missing('tableAppearance',label+' 边框 '+side);continue;}if(Number(style)===0)continue;var color=await g(border,'Color');add('tableAppearance',label+' 边框 '+side,color==null?'无法读取颜色':'颜色 '+color,'显式黑色',color==null||Number(color)===-16777216?'待复核':Number(color)===0?'符合':'不符合',a,b,color==null?'读取不完整':Number(color)===-16777216?'自动色需复核':'原生属性');}await tick();}
    }
   }
   var after=await current();if(after.identity!==before.identity||after.fingerprint!==before.fingerprint){var changed=Error('检查期间文档已变化，请重新扫描');changed.code='DOCUMENT_CHANGED';throw changed;}
   owner=before;last={documentName:before.name,items:Object.keys(rows).map(function(k){return {key:k,rows:rows[k],status:incomplete[k]?'partial':'complete'};})};return last;
  }
  async function confirm(id,verdict){await check();if(['符合','不符合','待复核'].indexOf(verdict)<0)throw Error('复核结论无效');var row;last.items.some(function(i){return i.rows.some(function(r){if(r.review.id===id){row=r;return true;}});});if(!row||!row.review.manualAllowed)throw Error('此项不支持人工更改读取结论');row.review.status=verdict;row.review.certainty=verdict==='待复核'?'待复核':'人工确认';return last;}
  async function locate(loc){var info=await check();if(!Number.isFinite(loc.start)||!Number.isFinite(loc.end))throw Error('此项没有可定位范围');var r=await call(info.doc,'Range',[loc.start,loc.end]);await call(r,'Select',[]);var selected=await g(await g(host.getApp(),'Selection'),'Range');if(!selected||Number(await g(selected,'Start'))!==loc.start||Number(await g(selected,'End'))!==loc.end)throw Error('未确认定位生效');}
  return {keys:keys,capture:async function(){var c=await current();return {identity:c.identity,fingerprint:c.fingerprint};},scan:scan,confirm:confirm,locate:locate};
 };
})(typeof window!=='undefined'?window:globalThis);
