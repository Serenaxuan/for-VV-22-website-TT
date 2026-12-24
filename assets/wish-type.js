"use strict";

// Keep the paper lettering on English titles; Chinese uses each section's original font.
(() => {
  const selector = "#ritual-heading, #ritual-title, .ending-happy, .ending-age, .ending-birthday, .heart-script, .folder-script, .wish-love, #booth-heading, .disc-title";
  function letter(element) {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (/[A-Za-z0-9]/.test(node.nodeValue) && !node.parentElement.closest(".wish-word")) nodes.push(node);
    }
    for (const node of nodes) {
      const text = node.nodeValue;
      const fragment = document.createDocumentFragment();
      const words = /[A-Za-z0-9]+(?:['’][A-Za-z0-9]+)?|&/g;
      let end = 0;
      for (const match of text.matchAll(words)) {
        fragment.append(document.createTextNode(text.slice(end, match.index)));
        const word = document.createElement("span");
        word.className = "wish-word";
        for (const character of match[0]) {
          const glyph = document.createElement("span");
          glyph.className = "wish-letter"; glyph.textContent = character;
          word.append(glyph);
        }
        fragment.append(word); end = match.index + match[0].length;
      }
      fragment.append(document.createTextNode(text.slice(end)));
      node.replaceWith(fragment);
    }
  }
  function brand() {
    const element = document.querySelector(".brand");
    if (!element) return;
    if (document.getElementById("page").hasAttribute("data-chapter")) letter(element);
    else if (element.querySelector(".wish-word")) element.replaceChildren(document.createTextNode(element.textContent));
  }
  const update = () => {
    brand();
    document.querySelectorAll(selector).forEach(letter);
  };
  update();
  const observer = new MutationObserver(() => {
    brand();
    document.querySelectorAll(selector).forEach(letter);
  });
  observer.observe(document.body, { childList: true, characterData: true, subtree: true });
  observer.observe(document.getElementById("page"), { attributes: true, attributeFilter: ["data-chapter"] });
  document.fonts?.ready.then(() => {
    window.BirthdayRitual?.resize();
    window.dispatchEvent(new Event("resize"));
  });
})();
