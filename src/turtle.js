// The turtle: position and heading in Logo coordinates, plus the segments it has drawn.
// Origin in the centre, y grows upwards, heading 0 is north and grows clockwise (degrees).

import { LogoError } from './errors.js';

export class Turtle {
  constructor() {
    this.x = 0;
    this.y = 0;
    this.heading = 0;
    this.segments = [];
  }

  forward(distance) {
    const radians = (this.heading * Math.PI) / 180;
    const x = this.x + distance * Math.sin(radians);
    const y = this.y + distance * Math.cos(radians);
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new LogoError('turtleTooFar');
    this.segments.push({ x1: this.x, y1: this.y, x2: x, y2: y });
    this.x = x;
    this.y = y;
  }

  state() {
    return { x: this.x, y: this.y, heading: this.heading };
  }
}
