import preferences from "@ohos:data.preferences";
import type common from "@ohos:app.ability.common";
import { HostRecord } from "@normalized:N&&&entry/src/main/ets/model/Models&";
import type { HostRecordJson } from "@normalized:N&&&entry/src/main/ets/model/Models&";
/**
 * 已配对/已添加主机的持久化存储（preferences）。
 * 以 `host_<address>` 存单条 JSON，`host_addrs` 存地址索引（逗号分隔）。
 */
export class HostStore {
    private static async store(context: common.Context): Promise<preferences.Preferences> {
        return await preferences.getPreferences(context, 'sunshine_hosts');
    }
    static async load(context: common.Context): Promise<HostRecord[]> {
        const store = await HostStore.store(context);
        const addrsRaw = await store.get('host_addrs', '');
        const addrsText = typeof addrsRaw === 'string' ? addrsRaw : '';
        const out: HostRecord[] = [];
        const addrs = addrsText === '' ? [] : addrsText.split(',');
        for (let i = 0; i < addrs.length; i++) {
            const addr = addrs[i];
            if (addr === '') {
                continue;
            }
            const raw = await store.get(`host_${addr}`, '');
            const text = typeof raw === 'string' ? raw : '';
            if (text === '') {
                continue;
            }
            const json = JSON.parse(text) as HostRecordJson;
            out.push(HostRecord.fromJson(json));
        }
        return out;
    }
    static async findByAddress(context: common.Context, address: string): Promise<HostRecord | null> {
        const all = await HostStore.load(context);
        for (let i = 0; i < all.length; i++) {
            if (all[i].address === address) {
                return all[i];
            }
        }
        return null;
    }
    static async saveRecord(context: common.Context, record: HostRecord): Promise<void> {
        const store = await HostStore.store(context);
        await store.put(`host_${record.address}`, JSON.stringify(record.toJson()));
        const addrsRaw = await store.get('host_addrs', '');
        const addrsText = typeof addrsRaw === 'string' ? addrsRaw : '';
        const addrs = addrsText === '' ? [] : addrsText.split(',');
        if (addrs.indexOf(record.address) < 0) {
            addrs.push(record.address);
            await store.put('host_addrs', addrs.join(','));
        }
        await store.flush();
    }
    static async remove(context: common.Context, address: string): Promise<void> {
        const store = await HostStore.store(context);
        await store.delete(`host_${address}`);
        const addrsRaw = await store.get('host_addrs', '');
        const addrsText = typeof addrsRaw === 'string' ? addrsRaw : '';
        const addrs = addrsText === '' ? [] : addrsText.split(',');
        const kept: string[] = [];
        for (let i = 0; i < addrs.length; i++) {
            if (addrs[i] !== address && addrs[i] !== '') {
                kept.push(addrs[i]);
            }
        }
        await store.put('host_addrs', kept.join(','));
        await store.flush();
    }
}
