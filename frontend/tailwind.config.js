/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/pages/**/*.{ts,tsx}",
    "./src/components/**/*.{ts,tsx}",
    "./src/map/**/*.{ts,tsx}",
    "./src/game/**/*.{ts,tsx}",
    "./src/hooks/**/*.{ts,tsx}"
  ],
  theme: {
    extend: {
      colors: {
        ink: "#0a0d12",
        mist: "#9aa4b5",
        cyan: "#72bfff",
        teal: "#67d5c2",
        amber: "#ffd091",
        crimson: "#ff95a2"
      },
      boxShadow: {
        glow: "0 18px 56px rgba(0, 12, 16, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.05)"
      },
      backgroundImage: {
        "panel-glow":
          "radial-gradient(circle at top left, rgba(103,213,194,0.12), transparent 32%), radial-gradient(circle at bottom right, rgba(114,191,255,0.1), transparent 40%)"
      }
    }
  },
  plugins: []
};
