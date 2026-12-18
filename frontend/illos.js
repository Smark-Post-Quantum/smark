// Isometric line illustrations, drawn in code so they stay crisp and follow the theme colours.
// Each scene is built from boxes, discs, lines and mono labels, then fitted to its own viewBox.
(() => {
  const C30 = Math.cos(Math.PI / 6);

  function scene(s = 10) {
    const out = [], pts = [];
    const P = (x, y, z) => { const p = [(x - y) * C30 * s, (x + y) * 0.5 * s - z * s]; pts.push(p); return p; };
    const fmt = (arr) => arr.map((p) => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ");
    const api = {
      poly(p3, cls) { out.push(`<polygon class="${cls}" points="${fmt(p3.map((p) => P(...p)))}"/>`); return api; },
      line(a, b, cls = "il-ln") { const A = P(...a), B = P(...b); out.push(`<line class="${cls}" x1="${A[0].toFixed(1)}" y1="${A[1].toFixed(1)}" x2="${B[0].toFixed(1)}" y2="${B[1].toFixed(1)}"/>`); return api; },
      path(p3, cls = "il-ln") { out.push(`<polyline class="${cls}" points="${fmt(p3.map((p) => P(...p)))}"/>`); return api; },
      // n evenly spaced lines across a quad (a-b is one edge, d-c the opposite one)
      rows(a, b, c, d, n, cls = "il-fine", inset = 0.12) {
        for (let i = 1; i <= n; i++) {
          const t = i / (n + 1);
          const L = a.map((v, k) => v + (d[k] - v) * t), R = b.map((v, k) => v + (c[k] - v) * t);
          const l2 = L.map((v, k) => v + (R[k] - v) * inset), r2 = R.map((v, k) => v + (L[k] - v) * inset);
          api.line(l2, r2, cls);
        }
        return api;
      },
      box(x, y, z, w, d, h, o = {}) {
        const t = z + h;
        api.poly([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, t], [x + w, y, t]], o.r || "il-r");
        api.poly([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, t], [x, y + d, t]], o.l || "il-l");
        api.poly([[x, y, t], [x + w, y, t], [x + w, y + d, t], [x, y + d, t]], o.top || "il-top");
        if (o.rowsR) api.rows([x + w, y, t], [x + w, y + d, t], [x + w, y + d, z], [x + w, y, z], o.rowsR);
        if (o.rowsL) api.rows([x, y + d, t], [x + w, y + d, t], [x + w, y + d, z], [x, y + d, z], o.rowsL);
        if (o.slots) for (const [sx, sy, sw, sd, cls] of o.slots) api.poly([[x + sx, y + sy, t], [x + sx + sw, y + sy, t], [x + sx + sw, y + sy + sd, t], [x + sx, y + sy + sd, t]], cls || "il-slot");
        return api;
      },
      ring(cx, cy, z, r, a0 = 0, a1 = Math.PI * 2, n = 48) {
        const p = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * (i / n); p.push([cx + r * Math.cos(a), cy + r * Math.sin(a), z]); } return p;
      },
      disc(cx, cy, z, r, h, o = {}) {
        const front = api.ring(cx, cy, z + h, r, -Math.PI / 4, (3 * Math.PI) / 4, 32);
        const base = api.ring(cx, cy, z, r, -Math.PI / 4, (3 * Math.PI) / 4, 32).reverse();
        if (h > 0) api.poly([...front, ...base], o.side || "il-r");
        api.poly(api.ring(cx, cy, z + h, r), o.top || "il-top");
        return api;
      },
      dot(x, y, z, cls = "il-dot", r = 3) { const p = P(x, y, z); out.push(`<circle class="${cls}" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${r}"/>`); return api; },
      // a mono label with a small square, joined to its 3D point by a leader line
      tag(at, text, dx, dy, o = {}) {
        const p = P(...at), w = Math.max(o.w || 0, text.length) * 6.3 + 24, h = 17;
        const lx = p[0] + dx, ly = p[1] + dy, bx = dx >= 0 ? lx : lx - w;
        pts.push([bx, ly - h / 2], [bx + w, ly + h / 2]);
        out.push(`<g class="il-tag${o.accent ? " is-accent" : ""}">
          <polyline class="il-lead" points="${p[0].toFixed(1)},${p[1].toFixed(1)} ${lx.toFixed(1)},${ly.toFixed(1)}"/>
          <rect x="${bx.toFixed(1)}" y="${(ly - h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h}" rx="2"/>
          <rect class="il-sq" x="${(bx + 6).toFixed(1)}" y="${(ly - 3.5).toFixed(1)}" width="7" height="7"/>
          <text x="${(bx + 18).toFixed(1)}" y="${(ly + 3.6).toFixed(1)}"${o.id ? ` data-live="${o.id}"` : ""}>${text}</text></g>`);
        return api;
      },
      svg(label, pad = 14) {
        const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
        const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad, w = Math.max(...xs) - x0 + pad, h = Math.max(...ys) - y0 + pad;
        return `<svg class="illo" viewBox="${x0.toFixed(0)} ${y0.toFixed(0)} ${w.toFixed(0)} ${h.toFixed(0)}" role="img" aria-label="${label}">${out.join("")}</svg>`;
      },
    };
    return api;
  }

  // ---------- scenes ----------
  // exchange building with columns and a pediment
  function exchange(S, x, y) {
    S.box(x, y, 0, 14, 10, 1.2, { rowsL: 1 });
    S.box(x + 0.8, y + 0.6, 1.2, 12.4, 2.4, 7, { rowsR: 0 });
    for (let i = 0; i < 5; i++) S.box(x + 1.2 + i * 2.7, y + 7.6, 1.2, 1, 1, 7, { top: "il-r" });
    S.box(x, y, 8.2, 14, 10, 1, { rowsL: 1 });
    S.poly([[x, y, 9.2], [x + 7, y, 12], [x + 7, y + 10, 12], [x, y + 10, 9.2]], "il-top");
    S.poly([[x + 7, y, 12], [x + 14, y, 9.2], [x + 14, y + 10, 9.2], [x + 7, y + 10, 12]], "il-r");
    S.poly([[x, y + 10, 9.2], [x + 14, y + 10, 9.2], [x + 7, y + 10, 12]], "il-l");
  }
  function tower(S, x, y, h = 14) {
    S.box(x, y, 0, 6, 6, h, { rowsR: Math.round(h / 2), rowsL: Math.round(h / 2) });
    S.dot(x + 6, y + 1.2, h - 1.4, "il-dot is-pulse", 2.4);
  }
  function stack(S, x, y, z, n, accentTop) {
    for (let i = 0; i < n; i++) S.box(x, y, z + i * 1.1, 4, 4, 1, { top: i === n - 1 && accentTop ? "il-top is-accent" : "il-top" });
  }

  // a tree of hashes on a slab: 4 leaves, 2 nodes, 1 root, in the x/z plane at depth y
  function merkle(S, x, y, o = {}) {
    const k = o.k || 1, c = 1.8 * k, hc = c / 2;
    S.box(x, y - 4 * k, 0, 14 * k, 9 * k, 1.2, { rowsL: 1 });
    const leaf = [0, 3.4, 6.8, 10.2].map((d) => x + (1 + d) * k), mid = [x + 2.7 * k, x + 9.5 * k], root = x + 6.1 * k;
    const z1 = 1.2, z2 = 1.2 + 4.8 * k, z3 = 1.2 + 9.4 * k;
    const hot = o.path; // index of a leaf whose path to the root is highlighted
    leaf.forEach((lx, i) => S.box(lx, y, z1, c, c, c, { top: hot === i ? "il-top is-accent" : "il-top" }));
    leaf.forEach((lx, i) => S.line([lx + hc, y + hc, z1 + c], [mid[i >> 1] + hc, y + hc, z2], hot === i ? "il-ln is-strong" : "il-ln"));
    mid.forEach((mx, i) => S.box(mx, y, z2, c, c, c, { top: hot != null && hot >> 1 === i ? "il-top is-accent" : "il-top" }));
    mid.forEach((mx, i) => S.line([mx + hc, y + hc, z2 + c], [root + hc, y + hc, z3], hot != null && hot >> 1 === i ? "il-ln is-strong" : "il-ln"));
    S.box(root, y, z3, c, c, c, { top: "il-top is-accent" });
    return { rootAt: [root + hc, y + hc, z3 + c], leaf: leaf.map((v) => [v + hc, y + hc, z1 + c]), mid: mid.map((v) => [v + hc, y + hc, z2 + c]) };
  }
  // a seal: a thick disc with an engraved ring
  function sealDisc(S, x, y, r, accent) {
    S.disc(x, y, 0, r, 1.4, { top: accent ? "il-top is-accent" : "il-top" });
    S.path(S.ring(x, y, 1.4, r * 0.62), "il-arc");
  }

  const SCENES = {
    hero() {
      const S = scene(10);
      // ground rails the pipeline sits on
      S.line([-4, 30, 0], [76, -50, 0], "il-grid").line([-8, 26, 0], [72, -54, 0], "il-grid");
      tower(S, 0, 14, 15);
      // receipts: three cards in a rack, each line of text on its face
      S.box(11, 2, 0, 10, 12, 1.2);
      for (let i = 0; i < 3; i++) S.box(12.5 + i * 2.8, 4, 1.2, 1.2, 8, 5.5, { rowsR: 4, top: i === 2 ? "il-top is-accent" : "il-top" });
      S.path([[6, 18, 5], [9, 15, 3], [12, 11, 1.4]], "il-flow");
      // the batch hashed into one root
      const m = merkle(S, 25, -4, { k: 1.3 });
      S.path([[21, 6, 1.4], [23.5, 2, 1], [25.5, -1, 1.4]], "il-flow");
      // the root signed: a seal, then older seals it links back to
      S.path([[43, -6, 1], [45, -13, 1], [46.5, -18, 1]], "il-flow");
      sealDisc(S, 49, -22, 4, true);
      sealDisc(S, 59, -32, 3, false);
      sealDisc(S, 67, -40, 2.4, false);
      S.line([52.5, -25.5, 1.4], [56.8, -29.8, 1.4], "il-ln il-dash").line([61.2, -34.2, 1.4], [65.2, -38.2, 1.4], "il-ln il-dash");
      S.tag([3, 14, 15], "PERPS · 24/7", -10, -40);
      S.tag([18.8, 4, 6.7], "RECEIPT r_0000", -30, -66, { id: "receipt", w: 16 });
      S.tag(m.rootAt, "MERKLE ROOT", 26, -50, { id: "root", w: 18 });
      S.tag([49, -22, 1.4], "SEAL #0 · SLH-DSA", 34, -62, { id: "seal", accent: true, w: 18 });
      S.tag([57, -27.5, 1.4], "PREV HASH", 24, 40);
      return S.svg("A perps feed tower, a rack of price receipts, a Merkle tree hashing them to one root, and a chain of signed seals");
    },
    receipt() {
      const S = scene(9);
      // one receipt lying flat, its fields as lines, and the hash stamp beside it
      S.box(0, 0, 0, 11, 15, 1);
      S.rows([0, 0, 1], [11, 0, 1], [11, 15, 1], [0, 15, 1], 6, "il-fine", 0.14);
      S.box(14, 4, 0, 5, 5, 3, { top: "il-top is-accent", rowsR: 1 });
      S.path([[11, 7, 0.6], [12.5, 6.5, 0.6], [14, 6.5, 1.5]], "il-flow");
      tower(S, -10, -6, 10);
      S.path([[-4, -3, 4], [-2, -1, 2], [0, 2, 1]], "il-flow");
      S.tag([5.5, 3, 1], "ANCHOR · FEE · TIME", -40, -40, { w: 18 });
      S.tag([-7, -6, 10], "UPSTREAM", -14, -26);
      S.tag([16.5, 4, 3], "SHA-256 OF EACH RESPONSE", 22, -30, { accent: true });
      return S.svg("A perps feed, a receipt holding the price, fee and time, and a stamp with the hash of each upstream response");
    },
    merkle() {
      const S = scene(9);
      const m = merkle(S, 0, 0, { path: 2 });
      S.tag(m.leaf[2], "YOUR RECEIPT", 30, 40, { accent: true });
      S.tag(m.mid[1], "PATH", 30, -10);
      S.tag(m.rootAt, "ROOT", 26, -26);
      return S.svg("A Merkle tree of four receipts; one receipt's path to the root is highlighted");
    },
    slhdsa() {
      const S = scene(9);
      // the hypertree: layers of small trees, each signing the root of the one below
      for (let i = 0; i < 4; i++) {
        const z = i * 3.4;
        S.box(0, 0, z, 12, 12, 0.8, { top: i === 3 ? "il-top is-accent" : "il-top" });
        if (i < 3) for (let k = 0; k < 3; k++) S.line([3 + k * 3, 6, z + 0.8], [3 + k * 3, 6, z + 3.4], "il-ln il-dash");
      }
      S.box(16, 4, 0, 5, 5, 2, { rowsR: 1 });
      S.path([[16, 6, 1], [12.5, 6, 1.5]], "il-flow");
      S.tag([12, 0, 11], "PUBLIC KEY · 32 B", 24, -30, { accent: true });
      S.tag([0, 12, 5], "HYPERTREE", -30, 10);
      S.tag([18.5, 4, 2], "SIGNATURE 7,856 B", 30, 30);
      return S.svg("Stacked layers of hash trees, each signing the one below, up to a 32-byte public key");
    },
    sealchain() {
      const S = scene(9);
      sealDisc(S, 0, 0, 3.4, false);
      sealDisc(S, 9, -9, 3.4, false);
      sealDisc(S, 18, -18, 3.8, true);
      S.line([2.6, -2.6, 1.4], [6.4, -6.4, 1.4], "il-ln il-dash").line([11.6, -11.6, 1.4], [15.4, -15.4, 1.4], "il-ln il-dash");
      // the backup: a locked box
      S.box(10, 6, 0, 8, 6, 5, { rowsR: 2, slots: [[3, 2, 2, 2, "il-slot is-accent"]] });
      S.tag([0, 0, 1.4], "SEAL n−2", -22, 34);
      S.tag([18, -18, 1.4], "SEAL n · SIGNS n−1", -12, -36, { accent: true });
      S.tag([14, 6, 5], "ML-KEM-768 + X25519", 24, 46);
      return S.svg("Three seals linked by their hashes, and a locked backup box");
    },
    chain() {
      const S = scene(9);
      // blocks climb as the chain grows; each hangs a dashed line to the ground
      for (let i = 0; i < 5; i++) {
        const x = i * 5, y = -i * 3, z = 3 + i * 4;
        S.line([x + 2, y + 2, 0], [x + 2, y + 2, z], "il-ln il-dash");
        if (i) S.line([x - 1, y + 5, z - 2], [x, y + 2, z + 1], "il-ln");
        S.box(x, y, z, 4, 4, 4, { top: i === 4 ? "il-top is-accent" : "il-top", rowsR: 1 });
      }
      S.box(4, 10, 0, 9, 7, 3, { rowsR: 1, slots: [[1.5, 1.5, 2.5, 2.5], [5, 1.5, 2.5, 2.5, "il-slot is-accent"]] });
      S.box(22, 2, 0, 11, 8, 1.4);
      stack(S, 23.5, 4, 1.4, 3, false);
      stack(S, 28, 4, 1.4, 5, true);
      S.path([[13, 13, 1.5], [18, 11, 1], [22, 7, 0.7]], "il-flow");
      S.tag([22, -12, 23], "BLOCK 0", 24, -20, { id: "block", accent: true, w: 15 });
      S.tag([8.5, 13.5, 3], "ORACLE", -24, 34);
      S.tag([30, 4, 7], "POOL", 26, 10);
      return S.svg("A row of linked blocks feeding an oracle box and a pool on chain");
    },
  };

  window.Illos = {
    render(root = document) {
      root.querySelectorAll("[data-illo]").forEach((el) => { const f = SCENES[el.dataset.illo]; if (f) el.innerHTML = f(); });
    },
    set(id, text) { document.querySelectorAll(`[data-live="${id}"]`).forEach((t) => (t.textContent = text)); },
  };
})();
