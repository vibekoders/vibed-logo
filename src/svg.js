// The drawing of a run as an SVG file: toSVG(result) writes one <line> per segment, in its pen
// colour and width, on a white background, cropped to the drawing with a small margin.
// SVG's y grows downwards, so Logo's y is flipped; one turtle step is one pixel.

import { colorById } from './colors.js';

// Space around the drawing, in turtle steps, beyond half the pen width.
export const SVG_MARGIN = 10;
const BACKGROUND = '#ffffff';

// A coordinate as the file writes it: at most 3 decimals, no -0.
const number = (value) => String(Math.round(value * 1000) / 1000 + 0);

export function toSVG({ segments }) {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  const lines = segments.map(({ x1, y1, x2, y2, color, width }) => {
    const half = width / 2;
    left = Math.min(left, x1 - half, x2 - half);
    right = Math.max(right, x1 + half, x2 + half);
    top = Math.min(top, -y1 - half, -y2 - half);
    bottom = Math.max(bottom, -y1 + half, -y2 + half);
    return `  <line x1="${number(x1)}" y1="${number(-y1)}" x2="${number(x2)}" y2="${number(-y2)}"`
      + ` stroke="${colorById(color).css}" stroke-width="${number(width)}" stroke-linecap="round"/>\n`;
  });
  // An empty drawing is the margin around the origin.
  if (lines.length === 0) left = top = right = bottom = 0;
  const x = Math.floor(left - SVG_MARGIN);
  const y = Math.floor(top - SVG_MARGIN);
  const width = Math.ceil(right + SVG_MARGIN) - x;
  const height = Math.ceil(bottom + SVG_MARGIN) - y;
  return '<?xml version="1.0" encoding="UTF-8"?>\n'
    + `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${x} ${y} ${width} ${height}">\n`
    + `  <rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${BACKGROUND}"/>\n`
    + lines.join('')
    + '</svg>\n';
}
