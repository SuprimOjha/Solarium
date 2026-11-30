# Solarium Observer Telemetry Contract v1

## Purpose

This contract is the read-only boundary between the authoritative C++20 simulation and any observer UI. The C++ engine owns integration, physical state, ephemeris resolution, event detection, and diagnostics. The dashboard only renders published records.

## Publication model

- Generate telemetry offline or in a separately managed compute process.
- Publish immutable, versioned dataset directories to static hosting or object storage behind a CDN.
- Publish a small manifest last. The manifest points only to completed immutable files.
- The Vercel Hobby application serves the UI and fetches snapshots on user navigation or explicit timeline scrubbing. It must not run a high-frequency polling loop.
- Use HTTP compression and cache immutable files with long-lived cache headers. Give the manifest a short cache lifetime.
- Never expose a write endpoint in the public observer application.

## Dataset layout

```
telemetry/
  manifest.json
  v1/
    metadata.json
    frames-000000.ndjson
    events.ndjson
    diagnostics.ndjson
```

NDJSON is used for append-friendly offline generation and streaming parsing. A publisher may additionally create compact binary chunks; those must retain the same logical fields and schema version.

## Manifest

The manifest contains `schemaVersion`, `datasetId`, `generatedAt`, `engineVersion`, `source`, `timeScale`, `frame`, `units`, `frameCount`, `bodyCount`, `chunkCount`, and immutable chunk URLs with byte sizes and SHA-256 checksums. Clients reject unsupported major schema versions and verify chunk identity before rendering.

## Frame record

Each frame contains:
- `sequence`: monotonically increasing integer within the dataset.
- `epoch`: `{ day: integer, fraction: number, scale: "TDB" | "TT" | "UTC" }`. Keep the split Julian date; do not collapse it to one large floating-point value.
- `simulationSeconds`: elapsed simulation seconds.
- `frame`: explicit center, orientation, and frame kind.
- `bodies`: stable body IDs with SI position (m), velocity (m/s), mass (kg), radius (m), and optional osculating orbital elements.
- `diagnostics`: total energy (J), angular momentum (kg m^2/s), relative energy drift, relative angular-momentum drift, solver name, accepted/rejected steps, and error estimate.

All numeric fields must be finite. Missing scientific values are represented as null with a status/reason field, never as zero or an invented estimate. Positions and velocities are always expressed in the declared frame and center.

## Event record

Events have stable IDs, event type, epoch, involved body IDs, confidence/status, and source method. Supported event types include conjunction, close approach, eclipse, periapsis, and apoapsis. A geometric event is not automatically a physical collision or impact prediction.

## Rendering contract

The UI converts SI values to display units at the presentation boundary only. Visualization scaling, sprite size, camera coordinates, and CSS layout never flow back into physical state. Timeline playback interpolates only between compatible frames (same dataset, frame, center, body identity, and time scale); otherwise it displays the nearest recorded frame.

## Security and reliability

- Treat all downloaded telemetry as untrusted input.
- Validate schema version, record sizes, array lengths, numeric finiteness, and body identifiers.
- Cap chunk size and event count before parsing.
- Do not evaluate downloaded code or HTML.
- Avoid secrets and private filesystem paths in published metadata.
- Publish immutable chunks before updating the manifest, so clients never observe a half-written dataset.
- Keep a provenance record for every external ephemeris source and kernel set.

## Vercel Hobby operating envelope

The dashboard is a static-first Next.js application. It uses CDN-cached static assets and explicit user-triggered dataset/chunk fetches. It does not use WebSockets, server-side simulation, cron-driven high-frequency refresh, or a persistent process. Large datasets are split into bounded chunks and loaded around the selected timeline position. The default page can render a small bundled demonstration fixture without a backend.

## Compatibility

Schema version 1 is additive within the major version. Breaking field meaning or units requires a new major schema version. The C++ exporter and TypeScript decoder must share golden fixtures and contract tests.
