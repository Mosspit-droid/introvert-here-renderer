// The stealth game as a small platformer (Barry, 21 Nov): old-handheld feel, two actions, one proper level.
//
// The hero is Hoodini. He is trying to get out of the office to the door at the far end. You cannot hurt anyone. Touching a person, or one
// of a talker's speech bubbles, is a conversation: it knocks a quarter off your social battery. Jump (A) over and around
// them. Hood Up (B): sit down, hood tight, and for a couple of seconds nobody notices you, but you cannot move.
// Steering is a thumb pad (gradual), with extra grip in the air. Low ceilings make Hood Up the only way through.
// Quiet rooms are checkpoints. Chasers run at you for a few seconds when you come near, then need a rest.
// Level 4 is the park: bouncy castles (hold A to go higher), balloons to fetch for three children, a slide,
// swings, a roundabout and a seesaw. No runners.
// Level 3 also has the crying corner: two friends who block the stairs until you bring them tissues from the kitchen.
// Level 3 adds dark rooms (a light switch toggles a room; in the dark nobody sees you) and a plate of food.
// Coffee: fast legs for six seconds. Phone: a fake call that lets one person or bubble go by for free.
// Tea tops the battery up; three "plans cancelled" notes are hidden for the thorough; headphones make you un-talk-to-able
// for a few seconds; office chairs bounce you. Fall down a gap and you lose a quarter and go back to the last safe spot.
//
// The hero, the people and the objects are Barry's flat "sticker" drawings (stealth-art/src/hero-*.png, flat-*.png).
// The floor, walls, windows and shelves are drawn in code. Wording is draft for Barry.
import { ART } from "./stealth-art/art.js";
import { TUNES, MUSIC_JS, SFX_JS } from "./stealth-music.js";

const TITLE = "Hoodini: The OK Escape";
const SHARE_DESC = "Get Hoodini home without talking to anyone. Seven levels of small talk, dodged.";   // the line under the picture when the link is shared: a draft for Barry   // working title
const HERO_NAME = "Hoodini";            // Barry's name for the introvert (21 Nov)

// The office: 250 squares long and 20 high (two storeys; the screen shows 11). Built from a list of placements so the
// rows cannot come out different lengths.
// # floor, wall or ceiling  F filing cabinet (solid)  = shelf or desk (jump up through it)  ^ office chair (bounces you)
// o tea  N plans-cancelled note  H headphones  c coffee (speed)  m phone call (one free pass)  K quiet room (checkpoint)  D the door out  S start
// P stander  W walker  T talker (speech bubbles)  C chaser (runs at you)  w where a walker turns round (invisible)
// Keys (Barry, 23 Nov): the thing to collect, about a hundred a level, and you need 40 of them to open the way out.
// They are scattered automatically over everywhere Hoodini can reach on foot (a rough model of his jump, chairs and
// bouncy castles), every third one up at jump height, and never on top of a person. Wide gaps only count as crossable when they are
// real drops (a pit, water), because each of those has a swing, a bus or balloons over it.
// The Home Run's curtain-twitcher windows, and a pass that moves any key sitting in front of one down out of the way,
// so no key is hidden behind a curtain (Barry, 4 Dec). The window sums match twWin() in the game code.
const HOME_TWITCH = [{ x: 22, ph: 0 }, { x: 62, ph: 3.1 }, { x: 113, ph: 6 }, { x: 131, ph: 1.7 }, { x: 173, ph: 4.4 }];
function offWindows(map, wins) {
  const g = map.map((r) => r.split("")), H = g.length, HW = 5.3, HH = HW * 585 / 468, gy = H - 2;
  wins.forEach((q) => { const x0 = Math.floor(q.x / HW) * HW + HW * .197 - .15, x1 = x0 + HW * .178 + .3, y0 = gy - HH + HH * .345 - .15, y1 = y0 + HH * .158 + .3;
    for (let y = Math.floor(y0 - .93); y <= Math.floor(y1 - .07); y++) for (let x = Math.floor(x0 - .93); x <= Math.floor(x1 - .07); x++) {
      if (!g[y] || g[y][x] !== "e") continue; const to = [Math.floor(y1 - .07) + 1, Math.floor(y1 - .07) + 2].find((r) => g[r] && g[r][x] === "."); if (to != null) { g[y][x] = "."; g[to][x] = "e"; } } });
  return g.map((r) => r.join(""));
}
function keyed(map, n = 100, seeds = [], opts = {}) {
  const H = map.length, W = map[0].length, g = map.map((r) => r.replace(/o/g, ".").split(""));   // no more cups of tea: the keys top up the battery now (Barry, 23 Nov)
  const T = (x, y) => (y >= H ? "." : y < 0 || x < 0 || x >= W ? "#" : g[y][x]), sol = (c) => c === "#" || c === "F", floor = (c) => sol(c) || c === "=" || c === "B";
  const stand = (x, y) => y >= 1 && !sol(T(x, y)) && !sol(T(x, y - 1)) && floor(T(x, y + 1));
  const clearCol = (x, y0, y1) => { for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) if (sol(T(x, y))) return false; return true; };
  let start = null; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y][x] === "S") start = [x, y];
  const seen = new Set([start.join()]), q = [start]; seeds.forEach((sd) => { seen.add(sd.join()); q.push(sd); });
  while (q.length) { const [x, y] = q.shift(), maxUp = T(x, y) === "^" ? 6 : T(x, y + 1) === "B" ? 11 : 3;
    for (let dx = -14; dx <= 14; dx++) for (let up = maxUp; up >= -H; up--) { const nx = x + dx, ny = y - up; if (!stand(nx, ny) || seen.has(nx + "," + ny)) continue;
      if (Math.abs(dx) > 4) {   // long crossings only on the level or downwards, and only over a real drop (water, a pit): those all have a swing, a bus or balloons
        if (up > 0) continue; let pit = true;
        for (let xi = Math.min(x, nx) + 1; pit && xi < Math.max(x, nx); xi++) for (let yy = Math.min(y, ny); yy < H; yy++) if (floor(T(xi, yy))) { pit = false; break; }
        if (!pit) continue; }
      if (up > 1 && maxUp === 3 && Math.abs(dx) > 3) continue;
      const top = Math.min(y, ny) - 1; let ok = clearCol(x, top, y) && clearCol(nx, top, ny);
      for (let xi = Math.min(x, nx) + 1; ok && xi < Math.max(x, nx); xi++) ok = !sol(T(xi, top)) && !sol(T(xi, top + 1));
      if (ok) { seen.add(nx + "," + ny); q.push([nx, ny]); } } }
  let doorX = W; for (let y = 0; y < H; y++) { const d = g[y].indexOf("D"); if (d >= 0) doorX = Math.min(doorX, d); }   // nothing at or past the way out: touching it ends the level
  // Laid out the way coins are in the old platformers (Barry, 3 Dec), not scattered: an arc over each person or crate you can hop,
  // a row along each small platform, and short runs of three along the ground, spread evenly through the level.
  const busy = "PWTCGYJXQVMZARKDSh^g".replace(opts.unbusy || "~", ""), hop = "PTGF", av = !opts.avoid ? [] : Array.isArray(opts.avoid[0]) ? opts.avoid : [opts.avoid], inX = (x) => x >= 4 && x < doorX - 1 && !av.some((r) => x >= r[0] && x <= r[1]), isSeen = (x, y) => seen.has(x + "," + y);
  const clean = (x, y) => inX(x) && g[y][x] === "." && ![-1, 0, 1].some((d) => busy.includes(T(x + d, y))), air = (x, y) => y >= 1 && inX(x) && g[y][x] === ".";
  const under = (x, y) => { if (!opts.lowOnly) return false; for (let y2 = y + 1; y2 < H; y2++) if (isSeen(x, y2)) return true; return false; };   // lowOnly: where one route runs above another, keys go on the lower one only, so nobody has to double back (Barry, 3 Dec)
  const fixed = []; (opts.pre || []).forEach((q) => { if (g[q[1]][q[0]] === ".") { g[q[1]][q[0]] = "e"; n--; } });   // keys placed by hand count towards the total
  for (let y = 3; y < H; y++) for (let x = 4; x < doorX - 1; x++) {
    if (under(x, y)) continue;
    if (!inX(x) || !hop.includes(g[y][x]) || hop.includes(T(x - 1, y)) || hop.includes(T(x, y - 1)) || !floor(T(x, y + 1))) continue;
    let x1 = x; while (hop.includes(T(x1 + 1, y))) x1++;
    if (x1 - x > 1 || hop.includes(T(x1, y - 1)) || ![x - 2, x - 1, x1 + 1, x1 + 2].some((xx) => isSeen(xx, y))) continue;
    const up = "PT".includes(g[y][x]) || "PT".includes(g[y][x1]) ? 2 : 1, a = [[x - 1, y - up]]; for (let xi = x; xi <= x1; xi++) a.push([xi, y - up - 1]); a.push([x1 + 1, y - up]);
    if (a.every((c) => air(c[0], c[1]) && !sol(T(c[0], c[1] - 1)))) fixed.push(a); }
  const byRow = {}; seen.forEach((k) => { const [x, y] = k.split(",").map(Number); (byRow[y] = byRow[y] || []).push(x); });
  const slots = [];
  Object.keys(byRow).forEach((yy) => { const y = +yy, xs = byRow[y].sort((a, b) => a - b); let s0 = 0;
    for (let i = 1; i <= xs.length; i++) if (i === xs.length || xs[i] !== xs[i - 1] + 1) { const seg = xs.slice(s0, i); s0 = i;
      const free = seg.filter((x) => clean(x, y) && !(seg.length > 6 && under(x, y))); if (!free.length) continue;
      if (seg.length <= 6) { fixed.push(free.map((x) => [x, y])); continue; }
      let f0 = 0; for (let k = 1; k <= free.length; k++) if (k === free.length || free[k] !== free[k - 1] + 1) { const st = free.slice(f0, k); f0 = k; const sp = opts.step || 5, m = Math.floor((st.length + sp - 3) / sp), off = Math.floor((st.length - (m * sp - (sp - 3))) / 2);
        for (let r = 0; r < m; r++) slots.push([0, 1, 2].map((d) => [st[off + r * sp + d], y])); } } });
  const count = (L) => L.reduce((t, grp) => t + grp.length, 0); let keep = fixed, guard = 0; while (count(keep) > n * .7 && guard++ < 20) keep = keep.filter((_, i) => i % 4 !== 3);
  slots.sort((a, b) => a[0][0] - b[0][0] || a[0][1] - b[0][1]); const want = Math.min(slots.length, Math.floor((n - count(keep)) / 3));
  for (let i = 0; i < want; i++) keep.push(slots[Math.floor((i + .5) * slots.length / want)]);
  let made = 0; keep.forEach((grp) => grp.forEach(([x, y]) => { if (g[y][x] === "." && made < n) { g[y][x] = "e"; made++; } }));
  const rest = [...seen].map((k) => k.split(",").map(Number)).filter(([x, y]) => clean(x, y) && !under(x, y) && "e" !== T(x - 1, y) && "e" !== T(x + 1, y)).sort((a, b) => a[0] - b[0] || a[1] - b[1]), left = Math.min(n - made, rest.length);
  for (let i = 0; i < left; i++) { const [x, y] = rest[Math.floor((i + .5) * rest.length / left)]; if (g[y][x] === ".") { g[y][x] = "e"; made++; } }
  return g.map((r) => r.join(""));
}
function office() {
  const W = 250, H = 20, G = 17, U = 8, g = Array.from({ length: H }, () => Array(W).fill("."));
  const put = (x, y, c) => { g[y][x] = c; }, row = (x0, x1, y, c) => { for (let x = x0; x <= x1; x++) put(x, y, c); }, box = (x0, x1, y0, y1, c) => { for (let y = y0; y <= y1; y++) row(x0, x1, y, c); };
  const pit = (x0, x1) => box(x0, x1, 18, 19, "."), hole = (x0, x1) => box(x0, x1, 9, 10, ".");
  box(0, W - 1, 18, 19, "#"); box(0, 0, 0, 19, "#"); box(W - 1, W - 1, 0, 19, "#");
  put(2, G, "S");
  // 1. A gentle start: tea, a desk, the first person to hop over, a gap, cabinets, a walker under a shelf (note 1)
  row(5, 7, G, "o"); row(9, 11, 16, "="); put(10, 15, "o"); put(14, G, "P");
  pit(18, 20); put(18, 15, "o"); put(19, 14, "o"); put(20, 15, "o");
  put(24, G, "F"); box(25, 26, 16, G, "F"); put(31, G, "W"); row(28, 32, 14, "="); put(30, 13, "N");
  // 2. An office chair up to a high shelf (tea, headphones), then a talker
  put(36, G, "^"); row(38, 43, 12, "="); row(39, 41, 11, "o"); put(43, 11, "H"); put(48, G, "T");
  // 3. Two low corridors where you cannot jump: Hood Up is the only way past the speech bubbles, then past a walker
  box(53, 60, 13, 15, "#"); row(55, 58, G, "o"); put(63, G, "T");
  box(67, 74, 13, 15, "#"); put(66, G, "w"); put(71, G, "W"); put(75, G, "w");
  put(77, G, "K");
  // 4. Up to the first floor: a staircase of cabinets with a chair on top
  put(79, G, "F"); box(80, 81, 16, G, "F"); box(82, 84, 15, G, "F"); put(84, 14, "^"); box(86, 150, 9, 10, "#");
  // 5. The first floor: holes to fall through, a chaser, a chair up to note 2, a talker. Below it, the all-hands meeting.
  row(89, 91, U, "o"); put(94, U, "W"); hole(98, 100); put(106, U, "C"); hole(112, 116); row(113, 114, 9, "=");
  put(118, U, "^"); row(120, 124, 5, "="); put(122, 4, "N"); row(120, 121, 4, "o"); put(128, U, "F"); put(132, U, "T");   // the cabinet stops his chatter reaching the foot of the ledge (Barry, 23 Nov)
  hole(134, 137); row(139, 141, U, "o"); put(144, U, "W");
  for (let x = 93; x <= 147; x += 6) put(x, G, "P");   // spaced so each can be hopped; the first floor is the easier way
  put(88, G, "m"); put(103, U, "c");
  put(153, G, "K");
  // 6. The canteen: tables, a talker, a chaser, a birthday huddle with a way over the top (note 3), a gap
  row(158, 160, 16, "="); row(158, 160, 15, "o"); put(163, G, "T"); row(165, 167, 16, "="); put(168, G, "c"); put(170, G, "m"); put(172, G, "C");
  row(175, 176, 15, "="); row(179, 183, 13, "="); put(182, 12, "N"); row(178, 180, G, "P"); pit(187, 189); put(188, 14, "o");
  // (The w at 227 keeps the last chaser back from where you land after the gap.)
  // 7. The way out: islands with a walker, a cabinet staircase, a leap over someone and a gap, a chaser, a talker, the door
  put(193, G, "K");
  pit(198, 200); pit(205, 208); row(206, 207, G, "=");   // the island between the gaps is empty: somewhere to land
  put(212, G, "F"); box(213, 213, 16, G, "F"); box(214, 215, 15, G, "F"); pit(221, 224); row(222, 223, 15, "="); row(222, 223, 14, "o");
  put(227, G, "w"); put(228, G, "c"); put(232, G, "C"); row(233, 235, G, "o"); put(238, G, "T"); put(244, G, "D");
  return g.map((r) => r.join(""));
}
// The office changes as you go. Each zone has its own wall colours and background furniture, and its name appears as
// you walk in. "up" is the first floor above the meeting room. tones = light, mid and dark for the faded furniture.
// kinds are Barry's background furniture (stealth-art/src/flat-decor.png), drawn faded: 0 desk 1 partition 2 bookshelf
//        3 photocopier 4 whiteboard 5 canteen table 6 vending machine 7 kitchen counter 8 fridge 9 lockers 10 water cooler
//        11 plant 12 sofa 13 reception desk
const ZONES = [
  { x0: 0, x1: 52, name: "Open Plan", wall: "#f3e3c0", dado: "#e7d2a6", rail: "#c9ad7a", tones: ["#e6d4a8", "#dcc893", "#d2bc84"], kinds: [0, 1, 2, 3, 11, 0], win: true },
  { x0: 52, x1: 86, name: "The Back Corridor", wall: "#e6e2d6", dado: "#d3cdbd", rail: "#b3ac98", tones: ["#d9d4c5", "#cbc5b3", "#bdb6a2"], kinds: [9, 10, 9, 11], win: false },
  { x0: 86, x1: 152, name: "The All-Hands Meeting", wall: "#efe0d8", dado: "#e2cbbf", rail: "#c2a595", tones: ["#e3cfc4", "#d6bdb0", "#c9ac9d"], kinds: [4, 11, 2, 4], win: false },
  { x0: 152, x1: 192, name: "The Canteen", wall: "#fbe9cf", dado: "#f3d2a4", rail: "#d6a868", tones: ["#f1d8ae", "#e8c88f", "#ddb873"], kinds: [5, 6, 7, 8, 5, 11], win: true },
  { x0: 192, x1: 250, name: "Reception", wall: "#e2efe6", dado: "#c8dfd0", rail: "#9fc2ac", tones: ["#d3e5d9", "#c0d8c8", "#acc9b6"], kinds: [12, 11, 13, 10, 12], win: true },
];
const UPSTAIRS = { x0: 86, x1: 152, name: "Management", wall: "#e4eaf2", dado: "#cdd8e6", rail: "#a3b4cb", tones: ["#d5deea", "#c3cfe0", "#b0bfd4"], kinds: [0, 2, 4, 11, 1], win: true };
const LEVEL = { name: "The Office", fc: "#fad00c", tag: "Eight hours of small talk. He wants out.", out: "the office", theme: "office", lost: "His spirit has been crushed. By middle management.", intro: "This is Hoodini. He’s had a long day at work. A gossiping rabble stands between him and the exit. He cannot let them stop him. Not when his very freedom is at stake. And his sanity.", need: 40, map: keyed(office(), 100, [], { lowOnly: true }), zones: ZONES, upstairs: UPSTAIRS, signs: [{ x: 50.6, y: 14.2, t: "LOW CEILING" }, { x: 50.6, y: 14.9, t: "HOLD B: HOOD UP" }, { x: 76.6, y: 13.6, t: "UPSTAIRS IS QUIETER" }, { x: 89.5, y: 13.2, t: "ALL-HANDS MEETING" }],
  lines: { P: ["Have you got a sec?", "You’ll like this one.", "Are you coming to the thing?"], W: ["Ooh, just the person!", "Walk with me.", "Quick question."], T: ["How ARE you?", "Any plans for the weekend?", "Did you get my email?"], C: ["Come here, you!", "There you are!", "Don’t you run off!"], pit: ["You fell into a team-building exercise."] } };
// Level 2, the high street: outdoors, one storey plus rooftops. Same letters as the office, plus:
// G a dog on a lead (low: hop it)  u umbrella (hold jump in the air to float)   In the street, F is a crate, ^ a shop
// awning (bounces), K a phone box (checkpoint) and D the park gate. The bus and the cycle lanes are listed, not drawn in.
function highStreet() {
  // Rebuilt 28 Nov (Barry): flat pavement the whole way with the road along the bottom, no pits, no floating shelves, no concrete
  // blocks. The shop fronts stand on a grid, one every 6 squares, and every canopy (~, 4 squares up) is a bouncy platform: hop from
  // one to the next. A bin, a bench or a post box gets you up. Where there is no shop there is no canopy, so the long gaps want a big
  // bounce (hold A) or the umbrella. A bus takes you past the closing-down-sale crowd; scaffolding makes the low roof by the busker.
  const W = 232, H = 20, G = 17, C = 14, g = Array.from({ length: H }, () => Array(W).fill("."));
  const put = (x, y, c) => { g[y][x] = c; }, row = (x0, x1, y, c) => { for (let x = x0; x <= x1; x++) put(x, y, c); }, box = (x0, x1, y0, y1, c) => { for (let y = y0; y <= y1; y++) row(x0, x1, y, c); };
  box(0, W - 1, 18, 19, "#"); box(0, 0, 0, 19, "#"); box(W - 1, W - 1, 0, 19, "#");
  const shops = [], shop = (i) => { shops.push(i); row(6 * i + 1, 6 * i + 5, C, "~"); };
  put(2, G, "S");
  // 1. The bus stop: a charity collector pacing, a bin up to the canopies, a neighbour with a dog, a phone box, the queue,
  //    then the closing-down-sale crowd that only the bus (or a shower of rain) gets you past
  [0, 1, 2, 3, 4, 5].forEach(shop);
  put(8, G, "w"); put(11, G, "W"); put(15, G, "w"); put(18, G, "F"); put(23, G, "P"); put(24, G, "G"); put(28, G, "K");
  row(31, 33, G, "P"); row(39, 48, G, "P");
  // 2. The market: a bench up to the canopies and the umbrella (straight after the bus: Barry, 28 Nov), a busker, an old school friend, headphones, a hen party too tightly packed to hop
  [9, 10, 11, 12, 14, 15, 16].forEach(shop);
  put(55, G, "K"); row(57, 58, G, "="); put(57, 11, "u"); put(61, G, "T"); put(67, G, "w"); put(73, G, "C"); put(82, G, "H"); put(84, G, "F"); row(88, 95, G, "P"); put(99, G, "K");
  // 3. The scaffolding: too low to jump under, with a busker playing along it (Hood Up), or climb over the top. Then walkers and a post box.
  row(104, 112, 15, "#"); put(108, 13, "N"); put(116, G, "T"); [19, 20, 22].forEach(shop);
  put(119, G, "w"); put(123, G, "W"); put(127, G, "w"); put(130, G, "F"); put(130, G - 1, "F"); put(138, G, "m");
  // 4. The canopies: an umbrella, and gaps where a shop is missing. People underneath, and a bin back up after each gap.
  [24, 26, 28, 29, 31].forEach(shop);
  put(141, G, "K"); put(143, G, "F"); put(152, G, "P"); put(153, G, "P"); put(155, G, "F"); put(171, 10, "N"); put(162, G, "K"); put(164, G, "T"); put(167, G, "F");
  put(170, G, "w"); put(174, G, "W"); put(178, G, "w"); row(181, 183, G, "P"); put(185, G, "F");
  // 5. The park gate: a dog walker, a bench, a busker, the gate
  put(203, G, "P"); put(204, G, "G"); row(210, 211, G, "="); put(211, 14, "N"); put(219, G, "T"); put(226, G, "D");
  // Keys where he actually goes: one over each canopy, two in each hop between neighbouring canopies, a line across each long gap, and the rest along the pavement
  const key = (x, y) => { if (g[y][x] === ".") g[y][x] = "e"; };
  shops.forEach((i) => { key(6 * i + 3, 11); key(6 * i + 3, 8); if (shops.includes(i + 1)) { } else if (shops.some((k) => k > i && k <= i + 2)) [7, 9, 11].forEach((d) => key(6 * i + d, 8)); });
  const busy = "PWTCGKDSFHNum=", free = []; for (let x = 4; x < 224; x++) if (g[G][x] === "." && ![-1, 0, 1].some((d) => busy.includes(g[G][x + d])) && g[15][x] !== "#") free.push(x);
  const have = g.reduce((n, r) => n + r.filter((c) => c === "e").length, 0), need = 100 - have, slots = [];
  let f0 = 0; for (let k = 1; k <= free.length; k++) if (k === free.length || free[k] !== free[k - 1] + 1) { const st = free.slice(f0, k); f0 = k; const m = Math.floor((st.length + 2) / 5), off = Math.floor((st.length - (m * 5 - 2)) / 2); for (let r = 0; r < m; r++) slots.push([0, 1, 2].map((d) => st[off + r * 5 + d])); }
  const want = Math.min(slots.length, Math.floor(need / 3)); let made = 0; for (let k = 0; k < want; k++) slots[Math.floor((k + .5) * slots.length / want)].forEach((x) => { if (g[G][x] === ".") { key(x, G); made++; } });   // runs of three along the pavement
  const rest = free.filter((x) => g[G][x] === "." && g[G][x - 1] !== "e" && g[G][x + 1] !== "e"); for (let k = 0; made < need && k < rest.length; k++) { const x = rest[Math.floor((k + .5) * rest.length / Math.max(1, need - want * 3))] ; if (x != null && g[G][x] === ".") { key(x, G); made++; } }
  return { map: g.map((r) => r.join("")), shops };
}
const HS = highStreet();
const STREET_ZONES = [
  { x0: 0, x1: 46, name: "The Bus Stop", wall: "#bfe6f7", dado: "#e9c9a8", rail: "#b98f66", tones: ["#f3ddc4", "#d9b089", "#b98f66"], kinds: [], win: false },
  { x0: 46, x1: 100, name: "The Market", wall: "#bfe6f7", dado: "#f0d58a", rail: "#c9a03f", tones: ["#f8e8b4", "#e2c15f", "#c9a03f"], kinds: [], win: false },
  { x0: 100, x1: 139, name: "The Arcade", wall: "#bfe6f7", dado: "#d7c3e6", rail: "#9f84b8", tones: ["#e7daf1", "#c2a8d8", "#9f84b8"], kinds: [], win: false },
  { x0: 139, x1: 193, name: "The Canopies", wall: "#a9d8f2", dado: "#d9a08a", rail: "#a8674f", tones: ["#ecc4b3", "#cf8f77", "#a8674f"], kinds: [], win: false },
  { x0: 193, x1: 232, park: true, name: "The Park Gate", wall: "#bfe6f7", dado: "#b9dba6", rail: "#6fa55a", tones: ["#d6ebc8", "#9fcb87", "#6fa55a"], kinds: [], win: false },
];
// rain: showers that come and go. In the rain the dog walker, the hen party and the clipboard walker put umbrellas up: the ones
// standing still cannot see you at all, and the walker only catches you if he walks into you. The busker, the runner and the cyclist carry on as normal. The pavement is slippery (Barry, 24 Nov).
const STREET = { rain: true, builders: { x0: 104, x1: 113, y: 15, a: 105.4, b: 111.5, lines: ["CHEER UP, MATE!", "SMILE! IT MIGHT NEVER HAPPEN!", "OI OI! GIVE US A WAVE!", "LOVELY DAY FOR IT!"] }, name: "The High Street", fc: "#4a8fe7", tag: "Everyone has a clipboard.", out: "the high street", theme: "street", lost: "The high street has claimed another.", talkEvery: 1.8, chaseSpeed: 4.0, walkSpeed: 2.4, need: 40, map: HS.map, shops: HS.shops, zones: STREET_ZONES, upstairs: null,
  stops: [{ x: 35.5, to: 51.5 }], hall: { x0: 36.4, x1: 53.6, t: "CLOSING DOWN SALE" },
  intro: "Hoodini is out of the office. Home is at the far end of the high street. So is everyone he has ever met.",
  signs: [{ x: 20.5, y: 9.2, t: "CANOPIES BOUNCE: HOLD A TO GO HIGHER" }, { x: 57.5, y: 7.2, t: "HOLD A IN THE AIR TO FLOAT" }],
  lanes: [{ x0: 4, x1: 224, every: 24 }],
  lines: { P: ["Is it? It IS you!", "Fancy seeing you here.", "You haven’t changed a bit."], W: ["Have you got two minutes for the donkeys?", "Just a quick survey.", "Can I stop you there?"], T: ["Any requests?", "This next one’s my own.", "Sing along!"], C: ["It’s ME! From SCHOOL!", "We MUST catch up!", "Come here, stranger!"], G: ["He’s just being friendly!", "He likes you!"], bike: ["On your LEFT!", "Ding ding!"], queue: ["Is this the 42?", "It’s always late, this one.", "Ooh, are you going into town?", "Have you got change for a fiver?", "You’re not pushing in, are you?"], pit: ["You stepped into the road. The driver wanted a word."] } };

// Level 3, the house party: a three-storey house you zigzag up through. Along the hallway, up the stairs, back along
// the living room, up to the loft, along it and out of the loft window into the garden. 29 squares high.
// New here: L a light switch (dark rooms hide you, but you cannot see the floor),  f a plate of food (standing people
// ignore you while you carry it; anyone moving knocks it out of your hands).
// In the dark nobody sees you, the host included. A fall of more than 12 squares is the end
// of you unless you float down on the umbrella or land on the trampoline.
// The art is Barry's (stealth-art/src/party-*.png); the man with the guitar is the busker from the high street.
function houseParty() {
  // Rebuilt 28 Nov (Barry). Ground floor, left to right: the host on the door (he turns to answer the doorbell), the living room
  // (a conga, and furniture to cross it on), a real staircase up to the first floor with the crying corner sat on it, and the kitchen
  // (the arguing couple either side of the island, the huddle, the tissues at the far end). First floor, going left from the top of
  // the stairs: the queue for the bathroom, the singalong, the dark coat bedroom (a couple who must not be lit up), and the loft
  // stairs. The loft: the other introverts, then the host calls speeches and it is a dash to the window.
  // 28 Nov, second go: upstairs is a landing (the queue, and the loft stairs doubling back over the stairwell), then the spare room,
  // then the dark coat bedroom at the far end, where the umbrella is. So the bedrooms are a there-and-back trip, like the kitchen.
  // 4 Dec (Barry): "It's the scale. Everything's enormous." Rooms are now five squares high, not seven, with a one-square floor
  // between storeys; the staircase and ladder are six squares, not nine; the furniture sits closer together because he cannot
  // jump as far under a low ceiling.
  const W = 120, H = 20, G = 17, F1 = 11, F2 = 5, g = Array.from({ length: H }, () => Array(W).fill("."));
  const put = (x, y, c) => { g[y][x] = c; }, row = (x0, x1, y, c) => { for (let x = x0; x <= x1; x++) put(x, y, c); }, box = (x0, x1, y0, y1, c) => { for (let y = y0; y <= y1; y++) row(x0, x1, y, c); };
  box(0, W - 1, G + 1, G + 2, "#"); box(0, 0, 0, H - 1, "#"); box(W - 1, W - 1, 0, H - 1, "#");
  row(15, 93, 0, "#"); box(15, 15, 0, G - 2, "#"); box(93, 93, 0, G, "#"); put(93, F2 - 1, "."); put(93, F2, ".");
  row(16, 92, F1 + 1, "#"); row(54, 59, F1 + 1, "."); row(16, 92, F2 + 1, "#"); put(17, F2 + 1, "="); box(63, 63, F2 + 2, F1, "#");
  box(29, 29, F2 + 2, F1 - 2, "#"); box(41, 41, F2 + 2, F1 - 2, "#"); put(93, G - 1, "."); put(93, G, ".");
  put(2, G, "S");
  put(26, G, "w"); put(37, G, "A"); put(50, G, "w"); row(28, 29, G - 1, "="); row(32, 35, G - 1, "="); row(38, 40, G - 1, "="); row(43, 44, G - 1, "=");
  put(55, G, "K"); put(57, 14, "Y"); put(58, 15, "Y");
  put(66, G, "f"); put(78, G, "P"); put(82, G, "P"); put(83, G, "P"); put(85, G - 2, "N"); put(88, G, "t");
  put(49, F1, "P"); put(48, F1, "P"); put(44, F1, "P"); put(43, F1, "P"); put(39, F1, "K"); put(36, F1 - 3, "N"); put(36, F1, "P"); put(32, F1, "T");
  put(26, F1, "L"); put(17, F1 - 2, "u");
  put(42, F2, "F"); put(54, F2, "F"); put(55, F2, "F"); put(55, F2 - 1, "F"); put(66, F2, "F"); put(78, F2, "F"); put(79, F2, "F"); put(79, F2 - 1, "F"); put(85, F2, "F"); put(84, F2 - 3, "N");
  put(105, G, "P"); put(106, G, "P"); put(114, G, "D");
  // Keys laid out the way coins are in the old platformers (Barry, 3 Dec): short straight runs along the floor, an arc over each
  // thing you jump, a row on top of each thing you stand on, a line up the stairs and the ladder, and the zig-zag on the float down.
  // Never on the floor behind furniture or people, where they cannot be seen.
  const key = (x, y) => { if (g[y][x] !== ".") throw new Error("key on " + g[y][x] + " at " + x + "," + y); g[y][x] = "e"; };
  const run = (x0, x1, y) => { for (let x = x0; x <= x1; x++) key(x, y); }, arc = (x0, x1, y) => { for (let x = x0; x <= x1; x++) key(x, x === x0 || x === x1 ? y : y - 1); };
  run(6, 8, G); run(11, 12, G); run(18, 21, G);
  run(28, 29, G - 3); run(30, 31, G - 4); run(32, 35, G - 3); run(36, 37, G - 4); run(38, 40, G - 3); run(41, 42, G - 4); run(43, 44, G - 3);
  [[62, 17], [61, 17], [59, 16], [56, 13], [55, 12]].forEach((q) => key(q[0], q[1]));
  arc(70, 73, G - 2); run(75, 76, G); run(86, 87, G);
  run(45, 47, F1); run(50, 53, F1); key(42, F1);
  key(37, F1 - 2); key(35, F1 - 2);
  run(19, 24, F1);
  [10, 8, 7].forEach((y) => key(17, y));
  run(33, 35, F2); run(47, 49, F2); arc(54, 56, F2 - 3); run(60, 62, F2); run(71, 73, F2); arc(78, 80, F2 - 3); run(88, 91, F2);
  [[96, 8], [98, 9], [100, 10], [102, 11], [100, 12], [98, 13], [96, 14], [98, 15], [100, 16]].forEach((q) => key(q[0], q[1]));
  run(97, 99, G); arc(104, 107, G - 2); run(109, 112, G);
  const total = g.reduce((n, r) => n + r.filter((c) => c === "e").length, 0); if (total !== 100) throw new Error("house party has " + total + " keys");
  return g.map((r) => r.join(""));
}
const NIGHT = { wall: "#2b3555", dado: "#232b47", rail: "#1b2238", kinds: [], out: true };
const PARTY_ZONES = [
  { ...NIGHT, x0: 0, x1: 15, y0: 0, y1: 18, name: "The Front Door" },
  { x0: 15, x1: 25, y0: 13, y1: 18, name: "The Hall", wall: "#f1dcc3", dado: "#dcb48c", rail: "#b98a5a", kinds: [] },
  { x0: 25, x1: 52, y0: 13, y1: 18, name: "The Living Room", wall: "#fbe1cf", dado: "#f0b99a", rail: "#cf8a66", kinds: [] },
  { x0: 52, x1: 63, y0: 7, y1: 18, name: "The Stairs", wall: "#f1dcc3", dado: "#dcb48c", rail: "#b98a5a", kinds: [] },
  { x0: 63, x1: 94, y0: 13, y1: 18, name: "The Kitchen", wall: "#e3eedf", dado: "#bcd5b4", rail: "#8fb184", kinds: [5, 6, 8, 7, 5] },
  { x0: 63, x1: 94, y0: 7, y1: 12, name: "The Box Room", wall: "#f1dcc3", dado: "#dcb48c", rail: "#b98a5a", kinds: [] },
  { x0: 41, x1: 54, y0: 7, y1: 12, name: "The Landing", wall: "#f1dcc3", dado: "#dcb48c", rail: "#b98a5a", kinds: [] },
  { x0: 29, x1: 41, y0: 7, y1: 12, name: "The Spare Room", wall: "#fbe1cf", dado: "#f0b99a", rail: "#cf8a66", kinds: [] },
  { x0: 15, x1: 29, y0: 7, y1: 12, name: "The Coat Bedroom", wall: "#e6dcef", dado: "#c9b6dc", rail: "#9f84b8", kinds: [], dark: true },
  { x0: 15, x1: 94, y0: 0, y1: 6, name: "The Loft", wall: "#d9cdb8", dado: "#bfae90", rail: "#96855f", kinds: [9, 10, 11, 9] },
  { ...NIGHT, x0: 94, x1: 120, y0: 0, y1: 18, name: "The Garden", kinds: [12, 14, 13] },
];
const PARTY = { name: "The House Party", fc: "#e0457b", tag: "He was told it would be a quiet one.", out: "the house party", theme: "party", toll: { item: "BOX OF TISSUES", got: "Somebody on the stairs needs these.", name: "THE CRYING CORNER", block: "They will not let you past without a box of tissues. Try the kitchen.", done: "TISSUES DELIVERED", doneB: "They are hugging it out. On you go." }, lost: "The party has broken him.", talkEvery: 1.6, chaseSpeed: 3.4, chaseWind: 1, chaseRun: 3.2, chaseRest: 3.2, chaseCall: "THERE he is!", reach: true, walkSpeed: 2.6, fallMax: 8, need: 40, map: houseParty(), zones: PARTY_ZONES, upstairs: null,
  stairs: [{ x0: 60, y0: 18, x1: 54, y1: 12 }], ladder: { x: 17.5, y0: 12, y1: 6 }, doors: [29, 41], loo: { x: 51.5, y: 12 }, sing: [{ x: 30.9, fr: 0, flip: true }, { x: 33.9, fr: 3 }, { x: 34.9, fr: 2 }, { x: 37.7, fr: 1 }], decor: [{ k: 3, x: 29.9, y: 12 }, { k: 4, x: 33.4, y: 12 }],
  host: { x: 20.5, y: 18 }, argue: { x0: 68.5, x1: 74.5, a: 69.7, b: 73.3, y: 18 }, couple: { x: 27.9, y: 12, x0: 16, x1: 29.2, zone: "The Coat Bedroom" }, loft: { hi: 19.5, go: 33, hatch: 17.5, win: 92.5, speed: 6.8, y: 6, sit: [21.5, 25.5, 29.5] },
  furn: [{ k: "armchair", x0: 28, x1: 29, y: 16 }, { k: "sofa", x0: 32, x1: 35, y: 16 }, { k: "sideboard", x0: 38, x1: 40, y: 16 }, { k: "bookcase", x0: 43, x1: 44, y: 16 }, { k: "island", x0: 71, x1: 72, y: 17 }],
  intro: "Hoodini cut through the park and found himself at a party he had said he was definitely coming to. He must show face. The only way home is through the house.",
  signs: [{ x: 48.5, y: 13.9, t: "THE FLOOR IS CONGA" }],
  lines: { P: ["There you are!", "Have you met everyone?", "We were JUST talking about you."], W: ["Come and dance!", "Get in the circle!", "One more song!"], T: ["Tell him!", "Tell HER!", "You’re on my side, aren’t you?"], C: ["You MADE it!", "You’re not LEAVING?", "Stay for the speeches!", "There’s cake at midnight!"], shield: ["Sorry, just taking this through."], A: ["CONGA!", "Get on the end!", "Da da da da da, HEY!"], reach: ["Have a drink!", "Try this, it’s lethal.", "Hold this a sec."], bite: ["Ooh, is that a sausage roll?", "Don’t mind if I do.", "Are those the mini quiches?"], Y: ["He said he needed SPACE.", "You’re a good listener, aren’t you?", "Sit down. It’s a long story.", "You’re so much better than him. I KNOW."], Yok: ["Thank you. You’re SO lovely."], sulk: ["Hmph.", "FINE.", "Whatever."], couple: ["Oh! Hi! We were just…", "Do you MIND?", "Turn it OFF!"], speech: ["THERE you all are! SPEECHES!", "Speech! Speech!", "Everybody downstairs!"], pit: ["You fell into a conversation about house prices."] } };

// Level 5, the supermarket (Barry, 25 Nov, second go). Five aisles on ONE floor, drawn front to back: you see your own aisle and
// the one behind it. Change aisle with the stick (up = further back, down = towards the front) at the open end of the shelving or at
// a gap in it (links, below). The open ends alternate, so you zig-zag; one thing off the shopping list (g) is in each aisle, and the
// self-service checkout will not serve you without all five. The back aisle runs straight on to the tills and the self-service checkout.
// R shoppers who nip round the ends too.  The lanes are rows of the map 7 apart (laneY is where feet stand).
function supermarket() {
  const W = 78, H = 41, g = Array.from({ length: H }, () => Array(W).fill("."));
  const put = (x, y, c) => { g[y][x] = c; }, row = (x0, x1, y, c) => { for (let x = x0; x <= x1; x++) put(x, y, c); }, box = (x0, x1, y0, y1, c) => { for (let y = y0; y <= y1; y++) row(x0, x1, y, c); };
  box(0, W - 1, 39, 40, "#"); box(0, 0, 0, 40, "#"); box(W - 1, W - 1, 0, 40, "#"); [32, 25, 18, 11].forEach((y) => row(1, W - 2, y, "#"));
  const A = 38, B = 31, C = 24, D = 17, E = 10;   // the row people stand in, in aisles 1 (front) to 5 (back)
  box(55, 55, 12, 38, "#");   // aisles 1 to 4 are roped off at the right; aisle 5 runs straight on to the checkouts in the back corner (Barry, 28 Nov: no drop down to the tills)
  // Aisle 1, bread: in at the left, out at the right. Someone you know, a slow trolley.
  put(3, A, "S"); put(14, A, "P"); put(20, A, "R"); put(34, A, "R"); put(41, A, "P"); put(46, A, "g");
  // Aisle 2, tins: in at the right, out at the left. Two trolleys and an old school friend.
  put(52, B, "K"); put(44, B, "R"); put(33, B, "w"); put(26, B, "C"); put(18, B, "w"); put(12, B, "R"); put(9, B, "g"); put(39, B, "P"); put(15, B, "P");
  // Aisle 3, eggs: in at the left, out at the right. Free samples, headphones, the reduced-section scrum, the eggs beyond it.
  put(4, C, "K"); put(11, C, "P"); put(16, C, "R"); put(22, C, "R"); put(27, C, "H"); put(42, C, "R"); row(31, 35, C, "P"); put(46, C, "g");
  // Aisle 4, coffee: in at the right, out at the left. Trolleys and another old friend.
  put(52, D, "K"); put(44, D, "R"); put(40, D, "w"); put(28, D, "C"); put(20, D, "w"); put(14, D, "R"); put(9, D, "g"); put(35, D, "P"); put(47, D, "P");
  // Aisle 5, milk, at the back as always: in at the left, the milk near the far end, and straight on to the checkouts.
  put(4, E, "K"); put(12, E, "P"); put(18, E, "R"); put(24, E, "R"); put(31, E, "P"); put(38, E, "R"); put(44, E, "P"); put(48, E, "g");
  put(30, B - 2, "N"); put(42, D - 2, "N"); put(20, E - 2, "N");   // the three Do Not Disturb signs, at jump height
  // Straight on from the milk: headphones, two chatty tills, then the self-service checkout
  put(58, E, "H"); put(62, E, "T"); put(66, E, "T"); put(74, E, "D");   // nothing to the right of his machine: that is his way to the door
  return g.map((r) => r.join(""));
}
const SZ = { wall: "#eef2f5", dado: "#eef2f5", rail: "#eef2f5", tones: ["#e3e9ee", "#d3dde4", "#c2cfd8"], kinds: [], win: false };
const SHOP_ZONES = [
  { ...SZ, x0: 0, x1: 78, y0: 33, y1: 39, name: "Aisle 1: Bread" }, { ...SZ, x0: 0, x1: 56, y0: 26, y1: 31, name: "Aisle 2: Tins" }, { ...SZ, x0: 0, x1: 56, y0: 19, y1: 24, name: "Aisle 3: The Reduced Section" },
  { ...SZ, x0: 0, x1: 56, y0: 12, y1: 17, name: "Aisle 4: Coffee" }, { ...SZ, x0: 0, x1: 56, y0: 0, y1: 10, name: "Aisle 5: Milk. Obviously." }, { ...SZ, x0: 56, x1: 78, y0: 0, y1: 10, name: "The Checkouts" },
];
// The gaps and open ends sit on whole shelf units (3.3 wide, from x = 1), so no unit is ever cut in half (Barry, 28 Nov: "half a refrigerator")
const SHOP_LINKS = [{ a: 0, b: 1, x0: 50.5, x1: 54.9 }, { a: 1, b: 2, x0: 1, x1: 7.6 }, { a: 2, b: 3, x0: 50.5, x1: 54.9 }, { a: 3, b: 4, x0: 1, x1: 7.6 },
  { a: 0, b: 1, x0: 24.1, x1: 27.4, gap: true }, { a: 1, b: 2, x0: 37.3, x1: 40.6, gap: true }, { a: 2, b: 3, x0: 14.2, x1: 17.5, gap: true }, { a: 3, b: 4, x0: 34, x1: 37.3, gap: true }];
const SHOP = { name: "The Supermarket", fc: "#f08a24", tag: "He only came in for milk.", out: "the supermarket", theme: "shop", view: 13.6, laneY: [39, 32, 25, 18, 11], links: SHOP_LINKS, shelf: [1, 53.8], walk: [3.5, 52.5], list: ["BREAD", "BEANS", "EGGS", "COFFEE", "MILK"],
  aisleSigns: [["BREAD", "CAKES", "JAM"], ["TINS", "BEANS", "PASTA SAUCE"], ["EGGS", "BISCUITS", "REDUCED"], ["COFFEE", "TEA", "CEREAL"], ["MILK", "CHEESE", "YOGHURT"]],
  seeds: [[3, 31], [3, 24], [3, 17], [3, 10], [59, 10]],
  lost: "Unexpected item in the bagging area.", talkEvery: 2.6, chaseSpeed: 3.4, chaseWind: 1, chaseRest: 3, walkSpeed: 2.2, reach: true, need: 40, zones: SHOP_ZONES, upstairs: null,
  intro: "Hoodini only needs five things: bread, beans, eggs, coffee and milk. One in each aisle, and the milk is at the back. Push the stick UP to go round into the next aisle, and look down it first.",
  signs: [{ x: 52, y: 34.3, t: "STICK UP: NEXT AISLE" }, { x: 25.75, y: 34.3, t: "GAP" }, { x: 38.95, y: 27.3, t: "GAP" }, { x: 33, y: 20.3, t: "REDUCED TO CLEAR" }, { x: 15.85, y: 20.3, t: "GAP" }, { x: 35.65, y: 13.3, t: "GAP" }, { x: 64.5, y: 6.4, t: "CHECKOUTS" }, { x: 74.5, y: 6.4, t: "SELF-SERVICE" }],
  boss: { x: 74.5, caught: ["Having trouble, love?", "Ooh, big night in?", "Is this ALL yours?", "You want to press the green one.", "Do you know there’s an offer on those?", "Let me just scan my card. So! Any plans?"], miss: ["Oh, it’s sorted itself.", "Honestly, these machines.", "I’ll just clear that, then."], left: "Sir? You’ve left your shopping!" },
  props: [{ n: "selfcheck", x: 70.3, y: 11.03 }, { n: "selfcheck", x: 72.4, y: 11.03 }],
  chat: { P: ["They’ve moved the eggs AGAIN.", "I only came in for milk.", "Is that ALL you’re getting?", "Get the own-brand. Same factory.", "Meal deal? Living the dream.", "Don’t get the hummus. Trust me.", "I knew your mother. Always knew what’s what.", "Are you a big-shop or a little-shop person?", "Ooh, somebody’s having a quiet night in.", "That’s a LOT of cheese for one.", "They’ve got the yellow stickers out!", "Fancy seeing you in the bread aisle."],
    R: ["Beep beep, coming through.", "This trolley has a mind of its own.", "Have you SEEN the price of butter?", "Mind your ankles.", "I’ve been round three times for the stock cubes.", "Ooh, I’ll just nip round the end."], T: ["Next, please!", "Going anywhere nice on your holidays?", "It’s not scanning. It never scans."], C: ["I’d know that hoodie anywhere.", "He was SO quiet at school."] },
  tannoy: ["Cleaner to aisle six. There is no aisle six.", "Would the owner of a navy hoodie please come to customer services.", "Shoppers are reminded that eye contact is optional.", "The reduced section is now open. Form an orderly scrum.", "Could the gentleman hiding behind the tins please stop."],
  lines: { P: ["Is that you? In HERE?", "Ooh, what are you having for tea?", "I never see you in here!"], R: ["Excuse me, do you work here?", "Can you reach the top shelf for me?", "Where do they keep the eggs?"], T: ["Do you need a bag?", "Have you got a loyalty card?", "Busy today, isn’t it?", "Doing anything nice later?"], C: ["It IS you! From SCHOOL!", "Hang on, I’ll walk round with you!", "Wait there, I’ll get my trolley!"], reach: ["Try the cheese!", "Free sample?", "It’s a new yoghurt!"], pit: ["You slipped."] } };
SHOP.map = keyed(supermarket(), 100, SHOP.seeds);

// Level 4, the family picnic in the park (Barry, 22 Nov). No runners. The heart of it: a child has lost their
// balloons above a bouncy castle. Bounce (hold A and each bounce goes higher), grab them, float down and hand them back.
// Three times, each harder. Between them, playground equipment: a slide, swings, a roundabout and a seesaw.
// V the uncle with the video camera (a beam that pans left and right)
// M the megaphone on the bandstand: it sweeps round like a searchlight; if it lands on you your name is called and the people nearby come over (Barry, 23 Nov)
// Z the aunt who wants a kiss (slow, but she keeps coming)
// B bouncy castle  a balloons  Q a child who has lost them (nobody gets past until they are returned)
// Balloons make you fall slowly, and holding A lets them lift you for a couple of seconds. High places are the quiet ones.
// The art is stand-in, borrowed from earlier levels or drawn in code.
function park() {
  const W = 232, H = 30, G = 27, g = Array.from({ length: H }, () => Array(W).fill("."));
  const put = (x, y, c) => { g[y][x] = c; }, row = (x0, x1, y, c) => { for (let x = x0; x <= x1; x++) put(x, y, c); }, box = (x0, x1, y0, y1, c) => { for (let y = y0; y <= y1; y++) row(x0, x1, y, c); };
  const pit = (x0, x1) => box(x0, x1, 28, 29, ".");
  box(0, W - 1, 28, 29, "#"); box(0, 0, 0, 29, "#"); box(W - 1, W - 1, 0, 29, "#");
  put(2, G, "S");
  // 1. The picnic: the uncle with the joke, Gran wanting her tea (trampoline up to the flask), a baby for the picnic rug
  row(5, 7, G, "o"); put(13, G, "T"); put(19, G, "K"); put(22, G, "^"); row(23, 25, 22, "="); put(24, 21, "t"); put(28, G, "Y"); put(31, G, "b"); row(33, 36, G, "P"); put(39, G, "V");
  // 2. The playground: up the ladder and down the slide, swings over the sandpit, a roundabout that flings you over a crowd
  row(41, 42, 26, "="); row(41, 44, 24, "="); row(42, 43, 23, "o"); put(47, G, "P"); put(49, G, "P");
  pit(58, 70); row(62, 66, 22, "o"); row(74, 76, G, "="); row(79, 84, G, "P");
  // 3. The bouncy castle: balloons straight above it. Then a seesaw up to the treehouse.
  put(72, G, "Z"); put(91, G, "K"); row(97, 101, G, "B"); put(99, 18, "a"); row(103, 105, 21, "o"); put(111, G, "Q");
  row(119, 123, 19, "="); put(121, 18, "N"); row(119, 120, 18, "o");
  // 4. The pond: balloons that drift, and water to float across, with an island halfway
  put(126, G, "K"); row(128, 132, G, "B"); put(130, 17, "a"); pit(136, 144); row(145, 147, 23, "o"); put(146, 19, "N"); pit(148, 156); put(160, G, "Q");
  // 5. The bandstand: balloons high above the band, who are far too tall to climb past
  put(164, G, "K"); row(166, 170, G, "B"); put(168, 16, "a"); box(174, 186, 24, G, "#"); put(177, 23, "P"); put(180, 23, "M"); put(183, 23, "P"); put(189, G, "P"); put(181, 16, "N"); row(189, 191, 22, "o"); put(195, G, "Q");
  // 6. The park gate: one last swing over the flower bed, the uncle again, the gate
  put(200, G, "K"); pit(204, 211); put(217, G, "Z"); row(214, 216, G, "o"); put(219, G, "T"); put(226, G, "D");
  return g.map((r) => r.join(""));
}
const FAMILY_ZONES = [
  { x0: 0, x1: 38, name: "The Picnic", kinds: [0, 5, 8, 1] }, { x0: 38, x1: 90, name: "The Playground", kinds: [5, 1, 3, 7] }, { x0: 90, x1: 125, name: "The Bouncy Castle", kinds: [2, 5, 9, 6] },
  { x0: 125, x1: 163, name: "The Pond", kinds: [4, 5, 1, 4] }, { x0: 163, x1: 199, name: "The Bandstand", kinds: [7, 6, 1, 5] }, { x0: 199, x1: 232, name: "The Park Gate", kinds: [5, 7, 3, 6] },
];
const FAMILY = { name: "The Family Picnic", fc: "#6fbf5a", tag: "Somebody has brought a guitar.", out: "the family picnic", theme: "family", lost: "The family has absorbed him.", talkEvery: 2, walkSpeed: 2.2, need: 40, map: keyed(park(), 100, [], { avoid: [[172, 188], [40, 52], [73, 78], [96, 102], [127, 133], [165, 171]], pre: [[74, 26], [75, 26], [76, 26], [173, 16], [175, 16], [177, 17], [179, 18], [181, 19], [183, 20], [185, 21], [187, 22],
    [41, 23], [42, 23], [43, 23], [44, 23], [45, 23], [46, 24], [47, 24], [48, 25], [50, 26],
    [189, 23], [99, 25], [99, 24], [99, 23], [99, 22], [99, 21], [130, 25], [130, 24], [130, 23], [130, 22], [130, 21], [168, 25], [168, 24], [168, 23], [168, 22], [168, 21]] }),   // the bandstand: a line of keys down the balloon flight, none beside the band (Barry, 3 Dec)
  zones: FAMILY_ZONES, upstairs: null,
  intro: "Hoodini cut back through the park and straight into a family picnic he had forgotten about. A child has lost her balloons. Everyone is looking at him.",
  signs: [{ x: 24.5, y: 19.6, t: "TEA" }, { x: 42.5, y: 21.6, t: "SLIDE" }, { x: 75.5, y: 24.4, t: "ROUNDABOUT" }, { x: 99.5, y: 24.2, t: "HOLD A TO BOUNCE HIGHER" }, { x: 116.5, y: 24.6, t: "SEESAW" }, { x: 135, y: 21.4, t: "HOLD A: THE BALLOONS LIFT YOU" }, { x: 180, y: 14.2, t: "THE BANDSTAND" }],
  pram: { x: 37.6 }, sway: [0, 2.5, 2], tree: { x: 121.5, y: 19 }, stone: [174, 186, 24, 27], band: { x: 180.5, y: 24 }, ghost: [[41, 44, 24, 26, 1], [74, 76, 27, 27, 0], [119, 123, 19, 19, 0]], slides: [{ x0: 44.6, y0: 24, x1: 51, y1: 28 }], spins: [{ x: 75.5, y: 27 }], seesaws: [{ x: 116.5 }],
  movers: [{ sw: true, x: 61, y: 26.3, amp: 2.4, per: 3.6, ph: 0 }, { sw: true, x: 67, y: 26.3, amp: 2.4, per: 3.6, ph: 1.8 }, { sw: true, x: 207.5, y: 26.3, amp: 2.7, per: 3.6, ph: 0 }],
  toll: { item: "FLASK OF TEA", got: "Gran has been asking for one of these.", name: "GRAN", block: "She has hooked you with her stick. She wants a cup of tea first.", done: "TEA DELIVERED", doneB: "Gran is settled. On you go." },
  lines: { P: ["Still single, are you?", "When are you getting a proper job?", "You’ve lost weight. Or put it on.", "Are you still doing the computers?"], T: ["I’ve got a joke for you!", "Why did the chicken…", "Wait, you’ll like this one."],
    V: ["Say something for the video!", "Give us a wave! Go on!", "This is going on the family group."], M: ["HOODINI! COME AND SAY A FEW WORDS!", "IS THAT HOODINI? GIVE US A WAVE!", "EVERYONE! HOODINI’S HERE!"], Z: ["Come here, give us a kiss!", "Don’t be shy, come to your auntie!", "Ooh, haven’t you grown!"],
    Q: ["My balloons!", "They went UP!", "Get them! GET THEM!"], Qok: ["Isn’t he good with children?", "Are you thinking of having any yourself?", "You’re a natural!"],
    Y: ["Not so fast, young man.", "I’m parched, you know.", "Nobody has brought me a tea ALL DAY."], Yok: ["Oh, you ARE a good boy."], pit: ["You fell in. Everyone saw."] } };

// The end-of-level rating: [score out of 100 it starts at, grade, verdict]. Score = keys (60) + battery left (40). Drafts for Barry.
const GRADES = [[90, "A+", "Ghost. Nobody can confirm he was ever there."], [75, "A", "A clean exit. One witness, unreliable."], [55, "B", "Mildly traumatised. Recoverable with a quiet weekend."], [35, "C", "Socially sunburnt. Needs a lie down."], [0, "D", "Technically escaped. Spiritually still in there."]];
// The verdict on the whole day, by stars out of 35 (draft wording for Barry).
const DAYS = [[35, "Home by nine. Spoke to nobody. A personal best."], [30, "A quiet triumph. He will be telling nobody about it."], [24, "Home, and only slightly peopled."], [17, "He got there. He will need the weekend."], [0, "Home in body. The rest of him is still at the party."]];
const FAILS = ["You have agreed to attend a barbecue.", "You are now on the social committee.", "You said “we must do this again”. You must now do this again.", "You have been added to a group chat."];

const CSS = `
body.stealth main{max-width:none;padding:0;margin:0}body.stealth footer{margin-top:0}
/* The game takes the whole screen: the site's header and footer are folded into the menu button (Barry, 24 Nov). */
header,footer{display:none!important}html,body{overflow:hidden;overscroll-behavior:none}
.pg{position:fixed;inset:0;z-index:6;overflow:hidden;background:#20222b;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;touch-action:none}
.pg [hidden]{display:none!important}
.pg canvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none}
.pg .card{position:absolute;inset:0;z-index:6;display:flex;align-items:center;justify-content:center;padding:14px;background:rgba(22,20,18,.72);overflow:auto}
.pg .card>div{width:min(100%,600px);margin:auto;color:#f6efe0;box-shadow:0 14px 40px rgba(0,0,0,.6);--pad:14px}
.pg .card #pgend h2{font-size:22px;margin:1px 0 4px}.pg .card #pgend p{margin-bottom:6px}.pg .card #pgend .go{gap:9px;margin:8px 0 0}.pg .card #pgend .btn{padding:10px 14px;font-size:14px}.pg .card #pgend .lv{gap:8px}.pg .card #pgend .lv button{flex-basis:118px}
.pg .card .sheet{width:100%;border-collapse:collapse;margin:0 0 8px;font-size:13px}.pg .card .sheet th{text-align:left;font-weight:700;font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#b9ae9c;padding:4px 0;border-bottom:1px dashed #4a453c}.pg .card .sheet td{text-align:right;font-weight:800;color:#fad00c;padding:4px 0;border-bottom:1px dashed #4a453c;white-space:nowrap}
.pg .card .rate{display:flex;align-items:center;gap:12px;margin:0 0 4px;padding:6px 10px;border:2px solid #fad00c;border-radius:10px}.pg .card .rate b{flex:none;font:900 24px/1 Montserrat,sans-serif;color:#1c1611;background:#fad00c;border-radius:8px;padding:6px 9px;transform:rotate(-4deg)}.pg .card .rate span{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#b9ae9c;display:block}.pg .card .rate strong{display:block;font-size:14px;line-height:1.2;color:#f6efe0}
.pg .card .rate b small{font-size:13px;font-weight:800}.pg .card .day{list-style:none;margin:0 0 6px;padding:0;columns:2;column-gap:18px;font-size:13px}.pg .card .day li{display:flex;justify-content:space-between;gap:8px;padding:3px 0;border-bottom:1px dashed #4a453c;break-inside:avoid}.pg .card .day li span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.pg .card .day i{font-style:normal;color:#fad00c;letter-spacing:.08em;flex:none}.pg .card .lv button u{display:block;text-decoration:none;color:#fad00c;letter-spacing:.1em;font-size:11px;margin-top:2px}.pg .card .rate i{font-style:normal;color:#fad00c;letter-spacing:.1em;font-size:14px}
.pg .card .pre{margin:0;font-size:13px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#fad00c}
.pg .card h1,.pg .card h2{margin:2px 0 10px;font-size:26px;line-height:1.1;font-weight:800;text-wrap:balance}
.pg .card p{margin:0 0 10px;font-size:15px;line-height:1.45}.pg .card ul{margin:0 0 12px;padding-left:18px;font-size:14px;line-height:1.45}.pg .card li{margin-bottom:4px}
.pg .card .go{display:flex;flex-wrap:wrap;align-items:center;gap:14px;margin:12px 0 0}.pg .card .btn{background:#fad00c;color:#1c1611}.pg .card a{color:#f6efe0;font-size:14px}
.pg .card .sm{font-size:13px;color:#b9ae9c;margin:0}
.pg .card .btn.alt{background:transparent;color:#fad00c;border:2px solid #fad00c;font-size:14px;padding:9px 14px}
.pg .pm{position:absolute;left:10px;top:10px;z-index:5;width:46px;height:46px;display:flex;align-items:center;justify-content:center;gap:6px;border-radius:12px;border:2px solid #fad00c;background:rgba(27,27,42,.85);cursor:pointer;padding:0}.pg .pm i{display:block;width:6px;height:18px;border-radius:2px;background:#fad00c}.pg .pm.mnu{left:118px;top:10px;margin:0;z-index:8;flex-direction:column;gap:4px}.pg .pm.mnu i{width:20px;height:4px}
.pg .nv{position:absolute;inset:0;z-index:9;display:flex;align-items:center;justify-content:center;padding:10px;background:rgba(22,20,18,.86);overflow:auto}.pg .nv[hidden]{display:none}.pg .nv>div{width:min(100%,560px);margin:auto;--pad:12px;color:#f6efe0;text-align:center}.pg .nv img{display:block;width:min(70%,230px);height:auto;margin:0 auto 22px}
.pg .nv .big{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 10px}.pg .nv .big a{flex:1 1 auto;display:block;padding:11px 10px;white-space:nowrap;border:2px solid #fad00c;border-radius:10px;color:#fad00c;font:800 15px/1 Montserrat,sans-serif;letter-spacing:.08em;text-transform:uppercase;text-decoration:none}.pg .nv .sml{display:flex;flex-wrap:wrap;justify-content:center;gap:4px 14px;margin:0 0 10px}.pg .nv .sml a{color:#b9ae9c;font-size:13px}.pg .nv .btn{background:#fad00c;color:#1c1611}
.pg .pm.out{left:172px;z-index:8;color:#fad00c;font:800 24px/1 Montserrat,sans-serif;text-decoration:none;box-sizing:border-box}.pg.ttl .pm.out{left:64px}.pg .pm.snd{left:64px;color:#fad00c;font:800 24px/1 Montserrat,sans-serif}.pg .pm.snd.off{color:#6b6b78;text-decoration:line-through}
.pg .tp{position:absolute;inset:0;z-index:7;overflow:hidden;background:#fde8b3}.pg .tp[hidden]{display:none}
.pg .tp-art{position:absolute;inset:0;background:center bottom/100% auto no-repeat;animation:tpin .8s cubic-bezier(.2,1.4,.4,1) both,tpbreathe 7s .8s ease-in-out infinite alternate}
.pg .tp-logo{position:absolute;left:50%;top:1.2%;z-index:2;height:9.5%;transform:translateX(-50%);background:center/contain no-repeat}
.pg .tp-go{position:absolute;right:6%;top:22%;z-index:4;margin:0;display:flex;flex-direction:column;align-items:center;gap:8px}.pg .tp .btn{font-size:24px;padding:14px 54px;background:#1b1b2a;color:#fad00c;border:4px solid #fad00c;box-shadow:0 6px 0 rgba(27,27,42,.45);animation:tppulse 1.6s ease-in-out infinite}.pg .tp a{color:#1b1b2a;font-size:14px;font-weight:700;background:rgba(253,233,182,.85);padding:2px 8px;border-radius:8px}
.pg .tp-g{position:absolute;right:-5%;bottom:-8%;z-index:3;height:min(72%,560px);aspect-ratio:800/730;pointer-events:none;transform:translate(125%,10%);animation:tpgary 9s 1.4s infinite}
.pg .tp>.tp-g{display:none!important}.pg .tp-g b{position:absolute;inset:0;transform:scaleX(-1)}.pg .tp-g u{position:absolute;inset:0;transform-origin:50% 100%;animation:gyb .32s ease-in-out infinite alternate}.pg .tp-g i{position:absolute;background-repeat:no-repeat}
.pg .tp-g .gh,.pg .tp-g .gh2{z-index:2;transform-origin:47% 92%}.pg .tp-g .gh{animation:gyh .64s ease-in-out infinite alternate,gym2 1.28s steps(1) infinite}.pg .tp-g .gh2{opacity:0;animation:gyh .64s ease-in-out infinite alternate,gym 1.28s steps(1) infinite}
.pg .tp-g .gt{z-index:1}.pg .tp-g .gtf{z-index:3;clip-path:polygon(0.0% 0.0%,33.0% 0.0%,33.0% 10.8%,44.6% 15.7%,55.4% 16.5%,67.6% 14.9%,80.0% 11.4%,80.0% 0.0%,100.0% 0.0%,100.0% 100.0%,0.0% 100.0%)}.pg .tp-g .gp{z-index:0;transform-origin:13% 60%;animation:gyp .64s ease-in-out infinite alternate}.pg .tp-g .gf{z-index:4;transform-origin:34% 24%;animation:gyf .32s ease-in-out infinite alternate}
@keyframes gyb{to{transform:translateY(-1.6%)}}@keyframes gyh{from{transform:rotate(-3deg)}to{transform:rotate(5deg)}}@keyframes gym{0%{opacity:0}50%{opacity:1}}@keyframes gym2{0%{opacity:1}50%{opacity:0}}
@keyframes gyp{from{transform:rotate(-3deg)}to{transform:rotate(3deg)}}@keyframes gyf{from{transform:rotate(-2deg)}to{transform:rotate(3deg)}}
.pg .tp-g.gk{right:19%;bottom:-6%;height:min(42%,310px);z-index:4;visibility:hidden;animation:none;transform:translateY(112%)}.pg .tp-g.gk.on{visibility:visible;animation:gkin 2.3s cubic-bezier(.2,1.2,.4,1) both}
@keyframes gkin{0%{transform:translateY(112%)}11%,84%{transform:translateY(0)}100%{transform:translateY(112%)}}
@media (prefers-reduced-motion:reduce){.pg .tp-g.gk{transform:translateY(112%)!important}.pg .tp-g.gk.on{transform:none!important}}

.pg .tp.wait .tp-art,.pg .tp.wait .tp-g,.pg .tp.wait .btn{animation-play-state:paused}
@keyframes tpin{from{transform:scale(1.5) rotate(-5deg);opacity:0}}@keyframes tpbreathe{to{transform:scale(1.035) rotate(.5deg)}}@keyframes tppulse{50%{transform:scale(1.07)}}
@keyframes tpgary{0%,7%{transform:translate(125%,10%);animation-timing-function:cubic-bezier(.2,1.5,.4,1)}13%,45%{transform:translate(0,0);animation-timing-function:ease-in}50%,100%{transform:translate(125%,10%)}}
.pg .tp-art::before{content:"";position:absolute;left:0;right:0;bottom:calc(100vw / 2.3285 - 1.7vw);height:1.7vw;background:linear-gradient(#fde8b3,rgba(253,232,179,0))}
@media (min-aspect-ratio:21/10){.pg .tp-art{background-size:auto 100%;background-position:center bottom}.pg .tp-art::before{display:none}.pg .tp-logo{left:auto;right:1.5%;top:3%;height:17%;transform:none}.pg .tp-go{top:30%;right:3%}.pg .tp .btn{font-size:19px;padding:10px 34px}}
@media (max-aspect-ratio:13/10){.pg .tp-go{left:0;right:0;top:auto;bottom:14px}.pg .tp-art::before{display:none}.pg .tp-art{background-size:auto 62%;background-position:42% 60%}.pg .tp-logo{height:auto;width:70%}}
.pg.ttl .pm.mnu{left:10px}.pg .tp-turn{display:none}
@media (max-aspect-ratio:1/1){.pg .tp-art{background-size:contain;background-position:center 40%}.pg .tp-logo{top:66px;width:76%;height:auto}.pg .tp-go{left:0;right:0;top:auto;bottom:92px}.pg .tp-g{height:min(24%,210px);right:-10%;bottom:6%}
 .pg .tp-turn{display:block;position:absolute;left:0;right:0;top:calc(40% + 30vw);z-index:4;margin:0;text-align:center;font:800 15px/1.2 Montserrat,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#1b1b2a}}
@media (prefers-reduced-motion:reduce){.pg .tp-art,.pg .tp .btn{animation:none}.pg .tp-g,.pg .tp-g u,.pg .tp-g i{animation:none!important}.pg .tp-g{transform:none}}
.pg .card .how{margin:0 0 4px}.pg .card .how summary{cursor:pointer;font-size:14px;font-weight:700;color:#fad00c;padding:6px 0;list-style-position:inside}.pg .card .how[open] summary{margin-bottom:6px}
.pg .card .lv{display:flex;flex-wrap:nowrap;gap:10px;margin:0 -4px 12px;padding:4px 4px 8px;overflow-x:auto;-webkit-overflow-scrolling:touch;scroll-snap-type:x proximity}.lv:empty{display:none}.pg .card .lv button{--fc:#fad00c;position:relative;flex:0 0 132px;scroll-snap-align:start;display:flex;flex-direction:column;text-align:left;font:500 12px/1.3 Montserrat,sans-serif;padding:4px 4px 15px;border:0;border-radius:13px;background:var(--fc);color:#f6efe0;cursor:pointer}.lv button::after{content:'';position:absolute;right:6px;bottom:3.3px;height:8.4px;width:48px;border-radius:99px;pointer-events:none;background:radial-gradient(circle at 21% 50%,var(--fc) 0,var(--fc) 2px,transparent 2.7px),radial-gradient(circle at 50% 50%,var(--fc) 0,var(--fc) 2px,transparent 2.7px),radial-gradient(circle at 79% 50%,var(--fc) 0,var(--fc) 2px,transparent 2.7px),#1a1a18}.lv button i{display:block;width:100%;aspect-ratio:1;border-radius:8px 8px 0 0;background:#000 0 0/700% 100% no-repeat}.lv button span{display:block;flex:1;background:#1a1a18;border-radius:0 0 8px 8px;padding:7px 8px 8px}.lv button b{position:static;display:block;color:#f6efe0;text-transform:none;letter-spacing:0;font-weight:800;font-size:12.5px;line-height:1.25;margin-bottom:3px}.lv button em{display:block;font-style:normal;color:#b9b3a6;font-size:11px}.pg .card .lv button.on{outline:3px solid #f6efe0;outline-offset:2px}.pg .card .lv button:disabled{cursor:default;--fc:#6b6a64 !important}.lv button.lk i{filter:grayscale(1) brightness(.45)}.lv button.lk::before{content:'\\1F512';position:absolute;left:4px;right:4px;top:4px;aspect-ratio:1;display:grid;place-items:center;font-size:30px;z-index:1}@media (min-height:560px) and (min-width:700px){.lv{flex-wrap:wrap;overflow:visible}.lv button{flex:0 0 calc(25% - 8px)}}
@media (max-height:440px){.pg .card h1,.pg .card h2{font-size:20px}.pg .card ul{font-size:13px}.pg .card>div{width:min(100%,640px);--pad:10px}.pg .card .sheet th,.pg .card .sheet td{padding:3px 0}.pg .card p{font-size:13px;margin-bottom:6px}}
`;

// The game, run in the visitor's browser. Written without backticks or dollar-braces so it can sit in String.raw.
const CLIENT = String.raw`
(function(){
var LV=__LEVELS__,LI=0,L=LV[0],TH=null,NAME=__NAME__,ART=__ART__,HERO=ART.hero,FAILS=__FAILS__,SOON=__SOON__,GRADES=__GRADES__,DAYS=__DAYS__,SRC=__SRC__;
var $=function(i){return document.getElementById(i)},box=$('pg'),cv=$('pgc'),cx=cv.getContext('2d'),calm=false;
try{calm=matchMedia('(prefers-reduced-motion:reduce)').matches}catch(e){}
(function(){var fd=Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype,'font');if(!fd||!fd.get)return;var K=64,ft=cx.fillText,st=cx.strokeText,mt=cx.measureText,re=/(\d*\.?\d+)px/;
 function big(){var f=fd.get.call(cx),m=re.exec(f);if(!m)return null;var z=parseFloat(m[1]);if(!(z<3))return null;return f.replace(re,(z*K)+'px')}
 function draw(fn,t,x,y,mw){var b=big();if(!b){if(mw===undefined)fn.call(cx,t,x,y);else fn.call(cx,t,x,y,mw);return}cx.save();cx.translate(x,y);cx.scale(1/K,1/K);cx.font=b;if(fn===st)cx.lineWidth=cx.lineWidth*K;if(mw===undefined)fn.call(cx,t,0,0);else fn.call(cx,t,0,0,mw*K);cx.restore()}
 cx.fillText=function(t,x,y,mw){draw(ft,t,x,y,mw)};cx.strokeText=function(t,x,y,mw){draw(st,t,x,y,mw)};
 cx.measureText=function(t){var b=big();if(!b)return mt.call(cx,t);cx.save();cx.font=b;var w=mt.call(cx,t).width;cx.restore();return {width:w/K}}})();
function goFull(){try{if(!('ontouchstart' in window)||document.fullscreenElement||document.webkitFullscreenElement)return;var d=document.documentElement,r=d.requestFullscreen||d.webkitRequestFullscreen;if(!r)return;var lk=function(){try{screen.orientation.lock('landscape').catch(function(){})}catch(e){}},pr=r.call(d,{navigationUI:'hide'});if(pr&&pr.then)pr.then(lk,function(){});else lk()}catch(e){}}
addEventListener('fullscreenchange',function(){try{lay()}catch(e){}});
var hd=document.querySelector('header');box.style.setProperty('--hh',(hd?hd.offsetHeight:63)+'px');
try{document.fonts.load('700 20px Caveat')}catch(e){}
var IMG={},waiting=0,ready=false;Object.keys(ART).forEach(function(n){waiting++;var im=new Image();im.onload=im.onerror=function(){if(--waiting<=0)ready=true};im.src=SRC+n;IMG[n]=im});var img=IMG.hero,PPT=ART['flat-things'].ppt;
var MAP=L.map,MW=MAP[0].length,MH=MAP.length,shop=false,street=false,party=false,family=false,train=false,office=true,lit={},VIEW=11,INK='#1b1b2a',YEL='#fad00c',CREAM='#f6efe0';
// Feel: squares per second. A full jump clears about 3.6 squares; letting go early cuts it short.
var RUN=5.6,ACC=46,AIR=78,JUMP=17,GRAV=42,FALLMAX=22,HOODMAX=2.4,HW=.3,HH=1.5;
function tile(x,y){return y<0?'.':y>=MH?'.':x<0||x>=MW?'#':MAP[y].charAt(x)}
function solid(x,y){var c=tile(x,y);return c==='#'||c==='F'}

var S,P,people,items,bubbles,says,movers=[],bikes=[],pops=[],T=0,keys={},btn={},stick=null,jumpQ=0,look=null,lookX=0,lookY=0,bcx=0,bcy=0;   // look = a finger dragging the picture to look around (the game waits)
// Which levels have been reached is remembered on this device.
function unlocked(){var n=0;try{n=parseInt(localStorage.getItem('ih_hoodini_level')||'0',10)||0}catch(e){}return Math.min(LV.length-1,Math.max(0,n))}
function bests(){var o={};try{o=JSON.parse(localStorage.getItem('ih_hoodini_best')||'{}')||{}}catch(e){}return o}
function best(i,r){var o=bests(),w=o[i];if(!w||r.sc>w.sc){o[i]=r;try{localStorage.setItem('ih_hoodini_best',JSON.stringify(o))}catch(e){}}}
function stars(n){return '★★★★★'.slice(0,n)+'<span style="display:inline;color:#4a453c">'+'★★★★★'.slice(n)+'</span>'}
function dayDone(){var o=bests();return LV.length>1&&LV.some(function(q){return q.home})&&LV.every(function(q,i){return o[i]})}
function day(){var o=bests(),tot=0,k=0,kt=0,h=0,n=0,t=0,rows='';LV.forEach(function(lv,i){var w=o[i];tot+=w.st;k+=w.k;kt+=w.kt;h+=w.h;n+=w.n;t+=w.t;rows+='<li><span>'+(i+1)+'. '+lv.name+'</span><i>'+stars(w.st)+'</i></li>'});
 var won=S.mode==='won',g=DAYS.filter(function(q){return tot>=q[0]})[0],hh=Math.floor(t/3600),mm=Math.floor(t%3600/60),ss=Math.round(t%60),row=function(a,b){return '<tr><th>'+a+'</th><td>'+b+'</td></tr>'};
 card(won&&L.home?NAME+' is home.':NAME+'’s whole day','','',won?(LI<LV.length-1?'Next: '+LV[LI+1].name:'Play '+L.name+' again'):S.mode==='paused'?'Carry on. Brace yourself.':S.mode==='lost'?'Try again':'Play '+L.name);
 $('pgsheet').innerHTML='<ol class="day">'+rows+'</ol><table class="sheet">'+row('Keys',k+' of '+kt)+row('Conversations endured',h)+row('Do Not Disturb signs',n+' of '+LV.length*3)+row('Time',(hh?hh+':'+(mm<10?'0':''):'')+mm+':'+(ss<10?'0':'')+ss)+'</table><div class="rate"><b>'+tot+'<small>/'+LV.length*5+'</small></b><div><span>The whole day</span><strong>'+g[1]+'</strong></div></div>';$('pgsheet').hidden=false;$('pgday').hidden=true;$('pgshare').hidden=false;
 var sb=$('pgshare'),st2=NAME+' got home. '+tot+'/'+LV.length*5+'. '+g[1]+' Can your introvert do better?',su=location.origin+location.pathname,pic=null,cv2=null;
 try{cv2=scorecard(o,tot,g[1]);cv2.toBlob(function(b){if(b)try{pic=new File([b],'hoodini-is-home.png',{type:'image/png'})}catch(e){}},'image/png')}catch(e){}
 sb.onclick=function(){var note=function(t){sb.textContent=t;setTimeout(function(){sb.textContent='Share the day'},3000)},copy=function(){var tx=st2+' '+su;if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(tx).catch(function(){});return}try{var ta=document.createElement('textarea');ta.value=tx;document.body.appendChild(ta);ta.select();document.execCommand('copy');ta.remove()}catch(e){}};
  if(pic&&navigator.canShare&&navigator.canShare({files:[pic]})){navigator.share({files:[pic],title:NAME+': The OK Escape',text:st2+' '+su}).catch(function(){});return}
  if(pic){try{var a=document.createElement('a');a.href=URL.createObjectURL(pic);a.download='hoodini-is-home.png';document.body.appendChild(a);a.click();a.remove();copy();note('Picture saved. Words copied.')}catch(e){}return}
  if(navigator.share){navigator.share({title:NAME+': The OK Escape',text:st2,url:su}).catch(function(){});return}
  copy();note('Copied. Paste it anywhere.')}}
function scorecard(o,tot,verdict){var cv=document.createElement('canvas'),c=cv.getContext('2d'),YL='#fad00c',CR='#f6efe0',F='Montserrat,system-ui,sans-serif',i;cv.width=cv.height=1080;
 var box=function(x,y,w,h,r){c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath()};
 var star=function(x,y,r,on){c.beginPath();for(var q=0;q<10;q++){var a=-1.5708+q*.62832,rr2=q%2?r*.45:r;c.lineTo(x+Math.cos(a)*rr2,y+Math.sin(a)*rr2)}c.closePath();c.fillStyle=on?YL:'#4a453c';c.fill()};
 c.fillStyle=YL;c.fillRect(0,0,1080,1080);c.fillStyle='#1c1611';box(42,42,996,972,30);c.fill();
 c.fillStyle='#1c1611';for(i=0;i<3;i++){c.beginPath();c.arc(950+i*26,1035,6,0,6.2832);c.fill()}
 c.textBaseline='alphabetic';c.textAlign='left';c.fillStyle=YL;c.font='800 30px '+F;try{c.letterSpacing='5px'}catch(e){}c.fillText('INTROVERT HERE…',92,128);try{c.letterSpacing='0px'}catch(e){}
 c.fillStyle=CR;c.font='900 66px '+F;c.fillText((NAME+' is home.').toUpperCase(),90,208);
 c.save();c.translate(905,128);c.rotate(-.07);c.fillStyle=YL;box(-105,-58,210,116,18);c.fill();c.fillStyle='#1c1611';c.textAlign='center';c.font='900 78px '+F;var tw=c.measureText(String(tot)).width;c.font='900 36px '+F;var tw2=c.measureText('/'+LV.length*5).width,sx=-(tw+tw2)/2;c.textAlign='left';c.font='900 78px '+F;c.fillText(String(tot),sx,28);c.font='900 36px '+F;c.fillText('/'+LV.length*5,sx+tw+2,28);c.restore();
 var half=Math.ceil(LV.length/2);LV.forEach(function(lv,n){var col=n<half?0:1,r=col?n-half:n,x=92+col*462,y=300+r*66;c.fillStyle=CR;c.font='500 25px '+F;c.textAlign='left';c.fillText((n+1)+'. '+lv.name,x,y);for(var q=0;q<5;q++)star(x+434-145+q*29+14,y-9,13,q<o[n].st);c.strokeStyle='#4a453c';c.lineWidth=2;c.setLineDash([3,5]);c.beginPath();c.moveTo(x,y+20);c.lineTo(x+434,y+20);c.stroke();c.setLineDash([])});
 var vy=300+half*66+14;c.strokeStyle=YL;c.lineWidth=4;box(90,vy,900,150,18);c.stroke();c.fillStyle='#b9ae9c';c.font='600 22px '+F;try{c.letterSpacing='4px'}catch(e){}c.fillText('THE WHOLE DAY',116,vy+44);try{c.letterSpacing='0px'}catch(e){}
 c.fillStyle=CR;c.font='800 36px '+F;var ws=verdict.split(' '),ln='',ly=vy+90,lines=[];ws.forEach(function(w){if(c.measureText(ln+w).width>850&&ln){lines.push(ln);ln=''}ln+=w+' '});lines.push(ln);if(lines.length>1){c.font='800 30px '+F;ly=vy+82}lines.forEach(function(t,n){c.fillText(t.trim(),116,ly+n*38)});
 var HA=ART['hero-extra'],him=IMG['hero-extra'],hy=vy+180,hh=1000-hy;c.fillStyle=YL;c.beginPath();c.arc(215,hy+hh*.52,hh*.56,0,6.2832);c.fill();if(HA&&him&&him.naturalWidth){var hs=hh/HA.h*1.12;c.imageSmoothingQuality='high';c.drawImage(him,5*HA.w,0,HA.w,HA.h,215-HA.ax*hs,992-HA.base*hs,HA.w*hs,HA.h*hs)}
 c.fillStyle=CR;c.font='900 50px '+F;c.textAlign='left';c.fillText('Can your introvert',400,hy+110);c.fillText('do better?',400,hy+170);c.fillStyle=YL;c.font='800 34px '+F;c.fillText('introverthere.com',400,hy+240);
 return cv}
function unlock(i){try{if(i>unlocked())localStorage.setItem('ih_hoodini_level',String(i))}catch(e){}}
function load(i,quiet){LI=Math.max(0,Math.min(LV.length-1,i));if(!quiet)try{localStorage.setItem('ih_hoodini_last',String(LI))}catch(e){}L=LV[LI];MAP=L.map;MW=MAP[0].length;MH=MAP.length;street=L.theme==='street';
 party=L.theme==='party';family=L.theme==='family';shop=L.theme==='shop';train=L.theme==='train';var wpre=L.home?'home-':({shop:'shop-',street:'street-',party:'party-',family:'park-',train:'train-'})[L.theme];if(wpre)Object.keys(IMG).forEach(function(n){var wi=IMG[n];if(n.indexOf(wpre)===0&&wi.decode&&!wi.warm){wi.warm=1;try{wi.decode().catch(function(){})}catch(e){}}});office=!street&&!party&&!family&&!train;TH=train?{a:'#6f7785',b:'#4b5260',c:'#8d95a3'}:family?{a:'#6fbf5a',b:'#4f9a43',c:'#8fd67a'}:street?{a:'#9aa4af',b:'#737d88',c:'#c5ccd4'}:party?{a:'#b98a5a',b:'#8f6741',c:'#d6ad7c'}:{a:'#3fa796',b:'#2e7f72',c:'#63c7b5'};lit={};VIEW=L.view||11;reset();menu();try{if(W)lay()}catch(e){}}
// The level picker, on the opening card and on the card at the end of a level. Levels you have reached can be picked.
function menu(){var un=unlocked();$('pgintrop').textContent=L.intro;[['pglv',false],['pglv2',true]].forEach(function(q){var el=$(q[0]);el.textContent='';if(LV.length<2||(q[1]&&un<1))return;
  LV.forEach(function(lv,i){var b=document.createElement('button'),pc=document.createElement('i'),cp=document.createElement('span'),nm=document.createElement('b'),tg=document.createElement('em');b.type='button';b.style.setProperty('--fc',lv.fc||'#fad00c');pc.style.backgroundImage='url('+SRC+'level-tiles)';pc.style.backgroundPosition=(i*100/6)+'% 0';nm.textContent=(i+1)+'. '+lv.name;tg.textContent=i>un?'Finish level '+i+' first.':(lv.tag||'');cp.appendChild(nm);cp.appendChild(tg);var bw=bests()[i];if(bw&&i<=un){var sr=document.createElement('u');sr.innerHTML=stars(bw.st);cp.appendChild(sr)}b.appendChild(pc);b.appendChild(cp);b.className=(i===LI?'on':'')+(i>un?' lk':'');b.disabled=i>un;b.addEventListener('click',function(){load(i);if(q[1]){$('pgcard').hidden=true;cv.focus()}});el.appendChild(b)})});
 $('pglvh').hidden=un<1;$('pgday2').hidden=!dayDone()}
function reset(){lit={};people=[];items=[];bubbles=[];says=[];pops=[];var sx=2,sy=8;
 movers=(L.movers||[]).map(function(m){return m.sw?{sw:true,cx:m.x,cy:m.y,amp:m.amp,per:m.per,ph:m.ph||0,w:2,x:m.x,y:m.y}:{x:m.x0,x0:m.x0,x1:m.x1,y:m.y,w:m.w,v:m.speed,wait:1,trolley:!!m.trolley}});bikes=(L.lanes||[]).map(function(l,i){return {x0:l.x0,x1:l.x1,every:l.every,t:i*1.3,x:null}});
 for(var y=0;y<MH;y++)for(var x=0;x<MW;x++){var c=MAP[y].charAt(x);
  if(c==='S'){sx=x;sy=y}else if(c==='a')items.push({k:'a',x:x+.5,x0:x+.5,y:y+.5,got:false,sway:(L.sway||[])[items.filter(function(q){return q.k==='a'}).length]||0})
  else if('PWTCGYJXQVMZAR'.indexOf(c)>=0)people.push({k:c,x:x+.5,home:x+.5,y:y+1,f:-1,t:Math.random()*2,i:people.length,run:0,rest:0})
  else if('oNHcmuftbeg'.indexOf(c)>=0)items.push({k:c,x:x+.5,y:y+.5,got:false})}
 var hen=0;people.forEach(function(p){if(p.k!=='P')return;var dogNear=people.some(function(o){return o.k==='G'&&Math.abs(o.x-p.x)<3.5});p.skin=street?(dogNear?0:4+(hen++%2)*2):[0,4,6][p.i%3];if(street&&dogNear){p.fixed=true;p.f=1}});
 if(L.home){var hn7=0,cn7=0;people.forEach(function(p){if(p.k==='P'){p.ps='home-people';p.skin=[0,4,2,6,4,0,6,2][hn7++%8];p.rs=0}if(p.k==='C')p.look=['jog','lead','gilet','jog','lead'][cn7++%5]})}
 if(street&&L.stops){var qn=0,sn3=0,on3=0,stq=L.stops[0];people.forEach(function(p){if(p.k!=='P'||p.skin===0)return;var j3;if(p.x>stq.x-4.6&&p.x<stq.x){j3=[1,2,0,3][qn++%4];p.ps='street-queue';p.rs=j3}else if(L.hall&&p.x>L.hall.x0&&p.x<L.hall.x1){j3=[0,2,1,3,2,0,3,1,0,3][sn3++%10];p.ps='street-sale';p.rs=4+j3}else if(p.x>140){j3=on3++;p.ps=j3%2?'street-sale':'street-queue';p.rs=(j3%2?4:0)+[3,1,0,2][(j3>>1)%4];j3=p.rs%4}else return;p.skin=j3*2})}
 people.forEach(function(p){if(p.k==='Y')p.fixed=true});
 items.filter(function(q){return q.k==='a'}).sort(function(m,n){return m.x-n.x}).forEach(function(q,i){q.sway=(L.sway||[])[i]||0});   // balloons are numbered left to right
 if(shop&&L.laneY){var sk2=0,tk2=0,rk2=0;people.forEach(function(p){if(p.k==='R')p.rv=[0,4,1,5,2,6,3][(rk2++)%7];if(p.k==='P'){var kd=[[0,0],[1,0],[0,4],[1,4],[0,6],[1,2],[1,6]][(sk2++)%7];p.ps=kd[0]?'shop-people2':null;p.skin=kd[1]}if(p.k==='T'){p.sheet='shop-staff';p.base=(tk2++%2)*4}})}
 if(train){var tn7=0,tt7=0,TP=[0,4,2,6,4,0,6,2,0,6];people.forEach(function(p){if(p.k==='P'){if(Math.abs(p.x-115.5)<.1){p.ps='train-loud';p.skin=4}else{p.ps='train-people';p.skin=TP[tn7++%TP.length]}}if(p.k==='T'){p.sheet='train-loud';p.base=(tt7++%2)*2}if(p.k==='Y')p.fixed=true})}
 if(family){var pn7=0,bn7=0,PK=[['park-relatives',0],['park-goers',2],['park-relatives',4],['park-goers',0],['park-relatives',2],['park-goers',4],['park-relatives',6],['park-goers',6],[null,4],[null,6]];people.forEach(function(p){if(p.k!=='P')return;if(L.band&&Math.abs(p.x-L.band.x)<6&&p.y<MH-3){p.ps='park-band';p.bs=[2,6][bn7++%2];p.fixed=true;p.f=p.x<L.band.x?-1:1}else{var q7=PK[pn7++%PK.length];p.ps=q7[0];p.sk7=q7[1]}})}
 if(family)people.forEach(function(p){if(p.k==='P')p.skin=p.bs!=null?p.bs:p.sk7!=null?p.sk7:[4,6][p.i%2];if(p.k==='X')p.f=-1;if(p.k==='Q'||p.k==='V'||p.k==='M'||p.k==='Z')p.fixed=true});
 if(party){var st=0,tk=0;people.forEach(function(p){if(p.k==='P')p.skin=p.y<MH-2.5?4:[6,4][st++%2];if(p.k==='T'){p.sheet='street-people';p.base=2}});if(L.host){var qn7=0,gn7=0;people.forEach(function(p){if(p.k!=='P')return;if(Math.abs(p.y-L.loo.y)<.1&&p.x>41){var q7=[['party-upstairs',0],['party-queue2',0],['party-upstairs',2],['party-queue2',2]][qn7++%4];p.ps=q7[0];p.skin=q7[1];p.fixed=true;p.f=1;p.bg=true}else{var g7=gn7++;if(g7%2===0){p.ps='party-guests';p.skin=[0,4,2,6][(g7>>1)%4]}else p.skin=[4,6][(g7>>1)%2]}});queue7=people.filter(function(p){return p.bg});people=people.filter(function(p){return !p.bg})}else queue7=[]}else queue7=[];
 P={x:sx+.5,y:sy+1,vx:0,vy:0,f:1,ground:true,coy:0,hood:false,hoodT:HOODMAX,cool:0,inv:0,phones:0,fast:0,shield:false,plate:false,tissues:false,baby:0,balloons:false,lift:2.5,bn:0,jT:9,jk:false,slide:null,fling:0,spinT:0,seeT:0,brolly:false,on:null,walkT:0,safe:[sx+.5,sy+1],wave:0};
 S={mode:'ready',batt:1,tea:0,notes:0,keys:0,keyT:items.filter(function(q){return q.k==='e'}).length,t:0,hits:0,cp:null,tries:0,log:[],flats:0};keys={};btn={};stick=null;jumpQ=0;look=null;lookX=lookY=0}
// Battery flat with a quiet room behind you: carry on from there with a full battery (what you collected stays collected).
function again(){P.peak=null;if(!S.cp){reset();return}if(S.act){S.act.go=false;S.act.out=false;S.act.up=false}P.x=S.cp[0];P.y=S.cp[1];P.vx=P.vy=0;P.inv=1.5;P.hood=false;P.hoodT=HOODMAX;P.phones=0;P.safe=[P.x,P.y];S.batt=1;S.mode='play';S.tries++;if(train){standUp();if(S.tr){S.tr.crowd=null;S.tr.stop=0;S.tr.warned=false;S.tr.note=0;S.tr.c=L.every}}if(S.boss){bossHome();S.boss=null}bubbles=[];says=[];people.forEach(function(p){p.run=0;p.rest=1;p.follow=false})}
function flat(){if(S.why==='stop'&&S.tr)S.tr.t=0;sfx('lose');S.flats=(S.flats||0)+1;S.mode='lost';card(NAME+' has been accosted. There is no escape.',(S.why==='stop'?'That was his stop. Next station: somewhere with a retail park.':S.why==='drop'?'It was a long way down. Next time, take the umbrella.':(L.lost||'His social battery is flat.')),S.cp?'Back to the last quiet room.':'Back to your desk. Nobody saw anything.','Try again')}
function info(a,b){S.info={a:a,b:b,t:4}}
function stairY(st,x){var raw=st.y0+(x-st.x0)*(st.y1-st.y0)/(st.x1-st.x0);return Math.min(st.y0,Math.max(st.y1,raw-.5))}
var queue7=[];
function partyStep(dt,unseen){var A=S.act||(S.act={ht:1.2,at:0,ct:0,lt:0}),H=L.host,G2=L.argue,C2=L.couple,F2=L.loft;
 A.ht+=dt;var cyc=A.ht%6.2,turned=!H.door||cyc>3.5;if(H.door&&turned&&!A.turned){hiss(.3,.25,900);tone(1900,700,.25,'triangle',.07);say('CRASH!',H.x+4.2,H.y-3.6);say(pick(['Not the GOOD glasses!','Who was THAT?','Use a COASTER!']),H.x,H.y-2.8)}A.turned=turned;
 if(H.door&&!S.seenHost&&P.x>9&&P.x<H.x){S.seenHost=true;info('THE HOST','He wants a hug. When something smashes in the house he spins round to look. Slip past then.')}
 if(!turned&&!unseen&&Math.abs(P.x-H.x)<1.6&&P.y>H.y-3.9&&P.y<=H.y+.1&&P.inv<=0){say(pick(L.lines.C),H.x,H.y-2.7);hurt('C',P.x<H.x?H.x+1:H.x-1)}
 A.at+=dt;var ac=A.at%7,sulk=ac>3;A.sulk=sulk;if(!S.seenArg&&P.x>64&&P.x<G2.x0){S.seenArg=true;info('THE ARGUMENT','Walk between them and they both want you on their side. Wait for the sulk, then go.')}
 if(!sulk){A.sayT=(A.sayT||0)-dt;if(A.sayT<=0&&Math.abs(P.x-(G2.a+G2.b)/2)<13&&Math.abs(P.y-G2.y)<4){A.sayT=.95;A.who=!A.who;say(pick(['It was YOUR mother!','I said SEVEN o’clock!','You ALWAYS do this!','Don’t you DARE!','In front of EVERYONE?','Oh, HERE we go.']),A.who?G2.a:G2.b,G2.y-2.7)}
  if(!unseen&&P.x>G2.a+.45&&P.x<G2.b-.45&&P.y>G2.y-2.4&&P.y<=G2.y+.1&&P.inv<=0){say(pick(L.lines.T),(G2.a+G2.b)/2,G2.y-3.3);var pl7=P.plate;P.plate=false;hurt('T',P.x<(G2.a+G2.b)/2?G2.b:G2.a);P.plate=pl7}}
 else if(!A.wasSulk)say(pick(L.lines.sulk),G2.a,G2.y-2.7);A.wasSulk=sulk;
 var inC=P.x>C2.x0&&P.x<C2.x1&&P.y>C2.y-4.9&&P.y<=C2.y+.1,on=!!lit[C2.zone];if(on&&inC){A.ct-=dt;if(A.ct<=0&&P.inv<=0){say(L.lines.couple[A.cn?1+(A.cn%2):0],C2.x,C2.y-2.8);if(!A.cn)S.batt=Math.max(.02,S.batt-.1);A.cn=(A.cn||0)+1;A.ct=2.8;hurt('P',P.x<C2.x?C2.x+1:C2.x-1)}}else A.ct=.35;
 if(!S.seenCpl&&P.x<34&&P.y>C2.y-4.9&&P.y<=C2.y+.1){S.seenCpl=true;info('THE COAT BEDROOM','Somebody is in there, and they are busy. Do not touch the light switch. Hop over the little red light by the door.')}
 if(P.plate&&P.ground&&P.y<L.loo.y+1.5){P.plate=false;info('THE PLATE IS EMPTY','You ate the last sausage roll on the way up the stairs.')}
 A.fl=(A.fl||0)+dt;if(A.fl>11){A.fl=0;if(Math.abs(P.y-L.loo.y)<1.5&&P.x>40&&P.x<60){hiss(.7,.12,600);say('FLUSH',L.loo.x,L.loo.y-3.3)}}
 var LD=L.ladder;if(!S.seenLad&&Math.abs(P.x-LD.x)<2.6&&Math.abs(P.y-LD.y0)<.2){S.seenLad=true;info('THE LOFT LADDER','Stand on the ladder and hold A to climb.')}
 var inLoft=P.y<=F2.y+.1&&P.x>16&&P.x<93;if(inLoft&&!A.hi&&P.x>F2.hi){A.hi=true;say('…',F2.sit[1],F2.y-2.2);info('THE OTHER INTROVERTS','Three people sat in silence on their phones. They nod. You nod. Nobody speaks. It is lovely.')}
 if(inLoft&&!A.go&&P.x>F2.go){A.go=true;A.goT=0;A.hx=F2.hatch;A.hf=1;A.hp=1.3;A.up=false;sfx('lose');say(L.lines.speech[0],F2.hatch+1.5,F2.y-2.9);info('SPEECHES','The host is up the ladder to round everybody up, and he has seen you. Run for the window.')}
 if(A.go&&A.out&&!inLoft&&P.ground&&P.y>F2.y+4){A.go=false;A.out=false;A.up=false}
 if(A.go&&!A.out){A.goT+=dt;if(!inLoft&&(P.x>=93||P.y>F2.y+1.5))A.out=true;else if(A.hp>0)A.hp-=dt;else{A.up=true;var d7=P.x-A.hx;A.hf=d7<0?-1:1;if(Math.abs(d7)>.85)A.hx+=A.hf*F2.speed*dt;else if(P.inv<=0&&P.y>F2.y-2.4){say(pick(L.lines.C),A.hx,F2.y-2.8);hurt('C',A.hx);A.hp=2.3}}}}
function seatList(){if(S.seats)return S.seats;S.seats=[];for(var x=1;x<MW-1;x++)if(tile(x,MH-3)==='h'&&tile(x-1,MH-3)!=='h')S.seats.push({x:x,who:[null,null]});return S.seats}
function seatFree(w){return !w||(!w.perm&&w.until<T)}
function standUp(){P.sit=null;P.fadeA=null}
function seatStep(dt){var SL=seatList();P.hid=!!P.sit;
 if(!P.sit){var dn=keys.k||keys.ArrowDown||keys.s||(stick&&(stick.vy||0)>.6&&Math.abs(stick.v)<.5);if(dn&&P.ground&&S.mode==='play')for(var n=0;n<SL.length;n++){var q=SL[n];if(P.x>=q.x-.3&&P.x<q.x+2.3){var sl=P.x<q.x+1?0:1;if(!seatFree(q.who[sl]))sl=1-sl;if(seatFree(q.who[sl])){P.sit={s:q,sl:sl};S.seatT=0;P.hid=true;sfx('hood')}else if(!(S.fullT>T)){S.fullT=T+2;say('Both taken.',P.x,P.y-2.6)}break}}return}
 var s=P.sit.s,sl2=P.sit.sl,ot=1-sl2,mv=(keys.ArrowRight||keys.d||keys.ArrowLeft||keys.a)||(stick&&Math.abs(stick.v)>.55)||jumpQ>0||keys.i;if(mv){standUp();return}
 P.x=s.x+(sl2?1.55:.5);P.y=MH-2;P.vx=P.vy=0;P.ground=true;P.hood=false;P.fadeA=0;P.f=1;if(!(S.tr&&S.tr.stop>0))S.seatT+=dt;S.batt=Math.min(1,S.batt+.03*dt);
 var nb=!seatFree(s.who[ot]);if(S.seatT>(nb?1.5:3)&&S.seatT<(nb?3.2:4.8))say(nb?'The person next to you is about to speak.':'Somebody is eyeing the seat next to you.',P.x,P.y-2.2);
 if(S.seatT>=(nb?3.4:5)){if(!nb)s.who[ot]={fr:[1,3,5,7][s.x%4],until:T+22};say(nb?pick(L.lines.P):'Is this seat taken?',s.x+(ot?1.55:.5),MH-2-2.2);standUp();P.inv=0;hurt('P',P.x+(ot?1:-1))}}
function trainStep(dt){var R=S.tr||(S.tr={k:0,stop:0,tn:8,cars:L.trolleys.map(function(q){return {x:q.at,d:-1,w:0,q:q}})});
 if(R.note>0)R.note-=dt;
 var names=L.stations;if(R.stop>0){R.stop-=dt}else{R.c=(R.c==null?(L.first||L.every):R.c)-dt;var left=R.c,nm0=names[R.k%names.length];
  if(left<4.5&&!R.warned){R.warned=true;tone(988,988,.55,'sine',.22);tone(784,784,.8,'sine',.22,.42);R.note=4.5;R.msg='Now arriving at '+nm0+'. Find a seat.'}
  if(left<=0){var nm=nm0;R.k++;R.c=L.every;R.warned=false;R.stop=3.2;R.at=nm;hiss(.5,.12,1200);tone(1319,1319,.6,'sine',.18,.15);
   var DX=L.doorsX.concat([MW-6]),dr=DX.filter(function(d){return d>P.x+2})[0]||DX[DX.length-1],en=Math.max.apply(null,[2].concat(L.doorsX.filter(function(d){return d<dr-1})));R.crowd={x:dr+.5,door:dr+.5,end:en+1.5,w:.9,hit:false};R.stop=.9+(dr-en+8)/7.5+.4;
   var free=seatList().filter(function(q){return q.x>P.x+5&&seatFree(q.who[0])&&seatFree(q.who[1])});for(var m=0;m<(R.k>2?2:1)&&free.length>1;m++){var pk=free.splice(Math.floor(Math.random()*free.length),1)[0];pk.who=[{fr:[1,3,5,7][pk.x%4],perm:true},{fr:[0,2,4,6][(pk.x+1)%4],perm:true}]}}
  R.tn+=dt;if(R.tn>24&&!(R.note>0)){R.tn=0;R.note=5;R.msg=L.ann[Math.floor(Math.random()*L.ann.length)]}}
 var kx=Math.floor(P.x),safe=P.sit||tile(kx,Math.floor(P.y-.5))==='K';
 R.spd=R.stop>0?0:R.c<4.5?Math.max(0,R.c/4.5):Math.min(1,(R.spd||0)+dt*.45);if(R.spd==null)R.spd=1;R.dist=(R.dist||0)+R.spd*dt;
 var CW=R.crowd;if(CW){if(CW.w>0)CW.w-=dt;else{CW.x-=7.5*dt;if(!safe&&!CW.hit&&P.inv<=0)for(var m=0;m<6;m++){var mx=CW.x+m*1.2;if(mx<CW.door&&mx>CW.end&&Math.abs(mx-P.x)<.8){say('That was '+R.at+'. Next station, be sitting down.',P.x,P.y-2.7);CW.hit=true;hurt('W',P.x+1);P.x=Math.max(3,P.x-3);break}}if(CW.x+6*1.2<CW.end)R.crowd=null}}
 R.cars.forEach(function(c){if(c.w>0){c.w-=dt;return}c.x+=c.d*c.q.speed*dt;if(c.x<=c.q.x0||c.x>=c.q.x1){c.x=Math.max(c.q.x0,Math.min(c.q.x1,c.x));c.d=-c.d;c.w=1.5}
  if(!S.seenTr&&Math.abs(P.x-c.x)<11){S.seenTr=true;info('THE TROLLEY','It fills the aisle and you cannot jump it. Be sat in a seat, or by the toilet, when it comes past.')}
  if(!safe&&P.inv<=0&&Math.abs(P.x-c.x)<1.25){say('Anything from the trolley?',c.x,MH-2-2.7);hurt('W',c.x)}})}
function homeStep(dt){var H=S.hm||(S.hm={lt:0}),CT=L.cat,gy=MH-2;H.lt+=dt;
 if(!S.seenNb){var nb=people.filter(function(q){return q.k==='C'&&Math.abs(q.x-P.x)<12})[0];if(nb){S.seenNb=true;info('A NEIGHBOUR','They point, then they come at you. Hood Up, jump them, or stand still behind something.')}}
 (L.lights||[]).forEach(function(q){var on=((H.lt+q.ph)%4.4)<2.5;q.on=on;if(!S.seenLt&&Math.abs(P.x-q.x0)<9){S.seenLt=true;info('SECURITY LIGHTS','They click on and off. Walk through one while it is on and the neighbour comes to the door. Wait for the dark, or go through with your hood up.')}
  if(on&&!P.hid&&!P.hood&&!(P.phones>0)&&P.inv<=0&&P.x>q.x0&&P.x<q.x1&&P.y>gy-2.6){q.in=(q.in||0)+dt;if(q.in>.3){q.in=0;say(pick(L.lines.light),(q.x0+q.x1)/2,gy-3.6);hurt('P',(q.x0+q.x1)/2)}}else q.in=0});
 var hidden=P.hid||tile(Math.floor(P.x),Math.floor(P.y-.5))==='K';
 var G=H.gate||(H.gate={x:L.gate.x,away:false,t:0,say:1.8});if(!G.away&&P.x>G.x-1.1){P.x=G.x-1.1;if(P.vx>0)P.vx=0;if(!S.seenGate){S.seenGate=true;info('NEXT DOOR','He is not going to move, and he knows it is you. But he does love the cat.')}G.say-=dt;if(G.say<=0){G.say=2.8;say(pick(L.lines.gate),G.x,gy-2.7);if(!P.hood&&P.inv<=0)hurt('P',G.x)}}
 var WM=H.wm||(H.wm={x:L.watch.at,d:-1});if(WM.pt>0)WM.pt-=dt;if(WM.turn>0)WM.turn-=dt;else{WM.x+=WM.d*L.watch.speed*dt;if(WM.x<L.watch.x0){WM.x=L.watch.x0;WM.d=1;WM.turn=.6}if(WM.x>L.watch.x1){WM.x=L.watch.x1;WM.d=-1;WM.turn=.6}}
 if(!S.seenWm&&Math.abs(P.x-WM.x)<15){S.seenWm=true;info('NEIGHBOURHOOD WATCH','He walks the whole street with a torch. Hood Up does not work in his beam. Be stood still behind something when he comes past.')}
 var bd=(P.x-WM.x)*WM.d;if(!(WM.turn>0)&&!hidden&&P.inv<=0&&bd>-.6&&bd<L.watch.beam){say(pick(L.lines.watch),WM.x,gy-2.7);hurt('C',WM.x);WM.pt=1}
 (L.twitch||[]).forEach(function(q){var u=(H.lt+q.ph)%9;if(q.pt>0)q.pt-=dt;q.st=u>6.4&&u<8?2:u>5.2&&u<=6.4?1:0;if(q.st===2&&!hidden&&!P.hood&&P.inv<=0&&Math.abs(P.x-(twWin(q)[0]+.47))<2.2&&P.y>gy-2.6){say(pick(L.lines.twitch),twWin(q)[0]+.47,gy-5);hurt('P',q.x);q.pt=1.4}});
 if(!S.seenTw&&(L.twitch||[]).some(function(q){return q.st&&Math.abs(P.x-q.x)<9})){S.seenTw=true;info('CURTAIN-TWITCHERS','When a curtain starts to move, somebody is about to look out. Do not be stood underneath, or have your hood up.')}
 var C=S.cat;if(!C){if(P.x>CT.at)C=S.cat={x:Math.min(MW-10,P.x+17),st:'come',f:-1,t:0};else return}
 var go=function(tx,sp){var d=tx-C.x;C.mv=Math.abs(d)>.12;if(C.mv){C.f=d<0?-1:1;C.x+=Math.max(-sp*dt,Math.min(sp*dt,d))}return !C.mv};
 if(C.st==='come'){if(go(P.x+.9,5.5)||Math.abs(C.x-P.x)<1.1){C.st='with';sfx('power');say('Mrrp.',C.x,gy-1.1);info('THE CAT','She has come to meet you. Stand still with her and your battery slowly refills. She will also go and get fussed by the neighbours, which keeps them busy.')}}
 else if(C.st==='with'){go(P.x-P.f*(C.pT>0?.8:.95),Math.abs(C.x-P.x)>3?7:4.6);C.purr=Math.abs(P.vx)<.3&&Math.abs(C.x-P.x)<1.6&&P.ground;C.pT=C.purr?(C.pT||0)+dt:0;if(C.purr)S.batt=Math.min(1,S.batt+.04*dt);
  if(!G.away&&P.x>G.x-9){C.st='gate';C.purr=false}
  CT.fuss.forEach(function(g){if(C.st==='with'&&!g.done&&!(g.wait>T)&&P.x>g.x-11&&P.x<g.x-1){C.st='fuss';C.g=g;C.t=0;C.purr=false;say('She has gone to say hello.',P.x,P.y-2.6)}})}
 else if(C.st==='fuss'){var g=C.g,there=go(g.x,6.5);if(there){C.t+=dt;people.forEach(function(q){if(q.k==='P'&&q.x>g.x0&&q.x<g.x1)q.fed=true})}
  if(P.x>g.x1+1.5||C.t>14){people.forEach(function(q){if(q.k==='P'&&q.x>g.x0&&q.x<g.x1)q.fed=false});if(P.x>g.x1+1.5)g.done=true;else g.wait=T+3;C.st='with'}}
 else if(C.st==='gate'){if(go(G.x-1,6.5)){G.t+=dt;if(G.t>.7&&!G.away){G.away=true;sfx('power');say(pick(L.lines.gateCat),G.x,gy-2.7)}}if(P.x>G.x+1.8)C.st='with'}}
function catDraw(x,y,f,mv,sit){var c=cx,b=mv&&!calm?Math.abs(Math.sin(T*14))*.05:0;c.save();c.translate(x,y-b);c.scale(f,1);c.fillStyle='rgba(27,27,42,.2)';c.beginPath();c.ellipse(0,b,.42,.06,0,0,6.2832);c.fill();
 c.strokeStyle='#1b1b2a';c.lineWidth=.13;c.lineCap='round';c.beginPath();c.moveTo(-.34,-.3);c.quadraticCurveTo(-.62,-.5,-.5,-.86+(calm?0:Math.sin(T*3)*.06));c.stroke();c.strokeStyle='#2a2a3a';c.lineWidth=.08;c.stroke();
 c.fillStyle='#2a2a3a';c.beginPath();if(sit)c.ellipse(-.02,-.3,.3,.32,0,0,6.2832);else c.ellipse(-.05,-.32,.36,.2,0,0,6.2832);c.fill();ink(.06);if(!sit){c.fillRect(-.3,-.2,.1,.2);c.fillRect(.14,-.2,.1,.2)}
 c.beginPath();c.arc(.3,-.5-(sit?.14:0),.2,0,6.2832);c.fill();ink(.06);c.beginPath();c.moveTo(.16,-.64-(sit?.14:0));c.lineTo(.2,-.84-(sit?.14:0));c.lineTo(.3,-.68-(sit?.14:0));c.moveTo(.32,-.68-(sit?.14:0));c.lineTo(.42,-.84-(sit?.14:0));c.lineTo(.46,-.62-(sit?.14:0));c.fill();
 c.fillStyle='#fff';c.beginPath();c.ellipse(.22,-.26,.1,.13,0,0,6.2832);c.fill();c.fillStyle=YEL;c.beginPath();c.arc(.37,-.53-(sit?.14:0),.035,0,6.2832);c.fill();c.restore()}
function twWin(q){var HW=5.3,HH=HW*585/468,hn=Math.floor(q.x/HW),gy=MH-2;return [hn*HW+HW*.197,gy-HH+HH*.345,HW*.178,HH*.158]}
function homeFront(x0,x1){var c=cx,gy=MH-2,C=S.cat,H=S.hm||{},k7=1/PPT;
 (L.twitch||[]).forEach(function(q){if(q.x<x0-6||q.x>x1+6)return;var W=twWin(q),wx=W[0],wy=W[1],ww=W[2],wh=W[3],st=q.st||0,sh=st===1&&!calm?Math.sin(T*26)*.03:0,op=st===2?.2:st===1?.44+Math.abs(sh):.5;
  c.save();c.beginPath();c.rect(wx,wy,ww,wh);c.clip();c.fillStyle=st?'#ffdf8a':'#232a4a';c.fillRect(wx,wy,ww,wh);if(st===2&&!(q.pt>0)){var dq=P.x-(wx+ww/2),nm=Math.abs(dq)<1.4?'down':dq<0?'left':'right',th=nm==='down'?.83:.87,tw=artH('home-twitch',nm,th);art2('home-twitch',nm,wx+ww/2-tw/2,wy+wh-th+.04,tw,th)}
  c.fillStyle='#a8566e';c.fillRect(wx,wy,ww*op+sh,wh);c.fillRect(wx+ww*(1-op)+sh,wy,ww*op+.1,wh);c.strokeStyle='rgba(27,27,42,.45)';c.lineWidth=.03;for(var f=1;f<3;f++){c.beginPath();c.moveTo(wx+ww*op*f/3+sh,wy);c.lineTo(wx+ww*op*f/3+sh,wy+wh);c.moveTo(wx+ww*(1-op*f/3)+sh,wy);c.lineTo(wx+ww*(1-op*f/3)+sh,wy+wh);c.stroke()}c.restore();
  if(st===2&&q.pt>0){var ph=1.0,pw=artH('home-twitch','point',ph);art2('home-twitch','point',wx+ww/2-pw/2,wy+wh-ph+.2,pw,ph)}
  if(st===2){c.fillStyle='rgba(255,236,170,.3)';c.fillRect(wx+ww/2-2.2,gy-.04,4.4,.45)}});
 var G=H.gate;if(G&&G.x>x0-3&&G.x<x1+3){c.fillStyle='rgba(27,27,42,.18)';c.beginPath();c.ellipse(G.x,gy,.5,.08,0,0,6.2832);c.fill();sprite('home-gate',G.away?3:P.x>G.x-3?1+Math.floor(T/.9)%2:0,G.x,gy+.03,G.away,k7)}
 var WM=H.wm;if(WM&&WM.x>x0-6&&WM.x<x1+6){if(!(WM.turn>0)){var bx=WM.x+WM.d*.55,bl=L.watch.beam,bg=c.createLinearGradient(bx,0,bx+WM.d*bl,0);bg.addColorStop(0,'rgba(255,244,180,.6)');bg.addColorStop(1,'rgba(255,244,180,.05)');c.fillStyle=bg;c.beginPath();c.moveTo(bx,gy-.95);c.lineTo(bx+WM.d*bl,gy-2.3);c.lineTo(bx+WM.d*bl,gy+.05);c.closePath();c.fill()}
  c.fillStyle='rgba(27,27,42,.18)';c.beginPath();c.ellipse(WM.x,gy,.5,.08,0,0,6.2832);c.fill();sprite('home-watch',WM.pt>0?4:WM.turn>0?5:calm?1:[0,1,2,1][Math.floor(T/.2)%4],WM.x,gy+.03,WM.turn>0?WM.d>0:WM.d<0,k7)}
 if(C){var fus=(C.st==='fuss'||C.st==='gate')&&!C.mv;c.fillStyle='rgba(27,27,42,.2)';c.beginPath();c.ellipse(C.x,gy,.42,.06,0,0,6.2832);c.fill();sprite('home-cat',fus?4:C.purr?(C.pT>7?5:3):C.mv?(calm?0:Math.floor(T/.13)%2):2,C.x,gy+.03,C.f<0,1/PPT)}
 if(S.mode==='ending'){var t=S.endT,a=Math.min(.93,t/2),vx=cam,vy=camY,ww=vw,hh=VIEW;c.fillStyle='rgba(8,10,22,'+a+')';c.fillRect(vx-1,vy-1,ww+2,hh+2);
  var k=Math.max(0,Math.min(1,(t-2)/1.2));if(k>0){var mx=vx+ww/2,my=vy+hh*.44,W2=Math.min(ww*.6,10.4),H2=W2*ART['home-ending'].H/ART['home-ending'].W,ei=IMG['home-ending'];c.globalAlpha=k;if(ei&&ei.naturalWidth)c.drawImage(ei,mx-W2/2,my-H2/2,W2,H2);c.globalAlpha=Math.max(0,Math.min(1,(t-3.6)/1));c.fillStyle='#fff';c.font='900 .7px Montserrat,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText('HOME.',mx,my+H2/2+.95);c.globalAlpha=Math.max(0,Math.min(1,(t-5)/1));c.fillStyle=YEL;c.font='800 .32px Montserrat,system-ui,sans-serif';c.fillText('Nobody rang the bell.',mx,my+H2/2+1.65);c.globalAlpha=1}}}
function homeTile(t,x,y){var c=cx,gy=y+1;if(t==='D'){var dh=3.3,dw=artH('home-things','door',dh),wh=1.55,wwd=artH('home-things','wall',wh);art2('home-things','wall',x+.5-dw/2-wwd+.1,gy-wh,wwd,wh);var hg=c.createRadialGradient(x+.5,gy-2.6,0,x+.5,gy-2.6,3);hg.addColorStop(0,'rgba(255,230,150,.4)');hg.addColorStop(1,'rgba(255,230,150,0)');c.fillStyle=hg;c.fillRect(x-2.5,gy-5.6,6,5.6);art2('home-things',S.mode==='ending'||S.mode==='won'?'dooropen':'door',x+.5-dw/2,gy-dh,dw,dh);return}
 var kd=L.hides[x];if(!kd)return;
 if(kd==='hedge')art2('home-things','hedge',x-.8,gy-1.8,3.6,1.8);
 else if(kd==='bins'){var bw=artH('street-furn','bin',1.75);art2('street-furn','bin',x-.15,gy-1.75,bw,1.75);art2('street-furn','bin',x+.95,gy-1.75,bw,1.75)}
 else if(kd==='postbox'){var pw=artH('street-furn','postbox',2.1);art2('street-furn','postbox',x+1-pw/2,gy-2.1,pw,2.1)}
 else if(kd==='car'){var ch=2.05,cw=artH('home-things','car',ch);art2('home-things','car',x+2-cw/2,gy-ch,cw,ch)}}
function bossHome(){people.forEach(function(p){if(p.hx!=null){p.x=p.hx;p.f=p.hf;p.go=0}})}
function bossStep(dt){var B=S.boss,Q=L.boss,mx=Q.x,ly=L.laneY[L.laneY.length-1],near=Math.abs(P.x-mx)<1.7&&P.ground&&Math.abs(P.y-ly)<.2,ops=people.filter(function(p){return p.k==='T'}).sort(function(a,b){return b.x-a.x});B.t+=dt;
 if(B.st==='exit'){jumpQ=0;P.vx=0;P.hood=false;var ex=mx+1.15;if(B.t<0)return;if(Math.abs(P.x-ex)>.05&&!B.up){P.x+=Math.max(-3*dt,Math.min(3*dt,ex-P.x));P.lo=-.001;B.t=0}else{B.up=true;P.x=ex;B.open=Math.min(1,B.t/.45);var u=Math.max(0,Math.min(1,(B.t-.25)/.9));P.lo=-.001-1.5*u;P.fadeA=1-Math.max(0,Math.min(1,(B.t-.95)/.3));if(B.t>1.5){S.bossDone=true;win()}}return}
 if(B.st==='ready'){if(jumpQ>0&&near&&!P.hood){jumpQ=0;B.st='alarm';B.t=0;B.bad=false;S.shake=.25;tone(880,880,.12,'square',.1);tone(880,880,.12,'square',.1,.2);tone(660,440,.3,'sawtooth',.1,.4);
   ops.forEach(function(p,i){if(p.hx==null){p.hx=p.x;p.hf=p.f}p.go=(i===0||B.n>=3)?1:0;p.caught=false;p.slot=i;p.sp=((i?mx+1.25:mx-1.2)-p.hx)/([1.4,1.3,1.13,.98,.86][Math.min(4,B.n)]+(i?.55:0))});if(B.n===0)info('UNEXPECTED ITEM IN THE BAGGING AREA','Help is coming. Hood up (B) just before she gets to you.')}return}
 var busy=false;
 ops.forEach(function(p){if(!p.go)return;busy=true;
  if(p.go===1){var tx=p.slot?mx+1.25:mx-1.2;p.f=1;p.x=Math.min(tx,p.x+p.sp*dt);if(p.x>=tx){p.go=2;p.wait=B.n>=3?1.1:.9}}
  else if(p.go===2){p.wait-=dt;var seen=!(P.hood||P.phones>0);
   if(Math.abs(P.x-mx)>3.2){if(!B.bad){B.bad=true;say(Q.left,p.x,p.y-2.25)}}
   else if(seen&&!p.caught&&!(P.inv>0)&&Math.abs(P.x-p.x)<3.4){p.caught=true;say(pick(Q.caught),p.x,p.y-2.25);hurt('T',p.x)}
   if(p.wait<=0){if(!p.caught&&!B.bad&&p.slot===0)say(pick(Q.miss),p.x,p.y-2.25);p.go=3}}
  else{p.f=-1;p.x=Math.max(p.hx,p.x-6*dt);if(p.x<=p.hx){p.go=0;p.f=p.hf}}});
 if(!busy&&S.mode==='play'){if(!B.bad)B.n++;if(B.n>=5){say('Please take your receipt.',mx,ly-2.9);sfx('power');B.st='exit';B.t=-.9;B.up=false}else{B.st='ready';B.t=0}}}
function say(t,x,y){if(!t)return;for(var i=0;i<says.length;i++)if(says[i].t===t){says[i].life=2.2;says[i].x=x;says[i].y=y;return}says.push({t:t,x:x,y:y,life:2.2});if(says.length>4)says.shift()}
var AC=null,muted=false,fx=[];try{muted=localStorage.getItem('ih_hoodini_mute')==='1'}catch(e){}
var MUS=null;function music(){try{if(typeof HMusic==='undefined')return;var id=train?'train':L.home?'home':street?'street':party?'party':family?'park':shop?'shop':'office',want=!muted&&!titleOn&&AC&&S&&S.mode==='play';if(!MUS){if(!want)return;MUS=new HMusic()}if(want){if(MUS.playing()!==id){var tn=HTUNES.filter(function(q){return q.id===id})[0];if(tn)MUS.start(tn,AC)}MUS.muffle(!!(P.hood||P.ride||P.sit));MUS.rate(S.batt<=.26?1.1:1)}else if(MUS.playing())MUS.stop()}catch(e){}}
function wake(){try{if(!AC){var A=window.AudioContext||window.webkitAudioContext;if(A)AC=new A()}if(AC&&AC.state==='suspended')AC.resume()}catch(e){}}
addEventListener('pointerdown',wake,true);addEventListener('keydown',wake,true);
function tone(f0,f1,d,type,vol,at){if(!AC||muted)return;try{var t=AC.currentTime+(at||0),o=AC.createOscillator(),g=AC.createGain();o.type=type||'square';o.frequency.setValueAtTime(f0,t);if(f1&&f1!==f0)o.frequency.exponentialRampToValueAtTime(f1,t+d);g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(vol||.12,t+.008);g.gain.exponentialRampToValueAtTime(.0001,t+d);o.connect(g);g.connect(AC.destination);o.start(t);o.stop(t+d+.03)}catch(e){}}
function hiss(d,vol,freq,at){if(!AC||muted)return;try{var t=AC.currentTime+(at||0),n=Math.floor(AC.sampleRate*d),b=AC.createBuffer(1,n,AC.sampleRate),a=b.getChannelData(0),i;for(i=0;i<n;i++)a[i]=(Math.random()*2-1)*(1-i/n);var src=AC.createBufferSource(),g=AC.createGain(),fl=AC.createBiquadFilter();fl.type='lowpass';fl.frequency.value=freq||900;src.buffer=b;g.gain.value=vol||.2;src.connect(fl);fl.connect(g);g.connect(AC.destination);src.start(t)}catch(e){}}
var keyN=0,keyAt=-9;function sfx(n){if(!AC||muted)return;var k=0;if(n==='key'){keyN=T-keyAt<.9?Math.min(7,keyN+1):0;keyAt=T;k=keyN}HSfx(AC,n,k)}
var RN=null;
function rainVol(v){if(!AC)return;try{if(!RN){var n=AC.sampleRate*2,b=AC.createBuffer(1,n,AC.sampleRate),a=b.getChannelData(0),i,l=0;for(i=0;i<n;i++){l=l*.6+(Math.random()*2-1)*.4;a[i]=l}var src=AC.createBufferSource(),hp=AC.createBiquadFilter(),lp=AC.createBiquadFilter();RN=AC.createGain();src.buffer=b;src.loop=true;hp.type='highpass';hp.frequency.value=700;lp.type='lowpass';lp.frequency.value=2600;RN.gain.value=0;src.connect(hp);hp.connect(lp);lp.connect(RN);RN.connect(AC.destination);src.start()}RN.gain.setTargetAtTime(muted?0:v*.022,AC.currentTime,.6)}catch(e){}}
function puff(x,y,n,sp){if(calm)return;for(var i=0;i<n;i++)fx.push({x:x+(Math.random()-.5)*.4,y:y-.05,vx:(Math.random()-.5)*(sp||2.4),vy:-Math.random()*1.1,life:.38,r:.1+Math.random()*.1})}
function pick(a){return a[Math.floor(Math.random()*a.length)]}
function laneLink(i,x,dir){var ls=L.links||[],n;for(n=0;n<ls.length;n++){var q=ls[n];if(x<q.x0||x>q.x1)continue;if(q.down){if(dir>0&&q.a===i)return q.b}else if(dir<0&&q.a===i)return q.b;else if(dir>0&&q.b===i)return q.a}return null}
function need(){return /[?&]nokeys=1/.test(location.search)?0:Math.min(L.need||0,S.keyT||0)}
function feed(p){people.forEach(function(o){if(o.k==='P'&&Math.abs(o.y-p.y)<.5&&Math.abs(o.x-p.x)<6.2)o.fed=true});P.plateN=(P.plateN||1)-1;pops.push({x:p.x,y:p.y-1.2,life:.6,big:true});say(pick((L.lines.bite)||['Ooh, lovely.']),p.x,p.y-2.6);if(P.plateN<=0){P.plate=false;info('THE PLATE IS EMPTY','They have eaten the lot. Anyone you fed will still let you past.')}}
function hurt(why,from){if(P.inv>0||S.mode!=='play')return;if(P.plate&&why==='P')return;if(P.plate&&why!=='fell'){P.plate=false;items.forEach(function(q){if(q.k==='f')q.got=false});P.inv=1.3;pops.push({x:P.x,y:P.y-1,life:.6,big:true});say('Your plate!',P.x,P.y-2.7);info('YOU DROPPED THE PLATE','It only works on people standing still. That one was moving. There are more where you found it.');return}if(P.shield&&why!=='fell'){P.shield=false;P.inv=1.3;P.callT=1.3;say(L.lines.shield?L.lines.shield[0]:'Sorry, on a call.',P.x,P.y-2.7);pops.push({x:P.x,y:P.y-1,life:.6,big:true});info('THE PHONE CALL SAVED YOU','That was your free pass. It is used up now.');return}S.why=why;S.batt-=.25;S.hits++;S.gyAt=T;S.gyLv=Math.max(1,Math.round((1-S.batt)/.25));P.cringeT=.6;S.freeze=calm?0:.09;S.shake=.35;sfx('hurt');puff(P.x,P.y-.8,6,5);P.inv=1.6;P.hood=false;P.vy=-8;P.vx=(from!=null&&from>P.x?-1:1)*5;P.ground=false;
 if(S.batt<=.001)flat()}
function card(h,p,sm,b){$('pgsheet').hidden=true;$('pgch').textContent=h;$('pgcp').textContent=p;$('pgcs').textContent=sm;$('pgcb').textContent=b;$('pgintro').hidden=true;$('pgend').hidden=false;$('pgcard').hidden=false;menu();$('pgday').hidden=!dayDone();$('pgshare').hidden=true;$('pgre').hidden=!(S.mode==='paused'||S.mode==='lost'||(S.mode==='won'&&LI<LV.length-1));$('pgcb').focus()}
function win(){if(L.home&&S.mode==='play'){S.mode='ending';S.endT=0;P.fadeA=0;sfx('win');return}if(L.laneY&&!calm&&S.mode==='play'){S.mode='reveal';S.revT=0;sfx('win');return}if(S.mode!=='reveal'&&S.mode!=='ending')sfx('win');S.mode='won';P.wave=1;var more=LI<LV.length-1;if(more)unlock(LI+1);
 var bp=Math.round(Math.max(0,S.batt)*100),kp2=S.keyT?S.keys/S.keyT:0,sc=Math.round(kp2*60+Math.max(0,S.batt)*40),g=GRADES.filter(function(q){return sc>=q[0]})[0],st=sc>=90?5:sc>=75?4:sc>=55?3:sc>=35?2:1;best(LI,{sc:sc,st:st,k:S.keys,kt:S.keyT,h:S.hits,n:S.notes,t:Math.round(S.t)});if(L.home&&dayDone()){day();return}
 card(L.home?NAME+' is home.':(more||SOON)?NAME+' made it out of '+L.out+'.':NAME+' is free at last.',more?'':SOON,'',more?'Next: '+LV[LI+1].name:'Play '+L.name+' again');
 var row=function(a,b){return '<tr><th>'+a+'</th><td>'+b+'</td></tr>'},mm=Math.floor(S.t/60),ss=Math.round(S.t%60);
 $('pgsheet').innerHTML='<table class="sheet">'+row('Social battery on leaving',bp+'%')+row('Keys',S.keys+' of '+S.keyT)+row('Conversations endured',S.hits)+row('Do Not Disturb signs',S.notes+' of 3')+row('Time',mm+':'+(ss<10?'0':'')+ss)+'</table><div class="rate"><b>'+g[1]+'</b><div><span>Rating <i>'+'★★★★★'.slice(0,st)+'<span style="display:inline;color:#4a453c;letter-spacing:.1em;font-size:14px">'+'★★★★★'.slice(st)+'</span></i></span><strong>'+g[2]+'</strong></div></div>';$('pgsheet').hidden=false}

// ---- one tick ----
// How hard you are steering, -1 to 1: keys are all or nothing, the thumb pad is gradual.
function steer(){var k=(keys.ArrowRight||keys.d?1:0)-(keys.ArrowLeft||keys.a?1:0);if(k)return k;if(!stick)return 0;var v=stick.v,m=Math.abs(v);return m<.18?0:(v>0?1:-1)*Math.min(1,.35+(m-.18)/.5*.65)}function hoodKey(){return keys.x||keys.Shift||keys.ArrowDown||keys.s||btn.b}function jumpKey(){return keys.z||keys[' ']||keys.ArrowUp||keys.w||btn.a}
function update(dt){if(S.mode!=='play'&&S.mode!=='ready')return;if(look)return;if(S.freeze>0){S.freeze-=dt;return}
 if(L.laneY){if(P.laneT>0)P.laneT-=dt;if(P.lo){var ls=dt*13;P.lo=Math.abs(P.lo)<=ls?0:P.lo-(P.lo>0?ls:-ls);P.walkT+=dt}var lv=(keys.i?-1:0)+(keys.k?1:0);if(!lv&&stick&&Math.abs(stick.vy||0)>.7&&Math.abs(stick.v)<.65)lv=stick.vy>0?1:-1;
  var li=P.ground?L.laneY.indexOf(Math.round(P.y*100)/100):-1,upL=li<0?null:laneLink(li,P.x,-1),dnL=li<0?null:laneLink(li,P.x,1);S.canUp=!!upL;S.canDn=!!dnL;
  if(lv&&li>=0&&!(P.laneT>0)&&S.mode==='play'){var to=lv<0?upL:dnL;if(to!=null){var ty=L.laneY[to];P.lo=P.y-ty;P.y=ty;P.vy=0;P.vx=0;P.laneT=1.1;P.safe=[P.x,P.y]}}if(P.lo){keys.ArrowLeft=keys.ArrowRight=keys.a=keys.d=0;P.vx=0}}
 movers.forEach(function(m){if(m.sw){var ox=m.x,sa=Math.sin((S.t+m.ph)*6.2832/m.per);m.x=m.cx+m.amp*sa;m.y=m.cy-Math.abs(sa)*.5;if(P.on===m){P.x+=m.x-ox;P.y=m.y}return}if(m.wait>0){m.wait-=dt;return}var dx=m.v*dt;m.x+=dx;if(P.on===m)P.x+=dx;if((m.v>0&&m.x>=m.x1)||(m.v<0&&m.x<=m.x0)){m.x=m.v>0?m.x1:m.x0;m.v=-m.v;m.wait=1.4}});P.on=null;
 var sv=steer(),d=sv>0?1:sv<0?-1:0;if(S.mode==='ready'&&(d||jumpQ>0||hoodKey()))S.mode='play';if(S.mode==='play')S.t+=dt;if(L.tannoy){S.tanT=(S.tanT==null?9:S.tanT)+dt;if(S.tanT>11){S.tanT=0;sfx('quiet');say('BING BONG. '+pick(L.tannoy),cam+vw/2,camY+2.2)}}if(L.rain){var rn=(S.t%50)>22;if(rn&&!S.raining){if(!S.seenR){S.seenR=true;info('IT’S RAINING','Anyone standing under an umbrella can’t see you. Walkers can still walk into you. The pavement is slippery.')}}S.raining=rn;S.wet=Math.max(0,Math.min(1,(S.wet||0)+(rn?dt:-dt)/1.5));}else S.wet=0;
 if(P.inv>0)P.inv-=dt;if(P.phones>0)P.phones-=dt;if(P.fast>0)P.fast-=dt;if(P.cool>0)P.cool-=dt;if(jumpQ>0)jumpQ-=dt;
 // Hood Up: on the ground, while B is held and there is hood left
 var want=hoodKey()&&P.ground&&P.cool<=0&&P.hoodT>0&&S.mode==='play';
 if(want){if(!P.hood)sfx('hood');P.hood=true;P.hoodT-=dt;if(P.hoodT<=0){P.hood=false;P.cool=1.5}}else{if(P.hood)P.cool=Math.max(P.cool,.4);P.hood=false;if(!hoodKey())P.hoodT=Math.min(HOODMAX,P.hoodT+dt*1.2)}
 if(P.hood)sv*=.27;if(P.ground&&sv===0&&Math.abs(P.vx)>4.5&&!(P.skidT>0))P.skidT=.3;if(P.skidT>0)P.skidT-=dt;if(P.callT>0)P.callT-=dt;if(P.cringeT>0)P.cringeT-=dt;if(P.wetT>0)P.wetT-=dt;P.hoodW=P.hood?(P.hoodW||0)+Math.abs(P.vx)*dt:0;
 // running
 if(jumpKey()&&!P.jk)P.jT=0;P.jk=!!jumpKey();P.jT+=dt;
 var tv=sv*RUN*(P.fast>0?1.45:1),ac=(P.ground?ACC*(S.wet>.5?.4:1):AIR)*dt;if(P.vx<tv)P.vx=Math.min(tv,P.vx+ac);else if(P.vx>tv)P.vx=Math.max(tv,P.vx-ac);if(P.fling>0){P.fling-=dt;P.vx=13;P.f=1}if(d)P.f=d;   // quicker to turn in the air than on the carpet
 // jumping, with a little forgiveness either side of an edge
 if(P.ground)P.coy=.1;else P.coy-=dt;
 if(S.boss)bossStep(dt);
 if(jumpQ>0&&P.coy>0&&!P.hood){P.vy=-JUMP;P.ground=false;P.coy=0;jumpQ=0;P.sq=1;sfx('jump');puff(P.x,P.y,3)}
 if(P.vy>=0)P.sprung=false;if(!jumpKey()&&!P.sprung&&P.vy<-6)P.vy=-6;   // letting go of A cuts a jump short (but not a bounce)
 P.vy=Math.min(FALLMAX,P.vy+GRAV*dt);P.float=P.brolly&&!P.ground&&jumpKey()&&P.vy>0;if(P.float)P.vy=Math.min(P.vy,3.4);
 if(L.ladder){var ld=L.ladder,upK=jumpKey()||keys.i||(stick&&(stick.vy||0)<-.6);P.lad=Math.abs(P.x-ld.x)<1.35&&P.y<=ld.y0+.05&&P.y>ld.y1+.04&&upK&&!P.hood;if(P.lad){P.vy=-6.5;P.vx=0;if(P.y-6.5*dt<=ld.y1+.04){P.y=ld.y1;P.vy=0}P.x+=(ld.x-P.x)*Math.min(1,dt*12);P.float=false;P.peak=P.y}}
 if(P.ground)P.lift=2.5;if(P.balloons&&!P.ground){if(jumpKey()&&P.lift>0&&P.vy>-2.6){P.vy=Math.max(-2.4,P.vy-70*dt);P.lift-=dt}else if(P.vy>2.6)P.vy=2.6}
 // move sideways, then up or down, stopping at anything solid
 var nx=P.x+P.vx*dt,top=P.y-HH,ys=[Math.floor(top+.05),Math.floor(P.y-HH/2),Math.floor(P.y-.05)],i;
 if(P.vx>0){for(i=0;i<3;i++)if(solid(Math.floor(nx+HW),ys[i])){nx=Math.floor(nx+HW)-HW-.001;P.vx=0;break}}
 else if(P.vx<0){for(i=0;i<3;i++)if(solid(Math.floor(nx-HW),ys[i])){nx=Math.floor(nx-HW)+1+HW+.001;P.vx=0;break}}
 P.x=nx;var ny=P.y+P.vy*dt,xa=Math.floor(P.x-HW+.02),xb=Math.floor(P.x+HW-.02),wasGround=P.ground;P.ground=false;
 if(P.vy>=0){for(i=xa;i<=xb;i++){var ty=Math.floor(ny),c=tile(i,ty);
   if((solid(i,ty)||(c==='='&&P.y<=ty+.02))&&P.y<=ty+.02+Math.max(0,P.vy*dt)){ny=ty;P.vy=0;P.ground=true;break}}}
 else{for(i=xa;i<=xb;i++)if(solid(i,Math.floor(ny-HH))){ny=Math.floor(ny-HH)+1+HH+.001;P.vy=0;break}}
 movers.forEach(function(m){if(P.vy>=0&&P.y<=m.y+.08&&ny>=m.y&&Math.abs(P.x-m.x)<m.w/2+.1){ny=m.y;P.vy=0;P.ground=true;P.on=m}});
 if(P.stairT>0)P.stairT-=dt;(L.stairs||[]).forEach(function(st){if(P.vy<0||P.x<Math.min(st.x0,st.x1)||P.x>Math.max(st.x0,st.x1))return;var ly=stairY(st,P.x),up=st.x1>st.x0?1:-1,on=P.stairT>0,foot=wasGround&&Math.abs(P.x-st.x0)<.7&&Math.abs(P.y-st.y0)<.35&&P.vx*up>=0,top=wasGround&&Math.abs(P.x-st.x1)<.7&&Math.abs(P.y-st.y1)<.35;
  if(on?(P.y<=ly+.55&&ny>=ly-.55):(foot||top||(P.y<=ly+.05&&ny>=ly))){ny=ly;P.vy=0;P.ground=true;P.stairT=.12}});
 P.y=ny;if(P.float||P.peak==null)P.peak=P.y;if(!P.ground)P.peak=Math.min(P.peak,P.y);else{var drop=P.y-P.peak;P.peak=P.y;if(L.fallMax&&drop>L.fallMax&&S.mode==='play'){S.why='drop';S.hits++;S.batt=0;say('That was a long way down.',P.x,P.y-2.6);flat();return}}
 P.idleT=(S.mode==='play'&&P.ground&&Math.abs(P.vx)<.2&&!P.hood&&!jumpKey()&&!P.slide)?(P.idleT||0)+dt:0;
 if(P.ground&&Math.abs(P.vx)>.5)P.walkT+=dt;if(P.landT>0)P.landT-=dt;if(P.ground&&!wasGround&&P.fell>6)P.landT=.12;if(P.ground&&!wasGround&&P.fell>3){P.sq=-Math.min(1,P.fell/14);sfx('land');puff(P.x,P.y,P.fell>10?7:4,P.fell>10?4:2.4)}P.sq=(P.sq||0)*(1-Math.min(1,dt*9));if(P.ground&&Math.abs(P.vx)>2){P.stepT=(P.stepT||0)+dt*Math.abs(P.vx)/5.6;if(P.stepT>.24){P.stepT=0;sfx('step');if(Math.abs(P.vx)>7)puff(P.x-P.f*.2,P.y,1,1)}}P.fell=P.ground?0:Math.max(P.fell||0,P.vy);
 // an office chair: step or land on it and up you go
 if(P.ground){P.bn=0;P.topY=P.y}else P.topY=Math.min(P.topY==null?P.y:P.topY,P.y);var byy=Math.floor(P.y-.01),bt=tile(Math.floor(P.x),byy),cano=bt==='~'&&P.topY<byy+.05&&P.y>=byy+.02;if(P.vy>=0&&((bt==='B'&&P.y>=byy+.35)||cano)){var good=!!jumpKey();P.bn=good?Math.min(2,P.bn+1):0;   // no timing: hold A and each bounce goes higher; let go to settle
  P.vy=(cano?[-22.5,-27.5,-31.5]:[-18,-26.5,-31.5])[P.bn];P.y=byy+(cano?.02:.35);P.topY=P.y-.1;P.peak=P.y;P.sprung=true;P.ground=false;P.coy=0;jumpQ=0;P.hood=false;P.sq=1;sfx('boing');pops.push({x:P.x,y:P.y,life:.5,big:P.bn>0});if(P.bn===2)say('BOING!',P.x,P.y-2.4)}
 if(!P.slide&&P.ground&&sv>0)(L.slides||[]).forEach(function(sl){if(Math.abs(P.x-sl.x0)<.45&&Math.abs(P.y-sl.y0)<.2)P.slide={s:sl,u:0}});
 if(P.slide){var sl2=P.slide.s;P.slide.v=Math.min(17,(P.slide.v||5)+26*dt);P.slide.u+=dt*P.slide.v/Math.hypot(sl2.x1-sl2.x0,sl2.y1-sl2.y0);var su=Math.min(1,P.slide.u);P.x=sl2.x0+(sl2.x1-sl2.x0)*su;P.y=sl2.y0+(sl2.y1-sl2.y0)*su;P.vy=0;P.vx=0;P.f=1;P.ground=true;if(su>=1){P.slide=null;P.fling=.24;P.vx=13;say('WHEEE!',P.x,P.y-2.4)}}
 var onSpin=false;(L.spins||[]).forEach(function(sp){if(P.ground&&Math.abs(P.x-sp.x)<1.3&&Math.abs(P.y-sp.y)<.2)onSpin=true});if(onSpin){P.spinT+=dt;if(P.spinT>.75){P.spinT=0;P.fling=.95;P.vy=-19;P.sprung=true;P.ground=false;P.y-=.05;say('WHEEE!',P.x,P.y-2.4)}}else P.spinT=0;
 var onSee=false;(L.seesaws||[]).forEach(function(se){if(P.ground&&Math.abs(P.x-se.x)<.6&&P.y>MH-2.2)onSee=true});if(onSee){P.seeT+=dt;if(P.seeT>.65){P.seeT=0;S.seeAt=T;say('CANNONBALL!',P.x+3.1,MH-4.2);P.vy=-30;P.sprung=true;P.ground=false;P.y-=.05;pops.push({x:P.x,y:P.y,life:.5,big:true})}}else P.seeT=0;
 var cyy=Math.floor(P.y-.01),onChair=tile(Math.floor(P.x),cyy)==='^'||tile(Math.floor(P.x+.55),cyy)==='^'||tile(Math.floor(P.x-.55),cyy)==='^';if(P.vy>=0&&onChair&&P.y>=cyy+.15){   // generous: brush against it and up you go
  P.vy=-23;P.peak=P.y;P.sprung=true;P.ground=false;P.coy=0;jumpQ=0;P.hood=false;P.sq=1;sfx('boing');puff(P.x,P.y,5,3)}
 if(P.ground&&solid(Math.floor(P.x),Math.floor(P.y+.1))&&solid(Math.floor(P.x-1),Math.floor(P.y+.1))&&solid(Math.floor(P.x+1),Math.floor(P.y+.1)))P.safe=[P.x,P.y];
 if(P.y>MH+2){sfx('fall');S.shake=.3;P.inv=0;S.why='fell';S.batt-=.25;S.hits++;S.gyAt=T;S.gyLv=Math.max(1,Math.round((1-S.batt)/.25));say(L.lines.pit[0],P.safe[0],P.safe[1]-2.4);P.x=P.safe[0];P.y=P.safe[1];P.vx=P.vy=0;P.inv=1.6;if(family)P.wetT=3.5;if(S.batt<=.001){flat();return}}
 // the crying corner: no way past, over or through until they have their tissues
 if(!S.given){var cr=people.filter(function(q){return q.k==='Y'});if(cr.length){var ccx=(cr[0].x+cr[cr.length-1].x)/2,cfy=cr[0].y,reach=cr.length/2+.65;if(S.cryT>0)S.cryT-=dt;
   var cly=party&&L.stairs?stairY(L.stairs[0],P.x):null;if((cly!=null?(P.y<=cly+.4&&P.y>cly-4.6):(P.y<=cfy+.1&&P.y>cfy-4.8))&&Math.abs(P.x-ccx)<reach){if(P.tissues){S.given=true;P.tissues=false;pops.push({x:ccx,y:cfy-1,life:.6,big:true});say(L.lines.Yok[0],ccx,cfy-2.9);info(L.toll.done,L.toll.doneB)}
    else{P.x=ccx+(P.x<ccx?-reach:reach);P.vx=0;if(!(S.cryT>0)){S.cryT=1.8;say(pick(L.lines.Y),ccx,cfy-2.9);info(L.toll.name,L.toll.block)}}}}}
 // collecting
 items.forEach(function(it){if(it.k==='a'&&!it.got&&it.sway)it.x=it.x0+Math.sin(S.t*1.1+it.x0)*it.sway});
 people.forEach(function(q){if(q.k!=='Q'||q.happy||Math.abs(P.x-q.x)>.95)return;
  if(P.balloons){q.happy=true;P.balloons=false;P.inv=Math.max(P.inv,1.5);S.rollT=Math.min(S.rollT||0,L.roll-5);pops.push({x:q.x,y:q.y-1,life:.6,big:true});say(pick(L.lines.Qok),q.x+1.4,q.y-2.6);info('BALLOONS RETURNED','She is delighted. The family has questions. Keep walking.')}
  else{P.x=q.x+(P.x<q.x?-.95:.95);P.vx=0;if(!(S.cryT>0)){S.cryT=2;say(pick(L.lines.Q),q.x,q.y-1.9);info('A LOST BUNCH OF BALLOONS','Nobody gets past until she has them back. Try the bouncy castle.')}}});if(S.cryT>0&&S.given)S.cryT-=dt;
 items.forEach(function(it){var fly=it.k==='e'&&!P.ground&&((street&&P.y<MH-5.4)||P.balloons);if(it.got||Math.abs(it.x-P.x)>(it.k==='a'?1.15:fly?1.5:.7)||Math.abs(it.y-(P.y-HH/2))>(it.k==='a'?1.4:fly?1.6:1))return;if(it.k==='a'&&P.balloons)return;it.got=true;if(it.k==='g'){S.list=(S.list||0)+1;sfx('power');var gi=L.laneY.indexOf(Math.round(it.y+.5));info(L.list[gi]+': GOT IT',S.list>=L.list.length?'That is everything. The checkouts are at the back, on the right.':(L.list.length-S.list)+' more on the list.');return}
  if(it.k==='e'){S.keys++;S.batt=Math.min(1,S.batt+.004);S.keyPop=.22;sfx('key');fx.push({x:it.x,y:it.y,vx:0,vy:-2.2,life:.3,r:.16});if(S.keys===need()&&need()>0){sfx('power');info('THE WAY OUT IS UNLOCKED','You have '+need()+' keys. There are '+S.keyT+' if you want them all.')}return}sfx(it.k==='o'?'tea':'power');pops.push({x:it.x,y:it.y,life:.6,big:it.k!=='o'});
  if(it.k==='o'){S.tea++;S.batt=Math.min(1,S.batt+.08);S.glow=.5}
  else if(it.k==='N'){S.notes++;S.batt=1;S.glow=.6;info('DO NOT DISTURB','Social battery fully recharged.')}
  else if(it.k==='c'){P.fast=6;info('COFFEE','You run faster for 6 seconds.')}
  else if(it.k==='m'){P.shield=true;info('FAKE PHONE CALL','The next person who catches you lets you go.')}
  else if(it.k==='f'){P.plate=true;P.plateN=2;info('PLATE OF FOOD','People standing about help themselves and let you past. Two groups’ worth. Anyone moving knocks it out of your hands.')}
  else if(it.k==='t'){P.tissues=true;info(L.toll.item,L.toll.got)}
  else if(it.k==='a'){P.balloons=true;info('GOT THEM','You fall slowly now. Hold A and they lift you for a moment.')}
  else if(it.k==='b'){P.baby=8;info('SOMEBODY’S BABY','Everyone coos at the baby and ignores you. For 8 seconds.')}
  else if(it.k==='u'){P.brolly=true;info('UMBRELLA','Hold A while falling to float down gently.')}
  else{P.phones=7;info('HEADPHONES','Nobody can touch you for 7 seconds.')}});
 // a quiet room: a checkpoint, and a breather
 var kx=Math.floor(P.x),ky=Math.floor(P.y-.5);if(S.swT>0)S.swT-=dt;if(tile(kx,ky)==='L'){if(!(S.swT>0)&&!S.onSw){var zz=zoneAt(kx,ky);lit[zz.name]=!lit[zz.name];say(lit[zz.name]?'Lights on. Everyone can see you.':'Lights off. Nobody can see you.',kx+.5,ky-1.4)}S.onSw=true;S.swT=.3}else S.onSw=false;
 if(tile(kx,ky)==='K'&&(!S.cp||S.cp[0]!==kx+.5)){S.cp=[kx+.5,ky+1];S.batt=Math.min(1,S.batt+.25);sfx('quiet');say(L.laneY?'Tucked in behind the tins. Nobody can see you.':'Quiet room. Nobody in here.',kx+.5,ky-1.4)}
 // the door
 var dx=Math.floor(P.x),dy=Math.floor(P.y-.5);if(tile(dx,dy)==='D'||tile(dx,dy+1)==='D'||tile(dx,dy+2)==='D'||tile(dx,dy+3)==='D'){var short=L.list?L.list.length-(S.list||0):0;if(S.keys>=need()&&short<=0){if(L.boss&&!S.bossDone){if(!S.boss){S.boss={n:0,st:'ready',t:0};info('SELF-SERVICE','Stand at the machine and press A to scan. Five things. What could go wrong.')}}else{win();return}}else if(!(S.lockT>0)){S.lockT=3;sfx('lose');if(short>0)info('HAVE YOU FORGOTTEN SOMETHING?','There '+(short>1?'are ':'is ')+short+' more thing'+(short>1?'s':'')+' on your list.');else info('LOCKED','You need '+need()+' keys to get out. You have '+S.keys+'.')}}if(S.lockT>0)S.lockT-=dt;   // through the door, or sailing over the top of it
 // people: standers stand, walkers walk between obstacles, talkers send out speech bubbles
 if(P.baby>0&&L.pram&&Math.abs(P.x-L.pram.x)<.9&&P.y>MH-2.3){P.baby=0;S.pramBaby=true;P.inv=Math.max(P.inv,2);pops.push({x:L.pram.x,y:MH-3,life:.6,big:true});say('Shh. Never happened.',P.x,P.y-2.6);info('BABY RETURNED','Back in the pram. Nobody saw a thing.')}
 if(P.baby>0){P.baby-=dt;if(P.baby<=0)info('THE BABY IS CRYING','You hand it to the nearest adult. You are on your own again.')}
 P.hid=P.ground&&Math.abs(P.vx)<1.2&&tile(Math.floor(P.x),Math.floor(P.y-.5))==='h';if(P.hid&&!S.seenH){S.seenH=true;info((L.hideInfo||['BEHIND THE CURTAIN'])[0],(L.hideInfo||[0,'Stand still here and nobody can see you. It does not use up your hood.'])[1])}
 if(train)seatStep(dt);
 var unseen=P.hid||P.ride||P.laneT>0||P.hood||P.phones>0||P.baby>0||!!P.slide||P.spinT>0||P.fling>0||isDark(zoneAt(P.x,P.y-.5));   // nobody can get at you on a spinning roundabout, or while it flings you
 people.forEach(function(p){p.t+=dt;
  var near=Math.abs(P.y-p.y)<2.2&&Math.abs(P.x-p.x)<7,brol=S.wet>.5&&(p.k==='P'||p.k==='W');if(brol&&p.k==='P')p.f=1;
  var un=(p.k==='C'&&L.torch)?(P.hood||P.phones>0):unseen;
  if(p.k==='C'&&party&&isDark(zoneAt(p.x,p.y-.5))){p.run=0;p.rest=0;p.wind=0;p.lost=true;var gx=p.x+p.f*.5;if(solid(Math.floor(gx),Math.floor(p.y-.5))||tile(Math.floor(gx),Math.floor(p.y-.5))==='w'||!solid(Math.floor(gx),Math.floor(p.y+.1)))p.f=-p.f;else p.x+=p.f*.55*dt}
  else if(p.k==='C'){p.lost=false;if(p.rest>0)p.rest-=dt;else if(p.run>0){p.run-=dt;if(p.run<=0)p.rest=L.chaseRest||2.2}else if(near&&!un&&S.mode==='play'){p.run=L.chaseRun||3.1;p.wind=L.chaseWind||.55;p.f=P.x<p.x?-1:1;say(L.chaseCall||pick(L.lines.C),p.x,p.y-2.5);if(L.chaseCall&&!S.seenC){S.seenC=true;info('THE HOST HAS SPOTTED YOU','He points first, then runs. Jump him, or stand still behind a curtain.')}}
   if(p.wind>0)p.wind-=dt;else if(p.run>0){if(!un)p.f=P.x<p.x?-1:1;var cx2=p.x+p.f*.5;if(!(solid(Math.floor(cx2),Math.floor(p.y-.5))||tile(Math.floor(cx2),Math.floor(p.y-.5))==='w'||!solid(Math.floor(cx2),Math.floor(p.y+.1))))p.x+=p.f*(L.chaseSpeed||3.7)*dt}}
  else if(p.k==='R'){var ra=L.walk||L.aisle,rl=p.lane==null?(p.lane=L.laneY.indexOf(p.y)):p.lane,sp=1.7+(p.i%3)*.45;if(p.lcd>0)p.lcd-=dt;
   if(p.cr){p.cr.t+=dt;var cu=Math.min(1,p.cr.t/p.cr.d);p.y=p.cr.y0+(p.cr.y1-p.cr.y0)*cu;if(cu>=1){p.lane=p.cr.to;p.y=L.laneY[p.lane];p.cr=null;p.lcd=2.5;if(p.x>=ra[1]-.2)p.f=-1;else if(p.x<=ra[0]+.2)p.f=1;else if(Math.random()<.5)p.f=-p.f}}
   else{var ox=p.x;p.x+=p.f*sp*dt;var end=p.x<ra[0]||p.x>ra[1],opts=[],gapNow=false;if(end)p.x=Math.max(ra[0],Math.min(ra[1],p.x));
    (L.links||[]).forEach(function(q){if(q.down||(q.a!==rl&&q.b!==rl))return;var mid=(q.x0+q.x1)/2,to=q.a===rl?q.b:q.a;if(end&&p.x>=q.x0-.6&&p.x<=q.x1+.6)opts.push(to);else if(q.gap&&!(p.lcd>0)&&(ox-mid)*(p.x-mid)<=0){gapNow=true;if(Math.random()<.22)opts.push(to)}});
    if(opts.length&&(gapNow||Math.random()<.6)){var to2=pick(opts);p.cr={y0:p.y,y1:L.laneY[to2],to:to2,t:0,d:Math.abs(L.laneY[to2]-p.y)/5.5}}else if(end)p.f=-p.f}}
  else if(p.k==='W'||p.k==='J'){var ax=p.x+p.f*.5,blocked=solid(Math.floor(ax),Math.floor(p.y-.5))||'^w'.indexOf(tile(Math.floor(ax),Math.floor(p.y-.5)))>=0||!solid(Math.floor(ax),Math.floor(p.y+.1))||people.some(function(o){return o!==p&&Math.abs(o.y-p.y)<.5&&Math.abs(o.x-ax)<.5});if(blocked)p.f=-p.f;else p.x+=p.f*(p.k==='J'?(L.kidSpeed||3):(L.walkSpeed||2.1))*dt}
  else if(p.k==='V'){var vp=p.t%6.4;p.on=vp<2.4||(vp>=3.2&&vp<5.6);p.f=vp<2.8?-1:vp<6?1:-1;var vd=(P.x-p.x)*p.f;if(Math.abs(P.x-p.x)<10&&!S.seenV){S.seenV=true;info('THE VIDEO CAMERA','Stay out of the beam. Hood up as it passes, or be up high.')}
   if(p.on&&!unseen&&S.mode==='play'&&vd>.7&&vd<6&&P.y>p.y-2.7&&P.y<p.y+.3){if(P.inv<=0)say(pick(L.lines.V),p.x,p.y-2.6);hurt('V',p.x)}}
  else if(p.k==='Z'){var zd=P.x-p.x;p.walk=false;if(S.mode==='play'&&!unseen&&Math.abs(zd)<11&&Math.abs(zd)>.3&&Math.abs(P.y-p.y)<9){p.f=zd>0?1:-1;var zx=p.x+p.f*.6;if(Math.abs(zx-p.home)<13&&!solid(Math.floor(zx),Math.floor(p.y-.5))&&solid(Math.floor(zx),Math.floor(p.y+.1))&&!people.some(function(o){return o!==p&&Math.abs(o.y-p.y)<.5&&Math.abs(o.x-zx)<.7})){p.x+=p.f*1.5*dt;p.walk=true}
    if(!S.seenZ){S.seenZ=true;info('AUNTIE WANTS A KISS','She is slow, but she will not stop. Jump over her, or lose her.')}p.q=(p.q||3)+dt;if(p.q>4){p.q=0;say(pick(L.lines.Z),p.x,p.y-2.6)}}}
  else if(p.k==='A'){var ae=p.x+p.f*2.9,ay=Math.floor(p.y-.5);if(solid(Math.floor(ae),ay)||tile(Math.floor(ae),ay)==='w'||!solid(Math.floor(ae),Math.floor(p.y+.1)))p.f=-p.f;else p.x+=p.f*2*dt;
   if(!unseen&&S.mode==='play'&&Math.abs(P.x-p.x)<2.7&&P.y>p.y-1.9&&P.y-HH<p.y){if(P.inv<=0)say(pick(L.lines.A),p.x,p.y-2.6);hurt('A',p.x)}
   if(Math.abs(P.x-p.x)<9&&Math.abs(P.y-p.y)<3&&!S.seenA){S.seenA=true;info('THE CONGA LINE','Jump the whole line, or put your hood up and let it go past.')}}
  else if(p.k==='M'){p.a=1.5708+2.1*Math.sin(p.t*.63);p.f=Math.cos(p.a)<0?-1:1;if(S.callT>0)S.callT-=dt;var mdx=P.x-p.x,mdy=(P.y-.9)-(p.y-1.5),md=Math.sqrt(mdx*mdx+mdy*mdy),mda=Math.atan2(-mdy,mdx)-p.a;while(mda>3.1416)mda-=6.2832;while(mda<-3.1416)mda+=6.2832;
   if(md<16&&!S.seenM){S.seenM=true;info('THE MEGAPHONE','It sweeps round like a searchlight. If it lands on you, everyone nearby comes over. Go when it points away.')}
   if(!unseen&&S.mode==='play'&&!(S.callT>0)&&md>1&&md<11&&Math.abs(mda)<.26){S.callT=4.5;say(pick(L.lines.M),p.x,p.y-3);people.forEach(function(o){if(o.k==='P'&&Math.abs(o.x-p.x)<16)o.chase=4})}}
  else if(p.k==='P'&&p.chase>0){p.chase-=dt;var cdx=P.x-p.x;p.walk=false;if(Math.abs(cdx)>.3){p.f=cdx>0?1:-1;var cfx=p.x+p.f*.5;if(!solid(Math.floor(cfx),Math.floor(p.y-.5))&&solid(Math.floor(cfx),Math.floor(p.y+.1))){p.x+=p.f*1.7*dt;p.walk=true}}}
  else if(p.k==='X'){p.fixed=true;if(p.flash>0)p.flash-=dt;var fe=L.flashEvery||3.4;p.fe=fe;if(p.t>fe){p.t=0;p.flash=.3;var fd=(P.x-p.x)*p.f;if(!unseen&&S.mode==='play'&&fd>0&&fd<3.6&&Math.abs(P.y-p.y)<2.2){say(pick(L.lines.X),p.x,p.y-2.6);hurt('X',p.x)}}}
  else if(p.k==='P'&&p.follow&&S.mode==='play'){var fdx=P.x-p.x;if(Math.abs(P.y-p.y)<3&&Math.abs(fdx)>.4&&!unseen){p.f=fdx>0?1:-1;var fx=p.x+p.f*.5;if(!solid(Math.floor(fx),Math.floor(p.y-.5))&&solid(Math.floor(fx),Math.floor(p.y+.1)))p.x+=p.f*1.2*dt}p.q=(p.q||0)+dt;if(p.q>4.5&&Math.abs(fdx)<9){p.q=0;say(p.line,p.x,p.y-2.5)}}
  else if(p.k!=='G'&&!p.fixed&&!brol&&Math.abs(P.x-p.x)<9&&Math.abs(P.y-p.y)<3)p.f=P.x<p.x?-1:1;
  if(p.k==='P'&&L.reach&&!p.fed&&p.x>16){var rp=p.t%3.4;p.reach=rp>2.6?2:rp>2?1:0;var rd=(P.x-p.x)*p.f;if(p.reach===2&&!unseen&&S.mode==='play'&&rd>.5&&rd<1.75&&P.ground&&P.y>p.y-1.2&&P.y<p.y+.3){if(P.plate)feed(p);else{if(P.inv<=0)say(pick(L.lines.reach),p.x,p.y-2.6);hurt('P',p.x)}}}else p.reach=0;
  if(L.chat&&S.mode==='play'&&L.chat[p.k]&&!(S.boss&&p.k==='T')&&!(p.gone>0)&&Math.abs(P.x-p.x)<12&&Math.abs(P.y-p.y)<(L.laneY?1:6)){p.ct=(p.ct==null?.15+Math.random()*.7:p.ct)-dt;if(p.ct<=0){p.ct=2.6+Math.random()*2.6;say(pick(L.chat[p.k]),p.x,p.y-2.9)}}
  if(p.k==='T'&&!S.boss&&p.t>(L.talkEvery||2)&&Math.abs(P.x-p.x)<14&&Math.abs(P.y-p.y)<3){p.t=0;sfx('blip');bubbles.push({x:p.x+p.f*.6,y:p.y-.75,f:p.f,life:2.6,line:pick(L.lines.T)})}
  var small=p.k==='G'||p.k==='J',px2=p.k==='R'&&[1,1,1,0,0,0,1][p.rv!=null?p.rv:p.i%4]?p.x+p.f*.55:p.x,pw2=p.k==='R'?.85:small?.42:.62;if(!(p.gone>0)&&!p.go&&p.k!=='Y'&&p.k!=='Q'&&p.k!=='M'&&p.k!=='V'&&p.k!=='A'&&!un&&Math.abs(P.x-px2)<pw2&&P.y>p.y-(small?.8:1.95)&&P.y-HH<p.y){if(brol&&(p.k==='P'||(P.x-p.x)*p.f<.15))return;if(p.k==='P'&&(p.fed||P.plate)){if(!p.fed)feed(p);return}if(P.inv<=0){if(!p.line)p.line=pick(L.lines[p.k]);say(L.follow?p.line:pick(L.lines[p.k]),p.x,p.y-2.5);if(L.follow&&p.k==='P'&&!p.follow){p.follow=true;p.fixed=true;info('A RELATIVE IS FOLLOWING YOU','They will keep asking. Keep moving, or put your hood up.')}}hurt(p.k,p.x)}});
 if(L.roll&&S.mode==='play'){var mm=null;people.forEach(function(p){if(p.k==='M'&&Math.abs(p.x-P.x)<24&&(!mm||Math.abs(p.x-P.x)<Math.abs(mm.x-P.x)))mm=p});if(S.rollF>0)S.rollF-=dt;
  if(!mm){S.rollT=0;S.rollW=false}else{S.rollT=(S.rollT||0)+dt;mm.f=P.x<mm.x?-1:1;if(S.rollT>L.roll-1.8&&!S.rollW){S.rollW=true;if(!S.seenM){S.seenM=true;info('ROLL CALL','When the megaphone goes off, have your hood up or be off the ground.')}}
   if(S.rollT>=L.roll){S.rollT=0;S.rollW=false;S.rollF=.7;say('HAS ANYONE SEEN '+NAME.toUpperCase()+'?',mm.x,mm.y-2.7);if(!unseen&&P.ground&&tile(kx,ky)!=='K'){say(pick(L.lines.M),P.x,P.y-2.7);hurt('M',mm.x)}}}}
 if(party&&L.host&&S.mode==='play')partyStep(dt,unseen);
 if(train&&S.mode==='play')trainStep(dt);
 if(L.home&&S.mode==='play')homeStep(dt);
 if(L.stops&&S.mode==='play'){var BU=S.bus||(S.bus={st:'off',x:-99,v:0}),stp=L.stops[0],atStop=P.x>stp.x-1.3&&P.x<stp.x+2.1&&P.y>MH-4.6&&!P.ride;if(!S.seenBus&&P.x>stp.x-9&&P.x<stp.x+3){S.seenBus=true;info('BUS STOP','Stand in the yellow box and the bus will come. The queue will chat to you unless your hood is up (hold B) or it is raining.')}
  if(BU.st==='off'){if(atStop){BU.st='in';BU.x=stp.x-24}}
  else if(BU.st==='in'){var bd2=stp.x-BU.x;BU.x=Math.min(stp.x,BU.x+13*Math.min(1,.18+bd2/5)*dt);if(BU.x>=stp.x-.02){BU.x=stp.x;BU.st='board';BU.t=6;sfx('hood')}}
  else if(BU.st==='board'){BU.t-=dt;if(BU.t<5.6&&atStop&&P.ground){BU.st='ride';BU.v=0;P.ride=true;P.hood=false;P.fadeA=0;sfx('power')}else if(BU.t<=0){BU.st='out';BU.v=0}}
  else if(BU.st==='ride'){var left=stp.to-BU.x;BU.v=Math.min(13,BU.v+14*dt,2+left*2.4);BU.x=Math.min(stp.to,BU.x+BU.v*dt);P.x=BU.x;P.y=MH-2;P.vx=P.vy=0;P.ground=true;jumpQ=0;if(BU.x>=stp.to-.02){BU.st='drop';BU.t=.5}}
  else if(BU.st==='drop'){BU.t-=dt;P.x=BU.x;P.y=MH-2;P.vx=P.vy=0;jumpQ=0;if(BU.t<=0){P.ride=false;P.fadeA=null;P.inv=Math.max(P.inv,.8);P.safe=[P.x,P.y];BU.st='out';BU.v=0;say('Thank you, driver.',P.x,P.y-2.6)}}
  else if(BU.st==='out'){BU.v=Math.min(13,BU.v+10*dt);BU.x+=BU.v*dt;if(BU.x>cam+vw+12)BU.st='off'}
  var qp=null;if(!unseen&&!(S.wet>.5)&&P.ground&&P.y>MH-2.2)people.forEach(function(p){if(p.k==='P'&&p.x>stp.x-4.6&&p.x<stp.x&&(atStop||Math.abs(P.x-p.x)<2.2)&&(!qp||p.x>qp.x))qp=p});
  if(qp){S.qT=(S.qT||0)+dt;if(S.qT>.3)say('The queue has spotted you. Hood up!',P.x,P.y-2.9);if(S.qT>1.6){S.qT=-1.2;if(P.inv<=0)say(pick(L.lines.queue),qp.x,qp.y-2.5);hurt('P',qp.x)}}else S.qT=0}
 bikes.forEach(function(b){b.t+=dt;if(b.x===null){if(b.t>=b.every){b.x=Math.min(Math.max(b.x1+7,cam+vw+2),b.x1+32);b.t=0;b.rung=false}}else{b.x-=11*dt;if(!b.rung&&b.x<cam+vw+13){b.rung=true;tone(1568,1568,.09,'sine',.09);tone(1568,1568,.12,'sine',.09,.16)}if(b.x<Math.max(Math.min(b.x0-7,cam-2),b.x0-32))b.x=null;   /* they ride in from off the screen and out the other side, not out of thin air */
   else if(!unseen&&b.x>b.x0-.5&&b.x<b.x1+.5&&Math.abs(b.x-P.x)<.75&&P.y>MH-2-.6&&P.y<=MH-2+.1){if(P.inv<=0)say(pick(L.lines.bike),P.x,P.y-2.6);hurt('bike',b.x)}}});
 if(L.builders&&S.mode==='play'){var BD=L.builders,bph;BD.t=(BD.t||0)+dt;bph=BD.t%5;if(bph<3.2)BD.on=false;else if(!BD.on){BD.on=true;BD.hit=false;if(Math.abs(P.x-BD.a)<15){sfx('blip');say(pick(BD.lines),BD.a+.4,BD.y-2.6)}}if(BD.on&&!BD.hit&&!unseen&&P.x>BD.x0-.2&&P.x<BD.x1+.2&&P.y<BD.y+.3&&P.y>BD.y-3){BD.hit=true;hurt('T',BD.a)}}
 bubbles=bubbles.filter(function(b){b.x+=b.f*4.4*dt;b.life-=dt;if(solid(Math.floor(b.x),Math.floor(b.y))||(party&&L.doors&&L.doors.indexOf(Math.floor(b.x))>=0))b.life=0;
  if(!unseen&&b.life>0&&Math.abs(b.x-P.x)<.62&&b.y>P.y-HH&&b.y<P.y){if(P.inv<=0)say(b.line,P.x,P.y-2.6);hurt('bubble',b.x);b.life=0}return b.life>0});
 fx=fx.filter(function(q){q.life-=dt;q.x+=q.vx*dt;q.y+=q.vy*dt;q.vy+=1.5*dt;return q.life>0});
 says=says.filter(function(s){s.life-=dt;return s.life>0});pops=pops.filter(function(q){q.life-=dt;return q.life>0});if(S.zoneT>0)S.zoneT-=dt;if(S.info&&(S.info.t-=dt)<=0)S.info=null;if(S.glow>0)S.glow-=dt}

function isDark(z){return !!z.dark&&!lit[z.name]}
function zoneAt(x,y){var u2=L.upstairs,zi;if(party||L.laneY){for(zi=0;zi<L.zones.length;zi++){var q=L.zones[zi];if(x>=q.x0&&x<q.x1&&y>=q.y0&&y<q.y1+2)return q}return L.zones[0]}if(u2&&y<10.5&&x>=u2.x0&&x<u2.x1)return u2;for(var i=0;i<L.zones.length;i++)if(x<L.zones[i].x1)return L.zones[i];return L.zones[L.zones.length-1]}
// ---- painting: flat colours and chunky outlines ----
var W=0,H=0,u=30,vw=13,sceneH=0,sceneY=0,dpr=1,cam=0,camY=0,tall=false,PAD={};
function lay(){W=box.clientWidth;H=box.clientHeight;dpr=Math.min(3,window.devicePixelRatio||1);cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);tall=H>W;
 u=tall?Math.min(W/12,H*.58/VIEW):Math.min(H/VIEW,W/14);sceneH=VIEW*u;sceneY=tall?0:Math.max(0,(H-sceneH)/2);vw=W/u;
 var r=tall?Math.min(44,W*.11):Math.min(46,H*.11);if(tall){var y0=sceneH,h=H-sceneH,cy=y0+Math.min(h*.34,h/2);PAD={s:{x:W*.24,y:cy,r:r*1.25},b:{x:W*.86-r*2.3,y:cy+r*.55,r:r},a:{x:W*.86,y:cy-r*.55,r:r}}}
 else{var by=H-Math.max(96,H*.2);PAD={s:{x:Math.max(86,W*.1),y:by,r:r*1.25},b:{x:W-Math.max(70,W*.07)-r*2.4,y:by+r*.3,r:r},a:{x:W-Math.max(70,W*.07),y:by-r*.7,r:r}}}}
function ink(w){cx.strokeStyle=INK;cx.lineWidth=w||.08;cx.lineJoin='round';cx.stroke()}
function rr(x,y,w,h,r){cx.beginPath();cx.roundRect(x,y,w,h,r)}
// People, from Barry's flat sheets. Standers come in three kinds; each has an idle pose and a talking one.
function sprite(name,frame,x,y,flip,k){var a=ART[name],im=IMG[name];if(!im.naturalWidth)return;cx.save();cx.translate(x,y);if(flip)cx.scale(-1,1);cx.drawImage(im,frame*a.w,0,a.w,a.h,-a.ax*k,-a.base*k,a.w*k,a.h*k);cx.restore()}
function person(p){if(p.k==='G'){dog(p);return}if(p.k==='Q'){kid(p);return}if(p.k==='Y'){crier(p);return}var PEO=shop?'shop-people':street?'street-people':family?'park-people':party?'party-people':'flat-people',MOV=shop?'shop-movers':(street||family)?'street-movers':'flat-movers',c=cx,k=1/PPT,near=Math.abs(P.x-p.x)<3.2&&Math.abs(P.y-p.y)<2.5;c.fillStyle='rgba(27,27,42,.18)';c.beginPath();c.ellipse(p.x,p.y,.5,.08,0,0,6.2832);c.fill();
 if(p.k==='A'){[2.1,.7,-.7,-2.1].forEach(function(o,i){var ax=p.x+o*p.f,hop=calm?0:Math.abs(Math.sin(T*8+i*1.2))*.1;c.fillStyle='rgba(27,27,42,.18)';c.beginPath();c.ellipse(ax,p.y,.4,.07,0,0,6.2832);c.fill();sprite(train?'train-stag':'party-conga',i*2+(Math.floor(p.t/.28)+i)%2,ax,p.y+.03-hop,p.f<0,k)});return}
 if(p.k==='V'){var vx=p.x+p.f*1.25,vy=p.y-1.72;if(p.on){var vg=c.createLinearGradient(vx,0,vx+p.f*5,0);vg.addColorStop(0,'rgba(255,90,90,.5)');vg.addColorStop(1,'rgba(255,90,90,.08)');c.fillStyle=vg;c.beginPath();c.moveTo(vx,vy);c.lineTo(p.x+p.f*6,p.y-2.7);c.lineTo(p.x+p.f*6,p.y);c.closePath();c.fill()}sprite('park-cast',p.on?0:1,p.x,p.y+.03,p.f<0,k);return}
 if(p.k==='M'){var loud=S.callT>3,ma=p.a||1.57,el=Math.cos(ma)>=0?ma:3.1416-ma,mfr=loud?4:el<-.2?0:el<.4?1:el<1.15?2:3,ox=p.x,oy=p.y-1.5;
  c.fillStyle=loud?'rgba(224,48,58,.3)':'rgba(250,208,12,.26)';c.beginPath();c.moveTo(ox+Math.cos(ma)*1.2,oy-Math.sin(ma)*1.2);c.lineTo(ox+Math.cos(ma+.26)*11,oy-Math.sin(ma+.26)*11);c.lineTo(ox+Math.cos(ma-.26)*11,oy-Math.sin(ma-.26)*11);c.closePath();c.fill();sprite('park-mega',mfr,p.x,p.y+.03,p.f<0,k);return}
 if(p.k==='Z'){sprite('park-cast',p.walk?3+(calm?0:Math.floor(T/.26)%2):2,p.x,p.y+.03,p.f<0,k);if(p.walk){var hx=p.x+p.f*.3,hy=p.y-2.6-(calm?0:Math.abs(Math.sin(T*4))*.12);c.fillStyle='#e0303a';c.beginPath();c.moveTo(hx,hy+.16);c.bezierCurveTo(hx-.26,hy-.02,hx-.12,hy-.22,hx,hy-.08);c.bezierCurveTo(hx+.12,hy-.22,hx+.26,hy-.02,hx,hy+.16);c.fill();ink(.05)}return}
 if(p.k==='J'){sprite(MOV,Math.floor(p.t/.09)%4,p.x,p.y+.03,p.f<0,k*.5);return}
 if(p.k==='X'){sprite(PEO,6,p.x,p.y+.03,p.f<0,k);var cxx=p.x+p.f*.5,cyy2=p.y-1.25;c.fillStyle=INK;rr(cxx-.2,cyy2-.14,.4,.28,.05);c.fill();c.fillStyle='#9fd3ff';c.beginPath();c.arc(cxx+p.f*.12,cyy2,.09,0,6.2832);c.fill();
  var ch=Math.max(0,(p.t-((p.fe||3.4)-1.3))/1.3);if(ch>0&&!(p.flash>0)){c.strokeStyle=YEL;c.lineWidth=.09;c.beginPath();c.arc(cxx,cyy2-.55,.26,-1.57,-1.57+6.283*Math.min(1,ch));c.stroke()}
  if(p.flash>0){var fg=c.createLinearGradient(cxx,0,cxx+p.f*3.6,0);fg.addColorStop(0,'rgba(255,255,255,.95)');fg.addColorStop(1,'rgba(255,255,255,0)');c.fillStyle=fg;c.beginPath();c.moveTo(cxx,cyy2);c.lineTo(cxx+p.f*3.6,cyy2-2.2);c.lineTo(cxx+p.f*3.6,p.y+.05);c.closePath();c.fill()}return}
 if(p.k==='R'){if(p.gone>0)c.globalAlpha=Math.max(.08,Math.min(1,Math.abs(p.gone-.6)/.6));var rv=p.rv!=null?p.rv:p.i%4,rf=Math.floor(p.t/.13)%4;if(rv===0)sprite(MOV,rf,p.x,p.y+.03,p.f<0,k);else if(rv<4)sprite('shop-walkers',(rv-1)*4+rf,p.x,p.y+.03,p.f<0,k);else sprite('shop-walkers2',(rv-4)*4+rf,p.x,p.y+.03,p.f<0,k);c.globalAlpha=1;return}
 if(p.k==='W'&&train){sprite('train-walk',4+(calm?0:Math.floor(p.t/.2)%2),p.x,p.y+.03,p.f<0,k);return}
 if(p.k==='W'){if(party)sprite('party-dancer',Math.floor(p.t/.16)%4,p.x,p.y+.03,p.f<0,k);else if(street&&S.wet>.5)sprite('street-rain',8+Math.floor(p.t/.13)%4,p.x,p.y+.03,p.f<0,k);else sprite(MOV,Math.floor(p.t/.13)%4,p.x,p.y+.03,p.f<0,k)}
 else if(p.k==='C'&&party){sprite('party-host',p.lost?[4,5,4,6,5,7][Math.floor(p.t/.5)%6]:p.wind>0?1:p.run>0?Math.floor(p.t/.1)%3:p.rest>0?3:1,p.x,p.y+.03,p.f<0,k);
  if(p.run>0||p.rest>0){c.fillStyle='#fff';c.beginPath();c.ellipse(p.x,p.y-2.85,.26,.2,0,0,6.2832);c.fill();ink(.06);c.fillStyle='#e0303a';c.font='800 .3px Montserrat,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(p.run>0?'!':'~',p.x,p.y-2.84)}}
 else if(p.k==='C'&&L.home){sprite(p.look==='jog'?'home-jogger':p.look==='lead'?'home-lead':'home-chaser',p.wind>0?1:p.run>0?2+Math.floor(p.t/(p.look==='jog'?.12:.16))%2:p.rest>0?(p.rest<.7?5:4):0,p.x,p.y+.03,p.f<0,k)}
 else if(p.k==='C'&&train){if(p.wind>0)sprite('train-teller',0,p.x,p.y+.03,p.f<0,k);else if(p.run>0)sprite('train-teller',[1,8,6,8,3,9,7,9][Math.floor(p.t/.11)%8],p.x,p.y+.03,p.f<0,k);else if(p.rest>0)sprite('train-teller',5,p.x,p.y+.03,p.f<0,k);else sprite('train-loud',6,p.x,p.y+.03,p.f<0,k)}
 else if(p.k==='C'){sprite(MOV,p.lost?(Math.floor(p.t/.45)%2?5:7):p.wind>0?5:p.run>0?4+Math.floor(p.t/.1)%3:p.rest>0?7:5,p.x,p.y+.03,p.f<0,k);
  if(p.run>0||p.rest>0){c.fillStyle='#fff';c.beginPath();c.ellipse(p.x,p.y-2.45,.26,.2,0,0,6.2832);c.fill();ink(.06);c.fillStyle='#e0303a';c.font='800 .3px Montserrat,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(p.run>0?'!':'~',p.x,p.y-2.44)}}
 else if(p.k==='T'){if(shop)thing('till',(p.hx!=null?p.hx:p.x)+.9,p.y+.02,3.3,false,'shop-things');if(p.sheet==='shop-staff')sprite(p.sheet,p.base+((p.go===1||p.go===3)?(Math.sin(T*15)>0?(p.go===1?3:2):0):p.go===2?(p.caught?1:0):(p.t<.55?1:0)),p.x,p.y+.03,p.f<0,k);else if(p.sheet)sprite(p.sheet,p.base+(p.t<.55?1:0),p.x,p.y+.03,p.f<0,k);else sprite(PEO,p.t<.55?3:2,p.x,p.y+.03,p.f<0,k)}
 else if(street&&S.wet>.5&&p.k==='P'&&p.ps&&!L.home)sprite('street-rain2',p.rs,p.x,p.y+.03,p.f<0,k);
 else if(street&&S.wet>.5&&p.k==='P')sprite('street-rain',p.skin,p.x,p.y+.03,p.f<0,k);
 else{if(train&&p.ps==='train-people'){var so=[.316,.446,.346,.427][p.skin>>1]*(p.f<0?-1:1);c.strokeStyle='#8d939c';c.lineWidth=.06;c.beginPath();c.moveTo(p.x+so,p.y-3.42);c.lineTo(p.x+so,p.y-2.02);c.stroke()}if(L.home&&p.fed&&S.cat&&S.cat.st==='fuss'&&!S.cat.mv)sprite('home-pet',p.skin+(calm?0:Math.floor(T/.5+p.x)%2),p.x,p.y+.03,S.cat.x<p.x,k);else sprite(p.ps||PEO,p.skin+((near&&!p.fed)||p.reach||p.chase>0?1:0),p.x,p.y+.03-(p.chase>0&&p.walk&&!calm?Math.abs(Math.sin(T*8+p.x))*.08:0),p.f<0,k);
  if(p.reach===1){c.fillStyle=YEL;c.beginPath();c.arc(p.x,p.y-2.5,.24,0,6.2832);c.fill();ink(.06);c.fillStyle=INK;c.font='800 .32px Montserrat,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText('!',p.x,p.y-2.48)}
  if(p.reach===2&&!shop&&!p.ps){c.strokeStyle=INK;c.lineWidth=.2;c.lineCap='round';c.beginPath();c.moveTo(p.x+p.f*.3,p.y-1.15);c.lineTo(p.x+p.f*1.25,p.y-1.05);c.stroke();c.strokeStyle='#ffd0a6';c.lineWidth=.11;c.stroke();thing('punch',p.x+p.f*1.4,p.y-.8,.5,false,'party-things')}
  if(p.fed&&!calm){c.fillStyle='#e0303a';c.font='800 .3px Montserrat,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText('♥',p.x,p.y-2.3-Math.abs(Math.sin(T*3+p.x))*.1)}}}
function crier(p){if(train){var c9=cx;c9.fillStyle='rgba(27,27,42,.18)';c9.beginPath();c9.ellipse(p.x,p.y,.5,.08,0,0,6.2832);c9.fill();sprite('train-staff',S.given?2:S.cryT>0?1:0,p.x,p.y+.03,true,1/PPT);return}if(!party){var c0=cx;c0.fillStyle='rgba(27,27,42,.18)';c0.beginPath();c0.ellipse(p.x,p.y,.6,.08,0,0,6.2832);c0.fill();sprite('park-people',S.given?1:0,p.x,p.y+.03,true,1/PPT);return}var c=cx,k=1/PPT,left=!people.some(function(q){return q.k==='Y'&&q.x<p.x-.1});if(!left)return;var mx=p.x+.5;c.fillStyle='rgba(27,27,42,.18)';c.beginPath();c.ellipse(mx,p.y,1,.09,0,0,6.2832);c.fill();
 sprite('party-criers',S.given?2:Math.floor(T/1.7)%2,mx,p.y+.03,false,k);
 if(S.given){var hx2=mx,by2=p.y-2.75-(calm?0:Math.abs(Math.sin(T*3))*.15);c.fillStyle='#e0303a';c.beginPath();c.moveTo(hx2,by2+.16);c.bezierCurveTo(hx2-.26,by2-.02,hx2-.12,by2-.22,hx2,by2-.08);c.bezierCurveTo(hx2+.12,by2-.22,hx2+.26,by2-.02,hx2,by2+.16);c.fill();ink(.05)}}
function tissueBox(x,y,sc){sprite('party-criers',3,x,y,false,sc/PPT)}
function thing(name,x,y,w,flip,sheet){sheet=sheet||'flat-things';var it=ART[sheet].items[name],im=IMG[sheet],k=1/PPT;if(!im.naturalWidth)return;var dw=(w||it.w*k),dh=it.h*k*(w?w/(it.w*k):1);cx.save();cx.translate(x,y);if(flip)cx.scale(-1,1);cx.drawImage(im,it.x,ART[sheet].H-it.h,it.w,it.h,-dw/2,-dh,dw,dh);cx.restore()}
// Background dressing, deliberately pale and outline-free so nobody mistakes it for something to jump on.
var WASH=null;
var SHC={},SHP=0;function shelfCv(im,sd,i,h){var pu=Math.round(u*dpr);if(SHP!==pu){SHC={};SHP=pu}var k=i+'|'+h,cv=SHC[k];if(!cv){var it=sd.items[i];cv=SHC[k]=document.createElement('canvas');cv.width=Math.max(1,Math.round(3.31*pu));cv.height=Math.max(1,Math.round(h*pu));cv.getContext('2d').drawImage(im,it.x,sd.H-it.h,it.w,it.h,0,0,cv.width,cv.height)}return cv}
function washed(im){if(!WASH){WASH=document.createElement('canvas');WASH.width=im.naturalWidth;WASH.height=im.naturalHeight;var w=WASH.getContext('2d');w.drawImage(im,0,0);w.globalCompositeOperation='source-atop';w.fillStyle='rgba(150,205,160,.5)';w.fillRect(0,0,WASH.width,WASH.height)}return WASH}
function backdrop(x,base,kind,tn,sheet){var dc=ART[sheet||'flat-decor'],im=IMG[sheet||'flat-decor'],it=dc.items[kind];if(im&&im.naturalWidth&&it){var k3=1/dc.ppt,solidPic=sheet==='park-decor';if(solidPic)im=washed(im);cx.globalAlpha=solidPic?1:sheet==='shop-decor'?.5:.42;cx.drawImage(im,it.x,dc.H-it.h,it.w,it.h,x+1.7-it.w*k3/2,base-it.h*k3,it.w*k3,it.h*k3);cx.globalAlpha=1}}
function backdropOld(x,base,kind,tn){var c=cx,A=tn[0],B=tn[1],D=tn[2],i,j;
 if(kind>5){backdrop2(x,base,kind,A,B,D);return}
 if(kind===0){c.fillStyle=B;c.fillRect(x,base-1.05,2.6,.16);c.fillRect(x+.15,base-.9,.14,.9);c.fillRect(x+2.3,base-.9,.14,.9);c.fillStyle=D;rr(x+.9,base-1.95,1,.7,.06);c.fill();c.fillRect(x+1.32,base-1.25,.16,.2);c.fillStyle=A;rr(x+.98,base-1.87,.84,.54,.04);c.fill();c.fillStyle=B;rr(x+3,base-1.3,.7,.7,.2);c.fill();c.fillRect(x+3.28,base-.6,.14,.6)}
 else if(kind===1){c.fillStyle=B;rr(x,base-2.1,3.4,2.1,.12);c.fill();c.fillStyle=A;rr(x+.2,base-1.9,1.4,.9,.06);c.fill();rr(x+1.8,base-1.9,1.4,.9,.06);c.fill();c.fillStyle=D;c.fillRect(x+.4,base-1.7,.5,.4);c.fillRect(x+2.1,base-1.6,.7,.3)}
 else if(kind===2){c.fillStyle=D;c.beginPath();c.moveTo(x+.5,base-.7);c.lineTo(x+1.3,base-.7);c.lineTo(x+1.15,base);c.lineTo(x+.65,base);c.closePath();c.fill();c.fillStyle='#cfd3a0';for(var i=0;i<6;i++){c.beginPath();c.ellipse(x+.9+Math.cos(i*1.05+.5)*.55,base-1.5+Math.sin(i*1.05+.5)*.5,.55,.2,i*1.05+.5,0,6.2832);c.fill()}}
 else if(kind===3){c.fillStyle=B;rr(x,base-3.2,2.2,3.2,.08);c.fill();c.fillStyle=A;for(var j=0;j<4;j++)c.fillRect(x+.15,base-3.05+j*.78,1.9,.6);c.fillStyle=D;for(var j2=0;j2<4;j2++)for(var q=0;q<5;q++)c.fillRect(x+.25+q*.36,base-2.95+j2*.78+((q+j2)%3)*.06,.22,.5-((q+j2)%3)*.06)}
 else if(kind===4){c.fillStyle=B;rr(x,base-1.5,1.9,1.5,.1);c.fill();c.fillStyle=D;rr(x+.1,base-1.75,1.7,.3,.08);c.fill();c.fillStyle=A;c.fillRect(x+.3,base-1.1,1.3,.12);c.fillRect(x+.3,base-.7,1.3,.4)}
 else{c.fillStyle='#d6e3e6';rr(x+.2,base-2.1,.7,.8,.25);c.fill();c.fillStyle=A;rr(x+.1,base-1.3,.9,1.3,.08);c.fill();c.fillStyle=D;c.fillRect(x+.4,base-.9,.3,.14)}}
function backdrop2(x,base,kind,A,B,D){var c=cx,i,j;
 if(kind===6){for(i=0;i<3;i++){c.fillStyle=i%2?B:D;rr(x+i*.95,base-2.9,.88,2.9,.06);c.fill();c.fillStyle=A;c.fillRect(x+i*.95+.18,base-2.6,.5,.07);c.fillRect(x+i*.95+.18,base-2.45,.5,.07);c.fillRect(x+i*.95+.62,base-1.5,.08,.3)}}
 else if(kind===7){c.fillStyle=D;c.fillRect(x+.2,base-.25,.12,.25);c.fillRect(x+2.9,base-.25,.12,.25);c.fillRect(x+.2,base-2.9,.1,2.7);c.fillRect(x+2.92,base-2.9,.1,2.7);c.fillStyle='#fbfaf4';rr(x+.3,base-2.8,2.6,1.9,.06);c.fill();c.strokeStyle=D;c.lineWidth=.07;c.stroke();c.strokeStyle=B;c.lineWidth=.06;c.beginPath();c.rect(x+.55,base-2.55,.6,.4);c.rect(x+1.9,base-2.3,.7,.4);c.rect(x+1,base-1.6,.7,.4);c.moveTo(x+1.15,base-2.35);c.lineTo(x+1.9,base-2.1);c.moveTo(x+2.2,base-1.9);c.lineTo(x+1.7,base-1.5);c.stroke()}
 else if(kind===8){c.fillStyle=B;rr(x+.6,base-1.15,2.2,.16,.06);c.fill();c.fillRect(x+1.62,base-1,.16,1);c.fillRect(x+1.2,base-.1,1,.1);c.fillStyle=D;[x+.1,x+2.75].forEach(function(sx){rr(sx,base-.75,.6,.14,.06);c.fill();c.fillRect(sx+.24,base-.62,.12,.62)});c.fillStyle=A;rr(x+1.1,base-1.4,.3,.26,.05);c.fill();rr(x+1.9,base-1.36,.4,.22,.05);c.fill()}
 else if(kind===9){c.fillStyle=D;rr(x+.3,base-3,1.9,3,.1);c.fill();c.fillStyle=A;rr(x+.45,base-2.8,1.15,1.9,.05);c.fill();c.fillStyle=B;for(i=0;i<4;i++)for(j=0;j<3;j++)rr(x+.55+j*.36,base-2.7+i*.45,.26,.32,.04),c.fill();c.fillStyle=A;c.fillRect(x+1.75,base-2.6,.3,.5);c.fillStyle=B;rr(x+.5,base-.7,1.5,.4,.05);c.fill()}
 else if(kind===10){c.fillStyle=B;rr(x,base-1.3,3.4,1.3,.06);c.fill();c.fillStyle=D;c.fillRect(x,base-1.38,3.4,.14);c.fillStyle=A;for(i=0;i<3;i++)rr(x+.15+i*1.1,base-1.1,.95,.95,.05),c.fill();c.fillStyle=D;rr(x+.3,base-2,.9,.6,.06);c.fill();c.fillStyle=A;c.fillRect(x+.38,base-1.92,.55,.44);c.fillStyle=D;rr(x+2.3,base-1.95,.5,.57,.14);c.fill();c.fillRect(x+2.75,base-1.8,.16,.08)}
 else if(kind===11){c.fillStyle=D;rr(x+.1,base-1.5,3.2,1.1,.25);c.fill();c.fillStyle=B;rr(x,base-.95,3.4,.75,.2);c.fill();c.fillStyle=A;rr(x+.35,base-1.05,1.25,.35,.12);c.fill();rr(x+1.8,base-1.05,1.25,.35,.12);c.fill();c.fillStyle=D;c.fillRect(x+.3,base-.2,.16,.2);c.fillRect(x+2.95,base-.2,.16,.2)}
 else{c.fillStyle=B;rr(x,base-1.6,3.4,1.6,.1);c.fill();c.fillStyle=D;c.fillRect(x,base-1.68,3.4,.16);c.fillStyle=A;rr(x+.9,base-1.25,1.6,.6,.08);c.fill();c.fillStyle=D;rr(x+2.2,base-2.3,.9,.6,.05);c.fill();c.fillRect(x+2.58,base-1.72,.14,.1);c.beginPath();c.arc(x+.6,base-1.85,.16,0,6.2832);c.fill()}}
function poster(x,y,n){var c=cx,k=((n%4)+4)%4,bg=['#f6d9c9','#d5e6dc','#dcdcf0','#f3e6b8'][k],fg=['#e59a7a','#7fb59a','#9896cf','#d9b441'][k];c.fillStyle='#fffaf0';rr(x-.85,y,1.7,2.1,.06);c.fill();c.strokeStyle='#cdb98c';c.lineWidth=.06;c.stroke();c.fillStyle=bg;c.fillRect(x-.7,y+.15,1.4,1.45);c.fillStyle=fg;
 if(k===0){c.beginPath();c.moveTo(x,y+.9);c.arc(x,y+.9,.5,-1.57,2.2);c.closePath();c.fill();c.globalAlpha=.45;c.beginPath();c.arc(x,y+.9,.5,0,6.2832);c.fill();c.globalAlpha=1}
 else if(k===1){[.35,.7,.5,1].forEach(function(h,i){c.fillRect(x-.55+i*.3,y+1.5-h,.22,h)})}
 else if(k===2){c.beginPath();c.moveTo(x-.7,y+1.6);c.lineTo(x-.2,y+.7);c.lineTo(x+.1,y+1.2);c.lineTo(x+.35,y+.9);c.lineTo(x+.7,y+1.6);c.closePath();c.fill();c.beginPath();c.arc(x+.4,y+.5,.16,0,6.2832);c.fill()}
 else{c.lineWidth=.09;c.strokeStyle=fg;c.beginPath();c.moveTo(x-.55,y+1.35);c.lineTo(x-.2,y+1);c.lineTo(x+.1,y+1.15);c.lineTo(x+.55,y+.45);c.stroke();c.beginPath();c.moveTo(x+.55,y+.45);c.lineTo(x+.25,y+.5);c.lineTo(x+.5,y+.75);c.closePath();c.fill()}
 c.fillStyle='#cdb98c';c.fillRect(x-.5,y+1.75,1,.07);c.fillRect(x-.35,y+1.9,.7,.05)}
// The high street, in Barry's drawings (stealth-art/src/street-*.png).
function dog(p){var c=cx;c.fillStyle='rgba(27,27,42,.18)';c.beginPath();c.ellipse(p.x,p.y,.42,.07,0,0,6.2832);c.fill();thing('dog',p.x-.12,p.y+.03,null,true,'street-things')}
function partyZone(z,x0,x1){var c=cx,zw=z.x1-z.x0,i;if(z.x1<x0||z.x0>x1)return;c.fillStyle=z.wall;c.fillRect(z.x0,z.y0,zw,z.y1-z.y0+(z.out?2:0));
 if(z.out){for(i=0;i<zw*1.2;i++){var sx=z.x0+((i*37)%(zw*10))/10,sy=1+((i*53)%140)/10;c.fillStyle='rgba(255,255,255,'+(.35+((i*7)%5)*.1)+')';c.fillRect(sx,sy,.08,.08)}c.fillStyle='#f6efe0';c.beginPath();c.arc(z.x0+zw*.6,4,1.1,0,6.2832);c.fill();c.fillStyle=z.wall;c.beginPath();c.arc(z.x0+zw*.6+.45,3.75,1,0,6.2832);c.fill();
  c.fillStyle=z.dado;for(i=Math.floor(z.x0);i<z.x1;i++){c.fillRect(i+.08,z.y1-2.2,.84,2.2);c.beginPath();c.moveTo(i+.08,z.y1-2.2);c.lineTo(i+.5,z.y1-2.6);c.lineTo(i+.92,z.y1-2.2);c.fill()}partyDecor(z,x0,x1);return}
 c.fillStyle=z.dado;c.fillRect(z.x0,z.y1-2.8,zw,2.8);c.fillStyle=z.rail;c.fillRect(z.x0,z.y1-2.88,zw,.12);
 for(i=Math.floor(Math.max(z.x0,x0)/7)*7+2;i<Math.min(z.x1,x1);i+=7){if(i<z.x0+1||i>z.x1-2||solid(i,Math.floor(z.y0+1.4)))continue;c.fillStyle='#fff8dc';c.beginPath();c.moveTo(i-.5,z.y0+.9);c.lineTo(i+.5,z.y0+.9);c.lineTo(i+.3,z.y0+.45);c.lineTo(i-.3,z.y0+.45);c.closePath();c.fill();c.fillStyle='rgba(27,27,42,.5)';c.fillRect(i-.03,z.y0,.06,.45)}
 partyDecor(z,x0,x1)}
function partyDecor(z,x0,x1){var i;if(z.kinds.length)for(i=Math.floor(Math.max(z.x0,x0-5)/5);i*5<Math.min(z.x1,x1);i++){var bx=i*5+1,fy=Math.floor(z.y1);if(bx<z.x0+.3||bx+3.6>z.x1||!solid(Math.floor(bx+1),fy)||!solid(Math.floor(bx+2.5),fy)||solid(Math.floor(bx+1.7),fy-1))continue;backdrop(bx,z.y1,z.kinds[((i*7)%z.kinds.length+z.kinds.length)%z.kinds.length],null,'party-decor')}}
function balloons(x,y,sc){thing('balloons',x,y+.5*sc,1.15*sc,false,'park-things')}
function kid(p){var c=cx,k=1/PPT,fr=calm?0:Math.floor(T/.5+p.x)%2;c.fillStyle='rgba(27,27,42,.18)';c.beginPath();c.ellipse(p.x+2.1,p.y,1.1,.09,0,0,6.2832);c.ellipse(p.x,p.y,.3,.06,0,0,6.2832);c.fill();
 sprite('park-parents',p.happy?1:0,p.x+2.1,p.y+.03,false,k);sprite('park-kid',p.happy?2+fr:(Math.floor(T/.9+p.x)%2),p.x,p.y+.03-(p.happy&&fr===0?.12:0),false,k)}
function pdraw(name,x,y,w,h,flip){var a=ART['park-play'],it=a.items[name],im=IMG['park-play'];if(!im.naturalWidth)return;cx.save();cx.translate(x,y);if(flip)cx.scale(-1,1);cx.drawImage(im,it.x+2,a.H-it.h,it.w-4,it.h,-w/2,-h,w,h);cx.restore()}
function ghosted(x,y){var g=L.ghost||[],i;for(i=0;i<g.length;i++)if(x>=g[i][0]&&x<=g[i][1]&&y>=g[i][2]&&y<=g[i][3])return g[i][4]?1:2;return 0}
function playground(x0,x1){var c=cx,base=MH-2,x,y;
 (L.slides||[]).forEach(function(sl){var w=(sl.x1-sl.x0)/.64,h=(sl.y1-sl.y0)/.673,lx=sl.x0-.33*w;if(lx+w<x0||lx>x1)return;pdraw('slide',lx+w/2,sl.y1+.15,w,h,false)});
 if(L.tree&&L.tree.x>x0-5&&L.tree.x<x1+5){var th=5.4,ty=L.tree.y+th*.45;[-2.36,2.04].forEach(function(o){c.fillStyle=INK;c.fillRect(L.tree.x+o-.06,ty-.4,.44,base-ty+.4);c.fillStyle='#cf7a2a';c.fillRect(L.tree.x+o,ty-.4,.32,base-ty+.4)});pdraw('treehouse',L.tree.x,ty,5.7,th,false)}
 if(L.band&&L.band.x>x0-9&&L.band.x<x1+9){pdraw2('bandstand',L.band.x,L.band.y+8.6*.18,13.4,8.6)}
 (L.spins||[]).forEach(function(sp){if(sp.x<x0-3||sp.x>x1+3)return;pdraw('roundabout',sp.x,base+.05,4.3,2.9,false);if(calm)return;sp.a=(sp.a||0)+(P.spinT>0?.22:.035);for(var i=0;i<8;i++){var q=sp.a+i*.7854,sn=Math.sin(q);if(sn<.12)continue;var mx=sp.x+Math.cos(q)*2.02,my=base-1.02+sn*.4;c.fillStyle='#fff';c.globalAlpha=.9;c.beginPath();c.ellipse(mx,my,.13*sn+.04,.09,0,0,6.2832);c.fill();c.globalAlpha=1;ink(.04)}});
 (L.seesaws||[]).forEach(function(se){if(se.x<x0-4||se.x>x1+4)return;var tip=S.seeAt!=null&&T-S.seeAt<2.4,kx=se.x+3.15,kk=.64/PPT;pdraw('seesaw',se.x+1.5,base+.05,4.3,2.3,!tip);if(tip)sprite('park-cast',5,kx,base-.3,true,1/PPT);else if(P.seeT>0){var su=Math.min(1,P.seeT/.65),top=(L.tree?L.tree.y:base-8)-.2;c.save();c.translate(kx,top+(base-1.7-top)*su*su);c.rotate(calm?0:su*5);sprite('park-cast',5,0,.6,true,1/PPT);c.restore()}});
 movers.forEach(function(m){if(!m.sw||m.cx<x0-5||m.cx>x1+5)return;var fh=5.3,py=base-fh*.9,a=ART['park-play'],it=a.items.swingseat,im=IMG['park-play'];pdraw('swingframe',m.cx,base+.05,5,fh,false);if(!im.naturalWidth)return;
  [-1,1].forEach(function(o){c.lineCap='round';c.strokeStyle=INK;c.lineWidth=.11;c.beginPath();c.moveTo(m.cx+o*.5,py);c.lineTo(m.x+o*.85,m.y+.08);c.stroke();c.strokeStyle='#c9ccd3';c.lineWidth=.05;c.stroke()});
  var sh2=Math.round(it.h*.25);c.drawImage(im,it.x+2,a.H-sh2,it.w-4,sh2,m.x-1.05,m.y-.08,2.1,.48)});
 for(x=Math.max(0,x0);x<Math.min(MW,x1);x++)if(MAP[base-1].charAt(x)==='B'&&MAP[base-1].charAt(x-1)!=='B'){var n=0;while(MAP[base-1].charAt(x+n)==='B')n++;var sq=(P.bn>0&&P.x>x-1&&P.x<x+n+1&&P.y>base-1.4)?.12:0;pdraw('castle',x+n/2,base+.05,n*1.42,3.5-sq,false)}}
function pdraw2(name,x,y,w,h){var a=ART['park-things'],it=a.items[name],im=IMG['park-things'];if(!im.naturalWidth)return;cx.drawImage(im,it.x,a.H-it.h,it.w,it.h,x-w/2,y-h,w,h)}
function babyPic(x,y,sc){thing('baby',x,y+.3*sc,.9*sc,false,'park-things')}
function familyZone(z,x0,x1){var c=cx,zw=z.x1-z.x0,base=MH-2,i;if(z.x1<x0||z.x0>x1)return;c.fillStyle='#bfe6f7';c.fillRect(z.x0,0,zw,MH);
 for(i=Math.floor(Math.max(z.x0,x0)/11)*11;i<Math.min(z.x1,x1);i+=11){if(i<z.x0)continue;c.fillStyle='rgba(255,255,255,.85)';c.beginPath();c.ellipse(i+3,3+(i%3)*.9,1.5,.42,0,0,6.2832);c.ellipse(i+4.1,3.3+(i%3)*.9,1.1,.36,0,0,6.2832);c.fill()}
 c.fillStyle='#5fa552';c.fillRect(z.x0,base-2.6,zw,2.6);for(i=Math.floor(Math.max(z.x0,x0));i<Math.min(z.x1,x1);i++){c.beginPath();c.arc(i+.5,base-2.6,.62,3.1416,6.2832);c.fill()}
 if(z.tent){for(i=Math.floor(Math.max(z.x0,x0));i<Math.min(z.x1,x1);i++){c.fillStyle=i%2?'#fff':'#f2a7b8';c.fillRect(i,base-7,1.01,4.4)}c.fillStyle='#e58aa0';c.fillRect(z.x0,base-7.2,zw,.3)}
 for(i=Math.floor(Math.max(z.x0,x0-5)/5);i*5<Math.min(z.x1,x1);i++){var bx=i*5+1;if(bx<z.x0+.3||bx+3.6>z.x1||!solid(Math.floor(bx+1),base)||!solid(Math.floor(bx+2.5),base)||solid(Math.floor(bx+1.7),base-1))continue;backdrop(bx,base,z.kinds[((i*7)%z.kinds.length+z.kinds.length)%z.kinds.length],null,'park-decor')}}
function platNow(x0,x1){var R=S.tr;if(!R)return null;if(R.stop>0){R.ae=null;R.dd=null;R.d0=R.dist||0;return [-1e9,1e9,0]}if(R.c!=null&&R.c<4.5){if(R.ae==null)R.ae=x0;var of=R.c*R.c/9*11;return [R.ae-2+of,1e9,of]}R.ae=null;if(R.d0!=null){if(R.dd==null)R.dd=x1;var dv=((R.dist||0)-R.d0)*11,e=R.dd+2-dv;if(e<x0-40){R.d0=null;return null}return [-1e9,e,-dv]}return null}
function trainZone(z,x0,x1){var c=cx,zw=z.x1-z.x0,base=MH-2,i;var PL=platNow(x0,x1);if(z===L.zones[0]){c.fillStyle='#000';c.fillRect(0,-4,MW,MH+10)}if(z.x1<x0-2||z.x0>x1+2)return;
 c.fillStyle='#3b4252';c.fillRect(z.x0+.1,base-4.45,zw-.2,.6);c.fillStyle=z.wall;c.fillRect(z.x0+.1,base-3.9,zw-.2,3.9);c.fillStyle=z.dado;c.fillRect(z.x0+.1,base-1.45,zw-.2,1.45);c.fillStyle=z.rail;c.fillRect(z.x0+.1,base-1.52,zw-.2,.09);
 for(i=Math.floor(Math.max(z.x0,x0-4)/4)*4+1.5;i<Math.min(z.x1,x1+1)-3;i+=4){if(i<z.x0+1)continue;art2('train-things','window',i-.1,base-3.3,3.2,1.72);c.save();c.beginPath();c.rect(i+.2,base-3.1,2.6,.75);c.clip();for(var k=0;k<3;k++){var lx=i+3.2-((((S.tr&&S.tr.dist)||0)*(calm?0:11)+k*1.37+i*.61)%3.6);c.fillStyle=k===1?'rgba(255,217,138,.8)':'rgba(255,243,196,.7)';c.fillRect(lx,base-3+k*.22,.45,.05)}c.restore();if(PL){var gt=base-3.1,a0=Math.max(i+.2,PL[0]),a1=Math.min(i+2.8,PL[1]);if(a1>a0){c.save();c.beginPath();c.rect(a0,gt,a1-a0,1.35);c.clip();c.fillStyle='#fde4b0';c.fillRect(i,gt+.29,3,.73);c.fillStyle=INK;c.fillRect(i,gt+.265,3,.04);c.fillStyle='#908e8c';c.fillRect(i,gt+1,3,.22);c.fillStyle='#fdd703';c.fillRect(i,gt+1.2,3,.09);c.fillStyle='#4c4a49';c.fillRect(i,gt+1.28,3,.1);var pim=IMG['train-platform'],pA=ART['train-platform'],pit=pA.items.platform,Hu=2.141,Wu=pit.w/pit.h*Hu,RT=S.tr,snm=String(RT.stop>0||RT.d0!=null&&!(RT.c<4.5)?RT.at||'':L.stations[RT.k%L.stations.length]).toUpperCase(),wait=!(RT.stop>0)?RT.c<4.5:!!(RT.crowd&&RT.crowd.w>0);for(var n9=Math.floor((i-PL[2]-12)/12),n8=n9+3;n9<=n8;n9++){var o9=n9*12+PL[2],tl=o9+3-.6696*Wu;if(tl>i+3||tl+Wu<i){}else{if(pim&&pim.naturalWidth)c.drawImage(pim,pit.x,pA.H-pit.h,pit.w,pit.h,tl,gt-.659,Wu,Hu);c.fillStyle=INK;c.font='800 .17px Montserrat,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(snm,o9+3,gt+.345,1.36)}if(wait)[6.55,7.45,10.6,11.4].forEach(function(px9,j9){var wx9=o9+px9;if(wx9<i-.6||wx9>i+3.6)return;c.save();c.translate(wx9,gt+1.14);c.scale(.6,.6);sprite('train-walk',((j9+n9*3+400)%4)*2,0,0,true,1/PPT);c.restore()})}c.restore()}}}
 (L.racks||[]).forEach(function(rx){if(rx>z.x0&&rx<z.x1&&rx>x0-5&&rx<x1+1)art2('train-things','rack',rx,base-4.12,4,1.05)});
 c.fillStyle='#8d939c';c.fillRect(z.x0+.6,base-3.5,zw-1.2,.09);c.fillStyle=INK;c.fillRect(z.x0+.6,base-3.42,zw-1.2,.03);c.strokeStyle='#8d939c';c.lineWidth=.06;for(i=Math.ceil(Math.max(z.x0+1.5,x0-1)/2)*2;i<Math.min(z.x1-1,x1+1);i+=2){c.beginPath();c.moveTo(i,base-3.42);c.lineTo(i,base-2.5);c.moveTo(i-.15,base-2.5);c.lineTo(i+.15,base-2.5);c.lineTo(i,base-2.22);c.closePath();c.stroke()}
 c.fillStyle=INK;rr(z.x0+2.2,base-4.38,z.sub?5.4:2.6,.4,.08);c.fill();c.fillStyle=YEL;c.font='800 .24px Montserrat,system-ui,sans-serif';c.textAlign='left';c.textBaseline='middle';c.fillText(z.name.toUpperCase()+(z.sub?' · '+z.sub:''),z.x0+2.4,base-4.17)}
function trainFront(x0,x1){var c=cx,k=1/PPT,R=S.tr,base=MH-2;
 (S.seats||[]).forEach(function(q){if(q.x<x0-3||q.x>x1+1)return;q.who.forEach(function(w,sl){if(seatFree(w))return;var sx=q.x+(sl?1.55:.5);var mine=P.sit&&P.sit.s===q,tf=mine&&sl>P.sit.sl;sprite('train-seated',(w.fr>>1)*2+((w.until||mine)?1:0),sx+(tf?-.1:.1),base-.06,tf,k)})});
 if(P.sit&&S.mode!=='lost'){var fr8=S.seatT>3||!seatFree(P.sit.s.who[1-P.sit.sl])?2:S.seatT>1.4?1:0;sprite('hero-sit',fr8,P.x+.05,base-.1,false,k)}
 if(R)R.cars.forEach(function(q){if(q.x<x0-4||q.x>x1+4)return;c.fillStyle='rgba(27,27,42,.2)';c.beginPath();c.ellipse(q.x,base,1.3,.1,0,0,6.2832);c.fill();sprite('train-staff',q.w>0?5:(Math.sin(T*12)>0?3:4),q.x-q.d*1.3,base+.03,q.d<0,k);var tw9=artH('train-things','trolley',1.95);art2('train-things','trolley',q.x+q.d*.35-tw9/2,base-1.93,tw9,1.95)});
 if(R&&R.crowd&&!(R.crowd.w>0)){var CW=R.crowd;for(var m=0;m<6;m++){var mx=CW.x+m*1.2;if(mx>=CW.door||mx<=CW.end||mx<x0-2||mx>x1+2)continue;c.globalAlpha=Math.min(1,(mx-CW.end)/1.5,(CW.door-mx)/.8);sprite('train-walk',(m%4)*2+(calm?0:Math.floor(T/.15+m*.5)%2),mx,base+.03,true,k);c.globalAlpha=1}}
 c.fillStyle='#000';c.fillRect(x0-1,base+.9,x1-x0+3,6);
 if(R&&S.mode==='play'){var bx=cam+vw/2,by=camY+1.8,w=7,Z=L.zones,fr=Math.max(0,Math.min(1,(P.x-3)/(MW-9)));c.fillStyle=INK;rr(bx-w/2-.5,by-.5,w+1,1.0,.18);c.fill();c.strokeStyle=YEL;c.lineWidth=.06;c.stroke();
  c.font='800 .2px Montserrat,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';Z.forEach(function(z,i){var x0=bx-w/2+w*i/Z.length,ww=w/Z.length,here=P.x>=z.x0&&P.x<z.x1;c.fillStyle=here?YEL:'#5b6270';rr(x0+.05,by+.08,ww-.1,.3,.08);c.fill();c.fillStyle=here?INK:'#c5ccd4';c.fillText(z.name.replace('Coach ',''),x0+ww/2,by+.24)});
  c.fillStyle='#fff';c.font='800 .24px Montserrat,system-ui,sans-serif';c.fillText(R.stop>0?String(R.at||'').toUpperCase()+': DOORS OPEN':'NEXT STATION: '+String(L.stations[R.k%L.stations.length]).toUpperCase()+(R.c<4.5?'  ·  FIND A SEAT':''),bx,by-.2);
  if(R.note>0&&R.msg){c.font='800 .3px Montserrat,system-ui,sans-serif';var mw=c.measureText('BING BONG. '+R.msg).width+.6,my=base+1.75;c.fillStyle='#fff';rr(bx-mw/2,my-.28,mw,.56,.2);c.fill();ink(.06);c.fillStyle=INK;c.fillText('BING BONG. '+R.msg,bx,my+.01)}
  var arv=!(R.stop>0)&&R.c<4.5,dop=R.stop>0&&!!R.crowd;if(arv||dop){var sat=!!P.sit,stn=String(arv?L.stations[R.k%L.stations.length]:R.at||'').toUpperCase(),l1=arv?(R.k===0&&!sat?stn+' NEXT. PUSH DOWN AT A FREE SEAT':'NOW ARRIVING AT '+stn):stn+': DOORS OPEN',l2=sat?'SAT DOWN. STAY PUT.':arv?'SIT DOWN!':'SIT DOWN! HERE THEY COME!',F9=' Montserrat,system-ui,sans-serif',cy9=camY+3.55,pz=sat||calm?1:1+Math.sin(T*9)*.035;c.save();c.translate(bx,cy9);c.scale(pz,pz);c.textAlign='center';c.textBaseline='middle';c.font='900 .62px'+F9;var w2=c.measureText(l2).width;c.font='800 .3px'+F9;var bw9=Math.max(w2,c.measureText(l1).width)+1.1+(arv&&!sat?1.3:0);c.fillStyle=sat?'#2e9e55':'#e0303a';rr(-bw9/2,-.78,bw9,1.56,.2);c.fill();c.strokeStyle=INK;c.lineWidth=.09;c.stroke();var tx9=arv&&!sat?-.65:0;c.fillStyle='#fff';c.fillText(l1,tx9,-.42);c.font='900 .62px'+F9;c.fillStyle=sat?'#fff':YEL;c.fillText(l2,tx9,.2);if(arv&&!sat){c.fillStyle=YEL;c.beginPath();c.arc(bw9/2-.85,0,.55,0,6.2832);c.fill();c.stroke();c.fillStyle=INK;c.font='900 .7px'+F9;c.fillText(String(Math.max(1,Math.ceil(R.c))),bw9/2-.85,.04)}c.restore();if(!sat){var bo9=calm?0:Math.sin(T*7)*.12;(S.seats||[]).forEach(function(q){if(q.x<x0-3||q.x>x1+1)return;q.who.forEach(function(w9,sl){if(!seatFree(w9))return;var sx9=q.x+(sl?1.55:.5),ay9=base-2.5+bo9;c.fillStyle=YEL;c.strokeStyle=INK;c.lineWidth=.07;c.beginPath();c.moveTo(sx9,ay9+.4);c.lineTo(sx9+.34,ay9);c.lineTo(sx9-.34,ay9);c.closePath();c.fill();c.stroke();rr(sx9-.42,ay9-.5,.84,.42,.1);c.fill();c.stroke();c.fillStyle=INK;c.font='900 .26px'+F9;c.textAlign='center';c.textBaseline='middle';c.fillText('SIT',sx9,ay9-.28)})})}}}}
function streetZone(z,x0,x1){var c=cx,zw=z.x1-z.x0,base=MH-2,i;if(z===L.zones[0]){c.fillStyle=z.wall;c.fillRect(0,0,MW,MH)}if(z.x1<x0-6||z.x0>x1+6)return;
 if(z.night){for(i=Math.floor(Math.max(z.x0,x0));i<Math.min(z.x1,x1);i++){c.fillStyle='rgba(255,255,255,'+(.3+((i*7)%5)*.12)+')';c.fillRect(i+((i*37)%10)/10,base-10.5+((i*53)%40)/10,.07,.07)}
  var HW=5.3,HH7=HW*585/468;for(var hn=Math.floor(Math.max(z.x0,x0-HW)/HW);hn*HW<Math.min(z.x1,x1);hn++){var hx=hn*HW;if(hx<z.x0-.01||hx+HW>MW-.5)continue;c.globalAlpha=.72;art2('home-houses','h'+((hn*3+1)%4),hx,base-HH7,HW+.03,HH7);c.globalAlpha=1}
  for(i=Math.floor(Math.max(z.x0,x0-3)/16)*16+6;i<Math.min(z.x1,x1+3);i+=16){if(i<z.x0)continue;var lh=4.7,lw=artH('home-things','lamp',lh);var li0=i;(L.twitch||[]).forEach(function(q){var W9=twWin(q),wc=W9[0]+W9[2]/2;if(Math.abs(wc-li0)<1.7)i=wc+(li0>=wc?1.8:-1.8)});var lg=c.createRadialGradient(i,base-4,0,i,base-1.6,3.6);lg.addColorStop(0,'rgba(255,233,168,.32)');lg.addColorStop(1,'rgba(255,233,168,0)');c.fillStyle=lg;c.fillRect(i-3.8,base-5.4,7.6,5.4);art2('home-things','lamp',i-lw/2,base-lh,lw,lh);i=li0}
  (L.lights||[]).forEach(function(q){if(q.x1<x0||q.x0>x1)return;var mx=q.lx,sw=.62,sh=sw*235/245,ty=base-4.05;c.save();c.beginPath();c.rect(mx-sw,ty,sw*2,sh*(q.on?1:.62));c.clip();art2('home-things','seclight',mx-sw/2,ty,sw,sh);c.restore();if(q.on){c.fillStyle='rgba(255,255,220,.3)';c.beginPath();c.moveTo(mx+.11,ty+.37);c.lineTo(q.x1,base);c.lineTo(q.x0,base);c.closePath();c.fill();c.fillStyle='rgba(255,255,220,.35)';c.fillRect(q.x0,base-.04,q.x1-q.x0,.5)}});
  if(L.skip&&L.skip.x>x0-5&&L.skip.x<x1+5){var sh2=2.9,sw2=artH('home-things','skip',sh2);art2('home-things','skip',L.skip.x-sw2/2,base-sh2,sw2,sh2)}
  return}
 for(i=Math.floor(Math.max(z.x0,x0)/11)*11;i<Math.min(z.x1,x1);i+=11){if(i<z.x0)continue;c.fillStyle='rgba(255,255,255,.85)';c.beginPath();c.ellipse(i+3,3+(i%3)*.9,1.5,.42,0,0,6.2832);c.ellipse(i+4.1,3.3+(i%3)*.9,1.1,.36,0,0,6.2832);c.fill()}
 if(z.park){c.fillStyle='#8fd0a0';c.beginPath();c.moveTo(z.x0-3,base);c.bezierCurveTo(z.x0+1,base,z.x0+3,base-4.4,z.x0+9,base-4.4);c.lineTo(z.x1,base-4.4);c.lineTo(z.x1,base);c.closePath();c.fill();for(i=Math.floor(Math.max(z.x0,x0-4)/7)*7;i<Math.min(z.x1,x1+4);i+=7){if(i<z.x0+1)continue;var tx7=i+2.5+(i%3)*.6,th7=4.6+(i%5)*.35;c.fillStyle='#7a5230';rr(tx7-.22,base-th7+1.2,.44,th7-1.2,.08);c.fill();ink(.07);c.fillStyle=(i/7)%2?'#3f9a4d':'#4fae5c';[[-1.1,.7,1.05],[1.1,.7,1.05],[0,0,1.5]].forEach(function(q7){c.beginPath();c.arc(tx7+q7[0],base-th7+q7[1],q7[2],0,6.2832);c.fill();ink(.07)});c.beginPath();c.arc(tx7,base-th7+.55,1.2,0,6.2832);c.fill()}
  c.fillStyle='#5fa552';c.fillRect(z.x0,base-1.5,zw,1.5);for(i=Math.floor(Math.max(z.x0,x0));i<Math.min(z.x1,x1);i++){c.beginPath();c.arc(i+.5,base-1.5,.62,3.1416,6.2832);c.fill()}
  var rw=artH('street-furn','railings',2.75),seg=rw*.78;art2('street-furn','railings',z.x0-.5,base-2.75,rw,2.75);for(i=z.x0-.5+rw;i<z.x1;i+=seg){if(i+seg<x0||i>x1)continue;art2('street-furn','railings',i-.02,base-2.75,seg+.04,2.75,.22,1)}return}
 var hl=L.hall;if(hl&&hl.x0>=z.x0&&hl.x0<z.x1&&hl.x1>x0&&hl.x0<x1){var hw5=(hl.x1-hl.x0)/2;c.globalAlpha=.8;art2('street-furn','sale',hl.x0,base-5.4,hw5-.1,5.4);art2('street-furn','sale',hl.x0+hw5+.1,base-5.4,hw5-.1,5.4);c.globalAlpha=1}
 var sh=ART['street-shops'],im=IMG['street-shops'];if(!im||!im.naturalWidth)return;var SHH=5.16,k=SHH/sh.H;
 (L.shops||[]).forEach(function(si){var mid=si*6+3.5;if(mid<z.x0||mid>=z.x1||mid<x0-4||mid>x1+4)return;var it=sh.items[((si*7)%10+10)%10],sw7=it.w*k,sx=mid-sw7/2;c.globalAlpha=.62;c.drawImage(im,it.x,sh.H-it.h,it.w,it.h,sx,base-SHH,sw7,SHH);c.globalAlpha=1;c.drawImage(im,it.x,sh.H*.13,it.w,sh.H*.3,sx,base-SHH*.87,sw7,SHH*.3)})}
function streetTile(t,x,y){var c=cx;
 if(t==='F'&&tile(x,y+1)==='F')return;
 if(t==='F'&&tile(x,y-1)==='F'){var pw=artH('street-furn','postbox',2.05);art2('street-furn','postbox',x+.5-pw/2,y-1.03,pw,2.05);return}
 if(t==='F'&&x%2===0){var bw7=artH('street-furn','bin',1.12);art2('street-furn','bin',x+.5-bw7/2,y-.1,bw7,1.12);return}
 if(t==='F')thing('crate',x+.5,y+1.02,1.04,false,'street-things');
 else if(t==='^')thing('awning',x+.5,y+1.02,1.7,false,'street-things');
 else if(t==='K'){thing('box',x+.5,y+1.02,null,false,'street-things');if(S.cp&&S.cp[0]===x+.5){c.fillStyle='#3fd16a';c.beginPath();c.arc(x+.5,y-1.6,.16,0,6.2832);c.fill();ink(.06)}}
 else if(L.home)homeTile(t,x,y);else thing('gate',x+.5,y+1.02,null,false,'street-things')}
function art2(sheet,name,x,y,w,h,sx0,sx1){var A=ART[sheet],it=A.items[name],im=IMG[sheet];if(!im||!im.naturalWidth)return false;var a=sx0||0,b=sx1==null?1:sx1;cx.drawImage(im,it.x+it.w*a,A.H-it.h,it.w*(b-a),it.h,x,y,w,h);return true}
function artH(sheet,name,h){var it=ART[sheet].items[name];return h*it.w/it.h}
function inFurn(x,y){return party&&((L.ladder&&y===L.ladder.y1&&x===Math.floor(L.ladder.x))||(L.furn||[]).some(function(f){return y===f.y&&x>=f.x0&&x<=f.x1}))}
function partyDraw(x0,x1){var c=cx,k=1/PPT,A=S.act||{},H=L.host,G2=L.argue,C2=L.couple,F2=L.loft,fy=MH-2;
 (L.decor||[]).forEach(function(d){if(d.x>x0-5&&d.x<x1+2)backdrop(d.x,d.y,d.k,null,'party-decor')});if(L.loo.x>x0-3&&L.loo.x<x1+3)thing('engaged',L.loo.x,L.loo.y+.02,null,false,'party-things');
 (L.furn||[]).forEach(function(f){if(f.x1<x0-2||f.x0>x1+2)return;var w=f.x1-f.x0+1,x=f.x0,y=f.y,h=fy-y;
  if(f.k==='island'){var ih=h/.58,iw=artH('party-furn','island',ih);art2('party-furn','island',x+w/2-iw/2,fy-ih,iw,ih)}else{var ex=f.k==='bookcase'?.1:.22;art2('party-furn',f.k,x-ex,y-.03,w+ex*2,h+.05)}});
 (L.stairs||[]).forEach(function(st,si7){if(si7===0&&IMG['party-stairs']&&IMG['party-stairs'].naturalWidth){var SA=ART['party-stairs'],tw=SA.sw/166.5,th=SA.sh/146.25;if(st.x1-.53+tw>x0&&st.x1-.53<x1)c.drawImage(IMG['party-stairs'],st.x1-.53,st.y0-1147/146.25,tw,th);return}var xa=Math.min(st.x0,st.x1),xb=Math.max(st.x0,st.x1);if(xb<x0-1||xa>x1+1)return;var up=st.x1>st.x0?1:-1,n=Math.abs(st.x1-st.x0);
  c.fillStyle='#e9dcc6';c.beginPath();c.moveTo(st.x0,st.y0);for(var i=0;i<n;i++){var sx=st.x0+up*(i+.5),sy=st.y0-i;c.lineTo(sx,sy);c.lineTo(sx,sy-1);}c.lineTo(st.x1,st.y1);c.lineTo(st.x1,st.y0);c.closePath();c.fill();ink(.08);
  c.fillStyle='#b9793a';for(i=0;i<n;i++){var tx=st.x0+up*(i+.5),ty=st.y0-i-1;rr(Math.min(tx,tx+up)-.04,ty-.02,1.08,.16,.04);c.fill();ink(.05)}
  c.strokeStyle='#8a5a2b';c.lineWidth=.14;c.lineCap='round';c.beginPath();c.moveTo(st.x0+up*.3,st.y0-1.5);c.lineTo(st.x1,st.y1-1.5);c.stroke();c.lineWidth=.07;for(i=0;i<=n;i+=1.5){var px=st.x0+up*(i+.3),py=Math.min(st.y0,st.y0-i+.2);c.beginPath();c.moveTo(px,py);c.lineTo(px,st.y0-i-1.2);c.stroke()}c.lineCap='butt';
  c.fillStyle='#8a5a2b';rr(st.x0+up*.3-.12,st.y0-1.75,.24,1.75,.06);c.fill();ink(.06);c.beginPath();c.arc(st.x0+up*.3,st.y0-1.85,.18,0,6.2832);c.fill();ink(.06)});
 for(var kx7=Math.max(1,Math.floor(x0));kx7<x1+1;kx7++)if(tile(kx7,fy-1)==='K'&&S.cp&&S.cp[0]===kx7+.5){c.fillStyle='#3fd16a';c.beginPath();c.arc(kx7+.5,fy-3.9,.16,0,6.2832);c.fill();ink(.06)}
 if(H.door&&H.x>x0-5&&H.x<x1+5){var op=!!A.turned;
  c.fillStyle='rgba(27,27,42,.18)';c.beginPath();c.ellipse(H.x,H.y,.5,.08,0,0,6.2832);c.fill();sprite('party-host2',op?2:(Math.abs(P.x-H.x)<5&&P.x<H.x?0:1),H.x,H.y+.03-(op||calm?0:Math.abs(Math.sin(T*5))*.05),!op,k)}
 if(G2.b>x0-3&&G2.a<x1+3){var sk=!!A.sulk,tk=Math.floor(T/.32)%2,wa=!sk&&A.who,wb=!sk&&!A.who;[[G2.a,0,wa],[G2.b,3,wb]].forEach(function(q,qi){var hop=q[2]&&!calm?Math.abs(Math.sin(T*11))*.08:0;c.fillStyle='rgba(27,27,42,.18)';c.beginPath();c.ellipse(q[0],G2.y,.5,.08,0,0,6.2832);c.fill();sprite('party-argue',q[1]+(sk?2:q[2]&&tk?1:0),q[0],G2.y+.03-hop,false,k);
   if(q[2]&&!calm){c.strokeStyle='#e0303a';c.lineWidth=.08;c.lineCap='round';var mx=q[0]+(qi?-.75:.75),my=G2.y-2.05;c.beginPath();for(var m=0;m<3;m++){var an=-1+m*.5+(qi?3.1416-(-2+m):0);c.moveTo(mx+Math.cos(an)*.18,my+Math.sin(an)*.18);c.lineTo(mx+Math.cos(an)*.42,my+Math.sin(an)*.42)}c.stroke();c.lineCap='butt'}})}
 queue7.forEach(function(q){if(q.x<x0-2||q.x>x1+2)return;sprite(q.ps,q.skin,q.x,q.y-.1,false,k)});
 (L.sing||[]).forEach(function(q,i){if(q.x<x0-2||q.x>x1+2)return;sprite('party-sing',q.fr,q.x,L.loo.y-.07-(calm||q.fr===3?0:Math.abs(Math.sin(T*3.2+i*1.3))*.05),!!q.flip,k)});
 if(C2.x>x0-3&&C2.x<x1+3&&lit[C2.zone])couple(1);
 ladderDraw(1);
 F2.sit.forEach(function(sx,si){if(sx<x0-2||sx>x1+2)return;var fa7=A.go?Math.max(0,1-A.goT/1.4):1;if(fa7<=0)return;c.globalAlpha=fa7;c.fillStyle='rgba(27,27,42,.18)';c.beginPath();c.ellipse(sx,F2.y,.5,.08,0,0,6.2832);c.fill();sprite('party-upstairs',si===0&&Math.abs(P.x-sx)<2.5&&Math.abs(P.y-F2.y)<1?7:4+si,sx,F2.y+.03,si===1,k);c.globalAlpha=1});
 if(A.go&&!A.out){if(!A.up)sprite('party-host2',4,F2.hatch,F2.y+.03-(calm?0:Math.abs(Math.sin(T*6))*.06),false,k);else{var run7=!(A.hp>0);c.fillStyle='rgba(27,27,42,.18)';c.beginPath();c.ellipse(A.hx,F2.y,.5,.08,0,0,6.2832);c.fill();var d8=Math.abs(P.x-A.hx),fr8=!run7?5:d8<2.3?4:A.goT<2.3?3:[0,1,2,1][Math.floor(T*11)%4];sprite('party-host3',fr8,A.hx,F2.y+.03-(run7&&!calm&&fr8<3&&fr8!==1?.05:0),A.hf<0,k)}}}
function ladderDraw(al){var c=cx,LD=L.ladder;if(!LD)return;c.globalAlpha=al;c.fillStyle='#3a2f24';rr(LD.x-.62,LD.y1-.02,1.24,.14,.04);c.fill();var n=3,lh=(LD.y0-LD.y1+.9)/n;for(var q=0;q<n;q++)art2('party-furn','ladder',LD.x-.55,LD.y0-lh*(q+1),1.1,lh+.02);c.globalAlpha=1}
function couple(al){var c=cx,k=1/PPT,C2=L.couple;var cl7=!!lit[C2.zone];c.globalAlpha=al;sprite('party-couple',cl7?1:0,C2.x+.35,C2.y+.03,false,k);c.globalAlpha=1;if(!cl7)for(var h=0;h<3;h++){var ph=calm?.4+h*.2:((T*.5+h*.33)%1),hx=C2.x+Math.sin(h*2.1+T)*.35,hy=C2.y-2.3-ph*1.1;c.globalAlpha=1-ph;c.fillStyle='#e0303a';c.beginPath();c.moveTo(hx,hy+.14);c.bezierCurveTo(hx-.22,hy-.02,hx-.1,hy-.2,hx,hy-.07);c.bezierCurveTo(hx+.1,hy-.2,hx+.22,hy-.02,hx,hy+.14);c.fill()}c.globalAlpha=1}
function bubbleSay(t,x,y,a,placed){var c=cx;c.font='800 .3px Montserrat,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';var w=c.measureText(t).width+.5;x=Math.max(cam+w/2+.1,Math.min(cam+vw-w/2-.1,x));y=Math.max(camY+.5,y);
 if(placed){for(var tries=0;tries<8;tries++){var hit=placed.some(function(q){return Math.abs(q[0]-x)<(q[2]+w)/2+.15&&Math.abs(q[1]-y)<.72});if(!hit)break;y-=.74;if(y<camY+.5){y+=.74*(tries+2)}}placed.push([x,y,w])}
 c.globalAlpha=a;c.fillStyle='#fff';rr(x-w/2,y-.3,w,.6,.22);c.fill();ink(.07);c.fillStyle=INK;c.fillText(t,x,y+.02);c.globalAlpha=1}
function draw(){var c=cx;c.setTransform(dpr,0,0,dpr,0,0);c.fillStyle='#20222b';c.fillRect(0,0,W,H);
 cam=bcx;camY=bcy;var snap=calm||S.mode==='ready',want=Math.max(0,Math.min(MW-vw,P.x-vw*(P.f>0?.36:.5))),wy=Math.max(0,Math.min(MH-VIEW+(L.camDown||0),P.y-VIEW*.68));cam+=(want-cam)*(snap?1:.1);camY+=(wy-camY)*(snap?1:.07);
 bcx=cam;bcy=camY;if(!look){lookX*=.8;lookY*=.8;if(Math.abs(lookX)<.02)lookX=0;if(Math.abs(lookY)<.02)lookY=0}cam=Math.max(0,Math.min(MW-vw,cam+lookX));camY=Math.max(0,Math.min(MH-VIEW+(L.camDown||0),camY+lookY));
 if(S.shake>0){S.shake-=1/60;if(!calm){cam+=(Math.random()-.5)*S.shake*.5;camY+=(Math.random()-.5)*S.shake*.35}}
 c.save();c.beginPath();c.rect(0,sceneY,W,sceneH);c.clip();c.translate(0,sceneY);c.scale(u,u);c.translate(-cam,-camY);
 var x0=Math.floor(cam)-1,x1=Math.ceil(cam+vw)+1,x,y,t;
 // the wall, with windows on the sky
 L.zones.concat(L.upstairs?[L.upstairs]:[]).forEach(function(z,zi){if(train){trainZone(z,x0,x1);return}if(family){familyZone(z,x0,x1);return}if(street){streetZone(z,x0,x1);return}if(party){partyZone(z,x0,x1);return}if(L.laneY){var wy1=L.laneY[L.laneY.length-1]-1.6;if(zi===0&&camY<wy1){c.fillStyle=z.wall;c.fillRect(x0,0,x1-x0,wy1)}return}if(z.x1<x0||z.x0>x1)return;var up=z===L.upstairs,zy0=0,zy1=up?9:MH,zw=z.x1-z.x0;c.fillStyle=z.wall;c.fillRect(z.x0,zy0,zw,zy1-zy0);c.fillStyle=z.dado;c.fillRect(z.x0,zy1-(up?2.8:4.8),zw,2.8);c.fillStyle=z.rail;c.fillRect(z.x0,zy1-(up?2.88:4.88),zw,.12);
  if(!up&&z.x0>0){c.fillStyle=z.rail;c.fillRect(z.x0-.3,0,.6,MH);c.fillStyle='rgba(255,255,255,.25)';c.fillRect(z.x0-.3,0,.12,MH)}});
 // the office beyond: faded furniture standing against the wall. It stays put (par=0): Barry found it sliding behind the floor distracting.
 var par=0;c.save();c.translate(par,0);if(office)for(var bi=Math.floor((x0-par)/5)-1;bi<(x1-par)/5+1;bi++)[MH-2,9].forEach(function(base,st){var bx=bi*5+1.2+((bi*13+st*7)%3)*.5,wx=bx+par;if(wx<1||wx>MW-3)return;if(st===1&&!(solid(Math.floor(wx),9)&&solid(Math.floor(wx+2),9)))return;if(st===0&&!(solid(Math.floor(wx),MH-2)&&solid(Math.floor(wx+2),MH-2)))return;var z=zoneAt(wx+1,base-1);if(wx<z.x0+.4||wx+3.6>z.x1)return;backdrop(bx,base,z.kinds[(bi*7+st*3+700)%z.kinds.length],z.tones,shop?'shop-decor':null)});c.restore();
 // strip lights along each ceiling
 if(office)for(x=Math.floor(x0/6)*6+2;x<x1;x+=6){c.fillStyle='#fff8dc';c.strokeStyle='#d9c594';c.lineWidth=.05;rr(x,.25,2.2,.2,.08);c.fill();c.stroke();if(solid(x+1,10)&&!solid(x+1,11)){rr(x,11.12,2.2,.2,.08);c.fill();c.stroke()}}
 for(x=Math.floor(x0/9)*9+3;x<x1;x+=9)[1.4,MH-9.4].forEach(function(wy0,k){if(shop){if(L.laneY)return;if(k===0&&!solid(x+1,1)&&!solid(x+1,3)){var sd2=ART['shop-decor'],si2=sd2.items[5],sm2=IMG['shop-decor'];if(sm2.naturalWidth){var sw2=2.3,sh3=sw2*si2.h/si2.w;c.drawImage(sm2,si2.x,sd2.H-si2.h,si2.w,si2.h,x+.3,.25,sw2,sh3)}}return}if(!zoneAt(x+1.5,wy0+1).win)return;if(solid(x+1,Math.floor(wy0+1))||solid(x+1,Math.floor(wy0+3.4))||solid(x+1,Math.floor(wy0-.6)))return;
  c.fillStyle='#8fd3f4';rr(x,wy0,3,3.2,.12);c.fill();ink();c.fillStyle='#fff';c.beginPath();c.ellipse(x+.9+((x*7+k*3)%5)*.2,wy0+.9,.5,.2,0,0,6.2832);c.ellipse(x+1.9,wy0+1.7,.6,.22,0,0,6.2832);c.fill();c.fillStyle=INK;c.fillRect(x+1.46,wy0,.08,3.2);c.fillRect(x,wy0+1.56,3,.08);
  if(!solid(x+6,Math.floor(wy0+1))&&!solid(x+6,Math.floor(wy0+2.4))&&(Math.floor(x/9)+k)%5!==2){poster(x+6,wy0+.3,Math.floor(x/9)*2+k)}
  else if(!solid(x+6,Math.floor(wy0+1))){c.fillStyle='#fff';c.beginPath();c.arc(x+6,wy0+1,.42,0,6.2832);c.fill();ink();c.beginPath();c.moveTo(x+6,wy0+1);c.lineTo(x+6,wy0+.75);c.moveTo(x+6,wy0+1);c.lineTo(x+6.18,wy0+1.1);ink(.06)}});
 if(L.laneY){var fl='#ddd6c8',sdc=ART['shop-decor'],sim=IMG['shop-decor'],LY=L.laneY,yb=LY[LY.length-1],s0=L.shelf[0],s1=L.shelf[1];
  var shelf=function(sx0,y0,y1,k,wd){var ii=[0,1,0,6,1,3][((k%6)+6)%6];if(sim.naturalWidth)c.drawImage(shelfCv(sim,sdc,ii,y1-y0),sx0,y0,wd+.01,y1-y0);else{c.fillStyle='#9aa4af';c.fillRect(sx0,y0,wd,y1-y0)}};
  c.fillStyle='#cfc7b6';c.fillRect(x0,yb-5.6,x1-x0,.6);for(var bx2=s0;bx2+3.3<=s1+.05;bx2+=3.3){if(bx2+3.3<x0||bx2>x1)continue;shelf(bx2,yb-5.1,yb-1.6,Math.round(bx2/3.3)+3,3.3)}
  if(x1>s1){[56.3,64.4].forEach(function(wx7){art2('shop-front','window',wx7,yb-5.05,7.7,3.3)});var dop=(S.boss&&S.boss.open)||0,dh7=3.5,dw8=artH('shop-front','doors',dh7);if(dop>.5){c.fillStyle='#e6f4fb';c.fillRect(74.5-dw8*.3,yb-1.6-dh7*.72,dw8*.6,dh7*.7)}art2('shop-front',dop>.5?'doorsopen':'doors',74.5-dw8/2,yb-1.6-dh7,dw8,dh7)}
  c.fillStyle=fl;c.fillRect(x0,yb-1.6,x1-x0,MH-yb+1.6);c.fillStyle='rgba(27,27,42,.07)';for(var fx2=Math.floor(x0/2)*2;fx2<x1;fx2+=2)LY.forEach(function(yy){c.fillRect(fx2,yy-1.6,.05,2.6)});
  for(var pi=0;pi<LY.length-1;pi++){var Y=LY[pi+1];if(Y+4.4<camY||Y+1>camY+VIEW+1)continue;var open=(L.links||[]).filter(function(q){return !q.down&&q.a===pi&&q.b===pi+1});
   for(var bx3=s0;bx3+3.3<=s1+.05;bx3+=3.3){if(bx3+3.3<x0||bx3>x1)continue;if(open.some(function(q){return bx3+3.3>q.x0+.1&&bx3<q.x1-.1}))continue;var cell=Math.round((bx3-s0)/3.3);c.fillStyle='rgba(27,27,42,.16)';c.fillRect(bx3,Y+4.35,3.31,.28);
    if(sim.naturalWidth)c.drawImage(shelfCv(sim,sdc,[0,1,0,6,1,3][(cell+pi*2)%6],3.4),bx3,Y+1,3.31,3.4)}}
  (L.aisleSigns||[]).forEach(function(pr,ai){var top=(ai<LY.length-1?LY[ai]-6:LY[ai]-5.1)+.08;if(top+2<camY||top>camY+VIEW)return;for(var sx4=6+((ai%2)*6.5);sx4<s1-3;sx4+=13){if(sx4+4<x0||sx4>x1)continue;c.strokeStyle=INK;c.lineWidth=.05;c.beginPath();c.moveTo(sx4+.5,top-.5);c.lineTo(sx4+.5,top);c.moveTo(sx4+3.3,top-.5);c.lineTo(sx4+3.3,top);c.stroke();c.fillStyle='#1f5fbf';rr(sx4,top,3.8,1.25,.12);c.fill();ink(.07);c.fillStyle=YEL;c.beginPath();c.arc(sx4+.62,top+.62,.44,0,6.2832);c.fill();ink(.05);c.fillStyle=INK;c.font='900 .56px Montserrat,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(String(ai+1),sx4+.62,top+.65);c.fillStyle='#fff';c.font='800 .25px Montserrat,system-ui,sans-serif';c.textAlign='left';pr.forEach(function(t3,ti){c.fillText(t3,sx4+1.25,top+.3+ti*.33)})}});
  if(S.mode==='play'&&!calm&&(S.canUp||S.canDn)&&P.ground){var bo=Math.sin(T*6)*.08;c.fillStyle=YEL;c.strokeStyle=INK;c.lineWidth=.07;if(S.canUp){var ay=P.y-2.5;c.beginPath();c.moveTo(P.x,ay-.35+bo);c.lineTo(P.x+.3,ay+bo);c.lineTo(P.x-.3,ay+bo);c.closePath();c.fill();c.stroke()}if(S.canDn){var ay2=P.y+.5;c.beginPath();c.moveTo(P.x,ay2+.35-bo);c.lineTo(P.x+.3,ay2-bo);c.lineTo(P.x-.3,ay2-bo);c.closePath();c.fill();c.stroke()}}}
 if(S.boss&&S.mode==='play'&&S.boss.st!=='exit'){var BB=S.boss,bmx=L.boss.x,bly=L.laneY[L.laneY.length-1],al2=BB.st==='alarm',fl2=al2&&(calm||Math.sin(T*14)>0),t1=al2?'UNEXPECTED ITEM IN THE BAGGING AREA':'ITEM '+(BB.n+1)+' OF 5',t2=al2?'HELP IS COMING':'PRESS A TO SCAN';c.font='900 .36px Montserrat,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';var bw2=Math.max(c.measureText(t1).width,3.2)+.7,bx4=Math.min(bmx,MW-1.3-bw2/2);c.fillStyle=fl2?'#e0303a':INK;rr(bx4-bw2/2,bly-4.25,bw2,1.5,.14);c.fill();c.strokeStyle=al2?'#e0303a':YEL;c.lineWidth=.07;c.stroke();c.fillStyle=fl2?'#fff':YEL;c.fillText(t1,bx4,bly-3.92);c.font='800 .26px Montserrat,system-ui,sans-serif';c.fillStyle='#fff';c.fillText(t2,bx4,bly-3.52);for(var bd=0;bd<5;bd++){c.fillStyle=bd<BB.n?'#3fd16a':'rgba(255,255,255,.25)';c.beginPath();c.arc(bx4-.6+bd*.3,bly-3.02,.1,0,6.2832);c.fill();c.strokeStyle=INK;c.lineWidth=.04;c.stroke()}}
 (L.signs||[]).forEach(function(sg){c.font='800 .34px Montserrat,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';var w=c.measureText(sg.t).width+.5;c.fillStyle=YEL;rr(sg.x-w/2,sg.y-.3,w,.6,.1);c.fill();ink(.07);c.fillStyle=INK;c.fillText(sg.t,sg.x,sg.y+.02)});
 // gaps in the floor are a dark stairwell
 for(x=Math.max(1,x0);x<Math.min(MW-1,x1);x++)if(tile(x,MH-2)==='.'){var pg=c.createLinearGradient(0,MH-2,0,MH);pg.addColorStop(0,family?'#6fc3ea':street?'#4a4f58':'#3a3350');pg.addColorStop(1,family?'#3f8fc0':street?'#2b2f36':'#15131f');c.fillStyle=pg;c.fillRect(x,MH-2,1.01,2.01);c.fillStyle='rgba(255,255,255,.08)';c.fillRect(x,MH-1.4,1.01,.08);c.fillRect(x,MH-.7,1.01,.08)}
 // safety tape round the gaps
 for(x=Math.max(1,x0);x<Math.min(MW-1,x1);x++)if(tile(x,MH-2)==='.'){var lf=tile(x-1,MH-2)==='#',rt=tile(x+1,MH-2)==='#';[[lf,x],[rt,x+1]].forEach(function(q){if(!q[0])return;c.fillStyle='#ff8a1f';c.beginPath();c.moveTo(q[1]-.14,MH-2);c.lineTo(q[1]+.14,MH-2);c.lineTo(q[1]+.05,MH-2.7);c.lineTo(q[1]-.05,MH-2.7);c.closePath();c.fill();ink(.06);c.fillStyle='#fff';c.fillRect(q[1]-.08,MH-2.45,.16,.12)});
  c.fillStyle=YEL;c.fillRect(x,MH-2.62,1.01,.16);c.fillStyle=INK;for(var sx=0;sx<4;sx++){c.beginPath();c.moveTo(x+sx*.25,MH-2.62);c.lineTo(x+sx*.25+.1,MH-2.62);c.lineTo(x+sx*.25+.2,MH-2.46);c.lineTo(x+sx*.25+.1,MH-2.46);c.closePath();c.fill()}c.fillRect(x,MH-2.64,1.01,.03);c.fillRect(x,MH-2.47,1.01,.03)}
 if(family)playground(x0,x1);
 // tiles
 for(y=Math.max(0,Math.floor(camY)-1);y<Math.min(MH,Math.ceil(camY+VIEW)+2);y++)for(x=Math.max(0,x0-24);x<Math.min(MW,x1);x++){t=MAP[y].charAt(x);
  if(t==='B'){}
  else if(t==='h'&&L.home){if(tile(x-1,y)!=='h')homeTile(t,x,y)}
  else if(t==='h'&&train){if(tile(x-1,y)!=='h')art2('train-things','seats',x-.15,y-1.12,2.3,2.15)}
  else if(t==='#'&&train&&y<MH-2&&x>0&&x<MW-1){if(y===12&&L.doorsX.indexOf(x)>=0){var fb=MH-2,dh8=3.3,dw9=artH('train-things','slidedoor',dh8),dx8=x+.5-dw9/2,op8=Math.max(0,Math.min(1,1-(Math.abs(P.x-(x+.5))-1.3)/1.4));if(S.tr&&S.tr.crowd&&Math.abs(S.tr.crowd.door-(x+.5))<.1)op8=Math.max(op8,Math.min(1,(.9-S.tr.crowd.w)/.6));c.fillStyle='#9aa1ad';c.fillRect(x-.05,fb-4.45,1.1,4.45);c.fillStyle=INK;c.fillRect(x-.08,fb-4.45,.06,4.45);c.fillRect(x+1.02,fb-4.45,.06,4.45);c.fillStyle='#2a3044';c.fillRect(dx8+.1,fb-dh8+.25,dw9-.2,dh8-.25);c.save();c.beginPath();c.rect(dx8,fb-dh8-.05,dw9,dh8+.1);c.clip();art2('train-things','slidedoor',dx8-op8*dw9*.82,fb-dh8,dw9,dh8);c.restore();c.strokeStyle=INK;c.lineWidth=.07;c.strokeRect(dx8,fb-dh8,dw9,dh8)}}
  else if(t==='h'&&shop){thing('tins',x+.5,y+1.02,null,false,'shop-things')}
  else if(t==='h'){c.fillStyle='#8a5a2b';rr(x-.45,y-1.55,1.9,.14,.06);c.fill();ink(.05);c.fillStyle='#b23a48';rr(x-.3,y-1.45,1.6,2.45,.12);c.fill();ink(.07);c.strokeStyle='rgba(27,27,42,.35)';c.lineWidth=.05;for(var fo=0;fo<4;fo++){c.beginPath();c.moveTo(x+fo*.4,y-1.35);c.lineTo(x+fo*.4-.05,y+.9);c.stroke()}}
  else if(t==='='&&street){if(tile(x-1,y)!=='='){var bn=1;while(tile(x+bn,y)==='=')bn++;var bh=MH-2-y,bw8=Math.max(bn+.5,artH('street-furn','bench',bh));art2('street-furn','bench',x+bn/2-bw8/2,y-.02,bw8,bh+.04)}}
  else if(t==='#'&&street&&y<MH-2&&x>0&&x<MW-1){if(tile(x-1,y)!=='#'){var sn7=1;while(tile(x+sn7,y)==='#')sn7++;var dh=MH-2-y;art2('street-furn','scaffold',x-.25,y-dh*.5,sn7+.5,dh*1.5)}}
  else if(t==='='&&family&&ghosted(x,y)){if(ghosted(x,y)===1){c.fillStyle='#b9bcc4';rr(x-.02,y,1.04,.2,.08);c.fill();ink(.06)}}
  else if(family&&'F^KD'.indexOf(t)>=0){if(t==='F')thing('crate',x+.5,y+1.02,1.04,false,'street-things');else if(t==='^'){var tw7=artH('shop-front','trampoline',.95);art2('shop-front','trampoline',x+.5-tw7/2,y+.08,tw7,.95)}else if(t==='D')thing('gate',x+.5,y+1.02,null,false,'park-things');else{thing('loo',x+.5,y+1.02,null,false,'park-things');if(S.cp&&S.cp[0]===x+.5){c.fillStyle='#3fd16a';c.beginPath();c.arc(x+.5,y-1.75,.16,0,6.2832);c.fill();ink(.06)}}}
  else if(street&&'F^KD'.indexOf(t)>=0){streetTile(t,x,y)}
  else if(t==='L'){var on=!isDark(zoneAt(x,y));if(on){var lg=c.createRadialGradient(x+.5,y+.35,0,x+.5,y+.35,.9);lg.addColorStop(0,'rgba(250,208,12,.55)');lg.addColorStop(1,'rgba(250,208,12,0)');c.fillStyle=lg;c.fillRect(x-.5,y-.6,2,2)}thing('switch',x+.5,y+.72,null,false,'party-things')}
  else if(t==='F'&&party){if(!inFurn(x,y)){c.fillStyle='#c9a36b';rr(x+.03,y+.06,.94,.96,.04);c.fill();ink(.07);c.fillStyle='#b08a52';c.fillRect(x+.03,y+.06,.94,.2);c.fillStyle='#e9d9b8';c.fillRect(x+.42,y+.06,.16,.96);c.strokeStyle=INK;c.lineWidth=.04;c.strokeRect(x+.03,y+.06,.94,.2)}}
  else if(t==='F'){if(shop)thing('crates',x+.5,y+1.02,1.06,false,'shop-things');else thing('cabinet',x+.5,y+1.02,1.04)}
  else if(t==='^'&&party){var zn2=zoneAt(x,y).name;thing(zn2==='The Garden'?'trampoline':zn2==='The Coat Bedroom'?'bed':'sofa',x+.5,y+1.02,null,false,'party-things')}
  else if(t==='^'){thing('chair',x+.5,y+1.02,1.45)}
  else if(t==='D'&&train){var ew=artH('train-things','exit',3.1);art2('train-things','exit',x+.5-ew/2,y-2.08,ew,3.1)}
  else if(t==='D'){if(party)thing('gate',x+.5,y+1.02,null,false,'party-things');else if(shop)thing(L.laneY?'selfcheck':'exit',x+.5,y+1.02,null,false,'shop-things');else thing('exit',x+.5,y+1.02)}
  else if(t==='K'){var gy2=party&&y>MH-4;if(gy2&&L.stairs){c.fillStyle='#f6efe0';rr(x-.25,y-1.15,1.5,2.17,.06);c.fill();ink(.08);c.strokeStyle=INK;c.lineWidth=.04;c.strokeRect(x-.08,y-.98,1.16,.9);c.strokeRect(x-.08,y+.05,1.16,.8);c.fillStyle=YEL;c.beginPath();c.arc(x+1.02,y,.08,0,6.2832);c.fill();ink(.04);c.fillStyle=INK;c.font='800 .2px Montserrat,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText('CUPBOARD',x+.5,y-1.38)}else if(party&&L.host){var ww=artH('party-furn','wardrobe',2.8);art2('party-furn','wardrobe',x+.5-ww/2,y-1.78,ww,2.8)}else if(train){var tw8=artH('train-things','toilet',2.95);art2('train-things','toilet',x+.5-tw8/2,y-1.93,tw8,2.95)}else if(party)thing(gy2?'cupboard':'engaged',x+(gy2?-.6:.5),y+1.02,null,false,'party-things');else if(shop&&L.laneY)thing('tins',x+.5,y+1.02,2.9,false,'shop-things');else if(shop)thing('staff',x+.5,y+1.02,null,false,'shop-things');else thing('quiet',x+.5,y+1.02);if(S.cp&&S.cp[0]===x+.5){c.fillStyle='#3fd16a';c.beginPath();c.arc(x+.5,y-(gy2?.2:1.6),.16,0,6.2832);c.fill();ink(.06)}}
  else if(t==='k'){var on=S.cp&&S.cp[0]===x+.5;c.fillStyle='#3d5a8c';rr(x-.1,y-1.1,1.2,2.1,.08);c.fill();ink();c.fillStyle=on?'#ffe9a8':'#5b7db8';rr(x+.02,y-.98,.96,1.98,.05);c.fill();ink(.05);c.fillStyle=INK;c.font='800 .2px Montserrat,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText('QUIET',x+.5,y-.5);c.fillText('ROOM',x+.5,y-.25);c.fillStyle=on?'#3fa76a':'#d23b3b';c.beginPath();c.arc(x+.5,y+.25,.12,0,6.2832);c.fill();ink(.05)}
  else if(t==='#'&&L.laneY){var isFloor=y>=MH-2||x===0||x===MW-1||L.laneY.indexOf(y)>=0;if(isFloor){c.fillStyle='#ddd6c8';c.fillRect(x,y,1.01,1.01)}else{c.fillStyle='#b3202a';c.fillRect(x+.44,y,.12,1.01);if(L.laneY.indexOf(y+1)>=0||(y%3===0&&L.laneY.indexOf(y)<0)){c.fillStyle='rgba(27,27,42,.18)';c.beginPath();c.ellipse(x+.5,y+1,.3,.08,0,0,6.2832);c.fill();c.fillStyle='#c9ccd3';rr(x+.42,y+.1,.16,.9,.05);c.fill();ink(.05);c.fillStyle='#8d939c';c.beginPath();c.ellipse(x+.5,y+.98,.24,.07,0,0,6.2832);c.fill();ink(.04);c.fillStyle=YEL;c.beginPath();c.arc(x+.5,y+.1,.13,0,6.2832);c.fill();ink(.04)}}}
  else if(t==='#'&&party&&L.doors&&L.doors.indexOf(x)>=0&&y>L.ladder.y1&&y<L.ladder.y0-2){c.fillStyle='#efe3cf';c.fillRect(x+.3,y,.4,1.01);c.fillStyle=INK;c.fillRect(x+.28,y,.05,1.01);c.fillRect(x+.67,y,.05,1.01);if(y===15){c.fillStyle='#8a5a2b';rr(x+.14,y+.86,.72,.16,.04);c.fill();ink(.06)}}
  else if(t==='#'){var under=tile(x,y+1)!=='#'&&y<MH-1;if(under){c.fillStyle=INK;c.fillRect(x,y+.97,1.01,.07)}var topRow=tile(x,y-1)!=='#',th=TH,sn=L.stone;if(family&&sn&&x>=sn[0]&&x<=sn[1]&&y>=sn[2]&&y<=sn[3])th={a:'#c9ccd3',b:'#aeb2bb',c:'#e4e6ea'};c.fillStyle=topRow?th.a:th.b;c.fillRect(x,y,1.01,1.01);if(under){c.fillStyle=INK;c.fillRect(x,y+.96,1.01,.08)}if(topRow){c.fillStyle=th.c;c.fillRect(x,y,1.01,.16);c.fillStyle=INK;c.fillRect(x,y-.04,1.01,.08)}
   if(!solid(x-1,y)&&x>0){c.fillStyle=INK;c.fillRect(x-.04,y,.08,1.01)}if(!solid(x+1,y)&&x<MW-1){c.fillStyle=INK;c.fillRect(x+.96,y,.08,1.01)}}
  else if(t==='F'){c.fillStyle='#9fb2d1';rr(x+.03,y+.03,.94,.97,.05);c.fill();ink();c.fillStyle='#7f93b5';rr(x+.14,y+.16,.72,.3,.04);c.fill();ink(.05);rr(x+.14,y+.58,.72,.3,.04);c.fill();ink(.05);c.fillStyle=INK;c.fillRect(x+.4,y+.28,.2,.06);c.fillRect(x+.4,y+.7,.2,.06)}
  else if(t==='='&&inFurn(x,y)){}
  else if(t==='='){c.fillStyle='#d9964f';rr(x-.02,y,1.04,.3,.04);c.fill();c.fillStyle=INK;c.fillRect(x-.02,y-.04,1.04,.08);c.fillRect(x-.02,y+.26,1.04,.08);if(tile(x-1,y)!=='=')c.fillRect(x-.04,y,.08,.3);if(tile(x+1,y)!=='=')c.fillRect(x+.96,y,.08,.3);
   if(tile(x-1,y)!=='='||tile(x+1,y)!=='='){c.fillStyle='#8a5a2b';c.beginPath();var bx=tile(x-1,y)!=='='?x+.25:x+.75;c.moveTo(bx-.12,y+.3);c.lineTo(bx+.12,y+.3);c.lineTo(bx,y+.75);c.closePath();c.fill();ink(.05)}}
  else if(t==='^'){c.fillStyle=INK;c.fillRect(x+.46,y+.55,.08,.35);c.fillRect(x+.15,y+.88,.7,.08);c.fillStyle='#ff5a4f';rr(x+.08,y+.3,.84,.28,.12);c.fill();ink();rr(x+.02,y-.25,.2,.6,.08);c.fill();ink();c.fillStyle='#fff';c.font='800 .28px Montserrat,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText('▲',x+.52,y+.44)}
  else if(t==='D'){c.fillStyle='#2f7d4f';rr(x-.1,y-1.1,1.2,2.1,.08);c.fill();ink();c.fillStyle='#3fa76a';rr(x+.02,y-.98,.96,1.98,.05);c.fill();ink(.05);c.fillStyle=YEL;c.beginPath();c.arc(x+.78,y+.1,.07,0,6.2832);c.fill();ink(.04);
   c.fillStyle='#fff';rr(x+.5,y+.2,.34,.55,.06);c.fill();ink(.05);c.fillStyle='#d23b3b';c.font='800 .13px Montserrat,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText('DO',x+.67,y+.38);c.fillText('NOT',x+.67,y+.52)}}
 // things to collect
 items.forEach(function(it){if(it.got||it.x<x0||it.x>x1)return;if(it.k==='g'){var gn=L.list[L.laneY.indexOf(Math.round(it.y+.5))]||'?',gb=it.y-.1+(calm?0:Math.sin(T*3+it.x)*.08),gg=c.createRadialGradient(it.x,gb,0,it.x,gb,1.2);gg.addColorStop(0,'rgba(250,208,12,.8)');gg.addColorStop(1,'rgba(250,208,12,0)');c.fillStyle=gg;c.beginPath();c.arc(it.x,gb,1.2,0,6.2832);c.fill();c.save();c.translate(it.x,gb);c.rotate(((Math.round(it.x)*7)%5-2)*.045);var pw=1.75,ph=1.15;c.fillStyle='rgba(27,27,42,.2)';c.fillRect(-pw/2+.06,-ph/2+.08,pw,ph);c.fillStyle='#fffbe6';c.beginPath();c.moveTo(-pw/2,-ph/2);c.lineTo(pw/2,-ph/2);c.lineTo(pw/2,ph/2-.06);for(var tz=0;tz<8;tz++)c.lineTo(pw/2-(tz+.5)*pw/8,ph/2-(tz%2?.02:.1));c.lineTo(-pw/2,ph/2-.05);c.closePath();c.fill();c.strokeStyle=INK;c.lineWidth=.05;c.stroke();
   c.strokeStyle='rgba(80,140,220,.5)';c.lineWidth=.025;[-.22,.08,.36].forEach(function(ly){c.beginPath();c.moveTo(-pw/2+.06,ly);c.lineTo(pw/2-.06,ly);c.stroke()});c.strokeStyle='rgba(224,48,58,.55)';c.beginPath();c.moveTo(-pw/2+.26,-ph/2+.04);c.lineTo(-pw/2+.26,ph/2-.1);c.stroke();
   c.fillStyle='rgba(250,208,12,.75)';c.save();c.translate(0,-ph/2);c.rotate(-.12);c.fillRect(-.28,-.1,.56,.2);c.restore();c.fillStyle='#1f3a8a';c.font='700 .62px Caveat,"Segoe Print","Bradley Hand",cursive';c.textAlign='center';c.textBaseline='middle';var gt=gn.charAt(0)+gn.slice(1).toLowerCase();c.fillText(gt,.1,.02,pw-.4);var gw=Math.min(pw-.4,c.measureText(gt).width);c.strokeStyle='#1f3a8a';c.lineWidth=.04;c.beginPath();c.moveTo(.1-gw/2,.3);c.quadraticCurveTo(.1,.36,.1+gw/2,.27);c.stroke();c.restore();return}
  if(it.k==='e')return;
  var up=it.k!=='o',by=it.y+(calm?0:Math.sin(T*(up?4:3)+it.x)*(up?.14:.06));
  if(up){var pu=calm?.5:.5+.5*Math.sin(T*5+it.x),hg=c.createRadialGradient(it.x,by,0,it.x,by,.75+pu*.2);hg.addColorStop(0,'rgba(250,208,12,.75)');hg.addColorStop(1,'rgba(250,208,12,0)');c.fillStyle=hg;c.beginPath();c.arc(it.x,by,1,0,6.2832);c.fill();
   if(!calm)for(var sp=0;sp<4;sp++){var sa=T*2.2+sp*1.571+it.x,sx2=it.x+Math.cos(sa)*.62,sy2=by+Math.sin(sa)*.62;c.fillStyle='#fff';c.beginPath();c.moveTo(sx2,sy2-.12);c.lineTo(sx2+.04,sy2-.04);c.lineTo(sx2+.12,sy2);c.lineTo(sx2+.04,sy2+.04);c.lineTo(sx2,sy2+.12);c.lineTo(sx2-.04,sy2+.04);c.lineTo(sx2-.12,sy2);c.lineTo(sx2-.04,sy2-.04);c.closePath();c.fill();ink(.035)}}
  if(it.k==='a')balloons(it.x,by+.3,1.15);
  else if(it.k==='b')babyPic(it.x,by+.2,1);
  else if(it.k==='t'&&family)thing('flask',it.x,by+.55,1,false,'park-things');
  else if(it.k==='t'&&train){art2('train-things','ticket',it.x-.5,by-.3,1,.58)}
  else if(it.k==='t'&&!party)thing('tea',it.x,by+.5,.8);
  else if(it.k==='t')tissueBox(it.x,by+.45,1.5);
  else if(it.k==='f')thing('plate',it.x,by+.42,1.15,false,'party-things');
  else if(it.k==='u')thing('brolly',it.x,by+.6,1.1,false,'street-things');
  else if(it.k==='c')thing('coffee',it.x,by+.48);else if(it.k==='m')thing('phone',it.x,by+.48);
  else if(it.k==='N'){var HA=ART.hanger,him=IMG.hanger,hf=calm?1:[0,1,2,1][Math.floor(T/.28+it.x)%4],hz=1.25;if(him&&him.naturalWidth)c.drawImage(him,hf*HA.w,0,HA.w,HA.h,it.x-hz/2,by+.05-hz/2,hz,hz)}
  else if(it.k==='o'&&party)thing('punch',it.x,by+.5,.72,false,'party-things');
  else if(it.k==='o')thing('tea',it.x,by+.46,ART['flat-things'].items.tea.w/PPT*1.4);else thing(it.k==='N'?'note':'phones',it.x,by+.42,ART['flat-things'].items[it.k==='N'?'note':'phones'].w/PPT*1.15)});
 fx.forEach(function(q){c.globalAlpha=Math.min(1,q.life/.25)*.85;c.fillStyle='#fff';c.beginPath();c.arc(q.x,q.y,q.r*(1.6-q.life*1.5),0,6.2832);c.fill();c.globalAlpha=1});
 pops.forEach(function(q){var a=q.life/.6,r=(1-a)*(q.big?1.5:.8);c.globalAlpha=a;c.strokeStyle=YEL;c.lineWidth=q.big?.14:.08;c.beginPath();c.arc(q.x,q.y,.3+r,0,6.2832);c.stroke();if(!q.big){c.fillStyle=INK;c.font='800 .4px Montserrat,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText('+',q.x,q.y-.5-(1-a)*.8)}c.globalAlpha=1});

 if(L.pram&&L.pram.x>x0-3&&L.pram.x<x1+3){var pd=ART['park-decor'],pi=pd.items[8],pim=IMG['park-decor'];if(pim.naturalWidth){var ph2=1.75,pw2=ph2*pi.w/pi.h;c.drawImage(pim,pi.x+1,pd.H-pi.h,pi.w-2,pi.h,L.pram.x-pw2/2,MH-2+.04-ph2,pw2,ph2);if(S.pramBaby)babyPic(L.pram.x-.12,MH-2-.95,.62)}}
 if(party&&L.host)partyDraw(x0,x1);
 people.forEach(function(p){if(p.x>x0-1&&p.x<x1+1)person(p)});
 if(train)trainFront(x0,x1);
 if(L.home)homeFront(x0,x1);
 if(party&&S.act&&S.act.go&&!S.act.out&&S.mode==='play'){var lf2=Math.max(0,S.act.lt/L.loft.time),bx7=cam+vw/2,by7=camY+1.9;c.fillStyle='#e0303a';rr(bx7-3.4,by7-.38,6.8,.76,.16);c.fill();ink(.08);c.fillStyle='#fff';c.font='800 .36px Montserrat,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText('SPEECHES: RUN FOR THE WINDOW',bx7,by7-.02);c.fillStyle=YEL;c.fillRect(bx7-3.2,by7+.24,6.4*Math.min(1,lf2),.08)}
 if(L.roll&&S.rollW&&S.mode==='play'){var rl=Math.max(0,(L.roll-S.rollT)/1.8),bx2=cam+vw/2,by3=camY+1.9;c.fillStyle='#e0303a';rr(bx2-3.1,by3-.38,6.2,.76,.16);c.fill();ink(.08);c.fillStyle='#fff';c.font='800 .36px Montserrat,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText('ROLL CALL: HOOD UP!',bx2,by3-.02);c.fillStyle=YEL;c.fillRect(bx2-2.9,by3+.24,5.8*rl,.08)}
 if(street){var ry=MH-2+.5,rg=c.createLinearGradient(0,ry,0,MH);rg.addColorStop(0,'#4a4f58');rg.addColorStop(1,'#2b2f36');c.fillStyle=rg;c.fillRect(x0,ry,x1-x0+1,MH-ry+.1);c.fillStyle=INK;c.fillRect(x0,ry-.04,x1-x0+1,.08);c.fillStyle='rgba(255,255,255,.85)';for(var rd=Math.floor(x0/3)*3;rd<x1+1;rd+=3)c.fillRect(rd+.3,ry+.62,1.5,.12);
  (L.stops||[]).forEach(function(q){[q.x,q.to].forEach(function(sx5){var py5=MH-2,sw8=artH('street-furn','shelter',3.1),pw8=artH('street-furn','busstop',3.5);c.globalAlpha=.8;art2('street-furn','shelter',sx5-2.6-sw8/2,py5-3.1,sw8,3.1);c.globalAlpha=1;art2('street-furn','busstop',sx5+1.25-pw8/2,py5-3.5,pw8,3.5)});var zx=q.x-1.3,zw2=3.4,zy=MH-2;c.save();c.beginPath();c.rect(zx,zy+.02,zw2,.46);c.clip();c.fillStyle=YEL;c.fillRect(zx,zy,zw2,.5);c.strokeStyle='rgba(27,27,42,.35)';c.lineWidth=.07;c.beginPath();for(var zh=-1;zh<zw2*3;zh++){c.moveTo(zx+zh*.4,zy+.5);c.lineTo(zx+zh*.4+.5,zy)}c.stroke();c.restore();c.strokeStyle=INK;c.lineWidth=.06;c.strokeRect(zx,zy+.02,zw2,.46);var bst=S.bus&&S.bus.st,tag=bst==='in'?'BUS COMING: WAIT IN THE BOX':bst==='board'?'DOORS OPEN: STAND IN THE BOX':bst==='off'?'STAND IN THE BOX FOR THE BUS':'';if(tag&&S.mode==='play'&&P.x<q.x+6){c.font='900 .28px Montserrat,system-ui,sans-serif';var tw5=c.measureText(tag).width+.5;c.fillStyle=INK;rr(q.x+.4-tw5/2,zy-4.5,tw5,.56,.1);c.fill();c.fillStyle=YEL;c.fillText(tag,q.x+.4,zy-4.2)}})}
 movers.forEach(function(m){if(m.sw)return;if(!m.trolley){thing('bus',m.x,MH-2+.02,m.w+.25,false,'street-things');return}
  thing('trolley',m.x-.12,MH-2+.03,2.35,false,'shop-things')});
 (L.props||[]).forEach(function(q){if(q.x>x0-3&&q.x<x1+3)thing(q.n,q.x,q.y!=null?q.y:MH-2+.03,null,!!q.flip,'shop-things')});
 if(S.mode==='play'&&S.keyT-S.keys>0&&S.keyT-S.keys<=5){var lk=null;items.forEach(function(q){if(q.k==='e'&&!q.got&&(!lk||Math.abs(q.x-P.x)<Math.abs(lk.x-P.x)))lk=q});
  if(lk){var lon=lk.x>cam+.6&&lk.x<cam+vw-.6,pu=calm?0:Math.sin(T*6)*.08;if(lon){c.strokeStyle=YEL;c.lineWidth=.08;c.beginPath();c.arc(lk.x,lk.y,.62+pu,0,6.2832);c.stroke()}else{var ld=lk.x<cam?-1:1,ax7=ld<0?cam+.75:cam+vw-.75,ay7=camY+VIEW*.42;c.fillStyle=INK;c.beginPath();c.arc(ax7,ay7,.5,0,6.2832);c.fill();c.fillStyle=YEL;c.beginPath();c.moveTo(ax7+ld*(.3+pu),ay7);c.lineTo(ax7-ld*.16,ay7-.26);c.lineTo(ax7-ld*.16,ay7+.26);c.closePath();c.fill();c.font='900 .22px Montserrat,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillStyle=INK;rr(ax7-.62,ay7+.56,1.24,.36,.08);c.fill();c.fillStyle=YEL;c.fillText((S.keyT-S.keys)+' KEY'+(S.keyT-S.keys>1?'S':'')+' LEFT',ax7,ay7+.75)}}}
 bikes.forEach(function(b){c.fillStyle='rgba(255,255,255,.35)';c.fillRect(b.x0,MH-2-.02,b.x1-b.x0,.1);c.fillStyle='#3fa76a';c.fillRect(b.x0,MH-2+.08,b.x1-b.x0,.3);var due=b.x===null&&b.every-b.t<1.1;var farS=b.x1-b.x0>60||b.x1+.4>cam+vw-1,gx3=farS?cam+vw-1.15:b.x1+.4,gy3=MH-2-2.75,lit=farS?(b.x!==null&&b.x>P.x-1&&b.x<cam+vw+13):(due||b.x!==null),fl2=lit&&!calm&&Math.floor(T*5)%2;c.fillStyle=INK;if(!farS)c.fillRect(gx3-.05,gy3,.1,2.75);c.globalAlpha=lit?1:farS?0:.45;c.fillStyle=fl2?'#fff':YEL;c.beginPath();c.moveTo(gx3,gy3-.72);c.lineTo(gx3+.72,gy3+.5);c.lineTo(gx3-.72,gy3+.5);c.closePath();c.fill();c.strokeStyle='#e0303a';c.lineWidth=.13;c.lineJoin='round';c.stroke();
  c.strokeStyle=INK;c.lineWidth=.055;c.beginPath();c.arc(gx3-.22,gy3+.22,.14,0,6.2832);c.moveTo(gx3+.36,gy3+.22);c.arc(gx3+.22,gy3+.22,.14,0,6.2832);c.moveTo(gx3-.22,gy3+.22);c.lineTo(gx3-.06,gy3-.04);c.lineTo(gx3+.16,gy3-.04);c.lineTo(gx3+.22,gy3+.22);c.moveTo(gx3-.06,gy3-.04);c.lineTo(gx3+.02,gy3+.22);c.lineTo(gx3+.16,gy3-.04);c.moveTo(gx3-.12,gy3-.1);c.lineTo(gx3,gy3-.1);c.moveTo(gx3+.16,gy3-.04);c.lineTo(gx3+.14,gy3-.16);c.lineTo(gx3+.24,gy3-.16);c.stroke();c.globalAlpha=1;
  if(lit&&!S.seenB&&(farS||Math.abs(P.x-b.x1)<16)&&S.mode==='play'){S.seenB=true;info('CYCLE LANE','The green strip along the kerb is a cycle lane. When the warning flashes, a cyclist is coming: jump, or get up on something.')}
  if(b.x!==null)sprite('street-bike',Math.floor(T/.12)%2,b.x,MH-2+.3,true,1/PPT)});
 bubbles.forEach(function(b){if(!street&&!party){thing('bubble',b.x,b.y+.42,null,b.f>0);return}
  var wob=calm?0:Math.sin(T*9+b.x)*.07,nx=b.x,ny=b.y+wob;c.fillStyle='#7a2fd6';c.strokeStyle=INK;c.lineWidth=.06;
  c.beginPath();c.ellipse(nx-.2,ny+.2,.15,.11,-.4,0,6.2832);c.fill();c.stroke();c.beginPath();c.ellipse(nx+.22,ny+.12,.15,.11,-.4,0,6.2832);c.fill();c.stroke();
  c.lineWidth=.07;c.beginPath();c.moveTo(nx-.07,ny+.18);c.lineTo(nx-.07,ny-.3);c.moveTo(nx+.35,ny+.1);c.lineTo(nx+.35,ny-.38);c.stroke();c.lineWidth=.13;c.beginPath();c.moveTo(nx-.07,ny-.28);c.lineTo(nx+.35,ny-.36);c.stroke()});
 // the keys go on last of all, so nothing in the scene (people, furniture, curtains) can hide one (Barry, 4 Dec)
 items.forEach(function(it){if(it.k!=='e'||it.got||it.x<x0||it.x>x1||(L.laneY&&(it.y<camY-2||it.y>camY+VIEW+2)))return;var kb=it.y+(calm?0:Math.sin(T*3+it.x*.6)*.05),KA=ART.key,kim=IMG.key,kfr=calm?0:Math.floor(T/.13)%4,ksz=.86;if(kim&&kim.naturalWidth)c.drawImage(kim,kfr*KA.w,0,KA.w,KA.h,it.x-ksz/2,kb-ksz/2,ksz,ksz)});
 // dark rooms: you cannot see the floor, and nobody can see you. The light switches and Hoodini stay visible.
 if(party)L.zones.forEach(function(z){if(!isDark(z)||z.x1<x0||z.x0>x1)return;c.fillStyle='rgba(10,10,22,.9)';c.fillRect(z.x0,z.y0,z.x1-z.x0,z.y1-z.y0);c.fillStyle='rgba(10,10,22,.96)';c.fillRect(z.x0,z.y1,z.x1-z.x0,1);if(L.couple&&L.couple.zone===z.name){couple(.3);ladderDraw(.45);for(var lx7=Math.floor(z.x0);lx7<z.x1;lx7++)for(var ly7=Math.floor(z.y0);ly7<z.y1;ly7++)if(tile(lx7,ly7)==='L'){var lg7=c.createRadialGradient(lx7+.5,ly7+.4,0,lx7+.5,ly7+.4,.7);lg7.addColorStop(0,'rgba(255,60,60,.8)');lg7.addColorStop(1,'rgba(255,60,60,0)');c.fillStyle=lg7;c.fillRect(lx7-.3,ly7-.4,1.6,1.6);c.fillStyle='#ff5a5a';c.beginPath();c.arc(lx7+.5,ly7+.4,.1+(calm?0:Math.sin(T*5)*.02),0,6.2832);c.fill()}}
  for(var ly=z.y0;ly<z.y1;ly++)for(var lx=Math.max(z.x0,x0);lx<Math.min(z.x1,x1);lx++)if(tile(lx,ly)==='L'){var gl=c.createRadialGradient(lx+.5,ly+.3,0,lx+.5,ly+.3,1.1);gl.addColorStop(0,'rgba(250,208,12,.8)');gl.addColorStop(1,'rgba(250,208,12,0)');c.fillStyle=gl;c.fillRect(lx-.7,ly-.9,2.4,2.4);thing('switch',lx+.5,ly+.72,null,false,'party-things')}});
 if(party)people.forEach(function(q){if(q.k!=='C'||!q.lost||q.x<x0||q.x>x1)return;c.globalAlpha=.55;person(q);c.globalAlpha=1;c.fillStyle='#fff';c.beginPath();c.ellipse(q.x,q.y-2.45,.3,.24,0,0,6.2832);c.fill();ink(.06);c.fillStyle=INK;c.font='800 .34px Montserrat,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText('?',q.x,q.y-2.43)});
 if(L.torch)people.forEach(function(q){if(q.k!=='C'||!isDark(zoneAt(q.x,q.y-.5)))return;var tg=c.createLinearGradient(q.x,0,q.x+q.f*5,0);tg.addColorStop(0,'rgba(255,240,170,.55)');tg.addColorStop(1,'rgba(255,240,170,0)');c.fillStyle=tg;c.beginPath();c.moveTo(q.x+q.f*.3,q.y-1.1);c.lineTo(q.x+q.f*5,q.y-2.4);c.lineTo(q.x+q.f*5,q.y+.05);c.closePath();c.fill();person(q)});
 if(L.builders){var BD2=L.builders,bp2=(BD2.t||0)%5,bsh=bp2>=3.2;sprite('street-builders',bsh?2:(!calm&&Math.floor(T/1.3)%3===2)?1:0,BD2.a,BD2.y+.03,P.x<BD2.a,1/PPT);sprite('street-builders',bsh?5:bp2>=2.6?3:4,BD2.b,BD2.y+.03,P.x<BD2.b,1/PPT)}
 // you
 var k=1.7/HERO.pph,f=(P.hood||P.slide)?2:S.mode==='won'?3:P.cringeT>0?11:!P.ground?(P.vy<2?8:9):P.landT>0?10:(Math.abs(P.vx)>.5||P.lo)?4+Math.floor(P.walkT/.085)%4:0;
 c.fillStyle='rgba(27,27,42,.2)';c.beginPath();c.ellipse(P.x,Math.min(P.y,MH-2)+.02+(P.lo||0),.4,.08,0,0,6.2832);if(P.ground&&P.fadeA!==0)c.fill();
 if(P.phones>0){c.strokeStyle='#7a5cff';c.lineWidth=.07;c.globalAlpha=.5+.3*Math.sin(T*4);c.beginPath();c.arc(P.x,P.y-.85,1.05,0,6.2832);c.stroke();c.globalAlpha=1}
 var hang=!P.ground&&(P.balloons||P.float)&&!P.slide&&!(P.inv>1.15)&&S.mode!=='won',fy=P.y-2.1;
 if(P.balloons)balloons(hang?P.x:P.x-P.f*.15,hang?fy-.45:P.y-2.25,1.05);
 if(P.float)thing('brolly',hang?P.x:P.x+P.f*.22,hang?fy+.12:P.y-.75,1.9,false,'street-things');
 if(P.phones>0&&!calm)for(var mn=0;mn<3;mn++){var ma=T*3+mn*2.1;c.fillStyle='#7a5cff';c.font='800 .5px Montserrat,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText('♪',P.x+Math.cos(ma)*.95,P.y-1+Math.sin(ma)*.7)}
 var HG=ART['hero-hang'],it2=P.idleT||0,sn='hero',fr=f,rot=0,al=P.hid?.38:P.inv>0?.55:1,cp=false,fl=P.f,bob=0,carry=P.plate||P.baby>0||P.tissues,legs=-1,fy2=Math.floor(P.y+.1);
 var sup=function(x){var t=tile(Math.floor(x),fy2);return solid(Math.floor(x),fy2)||t==='='||t==='B'},tee=(P.ground&&!P.on&&S.mode==='play'&&sup(P.x))?(!sup(P.x+.42)?1:!sup(P.x-.42)?-1:0):0;
 if(P.slide){sn='hero-extra';fr=1;rot=.3}
 else if(P.callT>0&&P.ground){sn='hero-extra';fr=0;if(Math.abs(P.vx)>.5||P.lo)legs=4+Math.floor(P.walkT/.085)%4}
 else if(P.hood&&P.ground){sn='hero-hood';fr=Math.abs(P.vx)>.2?Math.floor((P.hoodW||0)/.2)%4:1;al=.88}
 else if(S.mode==='won'){sn='hero-extra';fr=5}
 else if(P.cringeT>0){sn='hero-extra';fr=2}
 else if(P.skidT>0&&P.ground&&!carry){sn='hero-more';fr=4}
 else if(P.ground&&carry&&f>=4&&f<=7){sn='hero-more';fr=2;cp=true;legs=f}
 else if(f===0&&tee&&!carry){sn='hero-more';fr=calm?0:Math.floor(T/.36)%2;fl=tee}
 else if(f===0&&P.wetT>0){sn='hero-extra';fr=3}
 else if(f===0&&carry){sn='hero-extra';fr=4;cp=true}
 else if(f===0&&look&&!carry){sn='hero-more';fr=5}
 else if(f===0&&S.cat&&S.cat.purr&&S.cat.pT>.35){var pT=S.cat.pT;sn='hero-pet';fr=pT>7?7:calm?0:Math.floor(pT/.45)%2;fl=S.cat.x<P.x?-1:1}
 else if(f===0&&it2>4&&P.inv<=0){sn='hero-idle';fr=it2<7?Math.floor(it2/.28)%2:it2<10?2:it2<12.5?3:it2<16?4:5}
 if(hang&&IMG['hero-hang'].naturalWidth){var hfr=(P.balloons&&jumpKey()&&P.lift>0)?3:Math.abs(P.vx)>2.5?2:(calm?0:Math.floor(T/.45)%2);c.save();c.translate(P.x,fy);c.scale(P.f,1);c.imageSmoothingQuality='high';c.drawImage(IMG['hero-hang'],hfr*HG.w,0,HG.w,HG.h,-HG.ax*k,-HG.top*k,HG.w*k,HG.h*k);c.restore()}
 else if(ready){var SA=ART[sn],sim=IMG[sn];if(!sim||!sim.naturalWidth){SA=HERO;sim=img;fr=f}if(sim.naturalWidth){var sqv=calm?0:(P.sq||0);c.save();c.translate(P.x,P.y+.04-bob+(P.lo||0));c.scale(fl*(1-sqv*.1),1+sqv*.14);if(rot)c.rotate(rot);c.globalAlpha=al*(P.fadeA==null?1:P.fadeA);c.imageSmoothingQuality='high';if(legs>=0&&img.naturalWidth){var cut=.63;c.save();c.beginPath();c.rect(-2,-cut,4,cut+.3);c.clip();c.drawImage(img,legs*HERO.w,0,HERO.w,HERO.h,-HERO.ax*k,-HERO.base*k,HERO.w*k,HERO.h*k);c.restore();c.beginPath();c.rect(-2,-3,4,3-cut);c.clip()}c.drawImage(sim,fr*SA.w,0,SA.w,SA.h,-SA.ax*k,-SA.base*k,SA.w*k,SA.h*k);c.restore();c.globalAlpha=1}}

 if(P.plate)thing('plate',P.x+P.f*(cp?.68:.45),P.y-(cp?.93:.72),.7,false,'party-things');
 if(P.tissues&&train)art2('train-things','ticket',P.x+P.f*.45-.3,P.y-.85,.6,.35);else if(P.tissues&&family)thing('flask',P.x+P.f*(cp?.66:.45),P.y-(cp?.96:.55),.6,P.f<0,'park-things');else if(P.tissues&&!party)thing('tea',P.x+P.f*.42,P.y-.6,.5);else if(P.tissues)tissueBox(P.x+P.f*(cp?.68:-.4),P.y-(cp?.82:.45),.9);
 if(P.baby>0)babyPic(P.x+P.f*(cp?.66:.35),P.y-(cp?1.2:.85),.8);
 if(P.fast>0&&!calm){c.strokeStyle='rgba(27,27,42,.35)';c.lineWidth=.06;for(var q2=0;q2<3;q2++){c.beginPath();c.moveTo(P.x-P.f*(.5+q2*.12),P.y-.4-q2*.4);c.lineTo(P.x-P.f*(1+q2*.12),P.y-.4-q2*.4);c.stroke()}}
 (L.stops||[]).forEach(function(q){var zx=q.x-1.3,zw2=3.4,zy=MH-2;c.save();c.beginPath();c.rect(zx,zy+.02,zw2,.46);c.clip();c.fillStyle=YEL;c.fillRect(zx,zy,zw2,.5);c.strokeStyle='rgba(27,27,42,.4)';c.lineWidth=.07;c.beginPath();for(var zh=-1;zh<zw2*3;zh++){c.moveTo(zx+zh*.4,zy+.5);c.lineTo(zx+zh*.4+.5,zy)}c.stroke();c.restore();c.strokeStyle=INK;c.lineWidth=.06;c.strokeRect(zx,zy+.02,zw2,.46)});
 if(S.bus&&S.bus.st!=='off'){var bux=S.bus.x-1.7,buw=8.4,bbt=ART['street-things'].items.bus,buh=buw*bbt.h/bbt.w,buy=MH-.22;c.fillStyle='rgba(27,27,42,.25)';c.beginPath();c.ellipse(bux,buy,buw*.47,.14,0,0,6.2832);c.fill();thing('bus',bux,buy-(calm?0:Math.abs(Math.sin(T*9))*.02),buw,false,'street-things');
  if(P.ride){var hf3=IMG['hero-faces'];if(hf3&&hf3.naturalWidth){var hw3=1.05,hh3=hw3*330/340,wx3=bux+.55,wy3=buy-buh*.47;c.save();c.beginPath();c.rect(wx3-.62,wy3-hh3-.1,1.24,hh3+.1);c.clip();c.translate(wx3,wy3);c.scale(-1,1);c.drawImage(hf3,0,0,340,330,-hw3/2,-hh3,hw3,hh3);c.restore()}}}
 if(P.hood){c.fillStyle='rgba(27,27,42,.5)';rr(P.x-.5,P.y-1.75,1,.14,.07);c.fill();c.fillStyle=YEL;rr(P.x-.5,P.y-1.75,Math.max(0,P.hoodT/HOODMAX),.14,.07);c.fill()}
 var placed=[];says.forEach(function(s){bubbleSay(s.t,s.x,s.y,Math.min(1,s.life*2),placed)});
 c.restore();if(titleOn)return;
 if(S.wet>0){var rw=S.wet;c.save();c.beginPath();c.rect(0,sceneY,W,sceneH);c.clip();c.fillStyle='rgba(30,40,70,'+(.24*rw)+')';c.fillRect(0,sceneY,W,sceneH);c.strokeStyle='rgba(215,230,255,'+(.55*rw)+')';c.lineWidth=1.6;c.lineCap='round';c.beginPath();
  var gy=sceneY+(MH-2-camY)*u,rt=calm?0:T;for(var ri2=0;ri2<90;ri2++){var rx=((ri2*137.5+rt*-260-cam*u*.6)%(W+80)+W+80)%(W+80)-40,ry=sceneY+((ri2*71.3+rt*(760+ri2%5*40))%sceneH);c.moveTo(rx,ry);c.lineTo(rx-7,ry+20)}c.stroke();
  if(!calm){c.strokeStyle='rgba(215,230,255,'+(.6*rw)+')';c.lineWidth=1.3;for(var si=0;si<14;si++){var sp2=(T*2.2+si*.37)%1,sx3=((si*211.7+Math.floor(T*2.2+si*.37)*97-cam*u)%W+W)%W;c.beginPath();c.ellipse(sx3,gy+3,2+sp2*9,1+sp2*2.5,0,3.1416,6.2832);c.stroke()}}c.restore()}
 // the display: battery, tea and notes
 var hy=sceneY+10,hs=Math.min(1,(W-200)/520),low=S.batt<=.26,kok=S.keys>=need(),kp=S.keyPop>0?(S.keyPop-=1/60,1+S.keyPop*1.2):1;c.save();c.translate(W-12,hy);c.scale(hs,hs);c.translate(-80,0);
 c.fillStyle='rgba(27,27,42,.9)';rr(-262,0,262,50,12);c.fill();c.strokeStyle=low&&!calm&&Math.floor(T*4)%2?'#ff6a4f':YEL;c.lineWidth=3;c.stroke();
 c.fillStyle=CREAM;c.font='800 10px Montserrat,system-ui,sans-serif';c.textAlign='left';c.textBaseline='middle';c.fillText('SOCIAL BATTERY',-248,12);c.textAlign='right';c.fillStyle=YEL;c.fillText(S.notes+'/3',-14,12);if(IMG.hanger&&IMG.hanger.naturalWidth)c.drawImage(IMG.hanger,ART.hanger.w,0,ART.hanger.w,ART.hanger.h,-52,3,17,17);
 c.strokeStyle=CREAM;c.lineWidth=2.5;rr(-248,21,224,21,6);c.stroke();c.fillStyle=CREAM;rr(-22,27,6,9,2);c.fill();c.fillStyle=S.glow>0?'#fff':S.batt>.5?YEL:S.batt>.26?'#ff9f1c':'#ff4f3a';var bw=216*Math.max(0,S.batt);if(bw>0){rr(-244,25,bw,13,3);c.fill()}
 c.fillStyle='rgba(27,27,42,.9)';for(var qd=1;qd<4;qd++)c.fillRect(-244+54*qd-1,25,2,13);
 c.fillStyle=kok?'rgba(47,125,79,.95)':'rgba(27,27,42,.9)';rr(-430,0,158,50,12);c.fill();c.strokeStyle=YEL;c.lineWidth=3;c.stroke();
 if(IMG.key&&IMG.key.naturalWidth){var kis=38*kp;c.drawImage(IMG.key,0,0,ART.key.w,ART.key.h,-404-kis/2,25-kis/2,kis,kis)}
 c.fillStyle=YEL;c.textAlign='left';c.font='900 '+Math.round(26*kp)+'px Montserrat,system-ui,sans-serif';var kt=String(S.keys);c.fillText(kt,-384,26);var kw2=c.measureText(kt).width;c.font='800 13px Montserrat,system-ui,sans-serif';c.fillStyle=CREAM;c.fillText('/ '+(S.keyT||0),-380+kw2,30);
 c.font='800 9px Montserrat,system-ui,sans-serif';c.textAlign='right';c.fillStyle=kok?'#fff':CREAM;c.fillText(kok?'UNLOCKED':'NEED '+need(),-282,12);
 var hhim=IMG['hero-faces'];if(hhim&&hhim.naturalWidth){var mood=S.batt>.76?0:S.batt>.51?1:S.batt>.26?2:3,ga=S.gyAt==null?9:T-S.gyAt,jolt=(!calm&&ga>=0&&ga<.5)?Math.sin(ga*60)*(1-ga/.5)*5:0,gr=34,gcx=42,gcy=30,pop=(ga>=0&&ga<.25)?1+(1-ga/.25)*.18:1;
   c.save();c.translate(gcx,gcy);c.scale(pop,pop);c.fillStyle=mood>2?'#e0303a':YEL;c.beginPath();c.arc(0,0,gr+3,0,6.2832);c.fill();c.fillStyle=['#fde8b3','#f3dcae','#e3c9a4','#cfae97'][mood];c.beginPath();c.arc(0,0,gr,0,6.2832);c.fill();c.save();c.beginPath();c.arc(0,0,gr,0,6.2832);c.clip();
   var fu=gr*2/312;c.drawImage(hhim,mood*340,0,340,330,jolt-170*fu,-174*fu,340*fu,330*fu);c.restore();
   c.strokeStyle='#1b1b2a';c.lineWidth=2.5;c.beginPath();c.arc(0,0,gr+3,0,6.2832);c.stroke();c.restore()}
 c.restore();
 var zn=zoneAt(P.x,P.y-.5);if(S.zone!==zn.name){S.zone=zn.name;S.zoneT=S.mode==='ready'||train?0:2.6}if(S.zoneT>0){var za=Math.min(1,S.zoneT*2,(2.6-S.zoneT)*4);c.globalAlpha=Math.max(0,za);c.font='800 '+(tall?15:18)+'px Montserrat,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';var zt=zn.name.toUpperCase(),zw2=c.measureText(zt).width+36;c.fillStyle='#1a1a18';var zy=sceneY+Math.max(sceneH*.16,66*hs+40);rr(W/2-zw2/2,zy,zw2,40,10);c.fill();rr(W/2-zw2/2+3,zy+3,zw2-6,29,7);c.strokeStyle=YEL;c.lineWidth=0;c.fillStyle=YEL;c.fillRect(W/2-zw2/2+8,zy+33,zw2-16,3);c.fillText(zt,W/2,zy+19);c.globalAlpha=1}
 if(S.info){var ia=Math.min(1,S.info.t*2,(4-S.info.t)*5),iy=sceneY+sceneH*.3,ih=tall?62:66,ft=4,fb=14;c.globalAlpha=Math.max(0,ia);c.textAlign='center';c.textBaseline='middle';c.font='600 '+(tall?11:13)+'px Montserrat,system-ui,sans-serif';var iw=Math.min(W-24,Math.max(c.measureText(S.info.b).width+44,200)),ix=W/2-iw/2;
  c.fillStyle='rgba(0,0,0,.35)';rr(ix+2,iy+5,iw,ih,13);c.fill();c.fillStyle=YEL;rr(ix,iy,iw,ih,13);c.fill();c.fillStyle='#1a1a18';rr(ix+ft,iy+ft,iw-ft*2,ih-ft-fb,8);c.fill();
  var dw=fb*3.2,dh=fb*.56,dx0=ix+iw-ft-fb*.12-dw,dy0=iy+ih-fb*.22-dh;rr(dx0,dy0,dw,dh,dh/2);c.fill();c.fillStyle=YEL;[.21,.5,.79].forEach(function(q){c.beginPath();c.arc(dx0+dw*q,dy0+dh/2,fb*.135,0,6.2832);c.fill()});
  c.fillStyle=YEL;c.font='800 '+(tall?13:15)+'px Montserrat,system-ui,sans-serif';c.fillText(S.info.a,W/2,iy+ft+15);c.fillStyle='#f6efe0';c.font='600 '+(tall?11:13)+'px Montserrat,system-ui,sans-serif';c.fillText(S.info.b,W/2,iy+ft+(tall?33:35),iw-24);c.globalAlpha=1}
 var ups=[];if(L.list)ups.push('LIST '+(S.list||0)+'/'+L.list.length);if(P.fast>0)ups.push('COFFEE '+Math.ceil(P.fast));if(P.phones>0)ups.push('HEADPHONES '+Math.ceil(P.phones));if(P.shield)ups.push('PHONE: 1 FREE PASS');if(P.plate)ups.push('PLATE: FEEDS '+(P.plateN||1)+' MORE '+((P.plateN||1)>1?'GROUPS':'GROUP'));if(P.tissues)ups.push(L.toll.item);if(P.baby>0)ups.push('BABY '+Math.ceil(P.baby));if(P.balloons)ups.push('BALLOONS: HOLD A TO RISE');if(P.brolly)ups.push('UMBRELLA: HOLD A TO FLOAT');if(ups.length){c.font='800 11px Montserrat,system-ui,sans-serif';c.textAlign='right';c.textBaseline='middle';var ut=ups.join('  ·  '),uw=c.measureText(ut).width+18;c.fillStyle='#1a1a18';rr(W-12-80*hs-uw,sceneY+16+50*hs,uw,22,8);c.fill();c.strokeStyle=YEL;c.lineWidth=2;c.stroke();c.fillStyle=YEL;c.fillText(ut,W-21-80*hs,sceneY+27.5+50*hs)}
 if(look){c.font='800 12px Montserrat,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';var lw=c.measureText('LOOKING AROUND · GAME PAUSED').width+24;c.fillStyle=YEL;rr(W/2-lw/2,sceneY+sceneH-34,lw,24,12);c.fill();c.fillStyle='#1c1611';c.fillText('LOOKING AROUND · GAME PAUSED',W/2,sceneY+sceneH-21)}
 if(!ready){c.fillStyle=CREAM;c.textAlign='center';c.font='600 14px Montserrat,system-ui,sans-serif';c.fillText('Unrolling the carpet…',W/2,sceneY+sceneH/2)}
 // the buttons, laid out like an old handheld
 if(tall){c.fillStyle='#2b2e3a';c.fillRect(0,sceneH,W,H-sceneH);c.fillStyle='#14151c';c.fillRect(0,sceneH,W,4)}
 if((S.mode==='play'||S.mode==='ready')&&!window.__pgclean){var o=stick||{x0:PAD.s.x,y0:PAD.s.y,v:0},sr=PAD.s.r;c.globalAlpha=tall?1:.8;c.fillStyle='#3d4152';c.beginPath();c.arc(o.x0,o.y0,sr,0,6.2832);c.fill();c.strokeStyle='#14151c';c.lineWidth=3;c.stroke();
  c.fillStyle='rgba(246,239,224,.35)';c.font='800 '+Math.round(sr*.4)+'px Montserrat,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText('◀',o.x0-sr*.62,o.y0+1);c.fillText('▶',o.x0+sr*.62,o.y0+1);
  c.fillStyle=stick&&Math.abs(stick.v)>.18?YEL:CREAM;c.beginPath();c.arc(o.x0+o.v*sr*.6,o.y0+(L.laneY?(o.vy||0)*sr*.6:0),sr*.42,0,6.2832);c.fill();c.stroke();
  [['b','B'],['a','A']].forEach(function(q){var b=PAD[q[0]],on=!!btn[q[0]];c.fillStyle=on?YEL:'#c9364a';c.beginPath();c.arc(b.x,b.y,b.r,0,6.2832);c.fill();c.strokeStyle='#14151c';c.lineWidth=3;c.stroke();
   c.fillStyle=on?'#1c1611':CREAM;c.font='800 '+Math.round(b.r*.7)+'px Montserrat,system-ui,sans-serif';c.fillText(q[1],b.x,b.y+1);c.font='700 10px Montserrat,system-ui,sans-serif';c.fillStyle=CREAM;c.globalAlpha=.75;c.fillText(q[0]==='a'?'JUMP':'HOOD UP',b.x,b.y+b.r+12);c.globalAlpha=tall?1:.8});c.globalAlpha=1}}
var last=0,titleOn=true,titleT=0,titleLv=-1,startLv=0;function loop(now){music();var dt=Math.min(.033,(now-last)/1000||0);last=now;T+=dt;if(S&&S.mode==='ending'){S.endT+=dt;if(S.endT>(calm?3:8.5))win()}if(S&&S.mode==='reveal'){S.revT+=dt;var rk=Math.min(1,S.revT/2.6);rk=rk*rk*(3-2*rk);VIEW=(L.view||11)+(MH+1-(L.view||11))*rk;lay();if(S.revT>4.2)win()}
 if(!document.hidden&&ready)update(dt);if(RN||(S&&S.wet>0))rainVol(S&&S.mode==='play'&&!titleOn&&!document.hidden?(S.wet||0):0);draw();requestAnimationFrame(loop)}

// ---- thumbs and keys ----
var ptr={};
function at(e){var b=cv.getBoundingClientRect();return [e.clientX-b.left,e.clientY-b.top]}
function sync(){btn={};for(var id in ptr)if(ptr[id])btn[ptr[id]]=1}
cv.addEventListener('pointerdown',function(e){if(S.mode!=='play'&&S.mode!=='ready')return;e.preventDefault();var q=at(e),hit=null;['a','b'].forEach(function(n){var p=PAD[n];if(Math.hypot(q[0]-p.x,q[1]-p.y)<p.r+18)hit=n});
 if(hit){ptr[e.pointerId]=hit;if(hit==='a')jumpQ=.12;sync()}else if(tall?q[1]<sceneH:q[1]<sceneY+sceneH*.52){if(!look)look={id:e.pointerId,x:q[0],y:q[1]}}   // a finger on the picture itself: drag to look around
 else if(q[0]<W*.55&&!stick){stick={id:e.pointerId,x0:Math.max(PAD.s.r+6,q[0]),y0:q[1],v:0};move(e)}
 try{cv.setPointerCapture(e.pointerId)}catch(_){}});
function move(e){if(look&&e.pointerId===look.id){var q=at(e);lookX=Math.max(-16,Math.min(16,lookX-(q[0]-look.x)/u));lookY=Math.max(-10,Math.min(10,lookY-(q[1]-look.y)/u));look.x=q[0];look.y=q[1];return}if(!stick||e.pointerId!==stick.id)return;stick.v=Math.max(-1,Math.min(1,(at(e)[0]-stick.x0)/(PAD.s.r*.6)));stick.vy=Math.max(-1,Math.min(1,(at(e)[1]-stick.y0)/(PAD.s.r*.6)))}
cv.addEventListener('pointermove',move);
function up(e){if(look&&e.pointerId===look.id)look=null;if(stick&&e.pointerId===stick.id)stick=null;delete ptr[e.pointerId];sync()}cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
addEventListener('keydown',function(e){if(S.mode!=='play'&&S.mode!=='ready')return;var k=e.key.length===1?e.key.toLowerCase():e.key;if(/^(Arrow(Left|Right|Up|Down)|Shift| |[adwszxik])$/.test(k)){if(!e.repeat&&(k==='z'||k===' '||k==='ArrowUp'||k==='w'))jumpQ=.12;keys[k]=1;e.preventDefault()}});
addEventListener('keyup',function(e){var k=e.key.length===1?e.key.toLowerCase():e.key;delete keys[k]});addEventListener('blur',function(){keys={};ptr={};btn={};stick=null;look=null});
$('pggo').addEventListener('click',function(){goFull();$('pgcard').hidden=true;cv.focus()});
(function(){$('pgta').style.backgroundImage='url('+SRC+'title)';var pl=ART.presents,tl=$('pgtl');tl.style.aspectRatio=pl.W+'/'+pl.H;tl.style.backgroundImage='url('+SRC+'presents)';})();
$('pgplay').addEventListener('click',function(){goFull();box.classList.remove('ttl');titleOn=false;$('pgtitle').hidden=true;load(startLv);$('pgintro').hidden=false;$('pgend').hidden=true;menu();$('pgcard').hidden=false;$('pggo').focus()});
function pause(){if(titleOn||(S.mode!=='play'&&S.mode!=='ready'))return;S.pm=S.mode;S.mode='paused';keys={};btn={};stick=null;card('Paused',NAME+' is pretending to check his phone.','','Carry on. Brace yourself.')}
$('pgmenu').addEventListener('click',pause);$('pgnavb').addEventListener('click',function(){pause();$('pgnav').hidden=false;$('pgnavx').focus()});$('pgnavx').addEventListener('click',function(){$('pgnav').hidden=true});
$('pgsnd').classList.toggle('off',muted);$('pgsnd').addEventListener('click',function(){muted=!muted;try{localStorage.setItem('ih_hoodini_mute',muted?'1':'0')}catch(e){}this.classList.toggle('off',muted);wake();if(!muted)sfx('tea')});addEventListener('keydown',function(e){if(e.key==='Escape'||e.key==='p'||e.key==='P')pause()});
$('pgday').addEventListener('click',day);$('pgday2').addEventListener('click',day);$('pgre').addEventListener('click',function(){$('pgcard').hidden=true;load(LI);cv.focus()});$('pgtt').addEventListener('click',function(){$('pgcard').hidden=true;startLv=LI;load(LI);titleOn=true;box.classList.add('ttl');$('pgtitle').hidden=false});
$('pgcb').addEventListener('click',function(){if(S.mode==='paused'){S.mode=S.pm;$('pgcard').hidden=true;cv.focus();return}$('pgcard').hidden=true;if(S.mode==='lost')again();else if(S.mode==='won')load(LI<LV.length-1?LI+1:LI);else reset()});
addEventListener('resize',lay);var askLv=parseInt((/[?&]level=(\d+)/.exec(location.search)||[])[1]||'0',10);if(askLv>1)unlock(Math.min(LV.length,askLv)-1);var lastLv=0;try{lastLv=parseInt(localStorage.getItem('ih_hoodini_last')||'0',10)||0}catch(e){}startLv=askLv>0?askLv-1:Math.min(lastLv,unlocked());load(startLv,true);lay();requestAnimationFrame(loop);
// Hooks for the automatic play-tests.
window.__pg={win:function(){win()},img:function(){return IMG},view:function(){return {cam:cam,camY:camY,u:u,sy:sceneY,W:W,H:H}},S:function(){return S},P:function(){return P},people:function(){return people},items:function(){return items},bubbles:function(){return bubbles},map:MAP,level:function(){return LI},load:load,movers:function(){return movers},bikes:function(){return bikes},tiles:function(){return MAP},ready:function(){return ready},
 look:function(){return [look,lookX,lookY,cam,camY]},sayTest:function(t,x,y){say(t,x,y)},press:function(n,on){if(n==='l'||n==='r'){stick=on?{id:-1,x0:0,y0:0,v:n==='r'?1:-1}:(stick&&stick.v===(n==='r'?1:-1)?null:stick);return}if(on){btn[n]=1;if(n==='a')jumpQ=.12}else delete btn[n]},restart:function(){reset()},music:function(){return [MUS?MUS.playing():null,typeof HMusic,!!AC,muted,titleOn]},step:function(n){for(var i=0;i<n;i++)update(1/60)}};
})();`;

// presents = the site's shared "Introvert Here... presents" title card ({ html, js } from worker.js), shown before the title page.
// Level 6, the train home (Barry, 3 Dec). One long corridor of six coaches, back (F) to front (A), at night. New here:
// h is a SEAT: sit still in one and nobody bothers you and the battery slowly refills, but stay too long and someone takes the seat
// beside you. A refreshments trolley rolls up and down and cannot be jumped: be in a seat or by the toilet when it passes.
// The train reaches his stop after stopTime seconds, and he has to be at the front doors by then. The inspector (Y) in coach B wants the
// ticket (t), which is on the luggage rack back in the Quiet Coach. All the art is stand-ins from other levels for now.
function train() {
  const W = 210, H = 20, G = 17, g = Array.from({ length: H }, () => Array(W).fill("."));
  const put = (x, y, c) => { g[y][x] = c; }, row = (x0, x1, y, c) => { for (let x = x0; x <= x1; x++) put(x, y, c); }, box = (x0, x1, y0, y1, c) => { for (let y = y0; y <= y1; y++) row(x0, x1, y, c); };
  box(0, W - 1, 18, 19, "#"); box(0, 0, 0, 19, "#"); box(W - 1, W - 1, 0, 19, "#");
  row(1, W - 2, 13, "#");   // a low ceiling (Barry, 3 Dec)
  [31, 65, 99, 133, 167].forEach((x) => { box(x, x, 12, 15, "#"); put(x + 2, G, "K"); });   // the ends of the coaches, a doorway in each, and the toilet just inside
  const seats = (...xs) => xs.forEach((x) => row(x, x + 1, G, "h"));
  put(2, G, "S");
  seats(9, 21); put(14, G, "P"); put(17, G, "w"); put(24, G, "W"); put(28, G, "w");                                 // F: boarding
  seats(44, 57); put(39, G, "T"); put(49, G, "P"); put(50, G, "P"); put(61, G, "P"); put(53, 15, "N");   // E: the man on the phone
  seats(74, 84, 93); put(71, G, "w"); put(80, G, "A"); put(97, G, "w");                                                // D: the stag do
  seats(111, 125); put(106, G, "T"); put(115, G, "P"); put(120, G, "P"); put(121, G, "P"); put(118, 16, "t"); put(128, 15, "N");   // C: the Quiet Coach, and the ticket on the rack
  seats(144, 161); put(140, G, "P"); put(152, G, "Y"); put(157, G, "P");                                               // B: tickets, please
  seats(176, 193); put(181, G, "C"); put(188, G, "P"); put(185, 15, "N"); put(204, G, "D");                             // A: the man who wants to tell you about his day, and the doors
  return g.map((r) => r.join(""));
}
const TZ = { wall: "#e9e4d6", dado: "#c9c2ae", rail: "#8d939c", tones: ["#e9e4d6", "#c9c2ae", "#8d939c"], kinds: [], win: false };
const TRAIN = { name: "The Train Home", fc: "#8d6bd6", tag: "Every seat has a talker next to it.", out: "the train", theme: "train", lost: "The 17:42 has claimed another.", talkEvery: 2.2, chaseSpeed: 3.6, chaseWind: .8, chaseRun: 2.6, chaseRest: 3, walkSpeed: 2.2, need: 40, map: keyed(train(), 100, [], { step: 4, unbusy: "h", pre: [[36, 15], [70, 15], [104, 15], [138, 15], [172, 15], [10, 15], [45, 15], [112, 15]] }), upstairs: null,
  zones: [{ ...TZ, x0: 0, x1: 31, name: "Coach F" }, { ...TZ, x0: 31, x1: 65, name: "Coach E" }, { ...TZ, x0: 65, x1: 99, name: "Coach D", sub: "PARTY ON BOARD" }, { ...TZ, x0: 99, x1: 133, name: "Coach C", sub: "QUIET COACH" }, { ...TZ, x0: 133, x1: 167, name: "Coach B" }, { ...TZ, x0: 167, x1: 210, name: "Coach A", sub: "FIRST CLASS" }],
  every: 22, first: 9, camDown: 2, doorsX: [31, 65, 99, 133, 167], racks: [46, 80, 116, 150, 182], stations: ["Dullford", "Lower Mumble", "Small Talk Parkway", "Awkward Junction", "Much Nattering", "Great Yawning", "Banter-on-Sea"], trolleys: [{ x0: 6, x1: 200, speed: 3, at: 200 }, { x0: 6, x1: 200, speed: 3, at: 96 }],
  hideInfo: ["AN EMPTY SEAT", "Push the stick DOWN to sit. Nobody bothers you while you sit, and your battery slowly refills. Do not get comfortable: someone will want the seat next to you."],
  toll: { item: "TICKET", got: "Found it. The inspector is in the next coach along.", name: "TICKETS, PLEASE", block: "No ticket, no further. It fell out of your pocket in the Quiet Coach.", done: "TICKET CLIPPED", doneB: "He has moved on to somebody else. On you go." },
  intro: "Hoodini has made the 17:42. So has everybody else. The doors are at the front and he is at the back. At every station a crowd piles on: be sitting down when it does.",
  signs: [],
  lines: { P: ["Is this the fast one?", "Mind if I squeeze past?", "Going far?", "Ooh, I know your face."], W: ["Sorry! Sorry. Sorry.", "Is the buffet this way?"], T: ["I’m on the TRAIN.", "No, the TRAIN. Hello?", "I said I’ll be LATE.", "Shhh!", "Some of us are trying to READ."],
    C: ["You’ll never guess the day I’ve had.", "So I said to Brian…", "Where was I? Oh yes."], A: ["One of us! One of us!", "Have a can, pal!", "Sing with us!"], Y: ["Tickets, please.", "Ticket, sir?", "No ticket, no travel."], Yok: ["Thank you, sir. Mind the gap."], pit: ["You fell onto the track. Somehow."] },
  ann: ["We apologise for the delay. This is due to a delay.", "The buffet is closed. It was never open.", "Please keep your belongings, and your feelings, to yourself.", "This is the Quiet Coach. That is not a suggestion."] };

// Level 7, his own street (Barry, 3 Dec): the finale. A street at night, built on the high street's workings. New here:
// the neighbours (C) point and come at him; Hood Up works as everywhere else (Barry, 4 Dec: players rely on it), and so does standing still behind something (h).
// Security lights sweep on and off outside some houses. His cat comes to meet him: she refills the battery while he stands still with
// her, and goes to be fussed by the group round the skip, which keeps them busy. Home is the front door at the far end.
// Stand-ins: the houses, hiding places, lights, cat and ending are drawn in code; the people are borrowed from the high street.
function homeStreet() {
  const W = 200, H = 20, G = 17, g = Array.from({ length: H }, () => Array(W).fill("."));
  const put = (x, y, c) => { g[y][x] = c; }, row = (x0, x1, y, c) => { for (let x = x0; x <= x1; x++) put(x, y, c); }, box = (x0, x1, y0, y1, c) => { for (let y = y0; y <= y1; y++) row(x0, x1, y, c); };
  box(0, W - 1, 18, 19, "#"); box(0, 0, 0, 19, "#"); box(W - 1, W - 1, 0, 19, "#");
  put(2, G, "S");
  row(12, 13, G, "h"); put(20, G, "P"); row(27, 28, G, "h"); put(33, G, "C");                                  // the corner: a hedge, a neighbour, the post box, the first one who comes at you
  row(40, 43, G, "h"); put(50, G, "C"); row(54, 55, G, "P"); row(58, 59, G, "h"); put(64, G, "C"); put(46, 13, "N");     // the chatty end: a parked car, neighbours close together, the bins
  put(70, G, "K"); row(82, 83, G, "h"); row(94, 95, G, "h"); row(106, 107, G, "h"); put(111, G, "C"); put(88, 13, "N");  // the security lights
  put(118, G, "K"); row(126, 127, G, "h"); row(135, 138, G, "P"); row(142, 143, G, "h");                                // the cat, then the group round the skip
  put(146, G, "K"); put(150, G, "C"); row(154, 155, G, "h"); row(166, 167, G, "h"); row(170, 171, G, "P"); row(176, 177, G, "h"); put(160, 13, "N");   // next door
  put(192, G, "D");
  return g.map((r) => r.join(""));
}
const HZ = { wall: "#141a33", dado: "#141a33", rail: "#141a33", tones: ["#2b3555", "#232b47", "#1b2238"], kinds: [], win: false, night: true };
const HOME = { name: "The Home Run", fc: "#f2f0ea", tag: "So close. The neighbours are out.", out: "the street", theme: "street", home: true, lost: "So close. He could see his own front door.", talkEvery: 2.4, chaseSpeed: 3.7, chaseWind: .9, chaseRun: 2.6, chaseRest: 3.2, walkSpeed: 2.2, need: 40, map: offWindows(keyed(homeStreet(), 100, [], { unbusy: "h", pre: [[32, 15], [33, 14], [34, 15], [112, 15], [113, 14], [114, 15]] }), HOME_TWITCH), upstairs: null,
  zones: [{ ...HZ, x0: 0, x1: 34, name: "The Corner" }, { ...HZ, x0: 34, x1: 70, name: "The Chatty End" }, { ...HZ, x0: 70, x1: 112, name: "Neighbourhood Watch" }, { ...HZ, x0: 112, x1: 148, name: "The Skip" }, { ...HZ, x0: 148, x1: 200, name: "Next Door" }],
  hides: { 12: "hedge", 27: "postbox", 40: "car", 58: "bins", 82: "hedge", 94: "hedge", 106: "bins", 126: "bins", 142: "hedge", 154: "hedge", 166: "bins", 176: "hedge" },
  watch: { x0: 9, x1: 182, at: 96, speed: 2.5, beam: 4.4 }, gate: { x: 186.5 }, twitch: HOME_TWITCH,
  lights: [{ x0: 74, x1: 79, ph: 0, lx: 76.85 }, { x0: 85, x1: 90, ph: 1.4, lx: 87.45 }, { x0: 96, x1: 101, ph: 2.8, lx: 98.05 }, { x0: 159, x1: 164, ph: .7, lx: 161.65 }], skip: { x: 136.5 },
  cat: { at: 120, fuss: [{ x: 137, x0: 134, x1: 140 }] },
  hideInfo: ["A HIDING PLACE", "Stand still behind it and nobody can see you. It does not use up your hood."],
  intro: "Two hundred yards from his own front door. Everybody on this street knows him by name.",
  signs: [],
  lines: { P: ["Evening!", "You’re back late!", "Did you get our card?", "We must have you round."], C: ["There he is!", "Just the man! Quick word.", "Have you SEEN the skip?", "You’re back late!"], light: ["Who’s that? Oh, it’s YOU!", "Thought it was a fox. Hello!", "Evening! Bins are tomorrow, you know."], watch: ["Evening! Just doing my rounds.", "Halt! Oh. It’s you.", "Have you seen anyone suspicious? In a hoodie?"], twitch: ["Yoo-hoo!", "I can SEE you!", "Coo-ee! Up here!"], gate: ["You’re back late!", "Just the man. Have you got a minute?", "I know it’s you in there.", "Not so fast. About the hedge."], gateCat: ["Oh, hello, puss! Who’s a good girl?"], pit: ["You fell off the kerb."] } };

// LIVE_LEVELS: how many levels the real site shows (Barry, 27 Nov, the day before launch: the office and the high street are finished;
// the house party, the park and the supermarket still have stand-in art and have only been played by Barry). The preview shows them all.
const LIVE_LEVELS = 7,   // launched in full, 4 Dec (Barry: "launch it")
   LIVE_SOON = "That’s all for now. The house party is next, and he is dreading it.";
export function platformPage(page, hub, v, presents, preview, origin) {
  const ALL = [LEVEL, STREET, PARTY, FAMILY, SHOP, TRAIN, HOME], shown = preview ? ALL : ALL.slice(0, LIVE_LEVELS), soon = shown.length < ALL.length ? LIVE_SOON : "He is home. That is the whole day.";
  const j = (x) => JSON.stringify(x).replace(/</g, "\\u003c");
  const script = CLIENT.replace("__LEVELS__", () => j(shown)).replace("__NAME__", () => j(HERO_NAME)).replace("__ART__", () => j({ hero: ART.hero, "flat-people": ART["flat-people"], "flat-movers": ART["flat-movers"], "flat-things": ART["flat-things"], "flat-decor": ART["flat-decor"], "street-people": ART["street-people"], "street-movers": ART["street-movers"], "street-bike": ART["street-bike"], "street-things": ART["street-things"], "street-shops": ART["street-shops"], "party-host": ART["party-host"], "party-dancer": ART["party-dancer"], "party-people": ART["party-people"], "party-things": ART["party-things"], "party-decor": ART["party-decor"], "party-criers": ART["party-criers"], "park-play": ART["park-play"], "park-things": ART["park-things"], "park-decor": ART["park-decor"], "park-people": ART["park-people"], "park-kid": ART["park-kid"], "park-parents": ART["park-parents"], "hero-idle": ART["hero-idle"], "hero-hang": ART["hero-hang"], presents: ART.presents, "hero-hood": ART["hero-hood"], "hero-extra": ART["hero-extra"], "hero-more": ART["hero-more"], "park-cast": ART["park-cast"], "park-mega": ART["park-mega"], key: ART.key, hanger: ART.hanger, "street-rain": ART["street-rain"], "shop-people": ART["shop-people"], "shop-movers": ART["shop-movers"], "shop-things": ART["shop-things"], "shop-decor": ART["shop-decor"], "shop-walkers": ART["shop-walkers"], "shop-people2": ART["shop-people2"], "train-people": ART["train-people"], "train-teller": ART["train-teller"], "home-people": ART["home-people"], "home-twitch": ART["home-twitch"], "home-watch": ART["home-watch"], "home-jogger": ART["home-jogger"], "home-lead": ART["home-lead"], "home-gate": ART["home-gate"], "hero-pet": ART["hero-pet"], "home-pet": ART["home-pet"], "level-tiles": ART["level-tiles"], "party-host3": ART["party-host3"], "home-chaser": ART["home-chaser"], "home-cat": ART["home-cat"], "home-houses": ART["home-houses"], "home-things": ART["home-things"], "home-ending": ART["home-ending"], "train-walk": ART["train-walk"], "train-seated": ART["train-seated"], "hero-sit": ART["hero-sit"], "train-loud": ART["train-loud"], "train-stag": ART["train-stag"], "train-staff": ART["train-staff"], "train-things": ART["train-things"], "train-platform": ART["train-platform"], "street-furn": ART["street-furn"], "party-furn": ART["party-furn"], "party-stairs": ART["party-stairs"], "shop-front": ART["shop-front"], "park-relatives": ART["park-relatives"], "park-band": ART["park-band"], "park-goers": ART["park-goers"], "party-conga": ART["party-conga"], "party-host2": ART["party-host2"], "party-argue": ART["party-argue"], "party-upstairs": ART["party-upstairs"], "party-queue2": ART["party-queue2"], "party-sing": ART["party-sing"], "street-builders": ART["street-builders"], "party-guests": ART["party-guests"], "party-couple": ART["party-couple"], "street-queue": ART["street-queue"], "street-sale": ART["street-sale"], "street-rain2": ART["street-rain2"], "shop-walkers2": ART["shop-walkers2"], "shop-staff": ART["shop-staff"], "gary-heads": ART["gary-heads"], "hero-faces": ART["hero-faces"] })).replace("__SOON__", () => j(soon)).replace("__FAILS__", () => j(FAILS)).replace("__GRADES__", () => j(GRADES)).replace("__DAYS__", () => j(DAYS)).replace("__SRC__", () => j(hub.path + "/hoodini?v=" + v + "&a=")) + "\n" + MUSIC_JS + SFX_JS + "\nvar HTUNES=" + j(TUNES) + ";";
  const opening = presents ? presents.js + "\nihPresents('hoodini',false);(function(){var t=document.getElementById('pgtitle'),o=document.getElementById('dzi');if(!o||!o.isConnected)return;t.classList.add('wait');new MutationObserver(function(){if(o.classList.contains('bye')||!o.isConnected)t.classList.remove('wait')}).observe(o,{attributes:true})})();" : "";
  const html = page(TITLE, `${presents ? presents.html : ""}<style>${CSS}</style><div class="pg ttl" id="pg">
<link href="https://fonts.googleapis.com/css2?family=Caveat:wght@700&display=swap" rel="stylesheet"><canvas id="pgc" tabindex="0" role="img" aria-label="A side-scrolling platform game set in an office, starring ${HERO_NAME}, a small figure in a navy hoodie. Use the on-screen thumb pad to run, A to jump and B to put your hood up. On a keyboard: arrow keys to run, Z or Space to jump, X or Shift to put your hood up."></canvas>
<button type="button" class="pm" id="pgmenu" aria-label="Pause and menu"><i></i><i></i></button><button type="button" class="pm snd" id="pgsnd" aria-label="Sound on or off">♪</button><button type="button" class="pm mnu" id="pgnavb" aria-label="Site menu"><i></i><i></i><i></i></button><a class="pm out" id="pgout" href="/uk" aria-label="Leave the game">✕</a>
<div class="nv" id="pgnav" hidden><div class="thing"><img src="/logo-ER-wide.png?v=5" alt="Introvert Here: The Escape Room"><p class="big"><a href="${hub.path}">Back to the Escape Room</a><a href="/uk/shop">Shop</a><a href="/uk/basket">Basket</a></p><p class="sml"><a href="/terms">Terms</a><a href="/returns">Returns</a><a href="/privacy">Privacy</a><a href="/contact">Contact</a><a href="/?change=1">Change country</a></p><button class="btn" id="pgnavx" type="button">Back to the game</button></div></div>
<div class="tp" id="pgtitle"><div class="tp-art" id="pgta" role="img" aria-label="${TITLE}"></div><i class="tp-logo" id="pgtl" role="img" aria-label="Introvert Here… presents"></i><p class="tp-go"><button class="btn" id="pgplay" type="button">Play</button><a href="${hub.path}">Back to the room</a></p><p class="tp-turn">Turn your phone sideways to play</p></div>
<div class="card" id="pgcard" hidden><div class="thing">
<div id="pgintro"><p class="pre">Introvert Here…</p><h1>${TITLE}</h1>
<p id="pgintrop">${LEVEL.intro}</p><p class="lv" id="pglv"></p>
<details class="how"><summary>How to play</summary><ul><li><b>Left thumb</b> steers. <b>A</b> jumps: hold it to jump higher, and steer in the air.</li><li><b>B</b> is Hood Up: he pulls his drawstrings tight and shuffles along, and nobody notices him for a couple of seconds. It’s the only way through a low ceiling.</li><li><b>Touch a person or a speech bubble</b> and it costs a quarter of your social battery.</li><li><b>Keys:</b> there are 100 in each level. Collect 40 to unlock the way out.</li><li><b>Do Not Disturb signs:</b> three are hidden in each level. Each one recharges your battery completely.</li><li><b>Quiet rooms</b> save your place. <b>Power-ups glow</b>, and each one tells you what it does when you pick it up.</li><li><b>Drag the picture</b> to look around before you leap. The game waits while you do.</li><li><b>Top left:</b> pause, sound, and the menu back to the shop.</li></ul>
<p class="sm">On a computer: arrow keys, Z or Space to jump, X or Shift for Hood Up, Escape to pause.</p></details>
<p class="go"><button class="btn" id="pggo" type="button">Sneak out</button><button class="btn alt" id="pgday2" type="button" hidden>The whole day</button><a href="${hub.path}">Back to the room</a></p></div>
<div id="pgend" hidden><p class="pre">Introvert Here…</p><h2 id="pgch"></h2><p id="pgcp"></p><div id="pgsheet" hidden></div><p class="sm" id="pgcs"></p>
<p class="go"><button class="btn" id="pgcb" type="button">Go again</button><button class="btn alt" id="pgshare" type="button" hidden>Share the day</button><button class="btn alt" id="pgre" type="button">Start level again</button><button class="btn alt" id="pgtt" type="button">Title page</button><button class="btn alt" id="pgday" type="button" hidden>The whole day</button><a href="${hub.path}">Back to the room</a></p><p class="sm" id="pglvh" hidden style="margin:9px 0 5px">Or pick a level:</p><p class="lv" id="pglv2" style="margin:0"></p></div>
</div></div></div>`, { nav: "hub", body: "stealth", desc: SHARE_DESC, script: script + "\n" + opening });
  // What WhatsApp, Facebook and the rest show when the link is shared: the title art and one line (Barry, 4 Dec).
  const at = (origin || "https://introverthere.com") + hub.path + "/hoodini", e = (t) => t.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  return html.replace("</head>", () => `<meta property="og:type" content="website"><meta property="og:site_name" content="Introvert Here"><meta property="og:title" content="${e(TITLE)}"><meta property="og:description" content="${e(SHARE_DESC)}"><meta property="og:url" content="${at}"><meta property="og:image" content="${at}?a=social"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"></head>`);
}
