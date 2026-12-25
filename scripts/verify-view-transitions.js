#!/usr/bin/env node
/**
 * Assert the native View Transitions wiring: cross-document opt-in, no ClientRouter (it
 * intercepts navigations and would disable it), and `x-show.immediate` wherever `$vt`
 * reveals elements (plain x-show waits for requestAnimationFrame, which is paused inside
 * a View Transition callback, so the "after" snapshot would miss them).
 */
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf-8");

function fail(message) {
  console.error(`verify-view-transitions: ${message}`);
  process.exit(1);
}

if (!/@view-transition\s*\{\s*navigation:\s*auto;/.test(read("src/view-transitions.css"))) {
  fail("src/view-transitions.css must opt in with @view-transition { navigation: auto; }");
}

const layout = read("src/layouts/Layout.astro");
if (/ClientRouter|transition:persist/.test(layout)) {
  fail("src/layouts/Layout.astro must not use ClientRouter / transition:persist");
}
if (!/<ViewTransitions \/>/.test(layout) || !/view-transitions\.css/.test(layout)) {
  fail("src/layouts/Layout.astro must render <ViewTransitions /> and import view-transitions.css");
}

if (/x-show=/.test(read("src/components/BookingSheet.astro"))) {
  fail("src/components/BookingSheet.astro: use x-show.immediate instead of x-show");
}
if (/x-show=\{`dayIndex/.test(read("src/pages/index.astro"))) {
  fail("src/pages/index.astro: day panels must use x-show.immediate");
}
if (/x-show="(mode|!?sent)\b/.test(read("src/pages/sign-in.astro"))) {
  fail("src/pages/sign-in.astro: mode panels must use x-show.immediate");
}

if (!/handleFormAction\(context\)/.test(read("src/middleware.ts"))) {
  fail("src/middleware.ts must run handleFormAction (Post/Redirect/Get), or a refresh re-submits forms");
}

console.log("verify-view-transitions: OK");
