// Main Program

var pttchrome = {};

pttchrome.App = function(onInitializedCallback, options) {

  this.CmdHandler = document.getElementById('cmdHandler');
  this.CmdHandler.setAttribute('useMouseBrowsing', '1');
  this.CmdHandler.setAttribute('doDOMMouseScroll','0');
  //this.CmdHandler.setAttribute('useMouseUpDown', '0');
  //this.CmdHandler.setAttribute('useMouseSwitchPage', '0');
  //this.CmdHandler.setAttribute("useMouseReadThread", '0');
  this.CmdHandler.setAttribute('useTextDragAndDrop', '0');
  this.CmdHandler.setAttribute('webContextMenu', '1');
  this.CmdHandler.setAttribute('SavePageMenu', '1');
  this.CmdHandler.setAttribute('EmbeddedPlayerMenu', '1');
  this.CmdHandler.setAttribute('PreviewPictureMenu', '0');
  this.CmdHandler.setAttribute('PushThreadMenu', '0');
  this.CmdHandler.setAttribute('OpenAllLinkMenu', '0');
  this.CmdHandler.setAttribute("MouseBrowseMenu", '0');
  this.CmdHandler.setAttribute('FileIoMenu', '0');
  this.CmdHandler.setAttribute('ScreenKeyboardMenu', '1');
  this.CmdHandler.setAttribute('ScreenKeyboardOpened', '0');
  this.CmdHandler.setAttribute('DragingWindow', '0');
  this.CmdHandler.setAttribute('MaxZIndex', 11);
  this.CmdHandler.setAttribute('allowDrag','0');
  this.CmdHandler.setAttribute('haveLink','0');
  //this.CmdHandler.setAttribute('onLink','0');
  //this.CmdHandler.setAttribute('onPicLink','0');
  this.CmdHandler.setAttribute('draging','0');
  this.CmdHandler.setAttribute('textSelected','0');
  this.CmdHandler.setAttribute('dragType','');
  this.CmdHandler.setAttribute('LastPicAddr', '0');
  this.CmdHandler.setAttribute('isMouseRightBtnDrag','0');

  this.CmdHandler.setAttribute('hideBookMarkLink','1');
  this.CmdHandler.setAttribute('hideSendLink','1');
  this.CmdHandler.setAttribute('hideBookMarkPage','1');
  this.CmdHandler.setAttribute('hideSendPage','1');
  this.CmdHandler.setAttribute('hideViewInfo','1');
  this.CmdHandler.setAttribute('SkipMouseClick','0');
  this.pref = null;

  var useSSH = getQueryVariable('ssh');
  if (useSSH == 'true' || options.ssh) {
    this.conn = new SecureShellConnection(this);
  } else {
    this.conn = new TelnetConnection(this);
  }
  this.conn.keepAlive = options.keepAlive;

  this.view = new TermView(24);
  this.buf = new TermBuf(80, 24);
  this.buf.setView(this.view);
  //this.buf.severNotifyStr=this.getLM('messageNotify');
  //this.buf.PTTZSTR1=this.getLM('PTTZArea1');
  //this.buf.PTTZSTR2=this.getLM('PTTZArea2');
  this.view.setBuf(this.buf);
  this.view.setConn(this.conn);
  this.view.setCore(this);
  this.parser = new lib.AnsiParser(this.buf);

  //new pref - start
  this.antiIdleStr = '\x1b\x1b';
  this.antiIdleTime = 0;
  this.idleTime = 0;
  //new pref - end
  this.connectState = 0;
  this.connectedUrl = { site:'ptt.cc', port:23 };

  // for picPreview
  this.curX = 0;
  this.curY = 0;

  this.inputArea = document.getElementById('t');
  this.BBSWin = document.getElementById('BBSWindow');

  // horizontally center bbs window
  this.BBSWin.setAttribute("align", "center");
  this.view.mainDisplay.style.transformOrigin = 'center';

  this.mouseLeftButtonDown = false;
  this.mouseRightButtonDown = false;

  this.inputAreaFocusTimer = null;
  this.alertBeforeUnload = false;
  this.modalShown = false;

  this.inputHelper = new InputHelper(this);
  this.pushInsights = new PushInsights(this);
  this.driveSync = new DriveSync(this);
  this.factCheck = new FactCheck(this);
  this.updater = new JJUpdater(this);
  this.spamGuard = new SpamGuard(this);
  this.reader = new PttReader(this);
  this.mobile = new JJMobile(this);  // phone keys and layout (Android app only)
  this.mobile.setup();

  this.navigateTo = { board: getQueryVariable('board'), aid: getQueryVariable('aid') };
  this.navigationDone = false;

  this.lastSelection = null;

  this.waterball = { userId: '', message: '' };
  this.appFocused = true;

  this.endTurnsOnLiveUpdate = false;
  this.copyOnSelect = false;
  var version = window.navigator.userAgent.match(/Chrom(e|ium)\/(\d+)\./);
  if (version && version.length > 2) {
    this.chromeVersion = parseInt(version[2], 10);
  }

  var self = this;
  this.CmdHandler.addEventListener("OverlayCommand", function(e) {
    self.overlayCommandListener(e);
  }, false);

  window.addEventListener('click', function(e) {
    self.mouse_click(e);
  }, false);

  window.addEventListener('mousedown', function(e) {
    self.mouse_down(e);
  }, false);

  $(window).mousedown(function(e) {
    var ret = self.middleMouse_down(e);
    if (ret === false) {
      return false;
    }
  });

  window.addEventListener('mouseup', function(e) {
    self.mouse_up(e);
  }, false);

  document.addEventListener('mousemove', function(e) {
    self.mouse_move(e);
  }, false);

  document.addEventListener('mouseover', function(e) {
    self.mouse_over(e);
  }, false);

  window.addEventListener('mousewheel', function(e) {
    self.mouse_scroll(e);
  }, true);

  window.addEventListener('contextmenu', function(e) {
    self.context_menu(e);
  }, false);

  window.addEventListener('focus', function(e) {
    self.appFocused = true;
    if (self.view.titleTimer) {
      self.view.titleTimer.cancel();
      self.view.titleTimer = null;
      document.title = 'JJptt';
      self.view.notif.close();
    }
  }, false);

  window.addEventListener('blur', function(e) {
    self.appFocused = false;
  }, false);

  this.view.innerBounds = this.getWindowInnerBounds();
  this.view.firstGridOffset = this.getFirstGridOffsets();
  window.onresize = function() {
    self.onWindowResize();
  };
  this.view.picPreview.addEventListener('load', function(e) {
    if (self.view.picPreviewShouldShown) {
      self.view.picPreview.style.display = 'block';
      self.view.picLoading.style.display = 'none';
      self.updatePicPreviewPosition();
    }
  });

  this.isFromApp = (options.from === 'app');
  window.addEventListener('message', function(e) {
    var msg = e.data;
    if (self.isFromApp && msg.action === 'newwindow' && self.appConn && self.appConn.isConnected) {
      self.appConn.appPort.postMessage({ action: 'newWindow', data: msg.data });
    } else if (msg.action == 'navigate') {
      self.navigationDone = false;
      self.navigateTo = msg.data;
      self.conn.send('\x1b[D\x1b[D\x1b[D\x1b[D\x1b[D\x1b[D');
    }
  });

  this.dblclickTimer=null;
  this.mbTimer=null;
  this.timerEverySec=null;
  this.pushthreadAutoUpdateCount = 0;
  this.maxPushthreadAutoUpdateCount = -1;
  this.onWindowResize();
  this.setupConnectionAlert();
  this.setupLiveHelper();
  this.setupOtherSiteInput();
  this.setupContextMenus();
  this.contextMenuShown = false;

  this.pref = new PttChromePref(this, onInitializedCallback);
  this.appConn = null;
  // load the settings after the app connection is made
  this.setupAppConnection(function() {
    self.appConn.appPort.postMessage({ action: 'getSymFont' });
    // call getStorage to trigger load setting
    self.pref.getStorage();
  });

  // init touch only if chrome is higher than version 36 (the Android app has
  // its own gestures, js/mobile.js)
  if (this.chromeVersion && this.chromeVersion >= 37 && !lib.isApp()) {
    this.touch = new pttchrome.TouchController(this);
  }
};

pttchrome.App.prototype.setupAppConnection = function(callback) {
  var self = this;
  this.appConn = new lib.AppConnection({
    onConnect: self.onConnect.bind(self),
    onDisconnect: self.onClose.bind(self),
    onReceive: self.conn.onDataAvailable.bind(self.conn),
    onSent: null,
    onPasteDone: self.onPasteDone.bind(self),
    onStorageDone: self.pref.onStorageDone.bind(self.pref),
    onSymFont: self.onSymFont.bind(self)
  });
  this.appConn.connect(callback);
};

pttchrome.App.prototype.connect = function(url) {
  var self = this;
  var port = 23;
  var splits = url.split(/:/g);
  document.title = 'JJptt';  // the tab says JJptt, not ptt.cc
  if (splits.length == 2) {
    url = splits[0];
    port = parseInt(splits[1]);
  }
  this.connectedUrl.site = url;
  this.connectedUrl.port = port;

  if (!this.appConn.isConnected) {
    this.setupAppConnection(function() {
      dumpLog(DUMP_TYPE_LOG, "connect to " + url);
      self.conn.connect(url, port);
    });
  } else {
    dumpLog(DUMP_TYPE_LOG, "connect to " + url);
    this.conn.connect(url, port);
  }
};

pttchrome.App.prototype.onConnect = function() {
  this.conn.isConnected = true;
  $('#connectionAlert').hide();
  dumpLog(DUMP_TYPE_LOG, "pttchrome onConnect");
  this.connectState = 1;
  this.updateTabIcon('connect');
  this.idleTime = 0;
  var self = this;
  this.timerEverySec = setTimer(true, function() {
    self.antiIdle();
    self.view.onBlink();
    self.incrementCountToUpdatePushthread();
  }, 1000);
  this.view.resetCursorBlink();
  this.connectedAt = Date.now();
  clearTimeout(this.reconnectTimer);
  var buf = this.buf;
  if (buf.noKickOnce) setTimeout(function() { buf.noKickOnce = false; }, 30000);  // (no question about it came)
  if (this.alertBeforeUnload)   this.regExitAlert();
  if (typeof JJFrame !== 'undefined') JJFrame.onConnect();
};

pttchrome.App.prototype.onData = function(data) {
//dumpLog(DUMP_TYPE_LOG, "pttchrome onData");
  this.lastDataAt = Date.now();  // the app checks the connection is alive by it
  this.parser.feed(data);
  if (typeof JJFrame !== 'undefined') JJFrame.onData();  // welcome screen goes

  if (!this.appFocused && this.view.enableNotifications) {
    // parse received data for waterball
    var wb = data.b2u().parseWaterball();
    if (wb) {
      if ('userId' in wb) {
        this.waterball.userId = wb.userId;
      }
      if ('message' in wb) {
        this.waterball.message = wb.message;
      }
      this.view.showWaterballNotification();
    }
  }
};

pttchrome.App.prototype.onClose = function() {
  dumpLog(DUMP_TYPE_LOG, "pttchrome onClose");
  if (this.timerEverySec) {
    this.timerEverySec.cancel();
  }
  if (this.view.cursorBlinkTimer) {
    this.view.cursorBlinkTimer.cancel();
  }
  this.conn.isConnected = false;

  this.cancelMbTimer();
  this.unregExitAlert();

  this.connectState = 2;
  this.idleTime = 0;

  $('#connectionAlert').show();
  this.updateTabIcon('disconnect');
  if (typeof JJFrame !== 'undefined') JJFrame.onClose();  // welcome screen off, light off
  this.scheduleReconnect();
};

// The connection dropped (Wi-Fi, the relay, PTT busy on election night):
// connected again by itself after 2 s, 4 s, 8 s ... a minute, the alert
// counting down (its button still does it at once). Not after leaving on
// purpose (再見 / 登出), an idle timeout or a refused login, and at most
// RECONNECT_MAX times in RECONNECT_SPAN; the other login of the same account
// is never kicked by it (TermBuf.noKickOnce). The app has its own (JJPtt).
pttchrome.App.RECONNECT_WAITS = [2, 4, 8, 15, 30, 60];
pttchrome.App.RECONNECT_MAX = 6;
pttchrome.App.RECONNECT_SPAN = 10 * 60 * 1000;
pttchrome.App.NO_RECONNECT = /再見|下次再來|期待您|登出|閒置|未動作|密碼不對|錯誤次數|帳號.*停權|系統過載|請稍後再來/;
pttchrome.App.prototype.scheduleReconnect = function() {
  if (lib.isApp && lib.isApp()) return;
  var self = this, A = pttchrome.App;
  clearTimeout(this.reconnectTimer);
  var text = '';
  try {
    for (var r = 0; r < (this.buf.rows || 24); ++r) text += this.buf.getRowText(r, 0, this.buf.cols) + '\n';
  } catch (e) {}
  if (A.NO_RECONNECT.test(text)) return;
  var now = Date.now();
  this.reconnects = (this.reconnects || []).filter(function(t) { return now - t < A.RECONNECT_SPAN; });
  if (this.reconnects.length >= A.RECONNECT_MAX) return;
  var tries = this.reconnects.length;
  var left = A.RECONNECT_WAITS[Math.min(tries, A.RECONNECT_WAITS.length - 1)];
  var base = i18n('alert_connectionText');
  var tick = function() {
    if (self.connectState === 1 || $('#connectionAlert').css('display') === 'none') { self.reconnecting = false; return; }
    if (left <= 0) {
      self.reconnecting = false;
      self.reconnects.push(Date.now());
      self.buf.noKickOnce = true;
      $('#connectionAlertText').text(base);
      $('#connectionAlertReconnect').click();
      return;
    }
    $('#connectionAlertText').text(i18n('alert_autoReconnect').replace('%s', left));
    self.reconnecting = true;
    if (typeof JJFrame !== 'undefined') JJFrame.tick();
    left--;
    self.reconnectTimer = setTimeout(tick, 1000);
  };
  tick();
};

pttchrome.App.prototype.sendData = function(str) {
  if (this.connectState == 1)
    this.conn.convSend(str);
};

pttchrome.App.prototype.sendCmdData = function(str) {
  if (this.connectState == 1)
    this.conn.send(str);
};

pttchrome.App.prototype.cancelMbTimer = function() {
  if (this.mbTimer) {
    this.mbTimer.cancel();
    this.mbTimer = null;
  }
};

pttchrome.App.prototype.setMbTimer = function() {
  this.cancelMbTimer();
  var _this = this;
  this.mbTimer = setTimer(false, function() {
    _this.mbTimer.cancel();
    _this.mbTimer = null;
    _this.CmdHandler.setAttribute('SkipMouseClick', '0');
  }, 100);
};

pttchrome.App.prototype.cancelDblclickTimer = function() {
  if (this.dblclickTimer) {
    this.dblclickTimer.cancel();
    this.dblclickTimer = null;
  }
};

pttchrome.App.prototype.setDblclickTimer = function() {
  this.cancelDblclickTimer();
  var _this = this;
  this.dblclickTimer = setTimer(false, function() {
    _this.dblclickTimer.cancel();
    _this.dblclickTimer = null;
  }, 350);
};

pttchrome.App.prototype.setInputAreaFocus = function() {
  if (this.modalShown || (this.touch && this.touch.touchStarted))
    return;
  //this.DocInputArea.disabled="";
  this.inputArea.focus();
};

pttchrome.App.prototype.setupLiveHelper = function() {
  $('#liveHelperEnable').text(i18n('liveHelperEnable'));
  $('#liveHelperSpan').text(i18n('liveHelperSpan'));
  $('#liveHelperSpanSec').text(i18n('liveHelperSpanSec'));

  var self = this;
  $('#liveHelperEnable').click(function(e) {
    self.onLiveHelperEnableClicked(true);
  });
  $('#liveHelperEnable').tooltip({title:'Alt + r'});

  $('#liveHelperSec').change(function(e) {
    var sec = $(this).val();
    if (sec < 1) {
      sec = 1;
      $(this).val(sec);
    }
    var enableThis = $('#liveHelperEnable').hasClass('active');
    if (enableThis) {
      self.setAutoPushthreadUpdate(sec);
    }
  });

  $('#liveHelperClose').click(function(e) {
    $('#liveHelper').hide();
  });
};

pttchrome.App.prototype.onLiveHelperEnableClicked = function(fromUi) {
  var enableThis = !$('#liveHelperEnable').hasClass('active');
  if (enableThis) {
    // cancel easy reading mode first
    this.view.useEasyReadingMode = false;
    this.switchToEasyReadingMode();
    var sec = $('#liveHelperSec').val();
    this.setAutoPushthreadUpdate(sec);
    if (!fromUi) {
      $('#liveHelperEnable').addClass('active');
    }
  } else {
    this.disableLiveHelper(fromUi);
  }
};

pttchrome.App.prototype.disableLiveHelper = function(fromUi) {
  this.setAutoPushthreadUpdate(-1);
  if (!fromUi) {
    $('#liveHelperEnable').removeClass('active');
  }
};

pttchrome.App.prototype.switchToEasyReadingMode = function(doSwitch) {
  this.buf.cancelPageDownAndResetPrevPageState();
  if (doSwitch) {
    this.disableLiveHelper();
    // clear the deep cloned copy of lines
    this.buf.pageLines = [];
    if (this.buf.pageState == 3) this.view.conn.send('\x1b[D\x1b[C'); //this.view.conn.send('qr');
  } else {
    this.view.mainContainer.style.paddingBottom = '';
    this.view.lastRowIndex = 22;
    this.view.lastRowDiv.style.display = '';
    this.view.replyRowDiv.style.display = '';
    this.view.fbSharingDiv.style.display = '';
    this.view.hideFbSharing = true;
    // clear the deep cloned copy of lines
    this.buf.pageLines = [];
  }
  // request the full screen
  this.view.conn.send('^L'.unescapeStr());
};

pttchrome.App.prototype.setupConnectionAlert = function() {
  $('#connectionAlertReconnect').empty();
  $('#connectionAlertHeader').text(i18n('alert_connectionHeader'));
  $('#connectionAlertText').text(i18n('alert_connectionText'));
  $('#connectionAlertReconnect').text(i18n('alert_connectionReconnect'));
  $('#connectionAlertPortOption1').text(i18n('alert_connectionPortOption1'));
  $('#connectionAlertPortOption2').text(i18n('alert_connectionPortOption2'));

  var self = this;
  $('#connectionAlertReconnect').click(function(e) {
    self.connect(self.connectedUrl.site);
    $('#connectionAlert').hide();
  });
  $('#connectionAlertPortOption2').click(function(e) {
    var port = 443;
    var site = 'ptt.cc';
    if (self.connectedUrl.site) {
      site = self.connectedUrl.site;
    }

    if (self.isFromApp) {
      /*
       * fixing a problem url won't open tab in packaged app mode:
       * - this used to happen only when user click on "try 443 port" after a
       * disconnection.
       * - it seems to related with the window.location.replace method
       */

      self.connect(site + ':' + port);
    } else {
      window.location.replace('?site=' + site + ':'+ port);
    }
  });
};

pttchrome.App.prototype.setupOtherSiteInput = function() {
  var self = this;
  $('#siteModal input').attr('placeholder', i18n('input_sitePlaceholder'));
  $('#siteModal input').keyup(function(e) {
    if (e.keyCode == 13) {
      var url = $(this).val();
      if (self.appConn && self.appConn.isConnected) {
        self.appConn.disconnect();
        self.onClose();
      }
      self.connect(url);
      $('#siteModal').modal('hide');
    }
  });
  $('#siteModal').on('shown.bs.modal', function(e) {
    $('#connectionAlert').hide();
    self.modalShown = true;
    $('#siteModal input').val('');
    $('#siteModal input').focus();
  });
  $('#siteModal').on('hidden.bs.modal', function(e) {
    $('#connectionAlert').hide();
    self.modalShown = false;
  });

};

pttchrome.App.prototype.doCopy = function(str) {
  var port = this.appConn.appPort;
  if (!port)
    return;

  if (str.indexOf('\x1b') < 0) {
    str = str.replace(/\r\n/g, '\r');
    str = str.replace(/\n/g, '\r');
    str = str.replace(/ +\r/g, '\r');
  }
  
  // Doing copy by having the launch.js read message
  // and then copy onto clipboard
  if (this.appConn.isConnected) {
    port.postMessage({ action: 'copy', data: str });
  }
};

pttchrome.App.prototype.doCopyAnsi = function() {
  if (!this.lastSelection)
    return;

  var selection = this.lastSelection;
  var pageLines = null;
  if (this.view.useEasyReadingMode && this.buf.pageState == 3) {
    pageLines = this.buf.pageLines;
  }

  var ansiText = '';
  if (selection.start.row == selection.end.row) {
    ansiText += this.buf.getText(selection.start.row, selection.start.col, selection.end.col+1, true, true, false, pageLines);
  } else {
    for (var i = selection.start.row; i <= selection.end.row; ++i) {
      var scol = 0;
      var ecol = this.buf.cols-1;
      if (i == selection.start.row) {
        scol = selection.start.col;
      } else if (i == selection.end.row) {
        ecol = selection.end.col;
      }
      ansiText += this.buf.getText(i, scol, ecol+1, true, true, false, pageLines);
      if (i != selection.end.row ) {
        ansiText += '\r';
      }
    }
  }

  //console.log(ansiText);
  this.doCopy(ansiText);
};

pttchrome.App.prototype.doPaste = function() {
  var port = this.appConn.appPort;
  if (!port)
    return;
  
  // Doing paste by having the launch.js read the clipboard data
  // and then send the content on the onPasteDone
  if (this.appConn.isConnected) {
    port.postMessage({ action: 'paste' });
  }
};

pttchrome.App.prototype.onPasteDone = function(content) {
  //this.conn.convSend(content);
  this.view.onTextInput(content, true);
};

pttchrome.App.prototype.onSymFont = function(content) {
  var css = '@font-face { font-family: MingLiUNoGlyph; src: url('+content.data+'); }';
  var style = document.createElement('style');
  style.type = 'text/css';
  style.innerHTML = css;
  document.getElementsByTagName('head')[0].appendChild(style);
};

pttchrome.App.prototype.doSelectAll = function() {
  window.getSelection().selectAllChildren(this.view.mainDisplay);
};

pttchrome.App.prototype.doSearchGoogle = function(searchTerm) {
  window.open('http://google.com/search?q='+searchTerm);
};

pttchrome.App.prototype.doOpenUrlNewTab = function(a) {
  var e = document.createEvent('MouseEvents');
  e.initMouseEvent("click", true, true, window, 0, 0, 0, 0, 0, true, false, false, false, 0, null);
  a.dispatchEvent(e);
};

pttchrome.App.prototype.doGoToOtherSite = function() {
  $('#siteModal').modal('show');
};

pttchrome.App.prototype.incrementCountToUpdatePushthread = function(interval) {
  if (this.maxPushthreadAutoUpdateCount == -1) {
    this.pushthreadAutoUpdateCount = 0;
    return;
  }

  if (++this.pushthreadAutoUpdateCount >= this.maxPushthreadAutoUpdateCount) {
    this.pushthreadAutoUpdateCount = 0;
    if (this.buf.pageState == 3 || this.buf.pageState == 2) {
      //this.view.conn.send('qrG');
      this.view.conn.send('\x1b[D\x1b[C\x1b[4~');
    }
  }
};
pttchrome.App.prototype.setAutoPushthreadUpdate = function(seconds) {
  this.maxPushthreadAutoUpdateCount = seconds;
};

pttchrome.App.prototype.doAddBlacklistUserId = function(userid) {
  if (!this.pref.enableBlacklist) {
    // Adding someone means the user wants the blacklist on (faded).
    this.pref.values.blacklistMode = 0;
    this.pref.setStorage({ values: { blacklistMode: 0 } });
    this.onPrefChange(this.pref, 'blacklistMode');
    $('#opt_blacklistMode select').val(0);
  }
  this.pref.blacklistedUserIds[userid] = true;
  this.pref.setBlacklistValue();
  this.pref.setBlacklistStorage();
  if (this.view.useEasyReadingMode && this.buf.startedEasyReading) {
    $('.blu_'+userid).attr('style', this.view.blacklistedRowStyle());
  } else {
    this.view.redraw(true);
  }
  this.showToast(i18n('toast_blacklisted').replace('%s', userid));
};

pttchrome.App.prototype.doRemoveBlacklistUserId = function(userid) {
  delete this.pref.blacklistedUserIds[userid];
  this.pref.removeTempBlacklist(userid);
  this.pref.setBlacklistValue();
  this.pref.setBlacklistStorage();
  if (this.view.useEasyReadingMode && this.buf.startedEasyReading) {
    $('.blu_'+userid).removeAttr('style');
  } else {
    this.view.redraw(true);
  }
};

pttchrome.App.prototype.doAddWatchUserId = function(userid) {
  var note = window.prompt(i18n('prompt_watchNote').replace('%s', userid), '');
  if (note === null) return;  // cancelled
  this.pref.watchlistedUserIds[userid] = note.trim();
  this.pref.setWatchlistStorage();
  this.pushInsights.annotate();
};

pttchrome.App.prototype.doSetUserNote = function(userid) {
  var notes = this.pref.notedUserIds;
  var name = this.pref.customListName();
  var note = window.prompt(i18n('prompt_userNote').replace('%s', userid).replace('%l', name), notes[userid] || '');
  if (note === null) return;  // cancelled
  notes[userid] = note.trim();
  this.pref.setNotesStorage();
  this.pushInsights.annotate();
};

pttchrome.App.prototype.doRemoveUserNote = function(userid) {
  delete this.pref.notedUserIds[userid];
  this.pref.setNotesStorage();
  this.pushInsights.annotate();
};

// Ask an AI chat site whether some text is true: opens the chosen site in a
// new tab with the question filled in (no API key needed).
pttchrome.App.AI_URLS = [
  'https://chatgpt.com/?q=%s',
  'https://claude.ai/new?q=%s',
  'https://www.perplexity.ai/search?q=%s',
  'https://grok.com/?q=%s',
  'https://copilot.microsoft.com/?q=%s'
];

// promptOverride: a question to use instead of the "is this true?" one
pttchrome.App.prototype.askAi = function(text, promptOverride, maxLen) {
  var values = this.pref.values || {};
  text = String(text || '').replace(/\u00a0/g, ' ').trim();
  if (!text) return;
  maxLen = maxLen || 3000;
  if (text.length > maxLen) text = text.slice(0, maxLen) + '…';
  var service = parseInt(values.aiService, 10) || 0;
  var url = pttchrome.App.AI_URLS[service] || '';
  if (service >= pttchrome.App.AI_URLS.length) url = String(values.aiCustomUrl || '').trim();
  if (!url) {
    this.showToast(i18n('ai_noUrl'), 4000);
    return;
  }
  var prompt = promptOverride || String(values.aiPrompt || '').trim() || '%s';
  prompt = prompt.indexOf('%s') >= 0 ? prompt.replace('%s', text) : prompt + '\n\n' + text;
  var q = encodeURIComponent(prompt);
  window.open(url.indexOf('%s') >= 0 ? url.replace('%s', q) : url + q, '_blank', 'noreferrer');
};

pttchrome.App.prototype.doRemoveWatchUserId = function(userid) {
  delete this.pref.watchlistedUserIds[userid];
  this.pref.setWatchlistStorage();
  this.pushInsights.annotate();
};

// Opened from the toolbar icon while other JJptt tabs are open: offer to
// close them (they would also hold duplicate PTT logins).
pttchrome.App.prototype.checkOtherTabs = function() {
  if (getQueryVariable('opened') !== 'icon') return;
  try {
    history.replaceState(null, '', location.pathname);  // don't ask again on reload
  } catch (e) {
  }
  if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.getContexts || !chrome.tabs) return;
  var self = this;
  chrome.tabs.getCurrent(function(current) {
    var myId = current ? current.id : -1;
    chrome.runtime.getContexts({ contextTypes: ['TAB'] }, function(contexts) {
      var ids = (contexts || []).filter(function(c) {
        return c.tabId !== myId && c.tabId >= 0 && /\/app\.html/.test(c.documentUrl || '');
      }).map(function(c) { return c.tabId; });
      ids = ids.filter(function(id, i) { return ids.indexOf(id) === i; });
      if (ids.length) self.askCloseTabs(ids);
    });
  });
};

pttchrome.App.prototype.askCloseTabs = function(ids) {
  var self = this;
  var box = document.createElement('div');
  box.id = 'jjTabsDialog';
  var msg = document.createElement('div');
  msg.className = 'jj-dialog-text';
  msg.textContent = i18n('tabs_question').replace('%s', ids.length);
  var close = document.createElement('button');
  close.type = 'button';
  close.className = 'btn btn-primary';
  close.textContent = i18n('tabs_close');
  var keep = document.createElement('button');
  keep.type = 'button';
  keep.className = 'btn btn-default';
  keep.textContent = i18n('tabs_keep');
  var btns = document.createElement('div');
  btns.className = 'jj-dialog-buttons';
  btns.appendChild(close);
  btns.appendChild(keep);
  box.appendChild(msg);
  box.appendChild(btns);
  document.body.appendChild(box);
  this.modalShown = true;
  var done = function() {
    box.parentNode.removeChild(box);
    self.modalShown = false;
    self.setInputAreaFocus();
  };
  close.addEventListener('click', function() {
    chrome.tabs.remove(ids, function() {
      self.showToast(i18n('tabs_closed').replace('%s', ids.length));
    });
    done();
  });
  keep.addEventListener('click', done);
  close.focus();
};

// Fills PTT prompts with the user's usual answer, e.g. the push count for
// "搜尋推文數高於多少 (<0則搜噓文數) 的文章:" (Z in an article list). Only the
// value is typed; the user can edit it and presses Enter.
pttchrome.App.prototype.checkPrompts = function() {
  var v = parseInt(this.pref && this.pref.values ? this.pref.values.pushFilterDefault : 0, 10);
  var showing = false;
  for (var r = this.buf.rows - 1; r >= this.buf.rows - 3; --r) {
    if (this.buf.getRowText(r, 0, this.buf.cols).indexOf('\u641c\u5c0b\u63a8\u6587\u6578\u9ad8\u65bc\u591a\u5c11') >= 0) {  // 搜尋推文數高於多少
      showing = true;
      break;
    }
  }
  if (!showing) {
    this.pushFilterFilled = false;
    return;
  }
  if (this.pushFilterFilled || !v) return;
  this.pushFilterFilled = true;
  this.conn.send(String(v));
};

// Tells the user once after JJptt was updated to a new version.
pttchrome.App.prototype.announceUpdate = function() {
  var key = 'jjptt.lastSeenVersion';
  var seen = lib.safeGetItem(key);
  lib.safeSetItem(key, JJPTT_VERSION);
  if (seen && seen !== JJPTT_VERSION) {
    this.showToast(i18n('toast_updated').replace('%s', JJPTT_VERSION), 8000);
  }
};

pttchrome.App.prototype.showToast = function(text, duration) {
  var toast = document.getElementById('jjToast');
  if (!toast) return;
  toast.textContent = text;
  toast.classList.add('show');
  clearTimeout(this.toastTimer);
  this.toastTimer = setTimeout(function() {
    toast.classList.remove('show');
  }, duration || 2000);
};

pttchrome.App.prototype.doSettings = function() {
  $('#prefModal').modal('show');
};

pttchrome.App.prototype.onWindowResize = function() {
  this.view.innerBounds = this.getWindowInnerBounds();
  this.view.fontResize();

  if (this.modalShown) {
    var width = document.documentElement.clientWidth * 0.7;
    width = (width > 730) ? width : 730;
    width -= 190;
    var height = document.documentElement.clientHeight * 0.9;
    height = (height > 400) ? height: 400;
    height -= 76;
    $('#prefModal .modal-body').css('height', height + 'px');
    $('#prefModal .modal-body').css('width', width + 'px');
    $('#opt_blacklistedUsers').css('height', Math.max(100, height-420) + 'px');
  }
};

pttchrome.App.prototype.switchMouseBrowsing = function() {
  if (this.CmdHandler.getAttribute('useMouseBrowsing')=='1') {
    this.CmdHandler.setAttribute('useMouseBrowsing', '0');
    this.buf.useMouseBrowsing=false;
  } else {
    this.CmdHandler.setAttribute('useMouseBrowsing', '1');
    this.buf.useMouseBrowsing=true;
  }

  if (!this.buf.useMouseBrowsing) {
    this.buf.BBSWin.style.cursor = 'auto';
    this.buf.clearHighlight();
    this.buf.mouseCursor=0;
    this.buf.nowHighlight=-1;
    this.buf.tempMouseCol=0;
    this.buf.tempMouseRow=0;
  } else {
    this.buf.resetMousePos();
    this.view.redraw(true);
    this.view.updateCursorPos();
  }
};

pttchrome.App.prototype.antiIdle = function() {
  if (this.antiIdleTime && this.idleTime > this.antiIdleTime) {
    if (this.antiIdleStr !== '' && this.connectState == 1)
      this.conn.send(this.antiIdleStr);
  } else {
    if (this.connectState == 1)
      this.idleTime += 1000;
  }
};

pttchrome.App.prototype.updateTabIcon = function(aStatus) {
  var icon = 'icon/logo.png';
  switch (aStatus) {
    case 'connect':
      icon =  'icon/logo_connect.png';
      this.setInputAreaFocus();
      break;
    case 'disconnect':
      icon =  'icon/logo_disconnect.png';
      break;
    default:
      break;
  }

  var link = document.querySelector("link[rel~='icon']");
  if (!link) {
    link = document.createElement("link");
    link.setAttribute("rel", "icon");
    link.setAttribute("href", icon);
    document.head.appendChild(link);
  } else {
    link.setAttribute("href", icon);
  }
};

// use this method to get better window size in case of page zoom != 100%
pttchrome.App.prototype.getWindowInnerBounds = function() {
  var f = this.frameInsets(true);  // a classic window frame (js/frame_style.js)
  var width = document.documentElement.clientWidth - f.left - f.right - this.view.bbsViewMargin * 2;
  var height = document.documentElement.clientHeight - f.top - f.bottom - this.view.bbsViewMargin * 2;
  var bounds = {
    width: width,
    height: height
  };
  return bounds;
};

pttchrome.App.prototype.getFirstGridOffsets = function() {
  var firstGrid = $(".main span[srow='0']")[0];
  var offsets = {
    top: firstGrid.offsetTop,
    left: firstGrid.offsetLeft
  };
  return offsets;
};

// The terminal's offset from the window's corner when a classic frame is on;
// remeasure after the window changed size.
pttchrome.App.prototype.frameInsets = function(remeasure) {
  if (typeof JJFrame === 'undefined') return { top: 0, left: 0, right: 0, bottom: 0 };
  if (remeasure) JJFrame.onResize();
  return JJFrame.insets();
};

pttchrome.App.prototype.clientToPos = function(cX, cY) {
  var x;
  var y;
  var f = this.frameInsets();
  cX -= f.left;
  cY -= f.top;
  var w = this.view.innerBounds.width;
  var h = this.view.innerBounds.height;
  if (this.view.horizontalAlignCenter && (this.view.scaleX != 1 || this.view.scaleY != 1)) {
    x = cX - ((w - (this.view.chw * this.buf.cols) * this.view.scaleX) / 2);
    y = cY - ((h - (this.view.chh * this.buf.rows) * this.view.scaleY) / 2);
  } else {
    x = cX - parseFloat(this.view.firstGridOffset.left);
    y = cY - parseFloat(this.view.firstGridOffset.top);
  }
  var col = Math.floor(x / (this.view.chw * this.view.scaleX));
  var row = Math.floor(y / (this.view.chh * this.view.scaleY));

  if (row < 0)
    row = 0;
  else if (row >= this.buf.rows-1)
    row = this.buf.rows-1;
  row = this.view.rowOfSlot(row);  // reversed / filtered article list

  if (col < 0)
    col = 0;
  else if (col >= this.buf.cols-1)
    col = this.buf.cols-1;

  return {col: col, row: row};
};

pttchrome.App.prototype.onMouse_click = function (cX, cY) {
  if (!this.conn.isConnected)
    return;
  if (this.inputHelper.clickedOn) {
    this.inputHelper.clickedOn = false;
    return;
  }

  // disable auto update pushthread if any command is issued;
  this.disableLiveHelper();

  switch (this.buf.mouseCursor) {
    case 1:
      if (this.view.useEasyReadingMode && this.buf.startedEasyReading) {
        this.buf.sendCommandAfterUpdate = 'skipOne';
      }
      this.conn.send('\x1b[D');  //Arrow Left
      break;
    case 2:
      if (this.view.useEasyReadingMode && this.buf.startedEasyReading) {
        this.view.mainDisplay.scrollTop -= this.view.chh * this.view.easyReadingTurnPageLines;
      } else {
        this.conn.send('\x1b[5~'); //Page Up
      }
      break;
    case 3:
      if (this.view.useEasyReadingMode && this.buf.startedEasyReading) {
        this.view.mainDisplay.scrollTop += this.view.chh * this.view.easyReadingTurnPageLines;
      } else {
        this.conn.send('\x1b[6~'); //Page Down
      }
      break;
    case 4:
      if (this.view.useEasyReadingMode && this.buf.startedEasyReading) {
        this.view.mainDisplay.scrollTop = 0;
      } else {
        this.conn.send('\x1b[1~'); //Home
      }
      break;
    case 5:
      if (this.view.useEasyReadingMode && this.buf.startedEasyReading) {
        this.view.mainDisplay.scrollTop = this.view.mainContainer.clientHeight;
      } else {
        this.conn.send('\x1b[4~'); //End
      }
      break;
    case 6:
      if (this.buf.nowHighlight != -1) {
        var sendstr = '';
        if (this.buf.cur_y > this.buf.nowHighlight) {
          var count = this.buf.cur_y - this.buf.nowHighlight;
          for (var i = 0; i < count; ++i)
            sendstr += '\x1b[A'; //Arrow Up
        } else if (this.buf.cur_y < this.buf.nowHighlight) {
          var count = this.buf.nowHighlight - this.buf.cur_y;
          for (var i = 0; i < count; ++i)
            sendstr += '\x1b[B'; //Arrow Down
        }
        sendstr += '\r';
        this.conn.send(sendstr);
      }
      break;
    case 7:
      var pos = this.clientToPos(cX, cY);
      var sendstr = '';
      if (this.buf.cur_y > pos.row) {
        var count = this.buf.cur_y - pos.row;
        for (var i = 0; i < count; ++i)
          sendstr += '\x1b[A'; //Arrow Up
      } else if (this.buf.cur_y < pos.row) {
        var count = pos.row - this.buf.cur_y;
        for (var i = 0; i < count; ++i)
          sendstr += '\x1b[B'; //Arrow Down
      }
      sendstr += '\r';
      this.conn.send(sendstr);
      break;
    case 0:
      if (this.view.useEasyReadingMode && this.buf.startedEasyReading) {
        this.buf.sendCommandAfterUpdate = 'skipOne';
      }
      this.conn.send('\x1b[D'); //Arrow Left
      break;
    case 8:
      if (this.view.useEasyReadingMode && this.buf.startedEasyReading) {
        this.buf.cancelPageDownAndResetPrevPageState();
      } 
      this.conn.send('['); //Previous post with the same title
      break;
    case 9:
      if (this.view.useEasyReadingMode && this.buf.startedEasyReading) {
        this.buf.cancelPageDownAndResetPrevPageState();
      } 
      this.conn.send(']'); //Next post with the same title
      break;
    case 10:
      if (this.view.useEasyReadingMode && this.buf.startedEasyReading) {
        this.buf.cancelPageDownAndResetPrevPageState();
      } 
      this.conn.send('='); //First post with the same title
      break;
    case 12:
      if (this.view.useEasyReadingMode && this.buf.startedEasyReading) {
        this.buf.cancelPageDownAndResetPrevPageState();
      } 
      this.conn.send('\x1b[D\r\x1b[4~'); //Refresh post / pushed texts
      break;
    case 13:
      if (this.view.useEasyReadingMode && this.buf.startedEasyReading) {
        this.buf.cancelPageDownAndResetPrevPageState();
      } 
      this.conn.send('\x1b[D\r\x1b[4~[]'); //Last post with the same title (LIST)
      break;
    case 14:
      if (this.view.useEasyReadingMode && this.buf.startedEasyReading) {
        this.buf.cancelPageDownAndResetPrevPageState();
      } 
      this.conn.send('\x1b[D\x1b[4~[]\r'); //Last post with the same title (READING)
      break;
    default:
      //do nothing
      break;
  }
};

pttchrome.App.prototype.overlayCommandListener = function (e) {
  var elm = e.target;
  var cmd = elm.getAttribute("pttChromeCommand");
  //dumpLog(DUMP_TYPE_LOG, cmd);
  if (elm) {
    if (elm.id == 'cmdHandler') {
      switch (cmd) {
        case "doArrowUp":
          if (this.view.useEasyReadingMode && this.buf.startedEasyReading) {
            if (this.view.mainDisplay.scrollTop === 0) {
              this.buf.cancelPageDownAndResetPrevPageState();
              this.conn.send('\x1b[D\x1b[A\x1b[C');
            } else {
              this.view.mainDisplay.scrollTop -= this.view.chh;
            }
          } else {
            this.conn.send('\x1b[A');
          }
          break;
        case "doArrowDown":
          if (this.view.useEasyReadingMode && this.buf.startedEasyReading) {
            if (this.view.mainDisplay.scrollTop >= this.view.mainContainer.clientHeight - this.view.chh * this.buf.rows) {
              this.buf.cancelPageDownAndResetPrevPageState();
              this.conn.send('\x1b[B');
            } else {
              this.view.mainDisplay.scrollTop += this.view.chh;
            }
          } else {
            this.conn.send('\x1b[B');
          }
          break;
        case "doPageUp":
          if (this.view.useEasyReadingMode && this.buf.startedEasyReading) {
            this.view.mainDisplay.scrollTop -= this.view.chh * this.view.easyReadingTurnPageLines;
          } else {
            this.conn.send('\x1b[5~');
          }
          break;
        case "doPageDown":
          if (this.view.useEasyReadingMode && this.buf.startedEasyReading) {
            this.view.mainDisplay.scrollTop += this.view.chh * this.view.easyReadingTurnPageLines;
          } else {
            this.conn.send('\x1b[6~');
          }
          break;
        case "previousThread":
          if (this.view.useEasyReadingMode && this.buf.startedEasyReading) {
            this.buf.cancelPageDownAndResetPrevPageState();
            this.conn.send('[');
          } else if (this.buf.pageState==2 || this.buf.pageState==3 || this.buf.pageState==4) {
            this.conn.send('[');
          }
          break;
        case "nextThread":
          if (this.view.useEasyReadingMode && this.buf.startedEasyReading) {
            this.buf.cancelPageDownAndResetPrevPageState();
            this.conn.send(']');
          } else if (this.buf.pageState==2 || this.buf.pageState==3 || this.buf.pageState==4) {
            this.conn.send(']');
          }
          break;
        case "doEnter":
          if (this.view.useEasyReadingMode && this.buf.startedEasyReading) {
            if (this.view.mainDisplay.scrollTop >= this.view.mainContainer.clientHeight - this.view.chh * this.buf.rows) {
              this.buf.cancelPageDownAndResetPrevPageState();
              this.conn.send('\r');
            } else {
              this.view.mainDisplay.scrollTop += this.view.chh;
            }
          } else {
            this.conn.send('\r');
          }
          break;
        case "doRight":
          if (this.view.useEasyReadingMode && this.buf.startedEasyReading) {
            if (this.view.mainDisplay.scrollTop >= this.view.mainContainer.clientHeight - this.view.chh * this.buf.rows) {
              this.buf.cancelPageDownAndResetPrevPageState();
              this.conn.send('\x1b[C');
            } else {
              this.view.mainDisplay.scrollTop += this.view.chh * this.view.easyReadingTurnPageLines;
            }
          } else {
            this.conn.send('\x1b[C');
          }
          break;
        case "reloadTabIconDelay":
          this.doReloadTabIcon(100);
          break;
        case "reloadTabIcon":
          //alert('reloadTabIcon');
          this.reloadTabIcon();
          break;
        case "doAddTrack":
          this.doAddTrack();
          break;
        case "doDelTrack":
          this.doDelTrack();
          break;
        case "doClearTrack":
          this.doClearTrack();
          break;
        case "openSymbolInput":
          if (this.symbolinput) {
            this.symbolinput.setCore(this);
            this.symbolinput.displayWindow();
          }
          break;
        case "doSavePage":
          this.doSavePage();
          break;
        case "doCopyHtml":
          this.doCopyHtml();
          break;
        case "doSelectAll":
          this.doSelectAll();
          break;
        case "doCopy":
          this.doCopySelect();
          break;
        case "doPaste":
          this.doPaste();
          break;
        case "doOpenAllLink":
          this.doOpenAllLink();
          break;
        //case "doLoadUserSetting":
        //  this.doLoadUserSetting();
        //  break;
        case "switchMouseBrowsing":
          this.switchMouseBrowsing();
          break;
        case "openYoutubeWindow":
          var param = elm.getAttribute("YoutubeURL");
          elm.removeAttribute("YoutubeURL");
          if (this.playerMgr)
            this.playerMgr.openYoutubeWindow(param);
          break;
        case "openUstreamWindow":
          var param = elm.getAttribute("UstreamURL");
          elm.removeAttribute("UstreamURL");
          if (this.playerMgr)
            this.playerMgr.openUstreamWindow(param);
          break;
        case "openUrecordWindow":
          var param = elm.getAttribute("UrecordURL");
          elm.removeAttribute("UrecordURL");
          if (this.playerMgr)
            this.playerMgr.openUrecordWindow(param);
          break;
        case "previewPicture":
          var param = elm.getAttribute("PictureURL");
          elm.removeAttribute("PictureURL");
          if (this.picViewerMgr)
            this.picViewerMgr.openPicture(param);
          break;
        case "checkPrefExist":
          this.doSiteSettingCheck(250);
          break;
        case "pushThread":
          this.doPushThread();
          break;
        case "setAlert":
          var param = elm.getAttribute("AlertMessage");
          elm.removeAttribute("AlertMessage");
          //this.view.showAlertMessage(document.title, param);
          //alert(param);
          break;
        default:
          break;
      }
    }
    elm.removeAttribute("pttChromeCommand");
  }
};

pttchrome.App.prototype.onMouse_move = function(cX, cY) {
  var pos = this.clientToPos(cX, cY);
  this.buf.onMouse_move(pos.col, pos.row, false);
};

pttchrome.App.prototype.resetMouseCursor = function(cX, cY) {
  this.buf.BBSWin.style.cursor = 'auto';
  this.buf.mouseCursor = 11;
};

pttchrome.App.prototype.onPrefChange = function(pref, name) {
  try {
    //var CiStr = Components.interfaces.nsISupportsString;
    //dumpLog(DUMP_TYPE_LOG, "onPrefChange " + name + ":" + pref.get(name));
    switch (name) {
    case 'noMouseBrowsing':  // shown in settings; drives useMouseBrowsing
      pref.values.useMouseBrowsing = !pref.get(name);
      this.onPrefChange(pref, 'useMouseBrowsing');
      break;
    case 'useMouseBrowsing':
      // the app always has it: tapping a row goes there (js/mobile.js)
      var useMouseBrowsing = pref.get(name) || lib.isApp();
      this.CmdHandler.setAttribute('useMouseBrowsing', useMouseBrowsing?'1':'0');
      this.buf.useMouseBrowsing = useMouseBrowsing;

      if (!this.buf.useMouseBrowsing) {
        this.buf.BBSWin.style.cursor = 'auto';
        this.buf.clearHighlight();
        this.buf.mouseCursor = 0;
        this.buf.nowHighlight = -1;
        this.buf.tempMouseCol = 0;
        this.buf.tempMouseRow = 0;
      }
      this.buf.resetMousePos();
      this.view.redraw(true);
      this.view.updateCursorPos();
      break;
    case 'mouseBrowsingHighlight':
      this.buf.highlightCursor = pref.get(name);
      this.view.redraw(true);
      this.view.updateCursorPos();
      break;
    case 'mouseBrowsingHighlightColor':
      this.view.highlightBG = pref.get(name);
      this.view.redraw(true);
      this.view.updateCursorPos();
      break;
    case 'mouseLeftFunction':
      this.view.leftButtonFunction = pref.get(name);
      if (typeof(this.view.leftButtonFunction) == 'boolean') {
        this.view.leftButtonFunction = this.view.leftButtonFunction ? 1:0;
      }
      break;
    case 'mouseMiddleFunction':
      this.view.middleButtonFunction = pref.get(name);
      break;
    case 'mouseWheelFunction1':
      this.view.mouseWheelFunction1 = pref.get(name);
      break;
    case 'mouseWheelFunction2':
      this.view.mouseWheelFunction2 = pref.get(name);
      break;
    case 'mouseWheelFunction3':
      this.view.mouseWheelFunction3 = pref.get(name);
      break;
    case 'copyOnSelect':
      this.copyOnSelect = pref.get(name);
      break;
    case 'closeQuery':
      break;  // follows noCloseQuery
    case 'noCloseQuery':
      this.alertBeforeUnload = !pref.get(name);
      pref.values.closeQuery = this.alertBeforeUnload;
      break;
    case 'endTurnsOnLiveUpdate':
      this.endTurnsOnLiveUpdate = pref.get(name);
      break;
    case 'enablePicPreview':
      this.view.enablePicPreview = pref.get(name);
      break;
    case 'enableNotifications':
      this.view.enableNotifications = pref.get(name);
      break;
    case 'enableEasyReading':
      /*if (this.connectedUrl.site == 'ptt.cc') {
        this.view.useEasyReadingMode = this.pref.get('enableEasyReading');
      } else {
        this.view.useEasyReadingMode = false;
      }*/
      break;
    case 'antiIdleTime':
      this.antiIdleTime = pref.get(name) * 1000;
      break;
    case 'dbcsDetect':
      this.view.dbcsDetect = pref.get(name);
      break;
    case 'lineWrap':
      this.conn.lineWrap = pref.get(name);
      break;
    case 'fontFitWindowWidth':
      this.view.fontFitWindowWidth = pref.get(name);
      if (this.view.fontFitWindowWidth) {
        $('.main').addClass('trans-fix');
      } else {
        $('.main').removeClass('trans-fix');
      }
      this.onWindowResize();
      break;
    case 'fontFace':
      var fontFace = pref.get(name);
      if (!fontFace) 
        fontFace='monospace';
      this.view.setFontFace(fontFace);
      break;
    case 'bbsMargin':
      var margin = pref.get(name);
      this.view.bbsViewMargin = margin;
      this.onWindowResize();
      break;
    case 'frameStyle':
      if (typeof JJFrame === 'undefined') break;
      JJFrame.apply(this, pref.get(name));
      this.onWindowResize();
      if (this.reader && this.reader.isOpen && this.reader.isOpen()) this.reader.layout();
      break;
    case 'enableBlacklist':
    case 'hideBlacklisted':
      break;  // follow blacklistMode
    case 'blacklistMode':
      var mode = parseInt(pref.get(name), 10) || 0;
      this.pref.enableBlacklist = mode !== 2;
      this.pref.hideBlacklisted = mode === 1;
      pref.values.enableBlacklist = this.pref.enableBlacklist;
      pref.values.hideBlacklisted = this.pref.hideBlacklisted;
      this.view.redraw(true);
      if (this.reader && this.reader.isOpen && this.reader.isOpen()) this.reader.rerender();
      break;
    case 'customListFade':
      this.view.redraw(true);
      if (this.reader && this.reader.isOpen && this.reader.isOpen()) this.reader.rerender();
      break;
    case 'watchlistEnabled':
    case 'customListEnabled':
      this.pushInsights.annotate();
      if (this.reader && this.reader.isOpen && this.reader.isOpen()) this.reader.rerender();
      break;
    case 'listNewestFirst':
    case 'hidePinned':
      this.view.redraw(true);
      this.view.updateCursorPos();
      break;
    case 'blacklistedTitleKeywords':
      this.pref.titleKeywords = String(pref.get(name) || '')
        .split(/[,\uff0c\u3001]/)
        .map(function(k) { return k.trim().toLowerCase(); })
        .filter(function(k) { return k; });
      this.view.redraw(true);
      break;
    case 'textColor':
      document.documentElement.style.setProperty('--jj-text-color', pref.get(name) || '#c0c0c0');
      break;
    case 'floorColor':
      document.documentElement.style.setProperty('--jj-floor-color', pref.get(name) || '#8a8a8a');
      break;
    case 'labelLayout':
      this.onWindowResize();
      this.pushInsights.annotate();
      break;
    case 'countryDisplay':
    case 'suspectPrefix':
    case 'suspectSameIpText':
    case 'suspectAuthorIpText':
    case 'watchText':
      this.pushInsights.annotate();
      break;
    case 'readerImageMaxPercent':
      if (this.reader && this.reader.isOpen()) this.reader.layout();
      break;
    case 'enableReader':
      this.reader.setEnabled(pref.get(name));
      break;
    case 'enablePushInsights':
      this.pushInsights.setEnabled(pref.get(name));
      break;
    case 'watchlistedUserIds':
    case 'notedUserIds':
    case 'customListName':
      this.pushInsights.annotate();
      break;
    case 'enableDeleteDupLogin':
      this.buf.enableDeleteDupLogin = pref.get(name);
      break;
    case 'deleteDupLogin':
      this.buf.deleteDupLogin = pref.get(name);
      break;
    default:
      break;
    }
  } catch(e) {
    // eats all errors
    return;
  }
};

pttchrome.App.prototype.checkClass = function(cn) {
  return (  cn.indexOf("closeSI") >= 0  || cn.indexOf("EPbtn") >= 0 || 
      cn.indexOf("closePP") >= 0 || cn.indexOf("picturePreview") >= 0 || 
      cn.indexOf("drag") >= 0    || cn.indexOf("floatWindowClientArea") >= 0 || 
      cn.indexOf("WinBtn") >= 0  || cn.indexOf("sBtn") >= 0 || 
      cn.indexOf("nonspan") >= 0 || cn.indexOf("nomouse_command") >= 0);
};

pttchrome.App.prototype.mouse_click = function(e) {
  if (this.modalShown)
    return;

  var skipMouseClick = (this.CmdHandler.getAttribute('SkipMouseClick') == '1');
  this.CmdHandler.setAttribute('SkipMouseClick','0');

  if (e.button == 2) { //right button
  } else if (e.button === 0) { //left button
    if ($(e.target).is('a') || $(e.target).parent().is('a')) {
      return;
    }
    if (window.getSelection().isCollapsed) { //no anything be select
      if (this.buf.useMouseBrowsing) {
        var doMouseCommand = true;
        if (e.target.className)
          if (this.checkClass(e.target.className))
            doMouseCommand = false;
        if (e.target.tagName)
          if(e.target.tagName.indexOf("menuitem") >= 0 )
            doMouseCommand = false;
        if (skipMouseClick) {
          doMouseCommand = false;
          var pos = this.clientToPos(e.clientX, e.clientY);
          this.buf.onMouse_move(pos.col, pos.row, true);
        }
        if (doMouseCommand) {
          this.onMouse_click(e.clientX, e.clientY);
          this.setDblclickTimer();
          e.preventDefault();
          this.setInputAreaFocus();
        }
      } else if (this.view.leftButtonFunction) {
        if (this.view.leftButtonFunction == 1) {
          this.setBBSCmd('doEnter', this.CmdHandler);
          e.preventDefault();
          this.setInputAreaFocus();
        } else if (this.view.leftButtonFunction == 2) {
          this.setBBSCmd('doRight', this.CmdHandler);
          e.preventDefault();
          this.setInputAreaFocus();
        }
      }
    }
  } else if (e.button == 1) { //middle button
  } else {
  }
};

pttchrome.App.prototype.middleMouse_down = function(e) {
  // moved to here because middle click works better with jquery
  if (e.button == 1) {
    if ($(e.target).is('a') || $(e.target).parent().is('a')) {
      return;
    }
    if (this.view.middleButtonFunction == 1) {
      this.conn.send('\r');
      return false;
    } else if (this.view.middleButtonFunction == 2) {
      this.conn.send('\x1b[D');
      return false;
    } else if (this.view.middleButtonFunction == 3) {
      this.doPaste();
      return false;
    }
  }
};

pttchrome.App.prototype.mouse_down = function(e) {
  if (this.modalShown)
    return;
  //0=left button, 1=middle button, 2=right button
  if (e.button === 0) {
    if (this.buf.useMouseBrowsing) {
      if (this.dblclickTimer) { //skip
        e.preventDefault();
        e.stopPropagation();
        e.cancelBubble = true;
      }
      this.setDblclickTimer();
    }
    this.mouseLeftButtonDown = true;
    //this.setInputAreaFocus();
    if (!(window.getSelection().isCollapsed))
      this.CmdHandler.setAttribute('SkipMouseClick','1');

    var onbbsarea = true;
    if (e.target.className)
      if (this.checkClass(e.target.className))
        onbbsarea = false;
    if (e.target.tagName)
      if (e.target.tagName.indexOf("menuitem") >= 0 )
        onbbsarea = false;
  } else if(e.button == 2) {
    this.mouseRightButtonDown = true;
  }
};

pttchrome.App.prototype.mouse_up = function(e) {
  if (this.modalShown)
    return;
  //0=left button, 1=middle button, 2=right button
  if (e.button === 0) {
    this.setMbTimer();
    //this.CmdHandler.setAttribute('MouseLeftButtonDown', '0');
    this.mouseLeftButtonDown = false;
  } else if (e.button == 2) {
    this.mouseRightButtonDown = false;
    //this.CmdHandler.setAttribute('MouseRightButtonDown', '0');
  }

  if (e.button === 0 || e.button == 2) { //left or right button
    if (window.getSelection().isCollapsed) { //no anything be select
      if (this.buf.useMouseBrowsing)
        this.onMouse_move(e.clientX, e.clientY);

      this.setInputAreaFocus();
      if (e.button === 0) {
        var preventDefault = true;
        if (e.target.className)
          if (this.checkClass(e.target.className))
            preventDefault = false;
        if (e.target.tagName)
          if (e.target.tagName.indexOf("menuitem") >= 0 )
            preventDefault = false;
        if (preventDefault)
          e.preventDefault();
      }
    } else { //something has be select
      if (this.copyOnSelect) {
        this.doCopy(window.getSelection().toString().replace(/\u00a0/g, " "));
      }
    }
  } else {
    this.setInputAreaFocus();
    e.preventDefault();
  }
  var _this = this;
  this.inputAreaFocusTimer = setTimer(false, function() {
    clearTimeout(_this.inputAreaFocusTimer);
    _this.inputAreaFocusTimer = null;
    if (window.getSelection().isCollapsed)
      _this.setInputAreaFocus();
  }, 10);
};

pttchrome.App.prototype.mouse_move = function(e) {
  this.curX = e.clientX;
  this.curY = e.clientY;
  if (this.inputHelper.mouseDown) {
    this.inputHelper.onMouseDrag(e);
    return;
  }

  if (this.view.enablePicPreview && this.view.picLoading.style.display != 'none') {
    this.view.picLoading.style.cssText += [
      'left:'+(e.clientX + 20)+'px',
      'top:'+e.clientY+'px'
      ].join(';');
  }
  this.updatePicPreviewPosition();

  if (this.buf.useMouseBrowsing) {
    if (window.getSelection().isCollapsed) {
      if(!this.mouseLeftButtonDown)
        this.onMouse_move(e.clientX, e.clientY);
    } else
      this.resetMouseCursor();
  }

};

pttchrome.App.prototype.mouse_over = function(e) {
  if (this.modalShown)
    return;

  this.curX = e.clientX;
  this.curY = e.clientY;

  if(window.getSelection().isCollapsed && !this.mouseLeftButtonDown)
    this.setInputAreaFocus();
};

pttchrome.App.prototype.mouse_scroll = function(e) {
  if (this.modalShown) 
    return;
  // if in easyreading, use it like webpage
  if (this.view.useEasyReadingMode && this.buf.pageState == 3) {
    return;
  }

  var cmdhandler = this.CmdHandler;

  // scroll = up/down
  // hold right mouse key + scroll = page up/down
  // hold left mouse key + scroll = thread prev/next
  var mouseWheelActionsUp = [ 'none', 'doArrowUp', 'doPageUp', 'previousThread' ];
  var mouseWheelActionsDown = [ 'none', 'doArrowDown', 'doPageDown', 'nextThread' ];
  if (this.view.listReversed()) {  // newest-first list: wheel follows the screen
    var swap = mouseWheelActionsUp;
    mouseWheelActionsUp = mouseWheelActionsDown;
    mouseWheelActionsDown = swap;
  }

  if (e.wheelDelta > 0) { // scrolling up
    if (this.mouseRightButtonDown) {
      var action = mouseWheelActionsUp[this.view.mouseWheelFunction2];
      if (action !== 'none') {
        this.setBBSCmd(action, cmdhandler);
      }
    } else if (this.mouseLeftButtonDown) {
      var action = mouseWheelActionsUp[this.view.mouseWheelFunction3];
      if (action !== 'none') {
        this.setBBSCmd(action, cmdhandler);
        this.setBBSCmd('cancelHoldMouse', cmdhandler);
      }
    } else {
      var action = mouseWheelActionsUp[this.view.mouseWheelFunction1];
      if (action !== 'none') {
        this.setBBSCmd(action, cmdhandler);
      }
    }
  } else { // scrolling down
    if (this.mouseRightButtonDown) {
      var action = mouseWheelActionsDown[this.view.mouseWheelFunction2];
      if (action !== 'none') {
        this.setBBSCmd(action, cmdhandler);
      }
    } else if (this.mouseLeftButtonDown) {
      var action = mouseWheelActionsDown[this.view.mouseWheelFunction3];
      if (action !== 'none') {
        this.setBBSCmd(action, cmdhandler);
        this.setBBSCmd('cancelHoldMouse', cmdhandler);
      }
    } else {
      var action = mouseWheelActionsDown[this.view.mouseWheelFunction1];
      if (action !== 'none') {
        this.setBBSCmd(action, cmdhandler);
      }
    }
  }
  e.stopPropagation();
  e.preventDefault();

  if (this.mouseRightButtonDown) //prevent context menu popup
    cmdhandler.setAttribute('doDOMMouseScroll','1');
  if (this.mouseLeftButtonDown) {
    if (this.buf.useMouseBrowsing) {
      cmdhandler.setAttribute('SkipMouseClick','1');
    }
  }
};

pttchrome.App.prototype.showQuickSearchMenus = function(e, selectedText, hideContextMenu) {
  var self = this;
  if (this.pref.quickSearches.length === 0) return;

  var menuSelector = '#quickSearchMenus';
  var menuHtml = '';
  for (var i = 0; i < this.pref.quickSearches.length; ++i) {
    var q = this.pref.quickSearches[i];
    menuHtml += '<li class="cmenuItem"><a data-url="'+q.url+'">'+q.name+'</a></li>';
  }
  $(menuSelector).html(menuHtml);
  
  $('#quickSearchMenus a').off();
  $('#quickSearchMenus a').click(function(e) {
    var url = $(this).data('url');
    url = url.replace('%s', selectedText);
    window.open(url);
    e.stopPropagation();
    hideContextMenu();
  });

  var pageHeight = $(window).height();
  var pageWidth = $(window).width();
  if (e.pageY > pageHeight/2) {
    $(menuSelector).addClass('cmenuGoesUp');
  } else {
    $(menuSelector).removeClass('cmenuGoesUp');
  }
  if (e.pageX > pageWidth * 0.8) {
    $(menuSelector).addClass('cmenuGoesLeft');
  } else {
    $(menuSelector).removeClass('cmenuGoesLeft');
  }
};

pttchrome.App.prototype.setupContextMenus = function() {
  var self = this;
  var menuSelector = '#contextMenus';
  var selectedText = '';
  var contextOnUrl = '';
  var contextOnUserId = '';
  var aElement = null;

  $('#BBSWindow').on('contextmenu', function(e) {
    // if i am doing scrolling, i should skip
    var cmdhandler = self.CmdHandler;
    var doDOMMouseScroll = (cmdhandler.getAttribute('doDOMMouseScroll')=='1');
    if (doDOMMouseScroll) {
      e.stopPropagation();
      e.preventDefault();
      cmdhandler.setAttribute('doDOMMouseScroll','0');
      return;
    }

    var target = $(e.target);
    contextOnUrl = '';
    contextOnUserId = '';

    // just in case the selection get de-selected
    if (window.getSelection().isCollapsed) {
      self.lastSelection = null;
    } else {
      self.lastSelection = self.view.getSelectionColRow();
    }

    aElement = null;
    if (target.is('a')) {
      contextOnUrl = target.attr('href');
      aElement = target[0];
    } else if (target.parent().is('a')) {
      contextOnUrl = target.parent().attr('href');
      aElement = target[0].parentNode;
    }

    // for getting push thread user id
    contextOnUserId = null;
    if (target.length) {
      // the clicked text can be nested several spans deep inside the row
      var srowEl = target.closest('[srow]');
      var srow = parseInt(srowEl.attr('srow'));
      if (!isNaN(srow)) {
        var rowText = '';
        if (srow < 0) {
          // newest-first list: rows kept from earlier screens are not in the
          // terminal buffer, read the text shown on screen instead
          rowText = (srowEl.closest('#mainContainer > span').text() || srowEl.text()).replace(/\u00a0/g, ' ');
        } else if (self.view.useEasyReadingMode && self.buf.pageState == 3) {
          rowText = self.buf.getRowText(srow, 0, self.buf.cols, self.buf.pageLines);
        } else {
          rowText = self.buf.getRowText(srow, 0, self.buf.cols);
        }
        if (self.buf.pageState == 3) {
          contextOnUserId = rowText.parsePushthreadForUserId();
        } else if (self.buf.pageState == 2) {
          contextOnUserId = rowText.parseThreadForUserId();
        }
      }
    }

    // replace the &nbsp;
    selectedText = window.getSelection().toString().replace(/\u00a0/g, " ");

    if (contextOnUrl) {
      $('.contextQuickSearch').hide();
      $('.contextUrl').show();
      $('.contextSel').hide();
      $('.contextNormal').hide();
    } else {
      if (window.getSelection().isCollapsed) { 
        $('.contextQuickSearch').hide();
        $('.contextUrl').hide();
        $('.contextSel').hide();
        $('.contextNormal').show();
      } else {
        // got something selected, show copy and searchGoogle
        $('.contextUrl').hide();
        $('.contextSel').show();
        $('.contextNormal').hide();
        var clipedText = selectedText;
        if (clipedText.length > 15) {
          clipedText = clipedText.substr(0, 15) + ' ... ';
        }
        $('#cmenuSearchContent').text("'"+clipedText+"'");
        if (self.pref.quickSearches.length > 0) {
          self.showQuickSearchMenus(e, selectedText, function() {
            hideContextMenu();
          });
          $('.contextQuickSearch').show();
        } else {
          $('.contextQuickSearch').hide();
        }
      }
    }

    $('#cmenu_openReader').toggle(self.buf.pageState == 3 && self.reader.available());

    if (contextOnUserId && self.pushInsights.enabled) {
      if (contextOnUserId in self.pref.watchlistedUserIds) {
        $('#cmenuRemoveWatchUserIdContent').text("'"+contextOnUserId+"'");
        $('#cmenu_addWatchUserId').hide();
        $('#cmenu_removeWatchUserId').show();
      } else {
        $('#cmenuAddWatchUserIdContent').text("'"+contextOnUserId+"'");
        $('#cmenu_addWatchUserId').show();
        $('#cmenu_removeWatchUserId').hide();
      }
      var hasNote = contextOnUserId in self.pref.notedUserIds;
      var listName = self.pref.customListName();
      $('#cmenu_setUserNote a').text(i18n('cmenu_setUserNote').replace('%l', listName) + " '" + contextOnUserId + "'");
      $('#cmenu_removeUserNote a').text(i18n('cmenu_removeUserNote').replace('%l', listName) + " '" + contextOnUserId + "'");
      $('#cmenu_setUserNote').toggle(!hasNote);
      $('#cmenu_removeUserNote').toggle(hasNote);
    } else {
      $('#cmenu_addWatchUserId').hide();
      $('#cmenu_removeWatchUserId').hide();
      $('#cmenu_setUserNote').hide();
      $('#cmenu_removeUserNote').hide();
    }

    if (contextOnUserId) {
      if (self.pref.isBlacklisted(contextOnUserId)) {
        $('#cmenuRemoveBlacklistUserIdContent').text("'"+contextOnUserId+"'");
        $('#cmenu_addBlacklistUserId').hide();
        $('#cmenu_removeBlacklistUserId').show();
      } else {
        $('#cmenuAddBlacklistUserIdContent').text("'"+contextOnUserId+"'");
        $('#cmenu_addBlacklistUserId').show();
        $('#cmenu_removeBlacklistUserId').hide();
      }
      $('#cmenu_divider3').show();
    } else {
      $('#cmenu_addBlacklistUserId').hide();
      $('#cmenu_removeBlacklistUserId').hide();
    }

    // check if mouse browsing is on
    if (self.buf.useMouseBrowsing) {
      $('#cmenu_mouseBrowsing a').addClass('checked');
    } else {
      $('#cmenu_mouseBrowsing a').removeClass('checked');
    }

    // show and position
    $(menuSelector)
      .show()
      .css({
        position: "absolute",
        left: function(e) {
          var mouseWidth = e.pageX;
          var pageWidth = $(window).width();
          var menuWidth = $(menuSelector).width();
          
          // opening menu would pass the side of the page
          if (mouseWidth + menuWidth > pageWidth &&
              menuWidth < mouseWidth) {
              return mouseWidth - menuWidth;
          } 
          return mouseWidth;
        }(e),
        top: function(e) {
          var mouseHeight = e.pageY;
          var pageHeight = $(window).height();
          var menuHeight = $(menuSelector).height();

          // opening menu would pass the bottom of the page
          if (mouseHeight + menuHeight > pageHeight &&
              menuHeight < mouseHeight) {
              return mouseHeight - menuHeight;
          } 
          return mouseHeight;
        }(e)
      });
    self.contextMenuShown = true;
    return false;
  });

  var hideContextMenu = function() {
    $(menuSelector).hide();
    selectedText = '';
    self.contextMenuShown = false;
  };

  // for menuitem shortkey
  $(window).keyup(function(e) {
    if (!self.contextMenuShown)
      return;
    if (!e.altKey && !e.ctrlKey && !e.shiftKey) {
      switch (e.keyCode) {
        case 67: // C
          self.doCopy(selectedText);
          hideContextMenu();
          break;
        case 69: // E
          self.doCopy(contextOnUrl);
          hideContextMenu();
          break;
        case 80: // P
          self.doPaste();
          hideContextMenu();
          break;
        case 83: // S
          self.doSearchGoogle(selectedText);
          hideContextMenu();
          break;
        case 84: // T
          self.doOpenUrlNewTab(aElement);
          hideContextMenu();
          break;
      }
    }
    e.preventDefault();
    e.stopPropagation();
  });

  //make sure menu closes on any click
  $(window).click(function() {
    hideContextMenu();
  });
  if ('ontouchstart' in window) {
    window.ontouchstart = function(e) {
      if (e.target.parentNode.classList.length > 0 &&
          e.target.parentNode.classList[0] == 'cmenuItem') {
        return;
      }
      hideContextMenu();
    };
  }

  $('#cmenu_copy a').html(i18n('cmenu_copy')+'<span class="cmenuHotkey">Ctrl+C</span>');
  $('#cmenu_askAi a').text(i18n('cmenu_askAi'));
  $('#cmenu_refresh a').text(i18n('cmenu_refresh'));
  $('#cmenu_copyAnsi a').text(i18n('cmenu_copyAnsi'));
  $('#cmenu_paste a').html(i18n('cmenu_paste')+'<span class="cmenuHotkey">Ctrl+Shift+V</span>');
  $('#cmenu_selectAll a').html(i18n('cmenu_selectAll')+'<span class="cmenuHotkey">Ctrl+A</span>');
  $('#cmenu_searchGoogle a').html(i18n('cmenu_searchGoogle')+' <span id="cmenuSearchContent"></span>');
  $('#cmenu_quickSearch a').html(i18n('cmenu_quickSearch')+' <span style="float:right;">&#9658;</span>');
  $('#cmenu_openUrlNewTab a').text(i18n('cmenu_openUrlNewTab'));
  $('#cmenu_copyLinkUrl a').text(i18n('cmenu_copyLinkUrl'));
  $('#cmenu_mouseBrowsing a').text(i18n('cmenu_mouseBrowsing'));
  $('#cmenu_goToOtherSite a').text(i18n('cmenu_goToOtherSite'));
  $('#cmenu_showInputHelper a').text(i18n('cmenu_showInputHelper'));
  $('#cmenu_showLiveArticleHelper a').text(i18n('cmenu_showLiveArticleHelper'));
  $('#cmenu_addBlacklistUserId a').html(i18n('cmenu_addBlacklistUserId')+' <span id="cmenuAddBlacklistUserIdContent"></span>');
  $('#cmenu_removeBlacklistUserId a').html(i18n('cmenu_removeBlacklistUserId')+' <span id="cmenuRemoveBlacklistUserIdContent"></span>');
  $('#cmenu_openReader a').text(i18n('cmenu_openReader'));
  $('#cmenu_addWatchUserId a').html(i18n('cmenu_addWatchUserId')+' <span id="cmenuAddWatchUserIdContent"></span>');
  $('#cmenu_removeWatchUserId a').html(i18n('cmenu_removeWatchUserId')+' <span id="cmenuRemoveWatchUserIdContent"></span>');
  $('#cmenu_settings a').text(i18n('cmenu_settings'));

  var contextMenuItemOnClickHandler = {
    'cmenu_copy': function() { 
      self.doCopy(selectedText); 
    },
    'cmenu_refresh': function() {
      self.view.resetListCache();
    },
    'cmenu_askAi': function() {
      self.askAi(selectedText);
    },
    'cmenu_copyAnsi': function() { 
      self.doCopyAnsi(); 
    },
    'cmenu_paste': function() { 
      self.doPaste(); 
    },
    'cmenu_selectAll': function() { 
      self.doSelectAll(); 
    },
    'cmenu_searchGoogle': function() { 
      self.doSearchGoogle(selectedText); 
    },
    'cmenu_openUrlNewTab': function() { 
      self.doOpenUrlNewTab(aElement); 
    },
    'cmenu_copyLinkUrl': function() {
      self.doCopy(contextOnUrl); 
    },
    'cmenu_mouseBrowsing': function() { 
      self.switchMouseBrowsing(); 
    },
    'cmenu_goToOtherSite': function() { 
      self.doGoToOtherSite(); 
    },
    'cmenu_showInputHelper': function() { 
      self.inputHelper.showHelper(); 
    },
    'cmenu_showLiveArticleHelper': function() { 
      $('#liveHelper').show(); 
    },
    'cmenu_addBlacklistUserId': function() { 
      self.doAddBlacklistUserId(contextOnUserId); 
    },
    'cmenu_removeBlacklistUserId': function() { 
      self.doRemoveBlacklistUserId(contextOnUserId); 
    },
    'cmenu_openReader': function() {
      self.reader.openManually();
    },
    'cmenu_addWatchUserId': function() {
      self.doAddWatchUserId(contextOnUserId);
    },
    'cmenu_removeWatchUserId': function() {
      self.doRemoveWatchUserId(contextOnUserId);
    },
    'cmenu_setUserNote': function() {
      self.doSetUserNote(contextOnUserId);
    },
    'cmenu_removeUserNote': function() {
      self.doRemoveUserNote(contextOnUserId);
    },
    'cmenu_settings': function() { 
      self.doSettings(); 
    }
  };

  $('.cmenuItem').click(function(e) {
    var id = $(this).attr('id');
    if (id in contextMenuItemOnClickHandler) {
      contextMenuItemOnClickHandler[id]();
    }
    e.stopPropagation();
    hideContextMenu();
  });

  $(menuSelector).on('contextmenu', function(e) {
    e.stopPropagation();
    e.preventDefault();
  });
};

pttchrome.App.prototype.context_menu = function(e) {
  var cmdhandler = this.CmdHandler;
  var doDOMMouseScroll = (cmdhandler.getAttribute('doDOMMouseScroll')=='1');
  if (doDOMMouseScroll) {
    e.stopPropagation();
    e.preventDefault();
    cmdhandler.setAttribute('doDOMMouseScroll','0');
    return;
  }
};

pttchrome.App.prototype.regExitAlert = function() {
  if (!window.onbeforeunload && window.location.origin.indexOf('http://localhost') !== 0) {
    window.onbeforeunload = function() {
      return 'Connected to '+document.title;
    };
  }
};

pttchrome.App.prototype.unregExitAlert = function() {
  // clear alert for closing tab
  window.onbeforeunload = null;
};

pttchrome.App.prototype.setBBSCmd = function(cmd, cmdhandler) {
  //var doc = gBrowser.contentDocument;
  var doc = document;
  if (!cmdhandler)
    cmdhandler = this.getCmdHandler();

  if (cmdhandler && "createEvent" in doc) {
    cmdhandler.setAttribute('pttChromeCommand', cmd);
    var evt = doc.createEvent("Events");
    evt.initEvent("OverlayCommand", false, false);
    cmdhandler.dispatchEvent(evt);
  }
};

pttchrome.App.prototype.updatePicPreviewPosition = function() {
  if (this.view.picPreview.style.display == 'none')
    return;
  var mouseHeight = this.curY;
  var curX = this.curX;
  var pic = this.view.picPreview;
  // beside the mouse, on the side with room, never past the window edge
  var place = pttchrome.App.picPreviewSide(curX, pic.naturalWidth, $(window).width());
  pic.style.maxWidth = place.maxWidth + 'px';
  var left = place.right ? curX + 20 : Math.max(4, curX - 20 - pic.clientWidth);
  var pageHeight = $(window).height();
  var imageHeight = pic.clientHeight;
  var imgTop = 20;

  // opening image would pass the bottom of the page
  if (mouseHeight + imageHeight / 2 > pageHeight - 20) {
    if (imageHeight / 2 < mouseHeight) {
      imgTop = pageHeight - 20 - imageHeight;
    }
  } else if (mouseHeight - 20 > imageHeight / 2) {
    imgTop = mouseHeight - imageHeight / 2;
  }
  var fontSize = this.view.chh;
  this.view.picPreview.style.cssText += [
    'font-size:'+fontSize+'px',
    'left:'+left+'px',
    'top:'+imgTop+'px'
    ].join(';');
};

// Which side of the mouse the hover preview goes on, and how wide it may be
// there: right of the mouse when the picture fits or that side has more room,
// else left. It is never as wide as to cover the mouse (that would end the
// hover) or to run past the window edge.
pttchrome.App.picPreviewSide = function(curX, naturalWidth, winWidth) {
  var gap = 20, edge = 4;
  var roomRight = Math.max(0, winWidth - curX - gap - edge);
  var roomLeft = Math.max(0, curX - gap - edge);
  var right = naturalWidth <= roomRight || roomRight >= roomLeft;
  return { right: right, maxWidth: right ? roomRight : roomLeft };
};
