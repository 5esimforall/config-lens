import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../module/${path}`, import.meta.url), "utf8");
const css = read("styles/config-lens.css");
const app = read("scripts/app.mjs");

test("window and dialogs consume the synced Bifrost theme", () => {
  assert.deepEqual(JSON.parse(read("module.json")).styles, ["styles/shared/theme.css", "styles/config-lens.css"]);
  assert.match(read("styles/shared/theme.css"), /^\/\* Generated from bifrost\/src\/theme\.css\. /);
  assert.match(app, /classes: \["config-lens-app", "bifrost-theme"\]/);
  const dialogs = [...app.matchAll(/(?:DialogV2Class\.confirm|promptFn\.call\(DialogV2Class,) ?\(?\{([^}]*)/g)];
  assert.equal(dialogs.length, 5);
  for (const [, options] of dialogs) {
    assert.match(options, /classes: \["config-lens-dialog", "bifrost-theme"\]/);
  }
});

test("component colors come only from shared tokens", () => {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(withoutComments, /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|(?<![\w-])(?:black|white)(?![\w-])/i, "no literal colors");
  assert.doesNotMatch(withoutComments, /--bf-[\w-]+\s*:/, "tokens are defined only by the shared theme");
  assert.doesNotMatch(withoutComments, /--cl-/, "no local palette variables");
  assert.doesNotMatch(withoutComments, /--color-/, "no direct Foundry palette variables");
  assert.doesNotMatch(withoutComments, /theme-(?:light|dark)/, "one rule set serves both schemes");
  for (const status of ["success", "info", "danger", "warning", "preferred"]) {
    assert.ok(withoutComments.includes(`var(--bf-${status})`), status);
  }
  assert.doesNotMatch(withoutComments, /\.window-content\.config-lens-content \{[^}]*background/, "the shared theme paints the window");
});

test("scopes keep distinct status hues", () => {
  const hue = (selector) => css.match(new RegExp(`\\${selector}[^{]*\\{[^}]*color: var\\(--bf-([a-z]+)\\);`))?.[1];
  assert.deepEqual(
    [".cl-badge--world", ".cl-badge--user", ".cl-badge--client", ".cl-badge--modified", ".cl-badge--reload"].map(hue),
    ["danger", "accent", "success", "info", "warning"],
  );
});

test("controls expose keyboard focus and toggle state", () => {
  assert.match(css, /\.config-lens-app :is\(button, a, input, select, textarea, summary\):focus-visible \{\s*outline: 2px solid var\(--bf-focus\);/);
  assert.match(css, /\.config-lens-app \.cl-outline :is\(button, a\):focus-visible \{\s*outline-offset: -2px;/);
  assert.match(css, /\.cl-mode-btn\[aria-selected="true"\] \{[^}]*background: var\(--bf-selected\);/);
  assert.match(css, /\.cl-arrangement__option\[aria-checked="true"\] \{[^}]*background: var\(--bf-selected\);/);
  assert.match(css, /\.cl-outline__item\[aria-current="location"\] \{[^}]*background: var\(--bf-selected\);/);
  assert.match(css, /\.cl-chip\[aria-pressed="true"\] \{[^}]*background: var\(--bf-selected\);/);
  assert.match(css, /\.cl-btn:is\(\[aria-pressed="true"\], \[aria-expanded="true"\]\) \{[^}]*background: var\(--bf-selected\);/);
  assert.match(css, /\.cl-star-btn\[aria-pressed="true"\] \{\s*color: var\(--bf-preferred\);/);
  assert.doesNotMatch(css, /is-active|is-starred|cl-btn--active/);
  assert.doesNotMatch(app, /is-active|is-starred|cl-btn--active/);
});

test("window-level resets stay below component rules", () => {
  // A specific `button { color: inherit; font: inherit }` reset once overrode primary-button text and the type scale.
  assert.match(css, /^:where\(\.config-lens-content button\) \{/m);
  assert.match(css, /^:where\(\.config-lens-content :is\(input, select, textarea\)\) \{/m);
  assert.doesNotMatch(css, /^\.config-lens-content (?:button|input|select|textarea)\s*[,{]/m);
});

test("type scale stays on the shared steps", () => {
  const sizes = new Set([...css.matchAll(/font-size: ([^;]+);/g)].map((match) => match[1]));
  assert.deepEqual([...sizes].sort(), ["11px", "12px", "13px", "14px", "16px", "inherit"]);
  assert.doesNotMatch(css, /opacity: 0\.(?:6|7|8)\d?;\s*\}/, "muted text uses the muted token, not opacity");
});

test("select controls preserve the shared chevron and define hover feedback", () => {
  assert.match(css, /\.cl-input,\s*\.cl-select,\s*\.cl-textarea \{[^}]*background-color: var\(--bf-field\);/);
  assert.match(css, /\.cl-select \{\s*padding-right: 28px;/);
  assert.match(css, /\.cl-select:hover:not\(:disabled\) \{\s*border-color: var\(--bf-accent\);\s*background-color: var\(--bf-hover\);/);
});
