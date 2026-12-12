export const FLIGHT_TAKEOFF_DELAY = 600;
export const FLIGHT_TAKEOFF_RISE_SPEED = .8 / 1.5;
export const FLIGHT_LANDING_MIN_DURATION = 300;
export const FLIGHT_LANDING_VERTICAL_SPEED = .8;
export const FLIGHT_LANDING_TURN_DURATION = 300;
export const CINEMATIC_TAKEOFF_TIME = 2000;
export const CINEMATIC_APPROACH_TIME = 1700;
export const CINEMATIC_DESCENT_TIME = 2700;

function unit(value) {
    return Math.max(0, Math.min(1, value));
}

function smooth(value) {
    const t = unit(value);
    return t * t * (3 - 2 * t);
}

export function flightLandingDuration(elevation) {
    return Math.max(FLIGHT_LANDING_MIN_DURATION, elevation / FLIGHT_LANDING_VERTICAL_SPEED);
}

export function flightLandingProgress(elapsed, duration) {
    return unit(elapsed / duration);
}

export function cinematicDeparturePosition(start, end, corridor, elapsed, duration, origin = start) {
    const minimum = Math.max(corridor.height, Math.min(250, corridor.high), start.elevation);
    const lead = smooth((elapsed / duration - .10) / .21);
    const advance = smooth((elapsed / duration - .31) / .69);
    return {
        elevation: start.elevation + (minimum - start.elevation) * lead + (corridor.high - minimum) * advance,
        x: start.x + (origin.x - start.x) * lead + (end.x - origin.x) * advance,
        y: start.y + (origin.y - start.y) * lead + (end.y - origin.y) * advance,
    };
}

export function cinematicArrivalPosition(from, end, corridor, elapsed, approachTime, duration) {
    const advance = smooth(elapsed / approachTime);
    const approachHeight = Math.max(corridor.height, Math.min(320, corridor.high));
    return {
        x: from.x + (end.x - from.x) * advance,
        y: from.y + (end.y - from.y) * advance,
        elevation: corridor.path.length
            ? corridor.high - (corridor.high - approachHeight) * advance
                - approachHeight * smooth((elapsed - approachTime) / (duration - approachTime))
            : corridor.high * (1 - smooth(elapsed / duration)),
        progress: smooth(elapsed / duration),
    };
}
