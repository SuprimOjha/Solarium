#include "solarium/physics/j2_perturbation.hpp"

#include <cassert>
#include <cmath>
#include <stdexcept>

int main() {
    using solarium::math::Vec3;
    using solarium::physics::J2Parameters;
    using solarium::physics::j2PerturbationAcceleration;

    constexpr double mu = 3.986004418e14;
    constexpr double radius = 6.3781363e6;
    constexpr double j2 = 1.08262668e-3;
    constexpr double altitudeRadius = 7.0e6;

    const J2Parameters earth{mu, radius, j2, Vec3{0.0, 0.0, 1.0}};
    const Vec3 equatorial = j2PerturbationAcceleration(
        Vec3{altitudeRadius, 0.0, 0.0}, earth
    );
    const Vec3 polar = j2PerturbationAcceleration(
        Vec3{0.0, 0.0, altitudeRadius}, earth
    );

    assert(equatorial.x < 0.0);
    assert(std::abs(equatorial.y) < 1.0e-20);
    assert(std::abs(equatorial.z) < 1.0e-20);
    assert(polar.z > 0.0);
    assert(std::abs(polar.x) < 1.0e-20);
    assert(std::abs(polar.y) < 1.0e-20);

    const Vec3 equatorialOpposite = j2PerturbationAcceleration(
        Vec3{-altitudeRadius, 0.0, 0.0}, earth
    );
    assert(std::abs(equatorial.x + equatorialOpposite.x) < 1.0e-20);

    bool rejectedOrigin = false;
    try {
        (void)j2PerturbationAcceleration(Vec3{}, earth);
    } catch (const std::invalid_argument&) {
        rejectedOrigin = true;
    }
    assert(rejectedOrigin);

    bool rejectedAxis = false;
    try {
        const J2Parameters invalid{mu, radius, j2, Vec3{0.0, 0.0, 2.0}};
        (void)j2PerturbationAcceleration(Vec3{altitudeRadius, 0.0, 0.0}, invalid);
    } catch (const std::invalid_argument&) {
        rejectedAxis = true;
    }
    assert(rejectedAxis);
    return 0;
}
