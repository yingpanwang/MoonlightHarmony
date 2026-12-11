if (!("finalizeConstruction" in ViewPU.prototype)) {
    Reflect.set(ViewPU.prototype, "finalizeConstruction", () => { });
}
interface AppListPage_Params {
    pathStack?: NavPathStack;
    address?: string;
    apps?: AppEntry[];
    error?: string;
    busy?: boolean;
}
import { ClientIdentity } from "@normalized:N&&&entry/src/main/ets/protocol/crypto/ClientIdentity&";
import { NvHttp } from "@normalized:N&&&entry/src/main/ets/protocol/api/NvHttp&";
import type { AppEntry } from "@normalized:N&&&entry/src/main/ets/protocol/api/NvHttp&";
import { HostStore } from "@normalized:N&&&entry/src/main/ets/viewmodel/HostStore&";
import { SessionParams } from "@normalized:N&&&entry/src/main/ets/model/Models&";
export class AppListPage extends ViewPU {
    constructor(parent, params, __localStorage, elmtId = -1, paramsLambda = undefined, extraInfo) {
        super(parent, __localStorage, elmtId, extraInfo);
        if (typeof paramsLambda === "function") {
            this.paramsGenerator_ = paramsLambda;
        }
        this.pathStack = new NavPathStack();
        this.__address = new ObservedPropertySimplePU('', this, "address");
        this.__apps = new ObservedPropertyObjectPU([], this, "apps");
        this.__error = new ObservedPropertySimplePU('', this, "error");
        this.__busy = new ObservedPropertySimplePU(false, this, "busy");
        this.setInitiallyProvidedValue(params);
        this.finalizeConstruction();
    }
    setInitiallyProvidedValue(params: AppListPage_Params) {
        if (params.pathStack !== undefined) {
            this.pathStack = params.pathStack;
        }
        if (params.address !== undefined) {
            this.address = params.address;
        }
        if (params.apps !== undefined) {
            this.apps = params.apps;
        }
        if (params.error !== undefined) {
            this.error = params.error;
        }
        if (params.busy !== undefined) {
            this.busy = params.busy;
        }
    }
    updateStateVars(params: AppListPage_Params) {
    }
    purgeVariableDependenciesOnElmtId(rmElmtId) {
        this.__address.purgeDependencyOnElmtId(rmElmtId);
        this.__apps.purgeDependencyOnElmtId(rmElmtId);
        this.__error.purgeDependencyOnElmtId(rmElmtId);
        this.__busy.purgeDependencyOnElmtId(rmElmtId);
    }
    aboutToBeDeleted() {
        this.__address.aboutToBeDeleted();
        this.__apps.aboutToBeDeleted();
        this.__error.aboutToBeDeleted();
        this.__busy.aboutToBeDeleted();
        SubscriberManager.Get().delete(this.id__());
        this.aboutToBeDeletedInternal();
    }
    private pathStack: NavPathStack;
    private __address: ObservedPropertySimplePU<string>;
    get address() {
        return this.__address.get();
    }
    set address(newValue: string) {
        this.__address.set(newValue);
    }
    private __apps: ObservedPropertyObjectPU<AppEntry[]>;
    get apps() {
        return this.__apps.get();
    }
    set apps(newValue: AppEntry[]) {
        this.__apps.set(newValue);
    }
    private __error: ObservedPropertySimplePU<string>;
    get error() {
        return this.__error.get();
    }
    set error(newValue: string) {
        this.__error.set(newValue);
    }
    private __busy: ObservedPropertySimplePU<boolean>;
    get busy() {
        return this.__busy.get();
    }
    set busy(newValue: boolean) {
        this.__busy.set(newValue);
    }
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
        }
        catch (e) {
            this.error = `加载应用列表失败: ${(e as Error).message}`;
        }
        this.busy = false;
    }
    initialRender() {
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            NavDestination.create(() => {
                this.observeComponentCreation2((elmtId, isInitialRender) => {
                    Column.create({ space: 12 });
                    Column.debugLine("entry/src/main/ets/pages/AppListPage.ets(38:7)", "entry");
                    Column.padding(16);
                }, Column);
                this.observeComponentCreation2((elmtId, isInitialRender) => {
                    Text.create(`主机：${this.address}`);
                    Text.debugLine("entry/src/main/ets/pages/AppListPage.ets(39:9)", "entry");
                    Text.fontSize(15);
                    Text.fontColor('#666666');
                    Text.alignSelf(ItemAlign.Start);
                }, Text);
                Text.pop();
                this.observeComponentCreation2((elmtId, isInitialRender) => {
                    If.create();
                    if (this.error !== '') {
                        this.ifElseBranchUpdateFunction(0, () => {
                            this.observeComponentCreation2((elmtId, isInitialRender) => {
                                Text.create(this.error);
                                Text.debugLine("entry/src/main/ets/pages/AppListPage.ets(44:11)", "entry");
                                Text.fontSize(13);
                                Text.fontColor('#E74C3C');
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
                    if (this.busy) {
                        this.ifElseBranchUpdateFunction(0, () => {
                            this.observeComponentCreation2((elmtId, isInitialRender) => {
                                Column.create();
                                Column.debugLine("entry/src/main/ets/pages/AppListPage.ets(50:11)", "entry");
                                Column.layoutWeight(1);
                                Column.justifyContent(FlexAlign.Center);
                            }, Column);
                            this.observeComponentCreation2((elmtId, isInitialRender) => {
                                Text.create('正在加载应用列表…');
                                Text.debugLine("entry/src/main/ets/pages/AppListPage.ets(51:13)", "entry");
                                Text.fontSize(14);
                                Text.fontColor('#999999');
                            }, Text);
                            Text.pop();
                            Column.pop();
                        });
                    }
                    else if (this.apps.length === 0 && this.error === '') {
                        this.ifElseBranchUpdateFunction(1, () => {
                            this.observeComponentCreation2((elmtId, isInitialRender) => {
                                Column.create();
                                Column.debugLine("entry/src/main/ets/pages/AppListPage.ets(58:11)", "entry");
                                Column.layoutWeight(1);
                                Column.justifyContent(FlexAlign.Center);
                            }, Column);
                            this.observeComponentCreation2((elmtId, isInitialRender) => {
                                Text.create('主机没有可用应用');
                                Text.debugLine("entry/src/main/ets/pages/AppListPage.ets(59:13)", "entry");
                                Text.fontSize(14);
                                Text.fontColor('#999999');
                            }, Text);
                            Text.pop();
                            Column.pop();
                        });
                    }
                    else {
                        this.ifElseBranchUpdateFunction(2, () => {
                            this.observeComponentCreation2((elmtId, isInitialRender) => {
                                List.create({ space: 8 });
                                List.debugLine("entry/src/main/ets/pages/AppListPage.ets(66:11)", "entry");
                                List.layoutWeight(1);
                            }, List);
                            this.observeComponentCreation2((elmtId, isInitialRender) => {
                                ForEach.create();
                                const forEachItemGenFunction = _item => {
                                    const app = _item;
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
                                            ListItem.debugLine("entry/src/main/ets/pages/AppListPage.ets(68:15)", "entry");
                                        };
                                        const deepRenderFunction = (elmtId, isInitialRender) => {
                                            itemCreation(elmtId, isInitialRender);
                                            this.observeComponentCreation2((elmtId, isInitialRender) => {
                                                Row.create({ space: 8 });
                                                Row.debugLine("entry/src/main/ets/pages/AppListPage.ets(69:17)", "entry");
                                                Row.alignItems(VerticalAlign.Center);
                                                Row.padding(12);
                                                Row.borderRadius(10);
                                                Row.backgroundColor('#F5F5F5');
                                                Row.onClick(() => {
                                                    const params = new SessionParams();
                                                    params.address = this.address;
                                                    params.appId = app.id;
                                                    params.title = app.title;
                                                    this.pathStack.pushPathByName('session', params);
                                                });
                                            }, Row);
                                            this.observeComponentCreation2((elmtId, isInitialRender) => {
                                                Column.create({ space: 4 });
                                                Column.debugLine("entry/src/main/ets/pages/AppListPage.ets(70:19)", "entry");
                                                Column.alignItems(HorizontalAlign.Start);
                                                Column.layoutWeight(1);
                                            }, Column);
                                            this.observeComponentCreation2((elmtId, isInitialRender) => {
                                                Text.create(app.title);
                                                Text.debugLine("entry/src/main/ets/pages/AppListPage.ets(71:21)", "entry");
                                                Text.fontSize(15);
                                                Text.fontWeight(FontWeight.Medium);
                                            }, Text);
                                            Text.pop();
                                            this.observeComponentCreation2((elmtId, isInitialRender) => {
                                                Text.create(`ID: ${app.id}${app.hdrSupported ? ' · HDR' : ''}`);
                                                Text.debugLine("entry/src/main/ets/pages/AppListPage.ets(74:21)", "entry");
                                                Text.fontSize(12);
                                                Text.fontColor('#666666');
                                            }, Text);
                                            Text.pop();
                                            Column.pop();
                                            this.observeComponentCreation2((elmtId, isInitialRender) => {
                                                Text.create('启动串流');
                                                Text.debugLine("entry/src/main/ets/pages/AppListPage.ets(80:19)", "entry");
                                                Text.fontSize(13);
                                                Text.fontColor('#3498DB');
                                            }, Text);
                                            Text.pop();
                                            Row.pop();
                                            ListItem.pop();
                                        };
                                        this.observeComponentCreation2(itemCreation2, ListItem);
                                        ListItem.pop();
                                    }
                                };
                                this.forEachUpdateFunction(elmtId, this.apps, forEachItemGenFunction, (app: AppEntry) => `${app.id}`, false, false);
                            }, ForEach);
                            ForEach.pop();
                            List.pop();
                        });
                    }
                }, If);
                If.pop();
                Column.pop();
            }, { moduleName: "entry", pagePath: "entry/src/main/ets/pages/AppListPage" });
            NavDestination.title('应用列表');
            NavDestination.onReady((ctx: NavDestinationContext) => {
                this.pathStack = ctx.pathStack;
                const p = ctx.pathInfo.param as string;
                if (typeof p === 'string' && p !== '') {
                    this.address = p;
                }
                this.loadApps();
            });
            NavDestination.debugLine("entry/src/main/ets/pages/AppListPage.ets(37:5)", "entry");
        }, NavDestination);
        NavDestination.pop();
    }
    rerender() {
        this.updateDirtyElements();
    }
    public __resetStateVarsOnReuse__Internal(params: Object): void {
    }
}
