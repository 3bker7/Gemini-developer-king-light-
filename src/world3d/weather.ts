import * as THREE from 'three';
import { hash2D } from './worldMath';

// ---------------------------------------------------------------------------
// Chain Step 2 / completion plan element 4 — weather & atmosphere.
// ATMOSPHERE ONLY, and it says so: nothing in src/game reads this module,
// no production, health, price or satisfaction number can ever be moved
// by it. The plan's bargain is honesty — weather that pretends to affect
// the game would be a lie; weather that declares itself decoration is a
// living sky.
//
// Determinism where it matters: the SCHEDULE (which days storm, when the
// rain falls, how thick the sand runs) is a pure function of
// (gameDay, secondsOfDay) — the same inputs the offline replay already
// reproduces — so a replayed day storms at the same hour. Particle MOTION
// rides the engine's session clock like the water shimmer and the sea
// sparkles; it is presentation, not state, and is never saved.
//
// Bounds (completion plan element 4, declared design numbers): at most
// ONE sandstorm window per day, lasting 2–6 game hours; rain is rarer
// (about one day in six) and never shares the sky with a storm.
// ---------------------------------------------------------------------------

export interface WeatherState {
  /** A sandstorm window is active right now. */
  storm: boolean;
  /** 0..1 ramped intensity inside the storm window. */
  stormIntensity: number;
  rain: boolean;
  /** 0..1 — drives cloud opacity and the sun-dimming factor. */
  cloudCover: number;
  /** 0..1 — drives airborne-sand opacity. */
  sandDensity: number;
  /** The day's single declared wind direction (radians). */
  windAngle: number;
}

const STORM_CHANCE = 0.5;
const RAIN_CHANCE = 0.16;

function stormWindow(gameDay: number): { start: number; dur: number } | null {
  if (hash2D(gameDay, 7.71) >= STORM_CHANCE) return null;
  return {
    start: 6 + hash2D(gameDay, 8.13) * 10,
    dur: 2 + hash2D(gameDay, 9.37) * 4,
  };
}

function rainWindow(gameDay: number): { start: number; dur: number } | null {
  if (hash2D(gameDay, 3.19) >= RAIN_CHANCE) return null;
  return {
    start: 4 + hash2D(gameDay, 4.71) * 12,
    dur: 1.5 + hash2D(gameDay, 5.53) * 2.5,
  };
}

export function evaluateWeather(
  gameDay: number,
  secondsOfDay: number
): WeatherState {
  const hour = secondsOfDay / 3600;
  const windAngle = hash2D(gameDay, 11.3) * Math.PI * 2;

  const stormWin = stormWindow(gameDay);
  let storm = false;
  let stormIntensity = 0;
  if (stormWin && hour >= stormWin.start && hour <= stormWin.start + stormWin.dur) {
    storm = true;
    const ramp = 0.5;
    stormIntensity = Math.max(
      0,
      Math.min(
        1,
        (hour - stormWin.start) / ramp,
        (stormWin.start + stormWin.dur - hour) / ramp
      )
    );
  }

  // Rain never shares the sky with a storm: if the day's windows overlap
  // at all, the storm owns the day.
  let rain = false;
  const rainWin = rainWindow(gameDay);
  if (rainWin) {
    const overlapsStorm =
      stormWin !== null &&
      rainWin.start < stormWin.start + stormWin.dur &&
      stormWin.start < rainWin.start + rainWin.dur;
    if (!overlapsStorm && hour >= rainWin.start && hour <= rainWin.start + rainWin.dur) {
      rain = true;
    }
  }

  let cloudCover =
    0.22 + 0.18 * (0.5 + 0.5 * Math.sin((hour / 12) * Math.PI + hash2D(gameDay, 6.1) * 6.28));
  if (storm) cloudCover = Math.max(cloudCover, 0.55 + 0.4 * stormIntensity);
  if (rain) cloudCover = Math.max(cloudCover, 0.8);

  let sandDensity = Math.max(
    0.04,
    0.1 + 0.06 * Math.sin(hour * 1.7 + hash2D(gameDay, 2.9) * 9)
  );
  if (storm) sandDensity = 0.1 + 0.85 * stormIntensity;
  if (rain) sandDensity = 0.03;

  return { storm, stormIntensity, rain, cloudCover, sandDensity, windAngle };
}

// --- FX rig ---------------------------------------------------------------
// Hard particle ceilings (plan hardening: the weather is a performance
// budget before it is a picture). Counts never grow at runtime.
const SAND_COUNT = 650;
const RAIN_COUNT = 850;
const CLOUD_COUNT = 10;
const BIRD_COUNT = 4;
const SAND_BOX = { x: 130, y: 13, z: 130 };
const RAIN_BOX = { x: 120, y: 28, z: 120 };

export interface WeatherFx {
  group: THREE.Group;
  update: (elapsedSeconds: number, state: WeatherState) => void;
  dispose: () => void;
}

function wrap(v: number, half: number): number {
  const range = half * 2;
  return ((((v + half) % range) + range) % range) - half;
}

export function createWeatherFx(softTexture: THREE.Texture): WeatherFx {
  const group = new THREE.Group();
  group.name = 'weatherFx';

  // Clouds: large soft sprites high above the kingdom, drifting slowly.
  const cloudMat = new THREE.SpriteMaterial({
    map: softTexture,
    color: 0x8d99a4,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const clouds: Array<{ sprite: THREE.Sprite; baseX: number; baseZ: number; speed: number; scale: number }> = [];
  for (let i = 0; i < CLOUD_COUNT; i++) {
    const sprite = new THREE.Sprite(cloudMat);
    const baseX = (hash2D(i, 21.7) - 0.5) * 200;
    const baseZ = (hash2D(i, 33.1) - 0.5) * 160;
    const scale = 34 + hash2D(i, 47.9) * 26;
    sprite.position.set(baseX, 46 + hash2D(i, 55.3) * 16, baseZ);
    sprite.scale.set(scale, scale * 0.36, 1);
    group.add(sprite);
    clouds.push({ sprite, baseX, baseZ, speed: 0.55 + hash2D(i, 61.7) * 0.5, scale });
  }

  // Airborne sand: points drifting on the day's wind.
  const sandBase = new Float32Array(SAND_COUNT * 3);
  for (let i = 0; i < SAND_COUNT; i++) {
    sandBase[i * 3] = (hash2D(i, 71.3) - 0.5) * SAND_BOX.x;
    sandBase[i * 3 + 1] = 0.3 + hash2D(i, 83.9) * SAND_BOX.y;
    sandBase[i * 3 + 2] = (hash2D(i, 97.1) - 0.5) * SAND_BOX.z;
  }
  const sandGeo = new THREE.BufferGeometry();
  sandGeo.setAttribute('position', new THREE.BufferAttribute(sandBase.slice(), 3));
  const sandMat = new THREE.PointsMaterial({
    color: 0xd9b878,
    size: 0.32,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const sand = new THREE.Points(sandGeo, sandMat);
  sand.frustumCulled = false;
  group.add(sand);

  // Rain: points falling through a tall box, visible only while it rains.
  const rainBase = new Float32Array(RAIN_COUNT * 3);
  for (let i = 0; i < RAIN_COUNT; i++) {
    rainBase[i * 3] = (hash2D(i, 113.7) - 0.5) * RAIN_BOX.x;
    rainBase[i * 3 + 1] = hash2D(i, 127.3) * RAIN_BOX.y;
    rainBase[i * 3 + 2] = (hash2D(i, 131.9) - 0.5) * RAIN_BOX.z;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainBase.slice(), 3));
  const rainMat = new THREE.PointsMaterial({
    color: 0xafc6d8,
    size: 0.16,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const rain = new THREE.Points(rainGeo, rainMat);
  rain.frustumCulled = false;
  rain.visible = false;
  group.add(rain);

  // Distant birds: two flapping wing planes on a slow circle. They
  // shelter in storms and heavy sand (visible only in fair air).
  const birdMat = new THREE.MeshBasicMaterial({
    color: 0x2e2a24,
    side: THREE.DoubleSide,
  });
  const wingGeo = new THREE.PlaneGeometry(0.62, 0.14);
  wingGeo.translate(0.31, 0, 0);
  const birds: Array<{ root: THREE.Group; wingL: THREE.Mesh; wingR: THREE.Mesh; radius: number; phase: number; speed: number }> = [];
  for (let i = 0; i < BIRD_COUNT; i++) {
    const root = new THREE.Group();
    const wingL = new THREE.Mesh(wingGeo, birdMat);
    wingL.rotation.y = Math.PI;
    const wingR = new THREE.Mesh(wingGeo, birdMat);
    root.add(wingL);
    root.add(wingR);
    group.add(root);
    birds.push({
      root,
      wingL,
      wingR,
      radius: 42 + i * 7,
      phase: i * 1.7,
      speed: 0.045 + i * 0.008,
    });
  }

  const update = (elapsedSeconds: number, state: WeatherState): void => {
    const t = elapsedSeconds;

    cloudMat.opacity = state.cloudCover * 0.5;
    for (const c of clouds) {
      c.sprite.position.x = wrap(c.baseX + t * c.speed, 115);
      c.sprite.position.z = c.baseZ + Math.sin(t * 0.05 + c.baseX) * 2;
    }

    sandMat.opacity = state.sandDensity * 0.5;
    const windX = Math.cos(state.windAngle);
    const windZ = Math.sin(state.windAngle);
    const drift = (t * 3.2) % (SAND_BOX.x * 2);
    const pos = sandGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < SAND_COUNT; i++) {
      const bx = sandBase[i * 3];
      const by = sandBase[i * 3 + 1];
      const bz = sandBase[i * 3 + 2];
      pos.setXYZ(
        i,
        wrap(bx + windX * drift, SAND_BOX.x / 2),
        by + Math.sin(t * 0.8 + bx * 0.4) * 0.35,
        wrap(bz + windZ * drift, SAND_BOX.z / 2)
      );
    }
    pos.needsUpdate = true;

    rain.visible = state.rain;
    if (state.rain) {
      rainMat.opacity = 0.5;
      const rPos = rainGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < RAIN_COUNT; i++) {
        const bx = rainBase[i * 3];
        const by = rainBase[i * 3 + 1];
        const bz = rainBase[i * 3 + 2];
        const fall = (by + t * 19) % RAIN_BOX.y;
        rPos.setXYZ(i, bx + windX * fall * 0.12, RAIN_BOX.y - fall, bz + windZ * fall * 0.12);
      }
      rPos.needsUpdate = true;
    }

    const birdsVisible = state.sandDensity < 0.4 && !state.rain;
    for (const b of birds) {
      b.root.visible = birdsVisible;
      if (!birdsVisible) continue;
      const a = t * b.speed + b.phase;
      b.root.position.set(Math.cos(a) * b.radius, 26 + Math.sin(t * 0.3 + b.phase) * 2.5, Math.sin(a) * b.radius);
      b.root.rotation.y = -a;
      const flap = Math.sin(t * 8 + b.phase * 3) * 0.55;
      b.wingL.rotation.z = flap;
      b.wingR.rotation.z = -flap;
    }
  };

  const dispose = (): void => {
    sandGeo.dispose();
    rainGeo.dispose();
    wingGeo.dispose();
    cloudMat.dispose();
    sandMat.dispose();
    rainMat.dispose();
    birdMat.dispose();
  };

  return { group, update, dispose };
}
