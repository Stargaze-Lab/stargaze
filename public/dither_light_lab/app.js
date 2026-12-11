"use strict";

const byId = (id) => document.getElementById(id);
const palette = { background: "#070619", dark: "#070619", bright: "#f4f2ff" };
const defaults = {
  ...palette,
  pattern: "bayer", cell: 4, scale: 100, angle: 35, matrix: 8, jitter: 0,
  light: "spot", width: 85, softness: 78, intensity: 118, ambient: 0, contrast: 82,
  motion: "orbit", direction: -36, amplitude: 38, duration: 10.4, x: 50, y: 50,
  format: "square", maskScale: 50, maskAngle: 0, invert: false
};
const specs = {
  pattern: [
    ["cell", "Espaçamento", 4, 32, " px"],
    ["scale", "Tamanho da célula", 25, 120, "%"],
    ["angle", "Rotação da grade", -180, 180, "°"],
    ["matrix", "Matriz Bayer", 2, 8, "", 2, [2, 4, 8]],
    ["jitter", "Variação do padrão", 0, 80, "%"]
  ],
  light: [
    ["width", "Tamanho da luz", 5, 110, "%"],
    ["softness", "Suavidade", 2, 100, "%"],
    ["intensity", "Intensidade", 0, 220, "%"],
    ["ambient", "Luz ambiente", 0, 100, "%"],
    ["contrast", "Contraste", 25, 260, "%"]
  ],
  motion: [
    ["direction", "Direção", -180, 180, "°"],
    ["amplitude", "Amplitude", 0, 100, "%"],
    ["duration", "Duração do loop", 1, 20, " s", .1],
    ["x", "Centro horizontal", 0, 100, "%"],
    ["y", "Centro vertical", 0, 100, "%"]
  ],
  mask: [
    ["maskScale", "Escala", 10, 160, "%"],
    ["maskAngle", "Rotação", -180, 180, "°"]
  ]
};
const defaultMask = "7";
const maskPicker = byId("mask-preset");
const uploadOption = maskPicker.options[0];
for (const id of Object.keys(maskPresets)) {
  maskPicker.add(new Option(`Asset ${id}`, id), uploadOption);
}
maskPicker.value = defaultMask;
const state = { ...defaults };
const canvas = byId("canvas");
const mask = document.createElement("canvas");
const layer = document.createElement("canvas");
const context = canvas.getContext("2d");
const maskContext = mask.getContext("2d");
const layerContext = layer.getContext("2d");
const shapes = { square: [720, 720], wide: [960, 540], portrait: [540, 960] };
const matrices = {
  2: [0, 2, 3, 1],
  4: [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5],
  8: [
    0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26,
    12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22,
    3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25,
    15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21
  ]
};
let image = null;
let currentName = `Asset-${defaultMask}.svg`;
let currentMask = defaultMask;
let uploadedMask;
let maskPending = false;
let videoUrl = null;
let importVersion = 0;
let phase = .16;
let playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;
let lastTime = 0;
let previewFrame = -1;
let dirty = true;
let pointer = null;
let exporting = false;
const clamp = (value) => Math.max(0, Math.min(1, value));
const mod = (value, limit) => ((value % limit) + limit) % limit;
const smooth = (value) => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};
const radians = (angle) => angle * Math.PI / 180;
const status = (message) => { byId("status").textContent = message; };
const gridSpacing = ({ pattern, cell }) => (pattern === "lines" || pattern === "cross") ? cell * 2 : cell;

function refreshControls() {
  for (const element of document.querySelectorAll("[data-key]")) {
    const value = state[element.dataset.key];
    if (element.type === "checkbox") element.checked = value;
    else element.value = element.dataset.key === "matrix" ? [2, 4, 8].indexOf(value) : value;
    if (element.type === "range") {
      const output = element.labels[0].querySelector("output");
      const displayed = element.dataset.key === "cell" ? gridSpacing(state) : value;
      output.value = element.dataset.key === "matrix" ? `${value} × ${value}` : `${displayed}${element.dataset.unit}`;
      element.setAttribute("aria-valuetext", output.value);
    }
    if (element.type === "color") element.labels[0].querySelector(".hex").textContent = value.toUpperCase();
  }

  for (const button of document.querySelectorAll("[data-pattern]")) {
    button.setAttribute("aria-pressed", String(button.dataset.pattern === state.pattern));
  }

  byId("control-matrix").hidden = state.pattern !== "bayer";
  byId("control-amplitude").hidden = !["sweep", "orbit", "pulse"].includes(state.motion);
  byId("control-duration").hidden = ["fixed", "pointer"].includes(state.motion);
  byId("control-direction").hidden = state.light === "spot" && !["sweep", "orbit"].includes(state.motion);
  const unavailable = maskPending || !image || exporting;
  for (const id of ["video", "gif"]) {
    byId(id).disabled = unavailable || ["fixed", "pointer"].includes(state.motion);
  }
  byId("png").disabled = unavailable;
}

function setFormat() {
  const [width, height] = shapes[state.format];
  for (const target of [canvas, layer, mask]) {
    target.width = width;
    target.height = height;
  }
  byId("stage").style.setProperty("--ratio", width / height);
  redrawMask();
}

function redrawMask() {
  const { width, height } = mask;
  maskContext.setTransform(1, 0, 0, 1, 0, 0);
  maskContext.clearRect(0, 0, width, height);
  if (!image) return;

  const fit = Math.min(width / image.naturalWidth, height / image.naturalHeight) * state.maskScale / 100;
  const maskWidth = image.naturalWidth * fit;
  const maskHeight = image.naturalHeight * fit;
  maskContext.translate(width / 2, height / 2);
  maskContext.rotate(radians(state.maskAngle));
  maskContext.drawImage(image, -maskWidth / 2, -maskHeight / 2, maskWidth, maskHeight);
  dirty = true;
}

async function importMask(id, filename, source) {
  const version = ++importVersion;
  maskPending = true;
  refreshControls();
  try {
    const markup = await source;
    if (version !== importVersion) return;
    const document = new DOMParser().parseFromString(markup, "image/svg+xml");
    const svg = document.documentElement;
    if (svg.localName !== "svg" || svg.namespaceURI !== "http://www.w3.org/2000/svg" || document.querySelector("parsererror")) {
      throw new Error("O arquivo precisa conter um SVG válido.");
    }

    // Give viewBox-only logos intrinsic dimensions that match their proportions.
    const viewBox = svg.getAttribute("viewBox")?.trim().split(/[\s,]+/).map(Number);
    if (viewBox?.length === 4 && viewBox.every(Number.isFinite) && viewBox[2] > 0 && viewBox[3] > 0) {
      const normalization = 1024 / Math.max(viewBox[2], viewBox[3]);
      svg.setAttribute("width", String(viewBox[2] * normalization));
      svg.setAttribute("height", String(viewBox[3] * normalization));
    }

    // Decode in SVG image mode. Nothing from the file is inserted into the page DOM.
    const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    try {
      const decoded = new Image();
      decoded.src = url;
      await decoded.decode();
      if (version !== importVersion) return;
      image = decoded;
      currentName = filename;
      currentMask = id;
      if (id === "upload") {
        uploadedMask = { filename, markup };
        uploadOption.textContent = filename;
        uploadOption.hidden = false;
      }
      maskPicker.value = id;
      state.maskScale = defaults.maskScale;
      redrawMask();
      status(id === "upload" ? "Máscara importada." : "");
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch (error) {
    if (version === importVersion) {
      maskPicker.value = currentMask;
      status(error.message || "Não foi possível abrir o SVG.");
    }
  } finally {
    if (version === importVersion) {
      maskPending = false;
      refreshControls();
    }
  }
}

function selectMask(id) {
  if (id === "upload") {
    if (uploadedMask) importMask(id, uploadedMask.filename, uploadedMask.markup);
    return;
  }
  importMask(id, `Asset-${id}.svg`, maskPresets[id]);
}

function openFile(file) {
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) {
    status("Escolha um SVG de até 5 MB.");
    return;
  }
  importMask("upload", file.name, file.text());
}

function lighting(time, width, height, options, cursor) {
  const angle = radians(options.direction);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const cycle = time * Math.PI * 2;
  const basis = Math.min(width, height);
  const reach = options.amplitude / 100 * basis * .72;
  const size = options.width / 100 * basis;
  const feather = Math.max(1, size * options.softness / 100);
  const ambient = options.ambient / 100;
  const intensity = options.intensity / 100;
  const contrast = options.contrast / 100;
  let cx = width * options.x / 100;
  let cy = height * options.y / 100;
  let power = 1;
  if (options.motion === "sweep") {
    const distance = Math.sin(cycle) * reach;
    cx += cos * distance;
    cy += sin * distance;
  } else if (options.motion === "orbit") {
    cx += reach * (Math.cos(cycle) * cos - Math.sin(cycle) * sin * .58);
    cy += reach * (Math.cos(cycle) * sin + Math.sin(cycle) * cos * .58);
  } else if (options.motion === "pulse") {
    power -= (.5 - Math.cos(cycle) * .5) * options.amplitude / 100;
  } else if (options.motion === "pointer" && cursor) {
    cx = cursor[0] * width;
    cy = cursor[1] * height;
  }

  return (x, y) => {
    let gradient;
    if (options.light === "spot") {
      gradient = (size - Math.hypot(x - cx, y - cy)) / feather;
    } else {
      const projection = (x - cx) * cos + (y - cy) * sin;
      gradient = options.light === "band"
        ? (size * .5 - Math.abs(projection)) / (feather * .5)
        : .5 - (projection + size - basis * .47) / feather;
    }
    const level = ambient + smooth(gradient) * intensity * power;
    return clamp((level - .5) * contrast + .5);
  };
}

function randomCell(column, row) {
  let hash = Math.imul(column, 374761393) + Math.imul(row, 668265263);
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
  return ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
}

const halftoneMarks = {
  halftone(path, x, y, cell, scale, coverage) {
    const radius = Math.sqrt(coverage / Math.PI) * cell * scale;
    if (radius <= .13) return;
    path.moveTo(x + radius, y);
    path.arc(x, y, radius, 0, Math.PI * 2);
  },
  lines(path, x, y, cell, scale, coverage) {
    const thickness = cell * scale * coverage;
    path.rect(x - cell / 2, y - thickness / 2, cell + .25, thickness);
  },
  cross(path, x, y, cell, scale, coverage) {
    const armRatio = .4;
    const span = Math.sqrt(coverage / (2 * armRatio - armRatio ** 2)) * cell * scale;
    const arm = span * armRatio;
    path.rect(x - span / 2, y - arm / 2, span, arm);
    path.rect(x - arm / 2, y - span / 2, arm, span);
  }
};

function draw(target, time, options, transparent = false, cursor = pointer) {
  const { width, height } = target.canvas;
  if (width !== layer.width || height !== layer.height) return;
  const drawMark = halftoneMarks[options.pattern];
  const thresholdPattern = options.pattern === "bayer";
  const cell = gridSpacing(options);
  const scale = options.scale / 100;
  const variation = options.jitter / 100;
  const angle = radians(options.angle);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const midX = width / 2;
  const midY = height / 2;
  const columns = Math.ceil((Math.abs(width * cos) + Math.abs(height * sin)) / (2 * cell)) + 1;
  const rows = Math.ceil((Math.abs(width * sin) + Math.abs(height * cos)) / (2 * cell)) + 1;
  const brightness = lighting(time, width, height, options, cursor);
  const matrixSize = options.matrix;
  const matrix = matrices[matrixSize];

  layerContext.globalCompositeOperation = "source-over";
  layerContext.setTransform(1, 0, 0, 1, 0, 0);
  layerContext.fillStyle = options.dark;
  layerContext.fillRect(0, 0, width, height);
  layerContext.setTransform(cos, sin, -sin, cos, midX, midY);
  const brightPath = new Path2D();
  const darkPath = new Path2D();

  for (let row = -rows; row <= rows; row++) {
    for (let column = -columns; column <= columns; column++) {
      const x = column * cell;
      const y = row * cell;
      const screenX = midX + x * cos - y * sin;
      const screenY = midY + x * sin + y * cos;
      if (screenX < -cell || screenY < -cell || screenX > width + cell || screenY > height + cell) continue;

      const noise = variation || options.pattern === "noise" ? randomCell(column, row) : .5;
      const value = clamp(brightness(screenX, screenY) + (noise - .5) * variation);
      if (drawMark) {
        // Use light marks in the shadows and dark marks in the highlights.
        if (value > .5) brightPath.rect(x - cell / 2, y - cell / 2, cell + .35, cell + .35);
        const coverage = Math.min(value, 1 - value);
        if (coverage > 0) drawMark(value > .5 ? darkPath : brightPath, x, y, cell, scale, coverage);
      } else {
        const threshold = thresholdPattern
          ? (matrix[mod(row, matrixSize) * matrixSize + mod(column, matrixSize)] + .5) / (matrixSize * matrixSize)
          : noise;
        if (value > threshold) {
          const size = cell * scale;
          brightPath.rect(x - size / 2, y - size / 2, size + (scale >= 1 ? .25 : 0), size + (scale >= 1 ? .25 : 0));
        }
      }
    }
  }
  layerContext.fillStyle = options.bright;
  layerContext.fill(brightPath);
  if (drawMark) {
    layerContext.fillStyle = options.dark;
    layerContext.fill(darkPath);
  }

  layerContext.resetTransform();
  layerContext.globalCompositeOperation = options.invert ? "destination-out" : "destination-in";
  layerContext.drawImage(mask, 0, 0);
  target.clearRect(0, 0, width, height);
  if (!transparent) {
    target.fillStyle = options.background;
    target.fillRect(0, 0, width, height);
  }
  target.drawImage(layer, 0, 0);
}

function updateTransport() {
  const button = byId("play");
  const label = playing ? "Pausar" : "Reproduzir";
  button.classList.toggle("playing", playing);
  button.setAttribute("aria-label", label);
  button.title = label;
}

function frame(now) {
  const elapsed = lastTime ? Math.min(now - lastTime, 100) : 0;
  lastTime = now;
  const animated = playing && !exporting && !["fixed", "pointer"].includes(state.motion);
  if (animated) phase = (phase + elapsed / (state.duration * 1000)) % 1;
  const total = Math.round(state.duration * LOOP_FPS);
  const index = Math.floor(phase * total);
  if (!exporting && (dirty || (animated && index !== previewFrame))) {
    draw(context, animated ? index / total : phase, state);
    byId("timeline").value = Math.round(phase * 1000);
    byId("phase").value = `${Math.round(phase * 100)}%`;
    previewFrame = index;
    dirty = false;
  }
  requestAnimationFrame(frame);
}

function exportName(extension) {
  return `${currentName.replace(/\.svg$/i, "")}-dither.${extension}`;
}

function download(blob, extension) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = exportName(extension);
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}

function exportPng() {
  if (!image || exporting) return;
  const output = document.createElement("canvas");
  output.width = canvas.width;
  output.height = canvas.height;
  draw(output.getContext("2d"), phase, state, byId("transparent").checked);
  output.toBlob((blob) => {
    if (blob) {
      download(blob, "png");
      status(`PNG exportado · ${output.width} × ${output.height} px.`);
    } else status("Não foi possível gerar o PNG.");
  }, "image/png");
}

function showLoop(blob, duration, fixedRate, transparentGif) {
  const gif = blob.type === "image/gif";
  const extension = gif ? "gif" : blob.type.includes("mp4") ? "mp4" : "webm";
  const link = byId("save-video");
  const video = byId("video-preview");
  const image = byId("gif-preview");
  const previousUrl = videoUrl;
  videoUrl = URL.createObjectURL(blob);
  link.href = videoUrl;
  link.download = exportName(extension);
  link.textContent = `Baixar ${extension.toUpperCase()}`;
  image.hidden = !gif;
  video.hidden = gif;
  if (gif) {
    video.pause();
    video.removeAttribute("src");
    video.load();
    image.alt = transparentGif ? "Prévia do GIF com fundo transparente" : "Prévia do GIF com fundo";
    image.classList.toggle("transparent", transparentGif);
    image.src = videoUrl;
  } else {
    image.removeAttribute("src");
    video.src = videoUrl;
  }
  if (previousUrl) URL.revokeObjectURL(previousUrl);

  const seconds = duration.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  const rate = fixedRate ? `${LOOP_FPS} fps` : `até ${LOOP_FPS} fps`;
  const transparency = gif ? (transparentGif ? " · Sem fundo" : " · Com fundo") : "";
  byId("video-info").textContent = `${link.download} · ${seconds} s · ${rate}${transparency}`;
  byId("video-result").hidden = false;
}

const yieldToPage = () => new Promise((resolve) => setTimeout(resolve, 0));

async function renderLoopFrames(total, render) {
  for (let index = 0; index < total; index++) {
    await render(index);
    if (index % 5 === 0) {
      status(`Gerando loop… ${Math.round((index + 1) * 100 / total)}%`);
      await yieldToPage();
    }
  }
}

async function encodeGif(output, options, total, transparent) {
  const target = output.getContext("2d", { willReadFrequently: true });
  const { width, height } = output;
  const gif = createGif(width, height, options, transparent);
  await renderLoopFrames(total, (index) => {
    draw(target, index / total, options, true);
    gif.addFrame(target.getImageData(0, 0, width, height).data);
  });
  return gif.finish();
}

async function encodeVideo(output, options, total) {
  if (!window.VideoEncoder || !window.VideoFrame) return null;
  const settings = {
    codec: "vp8", width: output.width, height: output.height,
    framerate: LOOP_FPS, bitrate: 5000000, latencyMode: "realtime"
  };
  const support = await VideoEncoder.isConfigSupported(settings);
  if (!support.supported) return null;

  const target = output.getContext("2d");
  const frames = [];
  let failure;
  const encoder = new VideoEncoder({
    output(chunk) {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      frames.push({ timestamp: chunk.timestamp / 1000, key: chunk.type === "key", data });
    },
    error(error) { failure = error; }
  });
  try {
    encoder.configure(settings);
    await renderLoopFrames(total, async (index) => {
      if (failure) throw failure;
      draw(target, index / total, options);
      const frame = new VideoFrame(output, { timestamp: index * FRAME_MS * 1000, duration: FRAME_MS * 1000 });
      try {
        encoder.encode(frame, { keyFrame: index % LOOP_FPS === 0 });
      } finally {
        frame.close();
      }
      if (encoder.encodeQueueSize >= 6) await encoder.flush();
    });
    await encoder.flush();
    if (failure) throw failure;
    if (frames.length !== total) return null;
    frames.sort((a, b) => a.timestamp - b.timestamp);
    return createWebm(output.width, output.height, frames);
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
}

async function recordVideo(output, options, total) {
  if (!output.captureStream || !window.MediaRecorder) {
    throw new Error("Vídeo indisponível neste navegador. Use a exportação em GIF.");
  }
  status("Gravando vídeo. Mantenha esta aba aberta.");
  const target = output.getContext("2d");
  draw(target, 0, options);
  const stream = output.captureStream(LOOP_FPS);
  try {
    const type = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/mp4"].find(
      (format) => MediaRecorder.isTypeSupported(format)
    );
    const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const pieces = [];
    return await new Promise((resolve, reject) => {
      recorder.ondataavailable = (event) => { if (event.data.size) pieces.push(event.data); };
      recorder.onstop = () => resolve(new Blob(pieces, { type: pieces[0]?.type || recorder.mimeType }));
      recorder.onerror = () => reject(new Error("A gravação foi interrompida pelo navegador."));
      recorder.start();
      const start = performance.now();
      let last = 0;
      const recordFrame = (now) => {
        if (recorder.state !== "recording") return;
        const index = Math.floor((now - start) / FRAME_MS);
        if (index >= total) {
          recorder.stop();
          return;
        }
        if (index > last) {
          draw(target, index / total, options);
          last = index;
        }
        requestAnimationFrame(recordFrame);
      };
      requestAnimationFrame(recordFrame);
    });
  } finally {
    stream.getTracks().forEach((track) => track.stop());
  }
}

async function exportLoop(format) {
  if (!image || exporting || maskPending) return;
  exporting = true;
  const workspace = byId("drop").closest(".workspace");
  workspace.inert = true;
  for (const id of ["upload", "reset"]) byId(id).disabled = true;
  status("Preparando o loop…");

  const options = { ...state };
  const total = Math.round(options.duration * LOOP_FPS);
  const transparentGif = byId("gif-transparent").checked;
  const output = document.createElement("canvas");
  output.width = canvas.width;
  output.height = canvas.height;
  let ready = false;
  try {
    let fixedRate = true;
    let blob;
    if (format === "gif") {
      blob = await encodeGif(output, options, total, transparentGif);
    } else {
      try {
        blob = await encodeVideo(output, options, total);
      } catch {
        // Retain video export where frame-by-frame encoding is unavailable.
      }
      if (!blob) {
        fixedRate = false;
        blob = await recordVideo(output, options, total);
      }
    }
    if (!blob.size) throw new Error("O arquivo ficou vazio. Tente exportar novamente.");
    showLoop(blob, total / LOOP_FPS, fixedRate, transparentGif);
    ready = true;
    status("");
  } catch (error) {
    status(error.message || "Não foi possível exportar o loop.");
  } finally {
    exporting = false;
    workspace.inert = false;
    for (const id of ["upload", "reset"]) byId(id).disabled = false;
    refreshControls();
    dirty = true;
    if (ready) byId("video-title").focus();
  }
}

for (const [group, entries] of Object.entries(specs)) {
  const container = byId(`${group}-controls`);
  for (const [key, label, min, max, unit, step = 1, discrete] of entries) {
    const row = document.createElement("div");
    row.className = "control";
    row.id = `control-${key}`;
    row.innerHTML = `<label for="setting-${key}">${label}<output aria-hidden="true"></output></label>
      <input id="setting-${key}" data-key="${key}" data-unit="${unit}" type="range"
        min="${discrete ? 0 : min}" max="${discrete ? discrete.length - 1 : max}" step="${discrete ? 1 : step}">`;
    container.append(row);
  }
}

for (const [key, label] of [["background", "Fundo"], ["dark", "Dither escuro"], ["bright", "Dither claro"]]) {
  const row = document.createElement("label");
  row.className = "color-row";
  row.innerHTML = `<span class="swatch"><input type="color" data-key="${key}">${label}</span><span class="hex" aria-hidden="true"></span>`;
  byId("color-controls").append(row);
}

for (const element of document.querySelectorAll("[data-key]")) {
  element.addEventListener("input", () => {
    const key = element.dataset.key;
    if (key === "matrix") state[key] = [2, 4, 8][Number(element.value)];
    else if (element.type === "checkbox") state[key] = element.checked;
    else if (element.type === "range") state[key] = Number(element.value);
    else state[key] = element.value;

    if (key === "format") setFormat();
    if (["maskScale", "maskAngle"].includes(key)) redrawMask();
    refreshControls();
    dirty = true;
  });
}

for (const button of document.querySelectorAll("[data-pattern]")) {
  button.addEventListener("click", () => {
    state.pattern = button.dataset.pattern;
    refreshControls();
    dirty = true;
  });
}

const tabs = [...document.querySelectorAll("[role=tab]")];
function selectTab(active) {
  for (const tab of tabs) {
    const selected = tab === active;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    byId(tab.getAttribute("aria-controls")).hidden = !selected;
  }
}
for (const [index, tab] of tabs.entries()) {
  tab.addEventListener("click", () => selectTab(tab));
  tab.addEventListener("keydown", (event) => {
    const indexes = { ArrowLeft: mod(index - 1, tabs.length), ArrowRight: mod(index + 1, tabs.length), Home: 0, End: tabs.length - 1 };
    const next = tabs[indexes[event.key]];
    if (next) {
      event.preventDefault();
      selectTab(next);
      next.focus();
    }
  });
}

byId("upload").addEventListener("click", () => byId("file").click());
maskPicker.addEventListener("change", () => selectMask(maskPicker.value));
byId("file").addEventListener("change", (event) => {
  openFile(event.target.files[0]);
  event.target.value = "";
});
const stage = byId("stage");
for (const type of ["dragenter", "dragover"]) {
  stage.addEventListener(type, (event) => {
    if (exporting || !event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    stage.classList.add("dragging");
  });
}
stage.addEventListener("dragleave", (event) => {
  if (!stage.contains(event.relatedTarget)) stage.classList.remove("dragging");
});
stage.addEventListener("drop", (event) => {
  event.preventDefault();
  stage.classList.remove("dragging");
  if (!exporting) openFile(event.dataTransfer.files[0]);
});
canvas.addEventListener("pointermove", (event) => {
  if (state.motion !== "pointer") return;
  const bounds = canvas.getBoundingClientRect();
  pointer = [(event.clientX - bounds.left) / bounds.width, (event.clientY - bounds.top) / bounds.height];
  dirty = true;
});
canvas.addEventListener("pointerleave", () => {
  pointer = null;
  dirty = true;
});
byId("play").addEventListener("click", () => {
  playing = !playing;
  updateTransport();
});
byId("restart").addEventListener("click", () => { phase = 0; dirty = true; });
byId("timeline").addEventListener("input", (event) => {
  playing = false;
  phase = Number(event.target.value) / 1000;
  updateTransport();
  dirty = true;
});
byId("palette").addEventListener("click", () => {
  Object.assign(state, palette);
  refreshControls();
  dirty = true;
});
byId("reset").addEventListener("click", () => {
  Object.assign(state, defaults);
  phase = .16;
  setFormat();
  refreshControls();
  status("Parâmetros restaurados.");
});
byId("png").addEventListener("click", exportPng);
byId("video").addEventListener("click", () => exportLoop("video"));
byId("gif").addEventListener("click", () => exportLoop("gif"));

setFormat();
refreshControls();
updateTransport();
selectMask(defaultMask);
requestAnimationFrame(frame);
