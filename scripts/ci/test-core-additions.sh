#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
build_dir="${TMPDIR:-/tmp}/solarium-core-check"
mkdir -p "$build_dir"
cd "$root"

common_flags=(-std=c++20 -Wall -Wextra -Wpedantic -Wconversion -Wshadow -Iinclude)
cxx="${CXX:-g++}"

"$cxx" "${common_flags[@]}" \
  src/math/vec3.cpp \
  src/physics/j2_perturbation.cpp \
  tests/physics/j2_perturbation_tests.cpp \
  -o "$build_dir/j2_perturbation_tests"
"$build_dir/j2_perturbation_tests"

"$cxx" "${common_flags[@]}" \
  src/math/vec3.cpp \
  src/celestial/celestial_body.cpp \
  src/physics/j2_perturbation.cpp \
  src/physics/n_body_solver.cpp \
  tests/physics/n_body_j2_tests.cpp \
  -o "$build_dir/n_body_j2_tests"
"$build_dir/n_body_j2_tests"

"$cxx" "${common_flags[@]}" \
  src/telemetry/telemetry_json_writer.cpp \
  tests/telemetry/telemetry_writer_tests.cpp \
  -o "$build_dir/telemetry_writer_tests"
"$build_dir/telemetry_writer_tests"

"$cxx" "${common_flags[@]}" -c src/simulation/simulation.cpp -o "$build_dir/simulation.o"

printf '%s\n' "Focused C++ telemetry and J2 tests passed."
