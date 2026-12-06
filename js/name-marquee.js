function initNameMarquee() {
  if (typeof ResizeObserver !== 'function') return;

  const selector = '.truncate, [data-scroll-name]';
  const tracks = new WeakMap();
  const textRange = document.createRange();

  function update(label) {
    const track = tracks.get(label);
    if (!track || track.parentElement !== label) return;
    const style = getComputedStyle(label);
    const available = label.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    textRange.selectNodeContents(track);
    const distance = Math.ceil(textRange.getBoundingClientRect().width - available);
    const overflows = available > 0 && distance > 1;
    label.toggleAttribute('data-scroll-name-overflow', overflows);
    if (overflows) {
      const duration = Math.max(2, 1.4 + distance / 26);
      track.style.setProperty('--name-scroll-distance', `${-distance}px`);
      track.style.setProperty('--name-scroll-duration', `${duration}s`);
      track.style.setProperty('--name-scroll-start', `${55 / duration}%`);
      track.style.setProperty('--name-scroll-end', `${100 - 85 / duration}%`);
    }
  }

  const resize = new ResizeObserver((entries) => {
    for (const { target } of entries) update(target);
  });

  function register(label) {
    const old = tracks.get(label);
    if (old?.parentElement === label && label.childNodes.length === 1) {
      update(label);
      return;
    }
    if (old) {
      resize.unobserve(label);
      tracks.delete(label);
      label.removeAttribute('data-scroll-name-overflow');
      if (old.parentElement === label) old.replaceWith(...old.childNodes);
    }
    if (label.childElementCount || !label.textContent.trim()) return;

    const track = document.createElement('span');
    track.className = 'name-marquee-track';
    track.append(...label.childNodes);
    label.append(track);
    tracks.set(label, track);
    resize.observe(label);
  }

  const changes = new MutationObserver((records) => {
    const labels = new Set();
    for (const { target, addedNodes, removedNodes } of records) {
      const element = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
      const label = element?.closest(selector);
      if (label) labels.add(label);
      for (const node of [...addedNodes, ...removedNodes]) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        if (node.matches(selector)) labels.add(node);
        node.querySelectorAll(selector).forEach((item) => labels.add(item));
      }
    }
    for (const label of labels) {
      if (label.isConnected) {
        register(label);
      } else if (tracks.has(label)) {
        const track = tracks.get(label);
        if (track.parentElement === label) track.replaceWith(...track.childNodes);
        label.removeAttribute('data-scroll-name-overflow');
        resize.unobserve(label);
        tracks.delete(label);
      }
    }
  });

  document.querySelectorAll(selector).forEach(register);
  changes.observe(document.body, { childList: true, subtree: true, characterData: true });
  const refresh = () => document.querySelectorAll(selector).forEach(update);
  document.fonts?.addEventListener('loadingdone', refresh);
  new MutationObserver(refresh).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}
