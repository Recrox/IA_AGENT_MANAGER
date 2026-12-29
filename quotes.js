// Stock prices from Yahoo Finance: free and without a key, but unofficial, so it can change or stop one day.
export const RANGES = { '1d': '2m', '5d': '15m', '1mo': '60m', '6mo': '1d', '1y': '1d', '5y': '1wk' };
const SYMBOL = /^[\w.^=&-]{1,20}$/;
const fail = (status, message) => Object.assign(new Error(message), { status });

async function yahoo(path) {
  let response;
  try {
    response = await fetch(`https://query1.finance.yahoo.com/${path}`, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(8000) });
    if (response.ok) return await response.json();
  } catch { throw fail(502, 'Yahoo Finance est injoignable'); }
  if (response.status === 404) throw fail(404, 'Valeur introuvable');
  throw fail(502, response.status === 429 ? 'Yahoo Finance limite les demandes, réessayez dans une minute' : `Yahoo Finance a répondu ${response.status}`);
}

export function createMarket(ask = yahoo) {
  const cache = new Map();
  function cached(path, seconds) {
    const known = cache.get(path);
    if (known && Date.now() - known.at < seconds * 1000) return known.result;
    if (cache.size > 200) cache.delete(cache.keys().next().value);
    const result = ask(path);
    cache.set(path, { at: Date.now(), result });
    return result;
  }

  async function quote(symbol, range) {
    const data = await cached(`v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${RANGES[range]}`, range === '1d' ? 12 : 60);
    const found = data.chart?.result?.[0];
    if (!found) throw fail(404, 'Valeur introuvable');
    const { meta, timestamp = [], indicators } = found;
    const closes = indicators.quote[0].close ?? [];
    const points = timestamp.map((time, i) => [time, closes[i]]).filter(([, close]) => typeof close === 'number');
    const hours = meta.currentTradingPeriod?.regular;
    // The day being drawn, which is the previous one until the market opens.
    const day = range === '1d' ? meta.tradingPeriods?.[0]?.[0] ?? hours : null;
    const now = Date.now() / 1000;
    return {
      symbol, range, points,
      name: meta.longName ?? meta.shortName ?? symbol,
      exchange: meta.fullExchangeName ?? '',
      currency: meta.instrumentType === 'INDEX' ? 'points' : meta.currency ?? '',
      price: meta.regularMarketPrice, time: meta.regularMarketTime,
      base: meta.chartPreviousClose ?? points[0]?.[1] ?? meta.regularMarketPrice,
      session: day && [day.start, day.end],
      // On a public holiday the hours alone would claim that the market is open.
      open: Boolean(hours) && now >= hours.start && now < hours.end && now - meta.regularMarketTime < 1800,
    };
  }

  return {
    // One unknown or failing symbol never hides the others.
    quotes(symbols, range) {
      const list = (symbols ?? '').split(',');
      if (!Object.hasOwn(RANGES, range)) throw fail(400, 'Période inconnue');
      if (list.length > 12 || !list.every((symbol) => SYMBOL.test(symbol))) throw fail(400, 'Valeur invalide');
      return Promise.all(list.map((symbol) => quote(symbol, range).catch((error) => {
        if (!error.status) throw error;
        return { symbol, range, error: error.message };
      })));
    },
    async search(words) {
      const query = (words ?? '').trim();
      if (!query || query.length > 60) throw fail(400, 'Recherche invalide');
      const { quotes = [] } = await cached(`v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=10&newsCount=0`, 300);
      return quotes.filter((q) => SYMBOL.test(q.symbol)).map((q) => ({ symbol: q.symbol, name: q.longname ?? q.shortname ?? q.symbol, exchange: q.exchDisp ?? '' }));
    },
  };
}
