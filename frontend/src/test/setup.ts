import "@testing-library/jest-dom/vitest";

// jsdom doesn't implement scrolling; the router's scroll restoration calls it.
window.scrollTo = () => {};

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (media: string) => ({
    matches: false,
    media,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }),
});
