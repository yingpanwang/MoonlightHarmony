import util from "@ohos:util";
import hilog from "@ohos:hilog";
import { HttpPlain } from "@normalized:N&&&entry/src/main/ets/protocol/net/HttpPlain&";
import { HttpsPinned } from "@normalized:N&&&entry/src/main/ets/protocol/net/HttpsPinned&";
import { XmlLite } from "@normalized:N&&&entry/src/main/ets/protocol/util/XmlLite&";
import type { XmlElement } from "@normalized:N&&&entry/src/main/ets/protocol/util/XmlLite&";
import type { ClientIdentity } from '../crypto/ClientIdentity';
import { ProtocolError } from "@normalized:N&&&entry/src/main/ets/protocol/crypto/CryptoBox&";
import type { HostRecord } from '../../model/Models';
const DOMAIN: number = 0x0500;
/**
 * Sunshine 端口表（协议文档 §1.1，config::sunshine.port = 47989 基准）。
 */
export class PortMap {
    static readonly HTTP: number = 47989;
    static readonly HTTPS: number = 47984;
    static readonly RTSP: number = 48010;
    static readonly VIDEO: number = 47998;
    static readonly AUDIO: number = 48000;
    static readonly CONTROL: number = 47999;
}
/**
 * /serverinfo 解析结果（协议文档 §2.2）。
 */
export class ServerInfo {
    hostname: string = '';
    appVersion: string = '';
    gfeVersion: string = '';
    uniqueid: string = '';
    httpsPort: number = PortMap.HTTPS;
    externalPort: number = PortMap.HTTP;
    pairStatus: number = 0;
    currentGame: number = 0;
    state: string = '';
    serverCodecModeSupport: string = '';
    maxLumaPixelsHevc: string = '';
    localIp: string = '';
    mac: string = '';
    appVersionQuad: number[] = [];
    isSunshine: boolean = false;
}
/**
 * /applist 条目（协议文档 §4.1）。
 */
export class AppEntry {
    id: number = 0;
    title: string = '';
    hdrSupported: boolean = false;
}
/**
 * /launch 响应（协议文档 §4.3）。
 */
export class LaunchResult {
    sessionUrl0: string = '';
    gameSession: number = 0;
}
/**
 * Sunshine HTTPS API 封装（协议文档 §4 路由表）。
 */
export class NvHttp {
    static readonly REQUEST_TIMEOUT_MS: number = 15000;
    static parseVersionQuad(appVersion: string): number[] {
        const parts = appVersion.split('.');
        const quad: number[] = [];
        for (let i = 0; i < 4; i++) {
            const raw = i < parts.length ? parts[i] : '0';
            const v = parseInt(raw, 10);
            quad.push(Number.isNaN(v) ? 0 : v);
        }
        return quad;
    }
    /**
     * rikeyid：16 字节 IV 前 4 字节按大端读出的有符号十进制（协议文档 §4.3）。
     */
    static riKeyIdString(rikey: Uint8Array): string {
        let v = ((rikey[0] << 24) | (rikey[1] << 16) | (rikey[2] << 8) | rikey[3]) >>> 0;
        if (v >= 0x80000000) {
            v = v - 0x100000000;
        }
        return `${v}`;
    }
    static checkStatus(root: XmlElement, stage: string): void {
        const code = root.attrInt('status_code');
        if (code !== 200) {
            throw new ProtocolError(stage, `主机返回 status_code=${code}`);
        }
    }
    static checkPaired(root: XmlElement, stage: string): void {
        const paired = root.childInt('paired', 0);
        if (paired !== 1) {
            throw new ProtocolError(stage, '配对失败：主机返回 paired != 1');
        }
    }
    static serverInfoFromXml(root: XmlElement): ServerInfo {
        const info = new ServerInfo();
        info.hostname = root.childText('hostname');
        info.appVersion = root.childText('appversion');
        info.gfeVersion = root.childText('GfeVersion');
        info.uniqueid = root.childText('uniqueid');
        info.httpsPort = root.childInt('HttpsPort', PortMap.HTTPS);
        info.externalPort = root.childInt('ExternalPort', PortMap.HTTP);
        info.pairStatus = root.childInt('PairStatus', 0);
        info.currentGame = root.childInt('currentgame', 0);
        info.state = root.childText('state');
        info.serverCodecModeSupport = root.childText('ServerCodecModeSupport');
        info.maxLumaPixelsHevc = root.childText('MaxLumaPixelsHEVC');
        info.localIp = root.childText('LocalIP');
        info.mac = root.childText('mac');
        info.appVersionQuad = NvHttp.parseVersionQuad(info.appVersion);
        info.isSunshine = info.appVersionQuad.length >= 4 && info.appVersionQuad[3] < 0;
        return info;
    }
    /**
     * M1：明文 /serverinfo（HTTP 47989），解析基础字段（协议文档 §2.2）。
     */
    static async getServerInfoPlain(ip: string, timeoutMs: number): Promise<ServerInfo> {
        const res = await HttpPlain.get(ip, PortMap.HTTP, '/serverinfo', timeoutMs);
        const root = XmlLite.parse(res.body);
        NvHttp.checkStatus(root, 'serverinfo');
        const info = NvHttp.serverInfoFromXml(root);
        hilog.info(DOMAIN, 'NvHttp', 'serverinfo: host=%{public}s ver=%{public}s sunshine=%{public}s', info.hostname, info.appVersion, `${info.isSunshine}`);
        return info;
    }
    /**
     * 固定证书 HTTPS /serverinfo（带 uniqueid 才会返回 PairStatus=1，协议文档 §2.2）。
     */
    static async getServerInfoSecure(host: HostRecord, identity: ClientIdentity): Promise<ServerInfo> {
        const path = `/serverinfo?uniqueid=${identity.uniqueId}`;
        const res = await HttpsPinned.get(host.address, PortMap.HTTPS, path, host.serverCertPem, identity.certPem, identity.keyPem, NvHttp.REQUEST_TIMEOUT_MS);
        const root = XmlLite.parse(res.body);
        NvHttp.checkStatus(root, 'serverinfo-secure');
        return NvHttp.serverInfoFromXml(root);
    }
    /**
     * 配对公共查询参数（协议文档 §3.1）。
     */
    static pairCommonQuery(identity: ClientIdentity): string {
        const uuid = util.generateRandomUUID().replace(/-/g, '');
        return `uniqueid=${identity.uniqueId}&uuid=${uuid}` +
            `&devicename=${encodeURIComponent(identity.deviceName)}&updateState=1`;
    }
    /**
     * /applist（协议文档 §4.1）。
     */
    static async getAppList(host: HostRecord, identity: ClientIdentity): Promise<AppEntry[]> {
        const res = await HttpsPinned.get(host.address, PortMap.HTTPS, '/applist', host.serverCertPem, identity.certPem, identity.keyPem, NvHttp.REQUEST_TIMEOUT_MS);
        const root = XmlLite.parse(res.body);
        NvHttp.checkStatus(root, 'applist');
        const apps: AppEntry[] = [];
        const appNodes = root.childrenByName('App');
        for (let i = 0; i < appNodes.length; i++) {
            const node = appNodes[i];
            const entry = new AppEntry();
            entry.id = node.childInt('ID', 0);
            entry.title = node.childText('AppTitle');
            entry.hdrSupported = node.childInt('IsHdrSupported', 0) === 1;
            apps.push(entry);
        }
        return apps;
    }
    /**
     * /launch（协议文档 §4.3 参数表；rikey 即后续 AES-GCM 主密钥）。
     */
    static async launch(host: HostRecord, identity: ClientIdentity, appId: number, rikeyHex: string, rikeyid: string, width: number, height: number, fps: number): Promise<LaunchResult> {
        const path = `/launch?${NvHttp.pairCommonQuery(identity)}` +
            `&appid=${appId}&mode=${width}x${height}x${fps}` +
            `&rikey=${rikeyHex}&rikeyid=${rikeyid}` +
            '&localAudioPlayMode=0&sops=0&surroundAudioInfo=196610&surroundParams=' +
            '&continuousAudio=0&gcmap=0&hdrMode=0&corever=1';
        const res = await HttpsPinned.get(host.address, PortMap.HTTPS, path, host.serverCertPem, identity.certPem, identity.keyPem, NvHttp.REQUEST_TIMEOUT_MS);
        const root = XmlLite.parse(res.body);
        NvHttp.checkStatus(root, 'launch');
        const out = new LaunchResult();
        out.sessionUrl0 = root.childText('sessionUrl0');
        out.gameSession = root.childInt('gamesession', 0);
        if (out.gameSession !== 1) {
            throw new ProtocolError('launch', `gamesession != 1（实际 ${out.gameSession}）`);
        }
        hilog.info(DOMAIN, 'NvHttp', 'launch ok, sessionUrl0=%{public}s', out.sessionUrl0);
        return out;
    }
    /**
     * /cancel（协议文档 §4.5，恒返回 cancel=1）。
     */
    static async cancel(host: HostRecord, identity: ClientIdentity): Promise<void> {
        const path = `/cancel?${NvHttp.pairCommonQuery(identity)}`;
        const res = await HttpsPinned.get(host.address, PortMap.HTTPS, path, host.serverCertPem, identity.certPem, identity.keyPem, NvHttp.REQUEST_TIMEOUT_MS);
        const root = XmlLite.parse(res.body);
        NvHttp.checkStatus(root, 'cancel');
    }
}
