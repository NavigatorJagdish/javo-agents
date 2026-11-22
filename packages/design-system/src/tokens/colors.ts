export const colors = {
  brand: {
    midnightNavy: '#09090A',
    deepSpace: '#111112',
    cardSurface: '#19191B',
    elevatedSurface: '#232325',
    electricCyan: '#C8B184',
    cyanHover: '#E0CDA5',
    cyanDim: 'rgba(200, 177, 132, 0.14)',
    violetAccent: '#B69B66',
    violetHover: '#C8B184',
    violetDim: 'rgba(182, 155, 102, 0.16)',
  },
  neutral: {
    white: '#FFFFFF',
    softSilver: '#F4F1EA',
    mutedSilver: '#94A3B8',
    slateBorder: 'rgba(226, 230, 240, 0.12)',
    lightBg: '#F7F5EF',
    lightSurface: '#FFFFFF',
    lightText: '#0F172A',
    lightMuted: '#475569',
    lightBorder: '#E2E8F0',
  },
  semantic: {
    success: '#10B981',
    successDim: 'rgba(16, 185, 129, 0.15)',
    warning: '#F59E0B',
    warningDim: 'rgba(245, 158, 11, 0.15)',
    error: '#EF4444',
    errorDim: 'rgba(239, 68, 68, 0.15)',
    info: '#38BDF8',
    infoDim: 'rgba(56, 189, 248, 0.15)',
  },
  gradients: {
    cyanPrimary: 'linear-gradient(135deg, #C8B184 0%, #B69B66 100%)',
    cyanViolet: 'linear-gradient(135deg, #C8B184 0%, #B69B66 100%)',
    navyCard: 'linear-gradient(160deg, rgba(25, 25, 27, 0.85) 0%, rgba(17, 17, 18, 0.95) 100%)',
    glowCyan: '0 0 24px rgba(200, 177, 132, 0.25)',
    glowViolet: '0 0 24px rgba(182, 155, 102, 0.28)',
  },
} as const;

export type ColorTokens = typeof colors;
