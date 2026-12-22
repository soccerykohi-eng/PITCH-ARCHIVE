"use client";

import { useEffect,useRef,useState,type PointerEvent as ReactPointerEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { createPortal } from "react-dom";
import type { SharedCard } from "../types";
import {useAppData} from "./app/app-data-provider";
import {useFavorites} from "./album";
import NativeBackButton from "./native-back-button";

type Props={ card:SharedCard;cards:SharedCard[];onChange:(card:SharedCard) => void;onClose:() => void };

export default function CollectionCardViewer({ card,cards,onChange,onClose }:Props) {
  const [closing,setClosing]=useState(false);
  const {dashboard}=useAppData();
  const {ids,toggle}=useFavorites(dashboard.session.email);
  const owned=dashboard.collection.find(c=>c.id===card.id);
  const [zoom,setZoom]=useState(false);
  const startY=useRef(0);
  const lastTap=useRef(0);
  const swipeOrigin=useRef<number | null>(null);
  const index=Math.max(0,cards.findIndex((item) => item.id === card.id));
  useEffect(() => { const previous=document.body.style.overflow;document.body.style.overflow="hidden";return () => { document.body.style.overflow=previous; }; },[]);
  function move(offset:number) { if (cards.length < 2) return;setZoom(false);onChange(cards[(index+offset+cards.length)%cards.length]); }
  function close() { setClosing(true);window.setTimeout(onClose,180); }
  function startSwipe(event:ReactPointerEvent<HTMLDivElement>) { startY.current=event.clientY;swipeOrigin.current=event.clientX;event.currentTarget.setPointerCapture(event.pointerId); }
  function endSwipe(event:ReactPointerEvent<HTMLDivElement>) {
    if(swipeOrigin.current===null)return;
    const distance=event.clientX-swipeOrigin.current,dy=event.clientY-startY.current;
    swipeOrigin.current=null;
    if(Math.abs(dy)>Math.abs(distance)&&Math.abs(dy)>60){if(dy>0)close();}
    else if(Math.abs(distance) >= 50)move(distance<0?1:-1);
    else if(Math.hypot(distance,dy)<12){
      if(Date.now()-lastTap.current<300)setZoom(v=>!v);
      lastTap.current=Date.now();
    }
  }
  const viewer=<div className={`collection-viewer ${closing ? "is-closing" : ""}`} role="dialog" aria-modal="true" aria-label={`${card.name}のカード表示`}>
    <div className="collection-viewer-shell">
      <div className="collection-viewer-art" onPointerDown={startSwipe} onPointerUp={endSwipe} onPointerCancel={() => { swipeOrigin.current=null; }}>
        <div className={`collection-viewer-image ${zoom?"zoom":""}`}>
          <img draggable={false} src={card.imageUrl} alt={`${card.name}のカード`} />
        </div>
      </div>
      <div className="collection-viewer-info">
        {owned && (
          <div className="pa-actions">
            <button aria-pressed={ids.includes(card.id)} onClick={()=>toggle(card.id)}>★ お気に入り</button>
          </div>
        )}
        <h2>{card.name}</h2>
        <p>{card.rarity} · {card.series}</p>
        <span>{card.team || card.country} · {card.position}</span>
        <strong>{owned ? "×"+(owned.quantity??1)+" 所有" : "未所持"}</strong>
      </div>
      <div className="native-back-footer collection-viewer-actions">
        <NativeBackButton onClick={close}/>
        {cards.length>1&&<nav className="collection-viewer-pager" aria-label="カードを移動"><button type="button" onClick={() => move(-1)} aria-label="前のカード"><ChevronLeft aria-hidden="true"/></button><span>{index+1} / {cards.length}</span><button type="button" onClick={() => move(1)} aria-label="次のカード"><ChevronRight aria-hidden="true"/></button></nav>}
      </div>
    </div>
  </div>;
  return typeof document === "undefined" ? null : createPortal(viewer,document.body);
}
