/**
 * 统计 PNG 实际像素（正确反滤波），用于 2D 板书「有内容」判定与跨树比对。
 * 用法：node stats.cjs <dir>
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

function decodePng(file) {
    const buf = fs.readFileSync(file);
    if (buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('not png');
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    const bitDepth = buf[24];
    const colorType = buf[25];
    if (bitDepth !== 8) throw new Error(`bitDepth ${bitDepth}`);
    const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 0;
    if (!bpp) throw new Error(`colorType ${colorType}`);
    let offset = 8;
    const idat = [];
    while (offset < buf.length) {
        const length = buf.readUInt32BE(offset);
        const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
        if (type === 'IDAT') idat.push(buf.subarray(offset + 8, offset + 8 + length));
        offset += 12 + length;
    }
    const raw = zlib.inflateSync(Buffer.concat(idat));
    const stride = width * bpp;
    const out = Buffer.alloc(stride * height);
    let pos = 0;
    for (let y = 0; y < height; y++) {
        const filter = raw[pos++];
        const rowStart = y * stride;
        const prevStart = (y - 1) * stride;
        for (let x = 0; x < stride; x++) {
            const rawByte = raw[pos++];
            const a = x >= bpp ? out[rowStart + x - bpp] : 0;
            const b = y > 0 ? out[prevStart + x] : 0;
            const c = x >= bpp && y > 0 ? out[prevStart + x - bpp] : 0;
            let value;
            switch (filter) {
                case 0:
                    value = rawByte;
                    break;
                case 1:
                    value = rawByte + a;
                    break;
                case 2:
                    value = rawByte + b;
                    break;
                case 3:
                    value = rawByte + ((a + b) >> 1);
                    break;
                case 4: {
                    const p = a + b - c;
                    const pa = Math.abs(p - a);
                    const pb = Math.abs(p - b);
                    const pc = Math.abs(p - c);
                    const pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
                    value = rawByte + pred;
                    break;
                }
                default:
                    throw new Error(`filter ${filter}`);
            }
            out[rowStart + x] = value & 0xff;
        }
    }
    return { width, height, bpp, data: out };
}

function stats(file) {
    const { width, height, bpp, data } = decodePng(file);
    const counts = new Map();
    const stride = width * bpp;
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const p = y * stride + x * bpp;
            const key = `${data[p]},${data[p + 1]},${data[p + 2]}`;
            counts.set(key, (counts.get(key) ?? 0) + 1);
        }
    }
    let bgKey = '';
    let bgCount = 0;
    for (const [key, count] of counts) {
        if (count > bgCount) {
            bgCount = count;
            bgKey = key;
        }
    }
    const total = width * height;
    return {
        width,
        height,
        distinct: counts.size,
        bg: bgKey,
        bgRatio: Number((bgCount / total).toFixed(4)),
        inkRatio: Number((1 - bgCount / total).toFixed(4)),
        sha256: crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
    };
}

const dir = process.argv[2];
const files = fs.readdirSync(dir).filter(f => f.endsWith('.png') && !f.startsWith('_'));
const rows = files.map(f => ({ file: f, ...stats(path.join(dir, f)) }));
fs.writeFileSync(path.join(dir, 'png-stats.json'), JSON.stringify(rows, null, 2));
const lowInk = rows.filter(r => r.inkRatio < 0.05 || r.distinct < 20);
console.log(`[${path.basename(dir)}] ${rows.length} 张 · 低信息量 ${lowInk.length}`);
for (const r of lowInk.slice(0, 12)) console.log(`  低: ${r.file} ink=${r.inkRatio} distinct=${r.distinct} ${r.width}×${r.height}`);
const summary = {
    count: rows.length,
    minInk: Math.min(...rows.map(r => r.inkRatio)),
    maxInk: Math.max(...rows.map(r => r.inkRatio)),
    minDistinct: Math.min(...rows.map(r => r.distinct)),
    dims: [...new Set(rows.map(r => `${r.width}x${r.height}`))].length
};
console.log(JSON.stringify(summary));
