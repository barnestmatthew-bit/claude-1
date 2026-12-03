// The "Meal Planner" iPhone shortcut: in TikTok, Share → Meal Planner. It does one thing: open this planner's
// /share?url=<the TikTok link> in Safari, where the member is signed in, and the planner imports the link as if it
// had been pasted. Three actions, no keys, no Photos access, nothing that can break on the phone; all the real work
// (and every fix) happens on the server.
//
// The file is built for this planner's address and signed on this Mac with Apple's `shortcuts sign`, so an iPhone
// can add it with one tap.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { DATA_DIR } from './db.js';

const DIR = path.join(DATA_DIR, 'shortcuts');
const VERSION = 'v2';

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
function tokens(...parts) {
  let string = '';
  const attachmentsByRange = {};
  for (const p of parts) {
    if (typeof p === 'string') string += p;
    else { attachmentsByRange[`{${string.length}, 1}`] = p; string += '￼'; }
  }
  return { Value: { string, attachmentsByRange }, WFSerializationType: 'WFTextTokenString' };
}
const act = (id, params) => ({ WFWorkflowActionIdentifier: `is.workflow.actions.${id}`, WFWorkflowActionParameters: params });

/** The shortcut as a plist (unsigned), for a planner at `origin` (https://…). */
export function shortcutPlist(origin) {
  const ENC = randomUUID().toUpperCase(), ADDR = randomUUID().toUpperCase();
  const actions = [
    // 1: what TikTok shared (its link, sometimes with a line of text), made safe for an address
    act('urlencode', { UUID: ENC, WFInput: attach({ Type: 'ExtensionInput' }) }),
    // 2: the planner's share page with it
    act('gettext', { UUID: ADDR, WFTextActionText: tokens(`${origin}/share?url=`, { OutputUUID: ENC, Type: 'ActionOutput', OutputName: 'URL Encoded Text' }) }),
    // 3: open it in Safari
    act('openurl', { WFInput: attach({ OutputUUID: ADDR, Type: 'ActionOutput', OutputName: 'Text' }) }),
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
    WFWorkflowInputContentItemClasses: ['WFURLContentItem', 'WFStringContentItem'],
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

/** The signed .shortcut file for this planner's address (built once per address, then kept). */
export async function signedShortcut(origin) {
  mkdirSync(DIR, { recursive: true });
  const name = createHash('sha256').update(`${origin}|${VERSION}`).digest('hex').slice(0, 16);
  const signed = path.join(DIR, `${name}.shortcut`);
  if (!existsSync(signed)) {
    // `shortcuts sign` only reads a binary plist named .shortcut
    const raw = path.join(DIR, `${name}-unsigned.shortcut`);
    writeFileSync(raw, shortcutPlist(origin));
    await run('/usr/bin/plutil', ['-convert', 'binary1', raw]);
    await run('/usr/bin/shortcuts', ['sign', '--mode', 'anyone', '--input', raw, '--output', signed]);
  }
  return readFile(signed);
}
