/* @ds-bundle: {"format":4,"namespace":"IslandsUI","components":[{"name":"Panel"},{"name":"Button"},{"name":"Tooltip"},{"name":"InventorySlot"},{"name":"WritBar"},{"name":"Inscription"},{"name":"AbilitySlot"},{"name":"HealthBar"},{"name":"PoiseBar"},{"name":"ChargeMeter"},{"name":"Reticle"},{"name":"Sigil"},{"name":"Seal"},{"name":"Prompt"},{"name":"Toast"},{"name":"Ring"},{"name":"XpBar"}]} */
(function () {
  "use strict";
  var OLD = {"א": [".....", ".....", "#...#", ".#.##", "..#..", "##.#.", "#...#", "....."], "ב": [".....", ".....", "####.", "...#.", "...#.", "...#.", "#####", "....."], "ג": ["...", "...", "##.", "..#", "..#", ".##", "#.#", "..."], "ד": [".....", ".....", "#####", "...#.", "...#.", "...#.", "...#.", "....."], "ה": [".....", ".....", "####.", "....#", "#...#", "#...#", "#...#", "....."], "ו": ["..", "..", "##", ".#", ".#", ".#", ".#", ".."], "ז": ["...", "...", "###", ".#.", ".#.", ".#.", ".#.", "..."], "ח": ["......", "......", "#####.", ".#...#", ".#...#", ".#...#", ".#...#", "......"], "ט": [".....", ".....", "#.##.", "#...#", "#...#", ".#..#", ".###.", "....."], "י": ["..", "..", "##", ".#", ".#", "..", "..", ".."], "כ": ["....", "....", "###.", "...#", "...#", "...#", "###.", "...."], "ל": ["#...", "#...", "####", "...#", "...#", "..#.", ".#..", "...."], "מ": ["......", "......", "#..##.", ".###.#", ".#...#", ".#...#", ".#.###", "......"], "נ": ["...", "...", "##.", "..#", "..#", "..#", "###", "..."], "ס": ["......", "......", "#####.", ".#...#", ".#...#", "..#..#", "..###.", "......"], "ע": [".....", ".....", "#...#", ".#..#", "..#.#", "...#.", ".##..", "#...."], "פ": [".....", ".....", ".###.", "#...#", "##..#", "....#", "#####", "....."], "צ": [".....", ".....", "#...#", ".#..#", "..##.", "...#.", "#####", "....."], "ק": ["....", "....", "###.", "...#", "#..#", "#..#", "#.#.", "#..."], "ר": ["....", "....", "###.", "...#", "...#", "...#", "...#", "...."], "ש": [".....", ".....", "#.#.#", "#.#.#", "###.#", "#...#", "####.", "....."], "ת": ["......", "......", "#####.", ".#...#", ".#...#", ".#...#", "##...#", "......"], "ך": ["...", "...", "###", "..#", "..#", "..#", "..#", "..#"], "ם": ["......", "......", "#####.", ".#...#", ".#...#", ".#...#", ".#####", "......"], "ן": ["...", "...", "##.", "..#", "..#", "..#", "..#", "..#"], "ף": ["....", "....", ".##.", "#..#", "##.#", "...#", "...#", "...#"], "ץ": [".....", ".....", "#...#", ".#..#", "..##.", "...#.", "...#.", "...#."]};
  var CHOIR = {"Pa": ["#....##", "##..#.#", ".#..##.", ".#.##..", ".#.#...", ".###...", "..##...", "..#...."], "Veh": ["#####..", ".#...#.", ".#...#.", ".####..", ".#...##", ".#....#", ".#...##", "######."], "Ged": ["..####.", ".##....", "##.....", "##.###.", "#..#.##", "##...##", ".##..#.", "..###.."], "Gal": ["##.###.", "##..##.", "...##..", "..##...", "..##...", ".##....", "##.####", "##.#..#"], "Or": ["...####", "......#", ".#...#.", "..#.#..", "..##...", ".##....", "#..##..", "...####"], "Un": ["#.....#", ".#...#.", "..###..", "..###..", "..###..", ".#...#.", "#.....#", "......."], "Graph": ["#######", "##...##", ".....#.", ".....#.", "....##.", "....#..", "...##..", "...#..."], "Tal": ["..####.", ".##...#", "##.....", "#..##..", "##..##.", "##.....", ".##...#", "..####."], "Gon": ["######.", "#...##.", "....##.", "....##.", "....##.", "....##.", "....###", "....###"], "GonY": ["######.", "#...##.", "....##.", "....##.", ".#..##.", "....##.", "....###", "....###"], "Na": [".#.###.", "#.##..#", "#..#..#", "#..#..#", "#..#..#", "#..#.##", "#..#.#.", "#..#..."], "Ur": [".....#.", "....##.", "#..##..", "####...", "#.##...", ".##.#..", ".#...#.", "#.....#"], "Mals": ["..###..", ".#...#.", "#.....#", "#.....#", "#.....#", ".#...#.", "##...##", "##...##"], "Ger": ["###.###", ".#####.", ".##.##.", ".##.##.", ".##.##.", ".##.##.", "###.###", "......."], "Drux": ["#####..", "....##.", "....#..", ".####..", "....##.", ".....#.", "##..##.", ".####.."], "Pal": ["#######", "#....##", "##.....", "##.....", "##.....", "##.....", "##.....", "###...."], "Med": ["..##...", "..##...", ".##....", ".##....", ".##....", "##....#", "##...##", "######."], "Don": [".####..", "##...#.", "##.....", ".####..", "#.....#", "#......", "##....#", ".#####."], "Ceph": ["######.", ".#...##", ".#....#", ".#...##", ".#####.", ".#.....", ".#.....", "###...."], "Van": [".##....", "#.##...", "..##...", "...##..", "..####.", ".##.##.", "##...##", "#.....#"], "Fam": ["#####..", "#...##.", "....##.", "...##..", "...##..", "..##...", "..##..#", "...####"], "Gisg": ["......#", ".....##", ".....#.", "....##.", "...##..", "..###..", "####...", "###...."]};            /* the Choir hand: Dee's letter name -> 8 rows, 7 px wide; traced from Sloane MS 3188 f.104 */
  var CHOIR_ORDER = ["Pa", "Veh", "Ged", "Gal", "Or", "Un", "Graph", "Tal", "Gon", "Na", "Ur", "Mals", "Ger", "Drux", "Pal", "Med", "Don", "Ceph", "Van", "Fam", "Gisg"];
  var CHOIR_LATIN = {"b": "Pa", "c": "Veh", "g": "Ged", "d": "Gal", "f": "Or", "a": "Un", "e": "Graph", "m": "Tal", "i": "Gon", "h": "Na", "l": "Ur", "p": "Mals", "q": "Ger", "n": "Drux", "x": "Pal", "o": "Med", "r": "Don", "z": "Ceph", "u": "Van", "s": "Fam", "t": "Gisg", "j": "Gon", "y": "GonY", "k": "Veh", "v": "Van"}; /* latin letter -> Dee's name; w is Van Van */                /* the Old Letters: letter -> 8 rows of 5 px (ascender, 6-row body, descender) */
  var ALEPHBET = "אבגדהוזחטיכלמנסעפצקרשת";      /* the 22 letters in alphabet order */
  var TO_FINAL = { "\u05db": "\u05da", "\u05de": "\u05dd", "\u05e0": "\u05df", "\u05e4": "\u05e3", "\u05e6": "\u05e5" };
  var FROM_FINAL = { "\u05da": "\u05db", "\u05dd": "\u05de", "\u05df": "\u05e0", "\u05e3": "\u05e4", "\u05e5": "\u05e6" };
  /* Hard rule (Workstreams rule 7): the Tetragrammaton and the title read in its place never appear.
     Hebrew patterns are alphabet positions (0 = aleph, -1 = any letter), so the name is not written here in any script.
     The any-letter patterns also block pixel look-alikes, since yod and vav differ only in height at 5 px. */
  var BANNED_POS = [
    [9, 4, -1, 4], [-1, 4, 5, 4], [9, 4, 5],          /* the name, any one letter swapped, and its short form */
    [9, 7, 5, 4], [9, 7, 5, 7], [9, 4, 5, 7],          /* he and chet differ by one pixel gap */
    [0, 3, 13, 9], [0, 3, 5, 13, 9],                    /* the title read in its place, with and without vav */
    [0, 19, 13, 9], [0, 19, 5, 13, 9]                   /* dalet and resh differ by one pixel of overhang */
  ];
  /* Generated Names are stricter: they also never contain yod-he at all. */
  var STRICT_POS = [[9, 4]];
  /* Latin and Greek spellings, stored as code points for the same reason. */
  var BANNED_CP = [[121,104,119,104],[121,104,118,104],[106,104,119,104],[106,104,118,104],[121,97,104,119,101,104],[121,97,104,118,101,104],[121,97,104,118,101],[106,97,104,119,101],[106,101,104,111,118,97],[105,101,104,111,118,97],[97,100,111,110,97,105],[953,945,969],[960,953,960,953],[945,948,969,957,945,953]];
  var BANNED_TXT = BANNED_CP.map(function (a) { return String.fromCharCode.apply(null, a); });
  /* The Choir hand has one letter for I/J/Y (Gon), one for U/V/W (Van) and one for C/K (Veh), so text is also checked
     folded that way: every spelling of the name and the title read in its place collapses onto these runs, plus the Choir word for "Lord". */
  var FOLD_CP = [[105,104,117,104],[105,101,104,111,117,97],[105,97,104,117,101],[97,100,111,110,97,105],[105,104,115,104,117,104]];
  var CHOIR_ONLY = String.fromCharCode(101,110,97,105); /* Angelical 'Lord': blocked in Choir-hand text only */
  var FOLD_TXT = FOLD_CP.map(function (a) { return String.fromCharCode.apply(null, a); });
  function fold(str) {
    return String(str || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, "")
      .replace(/[jy]/g, "i").replace(/[vw]/g, "u").replace(/k/g, "c").replace(/u+/g, "u");
  }
  var SATURN = { 4: [0, 0], 9: [1, 0], 2: [2, 0], 3: [0, 1], 5: [1, 1], 7: [2, 1], 8: [0, 2], 1: [1, 2], 6: [2, 2] };
  var ICONS = {"toast-chart": ["........", "......gg", ".....ga.", "....ga..", "...ga...", "..ga....", ".aa.....", "ll......"], "toast-foot": ["..ll....", ".l..l...", "..ll.l..", ".ll.l...", "..l..l..", "..l.ll..", "...l....", "........"], "toast-scratch": ["l.......", ".l..l...", "..l..l..", "...l..l.", "l...l...", ".l...l..", "..l...l.", "........"], "toast-tablet": [".oooooo.", "ovvvvvvo", "ovdvdvvo", "ovvvvvvo", "ovdvdvvo", "ovvvvvvo", ".oooooo.", "........"], "toast-ember": ["....e...", "...ea...", "..eag...", "..agga..", ".eaggae.", ".eaaaae.", "..eeee..", "........"], "toast-anchor": ["...ll...", "..l..l..", "...ll...", "....l...", "l...l..l", "l...l..l", ".l.ll.l.", "..lll..."], "toast-bell": ["...ll...", "..llll..", ".llllll.", ".llllll.", ".llllll.", "llllllll", "...ll...", "........"], "sparkglass": ["................", "........o.......", ".......ogo......", "......ogao......", "..o...ogao..o...", ".ogo.ogaao.oao..", ".oaoogaaaeooaeo.", ".oaeoaaaaeooaeo.", "..oeoaaaeeo.oo..", "...ooaaeeeo.....", "....oaeeeeo.....", "....oeeeeo......", ".....oooo.......", "................", "................", "................"], "hookblade": ["................", "..........ooo...", ".........olllo..", "........ollvdoo.", ".......ollvoolo.", "......ollvo.oo..", ".....ollvo......", "....ollvo.......", "...ollvo........", "..oevvo.........", ".oeeoo..........", "oeuo............", "ouo.............", "oo..............", "................", "................"], "ration": ["................", "................", "................", ".....oooooo.....", "....onnnnnno....", "...onssssssno...", "..onsssassssno..", "..onssseasssno..", "..onssssssssno..", "..oonnnnnnnnoo..", "...ouuuuuuuuo...", "....oooooooo....", "................", "................", "................", "................"], "tonic": ["................", "......oooo......", "......oneo......", "......oooo......", ".......olo......", "......oldlo.....", ".....oldddlo....", "....oggggggdo...", "....ogaaaaagdo..", "....oaaaeaaado..", "....oaeeaaaado..", ".....oaaaaado...", "......ooooo.....", "................", "................", "................"], "bomb": ["................", "..........g.....", ".........gag....", "........e.g.....", ".......e........", ".....oooo.......", "....obbbbo......", "...obdbbbbo.....", "..obdbbbbbbo....", "..obbbbbbbbo....", "..obbbbbbbko....", "..obbbbbbkko....", "...obbbkkko.....", "....oooooo......", "................", "................"], "lunge": ["................", "................", "................", "...........oo...", "...........ogo..", "..oooooooooogao.", "..olllllllllgao.", "..oooooooooogao.", "...........ogo..", "...........oo...", "................", "................", "................", "................", "................", "................"], "lock": ["................", "................", "................", "......oooo......", ".....obbbbo.....", ".....ob..bo.....", ".....ob..bo.....", "....oooooooo....", "....oddkkddo....", "....oddkkddo....", "....odddkddo....", "....odddkddo....", "....oddddddo....", "....oooooooo....", "................", "................"], "reticle": ["................", ".oooo......oooo.", ".ollo......ollo.", ".oloo......oolo.", ".oo..........oo.", "................", "......oooo......", "......oggo......", "......oggo......", "......oooo......", "................", ".oo..........oo.", ".oloo......oolo.", ".ollo......ollo.", ".oooo......oooo.", "................"]};
  var PAL = {"o": ["ui-outline", "#1c2147"], "k": ["hollow-deep", "#2a2540"], "b": ["hollow-below", "#5b5478"], "d": ["hollow-dusk", "#a99fc4"], "v": ["hollow-lavender", "#d9d2e9"], "l": ["hollow-light", "#f4efe6"], "g": ["spark-glow", "#ffe7a3"], "a": ["spark-amber", "#f2b65a"], "e": ["spark-ember", "#c9733a"], "r": ["choir-flame-deep", "#b5402e"], "s": ["husk-shell", "#e8e2d6"], "c": ["husk-core", "#fff4c7"], "u": ["unwritten-tar", "#5e5448"], "n": ["unwritten-sail", "#8c7f6e"]};
  var SVGNS = "http://www.w3.org/2000/svg";

  function el(tag, cls, kids) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    add(n, kids);
    return n;
  }
  function add(n, kids) {
    if (kids == null) return n;
    if (!Array.isArray(kids)) kids = [kids];
    kids.forEach(function (k) {
      if (k == null || k === false) return;
      n.appendChild(typeof k === "string" || typeof k === "number" ? document.createTextNode(String(k)) : k);
    });
    return n;
  }
  function svg(w, h) {
    var s = document.createElementNS(SVGNS, "svg");
    s.setAttribute("viewBox", "0 0 " + w + " " + h);
    s.setAttribute("shape-rendering", "crispEdges");
    s.setAttribute("aria-hidden", "true");
    return s;
  }
  function rect(s, x, y, w, attrs) {
    var r = document.createElementNS(SVGNS, "rect");
    r.setAttribute("x", x); r.setAttribute("y", y); r.setAttribute("width", w); r.setAttribute("height", 1);
    for (var k in attrs) r.setAttribute(k, attrs[k]);
    s.appendChild(r);
  }

  /* ---------- The Old Letters ---------- */
  function baseLetters(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = FROM_FINAL[str[i]] || str[i];
      var k = ALEPHBET.indexOf(c);
      if (k >= 0) out.push(k);
    }
    return out;
  }
  function hasPattern(seq, list) {
    list = list || BANNED_POS;
    for (var p = 0; p < list.length; p++) {
      var pat = list[p];
      for (var i = 0; i + pat.length <= seq.length; i++) {
        var ok = true;
        for (var j = 0; j < pat.length; j++) if (pat[j] !== -1 && seq[i + j] !== pat[j]) { ok = false; break; }
        if (ok) return true;
      }
    }
    return false;
  }
  function plain(str) {
    return str.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-zα-ω]/g, "").replace(/ς/g, "σ");
  }
  /* True when no run of letters spells the Tetragrammaton or the title read in its place, read in either direction,
     with spaces, line breaks and final forms ignored. Check every generated or player-typed run. */
  function safeLetters(str, strict, choir) {
    str = String(str || "");
    var seq = baseLetters(str), rev = seq.slice().reverse();
    if (hasPattern(seq) || hasPattern(rev)) return false;
    if (strict && (hasPattern(seq, STRICT_POS) || hasPattern(rev, STRICT_POS))) return false;
    var t = plain(str), r = t.split("").reverse().join("");
    for (var i = 0; i < BANNED_TXT.length; i++) if (t.indexOf(BANNED_TXT[i]) >= 0 || r.indexOf(BANNED_TXT[i]) >= 0) return false;
    var f = fold(str), fr = f.split("").reverse().join("");
    for (var k = 0; k < FOLD_TXT.length; k++) if (f.indexOf(FOLD_TXT[k]) >= 0 || fr.indexOf(FOLD_TXT[k]) >= 0) return false;
    if (choir && (f.indexOf(CHOIR_ONLY) >= 0 || fr.indexOf(CHOIR_ONLY) >= 0)) return false;
    return true;
  }
  function lcg(h) { return (h * 1103515245 + 12345) >>> 0; }
  function rng(seed) {   /* mulberry32: even letter choice, no repeating cycles */
    var a = seed >>> 0;
    return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  /* A deterministic Name of `count` Old Letters; `context` is the text it must stay safe beside (the seal, other lines).
     No letter repeats back to back. */
  function spellName(count, seed, context) {
    var out = "", r = rng(seed || 7), ctx = context || "";
    for (var i = 0; i < count; i++) {
      for (var tries = 0; tries < 50; tries++) {
        var c = ALEPHBET[Math.floor(r() * ALEPHBET.length)];
        if (c === out[out.length - 1]) continue;
        if (safeLetters(ctx + out + c, true)) { out += c; break; }
      }
    }
    return out;
  }
  /* Final forms on the last letter of each word. */
  function withFinals(str) {
    return str.replace(/([כמנפצ])(?=\s|$)/g, function (m) { return TO_FINAL[m]; });
  }
  /* One Old Letter as an SVG, 8 px tall and as wide as the letter (2-6 px; static is 5).
     state: lit | draining | dark | dead | ink (currentColor) | static. */
  function glyph(letter, state, seed) {
    var rows = OLD[letter];
    if (!rows || state === "static") {
      var h = (seed || 3) >>> 0; rows = [];
      for (var y = 0; y < 8; y++) { var r = ""; for (var x = 0; x < 5; x++) { h = lcg(h); r += (y > 1 && y < 7 && (h >>> 16) % 3 === 0) ? "#" : "."; } rows.push(r); }
      state = "static";
    }
    var w = rows[0].length, s = svg(w, 8);
    s.style.setProperty("--gw", w);
    rows.forEach(function (row, y) {
      for (var x = 0; x < row.length; x++) {
        if (row[x] !== "#") continue;
        var x2 = x; while (row[x2 + 1] === "#") x2++;
        rect(s, x, y, x2 - x + 1, { "class": "io-glyph-" + (state || "ink") });
        x = x2;
      }
    });
    return s;
  }

  /* One Choir-hand letter (Lore §4.5) as an SVG, 8 px tall and 7 wide. state: trace (pale gold) | ink (currentColor). */
  function choirGlyph(name, state, index) {
    var rows = CHOIR[name]; if (!rows) return null;
    var s = svg(rows[0].length, 8);
    s.style.setProperty("--gw", rows[0].length); s.style.setProperty("--i", index || 0);
    rows.forEach(function (row, y) {
      for (var x = 0; x < row.length; x++) {
        if (row[x] !== "#") continue;
        var x2 = x; while (row[x2 + 1] === "#") x2++;
        rect(s, x, y, x2 - x + 1, { "class": "io-glyph-" + (state === "trace" || state === "reveal" ? "trace" : "ink") });
        x = x2;
      }
    });
    return s;
  }
  /* Latin text spelled in the Choir hand: our own words letter by letter (j, y -> Gon; v, w -> Van; k -> Veh). */
  function spellChoir(text) {
    var out = [], t = String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    for (var i = 0; i < t.length; i++) {
      var c = t[i];
      if (/\s/.test(c)) { if (out.length && out[out.length - 1] !== " ") out.push(" "); }
      else if (c === "w") out.push("Van", "Van");
      else if (CHOIR_LATIN[c]) out.push(CHOIR_LATIN[c]);
    }
    return out;
  }

  /* A 16x16 pixel icon drawn from palette tokens. */
  function Icon(name) {
    var rows = ICONS[name];
    if (!rows) return svg(16, 16);
    var s = svg(rows[0].length, rows.length);
    rows.forEach(function (row, y) {
      for (var x = 0; x < row.length; x++) {
        var c = row[x]; if (c === ".") continue;
        var x2 = x; while (row[x2 + 1] === c) x2++;
        var p = PAL[c];
        rect(s, x, y, x2 - x + 1, { style: "fill:var(--" + p[0] + "," + p[1] + ")" });
        x = x2;
      }
    });
    s.setAttribute("class", "io-pixel");
    return s;
  }

  /* A line of inscription. script "old" draws the Old Letters right to left; "greek" and "latin" set Tiny5 capitals.
     Text that fails safeLetters renders as static, as a mad NPC's line does. */
  function Inscription(props) {
    props = props || {};
    var script = props.script || "old", state = props.state || "ink";
    var text = props.text != null ? String(props.text) : (props.staticCount ? "" : spellName(props.count || 5, props.seed));
    var safe = safeLetters(text, false, script === "choir");
    if (!safe && typeof console !== "undefined") console.warn("IslandsUI: inscription blocked by the name filter");
    var n = el("span", "io-inscription io-inscription--" + script + (props.size === 2 ? " io-inscription--x2" : "") + (" io-ink-" + state) + (script === "choir" && state === "reveal" ? " io-inscription--reveal" : ""));
    n.setAttribute("role", "img");
    n.setAttribute("aria-label", props.label || (safe ? text : "static"));
    if (props.staticCount || !safe) {
      var c = props.staticCount || Math.max(3, baseLetters(text).length || text.length);
      for (var i = 0; i < c; i++) n.appendChild(glyph(null, "static", (props.seed || 5) * 31 + i));
    } else if (script === "choir") {
      /* right to left, no numbers or punctuation; state trace = pale-gold lines, ink = black, reveal = trace then ink, staggered */
      var names = spellChoir(text), idx = 0, res = props.resolved || [];
      for (var q = 0; q < names.length; q++) {
        if (names[q] === " ") { n.appendChild(el("span", "io-inscription__space")); continue; }
        /* resolved: indices (per glyph, right to left) the player has already read; they ink while the rest stay traced */
        n.appendChild(choirGlyph(names[q], res.indexOf(idx) >= 0 ? "ink" : state, idx)); idx++;
      }
    } else if (script === "old") {
      var t = withFinals(text);
      for (var j = 0; j < t.length; j++) {
        if (/\s/.test(t[j])) { n.appendChild(el("span", "io-inscription__space")); continue; }
        if (!OLD[t[j]]) continue;
        n.appendChild(glyph(t[j], state));
      }
    } else {
      n.appendChild(el("span", "io-inscription__text", text.toUpperCase()));
    }
    if (props.color) n.style.color = props.color;
    return n;
  }

  function Panel(props) {
    props = props || {};
    var face = el("div", "io-panel__face");
    if (props.title) {
      face.appendChild(el("div", "io-panel__title", [
        props.titleGlyphs !== false ? Inscription({ text: ALEPHBET.slice(0, 3), state: "lit", label: "" }) : null,
        props.title
      ]));
    }
    add(face, props.children);
    var n = el("div", "io-root io-panel" + (props.plain ? " io-panel--plain" : "") + (props.className ? " " + props.className : ""), face);
    if (props.rim) n.style.setProperty("--io-rim", props.rim);
    if (props.width) n.style.width = props.width + "px";
    return n;
  }

  function Button(props) {
    props = props || {};
    var b = el("button", "io-root io-btn io-btn--" + (props.variant || "primary")
      + (props.pressed ? " is-pressed" : "") + (props.focused ? " is-focused" : ""),
      el("span", "io-btn__body", el("span", "io-btn__face", props.label || "")));
    b.type = "button";
    if (props.disabled) b.disabled = true;
    if (props.onClick) b.addEventListener("click", props.onClick);
    return b;
  }

  function Pips(tier) {
    var p = el("span", "io-pips");
    p.setAttribute("aria-label", "tier " + tier);
    for (var i = 0; i < tier; i++) p.appendChild(el("i"));
    return p;
  }
  function tierVar(tier) { return tier ? "var(--rarity-" + tier + ")" : ""; }

  function InventorySlot(props) {
    props = props || {};
    var empty = !props.icon;
    var n = el("div", "io-root io-slot" + (empty ? " io-slot--empty" : "") + (props.selected ? " io-slot--selected" : ""), [
      el("div", "io-slot__frame"),
      empty ? null : el("div", "io-slot__icon", Icon(props.icon)),
      !empty && props.tier ? Pips(props.tier) : null,
      props.count > 1 ? el("span", "io-slot__count", String(props.count)) : null
    ]);
    if (props.tier && !empty) n.style.setProperty("--io-tier", tierVar(props.tier));
    return n;
  }

  /* The Writ: the seal word emet, then the holding's Name, in the Old Letters, right to left.
     charge 0..1: Name letters drain from the end of the Name (the left end of the last line).
     At 0 every Name letter is dark and the seal's aleph goes dark, so the seal reads met ("dead") in ember. */
  var SEAL = "אמת";
  function WritBar(props) {
    props = props || {};
    var per = Math.max(4, props.letters || 6), lines = Math.max(1, Math.min(4, props.lines || 1));
    var nameLen = per * lines - SEAL.length;
    var name = props.name != null ? baseLetters(String(props.name)).map(function (k) { return ALEPHBET[k]; }).join("").slice(0, nameLen)
                                   : spellName(nameLen, props.seed || 11, SEAL);
    var safe = safeLetters(SEAL + name) && safeLetters(name);
    var charge = Math.max(0, Math.min(1, props.charge == null ? 1 : props.charge));
    var lit = Math.ceil(charge * name.length - 1e-9);
    var shown = withFinals(name);
    var n = el("div", "io-root io-writ");
    n.setAttribute("role", "meter");
    n.setAttribute("aria-valuemin", "0"); n.setAttribute("aria-valuemax", "100");
    n.setAttribute("aria-valuenow", String(Math.round(charge * 100)));
    n.setAttribute("aria-label", "Writ charge");
    var k = 0;
    for (var l = 0; l < lines; l++) {
      var line = el("div", "io-writ__line");
      if (l === 0) {
        for (var s = 0; s < SEAL.length; s++) {
          var st = charge > 0 ? "lit" : (s === 0 ? "dark" : "dead");
          line.appendChild(glyph(SEAL[s], st));
        }
        line.appendChild(el("span", "io-writ__gap"));
      }
      var count = l === 0 ? per - SEAL.length : per;
      for (var i = 0; i < count && k < shown.length; i++, k++) {
        var state = !safe ? "static" : k < lit ? ((k === lit - 1 && charge < 1) ? "draining" : "lit") : "dark";
        line.appendChild(glyph(shown[k], state, k + 1));
      }
      n.appendChild(line);
    }
    return n;
  }

  /* cooldown: fraction of the cooldown still remaining (0 = ready). */
  function AbilitySlot(props) {
    props = props || {};
    var cd = props.locked ? 0 : (props.cooldown || 0);
    var n = el("div", "io-root io-ability" + (props.size === "sm" ? " io-ability--sm" : "")
      + (props.locked ? " io-ability--locked" : "") + (props.ready ? " io-ability--ready" : "") + (cd > 0 ? " is-cooling" : ""), [
      el("div", "io-ability__frame", [
        el("div", "io-ability__icon", Icon(props.locked ? "lock" : props.icon)),
        cd > 0 ? el("div", "io-ability__sweep") : null,
        cd > 0 && props.seconds != null ? el("div", "io-ability__secs", String(props.seconds)) : null
      ]),
      props.key && !props.locked ? el("span", "io-ability__key", props.key) : null
    ]);
    if (cd > 0) n.style.setProperty("--io-done", ((1 - cd) * 100).toFixed(1) + "%");
    n.setAttribute("aria-label", (props.name || "ability") + (props.locked ? ", locked" : cd > 0 ? ", cooling down" : ", ready"));
    return n;
  }

  /* width in game px (default 64). recent = health lost in the last hit, shown in health-loss until it drains. */
  function HealthBar(props) {
    props = props || {};
    var max = props.max || 100, value = Math.max(0, Math.min(max, props.value == null ? max : props.value));
    var recent = Math.max(0, Math.min(max - value, props.recent || 0));
    var wpx = (props.width || 64) * 4, tick = props.tick || 10;
    var track = el("div", "io-health__track", [
      el("div", "io-health__loss"), el("div", "io-health__fill"), el("div", "io-health__ticks")
    ]);
    track.style.width = wpx + "px";
    track.children[0].style.width = Math.round((value + recent) / max * wpx / 4) * 4 + "px";
    track.children[1].style.width = Math.round(value / max * wpx / 4) * 4 + "px";
    track.style.setProperty("--io-tick", Math.max(8, Math.round(tick / max * wpx / 4) * 4) + "px");
    var n = el("div", "io-root io-health" + (value / max < 0.25 ? " io-health--low" : ""), [
      el("div", "io-health__bar", track),
      props.showValue === false ? null : el("span", "io-health__value", value + "/" + max)
    ]);
    n.setAttribute("role", "meter"); n.setAttribute("aria-label", "Health");
    n.setAttribute("aria-valuenow", String(value)); n.setAttribute("aria-valuemax", String(max));
    return n;
  }

  function PoiseBar(props) {
    props = props || {};
    var v = props.broken ? 0 : Math.max(0, Math.min(1, props.value == null ? 1 : props.value));
    var fill = el("div", "io-poise__fill");
    fill.style.width = Math.round(v * 16) * 4 + "px";
    return el("div", "io-root io-poise" + (props.broken ? " io-poise--broken" : v < 0.3 ? " io-poise--cracked" : ""),
      el("div", "io-poise__track", fill));
  }

  function ChargeMeter(props) {
    props = props || {};
    var stage = Math.max(0, Math.min(3, props.stage || 0));
    var n = el("div", "io-root io-charge" + (stage === 3 ? " io-charge--full" : ""));
    for (var i = 0; i < 3; i++) n.appendChild(el("i", i < stage ? "on" : ""));
    n.setAttribute("aria-label", "Heavy charge " + stage + " of 3");
    return n;
  }

  /* A Watcher's maker's mark, built by the old kamea method: each Old Letter of the name is reduced to
     its gematria digit (aiq bekar), the digits are placed on the magic square of Saturn, and one line runs
     through them, a ring at the start and a bar at the end, all inside a seal ring. 16x16 px. */
  function digitOf(k) { return k < 9 ? k + 1 : k < 18 ? k - 8 : k - 17; }
  function Sigil(props) {
    props = props || {};
    var letters = String(props.letters || "");
    var s = svg(16, 16), on = {};
    function dot(x, y) { if (x >= 0 && y >= 0 && x < 16 && y < 16) on[x + "," + y] = 1; }
    for (var y = 0; y < 16; y++) for (var x = 0; x < 16; x++) { var d = Math.sqrt((x - 7.5) * (x - 7.5) + (y - 7.5) * (y - 7.5)); if (d > 6.9 && d <= 7.9) dot(x, y); }
    var ok = safeLetters(letters), pts = [];
    baseLetters(letters).forEach(function (k) {
      var c = SATURN[digitOf(k)], p = [4 + c[0] * 4, 4 + c[1] * 4];
      var last = pts[pts.length - 1];
      if (!last || last[0] !== p[0] || last[1] !== p[1]) pts.push(p);
    });
    if (ok && pts.length) {
      for (var i = 1; i < pts.length; i++) {
        var x0 = pts[i - 1][0], y0 = pts[i - 1][1], x1 = pts[i][0], y1 = pts[i][1];
        var dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, err = dx + dy;
        for (;;) { dot(x0, y0); if (x0 === x1 && y0 === y1) break; var e2 = 2 * err; if (e2 >= dy) { err += dy; x0 += sx; } if (e2 <= dx) { err += dx; y0 += sy; } }
      }
      var a0 = pts[0];
      [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]].forEach(function (o) { dot(a0[0] + o[0], a0[1] + o[1]); });
      var z = pts[pts.length - 1], pz = pts.length > 1 ? pts[pts.length - 2] : [z[0] - 1, z[1]];
      var vx = z[0] - pz[0], vy = z[1] - pz[1];
      var bx = Math.abs(vx) >= Math.abs(vy) ? 0 : 1, by = bx ? 0 : 1;
      dot(z[0] + bx, z[1] + by); dot(z[0] - bx, z[1] - by);
    }
    Object.keys(on).forEach(function (key) { var q = key.split(","); rect(s, +q[0], +q[1], 1, { "class": "io-sigil-ink" }); });
    var n = el("span", "io-root io-sigil" + (props.size === "sm" ? " io-sigil--sm" : props.size === "lg" ? " io-sigil--lg" : ""));
    n.setAttribute("role", "img");
    n.setAttribute("aria-label", props.label || "maker's mark");
    n.appendChild(s);
    return n;
  }

  /* A Seal: a 48x48 px circle in the manner of an alchemist's working circle. Two outer rings; the name in
     the Old Letters running around the band, right to left, repeated and divided by dots; an inner ring with a
     star of as many points as the name has letters (3-7); the name's kamea sigil at the center.
     For oath seals on Watcher chains, sealed doors and crafting circles. Never for the Concord. */
  function Seal(props) {
    props = props || {};
    var name = String(props.letters || "");
    var letters = baseLetters(name).map(function (k) { return ALEPHBET[k]; });
    var ok = letters.length > 0 && safeLetters(name) && safeLetters(name + name);
    var S = 48, c = 23.5, on = {};
    function dot(x, y) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < S && y < S) on[x + "," + y] = 1; }
    function ring(r) { for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) { var d = Math.sqrt((x - c) * (x - c) + (y - c) * (y - c)); if (d >= r - 0.5 && d < r + 0.5) on[x + "," + y] = 1; } }
    function line(x0, y0, x1, y1) {
      x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
      var dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, err = dx + dy;
      for (;;) { dot(x0, y0); if (x0 === x1 && y0 === y1) break; var e2 = 2 * err; if (e2 >= dy) { err += dy; x0 += sx; } if (e2 <= dx) { err += dx; y0 += sy; } }
    }
    ring(23); ring(21); ring(12);
    if (ok) {
      /* the band: slots around r = 16.5, letters upright, read right to left (counterclockwise from the top) */
      var seq = [], slots = 13;
      while (seq.length < slots) { letters.forEach(function (l) { seq.push(l); }); seq.push("."); }
      seq = seq.slice(0, slots);
      if (seq[seq.length - 1] !== ".") seq[seq.length - 1] = ".";
      seq.forEach(function (l, i) {
        var a = -Math.PI / 2 - i * 2 * Math.PI / slots, px = c + 16.5 * Math.cos(a), py = c + 16.5 * Math.sin(a);
        if (l === ".") { dot(px, py); return; }
        var rows = OLD[l], w = rows[0].length, ox = Math.round(px - w / 2), oy = Math.round(py - 4.5);
        rows.forEach(function (row, y) { for (var x = 0; x < w; x++) if (row[x] === "#") dot(ox + x, oy + y); });
      });
      /* the star */
      var n = Math.max(3, Math.min(7, props.points || letters.length)), step = n === 6 ? 2 : n >= 5 ? (n === 7 ? 3 : 2) : 1, R = 11.5, pts = [];
      for (var i = 0; i < n; i++) { var t = -Math.PI / 2 + i * 2 * Math.PI / n; pts.push([c + R * Math.cos(t), c + R * Math.sin(t)]); }
      if (n === 6) { line(pts[0][0], pts[0][1], pts[2][0], pts[2][1]); line(pts[2][0], pts[2][1], pts[4][0], pts[4][1]); line(pts[4][0], pts[4][1], pts[0][0], pts[0][1]);
                     line(pts[1][0], pts[1][1], pts[3][0], pts[3][1]); line(pts[3][0], pts[3][1], pts[5][0], pts[5][1]); line(pts[5][0], pts[5][1], pts[1][0], pts[1][1]); }
      else for (var j = 0; j < n; j++) { var q = pts[(j * step) % n], r2 = pts[((j + 1) * step) % n]; line(q[0], q[1], r2[0], r2[1]); }
      /* the kamea sigil at the center, 5 px per cell */
      var cp = [];
      letters.forEach(function (l) { var g = SATURN[digitOf(ALEPHBET.indexOf(l))], p = [c + (g[0] - 1) * 5, c + (g[1] - 1) * 5]; var last = cp[cp.length - 1]; if (!last || last[0] !== p[0] || last[1] !== p[1]) cp.push(p); });
      for (var k = 1; k < cp.length; k++) line(cp[k - 1][0], cp[k - 1][1], cp[k][0], cp[k][1]);
      if (cp.length) { var s0 = cp[0]; [[-1,-1],[0,-1],[1,-1],[-1,0],[1,0],[-1,1],[0,1],[1,1]].forEach(function (o) { dot(s0[0] + o[0], s0[1] + o[1]); }); }
    }
    var svgEl = svg(S, S);
    Object.keys(on).forEach(function (key) { var q = key.split(","); rect(svgEl, +q[0], +q[1], 1, { "class": "io-seal-ink" }); });
    var nEl = el("span", "io-root io-seal" + (props.size === "sm" ? " io-seal--sm" : ""));
    nEl.setAttribute("role", "img");
    nEl.setAttribute("aria-label", props.label || "seal");
    nEl.appendChild(svgEl);
    return nEl;
  }

  /* The tier as a Hebrew numeral: aleph = 1 ... he = 5. */
  function Numeral(tier) {
    var t = el("span", "io-numeral");
    t.appendChild(Inscription({ text: ALEPHBET[tier - 1], state: "ink", label: "tier " + tier }));
    return t;
  }

  function Tooltip(props) {
    props = props || {};
    var kids = [
      el("div", "io-tooltip__head", [
        el("span", "io-tooltip__name", props.name || ""),
        el("span", "io-tooltip__marks", [
          props.maker ? Sigil({ letters: props.maker, size: "sm", label: "maker's mark" }) : null,
          props.tier ? Numeral(props.tier) : null,
          props.tier ? Pips(props.tier) : null
        ])
      ]),
      props.kind ? el("div", "io-tooltip__kind", props.kind) : null,
      props.stats && props.stats.length ? el("ul", "io-tooltip__stats", props.stats.map(function (s) { return el("li", null, s); })) : null
    ];
    if (props.lore && props.lore.length) {
      kids.push(el("div", "io-tooltip__divider", [el("i"), el("i"), el("i")]));
      props.lore.forEach(function (l) { kids.push(el("p", "io-tooltip__lore", l)); });
    }
    var p = Panel({ className: "io-tooltip", rim: tierVar(props.tier), children: kids });
    if (props.tier) p.style.setProperty("--io-tier", tierVar(props.tier));
    return p;
  }

  function Reticle() { return el("span", "io-root io-reticle", Icon("reticle")); }

  /* The interact prompt (Game design: Spaces and interaction). Walking within a tile of an interactable, or hovering it,
     shows its name and the one verb of its type: Look, Talk, Use, Work, Board, Sign or Take (a pickup). `key` is the current binding's glyph
     (E on keyboard, R1 on a pad); the controls screen is the only place that says "press". */
  var VERBS = { inspect: "Look", talk: "Talk", use: "Use", station: "Work", board: "Board", sign: "Sign", pickup: "Take" };
  function Prompt(props) {
    props = props || {};
    var verb = VERBS[props.type] || props.verb || "Look";
    var n = el("span", "io-root io-prompt", [
      props.key ? el("span", "io-prompt__key", props.key) : null,
      el("span", "io-prompt__verb", verb),
      el("span", "io-prompt__name", props.name || "")
    ]);
    n.setAttribute("role", "status");
    return n;
  }
  /* A toast: one line, bottom left above the consumable slots, body font, a 12 px glyph for its kind from the client's toast glyph sheet
     (packages/shared/assets/toast-glyphs-12px.png, embedded below as TOAST_GLYPHS, drawn in colour, never tinted); holds 3 s then drops in one frame (no fade), at most two stack,
     never takes input. kinds (TOAST_KINDS): skill-level (with skill: woodcutting, mining, farming), writ-low, writ-dark, store-full, pack-full. */
  var TOAST_GLYPHS = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFQAAAAMCAYAAAD8tppbAAACpklEQVR4nO2WsWsTYRjGf9EsgQpHp7aEahavRVu0BQchU4dMGUrQRbBkydYi2D+gmwgRJC5yDoeVChaqYEHIkKlDQVqHHFTtEluCdrEcpOBSicPlu97d910ulwa6+MDB8X7P+3zvPd977x38x0CRCFtIZ3Jtcd9sVJU8LyeK20+OijtIvionbv1BfjIs6dsXk6cv32Mam6QzuXYw0csR2N3eApwNVYWJHMCXZxoo9TeWbku1WTt1VlDXUyzlJb6oScUH2N165uPPZula/9Lcd7J3xgHY+nxIpebXlgwNGjU9pVG3bIlTLOWZmCnSbFQT6UyuXS60MK0rTE9pHZZ/I6E7MVOUHrpYyrO7rbXrli09yKR+CMDX2g+sI03KDeLmyC1ef3jRlZPO5NpBIwUePdQBeL6KVD9ApaZTqYmo7q4JrrJDvd0DdEzyG2Qam8pT/PTxXSLs1RMHEIybBu1iKU/d2pRy1tfszp2mkpTgNXNhfjHSXC/evDKUcdEwKhzaPwHcTlUaeuP3W5Y3vN3mR/DkyoVWR1iX1lU5qjXTQHkIAFMjNpNz1wCvwdHoZuZs9jErdy/7YlqPulevO7Yd7J8yro25pgJc8hL95kDdst0rbKYIfqWmRw70MITNPwHrSGN9ze7ZzIX5xUhOudBiaNTmOLXH0KjtXsepPY5Te5H5956klHG3Q+OaM2gznY+HjPsPtJ7np0Cc17wfHOyfEjYCknCxZpYLLZYNZ3aqdJyu1PqR74qTX47mMBonf87iw+5ef/vSTV60mWL2qnSsnXoszbAuV2Fo1Aacj8q4NubGz+ah7uMHeTLfQVIE45gzSDPDdJqNamKF3n/UnVj8H/te0GxUE5Wa8w+qgvcZEoDyx70b4vLDNESx59E57/5hCPsIR3H/Ae7l2CDRi9asAAAAAElFTkSuQmCC";
  var TOAST_CELLS = { "skill-woodcutting": 0, "skill-mining": 1, "skill-farming": 2, "writ-low": 3, "writ-dark": 4, "store-full": 5, "pack-full": 6 };
  function Toast(props) {
    props = props || {};
    var kind = props.kind || "pack-full";
    var name = kind === "skill-level" ? "skill-" + (props.skill || "woodcutting") : kind;
    var cell = TOAST_CELLS[name] || 0;
    var g = el("span", "io-toast__glyph");
    g.style.backgroundImage = "url(" + TOAST_GLYPHS + ")";
    g.style.backgroundPosition = (-cell * 48) + "px 0";
    /* Old Letters in the text (the Writ-dark toast reads a word of them) are drawn from the letter sheet through Inscription, as the client
       does, never set in the text font, which has no Hebrew block and would fall back to a system face. */
    var t = el("span", "io-toast__text");
    String(props.text || "").split(/([\u0590-\u05ff]+)/).forEach(function (part) {
      if (!part) return;
      if (/^[\u0590-\u05ff]+$/.test(part)) t.appendChild(Inscription({ text: part, state: "ink", label: part }));
      else t.appendChild(document.createTextNode(part));
    });
    var n = el("span", "io-root io-toast", [g, t]);
    n.setAttribute("role", "status");
    return n;
  }

  /* The active-action chip's progress ring (client: holdingHud.ts, 7 px radius, whole pixels). value 0..1 sweeps the cycle's
     share clockwise from 12 o'clock in spark-amber (2 px thick) over a 1 px ui-bevel track. Drawn as pixels at 4x. */
  function Ring(props) {
    props = props || {};
    var v = Math.max(0, Math.min(1, props.value == null ? 0 : props.value)), R = 7, S = R * 2 + 3, c = R + 1;
    var ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 " + S + " " + S); svg.setAttribute("shape-rendering", "crispEdges");
    svg.style.width = S * 4 + "px"; svg.style.height = S * 4 + "px"; svg.style.display = "block";
    function px(x, y, color) { var r = document.createElementNS(ns, "rect"); r.setAttribute("x", x); r.setAttribute("y", y); r.setAttribute("width", 1); r.setAttribute("height", 1); r.setAttribute("fill", color); svg.appendChild(r); }
    for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {
      var dx = x + 0.5 - c, dy = y + 0.5 - c, d = Math.sqrt(dx * dx + dy * dy);
      if (d <= R + 0.5 && d > R - 0.5) px(x, y, "var(--ui-bevel)");
    }
    for (var y2 = 0; y2 < S; y2++) for (var x2 = 0; x2 < S; x2++) {
      var ex = x2 + 0.5 - c, ey = y2 + 0.5 - c, e = Math.sqrt(ex * ex + ey * ey);
      var a = Math.atan2(ex, -ey); if (a < 0) a += Math.PI * 2;
      if (e <= R + 0.5 && e > R - 1.5 && a / (Math.PI * 2) < v) px(x2, y2, "var(--spark-amber)");
    }
    var n = el("span", "io-root io-ring", svg);
    n.setAttribute("role", "progressbar"); n.setAttribute("aria-label", "Cycle progress");
    n.setAttribute("aria-valuenow", String(Math.round(v * 100)));
    return n;
  }

  /* The thin XP bar under the skill name (client: holdingHud.ts, 66 x 2 px inside a 1 px ui-outline frame, fill in spark-amber). */
  function XpBar(props) {
    props = props || {};
    var v = Math.max(0, Math.min(1, props.value == null ? 0 : props.value)), w = props.width || 66;
    var fill = el("span", "io-xp__fill"); fill.style.width = Math.round(w * v) * 4 + "px";
    var track = el("span", "io-xp__track", fill); track.style.width = w * 4 + "px";
    var n = el("span", "io-root io-xp", track);
    n.setAttribute("role", "progressbar"); n.setAttribute("aria-label", "XP to the next level");
    n.setAttribute("aria-valuenow", String(Math.round(v * 100)));
    return n;
  }

  window.IslandsUI = {
    Panel: Panel, Button: Button, Tooltip: Tooltip, InventorySlot: InventorySlot, WritBar: WritBar,
    Inscription: Inscription, spellChoir: spellChoir, choirHand: CHOIR_ORDER, AbilitySlot: AbilitySlot, HealthBar: HealthBar, PoiseBar: PoiseBar,
    ChargeMeter: ChargeMeter, Reticle: Reticle, Sigil: Sigil, Seal: Seal, Icon: Icon, Prompt: Prompt, Toast: Toast, Ring: Ring, XpBar: XpBar,
    safeLetters: safeLetters, spellName: spellName, letters: ALEPHBET, seal: SEAL, icons: Object.keys(ICONS)
  };
})();
