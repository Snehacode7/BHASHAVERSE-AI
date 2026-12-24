import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Play, Pause, RotateCcw, SkipForward } from 'lucide-react';
import {
  applyStudioEnvironment,
  createConfiguredRenderer,
  detectSoftwareGl,
  disposeSceneResources,
  isWebGLAvailable,
  observeCanvasResize,
  scheduleAfterDraw,
} from '../lib/threeUtils';

export type VisualizationKey =
  | 'solar-system'
  | 'states-of-matter'
  | 'water-cycle'
  | 'electric-circuit'
  | 'geometry-3d'
  | 'trigonometry'
  | 'coordinate-geometry'
  | 'loop-tracer'
  | 'logic-gates';

export const VISUALIZATION_CATALOG: Array<{
  key: VisualizationKey;
  title: string;
  subject: 'Science' | 'Mathematics' | 'Coding';
  subtitle: string;
}> = [
  { key: 'solar-system', title: 'Solar System', subject: 'Science', subtitle: '3D rotating orbital speeds and distance comparison' },
  { key: 'states-of-matter', title: 'States of Matter', subject: 'Science', subtitle: 'Particle motion across solid, liquid, and gas temperatures' },
  { key: 'water-cycle', title: 'Water Cycle', subject: 'Science', subtitle: 'Step through evaporation, condensation, precipitation, and flow' },
  { key: 'electric-circuit', title: 'Electric Circuit', subject: 'Science', subtitle: 'Ohm’s Law live current flow with voltage and resistance controls' },
  { key: 'geometry-3d', title: '3D Geometric Solids', subject: 'Mathematics', subtitle: 'Inspect Platonic solids, wireframe edges, and Euler’s formula' },
  { key: 'trigonometry', title: 'Unit Circle Trigonometry', subject: 'Mathematics', subtitle: 'Link angle θ to sine, cosine, and tangent ratios visually' },
  { key: 'coordinate-geometry', title: 'Coordinate Geometry', subject: 'Mathematics', subtitle: 'Explore slope (m) and intercept (b) on y = mx + b' },
  { key: 'loop-tracer', title: 'Loop & Condition Tracer', subject: 'Coding', subtitle: 'Execute loops step by step and inspect variable values' },
  { key: 'logic-gates', title: 'Logic Gate Puzzle', subject: 'Coding', subtitle: 'Toggle binary inputs for AND, OR, XOR, and NOT gates' },
];

// -----------------------------------------------------------------------------
// 1. 3D Solar System
// -----------------------------------------------------------------------------
const PLANETS = [
  { name: 'Mercury', r: 0.16, dist: 1.9, speed: 1.9, color: 0xb5a7a0, info: 'Closest to Sun · 88 Earth days/year' },
  { name: 'Venus', r: 0.25, dist: 2.7, speed: 1.35, color: 0xe2c48c, info: 'Thick CO₂ atmosphere · Hottest planet' },
  { name: 'Earth', r: 0.28, dist: 3.7, speed: 1.0, color: 0x3b82f6, info: 'Liquid water · 365.25 days/year' },
  { name: 'Mars', r: 0.21, dist: 4.7, speed: 0.78, color: 0xd96c4a, info: 'Iron oxide surface · 2 small moons' },
  { name: 'Jupiter', r: 0.56, dist: 6.2, speed: 0.44, color: 0xd4a97d, info: 'Gas giant · Largest planet in solar system' },
  { name: 'Saturn', r: 0.46, dist: 7.9, speed: 0.31, color: 0xe4cc98, info: 'Iconic icy ring system' },
];

function SolarSystemLab() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const speedRef = useRef(1);
  const pausedRef = useRef(false);
  const [speed, setSpeed] = useState(1);
  const [paused, setPaused] = useState(false);
  const [selectedPlanet, setSelectedPlanet] = useState(PLANETS[2]);
  const [webglOk, setWebglOk] = useState(true);

  speedRef.current = speed;
  pausedRef.current = paused;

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

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060a14);
    const envTex = applyStudioEnvironment(renderer, scene);

    const camera = new THREE.PerspectiveCamera(45, Math.max(mount.clientWidth, 1) / Math.max(mount.clientHeight, 1), 0.1, 100);
    camera.position.set(0, 7.5, 13.5);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSw;
    controls.minDistance = 4;
    controls.maxDistance = 24;

    scene.add(new THREE.PointLight(0xffd27d, 14, 40, 1.2));
    scene.add(new THREE.HemisphereLight(0x93c5fd, 0x0b1120, 0.75));

    const sun = new THREE.Mesh(
      new THREE.SphereGeometry(1.0, 32, 24),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 1.4, roughness: 0.35 }),
    );
    scene.add(sun);

    const meshes = PLANETS.map((p, idx) => {
      const track = new THREE.Mesh(
        new THREE.TorusGeometry(p.dist, 0.015, 8, 84),
        new THREE.MeshBasicMaterial({ color: 0x334155, transparent: true, opacity: 0.65 }),
      );
      track.rotation.x = Math.PI / 2;
      scene.add(track);

      const group = new THREE.Group();
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(p.r, 24, 18),
        new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.55, metalness: 0.1 }),
      );
      group.add(sphere);

      if (p.name === 'Saturn') {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.62, 0.92, 48),
          new THREE.MeshStandardMaterial({ color: 0xd6c39c, side: THREE.DoubleSide, transparent: true, opacity: 0.72, roughness: 0.6 }),
        );
        ring.rotation.x = Math.PI / 2.35;
        group.add(ring);
      }

      scene.add(group);
      return { group, dist: p.dist, speed: p.speed, angle: idx * 1.1 };
    });

    const stopResize = observeCanvasResize(mount, camera, renderer);

    const clock = new THREE.Clock();
    let frameId = 0;
    let timerId = 0;
    let disposed = false;

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const factor = pausedRef.current ? 0 : speedRef.current;
      meshes.forEach((m) => {
        m.angle += dt * m.speed * factor * 0.55;
        m.group.position.set(Math.cos(m.angle) * m.dist, 0, Math.sin(m.angle) * m.dist);
        m.group.rotation.y += dt * factor;
      });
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
      cancelAnimationFrame(frameId);
      clearTimeout(timerId);
      stopResize();
      controls.dispose();
      disposeSceneResources(scene);
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_290px]">
      <div className="h-[420px] overflow-hidden rounded-xl border border-slate-800 bg-[#060A14]">
        {webglOk ? (
          <div ref={mountRef} className="h-full w-full" />
        ) : (
          <div className="flex h-full items-center justify-center p-6 text-sm text-slate-400">
            WebGL is required for the 3D Solar System view.
          </div>
        )}
      </div>
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-[#0d1424] p-5">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-white">Orbital Controls</h3>
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-800"
            >
              {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              {paused ? 'Play' : 'Pause'}
            </button>
          </div>
          <label className="block space-y-1.5 text-xs text-slate-300">
            <span className="flex justify-between">
              <span>Simulation speed</span>
              <span className="font-mono tabular-nums text-blue-300">{speed.toFixed(1)}×</span>
            </span>
            <input type="range" min={0.2} max={3} step={0.1} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="w-full accent-blue-500" />
          </label>
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-slate-400">Inspect Planet</p>
            <div className="grid grid-cols-2 gap-1.5">
              {PLANETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => setSelectedPlanet(p)}
                  className={`rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                    selectedPlanet.name === p.name ? 'bg-blue-600 text-white' : 'bg-slate-800/70 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="border-t border-slate-800 pt-3">
          <p className="text-sm font-semibold text-white">{selectedPlanet.name}</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">{selectedPlanet.info}</p>
        </div>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// 2. States of Matter Particle Simulation (2D Canvas)
// -----------------------------------------------------------------------------
function StatesOfMatterLab() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tempC, setTempC] = useState(25);
  const tempRef = useRef(tempC);
  tempRef.current = tempC;

  const phase = tempC < 0 ? 'Solid' : tempC < 100 ? 'Liquid' : 'Gas';
  const phaseDesc =
    phase === 'Solid'
      ? 'Strong attraction holds particles in a fixed lattice; they only vibrate in place.'
      : phase === 'Liquid'
        ? 'Particles stay close together but slide past each other freely.'
        : 'High kinetic energy overcomes attraction; particles spread across the entire container.';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 640;
    const h = 360;
    const count = 42;
    const particles = Array.from({ length: count }, (_, i) => {
      const col = i % 7;
      const row = Math.floor(i / 7);
      return {
        homeX: 170 + col * 48,
        homeY: 165 + row * 28,
        x: 170 + col * 48,
        y: 165 + row * 28,
        vx: (Math.random() - 0.5) * 2.2,
        vy: (Math.random() - 0.5) * 2.2,
      };
    });

    let raf = 0;
    const draw = (t: number) => {
      const temp = tempRef.current;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#060a14';
      ctx.fillRect(0, 0, w, h);

      // Subtle container outline
      ctx.strokeStyle = '#233252';
      ctx.lineWidth = 2;
      ctx.strokeRect(24, 24, w - 48, h - 48);

      const isSolid = temp < 0;
      const isLiquid = temp >= 0 && temp < 100;
      const speed = isSolid ? 0.5 : isLiquid ? 1.4 + temp / 90 : 3.2 + (temp - 100) / 35;

      for (const p of particles) {
        if (isSolid) {
          const jitter = 1.5 + (temp + 50) * 0.04;
          p.x = p.homeX + Math.sin(t * 0.014 + p.homeX) * jitter;
          p.y = p.homeY + Math.cos(t * 0.016 + p.homeY) * jitter;
        } else {
          p.x += p.vx * speed;
          p.y += p.vy * speed;
          const topBound = isLiquid ? 145 : 38;
          if (p.x < 38 || p.x > w - 38) p.vx *= -1;
          if (p.y < topBound || p.y > h - 38) p.vy *= -1;
          p.x = Math.max(38, Math.min(w - 38, p.x));
          p.y = Math.max(topBound, Math.min(h - 38, p.y));
        }

        ctx.beginPath();
        ctx.arc(p.x, p.y, isSolid ? 9 : isLiquid ? 8.5 : 7, 0, Math.PI * 2);
        ctx.fillStyle = isSolid ? '#60a5fa' : isLiquid ? '#14b8a6' : '#a78bfa';
        ctx.fill();
      }

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_290px]">
      <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#060A14]">
        <canvas ref={canvasRef} width={640} height={360} className="h-[360px] w-full object-contain" />
      </div>
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-[#0d1424] p-5">
        <div className="space-y-4">
          <h3 className="text-base font-semibold text-white">Temperature Control</h3>
          <label className="block space-y-2 text-xs text-slate-300">
            <span className="flex justify-between">
              <span>Temperature (Water)</span>
              <span className="font-mono tabular-nums text-teal-300">{tempC} °C</span>
            </span>
            <input type="range" min={-40} max={160} value={tempC} onChange={(e) => setTempC(Number(e.target.value))} className="w-full accent-teal-500" />
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { label: 'Ice', val: -20 },
              { label: 'Liquid', val: 35 },
              { label: 'Steam', val: 125 },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setTempC(preset.val)}
                className="rounded-lg border border-slate-700 bg-slate-800/70 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
        <div className="border-t border-slate-800 pt-3">
          <p className="text-xs text-slate-400">Observed State</p>
          <p className="text-lg font-semibold text-white">{phase}</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">{phaseDesc}</p>
        </div>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// 3. Water Cycle Interactive Stage Diagram
// -----------------------------------------------------------------------------
const WATER_STAGES = [
  { id: 'evaporation', title: 'Evaporation', desc: 'Sunlight warms oceans and rivers, turning liquid water into rising water vapor.' },
  { id: 'condensation', title: 'Condensation', desc: 'Rising vapor cools at high altitude and forms tiny suspended liquid cloud droplets.' },
  { id: 'precipitation', title: 'Precipitation', desc: 'Heavy droplets fall back to Earth as rain, snow, or hail driven by gravity.' },
  { id: 'collection', title: 'Collection & Runoff', desc: 'Water gathers in rivers, lakes, oceans, and underground aquifers to repeat the cycle.' },
];

function WaterCycleLab() {
  const [stageIdx, setStageIdx] = useState(0);
  const stage = WATER_STAGES[stageIdx];

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_290px]">
      <div className="rounded-xl border border-slate-800 bg-[#060A14] p-4">
        <svg viewBox="0 0 640 340" className="h-[340px] w-full" aria-label="Interactive Water Cycle diagram">
          <rect x="0" y="0" width="640" height="340" fill="#060A14" />
          {/* Sun */}
          <circle cx="545" cy="70" r="34" fill="#f59e0b" opacity={stage.id === 'evaporation' ? 1 : 0.6} />
          {/* Mountain & Land */}
          <path d="M0 245 L140 165 L260 235 L350 250 L350 340 L0 340 Z" fill="#1e293b" />
          {/* Ocean */}
          <path d="M320 265 Q480 250 640 265 L640 340 L320 340 Z" fill="#1d4ed8" opacity="0.65" />
          {/* Cloud */}
          <g opacity={stage.id === 'condensation' || stage.id === 'precipitation' ? 1 : 0.45}>
            <ellipse cx="220" cy="86" rx="70" ry="26" fill="#94a3b8" />
            <ellipse cx="190" cy="76" rx="34" ry="24" fill="#cbd5e1" />
            <ellipse cx="245" cy="74" rx="36" ry="22" fill="#cbd5e1" />
          </g>
          {/* Evaporation Arrows */}
          <g stroke="#14b8a6" strokeWidth="3" fill="none" opacity={stage.id === 'evaporation' ? 1 : 0.25}>
            <path d="M450 245 C445 190 470 150 455 100" strokeDasharray="6 6" />
            <path d="M510 245 C505 185 525 145 505 98" strokeDasharray="6 6" />
            <path d="M450 100 L444 114 M450 100 L458 112" />
          </g>
          {/* Condensation transfer */}
          <path d="M445 88 L305 88" stroke="#60a5fa" strokeWidth="3" strokeDasharray="6 6" opacity={stage.id === 'condensation' ? 1 : 0.25} />
          {/* Rain */}
          <g stroke="#38bdf8" strokeWidth="3" opacity={stage.id === 'precipitation' ? 1 : 0.2}>
            <line x1="185" y1="118" x2="178" y2="165" />
            <line x1="215" y1="118" x2="208" y2="178" />
            <line x1="245" y1="118" x2="238" y2="168" />
          </g>
          {/* Runoff */}
          <path d="M165 215 Q250 245 345 275" stroke="#14b8a6" strokeWidth="4" fill="none" opacity={stage.id === 'collection' ? 1 : 0.25} />
          {/* Labels */}
          <text x="452" y="295" fill="#e2e8f0" fontSize="13">Ocean & Lakes</text>
          <text x="172" y="92" fill="#0f172a" fontSize="12" fontWeight="600">Clouds</text>
          <text x="58" y="285" fill="#cbd5e1" fontSize="13">Land & Mountains</text>
        </svg>
      </div>
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-[#0d1424] p-5">
        <div className="space-y-2">
          <h3 className="text-base font-semibold text-white">Cycle Stages</h3>
          <div className="space-y-1.5">
            {WATER_STAGES.map((s, i) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStageIdx(i)}
                className={`w-full rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                  i === stageIdx ? 'bg-blue-600 text-white' : 'bg-slate-800/60 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {i + 1}. {s.title}
              </button>
            ))}
          </div>
        </div>
        <div className="border-t border-slate-800 pt-3">
          <p className="text-sm font-semibold text-white">{stage.title}</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">{stage.desc}</p>
        </div>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// 4. Electric Circuit & Ohm's Law
// -----------------------------------------------------------------------------
function ElectricCircuitLab() {
  const [voltage, setVoltage] = useState(12);
  const [resistance, setResistance] = useState(6);
  const [closed, setClosed] = useState(true);

  const current = closed ? voltage / resistance : 0;
  const power = closed ? voltage * current : 0;

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_290px]">
      <div className="flex flex-col items-center justify-center rounded-xl border border-slate-800 bg-[#060A14] p-6">
        <svg viewBox="0 0 600 300" className="h-[290px] w-full" aria-label="Interactive Ohm's law circuit diagram">
          <rect x="90" y="60" width="420" height="180" rx="14" fill="none" stroke={closed ? '#3b82f6' : '#334155'} strokeWidth="4" />
          {/* Battery */}
          <rect x="65" y="116" width="50" height="68" rx="8" fill="#0d1424" stroke="#60a5fa" strokeWidth="2" />
          <text x="90" y="155" textAnchor="middle" fill="#e2e8f0" fontSize="14" fontWeight="600">{voltage}V</text>
          {/* Resistor */}
          <rect x="240" y="34" width="120" height="52" rx="8" fill="#0d1424" stroke="#14b8a6" strokeWidth="2" />
          <text x="300" y="65" textAnchor="middle" fill="#e2e8f0" fontSize="14" fontWeight="600">{resistance} Ω Resistor</text>
          {/* Bulb */}
          <circle cx="510" cy="150" r="30" fill={closed ? '#fbbf24' : '#1e293b'} opacity={closed ? Math.min(0.25 + current * 0.25, 1) : 1} stroke="#cbd5e1" strokeWidth="2" />
          <text x="510" y="154" textAnchor="middle" fill={closed && current > 1.5 ? '#0f172a' : '#e2e8f0'} fontSize="11" fontWeight="600">Lamp</text>
          {/* Switch */}
          <rect x="255" y="218" width="90" height="44" rx="8" fill="#0d1424" stroke="#64748b" strokeWidth="2" />
          <text x="300" y="245" textAnchor="middle" fill={closed ? '#14b8a6' : '#f59e0b'} fontSize="12" fontWeight="600">
            {closed ? 'CLOSED' : 'OPEN'}
          </text>
        </svg>
        <p className="mt-2 font-mono text-sm tabular-nums text-slate-200">
          I = V / R = {voltage} / {resistance} = <span className="text-teal-300">{current.toFixed(2)} A</span> · Power = {power.toFixed(1)} W
        </p>
      </div>
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-[#0d1424] p-5">
        <div className="space-y-4">
          <h3 className="text-base font-semibold text-white">Circuit Controls</h3>
          <label className="block space-y-1.5 text-xs text-slate-300">
            <span className="flex justify-between">
              <span>Voltage (V)</span>
              <span className="font-mono tabular-nums text-blue-300">{voltage} V</span>
            </span>
            <input type="range" min={1} max={24} value={voltage} onChange={(e) => setVoltage(Number(e.target.value))} className="w-full accent-blue-500" />
          </label>
          <label className="block space-y-1.5 text-xs text-slate-300">
            <span className="flex justify-between">
              <span>Resistance (R)</span>
              <span className="font-mono tabular-nums text-teal-300">{resistance} Ω</span>
            </span>
            <input type="range" min={1} max={20} value={resistance} onChange={(e) => setResistance(Number(e.target.value))} className="w-full accent-teal-500" />
          </label>
          <button
            type="button"
            onClick={() => setClosed((c) => !c)}
            className={`w-full rounded-lg py-2 text-xs font-medium transition-colors ${
              closed ? 'bg-teal-600 text-white hover:bg-teal-500' : 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
            }`}
          >
            {closed ? 'Open Switch (Stop Flow)' : 'Close Switch (Complete Loop)'}
          </button>
        </div>
        <p className="border-t border-slate-800 pt-3 text-xs leading-relaxed text-slate-400">
          Raising voltage increases current flow; raising resistance slows it down. An open switch stops current immediately.
        </p>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// 5. 3D Geometric Solids (Euler's Formula)
// -----------------------------------------------------------------------------
const SOLIDS = [
  { key: 'cube', name: 'Cube', V: 8, E: 12, F: 6 },
  { key: 'tetra', name: 'Tetrahedron', V: 4, E: 6, F: 4 },
  { key: 'octa', name: 'Octahedron', V: 6, E: 12, F: 8 },
  { key: 'dodeca', name: 'Dodecahedron', V: 20, E: 30, F: 12 },
  { key: 'icosa', name: 'Icosahedron', V: 12, E: 30, F: 20 },
] as const;

function Geometry3DLab() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [solidKey, setSolidKey] = useState<(typeof SOLIDS)[number]['key']>('dodeca');
  const [wireframe, setWireframe] = useState(false);
  const [scale, setScale] = useState(1);
  const solidRef = useRef(solidKey);
  const wireRef = useRef(wireframe);
  const scaleRef = useRef(scale);
  solidRef.current = solidKey;
  wireRef.current = wireframe;
  scaleRef.current = scale;

  const activeSolid = SOLIDS.find((s) => s.key === solidKey) ?? SOLIDS[3];

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || !isWebGLAvailable()) return;
    const isSw = detectSoftwareGl();
    const renderer = createConfiguredRenderer(mount, false);
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060a14);
    const envTex = applyStudioEnvironment(renderer, scene);
    const camera = new THREE.PerspectiveCamera(42, Math.max(mount.clientWidth, 1) / Math.max(mount.clientHeight, 1), 0.1, 40);
    camera.position.set(0, 1.8, 5.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSw;

    const key = new THREE.DirectionalLight(0xfff4e0, 2.0);
    key.position.set(4, 6, 5);
    scene.add(key, new THREE.HemisphereLight(0x93c5fd, 0x0b1120, 1.1));

    const mat = new THREE.MeshStandardMaterial({ color: 0x14b8a6, roughness: 0.28, metalness: 0.55 });
    const edgeMat = new THREE.LineBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.6 });

    const geos: Record<string, THREE.BufferGeometry> = {
      cube: new THREE.BoxGeometry(2, 2, 2),
      tetra: new THREE.TetrahedronGeometry(1.75),
      octa: new THREE.OctahedronGeometry(1.65),
      dodeca: new THREE.DodecahedronGeometry(1.5),
      icosa: new THREE.IcosahedronGeometry(1.55),
    };

    const group = new THREE.Group();
    const mesh = new THREE.Mesh(geos[solidRef.current], mat);
    let edges = new THREE.LineSegments(new THREE.EdgesGeometry(geos[solidRef.current]), edgeMat);
    group.add(mesh, edges);
    scene.add(group);

    let lastKey = solidRef.current;
    let frameId = 0;
    let timerId = 0;
    let disposed = false;
    const stopResize = observeCanvasResize(mount, camera, renderer);

    const tick = () => {
      if (disposed) return;
      if (solidRef.current !== lastKey) {
        lastKey = solidRef.current;
        mesh.geometry = geos[lastKey];
        group.remove(edges);
        edges.geometry.dispose();
        edges = new THREE.LineSegments(new THREE.EdgesGeometry(geos[lastKey]), edgeMat);
        group.add(edges);
      }
      mat.wireframe = wireRef.current;
      group.scale.setScalar(scaleRef.current);
      group.rotation.y += 0.006;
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
      cancelAnimationFrame(frameId);
      clearTimeout(timerId);
      stopResize();
      controls.dispose();
      Object.values(geos).forEach((g) => g.dispose());
      edges.geometry.dispose();
      mat.dispose();
      edgeMat.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_290px]">
      <div ref={mountRef} className="h-[400px] overflow-hidden rounded-xl border border-slate-800 bg-[#060A14]" />
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-[#0d1424] p-5">
        <div className="space-y-4">
          <h3 className="text-base font-semibold text-white">Select Solid</h3>
          <div className="space-y-1.5">
            {SOLIDS.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => setSolidKey(s.key)}
                className={`w-full rounded-lg px-3 py-1.5 text-left text-xs font-medium ${
                  solidKey === s.key ? 'bg-teal-600 text-white' : 'bg-slate-800/70 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {s.name}
              </button>
            ))}
          </div>
          <label className="block space-y-1.5 text-xs text-slate-300">
            <span className="flex justify-between">
              <span>Scale factor</span>
              <span className="font-mono tabular-nums text-teal-300">{scale.toFixed(1)}×</span>
            </span>
            <input type="range" min={0.6} max={1.4} step={0.1} value={scale} onChange={(e) => setScale(Number(e.target.value))} className="w-full accent-teal-500" />
          </label>
          <button
            type="button"
            onClick={() => setWireframe((w) => !w)}
            className="w-full rounded-lg border border-slate-700 bg-slate-800/70 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
          >
            {wireframe ? 'Show Solid Faces' : 'Show Wireframe'}
          </button>
        </div>
        <div className="border-t border-slate-800 pt-3 font-mono text-xs tabular-nums text-slate-300">
          <p className="text-slate-400">Euler’s Formula: V − E + F = 2</p>
          <p className="mt-1 text-sm text-white">
            {activeSolid.V} − {activeSolid.E} + {activeSolid.F} = {activeSolid.V - activeSolid.E + activeSolid.F}
          </p>
        </div>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// 6. Unit Circle Trigonometry
// -----------------------------------------------------------------------------
function TrigonometryLab() {
  const [deg, setDeg] = useState(45);
  const rad = (deg * Math.PI) / 180;
  const cx = 180;
  const cy = 160;
  const r = 110;
  const px = cx + Math.cos(rad) * r;
  const py = cy - Math.sin(rad) * r;
  const sinVal = Math.sin(rad);
  const cosVal = Math.cos(rad);
  const tanStr = Math.abs(cosVal) < 0.01 ? 'Undefined' : (sinVal / cosVal).toFixed(3);

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_290px]">
      <div className="flex items-center justify-center rounded-xl border border-slate-800 bg-[#060A14] p-4">
        <svg viewBox="0 0 360 320" className="h-[340px] w-full max-w-[400px]" aria-label="Unit circle trigonometry diagram">
          <line x1="30" y1={cy} x2="330" y2={cy} stroke="#334155" strokeWidth="1.5" />
          <line x1={cx} y1="20" x2={cx} y2="300" stroke="#334155" strokeWidth="1.5" />
          <circle cx={cx} cy={cy} r={r} fill="none" stroke="#475569" strokeWidth="2" />
          <line x1={cx} y1={cy} x2={px} y2={cy} stroke="#3b82f6" strokeWidth="3.5" />
          <line x1={px} y1={cy} x2={px} y2={py} stroke="#14b8a6" strokeWidth="3.5" />
          <line x1={cx} y1={cy} x2={px} y2={py} stroke="#e2e8f0" strokeWidth="2" />
          <circle cx={px} cy={py} r="6" fill="#8b5cf6" />
          <text x={px + 10} y={py - 8} fill="#e2e8f0" fontSize="11" fontFamily="IBM Plex Mono">
            ({cosVal.toFixed(2)}, {sinVal.toFixed(2)})
          </text>
        </svg>
      </div>
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-[#0d1424] p-5">
        <div className="space-y-4">
          <h3 className="text-base font-semibold text-white">Angle Explorer</h3>
          <label className="block space-y-1.5 text-xs text-slate-300">
            <span className="flex justify-between">
              <span>Angle θ</span>
              <span className="font-mono tabular-nums text-violet-300">{deg}° ({rad.toFixed(2)} rad)</span>
            </span>
            <input type="range" min={0} max={360} value={deg} onChange={(e) => setDeg(Number(e.target.value))} className="w-full accent-violet-500" />
          </label>
          <div className="grid grid-cols-4 gap-1.5">
            {[0, 30, 45, 60, 90, 120, 180, 270].map((a) => (
              <button key={a} type="button" onClick={() => setDeg(a)} className="rounded bg-slate-800/70 py-1 text-[11px] font-mono text-slate-200 hover:bg-slate-700">
                {a}°
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-1.5 border-t border-slate-800 pt-3 font-mono text-xs tabular-nums">
          <p className="flex justify-between text-teal-300"><span>sin(θ)</span><span>{sinVal.toFixed(3)}</span></p>
          <p className="flex justify-between text-blue-300"><span>cos(θ)</span><span>{cosVal.toFixed(3)}</span></p>
          <p className="flex justify-between text-slate-200"><span>tan(θ)</span><span>{tanStr}</span></p>
          <p className="pt-1 text-[11px] text-slate-400">sin² + cos² = {(sinVal * sinVal + cosVal * cosVal).toFixed(3)}</p>
        </div>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// 7. Coordinate Geometry (y = mx + b)
// -----------------------------------------------------------------------------
function CoordinateGeometryLab() {
  const [m, setM] = useState(1);
  const [b, setB] = useState(0);

  const mapX = (x: number) => 200 + x * 24;
  const mapY = (y: number) => 160 - y * 24;
  const x1 = -8;
  const x2 = 8;

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_290px]">
      <div className="flex items-center justify-center rounded-xl border border-slate-800 bg-[#060A14] p-4">
        <svg viewBox="0 0 400 320" className="h-[340px] w-full max-w-[440px]" aria-label="Coordinate geometry line plotter">
          {Array.from({ length: 15 }, (_, i) => i - 7).map((n) => (
            <g key={n}>
              <line x1={mapX(n)} y1="10" x2={mapX(n)} y2="310" stroke={n === 0 ? '#64748b' : '#1e293b'} strokeWidth={n === 0 ? 1.8 : 1} />
              <line x1="20" y1={mapY(n)} x2="380" y2={mapY(n)} stroke={n === 0 ? '#64748b' : '#1e293b'} strokeWidth={n === 0 ? 1.8 : 1} />
            </g>
          ))}
          <line x1={mapX(x1)} y1={mapY(m * x1 + b)} x2={mapX(x2)} y2={mapY(m * x2 + b)} stroke="#14b8a6" strokeWidth="3.5" />
          <circle cx={mapX(0)} cy={mapY(b)} r="6" fill="#3b82f6" />
          <text x={mapX(0) + 10} y={mapY(b) - 8} fill="#dbeafe" fontSize="11" fontFamily="IBM Plex Mono">
            (0, {b})
          </text>
        </svg>
      </div>
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-[#0d1424] p-5">
        <div className="space-y-4">
          <h3 className="text-base font-semibold text-white">Line Equation</h3>
          <p className="rounded-lg border border-slate-800 bg-[#060A14] px-3 py-2 font-mono text-sm text-teal-300">
            y = {m}x {b >= 0 ? `+ ${b}` : `− ${Math.abs(b)}`}
          </p>
          <label className="block space-y-1.5 text-xs text-slate-300">
            <span className="flex justify-between">
              <span>Slope (m)</span>
              <span className="font-mono tabular-nums text-teal-300">{m.toFixed(1)}</span>
            </span>
            <input type="range" min={-3} max={3} step={0.5} value={m} onChange={(e) => setM(Number(e.target.value))} className="w-full accent-teal-500" />
          </label>
          <label className="block space-y-1.5 text-xs text-slate-300">
            <span className="flex justify-between">
              <span>y-intercept (b)</span>
              <span className="font-mono tabular-nums text-blue-300">{b}</span>
            </span>
            <input type="range" min={-5} max={5} step={1} value={b} onChange={(e) => setB(Number(e.target.value))} className="w-full accent-blue-500" />
          </label>
        </div>
        <p className="border-t border-slate-800 pt-3 text-xs leading-relaxed text-slate-400">
          {m > 0 ? 'Positive slope rises from left to right.' : m < 0 ? 'Negative slope falls from left to right.' : 'Zero slope draws a flat horizontal line.'}
        </p>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// 8. Animated Loop & Condition Execution Tracer
// -----------------------------------------------------------------------------
function LoopTracerLab() {
  const [limit, setLimit] = useState(5);
  const [step, setStep] = useState(0);

  const trace = useMemo(() => {
    const steps: Array<{ i: number; isEven: boolean; total: number; line: number }> = [];
    let total = 0;
    for (let i = 1; i <= limit; i++) {
      const isEven = i % 2 === 0;
      if (isEven) total += i;
      steps.push({ i, isEven, total, line: isEven ? 3 : 4 });
    }
    return steps;
  }, [limit]);

  const current = step > 0 ? trace[Math.min(step - 1, trace.length - 1)] : null;

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_290px]">
      <div className="space-y-4 rounded-xl border border-slate-800 bg-[#060A14] p-5 font-mono text-xs sm:text-sm">
        {[
          { num: 1, code: 'total = 0' },
          { num: 2, code: `for i in range(1, ${limit + 1}):` },
          { num: 3, code: '    if i % 2 == 0: total += i' },
          { num: 4, code: '    else: pass  # skip odd number' },
          { num: 5, code: 'print(total)' },
        ].map((row) => {
          const active =
            (step === 0 && row.num === 1) ||
            (current && row.num === current.line) ||
            (step >= trace.length + 1 && row.num === 5);
          return (
            <div
              key={row.num}
              className={`flex gap-4 rounded-lg px-3 py-2 transition-colors ${
                active ? 'bg-violet-600/25 text-white ring-1 ring-violet-500/60' : 'text-slate-400'
              }`}
            >
              <span className="w-4 select-none text-slate-600">{row.num}</span>
              <span className="whitespace-pre">{row.code}</span>
            </div>
          );
        })}

        <div className="mt-4 flex flex-wrap gap-2">
          {trace.map((item, idx) => (
            <div
              key={item.i}
              className={`rounded-lg border px-3 py-2 text-xs ${
                idx < step
                  ? item.isEven
                    ? 'border-teal-500/60 bg-teal-500/15 text-teal-200'
                    : 'border-slate-700 bg-slate-800/70 text-slate-400'
                  : 'border-slate-800 text-slate-600'
              }`}
            >
              i={item.i} · {item.isEven ? 'even (+i)' : 'odd (skip)'}
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-[#0d1424] p-5">
        <div className="space-y-4">
          <h3 className="text-base font-semibold text-white">Execution Controls</h3>
          <label className="block space-y-1.5 text-xs text-slate-300">
            <span className="flex justify-between">
              <span>Upper bound (n)</span>
              <span className="font-mono tabular-nums text-violet-300">{limit}</span>
            </span>
            <input
              type="range"
              min={3}
              max={8}
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value));
                setStep(0);
              }}
              className="w-full accent-violet-500"
            />
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(s + 1, trace.length + 1))}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-violet-600 py-2 text-xs font-medium text-white hover:bg-violet-500"
            >
              <SkipForward className="h-3.5 w-3.5" />
              Step Next
            </button>
            <button
              type="button"
              onClick={() => setStep(0)}
              className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800"
              aria-label="Reset loop"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        <div className="space-y-1 border-t border-slate-800 pt-3 font-mono text-xs tabular-nums">
          <p className="flex justify-between text-slate-300"><span>Current i</span><span>{current ? current.i : '—'}</span></p>
          <p className="flex justify-between text-teal-300"><span>Running total</span><span>{current ? current.total : 0}</span></p>
        </div>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// 9. Logic Gate Puzzle
// -----------------------------------------------------------------------------
function LogicGatesLab() {
  const [inA, setInA] = useState(true);
  const [inB, setInB] = useState(false);
  const [gate, setGate] = useState<'AND' | 'OR' | 'XOR' | 'NAND'>('AND');

  const out =
    gate === 'AND' ? inA && inB : gate === 'OR' ? inA || inB : gate === 'XOR' ? inA !== inB : !(inA && inB);

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_290px]">
      <div className="flex flex-col items-center justify-center gap-6 rounded-xl border border-slate-800 bg-[#060A14] p-8">
        <div className="flex w-full max-w-md items-center justify-between gap-4">
          <div className="flex flex-col gap-4">
            <button
              type="button"
              onClick={() => setInA((v) => !v)}
              className={`rounded-lg border px-5 py-3 font-mono text-sm font-semibold ${
                inA ? 'border-teal-500 bg-teal-500/20 text-teal-200' : 'border-slate-700 bg-slate-900 text-slate-400'
              }`}
            >
              A = {inA ? '1' : '0'}
            </button>
            <button
              type="button"
              onClick={() => setInB((v) => !v)}
              className={`rounded-lg border px-5 py-3 font-mono text-sm font-semibold ${
                inB ? 'border-teal-500 bg-teal-500/20 text-teal-200' : 'border-slate-700 bg-slate-900 text-slate-400'
              }`}
            >
              B = {inB ? '1' : '0'}
            </button>
          </div>
          <div className="rounded-xl border border-violet-500/60 bg-violet-500/15 px-7 py-6 text-center">
            <p className="font-mono text-lg font-semibold text-white">{gate}</p>
            <p className="mt-1 text-[11px] text-slate-300">Boolean Gate</p>
          </div>
          <div
            className={`rounded-xl border px-6 py-5 font-mono text-lg font-semibold ${
              out ? 'border-emerald-500 bg-emerald-500/20 text-emerald-200' : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            {out ? '1' : '0'}
          </div>
        </div>
        <p className="text-xs text-slate-400">Click Input A or B to switch between binary 1 (True) and 0 (False).</p>
      </div>
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-[#0d1424] p-5">
        <div className="space-y-3">
          <h3 className="text-base font-semibold text-white">Choose Gate</h3>
          <div className="grid grid-cols-2 gap-1.5">
            {(['AND', 'OR', 'XOR', 'NAND'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGate(g)}
                className={`rounded-lg py-2 font-mono text-xs font-medium ${
                  gate === g ? 'bg-violet-600 text-white' : 'bg-slate-800/70 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </div>
        <div className="border-t border-slate-800 pt-3 font-mono text-[11px] text-slate-400">
          <p className="mb-1 text-slate-200">Truth Rule ({gate})</p>
          {gate === 'AND' && <p>Outputs 1 only when both A and B are 1.</p>}
          {gate === 'OR' && <p>Outputs 1 when either A, B, or both are 1.</p>}
          {gate === 'XOR' && <p>Outputs 1 only when A and B are different.</p>}
          {gate === 'NAND' && <p>Opposite of AND — outputs 0 only when both are 1.</p>}
        </div>
      </div>
    </div>
  );
}

export function VisualizationRenderer({ vizKey }: { vizKey: VisualizationKey }) {
  switch (vizKey) {
    case 'solar-system':
      return <SolarSystemLab />;
    case 'states-of-matter':
      return <StatesOfMatterLab />;
    case 'water-cycle':
      return <WaterCycleLab />;
    case 'electric-circuit':
      return <ElectricCircuitLab />;
    case 'geometry-3d':
      return <Geometry3DLab />;
    case 'trigonometry':
      return <TrigonometryLab />;
    case 'coordinate-geometry':
      return <CoordinateGeometryLab />;
    case 'loop-tracer':
      return <LoopTracerLab />;
    case 'logic-gates':
      return <LogicGatesLab />;
  }
}
