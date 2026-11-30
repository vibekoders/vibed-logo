// The turtle: position and heading in Logo coordinates, its pen (down, colour id, size), plus
// the segments it has drawn, each with the pen's colour and width at the time.
// Origin in the centre, y grows upwards, heading 0 is north and grows clockwise (degrees).

import { DEFAULT_COLOR } from './colors.js';
import { LogoError } from './errors.js';

export class Turtle {
  constructor() {
    this.x = 0;
    this.y = 0;
    this.heading = 0;
    this.visible = true;
    this.penDown = true;
    this.penColor = DEFAULT_COLOR;
    this.penSize = 2;
    this.segments = [];
  }

  forward(distance) {
    const [sin, cos] = sinCos(this.heading);
    this.moveTo(this.x + distance * sin, this.y + distance * cos);
  }

  back(distance) {
    this.forward(-distance);
  }

  left(angle) {
    this.right(-angle);
  }

  // The turn is reduced first: adding a huge angle to the heading would lose the heading.
  // A sum of 360 or more may have rounded, so 360 comes off the larger operand first (exact,
  // as it is at least 180), keeping a tiny result such as rt 270 rt 90.00000000000001.
  right(angle) {
    const turn = angle % 360;
    const sum = this.heading + turn;
    if (sum < 360) {
      this.heading = normalizeHeading(sum);
    } else {
      const [larger, smaller] = turn > this.heading ? [turn, this.heading] : [this.heading, turn];
      this.heading = normalizeHeading(larger - 360 + smaller);
    }
  }

  // Back to the origin facing north, drawing a line (UCBLogo: SETPOS [0 0] SETHEADING 0).
  home() {
    this.moveTo(0, 0);
    this.heading = 0;
  }

  // Erases the drawing and puts the turtle back at the origin facing north, without drawing.
  clearScreen() {
    this.segments = [];
    this.x = 0;
    this.y = 0;
    this.heading = 0;
  }

  // Moves in a straight line to (x, y), drawing a segment if the pen is down.
  moveTo(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new LogoError('turtleTooFar');
    if (this.penDown) {
      this.segments.push({ x1: this.x, y1: this.y, x2: x, y2: y, color: this.penColor, width: this.penSize });
    }
    this.x = x;
    this.y = y;
  }

  state() {
    return { x: this.x, y: this.y, heading: this.heading, visible: this.visible };
  }
}

// Headings stay in [0, 360). 360 is added only to negative remainders (adding it to a
// positive one can round 359.99999999999994 up to 0), and a tiny negative one can still
// round up to 360, hence the check. `+ 0` turns -0 into 0.
function normalizeHeading(heading) {
  const remainder = heading % 360;
  if (remainder >= 0) return remainder + 0;
  const normalized = remainder + 360;
  return normalized >= 360 ? 0 : normalized;
}

// Sine and cosine of a heading in degrees, exact for multiples of 90 so a square closes at (0, 0).
function sinCos(heading) {
  switch (heading) {
    case 0: return [0, 1];
    case 90: return [1, 0];
    case 180: return [0, -1];
    case 270: return [-1, 0];
  }
  const radians = (heading * Math.PI) / 180;
  return [Math.sin(radians), Math.cos(radians)];
}
