const fs = require('fs');

const originalCode = fs.readFileSync('game.js', 'utf8');

function runStage(stage) {
  const handlers = new Map();
  const elements = new Map();
  let rafCallback = null;
  let now = 0;
  let timerId = 0;
  const timers = new Map();
  let finiteChecks = 0;

  function contextStub() {
    return new Proxy({}, {
      get(target, prop) {
        if (prop in target) return target[prop];
        if (prop === 'createLinearGradient') return () => ({ addColorStop() {} });
        return (...args) => {
          for (const arg of args) {
            if (typeof arg === 'number') {
              finiteChecks += 1;
              if (!Number.isFinite(arg)) {
                throw new Error(`stage ${stage}: non-finite canvas argument for ${String(prop)}`);
              }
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
    createElement: () => element(`created-${stage}-${Math.random()}`),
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

  const code = originalCode.replace('let stage = 1;', `let stage = ${stage};`);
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

  function launchAndTapAbility() {
    handlers.get('game:pointerdown')(eventAt(71, 518));
    handlers.get('game:pointermove')(eventAt(24, 554));
    handlers.get('game:pointerup')(eventAt(24, 554));
    advance(18);
    handlers.get('game:pointerdown')(eventAt(190, 330));
    advance(420);
  }

  const initialShots = Number(element('shotsLeft').textContent);
  if (!Number.isFinite(initialShots) || initialShots < 3) {
    throw new Error(`stage ${stage}: unexpected starting shot count ${element('shotsLeft').textContent}`);
  }
  if (stage % 5 === 0 && element('bossHud').hidden) {
    throw new Error(`stage ${stage}: boss HUD should be visible`);
  }

  launchAndTapAbility();
  const afterFirst = Number(element('shotsLeft').textContent);
  if (afterFirst !== initialShots - 1) {
    throw new Error(`stage ${stage}: first launch did not consume a shot`);
  }

  advance(540);
  if (afterFirst > 0 && element('overlay').hidden) {
    launchAndTapAbility();
    const afterSecond = Number(element('shotsLeft').textContent);
    if (afterSecond > afterFirst - 1) {
      throw new Error(`stage ${stage}: second launch did not progress`);
    }
  }

  if (finiteChecks < 200) {
    throw new Error(`stage ${stage}: canvas draw path was not exercised enough`);
  }
  if (String(element('score').textContent) === '') {
    throw new Error(`stage ${stage}: score HUD should stay populated`);
  }
}

for (const stage of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
  runStage(stage);
}

console.log('stress-ok');
