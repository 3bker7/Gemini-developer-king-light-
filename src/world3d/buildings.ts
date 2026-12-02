import * as THREE from 'three';
import { THEMES } from '../game/constants';
import type { PackageId } from '../game/themePackages';
import type { ThemeId } from '../game/types';
import {
  createBlobShadowTexture,
  createFunctionalSignTexture,
  type FunctionalSignKind,
  createLightBeamTexture,
  createMarbleTexture,
  createPackedEarthTexture,
  createPharaonicStripeTexture,
  createPlasterTexture,
  createRoyalBannerTexture,
  createRoyalPlazaTexture,
  createSoftCircleTexture,
  createStoneBlocksTexture,
  createTerracottaRoofTexture,
  createThatchTexture,
  createWoodPlanksTexture,
} from './textures';
import { hash2D } from './worldMath';
export {
  type AnchorPoint,
  type AnchorWorldContext,
  type BuildingAnchors,
  type FootprintRect,
  getBuildingAnchors,
} from './anchors';

export interface BuildingTexturesBundle {
  plaster: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  stone: THREE.CanvasTexture;
  terracotta: THREE.CanvasTexture;
  thatch: THREE.CanvasTexture;
  marble: THREE.CanvasTexture;
  packedEarth: THREE.CanvasTexture;
  blobShadow: THREE.CanvasTexture;
  royalBanner: THREE.CanvasTexture;
  royalPlaza: THREE.CanvasTexture;
  pharaonicStripe: THREE.CanvasTexture;
  softGlow: THREE.CanvasTexture;
  beamGlow: THREE.CanvasTexture;
  awning: THREE.CanvasTexture;
  unstaffed: THREE.CanvasTexture;
}

export interface BuildingLibrary {
  materials: {
    plaster: THREE.MeshStandardMaterial;
    terracotta: THREE.MeshStandardMaterial;
    stone: THREE.MeshStandardMaterial;
    marble: THREE.MeshStandardMaterial;
    thatch: THREE.MeshStandardMaterial;
    wood: THREE.MeshStandardMaterial;
    darkWood: THREE.MeshStandardMaterial;
    soil: THREE.MeshStandardMaterial;
    forestSoil: THREE.MeshStandardMaterial;
    pastureGrass: THREE.MeshStandardMaterial;
    foliageMain: THREE.MeshStandardMaterial;
    foliageDark: THREE.MeshStandardMaterial;
    cropGreen: THREE.MeshStandardMaterial;
    cropWheat: THREE.MeshStandardMaterial;
    fruitAccent: THREE.MeshStandardMaterial;
    awning: THREE.MeshStandardMaterial;
    wellWater: THREE.MeshStandardMaterial;
    sheepWhite: THREE.MeshStandardMaterial;
    cowBrown: THREE.MeshStandardMaterial;
    goldAccent: THREE.MeshStandardMaterial;
    bannerTeal: THREE.MeshStandardMaterial;
    bannerCrimson: THREE.MeshStandardMaterial;
    ironOre: THREE.MeshStandardMaterial;
    copperOre: THREE.MeshStandardMaterial;
    gemCrystal: THREE.MeshStandardMaterial;
    oilDark: THREE.MeshStandardMaterial;
    clinicEmerald: THREE.MeshStandardMaterial;
    warmWindow: THREE.MeshStandardMaterial;
    polishedMarble: THREE.MeshStandardMaterial;
    sandstone: THREE.MeshStandardMaterial;
    sandstoneDark: THREE.MeshStandardMaterial;
    lapis: THREE.MeshStandardMaterial;
    turquoise: THREE.MeshStandardMaterial;
    pharaonicAwning: THREE.MeshStandardMaterial;
    royalBanner: THREE.MeshStandardMaterial;
    royalPlaza: THREE.MeshStandardMaterial;
    packedEarth: THREE.MeshBasicMaterial;
    blobShadow: THREE.MeshBasicMaterial;
    goldRing: THREE.MeshBasicMaterial;
    ringTrack: THREE.MeshBasicMaterial;
  };
  geometries: {
    cropStalk: THREE.ConeGeometry;
    roundedFullPlot: THREE.ExtrudeGeometry;
    roundedPasturePlot: THREE.ExtrudeGeometry;
    foundationFull: THREE.PlaneGeometry;
    foundationHalf: THREE.PlaneGeometry;
    shadowFull: THREE.PlaneGeometry;
    shadowHalf: THREE.PlaneGeometry;
    barrel: THREE.CylinderGeometry;
    crate: THREE.BoxGeometry;
    sack: THREE.SphereGeometry;
  };
  unstaffedTexture: THREE.CanvasTexture;
  /** Shared FX textures for LEGENDARY light-ray rigs (library-owned lifetime). */
  fxTextures: {
    softGlow: THREE.CanvasTexture;
    beamGlow: THREE.CanvasTexture;
  };
  dispose: () => void;
}

/** A cloth mesh whose vertices wave in the breeze (driven by WorldEngine). */
export interface ClothWave {
  mesh: THREE.Mesh;
  /** Pristine copy of the geometry position attribute (x,y,z per vertex). */
  basePositions: Float32Array;
  phase: number;
}

/** Animated light-ray rig for LEGENDARY designs (driven by WorldEngine). */
export interface LightRayFx {
  beamsGroup: THREE.Group;
  beamMaterials: THREE.MeshBasicMaterial[];
  glowMaterial: THREE.MeshBasicMaterial;
}

export interface PastureAnimal {
  mesh: THREE.Group;
  x: number;
  z: number;
  targetX: number;
  targetZ: number;
  speed: number;
  pauseTimer: number;
}

export interface BuildingVisualHandle {
  key: string;
  cubeId: number;
  slot: 0 | 1;
  themeId: ThemeId;
  /** Theme package whose model this handle renders (Graphics Round 2). */
  packageId: PackageId;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  riseAge: number;
  isUnstaffedVisual: boolean;
  unstaffedSprite: THREE.Sprite | null;
  progressArcMesh: THREE.Mesh | null;
  progressTrackMesh: THREE.Mesh | null;
  lastProgressBucket: number;
  farmCropsMesh: THREE.InstancedMesh | null;
  farmCropOffsets: Array<{ x: number; z: number; rot: number; baseScale: number }>;
  animals: PastureAnimal[];
  /**
   * Chain Step 2 (B23 food channel): the shop/bakery shelf unit whose
   * tiers Chain Step 3 will fill from real shelf stock via
   * applyShelfFillVisual. Null for every building without shelves.
   */
  shelfGroup: THREE.Group | null;
  clonedMaterials: THREE.Material[];
  /** Waving cloth pieces (LEGENDARY palace banners); empty for normal buildings. */
  clothWaves: ClothWave[];
  /** Window materials whose emissive follows the night lamp-glow curve. */
  nightGlowMaterials: THREE.MeshStandardMaterial[];
  /** Animated god-ray rig (LEGENDARY palace); null for normal buildings. */
  lightRayFx: LightRayFx | null;
}

function createRoundedRectShape(width: number, depth: number, radius: number): THREE.Shape {
  const w = width / 2;
  const d = depth / 2;
  const r = Math.min(radius, w * 0.45, d * 0.45);
  const shape = new THREE.Shape();
  shape.moveTo(-w + r, -d);
  shape.lineTo(w - r, -d);
  shape.quadraticCurveTo(w, -d, w, -d + r);
  shape.lineTo(w, d - r);
  shape.quadraticCurveTo(w, d, w - r, d);
  shape.lineTo(-w + r, d);
  shape.quadraticCurveTo(-w, d, -w, d - r);
  shape.lineTo(-w, -d + r);
  shape.quadraticCurveTo(-w, -d, -w + r, -d);
  shape.closePath();
  return shape;
}

function createPrismRoofGeometry(width: number, height: number, depth: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.lineTo(0, height);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

export function createBuildingLibrary(
  awningTexture: THREE.CanvasTexture,
  unstaffedTexture: THREE.CanvasTexture
): BuildingLibrary {
  const ownedTextures = {
    plaster: createPlasterTexture(4),
    wood: createWoodPlanksTexture(4),
    stone: createStoneBlocksTexture(4),
    terracotta: createTerracottaRoofTexture(4),
    thatch: createThatchTexture(4),
    marble: createMarbleTexture(4),
    packedEarth: createPackedEarthTexture(4),
    blobShadow: createBlobShadowTexture(),
    royalBanner: createRoyalBannerTexture(4),
    royalPlaza: createRoyalPlazaTexture(4),
    pharaonicStripe: createPharaonicStripeTexture(4),
    softGlow: createSoftCircleTexture(),
    beamGlow: createLightBeamTexture(),
  };
  const tex: BuildingTexturesBundle = {
    ...ownedTextures,
    awning: awningTexture,
    unstaffed: unstaffedTexture,
  };

  // All building materials use procedural 512px canvas maps + roughness maps (zero flat colors)
  const materials = {
    plaster: new THREE.MeshStandardMaterial({
      map: tex.plaster,
      roughnessMap: tex.plaster,
      roughness: 0.9,
      metalness: 0.02,
    }),
    terracotta: new THREE.MeshStandardMaterial({
      map: tex.terracotta,
      roughnessMap: tex.terracotta,
      roughness: 0.72,
      metalness: 0.03,
    }),
    stone: new THREE.MeshStandardMaterial({
      map: tex.stone,
      roughnessMap: tex.stone,
      roughness: 0.92,
      metalness: 0.04,
    }),
    marble: new THREE.MeshStandardMaterial({
      map: tex.marble,
      roughnessMap: tex.marble,
      roughness: 0.56,
      metalness: 0.06,
    }),
    thatch: new THREE.MeshStandardMaterial({
      map: tex.thatch,
      roughnessMap: tex.thatch,
      roughness: 0.95,
      metalness: 0.0,
    }),
    wood: new THREE.MeshStandardMaterial({
      map: tex.wood,
      roughnessMap: tex.wood,
      roughness: 0.86,
      metalness: 0.02,
    }),
    darkWood: new THREE.MeshStandardMaterial({
      map: tex.wood,
      color: 0x705640,
      roughness: 0.88,
      metalness: 0.02,
    }),
    soil: new THREE.MeshStandardMaterial({
      map: tex.plaster,
      color: 0x7c5332,
      roughness: 0.96,
      metalness: 0.0,
    }),
    forestSoil: new THREE.MeshStandardMaterial({
      map: tex.plaster,
      color: 0x5c442b,
      roughness: 0.96,
      metalness: 0.0,
    }),
    pastureGrass: new THREE.MeshStandardMaterial({
      map: tex.thatch,
      color: 0x7aa348,
      roughness: 0.92,
      metalness: 0.0,
    }),
    foliageMain: new THREE.MeshStandardMaterial({
      map: tex.thatch,
      color: 0x3b6e44,
      roughness: 0.86,
      metalness: 0.0,
    }),
    foliageDark: new THREE.MeshStandardMaterial({
      map: tex.thatch,
      color: 0x2c5635,
      roughness: 0.88,
      metalness: 0.0,
    }),
    cropGreen: new THREE.MeshStandardMaterial({
      map: tex.thatch,
      color: 0x5a9649,
      roughness: 0.82,
      metalness: 0.0,
    }),
    cropWheat: new THREE.MeshStandardMaterial({
      map: tex.thatch,
      color: 0xd4ad52,
      roughness: 0.82,
      metalness: 0.0,
    }),
    fruitAccent: new THREE.MeshStandardMaterial({
      map: tex.plaster,
      color: 0xc9623b,
      roughness: 0.65,
      metalness: 0.02,
    }),
    awning: new THREE.MeshStandardMaterial({
      map: tex.awning,
      roughness: 0.78,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
    wellWater: new THREE.MeshStandardMaterial({
      color: 0x2b7a9b,
      roughness: 0.16,
      metalness: 0.08,
    }),
    sheepWhite: new THREE.MeshStandardMaterial({
      map: tex.plaster,
      color: 0xeee5d5,
      roughness: 0.94,
      metalness: 0.0,
    }),
    cowBrown: new THREE.MeshStandardMaterial({
      map: tex.wood,
      color: 0x875c3e,
      roughness: 0.9,
      metalness: 0.0,
    }),
    goldAccent: new THREE.MeshStandardMaterial({
      map: tex.marble,
      color: 0xdcb043,
      roughness: 0.28,
      metalness: 0.72,
    }),
    bannerTeal: new THREE.MeshStandardMaterial({
      map: tex.plaster,
      color: 0x1a6157,
      roughness: 0.8,
      side: THREE.DoubleSide,
    }),
    bannerCrimson: new THREE.MeshStandardMaterial({
      map: tex.plaster,
      color: 0xa44736,
      roughness: 0.8,
      side: THREE.DoubleSide,
    }),
    ironOre: new THREE.MeshStandardMaterial({
      map: tex.stone,
      color: 0x626b73,
      roughness: 0.55,
      metalness: 0.48,
    }),
    copperOre: new THREE.MeshStandardMaterial({
      map: tex.stone,
      color: 0xb56d44,
      roughness: 0.45,
      metalness: 0.52,
    }),
    gemCrystal: new THREE.MeshStandardMaterial({
      map: tex.marble,
      color: 0x2c9c7d,
      roughness: 0.22,
      metalness: 0.25,
    }),
    oilDark: new THREE.MeshStandardMaterial({
      map: tex.stone,
      color: 0x2c2a28,
      roughness: 0.35,
      metalness: 0.2,
    }),
    clinicEmerald: new THREE.MeshStandardMaterial({
      map: tex.marble,
      color: 0x2f8752,
      roughness: 0.5,
      metalness: 0.05,
    }),
    warmWindow: new THREE.MeshStandardMaterial({
      color: 0xffe4a0,
      emissive: 0xe8a430,
      emissiveIntensity: 0.72,
      roughness: 0.24,
      metalness: 0.12,
    }),
    // Round-1 LEGENDARY Palace materials: polished marble reads against the
    // rougher hall marble through roughness contrast + environment reflection.
    polishedMarble: new THREE.MeshStandardMaterial({
      map: tex.marble,
      roughnessMap: tex.marble,
      roughness: 0.32,
      metalness: 0.05,
    }),
    royalBanner: new THREE.MeshStandardMaterial({
      map: tex.royalBanner,
      roughness: 0.82,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
    royalPlaza: new THREE.MeshStandardMaterial({
      map: tex.royalPlaza,
      roughnessMap: tex.royalPlaza,
      roughness: 0.78,
      metalness: 0.04,
    }),
    // Graphics Round 2 (حزمة الفراعنة): warm limestone/sandstone from the
    // shared stone-block texture (tint separates it from the grey base
    // stone), lapis + turquoise glazed accents, striped market cloth.
    sandstone: new THREE.MeshStandardMaterial({
      map: tex.stone,
      roughnessMap: tex.stone,
      color: 0xe8d09a,
      roughness: 0.88,
      metalness: 0.03,
    }),
    sandstoneDark: new THREE.MeshStandardMaterial({
      map: tex.stone,
      roughnessMap: tex.stone,
      color: 0xc7a468,
      roughness: 0.9,
      metalness: 0.03,
    }),
    lapis: new THREE.MeshStandardMaterial({
      map: tex.marble,
      color: 0x2c56a8,
      roughness: 0.38,
      metalness: 0.08,
    }),
    turquoise: new THREE.MeshStandardMaterial({
      map: tex.marble,
      color: 0x2fa3a0,
      roughness: 0.42,
      metalness: 0.08,
    }),
    pharaonicAwning: new THREE.MeshStandardMaterial({
      map: tex.pharaonicStripe,
      roughness: 0.78,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
    packedEarth: new THREE.MeshBasicMaterial({
      map: tex.packedEarth,
      color: new THREE.Color(0.92, 0.92, 0.92),
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    blobShadow: new THREE.MeshBasicMaterial({
      map: tex.blobShadow,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    goldRing: new THREE.MeshBasicMaterial({
      color: 0xe6b84b,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
    ringTrack: new THREE.MeshBasicMaterial({
      color: 0x2b2118,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  };

  const roundedFullShape = createRoundedRectShape(8.2, 8.2, 1.5);
  const roundedFullPlot = new THREE.ExtrudeGeometry(roundedFullShape, {
    depth: 0.26,
    bevelEnabled: true,
    bevelThickness: 0.07,
    bevelSize: 0.12,
    bevelSegments: 2,
  });
  roundedFullPlot.rotateX(-Math.PI / 2);

  const roundedPastureShape = createRoundedRectShape(8.4, 8.4, 1.7);
  const roundedPasturePlot = new THREE.ExtrudeGeometry(roundedPastureShape, {
    depth: 0.2,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.12,
    bevelSegments: 2,
  });
  roundedPasturePlot.rotateX(-Math.PI / 2);

  const cropStalk = new THREE.ConeGeometry(0.32, 1.18, 5);
  cropStalk.translate(0, 0.59, 0);

  const foundationFull = new THREE.PlaneGeometry(10.6, 10.6);
  foundationFull.rotateX(-Math.PI / 2);

  const foundationHalf = new THREE.PlaneGeometry(5.6, 5.6);
  foundationHalf.rotateX(-Math.PI / 2);

  const shadowFull = new THREE.PlaneGeometry(9.2, 9.2);
  shadowFull.rotateX(-Math.PI / 2);

  const shadowHalf = new THREE.PlaneGeometry(4.8, 4.8);
  shadowHalf.rotateX(-Math.PI / 2);

  const barrel = new THREE.CylinderGeometry(0.24, 0.22, 0.52, 8);
  barrel.translate(0, 0.26, 0);

  const crate = new THREE.BoxGeometry(0.48, 0.45, 0.48);
  crate.translate(0, 0.225, 0);

  const sack = new THREE.SphereGeometry(0.26, 7, 6);
  sack.scale(1.1, 0.78, 0.9);
  sack.translate(0, 0.2, 0);

  return {
    materials,
    geometries: {
      cropStalk,
      roundedFullPlot,
      roundedPasturePlot,
      foundationFull,
      foundationHalf,
      shadowFull,
      shadowHalf,
      barrel,
      crate,
      sack,
    },
    unstaffedTexture: tex.unstaffed,
    fxTextures: {
      softGlow: tex.softGlow,
      beamGlow: tex.beamGlow,
    },
    dispose: () => {
      Object.values(materials).forEach((m) => m.dispose());
      Object.values(ownedTextures).forEach((t) => t.dispose());
      cropStalk.dispose();
      roundedFullPlot.dispose();
      roundedPasturePlot.dispose();
      foundationFull.dispose();
      foundationHalf.dispose();
      shadowFull.dispose();
      shadowHalf.dispose();
      barrel.dispose();
      crate.dispose();
      sack.dispose();
    },
  };
}

function enableShadows(obj: THREE.Object3D, cast = true, receive = true) {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

function addSmallProps(
  g: THREE.Group,
  lib: BuildingLibrary,
  kind: 'crates' | 'sacks' | 'cart' | 'laundry'
) {
  if (kind === 'crates') {
    const c1 = new THREE.Mesh(lib.geometries.crate, lib.materials.wood);
    c1.position.set(1.85, 0.02, 1.35);
    c1.rotation.y = 0.25;
    g.add(c1);

    const b1 = new THREE.Mesh(lib.geometries.barrel, lib.materials.darkWood);
    b1.position.set(2.15, 0.02, 0.8);
    g.add(b1);
  } else if (kind === 'sacks') {
    const s1 = new THREE.Mesh(lib.geometries.sack, lib.materials.thatch);
    s1.position.set(-1.75, 0.02, 1.45);
    g.add(s1);
    const s2 = new THREE.Mesh(lib.geometries.sack, lib.materials.thatch);
    s2.position.set(-1.35, 0.02, 1.65);
    g.add(s2);
  } else if (kind === 'cart') {
    const cartBed = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.28, 0.72),
      lib.materials.wood
    );
    cartBed.position.set(-2.05, 0.42, 1.3);
    cartBed.rotation.y = 0.35;
    g.add(cartBed);

    const wheelGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.1, 8);
    wheelGeo.rotateX(Math.PI / 2);
    const w1 = new THREE.Mesh(wheelGeo, lib.materials.darkWood);
    w1.position.set(-2.05, 0.24, 1.65);
    g.add(w1);
    const w2 = new THREE.Mesh(wheelGeo, lib.materials.darkWood);
    w2.position.set(-2.05, 0.24, 0.95);
    g.add(w2);
  } else if (kind === 'laundry') {
    const p1 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 1.25, 5),
      lib.materials.wood
    );
    p1.position.set(-1.85, 0.62, 0.95);
    g.add(p1);
    const p2 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 1.25, 5),
      lib.materials.wood
    );
    p2.position.set(-1.85, 0.62, -0.75);
    g.add(p2);
    const cloth = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.42, 1.15),
      lib.materials.plaster
    );
    cloth.position.set(-1.85, 0.95, 0.1);
    g.add(cloth);
  }
}


// ---------------------------------------------------------------------------
// Chain Step 2 — functional signs (completion plan element 1أ).
// A sign is a pictogram of the building's real craft, readable from the
// street: «which factory makes what» without opening a panel. It carries
// no numbers and no state, so it cannot lie about stock or output; the
// work-state truth stays with applyUnstaffedVisual, which greys the whole
// bodyGroup — signs included — when a building has no crew.
// Sign textures are cached for the module's lifetime (17 small canvases);
// each sign's face MATERIAL is per-building so disposeBuildingVisual can
// release it with the building, exactly like every other non-shared
// material in this file.
// ---------------------------------------------------------------------------

const _signTextureCache = new Map<FunctionalSignKind, THREE.CanvasTexture>();

function getSignTexture(kind: FunctionalSignKind): THREE.CanvasTexture {
  let tex = _signTextureCache.get(kind);
  if (!tex) {
    tex = createFunctionalSignTexture(kind);
    _signTextureCache.set(kind, tex);
  }
  return tex;
}

function addFunctionalSign(
  g: THREE.Group,
  lib: BuildingLibrary,
  kind: FunctionalSignKind,
  x: number,
  z: number,
  rotY = 0
): void {
  const sign = new THREE.Group();
  const post = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.075, 1.5, 6),
    lib.materials.wood
  );
  post.position.y = 0.75;
  sign.add(post);
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.9, 0.07),
    lib.materials.darkWood
  );
  board.position.y = 1.66;
  sign.add(board);
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(1.06, 0.78),
    new THREE.MeshStandardMaterial({
      map: getSignTexture(kind),
      roughness: 0.85,
      metalness: 0.0,
    })
  );
  face.position.set(0, 1.66, 0.045);
  face.name = 'functionalSign';
  face.userData.signKind = kind;
  sign.add(face);
  sign.position.set(x, 0, z);
  sign.rotation.y = rotY;
  g.add(sign);
}

// ---------------------------------------------------------------------------
// Chain Step 2 — food-channel shelves (B23, chain plan §0.1 + element 7).
// The shelf UNIT is geometry: three named tiers (shelfTier0..2) of real
// goods. Every tier starts INVISIBLE — there is no shelf-stock system
// until Chain Step 3, so an stocked-looking shelf today would be a lie.
// Chain Step 3 sets the fill from the shop's real shelf stock through
// applyShelfFillVisual; the tiers fill bottom-up like a real shelf.
// ---------------------------------------------------------------------------

function buildShelfUnit(
  lib: BuildingLibrary,
  kind: 'goods' | 'bread',
  mounted: boolean
): THREE.Group {
  const unit = new THREE.Group();
  unit.name = 'shelfUnit';
  const breadMat =
    kind === 'bread'
      ? new THREE.MeshStandardMaterial({ color: 0xc98d4b, roughness: 0.75 })
      : null;

  if (!mounted) {
    const legGeo = new THREE.BoxGeometry(0.09, 1.5, 0.09);
    for (const [lx, lz] of [
      [-0.72, -0.14],
      [0.72, -0.14],
      [-0.72, 0.14],
      [0.72, 0.14],
    ]) {
      const leg = new THREE.Mesh(legGeo, lib.materials.darkWood);
      leg.position.set(lx, 0.75, lz);
      unit.add(leg);
    }
  }

  const baseY = mounted ? 1.12 : 0.38;
  const tierGap = mounted ? 0.42 : 0.4;
  for (let tier = 0; tier < 3; tier++) {
    const tierGroup = new THREE.Group();
    tierGroup.name = `shelfTier${tier}`;
    tierGroup.visible = false;
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(1.56, 0.06, 0.36),
      lib.materials.wood
    );
    tierGroup.add(board);
    if (kind === 'bread' && breadMat) {
      const loafGeo = new THREE.SphereGeometry(0.13, 7, 5);
      for (let i = 0; i < 4; i++) {
        const loaf = new THREE.Mesh(loafGeo, breadMat);
        loaf.scale.set(1.3, 0.75, 0.95);
        loaf.position.set(-0.57 + i * 0.38, 0.1, 0);
        tierGroup.add(loaf);
      }
    } else {
      const jarGeo = new THREE.CylinderGeometry(0.09, 0.11, 0.24, 8);
      const jar = new THREE.Mesh(jarGeo, lib.materials.stone);
      jar.position.set(-0.58, 0.15, 0);
      tierGroup.add(jar);
      const sack = new THREE.Mesh(lib.geometries.sack, lib.materials.thatch);
      sack.scale.setScalar(0.55);
      sack.position.set(-0.2, 0.06, 0);
      tierGroup.add(sack);
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.21, 0.19, 0.21),
        lib.materials.wood
      );
      box.position.set(0.18, 0.13, 0);
      box.rotation.y = 0.3;
      tierGroup.add(box);
      const jar2 = new THREE.Mesh(jarGeo, lib.materials.fruitAccent);
      jar2.position.set(0.58, 0.15, 0);
      tierGroup.add(jar2);
    }
    tierGroup.position.y = baseY + tier * tierGap;
    unit.add(tierGroup);
  }
  return unit;
}

// ---------------------------------------------------------------------------
// Chain Step 2 — the B20+B23 chain buildings (chain plan §0.1 + elements
// 4–6). These themes are NOT registered in THEMES/ThemeId yet — that
// registration (costs, crews, chains) is Chain Step 3 logic. What lands
// here is their complete visual design in this file's builder idiom, so
// Step 3 wiring is: add the ThemeIds + one createBuildingVisual case per
// theme calling createChainBuildingVisual. Every model carries the
// functional sign of its real chain function (element 1أ).
// ---------------------------------------------------------------------------

export type ChainThemeId =
  | 'blacksmith'
  | 'carpenter'
  | 'tannery'
  | 'shoe_workshop'
  | 'flax_farm';

export interface ChainBuildingVisual {
  group: THREE.Group;
  /** Growth-animated crops mesh (flax flowers), mirroring the cotton farm contract. */
  cropsMesh: THREE.InstancedMesh | null;
  cropOffsets: Array<{ x: number; z: number; rot: number; baseScale: number }>;
}

function buildBlacksmith(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x4b4b55,
    roughness: 0.45,
    metalness: 0.8,
  });
  // Banked coals: a forge at rest glows low. Work-state truth is carried
  // by applyUnstaffedVisual greying the whole bodyGroup, coals included.
  const coalMat = new THREE.MeshStandardMaterial({
    color: 0x2a1408,
    emissive: 0xff5a1a,
    emissiveIntensity: 0.5,
    roughness: 1,
  });

  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(6.4, 0.18, 5.6),
    lib.materials.stone
  );
  slab.position.set(0, 0.09, -0.2);
  g.add(slab);

  const backWall = new THREE.Mesh(
    new THREE.BoxGeometry(6.0, 2.6, 0.35),
    lib.materials.stone
  );
  backWall.position.set(0, 1.48, -2.4);
  g.add(backWall);
  const sideGeo = new THREE.BoxGeometry(0.35, 2.6, 4.4);
  for (const sx of [-2.85, 2.85]) {
    const side = new THREE.Mesh(sideGeo, lib.materials.stone);
    side.position.set(sx, 1.48, -0.3);
    g.add(side);
  }
  const roof = new THREE.Mesh(
    createPrismRoofGeometry(6.6, 1.3, 5.6),
    lib.materials.terracotta
  );
  roof.position.set(0, 2.78, -0.3);
  g.add(roof);

  // The forge hearth against the back wall: stone hood, dark firebox,
  // glowing coals, and the chimney rising through the roof.
  const hearth = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 1.7, 1.0),
    lib.materials.stone
  );
  hearth.position.set(0, 1.03, -1.75);
  g.add(hearth);
  const firebox = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.95, 0.2),
    lib.materials.oilDark
  );
  firebox.position.set(0, 0.78, -1.22);
  g.add(firebox);
  const coalGeo = new THREE.DodecahedronGeometry(0.16, 0);
  [
    [-0.3, 0.42, -1.28],
    [0.05, 0.38, -1.2],
    [0.32, 0.44, -1.3],
  ].forEach(([cx, cy, cz]) => {
    const coal = new THREE.Mesh(coalGeo, coalMat);
    coal.position.set(cx, cy, cz);
    g.add(coal);
  });
  const chimney = new THREE.Mesh(
    new THREE.CylinderGeometry(0.3, 0.4, 1.9, 8),
    lib.materials.stone
  );
  chimney.position.set(0, 4.15, -1.9);
  g.add(chimney);

  // The anvil, front and centre: base, waist, face and horn.
  const anvil = new THREE.Group();
  const aBase = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.25, 0.5), ironMat);
  aBase.position.y = 0.125;
  anvil.add(aBase);
  const aWaist = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 0.3), ironMat);
  aWaist.position.y = 0.4;
  anvil.add(aWaist);
  const aTop = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.22, 0.42), ironMat);
  aTop.position.y = 0.66;
  anvil.add(aTop);
  const aHorn = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.15, 0.28), ironMat);
  aHorn.position.set(0.78, 0.64, 0);
  aHorn.rotation.z = -0.14;
  anvil.add(aHorn);
  anvil.position.set(0.4, 0.18, 0.9);
  g.add(anvil);

  // Quench barrel beside the forge.
  const barrel = new THREE.Mesh(lib.geometries.barrel, lib.materials.darkWood);
  barrel.position.set(-1.9, 0.18, -1.2);
  g.add(barrel);
  const quench = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.2, 0.04, 8),
    lib.materials.wellWater
  );
  quench.position.set(-1.9, 0.68, -1.2);
  g.add(quench);

  // Workbench with a hammer resting on it.
  const benchTop = new THREE.Mesh(
    new THREE.BoxGeometry(1.8, 0.12, 0.7),
    lib.materials.wood
  );
  benchTop.position.set(-1.8, 0.95, 0.9);
  g.add(benchTop);
  const legGeo = new THREE.BoxGeometry(0.12, 0.8, 0.12);
  for (const [lx, lz] of [
    [-2.55, 0.65],
    [-1.05, 0.65],
    [-2.55, 1.15],
    [-1.05, 1.15],
  ]) {
    const leg = new THREE.Mesh(legGeo, lib.materials.darkWood);
    leg.position.set(lx, 0.55, lz);
    g.add(leg);
  }
  const hammerHandle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 0.55, 6),
    lib.materials.wood
  );
  hammerHandle.rotation.z = Math.PI / 2.3;
  hammerHandle.position.set(-1.8, 1.06, 0.9);
  g.add(hammerHandle);
  const hammerHead = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.13, 0.13),
    ironMat
  );
  hammerHead.position.set(-1.58, 1.16, 0.9);
  g.add(hammerHead);

  // Bellows leaning by the hearth.
  const bellows = new THREE.Group();
  for (const s of [-1, 1]) {
    const boardB = new THREE.Mesh(
      new THREE.BoxGeometry(0.72, 0.07, 0.46),
      lib.materials.darkWood
    );
    boardB.rotation.z = s * 0.16;
    boardB.position.y = s * 0.09;
    bellows.add(boardB);
  }
  bellows.position.set(1.75, 0.55, -1.45);
  bellows.rotation.y = 0.5;
  g.add(bellows);

  addFunctionalSign(g, lib, 'anvil', 2.75, 2.95);
  enableShadows(g);
  return g;
}

function buildCarpenter(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x5a5a64,
    roughness: 0.4,
    metalness: 0.8,
  });

  // Open workshop: four posts and a sloped plank roof, no walls — the
  // carpenter works in the open where the street can see the benches.
  const postGeo = new THREE.BoxGeometry(0.16, 2.2, 0.16);
  for (const [px, pz] of [
    [-2.2, -1.4],
    [2.2, -1.4],
    [-2.2, 1.4],
    [2.2, 1.4],
  ]) {
    const post = new THREE.Mesh(postGeo, lib.materials.wood);
    post.position.set(px, 1.1, pz);
    g.add(post);
  }
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(5.4, 0.1, 3.8),
    lib.materials.wood
  );
  roof.position.set(0, 2.32, 0);
  roof.rotation.x = 0.06;
  g.add(roof);

  // The bench, with a saw resting on it.
  const benchTop = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.14, 1.0),
    lib.materials.wood
  );
  benchTop.position.set(0, 0.92, 0.3);
  g.add(benchTop);
  const legGeo = new THREE.BoxGeometry(0.13, 0.85, 0.13);
  for (const [lx, lz] of [
    [-1.15, -0.05],
    [1.15, -0.05],
    [-1.15, 0.65],
    [1.15, 0.65],
  ]) {
    const leg = new THREE.Mesh(legGeo, lib.materials.darkWood);
    leg.position.set(lx, 0.45, lz);
    g.add(leg);
  }
  const sawBlade = new THREE.Mesh(
    new THREE.BoxGeometry(0.72, 0.17, 0.03),
    ironMat
  );
  sawBlade.position.set(-0.35, 1.05, 0.3);
  sawBlade.rotation.y = 0.4;
  g.add(sawBlade);
  const sawGrip = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.2, 0.07),
    lib.materials.darkWood
  );
  sawGrip.position.set(-0.72, 1.06, 0.44);
  sawGrip.rotation.y = 0.4;
  g.add(sawGrip);
  // A plank half-sawn on the bench.
  const plankOnBench = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.07, 0.4),
    lib.materials.wood
  );
  plankOnBench.position.set(0.55, 1.03, 0.28);
  g.add(plankOnBench);

  // Plank stacks at the back.
  const plankGeo = new THREE.BoxGeometry(1.9, 0.09, 0.42);
  for (const [sx, sz, ry] of [
    [-1.6, -1.55, 0],
    [0.3, -1.65, 0.08],
  ] as Array<[number, number, number]>) {
    for (let i = 0; i < 4; i++) {
      const plank = new THREE.Mesh(plankGeo, lib.materials.wood);
      plank.position.set(sx, 0.06 + i * 0.1, sz);
      plank.rotation.y = ry;
      g.add(plank);
    }
  }

  // Log pile: two below, one above.
  const logGeo = new THREE.CylinderGeometry(0.22, 0.22, 2.2, 8);
  logGeo.rotateZ(Math.PI / 2);
  for (const [lx, ly, lz] of [
    [2.35, 0.22, -0.95],
    [2.35, 0.22, -0.5],
    [2.35, 0.6, -0.72],
  ] as Array<[number, number, number]>) {
    const log = new THREE.Mesh(logGeo, lib.materials.darkWood);
    log.position.set(lx, ly, lz);
    g.add(log);
  }

  // Shavings pile and a half-built wheel leaning on a post.
  const shavings = new THREE.Mesh(
    new THREE.ConeGeometry(0.55, 0.42, 9),
    lib.materials.thatch
  );
  shavings.position.set(1.25, 0.21, 1.25);
  g.add(shavings);
  const wheel = new THREE.Mesh(
    new THREE.TorusGeometry(0.45, 0.055, 7, 16),
    lib.materials.darkWood
  );
  wheel.position.set(2.28, 0.52, 1.3);
  wheel.rotation.x = 0.28;
  g.add(wheel);

  addFunctionalSign(g, lib, 'saw', 2.8, 2.6);
  enableShadows(g);
  return g;
}

function buildTannery(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();
  const hideMat = new THREE.MeshStandardMaterial({
    color: 0xc8a165,
    roughness: 0.95,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  const liquorMat = new THREE.MeshStandardMaterial({
    color: 0x7a5230,
    roughness: 0.3,
    metalness: 0,
  });
  const liquorDarkMat = new THREE.MeshStandardMaterial({
    color: 0x54381e,
    roughness: 0.3,
    metalness: 0,
  });

  const shed = new THREE.Mesh(
    new THREE.BoxGeometry(4.6, 1.9, 1.6),
    lib.materials.plaster
  );
  shed.position.set(0, 0.95, -2.2);
  g.add(shed);
  const shedRoof = new THREE.Mesh(
    createPrismRoofGeometry(5.0, 0.8, 2.0),
    lib.materials.thatch
  );
  shedRoof.position.set(0, 1.9, -2.2);
  g.add(shedRoof);

  // Three tanning pits in the yard, their liquor at two depths of work.
  const pitGeo = new THREE.CylinderGeometry(0.78, 0.7, 0.5, 12);
  const liquorGeo = new THREE.CylinderGeometry(0.64, 0.64, 0.05, 12);
  const pits: Array<[number, number, THREE.Material]> = [
    [-1.8, 0.2, liquorMat],
    [0, 0.95, liquorDarkMat],
    [1.8, 0.2, liquorMat],
  ];
  for (const [px, pz, mat] of pits) {
    const pit = new THREE.Mesh(pitGeo, lib.materials.stone);
    pit.position.set(px, 0.25, pz);
    g.add(pit);
    const liquor = new THREE.Mesh(liquorGeo, mat);
    liquor.position.set(px, 0.48, pz);
    g.add(liquor);
  }

  // Drying frames at the street edge: hides stretched where passers-by
  // read the trade before they read the sign (chain plan §0.1).
  for (const fx of [-1.55, 1.55]) {
    const frame = new THREE.Group();
    const legGeoF = new THREE.BoxGeometry(0.09, 1.8, 0.09);
    for (const s of [-1, 1]) {
      const legF = new THREE.Mesh(legGeoF, lib.materials.wood);
      legF.position.set(s * 0.62, 0.85, 0);
      legF.rotation.z = s * 0.18;
      frame.add(legF);
    }
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.09, 0.09),
      lib.materials.wood
    );
    bar.position.y = 1.62;
    frame.add(bar);
    const hide = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 1.3), hideMat);
    hide.position.set(0, 0.92, 0.03);
    frame.add(hide);
    frame.position.set(fx, 0, 2.35);
    frame.rotation.y = fx < 0 ? 0.14 : -0.14;
    g.add(frame);
  }

  // A hide stretched flat on a ground frame by the shed.
  const groundHide = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.05), hideMat);
  groundHide.rotation.x = -Math.PI / 2;
  groundHide.position.set(-2.5, 0.07, -0.95);
  g.add(groundHide);

  const b1 = new THREE.Mesh(lib.geometries.barrel, lib.materials.darkWood);
  b1.position.set(2.65, 0, -0.95);
  g.add(b1);
  const b2 = new THREE.Mesh(lib.geometries.barrel, lib.materials.darkWood);
  b2.position.set(2.95, 0, -0.3);
  g.add(b2);

  addFunctionalSign(g, lib, 'hide', 2.85, 2.95);
  enableShadows(g);
  return g;
}

function buildShoeWorkshop(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();
  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x7a4a22,
    roughness: 0.8,
    metalness: 0,
  });

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(3.0, 2.0, 2.0),
    lib.materials.plaster
  );
  body.position.set(0, 1.0, -0.5);
  g.add(body);
  const roof = new THREE.Mesh(
    createPrismRoofGeometry(3.3, 0.8, 2.3),
    lib.materials.terracotta
  );
  roof.position.set(0, 2.0, -0.5);
  g.add(roof);
  const awning = new THREE.Mesh(
    new THREE.PlaneGeometry(3.0, 1.3),
    lib.materials.awning
  );
  awning.position.set(0, 1.88, 0.92);
  awning.rotation.x = -Math.PI / 2 + 0.32;
  g.add(awning);

  // A single display shoe, built once and cloned along the shelf.
  const makeShoe = (): THREE.Group => {
    const shoe = new THREE.Group();
    const sole = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.06, 0.15),
      leatherMat
    );
    sole.position.y = 0.03;
    shoe.add(sole);
    const upper = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.11, 0.13),
      leatherMat
    );
    upper.position.set(-0.07, 0.11, 0);
    shoe.add(upper);
    const toe = new THREE.Mesh(
      new THREE.BoxGeometry(0.13, 0.05, 0.12),
      leatherMat
    );
    toe.position.set(0.13, 0.08, 0);
    shoe.add(toe);
    return shoe;
  };

  // Display shelf under the awning: two boards of finished shoes.
  const shelfSideGeo = new THREE.BoxGeometry(0.08, 1.05, 0.5);
  for (const sx of [-0.95, 0.95]) {
    const side = new THREE.Mesh(shelfSideGeo, lib.materials.darkWood);
    side.position.set(sx, 0.53, 1.3);
    g.add(side);
  }
  const shelfBoardGeo = new THREE.BoxGeometry(2.0, 0.07, 0.5);
  [0.32, 0.82].forEach((sy, tier) => {
    const boardS = new THREE.Mesh(shelfBoardGeo, lib.materials.wood);
    boardS.position.set(0, sy, 1.3);
    g.add(boardS);
    const count = tier === 0 ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const shoe = makeShoe();
      shoe.position.set(-0.62 + i * 0.62, sy + 0.04, 1.3);
      shoe.rotation.y = (i % 2 === 0 ? 1 : -1) * 0.22;
      g.add(shoe);
    }
  });

  // The cobbler's low bench at the side, one shoe on the last.
  const bench = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.4, 0.45),
    lib.materials.darkWood
  );
  bench.position.set(-1.85, 0.2, 0.75);
  g.add(bench);
  const lastShoe = makeShoe();
  lastShoe.position.set(-1.85, 0.44, 0.75);
  lastShoe.rotation.y = 0.9;
  g.add(lastShoe);

  addFunctionalSign(g, lib, 'shoe', 1.6, 1.95);
  enableShadows(g);
  return g;
}

// Flax: a field of thin green stalks crowned with blue flowers — read from
// the camera at once against cotton's white bolls and wheat's gold. The
// flowers are the growth-animated mesh, exactly the cotton farm contract.
function buildFlaxFarm(
  lib: BuildingLibrary
): {
  group: THREE.Group;
  cropsMesh: THREE.InstancedMesh;
  offsets: Array<{ x: number; z: number; rot: number; baseScale: number }>;
} {
  const g = new THREE.Group();
  const flaxBlueMat = new THREE.MeshStandardMaterial({
    color: 0x6a86dc,
    roughness: 0.8,
    metalness: 0,
  });

  const soilMesh = new THREE.Mesh(lib.geometries.roundedFullPlot, lib.materials.soil);
  soilMesh.receiveShadow = true;
  soilMesh.castShadow = true;
  g.add(soilMesh);

  const shedWalls = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, 1.2, 1.55),
    lib.materials.wood
  );
  shedWalls.position.set(-2.65, 0.82, -2.65);
  g.add(shedWalls);
  const shedRoof = new THREE.Mesh(
    createPrismRoofGeometry(2.05, 0.85, 1.85),
    lib.materials.thatch
  );
  shedRoof.position.set(-2.65, 1.4, -2.65);
  g.add(shedRoof);

  const ridgeGeo = new THREE.BoxGeometry(6.6, 0.14, 0.52);
  for (let row = 0; row < 4; row++) {
    const z = -2.4 + row * 1.65;
    const ridge = new THREE.Mesh(ridgeGeo, lib.materials.forestSoil);
    ridge.position.set(0.35, 0.32, z);
    ridge.receiveShadow = true;
    g.add(ridge);
  }

  const positions: Array<{ x: number; z: number; rot: number; baseScale: number }> = [];
  for (let row = 0; row < 4; row++) {
    const z = -2.4 + row * 1.65;
    for (let col = 0; col < 6; col++) {
      const x = -2.4 + col * 1.12;
      const adjustedX = row === 0 && col < 2 ? x + 2.6 : x;
      const adjustedZ = row === 0 && col < 2 ? z + 0.5 : z;
      positions.push({
        x: adjustedX,
        z: adjustedZ,
        rot: hash2D(col * 3, row * 9) * Math.PI * 2,
        baseScale: 0.86 + hash2D(row + 19, col + 29) * 0.28,
      });
    }
  }

  const stalkMesh = new THREE.InstancedMesh(
    lib.geometries.cropStalk,
    lib.materials.cropGreen,
    positions.length
  );
  stalkMesh.castShadow = true;
  stalkMesh.receiveShadow = true;
  const flowerGeo = new THREE.SphereGeometry(0.14, 6, 5);
  const flowersMesh = new THREE.InstancedMesh(
    flowerGeo,
    flaxBlueMat,
    positions.length
  );
  flowersMesh.castShadow = true;
  flowersMesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  positions.forEach((p, i) => {
    dummy.position.set(p.x, 0.55, p.z);
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.setScalar(p.baseScale);
    dummy.updateMatrix();
    stalkMesh.setMatrixAt(i, dummy.matrix);
    dummy.position.set(p.x, 0.66, p.z);
    dummy.updateMatrix();
    flowersMesh.setMatrixAt(i, dummy.matrix);
  });
  stalkMesh.frustumCulled = false;
  flowersMesh.frustumCulled = false;
  g.add(stalkMesh);
  g.add(flowersMesh);

  addSmallProps(g, lib, 'sacks');
  addFunctionalSign(g, lib, 'flax_flower', 3.0, 2.9);
  enableShadows(g);
  return { group: g, cropsMesh: flowersMesh, offsets: positions };
}

export function createChainBuildingVisual(
  lib: BuildingLibrary,
  themeId: ChainThemeId,
  seed = 1
): ChainBuildingVisual {
  void seed;
  switch (themeId) {
    case 'blacksmith':
      return { group: buildBlacksmith(lib), cropsMesh: null, cropOffsets: [] };
    case 'carpenter':
      return { group: buildCarpenter(lib), cropsMesh: null, cropOffsets: [] };
    case 'tannery':
      return { group: buildTannery(lib), cropsMesh: null, cropOffsets: [] };
    case 'shoe_workshop':
      return { group: buildShoeWorkshop(lib), cropsMesh: null, cropOffsets: [] };
    case 'flax_farm': {
      const built = buildFlaxFarm(lib);
      return {
        group: built.group,
        cropsMesh: built.cropsMesh,
        cropOffsets: built.offsets,
      };
    }
  }
}

// ---- Round-1 LEGENDARY Palace: arched-opening helpers -------------------
// True arch profile (straight jambs + semicircular head) traced into a Shape
// or Path. Used for the portal frame and every palace window so openings read
// as architecture, not rectangles.
function traceArchPath(
  path: THREE.Path | THREE.Shape,
  width: number,
  height: number,
  baseY = 0
): void {
  const r = width / 2;
  const shoulder = Math.max(0.02, height - r);
  path.moveTo(-r, baseY);
  path.lineTo(-r, baseY + shoulder);
  path.absarc(0, baseY + shoulder, r, Math.PI, 0, true);
  path.lineTo(r, baseY);
  path.closePath();
}

function createArchFrameGeometry(
  width: number,
  height: number,
  depth: number,
  holeWidth: number,
  holeHeight: number,
  holeBaseY: number
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  traceArchPath(shape, width, height);
  const hole = new THREE.Path();
  traceArchPath(hole, holeWidth, holeHeight, holeBaseY);
  shape.holes.push(hole);
  return new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 12,
  });
}

interface ArchWindowGeos {
  frame: THREE.ExtrudeGeometry;
  pane: THREE.ShapeGeometry;
  depth: number;
}

function createArchWindowGeos(
  width: number,
  height: number,
  depth: number
): ArchWindowGeos {
  const frameShape = new THREE.Shape();
  traceArchPath(frameShape, width, height);
  const hole = new THREE.Path();
  traceArchPath(hole, width - 0.17, height - 0.17, 0.085);
  frameShape.holes.push(hole);
  const frame = new THREE.ExtrudeGeometry(frameShape, {
    depth,
    bevelEnabled: false,
    curveSegments: 10,
  });
  const paneShape = new THREE.Shape();
  traceArchPath(paneShape, width - 0.15, height - 0.15, 0.075);
  const pane = new THREE.ShapeGeometry(paneShape, 10);
  return { frame, pane, depth };
}

function addArchedWindow(
  parent: THREE.Group,
  lib: BuildingLibrary,
  geos: ArchWindowGeos,
  windowMaterial: THREE.Material,
  x: number,
  y: number,
  z: number,
  rotY: number,
  frameMaterial?: THREE.Material
): void {
  const unit = new THREE.Group();
  const frame = new THREE.Mesh(geos.frame, frameMaterial ?? lib.materials.polishedMarble);
  unit.add(frame);
  const pane = new THREE.Mesh(geos.pane, windowMaterial);
  pane.position.z = geos.depth * 0.45;
  unit.add(pane);
  unit.position.set(x, y, z);
  unit.rotation.y = rotY;
  parent.add(unit);
}

export interface PalaceBuildResult {
  group: THREE.Group;
  clothWaves: ClothWave[];
  nightGlowMaterials: THREE.MeshStandardMaterial[];
  lightRayFx: LightRayFx;
}

// Round-1 LEGENDARY Palace (design competition entry vs the old stacked-box
// palace): tiered marble masses with real wall thickness, a six-column
// portico with pediment, true arched openings, corner turrets, a ribbed gold
// dome, waving royal gonfalons, twin fountains, a plaza medallion ground
// treatment, night-glowing windows and an animated god-ray crown at golden
// hour. Footprint/anchor contract is unchanged: solid masses stay inside
// halfW 3.7 / halfD 3.6 and the forecourt keeps the old terrace extent, so
// doorstep (z = +4.5) and courtyard work spots are untouched.
function buildPalace(lib: BuildingLibrary): PalaceBuildResult {
  const g = new THREE.Group();
  const clothWaves: ClothWave[] = [];
  const T = 0.46; // terrace top height

  // Palace windows use a private warm-window clone so WorldEngine can drive
  // their emissive from the night lamp-glow curve (distinctive lighting).
  const palaceWindowMat = lib.materials.warmWindow.clone();
  palaceWindowMat.emissiveIntensity = 0.3;
  const nightGlowMaterials: THREE.MeshStandardMaterial[] = [palaceWindowMat];

  // -- Terrace: two stone slabs + gold edge strips + front steps ----------
  const lowerSlab = new THREE.Mesh(
    new THREE.BoxGeometry(8.3, 0.24, 8.3),
    lib.materials.stone
  );
  lowerSlab.position.y = 0.12;
  g.add(lowerSlab);

  const upperSlab = new THREE.Mesh(
    new THREE.BoxGeometry(7.7, 0.22, 7.7),
    lib.materials.stone
  );
  upperSlab.position.y = 0.35;
  g.add(upperSlab);

  const stripFB = new THREE.BoxGeometry(7.7, 0.05, 0.14);
  const stripLR = new THREE.BoxGeometry(0.14, 0.05, 7.7);
  for (const sz of [-3.78, 3.78]) {
    const s = new THREE.Mesh(stripFB, lib.materials.goldAccent);
    s.position.set(0, 0.435, sz);
    g.add(s);
    const s2 = new THREE.Mesh(stripLR, lib.materials.goldAccent);
    s2.position.set(sz, 0.435, 0);
    g.add(s2);
  }

  const step = new THREE.Mesh(
    new THREE.BoxGeometry(3.0, 0.13, 0.34),
    lib.materials.stone
  );
  step.position.set(0, 0.3, 3.92);
  g.add(step);
  const stepNosing = new THREE.Mesh(
    new THREE.BoxGeometry(3.0, 0.04, 0.07),
    lib.materials.goldAccent
  );
  stepNosing.position.set(0, 0.355, 4.08);
  g.add(stepNosing);

  // -- Royal plaza medallion: the theme's ground identity -----------------
  const plaza = new THREE.Mesh(
    new THREE.CircleGeometry(1.12, 36),
    lib.materials.royalPlaza
  );
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.set(0, T + 0.012, 2.78);
  g.add(plaza);

  // -- Main hall: two set-back tiers with a gold string course -------------
  const lowerHall = new THREE.Mesh(
    new THREE.BoxGeometry(5.8, 2.3, 4.6),
    lib.materials.marble
  );
  lowerHall.position.set(0, T + 1.15, -0.9);
  g.add(lowerHall);

  const stringCourse = new THREE.Mesh(
    new THREE.BoxGeometry(5.95, 0.15, 4.75),
    lib.materials.goldAccent
  );
  stringCourse.position.set(0, T + 2.37, -0.9);
  g.add(stringCourse);

  const upperHall = new THREE.Mesh(
    new THREE.BoxGeometry(4.7, 1.5, 3.7),
    lib.materials.marble
  );
  upperHall.position.set(0, T + 3.2, -1.05);
  g.add(upperHall);

  const cornice = new THREE.Mesh(
    new THREE.BoxGeometry(5.0, 0.22, 4.0),
    lib.materials.polishedMarble
  );
  cornice.position.set(0, T + 4.06, -1.05);
  g.add(cornice);

  // -- Corner turrets with gold caps ---------------------------------------
  const turretBodyGeo = new THREE.CylinderGeometry(0.52, 0.62, 3.6, 10);
  const turretCapGeo = new THREE.ConeGeometry(0.7, 0.85, 10);
  const turretBallGeo = new THREE.SphereGeometry(0.1, 8, 6);
  for (const tx of [-2.9, 2.9]) {
    for (const tz of [-2.95, 1.25]) {
      const turret = new THREE.Mesh(turretBodyGeo, lib.materials.polishedMarble);
      turret.position.set(tx, T + 1.8, tz);
      g.add(turret);
      const cap = new THREE.Mesh(turretCapGeo, lib.materials.goldAccent);
      cap.position.set(tx, T + 4.02, tz);
      g.add(cap);
      const ball = new THREE.Mesh(turretBallGeo, lib.materials.goldAccent);
      ball.position.set(tx, T + 4.52, tz);
      g.add(ball);
    }
  }

  // -- Portico: six polished columns + entablature + pediment --------------
  const colBaseGeo = new THREE.CylinderGeometry(0.22, 0.25, 0.18, 10);
  const colShaftGeo = new THREE.CylinderGeometry(0.15, 0.175, 2.2, 10);
  const colCapGeo = new THREE.BoxGeometry(0.44, 0.16, 0.44);
  for (const cx of [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5]) {
    const base = new THREE.Mesh(colBaseGeo, lib.materials.polishedMarble);
    base.position.set(cx, T + 0.09, 1.78);
    g.add(base);
    const shaft = new THREE.Mesh(colShaftGeo, lib.materials.polishedMarble);
    shaft.position.set(cx, T + 1.28, 1.78);
    g.add(shaft);
    const cap = new THREE.Mesh(colCapGeo, lib.materials.polishedMarble);
    cap.position.set(cx, T + 2.46, 1.78);
    g.add(cap);
  }

  const entablature = new THREE.Mesh(
    new THREE.BoxGeometry(5.9, 0.34, 0.72),
    lib.materials.marble
  );
  entablature.position.set(0, T + 2.71, 1.78);
  g.add(entablature);

  const pediment = new THREE.Mesh(
    createPrismRoofGeometry(5.9, 0.85, 0.66),
    lib.materials.polishedMarble
  );
  pediment.position.set(0, T + 2.88, 1.78);
  g.add(pediment);

  const pedimentDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.3, 0.3, 0.07, 16),
    lib.materials.goldAccent
  );
  pedimentDisc.rotation.x = Math.PI / 2;
  pedimentDisc.position.set(0, T + 3.12, 2.13);
  g.add(pedimentDisc);

  // -- Grand arched portal with a real opening and studded royal door ------
  const portalFrame = new THREE.Mesh(
    createArchFrameGeometry(1.9, 2.5, 0.3, 1.3, 2.06, 0.1),
    lib.materials.polishedMarble
  );
  portalFrame.position.set(0, T, 1.26);
  g.add(portalFrame);

  const door = new THREE.Mesh(
    new THREE.BoxGeometry(1.26, 2.0, 0.1),
    lib.materials.darkWood
  );
  door.position.set(0, T + 1.06, 1.4);
  g.add(door);

  const knobGeo = new THREE.SphereGeometry(0.055, 8, 6);
  for (const kx of [-0.16, 0.16]) {
    const knob = new THREE.Mesh(knobGeo, lib.materials.goldAccent);
    knob.position.set(kx, T + 1.05, 1.47);
    g.add(knob);
  }

  // -- Arched windows (frames shared per size; panes glow at night) --------
  const hallWinGeos = createArchWindowGeos(0.66, 1.05, 0.1);
  const upperWinGeos = createArchWindowGeos(0.6, 0.95, 0.1);
  // Lower hall front, flanking the portal
  for (const wx of [-1.95, 1.95]) {
    addArchedWindow(g, lib, hallWinGeos, palaceWindowMat, wx, T + 0.72, 1.41, 0);
  }
  // Lower hall sides
  for (const side of [-1, 1]) {
    for (const wz of [-1.9, 0.05]) {
      addArchedWindow(
        g, lib, hallWinGeos, palaceWindowMat,
        side * 2.91, T + 0.72, wz, (side * Math.PI) / 2
      );
    }
  }
  // Upper hall front
  for (const wx of [-1.4, 0, 1.4]) {
    addArchedWindow(g, lib, upperWinGeos, palaceWindowMat, wx, T + 2.62, 0.81, 0);
  }

  // -- Side wings with terracotta prism roofs -------------------------------
  const wingGeo = new THREE.BoxGeometry(1.5, 2.0, 3.9);
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(wingGeo, lib.materials.plaster);
    wing.position.set(side * 3.0, T + 1.0, -0.55);
    g.add(wing);
    const wingRoof = new THREE.Mesh(
      createPrismRoofGeometry(1.9, 0.8, 4.2),
      lib.materials.terracotta
    );
    wingRoof.position.set(side * 3.0, T + 2.0, -0.55);
    g.add(wingRoof);
    addArchedWindow(
      g, lib, hallWinGeos, palaceWindowMat,
      side * 3.0, T + 0.68, 1.41, 0
    );
  }

  // -- Dome: drum with glowing slit windows, gold shell, ring, finial -------
  const drum = new THREE.Mesh(
    new THREE.CylinderGeometry(1.55, 1.72, 0.78, 14),
    lib.materials.polishedMarble
  );
  drum.position.set(0, T + 4.56, -1.05);
  g.add(drum);

  const drumPaneGeo = new THREE.BoxGeometry(0.3, 0.46, 0.06);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const pane = new THREE.Mesh(drumPaneGeo, palaceWindowMat);
    pane.position.set(Math.sin(a) * 1.64, T + 4.56, -1.05 + Math.cos(a) * 1.64);
    pane.rotation.y = a;
    g.add(pane);
  }

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1.62, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
    lib.materials.goldAccent
  );
  dome.scale.y = 1.06;
  dome.position.set(0, T + 4.92, -1.05);
  g.add(dome);

  const domeRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.6, 0.07, 8, 24),
    lib.materials.goldAccent
  );
  domeRing.rotation.x = Math.PI / 2;
  domeRing.position.set(0, T + 4.94, -1.05);
  g.add(domeRing);

  const finialStem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.075, 0.52, 8),
    lib.materials.goldAccent
  );
  finialStem.position.set(0, T + 6.68, -1.05);
  g.add(finialStem);
  const finialOrb = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 10, 8),
    lib.materials.goldAccent
  );
  finialOrb.position.set(0, T + 7.06, -1.05);
  g.add(finialOrb);
  const finialSpike = new THREE.Mesh(
    new THREE.ConeGeometry(0.09, 0.52, 8),
    lib.materials.goldAccent
  );
  finialSpike.position.set(0, T + 7.38, -1.05);
  g.add(finialSpike);

  // -- Animated god-ray crown (LEGENDARY light-ray effect) ------------------
  // Six crossed additive beam pairs hang from the finial like a radiant
  // crown. WorldEngine rotates the rig slowly and drives opacity from the
  // sky cycle's golden-hour factor; a crossed-plane glow halo sits at the
  // orb. All materials start at opacity 0 (invisible until the engine runs).
  const beamsGroup = new THREE.Group();
  beamsGroup.position.set(0, T + 7.0, -1.05);
  const beamMat = new THREE.MeshBasicMaterial({
    map: lib.fxTextures.beamGlow,
    color: 0xffd9a0,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  const beamGeo = new THREE.PlaneGeometry(0.62, 3.6);
  beamGeo.translate(0, -1.8, 0);
  for (let i = 0; i < 6; i++) {
    const holder = new THREE.Group();
    holder.rotation.y = (i / 6) * Math.PI * 2;
    for (const cross of [0, Math.PI / 2]) {
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.rotation.x = 0.46;
      const crossHolder = new THREE.Group();
      crossHolder.rotation.y = cross;
      crossHolder.add(beam);
      holder.add(crossHolder);
    }
    beamsGroup.add(holder);
  }
  g.add(beamsGroup);

  const glowMat = new THREE.MeshBasicMaterial({
    map: lib.fxTextures.softGlow,
    color: 0xffca66,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  const glowGeo = new THREE.PlaneGeometry(2.6, 2.6);
  const glowGroup = new THREE.Group();
  glowGroup.position.set(0, T + 7.05, -1.05);
  for (const ry of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
    const plane = new THREE.Mesh(glowGeo, glowMat);
    plane.rotation.y = ry;
    glowGroup.add(plane);
  }
  g.add(glowGroup);

  const lightRayFx: LightRayFx = {
    beamsGroup,
    beamMaterials: [beamMat],
    glowMaterial: glowMat,
  };

  // -- Waving royal gonfalon banners (cloth-wave registered) ----------------
  const poleGeo = new THREE.CylinderGeometry(0.055, 0.075, 3.4, 8);
  const crossbarGeo = new THREE.CylinderGeometry(0.045, 0.045, 1.15, 6);
  const poleBallGeo = new THREE.SphereGeometry(0.09, 8, 6);
  const makeBanner = (
    bx: number,
    bz: number,
    topY: number,
    w: number,
    h: number,
    phase: number
  ) => {
    const bannerGeo = new THREE.PlaneGeometry(w, h, 2, 6);
    bannerGeo.translate(0, -h / 2, 0);
    const banner = new THREE.Mesh(bannerGeo, lib.materials.royalBanner);
    banner.position.set(bx, topY, bz);
    g.add(banner);
    clothWaves.push({
      mesh: banner,
      basePositions: new Float32Array(
        bannerGeo.attributes.position.array as Float32Array
      ),
      phase,
    });
  };

  for (const side of [-1, 1]) {
    const pole = new THREE.Mesh(poleGeo, lib.materials.goldAccent);
    pole.position.set(side * 3.1, T + 1.7, 2.6);
    g.add(pole);
    const crossbar = new THREE.Mesh(crossbarGeo, lib.materials.goldAccent);
    crossbar.rotation.z = Math.PI / 2;
    crossbar.position.set(side * 3.1, T + 3.32, 2.6);
    g.add(crossbar);
    const ball = new THREE.Mesh(poleBallGeo, lib.materials.goldAccent);
    ball.position.set(side * 3.1, T + 3.5, 2.6);
    g.add(ball);
    makeBanner(side * 3.1, 2.6, T + 3.3, 0.95, 1.85, side > 0 ? 0 : 2.1);
    // Smaller banner hanging from the entablature ends
    makeBanner(side * 2.62, 2.18, T + 2.52, 0.68, 1.25, side > 0 ? 1.2 : 3.4);
  }

  // -- Twin forecourt fountains + planters ----------------------------------
  const fountainBaseGeo = new THREE.CylinderGeometry(0.62, 0.74, 0.3, 10);
  const fountainWaterGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.07, 10);
  const fountainColGeo = new THREE.CylinderGeometry(0.09, 0.13, 0.42, 8);
  const fountainOrbGeo = new THREE.SphereGeometry(0.11, 8, 6);
  for (const side of [-1, 1]) {
    const fb = new THREE.Mesh(fountainBaseGeo, lib.materials.polishedMarble);
    fb.position.set(side * 2.6, T + 0.15, 3.05);
    g.add(fb);
    const fw = new THREE.Mesh(fountainWaterGeo, lib.materials.wellWater);
    fw.position.set(side * 2.6, T + 0.31, 3.05);
    g.add(fw);
    const fc = new THREE.Mesh(fountainColGeo, lib.materials.polishedMarble);
    fc.position.set(side * 2.6, T + 0.48, 3.05);
    g.add(fc);
    const fo = new THREE.Mesh(fountainOrbGeo, lib.materials.wellWater);
    fo.position.set(side * 2.6, T + 0.74, 3.05);
    g.add(fo);

    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.22, 0.45, 8),
      lib.materials.terracotta
    );
    pot.position.set(side * 3.35, T + 0.22, 3.35);
    g.add(pot);
    const bush = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.4, 0),
      lib.materials.foliageMain
    );
    bush.position.set(side * 3.35, T + 0.66, 3.35);
    g.add(bush);
  }

  enableShadows(g);
  // Additive FX must never cast or receive shadows
  beamsGroup.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = false;
      child.receiveShadow = false;
    }
  });
  glowGroup.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = false;
      child.receiveShadow = false;
    }
  });
  plaza.castShadow = false;

  return { group: g, clothWaves, nightGlowMaterials, lightRayFx };
}


// ---- Graphics Round 2: حزمة الفراعنة (Pharaonic package) variants ---------
// Presentation-only remodels of house / mosque / shop / grand market /
// palace in warm sandstone + lapis + turquoise + gold. Every variant keeps
// the base building's footprint, door face and anchor contract exactly —
// only the visible model changes (same rule as Round 1).

/** Battered (sloped-wall) tower: wider at the base, narrower at the top. */
function createBatteredTowerGeometry(
  wBottom: number,
  wTop: number,
  height: number,
  depth: number
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-wBottom / 2, 0);
  shape.lineTo(wBottom / 2, 0);
  shape.lineTo(wTop / 2, height);
  shape.lineTo(-wTop / 2, height);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

function addObelisk(
  parent: THREE.Group,
  lib: BuildingLibrary,
  x: number,
  z: number,
  height: number
): void {
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.25, height, 4),
    lib.materials.sandstone
  );
  shaft.rotation.y = Math.PI / 4;
  shaft.position.set(x, height / 2, z);
  parent.add(shaft);
  const pyramidion = new THREE.Mesh(
    new THREE.ConeGeometry(0.2, 0.3, 4),
    lib.materials.goldAccent
  );
  pyramidion.rotation.y = Math.PI / 4;
  pyramidion.position.set(x, height + 0.15, z);
  parent.add(pyramidion);
}

/** Gold sun disc in a lapis ring — the Pharaonic package's signature mark. */
function addSunDisk(
  parent: THREE.Group,
  lib: BuildingLibrary,
  x: number,
  y: number,
  z: number,
  r: number
): void {
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(r, r, 0.09, 20),
    lib.materials.goldAccent
  );
  disc.rotation.x = Math.PI / 2;
  disc.position.set(x, y, z);
  parent.add(disc);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(r + 0.05, 0.045, 8, 24),
    lib.materials.lapis
  );
  ring.position.set(x, y, z);
  parent.add(ring);
}

function buildHousePharaonic(lib: BuildingLibrary, seed: number): THREE.Group {
  const g = new THREE.Group();
  const rotY = ((Math.floor(seed * 4) % 4) * Math.PI) / 2;

  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(3.45, 0.28, 3.15),
    lib.materials.sandstoneDark
  );
  plinth.position.y = 0.14;
  g.add(plinth);

  // Mega-audit Tier 1 (V8): the Pharaonic house was the worst
  // silhouette in the game (total 2.71 vs an adult's 2.13 = 1:1.27,
  // same 1.12 door). Walls now rise to 3.43, total height ~3.91
  // (ratio ~1:1.84), and the door matches the base house: top 2.00.
  const walls = new THREE.Mesh(
    new THREE.BoxGeometry(3.12, 3.15, 2.82),
    lib.materials.sandstone
  );
  walls.position.y = 1.855;
  g.add(walls);

  // Lapis trim band + flat roof slab (Pharaonic houses are flat-roofed)
  const trim = new THREE.Mesh(
    new THREE.BoxGeometry(3.22, 0.13, 2.92),
    lib.materials.lapis
  );
  trim.position.y = 3.48;
  g.add(trim);

  const roofSlab = new THREE.Mesh(
    new THREE.BoxGeometry(3.42, 0.15, 3.12),
    lib.materials.sandstoneDark
  );
  roofSlab.position.y = 3.62;
  g.add(roofSlab);

  // Reed shade pergola over the front of the roof
  const shade = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.06, 1.15),
    lib.materials.thatch
  );
  shade.position.set(0, 3.88, 0.92);
  g.add(shade);
  const postGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.24, 6);
  for (const px of [-1.45, 1.45]) {
    const post = new THREE.Mesh(postGeo, lib.materials.darkWood);
    post.position.set(px, 3.74, 1.42);
    g.add(post);
  }

  // Door on the same +z face as the base house, with stone jambs + gold lintel
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.78, 1.72, 0.12),
    lib.materials.darkWood
  );
  door.position.set(0, 1.14, 1.42);
  g.add(door);
  const jambGeo = new THREE.BoxGeometry(0.13, 1.84, 0.15);
  for (const jx of [-0.43, 0.43]) {
    const jamb = new THREE.Mesh(jambGeo, lib.materials.sandstoneDark);
    jamb.position.set(jx, 1.2, 1.42);
    g.add(jamb);
  }
  const lintel = new THREE.Mesh(
    new THREE.BoxGeometry(1.0, 0.1, 0.16),
    lib.materials.goldAccent
  );
  lintel.position.set(0, 2.1, 1.42);
  g.add(lintel);

  // Two lit windows with lapis frames flanking the door
  const frameGeo = new THREE.BoxGeometry(0.54, 0.64, 0.07);
  const paneGeo = new THREE.BoxGeometry(0.42, 0.52, 0.09);
  for (const wx of [-1.02, 1.02]) {
    const f = new THREE.Mesh(frameGeo, lib.materials.lapis);
    f.position.set(wx, 1.85, 1.41);
    g.add(f);
    const p = new THREE.Mesh(paneGeo, lib.materials.warmWindow);
    p.position.set(wx, 1.85, 1.42);
    g.add(p);
  }

  // Small obelisk pair guarding the door
  addObelisk(g, lib, -1.35, 2.0, 1.05);
  addObelisk(g, lib, 1.35, 2.0, 1.05);

  addSmallProps(g, lib, 'sacks');
  g.rotation.y = rotY;
  enableShadows(g);
  return g;
}

function buildMosquePharaonic(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();

  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(8.0, 0.42, 8.0),
    lib.materials.sandstoneDark
  );
  plinth.position.y = 0.21;
  g.add(plinth);

  const hall = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 3.1, 5.4),
    lib.materials.sandstone
  );
  hall.position.set(-0.4, 1.95, 0.2);
  g.add(hall);

  // Pylon facade: two battered towers flanking the portal, gold-capped
  // cornice across the top, sun disk above the door. The crescent finial on
  // the dome below is IDENTICAL to the base mosque — no religious symbol
  // is altered by this package.
  const pylonGeo = createBatteredTowerGeometry(1.5, 1.08, 4.6, 0.9);
  for (const tx of [-2.45, 1.65]) {
    const tower = new THREE.Mesh(pylonGeo, lib.materials.sandstone);
    tower.position.set(tx, 0.42, 3.15);
    g.add(tower);
  }
  const cornice = new THREE.Mesh(
    new THREE.BoxGeometry(5.9, 0.26, 1.05),
    lib.materials.sandstoneDark
  );
  cornice.position.set(-0.4, 5.12, 3.15);
  g.add(cornice);
  const corniceTrim = new THREE.Mesh(
    new THREE.BoxGeometry(5.9, 0.09, 1.08),
    lib.materials.goldAccent
  );
  corniceTrim.position.set(-0.4, 4.95, 3.15);
  g.add(corniceTrim);
  addSunDisk(g, lib, -0.4, 4.72, 3.64, 0.34);

  const door = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 2.3, 0.12),
    lib.materials.darkWood
  );
  door.position.set(-0.4, 1.57, 2.92);
  g.add(door);

  // Arched side windows with lapis frames, warm panes
  const winGeos = createArchWindowGeos(0.62, 1.0, 0.1);
  for (const side of [-1, 1]) {
    for (const wz of [-1.6, 0.6]) {
      addArchedWindow(
        g, lib, winGeos, lib.materials.warmWindow,
        side < 0 ? -3.21 : 2.41, 1.55, wz, (side * Math.PI) / 2,
        lib.materials.lapis
      );
    }
  }

  // Turquoise-glazed dome on a sandstone drum; gold spire + crescent finial
  // kept exactly as the base mosque.
  const drum = new THREE.Mesh(
    new THREE.CylinderGeometry(1.85, 2.0, 0.55, 14),
    lib.materials.sandstone
  );
  drum.position.set(-0.4, 3.78, 0.2);
  g.add(drum);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(2.0, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
    lib.materials.turquoise
  );
  dome.position.set(-0.4, 4.0, 0.2);
  g.add(dome);

  const spire = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.08, 0.9, 6),
    lib.materials.goldAccent
  );
  spire.position.set(-0.4, 6.1, 0.2);
  g.add(spire);

  const crescent = new THREE.Mesh(
    new THREE.TorusGeometry(0.32, 0.07, 6, 14, Math.PI * 1.45),
    lib.materials.goldAccent
  );
  crescent.position.set(-0.4, 6.7, 0.2);
  crescent.rotation.z = 0.55;
  g.add(crescent);

  // Minaret as a battered square stone tower with balcony + gold cap
  const minaret = new THREE.Mesh(
    createBatteredTowerGeometry(1.15, 0.8, 6.0, 1.15),
    lib.materials.sandstone
  );
  minaret.position.set(2.9, 0.3, -2.5);
  g.add(minaret);

  const balcony = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.3, 1.5),
    lib.materials.sandstoneDark
  );
  balcony.position.set(2.9, 5.15, -2.5);
  g.add(balcony);

  const minaretCap = new THREE.Mesh(
    new THREE.ConeGeometry(0.62, 1.5, 8),
    lib.materials.goldAccent
  );
  minaretCap.position.set(2.9, 7.05, -2.5);
  g.add(minaretCap);

  enableShadows(g);
  return g;
}

function buildShopPharaonic(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();

  const base = new THREE.Mesh(
    new THREE.BoxGeometry(3.55, 0.24, 3.25),
    lib.materials.sandstoneDark
  );
  base.position.y = 0.12;
  g.add(base);

  const box = new THREE.Mesh(
    new THREE.BoxGeometry(3.15, 2.0, 2.3),
    lib.materials.sandstone
  );
  box.position.set(0, 1.24, -0.25);
  g.add(box);

  const trim = new THREE.Mesh(
    new THREE.BoxGeometry(3.3, 0.11, 2.45),
    lib.materials.goldAccent
  );
  trim.position.set(0, 2.3, -0.25);
  g.add(trim);

  // Stone colonnade carrying the striped Pharaonic awning
  const colGeo = new THREE.CylinderGeometry(0.09, 0.11, 1.78, 8);
  for (const cx of [-1.4, 0, 1.4]) {
    const col = new THREE.Mesh(colGeo, lib.materials.sandstone);
    col.position.set(cx, 1.13, 1.52);
    g.add(col);
  }
  const entablature = new THREE.Mesh(
    new THREE.BoxGeometry(3.5, 0.2, 0.55),
    lib.materials.sandstoneDark
  );
  entablature.position.set(0, 2.1, 1.52);
  g.add(entablature);
  addSunDisk(g, lib, 0, 2.1, 1.82, 0.21);

  const awning = new THREE.Mesh(
    new THREE.PlaneGeometry(3.3, 1.55),
    lib.materials.pharaonicAwning
  );
  awning.position.set(0, 1.98, 1.38);
  awning.rotation.x = -Math.PI / 2 + 0.36;
  g.add(awning);

  const counter = new THREE.Mesh(
    new THREE.BoxGeometry(2.55, 0.7, 0.7),
    lib.materials.wood
  );
  counter.position.set(0, 0.58, 1.3);
  g.add(counter);

  // B23 shelf unit mounted on the front wall behind the counter's left
  // end — Chain Step 3 fills its tiers from the shop's real shelf stock.
  const shelves = buildShelfUnit(lib, 'goods', true);
  shelves.position.set(-0.92, 0, 0.99);
  g.add(shelves);

  addSmallProps(g, lib, 'cart');
  addSmallProps(g, lib, 'crates');
  enableShadows(g);
  return g;
}

function buildGrandMarketPharaonic(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();

  const plaza = new THREE.Mesh(
    new THREE.BoxGeometry(8.2, 0.28, 8.2),
    lib.materials.sandstone
  );
  plaza.position.y = 0.14;
  g.add(plaza);

  const medallion = new THREE.Mesh(
    new THREE.CircleGeometry(1.35, 28),
    lib.materials.royalPlaza
  );
  medallion.rotation.x = -Math.PI / 2;
  medallion.position.y = 0.29;
  g.add(medallion);

  // Central pavilion: sandstone block + pylon front + turquoise dome
  const pavilion = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 2.6, 3.2),
    lib.materials.sandstone
  );
  pavilion.position.y = 1.58;
  g.add(pavilion);

  const pylonGeo = createBatteredTowerGeometry(0.85, 0.6, 3.1, 0.6);
  for (const tx of [-1.25, 1.25]) {
    const tower = new THREE.Mesh(pylonGeo, lib.materials.sandstoneDark);
    tower.position.set(tx, 0.28, 1.75);
    g.add(tower);
  }
  addSunDisk(g, lib, 0, 2.35, 1.68, 0.52);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1.45, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
    lib.materials.turquoise
  );
  dome.position.y = 2.95;
  g.add(dome);
  const domeFinial = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 8, 6),
    lib.materials.goldAccent
  );
  domeFinial.position.y = 4.35;
  g.add(domeFinial);

  // 4 colonnade stalls with striped Pharaonic canopies
  const corners: Array<[number, number]> = [
    [-2.5, -2.5],
    [2.5, -2.5],
    [-2.5, 2.5],
    [2.5, 2.5],
  ];
  const stallColGeo = new THREE.CylinderGeometry(0.07, 0.09, 1.55, 6);
  for (const [cx, cz] of corners) {
    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.16, 2.2),
      lib.materials.pharaonicAwning
    );
    canopy.position.set(cx, 1.92, cz);
    g.add(canopy);
    const stall = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 0.85, 1.8),
      lib.materials.sandstoneDark
    );
    stall.position.set(cx, 0.68, cz);
    g.add(stall);
    for (const [ox, oz] of [[-0.95, -0.95], [0.95, -0.95], [-0.95, 0.95], [0.95, 0.95]] as Array<[number, number]>) {
      const col = new THREE.Mesh(stallColGeo, lib.materials.sandstone);
      col.position.set(cx + ox, 1.05, cz + oz);
      g.add(col);
    }
  }

  addSmallProps(g, lib, 'cart');
  enableShadows(g);
  medallion.castShadow = false;
  return g;
}

// Pharaonic palace: Round 1's LEGENDARY palace re-founded on sandstone —
// pylon gate with a sun-disk medallion, obelisk pair on the approach,
// battered corner towers, lapis string courses, striped royal banners, and
// the same animated god-ray crown (now crowning a gold sun finial). Anchor
// contract identical to buildPalace: masses inside halfW 3.7 / halfD 3.6,
// forecourt and doorstep (z = +4.5) untouched.
function buildPalacePharaonic(lib: BuildingLibrary): PalaceBuildResult {
  const g = new THREE.Group();
  const clothWaves: ClothWave[] = [];
  const T = 0.46; // terrace top height

  const palaceWindowMat = lib.materials.warmWindow.clone();
  palaceWindowMat.emissiveIntensity = 0.3;
  const nightGlowMaterials: THREE.MeshStandardMaterial[] = [palaceWindowMat];

  // -- Terrace: two sandstone slabs + gold edge strips + front steps -------
  const lowerSlab = new THREE.Mesh(
    new THREE.BoxGeometry(8.3, 0.24, 8.3),
    lib.materials.sandstoneDark
  );
  lowerSlab.position.y = 0.12;
  g.add(lowerSlab);

  const upperSlab = new THREE.Mesh(
    new THREE.BoxGeometry(7.7, 0.22, 7.7),
    lib.materials.sandstone
  );
  upperSlab.position.y = 0.35;
  g.add(upperSlab);

  const stripFB = new THREE.BoxGeometry(7.7, 0.05, 0.14);
  const stripLR = new THREE.BoxGeometry(0.14, 0.05, 7.7);
  for (const sz of [-3.78, 3.78]) {
    const s = new THREE.Mesh(stripFB, lib.materials.goldAccent);
    s.position.set(0, 0.435, sz);
    g.add(s);
    const s2 = new THREE.Mesh(stripLR, lib.materials.goldAccent);
    s2.position.set(sz, 0.435, 0);
    g.add(s2);
  }

  const step = new THREE.Mesh(
    new THREE.BoxGeometry(3.0, 0.13, 0.34),
    lib.materials.sandstone
  );
  step.position.set(0, 0.3, 3.92);
  g.add(step);

  // -- Royal plaza sun medallion -------------------------------------------
  const plaza = new THREE.Mesh(
    new THREE.CircleGeometry(1.12, 36),
    lib.materials.royalPlaza
  );
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.set(0, T + 0.012, 2.78);
  g.add(plaza);

  // -- Main hall: two set-back sandstone tiers, lapis string course ---------
  const lowerHall = new THREE.Mesh(
    new THREE.BoxGeometry(5.8, 2.3, 4.6),
    lib.materials.sandstone
  );
  lowerHall.position.set(0, T + 1.15, -0.9);
  g.add(lowerHall);

  const stringCourse = new THREE.Mesh(
    new THREE.BoxGeometry(5.95, 0.15, 4.75),
    lib.materials.lapis
  );
  stringCourse.position.set(0, T + 2.37, -0.9);
  g.add(stringCourse);

  const upperHall = new THREE.Mesh(
    new THREE.BoxGeometry(4.7, 1.5, 3.7),
    lib.materials.sandstone
  );
  upperHall.position.set(0, T + 3.2, -1.05);
  g.add(upperHall);

  const cornice = new THREE.Mesh(
    new THREE.BoxGeometry(5.0, 0.22, 4.0),
    lib.materials.sandstoneDark
  );
  cornice.position.set(0, T + 4.06, -1.05);
  g.add(cornice);

  // -- Battered corner towers with gold caps --------------------------------
  const cornerGeo = createBatteredTowerGeometry(1.15, 0.82, 3.6, 1.15);
  const capGeo = new THREE.ConeGeometry(0.68, 0.8, 4);
  for (const tx of [-2.9, 2.9]) {
    for (const tz of [-2.95, 1.25]) {
      const tower = new THREE.Mesh(cornerGeo, lib.materials.sandstone);
      tower.position.set(tx, T, tz);
      g.add(tower);
      const cap = new THREE.Mesh(capGeo, lib.materials.goldAccent);
      cap.rotation.y = Math.PI / 4;
      cap.position.set(tx, T + 4.0, tz);
      g.add(cap);
    }
  }

  // -- Pylon gate: two battered towers + cornice + sun-disk medallion -------
  const pylonGeo = createBatteredTowerGeometry(1.35, 0.95, 3.3, 0.85);
  for (const tx of [-1.62, 1.62]) {
    const tower = new THREE.Mesh(pylonGeo, lib.materials.sandstone);
    tower.position.set(tx, T, 2.2);
    g.add(tower);
  }
  const gateCornice = new THREE.Mesh(
    new THREE.BoxGeometry(4.6, 0.24, 0.95),
    lib.materials.sandstoneDark
  );
  gateCornice.position.set(0, T + 3.42, 2.2);
  g.add(gateCornice);
  addSunDisk(g, lib, 0, T + 2.78, 2.66, 0.5);

  // Door recessed between the pylons, on the hall face (z = 1.4) itself
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(1.26, 2.0, 0.1),
    lib.materials.darkWood
  );
  door.position.set(0, T + 1.06, 1.47);
  g.add(door);
  const knobGeo = new THREE.SphereGeometry(0.055, 8, 6);
  for (const kx of [-0.16, 0.16]) {
    const knob = new THREE.Mesh(knobGeo, lib.materials.goldAccent);
    knob.position.set(kx, T + 1.05, 1.54);
    g.add(knob);
  }

  // -- Obelisk pair flanking the approach steps (clear of the doorstep) -----
  addObelisk(g, lib, -2.3, 4.55, 3.4);
  addObelisk(g, lib, 2.3, 4.55, 3.4);

  // -- Arched windows with lapis frames (panes glow at night) ----------------
  const hallWinGeos = createArchWindowGeos(0.66, 1.05, 0.1);
  const upperWinGeos = createArchWindowGeos(0.6, 0.95, 0.1);
  for (const side of [-1, 1]) {
    for (const wz of [-1.9, 0.05]) {
      addArchedWindow(
        g, lib, hallWinGeos, palaceWindowMat,
        side * 2.91, T + 0.72, wz, (side * Math.PI) / 2,
        lib.materials.lapis
      );
    }
  }
  for (const wx of [-1.4, 0, 1.4]) {
    addArchedWindow(
      g, lib, upperWinGeos, palaceWindowMat,
      wx, T + 2.62, 0.81, 0,
      lib.materials.lapis
    );
  }

  // -- Side wings with flat reed-shaded roofs --------------------------------
  const wingGeo = new THREE.BoxGeometry(1.5, 2.0, 3.9);
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(wingGeo, lib.materials.sandstone);
    wing.position.set(side * 3.0, T + 1.0, -0.55);
    g.add(wing);
    const wingRoof = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.16, 4.2),
      lib.materials.thatch
    );
    wingRoof.position.set(side * 3.0, T + 2.08, -0.55);
    g.add(wingRoof);
    addArchedWindow(
      g, lib, hallWinGeos, palaceWindowMat,
      side * 3.0, T + 0.68, 1.41, 0,
      lib.materials.lapis
    );
  }

  // -- Dome: sandstone drum, gold shell, sun finial ---------------------------
  const drum = new THREE.Mesh(
    new THREE.CylinderGeometry(1.55, 1.72, 0.78, 14),
    lib.materials.sandstone
  );
  drum.position.set(0, T + 4.56, -1.05);
  g.add(drum);

  const drumPaneGeo = new THREE.BoxGeometry(0.3, 0.46, 0.06);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const pane = new THREE.Mesh(drumPaneGeo, palaceWindowMat);
    pane.position.set(Math.sin(a) * 1.64, T + 4.56, -1.05 + Math.cos(a) * 1.64);
    pane.rotation.y = a;
    g.add(pane);
  }

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1.62, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
    lib.materials.goldAccent
  );
  dome.scale.y = 1.06;
  dome.position.set(0, T + 4.92, -1.05);
  g.add(dome);

  const domeRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.6, 0.07, 8, 24),
    lib.materials.lapis
  );
  domeRing.rotation.x = Math.PI / 2;
  domeRing.position.set(0, T + 4.94, -1.05);
  g.add(domeRing);

  const finialStem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.075, 0.52, 8),
    lib.materials.goldAccent
  );
  finialStem.position.set(0, T + 6.68, -1.05);
  g.add(finialStem);
  const finialOrb = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 10, 8),
    lib.materials.goldAccent
  );
  finialOrb.position.set(0, T + 7.06, -1.05);
  g.add(finialOrb);
  const finialSpike = new THREE.Mesh(
    new THREE.ConeGeometry(0.09, 0.52, 8),
    lib.materials.goldAccent
  );
  finialSpike.position.set(0, T + 7.38, -1.05);
  g.add(finialSpike);

  // -- Animated god-ray crown (kept from Round 1's LEGENDARY rig) -------------
  const beamsGroup = new THREE.Group();
  beamsGroup.position.set(0, T + 7.0, -1.05);
  const beamMat = new THREE.MeshBasicMaterial({
    map: lib.fxTextures.beamGlow,
    color: 0xffd9a0,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  const beamGeo = new THREE.PlaneGeometry(0.62, 3.6);
  beamGeo.translate(0, -1.8, 0);
  for (let i = 0; i < 6; i++) {
    const holder = new THREE.Group();
    holder.rotation.y = (i / 6) * Math.PI * 2;
    for (const cross of [0, Math.PI / 2]) {
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.rotation.x = 0.46;
      const crossHolder = new THREE.Group();
      crossHolder.rotation.y = cross;
      crossHolder.add(beam);
      holder.add(crossHolder);
    }
    beamsGroup.add(holder);
  }
  g.add(beamsGroup);

  const glowMat = new THREE.MeshBasicMaterial({
    map: lib.fxTextures.softGlow,
    color: 0xffca66,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  const glowGeo = new THREE.PlaneGeometry(2.6, 2.6);
  const glowGroup = new THREE.Group();
  glowGroup.position.set(0, T + 7.05, -1.05);
  for (const ry of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
    const plane = new THREE.Mesh(glowGeo, glowMat);
    plane.rotation.y = ry;
    glowGroup.add(plane);
  }
  g.add(glowGroup);

  const lightRayFx: LightRayFx = {
    beamsGroup,
    beamMaterials: [beamMat],
    glowMaterial: glowMat,
  };

  // -- Striped Pharaonic banners (cloth-wave registered) ----------------------
  const poleGeo = new THREE.CylinderGeometry(0.055, 0.075, 3.4, 8);
  const crossbarGeo = new THREE.CylinderGeometry(0.045, 0.045, 1.15, 6);
  const poleBallGeo = new THREE.SphereGeometry(0.09, 8, 6);
  const makeBanner = (
    bx: number,
    bz: number,
    topY: number,
    w: number,
    h: number,
    phase: number
  ) => {
    const bannerGeo = new THREE.PlaneGeometry(w, h, 2, 6);
    bannerGeo.translate(0, -h / 2, 0);
    const banner = new THREE.Mesh(bannerGeo, lib.materials.pharaonicAwning);
    banner.position.set(bx, topY, bz);
    g.add(banner);
    clothWaves.push({
      mesh: banner,
      basePositions: new Float32Array(
        bannerGeo.attributes.position.array as Float32Array
      ),
      phase,
    });
  };

  for (const side of [-1, 1]) {
    const pole = new THREE.Mesh(poleGeo, lib.materials.goldAccent);
    pole.position.set(side * 3.1, T + 1.7, 2.6);
    g.add(pole);
    const crossbar = new THREE.Mesh(crossbarGeo, lib.materials.goldAccent);
    crossbar.rotation.z = Math.PI / 2;
    crossbar.position.set(side * 3.1, T + 3.32, 2.6);
    g.add(crossbar);
    const ball = new THREE.Mesh(poleBallGeo, lib.materials.goldAccent);
    ball.position.set(side * 3.1, T + 3.5, 2.6);
    g.add(ball);
    makeBanner(side * 3.1, 2.6, T + 3.3, 0.95, 1.85, side > 0 ? 0 : 2.1);
  }

  // -- Twin forecourt fountains + planters -------------------------------------
  const fountainBaseGeo = new THREE.CylinderGeometry(0.62, 0.74, 0.3, 10);
  const fountainWaterGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.07, 10);
  const fountainColGeo = new THREE.CylinderGeometry(0.09, 0.13, 0.42, 8);
  const fountainOrbGeo = new THREE.SphereGeometry(0.11, 8, 6);
  for (const side of [-1, 1]) {
    const fb = new THREE.Mesh(fountainBaseGeo, lib.materials.sandstone);
    fb.position.set(side * 2.6, T + 0.15, 3.05);
    g.add(fb);
    const fw = new THREE.Mesh(fountainWaterGeo, lib.materials.wellWater);
    fw.position.set(side * 2.6, T + 0.31, 3.05);
    g.add(fw);
    const fc = new THREE.Mesh(fountainColGeo, lib.materials.sandstone);
    fc.position.set(side * 2.6, T + 0.48, 3.05);
    g.add(fc);
    const fo = new THREE.Mesh(fountainOrbGeo, lib.materials.wellWater);
    fo.position.set(side * 2.6, T + 0.74, 3.05);
    g.add(fo);

    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.22, 0.45, 8),
      lib.materials.terracotta
    );
    pot.position.set(side * 3.35, T + 0.22, 3.35);
    g.add(pot);
    const bush = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.4, 0),
      lib.materials.foliageMain
    );
    bush.position.set(side * 3.35, T + 0.66, 3.35);
    g.add(bush);
  }

  enableShadows(g);
  beamsGroup.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = false;
      child.receiveShadow = false;
    }
  });
  glowGroup.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = false;
      child.receiveShadow = false;
    }
  });
  plaza.castShadow = false;

  return { group: g, clothWaves, nightGlowMaterials, lightRayFx };
}

// WP3: Independent Neutral Village (2-3 tiny weathered grey-brown houses, no color banner)
export function createVillageVisual(lib: BuildingLibrary, seed: number): THREE.Group {
  const g = new THREE.Group();

  const earth = new THREE.Mesh(lib.geometries.foundationFull, lib.materials.packedEarth);
  earth.position.y = 0.03;
  g.add(earth);

  const huts: Array<[number, number, number]> = [
    [-2.0, -1.3, 0.88],
    [1.8, -0.7, 0.78],
    [-0.3, 2.0, 0.82],
  ];

  huts.forEach(([hx, hz, sc], idx) => {
    const hut = new THREE.Group();
    hut.position.set(hx, 0, hz);
    hut.rotation.y = hash2D(seed + idx, 7.1) * Math.PI * 2;
    hut.scale.setScalar(sc);

    const walls = new THREE.Mesh(
      new THREE.BoxGeometry(2.5, 1.7, 2.2),
      lib.materials.stone
    );
    walls.position.y = 0.85;
    hut.add(walls);

    const roof = new THREE.Mesh(
      createPrismRoofGeometry(2.8, 1.05, 2.5),
      lib.materials.thatch
    );
    roof.position.y = 1.68;
    hut.add(roof);

    const door = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.85, 0.1),
      lib.materials.darkWood
    );
    door.position.set(0, 0.45, 1.12);
    hut.add(door);

    g.add(hut);
  });

  enableShadows(g);
  return g;
}

function buildHouse(lib: BuildingLibrary, seed: number): THREE.Group {
  const g = new THREE.Group();
  const rotY = ((Math.floor(seed * 4) % 4) * Math.PI) / 2;

  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(3.45, 0.28, 3.15),
    lib.materials.stone
  );
  plinth.position.y = 0.14;
  g.add(plinth);

  // Mega-audit Tier 1 (V8): walls lifted (eaves 2.48 -> 2.83) and the
  // door raised to an adult's measure — door top 1.40 (66% of an
  // adult's 2.13) was the measured root of "citizens too big for
  // their houses"; it is now 2.00 (94%). Apex 3.94 -> 4.29 keeps the
  // citizen:house silhouette at ~1:2.
  const walls = new THREE.Mesh(
    new THREE.BoxGeometry(3.12, 2.55, 2.82),
    lib.materials.plaster
  );
  walls.position.y = 1.555;
  g.add(walls);

  const roof = new THREE.Mesh(
    createPrismRoofGeometry(3.52, 1.48, 3.18),
    lib.materials.terracotta
  );
  roof.position.y = 2.81;
  g.add(roof);

  const chimney = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.9, 0.45),
    lib.materials.plaster
  );
  chimney.position.set(0.85, 3.62, -0.52);
  g.add(chimney);

  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.78, 1.72, 0.12),
    lib.materials.darkWood
  );
  door.position.set(0, 1.14, 1.42);
  g.add(door);

  const win = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.5, 0.55),
    lib.materials.wood
  );
  win.position.set(1.56, 1.66, 0.2);
  g.add(win);

  addSmallProps(g, lib, 'laundry');
  g.rotation.y = rotY;
  enableShadows(g);
  return g;
}

function buildWell(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();

  const pad = new THREE.Mesh(
    new THREE.CylinderGeometry(1.72, 1.88, 0.22, 12),
    lib.materials.stone
  );
  pad.position.y = 0.11;
  g.add(pad);

  const wellBody = new THREE.Mesh(
    new THREE.CylinderGeometry(1.18, 1.28, 1.12, 12),
    lib.materials.stone
  );
  wellBody.position.y = 0.72;
  g.add(wellBody);

  const waterDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.94, 0.94, 0.08, 12),
    lib.materials.wellWater
  );
  waterDisc.position.y = 1.26;
  g.add(waterDisc);

  const postGeo = new THREE.BoxGeometry(0.22, 1.92, 0.22);
  const lp = new THREE.Mesh(postGeo, lib.materials.wood);
  lp.position.set(-1.0, 1.92, 0);
  g.add(lp);
  const rp = new THREE.Mesh(postGeo, lib.materials.wood);
  rp.position.set(1.0, 1.92, 0);
  g.add(rp);

  const axle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 2.2, 8),
    lib.materials.darkWood
  );
  axle.rotation.z = Math.PI / 2;
  axle.position.y = 2.32;
  g.add(axle);

  const rope = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 0.92, 6),
    lib.materials.thatch
  );
  rope.position.y = 1.84;
  g.add(rope);

  const bucket = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.17, 0.34, 8),
    lib.materials.wood
  );
  bucket.position.y = 1.44;
  g.add(bucket);

  const roof = new THREE.Mesh(
    createPrismRoofGeometry(2.52, 0.94, 2.08),
    lib.materials.terracotta
  );
  roof.position.y = 2.78;
  g.add(roof);

  enableShadows(g);
  return g;
}

function buildShop(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();

  const base = new THREE.Mesh(
    new THREE.BoxGeometry(3.55, 0.24, 3.25),
    lib.materials.stone
  );
  base.position.y = 0.12;
  g.add(base);

  const box = new THREE.Mesh(
    new THREE.BoxGeometry(3.15, 2.1, 2.3),
    lib.materials.plaster
  );
  box.position.set(0, 1.28, -0.25);
  g.add(box);

  const roofTrim = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 0.34, 2.55),
    lib.materials.terracotta
  );
  roofTrim.position.set(0, 2.46, -0.25);
  g.add(roofTrim);

  const awning = new THREE.Mesh(
    new THREE.PlaneGeometry(3.3, 1.62),
    lib.materials.awning
  );
  awning.position.set(0, 2.05, 1.42);
  awning.rotation.x = -Math.PI / 2 + 0.36;
  g.add(awning);

  const poleGeo = new THREE.CylinderGeometry(0.07, 0.07, 1.72, 6);
  const lp = new THREE.Mesh(poleGeo, lib.materials.wood);
  lp.position.set(-1.42, 0.98, 2.02);
  g.add(lp);
  const rp = new THREE.Mesh(poleGeo, lib.materials.wood);
  rp.position.set(1.42, 0.98, 2.02);
  g.add(rp);

  const counter = new THREE.Mesh(
    new THREE.BoxGeometry(2.55, 0.7, 0.7),
    lib.materials.wood
  );
  counter.position.set(0, 0.58, 1.3);
  g.add(counter);

  // B23 shelf unit mounted on the front wall behind the counter's left
  // end — Chain Step 3 fills its tiers from the shop's real shelf stock.
  const shelves = buildShelfUnit(lib, 'goods', true);
  shelves.position.set(-0.92, 0, 0.99);
  g.add(shelves);

  addSmallProps(g, lib, 'cart');
  addSmallProps(g, lib, 'crates');
  enableShadows(g);
  return g;
}

function buildBakery(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(3.1, 2.1, 2.9),
    lib.materials.plaster
  );
  body.position.y = 1.05;
  g.add(body);

  const roof = new THREE.Mesh(
    createPrismRoofGeometry(3.4, 1.2, 3.2),
    lib.materials.terracotta
  );
  roof.position.y = 2.1;
  g.add(roof);

  // Brick dome baking oven & chimney on the side
  const oven = new THREE.Mesh(
    new THREE.SphereGeometry(0.95, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
    lib.materials.stone
  );
  oven.position.set(1.55, 0.1, 0.35);
  g.add(oven);

  const chimney = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.32, 2.8, 8),
    lib.materials.stone
  );
  chimney.position.set(1.55, 1.65, 0.35);
  g.add(chimney);

  // B23 bread rack standing at the front wall — its tiers fill from the
  // bakery's real shelf stock in Chain Step 3; the queue that forms at
  // this door when bread runs short stands on anchors.ts queueSpots.
  const rack = buildShelfUnit(lib, 'bread', false);
  rack.position.set(-1.05, 0, 1.66);
  g.add(rack);

  addFunctionalSign(g, lib, 'bread', -1.5, 1.95);
  addSmallProps(g, lib, 'sacks');
  enableShadows(g);
  return g;
}

function buildMill(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();

  // Round stone tower — a mill reads as a mill, never as a house.
  const tower = new THREE.Mesh(
    new THREE.CylinderGeometry(1.55, 1.8, 3.4, 12),
    lib.materials.stone
  );
  tower.position.y = 1.7;
  g.add(tower);

  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(2.05, 1.5, 12),
    lib.materials.thatch
  );
  roof.position.y = 4.15;
  g.add(roof);

  // The great wheel on the tower's face: rim + hub + eight spokes.
  const wheel = new THREE.Group();
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(1.25, 0.11, 8, 20),
    lib.materials.darkWood
  );
  wheel.add(rim);
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 0.3, 10),
    lib.materials.darkWood
  );
  hub.rotation.x = Math.PI / 2;
  wheel.add(hub);
  for (let i = 0; i < 8; i++) {
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(0.13, 2.3, 0.1),
      lib.materials.wood
    );
    spoke.rotation.z = (i * Math.PI) / 4;
    wheel.add(spoke);
  }
  wheel.position.set(0, 2.1, 1.78);
  g.add(wheel);

  // Millstone disc leaning at the base + grain sacks by the door.
  const stone = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.62, 0.18, 14),
    lib.materials.stone
  );
  stone.rotation.x = Math.PI / 2.4;
  stone.position.set(-1.7, 0.55, 1.15);
  g.add(stone);

  addFunctionalSign(g, lib, 'millstone', 2.45, 2.7);
  addSmallProps(g, lib, 'sacks');
  enableShadows(g);
  return g;
}

// V5 Prompt 8: cotton field — green bushes whose white bolls swell with
// growth (the instanced bolls mesh is the growth-animated crops mesh).
function buildCottonFarm(
  lib: BuildingLibrary
): {
  group: THREE.Group;
  cropsMesh: THREE.InstancedMesh;
  offsets: Array<{ x: number; z: number; rot: number; baseScale: number }>;
} {
  const g = new THREE.Group();

  const soilMesh = new THREE.Mesh(lib.geometries.roundedFullPlot, lib.materials.soil);
  soilMesh.receiveShadow = true;
  soilMesh.castShadow = true;
  g.add(soilMesh);

  const shedWalls = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, 1.2, 1.55),
    lib.materials.wood
  );
  shedWalls.position.set(-2.65, 0.82, -2.65);
  g.add(shedWalls);

  const shedRoof = new THREE.Mesh(
    createPrismRoofGeometry(2.05, 0.85, 1.85),
    lib.materials.thatch
  );
  shedRoof.position.set(-2.65, 1.4, -2.65);
  g.add(shedRoof);

  const ridgeGeo = new THREE.BoxGeometry(6.6, 0.14, 0.52);
  for (let row = 0; row < 4; row++) {
    const z = -2.4 + row * 1.65;
    const ridge = new THREE.Mesh(ridgeGeo, lib.materials.forestSoil);
    ridge.position.set(0.35, 0.32, z);
    ridge.receiveShadow = true;
    g.add(ridge);
  }

  // Static green bushes (present from planting) + growing white bolls.
  const positions: Array<{ x: number; z: number; rot: number; baseScale: number }> = [];
  for (let row = 0; row < 4; row++) {
    const z = -2.4 + row * 1.65;
    for (let col = 0; col < 6; col++) {
      const x = -2.4 + col * 1.12;
      const adjustedX = row === 0 && col < 2 ? x + 2.6 : x;
      const adjustedZ = row === 0 && col < 2 ? z + 0.5 : z;
      positions.push({
        x: adjustedX,
        z: adjustedZ,
        rot: hash2D(col * 3, row * 9) * Math.PI * 2,
        baseScale: 0.86 + hash2D(row + 19, col + 29) * 0.28,
      });
    }
  }

  const bushMesh = new THREE.InstancedMesh(
    lib.geometries.cropStalk,
    lib.materials.cropGreen,
    positions.length
  );
  bushMesh.castShadow = true;
  bushMesh.receiveShadow = true;
  const bollGeo = new THREE.SphereGeometry(0.21, 7, 6);
  const bollsMesh = new THREE.InstancedMesh(
    bollGeo,
    lib.materials.sheepWhite,
    positions.length
  );
  bollsMesh.castShadow = true;
  bollsMesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  positions.forEach((p, i) => {
    dummy.position.set(p.x, 0.55, p.z);
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.setScalar(p.baseScale);
    dummy.updateMatrix();
    bushMesh.setMatrixAt(i, dummy.matrix);
    dummy.position.set(p.x, 0.62, p.z);
    dummy.scale.setScalar(p.baseScale);
    dummy.updateMatrix();
    bollsMesh.setMatrixAt(i, dummy.matrix);
  });
  bushMesh.frustumCulled = false;
  bollsMesh.frustumCulled = false;
  g.add(bushMesh);
  g.add(bollsMesh);

  addSmallProps(g, lib, 'sacks');
  enableShadows(g);
  return { group: g, cropsMesh: bollsMesh, offsets: positions };
}

// V5 Prompt 8: weaver's workshop — a hut with the loom standing outside
// under a lean-to, warp threads and finished cloth bolts on display.
function buildWeaver(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();

  const hut = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 1.9, 2.2),
    lib.materials.plaster
  );
  hut.position.set(-0.5, 0.95, -0.7);
  g.add(hut);

  const roof = new THREE.Mesh(
    createPrismRoofGeometry(2.9, 0.8, 2.5),
    lib.materials.thatch
  );
  roof.position.set(-0.5, 1.9, -0.7);
  g.add(roof);

  // Lean-to over the loom.
  const leanTo = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.12, 1.6),
    lib.materials.wood
  );
  leanTo.position.set(0.6, 1.65, 0.9);
  leanTo.rotation.x = 0.18;
  g.add(leanTo);

  // The loom: two uprights, two beams, and white warp threads between.
  const postGeo = new THREE.BoxGeometry(0.12, 1.15, 0.12);
  for (const dx of [-0.55, 0.55]) {
    const post = new THREE.Mesh(postGeo, lib.materials.darkWood);
    post.position.set(0.6 + dx, 0.58, 0.9);
    g.add(post);
  }
  const beamGeo = new THREE.BoxGeometry(1.25, 0.1, 0.1);
  for (const dy of [0.25, 1.05]) {
    const beam = new THREE.Mesh(beamGeo, lib.materials.darkWood);
    beam.position.set(0.6, dy, 0.9);
    g.add(beam);
  }
  const threadGeo = new THREE.BoxGeometry(0.035, 0.72, 0.02);
  for (let i = 0; i < 7; i++) {
    const thread = new THREE.Mesh(threadGeo, lib.materials.sheepWhite);
    thread.position.set(0.6 - 0.45 + i * 0.15, 0.65, 0.9);
    g.add(thread);
  }

  // Finished cloth bolts leaning by the door (teal + crimson).
  const boltGeo = new THREE.CylinderGeometry(0.16, 0.16, 1.25, 8);
  const bolt1 = new THREE.Mesh(boltGeo, lib.materials.bannerTeal);
  bolt1.rotation.z = Math.PI / 2.25;
  bolt1.position.set(-1.35, 0.55, 0.75);
  g.add(bolt1);
  const bolt2 = new THREE.Mesh(boltGeo, lib.materials.bannerCrimson);
  bolt2.rotation.z = Math.PI / 2.25;
  bolt2.position.set(-1.35, 0.55, 1.05);
  g.add(bolt2);

  addFunctionalSign(g, lib, 'loom', 1.45, 1.95);
  enableShadows(g);
  return g;
}

// V5 Prompt 8: clothing factory — a long hall with a dye vat, hanging
// garment lines and cloth-bolt stacks: an industry building, not a house.
function buildClothingFactory(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();

  const hall = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 2.5, 3.4),
    lib.materials.plaster
  );
  hall.position.set(0, 1.25, -0.6);
  g.add(hall);

  const roof = new THREE.Mesh(
    createPrismRoofGeometry(5.9, 1.1, 3.7),
    lib.materials.terracotta
  );
  roof.position.set(0, 2.5, -0.6);
  g.add(roof);

  // Dye vat by the front corner (a wide iron-banded tub).
  const vat = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.5, 0.75, 10),
    lib.materials.darkWood
  );
  vat.position.set(-2.2, 0.38, 1.6);
  g.add(vat);
  const dye = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.55, 0.08, 10),
    lib.materials.bannerTeal
  );
  dye.position.set(-2.2, 0.78, 1.6);
  g.add(dye);

  // Cloth bolts stacked by the door.
  const boltGeo = new THREE.CylinderGeometry(0.16, 0.16, 1.5, 8);
  const boltMats = [lib.materials.bannerTeal, lib.materials.bannerCrimson, lib.materials.awning];
  boltMats.forEach((mat, i) => {
    const bolt = new THREE.Mesh(boltGeo, mat);
    bolt.rotation.z = Math.PI / 2;
    bolt.position.set(1.4, 0.22 + i * 0.3, 1.55);
    g.add(bolt);
  });

  addFunctionalSign(g, lib, 'needle', 3.0, 2.9);
  addSmallProps(g, lib, 'laundry');
  addSmallProps(g, lib, 'crates');
  enableShadows(g);
  return g;
}

// V5 Prompt 8: clothing shop — a storefront with a striped awning and
// garments hanging in the display: retail, never a reskinned house.
function buildClothingShop(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();

  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(3.6, 0.22, 3.4),
    lib.materials.stone
  );
  deck.position.y = 0.11;
  g.add(deck);

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(3.0, 2.0, 1.9),
    lib.materials.plaster
  );
  body.position.set(0, 1.22, -0.65);
  g.add(body);

  const roof = new THREE.Mesh(
    createPrismRoofGeometry(3.3, 0.75, 2.2),
    lib.materials.terracotta
  );
  roof.position.set(0, 2.22, -0.65);
  g.add(roof);

  const awning = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 1.6),
    lib.materials.bannerCrimson
  );
  awning.position.set(0, 1.9, 1.05);
  awning.rotation.x = -Math.PI / 2 + 0.3;
  g.add(awning);

  // Display rail with three hanging garments under the awning.
  const rail = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6),
    lib.materials.darkWood
  );
  rail.rotation.z = Math.PI / 2;
  rail.position.set(0, 1.45, 1.15);
  g.add(rail);
  const garmentGeo = new THREE.BoxGeometry(0.52, 0.85, 0.08);
  const garmentMats = [
    lib.materials.bannerTeal,
    lib.materials.awning,
    lib.materials.bannerCrimson,
  ];
  garmentMats.forEach((mat, i) => {
    const garment = new THREE.Mesh(garmentGeo, mat);
    garment.position.set(-0.75 + i * 0.75, 1.0, 1.15);
    g.add(garment);
  });

  addFunctionalSign(g, lib, 'garment', 1.55, 1.9);
  enableShadows(g);
  return g;
}

function buildRestaurantOrCafe(lib: BuildingLibrary, isRestaurant: boolean): THREE.Group {
  const g = new THREE.Group();

  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(3.75, 0.22, 3.55),
    lib.materials.stone
  );
  deck.position.y = 0.11;
  g.add(deck);

  const hall = new THREE.Mesh(
    new THREE.BoxGeometry(3.1, isRestaurant ? 2.35 : 1.95, 2.0),
    lib.materials.plaster
  );
  hall.position.set(0, (isRestaurant ? 2.35 : 1.95) / 2 + 0.22, -0.6);
  g.add(hall);

  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 0.36, 2.35),
    isRestaurant ? lib.materials.terracotta : lib.materials.thatch
  );
  roof.position.set(0, isRestaurant ? 2.65 : 2.25, -0.6);
  g.add(roof);

  const awning = new THREE.Mesh(
    new THREE.PlaneGeometry(3.35, 1.75),
    lib.materials.awning
  );
  awning.position.set(0, 1.95, 1.1);
  awning.rotation.x = -Math.PI / 2 + 0.3;
  g.add(awning);

  // Outdoor dining table
  const table = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.45, 0.1, 8),
    lib.materials.wood
  );
  table.position.set(-0.7, 0.72, 1.25);
  g.add(table);

  const tableLeg = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.1, 0.5, 6),
    lib.materials.darkWood
  );
  tableLeg.position.set(-0.7, 0.45, 1.25);
  g.add(tableLeg);

  enableShadows(g);
  return g;
}

function buildCropFarm(
  lib: BuildingLibrary,
  isWheat: boolean
): {
  group: THREE.Group;
  cropsMesh: THREE.InstancedMesh;
  offsets: Array<{ x: number; z: number; rot: number; baseScale: number }>;
} {
  const g = new THREE.Group();

  const soilMesh = new THREE.Mesh(lib.geometries.roundedFullPlot, lib.materials.soil);
  soilMesh.receiveShadow = true;
  soilMesh.castShadow = true;
  g.add(soilMesh);

  // Small thatch storage shed in back corner
  const shedWalls = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, 1.2, 1.55),
    lib.materials.wood
  );
  shedWalls.position.set(-2.65, 0.82, -2.65);
  g.add(shedWalls);

  const shedRoof = new THREE.Mesh(
    createPrismRoofGeometry(2.05, 0.85, 1.85),
    lib.materials.thatch
  );
  shedRoof.position.set(-2.65, 1.4, -2.65);
  g.add(shedRoof);

  // Plowed rows
  const ridgeGeo = new THREE.BoxGeometry(6.6, 0.14, 0.52);
  for (let row = 0; row < 4; row++) {
    const z = -2.4 + row * 1.65;
    const ridge = new THREE.Mesh(ridgeGeo, lib.materials.forestSoil);
    ridge.position.set(0.35, 0.32, z);
    ridge.receiveShadow = true;
    g.add(ridge);
  }

  // Instanced growing crops
  const offsets: Array<{ x: number; z: number; rot: number; baseScale: number }> = [];
  const count = 24;
  const cropsMesh = new THREE.InstancedMesh(
    lib.geometries.cropStalk,
    isWheat ? lib.materials.cropWheat : lib.materials.cropGreen,
    count
  );
  cropsMesh.castShadow = true;
  cropsMesh.receiveShadow = true;

  const c1 = new THREE.Color(isWheat ? 0xe0ba5c : 0x67a352);
  const c2 = new THREE.Color(isWheat ? 0xc49a42 : 0x4b8244);

  let idx = 0;
  for (let row = 0; row < 4; row++) {
    const z = -2.4 + row * 1.65;
    for (let col = 0; col < 6; col++) {
      const x = -2.4 + col * 1.12;
      // Leave small clearance for the corner shed
      const adjustedX = row === 0 && col < 2 ? x + 2.6 : x;
      const adjustedZ = row === 0 && col < 2 ? z + 0.5 : z;
      const rot = hash2D(col * 3, row * 9) * Math.PI * 2;
      const baseScale = 0.86 + hash2D(row + 19, col + 29) * 0.28;
      offsets.push({ x: adjustedX, z: adjustedZ, rot, baseScale });
      cropsMesh.setColorAt(idx, row % 2 === 0 ? c1 : c2);
      idx += 1;
    }
  }
  if (cropsMesh.instanceColor) cropsMesh.instanceColor.needsUpdate = true;
  cropsMesh.frustumCulled = false;
  g.add(cropsMesh);

  // Chain Step 2 silhouette split: wheat_farm and farm shared this one
  // builder with only the crop colour between them. Wheat now carries a
  // scarecrow standing in the rows (its read-at-a-glance silhouette) and
  // the vegetable farm carries harvest crates of real produce by the shed.
  if (isWheat) {
    const scarecrow = new THREE.Group();
    scarecrow.name = 'scarecrow';
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.07, 1.9, 6),
      lib.materials.darkWood
    );
    post.position.y = 0.95;
    scarecrow.add(post);
    const arms = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.08, 0.08),
      lib.materials.darkWood
    );
    arms.position.y = 1.48;
    scarecrow.add(arms);
    const torso = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.68, 0.14),
      lib.materials.awning
    );
    torso.position.y = 1.12;
    scarecrow.add(torso);
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 7, 6),
      lib.materials.thatch
    );
    head.position.y = 1.78;
    scarecrow.add(head);
    const hat = new THREE.Mesh(
      new THREE.ConeGeometry(0.3, 0.26, 8),
      lib.materials.thatch
    );
    hat.position.y = 1.95;
    scarecrow.add(hat);
    scarecrow.position.set(1.95, 0.18, 0.05);
    scarecrow.rotation.y = 0.4;
    g.add(scarecrow);
    addFunctionalSign(g, lib, 'wheat', 3.0, 2.9);
  } else {
    const crate1 = new THREE.Mesh(lib.geometries.crate, lib.materials.wood);
    crate1.position.set(2.55, 0.26, 1.65);
    g.add(crate1);
    const crate2 = new THREE.Mesh(lib.geometries.crate, lib.materials.wood);
    crate2.position.set(2.55, 0.74, 1.65);
    crate2.rotation.y = 0.3;
    g.add(crate2);
    // The harvest itself on the top crate: green heads and fruit.
    const produceGeo = new THREE.SphereGeometry(0.12, 6, 5);
    const produceMats = [lib.materials.cropGreen, lib.materials.fruitAccent, lib.materials.cropGreen];
    produceMats.forEach((mat, i) => {
      const item = new THREE.Mesh(produceGeo, mat);
      item.position.set(2.38 + i * 0.17, 1.05, 1.58 + (i % 2) * 0.14);
      g.add(item);
    });
    addFunctionalSign(g, lib, 'greens', 3.0, 2.9);
  }

  addSmallProps(g, lib, 'sacks');
  enableShadows(g);
  return { group: g, cropsMesh, offsets };
}

function buildOrchard(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();

  const meadow = new THREE.Mesh(
    lib.geometries.roundedPasturePlot,
    lib.materials.pastureGrass
  );
  g.add(meadow);

  const coords: Array<[number, number]> = [
    [-2.1, -2.0],
    [1.9, -2.0],
    [-2.0, 1.9],
    [2.0, 1.9],
    [0, 0],
  ];

  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.3, 1.5, 7);
  const crownGeo = new THREE.DodecahedronGeometry(1.35, 1);
  const fruitGeo = new THREE.SphereGeometry(0.18, 6, 5);

  coords.forEach(([tx, tz]) => {
    const tree = new THREE.Group();
    tree.position.set(tx, 0.22, tz);

    const trunk = new THREE.Mesh(trunkGeo, lib.materials.wood);
    trunk.position.y = 0.75;
    tree.add(trunk);

    const crown = new THREE.Mesh(crownGeo, lib.materials.foliageMain);
    crown.position.y = 2.25;
    tree.add(crown);

    for (let f = 0; f < 3; f++) {
      const ang = (f / 3) * Math.PI * 2;
      const fruit = new THREE.Mesh(fruitGeo, lib.materials.fruitAccent);
      fruit.position.set(Math.cos(ang) * 0.95, 2.15 + (f % 2) * 0.35, Math.sin(ang) * 0.95);
      tree.add(fruit);
    }

    g.add(tree);
  });

  addSmallProps(g, lib, 'crates');
  enableShadows(g);
  return g;
}

function buildForest(lib: BuildingLibrary, seed: number): THREE.Group {
  const g = new THREE.Group();

  const soilMesh = new THREE.Mesh(
    lib.geometries.roundedFullPlot,
    lib.materials.forestSoil
  );
  g.add(soilMesh);

  const treeCoords = [
    [-2.4, -2.1],
    [0.2, -2.4],
    [2.5, -1.6],
    [-1.8, 0.4],
    [1.0, 0.2],
    [-2.2, 2.3],
    [1.9, 2.2],
  ];

  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.32, 1.35, 7);
  const coneBottomGeo = new THREE.ConeGeometry(1.22, 2.15, 7);
  const coneTopGeo = new THREE.ConeGeometry(0.92, 1.75, 7);

  treeCoords.forEach(([bx, bz], i) => {
    const jx = (hash2D(seed * 17 + i, 3.1) - 0.5) * 0.6;
    const jz = (hash2D(seed * 23 + i, 9.7) - 0.5) * 0.6;
    const sc = 0.8 + hash2D(seed * 31 + i, 5.5) * 0.4;

    const tree = new THREE.Group();
    tree.position.set(bx + jx, 0.28, bz + jz);
    tree.scale.setScalar(sc);

    const trunk = new THREE.Mesh(trunkGeo, lib.materials.wood);
    trunk.position.y = 0.65;
    tree.add(trunk);

    const lower = new THREE.Mesh(
      coneBottomGeo,
      i % 2 === 0 ? lib.materials.foliageMain : lib.materials.foliageDark
    );
    lower.position.y = 2.0;
    tree.add(lower);

    const upper = new THREE.Mesh(
      coneTopGeo,
      i % 2 === 0 ? lib.materials.foliageDark : lib.materials.foliageMain
    );
    upper.position.y = 3.15;
    tree.add(upper);

    g.add(tree);
  });

  // Stacked timber logs
  const logGeo = new THREE.CylinderGeometry(0.18, 0.18, 1.6, 7);
  logGeo.rotateZ(Math.PI / 2);
  for (let l = 0; l < 3; l++) {
    const log = new THREE.Mesh(logGeo, lib.materials.wood);
    log.position.set(0, 0.44 + (l === 2 ? 0.28 : 0), 3.15 + (l % 2) * 0.34);
    g.add(log);
  }

  enableShadows(g);
  return g;
}

function buildQuarry(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();

  const base = new THREE.Mesh(lib.geometries.roundedFullPlot, lib.materials.stone);
  g.add(base);

  // Stepped carved quarry blocks
  const step1 = new THREE.Mesh(
    new THREE.BoxGeometry(5.8, 1.1, 2.6),
    lib.materials.stone
  );
  step1.position.set(0, 0.78, -2.0);
  g.add(step1);

  const step2 = new THREE.Mesh(
    new THREE.BoxGeometry(3.6, 1.9, 1.8),
    lib.materials.stone
  );
  step2.position.set(-1.1, 1.2, -2.4);
  g.add(step2);

  // Cut stone cubes ready for hauling
  for (let i = 0; i < 3; i++) {
    const blk = new THREE.Mesh(
      new THREE.BoxGeometry(1.05, 0.85, 1.05),
      lib.materials.marble
    );
    blk.position.set(-2.0 + i * 1.45, 0.65, 2.1);
    blk.rotation.y = i * 0.2;
    g.add(blk);
  }

  // Timber crane arm
  const mast = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 3.6, 0.28),
    lib.materials.wood
  );
  mast.position.set(2.2, 2.0, 0.5);
  g.add(mast);

  const boom = new THREE.Mesh(
    new THREE.BoxGeometry(2.8, 0.22, 0.22),
    lib.materials.wood
  );
  boom.position.set(1.1, 3.5, 0.5);
  boom.rotation.z = 0.24;
  g.add(boom);

  enableShadows(g);
  return g;
}

function buildMine(
  lib: BuildingLibrary,
  oreKind: 'iron' | 'copper' | 'gold' | 'gem'
): THREE.Group {
  const g = new THREE.Group();

  // Rocky mound
  const mound = new THREE.Mesh(
    new THREE.DodecahedronGeometry(3.3, 1),
    lib.materials.stone
  );
  mound.scale.set(1.2, 0.72, 1.05);
  mound.position.set(0, 1.45, -1.1);
  g.add(mound);

  // Dark tunnel entrance framed with timber beams
  const tunnel = new THREE.Mesh(
    new THREE.BoxGeometry(1.85, 1.95, 1.1),
    lib.materials.oilDark
  );
  tunnel.position.set(0, 1.0, 1.15);
  g.add(tunnel);

  const beamV = new THREE.BoxGeometry(0.26, 2.25, 0.28);
  const bl = new THREE.Mesh(beamV, lib.materials.wood);
  bl.position.set(-1.05, 1.12, 1.65);
  g.add(bl);
  const br = new THREE.Mesh(beamV, lib.materials.wood);
  br.position.set(1.05, 1.12, 1.65);
  g.add(br);
  const bt = new THREE.Mesh(
    new THREE.BoxGeometry(2.55, 0.28, 0.34),
    lib.materials.wood
  );
  bt.position.set(0, 2.22, 1.65);
  g.add(bt);

  // Ore vein / crystal clusters indicating mine type
  const oreMat =
    oreKind === 'iron'
      ? lib.materials.ironOre
      : oreKind === 'copper'
        ? lib.materials.copperOre
        : oreKind === 'gold'
          ? lib.materials.goldAccent
          : lib.materials.gemCrystal;

  const oreGeo = new THREE.OctahedronGeometry(0.55, 0);
  const oreSpots: Array<[number, number, number]> = [
    [-2.2, 0.65, 1.7],
    [2.1, 0.7, 1.4],
    [-1.5, 2.2, -0.4],
    [1.6, 1.9, -0.6],
  ];
  oreSpots.forEach(([ox, oy, oz], i) => {
    const chunk = new THREE.Mesh(oreGeo, oreMat);
    chunk.position.set(ox, oy, oz);
    chunk.rotation.set(i * 0.5, i * 0.9, 0);
    g.add(chunk);
  });

  // Mine cart
  const cart = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.7, 1.3),
    lib.materials.darkWood
  );
  cart.position.set(0, 0.52, 2.85);
  g.add(cart);

  const cartOre = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), oreMat);
  cartOre.position.set(0, 0.96, 2.85);
  g.add(cartOre);

  // Chain Step 2 silhouette split: the four mines shared this builder with
  // only the ore colour between them. Each kind now carries a distinct
  // headframe silhouette + its own ore-coloured pickaxe sign, so the mine
  // is named by its shape before its colour is even seen.
  const frame = new THREE.Group();
  frame.name = 'mineHeadframe';
  const pileGeo = new THREE.DodecahedronGeometry(0.4, 0);
  const addOrePile = (px: number, pz: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const chunk = new THREE.Mesh(pileGeo, oreMat);
      chunk.position.set(px + (i % 2) * 0.45 - 0.2, 0.32 + Math.floor(i / 2) * 0.3, pz + (i % 3) * 0.2 - 0.15);
      chunk.rotation.set(i * 0.7, i * 1.1, 0);
      frame.add(chunk);
    }
  };
  if (oreKind === 'iron') {
    frame.userData.frameKind = 'a_frame';
    const beamGeo = new THREE.BoxGeometry(0.18, 2.7, 0.18);
    for (const s of [-1, 1]) {
      const beam = new THREE.Mesh(beamGeo, lib.materials.darkWood);
      beam.position.set(s * 0.42, 3.1, 1.65);
      beam.rotation.z = s * -0.31;
      frame.add(beam);
    }
    const cross = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.14, 0.14),
      lib.materials.wood
    );
    cross.position.set(0, 3.35, 1.65);
    frame.add(cross);
    const pulley = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.1, 10),
      lib.materials.darkWood
    );
    pulley.rotation.x = Math.PI / 2;
    pulley.position.set(0, 4.28, 1.65);
    frame.add(pulley);
    addOrePile(2.35, 2.2, 4);
  } else if (oreKind === 'copper') {
    frame.userData.frameKind = 'low_frame';
    const postGeo = new THREE.BoxGeometry(0.16, 1.7, 0.16);
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, lib.materials.wood);
      post.position.set(s * 0.95, 2.6, 1.65);
      frame.add(post);
    }
    const cross = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.15, 0.2),
      lib.materials.darkWood
    );
    cross.position.set(0, 3.42, 1.65);
    frame.add(cross);
    // The green patina slab over the entrance: copper's weathering, visible
    // from across the kingdom.
    const patina = new THREE.Mesh(
      new THREE.BoxGeometry(2.3, 0.12, 1.0),
      lib.materials.turquoise
    );
    patina.position.set(0, 2.52, 1.7);
    frame.add(patina);
    addOrePile(2.35, 2.2, 3);
  } else if (oreKind === 'gold') {
    frame.userData.frameKind = 'twin_frame';
    const beamGeo = new THREE.BoxGeometry(0.18, 3.3, 0.18);
    for (const s of [-1, 1]) {
      const beam = new THREE.Mesh(beamGeo, lib.materials.darkWood);
      beam.position.set(s * 0.5, 3.35, 1.65);
      beam.rotation.z = s * -0.3;
      frame.add(beam);
    }
    for (const cy of [3.3, 4.15]) {
      const cross = new THREE.Mesh(
        new THREE.BoxGeometry(1.7, 0.14, 0.14),
        lib.materials.wood
      );
      cross.position.set(0, cy, 1.65);
      frame.add(cross);
    }
    // A lit lantern post guards the gold: the only mine with a lamp.
    const lampPost = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.07, 1.9, 6),
      lib.materials.darkWood
    );
    lampPost.position.set(2.55, 0.95, 2.35);
    frame.add(lampPost);
    const lamp = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.28, 0.24),
      lib.materials.warmWindow
    );
    lamp.position.set(2.55, 1.98, 2.35);
    frame.add(lamp);
    addOrePile(2.3, 1.15, 5);
  } else {
    frame.userData.frameKind = 'crystal_pit';
    // No headframe at all: an open crystal pit is the gem mine's shape.
    const crystalGeo = new THREE.OctahedronGeometry(0.5, 0);
    const crystals: Array<[number, number, number, number]> = [
      [2.2, 0.62, 2.3, 1.5],
      [2.65, 0.45, 2.0, 1.0],
      [1.8, 0.4, 2.65, 0.85],
    ];
    for (const [cx, cy, cz, cs] of crystals) {
      const crystal = new THREE.Mesh(crystalGeo, lib.materials.gemCrystal);
      crystal.position.set(cx, cy, cz);
      crystal.scale.set(1, cs, 1);
      frame.add(crystal);
    }
    const rockGeo = new THREE.DodecahedronGeometry(0.34, 0);
    for (let i = 0; i < 5; i++) {
      const rock = new THREE.Mesh(rockGeo, lib.materials.stone);
      const a = (i / 5) * Math.PI * 2;
      rock.position.set(2.22 + Math.cos(a) * 0.85, 0.25, 2.3 + Math.sin(a) * 0.85);
      frame.add(rock);
    }
    // Sorting table with small crystals awaiting the jeweler.
    const table = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.08, 0.6),
      lib.materials.wood
    );
    table.position.set(-2.2, 0.56, 2.2);
    frame.add(table);
    const smallCrystalGeo = new THREE.OctahedronGeometry(0.13, 0);
    for (let i = 0; i < 3; i++) {
      const sc = new THREE.Mesh(smallCrystalGeo, lib.materials.gemCrystal);
      sc.position.set(-2.55 + i * 0.35, 0.7, 2.2);
      frame.add(sc);
    }
  }
  g.add(frame);

  addFunctionalSign(
    g,
    lib,
    oreKind === 'iron'
      ? 'pick_iron'
      : oreKind === 'copper'
        ? 'pick_copper'
        : oreKind === 'gold'
          ? 'pick_gold'
          : 'pick_gem',
    // The gem pit's rock ring crowds the right corner; its sign stands left.
    oreKind === 'gem' ? -2.85 : 2.85,
    3.1
  );
  enableShadows(g);
  return g;
}

function buildOilWell(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();

  const pad = new THREE.Mesh(lib.geometries.roundedFullPlot, lib.materials.stone);
  g.add(pad);

  // Wooden derrick legs (4 angled beams)
  const legGeo = new THREE.BoxGeometry(0.24, 5.2, 0.24);
  const corners: Array<[number, number, number, number]> = [
    [-1.1, -1.1, 0.16, -0.16],
    [1.1, -1.1, -0.16, -0.16],
    [-1.1, 1.1, 0.16, 0.16],
    [1.1, 1.1, -0.16, 0.16],
  ];
  for (const [lx, lz, rz, rx] of corners) {
    const leg = new THREE.Mesh(legGeo, lib.materials.darkWood);
    leg.position.set(lx, 2.65, lz);
    leg.rotation.set(rx, 0, rz);
    g.add(leg);
  }

  const topCap = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.35, 1.1),
    lib.materials.ironOre
  );
  topCap.position.y = 5.1;
  g.add(topCap);

  // Oil storage barrels
  for (let i = 0; i < 3; i++) {
    const tank = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.55, 1.15, 10),
      lib.materials.oilDark
    );
    tank.position.set(-2.4 + i * 1.2, 0.85, 2.55);
    g.add(tank);
  }

  enableShadows(g);
  return g;
}

function buildWarehouseBldg(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();

  const base = new THREE.Mesh(
    new THREE.BoxGeometry(7.2, 0.35, 6.2),
    lib.materials.stone
  );
  base.position.y = 0.18;
  g.add(base);

  const hall = new THREE.Mesh(
    new THREE.BoxGeometry(6.4, 2.8, 5.2),
    lib.materials.wood
  );
  hall.position.y = 1.75;
  g.add(hall);

  const roof = new THREE.Mesh(
    createPrismRoofGeometry(7.0, 1.85, 5.8),
    lib.materials.terracotta
  );
  roof.position.y = 3.12;
  g.add(roof);

  const door = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 2.0, 0.2),
    lib.materials.darkWood
  );
  door.position.set(0, 1.35, 2.62);
  g.add(door);

  addSmallProps(g, lib, 'crates');
  addSmallProps(g, lib, 'sacks');
  enableShadows(g);
  return g;
}

function buildWorkshop(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();

  const base = new THREE.Mesh(
    new THREE.BoxGeometry(7.0, 0.32, 6.4),
    lib.materials.stone
  );
  base.position.y = 0.16;
  g.add(base);

  const hall = new THREE.Mesh(
    new THREE.BoxGeometry(5.4, 2.7, 4.4),
    lib.materials.plaster
  );
  hall.position.set(-0.6, 1.65, -0.5);
  g.add(hall);

  const roof = new THREE.Mesh(
    createPrismRoofGeometry(5.9, 1.6, 4.9),
    lib.materials.terracotta
  );
  roof.position.set(-0.6, 3.0, -0.5);
  g.add(roof);

  // Tall stone forge chimney
  const chimney = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 4.6, 1.1),
    lib.materials.stone
  );
  chimney.position.set(2.4, 2.5, -1.5);
  g.add(chimney);

  // Work yard anvil/bench
  const bench = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.85, 1.0),
    lib.materials.wood
  );
  bench.position.set(1.6, 0.72, 1.7);
  g.add(bench);

  addSmallProps(g, lib, 'crates');
  enableShadows(g);
  return g;
}

function buildJeweler(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 2.35, 2.8),
    lib.materials.marble
  );
  body.position.y = 1.18;
  g.add(body);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1.15, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
    lib.materials.goldAccent
  );
  dome.position.y = 2.35;
  g.add(dome);

  const gemDisplay = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.42, 0),
    lib.materials.gemCrystal
  );
  gemDisplay.position.set(0, 1.25, 1.55);
  g.add(gemDisplay);

  enableShadows(g);
  return g;
}

function buildGrandMarket(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();

  const plaza = new THREE.Mesh(
    new THREE.BoxGeometry(8.2, 0.28, 8.2),
    lib.materials.stone
  );
  plaza.position.y = 0.14;
  g.add(plaza);

  // Central stone archway pavilion
  const arch = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 2.8, 3.4),
    lib.materials.marble
  );
  arch.position.y = 1.65;
  g.add(arch);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1.5, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
    lib.materials.terracotta
  );
  dome.position.y = 3.05;
  g.add(dome);

  // 4 surrounding merchant stalls with striped awnings
  const corners: Array<[number, number]> = [
    [-2.5, -2.5],
    [2.5, -2.5],
    [-2.5, 2.5],
    [2.5, 2.5],
  ];
  for (const [cx, cz] of corners) {
    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.22, 2.2),
      lib.materials.awning
    );
    canopy.position.set(cx, 1.85, cz);
    g.add(canopy);

    const stall = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 0.85, 1.8),
      lib.materials.wood
    );
    stall.position.set(cx, 0.68, cz);
    g.add(stall);
  }

  addSmallProps(g, lib, 'cart');
  enableShadows(g);
  return g;
}

function buildTradeOffice(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(3.3, 3.1, 3.0),
    lib.materials.plaster
  );
  body.position.y = 1.55;
  g.add(body);

  const trim = new THREE.Mesh(
    new THREE.BoxGeometry(3.55, 0.32, 3.25),
    lib.materials.stone
  );
  trim.position.y = 3.15;
  g.add(trim);

  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(0.85, 1.4),
    lib.materials.bannerTeal
  );
  banner.position.set(0, 2.1, 1.54);
  g.add(banner);

  enableShadows(g);
  return g;
}

// WP4: Mosque (white marble stone + grand dome + minaret + gold crescent finial)
function buildMosque(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();

  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(8.0, 0.42, 8.0),
    lib.materials.stone
  );
  plinth.position.y = 0.21;
  g.add(plinth);

  const hall = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 3.1, 5.4),
    lib.materials.marble
  );
  hall.position.set(-0.4, 1.95, 0.2);
  g.add(hall);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(2.15, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
    lib.materials.marble
  );
  dome.position.set(-0.4, 3.45, 0.2);
  g.add(dome);

  // Gold crescent finial atop main dome
  const spire = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.08, 0.9, 6),
    lib.materials.goldAccent
  );
  spire.position.set(-0.4, 5.95, 0.2);
  g.add(spire);

  const crescent = new THREE.Mesh(
    new THREE.TorusGeometry(0.32, 0.07, 6, 14, Math.PI * 1.45),
    lib.materials.goldAccent
  );
  crescent.position.set(-0.4, 6.55, 0.2);
  crescent.rotation.z = 0.55;
  g.add(crescent);

  // Tall slender minaret tower
  const minaret = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.72, 6.2, 10),
    lib.materials.marble
  );
  minaret.position.set(2.9, 3.4, -2.5);
  g.add(minaret);

  const balcony = new THREE.Mesh(
    new THREE.CylinderGeometry(0.88, 0.75, 0.35, 10),
    lib.materials.stone
  );
  balcony.position.set(2.9, 5.2, -2.5);
  g.add(balcony);

  const minaretCap = new THREE.Mesh(
    new THREE.ConeGeometry(0.6, 1.45, 10),
    lib.materials.goldAccent
  );
  minaretCap.position.set(2.9, 7.1, -2.5);
  g.add(minaretCap);

  enableShadows(g);
  return g;
}

function buildTheater(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();

  const stage = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 0.55, 2.2),
    lib.materials.wood
  );
  stage.position.set(0, 0.28, -2.5);
  g.add(stage);

  // Stage backdrop colonnade
  const backdrop = new THREE.Mesh(
    new THREE.BoxGeometry(6.6, 2.8, 0.65),
    lib.materials.marble
  );
  backdrop.position.set(0, 1.85, -3.35);
  g.add(backdrop);

  const cornice = new THREE.Mesh(
    new THREE.BoxGeometry(7.0, 0.45, 1.0),
    lib.materials.terracotta
  );
  cornice.position.set(0, 3.35, -3.35);
  g.add(cornice);

  // Semi-circular stone amphitheater tiers
  for (let tier = 0; tier < 3; tier++) {
    const r = 2.0 + tier * 1.1;
    const arc = new THREE.Mesh(
      new THREE.CylinderGeometry(r, r + 0.3, 0.55 + tier * 0.48, 16, 1, false, 0, Math.PI),
      lib.materials.stone
    );
    arc.position.set(0, (0.55 + tier * 0.48) / 2, -0.5);
    g.add(arc);
  }

  enableShadows(g);
  return g;
}

function buildGarden(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();

  const lawn = new THREE.Mesh(
    new THREE.CylinderGeometry(2.1, 2.2, 0.18, 14),
    lib.materials.pastureGrass
  );
  lawn.position.y = 0.09;
  g.add(lawn);

  // Central marble fountain disc
  const basin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.75, 0.85, 0.35, 12),
    lib.materials.marble
  );
  basin.position.y = 0.32;
  g.add(basin);

  const water = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.62, 0.06, 12),
    lib.materials.wellWater
  );
  water.position.y = 0.5;
  g.add(water);

  // 2 miniature palms + wooden benches
  for (const [px, pz] of [[-1.3, -1.0], [1.3, -0.9]]) {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.18, 2.2, 6),
      lib.materials.wood
    );
    trunk.position.set(px, 1.2, pz);
    g.add(trunk);

    const crown = new THREE.Mesh(
      new THREE.ConeGeometry(1.1, 0.7, 6),
      lib.materials.foliageMain
    );
    crown.position.set(px, 2.45, pz);
    g.add(crown);
  }

  const bench = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.32, 0.38),
    lib.materials.wood
  );
  bench.position.set(0, 0.34, 1.45);
  g.add(bench);

  enableShadows(g);
  return g;
}

/**
 * V5 Prompt 11: the cemetery PLOT — a quiet walled ground in the Islamic
 * manner (plan §23): low stone perimeter, an arched gate on the south
 * side, gravel paths in a cross, trees in the corners, one stone water
 * basin. It deliberately contains NO headstones: the stones are rendered
 * by CemeteryVisualsManager from the real grave records (slot-for-slot
 * via graveSlotLocalOffset), so the world can never show a grave that
 * does not exist — nor hide one that does.
 */
function buildCemetery(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();

  // Gravel ground inside the walls
  const ground = new THREE.Mesh(
    new THREE.BoxGeometry(7.4, 0.14, 7.4),
    lib.materials.forestSoil
  );
  ground.position.y = 0.07;
  g.add(ground);

  // Cross paths of packed earth (visitors walk these, not the graves)
  const pathNS = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.18, 7.4),
    lib.materials.packedEarth
  );
  pathNS.position.y = 0.09;
  g.add(pathNS);
  const pathEW = new THREE.Mesh(
    new THREE.BoxGeometry(7.4, 0.18, 1.1),
    lib.materials.packedEarth
  );
  pathEW.position.y = 0.09;
  g.add(pathEW);

  // Low stone perimeter wall (height 0.85), gate gap on the south side
  const wallMat = lib.materials.stone;
  const mkWall = (w: number, d: number, x: number, z: number) => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 0.85, d), wallMat);
    wall.position.set(x, 0.43, z);
    g.add(wall);
    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(w === 0.35 ? 0.5 : w, 0.12, d === 0.35 ? 0.5 : d),
      lib.materials.marble
    );
    cap.position.set(x, 0.92, z);
    g.add(cap);
  };
  mkWall(7.4, 0.35, 0, -3.7); // north
  mkWall(0.35, 7.4, -3.7, 0); // west
  mkWall(0.35, 7.4, 3.7, 0); // east
  mkWall(2.9, 0.35, -2.25, 3.7); // south-west of the gate
  mkWall(2.9, 0.35, 2.25, 3.7); // south-east of the gate

  // Gate: two posts + a beam architrave (simple, dignified)
  for (const gx of [-0.8, 0.8]) {
    const post = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 1.7, 0.42),
      wallMat
    );
    post.position.set(gx, 0.85, 3.7);
    g.add(post);
  }
  const beam = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 0.3, 0.5),
    lib.materials.marble
  );
  beam.position.set(0, 1.85, 3.7);
  g.add(beam);

  // Corner trees — shade for the visitors, no ornament excess
  for (const [tx, tz] of [
    [-3.1, -3.1],
    [3.1, -3.1],
    [-3.1, 3.0],
  ]) {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.15, 1.6, 6),
      lib.materials.wood
    );
    trunk.position.set(tx, 0.8, tz);
    g.add(trunk);
    const crown = new THREE.Mesh(
      new THREE.ConeGeometry(0.95, 1.5, 7),
      lib.materials.foliageDark
    );
    crown.position.set(tx, 2.2, tz);
    g.add(crown);
  }

  // Stone water basin by the gate (for washing before prayer for the dead)
  const basin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.5, 0.6, 0.4, 10),
    lib.materials.marble
  );
  basin.position.set(1.6, 0.2, 3.0);
  g.add(basin);
  const basinWater = new THREE.Mesh(
    new THREE.CylinderGeometry(0.4, 0.4, 0.05, 10),
    lib.materials.wellWater
  );
  basinWater.position.set(1.6, 0.42, 3.0);
  g.add(basinWater);

  enableShadows(g);
  return g;
}

function buildClinic(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 2.35, 2.9),
    lib.materials.marble
  );
  body.position.y = 1.18;
  g.add(body);

  const roof = new THREE.Mesh(
    createPrismRoofGeometry(3.5, 1.2, 3.2),
    lib.materials.terracotta
  );
  roof.position.y = 2.35;
  g.add(roof);

  // Emerald health emblem plaque
  const hBar = new THREE.Mesh(
    new THREE.BoxGeometry(0.75, 0.22, 0.14),
    lib.materials.clinicEmerald
  );
  hBar.position.set(0, 1.6, 1.48);
  g.add(hBar);
  const vBar = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.75, 0.14),
    lib.materials.clinicEmerald
  );
  vBar.position.set(0, 1.6, 1.48);
  g.add(vBar);

  enableShadows(g);
  return g;
}

function buildSchool(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();

  const base = new THREE.Mesh(
    new THREE.BoxGeometry(7.6, 0.34, 7.2),
    lib.materials.stone
  );
  base.position.y = 0.17;
  g.add(base);

  const mainHall = new THREE.Mesh(
    new THREE.BoxGeometry(6.4, 2.6, 3.2),
    lib.materials.plaster
  );
  mainHall.position.set(0, 1.62, -1.6);
  g.add(mainHall);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1.3, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
    lib.materials.terracotta
  );
  dome.position.set(0, 2.92, -1.6);
  g.add(dome);

  // Side study wings around open courtyard
  const wingGeo = new THREE.BoxGeometry(1.6, 1.9, 3.4);
  const wl = new THREE.Mesh(wingGeo, lib.materials.marble);
  wl.position.set(-2.5, 1.25, 1.4);
  g.add(wl);
  const wr = new THREE.Mesh(wingGeo, lib.materials.marble);
  wr.position.set(2.5, 1.25, 1.4);
  g.add(wr);

  enableShadows(g);
  return g;
}

// Chain Step 2 (chain plan element 0): the pasture's animal type is read
// from the animal's SHAPE, never from a label — cattle are larger, longer-
// legged and horned; sheep are smaller and carry a visibly woolly back.
function createAnimalMesh(lib: BuildingLibrary, isCow: boolean): THREE.Group {
  const animal = new THREE.Group();
  const coatMat = isCow ? lib.materials.cowBrown : lib.materials.sheepWhite;

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(isCow ? 1.7 : 1.4, isCow ? 1.3 : 1.1),
    lib.materials.blobShadow
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.04;
  animal.add(shadow);

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(isCow ? 1.25 : 0.86, isCow ? 0.68 : 0.52, isCow ? 0.66 : 0.5),
    coatMat
  );
  body.position.y = isCow ? 0.74 : 0.46;
  animal.add(body);

  if (isCow) {
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.38, 0.38),
      lib.materials.darkWood
    );
    head.position.set(0.78, 0.92, 0);
    animal.add(head);
    // Horns: the silhouette difference a player reads first.
    const hornGeo = new THREE.ConeGeometry(0.05, 0.26, 6);
    for (const s of [-1, 1]) {
      const horn = new THREE.Mesh(hornGeo, lib.materials.plaster);
      horn.position.set(0.72, 1.14, s * 0.2);
      horn.rotation.x = s * 0.7;
      animal.add(horn);
    }
    const tail = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.02, 0.55, 5),
      lib.materials.darkWood
    );
    tail.position.set(-0.68, 0.72, 0);
    tail.rotation.z = 0.25;
    animal.add(tail);
  } else {
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.36, 0.36),
      lib.materials.stone
    );
    head.position.set(0.5, 0.6, 0);
    animal.add(head);
    // Wool: three soft puffs along the back — a sheep reads woolly, not boxy.
    const woolGeo = new THREE.SphereGeometry(0.21, 7, 6);
    for (const [wx, wz] of [
      [-0.24, 0],
      [0.02, 0.1],
      [0.26, -0.06],
    ]) {
      const wool = new THREE.Mesh(woolGeo, lib.materials.sheepWhite);
      wool.position.set(wx, 0.74, wz);
      animal.add(wool);
    }
  }

  const legGeo = new THREE.BoxGeometry(0.14, isCow ? 0.46 : 0.32, 0.14);
  const legY = isCow ? 0.23 : 0.16;
  const legSpreadX = isCow ? 0.36 : 0.28;
  for (const [lx, lz] of [[-legSpreadX, -0.17], [legSpreadX, -0.17], [-legSpreadX, 0.17], [legSpreadX, 0.17]]) {
    const leg = new THREE.Mesh(legGeo, lib.materials.darkWood);
    leg.position.set(lx, legY, lz);
    animal.add(leg);
  }

  enableShadows(animal);
  return animal;
}

export type PastureAnimalType = 'sheep' | 'cattle';

function buildPasture(
  lib: BuildingLibrary,
  seed: number,
  animalType: PastureAnimalType = 'sheep'
): { group: THREE.Group; animals: PastureAnimal[] } {
  const g = new THREE.Group();

  const meadow = new THREE.Mesh(
    lib.geometries.roundedPasturePlot,
    lib.materials.pastureGrass
  );
  meadow.receiveShadow = true;
  meadow.castShadow = true;
  g.add(meadow);

  const postGeo = new THREE.BoxGeometry(0.22, 0.9, 0.22);
  const span = 3.7;
  const postCoords: Array<[number, number]> = [
    [-span, -span],
    [0, -span],
    [span, -span],
    [span, 0],
    [span, span],
    [0, span],
    [-span, span],
    [-span, 0],
  ];
  for (const [px, pz] of postCoords) {
    const post = new THREE.Mesh(postGeo, lib.materials.wood);
    post.position.set(px, 0.65, pz);
    g.add(post);
  }

  const railH = new THREE.BoxGeometry(span * 2, 0.12, 0.12);
  const railV = new THREE.BoxGeometry(0.12, 0.12, span * 2);
  for (const ry of [0.56, 0.88]) {
    const n = new THREE.Mesh(railH, lib.materials.wood);
    n.position.set(0, ry, -span);
    g.add(n);
    const e = new THREE.Mesh(railV, lib.materials.wood);
    e.position.set(span, ry, 0);
    g.add(e);
    const w = new THREE.Mesh(railV, lib.materials.wood);
    w.position.set(-span, ry, 0);
    g.add(w);
  }

  // A water trough by the fence — both herds drink, and it anchors the eye.
  const trough = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 0.3, 0.5),
    lib.materials.darkWood
  );
  trough.position.set(2.45, 0.4, 2.3);
  g.add(trough);
  const troughWater = new THREE.Mesh(
    new THREE.BoxGeometry(1.12, 0.05, 0.34),
    lib.materials.wellWater
  );
  troughWater.position.set(2.45, 0.56, 2.3);
  g.add(troughWater);

  // Chain plan element 0: ONE herd of ONE type — the old mixed herd (one
  // cow among sheep) made the pasture's output unreadable. Existing saves
  // migrate to sheep (the plan's rule), which is this builder's default.
  const isCow = animalType === 'cattle';
  const animals: PastureAnimal[] = [];
  for (let i = 0; i < 3; i++) {
    const mesh = createAnimalMesh(lib, isCow);
    const startX = (hash2D(seed * 13 + i, 4.2) - 0.5) * 4.2;
    const startZ = (hash2D(seed * 29 + i, 8.7) - 0.5) * 4.2;
    mesh.position.set(startX, 0.24, startZ);
    g.add(mesh);

    animals.push({
      mesh,
      x: startX,
      z: startZ,
      targetX: (hash2D(seed * 41 + i, 2.1) - 0.5) * 4.4,
      targetZ: (hash2D(seed * 53 + i, 6.4) - 0.5) * 4.4,
      speed: 0.55 + hash2D(seed + i, 11.3) * 0.35,
      pauseTimer: hash2D(seed + i, 19.1) * 2.5,
    });
  }

  enableShadows(g);
  return { group: g, animals };
}

function buildHotel(lib: BuildingLibrary): THREE.Group {
  const g = new THREE.Group();

  // Elevated stone plinth + grand south entrance steps
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 0.36, 5.6),
    lib.materials.stone
  );
  plinth.position.set(0, 0.18, -0.1);
  g.add(plinth);

  const steps = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.22, 0.9),
    lib.materials.marble
  );
  steps.position.set(0, 0.11, 2.95);
  g.add(steps);

  // Two-storey main hotel block (warm limestone/marble facade)
  const mainBlock = new THREE.Mesh(
    new THREE.BoxGeometry(5.8, 4.1, 4.4),
    lib.materials.marble
  );
  mainBlock.position.set(0, 2.41, -0.1);
  g.add(mainBlock);

  // Mid-storey cornice belt + roof cornice trim
  const beltGeo = new THREE.BoxGeometry(6.08, 0.22, 4.68);
  const midBelt = new THREE.Mesh(beltGeo, lib.materials.stone);
  midBelt.position.set(0, 2.38, -0.1);
  g.add(midBelt);

  const topBelt = new THREE.Mesh(beltGeo, lib.materials.stone);
  topBelt.position.set(0, 4.42, -0.1);
  g.add(topBelt);

  // Flat roof terrace with perimeter parapet rails + terrace shade canopy
  const terraceFloor = new THREE.Mesh(
    new THREE.BoxGeometry(5.5, 0.12, 4.1),
    lib.materials.terracotta
  );
  terraceFloor.position.set(0, 4.54, -0.1);
  g.add(terraceFloor);

  const paraH = new THREE.BoxGeometry(5.88, 0.42, 0.22);
  const paraV = new THREE.BoxGeometry(0.22, 0.42, 4.48);
  const paraN = new THREE.Mesh(paraH, lib.materials.plaster);
  paraN.position.set(0, 4.72, -2.2);
  g.add(paraN);
  const paraS = new THREE.Mesh(paraH, lib.materials.plaster);
  paraS.position.set(0, 4.72, 2.0);
  g.add(paraS);
  const paraW = new THREE.Mesh(paraV, lib.materials.plaster);
  paraW.position.set(-2.83, 4.72, -0.1);
  g.add(paraW);
  const paraE = new THREE.Mesh(paraV, lib.materials.plaster);
  paraE.position.set(2.83, 4.72, -0.1);
  g.add(paraE);

  // Rooftop lounge pergola (adds unmistakable hotel terrace silhouette)
  const pergolaPostGeo = new THREE.BoxGeometry(0.14, 1.0, 0.14);
  for (const [px, pz] of [
    [-1.4, -1.3],
    [1.4, -1.3],
    [-1.4, 0.5],
    [1.4, 0.5],
  ]) {
    const p = new THREE.Mesh(pergolaPostGeo, lib.materials.darkWood);
    p.position.set(px, 5.05, pz);
    g.add(p);
  }
  const pergolaRoof = new THREE.Mesh(
    new THREE.BoxGeometry(3.15, 0.1, 2.05),
    lib.materials.wood
  );
  pergolaRoof.position.set(0, 5.56, -0.4);
  g.add(pergolaRoof);

  // Double entrance doorway on south facade
  const doorFrame = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, 1.85, 0.22),
    lib.materials.darkWood
  );
  doorFrame.position.set(0, 1.28, 2.12);
  g.add(doorFrame);

  const doorGlass = new THREE.Mesh(
    new THREE.BoxGeometry(1.25, 1.45, 0.26),
    lib.materials.warmWindow
  );
  doorGlass.position.set(0, 1.26, 2.13);
  g.add(doorGlass);

  // Striped entrance awning + 2 supporting columns
  const awningMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2.65, 0.12, 1.45),
    lib.materials.awning
  );
  awningMesh.position.set(0, 2.26, 2.74);
  awningMesh.rotation.x = 0.22;
  g.add(awningMesh);

  const awningPostGeo = new THREE.CylinderGeometry(0.07, 0.08, 1.98, 8);
  for (const ax of [-1.12, 1.12]) {
    const post = new THREE.Mesh(awningPostGeo, lib.materials.goldAccent);
    post.position.set(ax, 1.25, 3.22);
    g.add(post);
  }

  // Rooftop front hotel sign board (dark wood board + gold frame & crest bar)
  const signPostGeo = new THREE.BoxGeometry(0.14, 0.55, 0.14);
  for (const sx of [-1.0, 1.0]) {
    const sp = new THREE.Mesh(signPostGeo, lib.materials.darkWood);
    sp.position.set(sx, 5.08, 1.98);
    g.add(sp);
  }
  const signBoard = new THREE.Mesh(
    new THREE.BoxGeometry(2.7, 0.72, 0.16),
    lib.materials.bannerTeal
  );
  signBoard.position.set(0, 5.5, 1.98);
  g.add(signBoard);

  const signGoldFrame = new THREE.Mesh(
    new THREE.BoxGeometry(2.82, 0.12, 0.2),
    lib.materials.goldAccent
  );
  signGoldFrame.position.set(0, 5.86, 1.98);
  g.add(signGoldFrame);

  const signPlaque = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 0.26, 0.2),
    lib.materials.goldAccent
  );
  signPlaque.position.set(0, 5.5, 1.99);
  g.add(signPlaque);

  // Warm glowing guestroom windows (4 upper south, 2 lower lobby south, 2+2 side windows)
  const winFrameGeo = new THREE.BoxGeometry(0.84, 0.96, 0.14);
  const winPaneGeo = new THREE.BoxGeometry(0.66, 0.76, 0.18);

  const addFrontWindow = (wx: number, wy: number) => {
    const f = new THREE.Mesh(winFrameGeo, lib.materials.darkWood);
    f.position.set(wx, wy, 2.11);
    g.add(f);
    const p = new THREE.Mesh(winPaneGeo, lib.materials.warmWindow);
    p.position.set(wx, wy, 2.12);
    g.add(p);
  };
  // Upper floor (4 lit windows)
  for (const wx of [-2.05, -0.7, 0.7, 2.05]) {
    addFrontWindow(wx, 3.42);
  }
  // Ground lobby flanking entrance (2 lit windows)
  for (const wx of [-1.95, 1.95]) {
    addFrontWindow(wx, 1.4);
  }

  // East & West side lit windows
  const sideFrameGeo = new THREE.BoxGeometry(0.14, 0.9, 0.8);
  const sidePaneGeo = new THREE.BoxGeometry(0.18, 0.72, 0.62);
  for (const side of [-1, 1]) {
    for (const wz of [-1.1, 0.9]) {
      for (const wy of [1.4, 3.42]) {
        const f = new THREE.Mesh(sideFrameGeo, lib.materials.darkWood);
        f.position.set(side * 2.91, wy, wz);
        g.add(f);
        const p = new THREE.Mesh(sidePaneGeo, lib.materials.warmWindow);
        p.position.set(side * 2.92, wy, wz);
        g.add(p);
      }
    }
  }

  // Potted entrance planters flanking steps
  const potGeo = new THREE.CylinderGeometry(0.28, 0.2, 0.42, 8);
  const bushGeo = new THREE.DodecahedronGeometry(0.36, 0);
  for (const ux of [-1.7, 1.7]) {
    const pot = new THREE.Mesh(potGeo, lib.materials.terracotta);
    pot.position.set(ux, 0.42, 2.95);
    g.add(pot);
    const bush = new THREE.Mesh(bushGeo, lib.materials.foliageMain);
    bush.position.set(ux, 0.82, 2.95);
    g.add(bush);
  }

  enableShadows(g);
  return g;
}

export const BUILDING_MODEL_THEMES: ReadonlySet<ThemeId> = new Set<ThemeId>([
  'palace',
  'house',
  'well',
  'shop',
  'bakery',
  'restaurant',
  'cafe',
  'wheat_farm',
  'farm',
  'cotton_farm',
  'weaver',
  'clothing_factory',
  'clothing_shop',
  'orchard',
  'forest',
  'quarry',
  'iron_mine',
  'copper_mine',
  'gold_mine',
  'gem_mine',
  'oil_well',
  'warehouse_bldg',
  'workshop',
  'jeweler',
  'grand_market',
  'trade_office',
  'hotel',
  'mosque',
  'theater',
  'garden',
  'clinic',
  'school',
  'cemetery',
  'pasture',
  'sea', // Rendered by terrain water mesh in WorldEngine
]);

export function createBuildingVisual(
  lib: BuildingLibrary,
  key: string,
  cubeId: number,
  slot: 0 | 1,
  themeId: ThemeId,
  animateRise: boolean,
  packageId: PackageId = 'base',
  options?: { pastureAnimal?: PastureAnimalType }
): BuildingVisualHandle {
  const footprint = THEMES[themeId].footprint;
  const root = new THREE.Group();

  // WP1 Grounding: packed-earth foundation patch + fake AO blob shadow disc under every building
  const foundation = new THREE.Mesh(
    footprint === 'full' ? lib.geometries.foundationFull : lib.geometries.foundationHalf,
    lib.materials.packedEarth
  );
  foundation.position.y = 0.03;
  root.add(foundation);

  const blobShadow = new THREE.Mesh(
    footprint === 'full' ? lib.geometries.shadowFull : lib.geometries.shadowHalf,
    lib.materials.blobShadow
  );
  blobShadow.position.y = 0.05;
  root.add(blobShadow);

  let bodyGroup = new THREE.Group();
  let farmCropsMesh: THREE.InstancedMesh | null = null;
  let farmCropOffsets: Array<{ x: number; z: number; rot: number; baseScale: number }> = [];
  let animals: PastureAnimal[] = [];
  let shelfGroup: THREE.Group | null = null;
  let clothWaves: ClothWave[] = [];
  let nightGlowMaterials: THREE.MeshStandardMaterial[] = [];
  let lightRayFx: LightRayFx | null = null;

  const seed = cubeId * 13 + slot * 7 + 1;

  switch (themeId) {
    case 'palace': {
      const built =
        packageId === 'pharaonic' ? buildPalacePharaonic(lib) : buildPalace(lib);
      bodyGroup = built.group;
      clothWaves = built.clothWaves;
      nightGlowMaterials = built.nightGlowMaterials;
      lightRayFx = built.lightRayFx;
      break;
    }
    case 'house':
      bodyGroup =
        packageId === 'pharaonic'
          ? buildHousePharaonic(lib, seed)
          : buildHouse(lib, seed);
      break;
    case 'well':
      bodyGroup = buildWell(lib);
      break;
    case 'shop':
      bodyGroup = packageId === 'pharaonic' ? buildShopPharaonic(lib) : buildShop(lib);
      shelfGroup = (bodyGroup.getObjectByName('shelfUnit') as THREE.Group | undefined) ?? null;
      break;
    case 'bakery':
      bodyGroup = buildBakery(lib);
      shelfGroup = (bodyGroup.getObjectByName('shelfUnit') as THREE.Group | undefined) ?? null;
      break;
    case 'mill':
      bodyGroup = buildMill(lib);
      break;
    case 'restaurant':
      bodyGroup = buildRestaurantOrCafe(lib, true);
      break;
    case 'cafe':
      bodyGroup = buildRestaurantOrCafe(lib, false);
      break;
    case 'wheat_farm': {
      const built = buildCropFarm(lib, true);
      bodyGroup = built.group;
      farmCropsMesh = built.cropsMesh;
      farmCropOffsets = built.offsets;
      break;
    }
    case 'farm': {
      const built = buildCropFarm(lib, false);
      bodyGroup = built.group;
      farmCropsMesh = built.cropsMesh;
      farmCropOffsets = built.offsets;
      break;
    }
    case 'cotton_farm': {
      const built = buildCottonFarm(lib);
      bodyGroup = built.group;
      farmCropsMesh = built.cropsMesh;
      farmCropOffsets = built.offsets;
      break;
    }
    case 'weaver':
      bodyGroup = buildWeaver(lib);
      break;
    case 'clothing_factory':
      bodyGroup = buildClothingFactory(lib);
      break;
    // Chain Step 3 wiring (chain-plan elements 5–6): the five chain
    // themes dispatch to their Step-2 models. Before this wiring they
    // fell through to the default house — a tannery that LOOKS like a
    // house is a lying building, and the graphics harness could not
    // catch it because it called createChainBuildingVisual directly.
    case 'blacksmith':
    case 'carpenter':
    case 'tannery':
    case 'shoe_workshop': {
      const built = createChainBuildingVisual(lib, themeId);
      bodyGroup = built.group;
      break;
    }
    case 'flax_farm': {
      const built = createChainBuildingVisual(lib, 'flax_farm');
      bodyGroup = built.group;
      farmCropsMesh = built.cropsMesh;
      farmCropOffsets = built.cropOffsets;
      break;
    }
    case 'clothing_shop':
      bodyGroup = buildClothingShop(lib);
      break;
    case 'orchard':
      bodyGroup = buildOrchard(lib);
      break;
    case 'forest':
      bodyGroup = buildForest(lib, seed);
      break;
    case 'quarry':
      bodyGroup = buildQuarry(lib);
      break;
    case 'iron_mine':
      bodyGroup = buildMine(lib, 'iron');
      break;
    case 'copper_mine':
      bodyGroup = buildMine(lib, 'copper');
      break;
    case 'gold_mine':
      bodyGroup = buildMine(lib, 'gold');
      break;
    case 'gem_mine':
      bodyGroup = buildMine(lib, 'gem');
      break;
    case 'oil_well':
      bodyGroup = buildOilWell(lib);
      break;
    case 'warehouse_bldg':
      bodyGroup = buildWarehouseBldg(lib);
      break;
    case 'workshop':
      bodyGroup = buildWorkshop(lib);
      break;
    case 'jeweler':
      bodyGroup = buildJeweler(lib);
      break;
    case 'grand_market':
      bodyGroup =
        packageId === 'pharaonic'
          ? buildGrandMarketPharaonic(lib)
          : buildGrandMarket(lib);
      break;
    case 'trade_office':
      bodyGroup = buildTradeOffice(lib);
      break;
    case 'hotel':
      bodyGroup = buildHotel(lib);
      break;
    case 'mosque':
      bodyGroup = packageId === 'pharaonic' ? buildMosquePharaonic(lib) : buildMosque(lib);
      break;
    case 'theater':
      bodyGroup = buildTheater(lib);
      break;
    case 'garden':
      bodyGroup = buildGarden(lib);
      break;
    case 'clinic':
      bodyGroup = buildClinic(lib);
      break;
    case 'school':
      bodyGroup = buildSchool(lib);
      break;
    case 'cemetery':
      bodyGroup = buildCemetery(lib);
      break;
    case 'pasture': {
      const built = buildPasture(lib, seed, options?.pastureAnimal ?? 'sheep');
      bodyGroup = built.group;
      animals = built.animals;
      break;
    }
    default:
      bodyGroup = buildHouse(lib, seed);
      break;
  }

  root.add(bodyGroup);

  // Diegetic ground progress ring for non-farm, non-sea cycle producers
  let progressTrackMesh: THREE.Mesh | null = null;
  let progressArcMesh: THREE.Mesh | null = null;
  const usesGroundRing =
    themeId === 'well' ||
    themeId === 'orchard' ||
    themeId === 'pasture' ||
    themeId === 'bakery' ||
    themeId === 'restaurant' ||
    themeId === 'cafe' ||
    themeId === 'forest' ||
    themeId === 'quarry' ||
    themeId === 'iron_mine' ||
    themeId === 'copper_mine' ||
    themeId === 'gold_mine' ||
    themeId === 'gem_mine' ||
    themeId === 'oil_well' ||
    themeId === 'workshop' ||
    themeId === 'weaver' ||
    themeId === 'clothing_factory' ||
    // Chain Step 3: the four chain craft workshops run real cycles, so
    // they carry the same truthful ground progress ring (the flax farm
    // is a farm — its crops mesh carries its progress instead).
    themeId === 'tannery' ||
    themeId === 'shoe_workshop' ||
    themeId === 'blacksmith' ||
    themeId === 'carpenter' ||
    themeId === 'jeweler' ||
    themeId === 'shop' ||
    themeId === 'hotel';

  if (usesGroundRing) {
    const innerR = footprint === 'half' ? 2.15 : 4.55;
    const outerR = footprint === 'half' ? 2.4 : 4.82;

    const trackGeo = new THREE.RingGeometry(innerR, outerR, 36);
    trackGeo.rotateX(-Math.PI / 2);
    progressTrackMesh = new THREE.Mesh(trackGeo, lib.materials.ringTrack);
    progressTrackMesh.position.y = 0.08;
    root.add(progressTrackMesh);

    const arcGeo = new THREE.RingGeometry(innerR, outerR, 36, 1, 0, 0.01);
    arcGeo.rotateX(-Math.PI / 2);
    progressArcMesh = new THREE.Mesh(arcGeo, lib.materials.goldRing);
    progressArcMesh.position.y = 0.1;
    root.add(progressArcMesh);
  }

  return {
    key,
    cubeId,
    slot,
    themeId,
    packageId,
    root,
    bodyGroup,
    riseAge: animateRise ? 0 : 1,
    isUnstaffedVisual: false,
    unstaffedSprite: null,
    progressArcMesh,
    progressTrackMesh,
    lastProgressBucket: -1,
    farmCropsMesh,
    farmCropOffsets,
    animals,
    shelfGroup,
    clonedMaterials: [],
    clothWaves,
    nightGlowMaterials,
    lightRayFx,
  };
}

const _dummy = new THREE.Object3D();

export function updateFarmCropGrowth(handle: BuildingVisualHandle, progressRatio: number): void {
  if (!handle.farmCropsMesh) return;
  const growth = 0.18 + Math.max(0, Math.min(1, progressRatio)) * 0.92;
  const offsets = handle.farmCropOffsets;
  for (let i = 0; i < offsets.length; i++) {
    const o = offsets[i];
    _dummy.position.set(o.x, 0.3, o.z);
    _dummy.rotation.set(0, o.rot, 0);
    _dummy.scale.set(
      o.baseScale * (0.55 + 0.45 * growth),
      o.baseScale * growth,
      o.baseScale * (0.55 + 0.45 * growth)
    );
    _dummy.updateMatrix();
    handle.farmCropsMesh.setMatrixAt(i, _dummy.matrix);
  }
  handle.farmCropsMesh.instanceMatrix.needsUpdate = true;
}

export function updateProgressRing(
  handle: BuildingVisualHandle,
  progressRatio: number
): void {
  if (!handle.progressArcMesh) return;
  const footprint = THEMES[handle.themeId].footprint;
  const clamped = Math.max(0, Math.min(1, progressRatio));
  const bucket = Math.round(clamped * 36);
  if (bucket === handle.lastProgressBucket) return;
  handle.lastProgressBucket = bucket;

  const innerR = footprint === 'half' ? 2.15 : 4.55;
  const outerR = footprint === 'half' ? 2.4 : 4.82;
  const thetaLength = Math.max(0.02, (bucket / 36) * Math.PI * 2);

  handle.progressArcMesh.geometry.dispose();
  const nextGeo = new THREE.RingGeometry(
    innerR,
    outerR,
    Math.max(4, bucket + 2),
    1,
    Math.PI / 2,
    thetaLength
  );
  nextGeo.rotateX(-Math.PI / 2);
  handle.progressArcMesh.geometry = nextGeo;
}

const _greyTarget = new THREE.Color(0x88847c);

export function applyUnstaffedVisual(
  handle: BuildingVisualHandle,
  lib: BuildingLibrary,
  unstaffed: boolean
): void {
  if (handle.isUnstaffedVisual === unstaffed) return;
  handle.isUnstaffedVisual = unstaffed;

  if (unstaffed) {
    handle.bodyGroup.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        if (!mesh.userData.originalMaterial) {
          mesh.userData.originalMaterial = mesh.material;
        }
        const orig = mesh.userData.originalMaterial as THREE.Material;
        if (orig instanceof THREE.MeshStandardMaterial) {
          const clone = orig.clone();
          clone.color.lerp(_greyTarget, 0.65);
          clone.roughness = Math.min(1, clone.roughness + 0.12);
          mesh.material = clone;
          handle.clonedMaterials.push(clone);
        }
      }
    });

    if (!handle.unstaffedSprite) {
      const mat = new THREE.SpriteMaterial({
        map: lib.unstaffedTexture,
        transparent: true,
        depthTest: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(2.1, 2.1, 1);
      sprite.position.set(0, 5.1, 0);
      sprite.renderOrder = 25;
      handle.root.add(sprite);
      handle.unstaffedSprite = sprite;
    }
  } else {
    handle.bodyGroup.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        if (mesh.userData.originalMaterial) {
          mesh.material = mesh.userData.originalMaterial;
        }
      }
    });
    handle.clonedMaterials.forEach((m) => m.dispose());
    handle.clonedMaterials = [];

    if (handle.unstaffedSprite) {
      handle.root.remove(handle.unstaffedSprite);
      handle.unstaffedSprite.material.dispose();
      handle.unstaffedSprite = null;
    }
  }
}

/**
 * Chain Step 3's shelf-stock hook (built in Step 2): set how full a
 * shop/bakery's shelves LOOK from its real shelf stock ratio (0..1).
 * Tiers fill bottom-up, like a real shelf being stocked. Until Step 3
 * calls this, every tier stays hidden — the honest empty shelf.
 */
export function applyShelfFillVisual(
  handle: BuildingVisualHandle,
  fillRatio: number
): void {
  if (!handle.shelfGroup) return;
  const clamped = Math.max(0, Math.min(1, fillRatio));
  const tiers = handle.shelfGroup.children.filter((c) =>
    c.name.startsWith('shelfTier')
  );
  const visibleCount = Math.round(clamped * tiers.length);
  tiers.forEach((tier, i) => {
    tier.visible = i < visibleCount;
  });
}

export function disposeBuildingVisual(handle: BuildingVisualHandle, lib: BuildingLibrary): void {
  const sharedGeos = new Set<THREE.BufferGeometry>(Object.values(lib.geometries));
  const sharedMats = new Set<THREE.Material>(Object.values(lib.materials));

  handle.clonedMaterials.forEach((m) => m.dispose());
  handle.clonedMaterials = [];

  if (handle.unstaffedSprite) {
    handle.unstaffedSprite.material.dispose();
    handle.unstaffedSprite = null;
  }

  handle.root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      if (mesh.geometry && !sharedGeos.has(mesh.geometry)) {
        mesh.geometry.dispose();
      }
      if (
        mesh.material &&
        !Array.isArray(mesh.material) &&
        !sharedMats.has(mesh.material)
      ) {
        mesh.material.dispose();
      }
    }
  });
}
