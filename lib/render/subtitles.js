// Sous-titres « un seul mot à la fois », gros, centre bas, blanc avec contour noir.
const CSS = `
#cdv-sub { position:absolute; left:0; right:0; top:1360px; height:200px; display:flex; align-items:center; justify-content:center;
  pointer-events:none; z-index:10; }
#cdv-sub span { font-family:"Inter","Inter Display",sans-serif; font-weight:900; font-size:132px; line-height:1; color:#fff;
  -webkit-text-stroke:16px #000; paint-order:stroke fill; letter-spacing:0.5px;
  text-shadow:0 6px 14px rgba(0,0,0,.35); white-space:nowrap; transform-origin:50% 60%; }
`;

/** Nettoie un mot pour l'affichage : on garde ? et !, on retire . , ; : et les guillemets. */
export function displayWord(w) {
  return w.replace(/[«»"“”]/g, "").replace(/[.,;:…]+$/g, "").replace(/^[.,;:…]+/g, "").trim();
}

export function createSubtitles(words) {
  const style = document.createElement("style"); style.textContent = CSS; document.head.appendChild(style);
  const box = document.createElement("div"); box.id = "cdv-sub";
  const span = document.createElement("span"); box.appendChild(span);
  document.body.appendChild(box);
  return {
    /** Affiche le mot prononcé à l'instant t (petit « pop » de 80 ms à l'apparition). */
    update(t) {
      const w = words.find((x) => t >= x.start && t < x.end);
      if (!w) { span.textContent = ""; return; }
      const txt = displayWord(w.word);
      if (span.textContent !== txt) span.textContent = txt;
      // réduit la taille pour les mots très longs
      span.style.fontSize = txt.length > 11 ? `${Math.round(132 * 11 / txt.length)}px` : "132px";
      const k = Math.min(1, (t - w.start) / 0.08);
      span.style.transform = `scale(${0.9 + 0.1 * k})`;
    },
  };
}
