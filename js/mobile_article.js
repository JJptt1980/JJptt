// JJptt on phones: the article screen, pushes, people and bottom sheets.
// Part of JJMobile (js/mobile.js).

// ---- article ------------------------------------------------------------------------

JJMobile.prototype.renderArticle = function(screen) {
  var self = this;
  var v = screen.view;
  v.classList.add('jjm-reading');
  this.readUrls = this.readUrls || {};
  this.readUrls[screen.url] = true;
  var wait = this.loading(v);
  var shown = false;
  // read on the BBS (www.ptt.cc down): the first page at once, the rest
  // as it comes, the place kept
  var draw = function(article, note) {
    var top = v.scrollTop;
    v.innerHTML = '';
    self.fillArticle(screen, article);
    if (note) v.appendChild(JJMobile.el('div', 'jjm-hint jjm-term-note', note));
    v.scrollTop = top;
  };
  var last = 0;
  var partial = function(article, i, n) {
    if (!v.isConnected || (shown && Date.now() - last < 1500)) return;
    last = Date.now();
    shown = true;
    draw(article, 'PTT 網頁版現在故障，從 BBS 連線讀取中… ' + i + '／' + n + ' 頁');
    self.loaded(screen, ahead ? '預讀' : 'BBS');  // (ahead: set below, before any page comes)
  };
  var key = screen.url;
  // read ahead already (done, or coming in): 預讀 in the corner
  var c0 = this.articles[key];
  var ahead = !!(c0 && (c0.done || c0.last));
  this.getArticle(key, partial).then(function(article) {
    if (!v.isConnected) return;
    wait.remove();
    self.loaded(screen, ahead ? '預讀' : article.fromTerm || JJPtt.isTermUrl(key) ? 'BBS' : '網頁');
    // opened from a list read on the BBS: its www.ptt.cc address (Q) is
    // what pushing and replying need
    if (JJPtt.isTermUrl(screen.url) && article.url && !JJPtt.isTermUrl(article.url)) screen.url = article.url;
    if (shown) draw(article);
    else self.fillArticle(screen, article);
    if (!self.freshen(screen, article, key) && screen.list) self.prefetchList(screen.list, screen.index + 1);
    self.liveStart(screen);  // new pushes from the BBS as they come (js/mobile_live.js)
  }).catch(function(err) {
    wait.remove();
    self.loaded(screen, '失敗');
    self.failed(v, err, function() { self.reload(screen); });
  });
  this.swipeArticles(screen);
};

// An article read ahead a while ago (pushes keep coming): read again and
// drawn again, the place kept, once it has more pushes. True when it does
// (reading ahead goes on after it).
JJMobile.STALE_MS = 20000;
JJMobile.prototype.freshen = function(screen, article, key) {
  var self = this;
  var c = this.articles[key];
  if (!c || Date.now() - c.at < JJMobile.STALE_MS) return false;
  delete this.articles[key];
  var url = article.fromTerm || JJPtt.isTermUrl(key) ? key : key + (key.indexOf('?') < 0 ? '?' : '&') + '_=' + Date.now();
  var p = this.getArticle(url);
  if (url !== key) this.articles[key] = this.articles[url];
  p.then(function(fresh) {
    if (!fresh.url || JJPtt.isTermUrl(fresh.url)) fresh.url = article.url;
    var v = screen.view;
    if (!v.isConnected || screen.article !== article) return;
    if ((fresh.pushes || []).length <= (article.pushes || []).length) return;
    var top = v.scrollTop;
    v.innerHTML = '';
    self.fillArticle(screen, fresh);
    v.scrollTop = top;
  }, function() {}).then(function() {
    if (screen.list && screen.view.isConnected) self.prefetchList(screen.list, screen.index + 1);
  });
  return true;
};

// 推文 N, then how many 推 / 噓 / →: the list's number is 推 minus 噓
// (→ not counted), so it rarely equals N.
JJMobile.pushTally = function(pushes) {
  var n = { '推': 0, '噓': 0, '→': 0 };
  pushes.forEach(function(p) { if (p.tag in n) n[p.tag]++; });
  return '推文 ' + pushes.length + (pushes.length ? '　推 ' + n['推'] + '・噓 ' + n['噓'] + '・→ ' + n['→'] : '');
};

JJMobile.prototype.fillArticle = function(screen, article) {
  var self = this;
  var el = JJMobile.el;
  var reader = this.app.reader;
  var v = screen.view;
  var meta = article.meta || {};
  screen.article = article;

  var head = el('div', 'jjm-head');
  head.appendChild(el('h1', 'jjm-head-title', meta['標題'] || ''));
  var info = el('div', 'jjm-head-info');
  var author = String(meta['作者'] || '').split(' ')[0];
  if (author) info.appendChild(this.userChip(author, screen));
  if (meta['看板']) info.appendChild(el('span', '', meta['看板']));
  if (meta['時間']) info.appendChild(el('span', '', this.shortTime(meta['時間'])));
  head.appendChild(info);
  v.appendChild(head);

  var fact = { tags: [], report: [] };
  if (this.app.factCheck) {
    try { fact = this.app.factCheck.analyze(article); } catch (e) { console.log('fact check', e); }
  }
  reader.factReport = fact.report;
  var pushes = this.pushInfo(article, fact);

  var body = el('div', 'jjm-body');
  var lines = PttReader.toLines(article.body);
  var pv = this.app.pref && this.app.pref.values;
  if (!(pv && pv.readerGroupRuns === false)) PttReader.groupRuns(lines, article.pushes);
  var runAt = {};
  PttReader.collapsedRuns(lines, article.pushes, pv, String(meta['作者'] || '').split(' ')[0])
    .forEach(function(r) { runAt[r.start] = r; });
  var pushList = null;
  for (var i = 0; i < lines.length; ++i) {
    var line = lines[i];
    if (line.push_index !== undefined) {
      if (!pushList) {
        var rep = reader.factReportNode(article);
        if (rep) {
          rep.classList.add('jjm-fact');
          // short on a phone: FACT = 真.事實查核 (設定 → 事實查核 says so)
          var ft = rep.querySelector('.jjt-fact-title');
          if (ft) ft.textContent = JJMobile.FACT_SHORT;
          var fa = rep.querySelector('.jjt-fact-ai');
          if (fa) fa.textContent = 'AI 分析';
          v.appendChild(body);
          v.appendChild(rep);
        }
        var title = el('div', 'jjm-section', JJMobile.pushTally(article.pushes || []));
        if (!rep) v.appendChild(body);
        v.appendChild(title);
        pushList = el('div', 'jjm-pushes');
        v.appendChild(pushList);
      }
      var run = runAt[i];
      if (run) {  // 連推 as one line (hidden blacklisted pushes stay hidden)
        var rows = [];
        for (var ri = run.start; ri < run.end; ++ri) if (pushes[lines[ri].push_index]) rows.push(pushes[lines[ri].push_index]);
        if (rows.length) pushList.appendChild(this.runRow(article, run, rows));
        i = run.end - 1;
        continue;
      }
      var node = pushes[line.push_index];
      if (node) pushList.appendChild(node);
      continue;
    }
    if (pushList) continue;  // "※ 編輯" lines among the pushes: left out
    if (!body.firstChild && !line.length) continue;  // blank lines where the header was
    var r = reader.lineNode(line);
    body.appendChild(r.node);
    var text = r.node.textContent.trim();
    if (/^[:：]/.test(text)) r.node.classList.add('jjm-quote');       // quoting someone
    else if (/^※|^--$/.test(text)) r.node.classList.add('jjm-sys');   // 發信站, 編輯, signature line
    if (!/^[:：]/.test(text) && !/^※/.test(text)) {
      for (var u = 0; u < r.urls.length; ++u) body.appendChild(reader.linkBlock(r.urls[u], true));
    }
  }
  if (!pushList) v.appendChild(body);
  // under the text: ask AI about the whole article, open it in the browser
  var acts = el('div', 'jjm-artacts');
  var isMail = JJPtt.isMailUrl(screen.url);
  if (isMail) {
    var from = screen.mailFrom || String(article.meta['作者'] || '').split(/\s/)[0];
    acts.appendChild(JJMobile.iconButton('jjm-btn jjm-btn-main', 'edit', '回信', function() {
      self.mailSheet({ to: from, title: JJMobile.reTitle(screen.mailTitle || article.meta['標題']) });
    }));
  } else {
  acts.appendChild(JJMobile.iconButton('jjm-btn jjm-btn-quiet', 'ai', '問 AI：這篇是不是事實？', function() {
    self.app.askAi(JJMobile.articleForAi(article));
  }));
  // every article of the same title: the first one and all its Re:
  var tTitle = JJPtt.threadTitle(article.meta['標題']), tBoard = article.meta['看板'] || this.currentBoard();
  if (tTitle && tBoard) {
    acts.appendChild(JJMobile.iconButton('jjm-btn jjm-btn-quiet', 'list', '同標題文章', function() {
      self.open({ type: 'board', board: tBoard, query: 'thread:' + tTitle });
    }));
  }
  acts.appendChild(JJMobile.iconButton('jjm-btn jjm-btn-quiet', 'external', '在瀏覽器開啟', function() {
    window.open(PttReader.articleUrl(screen.url || article.url), '_blank');
  }));
  if (this.isMine(article) && !JJMobile.isManUrl(screen.url)) {
    acts.appendChild(JJMobile.button('jjm-btn jjm-btn-quiet', '修改這篇…', function() { self.editSheet(screen); }));
    acts.appendChild(JJMobile.button('jjm-btn jjm-btn-quiet', '刪除這篇…', function() { self.deleteSheet(screen); }));
  }
  }
  body.parentNode.insertBefore(acts, body.nextSibling);
  reader.loadPreviews(v);
  // your own push just sent, until www.ptt.cc has it (reloadAfterPost)
  pushList = this.showPendingPush(screen, article, pushList);

  // 精華區 (/man/) articles take no pushes
  if (!JJMobile.isManUrl(screen.url) && !isMail) v.appendChild(this.composer(screen));

  // 上一篇 / 回列表 / 下一篇 where 設定 → 版面 → 內文 puts them: the top,
  // the bottom, and/or floating on the left or right edge (one hand)
  var list = screen.list;
  var hasPrev = list && screen.index > 0;
  var hasNext = list && (screen.index + 1 < list.entries.length || list.older);
  var makeNav = function(cls, short) {
    var nav = el('div', cls);
    if (hasPrev) nav.appendChild(JJMobile.iconButton('jjm-btn', 'back', short ? '' : '上一篇', function() { self.step(screen, -1); }));
    nav.appendChild(short ? JJMobile.iconButton('jjm-btn', 'list', '', function() { self.back(); }) :
      JJMobile.button('jjm-btn', '回列表', function() { self.back(); }));
    if (hasNext) nav.appendChild(JJMobile.iconButton('jjm-btn jjm-btn-main', 'next', short ? '' : '下一篇', function() { self.step(screen, 1); }, true));
    return nav;
  };
  var where = JJMobile.navPlaces();
  if (where.indexOf('top') >= 0) v.insertBefore(makeNav('jjm-endnav jjm-topnav'), head.nextSibling);
  if (where.indexOf('bottom') >= 0) v.appendChild(makeNav('jjm-endnav'));
  if (where.indexOf('left') >= 0) v.appendChild(makeNav('jjm-sidenav jjm-sidenav-left', true));
  if (where.indexOf('right') >= 0) v.appendChild(makeNav('jjm-sidenav jjm-sidenav-right', true));
};

// What 「問 AI：這篇是不是事實？」 sends: title, address and the text up to
// the 發信站 line (the extension's reading mode sends the same).
JJMobile.articleForAi = function(article) {
  var meta = article.meta || {};
  return (meta['標題'] || '') + '\n' + PttReader.articleUrl(article.url || '') + '\n\n' +
    String(article.text || '').split('\n※ 發信站')[0];
};

// Text selected in an article: a bar at the bottom asks AI about it (the
// extension's 「問 AI：這是不是事實？」 in the right-click menu). Android's own
// copy / share bar stays as it is.
JJMobile.prototype.watchSelection = function() {
  var self = this;
  var bar = null, picked = '';
  var hide = function() { if (bar) bar.style.display = 'none'; };
  var show = function() {
    if (!bar) {
      bar = JJMobile.el('div', 'jjm-selbar');
      var ask = JJMobile.iconButton('jjm-btn jjm-btn-main', 'ai', '問 AI：這是不是事實？', function() {
        var t = picked;
        hide();
        try { window.getSelection().removeAllRanges(); } catch (e) {}
        if (t) self.app.askAi(t);
      });
      // keep the selection while the finger is on the button
      ask.addEventListener('mousedown', function(e) { e.preventDefault(); });
      ask.addEventListener('touchstart', function(e) { e.preventDefault(); ask.click(); }, { passive: false });
      bar.appendChild(ask);
      (self.root || document.body).appendChild(bar);  // inside .jjm: its button styles
    }
    bar.style.display = '';
  };
  document.addEventListener('selectionchange', function() {
    var sel = window.getSelection ? window.getSelection() : null;
    var text = sel ? String(sel).trim() : '';
    var top = self.stack[self.stack.length - 1];
    var node = sel && sel.anchorNode;
    var inArticle = !!(text && top && top.type === 'article' && top.view && node && top.view.contains(node));
    if (inArticle) { picked = text; show(); }
    else hide();
  });
};

JJMobile.NAV_KEY = 'jjptt.m.navPlaces';
JJMobile.NAV_PLACES = [['top', '文章頂部'], ['bottom', '文章底部'], ['left', '左側浮動'], ['right', '右側浮動']];
JJMobile.navPlaces = function() {
  var v = JJMobile.store(JJMobile.NAV_KEY);
  return Array.isArray(v) ? v : ['bottom'];
};

// Push box under the pushes: 推 / 噓 / →, the text (as long as PTT allows
// on one line) and 送出; 回文 next to it.
JJMobile.prototype.composer = function(screen) {
  var self = this;
  var el = JJMobile.el;
  var box = el('form', 'jjm-compose');
  var kinds = el('div', 'jjm-chips jjm-kinds');
  var kind = '1';
  [['1', '推'], ['2', '噓'], ['3', '→']].forEach(function(k) {
    var b = JJMobile.button('jjm-chip jjm-kind-' + k[0] + (k[0] === kind ? ' jjm-on' : ''), k[1], function() {
      kind = k[0];
      Array.prototype.forEach.call(kinds.children, function(x) { x.classList.remove('jjm-on'); });
      b.classList.add('jjm-on');
    });
    kinds.appendChild(b);
  });
  var count = el('span', 'jjm-count');
  kinds.appendChild(count);
  box.appendChild(kinds);
  var row = el('div', 'jjm-compose-row');
  var input = el('input');
  input.type = 'text';
  input.placeholder = '說點什麼…';
  input.setAttribute('enterkeyhint', 'send');
  row.appendChild(input);
  var send = el('button', 'jjm-btn jjm-btn-main', '送出');
  row.appendChild(send);
  box.appendChild(row);
  // a quiet button like the rest (not a blue link, the only one in the app)
  var reply = JJMobile.iconButton('jjm-btn jjm-btn-quiet', 'edit', '回文到看板…', function() { self.replySheet(screen); });
  box.appendChild(reply);
  box.appendChild(JJMobile.iconButton('jjm-btn jjm-btn-quiet', 'edit', '寄信給作者…', function() {
    var a = screen.article || { meta: {} };
    self.mailSheet({ to: String(a.meta['作者'] || '').split(/\s/)[0], title: JJMobile.reTitle(a.meta['標題']) });
  }));
  var fail = el('div', 'jjm-form-error');
  box.appendChild(fail);

  var max = function() { return JJPtt.pushMaxBytes(self.ptt.user || 'abcdefghijkl'); };
  var update = function() {
    var left = Math.floor((max() - JJPtt.big5Length(input.value)) / 2);
    count.textContent = '還可以打 ' + left + ' 個字';
    count.classList.toggle('jjm-over', left < 0);
  };
  input.addEventListener('input', update);
  update();
  box.addEventListener('submit', function(e) {
    e.preventDefault();
    var text = input.value.trim();
    if (!text) return;
    if (JJPtt.big5Length(text) > max()) {
      if (self.app.showToast) self.app.showToast('太長了，PTT 一則推文放不下', 2500);
      return;
    }
    var go = function() {
      send.disabled = true;
      send.textContent = '送出中…';
      fail.textContent = '';
      self.ptt.push(screen.url, kind, text).then(function() {
        input.value = '';
        self.reloadAfterPost(screen, { id: self.ptt.user, text: text, kind: kind });
      }).catch(function(err) {
        if (self.app.showToast) self.app.showToast(err.message, 4000);
        // stays under the box, with the PTT screen a tap away
        self.failureNote(fail, err.message);
      }).then(function() {
        send.disabled = false;
        send.textContent = '送出';
      });
    };
    if (self.ptt.state === 'in' || self.ptt.user) go();
    else self.accountSheet(go);
  });
  return box;
};

JJMobile.prototype.replySheet = function(screen) {
  var self = this;
  var el = JJMobile.el;
  var start = function() {
    var form = el('form', 'jjm-sheet-form');
    var area = el('textarea');
    area.rows = 8;
    area.placeholder = '回文內容';
    form.appendChild(area);
    var q = el('label', 'jjm-check');
    var quote = el('input');
    quote.type = 'checkbox';
    q.appendChild(quote);
    q.appendChild(document.createTextNode(' 引用原文'));
    form.appendChild(q);
    var err = el('div', 'jjm-form-error');
    form.appendChild(err);
    var go = el('button', 'jjm-btn jjm-btn-main', '發表回文');
    form.appendChild(go);
    form.addEventListener('submit', function(e) {
      e.preventDefault();
      if (!area.value.trim()) return;
      go.disabled = true;
      go.textContent = '發表中…';
      self.ptt.reply(screen.url, area.value, quote.checked).then(function() {
        self.closeSheet();
        if (self.app.showToast) self.app.showToast('已發表回文', 2000);
        // the board's list under this article had no idea: the reply was
        // not there on going back. It is put there at once (剛送出) and
        // followed like a new article (reloadAfterArticle).
        var orig = String((screen.article && screen.article.meta['標題']) || '').replace(/^\s*(Re|Fw):\s*/i, '');
        var list = self.boardScreenFor(screen);
        if (list && orig) self.reloadAfterArticle(list, { author: self.ptt.user, title: orig, shown: 'Re: ' + orig });
      }).catch(function(e2) {
        go.disabled = false;
        go.textContent = '發表回文';
        self.failureNote(err, e2.message);
      });
    });
    self.showSheet('回文：' + ((screen.article && screen.article.meta['標題']) || ''), form);
    setTimeout(function() { area.focus(); }, 50);
  };
  if (this.ptt.state === 'in' || this.ptt.user) start();
  else this.accountSheet(start);
};

// 發文: category chips (the board's own once PTT has shown them, PTT's
// defaults before that) or one typed in, the title, the text. What is typed
// is kept as a draft per board until it is posted.
JJMobile.DEFAULT_POST_TYPES = ['問題', '建議', '討論', '心得', '閒聊', '請益', '情報', '公告'];
JJMobile.DRAFT_KEY = 'jjptt.m.draft.';

JJMobile.prototype.postSheet = function(screen) {
  var self = this;
  var el = JJMobile.el;
  var board = screen.board;
  var store = window.localStorage;
  var draft = {};
  try { draft = JSON.parse(store.getItem(JJMobile.DRAFT_KEY + board.toLowerCase()) || '{}'); } catch (e) {}
  var start = function() {
    var form = el('form', 'jjm-sheet-form');
    var known = JJPtt.postTypes(board);
    var types = known.length ? known : JJMobile.DEFAULT_POST_TYPES;
    var type = draft.type || '';
    var chips = el('div', 'jjm-chips');
    var custom = el('input');
    custom.type = 'text';
    custom.placeholder = '或自己輸入類別';
    custom.maxLength = 4;
    // the first chip (不選) is the one for no category
    var mark = function(fillCustom) {
      Array.prototype.forEach.call(chips.children, function(c, i) {
        c.classList.toggle('jjm-on', i === 0 ? !type : c.textContent === type);
      });
      if (fillCustom) custom.value = types.indexOf(type) >= 0 ? '' : type;
    };
    [''].concat(types).forEach(function(t) {
      chips.appendChild(JJMobile.button('jjm-chip', t || '不選', function() {
        type = t;
        mark(true);
        update();
      }));
    });
    form.appendChild(chips);
    form.appendChild(custom);
    if (!known.length) {
      form.appendChild(el('div', 'jjm-hint', '這是 PTT 預設的類別；在這個板發過一次文之後，會換成這個板自己的類別。'));
    }
    var title = el('input');
    title.type = 'text';
    title.placeholder = '標題';
    title.setAttribute('enterkeyhint', 'next');
    title.value = draft.title || '';
    form.appendChild(title);
    var count = el('span', 'jjm-count');
    form.appendChild(count);
    var area = el('textarea');
    area.rows = 10;
    area.placeholder = '內文';
    area.value = draft.text || '';
    form.appendChild(area);
    var err = el('div', 'jjm-form-error');
    form.appendChild(err);
    var go = el('button', 'jjm-btn jjm-btn-main', '發表文章');
    form.appendChild(go);

    var left = function() {
      var prefix = type ? JJPtt.big5Length('[' + type + '] ') : 0;
      return Math.floor((JJPtt.TITLE_BYTES - prefix - JJPtt.big5Length(title.value.trim())) / 2);
    };
    var save = function() {
      try {
        store.setItem(JJMobile.DRAFT_KEY + board.toLowerCase(),
                      JSON.stringify({ type: type, title: title.value, text: area.value }));
      } catch (e) {}
    };
    var update = function() {
      var n = left();
      count.textContent = '標題還可以打 ' + n + ' 個字';
      count.classList.toggle('jjm-over', n < 0);
      save();
    };
    custom.addEventListener('input', function() {
      type = custom.value.replace(/[\[\]\s]/g, '');
      mark(false);
      update();
    });
    title.addEventListener('input', update);
    area.addEventListener('input', save);
    mark(true);
    update();

    form.addEventListener('submit', function(e) {
      e.preventDefault();
      err.textContent = '';
      if (!title.value.trim()) { err.textContent = '請輸入標題'; return; }
      if (left() < 0) { err.textContent = '標題太長了'; return; }
      if (!area.value.trim()) { err.textContent = '請輸入內文'; return; }
      go.disabled = true;
      go.textContent = '發表中…';
      self.ptt.post(board, type, title.value, area.value).then(function() {
        try { store.removeItem(JJMobile.DRAFT_KEY + board.toLowerCase()); } catch (e2) {}
        self.closeSheet();
        if (self.app.showToast) self.app.showToast('已發表文章', 2000);
        if (self.stack[self.stack.length - 1] === screen) {
          self.reloadAfterArticle(screen, { author: self.ptt.user, title: title.value });
        }
      }).catch(function(e2) {
        go.disabled = false;
        go.textContent = '發表文章';
        self.failureNote(err, e2.message + '（內容已存成草稿）');
      });
    });
    self.showSheet('發文到 ' + board, form);
    setTimeout(function() { (title.value ? area : title).focus(); }, 50);
  };
  if (this.ptt.state === 'in' || this.ptt.user) start();
  else this.accountSheet(start);
};

// ⇣ on an article: straight to the push box at the bottom. No keyboard
// until the box itself is tapped.
JJMobile.prototype.toComposer = function(screen) {
  var c = screen.view && screen.view.querySelector('.jjm-compose');
  if (c) c.scrollIntoView({ block: 'end', behavior: 'smooth' });
};

// After pushing. www.ptt.cc lags behind PTT (Gossiping: a minute and
// more), so the push is shown at once from what was sent -- PTT already
// took it -- marked 剛送出, and the article is fetched again quietly in the
// background (no re-drawing, the reading place stays) until the web page
// has it too; only then is it drawn again, the push highlighted.
JJMobile.PENDING_WAITS = [2000, 3000, 5000, 8000, 10000, 15000, 20000, 30000];  // ~1.5 minutes
// The wait before looking again: longer each time (PttReader.retryDelay).
JJMobile.retryDelay = function(tries) {
  return PttReader.retryDelay(tries, JJMobile.PENDING_WAITS);
};

// Is the push (id + start of the text) among the article's last pushes?
JJMobile.hasPush = function(article, mine) {
  if (!article || !mine) return false;
  var id = String(mine.id || '').toLowerCase(), text = String(mine.text || '').slice(0, 6);
  var ps = article.pushes || [];
  for (var i = ps.length - 1; i >= 0 && i >= ps.length - 300; --i) {  // (pushes come fast on a big night)
    if (String(ps[i].id || '').toLowerCase() === id && String(ps[i].content || '').indexOf(text) >= 0) return true;
  }
  return false;
};

JJMobile.prototype.pendingPushRow = function(mine) {
  var el = JJMobile.el;
  var row = el('div', 'jjm-push jjm-push-mine');
  var head = el('div', 'jjm-push-head');
  var tag = mine.kind === '2' ? '噓' : mine.kind === '3' ? '→' : '推';
  head.appendChild(el('span', 'jjm-push-tag jjm-push-' + (tag === '推' ? 'up' : tag === '噓' ? 'down' : 'arrow'), tag));
  head.appendChild(el('span', 'jjm-push-id', mine.id));
  head.appendChild(el('span', 'jjm-pchip jjm-pchip-grey jjm-pending-chip', mine.late ? '網頁版還沒出現' : '剛送出'));
  var d = new Date(mine.at), p = function(n) { return (n < 10 ? '0' : '') + n; };
  head.appendChild(el('span', 'jjm-push-time', p(d.getMonth() + 1) + '/' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes())));
  row.appendChild(head);
  row.appendChild(el('div', 'jjm-push-text', mine.text));
  return row;
};

// Called from fillArticle: the pending push under the others while the web
// page does not have it yet.
JJMobile.prototype.showPendingPush = function(screen, article, pushList) {
  var mine = screen.pendingPush;
  if (!mine) return pushList;
  if (JJMobile.hasPush(article, mine)) { screen.pendingPush = null; return pushList; }
  if (!pushList) {
    pushList = JJMobile.el('div', 'jjm-pushes');
    screen.view.appendChild(pushList);
  }
  pushList.appendChild(this.pendingPushRow(mine));
  return pushList;
};

// A list row that is the article just posted ({ author, title }: the title
// as typed, without the [類別]).
JJMobile.isMyArticle = function(e, mine) {
  var t = String(mine.title || '').replace(/\s+/g, ' ').trim();
  return !!e && !!t && String(e.author || '').toLowerCase() === String(mine.author || '').toLowerCase() &&
    String(e.title || '').replace(/\s+/g, ' ').indexOf(t) >= 0;
};
JJMobile.POST_WAIT_MS = 30000;

// After 發表文章 / 回文: www.ptt.cc lists a new article some seconds after
// PTT has it (Gossiping: a minute and more), and the list loaded at once
// did not have it yet (the post looked lost). As with a push: the article
// is put on the list at once from what was sent, marked 剛送出 (under the
// 置底 rows, where the newest goes), and the board's page is read again
// quietly while the list on screen stays as it was, until the article is
// on it (POST_WAIT_MS at most); then the list is drawn from that page --
// at once if the list is on show, else when going back to it (a 回文 is
// sent from the article above the list). Reloading the list itself each
// time left the screen blank (載入中…) all along.
JJMobile.isMyArticle = function(e, mine) {
  var t = String(mine.title || '').replace(/\s+/g, ' ').trim();
  return !!e && !!t && String(e.author || '').toLowerCase() === String(mine.author || '').toLowerCase() &&
    String(e.title || '').replace(/\s+/g, ' ').indexOf(t) >= 0 &&
    (!mine.reply || /^\s*Re:/i.test(e.title || ''));
};
JJMobile.POST_WAIT_MS = 90000;

// The board's own list (not a search) for an article screen: the one it was
// opened from, else one further down with the same board.
JJMobile.prototype.boardScreenFor = function(screen) {
  var board = String((screen.list && screen.list.board) ||
    (screen.article && screen.article.meta['看板']) || '').toLowerCase();
  for (var i = this.stack.length - 1; i >= 0; --i) {
    var s = this.stack[i];
    if (s.type === 'board' && !s.query && String(s.board || '').toLowerCase() === board) return s;
  }
  return null;
};

JJMobile.prototype.pendingArticleRow = function(mine) {
  var el = JJMobile.el;
  var row = el('div', 'jjm-row jjm-article jjm-pending-article');
  row.appendChild(el('div', 'jjm-article-title', mine.shown || mine.title));
  var meta = el('div', 'jjm-article-meta');
  meta.appendChild(el('span', 'jjm-pchip jjm-pchip-grey jjm-pending-chip', mine.late ? '網頁版還沒出現' : '剛送出'));
  meta.appendChild(el('span', 'jjm-author', mine.author));
  var d = new Date(mine.at);
  meta.appendChild(el('span', 'jjm-date', (d.getMonth() + 1) + '/' + (d.getDate() < 10 ? '0' : '') + d.getDate()));
  row.appendChild(meta);
  return row;
};

// The article just sent on its board's list, under the 置底 rows (newest
// first), while the list read from the web does not have it yet.
JJMobile.prototype.showPendingArticle = function(screen) {
  var mine = screen.pendingArticle;
  if (!mine || !screen.listNode) return;
  var old = screen.listNode.querySelector('.jjm-pending-article');
  if (old) old.remove();
  if ((screen.entries || []).some(function(e) { return JJMobile.isMyArticle(e, mine); })) {
    screen.pendingArticle = null;
    return;
  }
  var row = this.pendingArticleRow(mine);
  var first = null;
  for (var n = screen.listNode.firstChild; n; n = n.nextSibling) {
    if (!n.classList.contains('jjm-pinned')) { first = n; break; }
  }
  screen.listNode.insertBefore(row, first);
};

JJMobile.prototype.redrawList = function(screen) {
  screen.view.innerHTML = '';
  screen.view.scrollTop = 0;
  this.render(screen);  // from the page just read (listDocs), not again
};

JJMobile.prototype.reloadAfterArticle = function(screen, mine) {
  var self = this, until = Date.now() + JJMobile.POST_WAIT_MS;
  var token = screen.postToken = {};
  var alive = function() { return screen.postToken === token && self.stack.indexOf(screen) >= 0; };
  if (screen.query) { this.reload(screen); return; }  // a search: as before
  mine.at = Date.now();
  mine.reply = !!mine.shown;
  screen.pendingArticle = mine;
  this.showPendingArticle(screen);
  var url = JJMobile.WEB + '/bbs/' + encodeURIComponent(screen.board) + '/index.html';
  var draw = function(found) {
    if (!alive()) return;
    if (found) screen.pendingArticle = null;
    else mine.late = true;  // still not there: the row stays, saying so
    if (self.stack[self.stack.length - 1] === screen) self.redrawList(screen);
    else screen.redrawOnShow = true;
  };
  var tries = 0;
  var again = function() {
    if (Date.now() > until) return draw(false);
    setTimeout(read, JJMobile.retryDelay(tries++));
  };
  var read = function() {
    if (!alive()) return;
    self.listDoc(url, true).then(function(doc) {
      var page = JJMobile.parseIndex(doc, true);
      if (page.entries.some(function(e) { return JJMobile.isMyArticle(e, mine); })) return draw(true);
      again();
    }, again);
  };
  read();
};

JJMobile.prototype.reloadAfterPost = function(screen, mine) {
  var self = this;
  mine.at = Date.now();
  screen.pendingPush = mine;
  var token = screen.pendingToken = {};
  // 1. at once: under the other pushes, the box in view
  var list = screen.view.querySelector('.jjm-pushes');
  if (!list) {
    list = JJMobile.el('div', 'jjm-pushes');
    var box = screen.view.querySelector('.jjm-compose');
    screen.view.insertBefore(list, box || null);
  }
  var row = this.pendingPushRow(mine);
  row.classList.add('jjm-push-new');
  list.appendChild(row);
  var c = screen.view.querySelector('.jjm-compose');
  if (c) c.scrollIntoView({ block: 'end', behavior: 'smooth' });
  // 2. the BBS is on the article right after the push: its last page read
  // there (live pushes, js/mobile_live.js) has the push at once, with
  // whatever else came meanwhile -- www.ptt.cc only when that fails
  if (this.liveOn && this.liveOn(screen)) {
    if (!screen.live) this.liveStart(screen);
    this.liveTick(screen, mine).then(function(found) {
      if (!found && screen.pendingToken === token && screen.pendingPush === mine) self.waitWebForPush(screen, mine, token);
    });
    return;
  }
  this.waitWebForPush(screen, mine, token);
};

// The pushes of the article on screen: the one just sent marked (and
// opened when it is inside a folded 連推 / 連續回覆 run -- it looked gone).
JJMobile.prototype.markMine = function(screen, mine) {
  var v = screen.view;
  var rows = v.querySelectorAll('.jjm-pushes .jjm-push:not(.jjm-run-row):not(.jjm-push-mine)');
  var id = String(mine.id).toLowerCase(), text = String(mine.text).slice(0, 6);
  for (var i = rows.length - 1; i >= 0 && i >= rows.length - 300; --i) {
    var who = ((rows[i].querySelector('.jjm-push-id') || {}).textContent || '').trim().toLowerCase();
    var said = (rows[i].querySelector('.jjm-push-text') || {}).textContent || '';
    if (who === id && said.indexOf(text) >= 0) {
      rows[i].classList.add('jjm-push-new');
      var run = rows[i].closest('.jjm-run');
      if (run && !run.classList.contains('jjm-run-open')) {
        run.classList.add('jjm-run-open');
        var tg = run.querySelector('.jjm-run-toggle');
        if (tg) tg.textContent = '▾ 收起';
      }
      return rows[i];
    }
  }
  return null;
};

// Not on the BBS: www.ptt.cc read again quietly, less and less often,
// until it has the push.
JJMobile.prototype.waitWebForPush = function(screen, mine, token) {
  var self = this;
  var tries = 0;
  var round = function() {
    if (screen.pendingToken !== token || screen.pendingPush !== mine) return;  // another push / done
    var fresh = screen.url + (screen.url.indexOf('?') < 0 ? '?' : '&') + '_=' + Date.now();
    self.app.reader.fetchArticle(fresh).then(function(article) {
      if (screen.pendingToken !== token) return;
      article.url = screen.url;
      self.articles[screen.url] = { promise: Promise.resolve(article), at: Date.now() };
      if (!JJMobile.hasPush(article, mine)) return next();
      screen.pendingPush = null;
      if (self.stack[self.stack.length - 1] !== screen) return;
      // the web page has it: drawn again, the same place kept (or the
      // bottom, if that is where the reader was)
      var v = screen.view;
      var atBottom = v.scrollHeight - v.scrollTop - v.clientHeight < 400;
      var top = v.scrollTop;
      self.redrawArticle(screen, article);
      self.markMine(screen, mine);
      if (atBottom) {
        var box2 = v.querySelector('.jjm-compose');
        if (box2) box2.scrollIntoView({ block: 'end' });
        else v.scrollTop = v.scrollHeight;
      } else {
        v.scrollTop = top;
      }
    }).catch(next);
  };
  var next = function() {
    if (screen.pendingToken !== token || screen.pendingPush !== mine) return;
    if (tries >= JJMobile.PENDING_WAITS.length) {
      // still not on the web page: say so on the row, no toast
      mine.late = true;
      var chip = screen.view.querySelector('.jjm-push-mine .jjm-pending-chip');
      if (chip) chip.textContent = '網頁版還沒出現';
      return;
    }
    setTimeout(round, JJMobile.retryDelay(tries++));
  };
  next();
};

// The article drawn again from scratch, what is being typed in the push
// box kept (text, 推 / 噓 / →, the keyboard up).
JJMobile.prototype.redrawArticle = function(screen, article) {
  var v = screen.view;
  var old = v.querySelector('.jjm-compose input');
  var typed = old ? old.value : '', focused = !!old && document.activeElement === old;
  var kindOn = v.querySelector('.jjm-compose .jjm-kinds .jjm-on');
  var kindIdx = kindOn ? Array.prototype.indexOf.call(kindOn.parentNode.children, kindOn) : 0;
  v.innerHTML = '';
  this.fillArticle(screen, article);
  var input = v.querySelector('.jjm-compose input');
  if (input && typed) {
    input.value = typed;
    input.dispatchEvent(new Event('input'));
  }
  var kinds = v.querySelector('.jjm-compose .jjm-kinds');
  if (kinds && kindIdx > 0 && kinds.children[kindIdx]) kinds.children[kindIdx].click();
  if (input && focused) input.focus();
};

JJMobile.prototype.shortTime = function(t) {
  var d = new Date(Date.parse(t));
  if (isNaN(d)) return t;
  var p = function(n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '/' + p(d.getMonth() + 1) + '/' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
};

// Previous / next article of the list (dir -1 / +1), loading older pages
// when needed.
JJMobile.prototype.step = function(screen, dir) {
  var self = this;
  var list = screen.list;
  if (!list) return;
  var i = screen.index + dir;
  while (list.entries[i] && !list.entries[i].url) i += dir;  // deleted ones
  if (i < 0) return;
  if (i >= list.entries.length) {
    if (!list.older) return;
    list.loadMore();
    if (this.app.showToast) this.app.showToast('載入更早的文章…', 1200);
    return;
  }
  var e = list.entries[i];
  this.replace({ type: 'article', url: e.url, list: list, index: i, title: list.board, enter: dir });
};

// Swipe left: next article, swipe right: previous (scrolling stays the
// phone's own).
JJMobile.prototype.swipeArticles = function(screen) {
  var self = this;
  if (typeof Hammer === 'undefined' || !screen.list) return;
  var ham = new Hammer.Manager(screen.view, {
    recognizers: [[Hammer.Pan, { direction: Hammer.DIRECTION_HORIZONTAL, threshold: 20 }]],
    // Hammer's defaults put user-select: none and touch-callout: none on the
    // article, so a long press could not select text (問 AI, copy); keep the
    // phone's own selection, and leave vertical scrolling to the phone
    touchAction: 'pan-y',
    cssProps: { userSelect: 'auto', touchSelect: 'auto', touchCallout: 'default', userDrag: 'auto',
                contentZooming: 'none', tapHighlightColor: 'rgba(0,0,0,0)' }
  });
  ham.on('panend', function(ev) {
    if (Math.abs(ev.deltaX) < 90 || Math.abs(ev.deltaX) < Math.abs(ev.deltaY) * 2) return;
    self.step(screen, ev.deltaX < 0 ? 1 : -1);
  });
};

// ---- pushes ---------------------------------------------------------------------------

// One node per push: who, what, when, and what the insights / fact check
// say about them -- the same findings as the extension, laid out for a phone.
// from: rows only for the pushes from there on (live pushes, js/mobile_live.js);
// the ones before still count (same IP, 連推 colours, floors).
JJMobile.prototype.pushInfo = function(article, fact, from) {
  from = from || 0;
  var self = this;
  var el = JJMobile.el;
  var reader = this.app.reader;
  var pref = this.app.pref;
  var insights = this.app.pushInsights;
  var geo = insights.geo;
  var T = insights.hintTexts();
  var isBlack = function(id) { return !!(pref && pref.enableBlacklist && pref.isBlacklisted(id)); };
  var hide = pref && pref.hideBlacklisted;
  var watch = (pref && pref.watchlistedUserIds) || {};
  var notes = (pref && pref.values.customListEnabled !== false && pref.notedUserIds) || {};
  var authorId = String(article.meta['作者'] || '').split(' ')[0].toLowerCase();
  var authorIpMatch = /來自: ((?:\d{1,3}\.){3}\d{1,3})/.exec(article.text);
  var authorIp = authorIpMatch ? authorIpMatch[1] : '';
  // 推文分析 off (設定 → 真.事實查核): no floor numbers, flags or same-IP
  // marks, like the extension; FACT tags and the lists have their own switches
  var insightsOn = !(pref && pref.values && pref.values.enablePushInsights === false);
  var idsByIp = {}, countById = {}, repeatColors = {};
  article.pushes.forEach(function(p) {
    var id = p.id.toLowerCase();
    countById[id] = (countById[id] || 0) + 1;
    if (p.ip) (idsByIp[p.ip] = idsByIp[p.ip] || {})[id] = true;
  });
  var out = [];
  var urlJoins = PttReader.urlJoins(article);
  article.pushes.forEach(function(p, i) {
    var id = p.id.toLowerCase();
    var black = isBlack(id);
    if (black && hide && pref.hidesBlacklisted(id)) return;
    if (i < from) { insights.repeatColor(repeatColors, id, countById[id]); return; }
    var chips = [];   // [text, level]
    var level = '';
    var flag = '';
    if (insightsOn && p.ip && geo.ready) {
      var cc = geo.lookup(p.ip);
      if (cc) {
        flag = PushInsights.flagEmoji(cc);
        if (cc !== 'TW') level = 'foreign';
      }
    }
    if (insightsOn && p.ip) {
      var others = Object.keys(idsByIp[p.ip] || {}).filter(function(x) { return x !== id; });
      if (others.length && pref.values.factSameIp !== false) {
        chips.push([T.sameIp + '：' + others.slice(0, 2).join('、') + (others.length > 2 ? ' 等 ' + others.length + ' 人' : ''), 'warn']);
        level = 'warn';
      }
      if (authorIp && p.ip === authorIp && id !== authorId && pref.values.factAuthorIp !== false) {
        chips.push([T.authorIp, 'warn']);
        level = 'warn';
      }
    }
    if (id in watch && pref.values.watchlistEnabled !== false) {
      chips.push([T.watch + (watch[id] ? '：' + watch[id] : ''), 'watch']);
      if (level !== 'warn') level = 'watch';
    }
    if (id in notes) {
      chips.push([pref.customListName() + (notes[id] ? '：' + notes[id] : ''), 'note']);
      if (!level || level === 'foreign') level = 'note';
    }
    (fact.tags[i] || []).forEach(function(t) {
      chips.push([t.t, t.lvl === 'grey' ? 'grey' : t.lvl === 'warn' ? 'warn' : 'watch']);
      if (t.lvl === 'warn') level = 'warn';
    });

    var faded = black || !!(pref && pref.fadesNoted && pref.fadesNoted(id));
    var row = el('div', 'jjm-push' + (faded ? ' jjm-faded' : ''));
    if (level) row.setAttribute('data-level', level);
    row.setAttribute('data-i', i);  // (live pushes: where a jump left some out)
    var head = el('div', 'jjm-push-head');
    var tagCls = p.tag === '推' ? 'up' : p.tag === '噓' ? 'down' : 'arrow';
    head.appendChild(el('span', 'jjm-push-tag jjm-push-' + tagCls, p.tag === '→' ? '→' : p.tag));
    var who = self.userChip(p.id, null, true);
    PushInsights.setRepeatColor(who, insights.repeatColor(repeatColors, id, countById[id]));
    head.appendChild(who);
    // 秒推、機房… on the account's line, not a line of their own
    if (chips.length) {
      var cr = el('span', 'jjm-push-chips jjm-push-chips-inline');
      chips.forEach(function(c) { cr.appendChild(el('span', 'jjm-pchip jjm-pchip-' + c[1], c[0])); });
      head.appendChild(cr);
    }
    head.appendChild(el('span', 'jjm-push-time', [flag, p.time].filter(Boolean).join(' ')));
    if (insightsOn) head.appendChild(el('span', 'jjm-push-floor', (i + 1) + '樓'));
    row.appendChild(head);
    var content = reader.lineNode(PttReader.pushSegs(p.content, urlJoins[i], { fg: 7, bg: 0, hl: false, href: '' }));
    content.node.className = 'jjm-push-text';
    row.appendChild(content.node);
    if (!black && !(id in notes)) {  // no thumbnails for blacklisted or custom-list users
      content.urls.forEach(function(u) {
        if (PttReader.pushMedia(u, urlJoins[i])) row.appendChild(reader.linkBlock(u, true, true));
      });
    }
    out[i] = row;
  });
  return out;
};

// A 連推 run as one row: account, 連推N, floors, times, the text joined;
// tap to open the original floors (PttReader.runSummary, as the extension).
JJMobile.prototype.runRow = function(article, run, rows) {
  var el = JJMobile.el;
  var sum = PttReader.runSummary(article.pushes, run.idx);
  var faded = rows.every(function(r) { return r.classList.contains('jjm-faded'); });
  var box = el('div', 'jjm-run' + (faded ? ' jjm-faded' : ''));
  var row = el('div', 'jjm-push jjm-run-row');
  var head = el('div', 'jjm-push-head');
  var tagCls = sum.tag === '推' ? 'up' : sum.tag === '噓' ? 'down' : 'arrow';
  head.appendChild(el('span', 'jjm-push-tag jjm-push-' + tagCls, sum.tag));
  head.appendChild(this.userChip(sum.id, null, true));
  head.appendChild(el('span', 'jjm-pchip jjm-pchip-' + (run.author ? 'grey' : 'warn'), (run.author ? '連續回覆' : '連推') + sum.n));
  var pref = this.app && this.app.pref;
  var listLabel = pref && pref.customListLabel ? pref.customListLabel(sum.id, '：') : '';
  if (listLabel) head.appendChild(el('span', 'jjm-pchip jjm-pchip-note', listLabel));  // the custom list, as on a single push
  head.appendChild(el('span', 'jjm-push-time', sum.time));
  head.appendChild(el('span', 'jjm-push-floor', sum.floors.replace(/#/g, '') + '樓'));
  row.appendChild(head);
  row.appendChild(el('div', 'jjm-push-text jjm-run-text', sum.text));
  var toggle = el('div', 'jjm-run-toggle', '▸ 展開 ' + sum.n + ' 則原文');
  row.appendChild(toggle);
  box.appendChild(row);
  var floors = el('div', 'jjm-run-floors');
  rows.forEach(function(r) { floors.appendChild(r); });
  box.appendChild(floors);
  row.addEventListener('click', function(e) {
    if (e.target.closest && e.target.closest('button')) return;  // the account's own menu
    var open = box.classList.toggle('jjm-run-open');
    toggle.textContent = open ? '▾ 收起' : '▸ 展開 ' + sum.n + ' 則原文';
  });
  return box;
};

// ---- people: tap an ID for lists / search -------------------------------------------

JJMobile.prototype.userChip = function(id, screen, inPush) {
  var self = this;
  var chip = JJMobile.button(inPush ? 'jjm-push-id' : 'jjm-user', id, function() { self.userSheet(id, screen); });
  return chip;
};

JJMobile.prototype.userSheet = function(id, screen) {
  var self = this;
  var app = this.app;
  var pref = app.pref;
  var lid = String(id).toLowerCase();
  var el = JJMobile.el;
  var box = el('div', 'jjm-sheet-list');
  box.appendChild(JJMobile.button('jjm-sheet-item', '看名片（上次上站、文章數…）', function() {
    self.closeSheet();
    self.cardSheet(id);
  }));
  box.appendChild(JJMobile.button('jjm-sheet-item', '寄信給 ' + id, function() {
    self.closeSheet();
    self.mailSheet({ to: id });
  }));
  var item = function(text, fn) {
    box.appendChild(JJMobile.button('jjm-sheet-item', text, function() {
      self.closeSheet();
      fn();
      var top = self.stack[self.stack.length - 1];
      if (top && top.type === 'board') self.restyleList(top);
      else self.refreshArticle();
    }));
  };
  if (pref.isBlacklisted(lid)) item('移出黑名單', function() { app.doRemoveBlacklistUserId(lid); });
  else item('加入黑名單', function() { app.doAddBlacklistUserId(lid); });
  if (lid in (pref.watchlistedUserIds || {})) item('移出觀察名單', function() { app.doRemoveWatchUserId(lid); });
  else item('加入觀察名單…', function() { app.doAddWatchUserId(lid); });
  var listName = pref.customListName();
  if (lid in (pref.notedUserIds || {})) item('移出' + listName, function() { app.doRemoveUserNote(lid); });
  else item('加入' + listName + '…', function() { app.doSetUserNote(lid); });
  var board = this.currentBoard();
  if (board) {
    box.appendChild(JJMobile.button('jjm-sheet-item', '看 ' + id + ' 在 ' + board + ' 的文章', function() {
      self.closeSheet();
      self.open({ type: 'board', board: board, query: 'author:' + id });
    }));
  }
  box.appendChild(JJMobile.button('jjm-sheet-item', '複製帳號', function() {
    self.closeSheet();
    app.reader.copyText(id);
  }));
  this.showSheet(id, box);
};

JJMobile.prototype.currentBoard = function() {
  for (var i = this.stack.length - 1; i >= 0; --i) {
    var s = this.stack[i];
    if (s.type === 'board') return s.board;
    if (s.type === 'article' && s.article && s.article.meta['看板']) return s.article.meta['看板'];
  }
  return '';
};

// After a list change: draw the open article again (same scroll position).
JJMobile.prototype.refreshArticle = function() {
  var top = this.stack[this.stack.length - 1];
  if (!top || top.type !== 'article' || !top.article) return;
  var y = top.view.scrollTop;
  top.view.innerHTML = '';
  this.fillArticle(top, top.article);
  top.view.scrollTop = y;
};

// ---- bottom sheets --------------------------------------------------------------------

JJMobile.prototype.showSheet = function(title, content) {
  var self = this;
  var el = JJMobile.el;
  this.closeSheet();
  var shade = el('div', 'jjm-shade');
  var sheet = el('div', 'jjm-sheet');
  sheet.appendChild(el('div', 'jjm-sheet-grip'));
  if (title) sheet.appendChild(el('div', 'jjm-sheet-title', title));
  sheet.appendChild(content);
  shade.appendChild(sheet);
  shade.addEventListener('click', function(e) { if (e.target === shade) self.closeSheet(); });
  JJMobile.isolate(shade);
  document.body.appendChild(shade);
  this.sheet = shade;
};

JJMobile.prototype.closeSheet = function() {
  if (this.sheet) this.sheet.remove();
  this.sheet = null;
};

// Aa on an article: 內文 and 推文 sizes, each on its own row; the sheet stays
// open so both can be tried on the article behind it.
JJMobile.prototype.fontSheet = function() {
  var self = this;
  var el = JJMobile.el;
  var wrap = el('div', 'jjm-sheet-form');
  ['text', 'push'].forEach(function(which) {
    wrap.appendChild(el('div', 'jjm-set-title', which === 'text' ? '內文' : '推文'));
    var box = el('div', 'jjm-chips jjm-font');
    var now = which === 'text' ? self.fontPx : (self.fonts || {}).push || null;
    var opts = [['小', 15], ['中', 17], ['大', 19], ['特大', 22]];
    if (which === 'push') opts.unshift(['同內文', null]);
    opts.forEach(function(f) {
      var b = JJMobile.button('jjm-chip' + (now === f[1] ? ' jjm-on' : ''), f[0], function() {
        self.setFontOf(which, f[1]);
        Array.prototype.forEach.call(box.children, function(x) { x.classList.remove('jjm-on'); });
        b.classList.add('jjm-on');
      });
      if (f[1]) b.style.fontSize = f[1] + 'px';
      box.appendChild(b);
    });
    wrap.appendChild(box);
  });
  this.showSheet('字的大小', wrap);
};

// ---- 名片, 刪文 ----------------------------------------------------------------------

// The article is the logged-in account's own (its 作者 line's ID).
JJMobile.prototype.isMine = function(article) {
  var me = String((this.ptt && this.ptt.user) || '').toLowerCase();
  var by = String((article && article.meta && article.meta['作者']) || '').split(/\s/)[0].toLowerCase();
  return !!me && by === me;
};

// PTT's card of `id` (查詢網友), read on the BBS.
JJMobile.prototype.cardSheet = function(id) {
  var self = this;
  var el = JJMobile.el;
  var start = function() {
    var box = el('div', 'jjm-sheet-list jjm-card');
    var wait = self.loading(box, '查詢中…（從 PTT 的 BBS 讀，要幾秒）');
    self.showSheet(id + ' 的名片', box);
    self.ptt.queryUser(id).then(function(card) {
      wait.remove();
      card.forEach(function(f) {
        var row = el('div', 'jjm-card-row');
        row.appendChild(el('span', 'jjm-card-key', f.key));
        row.appendChild(el('span', 'jjm-card-value', f.value || '—'));
        box.appendChild(row);
      });
      box.appendChild(JJMobile.button('jjm-sheet-item', '寄信給 ' + id, function() {
        self.closeSheet();
        self.mailSheet({ to: id });
      }));
    }).catch(function(err) {
      wait.remove();
      self.failed(box, err, function() { self.closeSheet(); self.cardSheet(id); });
    });
  };
  if (this.ptt.state === 'in' || this.ptt.user) start();
  else this.accountSheet(start);
};

// 刪除這篇: asked once more, then on the BBS; back to the list, read again.
JJMobile.prototype.deleteSheet = function(screen) {
  var self = this;
  var el = JJMobile.el;
  var box = el('div', 'jjm-sheet-list');
  var title = (screen.article && screen.article.meta['標題']) || '';
  box.appendChild(el('div', 'jjm-hint', '刪除後 PTT 上會變成「(本文已被刪除)」，不能復原。'));
  var err = el('div', 'jjm-form-error');
  var go = JJMobile.button('jjm-btn jjm-btn-main jjm-btn-danger', '確定刪除', function() {
    go.disabled = true;
    go.textContent = '刪除中…';
    self.ptt.deleteArticle(PttReader.articleUrl(screen.article.url || screen.url)).then(function() {
      self.closeSheet();
      if (self.app.showToast) self.app.showToast('已刪除', 2000);
      var list = self.boardScreenFor(screen);
      if (self.stack[self.stack.length - 1] === screen) self.back();
      if (list) self.reload(list);
    }).catch(function(e) {
      go.disabled = false;
      go.textContent = '確定刪除';
      self.failureNote(err, e.message);
    });
  });
  box.appendChild(go);
  box.appendChild(err);
  box.appendChild(JJMobile.button('jjm-sheet-item', '取消', function() { self.closeSheet(); }));
  this.showSheet('刪除：' + title, box);
};

// The text of one's own article as it can be changed: above the 「--」 of
// the signature (發信站, pushes stay as they are on PTT).
JJMobile.editableText = function(text) {
  var t = String(text || '').replace(/\r\n?/g, '\n');
  var i = t.search(/\n--\n/);
  if (i >= 0) t = t.slice(0, i);
  return t.replace(/^\n+/, '').replace(/\s+$/, '');
};

// 修改這篇: the text in a box; 存檔 changes it on PTT (JJPtt.editArticle),
// then the article is read again. The title stays.
JJMobile.prototype.editSheet = function(screen) {
  var self = this;
  var el = JJMobile.el;
  var article = screen.article || {};
  var form = el('form', 'jjm-sheet-form');
  form.appendChild(el('div', 'jjm-hint', '只改內文；標題、簽名和推文不會動。'));
  var area = el('textarea');
  area.rows = 12;
  area.value = JJMobile.editableText(article.text);
  form.appendChild(area);
  var err = el('div', 'jjm-form-error');
  form.appendChild(err);
  var go = el('button', 'jjm-btn jjm-btn-main', '存檔');
  form.appendChild(go);
  form.addEventListener('submit', function(e) {
    e.preventDefault();
    err.textContent = '';
    if (!area.value.trim()) { err.textContent = '內文不能是空的'; return; }
    go.disabled = true;
    go.textContent = '修改中…';
    self.ptt.editArticle(PttReader.articleUrl(article.url || screen.url), area.value).then(function() {
      self.closeSheet();
      if (self.app.showToast) self.app.showToast('已修改', 2000);
      if (self.stack[self.stack.length - 1] === screen) self.reload(screen);
    }).catch(function(e2) {
      go.disabled = false;
      go.textContent = '存檔';
      self.failureNote(err, e2.message);
    });
  });
  this.showSheet('修改：' + ((article.meta && article.meta['標題']) || ''), form);
};
