/** TEMPORARY: a smell for the trial scan. */
export function trialSmell(a: number) {
  var unused = 1;
  if (a === a) {
    return a > 1 ? (a > 2 ? 'x' : 'y') : 'z';
  }
  return 'z';
}
