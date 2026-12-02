import * as THREE from 'three';
import { graveSlotLocalOffset } from '../game/inheritance';
import type { CemeteryState, Cube } from '../game/types';
import { cellToWorldCenter, getTerrainHeightAt } from './worldMath';

/**
 * V5 Prompt 11 (E4 visual): the graves themselves. The cemetery building
 * model is only the walled PLOT; every headstone here exists because a
 * real GraveRecord says a named citizen is buried in that cube at that
 * slot (inheritance.ts is the single source of truth — slot offsets come
 * from graveSlotLocalOffset, shared with the data). Queued graves (no
 * plot yet) render NOTHING: the world never shows a burial that did not
 * happen. The group rebuilds only when the grave assignment changes.
 */
export class CemeteryVisualsManager {
  public readonly group = new THREE.Group();
  private readonly stoneGeo = new THREE.BoxGeometry(0.55, 0.85, 0.14);
  private readonly moundGeo = new THREE.BoxGeometry(0.7, 0.22, 1.7);
  private readonly stoneMat = new THREE.MeshStandardMaterial({
    color: 0xcfc8b8,
    roughness: 0.95,
  });
  private readonly moundMat = new THREE.MeshStandardMaterial({
    color: 0x8a6a48,
    roughness: 1,
  });
  private signature = '';

  public sync(cemetery: CemeteryState | undefined, cubes: Cube[]): void {
    const graves = (cemetery?.graves ?? []).filter(
      (g) => g.cubeId !== null && g.slot !== null
    );
    const signature = graves
      .map((g) => `${g.cubeId}:${g.slot}`)
      .sort()
      .join('|');
    if (signature === this.signature) return;
    this.signature = signature;

    // Clear the previous stones
    while (this.group.children.length > 0) {
      const child = this.group.children.pop()!;
      this.group.remove(child);
    }
    if (graves.length === 0) return;

    const cubeById = new Map<number, Cube>();
    for (const c of cubes) cubeById.set(c.id, c);
    const seaCoords = cubes
      .filter((c) => c.themeId === 'sea' || c.secondThemeId === 'sea')
      .map((c) => cellToWorldCenter(c.row, c.col));

    for (const grave of graves) {
      const cube = cubeById.get(grave.cubeId!);
      if (!cube) continue;
      const center = cellToWorldCenter(cube.row, cube.col);
      const { dx, dz } = graveSlotLocalOffset(grave.slot!);
      const x = center.x + dx;
      const z = center.z + dz;
      const groundY = getTerrainHeightAt(x, z, seaCoords);

      const mound = new THREE.Mesh(this.moundGeo, this.moundMat);
      mound.position.set(x, groundY + 0.13, z + 0.35);
      this.group.add(mound);

      const stone = new THREE.Mesh(this.stoneGeo, this.stoneMat);
      stone.position.set(x, groundY + 0.45, z - 0.45);
      this.group.add(stone);
    }
  }

  public dispose(): void {
    this.stoneGeo.dispose();
    this.moundGeo.dispose();
    this.stoneMat.dispose();
    this.moundMat.dispose();
    this.group.clear();
  }
}
