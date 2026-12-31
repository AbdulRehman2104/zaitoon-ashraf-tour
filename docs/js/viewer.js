/*
 * Saylani IT Tour Viewer — a small, dependency-free WebGL 360° viewer for
 * (with a CSS-3D fallback for computers where WebGL is off or missing)
 * equirectangular (2:1) photos, plus a "photo" mode for ordinary photos. Its API follows Pannellum's naming so the
 * tour code stays simple. You normally do NOT need to edit this file.
 *
 *   var v = TourViewer.viewer('panorama', { default: {...}, scenes: {...} });
 *   v.on('scenechange', fn) · v.loadScene(id) · v.walkTo(id) · v.getYaw() ...
 */
(function () {
  'use strict';

  var DEG = Math.PI / 180;

  // The view is drawn with one full-screen shader. Besides the normal 360° look it can
  //  - bend into a "little planet" (persp: 0 = normal, 1 = planet), and
  //  - move the camera through the room (off): the photo is laid on a simple room - floor,
  //    ceiling and walls - so stepping forward shows real parallax instead of a zoom.
  var VS1 = 'attribute vec2 a;varying vec2 v;void main(){v=a;gl_Position=vec4(a,0.0,1.0);}';
  var VS2 = '#version 300 es\nin vec2 a;out vec2 v;void main(){v=a;gl_Position=vec4(a,0.0,1.0);}';
  function fragSrc(gl2) {
    var TEX = gl2 ? 'texture' : 'texture2D';
    return (gl2 ? ['#version 300 es', 'precision highp float;', 'in vec2 v;out vec4 o;']
                : ['#ifdef GL_FRAGMENT_PRECISION_HIGH', 'precision highp float;', '#else', 'precision mediump float;', '#endif', 'varying vec2 v;']
    ).concat([
      'uniform sampler2D tex;uniform float yaw,pitch,fx,fy,alpha,mode,pfx,pfy,nadir,persp,lod;uniform vec3 off;uniform vec2 room;',
      gl2 ? 'uniform sampler2D hd;uniform float hdMix;' : '',
      'const float PI=3.141592653589793;',
      'vec2 uvOf(vec3 d){return vec2(atan(d.x,d.z)/(2.0*PI)+0.5,0.5-asin(clamp(d.y,-1.0,1.0))/PI);}',
      'void main(){',
      ' vec3 d=normalize(vec3(v.x*fx,v.y*fy,1.0));',
      ' if(persp>0.0){float b=persp*d.z;float t=b+sqrt(max(0.0,b*b-persp*persp+1.0));d=normalize(vec3(0.0,0.0,-persp)+t*d);}',
      ' float cp=cos(pitch),sp=sin(pitch);d=vec3(d.x,d.y*cp+d.z*sp,-d.y*sp+d.z*cp);',
      ' float cy=cos(yaw),sy=sin(yaw);d=vec3(d.x*cy+d.z*sy,d.y,-d.x*sy+d.z*cy);',
      ' if(mode>0.5){',
      '  vec4 q;if(d.z<0.001)q=vec4(0.02,0.03,0.06,alpha);',
      '  else q=vec4(' + TEX + '(tex,clamp(vec2(0.5+d.x/d.z/(2.0*pfx),0.5-d.y/d.z/(2.0*pfy)),0.0,1.0)).rgb,alpha);',
      '  ' + (gl2 ? 'o' : 'gl_FragColor') + '=q;return;',
      ' }',
      ' if(dot(off,off)>0.0){',
      '  float t=1.0e5;',
      '  if(d.y<-1.0e-4)t=(-1.0-off.y)/d.y;else if(d.y>1.0e-4)t=(room.y-off.y)/d.y;',
      '  float A=max(dot(d.xz,d.xz),1.0e-6),B=dot(d.xz,off.xz),C=dot(off.xz,off.xz)-room.x*room.x;',
      '  t=min(t,(-B+sqrt(max(0.0,B*B-A*C)))/A);',
      '  d=normalize(off+t*d);',
      ' }',
      ' vec2 uv=uvOf(d);',
      gl2 ? [
        ' vec2 alt=vec2(fract(uv.x+0.5),uv.y);',            // avoids a seam where the photo's edges meet
        ' vec2 dx1=dFdx(uv),dy1=dFdy(uv),dx2=dFdx(alt),dy2=dFdy(alt);',
        ' vec2 gx=vec2(abs(dx1.x)<abs(dx2.x)?dx1.x:dx2.x,dx1.y);',
        ' vec2 gy=vec2(abs(dy1.x)<abs(dy2.x)?dy1.x:dy2.x,dy1.y);',
        ' gx*=0.75;gy*=0.75;',                              // a little crisper than the exact size
        ' vec3 col=textureGrad(tex,uv,gx,gy).rgb;',
        // Full-size photo, from 60 degrees up to 60 degrees down
        ' if(hdMix>0.0){float hv=(uv.y-1.0/6.0)*1.5,m=hdMix*smoothstep(0.0,0.03,hv)*smoothstep(0.0,0.03,1.0-hv);',
        '  if(m>0.0)col=mix(col,textureGrad(hd,vec2(uv.x,hv),gx*vec2(1.0,1.5),gy*vec2(1.0,1.5)).rgb,m);}'].join('\n')
        : ' vec3 col=texture2D(tex,uv).rgb;',
      // Tripod removal: the spot straight below the camera is filled smoothly from the floor around it.
      ' if(nadir>0.0){float R=nadir,t=acos(clamp(-d.y,-1.0,1.0))/R;',
      '  if(t<1.0){vec2 h=t*normalize(vec2(d.x,d.z)+1.0e-6);vec3 acc=vec3(0.0);float ws=0.0;',
      '   for(int i=0;i<40;i++){float a=(float(i)+0.5)/40.0*2.0*PI-PI;vec2 q=vec2(sin(a),cos(a))-h;',
      '    float w=1.0/(dot(q,q)+0.015);',
      '    acc+=w*' + (gl2 ? 'textureLod(tex,vec2(a/(2.0*PI)+0.5,1.0-R*1.45/PI),lod)' : 'texture2D(tex,vec2(a/(2.0*PI)+0.5,1.0-R*1.45/PI))') + '.rgb;ws+=w;}',
      '   col=mix(acc/ws,col,smoothstep(0.78,1.0,t));}}',
      ' ' + (gl2 ? 'o' : 'gl_FragColor') + '=vec4(col,alpha);',
      '}'
    ]).join('\n');
  }

  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function normYaw(y) { y = ((y + 180) % 360 + 360) % 360 - 180; return y; }
  function ease(t) { return t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function easeCubic(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function easeIn(t) { return t * t; }
  function mix(a, b, t) { return a + (b - a) * t; }
  function now() { return performance.now(); }

  function viewer(container, config) {
    var el = typeof container === 'string' ? document.getElementById(container) : container;
    var defaults = config.default || {};
    var scenes = config.scenes || {};
    var listeners = {};
    var minHfov = defaults.minHfov || 40, maxHfov = defaults.maxHfov || 120;
    var fadeMs = defaults.sceneFadeDuration == null ? 800 : defaults.sceneFadeDuration;
    var walkFx = defaults.walkTransition !== false;
    var LITE = !!window.TOUR_LITE;            // phones: fewer pixels, little kept in memory, one thing at a time
    // the tripod straight below the camera is painted over with the floor around it
    var nadirRad = defaults.nadirPatch > 0 ? Math.min(defaults.nadirPatch, 40) * DEG : 0;

    // ---------- DOM ----------
    el.classList.add('tv-container');
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
    var canvas = document.createElement('canvas');
    canvas.className = 'tv-canvas';
    var layer = document.createElement('div');
    layer.className = 'tv-hotspots';
    var loader = document.createElement('div');
    loader.className = 'tv-loading';
    loader.innerHTML = '<span class="tv-spinner"></span><span>Loading…</span>';
    loader.hidden = true;
    var errBox = document.createElement('div');
    errBox.className = 'tv-error';
    errBox.hidden = true;
    el.appendChild(canvas); el.appendChild(layer); el.appendChild(loader); el.appendChild(errBox);

    function fire(name) {
      var args = Array.prototype.slice.call(arguments, 1);
      (listeners[name] || []).forEach(function (fn) { try { fn.apply(null, args); } catch (e) { console.error(e); } });
    }
    function showError(msg) { errBox.textContent = msg; errBox.hidden = false; loader.hidden = true; fire('error', msg); }

    // ---------- WebGL ----------
    var gl = null, isGL2 = false;
    var ctxOpts = { alpha: false, antialias: false, preserveDrawingBuffer: false, powerPreference: 'default' };
    if (!defaults.forceWebGL1) { try { gl = canvas.getContext('webgl2', ctxOpts); isGL2 = !!gl; } catch (e) { gl = null; } }
    if (!gl) { try { gl = canvas.getContext('webgl', ctxOpts) || canvas.getContext('experimental-webgl', ctxOpts); } catch (e) { gl = null; } }

    var api = {
      on: function (name, fn) { (listeners[name] = listeners[name] || []).push(fn); return api; },
      off: function (name, fn) { listeners[name] = (listeners[name] || []).filter(function (f) { return f !== fn; }); return api; }
    };
    // No WebGL (old graphics driver, GPU blocked, remote desktop...): draw a CSS 3D cube instead.
    var cssMode = !gl || !!defaults.forceCSS || /[?&#]css3d\b/.test(location.search + location.hash);
    if (cssMode) { gl = null; isGL2 = false; canvas.style.display = 'none'; el.classList.add('tv-cssmode'); }

    function compile(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    }
    var U = {}, maxTex = 0, aniso = null;
    function glStart() {
    var prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, isGL2 ? VS2 : VS1));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fragSrc(isGL2)));
    gl.bindAttribLocation(prog, 0, 'a');
    gl.linkProgram(prog);
    gl.useProgram(prog);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    ['tex', 'yaw', 'pitch', 'fx', 'fy', 'alpha', 'mode', 'pfx', 'pfy', 'nadir', 'persp', 'lod', 'off', 'room', 'hd', 'hdMix'].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
    gl.uniform1i(U.tex, 0); gl.uniform1i(U.hd, 1);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    aniso = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
    }
    if (gl) glStart();

    // ---------- photos go to the graphics card in small parts ----------
    // Handing over a whole photo at once, or making room for one while the view is moving, stops the picture for up to half a
    // second. So room for the photos is made while the tour loads and used again and again, and a photo is unpacked in the
    // background and handed over strip by strip, a little in every picture. (makeTexture below does it at once, for old browsers.)
    var PLAIN = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };      // the photos have no transparency and no colour profile
    var PART = 524288;                                       // pixels handed over in one go
    var free = [];                                           // rooms on the graphics card that are not in use
    function newRoom(w, h) {
      var t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log(Math.max(w, h)) / Math.LN2) + 1, gl.RGBA8, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      t._w = w; t._h = h;
      return t;
    }
    function strip(src, x, y, w, from, rows) {               // some rows of a picture, to their place in the texture that is bound
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, from);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y + from, w, rows, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    }
    // The first use of new memory is what takes time: fill it once with nothing, part by part, while the loading screen is up
    function warm(t, cols, w, h) {                           // cols: rooms for the full-size photo are filled piece by piece, as later
      var c = gl, rows = Math.min(h, Math.floor(PART / w)), empty = new Uint8Array(w * rows * 4), x = 0, y = 0;
      return function () {                                   // one part; true when all of it is done
        if (lost || gl !== c) return true;
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, x * w, y, w, Math.min(rows, h - y), gl.RGBA, gl.UNSIGNED_BYTE, empty);
        if ((x += 1) >= cols) { x = 0; y += rows; }
        if (y < h) return false;
        gl.generateMipmap(gl.TEXTURE_2D);
        return true;
      };
    }

    function makeTexture(img) {
      var src = img, w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
      if (w > maxTex) {                      // too big for this device: scale down first
        var c = document.createElement('canvas');
        c.width = maxTex; c.height = Math.round(maxTex * h / w);
        var cx = c.getContext('2d');
        cx.imageSmoothingQuality = 'high';
        cx.drawImage(img, 0, 0, c.width, c.height);
        src = c;
      }
      var t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src);
      if (isGL2) {
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      } else {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      t._w = src.width || w;
      return t;
    }

    // ---------- when the device takes the graphics memory away ----------
    // Phones do this when the visitor was in another app for a while. The view waits, starts again by itself and
    // stands where it stood. If the device does not give the memory back, a new drawing surface takes its place.
    var lost = false, waiting = [], lostTimer = 0;
    function whenReady(fn) { if (lost) waiting.push(fn); else fn(); }
    function watchCanvas(c) {
      c.addEventListener('webglcontextlost', function (e) { e.preventDefault(); if (c === canvas) glLost(); });
      c.addEventListener('webglcontextrestored', function () { if (c === canvas && lost) glBack(); });
    }
    if (gl) watchCanvas(canvas);
    function glLost() {
      if (lost) return;
      lost = true;
      textures = {}; texOrder = []; free = []; hd.tex = null; hdDrop();
      prev = null; fading = false;
      canvas.style.visibility = 'hidden';
      moving = true; layer.classList.add('tv-moving');
      clearTimeout(loaderTimer); loaderTimer = setTimeout(function () { loader.hidden = false; }, 250);
      var waited = 0;
      clearInterval(lostTimer);
      lostTimer = setInterval(function () {
        if (document.hidden) { waited = 0; return; }
        if (++waited < 3) return;
        waited = -8;                                         // still nothing: try once more in a few seconds
        var c = canvas.cloneNode(false), g = null;
        try { g = c.getContext(isGL2 ? 'webgl2' : 'webgl', ctxOpts); } catch (err) { g = null; }
        if (!g || g.isContextLost()) { showError('The 360° view stopped. Please open this page again.'); return; }
        el.replaceChild(c, canvas); canvas = c; gl = g;
        watchCanvas(c); glBack();
      }, 500);
    }
    function glBack() {
      clearInterval(lostTimer);
      try { glStart(); } catch (err) { return; }             // taken away again already
      lost = false;
      errBox.hidden = true; clearTimeout(loaderTimer); loader.hidden = true;
      canvas.style.visibility = '';
      resize();
      var w = waiting; waiting = [];
      w.forEach(function (fn) { fn(); });
      showAgain();
    }
    function showAgain() {                                   // the photo of the place we are in, once more
      if (lost || paused || !currentId || textures[currentId]) return;
      var id = currentId;
      need(id, function (e) {
        whenReady(function () {
          if (e.error || id !== currentId || textures[id]) return;
          if (!images[id]) { showAgain(); return; }
          pour(id, function () { dirty = true; });
        });
      });
    }

    // ---------- images & textures ----------
    var images = {};       // sceneId -> { img, ready, error, waiters }
    var textures = {};     // sceneId -> WebGLTexture (kept for the last few rooms)
    var texOrder = [];

    var WEB = !!(window.TOUR_HD && window.TOUR_HD.url);      // the photos are separate files on a website
    function getImage(id, cb) {
      var e = images[id];
      if (LITE && !e && textures[id]) { if (cb) cb({ ready: true }); return; }             // already on the graphics card
      if (!e) {
        e = images[id] = { ready: false, error: null, waiters: [] };
        var img = new Image();
        e.img = img;
        img.decoding = 'async';
        img.onload = function () {
          if (!cssMode) {                              // unpack the photo off-screen first, so nothing stutters later
            var ok = function () { if (!e.ready) { e.ready = true; flush(e); } };
            if (img.decode && !canPour(img)) img.decode().then(ok, ok); else ok();              // pour() unpacks it by itself
            return;
          }
          buildCube(id, img, function (cube) { e.cube = cube; e.ready = true; flush(e); });
        };
        img.onerror = function () { e.error = 'The photo "' + scenes[id].panorama + '" could not be loaded.'; flush(e); delete images[id]; };
        var src = scenes[id].panorama;
        var packed = (window.TOUR_PHOTOS || {})[src];
        if (packed) {
          img.src = packed;
        } else if (window.TOUR_PACKED) {               // one-file tour: this photo is still being read, it comes further down in the file
          var look = setInterval(function () {
            var data = (window.TOUR_PHOTOS || {})[src];
            if (data) { clearInterval(look); img.src = data; } else if (document.readyState === 'complete') { clearInterval(look); img.onerror(); }
          }, 100);
        } else if (/\.js(\?.*)?$/i.test(src)) {
          // Photo packed inside a .js file: works even when the tour is opened
          // straight from disk (file://), where browsers block 360° photos from .jpg files.
          var tag = document.createElement('script');
          tag.src = src;
          tag.onload = function () {
            var data = (window.TOUR_PHOTOS || {})[src];
            if (data) img.src = data; else img.onerror();
          };
          tag.onerror = function () { img.onerror(); };
          document.head.appendChild(tag);
        } else {                                         // website: a weak connection gets two more chances before the visitor sees an error
          var failed = img.onerror, tries = 0;
          img.onerror = function () {
            if (++tries > 2) return failed();
            setTimeout(function () { img.src = src + (src.indexOf('?') < 0 ? '?' : '&') + 'try=' + tries; }, 900 * tries);
          };
          img.src = src;
        }
      }
      if (cb) { if (e.ready || e.error) cb(e); else e.waiters.push(cb); }
    }
    // The photo a visitor is waiting for: on the website everything else stops downloading until it is here
    var urgent = 0;
    function need(id, cb) {
      urgent++;
      getImage(id, function (e) { urgent--; if (cb) cb(e); });
      if (images[id] && images[id].img && !images[id].ready) images[id].img.fetchPriority = 'high';
    }
    function flush(e) { var w = e.waiters; e.waiters = []; w.forEach(function (fn) { fn(e); }); }
    function texFor(id) {
      if (textures[id]) {
        texOrder.splice(texOrder.indexOf(id), 1); texOrder.push(id);
        return textures[id];
      }
      keep(id, cssMode ? images[id].cube : makeTexture(images[id].img));
      tidy(cssMode ? 2 : 3);
      return textures[id];
    }
    function keep(id, t) {
      textures[id] = t;
      texOrder.push(id);
      if (LITE && !cssMode && scenes[id].type !== 'photo') delete images[id];              // the unpacked photo is not needed twice
    }
    function tidy(most) {                                    // give back the GPU memory of rooms visited long ago
      var spare = texOrder.filter(function (k) { return k !== currentId && !(prev && prev.id === k); });
      while (texOrder.length > most && spare.length) {
        var old = spare.shift(), t = textures[old];
        texOrder.splice(texOrder.indexOf(old), 1);
        delete textures[old];
        if (cssMode) { if (t.parentNode) t.parentNode.removeChild(t); delete images[old]; }
        else if (t._h && free.length < 2) free.push(t);      // the next photo goes there
        else gl.deleteTexture(t);
      }
    }
    // A photo that has been downloaded goes to the graphics card, a part of it in every picture; cb() when it is there
    var pouring = {};
    function canPour(img) { return !cssMode && isGL2 && !!window.createImageBitmap && !!window.fetch && img.naturalWidth <= maxTex; }
    // Out of the file the browser unpacks a photo in the background, out of an <img> it would hold up the page. (The file is there already; it comes from the browser's store.)
    function bitmapOf(img) {
      return fetch(img.currentSrc || img.src, { cache: 'force-cache' }).then(function (r) { if (!r.ok) throw 0; return r.blob(); }).then(function (b) { return createImageBitmap(b, PLAIN); })
        .catch(function () { return createImageBitmap(img, PLAIN); });
    }
    function pour(id, cb) {
      var e = images[id], img = e && e.img;
      if (textures[id] || !e || !e.ready || !canPour(img)) {
        if (e && e.ready && !lost) { try { texFor(id); } catch (err) { /* showScene reports it */ } }
        cb(); return;
      }
      if (pouring[id]) { pouring[id].push(cb); return; }
      var calls = pouring[id] = [cb], c = gl, w = img.naturalWidth, h = img.naturalHeight, rows = Math.max(1, Math.floor(PART / w)), y = 0, t = null;
      function end() { delete pouring[id]; calls.forEach(function (fn) { fn(); }); }
      bitmapOf(img).then(function (b) {
        (function part() {
          if (lost || gl !== c) {                            // the graphics memory was taken away: once more when it is back
            b.close(); delete pouring[id];
            if (!images[id]) images[id] = e;
            whenReady(function () { calls.forEach(function (fn) { pour(id, fn); }); });
            return;
          }
          if (!t) {
            tidy(2);                                         // whoever leaves makes room for the new one
            for (var i = 0; i < free.length && !t; i++) if (free[i]._w === w && free[i]._h === h) t = free.splice(i, 1)[0];
            t = t || newRoom(w, h);
          }
          gl.bindTexture(gl.TEXTURE_2D, t);
          strip(b, 0, 0, w, y, Math.min(rows, h - y));
          y += rows;
          if (y < h) { soon(part); return; }
          gl.generateMipmap(gl.TEXTURE_2D);
          b.close();
          keep(id, t);
          end();
        })();
      }).catch(function () { try { texFor(id); } catch (err) { /* showScene reports it */ } end(); });
    }
    function soon(fn) { if (document.hidden) setTimeout(fn, 0); else requestAnimationFrame(fn); }
    function preloadLinks(id) {
      if (cssMode) return;                                // CSS mode: keep memory low, build rooms on demand
      var next = (scenes[id].hotSpots || []).filter(function (h) { return h.sceneId && scenes[h.sceneId]; }).map(function (h) { return h.sceneId; });
      function step() {                                   // one after the other, so a place with many arrows does not choke the computer
        if (currentId !== id) return;
        if (WEB && (urgent || (LITE && hd.busy))) return setTimeout(step, 200);
        if (next.length) getImage(next.shift(), step);
      }
      if (!LITE) return step();
      // phones: only the two ways on nearest to the view, after the place itself is sharp; photos nobody walked to are forgotten
      var off = {}; scenes[id].hotSpots.forEach(function (h) { if (h.sceneId) off[h.sceneId] = Math.abs(normYaw(h.yaw - view.yaw)); });
      next = next.sort(function (a, b) { return off[a] - off[b]; }).slice(0, 2);
      Object.keys(images).forEach(function (k) { if (images[k].ready && k !== id && next.indexOf(k) < 0 && scenes[k].type !== 'photo') delete images[k]; });
      setTimeout(step, 2500);
    }

    // ---------- full-size photo ----------
    // Each place opens with its light photo. Once the visitor stands there, the full-size photo is laid over it:
    // it comes in small pieces, one per frame, so nothing stutters. Only one place at a time is kept like this.
    var HDINFO = window.TOUR_HD || null;      // { cols, rows, w, h } size of one piece; the pieces are in <script id="hd-..."> or, on the website, files below TOUR_HD.url
    var hd = { id: null, tex: null, mix: 0, run: 0, busy: false, look: 0, ok: isGL2 && !!HDINFO, w: 0, h: 0 };
    if (hd.ok) {
      var small = navigator.deviceMemory && navigator.deviceMemory <= (LITE ? 2 : 4);      // little memory: 8192 wide instead of 11904 (phones: 4096 instead of 5952)
      hd.w = Math.min(HDINFO.w, Math.floor(maxTex / HDINFO.cols), small ? 1024 : 1e9);
      hd.h = Math.round(HDINFO.h * hd.w / HDINFO.w);
    }
    function hdRoom() {
      hd.tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, hd.tex);
      gl.texStorage2D(gl.TEXTURE_2D, 5, gl.RGBA8, hd.w * HDINFO.cols, hd.h * HDINFO.rows);
      var full = gl.getError() === gl.OUT_OF_MEMORY;
      if (full) { gl.deleteTexture(hd.tex); hd.tex = null; hd.ok = false; }
      else {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      }
      gl.activeTexture(gl.TEXTURE0);
      return !full;
    }
    function hdDrop() { hd.run++; hd.id = null; hd.mix = 0; hd.busy = false; }
    function hdLoad(id) {
      var web = HDINFO.url && HDINFO.places.indexOf(id) >= 0;                          // website: the pieces are small files, fetched when needed
      var el = web ? null : document.getElementById('hd-' + id);
      if (!web && (!el || !(el.nextSibling || document.readyState !== 'loading'))) return;       // none, or still being read
      if (web && navigator.connection && navigator.connection.saveData) return;        // the visitor asked for less data
      hd.busy = true;
      var parts = web ? null : el.textContent.split(',');
      var run = ++hd.run, first = true, n = web ? HDINFO.cols * HDINFO.rows : parts.length, next = 0, left = n, ready = [];
      if (!hd.tex && !hdRoom()) { hd.busy = false; return; }
      function unpack() {                                    // a few pieces are unpacked at the same time, away from the screen's work
        if (run !== hd.run || next >= n) return;
        if (web && (urgent || paused)) { setTimeout(unpack, 200); return; }
        var i = next++;
        if (web) {
          fetch(HDINFO.url + id + '/' + Math.floor(i / HDINFO.cols) + (i % HDINFO.cols) + (HDINFO.ext || '.jpg') + (HDINFO.v || ''), { priority: 'low' }).then(function (a) { if (!a.ok) throw a.status; return a.blob(); }).then(function (b) { return show(i, b); })
            .catch(function () { if (run === hd.run) { hdDrop(); hd.look = now() + 15000; } });   // connection trouble: the light photo stays, try again later
          return;
        }
        var bin = atob(parts[i]), a = new Uint8Array(bin.length);
        for (var k = 0; k < a.length; k++) a[k] = bin.charCodeAt(k);
        show(i, new Blob([a], { type: 'image/jpeg' })).catch(function () { if (run === hd.run) { hdDrop(); hd.ok = false; } });          // the light photo stays
      }
      function show(i, blob) {
        var how = hd.w === HDINFO.w ? PLAIN : Object.assign({ resizeWidth: hd.w, resizeHeight: hd.h, resizeQuality: 'high' }, PLAIN);
        return createImageBitmap(blob, how).then(function (b) {
          if (run !== hd.run) { b.close(); return; }
          ready.push([i, b, 0]); setTimeout(unpack, 0);
        });
      }
      (function put() {
        if (run !== hd.run) { ready.forEach(function (r) { r[1].close(); }); return; }
        for (var other in pouring) { requestAnimationFrame(put); return; }      // the photo somebody is waiting for goes first
        if (fading) { requestAnimationFrame(put); return; }      // the place we leave still shows its own full-size photo
        if (first) { first = false; hd.id = null; hd.mix = 0; dirty = true; }
        var r = ready[0], rows = Math.max(1, Math.ceil(hd.h / Math.ceil(hd.w * hd.h / PART)));
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, hd.tex);
        if (r) {                                             // a part of a piece in every picture (r[2]: rows that are there already)
          strip(r[1], (r[0] % HDINFO.cols) * hd.w, Math.floor(r[0] / HDINFO.cols) * hd.h, hd.w, r[2], Math.min(rows, hd.h - r[2]));
          r[2] += rows;
          if (r[2] >= hd.h) { r[1].close(); ready.shift(); left--; }
        }
        if (!left) {
          gl.generateMipmap(gl.TEXTURE_2D); hd.id = id; hd.busy = false; hd.since = clock;
        }
        gl.activeTexture(gl.TEXTURE0);
        if (hd.busy) requestAnimationFrame(put);
      })();
      for (var j = 0; j < (LITE ? 2 : 5); j++) unpack();
    }
    // called on every frame: starts unpacking as soon as the place opens, then lets the sharp photo appear
    function hdStep(t) {
      if (!currentId) return;
      if (hd.id === currentId) {
        if (hd.mix < 1) { hd.mix = clamp((clock - hd.since) / 350, 0, 1); dirty = true; }
      } else if (!hd.busy && !busy && t > hd.look && !(LITE && (fading || (anim && anim.lock)))) {      // phones: not while flying
        hd.look = t + 250; hdLoad(currentId);
      }
    }

    // ---------- view state ----------
    var currentId = null, prev = null;        // prev = { id, yaw, pitch, hfov } while fading
    var view = { yaw: 0, pitch: 0, hfov: 100, d: 0, ox: 0, oz: 0 };   // d: 0 normal .. 1 little planet; ox/oz: step inside the room
    var planet = false, paused = false, moving = false;
    var fadeStart = 0, fading = false, zoomFrom = 0, zoomTo = 0;
    var anim = null;                          // { from, to, start, dur, done }
    var autoSpeed = defaults.autoRotate || 0, autoOn = !!autoSpeed;
    var inactivity = defaults.autoRotateInactivityDelay;
    var lastInteract = 0, interacting = false;
    var vel = { yaw: 0, pitch: 0 };
    var dirty = true, W = 1, H = 1;
    var clock = 0;                            // time for everything that moves: when the device is busy for a moment, movements wait instead of jumping
    var busy = false;                         // a scene change is in progress
    var trip = 0, queued = null;              // newest scene change; room tapped while still walking
    var limitAt = 0;                          // photo with a hidden part: -1 / 1 when the view is at its left / right end
    var flatDir = 1;                          // auto-pan direction for ordinary photos

    // Ordinary (non-360) photo: returns its projection, or null for a 360° photo
    function flatInfo(id) {
      var sc = scenes[id];
      if (!sc || sc.type !== 'photo') return null;
      var e = images[id];
      var ar = e && e.ready ? e.img.naturalHeight / e.img.naturalWidth : 9 / 16;
      var pfx = Math.tan((sc.photoHfov || 82) * DEG / 2), pfy = pfx * ar;
      return { pfx: pfx, pfy: pfy, hHalf: Math.atan(pfx) / DEG, vHalf: Math.atan(pfy) / DEG };
    }

    // Room size used when stepping forward, in camera heights: [wall distance, ceiling height]
    function roomOf(id) { return scenes[id] && scenes[id].outdoor ? [9, 40] : [3.6, 0.95]; }
    function fitHfov(h) { return W >= H ? h : Math.min(h, 76); }   // upright screens: narrower, so walls stay straight
    function closest() {                      // how far one may zoom in: less for a photo with little detail
      var c = currentId && scenes[currentId].closest;
      return c ? Math.max(minHfov, W >= H ? c : c * 0.64) : minHfov;
    }
    function planetHfov() { return 2 * Math.atan(1.95 * Math.max(1, W / H)) / DEG; }

    function fxfy() {
      var fx = Math.tan(view.hfov * DEG / 2);
      return [fx, fx / (W / H)];
    }
    function clampView() {
      var fi = currentId ? flatInfo(currentId) : null;
      if (!fi && (view.d > 0.001 || planet)) {
        view.hfov = clamp(view.hfov, 40, 166);
        view.pitch = clamp(view.pitch, -90, 90);
        view.yaw = normYaw(view.yaw);
        return 180;
      }
      if (!fi) {
        view.hfov = clamp(view.hfov, closest(), maxHfov);
        var half = Math.atan(fxfy()[1]) / DEG;
        view.pitch = clamp(view.pitch, -90 + half, 90 - half);
        view.yaw = normYaw(view.yaw);
        var lm = scenes[currentId] && scenes[currentId].limit;
        if (!lm) return 180;
        // this photo has a part that is not shown (the photographer): keep the screen's edges inside the rest
        view.pitch = Math.max(view.pitch, Math.min(0, half - 56));
        var lp = Math.abs(view.pitch) * DEG, lt = fxfy()[1], mid = (lm[0] + lm[1]) / 2;
        var side = Math.atan(fxfy()[0] / Math.max(0.2, Math.cos(lp) - lt * Math.sin(lp))) / DEG, room = Math.max(0, (lm[1] - lm[0]) / 2 - side);
        view.yaw = normYaw(mid + clamp(normYaw(view.yaw - mid), -room, room));
        limitAt = room > 0.05 && Math.abs(normYaw(view.yaw - mid)) >= room - 0.02 ? (normYaw(view.yaw - mid) > 0 ? 1 : -1) : 0;
        return room;
      }
      // keep the view inside the photo's edges
      var aspect = W / H;
      var maxH = Math.min(2 * fi.hHalf, 2 * Math.atan(fi.pfy * aspect) / DEG) * 0.98;
      view.hfov = clamp(view.hfov, maxH * 0.4, maxH);
      var vh = view.hfov / 2, tvv = Math.tan(vh * DEG) / aspect, vv = Math.atan(tvv) / DEG;
      var maxP = Math.max(0, (fi.vHalf - vv) * 0.9);
      view.pitch = clamp(view.pitch, -maxP, maxP);
      var ap = Math.abs(view.pitch) * DEG;
      var corner = Math.atan(Math.tan(vh * DEG) / Math.max(0.2, Math.cos(ap) - tvv * Math.sin(ap))) / DEG;
      var maxY = Math.max(0, fi.hHalf - corner);
      view.yaw = clamp(normYaw(view.yaw), -maxY, maxY);
      return maxY;
    }

    var sharp = LITE ? 1.75 : 2;                             // pixels per screen point; a phone that cannot keep up gets fewer (see keepPace)
    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, sharp);
      var cw = el.clientWidth || 1, ch = el.clientHeight || 1;
      W = cw; H = ch;
      var pw = Math.round(cw * dpr), ph = Math.round(ch * dpr);
      if (canvas.width !== pw) canvas.width = pw;
      if (canvas.height !== ph) canvas.height = ph;
      canvas.style.width = cw + 'px'; canvas.style.height = ch + 'px';
      if (gl && !lost) gl.viewport(0, 0, canvas.width, canvas.height);
      if (currentId) clampView();
      dirty = true;
      if (!paused) draw();                                   // setting the size empties the canvas: paint it again before the screen shows it
    }
    if (window.ResizeObserver) new ResizeObserver(resize).observe(el); else window.addEventListener('resize', resize);
    resize();

    function drawScene(tex, v, alpha, sid) {
      var fx = Math.tan(v.hfov * DEG / 2), fi = flatInfo(sid);
      gl.uniform1f(U.mode, fi ? 1 : 0);
      gl.uniform1f(U.pfx, fi ? fi.pfx : 1);
      gl.uniform1f(U.pfy, fi ? fi.pfy : 1);
      gl.uniform1f(U.nadir, fi ? 0 : nadirRad);
      gl.uniform1f(U.persp, fi ? 0 : v.d);
      gl.uniform3f(U.off, v.ox, 0, v.oz);
      var rm = roomOf(sid);
      gl.uniform2f(U.room, rm[0], rm[1]);
      gl.uniform1f(U.lod, Math.max(0, Math.log((tex._w || 4096) / 110) / Math.LN2));
      gl.bindTexture(gl.TEXTURE_2D, tex);
      if (isGL2) gl.uniform1f(U.hdMix, hd.id === sid ? hd.mix : 0);
      gl.uniform1f(U.yaw, v.yaw * DEG);
      gl.uniform1f(U.pitch, v.pitch * DEG);
      gl.uniform1f(U.fx, fx);
      gl.uniform1f(U.fy, fx / (W / H));
      gl.uniform1f(U.alpha, alpha);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }


    // ---------- CSS 3D fallback ----------
    // The photo is cut into the 6 faces of a cube (in small steps, so the screen stays responsive)
    // and the cube is turned with CSS 3D transforms. Works on any modern browser, no WebGL needed.
    var FACE = 1280, TILES = 8;
    var FACES = [   // [name, CSS transform of the face, direction of pixel (u right, v down) as x,y,z]
      ['f', '', function (u, v, o) { o[0] = u; o[1] = -v; o[2] = 1; }],
      ['r', 'rotateY(-90deg) ', function (u, v, o) { o[0] = 1; o[1] = -v; o[2] = -u; }],
      ['b', 'rotateY(180deg) ', function (u, v, o) { o[0] = -u; o[1] = -v; o[2] = -1; }],
      ['l', 'rotateY(90deg) ', function (u, v, o) { o[0] = -1; o[1] = -v; o[2] = u; }],
      ['u', 'rotateX(-90deg) ', function (u, v, o) { o[0] = u; o[1] = 1; o[2] = v; }],
      ['d', 'rotateX(90deg) ', function (u, v, o) { o[0] = u; o[1] = -1; o[2] = -v; }]
    ];
    function cubeShell() {
      var stage = document.createElement('div');
      stage.className = 'tv-css-stage';
      stage.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;visibility:hidden;';
      var cube = document.createElement('div');
      cube.className = 'tv-cube';
      cube.style.cssText = 'position:absolute;left:50%;top:50%;width:0;height:0;transform-style:preserve-3d;';
      stage.appendChild(cube);
      stage._cube = cube;
      return stage;
    }
    function buildCube(id, img, done) {
      var stage = cubeShell(), cube = stage._cube;
      var fi = flatInfo(id);
      if (fi) {                                   // ordinary photo: one flat picture in front of the camera
        var w = FACE * fi.pfx, h = FACE * fi.pfy, p = img.cloneNode();
        p.style.cssText = 'position:absolute;left:' + (-w / 2) + 'px;top:' + (-h / 2) + 'px;width:' + w + 'px;height:' + h + 'px;transform:translateZ(' + (-FACE / 2) + 'px);';
        cube.appendChild(p);
        done(stage); return;
      }
      var sw = Math.min(img.naturalWidth || 4096, 5120), sh = Math.round(sw / 2);
      var sc = document.createElement('canvas'); sc.width = sw; sc.height = sh;
      var scx = sc.getContext('2d');
      scx.drawImage(img, 0, 0, sw, sh);
      var src;
      try { src = scx.getImageData(0, 0, sw, sh).data; } catch (err) { src = null; }
      sc.width = sc.height = 1;
      var N = Math.min(FACE, Math.round(sw / 4)), half = FACE / 2, k = 0, dir = [0, 0, 0];
      var nadirAng = nadirRad, ring = [];
      if (nadirAng && src) {                      // floor colours around the tripod
        var ry = Math.min(sh - 1, Math.round((1 - nadirAng * 1.45 / Math.PI) * sh)), seg = sw / 40;
        for (var ri = 0; ri < 40; ri++) {
          var rr = 0, rg = 0, rb = 0, cnt = 0;
          for (var rx = Math.floor(ri * seg); rx < (ri + 1) * seg; rx += 4) { var rq = (ry * sw + rx) * 4; rr += src[rq]; rg += src[rq + 1]; rb += src[rq + 2]; cnt++; }
          var ra = (ri + .5) / 40 * 2 * Math.PI - Math.PI;
          ring.push([Math.sin(ra), Math.cos(ra), rr / cnt, rg / cnt, rb / cnt]);
        }
      }
      function step() {
        var f = FACES[k];
        var c = document.createElement('canvas'); c.width = c.height = N;
        var cx = c.getContext('2d');
        if (src) {
          var out = cx.createImageData(N, N), o = out.data, i, j, x, y, z, len, lon, lat, fx, fy, x0, y0, x1, y1, ax, ay, s00, s10, s01, s11, q, t, m, r, g, b;
          for (j = 0; j < N; j++) {
            for (i = 0; i < N; i++) {
              f[2]((i + .5) / N * 2 - 1, (j + .5) / N * 2 - 1, dir);
              x = dir[0]; y = dir[1]; z = dir[2]; len = Math.sqrt(x * x + y * y + z * z);
              lon = Math.atan2(x, z); lat = Math.asin(y / len);
              fx = (lon / (2 * Math.PI) + .5) * sw - .5; fy = (.5 - lat / Math.PI) * sh - .5;
              x0 = Math.floor(fx); y0 = Math.floor(fy); ax = fx - x0; ay = fy - y0;
              if (y0 < 0) { y0 = 0; ay = 0; } if (y0 > sh - 2) { y0 = sh - 2; ay = 1; }
              x1 = x0 + 1; if (x0 < 0) x0 += sw; if (x1 >= sw) x1 -= sw; if (x0 >= sw) x0 -= sw;
              s00 = (y0 * sw + x0) * 4; s10 = (y0 * sw + x1) * 4; s01 = s00 + sw * 4; s10 = s10; s11 = s10 + sw * 4;
              q = (j * N + i) * 4;
              r = (src[s00] * (1 - ax) + src[s10] * ax) * (1 - ay) + (src[s01] * (1 - ax) + src[s11] * ax) * ay;
              g = (src[s00 + 1] * (1 - ax) + src[s10 + 1] * ax) * (1 - ay) + (src[s01 + 1] * (1 - ax) + src[s11 + 1] * ax) * ay;
              b = (src[s00 + 2] * (1 - ax) + src[s10 + 2] * ax) * (1 - ay) + (src[s01 + 2] * (1 - ax) + src[s11 + 2] * ax) * ay;
              if (nadirAng && f[0] === 'd') {        // same tripod fill as the WebGL view
                t = Math.acos(Math.max(-1, Math.min(1, -y / len))) / nadirAng;
                if (t < 1) {
                  var hl = Math.sqrt(x * x + z * z) || 1, hx = t * x / hl, hz = t * z / hl, dr = 0, dg = 0, db = 0, ws = 0;
                  for (var ii = 0; ii < 40; ii++) {
                    var R = ring[ii], qx = R[0] - hx, qz = R[1] - hz, wq = 1 / (qx * qx + qz * qz + .015);
                    dr += R[2] * wq; dg += R[3] * wq; db += R[4] * wq; ws += wq;
                  }
                  dr /= ws; dg /= ws; db /= ws;
                  m = t < .78 ? 0 : (t - .78) / .22; m = m * m * (3 - 2 * m);
                  r = dr + (r - dr) * m; g = dg + (g - dg) * m; b = db + (b - db) * m;
                }
              }
              o[q] = r; o[q + 1] = g; o[q + 2] = b; o[q + 3] = 255;
            }
          }
          cx.putImageData(out, 0, 0);
        } else {
          cx.fillStyle = '#222'; cx.fillRect(0, 0, N, N);
        }
        // Each face is shown as TILES x TILES pieces: browsers can drop a whole CSS 3D element when part of it
        // is behind the viewer, so small pieces keep every visible part on screen.
        var ts = FACE / TILES, ns = N / TILES;
        for (var ty = 0; ty < TILES; ty++) {
          for (var tx = 0; tx < TILES; tx++) {
            var tc = document.createElement('canvas');
            tc.width = Math.ceil(ns); tc.height = Math.ceil(ns);
            tc.getContext('2d').drawImage(c, tx * ns, ty * ns, ns, ns, 0, 0, tc.width, tc.height);
            var left = -half + tx * ts, top = -half + ty * ts;
            // 1px overlap only between pieces of the same face (overlaps across faces make browsers drop pieces)
            tc.style.cssText = 'position:absolute;left:' + left + 'px;top:' + top + 'px;' +
              'width:' + (ts + (tx < TILES - 1 ? 1 : 0)) + 'px;height:' + (ts + (ty < TILES - 1 ? 1 : 0)) + 'px;' +
              'transform-origin:' + (-left) + 'px ' + (-top) + 'px;transform:' + f[1] + 'translateZ(' + (-half) + 'px);';
            cube.appendChild(tc);
          }
        }
        c.width = c.height = 1;
        k++;
        if (k < FACES.length) setTimeout(step, 0); else { src = null; done(stage); }
      }
      setTimeout(step, 0);
    }
    function placeCube(stage, v, alpha, z) {
      if (!stage.parentNode) el.insertBefore(stage, layer);
      var f = (W / 2) / Math.tan(v.hfov * DEG / 2);
      stage.style.perspective = f.toFixed(2) + 'px';
      stage._cube.style.transform = 'translateZ(' + f.toFixed(2) + 'px) rotateX(' + v.pitch.toFixed(3) + 'deg) rotateY(' + v.yaw.toFixed(3) + 'deg)';
      stage.style.opacity = alpha >= 1 ? '' : alpha.toFixed(3);
      stage.style.zIndex = z;
      stage.style.visibility = 'visible';
    }
    function cssDraw() {
      var showPrev = fading && prev && textures[prev.id] && prev.id !== currentId;
      Object.keys(textures).forEach(function (k) {
        if (k !== currentId && !(showPrev && k === prev.id)) textures[k].style.visibility = 'hidden';
      });
      if (showPrev) placeCube(textures[prev.id], prev, 1, 0);
      placeCube(textures[currentId], view, showPrev ? ease(clamp((clock - fadeStart) / Math.max(1, fadeMs), 0, 1)) : 1, 1);
    }

    // ---------- hotspots ----------
    var hsEls = [];
    function buildHotspots() {
      layer.innerHTML = '';
      hsEls = [];
      if (!moving && flying()) {                             // arriving by air: the new signs must not show up for a moment before the flight
        moving = true;
        layer.style.transition = 'none'; layer.classList.add('tv-moving'); layer.getBoundingClientRect(); layer.style.transition = '';
      }
      (scenes[currentId].hotSpots || []).forEach(function (hs) {
        var d = document.createElement('div');
        d.className = 'tv-hotspot ' + (hs.cssClass || 'tv-hotspot-default');
        if (hs.createTooltipFunc) hs.createTooltipFunc(d, hs.createTooltipArgs);
        else if (hs.text) d.title = hs.text;
        d.addEventListener('pointerdown', function (e) { e.stopPropagation(); if (hs.sceneId && scenes[hs.sceneId] && !cssMode && !lost) getImage(hs.sceneId, function (e) { if (!e.error && !lost) pour(hs.sceneId, function () {}); }); });      // a head start: the photo is on its way before the finger is up
        d.addEventListener('click', function (e) {
          e.stopPropagation();
          if (hs.sceneId) api.walkTo(hs.sceneId, hs);
          if (hs.clickHandlerFunc) hs.clickHandlerFunc(e, hs.clickHandlerArgs);
        });
        layer.appendChild(d);
        hsEls.push({ hs: hs, el: d, w: d.offsetWidth, h: d.offsetHeight });
      });
      dirty = true;
    }
    function project(yaw, pitch) {
      var p = pitch * DEG, y = (yaw - view.yaw) * DEG;
      var x = Math.cos(p) * Math.sin(y), yy = Math.sin(p), z = Math.cos(p) * Math.cos(y);
      var vp = view.pitch * DEG, cp = Math.cos(vp), sp = Math.sin(vp);
      var y2 = yy * cp - z * sp, z2 = yy * sp + z * cp, w = z2 + view.d;
      if (w <= 0.02 + view.d * 0.25) return null;
      var f = fxfy();
      return [W / 2 + (x / w) / f[0] * W / 2, H / 2 - (y2 / w) / f[1] * H / 2];
    }
    function flying() { return busy || !!(anim && anim.lock) || !!(view.ox || view.oz) || (view.d > 0.02 && view.d < 0.98); }
    function placeHotspots() {
      var focal = (W / 2) / fxfy()[0], hide = flying();
      if (hide !== moving) { moving = hide; layer.classList.toggle('tv-moving', hide); }
      hsEls.forEach(function (o) {
        // Floor markers lie flat on the floor: their tilt and size follow the real distance.
        if (o.focal !== focal || o.d !== view.d) {
          o.focal = focal; o.d = view.d;
          var ap = Math.max(6, Math.abs(o.hs.pitch)), size = clamp(0.62 * focal * Math.sin(ap * DEG), 64, 230);
          var tilt = (90 - clamp(ap, 24, 90)) * (1 - view.d);
          if (view.d > .5) size = 44;
          o.el.style.setProperty('--tilt', tilt.toFixed(1) + 'deg');
          o.el.style.setProperty('--size', size.toFixed(0) + 'px');
          o.el.style.setProperty('--lift', (size / 2 * Math.cos(tilt * DEG)).toFixed(0) + 'px');
        }
        var s = project(o.hs.yaw, o.hs.pitch);
        if (!o.w) { o.w = o.el.offsetWidth; o.h = o.el.offsetHeight; }
        if (!s || s[0] < -60 || s[0] > W + 60 || s[1] < -60 || s[1] > H + 60) { o.el.style.visibility = 'hidden'; return; }
        o.el.style.visibility = 'visible';
        o.el.atX = Math.round((s[0] - o.w / 2) * 10) / 10; o.el.atY = Math.round((s[1] - o.h / 2) * 10) / 10;
        o.el.style.transform = 'translate(' + o.el.atX + 'px,' + o.el.atY + 'px)';
      });
    }

    // ---------- main loop ----------
    var last = now(), pace = { ms: 16, n: 0, was: 0 };
    function keepPace(t) {                                   // phones: below about 26 pictures a second the view is drawn with fewer pixels (30 is normal for an iPhone that saves battery)
      var gap = t - pace.was; pace.was = t;
      if (gap > 200 || fading || hd.busy || sharp <= 1) return;
      pace.ms += (gap - pace.ms) * .06;
      if (++pace.n > 50 && pace.ms > 38) { sharp = Math.max(1, sharp * .76); pace.n = 0; pace.ms = 16; resize(); }
    }
    function draw() {
      if (!currentId || !textures[currentId] || lost) return false;
      dirty = false;
      if (cssMode) cssDraw(); else {
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        if (fading && prev && textures[prev.id]) {
          gl.disable(gl.BLEND);
          drawScene(textures[prev.id], prev, 1, prev.id);
          gl.enable(gl.BLEND);
          drawScene(textures[currentId], view, ease(clamp((clock - fadeStart) / Math.max(1, fadeMs), 0, 1)), currentId);
          gl.disable(gl.BLEND);
        } else {
          drawScene(textures[currentId], view, 1, currentId);
        }
      }
      placeHotspots();
      fire('viewchange', view.yaw, view.pitch, view.hfov);
      return true;
    }
    function frame() {
      requestAnimationFrame(frame);               // asked for first: one bad frame must never stop the picture for good
      var t = now(), dt = Math.min(64, t - last); last = t;
      var moved = false;
      if (paused || lost) return;
      clock += dt;
      if (anim) {
        var k = clamp((clock - anim.start) / anim.dur, 0, 1), e = (anim.ease || ease)(k), eo = (anim.easeStep || ease)(k);
        var A = anim.from, B = anim.to;
        view.yaw = A.yaw + (anim.turn != null ? anim.turn : normYaw(B.yaw - A.yaw)) * e;
        view.pitch = mix(A.pitch, B.pitch, e);
        view.hfov = mix(A.hfov, B.hfov, e);
        if (B.d != null) view.d = mix(A.d || 0, B.d, e);
        if (B.ox != null) { view.ox = mix(A.ox || 0, B.ox, eo); view.oz = mix(A.oz || 0, B.oz, eo); }
        moved = true;
        if (k >= 1) { var done = anim.done, was = anim; anim = null; if (was.lock) resumeDrag(); if (done) done(); }
      } else if (!interacting && (Math.abs(vel.yaw) > 0.001 || Math.abs(vel.pitch) > 0.001)) {
        view.yaw += vel.yaw * dt; view.pitch += vel.pitch * dt;
        var decay = Math.exp(-dt / 260);
        vel.yaw *= decay; vel.pitch *= decay;
        moved = true;
      } else if (autoOn && autoSpeed && !interacting && !busy && currentId) {
        if (t - lastInteract > (inactivity >= 0 ? inactivity : 6000)) {
          if (flatInfo(currentId)) {               // ordinary photo: pan slowly left and right
            view.yaw += flatDir * Math.abs(autoSpeed) * 0.7 * dt / 1000;
            var lim = clampView();
            if (lim > 0.05 && Math.abs(view.yaw) >= lim - 0.02) flatDir = view.yaw > 0 ? -1 : 1;
          } else if (scenes[currentId].limit) {    // part of the photo is not shown: turn back at its ends
            view.yaw += flatDir * Math.abs(autoSpeed) * dt / 1000;
            clampView();
            if (limitAt) flatDir = -limitAt;
          } else {
            view.yaw -= autoSpeed * dt / 1000;
          }
          moved = true;
        }
      }
      if ((view.ox || view.oz) && !(anim && anim.to.ox != null) && !busy) {         // arriving: glide to the camera's own spot
        var dk = Math.exp(-dt / 260);
        view.ox *= dk; view.oz *= dk;
        if (Math.abs(view.ox) + Math.abs(view.oz) < 0.004) view.ox = view.oz = 0;
        moved = true;
      }
      if (fading) {
        if (prev && prev.step) {                             // the room we leave keeps moving past us
          var ps = clamp((clock - fadeStart) / Math.max(1, fadeMs), 0, 1), pe = 1 - (1 - ps) * (1 - ps);
          prev.ox = mix(prev.step[0], prev.step[2], pe); prev.oz = mix(prev.step[1], prev.step[3], pe);
        }
        if (prev && prev.d > 0.5) prev.yaw = view.yaw + prev.lag;
        var f = clamp((clock - fadeStart) / Math.max(1, fadeMs), 0, 1);
        if (zoomFrom) view.hfov = zoomFrom + (zoomTo - zoomFrom) * ease(f);
        if (f >= 1) { fading = false; prev = null; zoomFrom = 0; }
        moved = true;
      }
      if (hd.ok) hdStep(t);
      if (moved) { clampView(); dirty = true; }
      if (dirty && draw() && LITE) keepPace(t);
    }
    requestAnimationFrame(frame);

    // ---------- scene loading ----------
    var loaderTimer = null;
    function showScene(id, opts) {
      opts = opts || {};
      var sc = scenes[id];
      if (!sc) return;
      var mine = ++trip;
      busy = true;
      errBox.hidden = true;
      clearTimeout(loaderTimer);
      loaderTimer = setTimeout(function () { loader.hidden = false; }, 600);
      dirty = true;
      need(id, function (e) { whenReady(function () { pour(id, function () {
        if (mine !== trip) return;                           // another room was chosen meanwhile
        clearTimeout(loaderTimer);
        loader.hidden = true;
        busy = false;
        if (e.error) { showError(e.error); return; }
        var hadScene = !!currentId && !!textures[currentId] && !covered;           // behind a cover the new place is there at once, without the old one shining through
        covered = false;
        if (hadScene) {
          prev = { id: currentId, yaw: view.yaw, pitch: view.pitch, hfov: view.hfov, d: view.d, ox: view.ox, oz: view.oz };
          if (view.ox || view.oz) prev.step = [view.ox, view.oz, view.ox * 1.6, view.oz * 1.6];
        }
        hd.look = WEB ? now() + 1000 : 0;                    // website: not for the photo behind the home screen, which is covered after 0.9 s
        if (hd.busy) { hd.run++; hd.busy = false; }                             // the photo we were loading is no longer needed
        currentId = id;
        try { texFor(id); } catch (err) { showError('This photo is too large for this device.'); return; }
        view.yaw = opts.yaw != null ? opts.yaw : (sc.yaw || 0);
        view.pitch = opts.pitch != null ? opts.pitch : (sc.pitch || 0);
        var targetHfov = fitHfov(opts.hfov != null ? opts.hfov : (sc.hfov || defaults.hfov || 100));
        if (flatInfo(id) && opts.hfov == null && sc.hfov == null) {   // ordinary photo: start slightly zoomed in
          view.hfov = 999; clampView(); targetHfov = view.hfov * 0.9;
        }
        view.hfov = targetHfov;
        view.d = 0; view.ox = view.oz = 0; setPlanet(false);
        anim = null; vel.yaw = vel.pitch = 0;
        if (opts.swoop && !cssMode && !flatInfo(id) && !sc.limit) {       // little planet -> land in the room
          var spin = opts.spin == null ? 150 : opts.spin, land = { yaw: view.yaw, pitch: view.pitch, hfov: view.hfov, d: 0 };
          view.yaw = land.yaw - spin; view.pitch = -90; view.hfov = planetHfov(); view.d = 1;
          if (prev) prev.lag = prev.yaw - view.yaw;
          anim = { from: { yaw: view.yaw, pitch: -90, hfov: view.hfov, d: 1 }, to: land, turn: spin, start: clock, dur: opts.swoop, ease: easeCubic, lock: true };
        } else if (opts.walk && !cssMode && !flatInfo(id)) { // walking: start a step behind the camera spot
          view.ox = -0.95 * Math.sin(view.yaw * DEG); view.oz = -0.95 * Math.cos(view.yaw * DEG);
          lookOn(id, prev && prev.id);
        }
        if (hadScene && fadeMs > 0) {
          fading = true; fadeStart = clock;
          if (opts.walk && cssMode) { zoomFrom = targetHfov * 0.72; zoomTo = targetHfov; view.hfov = zoomFrom; }
        } else { fading = false; prev = null; }
        clampView();
        if (dragStart) resumeDrag();
        buildHotspots();
        dirty = true;
        preloadLinks(id);
        fire('load', id, opts.via);
        if (queued) { var q = queued; queued = null; if (q !== id) setTimeout(function () { api.travelTo(q); }, 350); }
      }); }); });
    }

    // After walking in: if no way onward is in view, turn gently towards the next arrow
    // (or to the room's best view when this is the last room). Touching the screen stops it.
    function lookOn(id, cameFrom) {
      var sc = scenes[id], best = null, bd = 1e9;
      (sc.hotSpots || []).forEach(function (h) {
        if (!h.sceneId || h.sceneId === cameFrom) return;
        var d = Math.abs(normYaw(h.yaw - view.yaw));
        if (d < bd) { bd = d; best = h.yaw; }
      });
      if (best == null) { best = sc.yaw || 0; bd = Math.abs(normYaw(best - view.yaw)); }
      if (bd < 38) return;
      anim = { from: { yaw: view.yaw, pitch: view.pitch, hfov: view.hfov }, to: { yaw: best, pitch: sc.pitch || 0, hfov: view.hfov }, start: clock + 650, dur: 1100 + bd * 9 };
    }

    api.loadScene = function (id, pitch, yaw, hfov) {
      if (!scenes[id]) return api;
      anim = null; busy = false; queued = null; view.d = 0; view.ox = view.oz = 0;
      fire('scenechange', id);
      showScene(id, { pitch: pitch, yaw: yaw, hfov: hfov });
      return api;
    };

    // Land in a room from above (used when a floor is opened).
    var covered = false;
    api.covered = function () { covered = true; return api; };            // something hides the picture during the next change of place
    api.swoopTo = function (id, ms, spin) {
      if (!scenes[id]) return api;
      anim = null; busy = false; queued = null;
      fire('scenechange', id);
      showScene(id, { swoop: ms || 2600, spin: spin });
      return api;
    };
    // Go to any room: walk if it is next door, otherwise lift off, fly over and land there.
    api.travelTo = function (id) {
      if (!scenes[id]) return api;
      if (busy) { queued = id; return api; }                 // still walking: go there next
      if (id === currentId) return api;
      if (!currentId) return api.loadScene(id);
      var next = (scenes[currentId].hotSpots || []).filter(function (h) { return h.sceneId === id; })[0];
      if (next && !planet) return api.walkTo(id, next);
      if (cssMode || !walkFx || flatInfo(id) || flatInfo(currentId) || scenes[currentId].limit) return api.loadScene(id);
      busy = true; vel.yaw = vel.pitch = 0;
      fire('scenechange', id);
      ready(id, function () {
        anim = { from: { yaw: view.yaw, pitch: view.pitch, hfov: view.hfov, d: view.d }, to: { yaw: view.yaw, pitch: -90, hfov: planetHfov(), d: 1 },
                 turn: 50, start: clock, dur: planet ? 60 : 900, ease: easeCubic, lock: true,
                 done: function () { showScene(id, { swoop: 1700, spin: 70 }); } };
      });
      return api;
    };
    // Little-planet view on / off
    api.setPlanet = function (on) {
      if (cssMode || !currentId || flatInfo(currentId) || busy || on === planet || (on && scenes[currentId].limit)) return api;
      var sc = scenes[currentId];
      setPlanet(on); vel.yaw = vel.pitch = 0;
      anim = { from: { yaw: view.yaw, pitch: view.pitch, hfov: view.hfov, d: view.d },
               to: on ? { yaw: view.yaw, pitch: -90, hfov: planetHfov(), d: 1 } : { yaw: sc.yaw || 0, pitch: sc.pitch || 0, hfov: fitHfov(sc.hfov || 100), d: 0 },
               turn: on ? 60 : null, start: clock, dur: 1700, ease: easeCubic, lock: true };
      return api;
    };
    api.isPlanet = function () { return planet; };
    api.canPlanet = function () { return !cssMode; };
    api.isLimited = function (id) { var s = scenes[id || currentId]; return !!(s && s.limit); };
    api.setPaused = function (on) { if (paused && !on) { last = now(); dirty = true; if (!cssMode) setTimeout(showAgain, 0); } paused = on; return api; };
    api.preload = function (id, cb) { if (scenes[id]) (cb ? need : getImage)(id, function (e) { var end = cb || function () {}; if (!e.error && (cb || !LITE)) pour(id, end); else end(); }); return api; };
    function setPlanet(on) { if (planet !== on) { planet = on; fire('planet', on); } }
    // Photo downloaded, unpacked and on the graphics card, so the move itself runs smoothly
    function ready(id, cb) {
      var mine = ++trip;
      clearTimeout(loaderTimer);
      loaderTimer = setTimeout(function () { loader.hidden = false; }, 600);
      dirty = true;                                          // busy now: the signs step aside before the loading note appears
      need(id, function (e) { whenReady(function () { pour(id, function () {
        if (mine !== trip) return;                           // another room was chosen meanwhile
        clearTimeout(loaderTimer); loader.hidden = true;
        if (e.error) { busy = false; showError(e.error); return; }
        cb();
      }); }); });
    }

    // Walk towards a hotspot (zoom into the doorway), then cross-fade into the next room.
    api.walkTo = function (id, hs) {
      if (!scenes[id] || busy) return api;
      if (!hs) {
        currentId && (scenes[currentId].hotSpots || []).some(function (h) { if (h.sceneId === id) { hs = h; return true; } return false; });
      }
      fire('scenechange', id);
      if (hs && hs.then && scenes[hs.then]) getImage(hs.then);        // we walk straight on from there: fetch that photo already
      var go = function () { showScene(id, { pitch: hs && hs.targetPitch, yaw: hs && hs.targetYaw, hfov: hs && hs.targetHfov, walk: true, via: hs }); };
      if (!walkFx || !hs || !currentId) { go(); return api; }
      busy = true;
      vel.yaw = vel.pitch = 0;
      if (cssMode) {
        getImage(id);                                   // start loading straight away
        anim = {
          from: { yaw: view.yaw, pitch: view.pitch, hfov: view.hfov },
          to: { yaw: hs.yaw, pitch: clamp(hs.pitch * .6, -25, 25), hfov: Math.max(closest(), view.hfov * .6) },
          start: clock, dur: 520,
          done: function () { busy = false; go(); }
        };
        return api;
      }
      ready(id, function () {
        setPlanet(false);
        var a = hs.yaw * DEG, far = hs.pitch < -3 ? 1 / Math.tan(-hs.pitch * DEG) : 2;
        var step = clamp(far * .55, .55, 1.25), turn = Math.abs(normYaw(hs.yaw - view.yaw));
        anim = {
          from: { yaw: view.yaw, pitch: view.pitch, hfov: view.hfov, d: view.d, ox: view.ox, oz: view.oz },
          to: { yaw: hs.yaw, pitch: clamp(hs.pitch * .3, -10, 8), hfov: clamp(view.hfov, fitHfov(80), fitHfov(100)), d: 0, ox: Math.sin(a) * step, oz: Math.cos(a) * step },
          start: clock, dur: 760 + turn * 4, easeStep: easeIn, lock: true,
          done: function () { busy = false; go(); }
        };
      });
      return api;
    };

    // ---------- interaction ----------
    var pointers = {}, dragStart = null, pinchStart = null, samples = [];
    function noteInteraction() { lastInteract = now(); }
    function stopAnims() { if (anim && !busy && !anim.lock) anim = null; }
    function resumeDrag() {                               // a finger was already down while the camera was moving
      var ids = Object.keys(pointers);
      if (ids.length === 1) dragStart = { x: pointers[ids[0]].x, y: pointers[ids[0]].y, yaw: view.yaw, pitch: view.pitch };
    }

    el.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      interacting = true; stopAnims(); vel.yaw = vel.pitch = 0; noteInteraction();
      el.classList.add('tv-grabbing');
      var ids = Object.keys(pointers);
      if (ids.length === 1) {
        dragStart = { x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch };
        samples = [{ t: now(), yaw: view.yaw, pitch: view.pitch }];
      } else if (ids.length === 2) {
        var a = pointers[ids[0]], b = pointers[ids[1]];
        pinchStart = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, hfov: view.hfov };
        dragStart = null;
      }
      fire('interact');
    });
    el.addEventListener('pointermove', function (e) {
      if (!pointers[e.pointerId]) return;
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      var ids = Object.keys(pointers);
      if (ids.length >= 2 && pinchStart && !(anim && anim.lock)) {
        var a = pointers[ids[0]], b = pointers[ids[1]];
        view.hfov = pinchStart.hfov * pinchStart.d / (Math.hypot(a.x - b.x, a.y - b.y) || 1);
      } else if (dragStart && !(anim && anim.lock)) {
        var degPerPx = view.hfov / W;
        view.yaw = dragStart.yaw - (e.clientX - dragStart.x) * degPerPx;
        view.pitch = dragStart.pitch + (e.clientY - dragStart.y) * degPerPx;
        samples.push({ t: now(), yaw: view.yaw, pitch: view.pitch });
        if (samples.length > 6) samples.shift();
      }
      clampView(); dirty = true; noteInteraction();
    });
    function endPointer(e) {
      if (!pointers[e.pointerId]) return;
      delete pointers[e.pointerId];
      var ids = Object.keys(pointers);
      if (ids.length === 0) {
        interacting = false;
        el.classList.remove('tv-grabbing');
        if (dragStart && samples.length > 1) {
          var s0 = samples[0], s1 = samples[samples.length - 1], dtm = s1.t - s0.t;
          if (dtm > 0 && now() - s1.t < 80) {
            vel.yaw = clamp(normYaw(s1.yaw - s0.yaw) / dtm, -0.6, 0.6);
            vel.pitch = clamp((s1.pitch - s0.pitch) / dtm, -0.4, 0.4);
          }
        }
        dragStart = null; pinchStart = null;
      } else if (ids.length === 1) {
        var p = pointers[ids[0]];
        dragStart = { x: p.x, y: p.y, yaw: view.yaw, pitch: view.pitch };
        pinchStart = null; samples = [];
      }
      noteInteraction();
    }
    el.addEventListener('pointerup', endPointer);
    el.addEventListener('pointercancel', endPointer);
    el.addEventListener('wheel', function (e) {
      e.preventDefault();
      if (anim && anim.lock) return;
      stopAnims();
      var dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      view.hfov *= Math.exp(dy * 0.0012);
      clampView(); dirty = true; noteInteraction(); fire('interact');
    }, { passive: false });
    el.addEventListener('keydown', function (e) {
      if (anim && anim.lock) return;
      var k = e.key, step = 5;
      if (k === 'ArrowLeft') view.yaw -= step; else if (k === 'ArrowRight') view.yaw += step;
      else if (k === 'ArrowUp') view.pitch += step; else if (k === 'ArrowDown') view.pitch -= step;
      else if (k === '+' || k === '=') view.hfov -= 8; else if (k === '-' || k === '_') view.hfov += 8;
      else return;
      e.preventDefault(); stopAnims(); clampView(); dirty = true; noteInteraction(); fire('interact');
    });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) dirty = true; });          // some phones hand back an empty canvas after another app
    window.addEventListener('pageshow', function () { dirty = true; });

    // ---------- public API ----------
    api.getScene = function () { return currentId || defaults.firstScene; };
    api.getYaw = function () { return normYaw(view.yaw); };
    api.getPitch = function () { return view.pitch; };
    api.getHfov = function () { return view.hfov; };
    api.hdInfo = function () { return { on: hd.ok, id: hd.id, mix: hd.mix, size: [hd.w * (HDINFO ? HDINFO.cols : 0), hd.h * (HDINFO ? HDINFO.rows : 0)] }; };
    api.isWebGL2 = function () { return isGL2; };
    api.renderer = function () { return cssMode ? 'css3d' : (isGL2 ? 'webgl2' : 'webgl'); };
    api.setYaw = function (y) { anim = null; view.yaw = y; clampView(); dirty = true; return api; };
    api.setPitch = function (p) { anim = null; view.pitch = p; clampView(); dirty = true; return api; };
    api.setHfov = function (h, ms) {
      if (anim && anim.lock) return api;
      if (ms) return api.lookAt(view.pitch, view.yaw, h, ms);
      anim = null; view.hfov = h; clampView(); dirty = true; return api;
    };
    api.lookAt = function (pitch, yaw, hfov, ms) {
      anim = { from: { yaw: view.yaw, pitch: view.pitch, hfov: view.hfov },
               to: { yaw: yaw == null ? view.yaw : view.yaw + normYaw(yaw - view.yaw), pitch: pitch == null ? view.pitch : pitch, hfov: clamp(hfov == null ? view.hfov : hfov, closest(), planet ? 166 : maxHfov) },
               start: clock, dur: ms || 600 };
      return api;
    };
    api.startAutoRotate = function (speed) { if (speed != null) autoSpeed = speed; if (!autoSpeed) autoSpeed = -2; autoOn = true; lastInteract = 0; return api; };
    api.stopAutoRotate = function () { autoOn = false; return api; };
    api.mouseEventToCoords = function (e) {
      var r = el.getBoundingClientRect();
      var f = fxfy();
      var nx = ((e.clientX - r.left) / r.width) * 2 - 1, ny = 1 - ((e.clientY - r.top) / r.height) * 2;
      var dx = nx * f[0], dy = ny * f[1], dz = 1, len = Math.hypot(dx, dy, dz);
      dx /= len; dy /= len; dz /= len;
      if (view.d) { var bb = view.d * dz, tt = bb + Math.sqrt(Math.max(0, bb * bb - view.d * view.d + 1)); dx *= tt; dy *= tt; dz = dz * tt - view.d; }
      var p = view.pitch * DEG, cp = Math.cos(p), sp = Math.sin(p);
      var y1 = dy * cp + dz * sp, z1 = -dy * sp + dz * cp;
      var yw = view.yaw * DEG, cy = Math.cos(yw), sy = Math.sin(yw);
      var x2 = dx * cy + z1 * sy, z2 = -dx * sy + z1 * cy;
      return [Math.asin(clamp(y1, -1, 1)) / DEG, normYaw(Math.atan2(x2, z2) / DEG)];
    };
    api.addHotSpot = function (hs, sceneId) {
      var id = sceneId || currentId, sc = scenes[id];
      if (!sc) return api;
      (sc.hotSpots = sc.hotSpots || []).push(hs);
      if (id === currentId) buildHotspots();
      return api;
    };
    api.removeHotSpot = function (hsId, sceneId) {
      var id = sceneId || currentId, sc = scenes[id];
      if (!sc || !sc.hotSpots) return false;
      for (var i = 0; i < sc.hotSpots.length; i++) {
        if (sc.hotSpots[i].id === hsId) {
          sc.hotSpots.splice(i, 1);
          if (id === currentId) buildHotspots();
          return true;
        }
      }
      return false;
    };

    // first scene
    // Room for the photos, made while the loading screen is up. api.prepared(fn): fn() when that is done
    var jobs = [], doneJobs = [], usual = LITE ? [2048, 1024] : [4096, 2048];      // the usual size of the light photos
    if (isGL2 && !lost && usual[0] <= maxTex) {
      for (var rn = 0; rn < (LITE ? 2 : 3); rn++) { var rt = newRoom(usual[0], usual[1]); free.push(rt); jobs.push(warm(rt, 1, usual[0], usual[1])); }
      if (hd.ok && !(navigator.connection && navigator.connection.saveData) && hdRoom()) jobs.push(warm(hd.tex, HDINFO.cols, hd.w, hd.h * HDINFO.rows));
    }
    (function work() {
      var began = now();
      while (jobs.length && now() - began < 8) { try { if (jobs[0]()) jobs.shift(); } catch (err) { jobs.shift(); } }
      if (jobs.length) { setTimeout(work, 4); return; }
      var w = doneJobs; doneJobs = null; w.forEach(function (fn) { fn(); });
    })();
    api.prepared = function (fn) { if (doneJobs) doneJobs.push(fn); else fn(); return api; };

    var first = defaults.firstScene || Object.keys(scenes)[0];
    api.begin = function () { if (!currentId && !busy) showScene(first); return api; };
    if (!defaults.waitForVisitor) setTimeout(api.begin, 0);  // phones: the home screen covers the photo, so it is not loaded for nothing
    return api;
  }

  window.TourViewer = { viewer: viewer, version: '2.0.0' };
})();
