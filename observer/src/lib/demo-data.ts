import type { TelemetryEvent, TelemetryFrame } from "./telemetry";

const AU = 149_597_870_700;
const DAY = 86_400;

const baseBodies = [
  { id: "sun", positionM: [0, 0, 0] as [number, number, number], velocityMps: [0, 0, 0] as [number, number, number], massKg: 1.98847e30, radiusM: 6.9634e8 },
  { id: "earth", positionM: [AU, 0, 0] as [number, number, number], velocityMps: [0, 29_780, 0] as [number, number, number], massKg: 5.9722e24, radiusM: 6.371e6 },
  { id: "mars", positionM: [1.524 * AU, 0, 0] as [number, number, number], velocityMps: [0, 24_077, 0] as [number, number, number], massKg: 6.4171e23, radiusM: 3.3895e6 },
  { id: "jupiter", positionM: [5.204 * AU, 0, 0] as [number, number, number], velocityMps: [0, 13_070, 0] as [number, number, number], massKg: 1.8982e27, radiusM: 6.9911e7 },
];

export const demoFrames: TelemetryFrame[] = Array.from({ length: 96 }, (_, index) => {
  const angle = (index / 96) * Math.PI * 2;
  const bodies = baseBodies.map((body, bodyIndex) => {
    if (bodyIndex === 0) return body;
    const radius = Math.hypot(body.positionM[0], body.positionM[1]);
    const phase = angle / Math.sqrt(bodyIndex);
    return {
      ...body,
      positionM: [radius * Math.cos(phase), radius * Math.sin(phase), 0] as [number, number, number],
      velocityMps: [-body.velocityMps[1] * Math.sin(phase), body.velocityMps[1] * Math.cos(phase), 0] as [number, number, number],
    };
  });

  return {
    schemaVersion: 1,
    datasetId: "solarium-demo-2026",
    sequence: index,
    epoch: { day: 2_460_000 + Math.floor(index / 96 * 365), fraction: (index % 96) / 96, scale: "TDB" },
    simulationSeconds: index * DAY * 3.8,
    frame: { center: "Solar System Barycenter", orientation: "ICRF", kind: "inertial" },
    bodies,
    diagnostics: {
      totalEnergyJ: -1.9e35 + Math.sin(angle) * 1.2e30,
      angularMomentumKgM2ps: [0, 0, 3.1e43],
      relativeEnergyDrift: Math.sin(angle) * 6.3e-6,
      relativeAngularMomentumDrift: Math.cos(angle) * 2.1e-7,
      integrator: "Velocity Verlet",
      acceptedSteps: 12000 + index,
      rejectedSteps: 0,
    },
  } satisfies TelemetryFrame;
});

export const demoEvents: TelemetryEvent[] = [
  { id: "event-001", type: "conjunction", epoch: demoFrames[12].epoch, bodies: ["earth", "mars"], status: "detected", method: "relative-longitude root" },
  { id: "event-002", type: "close-approach", epoch: demoFrames[38].epoch, bodies: ["earth", "mars"], status: "candidate", method: "minimum-separation search", separationM: 7.8e10 },
  { id: "event-003", type: "periapsis", epoch: demoFrames[61].epoch, bodies: ["mars"], status: "detected", method: "radial-velocity zero crossing" },
];
