import React, { useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale } from "./Locale";

export function Paged({ items, children, size = 60 }) {
  const { t } = useLocale();
  const [page, set] = useState(0);
  const anchor = useRef(null);
  if (items.length <= size) return items.map(children);
  const last = Math.ceil(items.length / size) - 1;
  const index = Math.min(last, page);
  const start = index * size;
  const Back = ChevronLeft,
    Next = ChevronRight;
  function move(n) {
    set(n);
    anchor.current.scrollIntoView({ block: "nearest" });
  }
  const controls = (
    <div className="pager">
      <span aria-live="polite">
        <bdi dir="ltr">
          {start + 1}–{Math.min(start + size, items.length)} / {items.length}
        </bdi>
      </span>
      <button
        type="button"
        disabled={!index}
        aria-label={t("Page précédente")}
        onClick={() => move(index - 1)}
      >
        <Back />
      </button>
      <button
        type="button"
        disabled={index === last}
        aria-label={t("Page suivante")}
        onClick={() => move(index + 1)}
      >
        <Next />
      </button>
    </div>
  );
  return (
    <>
      <div ref={anchor}>{controls}</div>
      {items.slice(start, start + size).map(children)}
      {controls}
    </>
  );
}
