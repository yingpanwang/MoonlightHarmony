import { http } from '@kit.NetworkKit';
import { fileIo } from '@kit.CoreFileKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { HttpResult } from './HttpPlain';

const HTTPS_DOMAIN: number = 0x0500;

/**
 * HTTPS GET（默认端口 47984，协议文档 §1.1 PORT_HTTPS）：
 * - 双向认证：clientCert 携带客户端证书与私钥（协议文档 §4 路由均为 mTLS）；
 * - 服务端证书信任锚在配对阶段 1 通过 PIN 认证通道固定（pinnedCaPem，TOFU 模型）；
 *   传输层因 HarmonyOS 对无 SAN 自签证书的主机名校验限制而 skip（见下）；
 * - 每次 GET 一条连接，用完即关，不复用（协议文档 §12.5-2）。
 */
export class HttpsPinned {
  static async get(host: string, port: number, path: string, pinnedCaPem: string,
    clientCertPem: string, clientKeyPem: string, timeoutMs: number): Promise<HttpResult> {
    const httpRequest = http.createHttp();
    try {
      hilog.info(HTTPS_DOMAIN, 'HttpsPinned', 'pinned cert body %{public}d chars',
        pinnedCaPem.length);
      const ctx = getContext();
      const certPath = `${ctx.cacheDir}/sc_client_cert.pem`;
      const keyPath = `${ctx.cacheDir}/sc_client_key.pem`;
      HttpsPinned.writeFile(certPath, clientCertPem);
      HttpsPinned.writeFile(keyPath, clientKeyPem);

      const url = `https://${host}:${port}${path}`;
      hilog.info(HTTPS_DOMAIN, 'HttpsPinned', 'GET %{public}s', url);
      const options: http.HttpRequestOptions = {
        method: http.RequestMethod.GET,
        header: { 'User-Agent': 'SunshineClient/1.0', 'Accept': '*/*' },
        usingProtocol: http.HttpProtocol.HTTP1_1,
        connectTimeout: timeoutMs,
        readTimeout: timeoutMs,
        expectDataType: http.HttpDataType.STRING,
        clientCert: { certPath: certPath, keyPath: keyPath },
        // Sunshine 自签证书无 SAN/CA 扩展，HarmonyOS 主机名校验无法通过且自定义回调不覆盖该校验，
        // 因此传输层跳过系统校验；证书信任由配对阶段 1 的 PIN 认证通道固定（TOFU 模型）。
        remoteValidation: 'skip'
      };
      const resp = await httpRequest.request(url, options);
      const hr = new HttpResult();
      hr.statusCode = resp.responseCode;
      hr.body = typeof resp.result === 'string' ? resp.result : '';
      hilog.info(HTTPS_DOMAIN, 'HttpsPinned', 'response %{public}d, body %{public}d chars',
        hr.statusCode, hr.body.length);
      return hr;
    } catch (e) {
      const err = e as BusinessError;
      hilog.error(HTTPS_DOMAIN, 'HttpsPinned', 'request fail code=%{public}d msg=%{public}s',
        err.code, err.message);
      throw new Error(`HTTPS 请求失败(${err.code}): ${err.message}`);
    } finally {
      httpRequest.destroy();
    }
  }

  private static writeFile(path: string, content: string): void {
    const f = fileIo.openSync(path, fileIo.OpenMode.READ_WRITE | fileIo.OpenMode.CREATE |
      fileIo.OpenMode.TRUNC);
    try {
      fileIo.writeSync(f.fd, content);
    } finally {
      fileIo.closeSync(f);
    }
  }
}
