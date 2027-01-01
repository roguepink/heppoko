'use strict';
/* =========================================================
   強さと組み合わせ(係A 2027-01)
   ・仲間と装備の ランク(S〜D)・★・4本の棒
   ・なかま技(DATA.KIZUNA)の カットイン・町の うわさ・なかま技ノート・出発前の「つよさ」
   読みこみ順: battle.js の すぐあと(town / menu / main より前)。
   なので ITEMS・COMPS・P・ui の 部品などは、関数が 呼ばれた時に 使う(読みこみ時には 使わない)。

   ★ 3D の係へ: 差しこみ口
     window.onKizunaCutin = function (kizuna, state, info) { ... return true; }
       kizuna = DATA.KIZUNA の 1件(id,name,emoji,members,text,fx …)
       state  = 戦いの 状態(BATTLE の state。読むだけに してね)
       info   = { n: 何回目か, first: はじめて 見たか, dur: 見せる秒数, comps: メンバーの 仲間データ }
       true を 返すと、ここの DOM の カットインは 出さない(3D で 出す)。
       何も 返さない(undefined)なら、DOM の カットインも 出る(重ねて 出したいとき)。
   ========================================================= */
var KIZUNA = (function () {
  var STAR_N = { S: 5, A: 4, B: 3, C: 2, D: 1 };
  var RANK_COLOR = { S: '#ffc93c', A: '#ff8a65', B: '#64b5f6', C: '#81c784', D: '#bcaaa4' };
  var ROLE_ATK = { attack: 1, guard: 0.6, heal: 0.3, support: 0.3, weird: 0.55 };
  var ROLE_NM = { attack: '⚔️こうげき', guard: '🛡️まもり', heal: '💚かいふく', support: '🎵おうえん', weird: '🎲へんな' };
  var reduced = false; try { reduced = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}

  function list() { return (window.DATA && DATA.KIZUNA) || []; }
  function def(id) { var L = list(); for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
  function compOf(id) { if (typeof COMPS !== 'undefined' && COMPS[id]) return COMPS[id]; var L = (window.DATA && DATA.COMPANIONS) || []; for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
  function npcOf(id) { var L = (window.DATA && DATA.NPCS) || []; for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
  function e(s) { return typeof esc === 'function' ? esc(s) : String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function clamp5(v) { return Math.max(0, Math.min(5, v)); }

  /* ---------- 保存(P.kizuna = { heard:{id:1|2}, found:{id:回数} })。古い セーブでも こわれないように 毎回 たしかめる ---------- */
  function st() {
    if (!window.P && typeof P === 'undefined') return { heard: {}, found: {} };
    var p = (typeof P !== 'undefined') ? P : window.P; if (!p) return { heard: {}, found: {} };
    if (!p.kizuna || typeof p.kizuna !== 'object') p.kizuna = {};
    if (!p.kizuna.heard || typeof p.kizuna.heard !== 'object') p.kizuna.heard = {};
    if (!p.kizuna.found || typeof p.kizuna.found !== 'object') p.kizuna.found = {};
    return p.kizuna;
  }
  function heardLv(id) { var s = st(); return s.found[id] ? 3 : (s.heard[id] || 0); } // 0 = 知らない / 1 = ぼんやり / 2 = はっきり / 3 = 見た
  function partyIds() { return (typeof P !== 'undefined' && P && P.party) ? P.party : []; }
  function ready(ids) { ids = ids || partyIds(); return list().filter(function (k) { return k.members.every(function (m) { return ids.indexOf(m) >= 0; }); }); }
  function kzOfComp(cid) { return list().filter(function (k) { return k.members.indexOf(cid) >= 0; }); }
  function markFound(id) {
    var s = st(), first = !s.found[id]; s.found[id] = (s.found[id] || 0) + 1; if (!s.heard[id] || s.heard[id] < 2) s.heard[id] = 2;
    if (first && typeof autosave === 'function') { try { autosave(); } catch (er) {} }
    return first;
  }

  /* ---------- ★ と ランクの 札 ---------- */
  function starsTxt(rank) { var n = STAR_N[rank] || 1, s = ''; for (var i = 0; i < 5; i++) s += i < n ? '★' : '☆'; return s; }
  function rankBadge(rank) { rank = rank || 'D'; return '<span class="kz-rk r' + rank + '">' + rank + '</span>'; }
  function rankStars(rank) { return rankBadge(rank) + '<span class="kz-st r' + (rank || 'D') + '">' + starsTxt(rank) + '</span>'; }
  function rankDot(rank) { return rank ? '<b class="kz-rb r' + rank + '">' + rank + '</b>' : ''; }
  /* 2027-01 係E: 強さの しるしは 「色つきの ★」 ひとつに まとめる(町の 足もとの 台と 同じ 色と ★)。
     small = 小さい所用(ぬりつぶした ★ だけ) */
  function rankMark(rank, small) {
    rank = rank || 'D'; var n = STAR_N[rank] || 1, on = '', off = '';
    for (var i = 0; i < 5; i++) { if (i < n) on += '★'; else off += '★'; }
    return '<span class="kz-mk r' + rank + (small ? ' sm' : '') + '" title="' + rank + '">' + on + (small ? '' : '<i>' + off + '</i>') + '</span>';
  }

  /* ---------- 仲間の 4本の棒(こうげき・まもり・かいふく・ふしぎ。0〜5) ---------- */
  function compBars(c) {
    var b = c.battle, r = b.role;
    var atk = clamp5(Math.max(1, Math.round(b.power * (ROLE_ATK[r] || 0.5) / 120 * 5)));
    var tough = b.hp * (100 + (b.def || 0)) / 100;
    var dfn = clamp5(Math.max(1, Math.min(4, Math.round(tough / 3625 * 4))) + (r === 'guard' ? 1 : 0));
    var heal = r === 'heal' ? clamp5(Math.max(2, Math.round(b.power / 45 * 5))) : r === 'weird' ? 1 : 0;
    var odd = r === 'weird' ? 4 : r === 'support' ? 3 : 0;
    return { atk: atk, def: dfn, heal: heal, odd: odd };
  }
  /* ---------- 装備の 4本の棒(こうげき・まもり・たいりょく・うん) ---------- */
  var IMAX = null;
  function itemMax() {
    if (IMAX) return IMAX; IMAX = { atk: 1, def: 1, hp: 1, luck: 1 };
    ((window.DATA && DATA.ITEMS) || []).forEach(function (it) { var x = it.extra || {};
      IMAX.atk = Math.max(IMAX.atk, it.atk || 0); IMAX.def = Math.max(IMAX.def, it.def || 0); IMAX.hp = Math.max(IMAX.hp, x.hp || 0); IMAX.luck = Math.max(IMAX.luck, (x.luck || 0) + Math.max(0, x.spd || 0)); });
    return IMAX;
  }
  function itemBars(it) {
    if (!it) return { atk: 0, def: 0, hp: 0, luck: 0 };
    var m = itemMax(), x = it.extra || {};
    function sc(v, mx) { return v > 0 ? clamp5(Math.ceil(Math.sqrt(v / mx) * 5 - 0.001)) : 0; } // 小さい差も 見えるように √ で ならす
    return { atk: sc(it.atk || 0, m.atk), def: sc(it.def || 0, m.def), hp: sc(x.hp || 0, m.hp), luck: sc((x.luck || 0) + Math.max(0, x.spd || 0), m.luck) };
  }
  var COMP_KEYS = [['atk', '⚔️', 'こうげき', 'ka'], ['def', '🛡️', 'まもり', 'kd'], ['heal', '💚', 'かいふく', 'kh'], ['odd', '✨', 'ふしぎ', 'ko']];
  var ITEM_KEYS = [['atk', '⚔️', 'こうげき', 'ka'], ['def', '🛡️', 'まもり', 'kd'], ['hp', '❤️', 'HP', 'kp'], ['luck', '🍀', 'うん', 'kh']];
  function bar(n, cls) { var h = '<span class="kz-bar ' + cls + '">'; for (var i = 0; i < 5; i++) h += '<i' + (i < n ? ' class="on"' : '') + '></i>'; return h + '</span>'; }
  /* cmp = 比べる相手の 棒(装備の ↑↓)。label = 名前も 書く */
  function barsHtml(b, keys, opt) {
    opt = opt || {}; var h = '<div class="kz-bars' + (opt.label ? ' lab' : '') + '">';
    keys.forEach(function (k) {
      var v = b[k[0]] || 0, mark = '';
      if (opt.cmp) { var d = v - (opt.cmp[k[0]] || 0); mark = d > 0 ? '<em class="up">↑</em>' : d < 0 ? '<em class="dn">↓</em>' : '<em class="eq">・</em>'; }
      h += '<span class="kz-b"><span class="ic">' + k[1] + '</span>' + (opt.label ? '<span class="lb">' + k[2] + '</span>' : '') + bar(v, k[3]) + mark + '</span>';
    });
    return h + '</div>';
  }
  function legendHtml(keys) { return '<div class="kz-leg">' + (keys || COMP_KEYS).map(function (k) { return '<span>' + k[1] + k[2] + '</span>'; }).join('') + '</div>'; }

  /* ---------- 仲間の ひとこと(含みのある 一言) ---------- */
  function catchLine(c) {
    var ks = kzOfComp(c.id), weak = c.rank === 'C' || c.rank === 'D';
    var known = ks.filter(function (k) { return heardLv(k.id) >= 2; })[0];
    if (weak && known) { var mates = known.members.filter(function (m) { return m !== c.id; }).map(function (m) { var o = compOf(m); return o ? o.name : m; }); return '🤝 ' + mates.join('・') + 'と 組むと 化ける!'; }
    if (weak && ks.length) return 'ひとりだと よわい…けど?';
    if (known) { var mates2 = known.members.filter(function (m) { return m !== c.id; }).map(function (m) { var o = compOf(m); return o ? o.name : m; }); return '🤝 ' + mates2.join('・') + 'と なかま技'; }
    return { S: '町で いちばん つよい', A: 'たよれる', B: 'ふつうに つよい', C: 'ちょっと たよりない', D: 'ひとりだと よわい' }[c.rank] || '';
  }
  /* 組み合わせの ひとこと(なかま技に かかわる 仲間だけ。ないときは '') */
  function comboLine(c) {
    var ks = kzOfComp(c.id); if (!ks.length) return '';
    var t = catchLine(c); return t.indexOf('🤝') === 0 || t.indexOf('けど?') >= 0 ? t : '';   // 強さの 言葉(★と 同じ話)は 出さない
  }
  /* 紹介所・なかま画面で 使う 中身: ★(強さ)と 役わり、組み合わせの ひとことだけ。
     2027-01 係E: 4本の棒・ランクの字・ふつうの ひとこと(「ふつうに つよい」など ★と 同じ話)は 出さない */
  function compInfoHtml(c, opt) {
    opt = opt || {};
    var cl = comboLine(c);
    return '<div class="kz-ci"><div class="kz-l1">' + rankMark(c.rank) + (opt.role ? '<span class="kz-role ' + c.battle.role + '">' + ROLE_NM[c.battle.role] + '</span>' : '') + '</div>' +
      (cl ? '<div class="kz-catch' + ((c.rank === 'C' || c.rank === 'D') ? ' weak' : '') + '">' + e(cl) + '</div>' : '') + '</div>';
  }
  /* 店の 説明の箱: 2027-01 係E で 出さないことに した(★ と「▲攻+12」は 行に 出ている)。前の 形は itemInfoFull */
  function itemInfoHtml(it) { return ''; }
  function itemInfoFull(it) {
    var cur = (typeof P !== 'undefined' && P && P.equip && P.equip[it.slot] && typeof ITEMS !== 'undefined') ? ITEMS[P.equip[it.slot]] : null;
    var same = cur && cur.id === it.id;
    return '<div class="kz-ii"><div class="kz-l1">' + rankStars(it.rank) + '<span class="kz-cmp">' + (same ? 'いま そうび中' : cur ? 'いまの ' + e(cur.name) + 'と くらべると' : 'いまは なにも つけていない') + '</span></div>' +
      barsHtml(itemBars(it), ITEM_KEYS, { label: true, cmp: same ? null : itemBars(cur) }) + '</div>';
  }

  /* ---------- 町の うわさ ----------
     1回目: ふだんの 一言 + ぼんやりした ヒント / 2回目: はっきりした ヒント / そのあとは はっきり と ふだん を こうたいで */
  function rumor(npc, line) {
    var k = null, L = list(); for (var i = 0; i < L.length; i++) if (L[i].npc === npc.id) { k = L[i]; break; }
    if (!k) return null;
    var s = st(), lv = s.heard[k.id] || 0, t = (typeof P !== 'undefined' && P.talked) ? (P.talked[npc.id] || 1) : 1;
    if (s.found[k.id] && lv < 2) lv = 2;
    if (lv === 0) { s.heard[k.id] = 1; return { lines: [line, k.hint1], toast: '📒 なかま技ノートに メモした(うわさ)' }; }
    if (lv === 1) { s.heard[k.id] = 2; return { lines: [k.hint2], toast: '📒 なかま技ノートに 書いた!「' + k.name + '」' }; }
    return { lines: t % 2 ? [k.hint2] : [line] };
  }
  function counts() { var s = st(), h = 0, f = 0; list().forEach(function (k) { if (s.found[k.id]) f++; if ((s.heard[k.id] || 0) >= 1 || s.found[k.id]) h++; }); return { heard: h, found: f, all: list().length }; }
  function townTip() {
    var r = ready(), c = counts();
    if (r.length) return '🤝 なかま技が ' + r.length + 'つ そろってる!';
    if (c.heard < 3) return '町の人の うわさで なかま技が わかる(📒ノート)';
    return '📒 なかま技ノートを 見て 仲間を そろえよう';
  }
  function loseHint() {
    if (ready().length) return null;
    var c = counts();
    if (c.heard === 0) return '隣の おばさん:「弱そうな 仲間でも、組み合わせで すごい 技が 出るって うわさよ。町の人に 聞いてごらん」';
    return '隣の おばさん:「📒 なかま技ノートを 見てごらん。そろえれば ぜんぜん ちがうわよ」';
  }

  /* ---------- なかま技ノート(メニューから 開く 場面) ---------- */
  function noteCard(k, ids) {
    var lv = heardLv(k.id), have = k.members.map(function (m) { return ids.indexOf(m) >= 0; }), all = have.every(Boolean);
    var npc = npcOf(k.npc), who = npc ? npc.emoji + ' ' + npc.name : '町の だれか';
    var h = '<div class="kz-card lv' + lv + (all ? ' ready' : '') + '">';
    if (lv >= 2) {
      h += '<div class="kz-h"><span class="kz-em">' + k.emoji + '</span><span class="kz-nm">' + e(k.name) + '</span>' + (lv === 3 ? '<span class="kz-tag got">✨ 見た!</span>' : '') + '</div>';
      /* メンバーの ★(弱い)→ 技の ★(強い)で「組むと 化ける」が 一目で 分かる */
      h += '<div class="kz-mem">' + k.members.map(function (m, i) { var c = compOf(m); return '<span class="kz-m' + (have[i] ? ' on' : '') + '">' + (have[i] ? '✅' : '') + (c ? c.emoji + e(c.name) + rankMark(c.rank, true) : e(m)) + '</span>'; }).join('<span class="kz-plus">+</span>') +
        (k.rank ? '<span class="kz-eq">→</span>' + rankMark(k.rank, true) : '') + '</div>';
      h += '<div class="kz-d">' + e(k.desc) + '</div>';
      if (all) h += '<div class="kz-rd">🤝 いまの 仲間で そろってる!</div>';
      else h += '<div class="kz-need">あと ' + k.members.filter(function (m, i) { return !have[i]; }).map(function (m) { var c = compOf(m); return c ? e(c.name) : e(m); }).join('・') + ' が いれば 出る</div>';
    } else if (lv === 1) {
      h += '<div class="kz-h"><span class="kz-em q">？</span><span class="kz-nm">？？？</span><span class="kz-tag">🗣️ うわさ</span></div>';
      h += '<div class="kz-d">「' + e(k.hint1) + '」</div><div class="kz-need">' + e(who) + 'に もう一度 話を 聞くと くわしく わかるかも</div>';
      if (all) h += '<div class="kz-rd">✨ なにか 起きそうな 予感…</div>';
    } else {
      h += '<div class="kz-h"><span class="kz-em q">？</span><span class="kz-nm">？？？</span></div>';
      h += all ? '<div class="kz-rd">✨ なにか 起きそうな 予感…</div>' : '<div class="kz-need">🗣️ ' + e(who) + 'が 知ってるかも</div>';
    }
    return h + '</div>';
  }
  var note = {
    enter: function () {
      if (window.HUD) { HUD.show(); HUD.setPlace('なかま技ノート'); }
      var pn = panel('📒 なかま技ノート', '町の人の うわさで ふえる'); this.pn = pn;
      var info = el('div', 'info'), list0 = el('div', 'list'), foot = el('div', 'foot');
      pn.appendChild(info); pn.appendChild(list0); pn.appendChild(foot); foot.appendChild(backBtn());
      var c = counts(), ids = partyIds(), r = ready(ids);
      info.innerHTML = '<span>見た ' + c.found + ' / ' + c.all + '</span>' + (r.length ? '<span>🤝 そろってる ' + r.length + '</span>' : '');
      var h = '<div class="kz-intro">弱くても <b>組み合わせ</b>で 強い技! 戦いで 自動で 出るよ。</div>';
      var L = list().slice(), order = function (k) { var lv = heardLv(k.id), all = k.members.every(function (m) { return ids.indexOf(m) >= 0; }); return (all && lv >= 2 ? 0 : lv >= 2 ? 1 : lv === 1 ? 2 : all ? 3 : 4); };
      L.sort(function (a, b) { return (order(a) - order(b)) || (list().indexOf(a) - list().indexOf(b)); });
      L.forEach(function (k) { h += noteCard(k, ids); });
      list0.innerHTML = h;
    },
    leave: function () { if (this.pn) this.pn.remove(); },
    tap: function () { if (window.DIALOG) DIALOG.tap(); },
    draw: function () { if (SCENES.town && SCENES.town.draw) SCENES.town.draw(); if (typeof ctx !== 'undefined') { ctx.fillStyle = 'rgba(90,61,43,.45)'; ctx.fillRect(0, 0, W, H); } }
  };
  function openNote() { if (typeof pushScene === 'function') pushScene('kizunaNote'); }

  /* ---------- 出発前の「パーティの つよさ」 ---------- */
  function partyPower() {
    var it = typeof equippedIds === 'function' ? equippedIds() : [], cs = typeof partyComps === 'function' ? partyComps() : [];
    var w = 0;
    try { var r = BATTLE.simulate(it, cs, ITEMS, DATA.BOSS, 'novice', 60, 11, { money: (typeof P !== 'undefined' && P) ? Math.max(0, P.money || 0) : 0 }); w = r.winRate; } catch (er) { w = 0; }
    var stars = w >= 0.8 ? 5 : w >= 0.6 ? 4 : w >= 0.35 ? 3 : w >= 0.15 ? 2 : 1;
    var sum = { atk: 0, def: 0, heal: 0, odd: 0 }; cs.forEach(function (c) { var b = compBars(c); for (var k in sum) sum[k] += b[k]; });
    var bars = { atk: clamp5(Math.round(sum.atk / 5)), def: clamp5(Math.round(sum.def / 5)), heal: clamp5(Math.round(sum.heal / 3)), odd: clamp5(Math.round(sum.odd / 4)) };
    return { stars: stars, word: ['', 'むちゃかも…', 'きびしい…', '五分五分…?', 'いけそう!', 'かなり いけそう!!'][stars], bars: bars, ready: ready(cs.map(function (c) { return c.id; })), rate: w };
  }
  function showPower() {
    hidePower(); if (typeof ui === 'undefined') return;
    var p = partyPower(), s = ''; for (var i = 0; i < 5; i++) s += i < p.stars ? '★' : '☆';
    var box = el('div', 'kz-pow'); box.id = 'kzpow';
    var kz = p.ready.length ? p.ready.map(function (k) { return '<span class="kz-chip">' + k.emoji + ' ' + e(k.name) + '</span>'; }).join('') : '<span class="kz-none">🤝 なかま技は まだ なし(町の うわさを 聞こう)</span>';
    box.innerHTML = '<div class="kz-pt"><span>つよさ <span class="kz-ps">' + s + '</span></span><span class="kz-pw">' + e(p.word) + '</span></div>' +
      '<div class="kz-pk">' + (p.ready.length ? '<b>🤝</b>' : '') + kz + '</div>';
    ui.appendChild(box);
  }
  function hidePower() { var b = document.getElementById('kzpow'); if (b) b.remove(); }

  /* ---------- 戦いの カットイン(DOM。今の 2D 用) ---------- */
  function cutin(root, k, n, dur) {
    if (!root || !k) return;
    var old = root.querySelector('.kz-cut'); if (old) old.remove();
    var box = el('div', 'kz-cut' + (reduced ? ' still' : '') + (n > 1 ? ' again' : ''));
    var mem = k.members.map(function (m) { var c = compOf(m); return c ? c.emoji : '❓'; });
    var left = mem.slice(0, Math.ceil(mem.length / 2)), right = mem.slice(Math.ceil(mem.length / 2));
    var len = k.name.replace(/\s/g, '').length, fs = Math.max(22, Math.min(36, Math.floor(340 / Math.max(1, len))));
    box.innerHTML = '<div class="band"></div><div class="lbl">🤝 なかま技!</div>' +
      '<div class="ml">' + left.join('') + '</div><div class="kem">' + k.emoji + '</div><div class="mr">' + right.join('') + '</div>' +
      '<div class="nm" style="font-size:' + fs + 'px">' + e(k.name) + '</div>';
    root.appendChild(box);
    setTimeout(function () { box.classList.add('out'); }, Math.max(400, (dur - 0.3) * 1000));
    setTimeout(function () { if (box.parentNode) box.remove(); }, dur * 1000 + 50);
  }

  /* ---------- 見た目(今の クリーム地・こげ茶・丸ゴシック・ぷにっと に 合わせる) ---------- */
  (function css() {
    if (document.getElementById('css-kizuna')) return;
    var s = document.createElement('style'); s.id = 'css-kizuna';
    s.textContent = [
      '.kz-rk{display:inline-flex;align-items:center;justify-content:center;min-width:26px;height:26px;border-radius:9px;border:2px solid #5a3d2b;font-size:17px;font-weight:900;color:#5a3d2b;line-height:1;padding:0 3px;box-shadow:0 2px 0 rgba(90,61,43,.3);flex:none}',
      '.kz-rk.rS{background:#ffc93c}.kz-rk.rA{background:#ff8a65}.kz-rk.rB{background:#64b5f6}.kz-rk.rC{background:#81c784}.kz-rk.rD{background:#bcaaa4}',
      '.kz-st{font-size:17px;font-weight:900;letter-spacing:0;white-space:nowrap;margin-left:4px}',
      '.kz-st.rS{color:#e09a00}.kz-st.rA{color:#e0603a}.kz-st.rB{color:#2f80c8}.kz-st.rC{color:#4a9a4e}.kz-st.rD{color:#9a8478}',
      '.kz-rb{position:absolute;right:-6px;bottom:-5px;min-width:20px;height:20px;border-radius:7px;border:2px solid #5a3d2b;font-size:13px;font-weight:900;line-height:16px;text-align:center;color:#5a3d2b;font-style:normal}',
      '.kz-rb.rS{background:#ffc93c}.kz-rb.rA{background:#ff8a65}.kz-rb.rB{background:#64b5f6}.kz-rb.rC{background:#81c784}.kz-rb.rD{background:#bcaaa4}',
      '.kz-mk{font-size:17px;font-weight:900;letter-spacing:-1px;white-space:nowrap;line-height:1;flex:none;font-style:normal}',
      '.kz-mk i{font-style:normal;color:#e6d8c2}',
      '.kz-mk.rS{color:#e6a800;text-shadow:0 0 6px rgba(255,201,60,.55)}.kz-mk.rA{color:#ef6c45}.kz-mk.rB{color:#3d8fd6}.kz-mk.rC{color:#4fa354}.kz-mk.rD{color:#a8928a}',
      '.kz-mk.sm{font-size:13px;margin-left:2px}',
      '.kz-eq{font-weight:900;opacity:.6;margin:0 1px 0 2px}',
      '.kz-bars{display:grid;grid-template-columns:1fr 1fr;gap:3px 10px;margin:4px 0 2px}',
      '.kz-b{display:flex;align-items:center;gap:4px;white-space:nowrap;min-width:0}',
      '.kz-b .ic{font-size:16px;line-height:1;width:20px;text-align:center;flex:none}',
      '.kz-b .lb{font-size:16px;font-weight:900;width:70px;flex:none;letter-spacing:-1px}',
      '.kz-b em{font-style:normal;font-weight:900;font-size:17px;width:14px;flex:none}.kz-b em.up{color:#2e7d32}.kz-b em.dn{color:#c62828}.kz-b em.eq{color:#b9a48f}',
      '.kz-bar{display:inline-flex;gap:2px;flex:none}',
      '.kz-bar i{display:block;width:11px;height:12px;border-radius:3px;background:#eee2cf;border:1.5px solid rgba(90,61,43,.35)}',
      '.kz-bar.ka i.on{background:#ff7a59;border-color:#b9472c}.kz-bar.kd i.on{background:#5aa9ee;border-color:#2f6fa8}.kz-bar.kh i.on{background:#6fd16a;border-color:#3b8d37}.kz-bar.ko i.on{background:#b98cff;border-color:#7650b8}.kz-bar.kp i.on{background:#ff8fb3;border-color:#c24f7a}',
      '.kz-leg{display:flex;flex-wrap:wrap;gap:2px 10px;font-size:15px;font-weight:900;opacity:.8;padding:0 14px 4px}',
      '.kz-l1{display:flex;align-items:center;flex-wrap:wrap;gap:4px 6px}',
      '.kz-role{border:2px solid #5a3d2b;border-radius:12px;padding:0 7px;font-size:16px;font-weight:900;white-space:nowrap}',
      '.kz-role.attack{background:#ffe0d6}.kz-role.guard{background:#dff0ff}.kz-role.heal{background:#e2f7dc}.kz-role.support{background:#fff2c4}.kz-role.weird{background:#efe4ff}',
      '.kz-catch{font-size:16px;font-weight:900;color:#8a6448;line-height:1.3;margin-top:1px}',
      '.kz-catch.weak{color:#c2185b}',
      '.kz-cmp{font-size:15px;font-weight:800;opacity:.8}',
      '.kz-ii .kz-bars.lab{grid-template-columns:1fr;gap:2px}',
      '.kz-ii{background:#fffaf0;border:2px solid rgba(90,61,43,.2);border-radius:14px;padding:6px 8px;margin:0 0 8px}',
      '.mn .ccard .kz-ci{margin:4px 0 2px}',
      '.mn .prow .kz-ci .kz-bars{grid-template-columns:auto auto;justify-content:start;gap:2px 8px}.mn .prow .kz-b{gap:2px}.mn .prow .kz-b .ic{font-size:13px;width:16px}',
      '.mn .prow .kz-bar{gap:1px}.mn .prow .kz-bar i{width:7px;height:10px;border-width:1px;border-radius:2px}.mn .prow .kz-catch{font-size:15px}.mn .prow .kz-l1{gap:2px 4px}.mn .prow .kz-st{font-size:15px;margin-left:0}',
      '.mn .kzrow{display:block;width:100%;min-height:56px;margin:0 0 10px;border-radius:20px;font-size:18px;background:#fff3c4}',
      '.mn .foot button.kzbtn{flex:1;background:#fff3c4}',
      '#gobox .kzbtn{width:100%;min-height:58px;margin:4px 0 2px;border-radius:22px;font-size:19px;background:#fff3c4}',
      /* なかま技ノート */
      '.kz-intro{font-size:17px;font-weight:800;line-height:1.45;background:#fff;border:3px dashed rgba(90,61,43,.35);border-radius:16px;padding:8px 12px;margin:2px 2px 12px}',
      '.kz-intro b{color:#c2185b}',
      '.kz-card{background:#fff;border:3px solid #5a3d2b;border-radius:20px;box-shadow:0 4px 0 rgba(90,61,43,.28);padding:9px 12px;margin-bottom:12px}',
      '.kz-card.lv0,.kz-card.lv1{background:#f4ecdf;border-style:dashed}',
      '.kz-card.ready{border-color:#d9a400;box-shadow:0 5px 0 #d9a400;background:#fffbe3}',
      '.kz-card .kz-h{display:flex;align-items:center;gap:8px}',
      '.kz-em{flex:none;width:44px;height:44px;border-radius:50%;background:#ffe3f1;border:2px solid rgba(90,61,43,.25);display:flex;align-items:center;justify-content:center;font-size:26px}',
      '.kz-em.q{background:#e8dcc8;color:#8a6448;font-weight:900}',
      '.kz-nm{flex:1;min-width:0;font-size:20px;font-weight:900;line-height:1.2;word-break:keep-all;overflow-wrap:anywhere}',
      '.kz-tag{flex:none;font-size:15px;font-weight:900;border:2px solid #5a3d2b;border-radius:12px;padding:1px 7px;background:#fff6e6;white-space:nowrap}',
      '.kz-tag.got{background:#ffd84d}',
      '.kz-mem{display:flex;flex-wrap:wrap;align-items:center;gap:4px 4px;margin:7px 0 4px;font-size:17px;font-weight:900}',
      '.kz-m{display:inline-flex;align-items:center;gap:2px;background:#f3ead8;border-radius:12px;padding:2px 7px;white-space:nowrap}',
      '.kz-m.on{background:#dff5d6}.kz-m .kz-rk{min-width:20px;height:20px;font-size:13px;border-radius:7px}',
      '.kz-plus{font-weight:900;opacity:.6}',
      '.kz-d{font-size:17px;line-height:1.45;font-weight:700}',
      '.kz-need{font-size:16px;font-weight:800;color:#8a6448;margin-top:4px;line-height:1.35}',
      '.kz-rd{font-size:17px;font-weight:900;color:#b07800;margin-top:4px}',
      /* 出発前の つよさの 札 */
      '.kz-pow{position:absolute;left:10px;right:10px;top:58px;z-index:4;background:#fff6e6;color:#5a3d2b;border:3px solid #5a3d2b;border-radius:22px;box-shadow:0 5px 0 rgba(90,61,43,.3);padding:7px 12px 8px;font-family:inherit}',
      '.kz-pt{display:flex;justify-content:space-between;align-items:center;font-size:19px;font-weight:900}',
      '.kz-ps{color:#e09a00;font-size:22px;letter-spacing:0}',
      '.kz-pw{font-size:17px;font-weight:900;color:#c2185b;white-space:nowrap}',
      '.kz-pow .kz-chip{font-size:15px;padding:0 6px}',
      '.kz-pk{display:flex;flex-wrap:wrap;gap:4px 5px;margin-top:5px;font-size:15px;font-weight:900;align-items:center}',
      '.kz-chip{background:#fff3c4;border:2px solid #d9a400;border-radius:12px;padding:1px 8px;white-space:nowrap}',
      '.kz-none{opacity:.75;font-weight:800}',
      /* 戦いの カットイン */
      '.kz-cut{position:absolute;left:0;top:190px;width:390px;height:200px;z-index:6;pointer-events:none;overflow:hidden;font-family:inherit}',
      '.kz-cut .band{position:absolute;left:-30px;right:-30px;top:22px;height:156px;background:linear-gradient(90deg,#4a2470,#c2185b 50%,#4a2470);border-top:6px solid #ffd84d;border-bottom:6px solid #ffd84d;transform:skewY(-5deg);box-shadow:0 8px 0 rgba(0,0,0,.25);animation:kzBand .3s ease-out both}',
      '.kz-cut .lbl{position:absolute;left:0;right:0;top:34px;text-align:center;font-size:20px;font-weight:900;color:#ffe066;letter-spacing:3px;text-shadow:0 2px 0 #5a2d82;animation:kzFade .3s .1s both}',
      '.kz-cut .ml,.kz-cut .mr{position:absolute;top:66px;font-size:46px;line-height:1;white-space:nowrap;filter:drop-shadow(0 3px 0 rgba(0,0,0,.35))}',
      '.kz-cut .ml{left:22px;animation:kzInL .4s .1s cubic-bezier(.2,1.4,.5,1) both}.kz-cut .mr{right:22px;animation:kzInR .4s .1s cubic-bezier(.2,1.4,.5,1) both}',
      '.kz-cut .kem{position:absolute;left:0;right:0;top:58px;text-align:center;font-size:58px;line-height:1;animation:kzPop .45s .35s cubic-bezier(.2,1.6,.5,1) both;filter:drop-shadow(0 0 10px #ffe066)}',
      '.kz-cut .nm{position:absolute;left:6px;right:6px;top:126px;text-align:center;font-weight:900;color:#fff;line-height:1.1;white-space:nowrap;text-shadow:0 3px 0 #5a2d82,2px 0 0 #5a2d82,-2px 0 0 #5a2d82,0 -2px 0 #5a2d82,2px 2px 0 #5a2d82,-2px 2px 0 #5a2d82;animation:kzPop .4s .5s cubic-bezier(.2,1.6,.5,1) both}',
      '.kz-cut.again .ml,.kz-cut.again .mr{animation-duration:.25s;animation-delay:0s}.kz-cut.again .kem{animation-delay:.15s}.kz-cut.again .nm{animation-delay:.2s}',
      '.kz-cut.out{transition:opacity .28s;opacity:0}',
      '.kz-cut.still *{animation:none!important}',
      '@keyframes kzBand{from{transform:skewY(-5deg) scaleY(0)}to{transform:skewY(-5deg) scaleY(1)}}',
      '@keyframes kzInL{from{transform:translateX(-200px)}to{transform:none}}',
      '@keyframes kzInR{from{transform:translateX(200px)}to{transform:none}}',
      '@keyframes kzPop{0%{transform:scale(.2);opacity:0}100%{transform:scale(1);opacity:1}}',
      '@keyframes kzFade{from{opacity:0}to{opacity:1}}'
    ].join('\n');
    document.head.appendChild(s);
  })();

  if (window.SCENES) SCENES.kizunaNote = note; // SCENES は engine.js で できている
  if (typeof window.onKizunaCutin === 'undefined') window.onKizunaCutin = null; // 3D の係が あとで 入れる(上の 説明)

  return {
    list: list, def: def, ready: ready, markFound: markFound, heardLv: heardLv, counts: counts,
    rankBadge: rankBadge, rankStars: rankStars, rankDot: rankDot, rankMark: rankMark, starsTxt: starsTxt, RANK_COLOR: RANK_COLOR,
    compBars: compBars, itemBars: itemBars, barsHtml: barsHtml, legendHtml: legendHtml, COMP_KEYS: COMP_KEYS, ITEM_KEYS: ITEM_KEYS,
    catchLine: catchLine, comboLine: comboLine, compInfoHtml: compInfoHtml, itemInfoHtml: itemInfoHtml, itemInfoFull: itemInfoFull,
    rumor: rumor, townTip: townTip, loseHint: loseHint, openNote: openNote,
    partyPower: partyPower, showPower: showPower, hidePower: hidePower, cutin: cutin, kzOfComp: kzOfComp
  };
})();
