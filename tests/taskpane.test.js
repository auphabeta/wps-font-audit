const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync("main.js", "utf8");
function setup(stale) {
  const values = new Map(stale ? [["font_audit_taskpane_id", 8]] : []);
  let created = 0;
  const pane = {ID:9, Visible:false};
  const app = {
    PluginStorage:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)},
    CreateTaskPane(url,title) {created++; assert.equal(url,"http://127.0.0.1:3889/ui/panel.html#taskpane"); assert.equal(title,"字体审计"); return pane;},
    GetTaskPane(id) {if (id===8) throw Error("deleted");return pane;},
    ShowDialog() {throw Error("must remain embedded");}
  };
  const context={window:{Application:app},document:{location:"http://127.0.0.1:3889/index.html"},alert:message=>{throw Error(message);}};
  vm.runInNewContext(source,context);
  return {open:context.OnOpenFontAuditPanel,pane,created:()=>created};
}
test("ribbon opens a right docked pane and reuses it without resetting results",()=>{
  const f=setup();assert.equal(f.open(),true);assert.equal(f.pane.DockPosition,2);assert.equal(f.pane.Width,380);assert.equal(f.pane.Visible,true);
  f.pane.Visible=false;assert.equal(f.open(),true);assert.equal(f.created(),1);assert.equal(f.pane.Visible,true);
});
test("deleted stored pane is recreated",()=>{
  const f=setup(true);assert.equal(f.open(),true);assert.equal(f.created(),1);
});


test('panel base URLs handle Windows native drives, UNC, Chinese names, spaces and query strings',()=>{
 for(const [location,expected] of [
  ['C:\\Users\\张三\\项目 #1\\index.html','file:///C:/Users/%E5%BC%A0%E4%B8%89/%E9%A1%B9%E7%9B%AE%20%231/'],
  ['\\\\server\\share\\font audit\\index.html','file://server/share/font%20audit/'],
  ['file:///C:/Users/test/font%20audit/index.html?debug=/extra/path#test','file:///C:/Users/test/font%20audit/'],
  ['http://127.0.0.1:3889/index.html?path=/extra/','http://127.0.0.1:3889/']
 ]){const context={document:{location}};vm.runInNewContext(source,context);assert.equal(context.GetUrlPath(),expected);}
});
