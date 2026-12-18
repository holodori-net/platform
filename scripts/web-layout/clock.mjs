// Loaded into the site's server (`node --import`) by run.mjs: the server's
// clock starts at LAYOUT_NOW and runs on from there, so what the pages work
// out from today (upcoming birthdays, ended gachas) is the same on every run.

const start = Date.parse(process.env.LAYOUT_NOW ?? '');
if (Number.isNaN(start)) throw new Error('LAYOUT_NOW is not a date');
const RealDate = Date;
const offset = start - RealDate.now();

globalThis.Date = class extends RealDate {
  /** @param {ConstructorParameters<DateConstructor>} args */
  constructor(...args) {
    if (args.length) super(...args);
    else super(RealDate.now() + offset);
  }
  static now() {
    return RealDate.now() + offset;
  }
};
