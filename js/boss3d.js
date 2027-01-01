'use strict';
/* =====================================================================
   大魔王ドドンガ・ヤミマックス三世(3D)と 技の光・煙(boss3d.js)。three が読めたときだけ動く(GL.def)。
   4段階:
     0 よゆう … ガウンと スリッパの 小太りの おじさん魔王。マグカップと 魔界新聞。くるりん ひげ
     1 いらいら … 少し大きく。ツノが のびる。マントを はおる(なおす)。スリッパが 片方 とんだ
     2 あせり … 体が 大きく・むきむき。コウモリの 羽。ツメ。ガウンは ぼろぼろ
     3 ほんき … 本物の 竜悪魔。大きな 羽・長い ツノ・竜の 口・光る目・せなかの とげ・長い しっぽ。
                でも 小さな 王冠と「三世」の ねふだ だけは 残っていて 笑える
   使い方:
     var b = BOSS3D.create({ fx: FX3D.create(scene) });  scene.add(b.root);  毎フレーム b.update(dt)
     b.setPhase(0〜3) / b.morph(段階, 秒) / b.setMood('angry' など) / b.act('claw'|'stomp'|'tail'|'wave'|'breath'|'heal'|'charge'|'big'|'meteor'|'brag'|'taunt'|'cry'|'sleep'|'roar')
     b.hurt(0〜1) / b.die() / b.anchor('head'|'mouth'|'chest'|'handR'|'handL'|'feet', Vector3) / b.height()
   大きさ: 足の裏が y=0。段階0 で 高さ 約 2.4(ツノ・王冠まで)。前は +Z
   FX3D(技の光・煙): 粒(Points 1つで まとめて描く)+ 輪・三日月・いなずま・光の柱(少しだけ)
   ===================================================================== */
var BOSS3D = null, FX3D = null;
GL.def(function (THREE) {
  var T = THREE, P = GL.part, J = GL.joint, GR = GL.grp, PI = Math.PI;
  function V(x, y, z) { return new T.Vector3(x, y, z); }
  function ease(x) { return x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x); }
  function seg(t, a, b) { return t <= a ? 0 : t >= b ? 1 : (t - a) / (b - a); }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function bump(t, a, b) { return Math.sin(seg(t, a, b) * PI); }   // a〜b で 0→1→0

  /* =====================================================================
     FX3D: 技の光・煙
     ===================================================================== */
  var PTEX = {};
  function ptex(kind) {   // 粒の絵(白。色は 頂点の色で つける)
    if (PTEX[kind]) return PTEX[kind];
    var t = GL.canvasTex(64, 64, function (c, w, h) {
      var g;
      if (kind === 'smoke') {
        g = c.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.55, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g; c.beginPath(); c.arc(32, 32, 31, 0, PI * 2); c.fill();
      } else if (kind === 'star') {
        c.fillStyle = '#fff'; c.beginPath();
        for (var i = 0; i < 8; i++) { var a = i * PI / 4, r = i % 2 ? 9 : 30; c.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); }
        c.closePath(); c.fill();
        g = c.createRadialGradient(32, 32, 0, 32, 32, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64);
      } else if (kind === 'z') {
        c.font = '900 50px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 8; c.strokeStyle = '#fff'; c.strokeText('Z', 32, 34); c.fillStyle = '#fff'; c.fillText('Z', 32, 34);
      } else {   // glow
        g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g; c.fillRect(0, 0, 64, 64);
      }
    });
    t.userData.shared = true; PTEX[kind] = t; return t;
  }
  /* 粒の材質: 大きさは 画面の高さに 合わせる(uScale)。色・すけ具合は 粒ごと */
  function pointsMat(kind, add) {
    var m = new T.ShaderMaterial({
      uniforms: { uTex: { value: ptex(kind) }, uScale: { value: 400 } },
      vertexShader: 'attribute float size; attribute vec4 col; varying vec4 vC; uniform float uScale;\n' +
        'void main(){ vC = col; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * uScale / max(0.1, -mv.z); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform sampler2D uTex; varying vec4 vC;\n' +
        'void main(){ vec4 t = texture2D(uTex, gl_PointCoord); gl_FragColor = vec4(vC.rgb, vC.a * t.a); if (gl_FragColor.a < 0.01) discard; }',
      transparent: true, depthWrite: false, blending: add ? T.AdditiveBlending : T.NormalBlending
    });
    m.toneMapped = false;
    return m;
  }
  function Pool(scene, kind, add, max) {
    var geo = new T.BufferGeometry(), pos = new Float32Array(max * 3), col = new Float32Array(max * 4), size = new Float32Array(max);
    geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('col', new T.BufferAttribute(col, 4)); geo.setAttribute('size', new T.BufferAttribute(size, 1));
    geo.setDrawRange(0, 0);
    var mat = pointsMat(kind, add), pts = new T.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = add ? 8 : 7; pts.userData.ownGeo = 1; pts.userData.ownMat = 1;
    scene.add(pts);
    return { pts: pts, geo: geo, mat: mat, pos: pos, col: col, size: size, max: max, list: [] };
  }
  var _c = new T.Color();
  FX3D = {
    create: function (scene) {
      var fx = { scene: scene, t: 0 };
      var pools = { glow: Pool(scene, 'glow', true, 260), smoke: Pool(scene, 'smoke', false, 140), star: Pool(scene, 'star', true, 60), z: Pool(scene, 'z', false, 12) };
      fx.pools = pools;
      /* 粒を1つ足す: o = { p:[x,y,z] か Vector3, v:[vx,vy,vz], g:重さ, col, a, s:大きさ, s1:終わりの大きさ, life, drag, kind } */
      fx.add = function (o) {
        var pl = pools[o.kind || 'glow']; if (pl.list.length >= pl.max) pl.list.shift();
        var p = o.p.isVector3 ? [o.p.x, o.p.y, o.p.z] : o.p.slice();
        _c.set(o.col || '#fff');
        pl.list.push({ p: p, v: o.v ? o.v.slice() : [0, 0, 0], g: o.g || 0, r: _c.r, gg: _c.g, b: _c.b, a: o.a == null ? 1 : o.a, s: o.s || 0.3, s1: o.s1 == null ? (o.s || 0.3) : o.s1, life: o.life || 0.8, t: 0, drag: o.drag || 0, fade: o.fade || 0.3, delay: o.delay || 0 });
      };
      function rv(s) { return (Math.random() * 2 - 1) * s; }
      /* はじける 光 */
      fx.burst = function (p, col, n, speed, size, life, up) {
        for (var i = 0; i < n; i++) {
          var a = Math.random() * PI * 2, e = Math.random() * PI - PI / 2, sp = speed * (0.4 + Math.random() * 0.8);
          fx.add({ p: p, v: [Math.cos(a) * Math.cos(e) * sp, Math.abs(Math.sin(e)) * sp * (up == null ? 1 : up) + (up ? speed * 0.3 : 0), Math.sin(a) * Math.cos(e) * sp * 0.6], g: -speed * 0.9, col: col, s: size * (0.6 + Math.random() * 0.6), s1: 0, life: life * (0.6 + Math.random() * 0.6), drag: 1.5 });
        }
      };
      fx.stars = function (p, col, n, speed, size) {
        for (var i = 0; i < n; i++) { var a = Math.random() * PI * 2; fx.add({ kind: 'star', p: p, v: [Math.cos(a) * speed, speed * (0.5 + Math.random()), Math.sin(a) * speed * 0.4], g: -speed * 1.6, col: col, s: size, s1: size * 0.4, life: 0.9 + Math.random() * 0.4, drag: 0.8 }); }
      };
      /* けむり(ふわっと ふくらんで 上がる) */
      fx.puff = function (p, col, n, spread, size, life, rise, a) {
        for (var i = 0; i < n; i++) {
          fx.add({ kind: 'smoke', p: [p.x + rv(spread), p.y + rv(spread * 0.4), p.z + rv(spread * 0.6)], v: [rv(spread * 0.8), (rise == null ? 0.6 : rise) * (0.5 + Math.random()), rv(spread * 0.4)],
            col: col, a: (a == null ? 0.85 : a), s: size * (0.5 + Math.random() * 0.5), s1: size * (1.4 + Math.random() * 0.6), life: life * (0.7 + Math.random() * 0.5), drag: 1.2, fade: 0.6, delay: Math.random() * 0.12 });
        }
      };
      /* 光の玉が 飛ぶ(うしろに 光の尾)。着いたら onHit */
      var shots = [];
      fx.shot = function (from, to, col, size, time, arc, onHit) { shots.push({ a: from.clone(), b: to.clone(), col: col, s: size, T: time, t: 0, arc: arc || 0, hit: onHit, last: from.clone() }); };
      /* メッシュの飾り(輪・三日月・いなずま・光の柱)。少ない数で 使い回す */
      var meshes = [];
      function ringTex() { return GL.softTex('ring'); }
      var CRES = null;
      function cresTex() {
        if (CRES) return CRES;
        CRES = GL.canvasTex(256, 128, function (c, w, h) {
          var g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.35, 'rgba(255,255,255,.9)'); g.addColorStop(0.7, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
          c.fillStyle = g; c.beginPath(); c.moveTo(0, 110); c.quadraticCurveTo(128, -40, 256, 110); c.quadraticCurveTo(128, 30, 0, 110); c.closePath(); c.fill();
        }); CRES.userData.shared = true; return CRES;
      }
      function addMesh(geo, tex, col, opt) {
        var m = new T.Mesh(geo, new T.MeshBasicMaterial({ map: tex || null, color: col, transparent: true, opacity: 1, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false }));
        m.userData.ownMat = 1; m.renderOrder = 9; m.frustumCulled = false; scene.add(m);
        var o = { m: m, t: 0, life: opt.life || 0.6, upd: opt.upd, a0: opt.a == null ? 1 : opt.a };
        meshes.push(o); return o;
      }
      /* 地面の輪(ドーン!) */
      fx.ring = function (p, col, r0, r1, life, y) {
        var o = addMesh(GL.geo.plane, ringTex(), col, { life: life || 0.6, a: 0.95 });
        o.m.rotation.x = -PI / 2; o.m.position.set(p.x, (y == null ? p.y : y) + 0.03, p.z);
        o.upd = function (k) { var r = lerp(r0, r1, 1 - Math.pow(1 - k, 2.2)); o.m.scale.set(r * 2, r * 2, 1); o.m.material.opacity = o.a0 * (1 - k); };
        o.upd(0); return o;
      };
      /* カメラを向く 輪(光が ひろがる) */
      fx.ringV = function (p, col, r0, r1, life, cam) {
        var o = addMesh(GL.geo.plane, ringTex(), col, { life: life || 0.5, a: 0.9 });
        o.m.position.copy(p); if (cam) o.m.quaternion.copy(cam.quaternion);
        o.upd = function (k) { var r = lerp(r0, r1, 1 - Math.pow(1 - k, 2)); o.m.scale.set(r * 2, r * 2, 1); o.m.material.opacity = o.a0 * (1 - k); };
        o.upd(0); return o;
      };
      /* 三日月の 切りつけ */
      fx.slash = function (p, col, size, rotZ, life, cam) {
        var o = addMesh(GL.geo.plane, cresTex(), col, { life: life || 0.35, a: 1 });
        o.m.position.copy(p); if (cam) o.m.quaternion.copy(cam.quaternion); o.m.rotateZ(rotZ || 0);
        o.upd = function (k) { var s = size * (0.6 + 0.6 * ease(k * 2)); o.m.scale.set(s * 2, s, 1); o.m.material.opacity = (k < 0.5 ? 1 : 1 - (k - 0.5) * 2) * o.a0; };
        o.upd(0); return o;
      };
      /* いなずま(ギザギザの 帯。カメラの方を 向く平面で) */
      fx.bolt = function (a, b, col, width, life) {
        var n = 9, pts = [], i, dir = b.clone().sub(a), len = dir.length();
        var side = V(-dir.y, dir.x, 0).normalize();
        for (i = 0; i <= n; i++) { var k = i / n, q = a.clone().addScaledVector(dir, k); if (i > 0 && i < n) q.addScaledVector(side, (Math.random() * 2 - 1) * len * 0.09); pts.push(q); }
        var P2 = new Float32Array((n + 1) * 2 * 3), idx = [];
        for (i = 0; i <= n; i++) {
          var w = width * (i === 0 || i === n ? 0.3 : 1);
          P2.set([pts[i].x + side.x * w, pts[i].y + side.y * w, pts[i].z, pts[i].x - side.x * w, pts[i].y - side.y * w, pts[i].z], i * 6);
          if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
        }
        var g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P2, 3)); g.setIndex(idx);
        var o = addMesh(g, null, col, { life: life || 0.3, a: 1 }); o.m.userData.ownGeo = 1;
        o.upd = function (k) { o.m.material.opacity = (Math.floor(k * 12) % 2 ? 0.5 : 1) * (1 - k); };
        var o2 = addMesh(g, null, '#ffffff', { life: life || 0.3 }); o2.m.scale.set(1, 1, 1);
        o2.upd = function (k) { o2.m.material.opacity = 0.9 * (1 - k); };
        o2.m.renderOrder = 10;
        // 芯(白)は 細く: 同じ形を 少し 縮める代わりに 頂点を 寄せた コピー
        var P3 = P2.slice(); for (i = 0; i <= n; i++) { var cx = (P3[i * 6] + P3[i * 6 + 3]) / 2, cy = (P3[i * 6 + 1] + P3[i * 6 + 4]) / 2; P3[i * 6] = lerp(P3[i * 6], cx, 0.7); P3[i * 6 + 3] = lerp(P3[i * 6 + 3], cx, 0.7); P3[i * 6 + 1] = lerp(P3[i * 6 + 1], cy, 0.7); P3[i * 6 + 4] = lerp(P3[i * 6 + 4], cy, 0.7); }
        var g3 = new T.BufferGeometry(); g3.setAttribute('position', new T.BufferAttribute(P3, 3)); g3.setIndex(idx); o2.m.geometry = g3; o2.m.userData.ownGeo = 1;
        return o;
      };
      /* 光の柱(上から 下へ) */
      fx.pillar = function (p, col, r, h, life) {
        var o = addMesh(GL.geo.cyl, GL.softTex('beam'), col, { life: life || 0.8, a: 0.8 });
        o.m.material.map = null; o.m.position.set(p.x, p.y + h / 2, p.z);
        o.upd = function (k) { var w = r * (k < 0.2 ? k / 0.2 : 1 - (k - 0.2) / 0.8 * 0.7); o.m.scale.set(w, h, w); o.m.material.opacity = o.a0 * (1 - k) * 0.6; };
        o.upd(0); return o;
      };
      /* 大きな光(画面いっぱいの ピカッ) */
      fx.flash = function (p, col, size, life) {
        var sp = new T.Sprite(new T.SpriteMaterial({ map: GL.softTex('glow'), color: col, transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }));
        sp.position.copy(p); sp.renderOrder = 11; sp.userData.ownMat = 1; scene.add(sp);
        var o = { m: sp, t: 0, life: life || 0.4, a0: 1 };
        o.upd = function (k) { var s = size * (0.5 + 0.8 * Math.sqrt(k)); sp.scale.set(s, s, 1); sp.material.opacity = (1 - k) * (1 - k); };
        o.upd(0); meshes.push(o); return o;
      };
      fx.clear = function () {
        meshes.forEach(function (o) { GL.dispose(o.m); }); meshes.length = 0; shots.length = 0;
        for (var k in pools) pools[k].list.length = 0;
      };
      var _v = new T.Vector3(), _s = new T.Vector2();
      fx.update = function (dt, cam) {
        fx.t += dt;
        /* 粒の大きさ: 画面の高さ(描く画素)と カメラの画角から */
        if (cam && GL.renderer) {
          GL.renderer.getDrawingBufferSize(_s);
          var sc = _s.y / (2 * Math.tan(cam.fov * PI / 360));
          for (var k in pools) pools[k].mat.uniforms.uScale.value = sc;
        }
        /* 飛ぶ玉 */
        for (var i = shots.length - 1; i >= 0; i--) {
          var s = shots[i]; s.t += dt; var u = Math.min(1, s.t / s.T);
          _v.copy(s.a).lerp(s.b, u); _v.y += Math.sin(u * PI) * s.arc;
          fx.add({ p: _v, col: s.col, s: s.s, s1: s.s * 0.2, life: 0.25 });
          fx.add({ p: _v, col: '#ffffff', s: s.s * 0.5, s1: 0, life: 0.12 });
          if (Math.random() < 0.6) fx.add({ p: _v, v: [(Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, 0], col: s.col, s: s.s * 0.35, s1: 0, life: 0.4, drag: 2 });
          if (u >= 1) { shots.splice(i, 1); if (s.hit) { try { s.hit(s.b); } catch (e) {} } }
        }
        /* 粒 */
        for (var key in pools) {
          var pl = pools[key], L = pl.list, n = 0;
          for (var j = L.length - 1; j >= 0; j--) { var q = L[j]; if (q.delay > 0) { q.delay -= dt; continue; } q.t += dt; if (q.t >= q.life) L.splice(j, 1); }
          for (j = 0; j < L.length && n < pl.max; j++) {
            q = L[j]; if (q.delay > 0) continue;
            var dr = Math.exp(-q.drag * dt);
            q.v[0] *= dr; q.v[1] = q.v[1] * dr + q.g * dt; q.v[2] *= dr;
            q.p[0] += q.v[0] * dt; q.p[1] += q.v[1] * dt; q.p[2] += q.v[2] * dt;
            var kk = q.t / q.life, al = q.a * (kk > 1 - q.fade ? (1 - kk) / q.fade : 1) * (kk < 0.08 ? kk / 0.08 : 1);
            pl.pos[n * 3] = q.p[0]; pl.pos[n * 3 + 1] = q.p[1]; pl.pos[n * 3 + 2] = q.p[2];
            pl.col[n * 4] = q.r; pl.col[n * 4 + 1] = q.gg; pl.col[n * 4 + 2] = q.b; pl.col[n * 4 + 3] = al;
            pl.size[n] = lerp(q.s, q.s1, kk); n++;
          }
          pl.geo.setDrawRange(0, n); pl.pts.visible = n > 0;
          if (n) { pl.geo.attributes.position.needsUpdate = true; pl.geo.attributes.col.needsUpdate = true; pl.geo.attributes.size.needsUpdate = true; }
        }
        /* 飾り */
        for (i = meshes.length - 1; i >= 0; i--) {
          var o = meshes[i]; o.t += dt; var kx = Math.min(1, o.t / o.life);
          if (o.upd) o.upd(kx);
          if (kx >= 1) { GL.dispose(o.m); meshes.splice(i, 1); }
        }
      };
      fx.dispose = function () { fx.clear(); for (var k in pools) GL.dispose(pools[k].pts); };
      return fx;
    }
  };

  /* =====================================================================
     大魔王の形
     ===================================================================== */
  var SK = ['#b39ae6', '#a27ddb', '#8a5ccb', '#7440b8'];     // はだ(段階ごと)
  var SKD = ['#8c6cc8', '#7c58bc', '#6444a2', '#4a2384'];    // はだの かげ(おなか・手の ひら)
  var ROBE = ['#e0557a', '#cc3f64', '#a62c52'], ROBED = ['#9c2348', '#861c3e', '#5e1430'];
  var CREAM = '#fff1d8', HORN = '#fff3dc', HORND = '#e0c99a', CLAW = '#f6ecd6', GOLD = '#ffd84d', GOLDD = '#d9a400';
  var SIZE = [1, 1.16, 1.42, 1.95];                          // 段階ごとの 大きさ
  var HEADY = [1.56, 1.52, 1.5, 2.1];                       // 頭の 高さ(大きさ 1 のとき)

  /* 曲がった ツノ(根元 y=0 → 先 y=len。先ほど 外へ 曲がる) */
  var HG = {};
  function hornGeo(len, r, bend, fwd) {
    var key = [len, r, bend, fwd || 0].join(',');
    if (HG[key]) return HG[key];
    var g = new T.ConeGeometry(r, len, 12, 8); g.translate(0, len / 2, 0);
    var p = g.attributes.position;
    for (var i = 0; i < p.count; i++) { var y = p.getY(i), h = y / len; p.setX(i, p.getX(i) + bend * h * h * len); p.setZ(i, p.getZ(i) + (fwd || 0) * h * h * len); }
    g.computeVertexNormals(); g.userData.shared = true; HG[key] = g; return g;
  }
  /* ガウン(すそが 広い つりがね)。torn = すそが ギザギザ */
  function robeGeo(r, h, torn) {
    var pts = [[r * 0.9, -0.02], [r * 0.96, 0.0], [r * 1.02, h * 0.12], [r * 1.0, h * 0.38], [r * 0.9, h * 0.66], [r * 0.66, h * 0.9], [r * 0.38, h]];
    var g = new T.LatheGeometry(pts.map(function (q) { return new T.Vector2(q[0], q[1]); }), 28);
    if (torn) { var p = g.attributes.position; for (var i = 0; i < p.count; i++) if (p.getY(i) < 0.01) { var a = Math.atan2(p.getZ(i), p.getX(i)); p.setY(i, p.getY(i) + (Math.abs(Math.sin(a * 7)) * 0.16 * r)); } g.computeVertexNormals(); }
    g.userData.ownGeo = 1; return g;
  }
  /* 「三世」の ねふだ */
  var TAGT = null;
  function tagTex() {
    if (TAGT) return TAGT;
    TAGT = GL.canvasTex(128, 80, function (c, w, h) {
      c.fillStyle = '#fffdf6'; c.fillRect(0, 0, w, h); c.strokeStyle = '#5a3d2b'; c.lineWidth = 8; c.strokeRect(4, 4, w - 8, h - 8);
      c.fillStyle = '#c62828'; c.font = '900 50px "Hiragino Maru Gothic ProN","Hiragino Sans",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('三世', w / 2, h / 2 + 3);
    }); TAGT.userData.shared = true; return TAGT;
  }
  var NEWS = null, MUG = null;
  function newsTex() {
    if (NEWS) return NEWS;
    NEWS = GL.canvasTex(128, 160, function (c, w, h) {
      c.fillStyle = '#f3efe4'; c.fillRect(0, 0, w, h); c.fillStyle = '#3a2a20'; c.font = '900 22px "Hiragino Sans",sans-serif'; c.textAlign = 'center'; c.fillText('魔界新聞', w / 2, 28);
      c.fillStyle = '#b9b1a0'; for (var i = 0; i < 7; i++) c.fillRect(12, 46 + i * 15, i === 3 ? 60 : 104, 7);
      c.fillStyle = '#c9a0d8'; c.fillRect(70, 86, 46, 40);
    }); NEWS.userData.shared = true; return NEWS;
  }
  function mugTex() {
    if (MUG) return MUG;
    MUG = GL.canvasTex(128, 64, function (c, w, h) { c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h); c.fillStyle = '#e0405e'; c.font = '900 40px "Hiragino Sans",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('魔', w / 2, h / 2 + 2); });
    MUG.userData.shared = true; return MUG;
  }

  /* ---------- 顔の絵(512×384 = 顔の前半分) ----------
     f = { eye, brow(-1 こまり 〜 1 おこり), mouth, blush, red, tears, sweat, drool, ph } */
  var FW = 512, FH = 384, CX = 256, EY = 196, EDX = 78, MY = 300, INK = '#1b1430';
  function drawBossFace(c, f, t) {
    c.clearRect(0, 0, FW, FH); c.lineCap = 'round'; c.lineJoin = 'round';
    var ph = f.ph || 0;
    function ell(x, y, rx, ry, r) { c.beginPath(); c.ellipse(x, y, Math.max(0.5, rx), Math.max(0.5, ry), r || 0, 0, PI * 2); }
    /* 赤み */
    if (f.red) { var g = c.createRadialGradient(CX, EY + 30, 20, CX, EY + 30, 240); g.addColorStop(0, 'rgba(255,60,80,' + (0.5 * f.red) + ')'); g.addColorStop(1, 'rgba(255,60,80,0)'); c.fillStyle = g; c.fillRect(0, 0, FW, FH); }
    if (f.blush) [CX - 150, CX + 150].forEach(function (x) { var g2 = c.createRadialGradient(x, EY + 62, 2, x, EY + 62, 44); g2.addColorStop(0, 'rgba(255,120,170,.6)'); g2.addColorStop(1, 'rgba(255,120,170,0)'); c.fillStyle = g2; c.fillRect(x - 50, EY + 12, 100, 100); });
    var L = CX - EDX, R = CX + EDX, glow = f.eye === 'glow';
    function white(x, s) { ell(x, EY, 46 * s, 50 * s); c.fillStyle = glow ? (f.glowCol || '#ff3b3b') : '#fff'; c.fill(); c.lineWidth = 9; c.strokeStyle = INK; c.stroke(); }
    function pupil(x, s, dx, dy, r) { ell(x + dx, EY + dy, (r || 20) * s, (r || 20) * s * 1.1); c.fillStyle = INK; c.fill(); ell(x + dx - 7 * s, EY + dy - 8 * s, 6 * s, 6 * s); c.fillStyle = '#fff'; c.fill(); }
    function eye(x, sd) {
      var e = f.eye;
      if (e === 'closed' || e === 'happy' || e === 'half') {
        if (e === 'half') { white(x, 0.95); c.fillStyle = f.skin || SK[ph]; c.fillRect(x - 52, EY - 56, 104, 52); c.beginPath(); c.moveTo(x - 46, EY - 4); c.lineTo(x + 46, EY - 4); c.lineWidth = 10; c.strokeStyle = INK; c.stroke(); pupil(x, 0.9, 0, 18, 16); return; }
        c.beginPath(); if (e === 'closed') c.arc(x, EY - 14, 40, 0.15 * PI, 0.85 * PI); else c.arc(x, EY + 24, 40, 1.15 * PI, 1.85 * PI);
        c.lineWidth = 12; c.strokeStyle = INK; c.stroke(); return;
      }
      if (e === 'x') { c.beginPath(); c.moveTo(x - 30, EY - 30); c.lineTo(x + 30, EY + 30); c.moveTo(x + 30, EY - 30); c.lineTo(x - 30, EY + 30); c.lineWidth = 12; c.strokeStyle = INK; c.stroke(); return; }
      if (e === 'swirl') { c.beginPath(); for (var a = 0; a <= 4 * PI; a += 0.3) { var rr = 40 * a / (4 * PI); c.lineTo(x + Math.cos(a + t * 9) * rr, EY + Math.sin(a + t * 9) * rr); } c.lineWidth = 8; c.strokeStyle = INK; c.stroke(); return; }
      if (glow) {
        /* 光る 竜の目: 縦長の 黒目 */
        white(x, 1.0);
        var gg = c.createRadialGradient(x, EY, 4, x, EY, 46); gg.addColorStop(0, 'rgba(255,255,220,.9)'); gg.addColorStop(1, 'rgba(255,255,220,0)'); c.fillStyle = gg; ell(x, EY, 44, 48); c.fill();
        ell(x + sd * 4, EY + 4, 8, 34); c.fillStyle = INK; c.fill(); return;
      }
      var s = e === 'wide' ? 1.15 : e === 'derp' ? 0.9 : 1, dx = e === 'side' ? -sd * 0 - 16 : 0, dy = e === 'teary' ? 6 : 0;
      if (e === 'smug') { white(x, 0.9); c.fillStyle = f.skin || SK[ph]; c.fillRect(x - 50, EY - 60, 100, 46); c.beginPath(); c.moveTo(x - 44, EY - 12); c.quadraticCurveTo(x, EY - 22, x + 44, EY - 12); c.lineWidth = 10; c.strokeStyle = INK; c.stroke(); pupil(x, 0.85, sd * 10, 12, 18); return; }
      white(x, s);
      pupil(x, s, e === 'derp' ? sd * -12 : dx, e === 'derp' ? 6 : dy, e === 'wide' ? 13 : 20);
      if (e === 'teary') { c.save(); ell(x, EY, 46, 50); c.clip(); c.fillStyle = 'rgba(143,211,255,.75)'; ell(x, EY + 44, 50, 22); c.fill(); c.restore(); }
    }
    eye(L, -1); eye(R, 1);
    /* まゆ */
    var b = f.brow || 0;
    [[L, -1], [R, 1]].forEach(function (q) {
      var x = q[0], sd = q[1], ix = x - sd * 44, ox = x + sd * 52, iy = EY - 66 + b * 24, oy = EY - 70 - b * 14;
      if (glow) { iy += 10; oy -= 8; }
      c.beginPath(); c.moveTo(ox, oy); c.quadraticCurveTo((ix + ox) / 2, Math.min(iy, oy) - 8, ix, iy); c.lineWidth = glow ? 18 : 15; c.strokeStyle = INK; c.stroke();
    });
    if (f.vein) { c.save(); c.translate(CX + 150, EY - 96); c.strokeStyle = '#ff2d4a'; c.lineWidth = 7; for (var k = 0; k < 4; k++) { c.rotate(PI / 2); c.beginPath(); c.moveTo(5, -20); c.quadraticCurveTo(5, -5, 20, -5); c.stroke(); } c.restore(); }
    /* 口とひげ(竜の姿は 口が 別の形なので 描かない) */
    if (ph < 3) {
      var m = f.mouth, my = MY;
      c.fillStyle = INK; c.strokeStyle = INK; c.lineWidth = 9;
      if (m === 'smile' || m === 'smirk') { c.beginPath(); c.moveTo(CX - 44, my); c.quadraticCurveTo(CX + (m === 'smirk' ? 20 : 0), my + 34, CX + 44, my - (m === 'smirk' ? 14 : 0)); c.stroke(); }
      else if (m === 'frown') { c.beginPath(); c.moveTo(CX - 36, my + 20); c.quadraticCurveTo(CX, my - 6, CX + 36, my + 20); c.stroke(); }
      else if (m === 'o') { ell(CX, my + 10, 18, 22); c.fillStyle = '#5a1430'; c.fill(); c.stroke(); }
      else if (m === 'wavy') { c.beginPath(); c.moveTo(CX - 48, my + 8); for (var w = 0; w <= 6; w++) c.lineTo(CX - 48 + w * 16, my + 8 + (w % 2 ? -10 : 8)); c.stroke(); }
      else if (m === 'open' || m === 'drool' || m === 'teeth' || m === 'roar') {
        var mw = m === 'teeth' ? 60 : 46, mh = m === 'teeth' ? 34 : m === 'open' ? 50 : 40;
        c.beginPath(); c.moveTo(CX - mw, my - 4); c.quadraticCurveTo(CX, my - 10, CX + mw, my - 4); c.quadraticCurveTo(CX + mw * 0.8, my + mh, CX, my + mh); c.quadraticCurveTo(CX - mw * 0.8, my + mh, CX - mw, my - 4); c.closePath();
        c.fillStyle = '#5a1430'; c.fill(); c.stroke();
        if (m === 'teeth') { c.fillStyle = '#fff'; c.fillRect(CX - mw + 10, my - 4, (mw - 10) * 2, 14); c.beginPath(); for (var tt = -2; tt <= 2; tt++) { c.moveTo(CX + tt * 20, my - 4); c.lineTo(CX + tt * 20, my + 10); } c.lineWidth = 4; c.stroke(); }
        else { c.save(); c.clip(); c.fillStyle = '#ff7a9a'; ell(CX, my + mh, mw * 0.6, mh * 0.45); c.fill(); c.restore(); }
        /* きば 2本 */
        c.fillStyle = '#fff'; c.lineWidth = 4; [-1, 1].forEach(function (s2) { c.beginPath(); c.moveTo(CX + s2 * 30, my - 6); c.lineTo(CX + s2 * 22, my + 14); c.lineTo(CX + s2 * 14, my - 6); c.closePath(); c.fill(); c.stroke(); });
        if (m === 'drool') { c.fillStyle = '#9fdcff'; ell(CX + 34, my + 44, 9, 14); c.fill(); }
      }
      /* くるりん ひげ */
      c.lineWidth = 11; c.strokeStyle = '#3a2546';
      [-1, 1].forEach(function (s3) { c.beginPath(); c.moveTo(CX + s3 * 4, my - 24); c.bezierCurveTo(CX + s3 * 30, my - 44, CX + s3 * 74, my - 36, CX + s3 * 72, my - 14); c.quadraticCurveTo(CX + s3 * 68, my + 2, CX + s3 * 54, my - 10); c.stroke(); });
      /* 鼻 */
      ell(CX, my - 38, 16, 11); c.fillStyle = SKD[ph]; c.fill();
    }
    if (f.tears) { c.fillStyle = 'rgba(143,211,255,.95)'; [L, R].forEach(function (x) { var k2 = (t * 1.4) % 1; ell(x + 20, EY + 50 + k2 * 60, 9, 13); c.fill(); }); }
    if (f.sweat) { c.fillStyle = '#9fdcff'; c.strokeStyle = '#4fa8d8'; c.lineWidth = 5; c.beginPath(); c.moveTo(CX + 200, EY - 80); c.quadraticCurveTo(CX + 222, EY - 44, CX + 200, EY - 34); c.quadraticCurveTo(CX + 178, EY - 44, CX + 200, EY - 80); c.fill(); c.stroke(); }
  }
  var BASEF = [
    { eye: 'derp', brow: -0.3, mouth: 'smile', blush: 1 },
    { eye: 'round', brow: 1, mouth: 'teeth', red: 0.5, vein: 1 },
    { eye: 'round', brow: -0.9, mouth: 'wavy', sweat: 1 },
    { eye: 'glow', brow: 1, mouth: 'roar' }
  ];
  var MOODF = {
    angry: { eye: 'round', brow: 1, mouth: 'teeth', red: 0.9, vein: 1 },
    boast: { eye: 'smug', brow: 0.2, mouth: 'smirk' }, careless: { eye: 'smug', brow: -0.3, mouth: 'smile' },
    cry: { eye: 'teary', brow: -1, mouth: 'wavy', tears: 1, red: 0 }, sleepy: { eye: 'half', brow: -0.4, mouth: 'o' }, asleep: { eye: 'closed', brow: -0.2, mouth: 'o' },
    taunt: { eye: 'smug', brow: 0.7, mouth: 'smirk' }, hungry: { eye: 'round', brow: -0.6, mouth: 'drool' }, lonely: { eye: 'side', brow: -0.9, mouth: 'frown' },
    laugh: { eye: 'happy', brow: -0.3, mouth: 'open' }, charge: { eye: 'glow', brow: 1, mouth: 'teeth' }, shaken: { eye: 'wide', brow: -0.6, mouth: 'o' }
  };

  /* ---------- 段階ごとの 体の材質 ----------
     まとめた形(頂点の色)用。ふちの光(上・うしろから 当たる光)を 段階ごとの 色で 強めにして、暗い背景から 体を 浮かせる。
     色が 1 を こえる所(glowPart で 作る 光る もよう)は 自分で 光る */
  var RIMC = [null, ['#ffc89a', 0.55], ['#ff9a70', 0.8], ['#ffa040', 0.95]];
  var BM = {}, BTIME = { value: 0 };
  function bossMat(ph, shiny, ds) {
    var key = ph + (shiny ? 's' : 'm') + (ds ? 'd' : '');
    if (BM[key]) return BM[key];
    var rc = RIMC[ph] || ['#ffe9cc', 0.5];
    var m = new T.MeshLambertMaterial({ vertexColors: true, side: ds ? T.DoubleSide : T.FrontSide });
    var U = { uBR: { value: new T.Color(rc[0]) }, uBK: { value: new T.Vector2(rc[1], shiny ? 0.42 : 0.07) } };
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uBR = U.uBR; sh.uniforms.uBK = U.uBK; sh.uniforms.uBT = BTIME;
      sh.fragmentShader = 'uniform vec3 uBR;\nuniform vec2 uBK;\nuniform float uBT;\n' + sh.fragmentShader.replace('#include <opaque_fragment>',
        '{ vec3 bV = geometryViewDir; float bF = pow( 1.0 - clamp( abs( dot( normal, bV ) ), 0.0, 1.0 ), 2.2 );\n' +
        '  float bUp = clamp( normal.y * 0.75 + 0.45, 0.0, 1.0 );\n' +
        '  outgoingLight += uBR * ( uBK.x * bF * bUp );\n' +
        '  #ifdef USE_COLOR\n  if ( vColor.r > 1.01 ) outgoingLight = ( vColor.rgb - 1.02 ) * ( 1.7 + 0.35 * sin( uBT * 4.0 ) );\n  #endif\n' +
        '  #if NUM_DIR_LIGHTS > 0\n  vec3 bH = normalize( directionalLights[ 0 ].direction + bV );\n' +
        '  outgoingLight += directionalLights[ 0 ].color * ( uBK.y * pow( clamp( dot( normal, bH ), 0.0, 1.0 ), 20.0 ) );\n  #endif\n}\n#include <opaque_fragment>');
    };
    m.customProgramCacheKey = function () { return 'boss-rim'; };
    BM[key] = m; return m;
  }
  /* 光る もよう(色を 1 より 大きくすると、まとめたあと 自分で 光る。描く回数は ふえない) */
  var GLOWM = {};
  function glowPart(par, geo, rgb, p, s, r) {
    var k = rgb.join(',');
    if (!GLOWM[k]) GLOWM[k] = new T.MeshLambertMaterial({ color: new T.Color(rgb[0] + 1.02, rgb[1] + 1.02, rgb[2] + 1.02) });   // 1 を 足して「光る所」の しるしにする
    var mm = P(par, geo, '#ffffff', p, s, r, { noInk: 1 }); mm.material = GLOWM[k]; return mm;
  }
  /* 2つの点を むすぶ 骨(細い つつ) */
  var _UPV = null;
  function boneBetween(par, a, b, r, col, opt) {
    if (!_UPV) _UPV = new T.Vector3(0, 1, 0);
    var d = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length();
    var mm = P(par, 'cylL', col, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [r, L, r], null, opt);
    mm.quaternion.setFromUnitVectors(_UPV, d.normalize()); return mm;
  }
  /* 竜の 羽(根元 0,0 → +x へ ひろがる)。腕の骨 → 手首 → 指の骨 4本、その間に 膜。膜の 色は 根元 こい → ふち 明るい */
  var WING_PT = { root0: [0.04, -0.2], root1: [0, 0.1], elbow: [0.46, 0.42], wrist: [0.78, 0.66], tips: [[1.3, 1.04], [1.5, 0.48], [1.3, -0.06], [0.86, -0.4]] };
  var WG2 = {};
  function wingGeo2(kind) {
    if (WG2[kind]) return WG2[kind];
    var W2 = WING_PT, t = W2.tips, s = new T.Shape();
    s.moveTo(W2.root0[0], W2.root0[1]); s.lineTo(W2.root1[0], W2.root1[1]); s.lineTo(W2.elbow[0], W2.elbow[1]); s.lineTo(W2.wrist[0], W2.wrist[1]); s.lineTo(t[0][0], t[0][1]);
    s.quadraticCurveTo(1.22, 0.7, t[1][0], t[1][1]); s.quadraticCurveTo(1.16, 0.24, t[2][0], t[2][1]); s.quadraticCurveTo(0.98, 0.02, t[3][0], t[3][1]); s.quadraticCurveTo(0.44, -0.12, W2.root0[0], W2.root0[1]);
    var g = new T.ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: false, curveSegments: 10 }); g.translate(0, 0, -0.011);
    var pal = kind === 'd' ? ['#34105a', '#a3215e', '#ff7a3a'] : ['#3a2358', '#6b3c9c', '#b48ae6'];
    var A = new T.Color(pal[0]), B2 = new T.Color(pal[1]), C2 = new T.Color(pal[2]), tc = new T.Color();
    var p = g.attributes.position, col = new Float32Array(p.count * 3);
    for (var i = 0; i < p.count; i++) {
      var x = p.getX(i), y = p.getY(i), k = Math.min(1, Math.hypot(x - 0.1, y - 0.05) / 1.45);
      if (k < 0.55) tc.copy(A).lerp(B2, k / 0.55); else tc.copy(B2).lerp(C2, (k - 0.55) / 0.45);
      col[i * 3] = tc.r; col[i * 3 + 1] = tc.g; col[i * 3 + 2] = tc.b;
    }
    g.setAttribute('color', new T.BufferAttribute(col, 3));
    g.userData.shared = true; WG2[kind] = g; return g;
  }
  function buildWing(par, sd, wsz, kind, bone, claw) {
    var wg = GR(par); wg.scale.set(sd * wsz, wsz, wsz);
    var mem = new T.Mesh(wingGeo2(kind), bossMat(kind === 'd' ? 3 : 2, false, true)); wg.add(mem);
    var W2 = WING_PT, z = 0.016, r0 = kind === 'd' ? 0.024 : 0.024;
    function q(a) { return [a[0], a[1], z]; }
    boneBetween(wg, q(W2.root1), q(W2.elbow), r0 * 1.2, bone); boneBetween(wg, q(W2.elbow), q(W2.wrist), r0, bone);
    P(wg, 'sphL', bone, q(W2.elbow), r0 * 1.5); P(wg, 'sphL', bone, q(W2.wrist), r0 * 1.7);
    W2.tips.forEach(function (tp, i) { boneBetween(wg, q(W2.wrist), q(tp), r0 * (0.75 - i * 0.08), bone); });
    P(wg, 'cone', claw, [W2.wrist[0] + 0.02, W2.wrist[1] + 0.1, z], [0.035, 0.13, 0.035], [0, 0, -0.3], { shiny: 1 });   // 手首の ツメ
    P(wg, 'cone', claw, [W2.tips[0][0] + 0.03, W2.tips[0][1] + 0.05, z], [0.022, 0.08, 0.022], [0, 0, -0.5]);
    return wg;
  }

  /* ---------- 1つの段階の 形を作る ---------- */
  function build(ph) {
    var s = SIZE[ph], sk = SK[ph], skd = SKD[ph], m = { ph: ph, s: s };
    var root = m.root = GR(null); root.name = 'boss' + ph;
    var hips = m.hips = J(root, 0, 0.36, 0);
    var dragon = ph === 3;
    var SPK = '#f0dcb8', BONE = '#2a0f48';   // 竜の とげ(象牙いろ = 暗い空に 形が うかぶ)・羽の 骨
    /* --- あし --- */
    m.legs = [-1, 1].map(function (sd) {
      var lg = J(hips, sd * (dragon ? 0.36 : ph === 2 ? 0.27 : 0.24), 0, 0);
      if (dragon) {   // ふとい もも + すね
        P(lg, 'sph', sk, [sd * 0.03, 0.04, 0.02], [0.28, 0.36, 0.32]);
        P(lg, 'cap', skd, [0, -0.2, 0.05], [0.2, 0.12, 0.21]);
        P(lg, 'cone', SPK, [sd * 0.27, 0.12, -0.06], [0.055, 0.2, 0.055], [0, 0, -sd * 1.25], { shiny: 1 });
      } else P(lg, 'cap', sk, [0, -0.12, 0], ph === 2 ? [0.27, 0.16, 0.27] : [0.24, 0.15, 0.24]);
      var ft = J(lg, 0, -0.3, 0.02);
      var slipper = (ph === 0) || (ph === 1 && sd < 0);
      if (slipper) {   // ピンクの スリッパ(ぽんぽん つき)
        P(ft, 'boxR', '#ff9fc4', [0, -0.02, 0.06], [0.24, 0.1, 0.36]);
        P(ft, 'boxS', '#e06a98', [0, -0.065, 0.06], [0.25, 0.02, 0.37], null, { noInk: 1 });
        P(ft, 'sph', '#ffffff', [0, 0.05, 0.19], 0.06);
      } else if (dragon) {   // 竜の 足: 大きな ツメ 3本 + かかとの とげ
        P(ft, 'sph', sk, [0, 0.0, 0.08], [0.27, 0.13, 0.34]);
        for (var k = -1; k <= 1; k++) P(ft, 'cone', CLAW, [k * 0.115, -0.02, 0.4], [0.05, 0.18, 0.05], [PI / 2 - 0.25, 0, 0], { shiny: 1 });
        P(ft, 'cone', CLAW, [0, 0.0, -0.2], [0.04, 0.12, 0.04], [-PI / 2 + 0.3, 0, 0]);
      } else {         // ツメの 足
        P(ft, 'sph', sk, [0, -0.0, 0.05], [0.19, 0.1, 0.25]);
        for (k = -1; k <= 1; k++) P(ft, 'cone', CLAW, [k * 0.075, -0.03, 0.27], [0.038, 0.11, 0.038], [PI / 2 - 0.2, 0, 0]);
      }
      lg.userData.foot = ft; return lg;
    });
    /* --- 体 --- */
    var torso = m.torso = J(hips, 0, 0, 0);
    if (ph <= 1) {   // 小太りの おなか + ガウン
      P(torso, robeGeo(0.58, 0.98, ph === 1), ROBE[ph], [0, 0.02, 0], [1, 1, 0.92]);
      P(torso, 'torT', CREAM, [0, 0.03, 0], [0.56, 0.52, 0.5], [PI / 2, 0, 0]);            // すその ふち
      P(torso, 'sph', sk, [0, 0.7, 0.32], [0.22, 0.26, 0.1]);                              // むねの V
      [-1, 1].forEach(function (sd) {                                                      // えり
        P(torso, 'cap', CREAM, [sd * 0.12, 0.62, 0.36], [0.07, 0.19, 0.07], [0.25, 0, sd * 0.62]);
      });
      P(torso, 'cyl', ROBED[ph], [0, 0.42, 0], [0.61, 0.07, 0.56]);                         // おび
      P(torso, 'sph', ROBED[ph], [-0.18, 0.42, 0.52], [0.09, 0.07, 0.05]);                  // おびの 結び
      P(torso, 'cap', ROBED[ph], [-0.2, 0.3, 0.52], [0.045, 0.1, 0.045], [0, 0, 0.3]);
      P(torso, 'box', '#ffd84d', [0.34, 0.24, 0.46], [0.11, 0.13, 0.05], [0, 0.5, 0]);      // ポケットの おやつ(98円)
      P(torso, 'box', ROBED[ph], [0.36, 0.17, 0.47], [0.2, 0.15, 0.04], [0, 0.55, 0]);      // ポケット
      if (ph === 1) {
        P(torso, 'sph', sk, [-0.5, 0.36, 0.2], [0.09, 0.11, 0.05], [0, -0.9, 0]);           // やぶれた 穴
        P(torso, 'sph', sk, [0.44, 0.62, 0.3], [0.07, 0.08, 0.04], [0, 0.8, 0]);            // もう1つ 穴(ボタンが とんだ)
      }
    } else if (ph === 2) {   // むきむき: 逆三角の 体・むねと おなかの 筋肉・とげの 肩当て
      P(torso, 'sph', sk, [0, 0.5, 0], [0.42, 0.38, 0.36]);                                // こし
      P(torso, 'sph', sk, [0, 0.88, 0.02], [0.66, 0.42, 0.44]);                            // むね(はば ひろ)
      [-1, 1].forEach(function (sd) {
        P(torso, 'sph', skd, [sd * 0.21, 0.94, 0.33], [0.24, 0.15, 0.12], [0, 0, sd * 0.2]);   // むね
        for (var r = 0; r < 3; r++) P(torso, 'box', skd, [sd * 0.095, 0.4 + r * 0.13, 0.31 - r * 0.005], [0.15, 0.1, 0.07]);   // おなかの 6つの かたまり
        var pd = [sd * 0.64, 1.04, 0];
        P(torso, 'sph', '#7a2a62', pd, [0.3, 0.22, 0.3], null, { shiny: 1 }); P(torso, 'torT', GOLD, [pd[0], pd[1] - 0.04, 0], [0.3, 0.3, 0.5], [PI / 2, 0, 0], { shiny: 1 });   // 肩当て(赤むらさき + 金の ふち)
        P(torso, 'cone', CLAW, [pd[0] + sd * 0.08, pd[1] + 0.2, 0], [0.06, 0.2, 0.06], [0, 0, -sd * 0.4], { shiny: 1 });
        P(torso, 'cone', CLAW, [pd[0] + sd * 0.22, pd[1] + 0.08, 0], [0.05, 0.15, 0.05], [0, 0, -sd * 1.1], { shiny: 1 });
      });
      P(torso, robeGeo(0.6, 0.42, true), ROBE[2], [0, 0.02, 0], [1, 1, 0.92]);                // ぼろぼろの ガウン(こしまき)
      P(torso, 'cyl', ROBED[2], [0, 0.42, 0], [0.58, 0.06, 0.52]);
    } else {         // 竜の 体
      P(torso, 'sph', sk, [0, 0.2, -0.02], [0.42, 0.33, 0.4]);                            // こし
      P(torso, 'sph', sk, [0, 0.58, 0.0], [0.5, 0.46, 0.43]);                              // どう
      P(torso, 'sph', sk, [0, 0.95, 0.05], [0.64, 0.36, 0.45]);                            // むね・肩(はば ひろ)
      /* おなかの 明るい うろこ(段々) */
      for (var r2 = 0; r2 < 6; r2++) { var py = 0.14 + r2 * 0.14, pw = 0.42 - Math.abs(r2 - 2.6) * 0.05; P(torso, 'boxR', '#ffe2a6', [0, py, [0.4, 0.44, 0.45, 0.44, 0.44, 0.48][r2]], [pw, 0.115, 0.1], [-0.25 + r2 * 0.08, 0, 0]); }
      /* むねの 光る もよう(V と ひし形) */
      [-1, 1].forEach(function (sd) { glowPart(torso, 'boxS', [1, 0.5, 0.06], [sd * 0.2, 1.02, 0.47], [0.045, 0.24, 0.04], [0.12, sd * 0.35, sd * 0.78]); });
      glowPart(torso, 'boxS', [1, 0.8, 0.3], [0, 0.95, 0.495], [0.09, 0.09, 0.04], [0, 0, PI / 4]);
      m.chestGlow = GL.glow(torso, '#ff9a2a', [0, 0.97, 0.56], 0.9, 0.55); m.chestGlow.userData.dyn = 1;   // むねの もようの 光の にじみ
      /* 肩の とげ */
      [-1, 1].forEach(function (sd) {
        P(torso, 'cone', SPK, [sd * 0.62, 1.2, -0.06], [0.08, 0.28, 0.08], [0, 0, -sd * 0.45], { shiny: 1 });
        P(torso, 'cone', SPK, [sd * 0.78, 1.1, -0.08], [0.06, 0.2, 0.06], [0, 0, -sd * 1.0], { shiny: 1 });
      });
      /* 首(前へ のびる) + のどの うろこ + 首の とげ */
      P(torso, 'sph', sk, [0, 1.16, 0.04], [0.3, 0.27, 0.3]); P(torso, 'sph', sk, [0, 1.34, 0.11], [0.25, 0.23, 0.25]); P(torso, 'sph', sk, [0, 1.52, 0.18], [0.22, 0.21, 0.22]); P(torso, 'sph', sk, [0, 1.66, 0.22], [0.2, 0.19, 0.2]);
      P(torso, 'boxR', '#ffe2a6', [0, 1.2, 0.32], [0.22, 0.11, 0.08], [-0.35, 0, 0]); P(torso, 'boxR', '#ffe2a6', [0, 1.37, 0.35], [0.19, 0.1, 0.07], [-0.4, 0, 0]); P(torso, 'boxR', '#ffe2a6', [0, 1.54, 0.39], [0.16, 0.09, 0.06], [-0.3, 0, 0]);
      for (var nk = 0; nk < 4; nk++) P(torso, 'cone', SPK, [0, 1.22 + nk * 0.15, -0.24 + nk * 0.08], [0.055, 0.2, 0.055], [-1.1, 0, 0], { shiny: 1 });
      /* せなかの とげ */
      for (var sp = 0; sp < 5; sp++) P(torso, 'cone', SPK, [0, 0.26 + sp * 0.2, -0.46 + Math.abs(sp - 2) * 0.02], [0.08, 0.24, 0.08], [-1.0, 0, 0], { shiny: 1 });
      /* 金の ふちの こしおび(王さまの なごり) */
      P(torso, 'cyl', '#3a1a4a', [0, 0.2, 0], [0.56, 0.1, 0.48]); P(torso, 'torT', GOLD, [0, 0.25, 0], [0.56, 0.48, 0.5], [PI / 2, 0, 0], { shiny: 1 });
      P(torso, 'sph', GOLD, [0, 0.23, 0.49], [0.09, 0.07, 0.04], null, { shiny: 1 });
    }
    /* --- しっぽ(くさりの 関節) --- */
    var tailN = [3, 4, 5, 7][ph], tailL = [0.2, 0.22, 0.26, 0.3][ph], tailR = [0.07, 0.08, 0.11, 0.17][ph];
    m.tail = []; var tp = J(torso, 0, 0.2, -0.42);
    for (var ti = 0; ti < tailN; ti++) {
      var rr = tailR * (1 - ti / tailN * 0.6);
      P(tp, 'cap', sk, [0, 0, -tailL / 2], [rr, tailL / 2 + rr * 0.3, rr], [PI / 2, 0, 0]);
      if (dragon) P(tp, 'cone', SPK, [0, rr * 0.95, -tailL / 2], [0.05 * (1 - ti / 9), 0.15 * (1 - ti / 10), 0.05 * (1 - ti / 9)], [-0.35, 0, 0], { shiny: 1 });
      m.tail.push(tp); tp = J(tp, 0, 0, -tailL);
    }
    if (dragon) {   // 先: 大きな スペード + 光る 芯
      P(tp, 'cone', SPK, [0, 0, -0.12], [0.2, 0.32, 0.05], [-PI / 2, 0, 0], { shiny: 1 });
      glowPart(tp, 'cone', [1, 0.5, 0.15], [0, 0, -0.12], [0.1, 0.2, 0.06], [-PI / 2, 0, 0]);
      P(tp, 'sph', sk, [0, 0, 0.0], [0.08, 0.06, 0.06]);
      m.tailYaw = [-0.95, -0.28, -0.3, -0.34, -0.36, -0.38, -0.4];   // 画面の 右へ 出して、先を 前へ まるめる(正面からも しっぽが 見える)
    } else {
      P(tp, 'cone', sk, [0, 0, -0.08], [0.11, 0.2, 0.04], [-PI / 2, 0, 0]);   // スペードの 先
      P(tp, 'sph', sk, [0, 0, 0.0], [0.08, 0.05, 0.05]);
    }
    /* --- 羽(段階2 = 中くらいの コウモリ羽・段階3 = 大きく 広げた 竜の 羽)--- */
    m.wings = [];
    if (ph >= 2) {
      var wsz = dragon ? 1.42 : 0.9;
      [-1, 1].forEach(function (sd) {
        var wj = J(torso, sd * (dragon ? 0.3 : 0.26), dragon ? 1.04 : 0.96, dragon ? -0.36 : -0.34);
        buildWing(wj, sd, wsz, dragon ? 'd' : 'm', dragon ? BONE : '#3a2358', CLAW);
        wj.userData.sd = sd; wj.userData.by = dragon ? 0.28 : 0.42; wj.userData.bz = dragon ? 0.5 : 0.24;
        m.wings.push(wj);
      });
    }
    /* --- マント(段階1・2)+ 立った えり(悪者らしい 形) --- */
    m.cape = null;
    if (ph === 1 || ph === 2) {
      var cj = m.cape = J(torso, 0, ph === 1 ? 0.92 : 1.02, -0.06);
      var cg = new T.CylinderGeometry(0.5, 0.78, 1.05, 18, 3, true, PI * 0.62, PI * 0.76); cg.translate(0, -0.52, 0); cg.userData.ownGeo = 1;
      if (ph === 2) { var cp = cg.attributes.position; for (var ci = 0; ci < cp.count; ci++) if (cp.getY(ci) < -1.0) cp.setY(ci, cp.getY(ci) + Math.abs(Math.sin(Math.atan2(cp.getZ(ci), cp.getX(ci)) * 6)) * 0.22); cg.computeVertexNormals(); }
      var c1 = new T.Mesh(cg, GL.mat('#3a2358')); c1.userData.noInk = 1; cj.add(c1);
      var c2 = new T.Mesh(cg, GL.mat('#c2185b', { ds: false })); c2.material = c2.material.clone(); c2.material.side = T.BackSide; c2.userData.ownMat = 1; c2.userData.noInk = 1; c2.scale.set(0.985, 1, 0.985); cj.add(c2);
      P(cj, 'sph', GOLD, [-0.3, 0, 0.36], 0.07, null, { shiny: 1 }); P(cj, 'sph', GOLD, [0.3, 0, 0.36], 0.07, null, { shiny: 1 });
      /* 立った えり(頭の うしろに 扇の 形) */
      var colG = new T.CylinderGeometry(0.62, 0.36, 0.5, 16, 1, true, PI * 0.55, PI * 0.9); colG.translate(0, 0.25, 0); colG.userData.ownGeo = 1;
      var col1 = new T.Mesh(colG, GL.mat('#3a2358', { ds: true })); col1.position.set(0, ph === 1 ? 0.0 : 0.02, -0.04); col1.rotation.x = -0.18; cj.add(col1);
      var col2 = new T.Mesh(colG, GL.mat('#e0306a', { ds: false })); col2.material = col2.material.clone(); col2.material.side = T.BackSide; col2.userData.ownMat = 1; col2.userData.noInk = 1; col2.position.copy(col1.position); col2.rotation.x = col1.rotation.x; col2.scale.set(0.97, 0.98, 0.97); cj.add(col2);
    }
    /* --- うで --- */
    var shY = ph <= 1 ? 0.78 : dragon ? 1.0 : 0.98, shX = ph <= 1 ? 0.5 : dragon ? 0.66 : 0.62;
    m.arms = [-1, 1].map(function (sd) {
      var a = J(torso, sd * shX, shY, 0.02);
      var sleeve = ph <= 1 ? ROBE[ph] : sk;
      var ar = dragon ? 0.19 : ph === 2 ? 0.18 : 0.15, al = dragon ? 0.7 : ph === 2 ? 0.54 : 0.5;
      P(a, 'sph', sleeve, [0, 0, 0], ar * (dragon ? 1.12 : 1.15));
      if (dragon) {   // 上うで + ふとい 前うで(金の うでわ・光る もよう・ひじの とげ)
        P(a, 'cap', sk, [0, -0.2, 0], [ar, 0.18, ar]);
        P(a, 'cap', sk, [0, -0.48, 0.03], [ar * 1.2, 0.2, ar * 1.2]);
        P(a, 'torT', GOLD, [0, -0.56, 0.03], [ar * 1.16, ar * 1.16, 0.35], [PI / 2, 0, 0], { shiny: 1 });
        glowPart(a, 'boxS', [1, 0.5, 0.06], [0, -0.44, 0.03 + ar * 1.15], [0.05, 0.16, 0.03]);
        P(a, 'cone', SPK, [sd * 0.14, -0.34, -0.12], [0.05, 0.2, 0.05], [-0.9, 0, -sd * 0.9], { shiny: 1 });
      } else {
        P(a, 'cap', sleeve, [0, -al / 2, 0], [ar, al / 2, ar]);
        if (ph === 2) { P(a, 'torT', '#7a2a62', [0, -al + 0.12, 0], [ar * 1.05, ar * 1.05, 0.9], [PI / 2, 0, 0], { shiny: 1 }); P(a, 'cone', CLAW, [sd * ar * 0.9, -al + 0.14, 0], [0.03, 0.09, 0.03], [0, 0, -sd * PI / 2]); }
      }
      if (ph <= 1) P(a, 'torT', CREAM, [0, -al + 0.04, 0], [ar * 0.95, ar * 0.95, 0.45], [PI / 2, 0, 0]);   // そでの ふち
      var hand = J(a, 0, -al - 0.04, 0);
      var hr = dragon ? 0.21 : ph === 2 ? 0.17 : ph === 1 ? 0.145 : 0.13;
      P(hand, 'sph', sk, [0, 0, 0], hr);
      if (ph >= 2) {
        for (var k = -1; k <= 1; k++) P(hand, 'cone', CLAW, [k * hr * 0.55, -hr * 0.9, hr * 0.35], [hr * (dragon ? 0.24 : 0.22), hr * (dragon ? 1.0 : 0.8), hr * (dragon ? 0.24 : 0.22)], [PI + 0.35, 0, 0], { shiny: dragon ? 1 : 0 });
        if (dragon) P(hand, 'cone', CLAW, [-sd * hr * 0.85, -hr * 0.3, hr * 0.5], [hr * 0.2, hr * 0.7, hr * 0.2], [PI + 0.6, 0, sd * 0.6], { shiny: 1 });
      }
      else P(hand, 'sph', sk, [-sd * hr * 0.75, hr * 0.2, hr * 0.35], hr * 0.4);   // おやゆび
      a.userData.hand = hand; a.userData.sd = sd; a.userData.len = al;
      return a;
    });
    /* 段階0の 小道具: 左手に 新聞・右手に マグカップ */
    m.props = [];
    if (ph === 0) {
      var mugJ = J(m.arms[1].userData.hand, 0.0, 0.02, 0.12);
      P(mugJ, 'cyl', '#ffffff', [0, 0, 0], [0.11, 0.15, 0.11]);
      var mugF = new T.Mesh(GL.geo.plane, new T.MeshLambertMaterial({ map: mugTex(), transparent: true })); mugF.position.set(0, 0, 0.112); mugF.scale.set(0.12, 0.08, 1); mugF.userData.noInk = 1; mugF.userData.ownMat = 1; mugJ.add(mugF);
      P(mugJ, 'torT', '#ffffff', [0.12, 0, 0], [0.05, 0.05, 0.6], [0, PI / 2, 0]);
      P(mugJ, 'cyl', '#6b3e1e', [0, 0.075, 0], [0.09, 0.01, 0.09], null, { noInk: 1 });
      m.mug = mugJ; m.props.push(mugJ);
      var pj = J(m.arms[0].userData.hand, 0.02, 0.1, 0.1);
      var paper = new T.Mesh(GL.geo.boxS, [GL.mat('#f3efe4'), GL.mat('#f3efe4'), GL.mat('#f3efe4'), GL.mat('#f3efe4'), new T.MeshLambertMaterial({ map: newsTex() }), GL.mat('#e6e0d0')]);
      paper.material[4].userData = {}; paper.scale.set(0.3, 0.38, 0.02); paper.rotation.set(-0.2, 0.3, -0.25); paper.userData.ownMat = 0; pj.add(paper); GL.ink(paper);
      m.props.push(pj);
    }
    /* --- 頭 --- */
    var neck = m.neck = J(torso, 0, HEADY[ph] - 0.36, dragon ? 0.24 : 0);
    var head = m.head = J(neck, 0, 0, 0);
    var HR = dragon ? [0.39, 0.35, 0.42] : [0.5, 0.46, 0.46];
    P(head, 'sphH', sk, [0, 0, 0], HR);
    if (!dragon) {   /* 耳(とがった) */
      [-1, 1].forEach(function (sd) {
        P(head, 'cone', sk, [sd * HR[0] * 1.02, 0.04, -0.02], [0.08, 0.34, 0.04], [0, 0, -sd * 1.15]);
        P(head, 'cone', '#eaa3cc', [sd * HR[0] * 1.02, 0.04, 0.012], [0.045, 0.24, 0.02], [0, 0, -sd * 1.15], { noInk: 1 });
      });
    }
    /* ツノ */
    var hl = [0.24, 0.5, 0.64, 0.95][ph], hb = [0.1, 0.4, 0.55, 0.42][ph];
    [-1, 1].forEach(function (sd) {
      var hj = GR(head, sd * (dragon ? 0.2 : 0.26), HR[1] * (dragon ? 0.6 : 0.66), dragon ? -0.1 : -0.04); hj.rotation.z = -sd * (dragon ? 0.55 : 0.35); if (dragon) hj.rotation.x = -0.55;
      P(hj, hornGeo(hl, [0.075, 0.095, 0.11, 0.12][ph], hb * sd, dragon ? -0.35 : 0), HORN, [0, 0, 0], 1, null, { shiny: 1 });
      if (ph >= 2) P(hj, hornGeo(hl * 0.35, 0.05, 0.15 * sd, 0), HORND, [sd * 0.1, -0.06, -0.12], 1, [0.3, 0, -sd * 0.6]);   // 小さい ツノ
    });
    /* 竜の 頭(段階3): 長い 鼻先 + 下あご(開く)・光る 口の中・ほおの とげ */
    m.jaw = null;
    if (dragon) {
      P(head, 'sph', sk, [0, -0.13, 0.44], [0.26, 0.18, 0.5], [0.12, 0, 0]);                   // 鼻先(長い・先ほど 細い)
      P(head, 'sph', sk, [0, -0.08, 0.2], [0.33, 0.22, 0.3]);                              // ほお
      P(head, 'sph', skd, [0, -0.04, 0.5], [0.11, 0.05, 0.4], [0.22, 0, 0]);                 // 鼻すじ
      [-1, 1].forEach(function (sd) {
        P(head, 'sph', '#24103e', [sd * 0.07, 0.03, 0.84], [0.028, 0.014, 0.04], [0.5, sd * 0.4, 0], { noInk: 1 });   // 鼻の あな(上向きの 細い すじ)
        P(head, 'cone', SPK, [sd * 0.36, -0.08, -0.04], [0.06, 0.26, 0.06], [-0.5, 0, sd * 1.7], { shiny: 1 });   // ほおの とげ
        P(head, 'cone', SPK, [sd * 0.3, -0.2, -0.02], [0.045, 0.18, 0.045], [-0.3, 0, sd * 2.0], { shiny: 1 });
        P(head, 'cone', SPK, [sd * 0.26, 0.2, -0.18], [0.05, 0.22, 0.05], [-1.3, 0, sd * 0.6], { shiny: 1 });   // 頭の うしろの とげ
      });
      for (var tk = -2; tk <= 2; tk++) P(head, 'cone', '#ffffff', [tk * 0.065, -0.24, 0.72 - Math.abs(tk) * 0.1], [0.03, Math.abs(tk) === 2 ? 0.17 : 0.1, 0.03], [PI, 0, 0]);   // 上の きば
      var jaw = m.jaw = J(head, 0, -0.22, 0.16);
      P(jaw, 'sph', skd, [0, -0.04, 0.32], [0.24, 0.1, 0.46]); P(jaw, 'sph', '#f0c27a', [0, -0.075, 0.3], [0.2, 0.07, 0.4]);   // 下あご(うらは おなかと 同じ 明るい色)
      glowPart(jaw, 'box', [1, 0.45, 0.1], [0, 0.03, 0.34], [0.2, 0.03, 0.44]);           // 口の中(火が 光る)
      for (tk = -2; tk <= 2; tk++) P(jaw, 'cone', '#ffffff', [tk * 0.06, 0.05, 0.62 - Math.abs(tk) * 0.08], [0.022, Math.abs(tk) === 2 ? 0.1 : 0.07, 0.022]);
      P(jaw, 'cone', SPK, [0, -0.1, 0.02], [0.05, 0.16, 0.05], [PI - 0.5, 0, 0], { shiny: 1 });   // あごの とげ
      /* 光る目(足し算の光)と 口の 火の 光 */
      m.eyeGlow = [-1, 1].map(function (sd) { var g = GL.glow(head, '#ff3b3b', [sd * 0.13, 0.06, 0.4], 0.3, 0.75); g.userData.dyn = 1; return g; });
      m.mouthGlow = GL.glow(head, '#ff8a2a', [0, -0.22, 0.72], 0.7, 0); m.mouthGlow.userData.dyn = 1;
    }
    /* 顔の絵 */
    var fcv = document.createElement('canvas'); fcv.width = FW; fcv.height = FH;
    var ftex = new T.CanvasTexture(fcv); ftex.colorSpace = T.SRGBColorSpace; ftex.anisotropy = 4;
    var fmat = new T.MeshLambertMaterial({ map: ftex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    GL.polish(fmat, 0.05, 0);
    var face = new T.Mesh(new T.SphereGeometry(1, 30, 18, PI / 2 - 1.2, 2.4, 0.45, 1.7), fmat);
    face.scale.set(HR[0] * 1.006, HR[1] * 1.006, HR[2] * 1.006); face.renderOrder = 2;
    face.userData.noInk = 1; face.userData.dyn = 1; face.userData.ownMat = 1; face.userData.ownGeo = 1; face.userData.tex = ftex; head.add(face);
    m.face = { cv: fcv, cx: fcv.getContext('2d'), tex: ftex, key: '' };
    /* 王冠と「三世」の ねふだ(どの 段階でも 同じ大きさ = 大きくなるほど 小さく見えて 笑える) */
    var crown = m.crown = J(head, dragon ? 0.05 : 0.08, HR[1] * (dragon ? 0.92 : 0.9), dragon ? 0.06 : 0.02);
    crown.rotation.z = -0.22; if (dragon) crown.rotation.x = 0.2;
    var cs = 0.9 / s * (dragon ? 1.35 : 1);   // 段階が 上がっても ほぼ 同じ大きさに 見えるよう 逆に ちぢめる(竜の 姿は 見えるように 少しだけ 大きめ)
    crown.scale.setScalar(cs);
    P(crown, 'cyl', GOLD, [0, 0.05, 0], [0.2, 0.1, 0.2], null, { shiny: 1 });
    for (var cp2 = 0; cp2 < 5; cp2++) { var ca = cp2 / 5 * PI * 2; P(crown, 'cone', GOLD, [Math.sin(ca) * 0.17, 0.17, Math.cos(ca) * 0.17], [0.05, 0.14, 0.05], null, { shiny: 1 }); P(crown, 'sph', '#ff4d6d', [Math.sin(ca) * 0.2, 0.05, Math.cos(ca) * 0.2], 0.03, null, { shiny: 1 }); }
    var tag = new T.Mesh(GL.geo.plane, new T.MeshLambertMaterial({ map: tagTex(), side: T.DoubleSide })); tag.userData.ownMat = 1; tag.userData.noInk = 1;
    var tagJ = m.tag = J(crown, 0.12, 0.05, 0.2); tagJ.rotation.set(0, -0.3, 0.25);
    tag.position.set(0.05, -0.07, 0); tag.scale.set(0.2, 0.125, 1); tagJ.add(tag);
    P(tagJ, 'cyl', '#5a3d2b', [0.0, -0.0, 0], [0.006, 0.05, 0.006], null, { noInk: 1 });
    /* うしろの 光(体の ふちを 暗い空から 浮かせる)。段階3は あつい 赤だいだい、段階2は 赤むらさき */
    m.aura = null;
    if (ph >= 2) { m.aura = GL.glow(root, dragon ? '#ff4a3a' : '#c040a0', [0, dragon ? 1.5 : 1.1, -0.7], dragon ? 5.2 : 3.2, dragon ? 0.5 : 0.35); m.aura.userData.dyn = 1; m.aura.renderOrder = -1; m.aura.material.depthTest = true; m.aura.userData.a0 = dragon ? 0.5 : 0.32; m.aura.userData.s0 = dragon ? 5.2 : 3.2; }
    GL.shadow(root, dragon ? 1.15 : 0.75, 0.55);
    /* まとめる */
    var js = [root, hips, torso, neck, head, crown, tagJ].concat(m.legs, m.legs.map(function (l) { return l.userData.foot; }), m.arms, m.arms.map(function (a) { return a.userData.hand; }), m.tail, [tp], m.wings, m.props);
    if (m.cape) js.push(m.cape); if (m.jaw) js.push(m.jaw);
    js.forEach(function (g) { GL.bake(g); });
    /* まとめた形に 段階ごとの ふちの光の 材質を(段階0は いままでの やさしい光のまま) */
    if (ph >= 1) root.traverse(function (o) { if (o.isMesh && o.userData.baked) o.material = bossMat(ph, !!(o.material.userData && o.material.userData.look && o.material.userData.look.value.x > 0.2)); });
    root.scale.setScalar(s);
    /* 光らせる・黒くする ときのための 材質の 控え */
    m.meshes = []; root.traverse(function (o) { if ((o.isMesh) && !o.userData.isInk && o !== face) m.meshes.push(o); });
    m.look = 'normal';
    m.HR = HR;
    return m;
  }
  var DARK = null, WHITE = null;
  function setLook(m, look) {
    if (m.look === look) return; m.look = look;
    if (!DARK) { DARK = new T.MeshBasicMaterial({ color: '#170826' }); WHITE = new T.MeshBasicMaterial({ color: '#fff8e8' }); }
    m.meshes.forEach(function (o) {
      if (o.userData.mat0 === undefined) o.userData.mat0 = o.material;
      o.material = look === 'dark' ? DARK : look === 'white' ? WHITE : o.userData.mat0;
    });
    m.face.mesh = m.face.mesh || null;
    m.root.traverse(function (o) { if (o.userData.tex && o.isMesh && o.material && o.material.map === o.userData.tex) o.visible = look === 'normal'; });
    if (m.eyeGlow) m.eyeGlow.forEach(function (g) { g.visible = look !== 'white'; });
    if (m.mouthGlow) m.mouthGlow.visible = look === 'normal';
    if (m.chestGlow) m.chestGlow.visible = look === 'normal';
    if (m.aura) m.aura.visible = look === 'normal';
  }

  /* =====================================================================
     動かす(1体の 大魔王 = 4つの 形を 持ち、いまの 段階だけ 見せる)
     ===================================================================== */
  function create(opts) {
    opts = opts || {};
    var b = { t: 0, ph: 0, mood: 'normal', act: null, actT: 0, hurtT: -1, hurtK: 0, dead: -1, models: [], mo: null, fx: opts.fx || null, calm: !!opts.calm };
    var root = b.root = new T.Group(); root.name = 'BOSS';
    var holder = GR(root);   // ゆれ・前へ出る 用
    b.holder = holder;
    function model(ph) { if (!b.models[ph]) { b.models[ph] = build(ph); b.models[ph].root.visible = false; holder.add(b.models[ph].root); } return b.models[ph]; }
    b.prepare = function (ph) { model(ph); };
    b.setPhase = function (ph) {
      ph = Math.max(0, Math.min(3, ph | 0)); b.ph = ph;
      for (var i = 0; i < 4; i++) if (b.models[i]) b.models[i].root.visible = i === ph;
      var m = model(ph); m.root.visible = true; setLook(m, 'normal'); b.mo = null;
    };
    b.cur = function () { return model(b.ph); };
    b.height = function (ph) { ph = ph == null ? b.ph : ph; return SIZE[ph] * (HEADY[ph] + 0.5 + 0.36); };
    b.setMood = function (md) { b.mood = md || 'normal'; };
    b.act = function (kind) { b.actName = kind; b.actT = 0; };
    b.hurt = function (k) { b.hurtT = 0; b.hurtK = Math.max(0.3, Math.min(1.6, k || 0.6)); };
    b.die = function () { b.dead = 0; b.actName = null; };
    /* 変身: 白く光る → 黒い影が ふくらむ(けむり・いなずま)→ 新しい 影 → ピカッ → 新しい姿 */
    b.morph = function (to, dur) { model(to); b.mo = { from: b.ph, to: to, t: 0, dur: dur || 2, fired: {} }; };
    /* 部位の 位置 */
    var _a = new T.Vector3();
    b.anchor = function (name, out) {
      out = out || new T.Vector3(); var m = model(b.ph); root.updateMatrixWorld(true);
      var o = m.head, p = V(0, 0, 0);
      if (name === 'mouth') p.set(0, b.ph === 3 ? -0.24 : -0.18, b.ph === 3 ? 0.84 : 0.42);
      else if (name === 'head') p.set(0, 0.2, 0.2);
      else if (name === 'top') p.set(0, 0.75, 0);
      else if (name === 'chest') { o = m.torso; p.set(0, 0.6, 0.5); }
      else if (name === 'handR') { o = m.arms[0].userData.hand; }
      else if (name === 'handL') { o = m.arms[1].userData.hand; }
      else if (name === 'tail') { o = m.tail[m.tail.length - 1]; }
      else if (name === 'feet') { o = m.root; p.set(0, 0.05, 0.3); }
      return out.copy(p).applyMatrix4(o.matrixWorld);
    };

    /* ---------- 顔 ---------- */
    var blinkT = 2, blink = false;
    function faceOf(m, look) {
      var f = {}, k, base = BASEF[m.ph], md = MOODF[b.mood];
      for (k in base) f[k] = base[k];
      if (md) for (k in md) f[k] = md[k];
      if (m.ph === 3) { f.eye = 'glow'; f.red = 0; f.vein = 0; f.blush = 0; f.glowCol = b.mood === 'charge' ? '#ffe066' : b.mood === 'cry' ? '#8fd3ff' : b.mood === 'asleep' || b.mood === 'sleepy' ? '#ff9a9a' : '#ff3b3b'; if (b.mood === 'asleep') f.eye = 'closed'; if (b.mood === 'laugh') f.eye = 'happy'; if (b.mood === 'cry') f.tears = 1; }
      if (look.hurt) { f.eye = 'x'; f.mouth = m.ph === 3 ? 'roar' : 'wavy'; }
      if (look.dead) { f.eye = 'swirl'; f.mouth = 'o'; f.tears = 0; }
      if (look.act === 'roar' || look.act === 'big') { if (m.ph < 3) f.mouth = 'open'; }
      if (look.act === 'heal') { f.eye = 'happy'; f.mouth = 'o'; }
      if (blink && (f.eye === 'round' || f.eye === 'derp' || f.eye === 'side' || f.eye === 'teary' || f.eye === 'wide')) f.eye = 'closed';
      f.ph = m.ph; f.skin = SK[m.ph];
      return f;
    }
    function paint(m, f) {
      var key = JSON.stringify(f) + (f.tears || f.eye === 'swirl' ? Math.floor(b.t * 12) : '');
      if (key === m.face.key) return; m.face.key = key;
      drawBossFace(m.face.cx, f, b.t); m.face.tex.needsUpdate = true;
    }

    /* ---------- 毎フレーム ---------- */
    var K = {};   // なめらかに 近づける 値
    function sm(name, v, k) { if (K[name] == null) K[name] = v; K[name] += (v - K[name]) * k; return K[name]; }
    var fxT = 0;
    b.update = function (dt, cam) {
      dt = Math.min(dt || 0, 0.1); b.t += dt; var t = b.t, fx = b.fx; BTIME.value = t;
      var m = model(b.ph);
      /* --- 変身 --- */
      var look = {}, grow = 1, wob = 0;
      if (b.mo) {
        var mo = b.mo; mo.t += dt; var u = mo.t / mo.dur, mf = model(mo.from), mt = model(mo.to), center = V(0, b.height(mo.from) * 0.5, 0).applyMatrix4(root.matrixWorld);
        function once(k, fn) { if (!mo.fired[k]) { mo.fired[k] = 1; fn(); } }
        if (u < 0.14) { mf.root.visible = true; mt.root.visible = false; setLook(mf, 'white'); grow = 1 + 0.04 * Math.sin(u * 80); once('f0', function () { if (fx) { fx.flash(center, '#ffffff', 9, 0.5); fx.ringV(center, '#e9d2ff', 0.5, 4, 0.5, cam); } }); }
        else if (u < 0.52) {
          setLook(mf, 'dark'); var k2 = seg(u, 0.14, 0.52); grow = 1 + ease(k2) * (SIZE[mo.to] / SIZE[mo.from] - 1) * 0.8; wob = Math.sin(t * 38) * 0.03 * k2;
          if (fx) { fxT -= dt; if (fxT <= 0) { fxT = 0.06; fx.puff(V(center.x, 0.2, center.z + 0.3), '#6a3a8e', 2, b.height(mo.from) * 0.5, 1.2 * SIZE[mo.to], 1.0, 1.2, 0.8); fx.add({ p: V(center.x + (Math.random() - 0.5) * 3, center.y + (Math.random() - 0.5) * 2.5, center.z + 0.6), col: '#c08aff', s: 0.5, s1: 0, life: 0.5 }); } }
          once('b1', function () { if (fx) { var c2 = center.clone(); fx.bolt(V(c2.x - 2.6, c2.y + 3.2, c2.z + 0.8), V(c2.x - 0.4, c2.y, c2.z + 0.8), '#c88cff', 0.09, 0.32); } });
          if (k2 > 0.5) once('b2', function () { if (fx) { var c3 = center.clone(); fx.bolt(V(c3.x + 2.8, c3.y + 3.4, c3.z + 0.8), V(c3.x + 0.5, c3.y + 0.3, c3.z + 0.8), '#ffe066', 0.1, 0.34); fx.ring(V(c3.x, 0, c3.z), '#c08aff', 0.6, 4.5, 0.7, 0); } });
        } else if (u < 0.74) {
          mf.root.visible = false; mt.root.visible = true; setLook(mt, 'dark'); var k3 = seg(u, 0.52, 0.74);
          grow = (SIZE[mo.from] / SIZE[mo.to]) * lerp(1 + (SIZE[mo.to] / SIZE[mo.from] - 1) * 0.8, SIZE[mo.to] / SIZE[mo.from] * 1.08, ease(k3));
          wob = Math.sin(t * 30) * 0.02;
          if (fx) { fxT -= dt; if (fxT <= 0) { fxT = 0.08; fx.puff(V(center.x, 0.3, center.z + 0.3), '#4a2a6e', 2, b.height(mo.to) * 0.4, 1.4 * SIZE[mo.to], 0.9, 1.6, 0.7); } }
        } else {
          mf.root.visible = false; mt.root.visible = true; var k4 = seg(u, 0.74, 1);
          once('f1', function () { setLook(mt, 'white'); if (fx) { var c4 = V(0, b.height(mo.to) * 0.55, 0).applyMatrix4(root.matrixWorld); fx.flash(c4, '#fff2c0', 12, 0.55); fx.burst(c4, '#ffe066', 40, 5, 0.5, 1.0, 1); fx.ring(V(c4.x, 0, c4.z), '#ffe066', 0.5, 6, 0.8, 0); fx.puff(V(c4.x, 0.2, c4.z + 0.5), '#e8dcff', 10, 2.5, 1.5, 1.2, 1.0, 0.7); } });
          if (k4 > 0.2) setLook(mt, 'normal');
          grow = 1 + 0.08 * Math.sin(k4 * PI) * (1 - k4);
          look.act = 'roar';
        }
        if (u >= 1) { b.setPhase(mo.to); b.mo = null; b.actName = 'roar'; b.actT = 0.25; }
        m = b.mo ? (u < 0.52 ? mf : mt) : model(b.ph);
      }
      /* --- 目パチ --- */
      blinkT -= dt; if (blinkT <= 0) { blink = !blink; blinkT = blink ? 0.12 : 2 + Math.random() * 3; }
      /* --- ポーズの 目標 --- */
      var ph = m.ph, md = b.mood, at = b.actName, a = b.actT;
      if (at) { b.actT += dt; a = b.actT; }
      var br = Math.sin(t * (md === 'asleep' ? 1.2 : 2.2));
      var X = { hipY: 0, lean: 0, twist: 0, roll: 0, hx: 0, hy: 0, hz: 0, aRx: 0.35, aRz: -0.35, aLx: 0.35, aLz: 0.35, lLx: 0, lRx: 0, fwd: 0, jump: 0, jaw: ph === 3 ? 0.3 + 0.06 * br : 0, flap: 0.25, flapS: 1.6, tail: 0.35, tailS: 2.2, cape: 0, sq: br * 0.012, hurt: 0, spinY: 0 };
      if (ph === 0) { X.aRx = 1.1; X.aRz = -0.2; X.aLx = 1.0; X.aLz = 0.25; }   // マグと 新聞を 前に
      if (ph === 3) { X.aRx = 0.62; X.aRz = -0.62; X.aLx = 0.62; X.aLz = 0.62; X.lean = 0.06; X.hx = -0.1; X.hy = -0.36; X.twist = 0.14; }   // 竜: ツメを 前に 広げて 見おろす
      /* 気分 */
      if (md === 'angry') { X.hipY = Math.abs(Math.sin(t * 18)) * 0.02; X.aRz = -0.15; X.aLz = 0.15; X.aRx = 0.6; X.aLx = 0.6; X.lean = 0.12; X.roll = Math.sin(t * 40) * 0.02; if (fx && Math.random() < dt * 5) { var hp = b.anchor('top'); fx.puff(V(hp.x + (Math.random() < 0.5 ? -0.5 : 0.5) * SIZE[ph], hp.y, hp.z), '#ffffff', 1, 0.15, 0.5, 0.7, 1.4, 0.8); } }
      else if (md === 'boast') { X.hx = -0.25; X.lean = -0.12; X.aRx = 0.2; X.aRz = -1.0; X.aLx = -0.4; X.aLz = 2.3; if (fx && Math.random() < dt * 3) { var hp2 = b.anchor('top'); fx.stars(V(hp2.x + 0.6 * SIZE[ph], hp2.y, hp2.z + 0.3), '#fff3a0', 1, 0.6, 0.35); } }
      else if (md === 'careless') { X.lean = -0.22; X.hx = -0.15; X.hz = 0.15; X.aRx = -0.3; X.aRz = -2.6; X.aLx = -0.3; X.aLz = 2.6; }
      else if (md === 'cry') { X.hx = 0.3; X.lean = 0.15; X.aRx = 2.2; X.aRz = -0.6; X.aLx = 2.2; X.aLz = 0.6; X.hipY = Math.abs(Math.sin(t * 7)) * 0.02; X.flap = 0.05; X.tail = 0.05; if (fx && Math.random() < dt * 6) { var hp3 = b.anchor('head'); fx.add({ p: V(hp3.x + (Math.random() < 0.5 ? -0.25 : 0.25) * SIZE[ph], hp3.y - 0.1, hp3.z + 0.3 * SIZE[ph]), v: [(Math.random() - 0.5) * 1.2, 1.2, 0.4], g: -6, col: '#8fd3ff', s: 0.16 * SIZE[ph], s1: 0.1, life: 0.7 }); } }
      else if (md === 'sleepy') { X.hz = 0.2 + Math.sin(t * 0.9) * 0.08; X.hx = 0.15; X.aRx = 0.1; X.aLx = 0.1; X.flap = 0.05; }
      else if (md === 'asleep') { X.hz = 0.35; X.hx = 0.35; X.lean = 0.1; X.aRx = 0.05; X.aRz = -0.15; X.aLx = 0.05; X.aLz = 0.15; X.flap = 0.02; X.tail = 0.05; X.sq = br * 0.03; if (fx && Math.random() < dt * 1.2) { var hp4 = b.anchor('top'); fx.add({ kind: 'z', p: V(hp4.x + 0.5 * SIZE[ph], hp4.y, hp4.z + 0.3), v: [0.5, 0.6, 0], col: '#e6dcff', s: 0.35 * SIZE[ph], s1: 0.6 * SIZE[ph], life: 2.2, fade: 0.5 }); } }
      else if (md === 'taunt') { X.aRx = 1.5 + Math.sin(t * 9) * 0.35; X.aRz = -0.2; X.aLz = 0.8; X.aLx = -0.2; X.hz = -0.1; X.hx = -0.1; }
      else if (md === 'hungry') { X.aRx = 0.8; X.aRz = 0.4; X.aLx = 0.8; X.aLz = -0.4; X.hx = 0.2; X.sq = Math.sin(t * 14) * 0.02 * (Math.sin(t * 1.5) > 0.6 ? 1 : 0); }
      else if (md === 'lonely') { X.hy = 0.7; X.hx = 0.2; X.lean = 0.12; X.aRx = 0.1; X.aLx = 0.1; X.aRz = -0.1; X.aLz = 0.1; X.flap = 0.03; X.tail = 0.05; }
      else if (md === 'laugh') { X.hipY = Math.abs(Math.sin(t * 11)) * 0.06; X.hx = -0.3; X.lean = -0.15; X.aRx = 1.4; X.aRz = 0.1; X.aLx = 1.4; X.aLz = -0.1; X.sq = Math.sin(t * 22) * 0.025; }
      else if (md === 'charge') { X.roll = Math.sin(t * 50) * 0.015; X.aRx = -0.2; X.aRz = -2.4; X.aLx = -0.2; X.aLz = 2.4; X.hx = -0.2; X.flap = 0.6; X.flapS = 6; X.jaw = ph === 3 ? 0.35 : 0;
        if (fx && Math.random() < dt * 22) { var cc = V(0, b.height() * 0.5, 0).applyMatrix4(root.matrixWorld); var ang = Math.random() * PI * 2, rr = 1.5 * SIZE[ph]; fx.add({ p: V(cc.x + Math.cos(ang) * rr, 0.1, cc.z + Math.sin(ang) * rr * 0.5 + 0.5), v: [-Math.cos(ang) * 0.6, 2.2 + Math.random() * 1.5, 0], col: Math.random() < 0.5 ? '#ffe066' : '#c080ff', s: 0.25, s1: 0, life: 1.0 }); } }
      else if (md === 'shaken') { X.hx = -0.1; X.aRx = 0.9; X.aRz = -0.9; X.aLx = 0.9; X.aLz = 0.9; X.flap = 0; X.tail = 0; }
      /* 技 */
      var S2 = SIZE[ph];
      if (at === 'claw') { var c0 = bump(a, 0, 0.35), c1 = bump(a, 0.25, 0.6); X.aRx = lerp(X.aRx, 2.6, c0) - c1 * 3.0; X.aRz = lerp(X.aRz, -0.6, c0); X.twist = -0.5 * c0 + 0.5 * c1; X.fwd = 0.5 * c1; X.lean = 0.3 * c1;
        if (a > 0.3 && !b._clawFx) { b._clawFx = 1; if (fx && cam) { var hpR = b.anchor('handR'); fx.slash(hpR.clone().add(V(0, -0.3, 0.6)), '#ff9ad0', 1.3 * S2, -0.7, 0.35, cam); fx.slash(hpR.clone().add(V(0.2, -0.5, 0.7)), '#ffffff', 1.0 * S2, -0.7, 0.3, cam); } } if (a > 0.9) endAct(); }
      else if (at === 'stomp') { var s1 = bump(a, 0, 0.6); X.jump = s1 * 0.5 * (ph === 0 ? 0.6 : 1); X.lLx = -0.6 * s1; X.lRx = -0.3 * s1; X.aRz = -1.2 * s1 - 0.3; X.aLz = 1.2 * s1 + 0.3; X.sq = a > 0.6 && a < 0.8 ? -0.08 : X.sq;
        if (a > 0.6 && !b._stFx) { b._stFx = 1; if (fx) { var fp = b.anchor('feet'); fx.ring(fp, '#ffd9a0', 0.4, 4 * S2, 0.6, 0); fx.puff(V(fp.x, 0.2, fp.z + 0.3), '#d8c6b0', 12, 1.4 * S2, 0.9, 1.0, 0.6, 0.8); } if (b.onShake) b.onShake(0.6); } if (a > 1.0) endAct(); }
      else if (at === 'tail') { var tt1 = seg(a, 0, 0.75); X.spinY = Math.sin(tt1 * PI) * 2.4 * (tt1 < 0.5 ? 1 : 1); X.tail = 0.9; X.tailS = 9;
        if (a > 0.35 && !b._tlFx) { b._tlFx = 1; if (fx && cam) { var tp2 = b.anchor('tail'); fx.slash(tp2, '#ffe066', 1.6 * S2, 0.2, 0.35, cam); } } if (a > 0.9) endAct(); }
      else if (at === 'wave' || at === 'breath') {
        var w1 = bump(a, 0, 1.2); if (at === 'wave') { X.aRx = lerp(X.aRx, -0.4, w1); X.aRz = lerp(X.aRz, -2.5, w1); X.aLx = lerp(X.aLx, -0.4, w1); X.aLz = lerp(X.aLz, 2.5, w1); X.hx = -0.2 * w1; }
        else { X.lean = 0.35 * w1; X.hx = 0.2 * w1; X.jaw = ph === 3 ? 0.6 * w1 : 0; look.act = 'roar'; }
        if (a > 0.35 && a < 1.1 && fx) { fxT -= dt; if (fxT <= 0) { fxT = 0.035;
          if (at === 'wave') { var fp2 = b.anchor('feet'); if (!b._wvFx) { b._wvFx = 1; fx.ring(fp2, '#b070ff', 0.5, 7, 0.9, 0); fx.ring(fp2, '#4a1c6e', 0.5, 6, 1.1, 0.05); } fx.puff(V(fp2.x + (Math.random() - 0.5) * 5, 0.3, fp2.z + 1 + Math.random() * 4), '#5b2a86', 1, 0.5, 1.2, 0.9, 0.8, 0.75); }
          else { var mp = b.anchor('mouth');
            if (ph === 3) {   // 竜は 火の いき(芯は 黄色・外は だいだい・うしろに けむり)
              var fv = [(Math.random() - 0.5) * 2.4, -1.2 + (Math.random() - 0.5) * 1.2, 7 + Math.random() * 3];
              fx.add({ p: mp, v: fv, col: Math.random() < 0.4 ? '#fff0a0' : '#ffb040', a: 1, s: 0.5 * S2, s1: 2.2 * S2, life: 0.75, drag: 0.8, fade: 0.5 });
              fx.add({ p: mp, v: [fv[0] * 1.2, fv[1], fv[2] * 0.9], col: '#ff5a2a', a: 0.9, s: 0.7 * S2, s1: 2.8 * S2, life: 0.9, drag: 0.9, fade: 0.6 });
              if (Math.random() < 0.5) fx.add({ kind: 'smoke', p: mp, v: [fv[0], fv[1] + 1.2, fv[2] * 0.7], col: '#4a2030', a: 0.7, s: 0.6 * S2, s1: 2.4 * S2, life: 1.2, drag: 0.7, fade: 0.6, delay: 0.15 });
            } else fx.add({ kind: 'smoke', p: mp, v: [(Math.random() - 0.5) * 2, -0.6 + (Math.random() - 0.5), 5 + Math.random() * 2], col: Math.random() < 0.3 ? '#8a3ab8' : '#2a1238', a: 0.85, s: 0.4 * S2, s1: 1.8 * S2, life: 1.1, drag: 0.6, fade: 0.5 }); }
        } }
        if (a > 1.35) endAct(); }
      else if (at === 'heal') { var h1 = bump(a, 0, 1.3); X.aRx = lerp(X.aRx, 2.5, h1); X.aRz = lerp(X.aRz, 0.5, h1); X.hx = -0.15 * h1; look.act = 'heal'; if (a > 0.6 && !b._hlFx) { b._hlFx = 1; if (fx) { var c5 = V(0, b.height() * 0.5, 0).applyMatrix4(root.matrixWorld); fx.burst(c5, '#9df29d', 16, 2, 0.35, 1.0, 1); fx.stars(c5, '#c8ffc0', 5, 1.5, 0.3); } } if (a > 1.4) endAct(); }
      else if (at === 'charge') { var g1 = ease(seg(a, 0, 0.5)); X.aRx = -0.3; X.aRz = -2.5 * g1; X.aLx = -0.3; X.aLz = 2.5 * g1; X.hx = -0.3 * g1; look.act = 'roar'; if (a > 1.0) endAct(); }
      else if (at === 'big' || at === 'meteor') { var g2 = seg(a, 0, 0.5), g3 = bump(a, 0.45, 0.9); X.aRx = lerp(-0.3, 2.2, g2); X.aRz = lerp(-2.6, -0.5, g2); X.aLx = lerp(-0.3, 2.2, g2); X.aLz = lerp(2.6, 0.5, g2); X.fwd = 0.8 * g3; X.lean = 0.4 * g3; X.jump = 0.2 * bump(a, 0, 0.45); X.jaw = ph === 3 ? 0.7 * g3 : 0; look.act = 'big'; if (a > 1.6) endAct(); }
      else if (at === 'roar') { var r1 = bump(a, 0, 1.0); X.hx = -0.35 * r1; X.lean = -0.15 * r1; X.aRz = -1.4 * r1 - 0.2; X.aLz = 1.4 * r1 + 0.2; X.aRx = 0.5; X.aLx = 0.5; X.jaw = ph === 3 ? 0.75 * r1 : 0; X.flap = 0.6; X.flapS = 5; look.act = 'roar'; if (a > 1.1) endAct(); }
      else if (at === 'lunge') { var l1 = bump(a, 0, 0.35); X.fwd = 0.6 * l1; X.lean = 0.25 * l1; if (a > 0.4) endAct(); }
      else if (at === 'none') { endAct(); }
      /* ひるむ */
      if (b.hurtT >= 0) { b.hurtT += dt; var hk = Math.exp(-b.hurtT * 7) * b.hurtK; X.hurt = hk; X.lean -= 0.35 * hk; X.hx -= 0.3 * hk; X.roll += Math.sin(b.hurtT * 50) * 0.06 * hk; X.fwd -= 0.35 * hk; if (b.hurtT < 0.35) look.hurt = 1; if (b.hurtT > 1.2) b.hurtT = -1; }
      /* たおされた: ぐるぐる 回って ちぢむ */
      var dieS = 1;
      if (b.dead >= 0) { b.dead += dt; look.dead = 1; X.spinY = b.dead * b.dead * 14; X.jump = Math.sin(Math.min(1, b.dead / 1.6) * PI) * 1.2; dieS = Math.max(0.001, 1 - Math.pow(Math.min(1, b.dead / 2.2), 2)); X.aRz = -2.4; X.aLz = 2.4; }
      /* ゆらゆら(ふだん) */
      if (!b.calm) { X.hz += Math.sin(t * 0.8) * 0.04; X.twist += Math.sin(t * 0.6) * 0.06; }
      /* --- 組み立て --- */
      var kk = 1 - Math.exp(-dt * 12), kS = 1 - Math.exp(-dt * 6);
      var isAct = !!at, kA = isAct ? 1 - Math.exp(-dt * 20) : kk;
      m.hips.position.y = 0.36 + sm('hipY', X.hipY, kk) + X.jump;
      m.hips.scale.set(1 - X.sq * 0.6, 1 + X.sq, 1 - X.sq * 0.6);
      m.torso.rotation.set(sm('lean', X.lean, kA), sm('twist', X.twist, kA), sm('roll', X.roll, kk));
      m.neck.rotation.set(sm('hx', X.hx, kk), sm('hy', X.hy, kS), sm('hz', X.hz, kS));
      var aR = m.arms[0], aL = m.arms[1];
      aR.rotation.set(-sm('aRx', X.aRx, kA), 0, sm('aRz', X.aRz, kA)); aL.rotation.set(-sm('aLx', X.aLx, kA), 0, sm('aLz', X.aLz, kA));
      m.legs[0].rotation.x = sm('lRx', X.lRx, kA); m.legs[1].rotation.x = sm('lLx', X.lLx, kA);
      var tA = sm('tail', X.tail, kS), tS = X.tailS;
      var tY = m.tailYaw;
      m.tail.forEach(function (j, i) { j.rotation.y = (tY ? tY[i] || 0 : 0) + Math.sin(t * tS - i * 0.7) * tA * (i === 0 ? 0.5 : 0.55) * (tY ? 0.6 : 1); j.rotation.x = (i === 0 ? (tY ? -0.2 : -0.5) : (tY ? 0.08 : 0.18)) + Math.sin(t * tS * 0.5 - i) * 0.05; });
      var fl = sm('flap', X.flap, kS);
      m.wings.forEach(function (w) { var sd = w.userData.sd, by = w.userData.by == null ? 0.45 : w.userData.by, bz = w.userData.bz == null ? 0.15 : w.userData.bz; w.rotation.y = sd * (by + Math.sin(t * X.flapS) * fl * 0.8); w.rotation.z = sd * (bz + Math.sin(t * X.flapS + 0.6) * fl * 0.45); });
      if (m.jaw) m.jaw.rotation.x = sm('jaw', X.jaw, kA);
      if (m.chestGlow) m.chestGlow.material.opacity = 0.45 + 0.2 * Math.sin(t * 4);
      if (m.mouthGlow) { var jo = K.jaw || 0; m.mouthGlow.material.opacity = Math.min(0.95, 0.12 + jo * 1.5) * (0.85 + 0.15 * Math.sin(t * 17)); var ms = 0.55 + jo * 1.4; m.mouthGlow.scale.set(ms, ms, 1); }
      if (m.cape) m.cape.rotation.x = 0.12 + Math.sin(t * 1.7) * 0.03 + sm('lean', X.lean, 0) * -0.5;
      if (m.tag) m.tag.rotation.z = 0.25 + Math.sin(t * 3.1) * 0.15;
      if (m.mug && ph === 0) m.mug.rotation.x = -1.1 + (md === 'boast' || md === 'careless' ? 0.6 : 0);
      if (m.eyeGlow) { var eg = b.mood === 'charge' ? '#ffe066' : '#ff3b3b'; m.eyeGlow.forEach(function (g) { g.material.color.set(eg); g.material.opacity = 0.55 + 0.3 * Math.sin(t * 4); }); }
      if (m.aura) { var a0 = m.aura.userData.a0 || 0.38; m.aura.material.opacity = (b.mood === 'charge' ? a0 + 0.3 : a0) + 0.1 * Math.sin(t * 2.5); var as = (m.aura.userData.s0 || 5.4) * (1 + 0.04 * Math.sin(t * 3)); m.aura.scale.set(as, as, 1); if (b.mood === 'charge') m.aura.material.color.set('#ffb03a'); else m.aura.material.color.set(ph === 3 ? '#ff4a3a' : '#c040a0'); }
      holder.position.set(0, 0, sm('fwd', X.fwd, kA) * SIZE[ph]);
      holder.rotation.y = X.spinY + wob;
      holder.scale.setScalar(grow * dieS);
      /* 顔 */
      if (!b.mo || m.look === 'normal') paint(m, faceOf(m, look));
      b.jumpY = X.jump;
    };
    function endAct() { b.actName = null; b.actT = 0; b._clawFx = b._stFx = b._tlFx = b._wvFx = b._hlFx = 0; }
    b.dispose = function () { b.models.forEach(function (m) { if (m) GL.dispose(m.root); }); GL.dispose(root); };
    b.setPhase(opts.phase || 0);
    return b;
  }

  BOSS3D = { create: create, SIZE: SIZE, drawFace: drawBossFace };

  /* =====================================================================
     試す印: #noinstall&gltest=boss(4段階を 順に・変身も)
        &ph=2(その段階だけ)&mood=angry &act=claw &morph=1(変身を くりかえす)
     ===================================================================== */
  var HS = location.hash || '';
  function prm(k) { var mm = new RegExp('[#&]' + k + '=([^&]*)').exec(HS); return mm ? decodeURIComponent(mm[1]) : null; }
  if (prm('gltest') !== 'boss') return;
  var sc = new T.Scene(); sc.background = new T.Color('#2a1f4a');
  GL.lights(sc, { sky: 0xd8c8ff, ground: 0x4a2a5a, hemi: 1.8, dir: 1.3 });
  P(sc, 'cyl', '#4a3a66', [0, -0.05, 0], [5, 0.1, 5]);
  var fx = FX3D.create(sc), boss = create({ fx: fx });
  sc.add(boss.root);
  var cam = new T.PerspectiveCamera(30, 1, 0.1, 100);
  var fixPh = prm('ph'), info = '';
  if (fixPh != null) boss.setPhase(+fixPh);
  if (prm('mood')) boss.setMood(prm('mood'));
  var step = -1;
  GL.view('gltest', { scenes: ['gltest'], scene: sc, camera: cam, fov: 30, update: function (dt) {
    var k = Math.floor(G.t / 3.2);
    if (k !== step && fixPh == null) {
      step = k;
      if (prm('morph')) { var to = (boss.ph + 1) % 4; if (to === 0) boss.setPhase(0); else boss.morph(to, 2); info = '変身 → ' + to; }
      else { boss.setPhase(k % 4); info = '段階 ' + (k % 4); }
    }
    if (prm('act') && !boss.actName && Math.floor(G.t * 10) % 25 === 0) boss.act(prm('act'));
    boss.update(dt, cam); fx.update(dt, cam);
    var h = boss.height(Math.max(boss.ph, boss.mo ? boss.mo.to : 0));
    var d = h * 2.7 + 5, lo = prm('low');
    cam.position.set(Math.sin(G.t * 0.25) * 2.0, lo ? h * 0.2 : h * 0.55, d); cam.lookAt(0, h * 0.55, 0);
  } });
  SCENES.gltest = { enter: function () { if (window.HUD) HUD.hide(); }, draw: function () {
    txt('大魔王 3D ' + info, 195, 40, 18, '#fff', 'center', 900, null);
    txt(GL.info.fps + 'fps  描く回数 ' + GL.info.calls + '  三角 ' + GL.info.tris, 195, 760, 13, '#e6dcff', 'center', 800, null);
  } };
  window.__boss = boss;
  setTimeout(function () { go('gltest'); }, 0);
});
