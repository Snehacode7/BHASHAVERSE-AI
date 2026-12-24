import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  applyStudioEnvironment,
  createConfiguredRenderer,
  detectSoftwareGl,
  disposeSceneResources,
  isWebGLAvailable,
  observeCanvasResize,
  scheduleAfterDraw,
} from '../lib/threeUtils';
import type { MascotState } from '../types';

interface BhashaMascot3DProps {
  state: MascotState;
  size?: 'sm' | 'md' | 'lg';
  reducedMotion?: boolean;
  className?: string;
}

const STATE_LABELS: Record<MascotState, { title: string; detail: string; accent: string }> = {
  idle: { title: 'Ready', detail: 'Calmly hovering, waiting for your question.', accent: '#3B82F6' },
  listening: { title: 'Listening', detail: 'Attentive to your voice or message.', accent: '#14B8A6' },
  thinking: { title: 'Thinking', detail: 'Organizing a step-by-step explanation.', accent: '#8B5CF6' },
  speaking: { title: 'Explaining', detail: 'Sharing a concept in your chosen language.', accent: '#38BDF8' },
  celebrating: { title: 'Great work', detail: 'Celebrating your conceptual breakthrough.', accent: '#10B981' },
  encouraging: { title: 'Encouraging', detail: 'Offering a gentle clue to help you solve it.', accent: '#F59E0B' },
};

export function BhashaMascot3D({
  state,
  size = 'md',
  reducedMotion = false,
  className = '',
}: BhashaMascot3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<MascotState>(state);
  const reducedRef = useRef<boolean>(reducedMotion);
  const [webglOk, setWebglOk] = useState(true);

  stateRef.current = state;
  reducedRef.current = reducedMotion;

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    if (!isWebGLAvailable()) {
      setWebglOk(false);
      return;
    }

    const isSw = detectSoftwareGl();
    const renderer = createConfiguredRenderer(mount, true);
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const envTex = applyStudioEnvironment(renderer, scene);

    const camera = new THREE.PerspectiveCamera(
      36,
      Math.max(mount.clientWidth, 1) / Math.max(mount.clientHeight, 1),
      0.1,
      50,
    );
    camera.position.set(0, 0.25, 4.9);

    // Three-point studio lighting
    const key = new THREE.DirectionalLight(0xfff1dc, 2.1);
    key.position.set(4, 5, 6);
    scene.add(key);

    const hemi = new THREE.HemisphereLight(0x9ec5fe, 0x0f172a, 1.15);
    scene.add(hemi);

    const rim = new THREE.DirectionalLight(0x2dd4bf, 1.25);
    rim.position.set(-4, 2, -4);
    scene.add(rim);

    // Composite 8-part procedural AI mascot ("Bhasha")
    const mascot = new THREE.Group();
    scene.add(mascot);

    // 1. Primary ceramic head hull
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      roughness: 0.28,
      metalness: 0.15,
    });
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.82, 36, 28), headMat);
    head.scale.set(1.06, 0.96, 0.95);
    mascot.add(head);

    // 2. Dark glass visor face plate
    const visorMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b1224,
      roughness: 0.12,
      metalness: 0.65,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
    });
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.68, 32, 24), visorMat);
    visor.scale.set(1.05, 0.62, 0.56);
    visor.position.set(0, 0.02, 0.46);
    mascot.add(visor);

    // 3 & 4. Expressive glowing eye lenses
    const eyeMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.4,
      roughness: 0.15,
      metalness: 0.1,
    });
    const leftEye = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.14, 8, 16), eyeMat);
    leftEye.position.set(-0.24, 0.06, 0.84);
    leftEye.rotation.z = 0.04;
    const rightEye = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.14, 8, 16), eyeMat);
    rightEye.position.set(0.24, 0.06, 0.84);
    rightEye.rotation.z = -0.04;
    mascot.add(leftEye, rightEye);

    // 5. Brushed titanium acoustic ear discs
    const metalMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.25,
      metalness: 0.85,
    });
    const earGeo = new THREE.CylinderGeometry(0.24, 0.26, 0.14, 24);
    const leftEar = new THREE.Mesh(earGeo, metalMat);
    leftEar.rotation.z = Math.PI / 2;
    leftEar.position.set(-0.88, 0.02, 0);
    const rightEar = new THREE.Mesh(earGeo, metalMat);
    rightEar.rotation.z = Math.PI / 2;
    rightEar.position.set(0.88, 0.02, 0);
    mascot.add(leftEar, rightEar);

    // 6. Floating collar torso ring
    const collarMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.48,
      metalness: 0.55,
    });
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.09, 16, 48), collarMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, -1.04, 0);
    mascot.add(collar);

    // 7. Tilted multilingual orbit ring + language spark nodes
    const orbitGroup = new THREE.Group();
    const orbitRingMat = new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.45,
      roughness: 0.3,
      metalness: 0.75,
    });
    const orbitRing = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.022, 12, 64), orbitRingMat);
    orbitRing.rotation.set(Math.PI / 2.45, 0.32, 0);
    orbitGroup.add(orbitRing);

    const nodeMatA = new THREE.MeshStandardMaterial({
      color: 0x14b8a6,
      emissive: 0x14b8a6,
      emissiveIntensity: 0.9,
      roughness: 0.25,
    });
    const nodeMatB = new THREE.MeshStandardMaterial({
      color: 0x8b5cf6,
      emissive: 0x8b5cf6,
      emissiveIntensity: 0.9,
      roughness: 0.25,
    });
    const orbA = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), nodeMatA);
    orbA.position.set(1.22, 0, 0);
    const orbB = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), nodeMatB);
    orbB.position.set(-1.12, 0.36, 0.25);
    orbitGroup.add(orbA, orbB);
    mascot.add(orbitGroup);

    // 8. Voice indicator wave bar beneath eyes
    const voiceBarMat = new THREE.MeshStandardMaterial({
      color: 0x14b8a6,
      emissive: 0x14b8a6,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    });
    const voiceBar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.045, 0.04), voiceBarMat);
    voiceBar.position.set(0, -0.17, 0.85);
    mascot.add(voiceBar);

    const colorTarget = new THREE.Color();
    const clock = new THREE.Clock();
    let frameId = 0;
    let timerId = 0;
    let disposed = false;

    const stopResize = observeCanvasResize(mount, camera, renderer);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglOk(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      const current = stateRef.current;
      const calm = reducedRef.current;

      colorTarget.set(STATE_LABELS[current].accent);
      eyeMat.color.lerp(colorTarget, 0.1);
      eyeMat.emissive.lerp(colorTarget, 0.1);
      voiceBarMat.color.lerp(colorTarget, 0.1);
      voiceBarMat.emissive.lerp(colorTarget, 0.1);

      if (!calm) {
        const bobSpeed = current === 'celebrating' ? 5.2 : current === 'thinking' ? 2.6 : 1.7;
        const bobAmp = current === 'celebrating' ? 0.18 : 0.08;
        mascot.position.y = Math.sin(t * bobSpeed) * bobAmp;

        const targetTilt =
          current === 'listening' ? 0.18 : current === 'thinking' ? -0.14 : Math.sin(t * 0.7) * 0.06;
        mascot.rotation.z = THREE.MathUtils.damp(mascot.rotation.z, targetTilt, 4, dt);
        mascot.rotation.y = THREE.MathUtils.damp(
          mascot.rotation.y,
          current === 'celebrating' ? Math.sin(t * 3) * 0.45 : Math.sin(t * 0.65) * 0.22,
          4,
          dt,
        );

        const orbitRate = current === 'thinking' ? 2.1 : current === 'celebrating' ? 2.8 : 0.55;
        orbitGroup.rotation.y += dt * orbitRate;
        orbitGroup.rotation.x = Math.sin(t * 0.8) * 0.14;

        const eyeScaleY =
          current === 'celebrating'
            ? 1.2 + Math.sin(t * 8) * 0.1
            : current === 'thinking'
              ? 0.72
              : Math.sin(t * 0.9) > 0.97
                ? 0.15
                : 1.0;
        leftEye.scale.y = THREE.MathUtils.damp(leftEye.scale.y, eyeScaleY, 10, dt);
        rightEye.scale.y = THREE.MathUtils.damp(rightEye.scale.y, eyeScaleY, 10, dt);

        const voiceScaleX =
          current === 'speaking'
            ? 0.85 + Math.abs(Math.sin(t * 11)) * 0.9
            : current === 'listening'
              ? 0.65 + Math.abs(Math.sin(t * 6)) * 0.45
              : 0.45;
        voiceBar.scale.x = THREE.MathUtils.damp(voiceBar.scale.x, voiceScaleX, 12, dt);
      }

      renderer.render(scene, camera);

      if (isSw) {
        scheduleAfterDraw(renderer, tick, (id) => {
          timerId = id;
        });
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(timerId);
      stopResize();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      disposeSceneResources(scene);
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  const dims =
    size === 'sm' ? 'h-32 w-32' : size === 'lg' ? 'h-64 w-64 sm:h-72 sm:w-72' : 'h-48 w-48 sm:h-56 sm:w-56';
  const meta = STATE_LABELS[state];

  return (
    <div className={`flex flex-col items-center ${className}`}>
      <div className={`relative ${dims} shrink-0`} role="img" aria-label={`Bhasha Bot is ${meta.title}: ${meta.detail}`}>
        {webglOk ? (
          <div ref={mountRef} className="h-full w-full" />
        ) : (
          <div className="flex h-full w-full items-center justify-center rounded-2xl border border-blue-200/80 bg-blue-50/80 dark:border-slate-800 dark:bg-slate-900/80">
            <svg viewBox="0 0 120 120" className="h-28 w-28" aria-hidden="true">
              <ellipse cx="60" cy="60" rx="48" ry="18" fill="none" stroke={meta.accent} strokeWidth="2.5" opacity="0.65" transform="rotate(-18 60 60)" />
              <circle cx="60" cy="58" r="32" fill="#dbeafe" />
              <rect x="36" y="46" width="48" height="24" rx="12" fill="#0b1224" />
              <rect x="46" y="53" width="7" height="10" rx="3.5" fill={meta.accent} />
              <rect x="67" y="53" width="7" height="10" rx="3.5" fill={meta.accent} />
              <rect x="48" y="88" width="24" height="6" rx="3" fill="#334155" />
            </svg>
          </div>
        )}
      </div>
      <div className="mt-1 text-center">
        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{meta.title}</p>
        <p className="max-w-[210px] text-[11px] leading-snug text-slate-600 dark:text-slate-400">{meta.detail}</p>
      </div>
    </div>
  );
}
