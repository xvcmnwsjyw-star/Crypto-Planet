import { theme as antdTheme } from 'antd';

/** Design tokens taken from Guide/Colors.png + Guide/Typography.png. */
export const palette = {
  primary: {
    50: '#E2F2FF', 100: '#B9DDFF', 200: '#8AC8FF', 300: '#56B2FF', 400: '#25A1FF',
    500: '#0091FF', 600: '#0083F8', 700: '#0070E4', 800: '#005FD2', 900: '#0B3EB3',
  },
  neutral: {
    50: '#F7F8FA', 100: '#F0F1F5', 200: '#E9EAF0', 300: '#CCCED9', 400: '#AEB1BF',
    500: '#9295A6', 600: '#6C7080', 700: '#545766', 800: '#262833', 900: '#090A0D',
  },
  success: { 500: '#10B981', 600: '#059669' },
  danger: { 500: '#EF4444', 600: '#DC2626' },
  dark: { surface: '#121318', background: '#080808' },
};

export const buildTheme = (mode) => ({
  algorithm: mode === 'dark' ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
  token: {
    colorPrimary: palette.primary[600],
    colorLink: palette.primary[600],
    colorSuccess: palette.success[500],
    colorError: palette.danger[500],
    colorWarning: '#F59E0B',
    colorInfo: palette.primary[500],
    fontFamily: "'Inter', ui-sans-serif, system-ui, sans-serif",
    fontSize: 14,
    borderRadius: 10,
    wireframe: false,
    ...(mode === 'dark'
      ? {
          colorBgBase: palette.dark.background,
          colorBgContainer: palette.dark.surface,
          colorBgElevated: '#181A21',
          colorBorder: '#262833',
          colorBorderSecondary: '#1C1E26',
          colorText: palette.neutral[50],
          colorTextSecondary: palette.neutral[400],
          colorTextTertiary: palette.neutral[500],
        }
      : {
          colorBgBase: '#FFFFFF',
          colorBgContainer: '#FFFFFF',
          colorBgLayout: palette.neutral[50],
          colorBorder: palette.neutral[200],
          colorText: palette.neutral[800],
          colorTextSecondary: palette.neutral[600],
        }),
  },
  components: {
    Layout:
      mode === 'dark'
        ? { bodyBg: palette.dark.background, headerBg: palette.dark.surface, siderBg: palette.dark.surface, footerBg: palette.dark.background }
        : { bodyBg: palette.neutral[50], headerBg: '#FFFFFF', siderBg: '#FFFFFF', footerBg: palette.neutral[50] },
    Card: { paddingLG: 20 },
    Table: {
      headerBg: mode === 'dark' ? '#16181F' : palette.neutral[50],
      rowHoverBg: mode === 'dark' ? '#1A1C24' : palette.neutral[50],
    },
    Button: { fontWeight: 600, primaryShadow: '0 6px 12px rgba(0, 131, 248, 0.21)' },
    Menu: { itemBorderRadius: 8, itemMarginInline: 8 },
    Statistic: { contentFontSize: 22 },
  },
});
