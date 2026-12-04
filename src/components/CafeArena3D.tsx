import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { GamePhase, PlayerState, ReactionBurst } from '../../shared/types';

export type CameraPreset = 'overview' | 'focus' | 'top';

export interface CafeArena3DProps {
  players: PlayerState[];
  hostId: string | null;
  myPlayerId: string | null;
  phase: GamePhase;
  clueAuthorId: string | null;
  connectedPlayerId: string | null;
  countdownProgress: number; // 0..1 remaining
  speakingLevels: Record<string, number>;
  recentReaction: ReactionBurst | null;
  cameraPreset: CameraPreset;
  isLobbyPreview?: boolean;
}

interface SeatVisual {
  group: THREE.Group;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshStandardMaterial;
  crownGroup: THREE.Group;
  badgeSprite: THREE.Sprite;
  badgeTexture: THREE.CanvasTexture;
  steamMesh: THREE.Mesh;
  angle: number;
  basePos: THREE.Vector3;
  signature: string;
}

interface FloatingReactionItem {
  sprite: THREE.Sprite;
  texture: THREE.CanvasTexture;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  elapsed: number;
  duration: number;
}

// Reusable scratch math objects (Zero GC in render loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _colorTmp = new THREE.Color();
const _dummy = new THREE.Object3D();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

// Procedural Dark Walnut Tabletop Texture (100% zero external 404s)
function createWalnutTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(256, 256, 20, 256, 256, 260);
  grad.addColorStop(0, '#5B3A24');
  grad.addColorStop(0.55, '#412717');
  grad.addColorStop(1, '#2B180E');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle organic walnut wood grain streaks
  for (let i = 0; i < 160; i++) {
    const y = (i / 160) * 512;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(26, 13, 7, 0.28)' : 'rgba(130, 84, 48, 0.14)';
    ctx.lineWidth = 1 + (i % 4) * 0.7;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) {
      const wave = Math.sin(x * 0.018 + i * 0.35) * 6 + Math.cos(i * 0.14) * 4;
      ctx.lineTo(x, y + wave);
    }
    ctx.stroke();
  }

  // Subtle brass inlay ring detail on tabletop
  ctx.strokeStyle = 'rgba(217, 165, 86, 0.25)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(256, 256, 182, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(217, 165, 86, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(256, 256, 174, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

// Procedural Parquet Cafe Floor Texture
function createParquetTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#19120E';
  ctx.fillRect(0, 0, 512, 512);

  const plankW = 64;
  const plankH = 128;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 8; col++) {
      const shade = 18 + ((row * 7 + col * 11) % 12);
      ctx.fillStyle = `rgb(${shade + 10}, ${shade + 2}, ${shade - 4})`;
      ctx.fillRect(col * plankW + 1, row * plankH + 1, plankW - 2, plankH - 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

// Soft radial contact shadow texture
function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 122);
  g.addColorStop(0, 'rgba(0,0,0,0.72)');
  g.addColorStop(0.6, 'rgba(0,0,0,0.34)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

function createPlayerBadgeTexture(
  name: string,
  avatar: string,
  colorHex: string,
  score: number,
  isHost: boolean,
  isMe: boolean,
  disconnected: boolean
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 176;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 320, 176);

  // Avatar medallion circle
  ctx.save();
  ctx.beginPath();
  ctx.arc(160, 58, 44, 0, Math.PI * 2);
  ctx.fillStyle = disconnected ? '#2A2421' : '#1E1612';
  ctx.fill();
  ctx.lineWidth = isHost ? 5 : isMe ? 4.5 : 3;
  ctx.strokeStyle = isHost ? '#F0B354' : colorHex;
  ctx.stroke();

  ctx.font = '44px "Vazirmatn", "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#F5EDE3';
  ctx.fillText(avatar || '☕', 160, 61);
  ctx.restore();

  // Name & score plate
  const plateY = 112;
  ctx.save();
  ctx.fillStyle = 'rgba(20, 14, 11, 0.92)';
  ctx.strokeStyle = isHost ? 'rgba(240, 179, 84, 0.7)' : 'rgba(217, 169, 108, 0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(36, plateY, 248, 52, 14);
  ctx.fill();
  ctx.stroke();

  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 22px "Vazirmatn", sans-serif';
  ctx.fillStyle = disconnected ? '#8A7B6D' : '#F5EDE3';
  const truncated = name.length > 13 ? `${name.slice(0, 12)}…` : name;
  ctx.fillText(isMe ? `${truncated} (شما)` : truncated, 160, plateY + 18);

  ctx.font = '600 16px "Vazirmatn", sans-serif';
  ctx.fillStyle = '#D98A36';
  const meta = disconnected ? 'قطع موقت' : `${score} امتیاز${isHost ? ' · میزبان' : ''}`;
  ctx.fillText(meta, 160, plateY + 39);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createReactionTexture(emoji: string, colorHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(80, 80, 14, 80, 80, 72);
  grad.addColorStop(0, `${colorHex}88`);
  grad.addColorStop(0.65, `${colorHex}26`);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 160, 160);

  ctx.font = '74px "Apple Color Emoji", "Segoe UI Emoji", "Vazirmatn", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(emoji, 80, 84);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Build composite 3-12 part ceramic espresso cup + saucer
function buildCoffeeCupGroup(accentColor: string, brassMat: THREE.Material): THREE.Group {
  const group = new THREE.Group();

  // Saucer (LatheGeometry)
  const saucerPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.14, 0),
    new THREE.Vector2(0.24, 0.03),
    new THREE.Vector2(0.22, 0.042),
    new THREE.Vector2(0.12, 0.015),
    new THREE.Vector2(0, 0.015),
  ];
  const ceramicMat = new THREE.MeshStandardMaterial({
    color: 0xeae0d2,
    roughness: 0.28,
    metalness: 0.05,
  });
  const saucer = new THREE.Mesh(new THREE.LatheGeometry(saucerPts, 20), ceramicMat);
  saucer.receiveShadow = true;
  group.add(saucer);

  // Cup body (LatheGeometry)
  const cupPts = [
    new THREE.Vector2(0.09, 0.015),
    new THREE.Vector2(0.135, 0.04),
    new THREE.Vector2(0.155, 0.2),
    new THREE.Vector2(0.142, 0.2),
    new THREE.Vector2(0.12, 0.05),
    new THREE.Vector2(0, 0.05),
  ];
  const cupMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.34,
    metalness: 0.08,
  });
  const cup = new THREE.Mesh(new THREE.LatheGeometry(cupPts, 20), cupMat);
  cup.castShadow = true;
  cup.receiveShadow = true;
  group.add(cup);

  // Handle
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.016, 10, 18, Math.PI * 1.1), cupMat);
  handle.position.set(0.15, 0.12, 0);
  handle.rotation.z = -Math.PI * 0.55;
  group.add(handle);

  // Coffee crema surface
  const crema = new THREE.Mesh(
    new THREE.CircleGeometry(0.135, 18),
    new THREE.MeshStandardMaterial({ color: 0x4b2a16, roughness: 0.16, metalness: 0.1 })
  );
  crema.rotation.x = -Math.PI / 2;
  crema.position.y = 0.175;
  group.add(crema);

  // Tiny brass rim band
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.148, 0.006, 8, 24), brassMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.198;
  group.add(rim);

  return group;
}

// Build composite brass crown for current host
function buildCrownGroup(brassMat: THREE.Material): THREE.Group {
  const crown = new THREE.Group();
  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.024, 10, 24), brassMat);
  baseRing.rotation.x = Math.PI / 2;
  crown.add(baseRing);

  const spikeGeo = new THREE.ConeGeometry(0.036, 0.15, 6);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spike = new THREE.Mesh(spikeGeo, brassMat);
    spike.position.set(Math.cos(a) * 0.155, 0.075, Math.sin(a) * 0.155);
    crown.add(spike);
  }
  return crown;
}

const PHASE_COLORS: Record<GamePhase, number> = {
  setup: 0xd98a36,
  clue: 0xe08d58,
  countdown: 0xe64c3c,
  submit: 0x2ea87e,
  ended: 0xf4c553,
};

const CAMERA_TARGETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [0, 5.1, 7.2], target: [0, 0.55, 0] },
  focus: { pos: [0, 3.25, 4.5], target: [0, 0.65, 0] },
  top: { pos: [0, 8.6, 2.2], target: [0, 0.25, 0] },
};

export const CafeArena3D: React.FC<CafeArena3DProps> = (props) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  const [contextLost, setContextLost] = useState(false);

  // Refs to trigger reactive updates without re-creating the WebGL context
  const reactionQueueRef = useRef<ReactionBurst[]>([]);
  const lastReactionIdRef = useRef<string | null>(null);
  const presetTransitionRef = useRef<{ active: boolean; preset: CameraPreset }>({
    active: false,
    preset: props.cameraPreset,
  });

  useEffect(() => {
    if (props.recentReaction && props.recentReaction.id !== lastReactionIdRef.current) {
      lastReactionIdRef.current = props.recentReaction.id;
      reactionQueueRef.current.push(props.recentReaction);
    }
  }, [props.recentReaction]);

  useEffect(() => {
    presetTransitionRef.current = { active: true, preset: props.cameraPreset };
  }, [props.cameraPreset]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x120e0c);
    scene.fog = new THREE.FogExp2(0x120e0c, 0.052);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 60);
    camera.position.set(...CAMERA_TARGETS.overview.pos);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // WebGL Context Loss/Restore handlers
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => setContextLost(false);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // Studio Environment Reflection (mandatory for brushed brass & glass)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // OrbitControls with smooth damping (disabled on software WebGL for clean pacing)
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_TARGETS.overview.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 3.5;
    controls.maxDistance = 11.5;
    controls.minPolarAngle = 0.22;
    controls.maxPolarAngle = Math.PI / 2.25;
    controls.addEventListener('start', () => {
      presetTransitionRef.current.active = false;
    });

    // ── Warm/Cool Late-Night Café 3-Point Lighting Rig (<= 2 shadow casters) ──
    const hemiLight = new THREE.HemisphereLight(0x6d7fa8, 0x26170f, 0.55);
    scene.add(hemiLight);

    // Overhead warm pendant key light
    const keySpot = new THREE.SpotLight(0xffbd73, 44, 24, Math.PI / 3.1, 0.65, 1.7);
    keySpot.position.set(0, 6.4, 0.25);
    keySpot.target.position.set(0, 0, 0);
    scene.add(keySpot.target);
    keySpot.castShadow = !isSoftwareGl;
    keySpot.shadow.mapSize.set(1024, 1024);
    keySpot.shadow.bias = -0.0005;
    keySpot.shadow.normalBias = 0.02;
    scene.add(keySpot);

    // Center candle/lantern warm point light
    const lanternLight = new THREE.PointLight(0xff9b42, 6.5, 9, 1.8);
    lanternLight.position.set(0, 1.05, 0);
    scene.add(lanternLight);

    // Soft cool twilight rim directional light from café window side
    const rimLight = new THREE.DirectionalLight(0x88a8d8, 0.72);
    rimLight.position.set(-6, 4.5, -5.5);
    scene.add(rimLight);

    // ── Shared PBR Materials ──
    const walnutTex = createWalnutTexture(maxAnisotropy);
    const parquetTex = createParquetTexture(maxAnisotropy);
    const shadowTex = createContactShadowTexture();

    const brassMat = new THREE.MeshPhysicalMaterial({
      color: 0xd8a354,
      metalness: 0.92,
      roughness: 0.22,
      clearcoat: 0.35,
    });
    const darkOakMat = new THREE.MeshStandardMaterial({
      color: 0x291810,
      roughness: 0.62,
      metalness: 0.05,
    });
    const castIronMat = new THREE.MeshStandardMaterial({
      color: 0x1a1715,
      roughness: 0.52,
      metalness: 0.78,
    });

    // ── Café Floor & Warm Backdrop Architecture ──
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(18, 48),
      new THREE.MeshStandardMaterial({
        map: parquetTex,
        roughness: 0.74,
        metalness: 0.06,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.0;
    floor.receiveShadow = true;
    scene.add(floor);

    // Contact shadow grounding directly under table
    const tableShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 7.2),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.75,
      })
    );
    tableShadow.rotation.x = -Math.PI / 2;
    tableShadow.position.y = -1.98;
    scene.add(tableShadow);

    // Background warm café wainscoting arches & bokeh sconces (gives cozy depth!)
    const wallRadius = 11.5;
    const sconceGeo = new THREE.SphereGeometry(0.18, 12, 12);
    const sconceMat = new THREE.MeshBasicMaterial({ color: 0xffc882 });
    const sconceShadeGeo = new THREE.CylinderGeometry(0.14, 0.26, 0.35, 14, 1, true);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      const sconceGroup = new THREE.Group();
      const bulb = new THREE.Mesh(sconceGeo, sconceMat);
      const shade = new THREE.Mesh(sconceShadeGeo, brassMat);
      shade.position.y = 0.08;
      sconceGroup.add(bulb, shade);
      sconceGroup.position.set(Math.cos(a) * wallRadius, 2.3 + (i % 2) * 0.45, Math.sin(a) * wallRadius);
      scene.add(sconceGroup);
    }

    // ── Composite Hero Model 1: Artisan Round Walnut Café Table ──
    const tableGroup = new THREE.Group();
    const tabletopRadius = 2.95;

    // Walnut top slab (surface at Y = 0)
    const tableTop = new THREE.Mesh(
      new THREE.CylinderGeometry(tabletopRadius, tabletopRadius - 0.04, 0.18, 56),
      new THREE.MeshPhysicalMaterial({
        map: walnutTex,
        roughness: 0.32,
        metalness: 0.04,
        clearcoat: 0.55,
        clearcoatRoughness: 0.24,
      })
    );
    tableTop.position.y = -0.09;
    tableTop.receiveShadow = true;
    tableTop.castShadow = true;
    tableGroup.add(tableTop);

    // Beveled brushed brass outer rim
    const brassRim = new THREE.Mesh(new THREE.TorusGeometry(tabletopRadius, 0.045, 14, 72), brassMat);
    brassRim.rotation.x = Math.PI / 2;
    brassRim.position.y = -0.05;
    tableGroup.add(brassRim);

    // Under-apron trim
    const apron = new THREE.Mesh(
      new THREE.CylinderGeometry(tabletopRadius - 0.32, tabletopRadius - 0.38, 0.16, 40),
      darkOakMat
    );
    apron.position.y = -0.24;
    tableGroup.add(apron);

    // Carved pedestal column (LatheGeometry)
    const pedPts = [
      new THREE.Vector2(0.45, 0),
      new THREE.Vector2(0.32, 0.2),
      new THREE.Vector2(0.22, 0.55),
      new THREE.Vector2(0.28, 1.05),
      new THREE.Vector2(0.18, 1.45),
      new THREE.Vector2(0.36, 1.78),
    ];
    const pedestal = new THREE.Mesh(new THREE.LatheGeometry(pedPts, 24), darkOakMat);
    pedestal.position.y = -2.0;
    pedestal.castShadow = true;
    tableGroup.add(pedestal);

    // 4 Cast-iron arched feet
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 1.15), castIronMat);
      foot.position.set(Math.cos(a) * 0.52, -1.93, Math.sin(a) * 0.52);
      foot.rotation.y = -a + Math.PI / 2;
      tableGroup.add(foot);
    }

    // Center decorative brass compass medallion (offset +0.012 above Y=0 to prevent Z-fighting)
    const centerCoaster = new THREE.Mesh(
      new THREE.CylinderGeometry(0.72, 0.76, 0.024, 36),
      new THREE.MeshStandardMaterial({
        color: 0x221610,
        roughness: 0.45,
        metalness: 0.25,
      })
    );
    centerCoaster.position.y = 0.012;
    centerCoaster.receiveShadow = true;
    tableGroup.add(centerCoaster);

    const coasterRing = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.018, 10, 48), brassMat);
    coasterRing.rotation.x = Math.PI / 2;
    coasterRing.position.y = 0.025;
    tableGroup.add(coasterRing);

    scene.add(tableGroup);

    // ── Composite Hero Model 2: Overhead Brass Pendant Lamp ──
    const lampGroup = new THREE.Group();
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 4.0, 8), castIronMat);
    cord.position.y = 7.4;
    lampGroup.add(cord);

    const shadePts = [
      new THREE.Vector2(0.12, 0.55),
      new THREE.Vector2(0.32, 0.42),
      new THREE.Vector2(0.68, 0.12),
      new THREE.Vector2(0.84, 0),
    ];
    const shadeMat = new THREE.MeshPhysicalMaterial({
      color: 0xb87e3a,
      metalness: 0.88,
      roughness: 0.26,
      side: THREE.DoubleSide,
    });
    const lampShade = new THREE.Mesh(new THREE.LatheGeometry(shadePts, 32), shadeMat);
    lampShade.position.y = 5.05;
    lampGroup.add(lampShade);

    const bulbMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xffe4b5 })
    );
    bulbMesh.position.y = 5.22;
    lampGroup.add(bulbMesh);
    scene.add(lampGroup);

    // ── Composite Hero Model 3: Center Café Lantern & Phase Core ──
    const lanternGroup = new THREE.Group();
    const lanternBase = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.07, 24), brassMat);
    lanternBase.position.y = 0.055;
    lanternGroup.add(lanternBase);

    // Inner glowing ember / crystal core
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xd98a36,
      emissive: 0xd98a36,
      emissiveIntensity: 1.8,
      roughness: 0.2,
      metalness: 0.1,
    });
    const coreCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 1), coreMat);
    coreCrystal.position.y = 0.34;
    lanternGroup.add(coreCrystal);

    // Glass lantern chimney (depthWrite: false, explicit renderOrder)
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xfff3df,
      roughness: 0.08,
      metalness: 0.0,
      transparent: true,
      opacity: isSoftwareGl ? 0.28 : 0.35,
      depthWrite: false,
      clearcoat: 1.0,
    });
    const glassChimney = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.22, 0.52, 24, 1, true),
      glassMat
    );
    glassChimney.position.y = 0.34;
    glassChimney.renderOrder = 3;
    lanternGroup.add(glassChimney);

    const lanternCap = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.015, 8, 24), brassMat);
    lanternCap.rotation.x = Math.PI / 2;
    lanternCap.position.y = 0.6;
    lanternGroup.add(lanternCap);

    // Orbital countdown progress ring around centerpiece
    const countdownRingMat = new THREE.MeshStandardMaterial({
      color: 0xe64c3c,
      emissive: 0xe64c3c,
      emissiveIntensity: 1.6,
      roughness: 0.25,
      metalness: 0.5,
      transparent: true,
      opacity: 0,
    });
    const countdownRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.88, 0.025, 10, 64),
      countdownRingMat
    );
    countdownRing.rotation.x = Math.PI / 2;
    countdownRing.position.y = 0.05;
    lanternGroup.add(countdownRing);

    scene.add(lanternGroup);

    // ── Ambient Warm Café Dust Motes (InstancedMesh) ──
    const moteCount = 48;
    const moteGeo = new THREE.SphereGeometry(0.024, 6, 6);
    const moteMat = new THREE.MeshBasicMaterial({
      color: 0xffd599,
      transparent: true,
      opacity: 0.55,
    });
    const motes = new THREE.InstancedMesh(moteGeo, moteMat, moteCount);
    motes.frustumCulled = false;
    const moteSeeds = Array.from({ length: moteCount }, () => ({
      radius: 0.5 + Math.random() * 4.2,
      angle: Math.random() * Math.PI * 2,
      height: 0.3 + Math.random() * 4.4,
      speed: 0.08 + Math.random() * 0.16,
      phase: Math.random() * Math.PI * 2,
      scale: 0.55 + Math.random() * 0.85,
    }));
    scene.add(motes);

    // ── Dynamic Seats, Contact Energy Arc, & Floating Reactions ──
    const seatsLayer = new THREE.Group();
    scene.add(seatsLayer);
    const seatMap = new Map<string, SeatVisual>();

    let arcMesh: THREE.Mesh | null = null;
    let arcSignature = '';
    const arcSparkGeo = new THREE.SphereGeometry(0.055, 10, 10);
    const arcSparkMat = new THREE.MeshBasicMaterial({ color: 0xffe49e });
    const arcSpark = new THREE.Mesh(arcSparkGeo, arcSparkMat);
    arcSpark.visible = false;
    scene.add(arcSpark);
    let activeArcCurve: THREE.CatmullRomCurve3 | null = null;

    const activeReactions: FloatingReactionItem[] = [];

    function syncSeats(currentProps: CafeArena3DProps) {
      const displayPlayers: PlayerState[] =
        currentProps.isLobbyPreview && currentProps.players.length === 0
          ? [
              { id: 'demo1', name: 'سارا', avatar: '☕', color: '#D98A36', score: 140, roundScore: 0, contactsCount: 0, disconnectsCount: 0, disconnected: false, inVoice: false, muted: false },
              { id: 'demo2', name: 'آرش', avatar: '🦊', color: '#2EA87E', score: 110, roundScore: 0, contactsCount: 0, disconnectsCount: 0, disconnected: false, inVoice: false, muted: false },
              { id: 'demo3', name: 'نیلوفر', avatar: '🌙', color: '#E06D53', score: 95, roundScore: 0, contactsCount: 0, disconnectsCount: 0, disconnected: false, inVoice: false, muted: false },
              { id: 'demo4', name: 'کیان', avatar: '🦉', color: '#5B9BD5', score: 80, roundScore: 0, contactsCount: 0, disconnectsCount: 0, disconnected: false, inVoice: false, muted: false },
            ]
          : currentProps.players;

      const activeIds = new Set(displayPlayers.map((p) => p.id));

      // Remove departed seats
      for (const [id, visual] of seatMap.entries()) {
        if (!activeIds.has(id)) {
          seatsLayer.remove(visual.group);
          visual.badgeTexture.dispose();
          visual.ringMat.dispose();
          seatMap.delete(id);
        }
      }

      const count = Math.max(1, displayPlayers.length);
      const seatRadius = 2.28;

      // Keep local player centered at the front (+Z)
      const myIdx = currentProps.myPlayerId
        ? displayPlayers.findIndex((p) => p.id === currentProps.myPlayerId)
        : -1;
      const rotationOffset = myIdx >= 0 ? -(myIdx / count) * Math.PI * 2 : 0;

      displayPlayers.forEach((player, idx) => {
        const angle = (idx / count) * Math.PI * 2 + Math.PI / 2 + rotationOffset;
        const x = Math.cos(angle) * seatRadius;
        const z = Math.sin(angle) * seatRadius;

        const isHost = Boolean(
          currentProps.hostId === player.id || (currentProps.isLobbyPreview && idx === 0)
        );
        const isMe = currentProps.myPlayerId === player.id;
        const sig = `${player.name}|${player.avatar}|${player.color}|${player.score}|${isHost}|${isMe}|${player.disconnected}`;

        let visual = seatMap.get(player.id);
        if (!visual) {
          const group = new THREE.Group();

          // Seat wooden coaster base
          const seatPad = new THREE.Mesh(
            new THREE.CylinderGeometry(0.42, 0.45, 0.04, 24),
            darkOakMat
          );
          seatPad.position.y = 0.02;
          seatPad.receiveShadow = true;
          group.add(seatPad);

          // Luminous status / voice ring around seat
          const ringMat = new THREE.MeshStandardMaterial({
            color: player.color,
            emissive: player.color,
            emissiveIntensity: 0.7,
            roughness: 0.3,
            metalness: 0.4,
          });
          const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.024, 10, 32), ringMat);
          ringMesh.rotation.x = Math.PI / 2;
          ringMesh.position.y = 0.04;
          group.add(ringMesh);

          // Composite ceramic espresso cup placed slightly to the side
          const cup = buildCoffeeCupGroup(player.color, brassMat);
          cup.position.set(0.18, 0.04, -0.08);
          group.add(cup);

          // Rising warm coffee steam wisp
          const steamMesh = new THREE.Mesh(
            new THREE.CylinderGeometry(0.03, 0.07, 0.28, 8, 1, true),
            new THREE.MeshBasicMaterial({
              color: 0xffe9d2,
              transparent: true,
              opacity: 0.18,
              depthWrite: false,
              side: THREE.DoubleSide,
            })
          );
          steamMesh.position.set(0.18, 0.36, -0.08);
          group.add(steamMesh);

          // Brass Host Crown
          const crownGroup = buildCrownGroup(brassMat);
          crownGroup.position.set(0, 1.48, 0);
          crownGroup.visible = isHost;
          group.add(crownGroup);

          // Floating crisp Persian avatar & name badge
          const badgeTexture = createPlayerBadgeTexture(
            player.name,
            player.avatar,
            player.color,
            player.score,
            isHost,
            isMe,
            player.disconnected
          );
          const badgeMat = new THREE.SpriteMaterial({
            map: badgeTexture,
            transparent: true,
            depthTest: true,
          });
          const badgeSprite = new THREE.Sprite(badgeMat);
          badgeSprite.scale.set(1.5, 0.825, 1);
          badgeSprite.position.set(0, 0.92, 0);
          group.add(badgeSprite);

          group.position.set(x, 0, z);
          seatsLayer.add(group);

          visual = {
            group,
            ringMesh,
            ringMat,
            crownGroup,
            badgeSprite,
            badgeTexture,
            steamMesh,
            angle,
            basePos: new THREE.Vector3(x, 0, z),
            signature: sig,
          };
          seatMap.set(player.id, visual);
        } else {
          visual.angle = angle;
          visual.basePos.set(x, 0, z);
          visual.crownGroup.visible = isHost;

          if (visual.signature !== sig) {
            visual.signature = sig;
            visual.badgeTexture.dispose();
            const freshTex = createPlayerBadgeTexture(
              player.name,
              player.avatar,
              player.color,
              player.score,
              isHost,
              isMe,
              player.disconnected
            );
            (visual.badgeSprite.material as THREE.SpriteMaterial).map = freshTex;
            (visual.badgeSprite.material as THREE.SpriteMaterial).needsUpdate = true;
            visual.badgeTexture = freshTex;
            visual.ringMat.color.set(player.color);
            visual.ringMat.emissive.set(player.color);
          }
        }
      });
    }

    function syncContactArc(currentProps: CafeArena3DProps) {
      const aId = currentProps.clueAuthorId;
      const bId = currentProps.connectedPlayerId;
      const sig = aId && bId ? `${aId}->${bId}` : '';

      if (sig === arcSignature) return;
      arcSignature = sig;

      if (arcMesh) {
        scene.remove(arcMesh);
        arcMesh.geometry.dispose();
        (arcMesh.material as THREE.Material).dispose();
        arcMesh = null;
        activeArcCurve = null;
        arcSpark.visible = false;
      }

      if (!aId || !bId) return;
      const seatA = seatMap.get(aId);
      const seatB = seatMap.get(bId);
      if (!seatA || !seatB) return;

      const p1 = seatA.basePos.clone().add(new THREE.Vector3(0, 0.72, 0));
      const p3 = seatB.basePos.clone().add(new THREE.Vector3(0, 0.72, 0));
      const mid = p1.clone().add(p3).multiplyScalar(0.5);
      mid.y = 1.95;

      const curve = new THREE.CatmullRomCurve3([p1, mid, p3]);
      activeArcCurve = curve;

      const tubeGeo = new THREE.TubeGeometry(curve, 36, 0.036, 8, false);
      const tubeMat = new THREE.MeshStandardMaterial({
        color: 0x3be0a4,
        emissive: 0x2ea87e,
        emissiveIntensity: 2.2,
        roughness: 0.2,
        metalness: 0.1,
        transparent: true,
        opacity: 0.92,
      });
      arcMesh = new THREE.Mesh(tubeGeo, tubeMat);
      scene.add(arcMesh);
      arcSpark.visible = true;
    }

    function spawnQueuedReactions() {
      while (reactionQueueRef.current.length > 0) {
        const r = reactionQueueRef.current.shift()!;
        const seat = seatMap.get(r.playerId);
        const startPos = seat
          ? seat.basePos.clone().add(new THREE.Vector3(0, 1.15, 0))
          : new THREE.Vector3((Math.random() - 0.5) * 2.5, 1.0, (Math.random() - 0.5) * 2.5);
        const endPos = new THREE.Vector3(
          (Math.random() - 0.5) * 0.9,
          2.1 + Math.random() * 0.6,
          (Math.random() - 0.5) * 0.9
        );

        const tex = createReactionTexture(r.emoji, r.color);
        const sprite = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: tex,
            transparent: true,
            depthWrite: false,
          })
        );
        sprite.position.copy(startPos);
        sprite.scale.set(0.65, 0.65, 1);
        scene.add(sprite);

        activeReactions.push({
          sprite,
          texture: tex,
          startPos,
          endPos,
          elapsed: 0,
          duration: 1.9,
        });
      }
    }

    // Pre-warm shaders once on GPUs
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Resize observer
    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObs = new ResizeObserver(onResize);
    resizeObs.observe(container);

    // Animation loop with software WebGL fence pacing
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    }

    function tick() {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.08);
      const t = clock.getElapsedTime();
      const cur = propsRef.current;

      syncSeats(cur);
      syncContactArc(cur);
      spawnQueuedReactions();

      // Gentle ambient camera sway in lobby preview mode
      if (cur.isLobbyPreview) {
        const orbitAngle = t * 0.14;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, Math.sin(orbitAngle) * 6.8, 2.2, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, Math.cos(orbitAngle) * 6.8, 2.2, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, 4.4, 2.2, dt);
        controls.target.set(0, 0.55, 0);
      } else if (presetTransitionRef.current.active) {
        const cfg = CAMERA_TARGETS[presetTransitionRef.current.preset];
        _vecA.set(...cfg.pos);
        _vecB.set(...cfg.target);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _vecA.x, 4.5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _vecA.y, 4.5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _vecA.z, 4.5, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _vecB.x, 4.5, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _vecB.y, 4.5, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _vecB.z, 4.5, dt);
        if (camera.position.distanceTo(_vecA) < 0.04) {
          presetTransitionRef.current.active = false;
        }
      }

      controls.update();

      // Animate centerpiece crystal & warm candle flicker
      const targetHex = PHASE_COLORS[cur.phase] ?? PHASE_COLORS.setup;
      _colorTmp.setHex(targetHex);
      coreMat.color.lerp(_colorTmp, Math.min(1, dt * 4));
      coreMat.emissive.lerp(_colorTmp, Math.min(1, dt * 4));
      coreCrystal.rotation.y += dt * (cur.phase === 'countdown' ? 2.4 : 0.65);
      coreCrystal.position.y = 0.34 + Math.sin(t * 2.1) * 0.035;

      const flicker = Math.sin(t * 7.3) * 0.32 + Math.cos(t * 11.1) * 0.18;
      lanternLight.intensity = (cur.phase === 'countdown' ? 9.5 : 6.4) + flicker;
      lanternLight.color.lerp(_colorTmp, Math.min(1, dt * 3));

      // Countdown orbital ring scale & opacity
      const showCountdown = cur.phase === 'countdown';
      countdownRingMat.opacity = THREE.MathUtils.damp(
        countdownRingMat.opacity,
        showCountdown ? 0.92 : 0,
        7,
        dt
      );
      const ringScale = showCountdown ? 0.55 + Math.max(0, cur.countdownProgress) * 0.6 : 0.8;
      countdownRing.scale.setScalar(THREE.MathUtils.damp(countdownRing.scale.x, ringScale, 8, dt));

      // Animate seats (smooth positioning, voice glow, clue author highlight, steam)
      for (const [id, visual] of seatMap.entries()) {
        visual.group.position.x = THREE.MathUtils.damp(visual.group.position.x, visual.basePos.x, 5.5, dt);
        visual.group.position.z = THREE.MathUtils.damp(visual.group.position.z, visual.basePos.z, 5.5, dt);

        const voiceLevel = cur.speakingLevels[id] || 0;
        const isClueAuthor = cur.clueAuthorId === id;
        const isConnector = cur.connectedPlayerId === id;

        const targetEmissive = voiceLevel > 0.08 ? 1.8 + voiceLevel * 2.4 : isClueAuthor || isConnector ? 1.8 : 0.45;
        visual.ringMat.emissiveIntensity = THREE.MathUtils.damp(
          visual.ringMat.emissiveIntensity,
          targetEmissive,
          8,
          dt
        );
        const ringPulse = 1 + voiceLevel * 0.18 + (isClueAuthor ? Math.sin(t * 5) * 0.05 : 0);
        visual.ringMesh.scale.set(ringPulse, ringPulse, 1);

        if (visual.crownGroup.visible) {
          visual.crownGroup.rotation.y += dt * 0.9;
          visual.crownGroup.position.y = 1.48 + Math.sin(t * 2.5) * 0.04;
        }

        visual.steamMesh.position.y = 0.34 + ((t * 0.14 + visual.angle) % 0.22);
        (visual.steamMesh.material as THREE.MeshBasicMaterial).opacity =
          0.16 * (1 - ((t * 0.14 + visual.angle) % 0.22) / 0.22);
      }

      // Animate traveling spark along Contact Energy Arc
      if (activeArcCurve && arcSpark.visible) {
        const u = (t * 0.85) % 1;
        activeArcCurve.getPointAt(u, _vecC);
        arcSpark.position.copy(_vecC);
      }

      // Animate floating dust motes (InstancedMesh)
      for (let i = 0; i < moteCount; i++) {
        const s = moteSeeds[i];
        const a = s.angle + t * s.speed;
        _dummy.position.set(
          Math.cos(a) * s.radius,
          s.height + Math.sin(t * 0.8 + s.phase) * 0.25,
          Math.sin(a) * s.radius
        );
        _dummy.scale.setScalar(s.scale);
        _dummy.updateMatrix();
        motes.setMatrixAt(i, _dummy.matrix);
      }
      motes.instanceMatrix.needsUpdate = true;

      // Animate 3D parabolic reactions
      for (let i = activeReactions.length - 1; i >= 0; i--) {
        const item = activeReactions[i];
        item.elapsed += dt;
        const p = Math.min(1, item.elapsed / item.duration);
        item.sprite.position.lerpVectors(item.startPos, item.endPos, p);
        item.sprite.position.y += Math.sin(p * Math.PI) * 0.85;
        const scale = p < 0.2 ? 0.35 + (p / 0.2) * 0.55 : 0.9 - p * 0.2;
        item.sprite.scale.set(scale, scale, 1);
        (item.sprite.material as THREE.SpriteMaterial).opacity = p > 0.72 ? (1 - p) / 0.28 : 1;

        if (p >= 1) {
          scene.remove(item.sprite);
          (item.sprite.material as THREE.SpriteMaterial).dispose();
          item.texture.dispose();
          activeReactions.splice(i, 1);
        }
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObs.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      for (const visual of seatMap.values()) {
        visual.badgeTexture.dispose();
        visual.ringMat.dispose();
      }
      seatMap.clear();

      for (const r of activeReactions) {
        (r.sprite.material as THREE.SpriteMaterial).dispose();
        r.texture.dispose();
      }
      activeReactions.length = 0;

      walnutTex.dispose();
      parquetTex.dispose();
      shadowTex.dispose();
      envTarget.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-0 overflow-hidden bg-[#120E0C]">
      <div ref={mountRef} className="h-full w-full" />
      {contextLost && (
        <div className="pointer-events-none fixed inset-0 flex items-center justify-center bg-[#120E0C]/90 text-center">
          <div className="max-w-sm rounded-2xl border border-[#D98A36]/30 bg-[#1B1410] p-6">
            <p className="font-display text-2xl text-[#F0A94F]">بازنشانی گرافیک سه‌بعدی</p>
            <p className="mt-2 text-sm text-[#D6C7B5]">
              ارتباط با کارت گرافیک موقتاً قطع شد و در حال بازیابی خودکار است.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
