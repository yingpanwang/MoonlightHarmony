# SunshineClient 实战经验总结：Moonlight 兼容客户端在 HarmonyOS 上的 M1–M4 全链路打通

> 项目：`E:\dev\harmony_workspace\SunshineClient`（HarmonyOS 7.0.1 / API 26.0.1，纯 ArkTS）
> 目标主机：Sunshine 2026.914.233613（Windows，局域网 `192.168.1.103`）
> 验证日期：2026-12-11
> 结论：**M1 发现 → M2 五阶段配对 → M3 应用列表 → M4 /launch + RTSP 七步握手 + SS_PING 全链路实机验证通过**

---

## 1. 最终验证结果（实测证据）

### 1.1 客户端日志（hilog domain 0x0500）

```
HttpsPinned: response 200, body 88 chars          ← /cancel
HttpsPinned: response 200, body 154 chars         ← /launch
NvHttp: launch ok, sessionUrl0=rtspenc://192.168.1.103:48010
RtspSession: send enc seq=1 plain=108: OPTIONS ...
RtspSession: recv enc seq=1 len=28: RTSP/1.0 200 OK
RtspSession: send enc seq=2 plain=186: DESCRIBE ...
RtspSession: recv enc seq=2 len=394: RTSP/1.0 200 OK
RtspSession: describe ok: encSupported=5 encRequested=1
RtspSession: recv enc seq=3 len=131: RTSP/1.0 200 OK   ← SETUP audio
RtspSession: recv enc seq=4 len=131: RTSP/1.0 200 OK   ← SETUP video
RtspSession: recv enc seq=5 len=125: RTSP/1.0 200 OK   ← SETUP control
RtspSession: recv enc seq=6 len=28:  RTSP/1.0 200 OK   ← ANNOUNCE
RtspSession: recv enc seq=7 len=28:  RTSP/1.0 200 OK   ← PLAY
RtspSession: handshake done: video=47998 audio=48000 control=47999 connectData=1042413065
```

### 1.2 会话页 UI

```
握手完成，SS_PING 保持中
会话进行中：视频 47998 / 音频 48000 / 控制 47999，ConnectData=1042413065
SS_PING 已发送：70 组（视频+音频各 1 个/组，每 500ms）
```

### 1.3 服务端状态

- `D:\Sunshine\config\sunshine_state.json` 中仅 **1 条** 本客户端证书记录（name=HarmonyOS）
- 服务端日志 `Executing [Desktop]`，会话建立成功

---

## 2. 四个关键坑（按踩坑顺序）

### 坑 1：阶段 5 HTTPS mTLS 永远超时（TLSSocket 路线彻底不可行）

**现象**
- 阶段 1–4 全部通过（`verify spec=RSA2048|PKCS1|SHA256 -> true`），阶段 5 稳定失败：
  - 早期 `HTTPS 连接失败: No bind socket`
  - 补 `tls.bind()` 后变成 `HTTPS 请求超时（30000ms）`
- 诊断探针证明：连公网 HTTPS 都报 `2303501: SSL is null`；`on('connect')` 事件**从不触发**，5s 后备 `send` 报 `2303505 TLS 系统调用错误`

**根因**
1. `connect()` 的 Promise resolve **不代表 TLS 握手完成**，握手在后台进行；此时 send 的数据被丢弃或报 SSL null
2. Sunshine 证书由 `gen_creds("Sunshine Gamestream Host", 2048)` 生成：**仅 CN，无 SAN / basicConstraints / keyUsage**。HarmonyOS TLS 栈对 `192.168.1.103` 做主机名校验必然失败，且失败**静默**（不触发 error/close/connect 事件），只能等外层定时器
3. `@ohos.net.http` 的 `remoteValidation` 自定义校验回调（API 26）虽被调用且返回 true，**但不覆盖主机名校验**，仍报 `2300060 Invalid SSL peer certificate`

**决定性实验**（启动探针，四种选项直连 47984 `/serverinfo`）

| 变体 | 结果 |
|---|---|
| `caData` + 自定义回调 | FAIL 2300060 |
| 仅自定义回调 | FAIL 2300060 |
| **`remoteValidation: 'skip'`** | **OK 200，返回 XML** |
| `caData` 系统校验 | FAIL（主机名校验导致握手中断） |

**修复**（`entry/src/main/ets/protocol/net/HttpsPinned.ets`）
- 弃用 `socket.TLSSocket`，改用 `http.createHttp().request()`
- 客户端证书写入沙箱：`${ctx.cacheDir}/sc_client_cert.pem` / `sc_client_key.pem`，通过 `clientCert: { certPath, keyPath }` 双向认证
- `remoteValidation: 'skip'` 跳过系统证书校验（信任锚由配对阶段 1 经 PIN 认证通道固定的 `pinnedCaPem` 承担，等价 Moonlight 的 TOFU 模型）
- 关键 API 事实：`HttpRequestOptions.caData`（API20，PEM 内容 ≤8000B 单证书）、`ClientCert` 只接受**文件路径**、`getContext()` 可无参调用

**遗留风险**：传输层不再校验服务端证书；如需强化，可在应用层比对各接口返回的服务端指纹（后续迭代项）。

---

### 坑 2：配对第 2 次起必然失败 —— Sunshine 重复证书记录 bug

**现象**
- 每次配对都成功走到阶段 4，阶段 5 被拒；Sunshine 日志：`SSL Verification error :: Client certificate identity is not enabled`
- `sunshine_state.json` 中累积多条**证书完全相同**的记录（名字五花八门：`harmony22`、`ww`、`qc`、`wyp`、`HarmonyOS`）

**根因**
- Sunshine Web UI 的 PIN 页面要求输入 **PIN 码 + 设备名称**，设备名称即记录 `name`，因此每次配对名字不同，但**客户端证书相同**
- 安装版 2026.914 每次 `add_authorized_client` 直接 append（master 有 `erase_if` 去重，安装版没有）
- `is_client_enabled` 遍历 `named_devices`，X509 匹配后**遇到第二条匹配记录或 disabled 即返回 false**
- 因此：**同证书只要在列表里已存在记录，本次配对的阶段 5 必失败**（阶段 4 先追加，阶段 5 立即检查）

**修复**
- 新增 `.ui-debug/dedupe-devices.js`：按 `cert` 内容做去重/清空
  - 当前策略：删除所有 **DER > 1000B**（本客户端 RSA4096）的记录，保留 Moonlight 的 RSA2048 记录
- `.ui-debug/clean-harmony.ps1`（UAC 提权）：停服务 → 备份 `sunshine_state.json.bak` → node 清理 → 启服务
- **操作规则：每次配对前必须先跑一次 `clean-harmony.ps1`**（配对成功后正好剩 1 条）
- `SessionPage.start()` 在 `/launch` 前追加 `NvHttp.cancel()`，保证重试幂等

**踩过的坑中坑**
- PS5.1 `ConvertTo-Json` 会写 BOM、单元素数组会退化为对象 → 改用 Node 处理 JSON
- `Start-Process -Verb RunAs -Wait` 在用户未点 UAC 时整条命令阻塞超时 → 改为不 `-Wait` + 轮询状态文件

---

### 坑 3：RTSP DESCRIBE 超时 —— Sunshine 每处理一条消息就 shutdown 连接

**现象**
- OPTIONS 200 正常；DESCRIBE 发出后服务端**无任何响应**，客户端 15s 超时
- 服务端无 SSL/RTSP 错误日志

**根因（Sunshine `src/rtsp.cpp`）**

```cpp
void handle_msg(tcp::socket &sock, launch_session_t &session, msg_t &&req) {
  if (auto func = _map_cmd_cb.find(req->message.request.command); func != std::end(_map_cmd_cb)) {
    func->second(this, sock, session, std::move(req));
  } else {
    cmd_not_found(sock, session, std::move(req));
  }
  boost::system::error_code ec;
  sock.shutdown(shutdown_both, ec);   // ← 每条消息后关闭连接
}
```

- **每个 RTSP 请求必须使用新的 TCP 连接**（moonlight-common-c 内部就是每次请求重连）
- 我们在一条连接上连发消息，DESCRIBE 写入了已被服务端 shutdown 的 socket
- `launch_event.view(0s)` 不消费会话，所以重连后仍能拿到同一 `launch_session`

**修复**（`entry/src/main/ets/protocol/rtsp/RtspSession.ets`）
```ts
private async transact(request: string): Promise<RtspResponse> {
  if (this.tcp === null) {
    await this.connect(this.rtspPort);
  }
  await this.send(request);
  const resp = await this.receive();
  await this.closeConnection();   // 一请求一连接
  return resp;
}
```
- `closeConnection()` 清理监听器、`chunks`、`pending`，并唤醒挂起的 chunkResolver
- **GCM 序号跨连接保持递增**（`sendSeq`/`recvSeq` 是成员变量，不随连接重置）
- IV 规则（已验证）：`iv[0..3] = seq 小端`，`iv[10] = 'C'(客户端发送)/'H'(主机发送)`，`iv[11] = 'R'`
- 帧格式（已验证）：`len(4BE, 高位置1) | seq(4BE) | tag(16) | ciphertext(len)`，`len` 不含 tag

---

### 坑 4：ANNOUNCE 返回 400 BAD REQUEST

**现象**
- SETUP ×3 全 200，ANNOUNCE 2000 字节级 SDP 提交后返回 `400 BAD REQUEST`

**根因（Sunshine `src/rtsp.cpp` `cmd_announce`）**
- SDP 属性通过 `args.at("...")` 读取，**无默认值**的字段缺失会抛 `std::out_of_range` → 400
- 默认值齐全的字段：`encoderCscMode`、`bitStreamFormat`、`dynamicRangeMode`、`packetDuration`、`useReliableUdp`、`fec.minRequiredFecPackets`、`x-nv-general.featureFlags`、`x-ml-general.featureFlags`、`qosTrafficType`、`aqos.qosTrafficType`、`configuredBitrateKbps`、`encryptionEnabled`、`chromaSamplingType`、`intraRefresh`、`clientRefreshRateX100`
- **必须显式提供**且我们缺失的字段：`x-nv-audio.surround.AudioQuality`

**修复**
```ts
RtspSession.attr(out, 'x-nv-audio.surround.AudioQuality', '1');
```
- 同时确认 SDP 属性行格式必须为 `a=name:value `（**值后有一个空格 + CRLF**），Sunshine 会裁掉尾随空格

---

## 3. 协议要点速查（已实测验证）

| 环节 | 结论 |
|---|---|
| 端口 | HTTP 47989 / HTTPS 47984 / RTSP 48010 / 视频 47998 / 音频 48000 / 控制 47999 |
| 配对签名 | 主机 `pairingsecret` 签名语义 = **RSA PKCS1 + SHA256 直接对 secret16 签名**（PC 复现排除 PSS/SHA1 组合） |
| 阶段 3 验签 | HarmonyOS `cryptoFramework.Verify.init` 不接受 DeviceCertificateKit 的 `getPublicKey()` 对象；需 `getEncoded()` 得 SPKI DER → `createAsyKeyGenerator('RSA2048').convertKey({data: spki}, null)` 重建原生公钥 |
| mTLS | 所有 `/serverinfo`、`/applist`、`/launch`、`/cancel`、`/pair?phrase=pairchallenge` 均要求客户端证书 |
| `/launch` 参数 | `mode=1280x720x60`、`rikey=<32hex>`、`rikeyid=<int32>`（注意为 **有符号** 值，如 `-1331892116`） |
| `/launch` 响应 | `sessionUrl0=rtspenc://ip:48010` 表示控制流加密（SS_ENC_CONTROL_V2） |
| DESCRIBE 响应 | `a=x-ss-general.encryptionSupported:5`、`encryptionRequested:1`；客户端置 `encryptionEnabled=0x1` |
| SETUP | 三个 stream：`audio/0/0`、`video/0/0`、`control/13/0`；控制流响应头含 `X-SS-Connect-Data` |
| ANNOUNCE | 必须含 `x-nv-audio.surround.AudioQuality`；属性尾随空格 |
| SS_PING | `payload(16B) + seq(4B BE)`，500ms 一组，视频+音频端口各发一份 |
| 连接模型 | **一请求一连接**（服务端每条消息后 shutdown） |

---

## 4. 标准操作手册（每次验证照此执行）

### 4.1 首次/重新部署

```powershell
devecocli build                      # 必须成功
devecocli run --skip-build --device 127.0.0.1:15155
```

### 4.2 配对（必须严格按序）

1. 关闭旧会话：应用内点「结束会话」，或忽略——应用启动时会自动 `/cancel`
2. **清理重复记录（UAC 确认）**：
   ```powershell
   Start-Process powershell -Verb RunAs -ArgumentList '-ExecutionPolicy','Bypass','-File','E:\dev\harmony_workspace\SunshineClient\.ui-debug\clean-harmony.ps1'
   ```
   确认 `sunshine_state.json` 中本客户端记录为 **0 条**
3. 服务重启后，**在 Edge 刷新** `https://localhost:47990/pin`
4. 应用内：主机卡片「配对」→ 输入 PIN `1234` → 「开始配对」
5. Edge PIN 页面：PIN 码 `1234`，设备名称 `HarmonyOS`，提交
6. 预期：阶段 5 通过，自动跳转应用列表；`sunshine_state.json` 恰好留 1 条记录
7. **配对成功后不要再配对**（会追加第 2 条记录导致后续 HTTPS 全部被拒）

### 4.3 调试日志

```powershell
# 清空并抓取应用日志
hdc -t 127.0.0.1:15155 shell hilog -r
hdc -t 127.0.0.1:15155 shell "hilog -x | grep -E 'A00500' | tail -30"

# 服务端日志
Get-Content "D:\Sunshine\config\sunshine.log" -Tail 30
```

### 4.4 模拟器

```powershell
# 启动（hdcPort 限 [10000,16555]）
Start-Process "E:\DevEco Studio\tools\emulator\Emulator.exe" -ArgumentList '-start','"Mate 90 Pro"','-hdcPort','15155'
hdc tconn 127.0.0.1:15155

# 检查是否运行
& "E:\DevEco Studio\tools\emulator\Emulator.exe" -list -details   # 看 isRunning
```

### 4.5 UI 自动化（模拟器无 verify_ui 时的替代方案）

```powershell
hdc -t 127.0.0.1:15155 shell uitest uiInput click <x> <y>
hdc -t 127.0.0.1:15155 shell uitest uiInput inputText <x> <y> "1234"
hdc -t 127.0.0.1:15155 shell uitest dumpLayout -p /data/local/tmp/x.json
hdc -t 127.0.0.1:15155 file recv /data/local/tmp/x.json ".ui-debug\x.json"
node .ui-debug\parse2.js .ui-debug\x.json
```

常用坐标（Mate 90 Pro 1280×2832）：
- 首页「配对/应用列表」按钮：`(848, 637)`（列表仅 1 台主机时）/ `(802, 637)`（已配对态）
- 配对页：PIN 输入框 `(640, 573)`，「开始配对」`(640, 762)`
- 应用列表：「启动串流」`(1090, 596)`（第一项）

---

## 5. 排查方法论沉淀

1. **先隔离层次**：PC 侧脚本复现协议（排除服务器/文档问题）→ 客户端逐阶段 hilog → 服务端日志 → 上游源码比对
2. **不要相信"成功"的日志**：`connect ok` / `send ok` 不代表数据真的送达；必须用**服务端日志 + 明文/加密帧日志**双向印证
3. **构造最小对照实验**：启动探针用 4 种 TLS 配置直连同一 URL，一次性锁定 `skip` 唯一可行
4. **怀疑"语义"而非"网络"**：30s 超时看着像丢包，实际是握手静默失败；DESCRIBE 超时看着像编码问题，实际是**一请求一连接**的连接模型
5. **一定读上游源码**：`handle_msg` 的 `shutdown`、`cmd_announce` 的 `args.at` 这类细节只能从源码得到
6. **抓包/日志分步打点**：在 send/recv 每帧打 `seq/len/首行`，是定位加密协议问题的最快手段

---

## 6. 已知限制与后续迭代

| 项 | 说明 |
|---|---|
| 传输层证书校验 | 现为 `remoteValidation:'skip'`（TOFU 模型）；可加应用层指纹校验强化 |
| 协议范围 | 仅 M1–M4；控制流（ENet/SS_ENC_CONTROL_V2 解密）、视频/音频数据面未实现 |
| 重复配对 | 每次配对前必须跑 `clean-harmony.ps1`；后续可在客户端实现「先 unpair 再配」（需持久化 uuid，`/unpair` 按 uuid 删除） |
| `base64Decode` padding | `Bytes.ets` 主循环会吞掉 `=` 组，末尾恒多 1–2 个垃圾字节；当前 X509/RSA 解析容忍，属定时炸弹 |
| 客户端证书 | RSA4096（Moonlight 用 2048），`clientcert` 参数约 4.7KB；有效期硬编码 2026–2046 |
| 响应解析 | `HttpsPinned` 已改用 http 模块处理 chunked/长度；`HttpPlain` 仍只按 Content-Length/连接关闭 |
| 模拟器稳定性 | 大网络操作期间崩溃过 2 次；崩溃后需重启模拟器（冷启动保留应用数据） |
| 日志噪音 | `RtspSession` 每帧收发均有 info 日志，上线前可按级别收敛 |

---

## 7. 关键文件索引

| 文件 | 作用 |
|---|---|
| `entry/src/main/ets/protocol/net/HttpsPinned.ets` | **mTLS + skip 校验 + 客户端证书落盘** |
| `entry/src/main/ets/protocol/rtsp/RtspSession.ets` | RTSP 七步握手、GCM 帧、一请求一连接、SS_PING |
| `entry/src/main/ets/protocol/pairing/PairingManager.ets` | 五阶段配对状态机 |
| `entry/src/main/ets/protocol/crypto/CryptoBox.ets` | AES-ECB / GCM / SHA256 / RSA 验签（SPKI 重建公钥） |
| `entry/src/main/ets/protocol/crypto/ClientIdentity.ets` | RSA4096 自签证书生成与持久化 |
| `entry/src/main/ets/protocol/api/NvHttp.ets` | 端口表、状态码校验、`/launch`、`/cancel`、`pairCommonQuery` |
| `entry/src/main/ets/pages/SessionPage.ets` | 会话页：cancel → launch → RTSP → ping 展示 |
| `.ui-debug/dedupe-devices.js` | Sunshine 设备记录清理（按 DER 大小判定本客户端证书） |
| `.ui-debug/clean-harmony.ps1` | UAC 清理脚本（停服务→备份→去重→启服务） |
| `.ui-debug/parse2.js` | ArkUI 布局 dump 解析（text/id/bounds） |
| `D:\Sunshine\config\sunshine_state.json` | 服务端已授权设备（重要：配对后应仅 1 条） |
| `D:\Sunshine\config\sunshine.log` | 服务端日志（`Client certificate identity is not enabled` 等） |

---

## 8. 上游源码关键依据

- `nvhttp.cpp`：`is_client_enabled`（重复证书即 false）、`add_authorized_client`（安装版无去重）、`/cancel`、`pairchallenge` 的 mTLS 校验
- `rtsp.cpp`：`handle_msg` 的 `shutdown`（一请求一连接）、`cmd_describe`、`cmd_announce` 的 `args.at` 必需字段、`encrypted_rtsp_header_t` 帧布局、`rtsp_iv_counter` IV 构造
- `rtsp.h`：`typeAndLength(4BE, MSB=加密标志) | sequenceNumber(4BE) | tag(16) | ciphertext`
- `crypto.cpp`：`gen_creds`（仅 CN、无 SAN、RSA2048）、`sign256` / `verify256`
