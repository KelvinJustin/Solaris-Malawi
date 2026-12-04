// Delivered by Originkit · stack: nextjs · styling: tailwind
/* eslint-disable */
// @ts-nocheck
"use client";
import TwistRibbon from "@/components/originkit/ui/hero-70/twist-ribbon"
import FluxLines from "@/components/originkit/ui/hero-70/flux-lines"

// Tuned against the reference: thinner ribbon, peach/cream with orange from ~22% across.
const RIBBON = {
  background: "#FFFFFF",
  transparentBackground: true,
  scale: 120,
  colorSplit: 22,
  baseColor: "#FBEBDD",
  accentColor: "#FF8A3D",
  advanced: {
    halfWidth: 21,
    boxHeight: 80,
    positionY: 47,
    pinchWidth: 18,
    topLight: 110,
    goldColor: "#F6C49C",
    highColor: "#FFF8F1",
    coolEnd: 20,
    coolTint: "#FBD6BB",
    paleColor: "#FFF4EA",
    blueDeep: "#E8560A",
    blueHigh: "#FFC59A",
    blueGlow: 20,
  },
}

export default function App() {
  return (
    <div className="page">
      <FluxLines />
      <section className="hero">
        <h1>
          Powering the <span className="hero__accent hero__accent--future">Future</span> of
          <br />
          <span className="hero__accent hero__accent--digital">Digital</span>{" "}
          <span className="hero__accent hero__accent--payments">Payments.</span>
        </h1>
        <p>
          Everything your business needs to accept, process and manage payments. One platform. Multiple payment
          rails. A simpler way to move money.
        </p>
        <div className="ctas">
          <a className="btn btn-dark" href="/platform">Read Documentation</a>
          <a className="btn btn-soft" href="/sales">
            Get Started
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M2.5 6h7M6.5 3l3 3-3 3" />
            </svg>
          </a>
        </div>
      </section>

      <div className="ribbon" aria-hidden>
        <TwistRibbon {...RIBBON} style={{ minWidth: 0, minHeight: 0, height: "100%" }} />
      </div>
    </div>
  )
}
