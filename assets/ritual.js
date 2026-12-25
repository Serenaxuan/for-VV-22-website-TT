"use strict";

// 第二章：同一组照片从蛋糕、散开、圆环，一直走到 5/1。
// 独立取消每次播放的定时器、动画和倒计时，整体重放不会留下旧回调。
window.BirthdayRitual = (() => {
  const byId = id => document.getElementById(id);
  const root = byId("birthday-ritual"), rotor = byId("photo-rotor");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const photos = [], poses = [], motions = new Set(), delays = new Map();
  const center = { x: 500, y: 340 };
  let revision = 0, frame = 0, countFinish = null, callbacks = null;
  let state = "idle", compactMotion = false, selected = [], prepared = null, spotlight = null, originStage = null;
  let originGesture = null, tugDistance = 0, tugMoved = false;
  let actionFinish = null, childhoodGesture = null, childhoodClickUntil = 0;
  const keepsakeStates = ["cake-transforming", "childhood-arriving", "childhood-waiting", "childhood-meeting",
    "childhood-revealing", "childhood-closer", "childhood-unfolding", "childhood-wishing",
    "wish-ready", "candles-lighting", "wishing", "wish-finished", "candles-blowing"];
  const childhoodHeads = [byId("childhood-girl"), byId("childhood-boy")];
  const library = window.GIFT_MEMORIES?.library || window.GIFT_MEMORIES?.photos || [];
  const anchorMemory = library.find(memory => memory.id === window.GIFT_MEMORIES?.anchorId) || library[0];

  const valid = token => token === revision;
  const transform = p => `translate3d(${p.x - 52}px, ${p.y - 58}px, 0) rotate(${p.r || 0}deg) scale(${p.s ?? 1})`;
  function setState(value) {
    state = value; root.dataset.state = value;
    root.dataset.layout = keepsakeStates.includes(value) ? "keepsake" :
      ["photos-gathering", "time-spinning", "time-stopped", "photo-enlarging", "photo-highlighted", "photo-returning", "origin-peeking", "origin-flipping", "origin-pulling", "origin-extracting", "origin-note-dropping", "origin-note", "memories-opening"].includes(value) ? "dial" : "cake";
    root.dataset.composition =
      ["childhood-arriving", "childhood-waiting", "childhood-meeting"].includes(value) ? "heads" :
      ["childhood-revealing", "childhood-closer"].includes(value) ? "portrait" :
      ["childhood-unfolding", "childhood-wishing", "wish-ready", "wishing", "candles-blowing"].includes(value) ? "scene" : "cake";
    callbacks?.onPhase?.(value); resize();
  }
  function caption(kicker, title, note) {
    byId("ritual-kicker").textContent = kicker;
    byId("ritual-title").textContent = title;
    byId("ritual-note").textContent = note;
    resize();
  }
  function resize() {
    const area = byId("ritual-visual").getBoundingClientRect();
    if (!area.width || !area.height) return;
    const text = root.querySelector(".ritual-caption").getBoundingClientRect();
    const sharesColumn = text.left < area.right && text.right > area.left && text.top >= area.top;
    const bottom = sharesColumn ? Math.min(area.bottom, text.top - 14) : area.bottom;
    const usableHeight = Math.max(100, bottom - area.top);
    const inCake = root.dataset.layout !== "dial";
    // Fit the visible composition, so a single photo is not scaled like the entire album.
    const landscape = innerHeight <= 500 && innerWidth > innerHeight;
    const sizes = { heads: landscape ? [1200, 560] : [800, 970], portrait: [540, 700], scene: [960, 770], cake: [600, 720] };
    const [contentWidth, contentHeight] = inCake ? sizes[root.dataset.composition] || sizes.cake : [680, 720];
    const scale = Math.max(.1, Math.min(area.width / contentWidth, usableHeight / contentHeight, inCake ? 1.35 : 1.5));
    root.style.setProperty("--ritual-scale", scale);
    root.style.setProperty("--ritual-canvas-height", `${contentHeight}px`);
    byId("ritual-canvas").style.top = `${usableHeight / 2}px`;
    if (spotlight?.stage === "holding") positionSpotlight(spotlight.element, spotlightBox());
    if (originStage === "holding") positionOriginNote();
  }
  function delay(ms, token) {
    return new Promise(resolve => {
      if (!valid(token)) { resolve(false); return; }
      const id = setTimeout(() => { delays.delete(id); resolve(valid(token)); }, ms);
      delays.set(id, resolve);
    });
  }
  async function play(element, frames, options, token) {
    if (!valid(token)) return false;
    const motion = element.animate(frames, { fill: "forwards", ...options });
    motions.add(motion);
    try {
      await motion.finished;
      if (!valid(token)) return false;
      const last = frames[frames.length - 1];
      for (const key of ["opacity", "transform", "left", "top", "width", "height", "padding", "fontSize"]) {
        if (last[key] !== undefined) element.style[key] = last[key];
      }
      motion.cancel(); return true;
    } catch { return false; }
    finally { motions.delete(motion); }
  }
  async function movePhoto(index, targets, options, token) {
    const from = poses[index];
    const frames = [{ transform: transform(from), opacity: from.o ?? 1 },
      ...targets.map(p => ({ transform: transform(p), opacity: p.o ?? 1, ...(p.offset !== undefined ? { offset: p.offset } : {}) }))];
    const done = await play(photos[index], frames, options, token);
    if (done) poses[index] = targets[targets.length - 1];
    return done;
  }
  function fade(element, to, duration, token, from = getComputedStyle(element).opacity) {
    return play(element, [{ opacity: from }, { opacity: to }], { duration, easing: "ease-in-out" }, token);
  }
  function sampleMemories() {
    const pool = library.filter(memory => memory !== anchorMemory);
    // 每次播放只抽取一次，蛋糕、散开、圆环始终使用同一组。
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return [anchorMemory, ...pool.slice(0, 21)].filter(Boolean);
  }
  function prepare() {
    root.querySelectorAll("img[data-src]").forEach(image => {
      image.src = image.dataset.src;
      delete image.dataset.src;
    });
    if (prepared) return prepared.ready;
    const memories = sampleMemories();
    const images = memories.map(memory => {
      const img = new Image(); img.alt = ""; img.draggable = false; img.decoding = "async";
      const ready = new Promise(resolve => {
        img.onload = async () => {
          try { await img.decode(); } catch { /* onload 已确认图片可用。 */ }
          resolve(true);
        };
        img.onerror = () => resolve(false);
      });
      img.src = memory.src;
      return { img, ready };
    });
    prepared = { memories, images, ready: Promise.all(images.map(image => image.ready)) };
    return prepared.ready;
  }
  async function fillMemories(token) {
    prepare();
    const batch = prepared;
    const loaded = await batch.ready;
    if (!valid(token)) return false;
    prepared = null; selected = batch.memories;
    photos.forEach((photo, i) => {
      const memory = selected[i], image = batch.images[i]?.img;
      photo.dataset.caption = i === 0 ? (window.GIFT_MEMORIES?.anchor || "5/1") : memory?.caption || "";
      photo.dataset.memoryId = memory?.id || String(i);
      photo.querySelector(".memory-photo-label").textContent = photo.dataset.caption;
      photo.querySelector(".memory-photo-surface").replaceChildren(...(image && loaded[i] ? [image] : []));
      photo.dataset.photoMissing = String(!loaded[i]);
    });
    return loaded.every(Boolean);
  }
  function positionSpotlight(element, box) {
    for (const property of ["left", "top", "width", "height"]) element.style[property] = `${box[property]}px`;
    if (box.padding) element.style.padding = box.padding;
    if (box.fontSize) element.style.fontSize = box.fontSize;
  }
  function cardBox() {
    const box = photos[0].getBoundingClientRect(), scale = box.width / 104;
    return { left: box.left, top: box.top, width: box.width, height: box.height,
      padding: `${5 * scale}px ${5 * scale}px ${16 * scale}px`, fontSize: `${9 * scale}px` };
  }
  function spotlightBox() {
    const area = root.getBoundingClientRect();
    const heading = root.querySelector(".ritual-heading").getBoundingClientRect();
    const text = root.querySelector(".ritual-caption").getBoundingClientRect();
    const image = photos[0].querySelector("img");
    const ratio = spotlight?.element.dataset.flipped === "true"
      ? (innerWidth > innerHeight && innerHeight < 501 ? 1.35 : .9)
      : image.naturalWidth / image.naturalHeight;
    const padding = 10, bottomPadding = 32, border = 2;
    const safeTop = Math.max(heading.bottom + 24, area.top + 94);
    const sideCaption = text.left > area.left + area.width * .55 && text.width < area.width * .4;
    const safeLeft = area.left + 28, safeRight = sideCaption ? text.left - 24 : area.right - 28;
    const availableWidth = Math.min(460, safeRight - safeLeft);
    const safeBottom = sideCaption ? area.bottom - 34 : Math.min(area.bottom - 30, text.top - 24);
    const maxHeight = Math.min(720, area.height * .68, safeBottom - safeTop);
    const width = Math.min(availableWidth, (maxHeight - padding - bottomPadding - border) * ratio + 2 * padding + border);
    const height = (width - 2 * padding - border) / ratio + padding + bottomPadding + border;
    return { left: safeLeft + (safeRight - safeLeft - width) / 2,
      top: safeTop + (safeBottom - safeTop - height) / 2, width, height,
      padding: "10px 10px 32px", fontSize: "11px" };
  }
  async function spotlightMove(boxProvider, duration, token) {
    const element = spotlight.element, from = element.getBoundingClientRect();
    const current = getComputedStyle(element);
    const destination = boxProvider();
    const keys = ["left", "top", "width", "height"];
    const frameFor = box => ({ ...Object.fromEntries(keys.map(key => [key, `${box[key]}px`])),
      padding: box.padding || current.padding, fontSize: box.fontSize || current.fontSize });
    const done = await play(element, [frameFor(from), frameFor(destination)],
      { duration, easing: "cubic-bezier(.2,.72,.18,1)" }, token);
    if (done) positionSpotlight(element, boxProvider());
    return done;
  }
  async function highlightPhoto(token, restore = false) {
    const original = photos[0], image = original.querySelector("img");
    if (!image?.naturalWidth) return valid(token);
    const element = original.cloneNode(true);
    element.className = "memory-photo memory-spotlight";
    element.removeAttribute("data-slot"); element.removeAttribute("data-anchor");
    element.style.transform = "none"; element.style.opacity = "1";
    element.querySelector(".memory-photo-label").textContent = "5/1 · Shanghai";
    const backdrop = document.createElement("div"); backdrop.className = "memory-spotlight-backdrop";
    backdrop.style.opacity = "0";
    element.setAttribute("aria-hidden", "true"); backdrop.setAttribute("aria-hidden", "true");
    root.append(backdrop, element);
    spotlight = { element, backdrop, original, stage: "enlarging" };
    positionSpotlight(element, cardBox());
    original.style.visibility = "hidden";
    root.dataset.spotlight = "true";
    setState("photo-enlarging");
    const dim = fade(backdrop, 1, compactMotion ? 100 : 850, token, 0);
    if (!await spotlightMove(spotlightBox, restore ? 0 : compactMotion ? 180 : 1550, token)) return false;
    await dim;
    if (!valid(token)) return false;
    spotlight.stage = "holding"; positionSpotlight(element, spotlightBox());
    buildKeepsake(element);
    setState("origin-peeking");
    caption("MAY 01 · A LITTLE SECRET", "from this day, with you", "");
    callbacks?.onAnnounce?.("五月一日，上海。照片里藏了张小纸条，翻个面看看？");
    byId("origin-flip").focus({ preventScroll: true });
    if (restore) { await flipOrigin(true); await extractOriginNote(true); }
    return valid(token);
  }
  function buildKeepsake(element) {
    const front = document.createElement("div");
    front.className = "memory-photo keepsake-face keepsake-front";
    while (element.firstChild) front.append(element.firstChild);
    const flip = document.createElement("button"); flip.type = "button"; flip.id = "origin-flip"; flip.className = "keepsake-flip";
    flip.setAttribute("aria-label", "翻到照片背面，看看藏起来的小纸条");
    const hint = document.createElement("span"); hint.className = "keepsake-flip-hint"; hint.textContent = "翻个面 ♡";
    flip.append(hint); front.append(flip);
    const corner = document.createElement("span"); corner.className = "keepsake-peek-corner"; corner.setAttribute("aria-hidden", "true");
    corner.append(GiftEmbroidery.text("有个小秘密", { width: 95, size: 14 }));
    const clip = new Image(); clip.className = "keepsake-clip"; clip.src = "decorations/silver-clip.png?v=20261123-17";
    clip.alt = ""; clip.draggable = false; clip.setAttribute("aria-hidden", "true");
    const back = document.createElement("div"); back.className = "keepsake-face keepsake-back"; back.inert = true;
    const inscription = document.createElement("span"); inscription.className = "keepsake-inscription";
    const paper = document.createElement("div"); paper.id = "origin-tug-paper"; paper.className = "keepsake-tug-paper";
    const pull = document.createElement("button"); pull.type = "button"; pull.id = "origin-pull"; pull.className = "keepsake-pull";
    pull.setAttribute("aria-label", "拉住小纸条向上轻轻拉出；也可以轻点或按回车");
    pull.append(GiftEmbroidery.text("轻轻拉我 ↑", { width: 180, size: 16 }));
    paper.append(pull);
    const copy = document.createElement("p"); copy.className = "keepsake-paper-copy";
    copy.textContent = window.GIFT_STORY.originNote;
    paper.append(copy);
    const pocket = document.createElement("div"); pocket.className = "keepsake-pocket"; pocket.setAttribute("aria-hidden", "true");
    const pocketNote = document.createElement("span"); pocketNote.textContent = "a little note, kept just for you.";
    pocket.append(pocketNote);
    back.append(inscription, paper, pocket);
    const flipper = document.createElement("div"); flipper.className = "keepsake-flipper"; flipper.append(front, back);
    element.className = "memory-spotlight origin-keepsake";
    element.removeAttribute("aria-hidden"); element.style.padding = "0";
    element.append(corner, flipper, clip); element.dataset.flipped = "false";
    flip.addEventListener("click", () => flipOrigin());
    pull.addEventListener("click", event => { if (event.detail && tugMoved) return; extractOriginNote(); });
    pull.addEventListener("pointerdown", event => {
      if (state !== "origin-pulling" || event.button !== 0) return;
      paper.getAnimations().forEach(animation => animation.cancel());
      tugMoved = false; tugDistance = 0;
      originGesture = { pointer: event.pointerId, y: event.clientY, token: revision };
      pull.setPointerCapture(event.pointerId); event.preventDefault();
    });
    pull.addEventListener("pointermove", event => {
      if (originGesture?.pointer !== event.pointerId || !valid(originGesture.token)) return;
      const amount = Math.max(0, originGesture.y - event.clientY);
      tugMoved ||= amount > 6;
      tugDistance = Math.min(tugLimit(), amount * .72);
      paper.style.transform = `translateY(${-tugDistance}px) rotate(${-4 + tugDistance / tugLimit() * 3}deg)`;
      element.style.setProperty("--tug-angle", `${Math.min(2, tugDistance / 35)}deg`);
      if (tugDistance >= tugLimit()) extractOriginNote();
    });
    pull.addEventListener("pointerup", event => {
      if (originGesture?.pointer !== event.pointerId) return;
      releaseOriginPull();
      if (tugMoved && state === "origin-pulling") springPaper();
    });
    pull.addEventListener("pointercancel", () => { releaseOriginPull(); if (state === "origin-pulling") springPaper(); });
    pull.addEventListener("lostpointercapture", () => { originGesture = null; });
  }
  function tugLimit() { return Math.max(42, Math.min(100, (spotlight?.element.offsetHeight || 300) * .2)); }
  function releaseOriginPull() {
    const grip = byId("origin-pull"), pointer = originGesture?.pointer;
    originGesture = null;
    if (grip && pointer !== undefined && grip.hasPointerCapture(pointer)) grip.releasePointerCapture(pointer);
  }
  async function springPaper() {
    const paper = byId("origin-tug-paper"), token = revision;
    if (!paper) return;
    if (!await play(paper, [{ transform: getComputedStyle(paper).transform }, { transform: "translateY(0px) rotate(-4deg)" }],
      { duration: compactMotion ? 100 : 380, easing: "cubic-bezier(.18,.85,.28,1.3)" }, token)) return;
    if (!valid(token)) return;
    tugDistance = 0; spotlight?.element.style.setProperty("--tug-angle", "0deg");
  }
  async function flipOrigin(instant = false) {
    if (state !== "origin-peeking" || !spotlight) return;
    const token = revision, element = spotlight.element;
    byId("origin-flip").disabled = true;
    setState("origin-flipping");
    const flipper = element.querySelector(".keepsake-flipper");
    if (!await play(flipper, [{ transform: "rotateY(0deg)" }, { transform: "rotateY(180deg)" }],
      { duration: instant ? 0 : compactMotion ? 180 : 1100, easing: "cubic-bezier(.2,.72,.18,1)" }, token)) return;
    if (!valid(token)) return;
    element.dataset.flipped = "true"; element.querySelector(".keepsake-front").inert = true;
    element.querySelector(".keepsake-back").inert = false;
    setState("origin-pulling");
    caption("A NOTE ON THE OTHER SIDE", "a little note for you", "");
    byId("origin-pull").focus({ preventScroll: true });
    callbacks?.onAnnounce?.("小纸条藏在照片背面的口袋里。拉住纸角，轻轻往上拉。");
  }
  async function extractOriginNote(instant = false) {
    if (state !== "origin-pulling" || !spotlight) return;
    const paper = byId("origin-tug-paper"), token = revision;
    releaseOriginPull(); byId("origin-pull").disabled = true;
    setState("origin-extracting");
    const transform = getComputedStyle(paper).transform;
    if (!await play(paper, [
      { transform },
      { transform: `translateY(${-tugLimit() * .4}px) rotate(-6deg)`, offset: .3 },
      { transform: `translateY(${-tugLimit() * .28}px) rotate(-2deg)`, offset: .5 },
      { transform: `translateY(${-tugLimit() * .65}px) rotate(-2deg)` }
    ], { duration: instant ? 0 : compactMotion ? 180 : 1000, easing: "cubic-bezier(.22,.68,.18,1)" }, token)) return;
    if (!valid(token)) return;
    spotlight.element.style.setProperty("--tug-angle", "0deg");
    await dropOriginNote(token, instant);
  }
  function positionOriginNote() {
    // 原纸条始终留在照片背面的口袋上，随照片一起适配视口。
    if (spotlight?.stage === "holding") positionSpotlight(spotlight.element, spotlightBox());
  }
  async function dropOriginNote(token, instant = false, sourceBox = null) {
    if (!valid(token)) return;
    const paper = byId("origin-tug-paper");
    byId("origin-note-text").textContent = window.GIFT_STORY.originNote;
    byId("ritual-continue").hidden = true; byId("wish-again").hidden = true;
    paper.dataset.reading = "true"; spotlight.element.dataset.noteOpen = "true";
    caption("MAY 01 · THE FIRST LITTLE PAGE", "from this day, with you", "");
    if (!instant && !await fade(paper.querySelector(".keepsake-paper-copy"), 1, compactMotion ? 120 : 450, token, 0)) return;
    if (!valid(token)) return;
    originStage = "holding"; positionOriginNote(); setState("origin-note");
    callbacks?.onAnnounce?.(byId("origin-note-text").textContent);
    byId("ritual-continue").hidden = false;
    resize();
  }
  function cakePositions() {
    const result = [];
    // 2×2、4×2、5×2，共 22 张；每层照片之间轻微重叠，形成连续的三层蛋糕。
    for (const [tier, columns] of [2, 4, 5].entries()) {
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < columns; col++) {
          const i = result.length;
          result.push({ x: 500 + (col - (columns - 1) / 2) * 92,
            y: 216 + tier * 160 + row * 80,
            r: Math.sin(i * 2.3) * 2.6, s: 1, o: 1 });
        }
      }
    }
    return result;
  }
  function ringPosition(i) {
    const angle = i / 22 * Math.PI * 2;
    return { x: center.x + Math.sin(angle) * 288, y: center.y - Math.cos(angle) * 288,
      r: i / 22 * 360, s: .76, o: 1 };
  }
  function countdown(token) {
    return new Promise(resolve => {
      if (!valid(token)) { resolve(false); return; }
      const count = byId("wish-countdown"), started = performance.now();
      let previous = 0;
      count.hidden = false; root.dataset.wishSeconds = "5";
      countFinish = resolve;
      function tick(now) {
        if (!valid(token)) return;
        const elapsed = Math.min(5000, Math.max(0, now - started));
        const remaining = Math.max(0, Math.ceil((5000 - elapsed) / 1000));
        byId("wish-progress-fill").style.transform = `scaleX(${elapsed / 5000})`;
        if (remaining !== previous) {
          root.dataset.wishSeconds = String(remaining);
          count.setAttribute("aria-label", `许愿倒计时，${remaining} 秒`);
          const digit = byId("wish-digit");
          digit.textContent = String(remaining || 1);
          digit.classList.remove("is-blinking");
          void digit.offsetWidth;
          digit.classList.add("is-blinking");
          if (remaining) callbacks?.onAnnounce?.(`许愿倒计时：${remaining} 秒。`);
          previous = remaining;
        }
        if (elapsed < 5000) frame = requestAnimationFrame(tick);
        else {
          countFinish = null; count.hidden = true;
          resolve(true);
        }
      }
      frame = requestAnimationFrame(tick);
    });
  }
  function finishAction(result = true) {
    if (!actionFinish) return;
    const finish = actionFinish; actionFinish = null;
    byId("ritual-action").hidden = true;
    finish(result);
  }
  function waitForAction(token, label = "") {
    if (!valid(token)) return Promise.resolve(false);
    const button = byId("ritual-action");
    button.firstChild.nodeValue = `${label} `;
    button.hidden = !label;
    return new Promise(resolve => { actionFinish = resolve; });
  }
  function releaseChildhoodDrag() {
    if (!childhoodGesture) return;
    const gesture = childhoodGesture; childhoodGesture = null;
    gesture.element.classList.remove("is-dragging");
    if (gesture.element.hasPointerCapture(gesture.id)) gesture.element.releasePointerCapture(gesture.id);
  }
  const headTransform = (index, distance = 0) =>
    `translateX(${(index ? -1 : 1) * distance}px) rotate(${index ? 7 : -7}deg)`;
  async function meetChildhood() {
    if (state !== "childhood-waiting") return;
    const token = revision;
    releaseChildhoodDrag();
    setState("childhood-meeting");
    childhoodHeads.forEach(head => { head.disabled = true; });
    const together = childhoodHeads.map((head, i) => play(head, [
      { transform: head.style.transform || headTransform(i) },
      { transform: headTransform(i, 112), offset: .76 },
      { transform: headTransform(i, 104) }
    ], { duration: compactMotion ? 120 : 720, easing: "cubic-bezier(.2,.7,.2,1)" }, token));
    if (!await Promise.all(together).then(results => results.every(Boolean))) return;
    if (!valid(token)) return;
    await play(byId("childhood-heart"), [
      { opacity: 0, transform: "translateY(12px) scale(.7)" },
      { opacity: 1, transform: "translateY(0) scale(1)", offset: .6 },
      { opacity: 1, transform: "translateY(-8px) scale(.95)" }
    ], { duration: compactMotion ? 120 : 500, easing: "ease-out" }, token);
    if (valid(token)) finishAction();
  }
  async function childhoodSequence(token) {
    setState("cake-transforming");
    caption("", "a little wish", "把我们的回忆，做成一份生日礼物。");
    const sticker = byId("cake-sticker");
    const folded = photos.map((_, i) => movePhoto(i,
      [{ x: 500 + (i % 3 - 1) * 8, y: 570 + (i % 4 - 2) * 5, r: 0, s: .35, o: 0 }],
      { duration: compactMotion ? 120 : 1050, delay: compactMotion ? 0 : i % 5 * 30,
        easing: "cubic-bezier(.2,.7,.2,1)" }, token));
    folded.push(fade(byId("cake-plate"), 0, compactMotion ? 100 : 700, token));
    folded.push(play(sticker, [
      { opacity: 0, transform: "translateY(-50px) scale(.8)" },
      { opacity: 1, transform: "translateY(0) scale(1)" }
    ], { duration: compactMotion ? 120 : 1200, easing: "cubic-bezier(.2,.7,.2,1)" }, token));
    root.querySelectorAll(".ritual-star").forEach(star => { folded.push(fade(star, 0, 300, token)); });
    if (!await Promise.all(folded).then(results => results.every(Boolean)) || !valid(token)) return false;

    setState("childhood-arriving");
    caption("", "if we met sooner", "");
    byId("childhood-pair").hidden = false;
    const arriving = childhoodHeads.map((head, i) => play(head, [
      { opacity: 0, transform: `${headTransform(i)} translateY(22px) scale(.88)` },
      { opacity: 1, transform: headTransform(i) }
    ], { duration: compactMotion ? 120 : 850, delay: compactMotion ? 0 : i * 100, easing: "ease-out" }, token));
    if (!await Promise.all(arriving).then(results => results.every(Boolean)) || !valid(token)) return false;
    setState("childhood-waiting");
    childhoodHeads.forEach(head => { head.disabled = false; });
    callbacks?.onAnnounce?.("向中间拖动一个头像，或点一下，让小时候的我们见一面。");
    if (!await waitForAction(token) || !valid(token)) return false;

    setState("childhood-revealing");
    caption("", "if we met sooner", "小小v&小小甜");
    const photo = byId("childhood-photo"); photo.hidden = false;
    const reveal = [
      ...childhoodHeads.map(head => fade(head, 0, compactMotion ? 100 : 600, token)),
      fade(byId("childhood-heart"), 0, compactMotion ? 100 : 600, token),
      fade(sticker, 0, compactMotion ? 100 : 650, token),
      play(photo, [
        { opacity: 0, transform: "translateY(16px) scale(.94)" },
        { opacity: 1, transform: "translateY(0) scale(1)" }
      ], { duration: compactMotion ? 120 : 1100, easing: "ease-out" }, token)
    ];
    if (!await Promise.all(reveal).then(results => results.every(Boolean)) || !valid(token)) return false;
    byId("childhood-pair").hidden = true;
    root.dataset.childhoodFrame = "3";
    caption("", "if we met sooner", "甜V碰头成功");
    if (!await delay(compactMotion ? 700 : 1300, token)) return false;

    // 两张同构图的拍立得像连拍一样显影，始终居中、不移动人脸。
    setState("childhood-closer");
    root.dataset.childhoodFrame = "4";
    if (!await Promise.all([
      fade(byId("childhood-frame-3"), 0, compactMotion ? 120 : 1000, token),
      fade(byId("childhood-frame-4"), 1, compactMotion ? 120 : 1000, token, 0)
    ]).then(results => results.every(Boolean))) return false;
    if (!await delay(compactMotion ? 700 : 1200, token)) return false;

    // 图 4 和图 5 的人物左右位置相反；用一次轻轻翻页遮住换位，
    // 再让横幅照片展开。减少动态效果时只做淡入淡出。
    setState("childhood-unfolding");
    caption("", "a little closer", "小小v&小小甜");
    if (!await play(photo, [
      { opacity: 1, transform: "perspective(900px) rotateY(0deg) scale(1)" },
      { opacity: 0, transform: compactMotion ? "none" : "perspective(900px) rotateY(-82deg) scale(.94)" }
    ], { duration: compactMotion ? 120 : 600, easing: "ease-in" }, token)) return false;
    photo.hidden = true;
    const scene = byId("childhood-scene"); scene.hidden = false;
    if (!await play(scene, [
      { opacity: 0, transform: compactMotion ? "none" : "perspective(1100px) rotateY(76deg) scale(.88)" },
      { opacity: 1, transform: "perspective(1100px) rotateY(0deg) scale(1)" }
    ], { duration: compactMotion ? 120 : 950, easing: "cubic-bezier(.2,.7,.2,1)" }, token)) return false;
    root.dataset.childhoodFrame = "5";
    if (!await delay(compactMotion ? 700 : 1500, token)) return false;

    // 图 5 的近景缩回到图 6 的人脸位置，同时显影生日场景。
    // 原水果蛋糕与粉色蜡烛已从图 6 清理，贴纸在原蛋糕位置出现。
    setState("childhood-wishing");
    caption("", "make a wish", "闭上眼睛，倒计时五秒！");
    // Keep the replacement cake registered to the enlarged birthday scene.
    const sceneScale = 940 / 760;
    Object.assign(sticker.style, {
      left: `${30 + (318 - 120) * sceneScale}px`,
      top: `${40 + (335 - 80) * sceneScale}px`,
      width: `${300 * sceneScale}px`,
      height: `${300 * sceneScale}px`, transform: "none"
    });
    root.dataset.candles = "lit";
    byId("cake-sticker-lit").style.opacity = "1";
    byId("cake-sticker-glow").style.opacity = "1";
    if (!await Promise.all([
      play(byId("childhood-scene-5"), [
        { opacity: 1, transform: "translate(0, 0) scale(1)" },
        { opacity: 0, transform: compactMotion ? "none" : "translate(18.16%, 22.57%) scale(.7)" }
      ], { duration: compactMotion ? 120 : 1500, easing: "ease-in-out" }, token),
      fade(byId("childhood-scene-6"), 1, compactMotion ? 120 : 1500, token, 0),
      fade(sticker, 1, compactMotion ? 120 : 1500, token, 0)
    ]).then(results => results.every(Boolean))) return false;
    root.dataset.childhoodFrame = "6";
    setState("wish-ready");
    callbacks?.onAnnounce?.("Make a wish。闭上眼睛，接下来是五秒许愿时间。");
    const wishReady = waitForAction(token);
    delay(1200, token).then(done => { if (done && state === "wish-ready") finishAction(); });
    if (!await wishReady || !valid(token)) return false;
    setState("wishing");
    if (!await countdown(token) || !valid(token)) return false;

    // 五秒结束自动切换同位置的熄灭贴纸，不再等待第二次点击。
    setState("candles-blowing");
    root.dataset.candles = "off";
    caption("", "a wish with you", "");
    callbacks?.onAnnounce?.("蜡烛吹灭啦。让真实的回忆慢慢展开。");
    if (!await Promise.all([
      fade(byId("cake-sticker-lit"), 0, compactMotion ? 120 : 650, token),
      fade(byId("cake-sticker-glow"), 0, compactMotion ? 120 : 650, token),
      play(byId("cake-sticker-smoke"), [
        { opacity: 0, transform: "translateY(0) rotate(-8deg) scale(.8)" },
        { opacity: .6, transform: "translateY(-5px) rotate(8deg) scale(1)", offset: .2 },
        { opacity: 0, transform: "translateY(-24px) rotate(15deg) scale(1.6)" }
      ], { duration: compactMotion ? 120 : 1300, easing: "ease-out" }, token)
    ]).then(results => results.every(Boolean))) return false;
    if (!await delay(compactMotion ? 500 : 1000, token)) return false;
    if (!await Promise.all([
      fade(scene, 0, compactMotion ? 100 : 850, token),
      fade(sticker, 0, compactMotion ? 100 : 850, token)
    ]).then(results => results.every(Boolean))) return false;
    scene.hidden = true;
    return valid(token);
  }
  function reset() {
    revision++;
    cancelAnimationFrame(frame);
    if (countFinish) { countFinish(false); countFinish = null; }
    finishAction(false); releaseChildhoodDrag(); childhoodClickUntil = 0;
    delays.forEach((resolve, id) => { clearTimeout(id); resolve(false); }); delays.clear();
    motions.forEach(a => a.cancel()); motions.clear();
    releaseOriginPull(); tugDistance = 0; tugMoved = false;
    if (spotlight) {
      spotlight.original.style.visibility = "";
      spotlight.element.remove(); spotlight.backdrop.remove(); spotlight = null;
    }
    delete root.dataset.spotlight;
    originStage = null;
    byId("origin-note").hidden = true; byId("origin-note").removeAttribute("style");
    root.hidden = true; root.inert = true; state = "idle"; root.dataset.state = state;
    root.dataset.layout = "cake"; root.dataset.composition = "cake";
    delete root.dataset.wishSeconds;
    delete root.dataset.childhoodFrame; root.dataset.candles = "off";
    root.style.opacity = ""; rotor.style.transform = "";
    for (const id of ["cake-plate", "birthday-candle", "time-disc", "dial-core", "dial-pointer"]) {
      byId(id).style.opacity = "0";
    }
    byId("birthday-candle").classList.remove("blown-out");
    byId("dial-core").classList.remove("is-stopped");
    byId("dial-date").textContent = "MAY";
    byId("wish-countdown").hidden = true; byId("wish-again").hidden = true; byId("ritual-continue").hidden = true;
    byId("wish-progress-fill").style.transform = "scaleX(0)";
    byId("ritual-action").hidden = true;
    byId("childhood-pair").hidden = true; byId("childhood-photo").hidden = true; byId("childhood-scene").hidden = true;
    for (const id of ["cake-sticker", "childhood-heart", "childhood-photo", "childhood-scene"]) {
      byId(id).style.opacity = "0"; byId(id).style.transform = "";
    }
    for (const id of ["left", "top", "width", "height"]) byId("cake-sticker").style[id] = "";
    for (const id of ["childhood-frame-3", "childhood-frame-4", "childhood-scene-5", "childhood-scene-6",
      "cake-sticker-lit", "cake-sticker-glow", "cake-sticker-smoke"]) byId(id).removeAttribute("style");
    childhoodHeads.forEach((head, i) => {
      head.disabled = true; head.style.opacity = "0"; head.style.transform = headTransform(i);
    });
    root.querySelectorAll(".ritual-star").forEach(n => { n.style.opacity = "0"; });
    photos.forEach((photo, i) => {
      photo.style.opacity = "0"; delete photo.dataset.anchor;
      photo.style.visibility = "";
      photo.querySelector(".memory-photo-label").textContent = photo.dataset.caption || String(i + 1).padStart(2, "0");
    });
  }
  async function start(options = callbacks, { from = "cake", reuse = false, hold = false, note = false } = {}) {
    window.BirthdayArchive?.suspend();
    reset(); callbacks = options; compactMotion = reduced.matches;
    const token = revision;
    // 换装开始后预载本轮的 22 张；直接跳转本章时也能按需准备。
    prepare();
    if ((!reuse || selected.length !== 22) && !await fillMemories(token)) return;
    if (!valid(token)) return;
    root.hidden = false; root.inert = false; root.style.opacity = "0";
    byId("page").dataset.chapter = "2";
    if (from !== "time") {
    setState("cake-arriving");
    caption("TWENTY-TWO LITTLE MEMORIES", "make a wish", "");
    callbacks?.onAnnounce?.("Round 2，照片正在聚成生日蛋糕。");
    const cake = cakePositions();
    photos.forEach((photo, i) => {
      const angle = i * 2.399;
      poses[i] = { x: 500 + Math.cos(angle) * 720, y: 340 + Math.sin(angle) * 680,
        r: (i % 2 ? 1 : -1) * (16 + i % 7 * 7), s: .7, o: 0 };
      photo.style.transform = transform(poses[i]);
    });
    const arrive = photos.map((_, i) => movePhoto(i, [cake[i]],
      { duration: compactMotion ? 180 : 1750, delay: compactMotion ? 0 : i * 38, easing: "cubic-bezier(.18,.72,.22,1)" }, token));
    arrive.push(fade(root, 1, compactMotion ? 100 : 1200, token, 0));
    arrive.push(fade(byId("cake-plate"), 1, compactMotion ? 100 : 1800, token, 0));
    root.querySelectorAll(".ritual-star").forEach(n => {
      arrive.push(fade(n, .75, compactMotion ? 100 : 2200, token, 0));
    });
    await Promise.all(arrive);
    if (!valid(token)) return;
    if (!await childhoodSequence(token)) return;

    setState("photos-scattering");
    caption("", "all the days with you", window.GIFT_STORY?.ritual?.returnNote ||
      "但我们真正的故事，是从这一天开始的。");
    fade(byId("birthday-candle"), 0, compactMotion ? 100 : 550, token);
    fade(byId("cake-plate"), 0, compactMotion ? 100 : 650, token);
    root.querySelectorAll(".ritual-star").forEach(n => { fade(n, 0, compactMotion ? 100 : 400, token); });
    const scattered = photos.map((_, i) => {
      const angle = i * 2.399, radius = 260 + (i % 4) * 65;
      const large = { x: 500 + Math.cos(angle) * radius, y: 340 + Math.sin(angle) * radius * .76,
        r: (i % 2 ? -1 : 1) * (15 + i % 5 * 11), s: i % 3 === 0 ? 1.62 : .82, o: 1, offset: .42 };
      const distant = { x: 500 + Math.cos(angle + .18) * radius * 1.1,
        y: 340 + Math.sin(angle + .18) * radius * .9,
        r: large.r * .65, s: .42 + i % 4 * .12, o: .55 + i % 3 * .16, offset: 1 };
      return movePhoto(i, compactMotion ? [{ ...distant, o: 1 }] : [large, distant],
        { duration: compactMotion ? 160 : 2350, delay: compactMotion ? 0 : i % 7 * 45, easing: "cubic-bezier(.22,.64,.22,1)" }, token);
    });
    await Promise.all(scattered);
    if (!valid(token)) return;
    setState("photos-gathering");
    callbacks?.onAnnounce?.("照片正在重新聚拢，排成一只时间盘。");
    const gather = photos.map((_, i) => movePhoto(i, [ringPosition(i)],
      { duration: compactMotion ? 220 : 2000, delay: compactMotion ? 0 : i % 6 * 65, easing: "cubic-bezier(.18,.72,.22,1)" }, token));
    // 先让照片排成圆，再淡入转盘底座；不会硬切成另一组照片。
    if (!await delay(compactMotion ? 80 : 1050, token)) return;
    gather.push(fade(byId("time-disc"), 1, compactMotion ? 150 : 1300, token, 0));
    gather.push(fade(byId("dial-core"), 1, compactMotion ? 150 : 1300, token, 0));
    await Promise.all(gather);
    if (!valid(token)) return;
    await fade(byId("dial-pointer"), 1, compactMotion ? 100 : 450, token, 0);
    if (!valid(token)) return;

    setState("time-spinning");
    caption("EVERY MEMORY HAS A BEGINNING", "a moment in time", "有一天，值得让时间为它停一停。");
    callbacks?.onAnnounce?.("时间盘先快后慢，慢慢寻找五月一日。");
    await play(rotor, [{ transform: "rotate(0deg)" }, { transform: "rotate(1800deg)" }],
      { duration: compactMotion ? 200 : 7600, easing: "cubic-bezier(.12,.72,.16,1)" }, token);
    if (!valid(token)) return;
    rotor.style.transform = "rotate(0deg)";
    } else {
      root.style.opacity = "1";
      photos.forEach((photo, i) => {
        poses[i] = ringPosition(i); photo.style.transform = transform(poses[i]); photo.style.opacity = "1";
      });
      for (const id of ["time-disc", "dial-core", "dial-pointer"]) byId(id).style.opacity = "1";
    }
    setState("time-stopped");
    const anchor = window.GIFT_MEMORIES?.anchor || "5/1";
    byId("dial-date").textContent = anchor; byId("dial-core").classList.add("is-stopped");
    photos[0].dataset.anchor = "true";
    photos[0].querySelector(".memory-photo-label").textContent = anchor;
    caption("MAY 01 · OUR STORY STARTS HERE", "from this day, with you", "从这一天开始，翻开我们的胶卷。");
    callbacks?.onAnnounce?.(`时间定格在 ${anchor}。从这一天开始，翻开我们的胶卷。`);
    if (note) { await highlightPhoto(token, true); return; }
    if (hold) {
      byId("ritual-continue").hidden = false;
      resize();
      return;
    }
    if (!await delay(compactMotion ? 100 : 500, token)) return;
    await highlightPhoto(token);
  }

  const mattes = ["#e3e7e9", "#e9e1e2", "#dce3e7", "#eae6dd", "#e3e3e9", "#e9dfde"];
  for (let i = 0; i < 22; i++) {
    const photo = document.createElement("div");
    photo.className = "memory-photo"; photo.dataset.slot = String(i + 1);
    photo.dataset.caption = "";
    photo.style.setProperty("--photo-matte", mattes[i % mattes.length]);
    const surface = document.createElement("span"); surface.className = "memory-photo-surface";
    const label = document.createElement("span"); label.className = "memory-photo-label";
    label.textContent = photo.dataset.caption || String(i + 1).padStart(2, "0");
    photo.append(surface, label); rotor.append(photo); photos.push(photo);
  }
  const svg = byId("disc-ticks"), namespace = "http://www.w3.org/2000/svg";
  for (let i = 0; i < 88; i++) {
    const angle = i / 88 * Math.PI * 2, line = document.createElementNS(namespace, "line");
    const outer = 322, inner = i % 4 === 0 ? 306 : 315;
    line.setAttribute("x1", 340 + Math.sin(angle) * inner);
    line.setAttribute("y1", 340 - Math.cos(angle) * inner);
    line.setAttribute("x2", 340 + Math.sin(angle) * outer);
    line.setAttribute("y2", 340 - Math.cos(angle) * outer);
    if (i % 4 === 0) line.classList.add("major-tick");
    svg.append(line);
  }
  const cakeSource = window.GIFT_STORY?.ritual?.cakeSticker?.trim();
  if (cakeSource) {
    const image = byId("cake-sticker-image"), drawing = byId("cake-sticker-drawing");
    image.addEventListener("load", () => { image.hidden = false; drawing.hidden = true; });
    image.addEventListener("error", () => { image.hidden = true; drawing.hidden = false; });
    image.dataset.src = cakeSource;
  }
  const litSource = window.GIFT_STORY?.ritual?.cakeStickerLit?.trim();
  if (litSource) byId("cake-sticker-lit").dataset.src = litSource;
  childhoodHeads.forEach((head, index) => {
    head.addEventListener("pointerdown", event => {
      if (state !== "childhood-waiting" || childhoodGesture ||
          (event.pointerType === "mouse" && event.button !== 0)) return;
      childhoodGesture = { element: head, index, id: event.pointerId, start: event.clientX, distance: 0 };
      head.setPointerCapture(event.pointerId); head.classList.add("is-dragging");
      event.preventDefault();
    });
    head.addEventListener("pointermove", event => {
      const gesture = childhoodGesture;
      if (!gesture || gesture.id !== event.pointerId || gesture.element !== head) return;
      const scale = parseFloat(root.style.getPropertyValue("--ritual-scale")) || 1;
      gesture.distance = Math.max(0, Math.min(140, (event.clientX - gesture.start) / scale * (index ? -1 : 1)));
      head.style.transform = headTransform(index, gesture.distance);
      event.preventDefault();
    });
    const end = (event, cancelled = false) => {
      const gesture = childhoodGesture;
      if (!gesture || gesture.id !== event.pointerId || gesture.element !== head) return;
      const distance = gesture.distance, token = revision;
      releaseChildhoodDrag(); childhoodClickUntil = performance.now() + 500;
      if (!cancelled && (distance >= 70 || distance < 5)) { meetChildhood(); return; }
      play(head, [
        { transform: head.style.transform || headTransform(index) },
        { transform: headTransform(index) }
      ], { duration: compactMotion ? 100 : 320, easing: "ease-out" }, token);
    };
    head.addEventListener("pointerup", event => end(event));
    head.addEventListener("pointercancel", event => end(event, true));
    head.addEventListener("lostpointercapture", event => end(event, true));
    head.addEventListener("click", () => {
      if (performance.now() >= childhoodClickUntil) meetChildhood();
    });
  });
  byId("ritual-action").addEventListener("click", () => {
    if (state === "wish-ready") finishAction();
  });
  byId("wish-again").addEventListener("click", () => {
    if (state === "time-stopped" || state === "origin-note") start();
  });
  byId("ritual-continue").addEventListener("click", () => {
    if (state === "time-stopped") { highlightPhoto(revision); return; }
    if (state !== "origin-note") return;
    byId("ritual-continue").hidden = true;
    byId("wish-again").hidden = true;
    setState("memories-opening");
    root.dispatchEvent(new CustomEvent("gift:memories-ready", { bubbles: true }));
  });
  function nextInfo() {
    const labels = {
      "cake-arriving": "跳过蛋糕动画，进入时间盘",
      "cake-transforming": "直接进入时间盘", "childhood-arriving": "直接进入时间盘",
      "childhood-waiting": "让两个头像碰在一起", "childhood-meeting": "直接进入时间盘",
      "childhood-revealing": "直接进入时间盘", "childhood-closer": "直接进入时间盘",
      "childhood-unfolding": "直接进入时间盘", "childhood-wishing": "直接进入时间盘",
      "wish-ready": "开始五秒许愿",
      wishing: "提前吹灭蜡烛，展开回忆",
      "candles-blowing": "直接进入时间盘",
      "photos-scattering": "直接进入时间盘", "photos-gathering": "直接进入时间盘", "time-spinning": "让时间盘直接定格",
      "time-stopped": "打开五月一日的照片", "origin-peeking": "直接翻到照片背面",
      "origin-pulling": "直接拉出小纸条", "origin-note": "进入胶片回忆"
    };
    return { enabled: !!labels[state], label: labels[state] || "正在切换画面", end: false };
  }
  async function next() {
    if (!nextInfo().enabled) return;
    if (state === "childhood-waiting") await meetChildhood();
    else if (state === "wish-ready") finishAction();
    else if (state === "wishing") {
      if (countFinish) {
        cancelAnimationFrame(frame);
        const finish = countFinish; countFinish = null;
        root.dataset.wishSeconds = "0";
        byId("wish-countdown").hidden = true; finish(true);
      }
    } else if (["cake-arriving", "cake-transforming", "childhood-arriving", "childhood-meeting",
      "childhood-revealing", "childhood-closer", "childhood-unfolding", "childhood-wishing",
      "candles-blowing", "photos-scattering", "photos-gathering", "time-spinning"].includes(state))
      await start(callbacks, { from: "time", reuse: true, hold: true });
    else if (state === "time-stopped") await highlightPhoto(revision);
    else if (state === "origin-peeking") await flipOrigin(true);
    else if (state === "origin-pulling") await extractOriginNote(true);
    else if (state === "origin-note") {
      byId("ritual-continue").hidden = true; byId("wish-again").hidden = true;
      setState("memories-opening"); root.dispatchEvent(new CustomEvent("gift:memories-ready", { bubbles: true }));
    }
  }
  addEventListener("resize", resize);
  if ("ResizeObserver" in window) {
    const observer = new ResizeObserver(resize);
    observer.observe(byId("ritual-visual"));
    observer.observe(root.querySelector(".ritual-caption"));
  }
  return { start, reset, resize, prepare, next, nextInfo };
})();
