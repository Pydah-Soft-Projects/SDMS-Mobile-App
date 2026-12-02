import React from 'react';
import { Text, TextInput, StyleSheet, TextStyle, StyleProp } from 'react-native';

const INTER_WEIGHT_FAMILIES = new Set([
  'Inter-Regular',
  'Inter-Medium',
  'Inter-SemiBold',
  'Inter-Bold',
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

function mapWeightToInter(weightRaw: unknown): string {
  const weight = String(weightRaw || '400').toLowerCase().trim();
  if (weight === '700' || weight === 'bold' || weight === '800' || weight === '900') {
    return 'Inter-Bold';
  }
  if (weight === '600' || weight === 'semibold' || weight === 'semi-bold') {
    return 'Inter-SemiBold';
  }
  if (weight === '500' || weight === 'medium') {
    return 'Inter-Medium';
  }
  return 'Inter-Regular';
}

/**
 * Resolves the appropriate bundled Inter font family based on fontWeight.
 * Preserves explicit monospace/cursive fonts while overriding system-font fallbacks.
 * Leaves font sizes, line heights, and spacing 100% untouched.
 */
export function resolveInterFont(style: any): string | null {
  if (!style) return 'Inter-Regular';
  const flat: TextStyle = StyleSheet.flatten(style) || {};

  if (flat.fontFamily) {
    const fam = String(flat.fontFamily).trim();
    const famLower = fam.toLowerCase();

    if (INTER_WEIGHT_FAMILIES.has(fam)) {
      if (fam === 'Inter-Regular' && flat.fontWeight) {
        return mapWeightToInter(flat.fontWeight);
      }
      return fam;
    }

    if (!SYSTEM_FONT_ALIASES.has(famLower)) {
      return null;
    }
  }

  return mapWeightToInter(flat.fontWeight);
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
    (Text as any).defaultProps.style = { fontFamily: 'Inter-Regular' };
  } catch (_) {}

  try {
    if ((TextInput as any).defaultProps == null) (TextInput as any).defaultProps = {};
    (TextInput as any).defaultProps.style = { fontFamily: 'Inter-Regular' };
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
