/**
 * 已保存的主机记录。
 */
export class HostRecord {
    address: string = '';
    hostname: string = '';
    serverCertPem: string = '';
    paired: boolean = false;
    state: string = '';
    currentGame: number = 0;
    static fromJson(obj: HostRecordJson): HostRecord {
        const r = new HostRecord();
        r.address = obj.address;
        r.hostname = obj.hostname;
        r.serverCertPem = obj.serverCertPem;
        r.paired = obj.paired;
        r.state = obj.state;
        r.currentGame = obj.currentGame;
        return r;
    }
    toJson(): HostRecordJson {
        const j = new HostRecordJson();
        j.address = this.address;
        j.hostname = this.hostname;
        j.serverCertPem = this.serverCertPem;
        j.paired = this.paired;
        j.state = this.state;
        j.currentGame = this.currentGame;
        return j;
    }
}
/**
 * HostRecord 的 JSON 序列化形态（preferences 中以 JSON 字符串存储）。
 */
export class HostRecordJson {
    address: string = '';
    hostname: string = '';
    serverCertPem: string = '';
    paired: boolean = false;
    state: string = '';
    currentGame: number = 0;
}
/**
 * 配对会话的进度阶段（UI 展示用）。
 */
export enum PairingPhase {
    IDLE = 0,
    SERVER_CERT = 1,
    CLIENT_CHALLENGE = 2,
    SERVER_CHALLENGE_RESP = 3,
    CLIENT_PAIRING_SECRET = 4,
    PAIR_CHALLENGE = 5,
    DONE = 6
}
/**
 * RTSP 握手步骤（UI 展示用）。
 */
export enum RtspStep {
    IDLE = 0,
    OPTIONS = 1,
    DESCRIBE = 2,
    SETUP_AUDIO = 3,
    SETUP_VIDEO = 4,
    SETUP_CONTROL = 5,
    ANNOUNCE = 6,
    PLAY = 7,
    PINGING = 8
}
/**
 * 会话页路由参数。
 */
export class SessionParams {
    address: string = '';
    appId: number = 0;
    title: string = '';
}
