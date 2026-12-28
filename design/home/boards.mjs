// The 70 boards of the Home and Lock design, page by page, in the order they sit on the canvas.
export const PAGES = {
  home_widgets: ['WidgetKit'],
  home_layouts: ['LayoutShelf', 'LayoutSide', 'LayoutQuiet', 'LayoutLock', 'Shelf169', 'Shelf219', 'Shelf916'],
  home_board: ['HomeActive', 'BoardRules', 'HaFull', 'HaBoard', 'HaShelf', 'HaTurn', 'HaSide', 'HaPic', 'HaMenu', 'HaWish', 'HaSet', 'Ha60', 'HaEmpty', 'Ha169', 'Ha219', 'Ha916'],
  home_add: ['WgTry', 'WgAll', 'WgNone', 'WgFree', 'WgRow'],
  home_lock: ['LkEdit', 'LkNames', 'LkBoard', 'LkNums', 'LkRest', 'Lk169', 'Lk219', 'Lk916'],
  home_paintings: ['PtSuHome', 'PtSuLock', 'PtSuNums', 'PtKit', 'PtLiHome', 'PtLiLock', 'PtLiNums', 'PtMgHome', 'PtMgLock', 'PtMgNums', 'PtFlHome', 'PtFlLock', 'PtFlNums', 'PtCiHome', 'PtCiLock', 'PtCiNums', 'PtGaHome', 'PtGaLock', 'PtGaNums'],
  home_cast: ['CastMeet'],
  home_call: ['CallTry', 'CallApps', 'CallTab', 'CallLock', 'CallRules'],
  home_auto: ['AutoWhy', 'AutoFlow', 'AutoTicket', 'AutoRules', 'AutoGoal', 'AutoRelease', 'AutoHome', 'AutoLock'],
};

export const BOARDS = Object.values(PAGES).flat();
