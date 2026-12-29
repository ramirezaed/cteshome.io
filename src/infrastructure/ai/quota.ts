const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export class QuotaExceededError extends Error {
  constructor() {
    super('Se alcanzó el límite diario de llamadas a Gemini');
    this.name = 'QuotaExceededError';
  }
}

/** Espacia las llamadas (RPM) y corta al llegar al tope diario. Estado en memoria. */
export class RequestQuota {
  private nextSlot = 0;
  private day = '';
  private used = 0;

  constructor(
    private readonly perMinute: number,
    private readonly perDay: number,
    private readonly now: () => number = Date.now,
    private readonly wait: (ms: number) => Promise<void> = sleep,
  ) {}

  async acquire(): Promise<void> {
    // Google reinicia la cuota diaria a medianoche del Pacífico.
    const today = new Date(this.now()).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
    if (today !== this.day) {
      this.day = today;
      this.used = 0;
    }
    if (this.used >= this.perDay) throw new QuotaExceededError();
    this.used += 1;
    const slot = Math.max(this.now(), this.nextSlot);
    this.nextSlot = slot + Math.ceil(60_000 / this.perMinute);
    await this.wait(slot - this.now());
  }
}
