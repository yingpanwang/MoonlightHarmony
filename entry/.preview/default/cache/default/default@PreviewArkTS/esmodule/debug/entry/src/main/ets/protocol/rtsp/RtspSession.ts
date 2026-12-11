import socket from "@ohos:net.socket";
import type { BusinessError } from "@ohos:base";
import hilog from "@ohos:hilog";
import { CryptoBox, ProtocolError } from "@normalized:N&&&entry/src/main/ets/protocol/crypto/CryptoBox&";
import { ByteReader, ByteWriter, Codec } from "@normalized:N&&&entry/src/main/ets/protocol/util/Bytes&";
import { RtspStep } from "@normalized:N&&&entry/src/main/ets/model/Models&";
const DOMAIN: number = 0x0500;
const RTSP_TIMEOUT_MS: number = 15000;
const PING_INTERVAL_MS: number = 500;
const SS_ENC_CONTROL_V2: number = 0x01;
/**
 * RTSP 会话参数（/launch 之后由 UI 层组装）。
 */
export class RtspConfig {
    host: string = '';
    sessionUrl: string = '';
    rikey: Uint8Array = new Uint8Array(0);
    rikeyid: string = '0';
    width: number = 1280;
    height: number = 720;
    fps: number = 60;
    bitrateKbps: number = 8000;
    videoPort: number = 47998;
    audioPort: number = 48000;
    controlPort: number = 47999;
    rtspPort: number = 48010;
    isSunshine: boolean = true;
}
/**
 * RTSP 响应头。
 */
export class RtspHeader {
    name: string = '';
    value: string = '';
}
/**
 * RTSP 响应。
 */
export class RtspResponse {
    statusCode: number = 0;
    headers: RtspHeader[] = [];
    body: string = '';
    headerOf(name: string): string {
        for (let i = 0; i < this.headers.length; i++) {
            if (this.headers[i].name.toLowerCase() === name.toLowerCase()) {
                return this.headers[i].value;
            }
        }
        return '';
    }
}
/**
 * M4 握手结果：三个数据端口、ENet connect data、ping payload 与加密协商位。
 */
export class RtspHandshakeResult {
    sessionId: string = '';
    videoPort: number = 47998;
    audioPort: number = 48000;
    controlPort: number = 47999;
    connectData: string = '';
    pingPayload: string = '';
    encryptionSupported: number = 0;
    encryptionRequested: number = 0;
    encryptionEnabled: number = 0;
    describeSdp: string = '';
}
/**
 * Sunshine RTSP 会话（协议文档 §5）：TCP 48010 七步握手，
 * `rtspenc://` 时整条流按 §5.5 GCM 信封加密；握手完成后向视频/音频端口发送 SS_PING（§10）。
 */
export class RtspSession {
    private cfg: RtspConfig;
    private tcp: socket.TCPSocket | null = null;
    private udp: socket.UDPSocket | null = null;
    private encrypted: boolean = false;
    private target: string = '';
    private authority: string = '';
    private cseq: number = 0;
    private sendSeq: number = 0;
    private recvSeq: number = 0;
    private pending: Uint8Array = new Uint8Array(0);
    private chunks: Uint8Array[] = [];
    private chunkResolver: ((chunk: Uint8Array | null) => void) | null = null;
    private pingTimer: number = -1;
    private pingCount: number = 0;
    private stopped: boolean = false;
    constructor(cfg: RtspConfig) {
        this.cfg = cfg;
    }
    pingSent(): number {
        return this.pingCount;
    }
    /**
     * 七步握手：OPTIONS → DESCRIBE → SETUP×3 → ANNOUNCE → PLAY。
     * 音频 ping 在 SETUP 完成后、PLAY 之前启动（§10 实现要点）。
     */
    async handshake(onStep: (step: RtspStep) => void): Promise<RtspHandshakeResult> {
        this.encrypted = this.cfg.sessionUrl.startsWith('rtspenc://');
        const schemeEnd = this.cfg.sessionUrl.indexOf('://');
        this.authority = schemeEnd >= 0 ? this.cfg.sessionUrl.substring(schemeEnd + 3) : this.cfg.sessionUrl;
        this.target = this.cfg.sessionUrl;
        let port = this.cfg.rtspPort;
        const colon = this.authority.indexOf(':');
        if (colon >= 0) {
            const parsed = parseInt(this.authority.substring(colon + 1), 10);
            if (!Number.isNaN(parsed) && parsed > 0) {
                port = parsed;
            }
        }
        const result = new RtspHandshakeResult();
        result.videoPort = this.cfg.videoPort;
        result.audioPort = this.cfg.audioPort;
        result.controlPort = this.cfg.controlPort;
        try {
            await this.connect(port);
            onStep(RtspStep.OPTIONS);
            await this.assertOk(await this.transact(`OPTIONS ${this.target} RTSP/1.0\r\n${this.commonHeaders()}`), 'OPTIONS');
            onStep(RtspStep.DESCRIBE);
            const describeResp = await this.assertOk(await this.transact(`DESCRIBE ${this.target} RTSP/1.0\r\n${this.commonHeaders()}` +
                'Accept: application/sdp\r\nIf-Modified-Since: Thu, 01 Jan 1970 00:00:00 GMT\r\n\r\n'), 'DESCRIBE');
            result.describeSdp = describeResp.body;
            result.encryptionSupported = RtspSession.sdpAttrInt(describeResp.body, 'x-ss-general.encryptionSupported');
            result.encryptionRequested = RtspSession.sdpAttrInt(describeResp.body, 'x-ss-general.encryptionRequested');
            if (this.cfg.isSunshine && (result.encryptionSupported & SS_ENC_CONTROL_V2) !== 0) {
                result.encryptionEnabled = SS_ENC_CONTROL_V2;
            }
            hilog.info(DOMAIN, 'RtspSession', 'describe ok: encSupported=%{public}d encRequested=%{public}d', result.encryptionSupported, result.encryptionRequested);
            onStep(RtspStep.SETUP_AUDIO);
            const audioResp = await this.assertOk(await this.transact(`SETUP streamid=audio/0/0 RTSP/1.0\r\n${this.commonHeaders()}` +
                'Transport: unicast;X-GS-ClientPort=50000-50001\r\n' +
                'If-Modified-Since: Thu, 01 Jan 1970 00:00:00 GMT\r\n\r\n'), 'SETUP audio');
            result.sessionId = RtspSession.parseSessionId(audioResp.headerOf('Session'));
            const audioPort = RtspSession.parseServerPort(audioResp.headerOf('Transport'));
            if (audioPort > 0) {
                result.audioPort = audioPort;
            }
            result.pingPayload = audioResp.headerOf('X-SS-Ping-Payload');
            // 音频 ping 必须在 PLAY 之前启动（§10）
            await this.startPing(result);
            onStep(RtspStep.SETUP_VIDEO);
            const videoResp = await this.assertOk(await this.transact(`SETUP streamid=video/0/0 RTSP/1.0\r\n${this.commonHeaders()}` +
                `Session: ${result.sessionId}\r\nTransport: unicast;X-GS-ClientPort=50000-50001\r\n` +
                'If-Modified-Since: Thu, 01 Jan 1970 00:00:00 GMT\r\n\r\n'), 'SETUP video');
            const videoPort = RtspSession.parseServerPort(videoResp.headerOf('Transport'));
            if (videoPort > 0) {
                result.videoPort = videoPort;
            }
            if (result.pingPayload === '') {
                result.pingPayload = videoResp.headerOf('X-SS-Ping-Payload');
            }
            onStep(RtspStep.SETUP_CONTROL);
            const controlResp = await this.assertOk(await this.transact(`SETUP streamid=control/13/0 RTSP/1.0\r\n${this.commonHeaders()}` +
                `Session: ${result.sessionId}\r\nTransport: unicast;X-GS-ClientPort=50000-50001\r\n` +
                'If-Modified-Since: Thu, 01 Jan 1970 00:00:00 GMT\r\n\r\n'), 'SETUP control');
            const controlPort = RtspSession.parseServerPort(controlResp.headerOf('Transport'));
            if (controlPort > 0) {
                result.controlPort = controlPort;
            }
            result.connectData = controlResp.headerOf('X-SS-Connect-Data');
            onStep(RtspStep.ANNOUNCE);
            const sdp = this.buildAnnounceSdp(result);
            const sdpBytes = Codec.utf8Encode(sdp);
            const announce = `ANNOUNCE streamid=control/13/0 RTSP/1.0\r\n${this.commonHeaders()}` +
                `Session: ${result.sessionId}\r\nContent-type: application/sdp\r\n` +
                `Content-length: ${sdpBytes.length}\r\n\r\n${sdp}`;
            await this.assertOk(await this.transact(announce), 'ANNOUNCE');
            onStep(RtspStep.PLAY);
            await this.assertOk(await this.transact(`PLAY / RTSP/1.0\r\n${this.commonHeaders()}Session: ${result.sessionId}\r\n\r\n`), 'PLAY');
            onStep(RtspStep.PINGING);
            hilog.info(DOMAIN, 'RtspSession', 'handshake done: video=%{public}d audio=%{public}d control=%{public}d connectData=%{public}s', result.videoPort, result.audioPort, result.controlPort, result.connectData);
            return result;
        }
        catch (e) {
            await this.stop();
            throw e as Error;
        }
    }
    /**
     * 停止会话：结束 ping、关闭 UDP 与 TCP。
     */
    async stop(): Promise<void> {
        this.stopped = true;
        if (this.pingTimer >= 0) {
            clearInterval(this.pingTimer);
            this.pingTimer = -1;
        }
        if (this.udp !== null) {
            const u = this.udp;
            this.udp = null;
            u.close().catch((err: BusinessError) => {
            });
        }
        if (this.tcp !== null) {
            const t = this.tcp;
            this.tcp = null;
            if (this.chunkResolver !== null) {
                const r = this.chunkResolver;
                this.chunkResolver = null;
                r(null);
            }
            t.off('message');
            t.off('close');
            t.off('error');
            t.close().catch((err: BusinessError) => {
            });
        }
    }
    private async connect(port: number): Promise<void> {
        const tcp = socket.constructTCPSocketInstance();
        this.tcp = tcp;
        tcp.on('message', (info: socket.SocketMessageInfo) => {
            this.chunks.push(new Uint8Array(info.message));
            if (this.chunkResolver !== null) {
                const r = this.chunkResolver;
                this.chunkResolver = null;
                r(this.chunks.shift() ?? new Uint8Array(0));
            }
        });
        tcp.on('close', () => {
            if (this.chunkResolver !== null) {
                const r = this.chunkResolver;
                this.chunkResolver = null;
                r(null);
            }
        });
        tcp.on('error', (err: BusinessError) => {
            hilog.error(DOMAIN, 'RtspSession', 'tcp error: %{public}s', err.message);
            if (this.chunkResolver !== null) {
                const r = this.chunkResolver;
                this.chunkResolver = null;
                r(null);
            }
        });
        await tcp.connect({
            address: {
                address: this.cfg.host,
                port: port,
                family: 1
            },
            timeout: RTSP_TIMEOUT_MS
        });
    }
    private commonHeaders(): string {
        this.cseq += 1;
        return `CSeq: ${this.cseq}\r\nX-GS-ClientVersion: 14\r\nHost: ${this.authority}\r\n`;
    }
    private async assertOk(resp: RtspResponse, stage: string): Promise<RtspResponse> {
        if (resp.statusCode !== 200) {
            throw new ProtocolError(stage, `RTSP ${stage} 失败，状态码 ${resp.statusCode}`);
        }
        return resp;
    }
    private async transact(request: string): Promise<RtspResponse> {
        await this.send(request);
        return await this.receive();
    }
    private async send(plaintext: string): Promise<void> {
        if (this.tcp === null) {
            throw new ProtocolError('rtsp', 'TCP 连接未建立');
        }
        if (!this.encrypted) {
            await this.tcp.send({ data: plaintext });
            return;
        }
        this.sendSeq += 1;
        const sealed = await CryptoBox.aesGcmEncrypt(this.cfg.rikey, RtspSession.gcmIv(this.sendSeq, false), Codec.utf8Encode(plaintext), new Uint8Array(0));
        const w = new ByteWriter(plaintext.length + 24);
        w.writeU32BE(0x80000000 | plaintext.length);
        w.writeU32BE(this.sendSeq);
        w.writeBytes(sealed.tag);
        w.writeBytes(sealed.cipher);
        await this.tcp.send({ data: RtspSession.toArrayBuffer(w.toUint8Array()) });
    }
    private async receive(): Promise<RtspResponse> {
        const msgPromise = this.readMessage();
        let timerId = -1;
        const timeoutPromise = new Promise<RtspResponse>((resolve, reject) => {
            timerId = setTimeout(() => {
                reject(new ProtocolError('rtsp', `RTSP 响应超时（${RTSP_TIMEOUT_MS}ms）`));
            }, RTSP_TIMEOUT_MS);
        });
        try {
            return await Promise.race([msgPromise, timeoutPromise]);
        }
        finally {
            clearTimeout(timerId);
        }
    }
    private async readMessage(): Promise<RtspResponse> {
        if (this.encrypted) {
            const head = await this.readExactly(4);
            const reader = new ByteReader(head);
            const flagsAndLen = reader.readU32BE();
            if (flagsAndLen < 0x80000000) {
                throw new ProtocolError('rtsp', '拒绝未加密的 RTSP 消息');
            }
            const len = flagsAndLen - 0x80000000;
            if (len <= 0 || len > 0x100000) {
                throw new ProtocolError('rtsp', `RTSP 加密消息长度异常: ${len}`);
            }
            const rest = await this.readExactly(20 + len);
            const restReader = new ByteReader(rest);
            const seq = restReader.readU32BE();
            const tag = restReader.readBytes(16);
            const cipher = restReader.readBytes(len);
            this.recvSeq = seq;
            const plain = await CryptoBox.aesGcmDecrypt(this.cfg.rikey, RtspSession.gcmIv(seq, true), cipher, tag, new Uint8Array(0));
            return RtspSession.parseMessage(Codec.utf8Decode(plain));
        }
        const headerText = await this.readHeaderEnd();
        const resp = new RtspResponse();
        RtspSession.parseHeaders(headerText, resp);
        const clStr = resp.headerOf('Content-length');
        if (clStr !== '') {
            const cl = parseInt(clStr, 10);
            if (cl > 0) {
                resp.body = Codec.utf8Decode(await this.readExactly(cl));
            }
        }
        return resp;
    }
    private async readExactly(n: number): Promise<Uint8Array> {
        while (this.pending.length < n) {
            const chunk = await this.nextChunk();
            if (chunk === null) {
                throw new ProtocolError('rtsp', 'RTSP 连接已关闭');
            }
            this.pending = RtspSession.concat(this.pending, chunk);
        }
        const out = this.pending.slice(0, n);
        this.pending = this.pending.slice(n);
        return out;
    }
    private async readHeaderEnd(): Promise<string> {
        let idx = RtspSession.indexOfHeaderEnd(this.pending);
        while (idx < 0) {
            const chunk = await this.nextChunk();
            if (chunk === null) {
                throw new ProtocolError('rtsp', 'RTSP 连接已关闭');
            }
            this.pending = RtspSession.concat(this.pending, chunk);
            idx = RtspSession.indexOfHeaderEnd(this.pending);
        }
        const headerBytes = this.pending.slice(0, idx);
        this.pending = this.pending.slice(idx + 4);
        return Codec.utf8Decode(headerBytes);
    }
    private async nextChunk(): Promise<Uint8Array | null> {
        const queued = this.chunks.shift();
        if (queued !== undefined) {
            return queued;
        }
        return await new Promise<Uint8Array | null>((resolve) => {
            this.chunkResolver = resolve;
        });
    }
    /**
     * ANNOUNCE 的 SDP（协议文档 §5.4）：属性行以 `a=name:value \r\n` 结尾（值后有一个空格）。
     */
    private buildAnnounceSdp(result: RtspHandshakeResult): string {
        const initBitrate = Math.floor(this.cfg.bitrateKbps * 0.8);
        const out: string[] = [];
        out.push('v=0\r\n');
        out.push(`o=android 0 14 IN IP4 ${this.cfg.host}\r\n`);
        out.push('s=NVIDIA Streaming Client\r\n');
        out.push('t=0 0\r\n');
        out.push(`m=video ${this.cfg.videoPort}  \r\n`);
        if (this.cfg.isSunshine) {
            RtspSession.attr(out, 'x-ml-general.featureFlags', '3');
            RtspSession.attr(out, 'x-ss-general.encryptionEnabled', `0x${result.encryptionEnabled.toString(16)}`);
            RtspSession.attr(out, 'x-ss-video[0].chromaSamplingType', '0');
            RtspSession.attr(out, 'x-ss-video[0].intraRefresh', '0');
            RtspSession.attr(out, 'x-ml-video.configuredBitrateKbps', `${this.cfg.bitrateKbps}`);
        }
        RtspSession.attr(out, 'x-nv-video[0].clientViewportWd', `${this.cfg.width}`);
        RtspSession.attr(out, 'x-nv-video[0].clientViewportHt', `${this.cfg.height}`);
        RtspSession.attr(out, 'x-nv-video[0].maxFPS', `${this.cfg.fps}`);
        RtspSession.attr(out, 'x-nv-video[0].packetSize', '1392');
        RtspSession.attr(out, 'x-nv-video[0].rateControlMode', '4');
        RtspSession.attr(out, 'x-nv-video[0].timeoutLengthMs', '7000');
        RtspSession.attr(out, 'x-nv-video[0].framesWithInvalidRefThreshold', '0');
        RtspSession.attr(out, 'x-nv-video[0].initialBitrateKbps', `${initBitrate}`);
        RtspSession.attr(out, 'x-nv-video[0].initialPeakBitrateKbps', `${initBitrate}`);
        RtspSession.attr(out, 'x-nv-vqos[0].bw.minimumBitrateKbps', `${initBitrate}`);
        RtspSession.attr(out, 'x-nv-vqos[0].bw.maximumBitrateKbps', `${initBitrate}`);
        RtspSession.attr(out, 'x-nv-vqos[0].fec.enable', '1');
        RtspSession.attr(out, 'x-nv-vqos[0].videoQualityScoreUpdateTime', '5000');
        RtspSession.attr(out, 'x-nv-vqos[0].qosTrafficType', '5');
        RtspSession.attr(out, 'x-nv-aqos.qosTrafficType', '4');
        RtspSession.attr(out, 'x-nv-general.useReliableUdp', '13');
        RtspSession.attr(out, 'x-nv-general.featureFlags', '0x87');
        RtspSession.attr(out, 'x-nv-vqos[0].fec.minRequiredFecPackets', '2');
        RtspSession.attr(out, 'x-nv-vqos[0].bllFec.enable', '0');
        RtspSession.attr(out, 'x-nv-vqos[0].drc.enable', '0');
        RtspSession.attr(out, 'x-nv-general.enableRecoveryMode', '0');
        RtspSession.attr(out, 'x-nv-video[0].videoEncoderSlicesPerFrame', '1');
        RtspSession.attr(out, 'x-nv-clientSupportHevc', '0');
        RtspSession.attr(out, 'x-nv-vqos[0].bitStreamFormat', '0');
        RtspSession.attr(out, 'x-nv-video[0].dynamicRangeMode', '0');
        RtspSession.attr(out, 'x-nv-video[0].maxNumReferenceFrames', '1');
        RtspSession.attr(out, 'x-nv-video[0].clientRefreshRateX100', `${this.cfg.fps * 100}`);
        RtspSession.attr(out, 'x-nv-audio.surround.numChannels', '2');
        RtspSession.attr(out, 'x-nv-audio.surround.channelMask', '3');
        RtspSession.attr(out, 'x-nv-aqos.packetDuration', '5');
        RtspSession.attr(out, 'x-nv-video[0].encoderCscMode', '0');
        return out.join('');
    }
    /**
     * SS_PING（协议文档 §10）：payload(16) + BE32 序号，每 500ms 发往视频与音频端口。
     */
    private async startPing(result: RtspHandshakeResult): Promise<void> {
        if (this.pingTimer >= 0 || this.stopped) {
            return;
        }
        const udp = socket.constructUDPSocketInstance();
        await udp.bind({
            address: '0.0.0.0',
            port: 0
        });
        this.udp = udp;
        let seq = 0;
        const sendOnce = async (): Promise<void> => {
            if (this.udp === null) {
                return;
            }
            const w = new ByteWriter(24);
            if (result.pingPayload !== '') {
                w.writeAscii(result.pingPayload);
                seq += 1;
                w.writeU32BE(seq);
            }
            else {
                w.writeAscii('PING');
            }
            const ab = RtspSession.toArrayBuffer(w.toUint8Array());
            await this.udp.send({ data: ab, address: { address: this.cfg.host, port: result.videoPort } });
            await this.udp.send({ data: ab, address: { address: this.cfg.host, port: result.audioPort } });
            this.pingCount += 1;
        };
        await sendOnce();
        this.pingTimer = setInterval(() => {
            sendOnce().catch((err: BusinessError) => {
                hilog.warn(DOMAIN, 'RtspSession', 'ping failed: %{public}s', err.message);
            });
        }, PING_INTERVAL_MS);
    }
    /**
     * RTSP GCM IV（协议文档 §11.4）：seq 小端 4 字节 + iv[10]='C'/'H' + iv[11]='R'。
     */
    private static gcmIv(seq: number, hostToClient: boolean): Uint8Array {
        const iv = new Uint8Array(12);
        iv[0] = seq & 0xFF;
        iv[1] = (seq >>> 8) & 0xFF;
        iv[2] = (seq >>> 16) & 0xFF;
        iv[3] = (seq >>> 24) & 0xFF;
        iv[10] = hostToClient ? 0x48 : 0x43;
        iv[11] = 0x52;
        return iv;
    }
    private static parseMessage(text: string): RtspResponse {
        const resp = new RtspResponse();
        const idx = text.indexOf('\r\n\r\n');
        if (idx < 0) {
            RtspSession.parseHeaders(text, resp);
            return resp;
        }
        RtspSession.parseHeaders(text.substring(0, idx), resp);
        resp.body = text.substring(idx + 4);
        return resp;
    }
    private static parseHeaders(headerText: string, resp: RtspResponse): void {
        const lines = headerText.split('\r\n');
        if (lines.length > 0) {
            const seg = lines[0].split(' ');
            const code = seg.length >= 2 ? parseInt(seg[1], 10) : 0;
            resp.statusCode = Number.isNaN(code) ? 0 : code;
        }
        for (let i = 1; i < lines.length; i++) {
            const line = lines[i];
            const c = line.indexOf(':');
            if (c <= 0) {
                continue;
            }
            const h = new RtspHeader();
            h.name = line.substring(0, c).trim();
            h.value = line.substring(c + 1).trim();
            resp.headers.push(h);
        }
    }
    private static parseSessionId(sessionHeader: string): string {
        if (sessionHeader === '') {
            return '';
        }
        const semi = sessionHeader.indexOf(';');
        return semi >= 0 ? sessionHeader.substring(0, semi).trim() : sessionHeader.trim();
    }
    private static parseServerPort(transportHeader: string): number {
        const key = 'server_port=';
        const idx = transportHeader.indexOf(key);
        if (idx < 0) {
            return -1;
        }
        const rest = transportHeader.substring(idx + key.length);
        const semi = rest.indexOf(';');
        const numStr = semi >= 0 ? rest.substring(0, semi) : rest;
        const v = parseInt(numStr, 10);
        return Number.isNaN(v) ? -1 : v;
    }
    private static sdpAttrInt(sdp: string, name: string): number {
        const lines = sdp.split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            if (line.startsWith(`a=${name}:`)) {
                const v = line.substring(name.length + 3).trim();
                const parsed = v.startsWith('0x') || v.startsWith('0X') ?
                    parseInt(v.substring(2), 16) : parseInt(v, 10);
                return Number.isNaN(parsed) ? 0 : parsed;
            }
        }
        return 0;
    }
    private static attr(out: string[], name: string, value: string): void {
        out.push(`a=${name}:${value} \r\n`);
    }
    private static indexOfHeaderEnd(buf: Uint8Array): number {
        for (let i = 0; i + 3 < buf.length; i++) {
            if (buf[i] === 0x0D && buf[i + 1] === 0x0A && buf[i + 2] === 0x0D && buf[i + 3] === 0x0A) {
                return i;
            }
        }
        return -1;
    }
    private static concat(a: Uint8Array, b: Uint8Array): Uint8Array {
        const out = new Uint8Array(a.length + b.length);
        out.set(a, 0);
        out.set(b, a.length);
        return out;
    }
    private static toArrayBuffer(u8: Uint8Array): ArrayBuffer {
        const ab = new ArrayBuffer(u8.length);
        new Uint8Array(ab).set(u8);
        return ab;
    }
}
