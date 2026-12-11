const fs = require('fs');
const path = 'D:/Sunshine/config/sunshine_state.json';
const raw = fs.readFileSync(path, 'utf8');
const j = JSON.parse(raw);
const devs = Array.isArray(j.root.named_devices) ? j.root.named_devices : [];
const kept = [];
const removed = [];
for (const d of devs) {
  const b64 = String(d.cert || '').replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '');
  const derLen = Math.floor(b64.length * 3 / 4);
  if (derLen > 1000) {
    removed.push(d.name + ' (der=' + derLen + ')');
  } else {
    kept.push(d);
  }
}
j.root.named_devices = kept;
fs.writeFileSync(path, JSON.stringify(j, null, 4), 'utf8');
console.log('PURGE: removed ' + removed.length + ' RSA4096 record(s): ' + removed.join(', '));
console.log('PURGE: kept ' + kept.length + ' record(s): ' + kept.map(d => d.name).join(', '));
