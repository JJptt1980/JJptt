// JJptt on phones: a board's article list, and loading articles.
// Part of JJMobile (js/mobile.js).

// ---- board: article list ------------------------------------------------------------

// A link on a board page: www.ptt.cc's are site paths, the ones made from
// the BBS screen (PTT's web site down, JJPtt.indexHtml) are jjterm: addresses.
JJMobile.webUrl = function(href) {
  return /^(?:https?|jjterm):/.test(href) ? href : JJMobile.WEB + href;
};

// "https://www.ptt.cc/bbs/Gossiping/index.html" etc. -> entries, newest first.
JJMobile.parseIndex = function(doc, newestFirst) {
  var out = [];
  var pinned = false;
  var nodes = doc.querySelectorAll('.r-list-container > div');
  for (var i = 0; i < nodes.length; ++i) {
    var n = nodes[i];
    if (n.classList.contains('r-list-sep')) { pinned = true; continue; }
    if (!n.classList.contains('r-ent')) continue;
    var a = n.querySelector('.title a');
    out.push({
      title: ((a || n.querySelector('.title')) || {}).textContent.trim(),
      url: a ? JJMobile.webUrl(a.getAttribute('href')) : '',
      author: ((n.querySelector('.meta .author') || {}).textContent || '').trim(),
      date: ((n.querySelector('.meta .date') || {}).textContent || '').trim(),
      nrec: ((n.querySelector('.nrec') || {}).textContent || '').trim(),
      pinned: pinned
    });
  }
  var older = '';
  var links = doc.querySelectorAll('.btn-group-paging a');
  for (var k = 0; k < links.length; ++k) {
    if (/上頁/.test(links[k].textContent) && links[k].getAttribute('href')) older = JJMobile.webUrl(links[k].getAttribute('href'));
  }
  var board = ((doc.querySelector('#topbar .board') || {}).textContent || '').replace(/^\s*看板\s*/, '').trim();
  var normal = out.filter(function(e) { return !e.pinned; });
  var pins = out.filter(function(e) { return e.pinned; });
  if (newestFirst) normal.reverse();
  return { entries: normal, pinned: pins, older: older, board: board };
};

JJMobile.prototype.renderBoard = function(screen) {
  var self = this;
  var el = JJMobile.el;
  var v = screen.view;
  var q = screen.query || '';
  var qLabel = JJMobile.queryLabel(q);
  var ex = screen.exclude || [];
  screen.title = screen.board + (q ? ' · ' + qLabel : '') + (ex.length ? ' · 不要 ' + ex.join(' ') : '');
  this.titleEl.textContent = screen.title;
  this.fitBar();
  screen.entries = [];
  screen.lastDate = '';
  screen.excludedN = 0;
  screen.excludeNote = null;
  if (q || ex.length) v.appendChild(this.conditionChips(screen));
  if (ex.length) {
    screen.excludeNote = el('div', 'jjm-hint jjm-exclude-note', '已排除 0 篇（標題有：' + ex.join('、') + '）');
    v.appendChild(screen.excludeNote);
  }
  screen.listNode = el('div', 'jjm-list jjm-articles');
  v.appendChild(screen.listNode);
  var more = el('div', 'jjm-more');
  v.appendChild(more);
  var url = JJMobile.WEB + '/bbs/' + encodeURIComponent(screen.board) +
    (screen.query ? '/search?q=' + encodeURIComponent(screen.query) : '/index.html');
  // 同標題 when logged in: PTT's own search on the BBS (quick, and finds
  // what www.ptt.cc's search leaves out); the web search if that fails
  var webUrl = url;
  if (/^thread:/.test(q) && this.ptt && this.ptt.user) url = JJPtt.TERM + 'search/' + encodeURIComponent(screen.board) + '/0/' + encodeURIComponent(q);
  screen.older = url;
  screen.bbsOnPurpose = url !== webUrl;  // not because www.ptt.cc is down
  screen.loadingMore = false;

  var loadMore = function() {
    if (screen.loadingMore || !screen.older) return;
    screen.loadingMore = true;
    more.textContent = '載入中…';
    var first = !screen.entries.length;
    var fresh = first && screen.fresh;
    screen.fresh = false;
    var c0 = !fresh && self.listDocs && self.listDocs[screen.older];
    var ahead = !!(c0 && Date.now() - c0.at < JJMobile.LIST_CACHE_MS);
    self.listDoc(screen.older, fresh).then(function(doc) {
      // board index pages run oldest -> newest; search results come newest first
      var page = JJMobile.parseIndex(doc, !screen.query);
      if (page.board && first && !screen.query) {
        screen.board = page.board;
        screen.title = page.board + ((screen.exclude || []).length ? ' · 不要 ' + screen.exclude.join(' ') : '');
        if (self.stack[self.stack.length - 1] === screen) self.setBar(screen);
      }
      screen.older = page.older;
      if (first && doc.jjFromTerm && !screen.bbsOnPurpose) {
        v.insertBefore(el('div', 'jjm-hint jjm-term-note', 'PTT 網頁版現在故障，改用 BBS 連線讀取'), screen.listNode);
      }
      // 置底公告, unless hidden (設定 → 一般; the extension's hidePinned)
      var pv2 = (self.app.pref && self.app.pref.values) || {};
      if (first && page.pinned.length && !pv2.hidePinned) {
        page.pinned.forEach(function(e) { self.appendEntry(screen, e); });
      }
      page.entries.forEach(function(e) { self.appendEntry(screen, e); });
      if (first && screen.pendingArticle) self.showPendingArticle(screen);  // just sent, not on the web yet
      if (first) self.loaded(screen, doc.jjFromTerm ? 'BBS' : ahead ? '預讀' : '網頁');
      more.textContent = screen.older ? '' : (screen.entries.length ? '沒有更早的文章了' : '沒有文章');
      screen.loadingMore = false;
      if (first) self.prefetchList(screen, 0);
      if (first && !screen.query && !doc.jjFromTerm) self.prefetchSearches(screen.board);
      if (first && !screen.query && !doc.jjFromTerm) self.liveList(screen);  // 推文數 from the BBS
      // a short first page: keep going until the screen is full
      if (screen.older && v.scrollHeight <= v.clientHeight + 200) loadMore();
    }).catch(function(err) {
      screen.loadingMore = false;
      if (first && url !== webUrl && screen.older === url) {
        screen.older = webUrl;  // the BBS search failed: www.ptt.cc's
        screen.bbsOnPurpose = false;
        loadMore();
        return;
      }
      more.textContent = '';
      if (first) self.loaded(screen, '失敗');
      self.failed(more, err, function() { more.innerHTML = ''; loadMore(); });
    });
  };
  screen.loadMore = loadMore;
  v.addEventListener('scroll', function() {
    if (v.scrollTop + v.clientHeight > v.scrollHeight - 600) loadMore();
  });
  loadMore();
};

// List pages (a board's, a search's, 熱門看板) asked for in the last
// minute: the same one again -- back and into the board again, a search
// read ahead (prefetchSearches) -- comes at once. fresh: read again
// (reload).
JJMobile.LIST_CACHE_MS = 60 * 1000;
JJMobile.prototype.listDoc = function(url, fresh) {
  var self = this;
  var cache = this.listDocs = this.listDocs || {};
  var c = cache[url];
  if (c && !fresh && Date.now() - c.at < JJMobile.LIST_CACHE_MS) return c.promise;
  var entry = { at: Date.now() };
  entry.promise = this.app.reader.fetchDoc(url);
  cache[url] = entry;
  entry.promise.then(function(doc) {
    entry.at = Date.now();
    if (doc && doc.jjFromTerm) entry.at = 0;  // read on the BBS: once only
  }, function() {
    if (cache[url] === entry) delete cache[url];
  });
  var keys = Object.keys(cache);
  if (keys.length > 40) delete cache[keys[0]];
  return entry.promise;
};

// The one-tap 推文數 searches of a board (爆文 / 止爆 / 噓爆...), asked
// for while its list is read: www.ptt.cc takes seconds over a search the
// first time (2-4 s for 噓爆), then answers it at once. One at a time,
// web site only (on the BBS each would take the connection for seconds).
JJMobile.prototype.prefetchSearches = function(board) {
  var self = this;
  if (PttReader.webRecentlyDown('search')) return;
  var todo = JJMobile.QUICK_PUSH.map(function(qk) {
    return JJMobile.WEB + '/bbs/' + encodeURIComponent(board) + '/search?q=' + encodeURIComponent('recommend:' + qk[0]);
  });
  var next = function() {
    var url = todo.shift();
    if (!url || PttReader.webRecentlyDown('search')) return;
    var c = self.listDocs && self.listDocs[url];
    var p = c && Date.now() - c.at < JJMobile.LIST_CACHE_MS ? c.promise : self.listDoc(url);
    p.then(next, function() {});
  };
  next();
};

JJMobile.prototype.hiddenEntry = function(e) {
  var pref = this.app.pref;
  if (!pref) return '';
  var black = pref.enableBlacklist && e.author && pref.isBlacklisted(e.author);
  var kw = (pref.titleKeywords || []).some(function(k) { return k && e.title.indexOf(k) >= 0; });
  if (!black && !kw) return '';
  // only the automatic blacklist: faded, never hidden
  if (!kw && !pref.hidesBlacklisted(e.author)) return 'fade';
  return pref.hideBlacklisted ? 'hide' : 'fade';
};

// 搜尋 → 不要的字: words a title must not have (any case, 全形 or 半形
// letters and digits alike). Typed with spaces or commas between them.
JJMobile.splitWords = function(text) {
  return String(text || '').split(/[\s,，、]+/).filter(Boolean);
};
JJMobile.foldText = function(s) {
  return String(s || '').replace(/[\uff01-\uff5e]/g, function(c) {
    return String.fromCharCode(c.charCodeAt(0) - 0xfee0);
  }).replace(/\u3000/g, ' ').toLowerCase();
};
JJMobile.excluded = function(title, words) {
  if (!words || !words.length) return false;
  var t = JJMobile.foldText(title);
  return words.some(function(w) { return t.indexOf(JJMobile.foldText(w)) >= 0; });
};
// A row left out by 不要的字: counted, and said above the list.
JJMobile.prototype.excludeEntry = function(screen, e) {
  if (!screen.exclude || !screen.exclude.length || e.pinned || !JJMobile.excluded(e.title, screen.exclude)) return false;
  screen.excludedN = (screen.excludedN || 0) + 1;
  if (screen.excludeNote) screen.excludeNote.textContent = '已排除 ' + screen.excludedN + ' 篇（標題有：' + screen.exclude.join('、') + '）';
  return true;
};

JJMobile.prototype.appendEntry = function(screen, e) {
  if (this.hiddenEntry(e) === 'hide') return;
  if (this.excludeEntry(screen, e)) return;
  screen.entries.push(e);
  var sep = JJMobile.dateSep(screen, e);
  if (sep) screen.listNode.appendChild(sep);
  screen.listNode.appendChild(this.entryRow(screen, e));
};

// A thin line with the date where the list goes on to another day (newest
// first: 12/20, then 12/18 -- no one posted on 12/19, nothing left out),
// not before the first article nor around 置底 rows.
JJMobile.dateSep = function(screen, e) {
  if (e.pinned || !e.date) return null;
  var d = String(e.date).trim(), last = screen.lastDate;
  screen.lastDate = d;
  if (!last || last === d) return null;
  return JJMobile.el('div', 'jjm-date-sep', d);
};

// A list row for entry e (its place in screen.entries looked up when it is
// tapped: rows from the BBS are put in above the others, js/mobile_live.js).
JJMobile.prototype.entryRow = function(screen, e) {
  var self = this;
  var el = JJMobile.el;
  var hidden = this.hiddenEntry(e);
  var row = el('button', 'jjm-row jjm-article');
  row.type = 'button';
  if (hidden) row.classList.add('jjm-faded');
  if (e.pinned) row.classList.add('jjm-pinned');
  if (!e.url) row.classList.add('jjm-deleted');
  var top = el('div', 'jjm-article-title', e.title);
  row.appendChild(top);
  var meta = el('div', 'jjm-article-meta');
  var nrec = this.nrecBadge(e.nrec);
  if (nrec) meta.appendChild(nrec);
  if (e.pinned) meta.appendChild(el('span', 'jjm-tag', '置底'));
  var who = el('span', 'jjm-author', e.author);
  e.who = who;
  this.styleAuthor(e);
  // the author's lists (黑名單, 觀察名單, 自訂名單) without copying the ID:
  // hold the row (a tap on the ID opened it too easily while opening articles)
  if (e.author) {
    row.addEventListener('contextmenu', function(ev) {
      ev.preventDefault();
      self.userSheet(e.author, screen);
    });
  }
  meta.appendChild(who);
  meta.appendChild(el('span', 'jjm-date', e.date));
  row.appendChild(meta);
  if (e.url && this.readUrls && this.readUrls[e.url]) row.classList.add('jjm-read');
  e.row = row;
  JJMobile.tap(row, function() {
    if (!e.url) return;
    self.open({ type: 'article', url: e.url, list: screen, index: screen.entries.indexOf(e), title: screen.board });
  });
  return row;
};

JJMobile.prototype.styleAuthor = function(e) {
  var pref = this.app.pref;
  var id = String(e.author || '').toLowerCase();
  e.who.classList.toggle('jjm-watch', !!(pref && id && pref.watchlistedUserIds && id in pref.watchlistedUserIds));
  e.who.classList.toggle('jjm-noted', !!(pref && id && pref.notedUserIds && id in pref.notedUserIds));
};

// After a list change from the article list: fade / hide / colour the rows
// again without reloading.
JJMobile.prototype.restyleList = function(screen) {
  var self = this;
  (screen.entries || []).forEach(function(e) {
    if (!e.row) return;
    var hidden = self.hiddenEntry(e);
    e.row.classList.toggle('jjm-faded', hidden === 'fade');
    e.row.style.display = hidden === 'hide' ? 'none' : '';
    if (e.who) self.styleAuthor(e);
  });
};

// 推文數 the way PTT colours it: 爆 red, 10+ yellow, 1-9 green, X (噓) grey
JJMobile.prototype.nrecBadge = function(n) {
  if (!n) return null;
  var cls = 'jjm-nrec';
  if (n === '爆') cls += ' jjm-nrec-hot';
  else if (/^X/.test(n)) cls += ' jjm-nrec-boo';
  else if (+n >= 10) cls += ' jjm-nrec-10';
  else cls += ' jjm-nrec-1';
  return JJMobile.el('span', cls, n);
};

JJMobile.prototype.markRead = function(screen) {
  var read = this.readUrls || {};
  screen.entries.forEach(function(e) { if (e.row && read[e.url]) e.row.classList.add('jjm-read'); });
};

// [推文數, label, what the button shows instead of the label (PTT's own
// marks: 爆 in a red dot, a grey XX; 止爆 -- 推 ≥ 200 -- a purple 爆)]
JJMobile.QUICK_PUSH = [[20, '推 ≥ 20'], [100, '爆文', '爆', 'jjm-quick-hot'], [200, '止爆', '爆', 'jjm-quick-hot jjm-quick-stop'],
  [-100, '噓爆', 'XX', 'jjm-quick-boo']];

// 推文數 search in the title: 爆文 / 噓爆 / 推 ≥ N / 噓 ≥ N
JJMobile.pushQueryLabel = function(n) {
  n = parseInt(n, 10);
  if (n >= 100) return n === 100 ? '爆文' : n === 200 ? '止爆' : '推 ≥ ' + n;
  if (n <= -100) return n === -100 ? '噓爆' : '噓 ≥ ' + (-n);
  return n < 0 ? '噓 ≥ ' + (-n) : '推 ≥ ' + n;
};

JJMobile.prototype.searchSheet = function(screen) {
  var self = this;
  var el = JJMobile.el;
  var box = el('form', 'jjm-sheet-form');
  var recent = this.recentSearches(screen.board);
  if (recent.length) {
    var rbox = el('div', 'jjm-chips jjm-recent');
    rbox.appendChild(el('span', 'jjm-chips-label', '最近：'));
    recent.forEach(function(r) {
      rbox.appendChild(JJMobile.button('jjm-chip', JJMobile.searchLabel(r), function() {
        self.closeSheet();
        self.openSearch(r.board, r.query, r.exclude);
      }));
    });
    box.appendChild(rbox);
  }
  var kinds = [['', '標題'], ['author:', '作者'], ['recommend:', '推文數 ≥']];
  // 設定 → 搜尋: open on 推文數 with the usual number filled in
  var pv = (this.app.pref && this.app.pref.values) || {};
  var pushN = parseInt(pv.pushFilterDefault, 10);
  if (isNaN(pushN) || pushN === 0) pushN = 10;  // negative: 噓文 (recommend:-10)
  var byPush = JJMobile.store(JJMobile.SEARCH_PUSH_KEY) !== false;
  var kind = byPush ? 'recommend:' : '';
  var chips = el('div', 'jjm-chips');
  var input = el('input');
  input.type = 'search';
  input.placeholder = '搜尋標題';
  input.setAttribute('enterkeyhint', 'search');
  kinds.forEach(function(k) {
    var c = JJMobile.button('jjm-chip' + (k[0] === kind ? ' jjm-on' : ''), k[1], function() {
      kind = k[0];
      Array.prototype.forEach.call(chips.children, function(x) { x.classList.remove('jjm-on'); });
      c.classList.add('jjm-on');
      input.placeholder = kind === 'author:' ? '作者帳號' : kind === 'recommend:' ? '例如 50' : '搜尋標題';
      input.type = kind === 'recommend:' ? 'number' : 'search';
      input.value = kind === 'recommend:' ? String(pushN) : '';
      input.focus();
    });
    chips.appendChild(c);
  });
  box.appendChild(chips);
  if (kind === 'recommend:') {
    input.type = 'number';
    input.placeholder = '例如 50';
    input.value = String(pushN);
  }
  box.appendChild(input);
  // 不要的字: titles with any of them left out (also with no other condition)
  var notInput = el('input', 'jjm-exclude-input');
  notInput.type = 'search';
  notInput.placeholder = '不要的字（例如 iPhone 蘋果，空白隔開）';
  notInput.setAttribute('enterkeyhint', 'search');
  notInput.value = (screen.exclude || []).join(' ');
  box.appendChild(notInput);
  var boardsInput = el('input', 'jjm-boards-input');
  boardsInput.type = 'search';
  boardsInput.placeholder = '也搜這些板（例如 Tech_Job Salary，空白隔開）';
  boardsInput.setAttribute('autocapitalize', 'off');
  boardsInput.setAttribute('enterkeyhint', 'search');
  box.appendChild(boardsInput);
  // already a search here: the new condition added to it (off: a new search)
  var stack = null;
  if (screen.query && !/^thread:/.test(screen.query)) {
    var sl = el('label', 'jjm-check');
    stack = el('input');
    stack.type = 'checkbox';
    stack.checked = true;
    sl.appendChild(stack);
    sl.appendChild(document.createTextNode(' 在目前的結果裡再加條件（' + JJMobile.queryLabel(screen.query) + '）'));
    box.appendChild(sl);
  }
  var withCond = function(cond) { return stack && stack.checked ? JJMobile.addCondition(screen.query, cond) : cond; };
  // one tap: the usual 推文數 searches (爆 = 100 推, 噓爆 = 噓比推多 100)
  var quick = el('div', 'jjm-chips jjm-quick');
  JJMobile.QUICK_PUSH.forEach(function(qk) {
    var b = JJMobile.button('jjm-chip', qk[2] ? '' : qk[1], function() {
      self.closeSheet();
      self.openSearch(screen.board, withCond('recommend:' + qk[0]), JJMobile.splitWords(notInput.value));
    });
    if (qk[2]) {
      b.appendChild(el('span', qk[3], qk[2]));
      b.setAttribute('aria-label', qk[1]);
    }
    quick.appendChild(b);
  });
  box.appendChild(quick);
  box.appendChild(el('button', 'jjm-btn jjm-btn-main', '搜尋'));
  box.addEventListener('submit', function(e) {
    e.preventDefault();
    var q = input.value.trim();
    var not = JJMobile.splitWords(notInput.value);
    if (!q && !not.length) return;
    self.closeSheet();
    var query = q ? withCond(kind + q) : (stack && stack.checked ? screen.query : '');
    var boards = JJMobile.boardList(screen.board, boardsInput.value);
    if (boards.length > 1) self.open({ type: 'multi', boards: boards, query: query, exclude: not });
    else self.openSearch(screen.board, query, not);
  });
  this.showSheet('在 ' + screen.board + ' 搜尋', box);
  setTimeout(function() { input.focus(); }, 50);
};

// ---- loading articles (with the cache that makes the next one instant) -----------

// onPartial(article so far, page, pages): while www.ptt.cc is down and the
// article is read on the BBS page by page -- also when a read ahead of it
// is already under way. bg: reading ahead (gives way to the others).
JJMobile.prototype.getArticle = function(url, onPartial, bg) {
  var c = this.articles[url];
  var self = this;
  // opened while its read ahead is still waiting its turn on the BBS
  // (behind others, a long article): read now instead -- what is being
  // read ahead gives way at its next page. One already coming in page by
  // page is ridden on.
  if (c && onPartial && c.bg && !c.done && !c.last) c = null;
  if (c && Date.now() - c.at < JJMobile.CACHE_MS) {
    if (!onPartial) return c.promise;
    c.listener = onPartial;
    if (c.last) onPartial.apply(null, c.last);
    // a read ahead that gave way to something else: read it now
    return c.promise.catch(function(err) {
      if (!(err && err.yielded)) throw err;
      return self.getArticle(url, onPartial);
    });
  }
  var entry = { at: Date.now(), listener: onPartial || null, last: null, bg: !!bg, done: false };
  var p = this.app.reader.fetchArticle(url, {
    bg: !!bg,
    onPartial: function(a, i, n) {
      entry.last = [a, i, n];
      if (entry.listener) entry.listener(a, i, n);
    }
  });
  entry.promise = p;
  p.then(function() { entry.at = Date.now(); entry.done = true; }, function() {});  // how old its pushes are
  this.articles[url] = entry;
  p.catch(function() { if (self.articles[url] === entry) delete self.articles[url]; });
  var keys = Object.keys(this.articles);
  if (keys.length > 80) delete this.articles[keys[0]];
  return p;
};

// How many articles to load ahead (設定 → 閱讀模式預先讀取上下幾篇).
JJMobile.prototype.aheadCount = function() {
  var pref = this.app.pref;
  var n = parseInt(pref && pref.values ? pref.values.readerPrefetchCount : 3, 10);
  return isNaN(n) ? 3 : Math.max(0, Math.min(20, n));
};

// Loads the next few articles of a list, two at a time; their pictures too
// when 預先讀取時連圖片一起下載 is on. 置底 are skipped: a board's list
// starts with them, and reading them first kept the newest articles
// waiting (on the BBS, one at a time, several seconds each).
JJMobile.prototype.prefetchList = function(screen, from) {
  var self = this;
  // www.ptt.cc down: each is read on the BBS, one at a time, and gives way
  // as soon as the user opens something else. Still logging
  // in (the app just opened): queued now, read once it is in (termDoc waits)
  // A list read on the BBS (jjterm: links) is read there too, though the
  // web site's articles were never marked down (they were not even tried):
  // nothing was read ahead from such a list
  var down = PttReader.webRecentlyDown('article') ||
    screen.entries.some(function(e) { return JJPtt.isTermUrl(e.url); });
  var ptt = this.app.reader && this.app.reader.termSource();
  if (down && !(ptt && (ptt.user || ptt.loggingIn))) return;
  var n = down ? this.aheadCount() : this.aheadCount() * 2;
  var todo = screen.entries.slice(from).filter(function(e) {
    return e.url && !e.pinned;
  }).slice(0, n);
  var token = this.prefetchToken = {};
  var next = function() {
    if (self.prefetchToken !== token) return;  // another list or article since
    var e = todo.shift();
    if (!e) return;
    self.getArticle(e.url, null, true).then(function(a) {
      self.app.reader.preloadMedia(a);
    }, function() {}).then(next);
  };
  next();
  if (!down) next();
};

// ---- 精華區 -------------------------------------------------------------------------

// The board's 精華區 (digest), read from www.ptt.cc's /man/ pages: folders
// (◆, an index.html) and articles (◇), opened like any other article.
// A row of it: { title (without ◆ / ◇ / →), url, dir }; no link: an empty
// slot (title only, greyed).
JJMobile.manEntry = function(href, text) {
  var title = String(text || '').replace(/^\s*[◆◇→]?\s*/, '').replace(/\s+$/, '');
  href = href || '';
  return { title: title, url: href ? JJMobile.webUrl(href) : '', dir: /\/index\.html$/.test(href) || /^jjterm:man\//.test(href) };
};
JJMobile.parseMan = function(doc) {
  var out = [];
  var nodes = doc.querySelectorAll('.m-ent');
  for (var i = 0; i < nodes.length; ++i) {
    var a = nodes[i].querySelector('.title a');
    var t = a || nodes[i].querySelector('.title') || nodes[i];
    out.push(JJMobile.manEntry(a ? a.getAttribute('href') : '', t.textContent));
  }
  return out;
};
JJMobile.isManUrl = function(url) { return /^(?:https?:\/\/www\.ptt\.cc\/man\/|jjterm:man)/.test(url || ''); };
// The 精華區 page of a board ('' the top), as www.ptt.cc gives it.
JJMobile.manUrl = function(board, path) {
  return path || JJMobile.WEB + '/man/' + encodeURIComponent(board) + '/index.html';
};

JJMobile.prototype.renderMan = function(screen) {
  var self = this;
  var el = JJMobile.el;
  var v = screen.view;
  screen.title = screen.board + ' · 精華區' + (screen.dirTitle ? ' · ' + screen.dirTitle : '');
  this.titleEl.textContent = screen.title;
  this.fitBar();
  v.innerHTML = '';
  var wait = this.loading(v);
  var manUrl = screen.bbsMan ? JJPtt.manUrl(screen.board, []) : JJMobile.manUrl(screen.board, screen.path);
  this.listDoc(manUrl, screen.fresh).then(function(doc) {
    screen.fresh = false;
    wait.remove();
    var items = JJMobile.parseMan(doc);
    self.loaded(screen, doc.jjFromTerm ? 'BBS' : '網頁');
    if (doc.jjFromTerm && !JJPtt.isTermUrl(manUrl)) v.appendChild(el('div', 'jjm-hint jjm-term-note', 'PTT 網頁版現在故障，改用 BBS 連線讀取'));
    var list = el('div', 'jjm-list jjm-articles jjm-man');
    v.appendChild(list);
    if (!items.length) { v.appendChild(el('div', 'jjm-more', '這裡是空的')); return; }
    items.forEach(function(it) {
      var row = el('button', 'jjm-row jjm-article jjm-man-row' + (it.dir ? ' jjm-man-dir' : ''));
      row.type = 'button';
      if (!it.url) row.classList.add('jjm-deleted');
      row.appendChild(el('div', 'jjm-article-title', (it.dir ? '◆ ' : '') + (it.title || '（空的）')));
      if (it.url && self.readUrls && self.readUrls[it.url]) row.classList.add('jjm-read');
      JJMobile.tap(row, function() {
        if (!it.url) return;
        if (it.dir) self.open({ type: 'man', board: screen.board, path: it.url, dirTitle: it.title });
        else {
          row.classList.add('jjm-read');
          self.open({ type: 'article', url: it.url, title: screen.board + ' · 精華區' });
        }
      });
      list.appendChild(row);
    });
  }).catch(function(err) {
    wait.remove();
    // not on www.ptt.cc: the BBS has it (logged in)
    if (err && err.message === i18n('reader_err_notOnWeb') && !screen.path && !screen.bbsMan && self.ptt && self.ptt.user) {
      screen.bbsMan = true;
      self.renderMan(screen);
      return;
    }
    self.loaded(screen, '失敗');
    var e = new Error(err && err.message === i18n('reader_err_notOnWeb') ?
      '這個看板在 PTT 網頁版沒有精華區' + (self.ptt && self.ptt.user ? '' : '，登入 PTT 帳號後可以改用 BBS 連線看') : '精華區暫時讀不到' + (err && err.message ? '（' + err.message + '）' : ''));
    self.failed(v, e, function() { screen.fresh = true; self.renderMan(screen); });
  });
};

// ---- search: several conditions, each a chip; recent searches -------------------------

// A query of several conditions as www.ptt.cc takes them ("手機 author:abc
// recommend:10") -> [{ q, label }]. The title words are one condition: www.ptt.cc
// looks for them as they are, together (「盤後 閒聊」 finds no 「盤後閒聊」).
JJMobile.queryParts = function(q) {
  q = String(q || '').trim();
  if (!q) return [];
  if (/^thread:/.test(q)) return [{ q: q, label: '同標題' }];
  var words = [], out = [];
  q.split(/\s+/).forEach(function(t) {
    if (/^author:/.test(t)) out.push({ q: t, label: '作者 ' + t.slice(7) });
    else if (/^recommend:/.test(t)) out.push({ q: t, label: JJMobile.pushQueryLabel(t.slice(10)) });
    else words.push(t);
  });
  if (words.length) out.unshift({ q: words.join(' '), label: words.join(' ') });
  return out;
};
JJMobile.queryLabel = function(q) {
  return JJMobile.queryParts(q).map(function(p) { return p.label; }).join(' · ');
};
// One more condition; a second title / 作者 / 推文數 takes the place of the first.
JJMobile.addCondition = function(q, cond) {
  cond = String(cond || '').trim();
  if (!cond) return String(q || '').trim();
  var parts = JJMobile.queryParts(q).filter(function(p) { return !/^thread:/.test(p.q); });
  var kind = /^(author|recommend):/.exec(cond);
  parts = parts.filter(function(p) {
    return kind ? p.q.indexOf(kind[0]) !== 0 : /^(author|recommend):/.test(p.q);
  });
  var out = parts.map(function(p) { return p.q; });
  if (cond && out.indexOf(cond) < 0) out.push(cond);
  return out.join(' ');
};
JJMobile.searchLabel = function(s) {
  var t = JJMobile.queryLabel(s.query);
  if (s.exclude && s.exclude.length) t += (t ? ' · ' : '') + '不要 ' + s.exclude.join(' ');
  return t;
};

// Under a searched list's title: each condition with ✕ (the search without
// it), and 「＋ 加條件」.
JJMobile.prototype.conditionChips = function(screen) {
  var self = this;
  var el = JJMobile.el;
  var row = el('div', 'jjm-chips jjm-conds');
  var again = function(query, exclude) {
    self.replace({ type: 'board', board: screen.board, query: query, exclude: exclude });
  };
  var parts = JJMobile.queryParts(screen.query);
  var ex = screen.exclude || [];
  parts.forEach(function(p) {
    row.appendChild(JJMobile.button('jjm-chip jjm-on', p.label + ' ✕', function() {
      again(parts.filter(function(o) { return o !== p; }).map(function(o) { return o.q; }).join(' '), ex);
    }));
  });
  ex.forEach(function(w) {
    row.appendChild(JJMobile.button('jjm-chip jjm-on', '不要 ' + w + ' ✕', function() {
      again(screen.query || '', ex.filter(function(o) { return o !== w; }));
    }));
  });
  row.appendChild(JJMobile.button('jjm-chip', '＋ 加條件', function() { self.searchSheet(screen); }));
  return row;
};

JJMobile.SEARCH_HISTORY_KEY = 'jjptt.m.searches';
JJMobile.SEARCH_HISTORY_MAX = 20;
// The list with `s` first (the same search once only).
JJMobile.rememberSearch = function(list, s) {
  var key = function(x) { return [String(x.board).toLowerCase(), x.query || '', (x.exclude || []).join(' ')].join('\n'); };
  var k = key(s);
  return [s].concat((list || []).filter(function(x) { return key(x) !== k; })).slice(0, JJMobile.SEARCH_HISTORY_MAX);
};
JJMobile.prototype.recentSearches = function(board) {
  var b = String(board || '').toLowerCase();
  return (JJMobile.store(JJMobile.SEARCH_HISTORY_KEY) || []).filter(function(x) {
    return String(x.board).toLowerCase() === b;
  }).slice(0, 6);
};
JJMobile.prototype.openSearch = function(board, query, exclude) {
  var s = { board: board, query: query || '', exclude: exclude || [] };
  if (s.query || s.exclude.length) {
    JJMobile.store(JJMobile.SEARCH_HISTORY_KEY, JJMobile.rememberSearch(JJMobile.store(JJMobile.SEARCH_HISTORY_KEY), s));
  }
  this.open({ type: 'board', board: board, query: s.query, exclude: s.exclude });
};

// ---- 多板搜尋: the same search on several boards, a section each --------------------

// This board first, then the others typed (board names only, each once).
JJMobile.boardList = function(first, more) {
  var out = [], seen = {};
  [first].concat(JJMobile.splitWords(more)).forEach(function(b) {
    b = String(b || '').trim();
    if (!/^[A-Za-z0-9][\w\-]{0,15}$/.test(b) || seen[b.toLowerCase()]) return;
    seen[b.toLowerCase()] = true;
    out.push(b);
  });
  return out.slice(0, 8);
};

JJMobile.prototype.renderMulti = function(screen) {
  var self = this;
  var el = JJMobile.el;
  var v = screen.view;
  var ex = screen.exclude || [];
  var q = screen.query || '';
  screen.title = screen.boards.join('、') + (q ? ' · ' + JJMobile.queryLabel(q) : '') + (ex.length ? ' · 不要 ' + ex.join(' ') : '');
  this.titleEl.textContent = screen.title;
  this.fitBar();
  v.innerHTML = '';
  var done = 0;
  screen.boards.forEach(function(b) {
    var sec = el('div', 'jjm-multi-sec');
    sec.appendChild(el('div', 'jjm-section', b));
    var list = el('div', 'jjm-list jjm-articles');
    sec.appendChild(list);
    v.appendChild(sec);
    var wait = self.loading(sec);
    // each board's results as a list of their own (上一篇 / 下一篇 within it)
    var part = { type: 'board', board: b, query: q, exclude: ex, entries: [], view: v };
    var url = JJMobile.WEB + '/bbs/' + encodeURIComponent(b) + (q ? '/search?q=' + encodeURIComponent(q) : '/index.html');
    var end = function(how) { if (++done === screen.boards.length) self.loaded(screen, how); };
    self.listDoc(url, screen.fresh).then(function(doc) {
      wait.remove();
      var page = JJMobile.parseIndex(doc, !q);
      var left = page.entries.filter(function(e) { return !JJMobile.excluded(e.title, ex); });
      if (!left.length) list.appendChild(el('div', 'jjm-more', '沒有符合的文章'));
      left.forEach(function(e) {
        part.entries.push(e);
        list.appendChild(self.entryRow(part, e));
      });
      if (page.older) sec.appendChild(JJMobile.button('jjm-more', '在 ' + b + ' 看更多結果', function() { self.openSearch(b, q, ex); }));
      end(doc.jjFromTerm ? 'BBS' : '網頁');
    }).catch(function(err) {
      wait.remove();
      list.appendChild(el('div', 'jjm-more', b + ' 讀不到' + (err && err.message ? '（' + err.message + '）' : '')));
      end('失敗');
    });
  });
  screen.fresh = false;
};
