export type TimeScale = "UTC" | "TAI" | "TT" | "TDB";

export interface TelemetryEpoch {
  day: number;
  fraction: number;
  scale: TimeScale;
}

export interface TelemetryBody {
  id: string;
  positionM: [number, number, number];
  velocityMps: [number, number, number];
  massKg: number | null;
  radiusM: number | null;
  orbitalElements?: {
    semiMajorAxisM?: number;
    eccentricity?: number;
    inclinationRad?: number;
    longitudeAscendingNodeRad?: number;
    argumentPeriapsisRad?: number;
    trueAnomalyRad?: number;
  } | null;
}

export interface TelemetryFrame {
  schemaVersion: 1;
  datasetId: string;
  sequence: number;
  epoch: TelemetryEpoch;
  simulationSeconds: number;
  frame: { center: string; orientation: string; kind: "inertial" | "body-fixed" };
  bodies: TelemetryBody[];
  diagnostics: {
    totalEnergyJ: number | null;
    angularMomentumKgM2ps: [number, number, number] | null;
    relativeEnergyDrift: number | null;
    relativeAngularMomentumDrift: number | null;
    integrator: string;
    acceptedSteps: number;
    rejectedSteps: number;
  };
}

export interface TelemetryEvent {
  id: string;
  type: "conjunction" | "close-approach" | "eclipse" | "periapsis" | "apoapsis";
  epoch: TelemetryEpoch;
  bodies: string[];
  status: "detected" | "candidate" | "uncertain";
  method: string;
  separationM?: number;
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function vector3(value: unknown): value is [number, number, number] {
  return Array.isArray(value) && value.length === 3 && value.every(finite);
}

export function parseTelemetryFrame(value: unknown): TelemetryFrame {
  if (!value || typeof value !== "object") throw new Error("Telemetry frame must be an object");
  const frame = value as Record<string, unknown>;
  if (frame.schemaVersion !== 1) throw new Error("Unsupported telemetry schema version");
  if (typeof frame.datasetId !== "string" || !frame.datasetId) throw new Error("Missing dataset identity");
  if (!Number.isSafeInteger(frame.sequence) || (frame.sequence as number) < 0) throw new Error("Invalid frame sequence");
  if (!finite(frame.simulationSeconds)) throw new Error("Invalid simulation time");

  const epoch = frame.epoch as Record<string, unknown> | undefined;
  if (!epoch || !Number.isSafeInteger(epoch.day) || !finite(epoch.fraction) ||
      epoch.fraction < 0 || epoch.fraction >= 1 ||
      !["UTC", "TAI", "TT", "TDB"].includes(String(epoch.scale))) {
    throw new Error("Invalid split Julian epoch");
  }

  const coordinateFrame = frame.frame as Record<string, unknown> | undefined;
  if (!coordinateFrame || typeof coordinateFrame.center !== "string" ||
      typeof coordinateFrame.orientation !== "string" ||
      !["inertial", "body-fixed"].includes(String(coordinateFrame.kind))) {
    throw new Error("Invalid reference frame descriptor");
  }

  if (!Array.isArray(frame.bodies) || frame.bodies.length > 10000) throw new Error("Invalid body collection");
  const bodyIds = new Set<string>();
  const bodies = frame.bodies.map((item): TelemetryBody => {
    if (!item || typeof item !== "object") throw new Error("Invalid body record");
    const body = item as Record<string, unknown>;
    if (typeof body.id !== "string" || !body.id || bodyIds.has(body.id) || !vector3(body.positionM) || !vector3(body.velocityMps)) {
      throw new Error("Invalid or duplicate body identity or state vector");
    }
    bodyIds.add(body.id);
    if (!(body.massKg === null || (finite(body.massKg) && body.massKg >= 0)) ||
        !(body.radiusM === null || (finite(body.radiusM) && body.radiusM >= 0))) {
      throw new Error("Invalid body physical properties");
    }
    if (body.orbitalElements !== undefined && body.orbitalElements !== null) {
      if (typeof body.orbitalElements !== "object") throw new Error("Invalid orbital elements");
      const elements = body.orbitalElements as Record<string, unknown>;
      for (const key of ["semiMajorAxisM", "eccentricity", "inclinationRad", "longitudeAscendingNodeRad", "argumentPeriapsisRad", "trueAnomalyRad"]) {
        if (elements[key] !== undefined && !finite(elements[key])) throw new Error("Non-finite orbital element");
      }
    }
    return body as unknown as TelemetryBody;
  });

  const diagnostics = frame.diagnostics as Record<string, unknown> | undefined;
  if (!diagnostics || !(diagnostics.totalEnergyJ === null || finite(diagnostics.totalEnergyJ)) ||
      !(diagnostics.angularMomentumKgM2ps === null || vector3(diagnostics.angularMomentumKgM2ps)) ||
      !(diagnostics.relativeEnergyDrift === null || finite(diagnostics.relativeEnergyDrift)) ||
      !(diagnostics.relativeAngularMomentumDrift === null || finite(diagnostics.relativeAngularMomentumDrift)) ||
      typeof diagnostics.integrator !== "string" ||
      !Number.isSafeInteger(diagnostics.acceptedSteps) || (diagnostics.acceptedSteps as number) < 0 ||\n      !Number.isSafeInteger(diagnostics.rejectedSteps) || (diagnostics.rejectedSteps as number) < 0) {
    throw new Error("Invalid numerical diagnostics");
  }

  return value as TelemetryFrame;
}

export function metresToAu(metres: number): number {
  return metres / 149_597_870_700;
}

export function metresPerSecondToKmPerSecond(speed: number): number {
  return speed / 1000;
}

export function formatEpoch(epoch: TelemetryEpoch): string {
  return `JD ${epoch.day} + ${epoch.fraction.toFixed(8)} (${epoch.scale})`;
}

export function parseTelemetryEvent(value: unknown): TelemetryEvent {
  if (!value || typeof value !== "object") throw new Error("Event record must be an object");
  const event = value as Record<string, unknown>;
  if (typeof event.id !== "string" || !event.id ||
      !["conjunction", "close-approach", "eclipse", "periapsis", "apoapsis"].includes(String(event.type)) ||
      !["detected", "candidate", "uncertain"].includes(String(event.status)) ||
      typeof event.method !== "string" ||
      !Array.isArray(event.bodies) || event.bodies.length < 1 || event.bodies.length > 8 ||
      !event.bodies.every((body) => typeof body === "string" && body.length > 0)) {
    throw new Error("Invalid orbital event record");
  }
  const epoch = event.epoch as Record<string, unknown> | undefined;
  if (!epoch || !Number.isSafeInteger(epoch.day) || !finite(epoch.fraction) ||
      epoch.fraction < 0 || epoch.fraction >= 1 ||
      !["UTC", "TAI", "TT", "TDB"].includes(String(epoch.scale))) {
    throw new Error("Invalid event epoch");
  }
  if (event.separationM !== undefined && event.separationM !== null &&
      (!finite(event.separationM) || event.separationM < 0)) {
    throw new Error("Invalid event separation");
  }
  return value as TelemetryEvent;
}
