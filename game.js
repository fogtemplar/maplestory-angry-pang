(() => {
  'use strict';

  const W = 1440;
  const H = 2560;
  const GROUND_Y = 2294;
  const MAX_STAGE = 10;
  const CRITICAL_KILL_COUNT = 8;
  const GRAVITY = 1950;
  const FIXED_DT = 1 / 60;
  const MAX_STEPS = 3;
  const MAX_PULL = 310;
  const LAUNCH_POWER = 7.1;
  const SLEEP_SPEED = 18;
  const MAX_DEBRIS = 120;
  const DEBRIS_POOL_LIMIT = 180;
  const BROAD_CELL = 260;
  const BLOCK_SPRITE_CACHE_LIMIT = 80;
  const CHARACTER_SPRITE_CACHE_LIMIT = 96;
  const MAPLE_PROJECTILE_SCALE = 3.35;
  const MAPLE_MONSTER_SCALE = 3.45;
  const MAPLE_BOSS_SCALE = 3.38;
  const STACK_MONSTER_SCALE = 2.15;
  const WORLD_BOUNDS = { left: -280, right: W + 300, bottom: H + 360 };

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d', { alpha: false });
  const nextCanvas = document.getElementById('next');
  const nextCtx = nextCanvas.getContext('2d');
  const backgroundCanvas = document.createElement('canvas');
  backgroundCanvas.width = W;
  backgroundCanvas.height = H;
  const backgroundCtx = backgroundCanvas.getContext('2d', { alpha: false });
  const effectLayer = document.getElementById('effectLayer');
  const overlay = document.getElementById('overlay');
  const overlayTitle = document.getElementById('overlayTitle');
  const overlayText = document.getElementById('overlayText');
  const resumeButton = document.getElementById('resumeButton');
  const retryButton = document.getElementById('retryButton');
  const rankButton = document.getElementById('rankButton');
  const muteButton = document.getElementById('muteButton');
  const pauseButton = document.getElementById('pauseButton');
  const toast = document.getElementById('gameToast');
  const hud = {
    level: document.getElementById('level'),
    score: document.getElementById('score'),
    target: document.getElementById('target'),
    shots: document.getElementById('shotsLeft'),
    power: document.getElementById('power'),
    stars: document.getElementById('stars')
  };
  const bossHud = document.getElementById('bossHud');
  const bossName = document.getElementById('bossName');
  const bossHpFill = document.getElementById('bossHpFill');
  const bossHpText = document.getElementById('bossHpText');

  const shooter = { x: 190, y: 2182 };
  const pouchRest = { x: shooter.x + 34, y: shooter.y - 112 };
  const projectileAssets = [
    { key: 'slime', name: 'Slime Shot', color: '#80d75f' },
    { key: 'orange-mushroom', name: 'Orange Shroom Bomb', color: '#ffca42' },
    { key: 'pig', name: 'Pig Dash', color: '#6db2ff' },
    { key: 'octopus', name: 'Octopus Split', color: '#ff6969' },
    { key: 'stone-golem', name: 'Stone Golem Drop', color: '#c782ff' }
  ];
  const monsterAssetKeys = ['slime', 'orange-mushroom', 'pig', 'octopus', 'stone-golem'];
  const bossAssets = [
    { key: 'mano', name: 'Mano' },
    { key: 'mushmom', name: 'Mushmom' },
    { key: 'dyle', name: 'Dyle' },
    { key: 'stumpy', name: 'Stumpy' },
    { key: 'faust', name: 'Faust' }
  ];
  const mapAssets = ['lith-harbor', 'henesys', 'kerning-city', 'perion', 'ellinia', 'sleepywood'];
  const birdColors = projectileAssets.map((asset) => asset.color);
  const birdNames = projectileAssets.map((asset) => asset.name);
  const monsterColors = ['#79d965', '#ffb456', '#7ab3ff', '#d08dff', '#5fd7c8'];
  const bossNames = bossAssets.map((asset) => asset.name);
  const effectsPool = [];
  const blockSpriteCache = new Map();
  const characterSpriteCache = new Map();
  const debrisPool = [];

  let stage = 1;
  let score = 0;
  let targetScore = 0;
  let stageStars = 0;
  let killedEnemies = 0;
  let shotsLeft = 0;
  let birds = [];
  let blocks = [];
  let enemies = [];
  let debris = [];
  let projectile = null;
  let boss = null;
  let dragging = false;
  let dragPoint = { ...pouchRest };
  let pointerId = null;
  let rectCache = null;
  let paused = false;
  let muted = false;
  let backgroundStage = 0;
  let settlingTimer = 0;
  let settlingElapsed = 0;
  let levelState = 'ready';
  let accumulator = 0;
  let lastTime = performance.now();
  let physicsFrame = 0;
  let blockGridCache = null;
  let blockGridFrame = -1;
  let pairVisitStamp = 0;
  let circleVisitStamp = 0;
  const reusableBlockGrid = new Map();
  const gridBucketPool = [];
  const pairVisitMarks = new Map();
  let toastTimer = 0;
  let assetRevision = 0;
  const projectileImages = projectileAssets.map((asset) => loadLocalImage(`assets/monsters/${asset.key}/stand-0.png`));
  const monsterImages = monsterAssetKeys.map((key) => loadLocalImage(`assets/monsters/${key}/move-0.png`));
  const bossImages = bossAssets.map((asset) => loadLocalImage(`assets/monsters/${asset.key}/stand-0.png`));
  const mapImages = mapAssets.map((key) => loadLocalImage(`assets/maps/${key}.png`, true));

  function clamp(n, min, max) {
    return Math.max(min, Math.min(max, n));
  }

  function hypot(x, y) {
    return Math.hypot(x, y);
  }

  function fmt(n) {
    return Math.round(n).toLocaleString('ko-KR');
  }

  function rand(seed) {
    const x = Math.sin(seed * 999.7) * 10000;
    return x - Math.floor(x);
  }

  function loadLocalImage(src, isBackground = false) {
    if (typeof Image === 'undefined') return null;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      img.ready = true;
      assetRevision += 1;
      if (isBackground) backgroundStage = 0;
    };
    img.onerror = () => {
      img.failed = true;
    };
    img.src = src;
    return img;
  }

  function imageReady(img) {
    return Boolean(img && !img.failed && (img.ready || img.complete) && img.naturalWidth > 0 && img.naturalHeight > 0);
  }

  function stageConfig(n) {
    const bossStage = n % 5 === 0;
    return {
      bossStage,
      target: 1800 + n * 520 + (bossStage ? 2200 : 0),
      birds: bossStage ? 5 : clamp(3 + Math.floor(n / 4), 3, 6),
      hpScale: 1 + n * 0.08,
      template: n % 4
    };
  }

  function material(kind, hpScale) {
    const table = {
      wood: { color: '#b9793d', edge: '#6c3d1f', hp: 88, mass: 1.25, bounce: 0.14 },
      glass: { color: '#8fd3e8', edge: '#3f8ca4', hp: 52, mass: 0.84, bounce: 0.19 },
      stone: { color: '#8e9aa1', edge: '#515c62', hp: 138, mass: 1.9, bounce: 0.1 }
    };
    const base = table[kind] || table.wood;
    return { ...base, hp: base.hp * hpScale };
  }

  function resetStage(keepScore = true) {
    const cfg = stageConfig(stage);
    blocks.length = 0;
    enemies.length = 0;
    clearDebris();
    projectile = null;
    boss = null;
    dragging = false;
    pointerId = null;
    invalidateBlockGrid();
    settlingTimer = 0;
    settlingElapsed = 0;
    levelState = 'ready';
    shotsLeft = cfg.birds;
    targetScore = cfg.target;
    stageStars = 0;
    killedEnemies = 0;
    birds = Array.from({ length: cfg.birds }, (_, i) => (stage + i * 2) % birdColors.length);
    if (!keepScore) score = 0;

    buildStage(cfg);
    if (cfg.bossStage) addBoss(cfg);
    hideOverlay();
    updateHud();
    drawNext();
    showToast(cfg.bossStage ? `${boss.name} 라운드: 구조물을 부숴 보스 HP를 깎으세요.` : '새총을 뒤로 당겨 발사하세요. 비행 중 탭하면 특수 능력 발동.');
  }

  function buildStage(cfg) {
    const baseX = 1050;
    const baseY = GROUND_Y;
    const hp = cfg.hpScale;
    const template = cfg.template;
    if (template === 0) {
      addTower(baseX - 140, baseY, 3, hp);
      addTower(baseX + 160, baseY, 3, hp);
      addBlock(baseX + 10, baseY - 498, 430, 58, 'wood', hp);
      addEnemy(baseX + 10, baseY - 590, 54, hp);
    } else if (template === 1) {
      addTower(baseX - 230, baseY, 2, hp);
      addTower(baseX + 10, baseY, 4, hp);
      addTower(baseX + 250, baseY, 2, hp);
      addBlock(baseX + 10, baseY - 662, 520, 58, 'stone', hp);
      addEnemy(baseX - 230, baseY - 360, 50, hp);
      addEnemy(baseX + 250, baseY - 360, 50, hp);
    } else if (template === 2) {
      for (let i = 0; i < 4; i++) {
        addBlock(baseX - 220 + i * 150, baseY - 70, 116, 140, i % 2 ? 'glass' : 'wood', hp);
      }
      addBlock(baseX + 5, baseY - 184, 610, 58, 'stone', hp);
      addBlock(baseX - 120, baseY - 320, 96, 210, 'wood', hp);
      addBlock(baseX + 130, baseY - 320, 96, 210, 'wood', hp);
      addBlock(baseX + 5, baseY - 456, 360, 54, 'glass', hp);
      addEnemy(baseX + 5, baseY - 270, 52, hp);
      addEnemy(baseX + 5, baseY - 540, 48, hp);
    } else {
      addBlock(baseX - 260, baseY - 80, 120, 160, 'stone', hp);
      addBlock(baseX + 260, baseY - 80, 120, 160, 'stone', hp);
      addBlock(baseX - 132, baseY - 228, 94, 220, 'wood', hp);
      addBlock(baseX + 132, baseY - 228, 94, 220, 'wood', hp);
      addBlock(baseX, baseY - 384, 480, 58, 'wood', hp);
      addBlock(baseX, baseY - 520, 90, 220, 'glass', hp);
      addEnemy(baseX - 150, baseY - 478, 48, hp);
      addEnemy(baseX + 150, baseY - 478, 48, hp);
    }

    const extra = clamp(Math.floor(stage / 3), 0, 6);
    for (let i = 0; i < extra; i++) {
      const x = 830 + rand(stage * 17 + i) * 500;
      const y = GROUND_Y - 710 - i * 66;
      addBlock(x, y, 76 + rand(i + stage) * 64, 52, i % 2 ? 'glass' : 'wood', hp);
      if (i % 2 === 1) addEnemy(x + 12, y - 78, 42, hp);
    }
  }

  function addTower(x, baseY, floors, hpScale) {
    for (let i = 0; i < floors; i++) {
      const y = baseY - 78 - i * 166;
      addBlock(x - 42, y, 72, 156, i % 2 ? 'glass' : 'wood', hpScale);
      addBlock(x + 42, y, 72, 156, i % 2 ? 'glass' : 'wood', hpScale);
      addBlock(x, y - 94, 214, 52, i === floors - 1 ? 'stone' : 'wood', hpScale);
    }
    addEnemy(x, baseY - floors * 166 - 36, 48, hpScale);
  }

  function addBlock(x, y, w, h, kind, hpScale) {
    const mat = material(kind, hpScale);
    const mass = mat.mass * (w * h) / 12000;
    blocks.push({
      x, y, w, h,
      px: x, py: y,
      vx: 0, vy: 0,
      angle: 0, av: 0,
      mass, invMass: 1 / mass,
      hp: mat.hp, maxHp: mat.hp,
      bounce: mat.bounce,
      alive: true,
      sleep: 0,
      settled: true,
      kind,
      color: mat.color,
      edge: mat.edge
    });
  }

  function addEnemy(x, y, r, hpScale) {
    const mass = (r * r) / 1500;
    const type = enemies.length % monsterColors.length;
    enemies.push({
      x, y, r,
      px: x, py: y,
      vx: 0, vy: 0,
      mass, invMass: 1 / mass,
      hp: (86 + stage * 8) * hpScale,
      maxHp: (86 + stage * 8) * hpScale,
      alive: true,
      sleep: 0,
      settled: true,
      type,
      blink: rand(x + y) * 10
    });
  }

  function addBoss(cfg) {
    boss = {
      x: 1120,
      y: 760,
      r: 148,
      hp: 920 + stage * 135,
      maxHp: 920 + stage * 135,
      type: Math.floor(stage / 5 - 1) % bossAssets.length,
      name: bossNames[Math.floor(stage / 5 - 1) % bossNames.length],
      wobble: 0
    };
    addBlock(1120, 980, 420, 64, 'stone', cfg.hpScale);
    addBlock(900, 1130, 72, 300, 'stone', cfg.hpScale);
    addBlock(1340, 1130, 72, 300, 'stone', cfg.hpScale);
  }

  function pointerToWorld(ev) {
    const rect = rectCache || canvas.getBoundingClientRect();
    return {
      x: (ev.clientX - rect.left) / rect.width * W,
      y: (ev.clientY - rect.top) / rect.height * H
    };
  }

  function onPointerDown(ev) {
    if (paused) return;
    if (projectile && levelState === 'flying') {
      activateAbility();
      ev.preventDefault();
      return;
    }
    if (levelState !== 'ready' || shotsLeft <= 0 || projectile) return;
    rectCache = canvas.getBoundingClientRect();
    const p = pointerToWorld(ev);
    if (hypot(p.x - pouchRest.x, p.y - pouchRest.y) <= 290) {
      dragging = true;
      pointerId = ev.pointerId;
      canvas.setPointerCapture?.(pointerId);
      dragPoint = limitPull(p);
      updateHud();
      ev.preventDefault();
    }
  }

  function onPointerMove(ev) {
    if (!dragging || ev.pointerId !== pointerId) return;
    dragPoint = limitPull(pointerToWorld(ev));
    updateHud();
    ev.preventDefault();
  }

  function onPointerUp(ev) {
    if (!dragging || ev.pointerId !== pointerId) return;
    canvas.releasePointerCapture?.(pointerId);
    pointerId = null;
    rectCache = null;
    dragging = false;
    const pullX = pouchRest.x - dragPoint.x;
    const pullY = pouchRest.y - dragPoint.y;
    const pull = hypot(pullX, pullY);
    if (pull < 42) {
      dragPoint = { ...pouchRest };
      updateHud();
      return;
    }
    const type = birds.shift() ?? 0;
    shotsLeft = birds.length;
    projectile = {
      x: pouchRest.x,
      y: pouchRest.y,
      r: type === 4 ? 64 : 52,
      vx: pullX * LAUNCH_POWER,
      vy: pullY * LAUNCH_POWER,
      type,
      mass: type === 4 ? 4.4 : 2.2,
      invMass: type === 4 ? 1 / 4.4 : 1 / 2.2,
      age: 0,
      spin: 0,
      abilityUsed: false,
      alive: true
    };
    levelState = 'flying';
    settlingTimer = 0;
    settlingElapsed = 0;
    pulseSound(180, 0.055);
    drawNext();
    updateHud();
  }

  function limitPull(p) {
    const dx = p.x - pouchRest.x;
    const dy = p.y - pouchRest.y;
    const len = hypot(dx, dy);
    if (len <= MAX_PULL) return p;
    return {
      x: pouchRest.x + dx / len * MAX_PULL,
      y: pouchRest.y + dy / len * MAX_PULL
    };
  }

  function activateAbility() {
    if (!projectile || projectile.abilityUsed) return;
    projectile.abilityUsed = true;
    const type = projectile.type;
    if (type === 1) {
      explode(projectile.x, projectile.y, 265, 520);
      projectile.alive = false;
      projectile = null;
      levelState = 'settling';
      settlingElapsed = 0;
      showToast('Bomb Shroom 폭발!');
    } else if (type === 2) {
      projectile.vx *= 1.72;
      projectile.vy *= 0.76;
      showToast('Dash Pig 가속!');
    } else if (type === 3) {
      const base = projectile;
      projectile = null;
      for (let i = -1; i <= 1; i++) {
        const bit = acquireDebris();
        bit.kind = 'mini';
        bit.x = base.x;
        bit.y = base.y + i * 22;
        bit.vx = base.vx * 0.92;
        bit.vy = base.vy + i * 260;
        bit.r = 28;
        bit.mass = 0.8;
        bit.invMass = 1 / 0.8;
        bit.type = base.type;
        bit.life = 2.4;
        bit.hit = false;
        debris.push(bit);
      }
      levelState = 'settling';
      settlingElapsed = 0;
      showToast('Split Octo 분열!');
    } else if (type === 4) {
      projectile.mass = 7.8;
      projectile.invMass = 1 / projectile.mass;
      projectile.r = 76;
      projectile.vy += 720;
      showToast('Heavy Golem 낙하!');
    } else {
      projectile.vy -= 520;
      showToast('Slime Shot 반동 점프!');
    }
    pulseSound(420, 0.07);
  }

  function step(dt) {
    if (paused) return;
    physicsFrame += 1;
    if (projectile) updateProjectile(dt);
    updateDebris(dt);
    integrateBodies(dt);
    solveWorld(dt);
    updateBoss(dt);
    cleanup();
    wakeUnsupportedBodies();
    updateSettling(dt);
  }

  function integrateBodies(dt) {
    for (const block of blocks) {
      if (!block.alive) continue;
      if (block.settled) {
        block.px = block.x;
        block.py = block.y;
        continue;
      }
      block.px = block.x;
      block.py = block.y;
      block.vy += GRAVITY * dt;
      block.x += block.vx * dt;
      block.y += block.vy * dt;
      block.angle += block.av * dt;
      block.vx *= 0.997;
      block.av *= 0.988;
    }
    invalidateBlockGrid();
    for (const enemy of enemies) {
      if (!enemy.alive) continue;
      if (enemy.settled) {
        enemy.px = enemy.x;
        enemy.py = enemy.y;
        enemy.blink += dt;
        continue;
      }
      enemy.px = enemy.x;
      enemy.py = enemy.y;
      enemy.blink += dt;
      enemy.vy += GRAVITY * dt;
      enemy.x += enemy.vx * dt;
      enemy.y += enemy.vy * dt;
      enemy.vx *= 0.996;
    }
  }

  function updateProjectile(dt) {
    projectile.age += dt;
    projectile.vy += GRAVITY * dt;
    projectile.x += projectile.vx * dt;
    projectile.y += projectile.vy * dt;
    projectile.spin += projectile.vx * dt * 0.018;
    projectile.vx *= 0.999;

    collideCircleGround(projectile, 0.36);
    forEachBlockNearCircle(getBlockGrid(), projectile, (block) => {
      if (circleVsBlock(projectile, block, true)) invalidateBlockGrid();
    });
    for (const enemy of enemies) circleVsEnemy(projectile, enemy, true);
    if (boss) circleVsBoss(projectile);

    const slow = hypot(projectile.vx, projectile.vy) < 62 && projectile.age > 1.6;
    if (!projectile.alive || slow || projectile.age > 7.5 || projectile.y > WORLD_BOUNDS.bottom || projectile.x > WORLD_BOUNDS.right) {
      projectile = null;
      levelState = 'settling';
      settlingElapsed = 0;
      updateHud();
    }
  }

  function updateDebris(dt) {
    for (const bit of debris) {
    if (bit.kind !== 'mini') {
        bit.life -= dt;
        bit.vy += GRAVITY * dt * 0.55;
        bit.x += bit.vx * dt;
        bit.y += bit.vy * dt;
        bit.a += bit.av * dt;
        continue;
      }
      bit.life -= dt;
      bit.vy += GRAVITY * dt;
      bit.x += bit.vx * dt;
      bit.y += bit.vy * dt;
      collideCircleGround(bit, 0.2);
      forEachBlockNearCircle(getBlockGrid(), bit, (block) => {
        if (circleVsBlock(bit, block, true, 0.55)) invalidateBlockGrid();
      });
      for (const enemy of enemies) circleVsEnemy(bit, enemy, true, 0.55);
    }
  }

  function solveWorld(dt) {
    const activeBodies = blocks.length + enemies.length + (projectile ? 1 : 0);
    const iterations = activeBodies > 44 ? 2 : activeBodies > 30 ? 3 : 4;
    for (let i = 0; i < iterations; i++) {
      for (const block of blocks) collideBlockGround(block);
      for (const enemy of enemies) collideCircleGround(enemy, 0.24);
      invalidateBlockGrid();

      let blockGrid = getBlockGrid();
      let pairCollision = false;
      forEachNearbyBlockPair(blockGrid, (a, b) => {
        if (blockVsBlock(a, b)) pairCollision = true;
      });
      if (pairCollision) invalidateBlockGrid();

      for (const enemy of enemies) {
        if (!enemy.alive) continue;
        if (enemy.settled) continue;
        blockGrid = getBlockGrid();
        forEachBlockNearCircle(blockGrid, enemy, (block) => {
          if (circleVsBlock(enemy, block, false)) invalidateBlockGrid();
        });
      }
    }

    for (const block of blocks) damageFromMotion(block, dt);
    for (const enemy of enemies) damageFromMotion(enemy, dt);
  }

  function buildBlockGrid() {
    recycleBlockGrid();
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];
      if (!block.alive) continue;
      const bounds = blockCellBounds(block);
      const minX = bounds.minX;
      const maxX = bounds.maxX;
      const minY = bounds.minY;
      const maxY = bounds.maxY;
      for (let gx = minX; gx <= maxX; gx++) {
        for (let gy = minY; gy <= maxY; gy++) {
          const key = cellKey(gx, gy);
          let bucket = reusableBlockGrid.get(key);
          if (!bucket) {
            bucket = gridBucketPool.pop() || [];
            reusableBlockGrid.set(key, bucket);
          }
          bucket.push(i);
        }
      }
    }
    return reusableBlockGrid;
  }

  function recycleBlockGrid() {
    for (const bucket of reusableBlockGrid.values()) {
      bucket.length = 0;
      gridBucketPool.push(bucket);
    }
    reusableBlockGrid.clear();
  }

  function getBlockGrid() {
    if (blockGridFrame !== physicsFrame) {
      blockGridCache = buildBlockGrid();
      blockGridFrame = physicsFrame;
    }
    return blockGridCache;
  }

  function invalidateBlockGrid() {
    blockGridCache = null;
    blockGridFrame = -1;
  }

  function forEachNearbyBlockPair(grid, callback) {
    pairVisitStamp += 1;
    for (const bucket of grid.values()) {
      for (let a = 0; a < bucket.length; a++) {
        for (let b = a + 1; b < bucket.length; b++) {
          const ia = bucket[a];
          const ib = bucket[b];
          const key = ia < ib ? pairKey(ia, ib) : pairKey(ib, ia);
          if (pairVisitMarks.get(key) === pairVisitStamp) continue;
          pairVisitMarks.set(key, pairVisitStamp);
          callback(blocks[ia], blocks[ib]);
        }
      }
    }
  }

  function forEachBlockNearCircle(grid, circle, callback) {
    const minX = Math.floor((circle.x - circle.r) / BROAD_CELL);
    const maxX = Math.floor((circle.x + circle.r) / BROAD_CELL);
    const minY = Math.floor((circle.y - circle.r) / BROAD_CELL);
    const maxY = Math.floor((circle.y + circle.r) / BROAD_CELL);
    circleVisitStamp += 1;
    for (let gx = minX; gx <= maxX; gx++) {
      for (let gy = minY; gy <= maxY; gy++) {
        const bucket = grid.get(cellKey(gx, gy));
        if (!bucket) continue;
        for (const index of bucket) {
          const block = blocks[index];
          if (block._queryStamp === circleVisitStamp) continue;
          block._queryStamp = circleVisitStamp;
          callback(block);
        }
      }
    }
  }

  function blockCellBounds(block) {
    return {
      minX: Math.floor((block.x - block.w / 2) / BROAD_CELL),
      maxX: Math.floor((block.x + block.w / 2) / BROAD_CELL),
      minY: Math.floor((block.y - block.h / 2) / BROAD_CELL),
      maxY: Math.floor((block.y + block.h / 2) / BROAD_CELL)
    };
  }

  function cellKey(x, y) {
    return (x + 64) * 128 + (y + 64);
  }

  function pairKey(a, b) {
    return a * 128 + b;
  }

  function blockVsBlock(a, b) {
    if (Math.abs(a.x - b.x) > (a.w + b.w) / 2 || Math.abs(a.y - b.y) > (a.h + b.h) / 2) return false;
    if (a.settled && b.settled) return false;
    const overlapX = (a.w + b.w) / 2 - Math.abs(a.x - b.x);
    const overlapY = (a.h + b.h) / 2 - Math.abs(a.y - b.y);
    const speed = hypot(a.vx - b.vx, a.vy - b.vy);
    if (speed > 42) {
      wakeBody(a);
      wakeBody(b);
    }
    const invA = bodyInvMass(a);
    const invB = bodyInvMass(b);
    const invSum = invA + invB;
    if (invSum <= 0) return false;
    if (overlapX < overlapY) {
      const nx = a.x < b.x ? -1 : 1;
      separate(a, b, nx, 0, overlapX, invA, invB, invSum);
      impulse(a, b, nx, 0, 0.12);
    } else {
      const ny = a.y < b.y ? -1 : 1;
      separate(a, b, 0, ny, overlapY, invA, invB, invSum);
      impulse(a, b, 0, ny, 0.08);
    }
    return true;
  }

  function circleVsBlock(circle, block, isShot, shotScale = 1) {
    if (!block.alive) return false;
    const cx = clamp(circle.x, block.x - block.w / 2, block.x + block.w / 2);
    const cy = clamp(circle.y, block.y - block.h / 2, block.y + block.h / 2);
    const dx = circle.x - cx;
    const dy = circle.y - cy;
    const d = Math.max(0.001, hypot(dx, dy));
    if (d >= circle.r) return false;
    const nx = dx / d;
    const ny = dy / d;
    const penetration = circle.r - d;
    if (isShot) wakeBody(block);
    const blockInv = bodyInvMass(block);
    const invSum = circle.invMass + blockInv;
    if (invSum > 0) {
      circle.x += nx * penetration * (circle.invMass / invSum);
      circle.y += ny * penetration * (circle.invMass / invSum);
      block.x -= nx * penetration * (blockInv / invSum);
      block.y -= ny * penetration * (blockInv / invSum);
    }
    const relVx = circle.vx - block.vx;
    const relVy = circle.vy - block.vy;
    const impact = Math.abs(relVx * nx + relVy * ny);
    const j = -(1 + block.bounce) * (relVx * nx + relVy * ny) / Math.max(invSum, 0.001);
    if (j > 0) {
      circle.vx += nx * j * circle.invMass;
      circle.vy += ny * j * circle.invMass;
      block.vx -= nx * j * blockInv;
      block.vy -= ny * j * blockInv;
      if (!block.settled) block.av += clamp((cx - block.x) * ny - (cy - block.y) * nx, -90, 90) * 0.006;
    }
    if (impact > 90) hitBlock(block, (impact * 0.08 + (isShot ? 34 : 8)) * shotScale, cx, cy);
    return true;
  }

  function circleVsEnemy(circle, enemy, isShot, shotScale = 1) {
    if (!enemy.alive) return;
    const dx = circle.x - enemy.x;
    const dy = circle.y - enemy.y;
    const minD = circle.r + enemy.r;
    const d = Math.max(0.001, hypot(dx, dy));
    if (d >= minD) return;
    const nx = dx / d;
    const ny = dy / d;
    const penetration = minD - d;
    if (isShot) wakeBody(enemy);
    const enemyInv = bodyInvMass(enemy);
    const invSum = circle.invMass + enemyInv;
    circle.x += nx * penetration * (circle.invMass / invSum);
    circle.y += ny * penetration * (circle.invMass / invSum);
    enemy.x -= nx * penetration * (enemyInv / invSum);
    enemy.y -= ny * penetration * (enemyInv / invSum);
    const relVx = circle.vx - enemy.vx;
    const relVy = circle.vy - enemy.vy;
    const normalSpeed = relVx * nx + relVy * ny;
    const j = -(1 + 0.22) * normalSpeed / Math.max(invSum, 0.001);
    if (j > 0) {
      circle.vx += nx * j * circle.invMass;
      circle.vy += ny * j * circle.invMass;
      enemy.vx -= nx * j * enemyInv;
      enemy.vy -= ny * j * enemyInv;
    }
    const impact = Math.abs(normalSpeed);
    if (impact > 70) hitEnemy(enemy, (impact * 0.11 + (isShot ? 42 : 10)) * shotScale, enemy.x, enemy.y);
  }

  function circleVsBoss(circle) {
    if (!boss || boss.hp <= 0) return;
    const dx = circle.x - boss.x;
    const dy = circle.y - boss.y;
    const minD = circle.r + boss.r;
    const d = Math.max(0.001, hypot(dx, dy));
    if (d >= minD) return;
    const nx = dx / d;
    const ny = dy / d;
    circle.x = boss.x + nx * minD;
    circle.y = boss.y + ny * minD;
    const impact = Math.abs(circle.vx * nx + circle.vy * ny);
    circle.vx = nx * Math.max(240, impact * 0.32);
    circle.vy = ny * Math.max(240, impact * 0.32);
    damageBoss(impact * 0.026, circle.x, circle.y);
  }

  function collideBlockGround(block) {
    if (!block.alive) return;
    if (block.settled) return;
    const bottom = block.y + block.h / 2;
    if (bottom <= GROUND_Y) return;
    const impact = Math.max(0, block.vy);
    block.y -= bottom - GROUND_Y;
    block.vy *= -0.16;
    block.vx *= 0.72;
    block.av *= 0.72;
    if (impact > 180) hitBlock(block, impact * 0.045, block.x, GROUND_Y);
  }

  function collideCircleGround(circle, bounce) {
    if (circle.settled) return;
    if (circle.y + circle.r <= GROUND_Y) return;
    const impact = Math.max(0, circle.vy);
    circle.y = GROUND_Y - circle.r;
    circle.vy *= -bounce;
    circle.vx *= 0.76;
    if (circle.hp && impact > 260) hitEnemy(circle, impact * 0.055, circle.x, circle.y);
  }

  function bodyInvMass(body) {
    return body.settled ? 0 : body.invMass;
  }

  function wakeBody(body) {
    if (!body || !body.settled) return;
    body.settled = false;
    body.sleep = 0;
  }

  function wakeUnsupportedBodies() {
    if (levelState === 'ready') return;
    let changed = false;
    for (const block of blocks) {
      if (!block.alive || !block.settled) continue;
      if (!hasSupport(block)) {
        wakeBody(block);
        block.vy = Math.max(block.vy, 18);
        changed = true;
      }
    }
    for (const enemy of enemies) {
      if (!enemy.alive || !enemy.settled) continue;
      if (!hasSupport(enemy)) {
        wakeBody(enemy);
        enemy.vy = Math.max(enemy.vy, 18);
        changed = true;
      }
    }
    if (changed) invalidateBlockGrid();
  }

  function hasSupport(body) {
    const bottom = bodyBottom(body);
    if (bottom >= GROUND_Y - 5) return true;
    for (const block of blocks) {
      if (block === body || !block.alive || !block.settled) continue;
      if (supportsBody(body, block)) return true;
    }
    for (const enemy of enemies) {
      if (enemy === body || !enemy.alive || !enemy.settled) continue;
      if (supportsBody(body, enemy)) return true;
    }
    return false;
  }

  function supportsBody(body, support) {
    const gap = supportTop(support) - bodyBottom(body);
    if (gap < -30 || gap > 24) return false;
    const overlap = Math.min(bodyRight(body), bodyRight(support)) - Math.max(bodyLeft(body), bodyLeft(support));
    return overlap > Math.min(bodyWidth(body), bodyWidth(support)) * 0.18;
  }

  function bodyLeft(body) {
    return body.r ? body.x - body.r : body.x - body.w / 2;
  }

  function bodyRight(body) {
    return body.r ? body.x + body.r : body.x + body.w / 2;
  }

  function bodyBottom(body) {
    return body.r ? body.y + body.r : body.y + body.h / 2;
  }

  function supportTop(body) {
    return body.r ? body.y - body.r : body.y - body.h / 2;
  }

  function bodyWidth(body) {
    return body.r ? body.r * 2 : body.w;
  }

  function separate(a, b, nx, ny, penetration, invA, invB, invSum) {
    a.x += nx * penetration * (invA / invSum);
    a.y += ny * penetration * (invA / invSum);
    b.x -= nx * penetration * (invB / invSum);
    b.y -= ny * penetration * (invB / invSum);
  }

  function impulse(a, b, nx, ny, bounce) {
    const rvx = a.vx - b.vx;
    const rvy = a.vy - b.vy;
    const speed = rvx * nx + rvy * ny;
    if (speed > 0) return;
    const invA = bodyInvMass(a);
    const invB = bodyInvMass(b);
    const j = -(1 + bounce) * speed / Math.max(invA + invB, 0.001);
    a.vx += nx * j * invA;
    a.vy += ny * j * invA;
    b.vx -= nx * j * invB;
    b.vy -= ny * j * invB;
    const damage = Math.abs(speed) * 0.035;
    if (damage > 7) {
      hitBlock(a, damage, a.x, a.y);
      hitBlock(b, damage, b.x, b.y);
    }
  }

  function damageFromMotion(body, dt) {
    if (!body.alive) return;
    if (body.settled) return;
    const speed = hypot(body.vx, body.vy);
    if (speed < SLEEP_SPEED) body.sleep += dt;
    else body.sleep = 0;
    if (body.y > WORLD_BOUNDS.bottom || body.x < WORLD_BOUNDS.left || body.x > WORLD_BOUNDS.right) {
      if (body.r) hitEnemy(body, body.hp + 1, body.x, body.y);
      else hitBlock(body, body.hp + 1, body.x, body.y);
    }
  }

  function hitBlock(block, dmg, x, y) {
    if (!block.alive) return;
    if (dmg > 0) wakeBody(block);
    block.hp -= dmg;
    if (block.hp <= 0) {
      block.alive = false;
      score += Math.round(85 + stage * 12 + block.maxHp * 0.38);
      spawnDebris(x, y, block.color, block.kind === 'stone' ? 8 : 12);
      if (boss) damageBoss(18, x, y);
      pulseSound(block.kind === 'glass' ? 620 : 150, 0.045);
    }
  }

  function hitEnemy(enemy, dmg, x, y) {
    if (!enemy.alive) return;
    enemy.hp -= dmg;
    if (enemy.hp <= 0) {
      enemy.alive = false;
      killedEnemies += 1;
      const critical = killedEnemies >= CRITICAL_KILL_COUNT;
      const pts = critical ? 1100 + stage * 60 : 470 + stage * 35;
      score += pts;
      spawnDamage(x, y, pts, critical);
      spawnDebris(x, y, monsterColors[enemy.type], 18);
      if (boss) damageBoss(critical ? 92 : 42, x, y);
      pulseSound(critical ? 520 : 280, critical ? 0.08 : 0.05);
    }
  }

  function damageBoss(amount, x, y) {
    if (!boss || boss.hp <= 0) return;
    boss.hp -= amount;
    boss.wobble += 0.2;
    if (amount >= 16) spawnDamage(x, y, Math.round(amount * 12), amount > 65);
    if (boss.hp <= 0) {
      boss.hp = 0;
      const pts = 2800 + stage * 150;
      score += pts;
      spawnDamage(boss.x, boss.y, pts, true);
      spawnDebris(boss.x, boss.y, monsterColors[boss.type], 40);
      pulseSound(120, 0.1);
    }
    updateHud();
  }

  function explode(x, y, radius, force) {
    spawnDebris(x, y, '#ffca42', 24);
    for (const block of blocks) {
      if (!block.alive) continue;
      const dx = block.x - x;
      const dy = block.y - y;
      const d = Math.max(1, hypot(dx, dy));
      if (d < radius) {
        wakeBody(block);
        const f = (1 - d / radius) * force;
        block.vx += dx / d * f;
        block.vy += dy / d * f - 90;
        hitBlock(block, f * 0.12, block.x, block.y);
      }
    }
    for (const enemy of enemies) {
      if (!enemy.alive) continue;
      const dx = enemy.x - x;
      const dy = enemy.y - y;
      const d = Math.max(1, hypot(dx, dy));
      if (d < radius) {
        wakeBody(enemy);
        const f = (1 - d / radius) * force;
        enemy.vx += dx / d * f;
        enemy.vy += dy / d * f - 120;
        hitEnemy(enemy, f * 0.16, enemy.x, enemy.y);
      }
    }
    if (boss && hypot(boss.x - x, boss.y - y) < radius + boss.r) damageBoss(115, x, y);
  }

  function updateBoss(dt) {
    if (!boss || boss.hp <= 0) return;
    boss.wobble += dt;
    for (const block of blocks) {
      if (!block.alive) continue;
      const d = hypot(block.x - boss.x, block.y - boss.y);
      if (d < boss.r + Math.max(block.w, block.h) * 0.46) {
        const impact = hypot(block.vx, block.vy);
        if (impact > 90) damageBoss(impact * 0.04, block.x, block.y);
      }
    }
  }

  function cleanup() {
    compactBlocks();
    compactEnemies();
    compactDebris();
    invalidateBlockGrid();
  }

  function updateSettling(dt) {
    if (levelState !== 'settling') {
      settlingElapsed = 0;
      return;
    }
    settlingElapsed += dt;
    const movingBlocks = blocks.some((b) => b.alive && hypot(b.vx, b.vy) > 34);
    const movingEnemies = enemies.some((e) => e.alive && hypot(e.vx, e.vy) > 34);
    const miniAlive = debris.some((d) => d.kind === 'mini');
    if (movingBlocks || movingEnemies || miniAlive) {
      if (settlingElapsed < 5.2) {
        settlingTimer = 0;
        return;
      }
      forceSettleWorld();
    }
    settlingTimer += dt;
    if (settlingTimer < 0.85) return;

    const enemiesAlive = enemies.some((e) => e.alive);
    const bossAlive = boss && boss.hp > 0;
    if ((!enemiesAlive && !bossAlive && score >= targetScore) || (boss && !bossAlive)) {
      stageStars = calculateStars();
      score += stageStars * 250;
      spawnDamage(W * 0.5, H * 0.34, `${stageStars} STAR`, stageStars >= 3);
      updateHud();
      levelState = 'ended';
      setTimeout(nextStage, 420);
      return;
    }
    if (birds.length > 0) {
      freezeQuietBodies();
      levelState = 'ready';
      settlingElapsed = 0;
      dragPoint = { ...pouchRest };
      showToast(`${birdNames[birds[0]]} 준비`);
    } else {
      levelState = 'ended';
      showOverlay('Game Over', `Stage ${stage} 실패. 점수 ${fmt(score)}`, false);
    }
    updateHud();
  }

  function forceSettleWorld() {
    for (const block of blocks) {
      if (!block.alive) continue;
      block.vx = 0;
      block.vy = 0;
      block.av = 0;
      block.settled = true;
      block.sleep = 0;
      if (block.y + block.h / 2 > GROUND_Y) block.y = GROUND_Y - block.h / 2;
    }
    invalidateBlockGrid();
    for (const enemy of enemies) {
      if (!enemy.alive) continue;
      enemy.vx = 0;
      enemy.vy = 0;
      enemy.settled = true;
      enemy.sleep = 0;
      if (enemy.y + enemy.r > GROUND_Y) enemy.y = GROUND_Y - enemy.r;
    }
    for (const bit of debris) {
      if (bit.kind === 'mini') bit.life = 0;
    }
  }

  function freezeQuietBodies() {
    for (const block of blocks) {
      if (!block.alive) continue;
      if (hypot(block.vx, block.vy) < 46 && hasSupport(block)) {
        block.vx = 0;
        block.vy = 0;
        block.av = 0;
        block.settled = true;
        block.sleep = 0;
      } else if (!hasSupport(block)) {
        wakeBody(block);
      }
    }
    for (const enemy of enemies) {
      if (!enemy.alive) continue;
      if (hypot(enemy.vx, enemy.vy) < 46 && hasSupport(enemy)) {
        enemy.vx = 0;
        enemy.vy = 0;
        enemy.settled = true;
        enemy.sleep = 0;
      } else if (!hasSupport(enemy)) {
        wakeBody(enemy);
      }
    }
    invalidateBlockGrid();
  }

  function nextStage() {
    if (stage >= MAX_STAGE) {
      showOverlay('All Clear', `최종 점수 ${fmt(score)}`, false);
      return;
    }
    stage += 1;
    spawnLevelUp();
    resetStage(true);
  }

  function updateHud() {
    hud.level.textContent = stage;
    hud.score.textContent = fmt(score);
    hud.target.textContent = fmt(targetScore);
    hud.shots.textContent = shotsLeft;
    const power = dragging ? clamp(Math.round(hypot(dragPoint.x - pouchRest.x, dragPoint.y - pouchRest.y) / MAX_PULL * 100), 0, 100) : 0;
    hud.power.textContent = `${power}%`;
    hud.stars.textContent = stageStars > 0 ? '★'.repeat(stageStars) : '0';
    if (boss) {
      bossHud.hidden = false;
      bossName.textContent = boss.name;
      bossHpText.textContent = `${Math.ceil(Math.max(0, boss.hp))} / ${boss.maxHp}`;
      bossHpFill.style.width = `${clamp(boss.hp / boss.maxHp * 100, 0, 100)}%`;
    } else {
      bossHud.hidden = true;
    }
  }

  function spawnDebris(x, y, color, count) {
    for (let i = 0; i < count && debris.length < MAX_DEBRIS; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 120 + Math.random() * 510;
      const bit = acquireDebris();
      bit.kind = 'chip';
      bit.x = x;
      bit.y = y;
      bit.vx = Math.cos(a) * s;
      bit.vy = Math.sin(a) * s - 130;
      bit.size = 10 + Math.random() * 24;
      bit.color = color;
      bit.life = 0.42 + Math.random() * 0.55;
      bit.a = Math.random() * 6.28;
      bit.av = -8 + Math.random() * 16;
      debris.push(bit);
    }
  }

  function compactBlocks() {
    let write = 0;
    for (let read = 0; read < blocks.length; read++) {
      const block = blocks[read];
      if (block.alive || block.y < H + 200) {
        blocks[write] = block;
        write += 1;
      }
    }
    blocks.length = write;
  }

  function compactEnemies() {
    let write = 0;
    for (let read = 0; read < enemies.length; read++) {
      const enemy = enemies[read];
      if (enemy.alive || enemy.y < H + 200) {
        enemies[write] = enemy;
        write += 1;
      }
    }
    enemies.length = write;
  }

  function compactDebris() {
    let write = 0;
    for (let read = 0; read < debris.length; read++) {
      const bit = debris[read];
      if (bit.life > 0) {
        debris[write] = bit;
        write += 1;
      } else {
        releaseDebris(bit);
      }
    }
    debris.length = write;
  }

  function clearDebris() {
    for (const bit of debris) releaseDebris(bit);
    debris.length = 0;
  }

  function acquireDebris() {
    return debrisPool.pop() || {};
  }

  function releaseDebris(bit) {
    if (debrisPool.length < DEBRIS_POOL_LIMIT) debrisPool.push(bit);
  }

  function calculateStars() {
    const clearBonus = score >= targetScore * 1.25 ? 1 : 0;
    const ammoBonus = birds.length >= 2 ? 1 : 0;
    return clamp(1 + clearBonus + ammoBonus, 1, 3);
  }

  function spawnDamage(x, y, text, critical = false) {
    const el = effectsPool.pop() || document.createElement('div');
    el.className = `damage${critical ? ' critical' : ''}`;
    el.textContent = critical ? `CRITICAL ${text}` : text;
    placeEffect(el, x, y);
    setTimeout(() => {
      el.remove();
      if (effectsPool.length < 16) effectsPool.push(el);
    }, 900);
  }

  function spawnLevelUp() {
    const el = effectsPool.pop() || document.createElement('div');
    el.className = 'levelUp';
    el.textContent = 'LEVEL UP';
    placeEffect(el, W * 0.5, H * 0.42);
    setTimeout(() => {
      el.remove();
      if (effectsPool.length < 16) effectsPool.push(el);
    }, 1200);
    pulseSound(680, 0.095);
  }

  function placeEffect(el, x, y) {
    el.style.left = `${x / W * 100}%`;
    el.style.top = `${y / H * 100}%`;
    effectLayer.appendChild(el);
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 1900);
  }

  function showOverlay(title, text, canResume) {
    paused = canResume;
    overlayTitle.textContent = title;
    overlayText.textContent = text;
    resumeButton.hidden = !canResume;
    overlay.hidden = false;
  }

  function hideOverlay() {
    overlay.hidden = true;
  }

  function pulseSound(freq, gain) {
    if (muted || (!window.AudioContext && !window.webkitAudioContext)) return;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    const audio = pulseSound.ctx || new AudioCtor();
    pulseSound.ctx = audio;
    const osc = audio.createOscillator();
    const volume = audio.createGain();
    osc.frequency.value = freq;
    osc.type = 'triangle';
    volume.gain.value = gain;
    osc.connect(volume).connect(audio.destination);
    osc.start();
    volume.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.12);
    osc.stop(audio.currentTime + 0.13);
  }

  function draw() {
    drawBackground();
    drawWorld();
    drawShooter();
    drawProjectile();
    drawDebris();
    drawDangerLine();
  }

  function drawBackground() {
    if (backgroundStage !== stage) {
      drawBackgroundLayer(backgroundCtx);
      backgroundStage = stage;
    }
    ctx.drawImage(backgroundCanvas, 0, 0);
  }

  function drawBackgroundLayer(target) {
    const band = Math.floor((stage - 1) / 5) % mapAssets.length;
    const top = ['#6587ad', '#6a946d', '#3f526b', '#8b735f', '#4f765d', '#5b4f69'][band];
    const mid = ['#30475f', '#2b4933', '#273140', '#4b3529', '#253e32', '#2e2638'][band];
    const grd = target.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, top);
    grd.addColorStop(0.56, mid);
    grd.addColorStop(1, '#12161d');
    target.fillStyle = grd;
    target.fillRect(0, 0, W, H);

    const mapImg = mapImages[band];
    if (imageReady(mapImg)) {
      drawMapImage(target, mapImg);
    }

    target.globalAlpha = 0.22;
    target.fillStyle = '#fff7df';
    for (let i = 0; i < 6; i++) {
      const x = (i * 295 + stage * 41) % (W + 380) - 170;
      drawEllipse(target, x, 260 + i * 62, 120, 34);
      drawEllipse(target, x + 84, 247 + i * 62, 82, 28);
    }
    target.globalAlpha = 1;

    target.fillStyle = '#2d6734';
    target.beginPath();
    target.moveTo(0, GROUND_Y);
    for (let x = 0; x <= W; x += 90) {
      target.lineTo(x, GROUND_Y - 26 - Math.sin((x + stage * 77) * 0.01) * 18);
    }
    target.lineTo(W, H);
    target.lineTo(0, H);
    target.closePath();
    target.fill();

    target.fillStyle = '#22401f';
    target.fillRect(0, GROUND_Y, W, H - GROUND_Y);
  }

  function drawMapImage(target, img) {
    const desiredHeight = 1180;
    const scale = Math.max(W / img.naturalWidth, desiredHeight / img.naturalHeight);
    const drawW = img.naturalWidth * scale;
    const drawH = img.naturalHeight * scale;
    const x = (W - drawW) / 2;
    const y = GROUND_Y - drawH + 56;
    target.save();
    target.globalAlpha = 0.82;
    target.drawImage(img, x, y, drawW, drawH);
    const shade = target.createLinearGradient(0, 0, 0, H);
    shade.addColorStop(0, 'rgba(9, 14, 22, 0.08)');
    shade.addColorStop(0.48, 'rgba(9, 14, 22, 0.16)');
    shade.addColorStop(0.86, 'rgba(9, 14, 22, 0.44)');
    shade.addColorStop(1, 'rgba(9, 14, 22, 0.72)');
    target.fillStyle = shade;
    target.fillRect(0, 0, W, H);
    target.restore();
  }

  function drawWorld() {
    for (const block of blocks) {
      if (!block.alive) continue;
      const sprite = getBlockSprite(block);
      ctx.save();
      ctx.translate(block.x, block.y);
      ctx.rotate(block.angle);
      ctx.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);
      ctx.restore();
    }
    for (const enemy of enemies) {
      if (enemy.alive) drawMonster(ctx, enemy.x, enemy.y, enemy.r, enemy.type, 1 + Math.sin(enemy.blink * 5) * 0.025);
    }
    if (boss && boss.hp > 0) {
      drawMonster(ctx, boss.x, boss.y, boss.r, boss.type, 1 + Math.sin(boss.wobble * 9) * 0.03, true);
    }
  }

  function drawShooter() {
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#5f351e';
    ctx.lineWidth = 42;
    ctx.beginPath();
    ctx.moveTo(shooter.x - 70, shooter.y + 98);
    ctx.lineTo(shooter.x - 18, shooter.y - 92);
    ctx.moveTo(shooter.x + 74, shooter.y + 98);
    ctx.lineTo(shooter.x + 24, shooter.y - 102);
    ctx.stroke();

    const pouch = dragging ? dragPoint : pouchRest;
    ctx.strokeStyle = '#24150e';
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.moveTo(shooter.x - 18, shooter.y - 86);
    ctx.lineTo(pouch.x, pouch.y);
    ctx.lineTo(shooter.x + 24, shooter.y - 96);
    ctx.stroke();

    if (dragging) {
      drawBird(ctx, dragPoint.x, dragPoint.y, birds[0] ?? 0, 54);
      drawTrajectory();
    } else if (levelState === 'ready' && birds.length > 0) {
      drawBird(ctx, pouchRest.x, pouchRest.y, birds[0], 54);
    }

    for (let i = 1; i < Math.min(birds.length, 5); i++) {
      drawBird(ctx, 106 + i * 76, GROUND_Y - 42, birds[i], 34);
    }
  }

  function drawTrajectory() {
    const pullX = pouchRest.x - dragPoint.x;
    const pullY = pouchRest.y - dragPoint.y;
    const vx = pullX * LAUNCH_POWER;
    const vy = pullY * LAUNCH_POWER;
    ctx.fillStyle = 'rgba(255, 244, 166, .9)';
    for (let i = 0; i < 38; i++) {
      const t = i * 0.07;
      const x = pouchRest.x + vx * t;
      const y = pouchRest.y + vy * t + 0.5 * GRAVITY * t * t;
      if (y > GROUND_Y) break;
      ctx.globalAlpha = 1 - i / 44;
      ctx.beginPath();
      ctx.arc(x, y, 11, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawProjectile() {
    if (!projectile) return;
    ctx.save();
    ctx.translate(projectile.x, projectile.y);
    ctx.rotate(projectile.spin);
    drawBird(ctx, 0, 0, projectile.type, projectile.r, projectile.abilityUsed);
    ctx.restore();
  }

  function drawDebris() {
    for (const bit of debris) {
      if (bit.kind === 'mini') {
        drawBird(ctx, bit.x, bit.y, bit.type, bit.r);
        continue;
      }
      ctx.save();
      ctx.translate(bit.x, bit.y);
      ctx.rotate(bit.a);
      ctx.globalAlpha = clamp(bit.life * 1.8, 0, 1);
      ctx.fillStyle = bit.color;
      ctx.fillRect(-bit.size / 2, -bit.size / 2, bit.size, bit.size);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function drawDangerLine() {
    ctx.strokeStyle = 'rgba(255, 90, 102, .7)';
    ctx.lineWidth = 6;
    ctx.setLineDash([25, 18]);
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y - 16);
    ctx.lineTo(W, GROUND_Y - 16);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawBird(target, x, y, type, r, spent = false) {
    const sprite = getBirdSprite(type, r, spent);
    target.save();
    target.translate(x, y);
    target.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);
    target.restore();
  }

  function drawMonster(target, x, y, r, type, scale = 1, bossMode = false) {
    const sprite = getMonsterSprite(type, r, bossMode);
    target.save();
    target.translate(x, y);
    target.scale(scale, scale);
    target.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);
    target.restore();
  }

  function getBirdSprite(type, r, spent) {
    const radius = Math.round(r);
    const key = `bird:${type}:${radius}:${spent ? 1 : 0}:${assetRevision}`;
    const cached = characterSpriteCache.get(key);
    if (cached) return cached;

    const pad = Math.ceil(radius * 0.92);
    const sprite = document.createElement('canvas');
    sprite.width = (radius + pad) * 2;
    sprite.height = (radius + pad) * 2;
    const target = sprite.getContext('2d');
    target.translate(sprite.width / 2, sprite.height / 2);
    target.fillStyle = 'rgba(0,0,0,.22)';
    drawEllipse(target, 0, radius * 0.68, radius * 0.9, radius * 0.2);
    if (drawMapleCharacter(target, projectileImages[type % projectileImages.length], radius, MAPLE_PROJECTILE_SCALE, spent ? 0.58 : 1)) {
      rememberCharacterSprite(key, sprite);
      return sprite;
    }
    target.fillStyle = spent ? '#b9c0c6' : birdColors[type % birdColors.length];
    target.strokeStyle = 'rgba(0,0,0,.28)';
    target.lineWidth = Math.max(5, radius * 0.11);
    target.beginPath();
    target.arc(0, 0, radius, 0, Math.PI * 2);
    target.fill();
    target.stroke();
    target.fillStyle = '#11151b';
    target.beginPath();
    target.arc(-radius * 0.22, -radius * 0.18, radius * 0.1, 0, Math.PI * 2);
    target.arc(radius * 0.25, -radius * 0.18, radius * 0.1, 0, Math.PI * 2);
    target.fill();
    target.fillStyle = '#ffdf5a';
    target.beginPath();
    target.moveTo(radius * 0.3, radius * 0.08);
    target.lineTo(radius * 0.72, radius * 0.2);
    target.lineTo(radius * 0.3, radius * 0.32);
    target.closePath();
    target.fill();
    if (type === 1) {
      target.fillStyle = '#3a2520';
      target.beginPath();
      target.arc(-radius * 0.08, -radius * 0.82, radius * 0.16, 0, Math.PI * 2);
      target.fill();
    }
    rememberCharacterSprite(key, sprite);
    return sprite;
  }

  function getMonsterSprite(type, r, bossMode) {
    const radius = Math.round(r);
    const key = `monster:${type}:${radius}:${bossMode ? 1 : 0}:${assetRevision}`;
    const cached = characterSpriteCache.get(key);
    if (cached) return cached;

    const pad = Math.ceil(radius * (bossMode ? 1.72 : 1.42));
    const sprite = document.createElement('canvas');
    sprite.width = (radius + pad) * 2;
    sprite.height = (radius + pad) * 2;
    const target = sprite.getContext('2d');
    target.translate(sprite.width / 2, sprite.height / 2);
    target.fillStyle = 'rgba(0,0,0,.22)';
    drawEllipse(target, 0, radius * 0.68, radius * 0.84, radius * 0.2);
    const assetSet = bossMode ? bossImages : monsterImages;
    if (drawMapleCharacter(target, assetSet[type % assetSet.length], radius, bossMode ? MAPLE_BOSS_SCALE : MAPLE_MONSTER_SCALE, 1)) {
      rememberCharacterSprite(key, sprite);
      return sprite;
    }
    target.fillStyle = monsterColors[type % monsterColors.length];
    target.strokeStyle = 'rgba(0,0,0,.25)';
    target.lineWidth = bossMode ? 13 : 7;
    target.beginPath();
    target.arc(0, 0, radius, 0, Math.PI * 2);
    target.fill();
    target.stroke();
    target.fillStyle = 'rgba(255,255,255,.28)';
    target.beginPath();
    target.arc(-radius * 0.34, -radius * 0.38, radius * 0.2, 0, Math.PI * 2);
    target.fill();
    target.fillStyle = '#10151b';
    target.beginPath();
    target.arc(-radius * 0.28, -radius * 0.1, radius * 0.1, 0, Math.PI * 2);
    target.arc(radius * 0.28, -radius * 0.1, radius * 0.1, 0, Math.PI * 2);
    target.fill();
    target.strokeStyle = '#10151b';
    target.lineWidth = Math.max(5, radius * 0.07);
    target.beginPath();
    target.arc(0, radius * 0.16, radius * 0.3, 0.1 * Math.PI, 0.9 * Math.PI);
    target.stroke();
    if (bossMode) {
      target.fillStyle = '#ffd767';
      target.beginPath();
      target.moveTo(-radius * 0.56, -radius * 0.82);
      target.lineTo(-radius * 0.34, -radius * 1.22);
      target.lineTo(-radius * 0.08, -radius * 0.82);
      target.lineTo(radius * 0.2, -radius * 1.26);
      target.lineTo(radius * 0.52, -radius * 0.82);
      target.closePath();
      target.fill();
    }
    rememberCharacterSprite(key, sprite);
    return sprite;
  }

  function drawMapleCharacter(target, img, radius, visualScale, alpha) {
    if (!imageReady(img)) return false;
    const maxW = radius * visualScale;
    const maxH = radius * visualScale;
    const scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
    const drawW = img.naturalWidth * scale;
    const drawH = img.naturalHeight * scale;
    target.save();
    target.globalAlpha = alpha;
    target.imageSmoothingEnabled = false;
    target.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    target.restore();
    return true;
  }

  function rememberCharacterSprite(key, sprite) {
    if (characterSpriteCache.size >= CHARACTER_SPRITE_CACHE_LIMIT) {
      const oldest = characterSpriteCache.keys().next().value;
      characterSpriteCache.delete(oldest);
    }
    characterSpriteCache.set(key, sprite);
  }

  function drawNext() {
    nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
    if (birds.length === 0) return;
    drawBird(nextCtx, 90, 90, birds[0], 50);
  }

  function getBlockSprite(block) {
    const key = `${block.kind}:${Math.round(block.w)}:${Math.round(block.h)}:${block.color}:${block.edge}:${assetRevision}`;
    const cached = blockSpriteCache.get(key);
    if (cached) return cached;

    const pad = 34;
    const sprite = document.createElement('canvas');
    sprite.width = Math.ceil(block.w + pad * 2);
    sprite.height = Math.ceil(block.h + pad * 2);
    const target = sprite.getContext('2d');
    target.translate(pad, pad);
    if (!drawMonsterStackBlock(target, block)) {
      target.fillStyle = block.color;
      target.strokeStyle = block.edge;
      target.lineWidth = 8;
      roundRect(target, 0, 0, block.w, block.h, 12);
      target.fill();
      target.stroke();
    }

    if (blockSpriteCache.size >= BLOCK_SPRITE_CACHE_LIMIT) {
      const oldest = blockSpriteCache.keys().next().value;
      blockSpriteCache.delete(oldest);
    }
    blockSpriteCache.set(key, sprite);
    return sprite;
  }

  function drawMonsterStackBlock(target, block) {
    const imageIndexes = {
      wood: [0, 1],
      glass: [2, 3],
      stone: [4]
    }[block.kind] || [0, 1, 2, 3, 4];
    const images = imageIndexes.map((index) => monsterImages[index]).filter(imageReady);
    if (images.length === 0) return false;

    const inset = 4;
    const cols = clamp(Math.floor((block.w - inset * 2) / 118), 1, 5);
    const rows = clamp(Math.floor((block.h - inset * 2) / 104), 1, 3);
    const stepX = (block.w - inset * 2) / cols;
    const stepY = (block.h - inset * 2) / rows;
    const blockSeed = Math.round(block.w * 3 + block.h * 7 + block.maxHp);

    target.save();
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const img = images[(row + col + blockSeed) % images.length];
        const maxW = stepX * STACK_MONSTER_SCALE;
        const maxH = stepY * STACK_MONSTER_SCALE;
        const scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
        const drawW = img.naturalWidth * scale;
        const drawH = img.naturalHeight * scale;
        const x = inset + col * stepX + (stepX - drawW) / 2 + Math.sin((blockSeed + col) * 0.7) * 8;
        const y = inset + row * stepY + (stepY - drawH) / 2 + Math.sin((row + 1) * (col + 2)) * 7;
        target.save();
        target.globalAlpha = 0.2;
        target.fillStyle = '#000000';
        drawEllipse(target, x + drawW * 0.5, y + drawH * 0.9, drawW * 0.34, Math.max(4, drawH * 0.08));
        target.restore();
        target.save();
        target.globalAlpha = block.kind === 'glass' ? 0.92 : 1;
        target.imageSmoothingEnabled = false;
        target.drawImage(img, x, y, drawW, drawH);
        target.restore();
      }
    }
    target.restore();
    return true;
  }

  function drawEllipse(target, x, y, rx, ry) {
    target.beginPath();
    target.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    target.fill();
  }

  function roundRect(target, x, y, w, h, r) {
    target.beginPath();
    target.moveTo(x + r, y);
    target.lineTo(x + w - r, y);
    target.quadraticCurveTo(x + w, y, x + w, y + r);
    target.lineTo(x + w, y + h - r);
    target.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    target.lineTo(x + r, y + h);
    target.quadraticCurveTo(x, y + h, x, y + h - r);
    target.lineTo(x, y + r);
    target.quadraticCurveTo(x, y, x + r, y);
    target.closePath();
  }

  function loop(now) {
    const elapsed = Math.min(0.08, (now - lastTime) / 1000);
    lastTime = now;
    accumulator += elapsed;
    let steps = 0;
    while (accumulator >= FIXED_DT && steps < MAX_STEPS) {
      step(FIXED_DT);
      accumulator -= FIXED_DT;
      steps += 1;
    }
    if (steps === MAX_STEPS) accumulator = 0;
    draw();
    requestAnimationFrame(loop);
  }

  function restartAll() {
    stage = 1;
    score = 0;
    resetStage(false);
  }

  canvas.addEventListener('pointerdown', onPointerDown, { passive: false });
  canvas.addEventListener('pointermove', onPointerMove, { passive: false });
  canvas.addEventListener('pointerup', onPointerUp, { passive: false });
  canvas.addEventListener('pointercancel', onPointerUp, { passive: false });
  resumeButton.addEventListener('click', () => {
    paused = false;
    hideOverlay();
  });
  retryButton.addEventListener('click', restartAll);
  rankButton.addEventListener('click', () => showToast('랭킹 등록 UI는 연결 준비 상태입니다.'));
  pauseButton.addEventListener('click', () => showOverlay('Paused', '잠시 멈췄습니다.', true));
  muteButton.addEventListener('click', () => {
    muted = !muted;
    muteButton.textContent = muted ? '×' : '♪';
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !overlay.hidden) return;
    if (document.hidden && levelState !== 'ended') showOverlay('Paused', '잠시 멈췄습니다.', true);
  });

  resetStage(false);
  requestAnimationFrame(loop);
})();
