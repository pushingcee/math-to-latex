import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MathParser, MathRenderer } from '../src/index.js';

function toLatex(text) {
    return new MathParser(text).parse();
}

test('fraction after an exponent keeps the whole power in the numerator', () => {
    assert.equal(toLatex('(x+5)^5/3'), '\\frac{(x + 5)^{5}}{3}');
});

test('the previously "working" example is fixed too, not just visually lucky', () => {
    assert.equal(toLatex('(x+5)^2/18'), '\\frac{(x + 5)^{2}}{18}');
});

test('nested parentheses in the numerator no longer truncate at the first close-paren', () => {
    assert.equal(toLatex('(x(10-3x)^2)/15'), '\\frac{x(10 - 3x)^{2}}{15}');
});

test('full reported equation renders as one coherent formula', () => {
    assert.equal(
        toLatex('2/3· (x-(x-1)/5)-(x-2)^2/5=(x(10-3x)^2)/15'),
        '\\frac{2}{3} \\cdot (x - \\frac{x - 1}{5}) - \\frac{(x - 2)^{2}}{5} = \\frac{x(10 - 3x)^{2}}{15}'
    );
});

test('implicit multiplication: coefficient next to a variable', () => {
    assert.equal(toLatex('3x'), '3x');
});

test('implicit multiplication: number next to parentheses', () => {
    assert.equal(toLatex('2(x+1)'), '2(x + 1)');
});

test('implicit multiplication: two parenthesized groups', () => {
    assert.equal(toLatex('(x+1)(x-1)'), '(x + 1)(x - 1)');
});

test('implicit multiplication: variable next to parentheses', () => {
    assert.equal(toLatex('x(x-1)'), 'x(x - 1)');
});

test('two bare numbers with no operator between them is not silently multiplied', () => {
    assert.throws(() => toLatex('3 4'));
});

test('equations with = are supported', () => {
    assert.equal(toLatex('x^2/3 = 5'), '\\frac{x^{2}}{3} = 5');
});

test('existing non-algebraic behavior is unchanged (README example)', () => {
    assert.equal(
        toLatex('(25^3 - 5^3) / (25^2 + 25*5 + 5^2)'),
        '\\frac{25^{3} - 5^{3}}{25^{2} + 25 \\cdot 5 + 5^{2}}'
    );
});

test('existing non-algebraic behavior is unchanged (other README rows)', () => {
    assert.equal(
        toLatex('(80^3 + 20^3) / (80^2 - 80*20 + 20^2)'),
        '\\frac{80^{3} + 20^{3}}{80^{2} - 80 \\cdot 20 + 20^{2}}'
    );
    assert.equal(
        toLatex('(200^3 - 190^3) / (200^2 + 200*190 + 190^2)'),
        '\\frac{200^{3} - 190^{3}}{200^{2} + 200 \\cdot 190 + 190^{2}}'
    );
});

test('absolute value bars still work', () => {
    assert.equal(toLatex('|x|'), '\\left|x\\right|');
});

test('a bare coefficient directly juxtaposed against bars is a known, deliberate gap (falls back safely instead of crashing)', () => {
    // '|' can't be told apart as opening-vs-closing without real
    // backtracking, so this construct isn't parsed by MathParser — it
    // must throw (and let MathRenderer fall back), not crash elsewhere.
    assert.throws(() => toLatex('3|x-1|'));
});

test('mixed numbers still work', () => {
    assert.equal(toLatex('5 1/4'), '5\\frac{1}{4}');
});

test('decimal commas still work', () => {
    assert.equal(toLatex('3,2 + 1'), '3{,}2 + 1');
});

test('unary minus still works, including right before a variable', () => {
    assert.equal(toLatex('-5/4'), '-\\frac{5}{4}');
    assert.equal(toLatex('-x'), '-x');
    assert.equal(toLatex('x^-2'), 'x^{-2}');
});

test('MathRenderer.render still produces HTML (smoke test, no throw) for the reported cases', () => {
    const html = MathRenderer.render('(x+5)^5/3');
    assert.match(html, /<[^>]+>/);
    assert.ok(!html.includes('/3<'), 'the denominator should not be left as literal unconverted text');
});

test('embedded-in-prose algebra with a variable is captured by the run-extraction pass', () => {
    const html = MathRenderer.render('Реши: x^2/3 = 5 и провери.');
    assert.match(html, /<[^>]+>/);
    assert.ok(!html.includes('/3 '), 'the fraction should not be left as literal unconverted text mid-sentence');
});
