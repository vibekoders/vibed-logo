// Folds a name to its base letters in lower case: ELŐRE, elöre and elore all become elore.
// Command names (commands.js) and colour names (colors.js) are matched through it.
export function foldName(name) {
  return name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}
