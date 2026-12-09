const fs=require('node:fs'),vm=require('node:vm');
module.exports=function(specs,options={}){
 const storage=options.storage||new Map(),selection={Start:0,End:0},chars=[],paragraphs=[];let text='',writes=0;
 for(const spec of specs){const start=text.length,content=spec.text+'\r';text+=content;for(let i=0;i<content.length;i++)chars.push({Name:'宋体',NameFarEast:'宋体',NameAscii:'Times New Roman',NameOther:'Times New Roman',NameBi:'Arial',Size:spec.size||12,Bold:spec.bold?-1:0,Italic:0,Underline:0,Spacing:0,...(spec.char&&spec.char(i)||{})});paragraphs.push({start,end:text.length,spec,format:{Alignment:3,LineSpacingRule:1,LineSpacing:18,FirstLineIndent:24,CharacterUnitFirstLineIndent:2,SpaceBefore:0,SpaceAfter:0,OutlineLevel:spec.outline||10,...spec.format}});}
 const doc={Name:'review.docx',FullName:'/review.docx',ReadOnly:false,TrackRevisions:false,ProtectionType:-1,Content:{Start:0,End:text.length,Text:text}};
 function range(a,b){const p=paragraphs.find(p=>a>=p.start&&b<=p.end),font={};for(const key of Object.keys(chars[0]||{}))Object.defineProperty(font,key,{get(){const values=chars.slice(a,b).map(c=>c[key]);return values.every(v=>v===values[0])?values[0]:9999999;},set(v){writes++;if(options.ignoreWrite&&options.ignoreWrite(key,v,writes))return;for(let i=a;i<b;i++)chars[i][key]=v;}});
 return {Start:a,End:b,get Text(){return doc.Content.Text.slice(a,b);},Font:font,ParagraphFormat:p&&p.format,Style:{NameLocal:p&&p.spec.style||'Normal'},Tables:{Count:p&&p.spec.table?1:0},Information(){return !!(p&&p.spec.table);},Fields:{Count:p&&p.spec.complex?1:0},InlineShapes:{Count:0},ContentControls:{Count:0},Revisions:{Count:0},Select(){selection.Start=a;selection.End=b;}};}
 doc.Range=range;doc.Paragraphs={Count:paragraphs.length,Item(i){const p=paragraphs[i-1];return {Range:range(p.start,p.end)};}};
 const cells=paragraphs.filter(p=>p.spec.table).map(p=>{const r=range(p.start,p.end);r.Paragraphs={Count:1,Item(){return {Range:range(p.start,p.end)};}};return {Range:r,RowIndex:p.spec.row||1,ColumnIndex:p.spec.column||1,Row:{HeadingFormat:p.spec.header?-1:0}};});
 const actualCells=options.duplicateCell&&cells.length?cells.concat(cells[0]):cells;
 doc.Tables={Count:cells.length?1:0,Item(){return {NestingLevel:options.nested?2:1,Range:{Start:cells.length?cells[0].Range.Start:0,End:cells.length?cells[cells.length-1].Range.End:0,Cells:{Count:actualCells.length,Item(i){return actualCells[i-1];}}}};}};
 const app={ActiveDocument:doc,Selection:{Range:selection}},context={Application:app,setTimeout,console,localStorage:{getItem:k=>storage.get(k)||null,setItem(k,v){if(options.noStorage)throw Error('storage denied');storage.set(k,v);},removeItem:k=>storage.delete(k)}};
 for(const file of ['js/review-rules.js','js/document-review.js','js/font-audit-core.js'])vm.runInNewContext(fs.readFileSync(file,'utf8'),context);
 return {api:context.DocumentReview,model:context.WordReviewRules,doc,app,chars,paragraphs,storage,options,get writes(){return writes;}};
};
