// From the project root: npx --yes tailwindcss@3.4.19 --output ./css/tailwind.css --minify
module.exports = {
  content: ['./index.html', './js/**/*.js'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--theme-font-body)', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
    },
  },
};
