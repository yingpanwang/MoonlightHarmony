import { ClientIdentity } from '../protocol/crypto/ClientIdentity';
import { NvHttp, AppEntry } from '../protocol/api/NvHttp';
import { HostStore } from '../viewmodel/HostStore';
import { SessionParams } from '../model/Models';

/**
 * 应用列表页：固定证书 HTTPS /applist（协议文档 §4.1）。
 */
@Component
export struct AppListPage {
  pathStack: NavPathStack = new NavPathStack();
  @State address: string = '';
  @State apps: AppEntry[] = [];
  @State error: string = '';
  @State busy: boolean = false;

  async loadApps(): Promise<void> {
    this.busy = true;
    this.error = '';
    try {
      const ctx = getContext(this);
      const identity = await ClientIdentity.loadOrCreate(ctx);
      const host = await HostStore.findByAddress(ctx, this.address);
      if (host === null) {
        this.error = '主机不存在';
        this.busy = false;
        return;
      }
      this.apps = await NvHttp.getAppList(host, identity);
    } catch (e) {
      this.error = `加载应用列表失败: ${(e as Error).message}`;
    }
    this.busy = false;
  }

  build() {
    NavDestination() {
      Column({ space: 12 }) {
        Text(`主机：${this.address}`)
          .fontSize(15)
          .fontColor('#666666')
          .alignSelf(ItemAlign.Start)
        if (this.error !== '') {
          Text(this.error)
            .fontSize(13)
            .fontColor('#E74C3C')
            .alignSelf(ItemAlign.Start)
        }
        if (this.busy) {
          Column() {
            Text('正在加载应用列表…')
              .fontSize(14)
              .fontColor('#999999')
          }
          .layoutWeight(1)
          .justifyContent(FlexAlign.Center)
        } else if (this.apps.length === 0 && this.error === '') {
          Column() {
            Text('主机没有可用应用')
              .fontSize(14)
              .fontColor('#999999')
          }
          .layoutWeight(1)
          .justifyContent(FlexAlign.Center)
        } else {
          List({ space: 8 }) {
            ForEach(this.apps, (app: AppEntry) => {
              ListItem() {
                Row({ space: 8 }) {
                  Column({ space: 4 }) {
                    Text(app.title)
                      .fontSize(15)
                      .fontWeight(FontWeight.Medium)
                    Text(`ID: ${app.id}${app.hdrSupported ? ' · HDR' : ''}`)
                      .fontSize(12)
                      .fontColor('#666666')
                  }
                  .alignItems(HorizontalAlign.Start)
                  .layoutWeight(1)
                  Text('启动串流')
                    .fontSize(13)
                    .fontColor('#3498DB')
                }
                .alignItems(VerticalAlign.Center)
                .padding(12)
                .borderRadius(10)
                .backgroundColor('#F5F5F5')
                .onClick(() => {
                  const params = new SessionParams();
                  params.address = this.address;
                  params.appId = app.id;
                  params.title = app.title;
                  this.pathStack.pushPathByName('session', params);
                })
              }
            }, (app: AppEntry) => `${app.id}`)
          }
          .layoutWeight(1)
        }
      }
      .padding(16)
    }
    .title('应用列表')
    .onReady((ctx: NavDestinationContext) => {
      this.pathStack = ctx.pathStack;
      const p = ctx.pathInfo.param as string;
      if (typeof p === 'string' && p !== '') {
        this.address = p;
      }
      this.loadApps();
    })
  }
}
