import { createTheme } from '@mantine/core';
import '@mantine/core/styles.css';

/**
 * 蜜蜂数据 — Win11 Fluent Design 全局主题
 * ─────────────────────────────────────────────
 * 设计原则：
 *  - 深色模式为主，禁止纯黑背景
 *  - 低饱和柔和多层阴影
 *  - 自动跟随系统明暗模式 & 系统强调色
 *  - 全局 60ms 平滑过渡微动反馈
 *  - 统一 12px 大圆角
 */

export const theme = createTheme({
  /* ========== 强调色：系统蓝紫色系（近似 Win11 Accent） ========== */
  primaryColor: 'accent',

  colors: {
    accent: [
      '#e8ecfe', // 0  - 最浅
      '#ced6fa', // 1
      '#9ab0f5', // 2
      '#6688f0', // 3
      '#3b68ed', // 4
      '#1d4eeb', // 5
      '#0b42eb', // 6  ← 主色
      '#0035d2', // 7
      '#002fbb', // 8
      '#0028a4', // 9  - 最深
    ],
  },

  /* ========== 字体：Segoe UI Variable（Win11）+ 中文友好回退链 ========== */
  fontFamily:
    '"Segoe UI Variable Text", "Segoe UI Variable", "Segoe UI", -apple-system, BlinkMacSystemFont, "Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif',

  defaultRadius: 'md',

  /* ========== Win11 Fluent 柔和多层阴影（禁止纯黑） ========== */
  shadows: {
    xs: '0 0 0 1px rgba(0,0,0,0.02), 0 1px 2px rgba(0,0,0,0.03)',
    sm: '0 0 0 1px rgba(0,0,0,0.02), 0 2px 6px rgba(0,0,0,0.05)',
    md: '0 0 0 1px rgba(0,0,0,0.01), 0 4px 14px rgba(0,0,0,0.07)',
    lg: '0 0 0 1px rgba(0,0,0,0.01), 0 8px 28px rgba(0,0,0,0.09)',
    xl: '0 0 0 1px rgba(0,0,0,0.01), 0 16px 44px rgba(0,0,0,0.11)',
  },

  /* ========== 标题字体配置 ========== */
  headings: {
    fontFamily:
      '"Segoe UI Variable Display", "Segoe UI Variable", "Segoe UI", -apple-system, BlinkMacSystemFont, "Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif',
    fontWeight: '600',
    sizes: {
      h1: { fontSize: '1.75rem' },
      h2: { fontSize: '1.375rem' },
      h3: { fontSize: '1.125rem' },
    },
  },

  /* ========== 组件默认样式：12px 圆角 + 60ms 过渡 ========== */
  components: {
    Card: {
      defaultProps: { radius: 'md' },
      styles: {
        root: {
          borderRadius: 'var(--tb-radius, 12px)',
          transition: 'box-shadow 60ms ease, transform 60ms ease, background 60ms ease, border-color 60ms ease',
        },
      },
    },

    Button: {
      defaultProps: { radius: 'md' },
      styles: {
        root: {
          borderRadius: 'var(--tb-radius, 12px)',
          fontWeight: 500,
          transition: 'all 60ms ease, box-shadow 60ms ease, transform 60ms ease',
        },
      },
    },

    /* 输入框 / 选择框：统一 12px 大圆角 */
    Input: {
      defaultProps: { radius: 'md' },
      styles: {
        input: {
          borderRadius: 'var(--tb-radius, 12px)',
          transition: 'border-color 60ms ease, box-shadow 60ms ease, background 60ms ease',
        },
      },
    },

    /* Modal 弹窗 */
    Modal: {
      defaultProps: { radius: 'lg' },
      styles: {
        content: {
          borderRadius: '16px',
          border: '1px solid rgba(128,128,128,0.1)',
          transition: 'opacity 60ms ease, transform 60ms ease',
        },
        overlay: {
          background: 'rgba(0,0,0,0.4)',
        },
      },
    },

    Paper: {
      defaultProps: { radius: 'md' },
      styles: {
        root: { borderRadius: 'var(--tb-radius, 12px)' },
      },
    },

    /* Tooltip：跟随主题（亮色白底黑字 / 暗色深底白字） */
    Tooltip: {
      styles: {
        tooltip: {
          borderRadius: '8px',
          background: 'light-dark(var(--mantine-color-white), rgba(32,32,42,0.92))',
          color: 'light-dark(var(--mantine-color-black), var(--mantine-color-white))',
          border: '1px solid light-dark(rgba(0,0,0,0.08), rgba(255,255,255,0.06))',
        },
      },
    },

    /* Select 下拉面板：跟随明暗主题 */
    Select: {
      styles: {
        dropdown: {
          borderRadius: '12px',
          background: 'light-dark(#ffffff, #1c1c28)',
          border: '1px solid light-dark(rgba(0,0,0,0.08), rgba(255,255,255,0.06))',
        },
      },
    },

    /* NavLink：导航按钮微动效 */
    NavLink: {
      styles: {
        root: {
          borderRadius: '8px',
          transition: 'background 60ms ease, transform 60ms ease, border-color 60ms ease',
        },
      },
    },

    ActionIcon: {
      styles: {
        root: {
          transition: 'background 60ms ease, transform 60ms ease',
        },
      },
    },

    /* Badge 标签 */
    Badge: {
      styles: {
        root: {
          borderRadius: '6px',
          fontWeight: 500,
        },
      },
    },
  },
});
