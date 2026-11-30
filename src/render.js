// Draws the result of run() on a <canvas>: the segments, each in its own pen colour and width,
// then the turtle as a small arrow unless it is hidden.
// Logo coordinates (origin in the centre, y up) map to CSS pixels, sharp on high-DPI screens.
// For a picture file, options give the CSS size (a canvas off the page has no layout), a
// background colour to fill first, and showTurtle: false to leave the turtle out.

import { colorById } from './colors.js';

const TURTLE_FILL = '#2a9d8f';
const TURTLE_EDGE = '#1d6f66';

export function render(canvas, { turtle, segments }, options = {}) {
  const { size = canvas.getBoundingClientRect(), background = null, showTurtle = true } = options;
  const ratio = globalThis.devicePixelRatio || 1; // window.devicePixelRatio in a browser
  const { width, height } = size;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);

  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  // One Logo step is one CSS pixel, the origin is in the centre and y grows upwards.
  ctx.setTransform(ratio, 0, 0, -ratio, (width / 2) * ratio, (height / 2) * ratio);

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const { x1, y1, x2, y2, color, width } of segments) {
    ctx.strokeStyle = colorById(color).css;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  if (showTurtle && turtle.visible !== false) drawTurtle(ctx, turtle);
}

function drawTurtle(ctx, { x, y, heading }) {
  ctx.save();
  ctx.translate(x, y);
  // Heading grows clockwise; with y pointing up, a positive canvas rotation is anticlockwise.
  ctx.rotate((-heading * Math.PI) / 180);
  ctx.beginPath();
  ctx.moveTo(0, 13);
  ctx.lineTo(8, -7);
  ctx.lineTo(0, -3);
  ctx.lineTo(-8, -7);
  ctx.closePath();
  ctx.fillStyle = TURTLE_FILL;
  ctx.strokeStyle = TURTLE_EDGE;
  ctx.lineWidth = 1.5;
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
