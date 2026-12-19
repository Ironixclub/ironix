import { useId } from "react"

/** Decorative cropped edge of a machined weight plate. */
export function Plate() {
  const id = useId()
  const paint = (name: string) => "url(#" + id + name + ")"
  return (
    <svg className="plate" aria-hidden="true" viewBox="0 0 360 360" fill="none">
      <defs>
        <linearGradient id={id + "rim"} x1="0" y1="0" x2=".28" y2="1">
          <stop stopColor="#15191f" />
          <stop offset=".17" stopColor="#717b85" />
          <stop offset=".28" stopColor="#eef3f8" />
          <stop offset=".35" stopColor="#9ba3ad" />
          <stop offset=".52" stopColor="#3b424b" />
          <stop offset=".68" stopColor="#171b21" />
          <stop offset=".94" stopColor="#bbc2ce" />
        </linearGradient>
        <linearGradient id={id + "edge"} x1="0" y1=".4" x2=".88" y2="0">
          <stop stopColor="#050609" />
          <stop offset=".085" stopColor="#414850" />
          <stop offset=".32" stopColor="#171b22" />
          <stop offset=".63" stopColor="#07080a" />
          <stop offset=".89" stopColor="#535960" />
        </linearGradient>
        <radialGradient id={id + "face"} cx=".09" cy=".2" r=".72">
          <stop stopColor="#565e68" />
          <stop offset=".32" stopColor="#252b33" />
          <stop offset=".7" stopColor="#111418" />
          <stop offset="1" stopColor="#06070a" />
        </radialGradient>
      </defs>
      <g transform="rotate(25 180 180) translate(31 0) scale(.82 1)">
        <circle cx="151" cy="184" r="169" fill={paint("edge")} stroke={paint("rim")} />
        {Array.from({ length: 11 }, (_, i) => (
          <circle
            key={i}
            cx={152 + i * 2.6}
            cy={184 - i * 0.4}
            r="169"
            stroke={paint("rim")}
            opacity={i % 4 === 0 ? 0.42 : 0.16}
            strokeWidth=".7"
          />
        ))}
        <circle cx="180" cy="180" r="170" fill={paint("face")} stroke={paint("rim")} strokeWidth="5" />
        <circle cx="180" cy="180" r="163" stroke="#090b0e" strokeWidth="4" />
        <circle cx="180" cy="180" r="159" stroke={paint("rim")} strokeWidth="1.5" />
        {Array.from({ length: 17 }, (_, i) => (
          <circle
            key={i}
            cx="180"
            cy="180"
            r={157 - i * 1.3}
            stroke={paint("rim")}
            opacity=".23"
            strokeWidth=".55"
          />
        ))}
        <circle
          cx="180"
          cy="180"
          r="132"
          stroke={paint("rim")}
          strokeWidth="4"
          strokeDasharray="1 4.184"
        />
        <circle cx="180" cy="180" r="123" stroke={paint("rim")} strokeWidth="2" fill={paint("edge")} />
        <circle cx="180" cy="180" r="110" stroke={paint("rim")} strokeWidth="1" fill={paint("face")} />
        <circle cx="180" cy="180" r="63" fill="#090b0e" stroke={paint("rim")} strokeWidth="3" />
        <circle cx="180" cy="180" r="47" fill={paint("edge")} stroke={paint("rim")} strokeWidth="13" />
      </g>
    </svg>
  )
}
