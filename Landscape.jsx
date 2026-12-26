import React from "react";
export default function Landscape() {
  return (
    <svg viewBox="0 0 520 180" height="100%" aria-hidden="true">
      <defs>
        <linearGradient id="sky">
          <stop stopColor="#eceaff" />
          <stop offset="1" stopColor="#d8d3ff" />
        </linearGradient>
        <g id="tree">
          <path d="M0 0V-12" stroke="#433596" strokeWidth="3" />
          <path d="M0-66Q-16-9 0-7Q16-9 0-66" fill="currentColor" />
        </g>
      </defs>
      <path fill="url(#sky)" d="M0 0H520V180H0Z" />
      <circle cx="348" cy="76" r="49" fill="#ffdaa2" />
      <path
        fill="#fff"
        opacity=".65"
        d="M80 68q6-12 22-10q13-23 38-3q12-4 21 13ZM400 39q7-10 17-9q12-20 31-1q16 1 19 10Z"
      />
      <path
        d="M20 152L162 90L193 101L264 57L338 112L393 83L520 122V180H20"
        fill="#c8bff9"
      />
      <path d="M0 180Q100 104 190 119T365 114L520 67V180" fill="#aca1ee" />
      <g stroke="#5546ae" strokeWidth="2" fill="none">
        {[
          [203, 53],
          [231, 34],
          [253, 43],
        ].map(([x, y]) => (
          <path key={x} d={`M${x} ${y}q6-1 9 5q4-6 10-5`} />
        ))}
      </g>
      <path d="M99 180Q260 93 520 131V180" fill="#8a79d7" />
      <use href="#tree" x="253" y="149" color="#6756bc" />
      <use href="#tree" x="497" y="114" color="#7e6bd0" />
      <path d="M288 154V101H333V83H399V112H450V154" fill="#fff1de" />
      <path d="M333 83L366 60L399 83M288 101L310 87L333 101" fill="#6450b0" />
      <path
        d="M349 147V119Q349 106 366 98Q383 106 383 119V147"
        fill="#8772cc"
      />
      {[298, 315, 408, 425].map((x) => (
        <rect
          key={x}
          x={x}
          y="119"
          width="9"
          height="20"
          rx="4"
          fill="#a692db"
        />
      ))}
      <path fill="#ffd4ac" d="M451 138V68H474V138M455 68V55H470V68" />
      <path
        fill="#5343a4"
        d="M448 68H477V73H448M453 55L462 43L472 55M460 83H465V98H460"
      />
      <path d="M140 180Q290 144 393 141T520 111V180" fill="#705cc5" />
      {[276, 417, 438, 482].map((x, i) => (
        <use key={x} href="#tree" x={x} y={169 - i * 5} color="#493a99" />
      ))}
      <path d="M285 180Q475 145 520 161V180" fill="#5140a4" />
    </svg>
  );
}
