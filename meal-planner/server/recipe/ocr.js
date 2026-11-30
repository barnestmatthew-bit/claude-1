// Reads on-screen text from video frames (and receipt photos) with Tesseract OCR.
// Free and offline. Install: brew install tesseract | sudo apt install tesseract-ocr
// | winget install UB-Mannheim.TesseractOCR

import { execFile } from 'node:child_process';

let available = null;

export async function ocrAvailable() {
  if (available !== null) return available;
  available = await new Promise((resolve) => {
    execFile(process.env.TESSERACT_PATH || 'tesseract', ['--version'], (err) => resolve(!err));
  });
  return available;
}

/** OCR one image file. `psm` 11 = sparse text (video overlays); 4 = columns (receipts). */
export function ocrImage(file, psm = 11) {
  return new Promise((resolve) => {
    execFile(process.env.TESSERACT_PATH || 'tesseract', [file, 'stdout', '--psm', String(psm), '-l', 'eng'],
      { timeout: 60_000, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout) => resolve(err ? '' : stdout));
  });
}

/** Keep lines that look like words, not OCR noise from busy video backgrounds. */
export function cleanOcrLines(text) {
  return text.split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => {
      const letters = (l.match(/[a-z]/gi) || []).length;
      const good = (l.match(/[a-z0-9½¼¾⅓⅔/.,%()\s-]/gi) || []).length;
      return letters >= 3 && good / l.length > 0.8 && /[aeiou]/i.test(l);
    });
}

/**
 * OCR many frames and merge their text. Overlays usually stay up for several
 * frames, so lines are de-duplicated (ignoring case and spacing).
 */
export async function ocrFrames(files) {
  if (!files.length || !(await ocrAvailable())) return '';
  const seen = new Set();
  const lines = [];
  for (const f of files) {
    for (const line of cleanOcrLines(await ocrImage(f, 11))) {
      const key = line.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (key.length < 3 || seen.has(key)) continue;
      seen.add(key);
      lines.push(line);
    }
  }
  return lines.join('\n');
}
