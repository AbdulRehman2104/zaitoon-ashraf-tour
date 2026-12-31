// Checks tour-data.js: every arrow leads somewhere, every place has its photo and can be reached.   Usage:  node check-tour.mjs
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const root = dirname(fileURLToPath(import.meta.url)), w = {};
new Function('window', readFileSync(join(root, 'src/js/tour-data.js'), 'utf8'))(w);
const D = w.TOUR_DATA, all = D.parks.flatMap(p => p.scenes), ids = new Map(all.map(s => [s.id, s])), bad = [];
const wrap = a => ((a + 540) % 360) - 180;
if (ids.size !== all.length) bad.push('an id is used twice');
for (const s of all) {
  if (s.image !== `photos/${s.id}.js` || s.thumb !== `thumbs/${s.id}.jpg`) bad.push(`${s.id}: photo name does not match`);
  for (const f of [`photos/${s.id}.jpg`, `thumbs/${s.id}.jpg`]) if (!existsSync(join(root, 'src', f))) bad.push(`${s.id}: ${f} is missing`);
  const hd = join(root, 'src/hd', s.id); if (!existsSync(hd) || readdirSync(hd).length !== 32) bad.push(`${s.id}: sharp photo is not complete`);
  for (const n of [s.night, s.nightNear]) if (n && !ids.has(n)) bad.push(`${s.id}: night photo "${n}" does not exist`);
  for (const h of s.hotspots) {
    if (h.type === 'link' && !ids.has(h.to)) bad.push(`${s.id}: arrow to "${h.to}", which does not exist`);
    if (h.type === 'link' && !(ids.get(h.to)?.hotspots || []).some(b => b.to === s.id) ) bad.push(`note  ${s.id} -> ${h.to}: no direct arrow back`);
    if (h.then && !(ids.get(h.to)?.hotspots || []).some(b => b.to === h.then)) bad.push(`${s.id}: no arrow from ${h.to} on to "${h.then}"`);
    if (s.limit && (h.yaw < s.limit[0] || h.yaw > s.limit[1])) bad.push(`${s.id}: "${h.label || h.title}" is outside the part that is shown`);
    if (Math.abs(h.pitch) > 60) bad.push(`${s.id}: "${h.label || h.title}" is too high or low`);
  }
  s.hotspots.forEach((a, i) => s.hotspots.slice(i + 1).forEach(b => { if (Math.hypot(wrap(a.yaw - b.yaw), a.pitch - b.pitch) < 9) bad.push(`${s.id}: "${a.label || a.title}" and "${b.label || b.title}" are close together`); }));
}
const seen = new Set(), walk = id => { if (seen.has(id)) return; seen.add(id); [ids.get(id).night, ids.get(id).nightNear].forEach(n => n && ids.has(n) && walk(n)); ids.get(id).hotspots.forEach(h => h.to && ids.has(h.to) && walk(h.to)); };
walk(D.parks[0].firstScene); for (const id of ids.keys()) if (!seen.has(id)) bad.push(`${id}: cannot be reached by walking`);
for (const id of [...D.kiosk.tour, D.kiosk.homeScene, ...D.parks.flatMap(p => [p.firstScene, p.picture || p.firstScene])]) if (!ids.has(id)) bad.push(`"${id}" is asked for but does not exist`);
// rooms of the building overview
for (const p of D.parks) {
  const rs = p.rooms || [], names = new Set(rs.map(r => r.id));
  if (names.size !== rs.length) bad.push(`${p.id}: a room id is used twice`);
  for (const r of rs) {
    if (!p.scenes.some(s => s.id === r.enter && s.room === r.id)) bad.push(`${p.id}: room "${r.name}" opens at "${r.enter}", which is not one of its places`);
    if (!r.type || !r.text) bad.push(`${p.id}: room "${r.name}" has no type or text`);
    if (!r.at || Math.abs(r.at[0]) > 6.1 || r.at[1] < -5.1 || r.at[1] > 4.5) bad.push(`${p.id}: room "${r.name}" stands outside the building`);
  }
  for (const s of p.scenes) if (s.room && !names.has(s.room)) bad.push(`${s.id}: room "${s.room}" does not exist on this floor`);
}
console.log(`${ids.size} places, ${all.reduce((n, s) => n + s.hotspots.length, 0)} arrows and info points`); console.log(bad.join('\n') || 'everything fits together');
