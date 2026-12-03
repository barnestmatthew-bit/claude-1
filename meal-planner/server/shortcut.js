// The "Meal Planner" iPhone shortcut: share a TikTok to it after tapping TikTok's own "Save video", and it sends that
// saved video (with the link, for the credit) to this planner, which reads the recipe from it like any upload.
//
// It never downloads anything from TikTok: the video comes from the member's own Photos, where TikTok's Save video
// button put it. To be sure it never sends some other personal video, it only takes a video saved in the last
// 15 minutes; if there isn't one, the planner opens with "Tap Save video in TikTok first".
//
// The file is built for this planner's address, then signed on this Mac with Apple's `shortcuts sign` so an iPhone
// can add it. On adding, the shortcut asks for the member's personal key (Account → iPhone shortcut), which the
// upload sends as "Authorization: Bearer mpk_…".
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { DATA_DIR } from './db.js';

export const FRESH_MINUTES = 15;
const DIR = path.join(DATA_DIR, 'shortcuts');
const KEY_SLOT = 'Paste your key here';

// ---- a tiny XML plist writer (enough for a shortcut: dicts, arrays, strings, integers, booleans)
const x = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function plist(v, ind = '') {
  if (v === true || v === false) return `${ind}<${v}/>`;
  if (typeof v === 'number') return `${ind}<integer>${Math.round(v)}</integer>`;
  if (typeof v === 'string') return `${ind}<string>${x(v)}</string>`;
  if (Array.isArray(v)) return `${ind}<array>\n${v.map((i) => plist(i, ind + '\t')).join('\n')}\n${ind}</array>`;
  return `${ind}<dict>\n${Object.entries(v).map(([k, val]) => `${ind}\t<key>${x(k)}</key>\n${plist(val, ind + '\t')}`).join('\n')}\n${ind}</dict>`;
}

// ---- shortcut building blocks
const out = (uuid, name) => ({ OutputUUID: uuid, Type: 'ActionOutput', OutputName: name });
const attach = (value) => ({ Value: value, WFSerializationType: 'WFTextTokenAttachment' });
/** Text with variables: parts are strings or variable references. */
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
  const KEY = randomUUID().toUpperCase(), PHOTO = randomUUID().toUpperCase(), ENC = randomUUID().toUpperCase();
  const ADDR = randomUUID().toUpperCase(), SENT = randomUUID().toUpperCase(), OPEN = randomUUID().toUpperCase();
  const actions = [
    // 0: the member's key (asked for when the shortcut is added)
    act('gettext', { UUID: KEY, WFTextActionText: KEY_SLOT }),
    // 1: the newest video in Photos saved in the last few minutes (what TikTok's Save video just put there)
    act('filter.photos', {
      UUID: PHOTO,
      WFContentItemFilter: {
        Value: {
          WFActionParameterFilterPrefix: 1,
          WFContentPredicateBoundedDate: false,
          WFActionParameterFilterTemplates: [
            { Operator: 4, Property: 'Media Type', Removable: true, Values: { Enumeration: 'Video' } },
            { Operator: 1001, Property: 'Creation Date', Removable: true, Values: { Number: FRESH_MINUTES, Unit: 64 } },
          ],
        },
        WFSerializationType: 'WFContentPredicateTableTemplate',
      },
      WFContentItemSortProperty: 'Creation Date',
      WFContentItemSortOrder: 'Latest First',
      WFContentItemLimitEnabled: true,
      WFContentItemLimitNumber: 1,
    }),
    // 2: the TikTok link that was shared, made safe for an address
    act('urlencode', { UUID: ENC, WFInput: attach({ Type: 'ExtensionInput' }) }),
    // 3: where to send it
    act('gettext', { UUID: ADDR, WFTextActionText: tokens(`${origin}/api/shortcut/upload?url=`, out(ENC, 'URL Encoded Text')) }),
    // 4: send the saved video (empty when there was none: the planner then explains what to do)
    act('downloadurl', {
      UUID: SENT,
      WFURL: tokens(out(ADDR, 'Text')),
      WFHTTPMethod: 'POST',
      WFHTTPBodyType: 'File',
      WFRequestVariable: attach(out(PHOTO, 'Photos')),
      ShowHeaders: true,
      WFHTTPHeaders: {
        Value: { WFDictionaryFieldValueItems: [{ WFItemType: 0, WFKey: tokens('Authorization'), WFValue: tokens('Bearer ', out(KEY, 'Text')) }] },
        WFSerializationType: 'WFDictionaryFieldValue',
      },
    }),
    // 5–6: open the import's progress (or the help) in the planner
    act('getvalueforkey', { UUID: OPEN, WFDictionaryKey: 'open', WFInput: attach(out(SENT, 'Contents of URL')) }),
    act('openurl', { WFInput: attach(out(OPEN, 'Dictionary Value')) }),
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
    WFWorkflowImportQuestions: [{ ActionIndex: 0, Category: 'Parameter', DefaultValue: KEY_SLOT, ParameterKey: 'WFTextActionText', Text: 'Paste your Meal Planner key (in the planner: Account → iPhone shortcut → Copy key)' }],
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
  const name = createHash('sha256').update(origin + '|v1').digest('hex').slice(0, 16);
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
