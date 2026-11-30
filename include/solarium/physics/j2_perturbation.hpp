#pragma once

#include "solarium/math/vec3.hpp"

namespace solarium::physics {

struct J2Parameters {
    double gravitationalParameterM3PerS2;
    double equatorialRadiusM;
    double zonalHarmonicJ2;
    math::Vec3 spinAxisUnit;
};

// Returns the first-order J2 acceleration perturbation relative to a central
// point-mass field. Position and all parameters use SI units. The spin axis
// must be a unit vector expressed in the same inertial frame as position.
[[nodiscard]] math::Vec3 j2PerturbationAcceleration(
    const math::Vec3& positionFromBodyM,
    const J2Parameters& parameters
);

} // namespace solarium::physics
