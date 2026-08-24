const GLOBAL_PALETTE = buildGlobalPalette();

export class GifEncoder {
  constructor(width, height, repeat = 0) {
    this.width = width;
    this.height = height;
    this.repeat = repeat;
    this.bytes = [];
    this.started = false;
    this.finished = false;
  }

  addFrame(imageData, delayCs) {
    if (this.finished) throw new Error('GIF is already finished');
    if (imageData.width !== this.width || imageData.height !== this.height) {
      throw new Error('Frame size does not match GIF size');
    }

    if (!this.started) {
      this.writeAscii('GIF89a');
      this.writeShort(this.width);
      this.writeShort(this.height);
      this.writeByte(0xf7);
      this.writeByte(0);
      this.writeByte(0);
      this.writeBytes(GLOBAL_PALETTE);
      if (this.repeat >= 0) this.writeLoopExtension(this.repeat);
      this.started = true;
    }

    this.writeByte(0x21);
    this.writeByte(0xf9);
    this.writeByte(4);
    this.writeByte(0x04);
    this.writeShort(Math.max(1, Math.min(65535, delayCs)));
    this.writeByte(0);
    this.writeByte(0);

    this.writeByte(0x2c);
    this.writeShort(0);
    this.writeShort(0);
    this.writeShort(this.width);
    this.writeShort(this.height);
    this.writeByte(0);

    const indexed = buildIndexedPixels(imageData);
    new LzwEncoder(indexed).encode(this);
  }

  finish() {
    if (this.finished) return this.toBlob();
    if (!this.started) {
      this.writeAscii('GIF89a');
      this.writeShort(this.width);
      this.writeShort(this.height);
      this.writeByte(0xf7);
      this.writeByte(0);
      this.writeByte(0);
      this.writeBytes(GLOBAL_PALETTE);
    }
    this.writeByte(0x3b);
    this.finished = true;
    return this.toBlob();
  }

  toBlob() {
    return new Blob([new Uint8Array(this.bytes)], { type: 'image/gif' });
  }

  writeLoopExtension(loops) {
    this.writeByte(0x21);
    this.writeByte(0xff);
    this.writeByte(11);
    this.writeAscii('NETSCAPE2.0');
    this.writeByte(3);
    this.writeByte(1);
    this.writeShort(loops);
    this.writeByte(0);
  }

  writeAscii(value) {
    for (let i = 0; i < value.length; i += 1) this.writeByte(value.charCodeAt(i));
  }

  writeShort(value) {
    this.writeByte(value & 0xff);
    this.writeByte((value >> 8) & 0xff);
  }

  writeByte(value) {
    this.bytes.push(value & 0xff);
  }

  writeBytes(values) {
    for (const value of values) this.writeByte(value);
  }
}

function buildGlobalPalette() {
  const palette = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i += 1) {
    palette[i * 3] = Math.round(((i >> 5) & 7) * 255 / 7);
    palette[i * 3 + 1] = Math.round(((i >> 2) & 7) * 255 / 7);
    palette[i * 3 + 2] = Math.round((i & 3) * 255 / 3);
  }
  return palette;
}

function buildIndexedPixels(imageData) {
  const { width, height, data } = imageData;
  const indexed = new Uint8Array(width * height);
  let errR = new Int32Array(width + 2);
  let errG = new Int32Array(width + 2);
  let errB = new Int32Array(width + 2);
  let nextErrR = new Int32Array(width + 2);
  let nextErrG = new Int32Array(width + 2);
  let nextErrB = new Int32Array(width + 2);
  let pos = 0;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const source = (y * width + x) * 4;
      const errorIndex = x + 1;
      const alpha = data[source + 3];
      const baseR = alpha < 128 ? 255 : data[source];
      const baseG = alpha < 128 ? 255 : data[source + 1];
      const baseB = alpha < 128 ? 255 : data[source + 2];
      const r = clamp(baseR + Math.trunc(errR[errorIndex] / 16));
      const g = clamp(baseG + Math.trunc(errG[errorIndex] / 16));
      const b = clamp(baseB + Math.trunc(errB[errorIndex] / 16));
      const slot = paletteSlot(r, g, b);
      indexed[pos] = slot;
      pos += 1;

      const paletteOffset = slot * 3;
      const dr = r - GLOBAL_PALETTE[paletteOffset];
      const dg = g - GLOBAL_PALETTE[paletteOffset + 1];
      const db = b - GLOBAL_PALETTE[paletteOffset + 2];
      spread(errR, nextErrR, errorIndex, dr);
      spread(errG, nextErrG, errorIndex, dg);
      spread(errB, nextErrB, errorIndex, db);
    }

    [errR, nextErrR] = [nextErrR, errR];
    [errG, nextErrG] = [nextErrG, errG];
    [errB, nextErrB] = [nextErrB, errB];
    nextErrR.fill(0);
    nextErrG.fill(0);
    nextErrB.fill(0);
  }

  return indexed;
}

function paletteSlot(r, g, b) {
  const red = Math.round(r * 7 / 255);
  const green = Math.round(g * 7 / 255);
  const blue = Math.round(b * 3 / 255);
  return (red << 5) | (green << 2) | blue;
}

function clamp(value) {
  return Math.max(0, Math.min(255, value));
}

function spread(current, next, index, error) {
  current[index + 1] += error * 7;
  next[index - 1] += error * 3;
  next[index] += error * 5;
  next[index + 1] += error;
}

class LzwEncoder {
  static minCodeSize = 8;
  static clearCode = 1 << LzwEncoder.minCodeSize;
  static eofCode = LzwEncoder.clearCode + 1;
  static firstCode = LzwEncoder.eofCode + 1;
  static maxCode = 1 << 12;

  constructor(pixels) {
    this.pixels = pixels;
  }

  encode(writer) {
    writer.writeByte(LzwEncoder.minCodeSize);
    const literal = this.encodeLiteralOnly();
    const compressed = this.encodeDictionary();
    writeBlocks(writer, compressed.length < literal.length ? compressed : literal);
  }

  encodeLiteralOnly() {
    const packed = [];
    const bits = new BitWriter(packed);
    const codeSize = LzwEncoder.minCodeSize + 1;

    // Conservative fallback: reset before decoders have to widen past 9 bits.
    bits.write(LzwEncoder.clearCode, codeSize);
    for (let i = 0; i < this.pixels.length; i += 1) {
      bits.write(this.pixels[i], codeSize);
      if ((i + 1) % 250 === 0 && i + 1 < this.pixels.length) {
        bits.write(LzwEncoder.clearCode, codeSize);
      }
    }
    bits.write(LzwEncoder.eofCode, codeSize);
    bits.finish();
    return packed;
  }

  encodeDictionary() {
    const packed = [];
    const bits = new BitWriter(packed);
    let dictionary = new Map();
    let codeSize = LzwEncoder.minCodeSize + 1;
    let nextCode = LzwEncoder.firstCode;

    const resetDictionary = () => {
      dictionary = new Map();
      codeSize = LzwEncoder.minCodeSize + 1;
      nextCode = LzwEncoder.firstCode;
    };

    bits.write(LzwEncoder.clearCode, codeSize);
    if (this.pixels.length === 0) {
      bits.write(LzwEncoder.eofCode, codeSize);
      bits.finish();
      return packed;
    }

    let prefix = this.pixels[0];
    for (let i = 1; i < this.pixels.length; i += 1) {
      const value = this.pixels[i];
      const key = prefix * 256 + value;
      const existingCode = dictionary.get(key);

      if (existingCode !== undefined) {
        prefix = existingCode;
        continue;
      }

      bits.write(prefix, codeSize);
      if (nextCode < LzwEncoder.maxCode) {
        dictionary.set(key, nextCode);
        nextCode += 1;
        if (nextCode > (1 << codeSize) && codeSize < 12) codeSize += 1;
      } else {
        bits.write(LzwEncoder.clearCode, codeSize);
        resetDictionary();
      }
      prefix = value;
    }

    bits.write(prefix, codeSize);
    bits.write(LzwEncoder.eofCode, codeSize);
    bits.finish();
    return packed;
  }
}

class BitWriter {
  constructor(output) {
    this.output = output;
    this.buffer = 0;
    this.bits = 0;
  }

  write(value, count) {
    this.buffer |= value << this.bits;
    this.bits += count;
    while (this.bits >= 8) {
      this.output.push(this.buffer & 0xff);
      this.buffer >>>= 8;
      this.bits -= 8;
    }
  }

  finish() {
    if (this.bits > 0) this.output.push(this.buffer & 0xff);
  }
}

function writeBlocks(writer, data) {
  let offset = 0;
  while (offset < data.length) {
    const length = Math.min(255, data.length - offset);
    writer.writeByte(length);
    for (let i = 0; i < length; i += 1) writer.writeByte(data[offset + i]);
    offset += length;
  }
  writer.writeByte(0);
}
