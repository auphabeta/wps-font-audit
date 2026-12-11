/* UI 与报告共享的状态、显示与规范判断。所有判断均针对显式设置的规范。 */
(function(root){
  'use strict';
  var names={pageLimit:'页数上限',tocCover:'封面与目录复核',identity:'身份信息检查',imageContentReview:'图片内容复核',tableAppearance:'表格边框与底纹',highlight:'文字高亮',imageAlignment:'图片整体对齐',tableAlignment:'表格整体对齐',cellVerticalAlignment:'单元格垂直对齐',tableTextAlignment:'表内段落水平对齐',font:'字体',size:'字号',color:'文字颜色',emphasis:'粗体 / 斜体 / 下划线',spacing:'字符间距',alignment:'对齐方式',lineSpacing:'行距',paragraphSpacing:'段前 / 段后',indent:'缩进',empty:'空段落',paper:'纸张尺寸与方向',margins:'页边距',sections:'分节设置',header:'页眉 / 页脚',pageNumber:'页码字段与编号',author:'作者 / 最后保存者',metadata:'文档元信息',comments:'批注',revisions:'修订',hidden:'隐藏文字',links:'超链接',paragraphRoles:'段落角色与规范',fakeIndent:'伪缩进',mixedFormatting:'段内混排',tableFormatting:'表格格式规范',scriptFonts:'中西文字体'};
  var common=['font','size','alignment','lineSpacing','paragraphSpacing','indent','paper','margins','paragraphRoles','fakeIndent','mixedFormatting'];
  function preset(name){var result={};Object.keys(names).forEach(function(k){result[k]=name==='all'||(name==='common'?common.indexOf(k)>=0:k==='font');});return result;}
  function status(check,fonts,formats){
    if(!check.enabled)return '未启用';
    if(check.key==='font')return fonts?(fonts.warnings.length?'部分完成':'已完成'):'未完成';
    var item=formats&&formats.items.find(function(i){return i.key===check.key;});
    if(!item)return '未完成';
    if(item.status==='unavailable'||(item.status==='partial'&&!item.rows.length))return '无法读取';
    if(item.status==='partial'||item.rows.some(function(r){return r.partial;}))return '部分完成';
    return item.rows.some(function(r){return r.review&&r.review.status==='待复核';})?'待复核':'已完成';
  }
  function cm(value){return (Number(value)*2.54/72).toFixed(2)+' 厘米';}
  function size(value){var labels={42:'初号',36:'小初',26:'一号',24:'小一',22:'二号',18:'小二',16:'三号',15:'小三',14:'四号',12:'小四',10.5:'五号',9:'小五',7.5:'六号',6.5:'小六',5.5:'七号',5:'八号'};return (labels[value]?labels[value]+'（':'')+value+' 磅'+(labels[value]?'）':'');}
  function pretty(key,row){var v=row.values;if(!v)return row.value;
    if(key==='size'&&v.Size!=null&&Number.isFinite(Number(v.Size))&&v.Size>0&&v.Size<200)return size(v.Size);
    if(key==='margins')return [['TopMargin','上'],['BottomMargin','下'],['LeftMargin','左'],['RightMargin','右']].map(function(p){return p[1]+' '+(v[p[0]]==null||!Number.isFinite(Number(v[p[0]]))||Math.abs(Number(v[p[0]]))===9999999?'无法读取':cm(v[p[0]]));}).join(' · ');
    if(key==='paper'&&v.PageWidth!=null&&v.PageHeight!=null)return cm(v.PageWidth)+' × '+cm(v.PageHeight)+' · '+(Number(v.Orientation)===0?'纵向':Number(v.Orientation)===1?'横向':'方向未知');
    if(key==='color'&&v.Color!==null&&v.Color!==undefined&&v.Color!==''){var n=Number(v.Color);if(Number.isFinite(n)){if(n===-16777216)return '自动（默认黑色）';if(n>=0&&n<=16777215)return '#'+[n&255,(n>>8)&255,(n>>16)&255].map(function(x){return x.toString(16).padStart(2,'0');}).join('').toUpperCase();if(n<0&&Math.abs(n)!==9999999)return '主题色（'+n+'）';}}
    return row.value;
  }
  function parseRules(input){
    var result={mode:input.mode==='rules'?'rules':'distribution'};
    function list(value){return String(value||'').split(/[,，;；\n]/).map(function(x){return x.trim();}).filter(Boolean);}
    result.fonts=list(input.fonts);result.sizes=list(input.sizes).map(Number);
    if(result.sizes.some(function(n){return !Number.isFinite(n)||n<=0||n>200;}))throw Error('允许字号请填写 0–200 之间的磅值，用逗号分隔。');
    result.alignment=input.alignment===''||input.alignment==null?null:Number(input.alignment);
    if(result.alignment!=null&&[0,1,2,3,4].indexOf(result.alignment)<0)throw Error('请选择有效对齐方式。');
    result.lineRule=input.lineRule===''||input.lineRule==null?null:Number(input.lineRule);
    if(result.lineRule!=null&&[0,1,2,3,4,5].indexOf(result.lineRule)<0)throw Error('请选择有效行距类型。');
    result.lineValue=input.lineValue===''||input.lineValue==null?null:Number(input.lineValue);
    if(result.lineValue!=null&&(!Number.isFinite(result.lineValue)||result.lineValue<=0||result.lineValue>1000))throw Error('行距请填写 0–1000 之间的磅值。');
    if(result.lineValue!=null&&[3,4,5].indexOf(result.lineRule)<0)throw Error('填写行距磅值时，请选择最小值、固定值或多倍行距。');
    result.margins={};['TopMargin','BottomMargin','LeftMargin','RightMargin'].forEach(function(k){var v=input[k];if(v!==''&&v!=null){v=Number(v);if(!Number.isFinite(v)||v<0||v>20)throw Error('页边距请填写 0–20 之间的厘米值。');result.margins[k]=v;}});
    if(input.paper!=null&&input.paper!==''&&input.paper!=='A4')throw Error('纸张目标请选择 A4 或不限制');result.paper=input.paper==='A4'?'A4':'';
    ['blackOnly','forbidEmphasis','forbidHighlight','forbidEmpty','forbidHeader','forbidPageNumber'].forEach(function(k){result[k]=input[k]===true||input[k]==='1';});
    return result;
  }
  function configured(rules,key){return rules&&rules.mode==='rules'&&({font:rules.fonts.length>0,size:rules.sizes.length>0,alignment:rules.alignment!=null,lineSpacing:rules.lineRule!=null,margins:Object.keys(rules.margins).length>0,hidden:true,color:rules.blackOnly,emphasis:rules.forbidEmphasis,highlight:rules.forbidHighlight,empty:rules.forbidEmpty,header:rules.forbidHeader,pageNumber:rules.forbidPageNumber,paper:rules.paper==='A4'}[key]||false);}
  function judge(key,row,rules){
    if(row.review)return row.review.status;
    if(!configured(rules,key))return '仅统计';
    if(row.partial)return '待复核';
    var v=row.values||{},match=true;
    function numeric(prop,target,tolerance){if(v[prop]==null||!Number.isFinite(Number(v[prop]))||Math.abs(Number(v[prop]))===9999999)return null;return Math.abs(Number(v[prop])-target)<=tolerance;}
    if(key==='font')return rules.fonts.indexOf(row.name)>=0?'符合':'不符合';
    if(key==='paper'){var width=Number(v.PageWidth),height=Number(v.PageHeight);if(v.PageWidth==null||v.PageHeight==null||!Number.isFinite(width)||!Number.isFinite(height))match=null;else match=Math.abs(Math.min(width,height)-210*72/25.4)<0.6&&Math.abs(Math.max(width,height)-297*72/25.4)<0.6;}
    if(key==='color')match=v.Color==null||!Number.isFinite(Number(v.Color))?null:Number(v.Color)===0?true:Number(v.Color)===-16777216?null:false;
    if(key==='emphasis'){var vals=['Bold','Italic','Underline'].map(function(k){return v[k];});match=vals.some(function(x){return x!=null&&Number.isFinite(Number(x))&&Number(x)!==0&&Math.abs(Number(x))!==9999999;})?false:vals.some(function(x){return x==null||!Number.isFinite(Number(x))||Math.abs(Number(x))===9999999;})?null:true;}
    if(key==='highlight')match=v.HighlightColorIndex==null?null:Number(v.HighlightColorIndex)===0;
    if(key==='empty')match=false;
    if(key==='header')match=v.hasContent==null?null:!v.hasContent;
    if(key==='pageNumber')match=v.PAGE==null?null:Number(v.PAGE)===0;

    if(key==='size'){if(v.Size==null)return '待复核';match=rules.sizes.some(function(n){return Math.abs(Number(v.Size)-n)<0.01;});}
    if(key==='alignment')match=numeric('Alignment',rules.alignment,0);
    if(key==='lineSpacing'){match=numeric('LineSpacingRule',rules.lineRule,0);if(match&&rules.lineValue!=null)match=numeric('LineSpacing',rules.lineValue,0.1);}
    if(key==='margins'){var tests=Object.keys(rules.margins).map(function(k){return numeric(k,rules.margins[k]*72/2.54,0.3);});match=tests.indexOf(false)>=0?false:tests.indexOf(null)>=0?null:true;}
    if(key==='hidden'){if(v.Hidden===true||v.Hidden===-1||v.Hidden===1||v.Hidden==='-1'||v.Hidden==='1'||v.Hidden==='true')match=false;else if(v.Hidden===false||v.Hidden===0||v.Hidden==='0'||v.Hidden==='false')match=true;else match=null;}
    return match==null?'待复核':match?'符合':'不符合';
  }
  function ruleSummary(r){if(!r||r.mode!=='rules')return '查看格式分布（未配置规范）';var parts=[];if(r.fonts.length)parts.push('允许字体：'+r.fonts.join('、'));if(r.sizes.length)parts.push('允许字号：'+r.sizes.join('、')+' 磅');if(r.alignment!=null)parts.push('对齐：'+['左对齐','居中','右对齐','两端对齐','分散对齐'][r.alignment]);if(r.lineRule!=null)parts.push('行距：'+['单倍','1.5 倍','双倍','最小值','固定值','多倍'][r.lineRule]+(r.lineValue==null?'':' '+r.lineValue+' 磅'));if(Object.keys(r.margins).length)parts.push('页边距（厘米）：'+Object.keys(r.margins).map(function(k){return {TopMargin:'上',BottomMargin:'下',LeftMargin:'左',RightMargin:'右'}[k]+r.margins[k];}).join('、'));return parts.length?parts.join('；'):'规范模式：尚未填写目标值，仅统计';}
  var api={names:names,preset:preset,status:status,pretty:pretty,parseRules:parseRules,configured:configured,judge:judge,ruleSummary:ruleSummary};root.AuditModel=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
