#pragma once

#include "solarium/celestial/celestial_body.hpp"
#include "solarium/physics/j2_perturbation.hpp"

#include <string>
#include <vector>

namespace solarium::physics {

struct BodyJ2Model {
    std::string bodyName;
    J2Parameters parameters;
};

class NBodySolver {
public:
    explicit NBodySolver(std::vector<BodyJ2Model> j2Models = {});

    void computeAccelerations(std::vector<celestial::CelestialBody>& bodies) const;

private:
    [[nodiscard]] static math::Vec3 accelerationFromBody(
        const celestial::CelestialBody& source,
        const celestial::CelestialBody& target
    );

    [[nodiscard]] const J2Parameters* j2ParametersFor(
        const celestial::CelestialBody& source
    ) const noexcept;

    std::vector<BodyJ2Model> j2Models_;
};

} // namespace solarium::physics
