// "side" fills a window that is a third of the screen wide, "page" the whole screen.

document.body.className = location.hash === '#page' ? 'page' : 'side';
