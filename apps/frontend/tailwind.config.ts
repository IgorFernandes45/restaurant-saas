import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      boxShadow: {
        panel: '0 10px 30px rgba(15, 23, 42, 0.16)',
      },
    },
  },
  plugins: [],
};

export default config;
