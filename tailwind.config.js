/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        brand: {
          bg: '#1D1C24',
          black: '#363544',
          card: '#292834',
          yellow: '#ffcf00',
          yellowHover: '#ffd924',
          red: '#f03654',
          redHover: '#d91d3c',
        },
        primary: {
          50: '#fffde6',
          100: '#fff9b3',
          200: '#fff480',
          300: '#ffee4d',
          400: '#ffe81a',
          500: '#ffcf00', // Jaune signature
          600: '#e6ba00',
          700: '#b89500',
          800: '#8a7000',
          900: '#5c4a00',
        },
        accent: {
          50: '#fef1f3',
          100: '#fde0e5',
          200: '#fbc5ce',
          300: '#f89aa9',
          400: '#f46279',
          500: '#f03654', // Rouge vif
          600: '#d91d3c',
          700: '#b5142f',
          800: '#96142b',
          900: '#7d1628',
        },
        dark: {
          950: '#141319',
          900: '#1D1C24',
          800: '#262530',
          700: '#363544', // Noir / Charcoal palette
          600: '#464556',
          500: '#5A596D',
        }
      },
    },
  },
  plugins: [],
}
