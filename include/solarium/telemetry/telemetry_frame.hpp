#pragma once

#include <array>
#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace solarium::telemetry {

enum class TimeScale { UTC, TAI, TT, TDB };
enum class FrameKind { Inertial, BodyFixed };

struct Epoch {
    std::int64_t day = 0;
    double fraction = 0.0;
    TimeScale scale = TimeScale::TDB;
};

struct FrameDescriptor {
    std::string center;
    std::string orientation = "ICRF";
    FrameKind kind = FrameKind::Inertial;
};

struct OrbitalElements {
    std::optional<double> semiMajorAxisM;
    std::optional<double> eccentricity;
    std::optional<double> inclinationRad;
    std::optional<double> longitudeAscendingNodeRad;
    std::optional<double> argumentPeriapsisRad;
    std::optional<double> trueAnomalyRad;
};

struct BodyState {
    std::string id;
    std::array<double, 3> positionM{};
    std::array<double, 3> velocityMps{};
    std::optional<double> massKg;
    std::optional<double> radiusM;
    std::optional<OrbitalElements> orbitalElements;
};

struct Diagnostics {
    std::optional<double> totalEnergyJ;
    std::optional<std::array<double, 3>> angularMomentumKgM2ps;
    std::optional<double> relativeEnergyDrift;
    std::optional<double> relativeAngularMomentumDrift;
    std::string integrator;
    std::uint64_t acceptedSteps = 0;
    std::uint64_t rejectedSteps = 0;
};

struct FrameSnapshot {
    std::string datasetId;
    std::uint64_t sequence = 0;
    Epoch epoch;
    double simulationSeconds = 0.0;
    FrameDescriptor frame;
    std::vector<BodyState> bodies;
    Diagnostics diagnostics;
};

class JsonWriter final {
public:
    [[nodiscard]] static std::string write(const FrameSnapshot& snapshot);
    [[nodiscard]] static bool isValid(const FrameSnapshot& snapshot) noexcept;
};

} // namespace solarium::telemetry
