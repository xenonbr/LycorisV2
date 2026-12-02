// Gerador de QR Code 100% local (ISO/IEC 18004, Byte Mode, EC Level L, Versões 1–10)
// Zero dependências externas e zero chamadas de API.

interface VersionSpec {
  version: number;
  totalDataBytes: number;
  blocks: { count: number; dataBytes: number; eccBytes: number }[];
  alignmentCenters: number[];
}

const VERSION_SPECS: VersionSpec[] = [
  { version: 1, totalDataBytes: 19, blocks: [{ count: 1, dataBytes: 19, eccBytes: 7 }], alignmentCenters: [] },
  { version: 2, totalDataBytes: 34, blocks: [{ count: 1, dataBytes: 34, eccBytes: 10 }], alignmentCenters: [6, 18] },
  { version: 3, totalDataBytes: 55, blocks: [{ count: 1, dataBytes: 55, eccBytes: 15 }], alignmentCenters: [6, 22] },
  { version: 4, totalDataBytes: 80, blocks: [{ count: 1, dataBytes: 80, eccBytes: 20 }], alignmentCenters: [6, 26] },
  { version: 5, totalDataBytes: 108, blocks: [{ count: 1, dataBytes: 108, eccBytes: 26 }], alignmentCenters: [6, 30] },
  { version: 6, totalDataBytes: 136, blocks: [{ count: 2, dataBytes: 68, eccBytes: 18 }], alignmentCenters: [6, 34] },
  { version: 7, totalDataBytes: 156, blocks: [{ count: 2, dataBytes: 78, eccBytes: 20 }], alignmentCenters: [6, 22, 38] },
  { version: 8, totalDataBytes: 194, blocks: [{ count: 2, dataBytes: 97, eccBytes: 24 }], alignmentCenters: [6, 24, 42] },
  { version: 9, totalDataBytes: 232, blocks: [{ count: 2, dataBytes: 116, eccBytes: 30 }], alignmentCenters: [6, 26, 46] },
  {
    version: 10,
    totalDataBytes: 274,
    blocks: [
      { count: 2, dataBytes: 68, eccBytes: 18 },
      { count: 2, dataBytes: 69, eccBytes: 18 },
    ],
    alignmentCenters: [6, 28, 50],
  },
];

// Tabelas GF(256) com polinômio primitivo 0x11D
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data: Uint8Array, eccCount: number): Uint8Array {
  const gen = rsGeneratorPoly(eccCount);
  const res = new Uint8Array(eccCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ res[0];
    res.copyWithin(0, 1);
    res[eccCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < eccCount; j++) {
        res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return res;
}

function encodeUtf8Bytes(text: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text);
  }
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return new Uint8Array(bytes);
}

function computeFormatBits(ecBits: number, mask: number): number {
  const data = (ecBits << 3) | mask;
  let rem = data << 10;
  const poly = 0x537;
  for (let i = 14; i >= 10; i--) {
    if ((rem >> i) & 1) rem ^= poly << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function computeVersionBits(version: number): number {
  let rem = version << 12;
  const poly = 0x1f25;
  for (let i = 17; i >= 12; i--) {
    if ((rem >> i) & 1) rem ^= poly << (i - 12);
  }
  return (version << 12) | rem;
}

function applyMaskCondition(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return false;
  }
}

function computePenalty(matrix: boolean[][]): number {
  const n = matrix.length;
  let score = 0;

  // Regra 1: sequências >= 5 na mesma linha ou coluna
  for (let r = 0; r < n; r++) {
    let runColor = matrix[r][0];
    let runLen = 1;
    for (let c = 1; c < n; c++) {
      if (matrix[r][c] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runColor = matrix[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }
  for (let c = 0; c < n; c++) {
    let runColor = matrix[0][c];
    let runLen = 1;
    for (let r = 1; r < n; r++) {
      if (matrix[r][c] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runColor = matrix[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }

  // Regra 2: blocos 2x2 da mesma cor
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const v = matrix[r][c];
      if (v === matrix[r][c + 1] && v === matrix[r + 1][c] && v === matrix[r + 1][c + 1]) {
        score += 3;
      }
    }
  }

  // Regra 4: proporção de módulos escuros
  let dark = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (matrix[r][c]) dark++;
    }
  }
  const ratio = (dark * 100) / (n * n);
  const k = Math.floor(Math.abs(ratio - 50) / 5);
  score += k * 10;

  return score;
}

export function generateQrMatrix(text: string): boolean[][] {
  const rawBytes = encodeUtf8Bytes(text);
  // Seleciona a menor versão que comporta os bytes (4 bits modo + 8/16 bits tamanho)
  let spec: VersionSpec | undefined;
  for (const candidate of VERSION_SPECS) {
    const countBits = candidate.version <= 9 ? 8 : 16;
    const capacityBits = candidate.totalDataBytes * 8;
    const neededBits = 4 + countBits + rawBytes.length * 8;
    if (neededBits <= capacityBits) {
      spec = candidate;
      break;
    }
  }
  if (!spec) {
    // Trunca com segurança caso a string ultrapasse 271 bytes
    spec = VERSION_SPECS[VERSION_SPECS.length - 1];
  }

  const countBits = spec.version <= 9 ? 8 : 16;
  const maxBytes = Math.floor((spec.totalDataBytes * 8 - 4 - countBits) / 8);
  const bytes = rawBytes.length > maxBytes ? rawBytes.slice(0, maxBytes) : rawBytes;

  // Monta fluxo de bits de dados
  const bitBuf: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bitBuf.push((val >> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, countBits);
  for (let i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);

  const totalDataBits = spec.totalDataBytes * 8;
  const terminatorLen = Math.min(4, totalDataBits - bitBuf.length);
  pushBits(0, terminatorLen);
  while (bitBuf.length % 8 !== 0) bitBuf.push(0);

  const dataCodewords = new Uint8Array(spec.totalDataBytes);
  let byteIdx = 0;
  for (let i = 0; i < bitBuf.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bitBuf[i + j];
    dataCodewords[byteIdx++] = b;
  }
  let padToggle = true;
  while (byteIdx < spec.totalDataBytes) {
    dataCodewords[byteIdx++] = padToggle ? 0xec : 0x11;
    padToggle = !padToggle;
  }

  // Divide em blocos e gera ECC Reed-Solomon
  const dataBlocks: Uint8Array[] = [];
  const eccBlocks: Uint8Array[] = [];
  let offset = 0;
  for (const grp of spec.blocks) {
    for (let i = 0; i < grp.count; i++) {
      const slice = dataCodewords.slice(offset, offset + grp.dataBytes);
      offset += grp.dataBytes;
      dataBlocks.push(slice);
      eccBlocks.push(rsEncode(slice, grp.eccBytes));
    }
  }

  // Intercala codewords de dados e de ECC
  const interleaved: number[] = [];
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const b of dataBlocks) {
      if (i < b.length) interleaved.push(b[i]);
    }
  }
  const maxEccLen = Math.max(...eccBlocks.map((b) => b.length));
  for (let i = 0; i < maxEccLen; i++) {
    for (const b of eccBlocks) {
      if (i < b.length) interleaved.push(b[i]);
    }
  }

  const finalBits: number[] = [];
  for (const cw of interleaved) {
    for (let i = 7; i >= 0; i--) finalBits.push((cw >> i) & 1);
  }
  // Remainder bits (versões 2..6 possuem 7 bits extras)
  if (spec.version >= 2 && spec.version <= 6) {
    for (let i = 0; i < 7; i++) finalBits.push(0);
  }

  const size = spec.version * 4 + 17;
  const base: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const isFunction: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const setFunc = (r: number, c: number, dark: boolean) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      base[r][c] = dark;
      isFunction[r][c] = true;
    }
  };

  // Finder patterns + separadores
  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const isBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const isInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunc(r, c, inOuter && (isBorder || isInner));
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const centers = spec.alignmentCenters;
  for (const rCenter of centers) {
    for (const cCenter of centers) {
      const overlapsFinder =
        (rCenter <= 8 && cCenter <= 8) ||
        (rCenter <= 8 && cCenter >= size - 9) ||
        (rCenter >= size - 9 && cCenter <= 8);
      if (overlapsFinder) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFunc(rCenter + dr, cCenter + dc, dist === 2 || dist === 0);
        }
      }
    }
  }

  // Dark module
  setFunc(4 * spec.version + 9, 8, true);

  // Reserva áreas de Format Info
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      isFunction[8][i] = true;
      isFunction[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i++) {
    isFunction[8][size - 1 - i] = true;
    isFunction[size - 1 - i][8] = true;
  }

  // Version Info (versões >= 7)
  if (spec.version >= 7) {
    const vBits = computeVersionBits(spec.version);
    for (let i = 0; i < 18; i++) {
      const dark = ((vBits >> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      setFunc(a, b, dark);
      setFunc(b, a, dark);
    }
  }

  // Posiciona os bits de dados em zigue-zague
  let bitPos = 0;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let i = 0; i < size; i++) {
      const r = upward ? size - 1 - i : i;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (!isFunction[r][c]) {
          base[r][c] = bitPos < finalBits.length ? finalBits[bitPos] === 1 : false;
          bitPos++;
        }
      }
    }
    upward = !upward;
  }

  // Avalia as 8 máscaras e escolhe a de menor penalidade
  let bestMatrix = base;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let mask = 0; mask < 8; mask++) {
    const candidate = base.map((row, r) =>
      row.map((val, c) => (isFunction[r][c] ? val : applyMaskCondition(mask, r, c) ? !val : val))
    );

    // Grava Format Info (EC Level L => ecBits = 0b01)
    const fmt = computeFormatBits(0b01, mask);
    for (let i = 0; i <= 5; i++) candidate[8][i] = ((fmt >> i) & 1) === 1;
    candidate[8][7] = ((fmt >> 6) & 1) === 1;
    candidate[8][8] = ((fmt >> 7) & 1) === 1;
    candidate[7][8] = ((fmt >> 8) & 1) === 1;
    for (let i = 9; i < 15; i++) candidate[14 - i][8] = ((fmt >> i) & 1) === 1;

    for (let i = 0; i < 8; i++) candidate[8][size - 1 - i] = ((fmt >> i) & 1) === 1;
    for (let i = 8; i < 15; i++) candidate[size - 15 + i][8] = ((fmt >> i) & 1) === 1;
    candidate[size - 8][8] = true;

    const score = computePenalty(candidate);
    if (score < bestScore) {
      bestScore = score;
      bestMatrix = candidate;
    }
  }

  return bestMatrix;
}
