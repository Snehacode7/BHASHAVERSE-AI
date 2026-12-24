import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ChevronDown, ChevronUp, Pause, Play, RotateCcw } from 'lucide-react';
import { SUBJECT_WORLDS } from '../data/curriculum';
import {
  applyStudioEnvironment,
  createConfiguredRenderer,
  detectSoftwareGl,
  disposeSceneResources,
  isWebGLAvailable,
  observeCanvasResize,
  scheduleAfterDraw,
} from '../lib/threeUtils';
import type { SubjectId } from '../types';

interface LearningUniverse3DProps {
  selectedSubjectId?: SubjectId | null;
  onSelectSubject?: (subjectId: SubjectId) => void;
  heightClass?: string;
  showDock?: boolean;
  reducedMotion?: boolean;
  theme?: 'light' | 'dark';
}

const _vec3 = new THREE.Vector3();
const _mouse = new THREE.Vector2();

export function LearningUniverse3D({
  selectedSubjectId = null,
  onSelectSubject,
  heightClass = 'h-[520px]',
  showDock = true,
  reducedMotion = false,
  theme = 'light',
}: LearningUniverse3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const onSelectRef = useRef(onSelectSubject);
  const pausedRef = useRef(reducedMotion);
  const speedRef = useRef(1);
  const selectedRef = useRef<SubjectId | null>(selectedSubjectId);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const starMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const hemiRef = useRef<THREE.HemisphereLight | null>(null);

  const [webglOk, setWebglOk] = useState(true);
  const [hoveredId, setHoveredId] = useState<SubjectId | null>(null);
  const [paused, setPaused] = useState(reducedMotion);
  const [orbitSpeed, setOrbitSpeed] = useState(1);
  const [dockOpen, setDockOpen] = useState(true);

  onSelectRef.current = onSelectSubject;
  pausedRef.current = paused;
  speedRef.current = orbitSpeed;
  selectedRef.current = selectedSubjectId;

  // Live sync sky/fog color when user switches light/dark theme without rebuilding WebGL
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const isDark = theme === 'dark';
    const bgHex = isDark ? 0x0b1020 : 0xeef5ff;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, isDark ? 0.02 : 0.014);
    if (starMatRef.current) {
      starMatRef.current.color.setHex(isDark ? 0xdbeafe : 0x60a5fa);
    }
    if (hemiRef.current) {
      hemiRef.current.color.setHex(isDark ? 0x7aa2f7 : 0xffffff);
      hemiRef.current.groundColor.setHex(isDark ? 0x0b1120 : 0xc7d2fe);
      hemiRef.current.intensity = isDark ? 1.05 : 1.45;
    }
  }, [theme]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    if (!isWebGLAvailable()) {
      setWebglOk(false);
      return;
    }

    const isSw = detectSoftwareGl();
    const renderer = createConfiguredRenderer(mount, false);
    mount.appendChild(renderer.domElement);

    const isDark = theme === 'dark';
    const bgHex = isDark ? 0x0b1020 : 0xeef5ff;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, isDark ? 0.02 : 0.014);
    sceneRef.current = scene;
    const envTex = applyStudioEnvironment(renderer, scene);

    const camera = new THREE.PerspectiveCamera(
      46,
      Math.max(mount.clientWidth, 1) / Math.max(mount.clientHeight, 1),
      0.1,
      160,
    );
    camera.position.set(0, 9.5, 19.5);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSw;
    controls.dampingFactor = 0.06;
    controls.minDistance = 8;
    controls.maxDistance = 32;
    controls.maxPolarAngle = Math.PI * 0.48;
    controlsRef.current = controls;

    // Warm key + cool hemisphere + core light
    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.0);
    keyLight.position.set(12, 18, 12);
    scene.add(keyLight);

    const hemi = new THREE.HemisphereLight(
      isDark ? 0x7aa2f7 : 0xffffff,
      isDark ? 0x0b1120 : 0xc7d2fe,
      isDark ? 1.05 : 1.45,
    );
    hemiRef.current = hemi;
    scene.add(hemi);

    const coreLight = new THREE.PointLight(0x38bdf8, 8, 28, 1.5);
    coreLight.position.set(0, 0, 0);
    scene.add(coreLight);

    // Instanced starfield / sky motes (mobile friendly count)
    const starCount = 220;
    const starGeo = new THREE.OctahedronGeometry(0.07, 0);
    const starMat = new THREE.MeshBasicMaterial({ color: isDark ? 0xdbeafe : 0x60a5fa });
    starMatRef.current = starMat;
    const stars = new THREE.InstancedMesh(starGeo, starMat, starCount);
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    for (let i = 0; i < starCount; i++) {
      const r = 20 + Math.random() * 40;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      dummy.position.set(
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.cos(phi) * 0.65,
        r * Math.sin(phi) * Math.sin(theta),
      );
      dummy.scale.setScalar(0.5 + Math.random() * 1.25);
      dummy.updateMatrix();
      stars.setMatrixAt(i, dummy.matrix);
      tint.setHex(i % 4 === 0 ? 0x60a5fa : i % 4 === 1 ? 0x34d399 : i % 4 === 2 ? 0xa78bfa : 0xfbbf24);
      stars.setColorAt(i, tint);
    }
    stars.computeBoundingSphere();
    scene.add(stars);

    // Central composite Knowledge Core
    const coreGroup = new THREE.Group();
    const coreInner = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.18, 2),
      new THREE.MeshStandardMaterial({
        color: 0x3b82f6,
        emissive: 0x2563eb,
        emissiveIntensity: 0.7,
        roughness: 0.2,
        metalness: 0.25,
      }),
    );
    const coreCage = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.58, 0),
      new THREE.MeshStandardMaterial({
        color: 0x7c3aed,
        wireframe: true,
        transparent: true,
        opacity: 0.42,
      }),
    );
    const coreRingA = new THREE.Mesh(
      new THREE.TorusGeometry(2.05, 0.04, 12, 72),
      new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.25, metalness: 0.65 }),
    );
    coreRingA.rotation.x = Math.PI / 2.2;
    const coreRingB = new THREE.Mesh(
      new THREE.TorusGeometry(2.38, 0.03, 12, 72),
      new THREE.MeshStandardMaterial({ color: 0xfb7185, roughness: 0.3, metalness: 0.55 }),
    );
    coreRingB.rotation.set(Math.PI / 3.1, Math.PI / 4, 0);
    coreGroup.add(coreInner, coreCage, coreRingA, coreRingB);
    scene.add(coreGroup);

    // 5 colorful composite Subject Worlds
    const planetEntries: Array<{
      id: SubjectId;
      orbitRadius: number;
      orbitSpeed: number;
      angle: number;
      group: THREE.Group;
      hitMesh: THREE.Mesh;
      moon: THREE.Mesh;
    }> = [];
    const hitTargets: THREE.Object3D[] = [];

    const vibrantColors: Record<SubjectId, number> = {
      science: 0x2563eb,
      math: 0x10b981,
      coding: 0x7c3aed,
      language: 0xf43f5e,
      gk: 0xf59e0b,
    };

    SUBJECT_WORLDS.forEach((world, index) => {
      const pColor = vibrantColors[world.id];
      const orbitTrack = new THREE.Mesh(
        new THREE.TorusGeometry(world.orbitRadius, 0.02, 8, 84),
        new THREE.MeshBasicMaterial({
          color: pColor,
          transparent: true,
          opacity: 0.32,
        }),
      );
      orbitTrack.rotation.x = Math.PI / 2;
      scene.add(orbitTrack);

      const pGroup = new THREE.Group();
      const baseColor = new THREE.Color(pColor);

      const body = new THREE.Mesh(
        new THREE.SphereGeometry(world.planetSize, 28, 22),
        new THREE.MeshStandardMaterial({
          color: baseColor,
          emissive: baseColor.clone().multiplyScalar(0.14),
          roughness: index % 2 === 0 ? 0.32 : 0.5,
          metalness: index % 2 === 0 ? 0.32 : 0.18,
        }),
      );
      pGroup.add(body);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(world.planetSize * 1.48, 0.032, 10, 44),
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.22,
          metalness: 0.72,
          transparent: true,
          opacity: 0.8,
        }),
      );
      ring.rotation.set(Math.PI / 2.3 + index * 0.14, 0.3 * index, 0);
      pGroup.add(ring);

      const moon = new THREE.Mesh(
        new THREE.OctahedronGeometry(world.planetSize * 0.24, 0),
        new THREE.MeshStandardMaterial({
          color: 0xfef08a,
          emissive: baseColor,
          emissiveIntensity: 0.35,
          roughness: 0.25,
          metalness: 0.45,
        }),
      );
      moon.position.set(world.planetSize * 1.85, 0.12, 0);
      pGroup.add(moon);

      const hitMesh = new THREE.Mesh(
        new THREE.SphereGeometry(world.planetSize * 1.75, 10, 8),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hitMesh.userData.subjectId = world.id;
      pGroup.add(hitMesh);
      hitTargets.push(hitMesh);

      const angle = (index / SUBJECT_WORLDS.length) * Math.PI * 2 + 0.4;
      pGroup.position.set(
        Math.cos(angle) * world.orbitRadius,
        Math.sin(index * 1.4) * 0.45,
        Math.sin(angle) * world.orbitRadius,
      );
      scene.add(pGroup);

      planetEntries.push({
        id: world.id,
        orbitRadius: world.orbitRadius,
        orbitSpeed: world.orbitSpeed,
        angle,
        group: pGroup,
        hitMesh,
        moon,
      });
    });

    const raycaster = new THREE.Raycaster();
    let lastHoverTime = 0;

    const updateMouse = (event: PointerEvent | MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      _mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverTime < 60) return;
      lastHoverTime = now;
      updateMouse(e);
      raycaster.setFromCamera(_mouse, camera);
      const hits = raycaster.intersectObjects(hitTargets, false);
      if (hits.length > 0) {
        const sid = hits[0].object.userData.subjectId as SubjectId;
        renderer.domElement.style.cursor = 'pointer';
        setHoveredId(sid);
      } else {
        renderer.domElement.style.cursor = 'grab';
        setHoveredId(null);
      }
    };

    let downX = 0;
    let downY = 0;
    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      updateMouse(e);
      raycaster.setFromCamera(_mouse, camera);
      const hits = raycaster.intersectObjects(hitTargets, false);
      if (hits.length > 0) {
        const sid = hits[0].object.userData.subjectId as SubjectId;
        onSelectRef.current?.(sid);
      }
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglOk(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const stopResize = observeCanvasResize(mount, camera, renderer);

    const clock = new THREE.Clock();
    let frameId = 0;
    let timerId = 0;
    let disposed = false;

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      const moveFactor = pausedRef.current ? 0 : speedRef.current;

      coreGroup.rotation.y += dt * (0.18 + moveFactor * 0.22);
      coreRingA.rotation.z += dt * 0.25 * (pausedRef.current ? 0 : 1);
      coreRingB.rotation.y -= dt * 0.2 * (pausedRef.current ? 0 : 1);

      for (let i = 0; i < planetEntries.length; i++) {
        const p = planetEntries[i];
        p.angle += dt * p.orbitSpeed * moveFactor;
        const bob = Math.sin(t * 1.1 + i * 1.3) * (pausedRef.current ? 0 : 0.25);
        p.group.position.set(
          Math.cos(p.angle) * p.orbitRadius,
          Math.sin(i * 1.4) * 0.45 + bob,
          Math.sin(p.angle) * p.orbitRadius,
        );
        p.group.rotation.y += dt * (0.35 + moveFactor * 0.4);
        const moonAngle = t * 1.4 + i;
        const moonR = SUBJECT_WORLDS[i].planetSize * 1.85;
        p.moon.position.set(
          Math.cos(moonAngle) * moonR,
          Math.sin(moonAngle * 1.5) * 0.2,
          Math.sin(moonAngle) * moonR,
        );

        const isSel = selectedRef.current === p.id;
        _vec3.setScalar(isSel ? 1.24 : 1.0);
        p.group.scale.lerp(_vec3, 0.12);
      }

      controls.update();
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
      sceneRef.current = null;
      starMatRef.current = null;
      hemiRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(timerId);
      stopResize();
      controls.dispose();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      disposeSceneResources(scene);
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resetCamera = () => {
    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(0, 9.5, 19.5);
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
  };

  const activeWorld = SUBJECT_WORLDS.find((w) => w.id === (hoveredId ?? selectedSubjectId));

  return (
    <div
      className={`relative w-full overflow-hidden rounded-3xl border border-blue-200/80 bg-[#EEF5FF] shadow-sm dark:border-slate-700/80 dark:bg-[#0B1020] ${heightClass}`}
    >
      {webglOk ? (
        <div
          ref={mountRef}
          className="h-full w-full"
          aria-label="Interactive 3D Learning Universe showing 5 orbiting subject worlds"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-4 p-8 text-center">
          <p className="text-base font-bold text-slate-900 dark:text-slate-100">
            Interactive Subject Orbit Map
          </p>
          <p className="max-w-md text-sm text-slate-600 dark:text-slate-400">
            WebGL is unavailable on this browser, so you can select any subject world directly below.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {SUBJECT_WORLDS.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => onSelectSubject?.(w.id)}
                className="rounded-xl border border-blue-200 bg-white px-4 py-2 text-sm font-semibold text-slate-900 shadow-sm hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                {w.worldTitle}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Top-left subtle overlay title */}
      <div className="pointer-events-none absolute left-4 top-4 z-10 rounded-2xl border border-blue-200/80 bg-white/90 px-4 py-2 shadow-sm dark:border-slate-700/80 dark:bg-[#0F172A]/90">
        <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
          {activeWorld ? activeWorld.worldTitle : 'Drag to explore · Click any planet'}
        </p>
        <p className="text-[11px] text-slate-600 dark:text-slate-400">
          {activeWorld ? activeWorld.tagline : '5 colorful subject worlds orbiting one shared core'}
        </p>
      </div>

      {/* Collapsible bottom dock (solid semi-opaque, no backdrop-filter over WebGL) */}
      {showDock && webglOk && (
        <div className="absolute bottom-4 left-1/2 z-10 w-[min(94%,740px)] -translate-x-1/2">
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setDockOpen((v) => !v)}
              className="flex items-center gap-1.5 rounded-t-xl border border-b-0 border-blue-200 bg-white/95 px-3.5 py-1 text-[11px] font-semibold text-slate-700 hover:text-blue-700 dark:border-slate-700 dark:bg-[#0F172A]/95 dark:text-slate-300 dark:hover:text-white"
            >
              {dockOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
              {dockOpen ? 'Hide Controls' : 'Show Controls'}
            </button>
          </div>
          {dockOpen && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-white/95 px-3.5 py-2.5 shadow-md dark:border-slate-700 dark:bg-[#0F172A]/95">
              <div className="flex flex-wrap items-center gap-1">
                {SUBJECT_WORLDS.map((world) => {
                  const active = selectedSubjectId === world.id;
                  return (
                    <button
                      key={world.id}
                      type="button"
                      onClick={() => onSelectSubject?.(world.id)}
                      className={`whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-700 hover:bg-blue-50 hover:text-blue-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                      }`}
                    >
                      {world.name}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2.5">
                <label className="flex items-center gap-2 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  <span>Speed</span>
                  <input
                    type="range"
                    min={0.2}
                    max={2.4}
                    step={0.1}
                    value={orbitSpeed}
                    onChange={(e) => setOrbitSpeed(Number(e.target.value))}
                    className="h-1.5 w-20 accent-blue-600"
                    aria-label="Orbit speed"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  aria-label={paused ? 'Resume orbits' : 'Pause orbits'}
                >
                  {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={resetCamera}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  aria-label="Reset camera view"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
