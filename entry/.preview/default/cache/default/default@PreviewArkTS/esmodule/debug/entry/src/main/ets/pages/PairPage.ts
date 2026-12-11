if (!("finalizeConstruction" in ViewPU.prototype)) {
    Reflect.set(ViewPU.prototype, "finalizeConstruction", () => { });
}
interface PairPage_Params {
    pathStack?: NavPathStack;
    address?: string;
    pin?: string;
    phase?: PairingPhase;
    error?: string;
    busy?: boolean;
}
import { ClientIdentity } from "@normalized:N&&&entry/src/main/ets/protocol/crypto/ClientIdentity&";
import { PairingManager, WrongPinError } from "@normalized:N&&&entry/src/main/ets/protocol/pairing/PairingManager&";
import { HostStore } from "@normalized:N&&&entry/src/main/ets/viewmodel/HostStore&";
import { PairingPhase } from "@normalized:N&&&entry/src/main/ets/model/Models&";
export class PairPage extends ViewPU {
    constructor(parent, params, __localStorage, elmtId = -1, paramsLambda = undefined, extraInfo) {
        super(parent, __localStorage, elmtId, extraInfo);
        if (typeof paramsLambda === "function") {
            this.paramsGenerator_ = paramsLambda;
        }
        this.pathStack = new NavPathStack();
        this.__address = new ObservedPropertySimplePU('', this, "address");
        this.__pin = new ObservedPropertySimplePU('', this, "pin");
        this.__phase = new ObservedPropertySimplePU(PairingPhase.IDLE, this, "phase");
        this.__error = new ObservedPropertySimplePU('', this, "error");
        this.__busy = new ObservedPropertySimplePU(false, this, "busy");
        this.setInitiallyProvidedValue(params);
        this.finalizeConstruction();
    }
    setInitiallyProvidedValue(params: PairPage_Params) {
        if (params.pathStack !== undefined) {
            this.pathStack = params.pathStack;
        }
        if (params.address !== undefined) {
            this.address = params.address;
        }
        if (params.pin !== undefined) {
            this.pin = params.pin;
        }
        if (params.phase !== undefined) {
            this.phase = params.phase;
        }
        if (params.error !== undefined) {
            this.error = params.error;
        }
        if (params.busy !== undefined) {
            this.busy = params.busy;
        }
    }
    updateStateVars(params: PairPage_Params) {
    }
    purgeVariableDependenciesOnElmtId(rmElmtId) {
        this.__address.purgeDependencyOnElmtId(rmElmtId);
        this.__pin.purgeDependencyOnElmtId(rmElmtId);
        this.__phase.purgeDependencyOnElmtId(rmElmtId);
        this.__error.purgeDependencyOnElmtId(rmElmtId);
        this.__busy.purgeDependencyOnElmtId(rmElmtId);
    }
    aboutToBeDeleted() {
        this.__address.aboutToBeDeleted();
        this.__pin.aboutToBeDeleted();
        this.__phase.aboutToBeDeleted();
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
    private __pin: ObservedPropertySimplePU<string>;
    get pin() {
        return this.__pin.get();
    }
    set pin(newValue: string) {
        this.__pin.set(newValue);
    }
    private __phase: ObservedPropertySimplePU<PairingPhase>;
    get phase() {
        return this.__phase.get();
    }
    set phase(newValue: PairingPhase) {
        this.__phase.set(newValue);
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
        }
        catch (e) {
            if (e instanceof WrongPinError) {
                this.error = 'PIN 校验失败：请确认 Sunshine Web UI 显示的 PIN 后重试';
            }
            else {
                this.error = `配对失败: ${(e as Error).message}`;
            }
        }
        this.busy = false;
    }
    initialRender() {
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            NavDestination.create(() => {
                this.observeComponentCreation2((elmtId, isInitialRender) => {
                    Column.create({ space: 14 });
                    Column.debugLine("entry/src/main/ets/pages/PairPage.ets(73:7)", "entry");
                    Column.padding(16);
                }, Column);
                this.observeComponentCreation2((elmtId, isInitialRender) => {
                    Text.create(`主机：${this.address}`);
                    Text.debugLine("entry/src/main/ets/pages/PairPage.ets(74:9)", "entry");
                    Text.fontSize(16);
                    Text.alignSelf(ItemAlign.Start);
                }, Text);
                Text.pop();
                this.observeComponentCreation2((elmtId, isInitialRender) => {
                    TextInput.create({ placeholder: '4 位 PIN', text: this.pin });
                    TextInput.debugLine("entry/src/main/ets/pages/PairPage.ets(77:9)", "entry");
                    TextInput.type(InputType.Number);
                    TextInput.maxLength(4);
                    TextInput.enabled(!this.busy);
                    TextInput.onChange((v: string) => {
                        this.pin = v;
                    });
                }, TextInput);
                this.observeComponentCreation2((elmtId, isInitialRender) => {
                    Button.createWithLabel(this.busy ? '配对中…' : '开始配对');
                    Button.debugLine("entry/src/main/ets/pages/PairPage.ets(84:9)", "entry");
                    Button.width('100%');
                    Button.enabled(!this.busy && this.pin.length === 4);
                    Button.onClick(() => {
                        this.start();
                    });
                }, Button);
                Button.pop();
                this.observeComponentCreation2((elmtId, isInitialRender) => {
                    Text.create(this.phaseLabel());
                    Text.debugLine("entry/src/main/ets/pages/PairPage.ets(90:9)", "entry");
                    Text.fontSize(14);
                    Text.fontColor(this.phase === PairingPhase.DONE ? '#27AE60' : '#555555');
                    Text.alignSelf(ItemAlign.Start);
                }, Text);
                Text.pop();
                this.observeComponentCreation2((elmtId, isInitialRender) => {
                    If.create();
                    if (this.error !== '') {
                        this.ifElseBranchUpdateFunction(0, () => {
                            this.observeComponentCreation2((elmtId, isInitialRender) => {
                                Text.create(this.error);
                                Text.debugLine("entry/src/main/ets/pages/PairPage.ets(95:11)", "entry");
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
                    Text.create('提示：点击开始后，主机侧 Sunshine Web UI 会弹出 PIN 确认，两处 PIN 必须一致。阶段 1 最长等待 3 分钟。');
                    Text.debugLine("entry/src/main/ets/pages/PairPage.ets(100:9)", "entry");
                    Text.fontSize(12);
                    Text.fontColor('#999999');
                    Text.alignSelf(ItemAlign.Start);
                }, Text);
                Text.pop();
                Column.pop();
            }, { moduleName: "entry", pagePath: "entry/src/main/ets/pages/PairPage" });
            NavDestination.title('配对');
            NavDestination.onReady((ctx: NavDestinationContext) => {
                this.pathStack = ctx.pathStack;
                const p = ctx.pathInfo.param as string;
                if (typeof p === 'string' && p !== '') {
                    this.address = p;
                }
            });
            NavDestination.debugLine("entry/src/main/ets/pages/PairPage.ets(72:5)", "entry");
        }, NavDestination);
        NavDestination.pop();
    }
    rerender() {
        this.updateDirtyElements();
    }
    public __resetStateVarsOnReuse__Internal(params: Object): void {
    }
}
