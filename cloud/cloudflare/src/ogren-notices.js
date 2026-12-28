// Öğreniyorum aynı sayfada duyuru satırlarını ve listeyi süzen bağlantıları sunuyor.
function action(value) {
  if (!value || !value.includes("ogreniyorum.net") || !URL.canParse(value)) return '';
  const url = new URL(value);
  return url.hostname === 'ogreniyorum.net' && url.pathname === '/mooc/index.php' ? url.searchParams.get('do') : '';
}

export function isNoticeFilter(value) {
  if (action(value) !== 'bildirimler') return false;
  const params = new URL(value).searchParams;
  return [...params.keys()].every(key => ['do', 'durum', 'page', 'sayfa'].includes(key));
}

const datePattern = /\b(?:(\d{1,2})[./-](\d{1,2})[./-](\d{4})|(\d{4})-(\d\d)-(\d\d))(?=T|\b)/;
const published = /^(?:yay[ıi]n(?:lanma)?|duyuru|eklenme|paylaşım|oluşturma)(?: tarihi)?\s*[:–-]?\s*(?=\d)|^tarih\s*[:–-]\s*(?=\d)/iu;
export function publicationDate(value) {
  const match = datePattern.exec(value || '');
  if (!match) return '';
  const day = Number(match[1] || match[6]), month = Number(match[2] || match[5]), year = Number(match[3] || match[4]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCDate() !== day || date.getUTCMonth() !== month - 1 || date.getUTCFullYear() !== year) return '';
  return [String(day).padStart(2, '0'), String(month).padStart(2, '0'), year].join('.');
}

// Aynı işlem eski kayıtlara da uygulanır. Teslim tarihi yayın tarihi sayılmaz.
export function ogrenNotice(item) {
  if (item?.kind !== 'announcement') return item;
  const page = action(item.url);
  if (page === 'bildirimler') {
    const links = (item.links || []).filter(link => !isNoticeFilter(link.url));
    if (item.id?.endsWith('/announcement-resources')) {
      if (!links.length && !item.files?.length) return null;
      return { ...item, links, title: 'Öğreniyorum.net duyuru ekleri' };
    }
    return links.length === item.links?.length || !item.links ? item : { ...item, links };
  }
  if (page !== 'anasayfa' || !item.id?.endsWith('/text')) return item;
  const lines = (item.body || '').split('\n').map(line => line.trim()).filter(Boolean);
  const label = lines.find(line => published.test(line) && publicationDate(line));
  const date = item.fields?.Tarih || publicationDate(label);
  const heading = lines.find(line => line !== label && !/^(?:çevrim\s*içi eğitim platformu|(?:öğreniyorum|ogreniyorum)\.net(?: duyurusu)?|duyurular?|platform duyurusu|https?:\/\/\S+)$/iu.test(line));
  const title = heading ? heading.length > 145 ? heading.slice(0, 144).trimEnd() + '…' : heading : 'Öğreniyorum.net platform duyurusu';
  return { ...item, title, ...(date ? { fields: { ...item.fields, Tarih: date } } : {}) };
}
