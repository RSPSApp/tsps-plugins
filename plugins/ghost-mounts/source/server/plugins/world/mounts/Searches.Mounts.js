"use strict";

const HALF_LIFE = 5000; // Milliseconds after which search time counts half.

/**
 * One queue for every rider's path searches. Each call of `refill` gives all of them together `allowance` more
 * milliseconds, of which up to `reserve` are kept while nobody searches. A search that needs more goes on after the
 * next call, and time used beyond that comes off the next allowance.
 * Each turn lasts at most `slice` and goes to the rider who has used the least search time lately, so long searches do
 * not keep ordinary clicks waiting.
 * A job has its `rider`, and waits until `readyAt`. `usable()` tells whether it is still wanted. `advance(now, until)`
 * works until the given time and returns true once the job is done.
 */
function createSearches({ allowance, reserve, slice }) {
  const jobs = new Set(), usage = new WeakMap();
  let left = reserve, running = false;
  function used(rider, now) {
    const past = usage.get(rider);
    return past ? past.time * .5 ** (Math.max(0, now - past.at) / HALF_LIFE) : 0;
  }
  function next(now) {
    let best, least = Infinity;
    for (const job of jobs) {
      if (!job.usable()) { jobs.delete(job); continue; }
      const time = used(job.rider, now);
      if (job.readyAt <= now && time < least) { best = job; least = time; }
    }
    return best;
  }
  function run(now) {
    if (running) return; // A job that adds another one. The loop below gets to it.
    running = true;
    try { work(now); } finally { running = false; }
  }
  function work(now) {
    while (left > 0) {
      const job = next(now);
      if (!job) return;
      const started = performance.now();
      let done = true;
      try {
        done = job.advance(now, started + Math.min(slice, left));
      } finally {
        if (done) jobs.delete(job);
        const time = performance.now() - started;
        usage.set(job.rider, { time: used(job.rider, now) + time, at: now });
        left -= time;
      }
    }
  }
  return {
    add(job, now) { jobs.add(job); run(now); },
    refill(now) { left = Math.min(reserve, left + allowance); run(now); },
    clear() { jobs.clear(); left = reserve; },
  };
}

/**
 * A job's `advance` for `steps`, a generator that yields each path search it needs and goes on once that is done, or
 * yields nothing where others may have a turn. `done` gets what it returns.
 */
function inTurns(steps, done) {
  let search;
  return (now, until) => {
    for (;;) {
      if (search && !search.run(until)) return false;
      const step = steps.next(search);
      if (step.done) { done(step.value, now); return true; }
      search = step.value;
      if (!search && performance.now() >= until) return false;
    }
  };
}

module.exports = { createSearches, inTurns };
