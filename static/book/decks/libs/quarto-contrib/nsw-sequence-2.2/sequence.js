(() => {
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    return el;
  }

  function mergeLineRects(rawRects) {
    const filtered = [...rawRects]
      .filter(r => r.width > 1 && r.height > 1)
      .sort((a, b) => a.top - b.top || a.left - b.left);
    const lines = [];
    for (const r of filtered) {
      const cy = (r.top + r.bottom) / 2;
      const match = lines.find(l => Math.abs((l.top + l.bottom) / 2 - cy) < 10);
      if (match) {
        match.left = Math.min(match.left, r.left);
        match.right = Math.max(match.right, r.right);
        match.top = Math.min(match.top, r.top);
        match.bottom = Math.max(match.bottom, r.bottom);
      } else {
        lines.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
      }
    }
    return lines.sort((a, b) => a.top - b.top);
  }

  function parseSteps(span, fallbackStep) {
    if (span.hasAttribute('data-steps')) {
      const vals = span.dataset.steps
        .split(',')
        .map(s => Number(s.trim()))
        .filter(n => Number.isFinite(n));
      if (vals.length) return vals;
    }
    if (span.hasAttribute('data-step')) {
      const v = Number(span.dataset.step);
      if (Number.isFinite(v)) return [v];
    }
    return [fallbackStep];
  }

  // One arrow pair per sub-step segment, so a multi-step cue reorients one
  // segment at a time: right-pointing before its step, left-pointing after.
  function buildSegmentArrows(x1, x2, y, k, cueIdx) {
    const totalW = Math.max(10, x2 - x1);
    const gap = k > 1 ? 5 : 0;
    const segW = (totalW - gap * (k - 1)) / k;
    const tipLen = Math.min(4.8, Math.max(3.2, segW * 0.22));
    const tipH = 2.2;
    const segs = [];
    for (let s = 0; s < k; s++) {
      const sx1 = x1 + s * (segW + gap);
      const sx2 = sx1 + segW;
      const fwd = svgEl('g', { class: 'quiet-arrow arrow-fwd', 'data-cue': cueIdx, 'data-seg': s });
      fwd.append(svgEl('line', {
        class: 'quiet-arrow-shaft',
        x1: sx1,
        y1: y,
        x2: Math.max(sx1 + 1, sx2 - tipLen + 0.6),
        y2: y
      }));
      fwd.append(svgEl('polygon', {
        class: 'quiet-arrow-head',
        points: `${sx2},${y} ${sx2 - tipLen},${y - tipH} ${sx2 - tipLen * 0.78},${y} ${sx2 - tipLen},${y + tipH}`
      }));
      const bwd = svgEl('g', { class: 'quiet-arrow arrow-bwd', 'data-cue': cueIdx, 'data-seg': s });
      bwd.append(svgEl('line', {
        class: 'quiet-arrow-shaft',
        x1: Math.min(sx2 - 1, sx1 + tipLen - 0.6),
        y1: y,
        x2: sx2,
        y2: y
      }));
      bwd.append(svgEl('polygon', {
        class: 'quiet-arrow-head',
        points: `${sx1},${y} ${sx1 + tipLen},${y - tipH} ${sx1 + tipLen * 0.78},${y} ${sx1 + tipLen},${y + tipH}`
      }));
      segs.push({ fwd, bwd });
    }
    return segs;
  }

  // Opt-in (sequence-text: flow in the page metadata): a deck read as a chapter.
  // Read at mount time: the meta tag can come after this script in the head.
  const textFlow = () => Boolean(document.querySelector('meta[name="sequence-text"][content="flow"]'));

  function ownNodes(section, selector) {
    return [...section.querySelectorAll(selector)].filter(el => el.closest('section') === section);
  }

  function mount(section) {
    const fragments = ownNodes(section, '.fragment').filter(el => !el.closest('.katex-mathml'));
    if (!fragments.length) return null;

    const explicit = [...new Set(fragments.filter(el => el.hasAttribute('data-fragment-index'))
      .map(el => Number(el.dataset.fragmentIndex)))].sort((a, b) => a - b);
    let count = explicit.length;
    const layers = fragments.map(el => {
      const step = el.hasAttribute('data-fragment-index')
        ? explicit.indexOf(Number(el.dataset.fragmentIndex))
        : count++;
      return { el, step };
    });

    // On a slide, text replaces text as the picture changes. In the chapter the
    // reader reads all of it, so text-only fragments always show, in source
    // order; only pictures (figures, tables, code output) step. A text block
    // that a later block in the same stack repeats and extends is the slide's
    // build-up, so only the fullest version shows. Answers stay frosted.
    const PICTURE = 'img,svg,figure,canvas,iframe,video,table,.cell-output-display,.quarto-figure';
    const norm = el => el.textContent.replace(/\s+/g, ' ').trim();
    const flow = textFlow();
    for (const layer of layers) {
      const { el } = layer;
      layer.text = flow && !el.classList.contains('answer') && !el.matches(PICTURE) && !el.querySelector(PICTURE);
    }
    for (const stack of new Set(layers.filter(l => l.text).map(l => l.el.closest('.r-stack')).filter(Boolean))) {
      const kids = layers.filter(l => l.el.parentElement === stack);
      if (kids.length && kids.every(l => l.text)) stack.classList.add('reader-flow');
      kids.forEach((a, i) => {
        if (a.text && kids.slice(i + 1).some(b => b.text && norm(b.el).startsWith(norm(a.el)))) a.superseded = true;
      });
    }
    for (const layer of layers) {
      if (!layer.text) continue;
      const show = !layer.superseded;
      layer.el.classList.toggle('reader-shown', show);
      layer.el.classList.toggle('reader-hidden', !show);
      layer.el.classList.add('visible');
      layer.el.inert = !show;
      layer.el.setAttribute('aria-hidden', String(!show));
    }
    const steppedLayers = layers.filter(l => !l.text);

    const answerLayers = layers.filter(({ el }) => el.classList.contains('answer'));
    const hasAnswer = answerLayers.length > 0;
    const cueSpans = ownNodes(section, '.step-cue');
    const useCues = cueSpans.length > 0 && !hasAnswer;

    if (!useCues && !hasAnswer) {
      section.classList.add('reader-static');
      for (const { el } of layers) {
        el.classList.add('reader-shown', 'visible');
        el.classList.remove('reader-hidden');
        el.inert = false;
        el.setAttribute('aria-hidden', 'false');
      }
      return null;
    }

    // Wrap only this section's direct non-nested-section children so child section.level3 mounts independently
    const stage = document.createElement('div');
    stage.className = 'reader-stage';
    const childSections = [];
    for (const node of [...section.childNodes]) {
      if (node.nodeType === 1 && node.tagName === 'SECTION') {
        childSections.push(node);
      } else {
        stage.append(node);
      }
    }
    section.prepend(stage);
    for (const cs of childSections) section.append(cs);

    let current = -1, open = false;
    let activeCueIdx = -1, activeSubIdx = 0;
    let pointerInCueIdx = -1;
    let solutionBtn = null, variantBar = null, variantBtns = [];
    let frostedBoxes = [];
    let cueItems = [], cueContainer = null, underSvg = null, cueBar = null;
    const answerSteps = [...new Set(answerLayers.map(({ step }) => step))].sort((a, b) => a - b);
    let openStep = answerSteps.length ? answerSteps[0] : 0;

    function select(value) {
      current = Math.max(-1, Math.min(count - 1, value));
      for (const { el, step } of steppedLayers) {
        // The veil opens all block answers together. Stacked variants still step.
        const show = el.matches('.reader-frosted-box > .answer') ? open :
          el.classList.contains('fade-out') ? current < step :
          el.matches('.current-visible,.fade-in-then-out') ? current === step : current >= step;
        el.classList.toggle('reader-shown', show);
        el.classList.toggle('reader-hidden', !show);
        el.classList.toggle('visible', current >= step);
        el.classList.toggle('current-fragment', current === step);
        el.inert = !show;
        el.setAttribute('aria-hidden', String(!show));
      }
      stage.dataset.frame = String(current + 2);
      if (hasAnswer) {
        for (const box of frostedBoxes) {
          box.classList.toggle('is-frosted', !open);
          const hb = box.querySelector('.reader-frosted-hide');
          if (hb) {
            hb.disabled = !open;
            hb.tabIndex = open ? 0 : -1;
          }
          const veil = box.querySelector('.reader-frosted-veil');
          if (veil) veil.tabIndex = open ? -1 : 0;
        }
        if (solutionBtn) {
          solutionBtn.textContent = open ? 'Hide solution' : 'Show solution';
          solutionBtn.setAttribute('aria-expanded', String(open));
        }
        if (variantBar) {
          variantBar.classList.toggle('is-open', open);
          variantBtns.forEach((btn, idx) => {
            btn.classList.toggle('active', open && answerSteps[idx] === current);
          });
        }
      }
    }

    function updateVisuals() {
      cueItems.forEach((item, i) => {
        const isActiveCue = i === activeCueIdx;
        const inZone = i === pointerInCueIdx;
        item.span.classList.toggle('active-cue', isActiveCue);
        item.marginRow.classList.toggle('active-cue', isActiveCue);
        item.labelBtn.setAttribute('aria-pressed', String(isActiveCue));
        item.stepBtns.forEach((btn, s) => {
          const on = isActiveCue && s === activeSubIdx;
          btn.classList.toggle('active-step', on);
          btn.setAttribute('aria-pressed', String(on));
        });

        if (!item.segEls || !item.segEls.length) return;
        // Segments reorient one by one and never vanish: a segment points
        // right before its step and left after it. The active cue splits at
        // its current sub-step; earlier cues are all left, later all right.
        void inZone;
        item.segEls.forEach((seg, s) => {
          const segState = i > activeCueIdx ? 'fwd'
            : i < activeCueIdx ? 'bwd'
            : s <= activeSubIdx ? 'bwd' : 'fwd';
          seg.fwd.classList.toggle('shown', segState === 'fwd');
          seg.bwd.classList.toggle('shown', segState === 'bwd');
        });
        item.span.dataset.arrowState = i === activeCueIdx ? 'active' : i > activeCueIdx ? 'fwd' : 'bwd';
      });
    }

    function setCue(idx, subIdx = 0) {
      if (idx < 0 || idx >= cueItems.length) {
        activeCueIdx = -1;
        activeSubIdx = 0;
        select(-1);
        updateVisuals();
        return;
      }
      const item = cueItems[idx];
      const clampedSub = Math.max(0, Math.min(item.steps.length - 1, subIdx));
      activeCueIdx = idx;
      activeSubIdx = clampedSub;
      select(item.steps[clampedSub]);
      updateVisuals();
    }

    // A phone has no margin, so there the labels go in a row above the figure
    // they step. Returns whether they are in that row.
    const phone = window.matchMedia('(max-width: 767.98px)');
    function placeCueLabels() {
      const inRow = phone.matches;
      if (inRow && !cueBar) {
        cueBar = document.createElement('div');
        cueBar.className = 'reader-cue-bar';
      }
      const home = inRow ? cueBar : cueContainer;
      if (inRow && !cueBar.isConnected) {
        let figure = steppedLayers[0]?.el;
        for (let el = figure; el && el !== stage; el = el.parentElement) {
          if (el.classList.contains('r-stack')) figure = el;
        }
        if (figure) figure.before(cueBar);
        else underSvg.after(cueBar);
      }
      for (const { marginRow } of cueItems) {
        if (marginRow.parentElement === home) continue;
        marginRow.style.top = '';
        home.append(marginRow);
      }
      if (!inRow) cueBar?.remove();
      return inRow;
    }

    function layoutCues() {
      if (!useCues || !cueContainer || !underSvg) return;
      const inRow = placeCueLabels();
      const cRect = cueContainer.getBoundingClientRect();
      if (cRect.width === 0 || cRect.height === 0) return;

      underSvg.setAttribute('viewBox', `0 0 ${cRect.width} ${cRect.height}`);
      underSvg.replaceChildren();

      let lastBottom = -Infinity;
      for (const item of cueItems) {
        const rects = item.span.getClientRects();
        const lines = mergeLineRects(rects).map(r => ({
          left: r.left - cRect.left,
          right: r.right - cRect.left,
          top: r.top - cRect.top,
          bottom: r.bottom - cRect.top,
          width: r.right - r.left,
          height: r.bottom - r.top
        }));
        item.lines = lines;
        item.segEls = [];
        if (!rects.length) continue;

        // An empty cue anchors a margin button on its line without an underline.
        const anchor = lines[0]?.top ?? rects[0].top - cRect.top;
        let top = Math.round(anchor - 1);
        if (top < lastBottom + 4) top = Math.round(lastBottom + 4);
        if (!inRow) {
          item.marginRow.style.top = top + 'px';
          lastBottom = top + item.marginRow.offsetHeight;
        }
        if (!lines.length) continue;

        const l = lines[0];
        const y = Math.round((l.bottom + 1.5) * 2) / 2;
        const segs = buildSegmentArrows(l.left, l.right, y, item.steps.length, item.idx);
        for (const seg of segs) underSvg.append(seg.fwd, seg.bwd);
        item.segEls = segs;
      }
      updateVisuals();
    }

    if (useCues) {
      cueContainer = cueSpans[0].closest('.prose') || stage;
      cueContainer.classList.add('reader-cue-prose');

      underSvg = svgEl('svg', { class: 'reader-under-svg', 'aria-hidden': 'true' });
      cueContainer.prepend(underSvg);

      let autoStep = 0;
      cueItems = cueSpans.map((span, idx) => {
        const steps = parseSteps(span, autoStep);
        if (!span.hasAttribute('data-steps') && !span.hasAttribute('data-step')) autoStep++;
        const label = (span.dataset.label || span.dataset.cueLabel || '').trim() || ('step ' + (idx + 1));

        const marginRow = document.createElement('div');
        marginRow.className = 'reader-margin-cue';
        marginRow.dataset.cueIndex = String(idx);

        const labelBtn = document.createElement('button');
        labelBtn.type = 'button';
        labelBtn.className = 'reader-margin-label';
        labelBtn.textContent = label;
        // Right-margin controls act only when hit, never on hover.
        labelBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          pointerInCueIdx = idx;
          if (activeCueIdx === idx && steps.length > 1) {
            setCue(idx, (activeSubIdx + 1) % steps.length);
          } else {
            setCue(idx, 0);
          }
        });
        marginRow.append(labelBtn);

        const stepBtns = [];
        if (steps.length > 1) {
          steps.forEach((_, s) => {
            const sb = document.createElement('button');
            sb.type = 'button';
            sb.className = 'reader-margin-step';
            sb.textContent = String(s + 1);
            sb.dataset.stepSub = String(s);
            sb.addEventListener('click', (e) => {
              e.stopPropagation();
              pointerInCueIdx = idx;
              setCue(idx, s);
            });
            marginRow.append(sb);
            stepBtns.push(sb);
          });
        }

        cueContainer.append(marginRow);
        return { span, steps, label, idx, marginRow, labelBtn, stepBtns, lines: [], segEls: [] };
      });

      // Where the pen is, as a cue state: {cue, sub}, or null in the margins,
      // where nothing changes. Reading order: before a cue's line you are on
      // the previous cue, along it you scrub its steps, past it you are on
      // its last step.
      const stateAt = (x, y) => {
        if (x < 0 || x > cueContainer.clientWidth) return null;
        const lastOf = i => (i < 0 ? 0 : cueItems[i].steps.length - 1);
        for (let i = 0; i < cueItems.length; i++) {
          const l = cueItems[i].lines[0];
          if (!l) continue;
          const inY = y >= l.top - 7 && y <= l.bottom + 9;
          if (!inY) continue;
          if (x >= l.left - 10 && x <= l.right + 10) {
            const k = cueItems[i].steps.length;
            const u = Math.max(0, Math.min(1, (x - l.left) / Math.max(1, l.width)));
            return { cue: i, sub: Math.max(0, Math.min(k - 1, Math.floor(u * k))) };
          }
          if (x < l.left - 10) return { cue: i - 1, sub: lastOf(i - 1) };
        }
        let hit = -1;
        for (let i = 0; i < cueItems.length; i++) {
          const lines = cueItems[i].lines;
          if (!lines.length) continue;
          const lastL = lines[lines.length - 1];
          const onLastLine = y >= lastL.top - 7 && y <= lastL.bottom + 9;
          if (y > lastL.bottom + 9 || (onLastLine && x > lastL.right + 10)) hit = i;
        }
        return { cue: hit, sub: lastOf(hit) };
      };
      const same = (a, b) => a.cue === b.cue && a.sub === b.sub;

      // Tuning, read from CSS custom properties on the prose block so it can
      // be set per page or per section:
      //   --cue-smoothing   1€ filter minimum cutoff, Hz (lower = steadier when slow)
      //   --cue-speed-gain  1€ filter beta, per px/s (higher = less lag when fast)
      //   --cue-stickiness  px the pen must leave the current state by
      //   --cue-dwell       ms a new state must hold before the figure changes
      const tuning = () => {
        const cs = getComputedStyle(cueContainer);
        const num = (name, dflt) => {
          const v = parseFloat(cs.getPropertyValue(name));
          return Number.isFinite(v) ? v : dflt;
        };
        return {
          minCutoff: num('--cue-smoothing', 3),
          beta: num('--cue-speed-gain', 0.01),
          stick: num('--cue-stickiness', 12),
          dwell: num('--cue-dwell', 60)
        };
      };
      let tune = tuning();

      // 1€ filter (Casiez, Roussel & Vogel, CHI 2012): an adaptive low-pass
      // whose cutoff rises with speed, so slow tremor is smoothed away while
      // deliberate fast moves follow closely.
      const oneEuro = () => {
        let prev = null, dPrev = 0, tPrev = 0;
        const alpha = (dt, fc) => 1 / (1 + 1 / (2 * Math.PI * fc * dt));
        return {
          reset() { prev = null; dPrev = 0; },
          step(x, t) {
            if (prev === null) { prev = x; tPrev = t; return x; }
            const dt = Math.max(1e-3, t - tPrev);
            tPrev = t;
            const d = (x - prev) / dt;
            dPrev = alpha(dt, 1) * d + (1 - alpha(dt, 1)) * dPrev;
            prev = alpha(dt, tune.minCutoff + tune.beta * Math.abs(dPrev)) * x
              + (1 - alpha(dt, tune.minCutoff + tune.beta * Math.abs(dPrev))) * prev;
            return prev;
          }
        };
      };
      const fx = oneEuro(), fy = oneEuro();
      let raw = null, smooth = null, pending = null, pendingSince = 0, frame = 0;

      // Stay in the current state until the pen is `stick` px clear of it.
      const RING = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];
      const stillNearCurrent = (x, y) => {
        const cur = { cue: activeCueIdx, sub: activeSubIdx };
        return RING.some(([dx, dy]) => {
          const s = stateAt(x + dx * tune.stick, y + dy * tune.stick);
          return s && same(s, cur);
        });
      };

      const consider = (x, y, now, immediate) => {
        const cand = stateAt(x, y);
        pointerInCueIdx = cand && cand.cue >= 0 && cueItems[cand.cue].lines[0] &&
          y >= cueItems[cand.cue].lines[0].top - 7 && y <= cueItems[cand.cue].lines[0].bottom + 9 ? cand.cue : -1;
        if (!cand || same(cand, { cue: activeCueIdx, sub: activeSubIdx })) { pending = null; return; }
        if (!immediate && stillNearCurrent(x, y)) { pending = null; return; }
        if (immediate || tune.dwell <= 0) { pending = null; setCue(cand.cue, cand.sub); return; }
        if (!pending || !same(pending, cand)) { pending = cand; pendingSince = now; return; }
        if (now - pendingSince >= tune.dwell) { pending = null; setCue(cand.cue, cand.sub); }
      };

      // The filter runs every frame while the pen is over the prose, so a pen
      // that stops still converges to where it stopped.
      const tick = () => {
        frame = 0;
        if (!raw) return;
        const now = performance.now();
        const cRect = cueContainer.getBoundingClientRect();
        smooth = { x: fx.step(raw.x - cRect.left, now / 1000), y: fy.step(raw.y - cRect.top, now / 1000) };
        consider(smooth.x, smooth.y, now, false);
        frame = requestAnimationFrame(tick);
      };

      cueContainer.addEventListener('pointerenter', () => { tune = tuning(); });
      // The viewer's cue trigger: "click" turns hover-scrubbing off (taps and
      // clicks still step). Set by the app on <html>, possibly after load, so
      // it is read per event; absent (static site) means hover.
      const hoverOff = () => document.documentElement.dataset.cueTrigger === 'click';
      // On a phone a finger on the page is scrolling, so only a tap on a label
      // or a cue phrase steps the figure.
      const scrolling = e => phone.matches && e.pointerType === 'touch';
      cueContainer.addEventListener('pointermove', (e) => {
        if (scrolling(e)) { raw = null; return; }
        if (hoverOff()) { raw = null; return; }
        if (e.target.closest('.reader-margin-cue, .reader-cue-bar')) { raw = null; return; }
        raw = { x: e.clientX, y: e.clientY };
        if (!frame) frame = requestAnimationFrame(tick);
      });
      cueContainer.addEventListener('pointerleave', () => {
        raw = null; pending = null;
        fx.reset(); fy.reset();
        if (frame) { cancelAnimationFrame(frame); frame = 0; }
        if (pointerInCueIdx !== -1) { pointerInCueIdx = -1; updateVisuals(); }
      });
      // A deliberate touch of the pen or a click acts at once, unfiltered.
      cueContainer.addEventListener('pointerdown', (e) => {
        if (scrolling(e)) return;
        if (e.target.closest('.reader-margin-cue, .reader-cue-bar') || e.target.closest('.step-cue')) return;
        const cRect = cueContainer.getBoundingClientRect();
        fx.reset(); fy.reset();
        consider(e.clientX - cRect.left, e.clientY - cRect.top, performance.now(), true);
      });
      cueContainer.addEventListener('click', (e) => {
        if (e.target.closest('.reader-margin-cue, .reader-cue-bar')) return;
        const cueSpan = e.target.closest('.step-cue');
        if (!cueSpan) return;
        const item = cueItems.find(it => it.span === cueSpan);
        if (!item) return;
        pointerInCueIdx = item.idx;
        if (activeCueIdx === item.idx && item.steps.length > 1) {
          setCue(item.idx, (activeSubIdx + 1) % item.steps.length);
        } else {
          setCue(item.idx, 0);
        }
      });
    } else if (hasAnswer) {
      const gate = answerSteps[0];
      const toggleOpen = () => {
        open = !open;
        select(open ? openStep : gate - 1);
      };

      // Wrap any non-stacked .fragment.answer blocks in fixed-height frosted boxes (zero layout shift!)
      const hasStackedAnswers = answerLayers.some(({ el }) => Boolean(el.closest('.r-stack')));
      const blockAnswers = answerLayers.map(x => x.el).filter(el => !el.closest('.r-stack'));
      for (const ansEl of blockAnswers) {
        const box = document.createElement('div');
        box.className = 'reader-frosted-box is-frosted';
        ansEl.parentNode.insertBefore(box, ansEl);
        box.append(ansEl);

        const veil = document.createElement('div');
        veil.className = 'reader-frosted-veil';
        veil.setAttribute('role', 'button');
        veil.setAttribute('tabindex', '0');
        veil.setAttribute('aria-label', 'Show solution');
        if (!hasStackedAnswers) {
          const lbl = document.createElement('span');
          lbl.className = 'reader-frosted-label';
          lbl.textContent = 'Show solution';
          veil.append(lbl);
        }
        veil.addEventListener('click', () => { if (!open) toggleOpen(); });
        veil.addEventListener('keydown', (e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !open) { e.preventDefault(); toggleOpen(); }
        });
        box.append(veil);

        if (!hasStackedAnswers) {
          const hideBtn = document.createElement('button');
          hideBtn.type = 'button';
          hideBtn.className = 'reader-frosted-hide';
          hideBtn.textContent = 'Hide solution';
          hideBtn.disabled = true;
          hideBtn.tabIndex = -1;
          hideBtn.addEventListener('click', () => { if (open) toggleOpen(); });
          box.append(hideBtn);
        }
        frostedBoxes.push(box);
      }

      if (hasStackedAnswers) {
        const bar = document.createElement('div');
        bar.className = 'reader-solution-bar';
        solutionBtn = document.createElement('button');
        solutionBtn.type = 'button';
        solutionBtn.className = 'reader-solution-btn';
        solutionBtn.textContent = 'Show solution';
        solutionBtn.setAttribute('aria-expanded', 'false');
        solutionBtn.addEventListener('click', toggleOpen);
        bar.append(solutionBtn);

        if (answerSteps.length > 1) {
          variantBar = document.createElement('span');
          variantBar.className = 'reader-solution-variants';
          answerSteps.forEach((st, idx) => {
            const vb = document.createElement('button');
            vb.type = 'button';
            vb.className = 'reader-variant-btn';
            vb.textContent = `Completion ${idx + 1}`;
            vb.addEventListener('click', () => {
              open = true;
              openStep = st;
              select(st);
            });
            variantBar.append(vb);
            variantBtns.push(vb);
          });
          bar.append(variantBar);
        }

        const firstBox = frostedBoxes[0];
        if (firstBox && firstBox.parentNode === stage) {
          stage.insertBefore(bar, firstBox);
        } else {
          stage.append(bar);
        }
      }
    }

    select(-1);
    if (useCues) {
      stage.dataset.mode = 'cues';
      layoutCues();
    } else {
      stage.dataset.mode = 'exercise';
    }

    return {
      stage,
      layout() {
        if (useCues) layoutCues();
      }
    };
  }

  function mountStandaloneFrosted() {
    for (const el of document.querySelectorAll('main .chapter-frosted')) {
      if (el.closest('.reader-frosted-box')) continue;
      let open = false;
      const box = document.createElement('div');
      box.className = 'reader-frosted-box is-frosted';
      el.parentNode.insertBefore(box, el);
      box.append(el);

      const revealText = (el.dataset.revealLabel || 'Show solution').trim();
      const hideText = (el.dataset.hideLabel || 'Hide solution').trim();

      const veil = document.createElement('div');
      veil.className = 'reader-frosted-veil';
      veil.setAttribute('role', 'button');
      veil.setAttribute('tabindex', '0');
      veil.setAttribute('aria-label', revealText);
      const lbl = document.createElement('span');
      lbl.className = 'reader-frosted-label';
      lbl.textContent = revealText;
      veil.append(lbl);
      box.append(veil);

      const hideBtn = document.createElement('button');
      hideBtn.type = 'button';
      hideBtn.className = 'reader-frosted-hide';
      hideBtn.textContent = hideText;
      hideBtn.disabled = true;
      hideBtn.tabIndex = -1;
      box.append(hideBtn);

      const sync = () => {
        box.classList.toggle('is-frosted', !open);
        el.inert = !open;
        el.setAttribute('aria-hidden', String(!open));
        hideBtn.disabled = !open;
        hideBtn.tabIndex = open ? 0 : -1;
        veil.tabIndex = open ? -1 : 0;
      };
      veil.addEventListener('click', () => { open = true; sync(); });
      veil.addEventListener('keydown', (e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !open) { e.preventDefault(); open = true; sync(); hideBtn.focus(); }
      });
      hideBtn.addEventListener('click', () => { open = false; sync(); });
      sync();
    }
  }

  function init() {
    const entries = [...document.querySelectorAll('main section.level2, main section.level3')].map(mount).filter(Boolean);
    mountStandaloneFrosted();
    let timer;
    const layout = () => { entries.forEach(e => e.layout()); };
    const schedule = () => { clearTimeout(timer); timer = setTimeout(layout, 120); };
    const observer = new ResizeObserver(schedule);
    entries.forEach(({ stage }) => [...stage.children].forEach(el => observer.observe(el)));
    layout();
    window.addEventListener('resize', schedule);
    window.addEventListener('load', schedule, { once: true });
    document.fonts?.ready.then(schedule);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
