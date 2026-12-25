const LIST = /^(UL|OL)$/;

/**
 * Moves the list item `li` one level in (Tab) or out (Shift+Tab), as the Markdown writer reads lists: a nested list
 * sits inside an item, never directly inside another list (the browser's own "indent" makes that, and it is not saved).
 *
 * Returns false when the key has nothing to do with the list and should move the focus as usual: Shift+Tab on an item
 * of the outermost list.
 */
export function indentListItem(li: HTMLElement, outdent: boolean): boolean {
  const list = li.parentElement;
  if (!list) return false;
  const holder = list.parentElement?.closest('li');
  // the browser's own "indent" leaves a list directly inside a list: it is a level too
  const bare = list.parentElement && LIST.test(list.parentElement.tagName) ? list : null;
  if (outdent && !holder?.parentElement && !bare) return false;
  const sel = window.getSelection();
  const range = sel?.rangeCount ? sel.getRangeAt(0) : null;
  const caret = range && ([range.startContainer, range.startOffset, range.endContainer, range.endOffset] as const);
  if (outdent) {
    // the items after it stay below it, one level down
    const after: Element[] = [];
    for (let next = li.nextElementSibling; next; next = next.nextElementSibling) after.push(next);
    if (after.length) sublist(li, list).append(...after);
    (bare ?? holder!).after(li);
  } else {
    const above = li.previousElementSibling;
    // the first item has nothing to go under, and nothing goes under what is not an item or a list
    if (above && LIST.test(above.tagName)) above.append(li);
    else if (above?.tagName === 'LI') sublist(above, list).append(li);
    else return true;
  }
  if (!list.children.length) list.remove();
  if (sel && caret) sel.setBaseAndExtent(...caret);
  return true;
}

/** The list at the end of `item`, made of the same kind as `like` when there is none. */
function sublist(item: Element, like: Element): Element {
  const last = item.lastElementChild;
  if (last && LIST.test(last.tagName)) return last;
  const made = document.createElement(like.tagName);
  item.append(made);
  return made;
}
