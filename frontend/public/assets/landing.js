/* ==========================================================================
   AgriSense AI — scroll film
   --------------------------------------------------------------------------
   How it works, in plain words:

   1. The stage is 600vh tall. The canvas inside it is "sticky", so the picture
      stays on screen while you scroll through that height.
   2. We turn your scroll position into a number from 0 to 1.
   3. That number picks a frame (0 → frame_001.jpg, 1 → frame_180.jpg).
   4. We never jump straight to the new frame: the current position eases
      towards the scroll position on every tick. That is the smoothing.
   5. The same number fades the text beats in and out, and brings up the
      sign-in panel over the last frame.

   To change the feel, edit the settings below.
   ========================================================================== */

(function () {
  "use strict";

  var FRAME_COUNT = 180; // frames in /frames: frame_001.jpg … frame_180.jpg
  var FRAME_DIR = "frames/"; // relative to index.html
  var EASING = 0.20; // 0.05 = slower and softer, 0.20 = smooth but responsive, balances smoothness and responsiveness
  var CONCURRENCY = 12; // how many images download at the same time

// Every beat owns an equally long slice of the scroll, and fades in and out
  // over the same short distance, so the copy and the picture change together.
  var PANEL_START = 0.9; // scroll position where the sign-in panel starts to appear
  var PANEL_END = 0.97; // …and where it is fully visible

  // Walkthrough progress indicator: 100% is reached on the last beat's end slot.
  var WALKTHROUGH_END = 0.88;

  var stage = document.getElementById("scroll-stage");
  var canvas = document.getElementById("stage-canvas");
  var ctx = canvas.getContext("2d");
  var loader = document.getElementById("loader");
  var loaderFill = document.getElementById("loader-fill");
  var loaderPct = document.getElementById("loader-pct");
  var cue = document.getElementById("scroll-cue");
  var panel = document.getElementById("sign-panel");
  var nav = document.getElementById("site-nav");
  var walkthroughFill = document.getElementById("walkthrough-fill");
  var walkthroughPct = document.getElementById("walkthrough-pct");

  var navCache = { scrolled: null };

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Each beat reads its own scroll range from data-start / data-end.
  // Beats tile evenly: 0–0.18, 0.18–0.36, 0.36–0.54, 0.54–0.72, 0.72–0.88
  // Each beat fades in its own half-slot so they don't overlap
  var beats = Array.prototype.slice.call(document.querySelectorAll("[data-beat]")).map(function (node) {
    var start = parseFloat(node.getAttribute("data-start")) || 0;
    var end = parseFloat(node.getAttribute("data-end")) || 1;
    return {
      node: node,
      start: start,
      end: end,
      last: null, // last opacity written, so we only touch the DOM on change
      fadeRange: (end - start) / 2.5, // quarter-slot for smooth but faster transitions
    };
  });

  var panelCache = { last: null, inert: null, lastTransform: null };

  var frames = new Array(FRAME_COUNT);
  var loadedCount = 0;
  var current = 0; // smoothed scroll position, 0 → 1
  var loadingStarted = false;
  var parallexX = 0; // current horizontal parallax offset

  /* --- helpers ----------------------------------------------------------- */

  function framePath(index) {
    var number = String(index + 1).padStart(3, "0"); // 1 → "001"
    return FRAME_DIR + "frame_" + number + ".jpg";
  }

  function isReady(image) {
    return !!image && image.complete && image.naturalWidth > 0;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  // 0 before the range, 1 after it, a soft curve in between.
  function smoothstep(edge0, edge1, value) {
    var t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  /* --- canvas ------------------------------------------------------------ */

  // Size the canvas to the screen, in device pixels, so it stays sharp.
  function sizeCanvas() {
    var ratio = Math.min(window.devicePixelRatio || 1, 2);
    var width = canvas.clientWidth;
    var height = canvas.clientHeight;

    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  // Draw one image like CSS "object-fit: cover" — fill the screen, crop the rest.
  function drawCover(image) {
    var width = canvas.clientWidth;
    var height = canvas.clientHeight;
    var scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    var drawWidth = image.naturalWidth * scale;
    var drawHeight = image.naturalHeight * scale;
    ctx.drawImage(
      image,
      (width - drawWidth) / 2,
      (height - drawHeight) / 2,
      drawWidth,
      drawHeight
    );
  }

  // Paint the film for a (possibly fractional) scroll position, cross-fading
  // between the two surrounding frames so motion reads as continuous instead
  // of steppy.
  function renderFrames(progress) {
    var exact = progress * (FRAME_COUNT - 1);
    var floor = Math.floor(exact);
    if (floor < 0) floor = 0;
    if (floor > FRAME_COUNT - 1) floor = FRAME_COUNT - 1;
    var ceil = Math.min(floor + 1, FRAME_COUNT - 1);
    var frac = exact - floor;

    var imgA = frames[floor];
    if (!isReady(imgA)) {
      var readyFloor = nearestReadyFrame(floor);
      if (readyFloor === -1) return;
      imgA = frames[readyFloor];
    }
    var imgB = frames[ceil];
    var hasB = ceil !== floor && isReady(imgB);

    var width = canvas.clientWidth;
    var height = canvas.clientHeight;
    ctx.fillStyle = "#0d1710";
    ctx.fillRect(0, 0, width, height);
    drawCover(imgA);
    if (hasB && frac > 0.001) {
      ctx.globalAlpha = frac;
      drawCover(imgB);
      ctx.globalAlpha = 1;
    }
  }

  // While frames are still downloading, draw the closest frame we do have.
  function nearestReadyFrame(index) {
    for (var distance = 0; distance < FRAME_COUNT; distance++) {
      if (isReady(frames[index - distance])) return index - distance;
      if (isReady(frames[index + distance])) return index + distance;
    }
    return -1;
  }

  /* --- scroll ------------------------------------------------------------ */

  // 0 when the stage starts, 1 when it has scrolled fully past.
  function scrollProgress() {
    var scrollable = stage.offsetHeight - window.innerHeight;
    if (scrollable <= 0) return 0;
    var passed = -stage.getBoundingClientRect().top;
    return clamp(passed / scrollable, 0, 1);
  }

  /* --- loading ----------------------------------------------------------- */

  function updateLoader() {
    var fraction = loadedCount / FRAME_COUNT;
    loaderFill.style.transform = "scaleX(" + fraction.toFixed(4) + ")";
    loaderPct.textContent = String(Math.round(fraction * 100));

    if (loadedCount >= FRAME_COUNT && loader) {
      loader.classList.add("is-done");
      window.setTimeout(function () {
        if (loader.parentNode) loader.parentNode.removeChild(loader);
      }, 700);
    }
  }

  // Load the remaining frames a few at a time, in the background.
  function loadRemainingFrames() {
    if (loadingStarted) return;
    loadingStarted = true;

    var next = 1; // frame 0 was already loaded to show it immediately

    function startOne() {
      if (next >= FRAME_COUNT) return;
      var index = next++;
      var image = new Image();
      frames[index] = image;

      function settle() {
        loadedCount++;
        updateLoader();
        startOne();
      }

      image.decoding = "async";
      image.onload = settle;
      image.onerror = settle; // a missing file must not block the loader
      image.src = framePath(index);
    }

    for (var i = 0; i < CONCURRENCY; i++) startOne();
  }

  function loadFirstFrame() {
    var first = new Image();
    first.decoding = "async";
    first.fetchPriority = "high";
    frames[0] = first;

    first.onload = function () {
      loadedCount++;
      updateLoader();
      renderFrames(0);
      loadRemainingFrames();
    };

    first.onerror = function () {
      loadedCount++;
      updateLoader();
      loadRemainingFrames();
    };

    first.src = framePath(0);
  }

  /* --- copy -------------------------------------------------------------- */

  // Style writes are skipped when nothing changed, so an idle page does no work.
  // The copy holds its place: only its opacity moves, so a beat never drifts.
  function writeOpacity(node, cacheKey, value, applyLift) {
    var rounded = value.toFixed(3);
    if (cacheKey.last === rounded) return;
    cacheKey.last = rounded;
    node.style.opacity = rounded;
    // Faster pointer events: auto when visible, none when hidden
    node.style.pointerEvents = value > 0.3 ? "auto" : "none";
    // Text beats lift slightly as they appear; the sign-in panel handles its
    // own transform (scale + lift) separately, so skip it here to avoid a
    // redundant write that gets immediately overwritten.
    if (applyLift !== false) {
      var lift = (1 - value) * 14;
      node.style.transform = "translateY(" + lift.toFixed(1) + "px)";
    }
  }

  function updateCopy(progress) {
    for (var i = 0; i < beats.length; i++) {
      var beat = beats[i];
      // Each beat fades in over its half-slot; opening beat starts at 1
      var fadeIn = beat.start <= 0 ? 1 : smoothstep(beat.start, beat.start + beat.fadeRange, progress);
      var opacity = fadeIn * (1 - smoothstep(beat.end - beat.fadeRange, beat.end, progress));
      writeOpacity(beat.node, beat, opacity);
    }

    var panelOpacity = smoothstep(PANEL_START, PANEL_END, progress);
    writeOpacity(panel, panelCache, panelOpacity, false);
    // Subtle scale-in for the sign-in panel so it feels like it arrives, not pops.
    var panelScale = (0.96 + 0.04 * panelOpacity).toFixed(3);
    var panelLift = ((1 - panelOpacity) * 24).toFixed(1);
    var panelTransform = "translateY(" + panelLift + "px) scale(" + panelScale + ")";
    if (panelCache.lastTransform !== panelTransform) {
      panelCache.lastTransform = panelTransform;
      panel.style.transform = panelTransform;
    }

    // The panel is inert while it is hidden, so its buttons are neither
    // focusable nor clickable behind the film — and it must stop being inert
    // the moment it is visible, or the sign-in buttons would stay dead.
    var panelHidden = panelOpacity < 0.35;
    if (panelCache.inert !== panelHidden) {
      panelCache.inert = panelHidden;
      panel.inert = panelHidden;
      if (panelHidden) {
        var focused = document.activeElement;
        if (focused && panel.contains(focused)) focused.blur();
      }
    }

    cue.style.opacity = (1 - smoothstep(0.005, 0.06, progress)).toFixed(3);

    // Walkthrough progress indicator
    var walkthroughValue = clamp(progress / WALKTHROUGH_END, 0, 1);
    var walkthroughDisplay = Math.round(walkthroughValue * 100);
    if (walkthroughPct && walkthroughPct._last !== walkthroughDisplay) {
      walkthroughPct._last = walkthroughDisplay;
      walkthroughPct.textContent = walkthroughDisplay + "%";
    }
    if (walkthroughFill) {
      walkthroughFill.style.transform = "scaleX(" + walkthroughValue.toFixed(3) + ")";
    }

    // The nav firms up once the film starts moving, so the brand and the
    // call to action stay readable over bright frames.
    var isScrolled = progress > 0.012;
    if (nav && navCache.scrolled !== isScrolled) {
      navCache.scrolled = isScrolled;
      nav.classList.toggle("is-scrolled", isScrolled);
    }
  }

  /* --- animation loop ---------------------------------------------------- */

  function tick() {
    var target = scrollProgress();

    // The easing: move part of the way towards the scroll position each tick.
    current = reduceMotion ? target : current + (target - current) * EASING;
    if (Math.abs(target - current) < 0.0002) current = target;

    renderFrames(current);

    updateCopy(current);

    // Subtle parallax: a sway that starts and ends at zero on the beat's own
    // boundaries, so arriving at the next beat never snaps the frame sideways.
    if (!reduceMotion) {
      var beat = beats[beats.length - 1];
      for (var b = 0; b < beats.length; b++) {
        if (current < beats[b].end) { beat = beats[b]; break; }
      }
      var beatProgress = clamp((current - beat.start) / (beat.end - beat.start), 0, 1);
      parallexX = 4 * Math.sin(beatProgress * Math.PI);
      // Ken-Burns micro-zoom: subtle scale 1.00 → 1.03 across the whole scroll.
      var kenBurns = (1 + 0.03 * current).toFixed(4);
      canvas.style.transform = "translateX(" + parallexX.toFixed(1) + "px) scale(" + kenBurns + ")";
    }

    window.requestAnimationFrame(tick);
  }

  /* --- start ------------------------------------------------------------- */

  function onResize() {
    sizeCanvas();
    renderFrames(current);
  }

  window.addEventListener("resize", onResize);
  window.addEventListener("orientationchange", onResize);

  sizeCanvas();
  loadFirstFrame();
  window.requestAnimationFrame(tick);
})();
