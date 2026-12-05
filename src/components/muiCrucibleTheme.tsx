import * as muiColors from '@mui/material/colors';
import {alpha} from '@mui/system';

const SPACING_STEPS = [0, 4, 8, 16, 32, 64];

/**
 * Spacing scale. Integer factors index into `SPACING_STEPS`; MUI components
 * also request fractional factors (e.g. `spacing(0.5)`), which the array form
 * can't express, so interpolate between neighboring steps.
 */
const spacing = (factor: number) => {
  const last = SPACING_STEPS.length - 1;
  const i = Math.max(0, Math.min(last, Math.floor(factor)));
  if (i === last || factor === i) {
    return SPACING_STEPS[i];
  }
  const frac = factor - i;
  return SPACING_STEPS[i] + (SPACING_STEPS[i + 1] - SPACING_STEPS[i]) * frac;
};

export const muiCrucibleTheme = {
  spacing,
  typography: {
    fontFamily: 'Radley, serif',
  },
  palette: {
    primary: {
      main: muiColors.lightBlue.A400,
    },
    secondary: {
      main: muiColors.pink.A200,
      contrastText: muiColors.grey[100],
      light: muiColors.grey[500],
    },
    text: {
      primary: muiColors.grey[900],
      secondary: alpha(muiColors.grey[900], 0.54),
      disabled: alpha(muiColors.common.black, 0.3),
    },
    background: {
      paper: muiColors.common.white,
    },
    divider: muiColors.grey[300],
  },
} as const;
