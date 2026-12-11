if (!("finalizeConstruction" in ViewPU.prototype)) {
    Reflect.set(ViewPU.prototype, "finalizeConstruction", () => { });
}
interface Index_Params {
    hosts?: HostRecord[];
    ipInput?: string;
    busy?: boolean;
    message?: string;
    pathStack?: NavPathStack;
}
import { HostRecord } from "@normalized:N&&&entry/src/main/ets/model/Models&";
import { NvHttp } from "@normalized:N&&&entry/src/main/ets/protocol/api/NvHttp&";
import { HostStore } from "@normalized:N&&&entry/src/main/ets/viewmodel/HostStore&";
import { PairPage } from "@normalized:N&&&entry/src/main/ets/pages/PairPage&";
import { AppListPage } from "@normalized:N&&&entry/src/main/ets/pages/AppListPage&";
import { SessionPage } from "@normalized:N&&&entry/src/main/ets/pages/SessionPage&";
class Index extends ViewPU {
    constructor(parent, params, __localStorage, elmtId = -1, paramsLambda = undefined, extraInfo) {
        super(parent, __localStorage, elmtId, extraInfo);
        if (typeof paramsLambda === "function") {
            this.paramsGenerator_ = paramsLambda;
        }
        this.__hosts = new ObservedPropertyObjectPU([], this, "hosts");
        this.__ipInput = new ObservedPropertySimplePU('', this, "ipInput");
        this.__busy = new ObservedPropertySimplePU(false, this, "busy");
        this.__message = new ObservedPropertySimplePU('', this, "message");
        this.pathStack = new NavPathStack();
        this.setInitiallyProvidedValue(params);
        this.finalizeConstruction();
    }
    setInitiallyProvidedValue(params: Index_Params) {
        if (params.hosts !== undefined) {
            this.hosts = params.hosts;
        }
        if (params.ipInput !== undefined) {
            this.ipInput = params.ipInput;
        }
        if (params.busy !== undefined) {
            this.busy = params.busy;
        }
        if (params.message !== undefined) {
            this.message = params.message;
        }
        if (params.pathStack !== undefined) {
            this.pathStack = params.pathStack;
        }
    }
    updateStateVars(params: Index_Params) {
    }
    purgeVariableDependenciesOnElmtId(rmElmtId) {
        this.__hosts.purgeDependencyOnElmtId(rmElmtId);
        this.__ipInput.purgeDependencyOnElmtId(rmElmtId);
        this.__busy.purgeDependencyOnElmtId(rmElmtId);
        this.__message.purgeDependencyOnElmtId(rmElmtId);
    }
    aboutToBeDeleted() {
        this.__hosts.aboutToBeDeleted();
        this.__ipInput.aboutToBeDeleted();
        this.__busy.aboutToBeDeleted();
        this.__message.aboutToBeDeleted();
        SubscriberManager.Get().delete(this.id__());
        this.aboutToBeDeletedInternal();
    }
    private __hosts: ObservedPropertyObjectPU<HostRecord[]>;
    get hosts() {
        return this.__hosts.get();
    }
    set hosts(newValue: HostRecord[]) {
        this.__hosts.set(newValue);
    }
    private __ipInput: ObservedPropertySimplePU<string>;
    get ipInput() {
        return this.__ipInput.get();
    }
    set ipInput(newValue: string) {
        this.__ipInput.set(newValue);
    }
    private __busy: ObservedPropertySimplePU<boolean>;
    get busy() {
        return this.__busy.get();
    }
    set busy(newValue: boolean) {
        this.__busy.set(newValue);
    }
    private __message: ObservedPropertySimplePU<string>;
    get message() {
        return this.__message.get();
    }
    set message(newValue: string) {
        this.__message.set(newValue);
    }
    private pathStack: NavPathStack;
    aboutToAppear(): void {
        this.loadHosts();
    }
    async loadHosts(): Promise<void> {
        try {
            this.hosts = await HostStore.load(getContext(this));
        }
        catch (e) {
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
        }
        catch (e) {
            this.message = `连接失败: ${(e as Error).message}`;
        }
        this.busy = false;
    }
    async removeHost(address: string): Promise<void> {
        await HostStore.remove(getContext(this), address);
        await this.loadHosts();
        this.message = '已删除主机';
    }
    initialRender() {
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Navigation.create(this.pathStack, { moduleName: "entry", pagePath: "entry/src/main/ets/pages/Index", isUserCreateStack: true });
            Navigation.debugLine("entry/src/main/ets/pages/Index.ets(64:5)", "entry");
            Navigation.navDestination({ builder: this.pageMap.bind(this) });
            Navigation.mode(NavigationMode.Stack);
            Navigation.hideTitleBar(true);
        }, Navigation);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Column.create({ space: 12 });
            Column.debugLine("entry/src/main/ets/pages/Index.ets(65:7)", "entry");
            Column.padding(16);
        }, Column);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Text.create('Sunshine 串流客户端');
            Text.debugLine("entry/src/main/ets/pages/Index.ets(66:9)", "entry");
            Text.fontSize(22);
            Text.fontWeight(FontWeight.Bold);
            Text.alignSelf(ItemAlign.Start);
        }, Text);
        Text.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Row.create({ space: 8 });
            Row.debugLine("entry/src/main/ets/pages/Index.ets(70:9)", "entry");
            Row.alignItems(VerticalAlign.Center);
        }, Row);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            TextInput.create({ placeholder: '主机 IP，如 192.168.1.10', text: this.ipInput });
            TextInput.debugLine("entry/src/main/ets/pages/Index.ets(71:11)", "entry");
            TextInput.onChange((v: string) => {
                this.ipInput = v;
            });
            TextInput.layoutWeight(1);
        }, TextInput);
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            Button.createWithLabel('添加');
            Button.debugLine("entry/src/main/ets/pages/Index.ets(76:11)", "entry");
            Button.enabled(!this.busy);
            Button.onClick(() => {
                this.addHost();
            });
        }, Button);
        Button.pop();
        Row.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            If.create();
            if (this.message !== '') {
                this.ifElseBranchUpdateFunction(0, () => {
                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                        Text.create(this.message);
                        Text.debugLine("entry/src/main/ets/pages/Index.ets(84:11)", "entry");
                        Text.fontSize(13);
                        Text.fontColor('#888888');
                        Text.alignSelf(ItemAlign.Start);
                    }, Text);
                    Text.pop();
                });
            }
            else {
                this.ifElseBranchUpdateFunction(1, () => {
                });
            }
        }, If);
        If.pop();
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            If.create();
            if (this.hosts.length === 0) {
                this.ifElseBranchUpdateFunction(0, () => {
                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                        Column.create();
                        Column.debugLine("entry/src/main/ets/pages/Index.ets(90:11)", "entry");
                        Column.layoutWeight(1);
                        Column.justifyContent(FlexAlign.Center);
                    }, Column);
                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                        Text.create('暂无主机，输入 Sunshine 主机 IP 添加');
                        Text.debugLine("entry/src/main/ets/pages/Index.ets(91:13)", "entry");
                        Text.fontSize(14);
                        Text.fontColor('#999999');
                    }, Text);
                    Text.pop();
                    Column.pop();
                });
            }
            else {
                this.ifElseBranchUpdateFunction(1, () => {
                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                        List.create({ space: 10 });
                        List.debugLine("entry/src/main/ets/pages/Index.ets(98:11)", "entry");
                        List.layoutWeight(1);
                    }, List);
                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                        ForEach.create();
                        const forEachItemGenFunction = _item => {
                            const rec = _item;
                            {
                                const itemCreation = (elmtId, isInitialRender) => {
                                    ViewStackProcessor.StartGetAccessRecordingFor(elmtId);
                                    ListItem.create(deepRenderFunction, true);
                                    if (!isInitialRender) {
                                        ListItem.pop();
                                    }
                                    ViewStackProcessor.StopGetAccessRecording();
                                };
                                const itemCreation2 = (elmtId, isInitialRender) => {
                                    ListItem.create(deepRenderFunction, true);
                                    ListItem.debugLine("entry/src/main/ets/pages/Index.ets(100:15)", "entry");
                                };
                                const deepRenderFunction = (elmtId, isInitialRender) => {
                                    itemCreation(elmtId, isInitialRender);
                                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                                        Row.create({ space: 8 });
                                        Row.debugLine("entry/src/main/ets/pages/Index.ets(101:17)", "entry");
                                        Row.alignItems(VerticalAlign.Center);
                                        Row.padding(12);
                                        Row.borderRadius(10);
                                        Row.backgroundColor('#F5F5F5');
                                    }, Row);
                                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                                        Column.create({ space: 4 });
                                        Column.debugLine("entry/src/main/ets/pages/Index.ets(102:19)", "entry");
                                        Column.alignItems(HorizontalAlign.Start);
                                        Column.layoutWeight(1);
                                    }, Column);
                                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                                        Text.create(rec.hostname);
                                        Text.debugLine("entry/src/main/ets/pages/Index.ets(103:21)", "entry");
                                        Text.fontSize(16);
                                        Text.fontWeight(FontWeight.Medium);
                                    }, Text);
                                    Text.pop();
                                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                                        Text.create(`${rec.address} · ${rec.state}${rec.currentGame > 0 ? ` · 运行中 #${rec.currentGame}` : ''}`);
                                        Text.debugLine("entry/src/main/ets/pages/Index.ets(106:21)", "entry");
                                        Text.fontSize(12);
                                        Text.fontColor('#666666');
                                    }, Text);
                                    Text.pop();
                                    Column.pop();
                                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                                        If.create();
                                        if (rec.paired) {
                                            this.ifElseBranchUpdateFunction(0, () => {
                                                this.observeComponentCreation2((elmtId, isInitialRender) => {
                                                    Button.createWithLabel('应用列表');
                                                    Button.debugLine("entry/src/main/ets/pages/Index.ets(113:21)", "entry");
                                                    Button.fontSize(13);
                                                    Button.onClick(() => {
                                                        this.pathStack.pushPathByName('applist', rec.address);
                                                    });
                                                }, Button);
                                                Button.pop();
                                            });
                                        }
                                        else {
                                            this.ifElseBranchUpdateFunction(1, () => {
                                                this.observeComponentCreation2((elmtId, isInitialRender) => {
                                                    Button.createWithLabel('配对');
                                                    Button.debugLine("entry/src/main/ets/pages/Index.ets(119:21)", "entry");
                                                    Button.fontSize(13);
                                                    Button.onClick(() => {
                                                        this.pathStack.pushPathByName('pair', rec.address);
                                                    });
                                                }, Button);
                                                Button.pop();
                                            });
                                        }
                                    }, If);
                                    If.pop();
                                    this.observeComponentCreation2((elmtId, isInitialRender) => {
                                        Button.createWithLabel('删除');
                                        Button.debugLine("entry/src/main/ets/pages/Index.ets(125:19)", "entry");
                                        Button.fontSize(13);
                                        Button.backgroundColor('#E74C3C');
                                        Button.onClick(() => {
                                            this.removeHost(rec.address);
                                        });
                                    }, Button);
                                    Button.pop();
                                    Row.pop();
                                    ListItem.pop();
                                };
                                this.observeComponentCreation2(itemCreation2, ListItem);
                                ListItem.pop();
                            }
                        };
                        this.forEachUpdateFunction(elmtId, this.hosts, forEachItemGenFunction, (rec: HostRecord) => rec.address, false, false);
                    }, ForEach);
                    ForEach.pop();
                    List.pop();
                });
            }
        }, If);
        If.pop();
        Column.pop();
        Navigation.pop();
    }
    pageMap(name: string, parent = null) {
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            If.create();
            if (name === 'pair') {
                this.ifElseBranchUpdateFunction(0, () => {
                    {
                        this.observeComponentCreation2((elmtId, isInitialRender) => {
                            if (isInitialRender) {
                                let componentCall = new PairPage(this, {}, undefined, elmtId, () => { }, { page: "entry/src/main/ets/pages/Index.ets", line: 152, col: 7 });
                                ViewPU.create(componentCall);
                                let paramsLambda = () => {
                                    return {};
                                };
                                componentCall.paramsGenerator_ = paramsLambda;
                            }
                            else {
                                this.updateStateVarsOfChildByElmtId(elmtId, {});
                            }
                        }, { name: "PairPage" });
                    }
                });
            }
            else if (name === 'applist') {
                this.ifElseBranchUpdateFunction(1, () => {
                    {
                        this.observeComponentCreation2((elmtId, isInitialRender) => {
                            if (isInitialRender) {
                                let componentCall = new AppListPage(this, {}, undefined, elmtId, () => { }, { page: "entry/src/main/ets/pages/Index.ets", line: 154, col: 7 });
                                ViewPU.create(componentCall);
                                let paramsLambda = () => {
                                    return {};
                                };
                                componentCall.paramsGenerator_ = paramsLambda;
                            }
                            else {
                                this.updateStateVarsOfChildByElmtId(elmtId, {});
                            }
                        }, { name: "AppListPage" });
                    }
                });
            }
            else if (name === 'session') {
                this.ifElseBranchUpdateFunction(2, () => {
                    {
                        this.observeComponentCreation2((elmtId, isInitialRender) => {
                            if (isInitialRender) {
                                let componentCall = new SessionPage(this, {}, undefined, elmtId, () => { }, { page: "entry/src/main/ets/pages/Index.ets", line: 156, col: 7 });
                                ViewPU.create(componentCall);
                                let paramsLambda = () => {
                                    return {};
                                };
                                componentCall.paramsGenerator_ = paramsLambda;
                            }
                            else {
                                this.updateStateVarsOfChildByElmtId(elmtId, {});
                            }
                        }, { name: "SessionPage" });
                    }
                });
            }
            else {
                this.ifElseBranchUpdateFunction(3, () => {
                });
            }
        }, If);
        If.pop();
    }
    rerender() {
        this.updateDirtyElements();
    }
    public __resetStateVarsOnReuse__Internal(params: Object): void {
    }
    static getEntryName(): string {
        return "Index";
    }
}
registerNamedRoute(() => new Index(undefined, {}), "", { bundleName: "com.example.sunshineclient", moduleName: "entry", pagePath: "pages/Index", pageFullPath: "entry/src/main/ets/pages/Index", integratedHsp: "false", moduleType: "followWithHap" });
