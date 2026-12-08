(function () {
  'use strict';
  var isTaskPane = window.location.hash === '#taskpane' || /(?:[?&])mode=taskpane(?:&|$)/.test(window.location.search);
  if (isTaskPane) document.body.classList.add('taskpane');
  var state = {result: null, selected: '', position: -1, busy: false, keepMarks: false};
  var ids = ['replaceProgressCard','btnDismissProgress','replaceProgress','replaceProgressTitle','replacePercent','replaceProgressBar','replaceProgressDetail','targetFont','targetFontTrigger','targetFontMenu','btnReplace','replaceConfirm','replaceSummary','btnReplaceConfirm','btnReplaceCancel','btnUndoReplace','colorName','colorOptions','btnScan','btnView','btnHighlight','btnClear','btnExport','btnRestore','btnPrev','btnNext','txtFilter','sortOrder','fontList','status','sumHost','sumFonts','sumChars','sumLocations','documentName','listCount','fontShare','detailEmpty','detailContent','selectedName','selectedMeta','fontPreview','locations','locationCounter','locationNote'];
  var els = {};
  ids.forEach(function (id) { els[id] = document.getElementById(id); });
  document.getElementById('pluginVersion').textContent = window.FontAudit && window.FontAudit.VERSION ? 'v' + window.FontAudit.VERSION : '版本未知';
  var colors = [
    [7,'黄色','#ffff00'],[4,'鲜绿色','#00ff00'],[3,'青绿色','#00ffff'],[5,'粉红色','#ff00ff'],
    [6,'红色','#ff0000'],[2,'蓝色','#0000ff'],[12,'紫色','#800080'],[16,'浅灰色','#c0c0c0'],
    [14,'深黄色','#808000'],[11,'绿色','#008000'],[10,'青色','#008080'],[9,'深蓝色','#000080'],
    [13,'深红色','#800000'],[15,'灰色','#808080'],[1,'黑色','#000000'],[8,'白色','#ffffff']
  ];
  var colorIndex = 7;
  try {
    var savedColor = Number(window.localStorage.getItem('font-audit-mark-color'));
    if (colors.some(function (color) {return color[0] === savedColor;})) colorIndex = savedColor;
  } catch (e) {}
  function colorLabel() {return colors.find(function (color) {return color[0] === colorIndex;})[1];}
  var lastColorKey = '';
  function renderColors() {
    var key = colorIndex + ':' + state.busy;
    if (key === lastColorKey) return;
    lastColorKey = key;
    els.colorName.textContent = colorLabel();
    els.colorOptions.innerHTML = colors.map(function (color) {
      return '<button type="button" class="color-swatch" data-color="' + color[0] + '" style="--swatch:' + color[2] + '" aria-label="' + color[1] + '" title="' + color[1] + '" aria-pressed="' + (colorIndex === color[0]) + '"' + (state.busy ? ' disabled' : '') + '></button>';
    }).join('');
  }
  var hostLabels = {wps:'WPS 文字',et:'WPS 表格',wpp:'WPS 演示'};
  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});
  }
  function number(value) { return Number(value).toLocaleString('zh-CN'); }
  function selected() { return state.result && state.result.fonts.find(function (f) {return f.name === state.selected;}); }
  function status(message, type) { els.status.textContent = message; els.status.className = 'status ' + (type || ''); }
  function controls() {
    var font = selected(), count = font ? font.locations.length : 0;
    els.btnScan.disabled = state.busy;
    els.btnView.disabled = state.busy || !state.result;
    els.btnExport.disabled = state.busy || !state.result || !state.result.fonts.length;
    els.btnHighlight.disabled = state.busy || !font || state.result.host !== 'wps';
    els.btnHighlight.title = state.result && state.result.host !== 'wps' ? '表格与演示标记尚未经过实机验证，请使用定位' : '备份原高亮色后使用所选颜色标记，并验证宿主颜色';
    els.btnReplace.disabled = state.busy || !font || state.result.host !== 'wps' || !els.targetFont.value.trim() || !state.result.fonts.some(function (item) {return item.name === els.targetFont.value && item.name !== state.selected;});
    els.targetFont.disabled = state.busy || !font || state.result.host !== 'wps' || !state.result.fonts.some(function (item) {return item.name !== state.selected;});
    els.targetFontTrigger.disabled = els.targetFont.disabled;
    if (els.targetFontTrigger.disabled) closeTargetMenu();
    syncTargetPicker();
    els.btnReplaceConfirm.disabled = state.busy;
    els.btnReplaceCancel.disabled = state.busy;
    els.btnUndoReplace.disabled = state.busy;
    els.btnClear.disabled = state.busy;
    els.btnRestore.disabled = state.busy;
    els.btnPrev.disabled = state.busy || !count;
    els.btnNext.disabled = state.busy || !count;
    els.txtFilter.disabled = state.busy;
    els.sortOrder.disabled = state.busy;
    renderColors();
    document.body.classList.toggle('is-busy', state.busy);
  }
  async function action(task) {
    if (state.busy) return;
    state.busy = true; controls();
    try { await task(); }
    catch (e) { status(e && e.message ? e.message : String(e), 'error'); }
    finally {state.busy = false; controls();}
  }
  function renderList() {
    els.fontList.className = "font-list";
    if (!state.result) return;
    var keyword = els.txtFilter.value.trim().toLowerCase();
    var fonts = state.result.fonts.filter(function (f) {return f.name.toLowerCase().indexOf(keyword) >= 0;}).slice();
    var order = els.sortOrder.value;
    fonts.sort(function (a,b) {return order === 'name' ? a.name.localeCompare(b.name) : (b[order] - a[order] || a.name.localeCompare(b.name));});
    els.listCount.textContent = fonts.length + ' / ' + state.result.fonts.length + ' 项';
    els.fontList.innerHTML = fonts.length ? fonts.map(function (f) {
      var share = state.result.totalCharacters ? f.characters / state.result.totalCharacters * 100 : 0;
      return '<button class="font-item' + (f.name === state.selected ? ' selected' : '') + '" data-font="' + escapeHtml(f.name) + '" aria-pressed="' + (f.name === state.selected) + '"><span class="font-top"><strong>' + escapeHtml(f.name) + '</strong><span>' + share.toFixed(1) + '%</span></span><span class="font-bottom"><span>' + number(f.characters) + ' 字符</span><span>' + number(f.occurrences) + ' 处</span></span><span class="distribution"><i style="width:' + share.toFixed(2) + '%"></i></span></button>';
    }).join('') : '<div class="empty"><strong>' + (keyword ? '没有匹配的字体' : '未发现可统计的文本') + '</strong><p>' + (keyword ? '试试其他名称，或清空搜索。' : '请确认当前文件有正文文本。') + '</p></div>';
  }
  function locationLabel(loc) {
    return loc.component === 'wps' ? '正文 · 字符 ' + loc.start + '–' + loc.end : loc.component === 'et' ? loc.address : '第 ' + loc.slideIndex + ' 页 · 文本框 ' + loc.shapeIndex;
  }
  var previewTimer = null;
  function closeTargetMenu() {
    els.targetFontMenu.hidden = true;
    if (typeof els.targetFontTrigger.setAttribute === 'function') els.targetFontTrigger.setAttribute('aria-expanded', 'false');
  }
  function syncTargetPicker() {
    var fonts = state.result ? state.result.fonts.filter(function (font) {return font.name !== state.selected;}) : [];
    var value = els.targetFont.value;
    var prompt = fonts.length ? '请选择文档中的字体' : '没有其他可替换的字体';
    els.targetFontTrigger.textContent = value || prompt;
    if (els.targetFontTrigger.classList) els.targetFontTrigger.classList.toggle('placeholder', !value);
    if (typeof els.targetFontMenu.querySelectorAll === 'function') {
      var options = els.targetFontMenu.querySelectorAll('[data-target-font]');
      for (var i = 0; i < options.length; i++) {
        options[i].setAttribute('aria-selected', String(options[i].getAttribute('data-target-font') === value));
      }
    }
  }
  function renderTargetOptions() {
    var previous = els.targetFont.value;
    var fonts = state.result ? state.result.fonts.filter(function (font) {return font.name !== state.selected;}) : [];
    var prompt = fonts.length ? '请选择文档中的字体' : '没有其他可替换的字体';
    els.targetFont.innerHTML = '<option value="">' + prompt + '</option>' + fonts.map(function (font) {
      return '<option value="' + escapeHtml(font.name) + '">' + escapeHtml(font.name) + '</option>';
    }).join('');
    els.targetFont.value = fonts.some(function (font) {return font.name === previous;}) ? previous : '';
    els.targetFontMenu.innerHTML = fonts.map(function (font) {
      return '<button type="button" class="picker-option" role="option" data-target-font="' + escapeHtml(font.name) + '" aria-selected="' + (font.name === els.targetFont.value) + '">' + escapeHtml(font.name) + '</button>';
    }).join('');
    closeTargetMenu();
    syncTargetPicker();
  }
  function updateListSelection() {
    if (typeof els.fontList.querySelectorAll !== 'function') { renderList(); return; }
    var items = els.fontList.querySelectorAll('[data-font]');
    for (var i = 0; i < items.length; i++) {
      var active = items[i].getAttribute('data-font') === state.selected;
      items[i].classList.toggle('selected', active);
      items[i].setAttribute('aria-pressed', String(active));
    }
  }
  function scheduleFontPreview(fontName) {
    if (previewTimer !== null) clearTimeout(previewTimer);
    els.fontPreview.style.fontFamily = '"PingFang SC", sans-serif';
    var target = '"' + fontName.replace(/["\\]/g, '') + '", "PingFang SC", sans-serif';
    previewTimer = setTimeout(function () {
      previewTimer = null;
      if (state.selected === fontName) els.fontPreview.style.fontFamily = target;
    }, 0);
  }
  function renderDetail() {
    renderTargetOptions();
    var font = selected();
    els.detailEmpty.hidden = !!font;
    els.detailContent.hidden = !font;
    if (!font) {els.fontShare.textContent = '—'; controls(); return;}
    els.selectedName.textContent = font.name;
    els.selectedMeta.textContent = number(font.characters) + ' 个字符 · ' + number(font.occurrences) + ' 处连续片段';
    els.fontShare.textContent = (font.characters / state.result.totalCharacters * 100).toFixed(1) + '% 占比';
    scheduleFontPreview(font.name);
    els.locationCounter.textContent = (state.position + 1) + ' / ' + font.locations.length;
    // 一次展示 50 处，导航可访问全部已记录位置。
    var pageStart = Math.max(0, Math.floor(Math.max(0, state.position) / 50) * 50);
    els.locations.innerHTML = font.locations.slice(pageStart, pageStart + 50).map(function (loc, i) {
      var index = i + pageStart;
      return '<button class="location' + (index === state.position ? ' active' : '') + '" data-location="' + index + '"><small>' + (index + 1) + ' / ' + escapeHtml(locationLabel(loc)) + '</small><span>' + escapeHtml(loc.sample || '（空白字符）') + '</span></button>';
    }).join('');
    els.locationNote.textContent = font.occurrences > font.locations.length ? '仅保留前 ' + font.locations.length + ' 处定位记录；标记覆盖全部匹配。' : '点击片段定位；↑ ↓ 可循环浏览所有位置。';
    controls();
  }
  function applyResult(result, selectedName) {
    state.result = result;
    state.selected = selectedName || '';
    if (selectedName) els.txtFilter.value = '';
    state.position = -1;
    els.replaceConfirm.hidden = true;
    els.documentName.textContent = result.documentName;
    els.sumHost.textContent = hostLabels[result.host];
    els.sumFonts.textContent = number(result.fonts.length);
    els.sumChars.textContent = number(result.totalCharacters);
    els.sumLocations.textContent = number(result.totalLocations);
    renderList(); renderDetail();
  }
  async function refreshScan() {
      hideProgress();
      els.replaceConfirm.hidden = true;
      status('正在扫描，请保持当前文档不变…','busy');
      state.result = null; state.selected = ''; state.position = -1;
      els.fontList.innerHTML = '<div class="empty">正在读取文档字体…</div>';
      ['sumFonts','sumChars','sumLocations'].forEach(function (id) {els[id].textContent = '—';});
      renderDetail();
      try {
        var result = await window.FontAudit.scan({onProgress:function (p) {
          if (p.phase === 'chunk') status('正在扫描正文：' + number(p.scanned) + ' / ' + number(p.total),'busy');
          if (p.phase === 'sheet') status('正在扫描工作表：' + p.sheet,'busy');
          if (p.phase === 'slide') status('正在扫描幻灯片：' + p.slide + ' / ' + p.totalSlides,'busy');
        }});
        applyResult(result);
        status(result.warnings.length ? result.warnings.join(' ') : '扫描完成 · 选择字体查看片段，点击“标记全部位置”查看正文分布。', result.warnings.length ? 'error' : 'success');
      } catch (e) {els.fontList.innerHTML = '<div class="empty"><strong>扫描未完成</strong><p>查看上方提示后重试。</p></div>'; throw e;}
  }
  async function scan() {return action(refreshScan);}
  async function navigate(index) {
    await action(async function () {
      var font = selected();
      if (!font || !font.locations.length) return;
      var next = (index + font.locations.length) % font.locations.length;
      status('正在定位…','busy');
      await window.FontAudit.locate(font.locations[next]);
      state.position = next; renderDetail();
      status('已定位到 ' + font.name + ' 的第 ' + (next + 1) + ' 处 · ' + locationLabel(font.locations[next]), 'success');
    });
  }
  function csvCell(value) {
    var text = String(value == null ? '' : value);
    if (/^[\s]*[=+@-]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g,'""') + '"';
  }
  function exportCsv() {
    if (!state.result) return;
    var rows = [['字体名称','字符数','位置数','占比','示例']];
    state.result.fonts.forEach(function (f) {rows.push([f.name,f.characters,f.occurrences,(f.characters / state.result.totalCharacters * 100).toFixed(2) + '%',f.samples.join('；')]);});
    var blob = new Blob(['\ufeff' + rows.map(function (row) {return row.map(csvCell).join(',');}).join('\r\n')],{type:'text/csv;charset=utf-8'});
    var url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = '字体审计-' + state.result.documentName.replace(/[\\/:*?"<>|]/g,'_') + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () {URL.revokeObjectURL(url);}, 1500);
    status('已发起 CSV 下载；请在下载目录确认文件。','success');
  }
  if (isTaskPane) {
    els.btnView.textContent = '清除标记并收起侧栏';
    els.btnScan.textContent = '扫描 ↻';
  }
  els.btnView.addEventListener('click', function () {
    if (!isTaskPane) {state.keepMarks = true; window.close(); return;}
    action(async function () {
      await window.FontAudit.clearHighlight();
      var app = window.Application || window.wps;
      if (!app || !app.PluginStorage || typeof app.GetTaskPane !== 'function') throw new Error('请使用侧栏右上角的关闭按钮收起。');
      var pane = app.GetTaskPane(app.PluginStorage.getItem('font_audit_taskpane_id'));
      if (!pane) throw new Error('侧栏已失效，请从功能区重新打开。');
      pane.Visible = false;
      status('标记已清除，侧栏已收起。');
    });
  });
  els.btnScan.addEventListener('click',scan);
  els.txtFilter.addEventListener('input',renderList);
  els.sortOrder.addEventListener('change',renderList);
  els.fontList.addEventListener('click',function (event) {
    var button = event.target.closest('[data-font]');
    if (!button || state.busy) return;
    els.replaceConfirm.hidden = true;
    state.selected = button.getAttribute('data-font'); state.position = -1;
    updateListSelection(); renderDetail();
    status('已选择 ' + state.selected + ' · 可逐处定位，或标记全部位置。');
  });
  els.locations.addEventListener('click',function (event) {var button = event.target.closest('[data-location]'); if (button) navigate(Number(button.getAttribute('data-location')));});
  els.btnPrev.addEventListener('click',function () {var font = selected(); navigate(state.position < 0 && font ? font.locations.length - 1 : state.position - 1);});
  els.btnNext.addEventListener('click',function () {navigate(state.position + 1);});
  els.colorOptions.addEventListener('click', function (event) {
    var button = event.target.closest('[data-color]');
    if (!button || state.busy) return;
    colorIndex = Number(button.getAttribute('data-color'));
    try {window.localStorage.setItem('font-audit-mark-color', String(colorIndex));} catch (e) {}
    renderColors();
    status('已选择' + colorLabel() + ' · 点击“标记全部位置”应用。其他字体的标记会保留。');
  });
  els.btnHighlight.addEventListener('click',function () {action(async function () {
    status('备份原格式并验证标记…','busy');
    var info = await window.FontAudit.highlightFont(state.selected, {colorIndex: colorIndex});
    status('已使用' + colorLabel() + '读回验证 ' + info.applied + ' 处标记。查看后请清除标记，再保存文档。','success');
  });});
  els.targetFont.addEventListener('change', function () {els.replaceConfirm.hidden = true; closeTargetMenu(); controls();});
  els.targetFontTrigger.addEventListener('click', function () {
    if (state.busy || els.targetFontTrigger.disabled) return;
    var opening = els.targetFontMenu.hidden;
    els.targetFontMenu.hidden = !opening;
    if (typeof els.targetFontTrigger.setAttribute === 'function') els.targetFontTrigger.setAttribute('aria-expanded', String(opening));
  });
  els.targetFontMenu.addEventListener('click', function (event) {
    var option = event.target.closest('[data-target-font]');
    if (!option || state.busy) return;
    els.targetFont.value = option.getAttribute('data-target-font');
    els.replaceConfirm.hidden = true;
    closeTargetMenu();
    controls();
  });
  if (typeof document.addEventListener === 'function') {
    document.addEventListener('click', function (event) {
      if (els.targetFontMenu.hidden) return;
      if (event.target && typeof event.target.closest === 'function' && event.target.closest('.font-picker')) return;
      closeTargetMenu();
    });
  }
  els.btnReplace.addEventListener('click', function () {
    var font = selected();
    if (state.busy || !font || els.btnReplace.disabled) return;
    closeTargetMenu();
    els.replaceSummary.textContent = '将正文中“' + font.name + '”的 ' + number(font.occurrences) + ' 处片段（' + number(font.characters) + ' 字符）替换为“' + els.targetFont.value.trim() + '”。现有标记会先清除，替换可能影响排版。';
    els.replaceConfirm.hidden = false;
    if (typeof els.replaceConfirm.scrollIntoView === 'function') els.replaceConfirm.scrollIntoView({block: 'nearest'});
    if (typeof els.btnReplaceConfirm.focus === 'function') els.btnReplaceConfirm.focus();
  });
  els.btnReplaceCancel.addEventListener('click', function () {els.replaceConfirm.hidden = true;});
  var dismissProgressTimer = null;
  function hideProgress() {
    if (dismissProgressTimer !== null) clearTimeout(dismissProgressTimer);
    dismissProgressTimer = null;
    var wasVisible = !els.replaceProgress.hidden;
    els.replaceProgress.hidden = true;
    if (wasVisible && typeof els.btnScan.focus === 'function') els.btnScan.focus();
  }
  els.btnDismissProgress.addEventListener('click', function () {if (!state.busy) hideProgress();});
  window.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !els.targetFontMenu.hidden) { closeTargetMenu(); return; }
    if (els.replaceProgress.hidden) return;
    if (event.key === 'Escape' && !state.busy) {event.preventDefault(); hideProgress();}
    if (event.key === 'Tab') {
      event.preventDefault();
      var target = els.btnDismissProgress.hidden ? els.replaceProgressCard : els.btnDismissProgress;
      if (typeof target.focus === 'function') target.focus();
    }
  });
  function showReplaceProgress(p) {
    var labels = {prepare:'正在准备替换',validate:'正在校验匹配字体',clear:'正在恢复临时标记',backup:'正在备份原字体',persist:'正在保存恢复备份',replace:'正在替换并验证字体',finish:'正在更新字体统计',complete:'字体替换完成',rollback:'替换失败，正在恢复原字体'};
    var opening = els.replaceProgress.hidden;
    els.replaceProgress.hidden = false;
    els.btnDismissProgress.hidden = true;
    if (opening && typeof els.replaceProgressCard.focus === 'function') els.replaceProgressCard.focus();
    els.replaceProgress.className = 'replacement-progress';
    els.replaceProgressTitle.textContent = labels[p.phase] + (p.phase === 'complete' ? '' : '，请等待…');
    els.replacePercent.textContent = p.percent + '%';
    els.replaceProgressBar.value = p.percent;
    var elapsed = Math.floor(p.elapsedMs/1000);
    var detail = p.total > 1 ? '当前阶段：' + number(p.completed) + ' / ' + number(p.total) + ' 个片段 · ' : '';
    detail += '已用时 ' + elapsed + ' 秒';
    // 仅估算当前替换阶段；准备阶段和全程没有稳定的速度依据。
    if (p.phase === 'replace' && p.completed === 0) showReplaceProgress.writeStarted = p.elapsedMs;
    if (p.phase === 'replace' && p.completed > 0 && p.completed < p.total) {
      var span = p.elapsedMs - showReplaceProgress.writeStarted;
      if (span >= 3000 && p.completed >= 3) detail += ' · 本阶段预计还需约 ' + Math.max(1,Math.ceil(span/p.completed*(p.total-p.completed)/1000)) + ' 秒';
    }
    els.replaceProgressDetail.textContent = detail + (p.phase === 'complete' ? ' · 统计已更新。' : '。请勿编辑正文或关闭 WPS。');
  }
  els.btnReplaceConfirm.addEventListener('click', function () {return action(async function () {
    if (els.replaceConfirm.hidden || !selected()) return;
    els.replaceConfirm.hidden = true;
    status('正在替换字体并验证结果…', 'busy');
    if (dismissProgressTimer !== null) clearTimeout(dismissProgressTimer);
    dismissProgressTimer = null;
    showReplaceProgress.writeStarted = 0;
    showReplaceProgress({phase:'prepare',percent:0,completed:0,total:0,elapsedMs:0});
    try {
      var info = await window.FontAudit.replaceFont(state.selected, els.targetFont.value.trim(), {onProgress:showReplaceProgress});
      applyResult(info.result, info.target);
      els.btnDismissProgress.hidden = false;
      els.replaceProgressDetail.textContent += ' 此提示将在 2 秒后自动关闭。';
      dismissProgressTimer = setTimeout(hideProgress, 2000);
      status('已将“' + info.source + '”的 ' + info.replaced + ' 处片段替换为“' + info.target + '”。可在“扫描范围与恢复”中撤销上次替换。', 'success');
    } catch (e) {
      els.btnDismissProgress.hidden = false;
      els.replaceProgress.className = 'replacement-progress error';
      els.replaceProgressTitle.textContent = '替换未完成';
      els.replacePercent.textContent = '未完成';
      els.replaceProgressBar.value = 0;
      els.replaceProgressDetail.textContent = e.message || String(e);
      state.result = null; state.selected = ''; renderDetail();
      els.fontList.innerHTML = '<div class="empty">请重新扫描，或撤销上次替换。</div>';
      throw e;
    }
  });});
  els.btnUndoReplace.addEventListener('click', function () {return action(async function () {
    status('正在恢复替换前的字体…', 'busy');
    try {
      await window.FontAudit.undoFontReplacement();
      await refreshScan();
      status('已撤销上次字体替换，并刷新统计。', 'success');
    } catch (e) {
      state.result = null; state.selected = ''; renderDetail();
      els.fontList.innerHTML = '<div class="empty">请重新扫描后继续。</div>';
      throw e;
    }
  });});
  async function clear() {await action(async function () {
    var info = await window.FontAudit.clearHighlight();
    status(info.cleared ? '已恢复 ' + info.cleared + ' 个格式片段，原有高亮色已保留。' : '没有待恢复的标记。','success');
  });}
  els.btnClear.addEventListener('click',clear);
  els.btnRestore.addEventListener('click',clear);
  els.btnExport.addEventListener('click',exportCsv);
  // 关闭时尽力恢复；若宿主提前销毁页面，下次打开可用持久记录恢复。
  window.addEventListener('beforeunload',function () {if (!state.keepMarks && window.FontAudit) window.FontAudit.clearHighlight().catch(function () {});});
  controls();
})();
