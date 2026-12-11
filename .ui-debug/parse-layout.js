const fs = require('fs');
const path = 'E:\\dev\\harmony_workspace\\SunshineClient\\.ui-debug\\poll.json';
const root = JSON.parse(fs.readFileSync(path, 'utf8'));

function walk(n, out) {
  if (!n || !n.attributes) return;
  const a = n.attributes;
  if (a.bundleName === 'com.example.sunshineclient' || a.type === 'TextInput' ||
      a.type === 'Button' || (a.text && a.text.length > 0)) {
    const label = a.text || a.placeholder || a.id || a.key || '';
    if (a.type === 'TextInput' || a.type === 'Button' || (a.text && a.text.trim().length > 0)) {
      out.push(`${a.bundleName || ''} | ${a.type} | "${label}" | focused=${a.focused} | bounds=${a.bounds}`);
    }
  }
  if (n.children) for (const c of n.children) walk(c, out);
}

const out = [];
walk(root, out);
console.log(out.join('\n'));





