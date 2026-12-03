// The "Meal Planner" iPhone shortcut. In TikTok: Share → Save video, and in the "Share to" pop-up TikTok shows next,
// More → Meal Planner. A video saved earlier can be shared from Photos the same way.
//
// One shared shortcut for everyone (so it can be handed out as a normal iCloud shortcut link), with no keys in it:
//   1. it sends the shared video to /api/shortcut/drop, which keeps it for 15 minutes under a one-time pickup code;
//   2. it opens /claim/<code> in Safari, where the member's own sign-in picks it up and starts the import.
// An unclaimed video is deleted after 15 minutes. The video comes from TikTok's own Save button and the member picks
// it by sharing it, so nothing is downloaded from TikTok and nothing else in Photos is touched. It only accepts video
// files, so it never shows up for a link.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, readdirSync, statSync, rmSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID, randomBytes } from 'node:crypto';
import { DATA_DIR } from './db.js';

const VERSION = 'v3';
const DIR = path.join(DATA_DIR, 'shortcuts');
const DROPS = path.join(DATA_DIR, 'drops');
export const DROP_MINUTES = 15;

// ---- a tiny XML plist writer (dicts, arrays, strings, integers, booleans)
const x = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function plist(v, ind = '') {
  if (v === true || v === false) return `${ind}<${v}/>`;
  if (typeof v === 'number') return `${ind}<integer>${Math.round(v)}</integer>`;
  if (typeof v === 'string') return `${ind}<string>${x(v)}</string>`;
  if (Array.isArray(v)) return `${ind}<array>\n${v.map((i) => plist(i, ind + '\t')).join('\n')}\n${ind}</array>`;
  return `${ind}<dict>\n${Object.entries(v).map(([k, val]) => `${ind}\t<key>${x(k)}</key>\n${plist(val, ind + '\t')}`).join('\n')}\n${ind}</dict>`;
}
const attach = (value) => ({ Value: value, WFSerializationType: 'WFTextTokenAttachment' });
const act = (id, params) => ({ WFWorkflowActionIdentifier: `is.workflow.actions.${id}`, WFWorkflowActionParameters: params });

/** The shortcut as a plist (unsigned) for a planner at `origin`. */
export function shortcutPlist(origin) {
  const SENT = randomUUID().toUpperCase(), OPEN = randomUUID().toUpperCase();
  const actions = [
    // 1: hand the shared video to the planner; it answers with where to go next
    act('downloadurl', {
      UUID: SENT,
      WFURL: `${origin}/api/shortcut/drop`,
      WFHTTPMethod: 'POST',
      WFHTTPBodyType: 'File',
      WFRequestVariable: attach({ Type: 'ExtensionInput' }),
    }),
    // 2–3: open it (the pickup page, which starts the import once you're signed in)
    act('getvalueforkey', { UUID: OPEN, WFDictionaryKey: 'open', WFInput: attach({ OutputUUID: SENT, Type: 'ActionOutput', OutputName: 'Contents of URL' }) }),
    act('openurl', { WFInput: attach({ OutputUUID: OPEN, Type: 'ActionOutput', OutputName: 'Dictionary Value' }) }),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
${plist({
    WFWorkflowMinimumClientVersion: 900,
    WFWorkflowMinimumClientVersionString: '900',
    WFWorkflowClientVersion: '2302.0.4',
    WFWorkflowIcon: { WFWorkflowIconStartColor: 4271458815, WFWorkflowIconGlyphNumber: 59446 },
    WFWorkflowTypes: ['ActionExtension'],
    // Videos only, so it shows up for a saved video and never for a link or a page
    WFWorkflowInputContentItemClasses: ['WFAVAssetContentItem', 'WFPhotoMediaContentItem', 'WFGenericFileContentItem'],
    WFWorkflowOutputContentItemClasses: [],
    WFWorkflowHasOutputFallback: false,
    WFWorkflowHasShortcutInputVariables: true,
    WFWorkflowImportQuestions: [],
    WFQuickActionSurfaces: [],
    WFWorkflowActions: actions,
  })}
</plist>
`;
}

const run = (cmd, args) => new Promise((resolve, reject) => execFile(cmd, args, { timeout: 60_000 }, (e, so, se) => (e ? reject(Object.assign(e, { stderr: se })) : resolve(so))));

/** The signed shortcut for this planner's address (built once, then kept: there's nothing private in it). */
export async function signedShortcut(origin) {
  mkdirSync(DIR, { recursive: true });
  const name = createHash('sha256').update(`${origin}|${VERSION}`).digest('hex').slice(0, 16);
  const signed = path.join(DIR, `${name}.shortcut`);
  if (!existsSync(signed)) {
    const raw = path.join(DIR, `${name}-unsigned.shortcut`);
    writeFileSync(raw, shortcutPlist(origin));
    await run('/usr/bin/plutil', ['-convert', 'binary1', raw]); // `shortcuts sign` only reads a binary plist named .shortcut
    await run('/usr/bin/shortcuts', ['sign', '--mode', 'anyone', '--input', raw, '--output', signed]);
  }
  return readFile(signed);
}

// ---- drops: a shared video waiting (15 minutes at most) for its member to pick it up
const dropPath = (code) => path.join(DROPS, `${code}.mp4`);
export function sweepDrops() {
  if (!existsSync(DROPS)) return;
  for (const f of readdirSync(DROPS)) {
    try { if (Date.now() - statSync(path.join(DROPS, f)).mtimeMs > DROP_MINUTES * 60e3) rmSync(path.join(DROPS, f), { force: true }); } catch { /* gone */ }
  }
}
setInterval(sweepDrops, 60e3).unref();

export async function saveDrop(buf) {
  mkdirSync(DROPS, { recursive: true });
  sweepDrops();
  const code = randomBytes(18).toString('base64url');
  await writeFile(dropPath(code), buf);
  return code;
}
/** The dropped video for this code, once: it's removed as it's handed over. Null if unknown or too old. */
export async function takeDrop(code) {
  if (!/^[\w-]{20,}$/.test(String(code || ''))) return null;
  const f = dropPath(code);
  try {
    if (Date.now() - statSync(f).mtimeMs > DROP_MINUTES * 60e3) { rmSync(f, { force: true }); return null; }
    const buf = await readFile(f);
    rmSync(f, { force: true });
    return buf;
  } catch { return null; }
}
