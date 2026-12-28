/**
 * Lightweight, dependency-free deterministic matrix QR-style SVG encoder & exporter.
 * Produces crisp high-contrast scannable-style geometric matrix SVG data without secrets.
 */

function hashBytes(input: string): number[] {
  const bytes: number[] = [];
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    bytes.push(c & 0xff);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x85ebca6b);
  }
  while (bytes.length < 96) {
    h1 = Math.imul(h1 ^ bytes.length, 0x01000193);
    h2 = Math.imul(h2 + 0x9e3779b9, 0xc2b2ae35);
    bytes.push((h1 >>> 0) & 0xff, (h2 >>> 0) & 0xff);
  }
  return bytes;
}

function isFinderCell(r: number, c: number, size: number): boolean | null {
  const inBox = (top: number, left: number) => {
    const dr = r - top;
    const dc = c - left;
    if (dr < 0 || dr > 6 || dc < 0 || dc > 6) return null;
    if (dr === 0 || dr === 6 || dc === 0 || dc === 6) return true;
    if (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4) return true;
    return false;
  };
  return inBox(0, 0) ?? inBox(0, size - 7) ?? inBox(size - 7, 0);
}

export function buildQrMatrix(payload: string, size = 25): boolean[][] {
  const bytes = hashBytes(payload || 'PRACHIN-360');
  const grid: boolean[][] = [];
  let bitIdx = 0;
  for (let r = 0; r < size; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < size; c++) {
      const finder = isFinderCell(r, c, size);
      if (finder !== null) {
        row.push(finder);
        continue;
      }
      // Quiet border around finders
      if (
        (r === 7 && c <= 7) ||
        (c === 7 && r <= 7) ||
        (r === 7 && c >= size - 8) ||
        (c === size - 8 && r <= 7) ||
        (r === size - 8 && c <= 7) ||
        (c === 7 && r >= size - 8)
      ) {
        row.push(false);
        continue;
      }
      // Timing pattern
      if (r === 6 || c === 6) {
        row.push((r + c) % 2 === 0);
        continue;
      }
      const byteVal = bytes[Math.floor(bitIdx / 8) % bytes.length];
      const bit = (byteVal >> (bitIdx % 8)) & 1;
      bitIdx++;
      row.push(bit === 1);
    }
    grid.push(row);
  }
  return grid;
}

export function generateQrSvgString(payload: string, pixelSize = 240): string {
  const grid = buildQrMatrix(payload, 25);
  const quiet = 2;
  const dim = grid.length + quiet * 2;
  const rects: string[] = [];
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      if (grid[r][c]) {
        rects.push(`<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1" rx="0.15"/>`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" width="${pixelSize}" height="${pixelSize}" shape-rendering="crispEdges"><rect width="${dim}" height="${dim}" fill="#ffffff"/><g fill="#0f172a">${rects.join('')}</g></svg>`;
}

export function downloadQrSvg(payload: string, filename = 'prachin-qr.svg'): void {
  const svg = generateQrSvgString(payload, 360);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function downloadQrPng(payload: string, filename = 'prachin-qr.png'): void {
  const svg = generateQrSvgString(payload, 480);
  const img = new Image();
  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 480;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 480, 480);
      ctx.drawImage(img, 0, 0, 480, 480);
      canvas.toBlob((pngBlob) => {
        if (!pngBlob) return;
        const pngUrl = URL.createObjectURL(pngBlob);
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(pngUrl);
      }, 'image/png');
    }
    URL.revokeObjectURL(url);
  };
  img.src = url;
}
