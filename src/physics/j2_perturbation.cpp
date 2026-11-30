#include "solarium/physics/j2_perturbation.hpp"

#include <cmath>
#include <stdexcept>

namespace solarium::physics {

math::Vec3 j2PerturbationAcceleration(
    const math::Vec3& positionFromBodyM,
    const J2Parameters& parameters
) {
    const double mu = parameters.gravitationalParameterM3PerS2;
    const double radius = parameters.equatorialRadiusM;
    const double j2 = parameters.zonalHarmonicJ2;
    const double spinAxisMagnitude = parameters.spinAxisUnit.magnitude();

    if (!std::isfinite(mu) || mu <= 0.0 ||
        !std::isfinite(radius) || radius <= 0.0 ||
        !std::isfinite(j2) ||
        !std::isfinite(spinAxisMagnitude) ||
        std::abs(spinAxisMagnitude - 1.0) > 1.0e-10 ||
        !std::isfinite(positionFromBodyM.x) ||
        !std::isfinite(positionFromBodyM.y) ||
        !std::isfinite(positionFromBodyM.z)) {
        throw std::invalid_argument("Invalid J2 perturbation parameters or state");
    }

    const double distanceSquared = positionFromBodyM.magnitudeSquared();
    if (!std::isfinite(distanceSquared) || distanceSquared <= 0.0) {
        throw std::invalid_argument("J2 perturbation is undefined at the central body's origin");
    }

    const double distance = std::sqrt(distanceSquared);
    const double projection = positionFromBodyM.dot(parameters.spinAxisUnit);
    const double distanceToFifth = distanceSquared * distanceSquared * distance;
    if (!std::isfinite(distanceToFifth) || distanceToFifth <= 0.0) {
        throw std::invalid_argument("J2 perturbation distance is outside the supported numeric range");
    }

    const double scale = 1.5 * j2 * mu * radius * radius / distanceToFifth;
    const double shape = 5.0 * projection * projection / distanceSquared - 1.0;
    const math::Vec3 acceleration = scale * (
        positionFromBodyM * shape -
        parameters.spinAxisUnit * (2.0 * projection)
    );

    if (!std::isfinite(acceleration.x) ||
        !std::isfinite(acceleration.y) ||
        !std::isfinite(acceleration.z)) {
        throw std::invalid_argument("J2 perturbation produced a non-finite acceleration");
    }
    return acceleration;
}

} // namespace solarium::physics
