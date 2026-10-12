/**
 * Regression test for ../life-in-weeks.html  (the free web calculator)
 *
 * Why this exists: the calculator is the SEO / backlink asset for the Play listing.
 * Any edit to its markup or maths can silently break the numbers people screenshot
 * and share, so re-run this after every change.
 *
 *   node _dev/verify-calculator.js
 *
 * Requires jsdom on NODE_PATH, e.g. (Windows / WorkBuddy managed node):
 *   NODE_PATH="C:/Users/<you>/.workbuddy/binaries/node/workspace/node_modules" \
 *     "<path-to-node>/node.exe" _dev/verify-calculator.js
 *
 * NOTE: `_dev/` starts with an underscore, so Jekyll (GitHub Pages) does not publish it.
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const HTML = fs.readFileSync(
  path.join(__dirname, '..', 'life-in-weeks.html'),
  'utf8'
);

// Fixed "now" so the maths is deterministic: 2026-10-12T09:00Z
const FIXED_NOW = new Date('2026-10-12T09:00:00Z').getTime();

function makeCtxStub() {
  const noop = () => {};
  return {
    setTransform: noop, clearRect: noop, fillRect: noop, beginPath: noop,
    arc: noop, fill: noop, stroke: noop, moveTo: noop, lineTo: noop,
    save: noop, restore: noop, closePath: noop,
    fillStyle: '', strokeStyle: '', lineWidth: 1,
  };
}

function buildDom() {
  return new JSDOM(HTML, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(window) {
      // stabled clock --------------------------------------------------------
      const RealDate = window.Date;
      function FixedDate(...args) {
        if (args.length === 0) return new RealDate(FIXED_NOW);
        return new RealDate(...args);
      }
      FixedDate.prototype = RealDate.prototype;
      FixedDate.now = () => FIXED_NOW;
      FixedDate.parse = RealDate.parse;
      FixedDate.UTC = RealDate.UTC;
      window.Date = FixedDate;

      // canvas 2d is not implemented by jsdom --------------------------------
      window.HTMLCanvasElement.prototype.getContext = () => makeCtxStub();

      // jsdom has no layout engine; give the grid container a width ----------
      Object.defineProperty(window.HTMLElement.prototype, 'clientWidth', {
        get() { return 620; },
        configurable: true,
      });
      window.devicePixelRatio = 2;
    },
  });
}

const results = [];
const check = (name, cond, detail) => results.push({ name, pass: !!cond, detail });

const { window } = buildDom();
const doc = window.document;
const $ = (id) => doc.getElementById(id);
const dobEl = $('dob'), expEl = $('exp');
const metricsEl = $('metrics'), momentsEl = $('moments');
const canvas = $('grid'), sr = $('sr-summary');

const txt = () => metricsEl.textContent.replace(/\s+/g, ' ').trim();

// --- 1. default load -------------------------------------------------------
check('default dob prefilled', /^\d{4}-\d{2}-\d{2}$/.test(dobEl.value), dobEl.value);
check('metrics rendered (4 cards)', metricsEl.querySelectorAll('.metric').length === 4, txt());
check('moments rendered (3 items)', momentsEl.querySelectorAll('.moment').length === 3,
  momentsEl.textContent.replace(/\s+/g, ' ').trim());
check('no NaN in metrics', !/NaN/.test(metricsEl.textContent), txt());
check('sr summary populated', sr.textContent.length > 20, sr.textContent.slice(0, 80));
check('canvas sized with dpr', canvas.width > 0 && canvas.height > 0,
  `canvas ${canvas.width}x${canvas.height}`);

// --- 2. known DOB maths (born 1983-01-01, reference 80) --------------------
dobEl.value = '1983-01-01';
expEl.value = '80';
dobEl.dispatchEvent(new window.Event('input'));
const aliveDays = Math.floor((FIXED_NOW - new Date('1983-01-01T00:00:00Z').getTime()) / 86400000);
const expWeeks = Math.floor(aliveDays / 7);
const shown = parseInt((txt().match(/Weeks lived([\d,]+)/) || [0, 'NaN'])[1].replace(/,/g, ''), 10);
check('weeks lived matches formula', shown === expWeeks, `page=${shown} expect=${expWeeks}`);
const leftShown = parseInt((txt().match(/Weeks left([\d,]+)/) || [0, 'NaN'])[1].replace(/,/g, ''), 10);
check('weeks left matches formula', leftShown === 4160 - expWeeks, `page=${leftShown} expect=${4160 - expWeeks}`);

// --- 3. slider bounds ------------------------------------------------------
expEl.value = '50';  expEl.dispatchEvent(new window.Event('input'));
const pct50 = parseFloat(txt().match(/Time used([\d.]+)/)[1]);
expEl.value = '110'; expEl.dispatchEvent(new window.Event('input'));
const pct110 = parseFloat(txt().match(/Time used([\d.]+)/)[1]);
check('higher expectancy lowers % used', pct110 < pct50, `50y=${pct50}% 110y=${pct110}%`);
check('percent within 0-100', pct110 >= 0 && pct50 <= 100, `${pct50} / ${pct110}`);
check('value label updates', /110/.test($('exp-val').textContent), $('exp-val').textContent);

// --- 4. future DOB clamps --------------------------------------------------
expEl.value = '80';
dobEl.value = '2099-01-01';
dobEl.dispatchEvent(new window.Event('input'));
check('future dob clamps % to 0', parseFloat(txt().match(/Time used([\d.]+)/)[1]) === 0, txt());

// --- 5. invalid input does not crash ---------------------------------------
let crashed = false;
try { dobEl.value = ''; dobEl.dispatchEvent(new window.Event('input')); }
catch (e) { crashed = true; }
check('empty dob handled', !crashed, 'no throw');

// --- 6. share button ------------------------------------------------------
let shareOk = true;
try { $('share').dispatchEvent(new window.Event('click')); }
catch (e) { shareOk = false; }
check('share click safe', shareOk, $('share-note').textContent || '(no note)');

// --- report ---------------------------------------------------------------
console.log('FIXED_NOW =', new Date(FIXED_NOW).toISOString());
let pass = 0;
for (const r of results) {
  console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  -> ' + r.detail : ''}`);
  if (r.pass) pass++;
}
console.log(`\n${pass}/${results.length} checks passed`);
process.exit(pass === results.length ? 0 : 1);
