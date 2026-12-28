// Runs a Home board (`*.dc.html`) in a plain browser, without the design canvas.
// Older boards in this folder are left as the browser parsed them.
// A small stand-in for the canvas runtime: {{ values }}, <sc-if>, <sc-for>, on* handlers and setState.
// The canvas serves pictures at /_blob/<id>; here each id is a still frame in ../images/home/art/.
// If a board cannot be run, the page is left as the browser parsed it.
(function () {
  const ART = new URL('../images/home/art/', document.currentScript.src).href;
  const BLOBS = {
    '678625edb22e1ec2d6938935484e8788': 'ba_work_fe.webp',
    'ee1195e0b0a2b5dfb1751ff649840d2d': 'data_work_fe.webp',
    '97c4adf42f13055f5af59a754180b1db': 'designer_ask_fe.webp',
    'bcb1d13761b57ff6310ec72f894d2218': 'designer_work_fe.webp',
    'c90575a01f14e6553eeeab9972043530': 'dev_ask_fe.webp',
    'c0423b191076d18a566c98082044b50c': 'dev_done_fe.webp',
    '49662d37f9c1d46a0403096d813dc8c0': 'dev_rest_fe.webp',
    '60cb9ba1514b2d5059afb81cb7309f62': 'dev_stuck_fe.webp',
    'caa2bbd1031a620230aa6c75f983d55b': 'dev_work_be.webp',
    '527873cc7430712c31fc9ee15d231c6c': 'dev_work_fe.webp',
    'f9263fc68ec6ee4e77e3f7c26f2de694': 'devops_work_be.webp',
    '90977690c7ed5fcf1270711ea8395f02': 'devops_work_fe.webp',
    'f5c9c14aab1936cfbb3e9b208243bf40': 'guest_ask_ex.webp',
    '362b216506ff66c23fe99053e0d649d6': 'guest_done_ex.webp',
    'b4012572eda9bff13c48549cecc80ecb': 'guest_rest_ex.webp',
    '7d776b4a2d81ab787146a2abb5679ce4': 'guest_work_ex.webp',
    '73bd10495bb3f91f4036a325749104b4': 'lead_ask_fe.webp',
    '9c6ba5c7d8a9cbca24e418f443cfde54': 'lead_done_fe.webp',
    'ab9073ea94241727a7cc9df8d58f77cc': 'lead_rest_do.webp',
    '4de9cb0b8d7573df62956dcb29412b26': 'lead_rest_fe.webp',
    '0a405be0e4f16b0e04b2cca23ba978d3': 'lead_stuck_fe.webp',
    '706dea00f57686b10310bfcf60043c06': 'lead_work_be.webp',
    '6cea3c362376f9fca5efe2cbfc234d57': 'lead_work_do.webp',
    'fd536e5422d74f0390a171ceb6ab3030': 'lead_work_fe.webp',
    '3f83ef37cd146d3c6aa635b6adacf846': 'painting-city.webp',
    '7ec2bc225f998c5abea9a5680aab53a7': 'painting-flowers.webp',
    'ae12467d4d88422b3c401c861154ae56': 'painting-garden.webp',
    '46c77048c17f2eeb41ac26e04f3d332a': 'painting-lilies.webp',
    '3ddc57824b8e31540538872ecb28525e': 'painting-magpie.webp',
    '17c933b86170cf0e3029b86a2cbc3807': 'painting-sunrise.webp',
    'c82e3eda998849fb16b6201862df7025': 'pm_ask_fe.webp',
    'd6052cd57febdf434094e08b07853f51': 'pm_done_fe.webp',
    '6d53c52f758b24b63be1ec793d2f1ec7': 'pm_rest_fe.webp',
    '13ac82fa5410c55c2bad96f6255f6fe4': 'pm_work_fe.webp',
    'f5c549dbd0b50d257072fc58461657aa': 'qa_work_be.webp',
    '6cb123dfffa4597e03702be3a0c19661': 'qa_work_fe.webp',
    '298e88e955f242907528517a79e8ffcd': 'reviewer_ask_be.webp',
    '8fedc920cd3c8ffbf3363c52bc9a0c55': 'reviewer_ask_fe.webp',
    '3c5cca0b00c7c6d40abfbe20f8a97f0b': 'reviewer_done_be.webp',
    'a7bb8e58c5c09a0f647c2554f059a9cb': 'reviewer_done_fe.webp',
    '9f2db8b2a792d3407ee26fc6c35612f0': 'reviewer_rest_be.webp',
    '4e0b98bb602860403db929c42cf028d5': 'reviewer_rest_fe.webp',
    '7f2f03374d4ecab31033fef719b65b6f': 'reviewer_stuck_be.webp',
    'f9972ddf7ee442b355ebe960e903557c': 'reviewer_work_be.webp',
    '6ed38e2e49fbc9c0e1ca51689d5adf35': 'reviewer_work_do.webp',
    '19dd1dac2600b462474d030eba8d7d5e': 'reviewer_work_fe.webp',
    'ec3b4b2cb5b18a0530afb86fdc3ee5c2': 'security_ask_be.webp',
    'eaf0cc164e5221ec4902e42f0faecd7d': 'security_done_be.webp',
    '5f49c7f60cf9d258594ef01aa329c317': 'security_rest_be.webp',
    '57047b98edcd2b4943daa88d98cf8cc2': 'security_work_be.webp',
    '2219e2ec153c6b91dd3cbfbed19d65dd': 'security_work_fe.webp',
    '4f711e71510160bc83472ffed611d139': 'starry-1610.webp',
    '81e7e2322383a09c166089be22fcafb2': 'starry-169.webp',
    'f25346ed8e64bc052b41b7046a30855c': 'starry-219.webp',
    '6560f43574638e794f668cc22e384ba5': 'starry-916.webp',
    '04b6816f7eac2471978d199a1086a06a': 'tester_ask_fe.webp',
    '113a58c5278680f7d789e15a57f7136a': 'tester_work_fe.webp',
    '2fe30ae3df58b7f0fb47872718da114a': 'triage_work_fe.webp',
    'd31ed4a1689c95e4e4fe6dfc96e31206': 'writer_work_do.webp',
    'b0430cc42de0b13ae27b67fbed53dfed': 'writer_work_fe.webp',
    'c0ca357ecb1e65cb268408748ee9fd04': 'boardai_work.webp',
    'dc0ec4ae544337cb147c8315d78f306e': 'boardai_ask.webp',
    '2425fbc2f71b457967ff28cd3793c871': 'boardai_done.webp',
    '1b9d59e300d84d15a23e196befca3194': 'boardai_rest.webp',
    '9ececfa8ac0a388a3a1dabb6474a74ea': 'boardai_stuck.webp',
  };
  const local = (text) => text.replace(/\/_blob\/([0-9a-f]{32})/g, (all, id) => (BLOBS[id] ? ART + BLOBS[id] : all));

  function boot() {
    const host = document.querySelector('x-dc');
    const script = document.querySelector('[data-dc-script]');
    if (!host || !script) return;
    const helmet = host.querySelector('helmet');
    if (helmet) {
      document.head.append(...helmet.childNodes);
      helmet.remove();
    }
    const template = local(host.innerHTML);
    const root = document.createElement('div');
    let board;

    class DCLogic {
      constructor(props) { this.props = props || {}; }
      setState(patch, then) {
        this.state = { ...this.state, ...(typeof patch === 'function' ? patch(this.state, this.props) : patch) };
        draw();
        if (then) then();
      }
      forceUpdate() { draw(); }
    }

    const hole = /{{\s*(.*?)\s*}}/g;
    const whole = /^{{\s*(.*?)\s*}}$/;
    function get(scope, path) {
      if (path === 'true') return true;
      if (path === 'false') return false;
      const value = path.split('.').reduce((a, k) => (a == null ? a : a[k]), scope);
      if (value === undefined) console.warn('board value missing: ' + path);
      return value;
    }
    const text = (s, scope) => s.replace(hole, (_, path) => get(scope, path) ?? '');

    function fill(node, scope) {
      if (node.nodeType === 3) { node.data = text(node.data, scope); return; }
      if (node.nodeType !== 1) return;
      const tag = node.localName;
      if (tag === 'sc-if' || tag === 'sc-for') {
        const value = get(scope, node.getAttribute(tag === 'sc-if' ? 'value' : 'list').match(whole)[1]);
        const out = [];
        const add = (inner) => {
          for (const child of node.childNodes) {
            const wrap = document.createElement('div');
            wrap.append(child.cloneNode(true));
            fill(wrap.firstChild, inner);
            out.push(...wrap.childNodes);
          }
        };
        if (tag === 'sc-if') { if (value) add(scope); }
        else (value || []).forEach((item, i) => add({ ...scope, [node.getAttribute('as')]: item, $index: i }));
        node.replaceWith(...out);
        return;
      }
      for (const attr of [...node.attributes]) {
        const only = attr.value.match(whole);
        if (attr.name.startsWith('on') && only) {
          const handler = get(scope, only[1]);
          const type = attr.name.slice(2) === 'change' ? 'input' : attr.name.slice(2);
          node.removeAttribute(attr.name);
          if (handler) node.addEventListener(type, handler);
        } else if (attr.value.includes('{{')) {
          node.setAttribute(attr.name, local(text(attr.value, scope)));
        }
      }
      for (const child of [...node.childNodes]) fill(child, scope);
    }

    function draw() {
      const box = document.createElement('div');
      box.innerHTML = template;
      const values = board.renderVals();
      for (const child of [...box.childNodes]) fill(child, values);
      // Keep the caret where it was: the whole board is drawn again on every change.
      const focused = [...root.querySelectorAll('input')].indexOf(document.activeElement);
      root.replaceChildren(...box.childNodes);
      const input = root.querySelectorAll('input')[focused];
      if (input) {
        input.focus();
        if (input.type === 'text') input.setSelectionRange(input.value.length, input.value.length);
      }
    }

    try {
      const Component = new Function('DCLogic', local(script.textContent) + ';return Component')(DCLogic);
      board = new Component({});
      if (!board.renderVals) return;
      board.state = board.state || {};
      draw();
    } catch (error) {
      console.error('board not run:', error);
      return;
    }
    host.replaceWith(root);
    if (board.componentDidMount) board.componentDidMount();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
