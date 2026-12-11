import { ByteWriter, Codec } from "@normalized:N&&&entry/src/main/ets/protocol/util/Bytes&";
/**
 * DER 编码器：用于构建自签名 X.509 客户端证书（TBSCertificate 组装）。
 * 参见协议文档 §3.7 / §3.8。
 */
export class DerWriter {
    private static encodeLength(len: number): Uint8Array {
        if (len < 0x80) {
            return new Uint8Array([len]);
        }
        if (len < 0x100) {
            return new Uint8Array([0x81, len]);
        }
        if (len < 0x10000) {
            return new Uint8Array([0x82, (len >> 8) & 0xFF, len & 0xFF]);
        }
        return new Uint8Array([0x83, (len >> 16) & 0xFF, (len >> 8) & 0xFF, len & 0xFF]);
    }
    private static tlv(tag: number, content: Uint8Array): Uint8Array {
        const len = DerWriter.encodeLength(content.length);
        const out = new Uint8Array(1 + len.length + content.length);
        out[0] = tag;
        out.set(len, 1);
        out.set(content, 1 + len.length);
        return out;
    }
    static sequence(parts: Uint8Array[]): Uint8Array {
        const w = new ByteWriter(256);
        for (let i = 0; i < parts.length; i++) {
            w.writeBytes(parts[i]);
        }
        return DerWriter.tlv(0x30, w.toUint8Array());
    }
    static set(parts: Uint8Array[]): Uint8Array {
        const w = new ByteWriter(64);
        for (let i = 0; i < parts.length; i++) {
            w.writeBytes(parts[i]);
        }
        return DerWriter.tlv(0x31, w.toUint8Array());
    }
    static integer(valueBytes: Uint8Array): Uint8Array {
        let b = valueBytes;
        if (b.length === 0) {
            b = new Uint8Array([0]);
        }
        if (b[0] > 0x7F) {
            const nb = new Uint8Array(b.length + 1);
            nb.set(b, 1);
            b = nb;
        }
        return DerWriter.tlv(0x02, b);
    }
    static nullValue(): Uint8Array {
        return new Uint8Array([0x05, 0x00]);
    }
    static bitString(data: Uint8Array): Uint8Array {
        const content = new Uint8Array(data.length + 1);
        content[0] = 0;
        content.set(data, 1);
        return DerWriter.tlv(0x03, content);
    }
    static octetString(data: Uint8Array): Uint8Array {
        return DerWriter.tlv(0x04, data);
    }
    static oid(dotted: string): Uint8Array {
        const parts = dotted.split('.');
        const body: number[] = [];
        const first = parseInt(parts[0], 10) * 40 + parseInt(parts[1], 10);
        body.push(first);
        for (let i = 2; i < parts.length; i++) {
            let v = parseInt(parts[i], 10);
            if (Number.isNaN(v)) {
                v = 0;
            }
            const tmp: number[] = [];
            tmp.push(v & 0x7F);
            v = Math.floor(v / 128);
            while (v > 0) {
                tmp.push(0x80 | (v & 0x7F));
                v = Math.floor(v / 128);
            }
            for (let k = tmp.length - 1; k >= 0; k--) {
                body.push(tmp[k]);
            }
        }
        return DerWriter.tlv(0x06, new Uint8Array(body));
    }
    static utf8String(s: string): Uint8Array {
        return DerWriter.tlv(0x0C, Codec.utf8Encode(s));
    }
    static utcTime(s: string): Uint8Array {
        return DerWriter.tlv(0x17, Codec.utf8Encode(s));
    }
    static contextExplicit(tag: number, content: Uint8Array): Uint8Array {
        return DerWriter.tlv(0xA0 + tag, content);
    }
}
/**
 * DER TLV 解析结果。
 */
export class TlvInfo {
    tag: number = 0;
    start: number = 0;
    totalLength: number = 0;
    contentOffset: number = 0;
    contentLength: number = 0;
}
/**
 * DER 读取器：解析 X.509 证书，提取 tbsCertificate 原始字节与证书自身签名字节。
 * 协议文档 §3.7 crypto::signature —— 即 Certificate.signatureValue BIT STRING 内容。
 */
export class DerReader {
    static readTlv(buf: Uint8Array, start: number): TlvInfo {
        const info = new TlvInfo();
        info.start = start;
        info.tag = buf[start];
        const lenByte = buf[start + 1];
        let headerLen = 2;
        let len = 0;
        if (lenByte < 0x80) {
            len = lenByte;
        }
        else if (lenByte === 0x81) {
            len = buf[start + 2];
            headerLen = 3;
        }
        else if (lenByte === 0x82) {
            len = (buf[start + 2] << 8) | buf[start + 3];
            headerLen = 4;
        }
        else if (lenByte === 0x83) {
            len = (buf[start + 2] << 16) | (buf[start + 3] << 8) | buf[start + 4];
            headerLen = 5;
        }
        else {
            throw new Error('DER 解析失败：不支持的长度编码');
        }
        info.contentOffset = start + headerLen;
        info.contentLength = len;
        info.totalLength = headerLen + len;
        return info;
    }
}
/**
 * 证书解析产物。
 */
export class CertificateParts {
    tbsRaw: Uint8Array = new Uint8Array(0);
    signature: Uint8Array = new Uint8Array(0);
}
export class X509Der {
    /**
     * Certificate ::= SEQUENCE { tbsCertificate SEQUENCE, signatureAlgorithm SEQUENCE, signatureValue BIT STRING }
     */
    static extractCertificateParts(certDer: Uint8Array): CertificateParts {
        const outer = DerReader.readTlv(certDer, 0);
        if (outer.tag !== 0x30) {
            throw new Error('证书 DER 无效：顶层不是 SEQUENCE');
        }
        const tbs = DerReader.readTlv(certDer, outer.contentOffset);
        if (tbs.tag !== 0x30) {
            throw new Error('证书 DER 无效：tbsCertificate 不是 SEQUENCE');
        }
        const parts = new CertificateParts();
        parts.tbsRaw = certDer.slice(tbs.start, tbs.start + tbs.totalLength);
        let off = tbs.start + tbs.totalLength;
        const sigAlg = DerReader.readTlv(certDer, off);
        if (sigAlg.tag !== 0x30) {
            throw new Error('证书 DER 无效：signatureAlgorithm 不是 SEQUENCE');
        }
        off = sigAlg.start + sigAlg.totalLength;
        const sigVal = DerReader.readTlv(certDer, off);
        if (sigVal.tag !== 0x03) {
            throw new Error('证书 DER 无效：signatureValue 不是 BIT STRING');
        }
        parts.signature = certDer.slice(sigVal.contentOffset + 1, sigVal.contentOffset + sigVal.contentLength);
        return parts;
    }
}
