"use strict";

// 保留调用接口，所有旧刺绣标注统一使用页面中文字体。
window.GiftEmbroidery = {
  text(value) {
    const text = document.createElement("span");
    text.className = "story-plain-text";
    text.textContent = String(value);
    return text;
  },
  lines() { return document.createDocumentFragment(); }
};
