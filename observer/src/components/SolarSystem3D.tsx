"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { TelemetryBody } from "@/lib/telemetry";

const AU_METRES = 149_597_870_700;
const DISPLAY_DISTANCE_PER_AU = 3.2;

const COLORS: Record<string, number> = {
  sun: 0xffc46b,
  mercury: 0x9b9b98,
  venus: 0xd8b17b,
  earth: 0x4d9ce8,
  mars: 0xd66e50,
  jupiter: 0xc9a27d,
  saturn: 0xd7bd8a,
  uranus: 0x82cbd0,
  neptune: 0x547fe0,
};

function visualRadius(body: TelemetryBody): number {
  const physicalRadius = body.radiusM ?? 1;
  return Math.max(0.075, Math.log10(Math.max(physicalRadius, 1)) * 0.043);
}

export default function SolarSystem3D({ bodies }: { bodies: TelemetryBody[] }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const meshesRef = useRef<Map<string, THREE.Mesh>>(new Map());
  const bodySignature = bodies.map((body) => body.id).sort().join("|");

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x090f16);
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 500);
    camera.position.set(0, 17, 30);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.replaceChildren(renderer.domElement);

    scene.add(new THREE.AmbientLight(0x8da5c0, 1.0));
    const sunlight = new THREE.PointLight(0xffd18a, 180, 180, 1.7);
    sunlight.position.set(0, 0, 0);
    scene.add(sunlight);

    const starPositions = new Float32Array(1800);
    for (let index = 0; index < 600; index += 1) {
      const a = index * 2.399963229728653;
      const z = 1 - (2 * (index + 0.5)) / 600;
      const radius = 85 + (index % 7) * 3;
      const ring = Math.sqrt(1 - z * z);
      starPositions[index * 3] = Math.cos(a) * ring * radius;
      starPositions[index * 3 + 1] = z * radius;
      starPositions[index * 3 + 2] = Math.sin(a) * ring * radius;
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    const stars = new THREE.Points(
      starGeometry,
      new THREE.PointsMaterial({ color: 0x9bb4ca, size: 0.12, transparent: true, opacity: 0.72 }),
    );
    scene.add(stars);

    const bodyMeshes = new Map<string, THREE.Mesh>();
    const orbitLines: THREE.LineLoop[] = [];
    const sunBody = bodies.find((body) => body.id.toLowerCase() === "sun");
    const originX = sunBody?.positionM[0] ?? 0;
    const originY = sunBody?.positionM[1] ?? 0;
    for (const body of bodies) {
      const geometry = new THREE.SphereGeometry(visualRadius(body), 28, 20);
      const material = new THREE.MeshStandardMaterial({
        color: COLORS[body.id.toLowerCase()] ?? 0xb4bdc7,
        roughness: body.id.toLowerCase() === "sun" ? 0.55 : 0.88,
        metalness: 0.02,
        emissive: body.id.toLowerCase() === "sun" ? 0x8a4a13 : 0x000000,
        emissiveIntensity: body.id.toLowerCase() === "sun" ? 0.75 : 0,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = body.id;
      scene.add(mesh);
      bodyMeshes.set(body.id, mesh);

      if (body.id.toLowerCase() !== "sun") {
        const distanceAu = Math.hypot(body.positionM[0] - originX, body.positionM[1] - originY) / AU_METRES;
        if (distanceAu > 0) {
          const points: THREE.Vector3[] = [];
          for (let point = 0; point < 180; point += 1) {
            const angle = (point / 180) * Math.PI * 2;
            points.push(new THREE.Vector3(
              Math.cos(angle) * distanceAu * DISPLAY_DISTANCE_PER_AU,
              0,
              Math.sin(angle) * distanceAu * DISPLAY_DISTANCE_PER_AU,
            ));
          }
          const orbit = new THREE.LineLoop(
            new THREE.BufferGeometry().setFromPoints(points),
            new THREE.LineBasicMaterial({ color: 0x536678, transparent: true, opacity: 0.38 }),
          );
          scene.add(orbit);
          orbitLines.push(orbit);
        }
      }
    }
    meshesRef.current = bodyMeshes;

    const resize = () => {
      const width = Math.max(host.clientWidth, 1);
      const height = Math.max(host.clientHeight, 1);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    let animationFrame = 0;
    const render = () => {
      animationFrame = window.requestAnimationFrame(render);
      stars.rotation.y += 0.000025;
      renderer.render(scene, camera);
    };
    render();

    return () => {
      window.cancelAnimationFrame(animationFrame);
      observer.disconnect();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.LineLoop || object instanceof THREE.Points) {
          object.geometry.dispose();
          const material = object.material;
          if (Array.isArray(material)) material.forEach((item) => item.dispose());
          else material.dispose();
        }
      });
      orbitLines.length = 0;
      meshesRef.current.clear();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [bodySignature]);

  useEffect(() => {
    const sun = bodies.find((body) => body.id.toLowerCase() === "sun");
    const origin = sun?.positionM ?? [0, 0, 0];

    for (const body of bodies) {
      const mesh = meshesRef.current.get(body.id);
      if (!mesh) continue;
      mesh.position.set(
        ((body.positionM[0] - origin[0]) / AU_METRES) * DISPLAY_DISTANCE_PER_AU,
        ((body.positionM[2] - origin[2]) / AU_METRES) * DISPLAY_DISTANCE_PER_AU,
        ((body.positionM[1] - origin[1]) / AU_METRES) * DISPLAY_DISTANCE_PER_AU,
      );
    }
  }, [bodies]);

  return <div className="orbital-3d" ref={hostRef} role="img" aria-label="Three-dimensional schematic of the recorded Solar System body positions" />;
}
