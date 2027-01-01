'use strict';
/* =====================================================================
   3D の土台(gl.js)
   - three.js(vendor/three/three.module.js・r186)を「普通の script」から import() で読み、window.THREE に入れる。
     importmap は使わない(古い iPhone で真っ白になるため)。
   - 読めなかったら(古い iPhone は three r186 を読めない・WebGL2 が無い など)GL.ok は false のまま = 今の 2D で全部遊べる。
   - 3D を描く canvas#gl は canvas#game(2D)の「下」。3D がある場面では 2D は背景を描かず、字・効果だけを上にのせる。
   - 3D を使う script(hero3d.js など)は、中身を GL.def(function (THREE) { ... }) で包む。three が読めたときだけ動く。
   使い方の約束は docs/interfaces.md の「3D(gl.js)」の節。
   ===================================================================== */
var GL = (function () {
  var HASH = location.hash || '';
  var X = {
    ok: false,        // three が読めて 3D が使える
    failed: false,    // 読めなかった(= 2D のまま)
    T: null,          // THREE
    renderer: null, canvas: null,
    Q: { lvl: 0 },    // 画質の段階(0 = いちばんきれい … 3 = いちばん軽い)
    info: { fps: 0, calls: 0, tris: 0, ms: 0 },
    COL: {            // 色の約束(index.html の CSS と同じ色)
      ink: '#5a3d2b', cream: '#fff6e6', bg: '#f3e3c8', gold: '#ffd84d', goldD: '#d9a400', pink: '#ff8fc8', sky: '#8fd3ff',
      leaf: '#9be38a', orange: '#ffb35c', red: '#ff6a6a', night: '#2a1f4a', lav: '#e9e0ff', skin: '#ffd9b3', hair: '#7a4a2a'
    }
  };
  var defs = [], whens = [], views = [], portals = [];

  /* ---------- 読みこみ ---------- */
  X.def = function (fn) { if (X.ok) runDef(fn); else if (!X.failed) defs.push(fn); };
  X.when = function (fn) { if (X.ok) { try { fn(); } catch (e) { console.error(e); } } else if (!X.failed) whens.push(fn); };
  function runDef(fn) { try { fn(X.T); } catch (e) { console.error('[GL] 3D の部品でエラー', e); } }
  function fail(why) {
    X.failed = true; X.ok = false; defs = []; whens = [];
    var cv = document.getElementById('gl'); if (cv) cv.style.display = 'none';
    if (why) console.warn('[GL] 3D は使わない(2D のまま):', why);
  }
  function boot() {
    if (/[#&]no3d/.test(HASH)) { fail('#no3d'); return; }
    var imp, url;
    try { imp = new Function('u', 'return import(u)'); url = new URL('vendor/three/three.module.js', document.baseURI).href; }
    catch (e) { fail('import() が使えない'); return; }
    var p; try { p = imp(url); } catch (e) { fail('import() が使えない'); return; }
    p.then(function (mod) {
      try { window.THREE = mod; X.T = mod; setup(); }
      catch (e) { fail(e && e.message); return; }
      X.ok = true;
      var d = defs; defs = []; d.forEach(runDef);
      resize();
      var w = whens; whens = []; w.forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } });
    }, function (e) { fail('three.js を読めない ' + (e && e.message)); });
  }

  /* ---------- 描く台 ---------- */
  var T, R, OL, LOOK, VCOL = {}, MATS = {};
  function setup() {
    T = X.T;
    var cv = document.getElementById('gl'); if (!cv) throw new Error('canvas#gl が無い');
    X.canvas = cv;
    if (/[#&]lq/.test(HASH)) X.Q.lvl = 3;
    R = new T.WebGLRenderer({ canvas: cv, antialias: X.Q.lvl < 3, powerPreference: 'high-performance', alpha: false });
    if (!R.getContext()) throw new Error('WebGL が無い');
    X.renderer = R;
    R.toneMapping = T.NeutralToneMapping; R.toneMappingExposure = 1.06;
    R.setClearColor(new T.Color(X.COL.bg), 1);
    R.info.autoReset = false;
    cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); });
    OL = { value: 0.004 };
    LOOK = { rim: { value: new T.Vector4(1, 0.96, 0.88, 0.55) } };
    X.LOOK = LOOK;
    makeGeos();
    X.OUTLINE = outlineMat(X.COL.ink);
  }

  /* ---------- 共通の形(使い回す。捨てない) ---------- */
  function roundBox(r, seg) {   // 角の丸い箱(1×1×1)。法線は丸めた向き = ふちの線が角で割れない
    var g = new T.BoxGeometry(1, 1, 1, seg, seg, seg), p = g.attributes.position, n = g.attributes.normal, v = new T.Vector3(), c = new T.Vector3(), i, h = 0.5 - r;
    for (i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); c.set(Math.max(-h, Math.min(h, v.x)), Math.max(-h, Math.min(h, v.y)), Math.max(-h, Math.min(h, v.z)));
      v.sub(c); var l = v.length() || 1; v.multiplyScalar(1 / l);
      p.setXYZ(i, c.x + v.x * r, c.y + v.y * r, c.z + v.z * r); n.setXYZ(i, v.x, v.y, v.z);
    }
    return g;
  }
  function makeGeos() {
    var G = X.geo = {
      sph: new T.SphereGeometry(1, 18, 12),
      sphL: new T.SphereGeometry(1, 10, 7),                 // 小さい玉用(粗い)
      sphH: new T.SphereGeometry(1, 30, 22),                // 頭用(細かい)
      hemi: new T.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      box: roundBox(0.16, 3),                               // 角の丸い箱
      boxR: roundBox(0.3, 3),                               // もっと丸い箱
      boxS: new T.BoxGeometry(1, 1, 1),                     // 角の立った箱(紙・板)
      cyl: new T.CylinderGeometry(1, 1, 1, 16),
      cylL: new T.CylinderGeometry(1, 1, 1, 8),
      cone: new T.ConeGeometry(1, 1, 16),
      tor: new T.TorusGeometry(1, 0.25, 8, 20),
      torT: new T.TorusGeometry(1, 0.1, 6, 24),             // 細い輪
      cap: new T.CapsuleGeometry(0.5, 1, 4, 12),            // 長さ 2(玉 0.5 + 胴 1 + 玉 0.5)
      plane: new T.PlaneGeometry(1, 1),
      circ: new T.CircleGeometry(1, 24)
    };
    Object.keys(G).forEach(function (k) { G[k].userData.shared = true; });
  }

  /* ---------- 材質 ----------
     mat(色, opt): つやの少ない やわらかい材質(ランバート + ふちの光)。同じ色・同じ opt は使い回す。
     opt = { glow:'#色'(自分で光る), a:0.5(すける), ds:true(両面), basic:true(明かりを受けない), shiny:true(つや), add:true(足し算の光) } */
  function polish(m, spec, rim) {
    if (!m || !('emissive' in m) || m.userData.look) return m;
    m.userData.look = { value: new T.Vector2(spec || 0, rim == null ? 1 : rim) };
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uRim = LOOK.rim; sh.uniforms.uLk = m.userData.look;
      sh.fragmentShader = 'uniform vec4 uRim;\nuniform vec2 uLk;\n' + sh.fragmentShader.replace('#include <opaque_fragment>',
        '{ vec3 lkV = geometryViewDir; float lkF = pow( 1.0 - clamp( dot( normal, lkV ), 0.0, 1.0 ), 2.4 );\n' +
        '  outgoingLight += uRim.rgb * ( uRim.a * uLk.y * lkF ) * ( 0.4 + 0.6 * diffuseColor.rgb );\n' +
        '  #if NUM_DIR_LIGHTS > 0\n  vec3 lkH = normalize( directionalLights[ 0 ].direction + lkV );\n' +
        '  outgoingLight += directionalLights[ 0 ].color * ( uLk.x * pow( clamp( dot( normal, lkH ), 0.0, 1.0 ), 24.0 ) );\n  #endif\n}\n#include <opaque_fragment>');
    };
    m.customProgramCacheKey = function () { return 'hp-look'; };
    return m;
  }
  X.polish = polish;
  function mat(color, opt) {
    if (color && color.isMaterial) return color;
    var key = color + '|' + (opt ? JSON.stringify(opt) : '');
    if (MATS[key]) return MATS[key];
    var m, o = opt || {};
    if (o.basic || o.add) m = new T.MeshBasicMaterial({ color: color, transparent: !!(o.a || o.add), opacity: o.a || 1, side: o.ds ? T.DoubleSide : T.FrontSide,
      blending: o.add ? T.AdditiveBlending : T.NormalBlending, depthWrite: !o.add, toneMapped: !o.add });
    else {
      m = new T.MeshLambertMaterial({ color: color, emissive: o.glow || 0x000000, transparent: !!o.a, opacity: o.a || 1, side: o.ds ? T.DoubleSide : T.FrontSide });
      if (o.a) m.depthWrite = false;
      polish(m, o.shiny ? 0.35 : 0.06, 1);
    }
    MATS[key] = m; return m;
  }
  X.mat = mat;
  /* まとめた形(色は頂点ごと)用の材質。shiny = 金属のつや */
  function vcolMat(shiny) {
    var k = shiny ? 's' : 'm';
    if (!VCOL[k]) { VCOL[k] = polish(new T.MeshLambertMaterial({ vertexColors: true }), shiny ? 0.38 : 0.06, 1); }
    return VCOL[k];
  }

  /* ---------- ふちの線(裏返しの殻) ----------
     同じ形を 裏の面だけ こげ茶で描き、頂点を 画面の上で一定の太さだけ 外へ押し出す(形を2つ持たない)。太さは GL.lineW(論理 px) */
  X.lineW = 2.4;
  function outlineMat(color) {
    var m = new T.MeshBasicMaterial({ color: color, side: T.BackSide });
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uOL = OL;
      sh.vertexShader = 'uniform float uOL;\n' + sh.vertexShader.replace('#include <project_vertex>',
        'vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );\n' +
        'vec3 olN = normalize( normalMatrix * normal );\n' +
        'float olK = isPerspectiveMatrix( projectionMatrix ) ? - mvPosition.z : 1.0;\n' +
        'mvPosition.xyz += olN * ( uOL * olK );\n' +
        'gl_Position = projectionMatrix * mvPosition;');
    };
    m.customProgramCacheKey = function () { return 'hp-outline'; };
    return m;
  }
  function setOutline(cam, heightCss) {   // 1フレームの太さ(カメラと 描く高さ から)
    var px = X.lineW * SC;   // 論理 px → 画面の CSS px
    if (cam.isPerspectiveCamera) OL.value = px * 2 * Math.tan(cam.fov * Math.PI / 360) / Math.max(1, heightCss);
    else OL.value = px * (cam.top - cam.bottom) / cam.zoom / Math.max(1, heightCss);
  }
  /* 1つの形に ふちの線をつける(動く物・まとめない物用) */
  X.ink = function (obj) {
    obj.traverse(function (o) {
      if (!o.isMesh || o.userData.noInk || o.userData.isInk || o.userData.inked) return;
      o.userData.inked = 1;
      var e = new T.Mesh(o.geometry, X.OUTLINE); e.userData.isInk = 1; e.userData.noInk = 1; e.renderOrder = o.renderOrder; o.add(e);
    });
    return obj;
  };

  /* ---------- 形を足す道具 ----------
     GL.part(親, 形, 色, [x,y,z], [sx,sy,sz] か 数, [rx,ry,rz], opt)  形 = GL.geo の名前('sph' 'box' 'cyl' ...)か Geometry
     opt は mat() と同じ + { noInk:true(線なし), dyn:true(まとめない) } */
  X.part = function (parent, geo, color, p, s, r, opt) {
    var g = typeof geo === 'string' ? X.geo[geo] : geo;
    var m = new T.Mesh(g, mat(color, opt));
    if (p) m.position.set(p[0], p[1], p[2]);
    if (s != null) { if (typeof s === 'number') m.scale.setScalar(s); else m.scale.set(s[0], s[1], s[2]); }
    if (r) m.rotation.set(r[0], r[1], r[2]);
    if (opt && (opt.noInk || opt.a || opt.basic || opt.add)) m.userData.noInk = 1;
    if (opt && opt.shiny) m.userData.shiny = 1;
    if (opt && opt.dyn) m.userData.dyn = 1;
    if (opt && (opt.add || opt.glow)) m.userData.fx = opt.add ? 1 : 0;
    if (parent) parent.add(m);
    return m;
  };
  X.grp = function (parent, x, y, z) { var g = new T.Group(); g.position.set(x || 0, y || 0, z || 0); if (parent) parent.add(g); return g; };
  /* 動く関節(まとめるとき、この中は べつに まとめる) */
  X.joint = function (parent, x, y, z) { var g = X.grp(parent, x, y, z); g.userData.dyn = 1; return g; };

  /* ---------- まとめる(描く回数を へらす) ----------
     GL.bake(group): group の中の 動かない ふつうの形(つやなし・すけない・絵なし)を、頂点の色つきの 1つの形にまとめる。
     ふちの線も 1つにまとめる。userData.dyn がついた物(関節)の中は まとめない(あとで その関節ごとに bake する)。
     戻り値: まとめた数 */
  X.bake = function (root) {
    root.updateMatrixWorld(true);
    var inv = new T.Matrix4().copy(root.matrixWorld).invert(), buckets = { m: [], s: [] }, inks = [], m4 = new T.Matrix4(), n3 = new T.Matrix3(), v = new T.Vector3();
    (function walk(o) {
      if (o !== root && o.userData.dyn) return;
      if (o.isMesh && !o.userData.isInk && !o.userData.dyn && o.visible) {
        var mt = o.material;
        var plain = !Array.isArray(mt) && mt.isMeshLambertMaterial && !mt.transparent && !mt.map && !mt.vertexColors && mt.side === T.FrontSide && mt.emissive && mt.emissive.r + mt.emissive.g + mt.emissive.b === 0;
        if (plain && o.geometry.attributes.normal) buckets[o.userData.shiny ? 's' : 'm'].push(o);
        else if (!o.userData.noInk && !o.userData.inked && o.geometry.attributes.normal && !mt.transparent) inks.push(o);
      }
      for (var i = 0; i < o.children.length; i++) walk(o.children[i]);
    })(root);
    var merged = 0, inkList = [];
    function build(list, withColor) {
      var nv = 0, ni = 0; list.forEach(function (o) { var g = o.geometry; nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; });
      var P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = withColor ? new Float32Array(nv * 3) : null, I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), ov = 0, oi = 0;
      list.forEach(function (o) {
        var g = o.geometry, gp = g.attributes.position, gn = g.attributes.normal, gi = g.index, i, col = withColor ? o.material.color : null;
        m4.multiplyMatrices(inv, o.matrixWorld); n3.getNormalMatrix(m4);
        var flip = m4.determinant() < 0;
        for (i = 0; i < gp.count; i++) {
          v.fromBufferAttribute(gp, i).applyMatrix4(m4); P[(ov + i) * 3] = v.x; P[(ov + i) * 3 + 1] = v.y; P[(ov + i) * 3 + 2] = v.z;
          v.fromBufferAttribute(gn, i).applyMatrix3(n3).normalize(); N[(ov + i) * 3] = v.x; N[(ov + i) * 3 + 1] = v.y; N[(ov + i) * 3 + 2] = v.z;
          if (C) { C[(ov + i) * 3] = col.r; C[(ov + i) * 3 + 1] = col.g; C[(ov + i) * 3 + 2] = col.b; }
        }
        var cnt = gi ? gi.count : gp.count;
        for (i = 0; i < cnt; i += 3) {
          var a = gi ? gi.getX(i) : i, b = gi ? gi.getX(i + 1) : i + 1, c = gi ? gi.getX(i + 2) : i + 2;
          if (flip) { var tt = b; b = c; c = tt; }
          I[oi + i] = a + ov; I[oi + i + 1] = b + ov; I[oi + i + 2] = c + ov;
        }
        ov += gp.count; oi += cnt;
      });
      var geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(P, 3)); geo.setAttribute('normal', new T.BufferAttribute(N, 3));
      if (C) geo.setAttribute('color', new T.BufferAttribute(C, 3));
      geo.setIndex(new T.BufferAttribute(I, 1)); geo.computeBoundingSphere();
      return geo;
    }
    ['m', 's'].forEach(function (k) {
      var list = buckets[k]; if (!list.length) return;
      var geo = build(list, true), mesh = new T.Mesh(geo, vcolMat(k === 's'));
      mesh.userData.baked = 1; mesh.userData.ownGeo = 1; mesh.matrixAutoUpdate = false; root.add(mesh);
      list.forEach(function (o) { if (!o.userData.noInk) inkList.push(o); });
      merged += list.length;
    });
    inkList = inkList.concat(inks);
    if (inkList.length) {
      var ig = build(inkList, false), im = new T.Mesh(ig, X.OUTLINE);
      im.userData.isInk = 1; im.userData.ownGeo = 1; im.matrixAutoUpdate = false; root.add(im);
      inks.forEach(function (o) { o.userData.inked = 1; });
    }
    ['m', 's'].forEach(function (k) { buckets[k].forEach(function (o) {
      if (o.parent) { while (o.children.length) o.parent.attach(o.children[0]); o.parent.remove(o); }   // 子は 親へ うつしてから消す
      if (!o.geometry.userData.shared) o.geometry.dispose();
    }); });
    return merged;
  };

  /* ---------- 絵(canvas)を貼る ---------- */
  X.canvasTex = function (w, h, draw) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    if (draw) draw(c.getContext('2d'), w, h);
    var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
    return t;
  };
  var STEX = {};
  /* やわらかい光の絵(使い回す): 'glow' 'dot' 'ring' 'beam' 'shadow' */
  X.softTex = function (kind) {
    if (STEX[kind]) return STEX[kind];
    var t = X.canvasTex(128, 128, function (x, w, h) {
      var g;
      if (kind === 'shadow') { g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(0.55, 'rgba(0,0,0,.3)'); g.addColorStop(1, 'rgba(0,0,0,0)'); }
      else if (kind === 'ring') { g = x.createRadialGradient(w / 2, h / 2, w * 0.28, w / 2, h / 2, w / 2); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.55, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); }
      else if (kind === 'beam') { g = x.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); }
      else { g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(kind === 'dot' ? 0.3 : 0.2, 'rgba(255,255,255,' + (kind === 'dot' ? 0.85 : 0.5) + ')'); g.addColorStop(1, 'rgba(255,255,255,0)'); }
      x.fillStyle = g; x.fillRect(0, 0, w, h);
    });
    t.userData.shared = true; STEX[kind] = t; return t;
  };
  /* ぼんやり光る玉(足し算の光)。userData.fx = 遅い機械では消す */
  X.glow = function (parent, color, p, size, a) {
    var sp = new T.Sprite(new T.SpriteMaterial({ color: color, map: X.softTex('glow'), transparent: true, opacity: a == null ? 0.8 : a, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }));
    sp.position.set(p[0], p[1], p[2]); sp.scale.set(size, size, 1); sp.renderOrder = 5; sp.userData.fx = 1; sp.userData.ownMat = 1;
    if (parent) parent.add(sp); return sp;
  };
  /* 足もとの丸い影 */
  X.shadow = function (parent, r, a) {
    var m = new T.Mesh(X.geo.plane, new T.MeshBasicMaterial({ map: X.softTex('shadow'), transparent: true, opacity: a == null ? 0.6 : a, depthWrite: false, color: 0x5a3d2b }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.004; m.scale.set(r * 2, r * 2, 1); m.renderOrder = 1; m.userData.ownMat = 1; m.userData.noInk = 1;
    if (parent) parent.add(m); return m;
  };
  /* 明かり: 空と地面の色の明かり + 1つの向きの明かり(本物の明かりは これだけ) */
  X.lights = function (scene, o) {
    o = o || {};
    var h = new T.HemisphereLight(o.sky || 0xfffaf0, o.ground || 0xf0d4b4, o.hemi == null ? 2.0 : o.hemi); scene.add(h);
    var d = new T.DirectionalLight(o.sun || 0xfff2dc, o.dir == null ? 1.25 : o.dir); d.position.set(o.dx == null ? 1.2 : o.dx, o.dy == null ? 2.2 : o.dy, o.dz == null ? 3.0 : o.dz); scene.add(d);
    return { hemi: h, dir: d };
  };

  /* ---------- 片づけ ---------- */
  X.dispose = function (obj) {
    if (!obj) return;
    obj.traverse(function (o) {
      if (o.geometry && (o.userData.ownGeo || !o.geometry.userData.shared) && !o.userData.isInk) o.geometry.dispose();
      if (o.userData.ownGeo && o.userData.isInk && o.geometry) o.geometry.dispose();
      if (o.material && (o.isSprite || o.userData.ownMat)) { if (o.material.map && !o.material.map.userData.shared) o.material.map.dispose(); o.material.dispose(); }
      if (o.userData.tex) o.userData.tex.dispose();
    });
    if (obj.parent) obj.parent.remove(obj);
  };

  /* ---------- 場面(view)の出し入れ ----------
     GL.view(名前, { scene, camera, fov(論理画面 780px の高さに対する縦の画角・既定 35), scenes:['town','shop'](出す場面。既定 = いまの場面), update(dt) })
       → 登録。同じ名前は入れかえ。いまの場面(G.scene)が scenes に入っている view のうち、あとから登録した物を描く。
     GL.drop(名前) → 消す(中身の片づけは 自分で GL.dispose)
     GL.on() → いまの場面で 3D を描くか(true なら 2D は 背景を描かない) */
  X.view = function (name, v) {
    X.drop(name); v.name = name;
    if (!v.scenes) v.scenes = [typeof G !== 'undefined' ? G.scene : ''];
    views.push(v); applyQ(v.scene); return v;
  };
  X.drop = function (name) { for (var i = views.length - 1; i >= 0; i--) if (views[i].name === name) views.splice(i, 1); };
  X.get = function (name) { for (var i = 0; i < views.length; i++) if (views[i].name === name) return views[i]; return null; };
  function current() {
    if (!X.ok || typeof G === 'undefined') return null;
    for (var i = views.length - 1; i >= 0; i--) { var s = views[i].scenes; if (s === '*' || s.indexOf(G.scene) >= 0) return views[i]; }
    return null;
  }
  X.on = function () { return !!current(); };
  X.active = false;

  /* 小窓(portal): DOM の中の canvas(2D)に 3D を写す(装備の画面の へっぽこ など)。
     GL.portal(名前, canvas要素, { scene, camera, fov, update(dt), bg:'#色' }) / GL.dropPortal(名前)。canvas が画面から外れたら 自動で消える */
  X.portal = function (name, cv, v) { X.dropPortal(name); v.name = name; v.cv = cv; v.cx = cv.getContext('2d'); portals.push(v); applyQ(v.scene); return v; };
  X.dropPortal = function (name) { for (var i = portals.length - 1; i >= 0; i--) if (portals[i].name === name) portals.splice(i, 1); };

  /* ---------- カメラと 画面の点 ----------
     3D の canvas は 画面いっぱい。論理画面 390×780 は まん中(engine.js の SC・OX・OY)。
     カメラの縦の画角は「論理画面の高さ 780 に対して fov」になるように、画面の形に合わせて毎回なおす */
  var VW = 1, VH = 1;
  function fitCam(v) {
    var cam = v.camera; if (!cam) return;
    if (cam.isPerspectiveCamera) {
      var base = v.fov || cam.userData.fov0 || (cam.userData.fov0 = cam.fov);
      var hl = VH / SC;
      cam.aspect = VW / VH; cam.fov = 2 * Math.atan(Math.tan(base * Math.PI / 360) * hl / H) * 180 / Math.PI;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
  }
  var _v, _ray, _pl;
  /* 3D の点 → 論理画面の点 {x, y}(2D の字を 3D の物の上に出すときに使う) */
  X.toScreen = function (p, v) {
    v = v || current(); if (!v) return { x: 0, y: 0, z: 2 };
    if (!_v) _v = new T.Vector3();
    fitCam(v); _v.copy(p).project(v.camera);
    return { x: ((_v.x + 1) / 2 * VW - OX) / SC, y: ((1 - _v.y) / 2 * VH - OY) / SC, z: _v.z };
  };
  /* 論理画面の点 → 3D の 高さ planeY の床の上の点(タップした所など)。当たらなければ null */
  X.toWorld = function (x, y, v, planeY) {
    v = v || current(); if (!v) return null;
    if (!_ray) { _ray = new T.Raycaster(); _pl = new T.Plane(); }
    fitCam(v);
    var nx = (x * SC + OX) / VW * 2 - 1, ny = -((y * SC + OY) / VH * 2 - 1);
    _ray.setFromCamera(new T.Vector2(nx, ny), v.camera);
    _pl.set(new T.Vector3(0, 1, 0), -(planeY || 0));
    var out = new T.Vector3(); return _ray.ray.intersectPlane(_pl, out) ? out : null;
  };

  /* ---------- 画質の自動調整(殴られ屋と同じ考え) ----------
     2.5秒ずつ測って、1コマが平均 25.5ms より遅ければ 1段下げる。画素の細かさ 2 → 1.5 → 1.2 → 1。lvl 2 から 光の飾り(userData.fx)を消す。
     #hq = 下げない(測る用)、#lq = 最初から いちばん軽い */
  var QS = { acc: 0, n: 0, last: 0, skip: 2, lock: /[#&]hq/.test(HASH) };
  function prMax() { return Math.min(window.devicePixelRatio || 1, [2, 1.5, 1.2, 1][X.Q.lvl]); }
  function applyQ(scene) { if (scene) scene.traverse(function (o) { if (o.userData.fx) o.visible = X.Q.lvl < 2; }); }
  function setQual(l) {
    X.Q.lvl = l; resize();
    views.forEach(function (v) { applyQ(v.scene); }); portals.forEach(function (v) { applyQ(v.scene); });
  }
  X.setQual = setQual;
  function quality(now) {
    var raw = (now - QS.last) / 1000; QS.last = now;
    if (QS.skip > 0) { QS.skip -= Math.min(raw, 0.1); QS.acc = QS.n = 0; return; }
    if (document.hidden || raw > 0.25 || raw <= 0) { QS.acc = QS.n = 0; return; }
    QS.acc += raw; QS.n++;
    if (QS.acc >= 2.5) {
      var avg = QS.acc / QS.n; X.info.fps = Math.round(1 / avg); X.info.ms = Math.round(avg * 10000) / 10; QS.acc = QS.n = 0;
      if (!QS.lock && avg > 0.0255 && X.Q.lvl < 3) { setQual(X.Q.lvl + 1); QS.skip = 0.6; }
    }
  }
  function resize() {
    if (!X.ok && !R) return;
    VW = window.innerWidth; VH = window.innerHeight;
    R.setPixelRatio(prMax()); R.setSize(VW, VH, false);
    X.canvas.style.width = VW + 'px'; X.canvas.style.height = VH + 'px';
  }
  X.resize = function () { if (R) resize(); };

  /* ---------- 毎フレーム(engine.js のループが 2D を描いたあとに呼ぶ) ---------- */
  var shown = false;
  X.frame = function (dt) {
    if (!X.ok) return;
    var now = performance.now();
    var v = current(), i;
    X.active = !!v;
    if (!v && !portals.length) { if (shown) { X.canvas.style.visibility = 'hidden'; shown = false; } QS.skip = 0.5; return; }
    quality(now);
    R.info.reset();
    /* 小窓を先に描いて写す(左下の すみを借りる。あとで 大きい場面が上から全部 描きなおす) */
    for (i = portals.length - 1; i >= 0; i--) {
      var p = portals[i];
      if (!p.cv.isConnected) { portals.splice(i, 1); continue; }
      var cssW = p.cv.clientWidth * SC, cssH = p.cv.clientHeight * SC;
      if (cssW < 4 || cssH < 4) continue;
      cssW = Math.min(cssW, VW); cssH = Math.min(cssH, VH);
      var pr = R.getPixelRatio(), pw = Math.round(cssW * pr), ph = Math.round(cssH * pr);
      if (p.cv.width !== pw || p.cv.height !== ph) { p.cv.width = pw; p.cv.height = ph; }
      if (p.update) p.update(dt);
      if (p.camera.isPerspectiveCamera) { p.camera.aspect = cssW / cssH; p.camera.updateProjectionMatrix(); }
      p.camera.updateMatrixWorld();
      setOutline(p.camera, cssH);
      R.setScissorTest(true); R.setViewport(0, 0, cssW, cssH); R.setScissor(0, 0, cssW, cssH);
      if (p.bg) R.setClearColor(p.bg, 1);
      R.clear(); R.render(p.scene, p.camera);
      R.setScissorTest(false);
      try { p.cx.drawImage(X.canvas, 0, X.canvas.height - ph, pw, ph, 0, 0, pw, ph); } catch (e) {}
    }
    R.setClearColor(new T.Color(X.COL.bg), 1);
    R.setViewport(0, 0, VW, VH);
    if (v) {
      if (v.update) v.update(dt);
      fitCam(v); setOutline(v.camera, VH);
      R.render(v.scene, v.camera);
      if (!shown) { X.canvas.style.visibility = 'visible'; shown = true; }
    } else if (shown) { X.canvas.style.visibility = 'hidden'; shown = false; }
    X.info.calls = R.info.render.calls; X.info.tris = R.info.render.triangles;
  };

  X.setOutline = setOutline;   // 係D: 記念写真を 好きな大きさで 描くときに ふちの線の太さを 合わせる
  X.boot = boot;
  return X;
})();
GL.boot();
