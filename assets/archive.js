"use strict";

window.BirthdayArchive = (() => {
  const $ = id => document.getElementById(id);
  const root = $("memory-story"), page = $("page"), wall = $("film-wall");
  const config = window.GIFT_STORY;
  const records = config.film.map((record, index) => ({ ...record, number: String(index + 1).padStart(2, "0") }));
  const preferred = records.find(record => record.id === config.preferredMemoryId);
  const storyCards = Array.isArray(config.storyCards) ? config.storyCards : [];
  const frames = records.map(record => ({ ...record, kind: "photo" }));
  const stories = storyCards.filter(card => card && records.some(record => record.id === card.after)).map(card => ({
    ...card, afterIndex: records.findIndex(record => record.id === card.after),
    title: card.title || "照片背后的小故事", text: typeof card.text === "string" ? card.text : ""
  })).sort((a, b) => a.afterIndex - b.afterIndex);
  const library = window.GIFT_MEMORIES?.library || [];
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const animations = new Set(), timers = new Map(), flights = new Set(), windows = new Map();
  const slots = [];
  let revision = 0, callbacks = null, state = "idle", selected = null;
  let busy = false, gesture = null, viewer = null, choiceSerial = 0;
  let travelStack = null;
  let prepared = false;
  const travelPlaces = ["Shanghai", "Pintan", "Wenzhou"].map(id => config.places.find(place => place.id === id)).filter(Boolean);
  const valid = token => token === revision;
  const duration = ms => reduced.matches ? Math.min(ms, 130) : ms;
  let reveal = 1, pullRaf = 0, lastPullTick = 0;
  let filmStride = 160, reservedFrames = 0, revealedCount = -1;
  let choiceProgress = { id: null, stage: "reason", flipped: false };
  const choiceReasons = new Map();
  let sleeveMemoryId = null, sleeveSelection = null, sleeveGesture = null;
  let sleeveSuppressClick = false;
  const sleeveSlots = { preset: null, visitor: null };
  const chapter = $("film-chapter"), aperture = $("film-aperture"), filmScroll = $("film-scroll");
  const layouts = [
    [6, 4, 17, 2, 0, 40, -5], [45, 0, 16, 56, 7, 38, 4], [77, 10, 16, 3, 21, 38, -3],
    [23, 30, 16, 57, 30, 37, 6], [62, 35, 16, 4, 43, 38, -5], [3, 56, 17, 58, 51, 38, 3],
    [40, 59, 16, 3, 65, 38, -4], [77, 64, 16, 57, 74, 38, 5], [23, 81, 17, 6, 86, 38, -3]
  ];
  const framePaths = [
    "M11 14Q82 8 166 13L170 99Q169 140 167 185Q91 188 12 183L8 94Z M14 18L162 17 163 180 17 179Z",
    "M88 8C132 3 176 47 173 102C179 158 131 191 87 190C36 194 7 151 8 99C4 49 42 6 88 8Z M91 13C143 17 169 54 168 101C170 153 134 185 85 183C35 184 13 146 15 98C10 54 45 15 91 13Z",
    "M13 13L54 9 93 13 134 8 168 13 171 65 167 96 172 146 167 185 111 189 76 183 12 187 9 131 14 90 8 40Z M17 18L164 17 162 181 17 178Z"
  ];
  function doodleFrame(record) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 180 200"); svg.setAttribute("aria-hidden", "true"); svg.classList.add("hand-frame");
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", framePaths[(Number(record.number) - 1) % 3]); svg.append(path);
    return svg;
  }

  function setState(value) {
    state = value; root.dataset.state = value; syncTravelActions(); callbacks?.onPhase?.(value);
  }
  function announce(message) { callbacks?.onAnnounce?.(message); }
  function delay(ms, token) {
    return new Promise(resolve => {
      if (!valid(token)) { resolve(false); return; }
      const id = setTimeout(() => { timers.delete(id); resolve(valid(token)); }, ms);
      timers.set(id, resolve);
    });
  }
  async function animate(element, frames, ms, token, easing = "cubic-bezier(.2,.72,.18,1)") {
    if (!valid(token)) return false;
    const motion = element.animate(frames, { duration: duration(ms), easing, fill: "none" });
    animations.add(motion);
    try { await motion.finished; return valid(token); }
    catch { return false; }
    finally { motion.cancel(); animations.delete(motion); }
  }
  function imageFor(record, alt) {
    if (!record.src?.trim()) return null;
    const image = new Image();
    image.alt = alt; image.draggable = false; image.decoding = "async";
    image.addEventListener("error", () => {
      image.parentElement?.setAttribute("data-photo-missing", "true");
      image.remove();
    }, { once: true });
    image.src = record.src;
    return image;
  }
  function photo(record) {
    const card = document.createElement("span"); card.className = "story-photo";
    card.dataset.shape = String((Number(record.number) - 1) % 3);
    card.dataset.memoryId = record.id;
    card.dataset.photoEmpty = String(!record.src?.trim());
    const surface = document.createElement("span"); surface.className = "story-photo-surface";
    const image = imageFor(record, record.note || `回忆照片 ${record.number}`);
    if (image) surface.append(image);
    card.append(surface, doodleFrame(record));
    return card;
  }
  function frame(box, extra = {}) {
    return { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`, ...extra };
  }
  async function fly(source, destination, token, { tear = false, heart = false } = {}) {
    const from = source.getBoundingClientRect(), to = destination.getBoundingClientRect();
    const clone = source.cloneNode(true); clone.classList.add("story-flying");
    clone.setAttribute("aria-hidden", "true"); clone.inert = true;
    Object.assign(clone.style, frame(from));
    document.body.append(clone); flights.add(clone);
    let done = true;
    if (tear) {
      done = await animate(clone, [frame(from, { transform: "rotate(0deg)" }),
        frame({ ...from, top: from.top + 32 }, { transform: "rotate(-5deg)" })], 420, token);
      if (done) Object.assign(clone.style, frame({ ...from, top: from.top + 32 }), { transform: "rotate(-5deg)" });
    }
    if (done) {
      const start = clone.getBoundingClientRect();
      clone.style.transform = "none";
      Object.assign(clone.style, frame(start));
      done = await animate(clone, [
        frame(start, { transform: "rotate(-5deg)", opacity: 1 }),
        frame({ left: (start.left + to.left) / 2, top: Math.min(start.top, to.top) - (heart ? 25 : 38),
          width: (start.width + to.width) / 2, height: (start.height + to.height) / 2 },
        { transform: "rotate(3deg)", opacity: 1, offset: .48 }),
        frame(destination.getBoundingClientRect(), { transform: "rotate(0deg)", opacity: heart ? .05 : 1 })
      ], heart ? 1250 : 900, token);
    }
    clone.remove(); flights.delete(clone);
    return done && valid(token);
  }
  function positionRoll() {
    const compact = matchMedia("(max-width: 700px)").matches, handle = compact ? 48 : 64;
    filmStride = (aperture.getBoundingClientRect().height || (compact ? 103 : 148)) * 158 / 146;
    const width = filmScroll.clientWidth || (compact ? 350 : 850);
    const box = compact ? Math.max(100, Math.min(180, width - filmStride - handle - 12)) : 260;
    const runway = $("film-runway");
    runway.style.setProperty("--box-width", `${box}px`);
    runway.style.setProperty("--frame-stride", `${filmStride}px`);
    runway.style.setProperty("--roll-offset", `${Math.max(4, (width - box - filmStride - handle) / 2)}px`);
    [...$("film-story-labels").children].forEach((item, index) => {
      item.style.left = `${(stories[index].afterIndex + .48) * filmStride}px`;
    });
    reservedFrames = 0;
  }
  function updatePull(value) {
    reveal = Math.max(1, Math.min(frames.length, value));
    const reserved = Math.ceil(reveal);
    // Only reserve layout space at whole-frame boundaries. The visible edge
    // and handle follow the pointer without resizing the ribbon every pixel.
    if (reserved !== reservedFrames) {
      reservedFrames = reserved;
      aperture.style.width = `${reserved * filmStride}px`;
      $("film-ribbon").style.width = aperture.style.width;
    }
    aperture.style.clipPath = `inset(0 ${(reserved - reveal) * filmStride}px 0 0)`;
    $("film-pull").style.transform = `translate3d(${reveal * filmStride}px, 0, 0)`;
    const count = Math.min(records.length, Math.floor(reveal + .001));
    if (count === revealedCount) return;
    revealedCount = count;
    $("film-roll").classList.toggle("has-pulled", count > 1);
    $("archive-count").textContent = `${String(count).padStart(2, "0")} / ${String(records.length).padStart(2, "0")}`;
    $("film-pull").setAttribute("aria-label", `已拉出 ${count} 张，共 ${records.length} 张。按住这里向右拉；也可按回车或右方向键。`);
    [...$("film-continuous").children].forEach((item, index) => {
      const hidden = index >= count;
      item.setAttribute("aria-hidden", String(hidden)); item.inert = hidden;
    });
    [...$("film-story-labels").children].forEach((item, index) => {
      item.hidden = stories[index].afterIndex + 1 > count;
    });
  }
  function buildRoll() {
    $("film-continuous").replaceChildren();
    $("film-story-labels").replaceChildren();
    frames.forEach(record => {
      const cell = document.createElement("div"); cell.className = "film-cell"; cell.dataset.kind = record.kind;
      cell.dataset.memoryId = record.id;
      const surface = document.createElement("span"); surface.className = "film-cell-photo";
      const image = imageFor(record, record.note || `回忆照片 ${record.number}`);
      if (image) surface.append(image);
      const number = document.createElement("span"); number.className = "film-cell-number"; number.textContent = record.number;
      cell.append(surface, number);
      const border = new Image(); border.src = "./images/交互素材/胶片-横格.png";
      border.alt = ""; border.className = "film-cell-border"; border.draggable = false;
      cell.append(border); $("film-continuous").append(cell);
    });
    stories.forEach((record, index) => {
      const label = document.createElement("div"); label.className = "film-story-label";
      label.dataset.storyId = record.id; label.dataset.side = index % 2 ? "below" : "above";
      label.setAttribute("role", "note");
      label.setAttribute("aria-label", `${record.title}${record.text ? `：${record.text}` : ""}`);
      const title = document.createElement("span"); title.className = "external-story-title";
      title.append(GiftEmbroidery.text(record.title, { width: 230, size: 17 }));
      const body = document.createElement("span"); body.className = "external-story-body";
      body.dataset.empty = String(!record.text.trim());
      body.append(record.text.trim() ? GiftEmbroidery.text(record.text, { width: 230, size: 14 }) : GiftEmbroidery.lines());
      label.append(title, body);
      $("film-story-labels").append(label);
    });
    revealedCount = -1;
    positionRoll(); updatePull(1);
  }
  function buildWall() {
    wall.replaceChildren(); slots.length = 0;
    records.forEach((record, i) => {
      const slot = document.createElement("button"); slot.type = "button"; slot.className = "archive-slot is-filled";
      slot.disabled = true; slot.dataset.memoryId = record.id; slot.setAttribute("aria-label", `选择回忆 ${record.number}`);
      const [x,y,w,mx,my,mw,r] = layouts[i] || layouts[0];
      Object.entries({ "--x": `${x}%`, "--y": `${y}%`, "--w": `${w}%`, "--mx": `${mx}%`, "--my": `${my}%`, "--mw": `${mw}%`, "--r": `${r}deg` }).forEach(([k,v]) => slot.style.setProperty(k,v));
      slot.append(photo(record));
      if (record.note) { const note = document.createElement("span"); note.className = "collage-photo-note"; note.textContent = record.note; slot.append(note); }
      slot.addEventListener("click", () => { if (!busy && state === "film-wall") choose(record, slot); });
      wall.append(slot); slots.push(slot);
    });
    ["with you,", "every", "ordinary day", "becomes", "a little", "forever."].forEach((word,i) => {
      const text = document.createElement("span"); text.className = `collage-word word-${i}`; text.textContent = word; text.setAttribute("aria-hidden", "true"); wall.append(text);
    });
    const line = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    line.setAttribute("viewBox", "0 0 1000 900"); line.setAttribute("aria-hidden", "true"); line.classList.add("collage-lines");
    line.innerHTML = '<path d="M198 138C307 19 372 207 502 118M872 255C790 291 492 174 349 354M347 440C323 578 564 413 697 452M686 535C589 684 284 512 131 650M155 771C242 687 329 851 454 763M550 747C678 641 774 855 882 796"/><path d="m301 193 7-22 8 21 24 4-22 10-4 23-12-21-24-4ZM511 446l6-19 7 18 20 5-18 8-6 22-8-19-22-8ZM728 787l7-20 7 20 20 5-20 8-6 20-8-19-21-6Z"/>';
    wall.prepend(line);
  }
  function stopPull() {
    const pointer = gesture?.pointer;
    gesture = null; cancelAnimationFrame(pullRaf); pullRaf = 0; lastPullTick = 0;
    if (pointer !== undefined && $("film-pull").hasPointerCapture(pointer)) $("film-pull").releasePointerCapture(pointer);
    $("film-roll").classList.remove("is-pulling");
  }
  function pullTick(time) {
    pullRaf = 0;
    if (!gesture || gesture.token !== revision || state !== "film-browsing") { stopPull(); return; }
    const elapsed = Math.min(32, time - (lastPullTick || time));
    lastPullTick = time;
    const nearRight = gesture.moved ? Math.max(0, Math.min(1, (gesture.x - gesture.right + 90) / 90)) : 0;
    const scroll = filmScroll.scrollLeft;
    const nextScroll = scroll + (nearRight && reveal < frames.length ? nearRight * elapsed * .65 : 0);
    const distance = gesture.x - gesture.startX + nextScroll - gesture.scroll;
    updatePull(gesture.startReveal + distance / gesture.stride);
    if (nextScroll !== scroll) filmScroll.scrollLeft = nextScroll;
    // A stationary pointer costs no frames unless it is pulling at the edge.
    if (nearRight && reveal < frames.length) pullRaf = requestAnimationFrame(pullTick);
    else lastPullTick = 0;
  }
  async function arrange() {
    if (busy || state !== "film-browsing" || reveal < frames.length - .001) return;
    stopPull(); busy = true; const token = revision; setState("film-arranging");
    $("film-advance").disabled = true; $("film-show-all").disabled = true; $("film-pull").disabled = true;
    if (!await animate($("film-roll"), [{ opacity: 1 }, { opacity: 0, transform: "translateY(-12px)" }], 320, token)) return;
    $("film-roll").hidden = true; $("film-archive").hidden = false; $("film-workspace").classList.add("is-wall");
    chapter.scrollTop = 0; filmScroll.scrollLeft = 0;
    $("film-title").textContent = "回忆九宫格";
    $("film-subtitle").textContent = "请选择你最喜欢的那张";
    await Promise.all(slots.map((slot, i) => animate(slot, [
      { opacity: 0, transform: `translateY(${38 + i * 5}px) rotate(${i % 2 ? 9 : -9}deg) scale(.8)` },
      { opacity: 1, transform: `rotate(${layouts[i]?.[6] || 0}deg)` }
    ], 450 + i * 30, token)));
    if (!valid(token)) return;
    busy = false; slots.forEach(slot => slot.disabled = false); setState("film-wall");
    $("film-title").tabIndex = -1; $("film-title").focus({ preventScroll: true });
    announce("九张回忆已经全部展开。选一张最想带在身边的吧。");
  }
  function advance() {
    if (busy || gesture || state !== "film-browsing") return;
    updatePull(Math.min(frames.length, Math.floor(reveal + .001) + 1));
    $("film-pull").scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
    announce(`已经拉出 ${frames.slice(0, Math.floor(reveal)).filter(item => item.kind === "photo").length} 张回忆。`);
    if (reveal === frames.length) arrange();
  }
  async function showAll() {
    if (busy || gesture || state !== "film-browsing") return;
    busy = true; const token = revision;
    $("film-advance").disabled = true; $("film-show-all").disabled = true; $("film-pull").disabled = true;
    updatePull(frames.length);
    if (!await animate($("film-roll"), [{ opacity: .6 }, { opacity: 1 }], 220, token)) return;
    busy = false; arrange();
  }
  function renderChoice() {
    const progress = choiceProgress;
    const paired = progress.stage === "paired";
    $("choice-game").hidden = !selected;
    $("choice-result").hidden = true;
    $("choice-result").textContent = paired ? selected?.id === preferred?.id
      ? "我们果然想到一起了" : "我们的两张回忆" : "";
    $("choice-reason-wrap").hidden = !selected || progress.stage !== "reason";
    const reason = selected ? choiceReasons.get(selected.id) || "" : "";
    if ($("choice-reason").value !== reason) $("choice-reason").value = reason;
    $("film-decision").dataset.paired = String(paired && !!preferred);
    $("film-decision").dataset.choiceStage = progress.stage;
    $("choice-preferred").hidden = !paired || !preferred;
    $("choice-preferred").replaceChildren();
    if (paired && preferred) {
      const label = document.createElement("span"); label.textContent = "我选的";
      $("choice-preferred").append(photo(preferred), label);
    }
    $("decision-hint").textContent = paired ? "你选的" : progress.stage === "note"
      ? "这是我写在照片背面的理由。轻点可再看照片。" : "先写下选择它的理由。";
    $("decision-hint").hidden = paired;
    if (paired) {
      $("selected-card").disabled = true;
      $("selected-card").setAttribute("aria-label", `你选择的回忆 ${selected?.number || ""}`);
    }
    $("film-keep").disabled = busy || !selected || state !== "film-selected";
    $("film-keep").textContent = paired ? "把这两张做成钥匙扣" : progress.stage === "note"
      ? "把两张放在一起" : "翻面，看看我的理由";
    $("film-keep").setAttribute("aria-label", $("film-keep").textContent);
    $("film-keep").setAttribute("aria-expanded", String(paired));
  }
  function revealPreferred() {
    if (busy || state !== "film-selected" || !preferred) return;
    choiceSerial++; choiceProgress.stage = "paired";
    flip(false);
    $("film-decision").scrollTop = 0;
    callbacks?.onPhase?.(state);
    $("film-keep").focus({ preventScroll: true });
    announce("两张照片放在一起了，可以把它们做成钥匙扣。");
  }
  function buildChoice(record, { restore = false } = {}) {
    if (!restore || choiceProgress.id !== record.id) choiceProgress = { id: record.id, stage: "reason", flipped: false };
    const button = $("selected-card"); button.classList.remove("is-flipped");
    button.dataset.memoryId = record.id; button.disabled = true;
    const inner = document.createElement("span"); inner.className = "selected-card-inner";
    const front = document.createElement("span"); front.className = "selected-card-front"; front.append(photo(record));
    const back = document.createElement("span"); back.className = "selected-card-back";
    const note = document.createElement("span"); note.className = "reverse-note"; note.textContent = record.description || "";
    back.append(note); inner.append(front, back); button.replaceChildren(inner);
    button.setAttribute("aria-label", `回忆 ${record.number}，轻点翻转`);
    button.classList.toggle("is-flipped", choiceProgress.flipped);
    renderChoice();
  }
  async function choose(record, slot) {
    busy = true; selected = record; const serial = ++choiceSerial, token = revision;
    slots.forEach(item => { item.disabled = true; item.setAttribute("aria-pressed", String(item === slot)); });
    $("film-archive").inert = true; chapter.querySelector(".story-footer").inert = true;
    $("film-workspace").classList.add("has-choice"); $("film-decision").hidden = false;
    $("film-decision").scrollTop = 0;
    setState("film-selecting");
    buildChoice(record); $("film-keep").disabled = true;
    const front = $("selected-card").querySelector(".selected-card-front");
    front.style.visibility = "hidden";
    // 手机把照片墙收起后，从刚才点击的位置飞向大照片。
    // 先用点击位置的独立副本，避免窄屏 display:none 丢失起点。
    if (matchMedia("(max-width: 700px)").matches) {
      front.style.visibility = "";
      await animate($("selected-card"), [{ opacity: 0, transform: "translateY(18px) scale(.93)" }, { opacity: 1, transform: "none" }], 550, token);
    } else {
      if (!await fly(slot.firstElementChild, $("selected-card"), token)) return;
      front.style.visibility = "";
    }
    if (!valid(token) || serial !== choiceSerial) return;
    busy = false; setState("film-selected"); $("selected-card").disabled = false;
    renderChoice();
    $("choice-reason").focus({ preventScroll: true });
  }
  function flip(force) {
    if (!selected || busy || state !== "film-selected") return;
    const button = $("selected-card");
    if (choiceProgress.stage === "reason" && force !== true) return;
    if (choiceProgress.stage === "reason") choiceProgress.stage = "note";
    if (choiceProgress.stage === "paired" && force !== false) return;
    button.classList.toggle("is-flipped", force ?? !button.classList.contains("is-flipped"));
    choiceProgress.flipped = button.classList.contains("is-flipped");
    button.setAttribute("aria-label", button.classList.contains("is-flipped") ? `照片背面：${selected.description || ""}。轻点看照片。` : `回忆 ${selected.number}，轻点看背面的悄悄话。`);
    renderChoice();
    announce(button.classList.contains("is-flipped") ? selected.description || "" : `回忆 ${selected.number}。`);
  }
  function chooseAgain() {
    if (busy) return;
    choiceSerial++; selected = null; choiceProgress = { id: null, stage: "reason", flipped: false };
    renderChoice();
    $("film-archive").inert = false; chapter.querySelector(".story-footer").inert = false;
    slots.forEach(item => item.disabled = false); $("film-decision").hidden = true;
    $("film-workspace").classList.remove("has-choice");
    slots.forEach(item => item.setAttribute("aria-pressed", "false"));
    setState("film-wall"); slots[0]?.focus({ preventScroll: true });
  }
  async function view(name, token) {
    root.querySelector(".story-chapter:not([hidden])")?.setAttribute("inert", "");
    if (!await animate(root, [{ opacity: 1 }, { opacity: 0 }], 400, token)) return false;
    for (const id of ["film", "heart", "travel", "booth"]) {
      $(`${id}-chapter`).hidden = id !== name;
      $(`${id}-chapter`).inert = id !== name;
    }
    page.dataset.chapter = { film: "3", heart: "4", travel: "5", booth: "6" }[name];
    root.dataset.view = name;
    $(`${name}-chapter`).scrollTop = 0;
    await animate(root, [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], 700, token);
    return valid(token);
  }
  const ribbon = window.GiftLetterRibbon.create({
    canPull: () => !busy && state === "heart-ready" && sleevesFilled(),
    onBegin: () => { busy = true; setState("heart-delivering"); heartControls(true); },
    onReveal: () => { busy = false; setState("heart-ready"); heartControls(false); },
    onOpen: () => heartControls(false),
    onClose: () => { $("heart-travel").hidden = true; $("heart-travel").disabled = true; },
    announce
  });
  function heartControls(disabled) {
    $("heart-travel").hidden = !ribbon.opened;
    $("heart-travel").disabled = disabled || !ribbon.opened;
    $("heart-back-film").disabled = disabled;
    for (const key of ["mine", "yours"]) $("sleeve-" + key).disabled = disabled || ribbon.revealed;
    for (const key of ["preset", "visitor"]) $(key + "-photo").setAttribute("aria-disabled", String(disabled || ribbon.revealed));
    if (!ribbon.revealed && !disabled) $("ribbon-hint").textContent = sleevesFilled()
      ? "小猪信封沿着丝带来啦" : "把下面两张照片拖进爱心框";
    if (!disabled && state === "heart-ready" && sleevesFilled() && !ribbon.revealed && !ribbon.revealing) ribbon.reveal();
  }
  function heartFocus() {
    (ribbon.opened ? $("heart-travel") : ribbon.revealed ? $("pig-envelope")
      : sleevesFilled() ? $("heart-title") : $("sleeve-mine")).focus({ preventScroll: true });
  }
  function sleevePhoto(id, record, label) {
    const surface = $(id);
    surface.replaceChildren(); delete surface.dataset.photoMissing;
    surface.dataset.memoryId = record?.id || "";
    surface.dataset.photoEmpty = String(!record?.src?.trim());
    surface.setAttribute("aria-label", label);
    const image = record && imageFor(record, label);
    if (image) surface.append(image);
  }
  function sleevesFilled() { return !!sleeveSlots.preset && !!sleeveSlots.visitor; }
  function sleeveRecord(key) { return key === "mine" ? preferred : selected; }
  function paintSleeves() {
    for (const key of ["preset", "visitor"]) {
      const owner = sleeveSlots[key], record = owner && sleeveRecord(owner);
      sleevePhoto(key + "-photo", record, record ? `${owner === "mine" ? "我" : "你"}选的照片，点击拿出重新放`
        : `${key === "preset" ? "左" : "右"}边爱心框，放入选中的照片`);
      $(key + "-photo").dataset.sleeveOwner = owner || "";
    }
    for (const key of ["mine", "yours"]) {
      const button = $("sleeve-" + key), record = sleeveRecord(key);
      const placed = Object.values(sleeveSlots).includes(key);
      button.hidden = placed;
      button.setAttribute("aria-pressed", String(sleeveSelection === key));
      button.replaceChildren();
      if (record) {
        const label = document.createElement("span"); label.className = "sleeve-source-label";
        label.textContent = key === "mine" ? "我选的" : "你选的";
        button.append(photo(record), label);
      }
      button.setAttribute("aria-label", `${key === "mine" ? "我" : "你"}选的照片，拖进爱心框；也可点选后点爱心`);
    }
    $("sleeve-tray").hidden = sleevesFilled();
    $("sleeve-instruction").textContent = sleeveSelection ? "再点一个爱心框，把照片放进去。"
      : "拖进爱心框，也可点选照片后点爱心。";
  }
  function resetSleeves() {
    cancelSleeveDrag();
    sleeveSlots.preset = sleeveSlots.visitor = null;
    sleeveSelection = null; sleeveMemoryId = selected?.id || null;
    if (prepared) paintSleeves();
  }
  function prepareSleeves() {
    if (sleeveMemoryId !== selected?.id) { ribbon.reset(); resetSleeves(); }
    else paintSleeves();
  }
  function putInSleeve(key, owner) {
    if (!owner || busy || state !== "heart-ready" || ribbon.revealed) return;
    for (const slot of ["preset", "visitor"]) if (sleeveSlots[slot] === owner) sleeveSlots[slot] = null;
    sleeveSlots[key] = owner; sleeveSelection = null;
    paintSleeves(); heartControls(false);
    announce(sleevesFilled() ? "两张照片放好了，小猪信封正沿着丝带滑落。" : "放好一张，再放入另一张。");
  }
  function cancelSleeveDrag() {
    const drag = sleeveGesture; sleeveGesture = null;
    if (!drag) return;
    drag.clone?.remove(); drag.button.classList.remove("is-dragging");
    if (drag.button.hasPointerCapture(drag.id)) drag.button.releasePointerCapture(drag.id);
  }
  for (const owner of ["mine", "yours"]) {
    const button = $("sleeve-" + owner);
    button.addEventListener("click", event => {
      if (sleeveSuppressClick && event.detail) { sleeveSuppressClick = false; return; }
      if (busy || state !== "heart-ready" || ribbon.revealed) return;
      sleeveSelection = sleeveSelection === owner ? null : owner; paintSleeves();
    });
    button.addEventListener("pointerdown", event => {
      if (event.button !== 0 || busy || state !== "heart-ready" || ribbon.revealed) return;
      cancelSleeveDrag(); sleeveSuppressClick = false;
      sleeveGesture = { id: event.pointerId, x: event.clientX, y: event.clientY, owner, button, moved: false };
      button.setPointerCapture(event.pointerId);
    });
    button.addEventListener("pointermove", event => {
      const drag = sleeveGesture;
      if (!drag || drag.id !== event.pointerId) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 6) return;
      if (!drag.clone) {
        const box = button.querySelector(".story-photo").getBoundingClientRect();
        drag.clone = button.querySelector(".story-photo").cloneNode(true);
        drag.clone.classList.add("sleeve-drag-photo"); drag.clone.setAttribute("aria-hidden", "true");
        Object.assign(drag.clone.style, frame(box));
        document.body.append(drag.clone); button.classList.add("is-dragging");
      }
      drag.moved = true;
      drag.clone.style.transform = `translate3d(${dx}px, ${dy}px, 0) rotate(-3deg)`;
    });
    button.addEventListener("pointerup", event => {
      const drag = sleeveGesture;
      if (!drag || drag.id !== event.pointerId) return;
      const target = ["preset", "visitor"].find(key => {
        const box = $(key + "-photo").getBoundingClientRect();
        return event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
      });
      const moved = drag.moved; cancelSleeveDrag(); sleeveSuppressClick = moved;
      if (moved && target) putInSleeve(target, owner);
      else if (moved) announce("照片回到下方，拖进任意一个爱心框就好。");
    });
    button.addEventListener("pointercancel", cancelSleeveDrag);
    button.addEventListener("lostpointercapture", () => { if (sleeveGesture) cancelSleeveDrag(); });
  }
  for (const key of ["preset", "visitor"]) {
    const surface = $(key + "-photo");
    function placeOrRemove() {
      if (busy || state !== "heart-ready" || ribbon.revealed) return;
      if (sleeveSelection) putInSleeve(key, sleeveSelection);
      else if (sleeveSlots[key]) {
        const owner = sleeveSlots[key]; sleeveSlots[key] = null; paintSleeves(); heartControls(false);
        $("sleeve-" + owner).focus({ preventScroll: true });
        announce("照片放回下方，可以重新拖入。");
      } else announce("先点下方一张照片，再点爱心框。");
    }
    surface.addEventListener("click", placeOrRemove);
    surface.addEventListener("keydown", event => {
      if (["Enter", " "].includes(event.key)) { event.preventDefault(); placeOrRemove(); }
    });
  }
  addEventListener("blur", cancelSleeveDrag);
  async function keep() {
    if (busy || !selected || state !== "film-selected") return;
    if (choiceProgress.stage === "reason") {
      flip(true); $("film-keep").focus({ preventScroll: true }); return;
    }
    if (choiceProgress.stage === "note" && preferred) { revealPreferred(); return; }
    busy = true;
    slots.forEach(slot => { slot.disabled = true; });
    $("film-keep").disabled = true;
    prepareSleeves();
    showChapter("heart");
    announce("把下方两张照片拖进爱心框，也可以点选照片再点爱心。");
    busy = false; setState("heart-ready"); heartControls(false); heartFocus();
  }

  function buildPoster(memory, place, index) {
    const poster = document.createElement("span"); poster.className = "travel-poster";
    poster.dataset.memoryId = memory.id;
    const image = new Image(); image.src = memory.src;
    image.alt = `${place.name}旅行封面`; image.decoding = "async"; image.draggable = false;
    image.loading = "eager";
    const paper = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    paper.setAttribute("viewBox", "0 0 1000 625"); paper.setAttribute("preserveAspectRatio", "none");
    paper.setAttribute("aria-hidden", "true"); paper.classList.add("poster-paper");
    const mask = `city-paper-${index}`;
    paper.innerHTML = `<defs><mask id="${mask}" maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="625">
      <rect x="0" y="0" width="190" height="425" fill="white"/>
      <rect x="0" y="425" width="1000" height="200" fill="white"/>
      <text class="poster-city" x="30" y="568" font-family="Arial, Helvetica, sans-serif" font-size="152" font-weight="900"
        textLength="936" lengthAdjust="spacingAndGlyphs" fill="black">${place.id.toUpperCase()}</text>
      </mask><linearGradient id="city-ink-${index}" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0%" stop-color="#19232b" stop-opacity="0"/><stop offset="100%" stop-color="#19232b" stop-opacity=".4"/>
      </linearGradient></defs>
      <rect x="0" y="425" width="1000" height="200" fill="url(#city-ink-${index})"/>
      <rect width="1000" height="625" fill="#fff" mask="url(#${mask})"/>`;
    poster.append(image, paper); return poster;
  }
  function buildFolders() {
    travelStack?.destroy();
    $("travel-folders").replaceChildren();
    $("travel-dock").replaceChildren();
    travelPlaces.forEach((place, index) => {
      const items = library.filter(memory => memory.place === place.id);
      if (!items.length) return;
      const landscapes = items.filter(memory => memory.width >= memory.height);
      const candidates = landscapes.length ? landscapes : items;
      const memory = candidates[Math.floor(Math.random() * candidates.length)];
      const section = document.createElement("section"); section.className = "travel-stop";
      section.dataset.stackSlot = String(index);
      section.setAttribute("aria-label", `${place.name}旅行`);
      const button = document.createElement("button"); button.type = "button"; button.className = "travel-folder";
      button.dataset.place = place.id; button.setAttribute("aria-label", `打开${place.name}相册，${items.length}张照片`);
      button.dataset.count = String(items.length);
      button.setAttribute("aria-expanded", "false"); button.setAttribute("aria-controls", "travel-windows");
      const chrome = document.createElement("span"); chrome.className = "screen-chrome"; chrome.setAttribute("aria-hidden", "true");
      chrome.innerHTML = `<span class="screen-dots"><i></i><i></i><i></i></span><span>TRAVEL MEMORY</span><b>${String(index + 1).padStart(2, "0")}</b>`;
      const bottom = document.createElement("span"); bottom.className = "screen-edge screen-edge-bottom";
      const right = document.createElement("span"); right.className = "screen-edge screen-edge-right";
      const content = document.createElement("span"); content.className = "screen-content";
      content.append(buildPoster(memory, place, index));
      button.append(chrome, content, bottom, right);
      let centeredAtPress = false;
      button.addEventListener("pointerdown", () => {
        centeredAtPress = travelStack.activePlace === place.id && travelStack.settled;
      });
      button.addEventListener("click", event => {
        if (travelStack.activePlace !== place.id || (event.detail > 0 && !centeredAtPress)) travelStack.select(place.id);
        else if (travelStack.settled) openFolder(place, button);
      });
      section.append(button); $("travel-folders").append(section);
    });
    travelStack = TravelStack.mount($("travel-folders"), { initial: "Pintan", onChange: () => {
      syncTravelActions();
      if (state === "travel-ready") callbacks?.onPhase?.(state);
    } });
    syncTravelActions();
  }
  function syncTravelActions() {
    const scene = $("travel-folders"), action = $("travel-open-album");
    const place = travelPlaces.find(place => place.id === scene.dataset.active);
    const cover = scene.querySelector(`.travel-folder[data-place="${place?.id}"]`);
    const inAlbum = root.dataset.travelMode === "album";
    $("travel-actions").hidden = inAlbum;
    $("travel-actions").inert = inAlbum;
    action.disabled = state !== "travel-ready" || inAlbum || scene.dataset.settled !== "true";
    $("travel-go-booth").disabled = state !== "travel-ready" || inAlbum;
    if (place && cover) {
      $("travel-open-details").textContent = `${place.name} · ${cover.dataset.count} 张照片`;
      action.setAttribute("aria-label", `查看${place.name}全部${cover.dataset.count}张照片`);
    }
  }
  function groupOf(memory) { return memory.id.split("/").slice(1, -1).join("/"); }
  function sortGroups(a, b) {
    const order = ["first", "second", "third", "fourth", "fifth"];
    const rank = name => { const index = order.indexOf(name.toLowerCase()); return index < 0 ? 99 : index; };
    return rank(a) - rank(b) || a.localeCompare(b, "zh-CN", { numeric: true });
  }
  function closeFolder(entry) {
    entry.element.remove(); windows.delete(entry.place.id);
    $("travel-windows").hidden = true; root.dataset.travelMode = "places";
    $("travel-chapter").style.overflow = ""; $("travel-folders").inert = false;
    $("travel-chapter").querySelector(".story-heading").inert = false;
    travelStack.resume();
    setState("travel-ready");
    entry.button.setAttribute("aria-expanded", "false"); entry.button.focus({ preventScroll: true });
    announce("回到旅行封面，点「查看全部照片」或中央屏幕打开相册。滚动切换城市。");
  }
  function renderGroup(entry, group) {
    entry.group = group;
    entry.items = group === null ? entry.all : entry.all.filter(memory => groupOf(memory) === group);
    entry.element.querySelectorAll(".window-group").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.group === (group ?? "__all"))));
    const grid = entry.element.querySelector(".window-photos"); grid.replaceChildren(); grid.scrollTop = 0;
    entry.element.querySelector(".window-total").textContent = `${entry.items.length} PHOTOS`;
    entry.items.forEach((memory, index) => {
      const button = document.createElement("button"); button.className = "travel-photo"; button.type = "button";
      button.dataset.memoryId = memory.id;
      button.setAttribute("aria-label", `放大${entry.place.name}照片 ${index + 1}`);
      const image = new Image(); image.src = memory.src; image.alt = `${entry.place.name}旅行回忆 ${index + 1}`;
      image.loading = "lazy"; image.decoding = "async"; image.draggable = false;
      const label = document.createElement("span"); label.textContent = `${entry.place.script} / ${String(index + 1).padStart(2, "0")}`;
      button.append(image, label); button.addEventListener("click", () => showViewer(entry, index, button)); grid.append(button);
    });
  }
  function openFolder(place, button) {
    if (state !== "travel-ready") return;
    if (windows.size) return;
    travelStack.pause();
    const element = document.createElement("section"); element.className = "travel-window travel-album";
    element.dataset.place = place.id; element.dataset.tone = place.tone;
    element.setAttribute("role", "dialog"); element.setAttribute("aria-modal", "true");
    element.setAttribute("aria-label", `${place.name}旅行相册`);
    const header = document.createElement("header"); header.className = "window-titlebar";
    const close = document.createElement("button"); close.className = "window-close"; close.type = "button";
    close.textContent = "← 旅行封面"; close.setAttribute("aria-label", `关闭${place.name}相册，回到旅行封面`);
    const name = document.createElement("span"); name.className = "window-name"; name.textContent = place.script.toUpperCase();
    const count = document.createElement("span"); count.className = "window-total";
    header.append(close, name, count);
    const groups = document.createElement("nav"); groups.className = "window-groups"; groups.setAttribute("aria-label", `${place.name}子文件夹`);
    const note = document.createElement("p"); note.className = "window-note"; note.textContent = place.note;
    const grid = document.createElement("div"); grid.className = "window-photos";
    element.append(header, groups, note, grid); $("travel-windows").append(element);
    const entry = { place, button, element, all: library.filter(memory => memory.place === place.id), items: [],
      group: null };
    windows.set(place.id, entry); button.setAttribute("aria-expanded", "true");
    $("travel-windows").hidden = false; root.dataset.travelMode = "album";
    $("travel-chapter").style.overflow = "hidden"; $("travel-folders").inert = true;
    $("travel-chapter").querySelector(".story-heading").inert = true;
    const folders = [...new Set(entry.all.map(groupOf))].filter(Boolean).sort(sortGroups);
    for (const group of [null, ...folders]) {
      const tab = document.createElement("button"); tab.type = "button"; tab.className = "window-group";
      tab.dataset.group = group ?? "__all"; tab.textContent = group === null ? `全部 · ${entry.all.length}` : `${group} · ${entry.all.filter(item => groupOf(item) === group).length}`;
      tab.addEventListener("click", () => renderGroup(entry, group)); groups.append(tab);
    }
    renderGroup(entry, null); setState("travel-ready");
    close.addEventListener("click", () => closeFolder(entry));
    element.addEventListener("keydown", event => {
      if (event.key !== "Tab") return;
      const controls = [...element.querySelectorAll("button:not(:disabled)")].filter(control => control.getClientRects().length);
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus({ preventScroll: true }); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus({ preventScroll: true }); }
    });
    animate(element, [{ opacity: 0, transform: "translateY(12px) scale(.98)" }, { opacity: 1, transform: "none" }], 500, revision);
    close.focus({ preventScroll: true });
    announce(`${place.name}相册已打开，${entry.all.length}张照片。点照片可以放大。`);
  }
  function renderViewer() {
    const memory = viewer.items[viewer.index], group = groupOf(memory);
    $("viewer-image").src = memory.src; $("viewer-image").alt = `${viewer.place.name}旅行回忆 ${viewer.index + 1}`;
    $("viewer-image").dataset.memoryId = memory.id;
    $("viewer-caption").textContent = `${viewer.place.name} / ${viewer.place.script}${group ? ` · ${group}` : ""}`;
    $("viewer-count").textContent = `${String(viewer.index + 1).padStart(2, "0")} / ${String(viewer.items.length).padStart(2, "0")}`;
    $("viewer-prev").disabled = viewer.index === 0; $("viewer-next").disabled = viewer.index === viewer.items.length - 1;
    callbacks?.onPhase?.(state);
  }
  function showViewer(entry, index, origin) {
    viewer = { items: [...entry.items], place: entry.place, index, origin };
    renderViewer(); $("travel-viewer").showModal(); $("viewer-close").focus({ preventScroll: true });
  }
  function closeViewer() {
    if ($("travel-viewer").open) $("travel-viewer").close();
  }
  function viewerMove(direction) {
    if (!viewer) return;
    viewer.index = Math.max(0, Math.min(viewer.index + direction, viewer.items.length - 1)); renderViewer();
  }
  async function goTravel() {
    if (busy || state !== "heart-ready" || !ribbon.opened) return;
    ribbon.cancel();
    busy = true; setState("travel-arriving");
    if (!await view("travel", revision)) return;
    travelStack.resume();
    busy = false; setState("travel-ready");
    $("travel-folders").querySelector(`[data-place="${travelStack.activePlace}"]`)?.focus({ preventScroll: true });
    announce("点「查看全部照片」或中央屏幕打开相册。滚动或上下滑动切换城市，点上下层先移到中央。");
  }
  async function goBooth() {
    if (busy || state !== "travel-ready") return;
    busy = true; closeViewer(); viewer = null;
    windows.forEach(closeFolder); travelStack.pause();
    setState("booth-arriving");
    if (!await view("booth", revision)) return;
    busy = false; booth.enter();
    announce("来到 Sweet memory 照相亭，点击窗帘外的箭头，进去留下今天的新回忆。");
  }
  async function returnTo(name) {
    if (busy) return;
    busy = true; closeViewer();
    windows.forEach(closeFolder);
    travelStack.pause();
    if (!await view(name, revision)) return;
    busy = false;
    if (name === "film") {
      slots.forEach(slot => { slot.disabled = false; });
      setState(selected ? "film-selected" : "film-wall");
      renderChoice();
      (selected ? $("selected-card") : slots[0])?.focus({ preventScroll: true });
    } else { setState("heart-ready"); heartControls(false); heartFocus(); }
  }
  function cancelPending() {
    revision++; choiceSerial++;
    cancelSleeveDrag();
    ribbon.cancel();
    timers.forEach((resolve, id) => { clearTimeout(id); resolve(false); }); timers.clear();
    animations.forEach(motion => motion.cancel()); animations.clear();
    flights.forEach(element => element.remove()); flights.clear();
    stopPull(); busy = false;
  }
  function showChapter(name) {
    root.hidden = false; root.inert = false; root.style.opacity = ""; root.style.transform = "";
    for (const id of ["film", "heart", "travel", "booth"]) {
      $(`${id}-chapter`).hidden = id !== name; $(`${id}-chapter`).inert = id !== name;
    }
    root.dataset.view = name; page.dataset.chapter = { film: "3", heart: "4", travel: "5", booth: "6" }[name];
  }
  function suspend() {
    cancelPending(); closeViewer(); viewer = null;
    windows.forEach(entry => {
      entry.element.remove(); entry.button.setAttribute("aria-expanded", "false");
    }); windows.clear();
    $("travel-dock").hidden = true; $("travel-windows").hidden = true;
    root.dataset.travelMode = "places"; $("travel-folders").inert = false;
    $("travel-chapter").querySelector(".story-heading").inert = false;
    $("travel-chapter").style.overflow = "";
    travelStack?.pause(); booth.leave();
    root.hidden = true; root.inert = true;
  }
  function navigate(name, options = callbacks) {
    if (!["film", "heart", "travel", "booth"].includes(name)) return;
    prepare();
    suspend(); callbacks = options;
    const needsChoice = name === "heart" && !selected;
    if (needsChoice) name = "film";
    showChapter(name);
    if (name === "film") {
      positionRoll(); updatePull(needsChoice ? frames.length : reveal);
      const isWall = selected || reveal >= frames.length;
      $("film-workspace").classList.toggle("is-wall", !!isWall);
      $("film-workspace").classList.toggle("has-choice", !!selected);
      $("film-roll").hidden = !!isWall; $("film-archive").hidden = !isWall;
      $("film-decision").hidden = !selected;
      $("film-archive").inert = !!selected; chapter.querySelector(".story-footer").inert = !!selected;
      slots.forEach(slot => { slot.disabled = !!selected; });
      $("film-advance").disabled = false; $("film-show-all").disabled = false; $("film-pull").disabled = false;
      $("film-title").textContent = isWall ? "回忆九宫格" : "把日子，一张张收好。";
      $("film-subtitle").textContent = isWall ? "请选择你最喜欢的那张" : "按住右侧「拉这里」，向右拖动。拉完 9 张，再选你最爱的那张。";
      setState(selected ? "film-selected" : isWall ? "film-wall" : "film-browsing");
      if (selected) {
        buildChoice(selected, { restore: true }); $("selected-card").disabled = choiceProgress.stage === "paired";
      }
      announce(needsChoice ? "请选择你最喜欢的那张，再把两张照片收进照片套。" : $("film-subtitle").textContent);
    } else if (name === "heart") {
      prepareSleeves();
      setState("heart-ready"); heartControls(false);
    } else if (name === "travel") {
      travelStack.resume(); setState("travel-ready"); syncTravelActions();
    } else booth.enter();
  }
  function previousLabel() {
    if (state.startsWith("booth")) return "再看看我们的旅行 ♡";
    if (state.startsWith("travel") && windows.size) return "回到我们的旅行封面 ♡";
    if (state.startsWith("travel")) return "再把心意带在身边 ♡";
    if (state.startsWith("heart")) return "再看一眼心动的照片 ♡";
    if (state === "film-wall" || state === "film-arranging") return "再慢慢拉开回忆 ♡";
    if (state === "film-selected" || state === "film-selecting") return "再看看我们的日子 ♡";
    return "再停在初遇的那一天 ♡";
  }
  function back() {
    if ($("travel-viewer").open) { closeViewer(); return; }
    if (state === "travel-ready" && windows.size) { closeFolder([...windows.values()][0]); return; }
    const previous = state;
    cancelPending();
    if (previous.startsWith("booth")) {
      booth.leave(); showChapter("travel"); travelStack.resume(); setState("travel-ready");
      $("travel-folders").querySelector(`[data-place="${travelStack.activePlace}"]`)?.focus({ preventScroll: true });
    } else if (previous.startsWith("travel")) {
      travelStack.pause();
      showChapter("heart"); heartControls(false); setState("heart-ready");
      heartFocus();
    } else if (previous.startsWith("heart") && selected) {
      showChapter("film"); buildChoice(selected, { restore: true });
      $("film-workspace").classList.add("is-wall", "has-choice");
      $("film-archive").hidden = false; $("film-archive").inert = true;
      chapter.querySelector(".story-footer").inert = true; $("film-decision").hidden = false;
      setState("film-selected"); $("selected-card").disabled = false; renderChoice();
      $("selected-card").focus({ preventScroll: true });
    } else if (previous === "film-selected" || previous === "film-selecting") {
      showChapter("film"); chooseAgain();
    } else if (previous === "film-wall" || previous === "film-arranging") {
      showChapter("film"); selected = null;
      choiceProgress = { id: null, stage: "reason", flipped: false };
      $("film-workspace").classList.remove("is-wall", "has-choice");
      $("film-decision").hidden = true; $("film-archive").hidden = true; $("film-archive").inert = false;
      chapter.querySelector(".story-footer").inert = false; $("film-roll").hidden = false;
      $("film-advance").disabled = false; $("film-show-all").disabled = false; $("film-pull").disabled = false;
      $("film-advance").textContent = "帮我展开下一张 →";
      chapter.scrollTop = 0; filmScroll.scrollLeft = 0; positionRoll(); updatePull(1);
      $("film-title").textContent = "把日子，一张张收好。";
      $("film-subtitle").textContent = "按住右侧「拉这里」，向右拖动。拉完 9 张，再选你最爱的那张。";
      setState("film-browsing"); $("film-pull").focus({ preventScroll: true });
    } else {
      reset(); callbacks?.onRitual?.({ from: "time", reuse: true, note: true });
      return;
    }
    announce("上一页的心动也在这里，陪你慢慢再看一遍。");
  }
  function travelIndex() {
    if (viewer) return travelPlaces.findIndex(place => place.id === viewer.place.id);
    if (windows.size) return travelPlaces.findIndex(place => windows.has(place.id));
    return travelStack.activeIndex;
  }
  function nextInfo() {
    if (state.startsWith("booth") && state !== "booth-arriving") return booth.nextInfo();
    if (state === "travel-ready") {
      if (viewer && viewer.index < viewer.items.length - 1) return { enabled: true, label: "查看下一张旅行照片", end: false };
      const end = travelIndex() >= travelPlaces.length - 1;
      return { enabled: !busy && (windows.size > 0 || travelStack.settled),
        label: end ? "进入照相亭，拍一组今天的新回忆" : "前往下一座旅行城市",
        text: end ? "进入照相亭" : undefined, end: false };
    }
    const labels = { "film-browsing": "直接展开全部九张胶片", "film-wall": "选取一张回忆，进入下一步",
      "film-selected": $("film-keep").textContent,
      "heart-ready": ribbon.opened ? "进入旅行文件夹" : "把两张照片放进爱心框" };
    return { enabled: !busy && !!labels[state], label: labels[state] || "正在切换画面", end: false };
  }
  async function next() {
    if (!nextInfo().enabled) return;
    if (state.startsWith("booth")) { await booth.next(); return; }
    if (state === "film-browsing") { stopPull(); await showAll(); }
    else if (state === "film-wall") {
      const record = preferred || records[0];
      if (record) await choose(record, slots[records.findIndex(item => item.id === record.id)]);
    } else if (state === "film-selected") {
      await keep();
    } else if (state === "heart-ready") {
      if (ribbon.opened) await goTravel(); else await ribbon.reveal();
    }
    else if (state === "travel-ready") {
      if (viewer && viewer.index < viewer.items.length - 1) { viewerMove(1); return; }
      const index = travelIndex() + 1, album = windows.size > 0;
      if (index >= travelPlaces.length) { await goBooth(); return; }
      closeViewer(); viewer = null;
      windows.forEach(closeFolder);
      const button = $("travel-folders").querySelectorAll(".travel-folder")[index];
      travelStack.goTo(index, { instant: album, focus: true });
      if (album) openFolder(travelPlaces[index], button);
      else { callbacks?.onPhase?.(state); announce(`来到${travelPlaces[index].name}，点中央屏幕就能看照片。`); }
    }
  }
  function reset() {
    prepared = false;
    cancelPending(); booth.reset(); selected = null;
    choiceProgress = { id: null, stage: "reason", flipped: false };
    choiceReasons.clear();
    renderChoice();
    reveal = 1; root.hidden = true; root.inert = true; root.dataset.view = "film"; root.dataset.state = "idle"; state = "idle";
    root.style.opacity = ""; root.style.transform = "";
    $("film-workspace").classList.remove("is-wall", "has-choice"); $("film-roll").hidden = false;
    $("film-decision").hidden = true; $("selected-card").replaceChildren();
    $("film-archive").hidden = true; $("film-archive").inert = false; chapter.querySelector(".story-footer").inert = false;
    $("film-advance").disabled = false; $("film-show-all").disabled = false; $("film-pull").disabled = false; chapter.scrollTop = 0; filmScroll.scrollLeft = 0;
    $("film-advance").textContent = "帮我展开下一张 →";
    $("film-title").textContent = "把日子，一张张收好。"; $("film-subtitle").textContent = "按住右侧「拉这里」，向右拖动。拉完 9 张，再选你最爱的那张。";
    $("archive-label").textContent = "OUR LITTLE COLLECTION"; $("archive-count").textContent = `01 / ${String(records.length).padStart(2, "0")}`;
    $("archive-note").textContent = "轻点你最爱的那一张 ♡";
    ribbon.reset();
    resetSleeves();
    heartControls(true); $("heart-back-film").disabled = false;
    closeViewer(); viewer = null; $("viewer-image").removeAttribute("src");
    windows.forEach(entry => { entry.element.remove(); entry.button.setAttribute("aria-expanded", "false"); }); windows.clear();
    $("travel-dock").hidden = true; $("travel-windows").hidden = true;
    root.dataset.travelMode = "places"; $("travel-folders").inert = false;
    $("travel-chapter").querySelector(".story-heading").inert = false;
    $("travel-chapter").style.overflow = ""; $("travel-chapter").scrollTop = 0;
    travelStack?.pause();
  }
  function prepare() {
    if (prepared) return;
    prepared = true;
    root.querySelectorAll("img[data-src]").forEach(image => {
      image.src = image.dataset.src;
      delete image.dataset.src;
    });
    buildFolders(); buildWall(); buildRoll();
  }
  async function start(options) {
    reset(); prepare(); callbacks = options; const token = revision;
    // 对方读完纸条并点击继续后，再柔和翻开胶卷。
    if (!await delay(reduced.matches ? 100 : 250, token)) return;
    if (!await animate($("birthday-ritual"), [{ opacity: 1 }, { opacity: 0 }], 850, token)) return;
    window.BirthdayRitual.reset();
    root.hidden = false; root.inert = false;
    $("film-chapter").hidden = false; $("film-chapter").inert = false;
    $("heart-chapter").hidden = true; $("heart-chapter").inert = true;
    $("travel-chapter").hidden = true; $("travel-chapter").inert = true;
    $("booth-chapter").hidden = true; $("booth-chapter").inert = true;
    positionRoll(); updatePull(reveal);
    page.dataset.chapter = "3"; setState("film-browsing");
    await animate(root, [{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }], 1000, token);
    if (!valid(token)) return;
    updatePull(reveal); $("film-pull").focus({ preventScroll: true });
    announce("这里有九张回忆。按住右侧拉这里向右拖，也可以点下方按钮展开。故事标签会自然出现，可以一直拉。");
  }
  $("film-advance").addEventListener("click", advance);
  $("film-show-all").addEventListener("click", showAll);
  $("film-pull").addEventListener("click", event => { if (event.detail === 0) advance(); });
  $("film-pull").addEventListener("keydown", event => {
    if (event.key === "ArrowRight") { event.preventDefault(); advance(); }
  });
  $("film-pull").addEventListener("pointerdown", event => {
    if (busy || state !== "film-browsing" || event.button !== 0) return;
    event.preventDefault();
    positionRoll(); updatePull(reveal);
    const bounds = filmScroll.getBoundingClientRect();
    gesture = { pointer: event.pointerId, startX: event.clientX, x: event.clientX, scroll: filmScroll.scrollLeft,
      startReveal: reveal, stride: filmStride, right: bounds.right, token: revision, moved: false };
    $("film-pull").setPointerCapture(event.pointerId); $("film-roll").classList.add("is-pulling");
  });
  $("film-pull").addEventListener("pointermove", event => {
    if (gesture?.pointer !== event.pointerId) return;
    gesture.x = event.clientX;
    gesture.moved ||= Math.abs(gesture.x - gesture.startX) > 3;
    if (!pullRaf && gesture.moved) pullRaf = requestAnimationFrame(pullTick);
  });
  $("film-pull").addEventListener("pointerup", event => {
    if (gesture?.pointer !== event.pointerId) return;
    const moved = gesture.moved || Math.abs(event.clientX - gesture.startX) > 3;
    if (moved) updatePull(gesture.startReveal + (event.clientX - gesture.startX + filmScroll.scrollLeft - gesture.scroll) / gesture.stride);
    stopPull();
    if (!moved) advance();
    else if (state === "film-browsing" && reveal >= frames.length - .001) arrange();
  });
  $("film-pull").addEventListener("pointercancel", stopPull);
  $("film-pull").addEventListener("lostpointercapture", () => { if (gesture) stopPull(); });
  addEventListener("blur", stopPull);
  $("film-decision").addEventListener("keydown", event => {
    if (event.key === "Escape") { event.preventDefault(); chooseAgain(); }
    if (event.key !== "Tab") return;
    const controls = [...$("film-decision").querySelectorAll("button:not(:disabled), textarea:not(:disabled)")].filter(button => button.getClientRects().length && !button.closest("[hidden]"));
    const first = controls[0], last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  });
  $("selected-card").addEventListener("click", () => { choiceSerial++; flip(); });
  $("film-choose-again").addEventListener("click", chooseAgain);
  $("film-keep").addEventListener("click", keep);
  $("choice-reason").addEventListener("input", event => {
    if (selected) choiceReasons.set(selected.id, event.target.value);
  });
  $("film-back-ritual").addEventListener("click", () => { reset(); callbacks?.onRitual?.(); });
  $("heart-travel").addEventListener("click", goTravel);
  $("heart-back-film").addEventListener("click", () => returnTo("film"));
  $("travel-back-heart").addEventListener("click", () => returnTo("heart"));
  $("travel-open-album").addEventListener("click", () => {
    if (state !== "travel-ready" || !travelStack.settled) return;
    const place = travelPlaces.find(place => place.id === travelStack.activePlace);
    const button = $("travel-folders").querySelector(`.travel-folder[data-place="${place?.id}"]`);
    if (place && button) openFolder(place, button);
  });
  $("travel-go-booth").addEventListener("click", goBooth);
  $("viewer-close").addEventListener("click", closeViewer);
  $("viewer-prev").addEventListener("click", () => viewerMove(-1));
  $("viewer-next").addEventListener("click", () => viewerMove(1));
  $("viewer-replay").addEventListener("click", () => { closeViewer(); $("replay").click(); });
  $("travel-viewer").addEventListener("close", () => { viewer?.origin?.isConnected && viewer.origin.focus({ preventScroll: true }); viewer = null; });
  $("travel-viewer").addEventListener("click", event => { if (event.target === $("travel-viewer")) { const box = event.target.getBoundingClientRect(); if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) closeViewer(); } });
  $("travel-viewer").addEventListener("keydown", event => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); viewerMove(event.key === "ArrowLeft" ? -1 : 1); }
  });
  addEventListener("keydown", event => {
    if (state !== "travel-ready" || !windows.size || $("travel-viewer").open) return;
    if (event.key === "Escape") { event.preventDefault(); closeFolder([...windows.values()][0]); }
  });
  addEventListener("resize", () => { if (root.dataset.view === "film") { stopPull(); positionRoll(); updatePull(reveal); } });
  const booth = PhotoBooth.mount($("booth-chapter"), { onState: setState, onAnnounce: announce });
  reset();
  return { start, reset, prepare, suspend, navigate, back, previousLabel, next, nextInfo };
})();
