// JJptt on phones: live pushes. While an article is open, its newest lines
// are read on the BBS every few seconds (JJPtt.tailArticle) and the new
// pushes are added under the others, without drawing the article again.
// www.ptt.cc is slower than the BBS and, on a night like the 2026-11-28
// election, lags by minutes or blocks (429): pushes, also one's own, were
// not seen at all. The article itself still comes from www.ptt.cc (long
// articles and thousands of pushes come faster there); the BBS only adds
// what came after. Part of JJMobile (js/mobile.js).

JJMobile.LIVE_WAITS = [3000, 3000, 4000, 6000, 8000, 12000, 15000];  // nothing new: slower
JJMobile.LIVE_AWAY_MS = 12000;   // read further up, not at the bottom
JJMobile.LIVE_IDLE_MS = 5000;    // not on show (another screen, the app away): looked at again
JJMobile.LIVE_DRAW_MS = 800;     // new pushes added at most this often (a flood: in batches)
JJMobile.LIVE_FADE_MAX = 20;     // more at once: no fade-in
JJMobile.LIVE_FAIL_MAX_MS = 30000;
// 真.事實查核 over thousands of pushes takes a while (罐頭 compares them all:
// 0.75-1.6 s for 4,000 on the emulator, the screen stuck meanwhile): on a
// big article it is not done again while pushes stream in -- the new rows
// come without FACT tags until the article is drawn again (重新整理).
JJMobile.LIVE_FACT_BIG = 1000;

// Live pushes for this article screen: logged in (the BBS is the user's
// own connection), a www.ptt.cc article, 設定 → 閱讀 → 即時推文 on.
JJMobile.prototype.liveOn = function(screen) {
  var pv = this.app.pref && this.app.pref.values;
  if (pv && pv.liveTail === false) return false;
  var ptt = this.ptt;
  if (!ptt || !ptt.user || !ptt.tailArticle) return false;
  return !!screen && !!screen.url && !JJPtt.isTermUrl(screen.url) && !JJMobile.isManUrl(screen.url) &&
    !!JJPtt.aidFromUrl(screen.url);
};

JJMobile.prototype.liveStart = function(screen) {
  if (screen.live || !this.liveOn(screen)) return;
  screen.live = { line: null, article: screen.article, quiet: 0, fails: 0, gaps: [],
                  timer: null, busy: null, unseen: 0, drawnAt: 0, drawTimer: null, todo: [] };
  this.liveLater(screen, JJMobile.LIVE_WAITS[0]);
  var self = this, st = screen.live;
  st.clock = setInterval(function() { if (screen.live === st) self.liveBadge(screen); }, 2000);
};

JJMobile.prototype.liveStop = function(screen) {
  var st = screen.live;
  if (!st) return;
  clearTimeout(st.timer);
  clearTimeout(st.drawTimer);
  clearInterval(st.clock);
  screen.live = null;
  this.liveChip(screen, 0);
  this.liveBadge(screen);
};

JJMobile.prototype.liveLater = function(screen, ms) {
  var self = this, st = screen.live;
  if (!st) return;
  clearTimeout(st.timer);
  st.timer = setTimeout(function() { self.liveTick(screen); }, ms);
};

JJMobile.prototype.liveShowing = function(screen) {
  return this.stack[this.stack.length - 1] === screen && !document.hidden;
};

JJMobile.liveNearBottom = function(v) {
  return v.scrollHeight - v.scrollTop - v.clientHeight < 600;
};

// The wait before the next look: soon while pushes come, slower when none
// do or the reader is further up, longer each time the BBS fails.
JJMobile.prototype.liveWait = function(screen) {
  var st = screen.live;
  if (st.fails) return Math.min(JJMobile.LIVE_FAIL_MAX_MS, 3000 * Math.pow(2, st.fails - 1));
  var w = JJMobile.LIVE_WAITS[Math.min(st.quiet, JJMobile.LIVE_WAITS.length - 1)];
  if (!JJMobile.liveNearBottom(screen.view)) w = Math.max(w, JJMobile.LIVE_AWAY_MS);
  return w;
};

// One look. mine: a push just sent; resolves true once it is on the article.
JJMobile.prototype.liveTick = function(screen, mine) {
  var self = this, st = screen.live;
  if (!st) return Promise.resolve(false);
  if (this.stack.indexOf(screen) < 0 || !this.liveOn(screen)) {
    this.liveStop(screen);
    return Promise.resolve(false);
  }
  if (st.busy) {  // a look under way: one more after it for the push
    return st.busy.then(function() { return mine ? self.liveTick(screen, mine) : false; });
  }
  if (!mine && !this.liveShowing(screen)) {
    this.liveLater(screen, JJMobile.LIVE_IDLE_MS);
    return Promise.resolve(false);
  }
  clearTimeout(st.timer);
  var article = screen.article;
  if (!article) { this.liveLater(screen, JJMobile.LIVE_IDLE_MS); return Promise.resolve(false); }
  if (st.article !== article) { st.article = article; st.line = null; }  // read again whole
  var since = st.line;
  var enough = since ? null : function(lines, first) {
    return JJMobile.liveAnchor(lines, first, article.pushes || []) !== null;
  };
  st.busy = this.ptt.tailArticle(screen.url, since, enough).then(function(r) {
    if (screen.live !== st || st.article !== article) return false;
    st.fails = 0;
    st.okAt = Date.now();
    var start = JJMobile.liveFrom(r, since, article.pushes || []);
    var fresh = start === null ? null : JJMobile.livePushes(r.lines, start, r.total);
    var gap = null;
    if (fresh === null) {
      // not lined up with what www.ptt.cc gave (it lags hundreds behind on
      // a busy night, and gives only the first ~1,488 pushes of a long
      // one), or more than a dozen pages came at once: on from the newest
      // lines read, the ones in between left out with a way to fill them
      // in (reading the whole article on the BBS took 100 s on 9,600)
      fresh = JJMobile.livePushes(r.lines, r.first - 1, r.total);
      if (fresh === null) { st.line = null; return false; }
      gap = { at: article.pushes.length, n: since ? JJMobile.liveSkipped(r.lines, since, r.first) : null };
    }
    st.line = r.total;
    st.quiet = fresh.length ? 0 : st.quiet + 1;
    self.liveBadge(screen);
    if (gap && fresh.length) st.gaps.push(gap);
    if (fresh.length) self.liveAdd(screen, article, fresh);
    return mine ? JJMobile.hasPush(article, mine) : false;
  }, function(err) {
    st.fails++;
    self.liveBadge(screen);
    console.log('JJptt 即時推文', err && err.message);
    if (st.fails < JJMobile.LIVE_PROBE_FAILS || !self.ptt.recover) return false;
    return self.ptt.recover().then(function() { return false; }, function() { return false; });
  }).then(function(found) {
    st.busy = null;
    if (screen.live === st) self.liveLater(screen, self.liveWait(screen));
    return found;
  });
  return st.busy;
};

// Where the new pushes start: after line `since` (the last look's end)
// while that is still the last push known; the author editing the text
// above the pushes moves every line under it (lines more: the last pushes
// came round again as new, shown twice), so then where the known pushes
// end now (liveAnchor; null: not among the lines read).
JJMobile.liveFrom = function(r, since, pushes) {
  if (!since || r.total < since) return JJMobile.liveAnchor(r.lines, r.first, pushes);
  var last = pushes[pushes.length - 1], at = r.lines[since];
  if (!last || at === undefined || !JJPtt.PUSH_LINE.test(at) || JJMobile.samePushLine(at, last, true)) return since;
  return JJMobile.liveAnchor(r.lines, r.first, pushes);
};

// A push line of the BBS screen is this push (from www.ptt.cc): 推 / 噓 / →,
// account, time; and the text, unless loose (characters outside Big5 show
// as something else on the BBS).
JJMobile.samePushLine = function(line, p, loose) {
  var m = JJPtt.PUSH_LINE.exec(line || '');
  if (!m || !p) return false;
  var squash = function(s) { return String(s || '').replace(/\s+/g, ''); };
  return m[1] === p.tag && m[2].toLowerCase() === String(p.id).toLowerCase() &&
    squash(m[5]) === squash(p.time) && (loose || squash(m[3]) === squash(p.content));
};

// Where the pushes www.ptt.cc gave end on the BBS: the line number of its
// last push (checked with the two before it, where on screen), or with no
// pushes yet, of the 文章網址 / 發信站 line. null: not among these lines.
JJMobile.liveAnchor = function(lines, first, pushes) {
  var nums = Object.keys(lines).map(Number).sort(function(a, b) { return a - b; });
  var i;
  if (!pushes.length) {
    for (i = nums.length - 1; i >= 0; --i) if (/※\s*(文章網址|發信站)/.test(lines[nums[i]])) return nums[i];
    return null;
  }
  var find = function(loose) {
    for (var a = nums.length - 1; a >= 0; --a) {
      if (!JJMobile.samePushLine(lines[nums[a]], pushes[pushes.length - 1], loose)) continue;
      var ok = true, k = pushes.length - 2;
      for (var j = a - 1; ok && j >= 0 && k >= Math.max(0, pushes.length - 3); --j) {
        if (!JJPtt.PUSH_LINE.test(lines[nums[j]] || '')) continue;
        ok = JJMobile.samePushLine(lines[nums[j]], pushes[k--], loose);
      }
      if (ok) return nums[a];
    }
    return null;
  };
  var at = find(false);
  return at !== null ? at : find(true);
};

// The pushes on lines start+1 .. total; null when a line is missing.
JJMobile.livePushes = function(lines, start, total) {
  var out = [];
  for (var n = start + 1; n <= total; ++n) {
    if (lines[n] === undefined) return null;
    var m = JJPtt.PUSH_LINE.exec(lines[n]);
    if (m) out.push({ tag: m[1], id: m[2], content: m[3].trim(), ip: m[4] || '', time: m[5], line: n });
  }
  return out;
};

// New pushes into the article (its pushes and its page, as www.ptt.cc
// marks them, so the next full drawing has them too), then on screen.
JJMobile.prototype.liveAdd = function(screen, article, fresh) {
  var st = screen.live;
  var from = article.pushes.length;
  JJMobile.appendPushes(article, fresh);
  st.todo.push(from);
  this.liveDraw(screen);
};

// Pushes read on the BBS added to an article: to its pushes, and to its page
// as www.ptt.cc marks them (so drawing it again has them). Also the
// extension's reading mode after a push (PttReader.pushesFromBbs).
JJMobile.appendPushes = function(article, fresh) {
  var body = article.body;
  var doc = (body && body.ownerDocument) || document;
  fresh.forEach(function(p) {
    if (body) {
      var d = doc.createElement('div');
      d.className = 'push';
      d.setAttribute('data-push-index', article.pushes.length);
      [['push-tag', p.tag + ' '], ['push-userid', p.id], ['push-content', ': ' + p.content],
       ['push-ipdatetime', ' ' + (p.ip ? p.ip + ' ' : '') + p.time + '\n']].forEach(function(x) {
        var sp = doc.createElement('span');
        sp.className = x[0];
        sp.textContent = x[1];
        d.appendChild(sp);
      });
      body.appendChild(d);
    }
    // the same block of pushes as the one before it (assignBlocks over the
    // whole article each time took 20-100 ms on thousands)
    var prev = article.pushes[article.pushes.length - 1];
    article.pushes.push({ tag: p.tag, id: p.id, content: p.content, ip: p.ip, time: p.time, live: true,
                          block: prev && prev.block ? prev.block : 1 });
  });
};

// On screen: the new rows under the others (no drawing again: the place,
// opened runs and what is being typed stay); a flood is added in batches.
JJMobile.prototype.liveDraw = function(screen) {
  var self = this, st = screen.live;
  if (!st || !st.todo.length) return;
  var wait = st.drawnAt + JJMobile.LIVE_DRAW_MS - Date.now();
  if (wait > 0 || this.stack[this.stack.length - 1] !== screen) {
    clearTimeout(st.drawTimer);
    st.drawTimer = setTimeout(function() { self.liveDraw(screen); }, Math.max(wait, 300));
    return;
  }
  st.drawnAt = Date.now();
  var from = Math.min.apply(null, st.todo);
  st.todo = [];
  var article = screen.article, v = screen.view;
  var list = v.querySelector('.jjm-pushes');
  var atBottom = JJMobile.liveNearBottom(v);
  var mine = screen.pendingPush;
  if (mine && JJMobile.hasPush(article, mine)) screen.pendingPush = null;
  else mine = null;
  if (!list || !v.querySelector('.jjm-section')) {
    // the first pushes of the article: drawn whole once
    var top = v.scrollTop;
    this.redrawArticle(screen, article);
    v.scrollTop = top;
  } else {
    var rows = this.pushInfo(article, this.liveFact(screen, article), from);
    var pending = list.querySelector('.jjm-push-mine');
    var frag = document.createDocumentFragment();
    var few = rows.length - from <= JJMobile.LIVE_FADE_MAX;  // a flood: no fade (it is all style work)
    for (var i = from; i < rows.length; ++i) {
      if (!rows[i]) continue;  // blacklisted, hidden
      if (few) rows[i].classList.add('jjm-push-live');
      frag.appendChild(rows[i]);
    }
    list.insertBefore(frag, pending || null);
    if (pending && !screen.pendingPush) pending.remove();
    var title = v.querySelector('.jjm-section');
    if (title) title.textContent = JJMobile.pushTally(article.pushes);
  }
  this.liveGapRows(screen);
  this.liveBadge(screen);
  if (mine) this.markMine(screen, mine);
  if (atBottom || mine) {
    v.scrollTop = v.scrollHeight;  // (the push box is at the bottom)
    st.unseen = 0;
  } else {
    st.unseen += article.pushes.length - from;
  }
  this.liveChip(screen, st.unseen);
};

// 「↓ 新推文 N 則」 while reading further up; tap: to the bottom.
JJMobile.prototype.liveChip = function(screen, n) {
  var v = screen.view;
  if (!v) return;
  var chip = v.querySelector('.jjm-live-chip');
  if (!n) { if (chip) chip.remove(); return; }
  if (!chip) {
    var st = screen.live;
    chip = JJMobile.button('jjm-live-chip', '', function() {
      var box = v.querySelector('.jjm-compose');
      if (box) box.scrollIntoView({ block: 'end', behavior: 'smooth' });
      if (st) st.unseen = 0;
      chip.remove();
    });
    v.appendChild(chip);
    if (!v.jjLiveScroll) {  // reaching the bottom by hand also clears it
      v.jjLiveScroll = true;
      v.addEventListener('scroll', function() {
        var c = v.querySelector('.jjm-live-chip');
        if (c && JJMobile.liveNearBottom(v)) {
          if (screen.live) screen.live.unseen = 0;
          c.remove();
        }
      }, { passive: true });
    }
  }
  chip.textContent = '↓ 新推文 ' + n + ' 則';
};

// Pushes left out between lines `since` and `first` (more came than
// TAIL_PAGES pages): the push lines are not read, so the lines (one push
// each, now and then an 編輯 line).
JJMobile.liveSkipped = function(lines, since, first) {
  return Math.max(0, first - since - 1);
};

// 「中間略過 N 則推文・點這裡補上」 where live pushes jumped ahead: a row in
// the pushes, before the first push read after the jump.
JJMobile.prototype.liveGapRows = function(screen) {
  var self = this, st = screen.live, v = screen.view;
  var list = v && v.querySelector && v.querySelector('.jjm-pushes');
  if (!st || !list) return;
  st.gaps.forEach(function(g) {
    if (g.row && g.row.parentNode === list) return;
    if (g.row) { list.insertBefore(g.row, self.liveRowAt(list, list.querySelectorAll('.jjm-push'), g.at)); return; }  // drawn again
    var label = '中間略過' + (g.n ? ' ' + g.n + ' 則' : '一段') + '推文・點這裡補上';
    g.row = JJMobile.button('jjm-live-gap', label, function() {
      if (g.filling) return;
      g.filling = true;
      g.row.textContent = '補上中…（推文很多時要一兩分鐘，即時推文照常）';
      self.liveFill(screen).then(null, function() {
        g.filling = false;
        g.row.textContent = '補不上，等一下再點一次';
      });
    });
    // before the first push after the jump: the (count of) rows drawn for
    // the pushes before it, folded runs being one row
    var rows = list.querySelectorAll('.jjm-push:not(.jjm-push-mine)');
    var before = g.at === 0 ? list.firstChild : self.liveRowAt(list, rows, g.at);
    list.insertBefore(g.row, before || null);
  });
};

// The row of push i (its data-i, as pushInfo marks them), or the first after it.
JJMobile.prototype.liveRowAt = function(list, rows, i) {
  for (var k = 0; k < rows.length; ++k) {
    var n = Number(rows[k].getAttribute('data-i'));
    if (isNaN(n) || n < i) continue;
    var r = rows[k];
    while (r.parentNode && r.parentNode !== list) r = r.parentNode;  // in a folded run
    return r.parentNode === list ? r : null;
  }
  return null;
};

// The left-out pushes filled in: the article read whole on the BBS (www.ptt.cc
// lags, or stops at ~1,488 pushes), drawn again; live pushes line up with it.
JJMobile.prototype.liveFill = function(screen) {
  var self = this;
  var reader = this.app.reader;
  var got = reader.termDoc ? reader.termDoc(screen.url, null, {}).then(function(doc) {
    return reader.articleFromDoc(doc, screen.url);
  }) : reader.fetchArticle(screen.url + (screen.url.indexOf('?') < 0 ? '?' : '&') + '_=' + Date.now());
  return got.then(function(article) {
    article.url = screen.url;
    self.articles[screen.url] = { promise: Promise.resolve(article), at: Date.now(), done: true };
    if (self.stack.indexOf(screen) < 0) return;
    var v = screen.view, top = v.scrollTop, atBottom = JJMobile.liveNearBottom(v);
    if (screen.live) { screen.live.gaps = []; screen.live.line = null; }
    screen.article = article;
    self.redrawArticle(screen, article);
    if (atBottom) v.scrollTop = v.scrollHeight;
    else v.scrollTop = top;
  });
};

// ---- the board's list: 推文數 from the BBS -----------------------------------------

// The newest screen of the board read on the BBS once the list from
// www.ptt.cc is drawn: its 推文數 put on the rows (www.ptt.cc's lag
// minutes behind on a big night), and articles it does not list yet put
// in above the others (opened on the BBS, like a list read there).
JJMobile.prototype.liveList = function(screen) {
  var self = this, ptt = this.ptt;
  var pv = this.app.pref && this.app.pref.values;
  if ((pv && pv.liveTail === false) || !ptt || !ptt.user || !ptt.newestRows || screen.query) return Promise.resolve();
  return ptt.newestRows(screen.board).then(function(rows) {
    if (self.stack.indexOf(screen) < 0 || screen.query) return;
    self.mergeList(screen, rows);
  }, function(err) {
    console.log('JJptt 列表推文數', err && err.message);
  });
};

// A BBS list row is this list entry: same author, the title the same (the
// BBS cuts long ones at the screen's edge). Punctuation is left out: the
// BBS (Big5) and www.ptt.cc do not give the same character for some of it
// (「—」 vs 「―」, 「｜」, 「‧」), and a row not matched was put on top of
// the list again as new -- the same article twice, the newest first.
JJMobile.sameListRow = function(row, e) {
  var squash = function(s) {
    return String(s || '').replace(/[^0-9A-Za-z\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af]+/g, '');
  };
  if (String(row.author).toLowerCase() !== String(e.author || '').toLowerCase()) return false;
  var a = squash(row.title), b = squash(e.title);
  if (!a) return false;
  if (a === b) return true;
  // cut at the screen's edge, perhaps in the middle of its last character
  return a.length >= 8 && (b.indexOf(a) === 0 || b.indexOf(a.slice(0, -1)) === 0);
};

JJMobile.prototype.mergeList = function(screen, rows) {
  var self = this;
  var entries = (screen.entries || []).filter(function(e) { return !e.pinned && !e.pending; });
  var used = [], newest = 0, changed = 0, added = [];
  rows.forEach(function(r) {
    if (r.deleted) return;
    var e = null;
    for (var i = 0; i < entries.length; ++i) {
      if (used.indexOf(entries[i]) < 0 && JJMobile.sameListRow(r, entries[i])) { e = entries[i]; break; }
    }
    if (!e) { r.unmatched = true; return; }
    used.push(e);
    newest = Math.max(newest, r.num);
    if ((e.nrec || '') !== (r.nrec || '')) {
      e.nrec = r.nrec;
      self.setNrec(e);
      changed++;
    }
  });
  // newer than anything www.ptt.cc listed: not there yet
  if (newest) {
    rows.forEach(function(r) {
      if (!r.unmatched || r.deleted || r.num <= newest) return;
      added.push({ title: r.title, author: r.author, date: r.date, nrec: r.nrec, bbs: true,
                   url: JJPtt.TERM + 'art/' + encodeURIComponent(screen.board) + '/' + r.num + JJPtt.wantHash(r) });
    });
  }
  this.putOnTop(screen, added.reverse());  // newest first, as the list
  return { changed: changed, added: added.length };
};

// The 推文數 badge of a row put right again.
JJMobile.prototype.setNrec = function(e) {
  if (!e.row) return;
  var meta = e.row.querySelector('.jjm-article-meta');
  if (!meta) return;
  var old = meta.querySelector('.jjm-nrec');
  var badge = this.nrecBadge(e.nrec);
  if (old) old.remove();
  if (badge) {
    badge.classList.add('jjm-nrec-live');
    meta.insertBefore(badge, meta.firstChild);
  }
};

// Entries (newest first) put above the list's others, under its 置底 rows;
// one just posted (剛送出) found among them is done waiting.
JJMobile.prototype.putOnTop = function(screen, list) {
  if (!list.length) return;
  var self = this;
  var mine = screen.pendingArticle;
  var firstNormal = 0;
  while (firstNormal < screen.entries.length && screen.entries[firstNormal].pinned) firstNormal++;
  var before = null;
  for (var n = screen.listNode.firstChild; n; n = n.nextSibling) {
    if (!n.classList.contains('jjm-pinned')) { before = n; break; }
  }
  list.forEach(function(e, i) {
    if (self.hiddenEntry(e) === 'hide' || self.excludeEntry(screen, e)) return;
    screen.entries.splice(firstNormal + i, 0, e);
    var row = self.entryRow(screen, e);
    row.classList.add('jjm-row-live');
    screen.listNode.insertBefore(row, before);
    if (mine && JJMobile.isMyArticle(e, mine)) {
      screen.pendingArticle = null;
      var p = screen.listNode.querySelector('.jjm-pending-article');
      if (p) p.remove();
    }
  });
};

// After 推文 N, how live pushes stand: 「● 即時」 while the BBS answers
// (「● 即時・N 秒前」 once the last look is a while ago: the phone was
// away, PTT slow), 「○ 即時推文重試中」 while it fails, nothing when off.
// on: true (looked just now), false (a look failed), null (the clock).
JJMobile.LIVE_STALE_MS = 10000;
JJMobile.LIVE_PROBE_FAILS = 2;  // failed looks in a row before the BBS line is checked (JJPtt.recover)
JJMobile.liveBadgeText = function(st, now) {
  if (!st) return '';
  if (st.fails) return '○ 即時推文重試中';
  if (!st.okAt) return '';
  var age = Math.round((now - st.okAt) / 1000);
  return age * 1000 < JJMobile.LIVE_STALE_MS ? '● 即時' : '● 即時・' + age + ' 秒前';
};
JJMobile.prototype.liveBadge = function(screen) {
  var title = screen.view && screen.view.querySelector && screen.view.querySelector('.jjm-section');
  if (!title) return;
  var text = JJMobile.liveBadgeText(screen.live, Date.now());
  var dot = title.querySelector('.jjm-live-dot');
  if (!text) { if (dot) dot.remove(); return; }
  if (!dot) { dot = JJMobile.el('span', 'jjm-live-dot', ''); title.appendChild(dot); }
  if (dot.textContent !== text) dot.textContent = text;
  dot.classList.toggle('jjm-live-off', text.charAt(0) !== '●' || text.length > 4);
};

// ---- the connection -----------------------------------------------------------------

// Logged in and on show: the BBS connection, when it dropped (the phone on
// another network, PTT busy), is made again by itself -- 2 s, 4 s, 8 s ...
// a minute apart (never kicking the account's other logins unless 設定
// says so, as a login by hand). A strip at the top says what is going on:
// 重新連線中…, or www.ptt.cc busy (429) with no BBS to stand in.
JJMobile.LINK_WAITS = [2, 4, 8, 15, 30, 60];
JJMobile.LINK_TICK_MS = 1000;
JJMobile.prototype.watchLink = function() {
  var self = this;
  if (this.linkTimer) return;
  var tries = 0, next = 0;
  var tick = function() {
    self.linkTimer = setTimeout(tick, JJMobile.LINK_TICK_MS);
    var ptt = self.ptt;
    if (!ptt || document.hidden) return;
    var busy = typeof PttReader !== 'undefined' ? PttReader.webBusyFor() : 0;
    if (!ptt.user) {  // the web site only
      tries = 0;
      self.setLink(busy > 1500 ? 'busy' : null, Math.ceil(busy / 1000));
      return;
    }
    if (ptt.connected() && ptt.state === 'in') {
      tries = 0;
      self.setLink(null);
      return;
    }
    if (ptt.loggingIn || ptt.state === 'connecting') { self.setLink('reconnect', tries); return; }
    if (Date.now() < next) { self.setLink('wait', Math.ceil((next - Date.now()) / 1000)); return; }
    next = Date.now() + JJMobile.LINK_WAITS[Math.min(tries, JJMobile.LINK_WAITS.length - 1)] * 1000;
    tries++;
    self.setLink('reconnect', tries);
    ptt.run(function() { return ptt.ensureIn(); }).then(function() {
      tries = 0;
      self.setLink(null);
    }, function(err) {
      console.log('JJptt 重新連線', err && err.message);
    });
  };
  tick();
};

JJMobile.prototype.setLink = function(kind, n) {
  var text = kind === 'reconnect' ? '和 PTT 的連線斷了，重新連線中…' :
             kind === 'wait' ? '和 PTT 的連線斷了，' + n + ' 秒後再連' :
             kind === 'busy' ? 'PTT 網頁版現在太多人，' + n + ' 秒後再試（登入後改走 BBS，比較快）' : '';
  if (this.linkText === text) return;
  this.linkText = text;
  if (!this.root) return;
  if (!this.linkEl) {
    this.linkEl = JJMobile.el('div', 'jjm-linkbar');
    this.linkEl.setAttribute('role', 'status');
    this.root.appendChild(this.linkEl);
  }
  this.linkEl.textContent = text;
  this.linkEl.style.display = text ? '' : 'none';
  this.linkEl.classList.toggle('jjm-linkbar-busy', kind === 'busy');
};

// The FACT tags for liveDraw: worked out again, but not on a big article
// (see LIVE_FACT_BIG): the last ones, if any.
JJMobile.prototype.liveFact = function(screen, article) {
  var st = screen.live;
  if (article.pushes.length > JJMobile.LIVE_FACT_BIG) return st.fact || { tags: [], report: [] };
  var fact = { tags: [], report: [] };
  if (this.app.factCheck) {
    try { fact = this.app.factCheck.analyze(article); } catch (e) { console.log('fact check', e); }
  }
  st.fact = fact;
  st.factAt = Date.now();
  return fact;
};
