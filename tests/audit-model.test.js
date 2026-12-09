const {test}=require('node:test'),assert=require('node:assert/strict');
const model=require('../ui/audit-model.js');
test('presets and status do not turn incomplete or disabled checks into passes',()=>{
 assert.equal(model.preset('font').size,false);assert.equal(model.preset('common').margins,true);assert.equal(Object.values(model.preset('all')).every(Boolean),true);
 assert.equal(model.status({key:'size',enabled:false},null,null),'未启用');
 assert.equal(model.status({key:'size',enabled:true},null,{items:[{key:'size',status:'partial',rows:[]}]}),'无法读取');
 assert.equal(model.status({key:'size',enabled:true},null,{items:[{key:'size',status:'complete',rows:[{partial:true}]}]}),'部分完成');
});
test('human units preserve exact raw data and handle colour encoding',()=>{
 assert.equal(model.pretty('size',{values:{Size:12}}),'小四（12 磅）');
 assert.match(model.pretty('margins',{values:{TopMargin:72,BottomMargin:72,LeftMargin:72,RightMargin:72}}),/上 2.54 厘米/);
 assert.equal(model.pretty('color',{values:{Color:255}}),'#FF0000');
 assert.equal(model.pretty('color',{values:{Color:-16777216}}),'自动（默认黑色）');
 assert.equal(model.pretty('color',{values:{Color:-603914241}}),'主题色（-603914241）');
 assert.equal(model.pretty('color',{value:'颜色值: 无法读取',values:{Color:''}}),'颜色值: 无法读取');
});
test('manual rules support allowed alternatives, tolerances and unknown properties',()=>{
 const r=model.parseRules({mode:'rules',fonts:'宋体，黑体',sizes:'12, 16',alignment:'3',lineRule:'4',lineValue:'28',TopMargin:'2.54'});
 assert.equal(model.judge('font',{name:'黑体'},r),'符合');assert.equal(model.judge('font',{name:'Arial'},r),'不符合');
 assert.equal(model.judge('size',{values:{Size:16}},r),'符合');assert.equal(model.judge('size',{values:{Size:14}},r),'不符合');
 assert.equal(model.judge('margins',{values:{TopMargin:72.1}},r),'符合');
 assert.equal(model.judge('lineSpacing',{values:{LineSpacingRule:4,LineSpacing:30}},r),'不符合');
 assert.equal(model.judge('alignment',{values:{Alignment:null}},r),'待复核');
 assert.equal(model.judge('size',{partial:true,values:{Size:12}},r),'待复核');
 assert.equal(model.judge('indent',{values:{}},r),'仅统计');
 assert.equal(model.judge('hidden',{values:{Hidden:-1}},r),'不符合');
 assert.equal(model.judge('hidden',{values:{Hidden:true}},r),'不符合');
 assert.equal(model.judge('hidden',{partial:true,values:{Hidden:null}},r),'待复核');
 assert.equal(model.judge('hidden',{values:{Hidden:-1}},model.parseRules({mode:'distribution'})),'仅统计');
 assert.equal(model.judge('size',{values:{Size:14}},model.parseRules({mode:'distribution',sizes:'12'})),'仅统计');
});
test('invalid rules are rejected rather than silently converted into requirements',()=>{
 for(const input of [{sizes:'小四'},{TopMargin:'-1'},{lineRule:'4',lineValue:'NaN'},{lineRule:'0',lineValue:'28'},{alignment:'999'}])assert.throws(()=>model.parseRules(input));
});

test('readable manual review findings are distinct from incomplete host reads',()=>{
 assert.equal(model.status({key:'fakeIndent',enabled:true},null,{items:[{key:'fakeIndent',status:'complete',rows:[{partial:false,review:{status:'待复核'}}]}]}),'待复核');
});
