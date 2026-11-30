#include "solarium/telemetry/telemetry_frame.hpp"

#include <cassert>
#include <limits>
#include <stdexcept>
#include <string>

int main() {
    using namespace solarium::telemetry;

    FrameSnapshot snapshot;
    snapshot.datasetId = "unit-test-dataset";
    snapshot.sequence = 7;
    snapshot.epoch = Epoch{2'460'000, 0.25, TimeScale::TDB};
    snapshot.simulationSeconds = 12'345.0;
    snapshot.frame = FrameDescriptor{"Solar System Barycenter", "ICRF", FrameKind::Inertial};
    snapshot.bodies.push_back(BodyState{
        "earth", {149'597'870'700.0, 0.0, 0.0}, {0.0, 29'780.0, 0.0},
        5.9722e24, 6.371e6, std::nullopt
    });
    snapshot.diagnostics = Diagnostics{
        -1.0e35, std::array<double, 3>{0.0, 0.0, 3.1e43},
        1.0e-9, 2.0e-9, "Velocity Verlet", 100, 0
    };

    assert(JsonWriter::isValid(snapshot));
    const std::string first = JsonWriter::write(snapshot);
    const std::string second = JsonWriter::write(snapshot);
    assert(first == second);
    assert(first.find("\"schemaVersion\":1") != std::string::npos);
    assert(first.find("\"positionM\":[149597870700") != std::string::npos);
    assert(first.find("\"scale\":\"TDB\"") != std::string::npos);

    FrameSnapshot invalid = snapshot;
    invalid.bodies.front().positionM[0] = std::numeric_limits<double>::quiet_NaN();
    assert(!JsonWriter::isValid(invalid));

    bool rejected = false;
    try {
        (void)JsonWriter::write(invalid);
    } catch (const std::invalid_argument&) {
        rejected = true;
    }
    assert(rejected);

    FrameSnapshot invalidEpoch = snapshot;
    invalidEpoch.epoch.fraction = 1.0;
    assert(!JsonWriter::isValid(invalidEpoch));
    return 0;
}
