"use strict";

const LOOP_FPS = 25;
const FRAME_MS = 1000 / LOOP_FPS;

function gifPalette(dark, bright) {
  const rgb = (hex) => hex.slice(1).match(/../g).map((pair) => parseInt(pair, 16));
  const low = rgb(dark);
  const change = rgb(bright).map((channel, index) => channel - low[index]);
  const entries = new Uint8Array(64 * 3);
  for (let index = 1; index < 64; index++) {
    for (let channel = 0; channel < 3; channel++) {
      entries[index * 3 + channel] = Math.round(low[channel] + change[channel] * (index - 1) / 62);
    }
  }
  const span = change.reduce((sum, value) => sum + value ** 2, 0);
  const [red, green, blue] = change.map((value) => 62 * value / (span || 1));
  const origin = low[0] * red + low[1] * green + low[2] * blue;
  return { entries, red, green, blue, origin };
}

function gifLzw(pixels, dictionary) {
  const clear = 64;
  const end = 65;
  let next = 66;
  let bits = 7;
  let buffer = 0;
  let remaining = 0;
  let length = 0;
  const codes = new Uint8Array(pixels.length * 2 + 16);
  const emit = (code) => {
    buffer |= code << remaining;
    remaining += bits;
    while (remaining >= 8) {
      codes[length++] = buffer & 255;
      buffer >>>= 8;
      remaining -= 8;
    }
  };

  dictionary.fill(0);
  emit(clear);
  let prefix = pixels[0];
  for (let index = 1; index < pixels.length; index++) {
    const pixel = pixels[index];
    const pair = prefix * 64 + pixel;
    const entry = dictionary[pair];
    if (entry) {
      prefix = entry;
      continue;
    }
    emit(prefix);
    if (next === 4096) {
      emit(clear);
      dictionary.fill(0);
      next = 66;
      bits = 7;
    } else {
      if (next === (1 << bits)) bits++;
      dictionary[pair] = next++;
    }
    prefix = pixel;
  }
  emit(prefix);
  if (bits < 12 && next === (1 << bits)) bits++;
  emit(end);
  if (remaining) codes[length++] = buffer & 255;

  const blocks = new Uint8Array(length + Math.ceil(length / 255) + 1);
  let offset = 0;
  for (let start = 0; start < length; start += 255) {
    const end = Math.min(length, start + 255);
    blocks[offset++] = end - start;
    blocks.set(codes.subarray(start, end), offset);
    offset += end - start;
  }
  return blocks;
}

function createTransparentGif(width, height, options) {
  const bytes = (...values) => Uint8Array.of(...values);
  const short = (value) => [value & 255, value >>> 8];
  const { entries, red, green, blue, origin } = gifPalette(options.dark, options.bright);
  const encoder = new TextEncoder();
  const parts = [
    encoder.encode("GIF89a"),
    bytes(...short(width), ...short(height), 0xf5, 0, 0),
    entries,
    bytes(0x21, 0xff, 11),
    encoder.encode("NETSCAPE2.0"),
    bytes(3, 1, 0, 0, 0)
  ];
  const pixels = new Uint8Array(width * height);
  const dictionary = new Uint16Array(4096 * 64);
  // Clear to the transparent color before the next full frame.
  const control = bytes(0x21, 0xf9, 4, 0x09, ...short(FRAME_MS / 10), 0, 0);
  const descriptor = bytes(0x2c, 0, 0, 0, 0, ...short(width), ...short(height), 0, 6);
  return {
    addFrame(rgba) {
      for (let index = 0, offset = 0; index < pixels.length; index++, offset += 4) {
        if (rgba[offset + 3] < 128) {
          pixels[index] = 0;
          continue;
        }
        const level = rgba[offset] * red + rgba[offset + 1] * green + rgba[offset + 2] * blue - origin;
        pixels[index] = 1 + Math.min(62, Math.max(0, Math.round(level)));
      }
      parts.push(control, descriptor, gifLzw(pixels, dictionary));
    },
    finish() {
      return new Blob([...parts, bytes(0x3b)], { type: "image/gif" });
    }
  };
}

function unsignedBytes(value) {
  const bytes = [];
  do {
    bytes.unshift(value % 256);
    value = Math.floor(value / 256);
  } while (value);
  return Uint8Array.from(bytes);
}

function ebmlSize(value) {
  for (let length = 1; length <= 8; length++) {
    const limit = 2 ** (7 * length);
    if (value < limit - 1) {
      const data = unsignedBytes(limit + value);
      const size = new Uint8Array(length);
      size.set(data, length - data.length);
      return size;
    }
  }
  throw new RangeError("O vídeo excedeu o tamanho suportado.");
}

function ebml(id, ...parts) {
  const size = parts.reduce((total, part) => total + part.length, 0);
  const tag = unsignedBytes(id);
  const length = ebmlSize(size);
  const element = new Uint8Array(tag.length + length.length + size);
  element.set(tag);
  element.set(length, tag.length);
  let offset = tag.length + length.length;
  for (const part of parts) {
    element.set(part, offset);
    offset += part.length;
  }
  return element;
}

function createWebm(width, height, frames) {
  const uint = (id, value) => ebml(id, unsignedBytes(value));
  const string = (id, value) => ebml(id, new TextEncoder().encode(value));
  const duration = new DataView(new ArrayBuffer(8));
  duration.setFloat64(0, frames.length * FRAME_MS);
  const header = ebml(0x1a45dfa3,
    uint(0x4286, 1), uint(0x42f7, 1), uint(0x42f2, 4), uint(0x42f3, 8),
    string(0x4282, "webm"), uint(0x4287, 2), uint(0x4285, 2)
  );
  const metadata = ebml(0x1549a966,
    uint(0x2ad7b1, 1000000), ebml(0x4489, new Uint8Array(duration.buffer)),
    string(0x4d80, "Dither Light Lab"), string(0x5741, "Dither Light Lab")
  );
  const tracks = ebml(0x1654ae6b, ebml(0xae,
    uint(0xd7, 1), uint(0x73c5, 1), uint(0x83, 1), uint(0x9c, 0),
    uint(0x23e383, FRAME_MS * 1000000), string(0x86, "V_VP8"),
    ebml(0xe0, uint(0xb0, width), uint(0xba, height))
  ));
  const clusters = [];
  const cues = [];
  let clusterStart = 0;
  let blocks = [];
  let position = metadata.length + tracks.length;
  function endCluster() {
    if (!blocks.length) return;
    const cluster = ebml(0x1f43b675, uint(0xe7, clusterStart), ...blocks);
    cues.push(ebml(0xbb, uint(0xb3, clusterStart), ebml(0xb7, uint(0xf7, 1), uint(0xf1, position))));
    clusters.push(cluster);
    position += cluster.length;
    blocks = [];
  }
  for (const { timestamp, key, data } of frames) {
    if (key) {
      endCluster();
      clusterStart = timestamp;
    }
    const relativeTime = timestamp - clusterStart;
    const flags = key ? 0x80 : 0;
    blocks.push(ebml(0xa3, Uint8Array.of(0x81, relativeTime >>> 8, relativeTime & 255, flags), data));
  }
  endCluster();

  const contents = [metadata, tracks, ...clusters, ebml(0x1c53bb6b, ...cues)];
  const size = contents.reduce((total, part) => total + part.length, 0);
  return new Blob([header, unsignedBytes(0x18538067), ebmlSize(size), ...contents], { type: "video/webm" });
}
