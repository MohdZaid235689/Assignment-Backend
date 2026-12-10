# Code readability

Use the workspace formatting rules for all new and modified source:

- Use two-space indentation for JavaScript, JSX, CSS, HTML, JSON and SVG.
- Keep statements and variable declarations on separate lines.
- Use braces for conditions and loops, and multi-line function bodies.
- Use explicit return blocks for arrow functions.
- Avoid nested ternary expressions; use clearly named helpers and if blocks.
- Keep blank lines between functions and logical blocks.
- Preserve runtime behavior when formatting or simplifying presentation logic.
- Do not format dependencies, build outputs, secrets or third-party vendor bundles.

Run `npm run format` and `npm run format:check` from this application's directory.
Run relevant tests and build checks after source changes.
