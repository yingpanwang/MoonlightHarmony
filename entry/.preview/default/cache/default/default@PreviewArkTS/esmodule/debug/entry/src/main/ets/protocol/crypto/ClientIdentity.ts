import preferences from "@ohos:data.preferences";
import type common from "@ohos:app.ability.common";
import deviceInfo from "@ohos:deviceInfo";
import hilog from "@ohos:hilog";
import type cryptoFramework from "@ohos:security.cryptoFramework";
import { DerWriter, X509Der } from "@normalized:N&&&entry/src/main/ets/protocol/util/Der&";
import type { CertificateParts } from "@normalized:N&&&entry/src/main/ets/protocol/util/Der&";
import { CryptoBox, ProtocolError } from "@normalized:N&&&entry/src/main/ets/protocol/crypto/CryptoBox&";
import { RandomSource, Pem, Codec } from "@normalized:N&&&entry/src/main/ets/protocol/util/Bytes&";
const DOMAIN: number = 0x0500;
/**
 * 客户端身份：稳定的 uniqueid + RSA4096 密钥对 + 自签名 X.509 证书
 * （CN=NVIDIA GameStream Client，协议文档 §3.8）。
 * 首次生成后持久化到 preferences，之后按存储恢复。
 */
export class ClientIdentity {
    uniqueId: string = '';
    deviceName: string = 'HarmonyOS Client';
    certPem: string = '';
    keyPem: string = '';
    certDer: Uint8Array = new Uint8Array(0);
    certSignature: Uint8Array = new Uint8Array(0);
    private priKey: cryptoFramework.PriKey | null = null;
    static async loadOrCreate(context: common.Context): Promise<ClientIdentity> {
        const store = await preferences.getPreferences(context, 'sunshine_client');
        const id = new ClientIdentity();
        id.deviceName = deviceInfo.productModel !== '' ? deviceInfo.productModel : 'HarmonyOS Client';
        const uidRaw = await store.get('client_uniqueid', '');
        let uid = typeof uidRaw === 'string' ? uidRaw : '';
        if (uid === '') {
            uid = Codec.toHex(RandomSource.bytes(8));
            await store.put('client_uniqueid', uid);
            await store.flush();
        }
        id.uniqueId = uid;
        const savedCertRaw = await store.get('client_cert_pem', '');
        const savedKeyRaw = await store.get('client_key_pem', '');
        const savedCert = typeof savedCertRaw === 'string' ? savedCertRaw : '';
        const savedKey = typeof savedKeyRaw === 'string' ? savedKeyRaw : '';
        if (savedCert !== '' && savedKey !== '') {
            id.certPem = savedCert;
            id.keyPem = savedKey;
            id.certDer = Pem.certPemToDer(savedCert);
            const parts: CertificateParts = X509Der.extractCertificateParts(id.certDer);
            id.certSignature = parts.signature;
            const keyPair = await CryptoBox.importRsa4096Private(Pem.keyPemToDer(savedKey));
            id.priKey = keyPair.priKey;
            hilog.info(DOMAIN, 'ClientIdentity', 'identity restored, uid=%{public}s', uid);
            return id;
        }
        hilog.info(DOMAIN, 'ClientIdentity', 'generating new identity (RSA4096)...');
        const keyPair = await CryptoBox.generateRsa4096();
        const pubDer = CryptoBox.keyEncoded(keyPair.pubKey);
        const priDer = CryptoBox.keyEncoded(keyPair.priKey);
        const serial = RandomSource.bytes(16);
        serial[0] = serial[0] & 0x7F;
        const sigAlg = DerWriter.sequence([
            DerWriter.oid('1.2.840.113549.1.1.11'),
            DerWriter.nullValue()
        ]);
        const name = DerWriter.sequence([
            DerWriter.set([
                DerWriter.sequence([
                    DerWriter.oid('2.5.4.3'),
                    DerWriter.utf8String('NVIDIA GameStream Client')
                ])
            ])
        ]);
        const validity = DerWriter.sequence([
            DerWriter.utcTime('260101000000Z'),
            DerWriter.utcTime('460101000000Z')
        ]);
        const tbs = DerWriter.sequence([
            DerWriter.contextExplicit(0, DerWriter.integer(new Uint8Array([2]))),
            DerWriter.integer(serial),
            sigAlg,
            name,
            validity,
            name,
            pubDer
        ]);
        const sig = await CryptoBox.rsaSignSha256(keyPair.priKey, tbs);
        const certDer = DerWriter.sequence([tbs, sigAlg, DerWriter.bitString(sig)]);
        id.certDer = certDer;
        id.certPem = Pem.derToCertPem(certDer);
        id.keyPem = Pem.derToKeyPem(priDer);
        id.certSignature = sig;
        id.priKey = keyPair.priKey;
        await store.put('client_cert_pem', id.certPem);
        await store.put('client_key_pem', id.keyPem);
        await store.flush();
        hilog.info(DOMAIN, 'ClientIdentity', 'identity generated, uid=%{public}s', uid);
        return id;
    }
    async signSha256(data: Uint8Array): Promise<Uint8Array> {
        if (this.priKey === null) {
            throw new ProtocolError('identity', '客户端私钥未加载');
        }
        return await CryptoBox.rsaSignSha256(this.priKey, data);
    }
}
