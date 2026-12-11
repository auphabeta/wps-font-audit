/* WPS 字体审计：跨组件扫描与定位；桌面文字标记备份原格式并读回验证。 */

(function (global) {
  'use strict';

  var VERSION = '0.6.0-beta.1';
  var CHUNK_SIZE = 4096;
  var MAX_WORD_CHUNK = 32768;
  var MAX_EXCEL_CELLS = 20000;
  var WORD_HIGHLIGHT_INDEX = 7; // WdColorIndex.wdYellow

  var state = {
    host: '',
    runs: [],
    scanResult: null,
    highlights: [],
    highlightMode: '',
    selectedFont: '',
    owner: null,
    identity: '',
    fingerprint: ''
  };

  function asPromise(value) {
    return Promise.resolve(value);
  }

  async function g(obj, key) {
    var target = await asPromise(obj);
    if (!target) return null;
    try {
      return await asPromise(target[key]);
    } catch (e) {
      return null;
    }
  }

  async function call(obj, method, args) {
    var target = await asPromise(obj);
    if (!target || typeof target[method] !== 'function') return null;
    try {
      return await asPromise(target[method].apply(target, args || []));
    } catch (e) {
      return null;
    }
  }

  function getApp() {
    var candidates = [];
    candidates.push(global.Application);
    if (global.wps) {
      candidates.push(global.wps);
      if (typeof global.wps.WpsApplication === 'function') {
        try {
          candidates.push(global.wps.WpsApplication());
        } catch (e) {}
      }
    }
    if (global.parent) {
      candidates.push(global.parent.Application);
      if (global.parent.wps) {
        candidates.push(global.parent.wps);
        if (typeof global.parent.wps.WpsApplication === 'function') {
          try {
            candidates.push(global.parent.wps.WpsApplication());
          } catch (e) {}
        }
      }
    }
    for (var i = 0; i < candidates.length; i++) {
      if (candidates[i]) return candidates[i];
    }
    throw new Error('未检测到 WPS 应用对象，请在 WPS 加载项面板中运行。');
  }

  async function detectHost(app) {
    if (await g(app, 'ActiveDocument')) return 'wps';
    if (await g(app, 'ActivePresentation')) return 'wpp';
    if (await g(app, 'ActiveWorkbook')) return 'et';

    // 部分版本属性访问较慢或受权限影响，用方法再做一次轻量探测。
    if (await call(app, 'Range', ['A1'])) return 'et';
    if (await g(app, 'ActivePresentation')) return 'wpp';
    if (await g(app, 'ActiveDocument')) return 'wps';

    throw new Error('未能识别当前 WPS 组件，请先打开文字、表格或演示文件。');
  }

  function normalizeFontName(name) {
    if (name === null || name === undefined) return '';
    var s = String(name).trim();
    if (!s) return '';
    if (s === '9999999' || s === '-9999999') return '';
    if (s === 'wdUndefined' || s === 'undefined' || s === 'NaN') return '';
    if (s === '混合' || s === '(混合)' || s === '（混合）') return '';
    return s;
  }

  function visibleLength(text) {
    if (text === null || text === undefined) return 0;
    return String(text).replace(/[\r\n\u0007\u000b\u000c]/g, '').length;
  }

  function sampleText(text, max) {
    if (text === null || text === undefined) return '';
    var s = String(text)
      .replace(/[\r\n\u0007\u000b\u000c]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    var limit = max || 40;
    return s.length > limit ? s.slice(0, limit) + '…' : s;
  }

  function aggregateRuns(runs) {
    var map = Object.create(null);
    for (var i = 0; i < runs.length; i++) {
      var run = runs[i];
      var name = normalizeFontName(run.font) || '未识别';
      if (!map[name]) {
        map[name] = {
          name: name,
          characters: 0,
          occurrences: 0,
          components: [],
          samples: [],
          locations: []
        };
      }
      var entry = map[name];
      entry.characters += run.count || 0;
      entry.occurrences += 1;

      if (run.sample && entry.samples.length < 6) {
        entry.samples.push(run.sample);
      }
      if (entry.locations.length < 2000) {
        var loc = {
          component: run.component,
          sample: run.sample || ''
        };
        if (run.start !== undefined) {
          loc.start = run.start;
          loc.end = run.end;
        }
        if (run.sheet) loc.sheet = run.sheet;
        if (run.address) loc.address = run.address;
        if (run.slideIndex) loc.slideIndex = run.slideIndex;
        if (run.shapeIndex) loc.shapeIndex = run.shapeIndex;
        entry.locations.push(loc);
      }
      if (run.component && entry.components.indexOf(run.component) < 0) {
        entry.components.push(run.component);
      }
    }

    var fonts = [];
    for (var key in map) {
      if (Object.prototype.hasOwnProperty.call(map, key)) fonts.push(map[key]);
    }
    fonts.sort(function (a, b) {
      return b.characters - a.characters || a.name.localeCompare(b.name);
    });

    var totalCharacters = 0;
    for (var j = 0; j < fonts.length; j++) totalCharacters += fonts[j].characters;

    return {
      fonts: fonts,
      totalCharacters: totalCharacters,
      totalLocations: runs.length,
      generatedAt: new Date().toLocaleString('zh-CN')
    };
  }

  function mergeWordRuns(runs) {
    var merged = [];
    for (var i = 0; i < runs.length; i++) {
      var run = runs[i];
      var last = merged.length ? merged[merged.length - 1] : null;
      if (last && last.font === run.font && last.end === run.start) {
        last.end = run.end;
        last.count += run.count;
        if (!last.sample && run.sample) last.sample = run.sample;
      } else {
        merged.push({
          component: 'wps',
          font: run.font,
          start: run.start,
          end: run.end,
          count: run.count,
          sample: run.sample
        });
      }
    }
    return merged;
  }

  async function readFontNameSmart(fontObj, fallbackCell) {
    var candidates = ['Name', 'NameAscii', 'NameFarEast', 'NameOther'];
    for (var i = 0; i < candidates.length; i++) {
      var value = await g(fontObj, candidates[i]);
      var name = normalizeFontName(value);
      if (name) return name;
    }

    // 表格模块的部分版本未在 Font 文档暴露 Name，尝试从带格式 HTML 中解析 font-family。
    if (fallbackCell && typeof fallbackCell.GetHtmlData === 'function') {
      var html = await call(fallbackCell, 'GetHtmlData', []);
      var htmlText = '';
      if (typeof html === 'string') htmlText = html;
      else if (html && typeof html === 'object') htmlText = html.HTML || '';
      var parsed = parseFontFamily(htmlText);
      if (parsed) return parsed;
    }
    return '';
  }

  function parseFontFamily(html) {
    if (!html) return '';
    var match = html.match(/font-family\s*:\s*([^;\"'}]+)/i);
    if (!match || !match[1]) return '';
    return normalizeFontName(match[1].replace(/["']/g, '').split(',')[0]);
  }

  async function splitWordRange(doc, start, end, app, progress, onWork, snapshot) {
    if (onWork) await onWork(start, end);
    if (end <= start) return [];

    var range = await call(doc, 'Range', [start, end]);
    if (!range) return [];
    var fontObj = await g(range, 'Font');
    var name = normalizeFontName(await g(fontObj, 'Name'));
    var text, count;

    if (progress) {
      progress({
        phase: 'split',
        start: start,
        end: end,
        scanned: 0
      });
    }

    var undefinedValue = null;
    try {
      undefinedValue =
        app && app.Enum && app.Enum.WdConstants
          ? app.Enum.WdConstants.wdUndefined
          : null;
    } catch (e) {
      undefinedValue = null;
    }

    var isMixed =
      !name ||
      name === String(undefinedValue) ||
      name === 'wdUndefined' ||
      name === '混合' ||
      name === '(混合)' || name === '9999999' || name === '-9999999';

    // 混合范围只读取字体；无需跨进程重复获取中间节点的正文。
    if (!isMixed || end - start <= 1) {
      if (snapshot) {
        count = snapshot.prefix[end-snapshot.origin] - snapshot.prefix[start-snapshot.origin];
        text = snapshot.text.slice(start-snapshot.origin, Math.min(end-snapshot.origin,start-snapshot.origin+160));
      } else {
        text = await g(range, 'Text');
        count = visibleLength(text);
      }
    }
    if (!isMixed && count > 0) {
      return [
        {
          component: 'wps',
          font: name,
          start: start,
          end: end,
          count: count,
          sample: sampleText(text)
        }
      ];
    }

    if (!isMixed && count === 0) return [];
    if (end - start <= 1) {
      if (count <= 0) return [];
      return [
        {
          component: 'wps',
          font: name || '未识别',
          start: start,
          end: end,
          count: count,
          sample: sampleText(text)
        }
      ];
    }

    var mid = Math.floor((start + end) / 2);
    var left = await splitWordRange(doc, start, mid, app, progress, onWork, snapshot);
    var right = await splitWordRange(doc, mid, end, app, progress, onWork, snapshot);
    return left.concat(right);
  }

  async function scanWord(app, progress) {
    var doc = await g(app, 'ActiveDocument');
    if (!doc) throw new Error('未找到活动 WPS 文字文档。');

    var content = await g(doc, 'Content');
    if (!content) content = await call(doc, 'GetDocumentRange', []);
    if (!content) throw new Error('无法读取当前文档正文范围。');

    var start = Number(await g(content, 'Start'));
    var end = Number(await g(content, 'End'));
    if (!isFinite(start) || !isFinite(end)) {
      start = 0;
      var contentText = await g(content, 'Text');
      end = contentText ? String(contentText).length : 0;
    }

    // 只有字符位置与完整正文长度严格一致时才复用文本快照；否则走原生读取路径。
    var fullText = String(await g(content, 'Text') || ''), snapshot = null;
    if (fullText.length === end-start) {
      var prefix = new Uint32Array(fullText.length+1);
      for (var n=0; n<fullText.length; n++) {
        var code=fullText.charCodeAt(n);
        prefix[n+1]=prefix[n]+(code!==13 && code!==10 && code!==7 && code!==11 && code!==12 ? 1 : 0);
      }
      snapshot={text:fullText,origin:start,prefix:prefix};
    }
    var runs = [], chunkSize = CHUNK_SIZE, frontier=0, lastPaint=0, lastYield=0;
    async function checkpoint(nodeStart) {
      var now=Date.now();
      frontier=Math.max(frontier,nodeStart-start);
      if (now-lastPaint>=100) {
        if (progress) progress({phase:'chunk',scanned:frontier,total:end-start});
        lastPaint=now;
      }
      if (now-lastYield>=32) {
        await new Promise(function (resolve) {setTimeout(resolve,0);});
        lastYield=Date.now();
      }
    }
    for (var p=start; p<end;) {
      var chunkEnd=Math.min(end,p+chunkSize);
      var part=await splitWordRange(doc,p,chunkEnd,app,null,checkpoint,snapshot);
      for (var r=0;r<part.length;r++) runs.push(part[r]);
      frontier=chunkEnd-start;
      if (progress) progress({phase:'chunk',start:p,end:chunkEnd,scanned:frontier,total:end-start});
      // 字体统一时扩大读取范围；高度混排时限制块大小，避免大块递归久占界面。
      chunkSize=part.length<=2 ? Math.min(MAX_WORD_CHUNK,chunkSize*2) : part.length>64 ? Math.max(512,Math.floor(chunkSize/2)) : chunkSize;
      p=chunkEnd;
      await checkpoint(p);
    }
    var merged=mergeWordRuns(runs);
    for (var i=0;i<merged.length;i++) {
      if (snapshot) merged[i].sample=sampleText(fullText.slice(merged[i].start-start,merged[i].end-start));
      else {
        var whole=await call(doc,'Range',[merged[i].start,merged[i].end]);
        merged[i].sample=sampleText(await g(whole,'Text'));
      }
    }
    return merged;
  }

  function columnLetter(index) {
    var n = Number(index) || 1;
    var s = '';
    while (n > 0) {
      var rem = (n - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  async function getSheetList(sheets) {
    var list = [];
    if (!sheets) return list;

    var count = Number(await g(sheets, 'Count'));
    if (!isFinite(count) || count <= 0) count = 0;

    if (count > 0) {
      for (var i = 1; i <= count; i++) {
        var sheet = await call(sheets, 'Item', [i]);
        if (sheet) list.push({ key: i, sheet: sheet });
      }
      return list;
    }

    // 兼容未暴露 Count 的版本，按顺序探测，设置上限避免死循环。
    for (var j = 1; j <= 50; j++) {
      var s = await call(sheets, 'Item', [j]);
      if (!s) break;
      list.push({ key: j, sheet: s });
    }
    return list;
  }

  async function getCellAddress(cell, sheetName, row, col) {
    var address = await call(cell, 'Address', [false, false]);
    if (typeof address !== 'string' || !address) address = await g(cell, 'Address');
    if (typeof address !== 'string' || !address) address = columnLetter(col) + row;
    if (sheetName && address.indexOf('!') < 0) address = sheetName + '!' + address;
    return address;
  }

  async function scanExcel(app, progress) {
    var wb = await g(app, 'ActiveWorkbook');
    if (!wb) throw new Error('未找到活动 WPS 表格工作簿。');
    var sheets = await g(wb, 'Sheets');
    var sheetList = await getSheetList(sheets);
    if (!sheetList.length) throw new Error('当前工作簿没有可扫描的工作表。');

    var runs = [];
    var scannedCells = 0;
    for (var s = 0; s < sheetList.length; s++) {
      var sheet = sheetList[s].sheet;
      var visible = await g(sheet, 'Visible');
      if (visible === false || visible === 0 || visible === 2) continue;

      var sheetName = normalizeFontName(await g(sheet, 'Name')) || 'Sheet' + sheetList[s].key;
      var used = await g(sheet, 'UsedRange');
      if (!used) continue;

      var r1 = Number(await g(used, 'Row'));
      var r2 = Number(await g(used, 'RowEnd'));
      var c1 = Number(await g(used, 'Column'));
      var c2 = Number(await g(used, 'ColumnEnd'));
      if (!r2) r2 = r1 + Number(await g(await g(used, 'Rows'), 'Count')) - 1;
      if (!c2) c2 = c1 + Number(await g(await g(used, 'Columns'), 'Count')) - 1;
      if (!isFinite(r1) || !isFinite(r2) || !isFinite(c1) || !isFinite(c2)) continue;
      if (c2 < c1 || r2 < r1) continue;

      var colCount = c2 - c1 + 1;
      var cells = await g(used, 'Cells');
      if (!cells) continue;

      for (var r = r1; r <= r2; r++) {
        for (var c = c1; c <= c2; c++) {
          if (scannedCells >= MAX_EXCEL_CELLS) break;
          var idx = (r - r1) * colCount + (c - c1) + 1;
          var cell = await call(cells, 'Item', [idx]);
          if (!cell) continue;

          scannedCells++;
          var text = await g(cell, 'Text');
          if (!text || !visibleLength(text)) text = await g(cell, 'Value');
          var count = visibleLength(text);
          if (!count) continue;

          var fontObj = await g(cell, 'Font');
          var name = await readFontNameSmart(fontObj, cell);
          var address = await getCellAddress(cell, sheetName, r, c);

          runs.push({
            component: 'et',
            font: name || '未识别',
            count: count,
            sample: sampleText(text),
            sheet: sheetName,
            address: address,
            kind: 'cell'
          });
        }
      }

      if (progress) {
        progress({
          phase: 'sheet',
          sheet: sheetName,
          scanned: scannedCells,
          limit: MAX_EXCEL_CELLS
        });
      }
      if (scannedCells >= MAX_EXCEL_CELLS) break;
    }

    if (scannedCells >= MAX_EXCEL_CELLS && progress) {
      progress({ phase: 'limit', scanned: scannedCells, limit: MAX_EXCEL_CELLS });
    }
    return runs;
  }

  async function getCollectionCount(collection) {
    var count = Number(await g(collection, 'Count'));
    if (isFinite(count) && count > 0) return count;
    return 0;
  }

  async function readTextRangeFontName(textRange) {
    var fontObj = await g(textRange, 'Font');
    var name = await readFontNameSmart(fontObj, null);
    if (name) return name;

    var parent = await g(textRange, 'Parent');
    if (parent) {
      var font2 = await g(parent, 'Font2');
      if (font2) name = await readFontNameSmart(font2, null);
    }
    return name;
  }

  async function scanPpt(app, progress) {
    var pres = await g(app, 'ActivePresentation');
    if (!pres) throw new Error('未找到活动 WPS 演示文稿。');
    var slides = await g(pres, 'Slides');
    var slideCount = await getCollectionCount(slides);
    if (!slideCount) throw new Error('当前演示文稿没有可扫描的幻灯片。');

    var runs = [];
    for (var i = 1; i <= slideCount; i++) {
      var slide = await call(slides, 'Item', [i]);
      if (!slide) continue;
      var shapes = await g(slide, 'Shapes');
      var shapeCount = await getCollectionCount(shapes);
      for (var j = 1; j <= shapeCount; j++) {
        var shape = await call(shapes, 'Item', [j]);
        if (!shape) continue;

        var hasText = await g(shape, 'HasTextFrame');
        if (hasText === false) continue;

        var textFrame = await g(shape, 'TextFrame');
        if (!textFrame) textFrame = await g(shape, 'TextFrame2');
        var textRange = await g(textFrame, 'TextRange');
        if (!textRange) continue;

        var text = await g(textRange, 'Text');
        var count = visibleLength(text);
        if (!count) continue;

        var name = await readTextRangeFontName(textRange);
        if (!name) {
          var tf2 = await g(shape, 'TextFrame2');
          var tr2 = await g(tf2, 'TextRange');
          name = await readTextRangeFontName(tr2);
        }

        runs.push({
          component: 'wpp',
          font: name || '未识别',
          count: count,
          sample: sampleText(text),
          slideIndex: i,
          shapeIndex: j,
          kind: 'shape'
        });
      }
      if (progress) {
        progress({ phase: 'slide', slide: i, totalSlides: slideCount });
      }
    }
    return runs;
  }

  var RECOVERY_KEY = 'font-audit-recovery-v2';

  async function documentInfo(app, host) {
    var doc = await g(app, host === 'wps' ? 'ActiveDocument' : host === 'et' ? 'ActiveWorkbook' : 'ActivePresentation');
    if (!doc) throw new Error('请先打开文件。');
    var name = String(await g(doc, 'Name') || '未命名文件');
    var identity = host + ':' + String(await g(doc, 'FullName') || name);
    var text = host === 'wps' ? String(await g(await g(doc, 'Content'), 'Text') || '') : '';
    var hash = 2166136261;
    for (var i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
    return { doc: doc, name: name, identity: identity, fingerprint: text.length + ':' + (hash >>> 0) };
  }

  async function assertCurrent() {
    if (!state.scanResult) throw new Error('请先扫描当前文件。');
    var app = getApp();
    var host = await detectHost(app);
    var info = await documentInfo(app, host);
    if (info.identity !== state.identity || info.fingerprint !== state.fingerprint) {
      throw new Error('文件已切换或正文已编辑。请回到原文件清除标记，再重新扫描。');
    }
    return app;
  }

  function readRecoveries() {
    try {
      var saved = JSON.parse(global.localStorage.getItem(RECOVERY_KEY) || 'null');
      return !saved ? [] : Array.isArray(saved.records) ? saved.records : [saved];
    } catch (e) { throw new Error('无法读取标记恢复记录，请检查加载项存储权限。'); }
  }

  function readRecovery(identity) {
    return readRecoveries().find(function (record) { return record.identity === identity; });
  }

  function saveRecovery() {
    // 按文档保留恢复记录，更新当前文档时不能覆盖其他文件的备份。
    var records = readRecoveries().filter(function (record) { return record.identity !== state.identity; });
    if (state.highlights.length) records.push({
      identity: state.identity, fingerprint: state.fingerprint, highlights: state.highlights
    });
    if (!records.length) global.localStorage.removeItem(RECOVERY_KEY);
    else global.localStorage.setItem(RECOVERY_KEY, JSON.stringify({records: records}));
  }

  async function recover(app, host) {
    var info = await documentInfo(app, host);
    var pending = readRecovery(info.identity);
    if (!pending || !pending.highlights || !pending.highlights.length) return;
    if (pending.identity !== info.identity || pending.fingerprint !== info.fingerprint) {
      throw new Error('有未恢复的标记。请打开原文件且保持正文未编辑，再点击“清除标记”。');
    }
    state.owner = info.doc;
    state.identity = info.identity;
    state.fingerprint = info.fingerprint;
    state.highlights = pending.highlights;
    await clearHighlight();
  }

  async function scan(options) {
    var opts = options || {};
    var app = getApp();
    var host = await detectHost(app);
    var current = await documentInfo(app, host);
    // 切换文件或编辑正文后，旧位置只保留在恢复日志中，不阻塞只读扫描。
    if (state.highlights.length && (state.identity !== current.identity || state.fingerprint !== current.fingerprint)) {
      state.highlights = [];
    }
    var recoveryWarning = '';
    try {
      if (state.highlights.length) await clearHighlight();
      await recover(app, host);
    } catch (e) {
      recoveryWarning = '扫描可继续；当前文件仍有待恢复标记。' + e.message;
      state.highlights = [];
    }
    state.scanResult = null;
    state.runs = [];
    var info = await documentInfo(app, host);
    var progress = typeof opts.onProgress === 'function' ? opts.onProgress : null;
    var warnings = recoveryWarning ? [recoveryWarning] : [];
    function report(p) {
      if (opts.shouldCancel && opts.shouldCancel()) {var cancelled=new Error('扫描已取消');cancelled.code='CANCELLED';throw cancelled;}
      if (p.phase === 'limit') warnings.push('工作表扫描达到 20000 个单元格上限，结果不完整。');
      if (progress) progress(p);
    }
    var runs = host === 'wps' ? await scanWord(app, report) : host === 'et' ? await scanExcel(app, report) : await scanPpt(app, report);
    var after = await documentInfo(app, host);
    if (after.identity !== info.identity || after.fingerprint !== info.fingerprint) throw new Error('扫描期间文档发生变化，请重新扫描。');
    state.host = host;
    state.owner = info.doc;
    state.identity = info.identity;
    state.fingerprint = info.fingerprint;
    state.runs = runs;
    state.scanResult = aggregateRuns(runs);
    state.selectedFont = '';
    state.highlightMode = '';
    return Object.assign({ host: host, documentName: info.name, warnings: warnings }, state.scanResult);
  }

  async function getSheetByName(wb, sheetName) {
    var list = await getSheetList(await g(wb, 'Sheets'));
    for (var i = 0; i < list.length; i++) if (String(await g(list[i].sheet, 'Name')) === sheetName) return list[i].sheet;
    return null;
  }

  async function getExcelCell(sheet, address) {
    return call(sheet, 'Range', [address.split('!').pop()]);
  }

  async function checkedWrite(doc, start, end, value) {
    var range = await call(doc, 'Range', [start, end]);
    if (!range) return false;
    try { range.HighlightColorIndex = value; } catch (e) { return false; }
    // 重新获取原生区域，避免把 JS 对象上的普通属性误当作宿主已生效。
    var fresh = await call(doc, 'Range', [start, end]);
    return fresh && Number(await g(fresh, 'HighlightColorIndex')) === value;
  }

  async function backupRange(doc, start, end, result) {
    var range = await call(doc, 'Range', [start, end]);
    var old = await g(range, 'HighlightColorIndex');
    if (old === null || old === undefined || !isFinite(Number(old))) throw new Error('当前 WPS 不支持读取高亮颜色，未修改文档。');
    old = Number(old);
    if (old >= 0 && old <= 16) {
      result.push({start: start, end: end, oldIndex: old});
    } else if (end - start > 1) {
      var mid = Math.floor((start + end) / 2);
      await backupRange(doc, start, mid, result);
      await backupRange(doc, mid, end, result);
    } else throw new Error('无法备份原高亮色，未修改文档。');
  }

  async function highlightFont(fontName, options, custom) {
    var colorIndex = options && options.colorIndex !== undefined ? options.colorIndex : WORD_HIGHLIGHT_INDEX;
    if (typeof colorIndex !== 'number' || !Number.isInteger(colorIndex) || colorIndex < 1 || colorIndex > 16) {
      throw new Error('请选择 WPS 支持的标记颜色。');
    }
    if(custom){await clearHighlight();var current=await documentInfo(getApp(),'wps');if(current.identity!==custom.info.identity||current.fingerprint!==custom.info.fingerprint)throw Error('文档已变化，请重新扫描');if(state.identity!==current.identity||state.fingerprint!==current.fingerprint){state.scanResult=null;state.runs=[];}state.owner=current.doc;state.identity=current.identity;state.fingerprint=current.fingerprint;state.host='wps';}else await assertCurrent();
    if (state.host !== 'wps') throw new Error('本版本仅对 WPS 文字提供经过验证的标记。表格和演示可使用定位。');
    if (!state.highlights.length) await clearHighlight();
    var targets = custom?custom.ranges:state.runs.filter(function (run) { return (normalizeFontName(run.font) || '未识别') === fontName; });
    if (!targets.length) throw new Error('没有匹配位置，请重新扫描。');
    // 本次写入单独备份，用于失败回滚；恢复日志只保存每个位置最初的颜色。
    var previous = state.highlights.slice();
    var backup = [], additions = [];
    for (var i = 0; i < targets.length; i++) {
      var target = targets[i];
      await backupRange(state.owner, target.start, target.end, backup);
      var gaps = [{start: target.start, end: target.end}];
      previous.forEach(function (saved) {
        var next = [];
        gaps.forEach(function (gap) {
          if (saved.end <= gap.start || saved.start >= gap.end) next.push(gap);
          else {
            if (gap.start < saved.start) next.push({start: gap.start, end: saved.start});
            if (saved.end < gap.end) next.push({start: saved.end, end: gap.end});
          }
        });
        gaps = next;
      });
      for (var gIndex = 0; gIndex < gaps.length; gIndex++) {
        await backupRange(state.owner, gaps[gIndex].start, gaps[gIndex].end, additions);
      }
    }
    state.highlights = previous.concat(additions);
    try { saveRecovery(); } catch (e) { state.highlights = previous; throw new Error('无法保存恢复记录，未修改文档。'); }
    var applied = 0;
    try {
      for (var j = 0; j < backup.length; j++) {
        var item = backup[j];
        if (!await checkedWrite(state.owner, item.start, item.end, colorIndex)) throw new Error('宿主未确认高亮生效');
        applied++;
        if (j % 40 === 0) await new Promise(function (resolve) { setTimeout(resolve, 0); });
      }
    } catch (e) {
      var restored = true;
      for (var k = backup.length - 1; k >= 0; k--) {
        var original = backup[k];
        if (!await checkedWrite(state.owner, original.start, original.end, original.oldIndex)) restored = false;
      }
      if (restored) {
        state.highlights = previous;
        saveRecovery();
        throw new Error('标记未通过读回验证，本次修改已恢复，其他字体的标记已保留。');
      }
      throw new Error('标记未通过读回验证，部分位置未恢复。恢复记录已保留，请点击“清除标记”重试。');
    }
    await call(state.owner, 'Activate', []);
    await call(getApp(), 'ScreenRefresh', []);
    state.selectedFont = fontName;
    state.highlightMode = '可恢复的文档高亮';
    return {applied: targets.length, segments: applied, colorIndex: colorIndex, mode: state.highlightMode};
  }

  async function clearHighlight(options) {
    if (!state.highlights.length) {
      var app = getApp();
      var info = await documentInfo(app, await detectHost(app));
      var pending = readRecovery(info.identity);
      if (pending && pending.highlights && pending.highlights.length) {
        await recover(app, await detectHost(app));
        return {cleared: pending.highlights.length};
      }
      return {cleared: 0};
    }
    // 使用扫描时的文档对象，避免恢复到另一个活动文档。
    var text = String(await g(await g(state.owner, 'Content'), 'Text') || '');
    var hash = 2166136261;
    for (var c = 0; c < text.length; c++) hash = Math.imul(hash ^ text.charCodeAt(c), 16777619);
    if (text.length + ':' + (hash >>> 0) !== state.fingerprint) throw new Error('原正文已编辑，不能安全恢复旧位置。请撤销正文编辑后再清除标记。');
    var remaining = [], cleared = 0;
    for (var i = state.highlights.length - 1; i >= 0; i--) {
      var item = state.highlights[i];
      if (await checkedWrite(state.owner, item.start, item.end, item.oldIndex)) cleared++;
      else remaining.unshift(item);
      if (options && options.onWork) await options.onWork(state.highlights.length-i,state.highlights.length);
    }
    state.highlights = remaining;
    saveRecovery();
    if (remaining.length) throw new Error('仍有 ' + remaining.length + ' 处未恢复。恢复记录已保留，请重试清除。');
    await call(getApp(), 'ScreenRefresh', []);
    state.selectedFont = '';
    state.highlightMode = '';
    return {cleared: cleared};
  }

  async function locate(location) {
    var app = await assertCurrent();
    if (!location) throw new Error('没有可定位的位置。');
    var target;
    if (location.component === 'wps') {
      target = await call(state.owner, 'Range', [location.start, location.end]);
    } else if (location.component === 'et') {
      var sheet = await getSheetByName(state.owner, location.sheet);
      if (sheet && typeof sheet.Activate === 'function') await asPromise(sheet.Activate());
      target = sheet && await getExcelCell(sheet, location.address);
    } else {
      var slide = await call(await g(state.owner, 'Slides'), 'Item', [location.slideIndex]);
      var view = await g(await g(app, 'ActiveWindow'), 'View');
      if (view && typeof view.GotoSlide === 'function') await asPromise(view.GotoSlide(location.slideIndex));
      target = await call(await g(slide, 'Shapes'), 'Item', [location.shapeIndex]);
    }
    if (!target || typeof target.Select !== 'function') throw new Error('当前 WPS 未提供定位接口。');
    await asPromise(target.Select());
    if (location.component === 'wps') {
      var selection = await g(app, 'Selection');
      var selected = await g(selection, 'Range');
      if (!selected) selected = await g(await g(await g(state.owner, 'ActiveWindow'), 'Selection'), 'Range');
      if (!selected || Number(await g(selected, 'Start')) !== location.start || Number(await g(selected, 'End')) !== location.end) {
        throw new Error('未确认文档选区变化，请重新定位。');
      }
    }
    await call(state.owner, 'Activate', []);
    await call(app, 'ScreenRefresh', []);
    return true;
  }

  var FONT_REPLACEMENT_KEY = 'font-audit-font-replacement-v1';
  var FONT_NAME_PROPERTIES = ['Name', 'NameAscii', 'NameFarEast', 'NameOther', 'NameBi'];

  function readReplacements() {
    try { return JSON.parse(global.localStorage.getItem(FONT_REPLACEMENT_KEY) || '[]'); }
    catch (e) { throw new Error('无法读取字体替换备份。'); }
  }

  function writeReplacement(identity, record) {
    var records = readReplacements().filter(function (item) { return item.identity !== identity; });
    if (record) records.push(record);
    if (records.length) global.localStorage.setItem(FONT_REPLACEMENT_KEY, JSON.stringify(records));
    else global.localStorage.removeItem(FONT_REPLACEMENT_KEY);
  }

  function validFontValue(value) {
    return typeof value === 'string' && value.trim() && !/^(?:-?9999999|wdUndefined|混合|\(混合\))$/.test(value);
  }

  async function readFontNames(doc, start, end) {
    var range = await call(doc, 'Range', [start, end]);
    var font = await g(range, 'Font'), names = {};
    for (var i = 0; i < FONT_NAME_PROPERTIES.length; i++) {
      var key = FONT_NAME_PROPERTIES[i], value = await g(font, key);
      if (value !== undefined && value !== null) names[key] = value;
    }
    return names;
  }

  async function backupFonts(doc, start, end, items, onWork) {
    if (onWork) await onWork();
    var range = await call(doc, 'Range', [start, end]);
    if (!visibleLength(await g(range, 'Text'))) return;
    var names = await readFontNames(doc, start, end);
    var mixed = Object.keys(names).some(function (key) { return !validFontValue(names[key]); });
    if (mixed && end - start > 1) {
      var mid = Math.floor((start + end) / 2);
      await backupFonts(doc, start, mid, items, onWork);
      await backupFonts(doc, mid, end, items, onWork);
      return;
    }
    if (!validFontValue(names.Name) || mixed) throw new Error('无法完整备份字体名称，未替换。');
    items.push({start: start, end: end, names: names});
  }

  async function writeFontNames(doc, item, names) {
    try {
      var font = await g(await call(doc, 'Range', [item.start, item.end]), 'Font');
      // Name 可能连带更新中西文字体，随后分别写回各文种以保留原始设置。
      for (var i = 0; i < FONT_NAME_PROPERTIES.length; i++) {
        var key = FONT_NAME_PROPERTIES[i];
        if (Object.prototype.hasOwnProperty.call(names, key)) font[key] = names[key];
      }
      var fresh = await readFontNames(doc, item.start, item.end);
      return Object.keys(names).every(function (key) { return fresh[key] === names[key]; });
    } catch (e) { return false; }
  }

  async function replacementInfo() {
    var app = getApp(), host = await detectHost(app);
    if (host !== 'wps') throw new Error('字体替换目前支持 WPS 文字正文。');
    var info = await documentInfo(app, host);
    return {app: app, info: info};
  }

  function replacementProgress(options) {
    var started = Date.now(), lastPaint = 0, lastYield = 0;
    var ranges = {prepare:[0,2],validate:[2,25],clear:[25,30],backup:[30,50],persist:[50,52],replace:[52,98],finish:[98,99],complete:[100,100],rollback:[0,100]};
    return async function (phase, completed, total, force) {
      var now = Date.now(), bounds = ranges[phase];
      var ratio = total > 0 ? Math.min(1, completed / total) : 0;
      if (force || now - lastPaint >= 80) {
        if (options && typeof options.onProgress === 'function') {
          try { options.onProgress({phase:phase, completed:completed, total:total,
            percent:Math.floor(bounds[0]+(bounds[1]-bounds[0])*ratio), elapsedMs:now-started}); } catch (e) {}
        }
        lastPaint = now;
      }
      // 原生调用和 await 微任务本身不会让浏览器绘制，必须定期切回事件循环。
      if (force || now - lastYield >= 32) {
        await new Promise(function (resolve) { setTimeout(resolve, 0); });
        lastYield = Date.now();
      }
    };
  }

  async function replaceFont(sourceName, targetName, options) {
    var progress = replacementProgress(options);
    await progress('prepare', 0, 1, true);
    if (typeof targetName !== 'string' || !targetName.trim() || targetName.trim().length > 128 || /[\x00-\x1f]/.test(targetName)) {
      throw new Error('请输入有效的目标字体名称。');
    }
    targetName = targetName.trim();
    if (sourceName === targetName) throw new Error('目标字体与原字体相同。');
    await assertCurrent();
    var context = await replacementInfo(), info = context.info;
    var targets = state.runs.filter(function (run) { return normalizeFontName(run.font) === sourceName; });
    if (!targets.length) throw new Error('没有匹配字体，请重新扫描。');
    // 扫描结果会合并相邻片段，但 WPS 对合并后的范围可能返回“混合”。
    // 只复核本次匹配范围的可见文字，不能把大范围的混合值当作字体已改变。
    var matchedCount = targets.length;
    var checkedTargets = [];
    for (var i = 0; i < targets.length; i++) {
      await progress('validate', i, targets.length, i === 0);
      var parts = await splitWordRange(info.doc, targets[i].start, targets[i].end, context.app, null, function () {return progress('validate', i, targets.length);});
      var count = parts.reduce(function (sum, part) { return sum + part.count; }, 0);
      if (count !== targets[i].count || parts.some(function (part) { return normalizeFontName(part.font) !== sourceName; })) {
        throw new Error('匹配文字的字体已被修改，未执行替换。请重新扫描；无需先保存文档。');
      }
      checkedTargets = checkedTargets.concat(parts);
    }
    await progress('validate', targets.length, targets.length, true);
    targets = checkedTargets;
    await progress('clear', 0, 1, true);
    await clearHighlight({onWork:function (done,total) {return progress('clear',done,total);}});
    await progress('clear', 1, 1, true);
    var items = [];
    for (var j = 0; j < targets.length; j++) {
      await backupFonts(info.doc, targets[j].start, targets[j].end, items, function () {return progress('backup',j,targets.length);});
      await progress('backup', j+1, targets.length, j+1 === targets.length);
    }
    var record = {identity: info.identity, fingerprint: info.fingerprint, source: sourceName, target: targetName, items: items};
    var previous = readReplacements().find(function (item) { return item.identity === info.identity; });
    await progress('persist', 0, 1, true);
    try { writeReplacement(info.identity, record); }
    catch (e) { throw new Error('无法保存字体替换备份，未替换。'); }
    await progress('replace', 0, items.length, true);
    var failed = false;
    for (var k = 0; k < items.length; k++) {
      var desired = {};
      Object.keys(items[k].names).forEach(function (key) { desired[key] = targetName; });
      if (!await writeFontNames(info.doc, items[k], desired)) { failed = true; break; }
      await progress('replace', k+1, items.length, k+1 === items.length);
    }
    if (failed) {
      state.scanResult = null;
      state.runs = [];
      var restored = true;
      await progress('rollback',0,items.length,true);
      for (var r = items.length - 1; r >= 0; r--) {
        if (!await writeFontNames(info.doc, items[r], items[r].names)) restored = false;
        await progress('rollback',items.length-r,items.length,r === 0);
      }
      if (restored) writeReplacement(info.identity, previous);
      throw new Error(restored ? '字体替换未通过读回验证，已恢复原字体。请重新扫描。' : '部分字体未恢复，备份已保留，请点击“撤销上次替换”重试。');
    }
    await progress('finish',0,1,true);
    await call(context.app, 'ScreenRefresh', []);
    // 字体名写入已逐段读回验证，文字与位置不变，无需再扫描整个文档。
    state.runs = mergeWordRuns(state.runs.map(function (run) {
      return Object.assign({}, run, normalizeFontName(run.font) === sourceName ? {font: targetName} : {});
    }));
    state.scanResult = aggregateRuns(state.runs);
    state.selectedFont = '';
    var result = Object.assign({host: state.host, documentName: info.name, warnings: []}, state.scanResult);
    await progress('complete',1,1,true);
    return {replaced: matchedCount, source: sourceName, target: targetName, result: result};
  }

  async function undoFontReplacement() {
    var context = await replacementInfo(), info = context.info;
    var record = readReplacements().find(function (item) { return item.identity === info.identity; });
    if (!record) throw new Error('当前文件没有可撤销的字体替换。');
    if (record.fingerprint !== info.fingerprint) throw new Error('正文已编辑，不能按旧位置撤销。请先撤销正文编辑。');
    // 允许完整目标字体、已经恢复的字体和失败后的部分写入；阻止覆盖用户后来设置的第三种字体。
    for (var i = 0; i < record.items.length; i++) {
      var item = record.items[i], names = await readFontNames(info.doc, item.start, item.end);
      if (!Object.keys(item.names).every(function (key) { return names[key] === record.target || names[key] === item.names[key]; })) {
        throw new Error('替换后字体已被手动修改，无法安全撤销。');
      }
    }
    await clearHighlight();
    var remaining = [];
    for (var j = record.items.length - 1; j >= 0; j--) {
      var entry = record.items[j];
      if (!await writeFontNames(info.doc, entry, entry.names)) remaining.unshift(entry);
    }
    state.scanResult = null;
    state.runs = [];
    if (remaining.length) {
      record.items = remaining; writeReplacement(info.identity, record);
      throw new Error('仍有 ' + remaining.length + ' 处字体未恢复，备份已保留，可重试撤销。');
    }
    writeReplacement(info.identity, null);
    await call(context.app, 'ScreenRefresh', []);
    return {restored: record.items.length};
  }

  function getState() {
    return {version: VERSION, host: state.host, selectedFont: state.selectedFont,
      highlightMode: state.highlightMode, activeHighlights: state.highlights.length};
  }

  async function getActiveDocumentMeta() {
    try {
      var app = getApp();
      var host = await detectHost(app);
      var doc = await g(app, host === 'wps' ? 'ActiveDocument' : host === 'et' ? 'ActiveWorkbook' : 'ActivePresentation');
      if (!doc) return null;
      var name = String(await g(doc, 'Name') || '未命名文件');
      var identity = host + ':' + String(await g(doc, 'FullName') || name);
      return { host: host, name: name, identity: identity };
    } catch (e) {
      return null;
    }
  }

  function clearSession() {
    state.scanResult = null;
    state.runs = [];
    state.selectedFont = '';
    state.highlightMode = '';
    state.highlights = [];
    state.owner = null;
    state.identity = '';
    state.fingerprint = '';
    auditOwner = null;
    auditRanges = {};
  }

  global.FontAudit = {VERSION: VERSION, scan: scan, highlightFont: highlightFont,
    clearHighlight: clearHighlight, replaceFont: replaceFont, undoFontReplacement: undoFontReplacement, locate: locate, getState: getState,
    getActiveDocumentMeta: getActiveDocumentMeta, clearSession: clearSession};

  // 格式审计仅只读；结果记录缺失接口，绝不把读取失败当作合格。
  var auditOwner = null;
  var auditRanges = {};
  var ATTR_REPLACEMENT_KEY = 'font-audit-attr-replacement-v1';
  var attrReplaceProps = {size:'Size', color:'Color', hidden:'Hidden'};
  var auditFields = {
    highlight:['文字高亮',['HighlightColorIndex']],size:['字号',['Size']], color:['文字颜色',['Color']], emphasis:['粗体 / 斜体 / 下划线',['Bold','Italic','Underline']], spacing:['字符间距',['Spacing']], hidden:['隐藏文字',['Hidden']],
    alignment:['对齐方式',['Alignment']], lineSpacing:['行距',['LineSpacingRule','LineSpacing']], paragraphSpacing:['段前 / 段后',['SpaceBefore','SpaceAfter']], indent:['缩进',['FirstLineIndent','LeftIndent','RightIndent']],
    paper:['纸张尺寸与方向',['PageWidth','PageHeight','Orientation']], margins:['页边距',['TopMargin','BottomMargin','LeftMargin','RightMargin']], sections:['分节设置',['SectionStart']]
  };
  var fieldLabels = {Value:'值',text:'内容',detail:'对象信息',linked:'链接前节',PAGE:'PAGE 页码字段数',RestartNumberingAtSection:'每节重新编号',StartingNumber:'起始编号',Size:'字号（磅）',Color:'颜色值',Bold:'粗体',Italic:'斜体',Underline:'下划线',Spacing:'间距（磅）',Hidden:'隐藏',Alignment:'对齐',LineSpacingRule:'行距类型',LineSpacing:'行距（磅）',SpaceBefore:'段前（磅）',SpaceAfter:'段后（磅）',FirstLineIndent:'首行（磅；负数为悬挂）',LeftIndent:'左缩进（磅）',RightIndent:'右缩进（磅）',PageWidth:'宽（磅）',PageHeight:'高（磅）',Orientation:'方向',TopMargin:'上（磅）',BottomMargin:'下（磅）',LeftMargin:'左（磅）',RightMargin:'右（磅）',SectionStart:'分节类型'};
  function isTriFalse(value) {
    return value === false || value === 0 || value === '0' || value === 'false';
  }
  function isTriTrue(value) {
    return value === true || value === -1 || value === 1 || value === '-1' || value === '1' || value === 'true';
  }
  function auditValue(key,value) {
    if (value === null || value === undefined || Math.abs(Number(value)) === 9999999) return '无法读取';
    if (value === '') return key === 'text' || key === 'Value' || key === 'detail' ? '（空）' : '无法读取';
    var maps = {Alignment:{0:'左对齐',1:'居中',2:'右对齐',3:'两端对齐',4:'分散对齐'},LineSpacingRule:{0:'单倍',1:'1.5 倍',2:'双倍',3:'最小值',4:'固定值',5:'多倍'},Orientation:{0:'纵向',1:'横向'},Bold:{0:'否','-1':'是',1:'是','false':'否','true':'是'},Italic:{0:'否','-1':'是',1:'是','false':'否','true':'是'},Hidden:{0:'否','-1':'是',1:'是','false':'否','true':'是'}};
    var lookup = String(value);
    return maps[key] && maps[key][lookup] !== undefined ? maps[key][lookup] : String(value);
  }
  function auditPosition(value){return value==null?NaN:Number(value);}
  async function scanFormats(config, progress, options) {
    var opts=options||{}, completed=[];
    auditOwner=null;
    auditRanges={};
    var app=getApp(), doc=await g(app,'ActiveDocument');
    if (!doc) throw Error('格式审计目前仅支持 WPS 文字，请先打开文字文档。');
    var before=await documentInfo(app,'wps'), rows={}, unavailable={};
    if(opts.requireFontSnapshot && (state.identity!==before.identity || state.fingerprint!==before.fingerprint)){var changed=Error('字体扫描后文档已切换或正文变化，请重新扫描。');changed.code='DOCUMENT_CHANGED';throw changed;}
    Object.keys(config).forEach(function(k){if(config[k] && k !== 'font') rows[k]=[];});
    async function add(key,obj,range,label,props) {
      if (!obj) {unavailable[key]=true;return;}
      var values=[], raw={}, missing=false;
      for(var j=0;j<props.length;j++) {var original=await g(obj,props[j]);raw[props[j]]=original==null?null:(typeof original==='number'||typeof original==='boolean'||typeof original==='string'?original:String(original));var v=auditValue(props[j],original); if(v==='无法读取')missing=true;values.push((fieldLabels[props[j]]||props[j])+': '+v);}
      var text=values.join(' · '), existing=rows[key].find(function(r){return r.value===text;});
      if(existing){existing.count++;if(existing.locations.length<100)existing.locations.push({start:range.start,end:range.end,label:label});}
      else rows[key].push({value:text,count:1,locations:[{start:range.start,end:range.end,label:label}],partial:missing,values:raw});
      if(attrReplaceProps[key]&&!missing&&Number.isFinite(range.start)&&Number.isFinite(range.end)&&range.end>range.start){
        if(!auditRanges[key])auditRanges[key]=Object.create(null);
        if(!auditRanges[key][text])auditRanges[key][text]=[];
        var bucket=auditRanges[key][text], last=bucket.length?bucket[bucket.length-1]:null;
        if(last&&last.end===range.start)last.end=range.end;
        else bucket.push({start:range.start,end:range.end});
      }
    }
    function complete(keys){keys.forEach(function(k){if(completed.indexOf(k)<0)completed.push(k);});}
    function result(){return {documentName:before.name,items:completed.map(function(key){return {key:key,rows:rows[key],status:unavailable[key]?'partial':'complete'};})};}
    try {
    var charKeys=['size','color','emphasis','spacing','hidden','highlight'].filter(function(k){return rows[k];});
    var content=await g(doc,'Content'), start=Number(await g(content,'Start')), end=Number(await g(content,'End'));
    if (!Number.isFinite(start)||!Number.isFinite(end)) throw Error('无法读取正文范围。');
    var ticks=0;
    async function yieldWork(label){if(opts.shouldCancel&&opts.shouldCancel()){var e=Error('扫描已取消');e.code='CANCELLED';throw e;}if(++ticks%20===0){if(progress)progress(label);await new Promise(function(r){setTimeout(r,0);});}}
    async function characters(a,b) {
      var range=await call(doc,'Range',[a,b]), font=await g(range,'Font'), split=false;
      for(var k=0;k<charKeys.length;k++) {
        var props=auditFields[charKeys[k]][1];
        for(var j=0;j<props.length;j++){var value=await g(charKeys[k]==='highlight'?range:font,props[j]);if(Math.abs(Number(value))===9999999)split=true;}
      }
      if(split&&b-a>1){var mid=Math.floor((a+b)/2);await characters(a,mid);await characters(mid,b);return;}
      for(var i=0;i<charKeys.length;i++){var ck=charKeys[i];if(ck==='hidden'&&isTriFalse(await g(font,'Hidden')))continue;await add(ck,ck==='highlight'?range:font,{start:a,end:b},'正文字符 '+a+'–'+b,auditFields[ck][1]);}
      await yieldWork('正在读取字符格式：'+b+' / '+end);
    }
    if(charKeys.length)for(var a=start;a<end;a+=8192)await characters(a,Math.min(end,a+8192));
    complete(charKeys);
    var paraKeys=['alignment','lineSpacing','paragraphSpacing','indent','empty'].filter(function(k){return rows[k];});
    if(paraKeys.length){
      var paragraphs=await g(doc,'Paragraphs'), count=await g(paragraphs,'Count');
      if(count==null)paraKeys.forEach(function(k){unavailable[k]=true;});
      else for(var i=1;i<=Number(count);i++){
        var para=await call(paragraphs,'Item',[i]), range=await g(para,'Range'), pf=await g(range,'ParagraphFormat'), loc={start:auditPosition(await g(range,'Start')),end:auditPosition(await g(range,'End'))};
        for(var j=0;j<paraKeys.length;j++){var key=paraKeys[j];if(key==='empty') {var text=await g(range,'Text');if(text==null)unavailable.empty=true;else if(!String(text).replace(/[\s\u0007]/g,''))await add('empty',{value:'空段落'},loc,'第 '+i+' 段',['value']);}else await add(key,pf,loc,'第 '+i+' 段',auditFields[key][1]);}
        await yieldWork('正在读取段落：'+i+' / '+count);
      }
    }
    complete(paraKeys);
    var sectionKeys=['paper','margins','sections','header','pageNumber'].filter(function(k){return rows[k];});
    if(sectionKeys.length){
      var sections=await g(doc,'Sections'), count=await g(sections,'Count');
      if(count==null)sectionKeys.forEach(function(k){unavailable[k]=true;});
      else for(var i=1;i<=Number(count);i++){
        var section=await call(sections,'Item',[i]), range=await g(section,'Range'), secStart=auditPosition(await g(range,'Start')), secEnd=auditPosition(await g(range,'End')), loc={start:secStart,end:Number.isFinite(secStart)&&Number.isFinite(secEnd)&&secEnd>secStart?Math.min(secEnd,secStart+1):secStart}, setup=await g(section,'PageSetup');
        for(var j=0;j<sectionKeys.length;j++){var key=sectionKeys[j];if(auditFields[key])await add(key,setup,loc,'第 '+i+' 节',auditFields[key][1]);}
        if(rows.header||rows.pageNumber)for(var kind of ['Headers','Footers']){
          var collection=await g(section,kind);
          for(var h=1;h<=3;h++){
            var part=await call(collection,'Item',[h]), exists=await g(part,'Exists');
            if(exists===0||exists===false)continue;
            if(exists==null){if(rows.header)unavailable.header=true;if(rows.pageNumber)unavailable.pageNumber=true;continue;}
            var r=await g(part,'Range'), label='第 '+i+' 节 · '+(kind==='Headers'?'页眉':'页脚')+'（'+['','主','首页','偶数页'][h]+'）';
            if(rows.header){var ht=await g(r,'Text'),hf=await g(await g(r,'Fields'),'Count'),hi=await g(await g(r,'InlineShapes'),'Count'),hs=await g(await g(part,'Shapes'),'Count');var hasContent=ht!=null&&String(ht).replace(/[\s\u0007]/g,'')?true:Number(hf)>0||Number(hi)>0||Number(hs)>0?true:ht==null||hf==null||hi==null||hs==null?null:false;await add('header',{text:ht,linked:await g(part,'LinkToPrevious'),hasContent:hasContent},loc,label,['text','linked','hasContent']);}
            if(rows.pageNumber){var fields=await g(r,'Fields'), n=await g(fields,'Count');if(n==null)unavailable.pageNumber=true;else {var found=0;for(var f=1;f<=n;f++){var field=await call(fields,'Item',[f]);if(Number(await g(field,'Type'))===33)found++;}await add('pageNumber',{PAGE:found,RestartNumberingAtSection:await g(await g(part,'PageNumbers'),'RestartNumberingAtSection'),StartingNumber:await g(await g(part,'PageNumbers'),'StartingNumber')},loc,label,['PAGE','RestartNumberingAtSection','StartingNumber']);}}
          }
        }
        await yieldWork('正在读取分节：'+i+' / '+count);
      }
    }
    if(rows.pageNumber){var bodyFields=await g(doc,'Fields'),bodyFieldCount=await g(bodyFields,'Count');if(bodyFieldCount==null)unavailable.pageNumber=true;else{var bodyPages=0;for(var bi=1;bi<=Number(bodyFieldCount);bi++){var bodyField=await call(bodyFields,'Item',[bi]);if(Number(await g(bodyField,'Type'))===33){bodyPages++;var fr=await g(bodyField,'Result');await add('pageNumber',{PAGE:1,RestartNumberingAtSection:false,StartingNumber:0},{start:auditPosition(await g(fr,'Start')),end:auditPosition(await g(fr,'End'))},'正文 PAGE 字段',['PAGE']);}await yieldWork('正在读取正文页码字段');}if(!bodyPages)await add('pageNumber',{PAGE:0},{start:NaN,end:NaN},'正文未发现 PAGE 字段',['PAGE']);}}
    complete(sectionKeys);
    if(rows.author||rows.metadata){var properties=await g(doc,'BuiltInDocumentProperties');for(var key of ['author','metadata'])if(rows[key])for(var name of (key==='author'?['Author','Last Author']:['Title','Subject','Keywords','Comments','Creation Date','Last Save Time'])){var item=await call(properties,'Item',[name]);await add(key,item,{start:NaN,end:NaN},name,['Value']);}}
    complete(['author','metadata'].filter(function(k){return rows[k];}));
    for(var key of ['comments','revisions','links'])if(rows[key]){
      var collection=await g(doc,{comments:'Comments',revisions:'Revisions',links:'Hyperlinks'}[key]), count=await g(collection,'Count');
      if(count==null)unavailable[key]=true;
      else for(var i=1;i<=Number(count);i++){var item=await call(collection,'Item',[i]), range=await g(item,'Scope')||await g(item,'Range'), loc={start:auditPosition(await g(range,'Start')),end:auditPosition(await g(range,'End'))};await add(key,{text:await g(range,'Text'),detail:await g(item,key==='links'?'Address':key==='comments'?'Author':'Type')},loc,'第 '+i+' 项',['text','detail']);await yieldWork('正在读取文档附加信息');}
      complete([key]);
    }
    var after=await documentInfo(app,'wps');if(after.identity!==before.identity||after.fingerprint!==before.fingerprint)throw Error('扫描期间文档发生变化，请重新扫描。');
    auditOwner=before;
    return result();
    } catch(error) {
      var current=await documentInfo(app,'wps');
      if(current.identity===before.identity&&current.fingerprint===before.fingerprint){auditOwner=before;error.partialResult=result();}
      else {error.code='DOCUMENT_CHANGED';error.message='扫描期间文档发生变化，请重新扫描。';}
      throw error;
    }
  }
  async function locateFormat(location){
    if(!auditOwner||!Number.isFinite(location.start)||!Number.isFinite(location.end))throw Error('此信息没有可定位的正文范围。');
    var app=getApp(),current=await documentInfo(app,'wps');if(current.identity!==auditOwner.identity||current.fingerprint!==auditOwner.fingerprint)throw Error('文档已切换或正文已变化，请重新扫描。');
    var range=await call(current.doc,'Range',[location.start,location.end]);if(!range||typeof range.Select!=='function')throw Error('宿主未提供定位接口。');await asPromise(range.Select());
    var selected=await g(await g(app,'Selection'),'Range');
    if(!selected)selected=await g(await g(await g(current.doc,'ActiveWindow'),'Selection'),'Range');
    if(!selected||Number(await g(selected,'Start'))!==location.start||Number(await g(selected,'End'))!==location.end)throw Error('未确认选区变化，请重新定位。');
    var win=await g(current.doc,'ActiveWindow')||await g(app,'ActiveWindow');
    await call(win,'ScrollIntoView',[range,true]);
    await call(current.doc,'Activate',[]);
    await call(app,'ScreenRefresh',[]);
  }
  function readAttrReplacements(){
    try{return JSON.parse(global.localStorage.getItem(ATTR_REPLACEMENT_KEY)||'[]');}
    catch(e){throw Error('无法读取属性替换备份。');}
  }
  function writeAttrReplacement(identity,record){
    var records=readAttrReplacements().filter(function(item){return item.identity!==identity;});
    if(record)records.push(record);
    if(records.length)global.localStorage.setItem(ATTR_REPLACEMENT_KEY,JSON.stringify(records));
    else global.localStorage.removeItem(ATTR_REPLACEMENT_KEY);
  }
  function sameAttrValue(prop,a,b){
    if(prop==='Size')return Number.isFinite(Number(a))&&Number.isFinite(Number(b))&&Math.abs(Number(a)-Number(b))<0.05;
    if(prop==='Color')return Number.isFinite(Number(a))&&Number.isFinite(Number(b))&&Number(a)===Number(b);
    if(prop==='Hidden')return isTriFalse(b)?isTriFalse(a):isTriTrue(b)?isTriTrue(a):false;
    return a===b;
  }
  async function writeAttrRange(doc,start,end,prop,value){
    try{
      var range=await call(doc,'Range',[start,end]), font=await g(range,'Font');
      if(!font)return false;
      font[prop]=value;
      var fresh=await g(await g(await call(doc,'Range',[start,end]),'Font'),prop);
      return sameAttrValue(prop,fresh,value);
    }catch(e){return false;}
  }
  async function replaceFormat(key,sourceValue,desiredValue,options){
    var prop=attrReplaceProps[key];
    if(!prop)throw Error('当前检查项暂不支持批量替换。');
    var progress=replacementProgress(options);
    await progress('prepare',0,1,true);
    var targetVal;
    if(key==='size'){
      targetVal=Number(desiredValue);
      if(!Number.isFinite(targetVal)||targetVal<0.5||targetVal>200)throw Error('请输入 0.5–200 之间的有效字号磅值。');
    }else if(key==='color'){
      if(desiredValue===null||desiredValue===undefined||desiredValue==='')throw Error('请选择有效的目标颜色。');
      targetVal=Number(desiredValue);
      if(!Number.isFinite(targetVal)||Math.abs(targetVal)===9999999)throw Error('请选择有效的目标颜色。');
    }else if(key==='hidden'){
      targetVal=0;
    }
    if(!auditOwner)throw Error('请先扫描当前文档。');
    var app=getApp(), current=await documentInfo(app,'wps');
    if(current.identity!==auditOwner.identity||current.fingerprint!==auditOwner.fingerprint){
      var changed=Error('文档已切换或正文已变化，请重新扫描。');changed.code='DOCUMENT_CHANGED';throw changed;
    }
    var ranges=auditRanges[key]&&auditRanges[key][sourceValue]?auditRanges[key][sourceValue].slice():[];
    if(!ranges.length)throw Error('没有可替换的匹配范围，请重新扫描。');
    var targetText=(fieldLabels[prop]||prop)+': '+auditValue(prop,targetVal);
    if(key!=='hidden'&&targetText===sourceValue)throw Error('目标值与当前值相同。');
    var items=[];
    for(var i=0;i<ranges.length;i++){
      await progress('validate',i,ranges.length,i===0);
      var r=ranges[i], curVal=await g(await g(await call(current.doc,'Range',[r.start,r.end]),'Font'),prop);
      var curText=(fieldLabels[prop]||prop)+': '+auditValue(prop,curVal);
      if(curText!==sourceValue)throw Error('匹配区域的格式已被修改，未执行替换，请重新扫描。');
      items.push({start:r.start,end:r.end,oldValue:curVal});
    }
    await progress('validate',ranges.length,ranges.length,true);
    await progress('clear',0,1,true);
    await clearHighlight({onWork:function(done,total){return progress('clear',done,total);}});
    await progress('clear',1,1,true);
    var record={identity:current.identity,fingerprint:current.fingerprint,key:key,prop:prop,sourceValue:sourceValue,targetValue:targetVal,items:items};
    var previous=readAttrReplacements().find(function(item){return item.identity===current.identity;});
    await progress('persist',0,1,true);
    try{writeAttrReplacement(current.identity,record);}
    catch(e){throw Error('无法保存属性替换备份，未修改文档。');}
    await progress('replace',0,items.length,true);
    var failed=false;
    for(var k=0;k<items.length;k++){
      if(!await writeAttrRange(current.doc,items[k].start,items[k].end,prop,targetVal)){failed=true;break;}
      await progress('replace',k+1,items.length,k+1===items.length);
    }
    if(failed){
      auditOwner=null;auditRanges={};
      var restored=true;
      await progress('rollback',0,items.length,true);
      for(var rb=items.length-1;rb>=0;rb--){
        if(!await writeAttrRange(current.doc,items[rb].start,items[rb].end,prop,items[rb].oldValue))restored=false;
        await progress('rollback',items.length-rb,items.length,rb===0);
      }
      if(restored)writeAttrReplacement(current.identity,previous);
      throw Error(restored?'属性替换未通过读回验证，已恢复原格式，请重新扫描。':'部分格式未恢复，备份已保留，请点击“撤销上次属性替换”重试。');
    }
    await progress('finish',0,1,true);
    await call(app,'ScreenRefresh',[]);
    delete auditRanges[key][sourceValue];
    if(key!=='hidden'){
      if(!auditRanges[key][targetText])auditRanges[key][targetText]=[];
      auditRanges[key][targetText]=auditRanges[key][targetText].concat(ranges).sort(function(a,b){return a.start-b.start;});
    }
    await progress('complete',1,1,true);
    var targetRaw={};targetRaw[prop]=targetVal;
    return {key:key,prop:prop,replaced:items.length,sourceValue:sourceValue,targetText:targetText,targetRaw:targetRaw};
  }
  async function undoFormatReplacement(){
    var app=getApp(), host=await detectHost(app);
    if(host!=='wps')throw Error('属性替换撤销目前支持 WPS 文字正文。');
    var info=await documentInfo(app,host);
    var record=readAttrReplacements().find(function(item){return item.identity===info.identity;});
    if(!record)throw Error('当前文件没有可撤销的属性替换。');
    if(record.fingerprint!==info.fingerprint)throw Error('正文已编辑，不能按旧位置撤销，请先撤销正文编辑。');
    for(var i=0;i<record.items.length;i++){
      var item=record.items[i], cur=await g(await g(await call(info.doc,'Range',[item.start,item.end]),'Font'),record.prop);
      if(!sameAttrValue(record.prop,cur,record.targetValue)&&!sameAttrValue(record.prop,cur,item.oldValue)){
        throw Error('替换后格式已被手动修改，无法安全撤销。');
      }
    }
    await clearHighlight();
    var remaining=[];
    for(var j=record.items.length-1;j>=0;j--){
      var entry=record.items[j];
      if(!await writeAttrRange(info.doc,entry.start,entry.end,record.prop,entry.oldValue))remaining.unshift(entry);
    }
    auditOwner=null;auditRanges={};
    if(remaining.length){
      record.items=remaining;writeAttrReplacement(info.identity,record);
      throw Error('仍有 '+remaining.length+' 处格式未恢复，备份已保留，可重试撤销。');
    }
    writeAttrReplacement(info.identity,null);
    await call(app,'ScreenRefresh',[]);
    return {restored:record.items.length,key:record.key};
  }
  if(typeof global.createSubmissionAudit==='function')global.SubmissionAudit=global.createSubmissionAudit({getApp:getApp,g:g,call:call,documentInfo:documentInfo});
  global.DocumentAudit={scan:scanFormats,locate:locateFormat,replaceFormat:replaceFormat,undoFormatReplacement:undoFormatReplacement};
  if (typeof global.createDocumentReview === 'function') global.DocumentReview=global.createDocumentReview({
    getApp:getApp,g:g,call:call,documentInfo:documentInfo,assertCurrent:assertCurrent,clearHighlight:clearHighlight,
    markRanges:async function(info,ranges,colorIndex){return highlightFont('审查问题',{colorIndex:colorIndex==null?6:colorIndex},{info:info,ranges:ranges});},
    assertAuditCurrent:async function(){var current=await documentInfo(getApp(),'wps');if(!auditOwner||current.identity!==auditOwner.identity||current.fingerprint!==auditOwner.fingerprint){var e=Error('格式扫描后文档已切换或正文变化，请重新扫描。');e.code='DOCUMENT_CHANGED';throw e;}},
    invalidate:function(){state.scanResult=null;state.runs=[];auditOwner=null;auditRanges={};}
  });
})(typeof window !== 'undefined' ? window : this);
