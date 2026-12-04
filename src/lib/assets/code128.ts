/**
 * Pure TypeScript ISO/IEC 15417 Code 128B Barcode Encoder (zero native dependencies).
 * Menghasilkan SVG hitam-putih tajam yang dapat dibaca langsung oleh barcode scanner USB/Bluetooth maupun kamera HP.
 */

const CODE128_PATTERNS: readonly string[] = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
];

const START_CODE_B = 104;
const STOP_CODE = 106;

/**
 * Meng-encode teks ASCII (32–126) menjadi deretan lebar modul (bar/space bergantian).
 */
export function encodeCode128B(text: string): number[] {
  const sanitized = text.replace(/[^\x20-\x7E]/g, "").trim();
  if (!sanitized) {
    throw new Error("Teks barcode Code128 tidak boleh kosong.");
  }

  const codes: number[] = [START_CODE_B];
  let checksum = START_CODE_B;

  for (let i = 0; i < sanitized.length; i++) {
    const codeVal = sanitized.charCodeAt(i) - 32;
    codes.push(codeVal);
    checksum += codeVal * (i + 1);
  }

  codes.push(checksum % 103);
  codes.push(STOP_CODE);

  const widths: number[] = [];
  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code];
    for (let i = 0; i < pattern.length; i++) {
      widths.push(Number(pattern[i]));
    }
  }
  return widths;
}

/**
 * Menghasilkan SVG string untuk Barcode Code128B (siap dipakai di browser, print A4, dan data URI).
 */
export function renderCode128Svg(
  text: string,
  options?: { height?: number; barWidth?: number; quietZone?: number }
): string {
  const height = options?.height ?? 44;
  const barWidth = options?.barWidth ?? 1.4;
  const quietZone = options?.quietZone ?? 10;

  const widths = encodeCode128B(text);
  const totalModules = widths.reduce((sum, w) => sum + w, 0);
  const svgWidth = Math.ceil(totalModules * barWidth + quietZone * 2);

  let x = quietZone;
  const rects: string[] = [];
  for (let i = 0; i < widths.length; i++) {
    const w = widths[i] * barWidth;
    if (i % 2 === 0) {
      rects.push(`<rect x="${x.toFixed(2)}" y="0" width="${w.toFixed(2)}" height="${height}" fill="#000000"/>`);
    }
    x += w;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgWidth} ${height}" width="100%" height="${height}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Barcode ${text.replace(/"/g, "")}"><rect width="${svgWidth}" height="${height}" fill="#ffffff"/>${rects.join("")}</svg>`;
}
