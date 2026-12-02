import * as THREE from 'three';
import { findChainPathCellList } from '../game/chains';
import type { Cube, TransportJob } from '../game/types';
import { cellToWorldCenter, getTerrainHeightAt } from './worldMath';

/**
 * V5 Prompt 7 (E3 visual): goods in transit are VISIBLE in the world.
 * Every active transport job renders as a carried sack walking the exact
 * street route the chain engine computed for it (transit-legal cells
 * only — never across water, never through a building), progressing with
 * the chain tick so the sack arrives when the stock does. No teleporting
 * visuals for a simulation that does not teleport.
 */

const RESOURCE_COLORS: Record<TransportJob['resource'], number> = {
  wheat: 0xd9a441, // golden grain sack
  flour: 0xf2ead8, // pale flour sack
  bread: 0xb06a32, // baked-bread crate
  cotton: 0xf7f3e8, // white cotton bale
  // Chain-plan element 4 (flax): the blue-flowered fiber rides in a
  // blue bale — the same flax blue as the field (0x6a86dc), distinct
  // from white cotton and the dyed-cloth bolt.
  flax: 0x6a86dc, // blue flax bale
  cloth: 0x7d9bb3, // dyed cloth bolt
  clothes: 0x9e4c5b, // folded garments crate
  // Chain-plan element 5 (leather → shoes): the raw hide rides as a
  // pale-tan hide roll, the tanned leather as a brown hide stack, the
  // shoes as a dark-brown shoe crate — each distinct on the road.
  hide: 0xc9a06a, // pale raw-hide roll
  leather: 0x8b5a2b, // tanned leather stack
  shoes: 0x5a3a22, // dark shoe crate
  // Chain-plan element 6 (iron/tools): forged tools ride as a steel-grey
  // tool crate — metal, distinct from every bale and food crate.
  tools: 0x8a8f98, // steel tool crate
  meal: 0xb06a32, // never transported (venue-local) — completeness only
  drink: 0x7d9bb3, // never transported (venue-local) — completeness only
  // Chain-plan element 7 (B23): the restock legs carry raw food from the
  // central warehouse to the shelves — each food its own crate colour.
  fish: 0x4a7d9b, // blue-grey fish crate
  crops: 0x5e9e4a, // green vegetable crate
  fruit: 0xd97b2f, // orange fruit crate
  lamb: 0xc25e6e, // rose lamb crate
  beef: 0x8e3b46, // deep-red beef crate
};

interface ActiveVisual {
  jobId: number;
  group: THREE.Group;
  points: THREE.Vector3[];
  totalLength: number;
  departTick: number;
  arriveTick: number;
}

export class TransportVisualsManager {
  public readonly group = new THREE.Group();
  private readonly visuals = new Map<number, ActiveVisual>();
  private readonly sackGeo = new THREE.SphereGeometry(0.34, 8, 6);
  private readonly crateGeo = new THREE.BoxGeometry(0.55, 0.4, 0.55);
  private readonly materials = new Map<number, THREE.MeshStandardMaterial>();
  private lastTick = 0;
  private lastSyncAtMs = 0;

  private materialFor(color: number): THREE.MeshStandardMaterial {
    let mat = this.materials.get(color);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color, roughness: 0.9 });
      this.materials.set(color, mat);
    }
    return mat;
  }

  private buildPoints(cubes: Cube[], job: TransportJob): THREE.Vector3[] | null {
    const from = cubes.find((c) => c.id === job.fromCubeId);
    const to = cubes.find((c) => c.id === job.toCubeId);
    if (!from || !to) return null;
    const cells = findChainPathCellList(cubes, from, to);
    if (!cells || cells.length === 0) return null;
    const seaCoords = cubes
      .filter((c) => c.themeId === 'sea' || c.secondThemeId === 'sea')
      .map((c) => cellToWorldCenter(c.row, c.col));
    return cells.map((cell) => {
      const { x, z } = cellToWorldCenter(cell.row, cell.col);
      const y = getTerrainHeightAt(x, z, seaCoords) + 0.55;
      return new THREE.Vector3(x, y, z);
    });
  }

  private static pathLength(points: THREE.Vector3[]): number {
    let total = 0;
    for (let i = 1; i < points.length; i++) total += points[i].distanceTo(points[i - 1]);
    return total;
  }

  private static pointAt(
    points: THREE.Vector3[],
    totalLength: number,
    fraction: number,
    out: THREE.Vector3
  ): void {
    if (points.length === 0) return;
    if (points.length === 1 || totalLength <= 0) {
      out.copy(points[0]);
      return;
    }
    let remaining = THREE.MathUtils.clamp(fraction, 0, 1) * totalLength;
    for (let i = 1; i < points.length; i++) {
      const seg = points[i].distanceTo(points[i - 1]);
      if (remaining <= seg) {
        const t = seg > 0 ? remaining / seg : 0;
        out.lerpVectors(points[i - 1], points[i], t);
        return;
      }
      remaining -= seg;
    }
    out.copy(points[points.length - 1]);
  }

  sync(jobs: TransportJob[], cubes: Cube[], chainTick: number): void {
    this.lastTick = chainTick;
    this.lastSyncAtMs = performance.now();
    const seen = new Set<number>();
    for (const job of jobs) {
      seen.add(job.id);
      if (this.visuals.has(job.id)) continue;
      const points = this.buildPoints(cubes, job);
      if (!points) continue;
      const group = new THREE.Group();
      const color = RESOURCE_COLORS[job.resource];
      const isCrate =
        job.resource === 'bread' || job.resource === 'cloth' || job.resource === 'clothes';
      const sack = new THREE.Mesh(
        isCrate ? this.crateGeo : this.sackGeo,
        this.materialFor(color)
      );
      if (!isCrate) sack.scale.set(1, 0.82, 1);
      sack.castShadow = true;
      group.add(sack);
      // A second smaller sack when the load is a full batch — the load
      // shown matches the amount carried (1 sack < 4, 2 sacks = 4).
      if (job.amount >= 4) {
        const sack2 = new THREE.Mesh(this.sackGeo, this.materialFor(color));
        sack2.scale.set(0.8, 0.66, 0.8);
        sack2.position.set(0.42, -0.08, 0.18);
        group.add(sack2);
      }
      this.group.add(group);
      this.visuals.set(job.id, {
        jobId: job.id,
        group,
        points,
        totalLength: TransportVisualsManager.pathLength(points),
        departTick: job.departTick,
        arriveTick: job.arriveTick,
      });
    }
    for (const [id, visual] of this.visuals) {
      if (seen.has(id)) continue;
      this.group.remove(visual.group);
      this.visuals.delete(id);
    }
  }

  update(): void {
    if (this.visuals.size === 0) return;
    // Smooth interpolation between 1-second chain ticks.
    const elapsedTicks = (performance.now() - this.lastSyncAtMs) / 1000;
    const nowTick = this.lastTick + elapsedTicks;
    const tmp = new THREE.Vector3();
    for (const visual of this.visuals.values()) {
      const span = Math.max(1, visual.arriveTick - visual.departTick);
      const fraction = (nowTick - visual.departTick) / span;
      TransportVisualsManager.pointAt(visual.points, visual.totalLength, fraction, tmp);
      // Gentle carrying bob — the load is being walked, not gliding.
      tmp.y += Math.abs(Math.sin(nowTick * Math.PI * 2)) * 0.05;
      visual.group.position.copy(tmp);
    }
  }

  dispose(): void {
    for (const visual of this.visuals.values()) this.group.remove(visual.group);
    this.visuals.clear();
    this.sackGeo.dispose();
    this.crateGeo.dispose();
    for (const mat of this.materials.values()) mat.dispose();
    this.materials.clear();
  }
}
