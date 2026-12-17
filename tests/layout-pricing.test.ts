import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateDocumentQuote, resolveDuplexEdge } from '../src/shared/pricing';
import type { PricingRule, PrintDocumentSettings } from '../src/shared/types';

test('16 pages in one colour sheet cost one sheet rate', () => {
  const pricing = { a4ColorSingle: 8 } as PricingRule;
  const settings: PrintDocumentSettings = {
    paperSize: 'A4', colorMode: 'color', sides: 'single', orientation: 'portrait',
    detectedOrientation: 'portrait', duplexEdge: 'auto', copies: 1, pageRange: 'all', pagesPerSheet: 16
  };
  const quote = calculateDocumentQuote(16, settings, pricing);
  assert.equal(quote.totalPhysicalSheets, 1);
  assert.equal(quote.lineTotal, 8);
  assert.equal(calculateDocumentQuote(17, settings, pricing).totalPhysicalSheets, 2);
});
test('automatic duplex follows orientation', () => {
  assert.equal(resolveDuplexEdge('double', 'auto', 'portrait'), 'long-edge');
  assert.equal(resolveDuplexEdge('double', 'auto', 'landscape'), 'short-edge');
  assert.equal(resolveDuplexEdge('single', 'auto', 'portrait'), 'none');
});
