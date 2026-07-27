import katex from 'katex';
// We don't import CSS here to avoid side effects in the JS bundle if the user wants to handle CSS differently,
// but for a simple usage it's often good to document that they need the CSS.
// However, since the original file imported it, let's keep it if we are using a bundler that supports it.
// For a general npm package, usually we don't import CSS in JS unless we are sure about the build system.
// But let's stick to the original logic for now, or maybe remove it and ask user to import it?
// The original file had: import 'katex/dist/katex.min.css';
// I will comment it out and mention it in README to be safe for a library.
// import 'katex/dist/katex.min.css';

/**
 * Parser for converting math expressions to LaTeX
 */
export class MathParser {
    constructor(text) {
        this.text = text;
        this.pos = 0;
        this.tokens = this.tokenize(text);
        this.tokenIndex = 0;
    }

    tokenize(text) {
        const tokens = [];
        let i = 0;
        while (i < text.length) {
            const char = text[i];

            if (/\s/.test(char)) {
                i++;
                continue;
            }

            if (/\d/.test(char)) {
                let num = '';
                while (i < text.length && /\d/.test(text[i])) {
                    num += text[i];
                    i++;
                }

                // Bulgarian/European decimal notation uses a comma
                // directly after the whole part, e.g. "3,2" for 3.2.
                // Render as "3{,}2" so KaTeX doesn't add the extra space
                // it normally puts after a comma.
                if (text[i] === ',' && /\d/.test(text[i + 1] || '')) {
                    let frac = '';
                    i++;
                    while (i < text.length && /\d/.test(text[i])) {
                        frac += text[i];
                        i++;
                    }
                    tokens.push({ type: 'NUMBER', value: `${num}{,}${frac}` });
                    continue;
                }

                // Look ahead for a mixed number: a whole part followed by
                // whitespace then "numerator/denominator" with no space
                // around the slash, e.g. "5 1/4" or "1 7/9". The
                // whitespace requirement keeps plain fractions like "5/4"
                // (no space before the digits) from being misread as one.
                let j = i;
                while (j < text.length && /[ \t]/.test(text[j])) {
                    j++;
                }
                if (j > i && j < text.length && /\d/.test(text[j])) {
                    let k = j;
                    while (k < text.length && /\d/.test(text[k])) k++;
                    if (text[k] === '/' && /\d/.test(text[k + 1] || '')) {
                        let m = k + 1;
                        while (m < text.length && /\d/.test(text[m])) m++;
                        tokens.push({
                            type: 'MIXED',
                            whole: num,
                            num: text.slice(j, k),
                            denom: text.slice(k + 1, m)
                        });
                        i = m;
                        continue;
                    }
                }

                tokens.push({ type: 'NUMBER', value: num });
                continue;
            }

            // Middle dot (·) is the common notation for multiplication in
            // these problems; treat it the same as '.'
            if (char === '·') {
                tokens.push({ type: 'OPERATOR', value: '.' });
                i++;
                continue;
            }

            if (['+', '-', '*', '.', '/', '^', '(', ')', '|', '='].includes(char)) {
                tokens.push({ type: 'OPERATOR', value: char });
                i++;
                continue;
            }

            // Algebraic variables (x, y, AB, ...). Runs of letters become
            // a single token so multi-letter labels stay together; actual
            // multiplication between separate variables/numbers is still
            // handled by the implicit-multiplication logic in parseTerm.
            if (/[a-zA-Z]/.test(char)) {
                let name = '';
                while (i < text.length && /[a-zA-Z]/.test(text[i])) {
                    name += text[i];
                    i++;
                }
                tokens.push({ type: 'VARIABLE', value: name });
                continue;
            }

            // Handle unexpected characters by treating them as text/unknown
            // For now, we'll just skip or error?
            // Let's treat them as single char tokens to be safe
            tokens.push({ type: 'UNKNOWN', value: char });
            i++;
        }
        return tokens;
    }

    peek() {
        return this.tokens[this.tokenIndex];
    }

    consume() {
        return this.tokens[this.tokenIndex++];
    }

    parse() {
        let result = this.parseExpression();

        // A bare expression is the common case, but a full equation
        // ("x^2/3 = 5") should render as one coherent formula too,
        // instead of failing whole-text parsing (since '=' isn't part of
        // any expression grammar level) and falling back to the legacy
        // per-pattern regex for the entire string.
        while (this.peek() && this.peek().value === '=') {
            this.consume();
            const rhs = this.parseExpression();
            result = `${result} = ${rhs}`;
        }

        if (this.tokenIndex < this.tokens.length) {
            throw new Error('Unexpected content after expression');
        }
        return result;
    }

    // Level 0: +, -
    parseExpression() {
        let left = this.parseTerm();

        while (this.peek() && (this.peek().value === '+' || this.peek().value === '-')) {
            const op = this.consume().value;
            const right = this.parseTerm();
            left = `${left} ${op} ${right}`;
        }

        return left;
    }

    // Level 1: ., *  (explicit multiplication) — also covers implicit
    // multiplication by juxtaposition ("3x", "2(x+1)", "(x-1)(x+1)"),
    // which is the conventional reading whenever two "base" values sit
    // directly next to each other with no operator between them. The one
    // case deliberately excluded is a bare number directly followed by
    // another bare number ("3 4") — that's almost always a typo, not
    // "3 * 4", so it's left to throw and fall back to the legacy
    // renderer rather than silently guessing.
    parseTerm() {
        let left = this.parseDivision();

        while (this.peek() && (this.peek().value === '.' || this.peek().value === '*' || this.canImplicitlyMultiply())) {
            const explicitOp = this.peek().value === '.' || this.peek().value === '*';
            if (explicitOp) {
                this.consume();
            }
            const right = this.parseDivision();
            left = explicitOp ? `${left} \\cdot ${right}` : `${left}${right}`;
        }

        return left;
    }

    canImplicitlyMultiply() {
        const next = this.peek();
        if (!next) {
            return false;
        }

        // '|' is deliberately excluded: a bare '|' token can't be told
        // apart from an opening vs. a closing absolute-value bar without
        // real backtracking, and getting that wrong (e.g. "3|x-1|"
        // misreading the closing bar as a new opening one) crashes the
        // parser instead of degrading gracefully. Juxtaposition right
        // before/after bars is rare enough in practice to just fall back
        // to the legacy renderer instead.
        const nextStartsBase =
            next.type === 'NUMBER' ||
            next.type === 'MIXED' ||
            next.type === 'VARIABLE' ||
            next.value === '(';
        if (!nextStartsBase) {
            return false;
        }

        const prev = this.tokens[this.tokenIndex - 1];
        const prevIsBareNumber = !!prev && (prev.type === 'NUMBER' || prev.type === 'MIXED');
        const nextIsBareNumber = next.type === 'NUMBER' || next.type === 'MIXED';
        return !(prevIsBareNumber && nextIsBareNumber);
    }

    // Level 2: /  (written fractions bind tighter than multiplication, so
    // "A · 4/9 · B" reads as A · (4/9) · B rather than (A · 4)/9 · B)
    parseDivision() {
        let left = this.parseUnary();

        while (this.peek() && this.peek().value === '/') {
            this.consume();
            const right = this.parseUnary();

            // Pull a leading minus sign out of the numerator so we get
            // -\frac{5}{4} (the conventional form) instead of
            // \frac{-5}{4}.
            let negative = false;
            let cleanLeft = left;
            if (cleanLeft.startsWith('-')) {
                negative = true;
                cleanLeft = cleanLeft.slice(1);
            }
            cleanLeft = this.stripOuterParens(cleanLeft);
            const cleanRight = this.stripOuterParens(right);
            left = `${negative ? '-' : ''}\\frac{${cleanLeft}}{${cleanRight}}`;
        }

        return left;
    }

    // Level 3: unary +, - (e.g. -5/4, -(2 + 3))
    parseUnary() {
        if (this.peek() && (this.peek().value === '-' || this.peek().value === '+')) {
            const op = this.consume().value;
            const operand = this.parseUnary();
            return op === '-' ? `-${operand}` : operand;
        }

        return this.parsePower();
    }

    // Level 3: ^
    parsePower() {
        let left = this.parseBase();

        if (this.peek() && this.peek().value === '^') {
            this.consume();
            const right = this.parseUnary(); // Right associative, allows e.g. x^-2
            left = `${left}^{${right}}`;
        }

        return left;
    }

    // Level 4: Numbers, mixed numbers, parentheses, absolute value bars
    parseBase() {
        const token = this.peek();

        if (!token) {
            throw new Error('Unexpected end of input');
        }

        if (token.type === 'NUMBER') {
            this.consume();
            return token.value;
        }

        if (token.type === 'MIXED') {
            this.consume();
            return `${token.whole}\\frac{${token.num}}{${token.denom}}`;
        }

        if (token.type === 'VARIABLE') {
            this.consume();
            return token.value;
        }

        if (token.value === '(') {
            this.consume();
            const expr = this.parseExpression();
            if (!this.peek() || this.peek().value !== ')') {
                throw new Error('Expected closing parenthesis');
            }
            this.consume();
            return `(${expr})`;
        }

        if (token.value === '|') {
            this.consume();
            const expr = this.parseExpression();
            if (!this.peek() || this.peek().value !== '|') {
                throw new Error('Expected closing |');
            }
            this.consume();
            return `\\left|${expr}\\right|`;
        }

        throw new Error(`Unexpected token: ${token.value}`);
    }

    // Strips one or more layers of outer parentheses, but only when the
    // opening paren actually matches the closing one at the end of the
    // string (so "(a) + (b)" is left alone, unlike "((a) + (b))").
    stripOuterParens(s) {
        while (s.startsWith('(') && s.endsWith(')')) {
            let depth = 0;
            let wrapsWholeString = true;
            for (let idx = 0; idx < s.length; idx++) {
                if (s[idx] === '(') depth++;
                else if (s[idx] === ')') {
                    depth--;
                    if (depth === 0 && idx !== s.length - 1) {
                        wrapsWholeString = false;
                        break;
                    }
                }
            }
            if (!wrapsWholeString) break;
            s = s.slice(1, -1);
        }
        return s;
    }
}

/**
 * Simple math renderer for fractions and powers only
 * Converts text like "3/4" and "x^2" to properly formatted math
 * Preserves regular text and only renders math expressions
 */
export class MathRenderer {
    static render(text) {
        if (!text || typeof text !== 'string') {
            return text;
        }

        // Try to parse the entire text as a single math expression first.
        // This is the fast path for calls that pass just a formula, with
        // no surrounding prose (e.g. the README examples).
        try {
            if (/[\d+\-*/^().]/.test(text)) {
                const parser = new MathParser(text);
                const latex = parser.parse();

                return katex.renderToString(latex, {
                    throwOnError: false,
                    displayMode: false,
                    output: 'html',
                    strict: false
                });
            }
        } catch (e) {
            // Whole-text parse failed — likely because the string is a
            // math problem statement with prose around the formula (e.g.
            // Cyrillic text followed by an expression), which the
            // MathParser can't tokenize as a single expression. Fall
            // through to the run-extraction pass below.
        }

        // Locate contiguous "math-only" runs within the text — digits,
        // letters (variables), operators (including · and | and =), and
        // the interior whitespace/comma that a mixed number ("5 1/4") or
        // decimal ("3,2") needs — and parse each one with the full
        // MathParser. This lets a complete expression embedded in a
        // sentence, like "... m =(9^2· 8^10· (-6))/(2^7· (-2)^31 )" or
        // "нека x^2/3 = 5", render as one coherent formula instead of
        // being shredded into isolated fragments by the legacy
        // per-pattern regex below. Prose outside the run(s) is left
        // untouched (and still gets a legacy pass).
        const runRegex = /[0-9a-zA-Z+\-*.·/^()|=](?:[0-9a-zA-Z+\-*.·/^()| \t,=]*[0-9a-zA-Z+\-*.·/^()|=])?/g;
        let match;
        let hasFormulaRun = false;
        const pieces = [];
        let lastIndex = 0;

        while ((match = runRegex.exec(text)) !== null) {
            const raw = match[0];
            // Require both a digit and an operator/bar so a lone number
            // or word in prose (a problem number, a year, a point label
            // like "A") isn't treated as math.
            if (!/\d/.test(raw) || !/[+\-*.·/^()|=]/.test(raw)) {
                continue;
            }

            let rendered = null;
            try {
                const parser = new MathParser(raw);
                const latex = parser.parse();
                rendered = katex.renderToString(latex, {
                    throwOnError: false,
                    displayMode: false,
                    output: 'html',
                    strict: false
                });
            } catch (e) {
                rendered = null;
            }

            if (rendered) {
                hasFormulaRun = true;
                pieces.push({ type: 'text', content: text.slice(lastIndex, match.index) });
                pieces.push({ type: 'html', content: rendered });
                lastIndex = match.index + raw.length;
            }
        }

        if (hasFormulaRun) {
            pieces.push({ type: 'text', content: text.slice(lastIndex) });
            return pieces
                .map(piece => piece.type === 'html' ? piece.content : this.renderLegacy(piece.content))
                .join('');
        }

        return this.renderLegacy(text);
    }

    // Legacy segment-based renderer: finds isolated digit/digit fractions,
    // mixed numbers, and alpha^num / alpha/num patterns via regex. Kept as
    // the fallback for variable-based expressions (e.g. "x/2", "x^2") that
    // the token-based MathParser doesn't handle (it has no concept of
    // variables), and for text the run-extraction pass above didn't touch.
    static renderLegacy(text) {
        if (!text) {
            return text;
        }

        try {
            // Define regex patterns for math expressions (Legacy support)
            const mathPatterns = [
                { regex: /(\d+)\s+(\d+)\/(\d+)/g, replacer: (match, whole, num, denom) => `${whole}\\frac{${num}}{${denom}}` }, // Mixed numbers
                { regex: /(\d+)\/(\d+)/g, replacer: (match, num, denom) => `\\frac{${num}}{${denom}}` }, // Simple fractions
                { regex: /(\([^)]+\))\^(\d+)/g, replacer: (match, base, exp) => `${base}^{${exp}}` }, // Powers with parentheses
                { regex: /([a-zA-Z0-9]+)\^(\d+)/g, replacer: (match, base, exp) => `${base}^{${exp}}` } // Simple powers
            ];

            // Find all math expressions in the text
            const segments = [];
            let lastIndex = 0;
            let hasMath = false;

            // Create a combined regex to find all math expressions.
            // The fraction alternative matches either a single
            // alphanumeric token OR a single parenthesized group (one
            // level deep, same limitation as the parenthesized-power
            // alternative below) on each side of "/", so "x/2", "2/x",
            // "(x + y)/2", and "1/(x + y)" all get \frac{}{}'d — not just
            // plain digit/digit or single-token fractions.
            const combinedRegex = /(\d+)\s+(\d+)\/(\d+)|(\([^)]+\)|[a-zA-Z0-9]+)\/(\([^)]+\)|[a-zA-Z0-9]+)|(\([^)]+\))\^(\d+)|([a-zA-Z0-9]+)\^(\d+)/g;

            let match;
            while ((match = combinedRegex.exec(text)) !== null) {
                hasMath = true;

                // Add text before the match
                if (match.index > lastIndex) {
                    segments.push({
                        type: 'text',
                        content: text.substring(lastIndex, match.index)
                    });
                }

                // Convert the matched expression to LaTeX
                let latexExpr = match[0];
                if (match[1] && match[2] && match[3]) {
                    // Mixed number: 2 1/4
                    latexExpr = `${match[1]}\\frac{${match[2]}}{${match[3]}}`;
                } else if (match[4] && match[5]) {
                    // Fraction — each side is either a single token or a
                    // parenthesized group: 3/4, x/2, 2/x, (x + y)/2,
                    // 1/(x + y). Strip a group's outer parens before
                    // wrapping in \frac (same as MathParser's own '/'
                    // handling above) so they don't print literally
                    // inside the fraction.
                    const stripParens = (s) => (s.startsWith('(') && s.endsWith(')')) ? s.slice(1, -1) : s;
                    latexExpr = `\\frac{${stripParens(match[4])}}{${stripParens(match[5])}}`;
                } else if (match[6] && match[7]) {
                    // Power with parentheses: (x+1)^2
                    latexExpr = `${match[6]}^{${match[7]}}`;
                } else if (match[8] && match[9]) {
                    // Simple power: x^2
                    latexExpr = `${match[8]}^{${match[9]}}`;
                }

                segments.push({
                    type: 'math',
                    content: latexExpr
                });

                lastIndex = match.index + match[0].length;
            }

            // Add any remaining text after the last match
            if (lastIndex < text.length) {
                segments.push({
                    type: 'text',
                    content: text.substring(lastIndex)
                });
            }

            // If no math was found, return the original text
            if (!hasMath) {
                return text;
            }

            // Render each segment appropriately
            const renderedSegments = segments.map(segment => {
                if (segment.type === 'math') {
                    try {
                        return katex.renderToString(segment.content, {
                            throwOnError: false,
                            displayMode: false,
                            output: 'html',
                            strict: false
                        });
                    } catch (error) {
                        console.error('Failed to render math segment:', segment.content, error);
                        return segment.content; // Fallback to original
                    }
                } else {
                    // Escape HTML in regular text to prevent injection
                    return segment.content
                        .replace(/&/g, '&amp;')
                        .replace(/</g, '&lt;')
                        .replace(/>/g, '&gt;')
                        .replace(/"/g, '&quot;')
                        .replace(/'/g, '&#039;');
                }
            });

            return renderedSegments.join('');

        } catch (error) {
            console.error('Math rendering failed for:', text, error);
            return text; // Fallback to original text
        }
    }

    /**
     * Test if text contains math patterns we can render
     */
    static containsMath(text) {
        // Updated to be more permissive since we have a parser now
        const hasMath = /[\d+\-*/^().]/.test(text);
        return hasMath;
    }

    /**
     * Render math and ensure fonts are loaded for PDF generation
     */
    static async renderForPDF(text) {
        // Wait for fonts to be ready
        await document.fonts.ready;

        return this.render(text);
    }
}
