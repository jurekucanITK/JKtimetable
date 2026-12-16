// Prenese iCal iz Wise Timetable skozi Anubis.
// 1) najprej navaden zahtevek z ne-brskalniškim User-Agentom (Anubis privzeto izziva samo "Mozilla" UA),
// 2) če to ne uspe, odpre stran v headless Chromiumu, počaka, da reši izziv,
//    in nato z istimi piškotki prenese datoteko.
import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';

const URL = process.env.ICS_URL;
const OUT = process.argv[2] || 'urnik.ics';
const ok = (t) => t.includes('BEGIN:VCALENDAR') && t.includes('BEGIN:VEVENT');

async function plain() {
  try {
    const r = await fetch(URL, { headers: { 'User-Agent': 'urnik-pwa/1.0 (osebni urnik, 1x dnevno)' } });
    const t = await r.text();
    if (r.ok && ok(t)) return t;
    console.log(`Navaden prenos ni uspel (HTTP ${r.status}), poskušam z brskalnikom …`);
  } catch (e) { console.log('Navaden prenos ni uspel:', e.message); }
  return null;
}

async function browser() {
  const b = await chromium.launch();
  try {
    const ctx = await b.newContext({ locale: 'sl-SI' });
    const page = await ctx.newPage();
    const origin = new globalThis.URL(URL).origin;
    await page.goto(origin + '/web/feri/', { waitUntil: 'domcontentloaded', timeout: 60000 });
    // Anubis stran ima naslov "Making sure you're not a bot!" — počakaj, da izgine.
    await page.waitForFunction(() => !/not a bot/i.test(document.title) && !document.querySelector('#anubis_challenge, script#anubis_challenge'),
      null, { timeout: 90000, polling: 1000 });
    await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {});
    const r = await ctx.request.get(URL, { timeout: 60000 });
    const t = await r.text();
    if (!ok(t)) throw new Error(`Odgovor ni iCal (HTTP ${r.status()}): ${t.slice(0, 200)}`);
    return t;
  } finally { await b.close(); }
}

const text = (await plain()) ?? (await browser());
await writeFile(OUT, text);
console.log(`Shranjeno: ${OUT} (${(text.match(/BEGIN:VEVENT/g) || []).length} dogodkov)`);
