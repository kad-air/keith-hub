import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      // One breakpoint BELOW a normal phone: `max-xs:` is for the narrow cover
      // screen of a folding phone (~280–360px), where a quarter-by-quarter
      // line score has to give way to the total. Everything else still keys
      // off `sm`.
      screens: {
        xs: "360px",
      },
      colors: {
        ink: {
          DEFAULT: "rgb(var(--ink) / <alpha-value>)",
          raised: "rgb(var(--ink-raised) / <alpha-value>)",
          hover: "rgb(var(--ink-hover) / <alpha-value>)",
        },
        rule: {
          DEFAULT: "rgb(var(--rule) / <alpha-value>)",
          strong: "rgb(var(--rule-strong) / <alpha-value>)",
        },
        cream: {
          DEFAULT: "rgb(var(--cream) / <alpha-value>)",
          dim: "rgb(var(--cream-dim) / <alpha-value>)",
          dimmer: "rgb(var(--cream-dimmer) / <alpha-value>)",
        },
        accent: {
          DEFAULT: "rgb(var(--accent) / <alpha-value>)",
          soft: "rgb(var(--accent-soft) / <alpha-value>)",
        },
        // The current-page view's reading surface (/books/[id]/current): fixed
        // dark-on-paper in every theme, because its reader is Audible's camera
        // page-sync, which is tuned for printed pages.
        paper: {
          DEFAULT: "#fbf8f1",
          ink: "#14110d",
        },
        // Jobs fit chips (app/globals.css, all three theme blocks).
        job: {
          likely: "rgb(var(--job-likely) / <alpha-value>)",
          possible: "rgb(var(--job-possible) / <alpha-value>)",
        },
        cat: {
          podcasts: "rgb(var(--cat-podcasts) / <alpha-value>)",
          music: "rgb(var(--cat-music) / <alpha-value>)",
          books: "rgb(var(--cat-books) / <alpha-value>)",
          film: "rgb(var(--cat-film) / <alpha-value>)",
          reading: "rgb(var(--cat-reading) / <alpha-value>)",
          tech_review: "rgb(var(--cat-tech_review) / <alpha-value>)",
          newsletters: "rgb(var(--cat-newsletters) / <alpha-value>)",
          bluesky: "rgb(var(--cat-bluesky) / <alpha-value>)",
          games: "rgb(var(--cat-games) / <alpha-value>)",
          tv: "rgb(var(--cat-tv) / <alpha-value>)",
          hoops: "rgb(var(--cat-hoops) / <alpha-value>)",
          xmas: "rgb(var(--cat-xmas) / <alpha-value>)",
          "xmas-gold": "rgb(var(--cat-xmas-gold) / <alpha-value>)",
          money: "rgb(var(--cat-money) / <alpha-value>)",
          practice: "rgb(var(--cat-practice) / <alpha-value>)",
          "practice-root": "rgb(var(--cat-practice-root) / <alpha-value>)",
          "practice-chord": "rgb(var(--cat-practice-chord) / <alpha-value>)",
          "practice-scale": "rgb(var(--cat-practice-scale) / <alpha-value>)",
        },
      },
      fontFamily: {
        display: ["var(--font-display)", "Georgia", "Cambria", "serif"],
        fantasy: ["var(--font-fantasy)", "var(--font-display)", "Georgia", "serif"],
        "fantasy-sc": ["var(--font-fantasy-sc)", "var(--font-display)", "Georgia", "serif"],
        mono: [
          "var(--font-mono)",
          "ui-monospace",
          "SFMono-Regular",
          "monospace",
        ],
      },
      letterSpacing: {
        kicker: "0.14em",
      },
      fontSize: {
        kicker: ["var(--text-kicker)", { lineHeight: "1.35" }],
        meta: ["var(--text-meta)", { lineHeight: "1.4" }],
        data: ["var(--text-data)", { lineHeight: "1.4" }],
        body: ["var(--text-body)", { lineHeight: "1.45" }],
        score: ["var(--text-score)", { lineHeight: "1.1" }],
      },
      animation: {
        "fade-in-up": "fadeInUp 0.45s cubic-bezier(0.16, 1, 0.3, 1) backwards",
        "fade-in": "fadeIn 0.2s ease-out",
        "slide-up": "slideUp 0.25s cubic-bezier(0.16, 1, 0.3, 1)",
      },
      keyframes: {
        fadeInUp: {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        fadeIn: {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        slideUp: {
          "0%": { opacity: "0", transform: "translateY(16px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
      },
    },
  },
  plugins: [],
};

export default config;
