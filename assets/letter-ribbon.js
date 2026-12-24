"use strict";

window.GiftLetterRibbon = {
  create({ canPull, onBegin, onReveal, onOpen, onClose, announce }) {
    const scene = document.getElementById("letter-scene");
    const envelope = document.getElementById("pig-envelope");
    const paper = document.getElementById("pig-letter");
    const letterText = document.getElementById("pig-letter-text");
    const hint = document.getElementById("ribbon-hint");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let serial = 0, frame = 0, done = false, opened = false, settle = null;
    letterText.textContent = window.GIFT_STORY.letter.text;
    document.getElementById("pig-letter-recipient").textContent = window.GIFT_STORY.letter.recipient;
    function closeLetter() {
      opened = false; scene.dataset.opened = "false";
      envelope.setAttribute("aria-expanded", "false");
      envelope.setAttribute("aria-label", "点击小猪，打开信封");
      paper.setAttribute("aria-hidden", "true"); onClose?.();
    }
    function paint(progress) {
      scene.style.setProperty("--pull", 0);
      scene.style.setProperty("--loose", 0);
      scene.style.setProperty("--letter", progress);
      scene.style.setProperty("--letter-sway", Math.sin(progress * Math.PI) * 19);
      scene.dataset.front = String(progress > .56);
    }
    function cancel() {
      serial++; cancelAnimationFrame(frame); frame = 0;
      settle?.(false); settle = null;
      paint(done ? 1 : 0);
      scene.dataset.revealed = String(done); scene.dataset.revealing = "false";
      envelope.setAttribute("aria-hidden", String(!done)); envelope.disabled = !done;
      if (!done || !opened) closeLetter();
      hint.textContent = done ? (opened ? "轻点小猪收好" : "轻点小猪，打开信封") : "把下面两张照片拖进爱心框";
    }
    function reset() { done = false; cancel(); }
    function reveal() {
      if (done || frame || !canPull()) return Promise.resolve(false);
      const token = ++serial, ms = reduced.matches ? 200 : 1900;
      scene.dataset.revealing = "true"; hint.textContent = "小猪信封沿着丝带来啦";
      onBegin();
      return new Promise(resolve => {
        settle = resolve; let start;
        function tick(time) {
          if (token !== serial) return;
          start ??= time;
          const t = Math.min(1, (time - start) / ms);
          paint(t * t * (3 - 2 * t));
          if (t < 1) { frame = requestAnimationFrame(tick); return; }
          frame = 0; settle = null; done = true;
          scene.dataset.revealing = "false"; scene.dataset.revealed = "true";
          envelope.setAttribute("aria-hidden", "false"); envelope.disabled = false;
          hint.textContent = "轻点小猪，打开信封";
          onReveal(); envelope.focus({ preventScroll: true });
          announce("小猪信封沿着丝带滑落了，轻点小猪打开。"); resolve(true);
        }
        frame = requestAnimationFrame(tick);
      });
    }
    envelope.addEventListener("click", () => {
      if (!done || !canPull()) return;
      if (opened) { closeLetter(); hint.textContent = "轻点小猪，打开信封"; return; }
      opened = true; scene.dataset.opened = "true";
      envelope.setAttribute("aria-expanded", "true");
      envelope.setAttribute("aria-label", "小猪信封已打开，点击收好信纸");
      paper.setAttribute("aria-hidden", "false");
      hint.textContent = "轻点小猪收好"; onOpen?.();
      announce(`${letterText.textContent}，${window.GIFT_STORY.letter.recipient}。`);
    });
    reset();
    return { reveal, cancel, reset, get revealed() { return done; },
      get opened() { return opened; }, get revealing() { return !!frame; } };
  }
};
