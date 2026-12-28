# Native build of the module's core, for tests only (the WASM build is build-wasm.sh: it needs the
# MSFS SDK). Runs anywhere with a C++17 compiler:
#
#   cmake -S wasm -B wasm/build/native && cmake --build wasm/build/native && ctest --test-dir wasm/build/native --output-on-failure
cmake_minimum_required(VERSION 3.16)
project(shot_director_core LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

option(SD_SANITIZE "Build with address and undefined-behaviour sanitizers" OFF)

add_library(sd_core STATIC
  src/core/json.cpp
  src/core/take.cpp
  src/core/evaluator.cpp
  src/core/director.cpp
  src/core/controller.cpp
  src/core/aircraft.cpp
  src/core/airport.cpp
  src/core/files.cpp
  src/core/motion.cpp
  src/core/fit_profiles.cpp
  src/core/triggers.cpp
)
target_include_directories(sd_core PUBLIC src/core)

# Same constraints as the WASM build: no exceptions, no RTTI needed.
if(MSVC)
  target_compile_options(sd_core PUBLIC /W4 /WX)
else()
  target_compile_options(sd_core PUBLIC -Wall -Wextra -Wpedantic -Wshadow -Werror -fno-exceptions)
  if(SD_SANITIZE)
    target_compile_options(sd_core PUBLIC -fsanitize=address,undefined -fno-omit-frame-pointer)
    target_link_options(sd_core PUBLIC -fsanitize=address,undefined)
  endif()
endif()

add_executable(sd_tests tests/tests.cpp)
target_link_libraries(sd_tests PRIVATE sd_core)
target_compile_definitions(sd_tests PRIVATE
  SD_GOLDEN_PATH="${CMAKE_CURRENT_SOURCE_DIR}/tests/golden/vectors.json")

enable_testing()
add_test(NAME core COMMAND sd_tests)
