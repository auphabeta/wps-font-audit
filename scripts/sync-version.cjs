'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname,'..');
const {version} = require('../package.json');
if (!/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version)) throw Error('Invalid plugin version');
const rules = {
  'main.js': [/var FONT_AUDIT_VERSION = '[^']+';/, "var FONT_AUDIT_VERSION = '"+version+"';"],
  'js/font-audit-core.js': [/var VERSION = '[^']+';/, "var VERSION = '"+version+"';"],
  'ribbon.xml': [/(<tab id="FontAuditTab" label=")字体审计(?: v[^"]+)?(")/, '$1字体审计 v'+version+'$2'],
  'ui/panel.html': [/(id="pluginVersion" class="plugin-version">)[^<]*(<\/span>)/, '$1v'+version+'$2']
};
for (const [file,[pattern,replacement]] of Object.entries(rules)) {
  const filename=path.join(root,file), source=fs.readFileSync(filename,'utf8');
  if (!pattern.test(source)) throw Error('Missing version location: '+file);
  const updated=source.replace(pattern,replacement);
  if (updated!==source) fs.writeFileSync(filename,updated);
}
