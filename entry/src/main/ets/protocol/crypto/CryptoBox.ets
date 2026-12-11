import { cryptoFramework } from '@kit.CryptoArchitectureKit';
import { cert } from '@kit.DeviceCertificateKit';
import { hilog } from '@kit.PerformanceAnalysisKit';

const CRYPTO_DOMAIN: number = 0x0500;

/**
 * 协议错误：携带阶段标识，便于 UI 展示定位信息。
 */
export class ProtocolError extends Error {
  stage: string;

  constructor(stage: string, message: string) {
    super(`[${stage}] ${message}`);
    this.stage = stage;
    this.name = 'ProtocolError';
  }
}

/**
 * GCM 加密输出：密文 + 16 字节认证标签分离。
 */
export class GcmSealed {
  cipher: Uint8Array = new Uint8Array(0);
  tag: Uint8Array = new Uint8Array(0);
}

/**
 * cryptoFramework 封装：AES-ECB / AES-GCM / SHA-256 / RSA。
 * 全部对应协议文档 §11.4 的密钥与 IV 约定。
 */
export class CryptoBox {
  static async sha256(data: Uint8Array): Promise<Uint8Array> {
    const md = cryptoFramework.createMd('SHA256');
    await md.update({ data: data });
    const out = await md.digest();
    return out.data;
  }

  private static async aesKey(key16: Uint8Array): Promise<cryptoFramework.SymKey> {
    const gen = cryptoFramework.createSymKeyGenerator('AES128');
    return await gen.convertKey({ data: key16 });
  }

  /**
   * AES-128-ECB，无填充（协议文档 §3.9）。数据长度必须是 16 的倍数。
   */
  static async aesEcb(key16: Uint8Array, data: Uint8Array, encrypt: boolean): Promise<Uint8Array> {
    if (data.length === 0 || data.length % 16 !== 0) {
      throw new ProtocolError('aes-ecb', '数据长度必须是 16 的倍数');
    }
    const key = await CryptoBox.aesKey(key16);
    const cipher = cryptoFramework.createCipher('AES128|ECB|NoPadding');
    const mode = encrypt ? cryptoFramework.CryptoMode.ENCRYPT_MODE : cryptoFramework.CryptoMode.DECRYPT_MODE;
    await cipher.init(mode, key, null);
    const out = await cipher.doFinal({ data: data });
    return out.data;
  }

  /**
   * AES-128-GCM 加密（12 字节 IV）。返回分离的密文与 16 字节 tag。
   */
  static async aesGcmEncrypt(key16: Uint8Array, iv12: Uint8Array, plain: Uint8Array, aad: Uint8Array): Promise<GcmSealed> {
    const key = await CryptoBox.aesKey(key16);
    const cipher = cryptoFramework.createCipher('AES128|GCM|NoPadding');
    let tagOut: Uint8Array = new Uint8Array(0);
    let cipherOut: Uint8Array = new Uint8Array(0);
    let ok = false;
    const tagSpecs: Uint8Array[] = [new Uint8Array(16), new Uint8Array(0)];
    for (let attempt = 0; attempt < tagSpecs.length && !ok; attempt++) {
      const params: cryptoFramework.GcmParamsSpec = {
        algName: 'GcmParamsSpec',
        iv: { data: iv12 },
        aad: { data: aad },
        authTag: { data: tagSpecs[attempt] }
      };
      try {
        await cipher.init(cryptoFramework.CryptoMode.ENCRYPT_MODE, key, params);
        const out = await cipher.doFinal({ data: plain });
        if (out.data.length === plain.length + 16) {
          cipherOut = out.data.slice(0, plain.length);
          tagOut = out.data.slice(plain.length);
        } else if (out.data.length === plain.length) {
          cipherOut = out.data;
          tagOut = tagSpecs[0];
        } else {
          throw new ProtocolError('aes-gcm', `加密输出长度异常: ${out.data.length}`);
        }
        ok = true;
      } catch (e) {
        if (attempt === tagSpecs.length - 1) {
          throw new ProtocolError('aes-gcm', `GCM 加密失败: ${CryptoBox.errText(e)}`);
        }
      }
    }
    const sealed = new GcmSealed();
    sealed.cipher = cipherOut;
    sealed.tag = tagOut;
    return sealed;
  }

  /**
   * AES-128-GCM 解密。tag 校验失败抛出 ProtocolError。
   */
  static async aesGcmDecrypt(key16: Uint8Array, iv12: Uint8Array, cipherData: Uint8Array, tag16: Uint8Array,
    aad: Uint8Array): Promise<Uint8Array> {
    const key = await CryptoBox.aesKey(key16);
    const cipher = cryptoFramework.createCipher('AES128|GCM|NoPadding');
    const params: cryptoFramework.GcmParamsSpec = {
      algName: 'GcmParamsSpec',
      iv: { data: iv12 },
      aad: { data: aad },
      authTag: { data: tag16 }
    };
    try {
      await cipher.init(cryptoFramework.CryptoMode.DECRYPT_MODE, key, params);
      const out = await cipher.doFinal({ data: cipherData });
      return out.data;
    } catch (e) {
      throw new ProtocolError('aes-gcm', `GCM 解密/认证失败: ${CryptoBox.errText(e)}`);
    }
  }

  static async generateRsa4096(): Promise<cryptoFramework.KeyPair> {
    const gen = cryptoFramework.createAsyKeyGenerator('RSA4096');
    return await gen.generateKeyPair();
  }

  static async importRsa4096Private(priDer: Uint8Array): Promise<cryptoFramework.KeyPair> {
    const gen = cryptoFramework.createAsyKeyGenerator('RSA4096');
    return await gen.convertKey(null, { data: priDer });
  }

  static async rsaSignSha256(priKey: cryptoFramework.PriKey, data: Uint8Array): Promise<Uint8Array> {
    const sign = cryptoFramework.createSign('RSA4096|PKCS1|SHA256');
    await sign.init(priKey);
    const out = await sign.sign({ data: data });
    return out.data;
  }

  /**
   * RSA-SHA256 验签：规范串需匹配密钥长度，按候选顺序尝试。
   */
  static async rsaVerifySha256(pubKey: cryptoFramework.PubKey, data: Uint8Array, sig: Uint8Array): Promise<boolean> {
    const specs: string[] = [
      'RSA2048|PKCS1|SHA256',
      'RSA4096|PKCS1|SHA256',
      'RSA3072|PKCS1|SHA256',
      'RSA1024|PKCS1|SHA256'
    ];
    for (let i = 0; i < specs.length; i++) {
      try {
        const verifier = cryptoFramework.createVerify(specs[i]);
        await verifier.init(pubKey);
        const ok = await verifier.verify({ data: data }, { data: sig });
        hilog.info(CRYPTO_DOMAIN, 'CryptoBox', 'verify spec=%{public}s -> %{public}s', specs[i], `${ok}`);
        if (ok) {
          return true;
        }
      } catch (e) {
        hilog.warn(CRYPTO_DOMAIN, 'CryptoBox', 'verify spec=%{public}s err: %{public}s', specs[i],
          CryptoBox.errText(e));
        continue;
      }
    }
    return false;
  }

  static async x509PublicKey(certDer: Uint8Array): Promise<cryptoFramework.PubKey> {
    const blob: cert.EncodingBlob = {
      data: certDer,
      encodingFormat: cert.EncodingFormat.FORMAT_DER
    };
    const x509 = await cert.createX509Cert(blob);
    // DeviceCertificateKit 返回的 PubKey 不能直接用于 cryptoFramework.Verify.init，
    // 需取出 SPKI 编码后经 AsyKeyGenerator.convertPubKey 重建原生公钥。
    const spki = x509.getPublicKey().getEncoded().data;
    const keySpecs: string[] = ['RSA2048', 'RSA3072', 'RSA4096', 'RSA1024'];
    let lastErr: string = '';
    for (let i = 0; i < keySpecs.length; i++) {
      try {
        const gen = cryptoFramework.createAsyKeyGenerator(keySpecs[i]);
        const pair = await gen.convertKey({ data: spki }, null);
        return pair.pubKey;
      } catch (e) {
        lastErr = `${keySpecs[i]}: ${CryptoBox.errText(e)}`;
      }
    }
    throw new ProtocolError('x509-public-key', `公钥导入失败 (${lastErr})`);
  }

  /**
   * Key.getEncoded() 同步返回 DataBlob。
   */
  static keyEncoded(key: cryptoFramework.Key): Uint8Array {
    return key.getEncoded().data;
  }

  static errText(e: Object): string {
    const msg = `${e}`;
    return msg === '[object Object]' ? '未知错误' : msg;
  }
}
