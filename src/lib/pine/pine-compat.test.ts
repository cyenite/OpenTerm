import assert from 'node:assert/strict';
import test from 'node:test';
import { Indicator, PineTS } from 'pinets';
import { dropNestedRequestSlices, pineCompatSource } from './pine-compat';

const hour = 3_600_000;

const candles = Array.from({ length: 300 }, (_, index) => {
  const close = 100 + Math.sin(index / 7) * 5;
  const openTime = Date.UTC(2026, 0, 1) + index * hour;
  return { openTime, open: close - 0.3, high: close + 1, low: close - 1, close, volume: 1000, closeTime: openTime + hour - 1, quoteAssetVolume: 0, numberOfTrades: 0, takerBuyBaseAssetVolume: 0, takerBuyQuoteAssetVolume: 0, ignore: 0 };
});

const provider = {
  configure() {},
  async getSymbolInfo(tickerId: string) {
    return { ticker: tickerId, tickerid: tickerId, description: tickerId, mintick: 0.01, pricescale: 100, timezone: 'Etc/UTC', session: '24x7', type: 'cfd' };
  },
  async getMarketData() {
    return candles;
  },
};

// As the worker runs a script: rewritten source, and no cut-down copies for nested requests.
async function run(source: string, isPatched = true) {
  const indicator = new Indicator(isPatched ? pineCompatSource(source) : source);
  if (isPatched) dropNestedRequestSlices(indicator.prepare());
  const context = await new PineTS(provider as never, 'SAMPLE', '60', candles.length).run(indicator);
  return context.plots as Record<string, { data: { value: unknown }[] }>;
}

const lastValue = (plots: Record<string, { data: { value: unknown }[] }>) => Object.values(plots)[0].data.at(-1)?.value;

const script = (body: string) => `//@version=6\nindicator("Test")\n${body}\n`;

test('a script\'s own name "context" is renamed in code only', () => {
  const source = script('type Swing\n    float context\nfloat context = close // context here\ns = Swing.new(context)\nplot(s.context, "context")');
  assert.equal(pineCompatSource(source), script('type Swing\n    float context_\nfloat context_ = close // context here\ns = Swing.new(context_)\nplot(s.context_, "context")'));
  assert.equal(pineCompatSource(script('context_ = 1\ncontext = 2\nplot(context + context_)')), script('context_ = 1\ncontext__ = 2\nplot(context__ + context_)'));
  assert.equal(pineCompatSource(script("contextual = 1\nplot(contextual, 'it\\'s context')")), script("contextual = 1\nplot(contextual, 'it\\'s context')"));
});

test('a comment after a switch without a subject is dropped, and no other', () => {
  assert.equal(pineCompatSource(script('x = switch  // "icon|rule" note\n    close > open => 1\n    => 0')), script('x = switch  \n    close > open => 1\n    => 0'));
  const kept = script('x = switch close > open // subject\n    true => 1\n    => 0\ny = "switch" // a string\nmy.switch // a field\nplot(x) // switch');
  assert.equal(pineCompatSource(kept), kept);
});

test('scripts PineTS refused run after the rewrite', async () => {
  const named = script('float context = close - close[12]\nplot(context)');
  await assert.rejects(run(named, false), /context/);
  assert.equal(typeof lastValue(await run(named)), 'number');
  const commented = script('x = switch // note\n    close > open => 1\n    => 0\nplot(x)');
  await assert.rejects(run(commented, false), /COMMENT/);
  assert.ok([0, 1].includes(lastValue(await run(commented)) as number));
});

// The rejections show the PineTS bug is still there; once they fail, the workaround can go.
test('request.security inside functions reached more than one way runs on the whole script', async () => {
  const twoCallers = script('inner(tf) => request.security(syminfo.tickerid, tf, close)\nouter(tf) => inner(tf)\nplot(inner("D"))\nplot(outer("D"))');
  const nested = script('inner(tf) => request.security(syminfo.tickerid, tf, close[1], lookahead = barmerge.lookahead_on)\nouter(tf) =>\n    c = inner(tf)\n    c * 2\nplot(outer("D"))');
  for (const source of [twoCallers, nested]) {
    await assert.rejects(run(source, false), /reading '0'/);
    assert.equal(typeof lastValue(await run(source)), 'number');
  }
});

test('top-level requests keep their cut-down copies', () => {
  const indicator = new Indicator(script('inner(tf) => request.security(syminfo.tickerid, tf, close)\nplot(inner("D"))\nplot(request.security(syminfo.tickerid, "D", open))'));
  const prepared = indicator.prepare();
  assert.equal(Object.keys(prepared.ltfSlices ?? {}).length, 2);
  dropNestedRequestSlices(prepared);
  assert.equal(Object.keys(prepared.ltfSlices ?? {}).length, 1);
});
