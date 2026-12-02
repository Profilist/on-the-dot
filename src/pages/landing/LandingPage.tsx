import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Footer } from "../../components/Footer";
import { EASE } from "../../lib/motion";
import {
  D_PATH,
  D_WIDTH,
  GAP_LEFT,
  GAP_RIGHT,
  LOGO_RED,
  ON_THE_PATH,
  T_PATH,
  T_WIDTH,
} from "./logo";

interface LandingPageProps {
  onStartGame: () => void;
}

type Phase = "enter" | "rest" | "leap";

const POP = [0.34, 1.56, 0.64, 1] as const;

/** The fall from above the page, then how long the bounces take. */
const FALL = 0.7;
const BOUNCE = 1.1;
/** The moment the dot hits the floor. */
const IMPACT = 0.2 + FALL;
/** When the letters close in, "on the" is printed, and Play appears. */
const LETTERS = IMPACT + BOUNCE + 0.1;
const PRINT = LETTERS + 0.18;
const PLAY = LETTERS + 0.5;

/**
 * The front door is the mark itself. A blank page; the red dot drops in
 * from above, lands on a floor that draws itself across the page, bounces
 * to rest, and the D and T close in around it to spell the name. One word
 * underneath. Press it and the dot leaps off to play.
 */
export function LandingPage({ onStartGame }: LandingPageProps) {
  const reduce = useReducedMotion();
  const [phase, setPhase] = useState<Phase>(reduce ? "rest" : "enter");
  const [primed, setPrimed] = useState(false);

  const leaving = phase === "leap";
  const start = () => {
    if (leaving) return;
    if (reduce) onStartGame();
    else setPhase("leap");
  };

  // The letters, "on the", Play and the footer share one way in and one way out.
  const show = (
    delay: number,
    from: { x?: string; y?: number; scale?: number } = {},
  ) => ({
    initial: { opacity: 0, ...from },
    animate: leaving ? { opacity: 0 } : { opacity: 1, x: 0, y: 0, scale: 1 },
    transition: leaving
      ? { duration: 0.25, ease: EASE }
      : {
          duration: reduce ? 0.4 : 0.6,
          ease: from.scale ? POP : EASE,
          delay: reduce ? 0.1 : delay,
        },
  });

  return (
    <div className="flex min-h-dvh w-full flex-col overflow-hidden bg-paper text-ink">
      <div className="flex flex-1 flex-col items-center justify-center gap-12 sm:gap-14">
        {/* The mark stands on the floor. --h is its height; everything in it is sized from that. */}
        <div className="flex w-full flex-col items-center">
          <div
            className="flex items-end"
            style={{ ["--h" as string]: "clamp(5rem, 15vw, 10.5rem)" }}
            role="img"
            aria-label="On the Dot"
          >
            <motion.svg
              viewBox="0 0 1213 1462"
              className="h-[var(--h)]"
              style={{
                width: `calc(var(--h) * ${D_WIDTH})`,
                marginRight: `calc(var(--h) * ${GAP_LEFT})`,
              }}
              {...show(LETTERS, { x: "-28%" })}
              aria-hidden
            >
              <path d={D_PATH} fill="currentColor" />
            </motion.svg>

            <DropDot
              phase={phase}
              primed={primed}
              reduce={!!reduce}
              onRest={() => setPhase("rest")}
              onLeapDone={onStartGame}
              onPress={start}
            >
              <motion.svg
                viewBox="1308 0 1462 1462"
                className="absolute inset-0 h-full w-full"
                {...show(PRINT, { scale: 1.6 })}
                aria-hidden
              >
                <path d={ON_THE_PATH} fill="#000" />
              </motion.svg>
            </DropDot>

            <motion.svg
              viewBox="2860 0 1109 1462"
              className="h-[var(--h)]"
              style={{
                width: `calc(var(--h) * ${T_WIDTH})`,
                marginLeft: `calc(var(--h) * ${GAP_RIGHT})`,
              }}
              {...show(LETTERS, { x: "28%" })}
              aria-hidden
            >
              <path d={T_PATH} fill="currentColor" />
            </motion.svg>
          </div>

          {/* The floor: one hairline, drawn out from under the dot the moment it lands. */}
          <motion.div
            aria-hidden
            className="h-px w-full bg-ink"
            style={{ originX: 0.5 }}
            initial={{ scaleX: reduce ? 1 : 0 }}
            animate={{ scaleX: leaving ? 0 : 1 }}
            transition={
              leaving
                ? { duration: 0.4, ease: EASE }
                : { duration: 0.9, ease: EASE, delay: reduce ? 0 : IMPACT }
            }
          />
        </div>

        <motion.button
          type="button"
          onClick={start}
          onPointerEnter={() => setPrimed(true)}
          onPointerLeave={() => setPrimed(false)}
          onFocus={() => setPrimed(true)}
          onBlur={() => setPrimed(false)}
          className="h-11 rounded-full bg-ink px-8 text-base font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
          {...show(PLAY, { y: 10 })}
        >
          Play
        </motion.button>
      </div>

      <motion.div {...show(PLAY + 0.3)}>
        <Footer />
      </motion.div>
    </div>
  );
}

interface DropDotProps {
  phase: Phase;
  /** The Play button is hovered, so the dot crouches, ready to go. */
  primed: boolean;
  reduce: boolean;
  onRest: () => void;
  onLeapDone: () => void;
  onPress: () => void;
  children: React.ReactNode;
}

/**
 * The dot. It falls in stretched, hits the floor and squashes, and bounces
 * three times to rest. All of its moves are in its own height, so it reads
 * the same at any size.
 */
function DropDot({
  phase,
  primed,
  reduce,
  onRest,
  onLeapDone,
  onPress,
  children,
}: DropDotProps) {
  const squat = { scaleX: 1.1, scaleY: 0.88 };
  const upright = { scaleX: 1, scaleY: 1 };

  const animate =
    phase === "enter"
      ? {
          y: ["0%", "0%", "-56%", "0%", "-22%", "0%", "-7%", "0%"],
          scaleY: [1.14, 0.68, 1.05, 0.82, 1, 0.92, 1, 1],
          scaleX: [0.9, 1.3, 0.97, 1.14, 1, 1.06, 1, 1],
        }
      : phase === "leap"
        ? {
            y: ["0%", "16%", "-900%"],
            scaleY: [1, 0.74, 1.3],
            scaleX: [1, 1.22, 0.86],
          }
        : { y: "0%", ...(primed ? squat : upright) };

  const transition =
    phase === "enter"
      ? {
          // Hold the stretched shape through the fall, then bounce on impact.
          delay: IMPACT,
          duration: BOUNCE,
          times: [0, 0.05, 0.32, 0.55, 0.72, 0.85, 0.93, 1],
          ease: [
            "linear",
            "easeOut",
            "easeIn",
            "easeOut",
            "easeIn",
            "easeOut",
            "easeIn",
          ] as const,
        }
      : phase === "leap"
        ? {
            duration: 0.6,
            times: [0, 0.3, 1],
            ease: ["easeOut", "easeIn"] as const,
          }
        : { duration: 0.25, ease: EASE };

  return (
    // The fall: the whole slot drops in from above the page.
    <motion.div
      className="relative"
      initial={reduce ? false : { y: "-110vh" }}
      animate={{ y: "0vh" }}
      transition={{ duration: FALL, ease: "easeIn", delay: 0.2 }}
    >
      {/* The bounce, and later the crouch and the leap. */}
      <motion.button
        type="button"
        aria-label="Play"
        onClick={onPress}
        className="relative block h-[var(--h)] w-[var(--h)] cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-4 focus-visible:ring-offset-paper"
        style={{ background: LOGO_RED, transformOrigin: "50% 100%" }}
        initial={
          reduce ? { scaleX: 1, scaleY: 1 } : { scaleX: 0.9, scaleY: 1.14 }
        }
        animate={animate}
        transition={transition}
        whileHover={phase === "rest" ? squat : undefined}
        whileTap={phase === "rest" ? { scaleX: 1.14, scaleY: 0.82 } : undefined}
        onAnimationComplete={() => {
          if (phase === "enter") onRest();
          if (phase === "leap") onLeapDone();
        }}
      >
        {children}
      </motion.button>
    </motion.div>
  );
}
