import test from 'node:test';
import assert from 'node:assert/strict';
import { activityEntry, emptyState, makeItem, mergeSnapshot, parsePage, flushQueue } from '../src/core.js';
import { moodleSnapshot } from '../src/moodle.js';
import { dashboard } from '../src/panel.js';
import { ogrenNotice } from '../src/ogren-notices.js';
import { PRESETS } from '../src/sites.js';

const now = Date.UTC(2026, 8, 1);
const base = 'https://ogreniyorum.net/mooc/index.php?do=';
const page = id => PRESETS['bartin-ogreniyorum'].pages.find(p => p.id === id);
const filters = ['okundu', 'okunmadi'].map(value => ({ title: value, url: base + 'bildirimler&durum=' + value }));
const empty = scope => ({ items: [], complete: [scope], errors: [] });
const config = { platforms: {
  sanal: { type: 'moodle', base_url: 'https://moodle.example.org', display_name: 'Dersler' },
  ogreniyorum: { type: 'webpages', base_url: 'https://ogreniyorum.net/mooc/', display_name: 'Öğreniyorum.net', pages: [page('bildirimler'), page('platform-duyurusu')] },
} };

test('Liste filtreleri ne duyuru ne kaldırma uyarısıdır, gerçek bağlantı ve satırlar korunur', async () => {
  const html = '<div class="content">' + filters.map(link => `<a href="${link.url}">${link.title}</a>`).join('') +
    '<table><tr><th>Başlık</th><th>Mesaj</th><th>Tarih</th></tr><tr><td>Örnek</td><td>Yanıt</td><td>02.04.2026</td></tr></table>';
  const parse = content => parsePage(content + '</div>', base + 'bildirimler&durum=all', page('bildirimler'));
  assert.deepEqual(parse(html).map(i => i.title), ['Örnek']);
  const real = parse(html + '<a href="index.php?do=bildirimler&id=42">İncele</a>');
  assert.equal(real.length, 2);
  assert.equal(real[1].links.length, 1);
  const legacy = makeItem('bildirimler', 'announcement-resources', 'announcement', 'Site', { url: base+'bildirimler', links: filters });
  const state = emptyState();
  const snapshot = { ...empty('bildirimler'), items: [legacy, ...parse(html)] };
  mergeSnapshot(state, 'ogreniyorum', snapshot, now);
  assert.equal(dashboard(config, state).sites.find(s => s.id === 'ogreniyorum').announcements.length, 1);
  mergeSnapshot(state, 'ogreniyorum', { ...snapshot, items: parse(html) }, now + 1, { notifyRemoved: true });
  assert.deepEqual(state.pending, {});
  state.pending.legacy = { id:'legacy', item:legacy, nextAttempt:0 };
  await flushQueue(state, { quota: () => 1, save:async () => {}, send:async () => { throw Error('yanlış bildirim'); } }, now + 2);
  assert.deepEqual(state.pending, {});
});

test('Başlık ve tarih eski karta e-posta çıkarmadan eklenir, sonraki değişiklik bildirilir', () => {
  const url = base+'anasayfa';
  const parse = title => parsePage(`<div class="announcement-card"><h4>Çevrim içi Eğitim Platformu</h4><p>${title}</p><p>Yayın: 28.09.2026</p></div>`, url, page('platform-duyurusu'))[0];
  const item = parse('Ders materyalleri açıldı');
  const legacy = { ...item, title:'Öğreniyorum.net duyurusu' };
  delete legacy.fields;
  const state = emptyState();
  const sync = (record, at) => mergeSnapshot(state,'ogreniyorum',{...empty(item.scope),items:[record]},at);
  sync(legacy,now);
  const [view] = dashboard(config,state).sites.find(s=>s.id === 'ogreniyorum').announcements;
  assert.equal(view.title, 'Ders materyalleri açıldı');
  assert.equal(view.date, '28.09.2026');
  assert.equal(sync(item,now+1),0);
  assert.equal(sync(parse('Materyal değişti'),now+2),1);
  assert.equal(sync(parse('Materyal değişti'),now+3),0);
  assert.equal(ogrenNotice({...legacy,body:'Duyuru: Son teslim 25.12.2026'}).fields,undefined);
  assert.equal(ogrenNotice({...legacy,body:'Konu\nYayın: 31.02.2026'}).fields,undefined);
  const [timed] = parsePage('<div class="announcement-card"><p>Dersler açıldı</p><time datetime="2026-10-02T08:00:00"></time></div>',url,page('platform-duyurusu'));
  assert.equal(timed.fields.Tarih,'02.10.2026');
});

test('Geçmişte eş kayıtları bir kez gösterir, ayrı ders, zaman, ayrıntı ve kimlikler korunur', () => {
  const state = emptyState();
  const entry = { platform:'sanal', type:'new', category:'other', course:'Ders', title:'Kaynak', detectedAt:now, sentAt:now, detail:'' };
  state.activity = [{},{},{course:'Başka'},{detectedAt:now+1},{detail:'Açıklama'},{category:'grade'}].map((extra,i)=>({...entry,id:String(i),...extra}));
  for(const id of ['1','2']) state.activity.push(activityEntry({ id:'n'+id, platform:'sanal',type:'new',detectedAt:now,
    item:makeItem('contents/3',id,'module','Kaynak',{course:'Ders'})},now));
  const view = dashboard(config,state);
  assert.equal(view.activity.length,7);
  assert.equal(state.activity.length,8);
  assert.ok(view.activity.every(entry => !('sourceKey' in entry)));
});

test('Moodle bölüm ve alt içerik aynıysa tek bildirim gider, aynı adlı bağımsız içerikler korunur', async () => {
  const platform = { ...config.platforms.sanal, token: 'fixture' };
  const data = {
    core_webservice_get_site_info:{ userid:1,functions:[{name:'core_course_get_contents'}] },
    core_enrol_get_users_courses:[{id:3,fullname:'Ders'}],
    core_course_get_contents:[{id:4,name:'Kaynak',modules:[{id:7,name:'Kaynak'},{id:8,name:'Kaynak'}]},
      {id:5,name:'Kaynak',summary:'Bağımsız bölüm açıklaması',modules:[]}],
  };
  const snapshot = await moodleSnapshot(platform,{ platform,request:async (_, {payload})=>({text:JSON.stringify(data[payload.wsfunction])}) },now);
  assert.deepEqual(snapshot.errors,[]);
  const state = emptyState();
  mergeSnapshot(state,'sanal',empty('contents/3'),now);
  assert.equal(mergeSnapshot(state,'sanal',snapshot,now+1),3);
  assert.deepEqual(Object.values(state.pending).map(e=>e.item.id),['contents/3/module/7','contents/3/module/8','contents/3/section/5']);
  assert.ok(state.platforms.sanal.items['contents/3/section/4']);
  assert.equal(mergeSnapshot(state,'sanal',snapshot,now+2),0);
});
