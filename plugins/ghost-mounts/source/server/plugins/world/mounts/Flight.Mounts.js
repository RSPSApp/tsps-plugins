"use strict";

const ACCELERATION_TIME = 450;
const BRAKING_TIME = 550;
const TURN_RATE = 3.6; // Angle units per millisecond. A full turn is 2048.
const EPSILON = 1e-7;

const centre = tile => tile * 128 + 64;
const length = (x, y) => Math.max(Math.abs(x), Math.abs(y));
const heading = (x, y) => Math.round(Math.atan2(-x, -y) * 1024 / Math.PI) & 2047;
const angleDelta = (from, to) => ((to - from + 3072) & 2047) - 1024;
const cruiseSpeed = mount => mount.speed * 128 / 600;

function brakingDistance(mount, speed) {
  return speed ** 2 / (2 * cruiseSpeed(mount) / BRAKING_TIME);
}

function endpointSpeeds(mount, from, path) {
  const cruise = cruiseSpeed(mount), braking = cruise / BRAKING_TIME;
  const speeds = new Array(path.length);
  let speed = 0;
  for (let i = path.length - 1; i >= 0; i--) {
    const start = path[i - 1] ?? from, end = path[i], next = path[i + 1];
    if (next) {
      const entry = heading(end.x - start.x, end.y - start.y);
      const exit = heading(next.x - end.x, next.y - end.y);
      const turn = Math.abs(angleDelta(entry, exit));
      const cornerSpeed = cruise * (1 - turn / 1024) ** 2;
      // A tight corner can also limit the speed at an earlier waypoint.
      speed = Math.min(cornerSpeed, Math.sqrt(speed ** 2 + 2 * braking * 128));
    }
    speeds[i] = speed;
  }
  return speeds;
}

function step(mount, initial, goal, remaining, elapsed) {
  if (remaining <= EPSILON) return { distance: remaining, speed: initial, time: 0 };
  const cruise = cruiseSpeed(mount), acceleration = cruise / ACCELERATION_TIME, braking = cruise / BRAKING_TIME;
  goal = Math.min(goal, Math.sqrt(initial ** 2 + 2 * acceleration * remaining));
  // The change of speed at the next waypoint sets the peak for this edge.
  const peak = Math.min(cruise, Math.sqrt((2 * remaining + initial ** 2 / acceleration + goal ** 2 / braking) /
    (1 / acceleration + 1 / braking)));
  const accelerationTime = Math.min(elapsed, Math.max(0, (peak - initial) / acceleration));
  let speed = initial + acceleration * accelerationTime;
  let distance = accelerationTime * (initial + speed) / 2;
  let time = accelerationTime;
  if (time < elapsed && speed > 0) {
    const brakingDistance = Math.max(0, (speed ** 2 - goal ** 2) / (2 * braking));
    const cruiseTime = Math.min(elapsed - time, Math.max(0, (remaining - distance - brakingDistance) / speed));
    distance += cruiseTime * speed;
    time += cruiseTime;
    if (time < elapsed && remaining - distance > EPSILON) {
      // A late redirect can put the next corner inside our usual braking distance.
      const deceleration = Math.max(braking, (speed ** 2 - goal ** 2) / (2 * (remaining - distance)));
      const brakeTime = Math.min(elapsed - time, Math.max(0, (speed - goal) / deceleration));
      const slowed = speed - deceleration * brakeTime;
      distance += brakeTime * (speed + slowed) / 2;
      time += brakeTime;
      speed = slowed;
    }
  }
  return { distance: remaining - distance <= EPSILON ? remaining : distance, speed, time };
}

function turn(state, target, elapsed) {
  const delta = angleDelta(state.rotation, target);
  const amount = Math.min(Math.abs(delta), Math.round(elapsed * TURN_RATE));
  state.rotation = (state.rotation + Math.sign(delta) * amount + 2048) & 2047;
}

function reversalTime(state, target, elapsed) {
  const difference = Math.abs(angleDelta(state.rotation, target));
  if ((state.flightSpeed ?? 0) > EPSILON || difference <= 512) return 0;
  const delay = Math.min(elapsed, (difference - 512) / TURN_RATE);
  turn(state, target, delay);
  return delay;
}

module.exports = { centre, length, heading, angleDelta, brakingDistance, endpointSpeeds, step, turn, reversalTime };
