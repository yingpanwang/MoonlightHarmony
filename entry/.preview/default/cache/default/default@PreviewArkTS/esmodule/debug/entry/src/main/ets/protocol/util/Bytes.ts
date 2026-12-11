import util from "@ohos:util";
/**
 * 二进制读取器：按偏移游标读取 LE/BE 编码的整数与字节序列。
 */
export class ByteReader {
    private buf: Uint8Array;
    private pos: number;
    constructor(buf: Uint8Array) {
        this.buf = buf;
        this.pos = 0;
    }
    remaining(): number {
        return this.buf.length - this.pos;
    }
    position(): number {
        return this.pos;
    }
    seek(pos: number): void {
        this.pos = pos;
    }
    readU8(): number {
        const v = this.buf[this.pos];
        this.pos += 1;
        return v;
    }
    readU16LE(): number {
        const v = this.buf[this.pos] | (this.buf[this.pos + 1] << 8);
        this.pos += 2;
        return v & 0xFFFF;
    }
    readU16BE(): number {
        const v = (this.buf[this.pos] << 8) | this.buf[this.pos + 1];
        this.pos += 2;
        return v & 0xFFFF;
    }
    readU32LE(): number {
        const lo = this.buf[this.pos] | (this.buf[this.pos + 1] << 8) | (this.buf[this.pos + 2] << 16);
        const hi = this.buf[this.pos + 3];
        this.pos += 4;
        return lo + hi * 0x1000000;
    }
    readU32BE(): number {
        const hi = this.buf[this.pos];
        const lo = (this.buf[this.pos + 1] << 16) | (this.buf[this.pos + 2] << 8) | this.buf[this.pos + 3];
        this.pos += 4;
        return hi * 0x1000000 + lo;
    }
    readI32BE(): number {
        const v = this.readU32BE();
        return v >= 0x80000000 ? v - 0x100000000 : v;
    }
    readBytes(n: number): Uint8Array {
        const out = this.buf.slice(this.pos, this.pos + n);
        this.pos += n;
        return out;
    }
    skip(n: number): void {
        this.pos += n;
    }
}
/**
 * 二进制写入器：自动扩容。
 */
export class ByteWriter {
    private buf: Uint8Array;
    private len: number;
    constructor(capacity: number) {
        this.buf = new Uint8Array(capacity > 0 ? capacity : 64);
        this.len = 0;
    }
    private ensure(extra: number): void {
        if (this.len + extra <= this.buf.length) {
            return;
        }
        let newCap = this.buf.length * 2;
        while (newCap < this.len + extra) {
            newCap *= 2;
        }
        const nb = new Uint8Array(newCap);
        nb.set(this.buf);
        this.buf = nb;
    }
    writeU8(v: number): void {
        this.ensure(1);
        this.buf[this.len] = v & 0xFF;
        this.len += 1;
    }
    writeU16LE(v: number): void {
        this.ensure(2);
        this.buf[this.len] = v & 0xFF;
        this.buf[this.len + 1] = (v >> 8) & 0xFF;
        this.len += 2;
    }
    writeU16BE(v: number): void {
        this.ensure(2);
        this.buf[this.len] = (v >> 8) & 0xFF;
        this.buf[this.len + 1] = v & 0xFF;
        this.len += 2;
    }
    writeU32LE(v: number): void {
        this.ensure(4);
        this.buf[this.len] = v & 0xFF;
        this.buf[this.len + 1] = (v >>> 8) & 0xFF;
        this.buf[this.len + 2] = (v >>> 16) & 0xFF;
        this.buf[this.len + 3] = (v >>> 24) & 0xFF;
        this.len += 4;
    }
    writeU32BE(v: number): void {
        this.ensure(4);
        this.buf[this.len] = (v >>> 24) & 0xFF;
        this.buf[this.len + 1] = (v >>> 16) & 0xFF;
        this.buf[this.len + 2] = (v >>> 8) & 0xFF;
        this.buf[this.len + 3] = v & 0xFF;
        this.len += 4;
    }
    writeBytes(b: Uint8Array): void {
        this.ensure(b.length);
        this.buf.set(b, this.len);
        this.len += b.length;
    }
    writeAscii(s: string): void {
        this.ensure(s.length);
        for (let i = 0; i < s.length; i++) {
            this.buf[this.len + i] = s.charCodeAt(i) & 0xFF;
        }
        this.len += s.length;
    }
    length(): number {
        return this.len;
    }
    toUint8Array(): Uint8Array {
        return this.buf.slice(0, this.len);
    }
}
/**
 * 编解码工具：hex / UTF-8 / Base64。
 */
export class Codec {
    private static readonly HEX_DIGITS: string = '0123456789abcdef';
    static toHex(bytes: Uint8Array): string {
        let s = '';
        for (let i = 0; i < bytes.length; i++) {
            s += Codec.HEX_DIGITS.charAt((bytes[i] >> 4) & 0xF);
            s += Codec.HEX_DIGITS.charAt(bytes[i] & 0xF);
        }
        return s;
    }
    static fromHex(hex: string): Uint8Array {
        const h = hex.replace(/\s+/g, '').toLowerCase();
        const out = new Uint8Array(Math.floor(h.length / 2));
        for (let i = 0; i < out.length; i++) {
            const v = parseInt(h.substring(i * 2, i * 2 + 2), 16);
            out[i] = Number.isNaN(v) ? 0 : v;
        }
        return out;
    }
    static utf8Encode(s: string): Uint8Array {
        const out: number[] = [];
        for (let i = 0; i < s.length; i++) {
            const c = s.charCodeAt(i);
            if (c < 0x80) {
                out.push(c);
            }
            else if (c < 0x800) {
                out.push(0xC0 | (c >> 6));
                out.push(0x80 | (c & 0x3F));
            }
            else if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) {
                const lo = s.charCodeAt(i + 1);
                if (lo >= 0xDC00 && lo <= 0xDFFF) {
                    const cp = 0x10000 + ((c - 0xD800) << 10) + (lo - 0xDC00);
                    out.push(0xF0 | (cp >> 18));
                    out.push(0x80 | ((cp >> 12) & 0x3F));
                    out.push(0x80 | ((cp >> 6) & 0x3F));
                    out.push(0x80 | (cp & 0x3F));
                    i += 1;
                }
                else {
                    out.push(0x3F);
                }
            }
            else if (c >= 0xD800 && c <= 0xDFFF) {
                out.push(0x3F);
            }
            else {
                out.push(0xE0 | (c >> 12));
                out.push(0x80 | ((c >> 6) & 0x3F));
                out.push(0x80 | (c & 0x3F));
            }
        }
        return new Uint8Array(out);
    }
    static utf8Decode(bytes: Uint8Array): string {
        let s = '';
        let i = 0;
        while (i < bytes.length) {
            const b = bytes[i];
            if (b < 0x80) {
                s += String.fromCharCode(b);
                i += 1;
            }
            else if ((b & 0xE0) === 0xC0 && i + 1 < bytes.length) {
                s += String.fromCharCode(((b & 0x1F) << 6) | (bytes[i + 1] & 0x3F));
                i += 2;
            }
            else if ((b & 0xF0) === 0xE0 && i + 2 < bytes.length) {
                s += String.fromCharCode(((b & 0x0F) << 12) | ((bytes[i + 1] & 0x3F) << 6) | (bytes[i + 2] & 0x3F));
                i += 3;
            }
            else if ((b & 0xF8) === 0xF0 && i + 3 < bytes.length) {
                const cp = ((b & 0x07) << 18) | ((bytes[i + 1] & 0x3F) << 12) | ((bytes[i + 2] & 0x3F) << 6) | (bytes[i + 3] & 0x3F);
                const v = cp - 0x10000;
                s += String.fromCharCode(0xD800 + (v >> 10), 0xDC00 + (v & 0x3FF));
                i += 4;
            }
            else {
                s += '?';
                i += 1;
            }
        }
        return s;
    }
    private static readonly B64_CHARS: string = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    static base64Encode(bytes: Uint8Array): string {
        let s = '';
        let i = 0;
        while (i + 2 < bytes.length) {
            const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
            s += Codec.B64_CHARS.charAt((n >> 18) & 0x3F);
            s += Codec.B64_CHARS.charAt((n >> 12) & 0x3F);
            s += Codec.B64_CHARS.charAt((n >> 6) & 0x3F);
            s += Codec.B64_CHARS.charAt(n & 0x3F);
            i += 3;
        }
        const rem = bytes.length - i;
        if (rem === 1) {
            const n = bytes[i] << 16;
            s += Codec.B64_CHARS.charAt((n >> 18) & 0x3F);
            s += Codec.B64_CHARS.charAt((n >> 12) & 0x3F);
            s += '==';
        }
        else if (rem === 2) {
            const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
            s += Codec.B64_CHARS.charAt((n >> 18) & 0x3F);
            s += Codec.B64_CHARS.charAt((n >> 12) & 0x3F);
            s += Codec.B64_CHARS.charAt((n >> 6) & 0x3F);
            s += '=';
        }
        return s;
    }
    static base64Decode(s: string): Uint8Array {
        const cleaned = s.replace(/[^A-Za-z0-9+/=]/g, '');
        const out: number[] = [];
        let i = 0;
        while (i + 3 < cleaned.length) {
            const c0 = Codec.b64Index(cleaned.charAt(i));
            const c1 = Codec.b64Index(cleaned.charAt(i + 1));
            const c2 = Codec.b64Index(cleaned.charAt(i + 2));
            const c3 = Codec.b64Index(cleaned.charAt(i + 3));
            const n = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
            out.push((n >> 16) & 0xFF);
            out.push((n >> 8) & 0xFF);
            out.push(n & 0xFF);
            i += 4;
        }
        if (i + 2 < cleaned.length && cleaned.charAt(i + 3) === '=') {
            const c0 = Codec.b64Index(cleaned.charAt(i));
            const c1 = Codec.b64Index(cleaned.charAt(i + 1));
            const c2 = Codec.b64Index(cleaned.charAt(i + 2));
            const n = (c0 << 18) | (c1 << 12) | (c2 << 6);
            out.push((n >> 16) & 0xFF);
            out.push((n >> 8) & 0xFF);
        }
        else if (i + 1 < cleaned.length && cleaned.charAt(i + 2) === '=') {
            const c0 = Codec.b64Index(cleaned.charAt(i));
            const c1 = Codec.b64Index(cleaned.charAt(i + 1));
            const n = (c0 << 18) | (c1 << 12);
            out.push((n >> 16) & 0xFF);
        }
        return new Uint8Array(out);
    }
    private static b64Index(c: string): number {
        if (c === '=') {
            return 0;
        }
        const idx = Codec.B64_CHARS.indexOf(c);
        return idx < 0 ? 0 : idx;
    }
}
/**
 * PEM 编解码（证书 / 私钥）。
 */
export class Pem {
    static wrap(base64Body: string, label: string): string {
        let out = `-----BEGIN ${label}-----\n`;
        let i = 0;
        while (i < base64Body.length) {
            out += `${base64Body.substring(i, i + 64)}\n`;
            i += 64;
        }
        out += `-----END ${label}-----\n`;
        return out;
    }
    static unwrap(pem: string): string {
        let body = '';
        const lines = pem.split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            if (line === '' || line.startsWith('-----')) {
                continue;
            }
            body += line;
        }
        return body;
    }
    static certPemToDer(pem: string): Uint8Array {
        return Codec.base64Decode(Pem.unwrap(pem));
    }
    static derToCertPem(der: Uint8Array): string {
        return Pem.wrap(Codec.base64Encode(der), 'CERTIFICATE');
    }
    static keyPemToDer(pem: string): Uint8Array {
        return Codec.base64Decode(Pem.unwrap(pem));
    }
    static derToKeyPem(der: Uint8Array): string {
        return Pem.wrap(Codec.base64Encode(der), 'PRIVATE KEY');
    }
}
/**
 * 随机字节源：基于系统 UUID 生成器（真随机）。
 */
export class RandomSource {
    static bytes(n: number): Uint8Array {
        let hex = '';
        while (hex.length < n * 2) {
            const uuid = util.generateRandomUUID();
            hex += uuid.replace(/-/g, '');
        }
        return Codec.fromHex(hex.substring(0, n * 2));
    }
}
