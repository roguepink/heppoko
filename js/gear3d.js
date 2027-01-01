'use strict';
/* =====================================================================
   装備の3D(gear3d.js)。three が読めたときだけ動く(GL.def)。
   GEAR3D.make(品の id) → { obj(形), rank, two(両手で持つ), held(左手で にぎる), shield(盾), slip(ずれる かぶりもの),
                           lift(足の装備で 体が上がる量), cape(布の マントの形), sleeve(そでの色), tick(t, dt, へっぽこ) }
   足の装備だけは { L, R }(左右の くつ)。
   部位ごとの 原点:
     rhand = にぎる所(+Y が 武器の先・+Z が 前)/ lhand = 盾は 左の前うで(+Z が 外の前)、にぎる物は 左手
     head・face = 頭の中心(顔の表面は z≈0.29・目は (±0.10, -0.04, 0.27))/ body = こし(服は 半径 0.2 前後)
     cape = せなか(かたい物)/ waist = ベルトの高さ / feet = くつの中心(地面は y≈-0.07)/ ring = 左手 / charm = 首の前(下へ ぶら下がる)
   右手の武器は 1本ずつ 作りこみ(ランクが高いほど 豪華・光る)。笑える物・高い物は 専用の形。
   ===================================================================== */
var GEAR3D = null;
GL.def(function (THREE) {
  var T = THREE, P = GL.part, GR = GL.grp, PI = Math.PI;
  var INK = '#5a3d2b', GOLD = '#ffd84d', GOLDD = '#d9a400', SILVER = '#d7dde6', WHITE = '#ffffff';

  /* ---------- 使い回す 特別な形 ---------- */
  var GEO = {};
  function geo(name) {
    if (GEO[name]) return GEO[name];
    var g;
    if (name === 'prism3') g = new T.CylinderGeometry(1, 1, 1, 3);
    else if (name === 'octa') g = new T.OctahedronGeometry(1, 0);
    else if (name === 'gem') g = new T.OctahedronGeometry(1, 1);
    else if (name === 'crumple') g = new T.DodecahedronGeometry(1, 0);
    else if (name === 'bucket') g = new T.CylinderGeometry(0.78, 1, 1, 18, 1, true);
    else if (name === 'taper') g = new T.CylinderGeometry(0.8, 1, 1, 16);
    else if (name === 'arc') g = new T.TorusGeometry(1, 0.12, 6, 16, PI);
    else if (name === 'coil') {
      var pts = []; for (var i = 0; i <= 60; i++) { var a = i / 60 * PI * 8; pts.push(new T.Vector3(Math.cos(a), i / 60 - 0.5, Math.sin(a))); }
      g = new T.TubeGeometry(new T.CatmullRomCurve3(pts), 80, 0.12, 5, false);
    } else if (name === 'star') {
      var s = new T.Shape(); for (var k = 0; k < 10; k++) { var an = PI / 2 + k * PI / 5, r = k % 2 ? 0.45 : 1; if (k) s.lineTo(Math.cos(an) * r, Math.sin(an) * r); else s.moveTo(Math.cos(an) * r, Math.sin(an) * r); }
      g = new T.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 2 }); g.translate(0, 0, -0.15);
    } else if (name === 'heater') {
      var h = new T.Shape(); h.moveTo(-1, 1); h.lineTo(1, 1); h.lineTo(1, 0.15); h.quadraticCurveTo(1, -0.75, 0, -1.3); h.quadraticCurveTo(-1, -0.75, -1, 0.15); h.closePath();
      g = new T.ExtrudeGeometry(h, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 2 }); g.translate(0, 0, -0.08);
    } else if (name === 'heart') {
      var hs = new T.Shape(); hs.moveTo(0, -1); hs.bezierCurveTo(-1.5, 0, -0.7, 1.2, 0, 0.45); hs.bezierCurveTo(0.7, 1.2, 1.5, 0, 0, -1);
      g = new T.ExtrudeGeometry(hs, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.08, bevelSegments: 2 }); g.translate(0, 0, -0.15);
    } else if (name === 'feather') {
      var f = new T.Shape(); f.moveTo(0, 0); f.quadraticCurveTo(0.35, 0.5, 0.12, 1); f.quadraticCurveTo(-0.1, 0.5, 0, 0);
      g = new T.ExtrudeGeometry(f, { depth: 0.06, bevelEnabled: false }); g.translate(0, 0, -0.03);
    }
    g.userData.shared = true; GEO[name] = g; return g;
  }

  /* ---------- 小さな道具 ---------- */
  function texPart(parent, g, tex, p, s, r, o) {
    o = o || {};
    var m = o.basic ? new T.MeshBasicMaterial({ map: tex, transparent: !!o.a, opacity: o.a || 1, side: o.ds ? T.DoubleSide : T.FrontSide })
      : GL.polish(new T.MeshLambertMaterial({ map: tex, transparent: !!o.a, opacity: o.a || 1, side: o.ds ? T.DoubleSide : T.FrontSide }), o.shiny ? 0.3 : 0.05, 1);
    if (o.a) m.depthWrite = false;
    var mesh = P(parent, g, m, p, s, r); mesh.userData.tex = tex; mesh.userData.ownMat = 1; if (o.noInk || o.a) mesh.userData.noInk = 1;
    return mesh;
  }
  function tex(w, h, draw, rep) {
    var t = GL.canvasTex(w, h, draw);
    if (rep) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
    return t;
  }
  function stripes(cols, n, vertical) { return tex(64, 64, function (c, w, h) { for (var i = 0; i < n; i++) { c.fillStyle = cols[i % cols.length]; if (vertical) c.fillRect(i * w / n, 0, w / n + 1, h); else c.fillRect(0, i * h / n, w, h / n + 1); } }); }
  function dots(bg, fg, n) { return tex(64, 64, function (c, w, h) { c.fillStyle = bg; c.fillRect(0, 0, w, h); c.fillStyle = fg; for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) { c.beginPath(); c.arc((x + (y % 2) * 0.5 + 0.25) * w / n, (y + 0.5) * h / n, w / n * 0.2, 0, 7); c.fill(); } }); }
  /* ぼんやり光る玉(足し算)と きらきら(ランクの高い物) */
  function glow(g, col, p, size, a) { var s = GL.glow(g, col, p, size, a); s.userData.dyn = 1; return s; }
  function twinkle(list, t, base) { for (var i = 0; i < list.length; i++) { var s = list[i], k = 0.5 + 0.5 * Math.sin(t * (2.2 + i * 0.7) + i * 1.9); s.material.opacity = (base || 0.8) * (0.35 + 0.65 * k); var z = s.userData.size * (0.7 + 0.5 * k); s.scale.set(z, z, 1); } }
  function sparkles(g, col, pts, size) { return pts.map(function (p) { var s = glow(g, col, p, size, 0.9); s.userData.size = size; return s; }); }
  function tag(g, p, rot) {   // 値札(ねふだ): 白い札 + 赤い ひも
    var t = GR(g, p[0], p[1], p[2]); if (rot) t.rotation.set(rot[0], rot[1], rot[2]);
    P(t, 'cylL', '#e0483e', [0, 0.035, 0], [0.003, 0.07, 0.003]);
    P(t, 'boxS', WHITE, [0, -0.02, 0], [0.05, 0.034, 0.006]);
    P(t, 'boxS', '#e0483e', [0, -0.02, 0.0035], [0.03, 0.006, 0.001], null, { noInk: 1 });
    return t;
  }
  function cord(g, a, b, col, r) {   // a から b への ひも(細い円柱)
    var A = new T.Vector3(a[0], a[1], a[2]), B = new T.Vector3(b[0], b[1], b[2]), d = B.clone().sub(A), L = d.length();
    var m = P(g, 'cylL', col || INK, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [r || 0.004, L, r || 0.004]);
    m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); m.userData.noInk = 1; return m;
  }
  function rankOf(it) { if (it && it.rank) return it.rank; var p = it ? it.price || 0 : 0; return p >= 400000 ? 'S' : p >= 100000 ? 'A' : p >= 20000 ? 'B' : p >= 2000 ? 'C' : 'D'; }
  function itemOf(id) { return (typeof ITEMS !== 'undefined' && ITEMS && ITEMS[id]) || (window.DATA && DATA.ITEMS && DATA.ITEMS.filter(function (i) { return i.id === id; })[0]) || null; }
  function lookCol(it, def) { var c = it && it.look && it.look.color; return (typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c)) ? c : def; }
  /* 服の形(へっぽこの チュニックと同じ形を 少し大きく) */
  var shellGeo = null;
  function shell() {
    if (shellGeo) return shellGeo;
    var pts = [[0.248, -0.08], [0.262, -0.04], [0.244, 0.05], [0.218, 0.13], [0.217, 0.21], [0.21, 0.29], [0.184, 0.35], [0.126, 0.4], [0.07, 0.418]].map(function (p) { return new T.Vector2(p[0], p[1]); });
    shellGeo = new T.LatheGeometry(pts, 22); shellGeo.userData.shared = true; return shellGeo;
  }
  function shellPart(g, col, o) { return P(g, shell(), col, [0, 0, 0], [1, 1, 0.86], null, o); }
  function shellTex(g, t, o) { return texPart(g, shell(), t, [0, 0, 0], [1, 1, 0.86], null, o); }
  function belt(g, col, h, r) { return P(g, 'cyl', col, [0, 0, 0], [r || 0.222, h || 0.05, (r || 0.222) * 0.88]); }
  function handle(g, col, y0, y1, r) { return P(g, 'cyl', col, [0, (y0 + y1) / 2, 0], [r || 0.019, y1 - y0, r || 0.019]); }

  /* =====================================================================
     右手の武器(1本ずつ)
     ===================================================================== */
  var W = {};
  W.__toy_sword = function (g, it) {   // 何も持っていないときの おもちゃの剣(町・タイトル用)
    handle(g, '#b07a45', -0.1, 0.05, 0.02);
    P(g, 'box', '#c9955a', [0, 0.065, 0], [0.13, 0.03, 0.04]);
    P(g, 'box', '#f0d6a4', [0, 0.27, 0], [0.055, 0.38, 0.02]);
    P(g, 'sph', '#e0483e', [0, -0.115, 0], 0.025);
    return { two: 1 };
  };
  W.wooden_stick = function (g) {   // 高級ひのきの棒: きれいな白木 + 金の帯 + むらさきの ふさ(高級そう)
    P(g, 'cyl', '#ecd29c', [0, 0.18, 0], [0.024, 0.6, 0.024]);
    P(g, 'cyl', '#d9b878', [0, 0.18, 0], [0.0245, 0.012, 0.0245]); P(g, 'cyl', '#d9b878', [0, 0.36, 0], [0.0245, 0.012, 0.0245]);
    P(g, 'cyl', GOLD, [0, -0.02, 0], [0.027, 0.03, 0.027], null, { shiny: 1 });
    P(g, 'sph', '#ecd29c', [0, 0.48, 0], [0.024, 0.012, 0.024]);
    cord(g, [0, -0.12, 0], [0.01, -0.19, 0.01], '#8e44ad', 0.005);
    P(g, 'cone', '#8e44ad', [0.012, -0.22, 0.012], [0.02, 0.06, 0.02], [PI, 0, 0]);
    return { two: 1 };
  };
  W.oden_skewer = function (g) {   // おでんの串: こんにゃく・たまご・だいこん・ちくわ
    P(g, 'cylL', '#d8b27a', [0, 0.17, 0], [0.007, 0.56, 0.007]);
    P(g, geo('prism3'), '#8a7a6a', [0, 0.1, 0], [0.06, 0.03, 0.06], [PI / 2, 0, 0]);
    P(g, 'sph', '#f3dba2', [0, 0.2, 0], [0.042, 0.055, 0.042]);
    P(g, 'cyl', '#efd9a8', [0, 0.3, 0], [0.05, 0.055, 0.05]);
    P(g, 'cyl', '#c58a4a', [0, 0.39, 0], [0.028, 0.08, 0.028]);
    P(g, 'cyl', '#f1d7a0', [0, 0.39, 0], [0.018, 0.081, 0.018], null, { noInk: 1 });
    return {};
  };
  W.leek = function (g) {   // 長ネギ: 白い根元 → 緑の葉が 3本に わかれる
    P(g, 'cyl', '#f3f6e8', [0, 0.07, 0], [0.03, 0.36, 0.03]);
    P(g, 'cyl', '#c6e29e', [0, 0.28, 0], [0.029, 0.08, 0.029]);
    [[-0.35, 0.03], [0.05, 0], [0.4, -0.03]].forEach(function (a, i) { P(g, 'cone', i === 1 ? '#5aa844' : '#6bb856', [a[1], 0.45, 0], [0.028, 0.34 - i * 0.03, 0.016], [0, 0, a[0]]); });
    for (var i = 0; i < 5; i++) P(g, 'cylL', '#e8dcc0', [(i - 2) * 0.007, -0.13, 0], [0.002, 0.04, 0.002], [0, 0, (i - 2) * 0.2]);
    return { two: 1 };
  };
  W.rubber_duck = function (g) {   // ゴムのアヒル
    var d = GR(g, 0, 0.07, 0.01);
    P(d, 'sph', '#ffd93b', [0, 0, 0], [0.085, 0.068, 0.1]);
    P(d, 'sph', '#ffd93b', [0, 0.1, 0.035], 0.056);
    P(d, 'sph', '#ff9f1a', [0, 0.092, 0.092], [0.036, 0.014, 0.034]);
    P(d, 'sph', INK, [-0.025, 0.115, 0.078], 0.009); P(d, 'sph', INK, [0.025, 0.115, 0.078], 0.009);
    P(d, 'sph', '#ffd93b', [0, 0.04, -0.095], [0.03, 0.03, 0.03], [0.6, 0, 0]);
    return {};
  };
  W.frying_pan = function (g) {   // フライパン: 黒い なべ + 木の持ち手。面は前向き
    handle(g, '#7a4a2a', -0.09, 0.06, 0.021);
    P(g, 'cyl', '#333333', [0, 0.11, 0], [0.016, 0.1, 0.016]);
    var pan = GR(g, 0, 0.3, 0);
    P(pan, 'cyl', '#3a3a3a', [0, 0, 0], [0.15, 0.028, 0.15], [PI / 2, 0, 0], { shiny: 1 });
    P(pan, 'torT', '#4a4a4a', [0, 0, 0.012], [0.15, 0.15, 0.4], null, { shiny: 1 });
    P(pan, 'cyl', '#555555', [0, 0, 0.0], [0.13, 0.03, 0.13], [PI / 2, 0, 0], { shiny: 1, noInk: 1 });
    P(pan, 'sph', '#ffffff', [-0.05, 0.05, 0.017], [0.035, 0.012, 0.003], [0, 0, 0.7], { basic: 1, a: 0.55 });
    return {};
  };
  W.wet_umbrella = function (g) {   // ぬれたかさ: 少し開いた 青いかさ + しずく
    P(g, 'cylL', '#6b6b6b', [0, 0.22, 0], [0.01, 0.7, 0.01]);
    P(g, GL.geo.torT, '#7a4a2a', [0.035, -0.13, 0], [0.036, 0.036, 0.6], [0, 0, PI]);
    P(g, 'cone', '#4a7fd4', [0, 0.34, 0], [0.11, 0.42, 0.11]);
    P(g, 'torT', '#3a68b8', [0, 0.13, 0], [0.11, 0.11, 0.3], [PI / 2, 0, 0]);
    P(g, 'cone', '#bbbbbb', [0, 0.58, 0], [0.01, 0.05, 0.01]);
    var drops = [];
    [[0.07, 0.1, 0.06], [-0.08, 0.05, 0.02], [0.02, -0.02, 0.09]].forEach(function (p) { var d = P(g, 'sph', '#9fdcff', p, [0.014, 0.02, 0.014], null, { a: 0.85, dyn: 1 }); drops.push(d); });
    return { two: 1, tick: function (t) { drops.forEach(function (d, i) { var k = (t * 0.7 + i * 0.33) % 1; d.position.y = 0.12 - k * 0.3; d.material.opacity = 0.85 * (1 - k); }); } };
  };
  W.magic_wand = function (g) {   // まほうのつえ: むらさきの つえ + 金の星(光る・回る)
    P(g, 'cyl', '#9b59b6', [0, 0.12, 0], [0.015, 0.4, 0.015]);
    P(g, 'cyl', GOLD, [0, 0.31, 0], [0.019, 0.02, 0.019], null, { shiny: 1 }); P(g, 'cyl', GOLD, [0, -0.06, 0], [0.018, 0.02, 0.018], null, { shiny: 1 });
    var st = GR(g, 0, 0.39, 0); st.userData.dyn = 1;
    P(st, geo('star'), GOLD, [0, 0, 0], [0.07, 0.07, 0.07], null, { glow: '#8a6a00', shiny: 1 });
    var gl = glow(g, '#ffd860', [0, 0.39, 0], 0.22, 0.5);
    var sp = sparkles(g, '#fff3b0', [[0.09, 0.46, 0.02], [-0.08, 0.33, 0.03], [0.05, 0.28, -0.03]], 0.08);
    return { tick: function (t) { st.rotation.y = t * 1.6; gl.material.opacity = 0.4 + 0.2 * Math.sin(t * 4); twinkle(sp, t); } };
  };
  W.steel_sword = function (g) {   // 保証書つきの剣: ちゃんとした剣。保証書(ぶあつい)が ぶら下がる
    handle(g, '#6b4226', -0.11, 0.05, 0.02);
    for (var i = 0; i < 4; i++) P(g, 'torT', '#4a2e1a', [0, -0.09 + i * 0.04, 0], [0.021, 0.021, 0.3], [PI / 2, 0, 0], { noInk: 1 });
    P(g, 'sph', '#b0b7c3', [0, -0.13, 0], 0.028, null, { shiny: 1 });
    P(g, 'box', '#9aa3b0', [0, 0.065, 0], [0.18, 0.032, 0.045], null, { shiny: 1 });
    P(g, 'boxS', '#dfe5ee', [0, 0.3, 0], [0.056, 0.44, 0.012], null, { shiny: 1 });
    P(g, 'boxS', '#b8c2cf', [0, 0.29, 0.0065], [0.012, 0.38, 0.002], null, { noInk: 1 });
    P(g, 'cone', '#dfe5ee', [0, 0.55, 0], [0.04, 0.07, 0.0085], [0, PI / 4, 0], { shiny: 1 });
    cord(g, [0.07, 0.06, 0.01], [0.09, -0.03, 0.03], '#e0483e', 0.004);
    var w = GR(g, 0.095, -0.09, 0.035); w.rotation.set(0.1, -0.3, 0.12);
    P(w, 'box', '#fffdf4', [0, 0, 0], [0.1, 0.13, 0.034]);
    for (var k = 0; k < 4; k++) P(w, 'boxS', '#c9c2b0', [0, 0.035 - k * 0.022, 0.0175], [0.07, 0.006, 0.002], null, { noInk: 1 });
    P(w, 'cyl', '#e0483e', [0.025, -0.045, 0.018], [0.014, 0.003, 0.014], [PI / 2, 0, 0], { noInk: 1 });
    return { two: 1 };
  };
  W.smartphone = function (g) {   // スマホ: 光る画面(でんち 23%)
    var ph = GR(g, 0, 0.085, 0.012);
    P(ph, 'box', '#222222', [0, 0, 0], [0.085, 0.165, 0.014], null, { shiny: 1 });
    var t = tex(64, 128, function (c, w, h) {
      var gr = c.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#7fe0ff'); gr.addColorStop(1, '#c39bff'); c.fillStyle = gr; c.fillRect(0, 0, w, h);
      var cols = ['#ff8fc8', '#ffd84d', '#9be38a', '#ffb35c', '#8fd3ff', '#ffffff'];
      for (var i = 0; i < 12; i++) { c.fillStyle = cols[i % 6]; c.fillRect(8 + (i % 3) * 18, 26 + Math.floor(i / 3) * 20, 12, 12); }
      c.fillStyle = '#fff'; c.fillRect(38, 6, 18, 8); c.fillStyle = '#ff6a6a'; c.fillRect(39, 7, 4, 6); c.fillStyle = '#222'; c.font = 'bold 9px sans-serif'; c.fillText('23%', 10, 14);
    });
    texPart(ph, GL.geo.plane, t, [0, 0, 0.0075], [0.072, 0.145, 1], null, { basic: 1, noInk: 1 });
    P(ph, 'cyl', '#ff8fc8', [0, -0.02, -0.011], [0.018, 0.008, 0.018], [PI / 2, 0, 0]);
    return {};
  };
  W.bundle_of_bills = function (g) {   // 札束: 帯つきの お札の束。ランク高め = 金色の光
    var b = GR(g, 0, 0.1, 0.01);
    var t = tex(64, 128, function (c, w, h) { c.fillStyle = '#d9ecc4'; c.fillRect(0, 0, w, h); c.strokeStyle = '#7cb86a'; c.lineWidth = 4; c.strokeRect(4, 4, w - 8, h - 8); c.fillStyle = '#5c9a4c'; c.font = '900 34px sans-serif'; c.textAlign = 'center'; c.fillText('¥', w / 2, h / 2 + 12); c.beginPath(); c.arc(w / 2, h * 0.2, 9, 0, 7); c.stroke(); });
    P(b, 'boxS', '#cfe6b8', [0, 0, 0], [0.085, 0.17, 0.045]);
    texPart(b, GL.geo.plane, t, [0, 0, 0.0231], [0.085, 0.17, 1], null, { noInk: 1 });
    P(b, 'boxS', '#f6f0dc', [0, 0.0, 0], [0.089, 0.03, 0.05], null, { noInk: 1 });
    [[-0.3, 0.02], [0.25, -0.015]].forEach(function (a) { var f = P(b, 'boxS', '#d4eac0', [a[1], 0.03, -0.028], [0.085, 0.17, 0.003], [0, 0, a[0]]); f.userData.noInk = 1; });
    var gl = glow(g, '#ffe27a', [0, 0.11, 0.03], 0.24, 0.3);
    return { tick: function (t) { gl.material.opacity = 0.25 + 0.15 * Math.sin(t * 3); } };
  };
  W.legend_sword = function (g) {   // 伝説の剣: 金の つば(羽)・青い宝石・光る刃・きらきら。ねふだが ついたまま
    handle(g, '#5b3a8c', -0.12, 0.05, 0.022);
    for (var i = 0; i < 5; i++) P(g, 'torT', GOLD, [0, -0.1 + i * 0.035, 0], [0.023, 0.023, 0.3], [PI / 2, 0, 0], { shiny: 1, noInk: 1 });
    P(g, 'sph', GOLD, [0, -0.145, 0], 0.036, null, { shiny: 1 });
    P(g, geo('gem'), '#e0483e', [0, -0.145, 0.022], [0.02, 0.02, 0.012], null, { shiny: 1, glow: '#5a0000' });
    P(g, 'box', GOLD, [0, 0.075, 0], [0.08, 0.06, 0.055], null, { shiny: 1 });
    [-1, 1].forEach(function (sd) {   // 金の羽の つば
      P(g, 'sph', GOLD, [sd * 0.085, 0.09, 0], [0.07, 0.024, 0.03], [0, 0, sd * 0.45], { shiny: 1 });
      P(g, 'cone', GOLD, [sd * 0.15, 0.13, 0], [0.022, 0.09, 0.02], [0, 0, -sd * 0.9], { shiny: 1 });
      P(g, 'cone', GOLDD, [sd * 0.12, 0.05, 0], [0.018, 0.06, 0.018], [0, 0, -sd * 2.3], { shiny: 1 });
    });
    P(g, geo('gem'), '#3aa0ff', [0, 0.078, 0.03], [0.026, 0.03, 0.014], null, { shiny: 1, glow: '#0a3a80' });
    P(g, 'boxS', '#f4f8ff', [0, 0.38, 0], [0.072, 0.56, 0.014], null, { shiny: 1 });
    var core = P(g, 'boxS', '#bfe6ff', [0, 0.37, 0.0075], [0.018, 0.5, 0.002], null, { basic: 1, noInk: 1, dyn: 1 });
    P(g, 'boxS', '#bfe6ff', [0, 0.37, -0.0075], [0.018, 0.5, 0.002], null, { basic: 1, noInk: 1 });
    P(g, 'cone', '#f4f8ff', [0, 0.705, 0], [0.051, 0.09, 0.01], [0, PI / 4, 0], { shiny: 1 });
    tag(g, [-0.11, 0.06, 0.02], [0, 0, 0.3]);
    var gl1 = glow(g, '#6fb8ff', [0, 0.42, 0.02], 0.42, 0.3), gl2 = glow(g, '#ffd870', [0, 0.08, 0.04], 0.2, 0.4);
    var sp = sparkles(g, '#ffffff', [[0.07, 0.6, 0.03], [-0.06, 0.45, 0.03], [0.05, 0.28, 0.03], [-0.04, 0.7, 0.02], [0.1, 0.12, 0.03]], 0.09);
    return { two: 1, tick: function (t) { var k = 0.5 + 0.5 * Math.sin(t * 2.6); gl1.material.opacity = 0.15 + 0.2 * k; gl2.material.opacity = 0.25 + 0.2 * k; core.material.color.setRGB(0.6 + 0.3 * k, 0.85 + 0.1 * k, 1); twinkle(sp, t); } };
  };

  /* =====================================================================
     左手(盾は 前うでに ベルトで。にぎる物は 左手で)
     ===================================================================== */
  var LH = {};
  function shieldBase(g) { var s = GR(g, 0.035, 0, 0.04); s.rotation.set(0, 0.55, 0); return s; }
  LH.cardboard_shield = function (g) {
    var s = shieldBase(g);
    P(s, 'box', '#c8995c', [0, 0, 0], [0.2, 0.25, 0.025]);
    P(s, 'boxS', '#e9d8a6', [0, 0.06, 0.013], [0.2, 0.035, 0.003], null, { noInk: 1 }); P(s, 'boxS', '#e9d8a6', [0.05, 0, 0.013], [0.035, 0.25, 0.003], null, { noInk: 1 });
    P(s, 'boxS', '#5a3d2b', [-0.03, -0.05, 0.013], [0.09, 0.008, 0.002], [0, 0, 0.2], { noInk: 1 });
    return { shield: 1 };
  };
  LH.pot_lid = function (g) {
    var s = shieldBase(g);
    P(s, 'hemi', '#c9ced6', [0, 0, 0], [0.14, 0.14, 0.05], [PI / 2, 0, 0], { shiny: 1 });
    P(s, 'torT', '#aab1bb', [0, 0, 0], [0.142, 0.142, 0.3], null, { shiny: 1 });
    P(s, 'sph', '#333333', [0, 0, 0.055], [0.03, 0.03, 0.02], null, { shiny: 1 });
    return { shield: 1 };
  };
  LH.pizza_box = function (g) {
    var s = shieldBase(g);
    P(s, 'box', '#fbf6ea', [0, 0, 0], [0.25, 0.25, 0.035]);
    P(s, 'cyl', '#e0483e', [0, 0, 0.018], [0.06, 0.004, 0.06], [PI / 2, 0, 0], { noInk: 1 });
    P(s, 'cyl', '#ffd84d', [0, 0, 0.0195], [0.03, 0.004, 0.03], [PI / 2, 0, 0], { noInk: 1 });
    P(s, geo('prism3'), '#ffcc55', [0.1, -0.13, 0], [0.05, 0.01, 0.05], [0, 0, 0]);
    return { shield: 1 };
  };
  LH.wooden_shield = function (g) {
    var s = shieldBase(g);
    P(s, 'cyl', '#b67a3e', [0, 0, 0], [0.13, 0.03, 0.13], [PI / 2, 0, 0]);
    P(s, 'torT', '#7a7f88', [0, 0, 0.0], [0.13, 0.13, 0.5], null, { shiny: 1 });
    for (var i = -1; i <= 1; i++) P(s, 'boxS', '#a06a34', [i * 0.06, 0, 0.0155], [0.004, 0.22, 0.002], null, { noInk: 1 });
    P(s, geo('star'), '#ffd84d', [0.02, 0.02, 0.02], [0.045, 0.045, 0.02]);
    P(s, geo('heart'), '#ff8fc8', [-0.06, -0.05, 0.02], [0.022, 0.022, 0.015]);
    return { shield: 1 };
  };
  LH.randoseru = function (g) {
    var s = shieldBase(g);
    P(s, 'box', '#d63a3a', [0, 0, 0], [0.2, 0.23, 0.11]);
    P(s, 'boxR', '#c02e2e', [0, 0.025, 0.055], [0.205, 0.2, 0.03]);
    P(s, 'box', GOLD, [0, -0.06, 0.072], [0.04, 0.03, 0.012], null, { shiny: 1 });
    P(s, 'torT', '#333333', [0, 0.13, 0], [0.04, 0.03, 0.5], [0, PI / 2, 0]);
    return { shield: 1 };
  };
  LH.manhole = function (g) {
    var s = shieldBase(g);
    P(s, 'cyl', '#55585e', [0, 0, 0], [0.15, 0.03, 0.15], [PI / 2, 0, 0], { shiny: 1 });
    var t = tex(128, 128, function (c, w, h) { c.fillStyle = '#6b6e74'; c.fillRect(0, 0, w, h); c.strokeStyle = '#44474c'; c.lineWidth = 5; for (var r = 14; r < 64; r += 14) { c.beginPath(); c.arc(64, 64, r, 0, 7); c.stroke(); } for (var a = 0; a < 8; a++) { c.beginPath(); c.moveTo(64, 64); c.lineTo(64 + Math.cos(a * PI / 4) * 64, 64 + Math.sin(a * PI / 4) * 64); c.stroke(); } });
    texPart(s, GL.geo.circ, t, [0, 0, 0.0155], [0.14, 0.14, 1], null, { noInk: 1, shiny: 1 });
    return { shield: 1 };
  };
  LH.hero_shield = function (g) {   // 勇者の盾: 青い盾 + 金のふち + 金の紋章 + 赤い宝石(光る)
    var s = shieldBase(g);
    P(s, geo('heater'), GOLD, [0, 0.01, -0.006], [0.125, 0.125, 0.1], null, { shiny: 1 });
    P(s, geo('heater'), '#2f6fd6', [0, 0.012, 0.004], [0.108, 0.108, 0.1], null, { shiny: 1 });
    P(s, 'boxS', GOLD, [0, 0.0, 0.024], [0.022, 0.19, 0.008], null, { shiny: 1 });
    P(s, 'boxS', GOLD, [0, 0.045, 0.024], [0.15, 0.022, 0.008], null, { shiny: 1 });
    [-1, 1].forEach(function (sd) { P(s, geo('feather'), WHITE, [sd * 0.025, 0.05, 0.03], [sd * 0.09, 0.09, 0.3], [0, 0, -sd * 0.9]); });
    P(s, geo('gem'), '#e0483e', [0, 0.045, 0.034], [0.024, 0.024, 0.014], null, { shiny: 1, glow: '#600000' });
    var gl = glow(s, '#7fb8ff', [0, 0.04, 0.05], 0.24, 0.3);
    var sp = sparkles(s, '#ffffff', [[0.08, 0.1, 0.05], [-0.07, -0.08, 0.05]], 0.08);
    return { shield: 1, tick: function (t) { gl.material.opacity = 0.22 + 0.15 * Math.sin(t * 2.4); twinkle(sp, t); } };
  };
  LH.homework = function (g) {   // 宿題: プリントの束(赤い × つき)
    var s = GR(g, 0, 0.02, 0.06); s.rotation.set(-0.3, 0.2, 0.15);
    for (var i = 0; i < 3; i++) P(s, 'boxS', i ? '#f6f3ea' : '#ffffff', [i * 0.008, i * 0.006, -i * 0.004], [0.15, 0.2, 0.003], [0, 0, i * 0.08]);
    P(s, 'boxS', '#e0483e', [-0.03, 0.05, 0.003], [0.05, 0.008, 0.001], [0, 0, 0.78], { noInk: 1 }); P(s, 'boxS', '#e0483e', [-0.03, 0.05, 0.003], [0.05, 0.008, 0.001], [0, 0, -0.78], { noInk: 1 });
    for (var k = 0; k < 4; k++) P(s, 'boxS', '#bbbbbb', [0.01, -0.01 - k * 0.025, 0.003], [0.1, 0.005, 0.001], null, { noInk: 1 });
    return { held: 1 };
  };
  LH.plushie = function (g) {   // ぬいぐるみ(くま)
    var s = GR(g, 0, 0.05, 0.05);
    P(s, 'sph', '#c8a27a', [0, 0, 0], [0.07, 0.08, 0.06]);
    P(s, 'sph', '#c8a27a', [0, 0.11, 0.01], 0.06);
    P(s, 'sph', '#c8a27a', [-0.045, 0.16, 0], 0.022); P(s, 'sph', '#c8a27a', [0.045, 0.16, 0], 0.022);
    P(s, 'sph', '#f2dcc0', [0, 0.095, 0.055], [0.026, 0.02, 0.015]);
    P(s, 'sph', INK, [-0.022, 0.125, 0.052], 0.007); P(s, 'sph', INK, [0.022, 0.125, 0.052], 0.007);
    P(s, 'sph', '#ff8fc8', [0, 0.05, 0.05], [0.04, 0.02, 0.015]);
    return { held: 1 };
  };
  LH.mama_bento = function (g) {   // ママの愛妻弁当: ピンクの ふろしき包み(上で 結んだ)
    var s = GR(g, 0, -0.08, 0.03);
    var t = dots('#ff9fcf', '#ffffff', 4);
    texPart(s, GL.geo.box, t, [0, 0, 0], [0.16, 0.08, 0.11]);
    P(s, 'sph', '#ff8fc8', [-0.025, 0.055, 0], [0.03, 0.04, 0.02], [0, 0, 0.5]); P(s, 'sph', '#ff8fc8', [0.025, 0.055, 0], [0.03, 0.04, 0.02], [0, 0, -0.5]);
    P(s, 'sph', '#ff7ab8', [0, 0.045, 0], 0.02);
    P(s, geo('heart'), '#e0483e', [0, 0, 0.058], [0.018, 0.018, 0.01], null, { noInk: 1 });
    return { held: 1 };
  };

  /* =====================================================================
     あたま(頭の中心が 原点。髪の てっぺん ≈ 0.3)
     ===================================================================== */
  var HD = {};
  HD.party_hat = function (g) {
    var h = GR(g, 0.05, 0.36, 0); h.rotation.z = -0.25;
    var t = stripes(['#ff8fc8', '#ffd84d', '#8fd3ff'], 6, false);
    texPart(h, GL.geo.cone, t, [0, 0, 0], [0.12, 0.3, 0.12]);
    P(h, 'sph', '#ffffff', [0, 0.16, 0], 0.035);
    cord(g, [0.2, 0.25, 0.05], [0.24, -0.15, 0.1], '#ffffff', 0.003);
    return { showHair: 1 };
  };
  HD.leather_cap = function (g) {
    P(g, 'hemi', '#8a5a2b', [0, 0.06, 0], [0.32, 0.24, 0.32]);
    P(g, 'cyl', '#7a4c22', [0, 0.07, 0.22], [0.18, 0.02, 0.14]);
    P(g, 'sph', '#7a4c22', [0, 0.3, 0], 0.025);
    tag(g, [0.27, 0.08, 0.1], [0, 0, 0.2]);
    return {};
  };
  HD.bucket = function (g) {   // バケツ: 目の近くまで すっぽり。ずれる
    var b = GR(g, 0, 0.2, 0);
    P(b, geo('bucket'), '#a9b9cc', [0, 0, 0], [0.34, 0.36, 0.34], [PI, 0, 0], { shiny: 1 });
    P(b, 'cyl', '#a9b9cc', [0, 0.18, 0], [0.265, 0.02, 0.265], null, { shiny: 1 });
    P(b, 'torT', '#8ea0b6', [0, -0.18, 0], [0.34, 0.34, 0.5], [PI / 2, 0, 0], { shiny: 1 });
    P(b, GL.geo.torT, '#777777', [0, -0.08, 0], [0.34, 0.2, 0.3], [0, 0, PI]);
    return { slip: 1 };
  };
  HD.rice_bowl = function (g) {
    var b = GR(g, 0, 0.11, 0);
    P(b, 'hemi', '#fbf8f0', [0, 0, 0], [0.33, 0.25, 0.33]);
    P(b, 'torT', '#3a6fc4', [0, 0.06, 0], [0.31, 0.31, 0.3], [PI / 2, 0, 0], { noInk: 1 });
    P(b, 'cyl', '#efe9dc', [0, 0.25, 0], [0.11, 0.035, 0.11]);
    P(b, 'torT', '#e9e2d2', [0, 0, 0], [0.33, 0.33, 0.4], [PI / 2, 0, 0]);
    return { slip: 1 };
  };
  HD.octopus_hat = function (g) {   // タコが 頭に のっている
    var o = GR(g, 0, 0.3, -0.02);
    P(o, 'sph', '#ff7a6a', [0, 0.06, -0.02], [0.2, 0.2, 0.2]);
    for (var i = 0; i < 8; i++) { var a = i / 8 * PI * 2; P(o, 'cap', '#ff7a6a', [Math.sin(a) * 0.22, -0.08, Math.cos(a) * 0.2], [0.07, 0.11, 0.07], [Math.cos(a) * 0.9, 0, -Math.sin(a) * 0.9]); }
    P(o, 'sph', '#ffffff', [-0.07, 0.04, 0.16], [0.045, 0.05, 0.03]); P(o, 'sph', '#ffffff', [0.07, 0.04, 0.16], [0.045, 0.05, 0.03]);
    P(o, 'sph', INK, [-0.07, 0.035, 0.185], 0.02); P(o, 'sph', INK, [0.07, 0.035, 0.185], 0.02);
    P(o, 'cyl', '#ff5a4a', [0, -0.02, 0.2], [0.025, 0.05, 0.025], [PI / 2, 0, 0]);
    return {};
  };
  HD.pudding_hat = function (g) {   // プリン + クリーム + さくらんぼ
    var p = GR(g, 0, 0.3, 0);
    P(p, geo('taper'), '#ffd45c', [0, 0.08, 0], [0.2, 0.18, 0.2]);
    P(p, 'cyl', '#9a5a24', [0, 0.18, 0], [0.162, 0.03, 0.162]);
    P(p, 'sph', '#fffaf0', [0, 0.22, 0], [0.08, 0.05, 0.08]);
    P(p, 'sph', '#e0283e', [0.01, 0.285, 0], 0.03, null, { shiny: 1 });
    P(p, 'cyl', '#fbf8f0', [0, -0.02, 0], [0.26, 0.018, 0.26]);
    return {};
  };
  HD.neko_ears = function (g) {
    P(g, geo('arc'), '#333333', [0, 0.02, 0.02], [0.32, 0.32, 0.3], [0, 0, 0]);
    [-1, 1].forEach(function (sd) {
      P(g, 'cone', '#f1e6da', [sd * 0.18, 0.3, 0.02], [0.09, 0.16, 0.05], [0, 0, -sd * 0.35]);
      P(g, 'cone', '#ffb0c8', [sd * 0.18, 0.29, 0.045], [0.05, 0.1, 0.02], [0, 0, -sd * 0.35], { noInk: 1 });
    });
    return { showHair: 1 };
  };
  HD.bike_helmet = function (g) {
    P(g, 'hemi', '#3fb0ff', [0, 0.06, -0.01], [0.345, 0.3, 0.37], null, { shiny: 1 });
    for (var i = -1; i <= 1; i++) P(g, 'box', '#2a2a2a', [i * 0.09, 0.3, 0.02], [0.04, 0.03, 0.2], [0, 0, -i * 0.25]);
    P(g, 'boxR', '#2a2a2a', [0, 0.12, 0.31], [0.24, 0.05, 0.06], [0.3, 0, 0]);
    cord(g, [-0.27, 0.0, 0.08], [-0.12, -0.27, 0.15], '#2a2a2a', 0.006); cord(g, [0.27, 0.0, 0.08], [0.12, -0.27, 0.15], '#2a2a2a', 0.006);
    return { slip: 1 };
  };
  HD.steel_helm = function (g) {   // 特注のかぶと: 騎士の かぶと + 赤い羽かざり + 金のふち
    P(g, 'hemi', '#c4ccd8', [0, 0.03, -0.005], [0.36, 0.36, 0.365], null, { shiny: 1 });
    P(g, 'torT', GOLD, [0, 0.035, 0], [0.362, 0.365, 0.6], [PI / 2, 0, 0], { shiny: 1 });
    P(g, geo('arc'), GOLD, [0, 0.03, 0], [0.34, 0.34, 0.35], [0, PI / 2, 0], { shiny: 1 });
    P(g, 'boxR', '#aeb7c4', [0, 0.2, 0.33], [0.045, 0.12, 0.03], [-0.35, 0, 0], { shiny: 1 });   // はなの ガード(上に はね上げてある)
    [-1, 1].forEach(function (sd) { P(g, 'boxR', '#aeb7c4', [sd * 0.31, -0.02, 0.0], [0.05, 0.2, 0.22], null, { shiny: 1 }); P(g, 'sph', GOLD, [sd * 0.335, 0.02, 0.05], 0.018, null, { shiny: 1 }); });
    for (var i = 0; i < 5; i++) P(g, 'sph', i % 2 ? '#ff5a5a' : '#e0283e', [0, 0.4 - i * 0.02, -0.04 - i * 0.06], [0.04, 0.09, 0.06], [-0.6 - i * 0.2, 0, 0]);
    return { slip: 1 };
  };
  HD.fake_crown = function (g) {   // 王冠(にせもの): 少し ななめ。宝石は プラスチックっぽい
    var c = GR(g, 0.03, 0.33, 0); c.rotation.set(0.05, 0, -0.22);
    P(c, 'cyl', GOLD, [0, 0, 0], [0.17, 0.08, 0.17], null, { shiny: 1 });
    for (var i = 0; i < 6; i++) { var a = i / 6 * PI * 2; P(c, 'cone', GOLD, [Math.sin(a) * 0.16, 0.08, Math.cos(a) * 0.16], [0.035, 0.09, 0.02], [0, a, 0], { shiny: 1 }); P(c, 'sph', GOLD, [Math.sin(a) * 0.16, 0.13, Math.cos(a) * 0.16], 0.016, null, { shiny: 1 }); }
    ['#e0483e', '#3aa0ff', '#5fcf5f'].forEach(function (col, i) { var a = (i - 1) * 0.6; P(c, geo('gem'), col, [Math.sin(a) * 0.172, 0, Math.cos(a) * 0.172], [0.025, 0.025, 0.012], [0, a, 0], { shiny: 1 }); });
    tag(c, [0.17, -0.01, 0.05], [0, 0, 0.3]);
    return { showHair: 1 };
  };
  HD.alien_antenna = function (g) {   // 宇宙人のアンテナ: ばねで ゆれる 光る玉
    P(g, geo('arc'), '#6a6a8a', [0, 0.02, 0.02], [0.32, 0.32, 0.3], null, { shiny: 1 });
    var tips = [];
    [-1, 1].forEach(function (sd) {
      var a = GR(g, sd * 0.14, 0.3, 0.02); a.userData.dyn = 1;
      P(a, geo('coil'), '#9aa0b8', [0, 0.08, 0], [0.018, 0.16, 0.018], null, { shiny: 1 });
      P(a, 'sph', '#7dff7a', [0, 0.18, 0], 0.045, null, { glow: '#2a8a2a', shiny: 1 });
      glow(a, '#9dff9a', [0, 0.18, 0], 0.22, 0.6);
      tips.push(a);
    });
    return { showHair: 1, tick: function (t) { tips.forEach(function (a, i) { a.rotation.z = Math.sin(t * 5 + i * 2) * 0.18; a.rotation.x = Math.cos(t * 4 + i) * 0.1; }); } };
  };

  /* =====================================================================
     かお(目 (±0.10, -0.04, 0.27)・はな (0, -0.075, 0.285)・口 (0, -0.11, 0.27))
     ===================================================================== */
  var FC = {};
  FC.red_nose = function (g) { P(g, 'sph', '#ff3b3b', [0, -0.07, 0.3], 0.045, null, { shiny: 1 }); };
  FC.glasses_3d = function (g) {
    P(g, 'boxS', '#ffffff', [0, -0.03, 0.3], [0.3, 0.085, 0.008]);
    P(g, 'boxS', '#ff4a4a', [-0.075, -0.035, 0.305], [0.09, 0.055, 0.003], null, { a: 0.75 });
    P(g, 'boxS', '#3aa0ff', [0.075, -0.035, 0.305], [0.09, 0.055, 0.003], null, { a: 0.75 });
    P(g, 'boxS', '#ffffff', [-0.16, -0.02, 0.16], [0.006, 0.03, 0.28]); P(g, 'boxS', '#ffffff', [0.16, -0.02, 0.16], [0.006, 0.03, 0.28]);
  };
  FC.mosquito_net = function (g) {
    P(g, 'torT', '#5a8a4a', [0, 0.18, 0], [0.36, 0.36, 0.4], [PI / 2, 0, 0]);
    P(g, 'cyl', '#3a5a3a', [0, -0.05, 0], [0.36, 0.46, 0.36], null, { a: 0.35, ds: 1 });
  };
  FC.fake_glasses = function (g) {   // ひげメガネ
    [-1, 1].forEach(function (sd) { P(g, 'torT', '#222222', [sd * 0.1, -0.035, 0.29], [0.055, 0.055, 0.5]); P(g, 'sph', '#5a3a22', [sd * 0.1, 0.045, 0.285], [0.06, 0.02, 0.02], [0, 0, sd * 0.2]); });
    P(g, 'sph', '#ffc9a0', [0, -0.08, 0.31], [0.04, 0.05, 0.04]);
    P(g, 'sph', '#5a3a22', [-0.045, -0.115, 0.3], [0.05, 0.022, 0.02], [0, 0, 0.3]); P(g, 'sph', '#5a3a22', [0.045, -0.115, 0.3], [0.05, 0.022, 0.02], [0, 0, -0.3]);
  };
  FC.face_pack = function (g) {   // パック(白い シートの目と口に 穴)
    var t = tex(256, 192, function (c, w, h) { c.fillStyle = 'rgba(255,255,255,.92)'; c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.ellipse(w / 2 - 37, h * 0.62, 17, 20, 0, 0, 7); c.fill(); c.beginPath(); c.ellipse(w / 2 + 37, h * 0.62, 17, 20, 0, 0, 7); c.fill(); c.beginPath(); c.ellipse(w / 2, h * 0.9, 16, 9, 0, 0, 7); c.fill(); });
    var m = texPart(g, new T.SphereGeometry(1, 20, 12, PI / 2 - 0.75, 1.5, 0.95, 1.15), t, [0, 0, 0], [0.315, 0.3, 0.3], null, { a: 1, noInk: 1 });
    m.geometry.userData.shared = false; m.userData.ownGeo = 1; m.renderOrder = 3;
  };
  FC.snorkel = function (g) {
    P(g, 'torT', '#ff8a2a', [0, -0.03, 0.29], [0.16, 0.07, 0.6]);
    P(g, 'boxS', '#8fd3ff', [0, -0.03, 0.29], [0.3, 0.1, 0.004], null, { a: 0.5 });
    P(g, 'torT', '#333333', [0, -0.02, 0], [0.31, 0.31, 0.3], [PI / 2 - 0.1, 0, 0]);
    P(g, 'cyl', '#ffd84d', [0.2, 0.06, 0.2], [0.018, 0.34, 0.018], [0, 0, -0.1]);
    P(g, 'sph', '#ff8a2a', [0.215, 0.24, 0.2], 0.025);
  };
  FC.eye_patch = function (g) {
    P(g, 'sph', '#222222', [-0.1, -0.035, 0.27], [0.065, 0.06, 0.03], [0, -0.35, 0]);
    P(g, 'torT', '#222222', [0, 0.02, 0], [0.31, 0.3, 0.3], [PI / 2 - 0.4, 0, 0.35]);
  };
  FC.sunglasses = function (g) {
    P(g, 'sph', '#1a1a1a', [-0.1, -0.035, 0.285], [0.07, 0.055, 0.02], [0, -0.35, 0], { shiny: 1 });
    P(g, 'sph', '#1a1a1a', [0.1, -0.035, 0.285], [0.07, 0.055, 0.02], [0, 0.35, 0], { shiny: 1 });
    P(g, 'boxS', '#1a1a1a', [0, -0.02, 0.3], [0.06, 0.012, 0.01]);
    P(g, 'boxS', '#1a1a1a', [-0.17, -0.02, 0.15], [0.008, 0.015, 0.28]); P(g, 'boxS', '#1a1a1a', [0.17, -0.02, 0.15], [0.008, 0.015, 0.28]);
  };
  FC.hero_mask = function (g) {   // 勇者のマスク: 目のまわりの 青い わく + 金のふち
    [-1, 1].forEach(function (sd) {
      P(g, 'torT', '#2f6fd6', [sd * 0.1, -0.035, 0.282], [0.05, 0.06, 1.2], [0, sd * 0.35, 0], { shiny: 1 });
      P(g, 'cone', '#2f6fd6', [sd * 0.19, -0.02, 0.23], [0.03, 0.08, 0.015], [0, sd * 0.9, -sd * 1.9]);
    });
    P(g, 'boxS', '#2f6fd6', [0, -0.03, 0.3], [0.06, 0.03, 0.02]);
    P(g, 'sph', GOLD, [0, -0.01, 0.31], 0.015, null, { shiny: 1 });
  };
  FC.granny_dentures = function (g) {   // おばあちゃんの入れ歯(口の前に)
    var d = GR(g, 0, -0.118, 0.285);
    P(d, geo('arc'), '#ff9aa8', [0, 0.012, 0], [0.05, 0.03, 0.35], [0, 0, PI]);
    for (var i = -2; i <= 2; i++) P(d, 'box', '#ffffff', [i * 0.018, 0, 0.006], [0.016, 0.02, 0.01]);
  };

  /* =====================================================================
     からだ(こしが 原点。服の半径 ≈ 0.2)
     ===================================================================== */
  var BD = {};
  BD.cloth_armor = function (g) {   // ブランドのふく: ピンク + もようの しるし
    var t = tex(64, 64, function (c, w, h) { c.fillStyle = '#ff8fc8'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(255,255,255,.55)'; c.font = '900 14px sans-serif'; c.fillText('B', 8, 22); c.fillText('B', 40, 54); c.fillStyle = 'rgba(255,216,77,.8)'; c.fillRect(38, 10, 6, 6); c.fillRect(6, 42, 6, 6); }, [6, 3]);
    shellTex(g, t);
    return { sleeve: '#ff8fc8' };
  };
  BD.bubble_wrap = function (g) {
    shellPart(g, '#e8f6ff', { a: 0.6 });
    for (var i = 0; i < 26; i++) { var a = i * 2.4, y = 0.0 + (i % 7) * 0.05; P(g, 'sph', '#ffffff', [Math.sin(a) * 0.235, y, Math.cos(a) * 0.205], 0.02, null, { a: 0.7 }); }
    return { sleeve: '#d6eefc' };
  };
  BD.apron = function (g) {
    P(g, 'box', '#ffffff', [0, 0.11, 0.19], [0.3, 0.38, 0.02], [-0.06, 0, 0]);
    P(g, 'box', '#ffb0c8', [0, 0.04, 0.205], [0.15, 0.08, 0.012], [-0.06, 0, 0]);
    P(g, geo('heart'), '#ff8fc8', [0, 0.24, 0.205], [0.03, 0.03, 0.01]);
    P(g, 'torT', '#ffffff', [0, 0.36, 0.06], [0.11, 0.08, 0.6], [1.0, 0, 0]);
    P(g, 'sph', '#ffffff', [-0.05, 0.08, -0.2], [0.05, 0.03, 0.02], [0, 0, 0.5]); P(g, 'sph', '#ffffff', [0.05, 0.08, -0.2], [0.05, 0.03, 0.02], [0, 0, -0.5]);
    return {};
  };
  BD.cardboard_robot = function (g) {
    P(g, 'box', '#c8995c', [0, 0.16, 0], [0.5, 0.46, 0.42]);
    P(g, 'cyl', '#e0483e', [-0.1, 0.24, 0.21], [0.03, 0.02, 0.03], [PI / 2, 0, 0]); P(g, 'cyl', '#3aa0ff', [0, 0.24, 0.21], [0.03, 0.02, 0.03], [PI / 2, 0, 0]); P(g, 'cyl', GOLD, [0.1, 0.24, 0.21], [0.03, 0.02, 0.03], [PI / 2, 0, 0]);
    for (var i = 0; i < 3; i++) P(g, 'boxS', '#8a6a3a', [0, 0.1 - i * 0.04, 0.211], [0.22, 0.01, 0.002], null, { noInk: 1 });
    P(g, 'boxS', '#e9d8a6', [0.18, 0.3, 0.211], [0.05, 0.12, 0.002], null, { noInk: 1 });
    return { sleeve: '#c8995c' };
  };
  BD.pajamas = function (g) { shellTex(g, stripes(['#bfe3ff', '#ffffff'], 4, true)); P(g, 'sph', '#ffd84d', [0, 0.28, 0.2], 0.018); P(g, 'sph', '#ffd84d', [0, 0.18, 0.215], 0.018); return { sleeve: '#bfe3ff' }; };
  BD.school_uniform = function (g) {
    shellPart(g, '#ffffff');
    P(g, 'torT', '#e0483e', [0, 0.405, 0.01], [0.12, 0.1, 0.6], [PI / 2 - 0.15, 0, 0]);
    var t = tex(96, 48, function (c, w, h) { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.strokeStyle = '#333'; c.lineWidth = 3; c.strokeRect(2, 2, w - 4, h - 4); c.fillStyle = '#333'; c.font = '900 20px sans-serif'; c.textAlign = 'center'; c.fillText('へっぽこ', w / 2, 32); });
    texPart(g, GL.geo.plane, t, [0.07, 0.26, 0.212], [0.11, 0.055, 1], [0, 0.3, 0], { noInk: 1 });
    return { sleeve: '#ffffff' };
  };
  BD.rice_cooker = function (g) {   // 炊飯器: 白い なべに すっぽり(頭は 上から出る)
    P(g, 'cyl', '#f7f4ee', [0, 0.14, 0], [0.3, 0.46, 0.3], null, { shiny: 1 });
    P(g, 'cyl', '#e9e4d8', [0, 0.39, 0], [0.29, 0.05, 0.29], null, { shiny: 1 });
    P(g, 'box', '#d8d2c4', [0, 0.16, 0.285], [0.2, 0.14, 0.03]);
    P(g, 'cyl', '#ff8a2a', [0.05, 0.16, 0.3], [0.025, 0.01, 0.025], [PI / 2, 0, 0], { glow: '#5a2a00' });
    P(g, 'boxS', '#333333', [-0.04, 0.18, 0.301], [0.08, 0.04, 0.003], null, { noInk: 1 });
    P(g, geo('arc'), '#888888', [0, 0.42, 0], [0.24, 0.12, 0.3], [0, PI / 2, 0]);
    return { sleeve: '#f7f4ee' };
  };
  BD.kotatsu = function (g) {   // こたつ: 四角い天板 + ふとん(地面まで)
    var t = tex(64, 64, function (c, w, h) { c.fillStyle = '#e0603e'; c.fillRect(0, 0, w, h); c.strokeStyle = '#ffd84d'; c.lineWidth = 3; for (var i = 0; i < 4; i++) { c.strokeRect(4 + i * 16, 4, 8, 8); } c.fillStyle = '#b8402a'; c.fillRect(0, 40, w, 6); }, [3, 1]);
    texPart(g, GL.geo.boxR, t, [0, -0.12, 0], [0.74, 0.44, 0.74]);
    P(g, 'box', '#a0683a', [0, 0.115, 0], [0.82, 0.05, 0.82]);
    P(g, 'sph', '#ff9a2a', [0.25, 0.16, 0.2], [0.05, 0.045, 0.05]);   // みかん
    P(g, 'sph', '#ff9a2a', [0.31, 0.16, 0.12], [0.045, 0.04, 0.045]);
    return {};
  };
  BD.fur_coat = function (g) {
    shellPart(g, '#c8a27a');
    for (var i = 0; i < 12; i++) { var a = i / 12 * PI * 2; P(g, 'sph', '#f2e6d4', [Math.sin(a) * 0.2, 0.38, Math.cos(a) * 0.15], 0.055); P(g, 'sph', '#f2e6d4', [Math.sin(a) * 0.26, -0.07, Math.cos(a) * 0.22], 0.05); }
    for (var k = 0; k < 6; k++) P(g, 'sph', '#f2e6d4', [0, 0.32 - k * 0.07, 0.205], 0.04);
    return { sleeve: '#c8a27a' };
  };
  BD.mithril_armor = function (g) {   // ミスリルの鎧: 青白く光る 金属 + 肩当て + 金のふち + 宝石
    shellPart(g, '#cfe8ff', { shiny: 1 });
    P(g, 'box', '#b8dcff', [0, 0.24, 0.17], [0.3, 0.22, 0.08], [-0.1, 0, 0], { shiny: 1 });
    P(g, 'torT', GOLD, [0, 0.13, 0.17], [0.15, 0.03, 0.5], [0, 0, 0], { shiny: 1 });
    [-1, 1].forEach(function (sd) { P(g, 'hemi', '#d8ecff', [sd * 0.2, 0.31, 0], [0.11, 0.08, 0.11], [0, 0, -sd * 0.5], { shiny: 1 }); P(g, 'torT', GOLD, [sd * 0.2, 0.31, 0], [0.11, 0.11, 0.3], [PI / 2, 0, -sd * 0.5], { shiny: 1 }); });
    P(g, geo('gem'), '#3aa0ff', [0, 0.27, 0.215], [0.03, 0.035, 0.015], null, { shiny: 1, glow: '#0a3a80' });
    var gl = glow(g, '#8fc8ff', [0, 0.27, 0.23], 0.22, 0.3), sp = sparkles(g, '#ffffff', [[0.12, 0.3, 0.2], [-0.13, 0.12, 0.2]], 0.08);
    return { sleeve: '#cfe8ff', tick: function (t) { gl.material.opacity = 0.2 + 0.12 * Math.sin(t * 2); twinkle(sp, t); } };
  };

  /* =====================================================================
     マント(布は へっぽこが ゆらす。cape = { len 長さ, w0 上の はば, w1 下の はば, col, tex, a })
     ===================================================================== */
  var CP = {};
  CP.towel = function (g) { return { cape: { len: 0.42, w0: 0.15, w1: 0.2, tex: stripes(['#ffffff', '#8fd3ff', '#ffffff', '#ffffff'], 8, false) } }; };
  CP.ghost_sheet = function (g) {
    var t = tex(64, 64, function (c, w, h) { c.fillStyle = '#fbfbff'; c.fillRect(0, 0, w, h); c.fillStyle = '#333'; c.beginPath(); c.ellipse(24, 22, 5, 7, 0, 0, 7); c.fill(); c.beginPath(); c.ellipse(40, 22, 5, 7, 0, 0, 7); c.fill(); c.beginPath(); c.ellipse(32, 36, 6, 4, 0, 0, 7); c.fill(); });
    return { cape: { len: 0.95, w0: 0.2, w1: 0.36, tex: t } };
  };
  CP.raincoat = function (g) { P(g, 'sph', '#ffd84d', [0, 0.02, 0.02], [0.2, 0.08, 0.12]); return { cape: { len: 0.7, w0: 0.17, w1: 0.3, col: '#ffd84d', a: 0.85 } }; };
  CP.furoshiki_cape = function (g, it) {
    var col = lookCol(it, '#e0483e');
    var t = tex(64, 64, function (c, w, h) { c.fillStyle = col; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 3; for (var i = 0; i < 2; i++) for (var j = 0; j < 2; j++) { var x = 16 + i * 32, y = 16 + j * 32; c.beginPath(); c.arc(x, y, 9, 0.3, 5); c.stroke(); c.beginPath(); c.arc(x + 4, y + 2, 4, 3, 8); c.stroke(); } }, [3, 4]);
    var k = GR(g, 0, 0.03, 0.2); P(k, 'sph', col, [0, 0, 0], 0.04); P(k, 'sph', col, [-0.05, -0.01, 0], [0.045, 0.028, 0.02], [0, 0, 0.6]); P(k, 'sph', col, [0.05, -0.01, 0], [0.045, 0.028, 0.02], [0, 0, -0.6]);
    return { cape: { len: 0.62, w0: 0.16, w1: 0.32, tex: t } };
  };
  CP.curtain = function (g) {
    var t = tex(64, 64, function (c, w, h) { c.fillStyle = '#f7e1ea'; c.fillRect(0, 0, w, h); for (var i = 0; i < 4; i++) { var x = (i % 2) * 32 + 16, y = Math.floor(i / 2) * 32 + 16; c.fillStyle = '#ff8fc8'; for (var p = 0; p < 5; p++) { c.beginPath(); c.arc(x + Math.cos(p * 1.26) * 6, y + Math.sin(p * 1.26) * 6, 5, 0, 7); c.fill(); } c.fillStyle = '#ffd84d'; c.beginPath(); c.arc(x, y, 4, 0, 7); c.fill(); } c.fillStyle = 'rgba(0,0,0,.06)'; for (var k = 0; k < 8; k++) c.fillRect(k * 8, 0, 3, h); }, [3, 5]);
    for (var i = -2; i <= 2; i++) P(g, 'torT', '#d9a400', [i * 0.07, 0.02, 0.0], [0.025, 0.025, 0.5], null, { shiny: 1 });
    return { cape: { len: 1.03, w0: 0.2, w1: 0.34, tex: t } };
  };
  CP.futon = function (g) { return { cape: { len: 0.86, w0: 0.22, w1: 0.37, tex: dots('#8fb8ff', '#ffffff', 3), back: 0.34 } }; };
  CP.hero_cape = function (g) {   // 勇者のマント: 赤 + 金のふち。とめ具に 宝石(光る)
    var t = tex(64, 128, function (c, w, h) { c.fillStyle = '#d8362f'; c.fillRect(0, 0, w, h); c.fillStyle = '#ffd84d'; c.fillRect(0, 0, 5, h); c.fillRect(w - 5, 0, 5, h); c.fillRect(0, h - 8, w, 8); c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(14, 0, 6, h); });
    var k = GR(g, 0, 0.03, 0.2);
    P(k, 'cyl', GOLD, [0, 0, 0], [0.05, 0.02, 0.05], [PI / 2, 0, 0], { shiny: 1 });
    P(k, geo('gem'), '#3aa0ff', [0, 0, 0.015], [0.025, 0.025, 0.012], null, { shiny: 1, glow: '#0a3a80' });
    var gl = glow(k, '#bfe6ff', [0, 0, 0.03], 0.25, 0.5);
    return { cape: { len: 0.88, w0: 0.17, w1: 0.34, tex: t }, tick: function (tm) { gl.material.opacity = 0.35 + 0.2 * Math.sin(tm * 3); } };
  };
  CP.fake_wings = function (g) {   // 天使の羽(つくりもの): せなかで ぱたぱた
    var wings = [];
    [-1, 1].forEach(function (sd) {
      var w = GR(g, sd * 0.06, 0.02, -0.04); w.userData.dyn = 1;
      for (var i = 0; i < 4; i++) P(w, geo('feather'), i % 2 ? '#f4f4ff' : WHITE, [sd * 0.02, -0.02 - i * 0.03, -i * 0.01], [sd * (0.34 - i * 0.05), 0.34 - i * 0.05, 1], [0, 0, -sd * (0.35 + i * 0.32)]);
      wings.push(w);
    });
    GL.bake(wings[0]); GL.bake(wings[1]);
    return { tick: function (t) { wings.forEach(function (w, i) { w.rotation.y = (i ? -1 : 1) * (0.25 + Math.sin(t * 4) * 0.2); }); } };
  };
  CP.solar_panel = function (g) {
    var p = GR(g, 0, 0.0, -0.08); p.rotation.x = 0.35;
    P(p, 'box', '#9aa3b0', [0, 0, 0], [0.56, 0.4, 0.035], null, { shiny: 1 });
    var t = tex(64, 64, function (c, w, h) { c.fillStyle = '#1f3a7a'; c.fillRect(0, 0, w, h); c.strokeStyle = '#8fb8ff'; c.lineWidth = 2; for (var i = 1; i < 4; i++) { c.beginPath(); c.moveTo(i * 16, 0); c.lineTo(i * 16, h); c.stroke(); c.beginPath(); c.moveTo(0, i * 16); c.lineTo(w, i * 16); c.stroke(); } });
    texPart(p, GL.geo.plane, t, [0, 0, -0.019], [0.52, 0.36, 1], [0, PI, 0], { shiny: 1, noInk: 1 });
    P(p, 'cyl', '#777777', [0, -0.05, 0.05], [0.02, 0.12, 0.02], [PI / 2, 0, 0]);
    return {};
  };

  /* =====================================================================
     こし(ベルトの高さが 原点)
     ===================================================================== */
  var WS = {};
  WS.rope = function (g) {
    P(g, 'torT', '#ff8fc8', [0, 0, 0], [0.225, 0.2, 0.3], [PI / 2, 0, 0]);
    [-1, 1].forEach(function (sd) { P(g, 'cyl', '#ffd84d', [sd * 0.25, -0.1, 0.05], [0.02, 0.1, 0.02], [0, 0, sd * 0.2]); cord(g, [sd * 0.22, 0, 0.05], [sd * 0.25, -0.05, 0.05], '#ff8fc8', 0.005); });
  };
  WS.leather_belt = function (g) { belt(g, '#6b4226', 0.055); P(g, 'sph', GOLD, [0, 0, 0.2], [0.075, 0.055, 0.025], null, { shiny: 1 }); P(g, 'sph', GOLDD, [0, 0, 0.215], [0.04, 0.028, 0.012], null, { shiny: 1 }); };
  WS.inner_tube = function (g) {
    var t = stripes(['#ff5a5a', '#ffffff', '#3aa0ff', '#ffffff'], 8, true);
    var m = texPart(g, GL.geo.tor, t, [0, -0.02, 0], [0.28, 0.25, 0.32], [PI / 2, 0, 0], { shiny: 1 });
    t.repeat.set(1, 1);
    return {};
  };
  WS.fanny_pack = function (g) { belt(g, '#333333', 0.03); P(g, 'boxR', '#3a6fc4', [0, -0.02, 0.22], [0.16, 0.09, 0.07]); P(g, 'boxS', '#222222', [0, 0.005, 0.257], [0.13, 0.006, 0.003], null, { noInk: 1 }); P(g, 'box', GOLD, [0.05, 0.0, 0.26], [0.015, 0.02, 0.01]); };
  WS.fake_snake = function (g) {
    P(g, 'tor', '#5fb84e', [0, 0, 0], [0.23, 0.2, 0.16], [PI / 2, 0, 0]);
    var h = GR(g, 0.06, 0.02, 0.23);
    P(h, 'sph', '#5fb84e', [0, 0, 0], [0.05, 0.035, 0.06]);
    P(h, 'sph', '#ffffff', [-0.02, 0.025, 0.03], 0.012); P(h, 'sph', '#ffffff', [0.02, 0.025, 0.03], 0.012);
    P(h, 'sph', INK, [-0.02, 0.028, 0.04], 0.006); P(h, 'sph', INK, [0.02, 0.028, 0.04], 0.006);
    P(h, 'boxS', '#e0283e', [0, -0.01, 0.07], [0.01, 0.003, 0.04], null, { noInk: 1 });
    for (var i = 0; i < 8; i++) { var a = i / 8 * PI * 2; P(g, 'sph', '#ffd84d', [Math.sin(a) * 0.23, 0.03, Math.cos(a) * 0.2], 0.014, null, { noInk: 1 }); }
  };
  WS.tool_belt = function (g) {
    belt(g, '#8a5a2b', 0.06);
    P(g, 'boxR', '#a06a34', [0.18, -0.06, 0.13], [0.09, 0.1, 0.06], [0, 0.6, 0]);
    var hm = GR(g, -0.2, -0.08, 0.12); hm.rotation.z = 0.2; P(hm, 'cyl', '#b07a45', [0, 0, 0], [0.012, 0.16, 0.012]); P(hm, 'box', '#777777', [0, 0.08, 0], [0.08, 0.03, 0.03], null, { shiny: 1 });
    P(g, 'boxS', '#9aa3b0', [0.2, -0.02, 0.15], [0.012, 0.12, 0.004], [0, 0.6, 0.1], { shiny: 1 });
    P(g, 'cyl', '#ffd84d', [0.24, 0.02, 0.1], [0.01, 0.06, 0.01]);
  };
  WS.sumo_mawashi = function (g) {
    P(g, 'tor', '#2a3a6a', [0, -0.03, 0], [0.22, 0.2, 0.3], [PI / 2, 0, 0]);
    P(g, 'box', '#2a3a6a', [0, -0.13, 0.19], [0.1, 0.18, 0.05]);
    for (var i = -3; i <= 3; i++) P(g, 'cylL', '#1e2a50', [i * 0.028, -0.13, 0.22], [0.007, 0.16, 0.007]);
  };
  WS.obi = function (g) {
    var t = tex(64, 32, function (c, w, h) { c.fillStyle = '#ffb0c8'; c.fillRect(0, 0, w, h); c.fillStyle = '#ffd84d'; c.fillRect(0, 12, w, 8); c.fillStyle = '#ffffff'; for (var i = 0; i < 4; i++) { c.beginPath(); c.arc(8 + i * 16, 6, 3, 0, 7); c.fill(); c.beginPath(); c.arc(8 + i * 16, 26, 3, 0, 7); c.fill(); } }, [4, 1]);
    texPart(g, GL.geo.cyl, t, [0, 0.01, 0], [0.225, 0.1, 0.225 * 0.88]);
    P(g, 'sph', '#ff8fc8', [-0.09, 0.03, -0.21], [0.1, 0.07, 0.04], [0, 0, 0.3]); P(g, 'sph', '#ff8fc8', [0.09, 0.03, -0.21], [0.1, 0.07, 0.04], [0, 0, -0.3]); P(g, 'box', '#ffd84d', [0, 0.02, -0.22], [0.05, 0.06, 0.04]);
  };
  WS.champion_belt = function (g) {   // チャンピオンベルト: 大きな金の板 + 宝石(光る)
    belt(g, '#1e1e1e', 0.085);
    P(g, 'boxR', GOLD, [0, 0, 0.2], [0.22, 0.15, 0.03], null, { shiny: 1 });
    P(g, 'cyl', GOLDD, [0, 0, 0.217], [0.055, 0.01, 0.055], [PI / 2, 0, 0], { shiny: 1 });
    P(g, geo('gem'), '#e0483e', [0, 0, 0.23], [0.025, 0.025, 0.012], null, { shiny: 1, glow: '#600000' });
    [-1, 1].forEach(function (sd) { P(g, 'boxR', GOLD, [sd * 0.17, 0, 0.13], [0.07, 0.09, 0.02], [0, sd * 0.8, 0], { shiny: 1 }); });
    var gl = glow(g, '#fff1a8', [0, 0, 0.25], 0.35, 0.35);
    return { tick: function (t) { gl.material.opacity = 0.25 + 0.15 * Math.sin(t * 3); } };
  };

  /* =====================================================================
     あし(左右 sd = -1 右 / 1 左。くつの中心が 原点・地面 y≈-0.075)
     ===================================================================== */
  var FT = {};
  function shoe(g, col, o) { o = o || {}; P(g, 'sph', col, [0, -0.005, 0.01], [0.1, 0.075, 0.14], null, o); P(g, 'boxS', o.sole || '#5a3d2b', [0, -0.075, 0.01], [0.17, 0.016, 0.25], null, { noInk: 1 }); }
  FT.slippers = function (g, sd) { P(g, 'sph', '#ffffff', [0, 0.01, 0], [0.075, 0.07, 0.1]); P(g, 'box', '#ff9ec4', [0, -0.065, 0.02], [0.13, 0.025, 0.24]); P(g, 'boxR', '#ff9ec4', [0, -0.025, 0.05], [0.14, 0.05, 0.09]); };
  FT.leather_boots = function (g, sd) { shoe(g, '#a0522d', { shiny: 1 }); P(g, 'cyl', '#a0522d', [0, 0.06, 0], [0.078, 0.09, 0.078], null, { shiny: 1 }); if (sd > 0) tag(g, [0.05, 0.05, -0.06], [0, 0, 0.3]); };
  FT.geta = function (g, sd) { P(g, 'sph', '#ffffff', [0, 0.02, 0], [0.075, 0.07, 0.1]); P(g, 'box', '#d8b27a', [0, -0.05, 0.02], [0.14, 0.03, 0.25]); P(g, 'box', '#a57d4a', [0, -0.1, 0.09], [0.13, 0.06, 0.03]); P(g, 'box', '#a57d4a', [0, -0.1, -0.05], [0.13, 0.06, 0.03]); P(g, geo('arc'), '#e0283e', [0, -0.03, 0.06], [0.06, 0.05, 0.5], [0, 0, 0]); return { lift: 0.06 }; };
  FT.rain_boots = function (g, sd) { shoe(g, '#ffd84d', { shiny: 1, sole: '#c98a00' }); P(g, 'cyl', '#ffd84d', [0, 0.09, 0], [0.085, 0.15, 0.085], null, { shiny: 1 }); P(g, 'torT', '#e6b800', [0, 0.165, 0], [0.086, 0.086, 0.4], [PI / 2, 0, 0]); };
  FT.stilts = function (g, sd) {   // たけうま: 竹の棒の 足かけに 乗る(体が 上がる)
    shoe(g, '#9a6233');
    var p = GR(g, sd * 0.04, 0, 0.05);
    P(p, 'cyl', '#7fb85a', [0, 0.02, 0], [0.024, 0.9, 0.024]);
    for (var i = 0; i < 4; i++) P(p, 'cyl', '#5f9a44', [0, -0.35 + i * 0.22, 0], [0.027, 0.015, 0.027], null, { noInk: 1 });
    P(g, 'box', '#c9a26a', [0, -0.09, 0.02], [0.14, 0.03, 0.08]);
    p.position.y = -0.37 + 0.45 - 0.08;
    return { lift: 0.36, keep: 1 };
  };
  FT.swim_fins = function (g, sd) { P(g, 'sph', '#3aa0ff', [0, 0, 0], [0.09, 0.07, 0.12]); P(g, 'box', '#3aa0ff', [0, -0.065, 0.2], [0.18, 0.018, 0.34], null, { a: 0.9 }); for (var i = -1; i <= 1; i++) P(g, 'boxS', '#2a80d0', [i * 0.05, -0.06, 0.22], [0.012, 0.02, 0.28], null, { noInk: 1 }); };
  FT.light_sneakers = function (g, sd) {
    shoe(g, '#ffffff', { sole: '#ffffff' });
    var sole = P(g, 'box', '#7fe0ff', [0, -0.07, 0.01], [0.175, 0.03, 0.26], null, { basic: 1, dyn: 1 });
    for (var i = 0; i < 3; i++) P(g, 'boxS', '#ff8fc8', [0, 0.02 + i * 0.015, 0.06 - i * 0.03], [0.06, 0.008, 0.01], [0.4, 0, 0], { noInk: 1 });
    return { tick: function (t) { var k = (t * 0.5 + (sd > 0 ? 0.5 : 0)) % 1; sole.material.color.setHSL(k, 0.9, 0.6); } };
  };
  FT.roller_skates = function (g, sd) {
    shoe(g, '#ff8fc8'); P(g, 'cyl', '#ff8fc8', [0, 0.06, 0], [0.08, 0.09, 0.08]);
    P(g, 'box', '#9aa3b0', [0, -0.085, 0.01], [0.12, 0.02, 0.24], null, { shiny: 1 });
    [[-0.045, 0.09], [0.045, 0.09], [-0.045, -0.07], [0.045, -0.07]].forEach(function (w) { P(g, 'cyl', '#ffd84d', [w[0], -0.11, w[1]], [0.028, 0.02, 0.028], [0, 0, PI / 2]); });
    return { lift: 0.06 };
  };
  FT.spring_shoes = function (g, sd) {
    var top = GR(g, 0, 0, 0); top.userData.dyn = 1; shoe(top, '#5fb84e'); P(top, 'box', '#9aa3b0', [0, -0.09, 0.01], [0.16, 0.02, 0.22], null, { shiny: 1 });
    var sp = P(g, geo('coil'), '#c4ccd8', [0, -0.16, 0.01], [0.05, 0.13, 0.05], null, { shiny: 1, dyn: 1 });
    GL.bake(top);
    return { lift: 0.14, tick: function (t) { var k = Math.abs(Math.sin(t * 5 + (sd > 0 ? 0.5 : 0))) * 0.03; sp.scale.y = 0.13 - k; top.position.y = -k * 0.5; } };
  };
  FT.iron_boots = function (g, sd) {
    P(g, 'boxR', '#8e97a4', [0, 0, 0.02], [0.15, 0.12, 0.22], null, { shiny: 1 });
    P(g, 'cyl', '#8e97a4', [0, 0.08, 0], [0.09, 0.1, 0.09], null, { shiny: 1 });
    P(g, 'box', '#6e7784', [0, -0.07, 0.02], [0.16, 0.025, 0.24], null, { shiny: 1 });
    for (var i = -1; i <= 1; i += 2) P(g, 'sph', '#c4ccd8', [i * 0.05, 0.03, 0.13], 0.012, null, { shiny: 1 });
  };

  /* =====================================================================
     ゆびわ(左手。手首に はめる形で 見せる)
     ===================================================================== */
  var RG = {};
  function band(g, col, r, th, o) { return P(g, 'torT', col, [0, 0.05, 0], [r || 0.058, r || 0.058, th || 1], [PI / 2, 0, 0], o); }
  RG.rubber_band = function (g) { band(g, '#e8a070'); };
  RG.washer = function (g) { P(g, 'tor', '#9aa3b0', [0, 0.05, 0], [0.058, 0.058, 0.15], [PI / 2, 0, 0], { shiny: 1 }); };
  RG.toy_ring = function (g) { band(g, '#ff8fc8', 0.056, 1.5); P(g, geo('heart'), '#ff4a8a', [0, 0.05, 0.07], [0.03, 0.03, 0.02], null, { shiny: 1 }); };
  RG.onion_ring = function (g) { P(g, 'tor', '#d9a04a', [0, 0.05, 0], [0.065, 0.065, 0.3], [PI / 2, 0, 0]); };
  RG.donut = function (g) {
    P(g, 'tor', '#c8884a', [0, 0.05, 0], [0.07, 0.07, 0.35], [PI / 2, 0, 0]);
    P(g, 'tor', '#ff9ec4', [0, 0.062, 0], [0.07, 0.07, 0.2], [PI / 2, 0, 0], { noInk: 1 });
    for (var i = 0; i < 8; i++) { var a = i * 0.8; P(g, 'boxS', ['#ffd84d', '#8fd3ff', '#ffffff'][i % 3], [Math.cos(a) * 0.07, 0.082, Math.sin(a) * 0.07], [0.012, 0.004, 0.004], [0, a, 0], { noInk: 1 }); }
  };
  RG.key_ring = function (g) { band(g, '#c4ccd8', 0.05, 0.8, { shiny: 1 }); var k = GR(g, 0, -0.03, 0.07); P(k, 'torT', GOLD, [0, 0, 0], [0.02, 0.02, 1], null, { shiny: 1 }); P(k, 'boxS', GOLD, [0, -0.04, 0], [0.01, 0.05, 0.004], null, { shiny: 1 }); P(k, 'sph', '#ff8fc8', [0.03, -0.02, 0], 0.018); };
  RG.mood_ring = function (g) {
    band(g, GOLD, 0.056, 1.2, { shiny: 1 });
    var gem = P(g, 'sph', '#ffffff', [0, 0.05, 0.07], [0.028, 0.02, 0.022], null, { basic: 1, dyn: 1 });
    return { tick: function (t) { gem.material.color.setHSL((t * 0.08) % 1, 0.75, 0.6); } };
  };
  RG.smartwatch = function (g) {
    band(g, '#222222', 0.058, 2.2);
    P(g, 'box', '#333333', [0, 0.05, 0.065], [0.06, 0.06, 0.02], null, { shiny: 1 });
    P(g, 'boxS', '#7fe0ff', [0, 0.05, 0.076], [0.045, 0.045, 0.002], null, { basic: 1, noInk: 1 });
  };
  RG.power_ring = function (g) {
    band(g, GOLD, 0.056, 1.4, { shiny: 1 });
    P(g, geo('gem'), '#ff3030', [0, 0.05, 0.075], [0.028, 0.028, 0.02], null, { shiny: 1, glow: '#700000' });
    var gl = glow(g, '#ff8080', [0, 0.05, 0.09], 0.2, 0.55);
    return { tick: function (t) { gl.material.opacity = 0.35 + 0.25 * Math.sin(t * 4); } };
  };
  RG.diamond_ring = function (g) {   // ダイヤの指輪: 大きな ダイヤ + きらきら
    band(g, '#e6ebf2', 0.056, 1.4, { shiny: 1 });
    P(g, geo('octa'), '#eaf6ff', [0, 0.05, 0.095], [0.045, 0.055, 0.045], null, { shiny: 1, glow: '#2a4a60' });
    var gl = glow(g, '#ffffff', [0, 0.05, 0.1], 0.3, 0.5), sp = sparkles(g, '#ffffff', [[0.05, 0.1, 0.11], [-0.04, 0.0, 0.1]], 0.07);
    return { tick: function (t) { gl.material.opacity = 0.35 + 0.2 * Math.sin(t * 3); twinkle(sp, t); } };
  };

  /* =====================================================================
     おまもり(首の前から ぶら下がる)
     ===================================================================== */
  var CH = {};
  function neckCord(g, col, y) { cord(g, [-0.075, 0.03, -0.03], [0, y, 0.015], col, 0.005); cord(g, [0.075, 0.03, -0.03], [0, y, 0.015], col, 0.005); }
  CH.receipt = function (g) {   // ながーいレシート: 足もとまで とどく
    var t = tex(32, 256, function (c, w, h) { c.fillStyle = '#fffdf6'; c.fillRect(0, 0, w, h); c.fillStyle = '#999'; for (var y = 6; y < h; y += 8) c.fillRect(4, y, 10 + ((y * 7) % 14), 2); });
    neckCord(g, '#cccccc', -0.04);
    texPart(g, GL.geo.plane, t, [0, -0.44, 0.19], [0.07, 0.8, 1], [-0.22, 0, 0], { ds: 1, noInk: 1 });
  };
  CH.bell = function (g) { neckCord(g, '#e0483e', -0.05); var b = GR(g, 0, -0.09, 0.03); P(b, 'sph', GOLD, [0, 0, 0], 0.042, null, { shiny: 1 }); P(b, 'boxS', GOLDD, [0, -0.015, 0.03], [0.05, 0.006, 0.02], null, { noInk: 1 }); P(b, 'sph', INK, [0, -0.025, 0.035], 0.008, null, { noInk: 1 }); };
  CH.omamori = function (g) { neckCord(g, '#e0483e', -0.05); var o = GR(g, 0, -0.11, 0.03); P(o, 'boxR', '#e0483e', [0, 0, 0], [0.06, 0.085, 0.018]); P(o, 'boxS', GOLD, [0, 0.0, 0.0095], [0.03, 0.05, 0.002], null, { noInk: 1 }); P(o, 'sph', GOLD, [0, 0.05, 0], 0.012); };
  CH.wrinkled_bill = function (g) { neckCord(g, INK, -0.05); P(g, geo('crumple'), '#cfe6b8', [0, -0.1, 0.03], [0.045, 0.04, 0.035], [0.4, 0.7, 0.2]); };
  CH.four_leaf = function (g) { neckCord(g, '#5fb84e', -0.05); var c = GR(g, 0, -0.1, 0.035); for (var i = 0; i < 4; i++) P(c, geo('heart'), '#5fb84e', [Math.sin(i * PI / 2) * 0.025, Math.cos(i * PI / 2) * 0.025, 0], [0.022, 0.022, 0.03], [0, 0, -i * PI / 2 + PI]); P(c, 'cylL', '#4a9a3a', [0.01, -0.04, 0], [0.004, 0.04, 0.004], [0, 0, 0.3]); };
  CH.dumbbell = function (g) { neckCord(g, INK, -0.06); var d = GR(g, 0, -0.12, 0.05); P(d, 'cyl', '#9aa3b0', [0, 0, 0], [0.012, 0.16, 0.012], [0, 0, PI / 2], { shiny: 1 }); P(d, 'cyl', '#333333', [-0.08, 0, 0], [0.045, 0.04, 0.045], [0, 0, PI / 2]); P(d, 'cyl', '#333333', [0.08, 0, 0], [0.045, 0.04, 0.045], [0, 0, PI / 2]); };
  CH.daruma = function (g) { neckCord(g, '#e0483e', -0.05); var d = GR(g, 0, -0.11, 0.04); P(d, 'sph', '#e0283e', [0, 0, 0], [0.05, 0.055, 0.045]); P(d, 'sph', '#fff3e0', [0, 0.012, 0.03], [0.03, 0.025, 0.02]); P(d, 'sph', INK, [-0.012, 0.018, 0.048], 0.006, null, { noInk: 1 }); };
  CH.lucky_cat = function (g) {
    neckCord(g, '#e0483e', -0.05); var c = GR(g, 0, -0.12, 0.045);
    P(c, 'sph', '#ffffff', [0, 0, 0], [0.045, 0.05, 0.04]); P(c, 'sph', '#ffffff', [0, 0.06, 0.005], 0.04);
    P(c, 'cone', '#ffffff', [-0.025, 0.1, 0], [0.015, 0.025, 0.012]); P(c, 'cone', '#ffffff', [0.025, 0.1, 0], [0.015, 0.025, 0.012]);
    P(c, 'sph', '#ffffff', [0.045, 0.06, 0.01], [0.015, 0.03, 0.015], [0, 0, -0.3]);
    P(c, 'torT', '#e0283e', [0, 0.025, 0], [0.036, 0.03, 0.8], [PI / 2, 0, 0]); P(c, 'sph', GOLD, [0, 0.015, 0.035], 0.01, null, { shiny: 1 });
  };
  CH.alien_part = function (g) {
    neckCord(g, '#6a6a8a', -0.05); var a = GR(g, 0, -0.11, 0.04);
    P(a, 'cap', '#9aa0b8', [0, 0, 0], [0.05, 0.035, 0.05], null, { shiny: 1 });
    P(a, 'torT', '#7dff7a', [0, 0.0, 0], [0.03, 0.03, 0.8], [PI / 2, 0, 0], { basic: 1 });
    glow(a, '#9dff9a', [0, 0, 0.03], 0.18, 0.6);
  };
  CH.magic_stone = function (g) {
    neckCord(g, GOLD, -0.05);
    var s = GR(g, 0, -0.12, 0.045); s.userData.dyn = 1;
    P(s, geo('octa'), '#b57cff', [0, 0, 0], [0.035, 0.06, 0.035], null, { shiny: 1, glow: '#3a1a6a' });
    P(g, 'cone', GOLD, [0, -0.06, 0.045], [0.02, 0.025, 0.02], [PI, 0, 0], { shiny: 1 });
    var gl = glow(g, '#d0a8ff', [0, -0.12, 0.06], 0.25, 0.6);
    return { tick: function (t) { s.rotation.y = t * 1.2; gl.material.opacity = 0.4 + 0.2 * Math.sin(t * 2.5); } };
  };
  CH.gold_poop = function (g) {   // 金のうんち: ぐるぐるの 金 + きらきら
    neckCord(g, GOLD, -0.05);
    var p = GR(g, 0, -0.14, 0.05);
    P(p, 'tor', GOLD, [0, 0, 0], [0.05, 0.05, 0.12], [PI / 2, 0, 0], { shiny: 1 });
    P(p, 'tor', GOLD, [0, 0.03, 0], [0.036, 0.036, 0.11], [PI / 2, 0, 0], { shiny: 1 });
    P(p, 'tor', GOLD, [0, 0.055, 0], [0.022, 0.022, 0.1], [PI / 2, 0, 0], { shiny: 1 });
    P(p, 'cone', GOLD, [0, 0.08, 0], [0.018, 0.03, 0.018], null, { shiny: 1 });
    P(p, 'sph', GOLD, [0, 0.01, 0], [0.045, 0.02, 0.045], null, { shiny: 1 });
    var gl = glow(p, '#fff1a8', [0, 0.03, 0.03], 0.3, 0.5), sp = sparkles(p, '#ffffff', [[0.06, 0.08, 0.03], [-0.05, 0.0, 0.03], [0.02, -0.04, 0.04]], 0.07);
    return { tick: function (t) { gl.material.opacity = 0.35 + 0.2 * Math.sin(t * 3); twinkle(sp, t); } };
  };

  /* =====================================================================
     作る
     ===================================================================== */
  var BY_SLOT = { rhand: W, lhand: LH, head: HD, face: FC, body: BD, cape: CP, waist: WS, feet: FT, ring: RG, charm: CH };
  function make(id) {
    var it = id === '__toy_sword' ? { id: id, slot: 'rhand', price: 0, rank: 'D' } : itemOf(id);
    if (!it) return null;
    var tbl = BY_SLOT[it.slot] || {}, fn = tbl[id], res;
    if (it.slot === 'feet') {
      var L = GR(null), R = GR(null), ra = {}, rb = {};
      if (fn) { rb = fn(R, -1, it) || {}; ra = fn(L, 1, it) || {}; }
      else { shoe(R, lookCol(it, '#888888')); shoe(L, lookCol(it, '#888888')); }
      GL.bake(R); GL.bake(L);
      var ticks = [ra.tick, rb.tick].filter(Boolean);
      return { L: L, R: R, rank: rankOf(it), lift: ra.lift || 0, keepBoot: false, tick: ticks.length ? function (t, dt, h) { ticks.forEach(function (f) { f(t, dt, h); }); } : null };
    }
    var g = GR(null); g.name = id;
    if (fn) res = fn(g, it) || {};
    else {   // 形が まだ無い品: 色の玉(あとから足せる)
      P(g, 'sph', lookCol(it, '#cccccc'), [0, it.slot === 'rhand' ? 0.12 : 0, it.slot === 'rhand' ? 0 : 0.1], 0.06);
      res = {};
    }
    GL.bake(g);
    var out = { obj: g, rank: rankOf(it), two: !!res.two, held: !!res.held, shield: !!res.shield, slip: !!res.slip, showHair: !!res.showHair, cape: res.cape || null, sleeve: res.sleeve || null, tick: res.tick || null };
    if (it.slot === 'cape' && out.cape && !g.children.length) out.obj = null;
    return out;
  }
  function has(id) { var it = itemOf(id); return !!(it && BY_SLOT[it.slot] && BY_SLOT[it.slot][id]); }

  GEAR3D = { make: make, has: has, rankOf: rankOf, SLOTS: BY_SLOT };
});
