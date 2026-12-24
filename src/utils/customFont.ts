import React from 'react';
import { Text, TextInput, StyleSheet, TextStyle, StyleProp } from 'react-native';

const BUNDLED_WEIGHT_FAMILIES = new Set([
  'Inter-Regular',
  'Inter-Medium',
  'Inter-SemiBold',
  'Inter-Bold',
  'Roboto_400Regular',
  'Roboto_500Medium',
  'Roboto_700Bold',
  'RobotoSlab_700Bold',
  'Roboto-Regular',
  'Roboto-Bold',
  'RobotoSlab-Bold',
]);

const SYSTEM_FONT_ALIASES = new Set([
  'system',
  'normal',
  'inter',
  'sans-serif',
  'sans-serif-light',
  'sans-serif-thin',
  'sans-serif-condensed',
  'sans-serif-medium',
  'roboto',
  'helvetica',
  'helvetica neue',
  'arial',
  'sf pro',
  'sf pro text',
  'sf pro display',
  '.sfui-regular',
  '.sfuitext',
  '.sfuidisplay',
]);

function mapToTypographyFont(weightRaw: unknown, fontSizeRaw: unknown): string {
  const weight = String(weightRaw || '400').toLowerCase().trim();
  const isBold =
    weight === '700' ||
    weight === 'bold' ||
    weight === '800' ||
    weight === '900' ||
    weight === '600' ||
    weight === 'semibold' ||
    weight === 'semi-bold';

  const size = typeof fontSizeRaw === 'number' ? fontSizeRaw : 14;

  // Heading (>= 18px & bold/semibold): Roboto Slab Bold
  if (isBold && size >= 18) {
    return 'RobotoSlab_700Bold';
  }
  // Small headings (< 18px & bold/semibold): Roboto Bold
  if (isBold) {
    return 'Roboto_700Bold';
  }
  // Description / body: Roboto Regular
  return 'Roboto_400Regular';
}

/**
 * Resolves the appropriate bundled font family:
 * - Headings (>= 18px bold/semibold): Roboto Slab Bold
 * - Small headings (< 18px bold/semibold): Roboto Bold
 * - Descriptions / body: Roboto Regular
 */
export function resolveInterFont(style: any): string | null {
  if (!style) return 'Roboto_400Regular';
  const flat: TextStyle = StyleSheet.flatten(style) || {};
  const size = typeof flat.fontSize === 'number' ? flat.fontSize : 14;

  if (flat.fontFamily) {
    const fam = String(flat.fontFamily).trim();
    const famLower = fam.toLowerCase();

    if (fam === 'RobotoSlab_700Bold' || fam === 'RobotoSlab-Bold') {
      return 'RobotoSlab_700Bold';
    }
    if (fam === 'Roboto_700Bold' || fam === 'Roboto-Bold' || fam === 'Inter-Bold' || fam === 'Inter-SemiBold') {
      return size >= 18 ? 'RobotoSlab_700Bold' : 'Roboto_700Bold';
    }
    if (fam === 'Roboto_400Regular' || fam === 'Roboto-Regular' || fam === 'Roboto_500Medium') {
      if (flat.fontWeight) {
        return mapToTypographyFont(flat.fontWeight, size);
      }
      return 'Roboto_400Regular';
    }
    if (BUNDLED_WEIGHT_FAMILIES.has(fam)) {
      return mapToTypographyFont(flat.fontWeight, size);
    }

    if (!SYSTEM_FONT_ALIASES.has(famLower)) {
      return null;
    }
  }

  return mapToTypographyFont(flat.fontWeight, size);
}

/**
 * Applies the resolved bundled font family and clears `fontWeight` for static font files
 * so Android OEMs (Samsung/Xiaomi/Oppo/Vivo) and iOS do not apply faux-bold or fall back
 * to device/user-selected system fonts.
 */
export function applyBundledFont<T extends TextStyle>(style: StyleProp<T>): StyleProp<T> {
  if (Array.isArray(style) && (style as any).__isBundledFontNormalized) {
    return style;
  }

  const flat: TextStyle = (style ? StyleSheet.flatten(style) : null) || {};
  const fontFam = resolveInterFont(flat);

  if (fontFam) {
    const next = [style, { fontFamily: fontFam, fontWeight: undefined } as unknown as T];
    (next as any).__isBundledFontNormalized = true;
    return next;
  }

  if (
    flat.fontFamily &&
    String(flat.fontFamily).toLowerCase().includes('dancingscript') &&
    flat.fontWeight !== undefined
  ) {
    const next = [style, { fontWeight: undefined } as unknown as T];
    (next as any).__isBundledFontNormalized = true;
    return next;
  }

  return style;
}

function patchTextProps(props: any): any {
  if (!props) return { style: applyBundledFont(undefined) };
  const nextStyle = applyBundledFont(props.style);
  if (nextStyle === props.style) return props;
  return { ...props, style: nextStyle };
}

function wrapJsxFactory(originalFn: any) {
  if (typeof originalFn !== 'function' || (originalFn as any).__isInterPatched) {
    return originalFn;
  }
  const wrapped = function (this: any, type: any, props: any, ...rest: any[]) {
    if (type === Text || type === TextInput) {
      return originalFn.call(this, type, patchTextProps(props), ...rest);
    }
    return originalFn.call(this, type, props, ...rest);
  };
  (wrapped as any).__isInterPatched = true;
  return wrapped;
}

/**
 * Initializes strict app-level bundled font control across React 19 / React Native 0.81+.
 * Hooks JSX runtime factories (`jsx`, `jsxs`, `jsxDEV`, `React.createElement`) plus legacy
 * `render`/`defaultProps` so every Text, TextInput, button, modal, header, and third-party
 * component uses our bundled Inter / DancingScript fonts without system-font fallbacks.
 */
export function initGlobalFont() {
  // 1. React 19 JSX runtime & createElement hooks (covers 100% of Text & TextInput elements)
  try {
    (React as any).createElement = wrapJsxFactory((React as any).createElement);
  } catch (_) {}

  try {
    const jsxRuntime = require('react/jsx-runtime');
    if (jsxRuntime) {
      if (jsxRuntime.jsx) jsxRuntime.jsx = wrapJsxFactory(jsxRuntime.jsx);
      if (jsxRuntime.jsxs) jsxRuntime.jsxs = wrapJsxFactory(jsxRuntime.jsxs);
    }
  } catch (_) {}

  try {
    const jsxDevRuntime = require('react/jsx-dev-runtime');
    if (jsxDevRuntime && jsxDevRuntime.jsxDEV) {
      jsxDevRuntime.jsxDEV = wrapJsxFactory(jsxDevRuntime.jsxDEV);
    }
  } catch (_) {}

  // 2. Legacy forwardRef / defaultProps fallback
  try {
    if ((Text as any).defaultProps == null) (Text as any).defaultProps = {};
    (Text as any).defaultProps.style = { fontFamily: 'Roboto_400Regular' };
  } catch (_) {}

  try {
    if ((TextInput as any).defaultProps == null) (TextInput as any).defaultProps = {};
    (TextInput as any).defaultProps.style = { fontFamily: 'Roboto_400Regular' };
  } catch (_) {}

  try {
    const textRender = (Text as any).render;
    if (typeof textRender === 'function' && !(textRender as any).__isInterPatched) {
      const patchedTextRender = function (this: any, props: any, ref: any) {
        return textRender.call(this, patchTextProps(props), ref);
      };
      (patchedTextRender as any).__isInterPatched = true;
      (Text as any).render = patchedTextRender;
    }
  } catch (_) {}

  try {
    const textInputRender = (TextInput as any).render;
    if (typeof textInputRender === 'function' && !(textInputRender as any).__isInterPatched) {
      const patchedTextInputRender = function (this: any, props: any, ref: any) {
        return textInputRender.call(this, patchTextProps(props), ref);
      };
      (patchedTextInputRender as any).__isInterPatched = true;
      (TextInput as any).render = patchedTextInputRender;
    }
  } catch (_) {}
}
