/* Small runtime for the portfolio pages: renders the page markup, keeps {{ holes }} up to date,
   and picks the desktop or the phone layout by screen width. */
(function () {
  'use strict';
  var BREAK = 820;
  var HOLE = /\{\{\s*([A-Za-z0-9_.$]+)\s*\}\}/g;

  function lookup(scope, path) {
    var parts = path.split('.'), v = scope;
    for (var i = 0; i < parts.length; i++) { if (v == null) return undefined; v = v[parts[i]]; }
    return v;
  }
  function fill(tpl, scope) {
    return tpl.replace(HOLE, function (_, p) { var v = lookup(scope, p); return v == null ? '' : String(v); });
  }
  function single(tpl) { var m = /^\s*\{\{\s*([A-Za-z0-9_.$]+)\s*\}\}\s*$/.exec(tpl); return m ? m[1] : null; }

  function DCLogic(props) { this.props = props || {}; this.state = {}; }
  DCLogic.prototype.setState = function (s) {
    var next = typeof s === 'function' ? s(this.state, this.props) : s;
    if (next) for (var k in next) this.state[k] = next[k];
    if (this.__view) this.__view.schedule();
  };
  window.DCLogic = DCLogic;

  /* Compile a subtree into bindings. Returns an updater (scope) => void. */
  function bind(root, refsOut) {
    var ups = [];
    function walk(node) {
      if (node.nodeType === 3) {
        var t = node.nodeValue;
        if (t.indexOf('{{') >= 0) {
          var last = null;
          ups.push(function (sc) { var v = fill(t, sc); if (v !== last) { node.nodeValue = v; last = v; } });
        }
        return;
      }
      if (node.nodeType !== 1) return;
      if (node.tagName === 'SC-FOR') { forLoop(node); return; }
      var attrs = Array.prototype.slice.call(node.attributes);
      attrs.forEach(function (a) {
        var name = a.name, val = a.value;
        if (name === 'hint-placeholder-count') { node.removeAttribute(name); return; }
        if (val.indexOf('{{') < 0) return;
        node.removeAttribute(name);
        var path = single(val);
        if (name === 'ref') {
          ups.push(function (sc) { if (!node.__refDone) { node.__refDone = true; var f = lookup(sc, path); if (typeof f === 'function') refsOut.push(function () { f(node); }); } });
          return;
        }
        if (/^on[a-z]/i.test(name)) {
          var ev = name.slice(2).toLowerCase(), cur = null;
          node.addEventListener(ev, function (e) { if (typeof cur === 'function') return cur(e); });
          ups.push(function (sc) { cur = lookup(sc, path); });
          return;
        }
        var lastA = null;
        ups.push(function (sc) {
          var v = fill(val, sc);
          if (v === lastA) return; lastA = v;
          if (name === 'class') node.setAttribute('class', v); else node.setAttribute(name, v);
        });
      });
      Array.prototype.slice.call(node.childNodes).forEach(walk);
    }
    function forLoop(el) {
      var listPath = single(el.getAttribute('list')), as = el.getAttribute('as') || 'item';
      var tpl = document.createElement('template');
      tpl.innerHTML = el.innerHTML;
      var anchor = document.createComment('for');
      el.parentNode.replaceChild(anchor, el);
      var items = [];
      ups.push(function (sc) {
        var list = lookup(sc, listPath) || [];
        if (list.length !== items.length) {
          items.forEach(function (it) { it.nodes.forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); }); });
          items = [];
          var after = anchor;
          for (var i = 0; i < list.length; i++) {
            var frag = tpl.content.cloneNode(true), nodes = Array.prototype.slice.call(frag.childNodes), refs = [];
            var up = bindNodes(nodes, refs);
            items.push({ nodes: nodes, up: up, refs: refs });
            var parent = anchor.parentNode, ref = after.nextSibling;
            nodes.forEach(function (n) { parent.insertBefore(n, ref); });
            after = nodes[nodes.length - 1] || after;
          }
        }
        items.forEach(function (it, i) {
          var s = Object.create(sc); s[as] = list[i];
          it.up(s);
          it.refs.splice(0).forEach(function (r) { r(); });
        });
      });
    }
    walk(root);
    return function (sc) { ups.forEach(function (u) { u(sc); }); };
  }
  function bindNodes(nodes, refs) {
    var ups = nodes.map(function (n) { return bind(n, refs); });
    return function (sc) { ups.forEach(function (u) { u(sc); }); };
  }

  function mount() {
    var mobile = (window.innerWidth || document.documentElement.clientWidth) < BREAK;
    var which = mobile && document.getElementById('v-mobile') ? 'mobile' : 'desktop';
    var tpl = document.getElementById('v-' + which), js = document.getElementById('js-' + which);
    var frag = tpl.content.cloneNode(true);
    var helmet = frag.querySelector('helmet');
    if (helmet) { Array.prototype.slice.call(helmet.childNodes).forEach(function (n) { if (n.nodeType === 1) document.head.appendChild(n); }); helmet.parentNode.removeChild(helmet); }
    var Component = new Function('DCLogic', js.textContent + '\nreturn Component;')(DCLogic);
    var comp = new Component({});
    var nodes = Array.prototype.slice.call(frag.childNodes), refs = [];
    var update = bindNodes(nodes, refs);
    var pending = false;
    comp.__view = {
      schedule: function () {
        if (pending) return; pending = true;
        Promise.resolve().then(function () { pending = false; render(); });
      }
    };
    function render() {
      update(comp.renderVals());
      refs.splice(0).forEach(function (r) { r(); });
    }
    render();
    nodes.forEach(function (n) { document.body.appendChild(n); });
    document.documentElement.setAttribute('data-layout', which);
    if (comp.componentDidMount) comp.componentDidMount();
    var lastMobile = mobile;
    window.addEventListener('resize', function () {
      var m = window.innerWidth < BREAK;
      if (m !== lastMobile && document.getElementById('v-mobile')) { lastMobile = m; location.reload(); }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
