"use client";

import { useEffect, useRef } from "react";
import "./logo-carousel.css";

const logos = Array.from({ length: 25 }, (_, index) => `Logo ${index + 1}`);

export default function LogoCarousel() {
  const viewportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    const intervalId = window.setInterval(() => {
      const firstItem = viewport.firstElementChild?.firstElementChild;
      if (!(firstItem instanceof HTMLElement)) return;

      const nextPosition = viewport.scrollLeft + firstItem.getBoundingClientRect().width;
      const lastPosition = viewport.scrollWidth - viewport.clientWidth;
      viewport.scrollTo({
        left: nextPosition >= lastPosition - 1 ? 0 : nextPosition,
        behavior: "smooth",
      });
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, []);

  return (
    <section className="logo-carousel" aria-labelledby="logo-carousel-title">
      <div className="logo-carousel__layout">
        <h2 id="logo-carousel-title" className="logo-carousel__title">
          Trusted by market leaders
        </h2>
        <div className="logo-carousel__frame">
          <div
            className="logo-carousel__viewport"
            ref={viewportRef}
            role="region"
            aria-label="Logo carousel"
            tabIndex={0}
          >
            <div className="logo-carousel__content">
              {logos.map((name) => (
                <div className="logo-carousel__item" key={name}>
                  <div className="logo-carousel__placeholder">
                    <span>{name}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="logo-carousel__fade" aria-hidden="true" />
        </div>
      </div>
    </section>
  );
}
