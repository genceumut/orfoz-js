/*!
 * orfoz.js v0.1.2 · https://github.com/genceumut/orfoz-js · MIT License
 *
 * A pixel-art spearfishing diver follows the cursor and a dusky grouper
 * (orfoz) swims around the page. The only way to get a shot is patience: the
 * grouper comes closer when the diver keeps still. Hitting it freezes the game
 * and opens a card that explains why the species is protected.
 *
 * One file, no dependencies, no asset files: every sprite below is a grid of
 * palette characters that is painted into an offscreen sprite sheet once.
 * Only window.Orfoz is exposed.
 */
(() => {
  'use strict';
  if (window.Orfoz && window.Orfoz.version) return;

  const doc = document;
  const { min, max, round, floor, abs, hypot, sin, cos, atan2, random, PI } = Math;

  const VERSION = '0.1.2';

  // ------------------------------------------------------------------ config
  // currentScript is only set while this file is first evaluated.
  const script = doc.currentScript || doc.querySelector('script[src*="orfoz"]');
  const data = (script && script.dataset) || {};
  const mq = (q) => !!(window.matchMedia && window.matchMedia(q).matches);

  const LANG = (() => {
    const l = (data.lang || 'auto').toLowerCase();
    if (l === 'tr' || l === 'en') return l;
    return /^tr/i.test(navigator.language || '') ? 'tr' : 'en';
  })();
  const SC = min(6, max(1, parseInt(data.scale, 10) || 2)); // CSS px per art pixel
  const INFO = /^\s*javascript:/i.test(data.infoUrl || '') ? '' : (data.infoUrl || '').trim();
  const Z = min(2147483640, parseInt(data.zIndex, 10) || 2147483000);
  const DBG = data.debug != null && !/^(false|0)$/i.test(data.debug);

  // ------------------------------------------------------------------- text
  const TEXT = {
    tr: {
      breath: 'NEFES',
      fire: 'zıpkın at',
      unarmed: 'Silahsız',
      hide: 'Orfoz oyununu gizle',
      show: 'Orfoz oyununu göster',
      photo: 'Orfozun fotoğrafını çektin',
      release: 'Bırak gitsin',
      more: 'Daha fazla bilgi',
      title: 'Bu bir orfoz.',
      body:
        '<p><b>Avlanması yasak.</b> Orfoz (<i>Epinephelus marginatus</i>) avı Türkiye\'nin bütün karasularında yasaktır: hem ticari avcılıkta hem zıpkın dahil amatör avcılıkta. <span>(6/1 Ticari Tebliğ 2024/20, md. 26 · 6/2 Amatör Tebliğ 2024/21, 1 Eylül 2024 – 31 Ağustos 2028)</span></p>' +
        '<p><b>Büyük orfozlar genellikle erkektir.</b> Orfoz hayatına dişi olarak başlar: yaklaşık 5 yaşında dişi olarak olgunlaşır, 10 yaşından sonra erkeğe dönüşür. Zıpkının hedef aldığı büyük bireyler çoğunlukla popülasyonun az sayıdaki erkekleridir.</p>' +
        '<p><b>Yavaş toparlanır.</b> Uzun yaşayan, geç olgunlaşan ve kayalık bir alana bağlı kalan bir türdür. IUCN küresel listesinde "Hassas", Avrupa\'da "Tehlikede" olarak sınıflandırılır. Zıpkınla avcılık başlıca tehditleri arasında sayılır.</p>' +
        '<p><i>Not: Lagos (Epinephelus aeneus) farklı bir türdür ve ayrı kurallara tabidir. Orfoz ise hiçbir koşulda avlanamaz.</i></p>',
    },
    en: {
      breath: 'BREATH',
      fire: 'fire speargun',
      unarmed: 'Unarmed',
      hide: 'Hide the grouper game',
      show: 'Show the grouper game',
      photo: 'You photographed the grouper',
      release: 'Let it go',
      more: 'Learn more',
      title: 'This is a dusky grouper.',
      body:
        '<p><b>Catching it is banned.</b> In Turkish waters, catching the dusky grouper (<i>Epinephelus marginatus</i>) is prohibited everywhere, in both commercial and recreational fishing, spearfishing included. <span>(Commercial Fishing Communiqué 6/1, No. 2024/20, Art. 26 · Recreational Fishing Communiqué 6/2, No. 2024/21; 1 September 2024 – 31 August 2028)</span></p>' +
        '<p><b>Large groupers are usually male.</b> The dusky grouper begins life as a female: it matures as a female at about 5 years of age and changes into a male after age 10. The large individuals that spearguns target are mostly the population\'s few males.</p>' +
        '<p><b>It recovers slowly.</b> It is a long-lived, late-maturing species that stays tied to one rocky area. The IUCN lists it as "Vulnerable" globally and "Endangered" in Europe, and spearfishing is counted among its main threats.</p>' +
        '<p><i>Note: The white grouper (Epinephelus aeneus, "lagos" in Turkish) is a different species with its own rules. The dusky grouper may not be caught under any circumstances.</i></p>',
    },
  }[LANG];

  // ---------------------------------------------------------------- tuning
  // Distances are CSS px, speeds px/s, times seconds.
  const SURF = 48; // top band of the viewport that counts as the surface
  const WL = 14; // y of the drawn waterline
  const MIN_Y = WL + 10 * SC; // highest diver centre: the head pokes out of the water
  const ZONE = max(SURF, MIN_Y + 6); // diver centre above this = at the surface
  const FISH_TOP = SURF + 13 * SC + 10; // the grouper stays below the surface band
  const DIVER_MAX = 95; // slower and softer than oneko (~100 px/s)
  const DIVER_ACC = 140;
  const ARRIVE = 110; // slow down inside this radius
  const STILL = 10; // "nearly still" below this speed
  const FAST = 65; // "fast" above this speed: scares the grouper
  const DRAIN = 100 / 30; // breath per second underwater: 30 s on one breath
  const REFILL = 100 / 3; // breath per second at the surface
  const SHOT_COST = 8;
  const SPEAR_V = 800;
  const RANGE = 260;
  const REEL_V = 450;
  const RELOAD = 1.5;

  // States (named constants so the minified build can shorten them)
  const AWAY = 'away', WANDER = 'wander', TO_HIDE = 'toHide', HIDDEN = 'hidden', FLEE = 'flee';
  const CURIOUS = 'curious', HIT = 'hit', RELEASED = 'released'; // grouper
  const LOADED = 'loaded', FLY = 'fly', REEL = 'reel', HANG = 'hang', FADE = 'fade', GONE = 'gone'; // spear
  const FREE = 'free', ASCEND = 'ascend', BREATHE = 'breathe'; // diver: following the cursor, out of breath

  // ---------------------------------------------------------------- sprites
  // One character per pixel, '.' is transparent, rows may stop early.
  // Template literals start and end with a newline (see grid()).
  const PAL = {
    // diver
    k: '#0b0d10', g: '#262d35', h: '#4b5663', m: '#a6e1f7', n: '#3f8db5', s: '#d39572',
    y: '#f2b632', f: '#16191d', j: '#3b4a58', u: '#59616b', w: '#7a4f2a', o: '#d4552f', t: '#c5cbd1',
    // grouper
    d: '#24170f', D: '#3e2719', B: '#58361f', r: '#6f4528', R: '#8b5934', p: '#a8714b',
    l: '#cdb98c', L: '#ebdcb2', e: '#0a0a0a', E: '#f4f1e8', Y: '#c39a45', G: '#dcb95e', x: '#5c1f16',
  };
  const RIM = 'rgba(255,255,255,.45)'; // light rim keeps dark sprites visible on dark pages

  // Diver, 34×20, facing right: head, torso and thighs. Fins and arms are layers.
  const DIVER = `


........................yy
.........................y
.........................y
........................kykk
.......................kghggk
.......................kgkkknmk
.............kgugggggggkkkkkmmk
..........gggkkukkkkkkkkkkkkkkk
..........kkkkkukkkkkkkkkkkksy
..........kkkkktkkkkkkkkkkkkk
..............kukkkkkk
`;
  // Shins and fins at (0,5): kick up, middle, down.
  const FINS = [
    `


ff
jjff
..jjff.ggg
....jjfkkk
......jkkk
`,
    `



.......ggg
fffffffkkk
jjjjjjjkkk
`,
    `



.......ggg
......fkkk
....ffjkkk
..ffjj
ffjj
jj
`,
  ];
  // Arms at (17,10): holding the wooden gun, aiming, unarmed.
  const ARMS = [
    `
....h
.....h
......h
..wwwwwwwwwwowwuu
.......w....o
.......w
..
..
..
..
`,
    `
....hh
......hh
....wwwwwwwwwwowu
........w.....o
........w
....
....
....
....
....
`,
    `
....h
..gh
gg







`,
  ];
  // Loaded spear per arm pose, in art pixels: [shaft start x, tip x, y, muzzle x, muzzle y].
  const GUN = [
    [21, 34, 12, 34, 13.5],
    [23, 36, 11, 34, 12.5],
  ];

  // Dusky grouper, 40×24, facing right, without its tail.
  const ORFOZ = `
............LLLL
...........LDDDDL..L..L..L
..........LDDDDDDLLDLLDLLDLL
..........LDDDDDDDDDDDDDDDDDDL
..........LDDDDDDDDDDDDDDDDDDDdd
..........LdDDDDDDDDDDDDDDDDDDDDdd
..........dDBBBllBBBBBBllBBBBBDBDDd
.........dDllBBlBBBllBBBlBllBDBBBBDd
......dddDBBlBBBBBBBlBBBBBBlBDBBeEBDd
......DDDBBBBBBBBBBBBYrrBBBBDBBBeeBlld
......BBBBBBBBllBBBBYrrRrrBBDBllBBBBBpp
......BBBBBllBBlBBllYrrrrrrDBBBBBpppppp
......BBBBBBlBBBBBBlYrrrRrrDBBBddddddddp
......BBBBBBBBBBllBBYrRrrBBBDBBppppppppp
......BBBBBBBBYBBBBYBYrrBBBYBDBBrrrrddd
......dddBYYBYYYBYYYBYYYBYYYBDBGrrdd
.........dYYYGYYYGYYYYYYYGYYYGYYdd
..........dYYYYGYYYYYGYYYYYYYYdd
...........ddddddddddddddddddd
...........LDDDDDL.......LDDDD
..........LDDDDL........LDDDL
..........LLLLL........LLLL


`;
  // Tails at (0,5): neutral, up, down, edge-on (flee).
  const TAILS = [
    `
...LL
..LdDD
.LdDDBB
LdDDBBB
LdDDBlB
LdDDBBB
LdDDBBB
LdDDBlB
LdDDBBB
LdDDBBB
.LdDDBB
..LdDD
...LL
`,
    `
..LL
.LdDD
.LdDDB
LdDDBB
LdDBlBB
LdDDBBB
.LdDBBB
.LdDBlB
.LdDBBB
..LdDBB
..LdDB
...LL
`,
    `


...LL
..LdDB
..LdDBB
.LdDBBB
.LdDBlB
.LdDBBB
LdDDBBB
LdDBlBB
LdDDBB
.LdDDB
.LdDD
..LL
`,
    `


....L
...LdD
...LdDB
...LdDB
...LdDB
...LdDB
...LdDB
...LdDB
...LdD
....L
`,
  ];
  // Open mouth at (31,12): the lower jaw drops.
  const MOUTH = `
xxxxxxxxx
dxxxxxxxp
.pppppppp
..rrrrrrd
..dddddd
`;
  const CAMERA = `
...kkkk.....
kkkkkkkkkkkk
khhhhhhhhohk
khhhkkkkhhhk
khhkmnnmkhhk
khhkmmnnkhhk
khhhkkkkhhhk
khhhhhhhhhhk
kkkkkkkkkkkk
`;

  const grid = (s) => s.split('\n').slice(1, -1);
  const at = (g, x, y) => (g[y] && g[y][x]) || '.';
  // Flattens [grid, offsetX, offsetY] layers into one w×h grid; later layers win.
  const stack = (w, h, layers) => {
    const out = [];
    for (let y = 0; y < h; y++) {
      let row = '';
      for (let x = 0; x < w; x++) {
        let c = '.';
        for (const [g, ox, oy] of layers) {
          const p = at(g, x - ox, y - oy);
          if (p !== '.') c = p;
        }
        row += c;
      }
      out.push(row);
    }
    return out;
  };

  // Frame indices: diver = fin * 3 + arms (0–8), grouper = 9 + tail * 2 + mouth (9–16), camera = 17.
  let sheet = null;
  const FR = []; // [sheet x, width, height] per frame, including the 1 px rim
  function buildSheet() {
    if (sheet) return;
    const frames = [];
    const body = grid(DIVER), fish = grid(ORFOZ), mouth = grid(MOUTH);
    for (let fin = 0; fin < 3; fin++)
      for (let arm = 0; arm < 3; arm++)
        frames.push(stack(34, 20, [[body, 0, 0], [grid(FINS[fin]), 0, 5], [grid(ARMS[arm]), 17, 10]]));
    for (let tail = 0; tail < 4; tail++)
      for (let open = 0; open < 2; open++) {
        const layers = [[fish, 0, 0], [grid(TAILS[tail]), 0, 5]];
        if (open) layers.push([mouth, 31, 12]);
        frames.push(stack(40, 24, layers));
      }
    frames.push(stack(12, 9, [[grid(CAMERA), 0, 0]]));

    let width = 0;
    for (const f of frames) width += f[0].length + 2;
    sheet = doc.createElement('canvas');
    sheet.width = width;
    sheet.height = 26;
    const c = sheet.getContext('2d');
    let sx = 0;
    for (const f of frames) {
      const w = f[0].length, h = f.length;
      const on = (x, y) => at(f, x, y) !== '.';
      for (let y = -1; y <= h; y++)
        for (let x = -1; x <= w; x++) {
          const col = on(x, y)
            ? PAL[f[y][x]] || '#f0f'
            : on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1)
              ? RIM
              : 0;
          if (col) {
            c.fillStyle = col;
            c.fillRect(sx + x + 1, y + 1, 1, 1);
          }
        }
      FR.push([sx, w + 2, h + 2]);
      sx += w + 2;
    }
  }

  // A small DOM canvas showing one frame (HUD icon, card header, toast).
  function pix(i, k, flip) {
    const [sx, w, h] = FR[i];
    const r = min(2, window.devicePixelRatio || 1);
    const c = doc.createElement('canvas');
    const x = c.getContext('2d');
    c.width = round(w * k * r);
    c.height = round(h * k * r);
    c.style.width = w * k + 'px';
    c.style.height = h * k + 'px';
    x.imageSmoothingEnabled = false;
    if (flip) {
      x.translate(c.width, 0);
      x.scale(-1, 1);
    }
    x.drawImage(sheet, sx, 0, w, h, 0, 0, c.width, c.height);
    return c;
  }

  // ------------------------------------------------------------------ utils
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rand = (a, b) => a + random() * (b - a);
  const QA = PI / 24; // rotations snap to 7.5° steps for a pixel feel
  const quant = (a) => round(a / QA) * QA;

  // localStorage ('l') / sessionStorage ('s'); val undefined = read, null = remove.
  const store = (kind, key, val) => {
    try {
      const s = kind === 'l' ? window.localStorage : window.sessionStorage;
      if (val === undefined) return s.getItem(key);
      if (val === null) s.removeItem(key);
      else s.setItem(key, val);
    } catch (e) {
      /* storage blocked (privacy mode, sandboxed iframe) */
    }
    return null;
  };
  const emit = (name) => window.dispatchEvent(new CustomEvent('orfoz:' + name, { detail: { lang: LANG } }));
  const el = (tag, cls, attrs) => {
    const n = doc.createElement(tag);
    n.className = 'orfoz-' + cls;
    n.setAttribute('data-orfoz', '');
    for (const k in attrs || {}) n.setAttribute(k, attrs[k]);
    return n;
  };
  const ac = new AbortController();
  const on = (target, type, fn, opts) => target.addEventListener(type, fn, Object.assign({ signal: ac.signal }, opts));
  const timers = new Set();
  const later = (fn, ms) => {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
  };

  // ------------------------------------------------------------------ style
  // Class selectors are written bare here and get the orfoz- prefix on return.
  function css() {
    const M = 'ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace';
    const INK = '#173a33', SAND = '#f6f0e6', DEEP = '#0c201c';
    const px = (c, w) => `0 -${w}px ${c},0 ${w}px ${c},-${w}px 0 ${c},${w}px 0 ${c}`; // notched pixel frame
    const drop = ',6px 6px 0 rgba(0,0,0,.22)';
    // all:initial on our roots and all:revert inside them keep host page styles out
    return `[data-orfoz]{all:initial}
[data-orfoz] *{all:revert;margin:0;padding:0;border:0;color:inherit;background:none;appearance:none}
[data-orfoz],[data-orfoz] *{box-sizing:border-box}
[data-orfoz][hidden]{display:none!important}
.canvas,.flash,.backdrop{position:fixed;left:0;top:0;width:100%;height:100%}
.canvas,.flash,.toast{pointer-events:none}
.canvas{z-index:${Z + 1}}
.hud,.icon,.toast{position:fixed;right:19px;bottom:19px;z-index:${Z + 2};font:700 11px/1.4 ${M};color:${SAND};background:${INK};box-shadow:${px(DEEP, 3)}${drop}}
.hud{width:196px;padding:8px 10px;user-select:none;-webkit-user-select:none}
.row,.toast,.head{display:flex;align-items:center;gap:8px}
.bar{position:relative;flex:1;height:10px;background:${DEEP};box-shadow:0 0 0 1px #2f5b51}
.fill{position:absolute;left:0;top:0;bottom:0}
.bar:after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(90deg,transparent 0 8px,${DEEP} 8px 10px)}
.low:not([inert]) .fill{animation:orfoz-blink .7s step-end infinite}
@keyframes orfoz-blink{50%{opacity:.2}}
.fire{margin-top:6px;transition:opacity .2s}
.dim{opacity:.38}
.key{display:inline-block}
.pulse .key{animation:orfoz-pulse .9s ease-in-out infinite}
@keyframes orfoz-pulse{50%{transform:scale(1.2);color:#ffd27a}}
.x,.icon{cursor:pointer;opacity:.8}
.x:hover,.icon:hover{opacity:1}
.x{flex:none;width:18px;height:18px;display:grid;place-items:center;font:700 12px/1 ${M}}
.x:hover{background:#2f5b51}
.icon{padding:6px 7px;line-height:0}
.icon canvas,.head canvas,.toast canvas{display:block;flex:none}
.x:focus-visible,.icon:focus-visible{outline:2px solid #ffd27a;outline-offset:2px}
.toast{bottom:92px;gap:10px;padding:8px 12px;font-size:13px;color:${INK};background:${SAND};box-shadow:${px(INK, 3)}${drop};opacity:0;transform:translateY(8px);transition:opacity .3s,transform .3s}
.flash{z-index:${Z + 2};background:#fff;animation:orfoz-flash .45s ease-out forwards}
@keyframes orfoz-flash{from,to{opacity:0}15%{opacity:.6}}
.backdrop{z-index:${Z};background:rgba(6,18,16,.48);opacity:0;transition:opacity .3s}
.card{position:fixed;left:50%;top:50%;z-index:${Z + 3};width:min(540px,calc(100vw - 48px));max-height:calc(100vh - 48px);overflow:auto;padding:22px 26px 20px;transform:translate(-50%,-48%);color:${INK};background:${SAND};font:15px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;box-shadow:${px(INK, 4)},10px 10px 0 2px rgba(0,0,0,.25);opacity:0;transition:opacity .3s,transform .3s;outline:0}
.on{opacity:1}
.card.on{transform:translate(-50%,-50%)}
.toast.on{transform:none}
.head{gap:12px;margin-bottom:14px}
.title{font:700 19px/1.2 ${M}}
.body p{margin:0 0 12px}
.body span,.body p:last-child{color:#4f655f}
.actions{display:flex;flex-wrap:wrap;gap:14px;margin-top:18px;padding:3px}
.btn{padding:9px 16px;cursor:pointer;font:700 15px/1.2 ${M};text-decoration:none;color:${INK};background:${SAND};box-shadow:${px(INK, 3)}}
.btn:hover{background:#ebe2d2}
.primary{color:${SAND};background:${INK}}
.primary:hover{background:#21483f}
.btn:focus-visible{outline:3px solid #b04a2a;outline-offset:5px}
@media print{[data-orfoz]{display:none!important}}`.replace(/\.(?=[a-z])/g, '.orfoz-');
  }

  // ------------------------------------------------------------------ state
  const S = { on: false, armed: true, photoDone: false, mx: null, my: null, W: 0, H: 0, bub: [] };
  let cv = null, ctx = null, hud = {}, icon = null, toast = null, card = null;
  let raf = 0, last = 0, booted = false, alive = true;
  const HC = {}; // last values written to the HUD

  function reset() {
    Object.assign(S, { frozen: false, card: false, t: 0, surfA: 1, photoT: 0, photoOut: 0, inSight: false, dirty: true, bub: [] });
    S.d = {
      x: max(60, S.W * 0.15), y: MIN_Y, vx: 0, vy: 0, sp: 0, face: 1, tilt: -PI / 2,
      kick: 0, still: 0, mode: FREE, surf: true, breath: 100, bubT: 2, recoil: 0, aim: false,
    };
    S.f = {
      x: -80, y: 0, vx: 0, vy: 0, fx: 1, fy: 0, face: 1, st: AWAY, t: 0, dur: 1.2, wa: 0,
      cd: 3, hideAt: 15, alpha: 1, anim: 0, shake: 0, side: 1, spot: null, fast: false,
    };
    S.sp = { st: LOADED, x: 0, y: 0, dir: 1, dist: 0, reload: 0, a: 1 };
  }

  // art pixel (ax, ay) of the diver's current frame → page coordinates
  function toWorld(ax, ay) {
    const d = S.d, a = quant(d.tilt);
    const lx = (ax - 17) * SC * d.face, ly = (ay - 10) * SC;
    return [d.x + lx * cos(a) - ly * sin(a), d.y + lx * sin(a) + ly * cos(a)];
  }
  const pose = () => (S.d.recoil > 0 || S.d.aim ? 1 : 0); // 1 = aiming
  const spearTip = () => toWorld(GUN[1][1], GUN[1][2] + 0.5); // shots leave from the aiming pose

  // ------------------------------------------------------------------ diver
  function updDiver(dt) {
    const d = S.d;
    let tx = d.x, ty = d.y;
    if (d.mode !== FREE) ty = MIN_Y; // out of breath: straight up, cursor ignored
    else if (S.mx != null) (tx = S.mx), (ty = S.my);

    // arrive steering: soft acceleration and braking, like moving through water
    const dx = tx - d.x, dy = ty - d.y, dist = hypot(dx, dy);
    const want = dist < 4 ? 0 : (d.mode === FREE ? DIVER_MAX : 115) * min(1, dist / ARRIVE);
    let ax = (dist ? (dx / dist) * want : 0) - d.vx;
    let ay = (dist ? (dy / dist) * want : 0) - d.vy;
    const a = hypot(ax, ay), lim = DIVER_ACC * dt;
    if (a > lim) (ax *= lim / a), (ay *= lim / a);
    d.vx += ax;
    d.vy += ay;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    const hx = 18 * SC, hy = 11 * SC;
    if (d.x < hx || d.x > S.W - hx) (d.x = clamp(d.x, hx, S.W - hx)), (d.vx = 0);
    if (d.y < MIN_Y || d.y > S.H - hy) (d.y = clamp(d.y, MIN_Y, max(MIN_Y, S.H - hy))), (d.vy = 0);
    d.sp = hypot(d.vx, d.vy);
    d.surf = d.y <= ZONE;

    if (d.mode === FREE && !d.surf && abs(d.vx) > 10) {
      const face = d.vx > 0 ? 1 : -1;
      if (face !== d.face) (d.face = face), (d.tilt = -d.tilt); // keep the head where it was
    }

    d.breath = d.surf ? min(100, d.breath + REFILL * dt) : max(0, d.breath - DRAIN * dt);
    if (d.mode === FREE && d.breath <= 0) d.mode = ASCEND;
    else if (d.mode === ASCEND && d.surf) d.mode = BREATHE;
    else if (d.mode === BREATHE && d.breath >= 100) d.mode = FREE;

    d.still = d.mode === FREE && !d.surf && d.sp < STILL ? d.still + dt : 0;
    d.recoil = max(0, d.recoil - dt);
    const vert = d.surf || d.mode !== FREE;
    d.aim = S.armed && !vert && d.sp < 30 && S.inSight;
    const tilt = vert
      ? (-PI / 2) * d.face
      : d.sp < 12
        ? 0
        : clamp(atan2(d.vy, abs(d.vx) + 20), -0.45, 0.45) * d.face;
    d.tilt += (tilt - d.tilt) * min(1, dt * 5);
    d.kick += dt * (vert ? 3 : d.sp < 12 ? 0 : 2 + d.sp / 14);

    if (!d.surf && (d.bubT -= dt) <= 0) {
      d.bubT = rand(1.5, 4) * (0.35 + (0.65 * d.breath) / 100); // more bubbles when short of breath
      const [bx, by] = toWorld(29, 10);
      for (let i = 0, n = (1 + random() * 3) | 0; i < n; i++)
        S.bub.push({ x: bx + rand(-2, 2), y: by - i * 5, vy: -rand(26, 44), ph: rand(0, 6), big: random() < 0.3 });
    }
  }

  // ---------------------------------------------------------------- grouper
  const HIDE_SEL = 'img,picture,video,canvas,svg,figure,article,section,aside,pre,table,blockquote,iframe,[class*="card"]';

  function setState(st) {
    const f = S.f;
    f.st = st;
    f.t = 0;
    if (st === WANDER) f.hideAt = rand(12, 25);
  }

  function enter() {
    const f = S.f, left = random() < 0.5;
    Object.assign(f, {
      x: left ? -40 : S.W + 40,
      y: rand(FISH_TOP + 40, max(FISH_TOP + 41, S.H - 80)),
      wa: left ? 0 : PI, vx: left ? 40 : -40, vy: 0, face: left ? 1 : -1, alpha: 1, spot: null,
    });
    setState(WANDER);
  }

  function flee() {
    const f = S.f, d = S.d;
    let fx = f.x - d.x;
    const fy = (f.y - d.y) * 0.5;
    if (abs(fx) < 1) fx = random() < 0.5 ? -1 : 1;
    const n = hypot(fx, fy);
    f.fx = fx / n;
    f.fy = fy / n;
    f.cd = 6;
    S.photoT = 0;
    setState(FLEE);
  }

  function beCurious() {
    S.f.side = S.f.x < S.d.x ? -1 : 1; // stay on the side it came from
    S.photoT = S.photoOut = 0;
    setState(CURIOUS);
  }

  // A visible, large-ish page element whose edge can act as a crevice.
  function findSpot(far) {
    const f = S.f, d = S.d, out = [], off = 10 * SC;
    let list = doc.querySelectorAll(HIDE_SEL);
    if (!list.length) list = doc.querySelectorAll('p,li,h1,h2,h3');
    for (let i = 0, n = min(list.length, 400); i < n; i++) {
      const node = list[i];
      if (node.closest('[data-orfoz]')) continue;
      const r = node.getBoundingClientRect();
      if (r.width < 80 || r.height < 40) continue;
      const mid = clamp((r.top + r.bottom) / 2, max(r.top, FISH_TOP), min(r.bottom, S.H - 40));
      // tail inside the element, head outside: like a grouper in its hole
      const pts = [
        [r.left + off, mid, -1],
        [r.right - off, mid, 1],
        [r.left + off, r.bottom - 4 * SC, -1],
        [r.right - off, r.bottom - 4 * SC, 1],
      ];
      for (const [x, y, face] of pts) {
        if (x < 30 || x > S.W - 30 || y < FISH_TOP || y > S.H - 40 || y < r.top || y > r.bottom) continue;
        const k = far ? -hypot(x - d.x, y - d.y) : hypot(x - f.x, y - f.y);
        out.push({ el: node, ox: x - r.left, oy: y - r.top, face, k, r: null, rt: 0 });
      }
    }
    if (!out.length) return null;
    out.sort((a, b) => a.k - b.k);
    return out[(random() * min(far ? 3 : 5, out.length)) | 0];
  }

  function hide(far) {
    const f = S.f, spot = findSpot(far);
    f.fast = far;
    if (!spot) return setState(WANDER);
    f.spot = spot;
    setState(TO_HIDE);
  }

  // Where the hiding spot is now (the page may have scrolled).
  function spotPos() {
    const s = S.f.spot;
    if (!s || !s.el.isConnected) return null;
    if (S.dirty || !s.r || S.t - s.rt > 0.5) (s.r = s.el.getBoundingClientRect()), (s.rt = S.t);
    const x = s.r.left + s.ox, y = s.r.top + s.oy;
    if (x < -40 || x > S.W + 40 || y < FISH_TOP - 20 || y > S.H + 20) return null;
    return [x, y];
  }

  function wander(dt) {
    const f = S.f;
    f.wa += (random() - 0.5) * 4 * dt;
    f.wa = atan2(sin(f.wa), cos(f.wa));
    const turn = (to, rate) => {
      const da = ((to - f.wa + PI * 3) % (PI * 2)) - PI;
      f.wa += clamp(da, -rate * dt, rate * dt);
    };
    const right = cos(f.wa) >= 0;
    if (f.x < 80) turn(0, 2.2);
    else if (f.x > S.W - 80) turn(PI, 2.2);
    if (f.y < FISH_TOP + 30) turn(right ? 0.6 : PI - 0.6, 1.6);
    else if (f.y > S.H - 70) turn(right ? -0.6 : PI + 0.6, 1.6);
    else if (abs(sin(f.wa)) > 0.5) turn(right ? 0 : PI, 0.6); // mostly horizontal
  }

  function updFish(dt) {
    const f = S.f, d = S.d;
    f.t += dt;
    f.cd = max(0, f.cd - dt);
    f.shake = max(0, f.shake - dt);
    const dist = hypot(d.x - f.x, d.y - f.y);
    const free = d.mode === FREE && !d.surf;
    const fast = d.mode === FREE && d.sp > FAST && dist < 200;
    const curious = free && f.cd <= 0 && d.still >= 1.5 && dist < 300;
    let vx = f.vx, vy = f.vy, rate = 1.5; // desired velocity and how quickly to reach it

    switch (f.st) {
      case AWAY:
        if (f.t > f.dur) enter();
        return;
      case WANDER:
        if (fast) return flee();
        if (curious) return beCurious();
        if (f.t > f.hideAt) return hide(false);
        wander(dt);
        vx = cos(f.wa) * 40;
        vy = sin(f.wa) * 18;
        break;
      case TO_HIDE:
      case HIDDEN: {
        const p = spotPos();
        if (!p) {
          f.spot = null;
          setState(WANDER);
          break;
        }
        if (f.st === TO_HIDE) {
          if (curious) return beCurious();
          const ex = p[0] - f.x, ey = p[1] - f.y, e = hypot(ex, ey);
          const v = min(f.fast ? 150 : 70, e * 3);
          if (e < 3) {
            setState(HIDDEN);
            f.dur = rand(4, 8);
            f.face = f.spot.face;
            vx = vy = 0;
          } else (vx = (ex / e) * v), (vy = (ey / e) * v);
          rate = 4;
        } else {
          (f.x = p[0]), (f.y = p[1]), (vx = vy = f.vx = f.vy = 0); // moves with the page
          if (f.t > f.dur) (f.spot = null), setState(WANDER);
        }
        break;
      }
      case FLEE:
        if (f.t > 1.2) return hide(true);
        vx = f.fx * 240;
        vy = f.fy * 240;
        rate = 6;
        break;
      case CURIOUS: {
        if (fast) return flee();
        if (!free || dist > 340 || f.t > 25) {
          f.cd = 6;
          S.photoT = 0;
          return setState(WANDER);
        }
        // hold ~100 px away (80–120), level with the diver, facing it
        const ex = d.x + f.side * 100 - f.x, ey = d.y - f.y, e = hypot(ex, ey);
        const v = e < 5 ? 0 : min(35, e * 1.5);
        vx = e ? (ex / e) * v : 0;
        vy = e ? (ey / e) * v : 0;
        rate = 2;
        f.face = d.x > f.x ? 1 : -1;
        // the other ending: stay close for 10 s without shooting
        if (!S.photoDone) {
          if (dist <= 120) (S.photoT += dt), (S.photoOut = 0);
          else if ((S.photoOut += dt) > 0.5) S.photoT = 0;
          if (S.photoT >= 10) return photo();
        }
        break;
      }
      case RELEASED:
        if (f.shake > 0) (vx = vy = 0), (rate = 20);
        else {
          (vx = f.fx * 300), (vy = 0), (rate = 5);
          if (f.x < -80 || f.x > S.W + 80) setState(AWAY), (f.dur = rand(8, 15));
        }
        break;
    }

    f.vx += (vx - f.vx) * min(1, dt * rate);
    f.vy += (vy - f.vy) * min(1, dt * rate);
    if (f.st !== HIDDEN) (f.x += f.vx * dt), (f.y += f.vy * dt);
    if (f.st === WANDER || f.st === CURIOUS) f.y = clamp(f.y, FISH_TOP, max(FISH_TOP, S.H - 14 * SC));
    if (f.st !== CURIOUS && f.st !== HIDDEN && abs(f.vx) > 6) f.face = f.vx > 0 ? 1 : -1;
    f.alpha += ((f.st === HIDDEN ? 0.35 : 1) - f.alpha) * min(1, dt * 3);
    f.anim += dt * (f.st === FLEE || f.st === RELEASED ? 14 : 1.5 + hypot(f.vx, f.vy) / 12);
  }

  const hittable = () => [WANDER, CURIOUS, TO_HIDE, FLEE].includes(S.f.st);
  // the grouper's body (no tail, no fins), in page coordinates
  function box() {
    const f = S.f, l = f.face > 0 ? -12 : -20;
    return { l: f.x + l * SC, r: f.x + (l + 32) * SC, t: f.y - 8 * SC, b: f.y + 8 * SC };
  }
  // Would a shot fired now hit?
  function sight() {
    const d = S.d, sp = S.sp;
    if (!S.armed || sp.st !== LOADED || sp.reload > 0 || d.mode !== FREE || d.surf || !hittable()) return false;
    const b = box(), [x0, y] = spearTip(), x1 = x0 + d.face * RANGE;
    return y >= b.t && y <= b.b && max(x0, x1) >= b.l && min(x0, x1) <= b.r;
  }

  // ------------------------------------------------------------------ spear
  function fire() {
    const d = S.d, [x, y] = spearTip();
    d.recoil = 0.35;
    d.breath = max(0, d.breath - SHOT_COST);
    Object.assign(S.sp, { st: FLY, x, y, dir: d.face, dist: 0, reload: RELOAD, a: 1 });
    S.photoT = 0;
    emit('fire');
  }

  function updSpear(dt) {
    const sp = S.sp, f = S.f;
    sp.reload = max(0, sp.reload - dt);
    if (sp.st === FLY) {
      const x0 = sp.x, step = SPEAR_V * dt;
      sp.x += sp.dir * step;
      sp.dist += step;
      if (hittable()) {
        const b = box(); // swept test: no tunnelling at low frame rates
        if (sp.y >= b.t && sp.y <= b.b && max(x0, sp.x) >= b.l && min(x0, sp.x) <= b.r) {
          sp.x = sp.dir > 0 ? b.l + 2 * SC : b.r - 2 * SC;
          return hit();
        }
      }
      if (sp.dist >= RANGE) {
        sp.st = REEL;
        // a miss close by startles the grouper
        if ([WANDER, CURIOUS, TO_HIDE].includes(f.st) && hypot(f.x - S.d.x, f.y - S.d.y) < 320) flee();
      }
    } else if (sp.st === REEL) {
      const g = GUN[pose()], [tx, ty] = toWorld(g[1], g[2] + 0.5);
      const ex = tx - sp.x, ey = ty - sp.y, e = hypot(ex, ey), step = REEL_V * dt;
      if (e <= step) sp.st = LOADED;
      else (sp.x += (ex / e) * step), (sp.y += (ey / e) * step);
    } else if (sp.st === FADE && (sp.a -= dt * 2.5) <= 0) sp.st = GONE;
  }

  // -------------------------------------------------------------- the lesson
  function hit() {
    S.frozen = true;
    S.sp.st = HANG;
    S.f.st = HIT;
    emit('hit');
    later(openCard, 300);
  }

  function openCard() {
    if (!S.on || S.card) return;
    S.card = true;
    S.prev = doc.activeElement;
    if (!card) {
      const bd = el('div', 'backdrop');
      const dlg = el('div', 'card', {
        role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'orfoz-title', 'aria-describedby': 'orfoz-desc', tabindex: '-1',
      });
      dlg.innerHTML =
        `<div class="orfoz-head"><h2 class="orfoz-title" id="orfoz-title">${TEXT.title}</h2></div>` +
        `<div class="orfoz-body" id="orfoz-desc">${TEXT.body}</div>` +
        `<div class="orfoz-actions"><button type="button" class="orfoz-btn orfoz-primary">${TEXT.release}</button>` +
        (INFO ? `<a class="orfoz-btn">${TEXT.more}</a>` : '') +
        '</div>';
      dlg.firstChild.prepend(pix(9, 1));
      const [btn, a] = dlg.querySelectorAll('button,a');
      on(btn, 'click', release);
      if (a) {
        Object.assign(a, { href: INFO, target: '_blank', rel: 'noopener' });
        on(a, 'click', () => emit('learn_more'));
      }
      on(bd, 'mousedown', (e) => e.preventDefault()); // keeps focus in the dialog
      doc.body.append(bd, dlg);
      card = { bd, dlg, btn, a };
    }
    card.bd.hidden = card.dlg.hidden = false;
    if (hud.root) hud.root.inert = true;
    requestAnimationFrame(() => card && [card.bd, card.dlg].forEach((n) => n.classList.add('orfoz-on')));
    card.btn.focus({ preventScroll: true });
  }

  function closeCard() {
    S.card = false;
    [card.bd, card.dlg].forEach((n) => n.classList.remove('orfoz-on'));
    later(() => {
      if (!S.card && card) card.bd.hidden = card.dlg.hidden = true;
    }, 300);
    if (hud.root) hud.root.inert = false;
    const p = S.prev;
    S.prev = null;
    if (p && p !== doc.body && p.isConnected && p.focus) p.focus({ preventScroll: true });
    else if (card.dlg.contains(doc.activeElement)) doc.activeElement.blur();
  }

  function trapTab(e) {
    const first = card.btn, lastEl = card.a || first, a = doc.activeElement;
    if (!card.dlg.contains(a)) e.preventDefault(), first.focus();
    else if (e.shiftKey && a === first) e.preventDefault(), lastEl.focus();
    else if (!e.shiftKey && a === lastEl) e.preventDefault(), first.focus();
  }

  // "Let it go": the grouper swims off, the diver stays unarmed for the session.
  function release() {
    if (!S.card) return;
    closeCard();
    const f = S.f;
    S.frozen = false;
    S.armed = false;
    store('s', 'orfoz:unarmed', '1');
    Object.assign(S.sp, { st: FADE, a: 1 });
    setState(RELEASED);
    f.shake = 0.4;
    f.fx = f.x < S.d.x ? -1 : 1;
    emit('release');
    startLoop();
  }

  function photo() {
    S.photoDone = true;
    store('s', 'orfoz:photo', '1');
    S.f.cd = 10;
    setState(WANDER);
    const flash = el('div', 'flash');
    doc.body.appendChild(flash);
    later(() => flash.remove(), 600);
    toast.textContent = '';
    toast.append(pix(17, 2), doc.createTextNode(TEXT.photo));
    toast.classList.add('orfoz-on');
    later(() => toast && toast.classList.remove('orfoz-on'), 5000);
    emit('photo');
  }

  // ----------------------------------------------------------------- render
  function blit(i, x, y, face, ang, alpha, extra) {
    const [sx, w, h] = FR[i];
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(round(x), round(y));
    if (ang) ctx.rotate(ang);
    ctx.scale(face * SC, SC);
    ctx.drawImage(sheet, sx, 0, w, h, -w / 2, -h / 2, w, h);
    if (extra) ctx.translate(1 - w / 2, 1 - h / 2), extra(); // art pixel coordinates
    ctx.restore();
  }

  function drawSpear() {
    const sp = S.sp, g = GUN[pose()], [mx, my] = toWorld(g[3], g[4]);
    const len = 13 * SC, tail = sp.x - sp.dir * len, y = round(sp.y - SC / 2);
    ctx.save();
    ctx.globalAlpha = sp.st === FADE ? max(0, sp.a) : 1;
    // the line back to the gun; it sags while being reeled in
    ctx.strokeStyle = 'rgba(235,242,245,.8)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(mx, my);
    if (sp.st === REEL) {
      const sag = min(16, abs(tail - mx) * 0.12);
      ctx.quadraticCurveTo((mx + tail) / 2, (my + sp.y) / 2 + sag, tail, sp.y);
    } else ctx.lineTo(tail, sp.y);
    ctx.stroke();
    const x0 = round(min(sp.x, tail));
    ctx.fillStyle = PAL.t;
    ctx.fillRect(x0, y, len, SC);
    ctx.fillStyle = PAL.u;
    ctx.fillRect(sp.dir > 0 ? x0 + len - 2 * SC : x0, y, 2 * SC, SC); // tip
    ctx.fillRect(sp.dir > 0 ? x0 + len - 4 * SC : x0 + 3 * SC, y - SC, SC, SC); // flopper
    ctx.restore();
  }

  let debugDraw = null;
  DEBUG: debugDraw = () => {
    const f = S.f, d = S.d, b = box();
    ctx.save();
    ctx.font = '11px monospace';
    ctx.lineWidth = 1;
    ctx.strokeStyle = hittable() ? 'rgba(220,30,30,.85)' : 'rgba(120,120,120,.6)';
    ctx.strokeRect(b.l, b.t, b.r - b.l, b.b - b.t);
    ctx.strokeStyle = 'rgba(30,120,220,.35)';
    for (const r of [200, 300]) ctx.beginPath(), ctx.arc(f.x, f.y, r, 0, 7), ctx.stroke();
    ctx.fillStyle = '#b00';
    ctx.fillText(`${f.st} ${f.t.toFixed(1)}s cd ${f.cd.toFixed(1)} photo ${S.photoT.toFixed(1)}`, f.x - 70, f.y - 16 * SC);
    ctx.fillText(`${d.mode} breath ${d.breath | 0} v ${d.sp | 0} still ${d.still.toFixed(1)}${S.inSight ? ' SIGHT' : ''}`, d.x - 70, d.y - 14 * SC);
    const p = f.spot && spotPos();
    if (p) ctx.fillRect(p[0] - 3, p[1] - 3, 6, 6);
    ctx.restore();
  };

  function render() {
    const d = S.d, f = S.f, sp = S.sp;
    ctx.clearRect(0, 0, S.W, S.H);

    {
      // The waterline is always faintly there, so the way up is never a guess; it turns solid near the
      // surface and when breath runs low. A light and a dark row keep it visible on light and dark pages.
      const h = max(1, SC / 2);
      ctx.globalAlpha = S.surfA;
      for (const [c, dy, th] of [['#e6f6fd', -h, h], ['#3a86b0', 0, 2 * h]]) {
        ctx.fillStyle = c;
        for (let x = 0; x < S.W; x += 2 * SC) ctx.fillRect(x, WL + dy + round(sin(x / 26 + S.t * 2.2) * 1.6) * h, 2 * SC, th);
      }
      ctx.globalAlpha = 1;
    }

    for (const b of S.bub) {
      const s = b.big ? 2 * SC : SC;
      ctx.fillStyle = b.big ? 'rgba(190,232,248,.55)' : 'rgba(225,246,255,.8)';
      ctx.fillRect(b.x, b.y, s, s);
      if (b.big) (ctx.fillStyle = 'rgba(255,255,255,.9)'), ctx.fillRect(b.x, b.y, SC, SC);
    }

    if (f.st !== AWAY) {
      const k = floor(f.anim), still = hypot(f.vx, f.vy) < 8 && f.st !== RELEASED;
      const tail = f.st === FLEE || (f.st === RELEASED && !f.shake) ? [1, 3, 2, 3][k % 4] : still ? 0 : [0, 1, 0, 2][k % 4];
      const mouth = still && S.t % 1.8 < 0.45 ? 1 : 0; // gulping water while it hovers
      const tilt = f.st === HIDDEN ? 0 : quant(clamp(f.vy / 150, -0.2, 0.2) * f.face);
      const jitter = f.shake > 0 ? (((S.t * 30) | 0) % 2 ? SC : -SC) : 0;
      blit(9 + tail * 2 + mouth, f.x + jitter, f.y, f.face, tilt, f.alpha);
    }

    if (sp.st === FLY || sp.st === REEL || sp.st === HANG || sp.st === FADE) drawSpear();

    const vert = d.surf || d.mode !== FREE, p = pose();
    const fin = d.sp < 12 && !vert ? 1 : [0, 1, 2, 1][floor(d.kick) % 4];
    const bob = d.sp < 12 && !vert ? round(sin(S.t * 1.6) * 1.2) * (SC / 2) : 0;
    const loaded = S.armed && sp.st === LOADED;
    blit(fin * 3 + (S.armed ? p : 2), d.x - (d.recoil > 0.25 ? d.face * SC : 0), d.y + bob, d.face, quant(d.tilt), 1, loaded && (() => {
      const g = GUN[p];
      ctx.fillStyle = PAL.t;
      ctx.fillRect(g[0], g[2], g[1] - g[0], 1);
      ctx.fillStyle = PAL.u;
      ctx.fillRect(g[1], g[2], 1, 1);
    }));

    DEBUG: if (DBG) debugDraw();
  }

  // -------------------------------------------------------------------- HUD
  const flag = (key, value, node, cls) => {
    if (HC[key] !== value) (HC[key] = value), node.classList.toggle(cls, value);
  };
  function hudSync() {
    const d = S.d, b = round(d.breath);
    if (HC.b !== b) {
      HC.b = b;
      hud.fill.style.width = b + '%';
      hud.fill.style.background = `hsl(${round(b * 2.05)},72%,52%)`; // blue → red as it empties
    }
    flag('low', b < 20, hud.root, 'orfoz-low');
    const dim = S.armed && (S.sp.reload > 0 || S.sp.st !== LOADED || d.surf || d.mode !== FREE);
    flag('dim', dim, hud.fire, 'orfoz-dim');
    flag('pulse', S.armed && !dim && S.inSight, hud.fire, 'orfoz-pulse');
    if (HC.armed !== S.armed) {
      HC.armed = S.armed;
      hud.fire.innerHTML = S.armed ? `<span class="orfoz-key">[Z]</span> ${TEXT.fire}` : TEXT.unarmed;
    }
  }

  function makeHud() {
    const root = el('div', 'hud');
    root.innerHTML =
      `<div class="orfoz-row"><span>${TEXT.breath}</span><span class="orfoz-bar" aria-hidden="true"><span class="orfoz-fill"></span></span>` +
      `<button type="button" class="orfoz-x" aria-label="${TEXT.hide}" title="${TEXT.hide}">✕</button></div><div class="orfoz-fire"></div>`;
    const x = root.querySelector('button');
    on(x, 'click', () => {
      disable();
      if (icon) icon.focus();
    });
    doc.body.appendChild(root);
    hud = { root, x, fill: root.querySelector('.orfoz-fill'), fire: root.lastChild };
    for (const k in HC) delete HC[k];
  }

  function showIcon() {
    if (!icon) {
      icon = el('button', 'icon', { type: 'button', 'aria-label': TEXT.show, title: TEXT.show });
      icon.appendChild(pix(9, 1, true));
      on(icon, 'click', () => {
        enable();
        if (hud.x) hud.x.focus();
      });
      doc.body.appendChild(icon);
    }
    icon.hidden = !!S.suspended;
  }

  // ------------------------------------------------------------------- loop
  // The world is the size of the viewport and the canvas is pinned to it in CSS pixels, so the two always
  // agree. The canvas itself is not measured: around a tab switch, Safari once reported its default
  // 300 x 150 before its CSS size applied, and that small world was stretched across the whole page.
  function size() {
    if (!cv) return;
    const r = min(2, window.devicePixelRatio || 1), v = doc.scrollingElement || doc.documentElement;
    const fit = (c, n) => (c > n - 40 ? c : n); // c may fall short of n by a scroll bar, no more
    S.W = fit(v.clientWidth, window.innerWidth);
    S.H = fit(v.clientHeight, window.innerHeight);
    cv.style.width = S.W + 'px';
    cv.style.height = S.H + 'px';
    cv.width = round(S.W * r);
    cv.height = round(S.H * r);
    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.imageSmoothingEnabled = false;
    S.dirty = true;
    if (S.frozen) render(); // resizing clears the canvas
  }

  // One step of the simulation; frame() runs it once per animation frame.
  function tick(dt) {
    S.t += dt;
    updDiver(dt);
    updSpear(dt);
    if (S.frozen) return; // a hit: the scene stops where it is
    updFish(dt);
    S.bub = S.bub.filter((b) => {
      b.y += b.vy * dt;
      b.x += sin(S.t * 3 + b.ph) * 10 * dt;
      return b.y > WL + 4;
    });
    S.inSight = sight();
    const up = S.d.y < ZONE + 40 || S.d.mode !== FREE || S.d.breath < 30;
    S.surfA += ((up ? 1 : 0.3) - S.surfA) * min(1, dt * 4);
    S.dirty = false;
  }

  function frame(ts) {
    raf = 0;
    if (!S.on || S.suspended) return;
    tick(last ? min(0.05, (ts - last) / 1000) : 0);
    last = ts;
    render();
    hudSync();
    if (!S.frozen) raf = requestAnimationFrame(frame); // frozen: the hit frame stays on screen
  }
  function startLoop() {
    if (!raf && S.on && !S.suspended && !S.frozen && !doc.hidden) (last = 0), (raf = requestAnimationFrame(frame));
  }
  function stopLoop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  // -------------------------------------------------------------- lifecycle
  function startGame() {
    if (S.on) return;
    cv = el('canvas', 'canvas', { 'aria-hidden': 'true' });
    doc.body.appendChild(cv);
    ctx = cv.getContext('2d');
    makeHud();
    toast = el('div', 'toast', { role: 'status', 'aria-live': 'polite' });
    doc.body.appendChild(toast);
    S.on = true;
    size();
    reset();
    hudSync();
    startLoop();
  }

  function stopGame() {
    if (!S.on) return;
    stopLoop();
    for (const n of [cv, hud.root, toast, card && card.bd, card && card.dlg]) if (n) n.remove();
    cv = ctx = toast = card = null;
    hud = {};
    S.on = false;
  }

  const typing = (n) => !!n && (n.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName));
  function onKey(e) {
    if (!S.on || S.suspended) return;
    if (S.card) {
      if (e.key === 'Escape') e.preventDefault(), release();
      else if (e.key === 'Tab') trapTab(e);
      return;
    }
    if ((e.key || '').toLowerCase() !== 'z') return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.isComposing || e.defaultPrevented) return;
    if (typing(e.composedPath ? e.composedPath()[0] : e.target) || typing(doc.activeElement)) return;
    const d = S.d, sp = S.sp;
    if (S.frozen || !S.armed || d.mode !== FREE || d.surf || sp.st !== LOADED || sp.reload > 0) return;
    fire(); // never preventDefault: the page keeps its own shortcuts
  }

  function boot() {
    booted = true;
    const style = doc.createElement('style');
    style.id = 'orfoz-style';
    style.textContent = css();
    (doc.head || doc.documentElement).appendChild(style);
    buildSheet();
    S.armed = store('s', 'orfoz:unarmed') !== '1';
    S.photoDone = store('s', 'orfoz:photo') === '1';
    on(window, 'mousemove', (e) => ((S.mx = e.clientX), (S.my = e.clientY)), { passive: true });
    on(window, 'keydown', onKey);
    // a tab that comes back may have missed a resize while it was hidden
    on(doc, 'visibilitychange', () => (doc.hidden ? stopLoop() : (onResize(), startLoop())));
    on(window, 'scroll', () => (S.dirty = true), { passive: true, capture: true });
    on(doc, 'focusin', (e) => {
      if (S.card && card && !card.dlg.contains(e.target)) card.btn.focus({ preventScroll: true });
    });
    if (store('l', 'orfoz:disabled') === '1') showIcon();
    else startGame();
  }

  // Nothing is created below 768 px; the widget starts once the window is wide enough.
  function onResize() {
    const narrow = window.innerWidth < 768;
    if (!booted) {
      if (!narrow) boot();
      return;
    }
    if (narrow !== !!S.suspended) {
      S.suspended = narrow;
      for (const n of [cv, hud.root, icon, toast]) if (n) n.hidden = narrow;
      if (narrow) {
        if (S.card) release();
        stopLoop();
      } else startLoop();
    }
    size();
  }

  function init() {
    if (!alive) return;
    // No motion for people who asked for less of it, no game on touch screens.
    if (mq('(prefers-reduced-motion: reduce)') || mq('(hover: none)') || mq('(pointer: coarse)')) return;
    on(window, 'resize', onResize);
    const rm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    if (rm && rm.addEventListener) on(rm, 'change', (e) => e.matches && destroy());
    onResize();
  }

  // -------------------------------------------------------------------- API
  function enable() {
    if (!alive) return;
    store('l', 'orfoz:disabled', null);
    if (!booted) return;
    if (icon) icon.remove(), (icon = null);
    if (!S.on) startGame(), emit('enable');
  }

  function disable() {
    if (!alive) return;
    store('l', 'orfoz:disabled', '1');
    if (!booted) return;
    if (S.on) {
      if (S.card) release();
      stopGame();
      emit('disable');
    }
    showIcon();
  }

  function destroy() {
    if (!alive) return;
    alive = false;
    ac.abort();
    stopLoop();
    for (const id of timers) clearTimeout(id);
    timers.clear();
    doc.querySelectorAll('[data-orfoz],#orfoz-style').forEach((n) => n.remove());
    S.on = false;
    cv = ctx = toast = card = icon = null;
    hud = {};
    DEBUG: delete api._;
  }

  const api = { version: VERSION, enable, disable, destroy };
  DEBUG: if (DBG)
    api._ = {
      S,
      art: () => (buildSheet(), { sheet, FR, PAL }),
      // advances the game by `sec` seconds without waiting for animation frames (tests)
      step(sec, dt = 1 / 60) {
        for (let i = round(sec / dt); i-- > 0 && S.on && !S.suspended && !S.frozen; ) tick(dt);
        if (S.on) render(), hudSync();
      },
    };
  window.Orfoz = api;

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
