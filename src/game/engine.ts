import { DIFFICULTY_TUNING, type Difficulty } from "./storage";

export interface RunResult {
  score: number;
  coins: number;
  meters: number;
}

export interface EngineCallbacks {
  onHud: (score: number, coins: number) => void;
  onCoin: (streak: number) => void;
  onStep: () => void;
  onJump: () => void;
  onLand: () => void;
  onSlide: () => void;
  onHit: () => void;
  onDeath: (result: RunResult) => void;
}

type ObstacleKind = "log" | "rock" | "spikes" | "vine" | "bird";

interface Obstacle {
  active: boolean;
  x: number;
  y: number; // top
  w: number;
  h: number;
  kind: ObstacleKind;
  phase: number;
  bob: number;
  baseY: number;
}

interface Coin {
  active: boolean;
  x: number;
  y: number;
  r: number;
  phase: number;
  taken: boolean;
  pop: number;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  grav: number;
}

interface Tree {
  x: number;
  h: number;
  w: number;
  kind: number;
}

const OBSTACLE_POOL = 24;
const COIN_POOL = 90;
const PARTICLE_POOL = 90;

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private cb: EngineCallbacks;

  private W = 800;
  private H = 450;
  private dpr = 1;
  private s = 1; // world scale
  private groundY = 360;

  private raf = 0;
  private lastTime = 0;
  private running = false;
  private paused = false;
  private dead = false;
  private deathTimer = 0;
  private started = false;
  private attract = false;

  // tuning
  private difficulty: Difficulty = "medium";
  private speedMult = 1;
  private speed = 420;
  private targetMaxSpeed = 860;
  private accel = 9;
  private gapScale = 1;
  private coinRate = 0.6;

  // world
  private distance = 0; // px travelled
  private coins = 0;
  private score = 0;
  private coinStreak = 0;
  private streakTimer = 0;
  private sinceObstacle = 0;
  private sinceCoin = 0;
  private nextObstacleGap = 520;
  private nextCoinGap = 700;
  private shake = 0;
  private hudTimer = 0;
  private flash = 0;

  // player
  private px = 160;
  private py = 0; // feet
  private vy = 0;
  private grounded = true;
  private sliding = false;
  private slideTimer = 0;
  private runPhase = 0;
  private stepFlag = 0;
  private coyote = 0;
  private jumpBuffer = 0;
  private jumpHeld = false;
  private tilt = 0;
  private deathSpin = 0;

  // pools
  private obstacles: Obstacle[] = [];
  private coinsPool: Coin[] = [];
  private particles: Particle[] = [];

  // scenery
  private treesFar: Tree[] = [];
  private treesNear: Tree[] = [];
  private bushes: Tree[] = [];
  private cloudSeeds: { x: number; y: number; s: number }[] = [];
  private skyGrad: CanvasGradient | null = null;

  private ro: ResizeObserver | null = null;

  constructor(canvas: HTMLCanvasElement, cb: EngineCallbacks) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("2D canvas unsupported");
    this.ctx = ctx;
    this.cb = cb;

    for (let i = 0; i < OBSTACLE_POOL; i++)
      this.obstacles.push({ active: false, x: 0, y: 0, w: 0, h: 0, kind: "log", phase: 0, bob: 0, baseY: 0 });
    for (let i = 0; i < COIN_POOL; i++)
      this.coinsPool.push({ active: false, x: 0, y: 0, r: 12, phase: 0, taken: false, pop: 0 });
    for (let i = 0; i < PARTICLE_POOL; i++)
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 1,
        size: 3,
        color: "#fff",
        grav: 0,
      });

    this.resize();
    this.buildScenery();

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
  }

  // ------------------------------------------------------------------ setup
  private resize() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(320, Math.round(rect.width || window.innerWidth));
    const h = Math.max(240, Math.round(rect.height || window.innerHeight));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.W = w;
    this.H = h;
    const pw = Math.round(w * this.dpr);
    const ph = Math.round(h * this.dpr);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
    // World scale follows the SHORTER of width/height budgets so that the on-screen
    // reaction window (and jump arc) is identical on phones, tablets and desktops.
    const prevS = this.s;
    this.s = Math.max(0.5, Math.min(1.4, Math.min(w / 900, h / 560)));
    this.groundY = Math.round(Math.min(h * 0.8, h * 0.52 + 170 * this.s));
    this.px = Math.round(Math.min(Math.max(w * 0.2, 76), 260));
    if (!this.started || this.grounded) this.py = this.groundY;
    if (prevS > 0 && Math.abs(prevS - this.s) > 0.0001) this.speed *= this.s / prevS;
    this.applyTuning();

    const g = this.ctx.createLinearGradient(0, 0, 0, this.groundY);
    g.addColorStop(0, "#7ec8e3");
    g.addColorStop(0.42, "#b9e6c8");
    g.addColorStop(1, "#e8f3c2");
    this.skyGrad = g;
    this.render(0);
  }

  private buildScenery() {
    this.treesFar.length = 0;
    this.treesNear.length = 0;
    this.bushes.length = 0;
    this.cloudSeeds.length = 0;
    let x = 0;
    for (let i = 0; i < 26; i++) {
      x += 90 + ((i * 37) % 70);
      this.treesFar.push({ x, h: 120 + ((i * 53) % 90), w: 40 + ((i * 17) % 30), kind: i % 3 });
    }
    x = 0;
    for (let i = 0; i < 18; i++) {
      x += 190 + ((i * 71) % 140);
      this.treesNear.push({ x, h: 190 + ((i * 47) % 120), w: 60 + ((i * 23) % 40), kind: i % 3 });
    }
    x = 0;
    for (let i = 0; i < 22; i++) {
      x += 120 + ((i * 41) % 90);
      this.bushes.push({ x, h: 26 + ((i * 29) % 30), w: 60 + ((i * 31) % 60), kind: i % 4 });
    }
    for (let i = 0; i < 6; i++) {
      this.cloudSeeds.push({ x: i * 320 + ((i * 97) % 120), y: 40 + ((i * 61) % 110), s: 0.7 + ((i * 13) % 8) / 10 });
    }
  }

  private applyTuning() {
    const t = DIFFICULTY_TUNING[this.difficulty];
    this.targetMaxSpeed = t.maxSpeed * this.speedMult * this.s;
    this.accel = t.accel * this.speedMult * this.s;
    this.gapScale = t.gapScale;
    this.coinRate = t.coinRate;
  }

  setSettings(difficulty: Difficulty, speedMult: number) {
    this.difficulty = difficulty;
    this.speedMult = speedMult;
    this.applyTuning();
  }

  // ------------------------------------------------------------------ lifecycle
  start() {
    const t = DIFFICULTY_TUNING[this.difficulty];
    this.applyTuning();
    this.attract = false;
    this.speed = t.startSpeed * this.speedMult * this.s;
    this.distance = 0;
    this.coins = 0;
    this.score = 0;
    this.coinStreak = 0;
    this.streakTimer = 0;
    this.sinceObstacle = 0;
    this.sinceCoin = 0;
    this.nextObstacleGap = 700 * this.gapScale * this.s;
    this.nextCoinGap = 420 * this.s;
    this.py = this.groundY;
    this.vy = 0;
    this.grounded = true;
    this.sliding = false;
    this.slideTimer = 0;
    this.runPhase = 0;
    this.tilt = 0;
    this.deathSpin = 0;
    this.dead = false;
    this.deathTimer = 0;
    this.shake = 0;
    this.flash = 0;
    this.started = true;
    this.paused = false;
    this.obstacles.forEach((o) => (o.active = false));
    this.coinsPool.forEach((c) => (c.active = false));
    this.particles.forEach((p) => (p.active = false));
    this.cb.onHud(0, 0);
    if (!this.running) {
      this.running = true;
      this.lastTime = performance.now();
      this.raf = requestAnimationFrame(this.loop);
    }
  }

  setPaused(p: boolean) {
    this.paused = p;
    if (!p) this.lastTime = performance.now();
  }

  /** Idle menu background: the hero jogs through the jungle, no hazards, no input. */
  startAttract() {
    this.attract = true;
    this.started = false;
    this.dead = false;
    this.paused = false;
    this.sliding = false;
    this.grounded = true;
    this.vy = 0;
    this.py = this.groundY;
    this.shake = 0;
    this.flash = 0;
    this.speed = 300 * this.s;
    this.obstacles.forEach((o) => (o.active = false));
    this.coinsPool.forEach((c) => (c.active = false));
    this.particles.forEach((p) => (p.active = false));
    if (!this.running) {
      this.running = true;
      this.lastTime = performance.now();
      this.raf = requestAnimationFrame(this.loop);
    }
  }

  stop() {
    this.running = false;
    this.attract = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  destroy() {
    this.stop();
    this.ro?.disconnect();
    this.ro = null;
  }

  // ------------------------------------------------------------------ input
  pressJump() {
    if (!this.started || this.dead) return;
    this.jumpHeld = true;
    this.jumpBuffer = 0.13;
  }

  releaseJump() {
    this.jumpHeld = false;
    if (this.vy < -260 * this.s) this.vy *= 0.48;
  }

  pressSlide() {
    if (!this.started || this.dead) return;
    if (!this.grounded) {
      // fast-fall into a slide
      this.vy = Math.max(this.vy, 900 * this.s);
      this.sliding = true;
      this.slideTimer = 0.62;
      this.cb.onSlide();
      return;
    }
    if (!this.sliding) {
      this.sliding = true;
      this.slideTimer = 0.62;
      this.cb.onSlide();
      this.spawnDust(8, this.px - 10 * this.s, this.py, "#d8c08a");
    } else {
      this.slideTimer = Math.max(this.slideTimer, 0.42);
    }
  }

  releaseSlide() {
    if (this.sliding && this.slideTimer > 0.22) this.slideTimer = 0.12;
  }

  // ------------------------------------------------------------------ helpers
  private playerHeight() {
    return (this.sliding ? 40 : 78) * this.s;
  }
  private playerWidth() {
    return (this.sliding ? 66 : 42) * this.s;
  }

  private getObstacle(): Obstacle | null {
    for (let i = 0; i < this.obstacles.length; i++) if (!this.obstacles[i].active) return this.obstacles[i];
    return null;
  }
  private getCoin(): Coin | null {
    for (let i = 0; i < this.coinsPool.length; i++) if (!this.coinsPool[i].active) return this.coinsPool[i];
    return null;
  }
  private spawnDust(n: number, x: number, y: number, color: string) {
    for (let i = 0; i < n; i++) {
      let p: Particle | null = null;
      for (let j = 0; j < this.particles.length; j++)
        if (!this.particles[j].active) {
          p = this.particles[j];
          break;
        }
      if (!p) return;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 16 * this.s;
      p.y = y - Math.random() * 6 * this.s;
      p.vx = -(60 + Math.random() * 160) * this.s;
      p.vy = -(30 + Math.random() * 150) * this.s;
      p.maxLife = 0.32 + Math.random() * 0.34;
      p.life = p.maxLife;
      p.size = (2 + Math.random() * 4) * this.s;
      p.color = color;
      p.grav = 700 * this.s;
    }
  }

  // ------------------------------------------------------------------ spawning
  private spawnObstacle() {
    const o = this.getObstacle();
    if (!o) return;
    const s = this.s;
    const r = Math.random();
    const hardish = this.speed > this.targetMaxSpeed * 0.55;
    let kind: ObstacleKind;
    if (r < 0.34) kind = "log";
    else if (r < 0.56) kind = "rock";
    else if (r < 0.72) kind = "spikes";
    else if (r < 0.88 && hardish) kind = "vine";
    else if (hardish) kind = "bird";
    else kind = "log";

    o.active = true;
    o.phase = Math.random() * Math.PI * 2;
    o.bob = 0;
    o.kind = kind;
    o.x = this.W + 80 * s;

    switch (kind) {
      case "log":
        o.w = (56 + Math.random() * 46) * s;
        o.h = (44 + Math.random() * 20) * s;
        o.y = this.groundY - o.h;
        break;
      case "rock":
        o.w = (48 + Math.random() * 30) * s;
        o.h = (58 + Math.random() * 34) * s;
        o.y = this.groundY - o.h;
        break;
      case "spikes":
        o.w = (52 + Math.random() * 60) * s;
        o.h = 34 * s;
        o.y = this.groundY - o.h;
        break;
      case "vine":
        o.w = (58 + Math.random() * 34) * s;
        o.h = (110 + Math.random() * 40) * s;
        o.y = this.groundY - o.h - 46 * s; // must slide under
        break;
      case "bird":
        o.w = 54 * s;
        o.h = 34 * s;
        o.baseY = this.groundY - (86 + Math.random() * 16) * s;
        o.y = o.baseY;
        break;
    }
  }

  /** True when a coin trail currently occupies the obstacle spawn corridor. */
  private coinAheadOfSpawn() {
    const limit = this.W - 30 * this.s;
    for (let i = 0; i < this.coinsPool.length; i++) {
      const c = this.coinsPool[i];
      if (c.active && !c.taken && c.x > limit) return true;
    }
    return false;
  }

  private spawnCoins() {
    const s = this.s;
    const pattern = Math.random();
    const count = 4 + Math.floor(Math.random() * 4);
    const spacing = 46 * s;
    const startX = this.W + 60 * s;
    if (pattern < 0.45) {
      // straight low line
      const y = this.groundY - 64 * s;
      for (let i = 0; i < count; i++) {
        const c = this.getCoin();
        if (!c) return;
        c.active = true;
        c.taken = false;
        c.pop = 0;
        c.r = 13 * s;
        c.x = startX + i * spacing;
        c.y = y;
        c.phase = i * 0.4;
      }
    } else if (pattern < 0.8) {
      // jump arc
      const peak = 168 * s;
      for (let i = 0; i < count; i++) {
        const c = this.getCoin();
        if (!c) return;
        const t = count === 1 ? 0.5 : i / (count - 1);
        c.active = true;
        c.taken = false;
        c.pop = 0;
        c.r = 13 * s;
        c.x = startX + i * spacing;
        c.y = this.groundY - 60 * s - Math.sin(t * Math.PI) * peak;
        c.phase = i * 0.4;
      }
    } else {
      // vertical stack (reward for high jump)
      const col = 2 + Math.floor(Math.random() * 2);
      for (let i = 0; i < col; i++) {
        for (let j = 0; j < 3; j++) {
          const c = this.getCoin();
          if (!c) return;
          c.active = true;
          c.taken = false;
          c.pop = 0;
          c.r = 13 * s;
          c.x = startX + i * spacing;
          c.y = this.groundY - (70 + j * 44) * s;
          c.phase = (i + j) * 0.35;
        }
      }
    }
  }

  // ------------------------------------------------------------------ update
  private update(dt: number) {
    const s = this.s;

    if (this.attract) {
      this.speed += (320 * s - this.speed) * Math.min(1, dt * 2);
      this.distance += this.speed * dt;
      this.runPhase += dt * 2.1 * Math.PI * 2;
      this.updateEntities(dt, true);
      return;
    }

    if (this.dead) {
      this.deathTimer += dt;
      this.speed = Math.max(0, this.speed - 1400 * s * dt);
      this.distance += this.speed * dt;
      this.deathSpin += dt * 6;
      this.vy += 2600 * s * dt;
      this.py = Math.min(this.groundY, this.py + this.vy * dt);
      this.updateEntities(dt, true);
      this.shake = Math.max(0, this.shake - dt * 2.2);
      this.flash = Math.max(0, this.flash - dt * 3);
      if (this.deathTimer > 0.75) {
        this.dead = false;
        this.started = false;
        this.running = false;
        this.cb.onDeath({
          score: this.score,
          coins: this.coins,
          meters: Math.floor(this.distance / (14 * this.s)),
        });
      }
      return;
    }

    // speed ramp — smooth, capped, never unfair
    this.speed = Math.min(this.targetMaxSpeed, this.speed + this.accel * dt);
    this.distance += this.speed * dt;

    // ---- player physics
    const grav = (this.vy < 0 && this.jumpHeld ? 2900 : 3900) * s;
    this.vy += grav * dt;
    this.py += this.vy * dt;

    if (this.py >= this.groundY) {
      if (!this.grounded) {
        this.grounded = true;
        this.cb.onLand();
        this.spawnDust(7, this.px, this.groundY, "#cbb279");
        this.tilt = 0.12;
      }
      this.py = this.groundY;
      this.vy = 0;
      this.coyote = 0.1;
    } else {
      this.grounded = false;
      this.coyote = Math.max(0, this.coyote - dt);
    }

    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    if (this.jumpBuffer > 0 && (this.grounded || this.coyote > 0)) {
      this.vy = -1240 * s;
      this.grounded = false;
      this.coyote = 0;
      this.jumpBuffer = 0;
      this.sliding = false;
      this.slideTimer = 0;
      this.tilt = -0.18;
      this.cb.onJump();
      this.spawnDust(6, this.px, this.groundY, "#cbb279");
    }

    if (this.sliding) {
      this.slideTimer -= dt;
      if (this.grounded && Math.random() < dt * 30) this.spawnDust(1, this.px - 18 * s, this.groundY, "#d8c08a");
      if (this.slideTimer <= 0) this.sliding = false;
    }

    this.tilt += (0 - this.tilt) * Math.min(1, dt * 9);

    // ---- footstep-synced run cycle
    if (this.grounded && !this.sliding) {
      const cycle = 2.05 + this.speed / 2600; // steps/sec scales with speed
      this.runPhase += dt * cycle * Math.PI * 2;
      const half = Math.floor(this.runPhase / Math.PI);
      if (half !== this.stepFlag) {
        this.stepFlag = half;
        this.cb.onStep();
        this.spawnDust(2, this.px - 12 * s, this.groundY, "#c7ad74");
      }
    } else {
      this.runPhase += dt * 4;
    }

    // ---- spawn logic
    this.sinceObstacle += this.speed * dt;
    this.sinceCoin += this.speed * dt;
    if (this.sinceObstacle >= this.nextObstacleGap) {
      if (this.coinAheadOfSpawn()) {
        // never bury a coin trail inside an obstacle — retry a moment later
        this.sinceObstacle = this.nextObstacleGap - 90;
      } else {
        this.sinceObstacle = 0;
        this.spawnObstacle();
        // hard floor on spacing => always at least ~0.62s of reaction time
        this.nextObstacleGap = Math.max(this.speed * 0.62, (320 + Math.random() * 430) * this.gapScale * s);
      }
    }
    if (this.sinceCoin >= this.nextCoinGap && this.sinceObstacle > 130 * s) {
      this.sinceCoin = 0;
      if (Math.random() < 0.86) this.spawnCoins();
      this.nextCoinGap = ((620 + Math.random() * 900) * this.coinRate + 260) * s;
    }

    this.updateEntities(dt, false);

    // ---- streak decay
    if (this.streakTimer > 0) {
      this.streakTimer -= dt;
      if (this.streakTimer <= 0) this.coinStreak = 0;
    }

    this.shake = Math.max(0, this.shake - dt * 3);
    this.flash = Math.max(0, this.flash - dt * 3);

    // ---- score + HUD (resolution independent)
    this.score = Math.floor(this.distance / (14 * s)) + this.coins * 10;
    this.hudTimer += dt;
    if (this.hudTimer >= 0.1) {
      this.hudTimer = 0;
      this.cb.onHud(this.score, this.coins);
    }
  }

  private updateEntities(dt: number, frozen: boolean) {
    const move = this.speed * dt;
    const s = this.s;
    const ph = this.playerHeight();
    const pw = this.playerWidth();
    const pxL = this.px - pw / 2 + 5 * s;
    const pxR = this.px + pw / 2 - 5 * s;
    const pyT = this.py - ph + 4 * s;
    const pyB = this.py - 2 * s;

    for (let i = 0; i < this.obstacles.length; i++) {
      const o = this.obstacles[i];
      if (!o.active) continue;
      o.x -= move;
      if (o.kind === "bird") {
        o.phase += dt * 9;
        o.bob = Math.sin(o.phase * 0.5) * 12 * s;
        o.y = o.baseY + o.bob;
      } else if (o.kind === "vine") {
        o.phase += dt * 2.2;
      }
      if (o.x + o.w < -60) {
        o.active = false;
        continue;
      }
      if (frozen) continue;
      // AABB collision (slightly forgiving hitboxes)
      const ox = o.x + 6 * s;
      const ow = o.w - 12 * s;
      const oy = o.kind === "spikes" ? o.y + 8 * s : o.y + 4 * s;
      const oh = o.kind === "spikes" ? o.h - 8 * s : o.h - 6 * s;
      if (pxR > ox && pxL < ox + ow && pyB > oy && pyT < oy + oh) {
        this.killPlayer();
        return;
      }
    }

    for (let i = 0; i < this.coinsPool.length; i++) {
      const c = this.coinsPool[i];
      if (!c.active) continue;
      c.x -= move;
      c.phase += dt * 5.2;
      if (c.taken) {
        c.pop += dt * 3.4;
        c.y -= 120 * s * dt;
        if (c.pop >= 1) c.active = false;
        continue;
      }
      if (c.x + c.r < -30) {
        c.active = false;
        continue;
      }
      if (frozen) continue;
      const cx = Math.max(pxL, Math.min(c.x, pxR));
      const cy = Math.max(pyT, Math.min(c.y, pyB));
      const dx = c.x - cx;
      const dy = c.y - cy;
      if (dx * dx + dy * dy <= c.r * c.r * 1.1) {
        c.taken = true;
        c.pop = 0;
        this.coins++;
        this.coinStreak++;
        this.streakTimer = 1.1;
        this.cb.onCoin(this.coinStreak);
        this.spawnDust(3, c.x, c.y + 6 * s, "#ffd85e");
        this.score = Math.floor(this.distance / (14 * s)) + this.coins * 10;
        this.cb.onHud(this.score, this.coins);
      }
    }

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.vy += p.grav * dt;
      p.x += (p.vx - this.speed * 0.35) * dt;
      p.y += p.vy * dt;
    }
  }

  private killPlayer() {
    if (this.dead) return;
    this.dead = true;
    this.deathTimer = 0;
    this.vy = -620 * this.s;
    this.sliding = false;
    this.shake = 1;
    this.flash = 1;
    this.cb.onHit();
    this.spawnDust(16, this.px, this.py - 20 * this.s, "#ff8a4a");
  }

  // ------------------------------------------------------------------ render
  private loop = (now: number) => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.loop);
    let dt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    if (!Number.isFinite(dt) || dt <= 0) return;
    if (dt > 0.1) dt = 0.1; // tab-switch guard
    if (this.paused) return; // frozen frame stays on the canvas — zero GPU/CPU cost
    // fixed-ish substeps keep physics stable on 30fps devices
    let remaining = dt;
    let guard = 0;
    while (remaining > 0 && guard < 4) {
      const step = Math.min(remaining, 1 / 60);
      this.update(step);
      remaining -= step;
      guard++;
      if (!this.running) break;
    }
    this.render(dt);
  };

  private render(dt: number) {
    const ctx = this.ctx;
    const { W, H, s } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    if (this.shake > 0.001) {
      const m = this.shake * 9 * s;
      ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
    }

    // sky
    ctx.fillStyle = this.skyGrad ?? "#9fd8e8";
    ctx.fillRect(-20, -20, W + 40, H + 40);

    // sun
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = "#fff6c8";
    ctx.beginPath();
    ctx.arc(W * 0.78, H * 0.16, 58 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.18;
    ctx.beginPath();
    ctx.arc(W * 0.78, H * 0.16, 96 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    this.drawClouds();
    this.drawHills();
    this.drawTrees(this.treesFar, 0.22, "#20603a", "#184c2d", 0.55);
    this.drawTrees(this.treesNear, 0.45, "#1c7a44", "#135c33", 0.85);
    this.drawGround();
    this.drawCoins();
    this.drawObstacles();
    this.drawParticles();
    this.drawPlayer();
    this.drawForeground();

    if (this.flash > 0.01) {
      ctx.fillStyle = `rgba(255,90,60,${this.flash * 0.35})`;
      ctx.fillRect(-20, -20, W + 40, H + 40);
    }

    // vignette (cheap, drawn as 4 gradients-free rects)
    ctx.fillStyle = "rgba(0,0,0,0.10)";
    ctx.fillRect(0, 0, W, 8 * s);
    void dt;
  }

  private drawClouds() {
    const ctx = this.ctx;
    const off = (this.distance * 0.05) % 2000;
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    for (let i = 0; i < this.cloudSeeds.length; i++) {
      const c = this.cloudSeeds[i];
      let x = c.x - off;
      while (x < -260) x += 2000;
      const y = c.y * this.s;
      const r = 26 * c.s * this.s;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.arc(x + r * 0.9, y + r * 0.15, r * 0.8, 0, Math.PI * 2);
      ctx.arc(x - r * 0.9, y + r * 0.2, r * 0.7, 0, Math.PI * 2);
      ctx.arc(x + r * 0.1, y - r * 0.5, r * 0.72, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawHills() {
    const ctx = this.ctx;
    const { W, groundY, s } = this;
    const off = (this.distance * 0.08) % 600;
    ctx.fillStyle = "#3f8f6a";
    ctx.beginPath();
    ctx.moveTo(-100, groundY);
    for (let x = -100; x <= W + 100; x += 20) {
      const t = (x + off) / 600;
      const y = groundY - (70 + Math.sin(t * Math.PI * 2) * 40 + Math.sin(t * 5.1) * 18) * s;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W + 100, groundY);
    ctx.closePath();
    ctx.fill();
  }

  private drawTrees(list: Tree[], par: number, trunkLeaf: string, leafDark: string, scale: number) {
    const ctx = this.ctx;
    const { W, groundY, s } = this;
    const span = 2600;
    const off = (this.distance * par) % span;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      let x = t.x - off;
      while (x < -160) x += span;
      if (x > W + 160) continue;
      const h = t.h * s * scale;
      const w = t.w * s * scale;
      const base = groundY + 4 * s;
      // trunk
      ctx.fillStyle = leafDark;
      ctx.fillRect(x - w * 0.09, base - h, w * 0.18, h);
      // canopy (palm-ish / round)
      ctx.fillStyle = trunkLeaf;
      if (t.kind === 0) {
        for (let k = 0; k < 5; k++) {
          const a = -Math.PI / 2 + (k - 2) * 0.52;
          ctx.beginPath();
          ctx.ellipse(x + Math.cos(a) * w * 0.6, base - h + Math.sin(a) * w * 0.42, w * 0.62, w * 0.2, a, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (t.kind === 1) {
        ctx.beginPath();
        ctx.arc(x, base - h, w * 0.72, 0, Math.PI * 2);
        ctx.arc(x - w * 0.6, base - h + w * 0.34, w * 0.52, 0, Math.PI * 2);
        ctx.arc(x + w * 0.62, base - h + w * 0.3, w * 0.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(x, base - h - w * 0.5);
        ctx.lineTo(x + w * 0.85, base - h + w * 0.5);
        ctx.lineTo(x - w * 0.85, base - h + w * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x, base - h - w * 0.05);
        ctx.lineTo(x + w, base - h + w * 0.95);
        ctx.lineTo(x - w, base - h + w * 0.95);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  private drawGround() {
    const ctx = this.ctx;
    const { W, H, groundY, s } = this;
    // grass top
    ctx.fillStyle = "#2f9b4f";
    ctx.fillRect(0, groundY - 10 * s, W, 16 * s);
    // dirt
    ctx.fillStyle = "#7a5230";
    ctx.fillRect(0, groundY + 6 * s, W, H - groundY);
    ctx.fillStyle = "#67421f";
    ctx.fillRect(0, groundY + 6 * s, W, 6 * s);

    // scrolling dirt speckles
    const span = 120 * s;
    const off = this.distance % span;
    ctx.fillStyle = "rgba(0,0,0,0.12)";
    for (let x = -off; x < W + span; x += span) {
      ctx.fillRect(x, groundY + 26 * s, 34 * s, 5 * s);
      ctx.fillRect(x + 58 * s, groundY + 46 * s, 22 * s, 5 * s);
    }
    ctx.fillStyle = "rgba(255,255,255,0.07)";
    for (let x = -off; x < W + span; x += span) {
      ctx.fillRect(x + 20 * s, groundY + 16 * s, 44 * s, 3 * s);
    }
    // grass blades
    ctx.fillStyle = "#37b95c";
    const gspan = 26 * s;
    const goff = this.distance % gspan;
    for (let x = -goff; x < W + gspan; x += gspan) {
      ctx.beginPath();
      ctx.moveTo(x, groundY - 8 * s);
      ctx.lineTo(x + 5 * s, groundY - 18 * s);
      ctx.lineTo(x + 10 * s, groundY - 8 * s);
      ctx.closePath();
      ctx.fill();
    }
  }

  private drawObstacles() {
    const ctx = this.ctx;
    const s = this.s;
    for (let i = 0; i < this.obstacles.length; i++) {
      const o = this.obstacles[i];
      if (!o.active) continue;
      const x = o.x;
      const y = o.y;
      // shadow
      if (o.kind !== "vine") {
        ctx.fillStyle = "rgba(0,0,0,0.18)";
        ctx.beginPath();
        ctx.ellipse(x + o.w / 2, this.groundY + 4 * s, o.w * 0.5, 6 * s, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      switch (o.kind) {
        case "log": {
          ctx.fillStyle = "#8a5a2b";
          this.roundRect(x, y, o.w, o.h, 10 * s);
          ctx.fill();
          ctx.fillStyle = "#a97037";
          this.roundRect(x + 4 * s, y + 4 * s, o.w - 8 * s, o.h * 0.42, 8 * s);
          ctx.fill();
          ctx.fillStyle = "#6b4520";
          ctx.beginPath();
          ctx.ellipse(x + o.w - 6 * s, y + o.h / 2, 7 * s, o.h * 0.34, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#4f7d2a";
          ctx.beginPath();
          ctx.ellipse(x + o.w * 0.3, y - 2 * s, 14 * s, 6 * s, -0.3, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case "rock": {
          ctx.fillStyle = "#7d8a92";
          ctx.beginPath();
          ctx.moveTo(x, y + o.h);
          ctx.lineTo(x + o.w * 0.14, y + o.h * 0.34);
          ctx.lineTo(x + o.w * 0.48, y);
          ctx.lineTo(x + o.w * 0.86, y + o.h * 0.38);
          ctx.lineTo(x + o.w, y + o.h);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = "#9daab2";
          ctx.beginPath();
          ctx.moveTo(x + o.w * 0.48, y);
          ctx.lineTo(x + o.w * 0.86, y + o.h * 0.38);
          ctx.lineTo(x + o.w * 0.55, y + o.h * 0.5);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = "#3f8f4f";
          ctx.fillRect(x, y + o.h - 8 * s, o.w, 8 * s);
          break;
        }
        case "spikes": {
          const n = Math.max(3, Math.round(o.w / (16 * s)));
          const step = o.w / n;
          ctx.fillStyle = "#caa46a";
          for (let k = 0; k < n; k++) {
            ctx.beginPath();
            ctx.moveTo(x + k * step, y + o.h);
            ctx.lineTo(x + k * step + step / 2, y);
            ctx.lineTo(x + (k + 1) * step, y + o.h);
            ctx.closePath();
            ctx.fill();
          }
          ctx.fillStyle = "#8d6b39";
          ctx.fillRect(x, y + o.h - 6 * s, o.w, 6 * s);
          break;
        }
        case "vine": {
          ctx.fillStyle = "#2f6b34";
          ctx.fillRect(x + o.w * 0.42, y - 40 * s, o.w * 0.16, 44 * s);
          const sway = Math.sin(o.phase) * 4 * s;
          ctx.fillStyle = "#3f8b3d";
          this.roundRect(x + sway, y, o.w, o.h, 14 * s);
          ctx.fill();
          ctx.fillStyle = "#54a84c";
          for (let k = 0; k < 4; k++) {
            ctx.beginPath();
            ctx.ellipse(
              x + sway + (k % 2 === 0 ? o.w * 0.16 : o.w * 0.84),
              y + o.h * (0.18 + k * 0.22),
              13 * s,
              7 * s,
              k % 2 === 0 ? -0.5 : 0.5,
              0,
              Math.PI * 2
            );
            ctx.fill();
          }
          break;
        }
        case "bird": {
          const flap = Math.sin(o.phase) * 0.9;
          ctx.fillStyle = "#4b3a8f";
          ctx.beginPath();
          ctx.ellipse(x + o.w / 2, y + o.h / 2, o.w * 0.42, o.h * 0.4, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#6a54c4";
          ctx.beginPath();
          ctx.ellipse(x + o.w * 0.45, y + o.h * 0.3, o.w * 0.35, o.h * 0.22, flap * 0.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#ffcf4a";
          ctx.beginPath();
          ctx.moveTo(x, y + o.h * 0.5);
          ctx.lineTo(x + 12 * s, y + o.h * 0.36);
          ctx.lineTo(x + 12 * s, y + o.h * 0.64);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = "#fff";
          ctx.beginPath();
          ctx.arc(x + o.w * 0.3, y + o.h * 0.4, 4 * s, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#111";
          ctx.beginPath();
          ctx.arc(x + o.w * 0.29, y + o.h * 0.4, 2 * s, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
      }
    }
  }

  private drawCoins() {
    const ctx = this.ctx;
    const s = this.s;
    for (let i = 0; i < this.coinsPool.length; i++) {
      const c = this.coinsPool[i];
      if (!c.active) continue;
      const spin = Math.abs(Math.cos(c.phase));
      const alpha = c.taken ? 1 - c.pop : 1;
      const scale = c.taken ? 1 + c.pop * 0.8 : 1;
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = "#c98d18";
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, Math.max(1.2, c.r * spin * scale), c.r * scale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffd44f";
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, Math.max(0.8, c.r * spin * scale * 0.76), c.r * scale * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
      if (spin > 0.45) {
        ctx.fillStyle = "rgba(255,255,255,0.7)";
        ctx.fillRect(c.x - 1.6 * s, c.y - c.r * 0.4 * scale, 3.2 * s * spin, c.r * 0.8 * scale);
      }
      ctx.globalAlpha = 1;
    }
  }

  private drawParticles() {
    const ctx = this.ctx;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife) * 0.85;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawPlayer() {
    const ctx = this.ctx;
    const s = this.s;
    const x = this.px;
    const y = this.py;
    const airborne = !this.grounded;

    // shadow
    const shadowScale = Math.max(0.25, 1 - (this.groundY - y) / (220 * s));
    ctx.fillStyle = `rgba(0,0,0,${0.22 * shadowScale})`;
    ctx.beginPath();
    ctx.ellipse(x, this.groundY + 4 * s, 26 * s * shadowScale, 7 * s * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(x, y);
    if (this.dead) ctx.rotate(this.deathSpin);
    else ctx.rotate(this.tilt);

    const skin = "#e8b184";
    const shirt = "#2fae5b";
    const shirtDark = "#1f8544";
    const shorts = "#8a5a2b";
    const hair = "#3a2418";

    if (this.sliding) {
      // ----- slide pose (kept inside the slide hitbox)
      ctx.translate(-6 * s, 0);
      ctx.fillStyle = shorts;
      ctx.fillRect(-30 * s, -22 * s, 26 * s, 14 * s);
      ctx.fillStyle = skin;
      ctx.fillRect(-46 * s, -18 * s, 20 * s, 10 * s);
      ctx.fillStyle = "#5a3a1c";
      ctx.fillRect(-52 * s, -19 * s, 10 * s, 12 * s);
      ctx.fillStyle = shirt;
      this.roundRect(-8 * s, -30 * s, 34 * s, 22 * s, 8 * s);
      ctx.fill();
      ctx.fillStyle = shirtDark;
      this.roundRect(-8 * s, -18 * s, 34 * s, 10 * s, 6 * s);
      ctx.fill();
      ctx.fillStyle = skin;
      ctx.beginPath();
      ctx.arc(30 * s, -32 * s, 13 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = hair;
      ctx.beginPath();
      ctx.arc(28 * s, -38 * s, 12 * s, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#1c8a3e";
      this.roundRect(16 * s, -46 * s, 26 * s, 8 * s, 4 * s);
      ctx.fill();
      ctx.fillStyle = "#111";
      ctx.beginPath();
      ctx.arc(36 * s, -32 * s, 2.2 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = skin;
      ctx.fillRect(2 * s, -12 * s, 22 * s, 8 * s);
      ctx.restore();
      return;
    }

    const swing = Math.sin(this.runPhase);
    const swing2 = Math.sin(this.runPhase + Math.PI);
    const bounce = airborne ? 0 : Math.abs(Math.sin(this.runPhase)) * 3 * s;

    const legA = airborne ? (this.vy < 0 ? -0.9 : 0.5) : swing * 0.95;
    const legB = airborne ? (this.vy < 0 ? 0.5 : -0.4) : swing2 * 0.95;
    const armA = airborne ? -1.1 : swing2 * 1.0;
    const armB = airborne ? 0.9 : swing * 1.0;

    const hipY = -34 * s - bounce;

    const drawLimb = (
      ox: number,
      oy: number,
      angle: number,
      len: number,
      thick: number,
      color: string,
      footColor?: string
    ) => {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(angle);
      ctx.fillStyle = color;
      this.roundRect(-thick / 2, 0, thick, len, thick / 2);
      ctx.fill();
      if (footColor) {
        ctx.fillStyle = footColor;
        this.roundRect(-thick / 2 - 2 * s, len - 4 * s, thick + 9 * s, 8 * s, 4 * s);
        ctx.fill();
      }
      ctx.restore();
    };

    // back leg + arm
    drawLimb(-2 * s, hipY, legB, 30 * s, 9 * s, "#c9915f", "#4a2f16");
    drawLimb(-4 * s, -58 * s - bounce, armB, 22 * s, 8 * s, "#c9915f");

    // torso
    ctx.fillStyle = shirt;
    this.roundRect(-13 * s, -64 * s - bounce, 26 * s, 32 * s, 9 * s);
    ctx.fill();
    ctx.fillStyle = shirtDark;
    this.roundRect(-13 * s, -44 * s - bounce, 26 * s, 12 * s, 7 * s);
    ctx.fill();
    ctx.fillStyle = shorts;
    this.roundRect(-13 * s, -38 * s - bounce, 26 * s, 12 * s, 5 * s);
    ctx.fill();

    // front leg + arm
    drawLimb(3 * s, hipY, legA, 32 * s, 10 * s, skin, "#5a3a1c");
    drawLimb(5 * s, -58 * s - bounce, armA, 23 * s, 9 * s, skin);

    // head
    const headY = -78 * s - bounce;
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(2 * s, headY, 14 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = hair;
    ctx.beginPath();
    ctx.arc(1 * s, headY - 3 * s, 14 * s, Math.PI * 1.02, Math.PI * 2.05);
    ctx.fill();
    ctx.fillRect(-13 * s, headY - 5 * s, 8 * s, 12 * s);
    // leaf headband
    ctx.fillStyle = "#1c8a3e";
    this.roundRect(-12 * s, headY - 12 * s, 28 * s, 7 * s, 3.5 * s);
    ctx.fill();
    ctx.fillStyle = "#33c264";
    ctx.beginPath();
    ctx.ellipse(14 * s, headY - 15 * s, 9 * s, 4 * s, -0.6, 0, Math.PI * 2);
    ctx.fill();
    // face
    ctx.fillStyle = "#111";
    ctx.beginPath();
    ctx.arc(9 * s, headY - 1 * s, 2.3 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#a86a4a";
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.arc(8 * s, headY + 5 * s, 4 * s, 0.1, Math.PI * 0.75);
    ctx.stroke();

    ctx.restore();

    // speed lines
    if (this.speed > this.targetMaxSpeed * 0.72 && !this.dead) {
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.lineWidth = 2 * s;
      for (let i = 0; i < 3; i++) {
        const ly = y - (26 + i * 22) * s;
        const lx = x - (40 + ((this.distance * 0.6 + i * 60) % 70)) * s;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx - 26 * s, ly);
        ctx.stroke();
      }
    }
  }

  private drawForeground() {
    const ctx = this.ctx;
    const { W, groundY, s } = this;
    const span = 1800;
    const off = (this.distance * 1.35) % span;
    ctx.fillStyle = "#0f5a2c";
    for (let i = 0; i < this.bushes.length; i++) {
      const b = this.bushes[i];
      let x = b.x - off;
      while (x < -200) x += span;
      if (x > W + 200) continue;
      const h = b.h * s;
      const w = b.w * s;
      ctx.beginPath();
      ctx.ellipse(x, groundY + 18 * s, w * 0.6, h * 0.7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(x + w * 0.42, groundY + 22 * s, w * 0.4, h * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private roundRect(x: number, y: number, w: number, h: number, r: number) {
    const ctx = this.ctx;
    const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x, y + rr);
    ctx.closePath();
  }
}
