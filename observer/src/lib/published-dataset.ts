import { parseTelemetryEvent, parseTelemetryFrame, type TelemetryEvent, type TelemetryFrame } from "./telemetry";

interface TelemetryChunk {
  url: string;
  byteSize: number;
  sha256: string;
}

interface TelemetryManifest {
  schemaVersion: 1;
  datasetId: string;
  frameCount: number;
  bodyCount: number;
  chunkCount: number;
  timeScale: "UTC" | "TAI" | "TT" | "TDB";
  frame: { center: string; orientation: string; kind: "inertial" | "body-fixed" };
  chunks: TelemetryChunk[];
  eventsUrl?: string;
}

const MAX_CHUNKS = 8;
const MAX_CHUNK_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_BYTES = 32 * 1024 * 1024;

async function readBoundedBytes(response: Response, maximumBytes: number): Promise<Uint8Array> {
  if (!response.body) throw new Error("Telemetry response has no readable body");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const result = await reader.read();
    if (result.done) break;
    totalBytes += result.value.byteLength;
    if (totalBytes > maximumBytes) {
      await reader.cancel();
      throw new Error("Telemetry response exceeds its size limit");
    }
    chunks.push(result.value);
  }
  const output = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}

async function fetchVerifiedChunk(chunk: TelemetryChunk, manifestUrl: string): Promise<string> {
  if (!chunk.url || !Number.isSafeInteger(chunk.byteSize) ||
      chunk.byteSize < 1 || chunk.byteSize > MAX_CHUNK_BYTES ||
      !/^[a-f0-9]{64}$/i.test(chunk.sha256)) {
    throw new Error("Telemetry chunk metadata is invalid");
  }
  const resolvedUrl = new URL(chunk.url, manifestUrl);
  if (resolvedUrl.origin !== new URL(manifestUrl).origin) throw new Error("Telemetry chunks must use the manifest origin");
  const response = await fetch(resolvedUrl, { cache: "force-cache" });
  if (!response.ok) throw new Error(`Telemetry chunk request failed: ${response.status}`);
  const bytes = await readBoundedBytes(response, MAX_CHUNK_BYTES);
  if (bytes.byteLength !== chunk.byteSize) throw new Error("Telemetry chunk size mismatch");
  const digest = await crypto.subtle.digest("SHA-256", bytes.buffer as ArrayBuffer);
  const actual = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  if (actual.toLowerCase() !== chunk.sha256.toLowerCase()) throw new Error("Telemetry chunk checksum mismatch");
  return new TextDecoder().decode(bytes);
}

export async function loadPublishedDataset(manifestUrl: string): Promise<{
  frames: TelemetryFrame[];
  events: TelemetryEvent[];
  datasetId: string;
}> {
  const response = await fetch(manifestUrl, { cache: "no-cache" });
  if (!response.ok) throw new Error(`Telemetry manifest request failed: ${response.status}`);
  const manifestLength = Number(response.headers.get("content-length") ?? 0);
  if (manifestLength > 256 * 1024) throw new Error("Telemetry manifest exceeds size limit");
  const manifestBytes = await readBoundedBytes(response, 256 * 1024);
  const manifestText = new TextDecoder().decode(manifestBytes);
  const manifest = JSON.parse(manifestText) as TelemetryManifest;
  if (manifest.schemaVersion !== 1 || typeof manifest.datasetId !== "string" ||
      !Number.isSafeInteger(manifest.frameCount) || manifest.frameCount < 1 ||
      !Number.isSafeInteger(manifest.bodyCount) || manifest.bodyCount < 1 || manifest.bodyCount > 10000 ||
      !Number.isSafeInteger(manifest.chunkCount) ||
      !["UTC", "TAI", "TT", "TDB"].includes(manifest.timeScale) ||
      !manifest.frame || typeof manifest.frame.center !== "string" ||
      typeof manifest.frame.orientation !== "string" ||
      !["inertial", "body-fixed"].includes(manifest.frame.kind) ||
      !Array.isArray(manifest.chunks) || manifest.chunks.length < 1 ||
      manifest.chunkCount !== manifest.chunks.length ||
      manifest.chunks.length > MAX_CHUNKS) {
    throw new Error("Unsupported or invalid telemetry manifest");
  }
  const totalBytes = manifest.chunks.reduce((sum, chunk) => sum + chunk.byteSize, 0);
  if (!Number.isSafeInteger(totalBytes) || totalBytes > MAX_TOTAL_BYTES) {
    throw new Error("Published dataset exceeds the browser loading budget");
  }

  const chunks = await Promise.all(manifest.chunks.map((chunk) => fetchVerifiedChunk(chunk, manifestUrl)));
  const frames = chunks.flatMap((chunk) => chunk.split(/\r?\n/).filter(Boolean).map((line) => {
    const parsed: unknown = JSON.parse(line);
    const frame = parseTelemetryFrame(parsed);
    if (frame.datasetId !== manifest.datasetId) throw new Error("Frame dataset identity mismatch");
    if (frame.bodies.length !== manifest.bodyCount ||
        frame.epoch.scale !== manifest.timeScale ||
        frame.frame.center !== manifest.frame.center ||
        frame.frame.orientation !== manifest.frame.orientation ||
        frame.frame.kind !== manifest.frame.kind) {
      throw new Error("Frame metadata does not match the dataset manifest");
    }
    return frame;
  })).sort((left, right) => left.sequence - right.sequence);

  if (frames.length !== manifest.frameCount) throw new Error("Published frame count mismatch");

  let events: TelemetryEvent[] = [];
  if (manifest.eventsUrl) {
    const eventUrl = new URL(manifest.eventsUrl, manifestUrl);
    if (eventUrl.origin !== new URL(manifestUrl).origin) throw new Error("Event records must use the manifest origin");
    const eventResponse = await fetch(eventUrl, { cache: "force-cache" });
    if (!eventResponse.ok) throw new Error("Unable to load event records");
    const eventBytes = await readBoundedBytes(eventResponse, 2 * 1024 * 1024);
    const eventText = new TextDecoder().decode(eventBytes);
    events = eventText.split(/\r?\n/).filter(Boolean).map((line) => parseTelemetryEvent(JSON.parse(line)));
  }

  return { frames, events, datasetId: manifest.datasetId };
}
