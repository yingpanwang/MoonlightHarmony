import { ClientIdentity } from '../protocol/crypto/ClientIdentity';
import { NvHttp } from '../protocol/api/NvHttp';
import { RtspSession, RtspConfig } from '../protocol/rtsp/RtspSession';
import { HostStore } from '../viewmodel/HostStore';
import { RandomSource, Codec } from '../protocol/util/Bytes';
import { RtspStep, SessionParams, HostRecord } from '../model/Models';

/**
 * 会话页（M3 + M4）：/launch 启动应用，随后完成 RTSP 七步握手与 SS_PING。
 */
@Component
export struct SessionPage {
  pathStack: NavPathStack = new NavPathStack();
  @State address: string = '';
  @State appId: number = 0;
  @State title: string = '';
  @State step: RtspStep = RtspStep.IDLE;
  @State status: string = '准备启动';
  @State error: string = '';
  @State running: boolean = false;
  @State pingCount: number = 0;
  private started: boolean = false;
  private session: RtspSession | null = null;
  private host: HostRecord | null = null;
  private pingTimer: number = -1;

  stepLabel(): string {
    switch (this.step) {
      case RtspStep.IDLE:
        return '待启动';
      case RtspStep.OPTIONS:
        return 'RTSP 1/7：OPTIONS';
      case RtspStep.DESCRIBE:
        return 'RTSP 2/7：DESCRIBE（SDP 协商）';
      case RtspStep.SETUP_AUDIO:
        return 'RTSP 3/7：SETUP 音频通道';
      case RtspStep.SETUP_VIDEO:
        return 'RTSP 4/7：SETUP 视频通道';
      case RtspStep.SETUP_CONTROL:
        return 'RTSP 5/7：SETUP 控制通道';
      case RtspStep.ANNOUNCE:
        return 'RTSP 6/7：ANNOUNCE（客户端 SDP）';
      case RtspStep.PLAY:
        return 'RTSP 7/7：PLAY';
      case RtspStep.PINGING:
        return '握手完成，SS_PING 保持中';
      default:
        return '';
    }
  }

  async start(): Promise<void> {
    this.started = true;
    try {
      const ctx = getContext(this);
      const identity = await ClientIdentity.loadOrCreate(ctx);
      const host = await HostStore.findByAddress(ctx, this.address);
      if (host === null) {
        this.error = '主机不存在';
        return;
      }
      this.host = host;
      const rikey = RandomSource.bytes(16);
      const rikeyid = NvHttp.riKeyIdString(rikey);
      // 结束主机側可能残留的旧会话，避免 /launch 返回 400
      try {
        await NvHttp.cancel(host, identity);
      } catch (e) {
      }
      this.status = `正在启动应用「${this.title}」（/launch）…`;
      const launchRes = await NvHttp.launch(host, identity, this.appId,
        Codec.toHex(rikey), rikeyid, 1280, 720, 60);

      const cfg = new RtspConfig();
      cfg.host = host.address;
      cfg.sessionUrl = launchRes.sessionUrl0;
      cfg.rikey = rikey;
      cfg.rikeyid = rikeyid;
      cfg.width = 1280;
      cfg.height = 720;
      cfg.fps = 60;
      const session = new RtspSession(cfg);
      this.session = session;
      const result = await session.handshake((s: RtspStep) => {
        this.step = s;
      });
      this.running = true;
      this.status = `会话进行中：视频 ${result.videoPort} / 音频 ${result.audioPort} / 控制 ${result.controlPort}` +
        `，ConnectData=${result.connectData === '' ? '无' : result.connectData}`;
      this.pingTimer = setInterval(() => {
        this.pingCount = session.pingSent();
      }, 1000);
    } catch (e) {
      this.error = `会话失败: ${(e as Error).message}`;
      await this.cleanup();
    }
  }

  async cleanup(): Promise<void> {
    this.running = false;
    if (this.pingTimer >= 0) {
      clearInterval(this.pingTimer);
      this.pingTimer = -1;
    }
    if (this.session !== null) {
      const s = this.session;
      this.session = null;
      await s.stop();
    }
  }

  async stopSession(): Promise<void> {
    this.status = '正在结束会话…';
    await this.cleanup();
    if (this.host !== null) {
      try {
        const ctx = getContext(this);
        const identity = await ClientIdentity.loadOrCreate(ctx);
        await NvHttp.cancel(this.host, identity);
        this.status = '会话已结束（主机应用已停止）';
      } catch (e) {
        this.status = `会话已结束（/cancel 失败: ${(e as Error).message}）`;
      }
    } else {
      this.status = '会话已结束';
    }
  }

  aboutToDisappear(): void {
    if (this.pingTimer >= 0) {
      clearInterval(this.pingTimer);
      this.pingTimer = -1;
    }
    if (this.session !== null) {
      const s = this.session;
      this.session = null;
      s.stop().catch(() => {
      });
    }
  }

  build() {
    NavDestination() {
      Column({ space: 14 }) {
        Text(`${this.title}（ID ${this.appId}）`)
          .fontSize(17)
          .fontWeight(FontWeight.Bold)
          .alignSelf(ItemAlign.Start)
        Text(this.stepLabel())
          .fontSize(14)
          .fontColor(this.step === RtspStep.PINGING ? '#27AE60' : '#333333')
          .alignSelf(ItemAlign.Start)
        Text(this.status)
          .fontSize(13)
          .fontColor('#555555')
          .alignSelf(ItemAlign.Start)
        if (this.running) {
          Text(`SS_PING 已发送：${this.pingCount} 组（视频+音频各 1 个/组，每 500ms）`)
            .fontSize(13)
            .fontColor('#27AE60')
            .alignSelf(ItemAlign.Start)
        }
        if (this.error !== '') {
          Text(this.error)
            .fontSize(13)
            .fontColor('#E74C3C')
            .alignSelf(ItemAlign.Start)
        }
        Button(this.running ? '结束会话' : '返回')
          .width('100%')
          .backgroundColor(this.running ? '#E74C3C' : '#95A5A6')
          .onClick(() => {
            if (this.running) {
              this.stopSession();
            } else {
              this.pathStack.pop();
            }
          })
      }
      .padding(16)
    }
    .title('串流会话')
    .onReady((ctx: NavDestinationContext) => {
      this.pathStack = ctx.pathStack;
      const p = ctx.pathInfo.param as SessionParams;
      if (p instanceof SessionParams) {
        this.address = p.address;
        this.appId = p.appId;
        this.title = p.title;
        this.start();
      }
    })
  }
}
