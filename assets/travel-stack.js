"use strict";

window.TravelStack = (() => {
  function mount(scene, { initial = "Pintan", onChange } = {}) {
    const cards = [...scene.querySelectorAll(".travel-stop:not([data-preview])")];
    const planes = [...scene.querySelectorAll(".travel-stop")];
    const buttons = cards.map(card => card.querySelector(".travel-folder"));
    const chapter = scene.closest(".travel-chapter");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const events = new AbortController();
    const listen = (node, type, handler, options = {}) =>
      node.addEventListener(type, handler, { ...options, signal: events.signal });
    const clamp = value => Math.max(0, Math.min(cards.length - 1, value));
    let target = Math.max(0, buttons.findIndex(button => button.dataset.place === initial));
    let position = target, frame = 0, lastTime = 0, paused = true, destroyed = false;
    let screenHeight = 400, spacing = 268, mouseX = 0, mouseY = 0, driftX = 0, driftY = 0;
    let drag = null, suppressClickUntil = 0, wheelSum = 0, wheelTime = 0, wheelLock = 0;
    planes.forEach(card => {
      const slot = Number(card.dataset.stackSlot);
      card.dataset.layer = String(slot + 1);
      card.dataset.depth = String((slot + 1) * 8);
      card.style.zIndex = String(slot + 2);
    });
    function measure() {
      screenHeight = buttons[0]?.offsetHeight || 400;
      spacing = screenHeight * .67;
      scene.style.perspective = `${screenHeight * 3.3}px`;
    }
    function render(settled) {
      const activeIndex = Math.round(target);
      planes.forEach(card => {
        const slot = Number(card.dataset.stackSlot), distance = slot - position;
        const amount = Math.abs(distance), near = Math.min(amount, 1), far = Math.min(Math.max(amount - 1, 0), 1);
        const adjacentSpacing = distance < 0 ? .655 : .67;
        const offsetY = Math.sign(distance) * screenHeight * (adjacentSpacing * near + .15 * far + .10 * Math.max(amount - 2, 0));
        const tilt = -Math.sign(distance) * (68 * near + 2.2 * far);
        const scale = Math.max(.5, 1 - .12 * near - .16 * far - .08 * Math.max(amount - 2, 0));
        const depth = Number(card.dataset.depth);
        card.style.transform = `translate(-50%, -50%) translate3d(${driftX * (1 + (slot + 1) * .08)}px, ${offsetY + driftY * (1 + (slot + 1) * .08)}px, ${depth}px) rotateX(${tilt}deg) rotateY(${-near * .8}deg) scale(${scale})`;
        const active = !card.hasAttribute("data-preview") && slot === activeIndex;
        card.dataset.active = String(active);
        card.dataset.settled = String(settled && active);
        if (!card.hasAttribute("data-preview")) buttons[slot].setAttribute("aria-current", active ? "true" : "false");
      });
      scene.dataset.active = buttons[activeIndex]?.dataset.place || "";
      scene.dataset.settled = String(settled);
      scene.dataset.position = position.toFixed(4);
      scene.dataset.animating = String(!settled);
      const index = document.getElementById("travel-stack-index");
      if (index) index.textContent = `${String(activeIndex + 1).padStart(2, "0")} / ${String(cards.length).padStart(2, "0")}`;
      const count = document.getElementById("travel-stack-count");
      if (count) count.textContent = `${buttons[activeIndex]?.dataset.count || "0"} PHOTOS`;
    }
    function notify() { onChange?.(buttons[Math.round(target)]?.dataset.place, Math.round(target)); }
    function tick(time) {
      frame = 0;
      if (paused || destroyed) return;
      const dt = Math.min(40, time - (lastTime || time - 16));
      lastTime = time;
      const ease = reduced.matches ? 1 : 1 - Math.exp(-dt / 105);
      position += (target - position) * ease;
      driftX += (mouseX - driftX) * ease;
      driftY += (mouseY - driftY) * ease;
      const positionMoving = Math.abs(position - target) > .0007;
      const drifting = Math.abs(driftX - mouseX) > .015 || Math.abs(driftY - mouseY) > .015;
      const wasSettled = scene.dataset.settled === "true";
      if (!positionMoving) position = target;
      if (!drifting) { driftX = mouseX; driftY = mouseY; }
      render(!positionMoving && !drag);
      if (wasSettled !== (scene.dataset.settled === "true")) notify();
      if (positionMoving || drifting) frame = requestAnimationFrame(tick);
      else { lastTime = 0; notify(); }
    }
    function schedule() {
      if (!frame && !paused && !destroyed) frame = requestAnimationFrame(tick);
    }
    function select(place, { instant = false, focus = false } = {}) {
      const index = typeof place === "number" ? place : buttons.findIndex(button => button.dataset.place === place);
      if (index < 0 || destroyed) return false;
      target = clamp(index); drag = null; mouseX = mouseY = 0;
      if (instant || reduced.matches || paused) {
        position = target; driftX = driftY = 0;
        if (frame) cancelAnimationFrame(frame);
        frame = 0; lastTime = 0; render(true);
      } else { render(false); schedule(); }
      if (focus) buttons[target]?.focus({ preventScroll: true });
      notify(); return true;
    }
    listen(chapter, "wheel", event => {
      if (paused || destroyed || Math.abs(event.deltaY) < Math.abs(event.deltaX)) return;
      event.preventDefault();
      const now = performance.now();
      if (now - wheelTime > 170) wheelSum = 0;
      wheelTime = now;
      if (now < wheelLock) return;
      wheelSum += event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? chapter.clientHeight : 1);
      if (Math.abs(wheelSum) < 36) return;
      select(target + Math.sign(wheelSum));
      wheelSum = 0; wheelLock = now + 460;
    }, { passive: false });
    listen(chapter, "keydown", event => {
      if (paused || !["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === "Home" ? 0 : event.key === "End" ? cards.length - 1 :
        target + (["ArrowUp", "PageUp"].includes(event.key) ? -1 : 1);
      select(next, { focus: true });
    });
    listen(scene, "focusin", event => {
      if (paused) return;
      const index = buttons.indexOf(event.target);
      if (index >= 0 && index !== target) select(index);
    });
    listen(chapter, "pointerdown", event => {
      if (paused || event.pointerType === "mouse" || !event.isPrimary) return;
      drag = { pointer: event.pointerId, startY: event.clientY, origin: target, moved: false };
    });
    listen(chapter, "pointermove", event => {
      if (paused) return;
      if (drag?.pointer === event.pointerId) {
        const delta = drag.startY - event.clientY;
        if (Math.abs(delta) < 8 && !drag.moved) return;
        event.preventDefault(); drag.moved = true;
        if (!chapter.hasPointerCapture(event.pointerId)) chapter.setPointerCapture(event.pointerId);
        target = clamp(drag.origin + delta / spacing);
        schedule(); return;
      }
      if (event.pointerType !== "mouse" || reduced.matches) return;
      mouseX = (event.clientX / innerWidth - .5) * 5;
      mouseY = (event.clientY / innerHeight - .5) * 2;
      schedule();
    }, { passive: false });
    function endDrag(event, cancelled = false) {
      if (drag?.pointer !== event.pointerId) return;
      const { moved, origin, startY } = drag;
      const delta = startY - event.clientY;
      drag = null;
      if (chapter.hasPointerCapture(event.pointerId)) chapter.releasePointerCapture(event.pointerId);
      if (!moved) return;
      event.preventDefault();
      suppressClickUntil = performance.now() + 100;
      const index = cancelled ? Math.round(target) : Math.abs(delta) > Math.min(45, spacing * .18) ?
        origin + Math.sign(delta) : origin;
      select(index);
    }
    listen(chapter, "pointerup", event => endDrag(event));
    listen(chapter, "pointercancel", event => endDrag(event, true));
    listen(chapter, "click", event => {
      if (performance.now() < suppressClickUntil) { event.preventDefault(); event.stopImmediatePropagation(); }
    }, { capture: true });
    listen(chapter, "pointerleave", () => {
      if (drag) return;
      mouseX = mouseY = 0; schedule();
    });
    listen(window, "resize", () => { if (!paused) { measure(); schedule(); } });
    listen(reduced, "change", () => select(Math.round(target), { instant: reduced.matches }));
    measure(); render(true);
    return {
      select, goTo: select,
      advance: () => select(target + 1, { focus: true }),
      get activeIndex() { return Math.round(target); },
      get activePlace() { return buttons[Math.round(target)]?.dataset.place; },
      get settled() { return scene.dataset.settled === "true"; },
      pause() {
        paused = true; drag = null;
        if (frame) cancelAnimationFrame(frame);
        frame = 0; lastTime = 0;
      },
      resume() { if (destroyed) return; paused = false; measure(); select(Math.round(target)); },
      destroy() {
        destroyed = true; paused = true; events.abort();
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
      }
    };
  }
  return { mount };
})();
