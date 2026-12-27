"use client";
import ArchiveImage from "./archive-image";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ChevronLeft, ChevronRight, Layers, Maximize2, Minimize2, Star } from "lucide-react";
import { createPortal } from "react-dom";
import type { SharedCard } from "../types";
import { useAppData } from "./app/app-data-provider";
import { useFavorites } from "./album";
import { markCardViewed } from "./card-new";
import NativeBackButton from "./native-back-button";

type Props = {
  card: SharedCard;
  cards: SharedCard[];
  onChange: (card: SharedCard) => void;
  onClose: () => void;
};

export default function CollectionCardViewer({ card, cards, onChange, onClose }: Props) {
  const { dashboard } = useAppData();
  const { ids, toggle, saving, saveError } = useFavorites();
  const owned = dashboard.collection.find(c => c.id === card.id);
  const favorite = ids.includes(card.id);
  const [closing, setClosing] = useState(false);
  const [zoom, setZoom] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const swipeOrigin = useRef<{x: number; y: number} | null>(null);
  const lastTap = useRef(0);
  const index = Math.max(0, cards.findIndex(item => item.id === card.id));
  const first = Math.max(0, Math.min(index - 2, cards.length - 5));
  const nearby = cards.slice(first, first + 5);

  useEffect(() => {
    markCardViewed(dashboard.session.email, card.id, owned?.acquiredAt);
  }, [dashboard.session.email, card.id, owned?.acquiredAt]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow="hidden";
    const modal = dialog.current;
    modal?.showModal();
    return () => {
      modal?.close();
      document.body.style.overflow = previous;
    };
  }, []);

  function select(next: SharedCard) {
    if (closing || next.id === card.id) return;
    lastTap.current = 0;
    setZoom(false);
    onChange(next);
  }

  function move(offset: number) {
    if (cards.length > 1) select(cards[(index + offset + cards.length) % cards.length]);
  }

  function close() {
    if (closing) return;
    setClosing(true);
    window.setTimeout(onClose, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 180);
  }

  function startSwipe(event: ReactPointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    swipeOrigin.current = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function endSwipe(event: ReactPointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || !swipeOrigin.current) return;
    const distance = event.clientX - swipeOrigin.current.x;
    const dy = event.clientY - swipeOrigin.current.y;
    swipeOrigin.current = null;
    if (Math.abs(dy) > Math.abs(distance) && Math.abs(dy) > 60) {
      if (dy > 0) close();
    } else if (Math.abs(distance) >= 50) {
      move(distance < 0 ? 1 : -1);
    } else if (Math.hypot(distance, dy) < 12) {
      if (Date.now() - lastTap.current < 300) {
        setZoom(v=>!v);
        lastTap.current = 0;
      } else lastTap.current = Date.now();
    }
  }

  const viewer = (
    <dialog ref={dialog} className={`collection-viewer ${closing ? "is-closing" : ""}`}
      data-rarity={card.rarity} aria-label={`${card.name}のカード表示`}
      onCancel={event => { event.preventDefault(); close(); }}
      onKeyDown={event => {
        if (event.key === "ArrowLeft") move(-1);
        if (event.key === "ArrowRight") move(1);
      }}>
      <div className="collection-viewer-shell">
        <header className="viewer-toolbar">
          <div>
            <b>{card.rarity}</b>
            <span>{card.series}</span>
            {saveError && <small role="alert">{saveError}</small>}
          </div>
          <button aria-label={zoom ? "元のサイズに戻す" : "カードを拡大"} onClick={() => setZoom(v=>!v)}>
            {zoom ? <Minimize2 size={19}/> : <Maximize2 size={19}/>}
          </button>
          {owned && (
            <button aria-label="お気に入り" aria-pressed={favorite} disabled={saving} onClick={() => toggle(card.id)}>
              <Star size={21} fill={favorite ? "currentColor" : "none"}/>
            </button>
          )}
        </header>
        <div className="collection-viewer-art" onPointerDown={startSwipe} onPointerUp={endSwipe}
          onPointerCancel={() => { swipeOrigin.current = null; }}>
          <div className={`collection-viewer-image ${zoom ? "zoom" : ""}`} key={card.id}>
            <ArchiveImage draggable={false} src={card.imageUrl} alt={`${card.name}のカード`} fetchPriority="high"/>
          </div>
        </div>
        {!zoom && (
          <div className="collection-viewer-info" aria-live="polite">
            <h2>{card.name}</h2>
            <div className="viewer-caption">
              <span>{[card.team || card.country, card.position].filter(Boolean).join(" · ")}</span>
              <strong><Layers size={14}/>{owned ? `${owned.quantity ?? 1}枚所持` : "未所持"}</strong>
            </div>
          </div>
        )}
        {!zoom && cards.length > 1 && (
          <nav className="viewer-strip" aria-label="前後のカード">
            {nearby.map((item, i) => (
              <button key={item.id} aria-current={item.id === card.id ? "true" : undefined}
                aria-label={`${first + i + 1}枚目、${item.name}を表示`} onClick={() => select(item)}>
                <ArchiveImage src={item.previewUrl ?? item.imageUrl} alt="" decoding="async"/>
              </button>
            ))}
          </nav>
        )}
        <div className="native-back-footer collection-viewer-actions">
          <NativeBackButton onClick={close}/>
          {cards.length > 1 && (
            <nav className="collection-viewer-pager" aria-label="カードを移動">
              <button type="button" onClick={() => move(-1)} aria-label="前のカード"><ChevronLeft aria-hidden="true"/></button>
              <span>{index + 1} / {cards.length}</span>
              <button type="button" onClick={() => move(1)} aria-label="次のカード"><ChevronRight aria-hidden="true"/></button>
            </nav>
          )}
        </div>
      </div>
    </dialog>
  );
  return typeof document === "undefined" ? null : createPortal(viewer,document.body);
}
