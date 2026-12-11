/**
 * 轻量 XML 解析器：面向 Sunshine 扁平 XML 响应（<root status_code="200"><a>..</a></root>）。
 * 逐字符扫描实现，不依赖 DOM。
 */
export class XmlElement {
    name: string;
    attrs: Map<string, string> = new Map();
    children: XmlElement[] = [];
    text: string = '';
    constructor(name: string) {
        this.name = name;
    }
    attr(name: string): string {
        const v = this.attrs.get(name);
        return v === undefined ? '' : v;
    }
    attrInt(name: string): number {
        const v = this.attr(name);
        const n = parseInt(v, 10);
        return Number.isNaN(n) ? -1 : n;
    }
    firstChild(name: string): XmlElement | null {
        for (let i = 0; i < this.children.length; i++) {
            if (this.children[i].name === name) {
                return this.children[i];
            }
        }
        return null;
    }
    childrenByName(name: string): XmlElement[] {
        const out: XmlElement[] = [];
        for (let i = 0; i < this.children.length; i++) {
            if (this.children[i].name === name) {
                out.push(this.children[i]);
            }
        }
        return out;
    }
    childText(name: string): string {
        const c = this.firstChild(name);
        return c === null ? '' : c.text.trim();
    }
    childInt(name: string, defaultValue: number): number {
        const t = this.childText(name);
        if (t === '') {
            return defaultValue;
        }
        const n = parseInt(t, 10);
        return Number.isNaN(n) ? defaultValue : n;
    }
}
export class XmlLite {
    static parse(input: string): XmlElement {
        const s = input;
        let i = 0;
        const stack: XmlElement[] = [];
        let root: XmlElement | null = null;
        while (i < s.length) {
            if (s.charAt(i) !== '<') {
                i += 1;
                continue;
            }
            if (s.startsWith('<?', i)) {
                const e = s.indexOf('?>', i);
                i = e < 0 ? s.length : e + 2;
                continue;
            }
            if (s.startsWith('<!--', i)) {
                const e = s.indexOf('-->', i);
                i = e < 0 ? s.length : e + 3;
                continue;
            }
            if (s.startsWith('<!', i)) {
                const e = s.indexOf('>', i);
                i = e < 0 ? s.length : e + 1;
                continue;
            }
            if (s.startsWith('</', i)) {
                const e = s.indexOf('>', i);
                if (stack.length > 0) {
                    stack.pop();
                }
                i = e < 0 ? s.length : e + 1;
                continue;
            }
            const e = s.indexOf('>', i);
            if (e < 0) {
                break;
            }
            let tag = s.substring(i + 1, e);
            const selfClosing = tag.endsWith('/');
            if (selfClosing) {
                tag = tag.substring(0, tag.length - 1);
            }
            const el = XmlLite.parseTag(tag);
            if (root === null) {
                root = el;
                if (!selfClosing) {
                    stack.push(el);
                    const next = s.indexOf('<', e + 1);
                    if (next > e + 1) {
                        el.text = XmlLite.unescape(s.substring(e + 1, next));
                    }
                    i = next < 0 ? s.length : next;
                }
                else {
                    i = e + 1;
                }
                continue;
            }
            const parent = stack.length > 0 ? stack[stack.length - 1] : undefined;
            if (parent !== undefined) {
                parent.children.push(el);
            }
            if (!selfClosing) {
                stack.push(el);
                const next = s.indexOf('<', e + 1);
                if (next > e + 1) {
                    el.text = XmlLite.unescape(s.substring(e + 1, next));
                }
                i = next < 0 ? s.length : next;
            }
            else {
                i = e + 1;
            }
        }
        if (root === null) {
            throw new Error('XML 解析失败：未找到根元素');
        }
        return root;
    }
    private static parseTag(tag: string): XmlElement {
        const trimmed = tag.trim();
        let i = 0;
        while (i < trimmed.length && !XmlLite.isSpace(trimmed.charAt(i))) {
            i += 1;
        }
        const el = new XmlElement(trimmed.substring(0, i));
        while (i < trimmed.length) {
            while (i < trimmed.length && XmlLite.isSpace(trimmed.charAt(i))) {
                i += 1;
            }
            if (i >= trimmed.length) {
                break;
            }
            const eq = trimmed.indexOf('=', i);
            if (eq < 0) {
                break;
            }
            const name = trimmed.substring(i, eq).trim();
            let j = eq + 1;
            while (j < trimmed.length && XmlLite.isSpace(trimmed.charAt(j))) {
                j += 1;
            }
            const quote = trimmed.charAt(j);
            let value = '';
            if (quote === '"' || quote === '\'') {
                const end = trimmed.indexOf(quote, j + 1);
                value = end < 0 ? trimmed.substring(j + 1) : trimmed.substring(j + 1, end);
                i = end < 0 ? trimmed.length : end + 1;
            }
            else {
                let k = j;
                while (k < trimmed.length && !XmlLite.isSpace(trimmed.charAt(k))) {
                    k += 1;
                }
                value = trimmed.substring(j, k);
                i = k;
            }
            el.attrs.set(name, XmlLite.unescape(value));
        }
        return el;
    }
    private static isSpace(c: string): boolean {
        return c === ' ' || c === '\t' || c === '\r' || c === '\n';
    }
    private static unescape(s: string): string {
        if (s.indexOf('&') < 0) {
            return s;
        }
        let r = s;
        r = r.replace(/&lt;/g, '<');
        r = r.replace(/&gt;/g, '>');
        r = r.replace(/&quot;/g, '"');
        r = r.replace(/&apos;/g, '\'');
        r = r.replace(/&#(\d+);/g, (m: string, d: string): string => String.fromCharCode(parseInt(d, 10)));
        r = r.replace(/&amp;/g, '&');
        return r;
    }
}
