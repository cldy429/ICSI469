// Expand the existing field in place so its stream, selection and SVG stay alive.
export function initFieldViews() {
  let active = null;
  const setButton = (button, expanded) => {
    button.setAttribute('aria-expanded', String(expanded));
    button.setAttribute('aria-label', expanded ? 'Талбайг багасгах' : 'Талбайг томруулах');
    button.title = button.getAttribute('aria-label');
    button.querySelector('span').textContent = expanded ? 'Багасгах' : 'Томруулах';
  };
  const fit = () => {
    if (!active) return;
    const bottom = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0;
    active.viewer.style.setProperty('--arena-top', Math.max(0, bottom) + 'px');
  };
  const restore = (returnToField = true) => {
    if (!active) return;
    const {viewer, button, placeholder, background, scrollY} = active;
    active = null;
    viewer.classList.remove('is-expanded');
    viewer.style.removeProperty('--arena-top');
    document.documentElement.classList.remove('field-expanded');
    placeholder.remove();
    background.forEach(([node, inert]) => { node.inert = inert; });
    setButton(button, false);
    if (returnToField) {
      window.scrollTo({top: scrollY, behavior: 'instant'});
      button.focus({preventScroll: true});
    }
  };
  for (const viewer of document.querySelectorAll('[data-field-view]')) {
    const button = viewer.querySelector('[data-field-expand]');
    button.addEventListener('click', () => {
      if (active?.viewer === viewer) { restore(); return; }
      restore(false);
      const scrollY = window.scrollY;
      const placeholder = document.createElement('div');
      placeholder.className = 'arena-placeholder';
      placeholder.setAttribute('aria-hidden', 'true');
      placeholder.style.height = viewer.getBoundingClientRect().height + 'px';
      viewer.before(placeholder);
      const background = [];
      // Keep the header available; prevent keyboard focus behind the enlarged field.
      for (let branch = viewer; branch.parentElement && !branch.classList.contains('page'); branch = branch.parentElement) {
        for (const sibling of branch.parentElement.children) {
          if (sibling === branch || sibling === placeholder) continue;
          background.push([sibling, sibling.inert]);
          sibling.inert = true;
        }
      }
      active = {viewer, button, placeholder, background, scrollY};
      viewer.classList.add('is-expanded');
      document.documentElement.classList.add('field-expanded');
      fit();
      setButton(button, true);
    });
  }
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && active && !document.querySelector('.lv-drawer-wrap.open')) {
      event.preventDefault();
      restore();
    }
  });
  window.addEventListener('naadam:page', () => restore(false));
  window.addEventListener('resize', fit);
}
