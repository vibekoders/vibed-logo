// The command reference, generated from the command table and its syntax entries
// (src/commands.js): what the reference view shows, in a UI language. Pure: app.js turns it
// into markup.

import { commands, groups, syntax } from './commands.js';
import { languages } from './i18n.js';

// The sections of the reference in lang: one per group, in the order of groups, each with its
// entries in table order (commands first, then syntax). An entry has the names in lang, the
// other language's names (none when they are the same), its input names, doc and example in lang.
export function referenceSections(lang) {
  const other = languages.find((l) => l !== lang);
  const entries = [...commands, ...syntax];
  return groups.map((group) => ({
    group,
    entries: entries.filter((entry) => entry.group === group).map((entry) => ({
      id: entry.id,
      names: entry.names[lang],
      otherNames: sameNames(entry.names[lang], entry.names[other]) ? [] : entry.names[other],
      inputs: entry.inputs.map((input) => input.name[lang]),
      doc: entry.doc[lang],
      example: entry.example[lang],
    })),
  }));
}

const sameNames = (a, b) => a.length === b.length && a.every((name, i) => name === b[i]);
