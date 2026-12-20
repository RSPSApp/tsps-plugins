import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zones from '../../server/plugins/world/mounts/Zones.Mounts.js';
export const { validate, EMPTY, MAX_BYTES } = zones;
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
export function readZones(file, validator=validate, fallback=EMPTY) {
    const bytes = fs.existsSync(file) ? fs.readFileSync(file) : Buffer.from(JSON.stringify(fallback));
    if (bytes.length > MAX_BYTES) throw new Error('The zone file exceeds 1 MiB.');
    return { document: validator(JSON.parse(bytes.toString('utf8'))), revision: hash(bytes) };
}
export function saveZones(file, document, revision, validator=validate, fallback=EMPTY) {
    document=validator(document);
    let bytes=`${JSON.stringify(document, null, 2)}\n`;
    if(Buffer.byteLength(bytes)>MAX_BYTES)bytes=`${JSON.stringify(document)}\n`;
    if(Buffer.byteLength(bytes)>MAX_BYTES)throw new Error('The zone file exceeds 1 MiB.');
    if (readZones(file,validator,fallback).revision !== revision) throw Object.assign(new Error('The file changed since you opened it. Reload before saving.'), { status: 409 });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temporary = `${file}.${crypto.randomUUID()}.tmp`;
    try {
        fs.writeFileSync(temporary, bytes, { flag: 'wx' });
        fs.renameSync(temporary, file);
    } finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
    return readZones(file,validator,fallback);
}
