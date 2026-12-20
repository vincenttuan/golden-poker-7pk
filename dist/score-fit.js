// 同時觀察可用空間與原始文字寬度。字型載入、收分動畫、旋轉及隱藏後重現都會重新計算。
(() => {
  const slots = document.querySelectorAll('.score-fit');
  const observer = new ResizeObserver(entries => {
    const changed = new Set();
    for (const {target} of entries) changed.add(target.closest('.score-fit'));
    for (const slot of changed) {
      const value = slot.firstElementChild;
      const width = slot.clientWidth;
      const natural = value.offsetWidth;
      if (!width || !natural) continue;
      // transform 不會改變觀察到的原始尺寸，數字變短時可直接還原。
      const ratio = (width - 1) / natural;
      // 窄螢幕略保留字高，讓千分位與數字依然清楚。
      value.style.transform = natural > width ? `scale(${ratio}, ${Math.min(1, ratio * 1.2)})` : '';
    }
  });
  for (const slot of slots) {
    observer.observe(slot);
    observer.observe(slot.firstElementChild);
  }
})();
