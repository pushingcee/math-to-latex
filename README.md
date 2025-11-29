# Math to LaTeX

A simple library to convert math expressions to LaTeX and render them using KaTeX.

## Installation

```bash
npm install @jahnchock/math-to-latex
```

## Usage

```javascript
import { MathRenderer } from '@jahnchock/math-to-latex';
import 'katex/dist/katex.min.css'; // Don't forget to import KaTeX CSS!

const html = MathRenderer.render("3/4 + 1/2");
document.body.innerHTML = html;
```

## Features

- Converts simple fractions (e.g., "1/2") to LaTeX fractions.
- Converts powers (e.g., "x^2") to LaTeX powers.
- Supports parentheses for grouping.
- Renders using KaTeX.

## Examples

The math renderer supports complex mathematical expressions with fractions, powers, and arithmetic operations:

| Input | LaTeX Output |
|-------|--------------|
| `1 / 2` | `\frac{1}{2}` |
| `(25^3 - 5^3) / (25^2 + 25*5 + 5^2)` | `\frac{25^{3} - 5^{3}}{25^{2} + 25 \cdot 5 + 5^{2}}` |
| `(80^3 + 20^3) / (80^2 - 80*20 + 20^2)` | `\frac{80^{3} + 20^{3}}{80^{2} - 80 \cdot 20 + 20^{2}}` |
| `(12^3 + 8^3) / (12^2 - 12*8 + 8^2)` | `\frac{12^{3} + 8^{3}}{12^{2} - 12 \cdot 8 + 8^{2}}` |
| `(200^3 - 190^3) / (200^2 + 200*190 + 190^2)` | `\frac{200^{3} - 190^{3}}{200^{2} + 200 \cdot 190 + 190^{2}}` |
