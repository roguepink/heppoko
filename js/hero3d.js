'use strict';
/* =====================================================================
   新しい へっぽこ(3D)。three が読めたときだけ動く(GL.def)。
   見た目: 3頭身くらいの「勇者らしい形」(かぶと・マント・剣・盾)だけど 頼りない・おっちょこちょい。
     - おさがりの かぶとが 少し大きくて ななめに ずれている(ときどき 目まで ずり落ちて あわてて 直す)
     - マントが 長すぎて 地面を ひきずる
     - 剣は 両手で おっかなびっくり(体をそらして 前に つき出し、先が ぷるぷる)
     - まゆが 下がった 困り顔・まるい目・小さい口・ほっぺ 少し赤い。変顔には しない
     - 少し内また・かたを すぼめた 立ち方。ふだんは そわそわ、歩くと たまに つまずきかける
   使い方:
     var h = HERO3D.create({ equip: P.equip, toy: false, calm: false });  scene.add(h.root);  毎フレーム h.update(dt)
     h.setEquip(装備) / h.setFace('komari', 秒) / h.setPose('hero'|null) / h.walk(0〜1) / h.spin() / h.hop() / h.slip() / h.stumble()
     h.anchor('rhand', Vector3) → 部位の 3D の位置(お披露目の けむり・「ぽんっ!」の場所) / h.dispose()
   表情: normal(ふつう) komari(こまり) bikkuri(びっくり) nikkori(にっこり) doya(ドヤ) nakisou(泣きそう) yatta(やった) sleep(ねむり)
   ポーズ(記念写真の名前と同じ): normal hero peace smug jump money sleep
   大きさ: 足の裏が y=0、かぶとの てっぺんまで 約 1.5。前は +Z
   ===================================================================== */
var HERO3D = null;
GL.def(function (THREE) {
  var T = THREE, P = GL.part, J = GL.joint, GR = GL.grp, PI = Math.PI;
  var C = {
    skin: '#ffd9b3', hair: '#7a4a2a', hairHi: '#8f5a34', tunic: '#4f8ee6', tunicD: '#3d74c4', trim: '#ffd84d', belt: '#8a5a2b',
    pants: '#f6f0e2', boot: '#9a6233', bootD: '#74482a', cape: '#e0483e', helm: '#d9e0ea', helmD: '#a7b3c3', eye: '#3a2418', brow: '#6b4226',
    gold: '#ffd84d', goldD: '#d9a400', white: '#ffffff', red: '#e0483e'
  };
  var HELM_BACK = 0.2;   // おさがりの かぶとが ふだん うしろへ ずれている 角度(町の ななめ上の カメラから 顔を 見せる)
  var FACES = ['normal', 'komari', 'bikkuri', 'nikkori', 'doya', 'nakisou', 'yatta', 'sleep'];
  var POSES = ['normal', 'hero', 'peace', 'smug', 'jump', 'money', 'sleep'];

  /* ---------- 使い回す形(全部の へっぽこで 共通) ---------- */
  var SG = {};
  function sg() {
    if (SG.ok) return SG;
    /* 服(チュニック): すそが少し広がった つりがね形 */
    var pts = [[0.238, -0.075], [0.25, -0.04], [0.232, 0.05], [0.206, 0.13], [0.205, 0.21], [0.198, 0.29], [0.172, 0.35], [0.115, 0.395], [0.001, 0.412]].map(function (p) { return new T.Vector2(p[0], p[1]); });
    SG.tunic = new T.LatheGeometry(pts, 22);
    SG.hairCap = new T.SphereGeometry(1, 22, 12, 0, PI * 2, 0, PI * 0.55);
    SG.crest = new T.TorusGeometry(1, 0.075, 8, 36, PI);
    /* 顔の絵を貼る 前半分の玉(左右 137°・上下 100°)。絵の まん中が 正面(+Z) */
    SG.face = new T.SphereGeometry(1, 30, 18, PI / 2 - 1.2, 2.4, 0.5, 1.75);
    Object.keys(SG).forEach(function (k) { if (SG[k].userData) SG[k].userData.shared = true; });
    SG.ok = true; return SG;
  }

  /* ---------- 顔の絵(canvas 640×480 = 顔の前半分) ---------- */
  var FW = 640, FH = 480, FCX = 320, EYE_Y = 334, EYE_DX = 86, BROW_Y = 278, MOUTH_Y = 402, CHEEK_Y = 378, CHEEK_DX = 168, ES = 1.38;
  function drawFace(c, expr, blink, t) {
    c.clearRect(0, 0, FW, FH);
    c.lineCap = 'round'; c.lineJoin = 'round';
    var L = FCX - EYE_DX, R = FCX + EYE_DX;
    function ell(x, y, rx, ry) { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, PI * 2); }
    /* ほっぺ(やわらかいピンク) */
    var ck = expr === 'yatta' || expr === 'nikkori' ? 0.62 : expr === 'nakisou' ? 0.58 : 0.45;
    [FCX - CHEEK_DX, FCX + CHEEK_DX].forEach(function (x) {
      var g = c.createRadialGradient(x, CHEEK_Y, 2, x, CHEEK_Y, 46); g.addColorStop(0, 'rgba(255,128,150,' + ck + ')'); g.addColorStop(1, 'rgba(255,128,150,0)');
      c.fillStyle = g; c.fillRect(x - 50, CHEEK_Y - 50, 100, 100);
    });
    /* 小さな はな(うすい影) */
    c.fillStyle = 'rgba(214,140,100,.45)'; ell(FCX, 362, 7, 4.5); c.fill();
    /* 目 */
    function eyeRound(x, s, lookX, lookY, wet) {
      s *= ES; lookX *= ES; lookY *= ES;
      c.fillStyle = C.eye; ell(x, EYE_Y, 27 * s, 35 * s); c.fill();
      var g = c.createLinearGradient(0, EYE_Y - 5 * s, 0, EYE_Y + 35 * s); g.addColorStop(0, 'rgba(150,96,60,0)'); g.addColorStop(1, 'rgba(176,112,66,.95)');
      c.save(); ell(x, EYE_Y, 27 * s, 35 * s); c.clip(); c.fillStyle = g; c.fillRect(x - 30 * s, EYE_Y - 5 * s, 60 * s, 42 * s);
      if (wet) { c.fillStyle = 'rgba(143,211,255,.85)'; ell(x, EYE_Y + 30 * s, 30 * s, 14 * s); c.fill(); }
      c.restore();
      c.fillStyle = '#fff'; ell(x - 9 * s + lookX, EYE_Y - 13 * s + lookY, 10.5 * s, 11.5 * s); c.fill();
      ell(x + 10 * s + lookX * 0.5, EYE_Y + 13 * s + lookY * 0.5, 4.8 * s, 4.8 * s); c.fill();
      if (wet) { ell(x + 2 * s, EYE_Y + 26 * s, 9 * s, 3 * s); c.fill(); }
    }
    function eyeArc(x, up, w) {   // ^ の目(up=true)/ ‿ の目(up=false)
      c.strokeStyle = C.eye; c.lineWidth = w || 9; c.beginPath();
      if (up) { c.moveTo(x - 32, EYE_Y + 10); c.quadraticCurveTo(x, EYE_Y - 30, x + 32, EYE_Y + 10); }
      else { c.moveTo(x - 31, EYE_Y - 2); c.quadraticCurveTo(x, EYE_Y + 20, x + 31, EYE_Y - 2); }
      c.stroke();
    }
    function eyeLid(x, s, lid) {   // 半分とじた目(ドヤ): 丸い目の上を 肌色で かくして まぶたの線
      eyeRound(x, s, 0, 3, false); s *= ES; lid *= ES;
      c.fillStyle = C.skin; c.fillRect(x - 32 * s, EYE_Y - 40 * s, 64 * s, (40 - lid) * s);
      c.strokeStyle = C.eye; c.lineWidth = 8; c.beginPath(); c.moveTo(x - 29 * s, EYE_Y - lid * s + 2); c.quadraticCurveTo(x, EYE_Y - lid * s - 5, x + 29 * s, EYE_Y - lid * s + 2); c.stroke();
    }
    /* まゆ: worry = 内側を上げる量(困り顔)。up = 全体を上げる量 */
    function brows(worry, up, thick) {
      c.strokeStyle = C.brow; c.lineWidth = thick || 10;
      [[L, 1], [R, -1]].forEach(function (b) {
        var x = b[0], sd = b[1], ox = x - sd * 36, ix = x + sd * 26, oy = BROW_Y - up + worry * 0.55, iy = BROW_Y - up - worry;
        /* 八の字: 内側が 高い。まん中は 少しだけ ふくらむ(山なりに しない) */
        c.beginPath(); c.moveTo(ox, oy); c.quadraticCurveTo(ox * 0.45 + ix * 0.55, (oy + iy) / 2 - 4, ix, iy); c.stroke();
      });
    }
    function mouthLine(d) { c.strokeStyle = '#7a3e2e'; c.lineWidth = 6.5; c.beginPath(); d(); c.stroke(); }
    function mouthOpen(w, h, dy) {   // 開いた口 + 舌
      var y = MOUTH_Y + (dy || 0);
      c.beginPath(); c.moveTo(FCX - w, y); c.quadraticCurveTo(FCX, y - 4, FCX + w, y); c.quadraticCurveTo(FCX + w * 0.85, y + h, FCX, y + h); c.quadraticCurveTo(FCX - w * 0.85, y + h, FCX - w, y); c.closePath();
      c.fillStyle = '#8a3a2a'; c.fill();
      c.save(); c.clip(); c.fillStyle = '#ff8fa3'; ell(FCX, y + h * 0.95, w * 0.62, h * 0.45); c.fill(); c.restore();
      c.strokeStyle = '#6a2e22'; c.lineWidth = 4.5; c.stroke();
    }
    function sweat(x, y, s) {
      c.save(); c.translate(x, y); c.scale(s, s);
      c.beginPath(); c.moveTo(0, -26); c.quadraticCurveTo(16, 0, 11, 10); c.arc(0, 8, 12, 0.2, PI - 0.2); c.quadraticCurveTo(-16, 0, 0, -26); c.closePath();
      c.fillStyle = '#9fdcff'; c.fill(); c.strokeStyle = '#4fa8d8'; c.lineWidth = 3.5; c.stroke();
      c.fillStyle = 'rgba(255,255,255,.9)'; ell(-4, 4, 3.5, 6); c.fill(); c.restore();
    }
    var closed = blink && ['nikkori', 'yatta', 'sleep'].indexOf(expr) < 0;
    function eyes(s, lx, ly, wet) { if (closed) { eyeArc(L, false, 8); eyeArc(R, false, 8); } else { eyeRound(L, s, lx, ly, wet); eyeRound(R, s, lx, ly, wet); } }
    if (expr === 'komari') {
      brows(27, 2); eyes(0.96, 4, -3);
      mouthLine(function () { c.moveTo(FCX - 17, MOUTH_Y + 3); c.bezierCurveTo(FCX - 7, MOUTH_Y - 6, FCX + 5, MOUTH_Y + 9, FCX + 17, MOUTH_Y); });
      sweat(FCX + 168, 282, 1.1);
    } else if (expr === 'bikkuri') {
      brows(8, 20); eyes(1.1, 0, -2);
      c.fillStyle = '#8a3a2a'; ell(FCX, MOUTH_Y + 6, 10, 13); c.fill(); c.strokeStyle = '#6a2e22'; c.lineWidth = 4.5; c.stroke();
    } else if (expr === 'nikkori') {
      brows(12, 6); eyeArc(L, true); eyeArc(R, true); mouthOpen(19, 17, -2);
    } else if (expr === 'doya') {
      brows(2, 6); if (closed) { eyeArc(L, false, 8); eyeArc(R, false, 8); } else { eyeLid(L, 1, 12); eyeLid(R, 1, 12); }
      mouthLine(function () { c.moveTo(FCX - 15, MOUTH_Y + 3); c.quadraticCurveTo(FCX + 2, MOUTH_Y + 10, FCX + 19, MOUTH_Y - 5); });
    } else if (expr === 'nakisou') {
      brows(30, 0); eyes(1.06, 0, 0, true);
      mouthLine(function () { c.moveTo(FCX - 18, MOUTH_Y + 8); c.bezierCurveTo(FCX - 9, MOUTH_Y - 2, FCX - 3, MOUTH_Y + 5, FCX, MOUTH_Y + 2); c.bezierCurveTo(FCX + 4, MOUTH_Y - 1, FCX + 10, MOUTH_Y + 5, FCX + 18, MOUTH_Y + 8); });
    } else if (expr === 'yatta') {
      brows(8, 12); eyeArc(L, true, 10); eyeArc(R, true, 10); mouthOpen(25, 24, -3);
    } else if (expr === 'sleep') {
      brows(10, -4); eyeArc(L, false, 8); eyeArc(R, false, 8);
      c.strokeStyle = '#7a3e2e'; c.lineWidth = 5; ell(FCX, MOUTH_Y + 3, 6, 7); c.stroke();
    } else {   // ふつう: 少し困った まゆ + まるい目(少し上目づかい)+ 小さな口
      brows(19, 0); eyes(1, 2, -4);
      mouthLine(function () { c.moveTo(FCX - 16, MOUTH_Y); c.quadraticCurveTo(FCX, MOUTH_Y + 8, FCX + 16, MOUTH_Y); });
    }
  }

  /* ---------- 小さな道具 ---------- */
  function ease(x) { return x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x); }
  function seg(t, a, b) { return t <= a ? 0 : t >= b ? 1 : (t - a) / (b - a); }
  function lerp(a, b, k) { return a + (b - a) * k; }
  var _q = new T.Quaternion(), _m = new T.Matrix4(), _a = new T.Vector3(), _b = new T.Vector3(), _c = new T.Vector3(), DOWN = new T.Vector3(0, -1, 0), FWD = new T.Vector3(0, 0, 1);
  function V(x, y, z) { return new T.Vector3(x, y, z); }
  /* 軸 axis(上 = +Y)と 前(+Z)から 向きを作る(フライパンの面などが 前を向くように) */
  function orient(obj, axis, fwd) {
    _a.copy(axis).normalize(); _b.copy(fwd || FWD); _b.addScaledVector(_a, -_b.dot(_a));
    if (_b.lengthSq() < 1e-4) _b.set(0, 0, 1); _b.normalize(); _c.crossVectors(_a, _b);
    _m.makeBasis(_c, _a, _b); obj.quaternion.setFromRotationMatrix(_m);
  }

  /* 長い マントの布(地面で たまって うしろへ ひきずる)。p = { len, w0, w1, col, tex, a, back(背中からの はなれ) } */
  function makeCape(p) {
    var nx = 6, ny = 12, geo = new T.PlaneGeometry(1, 1, nx, ny);
    var m = new T.MeshLambertMaterial({ color: p.tex ? '#ffffff' : p.col, map: p.tex || null, side: T.DoubleSide, transparent: !!p.a, opacity: p.a || 1 });
    if (p.a) m.depthWrite = false;
    GL.polish(m, 0.05, 0.8);
    var mesh = new T.Mesh(geo, m); mesh.frustumCulled = false; mesh.userData.ownGeo = 1; mesh.userData.ownMat = 1; mesh.userData.noInk = 1;
    if (p.tex) mesh.userData.tex = p.tex;
    mesh.userData.cape = { nx: nx, ny: ny, p: p };
    return mesh;
  }
  /* いつもの 赤いマント(ひだの かげ + すその 金の帯) */
  function baseCapeTex() {
    return GL.canvasTex(64, 128, function (c, w, h) {
      c.fillStyle = C.cape; c.fillRect(0, 0, w, h);
      for (var i = 0; i < 5; i++) { var g = c.createLinearGradient(i * 13, 0, i * 13 + 13, 0); g.addColorStop(0, 'rgba(120,20,20,0)'); g.addColorStop(0.5, 'rgba(120,20,20,.18)'); g.addColorStop(1, 'rgba(120,20,20,0)'); c.fillStyle = g; c.fillRect(i * 13, 0, 13, h); }
      c.fillStyle = C.gold; c.fillRect(0, h - 10, w, 6); c.fillStyle = '#c93a32'; c.fillRect(0, 0, w, 4);
    });
  }
  function updateCape(mesh, topY, torsoZ, t, walk, lying) {
    var d = mesh.userData.cape, p = d.p, pos = mesh.geometry.attributes.position, nx = d.nx, ny = d.ny, i, j, k = 0;
    var L = p.len, gy = lying ? -9 : 0.012, top = p.back0 || 0.16;
    for (j = 0; j <= ny; j++) {
      var v = j / ny, s = v * L, w = lerp(p.w0, p.w1, v), zb = lerp(top, p.back || 0.34, Math.sqrt(v));
      for (i = 0; i <= nx; i++, k++) {
        var u = i / nx * 2 - 1, x = u * w, y = topY - s, z = torsoZ - zb + u * u * lerp(0.1, 0.11, v);
        x += Math.sin(t * 1.7 + v * 2.6) * 0.016 * v;
        z += Math.sin(t * 2.1 + v * 3.1 + u) * 0.014 * v - walk * v * v * 0.22;
        y += walk * v * v * 0.07;
        if (y < gy) { z -= (gy - y) * 0.9; y = gy + Math.sin(u * 3 + j) * 0.004; }
        pos.setXYZ(k, x, y, z);
      }
    }
    pos.needsUpdate = true; mesh.geometry.computeVertexNormals();
  }

  /* =====================================================================
     へっぽこを作る
     ===================================================================== */
  function create(opts) {
    opts = opts || {};
    sg();
    var h = { opts: opts, t: 0, faceName: 'normal', faceHold: 0, pose: opts.pose || null, walkAmt: 0, walkPh: 0, ev: null, evT: 0, nextEv: 3 + Math.random() * 3,
      blinkT: 2 + Math.random() * 2, blink: false, spinT: -1, hopT: -1, gear: {}, info: {}, lift: 0, liftNow: 0, equip: {}, calm: !!opts.calm };
    var root = h.root = new T.Group(); root.name = 'heppoko';
    var poseG = GR(root); poseG.userData.dyn = 1;
    var body = h.body = J(poseG, 0, 0, 0);
    GL.shadow(root, 0.34, 0.5);

    /* --- あし(少し 内また) --- */
    function leg(sd) {
      var lg = J(body, sd * 0.085, 0.4, 0);
      P(lg, 'cap', C.pants, [0, -0.15, 0], [0.13, 0.13, 0.13]);
      var bt = J(lg, 0, 0, 0);   // くつ(足の装備で かくす)
      P(bt, 'cyl', C.boot, [0, -0.27, 0], [0.078, 0.12, 0.078]);
      P(bt, 'sph', C.boot, [0, -0.335, 0.03], [0.096, 0.075, 0.135]);
      P(bt, 'torT', C.bootD, [0, -0.215, 0], [0.08, 0.08, 0.35], [PI / 2, 0, 0]);
      P(bt, 'boxS', C.bootD, [0, -0.405, 0.03], [0.17, 0.018, 0.25], null, { noInk: 1 });
      var ft = J(lg, 0, -0.33, 0.02);   // 足の装備を つける所
      lg.userData.boot = bt; lg.userData.foot = ft;
      return lg;
    }
    var legR = h.legR = leg(-1), legL = h.legL = leg(1);

    /* --- 体(服・ベルト・えり・金の蝶ネクタイ = お金持ちの子の しるし) --- */
    var torso = h.torso = J(body, 0, 0.4, 0);
    P(torso, SG.tunic, C.tunic, [0, 0, 0], [1, 1, 0.84]);
    P(torso, 'torT', C.trim, [0, -0.062, 0], [0.247, 0.247 * 0.84, 0.35], [PI / 2, 0, 0]);
    P(torso, 'cyl', C.belt, [0, 0.085, 0], [0.214, 0.055, 0.214 * 0.86]);
    P(torso, 'box', C.gold, [0, 0.085, 0.178], [0.075, 0.068, 0.03], null, { shiny: 1 });
    P(torso, 'box', C.belt, [0, 0.085, 0.19], [0.036, 0.03, 0.012]);
    P(torso, 'torT', C.white, [0, 0.382, 0.005], [0.115, 0.1, 0.7], [PI / 2 - 0.15, 0, 0]);
    P(torso, 'sph', C.gold, [-0.045, 0.37, 0.1], [0.045, 0.03, 0.02], [0, 0, 0.35], { shiny: 1 });
    P(torso, 'sph', C.gold, [0.045, 0.37, 0.1], [0.045, 0.03, 0.02], [0, 0, -0.35], { shiny: 1 });
    P(torso, 'sph', C.goldD, [0, 0.37, 0.108], [0.02, 0.02, 0.015]);
    /* マントを とめる 金の とめ具(かた) */
    P(torso, 'sph', C.gold, [-0.135, 0.345, 0.085], [0.034, 0.034, 0.018], [0.3, -0.5, 0], { shiny: 1 });
    P(torso, 'sph', C.gold, [0.135, 0.345, 0.085], [0.034, 0.034, 0.018], [0.3, 0.5, 0], { shiny: 1 });
    h.capeClasp = [];

    /* --- うで(そで は のびちぢみ する) --- */
    function arm(sd) {
      var a = J(torso, sd * 0.2, 0.305, 0);
      var sl = P(a, 'cap', C.tunic, [0, -0.1, 0], [0.122, 0.1, 0.122], null, { dyn: 1 });
      GL.ink(sl);
      var hand = J(a, 0, -0.235, 0);
      P(hand, 'sph', C.skin, [0, 0, 0], [0.066, 0.066, 0.066]);
      if (sd > 0) {   // ピースの 指(ピースの ポーズの ときだけ 見せる)
        var vv = J(hand, 0, 0, 0); vv.visible = false;
        P(vv, 'cap', C.skin, [-0.03, -0.095, 0.0], [0.04, 0.065, 0.04], [0, 0, 0.4]);
        P(vv, 'cap', C.skin, [0.03, -0.095, 0.0], [0.04, 0.065, 0.04], [0, 0, -0.4]);
        GL.bake(vv); a.userData.vsign = vv;
      }
      P(hand, 'sph', C.skin, [-sd * 0.045, 0.012, 0.03], [0.026, 0.034, 0.026], [0, 0, sd * 0.5]);   // おやゆび
      /* そでぐち(金の輪)は 手と いっしょに 動くので 手の中に 入れて 1つに まとめる(描く回数を へらす) */
      P(hand, 'torT', C.trim, [0, 0.045, 0], [0.066, 0.066, 0.3], [PI / 2, 0, 0]);
      a.userData.sleeve = sl; a.userData.hand = hand; a.userData.sd = sd;
      a.userData.sh = V(sd * 0.2, 0.305, 0);
      return a;
    }
    var armR = h.armR = arm(-1), armL = h.armL = arm(1);
    var shieldA = h.shieldA = J(armL, 0.07, -0.15, 0.02);   // 盾を つける所(左の前うで)

    /* --- 頭 --- */
    var neck = h.neck = J(torso, 0, 0.41, 0);
    var head = h.head = GR(neck, 0, 0.275, 0);
    var HS = [0.308, 0.292, 0.292];
    P(head, 'sphH', C.skin, [0, 0, 0], HS);
    P(head, 'sph', C.skin, [-0.298, -0.02, 0.0], [0.05, 0.068, 0.045]);   // 耳
    P(head, 'sph', C.skin, [0.298, -0.02, 0.0], [0.05, 0.068, 0.045]);
    /* 髪(茶色の マッシュルーム)。前髪が かぶとの下から のぞく */
    P(head, SG.hairCap, C.hair, [0, 0.0, -0.012], [0.316, 0.305, 0.31], [-0.5, 0, 0]);
    for (var b = -2; b <= 2; b++) {
      var ph = b * 0.3;
      /* 前髪の ふくらみは 髪の ふちに かさねて、おでこの 上を ぎざぎざに(かぶとを 上げたので 見える) */
      P(head, 'sph', b % 2 ? C.hairHi : C.hair, [Math.sin(ph) * 0.27, 0.11 - Math.abs(b) * 0.012, Math.cos(ph) * 0.252], [0.075, 0.058, 0.06], [0.5, ph, 0]);
    }
    P(head, 'sph', C.hair, [-0.275, 0.06, 0.06], [0.045, 0.09, 0.06], [0, 0, 0.12]);
    P(head, 'sph', C.hair, [0.275, 0.06, 0.06], [0.045, 0.09, 0.06], [0, 0, -0.12]);
    P(head, 'sph', C.hair, [0.0, 0.29, -0.08], [0.03, 0.07, 0.03], [-0.6, 0, 0.3]);   // アホ毛
    /* 顔の絵 */
    var fcv = document.createElement('canvas'); fcv.width = FW; fcv.height = FH;
    var fctx = fcv.getContext('2d'), ftex = new T.CanvasTexture(fcv); ftex.colorSpace = T.SRGBColorSpace; ftex.anisotropy = 4;
    var fmat = new T.MeshLambertMaterial({ map: ftex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    GL.polish(fmat, 0.06, 0);
    var face = new T.Mesh(SG.face, fmat); face.scale.set(HS[0] * 1.004, HS[1] * 1.004, HS[2] * 1.004); face.renderOrder = 2;
    face.userData.noInk = 1; face.userData.dyn = 1; face.userData.ownMat = 1; face.userData.tex = ftex; head.add(face);
    var hat = h.hat = J(head, 0, 0, 0);          // かぶりもの(ずれる)
    var faceSlot = h.faceSlot = J(head, 0, 0, 0); // かお の装備

    /* --- おさがりの かぶと(頭の装備が 無いとき) --- */
    var helm = h.helm = J(hat, 0, 0, 0);
    /* 2027-01 係E: 町の カメラ(ななめ上)からも 困り眉と 目が 見えるように、かぶとを 浅く(上へ・たいら気味)・つばを 細く。
       さらに ふだんは うしろへ 少し ずれている(HELM_BACK)。横に大きい「ぶかぶか」感は そのまま */
    var HY = 0.165;   // かぶとの 高さ(前の 0.1 より 上。まゆの 上に おでこが 少し 見える)
    P(helm, 'hemi', C.helm, [0, HY, -0.005], [0.35, 0.3, 0.356], null, { shiny: 1 });
    P(helm, 'torT', C.helmD, [0, HY + 0.004, -0.005], [0.346, 0.348, 0.4], [PI / 2, 0, 0], { shiny: 1 });
    P(helm, SG.crest, C.helmD, [0, HY, -0.005], [0.334, 0.296, 0.45], [0, PI / 2, 0], { shiny: 1 });
    P(helm, 'sph', C.gold, [0, HY + 0.11, 0.334], [0.05, 0.05, 0.024], [-0.45, 0, 0], { shiny: 1 });   // おでこの 金の しるし
    P(helm, 'sph', C.red, [0, HY + 0.113, 0.352], [0.024, 0.024, 0.013], [-0.45, 0, 0], { shiny: 1 });
    [-1, 1].forEach(function (sd) {   // 横の 小さな羽(勇者っぽさ)。つやを そろえて 1つに まとめる
      P(helm, 'cone', C.white, [sd * 0.34, HY + 0.13, -0.03], [0.05, 0.2, 0.022], [0, 0, -sd * 0.55], { shiny: 1 });
      P(helm, 'cone', C.white, [sd * 0.35, HY + 0.08, -0.07], [0.04, 0.15, 0.02], [0, 0, -sd * 0.95], { shiny: 1 });
    });
    helm.userData.slip = 1;

    /* --- 武器を にぎる所・おまもり・こし・体の装備 --- */
    var grip = h.grip = J(torso, 0, 0.16, 0.2);
    var charm = h.charm = J(torso, 0, 0.36, 0.118);
    var waistS = h.waistS = J(torso, 0, 0.085, 0);
    var bodyS = h.bodyS = J(torso, 0, 0, 0);
    var capeS = h.capeS = J(torso, 0, 0.32, -0.12);   // かたい マント(羽・パネル)を つける所

    /* 動かない所を まとめる(描く回数を へらす) */
    [body, torso, head, helm, legR.userData.boot, legL.userData.boot, armR.userData.hand, armL.userData.hand, legR, legL, armR, armL].forEach(function (g) { GL.bake(g); });

    /* --- 顔 --- */
    var faceKey = '';
    function paintFace() {
      var k = h.faceName + (h.blink ? '-b' : '');
      if (k === faceKey) return; faceKey = k;
      drawFace(fctx, h.faceName, h.blink, h.t); ftex.needsUpdate = true;
    }
    /* 表情を決める。秒を省くと ずっと(setFace(null) で もとの 自動に もどる) */
    h.setFace = function (name, hold) {
      if (!name) { h.faceHold = 0; return; }
      if (FACES.indexOf(name) < 0) name = 'normal';
      h.faceName = name; h.faceHold = hold == null ? 1e9 : hold; paintFace();
    };

    /* --- 装備 --- */
    var cape = null;
    function setCape(p) {
      if (cape) { GL.dispose(cape); cape = null; }
      if (p) { cape = makeCape(p); poseG.add(cape); }
    }
    function clearSlot(slot) {
      var g = h.gear[slot]; if (!g) return;
      (Array.isArray(g) ? g : [g]).forEach(function (o) { GL.dispose(o); });
      delete h.gear[slot]; delete h.info[slot];
    }
    function putSlot(slot, id) {
      clearSlot(slot);
      if (!id || !window.GEAR3D) return;
      var r = GEAR3D.make(id); if (!r) return;
      h.info[slot] = r;
      if (slot === 'feet') { legR.userData.foot.add(r.R); legL.userData.foot.add(r.L); h.gear[slot] = [r.R, r.L]; return; }
      if (slot === 'cape' && r.cape && !r.obj) { h.gear[slot] = null; return; }
      var par = { head: hat, face: faceSlot, body: bodyS, cape: capeS, waist: waistS, rhand: grip, charm: charm }[slot];
      if (slot === 'lhand') par = r.shield ? shieldA : armL.userData.hand;
      if (slot === 'ring') par = armL.userData.hand;
      if (par && r.obj) { par.add(r.obj); h.gear[slot] = r.obj; }
    }
    h.setEquip = function (eq) {
      eq = eq || {};
      var slots = ['head', 'face', 'body', 'cape', 'waist', 'feet', 'rhand', 'lhand', 'ring', 'charm'];
      slots.forEach(function (s) {
        var id = eq[s] || null;
        if (s === 'rhand' && !id && h.opts.toy) id = '__toy_sword';
        if (h.equip[s] === id && (h.gear[s] !== undefined || !id)) return;
        h.equip[s] = id; putSlot(s, id);
      });
      helm.visible = !h.equip.head;
      var fi = h.info.feet; legR.userData.boot.visible = legL.userData.boot.visible = !fi || !!fi.keepBoot;
      h.lift = fi && fi.lift || 0;
      var ci = h.info.cape;
      setCape(ci && ci.cape ? ci.cape : (ci ? null : { len: 1.0, w0: 0.19, w1: 0.32, tex: baseCapeTex(), back: 0.34 }));
      var hi = h.info.head; hat.userData.slip = !h.equip.head || (hi && hi.slip);
      var sv = (h.info.body && h.info.body.sleeve) || C.tunic;   // 体の装備に 合わせて そでの色も かえる
      [armR, armL].forEach(function (a) { a.userData.sleeve.material = GL.mat(sv); });
    };

    /* --- しぐさ --- */
    h.walk = function (k) { h.walkTarget = k || 0; };
    h.setPose = function (name) { h.pose = POSES.indexOf(name) >= 0 ? name : null; h.poseT = 0; };
    h.spin = function () { h.spinT = 0; };
    h.hop = function () { h.hopT = 0; };
    h.slip = function () { if (hat.userData.slip) { h.ev = 'slip'; h.evT = 0; } };
    h.stumble = function () { h.ev = 'stumble'; h.evT = 0; };
    h.look = function () { h.ev = 'look'; h.evT = 0; };
    h.walkTarget = 0;

    /* 部位の位置(world) */
    var ANCH = { head: [hat, V(0, 0.33, 0)], face: [head, V(0, 0, 0.3)], body: [torso, V(0, 0.2, 0.22)], cape: [torso, V(0, 0.15, -0.3)], waist: [torso, V(0, 0.085, 0.22)],
      rhand: [grip, V(0, 0.2, 0)], lhand: [shieldA, V(0.06, 0, 0.04)], ring: [armL.userData.hand, V(0, 0, 0.05)], charm: [charm, V(0, -0.06, 0.03)], feet: [legR.userData.foot, V(0.08, -0.02, 0.06)] };
    h.anchor = function (slot, out) {
      out = out || new T.Vector3(); var a = ANCH[slot]; if (!a) return out.set(0, 0.8, 0).applyMatrix4(root.matrixWorld);
      if (slot === 'lhand' && h.info.lhand && !h.info.lhand.shield) a = [armL.userData.hand, V(0, 0, 0.06)];
      root.updateMatrixWorld(true); return out.copy(a[1]).applyMatrix4(a[0].matrixWorld);
    };

    /* --- 腕を ねらった所へ(torso の中の点) --- */
    var tgtR = V(-0.2, 0.06, 0.05), tgtL = V(0.2, 0.06, 0.05), axisW = V(0, 1, 0.4), gripP = V(0, 0.16, 0.2);
    var curR = tgtR.clone(), curL = tgtL.clone(), curAx = axisW.clone(), curGrip = gripP.clone();
    function aim(a, tgt) {
      var sh = a.userData.sh; _a.subVectors(tgt, sh); var d = _a.length(); _a.normalize();
      a.quaternion.setFromUnitVectors(DOWN, _a);
      var dl = Math.max(0.17, Math.min(0.31, d));
      a.userData.hand.position.y = -dl;
      var ls = dl - 0.03; a.userData.sleeve.scale.set(0.122, Math.max(0.05, ls / 2), 0.122); a.userData.sleeve.position.y = -ls / 2 + 0.02;
    }
    function handPos(a) { return V(0, a.userData.hand.position.y, 0).applyQuaternion(a.quaternion).add(a.userData.sh); }

    /* --- 毎フレーム --- */
    var K = { lean: 0, twist: 0, sway: 0, hy: 0, hx: 0, hz: 0, by: 0, lRx: 0, rRx: 0, spread: 0.06 };
    h.update = function (dt) {
      dt = Math.min(dt || 0, 0.1); h.t += dt; var t = h.t, i;
      var sm = 1 - Math.exp(-dt * 11), smS = 1 - Math.exp(-dt * 5);
      h.walkAmt = lerp(h.walkAmt, h.walkTarget, 1 - Math.exp(-dt * 6));
      var wk = h.walkAmt, info = h.info, rI = info.rhand || {}, lI = info.lhand || {};
      var two = !!rI.two && !(lI && lI.held) && h.equip.rhand;
      var pose = h.pose;
      /* まばたき */
      h.blinkT -= dt; if (h.blinkT <= 0) { if (h.blink) { h.blink = false; h.blinkT = 2.2 + Math.random() * 2.6; } else { h.blink = true; h.blinkT = 0.11; } }
      /* 勝手な しぐさ(ふだん) */
      if (!h.calm && !pose && !h.ev) {
        h.nextEv -= dt;
        if (h.nextEv <= 0) {
          h.nextEv = 4.5 + Math.random() * 4.5;
          if (wk > 0.4) { if (Math.random() < 0.45) h.stumble(); }
          else { var r = Math.random(); if (r < 0.5 && hat.userData.slip) h.slip(); else h.look(); }
        }
      }
      /* いまの 形の目標(torso の中の点) */
      var face = 'normal', lean = -0.06, twist = 0, hx = 0.06, hy = 0, hz = 0, by = 0, lRx = 0, rRx = 0, spread = 0.06, yaw = 0;
      var tR, tL, ax, gp = null, useTwo = two, hatRx = 0.12, hatY = 0.03, hatZ = 0.13, hatX = 0.012;
      var hBack = helm.visible ? HELM_BACK : HELM_BACK * 0.6;   // かぶりものは ふだん うしろへ ずれている(町の ななめ上からも 顔が 見える)
      /* ふだん: 剣を 両手で 前に つき出して おっかなびっくり */
      var wob = Math.sin(t * 7.3) * 0.05 + Math.sin(t * 11.1) * 0.02;
      gp = V(-0.03, 0.04 + Math.sin(t * 2.1) * 0.01, 0.24);
      ax = V(-0.62 + wob, 1, 0.8).normalize();
      if (useTwo) { tR = gp.clone().addScaledVector(ax, 0.035); tL = gp.clone().addScaledVector(ax, -0.045); }
      else if (h.equip.rhand) { tR = V(-0.16, 0.08, 0.2); ax = V(-0.25 + wob, 1, 0.5).normalize(); }
      else { tR = V(-0.045, 0.04, 0.17); }   // 何も持たないときは 手を 前で もじもじ
      if (!tL) tL = lI.held ? V(0.19, 0.06, 0.16) : (h.equip.rhand ? V(0.17, 0.08, 0.13) : V(0.045, 0.04, 0.17));
      if (!h.equip.rhand) { var mj = Math.sin(t * 3.2) * 0.012; tR.x += mj; tL.x += mj; }
      /* 少し そわそわ */
      yaw = Math.sin(t * 0.55) * 0.18 + Math.sin(t * 1.3) * 0.05; hz = Math.sin(t * 0.8) * 0.04;
      var swayX = Math.sin(t * 0.9) * 0.012;
      /* 歩く */
      if (wk > 0.01) {
        h.walkPh += dt * 9.5 * Math.max(0.35, wk);
        var s = Math.sin(h.walkPh);
        lRx = s * 0.65 * wk; rRx = -s * 0.65 * wk; by += Math.abs(Math.cos(h.walkPh)) * 0.035 * wk; twist = s * 0.08 * wk; lean += 0.05 * wk;
        if (!useTwo && !h.equip.rhand) { tR = V(-0.19, 0.05, s * 0.12 * wk + 0.03); tL = V(0.19, 0.05, -s * 0.12 * wk + 0.03); }
        else if (!useTwo) { tL = V(0.19, 0.05, -s * 0.12 * wk + 0.03); }
        yaw *= 1 - wk;
      }
      /* ポーズ */
      if (pose) {
        h.poseT = (h.poseT || 0) + dt; var pt = h.poseT;
        useTwo = false; yaw = 0; hz = 0; swayX = 0; lRx = rRx = 0;
        if (pose === 'normal') { face = 'nikkori'; useTwo = two; if (!two) { tR = V(-0.2, 0.07, 0.16); tL = V(0.2, 0.06, 0.12); } lean = -0.02; }
        else if (pose === 'hero') { face = 'doya'; tR = V(-0.36, 0.6, 0.12); ax = V(-0.55, 1, 0.25).normalize(); tL = V(0.26, 0.03, 0.02); lean = -0.1; hx = -0.08; spread = 0.16; }
        else if (pose === 'peace') { face = 'nikkori'; tR = V(-0.25, -0.02, 0.1); ax = V(-0.3, -0.35, 1).normalize(); tL = V(0.33, 0.47, 0.2); hz = -0.12; }
        else if (pose === 'smug') { face = 'doya'; tR = V(-0.19, 0.38, 0.1); ax = V(0.1, 0.35, -1).normalize(); tL = V(0.25, 0.04, 0.03); lean = -0.16; hx = -0.14; twist = 0.15; spread = 0.1; lRx = -0.15; }
        else if (pose === 'jump') { face = 'yatta'; tR = V(-0.28, 0.72, 0.05); ax = V(-0.2, 1, 0.1).normalize(); tL = V(0.28, 0.72, 0.05); var jp = Math.abs(Math.sin(pt * 3.6)); by = jp * 0.26; lRx = rRx = -0.5 * jp; }
        else if (pose === 'money') { face = 'nikkori'; tR = V(-0.32, 0.6, 0.15); ax = V(-0.4, 1, 0.3).normalize(); tL = V(0.32, 0.6, 0.15); by = Math.abs(Math.sin(pt * 3)) * 0.05; }
        else if (pose === 'sleep') { face = 'sleep'; tR = V(-0.22, 0.02, 0.12); ax = V(0, -0.4, 1).normalize(); tL = V(0.12, 0.1, 0.2); hx = 0.1; }
        if (pose !== 'normal' || !two) gp = null;
      }
      /* できごと(かぶとが ずれる・つまずく・きょろきょろ) */
      if (h.ev) {
        h.evT += dt; var e = h.evT;
        if (h.ev === 'slip') {
          var down = ease(seg(e, 0, 0.22)) * (1 - ease(seg(e, 1.05, 1.35)));
          hatRx = lerp(0.12, 0.36 + hBack, down); hatY = lerp(0.03, -0.14, down); hatZ = lerp(0.13, 0.06, down);
          face = e < 1.3 ? 'bikkuri' : 'komari';
          var push = ease(seg(e, 0.7, 0.95)) * (1 - ease(seg(e, 1.45, 1.75)));
          if (push > 0) { tL = tL.clone().lerp(V(0.06, 0.66, 0.2), push); if (useTwo) useTwo = push < 0.2; }
          if (e < 0.7) { hz += Math.sin(e * 40) * 0.03 * (1 - e); }
          if (e > 2.6) h.ev = null;
        } else if (h.ev === 'stumble') {
          var f1 = ease(seg(e, 0, 0.18)) * (1 - ease(seg(e, 0.35, 0.75)));
          lean += 0.55 * f1; by -= 0.05 * f1; rRx = lerp(rRx, -0.7, f1); lRx = lerp(lRx, 0.35, f1);
          tR = tR.clone().lerp(V(-0.32, 0.55, 0.2), f1); tL = tL.clone().lerp(V(0.32, 0.55, 0.2), f1); if (f1 > 0.2) useTwo = false;
          face = e < 0.5 ? 'bikkuri' : 'komari';
          if (e > 0.75 && e < 1.0) by += Math.sin(seg(e, 0.75, 1.0) * PI) * 0.05;
          if (e > 2.2) h.ev = null;
        } else if (h.ev === 'look') {
          var lk = Math.sin(seg(e, 0, 2.4) * PI * 2);
          yaw = lk * 0.55; face = e > 0.4 && e < 2.0 ? 'komari' : 'normal';
          if (e > 2.5) h.ev = null;
        }
      }
      if (h.faceHold > 0) { h.faceHold -= dt; face = h.faceName; }
      else if (h.faceName !== face) h.faceName = face;
      paintFace();
      /* くるっと回る・ぴょん */
      var spinY = 0, hopY = 0;
      if (h.spinT >= 0) { h.spinT += dt; var sk = seg(h.spinT, 0, 0.6); spinY = (1 - Math.pow(1 - sk, 3)) * PI * 2; hopY += Math.sin(sk * PI) * 0.12; if (sk >= 1) { h.spinT = -1; spinY = 0; } }
      if (h.hopT >= 0) { h.hopT += dt; var hk = seg(h.hopT, 0, 0.42); hopY += Math.sin(hk * PI) * 0.16; if (hk >= 1) h.hopT = -1; }
      /* なめらかに 近づける */
      curR.lerp(tR, sm); curL.lerp(tL, sm); curAx.lerp(ax, sm).normalize();
      K.lean = lerp(K.lean, lean, sm); K.twist = lerp(K.twist, twist, sm); K.hy = lerp(K.hy, yaw, smS); K.hx = lerp(K.hx, hx, sm); K.hz = lerp(K.hz, hz, sm);
      K.by = lerp(K.by, by, pose === 'jump' || wk > 0.05 ? 1 : sm); K.lRx = lerp(K.lRx, lRx, pose === 'jump' || wk > 0.05 ? 1 : sm); K.rRx = lerp(K.rRx, rRx, pose === 'jump' || wk > 0.05 ? 1 : sm); K.spread = lerp(K.spread, spread, sm);
      h.liftNow = lerp(h.liftNow, h.lift, sm);
      /* 組み立て */
      var breath = Math.sin(t * 2.3) * 0.006;
      body.position.set(swayX, K.by + hopY + breath + h.liftNow, 0); body.rotation.y = spinY;
      torso.rotation.set(K.lean, K.twist, -swayX * 1.5);
      neck.rotation.set(K.hx, K.hy, K.hz);
      legR.rotation.set(K.rRx, 0.16, -K.spread); legL.rotation.set(K.lRx, -0.16, K.spread);
      hat.rotation.set(hatRx - 0.12 - hBack, 0, hatZ); hat.position.set(hatX, hatY - 0.03, 0);
      /* 寝ポーズ: 横に ころがる */
      if (pose === 'sleep') { poseG.rotation.z = lerp(poseG.rotation.z, PI / 2, sm); poseG.position.set(0.62, 0.26, 0); }
      else { poseG.rotation.z = lerp(poseG.rotation.z, 0, sm); poseG.position.set(0, 0, 0); }
      /* 腕と 武器 */
      if (useTwo && gp) {
        curGrip.lerp(gp, sm);
        aim(armR, curGrip.clone().addScaledVector(curAx, 0.035)); aim(armL, curGrip.clone().addScaledVector(curAx, -0.05));
        grip.position.copy(curGrip);
      } else {
        aim(armR, curR); aim(armL, curL);
        grip.position.copy(handPos(armR)); curGrip.copy(grip.position);
      }
      orient(grip, curAx, pose === 'smug' ? V(0, 1, 0) : FWD);
      armL.userData.vsign.visible = pose === 'peace' && h.poseT > 0.15;
      /* おまもりは ぶらぶら */
      charm.rotation.set(-K.lean + Math.sin(t * 2.4) * 0.08 * (0.3 + wk), 0, Math.sin(t * 1.9) * 0.1 * (0.3 + wk));
      /* マント */
      if (cape) updateCape(cape, 0.4 + body.position.y + 0.37 * Math.cos(K.lean), body.position.z - 0.345 * Math.sin(K.lean) * 0.5, t, Math.max(wk, pose === 'jump' ? 0.5 : 0), pose === 'sleep');
      /* 装備の動き(光る・色が変わる など) */
      for (var sl in h.info) { var inf = h.info[sl]; if (inf && inf.tick) inf.tick(t, dt, h); }
    };

    h.dispose = function () { setCape(null); for (var s in h.gear) clearSlot(s); GL.dispose(root); fmat.dispose(); ftex.dispose(); };

    h.setEquip(opts.equip || {});
    if (opts.face) h.setFace(opts.face); else { h.faceName = 'normal'; paintFace(); }
    h.update(0.016);
    return h;
  }

  HERO3D = { create: create, FACES: FACES, POSES: POSES, drawFace: drawFace, COL: C };

  /* =====================================================================
     試す印(たしかめ用。ふつうに遊ぶときは 出ない)
       #noinstall&gltest=hero  … へっぽこだけを 回して見る(表情と しぐさを 順に)
            &face=komari &pose=hero &eq=legend_sword,hero_shield &rot=30(度) &t=2(時間を止める) &zoom=face|body &walk=1 &ev=slip|stumble|look &toy=1
       #noinstall&gltest=gear  … 右手の武器を ならべて見る。&slot=head など ほかの部位は へっぽこに つけて ならべる &page=2
     ===================================================================== */
  var HS = location.hash || '';
  function prm(k) { var m = new RegExp('[#&]' + k + '=([^&]*)').exec(HS); return m ? decodeURIComponent(m[1]) : null; }
  var mode = prm('gltest');
  if (!mode) return;
  function stage(scene, r) {
    GL.lights(scene);
    scene.background = new T.Color('#fff6e6');
    P(scene, 'cyl', '#ffe7b8', [0, -0.03, 0], [r || 1.2, 0.06, r || 1.2]);
    GL.ink(P(scene, 'cyl', '#ffd84d', [0, -0.05, 0], [(r || 1.2) + 0.06, 0.04, (r || 1.2) + 0.06]));
  }
  var labels = [], info = '';
  if (mode === 'hero') {
    var sc = new T.Scene(); stage(sc);
    var cam = new T.PerspectiveCamera(30, 1, 0.1, 50);
    var eq = {}; (prm('eq') || '').split(',').forEach(function (id) { var it = id && (typeof ITEMS !== 'undefined') && ITEMS[id]; if (it) eq[it.slot] = id; });
    var tFix = prm('t'), hero = create({ equip: eq, toy: prm('toy') === '1', calm: tFix != null || !!prm('face') || !!prm('pose') });
    sc.add(hero.root);
    if (prm('face')) hero.setFace(prm('face'));
    if (prm('pose')) hero.setPose(prm('pose'));
    if (prm('walk')) hero.walk(1);
    var rot = prm('rot') != null ? +prm('rot') * PI / 180 : null, zoom = prm('zoom');
    if (zoom === 'face') { cam.position.set(0, 1.12, 2.1); cam.lookAt(0, 1.1, 0); }
    else if (zoom === 'town') { cam.position.set(0, 3.59, 0.845); cam.lookAt(0, 0.97, -0.61); }        // 町の カメラと 同じ角度で 顔を 大写し(人形は 町と同じく うしろへ 傾ける)
    else if (zoom === 'townfull') { cam.position.set(0, 0.62 + 6.1 * 0.875, -0.33 + 6.1 * 0.485); cam.lookAt(0, 0.62, -0.33); }
    else if (zoom === 'body') { cam.position.set(0, 0.95, 3.2); cam.lookAt(0, 0.8, 0); }
    else { cam.position.set(0, 1.35, 5.2); cam.lookAt(0, 0.72, 0); }
    var seq = ['normal', 'komari', 'bikkuri', 'nikkori', 'doya', 'nakisou', 'yatta', 'sleep'], acts = ['slip', 'walk', 'stumble', 'hero', 'peace', 'smug', 'jump', 'money', 'sleep', 'look'];
    var clock = 0, step = -1;
    GL.view('gltest', { scenes: ['gltest'], scene: sc, camera: cam, fov: 30, update: function (dt) {
      if (prm('ev') && !hero._evd) { hero._evd = 1; hero.ev = null; hero[prm('ev')](); }
      if (tFix != null) { if (clock === 0) { clock = 1; var n = Math.round(+tFix / 0.016); for (var i = 0; i < n; i++) hero.update(0.016); } }
      else hero.update(dt);
      if (zoom === 'town' || zoom === 'townfull') hero.root.rotation.x = -0.36 * 1.55;   // town3d.js の LEAN × 1.55 と同じ
      if (rot != null) hero.root.rotation.y = rot;
      else if (!prm('face') && !prm('pose') && !prm('ev') && !prm('walk') && tFix == null) {
        hero.root.rotation.y = Math.sin(G.t * 0.5) * 0.9;
        var k = Math.floor(G.t / 2.6);
        if (k !== step) {
          step = k; var a = acts[k % acts.length];
          hero.setPose(null); hero.walk(0); hero.setFace(null); hero.ev = null;
          if (a === 'walk') hero.walk(1); else if (a === 'slip' || a === 'stumble' || a === 'look') { if (a === 'stumble') hero.walk(1); hero[a](); }
          else hero.setPose(a);
          info = a;
        }
      }
    } });
    SCENES.gltest = { enter: function () { if (window.HUD) HUD.hide(); }, draw: function () {
      txt('へっぽこ 3D ' + (info ? '(' + info + ')' : ''), 195, 40, 18, '#5a3d2b', 'center', 900, null);
      txt(GL.info.fps + 'fps  描く回数 ' + GL.info.calls + '  三角 ' + GL.info.tris + '  画質 ' + GL.Q.lvl, 195, 760, 13, '#8a6a50', 'center', 800, null);
    } };
    window.__hero = hero;
  } else if (mode === 'gear') {
    var slot = prm('slot') || 'rhand', page = +(prm('page') || 1);
    var ids = DATA.ITEMS.filter(function (i) { return i.slot === slot; }).sort(function (a, b) { return a.price - b.price; }).map(function (i) { return i.id; });
    if (slot === 'rhand') ids.unshift('__toy_sword');
    ids = ids.slice((page - 1) * 12, page * 12);
    var sc2 = new T.Scene(); GL.lights(sc2); sc2.background = new T.Color('#fff6e6');
    var cam2 = new T.PerspectiveCamera(30, 1, 0.1, 80), objs = [];
    var cols = 3, rows = Math.ceil(ids.length / cols), gx = slot === 'rhand' ? 0.62 : 0.8, gy = slot === 'rhand' ? 0.95 : 1.12;
    ids.forEach(function (id, i) {
      var cx = (i % cols - (cols - 1) / 2) * gx, cy = -(Math.floor(i / cols) - (rows - 1) / 2) * gy;
      var o;
      if (slot === 'rhand') {
        var r = GEAR3D.make(id); o = { root: GR(sc2, cx, cy - 0.3, 0), r: r, id: id }; o.root.add(r.obj); o.root.rotation.z = 0.25;
      } else {
        var e = {}; e[slot] = id; var h2 = create({ equip: e, calm: true }); h2.root.position.set(cx, cy - (slot === 'feet' || slot === 'cape' ? 0.75 : 1.0), 0); h2.root.scale.setScalar(0.56); sc2.add(h2.root); o = { hero: h2, id: id, root: h2.root };
      }
      objs.push(o);
    });
    cam2.position.set(0, 0, 9.5); cam2.lookAt(0, 0, 0);
    GL.view('gltest', { scenes: ['gltest'], scene: sc2, camera: cam2, fov: 30, update: function (dt) {
      objs.forEach(function (o, i) {
        if (o.r) { o.root.rotation.y = Math.sin(G.t * 0.7 + i) * 0.6; if (o.r.tick) o.r.tick(G.t, dt); }
        else { o.hero.update(dt); o.root.rotation.y = (slot === 'cape' ? PI * 0.82 : (slot === 'lhand' || slot === 'ring') ? -0.7 : 0) + Math.sin(G.t * 0.6 + i) * 0.3; }
      });
    } });
    SCENES.gltest = { enter: function () { if (window.HUD) HUD.hide(); }, draw: function () {
      objs.forEach(function (o) {
        var p = GL.toScreen(new T.Vector3(o.root.position.x, o.root.position.y - (o.r ? 0.22 : 0.08), 0));
        var it = ITEMS[o.id]; txt(it ? it.name : 'おもちゃの剣', p.x, p.y, 11, '#5a3d2b', 'center', 900, '#fff6e6');
      });
      txt('装備の3D: ' + slot + ' ' + page, 195, 30, 16, '#5a3d2b', 'center', 900, null);
      txt(GL.info.fps + 'fps  描く回数 ' + GL.info.calls + '  三角 ' + GL.info.tris, 195, 764, 12, '#8a6a50', 'center', 800, null);
    } };
  }
  setTimeout(function () { go('gltest'); }, 0);
});
