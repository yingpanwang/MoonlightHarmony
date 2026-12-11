import { HostRecord } from '../model/Models';
import { NvHttp } from '../protocol/api/NvHttp';
import { HostStore } from '../viewmodel/HostStore';
import { PairPage } from './PairPage';
import { AppListPage } from './AppListPage';
import { SessionPage } from './SessionPage';

/**
 * 主页：主机列表 + 添加主机（明文 /serverinfo 探测）。
 */
@Entry
@Component
struct Index {
  @State hosts: HostRecord[] = [];
  @State ipInput: string = '';
  @State busy: boolean = false;
  @State message: string = '';
  pathStack: NavPathStack = new NavPathStack();

  aboutToAppear(): void {
    this.loadHosts();
  }

  async loadHosts(): Promise<void> {
    try {
      this.hosts = await HostStore.load(getContext(this));
    } catch (e) {
      this.message = `加载主机列表失败: ${(e as Error).message}`;
    }
  }

  async addHost(): Promise<void> {
    const ip = this.ipInput.trim();
    if (ip === '') {
      this.message = '请输入主机 IP';
      return;
    }
    this.busy = true;
    this.message = '正在连接主机…';
    try {
      const info = await NvHttp.getServerInfoPlain(ip, 10000);
      const rec = new HostRecord();
      rec.address = ip;
      rec.hostname = info.hostname === '' ? ip : info.hostname;
      rec.state = info.state;
      rec.currentGame = info.currentGame;
      await HostStore.saveRecord(getContext(this), rec);
      this.ipInput = '';
      this.message = `已连接 ${rec.hostname}（${info.isSunshine ? 'Sunshine' : '非 Sunshine 主机'}）`;
      await this.loadHosts();
    } catch (e) {
      this.message = `连接失败: ${(e as Error).message}`;
    }
    this.busy = false;
  }

  async removeHost(address: string): Promise<void> {
    await HostStore.remove(getContext(this), address);
    await this.loadHosts();
    this.message = '已删除主机';
  }

  build() {
    Navigation(this.pathStack) {
      Column({ space: 12 }) {
        Text('Sunshine 串流客户端')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .alignSelf(ItemAlign.Start)
        Row({ space: 8 }) {
          TextInput({ placeholder: '主机 IP，如 192.168.1.10', text: this.ipInput })
            .onChange((v: string) => {
              this.ipInput = v;
            })
            .layoutWeight(1)
          Button('添加')
            .enabled(!this.busy)
            .onClick(() => {
              this.addHost();
            })
        }
        .alignItems(VerticalAlign.Center)
        if (this.message !== '') {
          Text(this.message)
            .fontSize(13)
            .fontColor('#888888')
            .alignSelf(ItemAlign.Start)
        }
        if (this.hosts.length === 0) {
          Column() {
            Text('暂无主机，输入 Sunshine 主机 IP 添加')
              .fontSize(14)
              .fontColor('#999999')
          }
          .layoutWeight(1)
          .justifyContent(FlexAlign.Center)
        } else {
          List({ space: 10 }) {
            ForEach(this.hosts, (rec: HostRecord) => {
              ListItem() {
                Row({ space: 8 }) {
                  Column({ space: 4 }) {
                    Text(rec.hostname)
                      .fontSize(16)
                      .fontWeight(FontWeight.Medium)
                    Text(`${rec.address} · ${rec.state}${rec.currentGame > 0 ? ` · 运行中 #${rec.currentGame}` : ''}`)
                      .fontSize(12)
                      .fontColor('#666666')
                  }
                  .alignItems(HorizontalAlign.Start)
                  .layoutWeight(1)
                  if (rec.paired) {
                    Button('应用列表')
                      .fontSize(13)
                      .onClick(() => {
                        this.pathStack.pushPathByName('applist', rec.address);
                      })
                  } else {
                    Button('配对')
                      .fontSize(13)
                      .onClick(() => {
                        this.pathStack.pushPathByName('pair', rec.address);
                      })
                  }
                  Button('删除')
                    .fontSize(13)
                    .backgroundColor('#E74C3C')
                    .onClick(() => {
                      this.removeHost(rec.address);
                    })
                }
                .alignItems(VerticalAlign.Center)
                .padding(12)
                .borderRadius(10)
                .backgroundColor('#F5F5F5')
              }
            }, (rec: HostRecord) => rec.address)
          }
          .layoutWeight(1)
        }
      }
      .padding(16)
    }
    .navDestination(this.pageMap)
    .mode(NavigationMode.Stack)
    .hideTitleBar(true)
  }

  @Builder
  pageMap(name: string) {
    if (name === 'pair') {
      PairPage()
    } else if (name === 'applist') {
      AppListPage()
    } else if (name === 'session') {
      SessionPage()
    }
  }
}
