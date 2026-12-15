/*
From Uiverse.io by Sophiek9h - https://uiverse.io/Sophiek9h/black-pug-58
MIT License, Copyright (c) Praashoo7 (Prashant), Sophiek9h (Kalagbor Sophia)
*/
import "./ServerOfflineIllustration.css";

/** Retro TV with an antenna and static screen, shown when the server cannot be reached. Decorative only. */
export function ServerOfflineIllustration() {
  return (
    <div className="server-offline" aria-hidden="true">
      <div className="main_wrapper">
        <div className="main">
          <div className="antenna">
            <div className="antenna_shadow"></div>
            <div className="a1"></div>
            <div className="a1d"></div>
            <div className="a2"></div>
            <div className="a2d"></div>
            <div className="a_base"></div>
          </div>
          <div className="tv">
            <div className="cruve">
              <svg
                className="curve_svg"
                version="1.1"
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 200 200"
                xmlSpace="preserve"
              >
                <path d="M70.343,70.343C-5.442,137.659,11.917,86.34,49.129,49.13C86.34,11.918,130.2,4.6,189.928,1.502L185.978,31.24C143.041,25.54,100.895,39.789,70.343,70.343Z"></path>
              </svg>
            </div>
            <div className="display_div">
              <div className="screen_out">
                <div className="screen_out1">
                  <div className="screen" />
                </div>
              </div>
            </div>
            <div className="lines">
              <div className="line1"></div>
              <div className="line2"></div>
              <div className="line3"></div>
            </div>
            <div className="buttons_div">
              <div className="b1">
                <div></div>
              </div>
              <div className="b2"></div>
              <div className="speakers">
                <div className="g1">
                  <div className="g11"></div>
                  <div className="g12"></div>
                  <div className="g13"></div>
                </div>
                <div className="g"></div>
                <div className="g"></div>
              </div>
            </div>
          </div>
          <div className="bottom">
            <div className="base1"></div>
            <div className="base2"></div>
            <div className="base3"></div>
          </div>
        </div>
      </div>
    </div>
  );
}
