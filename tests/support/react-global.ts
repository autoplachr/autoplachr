// Import this module BEFORE any .tsx component module. tsx compiles the repository's
// `jsx: "preserve"` components with the classic runtime (React.createElement), so React must
// be a global when those modules evaluate. It also silences next/image's dev-only
// "quality is not configured in images.qualities" warning, which only applies outside the
// real Next build (the test process has no Next image config).
import * as React from "react";

(globalThis as { React?: typeof React }).React = React;

const warn = console.warn.bind(console);
console.warn = (...args: unknown[]) => {
  if (typeof args[0] === "string" && args[0].includes("images.qualities")) return;
  warn(...args);
};
