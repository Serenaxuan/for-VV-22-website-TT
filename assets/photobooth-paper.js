"use strict";

window.BoothPaper = (() => {
  const frameScale = 1.18, frameX = -135, frameY = -165.24;
  const photos = {
    x: frameX + 340 * frameScale, y: frameY + 482 * frameScale,
    width: 390 * frameScale, height: 520 * frameScale,
    column: 430 * frameScale, row: 604 * frameScale
  };
  const cream = "#fff8e9", ink = "#894c5b";
  function random(seed) {
    return () => {
      seed = Math.imul(1664525, seed) + 1013904223 | 0;
      return (seed >>> 0) / 4294967296;
    };
  }
  function foil(context, x, y, width, height) {
    const fill = context.createLinearGradient(x, y, x + width, y + height);
    fill.addColorStop(0, "#b38a3f"); fill.addColorStop(.22, "#e8cd85");
    fill.addColorStop(.45, "#f6e2a9"); fill.addColorStop(.68, "#c49d4d");
    fill.addColorStop(1, "#e0bf74");
    context.fillStyle = fill; context.fillRect(x, y, width, height);
    const roll = random(29 + y);
    for (let i = 0; i < 1800; i++) {
      context.fillStyle = i % 2 ? "#fff8d128" : "#72521d18";
      context.fillRect(x + roll() * width, y + roll() * height, 1 + roll() * 2, 1 + roll() * 2);
    }
  }
  function birthdayBand(context, y, height) {
    foil(context, 0, y, 1500, height);
    context.save();
    context.fillStyle = "#572936"; context.textAlign = "center"; context.textBaseline = "middle";
    context.font = '28px "Baskerville", "Times New Roman", serif';
    for (let i = 0; i < 5; i++) {
      context.fillText("Happy 22nd Birthday", 150 + i * 300, y + height / 2, 270);
      if (i < 4) context.fillText("·", 300 + i * 300, y + height / 2);
    }
    context.restore();
  }
  function starPath(context, radius, inner = .45, points = 5) {
    context.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const angle = -Math.PI / 2 + i * Math.PI / points;
      const r = i % 2 ? radius * inner : radius;
      const x = Math.cos(angle) * r, y = Math.sin(angle) * r;
      if (!i) context.moveTo(x, y); else context.lineTo(x, y);
    }
    context.closePath();
  }
  function sticker(context, type, x, y, size, angle = 0) {
    context.save(); context.translate(x, y); context.rotate(angle);
    context.shadowColor = "#6b4a3435"; context.shadowBlur = 7; context.shadowOffsetY = 4;
    context.lineJoin = "round"; context.strokeStyle = "#fffaf0"; context.lineWidth = 8;
    if (type === "star") {
      starPath(context, size / 2);
      const gold = context.createLinearGradient(-size / 2, -size / 2, size / 2, size / 2);
      gold.addColorStop(0, "#f5e3a4"); gold.addColorStop(.45, "#d7ad55"); gold.addColorStop(1, "#9f752f");
      context.fillStyle = gold; context.stroke(); context.fill();
      context.shadowColor = "transparent";
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + i * Math.PI * 2 / 5, b = a + Math.PI / 5;
        context.beginPath(); context.moveTo(0, 0);
        context.lineTo(Math.cos(a) * size / 2, Math.sin(a) * size / 2);
        context.lineTo(Math.cos(b) * size * .225, Math.sin(b) * size * .225);
        context.closePath(); context.fillStyle = i % 2 ? "#fff2c747" : "#976b302e"; context.fill();
      }
    } else if (type === "heart") {
      context.scale(size / 100, size / 100);
      context.beginPath(); context.moveTo(0, 40);
      context.bezierCurveTo(-76, -10, -35, -65, 0, -30);
      context.bezierCurveTo(35, -65, 76, -10, 0, 40); context.closePath();
      context.fillStyle = "#a45b71"; context.stroke(); context.fill();
      context.shadowColor = "transparent"; context.strokeStyle = "#e4b6bf"; context.lineWidth = 2;
      context.beginPath(); context.moveTo(-27, -26); context.quadraticCurveTo(-43, -14, -26, 3); context.stroke();
    } else {
      context.scale(size / 130, size / 130);
      context.beginPath(); context.roundRect(-54, -26, 108, 67, 7);
      context.fillStyle = "#ddb5bc"; context.stroke(); context.fill();
      context.shadowColor = "transparent";
      context.fillStyle = "#fff5df"; context.beginPath();
      context.ellipse(0, -26, 54, 14, 0, 0, Math.PI * 2); context.fill();
      context.strokeStyle = "#fff5df"; context.lineWidth = 7; context.lineCap = "round";
      for (const cx of [-37, -12, 15, 39]) {
        context.beginPath(); context.moveTo(cx, -24); context.lineTo(cx, cx === -12 ? -4 : -12); context.stroke();
      }
      context.fillStyle = "#f8edd2"; context.beginPath();
      context.ellipse(0, 43, 62, 10, 0, 0, Math.PI * 2); context.fill();
      for (const cx of [-26, 0, 26]) {
        context.strokeStyle = "#894c5b"; context.lineWidth = 4;
        context.beginPath(); context.moveTo(cx, -25); context.lineTo(cx, -55); context.stroke();
        context.fillStyle = "#e0ba64"; context.beginPath();
        context.ellipse(cx, -65, 4, 8, .1, 0, Math.PI * 2); context.fill();
      }
      context.fillStyle = "#a76478";
      for (const cx of [-33, -16, 16, 33]) {
        context.beginPath(); context.arc(cx, 12, 2.3, 0, Math.PI * 2); context.fill();
      }
    }
    context.restore();
  }
  function firework(context, x, y, radius) {
    context.save(); context.translate(x, y);
    context.strokeStyle = "#e5c983"; context.fillStyle = "#efd89b";
    context.lineWidth = 1.3; context.lineCap = "round";
    for (let i = 0; i < 22; i++) {
      const a = i * Math.PI * 2 / 22, reach = radius * (i % 3 ? .86 : 1);
      context.beginPath(); context.moveTo(Math.cos(a) * 8, Math.sin(a) * 8);
      context.quadraticCurveTo(Math.cos(a + .05) * reach * .6, Math.sin(a + .05) * reach * .6,
        Math.cos(a + .08) * reach, Math.sin(a + .08) * reach); context.stroke();
      context.beginPath(); context.arc(Math.cos(a + .08) * (reach + 6), Math.sin(a + .08) * (reach + 6),
        1.5, 0, Math.PI * 2); context.fill();
    }
    context.restore();
  }
  function drawFrame(context, head) {
    const background = context.createLinearGradient(0, 0, 1500, 2000);
    background.addColorStop(0, "#f0eadc"); background.addColorStop(.5, "#f8f3e8");
    background.addColorStop(1, "#eee8db");
    context.fillStyle = background; context.fillRect(0, 0, 1500, 2000);
    const roll = random(220039);
    for (let i = 0; i < 10000; i++) {
      context.fillStyle = i % 2 ? "#fffaf024" : "#9577450a";
      context.fillRect(roll() * 1500, roll() * 2000, 1.5, 1.5);
    }
    context.save();
    context.beginPath(); context.rect(0, 50, 1500, 1840);
    context.rect(frameX + 215 * frameScale, frameY + 296 * frameScale,
      1070 * frameScale, 1444 * frameScale); context.clip("evenodd");
    context.font = 'italic 62px "Snell Roundhand", "Apple Chancery", cursive';
    context.fillStyle = ink;
    for (let row = 0; row < 16; row++) {
      for (let col = 0; col < 4; col++) {
        context.save(); context.translate(col * 382 + (row % 2) * 84 + 25, row * 125 + 136);
        context.rotate(-.025); context.fillText("love vv", 0, 0); context.restore();
      }
    }
    for (let i = 0; i < 245; i++) {
      context.fillStyle = "#fffdf8d9"; context.beginPath();
      context.arc(roll() * 1500, 65 + roll() * 1810, 1.5 + roll() * 3.1, 0, Math.PI * 2); context.fill();
    }
    for (let i = 0; i < 38; i++) {
      context.save(); context.translate(roll() * 1500, 80 + roll() * 1790);
      context.rotate(roll() * Math.PI);
      foil(context, -5, -4, 9 + roll() * 8, 5 + roll() * 5); context.restore();
    }
    context.restore();
    context.save(); context.translate(frameX, frameY); context.scale(frameScale, frameScale);
    context.save();
    context.shadowColor = "#614f3924"; context.shadowBlur = 12; context.shadowOffsetY = 5;
    context.fillStyle = "#fffaf0"; context.fillRect(215, 296, 1070, 1444); context.restore();
    const matte = context.createLinearGradient(235, 318, 1265, 1718);
    matte.addColorStop(0, "#663843"); matte.addColorStop(.5, "#62333f"); matte.addColorStop(1, "#75424e");
    context.fillStyle = matte; context.fillRect(235, 318, 1030, 1400);
    context.fillStyle = "#ffffff05";
    for (let y = 318; y < 1718; y += 4) context.fillRect(235, y, 1030, 1);
    context.fillStyle = "#14050906";
    for (let x = 235; x < 1265; x += 4) context.fillRect(x, 318, 1, 1400);
    firework(context, 294, 461, 42); firework(context, 1206, 461, 42);
    context.save(); context.fillStyle = cream;
    context.font = '80px "Wish Swash", "Baskerville", serif';
    const titles = ["Sweet", "memory"].map(word => context.measureText(word));
    const ascent = Math.max(...titles.map(title => title.actualBoundingBoxAscent));
    const descent = Math.max(...titles.map(title => title.actualBoundingBoxDescent));
    const titleBaseline = (318 + 482) / 2 + (ascent - descent) / 2;
    context.textAlign = "right"; context.fillText("Sweet", 620, titleBaseline, 320);
    context.textAlign = "left"; context.fillText("memory", 880, titleBaseline, 320);
    if (head.complete && head.naturalWidth) {
      const height = 200, width = height * head.naturalWidth / head.naturalHeight;
      context.shadowColor = "#30172635"; context.shadowBlur = 5; context.shadowOffsetY = 3;
      context.drawImage(head, 750 - width / 2, 318 - height / 4, width, height);
    }
    context.restore();
    context.save(); context.fillStyle = cream; context.textAlign = "center";
    context.font = 'italic 59px "Snell Roundhand", "Apple Chancery", cursive';
    context.fillText("With tiantian", 750, 1680, 650);
    context.fillStyle = "#dfc17b";
    for (const x of [295, 1205]) {
      context.save(); context.translate(x, 1668); starPath(context, 18, .22, 4);
      context.fill(); context.restore();
    }
    context.restore();
    context.restore();
    sticker(context, "star", 1367, 465, 80, .12);
    sticker(context, "star", 82, 932, 67, -.16);
    sticker(context, "star", 1370, 1135, 59, .18);
    sticker(context, "star", 86, 1602, 73, -.15);
    sticker(context, "star", 220, 1710, 85, -.2);
    sticker(context, "heart", 120, 601, 81, -.17);
    sticker(context, "heart", 1380, 1490, 75, .18);
    sticker(context, "cake", 1357, 870, 133, .1);
    context.save(); context.translate(264, 1750); context.rotate(.12);
    context.strokeStyle = "#c49c4a"; context.lineWidth = 13; context.lineCap = "round";
    context.beginPath(); context.moveTo(-16, -4);
    context.bezierCurveTo(43, -47, 61, 49, 16, 20);
    context.bezierCurveTo(-15, 1, 67, -13, 74, 22);
    context.bezierCurveTo(93, 56, 117, 39, 144, 46); context.stroke();
    context.strokeStyle = "#f1d99a"; context.lineWidth = 3; context.stroke(); context.restore();
    birthdayBand(context, 0, 50); birthdayBand(context, 1890, 80);
  }
  function drawBirthday(context, name) {
    context.save(); context.translate(frameX, frameY); context.scale(frameScale, frameScale);
    context.textAlign = "center"; context.textBaseline = "middle";
    context.fillStyle = cream;
    context.shadowColor = "#2e0d2045"; context.shadowBlur = 7; context.shadowOffsetY = 3;
    context.font = 'italic 72px "Snell Roundhand", "Apple Chancery", cursive';
    context.fillText(`Happy 22nd Birthday, ${name}.`, 750, 1044, 930); context.restore();
  }
  return { drawFrame, drawBirthday, photos };
})();
