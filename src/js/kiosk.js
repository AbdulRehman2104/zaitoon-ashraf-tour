/*
 * Kiosk mode - for the touch screen at the main gate (also works with a mouse and on phones).
 * Turned on by `kiosk: { ... }` in tour-data.js. You normally do NOT need to edit this file.
 *
 *  - Home screen: a 3D model of the building; every floor is tied to its button by a line.
 *    Choosing a floor slides it out of the building, then the camera lands inside the first room.
 *  - While walking: floors and places on the left, cards about the place on the right,
 *    view compass, guided tour. On small screens a bar at the bottom opens both sides.
 *  - Goes back to the home screen by itself when nobody touches it for a while
 */
(function () {
  'use strict';

  var app = window.TourApp;
  if (!app || !app.data || !app.data.kiosk) return;

  var $ = function (id) { return document.getElementById(id); };
  var DATA = app.data, K = DATA.kiosk, viewer = app.viewer, body = document.body;
  var floors = DATA.parks;
  var IDLE_MS = (K.idleSeconds || 120) * 1000;
  var STILL = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var atHome = false, leaving = false, lastTouch = Date.now(), currentFloor = null, hintShown = false;
  var NS = 'http://www.w3.org/2000/svg';

  function floorOf(sceneId) { var info = app.sceneInfo(sceneId); return info ? info.park : null; }
  function liftLabel(f, i) { return f.lift || String(i); }
  var MARKS = { gate: 'M2.5 20.5h19M4.5 20.5V9L12 4l7.5 5v11.5M9 20.5v-7h6v7' };      // a floor with mark: "gate" shows this sign instead of a letter
  function mark(box, f, i) {
    box.textContent = MARKS[f.mark] ? '' : liftLabel(f, i);
    if (MARKS[f.mark]) svg('path', { d: MARKS[f.mark] }, svg('svg', { viewBox: '0 0 24 24', 'class': 'k-mark', 'aria-hidden': 'true' }, box));
    return box;
  }
  function thumbOf(scene) {
    if (scene.thumb) return scene.thumb;
    var i = scene.image.lastIndexOf('/');
    return scene.image.slice(0, i + 1) + 'thumbs/' + scene.image.slice(i + 1);
  }
  function floorLine(f) { return f.name + (f.subtitle ? ' · ' + f.subtitle : ''); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function svg(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(e);
    return e;
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }

  if (DATA.accent === 'green') body.classList.add('accent-green');

  /* ------------------------------------------------------------------
   * 1. Home screen
   * ------------------------------------------------------------------ */
  (K.title || 'Virtual Tour').split(' ').forEach(function (w, i) {       // a word never breaks in the middle
    if (i) $('kTitle').appendChild(document.createTextNode(' '));
    $('kTitle').appendChild(el('span', null, w));
  });
  $('kSub').textContent = K.subtitle || '';
  if (DATA.logo) $('kLogo').src = DATA.logo; else $('kLogo').hidden = true;

  // One button per floor, top floor first like the board in a lobby
  var rows = [];                                            // by floor index
  floors.slice().reverse().forEach(function (f) {
    var i = floors.indexOf(f), has = f.scenes && f.scenes.length;
    var b = el('button', 'k-floor' + (has ? '' : ' soon'));
    b.type = 'button';
    if (!has) b.setAttribute('aria-disabled', 'true');
    b.appendChild(mark(el('span', 'k-floor-num'), f, i));
    var text = el('span', 'k-floor-text');
    text.appendChild(el('strong', null, f.name));
    if (f.subtitle) text.appendChild(el('span', 'k-floor-sub', f.subtitle));
    if (!has) text.appendChild(el('small', null, 'Coming soon'));
    else if (f.scenes.length > 1) text.appendChild(el('small', null, f.scenes.length + ' places in 360°'));
    b.appendChild(text);
    if (has) {
      var img = el('img', 'k-floor-img');
      img.alt = ''; img.src = thumbOf(f.scenes.filter(function (s) { return s.id === f.picture; })[0] || f.scenes[0]);
      img.onerror = function () { img.remove(); };
      b.appendChild(img);
    }
    b.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') focusFloor(i, true); });
    b.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') focusFloor(-1); });
    b.addEventListener('click', function () { chooseFloor(i); });
    $('kFloors').appendChild(b);
    rows[i] = b;
  });

  /* ---------- day and night ----------
   * One switch on the home screen (it changes the building) and one at the top while walking outside (it changes the photo:
   * night: "..." in tour-data.js says which one belongs to it). What the visitor chose goes along from one to the other. */
  var wish = null;                                           // true night, false day, null: nobody has touched the switch yet
  var dayOf = {}, cameFrom = null;                           // night photo -> its day photo; the place without a night photo we came from
  floors.forEach(function (f) { f.scenes.forEach(function (s) { if (s.night) dayOf[s.night] = s.id; }); });
  function homeNight() { return wish === null ? !body.classList.contains('k-no3d') : wish; }       // the building starts in the evening, the photo that stands in for it by day
  function wished(id) { var i = app.sceneInfo(id); return wish && i && i.scene.night ? i.scene.night : id; }
  function setSwitch(b, night) { b.setAttribute('aria-checked', night ? 'true' : 'false'); }
  [$('kHomeDay'), $('kDay')].forEach(function (b) {
    b.appendChild(el('i'));
    [['Day', 'M12 16.2a4.2 4.2 0 1 0 0-8.4 4.2 4.2 0 0 0 0 8.4zM12 2.8v2.2M12 19v2.2M2.8 12H5M19 12h2.2M5.5 5.5l1.6 1.6M16.9 16.9l1.6 1.6M18.5 5.5l-1.6 1.6M7.1 16.9l-1.6 1.6'], ['Night', 'M19.5 14.2A8 8 0 1 1 9.8 4.5a6.4 6.4 0 0 0 9.7 9.7z']].forEach(function (p) {
      var s = el('span');
      svg('path', { d: p[1] }, svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s));
      s.appendChild(el('b', null, p[0])); b.appendChild(s);
    });
  });
  function dressHome() {                                     // building, switch and text colours as they were chosen
    var n = homeNight();
    setSwitch($('kHomeDay'), n);
    body.classList.toggle('k-day', !n);
    if (building) building.setDay(!n);
    else if (atHome && body.classList.contains('k-no3d') && K.homeScene) app.go(wished(K.homeScene), { cut: true });
  }
  $('kHomeDay').addEventListener('click', function () { if (leaving) return; wish = !homeNight(); dressHome(); });
  $('kDay').addEventListener('click', function () {
    var id = app.currentScene(), s = app.sceneInfo(id).scene, to, same = true;
    wish = !dayOf[id];
    if (dayOf[id]) { to = cameFrom && cameFrom.night === id ? cameFrom.day : dayOf[id]; same = to === dayOf[id]; }
    else { to = s.night || s.nightNear; same = !!s.night; }
    cameFrom = !dayOf[id] && !same ? { night: to, day: id } : null;
    if (!to) return;
    app.stopAutoTour();
    setSwitch($('kDay'), wish);
    if (same) viewer.loadScene(to, viewer.getPitch(), viewer.getYaw(), viewer.getHfov());      // the same spot: keep looking the same way
    else viewer.loadScene(to);                               // a few steps away: fade over, no flight
  });
  function daySwitch(id) {                                   // only outside there are photos of both
    var s = app.sceneInfo(id).scene, b = $('kDay');
    b.hidden = !(s.night || s.nightNear || dayOf[id]);
    setSwitch(b, !!dayOf[id]);
    if (cameFrom && cameFrom.night !== id) cameFrom = null;
  }
  viewer.on('load', function (id) {                          // the other photo is fetched early, so the change is there at once
    var i = app.sceneInfo(id), to = i && (i.scene.night || dayOf[id]);
    if (to && !atHome && !app.isTouring() && viewer.preload) setTimeout(function () { if (app.currentScene() === id && !atHome) viewer.preload(to); }, 700);
  });

  /* ---------- the 3D building ---------- */
  var css = getComputedStyle(body);
  var building = null;
  var LITE = !!window.TOUR_LITE, rising = false;            // phones: the home screen is there at once, the building rises a moment later
  if (LITE) body.classList.add('k-lite', 'k-plain');
  var losses = 0, lostAt = 0, unfold = null;                            // unfold: what still has to happen when a floor is being opened
  function makeBuilding(again) {
    if (!window.Building3D || /[?&#]no3d\b/.test(location.search + location.hash)) { useBuilding(null); return; }
    var how = {
      floors: floors.map(function (f) { return { lit: f.scenes.length > 0 }; }),
      accent: css.getPropertyValue('--accent-3d') || '#2076ee',
      sign: K.buildingSign,                                  // the sign on the glass
      yaw: 28,                                               // seen from the right corner, as in the picture of the building
      day: !homeNight(),
      still: STILL,
      lite: LITE
    };
    if (!LITE && !again) {                                   // made in small steps behind the loading screen, so that screen keeps moving
      rising = true;
      window.Building3D.build($('kBuilding'), how, function () { return true; }, function (b) {
        rising = false;
        useBuilding(b);
        if (b && atHome) measureHome();
        if (!b && viewer.setPaused) viewer.setPaused(false);        // no 3D here: the photo is the background
        curtain();
      }, 24);
      return;
    }
    rising = true;
    body.classList.add('k-rises');
    var gone = false, canvas = $('kBuilding');
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); gone = true; });
    var mark = el('div', 'k-rising'), sign = document.querySelector('#boot svg');
    if (sign) mark.appendChild(sign.cloneNode(true));
    $('kStage').appendChild(mark);
    canvas.classList.add('waits');
    window.Building3D.build(canvas, how, function () { return atHome && !leaving && !document.querySelector('.boot:not(.done)') && !document.hidden; }, function (b) {
      rising = false;
      mark.classList.add('done'); setTimeout(function () { mark.remove(); }, 500);
      if (gone) { buildingLost(); return; }
      body.classList.remove('k-rises');
      useBuilding(b);
      if (b && atHome) { b.start(); measureHome(); }
    });
  }

  // Phones take the graphics memory away while the visitor is in another app: the building is made once more, on a new canvas
  function buildingLost() {
    if (building) building.stop();
    building = window.Kiosk ? window.Kiosk.building = null : null;
    $('kLines').classList.remove('show');
    if (unfold) unfold();
    if (Date.now() - lostAt > 60000) losses = 0;             // only losses shortly after one another count
    lostAt = Date.now();
    if (++losses > 4) { useBuilding(null); if (viewer.setPaused) viewer.setPaused(false); if (viewer.begin) viewer.begin(); return; }     // it keeps happening: the photo is the background
    var old = $('kBuilding');
    old.replaceWith(old.cloneNode(false));
    makeBuilding(true);
  }

  // Lines between the floors of the model and their buttons
  var lines = [];
  function drawLinesOnce() {
    if (lines.length) return;
    floors.forEach(function (f, i) {
      var g = svg('g', { 'class': 'k-line' + (f.scenes.length ? '' : ' soon') }, $('kLines'));
      lines[i] = { g: g, path: svg('path', {}, g), dot: svg('circle', { r: 5 }, g), tag: svg('g', { 'class': 'k-tag' }, g) };
      svg('circle', { r: 17 }, lines[i].tag);
      if (MARKS[f.mark]) svg('path', { 'class': 'k-tag-mark', d: MARKS[f.mark], transform: 'translate(-10 -10.5) scale(.833)' }, lines[i].tag);
      else svg('text', { 'text-anchor': 'middle', y: 6 }, lines[i].tag).textContent = liftLabel(f, i);
    });
  }
  var rowBox = [], upright = false, tagSize = 1;
  function measureHome(glide) {
    if (!building || !atHome) return;
    var r = $(over ? 'kOverStage' : 'kStage').getBoundingClientRect(), w = window.innerWidth, h = window.innerHeight;
    if (r.width) building.setStage({ x: (r.left + r.width / 2) / w, y: (r.top + r.height / 2) / h, w: r.width / w, h: r.height / h }, glide === true);
    var first = rows[0].getBoundingClientRect();
    upright = first.left < r.right - 40;                     // buttons are below the building, not beside it
    rowBox = rows.map(function (b) { var q = b.getBoundingClientRect(); return [q.left, q.top + q.height / 2]; });
    tagSize = clamp(r.height / 520, .62, 1.3);
    $('kLines').classList.toggle('tags', upright);
  }
  function drawLines() {
    if (!atHome) return;
    lines.forEach(function (l, i) {
      var a = building.anchor(i, upright ? -1 : 1);
      if (!a || !rowBox[i] || over) return;
      if (upright) { l.tag.setAttribute('transform', 'translate(' + Math.max(a[0] - 28 * tagSize, 20 * tagSize + 6).toFixed(1) + ' ' + a[1].toFixed(1) + ') scale(' + tagSize + ')'); return; }
      var x = rowBox[i][0] - 2, y = rowBox[i][1], bend = Math.max(a[0] + 14, x - 46);
      l.path.setAttribute('d', 'M' + a[0].toFixed(1) + ' ' + a[1].toFixed(1) + 'L' + bend.toFixed(1) + ' ' + y.toFixed(1) + 'L' + x.toFixed(1) + ' ' + y.toFixed(1));
      l.dot.setAttribute('cx', a[0].toFixed(1)); l.dot.setAttribute('cy', a[1].toFixed(1));
    });
    $('kLines').classList.toggle('show', !leaving && !over && building.ready());
  }

  // Highlighting a floor in the model, its line and its button together.
  // When nobody is touching the screen the floors take turns by themselves.
  var held = false, turn = floors.length;
  function focusFloor(i, hold) {
    held = !!hold;
    if (building) building.highlight(i);
    rows.forEach(function (b, n) { b.classList.toggle('hot', n === i); });
    lines.forEach(function (l, n) { l.g.classList.toggle('hot', n === i); });
  }
  setInterval(function () {
    if (!atHome || leaving || held || over || STILL || (building && !building.ready()) || Date.now() - lastTouch < 6000) return;
    turn = turn <= 0 ? floors.length - 1 : turn - 1;
    focusFloor(turn);
  }, 3200);

  function chooseFloor(i) {
    var f = floors[i];
    if (leaving) return;
    if (over) { if (floors[i].rooms && floors[i].rooms.length) showFloor(i); return; }
    focusFloor(i, false);
    if (!f.scenes.length) { toast(floorLine(f) + ': 360° photos are coming soon'); return; }
    enterFloor(f);
  }
  function useBuilding(b) {
    building = b;
    if (window.Kiosk) window.Kiosk.building = b;
    body.classList.toggle('k-no3d', !b);
    dressHome();
    if (!b) { if (LITE) { viewer.begin(); viewer.setPaused(false); } return; }             // no 3D on this phone: the photo is the background
    $('kBuilding').classList.remove('waits');
    drawLinesOnce();
    building.on('frame', drawLines);
    building.on('frame', placePins);
    building.on('pick', chooseFloor);
    building.on('hover', function (i) { if (!leaving) focusFloor(over && i >= 0 && !(floors[i].rooms || []).length ? -1 : i, i >= 0); });
    building.on('lost', buildingLost);
  }
  makeBuilding();
  window.addEventListener('resize', function () { if (building) building.resize(); measureHome(); });

  $('kWatch').addEventListener('click', function () {
    var first = floors.filter(function (f) { return f.scenes.length; })[0];
    if (first && !leaving) enterFloor(first, function () { app.startAutoTour(); });
  });
  var gateFloor = floors.filter(function (f) { return f.scenes.length; })[0];             // the first one: outside
  if (gateFloor) $('kGate').addEventListener('click', function () { if (!leaving) enterFloor(gateFloor, null, K.gateScene); });
  else $('kGate').hidden = true;

  /* ------------------------------------------------------------------
   * 1b. Building overview: numbers, every room by floor, and where it is
   * Everything comes from  rooms: [...]  in tour-data.js, nothing is counted by hand.
   * ------------------------------------------------------------------ */
  var over = false, overFloor = -1, overRoom = null, dirRows = [], pins = [], pinFloor = -1;
  var ALL = [];                                              // { room, floor: index, places: [...] }
  floors.forEach(function (f, i) { (f.rooms || []).forEach(function (r) { ALL.push({ room: r, floor: i, places: f.scenes.filter(function (s) { return s.room === r.id; }) }); }); });
  function sceneOf(id) { var i = app.sceneInfo(id); return i && i.scene; }
  function many(n, one, more) { return n + ' ' + (n === 1 ? one : more); }
  (function () {
    if (!ALL.length) { $('kOverBtn').hidden = true; return; }
    $('kOverSub').textContent = K.title || '';
    (K.stats || []).forEach(function (s) {
      var n = s.count === 'floors' ? floors.filter(function (f) { return f.lift; }).length : s.count === 'rooms' ? ALL.length : s.count === 'places' ? floors.reduce(function (a, f) { return a + f.scenes.length; }, 0) :
        ALL.filter(function (a) { return a.room.type === s.count; }).length;
      if (!n) return;                                        // nothing is shown that is not there
      var box = el('div', 'k-stat'); box.appendChild(el('b', null, String(n))); box.appendChild(el('span', null, n === 1 ? s.one : s.many)); $('kStats').appendChild(box);
    });
    floors.forEach(function (f, i) {
      if (!f.rooms || !f.rooms.length) return;
      var part = el('div', 'k-dir-floor'), head = el('button', 'k-dir-head'), text = el('span', 'k-dir-text');
      head.type = 'button'; head.appendChild(mark(el('span', 'k-dir-num'), f, i));
      text.appendChild(el('strong', null, f.name)); text.appendChild(el('small', null, many(f.rooms.length, 'space', 'spaces') + ' · ' + many(f.scenes.length, 'view', 'views') + ' in 360°'));
      head.appendChild(text); head.addEventListener('click', function () { showFloor(overFloor === i && !overRoom ? -1 : i); });
      part.appendChild(head); dirRows.push({ el: head, floor: i });
      ALL.filter(function (a) { return a.floor === i; }).forEach(function (a) {
        var b = el('button', 'k-dir-room'); b.type = 'button';
        b.appendChild(el('i')); b.appendChild(el('span', null, a.room.name)); b.appendChild(el('small', null, a.room.type));
        b.addEventListener('click', function () { showRoom(a); });
        part.appendChild(b); dirRows.push({ el: b, room: a });
      });
      $('kDir').appendChild(part);
    });
  })();
  function markRows() {
    dirRows.forEach(function (r) {
      var on = r.room ? r.room === overRoom : r.floor === overFloor;
      r.el.classList.toggle('on', on); r.el.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (on && (r.room || !overRoom)) {                     // keep the chosen row in sight, a floor together with its rooms
        var d = $('kDir'), a = (r.room ? r.el : r.el.parentNode).getBoundingClientRect(), b = d.getBoundingClientRect();
        if (a.top < b.top + 8 || a.bottom > b.bottom - 8) d.scrollTo({ top: d.scrollTop + a.top - b.top - (r.room ? (b.height - a.height) / 2 : 10), behavior: STILL ? 'auto' : 'smooth' });
      }
    });
    $('kOver').classList.toggle('has-room', !!overRoom);
  }
  function openOverview() {
    if (over || leaving || !ALL.length) return;
    over = true; overFloor = -1; overRoom = null;
    if (building) building.free(true);
    focusFloor(-1);
    $('home').classList.add('overview'); $('home').scrollTop = 0; $('kDir').scrollTop = 0;
    $('kOver').setAttribute('aria-hidden', 'false');
    fillCard(); markRows(); measureHome(true);
    $('kOverBack').focus({ preventScroll: true });
  }
  function closeOverview(now) {                              // now: the building does not have to go back first
    if (!over) return;
    over = false; overFloor = -1; overRoom = null;
    if (building) building.free(false);
    $('home').classList.remove('overview');
    $('kOver').setAttribute('aria-hidden', 'true');
    makePins(-1); fillCard(); markRows();
    if (building && !now) building.close();
    if (!now) { measureHome(true); turn = floors.length; focusFloor(-1); $('kOverBtn').focus({ preventScroll: true }); }
  }
  function showFloor(i) {                                    // -1: the whole building
    overFloor = i; overRoom = null;
    if (building) { if (i < 0) building.close(); else building.show(i); }
    makePins(i); fillCard(); markRows(); measureHome(true);
  }
  function showRoom(a) {
    if (leaving || !over) return;
    if (overRoom === a) { showFloor(a.floor); return; }
    overFloor = a.floor; overRoom = a;
    if (building) building.show(a.floor, { x: a.room.at[0], z: a.room.at[1], r: a.room.r });
    if (viewer.preload) viewer.preload(a.room.enter);        // at hand when the visitor goes in
    makePins(a.floor); fillCard(); markRows(); measureHome(true);
  }
  function fillCard() {
    var a = overRoom, card = $('kRoomCard'), V = $('kRoomViews');
    card.hidden = !a;
    if (!a) return;
    var f = floors[a.floor], s = sceneOf(a.room.enter);
    $('kRoomImg').src = thumbOf(s);
    $('kRoomType').textContent = f.name + ' · ' + a.room.type;
    $('kRoomName').textContent = a.room.name;
    $('kRoomText').textContent = a.room.text || '';
    V.textContent = '';
    if (a.places.length > 1) a.places.forEach(function (p) {
      var b = el('button', 'k-rview'), im = el('img'); b.type = 'button'; b.title = p.title; b.setAttribute('aria-label', 'Enter ' + p.title + ' in 360°');
      im.alt = ''; im.loading = 'lazy'; im.src = thumbOf(p); b.appendChild(im); b.appendChild(el('span', null, p.title));
      b.addEventListener('click', function () { enterFloor(f, null, p.id); }); V.appendChild(b);
    });
    V.scrollLeft = 0;
    card.classList.remove('in'); card.getBoundingClientRect(); card.classList.add('in');
  }
  // One pin per room of the opened floor, always above its place in the 3D building
  function makePins(i) {
    if (i !== pinFloor) {
      pinFloor = i; pins = []; $('kPins').textContent = '';
      ALL.filter(function (a) { return a.floor === i; }).forEach(function (a) {
        var b = el('button', 'k-pin'); b.type = 'button'; b.appendChild(el('span', null, a.room.name)); b.appendChild(el('i'));
        b.addEventListener('click', function () { showRoom(a); });
        $('kPins').appendChild(b); pins.push({ el: b, a: a });
      });
    }
    pins.forEach(function (p) { p.el.classList.toggle('on', p.a === overRoom); p.w = 0; });
  }
  function placePins() {
    if (!pins.length || !building) return;
    var boxes = [], at = pins.map(function (p) { return building.spot(p.a.floor, p.a.room.at[0], p.a.room.at[1], .1); });
    if (!at[0]) return;
    pins.forEach(function (p, n) { p.q = at[n]; if (!p.w) { p.w = p.el.firstChild.offsetWidth || 1; p.h = p.el.firstChild.offsetHeight; } });
    // the chosen room first, then from the back of the floor to the front
    pins.slice().sort(function (p, q) { return (q.a === overRoom) - (p.a === overRoom) || p.q[1] - q.q[1]; }).forEach(function (p) {
      var q = p.q, on = p.a === overRoom, show = !leaving && q[2] > .72, lift = 0, x = q[0], y = q[1];
      // no name on top of another name or on the point of another room: it stands higher instead
      var free = function () {
        return !boxes.some(function (b) { return Math.abs(b[0] - x) < (b[2] + p.w) / 2 + 6 && Math.abs(b[1] - (y - lift)) < p.h + 4; }) &&
          !pins.some(function (o) { return o !== p && Math.abs(o.q[0] - x) < p.w / 2 + 12 && Math.abs(o.q[1] - (y - p.h * 1.05 - lift)) < p.h / 2 + 11; });
      };
      if (p.w > 1) while (!free() && lift < 220) lift += 5;                 // width 1: phones show the point without a name
      if (p.w > 1) boxes.push([x, y - lift, p.w]);
      p.lift = p.lift == null ? lift : p.lift + (lift - p.lift) * .2;
      p.el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
      p.el.style.setProperty('--lift', p.lift.toFixed(1) + 'px');
      p.el.style.opacity = show ? (overRoom && !on ? .62 : 1) : 0;
      p.el.style.pointerEvents = show ? '' : 'none';
      p.el.style.zIndex = on ? 2 : 1;
    });
  }
  [['kZoomIn', 1.35], ['kZoomOut', 1 / 1.35], ['kZoomHome', 0]].forEach(function (z) { $(z[0]).addEventListener('click', function () { if (building) building.zoom(z[1]); }); });
  $('kOverBtn').addEventListener('click', openOverview);
  $('kOverBack').addEventListener('click', function () { closeOverview(); });
  $('kRoomX').addEventListener('click', function () { showFloor(overFloor); });
  $('kRoomGo').addEventListener('click', function () { if (overRoom && !leaving) enterFloor(floors[overRoom.floor], null, overRoom.room.enter); });
  document.addEventListener('keydown', function (e) {        // one step back each time: room, floor, overview
    if (e.key !== 'Escape' || !over || leaving) return;
    if (overRoom) showFloor(overFloor); else if (overFloor >= 0) showFloor(-1); else closeOverview();
  });

  // clock
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function tick() {
    var d = new Date(), h = d.getHours(), ap = h < 12 ? 'AM' : 'PM';
    $('kClock').innerHTML = '<b>' + (h % 12 || 12) + ':' + pad2(d.getMinutes()) + ' ' + ap + '</b><span>' + DAYS[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + '</span>';
  }
  tick(); setInterval(tick, 15000);

  // full-screen button (laptops); a kiosk started in full screen does not show it
  var fsBtn = $('kFull'), root = document.documentElement;
  var canFs = !!(root.requestFullscreen || root.webkitRequestFullscreen);
  function isFull() { return !!(document.fullscreenElement || document.webkitFullscreenElement) || (window.innerHeight >= screen.height - 2 && window.innerWidth >= screen.width - 2); }
  function syncFs() { fsBtn.hidden = !canFs || isFull(); }
  fsBtn.addEventListener('click', function () {
    var r = root.requestFullscreen ? root.requestFullscreen() : root.webkitRequestFullscreen();
    if (r && r.catch) r.catch(function () {});
  });
  document.addEventListener('fullscreenchange', syncFs);
  document.addEventListener('webkitfullscreenchange', syncFs);
  window.addEventListener('resize', syncFs);
  syncFs();

  function showHome() {
    if (atHome) return;
    closeOverview(true);
    atHome = true; leaving = false; trip++; goal = null;     // a floor we were on the way to is called off
    flashOff();
    app.stopAutoTour();
    app.closeInfo();
    body.classList.remove('k-leaving');
    body.classList.add('k-at-home');
    layout(true);
    $('home').scrollTop = 0;
    focusFloor(-1); turn = floors.length;
    var hs = K.homeScene;
    if (hs && app.sceneInfo(hs) && app.currentScene() !== hs && !body.classList.contains('k-no3d')) app.go(hs, { cut: true });
    app.setRotate(true);
    if (building) building.reset();
    dressHome();
    if (building) { building.start(); measureHome(); }
    if (building || rising) {
      setTimeout(function () { if (atHome && (building || rising) && viewer.setPaused) viewer.setPaused(true); }, 900);   // hidden behind the model
      floors.filter(function (f) { return f.scenes.length; }).slice(0, 2).forEach(function (f) { if (viewer.preload) setTimeout(function () { if (atHome) viewer.preload(wished(f.firstScene || f.scenes[0].id)); }, 2600); });
    }
  }
  function hideHome() {
    if (!atHome) return;
    atHome = false;
    if (viewer.setPaused) viewer.setPaused(false);
    body.classList.add('k-leaving');
    body.classList.remove('k-at-home');
    setTimeout(function () { body.classList.remove('k-leaving'); leaving = false; if (!atHome && building) building.stop(); }, 700);
  }

  /* ------------------------------------------------------------------
   * 2. Going to a floor
   * ------------------------------------------------------------------ */
  // The name of the floor covers the change. It stays until the new photo is there, so no black screen and no old place shows through
  var flashTimer, flashFrom = 0, flashFor = null;
  function flash(f, id) {
    flashFor = id;
    mark($('kFlashNum'), f, floors.indexOf(f));
    $('kFlashName').textContent = f.name;
    $('kFlashSub').textContent = f.subtitle || '';
    var logo = $('kFlashLogo');
    logo.hidden = !f.logo;
    if (f.logo && logo.getAttribute('src') !== f.logo) { logo.classList.remove('here'); logo.src = f.logo; }     // its white plate shows up together with the picture
    var box = $('kFlash');
    box.classList.remove('slow');
    box.classList.add('show');
    flashFrom = Date.now();
    clearTimeout(flashTimer);
    flashTimer = setTimeout(function () { box.classList.add('slow'); flashTimer = setTimeout(flashOff, 14000); }, 1300);
  }
  function flashOff() {
    var box = $('kFlash');
    if (!box.classList.contains('show')) return;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(function () { box.classList.remove('show'); }, Math.max(120, 1000 - (Date.now() - flashFrom)));
  }
  $('kFlashLogo').addEventListener('load', function () { this.classList.add('here'); });
  setTimeout(function () { floors.forEach(function (f) { if (f.logo) new Image().src = f.logo; }); }, 6000);        // at hand before it is needed
  viewer.on('load', function (id) { if (id === flashFor) flashOff(); });
  viewer.on('error', flashOff);

  function land(target, then) {
    if (viewer.covered) viewer.covered();                    // the home screen or the name of the floor is in front
    if (viewer.swoopTo) viewer.swoopTo(target, STILL ? 1 : 2600);
    else if (app.currentScene() !== target) app.go(target);
    updateFloorUI(target);
    if (then) setTimeout(then, 2900);
    else if (!hintShown) { hintShown = true; setTimeout(app.showHint, 3000); }
  }

  var goal = null;                                           // floor we are on the way to
  var trip = 0;                                              // newest floor that was asked for
  function enterFloor(f, then, place) {                      // place: go straight to this place of the floor
    if (!f.scenes.length) { toast(floorLine(f) + ': 360° photos are coming soon'); return; }
    var target = place || f.firstScene || f.scenes[0].id;
    if (!then) target = wished(target);                      // (the guided tour keeps its own order)
    if (atHome && building) {                                // the floor slides out, the camera flies in
      leaving = true;
      $('kLines').classList.remove('show');
      $('home').classList.add('opening');
      // The opened floor stays on the screen until its first photo is ready, so no other place shows through
      var wait = viewer.preload ? 2 : 1, step = function () {
        if (--wait) return;
        clearTimeout(late); unfold = null;
        hideHome();
        land(target, then);
        setTimeout(function () { $('home').classList.remove('opening'); closeOverview(true); }, 700);
      }, late = setTimeout(function () { if (wait > 0) { wait = 1; step(); } }, 12000);
      unfold = step;
      if (viewer.preload) viewer.preload(target, step);
      building.open(floors.indexOf(f), step);
      return;
    }
    hideHome();
    closeOverview(true);
    flash(f, target);
    var mine = ++trip, left = viewer.preload ? 2 : 1, arrive = function () { if (--left || mine !== trip) return; goal = null; if (!atHome) land(target, then); };
    goal = f;
    setTimeout(arrive, 420);                                 // the name covers the screen by then
    if (viewer.preload) viewer.preload(target, arrive);
  }

  /* ---------- floors: one small slab each ---------- */
  var lift = $('kLift');
  floors.forEach(function (f) {
    var i = floors.indexOf(f), b = el('button', 'k-lift-btn' + (f.scenes.length ? '' : ' empty'));
    b.type = 'button';
    b.setAttribute('data-floor', String(i));
    b.setAttribute('aria-label', floorLine(f));
    b.appendChild(mark(el('span', 'k-lift-num'), f, i));
    var s = svg('svg', { viewBox: '0 0 72 50', 'aria-hidden': 'true' }, b);
    svg('path', { 'class': 's-left', d: 'M4 21v9l32 16v-9z' }, s);
    svg('path', { 'class': 's-right', d: 'M68 21v9L36 46v-9z' }, s);
    svg('path', { 'class': 's-top', d: 'M36 5l32 16-32 16L4 21z' }, s);
    b.addEventListener('click', function () {
      if (!f.scenes.length) { toast(floorLine(f) + ': 360° photos are coming soon'); return; }
      if (f === (goal || currentFloor)) return;
      app.stopAutoTour();
      enterFloor(f);
    });
    lift.appendChild(b);
  });

  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }

  /* ------------------------------------------------------------------
   * 3. Both sides of the screen
   * ------------------------------------------------------------------ */
  var small = null;
  // Phones: both lists are closed when a place opens, so they are made after the landing, or at once when somebody opens them
  var listJob = null, listTimer = 0;
  function makeLists() {
    clearTimeout(listTimer);
    var job = listJob; listJob = null;
    if (job) job();
  }
  function panels(places, cards) {
    if (places || cards) makeLists();
    body.classList.toggle('k-places-open', places);
    body.classList.toggle('k-cards-open', cards);
    sidesMoved();
  }
  function isOpen(name) { return body.classList.contains(name); }
  // Large screens show both sides. Where there is little room they wait behind their buttons.
  function layout(reset) {
    var rem = parseFloat(getComputedStyle(root).fontSize) || 16, w = window.innerWidth / rem, h = window.innerHeight / rem, s = w < 56 || h < 35;
    body.classList.toggle('k-tall', h > w);
    if (s !== small) {
      small = s; reset = true;
      body.classList.toggle('k-small', s);
      if (s) [$('kSideShow'), lift, $('kCardsShow')].forEach(function (e) { $('kDock').appendChild(e); });
      else {
        $('kSide').insertBefore(lift, $('kSide').firstChild);
        body.querySelector('.k-home').before($('kSideShow'), $('kCardsShow'));
      }
      if (s) $('kClock').before($('kHomeDay')); else document.querySelector('.k-cta').appendChild($('kHomeDay'));      // little room: up beside the clock, signs only
    }
    if (reset) panels(!s, !s && (w >= 73 || h > w));
  }
  window.addEventListener('resize', function () { layout(); });
  $('kSideShow').addEventListener('click', function () { panels(!small || !isOpen('k-places-open'), small ? false : isOpen('k-cards-open')); });
  $('kCardsShow').addEventListener('click', function () { panels(small ? false : isOpen('k-places-open'), !small || !isOpen('k-cards-open')); });
  $('kSideHide').addEventListener('click', function () { panels(false, isOpen('k-cards-open')); });
  $('kCardsHide').addEventListener('click', function () { app.closeInfo(); panels(isOpen('k-places-open'), false); });
  document.addEventListener('pointerdown', function (e) {      // small screens: a touch on the photo closes them again
    if (small && !atHome && !(e.target.closest && e.target.closest('.k-side, .k-cards, .k-dock'))) panels(false, !$('infoCard').hidden);
  }, true);

  /* ---------- left: the places on this floor ---------- */
  var strip = $('kRooms');
  function buildRooms(f) {
    strip.innerHTML = '';
    f.scenes.forEach(function (scene) {
      var b = el('button', 'k-room');
      b.type = 'button';
      b.setAttribute('data-id', scene.id);
      var frame = el('span', 'k-room-img'), img = el('img');
      img.alt = ''; img.src = thumbOf(scene);
      img.onerror = function () { img.style.visibility = 'hidden'; };
      frame.appendChild(img);
      b.appendChild(frame);
      var text = el('span', 'k-room-text');
      text.appendChild(el('strong', null, scene.title || scene.id));
      text.appendChild(el('small', null, 'You are here'));
      b.appendChild(text);
      b.addEventListener('click', function () {
        if (strip.dragged) return;
        app.stopAutoTour();
        if (small) panels(false, false);
        if (app.currentScene() !== scene.id) app.go(scene.id);
      });
      strip.appendChild(b);
    });
    $('kCount').textContent = f.scenes.length + (f.scenes.length === 1 ? ' place' : ' places') + (f.mark ? ' outside' : ' on this floor');
    body.classList.toggle('k-one-room', f.scenes.length < 2);
  }
  (function () {                                             // dragging the list with a mouse (touch scrolls natively)
    var from = null;
    strip.addEventListener('pointerdown', function (e) { strip.dragged = false; if (e.pointerType === 'mouse') from = { y: e.clientY, s: strip.scrollTop }; });
    window.addEventListener('pointermove', function (e) {
      if (!from) return;
      if (Math.abs(e.clientY - from.y) > 6) strip.dragged = true;
      if (strip.dragged) strip.scrollTop = from.s - (e.clientY - from.y);
    });
    window.addEventListener('pointerup', function () { from = null; });
  })();

  /* ---------- right: cards about this place, standing one behind the other ---------- */
  var stack = $('kStack'), cards = [], openedFor = null, wasOpen = false;
  stack.appendChild($('infoCard'));                          // the full text of an info point opens in front of the others
  function layer(front) {
    cards.forEach(function (c, i) {
      var d = Math.abs(i - front);
      c.b.style.setProperty('--d', Math.min(d, 4));
      c.b.style.zIndex = 20 - d;
    });
  }
  function buildCards(sceneId) {
    cards.forEach(function (c) { c.b.remove(); });
    var info = app.sceneInfo(sceneId), spots = info.scene.hotspots || [];
    cards = spots.map(function (h, n) { return { h: h, n: n }; }).sort(function (a, b) { return (a.h.type === 'link') - (b.h.type === 'link') || a.n - b.n; });
    cards.forEach(function (c, i) {
      var h = c.h, link = h.type === 'link', look = app.signFor(h, sceneId), to = link && app.sceneInfo(h.then || h.to);
      var b = c.b = el('button', 'k-card' + (link ? '' : ' k-card-info'));
      b.type = 'button';
      b.style.setProperty('--i', i);
      var tile = el('span', 'k-card-icon');
      svg('path', { d: look.path }, svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, tile));
      b.appendChild(tile);
      var text = el('span', 'k-card-text');
      text.appendChild(el('strong', null, link ? h.label || (to ? to.scene.title : h.to) : h.title || 'Info'));
      text.appendChild(el('small', null, !link ? (h.text || '').replace(/\s*\n\s*/g, /·/.test(h.text) ? ', ' : ' · ') : !to ? '' : to.park !== info.park ? floorLine(to.park) : (h.label || to.scene.title) !== to.scene.title ? to.scene.title : to.park.mark ? 'Outside' : 'On this floor'));
      b.appendChild(text);
      b.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') { layer(i); light(c.n, true); } });
      b.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { layer(openedFor ? -1 : 0); light(c.n, false); } });
      b.addEventListener('click', function () {
        layer(i);
        if (!link) { app.openInfo(h); viewer.lookAt(clamp(h.pitch, -25, 25), h.yaw, viewer.getHfov(), 900); return; }
        app.stopAutoTour();
        if (small) panels(false, false);
        var spot = spotOf(c.n);
        if (spot && app.currentScene() === sceneId) spot.click();          // the same as touching it in the room
      });
      stack.appendChild(b);
    });
    layer(0);
    setTimeout(sidesMoved, 400);
  }
  function spotOf(n) { return document.querySelectorAll('.tv-hotspots > .tv-hotspot')[n]; }
  // Markers keep clear of the open sides: one that would slip under a side waits at its edge, one far behind it steps back.
  var covers = [];
  function box(list) {
    var b = null;
    list.forEach(function (e) { var q = e.getBoundingClientRect(); if (q.width) b = b ? [Math.min(b[0], q.left), Math.min(b[1], q.top), Math.max(b[2], q.right), Math.max(b[3], q.bottom)] : [q.left, q.top, q.right, q.bottom]; });
    return b;
  }
  function measureSides() {
    covers = [];
    if (atHome || small) { keepClear(); return; }
    var l = isOpen('k-places-open') && box([$('kSide')]), r = isOpen('k-cards-open') && box(Array.prototype.filter.call(stack.children, function (e) { return !e.hidden; }));
    if (l) covers.push({ b: l, side: -1 });
    if (r) covers.push({ b: r, side: 1, cards: true });
    var tools = box(document.querySelectorAll('.zoom-ctrl, .k-radar'));
    if (tools) covers.push({ b: tools, side: 1 });
    keepClear();
  }
  var sideTimer;
  function sidesMoved() { clearTimeout(sideTimer); sideTimer = setTimeout(measureSides, 620); }
  var gliding = 0, lastClear = 0;
  // Asking the browser where something stands is slow, and this runs on every picture while the view turns. So the shape of a
  // marker is measured once for each size it takes; where it stands comes from the viewer. In flight the markers are hidden.
  var signs = document.querySelector('.tv-hotspots'), ruler = null, sizeRound = 0;
  function newRuler() { ruler = null; sizeRound++; }
  window.addEventListener('resize', newRuler);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(newRuler);
  function keepClear() {
    if (signs && signs.classList.contains('tv-moving')) { cancelAnimationFrame(gliding); return; }
    if (!ruler) ruler = { rem: parseFloat(getComputedStyle(root).fontSize) || 16, W: window.innerWidth };
    var rem = ruler.rem, W = ruler.W, gap = 8, all = [], taken = [], round = sizeRound + (isOpen('planet') ? 'p' : '');
    var sides = isOpen('touring') ? [] : covers.filter(function (c) { return !(c.cards && isOpen('planet')); });
    // where every marker and its name stand by themselves (all reading first, then all writing)
    document.querySelectorAll('.tv-hotspots > .hs').forEach(function (s) {
      if (s.style.visibility !== 'visible') return;                                                      // not placed yet, or outside the picture
      var key = round + s.style.getPropertyValue('--size'), a = s.shape;
      if (!a || a.key !== key) {
        var o = s.querySelector('.hs-obj'), l = s.querySelector('.hs-label');
        if (!o || !l) return;
        var q = l.getBoundingClientRect(), hw = l.offsetWidth / 2;
        a = s.shape = { key: key, half: hw, h: l.offsetHeight, r: o.offsetWidth / 2, x: q.left + hw - (s.push || 0) - (s.nudge || 0) - s.atX, b: q.bottom - (s.rise || 0) - s.atY };
      }
      var half = a.half, h = a.h, r = a.r, x = a.x + s.atX, b = a.b + s.atY, y = b + 1.25 * rem + r;
      all.push({ s: s, half: half, h: h, r: r, b: b, x: x, y: y, push: 0, behind: false, floor: !/hs-(wall|info)/.test(s.className) });
    });
    // two markers on top of each other move apart, each by half of what is missing (and never far from their real spot)
    all.sort(function (m, n) { return m.x - n.x; });
    for (var turn = 0; turn < 3; turn++) all.forEach(function (m, i) {
      all.slice(i + 1).forEach(function (n) {
        var free = m.r + n.r + 6, dy = Math.abs(n.y - m.y), dx = n.x + n.push - m.x - m.push;
        if (dy >= free) return;
        var miss = Math.sqrt(free * free - dy * dy) - dx;
        if (miss > 0) { m.push = Math.max(-34, m.push - miss / 2); n.push = Math.min(34, n.push + miss / 2); }
      });
    });
    all.forEach(function (m) {
      var x = m.x + m.push, aside = 0;
      sides.forEach(function (c) {
        if (m.y + m.r < c.b[1] || m.b - m.h - 6 > c.b[3]) return;
        var into = c.side < 0 ? c.b[2] + m.r + 16 - x : x + m.r + 16 - c.b[0];                          // how far it reaches under this side
        if (into > m.r + 16 + 8.5 * rem) m.behind = true;
        else if (into > Math.abs(aside)) aside = -c.side * into;
      });
      m.x = x + aside; m.push += aside;
    });
    sides.forEach(function (c) { taken.push({ b: c.b }); });
    all.forEach(function (m) { if (!m.behind) taken.push({ b: [m.x - m.r, m.y - m.r, m.x + m.r, m.y + m.r], of: m }); });
    all.sort(function (m, n) { return m.y - n.y; });                                                      // the highest marker chooses first
    // a name stands above its marker; when something is in the way it slides aside, up to two lines higher, or under the marker (row 2)
    all.forEach(function (m) {
      m.nudge = m.rise = m.row = 0;
      if (m.behind) return;
      var best = Infinity, lim = (m.half + 8) * clamp(1 - Math.max(0, -m.x, m.x - W) / 50, 0, 1);
      [0, -(m.h + gap), 2 * m.r + 1.25 * rem + m.h + 12, -2 * (m.h + gap)].forEach(function (dy, row) {
        var top = m.b - m.h + dy, low = m.b + dy, tries = [0];
        var near = taken.filter(function (k) { return k.of !== m && k.b[1] < low + 3 && k.b[3] > top - 3; });
        if (m.x - m.half < 10) tries.push(10 + m.half - m.x);
        if (m.x + m.half > W - 10) tries.push(W - 10 - m.half - m.x);
        near.forEach(function (k) { tries.push(k.b[0] - gap - m.half - m.x, k.b[2] + gap + m.half - m.x); });
        tries.forEach(function (dx) {
          dx = clamp(dx, -lim, lim);
          var a = m.x + dx - m.half, z = m.x + dx + m.half, cost = Math.abs(dx) + [0, 34, m.floor ? 80 : 44, 76][row] - (row === m.s.row ? 40 : 0) + (m.s.row === row ? Math.min(40, Math.abs(dx - m.s.toNudge) * .35) : 0) + 6 * (Math.max(0, 10 - a) + Math.max(0, z - W + 10)) + (a < 2 || z > W - 2 ? 300 : 0);
          near.forEach(function (k) { var over = Math.min(z, k.b[2]) - Math.max(a, k.b[0]); if (over > -4) cost += 400 + 4 * over; });
          if (cost < best) { best = cost; m.nudge = dx; m.rise = dy; m.row = row; }
        });
      });
      taken.push({ b: [m.x + m.nudge - m.half, m.b - m.h + m.rise, m.x + m.nudge + m.half, m.b + m.rise] });
    });
    // names glide to their new spot; one that goes past its own marker fades over instead of crossing it
    var now = performance.now(), part = 1 - Math.exp(-Math.min(50, now - lastClear) / 70), moving = false;
    lastClear = now;
    all.forEach(function (m) {
      var s = m.s, fresh = STILL || m.behind || s.seen == null || now - s.seen > 200, over = !fresh && (m.row === 2) !== (s.row === 2);
      var n = m.nudge, u = m.rise;
      if (!fresh && !over) {
        n = s.nudge + (m.nudge - s.nudge) * part; u = s.rise + (m.rise - s.rise) * part;
        if (Math.abs(m.nudge - n) < .6 && Math.abs(m.rise - u) < .6) { n = m.nudge; u = m.rise; } else moving = true;
      }
      if (over) s.querySelector('.hs-label').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
      s.classList.toggle('behind', m.behind);
      if (s.push !== m.push) s.style.translate = m.push ? m.push.toFixed(1) + 'px 0' : '';
      if (s.nudge !== n) s.style.setProperty('--nudge', n.toFixed(1) + 'px');
      if (s.rise !== u) s.style.setProperty('--rise', u.toFixed(1) + 'px');
      s.push = m.push; s.nudge = n; s.rise = u; s.row = m.row; s.toNudge = m.nudge; s.seen = now;
    });
    cancelAnimationFrame(gliding);
    gliding = moving ? requestAnimationFrame(function () { if (!atHome) keepClear(); }) : 0;
  }
  window.addEventListener('resize', sidesMoved);
  stack.addEventListener('animationend', function (e) { if (e.target.parentNode === stack) measureSides(); });      // the cards have come to rest
  viewer.on('viewchange', function () { if (!atHome) keepClear(); });
  function light(n, on) { var s = spotOf(n); if (s) s.classList.toggle('near', on); }
  app.onInfo(function (h) {
    if (h) makeLists();
    if (h && !openedFor) wasOpen = isOpen('k-cards-open');
    openedFor = h;
    cards.forEach(function (c) { c.b.hidden = c.h === h; });
    layer(h ? -1 : 0);
    sidesMoved();
    if (h) { panels(small ? false : isOpen('k-places-open'), true); stack.scrollTop = 0; }
    else if (!wasOpen) panels(isOpen('k-places-open'), false);
  });

  /* ------------------------------------------------------------------
   * 4. View compass: where you are looking and where the arrows are
   * ------------------------------------------------------------------ */
  var cone = $('kRadarCone'), dots = $('kRadarDots');
  function buildRadar(sceneId) {
    dots.innerHTML = '';
    (app.sceneInfo(sceneId).scene.hotspots || []).forEach(function (h) {
      var a = h.yaw * Math.PI / 180, r = h.type === 'link' ? 44 : 26;
      svg('circle', { 'class': h.type === 'link' ? 'd-link' : 'd-info', cx: (60 + Math.sin(a) * r).toFixed(1), cy: (60 - Math.cos(a) * r).toFixed(1), r: h.type === 'link' ? 6 : 3.5 }, dots);
    });
  }
  /* The blur of the glass and the moving buttons cost a little on every picture. If this computer stays under about
     28 pictures a second while the view turns, the controls keep their look but stop blurring and moving. */
  var pace = { last: 0, ms: 16, n: 0 };
  function watchPace() {
    var now = performance.now(), gap = now - pace.last;
    pace.last = now;
    if (gap > 250 || document.hidden) return;                // the view stood still, or a photo was opening
    pace.ms += (gap - pace.ms) * .02;
    if (++pace.n > 150 && pace.ms > 36) { body.classList.add('k-plain', 'k-lite'); watchPace = function () {}; }
  }
  viewer.on('viewchange', function (yaw, pitch, hfov) {
    if (atHome) return;
    watchPace();
    var h = clamp(hfov, 30, 130) / 2 * Math.PI / 180, sx = Math.sin(h) * 56, cy = Math.cos(h) * 56;
    cone.setAttribute('d', 'M60 60L' + (60 - sx).toFixed(1) + ' ' + (60 - cy).toFixed(1) + 'A56 56 0 0 1 ' + (60 + sx).toFixed(1) + ' ' + (60 - cy).toFixed(1) + 'Z');
    cone.setAttribute('transform', 'rotate(' + yaw.toFixed(1) + ' 60 60)');
  });

  /* ------------------------------------------------------------------
   * 5. Keeping everything in step with the current place
   * ------------------------------------------------------------------ */
  var roomsOf = null;                                        // floor the list of places was made for
  function updateFloorUI(sceneId) {
    var f = floorOf(sceneId);
    if (!f) return;
    if (!goal && $('kFlash').classList.contains('show')) flashFor = sceneId;      // somebody moved on: wait for the place we are in now
    if (f !== currentFloor) {
      var walkedIn = currentFloor && !atHome && !leaving && !$('kFlash').classList.contains('show') && !body.classList.contains('k-leaving');
      currentFloor = f;
      lift.querySelectorAll('.k-lift-btn').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-floor') === String(floors.indexOf(f)));
      });
      if (walkedIn) { flash(f, sceneId); if (viewer.covered) viewer.covered(); }
    }
    listJob = function () {
      if (roomsOf !== f) { roomsOf = f; buildRooms(f); }
      strip.querySelectorAll('.k-room').forEach(function (b) {
        var on = b.getAttribute('data-id') === sceneId;
        b.classList.toggle('active', on);
        if (on) strip.scrollTo({ top: b.offsetTop + b.offsetHeight / 2 - strip.clientHeight / 2, behavior: STILL ? 'auto' : 'smooth' });
      });
      buildCards(sceneId);
    };
    clearTimeout(listTimer);
    if (LITE && small && !isOpen('k-places-open') && !isOpen('k-cards-open')) listTimer = setTimeout(makeLists, 3200); else makeLists();
    $('chipPark').textContent = floorLine(f);
    buildRadar(sceneId);
    daySwitch(sceneId);
  }

  // Guided tour: the controls step back, a caption and a progress bar take over
  app.onTourStop(function (sceneId, ms) {
    var info = app.sceneInfo(sceneId), bar = $('kTourBar');
    $('kTourFloor').textContent = floorLine(info.park);
    $('kTourName').textContent = info.scene.title;
    bar.innerHTML = '';
    var stops = app.tourStops(), here = info.park.scenes.filter(function (s) { return s.id === sceneId || stops.indexOf(s.id) >= 0; }), at = here.indexOf(info.scene);
    here.forEach(function (s, n) {
      var i = el('i', n < at ? 'done' : n === at ? 'now' : '');
      if (n === at) i.style.setProperty('--ms', ms + 'ms');
      bar.appendChild(i);
    });
  });

  viewer.on('scenechange', function (id) { updateFloorUI(id); });
  $('kHomeBtn').addEventListener('click', showHome);

  /* ---------- touch-screen safety ---------- */
  ['contextmenu', 'gesturestart', 'dragstart', 'dblclick'].forEach(function (ev) {
    document.addEventListener(ev, function (e) { e.preventDefault(); });
  });

  /* ---------- go back to the home screen when nobody uses it ---------- */
  function touched() { lastTouch = Date.now(); }
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (ev) {
    document.addEventListener(ev, touched, { capture: true, passive: true });
  });
  setInterval(function () {
    if (atHome && over && !leaving && Date.now() - lastTouch > IDLE_MS) closeOverview();
    if (atHome && wish !== null && !leaving && Date.now() - lastTouch > IDLE_MS) { wish = null; dressHome(); }
    if (atHome || app.isEditing()) return;
    var limit = app.isTouring() ? Math.max(IDLE_MS * 5, app.tourLength() + IDLE_MS) : IDLE_MS;       // a running guided tour may play longer
    if (Date.now() - lastTouch > limit) { wish = null; showHome(); }          // the next visitor starts afresh
  }, 1000);

  lastTouch = Date.now() - 4000;
  layout(true);
  if (!LITE || app.isEditing()) updateFloorUI(app.currentScene());      // phones: the lists are made when a floor is opened
  if (!app.isEditing()) showHome();

  // The loading screen goes when the building stands and there is room for the photos. The opening animation starts when the page is really on screen
  var boot = $('boot'), waits = 2;
  // The browser makes glass, buttons and pictures when they are first seen, which can hold it up for half a second. It does that
  // now, behind the loading screen, and not in the middle of the first flight into a room
  function rehearse(then) {
    if (LITE || !atHome) { then(); return; }
    body.classList.remove('k-at-home'); body.classList.add('k-rehearsal');
    var left = 6;
    (function next() {
      if (left--) { requestAnimationFrame(next); return; }
      body.classList.remove('k-rehearsal');
      if (atHome) body.classList.add('k-at-home');
      then();
    })();
  }
  function curtain() {
    if (--waits) return;
    if (boot) rehearse(raise); else if (building && atHome) building.start();
  }
  function raise() {
    if (building && atHome) building.start();
    requestAnimationFrame(function () { setTimeout(function () { boot.classList.add('done'); setTimeout(function () { boot.remove(); }, 600); }, 200); });
  }
  if (!rising || LITE) curtain();
  var patience = setTimeout(prepared, 4000);                 // the room for the photos is not worth a longer wait
  function prepared() { if (patience) { clearTimeout(patience); patience = 0; curtain(); } }
  if (viewer.prepared) viewer.prepared(prepared); else prepared();

  window.Kiosk = { showHome: showHome, enterFloor: enterFloor, overview: openOverview, floors: floors, building: building };
})();
