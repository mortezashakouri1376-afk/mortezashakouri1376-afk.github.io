import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  ActiveGraphicsTier,
  CafeThemeId,
  ComboEvent,
  GamePhase,
  GraphicsPreference,
  PlayerState,
  PowerUpEvent,
  ReactionBurst,
} from '../../shared/types';

export type CameraPreset = 'auto' | 'overview' | 'focus' | 'top';

export interface CafeArena3DProps {
  players: PlayerState[];
  hostId: string | null;
  myPlayerId: string | null;
  phase: GamePhase;
  clueAuthorId: string | null;
  connectedPlayerId: string | null;
  countdownEndsAt: number | null;
  countdownTotalMs: number;
  clockOffsetMs: number;
  speakingLevelsRef: React.MutableRefObject<Record<string, number>>;
  recentReaction: ReactionBurst | null;
  recentCombo: ComboEvent | null;
  recentPowerUp?: PowerUpEvent | null;
  cafeTheme?: CafeThemeId;
  clueShielded?: boolean;
  teamMode?: boolean;
  showTrophy?: boolean;
  cameraPreset: CameraPreset;
  selectedPlayerId: string | null;
  graphicsPreference: GraphicsPreference;
  onActiveTierChange?: (tier: ActiveGraphicsTier) => void;
  onSelectPlayer?: (playerId: string | null) => void;
  onLanternClick?: () => void;
  isLobbyPreview?: boolean;
}

interface SeatVisual {
  group: THREE.Group;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshStandardMaterial;
  cupMat: THREE.MeshStandardMaterial;
  steamMesh: THREE.Mesh;
  steamMat: THREE.MeshBasicMaterial;
  crownGroup: THREE.Group;
  badgeSprite: THREE.Sprite;
  badgeMat: THREE.SpriteMaterial;
  badgeTexture: THREE.CanvasTexture;
  hitProxy: THREE.Mesh;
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

// Reusable module-scope math scratchpad (Zero GC inside render loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _vecD = new THREE.Vector3();
const _colorTmp = new THREE.Color();
const _dummy = new THREE.Object3D();
const _pointer = new THREE.Vector2();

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

function detectMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 820 || window.matchMedia?.('(pointer: coarse)').matches;
}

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

  for (let i = 0; i < 140; i++) {
    const y = (i / 140) * 512;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(26, 13, 7, 0.28)' : 'rgba(130, 84, 48, 0.14)';
    ctx.lineWidth = 1 + (i % 4) * 0.65;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) {
      const wave = Math.sin(x * 0.018 + i * 0.35) * 6 + Math.cos(i * 0.14) * 4;
      ctx.lineTo(x, y + wave);
    }
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(217, 165, 86, 0.26)';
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
  tex.anisotropy = Math.min(4, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createParquetTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#19120E';
  ctx.fillRect(0, 0, 256, 256);

  const plankW = 32;
  const plankH = 64;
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
  tex.anisotropy = Math.min(4, maxAnisotropy);
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0, 'rgba(0,0,0,0.75)');
  g.addColorStop(0.6, 'rgba(0,0,0,0.34)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

function createPlayerBadgeTexture(
  name: string,
  avatar: string,
  colorHex: string,
  score: number,
  streak: number,
  isHost: boolean,
  isMe: boolean,
  isBot: boolean,
  disconnected: boolean
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 288;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 288, 160);

  ctx.save();
  ctx.beginPath();
  ctx.arc(144, 52, 40, 0, Math.PI * 2);
  ctx.fillStyle = disconnected ? '#2A2421' : '#1E1612';
  ctx.fill();
  ctx.lineWidth = isHost ? 4.5 : isMe ? 4 : 3;
  ctx.strokeStyle = isHost ? '#F0B354' : colorHex;
  ctx.stroke();

  ctx.font = '40px "Vazirmatn", "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#F5EDE3';
  ctx.fillText(avatar || '☕', 144, 55);
  ctx.restore();

  const plateY = 100;
  ctx.save();
  ctx.fillStyle = 'rgba(20, 14, 11, 0.92)';
  ctx.strokeStyle = isHost ? 'rgba(240, 179, 84, 0.72)' : 'rgba(217, 169, 108, 0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(24, plateY, 240, 50, 13);
  ctx.fill();
  ctx.stroke();

  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 20px "Vazirmatn", sans-serif';
  ctx.fillStyle = disconnected ? '#8A7B6D' : '#F5EDE3';
  const truncated = name.length > 13 ? `${name.slice(0, 12)}…` : name;
  const label = isMe ? `${truncated} (شما)` : truncated;
  ctx.fillText(label, 144, plateY + 17);

  ctx.font = '600 14px "Vazirmatn", sans-serif';
  ctx.fillStyle = '#D98A36';
  const streakPart = streak >= 2 ? ` · 🔥${streak}` : '';
  const rolePart = isHost ? ' · میزبان' : isBot ? ' · هوشمند' : '';
  const meta = disconnected ? 'قطع موقت' : `${score} امتیاز${rolePart}${streakPart}`;
  ctx.fillText(meta, 144, plateY + 36);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createReactionTexture(emoji: string, colorHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 58);
  grad.addColorStop(0, `${colorHex}88`);
  grad.addColorStop(0.65, `${colorHex}26`);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  ctx.font = '60px "Apple Color Emoji", "Segoe UI Emoji", "Vazirmatn", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(emoji, 64, 68);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const PHASE_COLORS: Record<GamePhase, number> = {
  setup: 0xd98a36,
  clue: 0xe08d58,
  countdown: 0xe64c3c,
  submit: 0x2ea87e,
  ended: 0xf4c553,
};

const CAMERA_TARGETS: Record<
  Exclude<CameraPreset, 'auto'>,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  overview: { pos: [0, 5.1, 7.2], target: [0, 0.55, 0] },
  focus: { pos: [0, 3.25, 4.5], target: [0, 0.65, 0] },
  top: { pos: [0, 8.6, 2.2], target: [0, 0.25, 0] },
};

const THEME_LIGHT_PALETTES: Record<
  CafeThemeId,
  { bg: number; key: number; rim: number; sconce: number; mote: number }
> = {
  cozy: { bg: 0x120e0c, key: 0xffd29d, rim: 0x88a8d8, sconce: 0xffc882, mote: 0xffd599 },
  rainy: { bg: 0x0b121b, key: 0xa4d2ff, rim: 0x5ca8e8, sconce: 0x8cc6ff, mote: 0x9fd2ff },
  neon: { bg: 0x0d0919, key: 0xd3b0ff, rim: 0x4de6d2, sconce: 0xc28cff, mote: 0xd9b8ff },
  sunset: { bg: 0x190d09, key: 0xffa470, rim: 0xd96b52, sconce: 0xff9f68, mote: 0xffbd8a },
};

const DEMO_POWERUPS = { freeze: 1, shield: 1, hint: 1 };

const DEMO_PLAYERS: PlayerState[] = [
  { id: 'demo1', name: 'سارا', avatar: '☕', color: '#D98A36', team: null, score: 140, roundScore: 0, contactsCount: 0, disconnectsCount: 0, powerUpsUsedCount: 0, streak: 2, powerUps: DEMO_POWERUPS, disconnected: false, inVoice: false, muted: false },
  { id: 'demo2', name: 'آرش', avatar: '🦊', color: '#2EA87E', team: null, score: 110, roundScore: 0, contactsCount: 0, disconnectsCount: 0, powerUpsUsedCount: 0, streak: 0, powerUps: DEMO_POWERUPS, disconnected: false, inVoice: false, muted: false },
  { id: 'demo3', name: 'نیلوفر', avatar: '🌙', color: '#E06D53', team: null, score: 95, roundScore: 0, contactsCount: 0, disconnectsCount: 0, powerUpsUsedCount: 0, streak: 0, powerUps: DEMO_POWERUPS, disconnected: false, inVoice: false, muted: false },
  { id: 'demo4', name: 'آوا (ربات)', avatar: '🦉', color: '#5B9BD5', team: null, score: 80, roundScore: 0, contactsCount: 0, disconnectsCount: 0, powerUpsUsedCount: 0, streak: 0, powerUps: DEMO_POWERUPS, isBot: true, disconnected: false, inVoice: false, muted: false },
];

export const CafeArena3D: React.FC<CafeArena3DProps> = (props) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  const [contextLost, setContextLost] = useState(false);

  // Dirty flags & event queues so the 60fps loop runs with zero allocations
  const seatsDirtyRef = useRef(true);
  const arcDirtyRef = useRef(true);
  const tierDirtyRef = useRef(true);
  const reactionQueueRef = useRef<ReactionBurst[]>([]);
  const lastReactionIdRef = useRef<string | null>(null);
  const lastComboIdRef = useRef<string | null>(null);
  const shockwaveRef = useRef<{ active: boolean; elapsed: number; color: number }>({
    active: false,
    elapsed: 0,
    color: 0xf4c553,
  });
  const cameraGoalRef = useRef<{
    active: boolean;
    pos: THREE.Vector3;
    target: THREE.Vector3;
    userOverrode: boolean;
  }>({
    active: false,
    pos: new THREE.Vector3(...CAMERA_TARGETS.overview.pos),
    target: new THREE.Vector3(...CAMERA_TARGETS.overview.target),
    userOverrode: false,
  });

  const lastPowerUpIdRef = useRef<string | null>(null);

  useEffect(() => {
    seatsDirtyRef.current = true;
    arcDirtyRef.current = true;
  }, [props.players, props.hostId, props.myPlayerId, props.isLobbyPreview, props.teamMode]);

  useEffect(() => {
    arcDirtyRef.current = true;
    // Re-engage smart camera director on dramatic phase/clue shifts
    if (props.cameraPreset === 'auto') {
      cameraGoalRef.current.userOverrode = false;
    }
  }, [props.clueAuthorId, props.connectedPlayerId, props.phase, props.cameraPreset]);

  useEffect(() => {
    tierDirtyRef.current = true;
  }, [props.graphicsPreference]);

  useEffect(() => {
    if (props.recentReaction && props.recentReaction.id !== lastReactionIdRef.current) {
      lastReactionIdRef.current = props.recentReaction.id;
      reactionQueueRef.current.push(props.recentReaction);
    }
  }, [props.recentReaction]);

  useEffect(() => {
    if (props.recentCombo && props.recentCombo.id !== lastComboIdRef.current) {
      lastComboIdRef.current = props.recentCombo.id;
      shockwaveRef.current = {
        active: true,
        elapsed: 0,
        color:
          props.recentCombo.kind === 'disconnect'
            ? 0xe64c3c
            : props.recentCombo.kind === 'champion'
              ? 0xf4c553
              : 0x3be0a4,
      };
    }
  }, [props.recentCombo]);

  useEffect(() => {
    if (props.recentPowerUp && props.recentPowerUp.id !== lastPowerUpIdRef.current) {
      lastPowerUpIdRef.current = props.recentPowerUp.id;
      shockwaveRef.current = {
        active: true,
        elapsed: 0,
        color:
          props.recentPowerUp.powerType === 'freeze'
            ? 0x5cc9f5
            : props.recentPowerUp.powerType === 'shield'
              ? 0xf0a94f
              : 0x2ea87e,
      };
    }
  }, [props.recentPowerUp]);

  useEffect(() => {
    cameraGoalRef.current.userOverrode = false;
    if (props.cameraPreset !== 'auto') {
      const cfg = CAMERA_TARGETS[props.cameraPreset];
      cameraGoalRef.current.pos.set(...cfg.pos);
      cameraGoalRef.current.target.set(...cfg.target);
      cameraGoalRef.current.active = true;
    }
  }, [props.cameraPreset]);

  useEffect(() => {
    if (props.selectedPlayerId) {
      cameraGoalRef.current.userOverrode = false;
    }
  }, [props.selectedPlayerId]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const isMobile = detectMobileViewport();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x120e0c);
    scene.fog = new THREE.FogExp2(0x120e0c, 0.052);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 55);
    camera.position.set(...CAMERA_TARGETS.overview.pos);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl && !isMobile,
      powerPreference: 'high-performance',
      stencil: false,
    });
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.type = isMobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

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

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_TARGETS.overview.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.075;
    controls.enablePan = false;
    controls.minDistance = 3.4;
    controls.maxDistance = 11.2;
    controls.minPolarAngle = 0.22;
    controls.maxPolarAngle = Math.PI / 2.25;
    controls.addEventListener('start', () => {
      cameraGoalRef.current.active = false;
      cameraGoalRef.current.userOverrode = true;
    });

    // ── Warm/Cool Late-Night Café 3-Point Lighting Rig (1 Shadow Caster) ──
    const hemiLight = new THREE.HemisphereLight(0x6d7fa8, 0x26170f, 0.58);
    scene.add(hemiLight);

    const keySpot = new THREE.SpotLight(0xffbd73, 44, 24, Math.PI / 3.1, 0.65, 1.7);
    keySpot.position.set(0, 6.4, 0.25);
    keySpot.target.position.set(0, 0, 0);
    scene.add(keySpot.target);
    keySpot.shadow.bias = -0.0005;
    keySpot.shadow.normalBias = 0.02;
    scene.add(keySpot);

    const lanternLight = new THREE.PointLight(0xff9b42, 6.5, 9, 1.8);
    lanternLight.position.set(0, 1.05, 0);
    scene.add(lanternLight);

    const rimLight = new THREE.DirectionalLight(0x88a8d8, 0.72);
    rimLight.position.set(-6, 4.5, -5.5);
    scene.add(rimLight);

    // ── Shared Procedural Textures & Pooled Materials (Zero Duplication!) ──
    const walnutTex = createWalnutTexture(maxAnisotropy);
    const parquetTex = createParquetTexture(maxAnisotropy);
    const shadowTex = createContactShadowTexture();

    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd8a354,
      metalness: 0.9,
      roughness: 0.24,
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
    const sharedCeramicMat = new THREE.MeshStandardMaterial({
      color: 0xeae0d2,
      roughness: 0.28,
      metalness: 0.05,
    });
    const sharedCremaMat = new THREE.MeshStandardMaterial({
      color: 0x4b2a16,
      roughness: 0.16,
      metalness: 0.1,
    });
    const invisibleProxyMat = new THREE.MeshBasicMaterial({ visible: false });

    // ── Shared Pooled Seat Geometries (Built ONCE, shared across all players) ──
    const seatPadGeo = new THREE.CylinderGeometry(0.42, 0.45, 0.04, 18);
    const seatRingGeo = new THREE.TorusGeometry(0.45, 0.024, 8, 28);
    const saucerGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(0.14, 0),
        new THREE.Vector2(0.24, 0.03),
        new THREE.Vector2(0.22, 0.042),
        new THREE.Vector2(0.12, 0.015),
        new THREE.Vector2(0, 0.015),
      ],
      16
    );
    const cupBodyGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.09, 0.015),
        new THREE.Vector2(0.135, 0.04),
        new THREE.Vector2(0.155, 0.2),
        new THREE.Vector2(0.142, 0.2),
        new THREE.Vector2(0.12, 0.05),
        new THREE.Vector2(0, 0.05),
      ],
      16
    );
    const cupHandleGeo = new THREE.TorusGeometry(0.058, 0.016, 8, 14, Math.PI * 1.1);
    const cremaGeo = new THREE.CircleGeometry(0.135, 14);
    const cupRimGeo = new THREE.TorusGeometry(0.148, 0.006, 6, 18);
    const steamGeo = new THREE.CylinderGeometry(0.03, 0.07, 0.26, 6, 1, true);
    const crownRingGeo = new THREE.TorusGeometry(0.16, 0.024, 8, 20);
    const crownSpikeGeo = new THREE.ConeGeometry(0.036, 0.15, 5);
    const seatHitProxyGeo = new THREE.CylinderGeometry(0.55, 0.55, 1.45, 10);

    // ── Café Floor & Contact Shadow Grounding ──
    const floorGeo = new THREE.CircleGeometry(18, 36);
    const floorMat = new THREE.MeshStandardMaterial({
      map: parquetTex,
      roughness: 0.74,
      metalness: 0.06,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.0;
    floor.receiveShadow = true;
    scene.add(floor);

    const tableShadowGeo = new THREE.PlaneGeometry(7.2, 7.2);
    const tableShadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.75,
    });
    const tableShadow = new THREE.Mesh(tableShadowGeo, tableShadowMat);
    tableShadow.rotation.x = -Math.PI / 2;
    tableShadow.position.y = -1.98;
    scene.add(tableShadow);

    // Background warm bokeh sconces (shared geometries)
    const wallRadius = 11.5;
    const sconceGeo = new THREE.SphereGeometry(0.18, 10, 10);
    const sconceMat = new THREE.MeshBasicMaterial({ color: 0xffc882 });
    const sconceShadeGeo = new THREE.CylinderGeometry(0.14, 0.26, 0.35, 12, 1, true);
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

    // ── Composite Hero Model 1: Round Walnut Café Table ──
    const tableGroup = new THREE.Group();
    const tabletopRadius = 2.95;

    const tableTopGeo = new THREE.CylinderGeometry(tabletopRadius, tabletopRadius - 0.04, 0.18, 44);
    const tableTopMat = new THREE.MeshStandardMaterial({
      map: walnutTex,
      roughness: 0.3,
      metalness: 0.06,
    });
    const tableTop = new THREE.Mesh(tableTopGeo, tableTopMat);
    tableTop.position.y = -0.09;
    tableTop.receiveShadow = true;
    tableTop.castShadow = true;
    tableGroup.add(tableTop);

    const brassRimGeo = new THREE.TorusGeometry(tabletopRadius, 0.045, 10, 56);
    const brassRim = new THREE.Mesh(brassRimGeo, brassMat);
    brassRim.rotation.x = Math.PI / 2;
    brassRim.position.y = -0.05;
    tableGroup.add(brassRim);

    const apronGeo = new THREE.CylinderGeometry(tabletopRadius - 0.32, tabletopRadius - 0.38, 0.16, 32);
    const apron = new THREE.Mesh(apronGeo, darkOakMat);
    apron.position.y = -0.24;
    tableGroup.add(apron);

    const pedGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.45, 0),
        new THREE.Vector2(0.32, 0.2),
        new THREE.Vector2(0.22, 0.55),
        new THREE.Vector2(0.28, 1.05),
        new THREE.Vector2(0.18, 1.45),
        new THREE.Vector2(0.36, 1.78),
      ],
      18
    );
    const pedestal = new THREE.Mesh(pedGeo, darkOakMat);
    pedestal.position.y = -2.0;
    pedestal.castShadow = true;
    tableGroup.add(pedestal);

    const footGeo = new THREE.BoxGeometry(0.16, 0.14, 1.15);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const foot = new THREE.Mesh(footGeo, castIronMat);
      foot.position.set(Math.cos(a) * 0.52, -1.93, Math.sin(a) * 0.52);
      foot.rotation.y = -a + Math.PI / 2;
      tableGroup.add(foot);
    }

    const coasterGeo = new THREE.CylinderGeometry(0.72, 0.76, 0.024, 28);
    const coasterMat = new THREE.MeshStandardMaterial({
      color: 0x221610,
      roughness: 0.45,
      metalness: 0.25,
    });
    const centerCoaster = new THREE.Mesh(coasterGeo, coasterMat);
    centerCoaster.position.y = 0.012;
    centerCoaster.receiveShadow = true;
    tableGroup.add(centerCoaster);

    const coasterRingGeo = new THREE.TorusGeometry(0.74, 0.018, 8, 36);
    const coasterRing = new THREE.Mesh(coasterRingGeo, brassMat);
    coasterRing.rotation.x = Math.PI / 2;
    coasterRing.position.y = 0.025;
    tableGroup.add(coasterRing);
    scene.add(tableGroup);

    // ── Composite Hero Model 2: Overhead Brass Pendant Lamp ──
    const lampGroup = new THREE.Group();
    const cordGeo = new THREE.CylinderGeometry(0.018, 0.018, 4.0, 6);
    const cord = new THREE.Mesh(cordGeo, castIronMat);
    cord.position.y = 7.4;
    lampGroup.add(cord);

    const shadeGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.12, 0.55),
        new THREE.Vector2(0.32, 0.42),
        new THREE.Vector2(0.68, 0.12),
        new THREE.Vector2(0.84, 0),
      ],
      24
    );
    const shadeMat = new THREE.MeshStandardMaterial({
      color: 0xb87e3a,
      metalness: 0.85,
      roughness: 0.28,
      side: THREE.DoubleSide,
    });
    const lampShade = new THREE.Mesh(shadeGeo, shadeMat);
    lampShade.position.y = 5.05;
    lampGroup.add(lampShade);

    const bulbGeo = new THREE.SphereGeometry(0.16, 12, 12);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe4b5 });
    const bulbMesh = new THREE.Mesh(bulbGeo, bulbMat);
    bulbMesh.position.y = 5.22;
    lampGroup.add(bulbMesh);
    scene.add(lampGroup);

    // ── Composite Hero Model 3: Interactive Center Café Lantern & Phase Core ──
    const lanternGroup = new THREE.Group();
    const lanternBaseGeo = new THREE.CylinderGeometry(0.24, 0.28, 0.07, 20);
    const lanternBase = new THREE.Mesh(lanternBaseGeo, brassMat);
    lanternBase.position.y = 0.055;
    lanternGroup.add(lanternBase);

    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xd98a36,
      emissive: 0xd98a36,
      emissiveIntensity: 1.8,
      roughness: 0.2,
      metalness: 0.1,
    });
    const coreGeo = new THREE.OctahedronGeometry(0.16, 1);
    const coreCrystal = new THREE.Mesh(coreGeo, coreMat);
    coreCrystal.position.y = 0.34;
    lanternGroup.add(coreCrystal);

    const glassGeo = new THREE.CylinderGeometry(0.2, 0.22, 0.52, 20, 1, true);
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xfff3df,
      roughness: 0.12,
      metalness: 0.1,
      transparent: true,
      opacity: isSoftwareGl ? 0.28 : 0.34,
      depthWrite: false,
    });
    const glassChimney = new THREE.Mesh(glassGeo, glassMat);
    glassChimney.position.y = 0.34;
    glassChimney.renderOrder = 3;
    lanternGroup.add(glassChimney);

    const lanternCapGeo = new THREE.TorusGeometry(0.2, 0.015, 8, 20);
    const lanternCap = new THREE.Mesh(lanternCapGeo, brassMat);
    lanternCap.rotation.x = Math.PI / 2;
    lanternCap.position.y = 0.6;
    lanternGroup.add(lanternCap);

    // Invisible click proxy for Center Lantern (Layer 1)
    const lanternProxyGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.9, 10);
    const lanternProxy = new THREE.Mesh(lanternProxyGeo, invisibleProxyMat);
    lanternProxy.position.y = 0.42;
    lanternProxy.layers.set(1);
    lanternProxy.userData = { kind: 'lantern' };
    lanternGroup.add(lanternProxy);

    // Countdown orbital ring
    const countdownRingGeo = new THREE.TorusGeometry(0.88, 0.025, 8, 48);
    const countdownRingMat = new THREE.MeshStandardMaterial({
      color: 0xe64c3c,
      emissive: 0xe64c3c,
      emissiveIntensity: 1.6,
      roughness: 0.25,
      metalness: 0.5,
      transparent: true,
      opacity: 0,
    });
    const countdownRing = new THREE.Mesh(countdownRingGeo, countdownRingMat);
    countdownRing.rotation.x = Math.PI / 2;
    countdownRing.position.y = 0.05;
    lanternGroup.add(countdownRing);

    // Combo / Victory Shockwave Ring across the tabletop
    const shockGeo = new THREE.TorusGeometry(0.8, 0.032, 8, 48);
    const shockMat = new THREE.MeshBasicMaterial({
      color: 0xf4c553,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const shockRing = new THREE.Mesh(shockGeo, shockMat);
    shockRing.rotation.x = Math.PI / 2;
    shockRing.position.y = 0.07;
    shockRing.visible = false;
    lanternGroup.add(shockRing);
    // ── Physical 3D Tabletop Items: Orbiting Power Cards, Shield Dome, Trophy Cup & Rain ──
    const powerCardsGroup = new THREE.Group();
    const powerCardGeo = new THREE.BoxGeometry(0.18, 0.26, 0.022);
    const powerCardColors = [0x5cc9f5, 0xf0a94f, 0x2ea87e];
    const powerCardMats = powerCardColors.map(
      (hex) =>
        new THREE.MeshStandardMaterial({
          color: hex,
          emissive: hex,
          emissiveIntensity: 0.55,
          roughness: 0.25,
          metalness: 0.5,
        })
    );
    const powerCardMeshes = powerCardMats.map((mat, idx) => {
      const m = new THREE.Mesh(powerCardGeo, mat);
      const a = (idx / 3) * Math.PI * 2;
      m.position.set(Math.cos(a) * 0.96, 0.28, Math.sin(a) * 0.96);
      powerCardsGroup.add(m);
      return m;
    });
    lanternGroup.add(powerCardsGroup);

    // Hexagonal Gold Shield Dome over central lantern (visible when clueShielded)
    const shieldDomeGeo = new THREE.IcosahedronGeometry(0.68, 1);
    const shieldDomeMat = new THREE.MeshStandardMaterial({
      color: 0xf7ca69,
      emissive: 0xd98a36,
      emissiveIntensity: 0.85,
      wireframe: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const shieldDome = new THREE.Mesh(shieldDomeGeo, shieldDomeMat);
    shieldDome.position.y = 0.42;
    shieldDome.visible = false;
    lanternGroup.add(shieldDome);

    // Composite 3D Championship Trophy Cup (emerges above lantern on Cup finish)
    const trophyGroup = new THREE.Group();
    const trophyCupGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.16, 0),
        new THREE.Vector2(0.14, 0.05),
        new THREE.Vector2(0.05, 0.14),
        new THREE.Vector2(0.06, 0.24),
        new THREE.Vector2(0.22, 0.42),
        new THREE.Vector2(0.24, 0.56),
        new THREE.Vector2(0.2, 0.56),
        new THREE.Vector2(0.16, 0.36),
      ],
      18
    );
    const trophyMat = new THREE.MeshStandardMaterial({
      color: 0xf4c553,
      emissive: 0xd98a36,
      emissiveIntensity: 0.42,
      metalness: 0.92,
      roughness: 0.18,
    });
    const trophyCup = new THREE.Mesh(trophyCupGeo, trophyMat);
    const trophyHandleGeo = new THREE.TorusGeometry(0.09, 0.018, 6, 14, Math.PI);
    const trophyHandleL = new THREE.Mesh(trophyHandleGeo, trophyMat);
    trophyHandleL.position.set(-0.21, 0.44, 0);
    trophyHandleL.rotation.z = Math.PI / 2;
    const trophyHandleR = new THREE.Mesh(trophyHandleGeo, trophyMat);
    trophyHandleR.position.set(0.21, 0.44, 0);
    trophyHandleR.rotation.z = -Math.PI / 2;
    trophyGroup.add(trophyCup, trophyHandleL, trophyHandleR);
    trophyGroup.position.set(0, 0.72, 0);
    trophyGroup.scale.setScalar(0.001);
    trophyGroup.visible = false;
    lanternGroup.add(trophyGroup);

    scene.add(lanternGroup);

    // ── Ambient Warm Café Dust Motes (InstancedMesh, scaled by quality tier) ──
    const maxMotes = 36;
    const moteGeo = new THREE.SphereGeometry(0.024, 5, 5);
    const moteMat = new THREE.MeshBasicMaterial({
      color: 0xffd599,
      transparent: true,
      opacity: 0.52,
    });
    const motes = new THREE.InstancedMesh(moteGeo, moteMat, maxMotes);
    motes.frustumCulled = false;
    const moteSeeds = Array.from({ length: maxMotes }, () => ({
      radius: 0.5 + Math.random() * 4.2,
      angle: Math.random() * Math.PI * 2,
      height: 0.3 + Math.random() * 4.4,
      speed: 0.08 + Math.random() * 0.16,
      phase: Math.random() * Math.PI * 2,
      scale: 0.55 + Math.random() * 0.85,
    }));
    scene.add(motes);

    // ── Rainy Night Theme InstancedMesh Rain Streaks (Active only in 'rainy' theme) ──
    const maxRain = isSoftwareGl ? 32 : 76;
    const rainGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.52, 4);
    const rainMat = new THREE.MeshBasicMaterial({
      color: 0x99d2ff,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, maxRain);
    rainMesh.frustumCulled = false;
    rainMesh.visible = false;
    const rainSeeds = Array.from({ length: maxRain }, () => ({
      radius: 5.0 + Math.random() * 6.5,
      angle: Math.random() * Math.PI * 2,
      yOffset: Math.random() * 9.0,
      speed: 5.5 + Math.random() * 3.5,
    }));
    scene.add(rainMesh);

    // ── Dynamic Seats, Contact Arc, & Floating Reactions ──
    const seatsLayer = new THREE.Group();
    scene.add(seatsLayer);
    const seatMap = new Map<string, SeatVisual>();
    const clickableProxies: THREE.Object3D[] = [lanternProxy];

    let arcMesh: THREE.Mesh | null = null;
    let arcSignature = '';
    const arcSparkGeo = new THREE.SphereGeometry(0.055, 8, 8);
    const arcSparkMat = new THREE.MeshBasicMaterial({ color: 0xffe49e });
    const arcSpark = new THREE.Mesh(arcSparkGeo, arcSparkMat);
    arcSpark.visible = false;
    scene.add(arcSpark);
    let activeArcCurve: THREE.CatmullRomCurve3 | null = null;

    const activeReactions: FloatingReactionItem[] = [];

    // ── Adaptive Quality Tier Manager ──
    let activeTier: ActiveGraphicsTier = isSoftwareGl
      ? 'turbo'
      : propsRef.current.graphicsPreference === 'turbo'
        ? 'turbo'
        : isMobile
          ? 'balanced'
          : 'high';
    let activeMoteCount = maxMotes;
    let showSteam = true;

    function applyGraphicsTier(tier: ActiveGraphicsTier) {
      activeTier = tier;
      const dpr = window.devicePixelRatio || 1;
      if (isSoftwareGl || tier === 'turbo') {
        renderer.setPixelRatio(1);
        renderer.shadowMap.enabled = false;
        keySpot.castShadow = false;
        motes.visible = false;
        activeMoteCount = 0;
        showSteam = false;
      } else if (tier === 'balanced') {
        renderer.setPixelRatio(Math.min(dpr, 1.25));
        renderer.shadowMap.enabled = true;
        keySpot.castShadow = true;
        if (keySpot.shadow.mapSize.x !== 512) {
          keySpot.shadow.mapSize.set(512, 512);
          keySpot.shadow.map?.dispose();
          keySpot.shadow.map = null;
        }
        motes.visible = true;
        activeMoteCount = 18;
        motes.count = activeMoteCount;
        showSteam = true;
      } else {
        renderer.setPixelRatio(Math.min(dpr, 1.65));
        renderer.shadowMap.enabled = true;
        keySpot.castShadow = true;
        if (keySpot.shadow.mapSize.x !== 1024) {
          keySpot.shadow.mapSize.set(1024, 1024);
          keySpot.shadow.map?.dispose();
          keySpot.shadow.map = null;
        }
        motes.visible = true;
        activeMoteCount = maxMotes;
        motes.count = activeMoteCount;
        showSteam = true;
      }
      for (const visual of seatMap.values()) {
        visual.steamMesh.visible = showSteam;
      }
      renderer.shadowMap.needsUpdate = true;
      propsRef.current.onActiveTierChange?.(tier);
    }

    applyGraphicsTier(activeTier);

    function buildPooledCup(cupMat: THREE.Material): THREE.Group {
      const group = new THREE.Group();
      const saucer = new THREE.Mesh(saucerGeo, sharedCeramicMat);
      saucer.receiveShadow = true;
      group.add(saucer);

      const cup = new THREE.Mesh(cupBodyGeo, cupMat);
      cup.castShadow = true;
      cup.receiveShadow = true;
      group.add(cup);

      const handle = new THREE.Mesh(cupHandleGeo, cupMat);
      handle.position.set(0.15, 0.12, 0);
      handle.rotation.z = -Math.PI * 0.55;
      group.add(handle);

      const crema = new THREE.Mesh(cremaGeo, sharedCremaMat);
      crema.rotation.x = -Math.PI / 2;
      crema.position.y = 0.175;
      group.add(crema);

      const rim = new THREE.Mesh(cupRimGeo, brassMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.198;
      group.add(rim);
      return group;
    }

    function buildPooledCrown(): THREE.Group {
      const crown = new THREE.Group();
      const baseRing = new THREE.Mesh(crownRingGeo, brassMat);
      baseRing.rotation.x = Math.PI / 2;
      crown.add(baseRing);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const spike = new THREE.Mesh(crownSpikeGeo, brassMat);
        spike.position.set(Math.cos(a) * 0.155, 0.075, Math.sin(a) * 0.155);
        crown.add(spike);
      }
      return crown;
    }

    function disposeSeatVisual(visual: SeatVisual) {
      seatsLayer.remove(visual.group);
      const idx = clickableProxies.indexOf(visual.hitProxy);
      if (idx >= 0) clickableProxies.splice(idx, 1);
      visual.badgeTexture.dispose();
      visual.badgeMat.dispose();
      visual.ringMat.dispose();
      visual.cupMat.dispose();
      visual.steamMat.dispose();
    }

    function syncSeats(currentProps: CafeArena3DProps) {
      const displayPlayers: PlayerState[] =
        currentProps.isLobbyPreview && currentProps.players.length === 0
          ? DEMO_PLAYERS
          : currentProps.players;

      const activeIds = new Set(displayPlayers.map((p) => p.id));

      for (const [id, visual] of seatMap.entries()) {
        if (!activeIds.has(id)) {
          disposeSeatVisual(visual);
          seatMap.delete(id);
        }
      }

      const count = Math.max(1, displayPlayers.length);
      const seatRadius = 2.28;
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
        const isBot = Boolean(player.isBot);
        const streak = player.streak || 0;
        const ringColor =
          currentProps.teamMode && player.team
            ? player.team === 'amber'
              ? '#F0A94F'
              : '#2EA87E'
            : player.color;
        const sig = `${player.name}|${player.avatar}|${player.color}|${ringColor}|${player.score}|${streak}|${isHost}|${isMe}|${isBot}|${player.disconnected}`;

        let visual = seatMap.get(player.id);
        if (!visual) {
          const group = new THREE.Group();

          const seatPad = new THREE.Mesh(seatPadGeo, darkOakMat);
          seatPad.position.y = 0.02;
          seatPad.receiveShadow = true;
          group.add(seatPad);

          const ringMat = new THREE.MeshStandardMaterial({
            color: ringColor,
            emissive: ringColor,
            emissiveIntensity: 0.7,
            roughness: 0.3,
            metalness: 0.4,
          });
          const ringMesh = new THREE.Mesh(seatRingGeo, ringMat);
          ringMesh.rotation.x = Math.PI / 2;
          ringMesh.position.y = 0.04;
          group.add(ringMesh);

          const cupMat = new THREE.MeshStandardMaterial({
            color: player.color,
            roughness: 0.34,
            metalness: 0.08,
          });
          const cup = buildPooledCup(cupMat);
          cup.position.set(0.18, 0.04, -0.08);
          group.add(cup);

          const steamMat = new THREE.MeshBasicMaterial({
            color: 0xffe9d2,
            transparent: true,
            opacity: 0.16,
            depthWrite: false,
            side: THREE.DoubleSide,
          });
          const steamMesh = new THREE.Mesh(steamGeo, steamMat);
          steamMesh.position.set(0.18, 0.35, -0.08);
          steamMesh.visible = showSteam;
          group.add(steamMesh);

          const crownGroup = buildPooledCrown();
          crownGroup.position.set(0, 1.48, 0);
          crownGroup.visible = isHost;
          group.add(crownGroup);

          const badgeTexture = createPlayerBadgeTexture(
            player.name,
            player.avatar,
            player.color,
            player.score,
            streak,
            isHost,
            isMe,
            isBot,
            player.disconnected
          );
          const badgeMat = new THREE.SpriteMaterial({
            map: badgeTexture,
            transparent: true,
            depthTest: true,
          });
          const badgeSprite = new THREE.Sprite(badgeMat);
          badgeSprite.scale.set(1.5, 0.83, 1);
          badgeSprite.position.set(0, 0.92, 0);
          group.add(badgeSprite);

          // Invisible fast raycast collision cylinder on Layer 1
          const hitProxy = new THREE.Mesh(seatHitProxyGeo, invisibleProxyMat);
          hitProxy.position.y = 0.72;
          hitProxy.layers.set(1);
          hitProxy.userData = { kind: 'seat', playerId: player.id };
          group.add(hitProxy);
          clickableProxies.push(hitProxy);

          group.position.set(x, 0, z);
          seatsLayer.add(group);

          visual = {
            group,
            ringMesh,
            ringMat,
            cupMat,
            steamMesh,
            steamMat,
            crownGroup,
            badgeSprite,
            badgeMat,
            badgeTexture,
            hitProxy,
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
              streak,
              isHost,
              isMe,
              isBot,
              player.disconnected
            );
            visual.badgeMat.map = freshTex;
            visual.badgeMat.needsUpdate = true;
            visual.badgeTexture = freshTex;
            visual.ringMat.color.set(ringColor);
            visual.ringMat.emissive.set(ringColor);
            visual.cupMat.color.set(player.color);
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

      const tubeGeo = new THREE.TubeGeometry(curve, 28, 0.036, 7, false);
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
        const senderSeat = seatMap.get(r.playerId);
        const targetSeat = r.targetPlayerId ? seatMap.get(r.targetPlayerId) : undefined;
        const startPos = senderSeat
          ? senderSeat.basePos.clone().add(new THREE.Vector3(0, 1.15, 0))
          : new THREE.Vector3((Math.random() - 0.5) * 2.5, 1.0, (Math.random() - 0.5) * 2.5);
        const endPos = targetSeat
          ? targetSeat.basePos.clone().add(new THREE.Vector3(0, 1.35, 0))
          : new THREE.Vector3(
              (Math.random() - 0.5) * 0.9,
              2.1 + Math.random() * 0.55,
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
          duration: 1.75,
        });
      }
    }

    // ── High-Performance Layer-1 Raycasting (Click Seats & Center Lantern) ──
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    let pointerDownX = 0;
    let pointerDownY = 0;
    let lastHoverCheck = 0;

    const updatePointerNdc = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (propsRef.current.isLobbyPreview) return;
      const dist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
      if (dist > 8) return; // Dragged camera -> ignore click

      updatePointerNdc(e.clientX, e.clientY);
      raycaster.setFromCamera(_pointer, camera);
      const hits = raycaster.intersectObjects(clickableProxies, false);
      if (hits.length > 0) {
        const data = hits[0].object.userData as { kind?: string; playerId?: string };
        if (data.kind === 'seat' && data.playerId) {
          propsRef.current.onSelectPlayer?.(data.playerId);
          return;
        }
        if (data.kind === 'lantern') {
          shockwaveRef.current = { active: true, elapsed: 0, color: 0xf0a94f };
          cameraGoalRef.current.userOverrode = false;
          propsRef.current.onSelectPlayer?.(null);
          propsRef.current.onLanternClick?.();
          return;
        }
      } else if (propsRef.current.selectedPlayerId) {
        propsRef.current.onSelectPlayer?.(null);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (isMobile || propsRef.current.isLobbyPreview) return;
      const now = performance.now();
      if (now - lastHoverCheck < 70) return;
      lastHoverCheck = now;
      updatePointerNdc(e.clientX, e.clientY);
      raycaster.setFromCamera(_pointer, camera);
      const hits = raycaster.intersectObjects(clickableProxies, false);
      renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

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

    // ── Smart Animation Loop + Adaptive FPS Governor + Tab Visibility Pause ──
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;
    let paused = document.hidden;
    let fpsFrames = 0;
    let fpsAccum = 0;

    function afterDraw(cb: () => void) {
      if (disposed || paused) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed || paused) {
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

    function computeSmartDirectorTarget(cur: CafeArena3DProps) {
      if (cur.selectedPlayerId) {
        const seat = seatMap.get(cur.selectedPlayerId);
        if (seat) {
          _vecD.copy(seat.basePos).normalize();
          _vecA.set(seat.basePos.x + _vecD.x * 2.75, 3.1, seat.basePos.z + _vecD.z * 2.75);
          _vecB.set(seat.basePos.x * 0.65, 0.72, seat.basePos.z * 0.65);
          return true;
        }
      }
      if (cur.phase === 'countdown' && cur.clueAuthorId && cur.connectedPlayerId) {
        const a = seatMap.get(cur.clueAuthorId);
        const b = seatMap.get(cur.connectedPlayerId);
        if (a && b) {
          _vecB.addVectors(a.basePos, b.basePos).multiplyScalar(0.35);
          _vecB.y = 0.85;
          _vecA.set(_vecB.x * 1.4, 4.15, 5.9);
          return true;
        }
      }
      if (cur.phase === 'clue' && cur.clueAuthorId) {
        const authorSeat = seatMap.get(cur.clueAuthorId);
        if (authorSeat) {
          _vecA.set(authorSeat.basePos.x * 0.75, 4.55, 6.45);
          _vecB.set(authorSeat.basePos.x * 0.35, 0.65, authorSeat.basePos.z * 0.35);
          return true;
        }
      }
      _vecA.set(...CAMERA_TARGETS.overview.pos);
      _vecB.set(...CAMERA_TARGETS.overview.target);
      return true;
    }

    function tick() {
      if (disposed || paused) return;
      const rawDt = clock.getDelta();
      const dt = Math.min(rawDt, 0.08);
      const t = clock.getElapsedTime();
      const cur = propsRef.current;

      // Apply user graphics preference immediately if toggled
      if (tierDirtyRef.current) {
        tierDirtyRef.current = false;
        if (cur.graphicsPreference === 'turbo') {
          applyGraphicsTier('turbo');
        } else if (!isSoftwareGl) {
          applyGraphicsTier(isMobile ? 'balanced' : 'high');
        }
        fpsFrames = 0;
        fpsAccum = 0;
      }

      // Adaptive FPS Governor (steps down smoothly if mobile/GPU struggles in Auto mode)
      if (!isSoftwareGl && cur.graphicsPreference === 'auto' && activeTier !== 'turbo' && rawDt > 0 && rawDt < 0.25) {
        fpsFrames += 1;
        fpsAccum += rawDt;
        if (fpsAccum >= 2.5) {
          const avgFps = fpsFrames / fpsAccum;
          if (avgFps < 40 && activeTier === 'high') {
            applyGraphicsTier('balanced');
          } else if (avgFps < 28 && activeTier === 'balanced') {
            applyGraphicsTier('turbo');
          }
          fpsFrames = 0;
          fpsAccum = 0;
        }
      }

      // Event-driven dirty sync (zero allocations on normal frames!)
      if (seatsDirtyRef.current) {
        seatsDirtyRef.current = false;
        syncSeats(cur);
      }
      if (arcDirtyRef.current) {
        arcDirtyRef.current = false;
        syncContactArc(cur);
      }
      if (reactionQueueRef.current.length > 0) {
        spawnQueuedReactions();
      }

      // Camera choreography (Lobby sway / Smart Auto Director / Manual Presets)
      if (cur.isLobbyPreview) {
        const orbitAngle = t * 0.13;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, Math.sin(orbitAngle) * 6.8, 2.2, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, Math.cos(orbitAngle) * 6.8, 2.2, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, 4.4, 2.2, dt);
        controls.target.set(0, 0.55, 0);
      } else if (cur.cameraPreset === 'auto' && !cameraGoalRef.current.userOverrode) {
        if (computeSmartDirectorTarget(cur)) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _vecA.x, 3.4, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _vecA.y, 3.4, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _vecA.z, 3.4, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _vecB.x, 3.6, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _vecB.y, 3.6, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _vecB.z, 3.6, dt);
        }
      } else if (cameraGoalRef.current.active) {
        const gPos = cameraGoalRef.current.pos;
        const gTarget = cameraGoalRef.current.target;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, gPos.x, 4.5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, gPos.y, 4.5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, gPos.z, 4.5, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, gTarget.x, 4.5, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, gTarget.y, 4.5, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, gTarget.z, 4.5, dt);
        if (camera.position.distanceTo(gPos) < 0.04) {
          cameraGoalRef.current.active = false;
        }
      }

      controls.update();

      // Smoothly interpolate Café Lighting Theme (Cozy / Rainy / Neon / Sunset)
      const themeKey: CafeThemeId = cur.cafeTheme || 'cozy';
      const themePalette = THEME_LIGHT_PALETTES[themeKey] || THEME_LIGHT_PALETTES.cozy;
      const themeLerp = Math.min(1, dt * 2.6);
      _colorTmp.setHex(themePalette.bg);
      if (scene.background instanceof THREE.Color) {
        scene.background.lerp(_colorTmp, themeLerp);
      }
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.lerp(_colorTmp, themeLerp);
      }
      _colorTmp.setHex(themePalette.key);
      keySpot.color.lerp(_colorTmp, themeLerp);
      _colorTmp.setHex(themePalette.rim);
      rimLight.color.lerp(_colorTmp, themeLerp);
      _colorTmp.setHex(themePalette.sconce);
      sconceMat.color.lerp(_colorTmp, themeLerp);
      _colorTmp.setHex(themePalette.mote);
      moteMat.color.lerp(_colorTmp, themeLerp);

      // Animate centerpiece crystal & lantern light
      const targetHex = PHASE_COLORS[cur.phase] ?? PHASE_COLORS.setup;
      _colorTmp.setHex(targetHex);
      coreMat.color.lerp(_colorTmp, Math.min(1, dt * 4));
      coreMat.emissive.lerp(_colorTmp, Math.min(1, dt * 4));
      coreCrystal.rotation.y += dt * (cur.phase === 'countdown' ? 2.4 : 0.65);
      coreCrystal.position.y = 0.34 + Math.sin(t * 2.1) * 0.032;

      // Animate 3D orbiting Power Cards around the centerpiece lantern
      powerCardsGroup.rotation.y = t * 0.38;
      for (let i = 0; i < powerCardMeshes.length; i++) {
        const cm = powerCardMeshes[i];
        cm.position.y = 0.28 + Math.sin(t * 2.2 + i * 2.09) * 0.055;
        cm.rotation.y = -powerCardsGroup.rotation.y + t * 0.8 + i;
      }

      // Animate Hexagonal Shield Dome when clueShielded
      const wantShield = Boolean(cur.clueShielded);
      shieldDomeMat.opacity = THREE.MathUtils.damp(shieldDomeMat.opacity, wantShield ? 0.58 : 0, 7, dt);
      shieldDome.visible = shieldDomeMat.opacity > 0.02;
      if (shieldDome.visible) {
        shieldDome.rotation.y += dt * 0.85;
        shieldDome.rotation.x = Math.sin(t * 1.4) * 0.14;
        const sPulse = 1 + Math.sin(t * 4.5) * 0.04;
        shieldDome.scale.setScalar(sPulse);
      }

      // Animate 3D Championship Trophy Cup when tournament finishes
      const wantTrophy = Boolean(cur.showTrophy);
      const nextTrophyScale = THREE.MathUtils.damp(trophyGroup.scale.x, wantTrophy ? 1.15 : 0.001, 5.5, dt);
      trophyGroup.scale.setScalar(nextTrophyScale);
      trophyGroup.visible = nextTrophyScale > 0.03;
      if (trophyGroup.visible) {
        trophyGroup.rotation.y += dt * 1.1;
        trophyGroup.position.y = 0.72 + Math.sin(t * 2.6) * 0.05;
      }

      // Animate Rainy Night InstancedMesh rain streaks
      const showRain = themeKey === 'rainy' && activeTier !== 'turbo';
      rainMesh.visible = showRain;
      if (showRain) {
        for (let i = 0; i < maxRain; i++) {
          const rs = rainSeeds[i];
          const y = 7.5 - ((t * rs.speed + rs.yOffset) % 9.5);
          _dummy.position.set(Math.cos(rs.angle) * rs.radius, y, Math.sin(rs.angle) * rs.radius);
          _dummy.rotation.set(0, 0, 0.08);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          rainMesh.setMatrixAt(i, _dummy.matrix);
        }
        rainMesh.instanceMatrix.needsUpdate = true;
      }

      const flicker = activeTier === 'turbo' ? 0 : Math.sin(t * 7.3) * 0.28 + Math.cos(t * 11.1) * 0.16;
      const shockBoost = shockwaveRef.current.active ? 5.5 : 0;
      lanternLight.intensity = (cur.phase === 'countdown' ? 9.5 : 6.4) + flicker + shockBoost;
      lanternLight.color.lerp(_colorTmp, Math.min(1, dt * 3));

      // Zero-React-Churn 60fps Countdown Orbital Ring
      const showCountdown = cur.phase === 'countdown' && Boolean(cur.countdownEndsAt);
      let countdownProgress = 0;
      if (showCountdown && cur.countdownEndsAt) {
        const remMs = Math.max(0, cur.countdownEndsAt - (Date.now() + cur.clockOffsetMs));
        countdownProgress = Math.min(1, remMs / Math.max(1000, cur.countdownTotalMs));
      }
      countdownRingMat.opacity = THREE.MathUtils.damp(
        countdownRingMat.opacity,
        showCountdown ? 0.92 : 0,
        7,
        dt
      );
      const ringScale = showCountdown ? 0.55 + countdownProgress * 0.6 : 0.8;
      countdownRing.scale.setScalar(THREE.MathUtils.damp(countdownRing.scale.x, ringScale, 8, dt));

      // Combo / Victory / Lantern Shockwave Ring animation
      if (shockwaveRef.current.active) {
        shockwaveRef.current.elapsed += dt;
        const p = shockwaveRef.current.elapsed / 1.15;
        if (p >= 1) {
          shockwaveRef.current.active = false;
          shockRing.visible = false;
          shockMat.opacity = 0;
        } else {
          shockRing.visible = true;
          shockMat.color.setHex(shockwaveRef.current.color);
          shockRing.scale.setScalar(0.6 + p * 3.1);
          shockMat.opacity = (1 - p) * 0.85;
        }
      }

      // Animate seats (smooth positioning, live voice halo via Ref, selected highlight, steam)
      const voiceLevels = cur.speakingLevelsRef.current;
      for (const [id, visual] of seatMap.entries()) {
        visual.group.position.x = THREE.MathUtils.damp(visual.group.position.x, visual.basePos.x, 5.5, dt);
        visual.group.position.z = THREE.MathUtils.damp(visual.group.position.z, visual.basePos.z, 5.5, dt);

        const voiceLevel = voiceLevels[id] || 0;
        const isClueAuthor = cur.clueAuthorId === id;
        const isConnector = cur.connectedPlayerId === id;
        const isSelected = cur.selectedPlayerId === id;

        const targetEmissive =
          voiceLevel > 0.08
            ? 1.8 + voiceLevel * 2.4
            : isSelected
              ? 2.2
              : isClueAuthor || isConnector
                ? 1.75
                : 0.45;
        visual.ringMat.emissiveIntensity = THREE.MathUtils.damp(
          visual.ringMat.emissiveIntensity,
          targetEmissive,
          8,
          dt
        );
        const ringPulse =
          1 + voiceLevel * 0.16 + (isSelected ? 0.12 : isClueAuthor ? Math.sin(t * 5) * 0.05 : 0);
        visual.ringMesh.scale.set(ringPulse, ringPulse, 1);

        if (visual.crownGroup.visible) {
          visual.crownGroup.rotation.y += dt * 0.9;
          visual.crownGroup.position.y = 1.48 + Math.sin(t * 2.5) * 0.04;
        }

        if (showSteam) {
          const cycle = (t * 0.14 + visual.angle) % 0.22;
          visual.steamMesh.position.y = 0.34 + cycle;
          visual.steamMat.opacity = 0.16 * (1 - cycle / 0.22);
        }
      }

      if (activeArcCurve && arcSpark.visible) {
        const u = (t * 0.85) % 1;
        activeArcCurve.getPointAt(u, _vecC);
        arcSpark.position.copy(_vecC);
      }

      if (activeMoteCount > 0 && motes.visible) {
        for (let i = 0; i < activeMoteCount; i++) {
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
      }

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

    const onVisibilityChange = () => {
      paused = document.hidden;
      if (paused) {
        cancelAnimationFrame(frameId);
        window.clearTimeout(frameId);
      } else if (!disposed) {
        clock.getDelta(); // Flush hidden elapsed gap
        tick();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    if (!paused) tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      resizeObs.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);

      for (const visual of seatMap.values()) {
        disposeSeatVisual(visual);
      }
      seatMap.clear();

      for (const r of activeReactions) {
        (r.sprite.material as THREE.SpriteMaterial).dispose();
        r.texture.dispose();
      }
      activeReactions.length = 0;

      if (arcMesh) {
        arcMesh.geometry.dispose();
        (arcMesh.material as THREE.Material).dispose();
      }

      // Dispose all pooled geometries, materials, and textures cleanly (Zero GPU leak!)
      [
        seatPadGeo, seatRingGeo, saucerGeo, cupBodyGeo, cupHandleGeo, cremaGeo, cupRimGeo,
        steamGeo, crownRingGeo, crownSpikeGeo, seatHitProxyGeo, floorGeo, tableShadowGeo,
        sconceGeo, sconceShadeGeo, tableTopGeo, brassRimGeo, apronGeo, pedGeo, footGeo,
        coasterGeo, coasterRingGeo, cordGeo, shadeGeo, bulbGeo, lanternBaseGeo, coreGeo,
        glassGeo, lanternCapGeo, lanternProxyGeo, countdownRingGeo, shockGeo, moteGeo, arcSparkGeo,
        powerCardGeo, shieldDomeGeo, trophyCupGeo, trophyHandleGeo, rainGeo,
      ].forEach((g) => g.dispose());

      [
        brassMat, darkOakMat, castIronMat, sharedCeramicMat, sharedCremaMat, invisibleProxyMat,
        floorMat, tableShadowMat, sconceMat, tableTopMat, coasterMat, shadeMat, bulbMat,
        coreMat, glassMat, countdownRingMat, shockMat, moteMat, arcSparkMat,
        ...powerCardMats, shieldDomeMat, trophyMat, rainMat,
      ].forEach((m) => m.dispose());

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
