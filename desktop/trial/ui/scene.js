// The page on the desktop: a painting, six walking characters, a button that counts and a text. Everything that changes
// is drawn in `draw`, so the number of its calls is the number of frames painted, and a paused page paints none.

const byId = (id) => document.getElementById(id);
const COLOURS = ['#d9604c', '#4f86c6', '#6aa84f', '#c79a2e', '#8e6bbf', '#3f9c94'];
const PIXEL = 6;
const CELLS = { wide: 12, high: 18 };

const now = { frames: 0, clicks: 0, usage: byId('usage').textContent, paused: false, steps: 12, dirty: true };
let characters = [];
let area = { x: 0, y: 0, width: innerWidth, height: innerHeight };
let timer = 0;
let asked = 0;

globalThis.homeTrialCounts = () => ({ frames: now.frames, clicks: now.clicks });

globalThis.homeTrialButton = () => {
  const { left, top, width, height } = byId('count').getBoundingClientRect();
  return { x: Math.round(left + width / 2), y: Math.round(top + height / 2) };
};

/** Repeats the same numbers for the same seed, so every painting is the same. */
function numbers(seed) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

function paint() {
  const canvas = byId('painting');
  const scale = devicePixelRatio;
  canvas.width = Math.round(innerWidth * scale);
  canvas.height = Math.round(innerHeight * scale);
  const brush = canvas.getContext('2d');
  brush.scale(scale, scale);
  const sky = brush.createLinearGradient(0, 0, 0, innerHeight);
  for (const [at, colour] of [[0, '#22334a'], [0.45, '#b0697a'], [0.62, '#f0b48a'], [1, '#f7dca8']]) sky.addColorStop(at, colour);
  brush.fillStyle = sky;
  brush.fillRect(0, 0, innerWidth, innerHeight);
  const next = numbers(505);
  for (const [height, colour] of [[0.55, '#6d6a8c'], [0.66, '#4a5f78'], [0.78, '#2f4f57']]) {
    brush.fillStyle = colour;
    brush.beginPath();
    brush.moveTo(0, innerHeight);
    for (let x = 0; x <= innerWidth + 80; x += 80) brush.lineTo(x, innerHeight * (height - 0.07 * next()));
    brush.lineTo(innerWidth, innerHeight);
    brush.fill();
  }
  // strokes of a brush over all of it, so that it is a full picture and not a few flat areas
  for (let stroke = 0; stroke < 4000; stroke += 1) {
    brush.fillStyle = `rgb(255 240 210 / ${(next() * 5).toFixed(1)}%)`;
    brush.fillRect(next() * innerWidth, next() * innerHeight, 10 + next() * 60, 1 + next() * 3);
  }
}

/** Returns a picture of one character of blocks. `step` 0 and 1 are the two positions of its legs. */
function characterPicture(colour, step) {
  const canvas = document.createElement('canvas');
  canvas.width = CELLS.wide * PIXEL;
  canvas.height = CELLS.high * PIXEL;
  const brush = canvas.getContext('2d');
  const block = (x, y, width, height, fill) => {
    brush.fillStyle = fill;
    brush.fillRect(x * PIXEL, y * PIXEL, width * PIXEL, height * PIXEL);
  };
  block(3, 0, 6, 2, '#3b2a20');
  block(3, 2, 6, 5, '#f1c9a5');
  block(4, 4, 1, 1, '#22201d');
  block(7, 4, 1, 1, '#22201d');
  block(2, 7, 8, 6, colour);
  block(1, 7 + step, 1, 5, '#f1c9a5');
  block(10, 8 - step, 1, 5, '#f1c9a5');
  block(3, 13, 2, 5 - step, '#2d3440');
  block(7, 13, 2, 4 + step, '#2d3440');
  return canvas;
}

function makeCharacters() {
  // every picture is drawn once: a step only moves one and puts the other out of sight, which costs less than drawing
  characters = COLOURS.map((colour, index) => {
    const pictures = [0, 1].map((step) => characterPicture(colour, step));
    byId('characters').append(...pictures);
    return { pictures, offset: index / COLOURS.length, speed: 40 + index * 9 };
  });
}

function moveCharacters(time) {
  const width = area.width - CELLS.wide * PIXEL;
  for (const [index, { pictures, offset, speed }] of characters.entries()) {
    const way = (offset * 2 * width + (time / 1000) * speed) % (2 * width);
    const x = area.x + (way < width ? way : 2 * width - way);
    const y = area.y + area.height - CELLS.high * PIXEL - 12 - (index % 3) * 34;
    const step = Math.floor(time / 250 + index) % 2;
    pictures[step].style.transform = `translate(${Math.round(x)}px, ${y}px)`;
    pictures[1 - step].style.transform = `translate(${-CELLS.wide * PIXEL}px, 0)`;
  }
}

function draw(time) {
  asked = 0;
  if (now.paused) return;
  now.frames += 1;
  moveCharacters(time);
  if (now.dirty) {
    now.dirty = false;
    byId('clicks').textContent = now.clicks === 1 ? '1 click' : `${now.clicks} clicks`;
    byId('usage').textContent = now.usage;
  }
  if (now.steps === 0) ask();
}

function ask() {
  asked ||= requestAnimationFrame(draw);
}

/** Starts or stops the clock that asks for frames. */
function run() {
  clearInterval(timer);
  if (now.paused) {
    cancelAnimationFrame(asked);
    asked = 0;
    return;
  }
  ask();
  if (now.steps > 0) timer = setInterval(ask, 1000 / now.steps);
}

function place() {
  const panel = byId('panel').style;
  panel.left = `${area.x + Math.round(area.width * 0.56)}px`;
  panel.top = `${area.y + Math.round(area.height * 0.14)}px`;
  panel.visibility = 'visible';
}

byId('count').addEventListener('click', () => {
  now.clicks += 1;
  now.dirty = true;
});
addEventListener('resize', paint);
trial.on('scene', ({ label, steps, note, workArea }) => {
  byId('way').textContent = label;
  byId('note').textContent = note;
  byId('note').hidden = !note;
  now.steps = steps;
  area = workArea;
  place();
  run();
});
trial.on('usage', (text) => {
  now.usage = text;
  now.dirty = true;
});
trial.on('pause', (paused) => {
  now.paused = paused;
  run();
});

paint();
makeCharacters();
run();
