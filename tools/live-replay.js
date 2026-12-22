#!/usr/bin/env node
// Replays a finished live thread (NBA 實況, Stock 盤中閒聊...) against the
// app's live-push timing (js/mobile_live.js liveTick / liveWait, JJPtt
// tailArticle) and says how far behind the pushes came out: no phone, no
// waiting for a game. A model, not the app: each look costs about what it
// was measured at on the emulator (12/16: 0.4-0.7 s, Page Up ~0.25 s), the
// numbers it follows (LIVE_WAITS, TAIL_PAGES, LIVE_PROBE_FAILS,
// LIVE_FAIL_MAX_MS) are read from the app's own sources.
//
//   node tools/live-replay.js <www.ptt.cc article URL | saved .html> [options]
//   node tools/live-replay.js --rate 20 --minutes 30          (made-up pushes)
//
// Options:
//   --speed N          (nothing to wait for: the replay is computed, not timed)
//   --bbs-delay S      seconds before a push shows on the BBS (default 0)
//   --open-ms N        one look without Page Up (default 600)
//   --page-ms N        each Page Up (default 250)
//   --drop AT:FOR      the BBS line gone at AT s for FOR s (repeatable)
//   --edit AT:LINES    the author edits the text at AT s, LINES lines more
//                      (negative: fewer) above the pushes (repeatable)
//   --login-ms N       logging in again after a drop (default 6000)
//   --old-app          as the app was before 12/22 (an edit: pushes twice)
//   --json             the result as JSON
//
// Prints: looks, lag (push on PTT -> on the phone) max / 95% / average,
// pushes left out (more than TAIL_PAGES pages at once: 「略過 N 則」),
// pushes shown twice (line numbers moved by an edit), the longest time
// without a good look, and whether it stopped.

'use strict';
var fs = require('fs');
var path = require('path');

var ROOT = path.join(__dirname, '..');
var LINES_PER_PAGE = 22;  // a 24-row screen: 22 article lines, header and status

// The numbers the app runs on, from its sources.
function appNumbers() {
  var live = fs.readFileSync(path.join(ROOT, 'js/mobile_live.js'), 'utf8');
  var ptt = fs.readFileSync(path.join(ROOT, 'js/mobile_ptt.js'), 'utf8');
  var num = function(src, name, dflt) {
    var m = new RegExp(name.replace(/\./g, '\\.') + '\\s*=\\s*([^;]+);').exec(src);
    if (!m) return dflt;
    try { return JSON.parse(m[1].replace(/\s*\/\/.*$/, '')); } catch (e) { return dflt; }
  };
  return {
    waits: num(live, 'JJMobile.LIVE_WAITS', [3000, 3000, 4000, 6000, 8000, 12000, 15000]),
    failMax: num(live, 'JJMobile.LIVE_FAIL_MAX_MS', 30000),
    probeFails: num(live, 'JJMobile.LIVE_PROBE_FAILS', 2),
    tailPages: num(ptt, 'JJPtt.TAIL_PAGES', 12)
  };
}

// Push times (seconds from the first) out of a www.ptt.cc article page:
// "MM/DD HH:MM" only, so the pushes of a minute are spread over it.
function pushTimes(html) {
  var re = /<span class="[^"]*push-ipdatetime[^"]*">([^<]*)<\/span>/g, m, mins = [];
  var year = new Date().getFullYear();
  while ((m = re.exec(html))) {
    var t = /(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})/.exec(m[1]);
    if (!t) continue;
    mins.push(Date.UTC(year, +t[1] - 1, +t[2], +t[3], +t[4]) / 60000);
  }
  // a thread over new year: months going back mean the next year
  for (var i = 1; i < mins.length; ++i) if (mins[i] < mins[i - 1] - 60 * 24 * 300) mins[i] += 365 * 24 * 60;
  var out = [], i0 = 0;
  while (i0 < mins.length) {
    var j = i0;
    while (j < mins.length && mins[j] === mins[i0]) j++;
    for (var k = i0; k < j; ++k) out.push((mins[i0] - mins[0]) * 60 + (k - i0 + 0.5) * 60 / (j - i0));
    i0 = j;
  }
  return out;
}

function madeUp(rate, minutes) {
  var out = [];
  for (var t = 0; t < minutes * 60; t += 60 / rate) out.push(t);
  return out;
}

// The replay. times: when each push came (s, ascending). opts as above.
function replay(times, opts) {
  opts = opts || {};
  var n = opts.numbers || appNumbers();
  var openS = (opts.openMs || 600) / 1000, pageS = (opts.pageMs || 250) / 1000;
  var delay = opts.bbsDelay || 0, loginS = (opts.loginMs || 6000) / 1000;
  var drops = opts.drops || [], edits = (opts.edits || []).slice().sort(function(a, b) { return a.at - b.at; });
  var end = (times.length ? times[times.length - 1] : 0) + 60;
  var down = function(t) { return drops.some(function(d) { return t >= d.at && t < d.at + d.for; }); };
  var onBbs = function(t) {  // pushes on the BBS at time t
    var lo = 0, hi = times.length;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (times[mid] + delay <= t) lo = mid + 1; else hi = mid; }
    return lo;
  };
  var t = 0, seen = 0, quiet = 0, fails = 0, looks = 0, lastOk = 0, longest = 0;
  var lags = [], skipped = 0, twice = 0, missed = 0, shift = 0, stopped = false;
  var waitMs = function() {
    if (fails) return Math.min(n.failMax, 3000 * Math.pow(2, fails - 1));
    return n.waits[Math.min(quiet, n.waits.length - 1)];
  };
  while (t < end) {
    looks++;
    if (looks > 200000) { stopped = true; break; }
    if (down(t)) {
      // a look into a line that is gone: waits out PTT not answering
      fails++;
      t += 8;
      if (fails >= n.probeFails) t += 4;  // the Ctrl-L probe (JJPtt.recover), then off
      t += waitMs() / 1000;
      continue;
    }
    if (fails >= n.probeFails) t += loginS;  // logged in again
    fails = 0;
    // an edit since the last look moved every line number under it
    while (edits.length && edits[0].at <= t) shift += edits.shift().lines;
    var have = onBbs(t), fresh = have - seen;
    var pages = Math.ceil(Math.max(fresh + shift, 0) / LINES_PER_PAGE);
    var read = Math.min(pages, n.tailPages);
    var cost = openS + Math.max(read - 1, 0) * pageS;
    var shownAt = t + cost;
    if (pages > n.tailPages) {
      var cut = fresh - n.tailPages * LINES_PER_PAGE;
      skipped += cut;
      for (var i = seen + cut; i < have; ++i) lags.push(shownAt - times[i]);
    } else {
      for (var j = seen; j < have; ++j) lags.push(shownAt - times[j]);
    }
    // an edit: the app checks that the last look's end is still the last
    // push (JJMobile.liveFrom) and lines up again by the pushes when it is
    // not -- lines added: nothing shown twice (opts.oldApp: before that, the
    // last ones came round again); lines taken away: the known pushes may
    // be above what was read, then it goes on from the lines read (略過)
    if (shift > 0 && opts.oldApp) twice += Math.min(shift, seen);
    if (shift < 0) missed += Math.min(-shift, fresh);
    shift = 0;
    longest = Math.max(longest, shownAt - lastOk);
    lastOk = shownAt;
    seen = have;
    quiet = fresh ? 0 : quiet + 1;
    t = shownAt + waitMs() / 1000;
  }
  lags.sort(function(a, b) { return a - b; });
  var avg = lags.reduce(function(s, x) { return s + x; }, 0) / (lags.length || 1);
  var r1 = function(x) { return Math.round(x * 10) / 10; };
  return {
    pushes: times.length, looks: looks,
    lagMax: r1(lags.length ? lags[lags.length - 1] : 0),
    lag95: r1(lags.length ? lags[Math.floor(lags.length * 0.95)] : 0),
    lagAvg: r1(avg),
    skipped: skipped, twice: twice, missed: missed,
    longestWithoutLook: r1(longest), stopped: stopped
  };
}

function main(argv) {
  var opts = { drops: [], edits: [] }, src = null, rate = 0, minutes = 30, json = false;
  for (var i = 0; i < argv.length; ++i) {
    var a = argv[i], v = argv[i + 1];
    var pair = function() { var p = String(v).split(':').map(Number); i++; return p; };
    if (a === '--bbs-delay') { opts.bbsDelay = +v; i++; }
    else if (a === '--open-ms') { opts.openMs = +v; i++; }
    else if (a === '--page-ms') { opts.pageMs = +v; i++; }
    else if (a === '--login-ms') { opts.loginMs = +v; i++; }
    else if (a === '--speed') { i++; }
    else if (a === '--drop') { var d = pair(); opts.drops.push({ at: d[0], for: d[1] }); }
    else if (a === '--edit') { var e = pair(); opts.edits.push({ at: e[0], lines: e[1] }); }
    else if (a === '--rate') { rate = +v; i++; }
    else if (a === '--minutes') { minutes = +v; i++; }
    else if (a === '--old-app') opts.oldApp = true;
    else if (a === '--json') json = true;
    else if (a === '-h' || a === '--help') { console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(1, 30).join('\n')); return Promise.resolve(); }
    else src = a;
  }
  var get;
  if (rate) get = Promise.resolve(madeUp(rate, minutes));
  else if (!src) return Promise.reject(new Error('要給一篇文章的網址或存下來的 .html（或 --rate）'));
  else if (/^https?:/.test(src)) {
    get = fetch(src, { headers: { Cookie: 'over18=1', 'User-Agent': 'Mozilla/5.0' } }).then(function(r) {
      if (!r.ok) throw new Error('讀不到文章：HTTP ' + r.status);
      return r.text();
    }).then(pushTimes);
  } else get = Promise.resolve(pushTimes(fs.readFileSync(src, 'utf8')));
  return get.then(function(times) {
    var r = replay(times, opts);
    if (json) { console.log(JSON.stringify(r)); return r; }
    var span = times.length ? Math.round(times[times.length - 1] / 60) : 0;
    console.log('推文 ' + r.pushes + ' 則（' + span + ' 分鐘），看了 ' + r.looks + ' 輪');
    console.log('落後：最多 ' + r.lagMax + ' 秒、95% 在 ' + r.lag95 + ' 秒內、平均 ' + r.lagAvg + ' 秒');
    console.log('略過 ' + r.skipped + ' 則、重複 ' + r.twice + ' 則、漏掉 ' + r.missed + ' 則');
    console.log('最久 ' + r.longestWithoutLook + ' 秒沒有成功看一輪' + (r.stopped ? '，而且停掉了' : ''));
    return r;
  });
}

module.exports = { replay: replay, pushTimes: pushTimes, madeUp: madeUp, appNumbers: appNumbers };

if (require.main === module) {
  main(process.argv.slice(2)).catch(function(e) { console.error(e.message); process.exit(1); });
}
