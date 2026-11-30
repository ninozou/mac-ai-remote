(function () {
  var connPill = document.getElementById('connPill');
  var connLabel = document.getElementById('connLabel');
  var navEndpoint = document.getElementById('navEndpoint');
  var navFailBadge = document.getElementById('navFailBadge');

  var qrImg = document.getElementById('qrImg');
  var lanUrlCode = document.getElementById('lanUrlCode');
  var espSnippet = document.getElementById('espSnippet');
  var copyUrlBtn = document.getElementById('copyUrlBtn');

  var recheckPermBtn = document.getElementById('recheckPermBtn');
  var permRow = document.getElementById('permRow');
  var permIcon = document.getElementById('permIcon');
  var permTitle = document.getElementById('permTitle');
  var keepAwakeBtn = document.getElementById('keepAwakeBtn');
  var channelList = document.getElementById('channelList');

  var statTotal = document.getElementById('statTotal');
  var statOk = document.getElementById('statOk');
  var statFail = document.getElementById('statFail');
  var clearLogBtn = document.getElementById('clearLogBtn');
  var clearPopover = document.getElementById('clearPopover');
  var clearMenuWrap = document.getElementById('clearMenuWrap');
  var enterMultiSelectBtn = document.getElementById('enterMultiSelectBtn');
  var selectBar = document.getElementById('selectBar');
  var selectCountLabel = document.getElementById('selectCountLabel');
  var selectAllBtn = document.getElementById('selectAllBtn');
  var cancelSelectBtn = document.getElementById('cancelSelectBtn');
  var deleteSelectedBtn = document.getElementById('deleteSelectedBtn');
  var appFilterBar = document.getElementById('appFilterBar');
  var streamList = document.getElementById('streamList');
  var emptyState = document.getElementById('emptyState');

  var macrosEditorGrid = document.getElementById('macrosEditorGrid');
  var saveMacrosBtn = document.getElementById('saveMacrosBtn');
  var macroSaveHint = document.getElementById('macroSaveHint');

  var SVG_OK =
    '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>';
  var SVG_FAIL =
    '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>';

  // Monochrome console-toned product icons (1.75px stroke, warm ivory / vermilion accent)
  var CHANNEL_ICONS = {
    antigravity:
      '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M5 18L12 4l7 14"/><path d="M7.5 14.5c2.8-2.2 6.2-2.2 9 0"/><circle cx="12" cy="9.5" r="1.2" fill="currentColor" stroke="none"/></svg>',
    hermes:
      '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4 13c3.5-5 8.5-7 16-7-1.5 4.5-4.2 7.2-8.5 8.2"/><path d="M6 17c3-2 6.5-2.8 11-2.5"/><path d="M4 19l4-2"/></svg>',
    gemini:
      '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c1.2 4.6 4.4 7.8 9 9-4.6 1.2-7.8 4.4-9 9-1.2-4.6-4.4-7.8-9-9 4.6-1.2 7.8-4.4 9-9z"/></svg>',
    gpt:
      '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5l6.8 3.9v7.8L12 19.1l-6.8-3.9V7.4L12 3.5z"/><circle cx="12" cy="11.3" r="2.7"/><path d="M12 3.5v5.1M18.8 7.4l-4.4 2.5M18.8 15.2l-4.4-2.5M12 19.1V14M5.2 15.2l4.4-2.5M5.2 7.4l4.4 2.5"/></svg>',
    codex:
      '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 3 20 7.5 20 16.5 12 21 4 16.5 4 7.5 12 3"/><polyline points="10 9.5 7.5 12 10 14.5"/><polyline points="14 9.5 16.5 12 14 14.5"/></svg>',
  };

  var state = {
    url: '',
    channels: [],
    prompts: [],
    keepAwake: false,
    activeChannelId: 'antigravity',
    chatgptMode: 'GPT',
    entries: [],
    pairsByApp: {
      antigravity: [],
      hermes: [],
      gemini: [],
      gpt: [],
      codex: [],
    },
    messagePairs: [],
    filter: 'pairs', // 'pairs' | 'all' | 'failed'
    appFilter: 'all', // 'all' | 'antigravity' | 'hermes' | 'gemini' | 'gpt' | 'codex'
    section: 'logs',
    selectMode: false,
    selectedIds: {},
  };

  function formatDateTime(iso) {
    try {
      var d = new Date(iso);
      var mm = String(d.getMonth() + 1).padStart(2, '0');
      var dd = String(d.getDate()).padStart(2, '0');
      var hh = String(d.getHours()).padStart(2, '0');
      var mi = String(d.getMinutes()).padStart(2, '0');
      var ss = String(d.getSeconds()).padStart(2, '0');
      return mm + '-' + dd + ' ' + hh + ':' + mi + ':' + ss;
    } catch (e) {
      return '-- --:--:--';
    }
  }

  function resolveEntryAppKey(entry) {
    if (entry.appKey) return entry.appKey;
    if (entry.channelId === 'chatgpt') {
      return entry.channelName === 'Codex' ? 'codex' : 'gpt';
    }
    return entry.channelId || 'antigravity';
  }

  function updateStats(stats) {
    if (!stats) return;
    statTotal.textContent = String(stats.total || 0);
    statOk.textContent = String(stats.okCount || 0);
    statFail.textContent = String(stats.failCount || 0);

    if (navFailBadge) {
      var fails = stats.failCount || 0;
      navFailBadge.textContent = String(fails);
      navFailBadge.hidden = fails === 0;
    }

    var n = stats.remoteClients || 0;
    if (n > 0) {
      connPill.classList.add('connected');
      connLabel.textContent = '已连接 ' + n + ' 台设备';
    } else {
      connPill.classList.remove('connected');
      connLabel.textContent = '等待手机连接';
    }
  }

  function updateAppPillCounts() {
    if (!appFilterBar) return;
    var pills = appFilterBar.querySelectorAll('.app-pill');
    var names = {
      all: '全部软件',
      antigravity: 'Antigravity',
      hermes: 'Hermes',
      gemini: 'Gemini',
      gpt: 'GPT',
      codex: 'Codex',
    };

    for (var i = 0; i < pills.length; i++) {
      var pill = pills[i];
      var key = pill.getAttribute('data-app');
      var count = 0;
      if (state.filter === 'pairs') {
        if (key === 'all') {
          count = (state.messagePairs || []).length;
        } else {
          count = ((state.pairsByApp && state.pairsByApp[key]) || []).length;
        }
      } else {
        var base = state.filter === 'failed'
          ? state.entries.filter(function (e) { return !e.ok; })
          : state.entries;
        count = key === 'all'
          ? base.length
          : base.filter(function (e) { return resolveEntryAppKey(e) === key; }).length;
      }

      pill.classList.toggle('active', key === state.appFilter);
      pill.innerHTML =
        '<span>' +
        names[key] +
        '</span>' +
        (count > 0 ? '<span class="app-pill-count">' + count + '</span>' : '');
    }
  }

  function renderPermission(acc) {
    permRow.classList.remove('is-ok', 'is-warn');
    if (acc && acc.granted) {
      permRow.classList.add('is-ok');
      permIcon.style.color = 'var(--ok)';
      permIcon.innerHTML = SVG_OK;
      permTitle.textContent = '辅助功能权限正常';
    } else {
      permRow.classList.add('is-warn');
      permIcon.style.color = 'var(--fail)';
      permIcon.innerHTML = SVG_FAIL;
      permTitle.textContent = '尚未开启辅助功能权限';
    }
  }

  function renderKeepAwake(active) {
    state.keepAwake = Boolean(active);
    if (keepAwakeBtn) {
      keepAwakeBtn.setAttribute('aria-checked', state.keepAwake ? 'true' : 'false');
    }
  }

  function renderChannels() {
    channelList.innerHTML = '';

    state.channels.forEach(function (ch) {
      var isActive = ch.id === state.activeChannelId;
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'ch-card' + (isActive ? ' active' : '');

      var iconKey = ch.id === 'chatgpt' ? (state.chatgptMode === 'Codex' ? 'codex' : 'gpt') : ch.id;
      var iconSvg = CHANNEL_ICONS[iconKey] || CHANNEL_ICONS.antigravity;
      var chTitle = ch.id === 'chatgpt' ? state.chatgptMode : ch.name;
      var chSub = ch.profileDirectory
        ? 'Chrome · ' + ch.profileDirectory
        : (ch.id === 'chatgpt' ? 'ChatGPT (' + state.chatgptMode + ')' : ch.appName);

      card.innerHTML =
        '<div class="ch-card-top">' +
          '<span class="ch-icon-well" aria-hidden="true">' + iconSvg + '</span>' +
          '<span class="ch-state-pill"><span class="ch-dot"></span><span>' + (isActive ? '当前' : '待命') + '</span></span>' +
        '</div>' +
        '<div class="ch-card-info">' +
          '<span class="ch-name"></span>' +
          '<span class="ch-app"></span>' +
        '</div>';

      card.querySelector('.ch-name').textContent = chTitle;
      card.querySelector('.ch-app').textContent = chSub;
      card.addEventListener('click', function () {
        fetch('/api/cmd', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'switch_channel', channelId: ch.id, _source: '控制台' }),
        });
      });
      channelList.appendChild(card);
    });
  }

  function renderMacrosEditor() {
    if (!macrosEditorGrid) return;
    macrosEditorGrid.innerHTML = '';
    state.prompts.forEach(function (p, idx) {
      var card = document.createElement('div');
      card.className = 'macro-card';

      var head = document.createElement('div');
      head.className = 'macro-card-head';
      head.innerHTML =
        '<span>SLOT #' + (idx + 1) + '</span>' +
        '<span>' + (p.type === 'action' ? '系统动作: ' + p.action : '快捷文本') + '</span>';
      card.appendChild(head);

      var labelField = document.createElement('div');
      labelField.className = 'macro-field';
      labelField.innerHTML = '<label>按钮显示名称</label>';
      var labelInput = document.createElement('input');
      labelInput.value = p.label || '';
      labelInput.setAttribute('data-idx', String(idx));
      labelInput.setAttribute('data-field', 'label');
      labelField.appendChild(labelInput);
      card.appendChild(labelField);

      if (p.type !== 'action') {
        var textField = document.createElement('div');
        textField.className = 'macro-field';
        textField.innerHTML = '<label>发送的 Prompt 内容</label>';
        var textInput = document.createElement('input');
        textInput.value = p.text || '';
        textInput.setAttribute('data-idx', String(idx));
        textInput.setAttribute('data-field', 'text');
        textField.appendChild(textInput);
        card.appendChild(textField);
      }

      macrosEditorGrid.appendChild(card);
    });
  }

  function matchesFilter(entry) {
    if (state.filter === 'failed' && entry.ok) return false;
    if (state.appFilter !== 'all' && resolveEntryAppKey(entry) !== state.appFilter) return false;
    return true;
  }

  function getSelectedIdList() {
    return Object.keys(state.selectedIds)
      .filter(function (k) { return state.selectedIds[k]; })
      .map(function (k) { return Number(k); });
  }

  function updateSelectBar() {
    if (!selectBar) return;
    selectBar.hidden = !state.selectMode;
    var count = getSelectedIdList().length;
    if (selectCountLabel) selectCountLabel.textContent = '已选 ' + count + ' 条';
    if (deleteSelectedBtn) deleteSelectedBtn.disabled = count === 0;
  }

  function toggleItemSelection(id) {
    if (state.selectedIds[id]) {
      delete state.selectedIds[id];
    } else {
      state.selectedIds[id] = true;
    }
    updateSelectBar();
    renderStream();
  }

  function exitSelectMode() {
    state.selectMode = false;
    state.selectedIds = {};
    updateSelectBar();
    renderStream();
  }

  function buildCheckBox(id) {
    var box = document.createElement('span');
    var checked = Boolean(state.selectedIds[id]);
    box.className = 'sel-box' + (checked ? ' checked' : '');
    if (checked) {
      box.innerHTML =
        '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>';
    }
    return box;
  }

  function buildRow(entry) {
    var isSel = state.selectMode && Boolean(state.selectedIds[entry.id]);
    var row = document.createElement('article');
    row.className = 'log-row' + (state.selectMode ? ' selectable' : '') + (isSel ? ' is-selected' : '');

    if (state.selectMode) {
      row.appendChild(buildCheckBox(entry.id));
      row.addEventListener('click', function (e) {
        if (e.target.closest('button')) return;
        toggleItemSelection(entry.id);
      });
    }

    var timeEl = document.createElement('div');
    timeEl.className = 'log-time';
    timeEl.textContent = formatDateTime(entry.timestamp);

    var chEl = document.createElement('div');
    chEl.className = 'log-channel';
    chEl.textContent = entry.channelName || 'Mac';

    var mainEl = document.createElement('div');
    mainEl.className = 'log-main';

    var titleEl = document.createElement('div');
    titleEl.className = 'log-title';
    titleEl.textContent = entry.title || '';
    mainEl.appendChild(titleEl);

    if (entry.detail && entry.ok) {
      var subEl = document.createElement('div');
      subEl.className = 'log-sub';
      subEl.textContent = entry.detail + (entry.source ? ' · 来自 ' + entry.source : '');
      mainEl.appendChild(subEl);
    }

    if (!entry.ok && entry.error) {
      var errBox = document.createElement('div');
      errBox.className = 'log-error-box';
      errBox.textContent = '失败原因：' + entry.error;
      mainEl.appendChild(errBox);
    }

    var statusEl = document.createElement('div');
    statusEl.className = 'log-status';

    var badge = document.createElement('span');
    badge.className = 'state-badge ' + (entry.ok ? 'ok' : 'fail');
    badge.innerHTML =
      (entry.ok ? SVG_OK : SVG_FAIL) +
      '<span>' +
      (entry.ok ? '已送达 ' + (entry.durationMs || 0) + 'ms' : '发送失败') +
      '</span>';
    statusEl.appendChild(badge);

    if (!entry.ok && entry.retryPayload) {
      var retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'retry-btn';
      retryBtn.textContent = '重试';
      retryBtn.addEventListener('click', function () {
        retryBtn.disabled = true;
        retryBtn.textContent = '重试中…';
        fetch('/api/activity/retry/' + entry.id, { method: 'POST' }).finally(function () {
          retryBtn.disabled = false;
          retryBtn.textContent = '重试';
        });
      });
      statusEl.appendChild(retryBtn);
    }

    row.appendChild(timeEl);
    row.appendChild(chEl);
    row.appendChild(mainEl);
    row.appendChild(statusEl);
    return row;
  }

  function buildPairCard(pair) {
    var isSel = state.selectMode && Boolean(state.selectedIds[pair.id]);
    var card = document.createElement('article');
    card.className = 'qa-card' + (state.selectMode ? ' selectable' : '') + (isSel ? ' is-selected' : '');

    if (state.selectMode) {
      card.addEventListener('click', function (e) {
        if (e.target.closest('button')) return;
        toggleItemSelection(pair.id);
      });
    }

    var head = document.createElement('div');
    head.className = 'qa-head';

    var meta = document.createElement('div');
    meta.className = 'qa-meta';
    if (state.selectMode) {
      meta.appendChild(buildCheckBox(pair.id));
    }
    var appBadge = document.createElement('span');
    appBadge.className = 'qa-app';
    appBadge.textContent = pair.channelName || 'Mac';
    var timeEl = document.createElement('span');
    timeEl.className = 'qa-time';
    timeEl.textContent = formatDateTime(pair.timestamp);
    meta.appendChild(appBadge);
    meta.appendChild(timeEl);
    head.appendChild(meta);

    if (pair.ok) {
      var refBtn = document.createElement('button');
      refBtn.type = 'button';
      refBtn.className = 'qa-refresh-btn';
      refBtn.textContent = '刷新回复';
      refBtn.addEventListener('click', function () {
        refBtn.disabled = true;
        refBtn.textContent = '获取中…';
        fetch('/api/pairs/' + pair.id + '/refresh', { method: 'POST' }).finally(function () {
          refBtn.disabled = false;
          refBtn.textContent = '刷新回复';
        });
      });
      head.appendChild(refBtn);
    }

    var sentRow = document.createElement('div');
    sentRow.className = 'qa-sent';
    sentRow.innerHTML = '<span class="qa-role">我发送</span>';
    var userText = document.createElement('div');
    userText.className = 'qa-user-text';
    userText.textContent = pair.userText || '';
    sentRow.appendChild(userText);

    card.appendChild(head);
    card.appendChild(sentRow);

    if (!pair.ok) {
      var errBox = document.createElement('div');
      errBox.className = 'log-error-box';
      errBox.textContent = '发送失败：' + (pair.error || '未知错误');
      card.appendChild(errBox);
    } else {
      var replyBox = document.createElement('div');
      replyBox.className = 'qa-reply-box';
      replyBox.innerHTML = '<span class="qa-role ai">AI 回复</span>';
      if (pair.replyText) {
        var rText = document.createElement('div');
        rText.className = 'qa-reply-text';
        rText.textContent = pair.replyText;
        replyBox.appendChild(rText);
      } else {
        var pending = document.createElement('div');
        pending.className = 'qa-reply-pending';
        pending.textContent = '正在等待并同步该软件的回复（也可点右上角「刷新回复」立即拉取）…';
        replyBox.appendChild(pending);
      }
      card.appendChild(replyBox);
    }

    return card;
  }

  function renderStream() {
    updateAppPillCounts();
    streamList.innerHTML = '';

    if (state.filter === 'pairs') {
      var pairs =
        state.appFilter === 'all'
          ? (state.messagePairs || [])
          : ((state.pairsByApp && state.pairsByApp[state.appFilter]) || []);

      if (!pairs.length) {
        if (state.appFilter !== 'all') {
          var appEmpty = document.createElement('div');
          appEmpty.className = 'empty-state';
          appEmpty.innerHTML =
            '<h3>该软件暂无最近消息记录</h3><p>向该软件发送消息后，这里会独立保留它最近的 5 条消息与对应回复。</p>';
          streamList.appendChild(appEmpty);
        } else {
          streamList.appendChild(emptyState);
        }
        return;
      }

      var wrap = document.createElement('div');
      wrap.className = 'pair-list';
      pairs.forEach(function (pair) {
        wrap.appendChild(buildPairCard(pair));
      });
      streamList.appendChild(wrap);
      return;
    }

    var visible = state.entries.filter(matchesFilter);
    if (!visible.length) {
      var noMatch = document.createElement('div');
      noMatch.className = 'empty-state';
      noMatch.innerHTML =
        '<h3>当前筛选下暂无记录</h3><p>可切换上方软件筛选或查看「全部指令」。</p>';
      streamList.appendChild(noMatch);
      return;
    }
    visible.forEach(function (entry) {
      streamList.appendChild(buildRow(entry));
    });
  }

  function switchSection(name) {
    state.section = name;
    var items = document.querySelectorAll('.nav-item');
    for (var i = 0; i < items.length; i++) {
      items[i].classList.toggle('active', items[i].getAttribute('data-section') === name);
    }
    var pages = document.querySelectorAll('.section-page');
    for (var j = 0; j < pages.length; j++) {
      pages[j].hidden = pages[j].id !== 'section-' + name;
    }
  }

  function loadSnapshot() {
    fetch('/api/activity')
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (!data || !data.ok) return;
        state.url = data.url;
        state.channels = data.channels || [];
        state.prompts = data.prompts || [];
        state.activeChannelId = data.activeChannelId || 'antigravity';
        if (data.chatgptMode) state.chatgptMode = data.chatgptMode;
        state.entries = data.entries || [];
        if (data.pairsByApp) state.pairsByApp = data.pairsByApp;
        state.messagePairs = data.messagePairs || [];

        if (data.qrDataUrl) qrImg.src = data.qrDataUrl;
        lanUrlCode.textContent = data.url;
        if (navEndpoint) navEndpoint.textContent = data.url.replace(/^https?:\/\//, '');
        if (espSnippet) {
          espSnippet.textContent =
            'POST ' + data.url + '/api/cmd\nContent-Type: application/json\n\n{"type": "switch_channel", "channelId": "chatgpt"}';
        }
        updateStats(data.stats);
        renderPermission(data.accessibility);
        renderKeepAwake(data.keepAwake);
        renderChannels();
        renderMacrosEditor();
        renderStream();
      })
      .catch(function () {});
  }

  // Navigation switching
  var navItems = document.querySelectorAll('.nav-item');
  for (var n = 0; n < navItems.length; n++) {
    (function (btn) {
      btn.addEventListener('click', function () {
        switchSection(btn.getAttribute('data-section'));
      });
    })(navItems[n]);
  }

  // Per-software filter bar
  if (appFilterBar) {
    var pills = appFilterBar.querySelectorAll('.app-pill');
    for (var p = 0; p < pills.length; p++) {
      (function (pill) {
        pill.addEventListener('click', function () {
          state.appFilter = pill.getAttribute('data-app');
          renderStream();
        });
      })(pills[p]);
    }
  }

  // Clear / Multi-select popover
  if (enterMultiSelectBtn) {
    enterMultiSelectBtn.addEventListener('click', function () {
      clearPopover.hidden = true;
      clearLogBtn.setAttribute('aria-expanded', 'false');
      state.selectMode = true;
      state.selectedIds = {};
      updateSelectBar();
      renderStream();
    });
  }

  if (cancelSelectBtn) {
    cancelSelectBtn.addEventListener('click', exitSelectMode);
  }

  if (selectAllBtn) {
    selectAllBtn.addEventListener('click', function () {
      var list =
        state.filter === 'pairs'
          ? (state.appFilter === 'all' ? (state.messagePairs || []) : ((state.pairsByApp && state.pairsByApp[state.appFilter]) || []))
          : state.entries.filter(matchesFilter);
      var allSelected = list.length > 0 && list.every(function (item) { return Boolean(state.selectedIds[item.id]); });
      if (allSelected) {
        state.selectedIds = {};
      } else {
        list.forEach(function (item) { state.selectedIds[item.id] = true; });
      }
      updateSelectBar();
      renderStream();
    });
  }

  if (deleteSelectedBtn) {
    deleteSelectedBtn.addEventListener('click', function () {
      var ids = getSelectedIdList();
      if (!ids.length) return;
      var kind = state.filter === 'pairs' ? 'pairs' : 'entries';
      deleteSelectedBtn.disabled = true;
      fetch('/api/activity/delete-selected', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: kind, ids: ids }),
      })
        .then(function (r) { return r.json(); })
        .finally(function () {
          exitSelectMode();
        });
    });
  }

  if (clearLogBtn && clearPopover) {
    clearLogBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      var nextHidden = !clearPopover.hidden;
      clearPopover.hidden = nextHidden;
      clearLogBtn.setAttribute('aria-expanded', nextHidden ? 'false' : 'true');
    });

    var clearOpts = clearPopover.querySelectorAll('[data-clear-mode]');
    for (var c = 0; c < clearOpts.length; c++) {
      (function (opt) {
        opt.addEventListener('click', function () {
          var mode = opt.getAttribute('data-clear-mode');
          clearPopover.hidden = true;
          clearLogBtn.setAttribute('aria-expanded', 'false');
          fetch('/api/activity/clear', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mode: mode }),
          });
        });
      })(clearOpts[c]);
    }

    document.addEventListener('click', function (e) {
      if (clearMenuWrap && !clearMenuWrap.contains(e.target)) {
        clearPopover.hidden = true;
        clearLogBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  if (keepAwakeBtn) {
    keepAwakeBtn.addEventListener('click', function () {
      var next = !state.keepAwake;
      fetch('/api/keep-awake', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enable: next }),
      })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (d.ok) renderKeepAwake(d.active);
        });
    });
  }

  if (saveMacrosBtn) {
    saveMacrosBtn.addEventListener('click', function () {
      var nextPrompts = state.prompts.map(function (p) { return Object.assign({}, p); });
      var inputs = macrosEditorGrid.querySelectorAll('input');
      for (var i = 0; i < inputs.length; i++) {
        var idx = Number(inputs[i].getAttribute('data-idx'));
        var field = inputs[i].getAttribute('data-field');
        if (nextPrompts[idx]) {
          nextPrompts[idx][field] = inputs[i].value.trim() || nextPrompts[idx][field];
        }
      }
      saveMacrosBtn.disabled = true;
      fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channels: state.channels, prompts: nextPrompts }),
      })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (d.ok) {
            state.prompts = d.config.prompts;
            macroSaveHint.textContent = '已保存并同步到 iPhone';
            setTimeout(function () {
              macroSaveHint.textContent = '修改后实时同步到 iPhone';
            }, 2200);
          }
        })
        .finally(function () {
          saveMacrosBtn.disabled = false;
        });
    });
  }

  copyUrlBtn.addEventListener('click', function () {
    if (!state.url) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(state.url).then(function () {
        copyUrlBtn.textContent = '已复制地址';
        setTimeout(function () { copyUrlBtn.textContent = '复制局域网地址'; }, 1500);
      });
    }
  });

  recheckPermBtn.addEventListener('click', function () {
    recheckPermBtn.textContent = '检测中…';
    fetch('/api/health')
      .then(function (r) { return r.json(); })
      .then(function (d) {
        renderPermission(d.accessibility);
      })
      .finally(function () {
        recheckPermBtn.textContent = '重新检测权限';
      });
  });

  var filterTabs = document.querySelectorAll('.filter-tab');
  for (var i = 0; i < filterTabs.length; i++) {
    (function (tab) {
      tab.addEventListener('click', function () {
        state.filter = tab.getAttribute('data-filter');
        state.selectedIds = {};
        updateSelectBar();
        for (var j = 0; j < filterTabs.length; j++) {
          filterTabs[j].classList.toggle('active', filterTabs[j] === tab);
        }
        renderStream();
      });
    })(filterTabs[i]);
  }

  function connectWS() {
    var proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    var ws = new WebSocket(proto + '//' + location.host + '/?role=console');

    ws.addEventListener('message', function (ev) {
      var msg;
      try {
        msg = JSON.parse(ev.data);
      } catch (e) {
        return;
      }

      if (msg.type === 'activity_entry' && msg.entry) {
        state.entries.unshift(msg.entry);
        if (state.entries.length > 500) state.entries.length = 500;
        if (msg.stats) updateStats(msg.stats);
        renderStream();
      } else if (msg.type === 'activity_sync' && Array.isArray(msg.entries)) {
        state.entries = msg.entries;
        if (msg.stats) updateStats(msg.stats);
        renderStream();
      } else if (msg.type === 'activity_cleared') {
        state.entries = [];
        if (msg.stats) updateStats(msg.stats);
        renderStream();
      } else if (msg.type === 'clients_changed' && msg.stats) {
        updateStats(msg.stats);
      } else if (msg.type === 'keep_awake') {
        renderKeepAwake(msg.active);
      } else if (msg.type === 'config_updated' && msg.config) {
        state.prompts = msg.config.prompts || state.prompts;
        renderMacrosEditor();
      } else if (msg.type === 'message_pairs_updated') {
        if (msg.pairsByApp) state.pairsByApp = msg.pairsByApp;
        if (Array.isArray(msg.messagePairs)) state.messagePairs = msg.messagePairs;
        renderStream();
      } else if (msg.type === 'chatgpt_mode' && msg.mode) {
        state.chatgptMode = msg.mode;
        renderChannels();
      } else if (msg.type === 'state') {
        if (msg.chatgptMode) state.chatgptMode = msg.chatgptMode;
        if (msg.activeChannelId) state.activeChannelId = msg.activeChannelId;
        renderChannels();
      }
    });

    ws.addEventListener('close', function () {
      setTimeout(connectWS, 1800);
    });
  }

  loadSnapshot();
  connectWS();
})();
