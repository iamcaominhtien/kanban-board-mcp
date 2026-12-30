// The steps of the trial: what the control window shows and asks. The words are here, the work is in main.js.

const DESKTOP_LOOK = [
  'The painting fills the desktop, six characters walk, nothing is cut off.',
  'Minimise your other windows, then click "Count a click" on the painting three times.',
];

const DESKTOP_QUESTIONS = [
  { id: 'icons', text: 'Do you see your desktop icons on top of the painting?' },
  { id: 'counts', text: 'Did each click count exactly once?' },
  { id: 'extra', text: 'Did a click also do something else, for example move your windows away?' },
];

const MAC_DESKTOP_QUESTIONS = [
  ...DESKTOP_QUESTIONS,
  { id: 'showDesktop', text: 'After Show Desktop (F11 or Fn+F11) and back: still in its place?' },
  { id: 'spaces', text: 'After a change to another Space and back: still in its place?' },
  { id: 'stageManager', text: 'With Stage Manager on, then off: still in its place?' },
  { id: 'display', text: 'If you have a second display: after unplugging it and plugging it in, a painting on both?' },
  { id: 'sleep', text: 'After sleep and wake: still in its place and moving?' },
];

const macDesktop = {
  look: [
    ...DESKTOP_LOOK,
    'macOS may move all windows aside at a click on the desktop. This window comes back when you click it in the Dock, or at the next click on an empty part of the painting.',
    'Hide your icons and click again (macOS 14 or later): System Settings > Desktop & Dock > Desktop & Stage Manager > Show Items: untick "On Desktop". Tick it again afterwards.',
    'Another Space: Control + Right arrow. If you have only one, open Mission Control and press + at the top right.',
    'Stage Manager: Control Center in the menu bar > Stage Manager. Then try sleep, and a second display if you have one.',
  ],
  tries: [
    { id: 'ownBehind', title: 'Our own code, under the icons', questions: MAC_DESKTOP_QUESTIONS },
    {
      id: 'ownOver',
      title: 'Our own code, over the icons',
      hint: 'This one hides your icons on purpose. They come back when it stops.',
      questions: DESKTOP_QUESTIONS.slice(1),
    },
    { id: 'library', title: 'The finished library', questions: MAC_DESKTOP_QUESTIONS },
  ],
};

const linuxDesktop = {
  look: [
    ...DESKTOP_LOOK,
    'To try it with your icons hidden: press Stop, right-click the desktop > Configure Desktop and Wallpaper > Layout: Desktop, and press Start again. Folder View brings them back.',
  ],
  tries: [
    {
      id: 'own',
      title: 'Our own code',
      hint: 'KDE draws its wallpaper and icons as one picture, so here the painting covers the icons. They come back when it stops.',
      questions: DESKTOP_QUESTIONS,
    },
    {
      id: 'library',
      title: 'The finished library',
      hint: 'This one covers the icons too, or lands under the wallpaper, where nobody sees it. They come back when it stops.',
      questions: DESKTOP_QUESTIONS,
    },
  ],
};

const LOCK_QUESTIONS = [
  { id: 'seen', text: 'Did you see the test page on the lock screen?' },
  { id: 'gone', text: 'Did it go away by itself within 10 seconds?' },
  { id: 'password', text: 'Could you see the password field the whole time?' },
  { id: 'unlocked', text: 'Did your password unlock the Mac?' },
];

const macLock = {
  look: [
    'Save your work first. Press Start, then lock the Mac: Control + Command + Q.',
    'A test page may show for up to 9 seconds. Then it removes itself; if it cannot, the app ends itself after 10.',
    'Stay on the lock screen and count to 12. Press a key to see the password field.',
    'Then type your password (no Touch ID, no Watch: they unlock too early) and answer. One Start is for one lock.',
  ],
  tries: [
    { id: 'public', title: 'Official calls only', hint: 'Probably shows nothing. That is an answer too.', questions: LOCK_QUESTIONS },
    { id: 'privateSide', title: 'Private calls, left third of the screen', questions: LOCK_QUESTIONS },
    { id: 'privatePage', title: 'Private calls, whole page with a gap for the password', questions: LOCK_QUESTIONS },
    {
      id: 'crash',
      title: 'The app crashes while the Mac is locked',
      hint: 'On purpose, 3 seconds after the page shows. Open the app again afterwards and answer here.',
      questions: LOCK_QUESTIONS,
    },
  ],
};

const linuxLock = {
  look: ['Linux lets no app show a live window on the lock screen, so there is nothing to start here. This is a limit of the system.'],
  more: 'What works on KDE is a picture on the lock screen: docs/design/home-trial.md, "The lock screen on KDE".',
  tries: [],
};

/** Returns the steps in their order for a system (`darwin` or `linux`). */
function stepsFor(platform) {
  const mac = platform === 'darwin';
  return [
    { id: 'desktop', title: 'Desktop', time: mac ? '15 minutes' : '5 minutes', ...(mac ? macDesktop : linuxDesktop) },
    {
      id: 'corner',
      title: 'Corner',
      time: '5 minutes',
      look: [
        'A small window comes up at the bottom right and stays above other apps.',
        'Type a sentence in another app. Click the small window, then type on without clicking your app.',
        'Put an app in full screen: the small window goes away within a second, and comes back after full screen.',
        ...(mac ? ['If you can: share your screen in a call, and turn on a Focus. The app notes what macOS tells it.'] : []),
      ],
      tries: [
        {
          id: 'corner',
          title: 'The small window',
          questions: [
            { id: 'typing', text: 'Did every letter reach your app?' },
            { id: 'fullScreen', text: 'Was it away in full screen?' },
            { id: 'back', text: 'Did it come back after full screen?' },
          ],
        },
      ],
    },
    { id: 'lock', title: 'Lock screen', time: mac ? '8 minutes' : 'nothing to do', ...(mac ? macLock : linuxLock) },
    {
      id: 'cost',
      title: 'Cost',
      time: '9 minutes, by itself',
      look: [
        'The app measures by itself: visible, with half the steps, with the smoothest motion, covered, on battery.',
        `Before: plug the charger in, close heavy apps, minimise every other window${mac ? ', turn Stage Manager off' : ''}. Then leave the computer alone.`,
        `This window puts itself away while the painting is measured. To stop, open it again from the ${mac ? 'Dock' : 'task bar'}.`,
        'After about 6 minutes it beeps and asks you to unplug the charger, then measures 2 more minutes. It waits 15 minutes for that. Without a battery press Skip.',
      ],
      tries: [
        {
          id: 'cost',
          title: 'Measure',
          questions: [
            { id: 'fan', text: 'Did you hear the fan start?' },
            { id: 'warm', text: 'Did the computer get warm?' },
          ],
        },
      ],
    },
    {
      id: 'finish',
      title: 'Finish',
      time: '1 minute',
      look: [
        'Start takes every test window away and leaves this one open. Look at your desktop, then answer.',
        'Then press "Show the result file" and send that file. "Quit and put everything back" ends the app.',
      ],
      tries: [
        {
          id: 'back',
          title: 'Take the test windows away',
          questions: [
            { id: 'wallpaper', text: 'Is your wallpaper as it was before?' },
            { id: 'icons', text: 'Are your desktop icons as they were before?' },
          ],
        },
      ],
    },
  ];
}

module.exports = { stepsFor };
