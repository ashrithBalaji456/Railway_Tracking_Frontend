import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  Footprints,
  Maximize2,
  RotateCcw,
  Train as TrainIcon,
} from 'lucide-react';
import type {
  BayGroup,
  BerthUnit,
  DoorRouteInfo,
  NormalizedClass,
} from '../utils/coachSeatLayouts';

export type CameraViewMode = 'CUTAWAY' | 'TOP' | 'WALK' | 'EXTERIOR';

interface BerthTargetPose {
  seat: number;
  containerIndex: number;
  worldPos: THREE.Vector3;
  lookTarget: THREE.Vector3;
  bayZ: number;
}

interface Coach3DViewerProps {
  coachLabel: string;
  normalizedClass: NormalizedClass;
  containers: BayGroup[];
  isSeating: boolean;
  isLhb: boolean;
  isIcf: boolean;
  isVandeBharat: boolean;
  capacity: number;
  selectedSeat: number | null;
  selectedLocation: { unit: BerthUnit; containerTitle: string; route: DoorRouteInfo } | null;
  onSelectSeat: (seat: number) => void;
  cameraMode: CameraViewMode;
  onChangeCameraMode: (mode: CameraViewMode) => void;
  walkTriggerNonce: number;
}

interface SeatVisualRefs {
  clickTargets: THREE.Object3D[];
  baseMat: THREE.MeshStandardMaterial;
  defaultColorHex: number;
  sprite: THREE.Sprite;
  defaultTex: THREE.CanvasTexture;
  activeTex: THREE.CanvasTexture;
  baseScale: [number, number];
  boundsCenter: THREE.Vector3;
  boundsSize: [number, number, number];
}

function createSpritePlateWithHighlight(
  text: string,
  subtext: string,
  bgHex: string,
  borderHex: string,
  trackMat: <T extends THREE.Material>(m: T) => T,
  trackTex: <T extends THREE.Texture>(t: T) => T,
  scaleX = 0.48,
  scaleY = 0.30
): {
  sprite: THREE.Sprite;
  defaultTex: THREE.CanvasTexture;
  activeTex: THREE.CanvasTexture;
} {
  const defaultTex = trackTex(createLabelTexture(text, subtext, bgHex, borderHex, '#ffffff'));
  const activeTex = trackTex(createLabelTexture(text, subtext, '#fbbf24', '#ffffff', '#0f172a'));
  const spriteMat = trackMat(
    new THREE.SpriteMaterial({
      map: defaultTex,
      transparent: true,
      alphaTest: 0.25,
      depthTest: true,
      depthWrite: true,
    })
  );
  const sprite = new THREE.Sprite(spriteMat);
  sprite.scale.set(scaleX, scaleY, 1);
  sprite.renderOrder = 4;
  return { sprite, defaultTex, activeTex };
}

function createDoubleSidedSignBox(
  title: string,
  bgHex: string,
  fgHex: string,
  width: number,
  height: number,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
  trackTex: <T extends THREE.Texture>(t: T) => T
): THREE.Group {
  const group = new THREE.Group();
  const housingMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.7, roughness: 0.3 })
  );
  const housing = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.05, height + 0.02, width + 0.02)),
    housingMat
  );
  group.add(housing);

  const tex = trackTex(createSignTexture(title, bgHex, fgHex));
  const faceGeo = trackGeo(new THREE.PlaneGeometry(width, height));
  const faceMat = trackMat(
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.FrontSide })
  );

  // +X face (read left-to-right from platform / outside cutaway)
  const frontFace = new THREE.Mesh(faceGeo, faceMat);
  frontFace.position.x = 0.028;
  frontFace.rotation.y = Math.PI / 2;
  group.add(frontFace);

  // -X face (read left-to-right from inside vestibule aisle)
  const backFace = new THREE.Mesh(faceGeo, faceMat);
  backFace.position.x = -0.028;
  backFace.rotation.y = -Math.PI / 2;
  group.add(backFace);

  return group;
}

const PASSENGER_COACH_WIDTH = 3.24;
const HALF_W = PASSENGER_COACH_WIDTH / 2; // 1.62m
const WALL_H = 2.48;
const VESTIBULE_LEN = 2.35; // Door + washrooms at each end

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const ctxAny = ctx as CanvasRenderingContext2D & {
    roundRect?: (x: number, y: number, w: number, h: number, radii?: number) => void;
  };
  ctx.beginPath();
  if (typeof ctxAny.roundRect === 'function') {
    ctxAny.roundRect(x, y, w, h, r);
  } else {
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
  }
  ctx.closePath();
}

function createLabelTexture(
  text: string,
  subtext: string,
  bgHex: string,
  borderHex: string,
  textHex = '#ffffff'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bgHex;
    drawRoundedRect(ctx, 16, 16, 480, 288, 56);
    ctx.fill();
    ctx.lineWidth = 20;
    ctx.strokeStyle = borderHex;
    ctx.stroke();

    ctx.fillStyle = textHex;
    ctx.font = '800 136px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 120);

    ctx.fillStyle = textHex === '#0f172a' ? '#1e293b' : '#e2e8f0';
    ctx.font = '800 74px system-ui, -apple-system, sans-serif';
    ctx.fillText(subtext, 256, 232);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createSignTexture(title: string, bgHex: string, fgHex = '#ffffff'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 1024, 256);
    ctx.strokeStyle = 'rgba(255,255,255,0.32)';
    ctx.lineWidth = 14;
    ctx.strokeRect(8, 8, 1008, 240);
    ctx.fillStyle = fgHex;
    ctx.font = '800 112px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 512, 132);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

const Coach3DViewer: React.FC<Coach3DViewerProps> = ({
  coachLabel,
  normalizedClass,
  containers,
  isSeating,
  isLhb,
  isIcf,
  isVandeBharat,
  capacity,
  selectedSeat,
  selectedLocation,
  onSelectSeat,
  cameraMode,
  onChangeCameraMode,
  walkTriggerNonce,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const walkBtnLabelRef = useRef<HTMLSpanElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [isRoofOpen, setIsRoofOpen] = useState<boolean>(true);

  // Refs that control live 3D state without tearing down WebGL on seat clicks
  const cameraModeRef = useRef<CameraViewMode>(cameraMode);
  const selectedSeatRef = useRef<number | null>(selectedSeat);
  const isRoofOpenRef = useRef<boolean>(isRoofOpen);
  const onSelectSeatRef = useRef(onSelectSeat);
  const exteriorGroupRef = useRef<THREE.Group | null>(null);
  const roofGroupRef = useRef<THREE.Group | null>(null);
  const nearWallGroupRef = useRef<THREE.Group | null>(null);
  const berthHighlightGroupRef = useRef<THREE.Group | null>(null);
  const highlightPulseMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const pathLineGroupRef = useRef<THREE.Group | null>(null);
  const doorMarkersRef = useRef<{ front?: THREE.Mesh; back?: THREE.Mesh }>({});
  const berthPosesRef = useRef<Map<number, BerthTargetPose>>(new Map());
  const berthMeshesRef = useRef<Map<number, SeatVisualRefs>>(new Map());
  const walkAnimRef = useRef<{
    active: boolean;
    startTime: number;
    durationMs: number;
    curve: THREE.CatmullRomCurve3 | null;
    lookCurve: THREE.CatmullRomCurve3 | null;
  }>({ active: false, startTime: 0, durationMs: 2600, curve: null, lookCurve: null });
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const dimensionsRef = useRef<{
    totalLen: number;
    interiorLen: number;
    unitStep: number;
    aisleX: number;
  }>({ totalLen: 24, interiorLen: 19, unitStep: 2, aisleX: 0.56 });

  useEffect(() => {
    onSelectSeatRef.current = onSelectSeat;
  }, [onSelectSeat]);

  const isNight = useMemo(() => {
    const hr = new Date().getHours();
    return hr >= 19 || hr < 6;
  }, []);

  // Build / rebuild 3D coach scene ONLY when coach structure/class/rake changes (NOT when selecting a seat!)
  useEffect(() => {
    const container = mountRef.current;
    if (!container || containers.length === 0) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglError('3D WebGL is unavailable on this device. Use 2D Blueprint view below.');
      return;
    }

    setWebglError(null);
    const width = Math.max(280, container.clientWidth);
    const height = Math.max(300, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(isNight ? 0x131d35 : 0x162642);
    scene.fog = new THREE.FogExp2(isNight ? 0x131d35 : 0x162642, 0.011);

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 140);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxDistance = 64;
    controls.minDistance = 0.9;
    controls.minPolarAngle = 0.04;
    controls.maxPolarAngle = Math.PI * 0.49;
    controlsRef.current = controls;

    // Disposables tracker
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];
    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      geometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      materials.push(m);
      return m;
    };
    const trackTex = <T extends THREE.Texture>(t: T): T => {
      textures.push(t);
      return t;
    };

    // Crisp Balanced Lighting (Studio Station Illumination even at Night)
    const hemiLight = new THREE.HemisphereLight(
      isNight ? 0xdbeafe : 0xf0f9ff,
      isNight ? 0x334155 : 0x475569,
      isNight ? 1.55 : 1.75
    );
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(isNight ? 0xe0f2fe : 0xfffbeb, isNight ? 1.85 : 2.1);
    sunLight.position.set(12, 18, 10);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 50;
    sunLight.shadow.camera.left = -16;
    sunLight.shadow.camera.right = 16;
    sunLight.shadow.camera.top = 16;
    sunLight.shadow.camera.bottom = -16;
    scene.add(sunLight);

    const fillLight = new THREE.DirectionalLight(0x93c5fd, 1.05);
    fillLight.position.set(-14, 10, -10);
    scene.add(fillLight);

    const frontKeyLight = new THREE.DirectionalLight(0xfef3c7, 0.7);
    frontKeyLight.position.set(4, 6, -18);
    scene.add(frontKeyLight);

    // Coach Geometry Constants
    const unitStep = isSeating ? 0.96 : normalizedClass === '1A' ? 2.15 : 2.12;
    const interiorLen = containers.length * unitStep;
    const totalLen = interiorLen + VESTIBULE_LEN * 2;
    const aisleX = normalizedClass === '1A' ? 1.1 : isSeating ? 0.0 : 0.56;
    const doorHalfSpan = 0.48; // Real open doorway width = 0.96m
    dimensionsRef.current = { totalLen, interiorLen, unitStep, aisleX };

    // Warm interior cabin lights + Platform Station Floodlights
    [-interiorLen * 0.38, -interiorLen * 0.12, interiorLen * 0.12, interiorLen * 0.38].forEach((lz) => {
      const cabinLight = new THREE.PointLight(0xfef3c7, 1.15, 11, 1.3);
      cabinLight.position.set(aisleX * 0.25, WALL_H - 0.25, lz);
      scene.add(cabinLight);
    });

    // Platform station canopy lights illuminating +X doors & LHB/ICF exterior polish
    [-totalLen * 0.35, 0, totalLen * 0.35].forEach((pz) => {
      const stationSpot = new THREE.PointLight(0xe0f2fe, 1.6, 16, 1.2);
      stationSpot.position.set(HALF_W + 2.2, 3.6, pz);
      scene.add(stationSpot);
    });

    // 1. Stationary Railway Track Bed, Concrete Sleepers & Steel Rails
    const groundMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.95 })
    );
    const ballastMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.95 })
    );
    const sleeperMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.78 })
    );
    const railMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.88, roughness: 0.2 })
    );

    const groundMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(100, 120)), groundMat);
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.position.y = -1.42;
    groundMesh.receiveShadow = true;
    scene.add(groundMesh);

    const ballastMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.9, 0.16, 80)), ballastMat);
    ballastMesh.position.set(0, -1.34, 0);
    scene.add(ballastMesh);

    const sleeperGeo = trackGeo(new THREE.BoxGeometry(2.65, 0.1, 0.24));
    for (let z = -34; z <= 34; z += 0.72) {
      const sleeper = new THREE.Mesh(sleeperGeo, sleeperMat);
      sleeper.position.set(0, -1.24, z);
      scene.add(sleeper);
    }

    const railGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.12, 80));
    [-0.84, 0.84].forEach((rx) => {
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.set(rx, -1.14, 0);
      scene.add(rail);
    });

    // Platform alongside (+X side) with glowing station lamp fixtures
    const platformMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 })
    );
    const yellowEdgeMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0x422006, roughness: 0.5 })
    );
    const platformMesh = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(3.6, 1.08, totalLen + 10)),
      platformMat
    );
    platformMesh.position.set(HALF_W + 1.98, -0.88, 0);
    platformMesh.receiveShadow = true;
    scene.add(platformMesh);

    const safetyLine = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.14, 1.09, totalLen + 10)),
      yellowEdgeMat
    );
    safetyLine.position.set(HALF_W + 0.38, -0.875, 0);
    scene.add(safetyLine);

    // Stationary Station Trees & Overhead OHE Masts outside -X (far side)
    const sceneryGroup = new THREE.Group();
    const treeTrunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c2d0c, roughness: 0.9 }));
    const treeLeafMat = trackMat(
      new THREE.MeshStandardMaterial({ color: isNight ? 0x0f5132 : 0x15803d, roughness: 0.85 })
    );
    const poleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.75, roughness: 0.25 }));
    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.18, 1.2, 8));
    const leafGeo = trackGeo(new THREE.ConeGeometry(1.15, 2.8, 9));
    const poleGeo = trackGeo(new THREE.BoxGeometry(0.14, 6.2, 0.14));

    for (let i = 0; i < 10; i++) {
      const zPos = -26 + i * 5.8;
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(trunkGeo, treeTrunkMat);
      trunk.position.y = -0.8;
      const leaves = new THREE.Mesh(leafGeo, treeLeafMat);
      leaves.position.y = 0.8;
      tree.add(trunk, leaves);
      tree.position.set(-6.4 - (i % 3) * 1.4, 0, zPos);
      sceneryGroup.add(tree);

      if (i % 2 === 0) {
        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.set(-2.95, 1.6, zPos);
        sceneryGroup.add(pole);
      }
    }
    scene.add(sceneryGroup);

    // 2. Bogies / Wheels & Underframe Chassis
    const chassisMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.5, roughness: 0.6 }));
    const wheelMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8, roughness: 0.25 }));
    const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 20));
    wheelGeo.rotateZ(Math.PI / 2);

    const chassis = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(PASSENGER_COACH_WIDTH, 0.26, totalLen)),
      chassisMat
    );
    chassis.position.set(0, -0.14, 0);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    scene.add(chassis);

    [-totalLen / 2 + 2.6, totalLen / 2 - 2.6].forEach((bogieZ) => {
      const bogieFrame = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(2.2, 0.32, 2.7)),
        chassisMat
      );
      bogieFrame.position.set(0, -0.55, bogieZ);
      scene.add(bogieFrame);
      [-0.95, 0.95].forEach((axleZ) => {
        [-0.84, 0.84].forEach((wx) => {
          const w = new THREE.Mesh(wheelGeo, wheelMat);
          w.position.set(wx, -0.68, bogieZ + axleZ);
          scene.add(w);
        });
      });
    });

    // 3. Coach Interior Floor & Aisle Runner
    const floorMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 })
    );
    const aisleRunnerMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x0b1120, roughness: 0.9 })
    );
    const floorMesh = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(PASSENGER_COACH_WIDTH - 0.12, 0.06, totalLen - 0.12)),
      floorMat
    );
    floorMesh.position.set(0, 0.02, 0);
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const aisleRunner = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(isSeating ? 0.56 : 0.62, 0.065, totalLen - 0.6)),
      aisleRunnerMat
    );
    aisleRunner.position.set(aisleX, 0.025, 0);
    aisleRunner.receiveShadow = true;
    scene.add(aisleRunner);

    // 4. Glossy Clearcoated Livery Materials (LHB Fiery Crimson vs ICF Royal Blue vs Vande Bharat)
    const primaryPaintColor = isVandeBharat
      ? 0xf8fafc
      : isLhb
      ? 0xdc2626
      : isIcf
      ? 0x2563eb
      : 0x334155;
    const emissiveGlowColor = isVandeBharat
      ? 0x1e293b
      : isLhb
      ? 0x300505
      : isIcf
      ? 0x06163a
      : 0x0f172a;
    const stripePaintColor = isVandeBharat ? 0xf97316 : isLhb ? 0xf8fafc : 0xbae6fd;

    const paintMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: primaryPaintColor,
        emissive: emissiveGlowColor,
        emissiveIntensity: 0.45,
        metalness: isLhb ? 0.32 : 0.22,
        roughness: isLhb ? 0.24 : 0.35,
        clearcoat: 0.92,
        clearcoatRoughness: 0.12,
      })
    );
    const stripeMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: stripePaintColor,
        emissive: isVandeBharat ? 0x431407 : 0x334155,
        emissiveIntensity: 0.35,
        metalness: 0.55,
        roughness: 0.18,
        clearcoat: 0.85,
      })
    );
    const chromeRodMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf1f5f9,
        emissive: 0x334155,
        emissiveIntensity: 0.25,
        metalness: 0.92,
        roughness: 0.14,
      })
    );
    const interiorWallMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.65 })
    );
    const glassMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.26,
        roughness: 0.08,
        metalness: 0.15,
      })
    );
    const windowFrameMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.65, roughness: 0.32 })
    );

    // Vestibule End Walls, Washrooms, OPEN Swung Doors, Handle Rods & Boarding Footsteps
    const buildEndVestibule = (isFront: boolean) => {
      const signZ = isFront ? -1 : 1;
      const endZ = signZ * (totalLen / 2);
      const innerBoundaryZ = signZ * (interiorLen / 2);
      const doorZ = signZ * (interiorLen / 2 + 1.12);

      // End bulkhead + bellows
      const endWall = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(PASSENGER_COACH_WIDTH - 0.1, WALL_H, 0.1)),
        paintMat
      );
      endWall.position.set(0, WALL_H / 2, endZ - signZ * 0.05);
      scene.add(endWall);

      const gangwayDoor = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.95, 2.05, 0.24)),
        windowFrameMat
      );
      gangwayDoor.position.set(0, 1.05, endZ);
      scene.add(gangwayDoor);

      // Sleek Washroom Cubicles tucked at extreme ends (never blocking open door!)
      const wcMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.25, roughness: 0.55 })
      );
      const wcDoorTrimMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.25 })
      );
      [-1, 1].forEach((sideSignX) => {
        const wcX = sideSignX * (HALF_W - 0.52);
        const wcZ = endZ - signZ * 0.54;
        const wcBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.84, 2.16, 0.88)), wcMat);
        wcBox.position.set(wcX, 1.1, wcZ);
        scene.add(wcBox);

        // Washroom metallic louver door frame + chrome handle facing inner aisle
        const wcTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.54, 1.88, 0.04)), wcDoorTrimMat);
        wcTrim.position.set(wcX, 1.02, wcZ - signZ * 0.45);
        scene.add(wcTrim);
      });

      // Interior Lobby Partition framing passage into main aisle
      const partitionL = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(Math.max(0.4, HALF_W + aisleX - 0.45), WALL_H, 0.08)),
        interiorWallMat
      );
      partitionL.position.set((-HALF_W + (aisleX - 0.42)) / 2, WALL_H / 2, innerBoundaryZ);
      scene.add(partitionL);

      // Double-Sided Backlit Header Sign above OPEN Door (ZERO mirroring!)
      const doorSignBox = createDoubleSidedSignBox(
        isFront ? 'FRONT DOOR' : 'BACK DOOR',
        '#064e3b',
        '#6ee7b7',
        1.14,
        0.26,
        trackGeo,
        trackMat,
        trackTex
      );
      doorSignBox.position.set(HALF_W - 0.04, 2.24, doorZ);
      scene.add(doorSignBox);

      // Ribbed Metallic Boarding Footsteps + Grab Handle Rods + Swung OPEN Door on BOTH sides (+X platform & -X)!
      [-1, 1].forEach((sideSign) => {
        const wallX = sideSign * (HALF_W - 0.05);

        // 3 Boarding Footsteps down to Platform on +X side
        if (sideSign > 0) {
          [0, 1, 2].forEach((stepIdx) => {
            const stepPlate = new THREE.Mesh(
              trackGeo(new THREE.BoxGeometry(0.28, 0.05, doorHalfSpan * 1.92)),
              chromeRodMat
            );
            stepPlate.position.set(HALF_W + 0.08 + stepIdx * 0.07, -0.08 - stepIdx * 0.22, doorZ);
            scene.add(stepPlate);
          });
        }

        // Pair of Brushed Chrome Vertical Handle Rods flanking the open doorway
        [-doorHalfSpan + 0.05, doorHalfSpan - 0.05].forEach((dz) => {
          const rod = new THREE.Mesh(
            trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 1.48, 12)),
            chromeRodMat
          );
          rod.position.set(wallX + sideSign * 0.09, 1.08, doorZ + dz);
          scene.add(rod);

          // Upper/lower bracket standoffs bolted to frame
          [-0.58, 0.58].forEach((by) => {
            const bracket = new THREE.Mesh(
              trackGeo(new THREE.BoxGeometry(0.11, 0.04, 0.04)),
              chromeRodMat
            );
            bracket.position.set(wallX + sideSign * 0.04, 1.08 + by, doorZ + dz);
            scene.add(bracket);
          });
        });

        // Physical Door Leaf swung OPEN inward (~104 deg into vestibule toward end wall!)
        const doorLeafPivot = new THREE.Group();
        const hingeZ = doorZ + signZ * (doorHalfSpan - 0.04);
        doorLeafPivot.position.set(wallX - sideSign * 0.04, 1.06, hingeZ);
        // Swing inward into coach vestibule so doorway is wide open!
        doorLeafPivot.rotation.y = sideSign * signZ * 1.82;

        const leafW = doorHalfSpan * 1.88;
        const leafPanel = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.05, 1.98, leafW)),
          paintMat
        );
        leafPanel.position.set(0, 0, -signZ * (leafW / 2));
        doorLeafPivot.add(leafPanel);

        // Horizontal silver stripe on open door leaf
        const leafStripe = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.06, 0.11, leafW)),
          stripeMat
        );
        leafStripe.position.set(0, -0.16, -signZ * (leafW / 2));
        doorLeafPivot.add(leafStripe);

        // Small clear glass window pane inside the open door leaf
        const leafGlass = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.06, 0.62, leafW * 0.52)),
          glassMat
        );
        leafGlass.position.set(0, 0.36, -signZ * (leafW / 2));
        doorLeafPivot.add(leafGlass);

        scene.add(doorLeafPivot);
      });

      // Glowing Doorway Threshold Bridge inside open +X doorway
      const thresholdGeo = trackGeo(new THREE.BoxGeometry(0.36, 0.08, doorHalfSpan * 1.9));
      const thresholdMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x1e293b,
          emissive: 0x000000,
          emissiveIntensity: 0.9,
        })
      );
      const thresholdMesh = new THREE.Mesh(thresholdGeo, thresholdMat);
      thresholdMesh.position.set(HALF_W - 0.05, 0.06, doorZ);
      scene.add(thresholdMesh);

      if (isFront) {
        doorMarkersRef.current.front = thresholdMesh;
      } else {
        doorMarkersRef.current.back = thresholdMesh;
      }
    };
    buildEndVestibule(true);
    buildEndVestibule(false);

    // 5. Curved LHB/ICF Sidewalls with True Open Door Cutouts, Horizontal Stripes & Windows!
    const buildWallWithWindows = (xPos: number, isNearWall: boolean) => {
      const wallGroup = new THREE.Group();
      const bodyLen = interiorLen;
      const frontDoorZ = -(interiorLen / 2 + 1.12);
      const backDoorZ = interiorLen / 2 + 1.12;
      const wallOutX = isNearWall ? 0.015 : -0.015;

      // Split lower panels & horizontal stripes across 3 segments so Front & Back doors stay 100% OPEN!
      const addHorizontalPanelRun = (zA: number, zB: number) => {
        const segLen = Math.max(0.05, zB - zA);
        const segCenter = (zA + zB) / 2;

        // Curved tumblehome lower skirt bevel (LHB flared side profile)
        const lowerSkirt = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.11, 0.28, segLen)),
          paintMat
        );
        lowerSkirt.position.set(xPos - wallOutX * 1.4, 0.14, segCenter);
        lowerSkirt.rotation.z = isNearWall ? 0.14 : -0.14;
        wallGroup.add(lowerSkirt);

        // Main waist panel below windows (y = 0.26 to 0.96m)
        const lowerPanel = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.11, 0.72, segLen)),
          paintMat
        );
        lowerPanel.position.set(xPos, 0.61, segCenter);
        lowerPanel.castShadow = true;
        lowerPanel.receiveShadow = true;
        wallGroup.add(lowerPanel);

        // Primary bright horizontal LHB / ICF Waistband Stripe (y = 0.90m)
        const waistStripe = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.13, 0.13, segLen)),
          stripeMat
        );
        waistStripe.position.set(xPos + wallOutX, 0.90, segCenter);
        wallGroup.add(waistStripe);

        // Lower horizontal accent stripe (LHB brushed silver / ICF cream-sky band / Vande Bharat saffron)
        const lowerBand = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.125, 0.055, segLen)),
          stripeMat
        );
        lowerBand.position.set(xPos + wallOutX, 0.34, segCenter);
        wallGroup.add(lowerBand);
      };

      addHorizontalPanelRun(-totalLen / 2, frontDoorZ - doorHalfSpan);
      addHorizontalPanelRun(frontDoorZ + doorHalfSpan, backDoorZ - doorHalfSpan);
      addHorizontalPanelRun(backDoorZ + doorHalfSpan, totalLen / 2);

      // Continuous Upper Header + Curved Cantrail Moulding & Upper LHB Roof Stripe above windows & doors
      const upperPanel = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.11, 0.44, totalLen)),
        paintMat
      );
      upperPanel.position.set(xPos, 2.26, 0);
      wallGroup.add(upperPanel);

      const upperCantrail = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.09, 0.09, totalLen, 10)),
        paintMat
      );
      upperCantrail.rotation.x = Math.PI / 2;
      upperCantrail.position.set(xPos, WALL_H - 0.02, 0);
      wallGroup.add(upperCantrail);

      const roofStripe = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.125, 0.09, totalLen)),
        stripeMat
      );
      roofStripe.position.set(xPos + wallOutX, 2.38, 0);
      wallGroup.add(roofStripe);

      // Pillars between bay windows + Real Glass Panes (ICF classic light-sky-blue window belt!)
      const icfWindowBeltMat = isIcf && !isLhb && !isVandeBharat
        ? trackMat(
            new THREE.MeshPhysicalMaterial({
              color: 0x38bdf8,
              emissive: 0x075985,
              emissiveIntensity: 0.25,
              metalness: 0.25,
              roughness: 0.28,
              clearcoat: 0.8,
            })
          )
        : paintMat;
      const pillarGeo = trackGeo(new THREE.BoxGeometry(0.11, 1.08, 0.24));
      const winGlassGeo = trackGeo(new THREE.BoxGeometry(0.03, 0.96, Math.max(0.55, unitStep - 0.32)));
      const winBarMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.8 }));
      const redEmergMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xef4444, metalness: 0.5 }));

      for (let i = 0; i <= containers.length; i++) {
        const pz = -bodyLen / 2 + i * unitStep;
        const pillar = new THREE.Mesh(pillarGeo, icfWindowBeltMat);
        pillar.position.set(xPos, 1.50, pz);
        wallGroup.add(pillar);

        if (i < containers.length) {
          const wz = pz + unitStep / 2;
          const isEmerg = !isSeating && (i === 2 || i === 7);
          const glass = new THREE.Mesh(winGlassGeo, glassMat);
          glass.position.set(xPos, 1.50, wz);
          wallGroup.add(glass);

          // Window frame border & SL bars
          const topBar = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(0.09, 0.06, unitStep - 0.26)),
            isEmerg ? redEmergMat : windowFrameMat
          );
          topBar.position.set(xPos, 2.00, wz);
          wallGroup.add(topBar);

          if (normalizedClass === 'SL' || normalizedClass === '2S') {
            for (let b = 0; b < 3; b++) {
              const bar = new THREE.Mesh(
                trackGeo(new THREE.BoxGeometry(0.04, 0.022, unitStep - 0.3)),
                winBarMat
              );
              bar.position.set(xPos, 1.24 + b * 0.22, wz);
              wallGroup.add(bar);
            }
          }
        }
      }

      // Vestibule side wall segments flanking the open doorways (near end bulkheads)
      [-1, 1].forEach((signZ) => {
        const vestZ = signZ * (totalLen / 2 - 0.36);
        const cornerWall = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.11, 1.08, 0.72)),
          paintMat
        );
        cornerWall.position.set(xPos, 1.50, vestZ);
        wallGroup.add(cornerWall);
      });

      return wallGroup;
    };

    const farWall = buildWallWithWindows(-HALF_W + 0.05, false);
    scene.add(farWall);

    const nearWallGroup = buildWallWithWindows(HALF_W - 0.05, true);
    nearWallGroupRef.current = nearWallGroup;
    scene.add(nearWallGroup);

    // Exterior Group for coach nameboards & illuminated band (shown in EXTERIOR mode)
    const exteriorGroup = new THREE.Group();
    const boardSignPlus = createDoubleSidedSignBox(
      `${coachLabel} • ${isVandeBharat ? 'VANDE BHARAT' : isLhb ? 'LHB' : 'ICF'}`,
      isVandeBharat ? '#ea580c' : isLhb ? '#dc2626' : '#2563eb',
      '#ffffff',
      2.6,
      0.42,
      trackGeo,
      trackMat,
      trackTex
    );
    boardSignPlus.position.set(HALF_W + 0.04, 0.62, 0);
    exteriorGroup.add(boardSignPlus);
    exteriorGroupRef.current = exteriorGroup;
    scene.add(exteriorGroup);

    // 6. Roof (Curved LHB/ICF Metallic Roof, or Transparent Vistadome Glass Roof!)
    const roofGroup = new THREE.Group();
    const roofMat =
      normalizedClass === 'EV'
        ? glassMat
        : trackMat(
            new THREE.MeshPhysicalMaterial({
              color: isVandeBharat ? 0xf1f5f9 : isLhb ? 0xcbd5e1 : 0x2563eb,
              metalness: 0.55,
              roughness: 0.25,
              clearcoat: 0.85,
              clearcoatRoughness: 0.16,
            })
          );
    const roofGeo = trackGeo(new THREE.CylinderGeometry(HALF_W, HALF_W, totalLen, 18, 1, false, -Math.PI / 2, Math.PI));
    roofGeo.rotateX(Math.PI / 2);
    roofGeo.scale(1, 0.28, 1);
    const roofMesh = new THREE.Mesh(roofGeo, roofMat);
    roofMesh.position.set(0, WALL_H - 0.02, 0);
    roofGroup.add(roofMesh);

    // Corrugated LHB roof AC pods OR Classic ICF roof ventilator domes
    if (isLhb && normalizedClass !== 'SL' && normalizedClass !== '2S' && normalizedClass !== 'EV') {
      const acPodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.5, roughness: 0.35 }));
      const podGeo = trackGeo(new THREE.BoxGeometry(1.7, 0.24, 2.2));
      [-totalLen * 0.28, totalLen * 0.28].forEach((pz) => {
        const pod = new THREE.Mesh(podGeo, acPodMat);
        pod.position.set(0, WALL_H + 0.42, pz);
        roofGroup.add(pod);
      });
    } else if (isIcf && normalizedClass !== 'EV') {
      const ventMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xbae6fd, metalness: 0.55, roughness: 0.25 }));
      const ventGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 0.1, 14));
      for (let vz = -totalLen * 0.36; vz <= totalLen * 0.36; vz += 2.6) {
        const vent = new THREE.Mesh(ventGeo, ventMat);
        vent.position.set(0, WALL_H + 0.44, vz);
        roofGroup.add(vent);
      }
    }
    roofGroupRef.current = roofGroup;
    scene.add(roofGroup);

    // 7. Build Real 3D Physical Berths / Cabins / Seats inside every Bay/Row!
    berthPosesRef.current.clear();
    berthMeshesRef.current.clear();

    const cushionColor =
      normalizedClass === '1A'
        ? 0x991b1b
        : normalizedClass === '2A'
        ? 0xb91c1c
        : normalizedClass === '3E'
        ? 0x0284c7
        : isLhb
        ? 0x2563eb
        : 0x0d9488;

    const baseCushionMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: cushionColor,
        roughness: 0.65,
        metalness: 0.08,
      })
    );
    const frameMetalMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.72, roughness: 0.3 })
    );
    const partitionMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: normalizedClass === '1A' ? 0x78350f : 0x475569,
        roughness: 0.7,
      })
    );
    const chainMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85 }));
    const pillowMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.82 }));

    const registerBerth = (
      unit: BerthUnit,
      idx: number,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      facingSignZ: number,
      isSideBerth: boolean,
      bayCenterZ: number
    ) => {
      const berthMat = baseCushionMat.clone();
      materials.push(berthMat);

      const group = new THREE.Group();
      const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), berthMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = { seatNumber: unit.seat };
      group.add(mesh);

      // Aluminum edge rail on berth
      const rail = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(isSideBerth ? 0.04 : w * 0.85, 0.04, isSideBerth ? d * 0.85 : 0.04)),
        frameMetalMat
      );
      rail.position.set(
        isSideBerth ? -w / 2 : 0,
        h / 2 + 0.05,
        isSideBerth ? 0 : facingSignZ * (d / 2)
      );
      group.add(rail);

      // Subtle folded pillow near window end so bunk scale reads immediately
      const pillow = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(isSideBerth ? w * 0.65 : 0.24, 0.055, isSideBerth ? 0.24 : d * 0.68)),
        pillowMat
      );
      pillow.position.set(
        isSideBerth ? 0 : -w / 2 + 0.17,
        h / 2 + 0.035,
        isSideBerth ? -d / 2 + 0.18 : 0
      );
      group.add(pillow);

      // Middle Berth support chains
      if (unit.label === 'MB') {
        const chainGeo = trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.68, 6));
        [-w * 0.38, w * 0.38].forEach((cx) => {
          const ch = new THREE.Mesh(chainGeo, chainMat);
          ch.position.set(cx, 0.34, facingSignZ * (d / 2 - 0.04));
          group.add(ch);
        });
      }

      // Contoured Curved Cushion Edge Bolster (so berths never look boxy)
      const bolster = new THREE.Mesh(
        trackGeo(
          new THREE.CylinderGeometry(
            h * 0.52,
            h * 0.52,
            isSideBerth ? d * 0.96 : w * 0.96,
            10
          )
        ),
        berthMat
      );
      if (isSideBerth) {
        bolster.rotation.x = Math.PI / 2;
        bolster.position.set(-w / 2, 0, 0);
      } else {
        bolster.rotation.z = Math.PI / 2;
        bolster.position.set(0, 0, facingSignZ * (d / 2));
      }
      bolster.userData = { seatNumber: unit.seat };
      group.add(bolster);

      // Billboarded Floating Berth Number Sprite (NEVER mirrored from ANY orbit angle!)
      const { sprite: plateSprite, defaultTex, activeTex } = createSpritePlateWithHighlight(
        String(unit.seat),
        unit.label,
        unit.label === 'W' || unit.label === 'SL' || unit.label === 'SU' ? '#0c4a6e' : '#0f172a',
        unit.label === 'W' || unit.label === 'SL' || unit.label === 'SU' ? '#38bdf8' : '#6366f1',
        trackMat,
        trackTex,
        0.46,
        0.29
      );
      plateSprite.position.set(
        isSideBerth ? -w / 2 - 0.14 : 0,
        h / 2 + 0.24,
        isSideBerth ? 0 : facingSignZ * (d / 2 + 0.1)
      );
      plateSprite.userData = { seatNumber: unit.seat };
      group.add(plateSprite);

      group.position.set(x, y, z);
      scene.add(group);

      berthMeshesRef.current.set(unit.seat, {
        clickTargets: [mesh, bolster, plateSprite],
        baseMat: berthMat,
        defaultColorHex: cushionColor,
        sprite: plateSprite,
        defaultTex,
        activeTex,
        baseScale: [0.46, 0.29],
        boundsCenter: new THREE.Vector3(x, y + 0.04, z),
        boundsSize: [w + 0.12, h + 0.14, d + 0.12],
      });
      berthPosesRef.current.set(unit.seat, {
        seat: unit.seat,
        containerIndex: idx,
        worldPos: new THREE.Vector3(x, y, z),
        lookTarget: new THREE.Vector3(x, y + 0.08, z),
        bayZ: bayCenterZ,
      });
    };

    const getHeightForBerthLabel = (label: BerthUnit['label'], isTwoTier: boolean): number => {
      if (label === 'LB' || label === 'SL') return 0.44;
      if (label === 'MB') return 1.18;
      if (label === 'UB') return isTwoTier ? 1.72 : 1.92;
      if (label === 'SU') return isTwoTier ? 1.72 : 1.84;
      return 0.46;
    };

    containers.forEach((c, idx) => {
      const zStart = -interiorLen / 2 + idx * unitStep;
      const zCenter = zStart + unitStep / 2;

      if (!isSeating) {
        const isTwoTier = c.kind === 'TWO_TIER_6' || c.kind === 'TWO_TIER_4' || c.kind === 'FIRST_CABIN_4' || c.kind === 'FIRST_COUPE_2';
        // Partition bulkhead between bays (on Main side)
        const partWidth = normalizedClass === '1A' ? 2.28 : 1.76;
        const partMesh = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(partWidth, WALL_H - 0.06, 0.06)),
          partitionMat
        );
        partMesh.position.set(-HALF_W + 0.1 + partWidth / 2, WALL_H / 2, zStart);
        scene.add(partMesh);

        // If 1A Cabin/Coupe, add corridor privacy divider wall + door frame on +X side of cabin!
        if (normalizedClass === '1A') {
          const cabinWall = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(0.06, WALL_H - 0.1, unitStep * 0.55)),
            partitionMat
          );
          cabinWall.position.set(aisleX - 0.38, WALL_H / 2, zStart + unitStep * 0.28);
          scene.add(cabinWall);
        }

        // Main Left Berths (along zStart wall, facing +Z)
        const berthW = normalizedClass === '1A' ? 2.0 : 1.62;
        const berthD = 0.64;
        const mainCenterX = -HALF_W + 0.16 + berthW / 2;

        (c.mainLeft || []).forEach((u) => {
          const y = getHeightForBerthLabel(u.label, isTwoTier);
          registerBerth(u, idx, mainCenterX, y, zStart + 0.38, berthW, 0.11, berthD, 1, false, zCenter);
        });

        // Main Right Berths (along zStart + unitStep wall, facing -Z)
        (c.mainRight || []).forEach((u) => {
          const y = getHeightForBerthLabel(u.label, isTwoTier);
          registerBerth(
            u,
            idx,
            mainCenterX,
            y,
            zStart + unitStep - 0.38,
            berthW,
            0.11,
            berthD,
            -1,
            false,
            zCenter
          );
        });

        // Side Berths + Side Berth Bay Partition Dividers (along +X side window wall!)
        const sideW = 0.62;
        const sideD = unitStep - 0.14;
        const sideX = HALF_W - 0.14 - sideW / 2;
        const hasSideBerths = (c.side || []).length > 0;

        if (hasSideBerths) {
          const addSidePartition = (pz: number) => {
            const sidePartW = 0.68;
            const sidePartX = HALF_W - 0.1 - sidePartW / 2;
            const sidePart = new THREE.Mesh(
              trackGeo(new THREE.BoxGeometry(sidePartW, 2.18, 0.055)),
              partitionMat
            );
            sidePart.position.set(sidePartX, 1.12, pz);
            scene.add(sidePart);

            // Brushed stainless-steel vertical trim / grab post on aisle edge of divider
            const trimPost = new THREE.Mesh(
              trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 2.18, 8)),
              frameMetalMat
            );
            trimPost.position.set(sidePartX - sidePartW / 2, 1.12, pz);
            scene.add(trimPost);
          };

          addSidePartition(zStart);
          if (idx === containers.length - 1) {
            addSidePartition(zStart + unitStep);
          }
        }

        (c.side || []).forEach((u) => {
          const y = getHeightForBerthLabel(u.label, isTwoTier);
          registerBerth(u, idx, sideX, y, zCenter, sideW, 0.11, sideD, -1, true, zCenter);
        });
      } else {
        // Seating Coach (2S / CC / EC / EV / EA): Contoured Chairs with Backrests!
        const leftSeats = c.rowLeft || [];
        const rightSeats = c.rowRight || [];

        const renderSeatChair = (u: BerthUnit, xPos: number) => {
          const chairMat = baseCushionMat.clone();
          materials.push(chairMat);

          const group = new THREE.Group();
          const seatPan = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.4, 0.11, 0.42)), chairMat);
          seatPan.position.set(0, 0.44, 0);
          seatPan.castShadow = true;
          seatPan.userData = { seatNumber: u.seat };
          group.add(seatPan);

          const backrest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.38, 0.56, 0.1)), chairMat);
          backrest.position.set(0, 0.72, 0.18);
          backrest.rotation.x = 0.16;
          backrest.userData = { seatNumber: u.seat };
          group.add(backrest);

          const { sprite: plateSprite, defaultTex, activeTex } = createSpritePlateWithHighlight(
            String(u.seat),
            u.label,
            u.label === 'W' ? '#0c4a6e' : '#0f172a',
            u.label === 'W' ? '#38bdf8' : '#6366f1',
            trackMat,
            trackTex,
            0.38,
            0.24
          );
          plateSprite.position.set(0, 1.18, 0.1);
          plateSprite.userData = { seatNumber: u.seat };
          group.add(plateSprite);

          group.position.set(xPos, 0, zCenter);
          scene.add(group);

          berthMeshesRef.current.set(u.seat, {
            clickTargets: [seatPan, backrest, plateSprite],
            baseMat: chairMat,
            defaultColorHex: cushionColor,
            sprite: plateSprite,
            defaultTex,
            activeTex,
            baseScale: [0.38, 0.24],
            boundsCenter: new THREE.Vector3(xPos, 0.66, zCenter),
            boundsSize: [0.48, 0.64, 0.52],
          });
          berthPosesRef.current.set(u.seat, {
            seat: u.seat,
            containerIndex: idx,
            worldPos: new THREE.Vector3(xPos, 0.6, zCenter),
            lookTarget: new THREE.Vector3(xPos, 0.62, zCenter),
            bayZ: zCenter,
          });
        };

        // Left side (-1.42 to -0.40)
        const leftSpan = 1.05;
        leftSeats.forEach((u, sIdx) => {
          const step = leftSpan / Math.max(1, leftSeats.length);
          const x = -HALF_W + 0.22 + step * (sIdx + 0.5);
          renderSeatChair(u, x);
        });

        // Right side (+0.40 to +1.42)
        const rightSpan = 1.05;
        rightSeats.forEach((u, sIdx) => {
          const step = rightSpan / Math.max(1, rightSeats.length);
          const x = 0.36 + step * (sIdx + 0.5);
          renderSeatChair(u, x);
        });
      }
    });

    // 8. Whole-Seat Highlight Cage + Bay Accent Light + Emerald Aisle Path Group (NO floating ball!)
    const highlightGroup = new THREE.Group();
    highlightGroup.visible = false;
    scene.add(highlightGroup);
    berthHighlightGroupRef.current = highlightGroup;

    const pathGroup = new THREE.Group();
    scene.add(pathGroup);
    pathLineGroupRef.current = pathGroup;

    // Set Initial Camera Framing
    camera.position.set(11.5, 8.2, totalLen * 0.42);
    controls.target.set(0, 1.0, 0);
    controls.update();

    // Click Raycaster to select any berth/chair or sprite plate directly in 3D!
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownXY = { x: 0, y: 0 };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownXY = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - pointerDownXY.x, e.clientY - pointerDownXY.y);
      if (moved > 8) return; // Ignore orbit drags
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const clickables = Array.from(berthMeshesRef.current.values()).flatMap((v) => v.clickTargets);
      const hits = raycaster.intersectObjects(clickables, false);
      if (hits.length > 0) {
        const seatNum = hits[0].object.userData?.seatNumber;
        if (typeof seatNum === 'number') {
          onSelectSeatRef.current(seatNum);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // ResizeObserver for crisp responsiveness
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(280, entry.contentRect.width);
        const h = Math.max(300, entry.contentRect.height);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    ro.observe(container);

    // 60 FPS Render & Walkthrough Animation Loop
    let rafId = 0;
    const tmpPos = new THREE.Vector3();
    const tmpLook = new THREE.Vector3();

    const animate = (now: number) => {
      rafId = window.requestAnimationFrame(animate);

      // Keep platform & tracks solidly docked stationary; gently pulse seat highlight wrap in place
      if (highlightGroup.visible && highlightPulseMatRef.current) {
        highlightPulseMatRef.current.opacity = 0.22 + 0.14 * Math.sin(now * 0.005);
      }

      // Smart label culling: hide interior plates in closed exterior mode or when far away so 80 labels never stack into a blurry tunnel
      const activeSel = selectedSeatRef.current;
      const isExteriorClosed = cameraModeRef.current === 'EXTERIOR' && !isRoofOpenRef.current;
      berthMeshesRef.current.forEach((seatVis, seatNum) => {
        if (activeSel !== null && seatNum === activeSel) {
          seatVis.sprite.visible = true;
          return;
        }
        if (isExteriorClosed) {
          seatVis.sprite.visible = false;
          return;
        }
        const dist = camera.position.distanceTo(seatVis.boundsCenter);
        seatVis.sprite.visible = dist < 9.5;
      });

      // First-Person Door-to-Seat Walkthrough Spline
      if (walkAnimRef.current.active && walkAnimRef.current.curve && walkAnimRef.current.lookCurve) {
        const elapsed = now - walkAnimRef.current.startTime;
        const rawT = Math.min(1, elapsed / walkAnimRef.current.durationMs);
        // Smooth cubic-in-out easing
        const t = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
        walkAnimRef.current.curve.getPointAt(t, tmpPos);
        walkAnimRef.current.lookCurve.getPointAt(t, tmpLook);
        camera.position.copy(tmpPos);
        controls.target.copy(tmpLook);
        if (walkBtnLabelRef.current) {
          walkBtnLabelRef.current.textContent = rawT >= 1 ? 'Arrived at Seat' : `Walking ${Math.round(rawT * 100)}%...`;
        }
        if (rawT >= 1) {
          walkAnimRef.current.active = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };
    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      renderer.dispose();
    };
  }, [containers, normalizedClass, isSeating, isLhb, isIcf, isVandeBharat, coachLabel, isNight]);

  // Sync default roof open/closed whenever parent cameraMode switches
  useEffect(() => {
    setIsRoofOpen(cameraMode !== 'EXTERIOR');
  }, [cameraMode]);

  // Apply Roof Open/Closed independently without moving user's zoomed camera
  useEffect(() => {
    isRoofOpenRef.current = isRoofOpen;
    if (roofGroupRef.current) {
      roofGroupRef.current.visible = !isRoofOpen;
    }
  }, [isRoofOpen, containers, normalizedClass, isSeating, isLhb, isIcf, isVandeBharat]);

  // Apply Camera Mode Visibility & Dynamic Shortest-Door Highlights whenever seat or cameraMode changes
  useEffect(() => {
    cameraModeRef.current = cameraMode;
    selectedSeatRef.current = selectedSeat;

    const showFullWalls = cameraMode === 'EXTERIOR' || cameraMode === 'TOP';
    if (nearWallGroupRef.current) nearWallGroupRef.current.visible = showFullWalls;
    if (exteriorGroupRef.current) exteriorGroupRef.current.visible = cameraMode === 'EXTERIOR';

    // Highlight ENTIRE physical seat/berth cushion + bolster/backrest + gold Sprite badge!
    berthMeshesRef.current.forEach((seatVis, seatNum) => {
      const isSelected = selectedSeat !== null && seatNum === selectedSeat;
      if (isSelected) {
        seatVis.baseMat.color.setHex(0xfbbf24);
        seatVis.baseMat.emissive.setHex(0xf59e0b);
        seatVis.baseMat.emissiveIntensity = 1.45;
        seatVis.sprite.material.map = seatVis.activeTex;
        seatVis.sprite.material.depthTest = false;
        seatVis.sprite.material.needsUpdate = true;
        seatVis.sprite.scale.set(seatVis.baseScale[0] * 1.4, seatVis.baseScale[1] * 1.4, 1);
        seatVis.sprite.renderOrder = 30;
      } else {
        seatVis.baseMat.color.setHex(seatVis.defaultColorHex);
        seatVis.baseMat.emissive.setHex(0x000000);
        seatVis.baseMat.emissiveIntensity = 0;
        seatVis.sprite.material.map = seatVis.defaultTex;
        seatVis.sprite.material.depthTest = true;
        seatVis.sprite.material.needsUpdate = true;
        seatVis.sprite.scale.set(seatVis.baseScale[0], seatVis.baseScale[1], 1);
        seatVis.sprite.renderOrder = 4;
      }
    });

    // Update Front/Back door threshold glow
    const shortestDoor = selectedLocation?.route.shortestDoor;
    [
      ['FRONT', doorMarkersRef.current.front],
      ['BACK', doorMarkersRef.current.back],
    ].forEach(([kind, mesh]) => {
      if (mesh && mesh instanceof THREE.Mesh && mesh.material instanceof THREE.MeshStandardMaterial) {
        if (shortestDoor === kind) {
          mesh.material.color.setHex(0x10b981);
          mesh.material.emissive.setHex(0x059669);
          mesh.material.emissiveIntensity = 1.4;
        } else {
          mesh.material.color.setHex(0x1e293b);
          mesh.material.emissive.setHex(0x000000);
          mesh.material.emissiveIntensity = 0;
        }
      }
    });

    // Update Physical Whole-Seat Highlight Cage + Bay PointLight + Glowing Floor Path
    const pose = selectedSeat !== null ? berthPosesRef.current.get(selectedSeat) : undefined;
    const selectedVis = selectedSeat !== null ? berthMeshesRef.current.get(selectedSeat) : undefined;
    const highlightGroup = berthHighlightGroupRef.current;
    const pathGroup = pathLineGroupRef.current;

    if (highlightGroup) {
      while (highlightGroup.children.length > 0) {
        const ch = highlightGroup.children[0];
        highlightGroup.remove(ch);
        if (ch instanceof THREE.Mesh || ch instanceof THREE.LineSegments) {
          ch.geometry.dispose();
          if (ch.material instanceof THREE.Material) ch.material.dispose();
        }
      }
      highlightPulseMatRef.current = null;
    }

    if (pathGroup) {
      while (pathGroup.children.length > 0) {
        const ch = pathGroup.children[0];
        pathGroup.remove(ch);
        if (ch instanceof THREE.Mesh) {
          ch.geometry.dispose();
          if (ch.material instanceof THREE.Material) ch.material.dispose();
        }
      }
    }

    if (pose && selectedVis && highlightGroup) {
      highlightGroup.visible = true;
      const [bw, bh, bd] = selectedVis.boundsSize;

      // Glowing amber translucent halo tightly wrapping the entire physical seat/berth
      const wrapGeo = new THREE.BoxGeometry(bw, bh, bd);
      const wrapMat = new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      });
      highlightPulseMatRef.current = wrapMat;
      const wrapMesh = new THREE.Mesh(wrapGeo, wrapMat);
      wrapMesh.position.copy(selectedVis.boundsCenter);
      highlightGroup.add(wrapMesh);

      // Crisp bright yellow wireframe outline around the full berth/chair silhouette
      const edgeGeo = new THREE.EdgesGeometry(wrapGeo);
      const edgeMat = new THREE.LineBasicMaterial({ color: 0xfef08a });
      const edgeLines = new THREE.LineSegments(edgeGeo, edgeMat);
      edgeLines.position.copy(selectedVis.boundsCenter);
      highlightGroup.add(edgeLines);

      // Local warm golden bay spotlight lighting the seat from inside
      const seatGlowLight = new THREE.PointLight(0xfbbf24, 2.8, 4.5, 1.4);
      seatGlowLight.position.set(
        selectedVis.boundsCenter.x,
        selectedVis.boundsCenter.y + 0.28,
        selectedVis.boundsCenter.z
      );
      highlightGroup.add(seatGlowLight);

      if (pathGroup && selectedLocation) {
        const { interiorLen, aisleX } = dimensionsRef.current;
        const doorSignZ = selectedLocation.route.shortestDoor === 'FRONT' ? -1 : 1;
        const doorZ = doorSignZ * (interiorLen / 2 + 1.12);
        const startAisleZ = doorSignZ * (interiorLen / 2 + 0.25);

        const stripMat = new THREE.MeshBasicMaterial({ color: 0x10b981 });
        // Doorway threshold -> Aisle entry
        const entryGeo = new THREE.BoxGeometry(Math.max(0.2, Math.abs(HALF_W - aisleX)), 0.04, 0.14);
        const entryStrip = new THREE.Mesh(entryGeo, stripMat);
        entryStrip.position.set((HALF_W + aisleX) / 2, 0.08, doorZ);
        pathGroup.add(entryStrip);

        // Door Z -> Aisle start
        const lobbyLen = Math.abs(doorZ - startAisleZ);
        const lobbyStrip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, lobbyLen), stripMat);
        lobbyStrip.position.set(aisleX, 0.08, (doorZ + startAisleZ) / 2);
        pathGroup.add(lobbyStrip);

        // Aisle segment from Door end straight to Target Bay/Row Z
        const aisleLen = Math.max(0.2, Math.abs(pose.bayZ - startAisleZ));
        const aisleStrip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.045, aisleLen), stripMat);
        aisleStrip.position.set(aisleX, 0.08, (startAisleZ + pose.bayZ) / 2);
        pathGroup.add(aisleStrip);

        // Side turn into exact berth X
        const turnWidth = Math.max(0.18, Math.abs(pose.worldPos.x - aisleX));
        const turnMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
        const turnStrip = new THREE.Mesh(new THREE.BoxGeometry(turnWidth, 0.05, 0.16), turnMat);
        turnStrip.position.set((aisleX + pose.worldPos.x) / 2, 0.085, pose.worldPos.z);
        pathGroup.add(turnStrip);
      }
    } else if (highlightGroup) {
      highlightGroup.visible = false;
    }

    // Position / animate camera according to active CameraViewMode
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;

    const { totalLen, interiorLen, aisleX } = dimensionsRef.current;

    if (walkBtnLabelRef.current && cameraMode !== 'WALK') {
      walkBtnLabelRef.current.textContent = selectedLocation
        ? `Walk from ${selectedLocation.route.shortestDoor === 'FRONT' ? 'Front' : 'Back'} Door`
        : 'Walk Inside';
    }

    if (cameraMode === 'CUTAWAY') {
      walkAnimRef.current.active = false;
      const focusZ = pose ? pose.bayZ : 0;
      camera.position.set(8.6, 6.8, focusZ + 6.8);
      controls.target.set(0, 0.9, focusZ);
      controls.update();
    } else if (cameraMode === 'TOP') {
      walkAnimRef.current.active = false;
      const topHeight = Math.max(19, totalLen * 0.94);
      camera.position.set(1.4, topHeight, 0.35);
      controls.target.set(0, 0.9, 0);
      controls.update();
    } else if (cameraMode === 'EXTERIOR') {
      walkAnimRef.current.active = false;
      camera.position.set(13.5, 5.2, totalLen * 0.48);
      controls.target.set(0, 0.85, 0);
      controls.update();
    } else if (cameraMode === 'WALK') {
      if (pose && selectedLocation) {
        const doorSignZ = selectedLocation.route.shortestDoor === 'FRONT' ? -1 : 1;
        const doorOutsideZ = doorSignZ * (interiorLen / 2 + 1.15);
        const aisleEntryZ = doorSignZ * (interiorLen / 2 + 0.15);
        const bayStandZ = pose.bayZ;
        const eyeY = 1.48;

        const curvePoints = [
          new THREE.Vector3(HALF_W + 1.35, eyeY, doorOutsideZ),
          new THREE.Vector3(HALF_W - 0.35, eyeY, doorOutsideZ),
          new THREE.Vector3(aisleX, eyeY, aisleEntryZ),
          new THREE.Vector3(aisleX, eyeY, (aisleEntryZ + bayStandZ) / 2),
          new THREE.Vector3(aisleX, Math.max(1.22, Math.min(1.62, pose.worldPos.y + 0.32)), bayStandZ),
        ];

        const lookPoints = [
          new THREE.Vector3(aisleX, 1.15, doorOutsideZ),
          new THREE.Vector3(aisleX, 1.18, aisleEntryZ),
          new THREE.Vector3(aisleX, 1.18, bayStandZ),
          new THREE.Vector3(pose.worldPos.x * 0.55, pose.worldPos.y + 0.1, pose.worldPos.z),
          pose.lookTarget.clone(),
        ];

        walkAnimRef.current = {
          active: true,
          startTime: performance.now(),
          durationMs: 2500,
          curve: new THREE.CatmullRomCurve3(curvePoints),
          lookCurve: new THREE.CatmullRomCurve3(lookPoints),
        };
      } else {
        // Default walk glance from Front Door down the aisle
        walkAnimRef.current.active = false;
        camera.position.set(aisleX, 1.45, -interiorLen / 2 - 1.1);
        controls.target.set(aisleX, 1.1, 0);
        controls.update();
      }
    }
  }, [cameraMode, selectedSeat, selectedLocation, walkTriggerNonce]);

  const handleReplayWalk = () => {
    onChangeCameraMode('WALK');
    // Re-trigger effect cleanly even if already in WALK
    const pose = selectedSeat !== null ? berthPosesRef.current.get(selectedSeat) : undefined;
    if (pose && selectedLocation) {
      const { interiorLen, aisleX } = dimensionsRef.current;
      const doorSignZ = selectedLocation.route.shortestDoor === 'FRONT' ? -1 : 1;
      const doorOutsideZ = doorSignZ * (interiorLen / 2 + 1.15);
      const aisleEntryZ = doorSignZ * (interiorLen / 2 + 0.15);
      const bayStandZ = pose.bayZ;
      const eyeY = 1.48;

      walkAnimRef.current = {
        active: true,
        startTime: performance.now(),
        durationMs: 2500,
        curve: new THREE.CatmullRomCurve3([
          new THREE.Vector3(HALF_W + 1.35, eyeY, doorOutsideZ),
          new THREE.Vector3(HALF_W - 0.35, eyeY, doorOutsideZ),
          new THREE.Vector3(aisleX, eyeY, aisleEntryZ),
          new THREE.Vector3(aisleX, eyeY, (aisleEntryZ + bayStandZ) / 2),
          new THREE.Vector3(aisleX, Math.max(1.22, Math.min(1.62, pose.worldPos.y + 0.32)), bayStandZ),
        ]),
        lookCurve: new THREE.CatmullRomCurve3([
          new THREE.Vector3(aisleX, 1.15, doorOutsideZ),
          new THREE.Vector3(aisleX, 1.18, aisleEntryZ),
          new THREE.Vector3(aisleX, 1.18, bayStandZ),
          new THREE.Vector3(pose.worldPos.x * 0.55, pose.worldPos.y + 0.1, pose.worldPos.z),
          pose.lookTarget.clone(),
        ]),
      };
    }
  };

  if (webglError) {
    return (
      <div className="bg-slate-950 border border-slate-800 rounded-2xl p-6 text-center text-xs text-slate-400">
        {webglError}
      </div>
    );
  }

  return (
    <div className="relative rounded-2xl overflow-hidden border border-slate-700/80 bg-slate-950 shadow-2xl">
      {/* Top Floating Camera Switcher Bar */}
      <div className="p-2.5 sm:p-3 bg-slate-900/95 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => onChangeCameraMode('CUTAWAY')}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer transition ${
              cameraMode === 'CUTAWAY'
                ? 'bg-indigo-600 text-white shadow'
                : 'bg-slate-950 border border-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>3D Cutaway</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsRoofOpen(true);
              onChangeCameraMode('TOP');
            }}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer transition ${
              cameraMode === 'TOP'
                ? 'bg-sky-600 text-white shadow'
                : 'bg-slate-950 border border-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Open Top View</span>
          </button>

          <button
            type="button"
            onClick={handleReplayWalk}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer transition ${
              cameraMode === 'WALK'
                ? 'bg-emerald-500 text-slate-950 shadow font-black'
                : 'bg-slate-950 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-950/50'
            }`}
          >
            <Footprints className="w-3.5 h-3.5" />
            <span ref={walkBtnLabelRef}>
              {selectedLocation
                ? `Walk from ${selectedLocation.route.shortestDoor === 'FRONT' ? 'Front' : 'Back'} Door`
                : 'Walk Inside'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onChangeCameraMode('EXTERIOR')}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer transition ${
              cameraMode === 'EXTERIOR'
                ? 'bg-red-600 text-white shadow'
                : 'bg-slate-950 border border-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            <TrainIcon className="w-3.5 h-3.5" />
            <span>Exterior {isVandeBharat ? 'Trainset' : isLhb ? 'LHB' : 'ICF'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsRoofOpen((prev) => !prev)}
            title="Toggle coach roof open or closed while zooming or orbiting"
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer transition border ${
              isRoofOpen
                ? 'bg-amber-500/15 border-amber-400/50 text-amber-300 hover:bg-amber-500/25'
                : 'bg-slate-950 border-slate-700 text-slate-300 hover:text-white'
            }`}
          >
            {isRoofOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{isRoofOpen ? 'Roof: Open' : 'Roof: Closed'}</span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-[10px] text-slate-400 font-semibold">
          <span className="hidden sm:inline-flex items-center gap-1">
            <Camera className="w-3 h-3 text-indigo-400" /> Drag to orbit • Tap berth to select
          </span>
          {cameraMode === 'WALK' && (
            <button
              type="button"
              onClick={handleReplayWalk}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              title="Replay walkthrough from shortest door"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Replay</span>
            </button>
          )}
        </div>
      </div>

      {/* Real WebGL 3D Canvas */}
      <div
        ref={mountRef}
        className="w-full h-[340px] sm:h-[470px] cursor-grab active:cursor-grabbing relative touch-none"
      />

      {/* Bottom Subtle Legend */}
      <div className="px-3 py-2 bg-slate-900/90 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" /> Shortest Door &amp; Path
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-amber-400 inline-block" /> Your Berth ({capacity} cap.)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-sky-400 inline-block" /> Panoramic Windows
          </span>
        </div>
        <span className="inline-flex items-center gap-1 text-slate-300 font-bold">
          <Eye className="w-3 h-3 text-indigo-400" /> Real-Time WebGL 3D
        </span>
      </div>
    </div>
  );
};

export default Coach3DViewer;
