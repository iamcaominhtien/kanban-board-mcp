/**
 * Whether a key belongs to an input method that is putting a word together. Safari ends the word before it sends the
 * key, so there only the code 229 ("the input method has it") still says so.
 */
export const composing = (key: { readonly isComposing: boolean; readonly keyCode: number }) =>
  key.isComposing || key.keyCode === 229;
