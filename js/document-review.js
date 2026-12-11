/* WPS 只读角色扫描与显式修复事务。宿主适配由核心模块注入。 */
(function(root){
  'use strict';
  root.createDocumentReview=function(host){
    var g=host.g,call=host.call,ruleModel=root.WordReviewRules,snapshot=null,owner=null,previewCache=null;
    var journalKey='font-audit-format-fixes-v1';
    var fontFields=['NameFarEast','NameAscii','NameOther','NameBi','Size','Bold','Italic','Underline','Spacing'];
    var paragraphFields=['Alignment','LineSpacingRule','LineSpacing','FirstLineIndent','CharacterUnitFirstLineIndent','SpaceBefore','SpaceAfter'];
    function valid(v){return v!=null&&v!==''&&!/^(?:-?9999999|wdUndefined|混合)$/.test(String(v));}
    function same(a,b){return typeof a==='number'&&typeof b==='number'?Math.abs(a-b)<0.05:a===b;}
    function fail(message,code){var e=Error(message);if(code)e.code=code;return e;}
    function clone(v){return JSON.parse(JSON.stringify(v));}
    function position(v){return v==null?NaN:Number(v);}
    function validCount(v){return v!=null&&typeof v!=='boolean'&&Number.isInteger(Number(v))&&Number(v)>=0&&Number(v)!==9999999;}
    async function context(){var app=host.getApp(),info=await host.documentInfo(app,'wps');return {app:app,info:info,doc:info.doc};}
    async function checkOwner(expected){var c=await context();if(!expected||expected.identity!==c.info.identity||expected.fingerprint!==c.info.fingerprint)throw fail('文档已切换或正文已变化，请重新扫描。','DOCUMENT_CHANGED');return c;}
    async function nativeRange(doc,a,b){var r=await call(doc,'Range',[a,b]);if(!r)throw Error('宿主未提供正文范围接口');return r;}
    async function readFields(obj,fields){var result={};for(var i=0;i<fields.length;i++){var v=await g(obj,fields[i]);if(valid(v)&&(typeof v==='string'||typeof v==='number'||typeof v==='boolean'))result[fields[i]]=v;}return result;}
    function markMissing(coverage,text){if(coverage.missing.indexOf(text)<0)coverage.missing.push(text);}
    async function scan(enabled,template,options){
      var opts=options||{},c=await context(),initial=c.info;
      if(opts.requireFontSnapshot)await host.assertCurrent();
      if(opts.requireFormatSnapshot)await host.assertAuditCurrent();
      snapshot=null;owner=null;previewCache=null;
      var tableKeys=ruleModel.tableKeys,tableOnly=!ruleModel.keys.some(function(k){return tableKeys.indexOf(k)<0&&k!=='imageAlignment'&&enabled[k];});
      var data={documentName:initial.name,paragraphs:[],imageChecks:[],imageMissing:false,tableChecks:{},tableMissing:{},coverage:{paragraphs:0,tableCells:0,runs:0,missing:[],scope:'正文与正文内表格；不含页眉页脚、文本框、脚注、尾注'}};
      tableKeys.forEach(function(k){if(enabled[k])data.tableChecks[k]=[];});
      var ticks=0;
      async function checkpoint(label){if(opts.shouldCancel&&opts.shouldCancel())throw fail('角色审查已取消','CANCELLED');if(++ticks%20===0){if(opts.onProgress)opts.onProgress(label);await new Promise(function(resolve){setTimeout(resolve,0);});}}
      async function readRuns(a,b){
        if(b<=a)return [];
        var r=await nativeRange(c.doc,a,b),f=await g(r,'Font'),props=await readFields(f,fontFields),mixed=false;
        for(var i=0;i<fontFields.length;i++){var v=await g(f,fontFields[i]);if(Math.abs(Number(v))===9999999||v==='混合'||v==='wdUndefined')mixed=true;}
        if(mixed&&b-a>1){var middle=Math.floor((a+b)/2);return (await readRuns(a,middle)).concat(await readRuns(middle,b));}
        var text=await g(r,'Text');if(text==null){markMissing(data.coverage,'部分字符文字无法读取');text='';}
        await checkpoint('正在读取段内格式：字符 '+b);
        if(!String(text).replace(/[\s\u0007]/g,''))return [];
        data.coverage.runs++;
        return [{start:a,end:b,text:String(text),cnFont:props.NameFarEast||null,enFont:props.NameAscii||null,size:props.Size==null?null:props.Size,bold:props.Bold===true||props.Bold===-1,hasCn:/[\u2e80-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/.test(text),hasEn:/[A-Za-z0-9]/.test(text)}];
      }
      if(enabled.imageAlignment){
        var imageSeen=Object.create(null);
        async function scanImages(collectionName,floating){
          var collection=await g(c.doc,collectionName),count=await g(collection,'Count');
          if(!validCount(count)){data.imageMissing=true;markMissing(data.coverage,collectionName+' 图片集合无法读取');return;}
          for(var index=1;index<=Number(count);index++){
            await checkpoint('正在检查图片：'+collectionName+' '+index+' / '+count);
            var image=await call(collection,'Item',[index]),rawType=await g(image,'Type'),type=rawType==null?null:Number(rawType);
            var regular=floating?[11,13].indexOf(type)>=0:[3,4].indexOf(type)>=0;
            var special=floating?[6,20,-2].indexOf(type)>=0:[7,8,9,14].indexOf(type)>=0;
            if(!regular&&!special&&type!=null)continue;
            var range=await g(image,floating?'Anchor':'Range'),a=position(await g(range,'Start')),b=position(await g(range,'End')),story=await g(range,'StoryType');
            if(story!=null&&Number(story)!==1)continue;
            var identity=floating?await g(image,'ID'):null,key=floating?'floating:'+(identity==null?index:identity):'inline:'+(Number.isFinite(a)&&Number.isFinite(b)?a+':'+b:index);
            if(imageSeen[key])continue;imageSeen[key]=true;
            var record={id:key,label:(floating?'浮动图片 '+index+'（锚点）':'嵌入型图片 '+index),start:a,end:b,value:null,floating:floating,manual:!regular||story==null,reason:!regular?'组合、画布或类型不明对象，需人工复核':story==null?'无法确认图片所属文字区域，需人工复核':null};
            if(floating){
              var left=await g(image,'Left'),basis=await g(image,'RelativeHorizontalPosition'),rotation=await g(image,'Rotation'),relative=await g(image,'LeftRelative');
              record.relativeTo=basis==null?null:Number(basis);
              record.value=left==null?null:({'-999998':0,'-999995':1,'-999996':2})[String(left)];
              if([0,1,2].indexOf(record.relativeTo)<0||record.value==null||rotation==null||Number(rotation)!==0||relative!=null&&Number(relative)!==-999999){record.manual=true;record.reason='数值/百分比定位、旋转或未知参照区域，不能可靠判断整体对齐';}
            }else{
              var paras=await g(range,'Paragraphs'),pc=await g(paras,'Count'),paragraph=Number(pc)===1?await g(await call(paras,'Item',[1]),'Range'):null;
              var pf=await g(paragraph,'ParagraphFormat'),text=await g(paragraph,'Text'),pictures=await g(await g(paragraph,'InlineShapes'),'Count');
              var align=await g(pf,'Alignment'),indent=await g(pf,'LeftIndent'),right=await g(pf,'RightIndent'),first=await g(pf,'FirstLineIndent');record.value=align==null?null:Number(align);record.paragraphStart=position(await g(paragraph,'Start'));record.paragraphEnd=position(await g(paragraph,'End'));
              if(Number(pc)!==1||text==null||String(text).replace(/[\s\u0001\ufffc\u0007]/g,'')||Number(pictures)!==1||indent==null||right==null||first==null||Math.abs(Number(indent))>0.1||Math.abs(Number(right))>0.1||Math.abs(Number(first))>0.1){record.manual=true;record.reason='图文混排、多图同段、非零缩进或段落信息缺失，需人工复核';}
            }
            data.imageChecks.push(record);
          }
        }
        await scanImages('InlineShapes',false);await scanImages('Shapes',true);
      }
      var needsTables=tableKeys.some(function(k){return enabled[k];})||!tableOnly;
      var seen=Object.create(null),tableRanges=[],tables=needsTables?await g(c.doc,'Tables'):null,tableCount=needsTables?await g(tables,'Count'):0;
      if(!validCount(tableCount))tableCount=null;
      if(tableCount==null)markMissing(data.coverage,'表格集合无法读取，部分段落归属需人工确认');
      function tableMissing(key,message){if(!enabled[key])return;data.tableMissing[key]=true;markMissing(data.coverage,message);}
      function tableRecord(key,id,label,a,b,value,manual,reason){if(!enabled[key])return;data.tableChecks[key].push({id:id,label:label,start:a,end:b,value:value,manual:manual,reason:reason,tableId:ti,tableStart:ta,tableEnd:tb});}
      if(tableCount==null)tableKeys.forEach(function(k){tableMissing(k,'表格集合无法读取');});
      var tableSeen=Object.create(null),allCellSeen=Object.create(null),tableParaSeen=Object.create(null);

      async function addParagraph(range,label,meta){
        var a=position(await g(range,'Start')),b=position(await g(range,'End'));
        if(!Number.isFinite(a)||!Number.isFinite(b)||b<a){markMissing(data.coverage,'部分段落范围无法读取');return;}
        var id=a+':'+b;if(seen[id])return;seen[id]=true;
        var text=await g(range,'Text');if(text==null){markMissing(data.coverage,'部分段落文字无法读取');return;}if(!String(text).replace(/[\s\u0007]/g,''))return;
        var style=await g(range,'Style'),styleName=typeof style==='string'?style:String(await g(style,'NameLocal')||await g(style,'Name')||'');
        var pf=await g(range,'ParagraphFormat'),format=await readFields(pf,paragraphFields),outline=Number(await g(pf,'OutlineLevel'));
        var runs=await readRuns(a,b);
        var p=Object.assign({id:id,start:a,end:b,label:label,text:String(text),style:styleName,outline:outline,format:format,runs:runs,inTable:false},meta||{});
        data.paragraphs.push(p);data.coverage.paragraphs++;
      }
      if(tableCount!=null)for(var ti=1;ti<=Number(tableCount);ti++){
        var table=await call(tables,'Item',[ti]),tr=await g(table,'Range'),nestedCount=await g(await g(tr,'Tables'),'Count'),level=await g(table,'NestingLevel'),complexTable=Number(nestedCount)>1||Number(level)>1||nestedCount==null&&level==null,ta=position(await g(tr,'Start')),tb=position(await g(tr,'End'));
        if(Number.isFinite(ta)&&Number.isFinite(tb))tableRanges.push([ta,tb]);if(complexTable)markMissing(data.coverage,'表 '+ti+' 含嵌套结构，保留人工处理');
        var tk=ta+':'+tb;
        if(Number.isFinite(ta)&&Number.isFinite(tb)&&tableSeen[tk])continue;tableSeen[tk]=true;
        var alignment=enabled.tableAlignment?await g(await g(table,'Rows'),'Alignment'):null;
        tableRecord('tableAlignment','table:'+ti,'表 '+ti,ta,tb,alignment,complexTable,complexTable?'嵌套结构或层级无法确认，需人工复核':null);
        if(tableOnly&&!enabled.cellVerticalAlignment&&!enabled.tableTextAlignment){await checkpoint('正在读取表格对齐');continue;}
        var cells=await g(tr,'Cells'),n=await g(cells,'Count');if(!validCount(n)||Number(n)<=0){markMissing(data.coverage,'表 '+ti+' 的单元格无法读取');['cellVerticalAlignment','tableTextAlignment'].forEach(function(k){tableMissing(k,'表 '+ti+' 的单元格无法读取');});continue;}
        var cellSeen=Object.create(null);
        for(var ci=1;ci<=Number(n);ci++){
          var cell=await call(cells,'Item',[ci]),cr=await g(cell,'Range'),ca=position(await g(cr,'Start')),cb=position(await g(cr,'End')),cellKey=Number.isFinite(ca)&&Number.isFinite(cb)?ca+':'+cb:'unknown:'+ti+':'+ci;
          if(cellSeen[cellKey]||allCellSeen[cellKey])continue;cellSeen[cellKey]=true;allCellSeen[cellKey]=true;data.coverage.tableCells++;
          var row=position(await g(cell,'RowIndex')),col=position(await g(cell,'ColumnIndex')),header=await g(await g(cell,'Row'),'HeadingFormat');
          var base='表 '+ti+' · 第 '+(Number.isFinite(row)?row:'?')+' 行第 '+(Number.isFinite(col)?col:'?')+' 列';
          tableRecord('cellVerticalAlignment','cell:'+cellKey,base,ca,cb,enabled.cellVerticalAlignment?await g(cell,'VerticalAlignment'):null,complexTable,complexTable?'嵌套结构或层级无法确认，需人工复核':null);
          if(tableOnly&&!enabled.tableTextAlignment){await checkpoint('正在读取单元格');continue;}
          var paras=await g(cr,'Paragraphs'),pc=await g(paras,'Count');if(!validCount(pc)||Number(pc)<=0){markMissing(data.coverage,base+' 段落集合无法读取');tableMissing('tableTextAlignment',base+' 段落集合无法读取');continue;}
          for(var pi=1;pi<=Number(pc);pi++){
            var pr=await g(await call(paras,'Item',[pi]),'Range'),pa=position(await g(pr,'Start')),pb=position(await g(pr,'End')),pk=Number.isFinite(pa)&&Number.isFinite(pb)?pa+':'+pb:'unknown:'+ti+':'+ci+':'+pi;
            if(!tableParaSeen[pk]){tableParaSeen[pk]=true;tableRecord('tableTextAlignment','table-paragraph:'+pk,base+' · 段 '+pi,pa,pb,enabled.tableTextAlignment?await g(await g(pr,'ParagraphFormat'),'Alignment'):null,complexTable,complexTable?'嵌套结构或层级无法确认，需人工复核':null);}
            if(!tableOnly)await addParagraph(pr,base+' · 段 '+pi,{table:ti,row:row,column:col,complexTable:complexTable,header:header===true||header===-1,inTable:true});
            await checkpoint('正在读取表内段落');
          }
          await checkpoint('正在读取表格：'+ti+' / '+tableCount);
        }
      }
      if(tableOnly){await checkOwner(initial);owner=initial;snapshot=data;return evaluate(template,enabled,opts.overrides);}
      var paras=await g(c.doc,'Paragraphs'),count=await g(paras,'Count');
      if(count==null)markMissing(data.coverage,'正文段落集合无法读取');
      else for(var i=1;i<=Number(count);i++){
        var r=await g(await call(paras,'Item',[i]),'Range'),a=position(await g(r,'Start')),b=position(await g(r,'End'));
        if(tableRanges.some(function(bounds){return a>=bounds[0]&&b<=bounds[1];}))continue;
        var inTable=await call(r,'Information',[12]);if(inTable==null){var rtCount=await g(await g(r,'Tables'),'Count');inTable=rtCount==null?(tableCount===0?false:null):Number(rtCount)>0;}
        if(inTable===true||inTable===-1||inTable===1){markMissing(data.coverage,'部分表格段落未能建立行列位置');continue;}
        await addParagraph(r,'第 '+i+' 段',{inTable:inTable==null?null:false});await checkpoint('正在读取段落：'+i+' / '+count);
      }
      await checkOwner(initial);owner=initial;snapshot=data;
      return evaluate(template,enabled,opts.overrides);
    }
    function evaluate(template,enabled,overrides){if(!snapshot)throw Error('请先完成角色审查扫描');var result=ruleModel.evaluate(snapshot,template,enabled,overrides);result.documentName=snapshot.documentName;return result;}
    async function inspectSafety(doc,p){
      if(p.complexTable)throw Error(p.label+' 属于嵌套表格，保留人工处理');
      var r=await nativeRange(doc,p.start,p.end);
      for(var i=0;i<3;i++){var name=['Fields','InlineShapes','ContentControls'][i],n=await g(await g(r,name),'Count');if(n==null)throw Error(p.label+' 无法确认 '+name+' 范围，保留人工处理');if(name==='InlineShapes'&&p.imageParagraph&&Number(n)===1)continue;if(Number(n)>0)throw Error(p.label+' 包含域、图片或内容控件，保留人工处理');}
      if(p.imageParagraph){var text=await g(r,'Text'),pf=await g(r,'ParagraphFormat');if(text==null||String(text).replace(/[\s\u0001\ufffc\u0007]/g,''))throw Error('图片所在段落已变为图文混排');for(var prop of ['LeftIndent','RightIndent','FirstLineIndent']){var val=await g(pf,prop);if(val==null||Math.abs(Number(val))>0.1)throw Error('图片段落缩进已变化');}}
      var revisions=await g(await g(r,'Revisions'),'Count');if(revisions==null||Number(revisions)>0)throw Error(p.label+' 的修订状态无法安全处理');
    }
    function entryFields(entry){return entry.kind==='font'?fontFields:entry.kind==='table'?['Alignment','LeftIndent']:entry.kind==='cell'?['VerticalAlignment']:paragraphFields;}
    async function objectFor(doc,entry){
      if(entry.kind==='table'||entry.kind==='cell'){
        var table=await call(await g(doc,'Tables'),'Item',[entry.tableId]),tr=await g(table,'Range');
        if(Number(await g(tr,'Start'))!==entry.tableStart||Number(await g(tr,'End'))!==entry.tableEnd)throw Error('表格结构或编号已变化，请重新扫描');
        if(entry.kind==='table')return g(table,'Rows');
        var cells=await g(tr,'Cells'),count=await g(cells,'Count');if(!validCount(count))throw Error('无法确认单元格范围');
        for(var i=1;i<=Number(count);i++){var cell=await call(cells,'Item',[i]),range=await g(cell,'Range');if(Number(await g(range,'Start'))===entry.start&&Number(await g(range,'End'))===entry.end)return cell;}
        throw Error('原单元格范围已变化，请重新扫描');
      }
      var r=await nativeRange(doc,entry.start,entry.end);return g(r,entry.kind==='font'?'Font':'ParagraphFormat');
    }
    async function readEntry(doc,entry){return readFields(await objectFor(doc,entry),entryFields(entry));}
    function readJournal(){if(!root.localStorage)throw Error('本机格式恢复存储不可用，不能安全修复');var text=root.localStorage.getItem(journalKey);if(!text)return [];var records=JSON.parse(text);if(!Array.isArray(records))throw Error('格式恢复记录损坏');records.forEach(function(record){if(record.version!==1||!Array.isArray(record.items)||typeof record.identity!=='string'||typeof record.fingerprint!=='string')throw Error('格式恢复记录版本无效');record.items.forEach(function(e){var allowed=['font','paragraph','imageParagraph','table','cell'].indexOf(e.kind)>=0?entryFields(e):[];if((e.kind==='table'||e.kind==='cell')&&(!Number.isInteger(e.tableId)||e.tableId<1||!Number.isFinite(e.tableStart)||!Number.isFinite(e.tableEnd)))throw Error('表格恢复定位无效');if(!allowed.length||!Number.isFinite(e.start)||!Number.isFinite(e.end)||e.end<e.start||!e.before||!e.desired||Object.keys(e.before).concat(Object.keys(e.desired),Object.keys(e.after||{})).some(function(k){return allowed.indexOf(k)<0;}))throw Error('格式恢复范围或属性无效');[e.before,e.desired,e.after||{}].forEach(function(values){Object.keys(values).forEach(function(k){var v=values[k];if(k.indexOf('Name')===0){if(typeof v!=='string'||!v.trim()||v.length>128||/[\x00-\x1f]/.test(v))throw Error('格式恢复字体值无效');}else if(typeof v!=='number'&&typeof v!=='boolean'||!Number.isFinite(Number(v))||Math.abs(Number(v))>10000)throw Error('格式恢复数值无效');});});});});return records;}
    function persist(record,identity){var records=readJournal().filter(function(r){return r.identity!==identity;});if(record)records.push(record);if(records.length)root.localStorage.setItem(journalKey,JSON.stringify(records));else root.localStorage.removeItem(journalKey);}
    async function preview(ids,template,enabled,overrides){
      var c=await checkOwner(owner),result=evaluate(template,enabled,overrides),selected=result.issues.filter(function(i){return ids.indexOf(i.id)>=0;});
      if(!/^(?:[A-Za-z]:[\\/]|\/|file:\/\/|https?:\/\/)/.test(String(await g(c.doc,'FullName')||'')))throw Error('请先将文档另存为副本，再扫描并修复，避免未保存文档的恢复记录失去归属');
      if(!selected.length)throw Error('请选择需要修复的问题');if(selected.some(function(i){return !i.repairable;}))throw Error('所选项目需人工复核或没有明确修复目标');
      if(await g(c.doc,'ReadOnly')||(await g(c.doc,'ProtectionType')!=null&&Number(await g(c.doc,'ProtectionType'))!==-1)||await g(c.doc,'TrackRevisions'))throw Error('只读、受保护或启用修订的文档不执行自动修复');
      var previous=readJournal().find(function(r){return r.identity===owner.identity;});if(previous&&previous.status==='pending')throw Error('存在未完成的格式恢复，请先撤销格式修复');
      var entries=[],seen={};
      for(var i=0;i<selected.length;i++){
        if(i%10===0)await new Promise(function(resolve){setTimeout(resolve,0);});
        var issue=selected[i],p=result.paragraphs.find(function(p){return p.id===issue.paragraphId;})||issue.safety;await inspectSafety(c.doc,p);
        for(var j=0;j<issue.targets.length;j++){
          var target=issue.targets[j],key=target.kind+':'+target.start+':'+target.end,entry=seen[key];
          if(!entry){entry={kind:target.kind,start:target.start,end:target.end,tableId:target.tableId,tableStart:target.tableStart,tableEnd:target.tableEnd,before:await readEntry(c.doc,target),desired:{},after:null};seen[key]=entry;entries.push(entry);}
          if(target.scanned!=null&&!same(Number(entry.before[target.property]),Number(target.scanned)))throw Error('扫描后对齐属性已变化，请重新扫描');
          if(!valid(entry.before[target.property]))throw Error('无法备份原属性：'+issue.where+' / '+target.property);
          if(entry.desired[target.property]!=null&&entry.desired[target.property]!==target.expected)throw Error('所选问题的修复目标冲突');entry.desired[target.property]=target.expected;
        }
      }
      var token='fix-'+Date.now()+'-'+Math.random().toString(36).slice(2);
      previewCache={token:token,owner:owner,entries:entries,previousCreatedAt:previous&&previous.createdAt||null,paragraphs:selected.map(function(i){return result.paragraphs.find(function(p){return p.id===i.paragraphId;})||i.safety;}),issues:selected.map(function(i){return {id:i.id,where:i.where,role:i.roleLabel,current:i.current,expected:i.expected};})};
      return {token:token,entries:entries.length,issues:clone(previewCache.issues),backup:'修改前持久保存可读格式属性；不会自动保存文档，不是完整文件备份'};
    }
    function allowedCurrent(entry,current,pending){return Object.keys(entry.before).every(function(k){return same(current[k],entry.before[k])||same(current[k],(entry.after||entry.desired)[k])||pending&&entry.after==null&&['LineSpacing','FirstLineIndent','CharacterUnitFirstLineIndent'].indexOf(k)>=0;});}
    async function writeValues(doc,entry,values){
      var obj=await objectFor(doc,entry);if(!obj)throw Error('无法取得待修复对象');
      var keys=Object.keys(values);keys.sort(function(a,b){return (a==='LineSpacingRule'?-2:a==='LineSpacing'?2:0)-(b==='LineSpacingRule'?-2:b==='LineSpacing'?2:0);});
      for(var i=0;i<keys.length;i++)obj[keys[i]]=values[keys[i]];
      var fresh=await readEntry(doc,entry);if(!keys.every(function(k){return same(fresh[k],values[k]);}))throw Error('格式写入未通过重新读取验证');return fresh;
    }
    async function progress(opts,phase,done,total){if(opts&&opts.onProgress){try{opts.onProgress({phase:phase,completed:done,total:total,percent:phase==='complete'?100:phase==='replace'?Math.floor(10+done/Math.max(1,total)*80):phase==='rollback'?0:5,elapsedMs:Date.now()-opts.started});}catch(e){}}if(done%10===0)await new Promise(function(resolve){setTimeout(resolve,0);});}
    async function apply(token,options){
      if(!previewCache||previewCache.token!==token)throw Error('修复预览已失效，请重新预览');var plan=previewCache;previewCache=null;
      var c=await checkOwner(plan.owner),opts=options||{};opts.started=Date.now();
      if(await g(c.doc,'ReadOnly')||await g(c.doc,'TrackRevisions')||(await g(c.doc,'ProtectionType')!=null&&Number(await g(c.doc,'ProtectionType'))!==-1))throw Error('文档已变为只读、受保护或启用修订，未执行修复');
      for(var safety=0;safety<plan.paragraphs.length;safety++)await inspectSafety(c.doc,plan.paragraphs[safety]);
      await host.clearHighlight();
      for(var i=0;i<plan.entries.length;i++){var fresh=await readEntry(c.doc,plan.entries[i]);if(!Object.keys(plan.entries[i].before).every(function(k){return same(fresh[k],plan.entries[i].before[k]);}))throw Error('预览后格式已变化，请重新扫描并预览');}
      var previous=readJournal().find(function(r){return r.identity===plan.owner.identity;});
      if((previous&&previous.createdAt||null)!==plan.previousCreatedAt||previous&&previous.status==='pending')throw Error('格式恢复记录已变化，请重新预览');
      var record={version:1,identity:plan.owner.identity,fingerprint:plan.owner.fingerprint,status:'pending',createdAt:new Date().toISOString(),items:clone(plan.entries)};
      try{persist(record,record.identity);}catch(e){throw Error('无法保存格式恢复备份，未执行修复：'+e.message);}await progress(opts,'persist',0,record.items.length);
      var touched=0;
      try{
        for(var i=0;i<record.items.length;i++){
          await checkOwner(plan.owner);var entry=record.items[i];touched=i+1;
          entry.after=await writeValues(c.doc,entry,entry.desired);
          // Native line/character-unit changes can update coupled properties, but unrelated attributes must remain unchanged.
          var coupled=entry.kind==='table'?['LeftIndent']:entry.kind==='paragraph'?['LineSpacing','LineSpacingRule','FirstLineIndent','CharacterUnitFirstLineIndent']:[];
          if(Object.keys(entry.before).some(function(k){return !Object.prototype.hasOwnProperty.call(entry.desired,k)&&coupled.indexOf(k)<0&&!same(entry.before[k],entry.after[k]);}))throw Error('宿主连带修改了未选择的属性');
          persist(record,record.identity);await progress(opts,'replace',i+1,record.items.length);
        }
        await checkOwner(plan.owner);record.status='complete';persist(record,record.identity);
      }catch(error){
        var restored=true;try{await checkOwner(plan.owner);}catch(changed){restored=false;}
        if(restored)for(var r=touched-1;r>=0;r--){try{await writeValues(c.doc,record.items[r],record.items[r].before);}catch(e){restored=false;}await progress(opts,'rollback',touched-r,touched);}
        if(restored)persist(previous||null,record.identity);
        throw Error((error.message||String(error))+(restored?'；已恢复修改前的格式。':'；恢复尚未完成，备份已保留，请勿编辑正文，使用“撤销格式修复”。'));
      }
      snapshot=null;owner=null;host.invalidate();await progress(opts,'complete',1,1);
      return {applied:record.items.length,issues:plan.issues.length,backup:record.createdAt};
    }
    async function undo(options){
      var c=await context(),record=readJournal().find(function(r){return r.identity===c.info.identity;});if(!record)throw Error('当前文件没有可撤销的格式修复');await checkOwner(record);
      var opts=options||{};opts.started=Date.now();
      if(await g(c.doc,'ReadOnly')||await g(c.doc,'TrackRevisions')||(await g(c.doc,'ProtectionType')!=null&&Number(await g(c.doc,'ProtectionType'))!==-1))throw Error('只读、受保护或启用修订的文档无法安全撤销格式修复');
      for(var i=0;i<record.items.length;i++){var current=await readEntry(c.doc,record.items[i]);if(!allowedCurrent(record.items[i],current,record.status==='pending'))throw Error('修复后格式已被手动修改，不能安全撤销');}
      await host.clearHighlight();var failed=false;
      for(var i=record.items.length-1;i>=0;i--){await checkOwner(record);try{await writeValues(c.doc,record.items[i],record.items[i].before);}catch(e){failed=true;}await progress(opts,'replace',record.items.length-i,record.items.length);}
      if(failed)throw Error('部分格式未恢复，备份已保留，可再次撤销');persist(null,record.identity);snapshot=null;owner=null;previewCache=null;host.invalidate();await progress(opts,'complete',1,1);return {restored:record.items.length};
    }
    async function mark(ids,template,enabled,overrides,colorIndex){
      var c=await checkOwner(owner),result=evaluate(template,enabled,overrides),selected=result.issues.filter(function(i){return ids.indexOf(i.id)>=0&&i.status==='不符合';});
      if(!selected.length)throw Error('请选择明确不符合的问题');
      if(await g(c.doc,'ReadOnly')||await g(c.doc,'TrackRevisions')||(await g(c.doc,'ProtectionType')!=null&&Number(await g(c.doc,'ProtectionType'))!==-1))throw Error('只读、受保护或启用修订时不能高亮');
      for(var i=0;i<selected.length;i++)for(var j=0;j<selected[i].targets.length;j++){var target=selected[i].targets[j];if(target.scanned!=null){var values=await readEntry(c.doc,target);if(!same(Number(values[target.property]),Number(target.scanned)))throw Error('扫描后格式已变化，请重新扫描后再高亮');}}
      var ranges=selected.map(function(i){var row=result.items.find(function(item){return item.key===i.key;}).rows.find(function(row){return row.review&&row.review.id===i.id;});return row&&row.locations[0];}).filter(function(loc){return loc&&Number.isFinite(loc.start)&&loc.end>loc.start;});
      if(!ranges.length)throw Error('所选问题没有可高亮的文字范围；空单元格或浮动图片请使用定位');
      ranges.sort(function(a,b){return a.start-b.start;});var merged=[];ranges.forEach(function(r){var last=merged[merged.length-1];if(last&&r.start<=last.end)last.end=Math.max(last.end,r.end);else merged.push({start:r.start,end:r.end});});
      return host.markRanges(c.info,merged,colorIndex);
    }
    async function backup(){var c=await context(),record=readJournal().find(function(r){return r.identity===c.info.identity;});if(!record)throw Error('当前文件没有格式修复备份');return clone(record);}
    async function locate(loc){var c=await checkOwner(owner);if(!Number.isFinite(loc.start)||!Number.isFinite(loc.end))throw Error('没有可定位的正文位置');var r=await nativeRange(c.doc,loc.start,loc.end);if(typeof r.Select!=='function')throw Error('宿主未提供定位接口');await r.Select();var selected=await g(await g(c.app,'Selection'),'Range');if(!selected)selected=await g(await g(await g(c.doc,'ActiveWindow'),'Selection'),'Range');if(!selected||Number(await g(selected,'Start'))!==loc.start||Number(await g(selected,'End'))!==loc.end)throw Error('未确认选区变化，请重新定位');var win=await g(c.doc,'ActiveWindow')||await g(c.app,'ActiveWindow');await call(win,'ScrollIntoView',[r,true]);await call(c.doc,'Activate',[]);await call(c.app,'ScreenRefresh',[]);}
    return {mark:mark,clearMarks:host.clearHighlight,locate:locate,scan:scan,evaluate:evaluate,preview:preview,apply:apply,undo:undo,backup:backup};
  };
})(typeof window!=='undefined'?window:globalThis);
