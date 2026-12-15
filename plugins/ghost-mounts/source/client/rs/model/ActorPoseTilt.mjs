/** Rotate model coordinates about the rider's hips. Positive pitch tips the rider back. */
export function actorPoseTilt({ pitch, roll, pivotY, pivotZ }) {
    const radians = Math.PI / 180;
    const sp = Math.sin(pitch * radians), cp = Math.cos(pitch * radians);
    const sr = Math.sin(roll * radians), cr = Math.cos(roll * radians);
    return (x, y, z) => {
        const up = -y - pivotY, rear = z - pivotZ;
        const rotatedUp = up * cp - rear * sp;
        return [
            x * cr + rotatedUp * sr,
            -(rotatedUp * cr - x * sr + pivotY),
            up * sp + rear * cp + pivotZ,
        ];
    };
}
