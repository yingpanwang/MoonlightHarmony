import socket from "@ohos:net.socket";
import type { BusinessError } from "@ohos:base";
import { Codec } from "@normalized:N&&&entry/src/main/ets/protocol/util/Bytes&";
import { HttpResult } from "@normalized:N&&&entry/src/main/ets/protocol/net/HttpPlain&";
/**
 * TLS 响应累积器：解析 HTTP 头/Content-Length，判断报文完整性。
 */
class TlsAccumulator {
    buffer: Uint8Array = new Uint8Array(0);
    closed: boolean = false;
    append(data: Uint8Array): void {
        const merged = new Uint8Array(this.buffer.length + data.length);
        merged.set(this.buffer);
        merged.set(data, this.buffer.length);
        this.buffer = merged;
    }
    headerEnd(): number {
        for (let i = 0; i + 3 < this.buffer.length; i++) {
            if (this.buffer[i] === 13 && this.buffer[i + 1] === 10 && this.buffer[i + 2] === 13 && this.buffer[i + 3] === 10) {
                return i + 4;
            }
        }
        return -1;
    }
    headerText(): string {
        const hEnd = this.headerEnd();
        if (hEnd < 0) {
            return '';
        }
        return Codec.utf8Decode(this.buffer.slice(0, hEnd));
    }
    contentLength(headerText: string): number {
        const lines = headerText.split('\r\n');
        for (let i = 0; i < lines.length; i++) {
            const lower = lines[i].toLowerCase();
            if (lower.startsWith('content-length:')) {
                const v = parseInt(lines[i].substring(lower.indexOf(':') + 1).trim(), 10);
                return Number.isNaN(v) ? -1 : v;
            }
        }
        return -1;
    }
    isComplete(): boolean {
        const hEnd = this.headerEnd();
        if (hEnd < 0) {
            return false;
        }
        const header = Codec.utf8Decode(this.buffer.slice(0, hEnd));
        const cl = this.contentLength(header);
        if (cl >= 0) {
            return this.buffer.length >= hEnd + cl;
        }
        return this.closed;
    }
}
/**
 * HTTPS GET（默认端口 47984，协议文档 §1.1 PORT_HTTPS）：
 * - 证书固定：ca 传服务端证书 PEM，仅该证书可通过校验；
 * - 双向认证：携带客户端证书与私钥（协议文档 §4 路由均为 mTLS）；
 * - 每次 GET 一条连接，用完即关，不复用（协议文档 §12.5-2）。
 */
export class HttpsPinned {
    static async get(host: string, port: number, path: string, pinnedCaPem: string, clientCertPem: string, clientKeyPem: string, timeoutMs: number): Promise<HttpResult> {
        const tls = socket.constructTLSSocketInstance();
        const acc = new TlsAccumulator();
        return await new Promise<HttpResult>((resolve, reject) => {
            let done = false;
            let timerId: number = -1;
            const settle = (value: HttpResult | Error): void => {
                if (done) {
                    return;
                }
                done = true;
                if (timerId >= 0) {
                    clearTimeout(timerId);
                }
                tls.off('message');
                tls.off('close');
                tls.off('error');
                tls.close().catch((e: BusinessError) => {
                });
                if (value instanceof HttpResult) {
                    resolve(value);
                }
                else {
                    reject(value);
                }
            };
            const complete = (): void => {
                if (done) {
                    return;
                }
                const header = acc.headerText();
                const hEnd = acc.headerEnd();
                if (hEnd < 0 || header === '') {
                    settle(new Error('HTTPS 响应无效：未解析到 HTTP 头'));
                    return;
                }
                const statusLine = header.split('\r\n')[0];
                const parts = statusLine.split(' ');
                const hr = new HttpResult();
                hr.statusCode = parts.length >= 2 ? parseInt(parts[1], 10) : 0;
                const cl = acc.contentLength(header);
                const bodyBytes = cl >= 0 ? acc.buffer.slice(hEnd, hEnd + cl) : acc.buffer.slice(hEnd);
                hr.body = Codec.utf8Decode(bodyBytes);
                settle(hr);
            };
            timerId = setTimeout(() => {
                settle(new Error(`HTTPS 请求超时（${timeoutMs}ms）`));
            }, timeoutMs);
            tls.on('message', (info: socket.SocketMessageInfo) => {
                acc.append(new Uint8Array(info.message));
                if (acc.isComplete()) {
                    complete();
                }
            });
            tls.on('close', () => {
                acc.closed = true;
                if (!done) {
                    if (acc.headerEnd() >= 0) {
                        complete();
                    }
                    else {
                        settle(new Error('连接已关闭但响应不完整'));
                    }
                }
            });
            tls.on('error', (err: BusinessError) => {
                settle(new Error(`TLS 错误: ${err.message}`));
            });
            const secureOptions: socket.TLSSecureOptions = {
                ca: [pinnedCaPem],
                cert: clientCertPem,
                key: clientKeyPem,
                protocols: [socket.Protocol.TLSv12, socket.Protocol.TLSv13],
                isBidirectionalAuthentication: true
            };
            const connectOptions: socket.TLSConnectOptions = {
                address: {
                    address: host,
                    port: port,
                    family: 1
                },
                secureOptions: secureOptions,
                ALPNProtocols: ['http/1.1'],
                timeout: timeoutMs
            };
            tls.connect(connectOptions).then(() => {
                const req = `GET ${path} HTTP/1.1\r\nHost: ${host}:${port}\r\n` +
                    'User-Agent: SunshineClient/1.0\r\nAccept: */*\r\nConnection: close\r\n\r\n';
                return tls.send(req);
            }).catch((err: BusinessError) => {
                settle(new Error(`HTTPS 连接失败: ${err.message}`));
            });
        });
    }
}
