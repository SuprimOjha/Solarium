#include "solarium/physics/n_body_solver.hpp"

#include <cassert>
#include <cmath>
#include <vector>

int main() {
    using solarium::celestial::CelestialBody;
    using solarium::math::Vec3;
    using solarium::physics::BodyJ2Model;
    using solarium::physics::J2Parameters;
    using solarium::physics::NBodySolver;

    const J2Parameters earthJ2{
        3.986004418e14, 6.3781363e6, 1.08262668e-3, Vec3{0.0, 0.0, 1.0}
    };

    std::vector<CelestialBody> pointMassBodies;
    pointMassBodies.emplace_back("Earth", 5.9722e24, 6.371e6, Vec3{}, Vec3{});
    pointMassBodies.emplace_back("Probe", 1.0, 1.0, Vec3{7.0e6, 0.0, 0.0}, Vec3{});
    NBodySolver{}.computeAccelerations(pointMassBodies);
    const Vec3 pointMassAcceleration = pointMassBodies[1].acceleration();

    std::vector<CelestialBody> perturbedBodies;
    perturbedBodies.emplace_back("Earth", 5.9722e24, 6.371e6, Vec3{}, Vec3{});
    perturbedBodies.emplace_back("Probe", 1.0, 1.0, Vec3{7.0e6, 0.0, 0.0}, Vec3{});
    NBodySolver{{BodyJ2Model{"Earth", earthJ2}}}.computeAccelerations(perturbedBodies);
    const Vec3 perturbedAcceleration = perturbedBodies[1].acceleration();

    assert(perturbedAcceleration.x < pointMassAcceleration.x);
    assert(std::abs(perturbedAcceleration.y) < 1.0e-18);
    assert(std::abs(perturbedAcceleration.z) < 1.0e-18);

    const Vec3 totalMomentumRate =
        perturbedBodies[0].acceleration() * perturbedBodies[0].mass() +
        perturbedBodies[1].acceleration() * perturbedBodies[1].mass();
    assert(totalMomentumRate.magnitude() < 1.0e-8);
    return 0;
}
