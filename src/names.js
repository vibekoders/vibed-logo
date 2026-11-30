// Folds a name to its base letters in lower case: ELŐRE, elöre and elore all become elore.
// Command names (commands.js) and colour names (colors.js) are matched through it.
export function foldName(name) {
  return name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

// The candidate closest to name, for "Did you mean ...?", or undefined when none is close
// enough. Names are compared folded (accents never count as a mistake) by edit distance, where
// a wrong, missing or extra letter, or two swapped letters, is one mistake. A name of 3 to 5
// letters may have one mistake, a longer one two; a shorter one gets no suggestion. On a tie the
// first candidate wins.
export function closestName(name, candidates) {
  const typed = [...foldName(name)];
  const allowed = typed.length >= 6 ? 2 : typed.length >= 3 ? 1 : 0;
  let best;
  let bestDistance = allowed + 1;
  for (const candidate of candidates) {
    const distance = editDistance(typed, [...foldName(candidate)]);
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}

// Optimal string alignment distance between two arrays of letters.
function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}
