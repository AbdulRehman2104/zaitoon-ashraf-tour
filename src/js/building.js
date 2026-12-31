/*
 * 3D building for the home screen (WebGL 2, no libraries, works offline).
 *
 * The Zaitoon Ashraf IT Park, modelled after the 360° photos. The front is measured in them: ground floor of pale plaster with
 * three entrances (masjid, Saylani Transactions, IT Park), concrete slab, two storeys of blue glass with eight steel channels in
 * front, the sign on the glass, the steel frame and the letters SAYLANI on the roof, steps, planters and the ramp.
 * It is cut into storeys, so a floor can slide out when it is chosen. No floor plan was available: how deep the building is, its
 * back and left side, and where exactly the rooms stand inside are estimated from the photos.
 *
 * Day and night: setDay(true) paints a blue sky and lights the building with the sun, which throws real shadows; setDay(false) is the evening with all lamps on.
 *
 * How the picture is made: the sky is painted once into a texture and used for the backdrop, the
 * reflections and the light on the walls; the scene is drawn upside down into a small picture for the damp
 * ground; then come soft contact shadows, glow, colours and smooth edges.
 *
 *   var b = Building3D.create(canvas, { floors: [{ lit: true }, ...], sign: url, doors: url });   // outside, ground floor, 1st floor, 2nd floor
 *   b.setDay(true | false) · b.start() · b.stop() · b.highlight(i) · b.open(i, done) · b.show(i, room) · b.close() · b.spot(i, x, z) · b.free(on) · b.zoom(k) · b.reset() · b.anchor(i) · b.on('pick', fn)
 */
(function () {
  'use strict';

  var HG = 3.2, H1 = 2.05, H2 = 2.1;                       // heights of the ground floor (with the slab above it), 1st and 2nd floor

  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function hex(c) {                                      // "#2076ee" -> linear rgb
    c = c.trim().replace('#', '');
    if (c.length === 3) c = c.replace(/./g, '$&$&');
    return [0, 2, 4].map(function (i) { return Math.pow(parseInt(c.substr(i, 2), 16) / 255, 2.2); });
  }

  /* ---------- small matrix helpers (column-major) ---------- */
  function mul(a, b) {
    var o = new Float32Array(16);
    for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  }
  function perspective(f, aspect, sx, sy, n, fr) {       // sx, sy: shift the picture without distorting it
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, -sx, -sy, (fr + n) / (n - fr), -1, 0, 0, 2 * fr * n / (n - fr), 0]);
  }
  function lookAt(e, c) {
    var z = norm([e[0] - c[0], e[1] - c[1], e[2] - c[2]]), x = norm([z[2], 0, -z[0]]);
    var y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
      -(x[0] * e[0] + x[1] * e[1] + x[2] * e[2]), -(y[0] * e[0] + y[1] * e[1] + y[2] * e[2]), -(z[0] * e[0] + z[1] * e[1] + z[2] * e[2]), 1]);
  }
  function norm(v) { var l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }

  /* ---------- geometry builder: position 3, normal 3, colour 3, glow 1, inside 1, kind 1 (this.K) ---------- */
  function Mesh() { this.v = new Float32Array(6144); this.n = 0; this.K = 0; }            // n: numbers in use
  Mesh.prototype.add = function (x, y, z, nx, ny, nz, r, g, b, glow, inside, kind) {
    var v = this.v, i = this.n;
    if (i + 12 > v.length) { this.v = new Float32Array(v.length * 2); this.v.set(v); v = this.v; }
    v[i] = x; v[i + 1] = y; v[i + 2] = z; v[i + 3] = nx; v[i + 4] = ny; v[i + 5] = nz;
    v[i + 6] = r; v[i + 7] = g; v[i + 8] = b; v[i + 9] = glow; v[i + 10] = inside; v[i + 11] = kind;
    this.n = i + 12;
  };
  Mesh.prototype.data = function () { return this.v.subarray(0, this.n); };
  Mesh.prototype.quad = function (a, b, c, d, n, col, glow, inside) {
    glow = glow || 0; inside = inside || 0;
    for (var k = 0; k < 6; k++) {
      var p = k === 1 ? b : k === 2 || k === 4 ? c : k === 5 ? d : a;
      this.add(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], glow, inside, this.K);
    }
  };
  // inside: number, or { px, nx, py, ny, pz, nz } to light single faces from the room
  Mesh.prototype.box = function (x0, y0, z0, x1, y1, z1, col, glow, inside) {
    var f = function (k) { return typeof inside === 'object' ? (inside[k] || 0) : (inside || 0); };
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], col, glow, f('px'));
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], col, glow, f('nx'));
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], col, glow, f('py'));
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], col, glow, f('ny'));
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], col, glow, f('pz'));
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], col, glow, f('nz'));
    return this;
  };
  Mesh.prototype.wedge = function (x0, y0, z0, x1, y1, z1, tx, front, back, col) {      // box with a smaller top
    var a = [x0, y0, z1], b = [x1, y0, z1], c = [x1, y0, z0], d = [x0, y0, z0], A = [-tx, y1, z1 - front], B = [tx, y1, z1 - front], C = [tx, y1, z0 + back], D = [-tx, y1, z0 + back], h = y1 - y0;
    this.quad(a, b, B, A, norm([0, front, h]), col); this.quad(c, d, D, C, norm([0, back, -h]), col);
    this.quad(b, c, C, B, norm([h, x1 - tx, 0]), col); this.quad(d, a, A, D, norm([-h, x1 - tx, 0]), col); this.quad(A, B, C, D, [0, 1, 0], col);
    return this;
  };
  // Upright block over a floor plan: corners [x, z] from the front left to the right and round the back. ins: number, or { top, bottom, side }
  Mesh.prototype.prism = function (P, y0, y1, col, glow, ins) {
    var M = this, n = P.length, f = function (k) { return typeof ins === 'object' ? (ins[k] || 0) : (ins || 0); }, k;
    for (k = 0; k < n; k++) { var a = P[k], b = P[(k + 1) % n], u = norm([a[1] - b[1], 0, b[0] - a[0]]); M.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], u, col, glow, f('side')); }
    for (k = 1; k + 1 < n; k++) {
      M.quad([P[0][0], y1, P[0][1]], [P[k][0], y1, P[k][1]], [P[k + 1][0], y1, P[k + 1][1]], [P[0][0], y1, P[0][1]], [0, 1, 0], col, glow, f('top'));
      M.quad([P[0][0], y0, P[0][1]], [P[k + 1][0], y0, P[k + 1][1]], [P[k][0], y0, P[k][1]], [P[0][0], y0, P[0][1]], [0, -1, 0], col, glow, f('bottom'));
    }
    return M;
  };
  Mesh.prototype.cyl = function (x, z, y0, y1, r0, r1, seg, col, glow, inside) {
    for (var i = 0; i < seg; i++) {
      var a = i / seg * 2 * Math.PI, b = (i + 1) / seg * 2 * Math.PI, m = (a + b) / 2;
      var p = function (t, r, y) { return [x + Math.sin(t) * r, y, z + Math.cos(t) * r]; };
      this.quad(p(a, r0, y0), p(b, r0, y0), p(b, r1, y1), p(a, r1, y1), norm([Math.sin(m), (r0 - r1) / (y1 - y0), Math.cos(m)]), col, glow, inside);
      if (r1 > .001) this.quad([x, y1, z], p(a, r1, y1), p(b, r1, y1), [x, y1, z], [0, 1, 0], col, glow, inside);
    }
    return this;
  };
  Mesh.prototype.ring = function (x, y, z, r, w, seg, col, glow, inside) {      // flat ring lamp
    for (var i = 0; i < seg; i++) {
      var a = i / seg * 2 * Math.PI, b = (i + 1) / seg * 2 * Math.PI;
      var p = function (t, q, h) { return [x + Math.sin(t) * q, h, z + Math.cos(t) * q]; };
      this.quad(p(a, r - w, y), p(a, r, y), p(b, r, y), p(b, r - w, y), [0, 1, 0], col, glow, inside);
      this.quad(p(a, r - w, y - .05), p(b, r - w, y - .05), p(b, r, y - .05), p(a, r, y - .05), [0, -1, 0], col, glow, inside);
      this.quad(p(a, r, y - .05), p(b, r, y - .05), p(b, r, y), p(a, r, y), [Math.sin(a), 0, Math.cos(a)], col, glow, inside);
    }
    return this;
  };
  // Smooth skin over rings of points: skin(i, j) gives [colour, kind, glow] of a patch, or null for a hole
  Mesh.prototype.skin = function (G, closed, skin, inside) {
    var M = this, n = G.length, k = G[0].length, N = [], i, j;
    var mid = G.map(function (g) { return [0, 1, 2].map(function (a) { return g.reduce(function (s, p) { return s + p[a]; }, 0) / k; }); });
    var sub = function (a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; };
    for (i = 0; i < n; i++) { N.push([]); for (j = 0; j < k; j++) {
      var a = sub(G[Math.min(n - 1, i + 1)][j], G[Math.max(0, i - 1)][j]), b = closed ? sub(G[i][(j + 1) % k], G[i][(j + k - 1) % k]) : sub(G[i][Math.min(k - 1, j + 1)], G[i][Math.max(0, j - 1)]);
      var c = norm([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]), o = sub(G[i][j], mid[i]);
      N[i].push(c[0] * o[0] + c[1] * o[1] + c[2] * o[2] < 0 ? [-c[0], -c[1], -c[2]] : c);
    } }
    for (i = 0; i < n - 1; i++) for (j = 0; j < (closed ? k : k - 1); j++) {
      var q = (j + 1) % k, s = skin(i, j); if (!s) continue;
      var P = [[i, j], [i + 1, j], [i + 1, q], [i, q]], A = G[i][j], e = sub(G[i + 1][q], A), f = sub(G[i][q], G[i + 1][j]), m = N[i][j];
      var out = (e[1] * f[2] - e[2] * f[1]) * m[0] + (e[2] * f[0] - e[0] * f[2]) * m[1] + (e[0] * f[1] - e[1] * f[0]) * m[2] > 0;
      (out ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).forEach(function (h) { var g = P[h], p = G[g[0]][g[1]], w = N[g[0]][g[1]]; M.add(p[0], p[1], p[2], w[0], w[1], w[2], s[0][0], s[0][1], s[0][2], s[2] || 0, inside || 0, s[1] || 0); });
    }
    return this;
  };
  // Rounded limb: list of [x, y, z, radius across, radius in depth]
  Mesh.prototype.limb = function (L, seg, col, inside) {
    var s = [col, 0, 0];
    return this.skin(L.map(function (l) { var g = []; for (var i = 0; i < seg; i++) { var a = i / seg * 6.2832; g.push([l[0] + Math.sin(a) * l[3], l[1], l[2] + Math.cos(a) * l[4]]); } return g; }), true, function () { return s; }, inside);
  };

  /* ---------- colours of the building (linear) ---------- */
  var PLASTER = [.385, .352, .315], STONE = [.27, .262, .25], STEEL = [.030, .030, .034], BRONZE = [.105, .092, .085], TILE = [.60, .52, .42], WALL = [.58, .53, .46],
      STEP = [.26, .245, .225], WOOD = [.40, .23, .12], DARKWOOD = [.060, .030, .020], DESK = [.58, .46, .33], OLIVE = [.30, .31, .07],
      LEAF = [.050, .105, .034], LAMP = [1, .70, .36], DARK = [.045, .045, .052], WHITE = [.60, .58, .55], SOIL = [.13, .075, .055], PAVE = [.16, .15, .14],
      RAIL = [.14, .42, .030], YELLOW = [.70, .33, .025], T2G = [.17, .18, .06];

  // Main lines of the building, measured in the photo of the front (1 = about 2 m)
  var XL = -6.4, XR = 6.0, GL = -6.2, GR = 6.02;                                            // outer walls; ends of the blue glass
  var ZB = -5.2, ZR = 1.4, ZW = 4.35, ZG = 4.6, ZS = 5.0;                                   // back (estimated), end of the glass on the right side, front wall of the ground floor, glass, edge of the slab
  var POD = .43, SOF = 2.92;                                                                // floor of the ground floor, underside of the slab
  var FX0 = -6.02, FX1 = 5.89;                                                              // first and last steel channel
  var BOARDS = [[-5.24, -3.97, 1.85], [-2.25, -1.15, 1.80], [3.93, 5.03, 1.74]];                // boards above the doors: left, right, lower edge
  var PLANTERS = [[-6.95, -5.72, .46], [-3.92, -2.52, .46], [-1.12, .55, .46], [5.78, 7.25, .46]];

  function rnd(seed) { var s = seed; return function () { s = (s * 16807 + 11) % 2147483647; return s / 2147483647; }; }
  function person(m, x, z, y, s) {                       // a figure in dark clothes, walking
    var R = rnd(Math.round((x * 31 + z * 17 + 400) * 97)), tone = [[.018, .020, .028], [.030, .026, .024], [.014, .022, .036]][Math.floor(R() * 3)], low = [.012, .012, .016], skinTone = [.16, .085, .055];
    var step = (R() - .5) * .16, turn = R() * 6.28, c = Math.cos(turn), n = Math.sin(turn); s *= .84;
    var at = function (L) { return L.map(function (l) { return [x + (l[0] * c + l[2] * n) * s, y + l[1] * s, z + (l[2] * c - l[0] * n) * s, l[3] * s, (l[4] || l[3]) * s]; }); };
    m.K = 0;
    [-1, 1].forEach(function (q) {
      m.limb(at([[q * .052, 0, q * step + .02, .001], [q * .052, .005, q * step + .02, .042, .062], [q * .052, .05, q * step, .036, .04], [q * .05, .25, q * step * .6, .045], [q * .046, .47, 0, .062]]), 8, low, .06);
      m.limb(at([[q * .105, .775, 0, .012], [q * .122, .745, 0, .038], [q * .134, .60, -q * step * .4, .031], [q * .126, .44, -q * step * .8, .023], [q * .122, .39, -q * step * .9, .018], [q * .120, .36, -q * step * .9, .001]]), 7, tone, .06);
    });
    m.limb(at([[0, .42, 0, .092, .070], [0, .52, 0, .092, .070], [0, .62, 0, .102, .074], [0, .73, 0, .122, .072], [0, .775, 0, .108, .060], [0, .80, 0, .046, .040], [0, .83, 0, .032]]), 12, tone, .06);
    m.limb(at([[0, .815, 0, .030], [0, .845, .004, .036], [0, .875, .006, .050], [0, .905, .004, .054], [0, .935, 0, .048], [0, .957, 0, .028], [0, .963, 0, .001]]), 10, skinTone, .06);
    m.limb(at([[0, .895, -.012, .054], [0, .925, -.008, .056], [0, .952, -.004, .044], [0, .972, 0, .001]]), 10, [.010, .009, .010], .06);
  }
  function tree(m, x, z, h, r, seed) {                   // dark crown made of many small leaf clusters
    var R = rnd(seed * 977 + 5), k, a, q, yy;
    m.K = 0; m.cyl(x, z, 0, h * .55, .11, .06, 7, [.035, .022, .016], 0, .1);
    for (k = 0; k < 7; k++) {
      a = k * 2.4 + seed; q = r * (.35 + .3 * R()); yy = h * (.4 + .06 * k);
      var ex = x + Math.sin(a) * q, ez = z + Math.cos(a) * q, w = .028;
      m.quad([x - w, yy - .3, z], [x + w, yy - .3, z], [ex + w, yy + .35, ez], [ex - w, yy + .35, ez], [0, 0, 1], [.035, .022, .016]);
      m.quad([x + w, yy - .3, z], [x - w, yy - .3, z], [ex - w, yy + .35, ez], [ex + w, yy + .35, ez], [0, 0, -1], [.035, .022, .016]);
    }
    var c = [LEAF[0] * .5, LEAF[1] * .45, LEAF[2] * .5];
    for (k = 0; k < 15; k++) {                           // 15 boughs of 30 leaves
      a = k * 2.4 + seed; var el = 1 - 2 * (k + .5) / 15, sp = Math.sqrt(1 - el * el), rr = r * (.55 + .25 * R());
      foliage(m, x + Math.sin(a) * rr * sp, h * .71 + el * h * .19, z + Math.cos(a) * rr * sp, r * (.40 + .16 * R()), r < .6 ? 44 : 150, r < .6 ? .042 : .074, c, R);
    }
  }
  var LEAVES = 1;                                        // phones: part of the leaves, each a little larger
  function foliage(m, x, y, z, r, n, size, col, R, ins) { // loose leaves around a point, seen from both sides
    if (LEAVES < 1) { size *= Math.pow(LEAVES, -.42); n = Math.ceil(n * LEAVES); }
    for (var k = 0; k < n; k++) {
      var d = norm([R() - .5, (R() - .5) * .8, R() - .5]), q = r * (.55 + .5 * R()), p = [x + d[0] * q, y + d[1] * q * .85, z + d[2] * q];
      var u = norm([R() - .5, R() - .5, R() - .5]), w = norm([u[1] * d[2] - u[2] * d[1], u[2] * d[0] - u[0] * d[2], u[0] * d[1] - u[1] * d[0]]), s = size * (.6 + .8 * R()), t = (.6 + .9 * R()) * lerp(.35, 1.15, clamp((q / r - .55) * 2 * (.6 + .4 * d[1]) + .25, 0, 1));
      var A = [p[0] - u[0] * s, p[1] - u[1] * s, p[2] - u[2] * s], B = [p[0] + w[0] * s * .6, p[1] + w[1] * s * .6, p[2] + w[2] * s * .6], C = [p[0] + u[0] * s, p[1] + u[1] * s, p[2] + u[2] * s], D = [p[0] - w[0] * s * .6, p[1] - w[1] * s * .6, p[2] - w[2] * s * .6];
      var f = [col[0] * t, col[1] * t, col[2] * t];
      m.quad(A, B, C, D, d, f, 0, ins || .04); m.quad(D, C, B, A, d, f, 0, ins || .04);
    }
  }
  function hedge(m, x0, z0, x1, z1, y, n, seed) {
    var R = rnd(seed * 331 + 3);
    for (var k = 0; k < n; k++) { var s = .16 + .16 * R(); foliage(m, lerp(x0, x1, R()), y + s * .35, lerp(z0, z1, R()), s, 12, .075, [LEAF[0] * (.7 + R()), LEAF[1] * (.7 + .6 * R()), LEAF[2]], R); }
  }
  var UNDER = null;                                      // dark patches under the cars, for the evening only: by day the sun makes the real shadows
  function car(m, x, z, yaw, col, roofCol) {             // saloon car, nose along +z before turning
    var c = Math.cos(yaw), s = Math.sin(yaw), t = new Mesh(), k, i, GLASS = [.010, .013, .018], TYRE = [.010, .010, .011], RIM = [.30, .31, .33];
    // body: place along the car, half width, lower edge, height of the bonnet, belt line or boot
    var B = [[1.615, .36, .25, .39], [1.60, .43, .22, .43], [1.54, .485, .19, .475], [1.40, .512, .175, .505], [1.16, .526, .17, .530], [.80, .53, .17, .555], [.40, .532, .17, .568], [0, .532, .17, .572], [-.40, .532, .17, .572], [-.80, .53, .17, .570], [-1.12, .524, .17, .566], [-1.36, .512, .18, .556], [-1.52, .488, .20, .53], [-1.59, .45, .24, .48], [-1.605, .40, .27, .43]];
    var half = function (w, lo, hi) { return [[w * .80, lo], [w * .94, lo + .02], [w * .985, lo + .09], [w, lo + (hi - lo) * .52], [w * .982, lo + (hi - lo) * .70], [w * .955, hi - .035], [w * .90, hi - .010], [w * .80, hi], [w * .42, hi + .010]]; };
    var ringOf = function (h, z, top) { var g = h.map(function (p) { return [p[0], p[1], z]; }); g.push([0, top, z]); h.slice().reverse().forEach(function (p) { g.push([-p[0], p[1], z]); }); return g; };
    var paint = [col, 8, 0], sill = [[.012, .012, .014], 0, 0], roof = [roofCol || col, 8, 0], glass = [GLASS, 9, 0];
    var body = B.map(function (b) { return ringOf(half(b[1], b[2], b[3]), b[0], b[3] + .014); });
    t.skin(body, false, function (i, j) { return j < 1 || j > 16 ? sill : paint; });
    [0, B.length - 1].forEach(function (e) { var q = B[e], zz = q[0], n = e ? -1 : 1, g = body[e]; for (i = 0; i < g.length - 1; i++) { var o = [0, (q[2] + q[3]) / 2, zz]; if (n > 0) t.quad(o, g[i], g[i + 1], o, [0, 0, 1], col); else t.quad(o, g[i + 1], g[i], o, [0, 0, -1], col); } });
    // cabin: windows all round, roof and pillars in the colour of the car
    var top = [[.74, 0], [.62, .26], [.46, .57], [.30, .84], [.17, .965], [0, 1], [-.30, 1], [-.54, .975], [-.70, .87], [-.88, .60], [-1.04, .30], [-1.18, 0]];
    t.skin(top.map(function (q) { var h = q[1], w = lerp(.475, .385, h), y = function (f) { return .556 + .318 * h * f; }; return ringOf([[.482, .552], [lerp(.48, w, .5), y(.45)], [w + .012, y(.86)], [w - .012, y(.94)], [w - .07, y(.985)]], q[0], y(1.012)); }), false, function (i, j) {
      var side = Math.min(j, 9 - j), flat = i >= 4 && i <= 6;
      return side < 2 ? (i === 5 && side < 2 ? glass : (i < 1 || i > 9 ? paint : glass)) : side < 4 ? (side === 3 && !flat ? glass : roof) : (flat ? roof : glass);
    });
    t.K = 0; [-1, 1].forEach(function (q) {
      t.box(q * .462 - .012, .575, -.245, q * .462 + .012, .80, -.195, [.010, .010, .012]);                  // pillar between the doors
      t.K = 8; t.box(q * .575 - .045, .585, .50, q * .575 + .045, .645, .56, col); t.K = 0;                    // mirrors
      t.K = .8; t.box(q * .522 - .004, .553, -1.0, q * .522 + .004, .563, .62, [.30, .31, .33]); t.K = 0;       // trim under the windows
    });
    // wheels: dark arch, tyre, five-spoke rim
    [[-1, 1.02], [1, 1.02], [-1, -1.0], [1, -1.0]].forEach(function (w) {
      var sd = w[0], SEG = 26, disc = function (X, r0, r1, colour, kind, pick) {
        t.K = kind || 0;
        for (i = 0; i < SEG; i++) {
          if (pick && !pick(i)) continue;
          var a = i / SEG * 6.2832, b = (i + 1) / SEG * 6.2832, P = function (u, r) { return [X, .235 + Math.sin(u) * r, w[1] + Math.cos(u) * r]; };
          if (sd > 0) t.quad(P(a, r0), P(b, r0), P(b, r1), P(a, r1), [1, 0, 0], colour); else t.quad(P(a, r1), P(b, r1), P(b, r0), P(a, r0), [-1, 0, 0], colour);
        }
      };
      disc(sd * .5345, 0, .285, [.003, .003, .004]);
      disc(sd * .540, .150, .232, TYRE); disc(sd * .543, .138, .152, RIM, .8); disc(sd * .5385, 0, .14, [.018, .018, .020]);
      disc(sd * .543, .03, .14, RIM, .8, function (q) { return q % 5 < 2; }); disc(sd * .544, 0, .036, RIM, .8);
      t.K = 0; for (i = 0; i < SEG; i++) { var a = i / SEG * 6.2832, b = (i + 1) / SEG * 6.2832, r = .235, x0 = sd > 0 ? .40 : -.54, x1 = x0 + .14; t.quad([x0, .235 + Math.sin(b) * r, w[1] + Math.cos(b) * r], [x1, .235 + Math.sin(b) * r, w[1] + Math.cos(b) * r], [x1, .235 + Math.sin(a) * r, w[1] + Math.cos(a) * r], [x0, .235 + Math.sin(a) * r, w[1] + Math.cos(a) * r], [0, Math.sin(a), Math.cos(a)], TYRE); }
    });
    // lamps, grille, bumpers, plates
    [-1, 1].forEach(function (q) { t.box(q * .33 - .115, .435, -1.612, q * .33 + .115, .475, -1.59, [.62, .025, .015], .20); t.box(q * .345 - .10, .385, 1.585, q * .345 + .10, .435, 1.622, [.75, .78, .80], .10); });
    t.box(-.20, .355, 1.60, .20, .43, 1.622, [.012, .012, .014]); t.box(-.13, .30, -1.615, .13, .36, -1.60, [.55, .55, .50]);
    t.K = .8; t.box(-.42, .255, -1.622, .42, .275, -1.60, RIM); t.box(-.42, .255, 1.61, .42, .275, 1.632, RIM);
    t.K = 0; var under = t.n; t.quad([-.60, .012, 1.66], [.60, .012, 1.66], [.60, .012, -1.66], [-.60, .012, -1.66], [0, 1, 0], [.002, .002, .003]);
    for (k = 0; k < t.n; k += 12) {
      var v = t.v, px = v[k], pz = v[k + 2], nx = v[k + 3], nz = v[k + 5];
      (k < under ? m : UNDER).add(px * c + pz * s + x, v[k + 1], -px * s + pz * c + z, nx * c + nz * s, v[k + 4], -nx * s + nz * c, v[k + 6], v[k + 7], v[k + 8], v[k + 9], v[k + 10], v[k + 11]);
    }
  }
  // A palm: ringed trunk, a crown of bent leaves
  function palm(m, x, z, h, r, seed) {
    var R = rnd(seed * 613 + 9), k, j, n = LEAVES < 1 ? 9 : 17, y0 = h;
    m.K = 0;
    for (k = 0; k < 6; k++) m.cyl(x, z, h * k / 6, h * (k + 1) / 6 + .01, .105 - .006 * k, .088 - .006 * k, 8, k % 2 ? [.085, .055, .036] : [.065, .042, .028], 0, .04);
    for (k = 0; k < n; k++) {
      var a = k * 2.39996 + seed, up = .9 - 1.25 * (k / n), len = r * (.85 + .3 * R()), P = [[x, y0, z]], ax = Math.sin(a), az = Math.cos(a), px = az, pz = -ax, c = .55 + .8 * R();
      var col = [LEAF[0] * c * 1.1, LEAF[1] * c, LEAF[2] * c];
      for (j = 1; j <= 7; j++) { var t = j / 7, d = len * t; P.push([x + ax * d * (1 - .12 * t), y0 + d * up * (1 - .35 * t) - t * t * len * .62, z + az * d * (1 - .12 * t)]); }
      for (j = 1; j < 8; j++) {
        var A = P[j - 1], B = P[j], w = .055 * len * (1.25 - j / 8), l = len * .30 * Math.sin(Math.PI * (j + 1.2) / 10);
        [-1, 1].forEach(function (s) {
          for (var q = 0; q < 2; q++) {
            var f = (q + .5) / 2, o = [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f, A[2] + (B[2] - A[2]) * f];
            var tip = [o[0] + px * s * l + ax * l * .75, o[1] - l * .32, o[2] + pz * s * l + az * l * .75], e = [o[0] + ax * w, o[1] + .012, o[2] + az * w], i = [o[0] - ax * w, o[1], o[2] - az * w], nn = norm([px * s * .3, 1, pz * s * .3]);
            m.quad(i, tip, tip, e, nn, col, 0, .04); m.quad(e, tip, tip, i, nn, col, 0, .04);
            m.quad(i, e, tip, tip, nn, col, 0, .04); m.quad(tip, tip, e, i, nn, col, 0, .04);
          }
        });
      }
    }
  }
  function cloudTree(m, x, z, y, seed) {                   // clipped tree: bent trunk with flat cushions of leaves, as in the planters
    var R = rnd(seed * 71 + 3), k, j, P = [[0, .10, 0], [-.10, .34, .03], [.05, .58, 0], [-.03, .84, -.03], [.05, 1.08, 0]];
    m.K = 0; m.limb(P.map(function (p, i) { return [x + p[0], y + p[1] - .1, z + p[2], .045 - i * .006, .045 - i * .006]; }), 7, [.085, .058, .042], .04);
    [[-.40, .62, .10, .21], [.38, .70, -.05, .22], [-.22, .92, -.12, .21], [.26, 1.02, .10, .22], [-.36, 1.16, .05, .17], [.02, 1.26, 0, .25], [.44, 1.22, .02, .15], [0, .78, .22, .16]].forEach(function (c) {
      var b = [x + c[0] * .8, y + c[1] - .06, z + c[2]];
      m.quad([x - .012, y + c[1] * .72, z], [x + .012, y + c[1] * .72, z], [b[0] + .012, b[1], b[2]], [b[0] - .012, b[1], b[2]], [0, 0, 1], [.085, .058, .042]); m.quad([x + .012, y + c[1] * .72, z], [x - .012, y + c[1] * .72, z], [b[0] - .012, b[1], b[2]], [b[0] + .012, b[1], b[2]], [0, 0, -1], [.085, .058, .042]);
      for (j = 0; j < 3; j++) foliage(m, x + c[0] + (j - 1) * c[3] * .62, y + c[1] + (j === 1 ? .03 : 0), z + c[2] + (R() - .5) * .1, c[3] * .62, 30, .042, [LEAF[0] * 1.15, LEAF[1] * 1.15, LEAF[2]], R);
    });
  }

  // A glass wall from a to b (the outside is on the left hand when walking from b to a), n bays, dark frames (half: how thick), cross bars at the heights given
  function glazing(m, g, ax, az, bx, bz, y0, y1, n, seed, bars, R, half) {
    half = half || .017;
    var dx = (bx - ax) / n, dz = (bz - az) / n, l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l, k;
    var bar = function (s, e, t, lo, hi, col) { m.prism([[s, t], [e, t], [e, -t], [s, -t]].map(function (q) { return [ax + ux * q[0] - uz * q[1], az + uz * q[0] + ux * q[1]]; }), lo, hi, col || STEEL, 0, 0); };
    m.K = 0;
    for (k = 0; k <= n; k++) bar(l * k - half, l * k + half, half > .01 ? .04 : .02, y0, y1);
    bars.forEach(function (y) { bar(0, l * n, half > .01 ? .032 : .016, y - half, y + half); });
    for (k = 0; k < n; k++) g.quad([ax + dx * k, y0, az + dz * k], [ax + dx * (k + 1), y0, az + dz * (k + 1)], [ax + dx * (k + 1), y1, az + dz * (k + 1)], [ax + dx * k, y1, az + dz * k], [-uz, 0, ux], [R, seed + k, 1]);
    return bar;
  }
  /* ---------- the building, measured in the front photo ---------- */
  // A wall with openings: H = [[left, right, bottom, top], ...] from left to right
  function pierced(m, x0, x1, y0, y1, z0, z1, H, col, glow, ins) {
    var x = x0;
    H.forEach(function (h) {
      m.box(x, y0, z0, h[0], y1, z1, col, glow, ins); if (h[2] > y0) m.box(h[0], y0, z0, h[1], h[2], z1, col, glow, ins); if (h[3] < y1) m.box(h[0], h[3], z0, h[1], y1, z1, col, glow, ins); x = h[1];
    });
    m.box(x, y0, z0, x1, y1, z1, col, glow, ins);
  }
  // Side and back walls of a storey; the front is a lid, so it goes up with everything above when this storey is opened
  function shell(m, h, side) {                             // side: where the glass on the right side ends (0: no glass there)
    var zf = side ? ZG - .02 : ZW - .12;
    m.K = 11; m.box(XL, 0, ZB, XL + .18, h, zf, PLASTER, 1.22, 0); m.box(XR - .18, 0, ZB, XR, h, side || zf, PLASTER, 1.22, 0); m.box(XL + .18, 0, ZB, XR - .18, h, ZB + .12, PLASTER, 1.10, 0);
    m.K = 0; m.quad([XL + .184, 0, zf], [XL + .184, 0, ZB + .12], [XL + .184, h, ZB + .12], [XL + .184, h, zf], [1, 0, 0], WALL, 0, 1);
    m.quad([XR - .184, 0, ZB + .12], [XR - .184, 0, side || zf], [XR - .184, h, side || zf], [XR - .184, h, ZB + .12], [-1, 0, 0], WALL, 0, 1);
    m.quad([XL + .18, 0, ZB + .124], [XR - .18, 0, ZB + .124], [XR - .18, h, ZB + .124], [XL + .18, h, ZB + .124], [0, 0, 1], WALL, 0, 1);
    m.K = 2; for (var k = 0; k < 5; k++) { var a = XL + 1.0 + k * 2.3; m.quad([a + 1.4, .95, ZB - .006], [a, .95, ZB - .006], [a, h - .55, ZB - .006], [a + 1.4, h - .55, ZB - .006], [0, 0, -1], [.30, .22, .16], .45); } m.K = 0;
  }
  function plate(m, y, top) {                              // floor of a storey behind the glass
    m.K = 0; m.box(XL + .02, 0, ZB + .02, XR - .02, y, ZG - .07, [.42, .38, .33], 0, { ny: .9, pz: .5 });
    m.quad([XL + .05, y + .006, ZG - .08], [XR - .05, y + .006, ZG - .08], [XR - .05, y + .006, ZB + .05], [XL + .05, y + .006, ZB + .05], [0, 1, 0], top, 0, 1);
  }
  function rooms(m, y, list) { list.forEach(function (w) { m.K = 0; m.box(w[0], y, w[1], w[2], y + w[4], w[3], w[5] || WALL, 0, .95); }); }     // inner walls, low enough to look over
  function mat(m, x0, z0, x1, z1, y, col) { m.K = 0; m.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], col, 0, .85); }        // carpet, lawn or wooden floor
  function panes(m, g, ax, az, bx, bz, y0, y1, n, seed) {  // glass wall inside: black frames, clear panes
    var b = glazing(m, g, ax, az, bx, bz, y0, y1, n, seed, [y0 + .012, y1 - .012], .07), v = g.v; for (var i = g.n - n * 72; i < g.n; i += 12) v[i + 8] = .4;
    return b;
  }
  function slant(m, x, w, z0, y0, z1, y1, t, col, ins) {   // a bar that rises along z, as wide as 2w and t thick
    if (z0 < z1) { var q = z0; z0 = z1; z1 = q; q = y0; y0 = y1; y1 = q; }
    m.quad([x + w, y0, z0], [x + w, y1, z1], [x + w, y1 + t, z1], [x + w, y0 + t, z0], [1, 0, 0], col, 0, ins); m.quad([x - w, y1, z1], [x - w, y0, z0], [x - w, y0 + t, z0], [x - w, y1 + t, z1], [-1, 0, 0], col, 0, ins);
    m.quad([x - w, y0 + t, z0], [x + w, y0 + t, z0], [x + w, y1 + t, z1], [x - w, y1 + t, z1], [0, 1, 0], col, 0, ins);
  }
  // pointed arch as a frame on a wall that looks to the front: half width w, straight up to s, thickness t; fill: colour of the wall inside it
  function arch(m, x, y, w, s, t, z, col, fill) {
    var line = function (w, up) {
      var r = w * 1.7, e = Math.acos((r - w) / r), a = [[-w, 0], [-w, s]], n = 7, k;
      for (k = 1; k <= n; k++) a.push([-w + r - r * Math.cos(e * k / n), s + r * Math.sin(e * k / n) * up]);
      return a;
    }, o = line(w, 1), n = line(w - t, 1), d = .045, k;
    for (k = 0; k + 1 < o.length; k++) [-1, 1].forEach(function (q) {
      var P = function (a, zz) { return [x - a[0] * q, y + a[1], zz]; }, A = o[k], B = o[k + 1], C = n[k + 1], D = n[k], L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, N = [(B[1] - A[1]) / L * q, (B[0] - A[0]) / L, 0];
      if (q > 0) { m.quad(P(D, z + d), P(A, z + d), P(B, z + d), P(C, z + d), [0, 0, 1], col, .16, 1); m.quad(P(A, z + d), P(A, z), P(B, z), P(B, z + d), N, col, 0, 1); }
      else { m.quad(P(A, z + d), P(D, z + d), P(C, z + d), P(B, z + d), [0, 0, 1], col, .16, 1); m.quad(P(A, z), P(A, z + d), P(B, z + d), P(B, z), N, col, 0, 1); }
      if (fill) { var E = [0, D[1]], F = [0, C[1]]; if (q > 0) m.quad(P(E, z + .012), P(D, z + .012), P(C, z + .012), P(F, z + .012), [0, 0, 1], fill, .10, 1); else m.quad(P(D, z + .012), P(E, z + .012), P(F, z + .012), P(C, z + .012), [0, 0, 1], fill, .10, 1); }
    });
  }
  function stairs(m, y, x0, x1, z0, z1, h, n) {            // from z0 (foot) back to z1, with the green railings of the photos
    var k, d = (z0 - z1) / n; m.K = 0;
    for (k = 0; k < n; k++) { m.box(x0, y, z0 - d * (k + 1), x1, y + h * (k + 1) / n, z0 - d * k, [.21, .20, .19], 0, .9); m.box(x0 + .08, y + h * k / n + .05, z0 - d * k, x1 - .08, y + h * k / n + .075, z0 - d * k + .006, LAMP, k % 2 ? .5 : 1.0, .5); }
    [x0 + .03, x1 - .03].forEach(function (x) {
      slant(m, x, .022, z0, y + .42, z1, y + h + .42, .04, RAIL, 1);
      for (k = 0; k <= n * 2; k++) { var t = k / n / 2, z = lerp(z0, z1, t) + (k === n * 2 ? .02 : -.02), b = y + h * Math.min(n, Math.ceil(t * n + .001)) / n; m.box(x - .010, b, z - .010, x + .010, y + h * t + .43, z + .010, RAIL, 0, 1); }
    });
  }
  function railing(m, x0, z0, x1, z1, y) {                 // level green railing
    var n = Math.max(2, Math.round(Math.hypot(x1 - x0, z1 - z0) / .13)), k; m.K = 0;
    m.box(Math.min(x0, x1) - .02, y + .42, Math.min(z0, z1) - .02, Math.max(x0, x1) + .02, y + .46, Math.max(z0, z1) + .02, RAIL, 0, 1);
    for (k = 0; k <= n; k++) { var x = lerp(x0, x1, k / n), z = lerp(z0, z1, k / n); m.box(x - .01, y, z - .01, x + .01, y + .43, z + .01, RAIL, 0, 1); }
  }
  function column(m, x, z, y, h, col) { m.K = 0; m.box(x - .15, y, z - .15, x + .15, y + h, z + .15, col || WHITE, 0, .95); }
  function sofa(m, x0, z0, x1, z1, y, col, back) {         // back: side of the backrest: 'n' to the rear, 's' to the street, 'w' left, 'e' right
    var t = .11, b = y + .40; m.K = 0; m.box(x0, y + .02, z0, x1, y + .21, z1, col, 0, 1);
    if (back === 'n') m.box(x0, y, z0, x1, b, z0 + t, col, 0, 1); else if (back === 's') m.box(x0, y, z1 - t, x1, b, z1, col, 0, 1); else if (back === 'w') m.box(x0, y, z0, x0 + t, b, z1, col, 0, 1); else if (back === 'e') m.box(x1 - t, y, z0, x1, b, z1, col, 0, 1);
  }
  function stools(m, y, list, r, h) { list.forEach(function (q) { m.cyl(q[0], q[1], y, y + (h || .20), r || .13, r || .13, 12, q[2], 0, 1); }); }
  function round(m, x, z, y, r, col) { m.K = 0; m.cyl(x, z, y, y + .28, .03, .03, 7, DARK, 0, 1); m.cyl(x, z, y + .28, y + .31, r, r, 20, col || WHITE, 0, 1); }
  function chair(m, x, z, y, s, col) { m.K = 0; m.box(x - .10, y + .10, z - .10, x + .10, y + .20, z + .10, col, 0, 1); m.box(x - .10, y + .16, z + (s > 0 ? .07 : -.11), x + .10, y + .46, z + (s > 0 ? .11 : -.07), col, 0, 1); m.box(x - .015, y, z - .015, x + .015, y + .1, z + .015, DARK, 0, 1); }       // s 1: its back is on the street side
  function plants(m, x0, z0, x1, z1, y, n, seed) { var R = rnd(seed * 91 + 7), k; for (k = 0; k < n; k++) foliage(m, lerp(x0, x1, (k + .5) / n), y + .08 + .10 * R(), lerp(z0, z1, R()), .15, 26, .055, [LEAF[0] * 1.6, LEAF[1] * 1.8, LEAF[2]], R, .8); }
  function indoorTree(m, x, z, y, h, r, seed) { var R = rnd(seed * 57 + 3), k; m.K = 0; m.cyl(x, z, y, y + h * .7, .045, .03, 7, [.10, .06, .035], 0, .8); for (k = 0; k < 9; k++) { var a = k * 2.4, e = 1 - 2 * (k + .5) / 9; foliage(m, x + Math.sin(a) * r * .55, y + h + e * r * .5, z + Math.cos(a) * r * .55, r * .55, 44, .06, [LEAF[0] * 1.5, LEAF[1] * 2.0, LEAF[2]], R, .85); } }
  function hexTable(m, x, z, y, col) { m.K = 0; m.cyl(x, z, y, y + .36, .30, .30, 6, [.52, .50, .47], 0, 1); m.cyl(x, z, y + .36, y + .39, .34, .34, 6, col, 0, 1); }
  // Eight upright steel channels in front of the glass; every storey has its piece of them
  function fins(m, y0, y1) {
    m.K = .55;
    for (var k = 0; k < 8; k++) { var x = lerp(FX0, FX1, k / 7); m.box(x - .062, y0, ZG + .03, x - .040, y1, ZS - .02, BRONZE, 0, 0); m.box(x - .062, y0, ZS - .045, x + .062, y1, ZS - .02, BRONZE, 0, 0); m.box(x - .062, y0, ZG + .03, x + .062, y1, ZG + .055, BRONZE, 0, 0); }
    m.K = 0;
  }
  function front(m, g, h, seed, bars, y0) {                // the blue glass: 21 panes across, the right corner is glass too
    glazing(m, g, GL, ZG, GR, ZG, y0 || 0, h, 21, seed, bars, .27, .009); glazing(m, g, GR, ZG, GR, ZR, y0 || 0, h, 5, seed + 40, bars, .27, .009);
  }

  // Ground floor: three separate entrances - masjid on the left, Saylani Transactions in the middle, IT Park on the right
  var DOORS = [[-5.29, -3.91, 1.81], [-2.24, -1.16, 1.76], [3.91, 5.03, 1.70]], GWIN = [[.39, 2.02, .47, 1.72], [2.41, 3.31, .47, 1.72]];
  function groundFloor() {
    var m = new Mesh(), g = new Mesh(), lid = new Mesh(), lg = new Mesh(), y = POD, k, x, z, Q = rnd(91);
    m.K = 11; m.box(XL, 0, ZB, XR, y, ZW, PLASTER, 1.15, 0);
    m.K = 0; m.quad([XL + .05, y + .006, ZW - .02], [XR - .05, y + .006, ZW - .02], [XR - .05, y + .006, ZB + .05], [XL + .05, y + .006, ZB + .05], [0, 1, 0], TILE, 0, 1);
    shell(m, SOF, 0);
    // front wall with its openings, the pilasters and the concrete slab above
    lid.K = 11; pierced(lid, XL, XR, y, SOF, ZW - .12, ZW, [[DOORS[0][0], DOORS[0][1], y, DOORS[0][2]], [DOORS[1][0], DOORS[1][1], y, DOORS[1][2]], GWIN[0].slice(), GWIN[1].slice(), [DOORS[2][0], DOORS[2][1], y, DOORS[2][2]]], PLASTER, .62, { nz: .7, px: .35, nx: .35, ny: .3 });
    [[XL, -6.02], [-.09, .21], [5.68, XR]].forEach(function (p) { lid.box(p[0], 0, ZW, p[1], SOF, ZS - .04, PLASTER, .40, 0); });
    lid.box(XL - .05, SOF, ZB, 6.42, HG, ZS, PLASTER, 1.30, { ny: .35 });
    lid.K = 0; [-4.5, -3.05, -1.6, 1.3, 2.75, 4.2].forEach(function (q) { lid.box(q - .04, SOF - .10, ZW + .28, q + .04, SOF, ZW + .36, [.02, .02, .022]); lid.box(q - .028, SOF - .106, ZW + .292, q + .028, SOF - .10, ZW + .348, [1, .80, .55], 3.4); });      // small black spotlights
    // doors: dark ribbed wood; the masjid stands open
    var leaf = function (x0, x1, top, z0) { var n = Math.round((x1 - x0) / .055), w = (x1 - x0) / n; lid.box(x0, y, z0 - .03, x1, top, z0, DARKWOOD, 0, 0); for (k = 0; k < n; k++) lid.box(x0 + w * k + .012, y, z0, x0 + w * (k + 1) - .012, top, z0 + .02, DARKWOOD, 0, 0); };
    [1, 2].forEach(function (d) { var D = DOORS[d], c = (D[0] + D[1]) / 2; leaf(D[0], c - .012, D[2], ZW - .07); leaf(c + .012, D[1], D[2], ZW - .07); lid.box(c - .055, y + .52, ZW - .05, c - .035, y + .80, ZW - .015, [.35, .34, .32]); lid.box(c + .035, y + .52, ZW - .05, c + .055, y + .80, ZW - .015, [.35, .34, .32]); });
    [[DOORS[0][0], 1], [DOORS[0][1], -1]].forEach(function (d) { for (k = 0; k < 8; k++) { var a = d[0] + d[1] * (.02 + k * .012), zz = ZW - .16 - k * .078; lid.box(Math.min(a, a + d[1] * .035), y, zz - .06, Math.max(a, a + d[1] * .035), DOORS[0][2], zz, DARKWOOD, 0, .35); } });
    // sign boards above the doors (their letters come with the other signs)
    DOORS.forEach(function (D, i) { var b = BOARDS[i]; lid.box(b[0], b[2], ZW, b[1], b[2] + .185, ZW + .05, [.028, .026, .025], 0, 0); });
    GWIN.forEach(function (w, i) { var n = i ? 2 : 3; glazing(lid, lg, w[0], ZW - .05, w[1], ZW - .05, w[2], w[3], n, 5 + i * 9, [w[2] + .012, w[3] - .012], .16); });

    /* inside */
    rooms(m, y, [[-5.02, -.9, -4.94, 2.2, 1.25], [-4.94, 1.36, -4.45, 1.44, 1.25], [-3.45, 1.36, 2.55, 1.44, 1.25], [-2.76, 1.44, -2.68, ZW - .14, 1.25], [2.47, 1.44, 2.55, ZW - .14, 1.25], [2.87, -2.3, 2.95, 1.44, 1.25, [.24, .23, .22]], [2.95, -2.3, XR - .2, -2.22, 1.25, [.24, .23, .22]], [XL + .2, -.98, -4.94, -.9, 1.25], [2.55, 1.36, 2.95, 1.44, 1.25]]);
    // masjid foyer: green mat, shelves for shoes, bench with the calligraphy wall
    mat(m, -4.35, 1.6, -3.55, 2.05, y + .012, [.03, .14, .035]); m.box(-3.35, y, 1.46, -2.78, y + .20, 3.2, [.36, .30, .24], 0, 1);
    for (k = 0; k < 4; k++) m.box(-4.92, y, 2.35 + k * .40, -4.70, y + .75, 2.69 + k * .40, WOOD, 0, 1);
    m.ring(-4.0, SOF - .30, 2.6, .24, .05, 24, LAMP, 2.0, -1); m.ring(-4.0, SOF - .42, 2.6, .13, .04, 20, LAMP, 2.0, -1);
    // wudu area: a row of seats along the wall, white cupboards
    for (k = 0; k < 6; k++) { m.box(-6.14, y, -.62 + k * .46, -5.92, y + .16, -.36 + k * .46, STEP, 0, 1); m.box(-6.22, y + .42, -.52 + k * .46, -6.16, y + .47, -.46 + k * .46, [.6, .6, .6], 0, 1); }
    m.box(-5.20, y, -.8, -5.04, y + 1.1, 1.9, WHITE, 0, 1); mat(m, -5.86, -.75, -5.30, 2.2, y + .012, [.17, .15, .10]);
    // prayer hall: white columns, dark inlaid lines in the marble, as in the photos
    mat(m, XL + .22, ZB + .16, 2.85, -1.0, y + .010, [.62, .52, .40]); mat(m, -4.92, -1.0, 2.85, 1.34, y + .010, [.62, .52, .40]); mat(m, 2.85, ZB + .16, XR - .22, -2.32, y + .010, [.62, .52, .40]);
    [-2.9, -.2, 2.3].forEach(function (q) { [-3.5, -.6].forEach(function (w) { column(m, q, w, y, 2.2, [.64, .60, .54]); }); }); column(m, 4.7, -3.5, y, 2.2, [.64, .60, .54]);
    [[-1.55, -2.05, 1.15], [1.05, -2.05, 1.15], [-4.2, -3.2, .95]].forEach(function (r) { m.ring(r[0], y + .02, r[1], r[2], .035, 40, [.055, .040, .030], 0, .5); });
    // the wall opposite the entrance: group of pointed arches, prayer clock, and on two steps the niche of the mihrab
    var CREAM = [.60, .54, .45], PALE = [.95, .90, .82], INNER = [.40, .33, .25], bz = ZB + .17;
    arch(m, -1.55, y, .50, 1.05, .06, bz, PALE, INNER); [-1, 1].forEach(function (q) { arch(m, -1.55 + q * .88, y, .32, .98, .05, bz, PALE, INNER); arch(m, -1.55 + q * .72, y, .62, .98, .045, bz, PALE); });
    m.box(.86, y + .88, bz, 1.08, y + 1.46, bz + .05, [.012, .012, .014], 0, 1); for (k = 0; k < 6; k++) m.box(.90, y + .94 + k * .085, bz + .05, 1.04, y + .97 + k * .085, bz + .056, k ? [1, .10, .06] : [.10, .9, .35], 1.4, 1);
    m.box(2.45, y, bz, 4.55, y + .06, bz + .95, STEP, 0, 1); m.box(2.62, y + .06, bz, 4.38, y + .12, bz + .62, STEP, 0, 1); m.box(2.85, y + .12, bz, 4.15, y + 1.80, bz + .12, CREAM, 0, 1); arch(m, 3.5, y + .12, .30, .95, .06, bz + .12, PALE, INNER);
    // curtains in front of the windows, bookshelf, and the wooden chandelier in the shape of a flower
    var folds = function (a, b, side) { for (var n = Math.round((b - a) / .085), q = 0; q < n; q++) { var u = a + (b - a) * q / n, d = q % 2 ? .05 : .085; if (side) m.box(XR - .2 - d, y + .04, u, XR - .2, y + 1.95, u + (b - a) / n, CREAM, 0, 1); else m.box(u, y + .04, bz, u + (b - a) / n, y + 1.95, bz + d, CREAM, 0, 1); } };
    folds(-5.75, -5.05); folds(-4.55, -3.75, 1); folds(-3.45, -2.6, 1); m.box(5.1, y, bz, 5.6, y + 1.05, bz + .18, [.46, .47, .47], 0, 1);
    for (k = 0; k < 8; k++) { var fa = k * Math.PI / 4; m.ring(1.05 + Math.sin(fa) * .46, SOF - .42, -2.05 + Math.cos(fa) * .46, .46, .04, 22, [.36, .235, .12], .06, 1); m.box(1.05 + Math.sin(fa) * .90 - .03, SOF - .50, -2.05 + Math.cos(fa) * .90 - .03, 1.05 + Math.sin(fa) * .90 + .03, SOF - .47, -2.05 + Math.cos(fa) * .90 + .03, LAMP, 2.2, -1); }
    // Saylani Transactions: black desk, seats, dark lines in the floor
    m.box(1.0, y, 2.25, 1.25, y + .52, 3.5, [.020, .018, .018], 0, 1); m.box(1.25, y, 2.25, 1.9, y + .52, 2.48, [.020, .018, .018], 0, 1); m.box(.96, y + .52, 2.2, 1.92, y + .55, 3.52, [.055, .050, .048], 0, 1); m.box(1.45, y + .55, 2.9, 1.49, y + .80, 3.2, DARK, 0, 1);
    m.ring(-.9, y + .02, 2.85, .95, .05, 40, [.03, .028, .027], 0, .5); m.ring(-.9, y + .02, 2.85, .78, .03, 40, [.03, .028, .027], 0, .5);
    sofa(m, -2.55, 1.6, -1.6, 1.98, y, [.36, .17, .075], 'n'); stools(m, y, [[-1.1, 1.85, YELLOW], [-.6, 1.85, YELLOW]], .16, .24); m.box(-.35, y, 1.45, .8, y + 1.25, 1.49, [.33, .33, .34], 0, 1);
    // IT Park lobby: stairs along the right wall, vending machine, plant
    stairs(m, y, 4.95, 5.80, 3.0, 1.1, .95, 8); m.box(4.0, y, .15, 5.80, y + .95, 1.1, [.21, .20, .19], 0, .9); railing(m, 4.03, .2, 4.03, 1.1, y + .95);
    m.box(2.98, y, 1.75, 3.30, y + .92, 2.15, [.03, .032, .035], 0, 1); m.box(3.30, y + .18, 1.79, 3.31, y + .86, 2.02, [.55, .70, .85], .25, 1); m.box(3.02, y, .65, 3.22, y + .24, 1.35, WOOD, 0, 1); m.cyl(3.25, .3, y, y + .28, .12, .15, 12, DARK, 0, 1); plants(m, 3.15, .2, 3.35, .4, y + .34, 2, 6);
    for (k = 0; k < 4; k++) m.box(-2.2 + k * 1.15, SOF - .10, 2.85, -1.5 + k * 1.15, SOF - .06, 2.92, [1, .85, .68], 1.1, -1);
    m.ring(4.2, SOF - .15, 2.7, .30, .05, 24, LAMP, 1.6, -1);
    return { m: m, g: g, lid: lid, lg: lg, h: SOF, H: HG };
  }

  // 1st floor: reception, the open bootcamp area, conference room and offices
  function firstFloor() {
    var m = new Mesh(), g = new Mesh(), lid = new Mesh(), lg = new Mesh(), h = H1, y = .12, k, x, z, Q = rnd(17);
    plate(m, y, [.50, .47, .43]); shell(m, h, ZR);
    front(lid, lg, h, 0, [.02, h - .03]); fins(lid, .30, h); lid.K = 0; lid.box(GL + .06, h - .24, ZG - .34, GR - .06, h, ZG - .10, WHITE, 0, .55);
    var OAK = [.47, .27, .125], T1 = [.020, .16, .19], T2 = [.20, .19, .055], CREAMY = [.60, .54, .44];
    rooms(m, y, [[2.98, 1.45, 3.06, 2.35, 1.1, OAK], [2.98, 3.15, 3.06, ZG - .12, 1.1, OAK], [2.98, -.75, 3.06, 1.45, 1.1], [3.06, -.83, XR - .2, -.75, 1.1, [.24, .23, .22]],
      [XL + .2, -3.16, -2.62, -3.08, .95, [.13, .07, .045]], [-4.44, ZB + .14, -4.36, -3.16, .95], [-2.70, ZB + .14, -2.62, -3.08, .95, OAK], [-.72, ZB + .14, -.64, -3.1, .95, [.13, .07, .045]], [1.66, ZB + .14, 1.74, -3.1, .95, [.13, .07, .045]], [4.10, ZB + .14, 4.18, -3.1, .95, OAK]]);
    // reception and the stairs with green railings
    m.box(3.75, y, 3.15, 5.05, y + .50, 3.45, [.33, .34, .36], 0, 1); m.box(3.75, y, 2.75, 4.0, y + .50, 3.15, [.33, .34, .36], 0, 1); m.box(3.72, y + .50, 3.10, 5.08, y + .53, 3.48, WHITE, 0, 1); m.box(4.3, y + .53, 3.18, 4.55, y + .72, 3.21, DARK, 0, 1);
    sofa(m, 5.35, 3.35, 5.78, 4.35, y, [.022, .022, .026], 'e'); m.box(3.2, y, 4.05, 3.24, y + .95, 4.40, [.16, .42, .12], .05, 1);
    stairs(m, y, 4.95, 5.80, 1.35, -.45, .95, 8); m.box(3.95, y, -.70, 5.80, y + .95, -.45, [.21, .20, .19], 0, .9); m.box(3.95, y + .004, -.45, 4.80, y + .012, 1.35, [.02, .02, .022], 0, .3); railing(m, 3.95, -.45, 3.95, 1.35, y); railing(m, 3.95, 1.35, 4.80, 1.35, y); railing(m, 4.80, -.45, 4.80, 1.35, y);
    // booths along the windows: white seats between planters, under a frame of timber
    for (k = 0; k < 3; k++) {
      x = -1.55 + k * 1.48; m.box(x, y, 3.05, x + .22, y + .42, 4.40, OAK, 0, 1); plants(m, x + .11, 3.2, x + .12, 4.25, y + .46, 3, 3 + k);
      sofa(m, x + .24, 3.2, x + .56, 4.35, y, WHITE, 'w'); sofa(m, x + 1.10, 3.2, x + 1.42, 4.35, y, WHITE, 'e'); m.box(x + .66, y + .30, 3.35, x + 1.0, y + .33, 4.2, DARKWOOD, 0, 1); m.box(x + .80, y, 3.7, x + .86, y + .3, 3.8, DARK, 0, 1);
      [[x + .03, 3.08], [x + .03, 4.36]].forEach(function (q) { m.box(q[0], y, q[1], q[0] + .05, y + 1.45, q[1] + .05, OAK, 0, 1); }); for (var s = 0; s < 5; s++) m.box(x + .03, y + 1.42, 3.08 + s * .32, x + 1.48, y + 1.47, 3.12 + s * .32, OAK, 0, 1);
    }
    x = 2.89; m.box(x, y, 3.05, x + .08, y + .42, 4.40, OAK, 0, 1);
    // window bar, teamwork corner, team desks in front of the yellow and blue panels
    m.box(-6.0, y + .48, 4.02, -2.2, y + .52, 4.38, [.42, .20, .10], 0, 1); for (k = 0; k < 7; k++) { m.box(-5.9 + k * .60, y, 4.3, -5.87 + k * .60, y + .48, 4.33, DARK, 0, 1); m.cyl(-5.65 + k * .55, 3.78, y, y + .30, .09, .09, 10, CREAMY, 0, 1); }
    [[-5.6, 2.35, T1], [-5.05, 2.35, T2], [-4.5, 2.35, T2], [-5.6, 2.9, T2], [-5.05, 2.9, T1], [-4.5, 2.9, T1], [-3.95, 2.62, T2]].forEach(function (q) { m.box(q[0] - .26, y, q[1] - .26, q[0] + .26, y + .24, q[1] + .26, q[2], 0, 1); });
    m.box(XL + .19, y + .35, 2.0, XL + .21, y + 1.35, 3.6, [.62, .62, .60], .04, 1); for (k = 0; k < 6; k++) m.box(XL + .21, y + .76, 2.25 + k * .19, XL + .215, y + .92, 2.38 + k * .19, [.03, .035, .05], 0, 1);
    [[.75, YELLOW], [1.2, [.014, .035, .16]], [1.65, YELLOW]].forEach(function (q) { m.box(XL + .19, y + .15, q[0] - .72, XL + .215, y + 1.55, q[0] - .29, q[1], .03, 1); });
    [[-5.35, .15], [-5.35, 1.05], [-3.95, .15], [-3.95, 1.05]].forEach(function (q) { m.box(q[0] - .42, y + .34, q[1] - .26, q[0] + .42, y + .38, q[1] + .26, [.03, .032, .036], 0, 1); m.box(q[0] - .40, y, q[1] - .015, q[0] + .40, y + .52, q[1] + .015, [.014, .035, .16], 0, 1); [-.2, .2].forEach(function (d) { chair(m, q[0] + d, q[1] + .42, y, 1, CREAMY); chair(m, q[0] + d, q[1] - .42, y, -1, CREAMY); }); });
    // hexagon tables with stools
    [[-1.85, 1.75], [-1.05, 1.28], [-.25, 1.75], [.95, 1.75], [1.75, 1.28], [-1.85, .55], [1.75, .25]].forEach(function (q, i) { hexTable(m, q[0], q[1], y, i % 3 ? [.46, .30, .19] : [.62, .56, .48]); stools(m, y, [[q[0] - .40, q[1] + .26, T1], [q[0] + .40, q[1] + .26, T2], [q[0], q[1] - .47, i % 2 ? T1 : T2]], .12, .20); });
    // tree lounge: round seat with a tree, small stools
    m.cyl(.25, -.75, y, y + .22, .62, .64, 26, CREAMY, 0, 1); m.cyl(.25, -.75, y + .22, y + .44, .34, .32, 22, CREAMY, 0, 1); indoorTree(m, .25, -.75, y + .40, .62, .44, 4); for (k = 0; k < 7; k++) { var a = k * .897 + .3; stools(m, y, [[.25 + Math.sin(a) * .92, -.75 + Math.cos(a) * .92, k % 2 ? WHITE : [.35, .48, .47]]], .11, .18); }
    [[-2.55, 2.05], [2.55, 2.35], [-2.55, -.75], [2.35, -1.05], [-2.55, .75], [.25, 2.35]].forEach(function (q) { column(m, q[0], q[1], y, 1.55); });
    // conference room: glass front, long table, dark wall
    mat(m, XL + .22, -3.05, -2.95, -.62, y + .012, [.30, .19, .11]); panes(m, g, XL + .2, -.55, -2.9, -.55, y, y + 1.35, 5, 60); panes(m, g, -2.9, -.55, -2.9, -3.08, y, y + 1.35, 4, 66);
    m.box(-5.9, y + .32, -2.15, -3.4, y + .37, -1.45, [.38, .20, .11], 0, 1); m.box(-5.5, y, -1.95, -3.8, y + .32, -1.65, DARKWOOD, 0, 1); for (k = 0; k < 6; k++) { chair(m, -5.68 + k * .41, -1.22, y, 1, CREAMY); chair(m, -5.68 + k * .41, -2.38, y, -1, CREAMY); } m.box(XL + .2, y, -3.05, XL + .26, y + 1.2, -.6, [.09, .045, .028], 0, 1); m.box(XL + .26, y + .45, -2.3, XL + .28, y + 1.0, -1.3, [.02, .03, .05], .12, 1);
    // washroom and kitchen
    mat(m, XL + .22, ZB + .16, -4.46, -3.18, y + .012, [.34, .33, .32]); m.box(XL + .22, y, -5.05, XL + .55, y + .42, -3.5, [.33, .26, .21], 0, 1); m.box(-5.2, y, ZB + .14, -5.15, y + .9, -4.2, WHITE, 0, 1); m.box(-4.8, y, ZB + .14, -4.75, y + .9, -4.2, WHITE, 0, 1);
    m.box(-4.34, y, ZB + .14, -3.2, y + .44, ZB + .46, WHITE, 0, 1); m.box(-3.0, y, ZB + .16, -2.72, y + .95, ZB + .48, [.36, .37, .38], 0, 1); m.box(-3.9, y + .30, -4.05, -3.2, y + .34, -3.6, YELLOW, 0, 1); m.box(-3.6, y, -3.87, -3.5, y + .3, -3.78, DARK, 0, 1);
    // office lounge, manager and trainer room behind glass, quiet sofas, coffee bar
    sofa(m, -2.5, -4.95, -1.1, -4.55, y, [.44, .39, .30], 'n'); sofa(m, -2.5, -4.35, -2.1, -3.4, y, [.44, .39, .30], 'w'); m.box(-1.8, y + .18, -4.2, -1.1, y + .22, -3.7, [.38, .18, .09], 0, 1);
    [[-.64, 1.66], [1.74, 4.10]].forEach(function (r, i) {
      mat(m, r[0] + .02, ZB + .16, r[1] - .02, -3.12, y + .012, [.30, .19, .11]); panes(m, g, r[0], -3.1, r[1], -3.1, y, y + 1.35, 4, 72 + i * 6);
      var c = (r[0] + r[1]) / 2 + .25; m.box(c - .55, y + .33, -4.55, c + .55, y + .38, -4.2, [.36, .20, .12], 0, 1); m.box(c - .5, y, -4.4, c + .5, y + .33, -4.34, DARKWOOD, 0, 1); chair(m, c, -4.8, y, -1, DARK); chair(m, c - .25, -3.85, y, 1, CREAMY); chair(m, c + .25, -3.85, y, 1, CREAMY); sofa(m, r[0] + .1, -4.4, r[0] + .45, -3.5, y, [.022, .022, .026], 'w');
    });
    sofa(m, 4.45, -4.9, 5.7, -4.5, y, [.33, .29, .20], 'n'); sofa(m, 4.45, -2.0, 5.7, -1.6, y, [.33, .29, .20], 's'); round(m, 4.8, -4.05, y, .17); round(m, 5.35, -3.95, y, .17); round(m, 4.8, -2.4, y, .17); round(m, 5.35, -2.45, y, .17); m.box(4.18, y, -4.95, 4.22, y + 1.0, -3.2, OAK, 0, 1);
    m.box(2.75, y, -2.55, 2.97, y + 1.15, -.95, OAK, 0, 1); m.box(2.72, y + .52, -2.45, 2.75, y + 1.0, -1.05, [1, .62, .30], .55, 1); m.box(2.25, y + .46, -2.4, 2.62, y + .50, -1.35, OAK, 0, 1); m.box(2.40, y, -2.3, 2.46, y + .46, -1.45, DARK, 0, 1); stools(m, y, [[2.08, -2.2, OAK], [2.08, -1.85, OAK], [2.08, -1.5, OAK]], .08, .32);
    // six-sided lamps, as seen from the street
    [[-3.35, 2.9, .30], [-1.05, 1.5, .34], [.95, 2.6, .34], [1.75, 1.1, .30], [-4.6, .6, .34], [-1.2, .1, .28]].forEach(function (q) { m.ring(q[0], h - .30, q[1], q[2], .035, 6, [1, .93, .84], 2.3, -1); });
    for (k = 0; k < 4; k++) { m.box(-.5 + k * 1.15, h - .10, -4.3, .2 + k * 1.15, h - .06, -4.24, [1, .90, .78], 1.2, -1); m.cyl(3.5 + k * .5, 2.2, h - .4, h - .3, .05, .02, 8, LAMP, 2.0, -1); }
    return { m: m, g: g, lid: lid, lg: lg, h: h, H: h };
  }

  // 2nd floor: lobby with the green wall, waiting and play area, the lab with its rows of seats
  function secondFloor() {
    var m = new Mesh(), g = new Mesh(), lid = new Mesh(), lg = new Mesh(), h = H2, y = .12, k, r, x, z, Q = rnd(33);
    plate(m, y, [.55, .52, .48]); shell(m, h, ZR);
    front(lid, lg, h, 100, [.02]); fins(lid, 0, h); lid.K = 0; lid.box(GL + .06, h - .20, ZG - .34, GR - .06, h, ZG - .10, WHITE, 0, .55);
    var GRASS = [.055, .19, .020], CREAMY = [.60, .54, .44];
    rooms(m, y, [[XL + .2, .36, -3.9, .44, 1.1], [-2.9, .36, 1.5, .44, 1.1], [2.5, .36, 2.98, .44, 1.1], [2.98, -.75, 3.06, 1.6, 1.1], [3.06, -.83, XR - .2, -.75, 1.1, [.24, .23, .22]], [2.98, ZB + .14, 3.06, -.75, 1.1]]);
    // lobby: stairs, plant wall with the glass door
    m.box(2.99, y, 1.6, 3.05, y + 1.35, 2.35, [.018, .055, .010], 0, .8); m.box(2.99, y, 3.25, 3.05, y + 1.35, ZG - .12, [.018, .055, .010], 0, .8); for (k = 0; k < 22; k++) { z = k % 2 ? lerp(1.7, 2.3, Q()) : lerp(3.3, 4.35, Q()); foliage(m, 3.05, y + .1 + 1.2 * Q(), z, .16, 20, .05, [LEAF[0] * .9, LEAF[1] * 1.3, LEAF[2]], Q, .8); }
    panes(m, g, 3.02, 2.35, 3.02, 3.25, y, y + 1.2, 2, 160);
    stairs(m, y, 4.95, 5.80, 1.35, -.45, .95, 8); m.box(3.95, y, -.70, 5.80, y + .95, -.45, [.21, .20, .19], 0, .9); m.box(3.95, y + .004, -.45, 4.80, y + .012, 1.35, [.02, .02, .022], 0, .3); railing(m, 3.95, -.45, 3.95, 1.35, y); railing(m, 3.95, 1.35, 4.80, 1.35, y); railing(m, 4.80, -.45, 4.80, 1.35, y);
    column(m, 4.2, 3.3, y, 1.6);
    // waiting area: lawn along the windows with a long bench, tree on a round yellow seat
    mat(m, -3.2, 3.35, 2.6, 4.45, y + .014, GRASS); mat(m, XL + .22, 1.7, -3.2, 4.45, y + .014, GRASS); m.box(-2.9, y, 4.05, 2.45, y + .22, 4.35, [.42, .25, .12], 0, 1); m.box(-2.9, y + .22, 4.05, 2.45, y + .27, 4.35, CREAMY, 0, 1);
    m.cyl(-4.65, 3.05, y, y + .22, .66, .68, 28, YELLOW, 0, 1); m.cyl(-4.65, 3.05, y + .22, y + .46, .36, .34, 22, YELLOW, 0, 1); indoorTree(m, -4.65, 3.05, y + .42, .62, .46, 9); stools(m, y, [[-3.75, 2.55, [.03, .16, .25]], [-5.7, 2.35, [.03, .16, .25]]], .15, .2);
    // the yellow ring between the two doors of the lab, lantern columns
    m.K = 0; for (k = 0; k < 28; k++) { var a = k / 28 * 6.2832, b = (k + 1) / 28 * 6.2832, R0 = .40, R1 = .56, P = function (t, q, w) { return [-.75 + Math.sin(t) * q, y + .56 + Math.cos(t) * q, w]; }; m.quad(P(b, R1, .72), P(a, R1, .72), P(a, R0, .72), P(b, R0, .72), [0, 0, 1], [.72, .33, .02], .22, 1); m.quad(P(b, R1, .45), P(a, R1, .45), P(a, R1, .72), P(b, R1, .72), [Math.sin(a), Math.cos(a), 0], [.60, .27, .02], .10, 1); m.quad(P(a, R0, .45), P(b, R0, .45), P(b, R0, .72), P(a, R0, .72), [-Math.sin(a), -Math.cos(a), 0], [.60, .27, .02], .16, 1); }
    [[-2.3, 1.7], [.9, 1.7]].forEach(function (q) { m.box(q[0] - .15, y, q[1] - .15, q[0] + .15, y + 1.5, q[1] + .15, [1, .90, .76], .42, 1); [-1, 1].forEach(function (s) { [-1, 1].forEach(function (t) { m.box(q[0] + s * .16 - .015, y, q[1] + t * .16 - .015, q[0] + s * .16 + .015, y + 1.52, q[1] + t * .16 + .015, STEEL, 0, 1); }); }); });
    panes(m, g, -3.9, .40, -2.9, .40, y, y + 1.1, 2, 170); panes(m, g, 1.5, .40, 2.5, .40, y, y + 1.1, 2, 174);
    // lab: rows of black seats facing the stage at the back
    m.box(XL + .22, y, ZB + .14, 2.96, y + .10, -4.15, [.38, .22, .12], 0, 1); m.box(-6.0, y + .1, -4.5, -5.6, y + .55, -4.3, DARKWOOD, 0, 1);
    for (r = 0; r < 7; r++) for (k = 0; k < 17; k++) { x = -5.85 + k * .46 + (k > 4 ? .32 : 0) + (k > 11 ? .32 : 0); if (x > 2.7) continue; z = -3.5 + r * .50; m.box(x - .15, y + .10, z - .12, x + .15, y + .19, z + .12, r % 7 === 6 ? T2G : [.035, .036, .040], 0, 1); m.box(x - .15, y + .17, z + .10, x + .15, y + .46, z + .15, [.36, .34, .30], 0, 1); m.box(x - .02, y, z, x + .02, y + .1, z + .04, DARK, 0, 1); }
    for (k = 0; k < 6; k++) [-3.1, -1.3].forEach(function (q) { m.box(-5.7 + k * 1.45, h - .10, q, -5.0 + k * 1.45, h - .06, q + .06, [1, .92, .82], 1.4, -1); });
    for (k = 0; k < 5; k++) m.box(-5.3 + k * 1.6, h - .10, 2.4, -4.6 + k * 1.6, h - .06, 2.46, [1, .92, .82], 1.1, -1); m.ring(4.4, h - .2, 2.6, .34, .05, 28, LAMP, 1.6, -1);
    return { m: m, g: g, lid: lid, lg: lg, h: h, H: h };
  }

  function roof() {                                        // glass parapet, the steel frame above it and the letters SAYLANI
    var m = new Mesh(), g = new Mesh(), k, x, top = 1.08, SILVER = [.50, .52, .55], lz = 3.95, w;
    m.K = 11; m.box(XL + .02, 0, ZB + .02, XR - .02, .16, ZG - .07, [.36, .34, .31], 1.1, { ny: .9 }); m.box(XL, 0, ZB, XL + .14, .58, ZG - .05, PLASTER, 1.1, 0); m.box(XR - .14, 0, ZB, XR, .58, ZR, PLASTER, 1.1, 0); m.box(XL, 0, ZB, XR, .58, ZB + .14, PLASTER, 1.1, 0);
    front(m, g, .58, 200, [.02, .56]); fins(m, 0, top); m.K = .55;
    m.box(FX0 - .06, top - .06, ZS - .10, FX1 + .06, top, ZS - .02, BRONZE, 0, 0); m.box(FX0 - .06, .73, ZS - .08, FX1 + .06, .77, ZS - .04, BRONZE, 0, 0); m.box(FX0 - .06, top - .06, 3.36, FX1 + .06, top, 3.44, BRONZE, 0, 0);
    for (k = 0; k < 8; k++) { x = lerp(FX0, FX1, k / 7); m.box(x - .035, top - .05, 3.4, x + .035, top - .005, ZS - .06, BRONZE, 0, 0); m.box(x - .03, .16, 3.37, x + .03, top - .05, 3.43, BRONZE, 0, 0); }
    for (k = 0; k < 15; k++) { x = -3.45 + k * .49; m.K = .55; m.box(x - .014, .16, lz - .05, x + .014, 2.05, lz - .02, BRONZE, 0, 0); }
    m.box(-3.5, 1.58, lz - .06, 3.45, 1.62, lz - .02, BRONZE, 0, 0); m.box(-3.5, 2.08, lz - .06, 3.45, 2.12, lz - .02, BRONZE, 0, 0);
    w = setLine('SAYLANI', 22).w; letters(m, 'SAYLANI', -3.66, 1.46, lz, .94, .14, SILVER, 7.26 / w, 22);
    m.K = 11; m.box(3.6, .16, -3.9, 5.7, 1.45, -1.2, PLASTER, 1.1, 0); m.K = 0;                    // head of the stairs (not seen from the street: simple)
    for (k = 0; k < 4; k++) { x = -5.2 + k * 1.9; m.box(x, .16, -3.4, x + .9, .62, -2.6, [.30, .30, .31]); m.cyl(x + .45, -3.0, .62, .66, .28, .28, 14, DARK); }
    return { m: m, g: g, h: 100 };
  }

  // In front of the building: steps to the masjid and to Saylani Transactions, the ramp to the IT Park, planters between them
  function terrace() {
    var m = new Mesh(), k, s, y;
    m.K = 13; m.box(XL, 0, ZW, 5.75, POD, 5.05, STEP, 0, 0);                                   // landing in front of the doors
    [[-5.72, -3.92], [-2.52, -1.12]].forEach(function (q) {
      for (k = 0; k < 4; k++) { y = POD * (1 - (k + 1) / 5); m.K = 13; m.box(q[0], 0, 5.05, q[1], y, 5.05 + .27 * (k + 1), STEP, 0, 0); }
      m.K = 0; for (k = 0; k < 5; k++) { y = POD * (1 - k / 5); s = 5.05 + .27 * k; m.box(q[0], y - .016, s - .012, q[1], y + .002, s + .006, [.42, .35, .29]); }
    });
    // planters of striated grey stone
    PLANTERS.forEach(function (p) { m.K = 10; m.box(p[0], 0, 5.05, p[1], p[2], 6.12, STONE, 2.45, 0); m.K = 0; m.box(p[0] + .07, p[2], 5.1, p[1] - .07, p[2] + .012, 6.05, SOIL); });
    // ramp: rises from the left to the door of the IT Park
    var R0 = .62, R1 = 3.95, Z0 = 5.05, Z1 = 6.12, T = [.30, .28, .26];
    m.K = 10; m.quad([R0, 0, Z1], [R1, 0, Z1], [R1, POD, Z1], [R0, .03, Z1], [0, 0, 1], STONE, 2.45); m.box(R1, 0, Z0, 5.75, POD - .001, Z1, STONE, 2.45, 0);
    m.K = 13; m.quad([R0, .03, Z1], [R1, POD, Z1], [R1, POD, Z0], [R0, .03, Z0], norm([-(POD - .03), R1 - R0, 0]), T); m.quad([R1, POD, Z1], [5.75, POD, Z1], [5.75, POD, Z0], [R1, POD, Z0], [0, 1, 0], T);
    m.K = 10; m.quad([R0, .03, Z1], [R1, POD, Z1], [R1, POD + .07, Z1], [R0, .10, Z1], [0, 0, 1], STONE, 2.3); m.quad([R1, POD, Z1 - .08], [R0, .03, Z1 - .08], [R0, .10, Z1 - .08], [R1, POD + .07, Z1 - .08], [0, 0, -1], STONE, 0); m.quad([R0, .10, Z1], [R1, POD + .07, Z1], [R1, POD + .07, Z1 - .08], [R0, .10, Z1 - .08], [0, 1, 0], STONE, 0); m.box(R1, POD, Z1 - .08, 5.75, POD + .07, Z1, STONE, 2.3, 0);      // low edge
    return { m: m, h: POD };
  }
  function greens() {                                      // the plants in front; they sink away when the ground floor is opened, so nothing hides the rooms
    var m = new Mesh();
    palm(m, -6.35, 5.62, 1.0, .98, 2); cloudTree(m, -3.2, 5.62, .46, 3); cloudTree(m, -.75, 5.68, .46, 6); palm(m, .12, 5.55, 1.08, .92, 7); palm(m, 6.5, 5.62, .96, .95, 11);
    hedge(m, -6.85, 5.3, -5.9, 5.95, .44, 12, 5); hedge(m, 5.95, 5.3, 7.1, 5.95, .44, 12, 8);
    return m;
  }

  // Around it: the paved forecourt, the low annex on the right, neighbours, lamp posts, cars
  function* site() {
    var m = new Mesh(), k;
    m.K = 11; m.box(XR, 0, -2.0, 7.35, 2.28, 4.30, PLASTER, .18, 0); m.box(XR, 2.28, -2.05, 7.41, 2.40, 4.36, PLASTER, 1.1, 0); m.K = 0; m.box(6.28, .10, 4.30, 6.96, 1.60, 4.33, DARKWOOD, 0, 0); m.box(6.24, 1.60, 4.30, 7.0, 1.64, 4.34, STEEL);
    m.K = 7; m.box(-12.5, 0, 10.4, 12.0, .10, 10.65, PAVE); yield;
    // left: a low white building; right: shops and blocks of flats further back
    m.K = 11; m.box(-16.5, 0, -6.0, -8.7, 2.55, 1.2, WHITE, 1.22, 0); m.box(-16.6, 2.55, -6.1, -8.6, 2.72, 1.3, WHITE, 1.1, 0); m.K = 2; for (k = 0; k < 3; k++) m.quad([-15.6 + k * 2.4, 1.0, 1.206], [-14.1 + k * 2.4, 1.0, 1.206], [-14.1 + k * 2.4, 1.9, 1.206], [-15.6 + k * 2.4, 1.9, 1.206], [0, 0, 1], [.28, .20, .14], .4); yield;
    var TAN = [.44, .33, .23];
    [[11.0, -7.0, 6.0, 5.0, 5.4], [18.4, -9.5, 6.4, 5.0, 6.8], [12.4, -15, 7.0, 5.0, 7.6]].forEach(function (b, n) {
      m.K = 11; m.box(b[0], 0, b[1] - b[3], b[0] + b[2], b[4], b[1], n === 1 ? [.50, .42, .33] : TAN, 1.22, 0); m.box(b[0] - .08, b[4], b[1] - b[3] - .08, b[0] + b[2] + .08, b[4] + .18, b[1] + .08, TAN, 1.1, 0);
      m.K = 2; for (var r = 0; r < Math.floor(b[4] / 1.6); r++) for (k = 0; k < Math.floor(b[2] / 1.3); k++) { var x = b[0] + .35 + k * 1.3, y0 = .65 + r * 1.6; m.quad([x, y0, b[1] + .008], [x + .7, y0, b[1] + .008], [x + .7, y0 + .75, b[1] + .008], [x, y0 + .75, b[1] + .008], [0, 0, 1], [.30, .21, .14], (r * 7 + k * 3 + n) % 4 ? .42 : .08); }
    }); yield;
    tree(m, -11.8, 4.4, 3.4, 1.15, 5); yield; tree(m, 10.2, 1.4, 3.1, 1.05, 8); yield; tree(m, -19.0, 5.0, 4.0, 1.4, 12); yield;
    [[-10.0, 9.8, 1], [10.4, 9.6, -1]].forEach(function (q) { m.K = 0; m.cyl(q[0], q[1], 0, 6.2, .055, .035, 7, [.10, .11, .12], 0, 0); m.box(q[0] - (q[2] > 0 ? 0 : .7), 6.16, q[1] - .03, q[0] + (q[2] > 0 ? .7 : 0), 6.21, q[1] + .03, [.10, .11, .12]); m.box(q[0] + q[2] * .35 - .2, 6.12, q[1] - .06, q[0] + q[2] * .35 + .2, 6.16, q[1] + .06, [1, .90, .76], 4.0); });
    car(m, -8.6, 7.6, 2.72, [.45, .47, .50]); yield; car(m, 8.8, 7.9, 2.35, [.012, .013, .017]); yield; car(m, -14.6, 12.6, 1.57, [.42, .45, .49]); yield; car(m, 15.0, 13.4, -1.57, [.30, .045, .035]); yield;
    person(m, 4.45, 5.55, POD, .9); person(m, -1.8, 7.1, 0, .9); person(m, 2.2, 7.7, 0, .9); person(m, 2.7, 7.5, 0, .86); person(m, -4.9, 6.9, 0, .9); person(m, 6.6, 8.2, 0, .88);
    // towers of the city, then the dark line of trees and roofs far away
    [[30, -46, 5, 13], [37, -44, 4, 15.5], [43, -43, 5, 11], [-30, -52, 6, 8], [-40, -46, 5, 9.5], [52, -30, 5, 12]].forEach(function (t, n) {
      m.K = 0; m.box(t[0] - t[2] / 2, 0, t[1] - 3, t[0] + t[2] / 2, t[3], t[1], [.055, .058, .074]);
      m.K = 2; m.quad([t[0] - t[2] / 2 + .3, 1.2, t[1] + .02], [t[0] + t[2] / 2 - .3, 1.2, t[1] + .02], [t[0] + t[2] / 2 - .3, t[3] - .6, t[1] + .02], [t[0] - t[2] / 2 + .3, t[3] - .6, t[1] + .02], [0, 0, 1], [.20, .15, .11], .16 + .05 * (n % 3));
    });
    m.K = 0;
    var R = rnd(77), n = 150, h0 = 2.6;
    for (k = 0; k < n; k++) {
      var a = k / n * 6.2832, b = (k + 1) / n * 6.2832, r = 74, h1 = 3.2 + 2.6 * R() * R() + (R() > .9 ? 1.8 : 0);
      m.quad([Math.sin(b) * r, 0, Math.cos(b) * r], [Math.sin(a) * r, 0, Math.cos(a) * r], [Math.sin(a) * r, k % 3 ? h1 : h0, Math.cos(a) * r], [Math.sin(b) * r, h1, Math.cos(b) * r], [-Math.sin(a), 0, -Math.cos(a)], [.02, .022, .03]);
      h0 = h1;
    }
    return m;
  }

  /* ---------- lettering: the big letters on the roof ---------- */
  var GLYPH = {                                            // capitals on a grid 100 high
    S: 'M68 6L61 25C54 21 46 19 39 19C31 19 27 22 27 27C27 33 32 35 43 40C62 48 71 56 71 71C71 90 56 101.5 34 101.5C20 101.5 9 99 1 94V72C11 78 22 82 32 82C41 82 46 79 46 73C46 67 41 64 30 59C11 51 3 43 3 29C3 10 17 -1.5 39 -1.5C50 -1.5 60 1 68 6Z',
    A: 'M32 0H61L93 100H67L61 79H31L25 100H0ZM46 24L37 59H55Z',
    Y: 'M0 0H27L45 37L63 0H89L57 62V100H33V62Z',
    L: 'M0 0H24V80H60V100H0Z',
    N: 'M0 0H29L60 62V0H83V100H54L23 38V100H0Z',
    I: 'M0 0H24V100H0Z'
  };
  function outline(d) {                                    // loops of points: outer edge clockwise, holes the other way
    var loops = [], cur, p = [0, 0];
    d.replace(/([MLHVCZ])([^MLHVCZ]*)/g, function (_, c, a) {
      var v = (a.match(/-?[\d.]+/g) || []).map(Number), i, s, q;
      if (c === 'M') { p = v; cur = [p]; } else if (c === 'H') cur.push(p = [v[0], p[1]]); else if (c === 'V') cur.push(p = [p[0], v[0]]);
      else if (c === 'L') for (i = 0; i < v.length; i += 2) cur.push(p = [v[i], v[i + 1]]);
      else if (c === 'C') for (i = 0; i < v.length; i += 6) {
        q = p; for (s = 1; s <= 8; s++) { var k = s / 8, u = 1 - k; cur.push([0, 1].map(function (h) { return u * u * u * q[h] + 3 * u * u * k * v[i + h] + 3 * u * k * k * v[i + 2 + h] + k * k * k * v[i + 4 + h]; })); }
        p = [v[i + 4], v[i + 5]];
      } else loops.push(cur);
    });
    return loops;
  }
  // Letters of a line one after the other, 100 high: [{ x, loops }], and the width of the line
  function setLine(text, gap) {
    var x = 0, last = '', out = [];
    text.split('').forEach(function (c) {
      if (c === ' ') { x += 42; last = ''; return; }
      var l = outline(GLYPH[c]), w = Math.max.apply(0, l[0].map(function (p) { return p[0]; }));
      if (/AY|YA|LA|AV|VA|AT|LV|LY|KA|OA/.test(last + c)) x -= /LA|KA|OA/.test(last + c) ? 5 : 16;
      out.push({ x: x, loops: l }); x += w + (gap || 11); last = c;
    });
    return { list: out, w: x - (gap || 11) };
  }
  // Solid letters: every outline is cut into flat strips, which are easy to fill
  function letters(m, text, x0, y0, z, h, deep, col, kx, gap) {      // kx: width of one unit of the grid, for wide letters
    var s = h / 100; m.K = 0;
    var line = setLine(text, gap || 12); kx = kx || s;
    line.list.forEach(function (G) {
      var X = function (x) { return x0 + (G.x + x) * kx; }, Y = function (y) { return y0 + (100 - y) * s; }, E = [], ys = [];
      G.loops.forEach(function (l) { l.forEach(function (p, i) {
        var q = l[(i + 1) % l.length], dx = q[0] - p[0], dy = p[1] - q[1], g = Math.hypot(dx, dy); if (g < .001) return;
        m.quad([X(p[0]), Y(p[1]), z + deep], [X(q[0]), Y(q[1]), z + deep], [X(q[0]), Y(q[1]), z], [X(p[0]), Y(p[1]), z], [-dy / g, dx / g, 0], [col[0] * .55, col[1] * .55, col[2] * .55], .03, 0);
        E.push(p[1] < q[1] ? [p, q] : [q, p]); ys.push(p[1]);
      }); });
      ys.sort(function (a, b) { return a - b; });
      for (var i = 0; i + 1 < ys.length; i++) {
        var a = ys[i], b = ys[i + 1], mid = (a + b) / 2; if (b - a < .02) continue;
        var at = function (e, y) { return e[0][0] + (e[1][0] - e[0][0]) * (y - e[0][1]) / (e[1][1] - e[0][1]); };
        var cut = E.filter(function (e) { return e[0][1] < mid && e[1][1] > mid; }).sort(function (e, f) { return at(e, mid) - at(f, mid); });
        for (var k = 0; k + 1 < cut.length; k += 2) {
          var A = cut[k], B = cut[k + 1];
          m.quad([X(at(A, b)), Y(b), z + deep], [X(at(B, b)), Y(b), z + deep], [X(at(B, a)), Y(a), z + deep], [X(at(A, a)), Y(a), z + deep], [0, 0, 1], col, .10, 0);
          m.quad([X(at(B, b)), Y(b), z], [X(at(A, b)), Y(b), z], [X(at(A, a)), Y(a), z], [X(at(B, a)), Y(a), z], [0, 0, -1], col, .03, 0);
        }
      }
    });
    return x0 + line.w * kx;                                // where the line ends
  }
  /* ---------- shaders ---------- */
  var HEAD = '#version 300 es\nprecision highp float;\n';
  var NOISE = 'float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}' +
    'float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}';
  // The evening sky. It is painted once: across = compass direction, up = root of the height, so the horizon gets the most room.
  var SUND = [-.4496, .7194, .5295];                       // where the sun stands by day: high, in front of the building on the left
  var DAY = 'uniform float day;const vec3 SUND=vec3(' + SUND + ');';
  var F_SKY = HEAD + 'in vec2 U;out vec4 o;const vec3 SUN=vec3(.0099,.0349,-.9993);' + DAY + NOISE +
    'float fbm(vec2 p,int n){float a=.5,s=0.;for(int i=0;i<n;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.53;}return s;}' +
    'vec3 grad(vec3 d,float w){float y=max(d.y,0.);' +
    'vec3 zen=vec3(.022,.060,.112),mid=mix(vec3(.056,.100,.165),vec3(.125,.210,.275),w),hor=mix(vec3(.185,.155,.175),vec3(1.05,.53,.25),w*w);' +
    'vec3 c=mix(hor,mid,smoothstep(0.,.24,y));c=mix(c,zen,smoothstep(.14,.80,y));' +
    'float s=max(dot(d,SUN),0.);return c+vec3(1.,.50,.20)*(pow(s,26.)*.42+pow(s,260.)*1.3+pow(s,2600.)*2.2);}' +
    'float dens(vec2 q,int n){return fbm(q,n)+.24*(vn(q*.42+7.)-.5);}' +
    'void main(){float a=(U.x-.5)*6.28318,y=U.y*U.y;vec3 d=vec3(sin(a)*sqrt(max(1.-y*y,0.)),y,-cos(a)*sqrt(max(1.-y*y,0.)));' +
    'float w=dot(normalize(d.xz+vec2(1e-4)),normalize(SUN.xz))*.5+.5;vec3 c=grad(d,w);' +
    'vec2 q=d.xz/(y+.16)*vec2(3.3,3.9)+vec2(2.3,4.7);float n,cov;' +
    // by day: deep blue above, pale at the horizon, long thin clouds and a few soft ones
    'if(day>.5){c=mix(vec3(.50,.66,.86),vec3(.165,.345,.72),smoothstep(0.,.32,y));c=mix(c,vec3(.060,.165,.47),smoothstep(.20,.95,y));' +
    'float s=max(dot(d,SUND),0.);c+=vec3(1.,.93,.80)*(pow(s,7.)*.09+pow(s,90.)*.30+pow(s,1800.)*5.);' +
    'vec2 g=d.xz/(y+.20);float w1=fbm(g*vec2(1.5,3.6)+vec2(11.,3.),7),w2=fbm(g*vec2(.55,.8)+vec2(4.,9.),4),veil=smoothstep(.42,.86,w1)*smoothstep(.30,.62,w2)*smoothstep(.02,.20,y);' +
    'n=dens(q*.95+vec2(5.3,1.7),8);cov=smoothstep(.56,.78,n)*smoothstep(.02,.16,y);float th=0.;for(int i=1;i<=5;i++)th+=max(dens(q*.95+vec2(5.3,1.7)+vec2(-.05,.06)*float(i),5)-.55,0.);' +
    'c=mix(c,vec3(.94,.96,1.),veil*.62);c=mix(c,mix(vec3(.52,.59,.72),vec3(1.06,1.04,1.02),exp(-th*3.4)),cov*.88);}else{' +
    'n=dens(q*1.25,8);cov=smoothstep(.455,.69,n)*smoothstep(.012,.13,y);' +
    // the low sun lights the clouds from the side: look how much cloud lies between this spot and the sun
    'float th=0.;for(int i=1;i<=6;i++)th+=max(dens(q*1.25+vec2(-.02,-.075*float(i)),5)-.49,0.);float lit=exp(-th*4.6),core=smoothstep(.50,.80,n);' +
    'vec3 dk=mix(vec3(.036,.047,.076),vec3(.082,.090,.120),w),br=mix(vec3(.30,.205,.205),vec3(1.02,.56,.31),w);' +
    'float top=smoothstep(.2,.8,y);vec3 cl=mix(dk,br,lit*lit*mix(1.,.40,top))*mix(1.12,.74,core);' +
    'float thin=cov*(1.-cov)*4.;cl+=br*thin*.20*(.35+w)*(1.-top*.5);' +
    'c=mix(c,cl,cov*.90);' +
    'float ci=smoothstep(.50,.86,fbm(d.xz/(y+.22)*vec2(1.1,5.2)+11.,5))*smoothstep(.05,.30,y)*(1.-cov);c+=mix(vec3(.05,.05,.06),vec3(.20,.13,.10),w)*ci*.55;}' +   // thin high veil
    'o=vec4(c,cov);}';
  // Reading the painted sky: l = blur (0 sharp, 6 very soft)
  var SKY = 'uniform sampler2D sky;const vec3 SUN=vec3(.0099,.0349,-.9993);' + DAY + NOISE +
    'vec3 env(vec3 d,float l){vec3 c=textureLod(sky,vec2(atan(d.x,-d.z)*.1591549+.5,sqrt(clamp(d.y,.00002,1.))),l).rgb;return SKYDEC;}';
  // By day: how much sun reaches a point (1 all, 0 shadow), read from a picture of the scene as the sun sees it
  var SHADE = 'uniform highp sampler2DShadow shd;uniform mat4 SM;float shade(vec3 P,vec3 n){vec3 q=(SM*vec4(P+n*.05,1.)).xyz*.5+.5;if(any(greaterThan(abs(q-.5),vec3(.498))))return 1.;' +
    'vec2 t=1.1/vec2(textureSize(shd,0));float s=0.;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++)s+=textureLod(shd,vec3(q.xy+vec2(i,j)*t,q.z),0.);return s/9.;}';
  var OUTLINE = 'float edge(float y,float H){return smoothstep(.042,.012,min(abs(y),abs(H-y)));}';
  var V_SOLID = HEAD + 'layout(location=0) in vec3 p;layout(location=1) in vec3 n;layout(location=2) in vec3 c;layout(location=3) in vec3 m;' +
    'uniform mat4 VP;uniform vec3 T;uniform float mir;out vec3 P,L,N,C,M;invariant gl_Position;' +
    'void main(){L=p;P=p+T;N=n;C=c;M=m;gl_Position=VP*vec4(P.x,P.y*mir,P.z,1.0);}';
  var V_DEPTH = HEAD + 'layout(location=0) in vec3 p;uniform mat4 VP;uniform vec3 T;uniform float mir;invariant gl_Position;void main(){vec3 P=p+T;gl_Position=VP*vec4(P.x,P.y*mir,P.z,1.0);}', F_DEPTH = HEAD + 'void main(){}';
  // M: x glow, y light from inside the room, z kind: 0..1 metal, 2 lit window, 6 painted line, 7 paving, 8 car paint, 9 car window,
  // 10 grey stone in thin layers (planters, ramp), 11 plaster and concrete, 12 roller blind with light behind it, 13 polished marble, 14 lattice window.
  // For 10 and 11, x says how lamps light the wall: after the point how strong, before it which ones
  // (0 the small spotlights under the slab, 1 only a soft glow, 2 lamps on the ground).
  var F_SOLID = HEAD + 'in vec3 P,L,N,C,M;uniform float lit,hot,H,mir;uniform vec3 acc,eye;uniform vec4 spot;out vec4 o;' + SKY + SHADE + OUTLINE +
    'void main(){if(P.y<-.004)discard;vec3 n=normalize(N),v=normalize(eye-P);float k=M.z,metal=k<1.5?k:0.,ins=clamp(M.y,0.,1.),stone=step(9.5,k)*step(k,11.5),gl=M.x*(1.-stone),al=abs(n.x)>abs(n.z)?P.z:P.x;vec3 col,C0=C;' +
    'float far=length(eye-P),fine=smoothstep(34.,12.,far);vec3 r0=reflect(-v,n);float rl=log2(max(length(dFdx(r0)),length(dFdy(r0)))*900.+.0001);' +
    'if(k>1.5&&k<2.5){' +                                                             // lit rooms behind small windows
    'vec2 q=vec2(abs(n.x)>.5?L.z:L.x,L.y);vec3 vd=-v;float side=abs(n.x)>.5?1.:0.,dn=max(abs(side>.5?vd.x:vd.z),.15);float ql=side>.5?vd.z:vd.x;' +
    'float fy=fract(L.y*.62+.06),bay=q.x+ql/dn*1.1,fz=fy+vd.y/dn*.35;' +                    // a little depth: the back of the room moves behind the window
    'float room=floor(bay*.62+.5),tone=h21(vec2(room,floor(L.y*.6)*3.+2.)),px=fwidth(bay)*2.5+.015,py=fwidth(fz)*1.8+.010;' +
    'float u=fract(bay*.62+.5),base=mix(.30,.92,tone)*mix(.45,1.05,smoothstep(.05,.85,fz));' +
    'base*=.72+.55*exp(-pow((u-.5)*3.4,2.))*smoothstep(.95,.35,abs(fz-.62)*1.6);' +                   // light washing down the back wall
    'float wall=smoothstep(px*.62+.012,.012,min(u,1.-u));base*=1.-.55*wall;' +                         // walls between the rooms
    'float cab=h21(vec2(floor(bay*1.55),7.)),cu=fract(bay*1.55),ch=.20+.20*cab,inside=smoothstep(0.,px*1.5,min(cu,1.-cu)-.06)*step(.30,cab);base*=1.-.62*inside*smoothstep(ch+py,ch-py,fz);' +   // furniture
    'float pic=step(.45,h21(vec2(floor(bay*1.24+.5),5.)))*smoothstep(0.,px,.17-abs(fract(bay*1.24+.5)-.5))*smoothstep(0.,py,.10-abs(fz-.56));base*=1.-.45*pic;' +                               // pictures on the wall
    'float lampRow=smoothstep(py*1.5,0.,abs(fz-.86)-.010)*smoothstep(0.,px,.27-abs(u-.5));base+=1.15*lampRow;base+=.16*smoothstep(.30,.0,abs(fz-.86))*smoothstep(.45,.1,abs(u-.5));' +
    'vec3 r=reflect(-v,n);float f=.06+.94*pow(1.-max(dot(n,v),0.),4.);' +
    'col=C*M.x*base*mix(vec3(1.,.80,.58),vec3(1.,.90,.78),h21(vec2(room,8.)))*mix(.35,1.,min(lit*1.6,1.))*(1.-.80*day)+env(vec3(r.x,abs(r.y),r.z),1.5)*(f*.5+.20*day);}' +
    'else{' +
    'if(stone>.5){float row=floor(L.y/.062+.02),fy=fract(L.y/.062),wy=fwidth(L.y/.062);if(k<10.5)C0*=.93+.10*vn(vec2(al*1.1,L.y*6.))+fine*.16*(vn(vec2(al*7.,L.y*60.))-.5);else{vec2 s=abs(n.y)>.6?P.xz:vec2(al,P.y);C0*=.88+.16*vn(s*.9+3.)+.08*vn(s*3.7)+fine*.05*(vn(s*37.)-.5);}' +
    'if(k<10.5&&abs(n.y)<.5){float b=al/1.1+h21(vec2(row,3.)),wx=fwidth(b);C0*=mix(.80+.40*h21(vec2(floor(b),row)),1.,smoothstep(.3,1.2,wy));' +
    'float j=smoothstep(.10+wy,.02,.5-abs(fy-.5))*smoothstep(.9,.2,wy)*.50,jv=smoothstep(.010+wx,.003,.5-abs(fract(b)-.5))*smoothstep(.10,.02,wx)*.16;C0*=1.-max(j,jv)*(1.-.40*day);}}' +
    'else if(k>12.5&&k<13.5){vec2 s=abs(n.y)>.5?P.xz*vec2(1.05,1.7):vec2(al*1.05,P.y*3.);s.x+=.5*mod(floor(s.y),2.);vec2 e=abs(fract(s)-.5);float w=fwidth(s.x)+fwidth(s.y),id=h21(floor(s));' +
    'float ve=vn(P.xz*vec2(1.4,3.1)+id*17.+2.2*vn(P.xz*2.3+id*9.));C0*=(.80+.34*id)*(.86+.26*vn(P.xz*5.+id*5.))*(1.+.55*smoothstep(.035,.0,abs(ve-.5))*fine)*mix(1.,.62,smoothstep(.485-w*.5,.494,max(e.x,e.y))*smoothstep(.6,.1,w)*step(.5,n.y));}' +
    // materials: panels are never quite flat, metal is brushed, stone and render have grain, paving has joints
    'else if(k>.2&&k<1.5){vec2 cell=floor(vec2(P.x+P.z,P.y)*.57);n=normalize(n+(vec3(h21(cell),h21(cell+3.),h21(cell+7.))-.5)*.022+(vec3(vn(vec2(P.x+P.z,P.y)*1.3),vn(vec2(P.z-P.x,P.y)*1.1+5.),0.)-.5)*vec3(.011,.011,0.));' +
    'vec2 s=abs(n.y)>.6?P.xz:vec2(P.x+P.z,P.y);C0*=1.+fine*.16*(vn(s*vec2(5.,95.))-.5)+.10*(vn(s*1.7)-.5);}' +
    'else if(k<.2&&ins<.4){vec2 s=abs(n.y)>.6?P.xz:vec2(P.x+P.z,P.y);C0*=.90+.20*vn(s*6.)+fine*.22*(vn(s*42.)-.5);}' +
    'else if(k<.2&&M.y>.7){if(n.y>.9){vec2 g=P.xz*1.35,e=abs(fract(g)-.5);float w=fwidth(g.x)+fwidth(g.y);C0*=(.90+.16*h21(floor(g)))*mix(1.,.72,smoothstep(.485-w*.6,.495,max(e.x,e.y))*smoothstep(.5,.1,w));}' +
    'else{vec2 s=vec2(P.x+P.z,P.y);float wood=step(C.b*1.7,C.r);C0*=mix(.93+.14*vn(s*2.4),.80+.36*vn(vec2(s.x*26.,s.y*1.6)),wood*.8);' +
    'float sc=abs(fract(P.x*.72)-.5);C0*=.86+.42*step(.6,abs(n.z))*exp(-sc*sc*22.)*smoothstep(.1,.95,L.y/H);}}' +
    'else if(k>5.5&&k<6.5){float wear=vn(P.xz*3.1)*.55+vn(P.xz*17.)*.45;C0=mix(C0*.74,vec3(.02,.021,.024),smoothstep(.50,.74,wear)*.75);}' +
    'else if(k>6.5&&k<7.5){vec2 g=P.xz*vec2(1.25,1.9);g.x+=.5*mod(floor(g.y),2.);vec2 e=abs(fract(g)-.5);float w=fwidth(g.x)+fwidth(g.y);C0*=(.74+.46*h21(floor(g)))*mix(1.,.55,smoothstep(.482-w*.5,.492,max(e.x,e.y)))*(.86+.28*vn(P.xz*8.));}' +
    'float back=dot(n.xz,normalize(SUN.xz));' +
    'vec3 side=mix(vec3(.060,.080,.120),vec3(.34,.20,.12),smoothstep(-.25,1.,back)),up=vec3(.070,.098,.160),dn=vec3(.022,.020,.022);' +
    'vec3 light=(n.y>0.?mix(side,up,n.y):mix(side,dn,-n.y))*(1.-ins*.8);' +
    'float hgt=clamp(L.y/H,0.,1.);' +
    'float ao=mix(1.,mix(.55,1.,smoothstep(0.,1.1,min(min(L.x+6.2,5.8-L.x),L.z+5.0))),step(.99,n.y)*step(.9,ins));' +
    'light+=max(M.y,0.)*vec3(1.,.58,.26)*lit*ao*.66*(.42+.62*max(n.y,0.)+.30*abs(n.z)+.12*abs(n.x)+.35*max(-n.y,0.))*mix(.8,1.25,hgt);' +
    'if(day>.5){if(k>13.5){vec2 q=vec2(al,P.y)*5.6;float w=fwidth(q.x)+fwidth(q.y),a=min(min(abs(fract(q.x+q.y)-.5),abs(fract(q.x-q.y)-.5)),min(abs(fract(q.x)-.5),abs(fract(q.y)-.5)));C0=mix(vec3(.55,.51,.46),vec3(.055,.065,.085),mix(smoothstep(.10-w*.5,.13+w*.5,a),.55,smoothstep(.3,1.1,w)));}' +
    'float sun=max(dot(n,SUND),0.);if(sun>0.)sun*=shade(P,n);if(k>6.5&&k<7.5)C0*=vec3(2.05,2.25,2.42);' +          // the paving is pale in the sun
    'light=mix(vec3(.38,.345,.30),vec3(.46,.55,.70),.5+.5*n.y)*mix(1.,.34,ins)+vec3(1.80,1.62,1.34)*sun*(1.-ins*.8)+max(M.y,0.)*vec3(1.,.80,.58)*lit*ao*.20;}else{' +
    // the lamps on the ground, the small lamps in the canopy, and the light that falls out of the rooms
    'if(stone>.5&&n.y<.6){float cd=floor(M.x+.001),pw=fract(M.x);if(cd<.5){float u=(fract(al/1.45+.103)-.5)*1.45,h=max(2.86-P.y,0.),wd=.10+.30*h;' +
    'light+=vec3(1.,.66,.36)*pw*lit*step(P.y,2.93)*(2.5*exp(-u*u/(wd*wd))*exp(-h*.62)+.36*exp(-h*.22));}else if(cd<1.5)light+=vec3(1.,.62,.34)*pw*.42*exp(-max(P.y-3.,0.)*.12);else{float h=max(P.y,0.);light+=vec3(1.,.60,.32)*pw*lit*.75*exp(-h*1.4);}}' +
    'float can=(1.-ins)*smoothstep(-7.2,-6.2,P.x)*smoothstep(7.0,5.9,P.x)*smoothstep(4.30,4.42,P.z)*smoothstep(7.4,5.0,P.z)*smoothstep(3.05,2.85,P.y);' +
    'light+=vec3(1.,.66,.36)*can*(.05+.44*max(n.y,0.)+.10*max(n.z,0.)+.10*abs(n.x));' +
    // light that falls out of the open masjid and in front of the IT Park door
    'float d=length((P-vec3(-4.6,1.1,4.7))*vec3(.8,1.,.8)),d2=length((P-vec3(4.47,1.3,4.9))*vec3(.8,1.,.8));light+=(1.-ins)*vec3(1.,.58,.28)*(.95*exp(-d*1.25)+.50*exp(-d2*1.25))*(.35+.65*max(abs(n.z)*.6,n.y));}' +
    'vec3 r=reflect(-v,n);float coat=step(7.5,k)*step(k,9.5),marble=step(12.5,k)*step(k,13.5),blur=coat>.5?max(k>8.5?.8:1.3,rl):mix(mix(4.8,2.4,marble),3.1,metal);' +
    'vec3 en=mix(mix(vec3(.010,.010,.014),vec3(.26,.23,.20),day),env(vec3(r.x,abs(r.y)+.02,r.z),blur),smoothstep(-.22,.20,r.y));' +
    'float nv=max(dot(n,v),0.),f=pow(1.-nv,5.);vec3 F=mix(vec3(.035),C0*1.5+.02,metal);F+=(1.-F)*f*mix(.25,.6,metal);if(coat>.5)F=vec3(.045+.80*pow(1.-nv,4.));if(marble>.5)F=vec3(.05+.62*f)*max(n.y,.15);if(stone>.5)F*=.35;' +
    'float pn=.90+.20*h21(floor(vec2(P.x+P.z,P.y)*.57));' +
    'if(M.y>.7&&n.y>.9&&k<.2){vec2 q=fract(P.xz*vec2(.55,.7))-.5;light+=vec3(1.,.72,.42)*lit*exp(-dot(q,q)*9.)*.22*(.4+.6*f);}' +
    'col=C0*light*(1.-metal*.45)+en*F*(1.-ins)*mix(1.,pn,metal);' +
    'if(k>13.5){vec2 q=vec2(al,P.y)*5.6;float w=fwidth(q.x)+fwidth(q.y),a=min(abs(fract(q.x+q.y)-.5),abs(fract(q.x-q.y)-.5)),b=min(abs(fract(q.x)-.5),abs(fract(q.y)-.5));gl*=mix(1.15*smoothstep(.10-w*.5,.13+w*.5,min(a,b)),.55,smoothstep(.3,1.1,w))*mix(1.25,.75,smoothstep(.5,3.,P.y));}' +
    'if(k>11.5&&k<12.5)gl*=(.80+.20*vn(vec2(al*1.7,P.y*2.)))*mix(.72,1.16,smoothstep(0.,1.,L.y/H));' +
    'col+=C*gl*(M.y<-.5?smoothstep(.22,1.,lit):mix(.30,1.,clamp(lit*1.3,0.,1.)))*(mir<0.&&M.y<-.5?.12:1.)*mix(1.,k>13.5?.0:ins>.3?.36:.10,day);' +
    'float rim=pow(1.-abs(dot(n,v)),2.5);' +
    'col+=acc*hot*(1.-ins)*step(gl,.9)*(1.5*edge(L.y,H)*step(abs(n.y),.5)+.02+.12*rim);}' +
    'if(spot.w>.001&&M.y>.4){float sd=length(P.xz-spot.xy);col+=acc*spot.w*(.55*smoothstep(spot.z,spot.z*.55,sd)*(.35+.65*max(n.y,0.))+2.6*smoothstep(.055,.02,abs(sd-spot.z))*step(.9,n.y));}' +            // the room chosen in the overview
    'if(day>.5&&mir>0.)col=mix(col,vec3(.50,.62,.78),.86*smoothstep(26.,75.,far));' +                    // haze over what is far away
    'if(mir<0.)col*=exp(-P.y*.30);' +
    'col/=1.+max(max(col.r,max(col.g,col.b))-1.1,0.)*.5;' +                                  // very bright lamps would leave jagged edges
    'o=vec4(col,1.);}';
  // Coated curtain-wall glass: mirrors the evening sky and the city line, rooms shine through
  var F_GLASS = HEAD + 'in vec3 P,L,N,C,M;uniform float lit,hot,mir,H;uniform vec3 acc,eye;out vec4 o;' + SKY + OUTLINE +
    'void main(){if(P.y<-.004)discard;vec3 n=normalize(N),v=normalize(eye-P);if(dot(n,v)<0.)n=-n;' +
    'float cur=C.z;if(cur>.5){float a=h21(vec2(C.y,2.)),b=h21(vec2(C.y+7.,5.));n=normalize(n+vec3(a-.5,(b-.5)*.8,0.)*.020);}' +
    'vec3 r=reflect(-v,n);float f=pow(1.-max(dot(n,v),0.),5.);' +
    'float R=C.x+(1.-C.x)*f*.8;R=mix(R,min(R*1.25+.16,1.),day*cur);R=mix(R,R*.42,hot*cur);' +
    'vec3 e=env(vec3(r.x,abs(r.y)+.002,r.z),cur>.5?.7:2.);' +
    // the city line opposite, far away and dim, with a few lamps
    'float az=atan(r.x,r.z),b1=az*15.,b2=az*34.,w=.03+fwidth(b1)*2.;' +
    'float u1=smoothstep(1.-w,1.,fract(b1)),u2=smoothstep(1.-w*2.,1.,fract(b2)),i1=floor(b1),i2=floor(b2);' +
    'float top=.016+max(.045*mix(pow(h21(vec2(i1,3.)),3.),pow(h21(vec2(i1+1.,3.)),3.),u1),.020*mix(h21(vec2(i2,8.)),h21(vec2(i2+1.,8.)),u2));' +
    'vec3 city=mix(mix(vec3(.024,.030,.048),e*.30,.55),vec3(.36,.38,.40)*(.75+.5*h21(vec2(i1,5.))),day);vec2 lc=vec2(az*150.,r.y*300.);city+=(1.-day)*vec3(1.,.62,.30)*.20*step(.965,h21(floor(lc)))*smoothstep(.5,.1,length(fract(lc)-.5))*step(0.,r.y);' +
    'float gr=smoothstep(.0,-.10,r.y);city=mix(city,mix(vec3(.026,.021,.020),vec3(.34,.31,.28),day),gr);' +
    'e=mix(city,e,smoothstep(top-.005,top+.005,r.y));' +
    'e+=(1.-day)*cur*vec3(.95,.72,.55)*.060*smoothstep(.56,.92,vn(vec2(r.x*2.2+3.,r.y*30.)))*smoothstep(.02,.10,r.y);' +       // long soft streaks of light
    'vec3 col=e*mix(vec3(1.),vec3(.80,1.,1.18),cur)*R;' +
    'col+=acc*hot*cur*(1.3*edge(L.y,H)+.03);' +
    'float tn=cur*mix(.16,.42,day)*(1.-.5*hot);col+=mix(vec3(.018,.050,.105),vec3(.050,.165,.345),day)*tn*(1.-R);R+=tn*(1.-R);' +
    'if(mir<0.)col*=exp(-P.y*.30);' +
    'col/=1.+max(max(col.r,max(col.g,col.b))-1.1,0.)*.5;o=vec4(col,R);}';
  var V_TEX = HEAD + 'layout(location=0) in vec3 p;layout(location=1) in vec2 t;uniform mat4 VP;uniform vec3 T;uniform float mir;out vec2 U;out vec3 P;' +
    'void main(){U=t;P=p+T;gl_Position=VP*vec4(P.x,P.y*mir,P.z,1.);}';
  var F_TEX = HEAD + 'in vec2 U;in vec3 P;uniform sampler2D tex;uniform float gain,mir,fade;out vec4 o;' +
    'void main(){vec4 c=texture(tex,U);vec3 l=pow(c.rgb/max(c.a,.001),vec3(2.2))*gain;if(mir<0.)l*=exp(-P.y*.30);o=vec4(l*c.a,c.a)*fade;}';
  var V_FULL = HEAD + 'out vec2 U;void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));U=p;gl_Position=vec4(p*2.-1.,DEPTH,1.);}';
  var F_BG = HEAD + 'in vec2 U;uniform vec3 cx,cy,cz;uniform vec4 lens;out vec4 o;' + SKY +
    'void main(){vec2 q=(U*2.-1.-lens.zw)/lens.xy;vec3 d=normalize(cx*q.x+cy*q.y+cz);d.y=max(d.y,0.);' +
    'vec3 c=env(d,0.);float y=d.y;vec2 g=d.xz/(y+.16)*vec2(3.3,3.9);float hf=vn(g*19.)*.5+vn(g*43.)*.3+vn(g*91.)*.2-.5;c*=1.+hf*.05*smoothstep(.03,.2,y);' +
    'o=vec4(c*mix(.80,1.,day),1.);}';
  // The plaza: paving stones close to the building, asphalt further out, and the scene mirrored in it, sharper in the damp spots
  var F_GROUND = HEAD + 'in vec3 P,L,N,C,M;uniform vec3 eye;uniform vec2 res;uniform float refl;uniform sampler2D mirror;out vec4 o;' + SKY + SHADE +
    'float box(vec2 q,vec2 c,vec2 h){vec2 b=max(abs(q-c)-h,0.);return length(b);}' +
    'void main(){vec2 q=P.xz;vec3 v=normalize(eye-P);float d=length(q),px=length(fwidth(q));' +
    'float sh=1.-.85*exp(-box(q,vec2(-.2,.3),vec2(6.3,5.4))*.85);' +
    'float g1=mix(.5,vn(q*46.),smoothstep(.030,.006,px)),g2=mix(.5,vn(q*17.),smoothstep(.08,.02,px)),g3=vn(q*2.3),g4=vn(q*.42+9.);' +
    'float away=smoothstep(9.,26.,d),wet=smoothstep(.44,.70,vn(q*.36+3.)*.55+vn(q*1.05+1.)*.30+g3*.15)*(1.-away);' +
    'vec3 col=vec3(.0118,.0126,.0158)*(.40+.55*g1+.40*g2+.35*g3+.30*g4)*mix(1.,.62,wet)*sh;' +
    'float pl=smoothstep(-12.5,-12.4,q.x)*smoothstep(12.0,11.9,q.x)*smoothstep(-2.,-1.9,q.y)*smoothstep(10.45,10.40,q.y);vec2 b=vec2(q.x*1.45,q.y*2.6);b.x+=.5*mod(floor(b.y),2.);vec2 be=abs(fract(b)-.5);float bw=fwidth(b.x)+fwidth(b.y),bid=h21(floor(b));' +
    'vec3 brick=vec3(.046,.043,.043)*mix(vec3(.80,.80,.82),vec3(1.18,1.10,1.04),bid)*(.74+.34*g1+.24*g3)*mix(1.,.45,smoothstep(.478-bw*.45,.492,max(be.x,be.y))*smoothstep(1.3,.25,bw))*mix(1.,.70,wet)*sh;col=mix(col,brick,pl);' +
    'float stp=mix(1.,(.55+.55*bid)*mix(1.,.5,smoothstep(.478-bw*.45,.492,max(be.x,be.y))*smoothstep(1.3,.25,bw)),pl);' +
    'float sp=exp(-pow(abs(q.x)/6.8,4.))*exp(-max(q.y-6.0,0.)*.42)*step(4.6,q.y);col+=vec3(1.,.60,.32)*.085*sp*stp*(.6+.4*g1);' +
    'col+=vec3(1.,.60,.30)*stp*.06*(exp(-dot(q-vec2(-9.6,9.8),q-vec2(-9.6,9.8))*.12)+exp(-dot(q-vec2(10.0,9.6),q-vec2(10.0,9.6))*.12));' +
    'if(day>.5){wet=0.;vec3 sl=vec3(.46,.55,.70)*mix(.52,1.,smoothstep(.15,1.,sh))+vec3(1.80,1.62,1.34)*SUND.y*shade(P,vec3(0.,1.,0.));' +
    'float jt=smoothstep(.478-bw*.45,.492,max(be.x,be.y))*smoothstep(1.3,.25,bw);' +
    'col=mix(vec3(.150,.150,.158)*(.72+.20*g1+.18*g2+.16*g3+.22*g4),vec3(.345,.330,.312)*mix(vec3(.86,.86,.88),vec3(1.09,1.06,1.03),bid)*(.80+.24*g1+.16*g3)*mix(1.,.62,jt),pl)*sl;}' +
    'vec3 r=vec3(-v.x,v.y,-v.z);float fr=pow(1.-max(v.y,0.),4.),F=(1.-.72*day)*(mix(.045,.110,wet)+mix(.15,.38,wet)*fr)*mix(1.,.45,away);' +
    'vec2 nn=(vec2(vn(q*21.),vn(q*21.+37.))-.5)*mix(.020,.0035,wet);float bl=mix(3.3,1.0,wet);vec2 uv=gl_FragCoord.xy/res+nn;' +
    'vec4 R=vec4(0.);if(refl>.5){float s=mix(.030,.007,wet);R=(textureLod(mirror,uv,bl)*2.+textureLod(mirror,uv+vec2(0.,s),bl)+textureLod(mirror,uv-vec2(0.,s),bl))*.25;}' +
    'vec3 sk=env(r,3.2);col+=(R.rgb+(1.-R.a)*sk*mix(.35,.8,refl))*F*mix(sh,1.,.7);' +
    'float fog=smoothstep(26.,80.,d);vec3 h=env(normalize(vec3(-v.x,.01,-v.z)),4.)*mix(.30,.85,day);' +
    'o=vec4(mix(col,h,fog*.8),1.);}';
  // Soft contact shadows, worked out from the depth of the picture: x = light that reaches the spot, y = distance
  var DEPTHPOS = 'uniform sampler2D dep;uniform vec4 lens;float lin(float z){z=z*2.-1.;return 300./(300.5-z*299.5);}' +
    'vec3 pos(vec2 u){float z=lin(texture(dep,u).r);return vec3((u*2.-1.-lens.zw)/lens.xy*z,-z);}';
  var F_AO = HEAD + 'in vec2 U;uniform vec2 px;out vec4 o;' + DEPTHPOS +
    'void main(){float d0=texture(dep,U).r;vec3 p=pos(U);if(d0>.99999){o=vec4(1.,p.z,0.,1.);return;}' +
    'vec3 a=pos(U+vec2(px.x,0.))-p,b=p-pos(U-vec2(px.x,0.)),c=pos(U+vec2(0.,px.y))-p,e=p-pos(U-vec2(0.,px.y));' +
    'vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(e.z)?c:e));' +
    'ivec2 g=ivec2(gl_FragCoord.xy)&3;float an=float((g.x*5+g.y*7+(g.x^g.y)*3)&15)/16.*6.2832,oc=0.;const float R=1.15;' +
    'for(int i=0;i<13;i++){float t=(float(i)+.6)/13.;an+=2.39996;vec2 uv=U+vec2(cos(an),sin(an))*R*t*sqrt(t)*lens.xy*.5/-p.z;' +
    'vec3 q=pos(uv)-p;float l=length(q);oc+=max(dot(q,n)/(l+.002)-.10,0.)*smoothstep(R*1.5,R*.25,l);}' +
    'o=vec4(clamp(1.-oc/13.*2.1,0.,1.),p.z,0.,1.);}';
  var F_AOBLUR = HEAD + 'in vec2 U;uniform sampler2D tex;uniform vec2 px;out vec4 o;void main(){vec2 c=texture(tex,U).xy;float s=0.,w=0.;' +
    'for(int y=0;y<4;y++)for(int x=0;x<4;x++){vec2 t=texture(tex,U+(vec2(x,y)-1.5)*px).xy;float k=exp(-abs(t.y-c.y)*(6./(1.-c.y*.12)));s+=t.x*k;w+=k;}o=vec4(s/max(w,.001),c.y,0.,1.);}';
  var F_BRIGHT = HEAD + 'in vec2 U;uniform sampler2D tex;out vec4 o;void main(){vec3 c=min(texture(tex,U).rgb,vec3(6.));float l=max(c.r,max(c.g,c.b));o=vec4(c*smoothstep(.75,1.7,l),1.);}';
  var F_BLUR = HEAD + 'in vec2 U;uniform sampler2D tex;uniform vec2 dir;out vec4 o;void main(){vec3 c=texture(tex,U).rgb*.227;' +
    'c+=(texture(tex,U+dir*1.385).rgb+texture(tex,U-dir*1.385).rgb)*.316;c+=(texture(tex,U+dir*3.231).rgb+texture(tex,U-dir*3.231).rgb)*.0703;o=vec4(c,1.);}';
  // Glow, then a deep blue veil where the title and the buttons are, so their text stays easy to read
  var F_FINAL = HEAD + 'in vec2 U;uniform sampler2D tex,b1,b2,ao;uniform float bloom,veil,shade;uniform vec4 stg;uniform vec2 vw;uniform float day;out vec4 o;' +
    'void main(){vec3 c=texture(tex,U).rgb;c*=mix(1.,texture(ao,U).x,shade*smoothstep(1.3,.35,max(c.r,max(c.g,c.b))));' +
    'c+=bloom*(texture(b1,U).rgb*.36+texture(b2,U).rgb*.50);' +
    'vec2 e=abs(vec2(U.x,1.-U.y)-stg.xy)/(stg.zw*.5);float k=smoothstep(.74,1.75,length(e*vw))*veil;' +
    'c=mix(c,day>.5?min(c,vec3(1.))*.44+vec3(.003,.016,.055):min(c,vec3(.8))*.13+vec3(.0022,.0085,.0330),k);' +
    'c*=1.25-.30*day;c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);c=pow(clamp(c,0.,1.),vec3(1./2.2));' +
    'o=vec4(c,1.);}';
  // Smooth edges (FXAA). When the scene is drawn with fewer pixels, this also brings it to full size and sharpens it.
  var F_AA = HEAD + 'in vec2 U;uniform sampler2D tex;uniform vec2 px;uniform float crisp;out vec4 o;const vec3 W=vec3(.299,.587,.114);' +
    'float h(vec2 p){return fract(sin(dot(p,vec2(12.99,78.23)))*43758.5);}' +
    'void main(){vec3 m=texture(tex,U).rgb,A=texture(tex,U+vec2(-.75,-.75)*px).rgb,B=texture(tex,U+vec2(.75,-.75)*px).rgb,C=texture(tex,U+vec2(-.75,.75)*px).rgb,D=texture(tex,U+vec2(.75,.75)*px).rgb;' +
    'float a=dot(A,W),b=dot(B,W),c=dot(C,W),d=dot(D,W),l=dot(m,W),lo=min(l,min(min(a,b),min(c,d))),hi=max(l,max(max(a,b),max(c,d)));vec3 col=m;' +
    'if(hi-lo>max(.030,hi*.09)){vec2 dir=vec2(-((a+b)-(c+d)),(a+c)-(b+d));float rd=max((a+b+c+d)*.03125,.0078);dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+rd),-3.,3.)*px;' +
    'vec3 x=.5*(texture(tex,U-dir*.16667).rgb+texture(tex,U+dir*.16667).rgb),y=x*.5+.25*(texture(tex,U-dir*.5).rgb+texture(tex,U+dir*.5).rgb);float q=dot(y,W);col=(q<lo||q>hi)?x:y;}' +
    'vec3 av=(A+B+C+D)*.25;col=clamp(col+(col-av)*crisp,min(m,min(min(A,B),min(C,D)))-.02,max(m,max(max(A,B),max(C,D)))+.02);' +
    'o=vec4(col+(h(gl_FragCoord.xy)-.5)/255.*1.6,1.);}';

  /* ---------- create ---------- */
  // The building is prepared in steps. create() does them all at once. build() does a few at a time and lets the
  // screen breathe in between, so buttons keep working on a slow phone; done() gets the building, or null.
  function create(canvas, opt) {
    var g = steps(canvas, opt), s;
    do s = g.next(); while (!s.done);
    return s.value;
  }
  function build(canvas, opt, may, done, slice) {              // slice: behind a loading screen, longer steps right after one another
    var g = steps(canvas, opt);
    (function go() {
      if (!may()) { setTimeout(go, 100); return; }
      var began = performance.now(), s;
      try { do s = g.next(); while (!s.done && !s.value && performance.now() - began < (slice || 10)); }      // a step that gives true is waiting for the graphics card
      catch (e) { s = { done: true, value: null }; }                                             // the graphics memory was taken away in the middle of it
      if (s.done) done(s.value); else if (slice) setTimeout(go, s.value ? 12 : 0); else requestAnimationFrame(function () { setTimeout(go, 0); });
    })();
  }
  // opt.lite: for phones. The same building with fewer leaves on the trees, fewer pixels, no contact shadows, and 30 pictures a second while it only sways.
  function* steps(canvas, opt) {
    var gl = null, lite = !!opt.lite;
    LEAVES = lite ? .4 : 1;
    try { gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' }); } catch (e) { gl = null; }
    if (!gl) return null;

    var small = !!gl.getExtension('EXT_color_buffer_float'), hdr = small || !!gl.getExtension('EXT_color_buffer_half_float');
    var later = gl.getExtension('KHR_parallel_shader_compile');
    function program(vs, fs) {                                  // handed to the graphics card; the result is asked for afterwards
      var p = gl.createProgram();
      p.parts = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs.replace('SKYDEC', hdr ? 'c' : 'c*c*4.')]].map(function (s) {
        var sh = gl.createShader(s[0]); gl.shaderSource(sh, s[1]); gl.compileShader(sh); gl.attachShader(p, sh);
        return sh;
      });
      gl.linkProgram(p);
      return p;
    }
    function ready(p) {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(p.parts.map(function (sh) { return gl.getShaderInfoLog(sh); }).join(' ') + gl.getProgramInfoLog(p));
      var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (var i = 0; i < n; i++) { var nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); }
      return { p: p, u: u };
    }
    var pSolid, pGlass, pTex, pBg, pGround, pBright, pBlur, pFinal, pSky, pAo, pAoBlur, pAa, pDepth;
    var full = V_FULL.replace('DEPTH', '0.'), P = [[V_SOLID, F_SOLID], [V_SOLID, F_GLASS], [V_TEX, F_TEX], [V_FULL.replace('DEPTH', '1.'), F_BG], [V_SOLID, F_GROUND], [full, F_BRIGHT], [full, F_BLUR], [full, F_FINAL],
      [full, hdr ? F_SKY : F_SKY.replace('o=vec4(c,cov)', 'o=vec4(sqrt(c*.25),cov)')], [full, F_AA], [V_DEPTH, F_DEPTH]].concat(lite ? [] : [[full, F_AO], [full, F_AOBLUR]]);
    // They are translated while the shapes below are being made, and asked for when both are done. A phone gets one per picture.
    var made = [];
    for (var pi = 0; pi < P.length; pi++) { made[pi] = program(P[pi][0], P[pi][1]); yield lite; }

    function vao(data, sizes) {
      var a = gl.createVertexArray(), b = gl.createBuffer(), stride = sizes.reduce(function (x, y) { return x + y; }, 0), off = 0;
      gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data.data ? data.data() : new Float32Array(data), gl.STATIC_DRAW);
      sizes.forEach(function (s, i) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, s, gl.FLOAT, false, stride * 4, off * 4); off += s; });
      gl.bindVertexArray(null);
      return { a: a, n: (data.data ? data.n : data.length) / stride };
    }
    var SZ = [3, 3, 3, 3], empty = gl.createVertexArray();

    /* ---------- floors: 0 outside, 1 ground floor, 2 first floor, 3 second floor, then the roof ---------- */
    var specs = opt.floors, atlasQuads = specs.map(function () { return []; }), N = specs.length;
    var parts = [], bases = [0, 0, HG, HG + H1, HG + H1 + H2];
    // lev: floors stand on 0, 1, 2, 3; a lid (the front wall or the blue glass) belongs just above its floor, so it goes up with the rest when that floor is opened
    function part(mesh, glass, h, lev, lit) { return { m: vao(mesh, SZ), g: glass && glass.n ? vao(glass, SZ) : null, h: h, lev: lev, of: Math.floor(lev), lit: lit, litNow: 0, hot: 0, x: 0, y: opt.still ? bases[Math.floor(lev)] : 0, z: 0, tx: 0, ty: 0, tz: 0, base: bases[Math.floor(lev)] }; }
    var f0 = terrace(); yield; parts.push(part(f0.m, null, f0.h, 0, 1)); yield;
    var lids = [];
    var make = [groundFloor, firstFloor, secondFloor], lamps = [1.1, 1, 1];
    for (var fi = 0; fi < make.length; fi++) { var fl = make[fi](); yield; parts.push(part(fl.m, fl.g, fl.h, fi + 1, lamps[fi])); lids.push(part(fl.lid, fl.lg, fl.H, fi + 1.5, lamps[fi])); yield; }
    var rf = roof(); parts.push(part(rf.m, rf.g, rf.h, 4, 1)); yield;
    var ROOF = parts[4];
    parts[0].box = [-6.9, 7.2, 0, .06, 5.2, 9.0]; parts[1].box = [XL, XR, .1, HG, ZB, ZS]; parts[2].box = [XL, XR, 0, H1, ZB, ZS]; parts[3].box = [XL, XR, 0, H2 + 1.1, ZB, ZS];                // where a tap picks the floor
    // the surroundings; the plants in front sink into the ground when the ground floor is opened
    UNDER = new Mesh();
    var yard = yield* site(); yield;
    var around = [[yard, 0], [greens(), 2]].map(function (w) { return { m: vao(w[0], SZ), g: null, h: 100, lit: 1, litNow: 0, hot: 0, x: 0, y: 0, z: 0, side: w[1] }; });
    if (UNDER.n) around.push({ m: vao(UNDER, SZ), g: null, h: 100, lit: 1, litNow: 0, hot: 0, x: 0, y: 0, z: 0, side: 0, night: true });

    /* ---------- pictures and signs: one texture ---------- */
    var aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    var AT = 2048, atlas = document.createElement('canvas');
    var AS = lite ? .5 : 1;                                     // phones: half the size
    atlas.width = atlas.height = AT * AS;
    var ax = atlas.getContext('2d'), atlasTex = gl.createTexture(), waiting = 0, sendT = 0;
    ax.scale(AS, AS);
    function arrived() {                                        // all pictures here, or the last one 0.4 s ago
      waiting--; clearTimeout(sendT);
      sendT = setTimeout(uploadAtlas, waiting ? 400 : 0);
    }
    function pushQuad(floor, x0, y0, x1, y1, z, r) {     // r: rectangle in the atlas
      var u0 = r[0] / AT, v0 = r[1] / AT, u1 = (r[0] + r[2]) / AT, v1 = (r[1] + r[3]) / AT;
      atlasQuads[floor].push(x0, y0, z, u0, v1, x1, y0, z, u1, v1, x1, y1, z, u1, v0, x0, y0, z, u0, v1, x1, y1, z, u1, v0, x0, y1, z, u0, v0);
    }
    var slot = 0;
    specs.forEach(function (s, i) {
      var ph = s.photos || [], n = ph.length;
      if (!n || i === 0) return;                                 // the outside has no back wall
      var wide = XR - XL - .9, w = Math.min(2.1, wide / n - .16), hgt = w * 9 / 16, x = XL + .45 + (wide - n * (w + .16)) / 2 + .08, low = i === 1 ? 1.35 : .70;
      ph.forEach(function (url) {
        if (slot >= 20) return;
        var r = [(slot % 4) * 512, 586 + Math.floor(slot / 4) * 288, 512, 288]; slot++;
        pushQuad(i, x, low, x + w, low + hgt, ZB + .17, [r[0] + 2, r[1] + 2, r[2] - 4, r[3] - 4]);
        x += w + .16;
        var im = new Image(); waiting++;
        im.onload = function () { ax.drawImage(im, r[0], r[1], r[2], r[3]); arrived(); };
        im.onerror = arrived;
        im.src = url;
      });
    });
    function uploadAtlas() {
      gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    }
    yield;
    // The signs: the one on the glass (its outline in grey a few times behind one another gives it the thickness of the real one) and the letters on the
    // boards above the doors. They go dark before a floor opens, so they are never seen cut in half.
    var signs = [];
    (function () {
      var add = function (r, a, b, c, d, z, gain, on) { var q = atlasQuads[0]; pushQuad(0, a, b - on.base, c, d - on.base, z, r); signs.push({ v: vao(q.splice(-30), [3, 2]), gain: gain, on: on }); };
      if (opt.sign) {
        var im = new Image(), at = [8, 8, 1400, 376], back = [8, 394, 700, 188], x0 = -6.252, x1 = -.817, y0 = 4.988, y1 = 6.45; waiting++;
        im.onload = function () {
          ax.drawImage(im, at[0], at[1], at[2], at[3]);
          var c = document.createElement('canvas'), q = c.getContext('2d'); c.width = back[2] * AS; c.height = back[3] * AS;
          q.drawImage(im, 0, 0, c.width, c.height); q.globalCompositeOperation = 'source-in'; q.fillStyle = '#b9bcc1'; q.fillRect(0, 0, c.width, c.height);
          ax.drawImage(c, back[0], back[1], back[2], back[3]);
          arrived();
        };
        im.onerror = arrived; im.src = opt.sign;
        for (var li = 0; li < 6; li++) add(back, x0, y0, x1, y1, ZS + .04 + li * .014, .40, ROOF);
        add(at, x0, y0, x1, y1, ZS + .126, .86, ROOF);
      }
      if (opt.doors) {
        var di = new Image(); waiting++;
        di.onload = function () { ax.drawImage(di, 1424, 8, 600, 240); arrived(); };
        di.onerror = arrived; di.src = opt.doors;
        [600, 520, 536].forEach(function (w, i) { var b = BOARDS[i], h = (b[1] - b[0]) * 80 / w, y = b[2] + (.185 - h) / 2; add([1424, 8 + i * 80, w, 80], b[0], y, b[1], y + h, ZW + .055, .62, lids[0]); });
      }
      uploadAtlas();
    })();
    yield;
    var texVaos = atlasQuads.map(function (q) { return q.length ? vao(q, [3, 2]) : null; });

    var gm = new Mesh(); gm.quad([-90, 0, 90], [90, 0, 90], [90, 0, -90], [-90, 0, -90], [0, 1, 0], [1, 1, 1]);
    var ground = vao(gm, SZ);

    try {
      for (pi = 0; pi < P.length; pi++) {
        for (var tries = 0; later && tries < 300 && !gl.getProgramParameter(made[pi], later.COMPLETION_STATUS_KHR); tries++) yield true;
        made[pi] = ready(made[pi]); yield;
      }
    } catch (err) { if (window.console) console.warn('[3D building]', err.message); return null; }
    pSolid = made[0]; pGlass = made[1]; pTex = made[2]; pBg = made[3]; pGround = made[4]; pBright = made[5]; pBlur = made[6]; pFinal = made[7]; pSky = made[8]; pAa = made[9]; pDepth = made[10]; pAo = made[11]; pAoBlur = made[12];

    /* ---------- render targets ---------- */
    // Full quality belongs to a building that stands (nearly) still. While it moves fast, a graphics card that is not known to be
    // quick draws fewer pixels, so that the movement is smooth; and when it only sways, such a card draws every second picture, with all pixels.
    var weak = lite ? true : null;                              // null: not known yet
    var quality = lite ? .85 : 1, fast = .7, quick = false, sets = {}, uses = 0, cw = 1, ch = 1, pw = 0, ph = 0, fw = 0, fh = 0, rt = null, asp = 1, depthOk = !lite;
    var asked = {};
    function target(w, h, kind) {                        // kind: 'mips' blurred copies, 'plain' 8 bits a colour
      var t = gl.createTexture(), f = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, t);
      var deep = hdr && kind !== 'plain', slim = deep && small && !kind;
      gl.texImage2D(gl.TEXTURE_2D, 0, slim ? gl.R11F_G11F_B10F : deep ? gl.RGBA16F : gl.RGBA8, w, h, 0, slim ? gl.RGB : gl.RGBA, slim ? gl.UNSIGNED_INT_10F_11F_11F_REV : deep ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, kind === 'mips' ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      // asked once for every kind: the answer comes only after everything else the graphics card still has to do
      if (hdr && !asked[kind] && (asked[kind] = true) && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { hdr = false; gl.deleteTexture(t); gl.deleteFramebuffer(f); return target(w, h, kind); }
      return { t: t, f: f, w: w, h: h };
    }
    // the sky: painted once, and again when day and night change
    var day = opt.day ? 1 : 0;
    var sky = (function () {
      var big = !lite && Math.max(window.innerWidth, window.innerHeight) > 900 && gl.getParameter(gl.MAX_TEXTURE_SIZE) >= 4096;
      var s = target(big ? 4096 : 2048, big ? 1024 : 512, 'mips');
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      return s;
    })();
    function paintSky() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, sky.f);
      gl.viewport(0, 0, sky.w, sky.h); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      gl.useProgram(pSky.p); gl.uniform1f(pSky.u.day, day); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sky.t); gl.generateMipmap(gl.TEXTURE_2D);
    }
    paintSky();
    // The scene as the sun sees it, for the shadows. It is made when day comes, and again only when something has moved.
    var sun = { tex: gl.createTexture(), f: gl.createFramebuffer(), size: 0, seen: '' };
    sun.M = mul(new Float32Array([1 / 23, 0, 0, 0, 0, 1 / 16, 0, 0, 0, 0, -2 / 89, 0, 0, 0, -91 / 89, 1]), lookAt([1 + SUND[0] * 45, 2 + SUND[1] * 45, 2 + SUND[2] * 45], [1, 2, 2]));
    function sunTexture(n) {
      sun.size = n;
      gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, sun.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, n, n, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]].forEach(function (p) { gl.texParameteri(gl.TEXTURE_2D, p[0], p[1]); });
      gl.activeTexture(gl.TEXTURE0);
    }
    sunTexture(1);
    function sunSees() {
      var all = parts.concat(lids, around).filter(function (q) { return !q.night; }), at = all.map(function (p) { return p.y.toFixed(2) + p.z.toFixed(2); }).join(), u = pDepth.u;
      if (!day || at === sun.seen) return;
      if (sun.size < 2) {
        sunTexture(lite ? 1024 : 2048);
        gl.bindFramebuffer(gl.FRAMEBUFFER, sun.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, sun.tex, 0);
        gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
      }
      sun.seen = at;
      gl.bindFramebuffer(gl.FRAMEBUFFER, sun.f); gl.viewport(0, 0, sun.size, sun.size); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
      gl.useProgram(pDepth.p); gl.uniformMatrix4fv(u.VP, false, sun.M); gl.uniform1f(u.mir, 1);
      all.forEach(function (p) { gl.uniform3f(u.T, p.x, p.y, p.z); gl.bindVertexArray(p.m.a); gl.drawArrays(gl.TRIANGLES, 0, p.m.n); });
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    function daylight(u) { gl.uniform1f(u.day, day); if (u.shd) { gl.uniform1i(u.shd, 6); gl.uniformMatrix4fv(u.SM, false, sun.M); } }
    function dropTargets(key) {
      var r = sets[key]; delete sets[key];
      [r.full, r.a4, r.b4, r.a8, r.b8, r.mirror, r.ldr, r.ao, r.ao2].forEach(function (x) { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); });
      if (r.dep) { gl.deleteTexture(r.dep); gl.deleteFramebuffer(r.df); }
      gl.deleteRenderbuffer(r.md); gl.deleteRenderbuffer(r.rc); gl.deleteRenderbuffer(r.rd); gl.deleteFramebuffer(r.ms);
    }
    function buildTargets() {                                   // two sizes are kept, for standing still and for moving: changing between them costs nothing
      var key = pw + 'x' + ph;
      if (sets[key]) { rt = sets[key]; rt.used = ++uses; return; }
      Object.keys(sets).sort(function (a, b) { return sets[b].used - sets[a].used; }).slice(1).forEach(dropTargets);
      var q = function (n) { return [Math.max(2, Math.round(pw / n)), Math.max(2, Math.round(ph / n))]; };
      rt = sets[key] = { full: target(pw, ph), ldr: target(pw, ph, 'plain'), used: ++uses };
      var half = q(2);
      // depth of the picture, for the contact shadows: they are half the size, so it is too
      rt.dep = pAo ? gl.createTexture() : null;
      if (pAo) {
        gl.bindTexture(gl.TEXTURE_2D, rt.dep);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, half[0], half[1], 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
        [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(function (f) { gl.texParameteri(gl.TEXTURE_2D, f, gl.NEAREST); });
        [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(function (f) { gl.texParameteri(gl.TEXTURE_2D, f, gl.CLAMP_TO_EDGE); });
        rt.df = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, rt.df); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, rt.dep, 0);
        gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
        if (!asked.depth && (asked.depth = true) && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) depthOk = false;
      }
      var soft = pAo ? half : [2, 2]; rt.ao = target(soft[0], soft[1], 'deep'); rt.ao2 = target(soft[0], soft[1], 'deep');
      rt.mirror = target(half[0], half[1], 'mips'); rt.md = gl.createRenderbuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, rt.mirror.f); gl.bindRenderbuffer(gl.RENDERBUFFER, rt.md); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, half[0], half[1]);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rt.md);
      var a = q(4), b = q(12);
      rt.a4 = target(a[0], a[1]); rt.b4 = target(a[0], a[1]); rt.a8 = target(b[0], b[1]); rt.b8 = target(b[0], b[1]);
      var samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), fmt = hdr ? (small ? gl.R11F_G11F_B10F : gl.RGBA16F) : gl.RGBA8;
      rt.ms = gl.createFramebuffer(); rt.rc = gl.createRenderbuffer(); rt.rd = gl.createRenderbuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, rt.ms);
      gl.bindRenderbuffer(gl.RENDERBUFFER, rt.rc); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, fmt, pw, ph);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rt.rc);
      gl.bindRenderbuffer(gl.RENDERBUFFER, rt.rd); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, pw, ph);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rt.rd);
    }
    function resize() {
      cw = canvas.clientWidth || 1; ch = canvas.clientHeight || 1; asp = cw / ch;
      var dpr = Math.min(window.devicePixelRatio || 1, lite ? 1.5 : 1.75), W = Math.max(2, Math.round(cw * dpr)), H = Math.max(2, Math.round(ch * dpr));
      // The canvas always has all its pixels. The scene is drawn with fewer on 4K screens and weak graphics cards, then sharpened.
      var part = Math.min(1, Math.sqrt(2.4e6 / (W * H))) * (quick ? Math.min(quality, fast) : quality), w = Math.max(2, Math.round(W * part)), h = Math.max(2, Math.round(H * part));
      if (W !== fw || H !== fh) { fw = canvas.width = W; fh = canvas.height = H; Object.keys(sets).forEach(dropTargets); pw = ph = 0; }
      if (w === pw && h === ph) return;
      pw = w; ph = h;
      buildTargets(); fresh = 2;
    }

    /* ---------- state ---------- */
    var running = false, last = 0, clock = 0, frames = 0, slow = 0, late = 0, signOn = 0, mirror = true, turn = false, fresh = 8, stood = 0, rush = 0, tried = 0, tick = 100;      // tick: the time from one picture of this screen to the next
    var drag = null;                                            // finger or mouse that is turning the building
    var listeners = {}, hot = -1, opened = -1, openT = 0, openDone = null, openDur = 1.35;
    var stay = false, next = null;                              // stay: the floor was opened to look at it from here; next: { i, done, stay } comes when this one has gone back
    var aim = { x: 0, z: 0, r: .9, on: 0, want: 0, tx: 0, tz: 0, tr: .9 };        // the room the camera looks at
    var intro = opt.still ? 1 : 0;
    // The overview may also come closer and move sideways. zoom, px, py glide to zoomTo, tx, ty; home: the building turns back to its front
    var view = { free: false, zoom: 1, zoomTo: 1, px: 0, py: 0, tx: 0, ty: 0, home: false, unit: .01 }, fingers = {}, pinch = null;
    var orbit = { yaw: opt.yaw == null ? 14 : opt.yaw, dy: 0, dp: 0, back: 0 };
    var sideNow = 0, upNow = -.05;
    var cam = { VP: null, eye: [0, 0, 1], open: 0 };
    var acc = hex(opt.accent || '#2076ee');
    var stage = { x: .5, y: .5, w: .4, h: .8 };                 // where the building stands on the canvas (0..1)
    var stageTo = stage;

    function layout() {                                         // each floor's target position
      var gap = opt.still ? 0 : .5 * (1 - smooth(intro * 1.9 - .9));           // the storeys close up: no gaps in the finished building
      parts.concat(lids).forEach(function (p) {
        var y = p.base + gap * Math.max(0, p.of - 1), z = 0;
        p.drop = opt.still || p.of < 2 ? 0 : Math.pow(1 - smooth(intro * 1.9 - (p.of - 1) * .2), 2) * 4.5;        // the ground floor stands from the start, the glass storeys settle on it
        if (opened > 0) {
          var k = smooth(openT * 1.25);
          if (p.lev > opened) y += (opened === 1 ? 6.6 : 3.8) * k;           // high enough to see the prayer hall at the back
          if (p.lev === opened && opened > 1) z = 3.4 * k;                       // the ground floor stays, the building lifts off it
        }
        p.ty = y; p.tz = z;
      });
    }
    // The longest side of its place on the screen decides how large the building is drawn
    var CX = 0, CY = 4.3, CZ = 0, EYE = 2.6, EDGES = [];
    [[-6.95, 6.1, 0], [7.25, 6.1, 0], [XL, ZS, 8.5], [XR, ZS, 8.5], [XL, ZB, 0], [XL, ZB, 8.0], [XR, ZB, 0], [XR, ZB, 8.0], [7.35, 4.3, 2.4], [-3.66, 4.0, 9.8], [3.6, 4.0, 9.8]].forEach(function (e) { EDGES.push([e[0], e[2], e[1]]); });
    function fit() {
      var yaw = orbit.yaw * Math.PI / 180, dist = 16.5, f = 1, x0, x1, y0, y1, pit;
      for (var n = 0; n < 4; n++) {
        pit = Math.asin((EYE - CY) / dist);
        var e = [CX + Math.sin(yaw) * Math.cos(pit) * dist, EYE, CZ + Math.cos(yaw) * Math.cos(pit) * dist], V = lookAt(e, [CX, EYE, CZ]);
        x0 = y0 = 9; x1 = y1 = -9;
        EDGES.forEach(function (p) {
          var X = V[0] * p[0] + V[4] * p[1] + V[8] * p[2] + V[12], Y = V[1] * p[0] + V[5] * p[1] + V[9] * p[2] + V[13], Z = -(V[2] * p[0] + V[6] * p[1] + V[10] * p[2] + V[14]);
          x0 = Math.min(x0, X / Z); x1 = Math.max(x1, X / Z); y0 = Math.min(y0, Y / Z); y1 = Math.max(y1, Y / Z);
        });
        f = Math.min(2 * stage.w * asp / (x1 - x0), 2 * stage.h / (y1 - y0));
        if (f >= 1.25) break;
        dist *= 1.25 / f;                                         // small places on the screen get a longer lens, not a distorted picture
      }
      return { f: f, dist: dist, pit: pit, mx: (x0 + x1) / 2, my: (y0 + y1) / 2 };
    }
    function camera() {
      var open = opened >= 0 ? smooth(openT) : 0, p = opened >= 0 ? parts[opened] : null;
      var sway = opt.still ? 0 : Math.sin(clock * .16) * 5;
      var yaw = (orbit.yaw + orbit.dy + sway * (1 - open)) * Math.PI / 180;
      var F = fit(), f = lerp(F.f, Math.max(F.f, opened > 0 ? 2.3 : 0), open), dist = F.dist, cx = CX, cy = CY, cz = CZ, pit = F.pit + orbit.dp * Math.PI / 180;
      if (p) {
        var od = opened ? Math.max(11.0 * f / asp, 6.9 * f) + 5 : 11.5 * Math.max(1, f * .8);        // outside: the camera walks up to the steps
        dist = lerp(dist, od, open); pit = lerp(pit, ((opened === 1 ? 37 : opened ? 31 : 4) + (stay ? clamp(orbit.dp, -14, 40) : 0)) * Math.PI / 180, open);
        cx = lerp(cx, opened ? -.2 : 0, open); cy = lerp(cy, opened ? p.ty + .4 : 2.5, open); cz = lerp(cz, opened > 1 ? 3.0 : opened ? -.2 : 3.4, open);
        var near = opened > 0 ? aim.on * open : 0; cx = lerp(cx, aim.x, near * .72); cz = lerp(cz, aim.z + p.tz, near * .72); dist *= 1 - .30 * near;             // closer to the chosen room
      }
      view.unit = 2 * dist / (view.zoom * f * ch);                // how far one pixel is at the building
      cx += Math.cos(yaw) * view.px - Math.sin(yaw) * Math.sin(pit) * view.py; cz -= Math.sin(yaw) * view.px + Math.cos(yaw) * Math.sin(pit) * view.py; cy += Math.cos(pit) * view.py; dist /= view.zoom;
      var e = [cx + Math.sin(yaw) * Math.cos(pit) * dist, Math.max(1.0, cy + Math.sin(pit) * dist), cz + Math.cos(yaw) * Math.cos(pit) * dist];
      // Near eye level the camera looks straight ahead, so upright lines stay upright, as in architecture pictures.
      var level = 1 - smooth((pit * 180 / Math.PI - 2) / 20);
      var V = lookAt(e, [cx, lerp(cy, e[1], level), cz]);
      sideNow = lerp(sideNow, stay ? stage.x * 2 - 1 : 0, .08); var side = sideNow; upNow = lerp(upNow, stay ? 1 - stage.y * 2 : -.05, .08);           // the overview stands beside the building, on phones below it
      var vy = V[1] * cx + V[5] * cy + V[9] * cz + V[13], vz = V[2] * cx + V[6] * cy + V[10] * cz + V[14];
      var sx = lerp(stage.x * 2 - 1 - F.mx * f / asp, side, open * open), sy = lerp(1 - stage.y * 2 - F.my * f, opened ? upNow : vy * f / vz, open) + (opened > 0 ? vy * f / vz * open : 0);
      cam.VP = mul(perspective(f, asp, sx, sy, .5, 300), V);
      cam.eye = e; cam.open = open; cam.V = V; cam.lens = [f / asp, f, sx, sy];
      cam.yaw = (orbit.yaw + orbit.dy) % 360;
    }
    function project(p, raw) {
      var m = cam.VP, w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
      var x = (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, y = (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w;
      return raw ? [x * .5 + .5, .5 - y * .5] : [(x * .5 + .5) * cw, (.5 - y * .5) * ch, w];
    }

    /* ---------- drawing ---------- */
    var solids = [];                                            // what drawFloors(1) has drawn
    function drawFloors(mir) {                                // solids, sky behind them, then everything see-through
      var i, p, u = pSolid.u;
      gl.useProgram(pSolid.p);
      gl.uniformMatrix4fv(u.VP, false, cam.VP); gl.uniform3fv(u.eye, cam.eye); gl.uniform1f(u.mir, mir); gl.uniform3fv(u.acc, acc); bind(3, sky.t, u.sky); daylight(u);
      gl.frontFace(mir < 0 ? gl.CW : gl.CCW);
      gl.enable(gl.CULL_FACE);
      var all = parts.concat(lids, around).filter(function (q) { return !(day && q.night) && !(q.side && q.y < -3.8); });
      if (mir > 0) solids = all;
      if (mir > 0 && !lite) {                                  // depth first, so that hidden walls are never painted
        var w = pDepth.u; gl.useProgram(pDepth.p); gl.uniformMatrix4fv(w.VP, false, cam.VP); gl.uniform1f(w.mir, mir); gl.colorMask(false, false, false, false);
        for (i = 0; i < all.length; i++) { p = all[i]; gl.uniform3f(w.T, p.x, p.y, p.z); gl.bindVertexArray(p.m.a); gl.drawArrays(gl.TRIANGLES, 0, p.m.n); }
        gl.colorMask(true, true, true, true); gl.useProgram(pSolid.p); gl.depthFunc(gl.LEQUAL);
      }
      for (i = 0; i < all.length; i++) {
        p = all[i];
        gl.uniform3f(u.T, p.x, p.y, p.z); gl.uniform1f(u.lit, p.litNow); gl.uniform1f(u.hot, p.hot); gl.uniform1f(u.H, p.h);
        if (opened > 0 && p === parts[opened] && aim.on > .01) gl.uniform4f(u.spot, aim.x, aim.z + p.z, aim.r, aim.on * openT); else gl.uniform4f(u.spot, 0, 0, 1, 0);
        gl.bindVertexArray(p.m.a); gl.drawArrays(gl.TRIANGLES, 0, p.m.n);
      }
      gl.depthFunc(gl.LESS);
      gl.disable(gl.CULL_FACE);
      if (mir > 0) { drawGround(); backdrop(); }
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      // pictures on the back walls first, then the glass in front of them, then the signs
      drawTex(mir, false);
      u = pGlass.u; gl.useProgram(pGlass.p);
      gl.uniformMatrix4fv(u.VP, false, cam.VP); gl.uniform3fv(u.eye, cam.eye); gl.uniform1f(u.mir, mir); gl.uniform3fv(u.acc, acc); bind(3, sky.t, u.sky); daylight(u);
      var glass = parts.concat(lids);
      for (i = 0; i < glass.length; i++) {
        p = glass[i]; if (!p.g) continue;
        gl.uniform3f(u.T, p.x, p.y, p.z); gl.uniform1f(u.lit, p.litNow); gl.uniform1f(u.hot, p.hot); gl.uniform1f(u.H, p.h);
        gl.bindVertexArray(p.g.a); gl.drawArrays(gl.TRIANGLES, 0, p.g.n);
      }
      drawTex(mir, true);
      gl.depthMask(true); gl.disable(gl.BLEND); gl.frontFace(gl.CCW);
    }
    // How far away everything is, drawn once more in a small picture. (Taking it out of the big one is six times as much work for the graphics card)
    function depthPicture() {
      var u = pDepth.u, put = function (v, p) { gl.uniform3f(u.T, p.x, p.y, p.z); gl.bindVertexArray(v.a); gl.drawArrays(gl.TRIANGLES, 0, v.n); };
      gl.bindFramebuffer(gl.FRAMEBUFFER, rt.df); gl.viewport(0, 0, rt.ao.w, rt.ao.h);
      gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.CULL_FACE);
      gl.useProgram(pDepth.p); gl.uniformMatrix4fv(u.VP, false, cam.VP); gl.uniform1f(u.mir, 1);
      solids.forEach(function (p) { put(p.m, p); });
      gl.disable(gl.CULL_FACE); put(ground, { x: 0, y: 0, z: 0 }); gl.disable(gl.DEPTH_TEST);
    }
    function drawGround() {
      var u = pGround.u; gl.useProgram(pGround.p);
      gl.uniformMatrix4fv(u.VP, false, cam.VP); gl.uniform3f(u.T, 0, 0, 0); gl.uniform1f(u.mir, 1); gl.uniform1f(u.refl, mirror ? 1 : 0);
      gl.uniform3fv(u.eye, cam.eye); gl.uniform2f(u.res, pw, ph); bind(3, sky.t, u.sky); daylight(u); bind(4, rt.mirror.t, u.mirror);
      gl.bindVertexArray(ground.a); gl.drawArrays(gl.TRIANGLES, 0, ground.n);
    }
    function backdrop() {                                       // only where nothing else was drawn
      var u = pBg.u, V = cam.V;
      gl.useProgram(pBg.p); gl.depthFunc(gl.LEQUAL); bind(3, sky.t, u.sky); daylight(u);
      gl.uniform3f(u.cx, V[0], V[4], V[8]); gl.uniform3f(u.cy, V[1], V[5], V[9]); gl.uniform3f(u.cz, -V[2], -V[6], -V[10]); gl.uniform4fv(u.lens, cam.lens);
      gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthFunc(gl.LESS);
    }
    function drawTex(mir, sign) {
      var u = pTex.u, p; gl.useProgram(pTex.p);
      gl.uniformMatrix4fv(u.VP, false, cam.VP); gl.uniform1f(u.mir, mir); gl.uniform1f(u.fade, 1);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, atlasTex); gl.uniform1i(u.tex, 0);
      if (sign) signs.forEach(function (v) {
        if (signOn < .01) return;
        p = v.on; gl.uniform3f(u.T, p.x, p.y, p.z); gl.uniform1f(u.gain, (.20 + .80 * signOn) * v.gain * (day ? 1.32 : 1)); gl.uniform1f(u.fade, clamp(signOn * 2, 0, 1));
        gl.bindVertexArray(v.v.a); gl.drawArrays(gl.TRIANGLES, 0, v.v.n);
      });
      else texVaos.forEach(function (v, i) {
        if (!v) return;
        p = parts[i]; gl.uniform3f(u.T, p.x, p.y, p.z); gl.uniform1f(u.gain, (day ? .5 : .95) * p.litNow);
        gl.bindVertexArray(v.a); gl.drawArrays(gl.TRIANGLES, 0, v.n);
      });
    }
    function pass(prog, dst, set) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.f : null);
      gl.viewport(0, 0, dst ? dst.w : fw, dst ? dst.h : fh);
      gl.useProgram(prog.p); set(prog.u);
      gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    function bind(unit, tex, loc) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(loc, unit); }

    function render() {
      var shade = depthOk && quality > .6; mirror = quality > .6;
      gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST);
      sunSees();
      // While the building only sways, or when the graphics card needs all its time for a movement, the mirror picture and the soft shadows take turns: one in every frame
      var calm = !fresh && (quick || (intro >= 1 && opened < 0 && !drag)), odd = (turn = !turn); if (intro >= 1 || quick) fresh = Math.max(0, fresh - 1);
      if (mirror && (odd || !calm)) {                           // the scene upside down, for the damp ground
        gl.bindFramebuffer(gl.FRAMEBUFFER, rt.mirror.f); gl.viewport(0, 0, rt.mirror.w, rt.mirror.h);
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
        drawFloors(-1);
        gl.bindTexture(gl.TEXTURE_2D, rt.mirror.t); gl.generateMipmap(gl.TEXTURE_2D);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, rt.ms); gl.viewport(0, 0, pw, ph);
      gl.clearColor(.004, .008, .02, 1); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
      drawFloors(1);
      gl.disable(gl.DEPTH_TEST);

      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, rt.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, rt.full.f);
      gl.blitFramebuffer(0, 0, pw, ph, 0, 0, pw, ph, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      if (shade && (!odd || !calm)) {
        depthPicture();
        pass(pAo, rt.ao, function (u) { bind(5, rt.dep, u.dep); gl.uniform4fv(u.lens, cam.lens); gl.uniform2f(u.px, 1 / rt.ao.w, 1 / rt.ao.h); });
        pass(pAoBlur, rt.ao2, function (u) { bind(0, rt.ao.t, u.tex); gl.uniform2f(u.px, 1 / rt.ao.w, 1 / rt.ao.h); });
      }
      pass(pBright, rt.a4, function (u) { bind(0, rt.full.t, u.tex); });
      [[rt.a4, rt.b4], [rt.a8, rt.b8]].forEach(function (pr, k) {
        if (k) pass(pBlur, pr[0], function (u) { bind(0, rt.a4.t, u.tex); gl.uniform2f(u.dir, 1 / rt.a4.w, 0); });
        for (var r = 0; r < 2; r++) {
          pass(pBlur, pr[1], function (u) { bind(0, pr[0].t, u.tex); gl.uniform2f(u.dir, (r + 1) / pr[0].w, 0); });
          pass(pBlur, pr[0], function (u) { bind(0, pr[1].t, u.tex); gl.uniform2f(u.dir, 0, (r + 1) / pr[0].h); });
        }
      });
      pass(pFinal, rt.ldr, function (u) { bind(5, rt.ao2.t, u.ao); gl.uniform1f(u.shade, shade ? .9 : 0); bind(0, rt.full.t, u.tex); bind(1, rt.a4.t, u.b1); bind(2, rt.a8.t, u.b2); gl.uniform1f(u.bloom, day ? .22 : 1); gl.uniform1f(u.day, day); gl.uniform1f(u.veil, opt.veil === false ? 0 : 1 - .85 * cam.open); gl.uniform4f(u.stg, stage.x, stage.y, stage.w, stage.h); gl.uniform2f(u.vw, 1, stage.w > .7 ? 1.15 : .45); });
      pass(pAa, null, function (u) { bind(0, rt.ldr.t, u.tex); gl.uniform2f(u.px, 1 / pw, 1 / ph); gl.uniform1f(u.crisp, pw < fw * .98 ? .55 : .18); });
    }

    /* ---------- loop ---------- */
    function moves() { return stage !== stageTo || view.home || Math.abs(view.zoom - view.zoomTo) > .004 || Math.abs(view.px - view.tx) + Math.abs(view.py - view.ty) > .01 || (opened > 0 && stay && (Math.abs(aim.on - aim.want) > .02 || Math.abs(aim.x - aim.tx) + Math.abs(aim.z - aim.tz) > .02)); }
    function frame(t) {
      if (!running) return;
      var going = intro < 1 || (opened >= 0 && (!stay || openT < 1 || !!next)) || !!drag || moves() || (last - orbit.back < 400 && orbit.back > 0) || (Math.abs(orbit.dy) > 1 && t - orbit.back > 5000 && !view.free);
      if (quick !== (going && weak !== false)) {
        quick = !quick; resize();
        if (!quick && rush > 27 && fast > .55) { fast = .55; quick = true; resize(); quick = false; resize(); }      // that was not smooth: still fewer pixels the next time, made ready now
        frames = slow = rush = 0;
      }
      if (weak && !going && !fresh && t - last < (lite ? 30 : 25)) { requestAnimationFrame(frame); return; }
      if (stood > .15 && opened >= 0 && !stay && !fresh) { last = t; requestAnimationFrame(frame); return; }        // the opened floor stands still until its first photo is ready
      var dt = clamp((t - last) / 1000 || .016, 0, .05), real = t - last; last = t;
      clock += dt; stood = opened >= 0 && openT >= 1 ? stood + dt : 0;
      if (intro < 1) intro = Math.min(1, intro + dt / 2.6);
      if (next) {                                               // the open floor goes back first
        openT = opened >= 0 ? Math.max(0, openT - dt / .8) : 0;
        if (openT <= 0) { opened = next.i; openDone = next.done || null; stay = next.stay; next = null; aim.on = aim.want; aim.x = aim.tx; aim.z = aim.tz; aim.r = aim.tr; fresh = 8; if (opened < 0) fire('closed'); }
      } else if (opened >= 0 && openT < 1) openT = Math.min(1, openT + dt / openDur);
      var ka = 1 - Math.exp(-dt * 4.2); if (aim.on < .02) { aim.x = aim.tx; aim.z = aim.tz; aim.r = aim.tr; }
      aim.on = lerp(aim.on, next ? 0 : aim.want, ka); aim.x = lerp(aim.x, aim.tx, ka); aim.z = lerp(aim.z, aim.tz, ka); aim.r = lerp(aim.r, aim.tr, ka);
      var kv = 1 - Math.exp(-dt * (drag || pinch ? 18 : 6)); view.zoom = lerp(view.zoom, view.zoomTo, kv); view.px = lerp(view.px, view.tx, kv); view.py = lerp(view.py, view.ty, kv);
      if (view.home) { var kh = Math.exp(-dt * 4.5); orbit.dy *= kh; orbit.dp *= kh; if (Math.abs(orbit.dy) + Math.abs(orbit.dp) < .15) { orbit.dy = orbit.dp = 0; view.home = false; } }
      if (!drag && !view.free && (orbit.dy || orbit.dp) && t - orbit.back > 5000) { orbit.dy *= Math.exp(-dt * 1.2); orbit.dp *= Math.exp(-dt * 1.2); }
      if (stage !== stageTo) { var ks = 1 - Math.exp(-dt * 5), was = stage; stage = {}; ['x', 'y', 'w', 'h'].forEach(function (n) { stage[n] = lerp(was[n], stageTo[n], ks); }); if (Math.abs(stage.x - stageTo.x) + Math.abs(stage.w - stageTo.w) + Math.abs(stage.y - stageTo.y) + Math.abs(stage.h - stageTo.h) < .001) stage = stageTo; }
      layout();
      signOn = opened >= 0 ? Math.max(0, signOn - dt * 4) : lerp(signOn, clamp(intro * 2.2 - 1.2, 0, 1), 1 - Math.exp(-dt * 5));
      var k = 1 - Math.exp(-dt * 7);
      parts.concat(lids).forEach(function (p) {
        var i = p.of;
        p.y = opened >= 0 || p.drop <= .01 ? lerp(p.y, p.ty, opened >= 0 ? 1 - Math.exp(-dt * 12) : k) : p.ty + p.drop;
        if (p.drop > .01) p.y = p.ty + p.drop;
        p.z = lerp(p.z, p.tz, opened >= 0 ? 1 - Math.exp(-dt * 12) : k);
        var on = clamp(intro * 2.6 - 1.3 - i * .09, 0, 1), focus = i === hot || i === opened;
        p.litNow = lerp(p.litNow, on * (focus ? p.lit * 1.15 : p.lit), k);
        p.hot = lerp(p.hot, focus && i < N ? (opened >= 0 ? .15 : 1) : 0, k);
      });
      camera();
      around.forEach(function (w) {
        w.litNow = lerp(w.litNow, clamp(intro * 2, 0, 1), k);
        if (!w.side) return;
        w.y = lerp(w.y, opened === 1 ? -4 : 0, 1 - Math.exp(-dt * 4));
      });
      render();
      fire('frame');
      if (opened >= 0 && openT >= 1 && openDone) { var d = openDone; openDone = null; d(); }
      late = real > 120 ? late + 1 : 0;                         // one hiccup does not count
      if (real > 5) tick = Math.min(tick + .02, real);
      if (real > 0 && (real < 120 || late > 6)) {
        if (going) { if (!stood) rush = lerp(rush || real, real, .06); }
        else {
          slow = lerp(slow || real, real, .05); frames++;
          if (weak === null) {                                  // the first moments of standing still show what this graphics card can do
            if (frames > 50) { weak = slow > Math.max(18.5, tick * 1.15); frames = slow = 0; }
          } else if (!weak) {
            if (frames > 90 && slow > Math.max(19.5, tick * 1.2)) { weak = true; frames = slow = 0; }
          } else if (frames > (lite ? 45 : 60) && slow > (lite ? 42 : 40) && quality > .55) { quality = quality > .9 ? .85 : quality > .8 ? .7 : .55; frames = slow = 0; resize(); }
          else if (!lite && frames > 300 && slow < 35 && tried < 2) { tried++; weak = null; quality = 1; frames = slow = 0; resize(); }      // perhaps the computer was only busy with something else
        }
      }
      requestAnimationFrame(frame);
    }
    function fire(n, a) { (listeners[n] || []).forEach(function (fn) { fn(a); }); }

    /* ---------- touch: drag turns the building, a tap picks a floor ---------- */
    function pick(x, y) {
      var best = -1, bd = 1e9;
      for (var i = 0; i < N; i++) {
        var p = parts[i], pts = [];
        var B = p.box; [B[0], B[1]].forEach(function (a) { [B[2], B[3]].forEach(function (b) { [B[4], B[5]].forEach(function (c) { pts.push(project([a + p.x, b + p.y, c + p.z])); }); }); });
        var xs = pts.map(function (q) { return q[0]; }), ys = pts.map(function (q) { return q[1]; });
        var x0 = Math.min.apply(0, xs), x1 = Math.max.apply(0, xs), mid = i ? project([CX, p.y + p.h * .5, ZS])[1] : (Math.min.apply(0, ys) + Math.max.apply(0, ys)) / 2;
        if (x < x0 - 10 || x > x1 + 10 || y < Math.min.apply(0, ys) || y > Math.max.apply(0, ys)) continue;
        var d = Math.abs(y - mid); if (d < bd) { bd = d; best = i; }
      }
      return best;
    }
    function local(e) { var r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    function straight() { orbit.dy = ((orbit.dy + 180) % 360 + 360) % 360 - 180; }          // the short way back after several turns
    function homeward() { straight(); view.home = !!(orbit.dy || orbit.dp); view.zoomTo = 1; view.tx = view.ty = 0; }
    function shift(x, y) { view.tx = clamp(view.tx - x * view.unit, -6, 6); view.ty = clamp(view.ty + y * view.unit, -4, 4); }
    function zoomAt(k, x, y) {                                 // what is under the pointer stays there
      var was = view.zoomTo; view.zoomTo = clamp(was * k, .75, 2.4); if (x == null) return;
      var q = 1 - was / view.zoomTo; shift(-(x - stageTo.x * cw) * q, -(y - stageTo.y * ch) * q);
    }
    function two() { var k = Object.keys(fingers); if (k.length < 2) return null; var a = fingers[k[0]], b = fingers[k[1]]; return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, d: Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])) }; }
    canvas.addEventListener('wheel', function (e) { if (!view.free) return; e.preventDefault(); var q = local(e); zoomAt(Math.exp(-clamp(e.deltaY * (e.deltaMode ? 30 : 1), -240, 240) * .0016), q[0], q[1]); }, { passive: false });
    canvas.addEventListener('contextmenu', function (e) { if (view.free) e.preventDefault(); });
    canvas.addEventListener('pointerdown', function (e) {
      if (opened >= 0 && !stay) return;
      fingers[e.pointerId] = local(e); pinch = view.free ? two() : null; view.home = false;
      if (pinch) { if (drag) drag.far = 99; orbit.back = last; try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } return; }
      drag = { x: e.clientX, y: e.clientY, dy: orbit.dy, dp: orbit.dp, far: 0, pan: view.free && (e.button === 1 || e.button === 2 || e.shiftKey), px: e.clientX, py: e.clientY };
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!drag) { if (e.pointerType === 'mouse' && opened < 0) { var q = local(e), i = pick(q[0], q[1]); canvas.style.cursor = i >= 0 ? 'pointer' : 'grab'; fire('hover', i); } return; }
      if (fingers[e.pointerId]) fingers[e.pointerId] = local(e);
      if (pinch) { var w = two(); if (w) { zoomAt(w.d / pinch.d, w.x, w.y); shift(w.x - pinch.x, w.y - pinch.y); pinch = w; } return; }
      if (drag.pan) { shift(e.clientX - drag.px, e.clientY - drag.py); drag.px = e.clientX; drag.py = e.clientY; drag.far = 99; return; }
      var mx = e.clientX - drag.x, my = e.clientY - drag.y;
      drag.far = Math.max(drag.far, Math.abs(mx) + Math.abs(my));
      orbit.dy = drag.dy - mx * .32; orbit.dp = clamp(drag.dp + my * .16, -3, 50);
      if (drag.far > 10) fire('turn');
    });
    function up(e) {
      delete fingers[e.pointerId];
      if (pinch) {                                              // one finger left: it turns the building from here
        pinch = two(); var k = Object.keys(fingers)[0], r = canvas.getBoundingClientRect();
        if (!pinch && k && drag) { drag.x = fingers[k][0] + r.left; drag.y = fingers[k][1] + r.top; drag.dy = orbit.dy; drag.dp = orbit.dp; }
        if (k) return;
      }
      if (!drag) return;
      var tap = drag.far < 10 && e.type === 'pointerup'; drag = null; orbit.back = last; straight();
      if (tap && opened < 0) { var q = local(e), i = pick(q[0], q[1]); if (i >= 0) fire('pick', i); }
    }
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', function () { if (!drag) fire('hover', -1); });

    var api = {
      on: function (n, fn) { (listeners[n] = listeners[n] || []).push(fn); return api; },
      start: function () { if (running) return; running = true; resize(); last = performance.now(); requestAnimationFrame(frame); },
      stop: function () { running = false; },
      resize: resize,
      setStage: function (s, glide) { stageTo = s; if (!glide || opt.still) stage = s; resize(); },        // glide: move there softly
      highlight: function (i) { hot = i; },
      open: function (i, done) {
        hot = -1; intro = 1;
        if (opened < 0) { opened = i; openT = 0; openDone = done; stay = false; next = null; return; }
        if (!stay) return;
        if (opened === i && !next) { stay = false; stood = 0; openDone = done; } else next = { i: i, done: done, stay: false };      // from the overview into the 360° view
      },
      // For the overview: open a floor and stay in front of it; room: { x, z, r } is where the camera goes and what lights up
      show: function (i, room) {
        hot = -1; intro = 1;
        if (room) { aim.want = 1; aim.tx = room.x; aim.tz = room.z; aim.tr = room.r || .9; } else aim.want = 0;
        view.zoomTo = 1; view.tx = view.ty = 0;
        if (opened === i) { if (next) next = null; stay = true; return; }
        if (opened < 0) { opened = i; openT = 0; openDone = null; stay = true; next = null; } else next = { i: i, stay: true };
        homeward();
      },
      close: function () { aim.want = 0; if (opened >= 0) next = { i: -1, stay: false }; homeward(); },
      free: function (on) { view.free = on; if (!on) homeward(); },                      // free: zoom and pan are allowed and the building stays the way the visitor turned it
      zoom: function (k) { if (!view.free) return; if (k) zoomAt(k); else homeward(); },     // 0: back to the first view
      shown: function () { return next ? next.i : opened; },
      // where a point on the floor of a storey is on the screen: [x, y], and how far that storey is open
      spot: function (i, x, z, up) { var p = parts[i]; if (!cam.VP) return null; var q = project([x + p.x, p.y + (i === 1 ? POD : .12) + (up || 0), z + p.z]); q[2] = opened === i && !next ? openT : 0; return q; },
      reset: function () { opened = -1; openT = 0; openDone = null; hot = -1; stay = false; next = null; aim.want = aim.on = 0; sideNow = 0; upNow = -.05; orbit.dy = orbit.dp = 0; view.zoom = view.zoomTo = 1; view.px = view.py = view.tx = view.ty = 0; view.home = false; fresh = 8; },
      // right-most point of a floor on the screen, for the line to its button
      anchor: function (i, side) {
        var p = parts[i], best = null;
        if (!cam.VP) return null;
        (i ? [[XL, ZS], [XR, ZS], [XR, ZB], [XL, ZB]] : [[-6.95, 6.12], [7.25, 6.12]]).forEach(function (c) {
          var q = project([c[0] + p.x, p.y + p.h * .5, c[1] + p.z]);
          if (!best || (side < 0 ? q[0] < best[0] : q[0] > best[0])) best = q;
        });
        return best;
      },
      ready: function () { return intro >= .55; },
      // Day or night. While the building is on the screen the old picture stays in front and fades away over the new one.
      setDay: function (on) {
        on = on ? 1 : 0;
        if (on === day) return api;
        if (running && !opt.still && cam.VP && canvas.parentNode) {
          render();
          var old = document.createElement('canvas'), k = Math.min(1, 1600 / fw); old.width = Math.round(fw * k); old.height = Math.round(fh * k);
          old.getContext('2d').drawImage(canvas, 0, 0, old.width, old.height);
          old.className = 'k-building k-was'; canvas.parentNode.insertBefore(old, canvas.nextSibling);
          old.getBoundingClientRect(); requestAnimationFrame(function () { requestAnimationFrame(function () { old.classList.add('gone'); }); }); setTimeout(function () { old.remove(); }, 1300);
        }
        day = on; paintSky(); fresh = 8;
        return api;
      },
      isDay: function () { return !!day; },
      info: function () { return { quality: quality, ms: slow, hdr: hdr, size: [pw, ph], canvas: [fw, fh], shade: !!depthOk, weak: weak, moving: fast }; }
    };
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); running = false; fire('lost'); });
    return api;
  }

  window.Building3D = { create: create, build: build };
})();
