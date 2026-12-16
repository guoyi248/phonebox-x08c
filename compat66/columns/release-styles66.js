// The APK loader replaces the original <link>, but Android cq-units.js also
// produced a second copy of the built-in CSS after that link. Retire only
// this duplicate. Keep the generated container rules and all other themes.
(() => {
  const old = document.querySelector('style[data-cq-copy="style.css"]');
  if (old && !document.querySelector('link[href="style.css"]')) old.remove();
})();
