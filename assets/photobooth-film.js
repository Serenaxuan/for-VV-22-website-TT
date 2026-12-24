"use strict";

// Provia-inspired portrait colour: restrained saturation, clear highlights,
// a trace of cyan in shadows, and fine luminance grain.
window.BoothFilm = (() => {
  const filter = "contrast(1.035) saturate(.92) brightness(1.035)";
  let grainUrl = null;
  let prepared = false;
  function random(seed) {
    let value = seed >>> 0;
    return () => {
      value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
      return value / 4294967296;
    };
  }
  function attach(root) {
    if (!grainUrl) {
      const canvas = document.createElement("canvas"); canvas.width = canvas.height = 128;
      const context = canvas.getContext("2d"), pixels = context.createImageData(128, 128);
      const noise = random(2201);
      for (let offset = 0; offset < pixels.data.length; offset += 4) {
        const value = noise() > .5 ? 255 : 0;
        pixels.data[offset] = pixels.data[offset + 1] = pixels.data[offset + 2] = value;
        pixels.data[offset + 3] = 24;
      }
      context.putImageData(pixels, 0, 0); grainUrl = canvas.toDataURL();
    }
    root.style.setProperty("--film-grade", filter);
    root.style.setProperty("--film-grain", `url("${grainUrl}")`);
  }
  function finish(context, width, height, seed) {
    context.save(); context.filter = "none"; context.globalCompositeOperation = "soft-light";
    const wash = context.createLinearGradient(0, 0, 0, height);
    wash.addColorStop(0, "#f9e2bd12"); wash.addColorStop(1, "#23675d12");
    context.fillStyle = wash; context.fillRect(0, 0, width, height); context.restore();
    const pixels = context.getImageData(0, 0, width, height), noise = random(seed);
    for (let offset = 0; offset < pixels.data.length; offset += 4) {
      const grain = (noise() + noise() + noise() - 1.5) * 5;
      pixels.data[offset] += grain;
      pixels.data[offset + 1] += grain;
      pixels.data[offset + 2] += grain;
    }
    context.putImageData(pixels, 0, 0);
  }
  function capture(source, view, frame, seed = 2201) {
    const sw = source.videoWidth || source.width, sh = source.videoHeight || source.height;
    if (!sw || !sh || !view.width || !view.height || !frame.width || !frame.height) throw new Error("empty frame");
    // Match the central 3:4 guide inside the actual CSS object-fit:cover preview.
    const scale = Math.max(view.width / sw, view.height / sh);
    const cropWidth = frame.width / scale, cropHeight = frame.height / scale;
    const canvas = document.createElement("canvas"); canvas.width = 720; canvas.height = 960;
    const context = canvas.getContext("2d");
    context.save(); context.filter = filter;
    context.translate(720, 0); context.scale(-1, 1);
    context.drawImage(source, (sw - cropWidth) / 2, (sh - cropHeight) / 2,
      cropWidth, cropHeight, 0, 0, 720, 960); context.restore();
    finish(context, 720, 960, seed);
    return canvas;
  }
  function prepare(source, view, frame) {
    if (prepared) return;
    // Warm the native video/filter pipeline before the user starts the countdown.
    const canvas = capture(source, view, frame);
    canvas.width = canvas.height = 1;
    prepared = true;
  }
  return { attach, capture, prepare };
})();
