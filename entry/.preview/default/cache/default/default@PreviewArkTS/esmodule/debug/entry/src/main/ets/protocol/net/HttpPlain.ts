import http from "@ohos:net.http";
/**
 * HTTP 响应。
 */
export class HttpResult {
    statusCode: number = 0;
    body: string = '';
}
/**
 * 明文 HTTP GET（默认端口 47989，协议文档 §1.1 PORT_HTTP）。
 * Sunshine 每响应一条连接，故每次请求独立、不复用。
 */
export class HttpPlain {
    static async get(host: string, port: number, path: string, timeoutMs: number): Promise<HttpResult> {
        const client = http.createHttp();
        try {
            const url = `http://${host}:${port}${path}`;
            const resp = await client.request(url, {
                method: http.RequestMethod.GET,
                expectDataType: http.HttpDataType.STRING,
                connectTimeout: timeoutMs,
                readTimeout: timeoutMs,
                header: {
                    'Accept': '*/*',
                    'Connection': 'close'
                }
            });
            const result = resp.result;
            let body = '';
            if (typeof result === 'string') {
                body = result;
            }
            const hr = new HttpResult();
            hr.statusCode = resp.responseCode;
            hr.body = body;
            return hr;
        }
        finally {
            client.destroy();
        }
    }
}
