import { ClientIdentity } from '../protocol/crypto/ClientIdentity';
import { PairingManager, WrongPinError } from '../protocol/pairing/PairingManager';
import { HostStore } from '../viewmodel/HostStore';
import { PairingPhase } from '../model/Models';

/**
 * 配对页：四阶段 + pairchallenge 状态机（协议文档 §3）。
 * 阶段 1 会在主机侧阻塞，等待操作员在 Sunshine Web UI 输入 PIN。
 */
@Component
export struct PairPage {
  pathStack: NavPathStack = new NavPathStack();
  @State address: string = '';
  @State pin: string = '';
  @State phase: PairingPhase = PairingPhase.IDLE;
  @State error: string = '';
  @State busy: boolean = false;

  phaseLabel(): string {
    switch (this.phase) {
      case PairingPhase.IDLE:
        return '未开始';
      case PairingPhase.SERVER_CERT:
        return '阶段 1/5：请求主机证书（请在 Sunshine Web UI 输入相同 PIN 批准）';
      case PairingPhase.CLIENT_CHALLENGE:
        return '阶段 2/5：客户端挑战';
      case PairingPhase.SERVER_CHALLENGE_RESP:
        return '阶段 3/5：服务端挑战响应校验';
      case PairingPhase.CLIENT_PAIRING_SECRET:
        return '阶段 4/5：提交客户端配对密文';
      case PairingPhase.PAIR_CHALLENGE:
        return '阶段 5/5：固定证书 HTTPS 验证';
      case PairingPhase.DONE:
        return '配对完成';
      default:
        return '';
    }
  }

  async start(): Promise<void> {
    this.busy = true;
    this.error = '';
    this.phase = PairingPhase.IDLE;
    try {
      const ctx = getContext(this);
      const identity = await ClientIdentity.loadOrCreate(ctx);
      const host = await HostStore.findByAddress(ctx, this.address);
      if (host === null) {
        this.error = '主机不存在，请返回主页重新添加';
        this.busy = false;
        return;
      }
      const manager = new PairingManager(this.address, identity);
      const result = await manager.pair(this.pin, (p: PairingPhase) => {
        this.phase = p;
      });
      host.serverCertPem = result.serverCertPem;
      host.paired = true;
      await HostStore.saveRecord(ctx, host);
      this.pathStack.replacePathByName('applist', this.address);
    } catch (e) {
      if (e instanceof WrongPinError) {
        this.error = 'PIN 校验失败：请确认 Sunshine Web UI 显示的 PIN 后重试';
      } else {
        this.error = `配对失败: ${(e as Error).message}`;
      }
    }
    this.busy = false;
  }

  build() {
    NavDestination() {
      Column({ space: 14 }) {
        Text(`主机：${this.address}`)
          .fontSize(16)
          .alignSelf(ItemAlign.Start)
        TextInput({ placeholder: '4 位 PIN', text: this.pin })
          .type(InputType.Number)
          .maxLength(4)
          .enabled(!this.busy)
          .onChange((v: string) => {
            this.pin = v;
          })
        Button(this.busy ? '配对中…' : '开始配对')
          .width('100%')
          .enabled(!this.busy && this.pin.length === 4)
          .onClick(() => {
            this.start();
          })
        Text(this.phaseLabel())
          .fontSize(14)
          .fontColor(this.phase === PairingPhase.DONE ? '#27AE60' : '#555555')
          .alignSelf(ItemAlign.Start)
        if (this.error !== '') {
          Text(this.error)
            .fontSize(13)
            .fontColor('#E74C3C')
            .alignSelf(ItemAlign.Start)
        }
        Text('提示：点击开始后，主机侧 Sunshine Web UI 会弹出 PIN 确认，两处 PIN 必须一致。阶段 1 最长等待 3 分钟。')
          .fontSize(12)
          .fontColor('#999999')
          .alignSelf(ItemAlign.Start)
      }
      .padding(16)
    }
    .title('配对')
    .onReady((ctx: NavDestinationContext) => {
      this.pathStack = ctx.pathStack;
      const p = ctx.pathInfo.param as string;
      if (typeof p === 'string' && p !== '') {
        this.address = p;
      }
    })
  }
}
