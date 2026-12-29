import { useState } from "react";
import { ArrowRight, Check, Plus } from "lucide-react";
import { Button } from "../ufuk/components/ui/primitives.jsx";
import { Reveal } from "../ufuk/components/motion.jsx";
import { Section } from "../ufuk/ground.jsx";
import { connectedHere } from "../lib/router.js";

const hostname = (value) => { try { return new URL(value).hostname; } catch { return ""; } };

/** İlk kurulumda sırayla bağlanacak hazır hesaplar. Adresler sunucudaki şablonlarla aynıdır (src/sites.js). */
const ACCOUNTS = [
  { url: "https://ubys.bartin.edu.tr/", name: "ÜBYS", gives: "Vize ve final notların, ders duyuruların ve ekleri", how: "ÜBYS kullanıcı adın ve şifrenle. SMS gelirse kodunu da yazarsın." },
  { url: "https://sanalogrenme.bartin.edu.tr", name: "Sanal Öğrenme", gives: "Ödevler, kısa sınavlar, ders dosyaları ve duyurular", how: "Sanal Öğrenme kullanıcı adın ve şifrenle." },
  { url: "https://ogreniyorum.net/mooc/", name: "Öğreniyorum.net", gives: "Haftalık ders içerikleri, ödevler ve bildirimler", how: "Öğreniyorum kullanıcı adın ve şifrenle." },
  { url: "https://classroom.google.com/", name: "Google Classroom", gives: "Classroom ödevlerin, materyallerin ve duyuruların", how: "Google hesabınla. Kadran adımları sırayla gösterir." },
  { url: "https://btbs.bartin.edu.tr/", name: "BTBS duyuruları", gives: "Bölüm duyuruları. ÜBYS de bağlıysa sınav gün, saat ve dersliklerin", how: "Giriş gerekmez, tek dokunuş yeter.", open: true },
];

export const siteFor = (sites, url) => sites.find((site) => (site.hostname || hostname(site.url || "")) === hostname(url));
export const connected = (site) => Boolean(site) && site.login !== "missing" && site.error !== "auth";
export const waitingAccounts = (sites) => ACCOUNTS.filter((account) => !connected(siteFor(sites, account.url)));

export function ConnectAccounts({ sites, onSiteAction, navigate, onOther }) {
  const [busy, setBusy] = useState("");
  const done = ACCOUNTS.length - waitingAccounts(sites).length;
  async function connect(account) {
    const site = siteFor(sites, account.url);
    if (site) return navigate(`baglan/${encodeURIComponent(site.id)}`);
    setBusy(account.url);
    try {
      const result = await onSiteAction("save", { name: "", base_url: account.url, pages: [], wants: [] }, { retryBusy: true });
      if (!result?.site) return;
      if (account.open) await onSiteAction("test", { id: result.site }, { retryBusy: true });
      else connectedHere.add(result.site), navigate(`baglan/${encodeURIComponent(result.site)}`);
    } finally {
      setBusy("");
    }
  }
  return (
    <Section title="Hesaplarını bağla" note={`${done} / ${ACCOUNTS.length} bağlı`}>
      <p className="dim mt-4! mb-6! max-w-[62ch]">Kullandıklarını seç, ötekileri boş bırak. Şifren yalnızca giriş için ilgili siteye gider, Kadran’da saklanmaz.</p>
      <div className="accounts">
        {ACCOUNTS.map((account, i) => {
          const site = siteFor(sites, account.url), ok = connected(site);
          return (
            <Reveal key={account.url} i={i}>
              <section className="glass account" data-ok={ok || undefined}>
                <h3>{account.name}</h3>
                <p>{account.gives}</p>
                <p className="dim small">{ok ? "Bağlı. Yeni kayıtlar kendiliğinden gelir." : account.how}</p>
                {ok ? <span className="account-ok"><Check size={17} aria-hidden="true" /> Bağlı</span>
                  : <Button size="sm" icon={ArrowRight} busy={busy === account.url} disabled={Boolean(busy)} aria-label={`${account.name}, ${site ? "girişi tamamla" : "bağla"}`} onClick={() => connect(account)}>{account.open ? "Ekle" : site ? "Girişi tamamla" : "Bağla"}</Button>}
              </section>
            </Reveal>
          );
        })}
        <Reveal i={ACCOUNTS.length}>
          <section className="glass account">
            <h3>Başka bir okul veya site</h3>
            <p>Başka bir okulun Moodle’ı, haber sitesi, RSS akışı veya herhangi bir sayfa</p>
            <p className="dim small">Adresini yapıştır, Kadran neyi okuyabildiğini gösterir.</p>
            <Button size="sm" variant="line" icon={Plus} onClick={onOther}>Adres ekle</Button>
          </section>
        </Reveal>
      </div>
    </Section>
  );
}
