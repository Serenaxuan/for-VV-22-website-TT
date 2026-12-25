"use strict";

window.PhotoBooth = (() => {
  function mount(root, { onState, onAnnounce } = {}) {
    const $ = id => root.querySelector(`#${id}`);
    const video = $("booth-video"), primary = $("booth-primary");
    const cameraAction = $("booth-camera-action");
    const paper = $("booth-print"), image = $("booth-print-image");
    const config = window.GIFT_STORY.photobooth;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const timers = new Map(), motions = new Set();
    let active = false, state = "entrance", generation = 0, stream = null;
    let shots = [], selected = [], printBlob = null, printUrl = null, printDate = null;
    let pendingDownload = false;
    const childhoodHead = new Image();
    let headReady = null;
    function prepareHead() {
      if (headReady) return headReady;
      childhoodHead.src = new URL("booth-assets/childhood-head.png?v=20261221-39", document.baseURI).href;
      headReady = childhoodHead.decode().then(() => {
        refreshPaper(); return true;
      }, () => { headReady = null; return false; });
      return headReady;
    }

    $("booth-heading").textContent = config.slogan;
    $("booth-note").textContent = config.note;
    BoothFilm.attach(root);
    document.fonts?.ready.then(() => { if (active) refreshPaper(); });

    function fitGuide() {
      const frame = $("booth-camera-frame");
      if (frame.hidden || !frame.clientWidth || !frame.clientHeight) return;
      const height = Math.max(1, Math.min(frame.clientHeight - 48, (frame.clientWidth - 48) * 4 / 3));
      $("booth-screen").style.width = `${height * .75}px`;
      $("booth-screen").style.height = `${height}px`;
      $("booth-crop-guide").style.width = `${height * .75}px`;
      $("booth-crop-guide").style.height = `${height}px`;
    }
    const layoutObserver = new ResizeObserver(() => {
      fitGuide();
      root.style.setProperty("--work-height", `${$("booth-workspace").clientHeight - 20}px`);
    });
    layoutObserver.observe($("booth-workspace"));

    function valid(token) { return active && token === generation; }
    function stopCamera() {
      const previous = stream;
      stream = null;
      previous?.getTracks().forEach(track => track.stop());
      video.pause(); video.srcObject = null;
    }
    function cancel() {
      generation++;
      timers.forEach((resolve, id) => { clearTimeout(id); resolve(false); });
      timers.clear();
      motions.forEach(motion => motion.cancel()); motions.clear();
      stopCamera();
      $("booth-countdown").hidden = true;
      root.classList.remove("is-flashing");
    }
    function delay(ms, token) {
      return new Promise(resolve => {
        if (!valid(token)) { resolve(false); return; }
        const id = setTimeout(() => { timers.delete(id); resolve(valid(token)); }, ms);
        timers.set(id, resolve);
      });
    }
    function setState(value, message) {
      state = value; root.dataset.state = value;
      const entrance = ["entrance", "opening"].includes(value);
      $("booth-entrance").hidden = !entrance;
      $("booth-entrance").inert = !entrance;
      $("booth-layout").hidden = entrance;
      $("booth-layout").inert = entrance;
      $("booth-enter").disabled = value === "opening";
      root.setAttribute("aria-labelledby", entrance ? "booth-enter" : "booth-heading");
      const complete = value === "complete", printing = value === "printing";
      const choosing = value === "choosing";
      const working = ["requesting", "counting", "printing"].includes(value);
      const camera = ["welcome", "error", "requesting", "ready"].includes(value);
      root.dataset.result = String(complete || printing);
      primary.hidden = !choosing && !complete && !printing;
      primary.disabled = working || pendingDownload || choosing && selected.length !== 4;
      primary.textContent = complete ? "保存这张回忆 ↓" :
        printing ? "相纸正在出来…" : "打印这四张 →";
      cameraAction.hidden = !camera;
      cameraAction.disabled = value === "requesting";
      const cameraLabel = value === "ready" ? "开始拍摄" :
        value === "requesting" ? "等待授权…" : "打开摄像头";
      $("booth-camera-label").textContent = cameraLabel;
      cameraAction.setAttribute("aria-label", value === "ready" ?
        "开始拍摄，倒计时连拍六张照片" : cameraLabel);
      cameraAction.setAttribute("aria-busy", String(value === "requesting"));
      $("booth-retake").hidden = !complete;
      $("booth-retake").disabled = working || pendingDownload;
      $("booth-machine").hidden = complete || printing;
      $("booth-printer").hidden = !complete && !printing;
      $("booth-output").hidden = !complete && !printing;
      $("booth-camera-frame").hidden = choosing;
      $("booth-selected-panel").hidden = !choosing;
      $("booth-contact-heading").textContent = choosing ? "选出最喜欢的四张" : "拍摄进度";
      $("booth-selection").hidden = !choosing;
      if (complete) paper.style.transform = "translateY(0)";
      if (message !== undefined) $("booth-status").textContent = message;
      syncSelection();
      if (active) onState?.(`booth-${value}`);
    }
    function clearShots() {
      shots = []; selected = [];
      $("booth-shots").replaceChildren();
      for (let index = 0; index < 6; index++) {
        const cell = document.createElement("button");
        cell.type = "button"; cell.className = "booth-shot"; cell.disabled = true;
        cell.dataset.index = index;
        cell.setAttribute("aria-label", `第 ${index + 1} 张，还未拍摄`);
        cell.setAttribute("aria-pressed", "false");
        const number = document.createElement("span");
        number.className = "booth-shot-number"; number.textContent = String(index + 1).padStart(2, "0");
        const order = document.createElement("span");
        order.className = "booth-shot-order"; order.hidden = true;
        cell.append(number, order);
        cell.addEventListener("click", () => chooseShot(index));
        $("booth-shots").append(cell);
      }
      $("booth-selected-grid").replaceChildren();
      for (let index = 0; index < 4; index++) {
        const cell = document.createElement("button");
        cell.type = "button"; cell.className = "booth-pick-slot"; cell.disabled = true;
        cell.dataset.shot = "";
        const number = document.createElement("span");
        number.className = "booth-pick-number"; number.textContent = String(index + 1).padStart(2, "0");
        cell.append(number); cell.setAttribute("aria-label", `第 ${index + 1} 格，等待选择照片`);
        cell.addEventListener("click", () => {
          if (cell.dataset.shot !== "") chooseShot(Number(cell.dataset.shot));
        });
        $("booth-selected-grid").append(cell);
      }
      $("booth-progress").textContent = "0 / 6";
    }
    function fillShot(index, canvas) {
      const cell = $("booth-shots").children[index];
      const preview = new Image(); preview.src = canvas.toDataURL("image/jpeg", .85);
      preview.alt = `第 ${index + 1} 张照片`;
      cell.prepend(preview);
      cell.setAttribute("aria-label", `选择第 ${index + 1} 张照片`);
    }
    function syncSelection() {
      [...$("booth-shots").children].forEach((cell, index) => {
        const order = selected.indexOf(index);
        cell.disabled = state !== "choosing";
        cell.setAttribute("aria-pressed", String(order !== -1));
        const badge = cell.querySelector(".booth-shot-order");
        badge.hidden = order === -1; badge.textContent = String(order + 1);
        if (shots[index]) cell.setAttribute("aria-label",
          order === -1 ? `选择第 ${index + 1} 张照片` : `第 ${index + 1} 张，已选为第 ${order + 1} 格，点击取消`);
      });
      $("booth-selection").textContent = `已选 ${selected.length} / 4`;
      $("booth-paper-greeting").hidden = selected.length !== 4;
      [...$("booth-selected-grid").children].forEach((cell, index) => {
        const shot = selected[index];
        const changed = cell.dataset.shot !== (shot === undefined ? "" : String(shot));
        cell.disabled = state !== "choosing" || shot === undefined;
        cell.dataset.shot = shot === undefined ? "" : String(shot);
        cell.classList.toggle("is-filled", shot !== undefined);
        cell.setAttribute("aria-label", shot === undefined ? `第 ${index + 1} 格，等待选择照片` :
          `第 ${index + 1} 格是照片 ${shot + 1}，点击取消`);
        if (!changed) return;
        cell.querySelector("img")?.remove();
        if (shot !== undefined) {
          const preview = new Image(); preview.src = $("booth-shots").children[shot].querySelector("img").src;
          preview.alt = `已选第 ${index + 1} 格：照片 ${shot + 1}`; cell.prepend(preview);
        }
      });
    }
    function chooseShot(index) {
      if (!active || state !== "choosing" || !shots[index]) return;
      const order = selected.indexOf(index);
      if (order !== -1) selected.splice(order, 1);
      else if (selected.length < 4) selected.push(index);
      else {
        $("booth-status").textContent = "已经选好 4 张。想换一张，先点已选照片取消。";
        return;
      }
      setState("choosing", selected.length === 4 ?
        "四张都收好了，可以打印了。" :
        "点右侧照片填入左侧相纸，点已选照片可以取消。");
    }
    function fitPhoto(context, source, x, y, width, height, mirror = false) {
      const sw = source.videoWidth || source.naturalWidth || source.width;
      const sh = source.videoHeight || source.naturalHeight || source.height;
      if (!sw || !sh) throw new Error("empty photo");
      const scale = Math.max(width / sw, height / sh);
      const cropWidth = width / scale, cropHeight = height / scale;
      context.save();
      if (mirror) { context.translate(x + width, y); context.scale(-1, 1); x = 0; y = 0; }
      context.drawImage(source, (sw - cropWidth) / 2, (sh - cropHeight) / 2,
        cropWidth, cropHeight, x, y, width, height);
      context.restore();
    }
    function captureFrame() {
      fitGuide();
      return BoothFilm.capture(video, $("booth-screen").getBoundingClientRect(),
        $("booth-crop-guide").getBoundingClientRect(), 2201 + shots.length * 131);
    }
    function drawFrame(context) {
      BoothPaper.drawFrame(context, childhoodHead);
    }
    function drawBirthday(context) {
      BoothPaper.drawBirthday(context, config.name);
    }
    function refreshPaper() {
      drawFrame($("booth-paper-frame").getContext("2d"));
      const greeting = $("booth-paper-greeting").getContext("2d");
      greeting.clearRect(0, 0, 1500, 2000);
      drawBirthday(greeting);
    }
    async function makePrint(token) {
      if (!await prepareHead()) throw new Error("header image");
      if (!valid(token)) return false;
      await document.fonts?.ready;
      if (!valid(token)) return false;
      refreshPaper();
      const canvas = document.createElement("canvas"); canvas.width = 1500; canvas.height = 2000;
      const context = canvas.getContext("2d");
      context.drawImage($("booth-paper-frame"), 0, 0);
      const layout = BoothPaper.photos;
      selected.forEach((shotIndex, index) => {
        const x = layout.x + index % 2 * layout.column, y = layout.y + Math.floor(index / 2) * layout.row;
        context.fillStyle = "#ede3d2"; context.fillRect(x - 4, y - 4, layout.width + 8, layout.height + 8);
        fitPhoto(context, shots[shotIndex], x, y, layout.width, layout.height);
      });
      context.drawImage($("booth-paper-greeting"), 0, 0);
      printDate = new Date();
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
      if (!valid(token)) return false;
      if (!blob) throw new Error("print");
      if (printUrl) URL.revokeObjectURL(printUrl);
      printBlob = blob; printUrl = URL.createObjectURL(blob);
      image.src = printUrl;
      await image.decode();
      return valid(token);
    }
    async function print() {
      if (!active || state !== "choosing" || selected.length !== 4) return;
      const token = generation;
      stopCamera(); paper.style.transform = "translateY(-102%)";
      setState("printing", "相纸慢慢出来了，等这一刻被收好。");
      try {
        if (!await makePrint(token)) return;
        if (!await delay(reduced.matches ? 30 : 200, token)) return;
        const motion = paper.animate([
          { transform: "translateY(-102%)" }, { transform: "translateY(0)" }
        ], { duration: reduced.matches ? 160 : 4600, easing: "cubic-bezier(.2,.45,.25,1)", fill: "forwards" });
        motions.add(motion);
        try { await motion.finished; } catch { return; }
        finally {
          if (valid(token)) paper.style.transform = "translateY(0)";
          motion.cancel(); motions.delete(motion);
        }
        if (!valid(token)) return;
        setState("complete", "生日快乐，VV。把今天的这张回忆收好吧。");
        onAnnounce?.("四张照片已经打印。22岁生日快乐，可以保存这张回忆。");
      } catch {
        if (valid(token)) setState("choosing", "相纸没有完成，再点一次打印试试。");
      }
    }
    async function openCamera() {
      if (!active || pendingDownload || !["welcome", "error", "complete"].includes(state)) return;
      cancel(); const token = generation; clearShots();
      if (printUrl) URL.revokeObjectURL(printUrl);
      printUrl = null; printBlob = null; image.removeAttribute("src");
      setState("requesting", "请允许使用摄像头。坐近一点，把你们放进画面。");
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setState("error", "请使用本地预览或 HTTPS 页面，并允许摄像头。"); return;
        }
        const received = await navigator.mediaDevices.getUserMedia({
          audio: false, video: { facingMode: "user", width: { ideal: 1440 }, height: { ideal: 1080 } }
        });
        if (!valid(token)) { received.getTracks().forEach(track => track.stop()); return; }
        stream = received; video.srcObject = received;
        await video.play();
        if (!valid(token)) return;
        for (let tries = 0; !video.videoWidth && tries < 50; tries++)
          if (!await delay(100, token)) return;
        if (!video.videoWidth) throw new Error("video");
        fitGuide();
        BoothFilm.prepare(video, $("booth-screen").getBoundingClientRect(), $("booth-crop-guide").getBoundingClientRect());
        if (!valid(token)) return;
        received.getVideoTracks().forEach(track => track.addEventListener("ended", () => {
          if (valid(token) && stream === received && ["ready", "counting"].includes(state)) {
            cancel(); setState("error", "摄像头已断开，请重新打开。");
          }
        }, { once: true }));
        fitGuide(); setState("ready", "在竖屏画面里摆好姿势，拍 6 张再选 4 张。");
        cameraAction.focus({ preventScroll: true });
      } catch (error) {
        if (!valid(token)) return;
        stopCamera();
        const message = ["NotAllowedError", "SecurityError"].includes(error.name) ?
          "摄像头还没有获准，请允许使用摄像头后重试。" :
          ["NotFoundError", "DevicesNotFoundError"].includes(error.name) ?
            "没有找到摄像头，请检查连接后重试。" :
            "暂时无法打开摄像头，请重试。";
        setState("error", message);
      }
    }
    function beginChoosing() {
      stopCamera();
      refreshPaper();
      $("booth-progress").textContent = "6 / 6";
      setState("choosing", "点右侧照片填入左侧相纸，点已选照片可以取消。");
    }
    async function capture() {
      if (!active || state !== "ready" || !stream) return;
      const token = generation; clearShots();
      setState("counting", "看镜头，留住现在的你们。");
      try {
        for (let index = 0; index < 6; index++) {
          for (let second = 3; second > 0; second--) {
            if (!valid(token)) return;
            $("booth-countdown").textContent = String(second); $("booth-countdown").hidden = false;
            $("booth-status").textContent = `第 ${index + 1} 张 / 共 6 张 · ${second} 秒后拍摄`;
            if (!await delay(1000, token)) return;
          }
          $("booth-countdown").hidden = true;
          const shot = captureFrame(); shots.push(shot); fillShot(index, shot);
          $("booth-progress").textContent = `${index + 1} / 6`;
          if (!reduced.matches) root.classList.add("is-flashing");
          if (!await delay(140, token)) return;
          root.classList.remove("is-flashing");
          if (!await delay(280, token)) return;
        }
        if (valid(token)) beginChoosing();
      } catch {
        if (!valid(token)) return;
        stopCamera(); setState("error", "这次拍摄没有完成，请重新打开摄像头。");
      }
    }
    async function download() {
      if (!active || state !== "complete" || !printBlob || pendingDownload) return;
      pendingDownload = true; setState("complete");
      try {
        const date = [printDate.getFullYear(), String(printDate.getMonth() + 1).padStart(2, "0"),
          String(printDate.getDate()).padStart(2, "0")].join("-");
        const filename = `VV-22nd-memory-${date}.png`;
        const file = new File([printBlob], filename, { type: "image/png" });
        if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
          try { await navigator.share({ files: [file], title: config.title }); return; }
          catch (error) { if (error.name === "AbortError") return; }
        }
        const link = document.createElement("a"); link.href = printUrl; link.download = filename;
        document.body.append(link); link.click(); link.remove();
        $("booth-status").textContent = "已发起保存。手机也可以长按相纸图片保存。";
      } finally {
        pendingDownload = false;
        if (active && state === "complete") setState("complete");
      }
    }
    function nextInfo() {
      if (["entrance", "opening"].includes(state)) return {
        enabled: false, hidden: true, end: false, text: "点击窗帘外的箭头", label: "点击窗帘外的箭头，进入照相亭"
      };
      if (["welcome", "error", "requesting", "ready", "counting"].includes(state)) return {
        enabled: false, hidden: true, end: false,
        text: state === "ready" ? "开始拍摄" : "点击中央摄像头",
        label: "点击取景界面中央的按钮"
      };
      const enabled = active && ["choosing", "complete"].includes(state) &&
        !pendingDownload && (state !== "choosing" || selected.length === 4);
      return { enabled, end: false,
        text: state === "complete" ? "保存成片" : state === "choosing" ?
          selected.length === 4 ? "打印这四张" : `已选 ${selected.length} / 4` : "请稍等",
        label: state === "complete" ? "保存生日大头贴" : "选满四张后打印" };
    }
    function next() {
      if (!nextInfo().enabled) return;
      if (state === "complete") return download();
      if (state === "choosing") { print(); return; }
    }
    function enter() {
      active = true;
      prepareHead(); refreshPaper();
      document.fonts?.load('80px "Wish Swash"', "Sweet memory").then(() => {
        if (active) refreshPaper();
      }, () => {});
      if (printBlob && state === "complete") setState("complete", "生日快乐，VV。把今天的这张回忆收好吧。");
      else if (state === "choosing" && shots.length === 6) setState("choosing",
        selected.length === 4 ? "四张选好了，点「打印这四张」。" : "点右侧照片，填入左侧相纸。");
      else { clearShots(); setState("entrance", "点击窗帘外的箭头，进入照相亭。"); }
      (state === "entrance" ? $("booth-enter") : primary).focus({ preventScroll: true });
    }
    async function enterCurtain() {
      if (!active || state !== "entrance") return;
      const token = generation;
      setState("opening");
      if (!await delay(reduced.matches ? 80 : 900, token)) return;
      setState("welcome", "点画面中央的摄像头，给今天留下六个瞬间。");
      fitGuide(); cameraAction.focus({ preventScroll: true });
      onAnnounce?.("窗帘拉开了。点中央摄像头打开预览，再点开始拍摄。");
    }
    function leave() {
      active = false; cancel();
      if (!["complete", "choosing"].includes(state)) state = shots.length === 6 ? "choosing" : "entrance";
    }
    function reset() {
      leave(); state = "entrance"; printBlob = null; printDate = null;
      if (printUrl) URL.revokeObjectURL(printUrl);
      printUrl = null; image.removeAttribute("src"); clearShots();
      paper.style.transform = "translateY(-102%)";
      setState("entrance", "点击窗帘外的箭头，进入照相亭。");
    }
    $("booth-enter").addEventListener("click", enterCurtain);
    cameraAction.addEventListener("click", () => {
      if (state === "ready") capture();
      else if (["welcome", "error"].includes(state)) openCamera();
    });
    primary.addEventListener("click", next);
    $("booth-retake").addEventListener("click", openCamera);
    addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden || !active || ["entrance", "complete", "choosing", "printing"].includes(state)) return;
      if (state === "opening") { cancel(); setState("entrance"); return; }
      cancel(); clearShots(); setState("welcome", "拍摄已暂停，重新打开摄像头继续。");
    });
    reset();
    return { enter, leave, reset, next, nextInfo };
  }
  return { mount };
})();
