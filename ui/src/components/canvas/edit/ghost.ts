/** The picture of a part that follows the pointer while it is dragged. */

/** What a copy needs to look the same outside its place; the long names, which every browser gives back. */
const LOOK = (
  'display flex-direction flex-wrap align-items align-content justify-content justify-items row-gap column-gap ' +
  'grid-template-columns grid-template-rows grid-auto-flow grid-column-start grid-column-end grid-row-start grid-row-end ' +
  'flex-grow flex-shrink flex-basis align-self justify-self order box-sizing position left top right bottom float ' +
  'width height min-width min-height max-width max-height margin-top margin-right margin-bottom margin-left ' +
  'padding-top padding-right padding-bottom padding-left border-top-width border-right-width border-bottom-width ' +
  'border-left-width border-top-style border-right-style border-bottom-style border-left-style border-top-color ' +
  'border-right-color border-bottom-color border-left-color border-top-left-radius border-top-right-radius ' +
  'border-bottom-left-radius border-bottom-right-radius background-color background-image background-size ' +
  'background-position background-repeat color font-family font-size font-weight font-style line-height letter-spacing ' +
  'text-align text-transform text-decoration-line text-decoration-color text-overflow white-space word-break ' +
  'overflow-wrap vertical-align list-style-type overflow-x overflow-y opacity box-shadow object-fit fill stroke ' +
  'stroke-width appearance direction'
).split(' ');

/** A part with more in it than this is shown by its name on a card: copying its look would hold up the drag. */
const MOST = 150;

export interface Ghost {
  /** Move it by so much from where the part is, in the frame's pixels. */
  move: (dx: number, dy: number) => void;
  remove: () => void;
}

/** Draw a copy of a part over its frame, which moves with the pointer. */
export function liftGhost(el: HTMLElement, name: string): Ghost {
  const doc = el.ownerDocument;
  const view = doc.defaultView!;
  const box = el.getBoundingClientRect();
  const ghost = doc.createElement('div');
  ghost.setAttribute('data-kb-ghost', '');
  ghost.style.cssText =
    `position:fixed;left:${box.x}px;top:${box.y}px;width:${box.width}px;height:${box.height}px;margin:0;z-index:2147483647;` +
    'background:#fff;border-radius:8px;box-shadow:0 8px 24px rgba(28,38,32,.28);pointer-events:none;overflow:hidden;box-sizing:border-box';
  const all = [el, ...Array.from(el.querySelectorAll('*'))];
  if (all.length <= MOST) {
    const copy = el.cloneNode(true) as HTMLElement;
    const copies = [copy, ...Array.from(copy.querySelectorAll<HTMLElement>('*'))];
    const styles = all.map((from) => {
      const css = view.getComputedStyle(from);
      return LOOK.map((p) => `${p}:${css.getPropertyValue(p)}`).join(';');
    });
    copies.forEach((to, i) => {
      to.removeAttribute('data-kb-id');
      to.removeAttribute('data-kb-lifted');
      to.removeAttribute('id');
      to.setAttribute('style', styles[i]);
    });
    Object.assign(copy.style, {
      position: 'static',
      margin: '0',
      width: `${el.offsetWidth}px`,
      height: `${el.offsetHeight}px`,
      maxWidth: 'none',
      opacity: '1',
    });
    if (view.getComputedStyle(el).display === 'inline') copy.style.display = 'inline-block';
    ghost.appendChild(copy);
  } else {
    ghost.textContent = name;
    ghost.style.cssText += ';display:grid;place-items:center;font:700 14px system-ui;color:#1c2620';
  }
  // Beside the body, where no rule of the page that counts children sees it
  doc.documentElement.appendChild(ghost);
  return {
    move: (dx, dy) => {
      ghost.style.transform = `translate(${dx}px, ${dy}px)`;
    },
    remove: () => ghost.remove(),
  };
}
