(() => {
  const newYorkHour = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23'
  });

  function closureFor(wallet, now = Date.now()) {
    // Regular XAUUSD quote hours observed on this demo server. A valid quote
    // always takes precedence over the schedule, including exceptional sessions.
    if (wallet?.feed_ready || wallet?.broker_server !== 'MetaQuotes-Demo' ||
        wallet.environment !== 'demo' || !Number.isFinite(now)) return null;

    const date = new Date(now);
    const day = date.getUTCDay();
    const midnight = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    const hour = 3600000;
    const dayMs = 24 * hour;
    const close = midnight + 21 * hour;

    if (day !== 0 && day !== 6 && now < close) return null;
    const reopenDate = midnight + (day === 5 ? 2 : day === 6 ? 1 : 0) * dayMs;
    const summerCandidate = reopenDate + 22 * hour;
    const reopensAt = Number(newYorkHour.format(summerCandidate)) === 18
      ? summerCandidate : summerCandidate + hour;
    return now < reopensAt ? {reopensAt} : null;
  }

  function countdown(reopensAt, now = Date.now()) {
    const minutes = Math.max(0, Math.ceil((reopensAt - now) / 60000));
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor(minutes / 60) % 24;
    return [days && days + 'd', (days || hours) && hours + 'h', minutes % 60 + 'm']
      .filter(Boolean).join(' ');
  }

  function closedLabel(wallet, translate, now = Date.now()) {
    const closure = closureFor(wallet, now);
    return closure
      ? translate('Market closed') + ' · ' + translate('Expected reopening in') + ' ' + countdown(closure.reopensAt, now)
      : '';
  }

  globalThis.TreasuryMarketHours = Object.freeze({closureFor, countdown, closedLabel});
})();
