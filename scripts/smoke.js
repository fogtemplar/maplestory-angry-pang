const fs = require('fs');

const code = fs.readFileSync('game.js', 'utf8');
const handlers = new Map();
const elements = new Map();
let rafCallback = null;
let now = 0;
let timerId = 0;
const timers = new Map();

function contextStub() {
  return new Proxy({}, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === 'createLinearGradient') return () => ({ addColorStop() {} });
      return (...args) => {
        for (const arg of args) {
          if (typeof arg === 'number' && !Number.isFinite(arg)) {
            throw new Error(`non-finite canvas argument for ${String(prop)}`);
          }
        }
      };
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    }
  });
}

function element(id) {
  if (!elements.has(id)) {
    elements.set(id, {
      id,
      hidden: false,
      textContent: '',
      className: '',
      style: {},
      classList: { add() {}, remove() {} },
      appendChild() {},
      remove() {},
      addEventListener(type, fn) { handlers.set(`${id}:${type}`, fn); },
      setPointerCapture() {},
      releasePointerCapture() {},
      getContext: () => contextStub(),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 360, height: 640 }),
      width: id === 'next' ? 180 : 1440,
      height: id === 'next' ? 180 : 2560
    });
  }
  return elements.get(id);
}

global.document = {
  hidden: false,
  getElementById: element,
  createElement: () => element(`created-${Math.random()}`),
  addEventListener(type, fn) { handlers.set(`document:${type}`, fn); }
};
global.window = {
  addEventListener(type, fn) { handlers.set(`window:${type}`, fn); }
};
global.performance = { now: () => 0 };
global.requestAnimationFrame = (fn) => {
  rafCallback = fn;
  return 1;
};
global.setTimeout = (fn, delay = 0) => {
  timerId += 1;
  timers.set(timerId, { fn, due: now + delay });
  return timerId;
};
global.clearTimeout = (id) => {
  timers.delete(id);
};

Function(code)();

function eventAt(x, y) {
  return { pointerId: 1, clientX: x, clientY: y, preventDefault() {} };
}

function advance(frames) {
  for (let i = 0; i < frames; i++) {
    now += 16.67;
    for (const [id, timer] of Array.from(timers)) {
      if (timer.due <= now) {
        timers.delete(id);
        timer.fn();
      }
    }
    rafCallback(now);
  }
}

function launchShot() {
  handlers.get('game:pointerdown')(eventAt(71, 518));
  handlers.get('game:pointermove')(eventAt(26, 552));
  handlers.get('game:pointerup')(eventAt(26, 552));
}

const initialShots = String(element('shotsLeft').textContent);
launchShot();
advance(90);

const afterLaunchShots = String(element('shotsLeft').textContent);
if (element('overlay').hidden !== true) {
  throw new Error('overlay should be hidden during active gameplay');
}
if (initialShots !== '3') {
  throw new Error(`expected 3 starting shots, got ${initialShots}`);
}
if (afterLaunchShots !== '2') {
  throw new Error(`expected launch to consume one shot, got ${afterLaunchShots}`);
}
if (String(element('score').textContent) === '') {
  throw new Error('score HUD should stay populated after flight simulation');
}
if (String(element('stars').textContent) !== '0') {
  throw new Error('stars should start at 0 before stage clear');
}

advance(540);
launchShot();
handlers.get('game:pointerdown')(eventAt(190, 330));
advance(180);

const afterSecondLaunchShots = String(element('shotsLeft').textContent);
if (afterSecondLaunchShots !== '1') {
  throw new Error(`expected second launch to consume one shot, got ${afterSecondLaunchShots}`);
}

console.log('smoke-ok');
