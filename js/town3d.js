'use strict';
/* =====================================================================
   町の3D(town3d.js)— 2027-01 係C
   - map.js の MAP(24×24)の記号から、町を 立体に 組み立てる。three が読めたときだけ(GL.def)。
     読めない・#no3d のときは TOWN3D は null のまま = town.js の 2D の町で 遊べる。
   - 1マス = 1。マス (x, y) の まん中が 3D の (x, 0, y)。北(上)が -Z、南(手前)が +Z。
   - 歩く・話す・扉に入る などの しくみは town.js のまま。ここは「見た目」と「タップした所 → マス」だけ。
   - 軽くする くふう: 動かない物は 8×8 マスずつ GL.bake で まとめる(見えない かたまりは 描かない)。
     木と花の ゆれは まとめた形のまま 頂点を ずらす(描く回数は ふえない)。水は 絵を ずらすだけ。
     けむり・噴水の しぶき・光の粒は 点(Points)1つずつで まとめて描く。
   town.js から使う: TOWN3D.on() / TOWN3D.drawOver()(3D の上に 字・札だけ 2D で描く)/ TOWN3D.tapWorld(x, y) → {x, y}(町の絵の座標 px)
   たしかめ: #noinstall&gltest=town(町を まるごと 見下ろす)
   ===================================================================== */
var TOWN3D = null;
GL.def(function (THREE) {
  var T = THREE, PI = Math.PI, PT = GL.part, GR = GL.grp, J = GL.joint, INK = GL.COL.ink;
  /* 町が うしろに見える 場面(店・装備・なかま などは 町を うすく暗くして 上に窓を出す) */
  var ON = ['town', 'confirmBoss', 'equip', 'party', 'items', 'kizunaNote', 'weapon', 'armor', 'accessory', 'zakka', 'home', 'castle', 'church', 'inn', 'aunt', 'shoukai'];
  var HERO_S = 0.6, COMP_S = 0.78, NPC_S = 0.78;
  var LEAN = -0.36;   // 人形を 少し うしろへ 傾ける(上から見ても 顔が見える)。影と 台は 傾けない
  var PITCH = 61 * PI / 180, CAM_D = 26, FOV = 34;     // ななめ上から 見下ろす
  var VIEW_Y = 52, VIEW_H = 576;

  var scene = null, camera = null, built = false, state = null, lastSync = -1, clock = 0;
  var uSway = { value: 0 };
  function hash(x, y) { var h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
  function tile(x, y) { return typeof tileAt === 'function' ? tileAt(x, y) : 'T'; }

  /* ---------- 材質(ゆれる木・花) ---------- */
  function swayPatch(sh) {
    sh.uniforms.uSway = uSway;
    sh.vertexShader = 'uniform float uSway;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n{ float swH = max( 0.0, transformed.y - 0.25 );\n' +
      '  float swP = transformed.x * 0.83 + transformed.z * 0.57;\n' +
      '  transformed.x += sin( uSway * 1.6 + swP ) * 0.028 * swH + sin( uSway * 3.7 + swP * 2.1 ) * 0.006 * swH;\n' +
      '  transformed.z += cos( uSway * 1.2 + swP * 1.3 ) * 0.016 * swH; }');
  }
  var SWAY = null, SWAY_INK = null;
  function swayMats() {
    if (SWAY) return;
    SWAY = GL.polish(new T.MeshLambertMaterial({ vertexColors: true }), 0.06, 1);
    var pre = SWAY.onBeforeCompile; SWAY.onBeforeCompile = function (sh) { pre(sh); swayPatch(sh); }; SWAY.customProgramCacheKey = function () { return 'hp-look-sway'; };
    SWAY_INK = new T.MeshBasicMaterial({ color: INK, side: T.BackSide });
    SWAY_INK.onBeforeCompile = function (sh) { GL.OUTLINE.onBeforeCompile(sh); swayPatch(sh); }; SWAY_INK.customProgramCacheKey = function () { return 'hp-outline-sway'; };
  }

  /* ---------- 形 ---------- */
  var G3 = null;
  function g3() {
    if (G3) return G3;
    var tri = new T.Shape(); tri.moveTo(-0.5, 0); tri.lineTo(0.5, 0); tri.lineTo(0, 1); tri.closePath();
    var gable = new T.ExtrudeGeometry(tri, { depth: 1, bevelEnabled: false }); gable.translate(0, 0, -0.5); gable.rotateY(PI / 2);
    G3 = {
      gable: gable,                                          // 三角の柱(屋根の下の かべ)
      ico: new T.IcosahedronGeometry(1, 1),                  // 木の葉(軽い)
      ico0: new T.IcosahedronGeometry(1, 0),                 // 石
      pyr: new T.ConeGeometry(1, 1, 4),                      // 四角すい(教会の とんがり)
      half: new T.CylinderGeometry(1, 1, 1, 12, 1, false, 0, PI),   // 半分の つつ(扉の上・アーチ)
      cone8: new T.ConeGeometry(1, 1, 10),
      flower: new T.SphereGeometry(1, 6, 4),
      petal: new T.SphereGeometry(1, 5, 3),
      arc: new T.TorusGeometry(1, 0.22, 8, 16, PI)
    };
    for (var k in G3) G3[k].userData.shared = true;
    return G3;
  }
  /* 角の少し丸い 箱(大きさ そのまま。丸みは r で決まる = 大きい建物でも 角が ぼてっと しない) */
  function rbox(w, h, d, r) {
    var g = new T.BoxGeometry(w, h, d, 2, 2, 2), p = g.attributes.position, n = g.attributes.normal, v = new T.Vector3(), c = new T.Vector3();
    var hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r;
    for (var i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); c.set(Math.max(-hx, Math.min(hx, v.x)), Math.max(-hy, Math.min(hy, v.y)), Math.max(-hz, Math.min(hz, v.z)));
      v.sub(c); var l = v.length() || 1; v.multiplyScalar(1 / l);
      p.setXYZ(i, c.x + v.x * r, c.y + v.y * r, c.z + v.z * r); n.setXYZ(i, v.x, v.y, v.z);
    }
    return g;
  }
  function boxAt(par, col, x, y, z, w, h, d, r, opt) { var m = new T.Mesh(rbox(w, h, d, r == null ? 0.05 : r), GL.mat(col, opt)); m.position.set(x, y, z); if (opt && opt.shiny) m.userData.shiny = 1; par.add(m); return m; }

  /* ---------- 地面の絵(1枚の絵。タイルごとの 草・石だたみ・畑・木の床) ---------- */
  var PX = 56;
  function groundTex() {
    return GL.canvasTex(24 * PX, 24 * PX, function (c, w) {
      var S = PX;
      function rr(x, y, ww, hh, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + ww, y, x + ww, y + hh, r); c.arcTo(x + ww, y + hh, x, y + hh, r); c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + ww, y, r); c.closePath(); }
      var GRASS = '#bfe7a0', GRASS2 = '#b2df92', STONE = '#f1dcb2', STONE2 = '#e6cb98', GARDEN = '#d2ecb4';
      for (var y = 0; y < 24; y++) for (var x = 0; x < 24; x++) {
        var ch = tile(x, y), px = x * S, py = y * S, h = hash(x, y);
        var st = '#EF'.indexOf(ch) >= 0 || (ch === 'b' && y < 20) || 'GD'.indexOf(ch) >= 0;
        if (st) {
          c.fillStyle = STONE; c.fillRect(px, py, S, S);
          /* 石だたみ: ずらした 丸い石 */
          c.fillStyle = STONE2;
          for (var k = 0; k < 4; k++) { var ox = (k % 2) * S / 2 + ((y + (k > 1 ? 1 : 0)) % 2) * S / 4, oy = (k > 1 ? S / 2 : 0); rr(px + ox + 3, py + oy + 3, S / 2 - 6, S / 2 - 6, 7); c.fill(); }
          c.fillStyle = 'rgba(255,255,255,.35)'; for (k = 0; k < 4; k++) { ox = (k % 2) * S / 2 + ((y + (k > 1 ? 1 : 0)) % 2) * S / 4; oy = (k > 1 ? S / 2 : 0); rr(px + ox + 6, py + oy + 5, S / 2 - 14, 4, 2); c.fill(); }
        } else if (ch === 's') {
          c.fillStyle = GARDEN; c.fillRect(px, py, S, S);
          c.fillStyle = '#c4a27a'; for (k = 0; k < 3; k++) { rr(px + 4, py + 6 + k * 17, S - 8, 9, 4); c.fill(); }
        } else if (ch === '=') {
          c.fillStyle = '#9ad8f5'; c.fillRect(px, py, S, S);
        } else if (ch === '~') {
          c.fillStyle = '#86c8e8'; c.fillRect(px, py, S, S);
        } else {
          c.fillStyle = h < 0.5 ? GRASS : GRASS2; c.fillRect(px, py, S, S);
          c.fillStyle = 'rgba(150,205,120,.55)';
          for (k = 0; k < 5; k++) { var hx = hash(x * 7 + k, y * 3), hy = hash(x * 3, y * 7 + k); c.beginPath(); c.ellipse(px + hx * S, py + hy * S, 4 + hx * 4, 2.5, 0, 0, 7); c.fill(); }
        }
      }
      /* 石だたみの ふち(草との さかい)を やわらかく */
      c.strokeStyle = 'rgba(200,170,120,.55)'; c.lineWidth = 3;
      for (y = 0; y < 24; y++) for (x = 0; x < 24; x++) {
        var a = '#EFGD'.indexOf(tile(x, y)) >= 0;
        if (!a) continue;
        [[0, -1], [0, 1], [-1, 0], [1, 0]].forEach(function (d) {
          var b = '#EFGDb'.indexOf(tile(x + d[0], y + d[1])) >= 0; if (b) return;
          c.beginPath();
          if (d[1] === -1) { c.moveTo(x * S, y * S + 1.5); c.lineTo(x * S + S, y * S + 1.5); }
          if (d[1] === 1) { c.moveTo(x * S, y * S + S - 1.5); c.lineTo(x * S + S, y * S + S - 1.5); }
          if (d[0] === -1) { c.moveTo(x * S + 1.5, y * S); c.lineTo(x * S + 1.5, y * S + S); }
          if (d[0] === 1) { c.moveTo(x * S + S - 1.5, y * S); c.lineTo(x * S + S - 1.5, y * S + S); }
          c.stroke();
        });
      }
      /* 建物・木の 足もとの やわらかい かげ(地面に 描いておく = 軽い) */
      c.save(); c.filter = 'blur(10px)'; c.fillStyle = 'rgba(80,60,40,.30)';
      BLD.forEach(function (b) { c.fillRect((b.x0 - 0.42) * S, (b.y0 - 0.45) * S + S * 0.5, (b.x1 - b.x0 + 0.84 + 0.35) * S, (b.y1 - b.y0 + 0.78) * S); });
      c.fillRect(6.6 * S, 0, 10.6 * S, 5.2 * S);
      c.fillStyle = 'rgba(70,90,50,.28)';
      for (y = 0; y < 24; y++) for (x = 0; x < 24; x++) if (tile(x, y) === 'T') { c.beginPath(); c.ellipse((x + 0.62) * S, (y + 0.62) * S, S * 0.5, S * 0.4, 0, 0, 7); c.fill(); }
      c.restore();
      if (c.filter === undefined) { /* blur が 使えない古い機械は かげなし でよい */ }
    });
  }

  /* ---------- 建物の 表 ---------- */
  var BLD = [
    { id: 'weapon', x0: 1, x1: 4, y0: 7, y1: 9, roof: '#ee8468', door: [2, 9], label: '⚔️ 武器屋', emo: '⚔️', awn: 1 },
    { id: 'armor', x0: 6, x1: 9, y0: 7, y1: 9, roof: '#6fbf9a', door: [7, 9], label: '🛡️ 防具屋', emo: '🛡️', awn: 1 },
    { id: 'church', x0: 14, x1: 17, y0: 7, y1: 9, roof: '#a996e6', wall: '#fffaf2', door: [15, 9], label: '⛪ 教会', church: 1 },
    { id: 'inn', x0: 19, x1: 22, y0: 7, y1: 9, roof: '#ffad55', door: [20, 9], label: '🛏️ 宿', emo: '🛏️', chim: [21.6], awn: 1 },
    { id: 'accessory', x0: 1, x1: 4, y0: 16, y1: 18, roof: '#e68bd0', door: [2, 18], label: '💍 アクセ屋', emo: '💍', awn: 1 },
    { id: 'zakka', x0: 6, x1: 9, y0: 16, y1: 18, roof: '#e6bf5e', door: [7, 18], label: '🧺 雑貨屋', emo: '🧺', awn: 1 },
    { id: 'home', x0: 14, x1: 22, y0: 16, y1: 19, roof: '#74b6ee', door: [18, 19], label: '🏠 へっぽこの家', chim: [15.6, 21], big: 1 },
    { id: 'aunt', x0: 20, x1: 22, y0: 20, y1: 21, roof: '#ff9a9a', door: [21, 21], label: 'おばさんの家', emo: '🏡', chim: [20.4], small: 1 },
    { id: 'shoukai', x0: 4, x1: 6, y0: 0, y1: 1, roof: '#ff92c8', door: [5, 1], label: '🤝 なかま紹介所', emo: '🤝', small: 1 }
  ];
  var CASTLE = { x0: 7, x1: 16, y0: 0, y1: 4, door: [11, 4] };
  var WALL = '#fff3dc', WALL_D = '#f0dcb4', WOODD = '#a8703e', GLASS = '#bfe7ff';

  /* 看板の絵(1枚の絵に まとめて、1回で描く) */
  var SIGN = { cv: null, quads: [] };
  function signAtlas() {
    var W2 = 1024, H2 = 1024, c = document.createElement('canvas'); c.width = W2; c.height = H2;
    var x = c.getContext('2d'), cells = {}, cx = 0, cy = 0, rowH = 0;
    var FONT = typeof TEXT_FONT !== 'undefined' ? TEXT_FONT : 'sans-serif', EF = typeof EMOJI_FONT !== 'undefined' ? EMOJI_FONT : 'sans-serif';
    function put(key, w, h, draw) { if (cx + w > W2) { cx = 0; cy += rowH + 4; rowH = 0; } draw(cx, cy, w, h); cells[key] = [cx / W2, 1 - (cy + h) / H2, (cx + w) / W2, 1 - cy / H2, w / h]; cx += w + 4; rowH = Math.max(rowH, h); }
    function rr(a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
    BLD.concat([{ id: 'castle', label: '🏰 お城' }]).forEach(function (b) {
      x.font = '900 60px ' + FONT; var tw = Math.ceil(x.measureText(b.label).width) + 56;
      put('L' + b.id, tw, 96, function (a, bb, w, h) {
        x.fillStyle = '#fff6e6'; rr(a + 4, bb + 4, w - 8, h - 8, 26); x.fill(); x.lineWidth = 7; x.strokeStyle = INK; x.stroke();
        x.fillStyle = INK; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '900 60px ' + FONT; x.fillText(b.label, a + w / 2, bb + h / 2 + 3);
      });
      if (b.emo) put('E' + b.id, 128, 128, function (a, bb, w, h) {
        x.fillStyle = '#fff6e6'; x.beginPath(); x.arc(a + 64, bb + 64, 58, 0, 7); x.fill(); x.lineWidth = 7; x.strokeStyle = INK; x.stroke();
        x.font = '70px ' + EF; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(b.emo, a + 64, bb + 68);
      });
    });
    SIGN.cells = cells; SIGN.cv = c;
  }
  /* 看板の四角を 1つの形に足していく */
  function addQuad(key, cxp, cyp, czp, width, tiltX) {
    var cell = SIGN.cells[key]; if (!cell) return null;
    var w = width, h = width / cell[4];
    SIGN.quads.push({ c: cell, p: [cxp, cyp, czp], w: w, h: h, tilt: tiltX || 0 });
    return { w: w, h: h };
  }
  function buildSigns(par) {
    var n = SIGN.quads.length; if (!n) return;
    var pos = new Float32Array(n * 12), uv = new Float32Array(n * 8), idx = [], v = new T.Vector3(), e = new T.Euler();
    SIGN.quads.forEach(function (q, i) {
      e.set(-q.tilt, 0, 0);
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (k, j) {
        v.set(k[0] * q.w / 2, k[1] * q.h / 2, 0).applyEuler(e);
        pos[i * 12 + j * 3] = q.p[0] + v.x; pos[i * 12 + j * 3 + 1] = q.p[1] + v.y; pos[i * 12 + j * 3 + 2] = q.p[2] + v.z;
        uv[i * 8 + j * 2] = k[0] < 0 ? q.c[0] : q.c[2]; uv[i * 8 + j * 2 + 1] = k[1] < 0 ? q.c[1] : q.c[3];
      });
      idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    });
    var g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeBoundingSphere();
    var tex = new T.CanvasTexture(SIGN.cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
    var m = new T.Mesh(g, new T.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.5 }));
    m.userData.ownGeo = 1; m.userData.ownMat = 1; m.userData.noInk = 1; m.userData.tex = tex; par.add(m);
  }

  /* ---------- 建物を 1つ 組み立てる ---------- */
  function building(par, sw, b) {
    var x0 = b.x0 - 0.46, x1 = b.x1 + 0.46, zB = b.y0 - 0.46, zF = b.y1 + 0.26, W = x1 - x0, D = zF - zB, xc = (x0 + x1) / 2, zc = (zB + zF) / 2;
    var Hw = b.big ? 1.35 : b.small ? 1.05 : 1.18, Rh = b.big ? 1.05 : b.small ? 0.7 : 0.82, wall = b.wall || WALL;
    var g = GR(par);
    boxAt(g, wall, xc, Hw / 2, zc, W, Hw, D, 0.06);
    boxAt(g, WALL_D, xc, 0.08, zc, W + 0.06, 0.16, D + 0.06, 0.04);                 // 土台
    boxAt(g, '#e9d2a6', xc, Hw - 0.03, zc, W + 0.05, 0.07, D + 0.05, 0.03);          // かべの上の ふち
    /* 屋根 */
    var gb = new T.Mesh(g3().gable, GL.mat(wall)); gb.position.set(xc, Hw, zc); gb.scale.set(W - 0.02, Rh, D - 0.02); g.add(gb);
    var ov = 0.2, a = Math.atan2(Rh, D / 2), L = Math.sqrt((D / 2 + ov) * (D / 2 + ov) + (ov * Math.tan(a) + Rh) * (ov * Math.tan(a) + Rh)), th = 0.13;
    var roofD = new T.Color(b.roof).multiplyScalar(0.86).getStyle();
    [1, -1].forEach(function (sd) {
      var zE = zc + sd * (D / 2 + ov), yE = Hw - ov * Math.tan(a), zR = zc, yR = Hw + Rh;
      var m = boxAt(g, b.roof, xc, (yE + yR) / 2 + th * 0.5 / Math.cos(a), (zE + zR) / 2 + sd * th * 0.5 * Math.sin(a), W + 0.34, th, L, 0.05);
      m.rotation.x = sd * a;
      /* 屋根の かわらの すじ(少し濃い 細い棒を 数本) */
      for (var k = 1; k < 4; k++) {
        var f = k / 4, zz = zR + (zE - zR) * f, yy = yR + (yE - yR) * f + th / Math.cos(a) + 0.005;
        var s = boxAt(g, roofD, xc, yy, zz, W + 0.36, 0.035, 0.05, 0.015); s.rotation.x = sd * a;
      }
    });
    var rid = PT(g, 'cyl', roofD, [xc, Hw + Rh + th * 0.9, zc], [0.09, W + 0.38, 0.09], [0, 0, PI / 2]);
    /* 看板(屋根の 手前の坂に のせる = 上から よく読める) */
    var tilt = PI / 2 - a, sy = Hw + Rh * 0.42, sz = zc + (D / 2) * 0.58;
    var sw2 = Math.min(W * 0.86, b.small ? 2.2 : 2.5);
    var q = addQuad('L' + b.id, xc, sy + Math.cos(a) * (th + 0.045), sz + Math.sin(a) * (th + 0.045), sw2, tilt);
    if (q) { var bd = boxAt(g, '#c9955a', xc, sy + Math.cos(a) * (th + 0.01), sz + Math.sin(a) * (th + 0.01), q.w + 0.08, q.h + 0.08, 0.05, 0.03); bd.rotation.x = -tilt; }
    /* 扉 */
    var dx = b.door[0], fz = zF;
    boxAt(g, '#ead2a8', dx, 0.02, fz + 0.2, 0.78, 0.04, 0.42, 0.02);                  // ふみ石
    boxAt(g, '#e7c9a0', dx, 0.42, fz + 0.015, 0.66, 0.84, 0.05, 0.03);                // わく
    boxAt(g, '#c98a52', dx, 0.38, fz + 0.04, 0.52, 0.74, 0.05, 0.03);
    var arch = PT(g, g3().half, '#c98a52', [dx, 0.75, fz + 0.04], [0.26, 0.05, 0.26], [PI / 2, 0, 0]);
    for (var k2 = -1; k2 <= 1; k2 += 2) boxAt(g, '#b5773f', dx + k2 * 0.12, 0.4, fz + 0.07, 0.03, 0.62, 0.02, 0.01);
    PT(g, 'sphL', '#ffd84d', [dx + 0.16, 0.38, fz + 0.08], 0.035, null, { shiny: true });
    if (b.awn) {   // しましまの ひさし
      for (var i = 0; i < 6; i++) {
        var ax = dx - 0.5 + (i + 0.5) / 6, aw = boxAt(g, i % 2 ? '#fff6e6' : b.roof, ax, 1.0, fz + 0.2, 1 / 6 + 0.005, 0.04, 0.42, 0.01); aw.rotation.x = 0.55;
      }
      boxAt(g, '#fff6e6', dx, 0.89, fz + 0.38, 1.02, 0.06, 0.03, 0.02).rotation.x = 0.55;
    }
    /* まど(扉の ない所に)+ 花の 箱 */
    for (var tx = b.x0; tx <= b.x1; tx++) {
      if (Math.abs(tx - dx) < 0.9) continue;
      var wy = Hw * 0.55, big = b.big ? 1 : 0;
      boxAt(g, '#fffaf0', tx, wy, fz + 0.02, 0.5, 0.5, 0.05, 0.03);
      boxAt(g, GLASS, tx, wy, fz + 0.04, 0.38, 0.38, 0.03, 0.02, { shiny: true });
      boxAt(g, '#fffaf0', tx, wy, fz + 0.06, 0.38, 0.035, 0.02, 0.01); boxAt(g, '#fffaf0', tx, wy, fz + 0.06, 0.035, 0.38, 0.02, 0.01);
      if (hash(tx, b.y1) < 0.6 || big) {
        boxAt(g, '#b5773f', tx, wy - 0.3, fz + 0.1, 0.5, 0.09, 0.14, 0.02);
        for (var f = 0; f < 4; f++) { var fc = ['#ff8fc8', '#ffd84d', '#ff6a6a', '#ffffff'][(tx + f) % 4]; PT(sw, g3().flower, f % 2 ? '#7cc868' : fc, [tx - 0.18 + f * 0.12, wy - 0.22, fz + 0.12], f % 2 ? [0.05, 0.035, 0.04] : 0.045); }
      }
      if (b.big) { boxAt(g, b.roof, tx - 0.3, wy, fz + 0.05, 0.08, 0.5, 0.03, 0.02); boxAt(g, b.roof, tx + 0.3, wy, fz + 0.05, 0.08, 0.5, 0.03, 0.02); }
    }
    /* つり看板(店の 目印)と ランプ */
    if (b.emo) {
      var ex = dx + (dx + 1 <= b.x1 ? 0.72 : -0.72);
      boxAt(g, '#6b4a2b', ex, 1.0, fz + 0.12, 0.04, 0.04, 0.26, 0.01);
      addQuad('E' + b.id, ex, 0.84, fz + 0.2, 0.34, 0.25);
    }
    var lx = dx + (b.emo && dx + 1 <= b.x1 ? -0.42 : 0.42);
    boxAt(g, '#6b4a2b', lx, 0.92, fz + 0.06, 0.05, 0.05, 0.12, 0.01);
    PT(g, 'sphL', '#fff6c8', [lx, 0.85, fz + 0.12], 0.055);
    state.glows.push(GL.glow(par, '#ffcf66', [lx, 0.85, fz + 0.14], 0.5, 0.45));
    /* えんとつ */
    (b.chim || []).forEach(function (cx) {
      var cz = zc - D * 0.18, cy = Hw + Rh * (1 - (D * 0.18) / (D / 2)) + 0.05;
      boxAt(g, '#d98a6a', cx, cy + 0.25, cz, 0.28, 0.6, 0.28, 0.04); boxAt(g, '#c0735a', cx, cy + 0.57, cz, 0.34, 0.08, 0.34, 0.03);
      state.smoke.push([cx, cy + 0.65, cz]);
    });
    /* 教会: とんがり屋根の 塔・金の十字・まるい まど */
    if (b.church) {
      var tz = zc + 0.1;
      boxAt(g, wall, xc, Hw + Rh + 0.35, tz, 0.62, 1.0, 0.62, 0.04);
      boxAt(g, '#e9d2a6', xc, Hw + Rh + 0.86, tz, 0.7, 0.06, 0.7, 0.02);
      PT(g, g3().pyr, b.roof, [xc, Hw + Rh + 1.3, tz], [0.5, 0.85, 0.5], [0, PI / 4, 0]);
      PT(g, 'cyl', '#8a6a9a', [xc, Hw + Rh + 0.45, tz + 0.315], [0.14, 0.02, 0.14], [PI / 2, 0, 0]);
      PT(g, 'sphL', '#ffd84d', [xc, Hw + Rh + 0.45, tz + 0.2], [0.11, 0.11, 0.1], null, { shiny: true });   // 鐘
      PT(g, 'box', '#ffd84d', [xc, Hw + Rh + 1.93, tz], [0.05, 0.36, 0.05], null, { shiny: true });
      PT(g, 'box', '#ffd84d', [xc, Hw + Rh + 1.98, tz], [0.22, 0.05, 0.05], null, { shiny: true });
      PT(g, 'cyl', '#ffb8d8', [xc, Hw * 0.78, fz + 0.03], [0.2, 0.03, 0.2], [PI / 2, 0, 0], { shiny: true });
      PT(g, 'torT', '#ffd84d', [xc, Hw * 0.78, fz + 0.05], 0.2, null, { shiny: true });
    }
    state.bld.push({ b: b, x0: x0 - 0.2, x1: x1 + 0.2, z0: zB - 0.2, z1: zF + 0.2, h: Hw + Rh + 0.3 });
    return g;
  }

  /* ---------- お城 ---------- */
  function castle(par, sw) {
    var g = GR(par), CW = '#efeaf8', CWD = '#d8d0ea', CR = '#b9a3ee', GOLD = '#ffd84d';
    var x0 = 6.6, x1 = 16.4, zF = 4.3;
    /* 手前の城壁 と 上の でこぼこ */
    boxAt(g, CW, 11.5, 0.75, 3.8, x1 - x0, 1.5, 1.0, 0.06);
    boxAt(g, CWD, 11.5, 0.1, 3.8, x1 - x0 + 0.06, 0.2, 1.06, 0.04);
    for (var x = x0 + 0.35; x < x1 - 0.2; x += 0.55) { if (Math.abs(x - 11.5) < 1.2) continue; boxAt(g, CW, x, 1.62, 4.15, 0.32, 0.26, 0.3, 0.04); }
    /* 門(金の とびら・アーチ) */
    boxAt(g, '#5a4a6a', 11.5, 0.62, zF + 0.01, 1.7, 1.24, 0.05, 0.02);
    PT(g, g3().half, '#5a4a6a', [11.5, 1.24, zF + 0.01], [0.85, 0.05, 0.85], [PI / 2, 0, 0]);
    [-1, 1].forEach(function (sd) {
      boxAt(g, GOLD, 11.5 + sd * 0.4, 0.6, zF + 0.05, 0.76, 1.18, 0.05, 0.03, { shiny: true });
      for (var k = 0; k < 3; k++) boxAt(g, '#d9a400', 11.5 + sd * 0.4, 0.25 + k * 0.38, zF + 0.085, 0.7, 0.04, 0.02, 0.01);
      PT(g, 'torT', '#d9a400', [11.5 + sd * 0.12, 0.62, zF + 0.1], 0.06, null, { shiny: true });
    });
    PT(g, g3().arc, CWD, [11.5, 1.24, zF + 0.05], [0.92, 0.92, 0.5]);
    /* 奥の おしろ(本館)+ 真ん中の 高い塔 */
    boxAt(g, CW, 11.5, 1.6, 1.6, 6.0, 3.2, 2.8, 0.08);
    boxAt(g, CWD, 11.5, 3.22, 1.6, 6.1, 0.1, 2.9, 0.03);
    for (x = 8.7; x < 14.4; x += 0.55) { boxAt(g, CW, x, 3.38, 2.95, 0.3, 0.25, 0.25, 0.04); }
    var gb = new T.Mesh(g3().gable, GL.mat(CR)); gb.position.set(11.5, 3.27, 1.35); gb.scale.set(5.6, 1.2, 2.2); g.add(gb);
    PT(g, 'cyl', CW, [11.5, 4.1, 1.6], [0.8, 3.0, 0.8]);
    PT(g, 'cyl', CWD, [11.5, 5.62, 1.6], [0.88, 0.1, 0.88]);
    PT(g, g3().cone8, CR, [11.5, 6.55, 1.6], [0.98, 1.8, 0.98]);
    PT(g, 'cylL', '#8a6a4a', [11.5, 7.7, 1.6], [0.025, 0.7, 0.025]);
    state.flags.push(flag(par, 11.5, 7.95, 1.6, '#ff6a6a'));
    /* 塔の まど・バルコニー(王さまが 手を ふる) */
    [[11.5, 4.9, 2.38]].forEach(function (w) { boxAt(g, '#7a5aa8', w[0], w[1], w[2], 0.34, 0.5, 0.05, 0.05); PT(g, g3().half, '#7a5aa8', [w[0], w[1] + 0.25, w[2]], [0.17, 0.05, 0.17], [PI / 2, 0, 0]); });
    boxAt(g, CWD, 11.5, 2.42, 3.02, 1.8, 0.1, 0.8, 0.03);
    for (var bx = 10.75; bx <= 12.3; bx += 0.25) PT(g, 'cylL', CW, [bx, 2.6, 3.38], [0.035, 0.3, 0.035]);
    boxAt(g, CW, 11.5, 2.76, 3.38, 1.8, 0.06, 0.08, 0.02);
    for (var wx = 9.2; wx <= 13.8; wx += 1.15) { if (Math.abs(wx - 11.5) < 0.5) continue; boxAt(g, '#7a5aa8', wx, 1.75, 3.01, 0.32, 0.5, 0.05, 0.05); PT(g, g3().half, '#7a5aa8', [wx, 2.0, 3.01], [0.16, 0.05, 0.16], [PI / 2, 0, 0]); }
    /* 四すみの 塔 */
    [[7.2, 3.6, 2.5], [15.8, 3.6, 2.5], [7.4, 0.6, 3.2], [15.6, 0.6, 3.2]].forEach(function (tw, i) {
      PT(g, 'cyl', CW, [tw[0], tw[2] / 2, tw[1]], [0.62, tw[2], 0.62]);
      PT(g, 'cyl', CWD, [tw[0], tw[2] + 0.02, tw[1]], [0.7, 0.1, 0.7]);
      PT(g, g3().cone8, CR, [tw[0], tw[2] + 0.62, tw[1]], [0.76, 1.2, 0.76]);
      boxAt(g, '#7a5aa8', tw[0], tw[2] * 0.62, tw[1] + 0.6, 0.2, 0.34, 0.05, 0.04);
      PT(g, 'sphL', GOLD, [tw[0], tw[2] + 1.27, tw[1]], 0.07, null, { shiny: true });
      if (i < 2) state.flags.push(flag(par, tw[0], tw[2] + 1.3, tw[1], i ? '#64b5f6' : '#ffd84d', 0.55));
    });
    /* 看板(門の上) */
    var q = addQuad('Lcastle', 11.5, 2.5 + Math.sin(0.6) * 0.05, 4.39 + Math.cos(0.6) * 0.05, 1.9, 0.6);
    if (q) { var bd = boxAt(g, '#c9955a', 11.5, 2.5, 4.39, q.w + 0.08, q.h + 0.08, 0.05, 0.03); bd.rotation.x = -0.6; [-1, 1].forEach(function (k) { PT(g, 'cylL', '#8a6a4a', [11.5 + k * 0.7, 2.0, 4.3], [0.035, 0.9, 0.035]); }); }
    state.bld.push({ b: { door: CASTLE.door, id: 'castle' }, x0: 6.4, x1: 16.6, z0: -0.6, z1: 4.5, h: 4 });
    return g;
  }
  function flag(par, x, y, z, col, s) {
    var j = J(par, x, y, z); s = s || 1;
    var m = PT(j, 'boxS', col, [0.22 * s, -0.08 * s, 0], [0.42 * s, 0.26 * s, 0.02], null, { dyn: true });
    GL.ink(j); return j;
  }

  /* ---------- 木・花・草・さく・ベンチ・畑 ---------- */
  var LEAF = ['#8fd477', '#7cc868', '#9be38a', '#86cf6e'];
  function tree(st, sw, x, z, s, kind, few) {
    var h = hash(x * 13, z * 7);
    PT(st, 'cylL', '#b07a4a', [x, 0.35 * s, z], [0.1 * s, 0.7 * s, 0.1 * s]);
    if (kind === 'pine') {
      for (var k = 0; k < (few ? 2 : 3); k++) PT(sw, g3().cone8, k % 2 ? '#6fbf68' : '#7ccb70', [x, (0.75 + k * 0.38) * s, z], [(0.55 - k * 0.12) * s, 0.6 * s, (0.55 - k * 0.12) * s]);
      return;
    }
    var c = LEAF[Math.floor(h * 4)], c2 = LEAF[(Math.floor(h * 4) + 1) % 4];
    PT(sw, g3().ico, c, [x, 1.0 * s, z], [0.52 * s, 0.46 * s, 0.52 * s], [h * 3, h * 5, 0]);
    PT(sw, g3().ico, c2, [x + (h - 0.5) * 0.3 * s, 1.36 * s, z - 0.06 * s], [0.36 * s, 0.32 * s, 0.36 * s], [h, 0, h * 2]);
    if (few) return;
    PT(sw, g3().ico, c, [x + 0.28 * s, 0.86 * s, z + 0.14 * s], [0.3 * s, 0.27 * s, 0.3 * s]);
    if (h > 0.7) for (var f = 0; f < 3; f++) PT(sw, g3().flower, h > 0.85 ? '#ff8a6a' : '#ffffff', [x + Math.sin(f * 2.1 + h * 9) * 0.42 * s, (1.05 + f * 0.1) * s, z + 0.3 * s + Math.cos(f * 2.1) * 0.12], 0.06 * s);
  }
  function flowerBed(sw, x, z) {
    for (var i = 0; i < 5; i++) {
      var h = hash(x * 5 + i, z * 11 + i), fx = x + (hash(i, x) - 0.5) * 0.7, fz = z + (hash(z, i) - 0.5) * 0.7;
      var col = ['#ff8fc8', '#ffd84d', '#ff6a6a', '#ffffff', '#b48cff'][Math.floor(h * 5)];
      PT(sw, 'cylL', '#6fbf5a', [fx, 0.1, fz], [0.015, 0.2, 0.015], null, { noInk: true });
      for (var k = 0; k < 5; k++) { var a = k / 5 * PI * 2 + h; PT(sw, g3().petal, col, [fx + Math.cos(a) * 0.045, 0.21, fz + Math.sin(a) * 0.045], [0.042, 0.02, 0.042], null, { noInk: true }); }
      PT(sw, g3().petal, '#ffd24a', [fx, 0.225, fz], 0.026);
      PT(sw, g3().petal, '#7cc868', [fx + 0.05, 0.06, fz], [0.06, 0.02, 0.03], [0, h * 3, 0.3], { noInk: true });
    }
  }
  function tuft(sw, x, z) { for (var k = 0; k < 3; k++) PT(sw, 'cone', k ? '#9bd87c' : '#8ccd6c', [x + (k - 1) * 0.05, 0.06, z + (k % 2) * 0.03], [0.025, 0.14 - k * 0.02, 0.025], [0, 0, (k - 1) * 0.35], { noInk: true }); }
  function fence(st, x, z) {
    for (var k = -1; k <= 1; k += 2) boxAt(st, '#d9a872', x + k * 0.33, 0.24, z, 0.09, 0.48, 0.09, 0.02);
    boxAt(st, '#e8bd85', x, 0.34, z, 1.0, 0.07, 0.05, 0.02); boxAt(st, '#e8bd85', x, 0.18, z, 1.0, 0.07, 0.05, 0.02);
  }
  function bench(st, x, z, rot) {
    var g = GR(st, x, 0, z); g.rotation.y = rot || 0;
    boxAt(g, '#d9955a', 0, 0.24, 0, 0.8, 0.06, 0.3, 0.02); boxAt(g, '#d9955a', 0, 0.42, -0.13, 0.8, 0.2, 0.05, 0.02);
    [-1, 1].forEach(function (k) { boxAt(g, '#8a5a3a', k * 0.32, 0.12, 0, 0.06, 0.24, 0.26, 0.01); });
  }

  /* ---------- 水(絵を ずらして ゆらめく) ---------- */
  var WATER = [];
  function waterMat(base, lite) {
    var t = GL.canvasTex(128, 128, function (c, w) {
      c.fillStyle = base; c.fillRect(0, 0, w, w);
      c.strokeStyle = lite; c.lineCap = 'round'; c.lineWidth = 5;
      for (var i = 0; i < 7; i++) { var x = hash(i, 3) * w, y = hash(3, i) * w, l = 16 + hash(i, i) * 20; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + l / 2, y - 5, x + l, y); c.stroke(); c.beginPath(); c.moveTo(x - w, y); c.quadraticCurveTo(x - w + l / 2, y - 5, x - w + l, y); c.stroke(); }
    });
    t.wrapS = t.wrapT = T.RepeatWrapping;
    var m = new T.MeshLambertMaterial({ map: t, emissive: new T.Color('#2a5a70'), emissiveIntensity: 0.25 });
    m.userData.tex = t; WATER.push(t); return m;
  }
  function waterPlane(par, mat, x, z, w, d, y, rep) {
    var m = new T.Mesh(GL.geo.plane, mat); m.rotation.x = -PI / 2; m.position.set(x, y, z); m.scale.set(w, d, 1); m.userData.noInk = 1; par.add(m);
    mat.map.repeat.set(rep || w / 2, (rep || w / 2) * d / w); return m;
  }

  /* ---------- 点(けむり・しぶき・キラキラ)をまとめて描く ---------- */
  function pointsMat(tex, add) {
    return new T.ShaderMaterial({
      uniforms: { map: { value: tex }, uScale: { value: 400 } },
      vertexShader: 'attribute float size; attribute vec4 col; varying vec4 vC; uniform float uScale;\n' +
        'void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * uScale / -mv.z; gl_Position = projectionMatrix * mv; vC = col; }',
      fragmentShader: 'uniform sampler2D map; varying vec4 vC;\nvoid main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC.rgb, vC.a * t.a);\n#include <colorspace_fragment>\n}',
      transparent: true, depthWrite: false, blending: add ? T.AdditiveBlending : T.NormalBlending
    });
  }
  function makePoints(par, n, tex, add) {
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('size', new T.BufferAttribute(new Float32Array(n), 1));
    g.setAttribute('col', new T.BufferAttribute(new Float32Array(n * 4), 4));
    var p = new T.Points(g, pointsMat(tex, add)); p.frustumCulled = false; p.renderOrder = 6; p.userData.ownGeo = 1; p.userData.ownMat = 1; par.add(p);
    return p;
  }
  var puffTex = null;
  function puff() {
    if (puffTex) return puffTex;
    puffTex = GL.canvasTex(64, 64, function (c, w) { var g = c.createRadialGradient(32, 30, 2, 32, 32, 30); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.6, 'rgba(255,255,255,.85)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.beginPath(); c.arc(32, 32, 30, 0, 7); c.fill(); });
    puffTex.userData.shared = true; return puffTex;
  }

  /* ---------- 町を まるごと 組み立てる ---------- */
  function build() {
    if (built) return; built = true;
    g3(); swayMats();
    state = { glows: [], smoke: [], flags: [], bld: [], models: {}, party: [], peopleSeen: {}, butter: [], tgt: null, arrow: null, hero: null, equipKey: '', camX: START.x, camZ: START.y, fr: 0 };
    SIGN.quads = []; signAtlas();
    scene = new T.Scene();
    scene.background = new T.Color('#cfe9b4');
    scene.fog = new T.Fog('#d8efc0', 40, 85);
    var L = GL.lights(scene, { dx: 1.4, dy: 2.6, dz: 2.2, dir: 1.15, hemi: 1.95 });
    camera = new T.PerspectiveCamera(FOV, 1, 0.5, 90);

    /* 地面 */
    var gm = new T.MeshLambertMaterial({ map: groundTex() }); gm.map.anisotropy = 8;
    var ground = new T.Mesh(GL.geo.plane, gm); ground.rotation.x = -PI / 2; ground.position.set(11.5, 0, 11.5); ground.scale.set(24, 24, 1); ground.userData.noInk = 1; ground.userData.ownMat = 1; scene.add(ground);
    var outer = new T.Mesh(GL.geo.plane, new T.MeshLambertMaterial({ color: '#b2dd92' })); outer.rotation.x = -PI / 2; outer.position.set(11.5, -0.02, 11.5); outer.scale.set(90, 90, 1); outer.userData.noInk = 1; outer.userData.ownMat = 1; scene.add(outer);

    /* 8×8 の かたまりごとに まとめる */
    var CH = {};
    function chunk(x, z, deco) {   // deco = 町の外の 飾り(画質を 下げたら 消える)
      var k = deco ? 'd' + (z < 0 ? 'n' : z > 23 ? 's' : x < 0 ? 'w' : 'e') : Math.floor((x + 2) / 9) + ',' + Math.floor((z + 2) / 9);
      if (!CH[k]) { var st = GR(scene), sw = GR(scene); if (deco) st.userData.fx = sw.userData.fx = 1; CH[k] = { st: st, sw: sw }; }
      return CH[k];
    }
    var y, x, ch, c;
    for (y = 0; y < 24; y++) for (x = 0; x < 24; x++) {
      ch = tile(x, y); c = chunk(x, y); var h = hash(x, y);
      if (ch === 'T') tree(c.st, c.sw, x + (h - 0.5) * 0.2, y + (hash(y, x) - 0.5) * 0.2, (y >= 22 ? 0.62 : 0.86) + h * (y >= 22 ? 0.15 : 0.3), h > 0.82 ? 'pine' : null);
      else if (ch === '*') flowerBed(c.sw, x, y);
      else if (ch === 'B') fence(c.st, x, y);
      else if (ch === 'b') bench(c.st, x, y, 0);
      else if (ch === '.' && h < 0.34) tuft(c.sw, x + (hash(x, 9) - 0.5) * 0.6, y + (hash(9, y) - 0.5) * 0.6);
      else if (ch === 's' && h < 0.75) { for (var k = 0; k < 3; k++) { var vx = x - 0.25 + k * 0.25, vz = y + (k % 2 ? 0.15 : -0.12); if ((k + x) % 3 === 2) { PT(c.sw, 'cone', '#ff9a3c', [vx, 0.05, vz], [0.045, 0.1, 0.045], [PI, 0, 0], { noInk: true }); for (var lf = -1; lf <= 1; lf++) PT(c.sw, 'cone', '#6fbf5a', [vx + lf * 0.03, 0.16, vz], [0.02, 0.14, 0.02], [0, 0, lf * 0.4], { noInk: true }); } else { PT(c.st, g3().ico, '#8fd477', [vx, 0.08, vz], [0.13, 0.09, 0.13]); PT(c.st, g3().ico, '#c4ee9e', [vx, 0.14, vz], [0.075, 0.05, 0.075], null, { noInk: true }); } } }
    }
    /* 町の外の 木(はしが さびしくないように) */
    for (var i = -3; i <= 26; i++) {
      [[i, -1.2], [i, 24.2], [-1.2, i], [24.2, i], [i + 0.5, -2.3], [i + 0.5, 25.3], [-2.3, i + 0.5], [25.3, i + 0.5]].forEach(function (q, qi) {
        if (qi >= 4 && (i & 1)) return;
        if (q[0] > 9.5 && q[0] < 13.5 && q[1] > 23.5) return;   // 出口の先は 道
        var hh = hash(Math.round(q[0] * 3), Math.round(q[1] * 3)); c = qi >= 4 ? chunk(q[0], q[1], true) : chunk(Math.max(0, Math.min(23, q[0])), Math.max(0, Math.min(23, q[1])));
        tree(c.st, c.sw, q[0] + (hh - 0.5) * 0.3, q[1] + (hash(7, Math.round(q[0] * 5 + q[1])) - 0.5) * 0.3, q[1] > 23 ? 0.6 + hh * 0.2 : 0.95 + hh * 0.4, hh > 0.78 ? 'pine' : null, qi >= 4 || q[1] > 23);
      });
    }
    /* 出口の先の 道(ゆるく くねる) */
    var road = new T.Mesh(GL.geo.plane, new T.MeshLambertMaterial({ color: '#ecd4a4' })); road.rotation.x = -PI / 2; road.position.set(11.5, -0.01, 30); road.scale.set(2.2, 14, 1); road.userData.noInk = 1; road.userData.ownMat = 1; scene.add(road);

    BLD.forEach(function (b) { var c2 = chunk(b.door[0], b.door[1]); building(c2.st, c2.sw, b); });
    var cc = chunk(11, 2); castle(cc.st, cc.sw);
    /* 王さま(バルコニーで 手を ふる) */
    if (window.COMPS3D) { var king = COMPS3D.createNpc('king'); king.root.position.set(11.5, 2.47, 3.05); king.root.scale.setScalar(0.62); king.root.children[0].rotation.x = LEAN; scene.add(king.root); state.king = king; }

    /* 噴水 */
    var fc = chunk(11, 12), FX = 11.5, FZ = 12.5, STN = '#ead8b6';
    PT(fc.st, 'cyl', STN, [FX, 0.16, FZ], [1.0, 0.32, 1.0]);
    PT(fc.st, 'tor', '#f4e6c8', [FX, 0.33, FZ], [0.95, 0.95, 0.5], [PI / 2, 0, 0]);
    PT(fc.st, 'cyl', STN, [FX, 0.55, FZ], [0.16, 0.9, 0.16]);
    PT(fc.st, 'cyl', '#f4e6c8', [FX, 0.92, FZ], [0.45, 0.1, 0.45]);
    PT(fc.st, 'hemi', STN, [FX, 0.92, FZ], [0.45, 0.18, 0.45], [PI, 0, 0]);
    PT(fc.st, 'cyl', STN, [FX, 1.1, FZ], [0.07, 0.3, 0.07]);
    PT(fc.st, 'sphL', '#bfe7ff', [FX, 1.3, FZ], 0.1, null, { shiny: true });
    var wm1 = waterMat('#8fd6f5', '#d4f1fd');
    waterPlane(scene, wm1, FX, FZ, 1.76, 1.76, 0.28, 1.2).geometry = new T.CircleGeometry(0.5, 28);
    var top = new T.Mesh(new T.CircleGeometry(0.4, 20), wm1); top.rotation.x = -PI / 2; top.position.set(FX, 0.975, FZ); top.userData.noInk = 1; top.userData.ownGeo = 1; scene.add(top);
    state.drops = makePoints(scene, 56, GL.softTex('dot'), false); state.dropT = [];
    for (i = 0; i < 56; i++) state.dropT.push({ a: (i % 14) / 14 * PI * 2 + hash(i, 1) * 0.3, t: hash(i, 2), top: i < 14 });

    /* 池(石の ふち・はすの葉・花)と 小川と 木の橋 */
    var pond = chunk(4, 20), wm2 = waterMat('#86c8e8', '#c6ebfa');
    waterPlane(scene, wm2, 4, 20.5, 3.2, 2.2, 0.015, 2);
    for (i = 0; i < 22; i++) { var a = i / 22 * PI * 2, rx = 1.75, rz = 1.2; PT(pond.st, g3().ico0, i % 3 ? '#d8cfc0' : '#c8bfae', [4 + Math.cos(a) * rx, 0.05, 20.5 + Math.sin(a) * rz], [0.16 + hash(i, 4) * 0.08, 0.1, 0.14], [0, a, 0]); }
    [[3.3, 20.2], [4.6, 20.9], [4.9, 20.1]].forEach(function (q, k) { PT(pond.st, 'cyl', '#7cc868', [q[0], 0.035, q[1]], [0.2, 0.015, 0.2]); if (k === 1) { PT(pond.st, g3().flower, '#ffb0d8', [q[0], 0.09, q[1]], [0.08, 0.06, 0.08]); PT(pond.st, g3().flower, '#ffd84d', [q[0], 0.13, q[1]], 0.03); } });
    var wm3 = waterMat('#8fd6f5', '#d4f1fd');
    waterPlane(scene, wm3, 19.5, 22.15, 10, 0.95, 0.01, 4);
    var bc = chunk(18, 22);
    for (x = 14.62; x < 21.5; x += 0.21) boxAt(bc.st, hash(Math.round(x * 10), 3) < 0.5 ? '#e0b07a' : '#d6a26c', x, 0.1, 22, 0.18, 0.06, 0.92, 0.02);
    [[14.55, 21.55], [14.55, 22.45], [21.45, 21.55], [21.45, 22.45]].forEach(function (q) { PT(bc.st, 'cylL', '#a8703e', [q[0], 0.18, q[1]], [0.05, 0.36, 0.05]); });
    /* かかし(畑) */
    var sc = chunk(1, 21); PT(sc.st, 'cylL', '#a8703e', [1, 0.4, 21], [0.03, 0.8, 0.03]); PT(sc.st, 'cylL', '#a8703e', [1, 0.55, 21], [0.025, 0.6, 0.025], [0, 0, PI / 2]);
    PT(sc.st, 'box', '#8fb8e8', [1, 0.48, 21], [0.26, 0.24, 0.12]); PT(sc.st, 'sph', '#f4e2b8', [1, 0.75, 21], 0.13); PT(sc.st, 'cyl', '#f1d27a', [1, 0.86, 21], [0.24, 0.02, 0.24]); PT(sc.st, 'hemi', '#f1d27a', [1, 0.86, 21], [0.13, 0.1, 0.13]);

    /* 南の出口(石の アーチ と ゆらゆら 矢じるし) */
    var xc2 = chunk(11, 23);
    [10.55, 12.45].forEach(function (px) { boxAt(xc2.st, '#e6d6b8', px, 0.7, 23.2, 0.34, 1.4, 0.34, 0.05); boxAt(xc2.st, '#d4c2a0', px, 1.44, 23.2, 0.44, 0.1, 0.44, 0.03); PT(xc2.st, 'sphL', '#ffd84d', [px, 1.58, 23.2], 0.1, null, { shiny: true }); });
    PT(xc2.st, g3().arc, '#e6d6b8', [11.5, 1.35, 23.2], [0.95, 0.5, 1.2]);
    var ar = state.arrow = J(scene, 11.5, 1.5, 23.4);
    PT(ar, 'box', '#ffd84d', [0, 0.22, 0], [0.22, 0.34, 0.1]); PT(ar, g3().pyr, '#ffd84d', [0, -0.08, 0], [0.32, 0.3, 0.1], [PI, PI / 4, 0]);
    GL.ink(ar);

    buildSigns(scene);
    if (GL.Q.lvl >= 2) for (var dk in CH) if (CH[dk].st.userData.fx) CH[dk].st.visible = CH[dk].sw.visible = false;
    /* まとめる(ゆれる物は ゆれる材質に かえる) */
    for (var kk in CH) {
      GL.bake(CH[kk].st);
      GL.bake(CH[kk].sw);
      CH[kk].sw.children.forEach(function (m) { if (m.userData.baked) m.material = SWAY; else if (m.userData.isInk) m.material = SWAY_INK; });
    }
    /* けむり・キラキラ */
    state.smokeP = makePoints(scene, state.smoke.length * 7, puff(), false);
    state.twk = makePoints(scene, 24, GL.softTex('glow'), true); state.twk.userData.fx = 1;
    state.twkT = []; for (i = 0; i < 24; i++) state.twkT.push({ x: 1 + hash(i, 7) * 22, z: 1 + hash(7, i) * 22, t: hash(i, 9) * 4 });
    /* ちょうちょ */
    ['#ff9fd0', '#ffe36a', '#ffffff', '#9fd8ff', '#ffb35c'].forEach(function (col, k) {
      var j = J(scene, 0, 0, 0), wl = J(j, 0, 0, 0), wr = J(j, 0, 0, 0);
      PT(wl, GL.geo.circ, col, [-0.07, 0, 0], [0.08, 0.06, 1], [-PI / 2, 0, 0.3], { ds: true, noInk: true });
      PT(wr, GL.geo.circ, col, [0.07, 0, 0], [0.08, 0.06, 1], [-PI / 2, 0, -0.3], { ds: true, noInk: true });
      PT(j, 'cap', '#5a3d2b', [0, 0, 0], [0.025, 0.05, 0.025], [PI / 2, 0, 0], { noInk: true });
      var an = [[5, 6], [19, 6], [8.5, 10], [15, 10], [4, 21]][k];
      state.butter.push({ j: j, wl: wl, wr: wr, ax: an[0], az: an[1], ph: k * 1.7 });
    });
    /* 目標の 輪 */
    var tg = state.tgt = J(scene, 0, 0.03, 0); PT(tg, 'torT', '#ffb35c', [0, 0, 0], 0.36, [PI / 2, 0, 0], { basic: true }); tg.visible = false;
    /* へっぽこ */
    if (window.HERO3D) { state.hero = HERO3D.create({ equip: (window.P && P.equip) || {} }); state.hero.root.scale.setScalar(HERO_S); scene.add(state.hero.root); }
    GL.view('town', { scenes: ON, scene: scene, camera: camera, fov: FOV, update: function () { sync(); } });
  }

  /* ---------- 人・仲間の 3D を そろえる ---------- */
  function model(key, make) { var m = state.models[key]; if (m) return m; m = state.models[key] = make(); scene.add(m.root); if (m.root.children[0]) m.root.children[0].rotation.x = LEAN; return m; }
  function heroVis() {
    var h = TOWN.hero, k = h.moving ? h.t : 1;
    function push(x, y) { return tile(x, y) === 'D' || tile(x, y) === 'G' ? 1 : 0; }
    var pf = push(h.fx, h.fy), pt = push(h.x, h.y), pu = h.moving ? pf + (pt - pf) * k : pt;
    return { x: h.px, z: h.py + pu * 0.5 };
  }
  var DIRA = { down: 0, up: PI, right: PI / 2, left: -PI / 2 };
  function sync() {
    var fr = typeof last !== 'undefined' && last ? last : performance.now();   // engine.js の その回の 時刻(同じ回に 2度 動かさない)
    if (!built || !window.TOWN || !window.P) return;
    if (fr === lastSync) return;
    var dt = lastSync < 0 ? 0.016 : Math.max(0, Math.min(0.1, (fr - lastSync) / 1000)); lastSync = fr; clock += dt;
    uSway.value = clock;
    var H = TOWN.hero;
    /* へっぽこ */
    var hv = heroVis(), hm = state.hero;
    if (hm) {
      var ek = P.equip ? Object.keys(P.equip).map(function (k) { return P.equip[k] || ''; }).join(',') : '';
      if (ek !== state.equipKey) { state.equipKey = ek; hm.setEquip(P.equip); }
      hm.root.position.set(hv.x, 0, hv.z);
      if (!state.heroPose) state.heroPose = hm.root.children.filter(function (c) { return c.userData.dyn; })[0] || hm.root;
      var pg = state.heroPose, ya = DIRA[H.dir] || 0, cur = pg.rotation.y, dy = ya - cur; while (dy > PI) dy -= PI * 2; while (dy < -PI) dy += PI * 2;
      pg.rotation.y = cur + dy * Math.min(1, dt * 12); pg.rotation.x = LEAN * 1.55;   // へっぽこは かぶとで 顔が かくれやすいので 少し多めに   // 向き → そのあと 世界の横の軸で 傾ける
      hm.walk(H.moving || (H.path && H.path.length) ? 1 : 0);
      if (H.step !== state.lastStep) { state.lastStep = H.step; if (H.step > 6 && Math.random() < 0.045) hm.stumble(); }
      hm.update(dt);
    }
    /* カメラ(へっぽこを 追う・町の はしで 止まる) */
    var tx = Math.max(4.2, Math.min(18.8, hv.x)), tz = Math.max(4.5, Math.min(19.8, hv.z));
    var kk = Math.min(1, dt * 6); state.camX += (tx - state.camX) * kk; state.camZ += (tz - state.camZ) * kk;
    var lookZ = state.camZ + 0.55;
    camera.position.set(state.camX, Math.sin(PITCH) * CAM_D, lookZ + Math.cos(PITCH) * CAM_D);
    camera.lookAt(state.camX, 0, lookZ);
    /* 町の人・仲間候補 */
    var seen = {}, made = 0, people = TOWN.people();
    people.forEach(function (p) {
      var key = (p.kind === 'comp' ? 'c:' : 'n:') + p.id, m = state.models[key];
      var px = p.t > 0 ? p.fx + (p.x - p.fx) * (1 - p.t) : p.x, pz = p.t > 0 ? p.fy + (p.y - p.fy) * (1 - p.t) : p.y;
      var near = Math.abs(px - state.camX) < 9 && Math.abs(pz - state.camZ) < 11;
      if (!m) { if (!near || made >= 2 || !window.COMPS3D) return; made++; m = model(key, function () { var o = p.kind === 'comp' ? COMPS3D.create(p.id, { badge: 'stand' }) : COMPS3D.createNpc(p.id); o.root.scale.setScalar(p.kind === 'comp' ? COMP_S : NPC_S); return o; }); }
      seen[key] = 1; m.root.visible = near;
      if (p.kind === 'comp') m.setBadge('stand');
      m.root.position.set(px, 0, pz);
      var dist = Math.abs(p.x - H.x) + Math.abs(p.y - H.y);
      if (p.t > 0) m.turn(Math.atan2(p.x - p.fx, p.y - p.fy));
      else if (dist <= 2) m.turn(Math.atan2(hv.x - px, hv.z - pz));
      else m.turn(0);
      m.walk(p.t > 0 ? 1 : 0);
      if (near) m.update(dt);
      p._scr = m;
    });
    /* 仲間(へっぽこの うしろに 連なる) */
    var tr = TOWN.trail ? TOWN.trail() : [], pc = typeof partyComps === 'function' ? partyComps() : [], k2 = H.moving ? H.t : 1;
    pc.forEach(function (c, i) {
      var key = 'c:' + c.id, m = state.models[key];
      if (!m) { if (!window.COMPS3D) return; m = model(key, function () { var o = COMPS3D.create(c.id, { badge: false }); o.root.scale.setScalar(COMP_S); return o; }); }
      seen[key] = 1; m.setBadge(false); m.root.visible = true;
      var a = tr[i + 1] || tr[tr.length - 1] || { x: H.x, y: H.y }, b = tr[i] || a;
      var x = H.moving ? a.x + (b.x - a.x) * k2 : b.x, z = H.moving ? a.y + (b.y - a.y) * k2 : b.y;
      if (!m._fp) m._fp = { x: x, z: z };
      var ddx = x - m._fp.x, ddz = z - m._fp.z;
      if (ddx * ddx + ddz * ddz > 1e-5) m.turn(Math.atan2(ddx, ddz));
      m.walk(Math.min(1, Math.sqrt(ddx * ddx + ddz * ddz) / Math.max(dt, 1e-3) / 3));
      m._fp.x = x; m._fp.z = z;
      m.root.position.set(x, 0, z);
      m.update(dt);
    });
    for (var key in state.models) if (!seen[key]) state.models[key].root.visible = false;
    if (state.king) state.king.update(dt), state.king.root.rotation.z = 0;
    /* 目標の輪・矢じるし・旗・水・けむり・ちょうちょ */
    var tgt = TOWN.target ? TOWN.target() : null;
    state.tgt.visible = !!tgt; if (tgt) { state.tgt.position.set(tgt.x, 0.03, tgt.y); var pk = 1 + 0.12 * Math.sin(clock * 6); state.tgt.scale.set(pk, pk, pk); }
    state.arrow.position.y = 1.55 + Math.sin(clock * 4) * 0.12; state.arrow.rotation.y = clock * 1.5;
    state.flags.forEach(function (f, i) { f.rotation.y = Math.sin(clock * 2.3 + i) * 0.35; f.children[0] && (f.children[0].scale.y = 0.26 * (1 + 0.08 * Math.sin(clock * 5 + i))); });
    WATER.forEach(function (t, i) { t.offset.x = clock * (0.02 + i * 0.006); t.offset.y = Math.sin(clock * 0.5 + i) * 0.03; });
    state.glows.forEach(function (g, i) { g.material.opacity = 0.38 + 0.08 * Math.sin(clock * 3 + i * 1.7); });
    points(dt);
    state.butter.forEach(function (b) {
      var t = clock * 0.55 + b.ph, r = 1.4 + Math.sin(t * 0.7) * 0.5;
      var x = b.ax + Math.sin(t) * r, z = b.az + Math.sin(t * 2) * r * 0.5, y = 0.55 + Math.sin(t * 3.1) * 0.18;
      b.j.position.set(x, y, z); b.j.rotation.y = Math.atan2(Math.cos(t) * r, Math.cos(t * 2) * r) ;
      var f = Math.sin(clock * 22 + b.ph) * 0.9; b.wl.rotation.z = f; b.wr.rotation.z = -f;
    });
  }
  function points(dt) {
    var drops = state.drops, pa = drops.geometry.attributes, i;
    state.dropT.forEach(function (d, k) {
      d.t += dt * (d.top ? 0.9 : 0.7); if (d.t > 1) d.t -= 1;
      var t = d.t, r, y;
      if (d.top) { r = 0.08 + t * 0.34; y = 1.38 + Math.sin(t * PI) * 0.28 - t * 0.38; }
      else { r = 0.42 + t * 0.44; y = 0.95 + Math.sin(t * PI) * 0.22 - t * 0.62; }
      pa.position.setXYZ(k, 11.5 + Math.cos(d.a) * r, y, 12.5 + Math.sin(d.a) * r);
      pa.size.setX(k, 0.09 * (1 - t * 0.4)); pa.col.setXYZW(k, 0.8, 0.93, 1, 0.9 * (1 - t * 0.5));
    });
    pa.position.needsUpdate = pa.size.needsUpdate = pa.col.needsUpdate = true;
    var sp = state.smokeP.geometry.attributes, n = 0;
    state.smoke.forEach(function (s, si) {
      for (var k = 0; k < 7; k++) {
        var t = ((clock * 0.28 + k / 7 + si * 0.31) % 1);
        sp.position.setXYZ(n, s[0] + Math.sin(t * 5 + si) * 0.12 + t * 0.35, s[1] + t * 1.5, s[2] - t * 0.2);
        sp.size.setX(n, 0.2 + t * 0.45); sp.col.setXYZW(n, 1, 0.98, 0.95, 0.75 * Math.sin(Math.min(1, t * 4) * PI / 2) * (1 - t)); n++;
      }
    });
    sp.position.needsUpdate = sp.size.needsUpdate = sp.col.needsUpdate = true;
    var tw = state.twk.geometry.attributes;
    state.twkT.forEach(function (w, k) {
      w.t += dt; var t = (w.t % 4) / 4, a = Math.max(0, Math.sin(t * PI * 2)) * (t < 0.5 ? 1 : 0);
      tw.position.setXYZ(k, w.x + Math.sin(w.t * 0.3) * 0.3, 0.4 + t * 0.9, w.z);
      tw.size.setX(k, 0.16); tw.col.setXYZW(k, 1, 0.95, 0.7, a * 0.7);
    });
    tw.position.needsUpdate = tw.size.needsUpdate = tw.col.needsUpdate = true;
    /* 点の大きさ = 画面の高さ(画素)に合わせる */
    var R = GL.renderer, h = R ? R.getDrawingBufferSize(new T.Vector2()).y : 800, s = h / (2 * Math.tan(camera.fov * PI / 360));
    [drops, state.smokeP, state.twk].forEach(function (p) { p.material.uniforms.uScale.value = s; });
  }

  /* ---------- 3D の上に 2D で描く(字・札は 最小限) ---------- */
  var _v = null;
  function scr(x, y, z) { if (!_v) _v = new T.Vector3(); _v.set(x, y, z); return GL.toScreen(_v); }
  function label(s, x, y, fill) {
    ctx.font = '900 17px ' + TEXT_FONT; var tw = ctx.measureText(s).width + 16;
    x = clamp(x, tw / 2 + 4, W - tw / 2 - 4);
    rrect(x - tw / 2, y - 13, tw, 26, 10, fill || 'rgba(255,246,230,.96)', INK, 2); txt(s, x, y + 1, 17, INK, 'center', 900, null);
    return { x: x, w: tw };
  }
  function bubble(x, y, k) {
    ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-5, 8); ctx.lineTo(-9, 15); ctx.lineTo(1, 10); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 11, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-5, 7); ctx.lineTo(1, 9); ctx.lineTo(-2, 4); ctx.fill();
    ctx.fillStyle = INK; for (var i = -1; i <= 1; i++) { ctx.beginPath(); ctx.arc(i * 4.5, 0.5, 1.7, 0, 7); ctx.fill(); }
    ctx.restore();
  }
  function drawOver() {
    sync();
    var H = TOWN.hero, hv = heroVis();
    ctx.save(); ctx.beginPath(); ctx.rect(0, VIEW_Y, W, VIEW_H); ctx.clip();
    /* 南の出口の札 */
    var e = scr(11.5, 2.25, 23.4);
    label(Math.abs(11.5 - H.x) <= 3 && H.y >= 20 ? '▼ 大魔王の ところへ' : '▼ 南の出口', e.x, e.y, 'rgba(255,216,77,.97)');
    /* 人の上の 小さな印: 仲間候補は 近く(3マス)で 💬・まだ話していない 町の人は 小さな「…」 */
    var near = [];
    TOWN.people().forEach(function (p) {
      var m = p._scr; if (!m || !m.root.visible) return;
      var d = Math.abs(p.x - H.x) + Math.abs(p.y - H.y), pos = m.root.position;
      var top = scr(pos.x, (m.h + m.lift) * m.root.scale.x + 0.12, pos.z);
      if (top.y < VIEW_Y - 20 || top.y > VIEW_Y + VIEW_H + 20) return;
      if (d <= 2) near.push({ p: p, x: top.x, y: top.y, d: d });
      var bob = Math.sin(G.t * 3 + p.off * 4) * 2;
      if (p.kind === 'comp') { if (d <= 3) bubble(top.x + 12, top.y - 12 + bob, 0.9 + 0.05 * Math.sin(G.t * 4)); }
      else if (!P.talked[p.id] && d <= 3) bubble(top.x + 8, top.y - 8 + bob, 0.58);
    });
    /* いちばん近い人の 名前(仲間候補は ランクの ★ を小さく) */
    near.sort(function (a, b) { return a.d - b.d; });
    if (near.length) {
      var o = near[0], nm = o.p.kind === 'comp' ? o.p.ref.name : o.p.ref.name, hs = scr(hv.x, 1.0, hv.z);
      var ly = o.y - 26; if (Math.abs(hs.x - o.x) < 60 && ly > hs.y - 40 && ly < hs.y + 10) ly = o.y + 64;
      if (ly < VIEW_Y + 16) ly = o.y + 64;
      var lb = label(nm, o.x, ly, o.p.kind === 'comp' ? 'rgba(255,227,241,.97)' : null);
      if (o.p.kind === 'comp' && window.COMPS3D) {
        var rk = COMPS3D.rankOf(o.p.id), col = COMPS3D.RANK_COLOR[rk], rx = lb.x + lb.w / 2 - 2;
        ctx.fillStyle = col; ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(rx, ly - 11, 10, 0, 7); ctx.fill(); ctx.stroke();
        txt(rk, rx, ly - 10.5, 13, INK, 'center', 900, null);
      }
    }
    if (H.qt > 0) ATL.draw(H.q, scr(hv.x, 1.05, hv.z).x + 16, scr(hv.x, 1.05, hv.z).y - 10, 20);
    ctx.restore();
  }

  /* ---------- タップした 画面の点 → 町の絵の座標(px) ---------- */
  var _ray = null;
  function tapWorld(sx, sy) {
    sync();
    var best = null, bd = 30 * 30, H = TOWN.hero;
    /* 人を ねらった?(体の まん中の 近く) */
    TOWN.people().forEach(function (p) {
      var m = p._scr; if (!m || !m.root.visible) return;
      var pos = m.root.position, c = scr(pos.x, m.h * 0.45 * m.root.scale.x, pos.z), dx = c.x - sx, dy = c.y - sy, d = dx * dx + dy * dy * 0.7;
      if (d < bd) { bd = d; best = { x: p.x * TILE + TILE / 2, y: p.y * TILE + TILE / 2 }; }
    });
    if (best) return best;
    var g = GL.toWorld(sx, sy, GL.get('town'), 0); if (!g) return null;
    /* 建物を さわった → 扉へ(扉そのものなら 入る。かべなら 扉の前まで 歩く) */
    if (!_ray) _ray = new T.Raycaster();
    var hit = null, hd = 1e9, cam = camera, dir = new T.Vector3(g.x - cam.position.x, g.y - cam.position.y, g.z - cam.position.z).normalize();
    _ray.set(cam.position, dir);
    state.bld.forEach(function (b) {
      var box = new T.Box3(new T.Vector3(b.x0, 0, b.z0), new T.Vector3(b.x1, b.h, b.z1)), pt = _ray.ray.intersectBox(box, new T.Vector3());
      if (pt) { var d = pt.distanceTo(cam.position); if (d < hd) { hd = d; hit = { b: b, p: pt }; } }
    });
    if (hit) {
      var dr = hit.b.b.door;   // 建物は どこを さわっても その扉へ(入る)
      return { x: dr[0] * TILE + TILE / 2, y: dr[1] * TILE + TILE / 2 };
    }
    return { x: (g.x + 0.5) * TILE, y: (g.z + 0.5) * TILE };
  }

  TOWN3D = {
    on: function () { return built && GL.ok && GL.on() && GL.get('town') && ON.indexOf(G.scene) >= 0; },
    drawOver: drawOver, tapWorld: tapWorld, sync: sync,
    info: function () { return { calls: GL.info.calls, tris: GL.info.tris, fps: GL.info.fps, q: GL.Q.lvl, models: Object.keys(state ? state.models : {}).length }; },
    scene: function () { return scene; }
  };
  /* 場面が 町に なったら 組み立てる(タイトルでは 作らない = 起動が 重くならない) */
  function tryBuild() { if (!built && typeof G !== 'undefined' && ON.indexOf(G.scene) >= 0 && window.TOWN && window.P && typeof START !== 'undefined') { try { build(); } catch (e) { console.error('[町3D] 組み立てに失敗 → 2D のまま', e); built = false; GL.drop('town'); TOWN3D = null; } } }
  (function watch() { tryBuild(); if (!built && TOWN3D) setTimeout(watch, 120); })();

  /* たしかめ用: #noinstall&gltest=town → 町を まるごと 見下ろす */
  var HS = location.hash || '';
  if (/[#&]gltest=town/.test(HS)) {
    var begin = function () {
      if (!window.P) { P = newPlayer(); }
      go('town', { fresh: true }); HUD.hide();
      setTimeout(function () {
        tryBuild();
        var v = GL.get('town'), cam2 = new T.PerspectiveCamera(32, 1, 1, 200);
        cam2.position.set(11.5, 34, 36); cam2.lookAt(11.5, 0, 12.5);
        GL.view('town', { scenes: ON, scene: scene, camera: cam2, fov: 32, update: function () { sync(); } });
      }, 300);
    };
    if (document.readyState === 'complete') setTimeout(begin, 50); else addEventListener('load', function () { setTimeout(begin, 80); });
  }
});
