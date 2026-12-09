/* 文档角色、模板和问题模型；不依赖宿主，也不执行任何文档写入。 */
(function (root) {
  'use strict';
  var roles = {body:'正文',title:'文档标题',tableHeader:'表头',tableBody:'表体',other:'其他样式',suspect:'疑似标题',ignore:'已忽略'};
  for (var h=1;h<=9;h++) roles['heading'+h]=h+' 级标题';
  var keys=['paragraphRoles','fakeIndent','mixedFormatting','tableFormatting','scriptFonts'];
  var fields={cnFonts:'中文字体',enFonts:'西文字体',sizes:'字号',alignment:'对齐',lineRule:'行距类型',lineValue:'行距磅值',indentChars:'首行缩进字符数',firstLinePt:'首行缩进磅值',spaceBefore:'段前磅值',spaceAfter:'段后磅值'};
  var defaults={schema:'wps-format-template',version:1,name:'自定义模板',mode:'distribution',firstRowHeader:false,roles:{},styleRoles:{},global:{},checks:{}};
  function clone(v){return JSON.parse(JSON.stringify(v));}
  function list(v){return (Array.isArray(v)?v:String(v||'').split(/[,，;；\n]/)).map(function(x){return String(x).trim();}).filter(Boolean);}
  function numeric(v,min,max,label){var n=Number(v);if(v===''||v==null)return null;if(!Number.isFinite(n)||n<min||n>max)throw Error(label+'数值无效');return n;}
  function normalize(input){
    if(!input||typeof input!=='object'||Array.isArray(input))throw Error('模板必须为 JSON 对象');
    if(input.schema&&input.schema!==defaults.schema)throw Error('不是文档格式审计模板');
    if(input.version!=null&&input.version!==1)throw Error('不支持此模板版本');
    var t=clone(defaults);t.name=String(input.name||defaults.name).trim().slice(0,80)||defaults.name;t.mode=input.mode==='rules'?'rules':'distribution';t.firstRowHeader=input.firstRowHeader===true;
    Object.keys(input.roles||{}).forEach(function(role){
      if(!Object.prototype.hasOwnProperty.call(roles,role)||role==='suspect'||role==='ignore')throw Error('未知角色：'+role);
      var source=input.roles[role];if(!source||typeof source!=='object'||Array.isArray(source))throw Error('角色规则无效：'+role);
      var rule={};
      ['cnFonts','enFonts'].forEach(function(k){var values=list(source[k]);if(values.length>20||values.some(function(v){return v.length>128||/[\x00-\x1f]/.test(v);}))throw Error('字体列表无效');if(values.length)rule[k]=values;});
      var sizes=list(source.sizes).map(function(v){return numeric(v,1,200,'字号');});if(sizes.length>20)throw Error('允许字号过多');if(sizes.length)rule.sizes=sizes;
      [['alignment',0,4],['lineRule',0,5],['lineValue',0.1,1000],['indentChars',-20,20],['firstLinePt',-500,500],['spaceBefore',0,1000],['spaceAfter',0,1000]].forEach(function(f){var v=numeric(source[f[0]],f[1],f[2],fields[f[0]]);if(v!=null)rule[f[0]]=v;});
      if(rule.alignment!=null&&!Number.isInteger(rule.alignment)||rule.lineRule!=null&&!Number.isInteger(rule.lineRule))throw Error('对齐和行距类型必须为整数');
      if(rule.indentChars!=null&&rule.firstLinePt!=null)throw Error('首行缩进请选择字符数或磅值中的一种');
      if(rule.lineValue!=null&&[3,4,5].indexOf(rule.lineRule)<0)throw Error('填写行距磅值时须选择最小值、固定值或多倍行距');
      t.roles[role]=rule;
    });
    var mapping=input.styleRoles||{};if(!mapping||typeof mapping!=='object'||Array.isArray(mapping))throw Error('样式映射无效');
    if(Object.keys(mapping).length>100)throw Error('样式映射过多');
    Object.keys(mapping).forEach(function(style){if(!style.trim()||style.length>120||['__proto__','prototype','constructor'].indexOf(style)>=0||!Object.prototype.hasOwnProperty.call(roles,mapping[style])||mapping[style]==='suspect')throw Error('样式映射无效：'+style);t.styleRoles[style]=mapping[style];});
    var checkNames=keys.concat(['font','size','color','emphasis','spacing','alignment','lineSpacing','paragraphSpacing','indent','empty','paper','margins','sections','header','pageNumber','author','metadata','comments','revisions','hidden','links']);Object.keys(input.checks||{}).forEach(function(k){if(checkNames.indexOf(k)<0||typeof input.checks[k]!=='boolean')throw Error('模板审计开关无效：'+k);t.checks[k]=input.checks[k];});
    var globalInput=input.global||{};['mode','fonts','sizes','alignment','lineRule','lineValue','TopMargin','BottomMargin','LeftMargin','RightMargin'].forEach(function(k){var value=globalInput[k];if(value!=null){if(typeof value!=='string'&&typeof value!=='number')throw Error('全局规则字段无效');if(String(value).length>2000)throw Error('全局规则过长');t.global[k]=value;}});
    return t;
  }
  function exportTemplate(template){return JSON.stringify(normalize(template),null,2);}
  function importTemplate(text){if(typeof text!=='string'||text.length>128000)throw Error('模板文件过大或无效');var input=JSON.parse(text);if(!input||input.schema!==defaults.schema||input.version!==1)throw Error('请选择本插件导出的 v1 格式模板');return normalize(input);}
  function classify(p,t,override,baseline){
    if(override&&Object.prototype.hasOwnProperty.call(roles,override)&&override!=='suspect')return {role:override,confidence:'confirmed',reason:'人工指定'};
    if(p.style&&Object.prototype.hasOwnProperty.call(t.styleRoles,p.style))return {role:t.styleRoles[p.style],confidence:'confirmed',reason:'模板样式映射'};
    if(p.complexTable)return {role:'other',confidence:'unknown',reason:'嵌套表格保留人工处理'};
    if(p.table){if(p.header===true||t.firstRowHeader&&p.row===1)return {role:'tableHeader',confidence:'known',reason:p.header?'重复表头标记':'模板指定首行表头'};return {role:'tableBody',confidence:'known',reason:'表格单元格'};}
    if(p.inTable==null)return {role:'other',confidence:'unknown',reason:'无法确定是否属于表格'};
    if(p.outline>=1&&p.outline<=9)return {role:'heading'+p.outline,confidence:'known',reason:'大纲级别'};
    var style=(p.style||'').trim(),m=/^(?:heading|标题)\s*([1-9])$/i.exec(style);
    if(m)return {role:'heading'+m[1],confidence:'known',reason:'标题样式'};
    if(/^(?:title|标题)$/i.test(style))return {role:'title',confidence:'known',reason:'文档标题样式'};
    if(!/^(?:normal|正文|普通)$/i.test(style))return {role:'other',confidence:style?'known':'unknown',reason:style?'特殊样式，未套用正文标准':'样式无法读取'};
    var text=String(p.text||'').trim();var large=p.runs.some(function(r){return r.size!=null&&r.size>=baseline+2;}),bold=p.runs.some(function(r){return r.bold===true;});
    if(text.length>=4&&text.length<=40&&!/[。；，：.;,:]$/.test(text)&&(large||bold))return {role:'suspect',confidence:'heuristic',reason:'短段落，加粗或字号较大；需人工确认'};
    return {role:'body',confidence:'known',reason:'正文样式'};
  }
  function usable(v){return v!==null&&v!==undefined&&v!==''&&String(v)!=='9999999'&&String(v)!=='-9999999';}
  function evaluate(snapshot,template,enabled,overrides){
    var t=normalize(template||defaults),issues=[],paragraphs=[],seq=0,rows={};keys.forEach(function(k){if(enabled[k])rows[k]=[];});
    var baseline=(t.roles.body&&t.roles.body.sizes||[])[0];
    if(!baseline){var counts={};snapshot.paragraphs.forEach(function(p){p.runs.forEach(function(r){if(r.size>0&&r.size<200)counts[r.size]=(counts[r.size]||0)+Math.max(1,r.end-r.start);});});baseline=Number(Object.keys(counts).sort(function(a,b){return counts[b]-counts[a];})[0])||12;}
    function add(p,key,field,current,expected,status,targets){
      if(!rows[key])return;
      var id=p.id+':'+field;
      var title=fields[field]||{leadingWhitespace:'段首空白',mixed:'段内混排',lineSpacing:'行距'}[field]||field;
      var issue={title:title,id:id,key:key,paragraphId:p.id,where:p.label,role:p.role,roleLabel:roles[p.role],field:field,current:String(current),expected:String(expected),status:status,targets:targets||[],repairable:status==='不符合'&&p.confidence!=='heuristic'&&p.confidence!=='unknown'&&p.role!=='ignore'&&targets&&targets.length>0};
      issues.push(issue);rows[key].push({value:p.label+' · '+title+' · '+issue.current+' → '+issue.expected,count:1,locations:[{start:p.start,end:p.end,label:p.label}],partial:status==='待复核'&&(String(current).indexOf('无法读取')>=0||p.confidence==='unknown'),review:issue,values:{}});seq++;
    }
    snapshot.paragraphs.forEach(function(original){
      var p=Object.assign({},original),c=classify(p,t,overrides&&overrides[p.id],baseline);p.role=c.role;p.confidence=c.confidence;p.reason=c.reason;paragraphs.push(p);
      if(rows.paragraphRoles){rows.paragraphRoles.push({value:p.label+' · '+roles[p.role]+' · '+(p.style||'样式未知')+' · '+c.reason,count:1,locations:[{start:p.start,end:p.end,label:p.label}],partial:c.confidence==='unknown',paragraphId:p.id,role:p.role,roleConfidence:c.confidence,values:{}});}
      if(p.role==='ignore')return;
      if(/^[ \u3000\t]+/.test(p.text||'')){var prefix=/^[ \u3000\t]+/.exec(p.text)[0];add(p,'fakeIndent','leadingWhitespace','段首含 '+prefix.length+' 个空格 / 全角空格 / Tab','确认是否为伪缩进；删除会改变文字','待复核');}
      var cn=new Set(),en=new Set(),sizes=new Set(),hasCn=false,hasEn=false,missingCn=false,missingEn=false;
      p.runs.forEach(function(r){if(r.hasCn){hasCn=true;if(usable(r.cnFont))cn.add(r.cnFont);else missingCn=true;}if(r.hasEn){hasEn=true;if(usable(r.enFont))en.add(r.enFont);else missingEn=true;}if(usable(r.size))sizes.add(r.size);});
      if(cn.size>1||en.size>1||sizes.size>1)add(p,'mixedFormatting','mixed','中文字体 '+Array.from(cn).join(' / ')+'；西文字体 '+Array.from(en).join(' / ')+'；字号 '+Array.from(sizes).join(' / '),'确认是否为有意强调或复制粘贴差异','待复核');
      if(rows.scriptFonts)rows.scriptFonts.push({value:p.label+' · 中文：'+(hasCn?Array.from(cn).join(' / ')||'无法读取':'无中文')+' · 西文：'+(hasEn?Array.from(en).join(' / ')||'无法读取':'无西文'),count:1,locations:[{start:p.start,end:p.end,label:p.label}],partial:missingCn||missingEn,paragraphId:p.id,role:p.role,values:{}});
      var rule=t.mode==='rules'&&t.roles[p.role];if(!rule)return;
      var category=p.table?'tableFormatting':'paragraphRoles';
      function compare(field,current,expected,targets,unknown){var mismatch=targets&&targets.length>0;add(p,category,field,current,expected,unknown?'待复核':mismatch?'不符合':'符合',unknown?[]:targets);}
      [['cnFonts','cnFont','NameFarEast','hasCn'],['enFonts','enFont','NameAscii','hasEn'],['sizes','size','Size',null]].forEach(function(spec){
        var allowed=rule[spec[0]];if(!allowed||!allowed.length)return;
        var selected=p.runs.filter(function(r){return spec[3]?r[spec[3]]:/\S/.test(r.text||'');});if(!selected.length)return;
        var values=[],targets=[],unknown=false;
        selected.forEach(function(r){var value=r[spec[1]];if(!usable(value)){unknown=true;return;}if(values.indexOf(value)<0)values.push(value);if(!allowed.some(function(a){return typeof a==='number'?Math.abs(a-Number(value))<0.01:a===value;}))targets.push({kind:'font',start:r.start,end:r.end,property:spec[2],expected:allowed[0],paragraphId:p.id});});
        compare(spec[0],values.join(' / ')||'无法读取',allowed.join(' 或 ')+(spec[0]==='sizes'?' 磅':''),targets,unknown);
      });
      var pf=p.format||{};
      [['alignment','Alignment',0],['spaceBefore','SpaceBefore',0.1],['spaceAfter','SpaceAfter',0.1],['firstLinePt','FirstLineIndent',0.1],['indentChars','CharacterUnitFirstLineIndent',0.01]].forEach(function(spec){
        if(rule[spec[0]]==null)return;var value=pf[spec[1]],known=usable(value),target=rule[spec[0]];
        var labels=['左对齐','居中','右对齐','两端对齐','分散对齐'];var suffix=spec[0]==='indentChars'?' 字符':spec[0]==='alignment'?'':' 磅';compare(spec[0],known?(spec[0]==='alignment'?labels[value]||value:String(value)+suffix):'无法读取',spec[0]==='alignment'?labels[target]:String(target)+suffix,(known&&Math.abs(Number(value)-target)>spec[2])?[{kind:'paragraph',start:p.start,end:p.end,property:spec[1],expected:target,paragraphId:p.id}]:[],!known);
      });
      if(rule.lineRule!=null){var known=usable(pf.LineSpacingRule)&&(rule.lineValue==null||usable(pf.LineSpacing)),bad=known&&(Number(pf.LineSpacingRule)!==rule.lineRule||rule.lineValue!=null&&Math.abs(pf.LineSpacing-rule.lineValue)>0.1),targets=[];
        if(bad){targets.push({kind:'paragraph',start:p.start,end:p.end,property:'LineSpacingRule',expected:rule.lineRule,paragraphId:p.id});if(rule.lineValue!=null)targets.push({kind:'paragraph',start:p.start,end:p.end,property:'LineSpacing',expected:rule.lineValue,paragraphId:p.id});}
        var lineLabels=['单倍','1.5 倍','双倍','最小值','固定值','多倍'];compare('lineSpacing',(lineLabels[pf.LineSpacingRule]||'类型未知')+(pf.LineSpacing==null?'':' / '+pf.LineSpacing+' 磅'),lineLabels[rule.lineRule]+(rule.lineValue==null?'':' / '+rule.lineValue+' 磅'),targets,!known);
      }
    });
    return {template:t,issues:issues,paragraphs:paragraphs,items:Object.keys(rows).map(function(k){return {key:k,rows:rows[k],status:snapshot.coverage.missing.length?'partial':'complete'};}),coverage:snapshot.coverage,summary:{paragraphs:paragraphs.length,mismatches:issues.filter(function(i){return i.status==='不符合';}).length,manual:issues.filter(function(i){return i.status==='待复核';}).length,ignored:paragraphs.filter(function(p){return p.role==='ignore';}).length,suspects:paragraphs.filter(function(p){return p.role==='suspect';}).length}};
  }
  root.WordReviewRules={roles:roles,keys:keys,fields:fields,normalize:normalize,exportTemplate:exportTemplate,importTemplate:importTemplate,classify:classify,evaluate:evaluate};
  if(typeof module!=='undefined')module.exports=root.WordReviewRules;
})(typeof window!=='undefined'?window:globalThis);
