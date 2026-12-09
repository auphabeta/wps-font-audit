(function () {
  'use strict';
  var isTaskPane = window.location.hash === '#taskpane' || /(?:[?&])mode=taskpane(?:&|$)/.test(window.location.search);
  if (isTaskPane) document.body.classList.add('taskpane');
  var state = {result: null, selected: '', position: -1, busy: false, keepMarks: false};
  var ids = ['btnTheme','themeMenu','settingsTabs','tabChecks','tabGlobal','tabRoles','reportMessage','templateSelect','templateName','btnLoadTemplate','btnSaveTemplate','btnExportTemplate','btnImportTemplate','templateFile','templateFirstRow','roleSelect','roleCnFonts','roleEnFonts','roleSizes','roleAlignment','roleLine','roleLineValue','roleIndentChars','roleFirstLine','roleBefore','roleAfter','templateStyleRoles','reviewActions','reviewSelectionCount','btnPreviewSelected','btnUndoFormat','btnExportFormatBackup','formatFixDialog','formatFixCard','formatFixSummary','formatFixItems','confirmFormatCopy','btnCancelFormatFix','btnApplyFormatFix','fontWorkspace','fontSummary','overviewContent','overviewCards','categoryNav','categorySearch','categoryState','countDone','countAttention','countOff','btnBackCategories','scanProgress','scanProgressTitle','scanProgressBar','scanProgressDetail','btnCancelScan','btnSettingsScan','ruleMode','ruleFonts','ruleSizes','ruleAlignment','ruleLine','ruleLineValue','ruleTop','ruleBottom','ruleLeft','ruleRight','reportOptions','reportOptionsCard','btnReportCancel','btnReportDownload','btnReport','formatResults','btnSettings','auditScope','configNotice','settingsPanel','settingsCard','auditOptions','btnSettingsClose','btnSettingsDefault','btnSettingsCancel','btnSettingsSave','settingsMessage','replaceProgressCard','btnDismissProgress','replaceProgress','replaceProgressTitle','replacePercent','replaceProgressBar','replaceProgressDetail','targetFont','targetFontTrigger','targetFontMenu','btnReplace','replaceConfirm','replaceSummary','btnReplaceConfirm','btnReplaceCancel','btnUndoReplace','colorName','colorOptions','btnScan','btnView','btnHighlight','btnClear','btnExport','btnRestore','btnPrev','btnNext','txtFilter','sortOrder','fontList','status','sumHost','sumFonts','sumChars','sumLocations','documentName','listCount','fontShare','detailEmpty','detailContent','selectedName','selectedMeta','fontPreview','locations','locationCounter','locationNote'];
  var els = {};
  ids.forEach(function (id) { els[id] = document.getElementById(id); });
  var themes = [['paper','纸墨绿'],['slate','青瓷蓝'],['warm','暖宣纸'],['dark','深砚夜']];
  var themeKey = 'font-audit-theme-v1';
  var currentTheme = 'paper';
  try {
    var savedTheme = window.localStorage.getItem(themeKey);
    if (themes.some(function (t) { return t[0] === savedTheme; })) currentTheme = savedTheme;
  } catch (e) {}
  function closeThemeMenu() {
    els.themeMenu.hidden = true;
    if (typeof els.btnTheme.setAttribute === 'function') els.btnTheme.setAttribute('aria-expanded', 'false');
  }
  function applyTheme(themeId, persist) {
    var found = themes.find(function (t) { return t[0] === themeId; });
    if (!found) return;
    currentTheme = found[0];
    themes.forEach(function (t) { document.body.classList.toggle('theme-' + t[0], t[0] === currentTheme); });
    els.btnTheme.title = '切换窗体皮肤（当前：' + found[1] + '）';
    if (typeof els.themeMenu.querySelectorAll === 'function') {
      var opts = els.themeMenu.querySelectorAll('[data-theme]');
      for (var i = 0; i < opts.length; i++) {
        opts[i].setAttribute('aria-checked', String(opts[i].getAttribute('data-theme') === currentTheme));
      }
    }
    if (persist) {
      try { window.localStorage.setItem(themeKey, currentTheme); } catch (e) {}
    }
  }
  applyTheme(currentTheme, false);
  closeThemeMenu();
  els.btnTheme.addEventListener('click', function () {
    var opening = els.themeMenu.hidden;
    els.themeMenu.hidden = !opening;
    if (typeof els.btnTheme.setAttribute === 'function') els.btnTheme.setAttribute('aria-expanded', String(opening));
  });
  els.themeMenu.addEventListener('click', function (event) {
    var option = event.target.closest('[data-theme]');
    if (!option) return;
    applyTheme(option.getAttribute('data-theme'), true);
    closeThemeMenu();
  });
  function selectSettingsTab(tab) {
    var panes = {checks: els.tabChecks, global: els.tabGlobal, roles: els.tabRoles};
    if (!panes[tab]) tab = 'checks';
    Object.keys(panes).forEach(function (k) { panes[k].hidden = k !== tab; });
    if (typeof els.settingsTabs.querySelectorAll === 'function') {
      var tabs = els.settingsTabs.querySelectorAll('[data-settings-tab]');
      for (var i = 0; i < tabs.length; i++) {
        tabs[i].setAttribute('aria-selected', String(tabs[i].getAttribute('data-settings-tab') === tab));
      }
    }
  }
  els.settingsTabs.addEventListener('click', function (event) {
    var tab = event.target.closest('[data-settings-tab]');
    if (tab) selectSettingsTab(tab.getAttribute('data-settings-tab'));
  });
  document.getElementById('pluginVersion').textContent = window.FontAudit && window.FontAudit.VERSION ? 'v' + window.FontAudit.VERSION : '版本未知';
  var model=window.AuditModel,reviewModel=window.WordReviewRules;
  var reviewTemplate=reviewModel.normalize({}),draftTemplate=null,editingRole='body',reviewResult=null,reviewOverrides={},reviewSelection={},formatFixToken=null;
  var templatesKey='font-audit-review-templates-v1';
  var activeAudit='overview', resultQuery='', resultOrder='count', resultPage=0, cancelScan=false, scanStarted=0, session=null, configChanged=false, resultStale='';
  var ruleInput={mode:'distribution'}, rules=model.parseRules(ruleInput);
  var configKey = 'font-audit-settings-v1';
  var config = {font: true}, draft = null, formatResult = null, reportSnapshot = null;
  var auditKeys = ['paragraphRoles','fakeIndent','mixedFormatting','tableFormatting','scriptFonts','font','size','color','emphasis','spacing','alignment','lineSpacing','paragraphSpacing','indent','empty','paper','margins','sections','header','pageNumber','author','metadata','comments','revisions','hidden','links'];
  function enabledCount() {return auditKeys.filter(function(k){return config[k];}).length;}
  try {
    var stored = JSON.parse(window.localStorage.getItem(configKey));
    if (stored && stored.version === 1) {auditKeys.forEach(function(k){if(typeof stored[k] === 'boolean') config[k]=stored[k];});if(stored.rules){try{rules=model.parseRules(stored.rules);ruleInput=stored.rules;}catch(ignore){}}if(stored.reviewTemplate){try{reviewTemplate=reviewModel.normalize(stored.reviewTemplate);}catch(ignore){}}}
  } catch (e) {}
  var auditGroups = [
    ['字体与字符', [['font','字体',true],['size','字号'],['color','文字颜色'],['emphasis','粗体 / 斜体 / 下划线'],['spacing','字符间距']]],
    ['段落', [['alignment','对齐方式'],['lineSpacing','行距'],['paragraphSpacing','段前 / 段后'],['indent','首行 / 悬挂 / 左右缩进'],['empty','空段落']]],
    ['页面与分节', [['paper','纸张尺寸与方向'],['margins','页边距'],['sections','分节设置']]],
    ['页眉页脚与页码', [['header','页眉 / 页脚'],['pageNumber','页码字段与编号']]],
    ['文档信息', [['author','作者 / 最后保存者'],['metadata','标题 / 主题等元信息']]],
    ['结构与角色', [['paragraphRoles','段落角色与规范'],['fakeIndent','伪缩进'],['mixedFormatting','段内混排'],['tableFormatting','表格格式规范'],['scriptFonts','中西文字体']]],
    ['清理检查', [['comments','批注'],['revisions','修订'],['hidden','隐藏文字'],['links','超链接']]]
  ];
  function renderScope() {
    els.auditScope.textContent = enabledCount() ? '已启用 '+enabledCount()+' 项审计 · 设置 →' : '未启用审计 · 设置 →';
    els.configNotice.hidden=!configChanged&&!resultStale;
    if(resultStale){els.configNotice.textContent=resultStale;renderNavigation();return;}
    if(configChanged)els.configNotice.textContent='配置已变更，当前结果来自旧配置；重新扫描后应用。导出报告仍使用扫描时配置。';
    renderNavigation();
  }
  function checkState(key){
    var check=session?session.checks.find(function(c){return c.key===key;}):{key:key,enabled:!!config[key]};
    if(!config[key])return '未启用';
    if(!check.enabled)return '待扫描';
    if(resultStale)return '已过期';
    return session?model.status(check,state.result,formatResult):'待扫描';
  }
  function hasMismatch(key){
    if(!session)return false;
    if(key==='font')return state.result&&state.result.fonts.some(function(f){return model.judge('font',f,session.rules)==='不符合';});
    var item=formatResult&&formatResult.items.find(function(i){return i.key===key;});
    return item&&item.rows.some(function(row){return model.judge(key,row,session.rules)==='不符合';});
  }
  function renderNavigation(){
    if(activeAudit!=='overview'&&!config[activeAudit]){activeAudit='overview';resultQuery='';resultPage=0;els.formatResults.hidden=true;}
    var done=0,attention=0,off=0,query=els.categorySearch.value.trim().toLowerCase(),filter=els.categoryState.value||'all';
    var entries=auditKeys.map(function(key){var status=checkState(key),fail=hasMismatch(key);if(status==='未启用')off++;else if(status==='已完成'&&!fail)done++;else attention++;return {key:key,name:auditName(key),status:status,fail:fail};});
    els.countDone.textContent=done;els.countAttention.textContent=attention;els.countOff.textContent=off;
    if(filter==='off'){filter='all';els.categoryState.value='all';}
    var visible=entries.filter(function(e){return !!config[e.key]&&e.name.toLowerCase().indexOf(query)>=0&&(filter==='all'||filter==='off'&&e.status==='未启用'||filter==='done'&&e.status==='已完成'&&!e.fail||filter==='attention'&&e.status!=='未启用'&&(e.status!=='已完成'||e.fail));});
    els.categoryNav.innerHTML='<button type="button" class="category-button" data-audit-nav="overview" aria-current="'+(activeAudit==='overview')+'"><strong>检查概览</strong><small>已启用项目</small></button>'+visible.map(function(e){return '<button type="button" class="category-button" data-audit-nav="'+e.key+'" aria-current="'+(activeAudit===e.key)+'"><strong>'+escapeHtml(e.name)+'</strong><small>'+ (e.fail?'不符合规范':e.status)+'</small></button>';}).join('')+(visible.length?'':'<p class="muted">没有匹配项目。</p>');
    els.overviewCards.innerHTML=entries.filter(function(e){return !!config[e.key];}).map(function(e){return '<button type="button" class="overview-card" data-audit-nav="'+e.key+'"><span class="badge '+(e.fail?'fail':e.status==='已完成'?'':'attention')+'">'+(e.fail?'不符合规范':e.status)+'</span><strong>'+escapeHtml(e.name)+'</strong><small>'+ (e.key==='font'&&state.result?state.result.fonts.length+' 种字体':e.status==='待扫描'?'扫描后查看分布与位置':'查看结果与读取范围')+' →</small></button>';}).join('')||'<div class="empty">尚未启用审计内容，请从右上角设置开始。</div>';
    els.fontWorkspace.hidden=activeAudit!=='font';els.fontSummary.hidden=activeAudit!=='font';els.overviewContent.hidden=activeAudit!=='overview';
    els.btnBackCategories.hidden=false;
    els.btnBackCategories.textContent='← 返回审计分类';
  }
  function chooseAudit(key){if(key!=='overview'&&!config[key])return;activeAudit=key;resultQuery='';resultPage=0;renderNavigation();renderFormats();var layout=document.querySelector&&document.querySelector('.audit-layout');if(layout)layout.classList.add('category-open');}
  function categoryClick(event){var button=event.target.closest('[data-audit-nav]');if(button)chooseAudit(button.getAttribute('data-audit-nav'));}
  els.categoryNav.addEventListener('click',categoryClick);els.overviewCards.addEventListener('click',categoryClick);
  els.categorySearch.addEventListener('input',renderNavigation);els.categoryState.addEventListener('change',renderNavigation);
  els.btnBackCategories.addEventListener('click',function(){var layout=document.querySelector&&document.querySelector('.audit-layout');if(layout)layout.classList.remove('category-open');});
  if(document.addEventListener)document.addEventListener('click',function(event){var button=event.target.closest('[data-state-filter]');if(button){if(button.getAttribute('data-state-filter')==='off'){openSettings();return;}els.categoryState.value=button.getAttribute('data-state-filter');var layout=document.querySelector('.audit-layout');if(layout)layout.classList.remove('category-open');renderNavigation();}});
  function renderSettings() {
    els.auditOptions.innerHTML = auditGroups.map(function (group) {
      return '<fieldset class="audit-group"><legend>' + group[0] + '</legend>' + group[1].map(function (item) {
        return '<label class="audit-option' + '' + '"><input type="checkbox" data-audit="' + item[0] + '"' + (draft[item[0]] ? ' checked' : '') + '><span>' + item[1] + '</span><small>' + '扫描后确认支持' + '</small></label>';
      }).join('') + '</fieldset>';
    }).join('');
  }
  var settingsReturn = null;
  function openSettings() {
    if (state.busy) return;
    settingsReturn = document.activeElement;
    closeTargetMenu();
    closeThemeMenu();
    selectSettingsTab('checks');
    draft = Object.assign({},config);draftTemplate=reviewModel.normalize(reviewTemplate);renderSettings();fillRuleInputs(ruleInput);fillTemplateInputs();renderTemplateOptions();
    els.settingsMessage.textContent = '新增审计仅支持文字；完整检查耗时较长。未填写规范的项目仅统计。';
    els.settingsPanel.hidden = false;
    if (els.settingsCard.focus) els.settingsCard.focus();
  }
  function closeSettings() {
    els.settingsPanel.hidden = true; draft = null;
    if (settingsReturn && settingsReturn.focus) settingsReturn.focus();
  }
  els.btnSettings.addEventListener('click', openSettings);
  els.auditScope.addEventListener('click', openSettings);
  els.btnSettingsClose.addEventListener('click', closeSettings);
  els.btnSettingsCancel.addEventListener('click', closeSettings);
  els.btnSettingsDefault.addEventListener('click', function () {draft = model.preset('font');draftTemplate=reviewModel.normalize({});fillRuleInputs({mode:'distribution'});fillTemplateInputs();renderSettings();});
  if(document.addEventListener)document.addEventListener('click',function(event){var button=event.target.closest('[data-preset]');if(button&&draft){draft=model.preset(button.getAttribute('data-preset'));renderSettings();}});
  els.auditOptions.addEventListener('change', function (event) {
    var key=event.target.getAttribute('data-audit'); if (draft && auditKeys.indexOf(key)>=0) draft[key] = event.target.checked;
  });
  var ruleBindings={mode:'ruleMode',fonts:'ruleFonts',sizes:'ruleSizes',alignment:'ruleAlignment',lineRule:'ruleLine',lineValue:'ruleLineValue',TopMargin:'ruleTop',BottomMargin:'ruleBottom',LeftMargin:'ruleLeft',RightMargin:'ruleRight'};
  function fillRuleInputs(input){Object.keys(ruleBindings).forEach(function(k){els[ruleBindings[k]].value=input[k]==null?(k==='mode'?'distribution':''):input[k];});}
  function saveSettings(andScan){
    var input={};Object.keys(ruleBindings).forEach(function(k){input[k]=els[ruleBindings[k]].value;});
    var parsed,prepared;try{parsed=model.parseRules(input);prepared=readTemplateDraft(input);}catch(e){els.settingsMessage.textContent=e.message;return;}
    if(!auditKeys.some(function(k){return draft[k];})&&andScan){els.settingsMessage.textContent='请至少启用一项审计。';return;}
    try{window.localStorage.setItem(configKey,JSON.stringify(Object.assign({version:1,rules:input,reviewTemplate:prepared},draft)));}catch(e){els.settingsMessage.textContent='无法保存本机设置，请检查存储权限后重试。';return;}
    var changed=auditKeys.some(function(k){return !!config[k]!==!!draft[k];})||JSON.stringify(rules)!==JSON.stringify(parsed)||JSON.stringify(reviewTemplate)!==JSON.stringify(prepared);
    config=Object.assign({},draft);ruleInput=input;rules=parsed;reviewTemplate=prepared;if(changed&&session)configChanged=true;
    closeSettings();renderScope();controls();status(changed?'设置已保存，重新扫描后应用。':'设置已保存。','success');
    if(andScan)return scan();
  }
  els.btnSettingsSave.addEventListener('click',function(){saveSettings(false);});
  els.btnSettingsScan.addEventListener('click',function(){return saveSettings(true);});
  var roleBindings={cnFonts:'roleCnFonts',enFonts:'roleEnFonts',sizes:'roleSizes',alignment:'roleAlignment',lineRule:'roleLine',lineValue:'roleLineValue',indentChars:'roleIndentChars',firstLinePt:'roleFirstLine',spaceBefore:'roleBefore',spaceAfter:'roleAfter'};
  function fillRoleInputs(role){editingRole=role;els.roleSelect.value=role;var values=draftTemplate.roles[role]||{};Object.keys(roleBindings).forEach(function(k){var value=values[k];els[roleBindings[k]].value=Array.isArray(value)?value.join(', '):value==null?'':value;});}
  function saveRoleDraft(){var candidate=JSON.parse(JSON.stringify(draftTemplate)),values={};Object.keys(roleBindings).forEach(function(k){values[k]=els[roleBindings[k]].value;});candidate.roles[editingRole]=values;draftTemplate=reviewModel.normalize(candidate);}
  function fillTemplateInputs(){els.templateName.value=draftTemplate.name;els.templateFirstRow.checked=draftTemplate.firstRowHeader;els.templateStyleRoles.value=Object.keys(draftTemplate.styleRoles).map(function(k){return k+'='+draftTemplate.styleRoles[k];}).join('\n');fillRoleInputs('body');}
  function readTemplateDraft(globalInput){
    saveRoleDraft();var candidate=JSON.parse(JSON.stringify(draftTemplate));candidate.checks=Object.assign({},draft);candidate.name=els.templateName.value;candidate.mode=globalInput.mode;candidate.global=globalInput;candidate.firstRowHeader=els.templateFirstRow.checked;candidate.styleRoles={};
    els.templateStyleRoles.value.split(/\r?\n/).forEach(function(line){if(!line.trim())return;var at=line.lastIndexOf('=');if(at<1)throw Error('样式映射请使用“样式名=角色”');var name=line.slice(0,at).trim(),role=line.slice(at+1).trim();Object.keys(reviewModel.roles).forEach(function(k){if(reviewModel.roles[k]===role)role=k;});if(['__proto__','prototype','constructor'].indexOf(name)>=0)throw Error('样式名无效');candidate.styleRoles[name]=role;});
    return reviewModel.normalize(candidate);
  }
  function globalInputs(){var input={};Object.keys(ruleBindings).forEach(function(k){input[k]=els[ruleBindings[k]].value;});model.parseRules(input);return input;}
  function savedTemplates(){var raw=JSON.parse(window.localStorage.getItem(templatesKey)||'[]');if(!Array.isArray(raw)||raw.length>30)throw Error('本机模板列表无效');return raw.map(reviewModel.normalize);}
  function renderTemplateOptions(){try{els.templateSelect.innerHTML='<option value="">选择本机模板</option>'+savedTemplates().map(function(t,i){return '<option value="'+i+'">'+escapeHtml(t.name)+'</option>';}).join('');}catch(e){els.settingsMessage.textContent=e.message;}}
  function templateAction(task){try{task();}catch(e){els.settingsMessage.textContent=e.message||String(e);}}
  function downloadText(text,name,type){var blob=new Blob([text],{type:type||'application/json;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url);},1500);}
  els.roleSelect.addEventListener('change',function(){var next=els.roleSelect.value;templateAction(function(){saveRoleDraft();fillRoleInputs(next);});if(editingRole!==next)els.roleSelect.value=editingRole;});
  els.btnSaveTemplate.addEventListener('click',function(){templateAction(function(){var t=readTemplateDraft(globalInputs()),templates=savedTemplates().filter(function(p){return p.name!==t.name;});if(templates.length>=30)throw Error('最多保存 30 个模板');templates.push(t);window.localStorage.setItem(templatesKey,JSON.stringify(templates));renderTemplateOptions();els.settingsMessage.textContent='模板已保存到本机；点击“保存”或“保存并扫描”应用当前设置。';});});
  els.btnLoadTemplate.addEventListener('click',function(){templateAction(function(){if(els.templateSelect.value==='')throw Error('请先选择模板');var t=savedTemplates()[Number(els.templateSelect.value)];if(!t)throw Error('模板不存在');draftTemplate=t;if(Object.keys(t.checks).length){draft=model.preset('font');Object.keys(t.checks).forEach(function(k){draft[k]=t.checks[k];});renderSettings();}fillRuleInputs(Object.assign({mode:t.mode},t.global));fillTemplateInputs();els.settingsMessage.textContent='模板已载入，保存设置后应用。';});});
  els.btnExportTemplate.addEventListener('click',function(){templateAction(function(){var t=readTemplateDraft(globalInputs());downloadText(reviewModel.exportTemplate(t),t.name.replace(/[\\/:*?"<>|]/g,'_')+'.json');els.settingsMessage.textContent='已发起模板下载，文件仅含规则。';});});
  els.btnImportTemplate.addEventListener('click',function(){if(els.templateFile.click)els.templateFile.click();});
  els.templateFile.addEventListener('change',async function(){try{var file=els.templateFile.files&&els.templateFile.files[0];if(!file)return;if(file.size>128000)throw Error('模板文件不能超过 128 KB');var text=typeof file.text==='function'?await file.text():await new Promise(function(resolve,reject){var reader=new FileReader();reader.onload=function(){resolve(reader.result);};reader.onerror=reject;reader.readAsText(file);});var t=reviewModel.importTemplate(text);model.parseRules(t.global);draftTemplate=t;if(Object.keys(t.checks).length){draft=model.preset('font');Object.keys(t.checks).forEach(function(k){draft[k]=t.checks[k];});renderSettings();}fillRuleInputs(Object.assign({mode:t.mode},t.global));fillTemplateInputs();els.settingsMessage.textContent='模板已导入，检查规则并保存后应用。';}catch(e){els.settingsMessage.textContent=e.message||'模板导入失败';}finally{els.templateFile.value='';}});
  renderScope();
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
    els.btnScan.disabled = state.busy || !enabledCount();
    els.btnSettings.disabled = state.busy;
    els.auditScope.disabled = state.busy;
    els.btnView.disabled = state.busy || !state.result;
    els.btnUndoFormat.disabled=state.busy;els.btnExportFormatBackup.disabled=state.busy;
    els.reviewActions.hidden=!reviewResult;var selectedCount=Object.keys(reviewSelection).filter(function(k){return reviewSelection[k];}).length;els.reviewSelectionCount.textContent='已选 '+selectedCount+' 项修复';els.btnPreviewSelected.disabled=state.busy||!selectedCount||!!resultStale||configChanged;
    els.btnReport.disabled = state.busy || !reportSnapshot;
    els.btnExport.disabled = state.busy || !state.result || !state.result.fonts.length;
    els.btnHighlight.disabled = state.busy || !!resultStale || !font || state.result.host !== 'wps';
    els.btnHighlight.title = state.result && state.result.host !== 'wps' ? '表格与演示标记尚未经过实机验证，请使用定位' : '备份原高亮色后使用所选颜色标记，并验证宿主颜色';
    els.btnReplace.disabled = state.busy || !!resultStale || !font || state.result.host !== 'wps' || !els.targetFont.value.trim() || !state.result.fonts.some(function (item) {return item.name === els.targetFont.value && item.name !== state.selected;});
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
    renderNavigation();
    document.body.classList.toggle('is-busy', state.busy);
  }
  async function action(task) {
    if (state.busy) return;
    state.busy = true; controls();
    try { await task(); }
    catch (e) { var message=e&&e.message?e.message:String(e);if(/已切换|正文已编辑|正文已变化|文档发生变化/.test(message)){resultStale='文档已切换或正文变化，当前结果已过期，请重新扫描。';reportSnapshot=null;renderScope();}status(message,'error'); }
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
      var judgement=model.judge('font',f,session&&session.rules);
      return '<button class="font-item' + (f.name === state.selected ? ' selected' : '') + '" data-font="' + escapeHtml(f.name) + '" aria-pressed="' + (f.name === state.selected) + '"><span class="font-top"><strong title="' + escapeHtml(f.name) + '">' + escapeHtml(f.name) + '</strong><span>' + share.toFixed(1) + '%</span></span><span class="font-bottom"><span>' + number(f.characters) + ' 字符</span><span>' + number(f.occurrences) + ' 处</span></span><span class="distribution"><i style="width:' + share.toFixed(2) + '%"></i></span>'+(judgement==='仅统计'?'':'<small class="font-judgement">'+judgement+'</small>')+'</button>';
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
    els.selectedMeta.textContent = number(font.characters) + ' 个字符 · ' + number(font.occurrences) + ' 处连续片段 · '+model.judge('font',font,session&&session.rules);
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
    renderScope();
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
  function updateScanProgress(label,percent){
    els.scanProgressTitle.textContent=label;
    if(percent==null){if(els.scanProgressBar.removeAttribute)els.scanProgressBar.removeAttribute('value');}
    else els.scanProgressBar.value=percent;
    els.scanProgressDetail.textContent='已用时 '+Math.floor((Date.now()-scanStarted)/1000)+' 秒 · 可取消；请保持文档不变。';
  }
  els.btnCancelScan.addEventListener('click',function(){cancelScan=true;els.btnCancelScan.disabled=true;els.scanProgressDetail.textContent='正在等待安全检查点停止…';});
  function captureReport(error){
    if(!state.result&&(!formatResult||!formatResult.items.length))return;
    reportSnapshot=JSON.parse(JSON.stringify({documentName:formatResult?formatResult.documentName:state.result.documentName,scannedAt:session.scannedAt||(session.scannedAt=new Date().toLocaleString('zh-CN')),version:window.FontAudit.VERSION,fonts:state.result,formats:formatResult,checks:session.checks,rules:session.rules,incomplete:error||'',reviewSummary:reviewResult?{summary:reviewResult.summary,coverage:reviewResult.coverage,template:session.reviewTemplate,overrides:reviewOverrides}:null}));
  }
  async function refreshScan() {
    if(!enabledCount()){status('请先在设置中启用审计内容。');return;}
    hideProgress();els.replaceConfirm.hidden=true;
    cancelScan=false;scanStarted=Date.now();els.scanProgress.hidden=false;els.btnCancelScan.disabled=false;
    reportSnapshot=null;formatResult=null;reviewResult=null;reviewOverrides={};reviewSelection={};formatFixToken=null;els.formatFixDialog.hidden=true;configChanged=false;resultStale='';
    state.result=null;state.selected='';state.position=-1;
    session={checks:auditKeys.map(function(key){return {key:key,name:auditName(key),enabled:!!config[key]};}),rules:JSON.parse(JSON.stringify(rules)),reviewTemplate:reviewModel.normalize(reviewTemplate)};
    els.fontList.innerHTML='<div class="empty">正在读取文档字体…</div>';
    ['sumFonts','sumChars','sumLocations'].forEach(function(id){els[id].textContent='—';});
    renderDetail();renderFormats();renderNavigation();status('正在扫描，请保持当前文档不变…','busy');
    var timer=setInterval(function(){els.scanProgressDetail.textContent='已用时 '+Math.floor((Date.now()-scanStarted)/1000)+' 秒'+(cancelScan?' · 正在等待安全检查点停止…':' · 请保持文档不变。');},1000);
    function stopCheck(){if(cancelScan){var e=Error('扫描已取消');e.code='CANCELLED';throw e;}}
    try{
      if(config.font){updateScanProgress('正在读取字体',null);var result=await window.FontAudit.scan({shouldCancel:function(){return cancelScan;},onProgress:function(p){stopCheck();updateScanProgress(p.phase==='chunk'?'正在读取字体：'+number(p.scanned)+' / '+number(p.total):'正在读取字体',p.phase==='chunk'&&p.total?Math.min(100,p.scanned/p.total*100):null);}});applyResult(result);}
      else{els.documentName.textContent='正在检查文档格式';els.sumHost.textContent='WPS 文字';els.listCount.textContent='未检查';els.fontList.innerHTML='<div class="empty">字体审计未启用。</div>';renderDetail();}
      stopCheck();
      var standard={};auditKeys.forEach(function(k){if(k!=='font'&&reviewModel.keys.indexOf(k)<0&&config[k])standard[k]=true;});if(Object.keys(standard).length){updateScanProgress('正在读取其他格式',null);formatResult=await window.DocumentAudit.scan(standard,function(message){updateScanProgress(message,null);},{shouldCancel:function(){return cancelScan;},requireFontSnapshot:!!state.result});}
      if(reviewModel.keys.some(function(k){return config[k];})){updateScanProgress('正在进行结构与角色审查',null);reviewResult=await window.DocumentReview.scan(config,session.reviewTemplate,{shouldCancel:function(){return cancelScan;},requireFontSnapshot:!!state.result,requireFormatSnapshot:!!formatResult&&formatResult.items.length>0,onProgress:function(message){updateScanProgress(message,null);}});mergeReviewResult();}
      stopCheck();captureReport();
      var enabledKeys=auditKeys.filter(function(k){return config[k];});
      if(activeAudit==='overview'&&enabledKeys.length===1){activeAudit=enabledKeys[0];renderNavigation();renderFormats();}
      if(formatResult)els.documentName.textContent=formatResult.documentName;
      status(state.result&&state.result.warnings.length?state.result.warnings.join(' '):'扫描完成。按分类查看结果；未配置规范的项目仅统计。','success');
      return true;
    }catch(e){
      if(e.code==='DOCUMENT_CHANGED'){state.result=null;formatResult=null;reportSnapshot=null;resultStale='扫描期间文档变化，结果已丢弃，请重新扫描。';}
      else{if(e.partialResult)formatResult=e.partialResult;captureReport(e.message||String(e));}
      status((e.message||String(e))+(reportSnapshot?'。已完成分类已保留，可导出带未完成说明的报告。':'。请重新扫描。'),'error');
      if(!state.result)els.fontList.innerHTML='<div class="empty">字体扫描未完成，请重试。</div>';
      return false;
    }finally{clearInterval(timer);els.scanProgress.hidden=true;renderDetail();renderFormats();renderScope();}
  }
  function auditName(key) {
    var name=key; auditGroups.forEach(function(group){group[1].forEach(function(item){if(item[0]===key)name=item[1];});}); return name;
  }
  function mergeReviewResult(){if(!reviewResult)return;if(!formatResult)formatResult={documentName:reviewResult.documentName,items:[]};formatResult.items=formatResult.items.filter(function(i){return reviewModel.keys.indexOf(i.key)<0;}).concat(reviewResult.items);}
  function roleSelectHtml(id,current){return '<select data-review-role="'+escapeHtml(id)+'" aria-label="人工确认段落角色"><option value="">保持自动识别</option>'+Object.keys(reviewModel.roles).filter(function(k){return k!=='suspect';}).map(function(k){return '<option value="'+k+'"'+(reviewOverrides[id]===k?' selected':'')+'>'+escapeHtml(reviewModel.roles[k])+'</option>';}).join('')+'</select>';}
  function reviewRowHtml(row){
    if(row.review){var issue=row.review;return '<div class="review-label">'+escapeHtml(issue.where)+' · '+escapeHtml(issue.roleLabel)+'</div><div class="issue-values"><div><small>当前</small>'+escapeHtml(issue.current)+'</div><div><small>目标 / 建议</small>'+escapeHtml(issue.expected)+'</div></div>'+(issue.repairable?'<div class="review-item-actions"><label class="review-check"><input type="checkbox" data-review-select="'+escapeHtml(issue.id)+'"'+(reviewSelection[issue.id]?' checked':'')+'>加入选中修复</label><button type="button" data-preview-review="'+escapeHtml(issue.id)+'">预览此项修复</button></div>':'<small class="muted">'+(issue.status==='符合'?'符合已配置的这一项规则':'仅检查 / 人工复核；不自动删除文字或处理不确定角色')+'</small>');}
    return row.paragraphId?'<div class="issue-role"><span>角色：'+escapeHtml(reviewModel.roles[row.role]||'—')+'</span>'+roleSelectHtml(row.paragraphId,row.role)+'</div>':'';
  }
  function renderFormats() {
    els.formatResults.hidden=activeAudit==='overview'||activeAudit==='font';
    if(els.formatResults.hidden)return;
    var item=formatResult&&formatResult.items.find(function(i){return i.key===activeAudit;});
    var stateLabel=checkState(activeAudit);
    if(!item){els.formatResults.innerHTML='<div class="section-heading"><h2>'+escapeHtml(auditName(activeAudit))+'</h2><span>'+stateLabel+'</span></div><div class="empty">'+(stateLabel==='未启用'?'请在设置中启用此项目，保存并扫描。':'扫描完成后在此查看结果。')+'</div>';return;}
    var entries=item.rows.map(function(row,index){return {row:row,index:index,judge:model.judge(item.key,row,session&&session.rules)};}).filter(function(e){return (model.pretty(item.key,e.row)+' '+e.judge).toLowerCase().indexOf(resultQuery.toLowerCase())>=0;});
    entries.sort(function(a,b){return resultOrder==='name'?model.pretty(item.key,a.row).localeCompare(model.pretty(item.key,b.row)):(resultOrder==='attention'?({不符合:0,待复核:1,仅统计:2,符合:3}[a.judge]-{不符合:0,待复核:1,仅统计:2,符合:3}[b.judge])||b.row.count-a.row.count:b.row.count-a.row.count);});
    var pages=Math.max(1,Math.ceil(entries.length/20));resultPage=Math.min(resultPage,pages-1);
    els.formatResults.innerHTML='<div class="section-heading"><h2>'+escapeHtml(auditName(item.key))+'</h2><span>'+stateLabel+'</span></div><p class="muted format-summary-line">'+escapeHtml(model.ruleSummary(session&&session.rules))+' · 数量为片段 / 项目数，位置最多保留前 100 处。</p>'+(['部分完成','无法读取','未完成'].indexOf(stateLabel)>=0?'<p class="config-notice">部分内容无法读取，不可据此断言不存在问题。</p>':stateLabel==='待复核'?'<p class="config-notice">存在需人工确认的项目，不代表这些差异都是错误。</p>':'')+'<div class="result-tools"><input id="formatSearch" type="search" aria-label="搜索格式结果" placeholder="搜索属性、格式或判断" value="'+escapeHtml(resultQuery)+'"><select id="formatOrder" aria-label="结果排序"><option value="count"'+(resultOrder==='count'?' selected':'')+'>数量 ↓</option><option value="name"'+(resultOrder==='name'?' selected':'')+'>名称</option><option value="attention"'+(resultOrder==='attention'?' selected':'')+'>待关注优先</option></select></div>'+entries.slice(resultPage*20,resultPage*20+20).map(function(entry){var row=entry.row;return '<article class="format-row"><div class="format-row-head"><span class="badge '+(entry.judge==='不符合'?'fail':entry.judge==='待复核'?'attention':'')+'">'+entry.judge+'</span><strong>'+escapeHtml(row.review?row.review.title:model.pretty(item.key,row))+'</strong><span class="format-count">'+number(row.count)+' 个片段 / 项目</span></div>'+ (reviewModel.keys.indexOf(item.key)>=0?reviewRowHtml(row):'')+'<div class="format-row-meta"><details class="raw-values"><summary>查看原始属性</summary><div>'+escapeHtml(row.value)+'</div></details><details class="position-list"><summary>位置记录（'+row.locations.length+'）</summary><div class="position-buttons">'+row.locations.map(function(loc,l){return Number.isFinite(loc.start)&&Number.isFinite(loc.end)?'<button type="button" data-format-row="'+entry.index+'" data-format-location="'+l+'">'+escapeHtml(loc.label)+'</button>':'<small>'+escapeHtml(loc.label)+'</small>';}).join('')+'</div></details></div></article>';}).join('')+(entries.length?'':'<div class="empty">'+(resultQuery?'没有匹配结果。':'本次范围内未发现项目。')+'</div>')+'<div class="result-page"><button type="button" data-result-page="-1"'+(resultPage===0?' disabled':'')+'>上一页</button><small>'+ (resultPage+1)+' / '+pages+' 页 · '+entries.length+' 项格式</small><button type="button" data-result-page="1"'+(resultPage===pages-1?' disabled':'')+'>下一页</button></div>';
  }
  els.formatResults.addEventListener('input',function(event){if(event.target.id==='formatSearch'){var cursor=event.target.selectionStart;resultQuery=event.target.value;resultPage=0;renderFormats();var input=document.getElementById('formatSearch');if(input&&input.focus){input.focus();if(input.setSelectionRange)input.setSelectionRange(cursor,cursor);}}});
  els.formatResults.addEventListener('change',function(event){if(event.target.getAttribute&&event.target.getAttribute('data-review-select')){reviewSelection[event.target.getAttribute('data-review-select')]=event.target.checked;controls();return;}if(event.target.getAttribute&&event.target.getAttribute('data-review-role')){if(state.busy||!reviewResult||resultStale)return;var id=event.target.getAttribute('data-review-role');if(event.target.value)reviewOverrides[id]=event.target.value;else delete reviewOverrides[id];reviewResult=window.DocumentReview.evaluate(session.reviewTemplate,session.checks.reduce(function(all,c){all[c.key]=c.enabled;return all;},{}),reviewOverrides);reviewSelection={};formatFixToken=null;mergeReviewResult();captureReport();renderFormats();controls();return;}if(event.target.id==='formatOrder'){resultOrder=event.target.value;resultPage=0;renderFormats();}});
  els.formatResults.addEventListener('click',function(event){var previewButton=event.target.closest('[data-preview-review]');if(previewButton)return previewReview([previewButton.getAttribute('data-preview-review')]);var page=event.target.closest('[data-result-page]');if(page){resultPage+=Number(page.getAttribute('data-result-page'));renderFormats();return;}var button=event.target.closest('[data-format-location]');if(!button||state.busy||!formatResult||resultStale)return;var item=formatResult.items.find(function(i){return i.key===activeAudit;}),loc=item.rows[Number(button.getAttribute('data-format-row'))].locations[Number(button.getAttribute('data-format-location'))];action(async function(){if(reviewModel.keys.indexOf(activeAudit)>=0)await window.DocumentReview.locate(loc);else await window.DocumentAudit.locate(loc);status('已定位：'+loc.label,'success');});});
  async function scan() {return action(refreshScan);}
  async function navigate(index) {
    if(resultStale){status(resultStale,'error');return;}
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
  async function exportReport() {
    if(state.busy || !reportSnapshot || els.btnReportDownload.disabled)return;
    els.btnReportDownload.disabled=true;
    try {
      els.reportMessage.textContent='正在打开报告保存窗口，请选择保存位置…';
      status(els.reportMessage.textContent);
      var html=window.AuditReport.build(reportSnapshot);
      var name='文档扫描报告-'+String(reportSnapshot.documentName||'未命名文档').replace(/\.(?:docx?|wps)$/i,'').replace(/[\\/:*?"<>|]/g,'_')+'.html';
      var saved=await window.AuditReport.save(html,name);
      if(saved.cancelled){els.reportMessage.textContent='已取消保存报告，可重新选择保存位置。';status(els.reportMessage.textContent);return;}
      els.reportOptions.hidden=true;
      status('报告已保存至：'+saved.path+'。请用浏览器打开，可打印为 PDF。','success');
    } catch(e){els.reportMessage.textContent='报告导出失败：'+(e.message||String(e));status(els.reportMessage.textContent,'error');}
    finally{els.btnReportDownload.disabled=false;}
  }
  els.btnReport.addEventListener('click',function(){if(!reportSnapshot||state.busy)return;els.reportMessage.textContent='点击另存为，选择保存位置。仅在文件写入并校验后显示保存成功。';els.reportOptions.hidden=false;if(els.reportOptionsCard.focus)els.reportOptionsCard.focus();});
  els.btnReportCancel.addEventListener('click',function(){els.reportOptions.hidden=true;if(els.btnReport.focus)els.btnReport.focus();});
  els.btnReportDownload.addEventListener('click',exportReport);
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
      if (!els.targetFontMenu.hidden && !(event.target && typeof event.target.closest === 'function' && event.target.closest('.font-picker'))) {
        closeTargetMenu();
      }
      if (!els.themeMenu.hidden && !(event.target && typeof event.target.closest === 'function' && event.target.closest('.theme-picker'))) {
        closeThemeMenu();
      }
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
    if(!els.formatFixDialog.hidden){if(event.key==='Escape'&&!state.busy){event.preventDefault();closeFormatFix();}if(event.key==='Tab'&&els.formatFixCard.querySelectorAll){var buttons=els.formatFixCard.querySelectorAll('button:not(:disabled),input:not(:disabled)'),firstFix=buttons[0],lastFix=buttons[buttons.length-1];if(event.shiftKey&&(document.activeElement===firstFix||document.activeElement===els.formatFixCard)){event.preventDefault();lastFix.focus();}else if(!event.shiftKey&&(document.activeElement===lastFix||document.activeElement===els.formatFixCard)){event.preventDefault();firstFix.focus();}}return;}
    if(!els.reportOptions.hidden){if(event.key==='Escape'){event.preventDefault();els.reportOptions.hidden=true;if(els.btnReport.focus)els.btnReport.focus();}if(event.key==='Tab'&&els.reportOptionsCard.querySelectorAll){var nodes=els.reportOptionsCard.querySelectorAll('button,input'),first=nodes[0],last=nodes[nodes.length-1];if(event.shiftKey&&(document.activeElement===first||document.activeElement===els.reportOptionsCard)){event.preventDefault();last.focus();}else if(!event.shiftKey&&(document.activeElement===last||document.activeElement===els.reportOptionsCard)){event.preventDefault();first.focus();}}return;}
    if (!els.settingsPanel.hidden) {
      if (event.key === 'Escape') {event.preventDefault(); closeSettings();}
      if (event.key === 'Tab' && els.settingsCard.querySelectorAll) {
        var focusable = Array.prototype.slice.call(els.settingsCard.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary')).filter(function (el) { return el.offsetParent !== null; });
        var first = focusable[0], last = focusable[focusable.length - 1];
        if (first && event.shiftKey && (document.activeElement === first || document.activeElement === els.settingsCard)) {event.preventDefault(); last.focus();}
        else if (first && !event.shiftKey && (document.activeElement === last || document.activeElement === els.settingsCard)) {event.preventDefault(); first.focus();}
      }
      return;
    }
    if (event.key === 'Escape' && !els.themeMenu.hidden) { closeThemeMenu(); return; }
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
    reportSnapshot=null;formatResult=null;reviewResult=null;reviewSelection={};formatFixToken=null;renderFormats();
    status('正在替换字体并验证结果…', 'busy');
    if (dismissProgressTimer !== null) clearTimeout(dismissProgressTimer);
    dismissProgressTimer = null;
    showReplaceProgress.writeStarted = 0;
    showReplaceProgress({phase:'prepare',percent:0,completed:0,total:0,elapsedMs:0});
    try {
      var info = await window.FontAudit.replaceFont(state.selected, els.targetFont.value.trim(), {onProgress:showReplaceProgress});
      applyResult(info.result, info.target);
      if(formatResult){formatResult=null;renderFormats();els.configNotice.hidden=false;els.configNotice.textContent='字体替换可能影响排版，请重新扫描以更新其他格式审计。';}
      els.btnDismissProgress.hidden = false;
      els.replaceProgressDetail.textContent += ' 此提示将在 2 秒后自动关闭。';
      dismissProgressTimer = setTimeout(hideProgress, 2000);
      status('已将“' + info.source + '”的 ' + info.replaced + ' 处片段替换为“' + info.target + '”。可在顶部“恢复 / 撤销”中撤销上次替换。', 'success');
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
    reportSnapshot=null;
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
  function showFormatProgress(p){showReplaceProgress(p);els.replaceProgressTitle.textContent=els.replaceProgressTitle.textContent.replace(/字体替换/g,'格式修复').replace(/替换/g,'修复').replace(/字体/g,'格式');}
  function closeFormatFix(){els.formatFixDialog.hidden=true;formatFixToken=null;}
  async function previewReview(ids){return action(async function(){if(!reviewResult||resultStale||configChanged)throw Error('请先按当前配置完成角色审查扫描');var enabled=session.checks.reduce(function(all,c){all[c.key]=c.enabled;return all;},{});var preview=await window.DocumentReview.preview(ids,session.reviewTemplate,enabled,reviewOverrides);formatFixToken=preview.token;els.formatFixSummary.textContent=preview.issues.length+' 项问题 / '+preview.entries+' 个格式范围。'+preview.backup;els.formatFixItems.innerHTML=preview.issues.map(function(i){return '<div class="fix-preview-item"><strong>'+escapeHtml(i.where)+' · '+escapeHtml(i.role)+'</strong><small>当前：'+escapeHtml(i.current)+'</small><small>目标：'+escapeHtml(i.expected)+'</small></div>';}).join('');els.confirmFormatCopy.checked=false;els.btnApplyFormatFix.disabled=true;els.formatFixDialog.hidden=false;if(els.formatFixCard.focus)els.formatFixCard.focus();status('修复预览已生成，尚未修改文档。');});}
  els.btnPreviewSelected.addEventListener('click',function(){return previewReview(Object.keys(reviewSelection).filter(function(k){return reviewSelection[k];}));});
  els.btnCancelFormatFix.addEventListener('click',closeFormatFix);
  els.confirmFormatCopy.addEventListener('change',function(){els.btnApplyFormatFix.disabled=!els.confirmFormatCopy.checked||state.busy;});
  els.btnApplyFormatFix.addEventListener('click',function(){return action(async function(){if(!formatFixToken||!els.confirmFormatCopy.checked)return;var token=formatFixToken;closeFormatFix();reportSnapshot=null;showReplaceProgress.writeStarted=0;showReplaceProgress({phase:'prepare',percent:0,completed:0,total:0,elapsedMs:0});try{var info=await window.DocumentReview.apply(token,{onProgress:showFormatProgress});els.btnDismissProgress.hidden=false;status('已修复 '+info.issues+' 项，正在重新扫描复查…','busy');var checked=await refreshScan();status(checked?'格式修复完成，已重新扫描。请查看剩余不符合项、待复核项及未覆盖范围；文档尚未自动保存。':'修复已写入，但复查未完成。请重新扫描或撤销格式修复。',checked?'success':'error');}catch(e){hideProgress();reviewResult=null;formatResult=null;state.result=null;reviewSelection={};renderDetail();renderFormats();throw e;}});});
  els.btnUndoFormat.addEventListener('click',function(){return action(async function(){reportSnapshot=null;status('正在恢复上次格式修复…','busy');await window.DocumentReview.undo();var checked=await refreshScan();status(checked?'已恢复上次格式修复的可读属性值，并完成重新扫描。':'格式已恢复，但重新扫描未完成，请重试。',checked?'success':'error');});});
  els.btnExportFormatBackup.addEventListener('click',function(){return action(async function(){var backup=await window.DocumentReview.backup();downloadText(JSON.stringify(backup,null,2),'格式恢复备份-'+Date.now()+'.json');status('已导出格式属性恢复记录；不是完整文档备份，可能包含文档路径，请妥善保管。','success');});});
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
