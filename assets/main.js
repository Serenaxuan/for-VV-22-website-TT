"use strict";

// 全部位置以甜甜底图的 2560 × 1440 画布为基准。
const GIFT_CONFIG = {
  width: 2560, height: 1440,
  introPhoto: "./images/开场成年例图.webp?v=20261225-load1",
  positions: {
    computer: { x: 70, y: 110, width: 555 },
    coat: { x: 130, y: 635, width: 555 },
    football: { x: 1510, y: 1110, width: 260 },
    hat: { x: 2170, y: 1110, width: 245 },
    balloon: { x: 190, y: 70, width: 650 },
    vv: { x: 600, y: 0, width: 1200 }
  },
  // 早期气球是原 PNG 的一部分，只有电脑阶段显示这个独立气球。
  finalScene: { vvMaxX: 290, balloonOffsetX: -100, balloonOffsetY: 70 },
  endingScene: { x: 40, y: 160, width: 620 },
  tiantianHead: { x: 1710, y: 185, width: 735, height: 705 },
  zones: [
    { x: 700, y: 850, rx: 225, ry: 255, label: "穿在这里" },
    { x: 700, y: 1290, rx: 225, ry: 160, label: "放到脚下" },
    { x: 770, y: 155, rx: 190, ry: 170, label: "生日帽戴这里" },
    { x: 980, y: 770, rx: 250, ry: 235, label: "电脑给 VV" }
  ],
  steps: [
    { item: "coat", asset: "coatVV", form: "医生v", title: "给 VV 穿上白大褂", hint: "拖动白大褂到 VV 身上" },
    { item: "football", asset: "footballVV", form: "医生足球男v", title: "把足球放到 VV 脚下", hint: "拖动足球到 VV 脚下" },
    { item: "hat", asset: "footballVV", form: "医生足球生日v", title: "给寿星戴上生日帽", hint: "拖动生日帽到 VV 头上" },
    { item: "computer", asset: "computerVV", form: "终极形态：医生足球科研v", title: "把电脑交给 VV", hint: "拖动电脑到 VV 手边" }
  ]
};
const $ = id => document.getElementById(id);
const page = $("page"), scene = $("scene"), world = $("world"), items = $("items");
const status = $("status"), zoneElement = $("drop-zone"), bubble = $("birthday-bubble");
const fog = $("fog"), fogSurface = $("fog-surface"), ctx = fog.getContext("2d");
const mist = document.createElement("canvas"), mistCtx = mist.getContext("2d");
const letters = document.createElement("canvas"), letterCtx = letters.getContext("2d");
const letterEdge = document.createElement("canvas"), edgeCtx = letterEdge.getContext("2d");
const coverage = document.createElement("canvas");
coverage.width = 96; coverage.height = 64;
const coverageCtx = coverage.getContext("2d", { willReadFrequently: true });
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const sprites = {}, masks = {};
let phase = "loading", step = 0, selected = null, drag = null, activePointer = null;
let scale = 1, worldLeft = 0, worldTop = 0, topZ = 10, resizeFrame = 0;
let timers = [], animations = [], runId = 0, wornHat = false;
let introPhoto = null, pixelRatio = 1, introStart = 0, introFrame = 0, celebrationFrame = 0;
let fogPointer = null, lastFogPoint = null, fogMoves = 0, wipeMarks = [];
let formTimer = 0, formFrame = 0;
let gameCheckpoints = [], birthdayCheckpoint = null;
let sceneAssetsReady = false, openingStarted = false, pendingReveal = false;

function later(fn, ms) { const id = setTimeout(fn, ms); timers.push(id); return id; }
function setPhase(value) {
  phase = value; page.dataset.phase = value;
  if (value === "playing") {
    BirthdayRitual.prepare();
    BirthdayArchive.prepare();
  }
  if (value === "question") birthdayCheckpoint = captureGame();
  updateBackButton();
}
function announce(text) { status.textContent = text; }
function captureGame() {
  return { step, wornHat, sprites: Object.fromEntries(Object.entries(sprites).map(([id, s]) =>
    [id, { x: s.x, y: s.y, z: s.z, consumed: s.consumed, asset: s.asset, hidden: s.element.hidden }])) };
}
function updateBackButton() {
  const active = { "2": "wish", "3": "film", "4": "heart", "5": "travel", "6": "booth" }[page.dataset.chapter] || "dress";
  for (const button of $("chapter-nav").querySelectorAll("button")) {
    if (button.dataset.chapterLink === active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
    button.disabled = !sceneAssetsReady;
  }
  $("replay").disabled = !sceneAssetsReady;
}
function restoreGame(checkpoint, question = false) {
  if (!checkpoint) return;
  begin(false, { invitation: true, preserveHistory: true });
  step = checkpoint.step; wornHat = checkpoint.wornHat;
  for (const [id, saved] of Object.entries(checkpoint.sprites)) {
    const sprite = sprites[id];
    Object.assign(sprite, { x: saved.x, y: saved.y, z: saved.z, consumed: saved.consumed });
    setSpriteAsset(sprite, saved.asset); sprite.element.hidden = saved.hidden;
    sprite.element.style.visibility = "visible"; place(sprite);
  }
  $("worn-hat").hidden = !wornHat;
  items.inert = false; bubble.hidden = !question;
  setPhase(question ? "question" : "playing");
  if (question) setDialogue("birthday");
  updateStep(); layout();
  (question ? $("yes") : sprites[GIFT_CONFIG.steps[step].item].element).focus({ preventScroll: true });
  announce(question ? "生日告白还在这里，想听几遍都陪你。" : "慢慢来，上一份小惊喜也陪你再看一遍。");
}
function isInteractive() { return ["playing", "question", "complete"].includes(phase); }
function cancelMotion(preserveArchive = false) {
  timers.forEach(clearTimeout); timers = [];
  animations.forEach(a => a.cancel()); animations = [];
  cancelAnimationFrame(introFrame); cancelAnimationFrame(celebrationFrame);
  hideFormBubble();
  BirthdayRitual.reset();
  if (preserveArchive) BirthdayArchive.suspend();
  else BirthdayArchive.reset();
  const c = $("celebration");
  c.getContext("2d").clearRect(0, 0, c.width, c.height);
}
function setSpriteAsset(sprite, key) {
  sprite.asset = key;
  if (sceneAssetsReady) sprite.element.querySelector("img").src = GIFT_ASSETS[key].src;
}
function place(sprite) {
  Object.assign(sprite.element.style, {
    left: `${sprite.x}px`, top: `${sprite.y}px`, width: `${sprite.width}px`,
    height: `${sprite.height}px`, zIndex: sprite.z
  });
  if (!bubble.hidden && phase === "question") positionBubble(page.clientWidth, page.clientHeight);
}
function layout() {
  const w = page.clientWidth, h = page.clientHeight;
  scale = Math.min(w / GIFT_CONFIG.width, h / GIFT_CONFIG.height);
  worldLeft = (w - GIFT_CONFIG.width * scale) / 2;
  worldTop = (h - GIFT_CONFIG.height * scale) / 2;
  world.style.left = `${worldLeft}px`; world.style.top = `${worldTop}px`;
  world.style.transform = `scale(${scale})`;
  page.style.setProperty("--scene-scale", scale);
  positionBubble(w, h); positionEnding(w, h); positionFormBubble(w, h); updateZone();
}
function positionEnding(w, h) {
  const ending = $("ending");
  if (ending.hidden) return;
  const portrait = w / h <= .8, pos = GIFT_CONFIG.endingScene;
  ending.dataset.layout = portrait ? "portrait" : "scene";
  ending.style.width = `${portrait ? Math.min(w * .86, 420) : pos.width * scale}px`;
  ending.style.left = `${portrait ? (w - ending.offsetWidth) / 2 : worldLeft + pos.x * scale}px`;
  ending.style.top = `${portrait ? Math.max(88, worldTop - ending.offsetHeight - 25)
    : Math.max(55, worldTop + pos.y * scale)}px`;
}
function spriteRect(sprite) {
  const a = GIFT_ASSETS[sprite.asset], b = a.subjectBounds || a.bounds;
  const r = sprite.width / a.width * scale;
  return { left: worldLeft + sprite.x * scale + b[0] * r,
    top: worldTop + sprite.y * scale + b[1] * r,
    right: worldLeft + sprite.x * scale + b[2] * r,
    bottom: worldTop + sprite.y * scale + b[3] * r };
}
function overlaps(a, b, gap = 12) {
  return a.left < b.right + gap && a.right > b.left - gap
    && a.top < b.bottom + gap && a.bottom > b.top - gap;
}
function positionFormBubble(w, h) {
  const form = $("form-bubble");
  if (form.hidden) return;
  const vv = sprites.vv, asset = GIFT_ASSETS[vv.asset], bounds = asset.subjectBounds || asset.bounds;
  // 读取正在移动的人物位置，气泡随拖动和入场动画跟随。
  const rendered = vv.element.getBoundingClientRect(), ratio = rendered.width / asset.width;
  const body = { left: rendered.left + bounds[0] * ratio, top: rendered.top + bounds[1] * ratio,
    right: rendered.left + bounds[2] * ratio, bottom: rendered.top + bounds[3] * ratio };
  const head = GIFT_CONFIG.tiantianHead;
  const protectedRects = [body, { left: worldLeft + head.x * scale, top: worldTop + head.y * scale,
    right: worldLeft + (head.x + head.width) * scale, bottom: worldTop + (head.y + head.height) * scale }];
  Object.values(sprites).filter(s => s.id !== "vv" && !s.element.hidden)
    .forEach(s => protectedRects.push(spriteRect(s)));
  if (wornHat) protectedRects.push($("worn-hat").getBoundingClientRect());
  form.style.maxWidth = `${Math.min(340, w - 32)}px`;
  const minTop = h <= 500 ? 44 : 65;
  function findPosition() {
    const bw = form.offsetWidth, bh = form.offsetHeight, center = (w - bw) / 2;
    const left = body.left - bw - 28;
    const above = { left: center, top: Math.max(minTop, worldTop - bh - 22), anchor: "below" };
    const below = { left: center, top: worldTop + 1440 * scale + 22, anchor: "above" };
    const choices = [];
    if (w / h <= .8) choices.push(above, below);
    choices.push(
      { left, top: body.top + (body.bottom - body.top) * .55, anchor: "right" },
      { left, top: body.bottom - bh - 115 * scale, anchor: "right" },
      above, below,
      { left: w - bw - 16, top: worldTop + (head.y + head.height) * scale + 40, anchor: "left" }
    );
    const fits = p => p.left >= 12 && p.left + bw <= w - 12 && p.top >= minTop
      && p.top + bh <= h - 12 && protectedRects.every(r => !overlaps(
        { left: p.left, top: p.top, right: p.left + bw, bottom: p.top + bh }, r, 18));
    const preferred = choices.find(fits);
    if (preferred) return preferred;
    for (const x of [left, 16, center, w - bw - 16]) {
      for (let y = minTop; y <= h - bh - 12; y += 16) {
        const p = { left: x, top: y, anchor: "none" };
        if (fits(p)) return p;
      }
    }
    return null;
  }
  let position = findPosition();
  if (!position) { form.style.maxWidth = `${Math.min(210, w - 32)}px`; position = findPosition(); }
  form.classList.toggle("waiting-for-space", !position);
  if (!position) return;
  form.dataset.anchor = position.anchor;
  form.style.left = `${position.left}px`; form.style.top = `${position.top}px`;
}
function hideFormBubble() {
  clearTimeout(formTimer); cancelAnimationFrame(formFrame);
  $("form-bubble").hidden = true; page.dataset.formVisible = "false";
}
function showFormBubble(text, { duration = 2600, onDone } = {}) {
  hideFormBubble();
  const form = $("form-bubble"), title = $("form-title"), currentRun = runId;
  title.replaceChildren();
  if (text.startsWith("终极形态：")) {
    const prefix = document.createElement("span");
    prefix.className = "form-prefix"; prefix.textContent = "终极形态：";
    title.append(prefix, document.createTextNode(text.slice(5)));
  } else title.textContent = text;
  form.classList.remove("waiting-for-space"); void form.offsetWidth;
  form.hidden = false; page.dataset.formVisible = "true";
  function follow() {
    if (form.hidden || currentRun !== runId) return;
    positionFormBubble(page.clientWidth, page.clientHeight);
    formFrame = requestAnimationFrame(follow);
  }
  follow();
  formTimer = later(() => {
    hideFormBubble();
    if (currentRun === runId) onDone?.();
  }, duration);
}
function positionBubble(w, h) {
  if (bubble.hidden) return;
  if (bubble.dataset.kind === "invitation") {
    bubble.style.width = "";
    bubble.dataset.compact = "normal";
    bubble.classList.remove("waiting-for-space");
    bubble.classList.add("no-tail");
    bubble.style.left = `${(w - bubble.offsetWidth) / 2}px`;
    bubble.style.top = `${(h - bubble.offsetHeight) / 2}px`;
    return;
  }
  const portrait = w / h <= .8, compact = h <= 500 && w >= h;
  const head = GIFT_CONFIG.tiantianHead;
  const face = { left: worldLeft + head.x * scale, top: worldTop + head.y * scale,
    right: worldLeft + (head.x + head.width) * scale,
    bottom: worldTop + (head.y + head.height) * scale };
  const protectedRects = [face];
  if (phase === "question") {
    protectedRects.push(spriteRect(sprites.vv));
    if (wornHat) protectedRects.push($("worn-hat").getBoundingClientRect());
    if (!sprites.balloon.element.hidden) protectedRects.push(spriteRect(sprites.balloon));
    protectedRects.push($("chapter-nav").getBoundingClientRect());
  }
  let width = portrait ? Math.min(265, w - 24) : compact ? Math.min(240, w - 24)
    : Math.min(310, Math.max(260, w * .23));
  // 短横屏采用两行排版，整块对话留在 VV 右侧的空白里。
  const roomOnRight = phase === "question" ? w - spriteRect(sprites.vv).right - 28 : width;
  const stacked = compact && roomOnRight < 300;
  if (stacked) width = Math.max(180, Math.min(width, roomOnRight));
  bubble.dataset.compact = stacked ? "stacked" : "normal";
  bubble.style.width = `${width}px`;
  bubble.classList.remove("no-tail");
  const minTop = compact ? 44 : 62;
  function candidates() {
    const bw = bubble.offsetWidth, bh = bubble.offsetHeight;
    const right = w - bw - 16, center = (w - bw) / 2;
    const belowScene = worldTop + GIFT_CONFIG.height * scale + 48;
    const choices = [];
    if (compact && phase === "question") choices.push({
      left: spriteRect(sprites.vv).right + 14, top: face.bottom + 14, anchor: "below", noTail: true
    });
    if (portrait) choices.push({ left: center, top: belowScene, anchor: "below" });
    choices.push(
      { left: right, top: face.top - bh - 46, anchor: "above" },
      { left: right, top: face.bottom + 46, anchor: "below" },
      { left: right, top: face.top - bh - 14, anchor: "above", noTail: true },
      { left: right, top: face.bottom + 14, anchor: "below", noTail: true },
      { left: face.left - bw - 46, top: Math.max(minTop, face.top), anchor: "side" },
      { left: center, top: worldTop - bh - 24, anchor: "below", noTail: true }
    );
    const fits = c => {
      const tail = c.noTail ? 0 : 34;
      const r = { left: c.left, top: c.top - (c.anchor === "below" ? tail : 0),
        right: c.left + bw + (c.anchor === "side" ? tail : 0),
        bottom: c.top + bh + (c.anchor === "above" ? tail : 0) };
      return c.left >= 12 && c.top >= minTop && r.right <= w - 12 && r.bottom <= h - 12
        && protectedRects.every(p => !overlaps(r, p, compact ? 6 : 12));
    };
    const preferred = choices.find(fits);
    if (preferred) return preferred;
    // 人物自由移动后也重新找空位，不只检查甜甜的脸。
    for (const left of [right, center, 16]) {
      for (let top = minTop; top <= h - bh - 12; top += 18) {
        const c = { left, top, anchor: "above", noTail: true };
        if (fits(c)) return c;
      }
    }
    return null;
  }
  let position = candidates();
  if (!position) {
    bubble.dataset.compact = "stacked";
    bubble.style.width = `${Math.min(width, 190)}px`;
    position = candidates();
  }
  // 极端拖动导致暂时没有空位时，先收起气泡，停止拖动后自动恢复。
  bubble.classList.toggle("waiting-for-space", !position);
  if (!position) return;
  bubble.classList.toggle("no-tail", !!position.noTail);
  bubble.dataset.anchor = position.anchor;
  bubble.style.left = `${position.left}px`; bubble.style.top = `${position.top}px`;
}
function setDialogue(kind) {
  bubble.dataset.kind = kind;
  $("bubble-message").innerHTML = kind === "invitation"
    ? "Round1<br><span>VV换装小游戏</span><br>Are you ready?" : "Happy birthday<br><span>QQ 我呀。</span>";
  bubble.setAttribute("aria-label", kind === "invitation" ? "甜甜邀请你玩游戏" : "甜甜的生日祝福");
  $("bubble-reply").textContent = "";
  $("yes").disabled = false; $("no").disabled = false;
  bubble.classList.remove("leaving", "waiting-for-space");
  bubble.hidden = false; layout();
}
function pointFromEvent(event) {
  const rect = page.getBoundingClientRect();
  return { x: (event.clientX - rect.left - worldLeft) / scale,
    y: (event.clientY - rect.top - worldTop) / scale };
}
function clampPosition(sprite) {
  const b = GIFT_ASSETS[sprite.asset].bounds;
  const r = sprite.width / GIFT_ASSETS[sprite.asset].width, margin = sprite.id === "vv" ? 20 : 4;
  sprite.x = Math.max(margin - b[0] * r, Math.min(GIFT_CONFIG.width - margin - b[2] * r, sprite.x));
  sprite.y = Math.max(margin - b[1] * r, Math.min(GIFT_CONFIG.height - margin - b[3] * r, sprite.y));
}
function opaqueAt(sprite, point) {
  if (sprite.consumed || sprite.element.hidden) return false;
  const a = GIFT_ASSETS[sprite.asset], nx = (point.x - sprite.x) / sprite.width,
    ny = (point.y - sprite.y) / sprite.height;
  if (nx < 0 || nx >= 1 || ny < 0 || ny >= 1) return false;
  const index = Math.floor(ny * a.maskHeight) * a.maskWidth + Math.floor(nx * a.maskWidth);
  return !!(masks[sprite.asset][index >> 3] & (1 << (index & 7)));
}
function hitSprite(point) {
  return Object.values(sprites).sort((a, b) => b.z - a.z).find(s => opaqueAt(s, point)) || null;
}
function currentZone() {
  if (step >= GIFT_CONFIG.steps.length) return null;
  const vv = sprites.vv, local = GIFT_CONFIG.zones[step], r = vv.width / 1200;
  return { x: vv.x + local.x * r, y: vv.y + local.y * r,
    rx: local.rx * r, ry: local.ry * r, label: local.label };
}
function itemCenter(sprite) { return { x: sprite.x + sprite.width / 2, y: sprite.y + sprite.height / 2 }; }
function closeToZone(point, sprite) {
  const z = currentZone();
  if (!z) return false;
  const tx = sprite ? Math.min(sprite.width * .16, 70) : 0,
    ty = sprite ? Math.min(sprite.height * .1, 65) : 0;
  return ((point.x - z.x) / (z.rx + tx)) ** 2 + ((point.y - z.y) / (z.ry + ty)) ** 2 <= 1;
}
function updateZone(over = false) {
  const z = currentZone();
  const visible = z && isInteractive()
    && (selected === GIFT_CONFIG.steps[step]?.item || drag?.id === GIFT_CONFIG.steps[step]?.item);
  zoneElement.classList.toggle("visible", !!visible);
  zoneElement.classList.toggle("over", !!visible && over);
  if (!z) return;
  Object.assign(zoneElement.style, { left: `${z.x - z.rx}px`, top: `${z.y - z.ry}px`,
    width: `${z.rx * 2}px`, height: `${z.ry * 2}px` });
  $("drop-label").textContent = z.label;
}
function select(id) {
  selected = id;
  Object.values(sprites).forEach(s => s.element.classList.toggle("selected", s.id === id));
  updateZone();
  if (id && !["vv", "balloon"].includes(id)) {
    const name = { coat: "白大褂", football: "足球", hat: "生日帽", computer: "电脑" }[id];
    announce(`已选中${name}，再点 VV，或拖到提示位置。`);
  }
}
function updateStep() {
  page.dataset.step = step;
  $("step-number").textContent = `${String(Math.min(step + 1, 4)).padStart(2, "0")} / 04`;
  $("step-title").textContent = GIFT_CONFIG.steps[step]?.title || "甜甜有话想对你说";
  if (step < 4) $("hint-text").textContent = GIFT_CONFIG.steps[step].hint;
  updateZone();
  updateBackButton();
}
function sparkle() {
  const vv = sprites.vv;
  for (let i = 0; i < 7; i++) {
    const el = document.createElement("span");
    el.className = "sparkle"; el.textContent = i % 2 ? "♡" : "✦";
    el.style.left = `${vv.x + 300 + Math.random() * 470}px`;
    el.style.top = `${vv.y + 580 + Math.random() * 400}px`;
    el.style.animationDelay = `${i * .045}s`;
    $("sparkles").append(el); later(() => el.remove(), 1600);
  }
}
function celebrateHat(byKeyboard) {
  setPhase("celebrating"); items.inert = true;
  const canvas = $("celebration"), context = canvas.getContext("2d");
  const started = performance.now(), duration = reducedMotion.matches ? 850 : 3300;
  const colors = ["#df88a8", "#91bad8", "#c7ace0", "#eac57b", "#f8f2dd"];
  const ribbons = Array.from({ length: 115 }, (_, i) => ({
    x: Math.random(), y: -.35 - Math.random() * .5, sway: Math.random() * 75 + 20,
    speed: .65 + Math.random() * .75, angle: Math.random() * Math.PI,
    color: colors[i % colors.length], delay: Math.random() * .5
  }));
  const rays = Array.from({ length: 54 }, (_, i) => ({
    angle: i % 18 / 18 * Math.PI * 2, group: Math.floor(i / 18),
    color: colors[i % colors.length]
  }));
  function frame(time) {
    const w = page.clientWidth, h = page.clientHeight, ratio = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0); context.clearRect(0, 0, w, h);
    const t = (time - started) / 1000;
    if (!reducedMotion.matches) {
      rays.forEach(ray => {
        const age = t - .22 - ray.group * .17;
        if (age <= 0 || age > 1.05) return;
        const x = w * [.24, .52, .77][ray.group], y = h * [.24, .16, .27][ray.group];
        const distance = Math.min(w, h) * .17 * (1 - Math.exp(-age * 3));
        const tail = Math.max(2, 20 * (1 - age));
        context.globalAlpha = Math.max(0, 1 - age);
        context.strokeStyle = ray.color; context.lineWidth = 2.5;
        context.beginPath();
        context.moveTo(x + Math.cos(ray.angle) * (distance - tail), y + Math.sin(ray.angle) * (distance - tail));
        context.lineTo(x + Math.cos(ray.angle) * distance, y + Math.sin(ray.angle) * distance);
        context.stroke();
      });
      ribbons.forEach(ribbon => {
        const age = Math.max(0, t - ribbon.delay);
        const x = ribbon.x * w + Math.sin(age * 2.5 + ribbon.angle) * ribbon.sway;
        const y = (ribbon.y + age * ribbon.speed * .48) * h;
        context.save(); context.translate(x, y); context.rotate(ribbon.angle + age * 3);
        context.globalAlpha = Math.min(1, Math.max(0, (3.3 - t) * 1.6));
        context.fillStyle = ribbon.color;
        context.fillRect(-3, -8, 6, 16); context.restore();
      });
    }
    context.globalAlpha = 1;
    if (time - started < duration) celebrationFrame = requestAnimationFrame(frame);
    else context.clearRect(0, 0, w, h);
  }
  celebrationFrame = requestAnimationFrame(frame);
  later(() => {
    setPhase("playing"); items.inert = false;
    announce("医生足球生日v，最后把电脑交给 VV。");
    if (byKeyboard) sprites.computer.element.focus({ preventScroll: true });
  }, duration + 80);
}
function applyItem(id, byClick = false, instant = false) {
  if (step >= 4 || !isInteractive()) return false;
  const next = GIFT_CONFIG.steps[step];
  if (id !== next.item) {
    $("hint-text").textContent = `先${next.title}`;
    announce(`先${next.title}。`);
    later(() => { if (step < 4) $("hint-text").textContent = GIFT_CONFIG.steps[step].hint; }, 2200);
    return false;
  }
  gameCheckpoints[step] = captureGame();
  const sprite = sprites[id];
  sprite.consumed = true; sprite.element.hidden = true; select(null);
  setSpriteAsset(sprites.vv, next.asset);
  if (id === "hat") wornHat = true;
  $("worn-hat").hidden = !wornHat;
  sprites.vv.element.classList.remove("pop"); void sprites.vv.element.offsetWidth;
  if (!instant) sprites.vv.element.classList.add("pop");
  clampPosition(sprites.vv); place(sprites.vv); if (!instant) sparkle();
  step++; updateStep();
  if (id !== "computer" && !instant) {
    showFormBubble(next.form, { duration: id === "hat" ? (reducedMotion.matches ? 930 : 3380) : 2600 });
  } else hideFormBubble();
  announce(["", "白大褂穿好啦，接着放足球。", "足球放好了，给寿星戴上生日帽吧。",
    "生日帽戴好啦，最后把电脑交给 VV。", "全部完成，甜甜有话想对你说。"][step]);
  if (id === "hat" && !instant) celebrateHat(byClick);
  else if (byClick && step < 4) sprites[GIFT_CONFIG.steps[step].item].element.focus({ preventScroll: true });
  if (step === 4) arrangeFinalScene(byClick, instant);
  return true;
}
function arrangeFinalScene(byClick, instant = false) {
  setPhase("arranging"); items.inert = true;
  const currentRun = runId, vv = sprites.vv, balloon = sprites.balloon;
  const before = [vv, balloon].map(s => ({ x: s.x, y: s.y }));
  vv.x = Math.min(vv.x, GIFT_CONFIG.finalScene.vvMaxX); vv.y = 0; clampPosition(vv);
  balloon.x = vv.x + GIFT_CONFIG.finalScene.balloonOffsetX;
  balloon.y = vv.y + GIFT_CONFIG.finalScene.balloonOffsetY;
  clampPosition(balloon); balloon.element.hidden = false;
  if (instant) {
    place(vv); place(balloon); setPhase("question"); items.inert = false;
    setDialogue("birthday"); announce("换装完成，甜甜有话想对你说。"); return;
  }
  const moves = [vv, balloon].map((sprite, i) => {
    place(sprite);
    const a = sprite.element.animate([
      { left: `${before[i].x}px`, top: `${before[i].y}px`, opacity: i ? 0 : 1 },
      { left: `${sprite.x}px`, top: `${sprite.y}px`, opacity: 1 }
    ], { duration: reducedMotion.matches ? 100 : 1150, easing: "cubic-bezier(.2,.7,.2,1)", fill: "both" });
    animations.push(a); return a;
  });
  Promise.all(moves.map(a => a.finished)).then(() => {
    if (currentRun !== runId) return;
    moves.forEach(a => a.cancel());
    setPhase("transformed");
    showFormBubble(GIFT_CONFIG.steps[3].form, { onDone: () => {
      setPhase("question"); items.inert = false; setDialogue("birthday");
      announce("甜甜说：Happy birthday QQ 我呀。选择 Yes，或者点气球让它飞走。");
      if (byClick) $("yes").focus({ preventScroll: true });
    } });
    announce("终极形态：医生足球科研v。");
  }).catch(() => {});
}
scene.addEventListener("pointerdown", event => {
  if (!isInteractive() || activePointer !== null || (event.pointerType === "mouse" && event.button !== 0)) return;
  const point = pointFromEvent(event), sprite = hitSprite(point);
  if (!sprite) { select(null); return; }
  activePointer = event.pointerId;
  drag = { id: sprite.id, start: point, original: { x: sprite.x, y: sprite.y }, oldSelected: selected, moved: false };
  // VV 永远高于其他贴纸；拖动气球也不能把它提到人物上方。
  if (sprite.id !== "vv") sprite.z = topZ = topZ >= 18 ? 11 : topZ + 1;
  else sprite.z = 20;
  place(sprite); scene.setPointerCapture(event.pointerId); event.preventDefault();
});
scene.addEventListener("pointermove", event => {
  if (!isInteractive()) return;
  const point = pointFromEvent(event);
  if (!drag) {
    const hit = hitSprite(point);
    Object.values(sprites).forEach(s => s.element.classList.toggle("hot", s === hit));
    scene.style.cursor = hit ? "grab" : "default"; return;
  }
  if (event.pointerId !== activePointer) return;
  const sprite = sprites[drag.id];
  if (Math.hypot(point.x - drag.start.x, point.y - drag.start.y) * scale > 5) drag.moved = true;
  if (!drag.moved) return;
  if (selected) select(null);
  sprite.element.classList.add("dragging");
  sprite.x = drag.original.x + point.x - drag.start.x; sprite.y = drag.original.y + point.y - drag.start.y;
  clampPosition(sprite); place(sprite); scene.style.cursor = "grabbing";
  updateZone(closeToZone(itemCenter(sprite), sprite)); event.preventDefault();
});
function finishDrag(event, cancelled = false) {
  if (!drag || event.pointerId !== activePointer) return;
  const finished = drag, sprite = sprites[finished.id];
  sprite.element.classList.remove("dragging"); drag = null; activePointer = null; scene.style.cursor = "default";
  if (scene.hasPointerCapture(event.pointerId)) scene.releasePointerCapture(event.pointerId);
  if (cancelled) { sprite.x = finished.original.x; sprite.y = finished.original.y; place(sprite); }
  else if (finished.moved) {
    if (GIFT_CONFIG.steps.some(s => s.item === sprite.id) && closeToZone(itemCenter(sprite), sprite)) applyItem(sprite.id);
    else if (GIFT_CONFIG.steps.some(s => s.item === sprite.id) && opaqueAt(sprites.vv, itemCenter(sprite))) {
      if (sprite.id !== GIFT_CONFIG.steps[step]?.item) applyItem(sprite.id);
      else announce("再靠近提示的身体部位一点，就可以放好啦。");
    }
  } else if (sprite.id === "balloon") releaseBalloon();
  else if (sprite.id === "vv" && finished.oldSelected && !["vv", "balloon"].includes(finished.oldSelected))
    applyItem(finished.oldSelected, true);
  else select(selected === sprite.id ? null : sprite.id);
  updateZone();
  if (!bubble.hidden) positionBubble(page.clientWidth, page.clientHeight);
}
scene.addEventListener("pointerup", e => finishDrag(e));
scene.addEventListener("pointercancel", e => finishDrag(e, true));
scene.addEventListener("lostpointercapture", e => { if (drag && e.pointerId === activePointer) finishDrag(e, true); });
scene.addEventListener("pointerleave", () => {
  if (!drag) { Object.values(sprites).forEach(s => s.element.classList.remove("hot")); scene.style.cursor = "default"; }
});
Object.keys(GIFT_CONFIG.positions).forEach((id, i) => {
  const element = $(id), a = GIFT_ASSETS[id], pos = GIFT_CONFIG.positions[id];
  sprites[id] = { id, element, asset: id, x: pos.x, y: pos.y, width: pos.width,
    height: pos.width * a.height / a.width, z: id === "vv" ? 20 : 5, consumed: false };
  element.style.setProperty("--arrival-delay", `${i * .08}s`);
  setSpriteAsset(sprites[id], id); place(sprites[id]);
  element.addEventListener("keydown", event => {
    if (!isInteractive()) return;
    const sprite = sprites[id];
    if (event.key === "Escape") { select(null); return; }
    if (["Enter", " "].includes(event.key)) {
      event.preventDefault();
      if (id === "balloon") releaseBalloon();
      else if (id === "vv" && selected && !["vv", "balloon"].includes(selected)) applyItem(selected, true);
      else select(selected === id ? null : id);
      return;
    }
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (arrows[event.key]) {
      event.preventDefault();
      const distance = (event.shiftKey ? 30 : 10) / scale;
      sprite.x += arrows[event.key][0] * distance; sprite.y += arrows[event.key][1] * distance;
      clampPosition(sprite); place(sprite); updateZone();
    }
  });
});
Object.entries(GIFT_ASSETS).forEach(([key, a]) => {
  masks[key] = Uint8Array.from(atob(a.mask), c => c.charCodeAt(0));
});
$("no").addEventListener("click", () => {
  if (!["invitation", "question"].includes(phase)) return;
  $("bubble-reply").textContent = phase === "invitation" ? "没关系，我在这里等你 ♡" : "那我等你再选一次 ♡";
  layout();
  announce(phase === "invitation" ? "准备好了，再选 Yes，我们一起玩。" : "气球留在这里，可以继续选择 Yes。");
});
$("yes").addEventListener("click", event => {
  if (phase === "invitation") startGame(event.detail === 0);
  else releaseBalloon();
});
function startGame(byKeyboard, instant = false) {
  if (phase !== "invitation") return;
  setPhase("entering"); bubble.classList.add("leaving");
  $("yes").disabled = true; $("no").disabled = true;
  if (instant) {
    bubble.hidden = true; sprites.vv.element.style.visibility = "visible";
    setPhase("playing"); items.inert = false; announce("直接进入换装小游戏。"); return;
  }
  later(() => { bubble.hidden = true; }, reducedMotion.matches ? 0 : 450);
  sprites.vv.element.style.visibility = "visible";
  const a = sprites.vv.element.animate([
    { transform: "translateY(65px)", opacity: 0 }, { transform: "translateY(0)", opacity: 1 }
  ], { duration: reducedMotion.matches ? 100 : 1100, easing: "cubic-bezier(.2,.7,.2,1)" });
  animations.push(a);
  later(() => {
    setPhase("playing"); items.inert = false;
    announce("VV 到啦。第一步，给 VV 穿上白大褂。");
    if (byKeyboard) sprites.coat.element.focus({ preventScroll: true });
  }, reducedMotion.matches ? 120 : 1200);
}
function releaseBalloon(instant = false) {
  if (phase !== "question") return;
  setPhase("reuniting"); select(null); items.inert = true;
  $("yes").disabled = true; $("no").disabled = true; bubble.classList.add("leaving");
  page.dataset.endingScene = "true";
  announce("甜甜来找你啦。把愿望放进气球，慢慢飞向天空。");
  const sprite = sprites.balloon, currentRun = runId;
  later(() => { bubble.hidden = true; }, reducedMotion.matches ? 0 : 500);
  const tiantian = $("tiantian"), asset = GIFT_ASSETS.tiantian;
  const vv = sprites.vv, vvAsset = GIFT_ASSETS[vv.asset];
  const bounds = vvAsset.subjectBounds, right = vv.x + bounds[2] * vv.width / vvAsset.width;
  // 和 VV 脚底对齐，留下小间距；保持 VV 的图层最高。
  const bodyBounds = asset.bodyBounds || asset.bounds;
  const x = Math.min(GIFT_CONFIG.width - asset.width - 45, right + 36 - bodyBounds[0]);
  const y = vv.y + bounds[3] * vv.width / vvAsset.width - asset.bounds[3];
  Object.assign(tiantian.style, { left: `${x}px`, top: `${y}px`,
    width: `${asset.width}px`, height: `${asset.height}px` });
  if (instant) {
    tiantian.hidden = false; sprite.element.hidden = true; bubble.hidden = true;
    setPhase("complete"); items.inert = false; $("ending").hidden = false; layout();
    announce("Happy 22nd Birthday, VV。生日快乐，我的 VV。"); return;
  }
  later(() => {
    tiantian.hidden = false;
    const arrival = tiantian.animate([
      { transform: `translateY(${-y - asset.height - 100}px)`, opacity: 0 },
      { transform: "translateY(15px)", opacity: 1, offset: .88 },
      { transform: "translateY(0)", opacity: 1 }
    ], { duration: reducedMotion.matches ? 100 : 1850, easing: "cubic-bezier(.2,.7,.2,1)" });
    animations.push(arrival);
  }, reducedMotion.matches ? 0 : 1200);
  const travel = sprite.y + sprite.height + 240;
  const a = sprite.element.animate([
    { transform: "translate(0, 0) rotate(0deg)", opacity: 1 },
    { transform: `translate(55px, ${-travel * .18}px) rotate(4deg)`, opacity: 1, offset: .28 },
    { transform: `translate(-35px, ${-travel * .65}px) rotate(-4deg)`, opacity: 1, offset: .68 },
    { transform: `translate(100px, ${-travel}px) rotate(6deg)`, opacity: 0 }
  ], { duration: reducedMotion.matches ? 200 : 3400, easing: "cubic-bezier(.45,0,.35,1)", fill: "forwards" });
  animations.push(a);
  a.finished.then(() => {
    if (currentRun !== runId) return;
    sprite.element.hidden = true; setPhase("complete"); items.inert = false;
    $("ending").hidden = false; bubble.hidden = true; layout();
    announce("Happy 22nd Birthday, VV。生日快乐，我的 VV。");
    $("replay").focus({ preventScroll: true });
    // 给两人同框的生日祝福留出停顿，再自然接入照片蛋糕。
    later(() => {
      if (currentRun !== runId) return;
      items.inert = true; scene.inert = true;
      BirthdayRitual.start({ onPhase: setPhase, onAnnounce: announce });
    }, reducedMotion.matches ? 1800 : 3000);
  }).catch(() => {});
}

// 成年底图上的雾层逐渐形成镂空文字，用户擦开后进入 Round1。
function drawCover(context, image, w, h) {
  const r = Math.max(w / image.naturalWidth, h / image.naturalHeight);
  const iw = image.naturalWidth * r, ih = image.naturalHeight * r;
  context.drawImage(image, (w - iw) / 2, (h - ih) / 2, iw, ih);
}
function makeLetters(w, h) {
  letters.width = fog.width; letters.height = fog.height;
  letterEdge.width = fog.width; letterEdge.height = fog.height;
  letterCtx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  edgeCtx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  edgeCtx.strokeStyle = "rgba(39,62,84,.82)";
  edgeCtx.lineWidth = Math.max(2.5, Math.min(4.5, w / 380));
  edgeCtx.lineJoin = "round"; edgeCtx.textBaseline = "alphabetic";
  edgeCtx.shadowColor = "rgba(255,250,244,.75)"; edgeCtx.shadowBlur = 2;
  letterCtx.fillStyle = "#000"; letterCtx.textBaseline = "alphabetic";
  const portrait = w < 720 && w < h;
  const blockWidth = Math.min(w * (portrait ? .88 : .7), 950);
  const blockHeight = Math.min(h * .56, 530);
  const left = (w - blockWidth) / 2, cy = h * .53;
  const font = size => {
    letterCtx.font = `italic 700 ${size}px "Baskerville", "Palatino Linotype", Georgia, serif`;
    edgeCtx.font = letterCtx.font;
  };
  const write = (text, x, y) => { letterCtx.fillText(text, x, y); edgeCtx.strokeText(text, x, y); };
  const word = (text, size, x, y, available) => {
    font(size); const tw = letterCtx.measureText(text).width;
    if (tw > available) font(size * available / tw);
    write(text, x, y);
  };
  word("HAPPY", Math.min(w * (portrait ? .25 : .115), blockHeight * .28),
    left + blockWidth * .035, cy - blockHeight * .33, blockWidth * .94);
  let age = Math.min(w * (portrait ? .46 : .18), blockHeight * .47);
  font(age); let tw = letterCtx.measureText("22").width;
  font(age * .31); const suffixWidth = letterCtx.measureText("nd").width;
  const available = blockWidth * (portrait ? .78 : .69);
  if (tw + suffixWidth > available) age *= available / (tw + suffixWidth);
  const x = left + blockWidth * (portrait ? .2 : .3), y = cy + blockHeight * .08;
  font(age); tw = letterCtx.measureText("22").width; write("22", x, y);
  font(age * .31); write("nd", x + tw - age * .015, y - age * .6);
  word("BIRTHDAY", Math.min(w * (portrait ? .19 : .105), blockHeight * .285),
    left, cy + blockHeight * .42, blockWidth);
  edgeCtx.shadowBlur = 0; edgeCtx.globalCompositeOperation = "destination-out";
  edgeCtx.drawImage(letters, 0, 0, w, h);
}
function renderLetters(progress) {
  const w = page.clientWidth, h = page.clientHeight;
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1; ctx.filter = "none";
  ctx.clearRect(0, 0, w, h); ctx.drawImage(mist, 0, 0, w, h);
  if (progress > 0) {
    ctx.globalCompositeOperation = "destination-out"; ctx.globalAlpha = progress;
    ctx.filter = `blur(${(1 - progress) * 23}px)`; ctx.drawImage(letters, 0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
    ctx.filter = `blur(${(1 - progress) * 4}px)`;
    ctx.drawImage(letterEdge, 0, 0, w, h);
    ctx.globalAlpha = 1; ctx.filter = "none";
  }
}
function paintFog() {
  const w = page.clientWidth, h = page.clientHeight;
  pixelRatio = Math.min(devicePixelRatio || 1, 2);
  fog.width = Math.round(w * pixelRatio); fog.height = Math.round(h * pixelRatio);
  mist.width = fog.width; mist.height = fog.height;
  mistCtx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  mistCtx.fillStyle = "#d5e1e7"; mistCtx.fillRect(0, 0, w, h);
  if (introPhoto) {
    drawCover(mistCtx, introPhoto, w, h);
    mistCtx.filter = "blur(29px)"; drawCover(mistCtx, introPhoto, w, h); mistCtx.filter = "none";
    mistCtx.fillStyle = "rgba(217,228,232,.34)"; mistCtx.fillRect(0, 0, w, h);
  }
  for (let i = 0; i < w * h / 34; i++) {
    mistCtx.fillStyle = Math.random() > .5 ? "rgba(58,83,96,.055)" : "rgba(255,255,243,.18)";
    mistCtx.fillRect(Math.random() * w, Math.random() * h, .8, .8);
  }
  makeLetters(w, h);
  const t = phase === "intro" ? Math.max(0, Math.min(1, (performance.now() - introStart - 400) / 4300)) : 1;
  renderLetters(t * t * (3 - 2 * t));
  coverageCtx.globalCompositeOperation = "source-over";
  coverageCtx.fillStyle = "#000"; coverageCtx.fillRect(0, 0, coverage.width, coverage.height);
  wipeMarks.forEach(mark => brush({ x: mark.x * w, y: mark.y * h }, false));
}
function brush(point, record = true) {
  const w = page.clientWidth, h = page.clientHeight, radius = w < 650 ? 49 : 82;
  ctx.globalCompositeOperation = "destination-out";
  const gradient = ctx.createRadialGradient(point.x, point.y, radius * .14, point.x, point.y, radius);
  gradient.addColorStop(0, "rgba(0,0,0,.8)");
  gradient.addColorStop(.48, "rgba(0,0,0,.6)"); gradient.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = gradient; ctx.beginPath(); ctx.arc(point.x, point.y, radius, 0, Math.PI * 2); ctx.fill();
  coverageCtx.globalCompositeOperation = "destination-out";
  coverageCtx.fillStyle = "rgba(0,0,0,.5)"; coverageCtx.beginPath();
  coverageCtx.ellipse(point.x / w * 96, point.y / h * 64, radius * .64 / w * 96, radius * .64 / h * 64, 0, 0, Math.PI * 2);
  coverageCtx.fill();
  if (record) wipeMarks.push({ x: point.x / w, y: point.y / h });
}
function checkCoverage() {
  const data = coverageCtx.getImageData(0, 0, 96, 64).data;
  let erased = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 170) erased++;
  if (erased / (96 * 64) >= .24) reveal();
}
function wipe(event) {
  if (!["ready", "wiping"].includes(phase) || (event.pointerType !== "mouse" && fogPointer !== event.pointerId)) return;
  const rect = fog.getBoundingClientRect(), point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
  if (lastFogPoint) {
    const distance = Math.hypot(point.x - lastFogPoint.x, point.y - lastFogPoint.y);
    const count = Math.max(1, Math.ceil(distance / 12));
    for (let i = 1; i <= count; i++) brush({
      x: lastFogPoint.x + (point.x - lastFogPoint.x) * i / count,
      y: lastFogPoint.y + (point.y - lastFogPoint.y) * i / count
    });
  } else brush(point);
  lastFogPoint = point; setPhase("wiping");
  if (++fogMoves % 4 === 0) checkCoverage();
}
fog.addEventListener("pointerdown", event => {
  if (event.pointerType === "mouse" && event.button !== 0) return;
  if (!["ready", "wiping"].includes(phase) || fogPointer !== null) return;
  fogPointer = event.pointerId; fog.setPointerCapture(event.pointerId); wipe(event);
});
fog.addEventListener("pointermove", wipe);
function endWipe(event) {
  if (fogPointer !== null && event.pointerId !== fogPointer) return;
  if (fog.hasPointerCapture(event.pointerId)) fog.releasePointerCapture(event.pointerId);
  fogPointer = null; lastFogPoint = null;
  if (phase === "wiping") checkCoverage();
}
fog.addEventListener("pointerup", endWipe);
fog.addEventListener("pointercancel", endWipe);
fog.addEventListener("pointerleave", () => { if (fogPointer === null) lastFogPoint = null; });
fogSurface.addEventListener("keydown", event => {
  if (["ready", "wiping"].includes(phase) && ["Enter", " "].includes(event.key)) {
    event.preventDefault(); reveal();
  }
});
function reveal() {
  if (!["ready", "wiping"].includes(phase)) return;
  if (!sceneAssetsReady) {
    pendingReveal = true;
    $("load-message").textContent = "雾气擦开了，等照片准备好就继续。";
    announce("雾气擦开了，剩余照片还在加载，准备好后会自动继续。");
    return;
  }
  pendingReveal = false;
  const keyboardEntry = document.activeElement === fogSurface;
  setPhase("transitioning"); fogSurface.tabIndex = -1; fogSurface.inert = true;
  fogPointer = null; lastFogPoint = null;
  announce("雾气散开了，甜甜邀请你玩 VV 换装小游戏。");
  later(() => {
    setPhase("invitation"); setDialogue("invitation");
    announce("Round1，VV换装小游戏。Are you ready？请选择 Yes 或 No。");
    if (keyboardEntry) $("yes").focus({ preventScroll: true });
  }, reducedMotion.matches ? 100 : 1850);
}
function begin(focusInvitation = false, { invitation = false, preserveHistory = false, preserveArchive = false } = {}) {
  pendingReveal = false;
  runId++; cancelMotion(preserveArchive); setPhase("intro");
  if (!preserveHistory) { gameCheckpoints = []; birthdayCheckpoint = null; }
  const scenePointer = activePointer, wipePointer = fogPointer;
  step = 0; topZ = 10; drag = null; activePointer = null; selected = null; wornHat = false;
  fogPointer = null; lastFogPoint = null; fogMoves = 0; wipeMarks = [];
  if (scenePointer !== null && scene.hasPointerCapture(scenePointer)) scene.releasePointerCapture(scenePointer);
  if (wipePointer !== null && fog.hasPointerCapture(wipePointer)) fog.releasePointerCapture(wipePointer);
  fogSurface.inert = false; fogSurface.tabIndex = 0; page.dataset.endingScene = "false";
  delete page.dataset.chapter; scene.inert = false;
  items.inert = true; bubble.hidden = true;
  bubble.classList.remove("leaving", "waiting-for-space");
  $("ending").hidden = true; $("worn-hat").hidden = true;
  $("tiantian").hidden = true;
  $("sparkles").replaceChildren(); scene.style.cursor = "default";
  Object.values(sprites).forEach(sprite => {
    const pos = GIFT_CONFIG.positions[sprite.id];
    sprite.x = pos.x; sprite.y = pos.y; sprite.z = sprite.id === "vv" ? 20 : 5;
    sprite.consumed = false; sprite.element.hidden = sprite.id === "balloon";
    sprite.element.classList.remove("hot", "dragging", "selected", "pop");
    sprite.element.style.visibility = sprite.id === "vv" ? "hidden" : "visible";
    setSpriteAsset(sprite, sprite.id); place(sprite);
  });
  updateStep(); layout(); introStart = performance.now(); paintFog();
  if (invitation) {
    fogSurface.inert = true; fogSurface.tabIndex = -1;
    setPhase("invitation"); setDialogue("invitation");
    announce("我还在这里，等你一起打开这份小惊喜。");
    return;
  }
  announce("一份生日惊喜，正在雾气里慢慢出现。");
  const ready = () => {
    setPhase("ready"); renderLetters(1);
    announce("Happy 22nd Birthday。用鼠标或手指慢慢擦开雾气。键盘可按 Enter 继续。");
    if (focusInvitation) fogSurface.focus({ preventScroll: true });
  };
  if (reducedMotion.matches) { ready(); return; }
  function animate(time) {
    if (phase !== "intro") return;
    const t = Math.max(0, Math.min(1, (time - introStart - 400) / 4300));
    renderLetters(t * t * (3 - 2 * t));
    if (t < 1) introFrame = requestAnimationFrame(animate); else ready();
  }
  introFrame = requestAnimationFrame(animate);
}
$("replay").addEventListener("click", event => begin(event.detail === 0));
function storyCallbacks() {
  return { onPhase: setPhase, onAnnounce: announce,
    onRitual: options => BirthdayRitual.start({ onPhase: setPhase, onAnnounce: announce }, options) };
}
function navigateChapter(name) {
  if (!sceneAssetsReady) return;
  if (name === $("chapter-nav").querySelector('[aria-current="page"]')?.dataset.chapterLink) return;
  if (name === "dress") {
    begin(false, { invitation: true, preserveHistory: true, preserveArchive: true });
    $("yes").focus({ preventScroll: true });
    return;
  }
  runId++; timers.forEach(clearTimeout); timers = [];
  animations.forEach(motion => motion.cancel()); animations = [];
  cancelAnimationFrame(introFrame); cancelAnimationFrame(celebrationFrame); hideFormBubble();
  if (activePointer !== null && scene.hasPointerCapture(activePointer)) scene.releasePointerCapture(activePointer);
  if (fogPointer !== null && fog.hasPointerCapture(fogPointer)) fog.releasePointerCapture(fogPointer);
  activePointer = null; fogPointer = null; drag = null; selected = null;
  items.inert = true; scene.inert = true; fogSurface.inert = true; bubble.hidden = true;
  if (name === "wish") {
    BirthdayArchive.suspend();
    BirthdayRitual.start({ onPhase: setPhase, onAnnounce: announce });
  } else {
    BirthdayRitual.reset();
    BirthdayArchive.navigate(name, storyCallbacks());
  }
  updateBackButton();
}
$("chapter-nav").addEventListener("click", event => {
  const button = event.target.closest("[data-chapter-link]");
  if (button) navigateChapter(button.dataset.chapterLink);
});
const navigationObserver = new MutationObserver(updateBackButton);
navigationObserver.observe(page, { attributes: true, attributeFilter: ["data-chapter"] });
$("birthday-ritual").addEventListener("gift:memories-ready", () => {
  BirthdayArchive.start(storyCallbacks());
});
addEventListener("resize", () => {
  cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(() => {
    layout();
    if (["intro", "ready", "wiping"].includes(phase)) { paintFog(); lastFogPoint = null; }
  });
});
if ("ResizeObserver" in window) {
  new ResizeObserver(layout).observe(bubble);
  new ResizeObserver(layout).observe($("ending"));
}
// 固定版本地址让 HTML、CSS 和加载器共用缓存；仅失败的请求更换地址。
const imageLoads = new Map(), imageAttempts = new Map();
let initializing = false;
const pauseLoad = ms => new Promise(resolve => setTimeout(resolve, ms));

function requestImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const finish = error => {
      clearTimeout(timeout);
      image.onload = image.onerror = null;
      if (error) { image.removeAttribute("src"); reject(error); }
      else resolve(image);
    };
    const timeout = setTimeout(() => finish(new Error(`照片加载超时：${src}`)), 60000);
    image.onload = () => finish();
    image.onerror = () => finish(new Error(`无法加载照片：${src}`));
    image.src = src;
  });
}
function loadImage(src) {
  if (imageLoads.has(src)) return imageLoads.get(src);
  const pending = (async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt) {
        const message = `网络有些慢，正在自动重试照片（${attempt + 1}/3）。`;
        $("load-message").textContent = message;
        announce(message);
        await pauseLoad(700 * attempt);
      }
      const count = imageAttempts.get(src) || 0;
      imageAttempts.set(src, count + 1);
      const address = count
        ? `${src}${src.includes("?") ? "&" : "?"}retry=${Date.now()}-${count}`
        : src;
      try { return await requestImage(address); }
      catch (error) { if (attempt === 2) throw error; }
    }
  })();
  imageLoads.set(src, pending);
  pending.catch(() => { if (imageLoads.get(src) === pending) imageLoads.delete(src); });
  return pending;
}
async function loadImages(paths, onLoaded) {
  const images = new Array(paths.length), failures = [];
  let next = 0;
  // 限制同时下载的数量，避免弱网络上所有素材争抢带宽。
  await Promise.all(Array.from({ length: Math.min(3, paths.length) }, async () => {
    while (next < paths.length) {
      const index = next++;
      try {
        images[index] = await loadImage(paths[index]);
        onLoaded?.(paths[index]);
      }
      catch (error) { failures.push(error); }
    }
  }));
  if (failures.length) throw new Error(`${failures.length} 张照片暂时无法加载。`);
  return images;
}
async function waitForPixelFont() {
  if (!document.fonts) return;
  let timeout;
  try {
    await Promise.race([
      document.fonts.load('24px "Gift Pixel"', "医生足球科研 Round1"),
      new Promise(resolve => { timeout = setTimeout(resolve, 2000); })
    ]);
  } catch (error) {
    console.warn("像素字体暂时不可用，使用备用字体继续。", error);
  } finally { clearTimeout(timeout); }
}
async function initialize() {
  if (initializing || sceneAssetsReady) return;
  initializing = true;
  const retryButton = $("load-retry");
  retryButton.disabled = true; $("load-error").hidden = true;
  $("load-progress").hidden = false;
  $("load-message").textContent = "生日惊喜正在准备…";
  announce("正在加载生日照片，网络中断时会自动重试。");
  layout();
  try {
    const photos = [GIFT_CONFIG.introPhoto,
      "./images/甜甜底图.webp?v=20261225-load1", "./images/底图1.webp?v=20261225-load1"];
    const assets = Object.values(GIFT_ASSETS);
    const paths = [...photos, ...assets.map(a => a.src)], loaded = new Set();
    const onLoaded = src => {
      loaded.add(src);
      $("load-meter").max = paths.length; $("load-meter").value = loaded.size;
      $("load-count").textContent = `${loaded.size} / ${paths.length}`;
      $("load-message").textContent = pendingReveal
        ? "雾气擦开了，等照片准备好就继续。" : "生日惊喜正在准备…";
    };
    // 字体在后台准备；开场只等自己的照片，其余素材随后加载。
    if (!openingStarted) {
      void waitForPixelFont();
      const photo = await loadImage(photos[0]);
      introPhoto = photo;
      $("opening-photo").style.backgroundImage = `url("${photo.src}")`;
      openingStarted = true;
      begin();
    }
    onLoaded(photos[0]);
    const images = await loadImages(paths, onLoaded);
    // 重试成功后，画面直接复用已加载的地址，不再请求之前失败的地址。
    document.querySelector(".scene-photo").src = images[1].src;
    $("final-photo").src = images[2].src;
    document.querySelector(".ambient").style.backgroundImage = `url("${images[1].src}")`;
    $("opening-photo").style.backgroundImage = `url("${images[0].src}")`;
    assets.forEach((asset, index) => { asset.src = images[index + 3].src; });
    sceneAssetsReady = true; page.dataset.assetsReady = "true";
    Object.values(sprites).forEach(sprite => setSpriteAsset(sprite, sprite.asset));
    $("worn-hat").querySelector("img").src = GIFT_ASSETS.hat.src;
    $("tiantian").querySelector("img").src = GIFT_ASSETS.tiantian.src;
    $("load-progress").hidden = true;
    updateBackButton();
    if (pendingReveal) reveal();
  } catch (error) {
    console.warn(error); $("load-error").hidden = false;
    announce("网络暂时不稳定，部分照片仍未加载。可以点继续加载，已成功的照片会保留。");
  } finally {
    initializing = false; retryButton.disabled = false;
  }
}
$("load-retry").addEventListener("click", initialize);
addEventListener("online", () => { if (!$("load-error").hidden) initialize(); });
initialize();
