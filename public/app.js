(function () {
  var connLed = document.getElementById('connLed');
  var connText = document.getElementById('connText');
  var frontAppBadge = document.getElementById('frontAppBadge');
  var channelGrid = document.getElementById('channelGrid');
  var codexSwitchBtn = document.getElementById('codexSwitchBtn');
  var macroGrid = document.getElementById('macroGrid');
  var toastInline = document.getElementById('toastInline');
  var autoSendToggle = document.getElementById('autoSendToggle');
  var sendForm = document.getElementById('sendForm');
  var promptInput = document.getElementById('promptInput');
  var micBtn = document.getElementById('micBtn');

  var settingsBtn = document.getElementById('settingsBtn');
  var settingsModal = document.getElementById('settingsModal');
  var closeSettingsBtn = document.getElementById('closeSettingsBtn');
  var settingsBody = document.getElementById('settingsBody');
  var saveSettingsBtn = document.getElementById('saveSettingsBtn');

  var repliesBtn = document.getElementById('repliesBtn');
  var repliesModal = document.getElementById('repliesModal');
  var repliesTitle = document.getElementById('repliesTitle');
  var repliesBody = document.getElementById('repliesBody');
  var refreshRepliesBtn = document.getElementById('refreshRepliesBtn');
  var closeRepliesBtn = document.getElementById('closeRepliesBtn');
  var repliesShotFallbackBtn = document.getElementById('repliesShotFallbackBtn');
  var repliesPollTimer = null;

  var shotModal = document.getElementById('shotModal');
  var shotPreviewTrigger = document.getElementById('shotPreviewTrigger');
  var shotPreviewImg = document.getElementById('shotPreviewImg');
  var shotCaptionInput = document.getElementById('shotCaptionInput');
  var shotDeleteBtn = document.getElementById('shotDeleteBtn');
  var shotDiscardTopBtn = document.getElementById('shotDiscardTopBtn');
  var shotPasteBtn = document.getElementById('shotPasteBtn');
  var shotSendBtn = document.getElementById('shotSendBtn');

  var shotEditorModal = document.getElementById('shotEditorModal');
  var editorStage = document.getElementById('editorStage');
  var editorCanvas = document.getElementById('editorCanvas');
  var edCancelBtn = document.getElementById('edCancelBtn');
  var edUndoBtn = document.getElementById('edUndoBtn');
  var edResetBtn = document.getElementById('edResetBtn');
  var edDoneBtn = document.getElementById('edDoneBtn');
  var toolViewBtn = document.getElementById('toolViewBtn');
  var toolDrawBtn = document.getElementById('toolDrawBtn');
  var toolCropBtn = document.getElementById('toolCropBtn');
  var applyCropBtn = document.getElementById('applyCropBtn');

  var currentShotOriginalUrl = '';
  var editedShotDataUrl = null;

  var ws = null;
  var config = null;
  var activeChannelId = null;
  var chatgptMode = 'GPT';
  var autoSend = true;
  var toastTimer = null;
  var reqSeq = 1;

  function showToast(text, tone) {
    toastInline.textContent = text;
    toastInline.className = 'toast-inline' + (tone ? ' ' + tone : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastInline.className = 'toast-inline';
    }, 3000);
  }

  window.onerror = function (msg) {
    showToast('JS错误: ' + msg, 'error');
  };

  function haptic() {
    if (navigator.vibrate) {
      navigator.vibrate(12);
    }
  }

  function sendCommand(payload) {
    haptic();
    var body = Object.assign({}, payload, {
      reqId: reqSeq++,
      channelId: payload.channelId || activeChannelId,
    });

    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify(body));
      return;
    }

    // Automatic HTTP fallback if WebSocket is unavailable
    fetch('/api/cmd', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res.screenshotUrl) {
          openShotPreview(res.screenshotUrl);
        }
        showToast(res.message || (res.ok ? '已执行' : '执行失败'), res.ok ? 'ok' : 'error');
      })
      .catch(function () {
        showToast('未连接到 Mac，请检查 Wi-Fi', 'error');
      });
  }

  function setConnState(state) {
    connLed.classList.remove('online', 'offline');
    if (state === 'online') {
      connLed.classList.add('online');
      connText.textContent = '已连接 Mac';
    } else if (state === 'offline') {
      connLed.classList.add('offline');
      connText.textContent = '已断开 · 重连中';
    } else {
      connText.textContent = '连接 Mac 中…';
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderChannels() {
    if (!config) return;
    channelGrid.innerHTML = '';
    config.channels.forEach(function (ch) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'channel-btn' + (ch.id === activeChannelId ? ' active' : '');
      var displayName = ch.id === 'chatgpt' ? chatgptMode : ch.name;
      btn.innerHTML =
        '<span class="ch-name">' +
        escapeHtml(displayName) +
        '</span><span class="ch-sub">' +
        escapeHtml(ch.sub || 'APP') +
        '</span>';

      var pressTimer = null;
      var longPressed = false;

      if (ch.url) {
        btn.addEventListener('touchstart', function () {
          longPressed = false;
          pressTimer = setTimeout(function () {
            longPressed = true;
            activeChannelId = ch.id;
            renderChannels();
            sendCommand({ type: 'switch_channel', channelId: ch.id, openUrl: true });
            showToast('正在浏览器打开 ' + ch.name + '…');
          }, 550);
        }, { passive: true });

        var cancel = function () {
          if (pressTimer) {
            clearTimeout(pressTimer);
            pressTimer = null;
          }
        };
        btn.addEventListener('touchend', cancel, { passive: true });
        btn.addEventListener('touchcancel', cancel, { passive: true });
      }

      btn.addEventListener('click', function () {
        if (longPressed) {
          longPressed = false;
          return;
        }
        activeChannelId = ch.id;
        renderChannels();
        sendCommand({ type: 'switch_channel', channelId: ch.id, openUrl: false });
      });

      channelGrid.appendChild(btn);
    });

    if (codexSwitchBtn) {
      codexSwitchBtn.hidden = activeChannelId !== 'chatgpt';
      var isCodex = chatgptMode === 'Codex';
      codexSwitchBtn.innerHTML =
        '<span class="codex-badge' + (isCodex ? '' : ' codex-accent') + '">GPT</span>' +
        '<span class="codex-arrows">⇄</span>' +
        '<span class="codex-badge' + (isCodex ? ' codex-accent' : '') + '">Codex</span>' +
        '<span class="codex-label">当前 ' + escapeHtml(chatgptMode) + ' · 点此切换</span>';
    }
  }

  if (codexSwitchBtn) {
    codexSwitchBtn.addEventListener('click', function () {
      sendCommand({ type: 'action', action: 'toggle_codex_gpt', channelId: 'chatgpt' });
    });
  }

  function renderMacros() {
    if (!config) return;
    macroGrid.innerHTML = '';
    config.prompts.forEach(function (item) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'macro-btn' + (item.type === 'action' ? ' is-action' : '');
      btn.textContent = item.label;
      btn.addEventListener('click', function () {
        if (item.type === 'action') {
          sendCommand({ type: 'action', action: item.action });
        } else {
          sendCommand({
            type: 'send_text',
            text: item.text,
            autoSend: item.autoSend !== false && autoSend,
          });
        }
      });
      macroGrid.appendChild(btn);
    });
  }

  // Bind D-Pad & Stop controls
  var cmdButtons = document.querySelectorAll('[data-cmd]');
  for (var i = 0; i < cmdButtons.length; i++) {
    (function (el) {
      var cmd = el.getAttribute('data-cmd');
      el.addEventListener('click', function () {
        if (cmd === 'scroll_up') {
          sendCommand({ type: 'scroll', direction: 'up' });
        } else if (cmd === 'scroll_down') {
          sendCommand({ type: 'scroll', direction: 'down' });
        } else if (
          cmd === 'prev_window' ||
          cmd === 'next_window' ||
          cmd === 'accept' ||
          cmd === 'reject' ||
          cmd === 'submit' ||
          cmd === 'stop'
        ) {
          sendCommand({ type: 'action', action: cmd, switchFirst: false });
        }
      });
    })(cmdButtons[i]);
  }

  autoSendToggle.addEventListener('click', function () {
    autoSend = !autoSend;
    autoSendToggle.classList.toggle('active', autoSend);
    showToast(autoSend ? '发送后自动回车' : '仅粘贴不自动回车');
  });

  sendForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var text = promptInput.value.trim();
    if (!text) {
      promptInput.focus();
      return;
    }
    sendCommand({ type: 'send_text', text: text, autoSend: autoSend });
    promptInput.value = '';
    promptInput.blur();
  });

  var SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  var recognition = null;
  var isListening = false;

  micBtn.addEventListener('click', function () {
    if (SpeechRec && window.isSecureContext) {
      if (isListening && recognition) {
        recognition.stop();
        return;
      }
      recognition = new SpeechRec();
      recognition.lang = 'zh-CN';
      recognition.interimResults = true;
      recognition.continuous = false;

      recognition.onstart = function () {
        isListening = true;
        micBtn.classList.add('listening');
        showToast('正在聆听…');
      };
      recognition.onresult = function (event) {
        var transcript = '';
        for (var j = 0; j < event.results.length; j++) {
          transcript += event.results[j][0].transcript;
        }
        promptInput.value = transcript;
      };
      recognition.onend = function () {
        isListening = false;
        micBtn.classList.remove('listening');
        if (promptInput.value.trim()) {
          showToast('识别完成，点发送即可');
        }
      };
      recognition.onerror = function () {
        isListening = false;
        micBtn.classList.remove('listening');
        promptInput.focus();
        showToast('请点键盘右下角麦克风听写');
      };
      recognition.start();
    } else {
      promptInput.focus();
      showToast('点键盘麦克风可直接语音听写');
    }
  });

  function openShotPreview(url) {
    if (!shotModal || !shotPreviewImg) return;
    currentShotOriginalUrl = url;
    editedShotDataUrl = null;
    shotPreviewImg.src = url;
    shotCaptionInput.value = '';
    shotModal.hidden = false;
  }

  function closeShotPreview(discard) {
    if (!shotModal) return;
    shotModal.hidden = true;
    shotPreviewImg.src = '';
    shotCaptionInput.value = '';
    editedShotDataUrl = null;
    if (discard) {
      sendCommand({ type: 'discard_screenshot' });
    }
  }

  function submitScreenshot(autoSendFlag) {
    var cap = shotCaptionInput.value.trim();
    var imgData = editedShotDataUrl;
    closeShotPreview(false);
    showToast('正在发送截图到 Mac…');
    fetch('/api/screenshot/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: imgData,
        channelId: activeChannelId,
        caption: cap,
        autoSend: autoSendFlag,
      }),
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        showToast(res.message || (res.ok ? '截图已发送' : '发送失败'), res.ok ? 'ok' : 'error');
      })
      .catch(function () {
        showToast('发送截图请求失败', 'error');
      });
  }

  if (shotDeleteBtn) {
    shotDeleteBtn.addEventListener('click', function () {
      closeShotPreview(true);
    });
  }
  if (shotDiscardTopBtn) {
    shotDiscardTopBtn.addEventListener('click', function () {
      closeShotPreview(true);
    });
  }
  if (shotPasteBtn) {
    shotPasteBtn.addEventListener('click', function () {
      submitScreenshot(false);
    });
  }
  if (shotSendBtn) {
    shotSendBtn.addEventListener('click', function () {
      submitScreenshot(true);
    });
  }
  if (shotCaptionInput) {
    shotCaptionInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitScreenshot(true);
      }
    });
  }

  // ===== Fullscreen Screenshot Viewer + Red Brush Annotator + Cropper =====
  var edCtx = editorCanvas ? editorCanvas.getContext('2d') : null;
  var edBaseImage = null;
  var edHistory = [];
  var edTool = 'view'; // 'view' | 'draw' | 'crop'
  var edDrawing = false;
  var edCropStart = null;
  var edCropRect = null;

  // Pinch-to-zoom & pan state for 'view' mode
  var viewScale = 1;
  var viewTx = 0;
  var viewTy = 0;
  var pinchStartDist = 0;
  var pinchStartScale = 1;
  var pinchStartMid = null;
  var panStartPt = null;
  var panStartTx = 0;
  var panStartTy = 0;
  var lastTapTime = 0;

  function applyViewTransform() {
    if (!editorCanvas) return;
    if (viewScale <= 1.01) {
      viewScale = 1;
      viewTx = 0;
      viewTy = 0;
    }
    editorCanvas.style.transform =
      'translate3d(' + viewTx + 'px, ' + viewTy + 'px, 0) scale(' + viewScale + ')';
  }

  function resetViewTransform() {
    viewScale = 1;
    viewTx = 0;
    viewTy = 0;
    applyViewTransform();
  }

  function getTouchDist(t1, t2) {
    var dx = t2.clientX - t1.clientX;
    var dy = t2.clientY - t1.clientY;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function setEditorTool(tool) {
    edTool = tool;
    edCropRect = null;
    if (applyCropBtn) applyCropBtn.hidden = true;
    [toolViewBtn, toolDrawBtn, toolCropBtn].forEach(function (btn) {
      if (!btn) return;
      btn.classList.toggle('active', btn.getAttribute('data-tool') === tool);
    });
    redrawFromHistory();
  }

  function pushHistory() {
    if (!editorCanvas || !edCtx) return;
    edHistory.push(editorCanvas.toDataURL('image/png'));
    if (edHistory.length > 15) edHistory.shift();
  }

  function redrawFromHistory(cb) {
    if (!edHistory.length || !edCtx) return;
    var snap = new Image();
    snap.onload = function () {
      editorCanvas.width = snap.width;
      editorCanvas.height = snap.height;
      edCtx.clearRect(0, 0, snap.width, snap.height);
      edCtx.drawImage(snap, 0, 0);
      if (cb) cb();
    };
    snap.src = edHistory[edHistory.length - 1];
  }

  function loadImageIntoEditor(src) {
    var img = new Image();
    img.onload = function () {
      // Cap max width at 1920 for smooth iPhone Canvas editing & fast LAN upload
      var scale = img.width > 1920 ? 1920 / img.width : 1;
      editorCanvas.width = Math.round(img.width * scale);
      editorCanvas.height = Math.round(img.height * scale);
      edCtx.clearRect(0, 0, editorCanvas.width, editorCanvas.height);
      edCtx.drawImage(img, 0, 0, editorCanvas.width, editorCanvas.height);
      edBaseImage = img;
      edHistory = [editorCanvas.toDataURL('image/png')];
    };
    img.src = src;
  }

  function getCanvasCoords(touchOrEvent) {
    var rect = editorCanvas.getBoundingClientRect();
    var clientX = touchOrEvent.touches ? touchOrEvent.touches[0].clientX : touchOrEvent.clientX;
    var clientY = touchOrEvent.touches ? touchOrEvent.touches[0].clientY : touchOrEvent.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * editorCanvas.width,
      y: ((clientY - rect.top) / rect.height) * editorCanvas.height,
    };
  }

  if (shotPreviewTrigger) {
    shotPreviewTrigger.addEventListener('click', function () {
      if (!shotPreviewImg.src) return;
      shotEditorModal.hidden = false;
      resetViewTransform();
      setEditorTool('view');
      loadImageIntoEditor(editedShotDataUrl || currentShotOriginalUrl);
    });
  }

  [toolViewBtn, toolDrawBtn, toolCropBtn].forEach(function (btn) {
    if (!btn) return;
    btn.addEventListener('click', function () {
      setEditorTool(btn.getAttribute('data-tool'));
    });
  });

  // Freehand pinch-to-zoom & pan on the entire editor stage in 'view' mode
  if (editorStage) {
    editorStage.addEventListener('touchstart', function (e) {
      if (edTool !== 'view') return;
      e.preventDefault();
      if (e.touches.length === 2) {
        panStartPt = null;
        pinchStartDist = getTouchDist(e.touches[0], e.touches[1]);
        pinchStartScale = viewScale;
        pinchStartMid = {
          x: (e.touches[0].clientX + e.touches[1].clientX) / 2,
          y: (e.touches[0].clientY + e.touches[1].clientY) / 2,
        };
        panStartTx = viewTx;
        panStartTy = viewTy;
      } else if (e.touches.length === 1) {
        var now = Date.now();
        if (now - lastTapTime < 280) {
          // Double-tap toggles between 1x and 2.5x
          if (viewScale > 1.1) {
            resetViewTransform();
          } else {
            viewScale = 2.5;
            viewTx = 0;
            viewTy = 0;
            applyViewTransform();
          }
          lastTapTime = 0;
          return;
        }
        lastTapTime = now;
        panStartPt = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        panStartTx = viewTx;
        panStartTy = viewTy;
      }
    }, { passive: false });

    editorStage.addEventListener('touchmove', function (e) {
      if (edTool !== 'view') return;
      e.preventDefault();
      if (e.touches.length === 2 && pinchStartDist > 0) {
        var dist = getTouchDist(e.touches[0], e.touches[1]);
        var nextScale = pinchStartScale * (dist / pinchStartDist);
        viewScale = Math.max(1, Math.min(5, nextScale));
        var midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        var midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        if (pinchStartMid) {
          viewTx = panStartTx + (midX - pinchStartMid.x);
          viewTy = panStartTy + (midY - pinchStartMid.y);
        }
        applyViewTransform();
      } else if (e.touches.length === 1 && panStartPt && viewScale > 1) {
        viewTx = panStartTx + (e.touches[0].clientX - panStartPt.x);
        viewTy = panStartTy + (e.touches[0].clientY - panStartPt.y);
        applyViewTransform();
      }
    }, { passive: false });

    editorStage.addEventListener('touchend', function (e) {
      if (edTool !== 'view') return;
      if (e.touches.length < 2) {
        pinchStartDist = 0;
        pinchStartMid = null;
      }
      if (e.touches.length === 1) {
        panStartPt = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        panStartTx = viewTx;
        panStartTy = viewTy;
      } else if (e.touches.length === 0) {
        panStartPt = null;
        applyViewTransform();
      }
    });
  }

  if (editorCanvas) {

    function onStart(e) {
      if (edTool === 'view') return;
      e.preventDefault();
      var pt = getCanvasCoords(e);
      if (edTool === 'draw') {
        edDrawing = true;
        edCtx.strokeStyle = '#ff3b30';
        edCtx.lineWidth = Math.max(4, Math.round(editorCanvas.width * 0.0055));
        edCtx.lineCap = 'round';
        edCtx.lineJoin = 'round';
        edCtx.beginPath();
        edCtx.moveTo(pt.x, pt.y);
      } else if (edTool === 'crop') {
        edDrawing = true;
        edCropStart = pt;
        edCropRect = null;
        if (applyCropBtn) applyCropBtn.hidden = true;
      }
    }

    function onMove(e) {
      if (!edDrawing) return;
      e.preventDefault();
      var pt = getCanvasCoords(e);
      if (edTool === 'draw') {
        edCtx.lineTo(pt.x, pt.y);
        edCtx.stroke();
      } else if (edTool === 'crop' && edCropStart) {
        var rx = Math.min(edCropStart.x, pt.x);
        var ry = Math.min(edCropStart.y, pt.y);
        var rw = Math.abs(pt.x - edCropStart.x);
        var rh = Math.abs(pt.y - edCropStart.y);
        edCropRect = { x: rx, y: ry, w: rw, h: rh };
        redrawFromHistory(function () {
          edCtx.save();
          edCtx.fillStyle = 'rgba(0, 0, 0, 0.45)';
          edCtx.fillRect(0, 0, editorCanvas.width, editorCanvas.height);
          edCtx.clearRect(rx, ry, rw, rh);
          // Re-draw cropped region bright
          var snap = new Image();
          snap.src = edHistory[edHistory.length - 1];
          edCtx.drawImage(snap, rx, ry, rw, rh, rx, ry, rw, rh);
          edCtx.strokeStyle = '#ff5a26';
          edCtx.lineWidth = Math.max(3, Math.round(editorCanvas.width * 0.0035));
          edCtx.strokeRect(rx, ry, rw, rh);
          edCtx.restore();
        });
      }
    }

    function onEnd() {
      if (!edDrawing) return;
      edDrawing = false;
      if (edTool === 'draw') {
        edCtx.closePath();
        pushHistory();
      } else if (edTool === 'crop' && edCropRect && edCropRect.w > 24 && edCropRect.h > 24) {
        if (applyCropBtn) applyCropBtn.hidden = false;
      }
    }

    editorCanvas.addEventListener('touchstart', onStart, { passive: false });
    editorCanvas.addEventListener('touchmove', onMove, { passive: false });
    editorCanvas.addEventListener('touchend', onEnd);
    editorCanvas.addEventListener('mousedown', onStart);
    editorCanvas.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onEnd);
  }

  if (applyCropBtn) {
    applyCropBtn.addEventListener('click', function () {
      if (!edCropRect || !edHistory.length) return;
      var snap = new Image();
      snap.onload = function () {
        var tmp = document.createElement('canvas');
        tmp.width = Math.round(edCropRect.w);
        tmp.height = Math.round(edCropRect.h);
        tmp.getContext('2d').drawImage(
          snap,
          edCropRect.x,
          edCropRect.y,
          edCropRect.w,
          edCropRect.h,
          0,
          0,
          tmp.width,
          tmp.height
        );
        editorCanvas.width = tmp.width;
        editorCanvas.height = tmp.height;
        edCtx.clearRect(0, 0, tmp.width, tmp.height);
        edCtx.drawImage(tmp, 0, 0);
        edCropRect = null;
        applyCropBtn.hidden = true;
        pushHistory();
        resetViewTransform();
        setEditorTool('view');
      };
      snap.src = edHistory[edHistory.length - 1];
    });
  }

  if (edUndoBtn) {
    edUndoBtn.addEventListener('click', function () {
      if (edHistory.length > 1) {
        edHistory.pop();
        edCropRect = null;
        if (applyCropBtn) applyCropBtn.hidden = true;
        redrawFromHistory();
      }
    });
  }

  if (edResetBtn) {
    edResetBtn.addEventListener('click', function () {
      if (currentShotOriginalUrl) {
        edCropRect = null;
        if (applyCropBtn) applyCropBtn.hidden = true;
        loadImageIntoEditor(currentShotOriginalUrl);
      }
    });
  }

  if (edCancelBtn) {
    edCancelBtn.addEventListener('click', function () {
      shotEditorModal.hidden = true;
    });
  }

  if (edDoneBtn) {
    edDoneBtn.addEventListener('click', function () {
      if (edHistory.length) {
        editedShotDataUrl = edHistory[edHistory.length - 1];
        shotPreviewImg.src = editedShotDataUrl;
      }
      shotEditorModal.hidden = true;
      showToast('已保存标注/裁剪，可继续发送', 'ok');
    });
  }

  // ===== Latest 5 Replies Drawer =====
  function formatReplyTime(iso) {
    if (!iso) return '';
    try {
      var d = new Date(iso);
      var hh = String(d.getHours()).padStart(2, '0');
      var mm = String(d.getMinutes()).padStart(2, '0');
      var ss = String(d.getSeconds()).padStart(2, '0');
      return hh + ':' + mm + ':' + ss;
    } catch (e) {
      return '';
    }
  }

  function renderRepliesList(data) {
    if (!repliesBody) return;
    if (repliesTitle && data.channelName) {
      repliesTitle.textContent = '最近 5 条回复 · ' + data.channelName;
    }
    var list = data.replies || [];
    if (!list.length) {
      repliesBody.innerHTML =
        '<div class="reply-empty">暂未读取到当前窗口的文字回复。<br/>请确认该软件已在 Mac 打开，或点右下角「截屏看画面」。</div>';
      return;
    }

    var shouldStickBottom =
      repliesBody.scrollHeight - repliesBody.scrollTop - repliesBody.clientHeight < 60;

    repliesBody.innerHTML = '';
    list.forEach(function (item, idx) {
      var isLatest = idx === list.length - 1;
      var card = document.createElement('div');
      card.className = 'reply-card' + (isLatest ? ' is-latest' : '');

      var head = document.createElement('div');
      head.className = 'reply-card-head';
      var timeStr = formatReplyTime(item.time);
      head.innerHTML =
        '<span class="' +
        (isLatest ? 'reply-tag' : '') +
        '">' +
        (isLatest ? '最新回复 #' + (idx + 1) : '回复 #' + (idx + 1)) +
        (timeStr ? ' · ' + timeStr : '') +
        '</span>';

      var copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'reply-copy-btn';
      copyBtn.textContent = '复制';
      copyBtn.addEventListener('click', function () {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(item.text).then(function () {
            copyBtn.textContent = '已复制';
            setTimeout(function () { copyBtn.textContent = '复制'; }, 1500);
          });
        } else {
          showToast('请长按文字选择复制');
        }
      });
      head.appendChild(copyBtn);

      var textDiv = document.createElement('div');
      textDiv.className = 'reply-text';
      textDiv.textContent = item.text;

      card.appendChild(head);
      card.appendChild(textDiv);
      repliesBody.appendChild(card);
    });

    if (shouldStickBottom) {
      repliesBody.scrollTop = repliesBody.scrollHeight;
    }
  }

  function loadReplies(showLoading) {
    if (showLoading && repliesBody) {
      repliesBody.innerHTML = '<div class="reply-empty">正在读取最近 5 条回复…</div>';
    }
    var ch = encodeURIComponent(activeChannelId || 'antigravity');
    fetch('/api/replies?channelId=' + ch)
      .then(function (r) { return r.json(); })
      .then(function (data) {
        renderRepliesList(data);
      })
      .catch(function () {
        if (repliesBody) {
          repliesBody.innerHTML = '<div class="reply-empty">读取失败，请检查与 Mac 的连接</div>';
        }
      });
  }

  function closeRepliesDrawer() {
    if (!repliesModal) return;
    repliesModal.hidden = true;
    if (repliesPollTimer) {
      clearInterval(repliesPollTimer);
      repliesPollTimer = null;
    }
  }

  if (repliesBtn) {
    repliesBtn.addEventListener('click', function () {
      if (!repliesModal) return;
      repliesModal.hidden = false;
      loadReplies(true);
      if (repliesPollTimer) clearInterval(repliesPollTimer);
      repliesPollTimer = setInterval(function () {
        if (!repliesModal.hidden) loadReplies(false);
      }, 3000);
    });
  }

  if (refreshRepliesBtn) {
    refreshRepliesBtn.addEventListener('click', function () {
      loadReplies(false);
    });
  }

  if (closeRepliesBtn) {
    closeRepliesBtn.addEventListener('click', closeRepliesDrawer);
  }

  if (repliesModal) {
    repliesModal.addEventListener('click', function (e) {
      if (e.target === repliesModal) closeRepliesDrawer();
    });
  }

  if (repliesShotFallbackBtn) {
    repliesShotFallbackBtn.addEventListener('click', function () {
      closeRepliesDrawer();
      sendCommand({ type: 'action', action: 'screenshot_to_ai' });
    });
  }

  settingsBtn.addEventListener('click', function () {
    if (!config) return;
    settingsBody.innerHTML = '';
    config.prompts.forEach(function (p, idx) {
      var row = document.createElement('div');
      row.className = 'edit-row';
      if (p.type === 'action') {
        row.innerHTML =
          '<label>宏键 #' + (idx + 1) + '（系统动作: ' + escapeHtml(p.action) + '）</label>' +
          '<input data-idx="' + idx + '" data-field="label" value="' + escapeHtml(p.label) + '" placeholder="按钮名称" />';
      } else {
        row.innerHTML =
          '<label>宏键 #' + (idx + 1) + '（快捷 Prompt）</label>' +
          '<input data-idx="' + idx + '" data-field="label" value="' + escapeHtml(p.label) + '" placeholder="按钮名称" />' +
          '<input data-idx="' + idx + '" data-field="text" value="' + escapeHtml(p.text || '') + '" placeholder="发送的 Prompt 内容" />';
      }
      settingsBody.appendChild(row);
    });
    settingsModal.hidden = false;
  });

  closeSettingsBtn.addEventListener('click', function () {
    settingsModal.hidden = true;
  });

  settingsModal.addEventListener('click', function (e) {
    if (e.target === settingsModal) settingsModal.hidden = true;
  });

  saveSettingsBtn.addEventListener('click', function () {
    if (!config) return;
    var nextPrompts = config.prompts.map(function (p) {
      return Object.assign({}, p);
    });
    var inputs = settingsBody.querySelectorAll('input');
    for (var k = 0; k < inputs.length; k++) {
      var input = inputs[k];
      var idx = Number(input.getAttribute('data-idx'));
      var field = input.getAttribute('data-field');
      if (nextPrompts[idx]) {
        nextPrompts[idx][field] = input.value.trim() || nextPrompts[idx][field];
      }
    }

    fetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({}, config, { prompts: nextPrompts })),
    })
      .then(function (r) { return r.json(); })
      .then(function (json) {
        if (json.ok) {
          config = json.config;
          renderMacros();
          settingsModal.hidden = true;
          showToast('配置已保存到 Mac', 'ok');
        } else {
          showToast(json.error || '保存失败', 'error');
        }
      })
      .catch(function () {
        showToast('保存请求失败', 'error');
      });
  });

  // Load initial config via HTTP immediately so buttons render even before WS finishes
  fetch('/api/config')
    .then(function (r) { return r.json(); })
    .then(function (data) {
      if (data && data.config) {
        config = data.config;
        activeChannelId = data.activeChannelId || (config.channels[0] && config.channels[0].id);
        if (data.frontmostApp) frontAppBadge.textContent = data.frontmostApp;
        renderChannels();
        renderMacros();
      }
    })
    .catch(function () {});

  function connect() {
    setConnState('connecting');
    var proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    try {
      ws = new WebSocket(proto + '//' + location.host);
    } catch (e) {
      setConnState('offline');
      return;
    }

    ws.addEventListener('open', function () {
      setConnState('online');
      showToast('已连接 Mac', 'ok');
    });

    ws.addEventListener('message', function (event) {
      var msg;
      try {
        msg = JSON.parse(event.data);
      } catch (e) {
        return;
      }

      if (msg.type === 'init' || msg.type === 'config_updated') {
        config = msg.config;
        activeChannelId = msg.activeChannelId || (config.channels[0] && config.channels[0].id);
        if (msg.chatgptMode) chatgptMode = msg.chatgptMode;
        if (msg.frontmostApp) frontAppBadge.textContent = msg.frontmostApp;
        renderChannels();
        renderMacros();
      } else if (msg.type === 'chatgpt_mode' && msg.mode) {
        chatgptMode = msg.mode;
        renderChannels();
      } else if (msg.type === 'state') {
        if (msg.chatgptMode) chatgptMode = msg.chatgptMode;
        if (msg.activeChannelId) {
          activeChannelId = msg.activeChannelId;
          renderChannels();
        }
        if (msg.frontmostApp) {
          frontAppBadge.textContent = msg.frontmostApp;
        }
      } else if (msg.type === 'ack') {
        if (msg.screenshotUrl) {
          openShotPreview(msg.screenshotUrl);
        }
        showToast(msg.message, msg.ok ? 'ok' : 'error');
      }
    });

    ws.addEventListener('close', function () {
      setConnState('offline');
      setTimeout(connect, 2000);
    });

    ws.addEventListener('error', function () {
      setConnState('offline');
    });
  }

  connect();
})();
