import hilog from "@ohos:hilog";
import { HttpPlain } from "@normalized:N&&&entry/src/main/ets/protocol/net/HttpPlain&";
import { HttpsPinned } from "@normalized:N&&&entry/src/main/ets/protocol/net/HttpsPinned&";
import { CryptoBox, ProtocolError } from "@normalized:N&&&entry/src/main/ets/protocol/crypto/CryptoBox&";
import type { ClientIdentity } from '../crypto/ClientIdentity';
import { X509Der } from "@normalized:N&&&entry/src/main/ets/protocol/util/Der&";
import { XmlLite } from "@normalized:N&&&entry/src/main/ets/protocol/util/XmlLite&";
import type { XmlElement } from "@normalized:N&&&entry/src/main/ets/protocol/util/XmlLite&";
import { Codec, RandomSource } from "@normalized:N&&&entry/src/main/ets/protocol/util/Bytes&";
import { NvHttp, PortMap } from "@normalized:N&&&entry/src/main/ets/protocol/api/NvHttp&";
import { PairingPhase } from "@normalized:N&&&entry/src/main/ets/model/Models&";
const DOMAIN: number = 0x0500;
/**
 * PIN 错误（哈希校验失败，协议文档 §3.3/§3.5）。
 */
export class WrongPinError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'WrongPinError';
    }
}
/**
 * 配对结果。
 */
export class PairingResult {
    serverCertPem: string = '';
}
/**
 * Sunshine 四阶段配对 + pairchallenge（协议文档 §3）。
 * 阶段顺序由主机强制校验（sess.last_phase），乱序直接失败。
 */
export class PairingManager {
    private ip: string;
    private identity: ClientIdentity;
    private salt16: Uint8Array = new Uint8Array(0);
    private key16: Uint8Array = new Uint8Array(0);
    private randomChallenge16: Uint8Array = new Uint8Array(0);
    private serverResponse: Uint8Array = new Uint8Array(0);
    private serverChallenge16: Uint8Array = new Uint8Array(0);
    private clientSecret16: Uint8Array = new Uint8Array(0);
    private serverCertPem: string = '';
    private serverCertDer: Uint8Array = new Uint8Array(0);
    static readonly PAIR_TIMEOUT_MS: number = 180000;
    static readonly STEP_TIMEOUT_MS: number = 30000;
    constructor(ip: string, identity: ClientIdentity) {
        this.ip = ip;
        this.identity = identity;
    }
    /**
     * 完整配对流程。onPhase 用于 UI 进度展示。
     */
    async pair(pin: string, onPhase: (phase: PairingPhase) => void): Promise<PairingResult> {
        const trimmed = pin.trim();
        if (trimmed.length !== 4 || !/^\d{4}$/.test(trimmed)) {
            throw new ProtocolError('pair', 'PIN 必须为 4 位数字');
        }
        onPhase(PairingPhase.SERVER_CERT);
        await this.requestServerCert(trimmed);
        onPhase(PairingPhase.CLIENT_CHALLENGE);
        await this.clientChallenge();
        onPhase(PairingPhase.SERVER_CHALLENGE_RESP);
        await this.serverChallengeResp();
        onPhase(PairingPhase.CLIENT_PAIRING_SECRET);
        await this.clientPairingSecret();
        onPhase(PairingPhase.PAIR_CHALLENGE);
        await this.pairChallenge();
        onPhase(PairingPhase.DONE);
        const result = new PairingResult();
        result.serverCertPem = this.serverCertPem;
        return result;
    }
    private async pairGet(query: string, timeoutMs: number, stage: string): Promise<XmlElement> {
        const path = `/pair?${NvHttp.pairCommonQuery(this.identity)}&${query}`;
        const res = await HttpPlain.get(this.ip, PortMap.HTTP, path, timeoutMs);
        const root = XmlLite.parse(res.body);
        NvHttp.checkStatus(root, stage);
        return root;
    }
    /**
     * 阶段 1：phrase=getservercert（协议文档 §3.2）。
     * 主机阻塞等待 Web UI 批准并输入 PIN，超时必须足够长。
     */
    private async requestServerCert(pin: string): Promise<void> {
        this.salt16 = RandomSource.bytes(16);
        const clientCertHex = Codec.toHex(Codec.utf8Encode(this.identity.certPem));
        const query = `phrase=getservercert&salt=${Codec.toHex(this.salt16)}&clientcert=${clientCertHex}`;
        const root = await this.pairGet(query, PairingManager.PAIR_TIMEOUT_MS, 'getservercert');
        NvHttp.checkPaired(root, 'getservercert');
        const plaincertHex = root.childText('plaincert');
        if (plaincertHex === '') {
            throw new ProtocolError('getservercert', 'plaincert 缺失');
        }
        const certPem = Codec.utf8Decode(Codec.fromHex(plaincertHex));
        if (!certPem.startsWith('-----BEGIN CERTIFICATE-----')) {
            throw new ProtocolError('getservercert', '主机证书 PEM 解析失败');
        }
        this.serverCertPem = certPem;
        this.serverCertDer = Codec.base64Decode(PemBody.of(certPem));
        // 派生配对密钥：SHA-256(salt16 || PIN ASCII) 前 16 字节（协议文档 §3.9）
        const pinBytes = Codec.utf8Encode(pin);
        const material = new Uint8Array(this.salt16.length + pinBytes.length);
        material.set(this.salt16, 0);
        material.set(pinBytes, this.salt16.length);
        const digest = await CryptoBox.sha256(material);
        this.key16 = digest.slice(0, 16);
        hilog.info(DOMAIN, 'Pairing', 'phase1 done, server cert pinned (%{public}d bytes)', this.serverCertDer.length);
    }
    /**
     * 阶段 2：clientchallenge（协议文档 §3.3）。
     */
    private async clientChallenge(): Promise<void> {
        this.randomChallenge16 = RandomSource.bytes(16);
        const encrypted = await CryptoBox.aesEcb(this.key16, this.randomChallenge16, true);
        const query = `clientchallenge=${Codec.toHex(encrypted)}`;
        const root = await this.pairGet(query, PairingManager.STEP_TIMEOUT_MS, 'clientchallenge');
        NvHttp.checkPaired(root, 'clientchallenge');
        const responseHex = root.childText('challengeresponse');
        if (responseHex === '') {
            throw new ProtocolError('clientchallenge', 'challengeresponse 缺失');
        }
        const responseBytes = Codec.fromHex(responseHex);
        if (responseBytes.length !== 48) {
            throw new ProtocolError('clientchallenge', `challengeresponse 长度异常: ${responseBytes.length}`);
        }
        const plain = await CryptoBox.aesEcb(this.key16, responseBytes, false);
        this.serverResponse = plain.slice(0, 32);
        this.serverChallenge16 = plain.slice(32, 48);
    }
    /**
     * 阶段 3：serverchallengeresp（协议文档 §3.4）。
     * 校验 serverResponse 哈希与 pairingsecret 的 RSA 签名。
     */
    private async serverChallengeResp(): Promise<void> {
        this.clientSecret16 = RandomSource.bytes(16);
        const clientCertSig = this.identity.certSignature;
        const material = new Uint8Array(this.serverChallenge16.length + clientCertSig.length + this.clientSecret16.length);
        material.set(this.serverChallenge16, 0);
        material.set(clientCertSig, this.serverChallenge16.length);
        material.set(this.clientSecret16, this.serverChallenge16.length + clientCertSig.length);
        const plain = await CryptoBox.sha256(material);
        const encrypted = await CryptoBox.aesEcb(this.key16, plain, true);
        const query = `serverchallengeresp=${Codec.toHex(encrypted)}`;
        const root = await this.pairGet(query, PairingManager.STEP_TIMEOUT_MS, 'serverchallengeresp');
        NvHttp.checkPaired(root, 'serverchallengeresp');
        const secretHex = root.childText('pairingsecret');
        if (secretHex === '') {
            throw new ProtocolError('serverchallengeresp', 'pairingsecret 缺失');
        }
        const secretBytes = Codec.fromHex(secretHex);
        if (secretBytes.length <= 16) {
            throw new ProtocolError('serverchallengeresp', `pairingsecret 长度异常: ${secretBytes.length}`);
        }
        const serverSecret16 = secretBytes.slice(0, 16);
        const serverSign = secretBytes.slice(16);
        // 校验 1：SHA-256(randomChallenge ‖ signature(服务端证书) ‖ serverSecret) == serverResponse
        const serverCertSig = X509Der.extractCertificateParts(this.serverCertDer).signature;
        const verifyMaterial = new Uint8Array(this.randomChallenge16.length + serverCertSig.length + serverSecret16.length);
        verifyMaterial.set(this.randomChallenge16, 0);
        verifyMaterial.set(serverCertSig, this.randomChallenge16.length);
        verifyMaterial.set(serverSecret16, this.randomChallenge16.length + serverCertSig.length);
        const verifyDigest = await CryptoBox.sha256(verifyMaterial);
        // serverResponse 从阶段 2 的解密结果前 32 字节取回
        const storedServerResponse = this.serverResponse;
        for (let i = 0; i < 32; i++) {
            if (verifyDigest[i] !== storedServerResponse[i]) {
                throw new WrongPinError('PIN 校验失败：挑战哈希不匹配');
            }
        }
        // 校验 2：RSA-SHA256 验证 pairingsecret[16..] 对 serverSecret 的签名
        const pubKey = await CryptoBox.x509PublicKey(this.serverCertDer);
        const signOk = await CryptoBox.rsaVerifySha256(pubKey, serverSecret16, serverSign);
        if (!signOk) {
            throw new ProtocolError('serverchallengeresp', '主机 pairingsecret 签名验证失败');
        }
        hilog.info(DOMAIN, 'Pairing', 'phase3 verified');
    }
    /**
     * 阶段 4：clientpairingsecret（协议文档 §3.5）。
     */
    private async clientPairingSecret(): Promise<void> {
        const sign = await this.identity.signSha256(this.clientSecret16);
        const payload = new Uint8Array(this.clientSecret16.length + sign.length);
        payload.set(this.clientSecret16, 0);
        payload.set(sign, this.clientSecret16.length);
        const query = `clientpairingsecret=${Codec.toHex(payload)}`;
        const root = await this.pairGet(query, PairingManager.STEP_TIMEOUT_MS, 'clientpairingsecret');
        NvHttp.checkPaired(root, 'clientpairingsecret');
        hilog.info(DOMAIN, 'Pairing', 'phase4 done');
    }
    /**
     * 阶段 5：phrase=pairchallenge（HTTPS，协议文档 §3.6）。
     * 主机无条件返回 paired=1，仅验证固定证书后的 HTTPS 通道可用。
     */
    private async pairChallenge(): Promise<void> {
        const path = `/pair?${NvHttp.pairCommonQuery(this.identity)}&phrase=pairchallenge`;
        const res = await HttpsPinned.get(this.ip, PortMap.HTTPS, path, this.serverCertPem, this.identity.certPem, this.identity.keyPem, PairingManager.STEP_TIMEOUT_MS);
        const root = XmlLite.parse(res.body);
        NvHttp.checkStatus(root, 'pairchallenge');
        NvHttp.checkPaired(root, 'pairchallenge');
        hilog.info(DOMAIN, 'Pairing', 'phase5 done: paired over pinned HTTPS');
    }
}
/**
 * PEM 正文提取（避免循环依赖，直接内联实现）。
 */
class PemBody {
    static of(pem: string): string {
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
}
