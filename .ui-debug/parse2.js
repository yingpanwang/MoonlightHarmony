const fs = require('fs');
const file = process.argv[2];
const d = JSON.parse(fs.readFileSync(file, 'utf8'));
const rows = [];
function walk(n) {
  if (!n) return;
  const a = n.attributes || {};
  if ((a.text && a.text.length) || (a.id && a.id.length)) {
    rows.push({ t: a.text || '', id: a.id || '', b: a.bounds || '', c: (a.inputType !== undefined ? ('inputType=' + a.inputType) : '') });
  }
  (n.children || []).forEach(walk);
}
walk(d);
console.log(rows.map(r => `text="${r.t}" id=${r.id} ${r.c} bounds=${r.b}`).join('\n'));
