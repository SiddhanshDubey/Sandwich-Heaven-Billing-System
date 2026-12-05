export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        cream: '#f7f5f0',
        ink: '#282720',
        muted: '#77766f',
        espresso: '#514235',
        terracotta: '#bd6b4b',
        sage: '#73836b'
      },
      boxShadow: {
        soft: '0 12px 36px rgba(55, 44, 29, 0.07)',
        lift: '0 8px 22px rgba(55, 44, 29, 0.12)'
      },
      borderRadius: {
        '2xl': '1.25rem'
      }
    }
  },
  plugins: []
};
