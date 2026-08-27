export class TokenStore {
  constructor() {
    this.tokens = new Map();
  }

  ensure(mint, payload) {
    if (!this.tokens.has(mint)) {
      this.tokens.set(mint, {
        mint,
        createdAt: payload.tsMs || Date.now(),
        devKey: payload.traderPublicKey,
        metadata: payload,
        name: payload?.name ?? payload?.symbol ?? null,
        state: "OBSERVING",
        decisions: [],
        metrics: {},
      });
    }
    return this.tokens.get(mint);
  }

  update(mint, update) {
    const token = this.tokens.get(mint);
    if (!token) return null;
    Object.assign(token, update);
    return token;
  }

  all() {
    return Array.from(this.tokens.values());
  }

  get(mint) {
    return this.tokens.get(mint);
  }
}
