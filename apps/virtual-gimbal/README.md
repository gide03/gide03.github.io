# Virtual Gimbal

A two-axis camera gimbal in the browser, with your phone as its handle.
Tilt and shake the phone: the handle on the screen follows, and a control loop drives two motors so that the camera stays level.
The sensors and the control code are real. The motors and the camera are simulated.
The control code is C, compiled to WebAssembly, and runs 1000 steps per second.

| File | Purpose |
|---|---|
| `firmware/fusion.c` | Roll and pitch of the handle from accelerometer and gyroscope: complementary filter or a Kalman filter per axis |
| `firmware/pid.c` | PID with output limit and anti-windup |
| `firmware/gimbal.c` | The controller: per axis an angle loop outside and a rate loop inside, torque limit. The interface is in `gimbal.h` |
| `sim/plant.c` | One axis of the mechanics: motor with delay and limit, camera inertia, friction, cable, end stops, the pull of the moving handle |
| `sim/imu.c` | Sensor model for motion without a phone: gravity, acceleration of the hand, noise, gyro bias |
| `sim/sim.c` | The fixed time step, the step response measurement and what the page reads |
| `engine.js` | Built from `firmware/` and `sim/` with `build.sh`. Kept in the repository, so a site build needs only Node |
| `src/sensors.ts` | Phone motion sensors: permission, axis signs, screen rotation, timing |
| `src/rig.ts` | The one frame loop: samples into the engine, then the 3D view and the plots |
| `src/scene.ts`, `src/plots.ts` | The 3D view (three.js) and the plots (Canvas 2D) |
| `src/synth.ts` | Motion without a phone: drag and a recorded hand |
| `src/App.tsx`, `src/i18n.ts`, `src/style.css` | The page, in English and Indonesian |
| `test/gimbal.mjs` | Tests without a page |

`firmware/` has no operating system, heap or hardware calls. A board calls `gimbal_imu` for every sensor sample and
`gimbal_tick` from a 1 kHz timer with the two encoder angles, and sends the two returned torques to its motor drivers.
The code has not run on a real board yet.

## Run, build, test

From the repository root:

```
npm run dev -w virtual-gimbal        # http://localhost:5175
npm run build -w virtual-gimbal      # writes dist/virtual-gimbal/
npm test -w virtual-gimbal           # runs the engine in Node
npm run typecheck -w virtual-gimbal
```

The tests check, for the default gains: the step response (overshoot, settling time, steady error), stability at rest,
rejection of a moving hand, the torque limit, anti-windup, both filters against a known motion with noise and gyro bias,
and that the result does not depend on the sample rate or on how the page groups the samples.

## Build the engine

Only needed after a change in `firmware/` or `sim/`. Install Emscripten once (the folder is git-ignored):

```
git clone https://github.com/emscripten-core/emsdk .tools/emsdk
cd .tools/emsdk && ./emsdk install latest && ./emsdk activate latest
```

Then, in `apps/virtual-gimbal`, with `emcc` on the PATH or in `EMCC`:

```
./build.sh
```

On Windows with Git Bash, where `python` is not on the PATH, run `emsdk.py` with any Python for the two emsdk commands, and then:

```
EMSDK_PYTHON="$PWD/../../.tools/emsdk/python/3.13.3_64bit/python.exe" EMCC=../../.tools/emsdk/upstream/emscripten/emcc.exe ./build.sh
```

## Try it on a phone during development

Browsers give motion data only to pages served over HTTPS. This starts the dev server with a self-signed certificate on the local network:

```
npm run dev:phone -w virtual-gimbal
```

Open the `Network` address it prints (`https://192.168.x.x:5175/`) on a phone in the same Wi-Fi and accept the certificate warning once.
On an iPhone, tap "Start with motion sensors" and allow motion access.
"About" in the page shows what the page found: sample rate, accelerometer sign, gyro axis order and screen angle.

## How it works

- **Filter.** The accelerometer shows gravity, so it knows the tilt, but it is noisy and wrong while the hand accelerates.
  The gyroscope is smooth, but its error adds up. The complementary filter follows the gyro and pulls slowly towards the accelerometer.
  The Kalman filter does the same and also estimates the gyro bias, so a constant bias causes no constant error.
  Both trust the accelerometer less when its length is not 1 g.
- **Controller.** The camera angle is the handle angle plus the encoder angle. The angle loop (PID) turns the angle error into a wanted rate;
  the rate loop turns the rate error into torque. The page changes Kp, Ki and Kd of the angle loop.
- **Time.** The control loop and the plant run in fixed 1 ms steps. Sensor samples come at about 60 per second with jitter.
  Each sample brings its time, and the engine runs exactly the steps that fit. Between samples the firmware carries the gyro rate on along a line.
  A slow phone draws fewer frames but computes the same result.
- **Step.** The Step button moves the roll target by 10 degrees and records the true camera angle for 2 seconds.
  Overshoot and settling time (inside 5 % of the step) are measured from that record.

## What is simulated

- The motors, the camera and the joints. The model has inertia, viscous and dry friction, a stiff cable, a small imbalance, a torque limit,
  a delay between command and torque, and end stops at 60 degrees. Roll and pitch are treated as two separate axes; for large angles on both that is an approximation.
- With "Drag" and "Recorded", the sensor as well: the page knows the handle angle and the model adds noise, a gyro bias of up to 0.7 degrees per second
  and the acceleration of a sensor that sits 6 cm above the wrist. With a real phone the samples go to the firmware as they are.
- With a real phone the true handle angle is unknown. The simulator keeps its own simple estimate to draw the handle and to move the plant,
  so the error shown is the control error plus the difference between the two estimates.
- "Stabilise off" means motors off and the travel lock engaged: the camera is held in line with the handle.
- There is no yaw axis. Gravity says nothing about the heading, so gyro drift about the vertical cannot be corrected with an accelerometer. A real gimbal uses a compass or the motor encoders for that.
- A real gimbal has its inertial sensor on the camera and reads it 1000 times per second or more. Here it sits on the handle, because the phone is the handle,
  and it gives about 60 samples per second. Fast shakes are removed less well than on real hardware.
- The motor is a torque source with a limit and a delay. There is no winding model, no cogging and no field-oriented control.
