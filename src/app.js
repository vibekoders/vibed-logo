// UI wiring: the editor, the Run button (and Ctrl+Enter anywhere on the page), the status
// line, the output panel and the canvas.

import { commands } from './commands.js';
import { formatMessage } from './errors.js';
import { run } from './interpreter.js';
import { render } from './render.js';

const editor = document.querySelector('#editor');
const canvas = document.querySelector('#canvas');
const runButton = document.querySelector('#run');
const status = document.querySelector('#status');
const output = document.querySelector('#output');

// The UI language. Messages are still English, but names they list (e.g. colours) follow it.
const UI_LANG = 'hu';

// The editor starts with the Hungarian example of forward, taken from the command table.
editor.value = commands.find((command) => command.id === 'forward').example.hu;

let result = run('');

function execute() {
  result = run(editor.value);
  render(canvas, result);
  output.textContent = result.output.join('\n');
  if (result.error) {
    const { code, params, line } = result.error;
    status.textContent = `${line}. sor: ${formatMessage(code, params, UI_LANG)}`;
    status.classList.add('error');
  } else {
    status.textContent = 'Kész!';
    status.classList.remove('error');
  }
}

runButton.addEventListener('click', execute);
document.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    execute();
  }
});
new ResizeObserver(() => render(canvas, result)).observe(canvas);

// Moving the window to a screen with another pixel ratio keeps the CSS size, so the resize
// observer stays quiet: watch the current ratio and redraw sharp when it stops matching.
function watchPixelRatio() {
  const ratio = globalThis.devicePixelRatio || 1;
  matchMedia(`(resolution: ${ratio}dppx)`).addEventListener('change', () => {
    render(canvas, result);
    watchPixelRatio();
  }, { once: true });
}
watchPixelRatio();
