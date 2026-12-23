// Runs in the page: tells content.js when a component attaches a shadow root.
(() => {
  const attachShadow = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (init) {
    const root = attachShadow.call(this, init);
    this.dispatchEvent(new CustomEvent("slop-sans-shadow", { bubbles: true, composed: true }));
    return root;
  };
})();
