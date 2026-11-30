// The turtle: position and heading in Logo coordinates, its pen (down, colour id, size), plus
// the segments it has drawn, each with the pen's colour and width at the time, and, when asked
// to record them, its states for replaying the drawing (TurtleStates).
// Origin in the centre, y grows upwards, heading 0 is north and grows clockwise (degrees).

import { DEFAULT_COLOR } from './colors.js';
import { LogoError } from './errors.js';

export class Turtle {
  // record: keep a state after every move, turn, clearscreen, hide and show in this.states.
  constructor({ record = false } = {}) {
    this.x = 0;
    this.y = 0;
    this.heading = 0;
    this.visible = true;
    this.penDown = true;
    this.penColor = DEFAULT_COLOR;
    this.penSize = 2;
    // Every segment drawn. Without recording, clearscreen empties it; when recording, the states
    // need the erased segments too, so clearscreen only moves `cleared` past them.
    this.trail = [];
    this.cleared = 0;
    this.states = record ? new TurtleStates(this.trail) : null;
  }

  // The segments on the screen now.
  get segments() {
    return this.cleared === 0 ? this.trail : this.trail.slice(this.cleared);
  }

  forward(distance) {
    const [sin, cos] = sinCos(this.heading);
    this.moveTo(this.x + distance * sin, this.y + distance * cos);
    this.states?.record(this);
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
    this.states?.record(this);
  }

  // Back to the origin facing north, drawing a line (UCBLogo: SETPOS [0 0] SETHEADING 0).
  home() {
    this.moveTo(0, 0);
    this.heading = 0;
    this.states?.record(this);
  }

  // Erases the drawing and puts the turtle back at the origin facing north, without drawing.
  clearScreen() {
    if (this.states) this.cleared = this.trail.length;
    else this.trail.length = 0;
    this.x = 0;
    this.y = 0;
    this.heading = 0;
    this.states?.record(this);
  }

  setVisible(visible) {
    this.visible = visible;
    this.states?.record(this);
  }

  // Moves in a straight line to (x, y), drawing a segment if the pen is down.
  moveTo(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new LogoError('turtleTooFar');
    if (this.penDown) {
      this.trail.push({ x1: this.x, y1: this.y, x2: x, y2: y, color: this.penColor, width: this.penSize });
    }
    this.x = x;
    this.y = y;
  }

  state() {
    return { x: this.x, y: this.y, heading: this.heading, visible: this.visible };
  }
}

// The states of a turtle, one after each move, turn, clearscreen, hide and show, for replaying
// its drawing. A run may make a million of them, so they are packed in typed arrays, 33 bytes
// each: position and heading, the segments on the screen then as a range of the turtle's trail
// (never a copy of it), and whether the turtle shows. at(i) unpacks state i as
// { turtle: { x, y, heading, visible }, segments }, the shape render() draws.
export class TurtleStates {
  constructor(trail) {
    this.trail = trail;
    this.length = 0;
    this.grow(256);
  }

  // Room for capacity states, keeping the ones recorded.
  grow(capacity) {
    const { positions, ranges, shown } = this;
    this.positions = new Float64Array(3 * capacity);
    this.ranges = new Uint32Array(2 * capacity);
    this.shown = new Uint8Array(capacity);
    if (positions) {
      this.positions.set(positions);
      this.ranges.set(ranges);
      this.shown.set(shown);
    }
  }

  record(turtle) {
    const i = this.length;
    if (i === this.shown.length) this.grow(2 * i);
    this.positions[3 * i] = turtle.x;
    this.positions[3 * i + 1] = turtle.y;
    this.positions[3 * i + 2] = turtle.heading;
    this.ranges[2 * i] = turtle.cleared;
    this.ranges[2 * i + 1] = turtle.trail.length;
    this.shown[i] = turtle.visible ? 1 : 0;
    this.length = i + 1;
  }

  // State i (negative counts from the end, as for arrays), or undefined when there is none.
  at(index) {
    const i = index < 0 ? index + this.length : index;
    if (!(i >= 0 && i < this.length)) return undefined;
    const [x, y, heading] = this.positions.subarray(3 * i, 3 * i + 3);
    return {
      turtle: { x, y, heading, visible: this.shown[i] === 1 },
      segments: this.trail.slice(this.ranges[2 * i], this.ranges[2 * i + 1]),
    };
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
