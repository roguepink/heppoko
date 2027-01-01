# 部品どうしの約束(interfaces)— 実装者全員が守る

読み込み順: data.js → audio.js → engine.js → map.js → battle.js → doll.js → town.js → menu.js → battle-ui.js → photo.js → main.js
ES modules なし。各ファイルは グローバル変数/関数を定義する(`'use strict';` で始めてよい)。

## engine.js が用意しているもの(使う側)
- `W=390, H=780`、`PAL`(色)、`ctx`(メイン canvas。毎フレーム `baseTransform()` 済み。論理座標 390×780 で描く)
- `ui`(= `#ui` DOM。390×780 の層。ここに DOM を足す。`el(tag, cls, html)`, `btn(label, cls, fn)`, `show(node)`, `hide(node)`)
- `ATL.draw(emoji, x, y, size, alpha?)`(〜100px の絵文字)、`BIG.draw(emoji, x, y, size, alpha?)`(100〜260px)。中心座標。
- `txt(s, x, y, size, color, align, weight, stroke)`(縁取り文字。stroke=null で縁なし)、`rrect(x,y,w,h,r,fill,stroke,lw)`
- `clamp, lerp, rnd(a,b), pick(arr), esc(s)`、`fmtG(n)`(お金)、`fmtBig(n)`(大魔王 HP)
- `SCENES[name] = { enter(arg, prev), leave(next), update(dt), draw(), tap(x,y,ev), tapUp, move, key(k) }`、`G.scene`、`G.t`(秒)
- `go(name,arg)`, `pushScene(name,arg)`, `popScene(arg)`
- `AUDIO.unlock()/bgm(name)/sfx(name)/setMute/isMuted`。曲: town shop battle pinch victory sad photo。効果音: tap ok cancel step door coin buy equip join talk hit bighit hurt heal magic weird miss warn guard fanfare shutter lose laugh
- `SETTINGS` {font:'normal'|'big', dpad:bool, speed:1|2|3, textSpeed}、`saveSettings()`
- `saveGame(slot?)`, `loadSave()`, `clearSave()`(中身は `G.save()` が返す。main.js が定義)

## main.js が用意するもの(ゲームの状態)
- `ITEMS[id]`, `COMPS[id]`, `NPCS[id]`(DATA から id → 物 の辞書)
- `P`(プレイヤー): `{ money, items:[itemId...](持っている・装備中も含む), equip:{rhand:id|null, lhand, head, face, body, cape, waist, feet, ring, charm}, party:[compId...](最大10), flags:{...}, discovered:{'angry:sorry':true}, x, y, dir, wins, losses }`
- `heroStats()` → `{hp,atk,def,spd,luck}`(BATTLE.calcHeroStats(装備中の id 一覧, ITEMS))
- `equippedIds()` → 装備中の id の配列
- `partyComps()` → 仲間の COMPANIONS オブジェクト配列(順番どおり)
- `pay(n)` → 払えたら true(お金を減らし HUD 更新)、`gain(n)`
- `toast(text, ms)`(短いお知らせ)、`confirm(msg, okLabel, cancelLabel, cb)`(確認窓。cb(true/false))
- `HUD.update()`、`HUD.show()/hide()`
- 会話: `say(who, lines, cb)`(who = {name, emoji} か null。lines = 文字列の配列。全部読んだら cb)、`ask(who, text, choices:[{label, cls?, fn}])`
- 場面名: title opening town shop equip party items home castle church inn aunt showoff confirmBoss battle win photo lose ending

## doll.js(着せ替え人形)が用意するもの
- `DOLL.draw(cx, cy, scale, opts)`: 今の `P.equip` の装備つきで へっぽこを描く(ctx に)。cx,cy は人形の中心(設計 7-2 の (195,345) が中心。全身 400px = scale 1)。
  `opts = { equip?(省略時 P.equip), pose?('normal'|'hero'|'peace'|'smug'|'jump'|'money'|'sleep'), face?(顔の絵文字), t?(時間。呼吸), highlight?(slot 名。光らせる), flip? }`
- `SCENES.showoff`: `pushScene('showoff', { itemId, before:{atk,def,hp}, after:{atk,def,hp} })` で お披露目。1.6 秒の演出のあと タップで `popScene()`。
- `DOLL.renderPhoto(canvas, opts)`: `opts = { bg:0|1|2, pose, comps:[{emoji,name,count}], date:'2026.10.29', record:'12ターン / コンボ4回 / とどめ: 隣の家のおばさん', w:1080, h:1350 }` に描く(保存用)。
- `DOLL.drawPhotoFrame(x, y, w, h, opts)`: 画面の写真枠(360×450)に同じ絵を描く(photo.js が毎フレーム呼ぶ)。

## battle-ui.js が用意するもの
- `SCENES.battle`: `go('battle')` で開始。`BATTLE.newState(heroStats(), equippedIds(), partyComps(), DATA.BOSS)` を作り、DOM(#battle)を `ui` に作る。
  1 ターンごとに `BATTLE.runTurn(state, cmd, ITEMS, DATA.BOSS, rng)` を呼び、events を順に演出。
  終わったら `P.discovered` に state.discovered を合流し、`G.lastBattle = { turns, combos, finisher(名前), won }` を入れて `go('win')` か `go('lose')`。
  ボスのセリフ: `DATA.BOSS.lines`(intro, phase2, phase3, phase4, lose, win)と `DATA.BOSS.moves`(kind: attack/all/big/heal/taunt/cry/brag/sleep。text を演出に使う)。
- `localStorage['heppoko.battle']` に毎ターン保存、終わったら消す。

## photo.js が用意するもの
- `SCENES.win`(勝利の文 → タップで photo へ)、`SCENES.photo`(記念写真。背景3・ポーズ6・保存・ならび替え・おしまい → `go('ending')`)。

## 3D(gl.js・hero3d.js・gear3d.js)— 2027-01 係B
- **読み込み**: index.html の `canvas#gl`(2D の `canvas#game` の下)。gl.js は ふつうの script で、three を `import()` で あとから読む(importmap は使わない)。
  読めたら `GL.ok = true`。読めない(古い iPhone など)・`#no3d` のときは `GL.ok = false` のまま → **今までどおり 2D で全部遊べる**。3D を使う所は かならず `if (window.GL && GL.ok)` で分ける。
- **3D の部品の書き方**: ファイルを `var 名前 = null; GL.def(function (THREE) { … 名前 = {…}; });` で包む。three が読めたときだけ中が動く。あとから読めたときに動かしたい処理は `GL.when(fn)`。
- **場面に出す**: `GL.view('名前', { scenes: ['town'], scene, camera, fov: 35, update(dt) })`。`G.scene` が scenes に入っていると 毎フレーム描く。消すのは `GL.drop('名前')`。
  - 場面の `draw` は `GL.on()` が true なら **背景を描かない**(3D が下に見える)。字・ボタン・効果だけ 2D で描く。
  - カメラの `fov` は「論理画面の高さ 780 に対する 縦の画角」。画面の形が変わっても 見える範囲が同じになる(gl.js が毎回なおす)。
- **DOM の中の小窓**: `GL.portal('名前', canvas要素, { scene, camera, bg:'#fff6e6', update(dt) })`。canvas が画面から消えると 自動で外れる(装備の画面の へっぽこ が見本)。
- **画面 ↔ 3D**: `GL.toScreen(Vector3)` → 論理画面の `{x, y}`(字を 3D の物の上に出す)。`GL.toWorld(x, y, null, 床の高さ)` → タップした床の点(当たらなければ null)。
- **形と色**:
  - 共通の形 `GL.geo.{sph, sphL, sphH, hemi, box, boxR, boxS, cyl, cylL, cone, tor, torT, cap, plane, circ}`(全部 大きさ 1。scale で大きさを決める)。
  - `GL.part(親, '形の名前' か geometry, '#色', [x,y,z], 大きさ(数 か [x,y,z]), [回転x,y,z], { shiny, glow:'#光の色', a:すけ具合, basic, noInk(ふちの線なし), dyn(動かす物) })`。ふちの線(こげ茶)は自動でつく。
  - 色の決まり: ふちの線 `GL.COL.ink`(#5a3d2b)・背景 `GL.COL.bg`(#f3e3c8)・クリーム #fff6e6・金 #ffd84d。やわらかい おもちゃの色。光は `GL.lights(scene)` だけで足りる(多くしない)。
  - 動かない形は最後に `GL.bake(グループ)` で 1つにまとめる(描く回数が へる)。動かす部分は `userData.dyn = 1` をつけた joint(`GL.joint`)に入れる。
  - 光の玉 `GL.glow(親, '#色', [x,y,z], 大きさ, 濃さ)`・足もとの かげ `GL.shadow(親, 半径, 濃さ)`・canvas の絵 `GL.canvasTex(w, h, 描く関数)`。
  - 片づけ `GL.dispose(物)`。画質が下がると(重い機械)`userData.fx = 1` の飾りは 自動で消える。
- **画質**: 2.5秒ごとに測って 重ければ 自動で下げる。`#hq` = 下げない(測る用)・`#lq` = いちばん軽い・`#no3d` = 2D だけ。重さの数字は `GL.info.{fps, calls(描く回数), tris(三角の数)}`。
- **へっぽこ(hero3d.js)**: `var h = HERO3D.create({ equip: P.equip, toy: 何も持たない時に おもちゃの剣, calm: 勝手な しぐさを しない, face, pose })`。`scene.add(h.root)`。毎フレーム `h.update(dt)`。
  - 高さ 約 1.5(足が y=0)・前が +Z。右手は -X 側。
  - `h.setEquip(装備)` / `h.setFace('komari', 秒)`(秒を省くと ずっと・`null` で自動にもどす)/ `h.setPose('hero'|null)` / `h.walk(0〜1)` / `h.spin()` / `h.hop()` / `h.slip()`(かぶとが ずれる)/ `h.stumble()`(つまずく)/ `h.look()` / `h.anchor('rhand', Vector3)`(部位の位置)/ `h.dispose()`。
  - 表情 `HERO3D.FACES`: normal komari bikkuri nikkori doya nakisou yatta sleep。ポーズ `HERO3D.POSES`: normal hero peace smug jump money sleep。
  - **変顔にしない**(ノブさんの指示)。頼りない・おっちょこちょいは まゆ(八の字)・しぐさ(かぶとが ずれる・つまずく・剣を こわごわ両手で持つ・長すぎるマント)で出す。
- **装備の形(gear3d.js)**: `GEAR3D.make(品の id)` → `{ obj, rank, two, held, shield, slip, cape, sleeve, tick }`(足だけ `{ L, R, lift }`)。`GEAR3D.rankOf(品)` → 'S'〜'D'(`it.rank` が無ければ 値段から)。全 100 品に形あり。
- **たしかめ用の印**: `#noinstall&gltest=hero`(へっぽこが 表情・しぐさを 順に見せる。`&face=komari&pose=hero&eq=legend_sword,hero_shield&rot=30&zoom=face&t=0.5` で 止めて撮れる)/ `#noinstall&gltest=gear&slot=rhand`(部位ごとに ならべる)。
