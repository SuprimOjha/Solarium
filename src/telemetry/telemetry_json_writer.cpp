#include "solarium/telemetry/telemetry_frame.hpp"

#include <algorithm>
#include <cmath>
#include <iomanip>
#include <locale>
#include <sstream>
#include <stdexcept>

namespace solarium::telemetry {
namespace {

[[nodiscard]] const char* timeScaleName(TimeScale scale) noexcept {
    switch (scale) {
    case TimeScale::UTC: return "UTC";
    case TimeScale::TAI: return "TAI";
    case TimeScale::TT: return "TT";
    case TimeScale::TDB: return "TDB";
    }
    return "TDB";
}

[[nodiscard]] const char* frameKindName(FrameKind kind) noexcept {
    return kind == FrameKind::BodyFixed ? "body-fixed" : "inertial";
}

[[nodiscard]] bool finite(double value) noexcept {
    return std::isfinite(value);
}

void writeString(std::ostream& output, std::string_view value) {
    output << '"';
    for (const char rawCharacter : value) {
        const auto character = static_cast<unsigned char>(rawCharacter);
        switch (character) {
        case '"': output << "\\\""; break;
        case '\\': output << "\\\\"; break;
        case '\b': output << "\\b"; break;
        case '\f': output << "\\f"; break;
        case '\n': output << "\\n"; break;
        case '\r': output << "\\r"; break;
        case '\t': output << "\\t"; break;
        default:
            if (character < 0x20U) {
                constexpr char hex[] = "0123456789abcdef";
                output << "\\u00" << hex[(character >> 4U) & 0x0fU]
                       << hex[character & 0x0fU];
            } else {
                output << static_cast<char>(character);
            }
        }
    }
    output << '"';
}
void writeNumber(std::ostream& output, double value) {
    if (!finite(value)) {
        throw std::invalid_argument("Telemetry cannot serialize non-finite numbers");
    }
    output << value;
}

void writeOptionalNumber(std::ostream& output, const std::optional<double>& value) {
    if (value.has_value()) writeNumber(output, *value);
    else output << "null";
}

template <typename Values>
void writeVector(std::ostream& output, const Values& values) {
    output << '[';
    for (std::size_t index = 0; index < values.size(); ++index) {
        if (index != 0U) output << ',';
        writeNumber(output, values[index]);
    }
    output << ']';
}

void writeElements(std::ostream& output, const OrbitalElements& elements) {
    output << '{'
           << "\"semiMajorAxisM\":"; writeOptionalNumber(output, elements.semiMajorAxisM);
    output << ",\"eccentricity\":"; writeOptionalNumber(output, elements.eccentricity);
    output << ",\"inclinationRad\":"; writeOptionalNumber(output, elements.inclinationRad);
    output << ",\"longitudeAscendingNodeRad\":"; writeOptionalNumber(output, elements.longitudeAscendingNodeRad);
    output << ",\"argumentPeriapsisRad\":"; writeOptionalNumber(output, elements.argumentPeriapsisRad);
    output << ",\"trueAnomalyRad\":"; writeOptionalNumber(output, elements.trueAnomalyRad);
    output << '}';
}

} // namespace

bool JsonWriter::isValid(const FrameSnapshot& snapshot) noexcept {
    constexpr std::uint64_t MaxSafeInteger = 9'007'199'254'740'991ULL;
    if (snapshot.sequence > MaxSafeInteger ||
        snapshot.diagnostics.acceptedSteps > MaxSafeInteger ||
        snapshot.diagnostics.rejectedSteps > MaxSafeInteger ||
        snapshot.datasetId.empty() || snapshot.frame.center.empty() ||
        snapshot.frame.orientation.empty() || !finite(snapshot.epoch.fraction) ||
        snapshot.epoch.fraction < 0.0 || snapshot.epoch.fraction >= 1.0 ||
        !finite(snapshot.simulationSeconds) || snapshot.bodies.size() > 10000U ||
        snapshot.diagnostics.integrator.empty()) {
        return false;
    }

    for (const BodyState& body : snapshot.bodies) {
        if (body.id.empty() ||
            !std::all_of(body.positionM.begin(), body.positionM.end(), finite) ||
            !std::all_of(body.velocityMps.begin(), body.velocityMps.end(), finite)) {
            return false;
        }
        if ((body.massKg && (!finite(*body.massKg) || *body.massKg < 0.0)) ||
            (body.radiusM && (!finite(*body.radiusM) || *body.radiusM < 0.0))) {
            return false;
        }
        if (body.orbitalElements) {
            const OrbitalElements& elements = *body.orbitalElements;
            const auto validOptional = [](const std::optional<double>& value) {
                return !value.has_value() || finite(*value);
            };
            if (!validOptional(elements.semiMajorAxisM) ||
                !validOptional(elements.eccentricity) ||
                !validOptional(elements.inclinationRad) ||
                !validOptional(elements.longitudeAscendingNodeRad) ||
                !validOptional(elements.argumentPeriapsisRad) ||
                !validOptional(elements.trueAnomalyRad)) {
                return false;
            }
        }
    }

    const Diagnostics& diagnostics = snapshot.diagnostics;
    if ((diagnostics.totalEnergyJ && !finite(*diagnostics.totalEnergyJ)) ||
        (diagnostics.relativeEnergyDrift && !finite(*diagnostics.relativeEnergyDrift)) ||
        (diagnostics.relativeAngularMomentumDrift &&
         !finite(*diagnostics.relativeAngularMomentumDrift))) {
        return false;
    }
    if (diagnostics.angularMomentumKgM2ps &&
        !std::all_of(diagnostics.angularMomentumKgM2ps->begin(),
                     diagnostics.angularMomentumKgM2ps->end(), finite)) {
        return false;
    }
    return true;
}

std::string JsonWriter::write(const FrameSnapshot& snapshot) {
    if (!isValid(snapshot)) {
        throw std::invalid_argument("Invalid telemetry frame snapshot");
    }

    std::ostringstream output;
    output.imbue(std::locale::classic());
    output << std::setprecision(17);
    output << "{\"schemaVersion\":1,\"datasetId\":";
    writeString(output, snapshot.datasetId);
    output << ",\"sequence\":" << snapshot.sequence
           << ",\"epoch\":{\"day\":" << snapshot.epoch.day
           << ",\"fraction\":";
    writeNumber(output, snapshot.epoch.fraction);
    output << ",\"scale\":";
    writeString(output, timeScaleName(snapshot.epoch.scale));
    output << "},\"simulationSeconds\":";
    writeNumber(output, snapshot.simulationSeconds);
    output << ",\"frame\":{\"center\":";
    writeString(output, snapshot.frame.center);
    output << ",\"orientation\":";
    writeString(output, snapshot.frame.orientation);
    output << ",\"kind\":";
    writeString(output, frameKindName(snapshot.frame.kind));
    output << "},\"bodies\":[";

    std::vector<const BodyState*> orderedBodies;
    orderedBodies.reserve(snapshot.bodies.size());
    for (const BodyState& body : snapshot.bodies) orderedBodies.push_back(&body);
    std::sort(orderedBodies.begin(), orderedBodies.end(), [](const BodyState* left, const BodyState* right) {
        return left->id < right->id;
    });
    for (std::size_t index = 1; index < orderedBodies.size(); ++index) {
        if (orderedBodies[index - 1U]->id == orderedBodies[index]->id) {
            throw std::invalid_argument("Telemetry body identifiers must be unique");
        }
    }

    for (std::size_t index = 0; index < orderedBodies.size(); ++index) {
        if (index != 0U) output << ',';
        const BodyState& body = *orderedBodies[index];
        output << "{\"id\":";
        writeString(output, body.id);
        output << ",\"positionM\":";
        writeVector(output, body.positionM);
        output << ",\"velocityMps\":";
        writeVector(output, body.velocityMps);
        output << ",\"massKg\":";
        writeOptionalNumber(output, body.massKg);
        output << ",\"radiusM\":";
        writeOptionalNumber(output, body.radiusM);
        output << ",\"orbitalElements\":";
        if (body.orbitalElements) writeElements(output, *body.orbitalElements);
        else output << "null";
        output << '}';
    }

    const Diagnostics& diagnostics = snapshot.diagnostics;
    output << "],\"diagnostics\":{\"totalEnergyJ\":";
    writeOptionalNumber(output, diagnostics.totalEnergyJ);
    output << ",\"angularMomentumKgM2ps\":";
    if (diagnostics.angularMomentumKgM2ps) writeVector(output, *diagnostics.angularMomentumKgM2ps);
    else output << "null";
    output << ",\"relativeEnergyDrift\":";
    writeOptionalNumber(output, diagnostics.relativeEnergyDrift);
    output << ",\"relativeAngularMomentumDrift\":";
    writeOptionalNumber(output, diagnostics.relativeAngularMomentumDrift);
    output << ",\"integrator\":";
    writeString(output, diagnostics.integrator);
    output << ",\"acceptedSteps\":" << diagnostics.acceptedSteps
           << ",\"rejectedSteps\":" << diagnostics.rejectedSteps << "}}";
    return output.str();
}

} // namespace solarium::telemetry
