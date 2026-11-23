import Parser from 'rss-parser';

const parser = new Parser();
const feed = 'https://www.federalreserve.gov/feeds/press_monetary.xml';
let cached;
let pending;

async function load() {
  if (cached && Date.now() - cached.at < 300_000) return cached;
  pending ??= (async () => {
    const response = await fetch(feed, { signal: AbortSignal.timeout(3500), redirect: 'error' });
    if (!response.ok) throw new Error('Fed feed unavailable');
    const data = await parser.parseString(await response.text());
    return cached = { at: Date.now(), items: data.items.slice(0, 8).flatMap(item => {
      try {
        const url = new URL(item.link);
        return url.origin === 'https://www.federalreserve.gov' && item.title
          ? [{ url: url.href, title: item.title, date: item.isoDate || '' }] : [];
      } catch {
        return [];
      }
    }) };
  })().finally(() => { pending = undefined; });
  try {
    return await pending;
  } catch {
    return cached ? { ...cached, stale: true } : { items: [], stale: true };
  }
}

export async function monetaryNews(escape) {
  const { items, stale } = await load();
  return `<section><h2>Notizie macro · Federal Reserve</h2>
${stale ? '<p role="status">Aggiornamento del feed non disponibile.</p>' : ''}
<ul>${items.map(item => `<li><a href="${escape(item.url)}" target="_blank" rel="noopener noreferrer">${escape(item.title)}</a> ${escape(item.date.slice(0, 10))}</li>`).join('')}</ul></section>`;
}
