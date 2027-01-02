import { useEffect, useId, useRef } from "react";
import { useMotionValueEvent, useSpring } from "motion/react";
import { hover, press } from "motion";
import glassLens from "./glass-lens.svg?inline";
import HoloDome from "./holo-dome";

export function LiquidGlass({ still }: { still: boolean }) {
  const lensId = useId();
  const surface = useRef<HTMLSpanElement>(null);
  const lens = useRef<SVGFEDisplacementMapElement>(null);
  const lift = useSpring(0, { stiffness: 490, damping: 23, mass: 0.8 });

  // One spring keeps the outline and the optical displacement in phase.
  useMotionValueEvent(lift, "change", (value) => {
    surface.current?.style.setProperty("--glass-lift", String(value));
    lens.current?.setAttribute("scale", String(18 + value * 9));
  });

  useEffect(() => {
    const button = surface.current?.parentElement;
    if (!button || still) {
      lift.jump(0);
      return;
    }

    let hovering = false;
    let pressed = false;
    const update = () => lift.set(pressed ? -1 : hovering ? 1 : 0);
    const stopHover = hover(button, () => {
      hovering = true;
      update();
      return () => {
        hovering = false;
        update();
      };
    });
    const stopPress = press(button, () => {
      pressed = true;
      update();
      return () => {
        pressed = false;
        update();
      };
    });

    return () => {
      stopHover();
      stopPress();
    };
  }, [lift, still]);

  return (
    <span
      ref={surface}
      aria-hidden
      className="liquid-glass"
      style={{ backdropFilter: `blur(3px) saturate(1.4) url("#${lensId}")` }}
    >
      <svg className="absolute size-0">
        <filter
          id={lensId}
          x="0"
          y="0"
          width="100%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feImage href={glassLens} preserveAspectRatio="none" result="lens" />
          <feDisplacementMap
            ref={lens}
            in="SourceGraphic"
            in2="lens"
            scale="18"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </svg>
      <HoloDome still={still} lift={lift} />
    </span>
  );
}
