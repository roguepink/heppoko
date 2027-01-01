'use strict';
/* =====================================================================
   仲間34組と 町の人の 3D(comps3d.js)— 2027-01 係C
   - three が読めたときだけ動く(GL.def)。読めなければ COMPS3D は null のまま = 2D の絵。
   - 人は「共通の体(へっぽこより 粗めで 軽い)」+ 髪・服・持ち物で 見分ける。
     動物・ロボット掃除機・雪だるま・スライム・カラス・ハチ・バス・ドラゴン・小人 などは 専用の形。
   - 見た目は やわらかい おもちゃ(ふちの線・つや少し)。動かない形は GL.bake で 1つにまとめて 軽くする。
   使い方(決戦・写真の係も 使える):
     var m = COMPS3D.create('warrior', { badge: 'stand' | 'ring' | false });  scene.add(m.root);  毎フレーム m.update(dt)
       m.walk(0〜1)(歩く量)/ m.turn(向き ラジアン。0 = +Z = 手前)/ m.setBadge('stand'|'ring'|false)/ m.cheer()(ぴょん)/ m.dispose()
       m.h = だいたいの高さ(頭の上)/ m.r = 足もとの半径 / m.rank = 'S'〜'D'
     COMPS3D.createNpc('police') … 町の人・ペット・王さま(data.js の NPCS の id)
     COMPS3D.ids() / COMPS3D.npcIds() / COMPS3D.RANK_COLOR
   大きさ: 足の裏が y=0、人は 頭の上まで 約 1.0(へっぽこ そのままの大きさ 1.5 より 小さめ)。前は +Z。右手は -X 側。
   ランクの印: 足もとの 丸い台(または 輪)の色と ★(S=5 … D=1)。S は 金色で ふんわり光る。
   ===================================================================== */
var COMPS3D = null;
GL.def(function (THREE) {
  var T = THREE, PI = Math.PI, P = GL.part, GR = GL.grp, J = GL.joint;
  var RANK_COLOR = { S: '#ffc93c', A: '#ff8a65', B: '#64b5f6', C: '#81c784', D: '#bcaaa4' };
  var STAR_N = { S: 5, A: 4, B: 3, C: 2, D: 1 };
  var SK = ['#ffd9b3', '#f7c9a0', '#ebb78f', '#d9a27a'];
  var EYE = '#3a2418', CHEEK = '#ffa9a2', MOUTH = '#a8503c', WHITE = '#ffffff', GOLD = '#ffd84d', INK = GL.COL.ink;
  var BROWN = '#8a5a2b', WOOD = '#c08a58', GREY = '#a9b2bd', DARK = '#4a4252';

  /* ---------- この係だけの 使い回す形 ---------- */
  var G2 = null;
  function g2() {
    if (G2) return G2;
    G2 = {
      bell: new T.CylinderGeometry(0.72, 1, 1, 14),
      skirt: new T.CylinderGeometry(0.42, 1, 1, 16),
      back: new T.SphereGeometry(1, 12, 8, PI, PI),          // うしろ半分の玉(髪)
      ico: new T.IcosahedronGeometry(1, 1),                    // ふわふわ(軽い玉)
      wing: new T.CircleGeometry(1, 12),
      arc: new T.TorusGeometry(1, 0.3, 5, 10, PI),
      cap: new T.CapsuleGeometry(0.5, 1, 3, 9),               // 手足(軽い)
      hemi: new T.SphereGeometry(1, 14, 6, 0, PI * 2, 0, PI / 2),
      head: new T.SphereGeometry(1, 16, 11),
      dot: new T.SphereGeometry(1, 7, 5),                      // 目・手など 小さな玉(いちばん軽い)
      star: (function () {
        var s = new T.Shape(), i, r;
        for (i = 0; i < 10; i++) { r = i % 2 ? 0.45 : 1; var a = PI / 2 + i * PI / 5; if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
        var g = new T.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false }); g.translate(0, 0, -0.15); return g;
      })(),
      tri: (function () {   // 三角の板(ゆうれいの てんかん・旗)
        var g = new T.CylinderGeometry(1, 1, 1, 3, 1, false, PI / 2); return g;
      })()
    };
    for (var k in G2) G2[k].userData.shared = true;
    return G2;
  }

  /* ---------- 小さな道具 ---------- */
  function sph(g, c, p, s, r, o) { var mx = typeof s === 'number' ? s : Math.max(s[0], s[1], s[2]); return P(g, mx < 0.075 ? g2().dot : mx < 0.13 ? 'sphL' : mx < 0.2 ? g2().head : 'sph', c, p, s, r, o); }
  function ball(g, c, p, s, o) { var mx = typeof s === 'number' ? s : Math.max(s[0], s[1], s[2]); return P(g, mx < 0.075 ? g2().dot : 'sphL', c, p, s, null, o); }
  function nI(o) { o = o || {}; o.noInk = true; return o; }   // ふちの線なし(顔の小さな点など)

  /* 顔: hd = 頭の中心のグループ、r = 頭の半径。o.eyes: 'round'(ふつう) 'sleepy'(ねむい・半目) 'line'(ほそい) 'happy'(にっこり) 'tired'(つかれ) 'big'(まん丸)
     o.mouth: 'smile' 'o' 'flat' 'none' / o.cheek: false で ほっぺ なし / o.face: 顔の向きの y 回転 */
  function face(hd, r, o) {
    o = o || {};
    var ex = r * (o.ex || 0.35), ey = -r * (o.ey == null ? 0.05 : o.ey), es = r * (o.es || 1), kind = o.eyes || 'round';
    [-1, 1].forEach(function (sd) {
      var x = sd * ex, z = Math.sqrt(Math.max(0.001, r * r - x * x - ey * ey));
      if (kind === 'line' || kind === 'happy') {   // ∪(ほそい・とじた目)/ ∩(にっこり)
        var w = P(hd, g2().arc, EYE, [x, ey, z * 0.975], [es * 0.1, es * 0.1, es * 0.06], null, nI()); aim(w, x, ey, z); if (kind === 'line') w.rotateZ(PI);
        return;
      }
      var sy = kind === 'sleepy' || kind === 'tired' ? 0.085 : kind === 'big' ? 0.19 : 0.155, sx = kind === 'big' ? 0.14 : 0.12;
      var e = sph(hd, EYE, [x, ey - (kind === 'sleepy' ? es * 0.02 : 0), z * 0.955], [es * sx, es * sy, es * 0.07], null, nI()); e.position.z = z * 0.975; aim(e, x, ey, z);
      if (kind !== 'sleepy' && !o.lo) ball(hd, WHITE, [x - sd * es * 0.03, ey + es * 0.05, z * 0.99 + es * 0.02], es * 0.04, nI());
      if (kind === 'tired') { var lid = P(hd, g2().cap, o.skin || SK[0], [x, ey + es * 0.075, z * 0.99], [es * 0.17, es * 0.05, es * 0.06], null, nI()); aim(lid, x, ey, z); lid.rotateZ(PI / 2); }
    });
    if (o.lo) return;
    if (o.cheek !== false) [-1, 1].forEach(function (sd) {
      var x = sd * r * 0.58, y = -r * 0.24, z = Math.sqrt(Math.max(0.001, r * r - x * x - y * y));
      var c = sph(hd, o.cheekC || CHEEK, [x, y, z * 0.965], [r * 0.15, r * 0.09, r * 0.05], null, nI()); aim(c, x, y, z);
    });
    var my = -r * 0.33, mz = Math.sqrt(r * r - my * my) * 0.985;
    if (o.mouth === 'o') sph(hd, MOUTH, [0, my, mz], [r * 0.07, r * 0.09, r * 0.04], null, nI());
    else if (o.mouth === 'flat') P(hd, g2().cap, MOUTH, [0, my, mz], [r * 0.03, r * 0.05, r * 0.03], [0, 0, PI / 2], nI());
    else if (o.mouth !== 'none') { var m = P(hd, g2().arc, MOUTH, [0, my + r * 0.04, mz * 0.99], [r * 0.08, r * 0.07, r * 0.05], null, nI()); aim(m, 0, my, mz); m.rotateZ(PI); }
  }
  /* 形の +Z を (x,y,z) の向きへ(上は +Y のまま) */
  var _m4 = new T.Matrix4(), _o = new T.Vector3(), _up = new T.Vector3(0, 1, 0), _d = new T.Vector3();
  function aim(mesh, x, y, z) { _d.set(x, y, z).normalize(); _m4.lookAt(_d, _o, _up); mesh.quaternion.setFromRotationMatrix(_m4); }

  var LO = false;
  /* 髪: 頭の中心 hd・半径 0.25 を前提に */
  function hair(hd, st, c) {
    var HR = 0.268;
    function cap(tilt) { return P(hd, g2().hemi, c, [0, 0, 0], [HR, HR, HR], [-(tilt == null ? 0.5 : tilt), 0, 0]); }
    function backH(sy, y) { return P(hd, g2().back, c, [0, y || 0, 0], [HR, sy || HR, HR]); }
    if (st === 'bald') return;
    if (st === 'side') { backH(0.17, -0.02); [-1, 1].forEach(function (sd) { sph(hd, c, [sd * 0.235, -0.01, -0.03], [0.06, 0.08, 0.09]); }); return; }
    if (st === 'wild') { backH(0.2, 0); [[0.25, 0.06, -0.04, 0.11], [-0.25, 0.06, -0.04, 0.11], [0.2, 0.17, -0.12, 0.1], [-0.2, 0.17, -0.12, 0.1], [0, 0.12, -0.24, 0.12], [0.27, -0.07, -0.08, 0.08], [-0.27, -0.07, -0.08, 0.08]].forEach(function (q) { P(hd, g2().ico, c, [q[0], q[1], q[2]], q[3]); }); return; }
    cap(st === 'pomp' ? 0.35 : 0.5);
    if (!LO) sph(hd, c, [0, 0.15, 0.15], [0.17, 0.07, 0.08], [0.55, 0, 0]);   // 前がみ
    if (st === 'long' || st === 'twin' || st === 'bob' || st === 'hime') backH(st === 'long' || st === 'hime' ? 0.37 : 0.3, st === 'long' || st === 'hime' ? -0.08 : -0.04);
    if (st === 'long') P(hd, 'box', c, [0, -0.2, -0.13], [0.42, 0.3, 0.13]);
    if (st === 'hime') [-1, 1].forEach(function (sd) { P(hd, 'box', c, [sd * 0.2, -0.13, 0.05], [0.07, 0.2, 0.1]); });
    if (st === 'twin') [-1, 1].forEach(function (sd) { P(hd, g2().cap, c, [sd * 0.29, -0.13, -0.05], [0.13, 0.13, 0.13], [0, 0, sd * 0.25]); ball(hd, '#ff6fae', [sd * 0.26, 0.02, -0.06], 0.045); });
    if (st === 'bun') sph(hd, c, [0, 0.16, -0.2], 0.1);
    if (st === 'bunTop') sph(hd, c, [0, 0.27, -0.05], 0.11);
    if (st === 'pony') P(hd, g2().cap, c, [0, -0.06, -0.28], [0.1, 0.13, 0.1], [0.5, 0, 0]);
    if (st === 'curly') [[0, 0.24, -0.02], [0.14, 0.2, 0.02], [-0.14, 0.2, 0.02], [0.2, 0.08, -0.1], [-0.2, 0.08, -0.1], [0, 0.1, -0.21], [0.2, -0.06, -0.08], [-0.2, -0.06, -0.08]].forEach(function (q) { P(hd, g2().ico, c, q, 0.115); });
    if (st === 'spiky') for (var k = 0; k < 6; k++) { var b = -1.2 + k * 0.48; P(hd, 'cone', c, [Math.sin(b) * 0.15, 0.2, -0.05 - Math.cos(b) * 0.05], [0.07, 0.18, 0.07], [-0.3, 0, -b * 0.7]); }
    if (st === 'pomp') { P(hd, g2().cap, c, [0, 0.25, 0.1], [0.19, 0.2, 0.19], [1.2, 0, 0]); }
    if (st === 'short2') backH(0.22, 0);
  }

  /* ---------- 共通の 人の体 ----------
     o: skin hair st(髪の形) top bot shoe dress(スカートの色) coat(長い上着の色) apron belt sleeve fat(0〜1) kid old s(大きさ)
        eyes mouth beard mus(ひげ) glasses(めがねの色) */
  function human(par, o) {
    var g = GR(par); if (o.s) g.scale.setScalar(o.s);
    var skin = o.skin || SK[0], fat = o.fat || 0, top = o.top || '#4f8ee6', bot = o.bot || '#f3ead8', shoe = o.shoe || BROWN;
    var bw = 0.2 + fat * 0.07;
    if (!o.noLegs) [-1, 1].forEach(function (sd) {
      P(g, g2().cap, bot, [sd * 0.07, 0.13, 0], [0.12, 0.1, 0.12]);
      if (!o.lo) sph(g, shoe, [sd * 0.072, 0.035, 0.025], [0.075, 0.045, 0.1]);
    });
    if (o.dress) P(g, g2().skirt, o.dress, [0, 0.25, 0], [0.26 + fat * 0.05, 0.3, 0.23 + fat * 0.05]);
    if (o.coat) P(g, g2().bell, o.coat, [0, 0.31, 0], [bw + 0.03, 0.42, (bw + 0.03) * 0.86]);
    if (fat > 0.5) sph(g, top, [0, 0.37, 0], [bw + 0.04, 0.21, bw * 0.95]);
    else P(g, g2().bell, top, [0, 0.37, 0], [bw, 0.3, bw * 0.85]);
    if (o.apron) P(g, 'box', o.apron, [0, 0.3, bw * 0.78], [bw * 1.15, 0.27, 0.035]);
    if (o.belt) P(g, 'cyl', o.belt, [0, 0.28, 0], [bw * 0.93, 0.04, bw * 0.8]);
    var ax = bw * 1.08 + 0.005 + (fat > 0.5 ? 0.04 : 0), sl = o.sleeve || o.coat || top;
    var rh = GR(g, -(ax + 0.02), 0.27, 0.03), lh = GR(g, ax + 0.02, 0.27, 0.03);
    [-1, 1].forEach(function (sd) {
      P(g, g2().cap, sl, [sd * ax, 0.385, 0], [0.1, 0.12, 0.1], [0, 0, sd * 0.27]);
      sph(g, o.glove || skin, [sd * (ax + 0.02), 0.27, 0.03], 0.053);
    });
    var hd = GR(g, 0, 0.765, o.old ? 0.03 : 0), hs = o.kid ? 1.08 : 1; hd.scale.setScalar(hs);
    P(hd, o.lo ? 'sphL' : 'sph', skin, [0, 0, 0], 0.25);
    if (!o.lo) [-1, 1].forEach(function (sd) { sph(hd, skin, [sd * 0.245, -0.03, 0], [0.045, 0.06, 0.04]); });
    face(hd, 0.25, { eyes: o.eyes, mouth: o.mouth, skin: skin, cheek: o.cheek, es: o.es, lo: o.lo });
    LO = !!o.lo; if (o.hair || o.st) hair(hd, o.st || 'short', o.hair || '#6b4226'); LO = false;
    if (o.beard) { sph(hd, o.beard, [0, -0.16, 0.12], [0.2, 0.15, 0.13]); sph(hd, o.beard, [0, -0.27, 0.1], [0.12, 0.1, 0.09]); }
    if (o.mus) [-1, 1].forEach(function (sd) { P(hd, g2().cap, o.mus, [sd * 0.055, -0.065, 0.235], [0.05, 0.06, 0.04], [0, 0, sd * 1.2]); });
    if (o.glasses) [-1, 1].forEach(function (sd) { P(hd, 'torT', o.glasses, [sd * 0.088, -0.015, 0.24], 0.058); });
    if (o.old) g.rotation.x = 0.1;
    return { g: g, hd: hd, rh: rh, lh: lh, bw: bw };
  }

  /* ---------- かぶり物(hd = 頭の中心) ---------- */
  var HAT = {
    cap: function (hd, c, c2) { P(hd, g2().hemi, c, [0, 0.02, 0], 0.27, [-0.25, 0, 0]); P(hd, 'cyl', c2 || c, [0, 0.08, 0.2], [0.17, 0.02, 0.16], [0.15, 0, 0]); },
    wizard: function (hd, c, band) {
      P(hd, 'cyl', c, [0, 0.13, 0], [0.37, 0.025, 0.37]); P(hd, 'cone', c, [0, 0.4, -0.04], [0.24, 0.55, 0.24], [-0.22, 0, 0.08]);
      if (band) P(hd, 'cyl', band, [0, 0.18, 0], [0.235, 0.05, 0.235]);
    },
    chef: function (hd) { P(hd, 'cyl', WHITE, [0, 0.27, 0], [0.2, 0.2, 0.2]); [[0, 0.44, 0], [0.11, 0.41, 0.04], [-0.11, 0.41, 0.04], [0, 0.41, -0.1]].forEach(function (q) { P(hd, g2().ico, WHITE, q, 0.13); }); },
    band: function (hd, c, y) { var b = P(hd, 'torT', c, [0, y == null ? 0.09 : y, 0], 0.262, [PI / 2, 0, 0]); b.scale.z = 0.5; return b; },
    straw: function (hd, c) { P(hd, 'cyl', c || '#f1d27a', [0, 0.13, 0], [0.42, 0.02, 0.42]); P(hd, g2().hemi, c || '#f1d27a', [0, 0.12, 0], [0.25, 0.2, 0.25]); P(hd, 'cyl', '#e0594a', [0, 0.15, 0], [0.252, 0.04, 0.252]); },
    top: function (hd) { P(hd, 'cyl', '#2f2a3a', [0, 0.19, 0], [0.28, 0.02, 0.28]); P(hd, 'cyl', '#2f2a3a', [0, 0.36, 0], [0.18, 0.32, 0.18]); P(hd, 'cyl', '#d8344a', [0, 0.25, 0], [0.183, 0.06, 0.183]); },
    bucket: function (hd, c) { P(hd, g2().skirt, c, [0, 0.12, 0], [0.36, 0.06, 0.36]); P(hd, 'cyl', c, [0, 0.23, 0], [0.22, 0.16, 0.22]); },
    police: function (hd) { P(hd, 'cyl', '#2f4a7a', [0, 0.2, 0], [0.25, 0.1, 0.25]); P(hd, 'cyl', '#2f4a7a', [0, 0.14, 0], [0.23, 0.08, 0.23]); P(hd, 'cyl', '#22242c', [0, 0.11, 0.2], [0.14, 0.02, 0.1], [0.3, 0, 0]); P(hd, 'sphL', GOLD, [0, 0.19, 0.24], [0.04, 0.045, 0.02], null, { shiny: true }); },
    hard: function (hd) { P(hd, g2().hemi, '#ffcf3a', [0, 0.04, 0], 0.27, [-0.1, 0, 0]); P(hd, 'cyl', '#ffcf3a', [0, 0.05, 0.05], [0.3, 0.02, 0.3]); P(hd, 'box', '#f2b200', [0, 0.27, 0], [0.05, 0.05, 0.4]); },
    crown: function (hd) { P(hd, 'cyl', GOLD, [0, 0.22, 0], [0.17, 0.09, 0.17], null, { shiny: true }); for (var i = 0; i < 5; i++) { var a = i / 5 * PI * 2; P(hd, 'cone', GOLD, [Math.sin(a) * 0.15, 0.31, Math.cos(a) * 0.15], [0.04, 0.09, 0.04], null, { shiny: true }); } P(hd, 'sphL', '#e0483e', [0, 0.23, 0.17], 0.035); },
    jester: function (hd) {
      P(hd, g2().hemi, '#8a5ad8', [0, 0.02, 0], 0.27, [-0.3, 0, 0]);
      [-1, 1].forEach(function (sd) { P(hd, 'cone', sd < 0 ? '#ff6a6a' : '#ffd84d', [sd * 0.19, 0.27, -0.04], [0.09, 0.3, 0.09], [0, 0, sd * 1.0]); ball(hd, GOLD, [sd * 0.34, 0.37, -0.04], 0.05, { shiny: true }); });
    }
  };

  /* ---------- 持ち物(h = 手のグループ) ---------- */
  var ITEM = {
    staff: function (h, orb, glow) { P(h, 'cylL', '#a0693a', [0, 0.18, 0], [0.022, 0.78, 0.022]); ball(h, orb || '#b48cff', [0, 0.6, 0], 0.07, glow ? { glow: glow } : null); },
    axe: function (h) { P(h, 'cylL', '#a0693a', [0, 0.12, 0], [0.022, 0.5, 0.022]); P(h, 'box', '#c7cfd8', [0.07, 0.32, 0], [0.13, 0.15, 0.03], null, { shiny: true }); },
    paper: function (h) { P(h, 'box', WHITE, [0, 0.03, 0.06], [0.13, 0.17, 0.015], [-0.3, 0, 0]); P(h, 'box', '#c9d2dc', [0, 0.06, 0.07], [0.08, 0.015, 0.01], [-0.3, 0, 0], nI()); },
    broom: function (h) { P(h, 'cylL', '#d9b26a', [0, 0.05, 0], [0.018, 0.6, 0.018]); P(h, g2().skirt, '#e8c978', [0, -0.27, 0], [0.08, 0.14, 0.04]); },
    pan: function (h) { P(h, 'cylL', '#5a4a40', [0, 0.1, 0], [0.02, 0.2, 0.02]); P(h, 'cyl', '#3d3a40', [0, 0.27, 0], [0.12, 0.025, 0.12], [PI / 2 - 0.3, 0, 0]); },
    leekBag: function (h) { P(h, 'box', '#f4e2b8', [0, -0.06, 0], [0.14, 0.14, 0.1]); P(h, 'cylL', '#eaf5d8', [0.03, 0.1, 0], [0.018, 0.22, 0.018], [0, 0, -0.2]); P(h, 'cone', '#7ccd5a', [0.06, 0.25, 0], [0.03, 0.12, 0.03], [0, 0, -0.2]); },
    mallet: function (h) { P(h, 'cylL', '#c08a58', [0, 0.05, 0], [0.018, 0.5, 0.018]); P(h, 'cyl', '#e0483e', [0, -0.2, 0.05], [0.045, 0.14, 0.045], [PI / 2, 0, 0]); },
    cane: function (h) { P(h, 'cylL', '#8a5a2b', [0, -0.12, 0.04], [0.016, 0.3, 0.016]); P(h, 'torT', '#8a5a2b', [0, 0.02, 0.07], 0.04, [0, PI / 2, 0]); },
    bouquet: function (h) { P(h, 'cone', '#8fd477', [0, 0.02, 0.03], [0.06, 0.16, 0.06], [PI, 0, 0]); ['#ff8fc8', '#ffd84d', '#ff6a6a', '#b48cff', WHITE].forEach(function (c, i) { ball(h, c, [Math.sin(i * 1.3) * 0.05, 0.12 + (i % 2) * 0.02, 0.03 + Math.cos(i * 1.3) * 0.05], 0.04); }); },
    mic: function (h) { P(h, 'cylL', '#3d3a40', [0, 0.05, 0.02], [0.018, 0.12, 0.018]); ball(h, '#c7cfd8', [0, 0.13, 0.02], 0.04, { shiny: true }); },
    bread: function (h) { P(h, g2().cap, '#e0a45a', [0, 0.06, 0.03], [0.07, 0.2, 0.07], [0.3, 0, 0.2]); },
    rod: function (h) { P(h, 'cylL', '#6b4a2b', [0, 0.3, 0.1], [0.012, 0.75, 0.012], [0.45, 0, 0]); P(h, 'cylL', '#e8e8e8', [0, 0.32, 0.38], [0.003, 0.35, 0.003], null, nI()); ball(h, '#ff6a6a', [0, 0.14, 0.38], 0.02, nI()); },
    boxes: function (h) { P(h, 'box', '#d9a86a', [0.2, 0.05, 0.1], [0.22, 0.14, 0.18]); P(h, 'box', '#e6b97d', [0.2, 0.18, 0.1], [0.18, 0.12, 0.15], [0, 0.3, 0]); P(h, 'box', '#c89658', [0.2, 0.29, 0.1], [0.13, 0.1, 0.12], [0, -0.2, 0]); },
    wand: function (h) { P(h, 'cylL', '#2f2a3a', [0, 0.08, 0.04], [0.012, 0.2, 0.012], [0.4, 0, 0]); P(h, 'cylL', WHITE, [0, 0.17, 0.08], [0.0125, 0.03, 0.0125], [0.4, 0, 0]); },
    cards: function (h) { P(h, 'box', WHITE, [0, 0.04, 0.04], [0.09, 0.06, 0.03]); P(h, 'torT', GREY, [-0.04, 0.07, 0.04], 0.02, [0, PI / 2, 0]); },
    pad: function (h) { P(h, 'boxR', '#5a5f6e', [0.08, 0.03, 0.08], [0.2, 0.05, 0.1]); ball(h, '#ff6a6a', [0.13, 0.06, 0.1], 0.016, nI()); ball(h, '#64b5f6', [0.03, 0.06, 0.1], 0.016, nI()); },
    spear: function (h, lazy) { P(h, 'cylL', '#a0693a', [0, 0.2, 0], [0.016, 0.9, 0.016], [0, 0, lazy || 0]); P(h, 'cone', '#c7cfd8', [-Math.sin(lazy || 0) * 0.66, 0.2 + Math.cos(lazy || 0) * 0.66, 0], [0.035, 0.12, 0.035], [0, 0, lazy || 0], { shiny: true }); },
    map: function (h) { P(h, 'box', '#f3e3b0', [0.1, 0.05, 0.08], [0.24, 0.16, 0.01], [-0.5, 0, 0.1]); P(h, 'box', '#e0483e', [0.13, 0.06, 0.09], [0.03, 0.03, 0.005], [-0.5, 0, 0.1], nI()); },
    candy: function (h) { ball(h, '#ff8fc8', [0, 0.02, 0.04], 0.035); P(h, 'cone', '#ff8fc8', [0.05, 0.02, 0.04], [0.02, 0.04, 0.02], [0, 0, -PI / 2]); P(h, 'cone', '#ff8fc8', [-0.05, 0.02, 0.04], [0.02, 0.04, 0.02], [0, 0, PI / 2]); },
    onigiri: function (h) { P(h, g2().tri, WHITE, [0, 0.03, 0.04], [0.06, 0.04, 0.06], [PI / 2, 0, 0]); P(h, 'box', '#2f3a2f', [0, 0.0, 0.065], [0.05, 0.035, 0.01]); },
    bowl: function (h) { P(h, g2().hemi, '#e0483e', [0, 0.04, 0.05], [0.09, 0.06, 0.09], [PI, 0, 0]); P(h, 'cyl', '#f5d38a', [0, 0.04, 0.05], [0.08, 0.01, 0.08]); },
    hoe: function (h) { P(h, 'cylL', '#c08a58', [0, 0.15, 0], [0.016, 0.62, 0.016]); P(h, 'box', GREY, [0, 0.46, 0.05], [0.08, 0.03, 0.1]); },
    camera: function (h) { P(h, 'box', '#3d3a40', [0, 0.03, 0.05], [0.1, 0.07, 0.06]); P(h, 'cyl', '#2a2830', [0, 0.03, 0.09], [0.025, 0.04, 0.025], [PI / 2, 0, 0]); },
    coin: function (h) { P(h, 'cyl', GOLD, [0, 0, 0], [0.04, 0.012, 0.04], [PI / 2, 0, 0], { shiny: true }); }
  };

  /* ---------- 動物などの 小さな部品 ---------- */
  function ears(g, c, y, x, z, sz, pointy) { [-1, 1].forEach(function (sd) { if (pointy) P(g, 'cone', c, [sd * x, y, z], [sz * 0.7, sz * 1.3, sz * 0.5], [0, 0, -sd * 0.35]); else sph(g, c, [sd * x, y, z], [sz, sz * 1.2, sz * 0.6]); }); }
  function legs4(g, c, w, d, y, r) { [[-w, d], [w, d], [-w, -d], [w, -d]].forEach(function (q) { sph(g, c, [q[0], y, q[1]], [r, r * 1.2, r]); }); }
  function tinyFace(g, y, z, sp, es, o) { var hd = GR(g, 0, y, (o && o.z) || 0); face(hd, z, Object.assign({ es: es || 1, ex: sp || 0.35 }, o || {})); return hd; }

  /* ---------- 仲間34組 ----------
     a: 動き(hop はねる・waddle ゆれる・float うく・glide すべる・fly とぶ・sit すわったまま・heavy ずっしり)
     h: 頭の上の高さ  r: 足もとの半径  s: 大きさ(町で)  b(g, rig): 形を作る */
  var SPEC = {
    warrior: { a: 'hop', h: 1.08, r: 0.36, b: function (g) {
      var m = human(g, { skin: SK[2], hair: '#5a3522', st: 'short2', top: '#8a5a2b', sleeve: SK[2], bot: '#6b5a48', fat: 0.7, beard: '#5a3522', mouth: 'flat' });
      HAT.band(m.hd, '#e0483e', 0.1); m.rh.rotation.z = 0.5; ITEM.axe(m.rh); ITEM.paper(m.lh);
      P(m.g, 'cyl', '#5a3a22', [0, 0.28, 0], [0.29, 0.04, 0.26]); P(m.g, 'box', GOLD, [0, 0.28, 0.26], [0.06, 0.05, 0.02], null, { shiny: true });
    } },
    mage: { a: 'hop', h: 1.5, r: 0.34, b: function (g) {
      var m = human(g, { skin: SK[0], hair: '#ff9a4a', st: 'long', top: '#7a5ad0', dress: '#6a4ac0', eyes: 'round', mouth: 'smile' });
      HAT.wizard(m.hd, '#6a4ac0', GOLD); P(m.hd, g2().star, GOLD, [0.06, 0.35, 0.13], 0.05, [-0.2, 0, 0], { shiny: true });
      ITEM.staff(m.rh, '#ffe36a', '#ffb800');
    } },
    priest: { a: 'hop', h: 1.08, r: 0.34, b: function (g) {
      var m = human(g, { skin: SK[1], st: 'bald', top: '#f6f0e2', dress: '#f6f0e2', mouth: 'smile', eyes: 'happy' });
      P(m.g, 'box', '#64b5f6', [0, 0.36, 0.17], [0.07, 0.3, 0.02]); P(m.g, 'box', GOLD, [0, 0.42, 0.18], [0.12, 0.03, 0.02], null, { shiny: true });
      ITEM.staff(m.rh, '#8fe3a0', '#5fd07a'); ITEM.broom(m.lh);
    } },
    player: { a: 'hop', h: 1.3, r: 0.34, b: function (g) {
      var m = human(g, { skin: '#fff3e8', top: '#ffd84d', sleeve: '#ff6a6a', bot: '#8a5ad8', shoe: '#e0483e', mouth: 'smile', eyes: 'happy' });
      HAT.jester(m.hd); ball(m.hd, '#ff4a4a', [0, -0.05, 0.255], 0.045);
      P(m.g, 'cyl', WHITE, [0, 0.53, 0], [0.2, 0.04, 0.18]);
      ['#ff6a6a', '#64b5f6', '#8fd477'].forEach(function (c, i) { ball(m.rh, c, [0.02 + i * 0.05, 0.12 + i * 0.1, 0.05], 0.04); });
    } },
    kobito: { a: 'hop', h: 0.9, r: 0.62, count: 1, b: function (g, rig) {
      var cols = ['#e0483e', '#4f8ee6', '#8fd477', '#ffd84d', '#ff8fc8', '#b48cff', '#ffb35c'];
      var cl = [rig.member(-0.22, 0.12, 0), rig.member(0.24, 0.1, 0.9), rig.member(0, -0.26, 1.7)];   // 3つの かたまりで はねる(軽い)
      for (var i = 0; i < 10; i++) {
        var a = i * 2.39996, rr = 0.1 + Math.sqrt(i) * 0.18, x = Math.sin(a) * rr, z = Math.cos(a) * rr * 0.8, k = x < -0.08 && z > -0.15 ? 0 : x >= -0.08 && z > -0.15 ? 1 : 2, c = cl[k];
        var m = human(GR(c, x - c.position.x, (i % 2) * 0.02, z - c.position.z), { s: 0.44, lo: true, skin: SK[i % 4], top: cols[(i + 2) % 7], bot: '#6b5a48', hair: '#7a4a2a', st: 'short', eyes: i % 3 ? 'round' : 'happy' });
        P(m.hd, 'cone', cols[i % 7], [0, 0.34, -0.05], [0.24, 0.42, 0.24], [-0.25, 0, 0]);
        if (i === 0) { P(m.rh, 'cylL', '#c08a58', [0, 0.35, 0], [0.03, 0.8, 0.03]); P(m.rh, 'box', WHITE, [0.2, 0.62, 0], [0.38, 0.24, 0.02]); }
      }
    } },
    monsters: { a: 'waddle', h: 0.95, r: 0.6, b: function (g, rig) {
      var j1 = rig.member(-0.28, 0.08, 0), j2 = rig.member(0.28, 0.1, 1.3), j3 = rig.member(-0.08, -0.32, 2.2), j4 = rig.member(0.33, -0.3, 3);
      // 赤いオニ(つのが1本・ネクタイ)
      sph(j1, '#ff7a6a', [0, 0.3, 0], [0.24, 0.27, 0.22]); P(j1, 'cone', '#fff3dc', [0, 0.6, 0], [0.05, 0.12, 0.05]);
      tinyFace(j1, 0.36, 0.225, 0.34, 1, { eyes: 'tired', mouth: 'flat', skin: '#ff7a6a' }); P(j1, 'box', '#3d5aa8', [0, 0.16, 0.2], [0.05, 0.14, 0.02], [0.2, 0, 0]);
      legs4(j1, '#ff7a6a', 0.1, 0, 0.04, 0.06);
      // 青いぷよぷよ
      sph(j2, '#7ab8ff', [0, 0.18, 0], [0.22, 0.18, 0.2]); tinyFace(j2, 0.2, 0.205, 0.35, 0.9, { eyes: 'tired', mouth: 'o', skin: '#7ab8ff' }); ITEM.onigiri(GR(j2, 0.18, 0.12, 0.08));
      // みどりの小鬼
      sph(j3, '#8fd477', [0, 0.32, 0], [0.18, 0.2, 0.17]); sph(j3, '#8fd477', [0, 0.58, 0], 0.17); ears(j3, '#8fd477', 0.62, 0.17, 0, 0.07, true);
      tinyFace(j3, 0.58, 0.17, 0.36, 1, { eyes: 'sleepy', mouth: 'flat', skin: '#8fd477' }); legs4(j3, '#6fb55a', 0.08, 0, 0.06, 0.06);
      // むらさきの コウモリもどき
      sph(j4, '#b48cff', [0, 0.55, 0], 0.15); [-1, 1].forEach(function (sd) { P(j4, g2().wing, '#8a5ad8', [sd * 0.2, 0.58, -0.02], [0.14, 0.1, 1], [0, sd * 0.4, 0], { ds: true }); });
      tinyFace(j4, 0.55, 0.15, 0.36, 1, { eyes: 'tired', mouth: 'flat', skin: '#b48cff' });
    } },
    aunt: { a: 'hop', h: 1.08, r: 0.36, b: function (g) {
      var m = human(g, { skin: SK[1], hair: '#3a2a2a', st: 'curly', top: '#e88aa8', dress: '#c96a8e', apron: '#fff6e6', fat: 0.8, mouth: 'smile' });
      ITEM.leekBag(m.lh); ITEM.pan(m.rh); m.rh.rotation.z = 0.4;
    } },
    retired_hero: { a: 'hop', h: 1.02, r: 0.36, b: function (g) {
      var m = human(g, { skin: SK[1], hair: '#f2f2f2', st: 'side', top: '#6f8fb8', bot: '#eae2d0', old: true, mus: '#f2f2f2', eyes: 'line', mouth: 'smile' });
      var cp = P(m.g, 'box', '#c9675e', [0, 0.36, -0.2], [0.34, 0.42, 0.03], [0.12, 0, 0]);
      P(m.g, 'box', WHITE, [0.07, 0.3, -0.235], [0.1, 0.07, 0.01], [0.12, 0, 0.2], nI());   // こしの しっぷ
      ITEM.mallet(m.rh); ITEM.cane(m.lh);
      P(m.hd, g2().hemi, '#c7cfd8', [0, 0.06, -0.02], [0.2, 0.15, 0.2], [-0.3, 0, 0], { shiny: true });
    } },
    pomeranians: { a: 'hop', h: 0.55, r: 0.55, b: function (g, rig) {
      [[-0.27, 0.05, '#ffb35c'], [0.27, 0.05, '#ffe0a8'], [0, -0.25, '#f29a4a']].forEach(function (q, i) {
        var j = rig.member(q[0], q[1], i * 1.1);
        P(j, g2().ico, q[2], [0, 0.22, 0], [0.2, 0.18, 0.2]); P(j, g2().ico, q[2], [0, 0.38, 0.06], [0.16, 0.15, 0.15]);
        [[0.12, 0.2, 0.1], [-0.12, 0.2, 0.1], [0.14, 0.28, -0.05], [-0.14, 0.28, -0.05]].forEach(function (f) { P(j, g2().ico, q[2], f, 0.08); });
        ears(j, q[2], 0.52, 0.09, 0.04, 0.05, true); P(j, g2().ico, q[2], [0, 0.35, -0.2], 0.1);
        var hd = tinyFace(j, 0.38, 0.165, 0.34, 0.9, { mouth: 'o', skin: q[2], z: 0.06 }); ball(hd, '#3a2418', [0, -0.02, 0.15], 0.025, nI());
        legs4(j, q[2], 0.08, 0.06, 0.04, 0.045);
      });
    } },
    shopping_street: { a: 'waddle', h: 0.95, r: 0.6, b: function (g, rig) {
      [[-0.27, 0.12, '#b48cff', '#ffa3c8'], [0.27, 0.14, '#cfcfcf', '#8fd4c8'], [0, -0.26, '#8a5a3a', '#ffd084']].forEach(function (q, i) {
        var j = rig.member(q[0], q[1], i * 0.9);
        var m = human(j, { s: 0.82, skin: SK[i % 4], hair: q[2], st: 'curly', top: q[3], dress: q[3], apron: '#fff6e6', fat: 0.7, mouth: i % 2 ? 'o' : 'smile', eyes: i === 2 ? 'happy' : 'round' });
        if (i === 0) ITEM.candy(m.rh); if (i === 1) ITEM.leekBag(m.lh);
      });
    } },
    slime_family: { a: 'hop', h: 0.7, r: 0.5, b: function (g, rig) {
      [[0, -0.05, 1], [-0.34, 0.2, 0.55], [0.34, 0.22, 0.5]].forEach(function (q, i) {
        var j = rig.member(q[0], q[1], i * 1.3, q[2]);
        sph(j, '#6fc4ff', [0, 0.22, 0], [0.32, 0.24, 0.3]); P(j, 'cone', '#6fc4ff', [0, 0.5, -0.02], [0.13, 0.18, 0.13], [-0.15, 0, 0]);
        tinyFace(j, 0.24, 0.31, 0.32, 0.8, { mouth: 'smile', skin: '#6fc4ff', eyes: i ? 'big' : 'round' });
        ball(j, '#e8f7ff', [-0.13, 0.38, 0.16], [0.06, 0.04, 0.03], nI());
      });
    } },
    lost_ninja: { a: 'hop', h: 1.08, r: 0.34, b: function (g) {
      var m = human(g, { skin: SK[1], top: '#2f3650', bot: '#2f3650', shoe: '#22242c', hair: '#2f3650', st: 'short', eyes: 'round', mouth: 'none', cheek: false });
      P(m.hd, 'cyl', '#2f3650', [0, -0.13, 0.03], [0.255, 0.16, 0.24]);  // 口もとの 布
      var b = HAT.band(m.hd, '#e0483e', 0.1); [-1, 1].forEach(function (sd) { P(m.hd, 'box', '#e0483e', [sd * 0.05, 0.06, -0.3], [0.05, 0.02, 0.18], [0.3, sd * 0.4, 0]); });
      P(m.g, 'cyl', '#e0483e', [0, 0.28, 0], [0.19, 0.035, 0.17]);
      m.lh.position.x -= 0.05; ITEM.map(m.lh); m.lh.rotation.y = -0.4;
    } },
    robot_vacuum: { a: 'glide', h: 0.36, r: 0.42, b: function (g, rig) {
      P(g, 'cyl', '#f2f4f7', [0, 0.09, 0], [0.36, 0.13, 0.36], null, { shiny: true }); P(g, 'cyl', '#7a8494', [0, 0.03, 0], [0.37, 0.05, 0.37]);
      P(g, 'cyl', '#d9dee6', [0, 0.16, -0.03], [0.22, 0.02, 0.22]);
      P(g, 'box', '#3d4250', [0, 0.11, 0.33], [0.24, 0.08, 0.08]);      // 顔の 画面
      [-1, 1].forEach(function (sd) { ball(g, '#7fe0ff', [sd * 0.06, 0.115, 0.372], [0.025, 0.03, 0.012], { basic: true }); });
      ball(g, '#5fe07a', [0.2, 0.17, 0.12], 0.025, { glow: '#2fbf4a' });
      var br = rig.spin(-0.25, 0.02, 0.24); [0, 1, 2].forEach(function (k) { P(br, 'box', '#c9a86a', [Math.sin(k * 2.1) * 0.06, 0, Math.cos(k * 2.1) * 0.06], [0.02, 0.01, 0.12], [0, k * 2.1, 0], nI()); });
    } },
    crows: { a: 'hop', h: 0.55, r: 0.6, b: function (g, rig) {
      [[-0.3, 0.1], [0.28, 0.14], [0, -0.12], [-0.05, 0.3]].forEach(function (q, i) {
        var j = rig.member(q[0], q[1], i * 0.8, i === 2 ? 1.15 : 1); j.rotation.y = (i - 2) * 0.35;
        sph(j, '#2a2a36', [0, 0.18, 0], [0.13, 0.13, 0.17]); sph(j, '#2a2a36', [0, 0.32, 0.08], 0.1);
        P(j, 'cone', '#ffc93c', [0, 0.31, 0.2], [0.035, 0.08, 0.035], [PI / 2, 0, 0]);
        [-1, 1].forEach(function (sd) { sph(j, '#3a3a4a', [sd * 0.11, 0.2, -0.02], [0.04, 0.09, 0.14], [0.2, 0, 0]); ball(j, WHITE, [sd * 0.055, 0.34, 0.15], 0.022, nI()); ball(j, '#111', [sd * 0.057, 0.34, 0.165], 0.012, nI()); });
        P(j, 'box', '#2a2a36', [0, 0.14, -0.18], [0.1, 0.03, 0.12], [-0.3, 0, 0]);
        [-1, 1].forEach(function (sd) { P(j, 'cylL', '#ffc93c', [sd * 0.04, 0.03, 0], [0.012, 0.08, 0.012]); });
        if (i === 2) ITEM.coin(GR(j, 0, 0.31, 0.26));
      });
    } },
    student: { a: 'hop', h: 1.06, r: 0.34, b: function (g) {
      var m = human(g, { skin: SK[0], hair: '#4a4058', st: 'short', top: '#2f3a5a', bot: '#2f3a5a', shoe: '#22242c', glasses: '#3d3a40', eyes: 'sleepy', mouth: 'flat' });
      HAT.band(m.hd, WHITE, 0.11); ball(m.hd, '#e0483e', [0, 0.11, 0.262], [0.035, 0.035, 0.01], nI());
      [0, 1, 2].forEach(function (k) { ball(m.g, GOLD, [0, 0.45 - k * 0.08, 0.175 - k * 0.01], 0.018, { shiny: true }); });
      ITEM.cards(m.rh);
    } },
    yankees: { a: 'waddle', h: 1.2, r: 0.5, b: function (g, rig) {
      var j1 = rig.member(-0.24, 0, 0), j2 = rig.member(0.24, 0, 1.4);
      var a = human(j1, { skin: SK[1], hair: '#4a3a48', st: 'pomp', coat: '#f4f0f8', top: '#f4f0f8', bot: '#f4f0f8', shoe: '#22242c', mouth: 'flat', eyes: 'sleepy' });
      P(a.g, 'box', '#d83a6a', [0, 0.5, 0.14], [0.08, 0.02, 0.02], null, nI());
      var b = human(j2, { skin: SK[2], hair: '#ffe36a', st: 'spiky', coat: '#8a5ad8', top: '#8a5ad8', bot: '#8a5ad8', shoe: '#22242c', mouth: 'flat' });
      var cat = GR(b.g, 0, 0.36, 0.22); sph(cat, '#f0c090', [0, 0, 0], [0.1, 0.08, 0.08]); sph(cat, '#f0c090', [0.07, 0.07, 0.02], 0.065); ears(cat, '#f0c090', 0.13, 0.04, 0.02, 0.025, true); tinyFace(GR(cat, 0.07, 0, 0.02), 0.07, 0.06, 0.38, 0.9, { eyes: 'happy', mouth: 'none', cheek: false });
    } },
    florist: { a: 'hop', h: 1.08, r: 0.34, b: function (g) {
      var m = human(g, { skin: SK[0], hair: '#a0603a', st: 'pony', top: '#fff3dc', bot: '#6f9a5a', apron: '#6fbf5a', mouth: 'smile', eyes: 'happy' });
      ball(m.hd, '#ff8fc8', [0.16, 0.16, 0.13], 0.05); ball(m.hd, '#ffd84d', [0.16, 0.16, 0.13], 0.02, nI());
      ITEM.bouquet(m.rh); ITEM.bouquet(m.lh);
    } },
    monk: { a: 'sit', h: 0.85, r: 0.42, b: function (g) {
      P(g, 'cyl', '#c0504a', [0, 0.05, 0], [0.34, 0.1, 0.32]); P(g, 'cyl', GOLD, [0, 0.11, 0], [0.34, 0.015, 0.32], null, nI());
      var m = human(g, { skin: SK[1], st: 'bald', top: '#4a4252', noLegs: true, eyes: 'line', mouth: 'smile' });
      m.g.position.y = -0.08;
      P(m.g, 'cyl', '#4a4252', [0, 0.2, 0.04], [0.27, 0.11, 0.23]);   // くんだ あし
      P(m.g, 'box', '#e89a3a', [0.03, 0.37, 0.05], [0.1, 0.32, 0.2], [0, 0, 0.5]);  // けさ
      for (var i = 0; i < 9; i++) { var a = i / 9 * PI * 2; ball(m.g, '#6b3a22', [Math.sin(a) * 0.1, 0.44 + Math.cos(a) * 0.05, 0.18], 0.02); }
      m.rh.position.set(-0.08, 0.3, 0.17); m.lh.position.set(0.08, 0.3, 0.17);
    } },
    ghost: { a: 'float', h: 0.95, r: 0.32, b: function (g) {
      var C = '#eef6ff';
      sph(g, C, [0, 0.56, 0], [0.26, 0.26, 0.25]);
      P(g, g2().skirt, C, [0, 0.36, 0], [0.26, 0.24, 0.25], [PI, 0, 0]);          // すそが すぼまる
      P(g, 'cone', C, [0.05, 0.12, -0.06], [0.13, 0.26, 0.13], [PI - 0.5, 0, -0.35]); // くるんと しっぽ
      sph(g, C, [0.12, 0.02, -0.1], 0.06);
      tinyFace(g, 0.55, 0.255, 0.34, 0.9, { eyes: 'round', mouth: 'o', cheekC: '#ffc0d0' });
      P(g, g2().tri, WHITE, [0, 0.76, 0.2], [0.06, 0.015, 0.06], [PI / 2 - 0.35, 0, PI]);   // ひたいの 三角
      [-1, 1].forEach(function (sd) { P(g, g2().cap, C, [sd * 0.2, 0.45, 0.2], [0.08, 0.1, 0.08], [1.3, 0, sd * 0.2]); sph(g, C, [sd * 0.19, 0.4, 0.3], [0.05, 0.035, 0.05]); });  // うらめしや の手
      GL.glow(g, '#bcdcff', [0, 0.5, 0], 1.0, 0.35);
    } },
    grandma: { a: 'hop', h: 0.96, r: 0.34, b: function (g) {
      var m = human(g, { s: 0.92, skin: SK[1], hair: '#d8d8e0', st: 'bun', top: '#9a6ac0', dress: '#7a5a9a', glasses: '#8a6a40', old: true, eyes: 'happy', mouth: 'smile' });
      ITEM.cane(m.rh); ITEM.candy(m.lh);
    } },
    cat_gang: { a: 'sit', h: 0.5, r: 0.6, b: function (g, rig) {
      [[0, -0.05, '#3a3440', 1.3], [-0.34, 0.15, '#f0a050', 1], [0.34, 0.18, '#a8a8b0', 1], [-0.24, -0.34, WHITE, 0.9], [0.28, -0.32, '#e8c8a0', 0.95]].forEach(function (q, i) {
        var j = rig.member(q[0], q[1], i * 0.7, q[3]); j.rotation.y = (q[0]) * -0.8;
        sph(j, q[2], [0, 0.14, 0], [0.13, 0.15, 0.12]); sph(j, q[2], [0, 0.32, 0.03], [0.13, 0.11, 0.11]);
        ears(j, q[2], 0.42, 0.075, 0.02, 0.04, true);
        var hd = tinyFace(j, 0.32, 0.115, 0.38, 0.85, { eyes: i ? 'round' : 'line', mouth: 'none', skin: q[2], cheekC: '#ffb8c0', z: 0.03 }); ball(hd, '#ff8f9a', [0, -0.025, 0.105], 0.015, nI());
        P(j, g2().cap, q[2], [0.1, 0.08, -0.12], [0.05, 0.14, 0.05], [0.9, 0, -0.6]);
        if (i === 0) { P(j, 'cyl', '#f2d0a0', [0.12, 0.2, 0.12], [0.03, 0.14, 0.03], [0, 0, 1.2]); P(j, 'box', '#e0483e', [0, 0.22, 0.1], [0.1, 0.015, 0.01], null, nI()); }
      });
    } },
    idol: { a: 'hop', h: 1.1, r: 0.34, b: function (g) {
      var m = human(g, { skin: SK[0], hair: '#ff8fc8', st: 'twin', top: WHITE, dress: '#ff8fc8', shoe: WHITE, mouth: 'o', eyes: 'big' });
      P(m.hd, g2().star, GOLD, [-0.15, 0.16, 0.13], 0.045, [-0.3, 0, 0], { shiny: true });
      P(m.g, g2().skirt, WHITE, [0, 0.2, 0], [0.27, 0.05, 0.24]);
      ITEM.mic(m.rh); m.rh.position.set(-0.1, 0.55, 0.14);
    } },
    dragon_small: { a: 'hop', h: 0.8, r: 0.38, b: function (g, rig) {
      var C = '#6fcf7a', B = '#fff0c0';
      sph(g, C, [0, 0.28, 0], [0.22, 0.24, 0.2]); sph(g, B, [0, 0.26, 0.1], [0.15, 0.18, 0.12]);
      sph(g, C, [0, 0.58, 0.04], [0.2, 0.18, 0.19]); sph(g, C, [0, 0.54, 0.2], [0.11, 0.08, 0.08]);
      [-1, 1].forEach(function (sd) { P(g, 'cone', '#fff3dc', [sd * 0.1, 0.78, -0.02], [0.035, 0.12, 0.035], [-0.3, 0, -sd * 0.3]); ball(g, '#3a5a3a', [sd * 0.035, 0.56, 0.275], 0.012, nI()); });
      tinyFace(g, 0.6, 0.195, 0.4, 0.9, { mouth: 'none', skin: C, z: 0.04 });
      legs4(g, C, 0.12, 0.02, 0.06, 0.07);
      P(g, 'cone', C, [0, 0.14, -0.3], [0.09, 0.3, 0.09], [-1.6, 0, 0]);
      for (var i = 0; i < 3; i++) P(g, 'cone', '#ffb35c', [0, 0.52 - i * 0.12, -0.2 + i * 0.02], [0.03, 0.07, 0.03], [-0.8, 0, 0]);
      var wg = rig.wings(0, 0.42, -0.14);
      [-1, 1].forEach(function (sd) { var w = J(wg, sd * 0.12, 0, 0); w.userData.sd = sd; P(w, g2().wing, '#ffb35c', [sd * 0.13, 0.06, 0], [0.15, 0.11, 1], [0, sd * 0.5, sd * 0.3], { ds: true }); wg.userData.w = (wg.userData.w || []).concat([w]); });
      GL.glow(g, '#ff9a3a', [0, 0.52, 0.34], 0.18, 0.5);
    } },
    king_guards: { a: 'waddle', h: 1.35, r: 0.5, b: function (g, rig) {
      [[-0.24, 0, 0.35], [0.24, 0, -0.45]].forEach(function (q, i) {
        var j = rig.member(q[0], q[1], i * 1.6);
        var m = human(j, { skin: SK[i + 1], top: '#d8344a', bot: '#2f3650', shoe: '#22242c', belt: WHITE, eyes: 'sleepy', mouth: i ? 'o' : 'flat' });
        P(m.hd, 'cyl', '#2a2a36', [0, 0.3, -0.02], [0.2, 0.36, 0.2]); P(m.hd, 'sph', '#2a2a36', [0, 0.47, -0.02], [0.2, 0.08, 0.2]);
        P(m.hd, 'cylL', GOLD, [0, -0.2, 0.06], [0.01, 0.2, 0.01], [0, 0, PI / 2], { shiny: true });
        ITEM.spear(m.rh, q[2]);
      });
    } },
    gamer: { a: 'hop', h: 1.1, r: 0.34, b: function (g) {
      var m = human(g, { skin: SK[0], hair: '#4a3a6a', st: 'short', top: '#5a6ad8', bot: '#3a3a4a', shoe: WHITE, mouth: 'o', eyes: 'big' });
      P(m.hd, 'torT', '#3d3a40', [0, 0.02, -0.01], 0.28, [0, PI / 2, 0]); [-1, 1].forEach(function (sd) { P(m.hd, 'cyl', '#ff6a9a', [sd * 0.27, -0.03, 0], [0.08, 0.06, 0.08], [0, 0, PI / 2]); });
      P(m.hd, 'cylL', '#3d3a40', [-0.22, -0.13, 0.13], [0.01, 0.2, 0.01], [1.2, 0.5, 0]); ball(m.hd, '#3d3a40', [-0.15, -0.18, 0.24], 0.025);
      P(m.g, g2().hemi, '#5a6ad8', [0, 0.53, -0.1], [0.16, 0.1, 0.1], [-1.2, 0, 0]);
      ITEM.pad(m.rh); m.rh.position.set(-0.1, 0.33, 0.16); m.lh.position.set(0.1, 0.33, 0.16);
      var st = GR(m.g, 0.33, 0.35, -0.05); P(st, 'cylL', '#5a5f6e', [0, 0.25, 0], [0.01, 0.55, 0.01], [0, 0, -0.3]); ITEM.camera(GR(st, -0.1, 0.52, -0.02)); ball(st, '#ff3a3a', [-0.1, 0.56, 0.04], 0.018, { glow: '#ff0000' });
    } },
    sumo: { a: 'heavy', h: 1.2, r: 0.46, b: function (g) {
      var m = human(g, { s: 1.15, skin: SK[1], hair: '#3a3040', st: 'short2', top: SK[1], sleeve: SK[1], bot: SK[1], shoe: SK[1], fat: 1, mouth: 'smile', eyes: 'line' });
      P(m.g, 'cyl', '#2f3a6a', [0, 0.24, 0], [0.31, 0.1, 0.28]); P(m.g, 'box', '#2f3a6a', [0, 0.17, 0.25], [0.12, 0.12, 0.04]);
      P(m.hd, g2().cap, '#3a3040', [0, 0.27, -0.02], [0.09, 0.08, 0.09], [PI / 2, 0, 0]);
    } },
    baker: { a: 'hop', h: 1.4, r: 0.34, b: function (g) {
      var m = human(g, { skin: SK[0], hair: '#a06a3a', st: 'short', top: WHITE, bot: '#c8b8a0', apron: '#f6e6c8', mus: '#a06a3a', mouth: 'smile' });
      HAT.chef(m.hd); ITEM.bread(m.rh); ITEM.bread(m.lh);
      ball(m.hd, WHITE, [0.12, -0.12, 0.2], [0.04, 0.02, 0.01], nI());
    } },
    bus_driver: { a: 'heavy', h: 1.1, r: 0.7, s: 0.9, b: function (g, rig) {
      var Y = '#ffc94a';
      P(g, 'boxR', Y, [0, 0.5, 0], [0.9, 0.62, 1.5]); P(g, 'box', '#ff9a4a', [0, 0.3, 0], [0.92, 0.12, 1.52]);
      P(g, 'box', WHITE, [0, 0.86, 0], [0.82, 0.06, 1.38]);
      [-1, 1].forEach(function (sd) { for (var i = 0; i < 3; i++) P(g, 'box', '#bfe7ff', [sd * 0.455, 0.6, -0.42 + i * 0.36], [0.02, 0.2, 0.28], null, { shiny: true }); });
      P(g, 'box', '#bfe7ff', [0, 0.62, 0.755], [0.72, 0.26, 0.02], null, { shiny: true });
      [-1, 1].forEach(function (sd) { [0.5, -0.5].forEach(function (z) { P(g, 'cyl', '#3d3a40', [sd * 0.43, 0.13, z], [0.14, 0.1, 0.14], [0, 0, PI / 2]); P(g, 'cyl', '#d9dee6', [sd * 0.48, 0.13, z], [0.06, 0.02, 0.06], [0, 0, PI / 2]); }); });
      [-1, 1].forEach(function (sd) { ball(g, '#fff6b0', [sd * 0.3, 0.32, 0.76], 0.06, { glow: '#ffdf60' }); });
      P(g, 'box', '#3d3a40', [0, 0.95, 0.5], [0.5, 0.12, 0.05]); P(g, 'box', '#ffb35c', [0, 0.95, 0.53], [0.44, 0.08, 0.01], null, { glow: '#ff9a3a' });
      var d = GR(g, 0.15, 0.4, 0.55); var m = human(d, { s: 0.55, skin: SK[1], top: '#4a6aa8', mus: '#5a3a2a', mouth: 'smile', noLegs: true }); HAT.cap(m.hd, '#4a6aa8', '#2a2a36');
    } },
    inventor: { a: 'hop', h: 1.15, r: 0.34, b: function (g, rig) {
      var m = human(g, { skin: SK[1], hair: '#f4f4f4', st: 'wild', top: '#fafcff', coat: '#fafcff', bot: '#6b5a48', mus: '#f4f4f4', glasses: null, eyes: 'round', mouth: 'o' });
      var gg = GR(m.hd, 0, 0.15, 0.02); [-1, 1].forEach(function (sd) { P(gg, 'cyl', '#5a4a3a', [sd * 0.08, 0, 0.2], [0.06, 0.05, 0.06], [1.3, 0, 0]); ball(gg, '#9fe0ff', [sd * 0.08, 0.01, 0.23], [0.045, 0.02, 0.045], { shiny: true }); }); 
      var gd = GR(m.rh, 0, 0.06, 0.05); P(gd, 'box', '#c7cfd8', [0, 0, 0], [0.1, 0.1, 0.1], null, { shiny: true }); P(gd, 'cylL', '#5a5f6e', [0, 0.13, 0], [0.008, 0.16, 0.008]); ball(gd, '#ff6a6a', [0, 0.22, 0], 0.025, { glow: '#ff3a3a' });
      for (var i = 0; i < 4; i++) P(gd, 'torT', '#e0b040', [0.07, 0.02 + i * 0.03, 0], 0.03, [PI / 2, 0, 0]);
    } },
    snowman: { a: 'waddle', h: 1.15, r: 0.4, b: function (g) {
      sph(g, WHITE, [0, 0.28, 0], [0.32, 0.29, 0.3]); sph(g, WHITE, [0, 0.7, 0], 0.22);
      tinyFace(g, 0.7, 0.215, 0.35, 0.9, { mouth: 'smile', cheekC: '#ffb0c0' });
      P(g, 'cone', '#ff8a3a', [0, 0.68, 0.27], [0.035, 0.12, 0.035], [PI / 2, 0, 0]);
      P(g, 'box', '#2a2a36', [0, 0.73, 0.2], [0.3, 0.05, 0.03], [-0.2, 0, 0], { shiny: true });   // サングラス(夏でも!)
      P(g, g2().skirt, '#e0483e', [0, 0.92, 0], [0.18, 0.18, 0.18]);                           // バケツ
      P(g, 'tor', '#4f8ee6', [0, 0.53, 0], [0.2, 0.2, 0.2], [PI / 2, 0, 0]); P(g, 'box', '#4f8ee6', [0.12, 0.42, 0.18], [0.07, 0.18, 0.03], [0, 0, 0.2]);
      [-1, 1].forEach(function (sd) { P(g, 'cylL', '#8a5a2b', [sd * 0.38, 0.42, 0], [0.015, 0.3, 0.015], [0, 0, sd * 1.0]); });
      [0, 1, 2].forEach(function (k) { ball(g, '#3a3440', [0, 0.42 - k * 0.1, 0.285 - k * 0.01], 0.025); });
    } },
    bees: { a: 'fly', h: 0.9, r: 0.55, b: function (g, rig) {
      var cl = [rig.member(-0.2, 0.05, 0), rig.member(0.22, 0.08, 2.1), rig.member(0, -0.24, 4.2)];   // 3つの むれで ぶんぶん(軽い)
      cl.forEach(function (c, k) { c.userData.by = 0.3 + k * 0.1; });
      for (var i = 0; i < 9; i++) {
        var j = GR(cl[i % 3], Math.sin(i * 2.4) * 0.13, (i % 2) * 0.13, Math.cos(i * 2.4) * 0.13);
        sph(j, '#ffd24a', [0, 0, 0], [0.09, 0.08, 0.11]); P(j, 'cyl', '#3a3440', [0, 0, -0.01], [0.092, 0.025, 0.082], [PI / 2, 0, 0]); P(j, 'cyl', '#3a3440', [0, 0, -0.06], [0.07, 0.02, 0.06], [PI / 2, 0, 0]);
        [-1, 1].forEach(function (sd) { ball(j, '#3a2418', [sd * 0.035, 0.02, 0.095], 0.014, nI()); sph(j, '#eaf8ff', [sd * 0.07, 0.075, -0.01], [0.065, 0.012, 0.045], [0, 0, sd * 0.5], nI()); });
        P(j, 'cone', '#3a3440', [0, 0, -0.12], [0.015, 0.04, 0.015], [-PI / 2, 0, 0]);
      }
    } },
    delivery: { a: 'hop', h: 1.08, r: 0.36, b: function (g) {
      var m = human(g, { skin: SK[2], hair: '#3a2a22', st: 'short', top: '#ff9a4a', bot: '#5a5040', shoe: WHITE, mouth: 'smile' });
      HAT.cap(m.hd, '#ff9a4a', '#5a5040'); P(m.g, 'box', WHITE, [0, 0.42, 0.18], [0.24, 0.03, 0.02], null, nI());
      ITEM.boxes(GR(m.rh, -0.2, 0.05, -0.1));
    } },
    fisher: { a: 'hop', h: 1.05, r: 0.36, b: function (g) {
      var m = human(g, { skin: SK[2], hair: '#5a4a3a', st: 'short', top: '#d8c8a0', bot: '#5a6a5a', shoe: '#4a5a4a', mus: '#5a4a3a', mouth: 'flat', eyes: 'sleepy' });
      HAT.bucket(m.hd, '#9ab86a'); P(m.g, 'box', '#b8a878', [0, 0.38, 0.13], [0.3, 0.2, 0.08]);
      ITEM.rod(m.rh); var bk = GR(m.g, 0.33, 0, 0.1); P(bk, g2().skirt, '#64b5f6', [0, 0.1, 0], [0.11, 0.2, 0.11], [PI, 0, 0]); P(bk, 'cyl', '#2a5a8a', [0, 0.195, 0], [0.095, 0.01, 0.095], null, nI());
    } },
    magician: { a: 'hop', h: 1.5, r: 0.34, b: function (g) {
      var m = human(g, { skin: SK[0], hair: '#4a3a48', st: 'short', top: '#2f2a3a', coat: '#2f2a3a', bot: '#2f2a3a', shoe: '#22242c', glove: WHITE, mus: '#2a2028', mouth: 'smile' });
      HAT.top(m.hd); var dv = GR(m.hd, 0.07, 0.55, 0); sph(dv, WHITE, [0, 0, 0], [0.07, 0.06, 0.09]); ball(dv, '#ffb35c', [0, 0, 0.09], 0.02); ball(dv, EYE, [0.04, 0.02, 0.05], 0.01, nI());
      P(m.g, 'box', '#d8344a', [0, 0.52, 0.15], [0.12, 0.05, 0.03]); P(m.g, 'box', WHITE, [0, 0.44, 0.16], [0.06, 0.12, 0.01], null, nI());
      ITEM.wand(m.rh); var cd = GR(m.lh, 0, 0.05, 0.05); ['#ffffff', '#fff6f0'].forEach(function (c, i) { P(cd, 'box', c, [i * 0.03, 0, 0], [0.06, 0.09, 0.01], [0, 0, i * 0.3]); }); P(cd, 'box', '#e0483e', [0.02, 0, 0.007], [0.02, 0.02, 0.005], null, nI());
    } }
  };

  /* ---------- 町の人・ペット・王さま ---------- */
  var NPC = {
    townsman1: { a: 'hop', h: 1.08, r: 0.32, b: function (g) { var m = human(g, { skin: SK[2], top: '#4f8ee6', bot: '#3a4a6a', mus: '#4a3a2a', mouth: 'smile' }); HAT.hard(m.hd); P(m.g, 'box', '#ffcf3a', [0, 0.36, 0.17], [0.3, 0.04, 0.02], null, nI()); } },
    townsman2: { a: 'hop', h: 1.02, r: 0.32, b: function (g) { var m = human(g, { skin: SK[1], hair: '#a05a8a', st: 'curly', top: '#ffb35c', dress: '#e8904a', fat: 0.5, mouth: 'o' }); m.rh.position.set(-0.24, 0.62, 0.02); P(m.g, g2().cap, SK[1], [-0.24, 0.48, 0], [0.09, 0.12, 0.09], [0, 0, -0.2]); } },
    kid1: { a: 'hop', h: 0.85, r: 0.26, b: function (g) { var m = human(g, { s: 0.78, kid: true, skin: SK[0], hair: '#5a3a22', st: 'short', top: '#ff6a6a', bot: '#4f8ee6', shoe: WHITE, mouth: 'smile' }); HAT.cap(m.hd, '#4f8ee6'); } },
    kid2: { a: 'hop', h: 0.85, r: 0.26, b: function (g) { human(g, { s: 0.78, kid: true, skin: SK[1], hair: '#3a2420', st: 'twin', top: '#ffe36a', dress: '#ff8fc8', mouth: 'smile', eyes: 'happy' }); } },
    oldman: { a: 'hop', h: 0.98, r: 0.3, b: function (g) { var m = human(g, { skin: SK[1], hair: '#e8e8e8', st: 'side', top: '#8aa070', bot: '#6b5a48', old: true, mus: '#e8e8e8', glasses: '#5a4a3a', eyes: 'line', mouth: 'smile' }); ITEM.cane(m.rh); } },
    jogger: { a: 'hop', h: 1.05, r: 0.3, b: function (g) { var m = human(g, { skin: SK[2], hair: '#2a2028', st: 'short', top: '#5fd07a', sleeve: SK[2], bot: '#2f3650', shoe: '#ff6a6a', mouth: 'o' }); HAT.band(m.hd, '#ff6a6a', 0.1); } },
    police: { a: 'hop', h: 1.1, r: 0.3, b: function (g) { var m = human(g, { skin: SK[1], top: '#2f4a7a', bot: '#2f4a7a', shoe: '#22242c', hair: '#2a2028', st: 'short2', mouth: 'smile', belt: '#22242c' }); HAT.police(m.hd); P(m.g, 'sphL', GOLD, [0.08, 0.46, 0.16], [0.03, 0.035, 0.01], null, { shiny: true }); } },
    konbini: { a: 'hop', h: 1.05, r: 0.3, b: function (g) { var m = human(g, { skin: SK[0], hair: '#6b4a2a', st: 'short', top: '#fff6e6', bot: '#4a4a5a', apron: '#ffb35c', mouth: 'smile', eyes: 'happy' }); m.g.rotation.x = 0.18; } },
    farmer: { a: 'hop', h: 1.06, r: 0.32, b: function (g) { var m = human(g, { skin: SK[2], hair: '#4a3a2a', st: 'bun', top: '#e8907a', bot: '#6a8a5a', shoe: '#5a6a4a', apron: '#8fbf6a', mouth: 'smile' }); HAT.straw(m.hd); ITEM.hoe(m.rh); P(m.lh, 'cone', '#ff8a3a', [0, -0.02, 0.05], [0.03, 0.12, 0.03], [PI, 0, 0]); P(m.lh, 'cone', '#6fcf5a', [0, 0.06, 0.05], [0.03, 0.06, 0.03]); } },
    ramen: { a: 'hop', h: 1.06, r: 0.32, b: function (g) { var m = human(g, { skin: SK[2], st: 'bald', top: WHITE, bot: '#3a3a4a', apron: '#3a3440', fat: 0.6, mus: '#2a2028', mouth: 'smile' }); HAT.band(m.hd, WHITE, 0.12); ITEM.bowl(m.rh); } },
    baby: { a: 'waddle', h: 0.6, r: 0.24, b: function (g) { var m = human(g, { s: 0.56, kid: true, skin: SK[0], hair: '#c08a58', st: 'bald', top: '#fff0a8', bot: '#fff0a8', shoe: '#fff0a8', mouth: 'none', eyes: 'happy' }); P(m.hd, 'cone', '#c08a58', [0, 0.28, 0.05], [0.04, 0.08, 0.04], [0.3, 0, 0]); P(m.hd, 'cyl', '#8fd3ff', [0, -0.1, 0.25], [0.06, 0.02, 0.06], [PI / 2, 0, 0]); } },
    maiko: { a: 'hop', h: 1.12, r: 0.32, b: function (g) { var m = human(g, { skin: '#fff6f0', hair: '#3a3040', st: 'bunTop', top: '#ff8fae', dress: '#ff8fae', shoe: '#8a5a2b', mouth: 'smile', eyes: 'line', cheekC: '#ffb0c0' }); P(m.g, 'cyl', '#ffd84d', [0, 0.32, 0], [0.205, 0.07, 0.18]); P(m.g, 'box', '#ffd84d', [0, 0.3, -0.19], [0.16, 0.2, 0.05]); ['#ff6a8a', '#ffd84d', WHITE].forEach(function (c, i) { ball(m.hd, c, [0.13 + i * 0.03, 0.2 - i * 0.05, 0.08], 0.035); }); } },
    alien_npc: { a: 'hop', h: 1.0, r: 0.3, b: function (g) {
      var C = '#9fe09a'; P(g, g2().bell, '#ffd0e8', [0, 0.28, 0], [0.16, 0.26, 0.14]); [-1, 1].forEach(function (sd) { P(g, g2().cap, C, [sd * 0.065, 0.1, 0], [0.08, 0.08, 0.08]); P(g, g2().cap, C, [sd * 0.18, 0.3, 0], [0.07, 0.11, 0.07], [0, 0, sd * 0.3]); });
      sph(g, C, [0, 0.66, 0], [0.27, 0.24, 0.24]); [-1, 1].forEach(function (sd) { var e = sph(g, '#2a2a36', [sd * 0.1, 0.64, 0.19], [0.075, 0.1, 0.05], null, { shiny: true }); aim(e, sd * 0.4, 0, 1); ball(g, WHITE, [sd * 0.08, 0.67, 0.235], 0.02, nI()); P(g, 'cylL', C, [sd * 0.1, 0.92, 0], [0.01, 0.14, 0.01], [0, 0, -sd * 0.3]); ball(g, '#ffd84d', [sd * 0.14, 0.99, 0], 0.03, { glow: '#ffb800' }); });
      HAT.straw(GR(g, 0, 0.78, 0)); ITEM.camera(GR(g, 0, 0.36, 0.1));
    } },
    lost_slime: { a: 'hop', h: 0.4, r: 0.2, b: function (g) { slime(g, '#6fa8ff', 0.5, 'nakisou'); } },
    pet_slime: { a: 'hop', h: 0.45, r: 0.22, b: function (g) { slime(g, '#8fe07a', 0.6); } },
    pet_bat: { a: 'fly', h: 0.85, r: 0.2, b: function (g, rig) { var j = rig.member(0, 0, 0); j.position.y = 0.55; j.userData.by = 0.55; sph(j, '#6a4a8a', [0, 0, 0], 0.13); ears(j, '#6a4a8a', 0.12, 0.07, 0, 0.04, true); tinyFace(j, 0, 0.125, 0.36, 0.9, { mouth: 'smile', skin: '#6a4a8a' }); var wg = rig.wings(0, 0, -0.02, j); [-1, 1].forEach(function (sd) { var w = J(wg, sd * 0.1, 0, 0); w.userData.sd = sd; P(w, g2().wing, '#4a2a6a', [sd * 0.13, 0, 0], [0.15, 0.08, 1], [0, sd * 0.3, 0], { ds: true }); wg.userData.w = (wg.userData.w || []).concat([w]); }); } },
    pet_mushroom: { a: 'hop', h: 0.55, r: 0.24, b: function (g) { P(g, 'cyl', '#fff3dc', [0, 0.14, 0], [0.11, 0.2, 0.11]); P(g, g2().hemi, '#e0483e', [0, 0.24, 0], [0.24, 0.2, 0.24]); [[0.1, 0.35, 0.1], [-0.12, 0.33, 0.08], [0, 0.41, -0.04], [0.15, 0.28, -0.1]].forEach(function (q) { ball(g, WHITE, q, 0.04, nI()); }); tinyFace(g, 0.14, 0.11, 0.38, 0.85, { mouth: 'smile', skin: '#fff3dc' }); [-1, 1].forEach(function (sd) { sph(g, '#fff3dc', [sd * 0.06, 0.03, 0.02], [0.05, 0.03, 0.06]); }); } },
    pet_dog: { a: 'hop', h: 0.5, r: 0.28, b: function (g) { var C = '#d9a060'; sph(g, C, [0, 0.18, 0], [0.13, 0.12, 0.2]); sph(g, C, [0, 0.32, 0.15], 0.12); sph(g, '#fff3dc', [0, 0.29, 0.26], [0.06, 0.05, 0.05]); ball(g, '#3a2418', [0, 0.32, 0.31], 0.02, nI()); ears(g, C, 0.43, 0.07, 0.13, 0.04, true); tinyFace(GR(g, 0, 0, 0.15), 0.34, 0.115, 0.38, 0.85, { mouth: 'none', skin: C }); legs4(g, C, 0.07, 0.11, 0.05, 0.045); P(g, 'torT', C, [0, 0.27, -0.2], 0.05, [0, PI / 2, 0]); } },
    pet_turtle: { a: 'waddle', h: 0.4, r: 0.34, b: function (g) { P(g, g2().hemi, '#6a9a4a', [0, 0.08, 0], [0.3, 0.22, 0.3]); P(g, 'cyl', '#9aca6a', [0, 0.08, 0], [0.31, 0.03, 0.31]); [[0, 0.22, 0], [0.13, 0.17, 0.12], [-0.13, 0.17, 0.12], [0.13, 0.17, -0.12], [-0.13, 0.17, -0.12]].forEach(function (q) { ball(g, '#8aba5a', q, [0.07, 0.04, 0.07]); }); sph(g, '#b8e08a', [0, 0.12, 0.34], 0.09); tinyFace(GR(g, 0, 0, 0.34), 0.13, 0.085, 0.4, 0.8, { mouth: 'smile', skin: '#b8e08a' }); legs4(g, '#b8e08a', 0.2, 0.18, 0.05, 0.05); } },
    pet_ghostcat: { a: 'float', h: 0.6, r: 0.22, b: function (g) { var C = '#eef4ff'; sph(g, C, [0, 0.2, 0], [0.14, 0.16, 0.13]); sph(g, C, [0, 0.38, 0.03], [0.14, 0.12, 0.12]); ears(g, C, 0.48, 0.08, 0.03, 0.04, true); tinyFace(g, 0.38, 0.125, 0.38, 0.85, { eyes: 'happy', mouth: 'none', skin: C, z: 0.03 }); P(g, 'cone', C, [0, 0.08, -0.15], [0.07, 0.2, 0.07], [-2.2, 0, 0]); GL.glow(g, '#bcd8ff', [0, 0.3, 0], 0.6, 0.35); } },
    pet_chick: { a: 'hop', h: 0.34, r: 0.18, b: function (g) { sph(g, '#ffe24a', [0, 0.12, 0], [0.12, 0.11, 0.12]); sph(g, '#ffe24a', [0, 0.24, 0.02], 0.08); P(g, 'cone', '#ff9a3a', [0, 0.23, 0.1], [0.025, 0.05, 0.025], [PI / 2, 0, 0]); tinyFace(g, 0.25, 0.083, 0.42, 0.8, { mouth: 'none', skin: '#ffe24a', z: 0.02 }); [-1, 1].forEach(function (sd) { sph(g, '#ffd024', [sd * 0.11, 0.13, -0.01], [0.03, 0.06, 0.07]); }); } },
    pet_frog: { a: 'hop', h: 0.38, r: 0.22, b: function (g) { var C = '#7acf5a'; sph(g, C, [0, 0.12, 0], [0.18, 0.12, 0.17]); [-1, 1].forEach(function (sd) { sph(g, C, [sd * 0.08, 0.23, 0.08], 0.06); ball(g, WHITE, [sd * 0.08, 0.25, 0.12], 0.035, nI()); ball(g, EYE, [sd * 0.08, 0.25, 0.145], 0.02, nI()); sph(g, C, [sd * 0.14, 0.04, -0.04], [0.06, 0.04, 0.1]); }); P(g, g2().arc, '#3a6a2a', [0, 0.14, 0.155], [0.06, 0.04, 0.03], [0, 0, PI], nI()); ball(g, CHEEK, [0.11, 0.12, 0.13], [0.03, 0.02, 0.01], nI()); ball(g, CHEEK, [-0.11, 0.12, 0.13], [0.03, 0.02, 0.01], nI()); } },
    pet_dragon_baby: { a: 'waddle', h: 0.5, r: 0.22, b: function (g) { sph(g, '#fff6e0', [0, 0.16, 0], [0.16, 0.19, 0.16]); [0, 1, 2, 3, 4, 5].forEach(function (k) { P(g, 'cone', '#fff6e0', [Math.sin(k) * 0.13, 0.3, Math.cos(k) * 0.13], [0.04, 0.07, 0.04]); }); ball(g, '#a8d8ff', [0.08, 0.1, 0.13], 0.03, nI()); ball(g, '#ffb0d0', [-0.1, 0.2, 0.11], 0.025, nI()); sph(g, '#6fcf7a', [0, 0.36, 0.02], 0.1); P(g, 'cone', '#fff3dc', [0.05, 0.46, 0], [0.02, 0.05, 0.02]); P(g, 'cone', '#fff3dc', [-0.05, 0.46, 0], [0.02, 0.05, 0.02]); tinyFace(g, 0.36, 0.1, 0.4, 0.85, { mouth: 'none', skin: '#6fcf7a', z: 0.02 }); } },
    pet_golem: { a: 'heavy', h: 0.65, r: 0.28, b: function (g) { var C = '#b8aa98'; P(g, g2().ico, C, [0, 0.22, 0], [0.18, 0.16, 0.15]); P(g, g2().ico, C, [0, 0.46, 0.02], [0.14, 0.12, 0.12]); [-1, 1].forEach(function (sd) { P(g, g2().ico, '#a89a88', [sd * 0.22, 0.2, 0], [0.07, 0.11, 0.07]); P(g, g2().ico, '#a89a88', [sd * 0.08, 0.05, 0], 0.07); }); tinyFace(g, 0.46, 0.125, 0.38, 0.85, { eyes: 'line', mouth: 'none', cheek: false, z: 0.02 }); ball(g, '#8fd477', [0.06, 0.58, 0], [0.05, 0.02, 0.05]); } },
    king: { a: 'hop', h: 1.25, r: 0.34, b: function (g) { var m = human(g, { skin: SK[1], hair: '#f0f0f0', st: 'side', top: '#d8344a', coat: '#c02a40', bot: '#f6f0e2', beard: '#f4f4f4', fat: 0.7, eyes: 'line', mouth: 'smile' }); HAT.crown(m.hd); P(m.g, 'tor', WHITE, [0, 0.5, 0], [0.19, 0.19, 0.22], [PI / 2, 0, 0]); m.rh.position.set(-0.27, 0.6, 0.05); } },
    princess: { a: 'hop', h: 1.15, r: 0.32, b: function (g) { var m = human(g, { skin: SK[0], hair: '#ffd070', st: 'long', top: '#ffb0d8', dress: '#ff8fc8', mouth: 'smile', eyes: 'happy' }); HAT.crown(m.hd); } }
  };
  function slime(g, c, s, ex) { var j = GR(g, 0, 0, 0); j.scale.setScalar(s); sph(j, c, [0, 0.22, 0], [0.32, 0.24, 0.3]); P(j, 'cone', c, [0, 0.5, -0.02], [0.13, 0.18, 0.13], [-0.15, 0, 0]); tinyFace(j, 0.24, 0.31, 0.32, 0.85, { mouth: ex ? 'o' : 'smile', skin: c, eyes: ex ? 'big' : 'round' }); ball(j, '#f2fbff', [-0.13, 0.38, 0.16], [0.06, 0.04, 0.03], nI()); }

  /* ---------- ランクの印(足もとの 台・輪) ---------- */
  var DECAL = {};
  function decalTex(rank, stand) {
    var k = rank + (stand ? 's' : 'r'); if (DECAL[k]) return DECAL[k];
    var col = RANK_COLOR[rank] || RANK_COLOR.D, n = STAR_N[rank] || 1;
    var t = GL.canvasTex(256, 256, function (c, w) {
      var cx = w / 2;
      var g = c.createRadialGradient(cx, cx, 0, cx, cx, cx); g.addColorStop(0, 'rgba(90,61,43,.42)'); g.addColorStop(0.55, 'rgba(90,61,43,.22)'); g.addColorStop(0.78, 'rgba(90,61,43,0)');
      c.fillStyle = g; c.fillRect(0, 0, w, w);
      c.lineWidth = 11; c.strokeStyle = col; c.globalAlpha = stand ? 1 : 0.9; c.beginPath(); c.arc(cx, cx, 104, 0, PI * 2); c.stroke();
      c.lineWidth = 3; c.strokeStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.arc(cx, cx, 97, 0, PI * 2); c.stroke();
      c.globalAlpha = 1;
      /* ★ を 手前の 弧に ならべる(小さく 上品に) */
      for (var i = 0; i < n; i++) {
        var a = PI / 2 + (i - (n - 1) / 2) * 0.27, x = cx + Math.cos(a) * 104, y = cx + Math.sin(a) * 104;
        star(c, x, y, 13, rank === 'S' ? '#fff6c0' : '#fff');
      }
    });
    DECAL[k] = t; t.userData.shared = true; return t;
    function star(c, x, y, r, f) { c.beginPath(); for (var i = 0; i < 10; i++) { var rr = i % 2 ? r * 0.45 : r, a = -PI / 2 + i * PI / 5; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } c.closePath(); c.fillStyle = f; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke(); }
  }

  /* ---------- つくる ---------- */
  function build(spec, id, opts) {
    g2(); opts = opts || {};
    var root = new T.Group(); root.name = 'c3d-' + id;
    var turnG = GR(root), body = J(turnG, 0, 0, 0), mem = [], spins = [], wings = [];
    var rig = {
      member: function (x, z, ph, s) { var j = J(body, x, 0, z); j.userData.ph = ph; j.userData.bx = x; j.userData.bz = z; j.userData.by = 0; if (s) j.scale.setScalar(s); mem.push(j); return j; },
      spin: function (x, y, z) { var j = J(body, x, y, z); spins.push(j); return j; },
      wings: function (x, y, z, par) { var j = J(par || body, x, y, z); wings.push(j); return j; }
    };
    spec.b(body, rig);
    var sc = spec.s || 1;
    spins.forEach(function (j) { GL.bake(j); }); wings.forEach(function (w) { (w.userData.w || []).forEach(function (x) { GL.bake(x); }); });
    mem.forEach(function (j) { GL.bake(j); });
    GL.bake(body);
    body.scale.setScalar(sc); body.userData.s0 = sc; mem.forEach(function (j) { j.userData.s0 = j.scale.x; });
    var m = {
      id: id, root: root, body: body, rank: opts.rank || null, a: spec.a, h: spec.h * sc, r: spec.r * sc, t: Math.random() * 10, wk: 0, wkT: 0, yaw: 0, yawT: 0, hopT: -1,
      badge: null, glow: null, lift: 0
    };
    m.walk = function (k) { m.wkT = k || 0; };
    m.turn = function (a) { m.yawT = a; };
    m.cheer = function () { m.hopT = 0; };
    m.setBadge = function (mode) {
      if (m.badgeMode === mode) return; m.badgeMode = mode;
      if (m.badge) { GL.dispose(m.badge); m.badge = null; } if (m.glow) { GL.dispose(m.glow); m.glow = null; } if (m.shadow) { GL.dispose(m.shadow); m.shadow = null; }
      m.lift = 0;
      if (mode && m.rank) {
        var bg = m.badge = GR(root), R = m.r * 1.15 + 0.08;
        if (mode === 'stand') {
          P(bg, 'cyl', RANK_COLOR[m.rank], [0, 0.03, 0], [R * 0.9, 0.06, R * 0.9], null, m.rank === 'S' ? { shiny: true } : null);
          P(bg, 'cyl', '#fff6e6', [0, 0.062, 0], [R * 0.84, 0.006, R * 0.84], null, nI());
          GL.bake(bg); m.lift = 0.065;
        }
        var d = new T.Mesh(GL.geo.plane, new T.MeshBasicMaterial({ map: decalTex(m.rank, mode === 'stand'), transparent: true, depthWrite: false }));
        d.rotation.x = -PI / 2; d.position.y = mode === 'stand' ? 0.068 : 0.006; d.scale.set(R * 2.3, R * 2.3, 1); d.renderOrder = 1; d.userData.ownMat = 1; d.userData.noInk = 1; bg.add(d);
        if (m.rank === 'S') { m.glow = GL.glow(root, '#ffd84d', [0, 0.35, 0], R * 3.2, 0.42); }
      } else m.shadow = GL.shadow(root, m.r * 1.05, 0.5);
    };
    m.setBadge(opts.badge == null ? false : opts.badge);
    var flag = rig.flag;
    m.update = function (dt) {
      m.t += dt; var t = m.t;
      m.wk += (m.wkT - m.wk) * Math.min(1, dt * 8);
      var dy = m.yawT - m.yaw; while (dy > PI) dy -= PI * 2; while (dy < -PI) dy += PI * 2; m.yaw += dy * Math.min(1, dt * 10); turnG.rotation.y = m.yaw;
      var wk = m.wk, hopY = 0;
      if (m.hopT >= 0) { m.hopT += dt; var hk = Math.min(1, m.hopT / 0.45); hopY = Math.sin(hk * PI) * 0.22; if (hk >= 1) m.hopT = -1; }
      body.position.y = m.lift + hopY;
      if (m.glow) { var pk = 0.34 + 0.12 * Math.sin(t * 2.6); m.glow.material.opacity = pk; }
      var list = mem.length ? mem : [body];
      list.forEach(function (j, i) {
        var ph = j.userData.ph || 0, tt = t + ph, y = 0, rz = 0, rx = 0, sx = 1, sy = 1;
        var idle = (tt % 2.4) < 0.3 ? Math.sin((tt % 2.4) / 0.3 * PI) : 0;
        switch (m.a) {
          case 'hop': y = wk * Math.abs(Math.sin(tt * 10)) * 0.07 + (1 - wk) * idle * 0.035; rz = Math.sin(tt * 10) * 0.07 * wk; sy = 1 + (1 - wk) * 0.018 * Math.sin(tt * 2.5); sx = 2 - sy; break;
          case 'waddle': rz = Math.sin(tt * (wk > 0.1 ? 8 : 2.2)) * (0.04 + 0.08 * wk); y = wk * Math.abs(Math.sin(tt * 8)) * 0.04; break;
          case 'float': y = 0.12 + Math.sin(tt * 2) * 0.05; rz = Math.sin(tt * 1.3) * 0.06; break;
          case 'glide': rz = 0; y = 0; break;
          case 'sit': y = (1 - wk) * idle * 0.015 + wk * Math.abs(Math.sin(tt * 6)) * 0.05; rz = wk * Math.sin(tt * 6) * 0.05; break;
          case 'heavy': y = wk * Math.abs(Math.sin(tt * 6)) * 0.035; sy = 1 + Math.sin(tt * 1.8) * 0.012; sx = 2 - sy; rz = Math.sin(tt * 6) * 0.02 * wk; break;
          case 'fly': y = (j.userData.by || 0.3) + Math.sin(tt * 5) * 0.05; break;
        }
        if (m.a === 'fly' && j !== body) { j.position.x = j.userData.bx + Math.sin(tt * 1.7) * 0.08; j.position.z = j.userData.bz + Math.cos(tt * 1.3) * 0.08; j.rotation.y = Math.sin(tt * 0.9) * 0.6; }
        if (j === body) { j.position.y += y; } else j.position.y = y + (m.a === 'fly' ? 0 : 0);
        j.rotation.z = rz; j.rotation.x = rx;
        if (!(j === body && mem.length)) { var s0 = j.userData.s0; j.scale.set(s0 * sx, s0 * sy, s0 * sx); }
      });
      spins.forEach(function (j) { j.rotation.y += dt * 14; });
      wings.forEach(function (w) { var a = Math.sin(t * (m.a === 'fly' ? 22 : 7)) * 0.7; (w.userData.w || []).forEach(function (x) { x.rotation.y = x.userData.sd * a; }); });
      if (m.a === 'glide') body.rotation.y = Math.sin(t * 0.8) * 0.15 * (1 - wk);
    };
    m.dispose = function () { GL.dispose(root); };
    m.update(0);
    return m;
  }
  function compRank(c) {
    if (!c) return 'D'; if (c.rank) return c.rank;
    var p = c.battle ? c.battle.power * (c.count > 50 ? 3 : 1) : 0; return p >= 120 ? 'S' : p >= 70 ? 'A' : p >= 45 ? 'B' : p >= 25 ? 'C' : 'D';
  }
  function compData(id) { var L = (window.DATA && DATA.COMPANIONS) || []; for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
  function fallback(emoji) { return { a: 'hop', h: 1.0, r: 0.3, b: function (g) { human(g, { hair: '#6b4226', st: 'short', top: '#9ab8d8' }); } }; }

  COMPS3D = {
    RANK_COLOR: RANK_COLOR, STAR_N: STAR_N,
    create: function (id, opts) { opts = opts || {}; var c = compData(id); opts.rank = opts.rank || compRank(c); return build(SPEC[id] || fallback(), id, opts); },
    createNpc: function (id, opts) { return build(NPC[id] || SPEC[id] || fallback(), id, opts || {}); },
    has: function (id) { return !!(SPEC[id] || NPC[id]); },
    ids: function () { return Object.keys(SPEC); },
    npcIds: function () { return Object.keys(NPC); },
    rankOf: function (id) { return compRank(compData(id)); }
  };

  /* =====================================================================
     たしかめ用: #noinstall&gltest=comps(仲間34組を ならべる)/ #noinstall&gltest=npcs(町の人)
       &page=1,2,3 / &walk=1 / &badge=ring
     ===================================================================== */
  var HS = location.hash || '';
  function prm(k) { var m = new RegExp('[#&]' + k + '=([^&]*)').exec(HS); return m ? decodeURIComponent(m[1]) : null; }
  var mode = prm('gltest');
  if (mode !== 'comps' && mode !== 'npcs') return;
  function start() {
    var ids = mode === 'comps' ? COMPS3D.ids() : COMPS3D.npcIds(), page = +(prm('page') || 0);
    if (page) ids = ids.slice((page - 1) * 12, page * 12);
    var sc = new T.Scene(); GL.lights(sc); sc.background = new T.Color('#fff6e6');
    P(sc, 'boxS', '#f5e6c8', [0, -0.03, 0], [30, 0.06, 30]);
    var cols = page ? 3 : 6, rows = Math.ceil(ids.length / cols), gx = page ? 1.35 : 1.0, gz = page ? 1.9 : 1.55, objs = [];
    if (prm('one')) { ids = prm('one').split(','); cols = ids.length; rows = 1; gx = 1.2; }
    ids.forEach(function (id, i) {
      var m = mode === 'comps' ? COMPS3D.create(id, { badge: prm('badge') || 'stand' }) : COMPS3D.createNpc(id, {});
      m.root.position.set((i % cols - (cols - 1) / 2) * gx, 0, (Math.floor(i / cols) - (rows - 1) / 2) * gz);
      if (prm('walk')) m.walk(1);
      sc.add(m.root); objs.push(m);
    });
    if (prm('one')) { ids = prm('one').split(','); cols = ids.length; rows = 1; gx = 1.2; }
    var cam = new T.PerspectiveCamera(30, 1, 0.1, 100), D = prm('one') ? 2 + ids.length * 2.6 : page ? 16 : 24;
    cam.position.set(0, D * (prm('one') ? 0.3 : 0.55), D * 0.85); cam.lookAt(0, prm('one') ? 0.5 : 0.3, 0.2);
    GL.view('gltest', { scenes: ['gltest'], scene: sc, camera: cam, fov: 30, update: function (dt) { objs.forEach(function (m) { m.update(dt); }); } });
    SCENES.gltest = { enter: function () { if (window.HUD) HUD.hide(); }, draw: function () {
      objs.forEach(function (m) {
        var p = GL.toScreen(new T.Vector3(m.root.position.x, -0.05, m.root.position.z + m.r + 0.25));
        var c = compData(m.id), nm = c ? c.name : (window.DATA && DATA.NPCS.filter(function (n) { return n.id === m.id; }).map(function (n) { return n.name; })[0]) || m.id;
        if (nm.length > 9) nm = nm.slice(0, 9) + '…';
        txt(nm, p.x, p.y, page ? 13 : 9, '#5a3d2b', 'center', 900, '#fff6e6');
      });
      txt((mode === 'comps' ? '仲間 ' : '町の人 ') + ids.length + '  ' + GL.info.fps + 'fps 描く回数 ' + GL.info.calls + ' 三角 ' + GL.info.tris, 195, 20, 12, '#8a6a50', 'center', 800, null);
    } };
    go('gltest');
  }
  if (document.readyState === 'complete') setTimeout(start, 0); else addEventListener('load', function () { setTimeout(start, 30); });
});
