/** 全局显示缩放：字体大小与界面大小。 */
const FONT_VARS: Record<string, number> = {
  xs: 0.75,
  sm: 0.875,
  md: 1,
  lg: 1.125,
  xl: 1.25,
};

export function clampScale(percent: number, min = 70, max = 160) {
  return Math.max(min, Math.min(max, percent));
}

/** 只放大文字：覆盖 Mantine 的字号变量，不改变间距与控件尺寸。 */
export function applyFontScale(percent: number) {
  if (typeof document === 'undefined') return;
  const factor = clampScale(percent, 70, 160) / 100;
  const root = document.documentElement;
  for (const [key, base] of Object.entries(FONT_VARS)) {
    root.style.setProperty(`--mantine-font-size-${key}`, `${(base * factor).toFixed(3)}rem`);
  }
}

/** 整体缩放界面：交给 Electron 的 webContents.setZoomFactor。 */
export function applyUiScale(percent: number) {
  const factor = clampScale(percent, 70, 150) / 100;
  window.electronAPI?.setZoom?.(factor);
}
