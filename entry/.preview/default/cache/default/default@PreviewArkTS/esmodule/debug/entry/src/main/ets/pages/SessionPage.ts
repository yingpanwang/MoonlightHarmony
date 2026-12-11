if (!("finalizeConstruction" in ViewPU.prototype)) {
    Reflect.set(ViewPU.prototype, "finalizeConstruction", () => { });
}
interface SessionPage_Params {
    pathStack?: NavPathStack;
    address?: string;
    appId?: number;
    title?: string;
    step?: RtspStep;
    status?: string;
    error?: string;
    running?: boolean;
    pingCount?: number;
    started?: boolean;
    session?: RtspSession | null;
    host?: HostRecord | null;
    pingTimer?: number;
}
import { ClientIdentity } from "@normalized:N&&&entry/src/main/ets/protocol/crypto/ClientIdentity&";
import { NvHttp } from "@normalized:N&&&entry/src/main/ets/protocol/api/NvHttp&";
import { RtspSession, RtspConfig } from "@normalized:N&&&entry/src/main/ets/protocol/rtsp/RtspSession&";
import { HostStore } from "@normalized:N&&&entry/src/main/ets/viewmodel/HostStore&";
import { RandomSource, Codec } from "@normalized:N&&&entry/src/main/ets/protocol/util/Bytes&";
import { RtspStep, SessionParams } from "@normalized:N&&&entry/src/main/ets/model/Models&";
import type { HostRecord } from "@normalized:N&&&entry/src/main/ets/model/Models&";
export class SessionPage extends ViewPU {
    constructor(parent, params, __localStorage, elmtId = -1, paramsLambda = undefined, extraInfo) {
        super(parent, __localStorage, elmtId, extraInfo);
        if (typeof paramsLambda === "function") {
            this.paramsGenerator_ = paramsLambda;
        }
        this.pathStack = new NavPathStack();
        this.__address = new ObservedPropertySimplePU('', this, "address");
        this.__appId = new ObservedPropertySimplePU(0, this, "appId");
        this.__title = new ObservedPropertySimplePU('', this, "title");
        this.__step = new ObservedPropertySimplePU(RtspStep.IDLE, this, "step");
        this.__status = new ObservedPropertySimplePU('准备启动', this, "status");
        this.__error = new ObservedPropertySimplePU('', this, "error");
        this.__running = new ObservedPropertySimplePU(false, this, "running");
        this.__pingCount = new ObservedPropertySimplePU(0, this, "pingCount");
        this.started = false;
        this.session = null;
        this.host = null;
        this.pingTimer = -1;
        this.setInitiallyProvidedValue(params);
        this.finalizeConstruction();
    }
    setInitiallyProvidedValue(params: SessionPage_Params) {
        if (params.pathStack !== undefined) {
            this.pathStack = params.pathStack;
        }
        if (params.address !== undefined) {
            this.address = params.address;
        }
        if (params.appId !== undefined) {
            this.appId = params.appId;
        }
        if (params.title !== undefined) {
            this.title = params.title;
        }
        if (params.step !== undefined) {
            this.step = params.step;
        }
        if (params.status !== undefined) {
            this.status = params.status;
        }
        if (params.error !== undefined) {
            this.error = params.error;
        }
        if (params.running !== undefined) {
            this.running = params.running;
        }
        if (params.pingCount !== undefined) {
            this.pingCount = params.pingCount;
        }
        if (params.started !== undefined) {
            this.started = params.started;
        }
        if (params.session !== undefined) {
            this.session = params.session;
        }
        if (params.host !== undefined) {
            this.host = params.host;
        }
        if (params.pingTimer !== undefined) {
            this.pingTimer = params.pingTimer;
        }
    }
    updateStateVars(params: SessionPage_Params) {
    }
    purgeVariableDependenciesOnElmtId(rmElmtId) {
        this.__address.purgeDependencyOnElmtId(rmElmtId);
        this.__appId.purgeDependencyOnElmtId(rmElmtId);
        this.__title.purgeDependencyOnElmtId(rmElmtId);
        this.__step.purgeDependencyOnElmtId(rmElmtId);
        this.__status.purgeDependencyOnElmtId(rmElmtId);
        this.__error.purgeDependencyOnElmtId(rmElmtId);
        this.__running.purgeDependencyOnElmtId(rmElmtId);
        this.__pingCount.purgeDependencyOnElmtId(rmElmtId);
    }
    aboutToBeDeleted() {
        this.__address.aboutToBeDeleted();
        this.__appId.aboutToBeDeleted();
        this.__title.aboutToBeDeleted();
        this.__step.aboutToBeDeleted();
        this.__status.aboutToBeDeleted();
        this.__error.aboutToBeDeleted();
        this.__running.aboutToBeDeleted();
        this.__pingCount.aboutToBeDeleted();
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
    private __appId: ObservedPropertySimplePU<number>;
    get appId() {
        return this.__appId.get();
    }
    set appId(newValue: number) {
        this.__appId.set(newValue);
    }
    private __title: ObservedPropertySimplePU<string>;
    get title() {
        return this.__title.get();
    }
    set title(newValue: string) {
        this.__title.set(newValue);
    }
    private __step: ObservedPropertySimplePU<RtspStep>;
    get step() {
        return this.__step.get();
    }
    set step(newValue: RtspStep) {
        this.__step.set(newValue);
    }
    private __status: ObservedPropertySimplePU<string>;
    get status() {
        return this.__status.get();
    }
    set status(newValue: string) {
        this.__status.set(newValue);
    }
    private __error: ObservedPropertySimplePU<string>;
    get error() {
        return this.__error.get();
    }
    set error(newValue: string) {
        this.__error.set(newValue);
    }
    private __running: ObservedPropertySimplePU<boolean>;
    get running() {
        return this.__running.get();
    }
    set running(newValue: boolean) {
        this.__running.set(newValue);
    }
    private __pingCount: ObservedPropertySimplePU<number>;
    get pingCount() {
        return this.__pingCount.get();
    }
    set pingCount(newValue: number) {
        this.__pingCount.set(newValue);
    }
    private started: boolean;
    private session: RtspSession | null;
    private host: HostRecord | null;
    private pingTimer: number;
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
            this.status = `正在启动应用「${this.title}」（/launch）…`;
            const launchRes = await NvHttp.launch(host, identity, this.appId, Codec.toHex(rikey), rikeyid, 1280, 720, 60);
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
        }
        catch (e) {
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
            }
            catch (e) {
                this.status = `会话已结束（/cancel 失败: ${(e as Error).message}）`;
            }
        }
        else {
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
    initialRender() {
        this.observeComponentCreation2((elmtId, isInitialRender) => {
            NavDestination.create(() => {
                this.observeComponentCreation2((elmtId, isInitialRender) => {
                    Column.create({ space: 14 });
                    Column.debugLine("entry/src/main/ets/pages/SessionPage.ets(139:7)", "entry");
                    Column.padding(16);
                }, Column);
                this.observeComponentCreation2((elmtId, isInitialRender) => {
                    Text.create(`${this.title}（ID ${this.appId}）`);
                    Text.debugLine("entry/src/main/ets/pages/SessionPage.ets(140:9)", "entry");
                    Text.fontSize(17);
                    Text.fontWeight(FontWeight.Bold);
                    Text.alignSelf(ItemAlign.Start);
                }, Text);
                Text.pop();
                this.observeComponentCreation2((elmtId, isInitialRender) => {
                    Text.create(this.stepLabel());
                    Text.debugLine("entry/src/main/ets/pages/SessionPage.ets(144:9)", "entry");
                    Text.fontSize(14);
                    Text.fontColor(this.step === RtspStep.PINGING ? '#27AE60' : '#333333');
                    Text.alignSelf(ItemAlign.Start);
                }, Text);
                Text.pop();
                this.observeComponentCreation2((elmtId, isInitialRender) => {
                    Text.create(this.status);
                    Text.debugLine("entry/src/main/ets/pages/SessionPage.ets(148:9)", "entry");
                    Text.fontSize(13);
                    Text.fontColor('#555555');
                    Text.alignSelf(ItemAlign.Start);
                }, Text);
                Text.pop();
                this.observeComponentCreation2((elmtId, isInitialRender) => {
                    If.create();
                    if (this.running) {
                        this.ifElseBranchUpdateFunction(0, () => {
                            this.observeComponentCreation2((elmtId, isInitialRender) => {
                                Text.create(`SS_PING 已发送：${this.pingCount} 组（视频+音频各 1 个/组，每 500ms）`);
                                Text.debugLine("entry/src/main/ets/pages/SessionPage.ets(153:11)", "entry");
                                Text.fontSize(13);
                                Text.fontColor('#27AE60');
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
                    if (this.error !== '') {
                        this.ifElseBranchUpdateFunction(0, () => {
                            this.observeComponentCreation2((elmtId, isInitialRender) => {
                                Text.create(this.error);
                                Text.debugLine("entry/src/main/ets/pages/SessionPage.ets(159:11)", "entry");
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
                    Button.createWithLabel(this.running ? '结束会话' : '返回');
                    Button.debugLine("entry/src/main/ets/pages/SessionPage.ets(164:9)", "entry");
                    Button.width('100%');
                    Button.backgroundColor(this.running ? '#E74C3C' : '#95A5A6');
                    Button.onClick(() => {
                        if (this.running) {
                            this.stopSession();
                        }
                        else {
                            this.pathStack.pop();
                        }
                    });
                }, Button);
                Button.pop();
                Column.pop();
            }, { moduleName: "entry", pagePath: "entry/src/main/ets/pages/SessionPage" });
            NavDestination.title('串流会话');
            NavDestination.onReady((ctx: NavDestinationContext) => {
                this.pathStack = ctx.pathStack;
                const p = ctx.pathInfo.param as SessionParams;
                if (p instanceof SessionParams) {
                    this.address = p.address;
                    this.appId = p.appId;
                    this.title = p.title;
                    this.start();
                }
            });
            NavDestination.debugLine("entry/src/main/ets/pages/SessionPage.ets(138:5)", "entry");
        }, NavDestination);
        NavDestination.pop();
    }
    rerender() {
        this.updateDirtyElements();
    }
    public __resetStateVarsOnReuse__Internal(params: Object): void {
    }
}
