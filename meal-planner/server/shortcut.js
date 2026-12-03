// The "Meal Planner" iPhone shortcut. In TikTok: Share → Save video, and in the "Share to" pop-up TikTok shows next,
// More → Meal Planner. The shortcut receives that saved video file (only video files: a shared link never offers it),
// sends it to this planner, and opens the import's progress. The video comes from TikTok's own Save button and the
// member picks it by sharing it, so nothing is downloaded from TikTok and nothing else from Photos is ever touched.
// A video shared from the Photos app works the same way.
//
// Each member gets their own copy with their personal key built in, so setting it up is one tap: the setup sheet asks
// for a short-lived link (/shortcut/<one-time id>.shortcut) that Shortcuts can fetch without a browser cookie.
// The file is signed on this Mac with Apple's `shortcuts sign` so an iPhone can add it.
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID, randomBytes } from 'node:crypto';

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
const text = (string) => ({ Value: { string, attachmentsByRange: {} }, WFSerializationType: 'WFTextTokenString' });
const act = (id, params) => ({ WFWorkflowActionIdentifier: `is.workflow.actions.${id}`, WFWorkflowActionParameters: params });

/** The shortcut as a plist (unsigned) for a planner at `origin`, carrying one member's key. */
export function shortcutPlist(origin, key) {
  const SENT = randomUUID().toUpperCase(), OPEN = randomUUID().toUpperCase();
  const actions = [
    // 1: send the shared video to the planner, signed in by this member's key
    act('downloadurl', {
      UUID: SENT,
      WFURL: `${origin}/api/shortcut/upload`,
      WFHTTPMethod: 'POST',
      WFHTTPBodyType: 'File',
      WFRequestVariable: attach({ Type: 'ExtensionInput' }),
      ShowHeaders: true,
      WFHTTPHeaders: {
        Value: { WFDictionaryFieldValueItems: [{ WFItemType: 0, WFKey: text('Authorization'), WFValue: text(`Bearer ${key}`) }] },
        WFSerializationType: 'WFDictionaryFieldValue',
      },
    }),
    // 2–3: open what the planner says to open (the import's progress, or a short note)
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
    // Videos only, so the shortcut shows up for a saved video and never for a link or a page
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

/** Sign one member's shortcut. Nothing is kept on disk: the file carries their key. */
export async function signedShortcut(origin, key) {
  const dir = mkdtempSync(path.join(tmpdir(), 'mp-shortcut-'));
  try {
    const raw = path.join(dir, 'unsigned.shortcut'), signed = path.join(dir, 'Meal Planner.shortcut');
    writeFileSync(raw, shortcutPlist(origin, key));
    await run('/usr/bin/plutil', ['-convert', 'binary1', raw]); // `shortcuts sign` only reads a binary plist named .shortcut
    await run('/usr/bin/shortcuts', ['sign', '--mode', 'anyone', '--input', raw, '--output', signed]);
    return await readFile(signed);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// ---- one-time setup links: the sheet asks for one, Shortcuts (or Safari) fetches it within 10 minutes.
// The same link may be fetched twice (Shortcuts' import, then the plain download if that didn't open) and gives the
// same key both times.
const LINKS = new Map();
const LINK_MS = 10 * 60e3;
export function setupLink(userId, key) {
  for (const [k, v] of LINKS) if (v.exp < Date.now()) LINKS.delete(k);
  const id = randomBytes(18).toString('base64url');
  LINKS.set(id, { userId, key, exp: Date.now() + LINK_MS });
  return id;
}
export function useLink(id) {
  const v = LINKS.get(id);
  if (!v || v.exp < Date.now()) { LINKS.delete(id); return null; }
  return v;
}
