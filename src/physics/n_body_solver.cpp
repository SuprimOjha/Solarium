#include "solarium/physics/n_body_solver.hpp"

#include "solarium/math/constants.hpp"

#include <cmath>
#include <cstddef>
#include <utility>

namespace solarium::physics {

NBodySolver::NBodySolver(std::vector<BodyJ2Model> j2Models)
    : j2Models_(std::move(j2Models)) {}

math::Vec3 NBodySolver::accelerationFromBody(
    const celestial::CelestialBody& source,
    const celestial::CelestialBody& target
) {
    const math::Vec3 direction = source.position() - target.position();
    const double distanceSquared = direction.magnitudeSquared();

    constexpr double MinimumDistance = 1.0e6;
    constexpr double MinimumDistanceSquared = MinimumDistance * MinimumDistance;
    if (distanceSquared < MinimumDistanceSquared) {
        return {};
    }

    const double distance = std::sqrt(distanceSquared);
    const double inverseCube = 1.0 / (distanceSquared * distance);
    const double magnitude =
        math::GravitationalConstant * source.mass() * inverseCube;

    return direction * magnitude;
}

const J2Parameters* NBodySolver::j2ParametersFor(
    const celestial::CelestialBody& source
) const noexcept {
    for (const BodyJ2Model& model : j2Models_) {
        if (model.bodyName == source.name()) {
            return &model.parameters;
        }
    }
    return nullptr;
}

void NBodySolver::computeAccelerations(
    std::vector<celestial::CelestialBody>& bodies
) const {
    const std::size_t count = bodies.size();
    std::vector<math::Vec3> accelerations(count);

    for (std::size_t targetIndex = 0; targetIndex < count; ++targetIndex) {
        for (std::size_t sourceIndex = 0; sourceIndex < count; ++sourceIndex) {
            if (targetIndex == sourceIndex) {
                continue;
            }

            const celestial::CelestialBody& source = bodies[sourceIndex];
            const celestial::CelestialBody& target = bodies[targetIndex];
            accelerations[targetIndex] += accelerationFromBody(source, target);

            if (const J2Parameters* parameters = j2ParametersFor(source)) {
                const math::Vec3 relativePosition =
                    target.position() - source.position();
                const double distanceSquared = relativePosition.magnitudeSquared();
                if (distanceSquared >= 1.0e12 && source.mass() > 0.0) {
                    const math::Vec3 perturbation =
                        j2PerturbationAcceleration(relativePosition, *parameters);
                    accelerations[targetIndex] += perturbation;
                    accelerations[sourceIndex] -=
                        perturbation * (target.mass() / source.mass());
                }
            }
        }
    }

    for (std::size_t index = 0; index < count; ++index) {
        bodies[index].setAcceleration(accelerations[index]);
    }
}

} // namespace solarium::physics
