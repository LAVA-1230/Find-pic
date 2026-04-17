/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        cream: '#F7F1E8',
        terracotta: {
          50:  '#FDF5F0',
          100: '#FAE8DC',
          200: '#F2C9B3',
          300: '#E8A887',
          400: '#D98560',
          500: '#C47B5A',
          600: '#B06A49',
          700: '#8F533A',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 2px 12px 0 rgba(0,0,0,0.07)',
        'card-hover': '0 8px 24px 0 rgba(0,0,0,0.12)',
      },
    },
  },
  plugins: [],
}
