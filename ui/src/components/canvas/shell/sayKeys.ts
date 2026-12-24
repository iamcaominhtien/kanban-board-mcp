const mac = () => /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);

/** A shortcut as the keyboard in front of the person names its keys. */
export const sayKeys = (keys: string): string =>
  mac() ? keys.replace(/\bCtrl\b/g, '⌘').replace(/\bAlt\b/g, '⌥') : keys;
