const {test}=require('node:test'),assert=require('node:assert/strict'),rules=require('../js/review-rules.js');
test('templates round trip roles, styles, global rules and explicit table-header settings',()=>{
 const t=rules.normalize({mode:'rules',name:'企业规范',firstRowHeader:true,global:{fonts:'宋体',TopMargin:'2.54'},roles:{body:{cnFonts:'宋体, 黑体',sizes:'12, 14',indentChars:'2'},heading2:{sizes:[15]},tableHeader:{alignment:1}},styleRoles:{'公司二级标题':'heading2','图注':'ignore'}});
 assert.deepEqual(rules.importTemplate(rules.exportTemplate(t)),t);assert.equal(t.roles.body.indentChars,2);assert.equal(t.styleRoles['图注'],'ignore');assert.equal(t.global.TopMargin,'2.54');
});
test('template validation rejects incompatible schemas, invalid numeric rules and dangerous mappings',()=>{
 for(const value of ['{}','{"schema":"other","version":1}','{"schema":"wps-format-template","version":2}'])assert.throws(()=>rules.importTemplate(value));
 for(const t of [{roles:{body:{sizes:[-1]}}},{roles:{body:{indentChars:2,firstLinePt:24}}},{roles:{body:{lineRule:0,lineValue:28}}},{roles:{unknown:{}}},{styleRoles:JSON.parse('{"__proto__":"body"}')}])assert.throws(()=>rules.normalize(t));
});
test('special styles are not silently treated as body and explicit mappings can ignore or assign them',()=>{
 const p={id:'x',inTable:false,style:'图注',text:'说明文字。',runs:[]};assert.equal(rules.classify(p,rules.normalize({}),null,12).role,'other');
 assert.equal(rules.classify(p,rules.normalize({styleRoles:{'图注':'ignore'}}),null,12).role,'ignore');assert.equal(rules.classify(p,rules.normalize({}),'body',12).confidence,'confirmed');
});
