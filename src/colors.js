// The pen colours: the one table of colour names, in English and Hungarian. Segments carry a
// colour's id; the renderer looks up its css. Names are matched case- and accent-insensitively.

import { foldName } from './names.js';

export const colors = [
  { id: 'black', names: { en: 'black', hu: 'fekete' }, css: '#2b2d42' },
  { id: 'white', names: { en: 'white', hu: 'fehér' }, css: '#ffffff' },
  { id: 'gray', names: { en: 'gray', hu: 'szürke' }, css: '#8d99ae' },
  { id: 'red', names: { en: 'red', hu: 'piros' }, css: '#e63946' },
  { id: 'orange', names: { en: 'orange', hu: 'narancs' }, css: '#f77f00' },
  { id: 'yellow', names: { en: 'yellow', hu: 'sárga' }, css: '#ffd60a' },
  { id: 'green', names: { en: 'green', hu: 'zöld' }, css: '#2a9d4f' },
  { id: 'turquoise', names: { en: 'turquoise', hu: 'türkiz' }, css: '#2ab7ca' },
  { id: 'blue', names: { en: 'blue', hu: 'kék' }, css: '#1d70d6' },
  { id: 'purple', names: { en: 'purple', hu: 'lila' }, css: '#8e44ad' },
  { id: 'pink', names: { en: 'pink', hu: 'rózsaszín' }, css: '#ff70a6' },
  { id: 'brown', names: { en: 'brown', hu: 'barna' }, css: '#8b5a2b' },
];

// The colour a new turtle draws with.
export const DEFAULT_COLOR = 'black';

const byFoldedName = new Map();
for (const color of colors) {
  for (const name of [color.names.en, color.names.hu]) byFoldedName.set(foldName(name), color);
}

// The colour with this name in either language, or undefined.
export function findColor(name) {
  return byFoldedName.get(foldName(name));
}

// The colour with this id, or undefined.
export function colorById(id) {
  return colors.find((color) => color.id === id);
}
