const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {parseStringPromise} = require('xml2js');
const {manage, addonsPath, PAYLOAD} = require('../scripts/install-local.cjs');
function sandbox(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'font-audit-install-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  return dir;
}
test('offline install replaces only own online registration and copies runtime files', async t => {
  const target = sandbox(t);
  const original = '<jsplugins><jspluginonline name="wps-font-audit" type="wps" url="http://127.0.0.1:3889/"/><jspluginonline name="other" type="et" url="https://example.com/"/></jsplugins>';
  fs.writeFileSync(path.join(target, 'publish.xml'), original);
  const result = await manage('install', target);
  assert.equal(fs.readFileSync(path.join(result.backup, 'publish.xml'), 'utf8'), original);
  const xml = await parseStringPromise(fs.readFileSync(result.registryPath, 'utf8'));
  assert.equal(xml.jsplugins.jspluginonline.length, 1);
  assert.equal(xml.jsplugins.jspluginonline[0].$.name, 'other');
  assert.equal(xml.jsplugins.jsplugin[0].$.url, 'wps-font-audit_' + require('../package.json').version);
  for (const file of PAYLOAD) assert(fs.existsSync(path.join(result.destination, file)), file);
  assert(!fs.existsSync(path.join(result.destination, 'node_modules')));
  assert.equal((await manage('status', target)).filesPresent, true);
  await manage('install', target);
  assert.equal((await manage('status', target)).offline.length, 1);
  await manage('uninstall', target);
  const status = await manage('status', target);
  assert.equal(status.offline.length, 0);
  assert.equal(status.online.length, 0);
  assert(fs.existsSync(result.destination));
});
test('malformed registry is left untouched', async t => {
  const target = sandbox(t), filename = path.join(target, 'publish.xml');
  fs.writeFileSync(filename, '<broken');
  await assert.rejects(manage('install', target));
  assert.equal(fs.readFileSync(filename, 'utf8'), '<broken');
  assert.deepEqual(fs.readdirSync(target), ['publish.xml']);
});
test('macOS target is independent from the project directory', () => {
  assert.equal(addonsPath('darwin', '/Users/test'), '/Users/test/Library/Containers/com.kingsoft.wpsoffice.mac/Data/.kingsoft/wps/jsaddons');
  assert.throws(() => addonsPath('linux', '/tmp'), /仅支持 macOS 和 Windows/);
});


test('Windows developer paths use roaming APPDATA, including relocated and Chinese profiles',()=>{
  assert.equal(addonsPath('win32','C:\\Users\\test',{APPDATA:'D:\\用户资料\\Roaming'}),'D:\\用户资料\\Roaming\\kingsoft\\wps\\jsaddons');
  assert.equal(addonsPath('win32','C:\\Users\\test',{}),'C:\\Users\\test\\AppData\\Roaming\\kingsoft\\wps\\jsaddons');
});

test('developer installer refuses DTD without rewriting registration',async t=>{
  const target=sandbox(t),file=path.join(target,'publish.xml'),xml='<!DOCTYPE jsplugins [<!ENTITY x "unsafe">]><jsplugins/>';
  fs.writeFileSync(file,xml);await assert.rejects(manage('install',target),/DTD/);assert.equal(fs.readFileSync(file,'utf8'),xml);
});
