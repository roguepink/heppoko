'use strict';
/* =====================================================================
   決戦の3D(battle3d.js)— 2027-01 係D。three が読めたときだけ動く(GL.def)。
   - 舞台: 大魔王の城の前(夜空・月・星・いなずま・かがり火・赤いじゅうたん・城)
   - 奥に 大きな 大魔王(BOSS3D・4段階)、その前に 仲間の うしろ姿(COMPS3D。無ければ 絵文字の 札)、
     左下の 手前に へっぽこ(HERO3D・装備のまま)
   - battle-ui.js が 出来事(event)ごとに BATTLE3D.event(e, S) を 呼ぶ。毎フレーム S(画面の状態)も 読む。
     文・コマンド・体力(DOM と 2D)は 今のまま 上にのせる。2D は 背景と 大魔王の絵と へっぽこの人形を 描かない。
   - なかま技: window.onKizunaCutin で 3D の カットイン(その仲間たちが 飛びこんでくる)。技の名前の 大きな字は 今の DOM
   - 記念写真: PHOTO3D.draw(2Dの ctx, opts, 幅, 高さ) … doll.js の 写真の中身を 3D で 描く(保存用の 1080×1350 でも)
   - 試す印: #noinstall&gltest=battle(決戦の 舞台を 見る。&ph=3 など)/ #battle(main.js の 決戦に すぐ入る)
   ===================================================================== */
var BATTLE3D = null, PHOTO3D = null;
GL.def(function (THREE) {
  if (!window.BOSS3D || !window.HERO3D) return;
  var T = THREE, P = GL.part, GR = GL.grp, PI = Math.PI;
  function V(x, y, z) { return new T.Vector3(x, y, z); }
  function ease(x) { return x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x); }
  function seg(t, a, b) { return t <= a ? 0 : t >= b ? 1 : (t - a) / (b - a); }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  var RANKC = { S: '#ffd84d', A: '#ff9a6a', B: '#7cc4ff', C: '#8ee08e', D: '#e6d6c8' };
  var BW = 2.5;   // 大魔王の 大きさ(へっぽこ 1.5 に対して 段階0で 約6)

  /* ---------- 小さな道具 ---------- */
  function itemOf(id) { return (typeof ITEMS !== 'undefined' && ITEMS && ITEMS[id]) || null; }
  function compData(id) { if (typeof COMPS !== 'undefined' && COMPS && COMPS[id]) return COMPS[id]; var L = (window.DATA && DATA.COMPANIONS) || []; for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
  function rankOfItem(id) { var it = itemOf(id); if (!it) return 'D'; if (it.rank) return it.rank; try { return GEAR3D.rankOf(it); } catch (e) { return 'C'; } }

  /* ---------- 絵文字の 札(COMPS3D が 無いときの 仲間) ---------- */
  var EMO = {};
  function emojiTex(emoji, count) {
    var key = emoji + '|' + (count >= 3 ? 3 : count >= 2 ? 2 : 1);
    if (EMO[key]) return EMO[key];
    var t = GL.canvasTex(160, 160, function (c, w, h) {
      var F = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif', n = count >= 3 ? 3 : count >= 2 ? 2 : 1;
      var offs = n === 1 ? [[0, 0, 1]] : n === 2 ? [[-18, 8, 0.82], [18, -6, 0.82]] : [[-24, 12, 0.72], [24, 12, 0.72], [0, -14, 0.72]];
      c.textAlign = 'center'; c.textBaseline = 'middle';
      offs.forEach(function (o) {
        var fs = Math.round(104 * o[2]); c.font = fs + 'px ' + F;
        c.save(); c.shadowColor = '#fff6e6'; c.shadowBlur = 0;
        for (var a = 0; a < 8; a++) { c.shadowOffsetX = Math.cos(a * PI / 4) * 6; c.shadowOffsetY = Math.sin(a * PI / 4) * 6; c.fillText(emoji, w / 2 + o[0], h / 2 + o[1] + 6); }
        c.restore(); c.fillText(emoji, w / 2 + o[0], h / 2 + o[1] + 6);
      });
    });
    t.userData.shared = true; EMO[key] = t; return t;
  }
  /* 仲間 1組の 3D(COMPS3D の形。無ければ 札)。{ root, body, update(dt), h, grey(bool), cheer() } */
  function makeComp(id, opt) {
    opt = opt || {};
    var c = compData(id) || { emoji: '🙂', count: 1, rank: 'C' }, o = { id: id, root: new T.Group(), t: Math.random() * 9, down: 0, glow: 0, step: 0, hop: -1, shield: null };
    var body = o.body = GR(o.root);
    var m = null;
    if (window.COMPS3D && COMPS3D.create) { try { m = COMPS3D.create(id, { badge: opt.badge == null ? 'ring' : opt.badge }); } catch (e) { m = null; } }
    if (m && m.root) {
      o.m = m; body.add(m.root); var k = 1.45 / Math.max(0.6, m.h || 1); m.root.scale.setScalar(k); o.h = (m.h || 1) * k;
      if (m.turn) m.turn(opt.face == null ? PI : opt.face); else m.root.rotation.y = opt.face == null ? PI : opt.face;
    } else {
      var sp = new T.Sprite(new T.SpriteMaterial({ map: emojiTex(c.emoji || '🙂', c.count || 1), transparent: true, alphaTest: 0.05 }));
      sp.scale.set(1.4, 1.4, 1); sp.position.y = 0.72; sp.userData.ownMat = 1; body.add(sp); o.sprite = sp; o.h = 1.4;
      var ring = P(body, 'cyl', RANKC[c.rank] || '#fff', [0, 0.03, 0], [0.5, 0.05, 0.5]); GL.ink(ring);
      GL.shadow(o.root, 0.5, 0.45);
    }
    o.rank = c.rank || 'C';
    o.update = function (dt) {
      o.t += dt;
      if (o.m && o.m.update) o.m.update(dt);
      var hopY = 0; if (o.hop >= 0) { o.hop += dt; hopY = Math.sin(Math.min(1, o.hop / 0.4) * PI) * 0.35; if (o.hop > 0.4) o.hop = -1; }
      o.step += ((o.stepT || 0) - o.step) * (1 - Math.exp(-dt * 10));
      var dn = o.down; body.rotation.z = lerp(body.rotation.z, dn ? (o.side || 1) * PI / 2 * 0.92 : 0, 1 - Math.exp(-dt * 9));
      body.position.set(0, hopY + (dn ? 0.15 : Math.abs(Math.sin(o.t * 2.2)) * 0.03), -o.step);
      if (o.sprite) { o.sprite.material.color.set(dn ? '#8a8494' : '#ffffff'); o.sprite.material.opacity = dn ? 0.75 : 1; }
      if (o.shield) { o.shield.material.opacity = Math.max(0, o.shield.material.opacity - dt * 0.35); o.shield.rotation.y += dt; if (o.shield.material.opacity <= 0) { GL.dispose(o.shield); o.shield = null; } }
    };
    o.cheer = function () { o.hop = 0; if (o.m && o.m.cheer) o.m.cheer(); };
    o.dispose = function () { if (o.m && o.m.dispose) o.m.dispose(); GL.dispose(o.root); };
    return o;
  }

  /* =====================================================================
     舞台
     ===================================================================== */
  var SKYV = 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }';
  var SKYF = 'uniform vec3 cTop; uniform vec3 cMid; uniform vec3 cLow; uniform float uFlash; varying vec3 vP;\n' +
    'void main(){ float h = vP.y; vec3 c = h > 0.12 ? mix(cMid, cTop, smoothstep(0.12, 0.7, h)) : mix(cLow, cMid, smoothstep(-0.05, 0.12, h));\n' +
    ' c += vec3(0.75,0.7,1.0) * uFlash; gl_FragColor = vec4(c, 1.0); }';
  var SKY = [   // 段階ごとの 空の色(上・まん中・地平)
    ['#140a2e', '#3b1d5e', '#8a3a6e'], ['#150a2a', '#421a55', '#a03a5a'], ['#16082a', '#4a1448', '#b8344a'], ['#0e0420', '#3a0a3a', '#c0283a']
  ];
  var STONE = null;
  function stoneTex() {
    if (STONE) return STONE;
    STONE = GL.canvasTex(256, 256, function (c, w, h) {
      c.fillStyle = '#5a4a72'; c.fillRect(0, 0, w, h);
      for (var r = 0; r < 4; r++) for (var q = 0; q < 4; q++) {
        var x = q * 64 + (r % 2) * 32, y = r * 64, s = 0.9 + Math.random() * 0.2;
        c.fillStyle = 'rgb(' + Math.round(96 * s) + ',' + Math.round(80 * s) + ',' + Math.round(122 * s) + ')';
        c.beginPath(); if (c.roundRect) c.roundRect(x + 3, y + 3, 58, 58, 10); else c.rect(x + 3, y + 3, 58, 58); c.fill();
        if (x + 64 > w) { c.beginPath(); if (c.roundRect) c.roundRect(x - w + 3, y + 3, 58, 58, 10); else c.rect(x - w + 3, y + 3, 58, 58); c.fill(); }
      }
      c.fillStyle = 'rgba(255,255,255,.05)'; for (var i = 0; i < 40; i++) c.fillRect(Math.random() * w, Math.random() * h, 3, 3);
    });
    STONE.wrapS = STONE.wrapT = T.RepeatWrapping; STONE.repeat.set(18, 18); STONE.userData.shared = true; return STONE;
  }
  var RUG = null;
  function rugTex() {
    if (RUG) return RUG;
    RUG = GL.canvasTex(64, 256, function (c, w, h) {
      c.fillStyle = '#a8283e'; c.fillRect(0, 0, w, h); c.fillStyle = '#ffd84d'; c.fillRect(0, 0, 6, h); c.fillRect(w - 6, 0, 6, h);
      c.fillStyle = '#8a1e32'; c.fillRect(8, 0, 3, h); c.fillRect(w - 11, 0, 3, h);
      c.fillStyle = 'rgba(255,216,77,.45)'; for (var y = 16; y < h; y += 64) { c.beginPath(); c.moveTo(w / 2, y); c.lineTo(w / 2 + 10, y + 16); c.lineTo(w / 2, y + 32); c.lineTo(w / 2 - 10, y + 16); c.closePath(); c.fill(); }
    });
    RUG.wrapS = RUG.wrapT = T.RepeatWrapping; RUG.repeat.set(1, 15); RUG.userData.shared = true; return RUG;
  }
  /* 城(奥)。動かないので 1つに まとめる。窓だけは 光る材質で べつに まとめる */
  function buildCastle(par) {
    var g = GR(par, 0, 0, -88), win = GR(g), st = '#4b3a6e', stD = '#3a2b5a', roof = '#6e2a5e', roofD = '#561f4a';
    P(g, 'boxS', stD, [0, 7, -4], [40, 14, 3]);                                  // 長い かべ
    for (var i = -9; i <= 9; i++) P(g, 'boxS', stD, [i * 2.1, 14.6, -4], [1.2, 1.2, 3.1]);   // かべの ギザギザ
    P(g, 'boxS', st, [0, 10, 0], [14, 20, 8]);                                   // まん中の 塔
    for (i = -3; i <= 3; i++) P(g, 'boxS', st, [i * 2, 20.7, 0], [1.2, 1.4, 8.1]);
    P(g, 'cone', roof, [0, 26, 0], [6.2, 10, 6.2]);                              // 大屋根
    P(g, 'cyl', '#2a1a3e', [0, 4, 4.05], [3.2, 8, 0.2], [PI / 2, 0, 0]);         // 門(丸い上)
    P(g, 'boxS', '#2a1a3e', [0, 2.2, 4.06], [6.4, 4.4, 0.2]);
    P(g, 'boxS', '#5a3a2a', [0, 2.2, 4.1], [5.4, 4.2, 0.2]);                     // 門の 木の とびら
    [-1, 1].forEach(function (sd) {
      P(g, 'cyl', st, [sd * 12, 12, 2], [3.6, 24, 3.6]);                         // 丸い塔
      P(g, 'cyl', stD, [sd * 12, 24.4, 2], [4.1, 1.2, 4.1]);
      P(g, 'cone', roof, [sd * 12, 30, 2], [4.6, 10, 4.6]);
      P(g, 'cyl', st, [sd * 20, 9, -2], [2.6, 18, 2.6]);                         // 外の 塔
      P(g, 'cone', roofD, [sd * 20, 21.5, -2], [3.3, 7, 3.3]);
      P(g, 'cyl', '#2a1a3e', [sd * 12, 35.5, 2], [0.12, 2.6, 0.12]);             // 旗の さお
      var fl = P(g, 'boxS', '#c2185b', [sd * 12 + sd * 1.1, 36.2, 2], [2.2, 1.2, 0.08]); fl.rotation.y = 0;
      for (var k = 0; k < 4; k++) P(win, 'boxS', '#ffc46b', [sd * 12, 6 + k * 4.6, 2 + 3.62], [0.9, 1.5, 0.1], null, { noInk: 1 });
      P(win, 'boxS', '#ffc46b', [sd * 20, 10, -2 + 2.62], [0.8, 1.3, 0.1], null, { noInk: 1 });
      P(win, 'boxS', '#ffc46b', [sd * 20, 15, -2 + 2.62], [0.8, 1.3, 0.1], null, { noInk: 1 });
    });
    for (i = -1; i <= 1; i++) { P(win, 'boxS', '#ffc46b', [i * 3.6, 13, 4.06], [1.2, 2, 0.1], null, { noInk: 1 }); P(win, 'boxS', '#ffc46b', [i * 3.6, 17.4, 4.06], [1.2, 2, 0.1], null, { noInk: 1 }); }
    P(win, 'cyl', '#ffd84d', [0, 21, 6.3], [1.6, 0.2, 1.6], [PI / 2, 0, 0], { noInk: 1 });   // 大屋根の 丸い窓
    /* 大魔王の しるし(王冠)の 大きな 旗 */
    P(g, 'boxS', '#6a1a4a', [-4.5, 11, 4.1], [2.6, 7, 0.1]); P(g, 'boxS', '#6a1a4a', [4.5, 11, 4.1], [2.6, 7, 0.1]);
    P(g, 'cone', '#ffd84d', [-4.5, 11.5, 4.2], [0.7, 1.2, 0.1], null, { noInk: 1 }); P(g, 'cone', '#ffd84d', [4.5, 11.5, 4.2], [0.7, 1.2, 0.1], null, { noInk: 1 });
    GL.bake(win);
    win.children.forEach(function (m) { if (m.userData.baked) { m.material = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false }); m.userData.ownMat = 1; } });
    GL.bake(g); g.scale.setScalar(0.46);
    return g;
  }
  /* かがり火 */
  function brazier(par, x, z) {
    var g = GR(par, x, 0, z);
    P(g, 'cyl', '#4a3e5c', [0, 0.9, 0], [0.42, 1.8, 0.42]);
    P(g, 'cyl', '#3a3048', [0, 0.1, 0], [0.62, 0.2, 0.62]);
    P(g, 'cyl', '#6a4a2a', [0, 1.95, 0], [0.8, 0.35, 0.8]);
    P(g, 'torT', '#ffd84d', [0, 2.1, 0], [0.8, 0.8, 0.5], [PI / 2, 0, 0], { shiny: 1 });
    GL.bake(g);
    var fl = [];
    [['#ff7a2a', 0.62, 1.7], ['#ffb84d', 0.44, 1.25], ['#fff2a0', 0.24, 0.8]].forEach(function (f, i) {
      var c = P(g, 'cone', f[0], [0, 2.15 + f[2] / 2, 0], [f[1], f[2], f[1]], null, { add: true }); c.userData.fx = 0; c.renderOrder = 6 + i; fl.push(c);
    });
    var gw = GL.glow(g, '#ff9a3a', [0, 2.8, 0], 4.2, 0.55);
    return { g: g, fl: fl, gw: gw, x: x, z: z };
  }

  var FLR = [0.62, 0.44, 0.24], FLH = [1.7, 1.25, 0.8];
  function flick(f, t, big) {   // 炎を ゆらす(はば と 高さが 逆に 動く)
    f.fl.forEach(function (c, j) { var w = 1 + Math.sin(t * (9 + j * 3)) * 0.12, hh = FLH[j] * (2 - w) * big; c.scale.set(FLR[j] * w * big, hh, FLR[j] * w * big); c.position.y = 2.15 + hh / 2; });
  }
  function buildStage(scene) {
    var st = {};
    var skyM = new T.ShaderMaterial({ uniforms: { cTop: { value: new T.Color(SKY[0][0]) }, cMid: { value: new T.Color(SKY[0][1]) }, cLow: { value: new T.Color(SKY[0][2]) }, uFlash: { value: 0 } }, vertexShader: SKYV, fragmentShader: SKYF, side: T.BackSide, depthWrite: false, fog: false });
    var sky = st.sky = new T.Mesh(new T.SphereGeometry(180, 24, 14), skyM); sky.userData.ownGeo = 1; sky.userData.ownMat = 1; sky.renderOrder = -10; scene.add(sky);
    /* 星 */
    var n = 160, sp = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) { var a = Math.random() * PI * 2, e = 0.12 + Math.random() * 0.9, r = 170; sp[i * 3] = Math.cos(a) * Math.cos(e) * r; sp[i * 3 + 1] = Math.sin(e) * r; sp[i * 3 + 2] = -Math.abs(Math.sin(a) * Math.cos(e) * r) - 20; }
    var sg = new T.BufferGeometry(); sg.setAttribute('position', new T.BufferAttribute(sp, 3));
    var stars = st.stars = new T.Points(sg, new T.PointsMaterial({ color: '#fff4d6', size: 2.2, sizeAttenuation: false, map: GL.softTex('dot'), transparent: true, depthWrite: false, fog: false, blending: T.AdditiveBlending }));
    stars.userData.ownGeo = 1; stars.userData.ownMat = 1; stars.renderOrder = -9; scene.add(stars);
    /* 月 */
    var moon = new T.Mesh(new T.CircleGeometry(11, 40), new T.MeshBasicMaterial({ map: GL.canvasTex(128, 128, function (c, w, h) {
      var g = c.createRadialGradient(w * 0.42, h * 0.4, 4, w / 2, h / 2, w / 2); g.addColorStop(0, '#fffbe6'); g.addColorStop(1, '#f3dfa8'); c.fillStyle = g; c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(200,170,110,.35)'; [[80, 44, 14], [46, 80, 10], [86, 86, 7], [40, 40, 6]].forEach(function (q) { c.beginPath(); c.arc(q[0], q[1], q[2], 0, PI * 2); c.fill(); });
    }), fog: false, toneMapped: false }));
    moon.position.set(-17, 6.8, -160); moon.scale.setScalar(0.36); moon.userData.ownGeo = 1; moon.userData.ownMat = 1; moon.userData.noInk = 1; moon.renderOrder = -8; scene.add(moon);
    var mg = GL.glow(scene, '#ffe9b0', [-17, 6.8, -159], 18, 0.4); mg.material.fog = false; mg.renderOrder = -8; mg.material.depthTest = true;
    /* 遠くの 山(影) */
    var hills = GR(scene, 0, 0, -70);
    for (i = -4; i <= 4; i++) P(hills, 'cone', '#24143a', [i * 24 + rnd(-6, 6), 0, rnd(-10, 10)], [rnd(12, 18), rnd(16, 30), 10], null, { noInk: 1 });
    GL.bake(hills);
    /* 地面 */
    var ground = new T.Mesh(new T.CircleGeometry(120, 40), new T.MeshLambertMaterial({ map: stoneTex(), color: '#c9b8e0' }));
    ground.rotation.x = -PI / 2; ground.userData.ownGeo = 1; ground.userData.ownMat = 1; ground.userData.noInk = 1; scene.add(ground);
    var rug = new T.Mesh(new T.PlaneGeometry(6, 150), new T.MeshLambertMaterial({ map: rugTex() })); rug.rotation.x = -PI / 2; rug.position.set(0, 0.02, 4); rug.userData.ownGeo = 1; rug.userData.ownMat = 1; scene.add(rug);
    /* 城 */
    st.castle = buildCastle(scene);
    /* 石の 柱(左右) */
    var cols = GR(scene);
    [-1, 1].forEach(function (sd) { for (var k = 0; k < 3; k++) { var z = -12 + k * 10, x = sd * (15 + k * 2); P(cols, 'cyl', '#5a4a78', [x, 4, z], [1.1, 8, 1.1]); P(cols, 'boxS', '#4a3a66', [x, 8.3, z], [2.6, 0.7, 2.6]); P(cols, 'boxS', '#4a3a66', [x, 0.3, z], [2.4, 0.6, 2.4]); if (k === 1) P(cols, 'boxS', '#3a2c52', [x, 5, z], [1.4, 1.2, 0.5], [0, 0, 0.5]); } });
    GL.bake(cols);
    /* かがり火 */
    st.fires = [brazier(scene, -5.2, -1.5), brazier(scene, 5.2, -1.5), brazier(scene, -8.5, -11), brazier(scene, 8.5, -11)];
    scene.fog = new T.Fog('#2a1540', 45, 150);
    st.lights = GL.lights(scene, { sky: 0xcdb8ff, ground: 0x5a3050, hemi: 1.75, sun: 0xffe0c0, dir: 1.25, dx: -0.6, dy: 2.0, dz: 3.0 });
    st.ph = 0; st.flash = 0; st.boltT = 4; st.dark = 0;
    return st;
  }

  /* =====================================================================
     決戦の 3D(1回の 戦いに 1つ)
     ===================================================================== */
  var B = null;   // いまの 決戦
  function heroEquip() { return (window.P && P.equip) || {}; }

  function start(S) {
    stop();
    var scene = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, 0.1, 400);
    var st = buildStage(scene), fx = FX3D.create(scene);
    var boss = BOSS3D.create({ fx: fx, phase: (S && S.view && S.view.phase) || 0 });
    boss.root.scale.setScalar(BW); scene.add(boss.root);
    boss.onShake = function (k) { shake(k * 0.5, 0.5); };
    var hero = HERO3D.create({ equip: heroEquip(), toy: true });
    var heroG = GR(scene); heroG.add(hero.root);
    B = { S: S, scene: scene, cam: cam, st: st, fx: fx, boss: boss, hero: hero, heroG: heroG, comps: {}, list: [], t: 0, shakeA: 0, shakeT: 0, shakeD: 1,
      camK: { d: 0, h: 0, ly: 0 }, zoom: 0, zoomT: 0, heroAct: null, heroActT: 0, morphSeen: null, cut: null, over: null, dark: 0, lastEvt: null, spinSeen: false };
    /* 仲間(2列。前の列が カメラに 近い) */
    var ids = ((S && S.st && S.st.comps) || []).map(function (c) { return c.id; });
    ids.forEach(function (id, i) { var o = makeComp(id); B.comps[id] = o; B.list.push(o); scene.add(o.root); o.side = i % 2 ? 1 : -1; });
    layoutComps();
    /* 次の 段階の 形も すこしずつ 先に 作っておく(変身で 止まらないように) */
    var pre = [1, 2, 3].filter(function (p) { return p > boss.ph; }), preT = 0.6;
    B.pre = function (dt) { if (!pre.length) return; preT -= dt; if (preT <= 0) { preT = 0.5; boss.prepare(pre.shift()); } };
    fitCam(true);
    GL.view('battle3d', { scenes: ['battle'], scene: scene, camera: cam, fov: 30, update: update });
    window.onKizunaCutin = kizunaCutin;
  }
  function stop() {
    if (!B) return;
    GL.drop('battle3d');
    try { B.fx.dispose(); } catch (e) {}
    B.list.forEach(function (o) { o.dispose(); }); B.hero.dispose(); B.boss.dispose();
    if (B.cut) clearCut();
    GL.dispose(B.scene);
    if (window.onKizunaCutin === kizunaCutin) window.onKizunaCutin = null;
    B = null;
  }
  /* 仲間の 立ち位置(大魔王の 前に 2列。カメラが 下がるほど 少し大きく・前へ) */
  function layoutComps() {
    /* 左右に 分かれて 並ぶ(まん中は 大魔王が 見えるように あける)。1列目 3人・2列目 2人 … の くり返し */
    var r = B.compK || 1, SLOT = [[1.9, 11], [3.3, 11.2], [4.6, 11.4], [2.6, 8.7], [3.9, 8.9], [1.3, 13], [5.0, 9.1], [3.0, 13.2]];
    var cnt = [0, 0];
    B.list.forEach(function (o, i) {
      var sd = i % 2 ? 1 : -1, k = cnt[i % 2]++, q = SLOT[k % SLOT.length];
      o.home = V(sd * q[0] * r, 0, q[1] * r); o.root.position.copy(o.home); o.root.scale.setScalar(r);
    });
  }
  /* 段階ごとの カメラ: 大魔王の 足が 画面の y≈262、頭が 上の帯の 少し下 */
  var FEET_Y = [390, 390, 392, 396], TOP_Y = [58, 52, 44, 30], CAMH = [0.42, 0.4, 0.34, 0.2];   // 上の帯(64)の すぐ下から、へっぽこの 体力(548)の 上まで。竜は 下から あおる
  function solveCam(ph) {
    var Hb = B.boss.height(ph) * BW + 0.4 * BOSS3D.SIZE[ph] * BW, F = 390 / Math.tan(15 * PI / 180), h = Hb * CAMH[ph] + 1.5, best = null;
    function sy(y, D, th) { var dy = y - h, depth = -dy * Math.sin(th) + D * Math.cos(th), vert = dy * Math.cos(th) + D * Math.sin(th); return 390 - F * vert / depth; }
    for (var th = -0.25; th < 0.35; th += 0.004) {
      var lo = 5, hi = 200;   // 足の 位置が 合う 距離を さがす
      for (var it = 0; it < 30; it++) { var mid = (lo + hi) / 2; if (sy(0, mid, th) > FEET_Y[ph]) lo = mid; else hi = mid; }
      var D = (lo + hi) / 2, err = Math.abs(sy(Hb, D, th) - TOP_Y[ph]);
      if (!best || err < best.err) best = { err: err, D: D, th: th };
    }
    return { d: best.D, h: h, th: best.th };
  }
  var CAMS = [];
  function fitCam(now) {
    var ph = B.boss.mo ? B.boss.mo.to : B.boss.ph;
    if (!CAMS[ph]) CAMS[ph] = solveCam(ph);
    var c = CAMS[ph], k = now ? 1 : 0.035;
    B.camK.d = lerp(B.camK.d || c.d, c.d, k); B.camK.h = lerp(B.camK.h || c.h, c.h, k); B.camK.th = lerp(B.camK.th == null ? c.th : B.camK.th, c.th, k);
    if (!CAMS[0]) CAMS[0] = solveCam(0);
    var r = Math.pow(B.camK.d / CAMS[0].d, 0.7);   // カメラが 下がったぶん 仲間も 少し 大きく
    if (Math.abs((B.compK || 1) - r) > 0.004) { B.compK = lerp(B.compK || r, r, now ? 1 : 0.2); layoutComps(); }
  }
  function shake(a, d) { if (a >= B.shakeA * (B.shakeT / B.shakeD) || B.shakeT <= 0) { B.shakeA = a; B.shakeT = d; B.shakeD = d; } }

  /* ---------- へっぽこの 立ち位置(画面の 左下 = 2D の 人形の 場所に 合わせて 毎フレーム) ---------- */
  var HERO_SX = 50, HERO_SY = 534, HERO_PX = 104;   // 3D の決戦の 配置(battle-ui.js の HERO3_X・HERO3_Y と 同じ)
  var _r = null, _pl = null, _v2 = null;
  function placeHero() {
    if (!_r) { _r = new T.Raycaster(); _pl = new T.Plane(V(0, 1, 0), 0); _v2 = new T.Vector2(); }
    var c = B.cam; c.updateMatrixWorld();
    /* 論理画面の点 → NDC(gl.js の fitCam と 同じ 計算で 画面の 形に 合わせる) */
    var vw = window.innerWidth, vh = window.innerHeight;
    _v2.set((HERO_SX * SC + OX) / vw * 2 - 1, -((HERO_SY * SC + OY) / vh * 2 - 1));
    _r.setFromCamera(_v2, c);
    var hit = new T.Vector3(); if (!_r.ray.intersectPlane(_pl, hit)) return;
    var dist = hit.distanceTo(c.position), F = (vh / SC) / 2 / Math.tan(c.fov * PI / 360);
    var sc = HERO_PX * dist / F / 1.5;
    B.heroG.position.copy(hit); B.heroG.scale.setScalar(sc);
    /* 大魔王の 方を 少し 向く(顔は 見える 3/4) */
    B.heroBaseYaw = 0.55;
  }

  /* =====================================================================
     毎フレーム
     ===================================================================== */
  function update(dt) {
    if (!B) return;
    var S = B.S, st = B.st, cam = B.cam, t = (B.t += dt);
    if (S && S.view) {
      /* 段階と 変身 */
      if (S.morph && B.morphSeen !== S.morph) { B.morphSeen = S.morph; B.boss.morph(S.morph.to, S.morph.dur * 0.98); st.flash = 1; bolt(true); zoomTo(0.35, S.morph.dur); }
      else if (!S.morph && !B.boss.mo && S.view.phase !== B.boss.ph) B.boss.setPhase(S.view.phase);
      B.boss.setMood(S.view.mood);
      /* たおされた */
      if (S.spin >= 0 && !B.spinSeen) { B.spinSeen = true; bossDie(); }
    }
    B.pre(dt);
    fitCam(false);
    /* 空の色(段階が 上がるほど 赤く)と いなずま */
    var ph = B.boss.mo ? B.boss.mo.to : B.boss.ph, sk = SKY[ph], u = st.sky.material.uniforms;
    var charge = S && S.view && S.view.mood === 'charge', darkT = charge || (S && S.bigT >= 0 && S.bigT < 1.6) ? 1 : 0;
    B.dark += (darkT - B.dark) * (1 - Math.exp(-dt * 2));
    u.cTop.value.lerp(new T.Color(sk[0]), 0.05); u.cMid.value.lerp(new T.Color(sk[1]).lerp(new T.Color('#100418'), B.dark * 0.6), 0.08); u.cLow.value.lerp(new T.Color(sk[2]).lerp(new T.Color('#2a0a2a'), B.dark * 0.5), 0.08);
    st.flash = Math.max(0, st.flash - dt * 3.5); u.uFlash.value = st.flash * 0.55;
    st.boltT -= dt * (1 + ph * 0.5 + (charge ? 3 : 0));
    if (st.boltT <= 0) { st.boltT = rnd(4, 8); bolt(false); }
    st.lights.hemi.intensity = lerp(1.75, 1.4, B.dark) + st.flash * 1.2;
    st.lights.dir.intensity = lerp(1.25, 1.0, B.dark) + st.flash * 0.8;
    /* かがり火 */
    st.fires.forEach(function (f, i) {
      var big = 1 + ph * 0.12 + B.dark * 0.3;
      flick(f, t + i, big);
      f.gw.material.opacity = 0.45 + Math.sin(t * 11 + i) * 0.08;
      if (Math.random() < dt * 5) B.fx.add({ p: V(f.x + rnd(-0.3, 0.3), 3.2 * big, f.z), v: [rnd(-0.3, 0.3), rnd(1.5, 2.6), 0], col: Math.random() < 0.5 ? '#ffb84d' : '#ff7a3a', s: 0.16, s1: 0, life: 1.4, drag: 0.5 });
    });
    /* ふわふわ 光る 魔の 粒 */
    if (Math.random() < dt * 3) B.fx.add({ p: V(rnd(-14, 14), rnd(0.5, 6), rnd(-6, 12)), v: [rnd(-0.2, 0.2), rnd(0.2, 0.5), 0], col: Math.random() < 0.5 ? '#c890ff' : '#ff9ad0', s: 0.22, s1: 0, life: 3, fade: 0.5 });
    /* カメラ */
    var ck = B.camK, D = ck.d * (1 - B.zoom * 0.35), h = ck.h, th = ck.th - B.zoom * 0.04;
    if (B.zoomT > 0) { B.zoomT -= dt; B.zoom += (1 - B.zoom) * (1 - Math.exp(-dt * 3)) * B.zoomK; } else B.zoom += (0 - B.zoom) * (1 - Math.exp(-dt * 2.5));
    var sx = 0, sy = 0;
    if (S && S.shake && S.shake.t > 0) shake(S.shake.amp / 40, S.shake.t);
    if (B.shakeT > 0) { B.shakeT -= dt; var a = B.shakeA * (B.shakeT / B.shakeD) * D * 0.02; sx = rnd(-a, a); sy = rnd(-a, a); }
    var drift = Math.sin(t * 0.21) * 0.5;
    cam.position.set(drift + sx, h + sy, D);
    cam.rotation.set(-th, drift * -0.004, 0);
    cam.updateMatrixWorld();
    /* 大魔王 */
    B.boss.update(dt, cam);
    /* へっぽこ */
    placeHero(); heroUpdate(dt);
    /* 仲間 */
    B.list.forEach(function (o) {
      var v = S && S.view && S.view.comps[o.id];
      o.down = v ? !v.alive : false;
      o.update(dt);
      if (o.glow > 0) { o.glow -= dt; }
      if (o.stepT && o.stepUntil < t) o.stepT = 0;
    });
    /* いちばん軽い 画質(遅い 機械)では 仲間と 背景の ふちの線を 消す(大魔王と へっぽこは のこす) */
    var lite = GL.Q.lvl >= 3;
    if (lite !== !!B.lite) { B.lite = lite; inkVis(!lite); }
    /* カットイン */
    if (B.cut) cutUpdate(dt);
    B.fx.update(dt, cam);
  }
  function inkVis(on) {
    var keep = {}; [B.boss.root, B.heroG].forEach(function (r) { r.traverse(function (o) { keep[o.id] = 1; }); });
    B.scene.traverse(function (o) { if (o.material === GL.OUTLINE && !keep[o.id]) o.visible = on; });
  }
  function zoomTo(k, dur) { B.zoomK = k; B.zoomT = dur; }
  function bolt(big) {
    var st = B.st; st.flash = big ? 1 : 0.6;
    var x = rnd(-30, 30), z = rnd(-60, -40);
    B.fx.bolt(V(x, 60, z), V(x + rnd(-8, 8), big ? 8 : 20, z + 5), big ? '#e6c8ff' : '#c8a8ff', big ? 1.0 : 0.7, 0.35);
  }

  /* ---------- へっぽこの 動き ---------- */
  var WASTE = {   // 無駄コマンド → 顔・ポーズ・しぐさ
    sorry: ['komari', null, 'bow'], cry: ['nakisou', null, 'cry'], sleep: ['sleep', 'sleep', 'zzz'], space_out: ['normal', null, 'none'], play_dead: ['sleep', 'sleep', 'none'],
    dance: ['yatta', null, 'dance'], sing: ['yatta', null, 'sing'], photo: ['nikkori', 'peace', 'photo'], boast: ['doya', 'smug', 'sparkle'], money: ['doya', 'money', 'money'],
    glare: ['doya', null, 'lean'], flee: ['nakisou', null, 'flee'], fake: ['doya', 'hero', 'none'], hungry: ['nakisou', null, 'none'], onigiri: ['nikkori', null, 'hop'],
    pray: ['sleep', null, 'pray'], pout: ['komari', null, 'pout'], mama: ['nikkori', null, 'hop'], tickle: ['nikkori', null, 'lunge'], hug: ['nikkori', null, 'lunge'],
    ignore: ['normal', null, 'pout'], tea: ['nikkori', null, 'tea'], dajare: ['doya', null, 'cold'], homework_cmd: ['komari', null, 'none'], toilet: ['komari', null, 'fidget'],
    sneeze: ['bikkuri', null, 'jolt'], soothe: ['nikkori', null, 'hop'], talk: ['nikkori', null, 'hop'], tsukkomi: ['bikkuri', null, 'lunge'], janken: ['doya', null, 'hop'],
    praise: ['nikkori', null, 'sparkle'], greet: ['nikkori', null, 'bow'], count: ['komari', null, 'none'], mimic: ['doya', null, 'dance'], riddle_cmd: ['doya', null, 'hop'], lecture: ['doya', null, 'lean']
  };
  function poseIf(h, name) { if (h.pose !== (name || null)) h.setPose(name); }
  function heroDo(kind, o) { B.heroAct = kind; B.heroActT = 0; B.heroO = o || {}; }
  var _hv = new T.Vector3(), _sq = new T.Quaternion(), _ax = new T.Vector3(1, 0, 0);
  function heroUpdate(dt) {
    var h = B.hero, S = B.S, a = B.heroAct, k = (B.heroActT += dt), o = B.heroO || {};
    var yaw = B.heroBaseYaw || 0.55, lean = 0, dz = 0, dy = 0, dx = 0, sq = 1;
    var v = S && S.view, low = v && v.heroHp <= v.heroMax * 0.25, lost = S && (S.dark >= 0 || (v && v.heroHp <= 0)), won = S && S.result === 'win';
    if (a === 'attack') {
      /* 大魔王の 方へ 向いて ぴょんと ふる */
      var w = seg(k, 0, 0.18), sw = seg(k, 0.18, 0.42), back = seg(k, 0.7, 1.0);
      yaw = lerp(yaw, 2.3, ease(w) * (1 - ease(back)));
      dy = Math.sin(seg(k, 0.05, 0.5) * PI) * 0.3; dz = -0.25 * Math.sin(seg(k, 0.1, 0.6) * PI);
      if (k < 0.2) poseIf(h, 'hero'); else poseIf(h, null);
      lean = 0.5 * Math.sin(sw * PI);
      if (k >= 0.22 && !o.fired) { o.fired = 1; heroShot(o); }
      if (k > 1.0) B.heroAct = null;
    } else if (a === 'guard') {
      sq = 0.92; lean = 0.15; if (!o.fired) { o.fired = 1; h.setFace('komari', 1.6); shieldOn(B.heroG, 1.2, '#8fd3ff'); }
      if (k > 1.5) B.heroAct = null;
    } else if (a === 'hurt') {
      dx = Math.sin(k * 60) * 0.05 * Math.max(0, 1 - k * 2.5); lean = -0.2 * Math.max(0, 1 - k * 3);
      if (!o.fired) { o.fired = 1; h.setFace(o.miss ? 'bikkuri' : 'nakisou', 0.9); if (o.miss) { dx = 0; } else { h.hop(); B.fx.burst(h.anchor('body'), '#ff7a7a', 8, 2.5, 0.25, 0.5, 1); } }
      if (o.miss) dx = 0.35 * Math.sin(seg(k, 0, 0.5) * PI);
      if (k > 0.6) B.heroAct = null;
    } else if (a === 'waste') {
      var d = WASTE[o.id] || ['nikkori', null, 'hop'], an = d[2];
      if (!o.fired) { o.fired = 1; h.setFace(d[0], 2.2); if (d[1]) h.setPose(d[1]); if (an === 'hop' || an === 'dance' || an === 'sing') h.hop(); if (an === 'dance') h.spin(); }
      if (an === 'bow') lean = 0.6 * Math.sin(seg(k, 0, 1.4) * PI);
      else if (an === 'cry') { dx = Math.sin(k * 30) * 0.02; if (Math.random() < dt * 14) { _hv.copy(h.anchor('face')); B.fx.add({ p: _hv, v: [rnd(-1.2, 1.2), rnd(0.8, 1.6), 0.5], g: -5, col: '#8fd3ff', s: 0.12, s1: 0.06, life: 0.6 }); } }
      else if (an === 'zzz') { if (Math.random() < dt * 1.5) { _hv.copy(h.anchor('head')); B.fx.add({ kind: 'z', p: _hv, v: [0.4, 0.6, 0], col: '#e6f0ff', s: 0.3, s1: 0.5, life: 1.8, fade: 0.5 }); } }
      else if (an === 'dance') { yaw += Math.sin(k * 9) * 0.6; dy = Math.abs(Math.sin(k * 9)) * 0.12; if (k > 0.8 && k < 0.85) h.spin(); if (Math.random() < dt * 8) B.fx.stars(h.anchor('head'), Math.random() < 0.5 ? '#ff9ad0' : '#ffe066', 1, 1.2, 0.18); }
      else if (an === 'sing') { lean = -0.15; yaw += Math.sin(k * 4) * 0.3; if (Math.random() < dt * 6) B.fx.add({ kind: 'star', p: h.anchor('face'), v: [rnd(-0.5, 0.8), rnd(0.8, 1.4), 0], col: Math.random() < 0.5 ? '#ffb3e6' : '#b3e0ff', s: 0.22, s1: 0.1, life: 1.2 }); }
      else if (an === 'photo') { if (k > 0.5 && !o.f2) { o.f2 = 1; B.fx.flash(h.anchor('head').add(V(0.2, 0.2, 0.3)), '#ffffff', 3, 0.35); } }
      else if (an === 'sparkle') { if (Math.random() < dt * 8) B.fx.stars(h.anchor('head'), '#fff3a0', 1, 1, 0.16); }
      else if (an === 'money') { if (Math.random() < dt * 14) { _hv.copy(h.anchor('head')); _hv.y += 0.5; B.fx.add({ kind: 'star', p: _hv, v: [rnd(-1, 1), rnd(0.5, 1.5), rnd(-0.3, 0.3)], g: -3, col: '#ffd84d', s: 0.18, s1: 0.14, life: 1.0 }); } }
      else if (an === 'lean') lean = 0.35 * Math.sin(seg(k, 0, 1.2) * PI);
      else if (an === 'flee') { yaw = lerp(yaw, -1.6, ease(seg(k, 0, 0.3))); dx = -0.02 * Math.sin(k * 25); }
      else if (an === 'pray') { if (Math.random() < dt * 8) B.fx.add({ p: h.anchor('body'), v: [rnd(-0.5, 0.5), rnd(0.6, 1.2), 0], col: '#ffe9a0', s: 0.18, s1: 0, life: 0.9 }); }
      else if (an === 'pout') yaw = lerp(yaw, -1.2, ease(seg(k, 0, 0.3)));
      else if (an === 'lunge') dz = -0.3 * Math.sin(seg(k, 0, 0.7) * PI);
      else if (an === 'tea') { if (Math.random() < dt * 5) B.fx.puff(h.anchor('rhand'), '#ffffff', 1, 0.05, 0.12, 1.0, 0.5, 0.6); }
      else if (an === 'cold') { if (k > 0.5 && Math.random() < dt * 20) B.fx.add({ p: V(B.heroG.position.x + rnd(-1, 1) * B.heroG.scale.x, B.heroG.position.y + rnd(0.2, 1.6) * B.heroG.scale.x, B.heroG.position.z), v: [0, -0.3, 0], col: '#bfe8ff', s: 0.16, s1: 0, life: 1.0 }); }
      else if (an === 'fidget') dx = Math.sin(k * 24) * 0.02;
      else if (an === 'jolt') { if (k > 0.35 && !o.f2) { o.f2 = 1; h.hop(); B.fx.puff(h.anchor('face'), '#ffffff', 4, 0.1, 0.2, 0.6, 0.2, 0.7); } }
      if (k > 2.0) { B.heroAct = null; poseIf(h, null); }
    } else if (a === 'shop') {
      if (!o.fired) { o.fired = 1; h.setFace('nikkori', 1.5); h.hop(); B.fx.stars(h.anchor('head'), '#ffd84d', 6, 1.5, 0.2); }
      if (k > 1.2) B.heroAct = null;
    }
    /* ずっと つづく ようす */
    if (!a) {
      if (lost) { poseIf(h, 'sleep'); if (h.faceName !== 'nakisou') h.setFace('nakisou'); }
      else if (won) { poseIf(h, 'jump'); if (h.faceName !== 'yatta') h.setFace('yatta'); }
      else poseIf(h, null);
      if (lost || won) { /* そのまま */ }
      else if (low) h.setFace('komari');
      else if (v && v.mood === 'charge') h.setFace('bikkuri');
      else if (h.faceHold > 100) h.setFace(null);
    }
    h.root.rotation.y = yaw; h.root.position.set(dx, dy, dz); h.root.rotation.x = lean; h.root.scale.set(1, sq, 1);
    h.update(dt);
    if (a === 'attack' && h.armR) {
      /* ふりかぶって(うしろ上)→ ふりおろす(前 下)→ もどる */
      var ang = k < 0.18 ? -2.6 * ease(k / 0.18) : k < 0.34 ? lerp(-2.6, 0.7, ease((k - 0.18) / 0.16)) : lerp(0.7, 0, ease(seg(k, 0.5, 0.9)));
      _sq.setFromAxisAngle(_ax, ang); h.armR.quaternion.premultiply(_sq);
      if (h.info && h.info.rhand && h.info.rhand.two && h.armL) h.armL.quaternion.premultiply(_sq);
    }
  }
  /* へっぽこの 一撃(剣の光・魔法の玉・回復の光) */
  function heroShot(o) {
    var it = itemOf(o.item), rk = rankOfItem(o.item), col = RANKC[rk] || '#fff', ty = it && it.attack ? it.attack.type : 'phys';
    var from = B.hero.anchor('rhand'), to = B.boss.anchor('chest');
    if (ty === 'heal') { B.list.forEach(function (c) { if (!c.down) B.fx.burst(c.root.position.clone().add(V(0, 1, 0)), '#9df29d', 5, 1.4, 0.3, 0.8, 1); }); B.fx.burst(from, '#9df29d', 10, 1.5, 0.25, 0.8, 1); return; }
    B.fx.slash(from.clone().add(V(0, 0.2, 0.2)), col, 0.9 * B.heroG.scale.x, -0.9, 0.3, B.cam);
    var size = ty === 'magic' ? 0.9 : 0.6, tm = 0.42;
    B.fx.shot(from, to, ty === 'magic' ? (rk === 'S' ? '#ffe066' : '#b890ff') : col, size * (rk === 'S' ? 1.6 : rk === 'A' ? 1.3 : 1), tm, 2.5, function (p) {
      B.fx.slash(p, col, 3.2 * (rk === 'S' ? 1.5 : 1), -0.7, 0.32, B.cam); B.fx.slash(p.clone().add(V(0.3, -0.3, 0.2)), '#ffffff', 2.4, -0.7, 0.26, B.cam);
      B.fx.burst(p, col, rk === 'S' ? 30 : 16, 6, 0.6, 0.7, 0.6);
      if (rk === 'S' || rk === 'A') B.fx.stars(p, '#fff3a0', rk === 'S' ? 10 : 5, 4, 0.6);
    });
  }
  function shieldOn(par, r, col) {
    var m = new T.Mesh(GL.geo.sph, new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.35, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }));
    m.userData.ownMat = 1; m.position.y = 0.75; m.scale.set(r, r * 0.95, r); par.add(m);
    var life = { t: 0 }; (function tick() { if (!m.parent) return; life.t += 0.016; m.material.opacity = 0.35 * Math.max(0, 1 - life.t / 1.6); if (life.t < 1.6) requestAnimationFrame(tick); else GL.dispose(m); })();
    return m;
  }
  function bossDie() {
    B.boss.die(); zoomTo(0.3, 2.2);
    var c = B.boss.anchor('chest');
    B.fx.flash(c, '#fff2c0', 24, 0.7); B.fx.burst(c, '#ffe066', 50, 10, 0.9, 1.4, 1); B.fx.stars(c, '#ffffff', 16, 6, 1); B.st.flash = 1; shake(1.4, 1.0);
    [0.35, 0.7, 1.05].forEach(function (d, i) { setTimeout(function () { if (!B) return; var q = c.clone().add(V(rnd(-2, 2), rnd(-1.5, 2), 0.5)); B.fx.flash(q, i === 2 ? '#ffffff' : '#ffd08a', 14 + i * 6, 0.45); B.fx.burst(q, i % 2 ? '#ff9a4a' : '#ffe066', 24, 8, 0.7, 0.9, 0.8); B.fx.puff(q, '#4a3a5a', 6, 3, 3, 1.4, 1.5, 0.5); shake(0.7 + i * 0.3, 0.45); if (i === 2) { B.fx.ring(V(0, 0.2, 0), '#fff2c0', 2, 26, 1.0, 0); B.fx.pillar(V(0, 0, 0), '#fff2c0', 3.5, 40, 1.2); B.st.flash = 1; } }, d * 1000); });   // 光の 爆発が つづけて 3回(最後は 白く 大きく)
    /* 王冠(三世の ねふだ つき)だけ ぽーんと とんで 落ちてくる */
    setTimeout(function () {
      if (!B) return;
      var crown = GR(B.scene); var cc = B.boss.anchor('top');
      P(crown, 'cyl', '#ffd84d', [0, 0.25, 0], [0.5, 0.25, 0.5], null, { shiny: 1 });
      for (var i = 0; i < 5; i++) { var a = i / 5 * PI * 2; P(crown, 'cone', '#ffd84d', [Math.sin(a) * 0.42, 0.62, Math.cos(a) * 0.42], [0.12, 0.34, 0.12], null, { shiny: 1 }); }
      var tag = new T.Mesh(GL.geo.plane, new T.MeshLambertMaterial({ map: (function () { return GL.canvasTex(128, 80, function (c2, w, h) { c2.fillStyle = '#fffdf6'; c2.fillRect(0, 0, w, h); c2.strokeStyle = '#5a3d2b'; c2.lineWidth = 8; c2.strokeRect(4, 4, w - 8, h - 8); c2.fillStyle = '#c62828'; c2.font = '900 50px sans-serif'; c2.textAlign = 'center'; c2.textBaseline = 'middle'; c2.fillText('三世', w / 2, h / 2 + 3); }); })(), side: T.DoubleSide }));
      tag.userData.ownMat = 1; tag.userData.noInk = 1; tag.position.set(0.55, 0.15, 0.4); tag.scale.set(0.6, 0.38, 1); crown.add(tag);
      GL.bake(crown); GL.ink(crown);
      crown.position.copy(cc); var vy = 9, vx = 1.2, vz = 2.6, spin = 0, y0 = 0, tt = 0;
      (function fall() {
        if (!B || !crown.parent) return; var dt = 0.016; tt += dt;
        vy -= 22 * dt; crown.position.x += vx * dt; crown.position.z += vz * dt; crown.position.y += vy * dt; spin += dt * 8; crown.rotation.set(spin * 0.4, spin, spin * 0.3);
        if (crown.position.y < 0.3 && vy < 0) { vy = -vy * 0.45; vx *= 0.6; vz *= 0.6; if (Math.abs(vy) < 1.5) { vy = 0; crown.position.y = 0.3; crown.rotation.set(0.25, spin, 0.2); B.fx.stars(crown.position, '#ffe066', 4, 1.5, 0.4); return; } B.fx.puff(crown.position, '#d8c6b0', 3, 0.3, 0.6, 0.6, 0.3, 0.7); }
        requestAnimationFrame(fall);
      })();
    }, 1500);
  }

  /* =====================================================================
     出来事(battle-ui.js の startEvent から)
     ===================================================================== */
  function moveIdFromText(text) {
    var mv = (window.DATA && DATA.BOSS && DATA.BOSS.moves) || [];
    for (var i = 0; i < mv.length; i++) if (text && mv[i].text && text.indexOf(mv[i].text) >= 0) return mv[i].id;
    return null;
  }
  function compAct(id, kind, col) {
    var o = B.comps[id]; if (!o || o.down) return;
    o.stepT = 0.9; o.stepUntil = B.t + 0.7; o.cheer(); o.glow = 0.6;
    var p = o.root.position.clone().add(V(0, o.h * (B.compK || 1) * 0.6, -0.9));
    B.fx.add({ p: p, col: col || '#fff3a0', s: 2.2 * (B.compK || 1), s1: 0.5, life: 0.5 });
    if (kind === 'attack') B.fx.shot(p, B.boss.anchor('chest').add(V(rnd(-1, 1), rnd(-1, 1), 0)), col || '#ffe9a0', 0.45, rnd(0.32, 0.45), 1.2, function (q) { B.fx.burst(q, col || '#ffe9a0', 8, 4, 0.45, 0.5, 0.6); });
    else if (kind === 'heal') B.fx.burst(p, '#9df29d', 8, 1.5, 0.3, 0.8, 1);
    else if (kind === 'guardStance') { var sh = shieldOn(o.root, 1.2, '#7cc4ff'); sh.position.y = 0.7; }
    else if (kind === 'buffAtk' || kind === 'buffDef') B.fx.stars(p, kind === 'buffAtk' ? '#ffb3e6' : '#b3e0ff', 4, 1.4, 0.35);
    else if (kind === 'nothing') B.fx.add({ kind: 'z', p: p, v: [0.3, 0.5, 0], col: '#e6f0ff', s: 0.4, s1: 0.6, life: 1.4 });
  }
  function compHit(id, big) {
    var o = B.comps[id]; if (!o) return;
    var p = o.root.position.clone().add(V(0, 0.8 * (B.compK || 1), 0));
    B.fx.burst(p, big ? '#ff6a6a' : '#ff9a9a', big ? 8 : 5, 2.5, 0.3, 0.5, 1);
    o.stepT = -0.4; o.stepUntil = B.t + 0.25;
  }
  function event(e, S) {
    if (!B) return; B.S = S;
    var boss = B.boss;
    switch (e.type) {
      case 'text':
        if (e.who === 'hero' && e.item) heroDo('attack', { item: e.item });
        else if (e.who === 'hero' && e.cmd) heroDo('waste', { id: e.cmd });
        else if (e.who === 'hero' && e.shop) heroDo('shop', {});
        else if (B.lastCmd && B.lastCmd.kind === 'guard' && /身を まもって/.test(e.text || '')) heroDo('guard', {});
        break;
      case 'boss': {
        var id = moveIdFromText((S.msgLines && S.msgLines[S.msgLines.length - 1]) || e.text || '');
        if (e.action === 'normal') boss.act(id === 'stomp' ? 'stomp' : id === 'tail' ? 'tail' : 'claw');
        else if (e.action === 'all') boss.act(id === 'breath' ? 'breath' : 'wave');
        else if (e.action === 'heal') boss.act('heal');
        else if (e.action === 'charge') { boss.act('charge'); B.st.flash = 0.5; }
        else if (e.action === 'charging') boss.act('roar');
        else if (e.action === 'big') { boss.act(S.bigMove === 'meteor' ? 'meteor' : 'big'); }
        break; }
      case 'bigattack': bigAttack(S.bigMove === 'meteor'); break;
      case 'damage':
        if (e.target === 'boss') {
          var big = e.kind === 'crit' || e.kind === 'kizuna' || e.finisher || e.kind === 'combo';
          var delay = e.who === 'hero' ? 0 : 0.15;
          setTimeout(function () { if (!B) return; boss.hurt(e.finisher ? 1.6 : big ? 1.1 : 0.55); }, delay * 1000);
          var c = boss.anchor('chest');
          if (e.kind === 'combo') { B.fx.burst(c, '#ff7ad0', 30, 6, 0.7, 1.0, 0.7); B.fx.stars(c, '#ffb3e6', 10, 4, 0.7); }
          else if (e.kind === 'kizuna') { B.fx.flash(c, '#ffe9a0', 14, 0.5); B.fx.burst(c, '#ffe066', 40, 8, 0.8, 1.0, 0.6); B.fx.ringV(c, '#ffd84d', 1, 9, 0.5, B.cam); }
          else if (e.finisher) { B.fx.flash(c, '#ffffff', 26, 0.8); B.fx.burst(c, '#ffe066', 60, 12, 1, 1.4, 0.6); zoomTo(0.4, 1.5); B.st.flash = 1; }
          else if (e.who !== 'hero') B.fx.burst(c, '#ffe9a0', 10, 5, 0.5, 0.5, 0.6);
          if (e.who && B.comps[e.who] && e.kind !== 'kizuna') compAct(e.who, 'attack');
        } else if (e.target === 'hero') heroDo('hurt', { miss: e.kind === 'miss' });
        else compHit(e.target, e.kind === 'big');
        break;
      case 'group': case 'bigdmg':
        (e.hits || []).forEach(function (h2) { if (h2.target === 'hero') heroDo('hurt', { miss: h2.kind === 'miss' }); else compHit(h2.target, e.type === 'bigdmg'); });
        break;
      case 'party':
        (e.items || []).forEach(function (it, i) {
          setTimeout(function () { if (!B) return;
            if (it.type === 'damage' && B.comps[it.who]) compAct(it.who, 'attack', it.kind === 'weird' ? '#ff9ad0' : null);
            else if (it.type === 'act') compAct(it.who, it.kind);
          }, i * 60);
        });
        break;
      case 'act': compAct(e.who, e.kind); break;
      case 'revive': { var o = B.comps[e.target]; if (o) B.fx.stars(o.root.position.clone().add(V(0, 1, 0)), '#fff3a0', 8, 2, 0.35); break; }
      case 'kizuna': break;   // onKizunaCutin で
      case 'warn': B.st.flash = 0.4; shake(0.4, 0.4); break;
      case 'heal': if (e.target === 'boss') boss.act('heal'); else if (e.target === 'all') B.list.forEach(function (c2) { if (!c2.down) B.fx.burst(c2.root.position.clone().add(V(0, 1, 0)), '#9df29d', 4, 1.2, 0.3, 0.8, 1); }); break;
      case 'mood': boss.setMood(e.mood); if (e.mood === 'angry' || e.mood === 'laugh') boss.act('roar'); break;
      case 'win': B.hero.setFace('yatta', 9); B.hero.setPose('jump'); B.list.forEach(function (c3, i) { setTimeout(function () { if (B) c3.cheer(); }, i * 80); }); break;
      case 'lose': B.hero.setPose('sleep'); B.hero.setFace('nakisou', 99); boss.setMood('laugh'); boss.act('roar'); break;
    }
  }
  /* 大技: メテオ(空から 火の玉)/ ヤミマックス(まっくろな 光の 爆発) */
  function bigAttack(meteor) {
    var fx = B.fx, target = V(0, 0.5, 8 * (B.compK || 1));
    if (meteor) {
      var from = V(-18, 40, -20);
      fx.ring(target.clone().setY(0.1), '#ff4a2a', 7, 1.5, 0.75, 0);   // 落ちる 場所に 赤い 印(先に 見える)
      fx.shot(from, target, '#ff8a3a', 4.0, 0.75, 0, function (p) {
        fx.flash(p.clone().add(V(0, 2, 0)), '#ffd08a', 30, 0.6); fx.burst(p, '#ff7a2a', 60, 14, 1.1, 1.2, 1); fx.burst(p, '#ffe066', 30, 9, 0.8, 1.0, 1);
        fx.ring(p, '#ffb84d', 1, 16, 0.8, 0); fx.puff(p, '#5a3a4a', 16, 6, 3.5, 1.6, 1.5, 0.8); B.st.flash = 1; shake(1.2, 0.8);
        setTimeout(function () { if (!B) return; fx.ring(p, '#ffe0a0', 2, 22, 0.9, 0); fx.puff(p.clone().add(V(0, 1.5, 0)), '#3a2a3a', 10, 3, 4.5, 2.2, 2.5, 0.6); shake(0.6, 0.5); }, 260);   // 2度目の 波と 立ちのぼる 煙
      });
      for (var i = 0; i < 18; i++) fx.add({ p: from.clone().add(V(rnd(-2, 2), rnd(-2, 2), 0)), v: [(target.x - from.x) / 0.9, (target.y - from.y) / 0.9, (target.z - from.z) / 0.9], col: '#ffb84d', s: 2.5, s1: 0.5, life: 0.75, delay: i * 0.03 });
    } else {
      var c = B.boss.anchor('chest');
      fx.flash(c, '#c080ff', 20, 0.5); shake(0.35, 0.5);
      for (var j = 0; j < 14; j++) { var a = j / 14 * PI * 2; fx.add({ p: c.clone().add(V(Math.cos(a) * 5, Math.sin(a) * 5, 0)), v: [-Math.cos(a) * 12, -Math.sin(a) * 12, 0], col: '#e0b0ff', s: 0.9, s1: 0.2, life: 0.4 }); }   // 光が 胸へ 集まる(ため)
      for (var k = 0; k < 3; k++) (function (k) { setTimeout(function () { if (!B) return; fx.ringV(c.clone().lerp(target, 0.3 + k * 0.3), '#a040ff', 1, 14, 0.6, B.cam); }, k * 160); })(k);
      fx.shot(c, target, '#7a2ac8', 3.5, 0.5, 0, function (p) { fx.flash(p.clone().add(V(0, 2, 0)), '#e0b0ff', 30, 0.6); fx.burst(p, '#b060ff', 60, 13, 1.0, 1.2, 1); fx.ring(p, '#c080ff', 1, 16, 0.8, 0); fx.puff(p, '#2a1040', 18, 7, 3.5, 1.6, 1.4, 0.85); B.st.flash = 1; shake(1.2, 0.8); });
    }
  }

  /* =====================================================================
     なかま技の カットイン(3D)
     ===================================================================== */
  var RAYS = {};
  function raysTex(col) {
    if (RAYS[col]) return RAYS[col];
    var t = GL.canvasTex(512, 256, function (c, w, h) {
      var g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#4a2470'); g.addColorStop(0.5, '#c2185b'); g.addColorStop(1, '#4a2470');
      c.fillStyle = g; c.fillRect(0, h * 0.16, w, h * 0.68);
      c.save(); c.beginPath(); c.rect(0, h * 0.16, w, h * 0.68); c.clip();
      c.save(); c.translate(w / 2, h / 2); c.globalCompositeOperation = 'lighter';
      for (var i = 0; i < 48; i++) { var a = i / 48 * PI * 2, ww = 0.03 + Math.random() * 0.05; c.fillStyle = i % 2 ? 'rgba(255,220,120,.16)' : col.replace('rgb', 'rgba').replace(')', ',.22)'); c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a - ww) * 600, Math.sin(a - ww) * 600); c.lineTo(Math.cos(a + ww) * 600, Math.sin(a + ww) * 600); c.closePath(); c.fill(); }
      c.restore(); c.restore();
      c.fillStyle = '#ffd84d'; c.fillRect(0, h * 0.16, w, 5); c.fillRect(0, h * 0.84 - 5, w, 5);
    });
    t.userData.shared = true; RAYS[col] = t; return t;
  }
  function kizunaCutin(kz, state, info) {
    if (!B || !GL.ok || !GL.on() || typeof G === 'undefined' || G.scene !== 'battle') return false;
    if (B.cut) clearCut();
    var dur = (info && info.dur) || 2.3, rc = RANKC[kz.rank] || '#ffd84d';
    var g = new T.Group(); B.scene.add(g);
    var band = new T.Mesh(GL.geo.plane, new T.MeshBasicMaterial({ map: raysTex('rgb(255,120,200)'), transparent: true, depthWrite: false, toneMapped: false, fog: false }));
    band.userData.ownMat = 1; band.renderOrder = 30; g.add(band);
    var mem = [];
    (kz.members || []).forEach(function (id, i) {
      var o = makeComp(id, { face: 0, badge: false });
      o.root.traverse(function (x) { if (x.material && !Array.isArray(x.material)) x.material.fog = false; });
      g.add(o.root); o.i = i; o.n = kz.members.length; mem.push(o);
    });
    B.cut = { g: g, band: band, mem: mem, t: 0, dur: dur, col: rc, first: info && info.first };
    /* 今の DOM の カットイン(技の名前の 大きな字だけ 使う) */
    if (window.KIZUNA && KIZUNA.cutin && B.S && B.S.dom) {
      KIZUNA.cutin(B.S.dom.root, kz, info ? info.n : 1, dur);
      var box = B.S.dom.root.querySelector('.kz-cut'); if (box) box.classList.add('g3d');
    }
    return true;
  }
  /* カメラの前に 置く(距離 d・論理画面の y の 高さ) */
  var _q = new T.Vector3();
  function camPoint(d, sy, sx) {
    var c = B.cam, hh = d * Math.tan(c.fov * PI / 360);   // 画面の 高さの 半分(世界の 大きさ)
    var yy = (1 - ((sy * SC + OY) / window.innerHeight) * 2) * hh, xx = (((sx == null ? 195 : sx) * SC + OX) / window.innerWidth * 2 - 1) * hh * c.aspect;
    return _q.set(xx, yy, -d).applyMatrix4(c.matrixWorld);
  }
  function cutUpdate(dt) {
    var C = B.cut, c = B.cam; C.t += dt; var k = C.t / C.dur;
    /* 帯: 画面の y 190〜390 の あたり(DOM の 字と 同じ 高さ) */
    var d = 6, pxw = d * Math.tan(c.fov * PI / 360) * 2 / (window.innerHeight / SC);   // 論理 1px の 世界の 大きさ
    C.band.position.copy(camPoint(d, 268)); C.band.quaternion.copy(c.quaternion);
    var inK = ease(seg(k, 0, 0.12)), outK = ease(seg(k, 0.86, 1));
    C.band.scale.set(620 * pxw * (0.2 + 0.8 * inK), 200 * pxw * inK * (1 - outK), 1);
    C.band.material.opacity = 1 - outK;
    C.band.rotateZ(-0.08);
    /* 仲間: 左右から 飛びこむ → 光る → 大魔王へ 向かって 飛んでいく */
    C.mem.forEach(function (o, i) {
      var n = C.mem.length, side = (i % 2 ? 1 : -1), slot = (i - (n - 1) / 2), slotW = Math.min(150, 340 / Math.max(1, n));
      var sx = 195 + slot * slotW, arrive = ease(seg(k, 0.05 + i * 0.05, 0.3 + i * 0.05));
      var dd = 4.2, p = camPoint(dd, 262 + 45, lerp(195 + side * 330, sx, arrive)), px2 = Math.min(92, slotW * 0.85) * dd * Math.tan(c.fov * PI / 360) * 2 / (window.innerHeight / SC);
      var fly = seg(k, 0.72, 0.94);
      if (fly > 0) { var tg = B.boss.anchor('chest'); p.lerp(tg, ease(fly)); if (!o.flew) { o.flew = 1; B.fx.burst(p.clone(), C.col, 12, 3, 0.25, 0.5, 0.5); } if (Math.random() < 0.9) B.fx.add({ p: p.clone(), col: C.col, s: 0.8, s1: 0, life: 0.35 }); }
      if (fly >= 1 && !o.hit) { o.hit = 1; var hc = B.boss.anchor('chest'); B.fx.flash(hc, C.col, 10, 0.4); B.boss.hurt(0.8); B.fx.burst(hc, C.col, 14, 6, 0.5, 0.6, 0.5); if (i === C.mem.length - 1) { B.fx.ringV(hc, '#ffffff', 1, 12, 0.5, B.cam); B.fx.stars(hc, '#fff3a0', 10, 5, 0.6); B.st.flash = 0.6; shake(0.9, 0.5); } }
      o.root.visible = fly < 1;
      o.root.position.copy(p);
      o.root.quaternion.copy(c.quaternion);
      var sc = px2 / Math.max(0.5, o.h) * (1 - fly * 0.5) * (1 + 0.15 * Math.sin(seg(k, 0.3, 0.45) * PI));
      o.root.scale.setScalar(sc);
      o.body.rotation.z = (1 - arrive) * side * 0.6 + (fly > 0 ? 0 : Math.sin(C.t * 7 + i) * 0.05);
      if (arrive >= 1 && !o.pop) { o.pop = 1; o.cheer(); B.fx.stars(p.clone(), '#fff3a0', 6, 1.2, 0.14); }
      o.update(dt);
    });
    if (k > 0.2 && k < 0.7 && Math.random() < dt * 30) B.fx.add({ p: camPoint(5, rnd(200, 360), rnd(0, 390)), v: [rnd(-0.5, 0.5), rnd(-0.5, 0.5), 0], col: Math.random() < 0.5 ? '#ffe066' : '#ffffff', s: 0.12, s1: 0, life: 0.5 });
    if (k >= 1) clearCut();
  }
  function clearCut() { var C = B.cut; if (!C) return; C.mem.forEach(function (o) { o.dispose(); }); GL.dispose(C.g); B.cut = null; }
  (function css() {
    if (document.getElementById('css-battle3d')) return;
    var s = document.createElement('style'); s.id = 'css-battle3d';
    s.textContent = '.kz-cut.g3d .band,.kz-cut.g3d .ml,.kz-cut.g3d .mr,.kz-cut.g3d .kem{display:none}.kz-cut.g3d .lbl{top:2px}.kz-cut.g3d .nm{top:98px}';
    document.head.appendChild(s);
  })();

  BATTLE3D = {
    ok: function () { return !!GL.ok; },
    start: function (S) { try { start(S); } catch (e) { console.error('[battle3d]', e); stop(); } },
    stop: stop,
    event: function (e, S) { try { event(e, S); } catch (er) { console.error('[battle3d]', er); } },
    cmd: function (c) { if (B) B.lastCmd = c; },
    active: function () { return !!B && GL.on(); },
    get: function () { return B; }
  };

  /* =====================================================================
     記念写真の 3D(PHOTO3D.draw)
     ===================================================================== */
  var PH = null;
  function photoScene() {
    if (PH) return PH;
    var sc = new T.Scene(), cam = new T.PerspectiveCamera(30, 360 / 450, 0.1, 300);
    PH = { scene: sc, cam: cam, bgs: [], key: '', hero: null, comps: [], t: 0, lights: null };
    PH.lights = GL.lights(sc, { hemi: 1.9, dir: 1.3 });
    /* 背景 0: 城の前(青空) */
    var b0 = GR(sc); PH.bgs.push(b0);
    var sky0 = skyDome(b0, '#5fb8f0', '#a8dcff', '#e8f6ff');
    var grd0 = new T.Mesh(new T.CircleGeometry(90, 32), new T.MeshLambertMaterial({ color: '#8fd16a' })); grd0.rotation.x = -PI / 2; grd0.userData.ownGeo = 1; grd0.userData.ownMat = 1; b0.add(grd0);
    var path0 = new T.Mesh(new T.PlaneGeometry(4.5, 90), new T.MeshLambertMaterial({ color: '#f3e2b8' })); path0.rotation.x = -PI / 2; path0.position.set(0, 0.01, -40); path0.userData.ownGeo = 1; path0.userData.ownMat = 1; b0.add(path0);
    var bush = GR(b0); for (var bi = 0; bi < 10; bi++) { var bx = (bi % 2 ? 1 : -1) * rnd(5, 14), bz = -rnd(6, 40); P(bush, 'sph', bi % 3 ? '#5cb85c' : '#4caf50', [bx, 0.6, bz], [rnd(1, 1.8), rnd(0.8, 1.3), 1.2]); }
    GL.bake(bush);
    var cas = GR(b0, 0, 0, -75); cas.scale.setScalar(0.5);
    var st = '#8a6fd0', stD = '#6c4fb0', rf = '#e0483e';
    P(cas, 'boxS', stD, [0, 6, -3], [34, 12, 3]); P(cas, 'boxS', st, [0, 9, 0], [12, 18, 7]); P(cas, 'cone', rf, [0, 24, 0], [5.6, 9, 5.6]);
    [-1, 1].forEach(function (sd) { P(cas, 'cyl', st, [sd * 11, 11, 1], [3.2, 22, 3.2]); P(cas, 'cone', rf, [sd * 11, 27, 1], [4.2, 9, 4.2]); P(cas, 'boxS', '#ffe066', [sd * 11, 14, 4.25], [1, 1.6, 0.1]); });
    P(cas, 'cyl', '#3a2550', [0, 3.5, 3.55], [2.6, 7, 0.2], [PI / 2, 0, 0]); P(cas, 'boxS', '#3a2550', [0, 1.8, 3.56], [5.2, 3.6, 0.2]);
    P(cas, 'boxS', '#ffe066', [-3, 12, 3.6], [1, 1.8, 0.1]); P(cas, 'boxS', '#ffe066', [3, 12, 3.6], [1, 1.8, 0.1]);
    GL.bake(cas);
    for (var i = 0; i < 5; i++) cloud(b0, rnd(-26, 26), rnd(14, 24), -70 - rnd(0, 10), rnd(1.8, 3));
    /* 背景 1: 夕やけの 丘 */
    var b1 = GR(sc); PH.bgs.push(b1);
    skyDome(b1, '#6c4fb0', '#ff7f6b', '#ffb35c');
    var sun = P(b1, 'circ', '#ffe066', [12, 9, -80], 8, null, { basic: true }); sun.material = sun.material.clone(); sun.material.fog = false; sun.userData.ownMat = 1;
    GL.glow(b1, '#ffcf70', [12, 9, -79], 40, 0.5);
    var hill = GR(b1);
    P(hill, 'sph', '#3e8e41', [-14, -18, -50], [30, 24, 20]); P(hill, 'sph', '#46a04a', [16, -22, -40], [30, 25, 16]);
    P(hill, 'sph', '#5cb85c', [0, -60, 0], [70, 60.2, 40]);
    var fl = ['#fff3a0', '#ffb3e6', '#ffffff'];
    for (i = 0; i < 24; i++) { var fx2 = rnd(-9, 9), fz = rnd(-6, 3); P(hill, 'sph', fl[i % 3], [fx2, 0.18, fz], 0.14); P(hill, 'sph', '#ffd84d', [fx2, 0.2, fz + 0.06], 0.05, null, { noInk: 1 }); }
    GL.bake(hill);
    /* 背景 2: 大魔王の 城あと(夜・かがり火・たおれた 大魔王) */
    var b2 = GR(sc); PH.bgs.push(b2);
    skyDome(b2, '#140a2e', '#3a1050', '#6a2a5a');
    var g2 = new T.Mesh(new T.CircleGeometry(60, 32), new T.MeshLambertMaterial({ map: stoneTex().clone(), color: '#e6dcf5' })); g2.material.map.repeat.set(10, 10); g2.material.map.needsUpdate = true; g2.rotation.x = -PI / 2; g2.userData.ownGeo = 1; g2.userData.ownMat = 1; b2.add(g2);
    var ru = GR(b2, 0, 0, -30);
    [[-9, 5, 4], [-5, 8, 3], [7, 6, 4], [11, 9, 3]].forEach(function (q) { P(ru, 'boxS', '#6a5a8a', [q[0], q[1] / 2, 0], [q[2], q[1], 2]); P(ru, 'boxS', '#5a4a78', [q[0] + 0.6, q[1] + 0.3, 0], [q[2] * 0.5, 1, 2], [0, 0, 0.4]); });
    for (i = 0; i < 8; i++) P(ru, 'boxS', '#7a6a96', [rnd(-10, 10), 0.3, rnd(2, 8)], [rnd(0.6, 1.4), rnd(0.4, 0.8), rnd(0.6, 1.2)], [0, rnd(0, 3), rnd(-0.3, 0.3)]);
    var mo2 = P(b2, 'circ', '#fff3c8', [-9, 13, -40], 2.2, null, { basic: true, noInk: 1 }); GL.glow(b2, '#ffe9b0', [-9, 13, -39.8], 9, 0.45);
    for (i = 0; i < 30; i++) P(b2, 'sph', '#fff6dc', [rnd(-40, 40), rnd(10, 30), -60], 0.12, null, { basic: true, noInk: 1 });
    GL.bake(ru);
    PH.fires = [brazier(b2, -5.5, -14), brazier(b2, 5.5, -14)];
    var db = BOSS3D.create({ calm: true, phase: 0 }); db.setMood('asleep'); db.root.scale.setScalar(1.25); db.root.position.set(0.6, 1.0, -7); db.root.rotation.set(0.25, 0, PI / 2 * 0.96); b2.add(db.root); PH.deadBoss = db;
    PH.bgs.forEach(function (g, j) { g.visible = j === 0; });
    return PH;
  }
  function skyDome(par, top, mid, low) {
    var m = new T.ShaderMaterial({ uniforms: { cTop: { value: new T.Color(top) }, cMid: { value: new T.Color(mid) }, cLow: { value: new T.Color(low) }, uFlash: { value: 0 } }, vertexShader: SKYV, fragmentShader: SKYF, side: T.BackSide, depthWrite: false, fog: false });
    var s = new T.Mesh(new T.SphereGeometry(150, 20, 12), m); s.userData.ownGeo = 1; s.userData.ownMat = 1; s.renderOrder = -10; par.add(s); return s;
  }
  function cloud(par, x, y, z, s) { var g = GR(par, x, y, z); [[0, 0, 1], [1.1, -0.2, 0.75], [-1.1, -0.25, 0.7], [0.5, 0.5, 0.7]].forEach(function (q) { P(g, 'sph', '#ffffff', [q[0] * s, q[1] * s, 0], q[2] * s); }); GL.bake(g); return g; }
  /* 写真の 中身を そろえる(ポーズ・背景・仲間の ならび) */
  var FRONT = [[-0.62, 2.0], [0.62, 2.0], [-1.2, 1.8], [1.2, 1.8], [-1.68, 1.6], [1.68, 1.6]], BACK = [[-1.45, -2.4], [1.45, -2.4], [-2.45, -2.6], [2.45, -2.6]];
  function photoSetup(opts) {
    var ph = photoScene(), bg = ((opts.bg | 0) % 3 + 3) % 3, pose = opts.pose || 'peace', comps = opts.comps || [];
    ph.bgs.forEach(function (g, j) { g.visible = j === bg; });
    ph.scene.fog = bg === 2 ? new T.Fog('#2a1540', 20, 80) : null;
    ph.lights.hemi.color.set(bg === 2 ? '#c8b0ff' : bg === 1 ? '#ffe0c8' : '#fffaf0'); ph.lights.hemi.intensity = bg === 2 ? 1.6 : 1.9;
    ph.lights.dir.color.set(bg === 1 ? '#ffc890' : '#fff2dc');
    var eqKey = JSON.stringify(heroEquip());
    if (!ph.hero || ph.eqKey !== eqKey) { if (ph.hero) ph.hero.dispose(); ph.hero = HERO3D.create({ equip: heroEquip(), toy: true, calm: true }); ph.scene.add(ph.hero.root); ph.eqKey = eqKey; }
    if (ph.pose !== pose) { ph.hero.setPose(pose); ph.pose = pose; ph.hero.setFace(null); for (var st = 0; st < 40; st++) ph.hero.update(0.05); }   // ポーズを すぐ 決める(保存の 1枚でも ずれない)
    var key = comps.map(function (c) { return c.id || c.emoji; }).join(',');
    if (key !== ph.key) {
      ph.comps.forEach(function (o) { o.dispose(); }); ph.comps = []; ph.key = key;
      comps.forEach(function (c, i) {
        var id = c.id || null, o;
        if (id) o = makeComp(id, { face: 0, badge: false });
        else { o = makeComp('__x', { face: 0, badge: false }); }
        var slot = i < 6 ? FRONT[i] : BACK[i - 6]; if (!slot) return;
        o.root.position.set(slot[0], 0, slot[1]); o.root.scale.setScalar(i < 6 ? 0.66 : 0.74); o.root.rotation.y = -slot[0] * 0.12;
        ph.scene.add(o.root); ph.comps.push(o);
      });
    }
    var lie = pose === 'sleep';
    ph.hero.root.position.set(lie ? 0.25 : 0, 0, lie ? 2.2 : 0); ph.hero.root.scale.setScalar(1.45);
    ph.cam.position.set(0, 1.9, 11); ph.cam.lookAt(0, 1.05, 0);
    return ph;
  }
  var _sz = null;
  /* c2 = 2D の ctx(写真の 360×450 の 座標に なっている)。(0,0)〜(360,450) に 3D を 描く */
  function photoDraw(c2, opts) {
    if (!GL.ok || !GL.renderer) return false;
    var ph = photoSetup(opts || {}), R = GL.renderer, cv = GL.canvas;
    var tr = c2.getTransform ? c2.getTransform() : null, sx = tr ? Math.hypot(tr.a, tr.b) : 3;
    var pw = Math.max(64, Math.round(360 * sx)), phh = Math.max(80, Math.round(450 * sx));
    if (!opts.save) { var kk = Math.min(1, cv.width / pw, cv.height / phh); pw = Math.floor(pw * kk); phh = Math.floor(phh * kk); }   // 画面では 大きさを 変えない(毎コマ 作りなおさない)
    var t = (opts && opts.t != null) ? opts.t : (typeof G !== 'undefined' ? G.t : 0), dt = Math.min(0.05, Math.max(0, t - (ph.lastT == null ? t : ph.lastT))); ph.lastT = t;
    ph.hero.update(dt || 0.016);
    ph.comps.forEach(function (o) { o.update(dt || 0.016); });
    if (ph.fires) ph.fires.forEach(function (f, i) { flick(f, t + i, 1); });
    if (ph.deadBoss) ph.deadBoss.update(dt || 0.016);
    /* 描く場所が 足りなければ 一時的に 大きくする */
    var pr = R.getPixelRatio(), resized = false;
    if (pw > cv.width || phh > cv.height) { R.setPixelRatio(1); R.setSize(Math.max(pw, cv.width), Math.max(phh, cv.height), false); pr = 1; resized = true; }
    ph.cam.aspect = 360 / 450; ph.cam.updateProjectionMatrix(); ph.cam.updateMatrixWorld();
    GL.setOutline(ph.cam, 450 * SC);
    R.setScissorTest(true); R.setViewport(0, 0, pw / pr, phh / pr); R.setScissor(0, 0, pw / pr, phh / pr);
    R.setClearColor('#fff6e6', 1); R.clear(); R.render(ph.scene, ph.cam);
    R.setScissorTest(false);
    try { c2.drawImage(cv, 0, cv.height - phh, pw, phh, 0, 0, 360, 450); } catch (e) { }
    if (resized) GL.resize();
    R.setClearColor(GL.COL.bg, 1);
    return true;
  }
  PHOTO3D = { ok: function () { return !!GL.ok && !/[#&]no3d/.test(location.hash || ''); }, draw: function (c2, opts) { try { return photoDraw(c2, opts); } catch (e) { console.error('[photo3d]', e); return false; } } };

  /* =====================================================================
     試す印: #noinstall&gltest=battle(&ph=0〜3 &mood=angry &act=claw)
     ===================================================================== */
  var HS = location.hash || '';
  function prm(k) { var mm = new RegExp('[#&]' + k + '=([^&]*)').exec(HS); return mm ? decodeURIComponent(mm[1]) : null; }
  if (prm('gltest') !== 'battle') return;
  setTimeout(function () {
    var fake = { view: { phase: +(prm('ph') || 0), mood: prm('mood') || 'normal', heroHp: 100, heroMax: 100, comps: {} }, st: { comps: [] }, shake: { t: 0 }, spin: -1, dark: -1, bigT: -1, msgLines: [] };
    ['aunt', 'dragon_small', 'retired_hero', 'mage', 'bus_driver', 'sumo', 'grandma', 'priest', 'monsters', 'inventor'].forEach(function (id) { fake.st.comps.push({ id: id }); fake.view.comps[id] = { alive: true }; });
    SCENES.battle = { enter: function () { if (window.HUD) HUD.hide(); }, draw: function () { txt(GL.info.fps + 'fps 描く回数 ' + GL.info.calls + ' 三角 ' + GL.info.tris + ' 画質 ' + GL.Q.lvl, 195, 770, 12, '#fff', 'center', 800, null); } };
    go('battle'); start(fake); B.boss.setPhase(fake.view.phase);
    if (prm('act')) setInterval(function () { if (B) B.boss.act(prm('act')); }, 2500);
    window.__b3 = B; window.__fake = fake;
  }, 50);
});
