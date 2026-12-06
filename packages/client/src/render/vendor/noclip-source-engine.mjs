// SPDX-License-Identifier: MIT
// Bundled from third_party/noclip-source-engine (magcius/noclip.website)

var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __decorateClass = (decorators, target, key, kind) => {
  var result = kind > 1 ? void 0 : kind ? __getOwnPropDesc(target, key) : target;
  for (var i = decorators.length - 1, decorator; i >= 0; i--)
    if (decorator = decorators[i])
      result = (kind ? decorator(target, key, result) : decorator(result)) || result;
  if (kind && result) __defProp(target, key, result);
  return result;
};

// third_party/noclip-source-engine/src/util.ts
function assert(b, message = "") {
  if (!b) {
    console.error(new Error().stack);
    throw new Error(`Assert fail: ${message}`);
  }
}
function assertExists(v, name = "") {
  if (v !== void 0 && v !== null)
    return v;
  else
    throw new Error(`Missing object ${name}`);
}
function nullify(v) {
  return v === void 0 ? null : v;
}
function readString(buffer, offs, length = -1, nulTerminated = true, encoding = null) {
  const buf = buffer.createTypedArray(Uint8Array, offs);
  if (length < 0)
    length = buf.byteLength;
  let byteLength = 0;
  while (true) {
    if (byteLength >= length)
      break;
    if (nulTerminated && buf[byteLength] === 0)
      break;
    byteLength++;
  }
  if (byteLength === 0)
    return "";
  if (encoding !== null) {
    return decodeString(buffer, offs, byteLength, encoding);
  } else {
    return copyBufferToString(buffer, offs, byteLength);
  }
}
function copyBufferToString(buffer, offs, byteLength) {
  const buf = buffer.createTypedArray(Uint8Array, offs);
  let S = "";
  for (let i = 0; i < byteLength; i++)
    S += String.fromCharCode(buf[i]);
  return S;
}
function decodeString(buffer, offs = void 0, byteLength = void 0, encoding = "utf8") {
  return new TextDecoder(encoding).decode(buffer.copyToBuffer(offs, byteLength));
}
function nArray(n, c) {
  const d = new Array(n);
  for (let i = 0; i < n; i++)
    d[i] = c(i);
  return d;
}
function leftPad(S, spaces, ch = "0") {
  return S.padStart(spaces, ch);
}
function setBitFlagEnabled(v, mask, enabled) {
  if (enabled)
    v |= mask;
  else
    v &= ~mask;
  return v;
}
function ensureInList(L, v) {
  if (!L.includes(v))
    L.push(v);
}

// third_party/noclip-source-engine/src/endian.ts
var test = new Uint16Array([65279]);
var testView = new DataView(test.buffer);
var systemEndianness = testView.getUint8(0) === 255 ? 0 /* LITTLE_ENDIAN */ : 1 /* BIG_ENDIAN */;
function getSystemEndianness() {
  return systemEndianness;
}

// third_party/noclip-source-engine/src/ArrayBufferSlice.ts
function isAligned(n, m) {
  return (n & m - 1) === 0;
}
var ArrayBufferSlice = class _ArrayBufferSlice {
  constructor(arrayBuffer, byteOffset = 0, byteLength = arrayBuffer.byteLength - byteOffset) {
    this.arrayBuffer = arrayBuffer;
    this.byteOffset = byteOffset;
    this.byteLength = byteLength;
    assert(byteOffset >= 0 && byteLength >= 0 && byteOffset + byteLength <= this.arrayBuffer.byteLength);
  }
  static fromView(view) {
    return new _ArrayBufferSlice(view.buffer, view.byteOffset, view.byteLength);
  }
  /**
   * Detach this ArrayBufferSlice from its underlying contents, in the hope that the underlying
   * ArrayBuffer storage can be GC'd. Note that this will break any type-safety that the ArrayBufferSlice
   * has. It is a quick fix for where it might be difficult to break reference cycles elswhere.
   * Use with caution!
   */
  destroy() {
    this.arrayBuffer = null;
  }
  /**
   * Return a sub-section of the buffer starting at byte offset {@param begin} and ending at byte
   * offset {@param end}. If no value is provided for end, or it is {@constant 0}, then the end is
   * the same as this {@see ArrayBufferSlice}.
   *
   * If you want a sub-section from a begin and *length* pair, see {@see subarray}.
   *
   * Note that by default, this sub-section is not a copy like {@see ArrayBuffer.prototype.slice},
   * it is a new {@see ArrayBufferSlice} object with the same underlying {@see ArrayBuffer}. However,
   * {@param copyData} can be passed in which will force a copy of the underlying {@see ArrayBuffer}.
   * This can be useful if there are plans to modify the underlying data, or if one wishes to save
   * off a small section of a larger buffer, letting the larger buffer get garbage collected.
   */
  slice(begin, end = 0, copyData = false) {
    const absBegin = this.byteOffset + begin;
    const absEnd = this.byteOffset + (end !== 0 ? end : this.byteLength);
    const byteLength = absEnd - absBegin;
    assert(byteLength >= 0 && byteLength <= this.byteLength);
    if (copyData)
      return new _ArrayBufferSlice(this.arrayBuffer.slice(absBegin, absEnd));
    else
      return new _ArrayBufferSlice(this.arrayBuffer, absBegin, byteLength);
  }
  /**
   * Return a sub-section of the buffer starting at byte offset {@param begin} and ending at byte
   * offset {@param end}. If no value is provided for end, or it is {@constant 0}, then the end is
   * the same as this {@see ArrayBufferSlice}.
   *
   * If you want a sub-section from a begin and *end* byte offset pair, see {@see slice}.
   *
   * Note that by default, this sub-section is not a copy like {@see ArrayBuffer.prototype.slice},
   * it is a new {@see ArrayBufferSlice} object with the same underlying {@see ArrayBuffer}. However,
   * {@param copyData} can be passed in which will force a copy of the underlying {@see ArrayBuffer}.
   * This can be useful if there are plans to modify the underlying data, or if one wishes to save
   * off a small section of a larger buffer, letting the larger buffer get garbage collected.
   */
  subarray(begin, byteLength, copyData = false) {
    const absBegin = this.byteOffset + begin;
    if (byteLength === void 0)
      byteLength = this.byteLength - begin;
    assert(byteLength >= 0 && byteLength <= this.byteLength);
    if (copyData)
      return new _ArrayBufferSlice(this.arrayBuffer.slice(absBegin, absBegin + byteLength));
    else
      return new _ArrayBufferSlice(this.arrayBuffer, absBegin, byteLength);
  }
  /**
   * Return a copy of the sub-section of the array starting at byte offset {@param begin} and with
   * length {@param byteLength}. If no value is provided for {@param begin}, then the sub-section
   * will start where this {@see ArrayBufferSlice} does. If no value is provided for
   * {@param byteLength}, then this sub-section will end where this {@see ArrayBufferSlice} does.
   *
   * Note that this will make a copy of the underlying ArrayBuffer. This should be used sparingly.
   *
   * A good use case for this is if you wish to save off a smaller portion of a larger buffer while
   * letting the larger buffer be garbage collected.
   */
  copyToBuffer(begin = 0, byteLength) {
    const absBegin = this.byteOffset + begin;
    if (byteLength === void 0)
      byteLength = this.byteLength - begin;
    return this.arrayBuffer.slice(absBegin, absBegin + byteLength);
  }
  createDataView(offs = 0, length) {
    if (offs === 0 && length === void 0) {
      return new DataView(this.arrayBuffer, this.byteOffset, this.byteLength);
    } else {
      return this.subarray(offs, length).createDataView();
    }
  }
  bswap16() {
    assert(this.byteLength % 2 === 0);
    const a = this.createTypedArray(Uint8Array);
    const o = new Uint8Array(this.byteLength);
    for (let i = 0; i < a.byteLength; i += 2) {
      o[i + 0] = a[i + 1];
      o[i + 1] = a[i + 0];
    }
    return new _ArrayBufferSlice(o.buffer);
  }
  bswap32() {
    assert(this.byteLength % 4 === 0);
    const a = this.createTypedArray(Uint8Array);
    const o = new Uint8Array(a.byteLength);
    for (let i = 0; i < a.byteLength; i += 4) {
      o[i + 0] = a[i + 3];
      o[i + 1] = a[i + 2];
      o[i + 2] = a[i + 1];
      o[i + 3] = a[i + 0];
    }
    return new _ArrayBufferSlice(o.buffer);
  }
  bswap(componentSize) {
    if (componentSize === 2) {
      return this.bswap16();
    } else if (componentSize === 4) {
      return this.bswap32();
    } else {
      throw new Error("Invalid componentSize");
    }
  }
  convertFromEndianness(endianness, componentSize) {
    if (componentSize !== 1 && endianness !== getSystemEndianness())
      return this.bswap(componentSize);
    else
      return this;
  }
  createTypedArray(clazz, offs = 0, count, endianness = 0 /* LITTLE_ENDIAN */) {
    const begin = this.byteOffset + offs;
    let byteLength;
    if (count !== void 0) {
      byteLength = clazz.BYTES_PER_ELEMENT * count;
    } else {
      byteLength = this.byteLength - offs;
      count = byteLength / clazz.BYTES_PER_ELEMENT;
      assert((count | 0) === count);
    }
    const componentSize = clazz.BYTES_PER_ELEMENT;
    const needsEndianSwap = componentSize > 1 && endianness !== getSystemEndianness();
    if (needsEndianSwap) {
      const componentSize_ = componentSize;
      const copy = this.subarray(offs, byteLength).bswap(componentSize_);
      return copy.createTypedArray(clazz);
    } else if (isAligned(begin, componentSize)) {
      return new clazz(this.arrayBuffer, begin, count);
    } else {
      return new clazz(this.copyToBuffer(offs, byteLength), 0);
    }
  }
};

// third_party/noclip-source-engine/src/SourceEngine/BSPFile.ts
import { vec2 as vec22, vec3 as vec38, vec4 as vec44 } from "gl-matrix";

// third_party/noclip-source-engine/src/BitMap.ts
var BitMap = class {
  constructor(numBits) {
    this.numBits = numBits;
    assert(numBits > 0);
    const numWords = this.numBits + 31 >>> 5;
    this.words = new Uint32Array(numWords);
  }
  copy(o) {
    assert(this.words.length === o.words.length);
    for (let i = 0; i < o.words.length; i++)
      this.words[i] = o.words[i];
  }
  fill(v) {
    const value = v ? 4294967295 : 0;
    for (let i = 0; i < this.words.length; i++)
      this.words[i] = value;
  }
  or(o) {
    assert(this.words.length >= o.words.length);
    for (let i = 0; i < o.words.length; i++)
      this.words[i] |= o.words[i];
  }
  setWord(wordIndex, wordValue) {
    this.words[wordIndex] = wordValue;
  }
  setWords(wordValues, firstWordIndex = 0) {
    for (let i = 0; i < wordValues.length; i++)
      this.words[firstWordIndex + i] = wordValues[i];
  }
  setBit(bitIndex, bitValue) {
    const wordIndex = bitIndex >>> 5;
    const mask = 1 << 31 - (bitIndex & 31) >>> 0;
    this.words[wordIndex] = setBitFlagEnabled(this.words[wordIndex], mask, bitValue);
  }
  getBit(bitIndex) {
    const wordIndex = bitIndex >>> 5;
    const mask = 1 << 31 - (bitIndex & 31) >>> 0;
    return !!(this.words[wordIndex] & mask);
  }
  hasAnyBit() {
    for (let i = 0; i < this.words.length; i++)
      if (this.words[i] !== 0)
        return true;
    return false;
  }
};

// third_party/noclip-source-engine/src/BuildVersion.ts
var GIT_REVISION = typeof __COMMIT_HASH !== "undefined" ? __COMMIT_HASH : `(development)`;
var GIT_SHORT_REVISION = GIT_REVISION.slice(0, 8);
var GITHUB_URL = `https://github.com/magcius/noclip.website`;
var GITHUB_REVISION_URL = `${GITHUB_URL}/commit/${GIT_REVISION}`;
var IS_DEVELOPMENT = false;

// third_party/noclip-source-engine/src/MathHelpers.ts
import { mat4, vec3 } from "gl-matrix";
var Vec3Zero = vec3.fromValues(0, 0, 0);
var Vec3One = vec3.fromValues(1, 1, 1);
var Vec3UnitX = vec3.fromValues(1, 0, 0);
var Vec3UnitY = vec3.fromValues(0, 1, 0);
var Vec3UnitZ = vec3.fromValues(0, 0, 1);
var Vec3NegX = vec3.fromValues(-1, 0, 0);
var Vec3NegY = vec3.fromValues(0, -1, 0);
var Vec3NegZ = vec3.fromValues(0, 0, -1);
var Mat4Identity = mat4.fromValues(
  1,
  0,
  0,
  0,
  0,
  1,
  0,
  0,
  0,
  0,
  1,
  0,
  0,
  0,
  0,
  1
);
var scratchVec3a = vec3.create();
var scratchVec3b = vec3.create();
var scratchVec3c = vec3.create();
var scratchVec3d = vec3.create();
var scratchVec3e = vec3.create();
function clamp(v, min, max) {
  return Math.max(min, Math.min(v, max));
}
function saturate(v) {
  return clamp(v, 0, 1);
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}
function invlerp(a, b, v) {
  return (v - a) / (b - a);
}
function projectionMatrixForFrustum(m, left, right, bottom, top, near, far) {
  const rl = 1 / (right - left);
  const tb = 1 / (top - bottom);
  m[0] = near * 2 * rl;
  m[1] = 0;
  m[2] = 0;
  m[3] = 0;
  m[4] = 0;
  m[5] = near * 2 * tb;
  m[6] = 0;
  m[7] = 0;
  m[8] = (right + left) * rl;
  m[9] = (top + bottom) * tb;
  m[11] = -1;
  m[12] = 0;
  m[13] = 0;
  m[15] = 0;
  if (far !== Infinity) {
    const nf = 1 / (near - far);
    m[10] = (far + near) * nf;
    m[14] = far * near * 2 * nf;
  } else {
    m[10] = -1;
    m[14] = -2 * near;
  }
}
function projectionMatrixForCuboid(m, left, right, bottom, top, near, far) {
  const rl = 1 / (right - left);
  const tb = 1 / (top - bottom);
  const nf = 1 / (near - far);
  m[0] = 2 * rl;
  m[1] = 0;
  m[2] = 0;
  m[3] = 0;
  m[4] = 0;
  m[5] = 2 * tb;
  m[6] = 0;
  m[7] = 0;
  m[8] = 0;
  m[9] = 0;
  m[10] = 2 * nf;
  m[11] = 0;
  m[12] = -(right + left) * rl;
  m[13] = -(top + bottom) * tb;
  m[14] = (far + near) * nf;
  m[15] = 1;
}
function normToLength(dst, len) {
  const vlen = vec3.length(dst);
  if (vlen > 0) {
    const inv = len / vlen;
    dst[0] = dst[0] * inv;
    dst[1] = dst[1] * inv;
    dst[2] = dst[2] * inv;
  }
}
function getMatrixTranslation(dst, m) {
  vec3.set(dst, m[12], m[13], m[14]);
}
var baseBuffer = new ArrayBuffer(4);
var asFloat32 = new Float32Array(baseBuffer);
var asUint32 = new Uint32Array(baseBuffer);
function vec3SetAll(dst, v) {
  vec3.set(dst, v, v, v);
}
function vec3FromBasis2(dst, pt, b0, s0, b1, s1) {
  dst[0] = pt[0] + b0[0] * s0 + b1[0] * s1;
  dst[1] = pt[1] + b0[1] * s0 + b1[1] * s1;
  dst[2] = pt[2] + b0[2] * s0 + b1[2] * s1;
}

// third_party/noclip-source-engine/src/Color.ts
function colorNewFromRGBA(r, g, b, a = 1) {
  return { r, g, b, a };
}
function colorFromRGBA(dst, r, g, b, a = 1) {
  dst.r = r;
  dst.g = g;
  dst.b = b;
  dst.a = a;
}
function colorCopy(dst, src, a = src.a) {
  dst.r = src.r;
  dst.g = src.g;
  dst.b = src.b;
  dst.a = a;
}
function colorNewCopy(src, a = src.a) {
  return { r: src.r, g: src.g, b: src.b, a };
}
function colorFromRGBA8(dst, n) {
  dst.r = (n >>> 24 & 255) / 255;
  dst.g = (n >>> 16 & 255) / 255;
  dst.b = (n >>> 8 & 255) / 255;
  dst.a = (n >>> 0 & 255) / 255;
}
var TransparentBlack = colorNewFromRGBA(0, 0, 0, 0);
var OpaqueBlack = colorNewFromRGBA(0, 0, 0, 1);
var TransparentWhite = colorNewFromRGBA(1, 1, 1, 0);
var White = colorNewFromRGBA(1, 1, 1, 1);
var Red = colorNewFromRGBA(1, 0, 0, 1);
var Green = colorNewFromRGBA(0, 1, 0, 1);
var Blue = colorNewFromRGBA(0, 0, 1, 1);
var Magenta = colorNewFromRGBA(1, 0, 1, 1);
var Yellow = colorNewFromRGBA(1, 1, 0, 1);
var Cyan = colorNewFromRGBA(0, 1, 1, 1);

// noclip-stub:noclip-rust-support
var noclip_rust_support_exports = {};
__export(noclip_rust_support_exports, {
  ArrayBufferTarget: () => ArrayBufferTarget,
  BSPRenderer: () => BSPRenderer,
  CLAPBOARD_ICON: () => CLAPBOARD_ICON,
  CameraAnimationManager: () => CameraAnimationManager,
  Checkbox: () => Checkbox,
  ConvexHull: () => ConvexHull,
  GlobalSaveManager: () => GlobalSaveManager,
  HIGHLIGHT_COLOR: () => HIGHLIGHT_COLOR,
  HardwareVertData: () => HardwareVertData,
  InterpolationStep: () => InterpolationStep,
  LayerPanel: () => LayerPanel,
  Muxer: () => Muxer,
  Panel: () => Panel,
  RENDER_HACKS_ICON: () => RENDER_HACKS_ICON,
  SaveManager: () => SaveManager,
  Slider: () => Slider,
  SourceEngineView: () => SourceEngineView,
  SourceEngineViewType: () => SourceEngineViewType,
  SourceRenderContext: () => SourceRenderContext,
  StudioModelInstance: () => StudioModelInstance,
  StudioPanel: () => StudioPanel,
  computeModelMatrixPosQAngle: () => computeModelMatrixPosQAngle,
  createDOMFromString: () => createDOMFromString,
  default: () => init,
  dfRange: () => dfRange,
  dfShow: () => dfShow,
  drawWorldSpaceLine: () => drawWorldSpaceLine,
  drawWorldSpacePoint: () => drawWorldSpacePoint,
  drawWorldSpaceText: () => drawWorldSpaceText,
  getDebugOverlayCanvas2D: () => getDebugOverlayCanvas2D,
  setChildren: () => setChildren,
  setElementHighlighted: () => setElementHighlighted
});
var ConvexHull = class {
  free() {
  }
  copy() {
    return this;
  }
};
var ArrayBufferTarget = class {
  constructor() {
    this.buffer = new ArrayBuffer(0);
  }
};
var Muxer = class {
};
var drawWorldSpaceLine = () => {
};
var drawWorldSpacePoint = () => {
};
var drawWorldSpaceText = () => {
};
var getDebugOverlayCanvas2D = () => null;
var computeModelMatrixPosQAngle = () => {
};
var StudioModelInstance = class {
};
var HardwareVertData = class {
};
var StudioPanel = class {
};
var CameraAnimationManager = class {
};
var InterpolationStep = {};
var CLAPBOARD_ICON = "";
var RENDER_HACKS_ICON = "";
var HIGHLIGHT_COLOR = "";
var setElementHighlighted = () => {
};
var SourceEngineViewType = { MainView: 0, Skybox: 1, WaterReflect: 2, WaterRefract: 3 };
var SourceEngineView = class {
};
var SourceRenderContext = class {
};
var BSPRenderer = class {
};
var GlobalSaveManager = { loadSetting: () => null, saveSetting: () => {
} };
var SaveManager = class {
};
var Panel = class {
};
var Slider = class {
};
var Checkbox = class {
};
var LayerPanel = class {
};
var setChildren = () => {
};
var createDOMFromString = () => null;
var dfRange = () => () => {
};
var dfShow = () => () => {
};
async function init() {
}

// third_party/noclip-source-engine/src/Common/Compression/LZMA.ts
function decodeLZMAProperties(buffer) {
  const view = buffer.createDataView();
  let properties = view.getUint8(0);
  const lc = properties % 9;
  properties = ~~(properties / 9);
  const lp = properties % 5;
  const pb = ~~(properties / 5);
  const dictionarySize = view.getUint32(1, true);
  return {
    // The number of high bits of the previous
    // byte to use as a context for literal encoding.
    lc,
    // The number of low bits of the dictionary
    // position to include in literal_pos_state.
    lp,
    // The number of low bits of the dictionary
    // position to include in pos_state.
    pb,
    // Dictionary Size is stored as an unsigned 32-bit
    // little endian integer. Any 32-bit value is possible,
    // but for maximum portability, only sizes of 2^n and
    // 2^n + 2^(n-1) should be used.
    dictionarySize
  };
}
function decompress(srcBuffer, properties, maxSize) {
  const bufView = noclip_rust_support_exports.lzma_decompress(srcBuffer.createTypedArray(Uint8Array), properties.lc, properties.lp, properties.pb, properties.dictionarySize, BigInt(maxSize));
  return ArrayBufferSlice.fromView(bufView);
}

// third_party/noclip-source-engine/src/Geometry.ts
import { vec3 as vec32, vec4, mat4 as mat42 } from "gl-matrix";

// third_party/noclip-source-engine/src/gfx/platform/GfxPlatformFormat.ts
function makeFormat(type, comp, flags) {
  return type << 16 | comp << 8 | flags;
}
var GfxFormat = ((GfxFormat3) => {
  GfxFormat3[GfxFormat3["F16_R"] = makeFormat(7 /* F16 */, 1 /* R */, 0 /* None */)] = "F16_R";
  GfxFormat3[GfxFormat3["F16_RG"] = makeFormat(7 /* F16 */, 2 /* RG */, 0 /* None */)] = "F16_RG";
  GfxFormat3[GfxFormat3["F16_RGB"] = makeFormat(7 /* F16 */, 3 /* RGB */, 0 /* None */)] = "F16_RGB";
  GfxFormat3[GfxFormat3["F16_RGBA"] = makeFormat(7 /* F16 */, 4 /* RGBA */, 0 /* None */)] = "F16_RGBA";
  GfxFormat3[GfxFormat3["F32_R"] = makeFormat(8 /* F32 */, 1 /* R */, 0 /* None */)] = "F32_R";
  GfxFormat3[GfxFormat3["F32_RG"] = makeFormat(8 /* F32 */, 2 /* RG */, 0 /* None */)] = "F32_RG";
  GfxFormat3[GfxFormat3["F32_RGB"] = makeFormat(8 /* F32 */, 3 /* RGB */, 0 /* None */)] = "F32_RGB";
  GfxFormat3[GfxFormat3["F32_RGBA"] = makeFormat(8 /* F32 */, 4 /* RGBA */, 0 /* None */)] = "F32_RGBA";
  GfxFormat3[GfxFormat3["U8_R"] = makeFormat(1 /* U8 */, 1 /* R */, 0 /* None */)] = "U8_R";
  GfxFormat3[GfxFormat3["U8_R_NORM"] = makeFormat(1 /* U8 */, 1 /* R */, 1 /* Normalized */)] = "U8_R_NORM";
  GfxFormat3[GfxFormat3["U8_RG"] = makeFormat(1 /* U8 */, 2 /* RG */, 0 /* None */)] = "U8_RG";
  GfxFormat3[GfxFormat3["U8_RG_NORM"] = makeFormat(1 /* U8 */, 2 /* RG */, 1 /* Normalized */)] = "U8_RG_NORM";
  GfxFormat3[GfxFormat3["U8_RGB"] = makeFormat(1 /* U8 */, 3 /* RGB */, 0 /* None */)] = "U8_RGB";
  GfxFormat3[GfxFormat3["U8_RGBA"] = makeFormat(1 /* U8 */, 4 /* RGBA */, 0 /* None */)] = "U8_RGBA";
  GfxFormat3[GfxFormat3["U8_RGBA_NORM"] = makeFormat(1 /* U8 */, 4 /* RGBA */, 1 /* Normalized */)] = "U8_RGBA_NORM";
  GfxFormat3[GfxFormat3["U8_RGBA_SRGB"] = makeFormat(1 /* U8 */, 4 /* RGBA */, 3)] = "U8_RGBA_SRGB";
  GfxFormat3[GfxFormat3["U16_R"] = makeFormat(2 /* U16 */, 1 /* R */, 0 /* None */)] = "U16_R";
  GfxFormat3[GfxFormat3["U16_R_NORM"] = makeFormat(2 /* U16 */, 1 /* R */, 1 /* Normalized */)] = "U16_R_NORM";
  GfxFormat3[GfxFormat3["U16_RG"] = makeFormat(2 /* U16 */, 2 /* RG */, 0 /* None */)] = "U16_RG";
  GfxFormat3[GfxFormat3["U16_RG_NORM"] = makeFormat(2 /* U16 */, 2 /* RG */, 1 /* Normalized */)] = "U16_RG_NORM";
  GfxFormat3[GfxFormat3["U16_RGB"] = makeFormat(2 /* U16 */, 3 /* RGB */, 0 /* None */)] = "U16_RGB";
  GfxFormat3[GfxFormat3["U16_RGBA"] = makeFormat(2 /* U16 */, 4 /* RGBA */, 0 /* None */)] = "U16_RGBA";
  GfxFormat3[GfxFormat3["U16_RGBA_NORM"] = makeFormat(2 /* U16 */, 4 /* RGBA */, 1 /* Normalized */)] = "U16_RGBA_NORM";
  GfxFormat3[GfxFormat3["U32_R"] = makeFormat(3 /* U32 */, 1 /* R */, 0 /* None */)] = "U32_R";
  GfxFormat3[GfxFormat3["U32_RG"] = makeFormat(3 /* U32 */, 2 /* RG */, 0 /* None */)] = "U32_RG";
  GfxFormat3[GfxFormat3["S8_R"] = makeFormat(4 /* S8 */, 1 /* R */, 0 /* None */)] = "S8_R";
  GfxFormat3[GfxFormat3["S8_RG"] = makeFormat(4 /* S8 */, 2 /* RG */, 0 /* None */)] = "S8_RG";
  GfxFormat3[GfxFormat3["S8_RGBA"] = makeFormat(4 /* S8 */, 4 /* RGBA */, 0 /* None */)] = "S8_RGBA";
  GfxFormat3[GfxFormat3["S8_R_NORM"] = makeFormat(4 /* S8 */, 1 /* R */, 1 /* Normalized */)] = "S8_R_NORM";
  GfxFormat3[GfxFormat3["S8_RG_NORM"] = makeFormat(4 /* S8 */, 2 /* RG */, 1 /* Normalized */)] = "S8_RG_NORM";
  GfxFormat3[GfxFormat3["S8_RGB_NORM"] = makeFormat(4 /* S8 */, 3 /* RGB */, 1 /* Normalized */)] = "S8_RGB_NORM";
  GfxFormat3[GfxFormat3["S8_RGBA_NORM"] = makeFormat(4 /* S8 */, 4 /* RGBA */, 1 /* Normalized */)] = "S8_RGBA_NORM";
  GfxFormat3[GfxFormat3["S16_R"] = makeFormat(5 /* S16 */, 1 /* R */, 0 /* None */)] = "S16_R";
  GfxFormat3[GfxFormat3["S16_RG"] = makeFormat(5 /* S16 */, 2 /* RG */, 0 /* None */)] = "S16_RG";
  GfxFormat3[GfxFormat3["S16_R_NORM"] = makeFormat(5 /* S16 */, 1 /* R */, 1 /* Normalized */)] = "S16_R_NORM";
  GfxFormat3[GfxFormat3["S16_RG_NORM"] = makeFormat(5 /* S16 */, 2 /* RG */, 1 /* Normalized */)] = "S16_RG_NORM";
  GfxFormat3[GfxFormat3["S16_RGB_NORM"] = makeFormat(5 /* S16 */, 3 /* RGB */, 1 /* Normalized */)] = "S16_RGB_NORM";
  GfxFormat3[GfxFormat3["S16_RGBA"] = makeFormat(5 /* S16 */, 4 /* RGBA */, 0 /* None */)] = "S16_RGBA";
  GfxFormat3[GfxFormat3["S16_RGBA_NORM"] = makeFormat(5 /* S16 */, 4 /* RGBA */, 1 /* Normalized */)] = "S16_RGBA_NORM";
  GfxFormat3[GfxFormat3["S32_R"] = makeFormat(6 /* S32 */, 1 /* R */, 0 /* None */)] = "S32_R";
  GfxFormat3[GfxFormat3["U16_RGBA_5551"] = makeFormat(97 /* U16_PACKED_5551 */, 4 /* RGBA */, 1 /* Normalized */)] = "U16_RGBA_5551";
  GfxFormat3[GfxFormat3["U16_RGB_565"] = makeFormat(98 /* U16_PACKED_565 */, 3 /* RGB */, 1 /* Normalized */)] = "U16_RGB_565";
  GfxFormat3[GfxFormat3["BC1"] = makeFormat(65 /* BC1 */, 4 /* RGBA */, 1 /* Normalized */)] = "BC1";
  GfxFormat3[GfxFormat3["BC1_SRGB"] = makeFormat(65 /* BC1 */, 4 /* RGBA */, 3)] = "BC1_SRGB";
  GfxFormat3[GfxFormat3["BC2"] = makeFormat(66 /* BC2 */, 4 /* RGBA */, 1 /* Normalized */)] = "BC2";
  GfxFormat3[GfxFormat3["BC2_SRGB"] = makeFormat(66 /* BC2 */, 4 /* RGBA */, 3)] = "BC2_SRGB";
  GfxFormat3[GfxFormat3["BC3"] = makeFormat(67 /* BC3 */, 4 /* RGBA */, 1 /* Normalized */)] = "BC3";
  GfxFormat3[GfxFormat3["BC3_SRGB"] = makeFormat(67 /* BC3 */, 4 /* RGBA */, 3)] = "BC3_SRGB";
  GfxFormat3[GfxFormat3["BC4_UNORM"] = makeFormat(68 /* BC4_UNORM */, 1 /* R */, 1 /* Normalized */)] = "BC4_UNORM";
  GfxFormat3[GfxFormat3["BC4_SNORM"] = makeFormat(69 /* BC4_SNORM */, 1 /* R */, 1 /* Normalized */)] = "BC4_SNORM";
  GfxFormat3[GfxFormat3["BC5_UNORM"] = makeFormat(70 /* BC5_UNORM */, 2 /* RG */, 1 /* Normalized */)] = "BC5_UNORM";
  GfxFormat3[GfxFormat3["BC5_SNORM"] = makeFormat(71 /* BC5_SNORM */, 2 /* RG */, 1 /* Normalized */)] = "BC5_SNORM";
  GfxFormat3[GfxFormat3["BC6H_UNORM"] = makeFormat(72 /* BC6H_UNORM */, 3 /* RGB */, 1 /* Normalized */)] = "BC6H_UNORM";
  GfxFormat3[GfxFormat3["BC6H_SNORM"] = makeFormat(73 /* BC6H_SNORM */, 3 /* RGB */, 1 /* Normalized */)] = "BC6H_SNORM";
  GfxFormat3[GfxFormat3["BC7"] = makeFormat(74 /* BC7 */, 4 /* RGBA */, 1 /* Normalized */)] = "BC7";
  GfxFormat3[GfxFormat3["BC7_SRGB"] = makeFormat(74 /* BC7 */, 4 /* RGBA */, 3)] = "BC7_SRGB";
  GfxFormat3[GfxFormat3["D24"] = makeFormat(129 /* D24 */, 1 /* R */, 4 /* Depth */)] = "D24";
  GfxFormat3[GfxFormat3["D24_S8"] = makeFormat(131 /* D24S8 */, 2 /* RG */, 12)] = "D24_S8";
  GfxFormat3[GfxFormat3["D32F"] = makeFormat(130 /* D32F */, 1 /* R */, 4 /* Depth */)] = "D32F";
  GfxFormat3[GfxFormat3["D32F_S8"] = makeFormat(132 /* D32FS8 */, 2 /* RG */, 12)] = "D32F_S8";
  GfxFormat3[GfxFormat3["U8_RGB_RT"] = makeFormat(1 /* U8 */, 3 /* RGB */, 17)] = "U8_RGB_RT";
  GfxFormat3[GfxFormat3["U8_RGBA_RT"] = makeFormat(1 /* U8 */, 4 /* RGBA */, 17)] = "U8_RGBA_RT";
  GfxFormat3[GfxFormat3["U8_RGBA_RT_SRGB"] = makeFormat(1 /* U8 */, 4 /* RGBA */, 19)] = "U8_RGBA_RT_SRGB";
  return GfxFormat3;
})(GfxFormat || {});

// third_party/noclip-source-engine/src/Geometry.ts
var scratchVec4 = vec4.create();
var scratchMatrix = mat42.create();
var Plane = class _Plane {
  constructor(x = 0, y = 0, z = 0, d = 0) {
    this.d = d;
    this.n = vec32.create();
    vec32.set(this.n, x, y, z);
  }
  static {
    this.scratchVec3 = nArray(2, () => vec32.create());
  }
  set(n, d) {
    vec32.copy(this.n, n);
    this.d = d;
  }
  copy(o) {
    this.set(o.n, o.d);
  }
  negate() {
    vec32.negate(this.n, this.n);
    this.d *= -1;
  }
  distance(x, y, z) {
    const nx = this.n[0], ny = this.n[1], nz = this.n[2];
    const dot = x * nx + y * ny + z * nz;
    return dot + this.d;
  }
  distanceVec3(p) {
    return vec32.dot(p, this.n) + this.d;
  }
  // Assumes input normal is not normalized.
  set4Unnormalized(nx, ny, nz, d) {
    const h = Math.hypot(nx, ny, nz);
    vec32.set(this.n, nx / h, ny / h, nz / h);
    this.d = d / h;
  }
  getVec4v(dst) {
    vec4.set(dst, this.n[0], this.n[1], this.n[2], this.d);
  }
  setVec4v(v) {
    vec32.set(this.n, v[0], v[1], v[2]);
    this.d = v[3];
  }
  setTri(p0, p1, p2) {
    const scratch = _Plane.scratchVec3;
    vec32.sub(scratch[0], p1, p0);
    vec32.sub(scratch[1], p2, p0);
    vec32.cross(this.n, scratch[0], scratch[1]);
    vec32.normalize(this.n, this.n);
    this.d = -vec32.dot(this.n, p0);
  }
  projectToPlane(dst, pt) {
    vec32.scaleAndAdd(dst, pt, this.n, -this.distanceVec3(pt));
  }
  intersectLine(dst, p0, dir) {
    const t = -this.distanceVec3(p0) / vec32.dot(this.n, dir);
    vec32.scaleAndAdd(dst, p0, dir, t);
  }
  // Compute point where line segment intersects plane
  intersectLineSegment(dst, p0, p1) {
    const dir = _Plane.scratchVec3[1];
    vec32.sub(dir, p1, p0);
    this.intersectLine(dst, p0, dir);
  }
  transform(mtx) {
    this.getVec4v(scratchVec4);
    mat42.invert(scratchMatrix, mtx);
    mat42.transpose(scratchMatrix, scratchMatrix);
    vec4.transformMat4(scratchVec4, scratchVec4, scratchMatrix);
    this.setVec4v(scratchVec4);
  }
};
var scratchVec3a2 = vec32.create();
var scratchVec3b2 = vec32.create();
var AABB = class _AABB {
  constructor(minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity) {
    this.min = vec32.create();
    this.max = vec32.create();
    vec32.set(this.min, minX, minY, minZ);
    vec32.set(this.max, maxX, maxY, maxZ);
  }
  /**
   * Sets this AABB to the result after transforming {@param src} by the matrix {@param m}.
   * Note that information loss is expected if rotated by non-90 degree increments, as an AABB
   * can grow larger when rotated and will never shrink; this loss can build up if repeatedly
   * transformed. As such, if wanting to transform an AABB by a chain of transformations, it is
   * always better to combine the transformations together and transform the AABB once, instead
   * of repeatedly transforming the AABB one at a time.
   */
  transform(src, m) {
    getMatrixTranslation(scratchVec3a2, m);
    getMatrixTranslation(scratchVec3b2, m);
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        const a = m[i * 4 + j] * src.min[i];
        const b = m[i * 4 + j] * src.max[i];
        scratchVec3a2[j] += Math.min(a, b);
        scratchVec3b2[j] += Math.max(a, b);
      }
    }
    vec32.copy(this.min, scratchVec3a2);
    vec32.copy(this.max, scratchVec3b2);
  }
  offset(src, offset) {
    vec32.add(this.min, src.min, offset);
    vec32.add(this.max, src.max, offset);
  }
  expandByExtent(src, extent) {
    vec32.sub(this.min, src.min, extent);
    vec32.add(this.max, src.max, extent);
  }
  set(minX, minY, minZ, maxX, maxY, maxZ) {
    vec32.set(this.min, minX, minY, minZ);
    vec32.set(this.max, maxX, maxY, maxZ);
  }
  reset() {
    vec3SetAll(this.min, Infinity);
    vec3SetAll(this.max, -Infinity);
  }
  copy(other) {
    vec32.copy(this.min, other.min);
    vec32.copy(this.max, other.max);
  }
  clone() {
    const aabb = new _AABB();
    aabb.copy(this);
    return aabb;
  }
  /**
   * Sets this AABB to the union of {@param a} and {@param b}.
   */
  union(a, b) {
    vec32.min(this.min, a.min, b.min);
    vec32.max(this.max, a.max, b.max);
  }
  /**
   * Sets this AABB to be the AABB formed by the set of all points given in {@param points}.
   */
  setFromPoints(points) {
    this.reset();
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      vec32.min(this.min, this.min, p);
      vec32.max(this.max, this.max, p);
    }
  }
  /**
   * Adds the point {@param v} to the AABB.
   * If the point was outside the AABB, the AABB is updated to contain the point and {@constant true} is returned.
   * Otherwise, the AABB is unchanged, and this function returns {@constant false}.
   */
  unionPoint(v) {
    let changed = false;
    if (v[0] < this.min[0]) {
      this.min[0] = v[0];
      changed = true;
    }
    if (v[1] < this.min[1]) {
      this.min[1] = v[1];
      changed = true;
    }
    if (v[2] < this.min[2]) {
      this.min[2] = v[2];
      changed = true;
    }
    if (v[0] > this.max[0]) {
      this.max[0] = v[0];
      changed = true;
    }
    if (v[1] > this.max[1]) {
      this.max[1] = v[1];
      changed = true;
    }
    if (v[2] > this.max[2]) {
      this.max[2] = v[2];
      changed = true;
    }
    return changed;
  }
  /**
   * Returns whether the two AABBs given by {@param a} and {@param b} overlap at all.
   */
  static intersect(a, b) {
    return !(a.min[0] > b.max[0] || b.min[0] > a.max[0] || a.min[1] > b.max[1] || b.min[1] > a.max[1] || a.min[2] > b.max[2] || b.min[2] > a.max[2]);
  }
  /**
   * Returns whether a point {@param v} is inside the bounds of this box.
   */
  containsPoint(v) {
    const pX = v[0], pY = v[1], pZ = v[2];
    return !(pX < this.min[0] || pX > this.max[0] || pY < this.min[1] || pY > this.max[1] || pZ < this.min[2] || pZ > this.max[2]);
  }
  containsSphere(v, rad) {
    const pX = v[0], pY = v[1], pZ = v[2];
    return !(pX < this.min[0] - rad || pX > this.max[0] + rad || pY < this.min[1] - rad || pY > this.max[1] + rad || pZ < this.min[2] - rad || pZ > this.max[2] + rad);
  }
  /**
   * Retrieves the half-extents of this AABB into {@param dst}.
   */
  getHalfExtents(dst) {
    dst[0] = Math.max((this.max[0] - this.min[0]) * 0.5, 0);
    dst[1] = Math.max((this.max[1] - this.min[1]) * 0.5, 0);
    dst[2] = Math.max((this.max[2] - this.min[2]) * 0.5, 0);
  }
  /**
   * Returns the diagonal length.
   */
  diagonalLengthSquared() {
    const dx = this.max[0] - this.min[0];
    const dy = this.max[1] - this.min[1];
    const dz = this.max[2] - this.min[2];
    return dx * dx + dy * dy + dz * dz;
  }
  /**
   * Returns the center point of this AABB into {@param dst}.
   */
  centerPoint(dst) {
    dst[0] = (this.min[0] + this.max[0]) / 2;
    dst[1] = (this.min[1] + this.max[1]) / 2;
    dst[2] = (this.min[2] + this.max[2]) / 2;
  }
  /**
   * Constructs an AABB given a center point {@param center} and a half-extents vector {@param halfExtents}.
   */
  setFromCenterAndHalfExtents(center, halfExtents) {
    vec32.sub(this.min, center, halfExtents);
    vec32.add(this.max, center, halfExtents);
  }
  /**
   * Returns a corner of the AABB, the specific one being given by {@param i}.
   * The corners will be returned in an arbitrary order.
   */
  cornerPoint(dst, i) {
    assert(i < 8, "An AABB only has eight corner points");
    dst[0] = i & 1 ? this.min[0] : this.max[0];
    dst[1] = i & 2 ? this.min[1] : this.max[1];
    dst[2] = i & 4 ? this.min[2] : this.max[2];
  }
  /**
   * Returns the length of the half-diagonal vector of the AABB, which is also
   * the smallest radius of a sphere that surrounds this box.
   */
  boundingSphereRadius() {
    const extX = this.max[0] - this.min[0];
    const extY = this.max[1] - this.min[1];
    const extZ = this.max[2] - this.min[2];
    const chord = Math.hypot(extX, extY, extZ);
    return chord / 2;
  }
  maxCornerRadius() {
    const x = Math.max(this.max[0], -this.min[0]);
    const y = Math.max(this.max[1], -this.min[1]);
    const z = Math.max(this.max[2], -this.min[2]);
    return Math.hypot(x, y, z);
  }
  /**
   * Returns whether an AABB has zero length on *all* axes. Does not necessarily imply it has 3D volume.
   */
  isEmpty() {
    return this.min[0] >= this.max[0] && this.min[1] >= this.max[1] && this.min[2] >= this.max[2];
  }
  /**
   * Returns the distance from the center of this AABB to an arbitrary point {@param v}.
   */
  distFromCenter(v) {
    this.centerPoint(scratchVec3a2);
    return vec32.distance(v, scratchVec3a2);
  }
  /**
   * Returns the squared distance from {@param v} to the point closest to {@param v} on this AABB.
   * Will be 0 if the point is inside the AABB.
   */
  sqDistFromClosestPoint(v) {
    const pX = v[0], pY = v[1], pZ = v[2];
    let sqDist = 0;
    if (pX < this.min[0])
      sqDist += (this.min[0] - pX) ** 2;
    else if (pX > this.max[0])
      sqDist += (pX - this.max[0]) ** 2;
    if (pY < this.min[1])
      sqDist += (this.min[1] - pY) ** 2;
    else if (pY > this.max[1])
      sqDist += (pY - this.max[1]) ** 2;
    if (pZ < this.min[2])
      sqDist += (this.min[2] - pZ) ** 2;
    else if (pZ > this.max[2])
      sqDist += (pZ - this.max[2]) ** 2;
    return sqDist;
  }
  /**
   * Returns the distance from {@param v} to the point closest to {@param v} on this AABB.
   * Will return 0 if the point is inside the AABB.
   */
  distFromClosestPoint(v) {
    return Math.sqrt(this.sqDistFromClosestPoint(v));
  }
};
var Frustum = class _Frustum {
  constructor(convexHull) {
    this.convexHull = convexHull ?? new noclip_rust_support_exports.ConvexHull();
  }
  updateClipFrustum(m, clipSpaceNearZ) {
    const h = this.convexHull;
    h.clear();
    h.push_plane(m[3] + m[0], m[7] + m[4], m[11] + m[8], m[15] + m[12]);
    h.push_plane(m[3] + m[1], m[7] + m[5], m[11] + m[9], m[15] + m[13]);
    h.push_plane(m[3] - m[0], m[7] - m[4], m[11] - m[8], m[15] - m[12]);
    h.push_plane(m[3] - m[1], m[7] - m[5], m[11] - m[9], m[15] - m[13]);
    if (clipSpaceNearZ === -1 /* NegativeOne */) {
      h.push_plane(m[3] + m[2], m[7] + m[6], m[11] + m[10], m[15] + m[14]);
    } else if (clipSpaceNearZ === 0 /* Zero */) {
      h.push_plane(m[2], m[6], m[10], m[14]);
    }
    h.push_plane(m[3] - m[2], m[7] - m[6], m[11] - m[10], m[15] - m[14]);
  }
  copy(o) {
    this.convexHull.free();
    this.convexHull = o.convexHull.copy();
  }
  clone() {
    return new _Frustum(this.convexHull.copy());
  }
  intersect(aabb) {
    return this.convexHull.js_intersect_aabb(aabb.min[0], aabb.min[1], aabb.min[2], aabb.max[0], aabb.max[1], aabb.max[2]);
  }
  contains(aabb) {
    return this.convexHull.js_contains_aabb(aabb.min[0], aabb.min[1], aabb.min[2], aabb.max[0], aabb.max[1], aabb.max[2]);
  }
  containsSphere(v, radius) {
    return this.convexHull.js_contains_sphere(v[0], v[1], v[2], radius);
  }
  containsPoint(v) {
    return this.convexHull.js_contains_point(v);
  }
  transform(src, m) {
    this.copy(src);
    return this.convexHull.js_transform(m);
  }
  getRust() {
    return this.convexHull;
  }
};

// third_party/noclip-source-engine/src/gfx/platform/GfxPlatformUtil.ts
function assert2(b, message = "") {
  if (!b) {
    console.error(new Error().stack);
    throw new Error(`Assert fail: ${message}`);
  }
}
function fallbackUndefined(v, fallback) {
  return v !== null && v !== void 0 ? v : fallback;
}

// third_party/noclip-source-engine/src/gfx/helpers/TopologyHelpers.ts
function convertToTrianglesRange(dstBuffer, dstOffs, topology, baseVertex, numVertices) {
  assert2(dstOffs + getTriangleIndexCountForTopologyIndexCount(topology, numVertices) <= dstBuffer.length);
  let dst = dstOffs;
  if (topology === 3 /* Quads */) {
    for (let i = 0; i < numVertices; i += 4) {
      dstBuffer[dst++] = baseVertex + i + 0;
      dstBuffer[dst++] = baseVertex + i + 1;
      dstBuffer[dst++] = baseVertex + i + 2;
      dstBuffer[dst++] = baseVertex + i + 0;
      dstBuffer[dst++] = baseVertex + i + 2;
      dstBuffer[dst++] = baseVertex + i + 3;
    }
  } else if (topology === 1 /* TriStrips */) {
    for (let i = 2; i < numVertices; i++) {
      dstBuffer[dst++] = baseVertex + i - 2;
      dstBuffer[dst++] = baseVertex + i - (~i & 1);
      dstBuffer[dst++] = baseVertex + i - (i & 1);
    }
  } else if (topology === 2 /* TriFans */) {
    for (let i = 2; i < numVertices; i++) {
      dstBuffer[dst++] = baseVertex;
      dstBuffer[dst++] = baseVertex + i - 1;
      dstBuffer[dst++] = baseVertex + i;
    }
  } else if (topology === 0 /* Triangles */) {
    for (let i = 0; i < numVertices; i++)
      dstBuffer[dst++] = baseVertex + i;
  }
  return dst - dstOffs;
}
function getTriangleCountForTopologyIndexCount(topology, indexCount) {
  switch (topology) {
    case 0 /* Triangles */:
      return indexCount / 3;
    case 1 /* TriStrips */:
    case 2 /* TriFans */:
      return indexCount - 2;
    case 3 /* Quads */:
      return 2 * (indexCount / 4);
  }
}
function getTriangleIndexCountForTopologyIndexCount(topology, indexCount) {
  return 3 * getTriangleCountForTopologyIndexCount(topology, indexCount);
}

// third_party/noclip-source-engine/src/ZipFile.ts
import CRC32 from "crc-32";
function parseZipFile(buffer) {
  const view = buffer.createDataView();
  let centralDirectoryEndOffs = buffer.byteLength - 22;
  for (; centralDirectoryEndOffs > buffer.byteLength - 64; centralDirectoryEndOffs--) {
    const magic = 1347093766;
    if (view.getUint32(centralDirectoryEndOffs, false) === magic)
      break;
  }
  assert(readString(buffer, centralDirectoryEndOffs + 0, 4) === "PK");
  const numEntries = view.getUint16(centralDirectoryEndOffs + 8, true);
  const cdOffs = view.getUint32(centralDirectoryEndOffs + 16, true);
  const entries = [];
  let cdIdx = cdOffs;
  for (let i = 0; i < numEntries; i++) {
    assert(readString(buffer, cdIdx + 0, 4) === "PK");
    const compressionMethod = view.getUint16(cdIdx + 10, true);
    const dataSize = view.getUint32(cdIdx + 20, true);
    const uncompressedSize = view.getUint32(cdIdx + 24, true);
    const filenameSize = view.getUint16(cdIdx + 28, true);
    const extraSize = view.getUint16(cdIdx + 30, true);
    const commentSize = view.getUint16(cdIdx + 32, true);
    const localHeaderOffset = view.getUint32(cdIdx + 42, true);
    const filename = readString(buffer, cdIdx + 46, filenameSize);
    cdIdx += 46 + filenameSize + extraSize + commentSize;
    assert(readString(buffer, localHeaderOffset + 0, 4) === "PK");
    const filenameSize2 = view.getUint16(localHeaderOffset + 26, true);
    assert(filenameSize === filenameSize2);
    const extraSize2 = view.getUint16(localHeaderOffset + 28, true);
    const data = buffer.subarray(localHeaderOffset + 30 + filenameSize + extraSize2, dataSize);
    entries.push({ filename, data, uncompressedSize, compressionMethod });
  }
  return entries;
}

// third_party/noclip-source-engine/src/SourceEngine/Materials/Lightmap.ts
var RGBM_SCALE = 6;
function unpackColorRGBExp32(v, exp) {
  exp = exp << 24 >> 24;
  const m = Math.pow(2, exp) / 255;
  return v * m;
}

// third_party/noclip-source-engine/src/SourceEngine/StaticDetailObject.ts
import { mat4 as mat48, vec3 as vec37, vec4 as vec43 } from "gl-matrix";

// third_party/noclip-source-engine/src/Camera.ts
import { mat4 as mat45, quat as quat2, vec3 as vec33 } from "gl-matrix";

// third_party/noclip-source-engine/src/gfx/helpers/ProjectionHelpers.ts
import { mat4 as mat43 } from "gl-matrix";
var mtxOpenGLFromD3D = mat43.fromValues(
  1,
  0,
  0,
  0,
  0,
  1,
  0,
  0,
  0,
  0,
  2,
  0,
  0,
  0,
  -1,
  1
);
function projectionMatrixOpenGLFromD3D(m) {
  mat43.mul(m, mtxOpenGLFromD3D, m);
}
var mtxD3DFromOpenGL = mat43.fromValues(
  1,
  0,
  0,
  0,
  0,
  1,
  0,
  0,
  0,
  0,
  0.5,
  0,
  0,
  0,
  0.5,
  1
);
function projectionMatrixD3DFromOpenGL(m) {
  mat43.mul(m, mtxD3DFromOpenGL, m);
}
function projectionMatrixConvertClipSpaceNearZ(m, dst, src) {
  if (dst === src)
    return;
  if (dst === -1 /* NegativeOne */)
    projectionMatrixOpenGLFromD3D(m);
  else if (dst === 0 /* Zero */)
    projectionMatrixD3DFromOpenGL(m);
}

// third_party/noclip-source-engine/src/gfx/helpers/ReversedDepthHelpers.ts
import { mat4 as mat44 } from "gl-matrix";
var IsDepthReversed = true;
var reverseDepthMatrix = mat44.fromValues(
  1,
  0,
  0,
  0,
  0,
  1,
  0,
  0,
  0,
  0,
  -1,
  0,
  0,
  0,
  0,
  1
);
function projectionMatrixReverseDepth(m, isDepthReversed = IsDepthReversed) {
  if (isDepthReversed)
    mat44.mul(m, reverseDepthMatrix, m);
}
function reverseDepthForCompareMode(compareMode, isDepthReversed = IsDepthReversed) {
  if (isDepthReversed) {
    switch (compareMode) {
      case 1 /* Less */:
        return 4 /* Greater */;
      case 3 /* LessEqual */:
        return 6 /* GreaterEqual */;
      case 6 /* GreaterEqual */:
        return 3 /* LessEqual */;
      case 4 /* Greater */:
        return 1 /* Less */;
      default:
        return compareMode;
    }
  } else {
    return compareMode;
  }
}

// third_party/noclip-source-engine/src/Camera.ts
var Camera = class _Camera {
  constructor() {
    // Converts to view space from world space.
    // Should be called viewFromWorldMatrix
    this.viewMatrix = mat45.create();
    // The world matrix is the camera's model matrix -- that is, it converts from
    // view space to the abstract world space.
    // Should be called worldFromViewMatrix
    this.worldMatrix = mat45.create();
    // Converts to (OpenGL) NDC/clip space from view space.
    // Should be called clipFromViewMatrix
    this.projectionMatrix = mat45.create();
    // Combined view/projection matrix, using our new naming convention.
    this.clipFromWorldMatrix = mat45.create();
    // Camera's linear (aka positional) velocity. Instantaneous for the frame.
    this.linearVelocity = vec33.create();
    this.frustum = new Frustum();
    this.fovY = _Camera.DefaultFovY;
    this.isOrthographic = false;
    this.forceInfiniteFarPlane = false;
  }
  static {
    this.DefaultFovY = 6.283185307179586 /* TAU */ / 6;
  }
  identity() {
    mat45.identity(this.worldMatrix);
    mat45.identity(this.viewMatrix);
  }
  worldMatrixUpdated() {
    mat45.invert(this.viewMatrix, this.worldMatrix);
    this.updateClipFromWorld();
  }
  setPerspective(fovY, aspect, n, f = Infinity) {
    this.fovY = fovY;
    this.aspect = aspect;
    this.isOrthographic = false;
    if (this.forceInfiniteFarPlane)
      f = Infinity;
    const nearY = Math.tan(fovY * 0.5) * n;
    const nearX = nearY * aspect;
    this.setFrustum(-nearX, nearX, -nearY, nearY, n, f);
  }
  setOrthographic(orthoScaleY, aspect, n, f) {
    this.aspect = aspect;
    this.isOrthographic = true;
    const nearY = orthoScaleY;
    const nearX = orthoScaleY * aspect;
    this.setFrustum(-nearX, nearX, -nearY, nearY, n, f);
  }
  setClipPlanes(n, f = Infinity) {
    if (this.isOrthographic) {
    } else {
      this.setPerspective(this.fovY, this.aspect, n, f);
    }
  }
  updateClipFromWorld() {
    mat45.mul(this.clipFromWorldMatrix, this.projectionMatrix, this.viewMatrix);
    this.frustum.updateClipFrustum(this.clipFromWorldMatrix, this.clipSpaceNearZ);
  }
  updateProjectionMatrix() {
    if (this.isOrthographic)
      projectionMatrixForCuboid(this.projectionMatrix, this.left, this.right, this.bottom, this.top, this.near, this.far);
    else
      projectionMatrixForFrustum(this.projectionMatrix, this.left, this.right, this.bottom, this.top, this.near, this.far);
    projectionMatrixReverseDepth(this.projectionMatrix);
    projectionMatrixConvertClipSpaceNearZ(this.projectionMatrix, this.clipSpaceNearZ, -1 /* NegativeOne */);
    this.updateClipFromWorld();
  }
  setFrustum(left, right, bottom, top, near, far) {
    this.left = left;
    this.right = right;
    this.bottom = bottom;
    this.top = top;
    this.near = near;
    this.far = far;
    this.updateProjectionMatrix();
  }
  newFrame() {
  }
};
var scratchVec3a3 = vec33.create();
var scratchVec3b3 = vec33.create();
var scratchVec3c2 = vec33.create();
var scratchVec3d2 = vec33.create();
var scratchVec3e2 = vec33.create();
var scratchVec3f = vec33.create();
var scratchMat4 = mat45.create();
var scratchQuat = quat2.create();
var FPS = 1e3 / 60;

// third_party/noclip-source-engine/src/gfx/helpers/GfxMegaStateDescriptorHelpers.ts
function copyChannelBlendState(dst, src) {
  dst.blendDstFactor = src.blendDstFactor;
  dst.blendSrcFactor = src.blendSrcFactor;
  dst.blendMode = src.blendMode;
}
function copyAttachmentState(dst, src) {
  if (dst === void 0) {
    dst = {
      rgbBlendState: {},
      alphaBlendState: {},
      channelWriteMask: 0
    };
  }
  copyChannelBlendState(dst.rgbBlendState, src.rgbBlendState);
  copyChannelBlendState(dst.alphaBlendState, src.alphaBlendState);
  dst.channelWriteMask = src.channelWriteMask;
  return dst;
}
function copyAttachmentsState(dst, src) {
  if (dst.length !== src.length)
    dst.length = src.length;
  for (let i = 0; i < src.length; i++)
    dst[i] = copyAttachmentState(dst[i], src[i]);
}
function setMegaStateFlags(dst, src) {
  if (src.attachmentsState !== void 0)
    copyAttachmentsState(dst.attachmentsState, src.attachmentsState);
  dst.depthCompare = fallbackUndefined(src.depthCompare, dst.depthCompare);
  dst.depthWrite = fallbackUndefined(src.depthWrite, dst.depthWrite);
  dst.stencilCompare = fallbackUndefined(src.stencilCompare, dst.stencilCompare);
  dst.stencilWrite = fallbackUndefined(src.stencilWrite, dst.stencilWrite);
  dst.stencilPassOp = fallbackUndefined(src.stencilPassOp, dst.stencilPassOp);
  dst.cullMode = fallbackUndefined(src.cullMode, dst.cullMode);
  dst.frontFace = fallbackUndefined(src.frontFace, dst.frontFace);
  dst.polygonOffset = fallbackUndefined(src.polygonOffset, dst.polygonOffset);
  dst.wireframe = fallbackUndefined(src.wireframe, dst.wireframe);
}
function copyMegaState(src) {
  const dst = { ...src, attachmentsState: [] };
  copyAttachmentsState(dst.attachmentsState, src.attachmentsState);
  return dst;
}
function makeMegaState(other = null, src = defaultMegaState) {
  const dst = copyMegaState(src);
  if (other !== null)
    setMegaStateFlags(dst, other);
  return dst;
}
var defaultBlendState = {
  blendMode: 0 /* Add */,
  blendSrcFactor: 1 /* One */,
  blendDstFactor: 0 /* Zero */
};
var defaultMegaState = {
  attachmentsState: [{
    channelWriteMask: 7 /* RGB */,
    rgbBlendState: defaultBlendState,
    alphaBlendState: defaultBlendState
  }],
  depthCompare: reverseDepthForCompareMode(3 /* LessEqual */),
  depthWrite: true,
  stencilCompare: 7 /* Always */,
  stencilWrite: false,
  stencilPassOp: 0 /* Keep */,
  cullMode: 0 /* None */,
  frontFace: 0 /* CCW */,
  polygonOffset: false,
  wireframe: false
};
var fullscreenMegaState = makeMegaState({ depthCompare: 7 /* Always */, depthWrite: false }, defaultMegaState);

// third_party/noclip-source-engine/src/SourceEngine/Materials/MaterialBase.ts
import { mat4 as mat47, vec2, vec3 as vec35 } from "gl-matrix";

// noclip-stub:../../DebugFloaters.js
var dfRange2 = () => () => {
};
var dfShow2 = () => () => {
};

// third_party/noclip-source-engine/src/TextureHolder.ts
var TextureMapping = class {
  constructor() {
    this.gfxTexture = null;
    this.gfxSampler = null;
    this.lateBinding = void 0;
  }
  reset() {
    this.gfxTexture = null;
    this.gfxSampler = null;
    this.lateBinding = void 0;
  }
  copy(other) {
    this.gfxTexture = other.gfxTexture;
    this.gfxSampler = other.gfxSampler;
    this.lateBinding = other.lateBinding;
  }
};

// third_party/noclip-source-engine/src/gfx/helpers/GfxShaderLibrary.ts
var GfxShaderLibrary;
((GfxShaderLibrary2) => {
  GfxShaderLibrary2.MatrixLibrary = `
struct Mat2x4 { vec4 mx; vec4 my; };
struct Mat3x4 { vec4 mx; vec4 my; vec4 mz; };
struct Mat4x4 { vec4 mx; vec4 my; vec4 mz; vec4 mw; };

mat4x2 UnpackMatrix(Mat2x4 m) { return mat4x2(transpose(mat4(m.mx, m.my, vec4(0, 0, 0, 0), vec4(0, 0, 0, 1)))); }
mat4x3 UnpackMatrix(Mat3x4 m) { return mat4x3(transpose(mat4(m.mx, m.my, m.mz, vec4(0, 0, 0, 1)))); }
mat4 UnpackMatrix(Mat4x4 m) { return transpose(mat4(m.mx, m.my, m.mz, m.mw)); }
`;
  GfxShaderLibrary2.saturate = `
float saturate(float v) { return clamp(v, 0.0, 1.0); }
vec2 saturate(vec2 v) { return clamp(v, vec2(0.0), vec2(1.0)); }
vec3 saturate(vec3 v) { return clamp(v, vec3(0.0), vec3(1.0)); }
vec4 saturate(vec4 v) { return clamp(v, vec4(0.0), vec4(1.0)); }
`;
  GfxShaderLibrary2.invlerp = `
float invlerp(float a, float b, float v) { return (v - a) / (b - a); }
`;
  GfxShaderLibrary2.MulNormalMatrix = `
vec3 MulNormalMatrix(mat4x3 t_Matrix, vec3 t_Value) {
    // Pull out the squared scaling.
    vec3 t_SqScale = vec3(dot(t_Matrix[0], t_Matrix[0]), dot(t_Matrix[1], t_Matrix[1]), dot(t_Matrix[2], t_Matrix[2]));
    return normalize(t_Matrix * vec4(t_Value / t_SqScale, 0.0));
}
`;
  GfxShaderLibrary2.CalcScaleBias = `
vec2 CalcScaleBias(in vec2 t_Pos, in vec4 t_SB) {
    return t_Pos.xy * t_SB.xy + t_SB.zw;
}
`;
  function makeFullscreenVS(z = `1.0`, w = `1.0`) {
    return `
out vec2 v_TexCoord;

void main() {
    v_TexCoord.x = (gl_VertexID == 1) ? 2.0 : 0.0;
    v_TexCoord.y = (gl_VertexID == 2) ? 2.0 : 0.0;
    gl_Position.xy = v_TexCoord * vec2(2) - vec2(1);
    gl_Position.zw = vec2(${z}, ${w});

#if GFX_CLIPSPACE_NEAR_ZERO()
    gl_Position.z = (gl_Position.z + gl_Position.w) * 0.5;
#endif

#if GFX_VIEWPORT_ORIGIN_TL()
    v_TexCoord.y = 1.0 - v_TexCoord.y;
#endif
}
`;
  }
  GfxShaderLibrary2.makeFullscreenVS = makeFullscreenVS;
  GfxShaderLibrary2.fullscreenVS = makeFullscreenVS();
  GfxShaderLibrary2.fullscreenBlitOneTexPS = `
uniform sampler2D u_Texture;
in vec2 v_TexCoord;

void main() {
    gl_FragColor = texture(SAMPLER_2D(u_Texture), v_TexCoord);
}
`;
  GfxShaderLibrary2.MonochromeNTSC = `
float MonochromeNTSC(vec3 t_Color) {
    // NTSC primaries. Note that this is designed for gamma-space values.
    return dot(t_Color.rgb, vec3(0.299, 0.587, 0.114));
}
`;
  GfxShaderLibrary2.MonochromeNTSCLinear = `
float MonochromeNTSCLinear(vec3 t_Color) {
    // NTSC primaries. Note that this is designed for linear-space values.
    return dot(t_Color.rgb, vec3(0.2125, 0.7154, 0.0721));
}
`;
})(GfxShaderLibrary || (GfxShaderLibrary = {}));
function glslGenerateFloat(v) {
  let s = v.toString();
  if (!s.includes("."))
    s += ".0";
  if (s.includes("e"))
    s = v.toFixed(5);
  return s;
}

// third_party/noclip-source-engine/src/gfx/shaderc/GfxShaderCompiler.ts
function defineStr(k, v) {
  return `#define ${k} ${v}`;
}
function parseBinding(layout) {
  if (layout === void 0)
    return null;
  const g = /binding\s*=\s*(\d+)/.exec(layout);
  if (g !== null) {
    const bindingNum = parseInt(g[1], 10);
    if (!Number.isNaN(bindingNum))
      return bindingNum;
  }
  return null;
}
function getSeparateSamplerTypes(combinedSamplerType) {
  let samplerType = ``, textureType = combinedSamplerType;
  if (combinedSamplerType.endsWith(`Shadow`)) {
    textureType = textureType.slice(0, -6);
    samplerType = `Shadow`;
  }
  return [textureType, samplerType];
}
function preprocessShader_GLSL(vendorInfo, type, source, defines = null, maxSamplerBinding = -1) {
  const lines = source.split("\n").map((n) => {
    return n.replace(/\s*[/][/].*$/, "");
  }).filter((n) => {
    const isEmpty = !n || /^\s+$/.test(n);
    return !isEmpty;
  });
  let definesString = "";
  if (defines !== null)
    definesString = [...defines.entries()].map(([k, v]) => defineStr(k, v)).join("\n");
  let precision = lines.filter((line) => line.startsWith("precision")).join("\n") || "precision highp float;";
  let rest = lines.filter((line) => !line.startsWith("precision")).join("\n");
  let extraDefines = `
#define GFX_CLIPSPACE_NEAR_Z()     (${glslGenerateFloat(vendorInfo.clipSpaceNearZ)})
#define GFX_CLIPSPACE_NEAR_ZERO()  (${vendorInfo.clipSpaceNearZ === 0 /* Zero */ ? "1" : "0"})
#define GFX_VIEWPORT_ORIGIN_TL()   (${vendorInfo.viewportOrigin === 1 /* UpperLeft */ ? "1" : "0"})
#define GFX_PLATFORM_WEBGPU()      (${vendorInfo.platform === 1 /* WebGPU */ ? "1" : "0"})
`;
  if (vendorInfo.explicitBindingLocations) {
    let set = 0, implicitBinding = 0, location = 0;
    assert2(vendorInfo.separateSamplerTextures);
    rest = rest.replace(/^(layout\((.*)\))?\s*uniform sampler(\w+) (.*);/gm, (substr, cap, layout, combinedSamplerType, samplerName) => {
      let binding = parseBinding(layout);
      if (binding === null)
        binding = implicitBinding++;
      maxSamplerBinding = Math.max(maxSamplerBinding, binding);
      const [textureType, samplerType] = getSeparateSamplerTypes(combinedSamplerType);
      return `
layout(set = ${set}, binding = ${binding * 2 + 0}) uniform texture${textureType} T_${samplerName};
layout(set = ${set}, binding = ${binding * 2 + 1}) uniform sampler${samplerType} S_${samplerName};`.trim();
    });
    let bufferBinding = maxSamplerBinding * 2 + 2;
    rest = rest.replace(/^(layout\((.*)\))?\s*uniform(.+{)$/gm, (substr, cap, layout, rest2) => {
      const layout2 = layout ? `${layout}, ` : ``;
      return `layout(${layout2}set = ${set}, binding = ${bufferBinding++}) uniform ${rest2}`;
    });
    rest = rest.replace(type === "frag" ? /^\b(flat\W+)?(varying|in)\b/gm : /^\b(flat\W+)?(varying|out)\b/gm, (tok) => {
      return `layout(location = ${location++}) ${tok}`;
    });
    extraDefines += `${defineStr(`gl_VertexID`, `gl_VertexIndex`)}
`;
    extraDefines += `${defineStr(`gl_InstanceID`, `gl_InstanceIndex`)}
`;
    precision = precision.replace(/^precision (.*) sampler(.*);$/gm, "");
  } else {
    let implicitBinding = 0;
    rest = rest.replace(/^(layout\((.*)\))?\s*uniform sampler(\w+) (.*);/gm, (substr, cap, layout, combinedSamplerType, samplerName) => {
      let binding = parseBinding(layout);
      if (binding === null)
        binding = implicitBinding++;
      return `uniform sampler${combinedSamplerType} ${samplerName}; // BINDING=${binding}`;
    });
  }
  rest = rest.replace(/\bPU_SAMPLER_(\w+)\((.*?)\)/g, (substr, combinedSamplerType, samplerName) => {
    return `SAMPLER_${combinedSamplerType}(P_${samplerName})`;
  });
  rest = rest.replace(/\bPF_SAMPLER_(\w+)\((.*?)\)/g, (substr, combinedSamplerType, samplerName) => {
    return `PP_SAMPLER_${combinedSamplerType}(P_${samplerName})`;
  });
  rest = rest.replace(/\bPU_TEXTURE\((.*?)\)/g, (substr, samplerName) => {
    return `TEXTURE(P_${samplerName})`;
  });
  if (vendorInfo.separateSamplerTextures) {
    rest = rest.replace(/\bPD_SAMPLER_(\w+)\((.*?)\)/g, (substr, combinedSamplerType, samplerName) => {
      const [textureType, samplerType] = getSeparateSamplerTypes(combinedSamplerType);
      return `texture${textureType} T_P_${samplerName}, sampler${samplerType} S_P_${samplerName}`;
    });
    rest = rest.replace(/\bPP_SAMPLER_(\w+)\((.*?)\)/g, (substr, combinedSamplerType, samplerName) => {
      return `T_${samplerName}, S_${samplerName}`;
    });
    rest = rest.replace(/\bSAMPLER_(\w+)\((.*?)\)/g, (substr, combinedSamplerType, samplerName) => {
      return `sampler${combinedSamplerType}(T_${samplerName}, S_${samplerName})`;
    });
    rest = rest.replace(/\bTEXTURE\((.*?)\)/g, (substr, samplerName) => {
      return `T_${samplerName}`;
    });
  } else {
    rest = rest.replace(/\bPD_SAMPLER_(\w+)\((.*?)\)/g, (substr, combinedSamplerType, samplerName) => {
      return `sampler${combinedSamplerType} P_${samplerName}`;
    });
    rest = rest.replace(/\bPP_SAMPLER_(\w+)\((.*?)\)/g, (substr, combinedSamplerType, samplerName) => {
      return samplerName;
    });
    rest = rest.replace(/\bSAMPLER_(\w+)\((.*?)\)/g, (substr, combinedSamplerType, samplerName) => {
      return samplerName;
    });
    rest = rest.replace(/\bTEXTURE\((.*?)\)/g, (substr, samplerName) => {
      return samplerName;
    });
  }
  const hasFragColor = rest.includes("gl_FragColor");
  return `
${vendorInfo.glslVersion}
${precision}
#define ${type.toUpperCase()}
#define attribute in
#define varying ${type === "vert" ? "out" : "in"}
#define main${type === "vert" ? "VS" : "PS"} main
${extraDefines}
${hasFragColor ? `
#define gl_FragColor o_color
${type === "frag" ? `layout(location = 0) out vec4 o_color;` : ""}
` : ``}
${definesString}
${rest}
`.trim();
}

// third_party/noclip-source-engine/src/HashMap.ts
function hashCodeNumberUpdate(hash, v) {
  hash += v;
  hash += hash << 10;
  hash += hash >>> 6;
  return hash >>> 0;
}
var HashBucket = class {
  constructor() {
    this.keys = [];
    this.values = [];
  }
};
var HashMap = class {
  constructor(keyEqualFunc, keyHashFunc) {
    this.keyEqualFunc = keyEqualFunc;
    this.keyHashFunc = keyHashFunc;
    this.buckets = /* @__PURE__ */ new Map();
  }
  findBucketIndex(bucket, k) {
    for (let i = 0; i < bucket.keys.length; i++)
      if (this.keyEqualFunc(k, bucket.keys[i]))
        return i;
    return -1;
  }
  get(k) {
    const bw = this.keyHashFunc(k);
    const bucket = this.buckets.get(bw);
    if (bucket === void 0) return null;
    const bi = this.findBucketIndex(bucket, k);
    if (bi < 0) return null;
    return bucket.values[bi];
  }
  add(k, v) {
    const bw = this.keyHashFunc(k);
    if (this.buckets.get(bw) === void 0) this.buckets.set(bw, new HashBucket());
    const bucket = this.buckets.get(bw);
    bucket.keys.push(k);
    bucket.values.push(v);
  }
  delete(k) {
    const bw = this.keyHashFunc(k);
    const bucket = this.buckets.get(bw);
    if (bucket === void 0) return;
    const bi = this.findBucketIndex(bucket, k);
    if (bi === -1) return;
    bucket.keys.splice(bi, 1);
    bucket.values.splice(bi, 1);
    if (bucket.keys.length === 0)
      this.buckets.delete(bw);
  }
  clear() {
    this.buckets.clear();
  }
  size() {
    let acc = 0;
    for (const bucket of this.buckets.values())
      acc += bucket.values.length;
    return acc;
  }
  *values() {
    for (const bucket of this.buckets.values())
      for (let j = bucket.values.length - 1; j >= 0; j--)
        yield bucket.values[j];
  }
  *items() {
    for (const bucket of this.buckets.values())
      for (let j = bucket.keys.length - 1; j >= 0; j--)
        yield [bucket.keys[j], bucket.values[j]];
  }
};

// third_party/noclip-source-engine/src/SourceEngine/UberShader.ts
var UberShaderTemplate = class {
  createGfxProgram(cache, variantSettings) {
    const descriptor = this.createGfxProgramDescriptor(cache, variantSettings);
    return cache.createProgramSimple(descriptor);
  }
  patchGfxProgram(cache, program, variantSettings, shaderText) {
    const descriptor = this.createGfxProgramDescriptor(cache, variantSettings, shaderText);
    cache.device.programPatched(program, descriptor);
  }
  getGfxProgram(cache, variantSettings) {
    let program = this.cache.get(variantSettings);
    if (program === null) {
      program = this.createGfxProgram(cache, variantSettings);
      this.cache.add(variantSettings, program);
    }
    return program;
  }
  destroy(device) {
    for (const v of this.cache.values())
      device.destroyProgram(v);
  }
};
function stringHash(v) {
  let hash = 0;
  for (let i = 0; i < v.length; i++)
    hash = hashCodeNumberUpdate(hash, v.charCodeAt(i));
  return hash;
}
function definesEqual(a, b) {
  if (a.size !== b.size)
    return false;
  for (const [k, v] of a.entries())
    if (b.get(k) !== v)
      return false;
  return true;
}
function definesHash(m) {
  let hash = 0;
  for (const [k, v] of m.entries()) {
    hash = hashCodeNumberUpdate(hash, stringHash(k));
    hash = hashCodeNumberUpdate(hash, stringHash(v));
  }
  return hash;
}
var UberShaderTemplateBasic = class extends UberShaderTemplate {
  constructor() {
    super();
    this.program = "";
    this.cache = new HashMap(definesEqual, definesHash);
  }
  generateProgramString(variantSettings) {
    return this.program;
  }
  getMaxSamplerBinding() {
    return -1;
  }
  createGfxProgramDescriptor(cache, variantSettings, shaderTextOverride) {
    const maxSamplerBinding = this.getMaxSamplerBinding();
    const vendorInfo = cache.device.queryVendorInfo();
    const programString = shaderTextOverride ?? this.generateProgramString(variantSettings);
    const preprocessedVert = preprocessShader_GLSL(vendorInfo, "vert", programString, variantSettings, maxSamplerBinding);
    const preprocessedFrag = preprocessShader_GLSL(vendorInfo, "frag", programString, variantSettings, maxSamplerBinding);
    return { preprocessedVert, preprocessedFrag };
  }
  getDebugName(variantSettings) {
    const entriesStr = [...variantSettings.entries()].map(([k, v]) => `${k}=${v}`).join(" ");
    return `${this.constructor.name} ${entriesStr}`;
  }
  createGfxProgram(cache, variantSettings) {
    const gfxProgram = cache.device.createProgram(this.createGfxProgramDescriptor(cache, variantSettings));
    const debugName = this.getDebugName(variantSettings);
    cache.device.setResourceName(gfxProgram, debugName);
    return gfxProgram;
  }
};

// third_party/noclip-source-engine/src/SourceEngine/Materials/MaterialParameters.ts
import { mat4 as mat46, vec3 as vec34 } from "gl-matrix";

// third_party/noclip-source-engine/src/SourceEngine/VMT.ts
var ValveKeyValueParser = class {
  constructor(S) {
    this.S = S;
    this.pos = 0;
  }
  hastok() {
    return this.pos < this.S.length;
  }
  skipwhite() {
    while (this.hastok()) {
      const tok = this.S.charAt(this.pos);
      if (/\s|[`\0]/.test(tok))
        this.pos++;
      else
        return;
    }
  }
  skipcomment2() {
    let tok = this.chew();
    if (tok === "/") {
      const ch = this.chew(true);
      if (ch === "/") {
        while (this.chew(true) !== "\n")
          ;
        return true;
      } else if (ch === "*") {
        this.pos = this.S.indexOf("*/", this.pos) + 2;
        return true;
      } else {
        throw new Error("whoops");
      }
    } else if (tok === "#") {
      while (this.chew(true) !== "\n")
        ;
      return false;
    } else {
      this.spit();
      return false;
    }
  }
  skipcomment() {
    while (this.skipcomment2()) ;
  }
  chew(white = false) {
    if (!white)
      this.skipwhite();
    return this.S.charAt(this.pos++);
  }
  spit() {
    this.pos--;
  }
  obj() {
    const val = [];
    while (this.hastok()) {
      this.skipcomment();
      const tok = this.chew();
      if (tok === "}" || tok === "") {
        return val;
      } else {
        this.spit();
      }
      val.push(this.pair());
    }
    return val;
  }
  quote(delim) {
    let val = "";
    while (this.hastok()) {
      const tok = this.chew(true);
      if (tok === delim)
        return val;
      else
        val += tok;
    }
    debugger;
    throw new Error("whoops");
  }
  run(t, start) {
    let val = start;
    while (this.hastok()) {
      const tok = this.chew(true);
      if (t.test(tok)) {
        val += tok;
      } else {
        this.spit();
        break;
      }
    }
    return val;
  }
  num(start) {
    const num = this.run(/[0-9.]/, start);
    this.run(/[a-zA-Z]/, "");
    return num;
  }
  unquote(start) {
    return this.run(/[0-9a-zA-Z$%<>=/\\_,]/, start);
  }
  unit() {
    this.skipcomment();
    const tok = this.chew();
    if (tok === "{")
      return this.obj();
    else if (tok === '"')
      return this.quote(tok);
    else if (/[a-zA-Z$%<>=/\\_,]/.test(tok))
      return this.unquote(tok);
    else if (/[-0-9.]/.test(tok))
      return this.num(tok);
    console.log(tok);
    debugger;
    throw new Error("whoops");
  }
  pair() {
    const kk = this.unit();
    if (typeof kk !== "string") debugger;
    const k = kk.toLowerCase();
    const v = this.unit();
    return [k, v];
  }
};
function convertPairsToObj(o, pairs, recurse = false, supportsMultiple = true) {
  for (let i = 0; i < pairs.length; i++) {
    const [k, v] = pairs[i];
    const vv = recurse && typeof v === "object" ? pairs2obj(v) : v;
    if (k in o) {
      if (supportsMultiple) {
        if (!Array.isArray(o[k]))
          o[k] = [o[k]];
        o[k].push(vv);
      } else {
        continue;
      }
    } else {
      o[k] = vv;
    }
  }
  return o;
}
function pairs2obj(pairs, recurse = false) {
  const o = {};
  convertPairsToObj(o, pairs, recurse);
  return o;
}
function vmtParseVector(S) {
  const scale = S.startsWith("{") ? 1 / 255 : 1;
  S = S.replace(/[\[\]{}]/g, "").trim();
  return S.split(/\s+/).map((item) => Number(item) * scale);
}
function vmtParseNumber(S, fallback) {
  if (S !== void 0) {
    const v = vmtParseVector(S);
    if (v[0] !== void 0 && !Number.isNaN(v[0]))
      return v[0];
  }
  return fallback;
}

// third_party/noclip-source-engine/src/SourceEngine/Materials/MaterialParameters.ts
var ParameterString = class {
  constructor(value = "") {
    this.value = value;
  }
  parse(S) {
    this.value = S;
  }
  index(i) {
    throw new Error("whoops");
  }
  set(param) {
    throw new Error("whoops");
  }
};
var ParameterNumber = class _ParameterNumber {
  constructor(value, dynamic = true) {
    this.value = value;
    this.dynamic = dynamic;
  }
  parse(S) {
    const v = vmtParseVector(S);
    this.value = v[0];
  }
  index(i) {
    throw new Error("whoops");
  }
  set(param) {
    assert(param instanceof _ParameterNumber);
    assert(this.dynamic);
    this.value = param.value;
  }
};
function findall(haystack, needle) {
  const results = [];
  while (true) {
    const result = needle.exec(haystack);
    if (!result)
      break;
    results.push(result);
  }
  return results;
}
var scratchMat4a = mat46.create();
var ParameterMatrix = class {
  constructor() {
    this.matrix = mat46.create();
    this.defined = false;
  }
  setMatrix(cx, cy, sx, sy, r, tx, ty) {
    mat46.identity(this.matrix);
    this.matrix[12] = -cx;
    this.matrix[13] = -cy;
    this.matrix[0] = sx;
    this.matrix[5] = sy;
    mat46.fromZRotation(scratchMat4a, 0.017453292519943295 /* DEG_TO_RAD */ * r);
    mat46.mul(this.matrix, scratchMat4a, this.matrix);
    mat46.identity(scratchMat4a);
    scratchMat4a[12] = cx + tx;
    scratchMat4a[13] = cy + ty;
    mat46.mul(this.matrix, scratchMat4a, this.matrix);
    this.defined = true;
  }
  parse(S) {
    const sections = findall(S, /([a-z]+) ([^a-z]+)/g);
    let cx = 0, cy = 0, sx = 1, sy = 1, r = 0, tx = 0, ty = 0;
    sections.forEach(([str, mode, items]) => {
      let values = items.split(" ").map((v) => parseFloat(v));
      if (values[1] === void 0)
        values[1] = values[0];
      if (mode === "center") {
        cx = values[0];
        cy = values[1];
      } else if (mode === "scale") {
        sx = values[0];
        sy = values[1];
      } else if (mode === "rotate") {
        r = values[0];
      } else if (mode === "translate") {
        tx = values[0];
        ty = values[1];
      }
    });
    this.setMatrix(cx, cy, sx, sy, r, tx, ty);
  }
  index(i) {
    throw new Error("whoops");
  }
  set(param) {
    throw new Error("whoops");
  }
};
var ParameterVector = class _ParameterVector {
  constructor(length, values = null) {
    this.internal = nArray(length, (i) => new ParameterNumber(values !== null ? values[i] : 0));
  }
  setArray(v) {
    assert(this.internal.length === v.length);
    for (let i = 0; i < this.internal.length; i++)
      this.internal[i].value = v[i];
  }
  parse(S) {
    const numbers = vmtParseVector(S);
    if (this.internal.length === 0)
      this.internal.length = numbers.length;
    for (let i = 0; i < this.internal.length; i++)
      this.internal[i] = new ParameterNumber(i > numbers.length - 1 ? numbers[0] : numbers[i]);
  }
  index(i) {
    return nullify(this.internal[i]);
  }
  set(param) {
    if (param instanceof _ParameterVector) {
      this.internal[0].value = param.internal[0].value;
      this.internal[1].value = param.internal[1].value;
      this.internal[2].value = param.internal[2].value;
    } else if (param instanceof ParameterNumber) {
      this.internal[0].value = param.value;
      this.internal[1].value = param.value;
      this.internal[2].value = param.value;
    } else {
      throw new Error("whoops");
    }
  }
  fillColor(c, a) {
    colorFromRGBA(c, this.internal[0].value, this.internal[1].value, this.internal[2].value, a);
  }
  setFromColor(c) {
    this.internal[0].value = c.r;
    this.internal[1].value = c.g;
    this.internal[2].value = c.b;
  }
  mulColor(c) {
    assert(this.internal.length === 3);
    c.r *= this.internal[0].value;
    c.g *= this.internal[1].value;
    c.b *= this.internal[2].value;
  }
  get(i) {
    return this.internal[i].value;
  }
};
function createParameterAuto(value) {
  if (typeof value === "string") {
    const S = value;
    const n = Number(S);
    if (!Number.isNaN(n))
      return new ParameterNumber(n);
    if (S.startsWith("[") || S.startsWith("{")) {
      const v2 = new ParameterVector(0);
      v2.parse(S);
      return v2;
    }
    if (S.startsWith("center")) {
      const v2 = new ParameterMatrix();
      v2.parse(S);
      return v2;
    }
    const v = new ParameterString();
    v.parse(S);
    return v;
  }
  return null;
}
var ParameterReference = class {
  constructor(str, defaultValue = null, required = true) {
    this.name = null;
    this.index = -1;
    this.value = null;
    if (str === void 0) {
      if (required || defaultValue !== null)
        this.value = new ParameterNumber(assertExists(defaultValue));
    } else if (str.startsWith("$")) {
      const [, name, index] = assertExists(/([a-zA-Z0-9$_]+)(?:\[(\d+)\])?/.exec(str));
      this.name = name.toLowerCase();
      if (index !== void 0)
        this.index = Number(index);
    } else {
      this.value = createParameterAuto(str);
    }
  }
};
function paramLookupOptional(map, ref) {
  if (ref.name !== null) {
    const pm = map[ref.name];
    if (pm === void 0)
      return null;
    else if (ref.index !== -1)
      return pm.index(ref.index);
    else
      return pm;
  } else {
    return ref.value;
  }
}
function paramLookup(map, ref) {
  return assertExists(paramLookupOptional(map, ref));
}
function paramGetNum(map, ref) {
  return paramLookup(map, ref).value;
}
function paramSetBinOp(map, dstRef, src1Ref, src2Ref, func) {
  const dst = paramLookup(map, dstRef);
  const src1 = paramLookup(map, src1Ref);
  const src2 = paramLookup(map, src2Ref);
  if (src1 instanceof ParameterVector) {
    assert(dst instanceof ParameterVector);
    for (let i = 0; i < dst.internal.length; i++)
      dst.internal[i].value = func(src1.get(i), src2 instanceof ParameterVector ? src2.get(i) : src2.value);
  } else if (src2 instanceof ParameterVector) {
    assert(dst instanceof ParameterVector);
    for (let i = 0; i < dst.internal.length; i++)
      dst.internal[i].value = func(src1 instanceof ParameterVector ? src1.get(i) : src1.value, src2.get(i));
  } else {
    paramSetNum(map, dstRef, func(src1.value, src2.value));
  }
}
function paramSetNum(map, ref, v) {
  const param = paramLookupOptional(map, ref);
  if (param === null) {
    return;
  }
  if (param instanceof ParameterVector) {
    for (let i = 0; i < param.internal.length; i++)
      param.internal[i].value = v;
  } else {
    param.value = v;
  }
}
var MaterialProxy_Equals = class {
  static {
    this.type = "equals";
  }
  constructor(params) {
    this.srcvar1 = new ParameterReference(params.srcvar1);
    this.resultvar = new ParameterReference(params.resultvar);
  }
  update(map, renderContext) {
    const srcvar1 = paramLookup(map, this.srcvar1);
    const resultvar = paramLookup(map, this.resultvar);
    resultvar.set(srcvar1);
  }
};
var MaterialProxy_Add = class {
  static {
    this.type = "add";
  }
  constructor(params) {
    this.srcvar1 = new ParameterReference(params.srcvar1);
    this.srcvar2 = new ParameterReference(params.srcvar2);
    this.resultvar = new ParameterReference(params.resultvar);
  }
  update(map, renderContext) {
    paramSetBinOp(map, this.resultvar, this.srcvar1, this.srcvar2, (a, b) => a + b);
  }
};
var MaterialProxy_Subtract = class {
  static {
    this.type = "subtract";
  }
  constructor(params) {
    this.srcvar1 = new ParameterReference(params.srcvar1);
    this.srcvar2 = new ParameterReference(params.srcvar2);
    this.resultvar = new ParameterReference(params.resultvar);
  }
  update(map, renderContext) {
    paramSetBinOp(map, this.resultvar, this.srcvar1, this.srcvar2, (a, b) => a - b);
  }
};
var MaterialProxy_Multiply = class {
  static {
    this.type = "multiply";
  }
  constructor(params) {
    this.srcvar1 = new ParameterReference(params.srcvar1);
    this.srcvar2 = new ParameterReference(params.srcvar2);
    this.resultvar = new ParameterReference(params.resultvar);
  }
  update(map, renderContext) {
    paramSetBinOp(map, this.resultvar, this.srcvar1, this.srcvar2, (a, b) => a * b);
  }
};
var MaterialProxy_Clamp = class {
  static {
    this.type = "clamp";
  }
  constructor(params) {
    this.srcvar1 = new ParameterReference(params.srcvar1);
    this.min = new ParameterReference(params.min, 0);
    this.max = new ParameterReference(params.max, 1);
    this.resultvar = new ParameterReference(params.resultvar);
  }
  update(map, renderContext) {
    paramSetNum(map, this.resultvar, clamp(paramGetNum(map, this.srcvar1), paramGetNum(map, this.min), paramGetNum(map, this.max)));
  }
};
var MaterialProxy_Abs = class {
  static {
    this.type = "abs";
  }
  constructor(params) {
    this.srcvar1 = new ParameterReference(params.srcvar1);
    this.resultvar = new ParameterReference(params.resultvar);
  }
  update(map, renderContext, entityParams) {
    paramSetNum(map, this.resultvar, Math.abs(paramGetNum(map, this.srcvar1)));
  }
};
var MaterialProxy_LessOrEqual = class {
  static {
    this.type = "lessorequal";
  }
  constructor(params) {
    this.srcvar1 = new ParameterReference(params.srcvar1);
    this.srcvar2 = new ParameterReference(params.srcvar2);
    this.lessequalvar = new ParameterReference(params.lessequalvar);
    this.greatervar = new ParameterReference(params.greatervar);
    this.resultvar = new ParameterReference(params.resultvar);
  }
  update(map, renderContext) {
    const src1 = paramGetNum(map, this.srcvar1);
    const src2 = paramGetNum(map, this.srcvar2);
    const p = src1 <= src2 ? this.lessequalvar : this.greatervar;
    paramLookup(map, this.resultvar).set(paramLookup(map, p));
  }
};
var MaterialProxy_LinearRamp = class {
  static {
    this.type = "linearramp";
  }
  constructor(params) {
    this.rate = new ParameterReference(params.rate);
    this.initialvalue = new ParameterReference(params.initialvalue, 0);
    this.resultvar = new ParameterReference(params.resultvar, 1);
  }
  update(map, renderContext) {
    const rate = paramGetNum(map, this.rate);
    const initialvalue = paramGetNum(map, this.initialvalue);
    const v = initialvalue + rate * renderContext.globalTime;
    paramSetNum(map, this.resultvar, v);
  }
};
var MaterialProxy_Sine = class {
  static {
    this.type = "sine";
  }
  constructor(params) {
    this.sineperiod = new ParameterReference(params.sineperiod, 1);
    this.sinemin = new ParameterReference(params.sinemin, 0);
    this.sinemax = new ParameterReference(params.sinemax, 1);
    this.timeoffset = new ParameterReference(params.sinemax, 0);
    this.resultvar = new ParameterReference(params.resultvar);
  }
  update(map, renderContext) {
    const freq = 1 / paramGetNum(map, this.sineperiod);
    const t = renderContext.globalTime - paramGetNum(map, this.timeoffset);
    const min = paramGetNum(map, this.sinemin);
    const max = paramGetNum(map, this.sinemax);
    const v = lerp(min, max, invlerp(-1, 1, Math.sin(6.283185307179586 /* TAU */ * freq * t)));
    paramSetNum(map, this.resultvar, v);
  }
};
function gaussianRandom(mean, halfwidth) {
  let x = 0, y = 0, s = 100;
  while (s > 1) {
    x = Math.random() * 2 - 1;
    y = Math.random() * 2 - 1;
    s = Math.hypot(x, y);
  }
  const f = Math.sqrt(-2 * Math.log(s));
  return mean * halfwidth * x * f;
}
var MaterialProxy_GaussianNoise = class {
  static {
    this.type = "gaussiannoise";
  }
  constructor(params) {
    this.resultvar = new ParameterReference(params.resultvar);
    this.minval = new ParameterReference(params.minval, -Number.MAX_VALUE);
    this.maxval = new ParameterReference(params.maxval, Number.MAX_VALUE);
    this.mean = new ParameterReference(params.mean, 0);
    this.halfwidth = new ParameterReference(params.halfwidth, 0);
  }
  update(map, renderContext) {
    const r = gaussianRandom(paramGetNum(map, this.mean), paramGetNum(map, this.halfwidth));
    const v = clamp(r, paramGetNum(map, this.minval), paramGetNum(map, this.maxval));
    paramSetNum(map, this.resultvar, v);
  }
};
var MaterialProxy_TextureScroll = class {
  static {
    this.type = "texturescroll";
  }
  constructor(params) {
    this.texturescrollvar = new ParameterReference(params.texturescrollvar);
    this.texturescrollrate = new ParameterReference(params.texturescrollrate, 1);
    this.texturescrollangle = new ParameterReference(params.texturescrollangle, 0);
    this.texturescale = new ParameterReference(params.texturescale, 1);
  }
  update(map, renderContext) {
    const p = paramLookup(map, this.texturescrollvar);
    const scale = paramGetNum(map, this.texturescale);
    const angle = paramGetNum(map, this.texturescrollangle) * 0.017453292519943295 /* DEG_TO_RAD */;
    const rate = paramGetNum(map, this.texturescrollrate) * renderContext.globalTime;
    const offsS = Math.cos(angle) * rate % 1;
    const offsT = Math.sin(angle) * rate % 1;
    if (p instanceof ParameterMatrix) {
      mat46.identity(p.matrix);
      p.matrix[0] = scale;
      p.matrix[5] = scale;
      p.matrix[12] = offsS;
      p.matrix[13] = offsT;
    } else if (p instanceof ParameterVector) {
      p.index(0).value = offsS;
      p.index(1).value = offsT;
    } else {
      debugger;
    }
  }
};
var MaterialProxy_PlayerProximity = class {
  static {
    this.type = "playerproximity";
  }
  constructor(params) {
    this.resultvar = new ParameterReference(params.resultvar);
    this.scale = new ParameterReference(params.scale);
  }
  update(map, renderContext, entityParams) {
    if (entityParams === null)
      return;
    const scale = paramGetNum(map, this.scale);
    const dist = vec34.distance(renderContext.currentView.cameraPos, entityParams.position);
    paramSetNum(map, this.resultvar, dist * scale);
  }
};
var MaterialProxy_AnimatedTexture = class {
  static {
    this.type = "animatedtexture";
  }
  constructor(params) {
    this.animatedtexturevar = new ParameterReference(params.animatedtexturevar);
    this.animatedtextureframenumvar = new ParameterReference(params.animatedtextureframenumvar);
    this.animatedtextureframerate = new ParameterReference(params.animatedtextureframerate, 15);
    this.animationnowrap = new ParameterReference(params.animationnowrap, 0);
  }
  update(map, renderContext, entityParams) {
    const ptex = paramLookup(map, this.animatedtexturevar);
    if (ptex.texture === void 0)
      return;
    if (ptex.texture === null)
      return;
    const rate = paramGetNum(map, this.animatedtextureframerate);
    const wrap = !paramGetNum(map, this.animationnowrap);
    let animationStartTime = entityParams !== null ? entityParams.animationStartTime : 0;
    let frame = (renderContext.globalTime - animationStartTime) * rate;
    if (wrap) {
      frame = frame % ptex.texture.numFrames;
    } else {
      frame = Math.min(frame, ptex.texture.numFrames);
    }
    paramSetNum(map, this.animatedtextureframenumvar, frame);
  }
};
var MaterialProxy_MaterialModify = class {
  static {
    this.type = "materialmodify";
  }
  update(map, renderContext, entityParams) {
  }
};
var MaterialProxy_MaterialModifyAnimated = class extends MaterialProxy_AnimatedTexture {
  static {
    this.type = "materialmodifyanimated";
  }
};
var MaterialProxy_WaterLOD = class {
  static {
    this.type = "waterlod";
  }
  constructor(params) {
  }
  update(map, renderContext, entityParams) {
    if (map["$cheapwaterstartdistance"] !== void 0)
      map["$cheapwaterstartdistance"].value = renderContext.cheapWaterStartDistance;
    if (map["$cheapwaterenddistance"] !== void 0)
      map["$cheapwaterenddistance"].value = renderContext.cheapWaterEndDistance;
  }
};
var MaterialProxy_TextureTransform = class {
  static {
    this.type = "texturetransform";
  }
  constructor(params) {
    this.centervar = new ParameterReference(params.centervar, null, false);
    this.scalevar = new ParameterReference(params.scalevar, null, false);
    this.rotatevar = new ParameterReference(params.rotatevar, null, false);
    this.translatevar = new ParameterReference(params.translatevar, null, false);
    this.resultvar = new ParameterReference(params.resultvar);
  }
  update(map, renderContext) {
    const center = paramLookupOptional(map, this.centervar);
    const scale = paramLookupOptional(map, this.scalevar);
    const rotate = paramLookupOptional(map, this.rotatevar);
    const translate = paramLookupOptional(map, this.translatevar);
    let cx = 0.5, cy = 0.5;
    if (center instanceof ParameterNumber) {
      cx = cy = center.value;
    } else if (center instanceof ParameterVector) {
      cx = center.index(0).value;
      cy = center.index(1).value;
    }
    let sx = 1, sy = 1;
    if (scale instanceof ParameterNumber) {
      sx = sy = scale.value;
    } else if (scale instanceof ParameterVector) {
      sx = scale.index(0).value;
      sy = scale.index(1).value;
    }
    let r = 0;
    if (rotate !== null)
      r = rotate.value;
    let tx = 0, ty = 0;
    if (translate instanceof ParameterNumber) {
      tx = ty = translate.value;
    } else if (translate instanceof ParameterVector) {
      tx = translate.index(0).value;
      ty = translate.index(1).value;
    }
    const result = paramLookup(map, this.resultvar);
    result.setMatrix(cx, cy, sx, sy, r, tx, ty);
  }
};
var MaterialProxy_ToggleTexture = class {
  static {
    this.type = "toggletexture";
  }
  constructor(params) {
    this.toggletexturevar = new ParameterReference(params.toggletexturevar);
    this.toggletextureframenumvar = new ParameterReference(params.toggletextureframenumvar);
    this.toggleshouldwrap = new ParameterReference(params.toggleshouldwrap, 1);
  }
  update(map, renderContext, entityParams) {
    const ptex = paramLookup(map, this.toggletexturevar);
    if (ptex.texture === null || entityParams === null)
      return;
    const wrap = !!paramGetNum(map, this.toggleshouldwrap);
    let frame = entityParams.textureFrameIndex;
    if (wrap) {
      frame = frame % ptex.texture.numFrames;
    } else {
      frame = Math.min(frame, ptex.texture.numFrames);
    }
    paramSetNum(map, this.toggletextureframenumvar, frame);
  }
};
var MaterialProxy_EntityRandom = class {
  static {
    this.type = "entityrandom";
  }
  constructor(params) {
    this.scale = new ParameterReference(params.scale);
    this.resultvar = new ParameterReference(params.resultvar);
  }
  update(map, renderContext, entityParams) {
    if (entityParams === null)
      return;
    const scale = paramGetNum(map, this.scale);
    paramSetNum(map, this.resultvar, entityParams.randomNumber * scale);
  }
};
var MaterialProxy_FizzlerVortex = class {
  static {
    this.type = `fizzlervortex`;
  }
  update(map, renderContext, entityParams) {
    const param = map["$flow_color_intensity"];
    if (param === void 0)
      return;
    param.value = 1;
  }
};
var MaterialProxy_YellowLevel = class {
  static {
    this.type = `yellowlevel`;
  }
  constructor(params) {
    this.resultvar = new ParameterReference(params.resultvar);
  }
  update(map, renderContext, entityParams) {
    paramSetNum(map, this.resultvar, 1);
  }
};

// third_party/noclip-source-engine/src/SourceEngine/Materials/MaterialBase.ts
var BindingLayouts = [
  { numUniformBuffers: 3, numSamplers: 15, samplerEntries: [
    { dimension: 0 /* n2D */, formatKind: 0 /* Float */ },
    // 0
    { dimension: 0 /* n2D */, formatKind: 0 /* Float */ },
    // 1
    { dimension: 0 /* n2D */, formatKind: 0 /* Float */ },
    // 2
    { dimension: 0 /* n2D */, formatKind: 0 /* Float */ },
    // 3
    { dimension: 0 /* n2D */, formatKind: 0 /* Float */ },
    // 4
    { dimension: 0 /* n2D */, formatKind: 0 /* Float */ },
    // 5
    { dimension: 0 /* n2D */, formatKind: 0 /* Float */ },
    // 6
    { dimension: 0 /* n2D */, formatKind: 0 /* Float */ },
    // 7
    { dimension: 0 /* n2D */, formatKind: 0 /* Float */ },
    // 8
    { dimension: 0 /* n2D */, formatKind: 0 /* Float */ },
    // 9
    { dimension: 1 /* n2DArray */, formatKind: 0 /* Float */ },
    // 10
    { dimension: 3 /* Cube */, formatKind: 0 /* Float */ },
    // 11
    { dimension: 0 /* n2D */, formatKind: 4 /* Depth */, comparison: true },
    // 12
    { dimension: 0 /* n2D */, formatKind: 0 /* Float */ },
    // 13
    { dimension: 0 /* n2D */, formatKind: 1 /* UnfilterableFloat */ }
    // 14
  ] }
];
var FogParams = class {
  constructor(color = White) {
    this.start = 0;
    this.end = 0;
    this.maxdensity = 0;
    this.color = colorNewCopy(color);
  }
  copy(o) {
    colorCopy(this.color, o.color);
    this.start = o.start;
    this.end = o.end;
    this.maxdensity = o.maxdensity;
  }
};
var MaterialShaderTemplateBase = class _MaterialShaderTemplateBase extends UberShaderTemplateBasic {
  static {
    this.a_Position = 0;
  }
  static {
    this.a_Normal = 1;
  }
  static {
    this.a_TangentS = 2;
  }
  static {
    this.a_TexCoord01 = 3;
  }
  static {
    this.a_Color = 4;
  }
  static {
    this.a_StaticVertexLighting0 = 5;
  }
  static {
    this.a_StaticVertexLighting1 = 6;
  }
  static {
    this.a_StaticVertexLighting2 = 7;
  }
  static {
    this.a_BoneWeights = 8;
  }
  static {
    this.a_BoneIDs = 9;
  }
  static {
    this.ub_SceneParams = 0;
  }
  static {
    this.ub_SkinningParams = 1;
  }
  static {
    this.MaxSkinningParamsBoneMatrix = 53;
  }
  static {
    this.BindingLayouts = BindingLayouts;
  }
  getMaxSamplerBinding() {
    return BindingLayouts[0].numSamplers - 1;
  }
  static {
    this.Common = `
// Debug utilities.
// #define DEBUG_DIFFUSEONLY 1
// #define DEBUG_FULLBRIGHT 1

${GfxShaderLibrary.MatrixLibrary}

layout(std140) uniform ub_SceneParams {
    Mat4x4 u_ProjectionView;
    vec4 u_SceneMisc[3];
};

layout(std140) uniform ub_SkinningParams {
#if SKINNING_MODE == ${2 /* Smooth */}
    Mat3x4 u_BoneMatrix[${_MaterialShaderTemplateBase.MaxSkinningParamsBoneMatrix}];
#else
    Mat3x4 u_ModelMatrix;
#endif
};

#define u_CameraPosWorld (u_SceneMisc[0].xyz)
#define u_ToneMapScale   (u_SceneMisc[0].w)

#define u_FogColor       (u_SceneMisc[1].xyz)

#define u_FogStart       (u_SceneMisc[2].x)
#define u_FogEnd         (u_SceneMisc[2].y)
#define u_FogMaxDensity  (u_SceneMisc[2].z)

// NOTE(jstpierre): This appears to be 16.0 in the original engine, because they used to use a 4.12
// 16-bit 4.12 fixed point format for environment maps. When encountering an R16G16B16A16F texture,
// it will effectively divide by 16.0 when loading the texture. We don't do that, so we don't need
// any scale here. If we ever encounter an integer texture, we might need to do that...
const float g_EnvmapScale = 1.0;

// Utilities.
${GfxShaderLibrary.saturate}
${GfxShaderLibrary.invlerp}
${GfxShaderLibrary.CalcScaleBias}

vec3 CalcReflection(in vec3 t_NormalWorld, in vec3 t_PositionToEye) {
    return (2.0 * (dot(t_NormalWorld, t_PositionToEye)) * t_NormalWorld) - (dot(t_NormalWorld, t_NormalWorld) * t_PositionToEye);
}

vec3 CalcTangentToWorld(in vec3 t_TangentNormal, in vec3 t_Basis0, in vec3 t_Basis1, in vec3 t_Basis2) {
    return t_TangentNormal.xxx * t_Basis0 + t_TangentNormal.yyy * t_Basis1 + t_TangentNormal.zzz * t_Basis2;
}

vec3 CalcWorldToTangent(in vec3 t_WorldNormal, in vec3 t_Basis0, in vec3 t_Basis1, in vec3 t_Basis2) {
    return vec3(dot(t_WorldNormal.xyz, t_Basis0), dot(t_WorldNormal.xyz, t_Basis1), dot(t_WorldNormal.xyz, t_Basis2));
}

float CalcFresnelTerm5(float t_DotProduct) {
    return pow(1.0 - max(0.0, t_DotProduct), 5.0);
}

float CalcFresnelTerm4(float t_DotProduct) {
    return pow(1.0 - max(0.0, t_DotProduct), 4.0);
}

float CalcFresnelTerm2(float t_DotProduct) {
    return pow(1.0 - max(0.0, t_DotProduct), 2.0);
}

float CalcFresnelTerm2Ranges(float t_DotProduct, in vec3 t_Ranges) {
    // CalcFresnelTermRanges uses exponent 2.0, rather than Shlicke's 5.0.
    float t_Fresnel = CalcFresnelTerm2(t_DotProduct);
    if (t_Fresnel <= 0.5)
        return mix(t_Ranges.x, t_Ranges.y, invlerp(0.0, 0.5, t_Fresnel));
    else
        return mix(t_Ranges.y, t_Ranges.z, invlerp(0.5, 1.0, t_Fresnel));
}

vec4 UnpackUnsignedNormalMap(in vec4 t_NormalMapSample) {
    t_NormalMapSample.rgb = t_NormalMapSample.rgb * 2.0 - 1.0;
    return t_NormalMapSample;
}

// For vertex colors and other places without native sRGB data.
vec3 GammaToLinear(in vec3 t_Color) {
    return pow(t_Color, vec3(2.2));
}

void CalcFog(inout vec4 t_Color, in vec3 t_PositionWorld) {
#if defined USE_FOG
    float t_DistanceWorld = distance(t_PositionWorld.xyz, u_CameraPosWorld.xyz);
    float t_FogFactor = saturate(invlerp(u_FogStart, u_FogEnd, t_DistanceWorld));
    t_FogFactor = min(t_FogFactor, u_FogMaxDensity);

    // Square the fog factor to better approximate fixed-function HW (which happens all in clip space)
    t_FogFactor *= t_FogFactor;

    t_Color.rgb = mix(t_Color.rgb, u_FogColor.rgb, t_FogFactor);
#endif
}

vec4 DebugColorTexture(in vec4 t_TextureSample) {
#if defined DEBUG_DIFFUSEONLY
    t_TextureSample.rgb = vec3(0.5);
#endif

    return t_TextureSample;
}

vec3 SampleLightmapTexture(in vec4 t_TextureSample) {
#if defined DEBUG_FULLBRIGHT
    return vec3(1.0);
#endif

    return t_TextureSample.rgb * t_TextureSample.a * ${glslGenerateFloat(RGBM_SCALE)};
}

#if defined VERT
layout(location = ${_MaterialShaderTemplateBase.a_Position}) in vec3 a_Position;
layout(location = ${_MaterialShaderTemplateBase.a_Normal}) in vec4 a_Normal;
layout(location = ${_MaterialShaderTemplateBase.a_TangentS}) in vec4 a_TangentS;
layout(location = ${_MaterialShaderTemplateBase.a_TexCoord01}) in vec4 a_TexCoord01;
#if defined USE_VERTEX_COLOR
layout(location = ${_MaterialShaderTemplateBase.a_Color}) in vec4 a_Color;
#endif
#if defined USE_STATIC_VERTEX_LIGHTING
layout(location = ${_MaterialShaderTemplateBase.a_StaticVertexLighting0}) in vec3 a_StaticVertexLighting0;
#if defined USE_STATIC_VERTEX_LIGHTING_3
layout(location = ${_MaterialShaderTemplateBase.a_StaticVertexLighting1}) in vec3 a_StaticVertexLighting1;
layout(location = ${_MaterialShaderTemplateBase.a_StaticVertexLighting2}) in vec3 a_StaticVertexLighting2;
#endif
#endif
#if SKINNING_MODE == ${2 /* Smooth */}
layout(location = ${_MaterialShaderTemplateBase.a_BoneWeights}) in vec4 a_BoneWeights;
layout(location = ${_MaterialShaderTemplateBase.a_BoneIDs}) in vec4 a_BoneIndices;
#endif

mat4x3 CalcWorldFromLocalMatrix() {
#if SKINNING_MODE == ${2 /* Smooth */}
    // Calculate our per-vertex position.
    mat4x3 t_WorldFromLocalMatrix = mat4x3(0.0);

    t_WorldFromLocalMatrix += UnpackMatrix(u_BoneMatrix[int(a_BoneIndices.x)]) * a_BoneWeights.x;
    t_WorldFromLocalMatrix += UnpackMatrix(u_BoneMatrix[int(a_BoneIndices.y)]) * a_BoneWeights.y;
    t_WorldFromLocalMatrix += UnpackMatrix(u_BoneMatrix[int(a_BoneIndices.z)]) * a_BoneWeights.z;
    t_WorldFromLocalMatrix += UnpackMatrix(u_BoneMatrix[int(a_BoneIndices.w)]) * a_BoneWeights.w;

    return t_WorldFromLocalMatrix;
#else
    return UnpackMatrix(u_ModelMatrix);
#endif
}
#endif

#if defined FRAG
layout(location = 0) out vec4 o_Color0;

void OutputLinearColor(in vec4 t_Color) {
    // Simple tone mapping.
    t_Color.rgb *= u_ToneMapScale;

    o_Color0.rgba = t_Color.rgba;
}
#endif
`;
  }
};
var ToneMapParams = class {
  constructor() {
    this.toneMapScale = 1;
    this.autoExposureMin = 0.5;
    this.autoExposureMax = 2;
    this.percentBrightPixels = 0.02;
    this.percentTarget = 0.6;
    this.minAvgLum = 0.03;
    this.adjustRate = 1;
    this.accelerateDownRate = 3;
    this.bloomScale = 1;
    this.bloomTint = colorNewFromRGBA(0.3, 0.59, 0.11);
    this.bloomExp = 2.2;
  }
  copySettings(o) {
    this.autoExposureMin = o.autoExposureMin;
    this.autoExposureMax = o.autoExposureMax;
    this.percentBrightPixels = o.percentBrightPixels;
    this.percentTarget = o.percentTarget;
    this.minAvgLum = o.minAvgLum;
    this.adjustRate = o.adjustRate;
    this.accelerateDownRate = o.accelerateDownRate;
    this.bloomScale = o.bloomScale;
  }
};
__decorateClass([
  dfShow2(),
  dfRange2(0, 16)
], ToneMapParams.prototype, "toneMapScale", 2);
var blackFogParams = new FogParams(TransparentBlack);
var noToneMapParams = new ToneMapParams();
var MaterialUtil;
((MaterialUtil2) => {
  function getDefineString(defines, name) {
    return nullify(defines.get(name));
  }
  MaterialUtil2.getDefineString = getDefineString;
  function getDefineBool(defines, name) {
    const str = getDefineString(defines, name);
    if (str !== null)
      assert(str === "1");
    return str !== null;
  }
  MaterialUtil2.getDefineBool = getDefineBool;
  function ifDefineBool(defines, name, t, f) {
    return getDefineBool(defines, name) ? t : f;
  }
  MaterialUtil2.ifDefineBool = ifDefineBool;
  MaterialUtil2.scratchMat4a = mat47.create();
  MaterialUtil2.scratchColor = colorNewCopy(White);
  MaterialUtil2.textureMappings = nArray(15, () => new TextureMapping());
  function resetTextureMappings(m) {
    for (let i = 0; i < m.length; i++)
      m[i].reset();
  }
  MaterialUtil2.resetTextureMappings = resetTextureMappings;
})(MaterialUtil || (MaterialUtil = {}));

// third_party/noclip-source-engine/src/SourceEngine/Materials/WorldLight.ts
import { vec3 as vec36 } from "gl-matrix";
var scratchVec3 = vec36.create();
var ntscGrayscale = vec36.fromValues(0.299, 0.587, 0.114);

// third_party/noclip-source-engine/src/SourceEngine/StaticDetailObject.ts
function deserializeGameLump_dprp(buffer, version) {
  assert(version === 4);
  const dprp = buffer.createDataView();
  let idx = 0;
  const detailModelDict = [];
  const detailModelDictCount = dprp.getUint32(idx, true);
  idx += 4;
  for (let i = 0; i < detailModelDictCount; i++) {
    detailModelDict.push(readString(buffer, idx + 0, 128, true));
    idx += 128;
  }
  const detailSpriteDict = [];
  const detailSpriteDictCount = dprp.getUint32(idx, true);
  idx += 4;
  for (let i = 0; i < detailSpriteDictCount; i++) {
    const tlx = dprp.getFloat32(idx + 0, true);
    const tly = dprp.getFloat32(idx + 4, true);
    const lrx = dprp.getFloat32(idx + 8, true);
    const lry = dprp.getFloat32(idx + 12, true);
    const textlx = dprp.getFloat32(idx + 16, true);
    const textly = dprp.getFloat32(idx + 20, true);
    const texlrx = dprp.getFloat32(idx + 24, true);
    const texlry = dprp.getFloat32(idx + 28, true);
    const halfWidth = (lrx - tlx) * 0.5;
    const height = lry - tly;
    const texcoord = vec43.fromValues(textlx, textly, texlrx, texlry);
    detailSpriteDict.push({ halfWidth, height, texcoord });
    idx += 32;
  }
  const detailModels = [];
  const detailModelCount = dprp.getUint32(idx, true);
  idx += 4;
  for (let i = 0; i < detailModelCount; i++, idx += 52) {
    const posX = dprp.getFloat32(idx + 0, true);
    const posY = dprp.getFloat32(idx + 4, true);
    const posZ = dprp.getFloat32(idx + 8, true);
    const rotX = dprp.getFloat32(idx + 12, true);
    const rotY = dprp.getFloat32(idx + 16, true);
    const rotZ = dprp.getFloat32(idx + 20, true);
    const detailModel = dprp.getUint16(idx + 24, true);
    const leaf = dprp.getUint16(idx + 26, true);
    const lightingExp = dprp.getUint8(idx + 31);
    const lightingR = unpackColorRGBExp32(dprp.getUint8(idx + 28), lightingExp);
    const lightingG = unpackColorRGBExp32(dprp.getUint8(idx + 29), lightingExp);
    const lightingB = unpackColorRGBExp32(dprp.getUint8(idx + 30), lightingExp);
    const lightStyles = dprp.getInt32(idx + 32, true);
    const lightStyleCount = dprp.getUint8(idx + 36);
    const swayAmount = dprp.getUint8(idx + 37);
    const shapeAngle = dprp.getUint8(idx + 38);
    const shapeSize = dprp.getUint8(idx + 39);
    const orientation = dprp.getUint8(idx + 40);
    const type = dprp.getUint8(idx + 44);
    const scale = dprp.getFloat32(idx + 48, true);
    const pos = vec37.fromValues(posX, posY, posZ);
    const rot = vec37.fromValues(rotX, rotY, rotZ);
    const lighting = colorNewFromRGBA(lightingR, lightingG, lightingB);
    detailModels.push({ pos, rot, detailModel, leaf, lighting, lightStyles, lightStyleCount, swayAmount, shapeAngle, shapeSize, orientation, type, scale });
  }
  const leafDetailModels = /* @__PURE__ */ new Map();
  for (let i = 0; i < detailModels.length; i++) {
    const leaf = detailModels[i].leaf;
    if (!leafDetailModels.has(leaf))
      leafDetailModels.set(leaf, []);
    leafDetailModels.get(leaf).push(detailModels[i]);
  }
  return { detailModelDict, detailSpriteDict, detailModels, leafDetailModels };
}
var scratchVec32 = vec37.create();
var scratchMatrix2 = mat48.create();
function deserializeGameLump_sprp(buffer, version, bspVersion) {
  assert(version === 4 || version === 5 || version === 6 || version === 9 || version === 10 || version === 11);
  const sprp = buffer.createDataView();
  let idx = 0;
  const staticModelDict = [];
  const staticModelDictCount = sprp.getUint32(idx, true);
  idx += 4;
  for (let i = 0; i < staticModelDictCount; i++) {
    staticModelDict.push(readString(buffer, idx + 0, 128, true));
    idx += 128;
  }
  const leafListCount = sprp.getUint32(idx, true);
  idx += 4;
  const leafList = buffer.createTypedArray(Uint16Array, idx, leafListCount, 0 /* LITTLE_ENDIAN */);
  idx += leafList.byteLength;
  const staticProps = [];
  const staticObjectCount = sprp.getUint32(idx, true);
  idx += 4;
  for (let i = 0; i < staticObjectCount; i++) {
    const posX = sprp.getFloat32(idx + 0, true);
    const posY = sprp.getFloat32(idx + 4, true);
    const posZ = sprp.getFloat32(idx + 8, true);
    const rotX = sprp.getFloat32(idx + 12, true);
    const rotY = sprp.getFloat32(idx + 16, true);
    const rotZ = sprp.getFloat32(idx + 20, true);
    const propType = sprp.getUint16(idx + 24, true);
    const firstLeaf = sprp.getUint16(idx + 26, true);
    const leafCount = sprp.getUint16(idx + 28, true);
    const solid = sprp.getUint8(idx + 30);
    let flags = sprp.getUint8(idx + 31);
    const skin = sprp.getInt32(idx + 32, true);
    const fadeMinDist = sprp.getFloat32(idx + 36, true);
    const fadeMaxDist = sprp.getFloat32(idx + 40, true);
    const lightingOriginX = sprp.getFloat32(idx + 44, true);
    const lightingOriginY = sprp.getFloat32(idx + 48, true);
    const lightingOriginZ = sprp.getFloat32(idx + 52, true);
    const diffuseModulation = colorNewCopy(White);
    idx += 56;
    let forcedFadeScale = 1;
    if (version >= 5) {
      forcedFadeScale = sprp.getFloat32(idx + 0, true);
      idx += 4;
    }
    let minDXLevel = -1, maxDXLevel = -1;
    if (version >= 6 && version <= 7) {
      minDXLevel = sprp.getUint16(idx + 0, true);
      maxDXLevel = sprp.getUint16(idx + 2, true);
      idx += 4;
    }
    if (version >= 8) {
      const minCPULevel = sprp.getUint8(idx + 0);
      const maxCPULevel = sprp.getUint8(idx + 1);
      const minGPULevel = sprp.getUint8(idx + 2);
      const maxGPULevel = sprp.getUint8(idx + 3);
      idx += 4;
    }
    let scale = 1;
    if (bspVersion === 21 || bspVersion === 22) {
      if (version >= 7) {
        colorFromRGBA8(diffuseModulation, sprp.getUint32(idx + 0, false));
        idx += 4;
      }
      if (version >= 9) {
        const disableX360 = sprp.getUint32(idx + 0, true);
        idx += 4;
      }
      if (version >= 10) {
        const flagsEx = sprp.getUint32(idx + 0, true);
        idx += 4;
      }
      if (version >= 11) {
        scale = sprp.getFloat32(idx + 0, true);
        idx += 4;
      }
    } else if (bspVersion === 19 || bspVersion === 20) {
      if (version >= 7) {
        flags = sprp.getUint32(idx + 0, true);
        const lightmapResolutionX = sprp.getUint16(idx + 4, true);
        const lightmapResolutionY = sprp.getUint16(idx + 6, true);
        idx += 8;
      }
    }
    let lightingOrigin = null;
    if (!!(flags & 2 /* USE_LIGHTING_ORIGIN */))
      lightingOrigin = vec37.fromValues(lightingOriginX, lightingOriginY, lightingOriginZ);
    const index = i;
    const pos = vec37.fromValues(posX, posY, posZ);
    const rot = vec37.fromValues(rotX, rotY, rotZ);
    const propName = staticModelDict[propType];
    const propLeafList = leafList.subarray(firstLeaf, firstLeaf + leafCount);
    staticProps.push({ index, pos, rot, scale, flags, skin, propName, leafList: propLeafList, fadeMinDist, fadeMaxDist, lightingOrigin });
  }
  return { staticProps };
}

// third_party/noclip-source-engine/src/SourceEngine/BSPFile.ts
var VERTEX_SIZE = 3 + 4 + 4 + 4;
var MeshVertex = class {
  constructor() {
    this.position = vec38.create();
    this.normal = vec38.create();
    this.alpha = 1;
    this.uv = vec22.create();
    this.lightmapUV = vec22.create();
  }
};
function calcTexCoord(dst, v, m) {
  dst[0] = v[0] * m.s[0] + v[1] * m.s[1] + v[2] * m.s[2] + m.s[3];
  dst[1] = v[0] * m.t[0] + v[1] * m.t[1] + v[2] * m.t[2] + m.t[3];
}
function packVertexInBuffer(dst, dstOffsVertex, v, tangentT, tangentW) {
  dst[dstOffsVertex++] = v.position[0];
  dst[dstOffsVertex++] = v.position[1];
  dst[dstOffsVertex++] = v.position[2];
  dst[dstOffsVertex++] = v.normal[0];
  dst[dstOffsVertex++] = v.normal[1];
  dst[dstOffsVertex++] = v.normal[2];
  dst[dstOffsVertex++] = v.alpha;
  vec38.cross(scratchVec3a4, v.normal, tangentT);
  vec38.normalize(scratchVec3a4, scratchVec3a4);
  dst[dstOffsVertex++] = scratchVec3a4[0];
  dst[dstOffsVertex++] = scratchVec3a4[1];
  dst[dstOffsVertex++] = scratchVec3a4[2];
  dst[dstOffsVertex++] = tangentW;
  dst[dstOffsVertex++] = v.uv[0];
  dst[dstOffsVertex++] = v.uv[1];
  dst[dstOffsVertex++] = v.lightmapUV[0];
  dst[dstOffsVertex++] = v.lightmapUV[1];
  return VERTEX_SIZE;
}
function fetchVertexFromBuffer(dst, vertexData, i) {
  let offsVertex = i * VERTEX_SIZE;
  dst.position[0] = vertexData[offsVertex++];
  dst.position[1] = vertexData[offsVertex++];
  dst.position[2] = vertexData[offsVertex++];
  dst.normal[0] = vertexData[offsVertex++];
  dst.normal[1] = vertexData[offsVertex++];
  dst.normal[2] = vertexData[offsVertex++];
  dst.alpha = vertexData[offsVertex++];
  offsVertex += 3;
  offsVertex++;
  dst.uv[0] = vertexData[offsVertex++];
  dst.uv[1] = vertexData[offsVertex++];
  dst.lightmapUV[0] = vertexData[offsVertex++];
  dst.lightmapUV[1] = vertexData[offsVertex++];
}
function buildDisplacement(disp, corners, disp_verts, texMapping) {
  const vertex = nArray(disp.vertexCount, () => new MeshVertex());
  const bbox = new AABB();
  const v0 = vec38.create(), v1 = vec38.create();
  for (let y = 0; y < disp.sideLength; y++) {
    const ty = y / (disp.sideLength - 1);
    vec38.lerp(v0, corners[0], corners[1], ty);
    vec38.lerp(v1, corners[3], corners[2], ty);
    for (let x = 0; x < disp.sideLength; x++) {
      const tx = x / (disp.sideLength - 1);
      const dvidx = disp.dispVertStart + y * disp.sideLength + x;
      const dvx = disp_verts[dvidx * 5 + 0];
      const dvy = disp_verts[dvidx * 5 + 1];
      const dvz = disp_verts[dvidx * 5 + 2];
      const dvdist = disp_verts[dvidx * 5 + 3];
      const dvalpha = disp_verts[dvidx * 5 + 4];
      const v = vertex[y * disp.sideLength + x];
      vec38.lerp(v.position, v0, v1, tx);
      calcTexCoord(v.uv, v.position, texMapping);
      v.position[0] += dvx * dvdist;
      v.position[1] += dvy * dvdist;
      v.position[2] += dvz * dvdist;
      v.lightmapUV[0] = tx;
      v.lightmapUV[1] = ty;
      v.alpha = saturate(dvalpha / 255);
      bbox.unionPoint(v.position);
    }
  }
  const w = disp.sideLength;
  for (let y = 0; y < w; y++) {
    for (let x = 0; x < w; x++) {
      const v = vertex[y * w + x];
      const x0 = x - 1, x1 = x, x2 = x + 1;
      const y0 = y - 1, y1 = y, y2 = y + 1;
      let count = 0;
      if (x0 >= 0 && y0 >= 0) {
        vec38.sub(v0, vertex[y1 * w + x0].position, vertex[y0 * w + x0].position);
        vec38.sub(v1, vertex[y0 * w + x1].position, vertex[y0 * w + x0].position);
        vec38.cross(v0, v1, v0);
        vec38.normalize(v0, v0);
        vec38.add(v.normal, v.normal, v0);
        vec38.sub(v0, vertex[y1 * w + x0].position, vertex[y0 * w + x1].position);
        vec38.sub(v1, vertex[y1 * w + x1].position, vertex[y0 * w + x1].position);
        vec38.cross(v0, v1, v0);
        vec38.normalize(v0, v0);
        vec38.add(v.normal, v.normal, v0);
        count += 2;
      }
      if (x2 < w && y0 >= 0) {
        vec38.sub(v0, vertex[y1 * w + x1].position, vertex[y0 * w + x1].position);
        vec38.sub(v1, vertex[y0 * w + x2].position, vertex[y0 * w + x1].position);
        vec38.cross(v0, v1, v0);
        vec38.normalize(v0, v0);
        vec38.add(v.normal, v.normal, v0);
        vec38.sub(v0, vertex[y1 * w + x1].position, vertex[y0 * w + x2].position);
        vec38.sub(v1, vertex[y1 * w + x2].position, vertex[y0 * w + x2].position);
        vec38.cross(v0, v1, v0);
        vec38.normalize(v0, v0);
        vec38.add(v.normal, v.normal, v0);
        count += 2;
      }
      if (x0 >= 0 && y2 < w) {
        vec38.sub(v0, vertex[y2 * w + x0].position, vertex[y1 * w + x0].position);
        vec38.sub(v1, vertex[y1 * w + x1].position, vertex[y1 * w + x0].position);
        vec38.cross(v0, v1, v0);
        vec38.normalize(v0, v0);
        vec38.add(v.normal, v.normal, v0);
        vec38.sub(v0, vertex[y2 * w + x0].position, vertex[y1 * w + x1].position);
        vec38.sub(v1, vertex[y2 * w + x1].position, vertex[y1 * w + x1].position);
        vec38.cross(v0, v1, v0);
        vec38.normalize(v0, v0);
        vec38.add(v.normal, v.normal, v0);
        count += 2;
      }
      if (x2 < w && y2 < w) {
        vec38.sub(v0, vertex[y2 * w + x1].position, vertex[y1 * w + x1].position);
        vec38.sub(v1, vertex[y1 * w + x2].position, vertex[y1 * w + x1].position);
        vec38.cross(v0, v1, v0);
        vec38.normalize(v0, v0);
        vec38.add(v.normal, v.normal, v0);
        vec38.sub(v0, vertex[y2 * w + x1].position, vertex[y1 * w + x2].position);
        vec38.sub(v1, vertex[y2 * w + x2].position, vertex[y1 * w + x2].position);
        vec38.cross(v0, v1, v0);
        vec38.normalize(v0, v0);
        vec38.add(v.normal, v.normal, v0);
        count += 2;
      }
      vec38.scale(v.normal, v.normal, 1 / count);
    }
  }
  return { vertex, bbox };
}
var BSPFaceInfo = class {
  constructor() {
    this.texinfo = null;
    this.surfaceIndex = -1;
    this.startIndex = 0;
    this.endIndex = 0;
    this.bbox = null;
    // If null, it's a displacement surface and has a resulting bbox.
    this.overlaySurfaces = [];
  }
};
var OverlayInfo = class {
  constructor() {
    this.origin = vec38.create();
    this.normal = vec38.create();
    this.basis = nArray(2, () => vec38.create());
    this.planePoints = nArray(4, () => vec22.create());
    this.u0 = 0;
    this.u1 = 0;
    this.v0 = 0;
    this.v1 = 0;
  }
};
function buildOverlayPoints(dst, overlayInfo) {
  assert(dst.length === 4);
  vec22.set(dst[0].uv, overlayInfo.u0, overlayInfo.v0);
  vec22.set(dst[1].uv, overlayInfo.u0, overlayInfo.v1);
  vec22.set(dst[2].uv, overlayInfo.u1, overlayInfo.v1);
  vec22.set(dst[3].uv, overlayInfo.u1, overlayInfo.v0);
  for (let i = 0; i < dst.length; i++) {
    const v = dst[i];
    const p = overlayInfo.planePoints[i];
    vec3FromBasis2(v.position, overlayInfo.origin, overlayInfo.basis[0], p[0], overlayInfo.basis[1], p[1]);
  }
}
function projectToOverlayPlane(dst, overlayInfo) {
  assert(dst.length === 3);
  for (let i = 0; i < dst.length; i++) {
    const v = dst[i];
    vec38.sub(scratchVec3a4, v.position, overlayInfo.origin);
    const m = vec38.dot(overlayInfo.normal, scratchVec3a4);
    vec38.scaleAndAdd(v.position, v.position, overlayInfo.normal, -m);
  }
}
function clipOverlayPlane(dst, surfaceNormal, p0, p1, p2) {
  const plane = new Plane();
  vec38.sub(p0.normal, p1.position, p0.position);
  vec38.normalize(p0.normal, p0.normal);
  vec38.cross(p0.normal, surfaceNormal, p0.normal);
  plane.set(p0.normal, -vec38.dot(p0.normal, p0.position));
  if (plane.distanceVec3(p2.position) > 0)
    plane.negate();
  const distance = [];
  const vertex = dst.slice();
  dst.length = 0;
  for (let i = 0; i < vertex.length; i++) {
    const v = vertex[i];
    distance[i] = plane.distanceVec3(v.position);
  }
  for (let i = 0; i < vertex.length; i++) {
    const i0 = i, i1 = (i + 1) % vertex.length;
    const d0 = distance[i0], d1 = distance[i1];
    const v0 = vertex[i0], v1 = vertex[i1];
    if (d0 <= 0)
      dst.push(v0);
    if (Math.sign(d0) === Math.sign(d1) || d0 === 0 || d1 === 0)
      continue;
    const t = d0 / (d0 - d1);
    const newVertex = new MeshVertex();
    vec38.lerp(newVertex.position, v0.position, v1.position, t);
    vec22.lerp(newVertex.uv, v0.uv, v1.uv, t);
    dst.push(newVertex);
  }
}
function calcWedgeArea2(p0, p1, p2) {
  vec38.sub(scratchVec3a4, p1, p0);
  vec38.sub(scratchVec3b4, p2, p0);
  vec38.cross(scratchVec3c3, scratchVec3a4, scratchVec3b4);
  return vec38.len(scratchVec3c3);
}
function calcBarycentricsFromTri(dst, p, p0, p1, p2, outerTriArea2) {
  dst[0] = calcWedgeArea2(p1, p2, p) / outerTriArea2;
  dst[1] = calcWedgeArea2(p2, p0, p) / outerTriArea2;
}
function calcLightmapUVFromBarycentrics(v, surfacePoints, surfaceTriArea2) {
  calcBarycentricsFromTri(v.lightmapUV, v.position, surfacePoints[0].position, surfacePoints[1].position, surfacePoints[2].position, surfaceTriArea2);
  const baryU = v.lightmapUV[0], baryV = v.lightmapUV[1], baryW = 1 - baryU - baryV;
  vec22.scale(v.lightmapUV, surfacePoints[0].lightmapUV, baryU);
  vec22.scaleAndAdd(v.lightmapUV, v.lightmapUV, surfacePoints[1].lightmapUV, baryV);
  vec22.scaleAndAdd(v.lightmapUV, v.lightmapUV, surfacePoints[2].lightmapUV, baryW);
}
function mergeOverlaySurfaces(surfaces) {
  surfaces.sort((a, b) => b.lightmapPackerPageIndex - a.lightmapPackerPageIndex);
  for (let i = 1; i < surfaces.length; i++) {
    const i0 = i - 1, i1 = i;
    const s0 = surfaces[i0], s1 = surfaces[i1];
    if (s0.lightmapPackerPageIndex !== s1.lightmapPackerPageIndex)
      continue;
    let baseVertex = s0.vertex.length;
    s0.vertex.push(...s1.vertex);
    for (let j = 0; j < s1.indices.length; j++)
      s0.indices.push(baseVertex + s1.indices[j]);
    for (let j = 0; j < s1.originFaceList.length; j++)
      ensureInList(s0.originFaceList, s1.originFaceList[j]);
    s0.bbox.union(s0.bbox, s1.bbox);
    surfaces.splice(i1, 1);
    i--;
  }
}
function buildOverlay(overlayInfo, faceInfos, bspSurfaces, indexData, vertexData) {
  const surfaces = [];
  const surfacePoints = nArray(3, () => new MeshVertex());
  const surfacePlane = new Plane();
  for (let i = 0; i < overlayInfo.faces.length; i++) {
    const face = overlayInfo.faces[i];
    const faceInfo = faceInfos[face];
    const vertex = [];
    const indices = [];
    const originFaceList = [];
    const bbox = new AABB();
    for (let index = faceInfo.startIndex; index < faceInfo.endIndex; index += 3) {
      const overlayPoints = nArray(4, () => new MeshVertex());
      buildOverlayPoints(overlayPoints, overlayInfo);
      for (let i2 = 0; i2 < 3; i2++)
        fetchVertexFromBuffer(surfacePoints[i2], vertexData, indexData[index + i2]);
      surfacePlane.setTri(surfacePoints[0].position, surfacePoints[2].position, surfacePoints[1].position);
      projectToOverlayPlane(surfacePoints, overlayInfo);
      const surfaceTriArea2 = calcWedgeArea2(surfacePoints[0].position, surfacePoints[1].position, surfacePoints[2].position);
      for (let j0 = 0; j0 < surfacePoints.length; j0++) {
        const j1 = (j0 + 1) % surfacePoints.length, j2 = (j0 + 2) % surfacePoints.length;
        const p0 = surfacePoints[j0], p1 = surfacePoints[j1], p2 = surfacePoints[j2];
        clipOverlayPlane(overlayPoints, overlayInfo.normal, p0, p1, p2);
      }
      if (overlayPoints.length < 3) {
        continue;
      }
      for (let j = 0; j < overlayPoints.length; j++) {
        const v = overlayPoints[j];
        vec38.copy(v.normal, surfacePlane.n);
        calcLightmapUVFromBarycentrics(v, surfacePoints, surfaceTriArea2);
        const distance = surfacePlane.distanceVec3(v.position);
        const m = distance / Math.min(1, vec38.dot(v.normal, overlayInfo.normal));
        vec38.scaleAndAdd(v.position, v.position, overlayInfo.normal, -m);
        vec38.scaleAndAdd(v.position, v.position, v.normal, 0.1);
        bbox.unionPoint(v.position);
      }
      const baseVertex = vertex.length;
      vertex.push(...overlayPoints);
      const dstIndexOffs = indices.length;
      indices.length = indices.length + getTriangleIndexCountForTopologyIndexCount(2 /* TriFans */, overlayPoints.length);
      convertToTrianglesRange(indices, dstIndexOffs, 2 /* TriFans */, baseVertex, overlayPoints.length);
    }
    if (vertex.length === 0)
      continue;
    originFaceList.push(face);
    const lightmapPackerPageIndex = bspSurfaces[faceInfo.surfaceIndex].lightmapPackerPageIndex;
    surfaces.push({ vertex, indices, lightmapPackerPageIndex, originFaceList, bbox });
  }
  mergeOverlaySurfaces(surfaces);
  return { surfaces };
}
function buildDecal(pt, halfWidth, halfHeight, queryAABB, faces, faceInfos, bspSurfaces, indexData, vertexData) {
  const surfaces = [];
  const surfacePlane = new Plane();
  const textureSpaceBasis = nArray(3, () => vec38.create());
  for (const face of faces) {
    const faceInfo = faceInfos[face];
    if (faceInfo.bbox !== null) {
      if (!AABB.intersect(faceInfo.bbox, queryAABB))
        continue;
    } else {
      const maxDecalDistance = 4;
      if (Math.abs(faceInfo.plane.distanceVec3(pt)) >= maxDecalDistance)
        continue;
    }
    const vertex = [];
    const indices = [];
    const originFaceList = [];
    const bbox = new AABB();
    for (let index = faceInfo.startIndex; index < faceInfo.endIndex; index += 3) {
      const surfacePoints = nArray(3, () => new MeshVertex());
      for (let i = 0; i < 3; i++)
        fetchVertexFromBuffer(surfacePoints[i], vertexData, indexData[index + i]);
      surfacePlane.setTri(surfacePoints[0].position, surfacePoints[2].position, surfacePoints[1].position);
      vec38.sub(scratchVec3a4, pt, surfacePoints[0].position);
      if (vec38.dot(scratchVec3a4, surfacePlane.n) >= halfWidth)
        continue;
      vec38.copy(textureSpaceBasis[2], surfacePlane.n);
      if (Math.abs(surfacePlane.n[2]) >= Math.sin(6.283185307179586 /* TAU */ * 0.25)) {
        vec38.copy(textureSpaceBasis[0], Vec3UnitX);
        vec38.cross(textureSpaceBasis[1], textureSpaceBasis[0], textureSpaceBasis[2]);
        vec38.cross(textureSpaceBasis[0], textureSpaceBasis[2], textureSpaceBasis[1]);
      } else {
        vec38.copy(textureSpaceBasis[1], Vec3NegZ);
        vec38.cross(textureSpaceBasis[0], textureSpaceBasis[2], textureSpaceBasis[1]);
        vec38.cross(textureSpaceBasis[1], textureSpaceBasis[0], textureSpaceBasis[2]);
      }
      normToLength(textureSpaceBasis[0], halfWidth);
      normToLength(textureSpaceBasis[1], halfHeight);
      surfacePlane.projectToPlane(scratchVec3a4, pt);
      const overlayPoints = nArray(4, () => new MeshVertex());
      for (let i = 0; i < 4; i++) {
        const p = overlayPoints[i];
        const sx = 6 >>> i & 1;
        const sy = 12 >>> i & 1;
        vec3FromBasis2(p.position, scratchVec3a4, textureSpaceBasis[0], sx * 2 - 1, textureSpaceBasis[1], sy * 2 - 1);
        vec22.set(p.uv, sx, sy);
      }
      const surfaceTriArea2 = calcWedgeArea2(surfacePoints[0].position, surfacePoints[1].position, surfacePoints[2].position);
      for (let j0 = 0; j0 < surfacePoints.length; j0++) {
        const j1 = (j0 + 1) % surfacePoints.length, j2 = (j0 + 2) % surfacePoints.length;
        const p0 = surfacePoints[j0], p1 = surfacePoints[j1], p2 = surfacePoints[j2];
        clipOverlayPlane(overlayPoints, surfacePlane.n, p0, p1, p2);
      }
      if (overlayPoints.length < 3) {
        continue;
      }
      for (let j = 0; j < overlayPoints.length; j++) {
        const v = overlayPoints[j];
        calcLightmapUVFromBarycentrics(v, surfacePoints, surfaceTriArea2);
        vec38.copy(v.normal, surfacePlane.n);
        vec38.scaleAndAdd(v.position, v.position, v.normal, 0.1);
        bbox.unionPoint(v.position);
      }
      const baseVertex = vertex.length;
      vertex.push(...overlayPoints);
      const dstIndexOffs = indices.length;
      indices.length = indices.length + getTriangleIndexCountForTopologyIndexCount(2 /* TriFans */, overlayPoints.length);
      convertToTrianglesRange(indices, dstIndexOffs, 2 /* TriFans */, baseVertex, overlayPoints.length);
    }
    if (vertex.length === 0)
      continue;
    originFaceList.push(face);
    const lightmapPackerPageIndex = bspSurfaces[faceInfo.surfaceIndex].lightmapPackerPageIndex;
    surfaces.push({ vertex, indices, lightmapPackerPageIndex, originFaceList, bbox });
  }
  mergeOverlaySurfaces(surfaces);
  return { surfaces };
}
var BSPVisibility = class {
  constructor(buffer) {
    const view = buffer.createDataView();
    this.numclusters = view.getUint32(0, true);
    this.pvs = nArray(this.numclusters, () => new BitMap(this.numclusters));
    for (let i = 0; i < this.numclusters; i++) {
      const pvsofs = view.getUint32(4 + i * 8 + 0, true);
      const pasofs = view.getUint32(4 + i * 8 + 4, true);
      this.decodeClusterTable(this.pvs[i], view, pvsofs);
    }
  }
  decodeClusterTable(dst, view, offs) {
    if (offs === 0) {
      dst.fill(true);
      return;
    }
    dst.fill(false);
    let clusteridx = 0;
    while (clusteridx < this.numclusters) {
      const b = view.getUint8(offs++);
      if (b) {
        for (let i = 0; i < 8; i++)
          dst.setBit(clusteridx++, !!(b & 1 << i));
      } else {
        const c = view.getUint8(offs++);
        clusteridx += c * 8;
      }
    }
  }
};
function calcLightmapTexcoords(dst, uv, lightmapData, lightmapPage) {
  dst[0] = (uv[0] + lightmapData.pagePosX) / lightmapPage.width;
  dst[1] = (uv[1] + lightmapData.pagePosY) / lightmapPage.height;
}
var LightmapPackerPage = class {
  constructor(maxWidth, maxHeight) {
    this.maxWidth = maxWidth;
    this.maxHeight = maxHeight;
    this.width = 0;
    this.height = 0;
    assert(this.maxWidth <= 65535);
    this.skyline = new Uint16Array(this.maxHeight);
  }
  allocate(allocation) {
    const w = allocation.width, h = allocation.height;
    let bestY = -1, minX = this.maxWidth - w + 1;
    for (let y = 0; y < this.maxHeight - h; ) {
      const searchY = this.searchSkyline(y, h);
      if (this.skyline[searchY] < minX) {
        minX = this.skyline[searchY];
        bestY = y;
      }
      y = searchY + 1;
    }
    if (bestY < 0) {
      return false;
    }
    allocation.pagePosX = minX;
    allocation.pagePosY = bestY;
    for (let y = bestY; y < bestY + h; y++)
      this.skyline[y] = minX + w;
    this.width = Math.max(this.width, minX + w);
    this.height = Math.max(this.height, bestY + h);
    return true;
  }
  searchSkyline(startY, h) {
    let winnerY = -1, maxX = -1;
    for (let y = startY; y < startY + h; y++) {
      if (this.skyline[y] >= maxX) {
        winnerY = y;
        maxX = this.skyline[y];
      }
    }
    return winnerY;
  }
};
var LightmapPacker = class {
  constructor(pageWidth = 2048, pageHeight = 2048) {
    this.pageWidth = pageWidth;
    this.pageHeight = pageHeight;
    this.pages = [];
  }
  allocate(allocation) {
    for (let i = 0; i < this.pages.length; i++) {
      if (this.pages[i].allocate(allocation)) {
        allocation.pageIndex = i;
        return;
      }
    }
    const page = new LightmapPackerPage(this.pageWidth, this.pageHeight);
    this.pages.push(page);
    assert(page.allocate(allocation));
    allocation.pageIndex = this.pages.length - 1;
  }
};
function magicint(S) {
  const n0 = S.charCodeAt(0);
  const n1 = S.charCodeAt(1);
  const n2 = S.charCodeAt(2);
  const n3 = S.charCodeAt(3);
  return n0 << 24 | n1 << 16 | n2 << 8 | n3;
}
function decompressLZMA(compressedData, uncompressedSize) {
  const compressedView = compressedData.createDataView();
  assert(readString(compressedData, 0, 4) === "LZMA");
  const actualSize = compressedView.getUint32(4, true);
  assert(actualSize === uncompressedSize);
  const lzmaSize = compressedView.getUint32(8, true);
  assert(lzmaSize + 17 <= compressedData.byteLength);
  const lzmaProperties = decodeLZMAProperties(compressedData.slice(12));
  return decompress(compressedData.slice(17), lzmaProperties, actualSize);
}
var ResizableArrayBuffer = class {
  constructor(initialSize = 1024) {
    this.byteSize = 0;
    this.byteCapacity = initialSize;
    this.buffer = new ArrayBuffer(initialSize);
  }
  ensureSize(byteSize) {
    this.byteSize = byteSize;
    if (byteSize > this.byteCapacity) {
      this.byteCapacity = Math.max(byteSize, this.byteCapacity * 2);
      this.buffer = this.buffer.transfer(this.byteCapacity);
    }
  }
  addByteSize(byteSize) {
    this.ensureSize(this.byteSize + byteSize);
  }
  addUint32(count) {
    this.addByteSize(count << 2);
    return new Uint32Array(this.buffer);
  }
  addFloat32(count) {
    const offs = this.byteSize;
    this.addByteSize(count << 2);
    return new Float32Array(this.buffer, offs, count);
  }
  getAsUint32Array() {
    return new Uint32Array(this.buffer, 0, this.byteSize >>> 2);
  }
  getAsFloat32Array() {
    return new Float32Array(this.buffer, 0, this.byteSize >>> 2);
  }
  finalize() {
    return this.buffer.slice(0, this.byteSize);
  }
};
function readVec4(view, offs) {
  const x = view.getFloat32(offs + 0, true);
  const y = view.getFloat32(offs + 4, true);
  const z = view.getFloat32(offs + 8, true);
  const w = view.getFloat32(offs + 12, true);
  return vec44.fromValues(x, y, z, w);
}
function readPlane(view, offs) {
  const x = view.getFloat32(offs + 0, true);
  const y = view.getFloat32(offs + 4, true);
  const z = view.getFloat32(offs + 8, true);
  const d = view.getFloat32(offs + 12, true);
  return new Plane(x, y, z, -d);
}
var BSPFileVariant = /* @__PURE__ */ ((BSPFileVariant2) => {
  BSPFileVariant2[BSPFileVariant2["Default"] = 0] = "Default";
  BSPFileVariant2[BSPFileVariant2["Left4Dead2"] = 1] = "Left4Dead2";
  return BSPFileVariant2;
})(BSPFileVariant || {});
var scratchVec3a4 = vec38.create();
var scratchVec3b4 = vec38.create();
var scratchVec3c3 = vec38.create();
var BSPFile2 = class {
  constructor(buffer, mapname, variant = 0 /* Default */) {
    this.mapname = mapname;
    this.variant = variant;
    // For debugging.
    this.entities = [];
    this.surfaces = [];
    this.overlays = [];
    this.models = [];
    this.pakfile = null;
    this.nodelist = [];
    this.leaflist = [];
    this.cubemaps = [];
    this.worldlights = [];
    this.leafwaterdata = [];
    this.detailObjects = null;
    this.staticObjects = null;
    this.visibility = null;
    this.lightmapData = [];
    this.lightmapPacker = new LightmapPacker();
    assert(readString(buffer, 0, 4) === "VBSP");
    const view = buffer.createDataView();
    this.version = view.getUint32(4, true);
    assert(this.version === 19 || this.version === 20 || this.version === 21 || this.version === 22);
    function getLumpDataEx(lumpType) {
      const lumpsStart = 8;
      const idx = lumpsStart + lumpType * 16;
      let offs, size, version, uncompressedSize;
      if (variant === 0 /* Default */) {
        offs = view.getUint32(idx + 0, true);
        size = view.getUint32(idx + 4, true);
        version = view.getUint32(idx + 8, true);
        uncompressedSize = view.getUint32(idx + 12, true);
      } else if (variant === 1 /* Left4Dead2 */) {
        version = view.getUint32(idx + 0, true);
        offs = view.getUint32(idx + 4, true);
        size = view.getUint32(idx + 8, true);
        uncompressedSize = view.getUint32(idx + 12, true);
      } else {
        throw new Error("whoops");
      }
      if (uncompressedSize !== 0) {
        const compressedData = buffer.subarray(offs, size);
        const decompressed = decompressLZMA(compressedData, uncompressedSize);
        return [decompressed, version];
      } else {
        return [buffer.subarray(offs, size), version];
      }
    }
    function getLumpData(lumpType, expectedVersion = 0) {
      const [buffer2, version] = getLumpDataEx(lumpType);
      if (buffer2.byteLength !== 0)
        assert(version === expectedVersion);
      return buffer2;
    }
    let lighting = null;
    const preferHDR = true;
    if (preferHDR) {
      lighting = getLumpData(53 /* LIGHTING_HDR */, 1);
      this.usingHDR = true;
      if (lighting === null || lighting.byteLength === 0) {
        lighting = getLumpData(8 /* LIGHTING */, 1);
        this.usingHDR = false;
      }
    } else {
      lighting = getLumpData(8 /* LIGHTING */, 1);
      this.usingHDR = false;
      if (lighting === null || lighting.byteLength === 0) {
        lighting = getLumpData(53 /* LIGHTING_HDR */, 1);
        this.usingHDR = true;
      }
    }
    const visibilityData = getLumpData(4 /* VISIBILITY */);
    if (visibilityData.byteLength > 0)
      this.visibility = new BSPVisibility(visibilityData);
    const entitiesStr = decodeString(getLumpData(0 /* ENTITIES */));
    this.entities = parseEntitiesLump(entitiesStr);
    if (IS_DEVELOPMENT)
      this.entitiesStr = entitiesStr;
    const pakfileData = getLumpData(40 /* PAKFILE */);
    this.pakfile = parseZipFile(pakfileData);
    const nodes = getLumpData(5 /* NODES */).createDataView();
    const primindices = getLumpData(39 /* PRIMINDICES */).createTypedArray(Uint16Array);
    const primitives = getLumpData(37 /* PRIMITIVES */).createDataView();
    const vertexes = getLumpData(3 /* VERTEXES */).createTypedArray(Float32Array);
    const vertnormals = getLumpData(30 /* VERTNORMALS */).createTypedArray(Float32Array);
    const vertnormalindices = getLumpData(31 /* VERTNORMALINDICES */).createTypedArray(Uint16Array);
    const disp_verts = getLumpData(33 /* DISP_VERTS */).createTypedArray(Float32Array);
    const game_lump = getLumpData(35 /* GAME_LUMP */).createDataView();
    function getGameLumpData(magic) {
      const lumpCount = game_lump.getUint32(0, true);
      const needle = magicint(magic);
      let idx = 4;
      for (let i = 0; i < lumpCount; i++) {
        const lumpmagic = game_lump.getUint32(idx + 0, true);
        if (lumpmagic === needle) {
          let GameLumpFlags;
          ((GameLumpFlags2) => {
            GameLumpFlags2[GameLumpFlags2["COMPRESSED"] = 1] = "COMPRESSED";
          })(GameLumpFlags || (GameLumpFlags = {}));
          const flags = game_lump.getUint16(idx + 4, true);
          const version = game_lump.getUint16(idx + 6, true);
          const fileofs = game_lump.getUint32(idx + 8, true);
          const filelen = game_lump.getUint32(idx + 12, true);
          if (!!(flags & 1 /* COMPRESSED */)) {
            let compressedEnd;
            if (i + 1 < lumpCount)
              compressedEnd = game_lump.getUint32(idx + 16 + 8, true);
            else
              compressedEnd = game_lump.byteOffset + game_lump.byteLength;
            const compressed = buffer.slice(fileofs, compressedEnd);
            const lump = decompressLZMA(compressed, filelen);
            return [lump, version];
          } else {
            const lump = buffer.subarray(fileofs, filelen);
            return [lump, version];
          }
        }
        idx += 16;
      }
      return null;
    }
    const dprp = getGameLumpData("dprp");
    if (dprp !== null)
      this.detailObjects = deserializeGameLump_dprp(dprp[0], dprp[1]);
    const sprp = getGameLumpData("sprp");
    if (sprp !== null)
      this.staticObjects = deserializeGameLump_sprp(sprp[0], sprp[1], this.version);
    const cubemaps = getLumpData(42 /* CUBEMAPS */).createDataView();
    const cubemapHDRSuffix = this.usingHDR ? `.hdr` : ``;
    for (let idx = 0; idx < cubemaps.byteLength; idx += 16) {
      const posX = cubemaps.getInt32(idx + 0, true);
      const posY = cubemaps.getInt32(idx + 4, true);
      const posZ = cubemaps.getInt32(idx + 8, true);
      const pos = vec38.fromValues(posX, posY, posZ);
      const filename = `maps/${mapname}/c${posX}_${posY}_${posZ}${cubemapHDRSuffix}`;
      this.cubemaps.push({ pos, filename });
    }
    let worldlightsLump = null;
    let worldlightsVersion = 0;
    let worldlightsIsHDR = false;
    if (this.usingHDR) {
      [worldlightsLump, worldlightsVersion] = getLumpDataEx(54 /* WORLDLIGHTS_HDR */);
      worldlightsIsHDR = true;
    }
    if (worldlightsLump === null || worldlightsLump.byteLength === 0) {
      [worldlightsLump, worldlightsVersion] = getLumpDataEx(15 /* WORLDLIGHTS */);
      worldlightsIsHDR = false;
    }
    const worldlights = worldlightsLump.createDataView();
    for (let i = 0, idx = 0; idx < worldlights.byteLength; i++, idx += 88) {
      const posX = worldlights.getFloat32(idx + 0, true);
      const posY = worldlights.getFloat32(idx + 4, true);
      const posZ = worldlights.getFloat32(idx + 8, true);
      const intensityX = worldlights.getFloat32(idx + 12, true);
      const intensityY = worldlights.getFloat32(idx + 16, true);
      const intensityZ = worldlights.getFloat32(idx + 20, true);
      const normalX = worldlights.getFloat32(idx + 24, true);
      const normalY = worldlights.getFloat32(idx + 28, true);
      const normalZ = worldlights.getFloat32(idx + 32, true);
      let shadow_cast_offsetX = 0;
      let shadow_cast_offsetY = 0;
      let shadow_cast_offsetZ = 0;
      if (worldlightsVersion === 1) {
        shadow_cast_offsetX = worldlights.getFloat32(idx + 36, true);
        shadow_cast_offsetY = worldlights.getFloat32(idx + 40, true);
        shadow_cast_offsetZ = worldlights.getFloat32(idx + 44, true);
        idx += 12;
      }
      const cluster = worldlights.getUint32(idx + 36, true);
      const type = worldlights.getUint32(idx + 40, true);
      const style = worldlights.getUint32(idx + 44, true);
      const stopdot = worldlights.getFloat32(idx + 48, true);
      const stopdot2 = worldlights.getFloat32(idx + 52, true);
      let exponent = worldlights.getFloat32(idx + 56, true);
      let radius = worldlights.getFloat32(idx + 60, true);
      let constant_attn = worldlights.getFloat32(idx + 64, true);
      let linear_attn = worldlights.getFloat32(idx + 68, true);
      let quadratic_attn = worldlights.getFloat32(idx + 72, true);
      const flags = worldlights.getUint32(idx + 76, true);
      const texinfo2 = worldlights.getUint32(idx + 80, true);
      const owner = worldlights.getUint32(idx + 84, true);
      if (quadratic_attn === 0 && linear_attn === 0 && constant_attn === 0 && (type === 1 /* Point */ || type === 2 /* Spotlight */))
        quadratic_attn = 1;
      if (exponent === 0 && type === 1 /* Point */)
        exponent = 1;
      const pos = vec38.fromValues(posX, posY, posZ);
      const intensity = vec38.fromValues(intensityX, intensityY, intensityZ);
      const normal = vec38.fromValues(normalX, normalY, normalZ);
      const shadow_cast_offset = vec38.fromValues(shadow_cast_offsetX, shadow_cast_offsetY, shadow_cast_offsetZ);
      if (radius === 0) {
        if (quadratic_attn === 0 && linear_attn === 0) {
          radius = 2e3;
        } else if (quadratic_attn === 0) {
          const intensityScalar = vec38.length(intensity);
          const minLightValue = worldlightsIsHDR ? 0.015 : 0.03;
          radius = (intensityScalar / minLightValue - constant_attn) / linear_attn;
        } else {
          const intensityScalar = vec38.length(intensity);
          const minLightValue = worldlightsIsHDR ? 0.015 : 0.03;
          const a = quadratic_attn, b = linear_attn, c = constant_attn - intensityScalar / minLightValue;
          const rad = b ** 2 - 4 * a * c;
          if (rad > 0)
            radius = (-b + Math.sqrt(rad)) / (2 * a);
          else
            radius = 2e3;
        }
      }
      const distAttenuation = vec38.fromValues(constant_attn, linear_attn, quadratic_attn);
      this.worldlights.push({ pos, intensity, normal, type, radius, distAttenuation, exponent, stopdot, stopdot2, style, flags });
    }
    const texinfos = [];
    const texstrTable = getLumpData(44 /* TEXDATA_STRING_TABLE */).createTypedArray(Uint32Array);
    const texstrData = getLumpData(43 /* TEXDATA_STRING_DATA */);
    const texdata = getLumpData(2 /* TEXDATA */).createDataView();
    const texinfo = getLumpData(6 /* TEXINFO */).createDataView();
    const texinfoCount = texinfo.byteLength / 72;
    for (let i = 0; i < texinfoCount; i++) {
      const infoOffs = i * 72;
      const textureMappingS = readVec4(texinfo, infoOffs + 0);
      const textureMappingT = readVec4(texinfo, infoOffs + 16);
      const textureMapping = { s: textureMappingS, t: textureMappingT };
      const lightmapMappingS = readVec4(texinfo, infoOffs + 32);
      const lightmapMappingT = readVec4(texinfo, infoOffs + 48);
      const lightmapMapping = { s: lightmapMappingS, t: lightmapMappingT };
      const flags = texinfo.getUint32(infoOffs + 64, true);
      const texdataIdx = texinfo.getUint32(infoOffs + 68, true);
      const texdataOffs = texdataIdx * 32;
      const reflectivityR = texdata.getFloat32(texdataOffs + 0, true);
      const reflectivityG = texdata.getFloat32(texdataOffs + 4, true);
      const reflectivityB = texdata.getFloat32(texdataOffs + 8, true);
      const nameTableStringID = texdata.getUint32(texdataOffs + 12, true);
      const width = texdata.getUint32(texdataOffs + 16, true);
      const height = texdata.getUint32(texdataOffs + 20, true);
      const view_width = texdata.getUint32(texdataOffs + 24, true);
      const view_height = texdata.getUint32(texdataOffs + 28, true);
      const texName = readString(texstrData, texstrTable[nameTableStringID]).toLowerCase();
      texinfos.push({ textureMapping, lightmapMapping, flags, texName });
    }
    const planes = getLumpData(1 /* PLANES */).createDataView();
    for (let idx = 0; idx < nodes.byteLength; idx += 32) {
      const planenum = nodes.getUint32(idx + 0, true);
      const planeX = planes.getFloat32(planenum * 20 + 0, true);
      const planeY = planes.getFloat32(planenum * 20 + 4, true);
      const planeZ = planes.getFloat32(planenum * 20 + 8, true);
      const planeDist = planes.getFloat32(planenum * 20 + 12, true);
      const plane = new Plane(planeX, planeY, planeZ, -planeDist);
      const child0 = nodes.getInt32(idx + 4, true);
      const child1 = nodes.getInt32(idx + 8, true);
      const bboxMinX = nodes.getInt16(idx + 12, true);
      const bboxMinY = nodes.getInt16(idx + 14, true);
      const bboxMinZ = nodes.getInt16(idx + 16, true);
      const bboxMaxX = nodes.getInt16(idx + 18, true);
      const bboxMaxY = nodes.getInt16(idx + 20, true);
      const bboxMaxZ = nodes.getInt16(idx + 22, true);
      const bbox = new AABB(bboxMinX, bboxMinY, bboxMinZ, bboxMaxX, bboxMaxY, bboxMaxZ);
      const firstface = nodes.getUint16(idx + 24, true);
      const numfaces2 = nodes.getUint16(idx + 26, true);
      const area = nodes.getInt16(idx + 28, true);
      this.nodelist.push({ plane, child0, child1, bbox, area });
    }
    const edges = getLumpData(12 /* EDGES */).createTypedArray(Uint16Array);
    const surfedges = getLumpData(13 /* SURFEDGES */).createTypedArray(Int32Array);
    const vertindices = new Uint32Array(surfedges.length);
    for (let i = 0; i < surfedges.length; i++) {
      const surfedge = surfedges[i];
      if (surfedges[i] >= 0)
        vertindices[i] = edges[surfedge * 2 + 0];
      else
        vertindices[i] = edges[-surfedge * 2 + 1];
    }
    let facelist = null;
    if (this.usingHDR)
      facelist = getLumpData(58 /* FACES_HDR */, 1).createDataView();
    if (facelist === null || facelist.byteLength === 0)
      facelist = getLumpData(7 /* FACES */, 1).createDataView();
    const dispinfo = getLumpData(26 /* DISPINFO */).createDataView();
    const dispinfolist = [];
    for (let idx = 0; idx < dispinfo.byteLength; idx += 176) {
      const startPosX = dispinfo.getFloat32(idx + 0, true);
      const startPosY = dispinfo.getFloat32(idx + 4, true);
      const startPosZ = dispinfo.getFloat32(idx + 8, true);
      const startPos = vec38.fromValues(startPosX, startPosY, startPosZ);
      const m_iDispVertStart = dispinfo.getUint32(idx + 12, true);
      const m_iDispTriStart = dispinfo.getUint32(idx + 16, true);
      const power = dispinfo.getUint32(idx + 20, true);
      const minTess = dispinfo.getUint32(idx + 24, true);
      const smoothingAngle = dispinfo.getFloat32(idx + 28, true);
      const contents = dispinfo.getUint32(idx + 32, true);
      const mapFace = dispinfo.getUint16(idx + 36, true);
      const m_iLightmapAlphaStart = dispinfo.getUint32(idx + 38, true);
      const m_iLightmapSamplePositionStart = dispinfo.getUint32(idx + 42, true);
      const sideLength = (1 << power) + 1;
      const vertexCount = sideLength ** 2;
      dispinfolist.push({ startPos, dispVertStart: m_iDispVertStart, power, sideLength, vertexCount });
    }
    const leafwaterdata = getLumpData(36 /* LEAFWATERDATA */).createDataView();
    for (let idx = 0; idx < leafwaterdata.byteLength; idx += 12) {
      const surfaceZ = leafwaterdata.getFloat32(idx + 0, true);
      const minZ = leafwaterdata.getFloat32(idx + 4, true);
      const surfaceTexInfoID = leafwaterdata.getUint16(idx + 8, true);
      const surfaceMaterialName = texinfos[surfaceTexInfoID].texName;
      this.leafwaterdata.push({ surfaceZ, minZ, surfaceMaterialName });
    }
    const models = getLumpData(14 /* MODELS */).createDataView();
    const faceToModelIdx = [];
    for (let idx = 0; idx < models.byteLength; idx += 48) {
      const minX = models.getFloat32(idx + 0, true);
      const minY = models.getFloat32(idx + 4, true);
      const minZ = models.getFloat32(idx + 8, true);
      const maxX = models.getFloat32(idx + 12, true);
      const maxY = models.getFloat32(idx + 16, true);
      const maxZ = models.getFloat32(idx + 20, true);
      const bbox = new AABB(minX, minY, minZ, maxX, maxY, maxZ);
      const originX = models.getFloat32(idx + 24, true);
      const originY = models.getFloat32(idx + 28, true);
      const originZ = models.getFloat32(idx + 32, true);
      const headnode = models.getUint32(idx + 36, true);
      const firstface = models.getUint32(idx + 40, true);
      const numfaces2 = models.getUint32(idx + 44, true);
      const modelIndex = this.models.length;
      for (let i = firstface; i < firstface + numfaces2; i++)
        faceToModelIdx[i] = modelIndex;
      this.models.push({ bbox, headnode, surfaces: [] });
    }
    const faces = [];
    let numfaces = 0;
    let vertnormalIdx = 0;
    for (let i = 0, idx = 0; idx < facelist.byteLength; i++, idx += 56, numfaces++) {
      const numedges = facelist.getUint16(idx + 8, true);
      const texinfo2 = facelist.getUint16(idx + 10, true);
      const tex = texinfos[texinfo2];
      const vertnormalBase = vertnormalIdx;
      vertnormalIdx += numedges;
      if (!!(tex.flags & (4 /* SKY */ | 2 /* SKY2D */)))
        continue;
      const lightofs = facelist.getInt32(idx + 20, true);
      const m_LightmapTextureSizeInLuxels = nArray(2, (i2) => facelist.getUint32(idx + 36 + i2 * 4, true));
      const styles = [];
      for (let j = 0; j < 4; j++) {
        const style = facelist.getUint8(idx + 16 + j);
        if (style === 255)
          break;
        styles.push(style);
      }
      const width = m_LightmapTextureSizeInLuxels[0] + 1, height = m_LightmapTextureSizeInLuxels[1] + 1;
      const hasBumpmapSamples = !!(tex.flags & 2048 /* BUMPLIGHT */);
      const srcNumLightmaps = hasBumpmapSamples ? 4 : 1;
      const srcLightmapSize = styles.length * (width * height * srcNumLightmaps * 4);
      let samples = null;
      if (lightofs !== -1)
        samples = lighting.subarray(lightofs, srcLightmapSize).createTypedArray(Uint8Array);
      const lightmapData = {
        faceIndex: i,
        width,
        height,
        styles,
        samples,
        hasBumpmapSamples,
        pageIndex: -1,
        pagePosX: -1,
        pagePosY: -1
      };
      this.lightmapPacker.allocate(lightmapData);
      this.lightmapData[i] = lightmapData;
      faces.push({ index: i, texinfo: texinfo2, vertnormalBase });
    }
    const [leafsLump, leafsVersion] = getLumpDataEx(10 /* LEAFS */);
    const leafs = leafsLump.createDataView();
    let leafambientindex = null;
    if (this.usingHDR)
      leafambientindex = getLumpData(51 /* LEAF_AMBIENT_INDEX_HDR */).createDataView();
    if (leafambientindex === null || leafambientindex.byteLength === 0)
      leafambientindex = getLumpData(52 /* LEAF_AMBIENT_INDEX */).createDataView();
    let leafambientlightingLump = null;
    let leafambientlightingVersion = 0;
    if (this.usingHDR)
      [leafambientlightingLump, leafambientlightingVersion] = getLumpDataEx(55 /* LEAF_AMBIENT_LIGHTING_HDR */);
    if (leafambientlightingLump === null || leafambientlightingLump.byteLength === 0)
      [leafambientlightingLump, leafambientlightingVersion] = getLumpDataEx(56 /* LEAF_AMBIENT_LIGHTING */);
    const leafambientlighting = leafambientlightingLump.createDataView();
    const leaffacelist = getLumpData(16 /* LEAFFACES */).createTypedArray(Uint16Array);
    for (let i = 0, idx = 0; idx < leafs.byteLength; i++) {
      const contents = leafs.getUint32(idx + 0, true);
      const cluster = leafs.getUint16(idx + 4, true);
      const areaAndFlags = leafs.getUint16(idx + 6, true);
      const area = areaAndFlags & 511;
      const flags = areaAndFlags >>> 9 & 127;
      const bboxMinX = leafs.getInt16(idx + 8, true);
      const bboxMinY = leafs.getInt16(idx + 10, true);
      const bboxMinZ = leafs.getInt16(idx + 12, true);
      const bboxMaxX = leafs.getInt16(idx + 14, true);
      const bboxMaxY = leafs.getInt16(idx + 16, true);
      const bboxMaxZ = leafs.getInt16(idx + 18, true);
      const bbox = new AABB(bboxMinX, bboxMinY, bboxMinZ, bboxMaxX, bboxMaxY, bboxMaxZ);
      const firstleafface = leafs.getUint16(idx + 20, true);
      const numleaffaces = leafs.getUint16(idx + 22, true);
      const firstleafbrush = leafs.getUint16(idx + 24, true);
      const numleafbrushes = leafs.getUint16(idx + 26, true);
      const leafwaterdata2 = leafs.getInt16(idx + 28, true);
      const leafindex = this.leaflist.length;
      idx += 30;
      const ambientLightSamples = [];
      if (leafsVersion === 0) {
        const ambientCube = [];
        for (let j = 0; j < 6; j++) {
          const exp = leafs.getUint8(idx + 3);
          const r = unpackColorRGBExp32(leafs.getUint8(idx + 0), exp) * 255;
          const g = unpackColorRGBExp32(leafs.getUint8(idx + 1), exp) * 255;
          const b = unpackColorRGBExp32(leafs.getUint8(idx + 2), exp) * 255;
          ambientCube.push(colorNewFromRGBA(r, g, b));
          idx += 4;
        }
        const x = lerp(bboxMinX, bboxMaxX, 0.5);
        const y = lerp(bboxMinY, bboxMaxY, 0.5);
        const z = lerp(bboxMinZ, bboxMaxZ, 0.5);
        const pos = vec38.fromValues(x, y, z);
        ambientLightSamples.push({ ambientCube, pos });
        idx += 2;
      } else if (leafambientindex.byteLength === 0) {
        assert(leafambientlighting.byteLength !== 0);
        assert(leafambientlightingVersion !== 1);
        const ambientCube = [];
        for (let j = 0; j < 6; j++) {
          const ambientSampleColorIdx = (i * 6 + j) * 4;
          const exp = leafambientlighting.getUint8(ambientSampleColorIdx + 3);
          const r = unpackColorRGBExp32(leafambientlighting.getUint8(ambientSampleColorIdx + 0), exp) * 255;
          const g = unpackColorRGBExp32(leafambientlighting.getUint8(ambientSampleColorIdx + 1), exp) * 255;
          const b = unpackColorRGBExp32(leafambientlighting.getUint8(ambientSampleColorIdx + 2), exp) * 255;
          ambientCube.push(colorNewFromRGBA(r, g, b));
        }
        const x = lerp(bboxMinX, bboxMaxX, 0.5);
        const y = lerp(bboxMinY, bboxMaxY, 0.5);
        const z = lerp(bboxMinZ, bboxMaxZ, 0.5);
        const pos = vec38.fromValues(x, y, z);
        ambientLightSamples.push({ ambientCube, pos });
        idx += 2;
      } else {
        assert(leafambientlightingVersion === 1);
        const ambientSampleCount = leafambientindex.getUint16(leafindex * 4 + 0, true);
        const firstAmbientSample = leafambientindex.getUint16(leafindex * 4 + 2, true);
        for (let i2 = 0; i2 < ambientSampleCount; i2++) {
          const ambientSampleOffs = (firstAmbientSample + i2) * 28;
          const ambientCube = [];
          let ambientSampleColorIdx = ambientSampleOffs;
          for (let j = 0; j < 6; j++) {
            const exp = leafambientlighting.getUint8(ambientSampleColorIdx + 3);
            const r = unpackColorRGBExp32(leafambientlighting.getUint8(ambientSampleColorIdx + 0), exp) * 255;
            const g = unpackColorRGBExp32(leafambientlighting.getUint8(ambientSampleColorIdx + 1), exp) * 255;
            const b = unpackColorRGBExp32(leafambientlighting.getUint8(ambientSampleColorIdx + 2), exp) * 255;
            ambientCube.push(colorNewFromRGBA(r, g, b));
            ambientSampleColorIdx += 4;
          }
          const xf = leafambientlighting.getUint8(ambientSampleOffs + 24) / 255;
          const yf = leafambientlighting.getUint8(ambientSampleOffs + 25) / 255;
          const zf = leafambientlighting.getUint8(ambientSampleOffs + 26) / 255;
          const x = lerp(bboxMinX, bboxMaxX, xf);
          const y = lerp(bboxMinY, bboxMaxY, yf);
          const z = lerp(bboxMinZ, bboxMaxZ, zf);
          const pos = vec38.fromValues(x, y, z);
          ambientLightSamples.push({ ambientCube, pos });
        }
        idx += 2;
      }
      const leafFaces = leaffacelist.subarray(firstleafface, firstleafface + numleaffaces);
      this.leaflist.push({
        bbox,
        cluster,
        area,
        ambientLightSamples,
        faces: Array.from(leafFaces),
        leafwaterdata: leafwaterdata2,
        contents
      });
    }
    faces.sort((a, b) => texinfos[a.texinfo].texName.localeCompare(texinfos[b.texinfo].texName));
    this.faceInfos = nArray(numfaces, () => new BSPFaceInfo());
    const vertexBuffer = new ResizableArrayBuffer();
    const indexBuffer = new ResizableArrayBuffer();
    const scratchTangentS = vec38.create();
    const scratchTangentT = vec38.create();
    const addVertexDataToBuffer = (vertex, tex, center, tangentW) => {
      const vertexData = vertexBuffer.addFloat32(vertex.length * VERTEX_SIZE);
      let dstOffsVertex = 0;
      for (let j = 0; j < vertex.length; j++) {
        const v = vertex[j];
        if (center !== null)
          vec38.scaleAndAdd(center, center, v.position, 1 / vertex.length);
        if (!!(tex.flags & 1024 /* NOLIGHT */)) {
          v.lightmapUV[0] = 0.5;
          v.lightmapUV[1] = 0.5;
        }
        dstOffsVertex += packVertexInBuffer(vertexData, dstOffsVertex, v, scratchTangentT, tangentW);
      }
    };
    let dstOffsIndex = 0;
    let dstIndexBase = 0;
    for (let i = 0; i < faces.length; i++) {
      const face = faces[i];
      const tex = texinfos[face.texinfo];
      const texName = tex.texName;
      const isTranslucent = !!(tex.flags & 16 /* TRANS */);
      const center = isTranslucent ? vec38.create() : null;
      let mergeSurface = null;
      if (i > 0) {
        const prevFace = faces[i - 1];
        let canMerge = true;
        if (isTranslucent)
          canMerge = false;
        else if (texinfos[prevFace.texinfo].texName !== texName)
          canMerge = false;
        else if (this.lightmapData[prevFace.index].pageIndex !== this.lightmapData[face.index].pageIndex)
          canMerge = false;
        else if (faceToModelIdx[prevFace.index] !== faceToModelIdx[face.index])
          canMerge = false;
        if (canMerge)
          mergeSurface = this.surfaces[this.surfaces.length - 1];
      }
      const idx = face.index * 56;
      const planenum = facelist.getUint16(idx + 0, true);
      const side = facelist.getUint8(idx + 2);
      const onNode = !!facelist.getUint8(idx + 3);
      const firstedge = facelist.getUint32(idx + 4, true);
      const numedges = facelist.getUint16(idx + 8, true);
      const dispinfo2 = facelist.getInt16(idx + 12, true);
      const surfaceFogVolumeID = facelist.getUint16(idx + 14, true);
      const area = facelist.getFloat32(idx + 24, true);
      const m_LightmapTextureMinsInLuxels = nArray(2, (i2) => facelist.getInt32(idx + 28 + i2 * 4, true));
      const m_LightmapTextureSizeInLuxels = nArray(2, (i2) => facelist.getUint32(idx + 36 + i2 * 4, true));
      const origFace = facelist.getUint32(idx + 44, true);
      const m_NumPrimsRaw = facelist.getUint16(idx + 48, true);
      const m_NumPrims = m_NumPrimsRaw & 32767;
      const firstPrimID = facelist.getUint16(idx + 50, true);
      const smoothingGroups = facelist.getUint32(idx + 52, true);
      vec38.set(scratchTangentS, tex.textureMapping.s[0], tex.textureMapping.s[1], tex.textureMapping.s[2]);
      vec38.normalize(scratchTangentS, scratchTangentS);
      vec38.set(scratchTangentT, tex.textureMapping.t[0], tex.textureMapping.t[1], tex.textureMapping.t[2]);
      vec38.normalize(scratchTangentT, scratchTangentT);
      const scratchNormal = scratchTangentS;
      vec38.cross(scratchNormal, scratchTangentS, scratchTangentT);
      const plane = readPlane(planes, planenum * 20);
      const tangentSSign = vec38.dot(plane.n, scratchNormal) > 0 ? -1 : 1;
      const lightmapData = this.lightmapData[face.index];
      const lightmapPackerPageIndex = lightmapData.pageIndex;
      const lightmapPage = this.lightmapPacker.pages[lightmapData.pageIndex];
      const tangentW = tangentSSign;
      const wantsTexCoord0Scale = true;
      const faceInfo = this.faceInfos[face.index];
      faceInfo.texinfo = texinfos[face.texinfo];
      faceInfo.startIndex = dstOffsIndex;
      faceInfo.plane = plane;
      let indexCount = 0;
      let vertexCount = 0;
      let bbox;
      if (dispinfo2 >= 0) {
        const disp = dispinfolist[dispinfo2];
        assert(numedges === 4);
        let corners = [];
        let startDist = Infinity;
        let startCorner = -1;
        for (let j = 0; j < 4; j++) {
          const vertIndex = vertindices[firstedge + j];
          const corner = vec38.fromValues(vertexes[vertIndex * 3 + 0], vertexes[vertIndex * 3 + 1], vertexes[vertIndex * 3 + 2]);
          corners.push(corner);
          const dist = vec38.dist(corner, disp.startPos);
          if (dist < startDist) {
            startCorner = j;
            startDist = dist;
          }
        }
        assert(startCorner >= 0);
        if (startCorner !== 0)
          corners = corners.slice(startCorner).concat(corners.slice(0, startCorner));
        const result = buildDisplacement(disp, corners, disp_verts, tex.textureMapping);
        bbox = result.bbox;
        faceInfo.bbox = result.bbox;
        for (let j = 0; j < result.vertex.length; j++) {
          const v = result.vertex[j];
          v.lightmapUV[0] = v.lightmapUV[0] * m_LightmapTextureSizeInLuxels[0] + 0.5;
          v.lightmapUV[1] = v.lightmapUV[1] * m_LightmapTextureSizeInLuxels[1] + 0.5;
          calcLightmapTexcoords(v.lightmapUV, v.lightmapUV, lightmapData, lightmapPage);
        }
        addVertexDataToBuffer(result.vertex, tex, center, tangentW);
        const indexData = indexBuffer.addUint32((disp.sideLength - 1) ** 2 * 6);
        for (let y = 0; y < disp.sideLength - 1; y++) {
          for (let x = 0; x < disp.sideLength - 1; x++) {
            const base = dstIndexBase + y * disp.sideLength + x;
            indexData[dstOffsIndex + indexCount++] = base;
            indexData[dstOffsIndex + indexCount++] = base + disp.sideLength;
            indexData[dstOffsIndex + indexCount++] = base + disp.sideLength + 1;
            indexData[dstOffsIndex + indexCount++] = base;
            indexData[dstOffsIndex + indexCount++] = base + disp.sideLength + 1;
            indexData[dstOffsIndex + indexCount++] = base + 1;
          }
        }
        assert(indexCount === (disp.sideLength - 1) ** 2 * 6);
        vertexCount = disp.vertexCount;
      } else {
        bbox = new AABB();
        const vertex = nArray(numedges, () => new MeshVertex());
        for (let j = 0; j < numedges; j++) {
          const v = vertex[j];
          const vertIndex = vertindices[firstedge + j];
          v.position[0] = vertexes[vertIndex * 3 + 0];
          v.position[1] = vertexes[vertIndex * 3 + 1];
          v.position[2] = vertexes[vertIndex * 3 + 2];
          bbox.unionPoint(v.position);
          const vertnormalBase = face.vertnormalBase;
          const normIndex = vertnormalindices[vertnormalBase + j];
          v.normal[0] = vertnormals[normIndex * 3 + 0];
          v.normal[1] = vertnormals[normIndex * 3 + 1];
          v.normal[2] = vertnormals[normIndex * 3 + 2];
          v.alpha = 0;
          calcTexCoord(v.uv, v.position, tex.textureMapping);
          calcTexCoord(v.lightmapUV, v.position, tex.lightmapMapping);
          v.lightmapUV[0] += 0.5 - m_LightmapTextureMinsInLuxels[0];
          v.lightmapUV[1] += 0.5 - m_LightmapTextureMinsInLuxels[1];
          calcLightmapTexcoords(v.lightmapUV, v.lightmapUV, lightmapData, lightmapPage);
        }
        addVertexDataToBuffer(vertex, tex, center, tangentW);
        indexCount = getTriangleIndexCountForTopologyIndexCount(2 /* TriFans */, numedges);
        const indexData = indexBuffer.addUint32(indexCount);
        if (m_NumPrims !== 0) {
          let primType, primFirstIndex, primIndexCount, primFirstVert, primVertCount;
          if (this.version === 22) {
            const primOffs = firstPrimID * 16;
            primType = primitives.getUint8(primOffs + 0);
            primFirstIndex = primitives.getUint32(primOffs + 4, true);
            primIndexCount = primitives.getUint32(primOffs + 8, true);
            primFirstVert = primitives.getUint16(primOffs + 12, true);
            primVertCount = primitives.getUint16(primOffs + 14, true);
          } else {
            const primOffs = firstPrimID * 10;
            primType = primitives.getUint8(primOffs + 0);
            primFirstIndex = primitives.getUint16(primOffs + 2, true);
            primIndexCount = primitives.getUint16(primOffs + 4, true);
            primFirstVert = primitives.getUint16(primOffs + 6, true);
            primVertCount = primitives.getUint16(primOffs + 8, true);
          }
          if (primVertCount !== 0) {
            continue;
          }
          assert(m_NumPrims === 1);
          assert(primIndexCount === indexCount);
          assert(
            primType === 0
            /* PRIM_TRILIST */
          );
          for (let k = 0; k < indexCount; k++)
            indexData[dstOffsIndex + k] = dstIndexBase + primindices[primFirstIndex + k];
        } else {
          convertToTrianglesRange(indexData, dstOffsIndex, 2 /* TriFans */, dstIndexBase, numedges);
        }
        vertexCount = numedges;
      }
      let surface = mergeSurface;
      if (surface === null) {
        surface = { texName, startIndex: dstOffsIndex, indexCount: 0, center, wantsTexCoord0Scale, lightmapPackerPageIndex, faceList: [], bbox };
        this.surfaces.push(surface);
      } else {
        surface.bbox.union(surface.bbox, bbox);
      }
      surface.indexCount += indexCount;
      surface.faceList.push(face.index);
      dstOffsIndex += indexCount;
      dstIndexBase += vertexCount;
      faceInfo.endIndex = dstOffsIndex;
      const surfaceIndex = this.surfaces.length - 1;
      faceInfo.surfaceIndex = surfaceIndex;
      const model = this.models[faceToModelIdx[face.index]];
      ensureInList(model.surfaces, surfaceIndex);
      if (dispinfo2 >= 0) {
        this.queryAABB(surface.bbox, (leaf) => {
          ensureInList(leaf.faces, face.index);
          return true;
        });
      }
    }
    const overlays = getLumpData(45 /* OVERLAYS */).createDataView();
    for (let i = 0, idx = 0; idx < overlays.byteLength; i++) {
      const nId = overlays.getUint32(idx + 0, true);
      const nTexinfo = overlays.getUint16(idx + 4, true);
      const m_nFaceCountAndRenderOrder = overlays.getUint16(idx + 6, true);
      const m_nFaceCount = m_nFaceCountAndRenderOrder & 16383;
      const m_nRenderOrder = m_nFaceCountAndRenderOrder >>> 14;
      idx += 8;
      const overlayInfo = new OverlayInfo();
      overlayInfo.faces = nArray(m_nFaceCount, (i2) => overlays.getInt32(idx + 4 * i2, true));
      idx += 256;
      overlayInfo.u0 = overlays.getFloat32(idx + 0, true);
      overlayInfo.u1 = overlays.getFloat32(idx + 4, true);
      overlayInfo.v0 = overlays.getFloat32(idx + 8, true);
      overlayInfo.v1 = overlays.getFloat32(idx + 12, true);
      const vecUVPoint0X = overlays.getFloat32(idx + 16, true);
      const vecUVPoint0Y = overlays.getFloat32(idx + 20, true);
      const vecUVPoint0Z = overlays.getFloat32(idx + 24, true);
      const vecUVPoint1X = overlays.getFloat32(idx + 28, true);
      const vecUVPoint1Y = overlays.getFloat32(idx + 32, true);
      const vecUVPoint1Z = overlays.getFloat32(idx + 36, true);
      const vecUVPoint2X = overlays.getFloat32(idx + 40, true);
      const vecUVPoint2Y = overlays.getFloat32(idx + 44, true);
      const vecUVPoint2Z = overlays.getFloat32(idx + 48, true);
      const vecUVPoint3X = overlays.getFloat32(idx + 52, true);
      const vecUVPoint3Y = overlays.getFloat32(idx + 56, true);
      const vecUVPoint3Z = overlays.getFloat32(idx + 60, true);
      idx += 64;
      overlayInfo.origin[0] = overlays.getFloat32(idx + 0, true);
      overlayInfo.origin[1] = overlays.getFloat32(idx + 4, true);
      overlayInfo.origin[2] = overlays.getFloat32(idx + 8, true);
      idx += 12;
      overlayInfo.normal[0] = overlays.getFloat32(idx + 0, true);
      overlayInfo.normal[1] = overlays.getFloat32(idx + 4, true);
      overlayInfo.normal[2] = overlays.getFloat32(idx + 8, true);
      idx += 12;
      vec38.set(overlayInfo.basis[0], vecUVPoint0Z, vecUVPoint1Z, vecUVPoint2Z);
      vec38.cross(overlayInfo.basis[1], overlayInfo.normal, overlayInfo.basis[0]);
      if (vecUVPoint3Z === 1)
        vec38.negate(overlayInfo.basis[1], overlayInfo.basis[1]);
      vec22.set(overlayInfo.planePoints[0], vecUVPoint0X, vecUVPoint0Y);
      vec22.set(overlayInfo.planePoints[1], vecUVPoint1X, vecUVPoint1Y);
      vec22.set(overlayInfo.planePoints[2], vecUVPoint2X, vecUVPoint2Y);
      vec22.set(overlayInfo.planePoints[3], vecUVPoint3X, vecUVPoint3Y);
      const center = vec38.create();
      const tex = texinfos[nTexinfo];
      const surfaceIndexes = [];
      const overlayResult = buildOverlay(overlayInfo, this.faceInfos, this.surfaces, indexBuffer.getAsUint32Array(), vertexBuffer.getAsFloat32Array());
      for (let j = 0; j < overlayResult.surfaces.length; j++) {
        const overlaySurface = overlayResult.surfaces[j];
        const tangentW = 1;
        addVertexDataToBuffer(overlaySurface.vertex, tex, center, tangentW);
        const vertexCount = overlaySurface.vertex.length;
        const indexCount = overlaySurface.indices.length;
        const startIndex = dstOffsIndex;
        const indexData = indexBuffer.addUint32(overlaySurface.indices.length);
        for (let n = 0; n < overlaySurface.indices.length; n++)
          indexData[dstOffsIndex++] = dstIndexBase + overlaySurface.indices[n];
        dstIndexBase += vertexCount;
        const texName = tex.texName;
        const surface = { texName, startIndex, indexCount, center, wantsTexCoord0Scale: false, lightmapPackerPageIndex: 0, faceList: [], bbox: overlaySurface.bbox };
        const surfaceIndex = this.surfaces.push(surface) - 1;
        this.models[0].surfaces.push(surfaceIndex);
        surfaceIndexes.push(surfaceIndex);
        for (let k = 0; k < overlaySurface.originFaceList.length; k++) {
          const faceInfo = this.faceInfos[overlaySurface.originFaceList[k]];
          faceInfo.overlaySurfaces.push(surfaceIndex);
        }
      }
      this.overlays.push({ surfaceIndexes });
    }
    this.vertexData = vertexBuffer.finalize();
    this.indexData = indexBuffer.finalize();
  }
  findLeafWaterForPointR(p, liveLeafSet, nodeid) {
    if (nodeid < 0) {
      const leafidx = -nodeid - 1;
      if (liveLeafSet.has(leafidx)) {
        const leaf = this.leaflist[leafidx];
        if (leaf.leafwaterdata !== -1)
          return this.leafwaterdata[leaf.leafwaterdata];
      }
      return null;
    }
    const node = this.nodelist[nodeid];
    const dot = node.plane.distanceVec3(p);
    const check1 = dot >= 0 ? node.child0 : node.child1;
    const check2 = dot >= 0 ? node.child1 : node.child0;
    const w1 = this.findLeafWaterForPointR(p, liveLeafSet, check1);
    if (w1 !== null)
      return w1;
    const w2 = this.findLeafWaterForPointR(p, liveLeafSet, check2);
    if (w2 !== null)
      return w2;
    return null;
  }
  findLeafWaterForPoint(p, liveLeafSet) {
    if (this.leafwaterdata.length === 0)
      return null;
    return this.findLeafWaterForPointR(p, liveLeafSet, 0);
  }
  queryPoint(p, nodeid = 0) {
    if (nodeid < 0) {
      return this.leaflist[-nodeid - 1];
    } else {
      const node = this.nodelist[nodeid];
      const dot = node.plane.distanceVec3(p);
      return this.queryPoint(p, dot >= 0 ? node.child0 : node.child1);
    }
  }
  queryAABB(aabb, callback, nodeid = 0) {
    if (nodeid < 0) {
      const leafidx = -nodeid - 1;
      return callback(this.leaflist[leafidx], leafidx);
    } else {
      const node = this.nodelist[nodeid];
      if (!AABB.intersect(node.bbox, aabb))
        return true;
      const plane = node.plane;
      const aabbMin = scratchVec3a4;
      const aabbMax = scratchVec3b4;
      for (let i = 0; i < 3; i++) {
        if (plane.n[i] >= 0) {
          aabbMin[i] = aabb.min[i];
          aabbMax[i] = aabb.max[i];
        } else {
          aabbMin[i] = aabb.max[i];
          aabbMax[i] = aabb.min[i];
        }
      }
      if (plane.distanceVec3(aabbMax) < 0) {
        return this.queryAABB(aabb, callback, node.child1);
      } else if (plane.distanceVec3(aabbMin) > 0) {
        return this.queryAABB(aabb, callback, node.child0);
      } else {
        return this.queryAABB(aabb, callback, node.child0) && this.queryAABB(aabb, callback, node.child1);
      }
    }
  }
  buildDecal(pt, halfWidth, halfHeight) {
    const aabb = new AABB();
    const size = Math.max(halfWidth, halfHeight);
    vec3SetAll(scratchVec3a4, size);
    aabb.setFromCenterAndHalfExtents(pt, scratchVec3a4);
    const faces = /* @__PURE__ */ new Set();
    this.queryAABB(aabb, (leaf) => {
      for (let i = 0; i < leaf.faces.length; i++) {
        const face = leaf.faces[i];
        const faceInfo = this.faceInfos[face];
        if (faceInfo.texinfo === null || faceInfo.texinfo.flags & 8192 /* NODECALS */)
          continue;
        faces.add(face);
      }
      return true;
    });
    const overlayResult = buildDecal(pt, halfWidth, halfHeight, aabb, faces, this.faceInfos, this.surfaces, new Uint32Array(this.indexData), new Float32Array(this.vertexData));
    const vertexDataArray = new ResizableArrayBuffer();
    const indexDataArray = new ResizableArrayBuffer();
    const surfaces = [];
    let dstOffsIndex = 0;
    for (let i = 0; i < overlayResult.surfaces.length; i++) {
      const surface = overlayResult.surfaces[i];
      const dstVertex = vertexDataArray.addFloat32(surface.vertex.length * VERTEX_SIZE);
      let dstOffsVertex = 0;
      for (let j = 0; j < surface.vertex.length; j++)
        dstOffsVertex += packVertexInBuffer(dstVertex, dstOffsVertex, surface.vertex[j], Vec3UnitX, 1);
      const startIndex = dstOffsIndex, indexCount = surface.indices.length;
      const lightmapPackerPageIndex = surface.lightmapPackerPageIndex;
      const bbox = surface.bbox;
      const dstIndex = indexDataArray.addUint32(indexCount);
      dstIndex.set(surface.indices, dstOffsIndex);
      dstOffsIndex += indexCount;
      surfaces.push({ startIndex, indexCount, lightmapPackerPageIndex, bbox });
    }
    return { vertexData: vertexDataArray.finalize(), indexData: indexDataArray.finalize(), surfaces };
  }
  destroy() {
  }
};
function parseEntitiesLump(str) {
  const p = new ValveKeyValueParser(str);
  const entities = [];
  while (p.hastok()) {
    entities.push(pairs2obj(p.unit()));
    p.skipwhite();
  }
  return entities;
}

// third_party/noclip-source-engine/src/SourceEngine/VPK.ts
function parseVPKDirectory(buffer) {
  const view = buffer.createDataView();
  assert(view.getUint32(0, true) === 1437209140);
  const version = view.getUint32(4, true);
  const directorySize = view.getUint32(8, true);
  let idx;
  if (version === 1) {
    idx = 12;
  } else if (version === 2) {
    const embeddedChunkSize = view.getUint32(12, true);
    assert(embeddedChunkSize === 0);
    const chunkHashesSize = view.getUint32(16, true);
    const selfHashesSize = view.getUint32(20, true);
    const signatureSize = view.getUint32(24, true);
    idx = 28;
  } else {
    throw new Error("whoops");
  }
  let maxPackFile = 0;
  const entries = /* @__PURE__ */ new Map();
  while (true) {
    const ext = readString(buffer, idx);
    idx += ext.length + 1;
    if (ext.length === 0)
      break;
    while (true) {
      const dir = readString(buffer, idx);
      idx += dir.length + 1;
      if (dir.length === 0)
        break;
      while (true) {
        const filename = readString(buffer, idx);
        idx += filename.length + 1;
        if (filename.length === 0)
          break;
        const dirPrefix = dir === "" || dir === " " ? "" : `${dir}/`;
        const path = `${dirPrefix}${filename}.${ext}`;
        const crc = view.getUint32(idx, true);
        idx += 4;
        const metadataSize = view.getUint16(idx, true);
        idx += 2;
        const chunks = [];
        while (true) {
          const packFileIdx = view.getUint16(idx + 0, true);
          idx += 2;
          if (packFileIdx === 65535)
            break;
          if (packFileIdx !== 2047)
            maxPackFile = Math.max(maxPackFile, packFileIdx);
          const chunkOffset = view.getUint32(idx + 0, true);
          const chunkSize = view.getUint32(idx + 4, true);
          idx += 8;
          if (chunkSize === 0)
            continue;
          chunks.push({ packFileIdx, chunkOffset, chunkSize });
        }
        const metadataChunk = metadataSize !== 0 ? buffer.subarray(idx, metadataSize) : null;
        idx += metadataSize;
        entries.set(path, { crc, path, chunks, metadataChunk });
      }
    }
  }
  return { entries, maxPackFile };
}
var VPKMount = class {
  constructor(basePath, dir) {
    this.basePath = basePath;
    this.dir = dir;
    this.fileDataPromise = /* @__PURE__ */ new Map();
  }
  fetchChunk(dataFetcher, chunk, abortedCallback, debugName) {
    const packFileIdx = chunk.packFileIdx, rangeStart = chunk.chunkOffset, rangeSize = chunk.chunkSize;
    return dataFetcher.fetchData(`${this.basePath}_${leftPad("" + packFileIdx, 3, "0")}.vpk`, { debugName, rangeStart, rangeSize, abortedCallback });
  }
  findEntry(path) {
    return nullify(this.dir.entries.get(path));
  }
  async fetchFileDataInternal(dataFetcher, entry, abortedCallback) {
    const promises = [];
    let size = 0;
    const metadataSize = entry.metadataChunk !== null ? entry.metadataChunk.byteLength : 0;
    size += metadataSize;
    for (let i = 0; i < entry.chunks.length; i++) {
      const chunk = entry.chunks[i];
      promises.push(this.fetchChunk(dataFetcher, chunk, abortedCallback, entry.path));
      size += chunk.chunkSize;
    }
    if (promises.length === 0) {
      assert(entry.metadataChunk !== null);
      return entry.metadataChunk;
    }
    const chunks = await Promise.all(promises);
    if (chunks.length === 1 && entry.metadataChunk === null)
      return chunks[0];
    const buf = new Uint8Array(metadataSize + size);
    let offs = 0;
    if (entry.metadataChunk !== null) {
      buf.set(entry.metadataChunk.createTypedArray(Uint8Array), offs);
      offs += entry.metadataChunk.byteLength;
    }
    for (let i = 0; i < chunks.length; i++) {
      buf.set(chunks[i].createTypedArray(Uint8Array), offs);
      offs += chunks[i].byteLength;
    }
    return new ArrayBufferSlice(buf.buffer);
  }
  fetchFileData(dataFetcher, entry) {
    if (!this.fileDataPromise.has(entry.path)) {
      this.fileDataPromise.set(entry.path, this.fetchFileDataInternal(dataFetcher, entry, () => {
        this.fileDataPromise.delete(entry.path);
      }));
    }
    return this.fileDataPromise.get(entry.path);
  }
};
export {
  ArrayBufferSlice,
  BSPFile2 as BSPFile,
  BSPFileVariant,
  VPKMount,
  ValveKeyValueParser,
  pairs2obj,
  parseVPKDirectory,
  vmtParseNumber,
  vmtParseVector
};
