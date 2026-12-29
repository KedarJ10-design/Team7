'use client';

import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export interface SyndicateOrbitalCanvasProps {
  theme?: 'light' | 'dark';
  className?: string;
  pulseCount?: number;
  status?: 'idle' | 'error' | 'unlocking';
}

interface RingSpec {
  radius: number;
  tube: number;
  tiltX: number;
  tiltY: number;
  tiltZ: number;
  speed: number;
  role: 'structural' | 'bronze' | 'teal';
  nodeAngle: number;
  nodeRadius: number;
  nodeRole: 'teal' | 'bronze' | 'pearl';
}

const RING_SPECS: RingSpec[] = [
  {
    radius: 1.24,
    tube: 0.022,
    tiltX: 0.58,
    tiltY: 0.24,
    tiltZ: -0.32,
    speed: 0.115,
    role: 'structural',
    nodeAngle: 0.4,
    nodeRadius: 0.072,
    nodeRole: 'pearl',
  },
  {
    radius: 1.56,
    tube: 0.036,
    tiltX: -0.44,
    tiltY: 0.52,
    tiltZ: 0.28,
    speed: -0.088,
    role: 'bronze',
    nodeAngle: 2.15,
    nodeRadius: 0.088,
    nodeRole: 'bronze',
  },
  {
    radius: 1.88,
    tube: 0.02,
    tiltX: 0.86,
    tiltY: -0.36,
    tiltZ: 0.48,
    speed: 0.072,
    role: 'structural',
    nodeAngle: 4.1,
    nodeRadius: 0.074,
    nodeRole: 'teal',
  },
  {
    radius: 2.22,
    tube: 0.034,
    tiltX: -0.26,
    tiltY: -0.64,
    tiltZ: -0.42,
    speed: -0.064,
    role: 'teal',
    nodeAngle: 1.15,
    nodeRadius: 0.098,
    nodeRole: 'teal',
  },
  {
    radius: 2.56,
    tube: 0.03,
    tiltX: 0.68,
    tiltY: 0.38,
    tiltZ: -0.74,
    speed: 0.052,
    role: 'bronze',
    nodeAngle: 3.45,
    nodeRadius: 0.084,
    nodeRole: 'bronze',
  },
  {
    radius: 2.92,
    tube: 0.019,
    tiltX: -0.72,
    tiltY: 0.18,
    tiltZ: 0.62,
    speed: -0.044,
    role: 'structural',
    nodeAngle: 5.25,
    nodeRadius: 0.078,
    nodeRole: 'pearl',
  },
  {
    radius: 3.28,
    tube: 0.017,
    tiltX: 0.34,
    tiltY: -0.48,
    tiltZ: 0.19,
    speed: 0.036,
    role: 'structural',
    nodeAngle: 0.05,
    nodeRadius: 0.082,
    nodeRole: 'teal',
  },
];

const MAX_PARALLAX_RAD = (10 * Math.PI) / 180;

function readDocumentTheme(propTheme?: 'light' | 'dark'): 'light' | 'dark' {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.dataset.theme;
    if (attr === 'dark' || attr === 'light') {
      return attr;
    }
  }
  return propTheme ?? 'light';
}

interface MaterialPaletteRefs {
  structuralMat: THREE.MeshPhysicalMaterial;
  bronzeMat: THREE.MeshPhysicalMaterial;
  tealMat: THREE.MeshPhysicalMaterial;
  coreMat: THREE.MeshPhysicalMaterial;
  innerCoreMat: THREE.MeshPhysicalMaterial;
  wireMat: THREE.LineBasicMaterial;
  nodeTealMat: THREE.MeshPhysicalMaterial;
  nodeBronzeMat: THREE.MeshPhysicalMaterial;
  nodePearlMat: THREE.MeshPhysicalMaterial;
  keyLight: THREE.DirectionalLight;
  fillLight: THREE.DirectionalLight;
  rimLight: THREE.PointLight;
  hemiLight: THREE.HemisphereLight;
  renderer: THREE.WebGLRenderer;
}

function applyThemeMaterials(refs: MaterialPaletteRefs, activeTheme: 'light' | 'dark') {
  if (activeTheme === 'dark') {
    // Mercedes-AMG Petronas F1 W15 Livery: Exposed Carbon-Titanium + Petronas Aero Turquoise + AMG Brushed Silver + 3% INEOS Crimson
    refs.structuralMat.color.set('#242C31');
    refs.structuralMat.metalness = 0.78;
    refs.structuralMat.roughness = 0.28;
    refs.structuralMat.clearcoat = 0.55;
    refs.structuralMat.clearcoatRoughness = 0.2;
    refs.structuralMat.envMapIntensity = 1.45;

    refs.bronzeMat.color.set('#CFD9E0');
    refs.bronzeMat.metalness = 0.9;
    refs.bronzeMat.roughness = 0.18;
    refs.bronzeMat.clearcoat = 0.65;
    refs.bronzeMat.clearcoatRoughness = 0.14;
    refs.bronzeMat.envMapIntensity = 1.5;

    refs.tealMat.color.set('#00D2BE');
    refs.tealMat.metalness = 0.5;
    refs.tealMat.roughness = 0.16;
    refs.tealMat.clearcoat = 0.82;
    refs.tealMat.clearcoatRoughness = 0.1;
    refs.tealMat.emissive.set('#00D2BE');
    refs.tealMat.emissiveIntensity = 0.18;
    refs.tealMat.envMapIntensity = 1.4;

    refs.coreMat.color.set('#0D1215');
    refs.coreMat.metalness = 0.62;
    refs.coreMat.roughness = 0.22;
    refs.coreMat.clearcoat = 0.9;
    refs.coreMat.clearcoatRoughness = 0.1;
    refs.coreMat.envMapIntensity = 1.5;

    refs.innerCoreMat.color.set('#E1263E');
    refs.innerCoreMat.metalness = 0.78;
    refs.innerCoreMat.roughness = 0.18;
    refs.innerCoreMat.emissive.set('#E1263E');
    refs.innerCoreMat.emissiveIntensity = 0.24;

    refs.wireMat.color.set('#00D2BE');
    refs.wireMat.opacity = 0.54;

    refs.nodeTealMat.color.set('#00D2BE');
    refs.nodeTealMat.metalness = 0.5;
    refs.nodeTealMat.roughness = 0.16;
    refs.nodeTealMat.clearcoat = 0.8;
    refs.nodeTealMat.emissive.set('#00D2BE');
    refs.nodeTealMat.emissiveIntensity = 0.2;

    refs.nodeBronzeMat.color.set('#E1263E');
    refs.nodeBronzeMat.metalness = 0.65;
    refs.nodeBronzeMat.roughness = 0.18;
    refs.nodeBronzeMat.clearcoat = 0.85;
    refs.nodeBronzeMat.emissive.set('#E1263E');
    refs.nodeBronzeMat.emissiveIntensity = 0.16;

    refs.nodePearlMat.color.set('#EFF5F9');
    refs.nodePearlMat.metalness = 0.86;
    refs.nodePearlMat.roughness = 0.16;
    refs.nodePearlMat.clearcoat = 0.7;

    refs.keyLight.color.set('#EFF5F9');
    refs.keyLight.intensity = 2.35;
    refs.fillLight.color.set('#00D2BE');
    refs.fillLight.intensity = 1.45;
    refs.rimLight.color.set('#E1263E');
    refs.rimLight.intensity = 0.55;
    refs.hemiLight.color.set('#CFD9E0');
    refs.hemiLight.groundColor.set('#0D1215');
    refs.hemiLight.intensity = 0.9;
    refs.renderer.toneMappingExposure = 1.18;
  } else {
    // Light Mode: Fresh Emerald-Jade Green Hero Ring + Burnished Copper Rings + Brushed Warm Graphite + Crisp Porcelain Core
    refs.structuralMat.color.set('#6B665F');
    refs.structuralMat.metalness = 0.54;
    refs.structuralMat.roughness = 0.3;
    refs.structuralMat.clearcoat = 0.45;
    refs.structuralMat.clearcoatRoughness = 0.22;
    refs.structuralMat.envMapIntensity = 1.12;

    refs.bronzeMat.color.set('#C86D24');
    refs.bronzeMat.metalness = 0.85;
    refs.bronzeMat.roughness = 0.2;
    refs.bronzeMat.clearcoat = 0.4;
    refs.bronzeMat.clearcoatRoughness = 0.16;
    refs.bronzeMat.envMapIntensity = 1.35;

    refs.tealMat.color.set('#1F9D68');
    refs.tealMat.metalness = 0.44;
    refs.tealMat.roughness = 0.22;
    refs.tealMat.clearcoat = 0.7;
    refs.tealMat.clearcoatRoughness = 0.14;
    refs.tealMat.emissive.set('#000000');
    refs.tealMat.emissiveIntensity = 0;
    refs.tealMat.envMapIntensity = 1.35;

    refs.coreMat.color.set('#FFFFFF');
    refs.coreMat.metalness = 0.08;
    refs.coreMat.roughness = 0.16;
    refs.coreMat.clearcoat = 0.88;
    refs.coreMat.clearcoatRoughness = 0.12;
    refs.coreMat.envMapIntensity = 1.15;

    refs.innerCoreMat.color.set('#C86D24');
    refs.innerCoreMat.metalness = 0.85;
    refs.innerCoreMat.roughness = 0.2;
    refs.innerCoreMat.emissive.set('#000000');
    refs.innerCoreMat.emissiveIntensity = 0;

    refs.wireMat.color.set('#3E3A34');
    refs.wireMat.opacity = 0.44;

    refs.nodeTealMat.color.set('#6BD968');
    refs.nodeTealMat.metalness = 0.3;
    refs.nodeTealMat.roughness = 0.2;
    refs.nodeTealMat.clearcoat = 0.85;
    refs.nodeTealMat.emissive.set('#6BD968');
    refs.nodeTealMat.emissiveIntensity = 0.08;

    refs.nodeBronzeMat.color.set('#DF8E38');
    refs.nodeBronzeMat.metalness = 0.84;
    refs.nodeBronzeMat.roughness = 0.18;
    refs.nodeBronzeMat.clearcoat = 0.45;
    refs.nodeBronzeMat.emissive.set('#5C3110');
    refs.nodeBronzeMat.emissiveIntensity = 0.05;

    refs.nodePearlMat.color.set('#5C5750');
    refs.nodePearlMat.metalness = 0.72;
    refs.nodePearlMat.roughness = 0.22;
    refs.nodePearlMat.clearcoat = 0.65;

    refs.keyLight.color.set('#FFFDF9');
    refs.keyLight.intensity = 2.25;
    refs.fillLight.color.set('#E6F7EE');
    refs.fillLight.intensity = 0.95;
    refs.rimLight.color.set('#DF8E38');
    refs.rimLight.intensity = 1.15;
    refs.hemiLight.color.set('#FFFFFF');
    refs.hemiLight.groundColor.set('#DDD8D0');
    refs.hemiLight.intensity = 1.25;
    refs.renderer.toneMappingExposure = 1.08;
  }

  refs.structuralMat.needsUpdate = true;
  refs.bronzeMat.needsUpdate = true;
  refs.tealMat.needsUpdate = true;
  refs.coreMat.needsUpdate = true;
  refs.innerCoreMat.needsUpdate = true;
  refs.wireMat.needsUpdate = true;
  refs.nodeTealMat.needsUpdate = true;
  refs.nodeBronzeMat.needsUpdate = true;
  refs.nodePearlMat.needsUpdate = true;
}

function ArchitecturalSvgFallback({ theme }: { theme: 'light' | 'dark' }) {
  const isDark = theme === 'dark';
  const structuralStroke = isDark ? '#3B474F' : '#6B665F';
  const greenRingStroke = isDark ? '#00D2BE' : '#1F9D68';
  const greenHighlightStroke = isDark ? '#00D2BE' : '#9FE870';
  const copperRingStroke = isDark ? '#CFD9E0' : '#C26F28';
  const coreFill = isDark ? '#0D1215' : '#FFFFFF';
  const coreStroke = isDark ? '#00D2BE' : '#3E3A34';
  const coreCenterFill = isDark ? '#E1263E' : '#9FE870';
  const coreCenterStroke = isDark ? '#E1263E' : '#1F9D68';
  const greenNodeFill = isDark ? '#00D2BE' : '#6BD968';
  const copperNodeFill = isDark ? '#E1263E' : '#DF8E38';
  const pearlNodeFill = isDark ? '#EFF5F9' : '#6B665F';

  return (
    <div
      aria-hidden="true"
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        pointerEvents: 'none',
        userSelect: 'none',
      }}
    >
      <svg
        viewBox="0 0 640 640"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{
          width: 'min(94%, 520px)',
          height: 'min(94%, 520px)',
          overflow: 'visible',
        }}
      >
        {/* Architectural calibration crosshairs */}
        <line x1="320" y1="36" x2="320" y2="604" stroke="var(--border-subtle)" strokeWidth="1" strokeDasharray="3 6" />
        <line x1="36" y1="320" x2="604" y2="320" stroke="var(--border-subtle)" strokeWidth="1" strokeDasharray="3 6" />

        {/* 7 Asymmetrically Tilted Precision Orbital Rings */}
        <ellipse cx="320" cy="320" rx="262" ry="152" transform="rotate(-14 320 320)" stroke={structuralStroke} strokeOpacity={isDark ? '0.68' : '0.52'} strokeWidth="1.25" />
        <ellipse cx="320" cy="320" rx="234" ry="118" transform="rotate(28 320 320)" stroke={structuralStroke} strokeOpacity={isDark ? '0.62' : '0.46'} strokeWidth="1.2" />
        <ellipse cx="320" cy="320" rx="206" ry="142" transform="rotate(-42 320 320)" stroke={copperRingStroke} strokeOpacity="0.82" strokeWidth="1.85" />
        <ellipse cx="320" cy="320" rx="176" ry="128" transform="rotate(16 320 320)" stroke={greenRingStroke} strokeOpacity="0.92" strokeWidth="2.1" />
        <ellipse cx="320" cy="320" rx="148" ry="86" transform="rotate(56 320 320)" stroke={structuralStroke} strokeOpacity={isDark ? '0.65' : '0.5'} strokeWidth="1.2" />
        <ellipse cx="320" cy="320" rx="122" ry="102" transform="rotate(-24 320 320)" stroke={copperRingStroke} strokeOpacity="0.78" strokeWidth="1.75" />
        <ellipse cx="320" cy="320" rx="94" ry="64" transform="rotate(38 320 320)" stroke={greenHighlightStroke} strokeOpacity="0.82" strokeWidth="1.4" />

        {/* Central Faceted Architectural Core */}
        <g transform="translate(320 320)">
          <polygon
            points="0,-52 45,-26 45,26 0,52 -45,26 -45,-26"
            fill={coreFill}
            fillOpacity="0.96"
            stroke={coreStroke}
            strokeOpacity="0.56"
            strokeWidth="1.3"
          />
          <polygon
            points="0,-52 28,0 0,52 -28,0"
            fill="none"
            stroke={coreStroke}
            strokeOpacity="0.42"
            strokeWidth="0.95"
          />
          <line x1="-45" y1="-26" x2="45" y2="26" stroke={coreStroke} strokeOpacity="0.28" strokeWidth="0.95" />
          <line x1="45" y1="-26" x2="-45" y2="26" stroke={coreStroke} strokeOpacity="0.28" strokeWidth="0.95" />
          <circle cx="0" cy="0" r="7.5" fill={coreCenterFill} stroke={coreCenterStroke} strokeWidth="1.5" />
        </g>

        {/* 7 Syndicate Member Orbital Nodes */}
        <circle cx="566" cy="256" r="6" fill={greenNodeFill} stroke={greenRingStroke} strokeWidth="1.2" />
        <circle cx="118" cy="212" r="5.5" fill={pearlNodeFill} />
        <circle cx="446" cy="164" r="6.5" fill={copperNodeFill} />
        <circle cx="152" cy="368" r="7" fill={greenNodeFill} stroke={greenRingStroke} strokeWidth="1.2" />
        <circle cx="428" cy="456" r="5.5" fill={copperNodeFill} />
        <circle cx="240" cy="196" r="5.5" fill={greenHighlightStroke} stroke={greenRingStroke} strokeWidth="1" />
        <circle cx="384" cy="272" r="5.5" fill={pearlNodeFill} />
      </svg>
    </div>
  );
}

function subscribeReducedMotion(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  motionQuery.addEventListener('change', callback);
  return () => motionQuery.removeEventListener('change', callback);
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function SyndicateOrbitalCanvas({
  theme,
  className,
  pulseCount = 0,
  status = 'idle',
}: SyndicateOrbitalCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const materialRefs = useRef<MaterialPaletteRefs | null>(null);
  const themeRef = useRef<'light' | 'dark' | undefined>(theme);
  const pulseVelRef = useRef(0);
  const lastPulseCountRef = useRef(pulseCount);
  const statusRef = useRef<'idle' | 'error' | 'unlocking'>(status);
  const errorFlashRef = useRef(0);
  const unlockProgressRef = useRef(0);
  const [domTheme, setDomTheme] = useState<'light' | 'dark'>(() => readDocumentTheme(theme));
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false
  );
  const [webglFailed, setWebglFailed] = useState(false);

  const resolvedTheme: 'light' | 'dark' = theme ?? domTheme;
  const showFallback = reducedMotion || webglFailed;

  // Keystroke core micro-pulse
  useEffect(() => {
    if (pulseCount !== lastPulseCountRef.current) {
      lastPulseCountRef.current = pulseCount;
      pulseVelRef.current = Math.min(0.65, pulseVelRef.current + 0.16);
    }
  }, [pulseCount]);

  // Auth visual state transitions (error tremor / unlock glide)
  useEffect(() => {
    statusRef.current = status;
    if (status === 'error') {
      errorFlashRef.current = 1.0;
    } else if (status === 'idle') {
      unlockProgressRef.current = 0;
    }
  }, [status]);

  // React to explicit theme prop updates instantaneously without recreating WebGL context
  useEffect(() => {
    themeRef.current = theme;
    const nextTheme = theme ?? readDocumentTheme();
    if (!materialRefs.current) return;
    applyThemeMaterials(materialRefs.current, nextTheme);
  }, [theme]);

  useEffect(() => {
    if (typeof window === 'undefined' || showFallback) return;

    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    let pmrem: THREE.PMREMGenerator | null = null;
    let envRT: THREE.WebGLRenderTarget | null = null;
    let rafId: number | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let themeObserver: MutationObserver | null = null;

    const geometriesToDispose: THREE.BufferGeometry[] = [];
    const materialsToDispose: THREE.Material[] = [];

    try {
      const isCompactViewport = window.innerWidth <= 900;
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: isCompactViewport ? 'default' : 'high-performance',
      });

      const gl = renderer.getContext();
      if (!gl) {
        throw new Error('WebGL context unavailable');
      }

      const handleContextLost = (event: Event) => {
        event.preventDefault();
        setWebglFailed(true);
      };
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);

      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.setClearColor(0x000000, 0);

      const initialWidth = Math.max(container.clientWidth, 1);
      const initialHeight = Math.max(container.clientHeight, 1);
      renderer.setSize(initialWidth, initialHeight, false);

      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();

      const camera = new THREE.PerspectiveCamera(35, initialWidth / initialHeight, 0.1, 100);
      camera.position.set(0, 0, 14);

      // Mobile GPUs lacking float/half-float FBOs may throw in PMREMGenerator; degrade gracefully to studio lights
      try {
        pmrem = new THREE.PMREMGenerator(renderer);
        const roomEnv = new RoomEnvironment();
        envRT = pmrem.fromScene(roomEnv, 0.04);
        scene.environment = envRT.texture;
        roomEnv.dispose();
      } catch {
        if (envRT) {
          envRT.dispose();
          envRT = null;
        }
        if (pmrem) {
          pmrem.dispose();
          pmrem = null;
        }
      }

      // Studio lighting rig
      const keyLight = new THREE.DirectionalLight('#FFFDF9', 2.25);
      keyLight.position.set(5.5, 6.5, 7.5);
      scene.add(keyLight);

      const fillLight = new THREE.DirectionalLight('#E6F7EE', 0.95);
      fillLight.position.set(-6.0, -3.5, 4.5);
      scene.add(fillLight);

      const rimLight = new THREE.PointLight('#DF8E38', 1.15, 28);
      rimLight.position.set(0.5, 4.2, -5.5);
      scene.add(rimLight);

      const hemiLight = new THREE.HemisphereLight('#FFFFFF', '#DDD8D0', 1.25);
      scene.add(hemiLight);

      // Shared physical materials (mutated in-place on theme toggle)
      const structuralMat = new THREE.MeshPhysicalMaterial({
        color: '#6B665F',
        roughness: 0.3,
        metalness: 0.54,
        clearcoat: 0.45,
        clearcoatRoughness: 0.22,
      });

      const bronzeMat = new THREE.MeshPhysicalMaterial({
        color: '#C86D24',
        roughness: 0.2,
        metalness: 0.85,
        clearcoat: 0.4,
        clearcoatRoughness: 0.16,
      });

      const tealMat = new THREE.MeshPhysicalMaterial({
        color: '#1F9D68',
        roughness: 0.22,
        metalness: 0.44,
        clearcoat: 0.7,
        clearcoatRoughness: 0.14,
      });

      const coreMat = new THREE.MeshPhysicalMaterial({
        color: '#FFFFFF',
        roughness: 0.16,
        metalness: 0.08,
        clearcoat: 0.88,
        clearcoatRoughness: 0.12,
        flatShading: true,
      });

      const innerCoreMat = new THREE.MeshPhysicalMaterial({
        color: '#C86D24',
        roughness: 0.2,
        metalness: 0.85,
        flatShading: true,
      });

      const wireMat = new THREE.LineBasicMaterial({
        color: '#3E3A34',
        transparent: true,
        opacity: 0.44,
      });

      const nodeTealMat = new THREE.MeshPhysicalMaterial({
        color: '#6BD968',
        roughness: 0.2,
        metalness: 0.3,
        clearcoat: 0.85,
      });

      const nodeBronzeMat = new THREE.MeshPhysicalMaterial({
        color: '#DF8E38',
        roughness: 0.18,
        metalness: 0.84,
        clearcoat: 0.45,
      });

      const nodePearlMat = new THREE.MeshPhysicalMaterial({
        color: '#5C5750',
        roughness: 0.22,
        metalness: 0.72,
        clearcoat: 0.65,
      });

      materialsToDispose.push(
        structuralMat,
        bronzeMat,
        tealMat,
        coreMat,
        innerCoreMat,
        wireMat,
        nodeTealMat,
        nodeBronzeMat,
        nodePearlMat
      );

      const refs: MaterialPaletteRefs = {
        structuralMat,
        bronzeMat,
        tealMat,
        coreMat,
        innerCoreMat,
        wireMat,
        nodeTealMat,
        nodeBronzeMat,
        nodePearlMat,
        keyLight,
        fillLight,
        rimLight,
        hemiLight,
        renderer,
      };
      materialRefs.current = refs;
      applyThemeMaterials(refs, readDocumentTheme(themeRef.current));

      // Master group for gentle float + cursor parallax
      const astrolabeRoot = new THREE.Group();
      // Centered in the open upper-center of the left stage above the bottom-left masthead
      astrolabeRoot.position.set(0, 0.14, 0);
      scene.add(astrolabeRoot);

      const parallaxGroup = new THREE.Group();
      astrolabeRoot.add(parallaxGroup);

      // Central Faceted Architectural Core
      const coreGroup = new THREE.Group();
      const coreGeo = new THREE.IcosahedronGeometry(0.68, 0);
      const coreMesh = new THREE.Mesh(coreGeo, coreMat);
      coreGroup.add(coreMesh);

      const edgesGeo = new THREE.EdgesGeometry(coreGeo);
      const wireOverlay = new THREE.LineSegments(edgesGeo, wireMat);
      wireOverlay.scale.setScalar(1.015);
      coreGroup.add(wireOverlay);

      const innerCoreGeo = new THREE.OctahedronGeometry(0.28, 0);
      const innerCoreMesh = new THREE.Mesh(innerCoreGeo, innerCoreMat);
      coreGroup.add(innerCoreMesh);

      geometriesToDispose.push(coreGeo, edgesGeo, innerCoreGeo);
      parallaxGroup.add(coreGroup);

      // 7 Precision Torus Rings + 7 Orbiting Syndicate Member Nodes
      const ringSpinners: Array<{
        tiltPivot: THREE.Group;
        baseTiltX: number;
        baseTiltY: number;
        baseTiltZ: number;
        group: THREE.Group;
        speed: number;
      }> = [];

      const materialForRing = (role: RingSpec['role']) => {
        if (role === 'bronze') return bronzeMat;
        if (role === 'teal') return tealMat;
        return structuralMat;
      };

      const materialForNode = (role: RingSpec['nodeRole']) => {
        if (role === 'bronze') return nodeBronzeMat;
        if (role === 'teal') return nodeTealMat;
        return nodePearlMat;
      };

      const sphereSegments = isCompactViewport ? 18 : 28;
      const torusRadialSegs = isCompactViewport ? 16 : 24;
      const torusTubularSegs = isCompactViewport ? 72 : 128;

      const sharedUnitSphere = new THREE.SphereGeometry(1, sphereSegments, sphereSegments);
      const sharedCollarGeo = new THREE.TorusGeometry(0.145, 0.012, 12, isCompactViewport ? 32 : 48);
      geometriesToDispose.push(sharedUnitSphere, sharedCollarGeo);

      RING_SPECS.forEach((spec, idx) => {
        const tiltPivot = new THREE.Group();
        tiltPivot.rotation.set(spec.tiltX, spec.tiltY, spec.tiltZ);

        const spinGroup = new THREE.Group();

        const torusGeo = new THREE.TorusGeometry(spec.radius, spec.tube, torusRadialSegs, torusTubularSegs);
        geometriesToDispose.push(torusGeo);
        const torusMesh = new THREE.Mesh(torusGeo, materialForRing(spec.role));
        spinGroup.add(torusMesh);

        // Orbiting member sphere mounted on the ring plane
        const nodeMesh = new THREE.Mesh(sharedUnitSphere, materialForNode(spec.nodeRole));
        nodeMesh.scale.setScalar(spec.nodeRadius);
        const nx = Math.cos(spec.nodeAngle) * spec.radius;
        const ny = Math.sin(spec.nodeAngle) * spec.radius;
        nodeMesh.position.set(nx, ny, 0);
        spinGroup.add(nodeMesh);

        // Subtle horological collar around the central 75% Safe Floor teal node
        if (idx === 3) {
          const collar = new THREE.Mesh(sharedCollarGeo, bronzeMat);
          collar.position.set(nx, ny, 0);
          collar.rotation.x = Math.PI * 0.35;
          spinGroup.add(collar);
        }

        tiltPivot.add(spinGroup);
        parallaxGroup.add(tiltPivot);
        ringSpinners.push({
          tiltPivot,
          baseTiltX: spec.tiltX,
          baseTiltY: spec.tiltY,
          baseTiltZ: spec.tiltZ,
          group: spinGroup,
          speed: spec.speed,
        });
      });

      // Theme DOM observer (instant material swap without WebGL reload)
      themeObserver = new MutationObserver(() => {
        const nextTheme = readDocumentTheme(themeRef.current);
        setDomTheme(nextTheme);
        if (materialRefs.current) {
          applyThemeMaterials(materialRefs.current, nextTheme);
        }
      });
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme'],
      });

      // Responsive full-viewport framing with left-center desktop offset & zero edge clipping
      let baseX = 0;
      let baseY = 0.14;
      let baseCameraZ = 14;
      const errorCrimson = new THREE.Color('#E1263E');
      const lightWireBase = new THREE.Color('#3E3A34');
      const darkWireBase = new THREE.Color('#00D2BE');

      const updateSize = () => {
        if (!renderer || !container) return;
        const w = Math.max(container.clientWidth, 1);
        const h = Math.max(container.clientHeight, 1);
        const aspect = w / h;
        camera.aspect = aspect;

        const isMobileStage = window.innerWidth <= 900;
        const boundingRadius = 3.72; // outermost ring 3.28 + node + tilt + slight Y offset
        const vFovRad = (camera.fov * Math.PI) / 180;
        const hFovRad = 2 * Math.atan(Math.tan(vFovRad / 2) * aspect);
        const distV = boundingRadius / Math.sin(vFovRad / 2);
        const distH = boundingRadius / Math.sin(hFovRad / 2);
        baseCameraZ = Math.max(distV, distH) * (isMobileStage ? 1.03 : 1.16);
        camera.position.z = baseCameraZ * (1 - unlockProgressRef.current * 0.12);

        const halfH = baseCameraZ * Math.tan(vFovRad / 2);
        const halfW = halfH * aspect;
        const maxSafeShift = Math.max(0, halfW - boundingRadius);
        baseX = !isMobileStage && w >= 900 ? -Math.min(1.55, aspect * 0.85, maxSafeShift) : 0;
        baseY = isMobileStage ? 0 : 0.14;

        astrolabeRoot.position.x = baseX;
        astrolabeRoot.position.y = baseY;
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(w, h, false);
      };

      updateSize();
      resizeObserver = new ResizeObserver(updateSize);
      resizeObserver.observe(container);

      // Spring-damped cursor parallax (±10° max)
      let targetRotX = 0;
      let targetRotY = 0;
      let currentRotX = 0;
      let currentRotY = 0;
      let velRotX = 0;
      let velRotY = 0;

      const handlePointerMove = (e: PointerEvent) => {
        const vw = window.innerWidth || 1;
        const vh = window.innerHeight || 1;
        const normX = (e.clientX / vw) * 2 - 1;
        const normY = (e.clientY / vh) * 2 - 1;
        targetRotY = normX * MAX_PARALLAX_RAD;
        targetRotX = normY * MAX_PARALLAX_RAD;
      };

      const resetPointer = () => {
        targetRotX = 0;
        targetRotY = 0;
      };

      window.addEventListener('pointermove', handlePointerMove, { passive: true });
      window.addEventListener('pointerleave', resetPointer);
      window.addEventListener('blur', resetPointer);

      // Animation loop with visibility pause
      let lastTime = performance.now();
      let elapsed = 0;
      let isPaused = document.hidden;

      const tick = (now: number) => {
        if (isPaused) {
          rafId = null;
          return;
        }
        rafId = window.requestAnimationFrame(tick);

        const dt = Math.min((now - lastTime) / 1000, 0.05);
        lastTime = now;
        elapsed += dt;

        // Critically-damped spring for silky hardware parallax
        const stiffness = 28;
        const damping = 9.5;
        const accX = (targetRotX - currentRotX) * stiffness - velRotX * damping;
        const accY = (targetRotY - currentRotY) * stiffness - velRotY * damping;
        velRotX += accX * dt;
        velRotY += accY * dt;
        currentRotX += velRotX * dt;
        currentRotY += velRotY * dt;

        // Error tremor & wireframe crimson flash decay
        let tremorX = 0;
        if (errorFlashRef.current > 0.001) {
          tremorX = Math.sin(errorFlashRef.current * 28) * 0.14 * errorFlashRef.current;
          errorFlashRef.current = Math.max(0, errorFlashRef.current - dt * 2.5);
          const wireTarget =
            readDocumentTheme(themeRef.current) === 'dark' ? darkWireBase : lightWireBase;
          wireMat.color.copy(wireTarget).lerp(errorCrimson, errorFlashRef.current);
          wireMat.opacity =
            (readDocumentTheme(themeRef.current) === 'dark' ? 0.56 : 0.44) +
            errorFlashRef.current * 0.42;
        }

        // Unlock alignment & forward glide
        if (statusRef.current === 'unlocking') {
          unlockProgressRef.current = Math.min(1, unlockProgressRef.current + dt * 3.1);
        } else {
          unlockProgressRef.current = Math.max(0, unlockProgressRef.current - dt * 4.0);
        }
        const unlockT = unlockProgressRef.current;
        camera.position.z = baseCameraZ * (1 - unlockT * 0.12);

        parallaxGroup.rotation.x = currentRotX * (1 - unlockT * 0.7);
        parallaxGroup.rotation.y = currentRotY * (1 - unlockT * 0.7);
        astrolabeRoot.position.x = baseX + tremorX;
        astrolabeRoot.position.y = baseY + Math.sin(elapsed * 0.45) * 0.075;

        // Calm counter-rotation of the 7 orbital rings (aligning smoothly on unlock)
        const speedMult = 1 + unlockT * 3.5;
        for (let i = 0; i < ringSpinners.length; i++) {
          const item = ringSpinners[i];
          item.group.rotation.z += item.speed * speedMult * dt;
          item.tiltPivot.rotation.x = item.baseTiltX * (1 - unlockT * 0.78);
          item.tiltPivot.rotation.y = item.baseTiltY * (1 - unlockT * 0.78);
          item.tiltPivot.rotation.z = item.baseTiltZ * (1 - unlockT * 0.78);
        }

        // Core precession + keystroke micro-pulse decay
        pulseVelRef.current *= Math.pow(0.92, dt * 60);
        coreGroup.rotation.y += (0.095 + pulseVelRef.current * 2.8 + unlockT * 1.4) * dt;
        coreGroup.rotation.x = Math.sin(elapsed * 0.28) * 0.22;
        innerCoreMesh.rotation.y -= (0.16 + pulseVelRef.current * 3.4) * dt;
        innerCoreMesh.rotation.z += 0.11 * dt;

        renderer?.render(scene, camera);
      };

      const handleVisibilityChange = () => {
        if (document.hidden) {
          isPaused = true;
          if (rafId !== null) {
            window.cancelAnimationFrame(rafId);
            rafId = null;
          }
        } else {
          isPaused = false;
          lastTime = performance.now();
          if (rafId === null) {
            rafId = window.requestAnimationFrame(tick);
          }
        }
      };

      document.addEventListener('visibilitychange', handleVisibilityChange);
      if (!isPaused) {
        rafId = window.requestAnimationFrame(tick);
      }

      return () => {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerleave', resetPointer);
        window.removeEventListener('blur', resetPointer);

        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
        }
        if (resizeObserver) {
          resizeObserver.disconnect();
        }
        if (themeObserver) {
          themeObserver.disconnect();
        }

        materialRefs.current = null;

        geometriesToDispose.forEach((g) => g.dispose());
        materialsToDispose.forEach((m) => m.dispose());
        if (envRT) envRT.dispose();
        if (pmrem) pmrem.dispose();
        if (renderer) {
          renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
          renderer.dispose();
          if (renderer.domElement.parentNode === container) {
            container.removeChild(renderer.domElement);
          }
        }
      };
    } catch {
      // Clean up any partial allocations and engage bespoke SVG fallback
      geometriesToDispose.forEach((g) => g.dispose());
      materialsToDispose.forEach((m) => m.dispose());
      if (envRT) envRT.dispose();
      if (pmrem) pmrem.dispose();
      if (renderer) {
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      }
      materialRefs.current = null;
      queueMicrotask(() => setWebglFailed(true));
      return;
    }
  }, [showFallback]);

  if (showFallback) {
    return (
      <div
        className={className}
        aria-hidden="true"
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
        }}
      >
        <ArchitecturalSvgFallback theme={resolvedTheme} />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={className}
      aria-hidden="true"
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
      }}
    />
  );
}

export default SyndicateOrbitalCanvas;
